// Plays one song: the music and the original singer as two exactly aligned tracks, and the lyrics on top.
var Player = (function () {
  var $ = function (id) { return document.getElementById(id); };
  var context = null, guideGain = null, output = null;
  var guide = 0, lastGuide = 0.3;
  var song = null, load = 0;             // load: a newer song makes older downloads do nothing
  var music = null, vocals = null, sources = [];
  var offset = 0, startedAt = 0, playing = false, finished = false;
  var lines = [], turns = null, shown = -1, words = [], frame = 0, countdown = "";
  var published = 0, quiet = null;
  var SPEEDS = [1, 0.85, 0.7], loop = null, speed = 1, whole = false;   // practising: which lines, how fast, a line or a verse
  var hooks = { started: function () {}, ended: function () {}, failed: function () {}, hasNext: function () { return false; } };

  function audio() {
    if (!context) {
      context = new (window.AudioContext || window.webkitAudioContext)();
      guideGain = context.createGain();
      guideGain.gain.value = guide;
      guideGain.connect(context.destination);
      output = context.createGain();
      output.connect(context.destination);
      Backdrop.connect(output);
    }
    return context;
  }

  function duration() { return music ? music.duration : song ? song.duration_secs : 0; }
  function position() {
    if (!playing) return offset;
    return Math.max(0, Math.min(duration(), offset + (context.currentTime - startedAt) * pace()));
  }

  // The speakers are later than the clock of the browser, so lyrics, notes and the song's own video wait for them.
  // Measured on webOS 26 with the TV's own speakers: 43 ms in the browser and about 80 in the TV. Can be changed per TV.
  var LATE = 0.13, MOST_LATE = 0.5, late = parseFloat(localStorage.getItem("picture-delay"));
  if (!(late >= 0 && late <= MOST_LATE)) late = window.PalmServiceBridge ? LATE : 0;
  function setLate(seconds) {
    late = Math.max(0, Math.min(MOST_LATE, Math.round(seconds * 100) / 100));
    localStorage.setItem("picture-delay", late);
  }
  // The place in the song that is heard now.
  function heardNow() { return playing ? Math.max(Math.min(offset, position()), position() - late * pace()) : offset; }

  // ---- Sound

  function connect(buffer, output, at) {
    var source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(output);
    var now = context.currentTime;
    if (at < buffer.duration) source.start(0, at);
    sources.push(source);
    return now;
  }

  function stopSources() {
    sources.forEach(function (source) {
      source.onended = null;
      try { source.stop(); } catch (e) {}
      source.disconnect();
    });
    sources = [];
  }

  function pace() { return loop && loop.slow ? speed : 1; }

  function start(at) {
    stopSources();
    offset = Math.max(0, Math.min(at, duration()));
    var slow = loop && loop.slow, from = slow ? (offset - loop.from) / speed : offset;
    startedAt = connect(slow ? slow[0] : music, output, from);
    if (slow ? slow[1] : vocals) connect(slow ? slow[1] : vocals, guideGain, from);
    playing = true;
    hooks.started();
  }

  function decode(path) {
    return fetch(Api.file(path)).then(function (response) {
      if (!response.ok) throw new Error("HTTP " + response.status);
      return response.arrayBuffer();
    }).then(function (data) {
      return new Promise(function (resolve, reject) { audio().decodeAudioData(data, resolve, reject); });
    });
  }

  // ---- Screen

  function time(seconds) {
    seconds = Math.floor(seconds);
    return Math.floor(seconds / 60) + ":" + ("0" + seconds % 60).slice(-2);
  }

  function showControls() {
    $("player").classList.remove("quiet");
    clearTimeout(quiet);
    if (playing) quiet = setTimeout(function () { $("player").classList.add("quiet"); }, 5000);
  }

  function showGuide() {
    $("guide").textContent = song && song.no_stems ? "always on" : guide ? Math.round(guide * 100) + "%" : "off";
  }

  function showLine(index) {
    shown = index;
    var line = lines[index];
    $("line").textContent = "";
    words = [];
    $("next").textContent = lines[index + 1] ? lines[index + 1].text : "";
    $("next").className = turns && lines[index + 1] ? "turn" + turns[index + 1] : "";
    if (!line) return;
    $("line").className = line.text.length > 30 ? "long" : "";
    if (turns) $("line").classList.add("turn" + turns[index]);
    line.words.forEach(function (word, i) {
      if (i && line.spaced) $("line").appendChild(document.createTextNode(" "));
      var element = document.createElement("span");
      element.className = "word";
      element.textContent = word.word;
      $("line").appendChild(element);
      words.push({ start: word.start, end: word.end, element: element, filled: -1 });
    });
  }

  function showCountdown(wait) {
    var text = "";
    if (wait > 3) text = "♪ " + Math.ceil(wait);
    else if (wait > 0 && countdown) text = "•••".slice(0, Math.ceil(wait));
    if (text === countdown) return;
    countdown = text;
    $("countdown").innerHTML = text[0] === "•" ? text.replace(/•/g, "<b></b>") : text;
  }

  function draw() {
    if (!song) return;
    frame = requestAnimationFrame(draw);
    var now = heardNow(), clock = position();
    var index = 0;
    while (index < lines.length && lines[index].end + 0.25 < now) index++;
    if (loop) index = Math.max(loop.first, Math.min(loop.last, index));
    if (index !== shown) showLine(index);
    showCountdown(lines[index] && music ? lines[index].start - now : 0);
    if (!finished) Singer.draw(now, playing, pace(), clock);
    Backdrop.draw();
    Film.tick(now * tempo(), playing, tempo() * pace());
    words.forEach(function (word) {
      var filled = now >= word.end ? 1 : now <= word.start ? 0 : (now - word.start) / (word.end - word.start);
      if (filled === word.filled) return;
      word.filled = filled;
      word.element.style.backgroundPosition = (100 - filled * 100) + "% 0";
    });
    if (Date.now() - published > 1000) {
      // The score shows itself for 4 of every 20 seconds.
      $("score").classList.toggle("show", now % 20 < 4);
      $("elapsed").textContent = time(now);
      $("played").style.transform = "scaleX(" + (duration() ? now / duration() : 0) + ")";
      publishProgress();
    }
    if (playing && loop) { if (clock >= loop.to) start(loop.from); }
    else if (playing && music && clock >= duration() - 0.05) finish();
  }

  // ---- Phone remote

  function status() {
    return { active: !!song, paused: !!song && !playing && !finished, finished: finished, hasNext: hooks.hasNext(), sessionPlayback: false };
  }

  function publishProgress() {
    published = Date.now();
    var now = position(), state = status(), previous = null, next = null;
    lines.forEach(function (line) {
      if (line.start < now - 1.5) previous = line.start;
      if (next === null && line.start > now + 0.2) next = line.start;
    });
    var ms = function (seconds) { return seconds === null ? null : Math.round(seconds * 1000); };
    state.playing = playing;
    state.positionMs = ms(now);
    state.durationMs = ms(duration());
    state.skipIntro = !!lines.length && now < lines[0].start - 5;
    state.skipOutro = !!lines.length && now > lines[lines.length - 1].end;
    state.previousLineMs = ms(previous);
    state.nextLineMs = ms(next);
    Api.publish("set_playback_progress", state);
  }

  function publishStatus() {
    Api.publish("set_playback_status", status());
    publishProgress();
  }

  function publishOptions() {
    Api.publish("set_playback_options", {
      guideVolume: guide, guideAvailable: !!song && !song.no_stems, multiplayer: false,
      micEnabled: false, micMonitorEnabled: false, selectedMicId: null, microphones: [],
      themes: Backdrop.styles(), themeKey: Backdrop.current(),
      flavors: [], flavorKey: "", flavorAvailable: false
    });
  }

  // ---- Actions

  // "1" to "4", or "turns": two singers who each have their own lines.
  function mode() { return localStorage.getItem("singers") || "1"; }
  function singers() { return mode() === "turns" ? 2 : Number(mode()); }

  // The tempo the server made the song in. All times here are those of the changed song; only its video has the original ones.
  function tempo() { return song && song.tempo || 1; }

  function setTurns() {
    turns = mode() === "turns" && lines.length ? Turns.divide(lines) : null;
    Singer.setTurns(lines, turns);
    shown = -1;
  }

  function linesOf(transcript) {
    var spaced = ["ja", "zh", "yue", "th"].indexOf(transcript.language) < 0;
    return transcript.segments.filter(function (line) { return line.words && line.words.length; }).map(function (line) {
      return { start: line.start, end: line.end, text: line.text.trim(), words: line.words, spaced: spaced };
    });
  }

  // The notes to sing need both the singer's track and the lyrics, whichever comes last.
  var heard = {};

  function useNotes(mine) {
    if (mine !== heard || !mine.notes || !mine.lyrics) return;
    var notes = Notes.clean(mine.notes, lines, mine.voice);
    heard = {};              // the singer's track is large
    Singer.setNotes(notes);
    if (notes.length) Range.keepSong(song.file_hash, notes, song.key_offset);
  }

  function play(next, key, speed) {
    stop(true);
    var mine = ++load;
    heard = {};
    song = next;
    $("song-title").textContent = song.title;
    $("song-artist").textContent = song.artist;
    $("total").textContent = time(song.duration_secs / tempo());
    $("status").textContent = "Loading…";
    showGuide();
    showControls();
    publishOptions();
    publishStatus();
    draw();
    audio().resume();
    Singer.open(audio(), singers());
    var current = function () { return mine === load; };
    if (song.is_video) Api.command("ensure_playable_source_video", { fileHash: song.file_hash }).then(function (path) {
      if (!current() || !path) return;
      Backdrop.setSong(path);
      publishOptions();
    }).catch(function () {});
    // The lyrics depend on the tempo, not on the key.
    (speed === undefined || speed === tempo() ? Promise.resolve() : retiming(speed)).then(function () {
      if (!current()) return;
      loadLyrics();
      return key === undefined || key === song.key_offset ? null : changing(key);
    }).then(function () { if (current()) loadSound(); });
  }

  function loadLyrics() {
    var mine = load, notes = heard;
    var done = function () { notes.lyrics = true; useNotes(notes); };
    Api.command("load_transcript", { fileHash: song.file_hash }).then(function (transcript) {
      if (mine !== load) return;
      lines = linesOf(transcript);
      setTurns();
      done();
    }).catch(function () {
      if (mine !== load) return;
      done();
      $("next").textContent = "No lyrics for this song";
    });
  }

  // A song that cannot change key or tempo is still sung, as it is.
  function retiming(speed) {
    $("status").textContent = "Changing the tempo…";
    return Api.setTempo(song, speed).catch(function (error) { hooks.failed(error.message); });
  }

  function changing(key) {
    $("status").textContent = "Changing the key…";
    return Api.setKey(song, key).catch(function (error) { hooks.failed(error.message); });
  }

  function loadSound() {
    var mine = load;
    var current = function () { return mine === load; };
    $("status").textContent = "Loading…";
    Api.command("get_audio_paths", { fileHash: song.file_hash }).then(function (paths) {
      var singer = paths.vocals ? decode(paths.vocals) : Promise.resolve(null);
      singer.catch(function () {});
      return decode(paths.instrumental).then(function (buffer) {
        if (!current()) return;
        music = buffer;
        $("status").textContent = "";
        $("total").textContent = time(duration());
        start(offset);
        showControls();
        publishStatus();
        // The singer may join a moment later: nobody has to wait for a track that is usually silent.
        return singer.then(function (voice) {
          if (!current() || !voice) return;
          vocals = voice;
          if (playing && !loop) connect(vocals, guideGain, position());
          if (Singer.hasNotes()) return;
          return Pitch.notes(voice).then(function (notes) {
            if (!current()) return;
            heard.notes = notes;
            heard.voice = voice;
            useNotes(heard);
          });
        }, function () {});
      });
    }).catch(function (error) {
      if (current()) $("status").textContent = "This song does not play\n" + error.message;
    });
  }

  // The notes of a song, for Range. The first time the singer's track has to be fetched.
  function notesOf(song) {
    var known = Range.song(song.file_hash);
    if (known) return Promise.resolve(known);
    var hash = { fileHash: song.file_hash }, lyrics = Api.command("load_transcript", hash).then(linesOf, function () { return []; });
    return Api.command("get_audio_paths", hash).then(function (paths) {
      if (!paths.vocals) throw new Error("The notes of this song are not known");
      return decode(paths.vocals);
    }).then(function (voice) {
      return Promise.all([Pitch.notes(voice), lyrics]).then(function (both) { return Notes.clean(both[0], both[1], voice); });
    }).then(function (notes) {
      if (!notes.length) throw new Error("The notes of this song are not known");
      return Range.keepSong(song.file_hash, notes, song.key_offset);
    });
  }

  // From the pause screen: the song goes on where it was, in the new key.
  function changeKey(steps) {
    if (!music || finished) return;
    if (steps === song.key_offset) return resume();
    pause();
    endLoop();
    var mine = ++load, before = song.key_offset;
    music = vocals = null;
    changing(steps).then(function () {
      if (mine !== load) return;
      Singer.transpose(song.key_offset - before);
      loadSound();
    });
  }

  // The same from the pause screen: every time in the song moves along.
  function changeTempo(speed) {
    if (!music || finished) return;
    if (speed === tempo()) return resume();
    pause();
    endLoop();
    var mine = ++load, before = tempo();
    music = vocals = null;
    retiming(speed).then(function () {
      if (mine !== load) return;
      var longer = before / tempo();
      offset *= longer;
      heard = {};
      Singer.retime(longer);
      lines = [];
      shown = -1;
      loadLyrics();
      loadSound();
    });
  }

  function stop(silent) {
    load++;
    Backdrop.setSong(null);
    cancelAnimationFrame(frame);
    stopSources();
    song = music = vocals = null;
    heard = {};
    lines = []; turns = null; words = []; shown = -1; countdown = "";
    offset = 0; playing = finished = false;
    endLoop();
    Singer.reset();
    if (!silent) Singer.close();
    ["line", "next", "countdown", "status"].forEach(function (id) { $(id).textContent = ""; });
    if (!silent) publishStatus();
  }

  function pause() {
    if (!playing) return;
    offset = position();
    playing = false;
    stopSources();
    $("status").textContent = "";
    showControls();
    publishStatus();
  }

  function resume() {
    if (playing || !music || finished) return;
    audio().resume();
    if (loop && speed < 1 && !loop.slow) return slowDown();
    start(offset);
    showControls();
    publishStatus();
  }

  function seek(seconds) {
    if (!music || finished) return;
    if (loop) { pause(); endLoop(); offset = seconds; return resume(); }
    var at = Math.max(0, Math.min(seconds, duration() - 0.1));
    if (playing) start(at); else offset = at;
    published = 0;
    showControls();
  }

  // ---- Practising: a line or a verse again and again, slower when wanted. It does not count for the score.

  // A verse ends at a pause, or when it gets long.
  function verses() {
    var list = [];
    lines.forEach(function (line, i) {
      var verse = list[list.length - 1];
      if (verse && line.start - lines[i - 1].end <= 4 && line.end - lines[verse.first].start <= 30) verse.last = i;
      else list.push({ first: i, last: i });
    });
    return list;
  }

  function setLoop(index) {
    index = Math.max(0, Math.min(lines.length - 1, index));
    var part = whole ? verses().filter(function (verse) { return index <= verse.last; })[0] : { first: index, last: index };
    loop = { first: part.first, last: part.last, from: Math.max(0, lines[part.first].start - 1.2), to: Math.min(duration() - 0.05, lines[part.last].end + 0.5) };
    offset = loop.from;
    Singer.count(false);
    $("player").classList.add("practice");
  }

  function endLoop() {
    if (loop) $("status").textContent = "";
    loop = null;
    Singer.count(true);
    $("player").classList.remove("practice");
  }

  // Makes the slow sound of this part first, which takes a moment.
  function slowDown() {
    var mine = loop, now = load;
    var part = function (sound) { return sound ? Stretch.part(context, sound, mine.from, mine.to + 0.1, speed) : null; };
    $("status").textContent = "…";
    Promise.all([part(music), part(vocals)]).then(function (sounds) { return sounds; }, function () { speed = 1; return null; }).then(function (sounds) {
      if (mine !== loop || now !== load) return;
      $("status").textContent = "";
      mine.slow = sounds;
      if (!playing) resume();
    });
  }

  // The line that is sung now, or the last one when the next has not begun.
  function practise() {
    if (!music || finished || !lines.length) return;
    var now = position(), index = 0;
    while (index < lines.length - 1 && lines[index + 1].start <= now) index++;
    pause();
    setLoop(index);
    resume();
  }

  function moveLoop(steps) {
    pause();
    setLoop(steps < 0 ? loop.first - 1 : loop.last + 1);
    resume();
  }

  function changeLoop(change) {
    var was = playing, first = loop.first;
    pause();
    change();
    setLoop(first);
    if (was) resume();
  }

  function finish() {
    endLoop();
    offset = duration();
    playing = false;
    finished = true;
    stopSources();
    publishStatus();
    hooks.ended();
  }

  function setGuide(volume, remember) {
    guide = Math.max(0, Math.min(1, Math.round(volume * 20) / 20));
    if (guide) lastGuide = guide;
    if (guideGain) guideGain.gain.setTargetAtTime(guide, context.currentTime, 0.03);
    if (remember !== false) localStorage.setItem("guide", guide);
    showGuide();
    if (song) { showControls(); publishOptions(); }
  }

  return {
    hooks: hooks, late: function () { return late; }, setLate: setLate, play: play, stop: stop, pause: pause, resume: resume, seek: seek, changeKey: changeKey, changeTempo: changeTempo, setGuide: setGuide,
    publishStatus: publishStatus, publishOptions: publishOptions,
    toggle: function () { if (playing) pause(); else resume(); },
    skip: function (seconds) { seek(position() + seconds); },
    practise: practise, practising: function () { return !!loop; }, movePractice: moveLoop, canPractise: function () { return !!music && lines.length > 0; },
    endPractice: function () { if (loop) seek(loop.from); },
    speed: function () { return speed; },
    nextSpeed: function () { changeLoop(function () { speed = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]; }); },
    wholeVerse: function () { return whole; },
    toggleVerse: function () { changeLoop(function () { whole = !whole; }); },
    line: function (index) { return lines[index] ? lines[index].text : ""; },
    audio: audio,
    skipIntro: function () { if (lines.length) seek(lines[0].start - 3); },
    skipOutro: function () { if (song && music && !finished) finish(); },
    singers: mode, count: singers, notesOf: notesOf,
    toggleSingers: function () {
      localStorage.setItem("singers", { 1: "2", 2: "turns", turns: "3", 3: "4" }[mode()] || "1");
      if (song) { setTurns(); Singer.open(audio(), singers()); }
    },
    toggleGuide: function () { setGuide(guide ? 0 : lastGuide); },
    song: function () { return song; },
    active: function () { return !!song; },
    ready: function () { return !!music; },
    guide: function () { return guide; },
    playing: function () { return playing; },
    finished: function () { return finished; }
  };
})();
