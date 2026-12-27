// Phones used as a microphone. They send the note they hear to phone-mic, and that passes it on to here.
var Phones = (function () {
  var STALE_MS = 400;
  var address = null, names = [], heard = [], changed = function () {};
  var singers = {};          // who queued what from a phone: { "queue entry|song": name }

  function use(url) {
    address = url;
    if (!url || !window.EventSource) return;
    var events = new EventSource(url + "/events");
    events.addEventListener("phones", function (event) { names = JSON.parse(event.data); changed(); });
    events.addEventListener("note", function (event) {
      var data = JSON.parse(event.data);
      heard[data.place] = { note: data.note, at: Date.now() };
    });
    events.addEventListener("singers", function (event) { singers = JSON.parse(event.data); changed(); });
    events.onerror = function () { names = []; changed(); };   // it connects again by itself
  }

  return {
    use: use,
    address: function () { return address; },
    // The name of the phone in that place (0 or 1), or nothing.
    name: function (place) { return names[place] || null; },
    names: function () { return names.filter(Boolean); },
    note: function (place) { var last = heard[place]; return last && Date.now() - last.at < STALE_MS ? last.note : 0; },
    singerOf: function (key) { return singers[key] || ""; },
    onChange: function (callback) { var before = changed; changed = function () { before(); callback(); }; }
  };
})();
