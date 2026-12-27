// Which key suits a singer. Learned from the notes they reached and missed, per name, and kept on the TV.
var Range = (function () {
  var ENOUGH = 40, SURE = 1.5, UNKNOWN = 2, OLDER = 0.8;   // seconds sung in all, seconds on a note, half notes, weight
  var MAX = 5;

  function load(key) { try { return JSON.parse(localStorage.getItem(key)) || {}; } catch (e) { return {}; } }

  // What was kept of songs before 0.8.0 had the instruments' notes in it.
  if (localStorage.getItem("songs-made") !== "0.8.0") {
    localStorage.removeItem("songs");
    localStorage.setItem("songs-made", "0.8.0");
  }

  // heard: { note: [seconds tried, seconds right] }
  function add(name, heard) {
    var all = load("ranges"), mine = all[name] || {};
    Object.keys(mine).forEach(function (note) { mine[note] = mine[note].map(function (s) { return Math.round(s * OLDER * 100) / 100; }); });
    Object.keys(heard).forEach(function (note) {
      var old = mine[note] || [0, 0];
      mine[note] = [0, 1].map(function (i) { return Math.round((old[i] + heard[note][i]) * 100) / 100; });
    });
    all[name] = mine;
    localStorage.setItem("ranges", JSON.stringify(all));
  }

  // The lowest and highest note that went right more often than not. Where nothing higher (or lower) was tried,
  // a little more is assumed to be possible.
  function of(name) {
    var heard = load("ranges")[name] || {}, total = 0;
    var tried = Object.keys(heard).map(Number).sort(function (a, b) { return a - b; });
    tried.forEach(function (note) { total += heard[note][1]; });
    if (total < ENOUGH) return null;
    var good = tried.filter(function (note) {
      var time = 0, right = 0;
      [note - 1, note, note + 1].forEach(function (n) { if (heard[n]) { time += heard[n][0]; right += heard[n][1]; } });
      return time >= SURE && right >= time / 2 && heard[note][1] > 0;
    });
    if (!good.length) return null;
    var low = good[0], high = good[good.length - 1], below = 0, above = 0;
    tried.forEach(function (note) { if (note < low) below += heard[note][0]; if (note > high) above += heard[note][0]; });
    return { low: low - (below < SURE ? UNKNOWN : 0), high: high + (above < SURE ? UNKNOWN : 0) };
  }

  // How long a song stays on every note: { note: seconds }, in its original key.
  function measure(notes, offset) {
    var song = {};
    notes.forEach(function (n) {
      var note = Math.round(n.note - offset);
      song[note] = Math.round(((song[note] || 0) + n.end - n.start) * 100) / 100;
    });
    return song;
  }

  // Half notes from the original key. Any octave will do, too high is worse than too low, and a small step is better.
  // Counts how far the notes are out of reach, by how long they last: a few extreme ones do not decide it.
  function steps(song, singer) {
    var best = 0, least = Infinity, notes = Object.keys(song).map(Number), total = 0;
    notes.forEach(function (note) { total += song[note]; });
    for (var step = -MAX; step <= MAX; step++) for (var octave = -24; octave <= 24; octave += 12) {
      var cost = 0.1 * Math.abs(step);
      notes.forEach(function (note) {
        var sung = note + step + octave;
        cost += (2 * Math.max(0, sung - singer.high) + Math.max(0, singer.low - sung)) * song[note] / total;
      });
      if (cost < least - 1e-9) { least = cost; best = step; }
    }
    return best;
  }

  return {
    add: add, of: of, steps: steps, MAX: MAX,
    names: function () { return Object.keys(load("ranges")).filter(of); },
    // The notes of a song, once they are known.
    song: function (hash) { return load("songs")[hash]; },
    keepSong: function (hash, notes, offset) {
      var all = load("songs");
      all[hash] = measure(notes, offset);
      localStorage.setItem("songs", JSON.stringify(all));
      return all[hash];
    }
  };
})();
