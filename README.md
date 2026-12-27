# Nightingale (webOS)

Unofficial app for rooted LG webOS TVs that opens your own
[Nightingale](https://github.com/rzru/nightingale) karaoke server full screen.
Not affiliated with Nightingale. Use at your own risk.

> **Status:** tested in Chrome on a computer, not on a TV yet.

## What you need

- Nightingale running in its self-hosted web mode, for example in
  [Docker](https://nightingale.cafe/docs/docker.html). The server does the
  heavy work: separating the vocals and timing the lyrics.
- A TV that can reach that server.

## How it works

Nightingale's player is a web page, so this app only opens it in the TV's own
browser engine. On the first start it asks for the address of your server, such
as `192.168.1.10:64448`, and remembers it. After that it opens the server by
itself.

- **Other server:** press OK while "Opening ..." is on the screen (2 seconds).
- **Server does not answer:** the app shows the address screen again instead of
  a browser error.

### Setting the address from a file (optional)

The remembered address is gone when the app is uninstalled. To set it for good,
put it in `/var/lib/webosbrew/nightingale.json` on the TV:

```json
{"server": "http://192.168.1.10:64448"}
```

The app reads this file on every start, through Homebrew Channel, which needs
root. The file wins over the remembered address, so an address typed on the TV
then only counts for that one time.

## Microphone and scoring

Playing songs with lyrics does not need a microphone. Scoring does, and it is
untested on a TV:

- The microphone has to be connected to the TV, and the TV has to accept it.
- Browsers only allow a microphone on secure pages. On plain `http` Nightingale
  probably reports that there is no microphone. Putting the server behind
  `https` with a certificate the TV trusts solves that part.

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
