/* =========================================================
   心跳线 · 礼物模块
   只借用已有的加密文字通道发一个礼物编号，
   两端各自在本地播同一段特效：不新增网络请求，不加载任何外部资源。
   ========================================================= */

(function () {
  'use strict';

  /* ---------------- 礼物清单 ---------------- */

  var GIFTS = [
    { id: 'rose', n: '玫瑰', e: '🌹', sub: '只给你', c: '#ff7aa8' },
    { id: 'heart', n: '心动', e: '💗', sub: '心跳给你', c: '#ff85b4' },
    { id: 'firework', n: '烟花', e: '🎆', sub: '为你放的', c: '#ffd166' },
    { id: 'star', n: '星雨', e: '✨', sub: '摘颗星给你', c: '#ffe9a8' },
    { id: 'diamond', n: '钻石', e: '💎', sub: '亮一下', c: '#9fe6ff' },
    { id: 'cake', n: '蛋糕', e: '🎂', sub: '甜一点', c: '#ffb3c7' },
    { id: 'balloon', n: '气球', e: '🎈', sub: '开心点', c: '#8fd6ff' },
    { id: 'moon', n: '月亮', e: '🌙', sub: '月亮陪你', c: '#ffeec6' },
    { id: 'aurora', n: '极光', e: '🌌', sub: '借你极光', c: '#9cf5d8' },
    { id: 'letter', n: '告白', e: '💌', sub: '想你了', c: '#ffc2dd' }
  ];

  function byId(id) {
    for (var i = 0; i < GIFTS.length; i++) if (GIFTS[i].id === id) return GIFTS[i];
    return null;
  }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function pick(a) { return a[Math.floor(Math.random() * a.length)]; }
  function easeOut(p) { return 1 - Math.pow(1 - p, 3); }

  /* ---------------- 画布 ---------------- */

  var cv = null, cx = null, W = 0, H = 0, DPR = 1;
  var live = null, raf = 0, lastT = 0;
  var fxBox = null, nameBox = null, nameT = null, nameS = null;

  function sizeCanvas() {
    if (!cv) return false;
    DPR = Math.min(2, window.devicePixelRatio || 1);
    W = cv.clientWidth || window.innerWidth;
    H = cv.clientHeight || window.innerHeight;
    cv.width = Math.round(W * DPR);
    cv.height = Math.round(H * DPR);
    cx.setTransform(DPR, 0, 0, DPR, 0, 0);
    return true;
  }

  /* ---------------- 绘制原语 ---------------- */

  function heartPath(x, y, s, rot) {
    cx.save();
    cx.translate(x, y);
    cx.rotate(rot || 0);
    cx.beginPath();
    cx.moveTo(0, -s);
    cx.bezierCurveTo(-s * 1.15, -s * 1.5, -s * 2.1, s * 0.15, 0, s * 1.6);
    cx.bezierCurveTo(s * 2.1, s * 0.15, s * 1.15, -s * 1.5, 0, -s);
    cx.closePath();
    cx.fill();
    cx.restore();
  }

  function starPath(x, y, s, rot) {
    cx.save();
    cx.translate(x, y);
    cx.rotate(rot || 0);
    cx.beginPath();
    for (var i = 0; i < 5; i++) {
      var a1 = (i / 5) * 6.2832 - 1.5708;
      var a2 = a1 + 3.1416 / 5;
      cx.lineTo(Math.cos(a1) * s, Math.sin(a1) * s);
      cx.lineTo(Math.cos(a2) * s * 0.42, Math.sin(a2) * s * 0.42);
    }
    cx.closePath();
    cx.fill();
    cx.restore();
  }

  function petal(x, y, s, rot, color, alpha) {
    cx.save();
    cx.translate(x, y);
    cx.rotate(rot);
    cx.globalAlpha = alpha;
    cx.fillStyle = color;
    cx.beginPath();
    cx.ellipse(0, 0, s, s * 0.55, 0, 0, 6.2832);
    cx.fill();
    cx.restore();
  }

  /* ---------------- 十段特效 ---------------- */

  var SCENES = {

    /* 玫瑰：花瓣从顶上飘下来 */
    rose: {
      dur: 4.6,
      init: function (L) {
        var pal = ['#ff8fb2', '#ff6a9c', '#e33b73', '#ffb0c6', '#d9518a'];
        for (var i = 0; i < 54; i++) {
          L.p.push({
            x: rnd(-10, W + 10),
            y: i < 18 ? rnd(0, H * 0.92) : rnd(-H * 0.55, -12),
            vy: rnd(70, 150),
            s: rnd(4.5, 10.5),
            rot: rnd(0, 6.2832),
            vr: rnd(-1.1, 1.1),
            ph: rnd(0, 6.2832),
            a: rnd(0.6, 1),
            c: pick(pal)
          });
        }
      },
      step: function (L, dt) {
        for (var i = 0; i < L.p.length; i++) {
          var p = L.p[i];
          p.y += p.vy * dt;
          p.x += Math.sin(L.t * 1.7 + p.ph) * 30 * dt;
          p.rot += p.vr * dt;
          if (p.y > H + 24) { p.y = -24; p.x = rnd(-10, W + 10); }
        }
      },
      draw: function (L) {
        for (var i = 0; i < L.p.length; i++) {
          var p = L.p[i];
          petal(p.x, p.y, p.s, p.rot, p.c, p.a);
        }
      }
    },

    /* 心动：一串心从下面浮上去 */
    heart: {
      dur: 3.9,
      init: function (L) {
        var pal = ['#ff7fb0', '#ff5f9e', '#ffa3c6', '#ffd0e2'];
        for (var i = 0; i < 28; i++) {
          L.p.push({
            x: rnd(20, W - 20),
            y: i < 10 ? rnd(H * 0.45, H) : H + rnd(20, 190),
            vy: -rnd(75, 160),
            s: rnd(7, 19),
            rot: rnd(-0.3, 0.3),
            ph: rnd(0, 6.2832),
            c: pick(pal),
            a: rnd(0.65, 1)
          });
        }
      },
      step: function (L, dt) {
        for (var i = 0; i < L.p.length; i++) {
          var p = L.p[i];
          p.y += p.vy * dt;
          p.x += Math.sin(L.t * 2 + p.ph) * 16 * dt;
          if (p.y < -30) { p.y = H + 30; p.x = rnd(20, W - 20); }
        }
      },
      draw: function (L) {
        for (var i = 0; i < L.p.length; i++) {
          var p = L.p[i];
          cx.globalAlpha = p.a;
          cx.fillStyle = p.c;
          cx.shadowColor = p.c;
          cx.shadowBlur = 12;
          heartPath(p.x, p.y, p.s * 0.7, p.rot);
          cx.shadowBlur = 0;
        }
        cx.globalAlpha = 1;
      }
    },

    /* 烟花：四团爆开 */
    firework: {
      dur: 4.3,
      init: function (L) {
        L.bursts = [
          { at: 0.1, x: W * 0.3, y: H * 0.24 },
          { at: 0.78, x: W * 0.72, y: H * 0.2 },
          { at: 1.5, x: W * 0.2, y: H * 0.34 },
          { at: 2.2, x: W * 0.62, y: H * 0.3 }
        ];
      },
      step: function (L, dt) {
        var i, p, b;
        for (i = 0; i < L.bursts.length; i++) {
          b = L.bursts[i];
          if (b.fired || L.t < b.at) continue;
          b.fired = true;
          var pal = ['#ffd166', '#ff7fb0', '#9fe6ff', '#c6ffb3', '#ffffff', '#ffa8d8'];
          for (var k = 0; k < 110; k++) {
            var ang = (k / 110) * 6.2832 + rnd(-0.04, 0.04);
            var sp = rnd(150, 420);
            L.p.push({
              x: b.x, y: b.y, px: b.x, py: b.y,
              vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp,
              life: rnd(1.05, 2.2), max: 2.2, c: pal[k % pal.length]
            });
          }
        }
        for (i = 0; i < L.p.length; i++) {
          p = L.p[i];
          p.px = p.x; p.py = p.y;
          p.vy += 150 * dt;
          p.vx *= (1 - 0.55 * dt);
          p.vy *= (1 - 0.55 * dt);
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.life -= dt;
        }
      },
      draw: function (L) {
        var i, p, b;
        for (i = 0; i < L.bursts.length; i++) {
          b = L.bursts[i];
          if (!b.fired) continue;
          var age = L.t - b.at;
          if (age >= 0 && age < 0.28) {
            var fr = age / 0.28;
            var rad = 10 + fr * 74;
            var gg = cx.createRadialGradient(b.x, b.y, 0, b.x, b.y, rad);
            gg.addColorStop(0, 'rgba(255,255,255,' + (0.88 * (1 - fr)) + ')');
            gg.addColorStop(0.45, 'rgba(255,220,170,' + (0.36 * (1 - fr)) + ')');
            gg.addColorStop(1, 'rgba(255,180,120,0)');
            cx.fillStyle = gg;
            cx.beginPath();
            cx.arc(b.x, b.y, rad, 0, 6.2832);
            cx.fill();
          }
        }
        for (i = 0; i < L.p.length; i++) {
          p = L.p[i];
          if (p.life <= 0) continue;
          var a = p.life / p.max;
          var tx = p.x - p.vx * 0.038;
          var ty = p.y - p.vy * 0.038;
          cx.globalAlpha = a * 0.5;
          cx.fillStyle = p.c;
          cx.beginPath();
          cx.arc(p.x, p.y, 3.2, 0, 6.2832);
          cx.fill();
          cx.globalAlpha = a;
          cx.strokeStyle = p.c;
          cx.lineWidth = 3.6;
          cx.beginPath();
          cx.moveTo(tx, ty);
          cx.lineTo(p.x, p.y);
          cx.stroke();
          cx.globalAlpha = a * 0.95;
          cx.strokeStyle = 'rgba(255,255,255,.95)';
          cx.lineWidth = 1.5;
          cx.beginPath();
          cx.moveTo(tx, ty);
          cx.lineTo(p.x, p.y);
          cx.stroke();
        }
        cx.globalAlpha = 1;
      }
    },

    /* 星雨：星屑落下来并在闪烁 */
    star: {
      dur: 3.8,
      init: function (L) {
        var pal = ['#ffe9a8', '#fff6d0', '#b9e6ff', '#ffc6e0'];
        for (var i = 0; i < 90; i++) {
          L.p.push({
            x: rnd(0, W), y: i < 30 ? rnd(0, H) : rnd(-H * 0.7, -8),
            vy: rnd(45, 115), s: rnd(2.6, 7.2),
            rot: rnd(0, 6.2832), vr: rnd(-1.4, 1.4),
            ph: rnd(0, 6.2832), c: pick(pal)
          });
        }
      },
      step: function (L, dt) {
        for (var i = 0; i < L.p.length; i++) {
          var p = L.p[i];
          p.y += p.vy * dt;
          p.x += Math.sin(L.t * 1.2 + p.ph) * 12 * dt;
          p.rot += p.vr * dt;
          if (p.y > H + 14) { p.y = -14; p.x = rnd(0, W); }
        }
      },
      draw: function (L) {
        for (var i = 0; i < L.p.length; i++) {
          var p = L.p[i];
          cx.globalAlpha = 0.35 + 0.65 * Math.abs(Math.sin(L.t * 3 + p.ph));
          cx.fillStyle = p.c;
          starPath(p.x, p.y, p.s, p.rot);
        }
        cx.globalAlpha = 1;
      }
    },

    /* 钻石：一颗会转的钻，四周星芒 */
    diamond: {
      dur: 3.6,
      init: function (L) {
        for (var i = 0; i < 26; i++) {
          var a = rnd(0, 6.2832);
          var sp = rnd(60, 165);
          L.p.push({
            x: W / 2, y: H * 0.42, px: W / 2, py: H * 0.42,
            vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
            life: rnd(1.2, 2.4), max: 2.4, s: rnd(1.5, 3.4)
          });
        }
      },
      step: function (L, dt) {
        for (var i = 0; i < L.p.length; i++) {
          var p = L.p[i];
          p.px = p.x; p.py = p.y;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.vx *= (1 - 0.5 * dt);
          p.vy *= (1 - 0.5 * dt);
          p.life -= dt;
        }
      },
      draw: function (L) {
        var t = L.t;
        var R = Math.min(W, H) * 0.125;
        var dx = W / 2, dy = H * 0.42;
        var i, a, len;
        cx.save();
        cx.translate(dx, dy);
        for (i = 0; i < 8; i++) {
          a = (i / 8) * 6.2832 + t * 0.3;
          len = (i % 2 === 0) ? R * (1.85 + Math.sin(t * 3.2) * 0.32) : R * (1.18 + Math.sin(t * 3.2 + 1) * 0.22);
          cx.globalAlpha = 0.2;
          cx.strokeStyle = '#bfefff';
          cx.lineWidth = (i % 2 === 0) ? 3 : 1.5;
          cx.beginPath();
          cx.moveTo(0, 0);
          cx.lineTo(Math.cos(a) * len, Math.sin(a) * len);
          cx.stroke();
        }
        cx.globalAlpha = 1;
        cx.rotate(t * 0.85);
        var gr = cx.createLinearGradient(-R, -R, R, R);
        gr.addColorStop(0, 'rgba(255,255,255,.96)');
        gr.addColorStop(0.45, 'rgba(178,240,255,.92)');
        gr.addColorStop(1, 'rgba(120,150,255,.78)');
        cx.fillStyle = gr;
        cx.beginPath();
        cx.moveTo(-R * 0.62, -R * 0.26);
        cx.lineTo(R * 0.62, -R * 0.26);
        cx.lineTo(0, R);
        cx.closePath();
        cx.fill();
        cx.beginPath();
        cx.moveTo(-R * 0.62, -R * 0.26);
        cx.lineTo(-R * 0.3, -R * 0.8);
        cx.lineTo(R * 0.3, -R * 0.8);
        cx.lineTo(R * 0.62, -R * 0.26);
        cx.closePath();
        cx.fill();
        cx.strokeStyle = 'rgba(255,255,255,.75)';
        cx.lineWidth = 1.3;
        cx.beginPath();
        cx.moveTo(-R * 0.3, -R * 0.8);
        cx.lineTo(0, -R * 0.26);
        cx.lineTo(-R * 0.62, -R * 0.26);
        cx.moveTo(R * 0.3, -R * 0.8);
        cx.lineTo(0, -R * 0.26);
        cx.lineTo(R * 0.62, -R * 0.26);
        cx.moveTo(-R * 0.3, -R * 0.8);
        cx.lineTo(R * 0.3, -R * 0.8);
        cx.stroke();
        cx.restore();

        for (i = 0; i < L.p.length; i++) {
          var p = L.p[i];
          if (p.life <= 0) continue;
          cx.globalAlpha = Math.max(0, p.life / p.max) * 0.9;
          cx.fillStyle = '#eafcff';
          cx.beginPath();
          cx.arc(p.x, p.y, p.s, 0, 6.2832);
          cx.fill();
        }
        cx.globalAlpha = 1;
      }
    },

    /* 蛋糕：升上来，蜡烛冒火花 */
    cake: {
      dur: 3.9,
      init: function (L) {
        L.spark = 0;
      },
      step: function (L, dt) {
        L.spark += dt;
        if (L.spark > 0.09 && L.p.length < 130) {
          L.spark = 0;
          var baseY = H * 0.5;
          for (var i = 0; i < 3; i++) {
            L.p.push({
              x: W / 2 + rnd(-46, 46),
              y: baseY - 66 + rnd(-6, 6),
              vx: rnd(-22, 22),
              vy: rnd(-58, -18),
              life: rnd(0.5, 1.1),
              max: 1.1,
              s: rnd(1.2, 2.6),
              c: pick(['#ffd166', '#ff9f5a', '#fff3c4'])
            });
          }
        }
        for (var k = 0; k < L.p.length; k++) {
          var p = L.p[k];
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.vy += 12 * dt;
          p.life -= dt;
        }
      },
      draw: function (L) {
        var up = L.t < 0.9 ? (1 - easeOut(L.t / 0.9)) * H * 0.7 : 0;
        var bob = Math.sin(L.t * 2.1) * 5;
        var cxp = W / 2, cyp = H * 0.5 + up + bob;
        var w = Math.min(W * 0.5, 176);
        var h = 46;
        cx.save();
        /* 三层 */
        var layers = [
          { w: w, h: h, y: 0, c1: '#ffd9e6', c2: '#ff9fc0' },
          { w: w * 0.82, h: h * 0.82, y: -h * 0.92, c1: '#ffe9f1', c2: '#ffb6cf' },
          { w: w * 0.62, h: h * 0.66, y: -h * 1.72, c1: '#fff5f9', c2: '#ffc9dc' }
        ];
        for (var i = 0; i < layers.length; i++) {
          var ly = layers[i];
          var gr = cx.createLinearGradient(cxp - ly.w / 2, cyp - ly.h, cxp + ly.w / 2, cyp);
          gr.addColorStop(0, ly.c1);
          gr.addColorStop(1, ly.c2);
          cx.fillStyle = gr;
          roundRect(cxp - ly.w / 2, cyp + ly.y - ly.h, ly.w, ly.h, 10);
          cx.fill();
          /* 奶油波浪 */
          cx.fillStyle = 'rgba(255,255,255,.92)';
          cx.beginPath();
          for (var x = -ly.w / 2; x <= ly.w / 2; x += 12) {
            var wy = cyp + ly.y - ly.h + Math.sin(x / 14 + L.t * 2) * 3.2;
            if (x === -ly.w / 2) cx.moveTo(cxp + x, wy);
            else cx.lineTo(cxp + x, wy);
          }
          cx.lineTo(cxp + ly.w / 2, cyp + ly.y - ly.h + 13);
          cx.lineTo(cxp - ly.w / 2, cyp + ly.y - ly.h + 13);
          cx.closePath();
          cx.fill();
        }
        /* 蜡烛 */
        var topY = cyp - h * 1.72 - h * 0.66;
        for (var c = -1; c <= 1; c++) {
          var bx = cxp + c * 26;
          cx.fillStyle = '#ffe6f0';
          roundRect(bx - 4, topY - 40, 8, 40, 3);
          cx.fill();
          var fl = 5 + Math.sin(L.t * 9 + c) * 2;
          cx.fillStyle = 'rgba(255,196,90,.95)';
          cx.beginPath();
          cx.ellipse(bx, topY - 44, fl * 0.55, fl, 0, 0, 6.2832);
          cx.fill();
          cx.fillStyle = 'rgba(255,255,220,.9)';
          cx.beginPath();
          cx.ellipse(bx, topY - 45, fl * 0.24, fl * 0.5, 0, 0, 6.2832);
          cx.fill();
        }
        cx.restore();
        /* 火花 */
        for (var j = 0; j < L.p.length; j++) {
          var sp = L.p[j];
          if (sp.life <= 0) continue;
          cx.globalAlpha = Math.max(0, sp.life / sp.max);
          cx.fillStyle = sp.c;
          cx.beginPath();
          cx.arc(sp.x, sp.y + up, sp.s, 0, 6.2832);
          cx.fill();
        }
        cx.globalAlpha = 1;
      }
    },

    /* 气球：一把气球往上飘 */
    balloon: {
      dur: 4.2,
      init: function (L) {
        var pal = ['#ff8fb2', '#8fd6ff', '#ffd166', '#b6a4ff', '#9cf5d8', '#ffb3c7'];
        for (var i = 0; i < 14; i++) {
          L.p.push({
            x: rnd(24, W - 24),
            y: i < 5 ? rnd(H * 0.6, H) : H + rnd(30, 300),
            vy: -rnd(78, 132),
            s: rnd(15, 26),
            ph: rnd(0, 6.2832),
            c: pick(pal)
          });
        }
      },
      step: function (L, dt) {
        for (var i = 0; i < L.p.length; i++) {
          var p = L.p[i];
          p.y += p.vy * dt;
          p.x += Math.sin(L.t * 1.5 + p.ph) * 26 * dt;
          if (p.y < -60) { p.y = H + 40; p.x = rnd(24, W - 24); }
        }
      },
      draw: function (L) {
        for (var i = 0; i < L.p.length; i++) {
          var p = L.p[i];
          var wob = Math.sin(L.t * 1.5 + p.ph);
          /* 绳子 */
          cx.strokeStyle = 'rgba(255,214,232,.45)';
          cx.lineWidth = 1;
          cx.beginPath();
          cx.moveTo(p.x, p.y + p.s * 1.18);
          cx.quadraticCurveTo(p.x + wob * 10, p.y + p.s * 1.7, p.x + wob * 4, p.y + p.s * 2.1);
          cx.stroke();
          /* 球身 */
          cx.fillStyle = p.c;
          cx.globalAlpha = 0.92;
          cx.beginPath();
          cx.ellipse(p.x, p.y, p.s, p.s * 1.2, 0, 0, 6.2832);
          cx.fill();
          cx.globalAlpha = 1;
          /* 高光 */
          cx.fillStyle = 'rgba(255,255,255,.55)';
          cx.beginPath();
          cx.ellipse(p.x - p.s * 0.34, p.y - p.s * 0.4, p.s * 0.26, p.s * 0.38, -0.5, 0, 6.2832);
          cx.fill();
          /* 结 */
          cx.fillStyle = p.c;
          cx.beginPath();
          cx.moveTo(p.x - 3.4, p.y + p.s * 1.16);
          cx.lineTo(p.x + 3.4, p.y + p.s * 1.16);
          cx.lineTo(p.x, p.y + p.s * 1.3);
          cx.closePath();
          cx.fill();
        }
      }
    },

    /* 月亮：月牙浮出，涟漪一圈圈扩散 */
    moon: {
      dur: 3.9,
      init: function (L) {
        for (var i = 0; i < 44; i++) {
          L.p.push({
            x: rnd(0, W), y: rnd(0, H), s: rnd(1, 2.6),
            ph: rnd(0, 6.2832)
          });
        }
      },
      step: function () {},
      draw: function (L) {
        var t = L.t;
        var mx = W / 2, my = H * 0.4;
        var R = Math.min(W, H) * 0.115;
        var i;
        /* 星点 */
        for (i = 0; i < L.p.length; i++) {
          var s = L.p[i];
          cx.globalAlpha = 0.25 + 0.75 * Math.abs(Math.sin(t * 2.4 + s.ph));
          cx.fillStyle = '#fff4d8';
          cx.beginPath();
          cx.arc(s.x, s.y, s.s, 0, 6.2832);
          cx.fill();
        }
        cx.globalAlpha = 1;
        /* 涟漪 */
        for (i = 0; i < 3; i++) {
          var pr = (t * 88 + i * 62) % 260;
          var al = 0.55 * (1 - pr / 260);
          if (al <= 0) continue;
          cx.globalAlpha = al;
          cx.strokeStyle = 'rgba(255,236,198,.9)';
          cx.lineWidth = 1.6;
          cx.beginPath();
          cx.arc(mx, my, R + pr, 0, 6.2832);
          cx.stroke();
        }
        cx.globalAlpha = 1;
        /* 月牙 */
        cx.fillStyle = '#fff2cd';
        cx.shadowColor = 'rgba(255,226,160,.9)';
        cx.shadowBlur = 34;
        cx.beginPath();
        cx.arc(mx, my, R, 0, 6.2832, false);
        cx.arc(mx + R * 0.46, my - R * 0.1, R * 0.92, 0, 6.2832, true);
        cx.fill('evenodd');
        cx.shadowBlur = 0;
      }
    },

    /* 极光：几条光带在天上流 */
    aurora: {
      dur: 4.4,
      init: function () {},
      step: function () {},
      draw: function (L) {
        var t = L.t;
        var bands = [
          { c1: 'rgba(94,231,192,', c2: 'rgba(94,231,255,', y0: 0.26, amp: 34 },
          { c1: 'rgba(169,140,255,', c2: 'rgba(255,143,192,', y0: 0.38, amp: 46 },
          { c1: 'rgba(255,143,192,', c2: 'rgba(140,220,255,', y0: 0.52, amp: 30 }
        ];
        for (var b = 0; b < bands.length; b++) {
          var bd = bands[b];
          var phase = t * (0.55 + b * 0.12) + b * 1.9;
          var top = H * bd.y0 + Math.sin(phase) * 12;
          var gr = cx.createLinearGradient(0, top, W, top + H * 0.28);
          var pulse = 0.5 + 0.5 * Math.sin(t * 1.1 + b);
          gr.addColorStop(0, bd.c1 + (0.16 * pulse) + ')');
          gr.addColorStop(0.5, bd.c2 + (0.3 * pulse) + ')');
          gr.addColorStop(1, bd.c1 + (0.05 * pulse) + ')');
          cx.fillStyle = gr;
          cx.beginPath();
          for (var x = 0; x <= W; x += 8) {
            var y1 = top + Math.sin(x / W * 3.4 + phase) * bd.amp;
            if (x === 0) cx.moveTo(x, y1); else cx.lineTo(x, y1);
          }
          for (var x2 = W; x2 >= 0; x2 -= 8) {
            var y2 = top + H * 0.22 + Math.sin(x2 / W * 3.4 + phase + 0.9) * bd.amp * 0.8;
            cx.lineTo(x2, y2);
          }
          cx.closePath();
          cx.fill();
        }
      }
    },

    /* 告白：信封升起来，打开，心飞出去 */
    letter: {
      dur: 4.0,
      init: function (L) {
        L.p = [];
        L.born = false;
      },
      step: function (L, dt) {
        if (!L.born && L.t > 0.85) {
          L.born = true;
          for (var i = 0; i < 16; i++) {
            L.p.push({
              x: W / 2 + rnd(-20, 20),
              y: H * 0.48,
              vx: rnd(-72, 72),
              vy: rnd(-190, -95),
              s: rnd(6, 13),
              life: rnd(0.9, 1.8),
              max: 1.8,
              rot: rnd(-0.4, 0.4)
            });
          }
        }
        for (var k = 0; k < L.p.length; k++) {
          var p = L.p[k];
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.vy += 26 * dt;
          p.life -= dt;
        }
      },
      draw: function (L) {
        var t = L.t;
        var up = t < 0.85 ? (1 - easeOut(t / 0.85)) * H * 0.66 : 0;
        var cxp = W / 2;
        var cyp = H * 0.48 + up + Math.sin(t * 2) * 4;
        var w = Math.min(W * 0.62, 220);
        var h = w * 0.66;
        var i;
        /* 信封主体 */
        var gr = cx.createLinearGradient(cxp - w / 2, cyp - h / 2, cxp + w / 2, cyp + h / 2);
        gr.addColorStop(0, '#fff0f6');
        gr.addColorStop(1, '#ffc0d8');
        cx.fillStyle = gr;
        roundRect(cxp - w / 2, cyp - h / 2, w, h, 8);
        cx.fill();
        /* 信封上的折线 */
        cx.strokeStyle = 'rgba(214,60,110,.32)';
        cx.lineWidth = 2;
        cx.beginPath();
        cx.moveTo(cxp - w / 2, cyp + h / 2);
        cx.lineTo(cxp, cyp - h * 0.1);
        cx.lineTo(cxp + w / 2, cyp + h / 2);
        cx.stroke();
        /* 开盖 */
        var open = t > 0.55 ? Math.min(1, (t - 0.55) / 0.35) : 0;
        if (open > 0) {
          cx.save();
          cx.translate(cxp, cyp - h / 2);
          cx.rotate(-open * 0.85);
          cx.fillStyle = 'rgba(255,226,240,.96)';
          cx.beginPath();
          cx.moveTo(-w / 2, 0);
          cx.lineTo(w / 2, 0);
          cx.lineTo(0, -h * 0.78);
          cx.closePath();
          cx.fill();
          cx.restore();
        }
        /* 心 */
        for (i = 0; i < L.p.length; i++) {
          var p = L.p[i];
          if (p.life <= 0) continue;
          cx.globalAlpha = Math.max(0, Math.min(1, p.life / p.max)) * 0.95;
          cx.fillStyle = '#ff5f9e';
          cx.shadowColor = 'rgba(255,95,158,.8)';
          cx.shadowBlur = 14;
          heartPath(p.x, p.y, p.s * 0.72, p.rot);
          cx.shadowBlur = 0;
        }
        cx.globalAlpha = 1;
      }
    }
  };

  function roundRect(x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    cx.beginPath();
    cx.moveTo(x + r, y);
    cx.lineTo(x + w - r, y);
    cx.quadraticCurveTo(x + w, y, x + w, y + r);
    cx.lineTo(x + w, y + h - r);
    cx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    cx.lineTo(x + r, y + h);
    cx.quadraticCurveTo(x, y + h, x, y + h - r);
    cx.lineTo(x, y + r);
    cx.quadraticCurveTo(x, y, x + r, y);
    cx.closePath();
  }

  /* 每帧先压暗一层，让特效亮起来、不跟界面抢 */
  function base() {
    cx.clearRect(0, 0, W, H);
    var gr = cx.createRadialGradient(W / 2, H * 0.4, 0, W / 2, H * 0.4, Math.max(W, H) * 0.82);
    gr.addColorStop(0, 'rgba(12,3,12,.26)');
    gr.addColorStop(1, 'rgba(5,1,7,.66)');
    cx.fillStyle = gr;
    cx.fillRect(0, 0, W, H);
  }

  /* ---------------- 播放控制 ---------------- */

  function ensureFx() {
    if (cv) return true;
    fxBox = document.getElementById('gift-fx');
    cv = document.getElementById('gift-canvas');
    nameBox = document.getElementById('gift-name');
    if (!fxBox || !cv) return false;
    cx = cv.getContext('2d');
    if (!cx) return false;
    nameT = nameBox ? nameBox.querySelector('.gn-t') : null;
    nameS = nameBox ? nameBox.querySelector('.gn-s') : null;
    sizeCanvas();
    window.addEventListener('resize', sizeCanvas);
    return true;
  }

  function stopFx() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    live = null;
    if (cx) cx.clearRect(0, 0, W, H);
    if (fxBox) fxBox.classList.remove('on');
  }

  function play(id) {
    var g = byId(id);
    if (!g || !SCENES[g.id]) return;
    if (!ensureFx()) return;
    if (fxBox.classList.contains('on')) {
      /* 连送时重开一段，不叠加 */
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      if (cx) cx.clearRect(0, 0, W, H);
    }
    sizeCanvas();
    fxBox.classList.add('on');
    live = { g: g, t: 0, p: [] };
    SCENES[g.id].init(live);
    if (nameT) nameT.textContent = g.n;
    if (nameS) nameS.textContent = g.sub;
    if (nameBox) {
      nameBox.classList.remove('show');
      void nameBox.offsetWidth;
      nameBox.classList.add('show');
    }
    lastT = performance.now();
    if (!raf) raf = requestAnimationFrame(frame);
  }

  function frame(now) {
    if (!live) { raf = 0; return; }
    var dt = (now - lastT) / 1000;
    lastT = now;
    if (dt > 0.06) dt = 0.06;
    if (dt < 0) dt = 0;
    live.t += dt;
    var S = SCENES[live.g.id];
    S.step(live, dt);
    if (cx) {
      base();
      S.draw(live);
    }
    if (live.t >= S.dur) { stopFx(); return; }
    raf = requestAnimationFrame(frame);
  }

  /* ---------------- 礼物面板 ---------------- */

  var lastSend = 0;

  function buildGrid() {
    var box = document.getElementById('gift-grid');
    if (!box || box.getAttribute('data-ready')) return;
    box.setAttribute('data-ready', '1');
    for (var i = 0; i < GIFTS.length; i++) {
      (function (g) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'gift-item';
        b.setAttribute('data-id', g.id);
        var e = document.createElement('span');
        e.className = 'gi-e';
        e.textContent = g.e;
        var n = document.createElement('span');
        n.className = 'gi-n';
        n.textContent = g.n;
        b.appendChild(e);
        b.appendChild(n);
        b.addEventListener('click', function () { send(g.id); });
        box.appendChild(b);
      })(GIFTS[i]);
    }
  }

  function openSheet() {
    var sh = document.getElementById('gift-sheet');
    if (!sh) return;
    buildGrid();
    sh.classList.add('on');
  }

  function closeSheet() {
    var sh = document.getElementById('gift-sheet');
    if (sh) sh.classList.remove('on');
  }

  function toggleSheet() {
    var sh = document.getElementById('gift-sheet');
    if (!sh) return;
    if (sh.classList.contains('on')) closeSheet();
    else openSheet();
  }

  /* ---------------- 收发 ---------------- */

  function send(id) {
    var g = byId(id);
    if (!g) return;
    var now = Date.now();
    if (now - lastSend < 450) return;
    lastSend = now;
    if (typeof sendTextPacket !== 'function') { toast('通道还没准备好', 2000); return; }
    if (typeof state === 'undefined' || !state.textReady) {
      toast('还在建立加密通道，等一下再送', 2400);
      return;
    }
    sendTextPacket({ k: 'gift', v: id, ts: now }).then(function (ok) {
      if (!ok) toast('没送出去：加密通道断了', 2600);
    });
    play(id);
    if (typeof pushMessage === 'function') pushMessage('me', '🎁 ' + g.n);
    closeSheet();
  }

  function receive(id) {
    var g = byId(id);
    if (!g) return;
    play(id);
    if (typeof pushMessage === 'function') pushMessage('them', '🎁 ' + g.n);
    if (typeof showTyping === 'function') showTyping(false);
  }

  /* ---------------- 接管文字包：多认一个 gift 类型 ---------------- */
  /* 与 app-audio 里那份解包保持一致，只是多了一个分支 */

  window.onTextPacket = async function (data) {
    if (!(data instanceof ArrayBuffer)) return;
    if (typeof state === 'undefined' || !state.textRecvKey) return;
    var u = new Uint8Array(data);
    if (u.length < 18) return;
    var seq = new DataView(u.buffer, u.byteOffset + 1, 4).getUint32(0);
    if (seq <= state.lastTextSeq) return;
    var iv = u.slice(5, 17);
    var aad = u.slice(0, 5);
    var ct = u.slice(17);
    var plain;
    try {
      plain = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: iv, additionalData: aad }, state.textRecvKey, ct
      );
    } catch (e) { return; }
    state.lastTextSeq = seq;
    var msg;
    try { msg = JSON.parse(dec.decode(plain)); } catch (e) { return; }
    if (msg.k === 'typing') {
      if (typeof showTyping === 'function') showTyping(!!msg.v);
      return;
    }
    if (msg.k === 'msg' && typeof msg.v === 'string') {
      if (typeof showTyping === 'function') showTyping(false);
      if (typeof pushMessage === 'function') pushMessage('them', msg.v);
      return;
    }
    if (msg.k === 'gift' && typeof msg.v === 'string') receive(msg.v);
  };

  /* 离开通话就收掉面板和残留特效 */
  var origShow = window.showScreen;
  if (typeof origShow === 'function') {
    window.showScreen = function (id) {
      if (id !== 's-call') { closeSheet(); stopFx(); }
      return origShow.apply(window, arguments);
    };
  }

  /* ---------------- 绑定 ---------------- */

  function init() {
    buildGrid();
    var btn = document.getElementById('btn-gift');
    if (btn) btn.addEventListener('click', toggleSheet);
    var close = document.getElementById('gift-close');
    if (close) close.addEventListener('click', closeSheet);
    var mask = document.getElementById('gs-mask');
    if (mask) mask.addEventListener('click', closeSheet);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }


  /* 调试/定格用：把某段特效推进到指定秒数并画一帧 */
  function still(id, sec) {
    var g = byId(id);
    if (!g || !SCENES[g.id] || !ensureFx()) return;
    sizeCanvas();
    fxBox.classList.add('on');
    live = { g: g, t: 0, p: [] };
    SCENES[g.id].init(live);
    var st = 1 / 60, i = 0;
    while (live.t < (sec || 1) && i < 900) {
      live.t += st;
      SCENES[g.id].step(live, st);
      i++;
    }
    base();
    SCENES[g.id].draw(live);
    if (nameT) nameT.textContent = g.n;
    if (nameS) nameS.textContent = g.sub;
    if (nameBox) { nameBox.classList.remove('show'); void nameBox.offsetWidth; nameBox.classList.add('show'); }
  }
  window.__hlGift = { play: play, send: send, still: still, list: GIFTS };

})();
