// The TV's own remote control as microphone. Apps cannot open it, so helper/remote-mic.js does, as root through
// Homebrew Channel. It runs only while a song plays or the delay is measured.
var Remote = (function () {
  var STALE_MS = 400, START_MS = 10000;
  var enabled = localStorage.getItem("remote-mic") === "on";
  var wanted = false, state = "off", events = null, address = "", token = "", began = 0, turn = 0, timer = null;
  var bridge = null;      // kept, or the browser throws it away before the answer
  var last = null, changed = function () {};

  function possible() { return !!window.PalmServiceBridge; }
  function set(next) { if (next !== state) { state = next; changed(state); } }

  function random() {
    return Array.prototype.map.call(crypto.getRandomValues(new Uint8Array(16)), function (n) { return (n + 256).toString(16).slice(1); }).join("");
  }

  function start() {
    var mine = ++turn, port = 49152 + Math.floor(Math.random() * 16000);
    var file = decodeURIComponent(location.pathname).replace(/[^\/]*$/, "helper/remote-mic.js");
    token = random();
    address = "http://127.0.0.1:" + port;
    began = Date.now();
    set("starting");
    try {
      bridge = new PalmServiceBridge();
      bridge.onservicecallback = function (message) {
        var answer = {};
        try { answer = JSON.parse(message); } catch (e) {}
        if (mine === turn && answer.returnValue === false) fail();
      };
      bridge.call("luna://org.webosbrew.hbchannel.service/exec", JSON.stringify({
        command: "MIC_PORT=" + port + " MIC_TOKEN=" + token + " setsid node '" + file.replace(/'/g, "'\\''") + "' > /dev/null 2>&1 < /dev/null &"
      }));
    } catch (e) { return fail(); }
    connect(mine);
  }

  function fail() { stop(); set("failed"); }

  // The helper needs a moment before it answers.
  function connect(mine) {
    if (mine !== turn) return;
    var source = events = new EventSource(address + "/events?" + token), open = false;
    source.onopen = function () { open = true; };
    source.addEventListener("state", function (event) { if (mine === turn) set(JSON.parse(event.data)); });
    source.addEventListener("note", function (event) { if (mine === turn) last = { note: JSON.parse(event.data), at: Date.now() }; });
    source.onerror = function () {
      source.close();
      if (mine !== turn) return;
      if (open) timer = setTimeout(start, 1000);
      else if (Date.now() - began > START_MS) fail();
      else timer = setTimeout(connect, 300, mine);
    };
  }

  function stop() {
    turn++;
    clearTimeout(timer);
    if (events) events.close();      // the helper turns the microphone off when this closes
    events = last = null;
    set("off");
  }

  setInterval(function () {
    if (wanted && state !== "failed" && events) fetch(address + "/alive?" + token).catch(function () {});
  }, 2000);

  return {
    possible: possible,
    enabled: function () { return enabled && possible(); },
    toggle: function () {
      enabled = !enabled;
      localStorage.setItem("remote-mic", enabled ? "on" : "off");
      if (state === "failed") state = "off";
      changed(state);
    },
    // Said again and again: is the microphone needed now?
    want: function (on) {
      on = on && enabled && possible();
      if (on === wanted) return;
      wanted = on;
      if (on) start(); else stop();
    },
    state: function () { return state; },
    note: function () { return last && Date.now() - last.at < STALE_MS ? last.note : 0; },
    onChange: function (callback) { var before = changed; changed = function (state) { before(state); callback(state); }; }
  };
})();
