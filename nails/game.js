(function(){
  const TRACK_H = 170;
  const CUT_TOP = 0;
  const CUT_BOTTOM = TRACK_H;
  const MAX_LIVES = 3; // 5 → 3 (2026-11-15)

  let round = 1;
  let cutY = CUT_TOP;
  let cutDir = 1;
  let cutSpeed = 80;
  const SPEED_MIN = 80, SPEED_MAX = 340, SPEED_PER_POINT = 0.5;
  function speedForScore(sc){ return Math.min(SPEED_MAX, SPEED_MIN + Math.max(0, sc) * SPEED_PER_POINT); }

  let bobPhase = 0;
  let bobAmp = 10;
  // [2026-12-17] 자르는 자리 = 다문 입의 윗입술 가운데(처음엔 입아귀 선이었다가 같은 날 바꿈, 트랙 y px). 선은 입에 고정이고
  // 예전 커트라인 대신 손가락이 위아래로 움직임: 손가락 y = biteLineY - cutY + bob → 판정(localY = cutY - bob)은 예전과 같음.
  // drawMouthLive가 실제 입아귀로 갱신. 얼굴을 아직 못 잡았으면 입 칸 가운데(.mouth-layer top과 같은 값).
  let biteLineY = 48;   // = .mouth-layer top(48) — 입 칸 가운데
  let bobFreq = 0.6;

  let score = 0;
  let lives = MAX_LIVES;
  let locked = false;
  let gameOver = false;
  let lastTime = null;

  // ===== 버튼 누르고 있기 (2026-11-12) =====
  // 버튼을 손가락으로 누르고 있는 동안만 게임 — 누르면 손가락이 아래에서 올라오며 시작, 떼면 곧바로 종료.
  // 손톱은 입으로만 뜯음(입 벌렸다 다물기 = 컷). 버튼 = 아무 키보드 키 / 마우스·터치 / 게임패드 버튼.
  // ===== 모드 (2026-12-28) — 전시용 / 웹. dev ui 안의 "모드" 버튼으로 바꿈(저장됨) =====
  // 전시용: 버튼(컨트롤러)을 누르고 있어야 손가락이 올라옴. 옆 파란 버튼 = 손톱색.
  // 웹: 누르기 없이 손가락이 계속 오르내림. 클릭(터치) / 스페이스바 / 게임패드 아무 버튼 = 손톱색. GAME OVER 뒤엔 잠깐 보여 주고 다시 시작.
  // 처음 값: 전시 앱(M4, app://)은 전시용, 웹사이트는 웹.
  let exhibitMode = (localStorage.getItem('nails-mode') || (location.protocol === 'app:' ? 'exhibit' : 'web')) === 'exhibit';
  let webPressed = false;   // 웹 모드: 이번 프레임에 클릭·스페이스·패드를 눌렀나
  let phase = 'idle';        // idle(빈 화면) | playing | paused(버튼을 떼서 손가락만 빠짐 — 점수·목숨 유지) | ended(GAME OVER 보여주는 중)
  let serial = 0;            // 판이 바뀌면 늘어남 — 이전 판에 예약된 setTimeout을 무시하려고
  const RELEASE_GRACE = 120; // ms — 버튼 접점 떨림으로 잠깐 떼졌다 붙는 건 종료로 안 침
  const ENDED_HOLD = 4000;   // ms — GAME OVER + 점수를 보여주고 빈 화면으로
  function later(fn, ms){
    const s = serial;
    setTimeout(() => { if(s === serial) fn(); }, ms);
  }

  // ===== 효과음 (2026-11-23) — sfx/ 폴더, 전부 CC0(sfx/CREDITS.txt) =====
  // 같은 소리가 빠르게 겹쳐도 끊기지 않게 소리마다 3개씩 돌려 씀. new Audio라 file://에서도 됨.
  // 크롬은 클릭·키 입력 전엔 소리를 막음(게임패드 버튼은 안 풀어줌) → 전시 PC는 --autoplay-policy=no-user-gesture-required 로 실행
  const SFX = {};
  for(const name of ['cut', 'ouch', 'slide']){
    SFX[name] = { list: Array.from({ length: 3 }, () => { const a = new Audio('sfx/' + name + '.mp3'); a.preload = 'auto'; return a; }), i: 0 };
  }
  function playSfx(name){
    const s = SFX[name];
    const a = s.list[s.i];
    s.i = (s.i + 1) % s.list.length;
    try { a.currentTime = 0; const p = a.play(); if(p) p.catch(()=>{}); } catch(e){}
  }

  const track = document.getElementById('track');
  const stage = document.querySelector('.stage');
  const cutline = document.getElementById('cutline');

  const fingerEls = { A: document.getElementById('fingerA'), B: document.getElementById('fingerB') };
  const ctxs = {
    A: document.getElementById('canvasA').getContext('2d'),
    B: document.getElementById('canvasB').getContext('2d'),
  };
  let activeSide = 'A';

  // 가로 위치는 항상 고정 — finger-container가 420% 폭이라, 이 값만큼 당겨야 손톱이
  // 트랙 안에 보임(이미지 상 손톱이 가로 73~76% 지점에 있는 것과 대응). 라운드 전환은
  // 세로(Y)축으로 하되, 나가는 손/들어오는 손 둘 다 화면 "아래"를 씀 — 잘린 손이
  // 아래로 사라지고, 새 손이 그 아래에서 다시 올라오는 구조.
  const POS_X = '-75.6%';
  const POS_CENTER_Y = '0px';
  const POS_BELOW_Y = '115vh';

  function setPos(side, yPos, bobPx){
    fingerEls[side].style.transform = `translate(${POS_X}, calc(${yPos} + ${bobPx}px))`;
  }

  const CROP_X = 0, CROP_Y = 0, CROP_W = 2459.07, CROP_H = 3894;
  const NAIL_TOP_SVG = 8, NAIL_BOTTOM_SVG = 550;

  // 손톱의 실제 끝~끝 범위를 손으로 맞춘 숫자가 아니라, 실제로 .finger-container가
  // 화면에 렌더링된 높이에서 직접 계산 — width%를 바꿔도 항상 자동으로 맞음.
  // TOP = 손톱 끝(진짜 그림 상 위치), BOTTOM = 손톱 끝(너무 깊음 경계).
  const fingerHeightPx = fingerEls.A.getBoundingClientRect().height;
  const TOP = fingerHeightPx * (NAIL_TOP_SVG / CROP_H);
  const BOTTOM = fingerHeightPx * (NAIL_BOTTOM_SVG / CROP_H);

  // [최적화 2026-11-14] 손가락 캔버스를 원본 SVG 해상도(2459×3894, 장당 약 38MB)로 두면
  // 화면엔 ~420×670px로 줄여 보이는데도 GPU가 매 프레임 거대한 레이어를 옮겨야 해서
  // 아이패드에서 렉이 생김. 실제 화면 크기 × 레티나 배율만큼만 만들고, 좌표계는
  // setTransform으로 SVG 단위 그대로 유지 → 나머지 그리기 코드는 손댈 필요 없음.
  const RENDER_SCALE = Math.min(1, Math.max(0.15,
    fingerHeightPx * Math.min(window.devicePixelRatio || 1, 2) / CROP_H));
  for(const side of ['A', 'B']){
    const cv = ctxs[side].canvas;
    cv.width = Math.round(CROP_W * RENDER_SCALE);
    cv.height = Math.round(CROP_H * RENDER_SCALE);
    ctxs[side].setTransform(RENDER_SCALE, 0, 0, RENDER_SCALE, 0, 0);
  }

  // 판정 등급을 이 구간(TOP~BOTTOM) 안에서 0~1 비율로 나눔 — 숫자 하나로 직관적으로
  // 조절됨. TOO_LONG_RATIO를 올리면 "너무 김" 구간이 넓어지고, 내리면 좁아짐.
  // TOO_LONG_RATIO ~ PERFECT_RATIO 사이는 전부 GOOD.
  const TOO_LONG_RATIO = 0.60;
  const PERFECT_RATIO = 0.92;

  // 트랙 좌표(px)를 커트라인이랑 완전히 같은 기준으로 SVG y좌표로 직접 변환.
  // ratio를 거치는 간접 계산이 아니라 TOP/BOTTOM을 만들 때 쓴 것과 동일한 변환이라,
  // 커트라인이 있는 위치 = 실제로 잘리는 위치가 항상 보장됨.
  function svgYFromTrackPx(px){
    return px * CROP_H / fingerHeightPx;
  }

  let nailImg = new Image();   // 손톱색 바꾸면 새 색 그림으로 교체되므로 let (2026-12-16)
  let imgReady = false;
  nailImg.onload = () => {
    imgReady = true;
    drawNail(ctxs.A, NAIL_TOP_SVG);
    drawNail(ctxs.B, NAIL_TOP_SVG);
  };
  nailImg.src = 'images/nail.svg';

  // PERFECT 판정 전용 손톱 그림 — 실제로 잘려나간 모양을 직접 그린 에셋.
  // 원본(nail.svg, 높이 3894)보다 짧게 잘려서 새로 내보낸 파일이라, 아래쪽(손 몸통) 기준으로
  // 맞추면 원본과 같은 위치에 겹쳐진다고 함 — 그래서 CROP_H 기준 바닥 정렬로 그림.
  const CUT_SVG_W = 2455.99, CUT_SVG_H = 3445.53;
  const CUT_Y_OFFSET = CROP_H - CUT_SVG_H;
  let nailCutImg = new Image();
  let cutImgReady = false;
  nailCutImg.onload = () => { cutImgReady = true; };
  nailCutImg.src = 'images/nail-cut.svg?v=2';

  // 캔버스별로 마지막에 그린 상태 — 손톱색이 바뀌면 같은 모양 그대로 새 색으로 다시 그림
  const nailDrawState = new Map();   // ctx -> { perfect: true } | { cutBoundaryY }
  function drawPerfectNail(targetCtx){
    if(!cutImgReady) return false;
    nailDrawState.set(targetCtx, { perfect: true });
    targetCtx.clearRect(0, 0, CROP_W, CROP_H);
    // [버그 수정 2026-11-14] nail-cut.svg는 width/height 없이 viewBox만 있어서 사파리(아이패드)가
    // 원래 크기를 300×150으로 봄 → "원본에서 2456×3446만큼 잘라 그리기"가 아주 작게 나왔음.
    // 잘라 그리지 않고 그림 전체를 목표 크기에 맞춰 그리면 원래 크기 판단과 상관없이 맞음.
    targetCtx.drawImage(nailCutImg,
      (CROP_W - CUT_SVG_W) / 2, CUT_Y_OFFSET, CUT_SVG_W, CUT_SVG_H);
    return true;
  }

  function drawNail(targetCtx, cutBoundaryY){
    if(!imgReady) return;
    nailDrawState.set(targetCtx, { cutBoundaryY });
    targetCtx.clearRect(0, 0, CROP_W, CROP_H);
    targetCtx.drawImage(nailImg, CROP_X, CROP_Y, CROP_W, CROP_H, 0, 0, CROP_W, CROP_H);
    targetCtx.save();
    targetCtx.globalCompositeOperation = 'destination-out';
    targetCtx.fillRect(0, 0, CROP_W, Math.max(0, cutBoundaryY - CROP_Y));
    targetCtx.restore();
  }

  // ===== 손톱색 랜덤 바꾸기 (옆 파란 버튼, 2026-12-16 — 예전 9fc322b의 5번 버튼 기능을 되살림) =====
  // 두 SVG 모두 손톱 면은 #feefd9 한 색 → SVG 글자에서 그 색만 바꿔 새 그림으로 교체. 이미 떨어진 조각은 그때 색 그대로.
  // SVG 글자는 fetch로 받음 — 전시 앱(app://)·웹(https)에선 되고, 파일을 직접 연 file://에선 안 됨(눌러도 무반응)
  const NAIL_FILL = '#feefd9';
  let nailSvgText = null, nailCutSvgText = null;
  fetch('images/nail.svg').then(r => r.text()).then(t => { nailSvgText = t; }).catch(() => {});
  fetch('images/nail-cut.svg?v=2').then(r => r.text()).then(t => { nailCutSvgText = t; }).catch(() => {});
  let nailHue = null, nailColorLoadId = 0;
  const svgWithNailColor = (text, color) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(text.split(NAIL_FILL).join(color));
  function changeNailColor(){
    if(!nailSvgText || !nailCutSvgText) return;
    let hue;   // 직전 색과 색상환에서 60도 이상 떨어뜨림(눌렀는데 안 바뀐 것처럼 안 보이게)
    do { hue = Math.floor(Math.random() * 360); }
    while(nailHue !== null && Math.min(Math.abs(hue - nailHue), 360 - Math.abs(hue - nailHue)) < 60);
    nailHue = hue;
    const color = `hsl(${hue}, 80%, 65%)`;
    const loadId = ++nailColorLoadId;
    const img = new Image(), cutImg = new Image();
    let pending = 2;
    const onBoth = () => {
      if(--pending > 0 || loadId !== nailColorLoadId) return;   // 연타하면 마지막 색만
      nailImg = img; nailCutImg = cutImg; imgReady = cutImgReady = true;
      for(const ctx of [ctxs.A, ctxs.B]){
        const st = nailDrawState.get(ctx);
        if(st && st.perfect) drawPerfectNail(ctx);
        else drawNail(ctx, st ? st.cutBoundaryY : NAIL_TOP_SVG);
      }
    };
    img.onload = onBoth; cutImg.onload = onBoth;
    img.src = svgWithNailColor(nailSvgText, color);
    cutImg.src = svgWithNailColor(nailCutSvgText, color);
  }

  // 잘려나가는 조각 — Matter.js로 실제 낙하/충돌하며 쌓이는 버전.
  const { Engine, World, Bodies, Body, Sleeping } = Matter;
  const MAX_PIECES = 20; // 오래 플레이해도 바디 수가 무한정 안 늘어나게 캡
  const DEBUG_COLLISION = false; // 개발용: 실제 충돌 박스를 빨간 테두리로 표시. 켜려면 true로.
  const COLLISION_SHRINK = 1; // 충돌 박스를 그림 크기 대비 0.3% 축소

  const engine = Engine.create({ enableSleeping: true });
  const world = engine.world;
  const activePieces = []; // { el, body, w, h }

  let wallFloor, wallLeft, wallRight;
  function buildWalls(){
    if(wallFloor) World.remove(world, [wallFloor, wallLeft, wallRight]);
    const w = window.innerWidth, h = window.innerHeight, t = 100;
    wallFloor = Bodies.rectangle(w/2, h + t/2, w + t*2, t, { isStatic:true });
    wallLeft  = Bodies.rectangle(-t/2, h/2, t, h*2, { isStatic:true });
    wallRight = Bodies.rectangle(w + t/2, h/2, t, h*2, { isStatic:true });
    World.add(world, [wallFloor, wallLeft, wallRight]);
  }
  buildWalls();
  window.addEventListener('resize', buildWalls);

  function clearPieces(){
    for(const p of activePieces){
      World.remove(world, p.body);
      p.el.remove();
      if(p.debugEl) p.debugEl.remove();
    }
    activePieces.length = 0;
  }

  // OUCH(관절까지 잘림) 났을 때 이미 쌓인 조각 더미에 충격을 줘서 흔들리게 함.
  // power: 충격 배수 (1 = OUCH 기본 세기)
  function shakePile(power = 1){
    for(const p of activePieces){
      Sleeping.set(p.body, false);
      Body.setVelocity(p.body, {
        x: p.body.velocity.x + (Math.random() - 0.5) * 10 * power,
        y: p.body.velocity.y - (2 + Math.random() * 4) * power,
      });
      Body.setAngularVelocity(p.body, p.body.angularVelocity + (Math.random() - 0.5) * 0.5 * power);
    }
  }

  // 손톱은 CROP_W(2459px) 전체 폭 중 일부(y=8일 때 69px ~ y=550일 때 363px)만 차지함.
  // 원래는 getImageData로 불투명 픽셀 경계를 런타임에 스캔했는데, file://로 열면 SVG를
  // 캔버스에 그린 뒤 픽셀을 읽으려 할 때 "tainted canvas" SecurityError가 나서 게임이
  // 멈춰버림(http://에서는 안 남 — origin 판정이 프로토콜마다 다름). 그래서 images/nail.svg를
  // 미리 스캔해 y별 좌우 경계(0~h 누적 min/max)를 표로 박아두고 선형보간만 함 — 픽셀
  // 읽기 자체를 안 하니 file://에서도 항상 안전하게 동작. 에셋(nail.svg)이 바뀌면 재측정 필요.
  const NAIL_X_BOUNDS = [
    [0, 1781, 1813], [20, 1748, 1863], [40, 1729, 1880], [60, 1715, 1888],
    [80, 1704, 1897], [100, 1699, 1907], [140, 1698, 1920], [200, 1695, 1937],
    [300, 1695, 1960], [400, 1695, 1984], [500, 1695, 2006], [560, 1686, 2062],
  ];
  function nailXBoundsAt(y){
    const t = NAIL_X_BOUNDS;
    if(y <= t[0][0]) return [t[0][1], t[0][2]];
    for(let i = 1; i < t.length; i++){
      if(y <= t[i][0]){
        const [y0, min0, max0] = t[i - 1];
        const [y1, min1, max1] = t[i];
        const f = (y - y0) / (y1 - y0);
        return [min0 + (min1 - min0) * f, max0 + (max1 - max0) * f];
      }
    }
    const last = t[t.length - 1];
    return [last[1], last[2]];
  }

  // 모든 조각은 항상 소스 y=0(손톱 팁)에서 시작하므로 팁 폭은 조각마다 다시 잴 필요 없이
  // 고정값 — 조각별로 다른 건 반대쪽 끝(절단면, y=h) 폭뿐.
  const NAIL_TIP_BOUNDS = nailXBoundsAt(0);
  const NAIL_TIP_W = Math.max(1, NAIL_TIP_BOUNDS[1] - NAIL_TIP_BOUNDS[0]);

  function extractCutPiece(cutBoundaryY){
    const h = Math.max(1, Math.round(cutBoundaryY - CROP_Y));
    const [minXf, maxXf] = nailXBoundsAt(h);
    const PAD = 4;
    const minX = Math.max(0, Math.floor(minXf) - PAD);
    const maxX = Math.min(CROP_W, Math.ceil(maxXf) + PAD);
    const srcW = Math.max(1, maxX - minX);

    const piece = document.createElement('canvas');
    piece.className = 'cut-piece';
    piece.width = srcW;
    piece.height = h;
    const pieceCtx = piece.getContext('2d');
    pieceCtx.drawImage(nailImg, CROP_X + minX, CROP_Y, srcW, h, 0, 0, srcW, h);

    // 절단면(방금 잘린 아래쪽 끝)은 원본 그림에 원래 테두리가 없어서, 나머지 손톱
    // 윤곽선과 통일감 있게 검은 선을 그려줌. 위/좌우는 원본 SVG 외곽선을 그대로 씀.
    const CUT_EDGE_LINE_PX = 5; // 소스(2459px 기준) 단위 두께 — 화면에선 스케일만큼 축소돼 보임
    const lineW = srcW * 0.9;
    pieceCtx.fillStyle = '#000';
    pieceCtx.fillRect((srcW - lineW) / 2, Math.max(0, h - CUT_EDGE_LINE_PX), lineW, CUT_EDGE_LINE_PX);

    return { piece, srcMinX: minX, srcW, h };
  }

  function spawnCutPiece(side, cutBoundaryY){
    if(!imgReady || cutBoundaryY <= 0) return;
    const rect = fingerEls[side].getBoundingClientRect();
    const scale = rect.height / CROP_H; // 폭/높이 동일 비율(종횡비 유지)이라 스케일 공유
    const dispH = Math.max(2, (cutBoundaryY - CROP_Y) * scale);

    const { piece, srcMinX, srcW, h } = extractCutPiece(cutBoundaryY);
    const dispW = Math.max(2, srcW * scale);
    piece.style.width = dispW + 'px';
    piece.style.height = dispH + 'px';

    // 조각은 항상 팁(y=0, 폭 고정) → 절단면(y=h, 폭은 그때그때 다름)으로 좁아지는 모양이
    // 이미 정해져 있음 — 매 판정마다 픽셀을 다시 스캔할 필요 없이 절단면 폭만 표에서
    // 찾으면 사다리꼴 하나로 사각형보다 훨씬 실제 손톱 윤곽에 가까운 충돌 영역이 나옴.
    const [botMinX, botMaxX] = nailXBoundsAt(h);
    const botW = Math.max(1, botMaxX - botMinX);
    // 팁(위)/절단면(아래) 폭 비율. Matter의 Bodies.trapezoid는 slope를 "윗변을 얼마나
    // 깎아낼지"로 해석해서 top = width*(1-slope)임 — topBotRatio를 그대로 slope에 넣으면
    // 반대로(거의 사각형으로) 나오므로, 실제 physics 바디에 넘길 때는 (1-topBotRatio)를 씀.
    const topBotRatio = Math.min(1, Math.max(0.02, NAIL_TIP_W / botW));

    // 사다리꼴의 실제 무게중심은 기하학적 중앙이 아니라 넓은 쪽(절단면)에 더 쏠려있음
    // (표준 사다리꼴 무게중심 공식). Matter는 항상 무게중심을 기준으로 회전시키므로,
    // 화면에 그려지는 캔버스도 같은 지점을 기준으로 돌아야 어긋나지 않음 — 그래서
    // transform-origin을 50%/50%가 아니라 이 비율로 맞춤.
    const originFrac = (NAIL_TIP_W + 2 * botW) / (3 * (NAIL_TIP_W + botW));
    piece.style.transformOrigin = `50% ${(originFrac * 100).toFixed(2)}%`;
    document.body.appendChild(piece);

    // 충돌 박스를 실제 그림 크기보다 살짝 줄여서(0.3%), 조각끼리 쌓일 때 틈이 뜨는 대신
    // 미세하게 겹쳐 보이도록 함 — 빈 공간이 생기는 것보다 이쪽이 자연스러움.
    const trapW = botW * scale * COLLISION_SHRINK;
    const trapH = dispH * COLLISION_SHRINK;

    let debugEl = null;
    if(DEBUG_COLLISION){
      debugEl = document.createElement('div');
      debugEl.className = 'debug-box';
      debugEl.style.width = trapW + 'px';
      debugEl.style.height = trapH + 'px';
      debugEl.style.transformOrigin = `50% ${(originFrac * 100).toFixed(2)}%`;
      const topPct = ((1 - topBotRatio) / 2 * 100).toFixed(2);
      debugEl.style.clipPath = `polygon(${topPct}% 0%, ${100 - topPct}% 0%, 100% 100%, 0% 100%)`;
      document.body.appendChild(debugEl);
    }

    // 손톱을 깎아낸 지점(실제 손톱 픽셀 중심)에서 살짝 튕겨나가는 초기 속도.
    const spawnX = rect.left + (srcMinX + srcW / 2) * scale;
    const spawnY = rect.top + dispH / 2;
    const body = Bodies.trapezoid(spawnX, spawnY, trapW, trapH, 1 - topBotRatio, {
      restitution: 0.35,
      friction: 0.6,
      frictionAir: 0.02,
      density: 0.002,
    });
    Body.setAngle(body, (Math.random() - 0.5) * 0.6);
    // 자른 순간 충격을 받은 것처럼 조각이 위로 통! 튀어오른 뒤 중력에 끌려 떨어지도록 함
    Body.setVelocity(body, { x: (Math.random() - 0.5) * 8, y: -(6 + Math.random() * 4) });
    Body.setAngularVelocity(body, (Math.random() - 0.5) * 0.5);
    World.add(world, body);

    activePieces.push({ el: piece, debugEl, body, w: dispW, h: dispH, bw: trapW, bh: trapH, originFrac });
    if(activePieces.length > MAX_PIECES){
      const old = activePieces.shift();
      World.remove(world, old.body);
      old.el.remove();
      if(old.debugEl) old.debugEl.remove();
    }
  }

  setPos('A', POS_BELOW_Y, 0);
  setPos('B', POS_BELOW_Y, 0);
  const scoreEl = document.getElementById('score');
  const livesEl = document.getElementById('lives');
  const gameoverEl = document.getElementById('gameover');
  const finalscoreEl = document.getElementById('finalscore');

  function buildLives(){
    livesEl.innerHTML = '';
    for(let i=0;i<MAX_LIVES;i++){
      const d = document.createElement('div');
      d.className = 'life';
      livesEl.appendChild(d);
    }
  }

  function renderLives(){
    const items = livesEl.querySelectorAll('.life');
    items.forEach((el, i) => {
      el.classList.toggle('lost', i >= lives);
    });
  }

  function currentBob(){
    return Math.sin(bobPhase) * bobAmp;
  }

  function newRound(){
    drawNail(ctxs[activeSide], NAIL_TOP_SVG);
    cutY = CUT_TOP;
    cutDir = 1;
    locked = false;
  }

  function startSwap(){
    const outSide = activeSide;
    const inSide = activeSide === 'A' ? 'B' : 'A';

    drawNail(ctxs[inSide], NAIL_TOP_SVG);
    fingerEls[inSide].classList.remove('slide-out', 'slide-in');
    setPos(inSide, POS_BELOW_Y, 0);
    void fingerEls[inSide].offsetWidth;

    fingerEls[outSide].classList.add('slide-out');
    fingerEls[inSide].classList.add('slide-in');
    // 휙 소리는 버튼으로 손가락이 올라올 때만(resetGame·resumeGame) — 입으로 넘기는 다음 손가락은 소리 없음 (2026-11-23)
    setPos(outSide, POS_BELOW_Y, 0);
    setPos(inSide, POS_CENTER_Y, biteLineY);

    later(()=>{
      fingerEls[outSide].classList.remove('slide-out');
      fingerEls[inSide].classList.remove('slide-in');
      activeSide = inSide;
      newRound();
    }, 350);
  }

  function showFeedback(text, color, points){
    const fb = document.createElement('div');
    fb.className = 'feedback';
    // 판정 + 줄바꿈 + 얻은 점수 (+30 / +0 / -50), 가운데 정렬 (2026-11-15)
    fb.textContent = text + '\n' + (points < 0 ? points : '+' + points);
    fb.style.color = color;
    // 점수가 커져서(72px) 화면이 낮으면 기본 위치(20%)가 손톱 끝을 가림 → 손톱 끝보다 위로 제한
    const trackTop = track.getBoundingClientRect().top - stage.getBoundingClientRect().top;
    fb.style.top = Math.max(40, Math.min(stage.clientHeight * 0.2, trackTop - 50)) + 'px'; // 두 줄이라 손톱 끝에서 더 띄움
    stage.appendChild(fb);
    setTimeout(()=>fb.remove(), 800);
  }

  const hudEl = document.querySelector('.hud');
  const guideEl = document.getElementById('guide');
  let guideShown = false;
  // 컷 후 입을 다시 벌려야 다음 손가락이 나오는데 사람들이 모름 → 기다리는 동안 안내 문구 (2026-11-15)
  function setGuide(show){
    if(show === guideShown) return;
    guideShown = show;
    if(show){
      const trackTop = track.getBoundingClientRect().top - stage.getBoundingClientRect().top;
      guideEl.style.top = Math.max(20, Math.min(stage.clientHeight * 0.2, trackTop - 30)) + 'px';
    }
    guideEl.classList.toggle('show', show);
  }

  // 버튼을 뗀 순간(목숨이 남아 있을 때) — 판은 안 끝남. 손가락만 아래로 빠지고 점수·목숨·속도·조각 그대로 (2026-11-15)
  function pauseGame(){
    if(phase !== 'playing') return;
    phase = 'paused';
    serial++;            // 컷 직후·스왑 중에 예약된 동작 취소
    locked = true;
    readyForSwap = false;
    setGuide(false);
    cutline.style.visibility = 'hidden';
    for(const side of ['A', 'B']){
      fingerEls[side].classList.remove('slide-in', 'hit');
      fingerEls[side].classList.add('slide-out');
      setPos(side, POS_BELOW_Y, 0);
    }
  }

  // 멈춘 판에서 다시 버튼을 누른 순간 — 같은 판 이어서, 새 손톱으로 손가락이 올라옴
  function resumeGame(){
    phase = 'playing';
    serial++;
    shakePile(2); // 버튼 누를 때 충격은 새 판과 동일
    faces = [];
    camMouthOpen = false;
    mouthCandidate = false;
    mouthStreak = 0;
    cutY = CUT_TOP;
    cutDir = 1;
    setCutlineY(cutY);
    cutline.style.visibility = '';
    locked = true;
    const side = activeSide;
    for(const s of ['A', 'B']){
      fingerEls[s].classList.remove('slide-out', 'slide-in', 'hit');
      setPos(s, POS_BELOW_Y, 0);
    }
    drawNail(ctxs[side], NAIL_TOP_SVG);
    void fingerEls[side].offsetWidth;
    fingerEls[side].classList.add('slide-in');
    playSfx('slide');
    setPos(side, POS_CENTER_Y, biteLineY);
    later(()=>{
      fingerEls[side].classList.remove('slide-in');
      newRound();
    }, 350);
  }

  // 목숨을 다 잃으면 — 판 끝. 손가락은 아래로 빠지고 GAME OVER + 점수 (버튼을 떼는 건 pauseGame)
  function triggerGameOver(){
    if(phase !== 'playing') return;
    phase = 'ended';
    serial++;
    gameOver = true;
    locked = true;
    readyForSwap = false;
    setGuide(false);
    endedAt = performance.now();
    mustRelease = releasedAt === null; // 아직 누르고 있는 채로 끝났으면(목숨 0) 한 번 떼야 새 판
    finalscoreEl.textContent = 'SCORE ' + score;
    // GAME OVER 글자는 목숨을 다 잃었을 때만. 버튼을 떼서 손가락만 빠질 땐 안 띄움 (2026-11-15)
    if(lives <= 0) gameoverEl.classList.add('show');
    cutline.style.visibility = 'hidden';
    // 쌓인 손톱 조각은 목숨을 다 잃었을 때만 지움. 버튼을 떼서 손가락만 빠진 경우엔 그대로 둠 (2026-11-14)
    if(lives <= 0) clearPieces();
    const side = activeSide;
    fingerEls[side].classList.remove('slide-in', 'hit');
    fingerEls[side].classList.add('slide-out');
    setPos(side, POS_BELOW_Y, 0);
  }

  // 아무것도 없는 대기 화면
  function goIdle(){
    phase = 'idle';
    serial++;
    gameoverEl.classList.remove('show');
    hudEl.style.visibility = 'hidden';
    cutline.style.visibility = 'hidden';
    // 대기 화면에서도 쌓인 손톱 조각은 유지 (2026-11-14)
  }

  // 버튼을 누른 순간 — 새 판, 손가락이 화면 아래에서 위로 프레임 인
  function resetGame(){
    phase = 'playing';
    serial++;
    round = 1;
    cutSpeed = 80;
    bobAmp = 10;
    bobFreq = 0.6;
    bobPhase = 0;
    score = 0;
    lives = MAX_LIVES;
    gameOver = false;
    readyForSwap = false;
    scoreEl.textContent = 0;
    renderLives();
    gameoverEl.classList.remove('show');
    hudEl.style.visibility = '';
    // 새 판에서도 이전 판 조각을 지우지 않음. 버튼을 누른 바로 그 순간 더미가 들썩임 — OUCH의 2배 세기 (2026-11-14)
    shakePile(2);
    faces = [];         // 대기 중 멈춰 있던 예전 인식 결과로 판정하지 않게
    camMouthOpen = false;
    mouthCandidate = false;
    mouthStreak = 0;

    activeSide = 'A';
    cutY = CUT_TOP;
    cutDir = 1;
    setCutlineY(cutY);
    cutline.style.visibility = '';
    locked = true; // 올라오는 동안은 커트라인 멈춤
    for(const side of ['A', 'B']){
      fingerEls[side].classList.remove('slide-out', 'slide-in', 'hit');
      setPos(side, POS_BELOW_Y, 0);
    }
    drawNail(ctxs.A, NAIL_TOP_SVG);
    void fingerEls.A.offsetWidth;
    fingerEls.A.classList.add('slide-in');
    playSfx('slide');
    setPos('A', POS_CENTER_Y, biteLineY);
    later(()=>{
      fingerEls.A.classList.remove('slide-in');
      newRound();
    }, 350);
  }

  function onCut(){
    if(phase !== 'playing' || locked) return;
    locked = true;

    const bob = currentBob();
    const localY = cutY - bob;

    let result, color, points;
    let missedKnuckle = false;
    let isPerfect = false;

    if(localY > BOTTOM){
      result = 'OUCH'; color = 'black'; points = -50;
      missedKnuckle = true;
      fingerEls[activeSide].classList.add('hit');
      const hitSide = activeSide;
      setTimeout(()=>fingerEls[hitSide].classList.remove('hit'), 250);
      shakePile();
      document.body.classList.add('flash');
      setTimeout(()=>document.body.classList.remove('flash'), 300);
    } else {
      const ratio = (localY - TOP) / (BOTTOM - TOP);
      if(ratio < TOO_LONG_RATIO){ result = 'TOO LONG'; color = 'black'; points = 0; }
      else if(ratio > PERFECT_RATIO){ result = 'PERFECT'; color = 'black'; points = 50; isPerfect = true; }
      else { result = 'GOOD'; color = 'black'; points = 30; }
    }

    playSfx(missedKnuckle ? 'ouch' : 'cut'); // PERFECT·GOOD·TOO LONG 모두 같은 컷 소리

    score += points;
    scoreEl.textContent = score;

    if(isPerfect && drawPerfectNail(ctxs[activeSide])){
      spawnCutPiece(activeSide, CUT_Y_OFFSET);
    } else {
      const cutBoundaryY = svgYFromTrackPx(localY);
      drawNail(ctxs[activeSide], cutBoundaryY);
      // OUCH(관절까지 잘림)는 비주얼이 징그러워서 조각을 만들지 않음
      if(!missedKnuckle){
        spawnCutPiece(activeSide, cutBoundaryY);
      }
    }

    showFeedback(result, color, points);

    if(missedKnuckle){
      lives--;
      renderLives();
      if(lives <= 0){
        later(triggerGameOver, 500);
        return;
      }
    }

    round++;
    // 난이도: 라운드 수가 아니라 점수에 따라 속도 결정 (점수 0 → 80, 점수 1점당 +0.5, 최대 340 = 520점에서 최고 속도).
    // TOO LONG(0점)은 안 빨라지고, OUCH(-50)는 점수가 깎이는 만큼 느려짐.
    cutSpeed = speedForScore(score);

    // 곧바로 다음 라운드로 넘어가지 않고, 최소 지연 후 "입을 다시 벌릴 때까지" 대기.
    // processMouth()가 매 프레임 readyForSwap && stableMouthOpen을 확인해서 실제로 startSwap() 호출.
    later(()=>{ readyForSwap = true; }, 700);
  }

  // [최적화] 컷라인을 top으로 움직이면 매 프레임 레이아웃을 다시 계산함 → transform으로 이동
  function setCutlineY(y){
    cutline.style.transform = `translate(-50%, ${y}px)`;
  }
  setCutlineY(cutY);

  let frameMsEma = 16.7, worstFrameMs = 0, worstResetAt = 0; // 성능 확인용 (dev ui에 표시)
  function tick(t){
    if(lastTime === null) lastTime = t;
    const rawMs = t - lastTime;
    frameMsEma = frameMsEma * 0.9 + rawMs * 0.1;
    if(t - worstResetAt > 2000){ worstFrameMs = 0; worstResetAt = t; }
    worstFrameMs = Math.max(worstFrameMs, rawMs);
    const dtMs = Math.min(t - lastTime, 1000 / 30); // 탭 백그라운드 복귀 등 큰 점프 방지
    const dt = dtMs / 1000;
    lastTime = t;

    processHold(t);
    processMouth();

    Engine.update(engine, dtMs);
    for(const p of activePieces){
      // 사다리꼴은 무게중심이 세로 중앙이 아니라 p.originFrac 지점이라(위쪽 참고),
      // translate 기준점도 폭은 절반이지만 높이는 그 비율만큼 어긋나게 맞춰야
      // CSS transform-origin(피사체 쪽에서 맞춘 값)과 회전축이 일치함.
      p.el.style.transform = `translate(${p.body.position.x - p.w / 2}px, ${p.body.position.y - p.h * p.originFrac}px) rotate(${p.body.angle}rad)`;
      if(p.debugEl){
        p.debugEl.style.transform = `translate(${p.body.position.x - p.bw / 2}px, ${p.body.position.y - p.bh * p.originFrac}px) rotate(${p.body.angle}rad)`;
      }
    }

    if(phase === 'playing' && !locked && !gameOver){
      cutY += cutDir * cutSpeed * dt;
      if(cutY >= CUT_BOTTOM){ cutY = CUT_BOTTOM; cutDir = -1; }
      if(cutY <= CUT_TOP){ cutY = CUT_TOP; cutDir = 1; }
      setCutlineY(biteLineY);   // 선 자체는 안 보임(opacity 0)

      bobPhase += bobFreq * dt * Math.PI * 2;
      const bob = currentBob();
      setPos(activeSide, POS_CENTER_Y, biteLineY - cutY + bob);   // 손가락이 입 안으로 들어갔다 나옴
    }

    requestAnimationFrame(tick);
  }

  // ===== 버튼(누르고 있기) 입력 =====
  // 전시 버튼이 키보드 키로 잡히든 게임패드 버튼으로 잡히든 다 되게 — 하나라도 눌려 있으면 "누르는 중".
  // M 키는 개발용(누르고 있으면 입 벌림)이라 버튼에서 뺌.
  const keysDown = new Set();
  let pointerDown = false;
  let releasedAt = null;  // 버튼을 뗀 시각 (떼짐 여유 계산)
  let endedAt = 0;
  let mustRelease = false; // 목숨을 다 잃어 끝났으면 손을 한 번 떼야 새 판
  const isDevKey = (e) => e.code === 'KeyM' || /^F\d+$/.test(e.key) || e.metaKey || e.ctrlKey || (devUiOn && e.code === 'KeyB');   // B = dev ui에서 색 버튼 배우기
  document.addEventListener('keydown', (e)=>{
    if(isDevKey(e)) return;
    if(e.code === 'Space'){ e.preventDefault(); if(!e.repeat) webPressed = true; }
    keysDown.add(e.code);
  });
  document.addEventListener('keyup', (e)=>{ keysDown.delete(e.code); });
  window.addEventListener('blur', ()=>{ keysDown.clear(); pointerDown = false; });
  document.addEventListener('pointerdown', (e)=>{
    if(e.target.closest('button')) return; // 카메라 켜기·dev ui 버튼 누르는 건 게임 버튼이 아님
    pointerDown = true;
    webPressed = true;
  });
  document.addEventListener('pointerup', ()=>{ pointerDown = false; });
  document.addEventListener('pointercancel', ()=>{ pointerDown = false; });

  // Gamepad API는 이벤트가 아니라 폴링이라 tick()에서 매 프레임 확인.
  // 색 버튼(옆 파란 버튼)은 "누르고 있기"에서 빼고, 누른 순간 손톱색만 바꿈 (2026-12-16).
  // 번호는 인코더에 꽂은 자리마다 달라서 직접 배움: dev ui를 켜고 B 키 → 파란 버튼을 누르면 그 번호로 저장(localStorage)
  let COLOR_BUTTON = parseInt(localStorage.getItem('nails-color-btn') ?? '1', 10);   // 기본 1번 = 옆 파란 버튼(0번 = 컨트롤러 속 버튼), 2026-12-16 확인
  let learnColorBtn = false;
  let colorPressedAt = null;
  let padPressedPrev = new Set();
  let padPressedNow = [];
  document.addEventListener('keydown', (e) => { if(devUiOn && e.code === 'KeyB') learnColorBtn = true; });
  function gamepadHeld(){
    if(!navigator.getGamepads) return false;
    const now = [];
    for(const pad of navigator.getGamepads()){
      if(pad) pad.buttons.forEach((b, i) => { if(b.pressed) now.push(i); });
    }
    padPressedNow = now;
    for(const i of now){
      if(padPressedPrev.has(i)) continue;   // 누른 순간만
      webPressed = true;
      if(learnColorBtn){ COLOR_BUTTON = i; localStorage.setItem('nails-color-btn', i); learnColorBtn = false; }
      else if(i === COLOR_BUTTON) colorPressedAt = performance.now();   // 처리는 processHold에서(컨트롤러 누름 여부 보고)
    }
    padPressedPrev = new Set(now);
    return now.some(i => i !== COLOR_BUTTON);
  }

  // 주소 끝에 ?nocam 을 붙이면 카메라 없이 바로 시작(개발용 — M 키로 입 흉내)
  const NO_CAM = new URLSearchParams(location.search).has('nocam');

  const holdGuideEl = document.getElementById('hold-guide');
  const HOLD_GUIDE_MS = 3000;   // 안내가 떠 있는 시간
  let holdGuideUntil = 0;
  function processHold(now){
    // 카메라 켜기 안내가 떠 있는 동안은 시작 안 함
    if(!camOverlay.classList.contains('hidden')) return;
    if(!exhibitMode){ processWeb(now); return; }
    const held = keysDown.size > 0 || pointerDown || gamepadHeld();
    // 안내는 컨트롤러를 안 누른 채 파란 버튼(색 버튼)을 눌렀을 때만 잠깐 (2026-12-16 사용자 정정)
    if(colorPressedAt !== null){
      if(held) changeNailColor();                       // 컨트롤러 누르는 중이면 색 바꾸기
      else holdGuideUntil = now + HOLD_GUIDE_MS;        // 아니면 "손가락을 밀어넣으세요" 안내
      colorPressedAt = null;
    }
    holdGuideEl.classList.toggle('show', !held && now < holdGuideUntil);
    if(held) releasedAt = null;
    else if(releasedAt === null) releasedAt = now;
    const releasedLong = releasedAt !== null && now - releasedAt > RELEASE_GRACE;
    if(releasedLong) mustRelease = false;

    if(phase === 'playing'){
      if(releasedLong){
        if(lives > 0) pauseGame(); // 목숨 0이면 곧 GAME OVER로 넘어가는 중 — 기다림
      } else if(gameOver){
        mustRelease = true; // 목숨 0으로 끝나는 중
      }
    } else if(phase === 'paused'){
      if(held) resumeGame();
    } else if(phase === 'ended'){
      if(held && !mustRelease) resetGame();
      else if(!held && now - endedAt > ENDED_HOLD) goIdle();
    } else if(phase === 'idle'){
      if(held && !mustRelease) resetGame();
    }
  }

  // 웹 모드 — 누르고 있기 없음
  const RESTART_AFTER_MS = 800;   // GAME OVER 직후 실수 클릭으로 바로 넘어가지 않게
  function processWeb(now){
    gamepadHeld();               // 패드 누름 확인(webPressed 표시)
    colorPressedAt = null;
    const pressed = webPressed;
    webPressed = false;
    holdGuideEl.classList.remove('show');
    mustRelease = false;
    if(phase === 'idle') resetGame();
    else if(phase === 'paused') resumeGame();
    else if(phase === 'ended'){
      if((pressed && now - endedAt > RESTART_AFTER_MS) || now - endedAt > ENDED_HOLD) resetGame();
    } else if(pressed) changeNailColor();
  }

  // dev ui 안의 모드 버튼
  const modeBtn = document.getElementById('mode-btn');
  function renderModeBtn(){ modeBtn.textContent = '모드: ' + (exhibitMode ? '전시용' : '웹'); }
  modeBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    exhibitMode = !exhibitMode;
    localStorage.setItem('nails-mode', exhibitMode ? 'exhibit' : 'web');
    renderModeBtn();
    webPressed = false;
    if(phase === 'playing' && exhibitMode && !gameOver) pauseGame();   // 전시용으로 바꾸면 손가락이 빠지고 버튼을 기다림
  });
  renderModeBtn();

  buildLives();

  // ===== 모드 — 이 버전은 하드모드(입) 하나뿐. 모드 전환 버튼은 숨김 (2026-11-12) =====
  let hardMode = true;
  const modeToggleBtn = document.getElementById('mode-toggle-btn');

  // ===== 하드모드: ml5 FaceMesh로 입 벌림/다뭄 감지 =====
  // "입을 벌리면 ready, 닫으면 cut"을 기존 click/space onCut()에 그대로 얹음 — 판정
  // 로직은 안 건드리고 트리거만 하나 더 추가. click/space는 테스트용으로 계속 살려둠.
  const MOUTH_OPEN_THRESHOLD = 0.4; // (입 벌린 세로거리)/(입 가로폭) 비율 — 카메라/거리별 재조정 필요, mouth-debug 보면서 조절
  // 랜드마크 노이즈로 인한 깜빡임 방지 — "새 인식 결과"가 연속 2번 같아야 상태를 바꿈.
  // [2026-11-14] 기준선 2개(열림>0.45·닫힘<0.35) 방식을 잠깐 넣었다가, 실제 플레이에서 열고 닫기가
  // 안 먹혀서(0.4 기준에 맞춰진 입 크기라 0.45를 못 넘거나 0.35 아래로 안 내려감) 이 방식으로 되돌림.
  const MOUTH_DEBOUNCE_SAMPLES = 2;

  // [최적화 2026-11-14] 얼굴 인식 속도 조절. ml5 detectStart는 화면 프레임마다 인식을 돌려서
  // 아이패드(사파리)에서는 인식이 메인 스레드를 거의 다 차지 → 물리·그리기가 밀려 렉.
  // 인식 1번에 걸린 시간을 재서, 인식이 시간의 절반 이상을 먹지 않게 간격을 자동으로 늘림.
  // 맥에선 최대 30회/초, 느린 기기에선 알아서 15~20회/초 정도로 내려감.
  const DETECT_MIN_INTERVAL_MS = 1000 / 30;
  const DETECT_MAX_INTERVAL_MS = 1000 / 10;

  const camVideo = document.getElementById('cam-video');
  const camOverlay = document.getElementById('cam-start');
  const camStartBtn = document.getElementById('cam-start-btn');
  const camStatus = document.getElementById('cam-status');
  const mouthDebugEl = document.getElementById('mouth-debug');
  const camMeshCanvas = document.getElementById('cam-mesh-canvas');
  const meshCtx = camMeshCanvas.getContext('2d');
  const devUiBtn = document.getElementById('dev-ui-btn');

  let faceMesh = null;
  let faceMeshReady = false;
  let cameraStream = null;
  let faces = [];
  let faceSeq = 0;       // 새 인식 결과가 들어올 때마다 +1
  let lastFaceSeq = 0;   // processMouth가 마지막으로 처리한 결과 번호
  let detectRunning = false;
  let detectBusy = false;
  let lastDetectAt = 0;
  let detectCostMs = 30; // 인식 1회 소요시간(지수평균)

  let stableMouthOpen = false;
  let mouthCandidate = false;
  let mouthStreak = 0;
  // [2026-12-17] 입으로 하는 게임인 걸 알게 — ml5가 잡은 입술 윤곽을 항상 실시간으로(카메라 영상은 안 띄움).
  // 손톱이 입 안으로: 뒤 캔버스(입 안 검정 + 아랫입술)는 손가락 아래, 앞 캔버스(윗입술)는 손가락 위 → 손톱 끝이 윗입술 뒤로 숨음
  const mouthBack = document.getElementById('mouth-back');
  const mouthFront = document.getElementById('mouth-front');
  const mouthCover = document.getElementById('mouth-cover');
  const mbCtx = mouthBack.getContext('2d'), mfCtx = mouthFront.getContext('2d');
  // MediaPipe FaceMesh 입술 윤곽 인덱스 — 입아귀(61/78 왼쪽, 291/308 오른쪽)에서 나눈 위·아래 반쪽
  const OUTER_LOWER = [61,146,91,181,84,17,314,405,321,375,291];
  const OUTER_UPPER = [61,185,40,39,37,0,267,269,270,409,291];
  const INNER_LOWER = [78,95,88,178,87,14,317,402,318,324,308];
  const INNER_UPPER = [78,191,80,81,82,13,312,311,310,415,308];
  const MOUTH_TOP_PX = parseFloat(getComputedStyle(mouthBack).top) || 48;   // 입 칸 가운데의 트랙 y (style.css .mouth-layer top)
  const MOUTH_W_FRAC = 0.5;
  const MOUTH_ANCHOR = 0.5;   // 입이 맞닿는 자리 = 캔버스 가운데 — 위아래로 똑같이 벌어지니 가운데
  const LIP_INK = '#1a2120', LIP_FILL = '#ec8a93', MOUTH_INSIDE = '#000';   // 선 색은 손가락 그림(nail.svg)에 맞춤, 면은 입술 분홍(12-28, 빨강 #e8302a → 연하게, 예전 #fff)   // 입 폭 = 캔버스 폭의 절반 — 크게 벌려도 위아래가 안 잘리게 정사각 칸
  let mouthDrawnSeq = -1;
  function drawMouthLive(face){
    const kp = face && face.keypoints;
    if(!kp || !kp[61] || !kp[291] || faceSeq === mouthDrawnSeq) return;   // 얼굴 없으면 마지막 모양 유지(흐리게)
    mouthDrawnSeq = faceSeq;
    const W = mouthBack.width, H = mouthBack.height;
    // [2026-12-17] 그림 기준점 = 윗·아랫입술 안쪽 가운데(13·14번)의 중간을 늘 같은 자리(가로 가운데, 세로 MOUTH_ANCHOR)에.
    // 다물면 13·14가 만나 그 자리 = 자르는 선(고정) → 판정은 그대로. 벌리면 위·아래 입술이 같이 벌어져 보임(예전 느낌).
    // (입술 전체 중심에 맞추면 다문 입 맞닿는 자리가 얼굴마다 어긋나고, 13번에 맞추면 윗입술이 굳어 보여서 이 방식으로)
    const cx = (kp[61].x + kp[291].x) / 2, cy = (kp[13].y + kp[14].y) / 2;
    const w = Math.hypot(kp[291].x - kp[61].x, kp[291].y - kp[61].y) || 1;
    const sc = (W * MOUTH_W_FRAC) / w;
    const pt = (i) => [W / 2 - (kp[i].x - cx) * sc, H * MOUTH_ANCHOR + (kp[i].y - cy) * sc];   // 거울처럼 좌우 뒤집음
    // [2026-12-17] 선만 손가락 그림체에 맞춤 — 가늘고 굵기가 살짝 고르지 않은 진한 선, 부드러운 곡선
    const pts = (idx) => idx.map(pt);
    const curve = (ctx, P, move) => {   // 점들을 지나는 부드러운 곡선(중간점 2차 곡선)
      if(move) ctx.moveTo(P[0][0], P[0][1]); else ctx.lineTo(P[0][0], P[0][1]);
      for(let k = 1; k < P.length - 1; k++){
        ctx.quadraticCurveTo(P[k][0], P[k][1], (P[k][0] + P[k + 1][0]) / 2, (P[k][1] + P[k + 1][1]) / 2);
      }
      ctx.lineTo(P[P.length - 1][0], P[P.length - 1][1]);
    };
    const trace = (ctx, idx, move) => curve(ctx, pts(idx), move);
    const inkLine = (ctx) => {   // 손그림 선: 굵은 선 + 살짝 비낀 가는 선 → 굵기가 고르지 않은 느낌
      ctx.strokeStyle = LIP_INK; ctx.lineWidth = 3.6; ctx.stroke();
      ctx.save(); ctx.translate(0.9, 0.6); ctx.lineWidth = 1.8; ctx.stroke(); ctx.restore();
    };
    const lip = (ctx, outer, inner) => {   // 바깥 반쪽 → 안쪽 반쪽(거꾸로)으로 닫은 입술 한 장
      ctx.beginPath(); trace(ctx, outer, true); trace(ctx, [...inner].reverse(), false); ctx.closePath();
      ctx.fillStyle = LIP_FILL; ctx.fill(); inkLine(ctx);
    };
    // 입아귀 두 점(바깥 61/291·안쪽 78/308 평균)을 잇는 선의 높이 → 트랙 y px
    const cssScale = mouthBack.getBoundingClientRect().height / H || 0.6;
    // 자르는 선 = 그림 기준점(다문 입이 맞닿는 자리)이라 늘 같은 높이 → 손가락도 입 따라 출렁이지 않음
    biteLineY = MOUTH_TOP_PX + (H * MOUTH_ANCHOR - H / 2) * cssScale;
    for(const ctx of [mbCtx, mfCtx]){ ctx.clearRect(0, 0, W, H); ctx.lineJoin = 'round'; ctx.lineCap = 'round'; }
    // 뒤: 입 안(검정) + 아랫입술
    mbCtx.beginPath(); trace(mbCtx, INNER_UPPER, true); trace(mbCtx, [...INNER_LOWER].reverse(), false); mbCtx.closePath();
    mbCtx.fillStyle = MOUTH_INSIDE; mbCtx.fill();
    lip(mbCtx, OUTER_LOWER, INNER_LOWER);
    // 앞: 윗입술 위쪽은 바탕색으로 덮어서 윗입술을 뚫고 나온 손톱이 안 보이게(입아귀 사이 폭만) + 윗입술
    const [lx] = pt(OUTER_UPPER[0]), [rx] = pt(OUTER_UPPER[OUTER_UPPER.length - 1]);
    mfCtx.beginPath(); mfCtx.moveTo(lx, 0); mfCtx.lineTo(rx, 0); trace(mfCtx, [...OUTER_UPPER].reverse(), false); mfCtx.closePath();
    mfCtx.fillStyle = getComputedStyle(document.body).backgroundColor || '#fff'; mfCtx.fill();
    lip(mfCtx, OUTER_UPPER, INNER_UPPER);
    // 캔버스 위쪽 덮개도 입아귀 사이 폭·위치에 맞춤
    mouthCover.style.width = ((rx - lx) * cssScale) + 'px';
    mouthCover.style.marginLeft = (((lx + rx) / 2 - W / 2) * cssScale) + 'px';
  }

  let readyForSwap = false; // 컷 끝나고 다음 라운드로 넘어갈 준비(입 다시 벌리길) 대기 중인지
  let devUiOn = false;

  // 입 아귀(61/291)와 입술 안쪽 위/아래(13/14) — MediaPipe FaceMesh 표준 인덱스.
  // 입 폭으로 나눠서 정규화 → 카메라와의 거리가 달라져도 비율은 비교적 일정하게 유지됨.
  function getMouthOpenRatio(face){
    const kp = face.keypoints;
    const top = kp[13], bottom = kp[14], left = kp[61], right = kp[291];
    if(!top || !bottom || !left || !right) return 0;
    const openDist = Math.hypot(bottom.x - top.x, bottom.y - top.y);
    const mouthWidth = Math.hypot(right.x - left.x, right.y - left.y);
    return mouthWidth > 0 ? openDist / mouthWidth : 0;
  }

  // 실제 카메라 영상은 화면에 안 그리고, ml5가 잡은 랜드마크 점만 캔버스에 그림
  // (video 엘리먼트는 detectStart용 소스로만 쓰이고 항상 display:none).
  function drawMeshPreview(face){
    meshCtx.fillStyle = '#111';
    meshCtx.fillRect(0, 0, camMeshCanvas.width, camMeshCanvas.height);
    if(!face) return;
    meshCtx.fillStyle = '#4dff4d';
    for(const p of face.keypoints){
      meshCtx.fillRect(p.x - 1, p.y - 1, 2, 2);
    }
    meshCtx.fillStyle = '#ff3b3b';
    [13, 14, 61, 291].forEach(i => {
      const p = face.keypoints[i];
      if(!p) return;
      meshCtx.beginPath();
      meshCtx.arc(p.x, p.y, 2.5, 0, Math.PI * 2);
      meshCtx.fill();
    });
  }

  // 개발용: M 키를 누르고 있으면 입 벌림(떼면 다뭄 → 컷). 카메라 없이 흐름 확인할 때.
  let devMouthKey = false;
  document.addEventListener('keydown', (e)=>{ if(e.code === 'KeyM') devMouthKey = true; });
  document.addEventListener('keyup', (e)=>{ if(e.code === 'KeyM') devMouthKey = false; });

  let camMouthOpen = false; // 카메라로 본 입 상태(떨림 걸러낸 값). 최종 상태 = 이것 || M 키

  function processMouth(){
    if(!hardMode) return;

    const face = faces && faces[0];
    const ratio = face ? getMouthOpenRatio(face) : 0;
    if(faceMesh && face && faceSeq !== lastFaceSeq){
      lastFaceSeq = faceSeq;
      // 얼굴이 잠깐 안 잡히는 프레임은 건너뜀 — "다뭄"으로 치면 잘못 컷됨
      const rawMouthOpen = ratio > MOUTH_OPEN_THRESHOLD;
      if(rawMouthOpen === mouthCandidate){
        mouthStreak++;
      } else {
        mouthCandidate = rawMouthOpen;
        mouthStreak = 1;
      }
      if(mouthStreak >= MOUTH_DEBOUNCE_SAMPLES){
        camMouthOpen = mouthCandidate;
      }
    }
    const prevStable = stableMouthOpen;
    stableMouthOpen = camMouthOpen || devMouthKey;

    if(devUiOn){
      mouthDebugEl.textContent = `mouth: ${ratio.toFixed(2)} (th ${MOUTH_OPEN_THRESHOLD}) — ${stableMouthOpen ? 'OPEN (ready)' : 'CLOSED'}${face ? '' : ' — no face'}\n${Math.round(1000 / frameMsEma)} fps · 최악 ${Math.round(worstFrameMs)}ms(2초) · 색 버튼 ${COLOR_BUTTON < 0 ? '없음' : COLOR_BUTTON}${learnColorBtn ? ' (파란 버튼을 누르세요)' : ' (B 키로 다시 배우기)'} · 눌린 패드 [${padPressedNow.join(',')}]\n얼굴인식 ${Math.round(detectCostMs)}ms/${Math.round(Math.min(DETECT_MAX_INTERVAL_MS, Math.max(DETECT_MIN_INTERVAL_MS, detectCostMs * 2)))}ms마다`;
      drawMeshPreview(face);
    }

    // 벌림 → 다뭄으로 바뀌는 순간 = cut 액션 (스페이스/클릭이랑 동일한 onCut 호출)
    if(prevStable && !stableMouthOpen && phase === 'playing' && !locked && !gameOver){
      onCut();
    }

    // "입을 벌리고 있어야 다음 손가락으로 넘어감" — 컷 후 최소 지연이 지나고, 입이 다시
    // 열린 상태를 확인해야만 실제로 다음 라운드로 스왑함.
    if(readyForSwap && stableMouthOpen && phase === 'playing'){
      readyForSwap = false;
      startSwap();
    }
    setGuide(readyForSwap && !stableMouthOpen && phase === 'playing');
    drawMouthLive(face);
  }

  function updateDevUiVisibility(){
    const show = hardMode && devUiOn;
    camMeshCanvas.classList.toggle('hidden', !show);
    mouthDebugEl.classList.toggle('hidden', !show);
    modeBtn.classList.toggle('hidden', !show);
  }

  devUiBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    devUiOn = !devUiOn;
    devUiBtn.textContent = devUiOn ? 'dev ui: on' : 'dev ui: off';
    updateDevUiVisibility();
  });

  function detectLoop(now){
    if(!detectRunning) return;
    requestAnimationFrame(detectLoop);
    // [2026-11-14] 예전엔 플레이 중에만 인식(발열·배터리 절약) → [2026-12-17] 입술 그림이 늘 움직이게 항상 인식(M4 맥미니 전원 연결).
    const interval = Math.min(DETECT_MAX_INTERVAL_MS, Math.max(DETECT_MIN_INTERVAL_MS, detectCostMs * 2));
    if(detectBusy && now - lastDetectAt > 2000) detectBusy = false; // 인식이 멈춘 채 응답 없으면 다시 시도
    if(detectBusy || now - lastDetectAt < interval || camVideo.readyState < 2) return;
    detectBusy = true;
    lastDetectAt = now;
    const t0 = performance.now();
    Promise.resolve(faceMesh.detect(camVideo)).then(results => {
      faces = results || [];
      faceSeq++;
    }).catch(() => {}).finally(() => {
      detectCostMs = detectCostMs * 0.8 + (performance.now() - t0) * 0.2;
      detectBusy = false;
    });
  }

  function tryStart(){
    if(!faceMeshReady || !cameraStream) return;
    if(!detectRunning){
      detectRunning = true;
      requestAnimationFrame(detectLoop);
    }
    camOverlay.classList.add('hidden');
  }

  // 모델 로딩(특히 mediapipe 런타임의 WASM/모델 파일 다운로드)이 카메라 권한 요청 이후에야
  // 시작되면 두 대기시간이 순차로 더해져서 체감이 매우 느려짐 — 그래서 모델은 카메라 권한과
  // 무관하게 페이지 로드 즉시 백그라운드로 미리 받기 시작함(하드모드로 아직 전환 안 했어도).
  //
  // ml5.faceMesh(options, callback)의 반환값은 그냥 Promise고, detectStart 등이 실제로
  // 있는 모델 인스턴스는 콜백의 "인자"로 들어옴 — 반환값을 저장해서 쓰면
  // "detectStart is not a function"이 남(직접 콘솔로 확인함).
  // ml5를 못 받았으면(오프라인 등) 게임 전체가 멈추지 않게 건너뜀 — ?nocam(M 키)로는 계속 테스트 가능
  // refineLandmarks(눈동자까지 정밀 인식)는 입만 보는 이 게임엔 필요 없어서 끔 — 인식 비용 절약.
  // 입 인덱스(13/14/61/291)는 끈 상태(468점)에서도 그대로 유효.
  if(window.ml5) ml5.faceMesh({ maxFaces: 1, refineLandmarks: false, runtime: 'mediapipe' }, (model) => {
    faceMesh = model;
    faceMeshReady = true;
    tryStart();
  });

  function initCameraAndModel(){
    camStartBtn.disabled = true;
    camStatus.textContent = faceMeshReady ? '카메라 권한 요청 중...' : '카메라 권한 요청 중... (얼굴 인식 모델도 백그라운드에서 준비 중)';
    navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'user', width: { ideal: 320 }, height: { ideal: 240 } },
      audio: false,
    }).then(stream => {
      camVideo.srcObject = stream;
      camVideo.play();
      cameraStream = stream;
      if(!faceMeshReady) camStatus.textContent = '얼굴 인식 모델 로딩 중...';
      tryStart();
    }).catch(err => {
      camStartBtn.disabled = false;
      camStatus.textContent = '카메라 접근 실패 — ' + err.message + ' (https 또는 localhost에서만 동작함)';
    });
  }

  function stopCamera(){
    detectRunning = false;
    if(cameraStream){
      cameraStream.getTracks().forEach(t => t.stop());
      cameraStream = null;
    }
    faces = [];
    stableMouthOpen = false;
    camMouthOpen = false;
    readyForSwap = false;
  }

  function enterHardMode(){
    hardMode = true;
    modeToggleBtn.textContent = 'Basic Mode';
    devUiBtn.classList.remove('hidden');
    camStatus.textContent = '';
    camStartBtn.disabled = false;
    camOverlay.classList.remove('hidden');
  }

  function enterBasicMode(){
    hardMode = false;
    modeToggleBtn.textContent = '하드모드';
    camOverlay.classList.add('hidden');
    devUiBtn.classList.add('hidden');
    devUiOn = false;
    devUiBtn.textContent = 'dev ui: off';
    updateDevUiVisibility();
    stopCamera();
  }

  modeToggleBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if(hardMode) enterBasicMode(); else enterHardMode();
  });

  // stopPropagation 필수 — 안 하면 이 클릭이 document의 전역 onCut 리스너까지 버블링돼서
  // "시작" 버튼 누르는 순간 몰래 컷 1회가 실행됨(그 결과가 700ms 뒤 readyForSwap=true로
  // 남아있다가, 플레이어가 처음 입을 벌리는 순간 조기 스왑되어 손가락이 겹쳐 보이는 원인이었음).
  camStartBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    initCameraAndModel();
  });

  modeToggleBtn.classList.add('hidden');
  if(!NO_CAM) enterHardMode();
  goIdle();
  requestAnimationFrame(tick);
})();
