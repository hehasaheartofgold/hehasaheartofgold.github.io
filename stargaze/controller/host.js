/* 별똥별 — 휴대폰을 컨트롤러로 (2027-01-02)
   게임 페이지(stargaze/index.html)에 붙는 쪽. 고도 웹 내보내기 설정(head_include)이 이 파일을 불러옴.
   왼쪽 아래 '모바일 컨트롤러' 버튼 → QR → 휴대폰이 controller/?id=... 를 열면 WebRTC(PeerJS)로 바로 연결.
   휴대폰이 보내는 줄(장갑 센서와 같은 "버튼,ax,ay,az,gx,gy,gz")은 window.__sgPull() 로 고도(sensor.gd)가 가져감.
   처음 연결을 이어 주는 데만 PeerJS 무료 중계(0.peerjs.com)를 쓰고, 그다음엔 기기끼리 바로 주고받음. */
(function () {
  const queue = [];
  window.__sgPull = function () {
    if (!queue.length) return "";
    const s = queue.join("\n");
    queue.length = 0;
    return s;
  };

  // 휴대폰 자체에서 게임을 열었을 땐 버튼 안 보임
  if (matchMedia("(pointer: coarse)").matches && !matchMedia("(pointer: fine)").matches) return;

  const css = document.createElement("style");
  css.textContent = `
  .sg-ph{position:fixed;left:14px;bottom:14px;z-index:20;font:13px/1.4 -apple-system,"Apple SD Gothic Neo","Pretendard",sans-serif;color:#fff}
  .sg-ph button{font:inherit;color:#fff;background:rgba(20,24,48,.72);border:1px solid rgba(255,255,255,.28);border-radius:999px;padding:7px 13px;cursor:pointer;backdrop-filter:blur(6px)}
  .sg-ph button:hover{background:rgba(51,102,255,.55)}
  .sg-ph .box{display:none;margin-bottom:10px;padding:14px;width:220px;background:rgba(10,12,28,.9);border:1px solid rgba(255,255,255,.22);border-radius:14px;backdrop-filter:blur(8px)}
  .sg-ph.open .box{display:block}
  .sg-ph .qr{background:#fff;border-radius:8px;padding:8px;line-height:0}
  .sg-ph .qr img{width:100%;height:auto;image-rendering:pixelated}
  .sg-ph .qr.wait{height:204px;display:flex;align-items:center;justify-content:center;color:#333;line-height:1.4}
  .sg-ph p{margin:10px 0 0;color:rgba(255,255,255,.82)}
  .sg-ph .code{font-family:ui-monospace,Menlo,monospace;letter-spacing:.12em;color:#fff}
  .sg-ph .x{float:right;padding:0 6px;border:0;background:none;font-size:16px;line-height:1}`;
  document.head.appendChild(css);

  const wrap = document.createElement("div");
  wrap.className = "sg-ph";
  wrap.innerHTML = `<div class="box"><button class="x" aria-label="닫기">×</button><div class="qr wait">연결 준비 중…</div>
    <p>휴대폰 카메라로 찍으세요.<br>같은 와이파이가 아니어도 돼요.</p><p class="st">코드 <span class="code"></span></p></div>
    <button class="tg">📱 모바일 컨트롤러</button>`;
  const qrEl = wrap.querySelector(".qr"), tg = wrap.querySelector(".tg"),
        codeEl = wrap.querySelector(".code");
  const add = () => document.body.appendChild(wrap);
  document.body ? add() : addEventListener("DOMContentLoaded", add);

  let peer = null, conn = null, code = "";
  const focusGame = () => { const c = document.getElementById("canvas"); if (c) c.focus(); };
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
    peer = new Peer("wp-stargaze-" + code, { debug: 0 });
    peer.on("open", showQR);
    peer.on("connection", c => {
      if (conn) try { conn.close(); } catch (e) {}
      conn = c;
      c.on("open", () => {
        queue.push("cmd:hello");
        label();
        wrap.classList.remove("open");
        focusGame();
      });
      c.on("data", d => {
        if (typeof d !== "string") return;
        queue.push(d);
        if (queue.length > 400) queue.splice(0, queue.length - 400);   // 게임이 멈춰 있을 때 쌓이지 않게
      });
      c.on("close", () => { if (conn === c) conn = null; label(); });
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
    if (e.detail === 0) return;          // 키보드로 눌린 것은 무시(마우스 클릭만)
    wrap.classList.toggle("open");
    if (wrap.classList.contains("open")) start();
    focusGame();
  });
  wrap.querySelector(".x").addEventListener("click", () => { wrap.classList.remove("open"); focusGame(); });
})();
