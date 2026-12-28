"""Makes the pictures of README.md again, in docs/pictures.
NIGHTINGALE=http://192.168.1.10:64448 KARAOKEDOCK=http://192.168.1.10:64450 python test/pictures.py "part of a title" "artist to search"
Needs ffmpeg. The words of the song are replaced by our own: lyrics do not belong in a public repo."""
import os, subprocess, sys, tempfile, time
from page import Chrome, OK, BACK, APP

FOLDER = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "docs", "pictures")
title, artist = sys.argv[1:3]
os.makedirs(FOLDER, exist_ok=True)
page = Chrome(9520, allow="fetch_pixabay_videos")


def save(name):
    with tempfile.NamedTemporaryFile(suffix=".png") as raw:
        page.picture(raw.name)
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", raw.name, "-vf", "scale=1280:-1", "-q:v", "4", f"{FOLDER}/{name}.jpg"], check=True)
    print(name)


try:
    from example_phones import PHONES
    page.run(f"Api.requests('{os.environ['KARAOKEDOCK']}'); document.getElementById('request-action').hidden = false")
    page.song(title)
    page.key(BACK)
    time.sleep(12)    # covers that are not in the files come from the internet
    save("songs")

    page.run("document.getElementById('request-action').click()")
    time.sleep(.5)
    page.run("document.getElementById('wanted').value = %r; document.getElementById('search').dispatchEvent(new Event('submit', {cancelable: true}))" % artist)
    page.until("document.getElementById('place').textContent.includes(' of ')")
    save("request")
    page.key(BACK)

    page.run("""window.__ask = Api.ask; Api.ask = function () { return Promise.resolve([
      { id: 'a', artist: 'Toto', title: 'Rosanna', daysLeft: 30 }, { id: 'b', artist: 'ABBA', title: 'Waterloo', daysLeft: 12 }]); };
      [...document.querySelectorAll('#menu .action')].pop().click()""")
    time.sleep(.3)
    page.choose("Removed songs")
    save("removed")
    page.key(BACK)
    page.run("Api.ask = __ask; 1")

    page.run(PHONES)
    page.run("localStorage.setItem('singers', '4'); Singer.open(Player.audio(), 4)")
    page.song(title)
    page.choose("Sing now")
    page.until("Player.ready() && Singer.hasNotes()")
    page.run("Backdrop.select('video-countryside'); Player.seek(60)")
    page.until("Film.shown()", 20)
    time.sleep(5)
    page.run("Player.pause()")
    page.run("""document.getElementById('sheet').hidden = true;
      document.getElementById('line').textContent = 'The words fill up while you sing';
      document.getElementById('next').textContent = 'and the next line waits below';""")
    save("four-singers")
    print("errors:", page.errors)
finally:
    page.close()
