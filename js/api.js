// The Nightingale server: commands, files and live events. An installed app may call it directly, without CORS.
var Api = (function () {
  var base = null;
  var requests = null;    // KaraokeDock with song requests, when there is one
  var socket = null;
  var retry = null;
  var listeners = {};

  function command(name, args) {
    return fetch(base + "/api/cmd/" + name, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(args || {})
    }).then(function (response) {
      if (!response.ok) return response.text().then(function (text) { throw new Error(text || "HTTP " + response.status); });
      return response.status === 204 ? null : response.json();
    });
  }

  // For state the phone remote shows: the song must go on when the server misses one.
  function publish(name, args) {
    command(name, args).catch(function () {});
  }

  // ---- Key and tempo. The server makes the new sound and says when it is done.

  var NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"], KEY_MS = 90000;
  var shifting = null;

  function shift(song, name, args) {
    return new Promise(function (resolve, reject) {
      var timer = setTimeout(function () { finish("The server took too long"); }, KEY_MS);
      function finish(error) {
        clearTimeout(timer);
        shifting = null;
        if (error) reject(new Error(error)); else resolve();
      }
      shifting = function (done) { if (done.file_hash === song.file_hash) finish(done.error); };
      args.fileHash = song.file_hash;
      command(name, args).catch(function (error) { finish(error.message); });
    });
  }

  function shiftKey(song, steps) {
    var parts = /^([A-G]#?)(.*)$/.exec(song.key || "");
    if (!parts) return Promise.reject(new Error("The key of this song is not known"));
    return shift(song, "shift_key", {
      key: NAMES[(NAMES.indexOf(parts[1]) + steps + 12) % 12] + parts[2], pitchRatio: Math.pow(2, steps / 12), keyOffset: steps
    });
  }

  function busy() { return shifting ? Promise.reject(new Error("The server is still changing another song")) : null; }

  // tempo: 1 is normal, in steps of 0.1. The lyrics the server gives after this fit the new tempo.
  function setTempo(song, tempo) {
    if ((song.tempo || 1) === tempo) return Promise.resolve();
    return busy() || shift(song, "shift_tempo", { tempo: tempo }).then(function () { song.tempo = tempo; });
  }

  // Back to the original first: Nightingale 1.5.0 starts from the key in use, but counts from the original one.
  function setKey(song, steps) {
    if (song.key_offset === steps) return Promise.resolve();
    return busy() || shiftKey(song, 0).then(function () {
      song.key_offset = 0;
      return steps ? shiftKey(song, steps) : null;
    }).then(function () { song.key_offset = steps; });
  }

  function listen() {
    clearTimeout(retry);
    var mine = socket = new WebSocket(base.replace(/^http/, "ws") + "/ws");
    mine.onopen = function () { emit("connected"); };
    mine.onmessage = function (message) {
      var event;
      try { event = JSON.parse(message.data); } catch (e) { return; }
      emit(event.type, event.payload);
    };
    mine.onclose = function () {
      if (mine === socket) retry = setTimeout(listen, 3000);
    };
  }

  function emit(type, payload) {
    if ((type === "shift-key-done" || type === "shift-tempo-done") && shifting) shifting(payload);
    if (listeners[type]) listeners[type](payload);
  }

  return {
    command: command,
    publish: publish,
    setKey: setKey,
    setTempo: setTempo,
    on: function (type, callback) { listeners[type] = callback; },
    use: function (address) {
      base = address.replace(/\/$/, "");
      if (socket) { var old = socket; socket = null; old.close(); }
      listen();
    },
    file: function (path) { return base + "/api/asset?path=" + encodeURIComponent(path); },
    // Song requests go to KaraokeDock, which finds the song and has Nightingale prepare it.
    requests: function (address) { requests = address; },
    canRequest: function () { return !!requests; },
    ask: function (path, body) {
      return fetch(requests + "/api/wishes" + path, body && {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body)
      }).then(function (response) {
        return response.json().then(function (result) {
          if (!response.ok) throw new Error(result.error || "HTTP " + response.status);
          return result;
        });
      });
    },
    remote: function () { return fetch(base + "/api/remote").then(function (r) { return r.json(); }); },
    // Every song, a page at a time.
    songs: function () {
      var all = [], size = 500;
      function page() {
        return command("load_songs", { params: { filters: {}, skip: all.length, take: size } }).then(function (result) {
          all = all.concat(result.processed);
          return result.processed.length === size ? page() : all;
        });
      }
      return page();
    }
  };
})();
