/* 휴대폰을 컨트롤러로 — 게임 페이지 쪽 공용 (2027-01-02, 소파·시지프스)
   게임 페이지 <head>에 PeerJS·qrcode-generator 다음으로
     <script src="../phone-controller/host.js" data-game="sofa" data-canvas="#canvas"></script>
   왼쪽 아래 '모바일 컨트롤러' → QR → 휴대폰이 그 게임 폴더의 controller/?id=코드 를 열면 WebRTC(PeerJS)로 연결.
   휴대폰이 보내는 것: "kd:ArrowLeft"(누름) · "ku:ArrowLeft"(뗌) · "tap:Space"(눌렀다 뗌)
   → 게임 캔버스에 키보드 이벤트로 넣음. 게임은 키보드로 한 것과 똑같이 받음(게임 파일은 안 고침).
   별똥별은 센서 값을 그대로 넘겨야 해서 따로(stargaze/controller/host.js). */
(function () {
  const me = document.currentScript;
  const GAME = me.dataset.game;
  const CANVAS = me.dataset.canvas || "canvas";

  // 휴대폰 자체에서 게임을 열었을 땐 버튼 안 보임
  if (matchMedia("(pointer: coarse)").matches && !matchMedia("(pointer: fine)").matches) return;

  const KEYS = {
    ArrowLeft: ["ArrowLeft", 37], ArrowRight: ["ArrowRight", 39], ArrowUp: ["ArrowUp", 38], ArrowDown: ["ArrowDown", 40],
    Space: [" ", 32], KeyF: ["f", 70], Enter: ["Enter", 13]
  };
  const held = new Set();
  function key(type, code) {
    const k = KEYS[code];
    if (!k) return;
    const c = document.querySelector(CANVAS);
    const ev = new KeyboardEvent(type, { key: k[0], code: code, bubbles: true, cancelable: true });
    Object.defineProperty(ev, "keyCode", { get: () => k[1] });
    Object.defineProperty(ev, "which", { get: () => k[1] });
    (c || window).dispatchEvent(ev);
    if (type === "keydown") held.add(code); else held.delete(code);
  }
  const releaseAll = () => [...held].forEach(code => key("keyup", code));
  function onData(d) {
    if (typeof d !== "string") return;
    const i = d.indexOf(":"), cmd = d.slice(0, i), code = d.slice(i + 1);
    if (cmd === "kd") { if (!held.has(code)) key("keydown", code); }
    else if (cmd === "ku") key("keyup", code);
    else if (cmd === "tap") { key("keydown", code); setTimeout(() => key("keyup", code), 50); }
  }

  const css = document.createElement("style");
  css.textContent = `
  .ph-ctl{position:fixed;left:14px;bottom:14px;z-index:2147483000;font:13px/1.4 -apple-system,"Apple SD Gothic Neo","Pretendard",sans-serif;color:#fff}
  .ph-ctl button{font:inherit;color:#fff;background:rgba(20,20,24,.72);border:1px solid rgba(255,255,255,.28);border-radius:999px;padding:7px 13px;cursor:pointer;backdrop-filter:blur(6px)}
  .ph-ctl button:hover{background:rgba(51,102,255,.55)}
  .ph-ctl .box{display:none;margin-bottom:10px;padding:14px;width:220px;background:rgba(14,14,18,.9);border:1px solid rgba(255,255,255,.22);border-radius:14px;backdrop-filter:blur(8px)}
  .ph-ctl.open .box{display:block}
  .ph-ctl .qr{background:#fff;border-radius:8px;padding:8px;line-height:0}
  .ph-ctl .qr img{width:100%;height:auto;image-rendering:pixelated}
  .ph-ctl .qr.wait{height:204px;display:flex;align-items:center;justify-content:center;color:#333;line-height:1.4}
  .ph-ctl p{margin:10px 0 0;color:rgba(255,255,255,.82)}
  .ph-ctl .code{font-family:ui-monospace,Menlo,monospace;letter-spacing:.12em;color:#fff}
  .ph-ctl .x{float:right;padding:0 6px;border:0;background:none;font-size:16px;line-height:1}`;
  document.head.appendChild(css);

  const wrap = document.createElement("div");
  wrap.className = "ph-ctl";
  wrap.innerHTML = `<div class="box"><button class="x" aria-label="닫기">×</button><div class="qr wait">연결 준비 중…</div>
    <p>휴대폰 카메라로 찍으세요.<br>같은 와이파이가 아니어도 돼요.</p><p>코드 <span class="code"></span></p></div>
    <button class="tg">📱 모바일 컨트롤러</button>`;
  const qrEl = wrap.querySelector(".qr"), tg = wrap.querySelector(".tg"), codeEl = wrap.querySelector(".code");
  const add = () => document.body.appendChild(wrap);
  document.body ? add() : addEventListener("DOMContentLoaded", add);

  let peer = null, conn = null, code = "";
  const focusGame = () => { const c = document.querySelector(CANVAS); if (c) c.focus(); };
  const label = () => { tg.textContent = conn && conn.open ? "📱 모바일 컨트롤러 연결됨" : "📱 모바일 컨트롤러"; };

  function makeCode() {
    const abc = "abcdefghjkmnpqrstuvwxyz23456789";
    let s = "";
    for (let i = 0; i < 6; i++) s += abc[Math.floor(Math.random() * abc.length)];
    return s;
  }
  function showQR() {
    const url = new URL("controller/?id=" + code, location.href).href;
    const q = qrcode(0, "M");
    q.addData(url);
    q.make();
    qrEl.classList.remove("wait");
    qrEl.innerHTML = q.createImgTag(6, 0);
    qrEl.querySelector("img").alt = url;
    codeEl.textContent = code;
  }
  function start() {
    if (peer || typeof Peer === "undefined") {
      if (typeof Peer === "undefined") qrEl.textContent = "연결 도구를 못 불러왔어요 (인터넷 확인)";
      return;
    }
    code = makeCode();
    peer = new Peer("wp-" + GAME + "-" + code, { debug: 0 });
    peer.on("open", showQR);
    peer.on("connection", c => {
      if (conn) try { conn.close(); } catch (e) {}
      conn = c;
      c.on("open", () => { label(); wrap.classList.remove("open"); focusGame(); });
      c.on("data", onData);
      c.on("close", () => { if (conn === c) { conn = null; releaseAll(); } label(); });
    });
    peer.on("disconnected", () => { try { peer.reconnect(); } catch (e) {} });
    peer.on("error", e => {
      if (e.type === "unavailable-id") { peer.destroy(); peer = null; start(); return; }   // 코드가 겹치면 새 코드
      if (!conn) qrEl.textContent = "연결 오류: " + e.type;
    });
  }

  // 버튼이 키보드 포커스를 잡지 않게 — 잡고 있으면 게임 중 스페이스·엔터가 버튼을 눌러 창이 열림
  wrap.querySelectorAll("button").forEach(b => {
    b.tabIndex = -1;
    b.addEventListener("mousedown", e => e.preventDefault());
  });
  tg.addEventListener("click", e => {
    if (e.detail === 0) return;
    wrap.classList.toggle("open");
    if (wrap.classList.contains("open")) start();
    focusGame();
  });
  wrap.querySelector(".x").addEventListener("click", () => { wrap.classList.remove("open"); focusGame(); });
})();
