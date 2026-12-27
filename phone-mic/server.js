// Lets a phone be the microphone: it serves the page, takes the notes the phone hears and passes them to the TV app.
// Phones only allow a microphone over https and the TV refuses our own certificate, so one port speaks both.
const fs = require("fs"), http = require("http"), https = require("https"), net = require("net"), path = require("path");
const QRCode = require("qrcode");

const PORT = Number(process.env.PORT) || 8443, DATA = process.env.DATA_DIR || "/data";
const PLACES = 2, GONE_MS = 5000, MAX_BODY = 500;
const file = (name) => fs.readFileSync(path.join(__dirname, name));
const pages = { "/": ["text/html; charset=utf-8", file("index.html")], "/pitch.js": ["text/javascript", file("pitch.js")] };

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

// Returns the place of this phone, 0 or 1, or -1 when all are taken.
function join(id, name) {
  let place = places.findIndex((phone) => phone && phone.id === id);
  if (place < 0) place = places.indexOf(null);
  if (place < 0) return -1;
  const known = places[place];
  places[place] = { id, name, seen: Date.now() };
  if (!known || known.name !== name) tellPhones();
  return place;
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
  if (request.method === "POST" && url === "/sing") {
    return read(request, (body) => {
      const id = String(body.id || "").slice(0, 40), name = String(body.name || "").trim().slice(0, 24);
      if (!id || !name) return answer(response, 400, { error: "Type your name first" });
      const place = join(id, name);
      if (place < 0) return answer(response, 409, { error: "Two phones are singing already" });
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
    return tellPhones();
  }
  if (url === "/qr.svg") {
    return QRCode.toString(`https://${host}/`, { type: "svg", margin: 2 }).then((svg) => {
      response.writeHead(200, { "Content-Type": "image/svg+xml", "Cache-Control": "no-store" });
      response.end(svg);
    }, () => answer(response, 500, {}));
  }
  if (!pages[url]) return answer(response, 404, {});
  if (!secure) {
    response.writeHead(302, { Location: `https://${host}/` });
    return response.end();
  }
  response.writeHead(200, { "Content-Type": pages[url][0], "Cache-Control": "no-cache" });
  response.end(pages[url][1]);
}

const plain = http.createServer(handle);
const secure = https.createServer({ cert: fs.readFileSync(path.join(DATA, "cert.pem")), key: fs.readFileSync(path.join(DATA, "key.pem")) }, handle);
secure.on("tlsClientError", () => {});      // a phone that does not trust the certificate yet
plain.keepAliveTimeout = secure.keepAliveTimeout = 60000;

net.createServer((socket) => {
  socket.on("error", () => {});
  socket.setNoDelay(true);
  socket.setTimeout(10000, () => socket.destroy());
  socket.once("data", (first) => {
    socket.setTimeout(0);
    socket.pause();
    socket.unshift(first);
    (first[0] === 22 ? secure : plain).emit("connection", socket);   // 22 starts every TLS connection
    process.nextTick(() => socket.resume());
  });
}).listen(PORT, () => console.log(`Phone microphones on port ${PORT}`));

setInterval(() => {
  places.forEach((phone, place) => { if (phone && Date.now() - phone.seen > GONE_MS) leave(place); });
}, 1000);
setInterval(() => { for (const screen of screens) screen.write(":\n\n"); }, 20000);
for (const signal of ["SIGTERM", "SIGINT"]) process.on(signal, () => process.exit(0));
