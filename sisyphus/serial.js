/* 웹판 시지프스 — 유선 벽돌 컨트롤러를 크롬 Web Serial 로 (2027-01-02)
   게임에서 Q 로 'BRICK SENSOR MODE' 로 바꾸면(또는 R) 유니티가 SisSerial.connect() 를 부름.
   처음 한 번은 크롬이 포트 고르는 창을 띄움(키를 누른 직후에만 가능) → 벽돌 보드(USB) 선택. 그다음부턴 허락한 포트로 바로.
   보드가 보내는 줄 "버튼,ax,ay,az(,gx,gy,gz)" 115200bps 를 모아 두면 유니티가 매 프레임 pull() 로 가져감.
   Web Serial 은 크롬·엣지(컴퓨터)만 됨 — 사파리·파이어폭스는 안 됨. */
(function () {
  const S = window.SisSerial = { connected: false, busy: false, q: [], error: "" };
  S.pull = function () {
    if (!S.q.length) return "";
    const s = S.q.join("\n");
    S.q.length = 0;
    return s;
  };
  S.connect = async function () {
    if (S.connected || S.busy) return;
    if (!("serial" in navigator)) { S.error = "이 브라우저는 Web Serial 안 됨(크롬·엣지에서)"; console.warn("[벽돌]", S.error); return; }
    S.busy = true;
    try {
      let port = (await navigator.serial.getPorts())[0];
      if (!port) {
        if (navigator.userActivation && !navigator.userActivation.isActive) { S.busy = false; return; }   // 키 누른 직후가 아니면 창 못 띄움
        port = await navigator.serial.requestPort();
      }
      await port.open({ baudRate: 115200 });
      S.connected = true;
      S.error = "";
      console.log("[벽돌] 연결됨");
      read(port);
    } catch (e) {
      S.error = e.message;
      console.warn("[벽돌] 연결 안 됨:", e.message);
    }
    S.busy = false;
  };
  async function read(port) {
    const dec = new TextDecoder();
    let buf = "";
    try {
      while (port.readable) {
        const reader = port.readable.getReader();
        try {
          for (;;) {
            const { value, done } = await reader.read();
            if (done) break;
            buf += dec.decode(value, { stream: true });
            let i;
            while ((i = buf.indexOf("\n")) >= 0) {
              const line = buf.slice(0, i).trim();
              buf = buf.slice(i + 1);
              if (line) S.q.push(line);
            }
            if (S.q.length > 600) S.q.splice(0, S.q.length - 600);
          }
        } finally { reader.releaseLock(); }
      }
    } catch (e) { console.warn("[벽돌] 읽기 끊김:", e.message); }
    S.connected = false;
    try { await port.close(); } catch (e) {}
  }
  if ("serial" in navigator) navigator.serial.addEventListener("disconnect", () => { S.connected = false; });
})();
