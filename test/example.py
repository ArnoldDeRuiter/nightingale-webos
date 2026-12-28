"""Sings a song in Chrome with four pretend phones, as a check that nothing broke, and as an example for new tests.
NIGHTINGALE=http://192.168.1.10:64448 python test/example.py ["part of a title"]"""
import sys
from page import Chrome, OK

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

page = Chrome()
try:
    page.run(PHONES)
    title = sys.argv[1] if len(sys.argv) > 1 else page.run("(document.querySelector('.card:not(.queue):not(.waiting) .name') || {}).textContent || document.getElementById('focused-title').textContent")
    page.song(title)
    print("before the song:", page.choices())
    page.choose("Sing now")
    print("plays after", page.until("Player.ready()"), "s, notes after", page.until("Singer.hasNotes()"), "s more")
    page.key(OK)
    print("in the pause:", page.choices())
    # The whole song in a moment, without waiting for the sound.
    page.run("(function(){for(var t=0;t<Player.song().duration_secs-6;t+=.05)Singer.draw(t,true)})()")
    scores = page.run("Singer.scores().map(s=>[s.color,s.name,s.score])")
    print("scores:", scores)
    print("kept from the server:", sorted(set(page.run("__blocked"))))
    print("errors:", page.errors)
    order = [score for _, _, score in scores]
    assert len(order) == 4 and order[0] > 950 and order == sorted(order, reverse=True) and not page.errors, "Something is wrong"
    print("all good")
finally:
    page.close()
