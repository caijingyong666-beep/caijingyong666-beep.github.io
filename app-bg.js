/* =========================================================
   后台保活：切到后台再回来，连接不拆、声音自动接上
   说明：iOS 的 Safari 一切到后台就会挂起页面，麦克风和扬声器被系统掐掉，
   这是系统规则，网页改不了。这里做的是「不主动拆线 + 回来立刻恢复」：
   不重连、不重新交换邀请，音频上下文拉回 running、倒掉积压的旧音频、
   麦克风被掐了就重新申请一次接回原来的采集节点。
   Android / 桌面浏览器通常能真的在后台继续跑。
   ========================================================= */

(function () {
  'use strict';

  var hiddenAt = 0;
  var wakeLock = null;

  function S() { return typeof state !== 'undefined' ? state : null; }

  function ctx() {
    var s = S();
    return s && s.audioCtx ? s.audioCtx : null;
  }

  /* 把被系统挂起的 AudioContext 拉回 running */
  function resumeCtx() {
    var c = ctx();
    if (!c) return;
    try {
      if (c.state !== 'running') {
        var p = c.resume();
        if (p && p.catch) p.catch(function () {});
      }
    } catch (e) {}
  }

  /* 后台期间收到的音频会堆在环形缓冲里，回来前先倒掉，否则会听到几秒前的声音 */
  function dropBacklog() {
    var s = S();
    if (!s) return;
    try { if (s.playNode && s.playNode.port) s.playNode.port.postMessage('reset'); } catch (e) {}
  }

  /* 电平表用 rAF 跑，切后台会被冻，回来若循环已停就重开一次 */
  function restartMeter() {
    var s = S();
    try {
      if (s && s.analyser && typeof startMeter === 'function' && !s.rafId) startMeter();
    } catch (e) {}
  }

  /* 麦克风被系统掐断（track ended）时，重新申请一路并接回原来的采集节点 */
  function ensureMic() {
    var s = S();
    if (!s || !s.audioCtx || !s.capNode) return;
    if (s.audioCtx.state === 'closed') return;
    var tr = s.micStream && s.micStream.getAudioTracks ? s.micStream.getAudioTracks()[0] : null;
    if (tr && tr.readyState === 'live') return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return;
    navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
      video: false
    }).then(function (stream) {
      var s2 = S();
      if (!s2 || !s2.capNode || !s2.audioCtx) {
        stream.getTracks().forEach(function (t) { t.stop(); });
        return;
      }
      s2.micStream = stream;
      try {
        var src = s2.audioCtx.createMediaStreamSource(stream);
        src.connect(s2.capNode);
      } catch (e) {}
    }).catch(function () {});
  }

  /* 连接还在不在：failed / closed 就是被系统真断掉了 */
  function connOk() {
    var s = S();
    if (!s || !s.pc) return true;
    var cs = '';
    try { cs = s.pc.connectionState || s.pc.iceConnectionState || ''; } catch (e) { return true; }
    return cs !== 'failed' && cs !== 'closed';
  }

  function say(msg) {
    var h = document.getElementById('call-hint');
    if (h) h.textContent = msg;
  }

  function comeBack() {
    armOn();
    resumeCtx();
    setTimeout(resumeCtx, 120);
    setTimeout(resumeCtx, 460);
    setTimeout(dropBacklog, 50);
    setTimeout(restartMeter, 280);
    setTimeout(ensureMic, 220);
    setTimeout(function () {
      if (!connOk()) say('后台待得太久，系统把连接断了，需要挂断重连一次');
    }, 1400);
    hiddenAt = 0;
  }

  function goAway() { hiddenAt = Date.now(); }

  /* iOS：AudioContext 被系统挂起后，resume() 必须在一次真实触摸/点击里调用才生效，
     光靠 visibilitychange 里自动 resume 常被 Safari 拒绝。
     所以回前台后的 12 秒内，任意一次触摸/点击都顺手把音频拉起来。 */
  var EV = ['pointerdown', 'touchstart', 'click', 'keydown'];
  var armUntil = 0;
  var armed = false;
  function armOff() {
    if (!armed) return;
    armed = false;
    for (var i = 0; i < EV.length; i++) document.removeEventListener(EV[i], armFire, true);
  }
  function armFire() {
    if (Date.now() > armUntil) { armOff(); return; }
    resumeCtx();
    setTimeout(resumeCtx, 90);
    setTimeout(ensureMic, 60);
    setTimeout(dropBacklog, 30);
    setTimeout(restartMeter, 200);
  }
  function armOn() {
    armUntil = Date.now() + 12000;
    if (armed) return;
    armed = true;
    for (var i = 0; i < EV.length; i++) {
      document.addEventListener(EV[i], armFire, { capture: true, passive: true });
    }
  }

  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') comeBack(); else goAway();
  });
  window.addEventListener('focus', function () {
    if (document.visibilityState === 'visible') comeBack();
  });
  window.addEventListener('pageshow', function () { comeBack(); });
  window.addEventListener('pagehide', function () { goAway(); });

  /* 兜底：人在页面上时，只要音频上下文掉回 suspended 就立刻拉回来 */
  setInterval(function () {
    if (document.visibilityState !== 'visible') return;
    var s = S();
    if (!s || !s.audioCtx) return;
    if (s.audioCtx.state !== 'running') resumeCtx();
    ensureMic();
  }, 3000);

  /* 安卓：屏幕常亮，避免息屏被当成后台；iOS Safari 没有这个接口，静默跳过 */
  function keepAwake() {
    if (!navigator.wakeLock || wakeLock) return;
    try {
      navigator.wakeLock.request('screen').then(function (w) {
        wakeLock = w;
        w.addEventListener('release', function () { wakeLock = null; });
      }).catch(function () {});
    } catch (e) {}
  }
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') keepAwake();
  });
  keepAwake();

  window.__hlBg = { resume: resumeCtx, drop: dropBacklog, mic: ensureMic, ok: connOk, arm: armOn };
})();
