/* =========================================================
   心跳线 · 流程与界面模块
   发起 / 加入 / 安全徽章 / 文字聊天 / 启动
   ========================================================= */

/* ---------------- 安全徽章 ---------------- */

function renderSecurity() {
  const bar = $("#secbar");
  if (!bar) return;
  const items = [];

  items.push([state.lockKind || "", state.lockText]);
  if (state.lockKind === "ok") items.push(["ok", "AES-256-GCM 逐帧加密"]);
  items.push(["", state.route]);

  const stunOn = !$("#stun") || $("#stun").checked;
  items.push([stunOn ? "" : "ok", stunOn ? "STUN 仅探测地址" : "无外部网络请求"]);
  items.push(["", "零服务器"]);
  items.push(["", "无第三方脚本"]);
  items.push([state.verified ? "ok" : "warn", state.verified ? "安全码已核对" : "安全码待核对"]);
  if (state.textReady) items.push(["ok", "文字通道已加密"]);

  bar.innerHTML = "";
  items.forEach((pair, i) => {
    const span = document.createElement("span");
    span.className = "badge" + (pair[0] ? " " + pair[0] : "");
    span.textContent = pair[1];
    span.style.animationDelay = (i * 45) + "ms";
    bar.appendChild(span);
  });
}

function markStep(n) {
  for (let i = 1; i <= 3; i++) {
    const el = $("#step" + i);
    if (!el) continue;
    el.classList.toggle("active", i === n);
    el.classList.toggle("done", i < n);
  }
}

/* ---------------- 聊天 ---------------- */

function updateChatDot() {
  const btn = $("#btn-chat");
  const dot = $("#chat-dot");
  if (!btn || !dot) return;
  if (state.unread > 0) {
    dot.textContent = state.unread > 9 ? "9+" : String(state.unread);
    btn.classList.add("has-dot");
  } else {
    btn.classList.remove("has-dot");
  }
}

function pushMessage(who, text) {
  const box = $("#msgs");
  if (!box) return;
  const row = document.createElement("div");
  row.className = "msg " + (who === "me" ? "me" : "them");
  const bubble = document.createElement("div");
  bubble.className = "bubble";
  bubble.textContent = text;
  const stamp = document.createElement("span");
  stamp.className = "t";
  stamp.textContent = new Date().toTimeString().slice(0, 5);
  if (who === "me") { row.appendChild(stamp); row.appendChild(bubble); }
  else { row.appendChild(bubble); row.appendChild(stamp); }
  box.appendChild(row);
  box.scrollTop = box.scrollHeight;

  if (who === "them" && !state.chatOpen) {
    state.unread++;
    updateChatDot();
  }
}

function clearChat() {
  const box = $("#msgs");
  if (box) box.innerHTML = "";
  state.unread = 0;
  updateChatDot();
}

function showTyping(on) {
  const el = $("#typing");
  if (!el) return;
  el.classList.toggle("on", !!on);
  clearTimeout(state.typingTimer);
  if (on) {
    state.typingTimer = setTimeout(() => el.classList.remove("on"), 2600);
  }
}

function toggleChat(force) {
  const next = typeof force === "boolean" ? force : !state.chatOpen;
  state.chatOpen = next;
  const sCall = $("#s-call");
  if (sCall) sCall.classList.toggle("chat-open", next);
  const btn = $("#btn-chat");
  if (btn) btn.classList.toggle("active", next);
  if (next) {
    state.unread = 0;
    updateChatDot();
    const box = $("#msgs");
    if (box) box.scrollTop = box.scrollHeight;
    setTimeout(() => { const inp = $("#msg-in"); if (inp) inp.focus(); }, 280);
  }
}

async function doSend() {
  const inp = $("#msg-in");
  if (!inp) return;
  const text = inp.value.trim();
  if (!text) return;
  inp.value = "";
  pushMessage("me", text);
  const ok = await sendTextPacket({ k: "msg", v: text, ts: Date.now() });
  if (!ok) toast("没发出去：加密通道还没就绪", 2800);
  sendTextPacket({ k: "typing", v: false });
}

/* ---------------- 发起方 ---------------- */

async function hostStart() {
  const psk = $("#psk").value.trim();
  if (psk.length < 4) return toast("口令至少 4 个字符，最好是一句只有你们懂的话");
  localStorage.setItem("heartline.psk", psk);
  primeAudio();

  teardown(false);
  const sess = state.session;

  showScreen("s-signal");
  markStep(1);
  $("#sig-title").textContent = "发起通话";
  $("#sig-out-box").style.display = "";
  $("#sig-in-box").style.display = "";
  $("#sig-out").value = "正在生成邀请…";
  $("#sig-out-hint").textContent = "把下面这段发给 TA。它只是连接信息，不含任何声音。";
  $("#sig-in-hint").textContent = "TA 回给你一段之后，粘贴到这里：";
  $("#sig-in").value = "";

  try {
    state.role = "host";
    state.psk = psk;
    state.kp = await genKeyPair();
    if (sess !== state.session) return;

    const pc = createPC(sess);
    state.pc = pc;

    const dc = pc.createDataChannel("hl", { ordered: false, maxRetransmits: 0 });
    bindDC(dc, sess);
    const dcT = pc.createDataChannel("hl-txt", { ordered: true });
    bindTextDC(dcT, sess);

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await waitIce(pc, 2800);
    if (sess !== state.session) return;

    const pack = {
      v: 1,
      k: "o",
      sdp: pc.localDescription.sdp,
      pub: b64u.enc(await exportPub(state.kp)),
    };
    state.outCode = encodePack(pack);

    const isFile = location.protocol === "file:";
    if (!isFile) {
      $("#sig-out").value = location.origin + location.pathname + location.search + "#" + state.outCode;
      $("#sig-out-hint").textContent = "把下面这个链接发给 TA，TA 打开就能接上：";
      $("#btn-copy-link").style.display = "";
    } else {
      $("#sig-out").value = state.outCode;
      $("#sig-out-hint").textContent = "把下面这段发给 TA（本地文件模式没法分享链接）：";
      $("#btn-copy-link").style.display = "none";
    }
    markStep(2);
    toast("邀请已生成，发给 TA");
  } catch (e) {
    console.error(e);
    toast("生成邀请失败：" + e.message, 4200);
  }
}

async function hostAcceptAnswer(code) {
  const sess = state.session;
  try {
    const pack = decodePack(code);
    if (pack.k !== "a") throw new Error("这看起来不是对方的回信");
    state.peerPub = b64u.dec(pack.pub);
    await state.pc.setRemoteDescription({ type: "answer", sdp: pack.sdp });
    if (sess !== state.session) return;
    markStep(3);
    showScreen("s-call");
    setLock("", "正在握手…");
    $("#call-hint").textContent = "正在建立点对点通道…";
  } catch (e) {
    console.error(e);
    toast("连接失败：" + e.message, 4200);
  }
}

/* ---------------- 加入方 ---------------- */

async function guestJoin(code) {
  const psk = $("#psk").value.trim();
  if (psk.length < 4) return toast("请先填一个和对方完全一样的口令");
  localStorage.setItem("heartline.psk", psk);
  primeAudio();

  teardown(false);
  const sess = state.session;

  showScreen("s-signal");
  markStep(2);
  $("#sig-title").textContent = "加入通话";
  $("#sig-out-box").style.display = "none";
  $("#sig-in-box").style.display = "";
  $("#sig-in-hint").textContent = "邀请码已识别，点下面按钮生成回信：";
  $("#sig-in").value = code;

  try {
    const pack = decodePack(code);
    if (pack.k !== "o") throw new Error("这不是邀请码");

    state.role = "guest";
    state.psk = psk;
    state.kp = await genKeyPair();
    state.peerPub = b64u.dec(pack.pub);
    if (sess !== state.session) return;

    const pc = createPC(sess);
    state.pc = pc;
    pc.ondatachannel = (e) => {
      if (sess !== state.session) return;
      if (e.channel.label === "hl-txt") bindTextDC(e.channel, sess);
      else bindDC(e.channel, sess);
    };

    await pc.setRemoteDescription({ type: "offer", sdp: pack.sdp });
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    await waitIce(pc, 2800);
    if (sess !== state.session) return;

    const out = {
      v: 1,
      k: "a",
      sdp: pc.localDescription.sdp,
      pub: b64u.enc(await exportPub(state.kp)),
    };
    state.outCode = encodePack(out);

    $("#sig-out-box").style.display = "";
    $("#btn-copy-link").style.display = "none";
    $("#sig-out-hint").textContent = "把下面这段回给对方，他粘贴进去就通了：";
    $("#sig-out").value = state.outCode;
    $("#sig-in-hint").textContent = "回信已生成。发出去后等他粘贴，接通会自动跳转。";
    markStep(3);

    toast("回信已生成，发给 TA");
  } catch (e) {
    console.error(e);
    toast("加入失败：" + e.message, 4200);
    teardown(true);
  }
}

/* ---------------- 复制 ---------------- */

async function copyText(text, okMsg) {
  if (!text) return toast("还没有内容可以复制");
  try {
    await navigator.clipboard.writeText(text);
    toast(okMsg || "已复制");
  } catch (e) {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.cssText = "position:fixed;left:-9999px;top:0";
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand("copy");
      toast(okMsg || "已复制");
    } catch (err) {
      toast("复制失败，请长按手动选择");
    }
    ta.remove();
  }
}

/* ---------------- 事件 ---------------- */

$("#eye").addEventListener("click", () => {
  const el = $("#psk");
  el.type = el.type === "password" ? "text" : "password";
});

$("#btn-host").addEventListener("click", hostStart);

$("#btn-join").addEventListener("click", () => {
  const psk = $("#psk").value.trim();
  if (psk.length < 4) return toast("请先填一个和对方完全一样的口令");
  primeAudio();
  teardown(false);
  showScreen("s-signal");
  markStep(1);
  $("#sig-title").textContent = "加入通话";
  $("#sig-out-box").style.display = "none";
  $("#sig-in-box").style.display = "";
  $("#sig-in-hint").textContent = "把对方发来的邀请粘贴到这里：";
  $("#sig-in").value = "";
  setTimeout(() => $("#sig-in").focus(), 260);
});

$("#btn-connect").addEventListener("click", async () => {
  const code = $("#sig-in").value.trim();
  if (!code) return toast("先粘贴对方发来的那段内容");
  const btn = $("#btn-connect");
  btn.disabled = true;
  try {
    if (state.role === "host" && state.pc) await hostAcceptAnswer(code);
    else await guestJoin(code);
  } finally {
    btn.disabled = false;
  }
});

$("#btn-copy-link").addEventListener("click", async () => {
  const v = $("#sig-out").value;
  if (!v) return toast("还没有内容可以复制");
  if (navigator.share && window.isSecureContext && /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent)) {
    try {
      await navigator.share({ title: "心跳线", text: "点开就能和我通话", url: v });
      return;
    } catch (e) {
      if (e && e.name === "AbortError") return;
    }
  }
  copyText(v, "链接已复制，发给 TA 就行");
});

$("#btn-copy-code").addEventListener("click", () => {
  copyText($("#sig-out").value, "已复制，发给 TA 就行");
});

$("#btn-back").addEventListener("click", () => {
  teardown(true);
});

$("#btn-mute").addEventListener("click", () => {
  state.muted = !state.muted;
  $("#btn-mute").classList.toggle("off", state.muted);
  if (state.capNode) state.capNode.port.postMessage({ mute: state.muted });
  toast(state.muted ? "已静音，你的声音不会传出去" : "已取消静音", 1600);
});

$("#btn-chat").addEventListener("click", () => toggleChat());

$("#btn-send").addEventListener("click", doSend);

$("#msg-in").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.isComposing) {
    e.preventDefault();
    doSend();
  }
});

let typingSentAt = 0;
$("#msg-in").addEventListener("input", () => {
  const now = Date.now();
  if (now - typingSentAt > 1500) {
    typingSentAt = now;
    sendTextPacket({ k: "typing", v: true });
  }
});

$("#btn-verify").addEventListener("click", () => {
  state.verified = true;
  const b = $("#btn-verify");
  b.textContent = "已核对";
  b.classList.add("done");
  renderSecurity();
  toast("安全码已核对", 1600);
});

$("#stun").addEventListener("change", renderSecurity);

$("#btn-hang").addEventListener("click", () => {
  if (state.dc && state.dc.readyState === "open") sendCtrl({ t: "bye" });
  teardown(true);
  toast("通话已结束", 1600);
});

window.addEventListener("beforeunload", () => {
  if (state.dc && state.dc.readyState === "open") sendCtrl({ t: "bye" });
});

/* ---------------- 启动 ---------------- */

window.__hl = function () {
  return {
    role: state.role,
    connected: !!(state.dc && state.dc.readyState === "open"),
    textChannel: state.dcText ? state.dcText.readyState : null,
    keysReady: !!(state.sendKey && state.textSendKey),
    sentFrames: state.seq,
    recvFrames: state.lastRecvSeq,
    decryptFails: state.decryptFails,
    mic: !!state.micStream,
    audioState: state.audioCtx ? state.audioCtx.state : null,
    sampleRate: state.audioCtx ? state.audioCtx.sampleRate : null,
    route: state.route,
    sas: state.sas,
    verified: state.verified,
    chatOpen: state.chatOpen,
  };
};

function boot() {
  state.session = nextSession();
  renderSecurity();

  const saved = localStorage.getItem("heartline.psk");
  if (saved) $("#psk").value = saved;

  const hash = decodeURIComponent((location.hash || "").replace(/^#/, "")).trim();
  if (hash && hash.lastIndexOf("HL1") >= 0) {
    state.pendingCode = hash;
    showScreen("s-home");
    const psk = $("#psk").value.trim();
    if (psk.length >= 4) {
      toast("邀请已识别，正在接通…", 1800);
      setTimeout(() => {
        primeAudio();
        guestJoin(hash);
      }, 400);
    } else {
      toast("先填口令（要和对方一样），再点「加入通话」", 4200);
      $("#psk").focus();
      $("#btn-join").addEventListener(
        "click",
        () => {
          const v = $("#psk").value.trim();
          if (v.length >= 4 && state.pendingCode) {
            guestJoin(state.pendingCode);
            state.pendingCode = null;
          }
        },
        { once: false }
      );
    }
  }

  if (!window.isSecureContext) {
    console.warn("非安全上下文：麦克风可能被拒绝，请用 http://localhost 或 https 打开");
  }

  if (/[?&]debug=1/.test(location.search)) {
    setInterval(() => {
      document.documentElement.dataset.hl = JSON.stringify({
        role: state.role,
        connected: !!(state.dc && state.dc.readyState === "open"),
        text: state.dcText ? state.dcText.readyState : null,
        sent: state.seq,
        recv: state.lastRecvSeq,
        fails: state.decryptFails,
        mic: !!state.micStream,
        ctx: state.audioCtx ? state.audioCtx.state : null,
        sr: state.audioCtx ? state.audioCtx.sampleRate : null,
        level: $("#orb").style.getPropertyValue("--level"),
      });
    }, 800);
  }
}

boot();
