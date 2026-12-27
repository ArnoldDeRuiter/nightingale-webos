// Video behind the lyrics: short clips by subject, which the server fetches from Pixabay, or the picture of a song that
// is a video file. One element only: TVs have few video decoders. It is always silent, the sound comes from js/player.js.
var Film = (function () {
  var video = document.getElementById("film");
  var WAIT_MS = 1200;                    // who is only looking through the backgrounds should not make the server fetch them all
  var FAR = 0.3, NEAR = 0.06, REST_MS = 3000, SETTLE_MS = 1000;   // keeping a song's video in step, in seconds and ms
  var SUBJECTS = ["nature", "underwater", "space", "city", "countryside"];
  var kind = "", own = false, list = [], shown = false, timer = null, turn = 0;
  var lead = 0, sought = 0, measuring = false, before = 0;
  var changed = function () {}, failed = function () {};

  function set(value) { if (value !== shown) { shown = value; changed(); } }

  function open(path) {
    set(false);
    video.loop = !own && list.length < 2;
    video.src = Api.file(path);
    video.load();
  }

  function stop() {
    if (!kind) return;
    turn++;
    kind = "";
    list = [];
    clearTimeout(timer);
    video.pause();
    video.removeAttribute("src");
    video.load();                        // gives the decoder back
    shown = false;                       // without changed(): only js/backdrop.js stops it, and looks afterwards
  }

  // subject: one of SUBJECTS, or nothing with the path of a song's own video.
  function play(subject, path) {
    var next = subject || path;
    if (next === kind) return;
    stop();
    kind = next;
    own = !subject;
    lead = sought = before = 0;
    measuring = false;
    if (own) return open(path);
    var mine = turn;
    timer = setTimeout(function () {
      Api.command("fetch_pixabay_videos", { flavor: subject }).then(function (paths) {
        if (mine !== turn) return;
        list = paths.concat(list.filter(function (path) { return paths.indexOf(path) < 0; }));
        if (list.length) open(list[0]);
      }).catch(function () { if (mine === turn) failed(false); });
    }, WAIT_MS);
  }

  // A new clip arrived at the server, which may have thrown an old one away for it.
  Api.on("pixabay-video-downloaded", function (clip) {
    if (own || clip.flavor !== kind) return;
    var first = !list.length;
    list = list.filter(function (path) { return path !== clip.evicted_path && path !== clip.path; }).concat(clip.path);
    video.loop = list.length < 2;
    if (first) open(list[0]);
  });

  video.addEventListener("loadeddata", function () { if (kind) set(true); });
  video.addEventListener("ended", function () {
    if (!kind || own || !list.length) return;
    list.push(list.shift());
    open(list[0]);
  });
  // Not every TV plays every clip.
  video.addEventListener("error", function () {
    if (!kind || !video.getAttribute("src")) return;
    list.shift();
    if (!own && list.length) return open(list[0]);
    set(false);
    failed(own);
  });

  function run(on) {
    if (on && video.paused) { var started = video.play(); if (started) started.catch(function () {}); }
    if (!on && !video.paused) video.pause();
  }

  // Called for every frame of a song. now: the place in the original song, rate: how fast that goes.
  function tick(now, playing, rate) {
    if (!shown) return;
    if (!own) return run(!document.body.classList.contains("idle"));
    var jumped = Math.abs(now - before) > 1, time = Date.now();
    before = now;
    if (now >= video.duration - 0.1) return run(false);
    run(playing);
    if (video.seeking) return;
    var off = video.currentTime - now;
    // A TV needs a moment to jump, so the next jump aims that much further.
    if (measuring && time - sought > SETTLE_MS) {
      measuring = false;
      if (playing) lead = Math.max(0, Math.min(2, lead - off));
    }
    if (Math.abs(off) > FAR && (jumped || time - sought > REST_MS)) {
      sought = time;
      measuring = playing;
      video.currentTime = now + (playing ? lead : 0);
      return;
    }
    var speed = rate * (off > NEAR ? 0.95 : off < -NEAR ? 1.05 : 1);
    if (Math.abs(video.playbackRate - speed) > 0.001) video.playbackRate = speed;
  }

  return {
    SUBJECTS: SUBJECTS, play: play, stop: stop, tick: tick,
    shown: function () { return shown; },
    // onChange: the picture appeared or went away. onFail(own): there is nothing to show.
    listen: function (onChange, onFail) { changed = onChange; failed = onFail; }
  };
})();
