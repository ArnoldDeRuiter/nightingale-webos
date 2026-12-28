// Lyrics are no video to the TV, so its screen saver would start during a song. The TV asks registered apps first:
// this one refuses while a song plays or its score is shown, and 2 minutes after: nobody touched the remote during the
// song, so the TV would cover the score at once. Later, paused or in the song list, the screen saver may come and protect the panel.
(function () {
  var POWER = "luna://com.webos.service.tvpower/power/";
  // A new name at every start. The TV keeps a name after the app is gone, and never asks a second one with that name.
  var NAME = "nl.arnolderuiter.nightingale." + Date.now().toString(36);
  var REST_MS = 120000, played = -REST_MS;
  if (!window.PalmServiceBridge) return;

  function busy() { return Player.playing() || Player.finished(); }
  setInterval(function () { if (busy()) played = performance.now(); }, 2000);

  var requests = new PalmServiceBridge();
  requests.onservicecallback = function (message) {
    var request;
    try { request = JSON.parse(message); } catch (e) { return; }
    if (!request.timestamp) return;    // the answer to registering
    new PalmServiceBridge().call(POWER + "responseScreenSaverRequest", JSON.stringify({
      clientName: NAME, ack: !busy() && performance.now() - played > REST_MS, timestamp: request.timestamp
    }));
  };
  requests.call(POWER + "registerScreenSaverRequest", JSON.stringify({ clientName: NAME, subscribe: true }));
})();
