// 박우성의 비밀 — 오프라인 전시용 서비스 워커 (2026-12-19)
// 인터넷 될 때 한 번 열면 아래 파일을 아이패드에 저장 → 그다음부터 인터넷 없이도 열림.
// 페이지·파일을 고치면 CACHE 이름의 숫자를 올려야 아이패드가 새 버전을 받음.
const CACHE = 'secret-v1';
const FILES = [
  "./",
  "index.html",
  "style.css",
  "manifest.json",
  "vendor/face_mesh/face_mesh.binarypb",
  "vendor/face_mesh/face_mesh.js",
  "vendor/face_mesh/face_mesh_solution_packed_assets.data",
  "vendor/face_mesh/face_mesh_solution_packed_assets_loader.js",
  "vendor/face_mesh/face_mesh_solution_simd_wasm_bin.data",
  "vendor/face_mesh/face_mesh_solution_simd_wasm_bin.js",
  "vendor/face_mesh/face_mesh_solution_simd_wasm_bin.wasm",
  "vendor/face_mesh/face_mesh_solution_wasm_bin.js",
  "vendor/face_mesh/face_mesh_solution_wasm_bin.wasm",
  "vendor/fonts/Pretendard-Bold.woff2",
  "vendor/fonts/Pretendard-Regular.woff2",
  "vendor/fonts/Pretendard-Thin.woff2",
  "vendor/ml5.min.js",
  "vendor/p5.min.js",
  "vendor/pretendard.css",
];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
// 저장해 둔 게 있으면 그걸 먼저(인터넷 없어도 됨), 없으면 인터넷에서 받아 저장
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || fetch(e.request).then((res) => {
      if (res.ok && new URL(e.request.url).origin === location.origin) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy));
      }
      return res;
    }))
  );
});
