# Nightingale (webOS)

Unofficial karaoke app for rooted LG webOS TVs, for your own
[Nightingale](https://github.com/rzru/nightingale) server. Not affiliated with
Nightingale. Use at your own risk.

- Songs as large covers, made for the arrow keys
- Large lyrics that fill word by word, with a countdown before you start
- The original singer off, or as loud as you like
- A queue, and Nightingale's phone remote to fill it and control the TV

Tested on webOS TV 10.3 (webOS 26), with Nightingale 1.5.0.

## What you need

Nightingale running in its self-hosted web mode, for example in
[Docker](https://nightingale.cafe/docs/docker.html), on an address the TV can
reach. The server does the heavy work: separating the vocals and timing the
lyrics. Adding and preparing songs is also done there, in a normal browser.

On the first start the app asks for the address of your server, such as
`192.168.1.10:64448`, and remembers it.

## Remote control

| Button | Songs | Player |
| --- | --- | --- |
| OK | Play | Pause, resume |
| Arrows | Choose | Left and right: 10 seconds. Up and down: volume of the original singer |
| Red | | Original singer on or off |
| Green | Add to queue | |
| Blue | QR code for the phone remote | QR code for the phone remote |
| Yellow | Another server | |
| Back | Close the app | Back to the songs |

### Setting the address from a file (optional)

The remembered address is gone when the app is uninstalled. To set it for good,
put it in `/var/lib/webosbrew/nightingale.json` on the TV:

```json
{"server": "http://192.168.1.10:64448"}
```

The app reads this file on every start, through Homebrew Channel, which needs
root. The file wins over the remembered address, so an address typed on the TV
then only counts until the app closes.

## Not in this app

- Scores and microphones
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
