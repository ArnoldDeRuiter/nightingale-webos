// Covers for songs whose file has none inside: looked up once by artist and title in Apple's public music search.
var Covers = (function () {
  var URL_START = "https://itunes.apple.com/search?entity=song&limit=10&term=";
  var EVERY_MS = 3500, AGAIN_MS = 7 * 24 * 3600 * 1000, FAILED_MS = 10 * 60 * 1000;   // the search allows about 20 questions a minute
  var OTHER = /\b(live|remix|mix|karaoke|tribute|demo|cover|instrumental)\b/;
  var known = {}, waiting = [], busy = false, quietUntil = 0, found = function () {};

  try { known = JSON.parse(localStorage.getItem("covers")) || {}; } catch (e) {}

  function plain(text) {
    return text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\(.*?\)|\[.*?\]/g, " ").replace(/&/g, "and").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  }

  // The right song by the right artist, and rather from the same album than from a collection.
  function pick(song, results) {
    var artist = plain(song.artist), title = plain(song.title), album = plain(song.album || ""), best = null, most = -1;
    results.forEach(function (hit) {
      if (!hit.artworkUrl100 || plain(hit.artistName) !== artist || plain(hit.trackName) !== title) return;
      var points = (plain(hit.collectionName || "") === album ? 2 : 0) + (OTHER.test((hit.trackName + " " + hit.collectionName).toLowerCase()) ? 0 : 1);
      if (points > most) { most = points; best = hit; }
    });
    return best ? best.artworkUrl100.replace(/\/\d+x\d+[^/]*$/, "/600x600bb.jpg") : "";
  }

  function next() {
    var item = waiting[0];
    if (busy || !item) return;
    busy = true;
    fetch(URL_START + encodeURIComponent(item.song.artist + " " + item.song.title.replace(/\(.*?\)|\[.*?\]/g, ""))).then(function (response) {
      if (!response.ok) throw new Error();
      return response.json();
    }).then(function (answer) {
      known[item.key] = { url: pick(item.song, answer.results), at: Date.now() };
      localStorage.setItem("covers", JSON.stringify(known));
      if (known[item.key].url) found();
    }).catch(function () {
      // No internet, or the clock of the TV is wrong and certificates look invalid: leave it for a while.
      waiting = [];
      quietUntil = Date.now() + FAILED_MS;
    }).then(function () {
      waiting.shift();
      setTimeout(function () { busy = false; next(); }, EVERY_MS);
    });
  }

  return {
    // The address of the cover, or nothing yet; onFound tells when there is a new one.
    get: function (song) {
      var key = plain(song.artist) + "|" + plain(song.title), entry = known[key];
      if (entry && (entry.url || Date.now() - entry.at < AGAIN_MS)) return entry.url;
      if (Date.now() < quietUntil) return "";
      if (!waiting.some(function (item) { return item.key === key; })) { waiting.push({ key: key, song: song }); next(); }
      return "";
    },
    onFound: function (callback) { found = callback; }
  };
})();
