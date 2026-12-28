// Lyrics are no video to the TV, so its screen saver would start during a song. The TV asks registered apps first:
// this one refuses while a song plays. Paused or in the song list, the screen saver may come and protect the panel.
var ScreenSaver = (function () {
  var POWER = "luna://com.webos.service.tvpower/power/";
  var NAME = "nl.arnolderuiter.nightingale";
  // Kept here on purpose: a bridge nobody refers to is thrown away by the browser, and the registration with it.
  var requests = null, answers = [];

  function answer(message) {
    var request;
    try { request = JSON.parse(message); } catch (e) { return; }
    if (!request.timestamp) return;    // the answer to registering
    var bridge = new PalmServiceBridge();
    answers = answers.slice(-3).concat(bridge);
    bridge.call(POWER + "responseScreenSaverRequest", JSON.stringify({
      clientName: NAME, ack: !Player.playing(), timestamp: request.timestamp
    }));
  }

  // Again at the start of every song, in case the TV forgot it.
  function register() {
    if (!window.PalmServiceBridge) return;
    if (requests && requests.cancel) requests.cancel();
    requests = new PalmServiceBridge();
    requests.onservicecallback = answer;
    requests.call(POWER + "registerScreenSaverRequest", JSON.stringify({ clientName: NAME, subscribe: true }));
  }

  register();
  return { register: register, registered: function () { return requests; } };
})();
