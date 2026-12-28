// Screens and keys: server address, songs, player.
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var KEY = { OK: 13, LEFT: 37, UP: 38, RIGHT: 39, DOWN: 40, ESC: 27, BACK: 461, RED: 403, GREEN: 404, YELLOW: 405, BLUE: 406, PLAY: 415, PAUSE: 19, STOP: 413, NEXT: 417 };
  var CONFIG_FILE = "/var/lib/webosbrew/nightingale.json";   // optional: {"server": "http://...", "requests": "http://...", "phones": "http://..."}
  var CONFIG_MS = 3000;   // Homebrew Channel's service may still have to start
  var TIMEOUT_MS = 8000;
  var COLUMNS = 5, STEP = 354, NEXT_SECONDS = 60, PARTY_SECONDS = 30, REPORT_SECONDS = 20, EVENING_MS = 10 * 3600 * 1000, ASK_MS = 180000, IDLE_MS = 60000, SHIFT_MS = 30000;

  var screen = "", server = null, attempt = 0;
  var songs = [], preparing = {}, queue = [], cards = [], focus = 0, signature = "";
  var profiles = { profiles: [], scores: [] };   // the singers and their scores, kept by Nightingale
  var filter = "";        // what the song list is searched for
  var nextTimer = null, toastTimer = null, idleTimer = null, shifts = 0;
  var sheet = null, choice = 0;   // the open row of choices, and the focused one
  var names = {};         // who sings what is in the queue
  var naming = {};        // what to do with the typed name of a new singer
  var asked = { wait: function () {} };   // the question who sang
  var onOk = null;        // after a song: what OK does when there is no row of choices
  var menu = -1;          // the focused button above the songs, or -1 when a song has the focus

  function show(name) {
    closeSheet();
    closeFind();
    $("singer").hidden = $("party").hidden = true;
    closeCheck();
    closeAfter();
    $("player").classList.remove("after");
    screen = name;
    ["connect", "library", "request", "player"].forEach(function (id) { $(id).hidden = id !== name; });
    Backdrop.playing(name === "player");
  }

  // ---- OLED care

  function idle() { closeCheck(); document.body.classList.add("idle"); $("remote").hidden = $("party").hidden = true; }

  // Call on every sign of life. True when it woke the screen up: that button press then does nothing else.
  function awake() {
    var was = document.body.classList.contains("idle");
    document.body.classList.remove("idle");
    clearTimeout(idleTimer);
    idleTimer = setTimeout(function check() {
      // Not on the score either: people talk and laugh after a song.
      if (Player.playing() || Player.finished()) idleTimer = setTimeout(check, IDLE_MS); else idle();
    }, IDLE_MS);
    return was;
  }

  function shift() {
    var angle = ++shifts * 2.4;          // never the same place twice in a row
    document.body.style.setProperty("--x", Math.round(18 * Math.cos(angle)) + "px");
    document.body.style.setProperty("--y", Math.round(12 * Math.sin(angle)) + "px");
  }

  // Somebody is typing: the pointer on its way over the songs must not take the keyboard away. Only a click or OK does.
  var keyboard = true;    // false once the TV put its keyboard away while the field still has the focus
  document.addEventListener("keyboardStateChange", function (event) { keyboard = !event.detail || event.detail.visibility !== false; });
  document.addEventListener("focusin", function () { keyboard = true; });
  function typing() { return keyboard && document.activeElement.tagName === "INPUT"; }

  // A field that opens with OK gets the keyboard when OK is let go. Otherwise the same press also sends the empty field.
  var RELEASE_MS = 800, held = false, waiting = null, waitTimer = null;
  function takeKeyboard() {
    var id = waiting;
    clearTimeout(waitTimer);
    waiting = null;
    if (id && $(id).offsetWidth) $(id).focus();
  }
  function focusField(id) {
    waiting = id;
    clearTimeout(waitTimer);
    if (held) waitTimer = setTimeout(takeKeyboard, RELEASE_MS); else takeKeyboard();
  }
  document.addEventListener("keydown", function (event) { if (event.keyCode === KEY.OK) held = true; }, true);
  document.addEventListener("keyup", function (event) {
    if (event.keyCode !== KEY.OK) return;
    held = false;
    if (waiting) setTimeout(takeKeyboard, 0);
  }, true);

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
  try { names = JSON.parse(localStorage.getItem("names")) || {}; } catch (e) {}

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
          var config = JSON.parse(JSON.parse(message).stdoutString);
          Api.requests(normalize(config.requests || ""));
          Phones.use(normalize(config.phones || ""));
          finish(normalize(config.server || ""));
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
      $("request-action").hidden = !Api.canRequest();
      show("library");
      signature = "";
      setSongs(results[0]);
      refresh();
    }).catch(function (error) {
      failed(error instanceof TypeError ? "No answer from " + address : address + " is not a Nightingale server");
    });
  }

  // ---- Songs

  function setSongs(list) {
    list.forEach(function (song) { song.prepared = song.is_analyzed; });
    hold(list);
    songs = list;
    remember();
    sortSongs();
    render();
  }

  // ---- Order of the list

  var SORTS = [["title", "A-Z"], ["artist", "artist"], ["new", "newest"], ["unsung", "not sung yet"], ["score", "high score"]];
  var sort = Math.max(0, SORTS.map(function (item) { return item[0]; }).indexOf(localStorage.getItem("sort"))), seen = {};

  // Nightingale does not tell when a song came in, so the app keeps when it first saw it.
  function remember() {
    var before = {}, now = Date.now();
    try { before = JSON.parse(localStorage.getItem("seen")) || {}; } catch (e) {}
    seen = {};
    songs.forEach(function (song) { seen[song.file_hash] = before[song.file_hash] || now; });
    if (songs.length) localStorage.setItem("seen", JSON.stringify(seen));
  }

  function sortSongs() {
    var top = {}, kind = SORTS[sort][0];
    profiles.scores.forEach(function (record) { top[record.song_hash] = Math.max(top[record.song_hash] || 0, record.score); });
    function score(song) { return top[song.file_hash] || 0; }
    songs.sort(function (a, b) {
      return b.is_analyzed - a.is_analyzed ||
        (kind === "artist" ? a.artist.localeCompare(b.artist) : kind === "new" ? seen[b.file_hash] - seen[a.file_hash] :
          kind === "unsung" ? !!score(a) - !!score(b) : kind === "score" ? score(b) - score(a) : 0) ||
        a.title.localeCompare(b.title);
    });
    $("sort-action").textContent = "Sort: " + SORTS[sort][1];
  }

  function nextSort() {
    var stay = menu;
    sort = (sort + 1) % SORTS.length;
    localStorage.setItem("sort", SORTS[sort][0]);
    sortSongs();
    signature = "";           // also when the order stays the same
    cards = [];
    focus = 0;
    render();
    setMenu(stay);
  }

  // ---- Who sings what

  function nameKey(entry) { return entry.id + "|" + entry.song.file_hash; }

  // Chosen on the TV ("" for nobody), on a phone, or by whoever requested the song.
  function singerOf(entry) {
    var key = nameKey(entry);
    return key in names ? names[key] : Phones.singerOf(key) || wishers[plain(entry.song.title + "|" + entry.song.artist)] || "";
  }

  var wishers = {};       // who requested a song that became ready: { "title|artist": name }

  function loadWishers() {
    if (!Api.canRequest() || !queue.some(function (entry) { return !singerOf(entry) && !(nameKey(entry) in names); })) return;
    Api.ask("").then(function (state) {
      wishers = {};
      state.wishes.forEach(function (wish) {
        if (wish.status === "ready" && wish.requested_by && wish.requested_by !== "TV") wishers[plain(wish.title + "|" + wish.artist)] = wish.requested_by;
      });
      showTitle();
      if (!$("upnext").hidden) showNext();
    }).catch(function () {});
  }

  function setName(entry, name) {
    var kept = {};
    queue.forEach(function (old) { if (nameKey(old) in names) kept[nameKey(old)] = names[nameKey(old)]; });
    names = kept;
    names[nameKey(entry)] = name;
    localStorage.setItem("names", JSON.stringify(names));
  }

  // The singers Nightingale knows, and the phones that sing along now.
  function allSingers() {
    return profiles.profiles.concat(Phones.names().filter(function (name) { return profiles.profiles.indexOf(name) < 0; }));
  }

  function typeName(done, cancel) {
    naming = { done: done, cancel: cancel };
    $("singer").hidden = false;
    $("singer-name").value = "";
    focusField("singer-name");
    if (Player.finished()) asked.wait();
  }

  // The TV's keyboard gives no key presses, only text.
  $("singer-name").addEventListener("input", function () { if (Player.finished()) asked.wait(); });

  // The best of everybody who sang in the last hours.
  function evening() {
    var singers = {}, since = (Date.now() - EVENING_MS) / 1000;
    profiles.scores.forEach(function (record) {
      if (record.played_at < since) return;
      var singer = singers[record.profile] = singers[record.profile] || { name: record.profile, score: -1, songs: 0 };
      singer.songs++;
      if (record.score > singer.score) { singer.score = record.score; singer.hash = record.song_hash; }
    });
    return Object.keys(singers).map(function (name) { return singers[name]; }).sort(function (a, b) { return b.score - a.score; });
  }

  function showParty() {
    var list = evening().slice(0, 5);
    $("party-rows").textContent = "";
    list.forEach(function (singer, i) {
      var row = document.createElement("div"), song = songs.filter(function (song) { return song.file_hash === singer.hash; })[0];
      [i + 1 + ". " + singer.name, Math.round(singer.score / 10), (song ? song.title : "") + (singer.songs > 1 ? " · " + singer.songs + " songs" : "")].forEach(function (value) {
        var cell = document.createElement("span");
        cell.textContent = value;
        row.appendChild(cell);
      });
      $("party-rows").appendChild(row);
    });
    $("party").hidden = !list.length;
    return list.length;
  }

  // A requested song is prepared twice: KaraokeDock lets Nightingale time the lyrics again after the first round.
  // Until KaraokeDock is done the song is not ready, whatever Nightingale says in between.
  var unfinished = [];     // the requests that are being prepared

  function hold(list) {
    var name = function (item) { return plain(item.title + "|" + item.artist); };
    var loose = function (item) { return plain(item.title).replace(/\s*[(\[].*| - .*/, "") + "|" + plain(item.artist); };
    list.forEach(function (song) { song.held = false; });
    unfinished.forEach(function (wish) {
      var same = list.filter(function (song) { return name(song) === name(wish); });
      if (!same.length) same = list.filter(function (song) { return loose(song) === loose(wish); });
      same.forEach(function (song) { song.held = true; });
    });
    list.forEach(function (song) { song.is_analyzed = song.prepared && !song.held; });
  }

  function loadUnfinished() {
    if (!Api.canRequest()) return;
    var use = function (wishes) {
      unfinished = wishes;
      hold(songs);
      sortSongs();
      if (screen === "library") render();
    };
    Api.ask("").then(function (state) {
      use(state.wishes.filter(function (wish) { return wish.status === "preparing"; }));
    }).catch(function () { use([]); });
  }

  function refresh() {
    if (screen !== "library") return Promise.resolve();
    loadUnfinished();
    return Promise.all([Api.songs(), Api.command("load_analysis_queue"), Api.command("load_profiles")]).then(function (results) {
      preparing = results[1].entries;
      profiles = results[2];
      setSongs(results[0]);
      showTitle();
    }).catch(function () {});
  }

  // ---- Searching the list

  function plain(text) { return text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f'’.]/g, ""); }

  function matches(song) {
    var text = plain(song.title + " " + song.artist);
    return plain(filter).split(/\s+/).every(function (word) { return text.indexOf(word) >= 0; });
  }

  function setFilter(text) {
    if (text === filter) return;
    filter = text;
    $("find-action").textContent = filter ? "Search: " + filter : "Search";
    if (cards[focus]) cards[focus].card.classList.remove("focus");
    cards = [];
    focus = 0;
    render();
  }

  function showFind() {
    $("find-form").hidden = false;
    $("find").value = filter;
    focusField("find");
  }

  function closeFind() { $("find").blur(); $("find-form").hidden = true; }

  function finding() { return !$("find-form").hidden; }

  // ---- Scores

  // The best of every singer, highest first: "1. Anna 87 · 2. Bob 74".
  function best(hash) {
    var top = {};
    profiles.scores.forEach(function (record) {
      if (record.song_hash === hash) top[record.profile] = Math.max(record.score, top[record.profile] || 0);
    });
    return Object.keys(top).sort(function (a, b) { return top[b] - top[a]; }).slice(0, 3).map(function (name, i) {
      return i + 1 + ". " + name + " " + Math.round(top[name] / 10);
    }).join(" · ");
  }

  function showTitle() {
    var item = cards[focus];
    if (!item) return;
    var scores = item.queue ? "" : best(item.song.file_hash);
    $("focused-title").textContent = item.queue ? "Play queue" : item.song.title;
    $("focused-artist").textContent = item.queue ? "First: " + (singerOf(queue[0]) && singerOf(queue[0]) + " with ") + queue[0].song.title + " · " + queue[0].song.artist : item.song.artist + (scores && "  ★ " + scores);
  }

  // Asks who sang, one singer after the other. Without an answer the evening goes on and nothing is saved.
  function askSingers(results, song, done) {
    var result = results[0], again = askSingers.bind(null, results, song, done);
    if (!result) { asked = { wait: function () {} }; return done(); }
    function next() { closeSheet(); $("singer").hidden = true; askSingers(results.slice(1), song, done); }
    function save(name) {
      Range.add(name, result.heard);
      results.slice(1).forEach(function (other) { other.taken = (result.taken || []).concat(name); });
      closeSheet();
      Api.command("add_score", { songHash: song.file_hash, score: result.score, profile: name }).then(function () {
        return Api.command("load_profiles");
      }).then(function (loaded) { profiles = loaded; }).catch(function (error) { toast(error.message); }).then(function () {
        if (Player.finished() && asked === mine) next();
      });
    }
    var mine = asked = {};
    asked.wait = function () { clearInterval(nextTimer); nextTimer = setTimeout(next, ASK_MS); };
    asked.save = function (name) {
      Api.command("create_profile", { name: name }).then(function () { save(name); }).catch(function (error) { toast(error.message); result.name = ""; again(); });
    };
    showReport([result]);
    $("status").textContent = (results.length > 1 || result.taken ? result.color + ": " : "Score: ") + Math.round(result.score / 10) + "\n" + (result.name || "Who sang?");
    asked.wait();
    if (result.name) return asked.save(result.name);
    openSheet(allSingers().filter(function (name) { return (result.taken || []).indexOf(name) < 0; }).map(function (name) {
      return { label: text(name), run: function () { asked.save(name); } };
    }).concat([
      { label: text("New singer"), run: function () { typeName(asked.save, again); } },
      { label: text("Do not save"), run: next }
    ]));
  }

  $("singer").addEventListener("submit", function (event) {
    event.preventDefault();
    var name = $("singer-name").value.trim();
    if (!name) return;                   // the OK that opened the field can end up here; Back closes it
    $("singer").hidden = true;
    $("singer-name").blur();
    naming.done(name);
  });

  // "Queued", { Analyzing: 40 } or { Failed: "why" }; nothing for a song nobody asked to prepare.
  function progress(song) {
    var state = preparing[song.file_hash];
    if (!state) return song.held ? "Almost ready" : "Not ready yet";
    if (state === "Queued") return "Waiting to be prepared";
    return "Failed" in state ? "Preparing failed" : "Preparing " + state.Analyzing + "%";
  }

  function prepare() {
    var song = cards[focus].song;
    Api.command("enqueue", { target: { kind: "hashes", hashes: [song.file_hash] } }).then(function () {
      toast("Nightingale prepares " + song.title);
      refresh();
    }).catch(function (error) { toast(error.message); });
  }

  function hue(text) {
    var sum = 0;
    for (var i = 0; i < text.length; i++) sum = (sum * 31 + text.charCodeAt(i)) % 360;
    return sum;
  }

  function coverOf(song) { return song.album_art_path ? Api.file(song.album_art_path) : Covers.get(song); }

  function render() {
    var items = songs.filter(matches).map(function (song) { return { song: song }; });
    if (queue.length && !filter) items.unshift({ queue: true });
    var now = JSON.stringify([filter, songs.map(function (s) { return [s.file_hash, s.title, s.is_analyzed || progress(s), coverOf(s), s.key_offset, s.tempo]; }), queue.length, queue[0] && queue[0].id]);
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
        if (coverOf(item.song)) {
          item.image = new Image();
          item.image.loading = "lazy";
          item.image.onerror = function () { card.removeChild(item.image); item.image = null; };
          item.image.src = coverOf(item.song);
          item.colors = coverColors[coverOf(item.song)];
          card.appendChild(item.image);
        }
        if (!item.song.is_analyzed) {
          card.classList.add("waiting");
          var note = document.createElement("div");
          note.className = "note";
          note.textContent = progress(item.song);
          card.appendChild(note);
        }
      }
      card.addEventListener("mousemove", function () { if (focus !== index && !typing()) setFocus(index, true); });
      card.addEventListener("click", function () { closeFind(); setFocus(index, true); songSheet(); });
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
      $("focused-title").textContent = filter ? "No songs found" : "No songs yet";
      $("focused-artist").textContent = filter ? "" : "Add music to your Nightingale server";
    }
  }

  function setFocus(index, still) {
    if (!cards[index]) return;
    if (screen === "library" && index !== focus) closeSheet();
    setMenu(-1);
    if (cards[focus]) cards[focus].card.classList.remove("focus");
    focus = index;
    var item = cards[index];
    item.card.classList.add("focus");
    showTitle();
    // Two rows fit. The pointer must not move the list under itself.
    if (!still) $("grid").style.transform = "translateY(" + -Math.max(0, Math.floor(index / COLUMNS) - 1) * STEP + "px)";
    backdrop(item);
  }

  function setMenu(index) {
    menu = index;
    actions().forEach(function (action, i) { action.classList.toggle("focus", i === index); });
    if (cards[focus]) cards[focus].card.classList.toggle("focus", index < 0);
  }

  function actions() { return Array.prototype.filter.call($("menu").children, function (action) { return !action.hidden; }); }

  function runMenu() { [showFind, nextSort, showRequests, showMore][Array.prototype.indexOf.call($("menu").children, actions()[menu])](); }

  // Lights in the strongest colours of the cover, or in the colour of the tile without one.
  function plainColors(song) {
    return [0, 40, -50].map(function (turn) { return "hsl(" + (hue(song.artist) + turn + 360) % 360 + ", 42%, 38%)"; });
  }

  function backdrop(item) {
    movedAt = Date.now();
    if (!item.song) return Backdrop.setColors(["#8a6a1c", "#3a3260", "#5b4a86"]);
    var plain = plainColors(item.song);
    if (item.colors) return Backdrop.setColors(item.colors);
    Backdrop.setColors(plain);
    readColors(item, plain);
  }

  // Reading a cover costs frames, so it is done once per cover, before the highlight gets there, and remembered.
  var coverColors = {}, movedAt = 0, READ_MS = 200, REST_MS = 1000;
  try { coverColors = JSON.parse(localStorage.getItem("cover-colors")) || {}; } catch (e) {}

  function readColors(item, plain) {
    var cover = coverOf(item.song);
    if (!cover || item.colors === null) return;
    item.colors = null;                  // asked for once
    fetch(cover).then(function (r) { return r.blob(); }).then(function (blob) {
      return createImageBitmap(blob, { resizeWidth: 32, resizeHeight: 32 });
    }).then(function (image) {
      item.colors = strongest(image) || plain;
      coverColors[cover] = item.colors;
      if (cards[focus] === item) Backdrop.setColors(item.colors);
    }).catch(function () { item.colors = plain; });
  }

  // One cover at a time, and only while nobody moves through the list.
  setInterval(function () {
    if (screen !== "library" || document.hidden || Date.now() - movedAt < REST_MS) return;
    var next = cards.filter(function (item) { return item.song && item.colors === undefined && coverOf(item.song); })[0];
    if (next) return readColors(next, plainColors(next.song));
    var kept = {};                       // only covers that are still in the list
    songs.forEach(function (song) { if (coverColors[coverOf(song)]) kept[coverOf(song)] = coverColors[coverOf(song)]; });
    var text = JSON.stringify(kept);
    if (text !== localStorage.getItem("cover-colors")) localStorage.setItem("cover-colors", text);
  }, READ_MS);

  function strongest(image) {
    var canvas = document.createElement("canvas"), size = 32, bins = [], i;
    canvas.width = canvas.height = size;
    var paint = canvas.getContext("2d");
    paint.drawImage(image, 0, 0, size, size);
    var data = paint.getImageData(0, 0, size, size).data;
    for (i = 0; i < 18; i++) bins.push(0);
    for (i = 0; i < data.length; i += 4) {
      var r = data[i], g = data[i + 1], b = data[i + 2], max = Math.max(r, g, b), d = max - Math.min(r, g, b);
      if (d < 40) continue;
      var h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
      bins[Math.floor(h * 3) % 18] += d;
    }
    var order = bins.map(function (weight, i) { return i; }).sort(function (a, b) { return bins[b] - bins[a]; });
    if (bins[order[0]] < 4000) return null;   // black and white
    var picked = [order[0]];
    order.forEach(function (bin) {
      var apart = picked.every(function (p) { var gap = Math.abs(p - bin); return Math.min(gap, 18 - gap) >= 2; });
      if (picked.length < 3 && apart && bins[bin] > bins[order[0]] * 0.08) picked.push(bin);
    });
    return picked.map(function (bin) { return "hsl(" + (bin * 20 + 10) + ", 62%, 40%)"; });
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
    openSheet([{ label: text("Just add"), run: function () { enqueue(item, ""); } }].concat(allSingers().map(function (name) {
      return { label: text("For " + name), run: function () { enqueue(item, name); } };
    }), [{ label: text("For a new singer"), run: function () { typeName(function (name) { enqueue(item, name); }, function () { setFocus(focus); }); } }]));
  }

  function enqueue(item, name) {
    Api.command("add_playback_queue_entry", {
      fileHash: item.song.file_hash, sourceId: item.song.source_id, tempo: item.song.tempo, keyOffset: item.song.key_offset, addToFront: false
    }).then(function (entries) {
      setName(entries[entries.length - 1], name);
      setQueue(entries);
      showTitle();
      toast("Added: " + item.song.title + (name && " for " + name));
    }).catch(function (error) { toast(error.message); });
  }

  var onStage = "";       // who sings now, when the queue told

  function setQueue(entries) {
    queue = entries;
    loadWishers();
    if (screen === "library") render();
    if (!$("upnext").hidden) showNext();
    if (Player.active()) Player.publishStatus();
  }

  // ---- Playing

  function play(song, key, singer, tempo) {
    clearInterval(nextTimer);
    onStage = singer || "";
    $("remote").hidden = true;
    awake();
    show("player");
    cards.forEach(function (item) { if (item.song && item.song.file_hash === song.file_hash) backdrop(item); });
    Player.play(song, key, tempo);
    if (onStage) $("song-artist").textContent += " · " + onStage;
  }

  function playNext(key) {
    clearInterval(nextTimer);
    var entry = queue[0], last = Player.song(), singer = entry && singerOf(entry);
    if (!entry) return leave();
    if (last) songs.forEach(function (song) { if (song.file_hash === last.file_hash) { song.key_offset = last.key_offset; song.tempo = last.tempo; } });
    // Off the queue first, so that a song that fails cannot block the next one.
    Api.command("remove_playback_queue_entry", { id: entry.id }).then(function (entries) {
      queue = entries;
      // The list knows the key the song has now, the queue the one that was asked for.
      play(songs.filter(function (song) { return song.file_hash === entry.song.file_hash; })[0] || entry.song, key === undefined ? entry.keyOffset : key, singer, entry.tempo);
    }).catch(function (error) { toast(error.message); });
  }

  function leave() {
    clearInterval(nextTimer);
    Player.stop();
    awake();
    show("library");
    render();
    setFocus(focus);
    refresh();
  }

  Player.hooks.started = function () { closeSheet(); awake(); };
  Player.hooks.failed = toast;
  Player.hooks.hasNext = function () { return queue.length > 0; };
  Player.hooks.ended = function () {
    var song = Player.song(), results = Singer.scores();
    ["line", "next", "countdown"].forEach(function (id) { $(id).textContent = ""; });
    if (results.length === 1 && !results[0].name) results[0].name = onStage;
    var began = Date.now(), all = results.slice(), after = function () { showResult(results.length ? best(song.file_hash) : ""); };
    onOk = null;
    $("player").classList.add("after");
    $("lane").getContext("2d").clearRect(0, 0, 1740, 250);
    askSingers(results, song, function () {
      $("status").textContent = "";
      // Who had to type or choose a name saw their lines meanwhile.
      if (!all.length || (all.length === 1 && Date.now() - began > 6000) || !showReport(all)) return after();
      wait(REPORT_SECONDS, function () {}, after);
    });
  };

  // ---- After a song

  function closeAfter() { $("report").hidden = $("upnext").hidden = true; onOk = null; }

  // Counts down; OK does not wait for it.
  function wait(left, tick, done) {
    onOk = function () { clearInterval(nextTimer); done(); };
    clearInterval(nextTimer);
    tick(left);
    nextTimer = setInterval(function () { if (--left <= 0) onOk(); else tick(left); }, 1000);
  }

  function element(kind, parent, words, name) {
    var made = document.createElement(kind);
    if (words) made.textContent = words;
    if (name) made.className = name;
    parent.appendChild(made);
    return made;
  }

  // Every line as a bar, the best line, and the two that need practice.
  function showReport(results) {
    $("report").textContent = "";
    results.forEach(function (result) {
      var sung = result.lines.map(function (score, index) { return { score: score, text: Player.line(index) }; });
      var order = sung.filter(function (line) { return line.score !== null; }).sort(function (a, b) { return b.score - a.score; }), said = {};
      order = order.filter(function (line) { var key = plain(line.text), first = !said[key]; said[key] = true; return first; });
      if (order.length < 4) return;
      var part = element("div", $("report"), "", "singer");
      part.style.color = result.tone;
      element("h3", part, (result.name ? result.name + " · " : "") + Math.round(result.score / 10));
      var bars = element("div", part, "", "bars");
      sung.forEach(function (line) {
        var bar = element("i", bars, "", line.score === null ? "skipped" : line.score < 0.6 ? "weak" : "");
        if (line.score !== null) bar.style.height = Math.round(7 + 93 * line.score) + "%";
      });
      function row(label, line) {
        var words = element("p", part);
        element("b", words, label + " " + Math.round(100 * line.score));
        words.appendChild(document.createTextNode(line.text));
      }
      row("Best line", order[0]);
      order.slice(-2).reverse().forEach(function (line) { if (line.score < 0.8) row("To practise", line); });
    });
    $("report").classList.toggle("many", $("report").children.length > 2);
    $("report").hidden = !$("report").children.length;
    return !$("report").hidden;
  }

  var suggested = {};     // the key that suits the next singer: { entry, steps }

  function listed(entry) { return songs.filter(function (song) { return song.file_hash === entry.song.file_hash; })[0] || entry.song; }

  // The next song in the queue: who, what, and in which key.
  function showNext() {
    var entry = queue[0];
    if (!entry) { $("upnext").hidden = true; return closeSheet(); }
    var singer = singerOf(entry), song = listed(entry), cover = coverOf(song), range = singer && Range.of(singer);
    $("upnext-title").textContent = song.title;
    $("upnext-cover").hidden = !cover;
    if (cover && $("upnext-cover").src !== cover) $("upnext-cover").src = cover;
    $("upnext").hidden = false;
    if (suggested.entry !== nameKey(entry) + singer) {
      var mine = suggested = { entry: nameKey(entry) + singer };
      if (range) Player.notesOf(song).then(function (notes) {
        mine.steps = Range.steps(notes, range);
        if (mine === suggested && !$("upnext").hidden) showNext();
      }).catch(function () {});
    }
    var other = suggested.steps !== undefined && suggested.steps !== entry.keyOffset;
    $("upnext-key").textContent = song.artist + " · key: " + keyName(entry.keyOffset) + (suggested.steps === entry.keyOffset ? ", best for " + singer : "");
    var stay = sheet ? choice : 0, items = [{ label: text("Start now"), run: function () { playNext(); } }];
    if (other) items.push({ label: text("Key: " + keyName(suggested.steps) + ", best for " + singer), run: function () { playNext(suggested.steps); } });
    openSheet(items);
    focusSheet(Math.min(stay, items.length - 1));
  }

  function showResult(result) {
    closeAfter();
    if (!queue.length && !result) return leave();
    if (result && evening().length > 1) showParty();
    if (queue.length) showNext();
    // Back to the songs when the queue is empty.
    wait(queue.length ? NEXT_SECONDS : PARTY_SECONDS, function (left) {
      var singer = queue.length ? singerOf(queue[0]) : "";
      $("status").textContent = queue.length ? "" : "★ " + result;
      $("upnext-head").textContent = "Next" + (singer && ": " + singer) + " · " + left + (result && $("party").hidden ? "    ★ " + result : "");
    }, function () { playNext(); });
  }

  // ---- Requests

  var STATUS = { new: "Waiting", searching: "Looking for it", downloading: "Downloading", preparing: "Making the karaoke version", ready: "Ready to sing", failed: "Failed" };
  var FIELD = -2, TITLES = -1;            // what comes above the rows
  // kind: "wishes" (asked for earlier), "found" (by a search) or "removed" (can be put back).
  var ROWS = 7;                           // as many as fit under the search field
  var rows = [], first = 0, row = FIELD, kind = "wishes", asking = 0, searching = 0, titlesFirst = false;

  function showRows(title, removed) {
    show("request");
    $("request-title").textContent = title;
    $("search").hidden = $("titles").hidden = removed;
    $("request-text").textContent = "";
    setRows([], removed ? "removed" : "wishes");
  }

  // ---- Songs that were removed

  function showRemoved() {
    showRows("Removed songs", true);
    loadRemoved();
  }

  function loadRemoved() {
    var mine = ++asking;
    Api.ask("/removed").then(function (list) {
      if (mine !== asking || screen !== "request") return;
      setRows(list, "removed");
      if (list.length) setRow(Math.max(0, row));
      $("request-text").textContent = list.length ? "OK puts a song back" : "Nothing was removed in the last 30 days";
    }).catch(function () { if (mine === asking) $("request-text").textContent = "No answer from the request server, or it needs an update"; });
  }

  var restoring = false;
  function restore(item) {
    if (restoring) return;
    restoring = true;
    $("request-text").textContent = "Putting " + item.title + " back…";
    Api.ask("/restore", { id: item.id }).then(function (result) {
      toast(result.message + (result.ready ? "" : ". It has to be prepared again"));
    }).catch(function (error) { toast(error.message); }).then(function () {
      restoring = false;
      if (screen === "request" && kind === "removed") loadRemoved(); else refresh();
    });
  }

  // From the search to the song itself, when Nightingale has it already.
  function showSong(hash) {
    function open() {
      var index = -1;
      cards.forEach(function (item, i) { if (item.song && item.song.file_hash === hash) index = i; });
      if (index < 0 || screen !== "library") return false;
      setFocus(index);
      songSheet();
      return true;
    }
    document.activeElement.blur();
    show("library");
    setFilter("");
    if (!open()) refresh().then(open);
  }

  function showRequests() {
    showRows("Request a song", false);
    $("wanted").value = "";
    setRow(FIELD);
    loadWishes("");
  }

  // still: the list changed, not the choice, so the keyboard stays as it is.
  function setRow(index, still) {
    if (kind === "removed" && index < 0 && rows.length) index = 0;    // no search field there
    var from = first;
    row = index;
    if (row >= 0) first = Math.max(row - ROWS + 1, Math.min(row, first));
    if (first !== from) drawRows();
    Array.prototype.forEach.call($("rows").children, function (element, i) { element.classList.toggle("focus", first + i === row); });
    $("place").textContent = rows.length > ROWS ? (row >= 0 ? row + 1 + " of " : "") + rows.length : "";
    $("titles").classList.toggle("focus", index === TITLES);
    if (still) return;
    if (index === FIELD && kind !== "removed") focusField("wanted"); else { waiting = null; $("wanted").blur(); }
  }

  function setRows(list, newKind) {
    var stay = newKind === kind ? Math.min(row, list.length - 1) : -1;
    if (newKind !== kind || stay < 0) first = 0;
    first = Math.max(0, Math.min(first, list.length - ROWS));
    kind = newKind;
    rows = list;
    drawRows();
    setRow(stay >= 0 ? stay : row >= 0 ? FIELD : row, true);
  }

  // Only the rows that fit are there. Going further replaces them, which stays fast with any number of songs.
  function drawRows() {
    $("rows").textContent = "";
    rows.slice(first, first + ROWS).forEach(function (item, i) {
      var index = first + i;
      var element = document.createElement("div"), name = document.createElement("div"), artist = document.createElement("small"), state = document.createElement("small");
      element.className = "row";
      name.textContent = item.title;
      artist.textContent = item.artist + (item.album ? " · " + item.album : "");
      state.textContent = kind === "removed" ? "Kept for " + item.daysLeft + (item.daysLeft === 1 ? " day" : " days") :
        kind === "found" ? (item.ready ? "Ready to sing" : item.hash ? "Not ready yet" : item.file ? "In your music" : "") : /^\d+%$/.test(item.detail || "%") ? STATUS[item.status] + " " + (item.detail || "") : item.detail;
      name.appendChild(artist);
      element.appendChild(name);
      element.appendChild(state);
      element.addEventListener("mousemove", function () { if (row !== index && !typing()) setRow(index); });
      element.addEventListener("click", function () { setRow(index); runRow(); });
      $("rows").appendChild(element);
    });
  }

  // Leaves the text alone when message is not given.
  function loadWishes(message) {
    var mine = ++asking;
    return Api.ask("").then(function (state) {
      if (mine !== asking || screen !== "request" || kind === "removed") return;
      setRows(state.wishes, "wishes");
      if (!state.enabled) message = "Song requests are switched off on the server";
      else if (message === "") message = state.wishes.length ? "Requested earlier. OK on a song checks it now." : "Type a song and press OK";
      if (message !== undefined) $("request-text").textContent = message;
    }).catch(function () { if (mine === asking) $("request-text").textContent = "No answer from the request server"; });
  }

  function toggleTitles() {
    titlesFirst = !titlesFirst;
    $("titles").classList.toggle("on", titlesFirst);
    if (kind === "found") searchSongs(true);
  }

  function searchSongs(stay) {
    var text = $("wanted").value.trim(), mine = ++asking;
    if (!text) return loadWishes("");
    searching = mine;                    // the list of wishes waits: loading it would throw the answer away
    $("request-text").textContent = "Searching…";
    Api.ask("/search?q=" + encodeURIComponent(text) + (titlesFirst ? "&titles=1" : "")).then(function (list) {
      if (mine !== asking || screen !== "request") return;
      setRows(list, "found");
      $("request-text").textContent = list.length ? "OK on a song requests it" + (list.length > ROWS ? ". Left and right: " + ROWS + " songs at a time" : "") : "No songs found";
      if (list.length && !stay) setRow(0);
    }).catch(function (error) { if (mine === asking) $("request-text").textContent = error.message; }).then(function () { if (searching === mine) searching = 0; });
  }

  function runRow() {
    var item = rows[row], wasFound = kind === "found";
    if (!item) return;
    if (kind === "removed") return restore(item);
    if (wasFound && item.hash) return showSong(item.hash);
    asking++;
    $("request-text").textContent = "…";
    var call = wasFound ? Api.ask("", { artist: item.artist, title: item.title, file: item.file, requestedBy: "TV" }) : Api.ask("/" + item.id + "/check", {});
    call.then(function (result) {
      if (wasFound) $("wanted").value = "";
      return loadWishes(wasFound ? item.title + (item.file ? " is being prepared." : " is on its way. This can take a while.") : result.message);
    }).catch(function (error) { $("request-text").textContent = error.message; });
  }

  function requestKeys(code, event) {
    if (code === KEY.OK) {
      if (event.repeat) return event.preventDefault();
      // The search field sends its form. Without the keyboard, OK brings it back.
      if (row === FIELD) { if (document.activeElement !== $("wanted")) { event.preventDefault(); focusField("wanted"); } return; }
      event.preventDefault();
      if (row === TITLES) toggleTitles(); else runRow();
    }
    if (code === KEY.DOWN && row < rows.length - 1) { event.preventDefault(); setRow(row + 1); }
    if (code === KEY.UP && row > FIELD) { event.preventDefault(); setRow(row - 1); }
    if (row >= 0 && (code === KEY.LEFT || code === KEY.RIGHT)) {
      event.preventDefault();
      setRow(Math.max(0, Math.min(rows.length - 1, row + (code === KEY.LEFT ? -ROWS : ROWS))));
    }
  }

  $("rows").addEventListener("wheel", function (event) {
    if (rows.length && !typing()) setRow(Math.max(0, Math.min(rows.length - 1, Math.max(row, 0) + (event.deltaY > 0 ? 1 : -1))));
  });
  $("titles").addEventListener("click", function () { setRow(TITLES); toggleTitles(); });
  $("wanted").addEventListener("focus", function () { if (row !== FIELD) setRow(FIELD); });
  $("search").addEventListener("submit", function (event) { event.preventDefault(); $("wanted").blur(); searchSongs(); });
  setInterval(function () { if (screen === "request" && kind === "wishes" && !searching) loadWishes(); }, 10000);

  // ---- Phone remote

  function showPhoneMic() {
    if (!Phones.address()) return toast("Set up phone-mic first: see the README of this app");
    var address = Phones.address().replace(/^http:/, "https:");
    $("remote-title").textContent = "Sing with your phone";
    $("qr").src = Phones.address() + "/qr.svg";
    $("remote-text").textContent = "Scan, type your name and press Sing. The first time your phone warns about the certificate: choose to go on. Use the same Wi-Fi. " + address;
    $("remote").hidden = false;
  }

  // ---- Microphone delay

  var checking = null;    // the microphones being measured

  function showCheck() {
    closeSheet();
    checking = { state: "ready" };
    Singer.open(Player.audio(), Player.count());
    Player.audio().resume();
    $("check-text").textContent = "Hold the microphone or phone close to the speaker. On a phone, press Sing first.\nThen press OK: you hear a short tune.";
    $("check").hidden = false;
  }

  function closeCheck() {
    if (!checking) return;
    checking = null;
    Delay.stop();
    $("check").hidden = true;
    if (!Player.active()) Singer.close();
  }

  function runCheck() {
    var mine = checking, microphones = Singer.microphones();
    if (mine.state === "done") return closeCheck();
    if (mine.state === "busy") return;
    if (!microphones.length) { $("check-text").textContent = "No microphone found. Connect one, or press Sing on your phone.\nThen press OK."; return; }
    mine.state = "busy";
    $("check-text").textContent = "Listening…";
    Delay.measure(Player.audio(), microphones, function (delays) {
      if (mine !== checking) return;
      awake();
      var heard = delays.some(function (delay) { return delay !== null; });
      mine.state = heard ? "done" : "ready";
      $("check-text").textContent = delays.map(function (delay, i) {
        if (delay !== null) Singer.setDelay(microphones[i].key, delay);
        return microphones[i].label + ": " + (delay === null ? "did not hear the tune" : delay.toFixed(2) + " seconds, saved");
      }).join("\n") + (heard ? "\nThe score takes this into account from now on." : "\nTurn the sound up, hold it closer and press OK.");
    });
  }

  $("check").addEventListener("click", runCheck);

  // ---- The TV's own remote as microphone

  function remoteItems() {
    return Remote.possible() ? [{ label: function () { return "Sing with the remote: " + (Remote.enabled() ? "on" : "off"); }, stay: true, run: toggleRemoteMic }] : [];
  }

  function toggleRemoteMic() {
    Remote.toggle();
    listenToRemote();
    if (Remote.enabled()) toast("Hold the remote like a microphone. It listens only while a song plays.");
  }

  function listenToRemote() { Remote.want(!document.hidden && (!!checking || Player.playing())); }

  var asleep = null;
  Remote.onChange(function (state) {
    clearTimeout(asleep);
    if (state === "asleep") asleep = setTimeout(toast, 1500, "Move the remote to wake its microphone");
    if (state === "failed") toast("The remote's microphone did not start. This needs Homebrew Channel with root.");
  });
  setInterval(listenToRemote, 250);

  function showMore() {
    $("toast").classList.remove("show");    // it would cover the second row
    openSheet([
      { label: text("Phone remote"), run: toggleRemote },
      { label: text("Sing with your phone"), run: showPhoneMic },
      { label: text("Microphone delay"), run: showCheck }
    ].concat(remoteItems(), Api.canRequest() ? [{ label: text("Removed songs"), run: showRemoved }] : [], [
      { label: text("Top singers"), run: function () { if (!showParty()) toast("Nobody has a score this evening yet"); } },
      { label: text("Server"), run: showSetup }
    ]));
  }

  function toggleRemote() {
    if (!$("remote").hidden) { $("remote").hidden = true; return; }
    Api.remote().then(function (info) {
      if (!info.url) throw new Error();
      $("remote-title").textContent = "Phone remote";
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
    if (control.type === "select-theme") { Backdrop.select(control.key); Player.publishOptions(); }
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

  // ---- A row of choices. Holding a button is no option: over infrared a held OK arrives as separate presses.

  function openSheet(items) {
    sheet = items;
    choice = 0;
    $("sheet").textContent = "";
    items.forEach(function (item, index) {
      var button = document.createElement("div");
      button.className = "action";
      button.addEventListener("mousemove", function () { focusSheet(index); });
      button.addEventListener("click", function () { focusSheet(index); runSheet(); });
      $("sheet").appendChild(button);
    });
    $("sheet").hidden = false;
    focusSheet(0);
  }

  function focusSheet(index) {
    choice = index;
    Array.prototype.forEach.call($("sheet").children, function (button, i) {
      button.textContent = sheet[i].label();
      button.classList.toggle("focus", i === index);
    });
  }

  function closeSheet() { sheet = null; $("sheet").hidden = true; }

  function runSheet() {
    var item = sheet[choice];
    if (!item.stay) closeSheet();
    item.run();
    if (item.stay && sheet) focusSheet(choice);
  }

  function sheetKeys(code, event) {
    if (code === KEY.LEFT && choice) focusSheet(choice - 1);
    if (code === KEY.RIGHT && choice < sheet.length - 1) focusSheet(choice + 1);
    if (code === KEY.OK && !event.repeat) runSheet();
    if (Player.finished()) asked.wait();
    if (code === KEY.PLAY && !$("upnext").hidden) return playNext();
    if (code === KEY.PLAY && screen === "player" && !Player.finished()) { closeSheet(); Player.resume(); }
    if (screen === "library" && (code === KEY.UP || code === KEY.DOWN)) closeSheet();
  }

  function nextBackground() {
    Backdrop.next();
    Player.publishOptions();
    toast("Background: " + Backdrop.label());
  }

  function text(value) { return function () { return value; }; }

  function singersItem() {
    return { label: function () { return "Singers: " + (Player.singers() === "turns" ? "2, taking turns" : Player.singers()); }, stay: true, run: Player.toggleSingers };
  }

  // In steps of a tenth, as the server makes them. Nothing changes before the last button.
  // How long the lyrics and notes wait for the sound of this TV.
  function timingItem() {
    var step = function (by) { return function () { Player.setLate(Player.late() + by); }; };
    return { label: text("Lyrics timing"), run: function () {
      openSheet([
        { label: text("Lyrics earlier"), stay: true, run: step(-0.02) },
        { label: text("Lyrics later"), stay: true, run: step(0.02) },
        { label: function () { return "Continue with " + Math.round(Player.late() * 1000) + " ms"; }, run: Player.resume }
      ]);
    } };
  }

  function tempoItem(song, done) {
    var name = function (tempo) { return tempo === 1 ? "normal" : Math.round(tempo * 100) + "%"; }, now = song.tempo || 1;
    var step = function (by) { return function () { now = Math.max(0.7, Math.min(1.3, Math.round(now * 10 + by) / 10)); }; };
    return { label: function () { return "Tempo: " + name(song.tempo || 1); }, run: function () {
      openSheet([
        { label: text("Slower"), stay: true, run: step(-1) },
        { label: text("Faster"), stay: true, run: step(1) },
        { label: function () { return "Use tempo: " + name(now); }, run: function () { done(now); } }
      ]);
    } };
  }

  var KEY_STEPS = Range.MAX;

  function keyName(steps) { return steps ? Math.abs(steps) + (steps < 0 ? " lower" : " higher") : "original"; }

  // Half notes down or up. Nothing changes before the last button: making the new sound takes the server some seconds.
  function keyItem(song, done) {
    return { label: function () { return "Key: " + keyName(song.key_offset); }, run: function () { keySheet(song, song.key_offset, done); } };
  }

  // singer: whose best key this is, when it is a suggestion.
  function keySheet(song, steps, done, singer) {
    var best = steps;
    var items = [
      { label: text("Lower"), stay: true, run: function () { steps = Math.max(-KEY_STEPS, steps - 1); } },
      { label: text("Higher"), stay: true, run: function () { steps = Math.min(KEY_STEPS, steps + 1); } },
      { label: function () { return "Use key: " + keyName(steps) + (singer && steps === best ? ", best for " + singer : ""); }, run: function () { done(steps); } }
    ];
    var names = Range.names();
    if (names.length) items.push({ label: text(names.length > 1 ? "Key for a singer" : "Key for " + names[0]), run: function () {
      if (names.length === 1) return suggestKey(song, names[0], done);
      openSheet(names.map(function (name) { return { label: text(name), run: function () { suggestKey(song, name, done); } }; }));
    } });
    openSheet(items);
  }

  // Shows the key that suits this singer; it is only used after OK.
  function suggestKey(song, name, done) {
    var from = screen, at = focus;
    toast("Listening to the song…");
    Player.notesOf(song).then(function (notes) {
      if (sheet || screen !== from || focus !== at || (from === "player" && (Player.song() !== song || Player.playing()))) return;
      $("toast").classList.remove("show");
      keySheet(song, Range.steps(notes, Range.of(name)), done, name);
      focusSheet(2);
    }).catch(function (error) { toast(error.message); });
  }

  function changeKey(song, steps) {
    if (steps !== song.key_offset) toast("Changing the key…");
    changed(song, Api.setKey(song, steps), "key: " + keyName(steps));
  }

  function changeTempo(song, tempo) {
    if (tempo !== (song.tempo || 1)) toast("Changing the tempo…");
    changed(song, Api.setTempo(song, tempo), "tempo: " + Math.round(tempo * 100) + "%");
  }

  function changed(song, work, result) {
    work.then(function () {
      toast(song.title + ", " + result);
      refresh();
      if (screen === "library" && !sheet && cards[focus] && cards[focus].song && cards[focus].song.file_hash === song.file_hash) songSheet();
    }).catch(function (error) { toast(error.message); });
  }

  function songSheet() {
    var item = cards[focus];
    if (!item) return;
    if (item.queue) return select();
    if (!item.song.is_analyzed) {
      var state = preparing[item.song.file_hash];
      if (item.song.held || state && !state.Failed) return toast(progress(item.song));
      return openSheet([{ label: text("Prepare this song"), run: prepare }].concat(removeItems(item.song)));
    }
    openSheet([{ label: text("Sing now"), run: select }, { label: text("Add to queue"), run: addToQueue }, singersItem(), keyItem(item.song, function (steps) { changeKey(item.song, steps); }), tempoItem(item.song, function (tempo) { changeTempo(item.song, tempo); })].concat(removeItems(item.song)));
  }

  // KaraokeDock does this: Nightingale has no way to remove a song.
  function removeItems(song) {
    if (!Api.canRequest()) return [];
    return [{ label: text("Remove"), run: function () {
      openSheet([
        { label: text("Keep it"), run: songSheet },
        { label: text("Yes, remove " + song.title), run: function () { removeSong(song); } }
      ]);
    } }];
  }

  function removeSong(song) {
    toast("Removing " + song.title + "…");
    Api.ask("/remove", { hash: song.file_hash }).then(function (result) {
      toast(result.message + ". Undo: More, Removed songs");
      return refresh();
    }).catch(function (error) { toast(error.message); });
  }

  function speedName() { return { 1: "normal", 0.85: "slower", 0.7: "slowest" }[Player.speed()]; }

  function practiceSheet() {
    openSheet([
      { label: text("Go on"), run: Player.resume },
      { label: function () { return "Speed: " + speedName(); }, stay: true, run: Player.nextSpeed },
      { label: function () { return "Repeat: " + (Player.wholeVerse() ? "the verse" : "one line"); }, stay: true, run: Player.toggleVerse },
      { label: function () { return "Original singer: " + (Player.guide() ? "on" : "off"); }, stay: true, run: Player.toggleGuide },
      { label: text("Back to the song"), run: Player.endPractice }
    ]);
  }

  function pauseSheet() {
    Player.pause();
    if (Player.practising()) return practiceSheet();
    var items = [
      { label: text("Continue"), run: Player.resume },
      { label: function () { return "Background: " + Backdrop.label(); }, stay: true, run: function () { Backdrop.next(); Player.publishOptions(); } },
      { label: function () { return "Original singer: " + (Player.guide() ? "on" : "off"); }, stay: true, run: Player.toggleGuide },
      { label: text("From the start"), run: function () { Player.seek(0); Player.resume(); } }
    ];
    if (Player.canPractise()) items.splice(1, 0, { label: text("Practise this line"), run: function () { Player.practise(); toast("Practising: this does not count for the score"); } });
    items.push(singersItem(), keyItem(Player.song(), Player.changeKey), tempoItem(Player.song(), Player.changeTempo));
    items.push(timingItem());
    if (queue.length) items.push({ label: text("Next song"), run: playNext });
    items.push({ label: text("Phone remote"), stay: true, run: toggleRemote });
    if (Phones.address()) items.push({ label: text("Sing with your phone"), stay: true, run: showPhoneMic });
    items = items.concat(remoteItems());
    openSheet(items);
  }

  function libraryKeys(code, event) {
    var column = focus % COLUMNS;
    if (menu >= 0) {
      if (code === KEY.LEFT && menu) setMenu(menu - 1);
      if (code === KEY.RIGHT && menu < actions().length - 1) setMenu(menu + 1);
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
    if (code === KEY.OK && !event.repeat) songSheet();
    if (code === KEY.GREEN && !event.repeat) addToQueue();
    if (code === KEY.YELLOW) showSetup();
  }

  function playerKeys(code, event) {
    if (Player.finished()) {
      if (code === KEY.OK && !event.repeat) { if (onOk) onOk(); else playNext(); }
      return;
    }
    if (Player.practising()) {
      if (code === KEY.LEFT && !event.repeat) Player.movePractice(-1);
      if (code === KEY.RIGHT && !event.repeat) Player.movePractice(1);
      if (code === KEY.LEFT || code === KEY.RIGHT) return;
    }
    if (code === KEY.OK && !event.repeat && Player.ready()) pauseSheet();
    if (code === KEY.PLAY) Player.resume();
    if (code === KEY.PAUSE) Player.pause();
    if (code === KEY.STOP) leave();
    if (code === KEY.NEXT && queue.length) playNext();
    if (code === KEY.LEFT) Player.skip(-10);
    if (code === KEY.RIGHT) Player.skip(10);
    if (code === KEY.UP && !event.repeat) nextBackground();
    if ((code === KEY.DOWN || code === KEY.RED) && !event.repeat) {
      Player.toggleGuide();
      toast("Original singer " + (Player.guide() ? "on" : "off"));
    }
  }

  function back() {
    if (!$("remote").hidden) $("remote").hidden = true;
    else if (checking) closeCheck();
    else if (!$("party").hidden && screen === "library") $("party").hidden = true;
    else if (sheet && screen === "library") closeSheet();
    else if (!$("singer").hidden) { $("singer").hidden = true; $("singer-name").blur(); naming.cancel(); }
    else if (screen === "library" && (finding() || filter)) { closeFind(); setFilter(""); setFocus(focus); }
    else if (Player.practising()) { closeSheet(); Player.endPractice(); }
    else if (screen === "player") leave();
    else if (screen === "request") { document.activeElement.blur(); show("library"); setFocus(focus); refresh(); }
    else if (screen === "connect" && cards.length && !$("setup").hidden) { document.activeElement.blur(); show("library"); }
    else {
      var system = window.webOSSystem || window.PalmSystem;
      if (system && system.platformBack) system.platformBack();
    }
  }

  document.addEventListener("keydown", function (event) {
    var code = event.keyCode;
    if (awake()) { event.preventDefault(); return; }
    if (code === KEY.BACK || code === KEY.ESC) { event.preventDefault(); if (!event.repeat) back(); return; }
    if (screen === "connect") return setupKeys(code, event);
    if (screen === "request") return requestKeys(code, event);
    // The text fields: OK sends their form, unless it is still held from the button before.
    if (finding() || !$("singer").hidden) {
      if (code === KEY.OK && event.repeat) event.preventDefault();
      if (!$("singer").hidden) { if (Player.finished()) asked.wait(); }
      else if (code === KEY.DOWN) { event.preventDefault(); closeFind(); setFocus(focus); }
      return;
    }
    if (code === KEY.BLUE) { if (!event.repeat) toggleRemote(); return; }
    event.preventDefault();
    if (checking) { if (code === KEY.OK && !event.repeat) runCheck(); return; }
    if (!$("remote").hidden) { if (code === KEY.OK && !event.repeat) toggleRemote(); return; }
    if (!$("party").hidden && screen === "library") { if (!event.repeat) $("party").hidden = true; return; }
    if (sheet) sheetKeys(code, event);
    else if (screen === "library") libraryKeys(code, event); else playerKeys(code, event);
  });

  Array.prototype.forEach.call($("menu").children, function (action) {
    action.addEventListener("click", function () { setMenu(actions().indexOf(action)); runMenu(); });
  });

  $("find").addEventListener("input", function () { setFilter($("find").value.trim()); });
  $("find-form").addEventListener("submit", function (event) { event.preventDefault(); closeFind(); setFocus(focus); });

  $("setup").addEventListener("submit", function (event) {
    event.preventDefault();
    var address = normalize($("server").value);
    if (address) connect(address);
    else $("error").textContent = "Enter an address, such as 192.168.1.10:64448";
  });

  // webOS freezes an app that is not on the screen.
  document.addEventListener("visibilitychange", function () { if (document.hidden) Player.pause(); else refresh(); listenToRemote(); });
  Phones.onChange(function () { showTitle(); if (!$("upnext").hidden) showNext(); });
  Covers.onFound(function () { if (screen === "library") render(); });
  setInterval(refresh, 30000);
  setInterval(function () { if (Object.keys(preparing).length || unfinished.length) refresh(); }, 5000);
  setInterval(shift, SHIFT_MS);
  document.addEventListener("mousemove", function () { awake(); if (Player.finished() && sheet) asked.wait(); });
  awake();

  show("connect");
  readConfig(function (configured) {
    var address = configured || normalize(localStorage.getItem("server") || "");
    if (address) connect(address); else showSetup();
  });
})();
