// The note lane: the original singer's notes, your own voice on top of them, and the score.
var Singer = (function () {
  var $ = function (id) { return document.getElementById(id); };
  var BEFORE = 1.6, AFTER = 4.4;         // seconds on the lane before and after now
  var LATENCY = 0.1;                     // a microphone hears you a little later
  var WIDTH = 1740, HEIGHT = 250, MARGIN = 26;
  var notes = [], middle = 60, span = 14, first = 0;
  var stream = null, analyser = null, input = null, samples = null, small = null;
  var trail = [], hits = 0, total = 0, last = 0, context = null, opening = false;

  function reset() {
    notes = []; trail = []; hits = total = last = first = 0;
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
  }

  // Puts a note in the octave nearest to another one: men and women sing the same song an octave apart.
  function near(note, target) { return note - 12 * Math.round((note - target) / 12); }

  function y(note) {
    var part = (note - middle) / span + 0.5;
    return HEIGHT - MARGIN - Math.max(0, Math.min(1, part)) * (HEIGHT - 2 * MARGIN);
  }

  // ---- Microphone

  function showMicrophone(text) { $("microphone").textContent = text.slice(0, 24); }

  function closeMicrophone() {
    if (input) input.disconnect();
    if (stream) stream.getTracks().forEach(function (track) { track.onended = null; track.stop(); });
    stream = input = analyser = null;
  }

  function openMicrophone(audio) {
    context = audio;
    var devices = navigator.mediaDevices;
    if (stream || opening) return;
    if (!devices || !devices.getUserMedia) return showMicrophone("not possible here");
    opening = true;
    showMicrophone("…");
    // Clean-up made for phone calls damages singing.
    devices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }).then(function (opened) {
      opening = false;
      stream = opened;
      var track = stream.getAudioTracks()[0];
      track.onended = function () { closeMicrophone(); showMicrophone("disconnected"); };
      input = context.createMediaStreamSource(stream);
      analyser = context.createAnalyser();
      analyser.fftSize = 4096;
      samples = new Float32Array(4096);
      small = new Float32Array(1024);
      input.connect(analyser);           // never to the speakers: that would howl
      showMicrophone(track.label || "on");
    }).catch(function (error) {
      opening = false;
      showMicrophone(error.name === "NotFoundError" ? "none found" : "refused");
    });
  }

  function listen() {
    analyser.getFloatTimeDomainData(samples);
    for (var i = 0; i < 1024; i++) small[i] = (samples[4 * i] + samples[4 * i + 1] + samples[4 * i + 2] + samples[4 * i + 3]) / 4;
    return Pitch.detect(small, 0, 1024, context.sampleRate / 4);
  }

  function noteAt(time) {
    for (var i = first; i < notes.length && notes[i].start <= time; i++) if (notes[i].end >= time) return notes[i];
    return null;
  }

  // Compares a few moments a second, about as often as the notes were measured.
  function judge(now) {
    if (!analyser || Math.abs(now - last) < 0.04) return;
    var passed = Math.min(0.1, Math.max(0, now - last)), at = now - LATENCY;
    last = now;
    var sung = listen(), target = noteAt(at), good = 0;
    if (target) {
      if (sung) {
        sung = near(sung, target.note);
        var off = Math.abs(sung - target.note);
        good = off <= 1 ? 1 : off <= 2 ? 0.5 : 0;
      }
      total += passed;
      hits += passed * good;
      $("score").textContent = Math.round(100 * hits / total);
    } else if (sung) sung = near(sung, trail.length && trail[trail.length - 1].note || middle);
    trail.push({ at: at, note: sung, good: good });
    while (trail.length && trail[0].at < at - BEFORE) trail.shift();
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

  function draw(now, playing) {
    if (playing) judge(now);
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
      paint.fillStyle = active ? "#fff" : note.end < now ? "rgba(255, 255, 255, .28)" : "rgba(255, 255, 255, .62)";
      bar(paint, x0 + (note.start - now) * scale, x0 + (note.end - now) * scale - 3, y(note.note) - 10, 20);
    }
    trail.forEach(function (point) {
      if (!point.note) return;
      paint.fillStyle = point.good ? "#ffd166" : "#ff7a6b";
      paint.beginPath();
      paint.arc(x0 + (point.at - now) * scale, y(point.note), 7, 0, 7);
      paint.fill();
    });
    var lastPoint = trail[trail.length - 1];
    if (lastPoint && lastPoint.note) {
      paint.beginPath();
      paint.arc(x0, y(lastPoint.note), 15, 0, 7);
      paint.fill();
    }
  }

  if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) {
    navigator.mediaDevices.addEventListener("devicechange", function () { if (context && Player.active()) openMicrophone(context); });
  }

  return {
    reset: reset, setNotes: setNotes, draw: draw, open: openMicrophone, close: closeMicrophone,
    // Null without a microphone, or when nobody sang.
    score: function () { return hits > 0 && total > 5 ? Math.round(100 * hits / total) : null; }
  };
})();
