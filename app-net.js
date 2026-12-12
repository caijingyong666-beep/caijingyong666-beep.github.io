/* =========================================================
   线路增强（app-net.js）
   目的：把「不同网络也能连上」的成功率尽可能拉高
   1) 换掉实测不通的 STUN（cloudflare、stun.qq.com 实测超时无响应）
   2) 候选多等一会儿，慢网也能收全（原来只等 2.8 秒）
   3) 记下候选类型；连不上时直接说清卡在哪一步
   4) 支持填写自己的中继服务器（TURN），两端 NAT 太严时才有用
   ========================================================= */

(function () {
  'use strict';

  var STUNS = [
    'stun:stun.chat.bilibili.com:3478',
    'stun:stun.miwifi.com:3478',
    'stun:stun.hitv.com:3478',
    'stun:stun.l.google.com:19302'
  ];

  var net = { host: 0, srflx: 0, relay: 0, prflx: 0, gatherDone: false };
  window.__hlNet = net;

  /* app-core 里的 state 是 const，不挂 window，只能按名字取 */
  function S() { return typeof state !== 'undefined' ? state : null; }

  function readTurn() {
    try {
      var raw = localStorage.getItem('hl-turn');
      if (!raw) return null;
      var o = JSON.parse(raw);
      if (!o || !o.urls) return null;
      return o;
    } catch (e) { return null; }
  }

  /* 覆盖 app-core 里的 iceConfig：换成健康 STUN，并带上可选的中继 */
  window.iceConfig = function () {
    var useStun = true;
    try {
      var cb = document.getElementById('stun');
      if (cb) useStun = !!cb.checked;
    } catch (e) {}
    if (!useStun) return { iceServers: [], iceCandidatePoolSize: 0 };
    var servers = [{ urls: STUNS }];
    var t = readTurn();
    if (t) {
      var item = { urls: t.urls };
      if (t.username) item.username = t.username;
      if (t.credential) item.credential = t.credential;
      servers.push(item);
    }
    return { iceServers: servers, iceCandidatePoolSize: 2 };
  };

  /* 候选收集给足时间：手机信号弱、网慢的时候 2.8 秒常常收不全 */
  var origWait = window.waitIce;
  if (typeof origWait === 'function') {
    window.waitIce = function (pc, ms) {
      return origWait(pc, Math.max(ms || 0, 5200));
    };
  }

  function diagText() {
    if (net.relay > 0) {
      return '中继也没通：检查中继地址、用户名、密码是否填对';
    }
    if (net.srflx === 0 && net.prflx === 0) {
      return '你这端没拿到公网地址（STUN 被网络拦住了），只能同一 Wi-Fi 通话';
    }
    return '两端网络都太严（对称 NAT），直连打不通：让对方换个网络，或在「中继服务器」里填一个 TURN';
  }

  function showRoute(pc, sess) {
    setTimeout(function () {
      var st = S();
      if (!st || sess !== st.session) return;
      if (typeof reportRoute === 'function') reportRoute();
      setTimeout(function () {
        var h = document.getElementById('call-hint');
        if (!h) return;
        var st2 = S();
        var r = st2 ? st2.route : '';
        if (r && r !== '线路探测中') h.textContent = '已连接 · ' + r;
      }, 700);
    }, 700);
  }

  /* 覆盖 app-core 里的 createPC：统计候选 + 失败时给出具体原因 */
  var origCreate = window.createPC;
  if (typeof origCreate === 'function') {
    window.createPC = function (sess) {
      net.host = 0; net.srflx = 0; net.relay = 0; net.prflx = 0; net.gatherDone = false;
      var pc = origCreate(sess);

      pc.addEventListener('icecandidate', function (e) {
        if (!e.candidate) { net.gatherDone = true; return; }
        var t = e.candidate.type || 'host';
        if (net[t] !== undefined) net[t]++;
      });

      pc.addEventListener('icegatheringstatechange', function () {
        if (pc.iceGatheringState === 'complete') net.gatherDone = true;
      });

      pc.addEventListener('connectionstatechange', function () {
        var st = S();
        if (!st || sess !== st.session) return;
        var h = document.getElementById('call-hint');
        if (pc.connectionState === 'failed') {
          if (h) h.textContent = diagText();
        } else if (pc.connectionState === 'connected') {
          showRoute(pc, sess);
        }
      });

      return pc;
    };
  }

  /* 中继服务器设置（存在本机，下次不用重填） */
  function initTurnBox() {
    var url = document.getElementById('turn-url');
    var user = document.getElementById('turn-user');
    var pass = document.getElementById('turn-pass');
    var btn = document.getElementById('turn-save');
    var box = document.getElementById('turn-state');
    if (!btn) return;

    var t = readTurn();
    if (t) {
      if (url) url.value = Array.isArray(t.urls) ? t.urls.join(',') : t.urls;
      if (user) user.value = t.username || '';
      if (pass) pass.value = t.credential || '';
      if (box) box.textContent = '已启用中继，下次通话生效';
    }

    btn.addEventListener('click', function () {
      var u = url ? url.value.trim() : '';
      var us = user ? user.value.trim() : '';
      var pw = pass ? pass.value.trim() : '';
      if (!u) {
        try { localStorage.removeItem('hl-turn'); } catch (e) {}
        if (box) box.textContent = '已清空，回到纯直连';
        return;
      }
      var list = u.split(',').map(function (s) { return s.trim(); }).filter(Boolean);
      var head = list[0] || '';
      if (head.indexOf('turn:') !== 0 && head.indexOf('turns:') !== 0) {
        if (box) box.textContent = '地址要以 turn: 开头，例如 turn:turn.你的服务器.com:3478';
        return;
      }
      try {
        localStorage.setItem('hl-turn', JSON.stringify({ urls: list, username: us, credential: pw }));
        if (box) box.textContent = '已保存，下次通话生效' + (us ? '' : '（如果服务器要认证，用户名和密码也要填）');
      } catch (e) {
        if (box) box.textContent = '这台设备的浏览器不允许保存本地设置';
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initTurnBox);
  } else {
    initTurnBox();
  }
})();
