// Cleans the notes that were found in the singer's track. Instruments leak into that track, so not every note is sung.
var Notes = (function () {
  var EDGE = 0.15;              // seconds: words are timed a little too tight
  var ENOUGH = 0.6;             // when less of the notes falls on words than this, the words are timed wrong
  var QUIET = 0.1;              // 20 dB softer than the usual note: not the singer
  var LONE = 0.4, NEAR = 0.5, JUMP = 8;

  function length(list) { return list.reduce(function (sum, n) { return sum + n.end - n.start; }, 0); }

  function onWords(notes, lines) {
    var words = [], i = 0;
    lines.forEach(function (line) { words = words.concat(line.words); });
    words = words.filter(function (w) { return w.end >= w.start; }).sort(function (a, b) { return a.start - b.start; });
    if (!words.length) return notes;
    var latest = 0, until = words.map(function (w) { return latest = Math.max(latest, w.end); });   // words can overlap
    var kept = notes.filter(function (n) {
      while (i < words.length && until[i] + EDGE <= n.start) i++;
      return i < words.length && words[i].start - EDGE < n.end;
    });
    return length(kept) >= ENOUGH * length(notes) ? kept : notes;
  }

  function loudness(n, samples, rate) {
    var sum = 0, count = 0;
    for (var i = Math.floor(n.start * rate); i < n.end * rate && i < samples.length; i += 4) { sum += samples[i] * samples[i]; count++; }
    return count ? Math.sqrt(sum / count) : 0;
  }

  function loudEnough(notes, buffer) {
    var samples = buffer.getChannelData(0);
    var loud = notes.map(function (n) { return loudness(n, samples, buffer.sampleRate); });
    var usual = loud.slice().sort(function (a, b) { return a - b; })[loud.length >> 1];
    return notes.filter(function (n, i) { return loud[i] >= QUIET * usual; });
  }

  // One short note far from both of its neighbours: mostly the right note in the wrong octave, otherwise a mistake.
  function withoutJumps(notes) {
    var list = [];
    notes.forEach(function (n, i) {
      var before = notes[i - 1], after = notes[i + 1];
      if (before && after && n.end - n.start < LONE && n.start - before.end < NEAR && after.start - n.end < NEAR) {
        var up = n.note - before.note, down = n.note - after.note, middle = (before.note + after.note) / 2;
        if (Math.abs(up) > JUMP && Math.abs(down) > JUMP && up * down > 0) {
          var moved = n.note - 12 * Math.round((n.note - middle) / 12);
          if (Math.abs(moved - middle) < 4) list.push({ start: n.start, end: n.end, note: moved });
          return;
        }
      }
      list.push(n);
    });
    return list;
  }

  return {
    // lines: the lyrics, with the time of every word. buffer: the singer's track.
    clean: function (notes, lines, buffer) {
      return notes.length ? withoutJumps(loudEnough(onWords(notes, lines), buffer)) : notes;
    }
  };
})();
