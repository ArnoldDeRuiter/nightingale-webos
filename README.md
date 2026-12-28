# Nightingale (webOS)

Unofficial karaoke app for rooted LG webOS TVs, for your own
[Nightingale](https://github.com/rzru/nightingale) server. Not affiliated with
Nightingale. Use at your own risk.

![The song list](docs/pictures/songs.jpg)

![Four singers, with a video as background](docs/pictures/four-singers.jpg)

- Songs as large covers, made for the arrow keys
- Large lyrics that fill word by word, with a countdown before you start
- The notes of the song, and with a microphone your own voice on top and a score
- [Your phone as microphone](#your-phone-as-microphone) for the score, without an app
- One to four singers, and the best scores of every singer kept with the song
- Two singers together, or [taking turns](#taking-turns), each in their own color
- A song lower or higher, and the [key that suits your voice](#key)
- A song [slower or faster](#tempo), without sounding lower or higher
- Search the song list by title and artist, and sort it by title, artist, newest, not sung yet or high score
- [Practise](#practising) one line or a verse again and again, slower if you like
- After a song: how every line went, then who is next and in which key
- Names in the queue, and the top singers of the evening between two songs
- Covers for songs that have none in their file
- Backgrounds that follow the music: lights, equalizer, waves, stars, rings or black
- [Video](#video) as background, and the picture of songs that are video files
- Keeps the TV's screen saver away while a song plays and for two minutes after it
- Kind to OLED: titles and bars fade away, and nothing stays in one place
- The original singer off, or on, as loud as you like from your phone
- Prepare songs that are not ready yet, and request new ones (needs [KaraokeDock](#requesting-songs))
- A queue, and Nightingale's [phone remote](#phone-remote) to fill it and control the TV

Tested on webOS TV 10.3 (webOS 26), with Nightingale 1.5.0.

## What you need

Nightingale running in its self-hosted web mode, for example in
[Docker](https://nightingale.cafe/docs/docker.html), on an address the TV can
reach. The server does the heavy work: separating the vocals and timing the
lyrics.

On the first start the app asks for the address of your server, such as
`192.168.1.10:64448`, and remembers it.

## Remote control

| Button | Songs | Player |
| --- | --- | --- |
| OK | Sing now, add to queue, number of singers, key, tempo | Pause, with buttons to practise, and for background, original singer, number of singers, key, tempo, and next song |
| Arrows | Choose. Up from the top row: search, sort, request a song, and more | Left and right: 10 seconds. Up: next background. Down: original singer on or off |
| Back | Close the search, or the app | Back to the songs |

The Magic Remote's pointer works too. On a remote with colour buttons: red turns the original singer on or off, green
adds to the queue, blue shows the phone remote and yellow changes the server.

## Phone remote

Nightingale has its own page for phones: search songs, fill the queue, pause, skip
and change the background. This app shows what is playing there and follows its
buttons.

- On the TV: **More**, **Phone remote** shows a QR code to scan.
- By hand: `http://192.168.1.10:64448/q`, your Nightingale address with `/q`. On a
  self-hosted server that works without the code from the QR, so you can bookmark
  it. It also means that anyone on your network can use it.

There is nothing to install on the phone.

## Your phone as microphone

The phone hears you, works out the note and sends only that note over your Wi-Fi, 20
times a second. The TV draws it and keeps the score. Your voice does not come out of
the TV, and no sound leaves the phone.

Four phones can sing at once, in yellow, blue, green and pink. Scores are saved under the names typed
on the phones.

On the TV: **More**, **Sing with your phone**, and scan the code. There is also a small
[Android app](https://github.com/ArnoldDeRuiter/nightingale-webos/releases/latest/download/nightingale-mic.apk). It needs a small helper
on your server, which can also let phones choose songs: search, and put one in the queue under your name. [The guide](docs/phone-microphone.md) has the steps for you and your
guests, the setup, and what to do when it does not work.

## Names in the queue

**Add to queue** asks for whom. The name shows with "Next", and the score is saved under
it. The names are kept on the TV, so Nightingale's phone page does not show them. A song chosen on a phone or
requested by somebody gets that name by itself.

Between two songs the app shows who is next. When it knows that singer's voice, it offers the [key](#key) that suits it.
OK starts right away; otherwise the song starts after 15 seconds.

When two or more people sang in the last ten hours, their best scores show between the
songs. **More**, **Top singers** shows them any time.

## Covers

Nightingale takes the cover from the song file. For a song without one, the app looks it
up in Apple's public music search, by artist and title, and remembers the answer. Only
those two are sent.

## Requesting songs

**Request a song** finds songs that are not in Nightingale yet. This is done by
[KaraokeDock](https://github.com/haggardj2/KaraokeDock) together with
[Lidarr](https://lidarr.audio), and it is optional: without it the button is not
there.

| Where | Address |
| --- | --- |
| On the TV | **Request a song** in the top row |
| On a phone or computer | `http://192.168.1.10:64450/request`, under "Song not in the list? Ask for it" |

![Everything you own of an artist](docs/pictures/request.jpg)

1. Search for an artist, a title or both. For an artist or album you get everything you own of it, then the
   best known songs you do not have. For a title, the best matches come first. **Search titles first** looks at titles only.
   Up and down go through all of them, left and right 7 at a time.
2. Songs marked **In your music** are in your music folder already. They are copied,
   not downloaded, and your own file stays as it is. For the others, Lidarr looks for
   a download. **Ready to sing** means that Nightingale has the song already: OK goes to it.
3. Nightingale prepares the song. The same page shows how far it is.
4. The song appears in the song list and at the end of the queue.

KaraokeDock allows three open requests per name; everything asked for on the TV
counts under the name "TV".

Before a party: **Ask for a whole list**, on the phone page. Paste the link of a public Deezer playlist, or lines with
"artist - title". The songs are made ready in the background, three at a time and after everybody's own requests, and
are not put in the queue. At most 100 songs can wait.

### Removing a song

OK on a song, then **Remove**, and once more to be sure. This needs KaraokeDock too. The song leaves Nightingale and the
queue; its karaoke copy moves to the folder `.removed` in Nightingale's songs folder and is deleted after 30 days, when
another song is removed. Your own music folder is not touched, and scores stay.

**More**, then **Removed songs** puts a song back, ready to sing at once. Songs removed with version 0.10.0 have to be
prepared again.

![Removed songs](docs/pictures/removed.jpg)

There is no password: everybody who can open KaraokeDock on your network can remove songs and put them back.

### Setting up KaraokeDock

Song requests are not in KaraokeDock itself yet
([pull request](https://github.com/haggardj2/KaraokeDock/pull/16)). Until then, build
the `lidarr-requests` branch of [this fork](https://github.com/ArnoldDeRuiter/KaraokeDock/tree/lidarr-requests).
Only that branch searches your own music folder. In `docker-compose.yml`:

```yaml
services:
  app:
    build:
      context: https://github.com/ArnoldDeRuiter/KaraokeDock.git#lidarr-requests
      dockerfile: dev/Dockerfile
    ports:
      - "192.168.1.10:64450:5173"          # your server's own address, not the internet
    environment:
      DATABASE_URL: postgres://karaokedock:choose-a-password@db:5432/karaokedock
      MEDIA_ROOT: /media
      ORIGIN: http://192.168.1.10:64450
      WEB_APP_URL: http://192.168.1.10:64450
      LIDARR_URL: http://192.168.1.10:8686
      LIDARR_API_KEY: your-lidarr-key      # Lidarr: Settings, General
      NIGHTINGALE_URL: http://192.168.1.10:64448
      NIGHTINGALE_SONGS_DIR: /songs
      MUSIC_DIR: /music                    # optional: offer songs you already have
    volumes:
      - /path/to/nightingale/songs:/songs  # the folder Nightingale reads
      - /path/to/music:/music:ro           # the same path inside as Lidarr uses
      - karaoke:/media/karaoke
    depends_on: [db]
  db:
    image: postgres:18-alpine
    environment:
      POSTGRES_DB: karaokedock
      POSTGRES_USER: karaokedock
      POSTGRES_PASSWORD: choose-a-password
    volumes:
      - db:/var/lib/postgresql
volumes:
  karaoke:
  db:
```

Your own songs are found by folder and file name, as Lidarr makes them:
`Artist/Album (Year)/01 - Title.flac`.

Then tell the app where KaraokeDock is, with `requests` in the
[address file](#setting-the-address-from-a-file-optional). There is no field for it
on the TV.

## Key

**Key** makes a song up to 5 half notes lower or higher, at the same speed: before the
song, or in the pause screen, where it then goes on from the same spot. Nightingale
makes the new sound the first time and keeps it. The song stays in that key, also on
Nightingale's web page, until you change it back.

**Key for a singer**, in the same row, suggests the key that suits someone's voice. Nothing
changes before you press OK. The app learns a voice from the notes you reach and miss: a
name shows up there after about one song, once its score was saved, and the suggestion
gets better with every song. What it learned stays on the TV, not on the server.

## Tempo

**Tempo** makes a song slower or faster, from 70% to 130%, in the same key: before the song, or in the pause screen, where
it then goes on from the same spot. As with the key, Nightingale makes the new sound the first time and keeps it, and the
song stays that way until you change it back. To slow down only one line, use [Practising](#practising).

## Video

The backgrounds also have videos: nature, underwater, space, city and countryside. They come from
[Pixabay](https://pixabay.com), through your Nightingale server, which keeps up to six of each (one, when it has no Pixabay key) and needs internet to
fetch them. Nothing is stored on the TV. They are darkened, so the lyrics stay easy to read.

For a song that is a video file, its own picture is the background, until you choose another one with Up. Its sound is
not used: you hear Nightingale's version without the singer. After a jump the picture can stand still for some seconds,
until the sound arrives there.

Not every TV plays every clip. One that does not play is skipped, and so is one that is not widescreen. When nothing is
left of a subject, countryside is shown.

You can use your own clips: put them in the folder `videos/<subject>/` of Nightingale's data folder, as `.mp4`. H.264, 8 bits,
1920×1080 and `-movflags +faststart` (ffmpeg) works. A TV stands still for a moment when a clip starts again, so one long
film looks better than a short clip.

## Practising

In a song: OK, then **Practise this line**. The line you are at, or the one you just had, comes back until you stop. It
does not count for the score.

- Left and right: the line before or after.
- OK: slower (the voices do not get lower), a whole verse instead of one line, and the original singer on or off.
- Back: go on with the song from there.

## Microphone

The app uses a microphone as soon as the TV has one; the player's bottom line says
which. A USB microphone has not been tried on a TV yet.

The score is the share of the singing time in which you hit the original note. One
semitone off still counts, two count half, and the octave does not matter. While you
sing it counts the part you have had; at the end it counts the whole song.

The notes come from the singer's track, and instruments can leak into that. The app leaves out notes where the lyrics
have no words, very soft ones, and single notes that jump away. A melody without words, such as "ooh" that is not in
the lyrics, is left out too.

After the song the app asks who sang. Singers and scores are Nightingale's own
profiles, so they also show on its web page, and singers are deleted there. The three
best singers of a song show next to its artist. Without an answer in 30 seconds
nothing is saved.

**Singers: 1** changes to 2, 3 and 4 with OK, before a song or in the pause screen, and stays
that way. Everybody needs a microphone: a phone, the remote, a USB microphone each, or one box
with a microphone on every channel. The first is yellow, then blue, green and pink.

After the song every line is a bar: high is good, a thin line was skipped or not yours. Your best line and the two that
went worst are below it.

### Sing with the remote

LG's Magic Remote has a microphone too. **More**, **Sing with the remote** turns it on: hold the remote close to your
mouth. No button to hold. It needs Homebrew Channel with root, and was only tried with an MR25GA remote so far.

It listens only while a song plays or the delay is measured, not in a pause. The sound stays on the TV and is not kept.
If the app says so, move the remote to wake it. Listening uses more of its battery. A phone goes before the remote; with
more singers, one can use the remote and the others a phone.

### Lyrics timing

The speakers of a TV are a little later than the app. The lyrics and notes wait 130 ms for them, which fits the TV's own
speakers (webOS 26). With a soundbar or Bluetooth it can be more: press OK during a song, **Lyrics timing**, then **Lyrics
later** or **Lyrics earlier**. The TV remembers it.

### Microphone delay

Every microphone and phone is a little late, and a soundbar can be too. The score needs to know how much. **More**,
**Microphone delay**: hold the microphone or phone close to the speaker and press OK. The app plays a short tune, hears
how late it comes back and keeps that. Do it once for every phone, and again when you change speakers.

### Taking turns

**Singers: 2, taking turns** divides the song: yellow lines are for the first singer, blue
ones for the second, and white ones for both. Each score only counts your own lines and
the shared ones. Songs do not say who sings what, so the app divides them itself: a few
lines each, and the lines that come back most, usually the chorus, together. It is not the
division of the original duet.

### Setting the address from a file (optional)

The remembered address is gone when the app is uninstalled. To set it for good,
put it in `/var/lib/webosbrew/nightingale.json` on the TV:

```json
{"server": "http://192.168.1.10:64448", "requests": "http://192.168.1.10:64450", "phones": "http://192.168.1.10:64451"}
```

`requests` is optional: the address of KaraokeDock, for
[requesting songs](#requesting-songs). So is `phones`, for
[your phone as microphone](#your-phone-as-microphone).

The app reads this file on every start, through Homebrew Channel, which needs
root. The file wins over the remembered address, so an address typed on the TV
then only counts until the app closes.

## Installing

In Homebrew Channel, open **Add repository** and enter:

```
https://github.com/ArnoldDeRuiter/nightingale-webos/releases/latest/download/repo.json
```

Nightingale then appears in the app list and updates alongside everything else
Homebrew Channel manages.

To build it yourself instead:

```sh
./build.sh
```

This makes `nl.arnolderuiter.nightingale_<version>_all.ipk`, which you can
sideload.

## License

MIT, except the logo in `icon.png` and `splash.png`: that is
[Nightingale's](https://github.com/rzru/nightingale), a separate project under
GPL-3.0, and so are those two files. None of its code is in this app.

The Android app contains parts of [ZXing](https://github.com/zxing/zxing), under the Apache License 2.0.
