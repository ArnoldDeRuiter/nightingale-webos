# Nightingale (webOS)

Unofficial karaoke app for rooted LG webOS TVs, for your own
[Nightingale](https://github.com/rzru/nightingale) server. Not affiliated with
Nightingale. Use at your own risk.

- Songs as large covers, made for the arrow keys
- Large lyrics that fill word by word, with a countdown before you start
- The notes of the song, and with a microphone your own voice on top and a score
- Backgrounds that follow the music: lights, equalizer, waves, stars, rings or black
- Keeps the TV's screen saver away while a song plays, not while it is paused
- Kind to OLED: titles and bars fade away, and nothing stays in one place
- The original singer off, or on, as loud as you like from your phone
- Prepare songs that are not ready yet, and request new ones (needs KaraokeDock)
- A queue, and Nightingale's phone remote to fill it and control the TV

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
| OK | Sing now, or add to queue | Pause, with buttons for background, original singer and next song |
| Arrows | Choose. Up from the top row: phone remote and server | Left and right: 10 seconds. Up: next background. Down: original singer on or off |
| Back | Close the app | Back to the songs |

On a remote with colour buttons: red turns the original singer on or off, green
adds to the queue, blue shows the phone remote and yellow changes the server.

## Microphone

The app uses a microphone as soon as the TV has one; the player's bottom line says
which. Neither a USB microphone nor the one in LG's remote has been tried on a TV
yet.

The score is the share of the singing time in which you hit the original note. One
semitone off still counts, two count half, and the octave does not matter.

### Setting the address from a file (optional)

The remembered address is gone when the app is uninstalled. To set it for good,
put it in `/var/lib/webosbrew/nightingale.json` on the TV:

```json
{"server": "http://192.168.1.10:64448", "requests": "http://192.168.1.10:64450"}
```

`requests` is optional: the address of [KaraokeDock](https://github.com/haggardj2/KaraokeDock)
with [song requests through Lidarr](https://github.com/haggardj2/KaraokeDock/pull/16).
With it, the app shows **Request a song**.

The app reads this file on every start, through Homebrew Channel, which needs
root. The file wins over the remembered address, so an address typed on the TV
then only counts until the app closes.

## Not in this app

- Several singers at once, and scores that are kept
- Video backgrounds, and the video of video files
- Changing key or tempo

Nightingale's own page in a browser has all of these.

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

MIT. Nightingale itself is a separate project under GPL-3.0; none of its code
or artwork is in this app.
