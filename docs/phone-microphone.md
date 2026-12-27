# Sing with your phone

Your phone becomes the microphone for the score. Use the web page, which needs nothing installed,
or the [Android app](#the-android-app).

- [For guests](#for-guests)
- [The Android app](#the-android-app)
- [Good to know](#good-to-know)
- [If it does not work](#if-it-does-not-work)
- [For the host: before the party](#for-the-host-before-the-party)
- [For the host: setting it up once](#for-the-host-setting-it-up-once)

## For guests

1. Join the Wi-Fi of the house. Mobile data does not work.
2. Scan the code on the TV with your camera and open the link.
3. Your phone says the connection is not private. That is expected here, see
   [why](#why-does-my-phone-warn-me). Go on:
   - **iPhone (Safari):** Show Details, then "visit this website", then Visit Website.
   - **Android (Chrome):** Advanced, then Proceed.
   - **Android (Firefox):** Advanced, then accept the risk and continue.

   Chrome, Firefox and Safari should work. IronFox was tried on a real phone and works too. If the dots on the
   TV lag behind in your browser, use the app.
4. Type your name. Your scores are saved under it, so use the same name all evening.
5. Press **Sing** and allow the microphone.
6. The button turns yellow, blue, green or pink: that is your colour on the TV. Hold the phone close to
   your mouth, like a real microphone, and sing.
7. Done? Press **Stop**, so somebody else can sing.

Four phones can sing at the same time.

To choose a song, press **Choose a song** on the same page or in the app: search, and press **Sing** next to a song. It
is then in the queue under your name. **Request** is for songs that still have to be found and prepared. The button is
only there when the host set it up, and not while you sing.

## The Android app

For the phones in the house: no certificate warning, no browser, and it remembers your name.
Android 8 or newer.

1. Install [nightingale-mic.apk](https://github.com/ArnoldDeRuiter/nightingale-webos/releases/latest/download/nightingale-mic.apk). Android asks once if you allow apps from this source.
2. On the TV: **More**, **Sing with your phone**. In the app: **Scan the code on the TV**. Or type the address
   that is below the code, like `192.168.1.10`. The app remembers it; empty the field to scan again.
   Type your name.
3. Press **Sing** and allow the microphone.

The app stops when you leave it, and uses the camera only to scan. There is no version for iPhone: use the web page.

## Good to know

- **You do not hear yourself through the TV.** The phone only measures which note you sing.
- **No sound leaves your phone.** It sends the note and your name to a computer in the house,
  not to the internet.
- Keep the page open and the screen on. Locking the phone or taking a call stops the
  microphone.
- Close to your mouth is important. Further away, the phone hears the TV instead of you.
- One semitone off still counts. Singing an octave higher or lower counts too.

### Why does my phone warn me?

Browsers only give a microphone to pages with https, and that needs a certificate. This one
was made at home, so your phone does not know it. Go on only for the address that is on the
TV of somebody you know, never for a page on the internet.

## If it does not work

| What you see | What to do |
| --- | --- |
| "Choosing songs is not set up" | The host has to update the helper and set `NIGHTINGALE_URL` |
| The page does not open | Use the Wi-Fi of the house, not mobile data and not a guest network that is kept apart |
| "Your browser did not allow the microphone" | Allow it in the browser's settings for this page, then press Sing again |
| "Four phones are singing already" | Somebody else has to press Stop first |
| "Two phones are singing already. Update this app to sing with four." | Install the newest version of the Android app, or load the page again |
| "The TV app is not listening" | Open Nightingale on the TV |
| "No connection" | Go closer to the Wi-Fi, or load the page again |
| The circle does not move when you sing | Another app has the microphone: close it, then Stop and Sing |
| The dots on the TV follow the music, not you | Hold the phone closer, or turn the TV down |

## For the host: before the party

1. Start Nightingale on the TV.
2. Go up to the buttons above the songs: **More**, **Sing with your phone**. The code shows.
   In a song it is in the pause screen: OK, then **Sing with your phone**.
3. Try one phone yourself, so you have seen the warning before your guests ask about it.
4. **More**, **Microphone delay**: hold your phone close to the speaker and press OK. The score then knows how late
   the phone is. Other phones use the same value until they are measured too.
5. Add songs with **Add to queue** and choose for whom. The TV then says who is next.
6. **More**, **Top singers** shows the best scores of the evening. They also show between
   songs, once two people have one.

A phone replaces the TV's own microphone. To use both, set **Singers** to 2 or more.

Test scores are easy to remove: delete the singer on Nightingale's own web page.

## For the host: setting it up once

A small helper runs on a computer that is always on, such as the one with Nightingale.
In `docker-compose.yml`, with your server's own address:

```yaml
services:
  phone-mic:
    build:
      context: https://github.com/ArnoldDeRuiter/nightingale-webos.git#master
      dockerfile: phone-mic/Dockerfile
    restart: unless-stopped
    ports:
      - "192.168.1.10:64451:8443"          # your server's own address, not the internet
    environment:
      CERT_NAMES: IP:192.168.1.10
      NIGHTINGALE_URL: http://192.168.1.10:64448   # optional: lets phones choose songs
      REQUESTS_URL: http://192.168.1.10:64450      # optional: KaraokeDock, to request new songs
    volumes:
      - phone-mic:/data                    # the certificate
volumes:
  phone-mic:
```

Then tell the app where it is, in `/var/lib/webosbrew/nightingale.json` on the TV, and
restart the app:

```json
{"server": "http://192.168.1.10:64448", "phones": "http://192.168.1.10:64451"}
```

Use `http` here, although phones use `https`: the helper speaks both on one port.

- There is no password. Everybody on your network can use it, so do not open the port to
  the internet.
- No more warnings on the phones: put a `cert.pem` and `key.pem` that phones trust in
  `/data`, and open the page by the name in that certificate.
- This is new, and has been tried with one real phone and TV so far (Android, IronFox).
  If the dots come too late or too early, use **Microphone delay** on the TV.
