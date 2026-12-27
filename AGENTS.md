# AGENTS.md

Read `~/git/personal/slopbro/TV-HANDOVER.md` first for the TV's IP/SSH
access, CDP, and standing rules. This file covers what's specific to this repo.

## What this is

`type: web` Homebrew app (`nl.arnolderuiter.nightingale`): one page that asks
for the address of a self-hosted Nightingale server, remembers it in
`localStorage` and opens it. No background scripts. Root is only used to read
the optional `/var/lib/webosbrew/nightingale.json`, which wins over
`localStorage`; `../lgtv` (`ansible/site.yml`, section 7) writes that file.

This repo is public: keep our own server address out of it.

## Build

```sh
sh build.sh
```

Hand-rolled `.ipk`, version from `appinfo.json`. **Don't hand-bump the
version**: CI derives it from the release tag. Publishing a GitHub release
builds the ipk and `repo.json`.

## Choices

- `location.replace`, not `location.href`: otherwise Back returns to this page,
  which opens the server again.
- `disableBackHistoryAPI` is not set, so Back should go from the player to the
  song list. Not checked on the TV yet.
- The app asks the server for an answer (`fetch` with `no-cors`) before opening
  it, because an address that is down would leave the app on an error page.

## Not tested on the TV yet

Install, on-screen keyboard, Back key, smooth playback, microphone.

## Rules

- **Central app list:** this app is in `../webos-apps` (one Homebrew Channel repository for all our webOS apps). An hourly job there picks up
  new releases. When this repo is renamed, removed or made private, update `apps.json` there by hand.
- Never `git push` — Captain pushes himself (`push-personal`).
