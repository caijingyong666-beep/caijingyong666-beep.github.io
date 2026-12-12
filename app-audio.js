/* =========================================================
   心跳线 · 音频与传输模块
   AudioWorklet / 逐帧加解密 / 声音与文字收发 / 拆线
   ========================================================= */

const WORKLET_SRC = `
class CaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.ratio = Math.max(1, Math.round(sampleRate / 24000));
    this.mute = false;
    this.acc = 0;
    this.cnt = 0;
    this.oi = 0;
    this.buf = new Int16Array(480);
    this.port.onmessage = (e) => {
      const d = e.data;
      if (d && typeof d === 'object' && 'mute' in d) this.mute = !!d.mute;
    };
  }
  process(inputs) {
    const input = inputs[0];
    const ch = input && input[0];
    if (!ch) return true;
    for (let k = 0; k < ch.length; k++) {
      const raw = this.mute ? 0 : ch[k];
      this.acc += raw;
      this.cnt++;
      if (this.cnt >= this.ratio) {
        let s = this.acc / this.cnt;
        this.acc = 0;
        this.cnt = 0;
        if (s > 1) s = 1; else if (s < -1) s = -1;
        this.buf[this.oi++] = s < 0 ? s * 0x8000 : s * 0x7fff;
        if (this.oi >= 480) {
          const copy = this.buf.slice(0);
          this.port.postMessage(copy.buffer, [copy.buffer]);
          this.oi = 0;
        }
      }
    }
    return true;
  }
}
registerProcessor('capture', CaptureProcessor);

class PlaybackProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.ring = new Float32Array(Math.round(sampleRate * 2));
    this.r = 0;
    this.w = 0;
    this.primed = false;
    this.target = Math.round(sampleRate * 0.06);
    this.perOut = Math.max(1, Math.round(sampleRate / 24000));
    this.last = 0;
    this.port.onmessage = (e) => {
      const d = e.data;
      if (d === 'reset') { this.r = 0; this.w = 0; this.primed = false; this.last = 0; return; }
      if (!d || typeof d.length !== 'number') return;
      for (let i = 0; i < d.length; i++) {
        const cur = d[i];
        for (let j = 1; j <= this.perOut; j++) {
          const t = j / this.perOut;
          this.push(this.last + (cur - this.last) * t);
        }
        this.last = cur;
      }
    };
  }
  push(v) {
    this.ring[this.w] = v;
    this.w = (this.w + 1) % this.ring.length;
    if (this.w === this.r) this.r = (this.r + 1) % this.ring.length;
  }
  avail() {
    return (this.w - this.r + this.ring.length) % this.ring.length;
  }
  process(inputs, outputs) {
    const out = outputs[0][0];
    if (!this.primed) {
      if (this.avail() >= this.target) this.primed = true;
      else { out.fill(0); return true; }
    }
    for (let i = 0; i < out.length; i++) {
      if (this.r === this.w) out[i] = 0;
      else { out[i] = this.ring[this.r]; this.r = (this.r + 1) % this.ring.length; }
    }
    const a = this.avail();
    if (a > this.ring.length * 0.6) {
      this.r = (this.r + (a - this.target)) % this.ring.length;
    }
    return true;
  }
}
registerProcessor('playback', PlaybackProcessor);
`;

/* ---------------- 界面状态 ---------------- */

function setLock(kind, text) {
  state.lockKind = kind;
  state.lockText = text;
  if (typeof renderSecurity === "function") renderSecurity();
}

function renderSas(sas) {
  const box = $("#sas");
  if (!box) return;
  box.innerHTML = "";
  for (let i = 0; i < sas.length; i++) {
    const s = document.createElement("span");
    s.textContent = sas[i];
    box.appendChild(s);
  }
  state.verified = false;
  const v = $("#btn-verify");
  if (v) { v.textContent = "核对一致"; v.classList.remove("done"); }
}

function beginTimer() {
  state.startedAt = Date.now();
  clearInterval(state.timerId);
  const tick = () => {
    const t = Math.floor((Date.now() - state.startedAt) / 1000);
    const m = String(Math.floor(t / 60)).padStart(2, "0");
    const s = String(t % 60).padStart(2, "0");
    const el = $("#timer");
    if (el) el.textContent = m + ":" + s;
  };
  tick();
  state.timerId = setInterval(tick, 500);
}

async function reportRoute() {
  if (!state.pc) return;
  try {
    const stats = await state.pc.getStats();
    let pair = null;
    stats.forEach((r) => {
      if (r.type === "candidate-pair" && r.state === "succeeded" && r.nominated) pair = r;
    });
    if (!pair) {
      stats.forEach((r) => {
        if (r.type === "candidate-pair" && r.state === "succeeded" && !pair) pair = r;
      });
    }
    if (!pair) return;
    const local = stats.get(pair.localCandidateId);
    const remote = stats.get(pair.remoteCandidateId);
    const types = [local && local.candidateType, remote && remote.candidateType].filter(Boolean);
    let label = "";
    if (types.indexOf("relay") >= 0) label = "中继（内容仍加密）";
    else if (types.indexOf("srflx") >= 0 || types.indexOf("prflx") >= 0) label = "公网直连";
    else if (types.indexOf("host") >= 0) label = "局域网直连";
    if (label) {
      state.route = label;
      if (typeof renderSecurity === "function") renderSecurity();
    }
  } catch (e) {}
}

/* 路径会随时间收敛：ICE 收完候选后可能从本地直连升级到 NAT 穿透，
   所以要在连接后多复查几次，避免两端看到不一样的标签 */
function scheduleRouteChecks(sess) {
  [0, 1200, 3200, 6500, 11000].forEach((d) => {
    setTimeout(() => { if (sess === state.session) reportRoute(); }, d);
  });
}

/* ---------------- 数据通道 ---------------- */

function bindDC(dc, sess) {
  state.dc = dc;
  dc.binaryType = "arraybuffer";

  dc.onopen = async () => {
    if (sess !== state.session) return;
    showScreen("s-call");
    setLock("", "正在建立加密…");
    let sas;
    try {
      sas = await ensureKeys();
    } catch (e) {
      toast("密钥协商失败：" + e.message, 4000);
      return;
    }
    if (sess !== state.session) return;
    renderSas(sas);
    setLock("ok", "已加密 · 点对点");
    $("#orb").classList.remove("connecting");

    try {
      await startAudio();
      if (sess !== state.session) return;
      beginTimer();
      $("#call-hint").textContent = "核对安全码，或直接开始说话";
      scheduleRouteChecks(sess);
    } catch (e) {
      console.error(e);
      setLock("warn", "麦克风不可用");
      $("#call-hint").textContent = "无法打开麦克风：" + (e.message || "请检查浏览器权限") + "，可以先打字";
      toast("麦克风被拒绝，可以先改用文字聊天", 4200);
      beginTimer();
      scheduleRouteChecks(sess);
    }
  };

  dc.onmessage = (e) => onPacket(e.data);
  dc.onclose = () => {
    if (sess !== state.session) return;
    toast("连接已断开");
    teardown(true);
  };
}

function bindTextDC(dc, sess) {
  state.dcText = dc;
  dc.binaryType = "arraybuffer";

  dc.onopen = async () => {
    if (sess !== state.session) return;
    try {
      await ensureKeys();
    } catch (e) { return; }
    if (sess !== state.session) return;
    state.textReady = true;
    if (typeof renderSecurity === "function") renderSecurity();
  };

  dc.onmessage = (e) => onTextPacket(e.data);
  dc.onclose = () => {
    state.textReady = false;
  };
}

function sendCtrl(obj) {
  const dc = state.dc;
  if (!dc || dc.readyState !== "open") return;
  const body = enc.encode(JSON.stringify(obj));
  const full = new Uint8Array(1 + body.length);
  full[0] = TYPE_CTRL;
  full.set(body, 1);
  try { dc.send(full.buffer); } catch (e) {}
}

async function onPacket(data) {
  if (!(data instanceof ArrayBuffer)) return;
  const u = new Uint8Array(data);
  if (u.length < 6) return;

  if (u[0] === TYPE_CTRL) {
    try {
      const msg = JSON.parse(dec.decode(u.subarray(1)));
      if (msg.t === "bye") { toast("对方已挂断"); teardown(true); }
    } catch (e) {}
    return;
  }

  if (u[0] !== TYPE_AUDIO || !state.recvKey) return;

  const seq = new DataView(u.buffer, u.byteOffset + 1, 4).getUint32(0);
  if (seq <= state.lastRecvSeq) return;

  const iv = u.slice(5, 17);
  const aad = u.slice(0, 5);
  const ct = u.slice(17);

  let plain;
  try {
    plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv, additionalData: aad }, state.recvKey, ct
    );
  } catch (e) {
    state.decryptFails++;
    if (state.decryptFails === 20) {
      setLock("warn", "解密失败 · 口令不一致");
      $("#call-hint").textContent = "两边口令不一样，声音解不开。挂断后用同一个口令重试。";
    }
    return;
  }
  state.decryptFails = 0;
  state.lastRecvSeq = seq;

  const pcm = new Int16Array(plain);
  const f = new Float32Array(pcm.length);
  for (let i = 0; i < pcm.length; i++) f[i] = pcm[i] / 32768;
  if (state.playNode) state.playNode.port.postMessage(f);
}

async function sendAudio(pcmBuffer) {
  const dc = state.dc;
  if (!dc || dc.readyState !== "open" || !state.sendKey) return;
  if (dc.bufferedAmount > 240000) return;

  const seq = state.seq++;
  const head = new Uint8Array(5);
  head[0] = TYPE_AUDIO;
  new DataView(head.buffer).setUint32(1, seq >>> 0);

  const iv = new Uint8Array(12);
  iv.set(state.ivPrefix, 0);
  const dv = new DataView(iv.buffer);
  dv.setUint32(4, Math.floor(seq / 4294967296));
  dv.setUint32(8, seq >>> 0);

  let ct;
  try {
    ct = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv, additionalData: head }, state.sendKey, pcmBuffer
    );
  } catch (e) { return; }

  const out = new Uint8Array(5 + 12 + ct.byteLength);
  out.set(head, 0);
  out.set(iv, 5);
  out.set(new Uint8Array(ct), 17);
  try { dc.send(out.buffer); } catch (e) {}
}

/* ---------------- 文字通道 ---------------- */

async function sendTextPacket(obj) {
  const dc = state.dcText;
  if (!dc || dc.readyState !== "open") return false;
  if (!state.textSendKey) {
    try { await ensureKeys(); } catch (e) { return false; }
  }
  if (!state.textSendKey) return false;

  const seq = state.textSeq++;
  const head = new Uint8Array(5);
  head[0] = TYPE_TEXT;
  new DataView(head.buffer).setUint32(1, seq >>> 0);

  const iv = new Uint8Array(12);
  iv.set(state.textIvPrefix, 0);
  const dv = new DataView(iv.buffer);
  dv.setUint32(4, Math.floor(seq / 4294967296));
  dv.setUint32(8, seq >>> 0);

  const body = enc.encode(JSON.stringify(obj));
  let ct;
  try {
    ct = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv, additionalData: head }, state.textSendKey, body
    );
  } catch (e) { return false; }

  const out = new Uint8Array(5 + 12 + ct.byteLength);
  out.set(head, 0);
  out.set(iv, 5);
  out.set(new Uint8Array(ct), 17);
  try { dc.send(out.buffer); return true; } catch (e) { return false; }
}

async function onTextPacket(data) {
  if (!(data instanceof ArrayBuffer)) return;
  const u = new Uint8Array(data);
  if (u.length < 18 || !state.textRecvKey) return;

  const seq = new DataView(u.buffer, u.byteOffset + 1, 4).getUint32(0);
  if (seq <= state.lastTextSeq) return;

  const iv = u.slice(5, 17);
  const aad = u.slice(0, 5);
  const ct = u.slice(17);

  let plain;
  try {
    plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv, additionalData: aad }, state.textRecvKey, ct
    );
  } catch (e) { return; }
  state.lastTextSeq = seq;

  let msg;
  try { msg = JSON.parse(dec.decode(plain)); } catch (e) { return; }

  if (msg.k === "typing") {
    if (typeof showTyping === "function") showTyping(!!msg.v);
    return;
  }
  if (msg.k === "msg" && typeof msg.v === "string") {
    if (typeof showTyping === "function") showTyping(false);
    if (typeof pushMessage === "function") pushMessage("them", msg.v);
  }
}

/* ---------------- 音频管线 ---------------- */

async function startAudio() {
  if (state.audioCtx) return Promise.resolve();

  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
      channelCount: 1,
    },
    video: false,
  });
  state.micStream = stream;

  const ctx = primedCtx || new AudioContext({ sampleRate: 48000, latencyHint: "interactive" });
  primedCtx = null;
  if (ctx.state === "suspended") await ctx.resume();
  state.audioCtx = ctx;

  const url = URL.createObjectURL(new Blob([WORKLET_SRC], { type: "application/javascript" }));
  await ctx.audioWorklet.addModule(url);

  const src = ctx.createMediaStreamSource(stream);
  const cap = new AudioWorkletNode(ctx, "capture", {
    numberOfInputs: 1,
    numberOfOutputs: 1,
    outputChannelCount: [1],
  });
  const silencer = ctx.createGain();
  silencer.gain.value = 0;
  src.connect(cap);
  cap.connect(silencer);
  silencer.connect(ctx.destination);
  cap.port.onmessage = (e) => sendAudio(e.data);
  state.capNode = cap;

  const play = new AudioWorkletNode(ctx, "playback", {
    numberOfInputs: 0,
    numberOfOutputs: 1,
    outputChannelCount: [1],
  });
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 512;
  play.connect(analyser);
  analyser.connect(ctx.destination);
  state.playNode = play;
  state.analyser = analyser;

  state.ivPrefix = crypto.getRandomValues(new Uint8Array(4));
  startMeter();
}

function startMeter() {
  const buf = new Uint8Array(512);
  const orb = $("#orb");
  const loop = () => {
    if (!state.analyser) return;
    try {
      state.analyser.getByteTimeDomainData(buf);
      let sum = 0;
      for (let i = 0; i < buf.length; i++) {
        const v = (buf[i] - 128) / 128;
        sum += v * v;
      }
      const rms = Math.sqrt(sum / buf.length);
      orb.style.setProperty("--level", Math.min(1, rms * 5.5).toFixed(3));
    } catch (e) {}
    state.rafId = requestAnimationFrame(loop);
  };
  loop();
}

/* ---------------- 拆线 ---------------- */

function teardown(goHome) {
  const dc = state.dc;
  const dcT = state.dcText;
  const pc = state.pc;
  state.dc = null;
  state.dcText = null;
  state.pc = null;

  if (dc) { dc.onopen = null; dc.onmessage = null; dc.onclose = null; }
  if (dcT) { dcT.onopen = null; dcT.onmessage = null; dcT.onclose = null; }
  if (pc) { pc.onconnectionstatechange = null; pc.ondatachannel = null; }

  clearInterval(state.timerId);
  state.timerId = null;
  if (state.rafId) cancelAnimationFrame(state.rafId);
  state.rafId = null;
  clearTimeout(state.typingTimer);
  state.typingTimer = null;

  try { state.micStream && state.micStream.getTracks().forEach((t) => t.stop()); } catch (e) {}
  try { state.playNode && state.playNode.port.postMessage("reset"); } catch (e) {}
  try { state.audioCtx && state.audioCtx.close(); } catch (e) {}
  try { dc && dc.close(); } catch (e) {}
  try { dcT && dcT.close(); } catch (e) {}
  try { pc && pc.close(); } catch (e) {}
  try { if (primedCtx) { primedCtx.close(); primedCtx = null; } } catch (e) {}

  keyPromise = null;
  state.audioCtx = null;
  state.micStream = null;
  state.capNode = null;
  state.playNode = null;
  state.analyser = null;
  state.sendKey = null;
  state.recvKey = null;
  state.textSendKey = null;
  state.textRecvKey = null;
  state.ivPrefix = null;
  state.textIvPrefix = null;
  state.peerPub = null;
  state.kp = null;
  state.role = null;
  state.outCode = "";
  state.seq = 0;
  state.lastRecvSeq = -1;
  state.textSeq = 0;
  state.lastTextSeq = -1;
  state.decryptFails = 0;
  state.muted = false;
  state.sas = "";
  state.verified = false;
  state.chatOpen = false;
  state.unread = 0;
  state.textReady = false;
  state.session = nextSession();

  const orb = $("#orb");
  if (orb) { orb.style.setProperty("--level", 0); orb.classList.add("connecting"); }
  const timer = $("#timer");
  if (timer) timer.textContent = "00:00";
  state.route = "线路探测中";
  setLock("", "正在建立连接");

  const muteBtn = $("#btn-mute");
  if (muteBtn) muteBtn.classList.remove("off");
  const chatBtn = $("#btn-chat");
  if (chatBtn) chatBtn.classList.remove("active", "has-dot");
  const sCall = $("#s-call");
  if (sCall) sCall.classList.remove("chat-open");
  const vbtn = $("#btn-verify");
  if (vbtn) { vbtn.textContent = "核对一致"; vbtn.classList.remove("done"); }

  const hint = $("#call-hint");
  if (hint) hint.textContent = "等对方接起后会自动开始计时";

  if (typeof clearChat === "function") clearChat();
  if (typeof showTyping === "function") showTyping(false);
  renderSas("——————");

  if (goHome) showScreen("s-home");
}
