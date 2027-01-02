#!/usr/bin/env python3
"""Godot 웹 게임들이 엔진(index.wasm 37.7MB)을 한 곳(godot-engine/4.7/)에서 같이 쓰게 함.
한 게임을 받은 브라우저는 다른 Godot 게임에서 엔진을 다시 안 받음.

쓰는 법 (main-index 폴더에서):  python3 godot-engine/share.py stargaze sofa take-your-seat
- 게임을 다시 내보내 복사했으면 그 게임 이름으로 다시 돌리면 됨.
- 엔진 파일이 공유본과 다르면(Godot 버전이 바뀜) 건드리지 않고 알려 줌 → 그 게임은 자기 엔진을 그대로 씀.
"""
import hashlib, json, os, re, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ENGINE = "godot-engine/4.7"
FILES = ["index.wasm", "index.audio.worklet.js", "index.audio.position.worklet.js"]
md5 = lambda p: hashlib.md5(open(p, "rb").read()).hexdigest()
for game in sys.argv[1:]:
    g = os.path.join(ROOT, game)
    html = os.path.join(g, "index.html"); s = open(html, encoding="utf-8").read()
    m = re.search(r"const GODOT_CONFIG = (\{.*?\});", s); cfg = json.loads(m.group(1))
    if cfg["executable"].endswith(ENGINE + "/index"): print(game, "이미 공유 중"); continue
    ok = True
    for f in FILES:
        shared, local = os.path.join(ROOT, ENGINE, f), os.path.join(g, f)
        if not os.path.exists(shared): open(shared, "wb").write(open(local, "rb").read())
        if md5(shared) != md5(local): ok = False; print(game, "엔진이 공유본과 다름(", f, ") → 그대로 둠")
    if not ok: continue
    exe = "../" + ENGINE + "/index"
    size = cfg["fileSizes"].pop("index.wasm")
    cfg.update(executable=exe, mainPack="index.pck"); cfg["fileSizes"][exe + ".wasm"] = size
    s = s.replace(m.group(1), json.dumps(cfg, ensure_ascii=False, separators=(",", ":")))
    open(html, "w", encoding="utf-8").write(s)
    for f in FILES: os.remove(os.path.join(g, f))
    print(game, "→ 공유 엔진 사용")
