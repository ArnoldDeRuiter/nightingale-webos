# Handover: working on this app in a new session

How the work goes, what was decided and why, what went wrong before, and how to test on the TV. State: 0.11.5, 2026-12-28.

Read first: `AGENTS.md` here (which file does what, and measured facts per part). This repo is public. Addresses, keys and
server setup are in the private repos next to it:

| Subject | Where |
| --- | --- |
| All machines, SSH, rules for every box | `../ebook/AGENTS.md` |
| The TV: getting in, what may be changed, lost SSH access | `../slopbro/TV-HANDOVER.md`, `../lgtv/AGENTS.md` |
| Nightingale, phone-mic and KaraokeDock on the server | `../unraid-playbook/docs/karaoke.md`, `karaoke-requests-and-public-access.md` |
| Backup of the Android signing key | `../unraid-playbook/docs/android-signing-key.md` |
| What users see | `README.md`, `docs/phone-microphone.md`, `docs/video-backgrounds.md` |

## The parts

- **Nightingale** (server, not ours): separates the voice, times the lyrics, keeps songs, queue, singers and scores.
- **This app** on the TV: all screens, the sound, the notes, the score.
- **phone-mic** (`phone-mic/`, on the server): passes the notes that phones hear to the TV. Web page or Android app.
- **KaraokeDock**, our branch `lidarr-requests` (on the server): song requests through Lidarr.

## Agreements with Captain

- **Ask before starting, closing or installing anything on the TV.** Somebody may be watching. Installing closes the app
  when it is open. Reading (SSH, a list of running apps) is fine.
- Ask before every push, release and change on the server, each time. "Yes" to one release is not a yes to the next.
- After building something: say what was tested, how, and what was not. Then ask one question with everything that needs a yes.
- Nothing on the server or TV that is not in a playbook: pull changes back into the matching repo.
- **Posts and comments to Nightingale's maintainer are written by Captain.** A draft as an example is fine. Pull
  requests with code are fine.
- Never copy Nightingale's code (GPL-3.0, we are MIT). Reading it to learn the commands is fine.
- Commits: one line, no body. No address of our own, no names and no lyrics in this repo.

## Decisions

| Decision | Why |
| --- | --- |
| Own screens instead of Nightingale's web page in a frame | Made for the arrow keys, large text, and care for OLED |
| No framework, no build step | One person and a TV; a changed file can be copied to the TV and tried |
| No function on colour buttons or on holding a button | The remote in use has no colour buttons, and over infrared a held OK arrives as separate presses |
| Web Audio, not `<audio>` | Music and singer stay exactly together, and the lyrics get an exact clock |
| Notes found on the TV, from the singer's track | Nightingale gives no notes; it takes 3 seconds |
| Key and tempo made by the server, practising speed by the TV | The server sounds better and gives matching lyrics. One slow line must be there at once |
| The octave does not count for the score | Men and women sing the same song an octave apart |
| Phones send notes, not sound | Little delay, nothing private leaves the phone, and no echo from the TV |
| The remote's microphone through a helper as root | Apps cannot open it. The helper ends itself when the app stops asking |
| Notes without words are left out (0.8.0) | Instruments leak into the singer's track, up to 21% of the note time |
| Lines are divided by us when taking turns | The lyrics do not say who sings what |
| Video streams from the server | Nothing is stored on the TV. Our server has one long film for each of the five subjects |
| Lyrics and notes are drawn 130 ms late, microphones are counted without that | The TV's sound comes later than the clock. 130 ms is partly an estimate, so the pause menu can change it |
| After a song the app waits until somebody says who sang. The screen may go dark; counting down then stands still | People talk and laugh first, and the panel needs its rest (Captain, 2026-12-28). It was 30 seconds, and then the score was lost |
| The screen saver stays away until two minutes after a song | Nobody touches the remote during a song, so it would cover the score at once. Captain tried it without the two minutes on 2026-12-28 and wanted them back. Our own dark screen comes after one minute and stops every countdown, so nothing is skipped by the time the screen saver may come |
| Requests go through KaraokeDock, not straight to Lidarr | Lidarr only knows whole albums. KaraokeDock finds one song, copies it to Nightingale, times the lyrics and queues it |
| A video waits for the sound, never the other way | The TV restarts a video after every jump or change of speed |
| Requests may add music, never replace files | Captain's own music comes first |
| Removing a song keeps its file for 30 days | One wrong press on a remote must not lose anything |
| What Nightingale made of a removed song stays as long as its file | It goes by the content of the file, so a song that is put back is ready at once |
| Pictures in the README never show real lyrics | The repo is public. `test/pictures.py` puts other words there |
| Long lists draw only the 7 rows that fit | Fast with any number of songs, and nothing to animate |

## Working on it

1. Read the part you change, and `AGENTS.md` for it. Check on the real server or TV instead of assuming.
2. Change it, `node --check` the file, then test in Chrome.
3. When it touches sound, video, microphones or keys: test on the TV too. Chrome did not show the refused clip, the bars
   beside portrait clips, or the video that ran out of step.
4. Update `README.md` for users and `AGENTS.md` for facts that cost time to find. Commit.
5. Ask, then release.

### Testing in Chrome

`test/page.py` starts Chrome with the app and keeps commands that would change the server inside the page.

```sh
python3 -m venv ~/.venvs/cdp && ~/.venvs/cdp/bin/pip install websocket-client
NIGHTINGALE=http://192.168.1.10:64448 ~/.venvs/cdp/bin/python test/example.py
```

`test/example.py` sings a whole song with four pretend phones in seconds. Run it after every change, and copy it for a new test.

- Give every Chrome its own port, then tests can run at the same time.
- Replacing `Singer.setNotes` from outside does not catch calls inside `js/singer.js` (`transpose`, `retime`). A test that
  keeps its own copy of the notes has to replace those too.
- Something that must really change the server (key, tempo): `Chrome(allow="shift_tempo|shift_key")`, write down the state
  first and put it back. The made sound files stay in Nightingale's cache.
- Real microphones: `--use-fake-ui-for-media-stream --use-fake-device-for-media-stream` gives Chrome two, and
  `--use-file-for-fake-audio-capture=<wav>` plays a file.
- Leave a song in a test with `Player.stop()`, and never let one end: that can save a score.

Pictures of the README: `test/pictures.py` makes them again; look at them before a commit.

### Testing on the TV

`tvtje` is the SSH name of the TV. `luna-send` prints nothing without `ssh -tt`.

```sh
APP=nl.arnolderuiter.nightingale; DIR=/media/developer/apps/usr/palm/applications/$APP

# What is on the screen now? Look before doing anything.
ssh -tt tvtje 'luna-send -n 1 -f luna://com.webos.applicationManager/getForegroundAppInfo "{}"'

# Try a changed file without a release. Then reload: location.reload() over the tunnel below.
scp js/film.js tvtje:$DIR/js/

# Start the app (only after a yes).
ssh -tt tvtje 'luna-send -n 1 -f luna://com.webos.applicationManager/launch "{\"id\":\"nl.arnolderuiter.nightingale\"}"'

# Control it: this tunnel, then the TV class of test/page.py.
ssh -f -N -L 9977:127.0.0.1:9998 tvtje

# A picture of the screen, video included. The screenshot of the DevTools misses the video.
ssh -tt tvtje "luna-send -n 1 -f luna://com.webos.service.capture/executeOneShot '{\"path\":\"/tmp/screen.jpg\",\"method\":\"DISPLAY\",\"format\":\"JPEG\",\"width\":1280,\"height\":720}'"
scp tvtje:/tmp/screen.jpg . && ssh tvtje rm /tmp/screen.jpg
```

```python
import sys; sys.path.insert(0, "test")
from page import TV
tv = TV()
tv.song("part of a title"); print(tv.choices()); tv.choose("Sing now")
tv.until("Player.ready()"); tv.run("Player.seek(60)"); print(tv.run("Backdrop.label()")); tv.run("Player.pause()")
print(tv.errors)
```

- Useful in `run`: `Player`, `Singer`, `Backdrop`, `Film`, `Phones`, `Remote`, `Range`, `Api`, all global.
- Nothing is blocked on the TV. Sound comes out of the speakers, and the end of a song can save a score.
- A file from this computer: its firewall refuses the TV. Serve it on 127.0.0.1 and open
  `ssh -f -N -R 127.0.0.1:18555:127.0.0.1:18555 tvtje`; the TV then finds it at `http://127.0.0.1:18555`. A video needs a
  server that answers `Range`; Python's `http.server` does not.
- Pretend phones: post `{"id":"t1","name":"Anna","colours":4,"note":60}` to `/sing` of phone-mic, at least every
  0.4 seconds to be seen as singing. A phone is gone after 5 seconds.
- Node on the TV is version 16: in a helper use `response.on("close")`, not `request.on("close")`.
- Screen saver: `luna://com.webos.service.tvpower/power/turnOnScreenSaver` during a song without a video background, then
  `getPowerState`. It must stay `Active`, and the app must have been asked. `Screen Off` means that somebody switched the
  screen off: the test says nothing then.
- Leave a song with Back once. A second Back in the song list opens the TV's question to close the app.
- Tell Captain before a test that forces something on the TV. The screen saver of a test looked like a new fault.
- Afterwards: back to the song list, settings as they were (`localStorage`: `background`, `singers`), tunnels closed, files
  in `/tmp` removed.

### Releasing and installing

```sh
ghm release create 0.9.2 --title 0.9.2 --target master --notes-file notes.md   # after pushing; builds ipk, apk and repo.json
ghm release view 0.9.2 --json assets -q '.assets[].name'                       # wait for all three
ghm workflow run update.yml --repo ArnoldDeRuiter/webos-apps                   # the list of all our apps, by hand
```

Do not change the version in `appinfo.json`: the tag decides. Compare the ipk with the checksum in `repo.json`, then:

```sh
IPK=nl.arnolderuiter.nightingale_0.9.2_all.ipk
scp $IPK tvtje:/tmp/
# Shows the progress and stops after 45 seconds. "installed" is the end.
ssh -tt tvtje "timeout 45 luna-send -i -f luna://com.webos.appInstallService/dev/install '{\"id\":\"com.ares.defaultName\",\"ipkUrl\":\"/tmp/$IPK\",\"subscribe\":true}'"
ssh tvtje "rm /tmp/$IPK; grep version $DIR/appinfo.json"
```

This does not start the app. Homebrew Channel on the TV can do the same update from the list.

When `phone-mic/` or `js/pitch.js` changed, the helper on the server needs a new build too: the command is in
`../unraid-playbook/docs/karaoke.md`. It builds from `master` on GitHub, so push first. A change that old Android apps
cannot handle must be guarded in `phone-mic/server.js`, as with `colours`: people do not all update.

## What went wrong before

| Problem | Cause, and what to do |
| --- | --- |
| A test changed the key of a real song | Only `Api.command` was blocked. Block `window.fetch`, as `test/page.py` does |
| Bars and lyrics came before the voice (first real song) | The notes were right, within 0.1 s after the voice in 10 songs. The TV's sound is later than the clock |
| The screen saver came during a song | The TV keeps the client name of an app that is gone, and never asks a second one with it. Also: with a video background it stays away by itself, so test without one |
| Text fields closed at once when opened with OK | The same press also sent the empty field. `focusField` waits until OK is let go. In a test, send Enter with text before the release |
| The name field closed while typing | A 30 second timer did not see the TV's keyboard |
| A background video stood still halfway or never began | The TV stops in an MP4 in fragments, and going back to 0 does nothing: load it again. A big clip needs seconds to begin, so wait 15 seconds before that |
| A film was 80 seconds too short | Two runs of the same script wrote to the same files. Check the length of a film, not only that it exists |
| 0.11.2 went out with two fixes that did not work on the TV | They had only been tried in Chrome. Copy the files to the TV and test there before a release |
| Deezer's `artist:"name"` search gives nothing or junk | It stopped working. KaraokeDock asks for the artist, then for the top songs |
| The highlight lost frames | Repainting something large at the same moment. Measure with `requestAnimationFrame` on the TV |
| A song's video ran behind on the TV | Small speed corrections. See the video lines in `AGENTS.md` |
| A video started twice | `Film.stop` told `js/backdrop.js`, which started it again inside the first start. Callbacks that call back: check them |
| A song was "ready" and then not | KaraokeDock lets Nightingale prepare it twice. `hold` in `js/app.js` |
| Key -3 sounded like -5 | A fault in Nightingale 1.5.0. Always use `Api.setKey` |
| The TV seemed to hang now and then | Its Bluetooth crashed and the remote dropped out, not this app |
| "The remote does not work as microphone", said too early | The singer barely sang. A low score is no proof; use the delay test or a known tune |
| The phone gives no microphone | The page needs https, and the certificate has to be accepted once |
| Dots on the TV follow the music | The phone is too far from the mouth, or the delay was never measured |

## Not tried yet

- A real video file as a song. There are none in the library; a test clip stood in for one.
- The lyrics timing of 130 ms, by ear, with somebody singing.
- The date trick in `docs/video-backgrounds.md` against Nightingale deleting clips. It was only read in the code.
- Three or four people really singing, and a USB microphone in the TV.
- The Android app of 0.9.0 on a phone. It was only built.
- One whole song sung properly with the remote.

## Ideas

- A PIN for removing songs: now everybody on the network can.
- Asking for a whole album or several songs at once from the search.
- Requesting a song with its music video, which this app then shows behind the lyrics. Put aside by Captain; the plan is in
  `../unraid-playbook/docs/karaoke-music-videos-plan.md`.
- Real duets: who sings which line of the original. Large, because no source has it; put aside by Captain.
- The first jump of a song's video takes up to 8 seconds to settle. Making videos with a keyframe every second on the server would
  shorten it.
- Our server has one clip per subject and never gets more: our own Nightingale image has no Pixabay key (`PIXABAY_API_KEY`).
  Its first clips were bad (nature portrait, space a creek in fragments, city 10 bits), so since 2026-12-28 it has one own
  film of about ten minutes per subject: `../unraid-playbook/docs/karaoke-backgrounds.md`.
- `SPARE` in `js/film.js`: countryside is shown when a subject has nothing that fits the TV.
- Even a good clip stands still for 0.4 s when it starts again on the TV. Only a film longer than the song hides that.
- Nightingale downloads portrait clips too, and they count towards its six. Only Nightingale can change that.
- Notes of instruments during the words are still shown.

## Elsewhere

- [Nightingale](https://github.com/rzru/nightingale), and our post about this app: discussion 242 there. Its commands are in
  `app-api/src/lib.rs`, their arguments and answers in `client/src/types/`.
- Open pull requests at Nightingale: 238 (order of words), 239 (Intel Arc), 241 (missing song in the queue), 243 (key).
  When 243 is in a release, `Api.setKey` can become simpler.
- [KaraokeDock pull request 16](https://github.com/haggardj2/KaraokeDock/pull/16) for song requests.
- [webos-apps](https://github.com/ArnoldDeRuiter/webos-apps): the list of all our apps for Homebrew Channel.
