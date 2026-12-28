# A phone that sings what the song asks, 0.15 seconds late, as real phones are. Each next one starts 9 seconds later.
PHONES = """(function () {
  var notes = [], now = 0, names = ['Anna', 'Bob', 'Cleo', 'Dirk'], set = Singer.setNotes, draw = Singer.draw;
  Singer.setNotes = function (list) { notes = list; return set(list); };
  Singer.draw = function (time) { now = time; return draw.apply(this, arguments); };
  Phones.names = function () { return names; };
  Phones.name = function (place) { return names[place]; };
  Phones.note = function (place) {
    var at = now - 0.15, note = notes.filter(function (n) { return n.start <= at && n.end >= at; })[0];
    return note ? note.note + (at % 40 < place * 9 ? 4 : 0) : 0;
  };
})()"""
