// The moving background. "Lights" is CSS, videos come from js/film.js; the others are drawn at half size, following the music.
var Backdrop = (function () {
  var $ = function (id) { return document.getElementById(id); };
  var W = 960, H = 540;
  var STYLES = [
    { key: "lights", label: "Lights" }, { key: "equalizer", label: "Equalizer" }, { key: "waves", label: "Waves" },
    { key: "stars", label: "Stars" }, { key: "rings", label: "Rings" }, { key: "black", label: "Black" }
  ].concat(Film.SUBJECTS.map(function (subject) { return { key: "video-" + subject, label: "Video: " + subject, subject: subject }; }));
  var OWN = { key: "song-video", label: "Video of the song" };
  var ownPath = null, useOwn = false;    // of the song that plays now, when it is a video file
  var style = "lights", on = false;
  var colors = ["#8a6a1c", "#3a3260", "#5b4a86"];
  var analyser = null, bins = null, bass = 0, middle = 0, treble = 0, average = 0;
  var stars = [], rings = [], phase = 0, last = 0, beatAt = 0, bars = [];

  function styles() { return ownPath ? [OWN].concat(STYLES) : STYLES; }
  function current() { return useOwn ? OWN : STYLES.filter(function (s) { return s.key === style; })[0]; }

  function show() {
    var now = current(), film = on && (useOwn || now.subject);
    if (film) Film.play(now.subject, ownPath); else Film.stop();
    var seen = film && Film.shown(), lights = !seen && (film || now.key === "lights" || (!on && now.key !== "black"));
    $("film").classList.toggle("on", !!seen);
    $("veil").hidden = !seen;
    $("glow").hidden = !lights;
    $("visual").hidden = lights || seen || now.key === "black";
    $("visual").style.opacity = style === "stars" || style === "rings" ? 0.95 : 0.5;
  }

  function setColors(list) {
    colors = list;
    Array.prototype.forEach.call($("glow").children, function (light, i) {
      var paint = light.getContext("2d"), glow = paint.createRadialGradient(64, 64, 0, 64, 64, 64);
      glow.addColorStop(0, list[i % list.length]);
      glow.addColorStop(1, "transparent");
      paint.globalCompositeOperation = "copy";
      paint.fillStyle = glow;
      paint.fillRect(0, 0, 128, 128);
    });
  }

  function select(key) {
    useOwn = key === OWN.key && !!ownPath;
    if (useOwn) return show();
    if (!STYLES.some(function (s) { return s.key === key; })) return;
    style = key;
    localStorage.setItem("background", key);
    show();
  }

  function connect(source) {
    analyser = source.context.createAnalyser();
    analyser.fftSize = 1024;
    analyser.smoothingTimeConstant = 0.75;
    bins = new Uint8Array(analyser.frequencyBinCount);
    source.connect(analyser);
  }

  function level(from, to) {
    var sum = 0;
    for (var i = from; i < to; i++) sum += bins[i];
    return sum / (to - from) / 255;
  }

  var draws = {
    equalizer: function (paint, step) {
      var count = 40, width = W / count;
      for (var i = 0; i < count; i++) {
        // Low notes left, high notes right, with more room for the low ones.
        var from = 1 + Math.floor(i + 260 * Math.pow(i / count, 3)), to = 2 + Math.floor(i + 260 * Math.pow((i + 1) / count, 3));
        var target = Math.pow(level(from, to), 1.6);
        bars[i] = Math.max(target, (bars[i] || 0) - step * 0.9);
        var height = bars[i] * H * 0.42;
        paint.fillStyle = colors[Math.floor(i / count * colors.length)];
        paint.fillRect(i * width + 3, H - height, width - 6, height);
      }
    },
    waves: function (paint) {
      [bass, middle, treble].forEach(function (loud, i) {
        paint.fillStyle = colors[i % colors.length];
        paint.globalAlpha = 0.4;
        paint.beginPath();
        paint.moveTo(0, H);
        for (var x = 0; x <= W; x += 16) {
          var swing = Math.sin(x / (150 - i * 30) + phase * (0.9 + i * 0.35)) + 0.5 * Math.sin(x / (63 + i * 9) - phase * 1.3);
          paint.lineTo(x, H * (0.62 + i * 0.1 + 0.05 * Math.sin(phase * 0.13 + i)) - swing * (12 + loud * 85));
        }
        paint.lineTo(W, H);
        paint.fill();
      });
      paint.globalAlpha = 1;
    },
    stars: function (paint, step) {
      while (stars.length < 140) stars.push({ x: Math.random() * 2 - 1, y: Math.random() * 2 - 1, z: Math.random() + 0.05, c: stars.length });
      stars.forEach(function (star) {
        star.z -= step * (0.05 + average * 0.35 + bass * 0.25);
        if (star.z <= 0.05) { star.x = Math.random() * 2 - 1; star.y = Math.random() * 2 - 1; star.z = 1; }
        var x = W / 2 + star.x / star.z * W / 3, y = H / 2 + star.y / star.z * H / 3;
        if (x < 0 || x > W || y < 0 || y > H) return;
        paint.globalAlpha = Math.min(1, (1 - star.z) * 1.3);
        paint.fillStyle = star.c % 3 ? "#fff" : colors[star.c % colors.length];
        paint.beginPath();
        paint.arc(x, y, 0.8 + (1 - star.z) * 2.2, 0, 7);
        paint.fill();
      });
      paint.globalAlpha = 1;
    },
    rings: function (paint, step, now) {
      if (bass > average * 1.15 && bass > 0.3 && now - beatAt > 330) {
        beatAt = now;
        rings.push({ x: W * (0.15 + 0.7 * Math.random()), y: H * (0.2 + 0.6 * Math.random()), size: 10, life: 1, color: colors[rings.length % colors.length], width: 4 + bass * 14 });
      }
      rings.forEach(function (ring) {
        ring.size += step * 150;
        ring.life -= step * 0.4;
        if (ring.life <= 0) return;
        paint.globalAlpha = ring.life * 0.7;
        paint.strokeStyle = ring.color;
        paint.lineWidth = ring.width * ring.life + 1;
        paint.beginPath();
        paint.arc(ring.x, ring.y, ring.size, 0, 7);
        paint.stroke();
      });
      rings = rings.filter(function (ring) { return ring.life > 0; });
      paint.globalAlpha = 1;
    }
  };

  // Called for every frame of a song.
  function draw() {
    if (!analyser || useOwn || !draws[style]) return;
    var now = performance.now(), step = Math.min(0.1, (now - last) / 1000);
    last = now;
    phase += step;
    analyser.getByteFrequencyData(bins);
    bass = level(1, 6);
    middle = level(6, 60);
    treble = level(60, 240);
    average += (bass - average) * Math.min(1, step * 1.5);
    var paint = $("visual").getContext("2d");
    paint.clearRect(0, 0, W, H);
    draws[style](paint, step, now);
  }

  Film.listen(show, function (own) {
    if (own) setSong(null);
    Player.hooks.failed(own ? "This TV cannot show the video of this song" : "No video to show for this background");
  });

  // The video of the song that starts, or nothing. It goes first, until another background is chosen.
  function setSong(path) {
    if (path === ownPath) return;
    ownPath = path;
    useOwn = !!path;
    show();
  }

  setColors(colors);
  select(localStorage.getItem("background") || style);

  return {
    styles: function () { return styles().map(function (s) { return { key: s.key, label: s.label }; }); },
    select: select, setColors: setColors, setSong: setSong, connect: connect, draw: draw,
    current: function () { return current().key; },
    label: function () { return current().label; },
    next: function () {
      var all = styles(), i = all.indexOf(current());
      select(all[(i + 1) % all.length].key);
    },
    // The songs screen has no music to follow, so it always gets the lights.
    playing: function (value) { on = value; show(); }
  };
})();
