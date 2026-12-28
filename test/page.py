"""Drives the app over the Chrome DevTools Protocol: in Chrome on this computer, or on the TV. See docs/HANDOVER.md.

Needs websocket-client (python3 -m venv ~/.venvs/cdp && ~/.venvs/cdp/bin/pip install websocket-client) and, for Chrome,
the address of a Nightingale server in the variable NIGHTINGALE. test/example.py shows how it is used.
"""
import base64, json, os, shutil, subprocess, tempfile, time, urllib.request
from websocket import create_connection

APP = "file://" + os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "index.html")
OK, LEFT, UP, RIGHT, DOWN, BACK, PLAY, PAUSE = 13, 37, 38, 39, 40, 461, 415, 19

# Commands that change something on the server do not leave the page. They are listed in __blocked, and answered with
# __mock[name] or []. Blocking Api.command is not enough: Api.setKey and Api.setTempo call the server from inside.
BLOCK = """(function () { var real = window.fetch; window.__blocked = []; window.__mock = {};
  window.fetch = function (url, options) {
    var name = String(url).split('/').pop();
    if (options && options.method === 'POST' && /^(shift_|add_|create_|remove_|set_|enqueue|delete_|fetch_pixabay|ensure_|wishes|restore)/.test(name) && !(%s)) {
      __blocked.push(name);
      return Promise.resolve(new Response(JSON.stringify(__mock[name] === undefined ? [] : __mock[name]), { headers: { 'Content-Type': 'application/json' } }));
    }
    return real.apply(this, arguments);
  }; })()"""


class Page:
    def __init__(self, port, match):
        self.errors, self.count = [], 0
        for _ in range(50):
            try:
                pages = json.load(urllib.request.urlopen(f"http://127.0.0.1:{port}/json", timeout=5))
                page = next(p for p in pages if p["type"] == "page" and match in p["url"])
                break
            except (OSError, StopIteration):
                time.sleep(.2)
        else:
            raise SystemExit(f"No page with '{match}' on port {port}: is the app open, and the tunnel?")
        # The TV refuses a connection that says where it comes from, and names its own port in the address.
        address = page["webSocketDebuggerUrl"].split("/devtools/")[1]
        self.socket = create_connection(f"ws://127.0.0.1:{port}/devtools/{address}", timeout=30, suppress_origin=True)
        self.command("Runtime.enable")

    def command(self, method, **params):
        self.count += 1
        self.socket.send(json.dumps({"id": self.count, "method": method, "params": params}))
        while True:
            answer = json.loads(self.socket.recv())
            if answer.get("id") == self.count:
                return answer.get("result", answer)
            if answer.get("method") == "Runtime.exceptionThrown":
                self.errors.append(answer["params"]["exceptionDetails"].get("exception", {}).get("description", "?")[:300])

    def run(self, code):
        """The value of a piece of JavaScript; waits for promises."""
        result = self.command("Runtime.evaluate", expression=code, returnByValue=True, awaitPromise=True)
        if "exceptionDetails" in result:
            raise RuntimeError(result["exceptionDetails"].get("exception", {}).get("description", "?")[:300])
        return result["result"].get("value")

    def until(self, code, seconds=30):
        """Waits until the JavaScript is true. Returns how long that took."""
        began = time.time()
        while time.time() - began < seconds:
            if self.run(code):
                return round(time.time() - began, 1)
            time.sleep(.1)
        raise TimeoutError(code)

    def key(self, code, wait=.35):
        for kind in ("rawKeyDown", "keyUp"):
            self.command("Input.dispatchKeyEvent", type=kind, windowsVirtualKeyCode=code)
        time.sleep(wait)

    def song(self, name):
        """Opens the row of choices of a song, found by a part of its title."""
        self.run("(function(){var c=[...document.querySelectorAll('.card')].find(c=>c.textContent.toLowerCase().includes(%s));"
                 "c.dispatchEvent(new MouseEvent('mousemove'));c.click()})()" % json.dumps(name.lower()))
        time.sleep(.4)

    def choices(self):
        return self.run("[...document.querySelectorAll('#sheet .action')].map(e=>e.textContent)")

    def choose(self, label):
        """Presses the button in the open row that starts with this text."""
        self.run("[...document.querySelectorAll('#sheet .action')].find(e=>e.textContent.startsWith(%s)).click()" % json.dumps(label))
        time.sleep(.3)


class Chrome(Page):
    """allow: a regular expression of commands that may change the server after all, such as 'shift_tempo|shift_key'."""

    def __init__(self, port=9500, allow="", options=()):
        self.server = os.environ["NIGHTINGALE"].rstrip("/")
        self.folder = tempfile.mkdtemp()
        self.process = subprocess.Popen([
            "google-chrome", "--headless=new", "--mute-audio", "--disable-web-security", "--allow-file-access-from-files",
            "--autoplay-policy=no-user-gesture-required", "--no-first-run", *options, f"--user-data-dir={self.folder}",
            f"--remote-debugging-port={port}", "--remote-allow-origins=*", "--window-size=1920,1080", "about:blank",
        ], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        try:
            super().__init__(port, "about:blank")
            self.command("Page.enable")
            self.command("Emulation.setDeviceMetricsOverride", width=1920, height=1080, deviceScaleFactor=1, mobile=False)
            self.command("Page.addScriptToEvaluateOnNewDocument", source=BLOCK % (f"/^({allow})$/.test(name)" if allow else "false"))
            self.command("Page.navigate", url=APP)
            time.sleep(.6)
            self.run("localStorage.setItem('server', %s)" % json.dumps(self.server))
            self.command("Page.navigate", url=APP)
            self.until("document.querySelectorAll('.card').length > 0", 15)
        except BaseException:
            self.close()
            raise

    def picture(self, file):
        with open(file, "wb") as out:
            out.write(base64.b64decode(self.command("Page.captureScreenshot")["data"]))

    def close(self):
        self.process.terminate()
        self.process.wait()
        shutil.rmtree(self.folder, ignore_errors=True)


class TV(Page):
    """The app as it runs on the TV. Nothing is blocked there: what you do is real, and it is heard in the room.
    First: ssh -f -N -L 9977:127.0.0.1:9998 tvtje"""

    def __init__(self, port=9977):
        super().__init__(port, "nightingale")
