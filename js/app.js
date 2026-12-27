// Screens and keys: server address, songs, player.
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var KEY = { OK: 13, LEFT: 37, UP: 38, RIGHT: 39, DOWN: 40, ESC: 27, BACK: 461, RED: 403, GREEN: 404, YELLOW: 405, BLUE: 406, PLAY: 415, PAUSE: 19, STOP: 413, NEXT: 417 };
  var CONFIG_FILE = "/var/lib/webosbrew/nightingale.json";   // optional: {"server": "http://..."}
  var CONFIG_MS = 3000;   // Homebrew Channel's service may still have to start
  var TIMEOUT_MS = 8000;
  var COLUMNS = 5, STEP = 354, NEXT_SECONDS = 6, HOLD_MS = 600;

  var screen = "", server = null, attempt = 0;
  var songs = [], queue = [], cards = [], focus = 0, signature = "";
  var nextTimer = null, toastTimer = null, holdTimer = null;
  var menu = -1;          // the focused button above the songs, or -1 when a song has the focus

  function show(name) {
    screen = name;
    ["connect", "library", "player"].forEach(function (id) { $(id).hidden = id !== name; });
  }

  function toast(text) {
    $("toast").textContent = text;
    $("toast").classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { $("toast").classList.remove("show"); }, 2500);
  }

  // ---- Server address

  function normalize(text) {
    text = String(text).trim();
    if (!text) return null;
    if (!/^https?:\/\//i.test(text)) text = "http://" + text;
    try { return new URL(text).origin; } catch (e) { return null; }
  }

  // The file survives a reinstall, unlike localStorage. Reading it needs root through Homebrew Channel;
  // without that, or without the file, done(null) is called.
  function readConfig(done) {
    var finished = false;
    function finish(address) {
      if (finished) return;
      finished = true;
      done(address);
    }
    setTimeout(function () { finish(null); }, CONFIG_MS);
    try {
      var bridge = new PalmServiceBridge();
      bridge.onservicecallback = function (message) {
        try {
          finish(normalize(JSON.parse(JSON.parse(message).stdoutString).server));
        } catch (e) {
          finish(null);
        }
      };
      bridge.call("luna://org.webosbrew.hbchannel.service/exec", JSON.stringify({ command: "cat " + CONFIG_FILE }));
    } catch (e) {
      finish(null);
    }
  }

  function showSetup(message) {
    attempt++;
    show("connect");
    $("connecting").hidden = true;
    $("setup").hidden = false;
    $("submit").disabled = false;
    $("server").value = server || "";
    $("error").textContent = message || "";
    $("server").focus();
  }

  function connect(address) {
    var mine = ++attempt;
    server = address;
    show("connect");
    $("setup").hidden = true;
    $("connecting").hidden = false;
    $("connecting").textContent = "Connecting to " + address;
    var timer = setTimeout(function () { failed("No answer from " + address); }, TIMEOUT_MS);
    function failed(message) {
      clearTimeout(timer);
      if (mine === attempt) showSetup(message);
    }
    Api.use(address);
    Promise.all([Api.songs(), Api.command("load_playback_queue"), Api.command("load_config")]).then(function (results) {
      clearTimeout(timer);
      if (mine !== attempt) return;
      attempt++;
      localStorage.setItem("server", address);
      queue = results[1];
      var saved = localStorage.getItem("guide");
      Player.setGuide(saved === null ? results[2].guide_volume || 0 : Number(saved), false);
      Player.publishStatus();   // clears what a closed app left behind
      document.activeElement.blur();
      show("library");
      signature = "";
      setSongs(results[0]);
    }).catch(function (error) {
      failed(error instanceof TypeError ? "No answer from " + address : address + " is not a Nightingale server");
    });
  }

  // ---- Songs

  function setSongs(list) {
    songs = list.sort(function (a, b) {
      return b.is_analyzed - a.is_analyzed || a.title.localeCompare(b.title);
    });
    render();
  }

  function refresh() {
    if (screen !== "library") return;
    Api.songs().then(setSongs).catch(function () {});
  }

  function hue(text) {
    var sum = 0;
    for (var i = 0; i < text.length; i++) sum = (sum * 31 + text.charCodeAt(i)) % 360;
    return sum;
  }

  function render() {
    var items = songs.map(function (song) { return { song: song }; });
    if (queue.length) items.unshift({ queue: true });
    var now = JSON.stringify([songs.map(function (s) { return [s.file_hash, s.title, s.is_analyzed, s.album_art_path]; }), queue.length, queue[0] && queue[0].id]);
    if (now === signature) return;
    signature = now;
    var was = cards[focus];
    $("grid").textContent = "";
    cards = items.map(function (item, index) {
      var card = document.createElement("div");
      card.className = "card";
      card.style.left = index % COLUMNS * STEP + "px";
      card.style.top = Math.floor(index / COLUMNS) * STEP + "px";
      var name = document.createElement("div");
      name.className = "name";
      card.appendChild(name);
      if (item.queue) {
        card.classList.add("queue");
        name.textContent = "Play queue (" + queue.length + ")";
      } else {
        name.textContent = item.song.title;
        card.style.background = "hsl(" + hue(item.song.artist) + ", 42%, 34%)";
        if (item.song.album_art_path) {
          item.image = new Image();
          item.image.loading = "lazy";
          item.image.onload = function () { if (cards[focus] === item) backdrop(item); };
          item.image.onerror = function () { card.removeChild(item.image); item.image = null; };
          item.image.src = Api.file(item.song.album_art_path);
          card.appendChild(item.image);
        }
        if (!item.song.is_analyzed) {
          card.classList.add("waiting");
          var note = document.createElement("div");
          note.className = "note";
          note.textContent = "Not ready yet";
          card.appendChild(note);
        }
      }
      card.addEventListener("mousemove", function () { if (focus !== index) setFocus(index, true); });
      card.addEventListener("click", function () { setFocus(index, true); select(); });
      $("grid").appendChild(card);
      item.card = card;
      return item;
    });
    // Keep the same song focused when the list or the queue changes.
    var index = -1;
    if (was) cards.forEach(function (item, i) {
      if (was.queue ? item.queue : item.song && item.song.file_hash === was.song.file_hash) index = i;
    });
    setFocus(index >= 0 ? index : Math.min(focus, Math.max(0, cards.length - 1)));
    if (!cards.length) {
      $("focused-title").textContent = "No songs yet";
      $("focused-artist").textContent = "Add music to your Nightingale server";
    }
  }

  function setFocus(index, still) {
    if (!cards[index]) return;
    setMenu(-1);
    if (cards[focus]) cards[focus].card.classList.remove("focus");
    focus = index;
    var item = cards[index];
    item.card.classList.add("focus");
    $("focused-title").textContent = item.queue ? "Play queue" : item.song.title;
    $("focused-artist").textContent = item.queue ? "First: " + queue[0].song.title + " · " + queue[0].song.artist : item.song.artist;
    // Two rows fit. The pointer must not move the list under itself.
    if (!still) $("grid").style.transform = "translateY(" + -Math.max(0, Math.floor(index / COLUMNS) - 1) * STEP + "px)";
    backdrop(item);
  }

  function setMenu(index) {
    menu = index;
    Array.prototype.forEach.call(document.querySelectorAll(".action"), function (action, i) { action.classList.toggle("focus", i === index); });
    if (cards[focus]) cards[focus].card.classList.toggle("focus", index < 0);
  }

  function runMenu() { if (menu === 0) toggleRemote(); else showSetup(); }

  function backdrop(item) {
    var canvas = $("backdrop"), paint = canvas.getContext("2d");
    if (item.image && item.image.complete && item.image.naturalWidth) {
      paint.imageSmoothingQuality = "high";
      paint.drawImage(item.image, 0, 0, item.image.naturalWidth, item.image.naturalHeight, 0, -7, 32, 32);
    } else {
      paint.fillStyle = item.song ? "hsl(" + hue(item.song.artist) + ", 42%, 34%)" : "#3a3260";
      paint.fillRect(0, 0, 32, 18);
    }
  }

  function select() {
    var item = cards[focus];
    if (!item) return;
    if (item.queue) return playNext();
    if (!item.song.is_analyzed) return toast("Nightingale has not prepared this song yet");
    play(item.song);
  }

  function addToQueue() {
    var item = cards[focus];
    if (!item || item.queue) return;
    if (!item.song.is_analyzed) return toast("Nightingale has not prepared this song yet");
    Api.command("add_playback_queue_entry", {
      fileHash: item.song.file_hash, sourceId: item.song.source_id, tempo: item.song.tempo, keyOffset: item.song.key_offset, addToFront: false
    }).then(function (entries) {
      setQueue(entries);
      toast("Added: " + item.song.title);
    }).catch(function (error) { toast(error.message); });
  }

  function setQueue(entries) {
    queue = entries;
    if (screen === "library") render();
    if (Player.active()) Player.publishStatus();
  }

  // ---- Playing

  function play(song) {
    clearInterval(nextTimer);
    $("remote").hidden = true;
    show("player");
    cards.forEach(function (item) { if (item.song && item.song.file_hash === song.file_hash) backdrop(item); });
    Player.play(song);
  }

  function playNext() {
    clearInterval(nextTimer);
    var entry = queue[0];
    if (!entry) return leave();
    // Off the queue first, so that a song that fails cannot block the next one.
    Api.command("remove_playback_queue_entry", { id: entry.id }).then(function (entries) {
      queue = entries;
      play(entry.song);
    }).catch(function (error) { toast(error.message); });
  }

  function leave() {
    clearInterval(nextTimer);
    Player.stop();
    show("library");
    render();
    setFocus(focus);
    refresh();
  }

  Player.hooks.hasNext = function () { return queue.length > 0; };
  Player.hooks.ended = function () {
    if (!queue.length) return leave();
    var left = NEXT_SECONDS;
    function tick() {
      if (!queue.length) return leave();
      if (left === 0) return playNext();
      $("status").textContent = "Next: " + queue[0].song.title + "\n" + left;
      left--;
    }
    ["line", "next", "countdown"].forEach(function (id) { $(id).textContent = ""; });
    tick();
    nextTimer = setInterval(tick, 1000);
  };

  // ---- Phone remote

  function toggleRemote() {
    if (!$("remote").hidden) { $("remote").hidden = true; return; }
    Api.remote().then(function (info) {
      if (!info.url) throw new Error();
      $("qr").src = "data:image/svg+xml," + encodeURIComponent(info.qrSvg);
      $("remote-text").textContent = "Scan with your phone to search songs, fill the queue and control the player. Use the same Wi-Fi.";
      $("remote").hidden = false;
    }).catch(function () { toast("The server gave no address for phones"); });
  }

  Api.on("connected", function () {
    if (!attempt || screen === "connect") return;
    Api.command("load_playback_queue").then(setQueue).catch(function () {});
    if (Player.active()) Player.publishStatus();
  });
  Api.on("playback-queue-changed", setQueue);
  Api.on("playback-queue-play-requested", function () {
    if (screen === "connect" || (Player.active() && !Player.finished())) return;
    playNext();
  });
  Api.on("playback-command-requested", function (request) {
    if (!Player.active()) return;
    ({ pause: Player.pause, resume: Player.resume, next: playNext, exit: leave })[request.command]();
  });
  Api.on("playback-control-requested", function (control) {
    if (!Player.active()) return;
    if (control.type === "seek") Player.seek(control.positionMs / 1000);
    if (control.type === "skip-intro") Player.skipIntro();
    if (control.type === "skip-outro") Player.skipOutro();
    if (control.type === "set-guide-volume") Player.setGuide(control.volume);
  });

  // ---- Keys

  function setupKeys(code, event) {
    var input = $("server"), button = $("submit");
    if (code === KEY.DOWN || (code === KEY.RIGHT && document.activeElement === input && input.selectionStart === input.value.length)) button.focus();
    if (code === KEY.UP || (code === KEY.LEFT && document.activeElement === button)) input.focus();
    // Holding OK on the previous screen must not submit the form that replaces it.
    if (code === KEY.OK && event.repeat) event.preventDefault();
  }

  function libraryKeys(code, event) {
    var column = focus % COLUMNS;
    if (menu >= 0) {
      if (code === KEY.LEFT) setMenu(0);
      if (code === KEY.RIGHT) setMenu(1);
      if (code === KEY.DOWN) setFocus(focus);
      if (code === KEY.OK && !event.repeat) runMenu();
      return;
    }
    if (code === KEY.LEFT && column) setFocus(focus - 1);
    if (code === KEY.RIGHT && column < COLUMNS - 1) setFocus(focus + 1);
    if (code === KEY.UP) { if (focus < COLUMNS) setMenu(0); else setFocus(focus - COLUMNS); }
    // Down on the row above a short last row goes to its last song.
    if (code === KEY.DOWN) setFocus(Math.floor(focus / COLUMNS) < Math.floor((cards.length - 1) / COLUMNS) ? Math.min(focus + COLUMNS, cards.length - 1) : focus);
    if (code === KEY.PLAY) select();
    // OK plays when it is released, because holding it adds the song to the queue.
    if (code === KEY.OK && !event.repeat) {
      clearTimeout(holdTimer);
      holdTimer = setTimeout(function () { holdTimer = null; addToQueue(); }, HOLD_MS);
    }
    if (code === KEY.GREEN && !event.repeat) addToQueue();
    if (code === KEY.YELLOW) showSetup();
  }

  function playerKeys(code, event) {
    if (Player.finished()) {
      if (code === KEY.OK && !event.repeat) playNext();
      return;
    }
    if (code === KEY.OK && !event.repeat) Player.toggle();
    if (code === KEY.PLAY) Player.resume();
    if (code === KEY.PAUSE) Player.pause();
    if (code === KEY.STOP) leave();
    if (code === KEY.NEXT && queue.length) playNext();
    if (code === KEY.LEFT) Player.skip(-10);
    if (code === KEY.RIGHT) Player.skip(10);
    if (code === KEY.UP) Player.changeGuide(0.1);
    if (code === KEY.DOWN) Player.changeGuide(-0.1);
    if (code === KEY.RED && !event.repeat) Player.toggleGuide();
  }

  function back() {
    if (!$("remote").hidden) $("remote").hidden = true;
    else if (screen === "player") leave();
    else if (screen === "connect" && cards.length && !$("setup").hidden) { document.activeElement.blur(); show("library"); }
    else {
      var system = window.webOSSystem || window.PalmSystem;
      if (system && system.platformBack) system.platformBack();
    }
  }

  document.addEventListener("keydown", function (event) {
    var code = event.keyCode;
    if (code === KEY.BACK || code === KEY.ESC) { event.preventDefault(); if (!event.repeat) back(); return; }
    if (screen === "connect") return setupKeys(code, event);
    if (code === KEY.BLUE) { if (!event.repeat) toggleRemote(); return; }
    event.preventDefault();
    if (!$("remote").hidden) { if (code === KEY.OK && !event.repeat) toggleRemote(); return; }
    if (screen === "library") libraryKeys(code, event); else playerKeys(code, event);
  });

  document.addEventListener("keyup", function (event) {
    if (event.keyCode !== KEY.OK || !holdTimer) return;
    clearTimeout(holdTimer);
    holdTimer = null;
    if (screen === "library" && $("remote").hidden) select();
  });

  Array.prototype.forEach.call(document.querySelectorAll(".action"), function (action, index) {
    action.addEventListener("click", function () { setMenu(index); runMenu(); });
  });

  $("setup").addEventListener("submit", function (event) {
    event.preventDefault();
    var address = normalize($("server").value);
    if (address) connect(address);
    else $("error").textContent = "Enter an address, such as 192.168.1.10:64448";
  });

  // webOS freezes an app that is not on the screen.
  document.addEventListener("visibilitychange", function () { if (document.hidden) Player.pause(); else refresh(); });
  setInterval(refresh, 30000);

  show("connect");
  readConfig(function (configured) {
    var address = configured || normalize(localStorage.getItem("server") || "");
    if (address) connect(address); else showSetup();
  });
})();
