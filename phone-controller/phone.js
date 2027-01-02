/* 휴대폰을 컨트롤러로 — 휴대폰 쪽 공용 (2027-01-02, 소파·시지프스)
   각 게임 controller/index.html 이 PeerJS 다음으로 불러옴. 글자 없이 그림만(사용자): 연결 상태는 왼쪽 위 작은 점
   (회색 = 연결 중, 초록 = 연결됨, 빨강 = 끊김·오류 → 점을 누르면 다시 연결).
   화면은 가로로 눕혀 보는 그림 — 세로로 들고 있으면 그림을 90° 돌려서 긴 쪽에 꽉 차게. */
window.PhoneLink = function (game, opts) {
  opts = opts || {};
  const id = new URLSearchParams(location.search).get("id");
  const dot = document.createElement("div");
  dot.className = "ph-dot";
  document.querySelector(".stage").appendChild(dot);
  const state = s => { dot.dataset.s = s; };
  let peer = null, conn = null;

  function connect() {
    if (!id || typeof Peer === "undefined") { state("err"); return; }
    if (peer) try { peer.destroy(); } catch (e) {}
    state("wait");
    peer = new Peer({ debug: 0 });
    peer.on("open", () => {
      conn = peer.connect("wp-" + game + "-" + id, { serialization: "raw", reliable: true });
      conn.on("open", () => { state("ok"); if (opts.onOpen) opts.onOpen(); });
      conn.on("close", () => { state("err"); if (opts.onClose) opts.onClose(); });
    });
    peer.on("error", () => state("err"));
  }
  dot.addEventListener("pointerdown", e => { e.stopPropagation(); if (dot.dataset.s === "err") connect(); });

  // 처음 손댈 때: 화면 꺼짐 막기, (안드로이드) 전체 화면
  let first = true;
  addEventListener("pointerdown", () => {
    if (!first) return;
    first = false;
    try { if (navigator.wakeLock) navigator.wakeLock.request("screen"); } catch (e) {}
    const de = document.documentElement;
    try { if (de.requestFullscreen && !document.fullscreenElement) de.requestFullscreen({ navigationUI: "hide" }).catch(() => {}); } catch (e) {}
  }, true);

  // 길게 눌러도 메뉴·선택·확대가 안 뜨게
  addEventListener("contextmenu", e => e.preventDefault());
  document.addEventListener("gesturestart", e => e.preventDefault());

  connect();
  return {
    send(s) { if (conn && conn.open) conn.send(s); },
    get open() { return !!(conn && conn.open); }
  };
};
