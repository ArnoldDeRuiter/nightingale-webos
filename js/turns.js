// Two singers taking turns. Songs do not say who sings what, so the lines are divided: a few for one, a few for the
// other, and lines that come back (the chorus) for both.
var Turns = (function () {
  var BOTH = 2, SECONDS = 7, GAP = 4;

  function plain(text) { return text.toLowerCase().replace(/[\s.,!?;:()"'’…-]+/g, " ").trim(); }

  // Gives every line a place: 0, 1 or BOTH.
  function divide(lines) {
    var count = {}, turn = 0, began = null, spoken = [0, 0];
    lines.forEach(function (line) { var text = plain(line.text); count[text] = (count[text] || 0) + 1; });
    var times = lines.map(function (line) { return count[plain(line.text)]; }), least = 2;
    // At most half of the song together: when more comes back, only what comes back most.
    while (times.filter(function (n) { return n >= least; }).length > lines.length / 2) least++;
    return lines.map(function (line, i) {
      if (times[i] >= least) { began = null; return BOTH; }
      var before = lines[i - 1];
      if (began === null || line.start - began >= SECONDS || line.start - before.end > GAP) {
        // After a chorus the one who sang least goes on.
        turn = began === null ? (spoken[1] < spoken[0] ? 1 : 0) : 1 - turn;
        began = line.start;
      }
      spoken[turn] += line.end - line.start;
      return turn;
    });
  }

  // Who sings a note: whoever has the line that began last.
  function owners(notes, lines, places) {
    var index = 0;
    return notes.map(function (note) {
      var middle = (note.start + note.end) / 2;
      while (index < lines.length - 1 && lines[index + 1].start - 0.3 <= middle) index++;
      return places[index];
    });
  }

  return { BOTH: BOTH, divide: divide, owners: owners };
})();
