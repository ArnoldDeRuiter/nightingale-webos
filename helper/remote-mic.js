// Runs on the TV as root while somebody sings with the TV's own remote control. Turns on the remote's microphone
// through LG's voice service, works out the note and sends only that to the app. js/remote.js starts it.
// It stops by itself, and turns the microphone off, as soon as the app does not ask for it any more.
var http = require("http"), net = require("net"), fs = require("fs"), path = require("path"), child = require("child_process");
var Pitch = new Function(fs.readFileSync(path.join(__dirname, "../js/pitch.js"), "utf8") + "; return Pitch;")();

var SERVICE = "luna://com.webos.service.voiceinput.hidraw/";
var RATE = 16000, SIZE = 1024, STEP = 640;       // 16 bit, one channel, as LG's service gives it
var RENEW_MS = 4000;                             // the service turns the microphone off after 10 seconds without this
var ALIVE_MS = 6000, SILENT_MS = 2500, RETRY_MS = 700;
var port = +process.env.MIC_PORT, token = process.env.MIC_TOKEN, luna = process.env.MIC_LUNA || "luna-send";
if (!port || !token) process.exit(2);

var client = null, state = "asleep", stopping = false, asked = Date.now();
var remote = null, talk = null, sound = null, lastSound = 0, renewed = 0, retry = null;
var samples = new Float32Array(SIZE), fresh = 0, odd = null;

function tell(event, data) { if (client) client.write("event: " + event + "\ndata: " + JSON.stringify(data) + "\n\n"); }
function setState(next) { if (next !== state) { state = next; tell("state", state); } }

function call(method, parameters, done) {
  child.execFile(luna, ["-n", "1", SERVICE + method, JSON.stringify(parameters)], { timeout: 3000 }, function (error, out) {
    var answer = {};
    try { answer = JSON.parse(out); } catch (e) {}
    if (done) done(answer);
  });
}

// The remote is only in the list while it is awake: moving it wakes it.
function begin() {
  retry = null;
  if (stopping) return;
  call("getDevices", {}, function (answer) {
    if (stopping) return;
    var found = (answer.devices || []).filter(function (device) { return device.deviceType === "remote"; })[0];
    if (!found) { setState("asleep"); return again(); }
    remote = found.id;
    lastSound = renewed = Date.now();
    var mine = talk = child.spawn(luna, ["-i", SERVICE + "startStreaming", JSON.stringify({ id: remote, subscribe: true })], { stdio: ["ignore", "pipe", "ignore"] });
    var text = "";
    mine.on("error", function () { if (mine === talk) end(); });
    mine.on("exit", function () { if (mine === talk) end(); });
    mine.stdout.on("data", function (data) {
      if (mine !== talk) return;
      text = (text + data).slice(-4000);
      var where = /"socketPath"\s*:\s*"(\/[^"]+)"/.exec(text);
      if (where && !sound) hear(where[1]);
      if (/"voice stop"|"returnValue"\s*:\s*false/.test(text)) end();
    });
  });
}

function again() { if (!retry && !stopping) retry = setTimeout(begin, RETRY_MS); }

// The microphone went off or did not go on: try again.
function end() {
  var old = talk, line = sound;
  talk = sound = null;
  if (old) old.kill();
  if (line) line.destroy();
  setState("asleep");
  if (stopping) return;
  if (old) call("stopStreaming", { id: remote }, again); else again();
}

function hear(where) {
  var mine = sound = net.connect(where);
  odd = null;
  mine.on("error", function () {});
  mine.on("close", function () { if (mine === sound) end(); });
  mine.on("data", function (data) {
    if (mine !== sound) return;
    lastSound = Date.now();
    setState("on");
    if (odd) { data = Buffer.concat([odd, data]); odd = null; }
    if (data.length % 2) { odd = data.slice(-1); data = data.slice(0, -1); }
    var count = data.length / 2, skip = Math.max(0, count - SIZE), i;
    samples.copyWithin(0, count - skip);
    for (i = skip; i < count; i++) samples[SIZE - count + i] = data.readInt16LE(2 * i) / 32768;
    fresh += count;
    if (fresh < STEP) return;
    fresh = 0;
    tell("note", Math.round(100 * Pitch.detect(samples, 0, SIZE, RATE)) / 100);
  });
}

function quit() {
  if (stopping) return;
  stopping = true;
  clearTimeout(retry);
  var old = talk;
  talk = null;
  if (sound) { var line = sound; sound = null; line.destroy(); }
  setTimeout(process.exit, 4000, 0);
  if (!remote) process.exit(0);
  call("stopStreaming", { id: remote }, function () { if (old) old.kill(); process.exit(0); });
}

var server = http.createServer(function (request, response) {
  var parts = request.url.split("?");
  if (parts[1] !== token) { response.writeHead(403); return response.end(); }
  asked = Date.now();
  if (parts[0] === "/alive") { response.writeHead(204, { "Access-Control-Allow-Origin": "*" }); return response.end(); }
  if (parts[0] !== "/events" || client) { response.writeHead(404); return response.end(); }
  response.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*" });
  client = response;
  tell("state", state);
  response.on("close", quit);
  begin();
});
server.on("error", function () { process.exit(3); });
server.listen(port, "127.0.0.1");

setInterval(function () {
  var now = Date.now();
  if (now - asked > ALIVE_MS) return quit();
  if (!talk) return;
  if (now - lastSound > SILENT_MS) return end();
  if (now - renewed >= RENEW_MS) { renewed = now; call("restartTimer", { id: remote }); }
}, 500);
["SIGTERM", "SIGINT", "SIGHUP"].forEach(function (signal) { process.on(signal, quit); });
