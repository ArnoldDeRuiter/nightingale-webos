// Which note is being sung. Used for the original singer (the whole song at once) and for the microphone (live).
var Pitch = (function () {
  // Normalised autocorrelation: how well the sound matches itself one period later. Runs in a worker too, so it
  // may not use anything from outside.
  function detect(samples, from, size, rate) {
    var half = size >> 1, low = Math.floor(rate / 1000), high = Math.min(half, Math.ceil(rate / 70));
    var energy = 0, i, lag;
    for (i = 0; i < size; i++) energy += samples[from + i] * samples[from + i];
    if (energy / size < 0.00002) return 0;
    var scores = new Float32Array(high + 1), best = 0;
    for (lag = low; lag <= high; lag++) {
      var same = 0, power = 0;
      for (i = 0; i < half; i++) {
        var a = samples[from + i], b = samples[from + i + lag];
        same += a * b;
        power += a * a + b * b;
      }
      scores[lag] = power ? 2 * same / power : 0;
      if (scores[lag] > best) best = scores[lag];
    }
    if (best < 0.6) return 0;
    // The first high peak: later ones are the same note an octave or more too low.
    for (lag = low + 1; lag < high; lag++) {
      if (scores[lag] >= best * 0.9 && scores[lag] >= scores[lag - 1] && scores[lag] >= scores[lag + 1]) {
        var bend = scores[lag - 1] - 2 * scores[lag] + scores[lag + 1];
        var exact = lag + (bend ? (scores[lag - 1] - scores[lag + 1]) / (2 * bend) : 0);
        return 69 + 12 * Math.log(rate / exact / 440) / Math.LN2;
      }
    }
    return 0;
  }

  // Steps of STEP seconds become notes: { start, end, note }.
  function findNotes(samples, rate, STEP) {
    var size = 1024, count = Math.floor((samples.length - size) / rate / STEP), raw = [], notes = [], i;
    for (i = 0; i < count; i++) raw.push(detect(samples, Math.floor(i * STEP * rate), size, rate));
    // The middle of five steps removes single mistakes.
    var smooth = raw.map(function (value, i) {
      var near = raw.slice(Math.max(0, i - 2), i + 3).filter(function (v) { return v > 0; }).sort(function (a, b) { return a - b; });
      return near.length >= 3 ? near[near.length >> 1] : 0;
    });
    var note = null;
    smooth.forEach(function (value, i) {
      var at = i * STEP + size / rate / 2;
      if (value && note && Math.abs(value - note.sum / note.steps) < 0.8) {
        note.sum += value;
        note.steps++;
        note.end = at + STEP / 2;
      } else {
        if (note && note.steps >= 3) notes.push(note);
        note = value ? { start: at - STEP / 2, end: at + STEP / 2, sum: value, steps: 1 } : null;
      }
    });
    if (note && note.steps >= 3) notes.push(note);
    return notes.map(function (n) { return { start: n.start, end: n.end, note: n.sum / n.steps }; });
  }

  function notes(buffer) {
    var rate = 12000;
    var offline = new OfflineAudioContext(1, Math.ceil(buffer.duration * rate), rate);
    var source = offline.createBufferSource();
    source.buffer = buffer;
    source.connect(offline.destination);
    source.start();
    return offline.startRendering().then(function (small) {
      var samples = small.getChannelData(0);
      var code = detect + ";" + findNotes + ";onmessage=function(e){postMessage(findNotes(e.data.samples,e.data.rate,0.04));}";
      var url = URL.createObjectURL(new Blob([code], { type: "text/javascript" }));
      return new Promise(function (resolve, reject) {
        var worker = new Worker(url);
        var done = function () { worker.terminate(); URL.revokeObjectURL(url); };
        worker.onmessage = function (event) { done(); resolve(event.data); };
        worker.onerror = function (error) { done(); reject(error); };
        worker.postMessage({ samples: samples, rate: rate }, [samples.buffer]);
      });
    });
  }

  return { detect: detect, notes: notes };
})();
