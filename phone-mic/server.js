// Lets a phone be the microphone: it serves the page, takes the notes the phone hears and passes them to the TV app.
// With NIGHTINGALE_URL phones can also search songs and queue them, and with REQUESTS_URL (KaraokeDock) request new ones.
// Phones only allow a microphone over https and the TV refuses our own certificate, so one port speaks both.
const fs = require("fs"), http = require("http"), https = require("https"), net = require("net"), path = require("path");
const QRCode = require("qrcode");

const PORT = Number(process.env.PORT) || 8443, DATA = process.env.DATA_DIR || "/data";
const NIGHTINGALE = (process.env.NIGHTINGALE_URL || "").replace(/\/$/, ""), REQUESTS = (process.env.REQUESTS_URL || "").replace(/\/$/, "");
const SONGS_MS = 15000, SHOWN = 60, TIMEOUT_MS = 10000;
const PLACES = 4, GONE_MS = 5000, MAX_BODY = 2000;
const file = (name) => fs.readFileSync(path.join(__dirname, name));
const html = (name) => ["text/html; charset=utf-8", Buffer.from(String(file(name)).replace("{{songs}}", NIGHTINGALE ? "yes" : ""))];
const pages = { "/": html("index.html"), "/songs": html("songs.html"), "/pitch.js": ["text/javascript", file("pitch.js")] };

const places = Array(PLACES).fill(null);   // { id, name, seen }
const screens = new Set();

function tell(event, data) {
  for (const screen of screens) screen.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

function tellPhones() { tell("phones", places.map((phone) => phone && phone.name)); }

function leave(place) {
  places[place] = null;
  tellPhones();
}

// Returns the place of this phone, 0 to 3, or -1 when all are taken. An Android app from before 0.9.0 only knows two
// colours and would stop working in the other places.
function join(id, name, colours) {
  let place = places.findIndex((phone) => phone && phone.id === id);
  if (place < 0) place = places.indexOf(null);
  if (place < 0 || place >= colours) return -1;
  const known = places[place];
  places[place] = { id, name, seen: Date.now() };
  if (!known || known.name !== name) tellPhones();
  return place;
}

// ---- Songs

const singers = new Map();                 // "queue entry|song": name, as the TV app writes them
let songs = [], loaded = 0;

async function call(url, body) {
  const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), ...(body && {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  }) });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(result.error || "The server does not answer"), { known: !!result.error });
  return result;
}

const nightingale = (command, args = {}) => call(`${NIGHTINGALE}/api/cmd/${command}`, args);
const plain = (text) => String(text).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f'’.]/g, "");
const key = (entry) => `${entry.id}|${entry.song.file_hash}`;

async function allSongs() {
  if (Date.now() - loaded < SONGS_MS) return songs;
  const list = [], take = 500;
  for (;;) {
    const page = (await nightingale("load_songs", { params: { filters: {}, skip: list.length, take } })).processed;
    list.push(...page);
    if (page.length < take) break;
  }
  songs = list.filter((song) => song.is_analyzed).sort((a, b) => a.title.localeCompare(b.title));
  loaded = Date.now();
  return songs;
}

async function search(text) {
  const words = plain(text).split(/\s+/).filter(Boolean);
  const ready = (await allSongs()).filter((song) => words.every((word) => plain(`${song.title} ${song.artist}`).includes(word)));
  const result = ready.slice(0, SHOWN).map((song) => ({ hash: song.file_hash, title: song.title, artist: song.artist }));
  if (!words.length || !REQUESTS) return { songs: result };
  try {
    const known = new Set(ready.map((song) => plain(`${song.title}|${song.artist}`)));
    const others = await call(`${REQUESTS}/api/wishes/search?q=${encodeURIComponent(text)}`);
    return { songs: result.concat(others.filter((song) => !known.has(plain(`${song.title}|${song.artist}`))).slice(0, SHOWN)
      .map(({ title, artist, file }) => ({ title, artist, file }))) };
  } catch {
    return { songs: result, note: "Songs to request cannot be searched right now." };
  }
}

function tellSingers() { tell("singers", Object.fromEntries(singers)); }

async function queue() {
  const entries = await nightingale("load_playback_queue");
  return { queue: entries.map((entry) => ({ title: entry.song.title, artist: entry.song.artist, singer: singers.get(key(entry)) || "" })) };
}

async function add(name, body) {
  if (body.hash) {
    const song = (await allSongs()).find((one) => one.file_hash === body.hash);
    if (!song) throw Object.assign(new Error("This song is gone"), { known: true });
    const entries = await nightingale("add_playback_queue_entry", {
      fileHash: song.file_hash, sourceId: song.source_id, tempo: song.tempo, keyOffset: song.key_offset, addToFront: false,
    });
    const now = new Set(entries.map(key));
    for (const old of singers.keys()) if (!now.has(old)) singers.delete(old);
    singers.set(key(entries[entries.length - 1]), name);
    tellSingers();
    return { message: `${song.title} is in the queue, number ${entries.length}.` };
  }
  if (!REQUESTS) throw Object.assign(new Error("Requests are not set up"), { known: true });
  await call(`${REQUESTS}/api/wishes`, { artist: body.artist, title: body.title, file: body.file, requestedBy: name });
  return { message: `${body.title} is on its way. It joins the queue when it is ready.` };
}

function songApi(request, response, url) {
  const send = (work) => work.then((result) => answer(response, 200, result), (error) => {
    answer(response, 502, { error: error.known ? error.message : "The karaoke server does not answer" });
  });
  if (request.method === "GET" && url === "/api/songs") return send(search((new URL(request.url, "http://x").searchParams.get("q") || "").slice(0, 200)));
  if (request.method === "GET" && url === "/api/queue") return send(queue());
  if (request.method !== "POST" || url !== "/api/queue") return answer(response, 404, {});
  // Only our own page can send this type: a web site elsewhere would have to ask the browser first, which says no.
  if (!/^application\/json/.test(request.headers["content-type"] || "")) return answer(response, 415, {});
  read(request, (body) => {
    const name = String(body.name || "").trim().slice(0, 24);
    if (!name) return answer(response, 400, { error: "Type your name first" });
    send(add(name, body));
  });
}

function answer(response, status, body) {
  response.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  response.end(JSON.stringify(body));
}

function read(request, done) {
  let text = "";
  request.on("data", (part) => { text += part; if (text.length > MAX_BODY) request.destroy(); });
  request.on("end", () => {
    try { done(JSON.parse(text)); } catch { done({}); }
  });
}

function handle(request, response) {
  const secure = !!request.socket.encrypted, url = request.url.split("?")[0], host = request.headers.host || "";
  if (NIGHTINGALE && url.startsWith("/api/")) return songApi(request, response, url);
  if (request.method === "POST" && url === "/sing") {
    return read(request, (body) => {
      const id = String(body.id || "").slice(0, 40), name = String(body.name || "").trim().slice(0, 24);
      if (!id || !name) return answer(response, 400, { error: "Type your name first" });
      const colours = Number(body.colours) || 2, place = join(id, name, colours);
      if (place < 0) return answer(response, 409, { error: colours < PLACES ? "Two phones are singing already. Update this app to sing with four." : "Four phones are singing already" });
      const note = Number(body.note);
      tell("note", { place, note: note > 20 && note < 110 ? note : 0 });
      answer(response, 200, { place, screens: screens.size });
    });
  }
  if (request.method === "POST" && url === "/leave") {
    return read(request, (body) => {
      const place = places.findIndex((phone) => phone && phone.id === body.id);
      if (place >= 0) leave(place);
      answer(response, 200, {});
    });
  }
  if (request.method !== "GET") return answer(response, 405, {});
  if (url === "/events") {
    response.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*" });
    screens.add(response);
    request.on("close", () => screens.delete(response));
    tellSingers();
    return tellPhones();
  }
  if (url === "/qr.svg") {
    return QRCode.toString(`https://${host}/`, { type: "svg", margin: 2 }).then((svg) => {
      response.writeHead(200, { "Content-Type": "image/svg+xml", "Cache-Control": "no-store" });
      response.end(svg);
    }, () => answer(response, 500, {}));
  }
  if (!pages[url] || (url === "/songs" && !NIGHTINGALE)) return answer(response, 404, {});
  // The songs need no microphone, and the Android app shows them over http.
  if (!secure && url !== "/songs") {
    response.writeHead(302, { Location: `https://${host}/` });
    return response.end();
  }
  response.writeHead(200, { "Content-Type": pages[url][0], "Cache-Control": "no-cache" });
  response.end(pages[url][1]);
}

const open = http.createServer(handle);
const secure = https.createServer({ cert: fs.readFileSync(path.join(DATA, "cert.pem")), key: fs.readFileSync(path.join(DATA, "key.pem")) }, handle);
secure.on("tlsClientError", () => {});      // a phone that does not trust the certificate yet
open.keepAliveTimeout = secure.keepAliveTimeout = 60000;

net.createServer((socket) => {
  socket.on("error", () => {});
  socket.setNoDelay(true);
  socket.setTimeout(10000, () => socket.destroy());
  socket.once("data", (first) => {
    socket.setTimeout(0);
    socket.pause();
    socket.unshift(first);
    (first[0] === 22 ? secure : open).emit("connection", socket);   // 22 starts every TLS connection
    process.nextTick(() => socket.resume());
  });
}).listen(PORT, () => console.log(`Phone microphones on port ${PORT}`));

setInterval(() => {
  places.forEach((phone, place) => { if (phone && Date.now() - phone.seen > GONE_MS) leave(place); });
}, 1000);
setInterval(() => { for (const screen of screens) screen.write(":\n\n"); }, 20000);
for (const signal of ["SIGTERM", "SIGINT"]) process.on(signal, () => process.exit(0));
