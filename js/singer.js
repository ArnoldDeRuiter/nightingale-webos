// The note lane: the original singer's notes, your own voice on top of them, and the score.
var Singer = (function () {
  var $ = function (id) { return document.getElementById(id); };
  var BEFORE = 1.6, AFTER = 4.4;         // seconds on the lane before and after now
  var LATENCY = 0.1;                     // a microphone hears you a little later
  var PHONE_LATENCY = 0.15;              // and a phone still has to send it. Both only until js/delay.js measured them.
  var REMOTE_LATENCY = 0.25;             // the TV's remote control, over Bluetooth
  var delays = {};                       // "tv", "remote", "phone:Anna", and "phone": the last phone that was measured
  try { delays = JSON.parse(localStorage.getItem("delays")) || {}; } catch (e) {}
  var WIDTH = 1740, HEIGHT = 250, MARGIN = 26;
  var notes = [], middle = 60, span = 14, first = 0;
  var COLORS = [["#ffd166", "#ff7a6b"], ["#6fd3ff", "rgba(111, 211, 255, .45)"],   // on the note, and off it
    ["#8fe388", "rgba(143, 227, 136, .45)"], ["#ff9be0", "rgba(255, 155, 224, .45)"]];
  var NAMES = ["Yellow", "Blue", "Green", "Pink"];
  var streams = [], inputs = [], small = new Float32Array(1024);
  var wanted = 1, attempt = 0, opening = false, context = null;
  var singers = [], passed = [], last = 0, counting = true;
  var lines = [], places = null, owners = null;   // when two singers take turns: who has which line, and which note

  function reset() {
    notes = []; passed = []; last = first = 0; counting = true;
    lines = []; places = owners = null;
    singers = COLORS.map(function () { return { trail: [], earned: [], heard: {} }; });
    $("score").textContent = "";
    $("lane").getContext("2d").clearRect(0, 0, WIDTH, HEIGHT);
  }

  function setNotes(list) {
    notes = list;
    if (!list.length) return;
    var sorted = list.map(function (n) { return n.note; }).sort(function (a, b) { return a - b; });
    var low = sorted[Math.floor(sorted.length * 0.04)], high = sorted[Math.floor(sorted.length * 0.96)];
    middle = (low + high) / 2;
    span = Math.max(12, high - low + 3);
    owners = places && Turns.owners(notes, lines, places);
  }

  // list: a place for every line, or nothing when everybody sings everything.
  function setTurns(all, list) {
    lines = all;
    places = list;
    owners = places && Turns.owners(notes, lines, places);
  }

  function sings(place, index) { return !owners || owners[index] === place || owners[index] === Turns.BOTH; }

  function own(place, list) { return list.filter(function (value, index) { return sings(place, index); }); }

  function transpose(steps) {
    setNotes(notes.map(function (n) { return { start: n.start, end: n.end, note: n.note + steps }; }));
  }

  // The song became this much longer: what was sung so far still counts.
  function retime(longer) {
    var times = function (list) { return list.map(function (seconds) { return seconds * longer; }); };
    setNotes(notes.map(function (n) { return { start: n.start * longer, end: n.end * longer, note: n.note }; }));
    passed = times(passed);
    last *= longer;
    first = 0;
    singers.forEach(function (singer) { singer.earned = times(singer.earned); singer.trail = []; });
  }

  // Puts a note in the octave nearest to another one: men and women sing the same song an octave apart.
  function near(note, target) { return note - 12 * Math.round((note - target) / 12); }

  function y(note) {
    var part = (note - middle) / span + 0.5;
    return HEIGHT - MARGIN - Math.max(0, Math.min(1, part)) * (HEIGHT - 2 * MARGIN);
  }

  // ---- Microphone

  var microphone = "";

  function showMicrophone(text) {
    if (text !== undefined) microphone = text;
    $("microphone").textContent = Phones.names().concat(Remote.enabled() ? [remoteText()] : []).join(", ") || microphone.slice(0, 24);
  }

  function remoteText() { return { failed: "remote does not work", asleep: "remote asleep" }[Remote.state()] || "remote"; }

  // Who sings in every place: phones first, then the remote control, then the TV's own microphones, until there are enough.
  function voices() {
    var own = inputs.map(function (input) {
      return { latency: delays.tv || LATENCY, key: "tv", label: "Microphone", note: function () { return listen(input); } };
    });
    if (Remote.enabled() && Remote.state() !== "failed") own.unshift({ latency: delays.remote || REMOTE_LATENCY, key: "remote", label: "Remote", note: Remote.note });
    own.length = Math.min(own.length, Math.max(0, wanted - Phones.names().length));
    return COLORS.map(function (color, place) {
      var name = Phones.name(place), key = "phone:" + name;
      if (name) return { latency: delays[key] || delays.phone || PHONE_LATENCY, key: key, name: name, label: name, note: function () { return Phones.note(place); } };
      return own.shift() || null;
    });
  }

  function closeMicrophone() {
    attempt++;
    opening = false;
    inputs.forEach(function (input) { input.source.disconnect(); });
    streams.forEach(function (stream) { stream.getTracks().forEach(function (track) { track.onended = null; track.stop(); }); });
    streams = []; inputs = [];
  }

  // Clean-up made for phone calls damages singing.
  function capture(more) {
    var audio = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };
    for (var key in more) audio[key] = more[key];
    return navigator.mediaDevices.getUserMedia({ audio: audio });
  }

  function release(list) { list.forEach(function (stream) { stream.getTracks().forEach(function (track) { track.stop(); }); }); }

  // A microphone each, or one box with a microphone on every channel.
  // Devices only show their names and ids after the first one was opened.
  function captureMore(one) {
    return navigator.mediaDevices.enumerateDevices().then(function (devices) {
      var ids = devices.filter(function (device) {
        return device.kind === "audioinput" && device.deviceId && device.deviceId !== "default" && device.deviceId !== "communications";
      }).map(function (device) { return device.deviceId; });
      release([one]);
      if (ids.length < 2) return capture({ channelCount: wanted }).then(function (stream) { return [stream]; });
      return ids.slice(0, wanted).reduce(function (before, id) {
        return before.then(function (list) {
          return capture({ deviceId: { exact: id } }).then(function (stream) { return list.concat(stream); }, function (error) { release(list); throw error; });
        });
      }, Promise.resolve([]));
    });
  }

  function listenTo(source, channel) {
    var analyser = context.createAnalyser();
    analyser.fftSize = 4096;
    source.connect(analyser, channel || 0);   // never to the speakers: that would howl
    inputs.push({ source: source, analyser: analyser, samples: new Float32Array(4096) });
  }

  function openMicrophone(audio, count) {
    context = audio;
    if (count && count !== wanted) { closeMicrophone(); wanted = count; }
    if (opening || inputs.length === wanted) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return showMicrophone("not possible here");
    closeMicrophone();
    var mine = attempt;
    opening = true;
    showMicrophone("…");
    capture().then(function (one) {
      return wanted === 1 ? [one] : captureMore(one);
    }).then(function (opened) {
      if (mine !== attempt) return release(opened);
      opening = false;
      streams = opened;
      var track = streams[0].getAudioTracks()[0], sources = streams.map(function (stream) { return context.createMediaStreamSource(stream); });
      streams.forEach(function (stream) {
        stream.getAudioTracks()[0].onended = function () { closeMicrophone(); showMicrophone("disconnected"); };
      });
      var channels = streams.length > 1 ? 1 : Math.min(wanted, track.getSettings().channelCount || 1);
      if (channels > 1) {
        var splitter = context.createChannelSplitter(channels);
        sources[0].connect(splitter);
        for (var i = 0; i < channels; i++) listenTo(splitter, i);
      } else sources.forEach(function (source) { listenTo(source); });
      showMicrophone(wanted === 1 ? track.label || "on" : (inputs.length < wanted ? "only " : "") + ["one", "two", "three", "four"][inputs.length - 1] + (inputs.length < wanted ? " found" : ""));
    }).catch(function (error) {
      if (mine !== attempt) return;
      opening = false;
      showMicrophone(error.name === "NotFoundError" ? "none found" : "refused");
    });
  }

  function listen(input) {
    var samples = input.samples;
    input.analyser.getFloatTimeDomainData(samples);
    for (var i = 0; i < 1024; i++) small[i] = (samples[4 * i] + samples[4 * i + 1] + samples[4 * i + 2] + samples[4 * i + 3]) / 4;
    return Pitch.detect(small, 0, 1024, context.sampleRate / 4);
  }

  function noteAt(time) {
    for (var i = first; i < notes.length && notes[i].start <= time; i++) if (notes[i].end >= time) return i;
    return -1;
  }

  function sum(list) { return list.reduce(function (total, value) { return total + (value || 0); }, 0); }

  // Compares a few moments a second, about as often as the notes were measured.
  function judge(now, speed) {
    if (Math.abs(now - last) < 0.04) return;
    var sing = voices();
    if (!sing.some(Boolean)) return;
    var step = Math.min(0.1, Math.max(0, now - last)), at = now - LATENCY * speed;
    // Sung again after going back: only the last time counts.
    if (counting && now < last) [passed].concat(singers.map(function (singer) { return singer.earned; })).forEach(function (list) {
      while (list.length && notes[list.length - 1].end > at) list.pop();
    });
    last = now;
    var current = noteAt(at);
    if (counting && current >= 0) passed[current] = (passed[current] || 0) + step;
    sing.forEach(function (voice, i) {
      if (!voice) return;
      var at = now - voice.latency * speed, index = noteAt(at), target = notes[index];
      var singer = singers[i], trail = singer.trail, sung = voice.note(), good = 0;
      if (voice.name) singer.name = voice.name;
      if (target && !sings(i, index)) sung = 0;
      if (target && sung) {
        // Where this voice would sing the note, for the key that suits it.
        var reach = Math.round(near(target.note, sung));
        sung = near(sung, target.note);
        var off = Math.abs(sung - target.note);
        good = off <= 1 ? 1 : off <= 2 ? 0.5 : 0;
        if (counting) {
          var heard = singer.heard[reach] = singer.heard[reach] || [0, 0];
          singer.earned[index] = (singer.earned[index] || 0) + step * good;
          heard[0] += step;
          if (good) heard[1] += step;
        }
      } else if (sung) sung = near(sung, trail.length && trail[trail.length - 1].note || middle);
      trail.push({ at: at, note: sung, good: good });
      while (trail.length && (trail[0].at < at - BEFORE || trail[0].at > at)) trail.shift();
    });
    if (counting && current >= 0) showScore(sing);
  }

  function showScore(sing) {
    if (!sum(passed)) return;
    $("score").textContent = "";
    $("player").classList.toggle("many", sing.filter(Boolean).length > 2);
    sing.forEach(function (voice, i) {
      if (!voice) return;
      var element = document.createElement("span"), time = sum(own(i, passed));
      element.style.color = COLORS[i][0];
      element.textContent = time ? Math.min(100, Math.round(100 * sum(singers[i].earned) / time)) : "–";
      $("score").appendChild(element);
    });
  }

  // ---- Drawing

  function bar(paint, left, right, top, height) {
    var r = height / 2;
    right = Math.max(right, left + height);
    paint.beginPath();
    paint.arc(left + r, top + r, r, Math.PI / 2, Math.PI * 1.5);
    paint.arc(right - r, top + r, r, Math.PI * 1.5, Math.PI / 2);
    paint.fill();
  }

  // speed: how fast the song goes, below 1 when practising slowly.
  // clock: the time of the sound card, a little ahead of now, which is what is heard. The microphones count from the clock.
  function draw(now, playing, speed, clock) {
    if (playing) judge(clock === undefined ? now : clock, speed || 1);
    var paint = $("lane").getContext("2d"), scale = WIDTH / (BEFORE + AFTER), x0 = BEFORE * scale;
    paint.clearRect(0, 0, WIDTH, HEIGHT);
    if (!notes.length) return;
    // The line at "now" is the only thing here that stays put, so it is faint.
    paint.fillStyle = "rgba(255, 255, 255, .16)";
    paint.fillRect(x0 - 1, 0, 3, HEIGHT);
    while (first && notes[first - 1].end > now - BEFORE - 1) first--;
    while (first < notes.length && notes[first].end < now - BEFORE - 1) first++;
    for (var i = first; i < notes.length && notes[i].start < now + AFTER; i++) {
      var note = notes[i], active = now >= note.start && now <= note.end;
      paint.fillStyle = owners && owners[i] !== Turns.BOTH ? COLORS[owners[i]][0] : "#fff";
      paint.globalAlpha = active ? 1 : note.end < now ? 0.28 : 0.62;
      bar(paint, x0 + (note.start - now) * scale, x0 + (note.end - now) * scale - 3, y(note.note) - 10, 20);
    }
    paint.globalAlpha = 1;
    // Who sings the same note as the others stays visible: with three or four, each gets a slightly different height.
    var many = singers.filter(function (singer) { return singer.trail.length; }).length > 2;
    singers.forEach(function (singer, i) {
      var shift = many ? (i - 1.5) * 9 : 0;
      singer.trail.forEach(function (point) {
        if (!point.note) return;
        paint.fillStyle = COLORS[i][point.good ? 0 : 1];
        paint.beginPath();
        paint.arc(x0 + (point.at - now) * scale, y(point.note) + shift, 7, 0, 7);
        paint.fill();
      });
      var lastPoint = singer.trail[singer.trail.length - 1];
      if (lastPoint && lastPoint.note) {
        paint.beginPath();
        paint.arc(x0, y(lastPoint.note) + shift, 15, 0, 7);
        paint.fill();
      }
    });
  }

  if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) {
    navigator.mediaDevices.addEventListener("devicechange", function () { if (context && Player.active()) openMicrophone(context); });
  }

  // How every line went for the singer in this place: 0 to 1, or null when it was skipped or for the other one.
  function lineScores(place) {
    var line = Turns.owners(notes, lines, lines.map(function (l, i) { return i; }));
    var all = lines.map(function () { return { whole: 0, passed: 0, earned: 0 }; });
    if (!lines.length) return [];
    notes.forEach(function (note, i) {
      if (!sings(place, i)) return;
      all[line[i]].whole += note.end - note.start;
      all[line[i]].passed += passed[i] || 0;
      all[line[i]].earned += singers[place].earned[i] || 0;
    });
    return all.map(function (l) { return l.whole > 0.3 && l.passed > l.whole / 2 ? Math.min(1, l.earned / l.passed) : null; });
  }

  Phones.onChange(function () { showMicrophone(); });
  Remote.onChange(function () { showMicrophone(); });
  reset();

  return {
    reset: reset, setNotes: setNotes, setTurns: setTurns, transpose: transpose, retime: retime, hasNotes: function () { return notes.length > 0; }, draw: draw,
    // Off while practising: only the song itself counts.
    count: function (on) { counting = on; },
    // For the delay test: [{ key, label, note }], of the microphones that are there now.
    microphones: function () { return voices().filter(Boolean); },
    setDelay: function (key, seconds) {
      delays[key] = seconds;
      if (key.indexOf("phone:") === 0) delays.phone = seconds;
      localStorage.setItem("delays", JSON.stringify(delays));
    },
    open: openMicrophone, close: closeMicrophone,
    // Out of 1000 for the whole song, as Nightingale keeps them. Nobody is in it who did not sing.
    scores: function () {
      return singers.map(function (singer, i) {
        var whole = own(i, notes).reduce(function (total, note) { return total + note.end - note.start; }, 0);
        return { color: NAMES[i], tone: COLORS[i][0], name: singer.name, heard: singer.heard, lines: lineScores(i), score: Math.min(1000, Math.round(1000 * sum(singer.earned) / Math.max(1, whole))) };
      }).filter(function (result) { return result.score >= 10 && sum(passed) > 5; });
    }
  };
})();
