// Lyrics are no video to the TV, so its screen saver would start during a song. The TV asks registered apps first:
// this one refuses while a song plays. Paused or in the song list, the screen saver may come and protect the panel.
(function () {
  var POWER = "luna://com.webos.service.tvpower/power/";
  var NAME = "nl.arnolderuiter.nightingale";
  if (!window.PalmServiceBridge) return;

  var requests = new PalmServiceBridge();
  requests.onservicecallback = function (message) {
    var request;
    try { request = JSON.parse(message); } catch (e) { return; }
    if (!request.timestamp) return;    // the answer to registering
    new PalmServiceBridge().call(POWER + "responseScreenSaverRequest", JSON.stringify({
      clientName: NAME, ack: !Player.playing(), timestamp: request.timestamp
    }));
  };
  requests.call(POWER + "registerScreenSaverRequest", JSON.stringify({ clientName: NAME, subscribe: true }));
})();
