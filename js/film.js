// Video behind the lyrics: short clips by subject, which the server fetches from Pixabay, or the picture of a song that
// is a video file. One element only: TVs have few video decoders. It is always silent, the sound comes from js/player.js.
var Film = (function () {
  var video = document.getElementById("film");
  var WAIT_MS = 1200;                    // who is only looking through the backgrounds should not make the server fetch them all
  var FAR = 0.25, HOLD = 3, MOST = 12, TRIES = 5, SETTLE_MS = 1500, STUCK_MS = 6000;   // keeping a song's video in step, in seconds and ms
  var WIDE = [1.6, 1.95];                // a TV shows bars next to a clip that is not about 16:9
  var SUBJECTS = ["nature", "underwater", "space", "city", "countryside"];
  var SPARE = "countryside";             // shown when the server has nothing usable of a subject
  var FROZEN_MS = 1500;
  var place = 0, movedAt = 0, nudged = false;   // of a clip, to see that it stands still
  var kind = "", own = false, spare = false, list = [], shown = false, timer = null, turn = 0;
  var lead = 0, sought = 0, aimed = 0, settling = false, tries = 0, before = 0;
  var changed = function () {}, failed = function () {};

  function set(value) { if (value !== shown) { shown = value; changed(); } }

  function open(path) {
    set(false);
    movedAt = Date.now();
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
    spare = false;
    sought = before = tries = 0;
    lead = 1;
    settling = false;
    if (own) return open(path);
    var mine = turn;
    timer = setTimeout(function () {
      Api.command("fetch_pixabay_videos", { flavor: subject }).then(function (paths) {
        if (mine !== turn) return;
        list = paths.concat(list.filter(function (path) { return paths.indexOf(path) < 0; }));
        if (list.length) open(list[0]); else useSpare();
      }).catch(function () { if (mine === turn) failed(false); });
    }, WAIT_MS);
  }

  function useSpare() {
    if (spare || kind === SPARE) return failed(false);
    spare = true;
    var mine = turn;
    Api.command("fetch_pixabay_videos", { flavor: SPARE }).then(function (paths) {
      if (mine !== turn || shown || list.length) return;
      list = paths.slice();
      if (list.length) open(list[0]); else failed(false);
    }).catch(function () { if (mine === turn) failed(false); });
  }

  // A new clip arrived at the server, which may have thrown an old one away for it.
  Api.on("pixabay-video-downloaded", function (clip) {
    if (own || clip.flavor !== kind) return;
    if (spare) { spare = false; list = []; }     // the real thing after all
    var first = !list.length;
    list = list.filter(function (path) { return path !== clip.evicted_path && path !== clip.path; }).concat(clip.path);
    video.loop = list.length < 2;
    if (first) open(list[0]);
  });

  function skip() {
    list.shift();
    if (!own && list.length) return open(list[0]);
    set(false);
    if (own) failed(true); else useSpare();
  }

  video.addEventListener("loadeddata", function () {
    var shape = video.videoWidth / video.videoHeight;
    if (kind && !own && (shape < WIDE[0] || shape > WIDE[1])) return skip();
    if (kind) set(true);
  });
  video.addEventListener("ended", function () {
    if (!kind || own || !list.length) return;
    list.push(list.shift());
    open(list[0]);
  });
  // Not every TV plays every clip.
  video.addEventListener("error", function () {
    if (kind && video.getAttribute("src")) skip();
  });

  function run(on) {
    if (on && video.paused) { var started = video.play(); if (started) started.catch(function () {}); }
    if (!on && !video.paused) video.pause();
  }

  // An LG TV sees only the first part of an MP4 in fragments, and stands still after it: no "ended", and no loop.
  function keepMoving() {
    var time = Date.now();
    if (video.paused || video.currentTime !== place) {
      if (!video.paused && video.currentTime > place) nudged = false;
      place = video.currentTime;
      movedAt = time;
    } else if (time - movedAt > FROZEN_MS) {
      movedAt = time;
      if (list.length > 1) { list.push(list.shift()); return open(list[0]); }
      if (nudged) { nudged = false; return open(list[0]); }
      nudged = true;                     // back to the start; when that does not help, load it again
      video.currentTime = 0;
    }
  }

  function jump(to, time) {
    aimed = Math.max(0, Math.min(to, video.duration - 0.2));
    sought = time;
    settling = true;
    video.currentTime = aimed;
  }

  // Called for every frame of a song. now: the place in the original song, rate: how fast that goes.
  // An LG TV stands still for a second after every jump and every change of speed, and then goes on from an earlier
  // point, up to some seconds back. So the speed is never used to catch up: the picture jumps ahead of the sound, and
  // waits there until the sound arrives.
  function tick(now, playing, rate) {
    if (!shown) return;
    if (!own) { run(!document.body.classList.contains("idle")); return keepMoving(); }
    var jumped = Math.abs(now - before) > 1, time = Date.now(), off = video.currentTime - now;
    before = now;
    if (now >= video.duration - 0.3) return run(false);
    if (Math.abs(video.playbackRate - rate) > 0.001) {
      video.playbackRate = rate;
      aimed = video.currentTime;
      sought = time;
      settling = true;
    }
    if (jumped) tries = 0;
    if (!playing) {
      run(false);
      if (jumped) jump(now, time);
      return;
    }
    if (jumped && (off < -FAR || off > HOLD)) { run(true); return jump(now + lead, time); }
    // Until it moves again, the TV only repeats where it was told to go.
    if (settling) {
      run(true);
      if (time - sought < SETTLE_MS || (video.currentTime === aimed && time - sought < STUCK_MS)) return;
      settling = false;
      off = video.currentTime - now;
    }
    if (off > MOST || (off < -FAR && tries < TRIES)) {
      tries++;
      if (off < 0) lead = Math.min(MOST, lead - off + 0.5);
      run(true);
      return jump(now + lead, time);
    }
    run(off < (video.paused ? 0.05 : FAR));
  }

  return {
    SUBJECTS: SUBJECTS, play: play, stop: stop, tick: tick,
    shown: function () { return shown; },
    spare: function () { return spare; },
    // onChange: the picture appeared or went away. onFail(own): there is nothing to show.
    listen: function (onChange, onFail) { changed = onChange; failed = onFail; }
  };
})();
