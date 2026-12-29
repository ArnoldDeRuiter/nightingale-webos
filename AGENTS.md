# AGENTS.md

Read `~/git/personal/slopbro/TV-HANDOVER.md` first for the TV's IP/SSH
access, CDP, and standing rules. This file covers what's specific to this repo.

**`docs/HANDOVER.md`**: how the work goes, agreements, decisions, testing in Chrome and on the TV, releasing, and what is still open.
Keep it up to date.

## What this is

`type: web` Homebrew app (`nl.arnolderuiter.nightingale`): our own TV screens on
top of the API of a self-hosted Nightingale server. No framework, no build step.

- `js/api.js`: commands (`/api/cmd/<name>`), files (`/api/asset`), events (`/ws`)
- `js/player.js`: sound, lyrics, and what the phone remote shows
- `js/pitch.js`: which note is sung; `js/singer.js`: note lane, microphone, score
- `js/notes.js`: cleans the notes `js/pitch.js` found, for the lane, the score and the key. Measured on 9 songs
  (2026-12-28): 0 to 21% of the note time had no words, notes 20 dB under the usual one were at most 2.5%, and 184 of 220
  lone jumps were the right note in the wrong octave. Notes of instruments during the words stay in
- `js/film.js`: video as background, and a video song's own picture kept in step with the sound; `js/backdrop.js` decides
  what shows. `ensure_playable_source_video` gives the path of a playable version
- `js/turns.js`: which lines are for which singer. Nightingale's lyrics have no singer in them (checked 2026-12-27)
- `js/range.js`: learns each singer's range (`localStorage` `ranges`) and suggests a key, from how long a song stays
  on each note (`songs`). `heard` in `js/singer.js` keeps the notes tried and hit in the singer's own octave
- `js/stretch.js`: slower sound for practising (`setLoop` and `slowDown` in `js/player.js`); `js/delay.js`: measures how
  late a microphone is with a tune from the TV itself. Kept in `localStorage` `delays`, by phone name
- `js/phones.js` and `phone-mic/`: phones as microphone; `js/covers.js`: missing covers
- `phone-app/`: the same microphone as an Android app, plain Java without Gradle or libraries. `Pitch.java` is
  `js/pitch.js` in Java: change both. It talks plain http to phone-mic. It reads the code on the TV with ZXing.
  A release builds and signs the apk with the secrets `ANDROID_KEYSTORE_B64` and `ANDROID_KEYSTORE_PASSWORD`; the
  key's backup is in unraid-playbook, `docs/android-signing-key.md`.
- Testing `phone-app/` in the emulator (37.2, API 35): its own ways to feed sound into the microphone fail or give
  silence, and without a sound card Android makes a tone of note 57 itself, which looks like success. What works:
  start with `-writable-system`, `adb root`, `adb remount` (reboot once), put a melody in `mic.raw`, build
  `phone-app/test/microphone.c` with `gcc -O2 -shared -fPIC -nostdlib -fno-stack-protector -fno-builtin
  -fcf-protection=none -Wl,-soname,libtinyalsav2.so -Wl,--hash-style=both -Wl,-z,max-page-size=16384`, push it over
  `/vendor/lib64/libtinyalsav2.so` and run `setprop ctl.restart vendor.audio-hal`. For the camera:
  `-camera-back imagefile:<picture 1280x720>`; only the left part shows, with its middle at about x = 363.
  `phone-mic/songs.html` is the songs page for browsers and, in a WebView over http, for the Android app.
  Always test the apk that `build.sh` makes: R8 can remove code that is only used on the phone.
- `js/remote.js` and `helper/remote-mic.js`: the TV's own remote as microphone. The app starts the helper as root through
  Homebrew Channel, on 127.0.0.1 with a random port and token; it ends itself when the app closes or stops asking.
  LG's service `com.webos.service.voiceinput.hidraw` lists the remote only while it is awake, gives 16 kHz sound on a
  socket, and stops after 10 seconds unless `restartTimer` is called (tried on webOS 26 with an MR25GA, 2026-12-27).
  `luna-send` prints nothing into a Python pipe, but does into one from Node
- `js/app.js`: server address, song grid, queue, keys

Root is only used for the remote's microphone, and to read the optional `/var/lib/webosbrew/nightingale.json`,
which wins over `localStorage`; `../lgtv` (`ansible/site.yml`, section 7) writes it.

Nightingale is GPL-3.0 and this repo is MIT: do not copy code from it. Its logo in
`icon.png` and `splash.png` is the exception, and the README says so.

This repo is public: keep our own server address out of it.

## Build

```sh
sh build.sh
```

Hand-rolled `.ipk`, version from `appinfo.json`. **Don't hand-bump the
version**: CI derives it from the release tag. Publishing a GitHub release
builds the ipk and `repo.json`.

## Testing

See `docs/HANDOVER.md`: `test/page.py` drives the app in Chrome and on the TV, `test/example.py` is the check to run after
every change. Changes to `appinfo.json` only count after a real install.

## Choices

- Web Audio instead of two `<audio>` elements: music and singer stay exactly
  aligned, and the lyrics get an exact clock.
- The music starts as soon as it is loaded; the singer's track joins later.
- Screen saver: `js/screensaver.js` registers with `com.webos.service.tvpower` and answers
  `ack: false` while a song plays. Test: `turnOnScreenSaver`, then `getPowerState`
  (webOS 10.3.1: stays `Active` in a song, becomes `Screen Saver` when paused).
- Highlight in the song list (TV, 2026-12-28): new colours on the three lights, 1700 pixel CSS gradients, cost 3 frames at
  every move. They are canvases of 128 pixels now, enlarged by CSS: no frames lost, also with 300 songs. Cards need
  `will-change: transform`.
- Removing a song: `/api/wishes/remove` of KaraokeDock moves the file and asks Nightingale to scan, which then forgets the
  song. Nightingale has no command for it, and sees its songs folder read-only.
- Cover colours are read one at a time while nobody moves (`readColors`), and kept in `localStorage` as `cover-colors`:
  reading them under the highlight lost about 20 frames in the first round after a start. Now 0 to 2 (TV, three starts).
- The request screen reloads its list every 10 seconds, but not during a search: that threw the answer away (until 0.11.0).
- Screen saver: `registerScreenSaverRequest` needs a client name nobody used before. The TV keeps names of apps that are
  gone, answers "already registered" and then never asks. That is how the screen saver came during songs until 0.11.2.
  Test: `turnOnScreenSaver` during a song, and look at `getPowerState`; `Active` alone is no proof, log the request too.
- `Player.heardNow` is what the speakers play, `position()` is the clock, 130 ms ahead on the TV (`pactl list sink-inputs`
  shows the TV's part). Draw with the first, count microphones from the second.
- Of an MP4 in fragments the TV plays only the first part and then stands still without `ended`; `keepMoving` in `js/film.js`
  starts it again. Clips that work: one piece (`-movflags +faststart`), H.264, 8 bits, 16:9.
- The TV's keyboard takes the lower 440 pixels and gives `input` events, not key presses.
- While somebody types (`typing()` in `js/app.js`), moving the pointer over songs changes nothing, or the TV's keyboard would
  close. A click or OK does. `keyboardStateChange` tells when the TV put its keyboard away by itself.
- OLED: nothing may stay still for long. The screens shift every 30 seconds
  (`shift`), the player's title and bar hide after 5 seconds, and everything fades
  after a minute without a button press unless a song plays (`awake`).
- No function may need holding a button: over infrared (Bluetooth remote not
  connected) a held OK arrives as separate presses. Hence the rows of choices.
- `disableBackHistoryAPI` is on, so Back arrives as key 461 and `back()` decides.
- The notes come from the separated vocals, found in a worker on the TV: about 3
  seconds for a song of 4 minutes.
- The phone remote is Nightingale's own page. It works because `player.js`
  publishes the same status, progress and options as Nightingale's player.
- Scores go to Nightingale as 0-1000 (`add_score`), shown as 0-100. A profile must
  exist first, or the server drops the score without an error.
- Key: always through `Api.setKey`. Nightingale 1.5.0 makes a new key from the one in use
  but with the distance from the original, so -2 and then -3 sounds like -5, and it keeps
  that file. `setKey` goes back to the original first.
- Tempo: `Api.setTempo`, in steps of 0.1 because the server rounds to that. The server's lyrics and sound then have the new
  times, and so has everything in the app; only the video of a song keeps the original ones. `retime` in `js/singer.js`
  moves the notes. Tried on the real server (2026-12-28): 10 seconds for a new tempo, 17 with a new key on top.
- Video lies on its own layer on webOS, so never fade it with `opacity`: `#veil` on top darkens it. One `<video>` only.
- Video on the TV (webOS 26, 2026-12-28): H.264 up to 3840x2160 plays behind the lyrics at 60 frames a second while Web
  Audio keeps time; 10-bit H.264 is refused (error 4). `object-fit` is ignored, so clips that are not about 16:9 are
  skipped. Every seek and every change of `playbackRate` stops the picture for about a second, after which it goes on
  from the keyframe before; until then `currentTime` repeats the asked value, and later it moves in steps of 0.2. That is
  why `tick` in `js/film.js` jumps ahead and waits. In step within 0.2 seconds, some seconds after a jump.
- 0.9.0 on the TV (2026-12-28): tempo, and four pretend phones through phone-mic. Not tried: a real video file as a song
  (there are none in the library; a test clip stood in for one) and three or four real voices.
- phone-mic gives the places 2 and 3 only to phones that send `colours: 4`: the Android app from before 0.9.0 has two
  colours and would crash there.
- Phone microphone: `phone-mic/server.js` answers http and https on one port. The TV uses
  http (it refuses our own certificate), phones need https for the microphone. Notes go
  by POST and server-sent events, not WebSocket, so that a phone only has to accept the
  certificate for the page. `PHONE_LATENCY` in `singer.js` is a guess, used until **Microphone delay** measured one.
- KaraokeDock lets Nightingale prepare a requested song twice, the second time for the lyrics' timing. `hold` in
  `js/app.js` keeps the song unready in between.
- Names in the queue: the TV's own (`names`), then those from phone-mic (event `singers`), then whoever requested the
  song at KaraokeDock (`wishers`). phone-mic forgets its names when it restarts.
- Tests against a real server: block writing at `window.fetch`, not in `Api`. `Api.setKey` calls the server from inside
  `js/api.js`, so a replaced `Api.command` does not catch it (2026-12-27: a test changed the key of a song).
- Test it with Chrome's `--use-file-for-fake-audio-capture=<wav>`. A made-up stream from a
  second AudioContext gives mostly silence.
- Two singers were only tested in Chrome with made-up microphones (2026-12-27): two
  devices, and one device with two channels.
- An installed app is a secure context on webOS, so `getUserMedia` works without https. It answers `NotFoundError` as long
  as no USB microphone is connected; none was tried yet, so `LATENCY` in `singer.js` is a guess. The remote goes through `js/remote.js`.

## Rules

- **Central app list:** this app is in `../webos-apps` (one Homebrew Channel repository for all our webOS apps). It is updated by hand:
  after every release here, run `ghm workflow run update.yml --repo ArnoldDeRuiter/webos-apps` (`ghm` is `gh` as ArnoldDeRuiter). When this repo is renamed, removed or made private, update `apps.json` there by hand.
- Push and release only after Captain said yes to that push or release.
