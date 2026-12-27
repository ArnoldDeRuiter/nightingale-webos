// Plays slower without sounding lower: short overlapping pieces of the sound, each taken where it fits the last one best.
var Stretch = (function () {
  // channels: Float32Arrays of one length. Runs in a worker, so it may not use anything from outside.
  function stretch(channels, speed) {
    var SIZE = 2048, HOP = 1024, REACH = 512, length = channels[0].length, size = Math.floor(length / speed), i, c;
    var mono = new Float32Array(length), hann = new Float32Array(SIZE), goesOn = 0;
    for (i = 0; i < SIZE; i++) hann[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / SIZE);
    channels.forEach(function (channel) { for (var i = 0; i < length; i++) mono[i] += channel[i]; });
    var result = channels.map(function () { return new Float32Array(size); });
    for (var to = 0; to < size; to += HOP) {
      var ideal = Math.round(to * speed), from = ideal, best = -Infinity;
      if (to && goesOn + HOP <= length) {
        for (var at = Math.max(0, ideal - REACH); at <= ideal + REACH && at + HOP <= length; at += 4) {
          var same = 0, power = 1e-9;
          for (i = 0; i < HOP; i += 8) { same += mono[at + i] * mono[goesOn + i]; power += mono[at + i] * mono[at + i]; }
          same /= Math.sqrt(power);
          if (same > best) { best = same; from = at; }
        }
      }
      for (c = 0; c < channels.length; c++) {
        for (i = 0; i < SIZE && to + i < size && from + i < length; i++) {
          result[c][to + i] += channels[c][from + i] * (to || i >= HOP ? hann[i] : 1);
        }
      }
      goesOn = from + HOP;
    }
    return result;
  }

  // A part of a sound, from and to in seconds, as a new AudioBuffer.
  function part(context, buffer, from, to, speed) {
    var rate = buffer.sampleRate, first = Math.floor(from * rate), last = Math.min(buffer.length, Math.ceil(to * rate)), channels = [];
    for (var c = 0; c < buffer.numberOfChannels; c++) channels.push(buffer.getChannelData(c).slice(first, last));
    var code = "onmessage=function(e){var r=(" + stretch + ")(e.data.channels,e.data.speed);postMessage(r,r.map(function(c){return c.buffer;}));}";
    var url = URL.createObjectURL(new Blob([code], { type: "text/javascript" }));
    return new Promise(function (resolve, reject) {
      var worker = new Worker(url);
      var done = function () { worker.terminate(); URL.revokeObjectURL(url); };
      worker.onmessage = function (event) {
        done();
        var slow = context.createBuffer(event.data.length, event.data[0].length, rate);
        event.data.forEach(function (channel, c) { slow.copyToChannel(channel, c); });
        resolve(slow);
      };
      worker.onerror = function (error) { done(); reject(error); };
      worker.postMessage({ channels: channels, speed: speed }, channels.map(function (channel) { return channel.buffer; }));
    });
  }

  return { stretch: stretch, part: part };
})();
