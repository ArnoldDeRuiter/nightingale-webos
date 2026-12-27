// Measures how late a microphone is: the TV plays a short tune, and the microphone next to the speaker hears it. That
// covers everything between a note in the app and the same note heard: the speakers, the microphone and the Wi-Fi.
var Delay = (function () {
  var NOTES = [64, 71, 67, 74, 64, 69, 76, 67, 72, 64, 71, 69, 74], SECONDS = [0.45, 0.35, 0.6, 0.4, 0.5, 0.35, 0.55, 0.4, 0.65, 0.35, 0.5, 0.4, 0.6];
  var LONGEST = 0.8, STEP = 0.005, SURE = 0.55, LEAD = 0.3;
  var timer = null, playing = null;

  var tune = NOTES.map(function (note, i) {
    var start = SECONDS.slice(0, i).reduce(function (sum, s) { return sum + s; }, 0);
    return { note: note, start: start, end: start + SECONDS[i] };
  }), LENGTH = tune[tune.length - 1].end;

  function noteAt(time) { return tune.filter(function (n) { return time >= n.start && time < n.end; })[0]; }

  // heard: [{ at: seconds since the tune began, note }]. The delay in seconds, or null when the tune was not heard.
  function find(heard) {
    var best = 0, at = [];
    for (var step = 0; step * STEP <= LONGEST; step++) {
      var right = 0, all = 0;
      heard.forEach(function (sample) {
        var target = noteAt(sample.at - step * STEP);
        if (!target) return;
        all++;
        var off = sample.note - target.note;
        if (sample.note && Math.abs(off - 12 * Math.round(off / 12)) < 0.8) right++;
      });
      var part = all ? right / all : 0;
      if (part > best + 1e-9) { best = part; at = []; }
      if (part >= best - 1e-9) at.push(step * STEP);
    }
    return best < SURE ? null : Math.round(1000 * at[at.length >> 1]) / 1000;
  }

  function stop() {
    clearInterval(timer);
    if (playing) { try { playing.stop(); } catch (e) {} playing.disconnect(); playing = null; }
  }

  // microphones: [{ note: function }]. done gets a delay or null for each of them.
  function measure(context, microphones, done) {
    stop();
    var began = context.currentTime + LEAD, heard = microphones.map(function () { return []; });
    var sound = playing = context.createOscillator(), volume = context.createGain();
    sound.type = "triangle";
    tune.forEach(function (n) { sound.frequency.setValueAtTime(440 * Math.pow(2, (n.note - 69) / 12), began + n.start); });
    volume.gain.value = 0.5;
    sound.connect(volume);
    volume.connect(context.destination);
    sound.start(began);
    sound.stop(began + LENGTH);
    timer = setInterval(function () {
      var at = context.currentTime - began;
      microphones.forEach(function (microphone, i) { heard[i].push({ at: at, note: microphone.note() }); });
      if (at < LENGTH + LONGEST) return;
      stop();
      done(heard.map(find));
    }, 16);
  }

  return { find: find, measure: measure, stop: stop, tune: tune };
})();
