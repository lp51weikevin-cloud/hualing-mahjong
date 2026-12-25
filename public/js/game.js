/* Multiplayer table view. Each client sees itself at the bottom. */
window.GameApp = (function () {
  'use strict';
  const T = THREE;
  const E = window.MahjongEngine;
  const headless = !!navigator.webdriver;

  let renderer = null;
  function ensureRenderer() {
    if (renderer) return renderer;
    renderer = new T.WebGLRenderer({ antialias: !headless, preserveDrawingBuffer: true });
    renderer.setPixelRatio(headless ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(GameViewport.width(), GameViewport.height(), false);
    renderer.shadowMap.enabled = !headless;
    renderer.shadowMap.type = T.PCFSoftShadowMap;
    renderer.outputColorSpace = T.SRGBColorSpace;
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.96;
    document.getElementById('stage').appendChild(renderer.domElement);
    renderer.domElement.addEventListener('pointerdown', onPointer);
    return renderer;
  }

  const scene = new T.Scene();
  scene.background = new T.Color('#0b0a14');
  const camera = new T.PerspectiveCamera(39, GameViewport.width() / GameViewport.height(), 0.1, 100);

  const tableModeGroup = new T.Group();
  scene.add(tableModeGroup);
  const dynamicTilesGroup = new T.Group();
  tableModeGroup.add(dynamicTilesGroup);
  const fxGroup = new T.Group();
  tableModeGroup.add(fxGroup);
  // My hand hangs in front of the camera, so it always spans the bottom of the screen.
  const handGroup = new T.Group();
  camera.add(handGroup);
  scene.add(camera);
  const tweens = [];
  let animState = { discards: null, melds: null, hand: null, drawn: null };

  let tableTopY = 0.96;
  let centerIndicator = null;
  const chairs = [null, null, null, null];
  const oppChars = {};
  let handMeshes = [];
  let claimFx = null;
  let claimFxTime = 0;
  let booted = false;
  let view = null;
  let mySeat = 0;
  let selectedIdx = -1;
  let peekMode = false;
  let awaitingDrawReveal = false;
  let lastDrawnKey = '';
  let throwAnim = null;
  let toastTimer = null;
  let peekHideTimer = null;
  const bubbleTimers = {};

  const SEATF = {
    0: { o: [0, 1], r: [1, 0], yaw: 0 },
    1: { o: [1, 0], r: [0, -1], yaw: Math.PI / 2 },
    2: { o: [0, -1], r: [-1, 0], yaw: Math.PI },
    3: { o: [-1, 0], r: [0, 1], yaw: -Math.PI / 2 },
  };
  const KIND_DEPTH = {
    cat: { front: 0.7385, back: 0.5468 },
    fox: { front: 0.7385, back: 0.704 },
    bear: { front: 0.7547, back: 0.6218 },
    rabbit: { front: 1.0984, back: 0.5952 },
  };
  const SEAT_Y = 0.64;
  const TABLE_EDGE = 1.72;
  const SEAT_RY = [Math.PI, -Math.PI / 2, 0, Math.PI / 2];
  const SEAT_DIR = [[0, 1], [1, 0], [0, -1], [-1, 0]];
  // Player close camera stays fixed. Side seats keep a slight far-side offset so
  // those faces remain in frame, while every chair still sits under its character.
  const PLAY_SIDE = {
    1: { scale: 0.78, z: -1.18 },
    2: { scale: 1.0 },
    3: { scale: 0.88, z: -1.02 },
  };
  const VIS_POS = {
    0: { pos: [0, SEAT_Y, 2.55], ry: Math.PI, scale: 1.0 },
    1: { pos: [2.62, SEAT_Y, 0], ry: -Math.PI / 2, scale: 0.94 },
    2: { pos: [0, SEAT_Y, -2.55], ry: 0, scale: 1.0 },
    3: { pos: [-2.62, SEAT_Y, 0], ry: Math.PI / 2, scale: 0.94 },
  };
  const PLAY_POS = {
    1: { pos: [2.50, SEAT_Y, -1.18], ry: -Math.PI / 2, scale: 0.78 },
    2: { pos: [0, SEAT_Y, -2.55], ry: 0, scale: 1.0 },
    3: { pos: [-2.50, SEAT_Y, -1.02], ry: Math.PI / 2, scale: 0.88 },
  };

  function seatLayout(vis, kind) {
    const play = !spectator;
    const side = play ? PLAY_SIDE[vis] : null;
    const scale = side ? side.scale : ((vis === 1 || vis === 3) ? 0.94 : 1);
    const depth = KIND_DEPTH[kind] || KIND_DEPTH.cat;
    const front = depth.front * scale;
    const back = depth.back * scale;
    const dist = TABLE_EDGE + front + 0.06;
    const chairDist = dist + Math.max(0.20, back - 0.22);
    const dir = SEAT_DIR[vis] || SEAT_DIR[0];
    let x = dir[0] * dist;
    let z = dir[1] * dist;
    if (side && side.z != null) z = side.z;
    const outward = chairDist - dist;
    return {
      pos: [x, SEAT_Y, z],
      ry: SEAT_RY[vis],
      scale,
      chair: [x + dir[0] * outward, 0, z + dir[1] * outward],
      chairRy: SEAT_RY[vis],
    };
  }

  // How the player's view is laid out: neighbours sit large in the corners, half turned to the table.
  // x / y / z = where they sit, size = character scale, chair = chair position and turn.
  function closeSeat(vis, kind) {
    const wide = tableAspect() > 1.7;
    if (vis === 2) return { x: 0, y: -0.62, z: -2.3, size: 1.284, chair: [0, -0.75, -3.5], ry: 0 };
    const s = vis === 1 ? 1 : -1, x = wide ? 3.75 : 2.82;
    return { x: s * x, y: -0.06, z: -0.2, size: kind === 'rabbit' ? 0.959 : 1.033, chair: [s * (x + 0.1), -0.6, -1.5], ry: -s * 0.45 };
  }
  // The cloth is wider than the tiles need, so the side walls move out by this much.
  const sideShift = () => (spectator ? 0 : tableAspect() > 1.7 ? 0.9 : 0.46);
  let tableObj = null;
  let widthNow = 0;
  function fitTable() {
    const w = spectator ? GameRoom.TW_ : tableAspect() > 1.7 ? 5.2 : 4.3;
    if (!tableObj || w === widthNow) return false;
    widthNow = w; tableObj.userData.setWidth(w);
    return true;
  }

  function spriteSeat(vis, kind) {
    const slot = seatLayout(vis, kind);
    const dir = SEAT_DIR[vis] || SEAT_DIR[0];
    const sideSeat = vis === 1 || vis === 3;
    const seatIn = spectator ? (sideSeat ? 0.28 : 0.22) : (sideSeat ? 0.58 : 0.34);
    return {
      slot,
      dir,
      x: slot.chair[0] - dir[0] * seatIn,
      z: slot.chair[2] - dir[1] * seatIn,
    };
  }

  function layoutChairs() {
    for (let vis = 0; vis < 4; vis++) {
      const ch = chairs[vis];
      if (!ch) continue;
      const abs = view ? absOf(vis) : vis;
      const kind = view && view.players[abs] ? view.players[abs].kind : 'cat';
      const seat = spriteSeat(vis, kind);
      // Pull the chair back along the seat ray so the tilted billboard clears the cushion and backrest.
      const chairBack = 0.36;
      if (spectator || vis === 0) {
        ch.position.set(seat.x + seat.dir[0] * chairBack, 0, seat.z + seat.dir[1] * chairBack);
        ch.rotation.y = seat.slot.chairRy;
        ch.scale.setScalar(1);
      } else {
        const c = closeSeat(vis, kind);
        ch.position.set(c.chair[0], c.chair[1], c.chair[2]);
        ch.rotation.y = c.ry;
        ch.scale.setScalar(1.25);
      }
      ch.visible = spectator || vis !== 0;
      ch.traverse((obj) => { if (obj.isMesh) obj.renderOrder = 0; });
    }
  }

  let spectator = false;
  function visOf(abs) { return spectator ? abs : (abs - mySeat + 4) % 4; }
  function absOf(vis) { return spectator ? vis : (vis + mySeat) % 4; }
  function seatPos(sf, along, out) {
    if (sf.o[0]) out += sideShift();
    return [sf.r[0] * along + sf.o[0] * out, sf.r[1] * along + sf.o[1] * out];
  }

  const elPlayUi = document.getElementById('playUi');
  const elTitleSub = document.getElementById('titleSub');
  const elStatus = document.getElementById('statusPill');
  const elActionBar = document.getElementById('actionBar');
  const elPeekBanner = document.getElementById('peekBanner');
  const elPeekPanel = document.getElementById('peekPanel');
  const elToast = document.getElementById('toastPill');
  const elBtnFlip = document.getElementById('btnFlip');
  const elBtnPeek = document.getElementById('btnPeek');
  const elBtnDraw = document.getElementById('btnDraw');
  const elBtnDiscard = document.getElementById('btnDiscard');
  const elEndModal = document.getElementById('endModal');
  const elEndBody = document.getElementById('endBody');
  const elPlayerInjury = document.getElementById('playerInjury');

  function tableAspect() {
    const w = GameViewport.width();
    const h = Math.max(1, GameViewport.height());
    return w / h;
  }
  // Low and close, like sitting at the table: faces first, cloth running down to the hand.
  function setPlayCamera(aspect) {
    camera.position.set(0, 4.5, 4.28);
    camera.lookAt(0, 1.05, -0.13);
    camera.fov = aspect > 1.7 ? 41 : 39 + Math.min(9, (1.7 - aspect) * 14);
  }
  function resetPlayCamera() {
    if (spectator) {
      camera.fov = 48;
      camera.position.set(0, 10.4, 0.15);
      camera.lookAt(0, 0.35, 0);
    } else {
      setPlayCamera(tableAspect());
    }
    camera.aspect = tableAspect();
    camera.updateProjectionMatrix();
  }

  function initScene() {
    ensureRenderer();
    GameRoom.init(scene, renderer);
    const table = GameRoom.makeTable();
    tableObj = table;
    fitTable();
    tableModeGroup.add(table);
    tableTopY = table.userData.top;
    for (let vis = 0; vis < 4; vis++) {
      const ch = GameRoom.makeChair();
      chairs[vis] = ch;
      tableModeGroup.add(ch);
    }
    layoutChairs();
    tableModeGroup.add(GameRoom.makeTeaCups(tableTopY));
    centerIndicator = GameRoom.makeCenterIndicator(tableTopY);
    tableModeGroup.add(centerIndicator);
    resetPlayCamera();
  }

  function showToast(msg, dur) {
    elToast.textContent = msg;
    elToast.style.display = 'block';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { elToast.style.display = 'none'; }, dur || 2000);
  }

  function showBubble(vis, text, dur) {
    const el = document.getElementById('bub' + vis);
    if (!el) return;
    el.textContent = text;
    el.style.display = 'block';
    clearTimeout(bubbleTimers[vis]);
    bubbleTimers[vis] = setTimeout(() => { el.style.display = 'none'; }, dur || 1800);
  }

  function clearGroup(g) {
    while (g.children.length) g.remove(g.children[0]);
  }

  function layFlat(tileId, yaw, scale) {
    const g = new T.Group();
    const id = tileId < 0 ? 0 : tileId;
    const d = GameTiles3D.createTile(id, { hidden: tileId < 0 });
    d.rotation.x = tileId < 0 ? Math.PI / 2 : -Math.PI / 2;
    d.scale.setScalar(scale);
    g.add(d);
    g.rotation.y = yaw;
    return g;
  }

  function rebuildOpponents() {
    Object.keys(oppChars).forEach((k) => {
      tableModeGroup.remove(oppChars[k].obj);
      delete oppChars[k];
    });
    if (!view) return;
    layoutChairs();
    const visFrom = spectator ? 0 : 1;
    for (let vis = visFrom; vis <= 3; vis++) {
      const abs = absOf(vis);
      const p = view.players[abs];
      const seat = spriteSeat(vis, p.kind);
      const slot = seat.slot;
      const obj = GameChars.createCharacter(p.kind, { seatIdx: abs, mode: 'table', scale: 1 });
      const near = spectator ? null : closeSeat(vis, p.kind);
      if (near) obj.position.set(near.x, near.y, near.z);
      else obj.position.set(seat.x + seat.dir[0] * 0.14, 0.4, seat.z + seat.dir[1] * 0.14);
      obj.rotation.y = 0;
      obj.scale.setScalar(near ? near.size : slot.scale * 0.62);
      if (obj.userData.shadow && !obj.userData.sprite25d) obj.userData.shadow.position.y = 0.012 - slot.pos[1];
      tableModeGroup.add(obj);
      GameChars.setInjury(obj, p.injury || 0);
      oppChars[abs] = { obj, vis, basePos: obj.position.clone() };
      const badge = document.getElementById('rageBadge' + vis);
      const nameEl = document.getElementById('rageName' + vis);
      if (nameEl) nameEl.textContent = (p.nickname || p.charName);
      if (badge) {
        badge.dataset.seat = String(abs);
        badge.hidden = false;
      }
    }
  }

  function updateRageHud() {
    if (!view) return;
    const rageFrom = spectator ? 0 : 1;
    for (let vis = rageFrom; vis <= 3; vis++) {
      const p = view.players[absOf(vis)];
      const v = Math.min(100, Math.max(0, Math.round(p.anger || 0)));
      const fill = document.getElementById('rageFill' + vis);
      const val = document.getElementById('rageVal' + vis);
      if (fill) {
        fill.style.width = v + '%';
        fill.style.background = v >= 75 ? 'linear-gradient(90deg,#ff6b4a,#d92018)' : (v >= 40 ? 'linear-gradient(90deg,#f5b942,#e06d1b)' : 'linear-gradient(90deg,#7cc96b,#45a149)');
      }
      if (val) val.textContent = v + '%';
      const badge = document.getElementById('rageBadge' + vis);
      if (badge) { badge.classList.toggle('hot', v >= 75); badge.classList.toggle('ting', !!p.ting); }
      const seated = oppChars[absOf(vis)];
      if (seated) seated.obj.userData.anger = v;
      if (badge) {
        let face = badge.querySelector('.rageFace');
        if (!face) {
          face = document.createElement('img');
          face.className = 'rageFace';
          face.alt = '';
          badge.insertBefore(face, badge.firstChild);
        }
        const oc = oppChars[p.seat];
        const pose = (oc && oc.obj.userData.pose) || ((p.injury | 0) > 0 ? 'battered' : 'normal');
        const src = GameChars.spriteUrl(p.kind, pose);
        if (face.getAttribute('src') !== src) face.src = src;
      }
    }
  }

  function myHand() {
    if (!view) return [];
    return (view.players[mySeat].hand || []).slice();
  }

  function visibleHand() {
    const raw = myHand();
    if (awaitingDrawReveal && view.turn === mySeat && view.drawn != null) {
      const idx = raw.lastIndexOf(view.drawn);
      if (idx >= 0) raw.splice(idx, 1);
      return { base: E.sortTiles(raw), drawn: null };
    }
    if (view.turn === mySeat && view.phase === 'discard' && view.drawn != null) {
      const idx = raw.lastIndexOf(view.drawn);
      if (idx >= 0) {
        const d = raw.splice(idx, 1)[0];
        return { base: E.sortTiles(raw), drawn: d };
      }
    }
    return { base: E.sortTiles(raw), drawn: null };
  }

  const CLAIM_RING_TEX = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const g = c.getContext('2d');
    g.strokeStyle = '#ff5a1f'; g.lineWidth = 20;
    g.beginPath(); g.arc(128, 128, 96, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = '#ffe36a'; g.lineWidth = 8;
    g.beginPath(); g.arc(128, 128, 96, 0, Math.PI * 2); g.stroke();
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t;
  })();

  function claimContext() {
    if (!view || !view.claim) return null;
    const t = view.claim.tile;
    const hand = new Set();
    const opts = view.claim.options || {};
    if (opts.pon || opts.kan) hand.add(t);
    if (opts.chi) opts.chi.forEach((cb) => cb.forEach((x) => hand.add(x)));
    return { from: view.claim.from, tile: t, handTiles: hand };
  }

  /* ---------- small tweens: tiles fly, slide and settle ---------- */
  const easeOut = (p) => 1 - Math.pow(1 - p, 3);
  function tween(obj, from, to, t0, dur, arc, flip) {
    const tw = { obj, from: new T.Vector3(from.x, from.y, from.z), to, t0, dur, arc: arc || 0, flip: !!flip };
    stepTween(tw, performance.now());
    tweens.push(tw);
  }
  function stepTween(tw, now) {
    const p = Math.max(0, Math.min(1, (now - tw.t0) / tw.dur)), e = easeOut(p);
    tw.obj.position.lerpVectors(tw.from, tw.to, e);
    if (tw.arc) tw.obj.position.y += Math.sin(p * Math.PI) * tw.arc;
    if (tw.flip) tw.obj.rotation.x = (1 - e) * 0.7;
    return p >= 1;
  }
  function stepTweens() {
    const now = performance.now();
    for (let i = tweens.length - 1; i >= 0; i--) if (stepTween(tweens[i], now)) tweens.splice(i, 1);
  }

  // Where the claimed tile was lying: its river spot, or in front of the player who threw it.
  function claimedFrom(m, last) {
    if (m.from == null || m.concealed) return { from: null, tile: -9 };
    const gone = view.players[m.from].discards.filter((d) => d.claimed);
    const tile = gone.length ? gone[gone.length - 1].tile : m.tiles[0];
    if (last && last.tile === tile) return { from: last, tile };
    const [x, z] = seatPos(SEATF[visOf(m.from)], 0, 0.85);
    return { from: { x, z }, tile };
  }

  // Gold ripple where a claimed set lands.
  const glows = [];
  function glow(pos, t0) {
    if (glows.some((g) => Math.abs(g.t0 - t0) < 5)) return;
    const m = new T.Mesh(new T.RingGeometry(0.2, 0.27, 40), new T.MeshBasicMaterial({ color: '#ffd35a', transparent: true, opacity: 0, depthTest: false, toneMapped: false }));
    m.rotation.x = -Math.PI / 2; m.position.set(pos.x, tableTopY + 0.02, pos.z); m.renderOrder = 21;
    fxGroup.add(m); glows.push({ m, t0 });
  }
  function stepGlows() {
    const now = performance.now();
    for (let i = glows.length - 1; i >= 0; i--) {
      const g = glows[i], p = (now - g.t0) / 600;
      if (p < 0) continue;
      g.m.scale.setScalar(1 + p * 2.6); g.m.material.opacity = Math.max(0, 0.95 * (1 - p));
      if (p >= 1) { fxGroup.remove(g.m); g.m.geometry.dispose(); g.m.material.dispose(); glows.splice(i, 1); }
    }
  }

  // Gold pointer over the newest discard.
  let latestMark = null;
  function markLatest(x, z, S) {
    latestMark = new T.Mesh(new T.ConeGeometry(0.05, 0.1, 4), new T.MeshBasicMaterial({ color: '#ffb300', toneMapped: false }));
    latestMark.rotation.x = Math.PI;
    latestMark.position.set(x, tableTopY + GameTiles3D.TD * S + 0.2, z - 0.06);
    latestMark.userData.y = latestMark.position.y;
    dynamicTilesGroup.add(latestMark);
  }

  function safeInset() {
    const cs = getComputedStyle(document.getElementById('safeProbe'));
    return { l: parseFloat(cs.paddingLeft) || 0, r: parseFloat(cs.paddingRight) || 0, b: parseFloat(cs.paddingBottom) || 0 };
  }

  function renderHand() {
    clearGroup(handGroup);
    handMeshes = [];
    handGroup.visible = !spectator && !!view;
    if (spectator || !view) return;
    const TW = GameTiles3D.TW, TH = GameTiles3D.TH, TD = GameTiles3D.TD;
    const claimCtx = claimContext();
    const { base, drawn } = visibleHand();
    const all = drawn != null ? base.concat([drawn]) : base.slice();
    if (selectedIdx >= all.length) selectedIdx = -1;
    const W = GameViewport.width(), H = GameViewport.height(), safe = safeInset();
    const usable = W - safe.l - safe.r - 16;
    // Largest tile that still lets a full 17-tile hand fit; the height cap keeps the table visible.
    const px = Math.min(usable / (17 * 1.03 + 0.3), H * 0.245 * TW / TH, 92);
    const hPx = px * TH / TW, floor = Math.max(6, safe.b * 0.6);
    document.documentElement.style.setProperty('--hand-h', Math.round(hPx + floor + 4) + 'px');
    const D = 2, u = 2 * D * Math.tan(camera.fov * Math.PI / 360) / H;
    const sc = px * u / TW, step = px * 1.03 * u, gap = drawn != null ? px * 0.3 * u : 0;
    const total = all.length * step + gap;
    const cx = (safe.l - safe.r) / 2 * u;
    const y0 = -H / 2 * u + (floor + hPx / 2) * u;
    const zf = -D - TD / 2 * sc;   // the face, not the centre, lies on the measured plane
    const old = animState.hand || [], used = new Set(), now = performance.now(), rec = [];
    const newDraw = drawn != null && animState.drawn !== view.wallRemaining + ':' + drawn;
    all.forEach((t, i) => {
      const isDrawn = drawn != null && i === all.length - 1;
      const x = cx - total / 2 + step * (i + 0.5) + (isDrawn ? gap : 0);
      const match = !!(claimCtx && claimCtx.handTiles.has(t));
      const ready = !match && !awaitingDrawReveal && !!(view.ting && !view.ting.on && view.ting.options.some((o) => o.discard === t));
      const y = y0 + (i === selectedIdx ? hPx * 0.2 * u : (match ? hPx * 0.1 * u : 0));
      const h = GameTiles3D.createTile(t, { crisp: true });
      h.scale.setScalar(sc);
      h.rotation.x = -0.16;
      h.position.set(x, y, zf);
      h.traverse((c) => {
        if (!c.isMesh) return;
        c.castShadow = false; c.receiveShadow = false;
        c.userData.handIdx = i; c.userData.tileId = t;
        handMeshes.push(c);
      });
      handGroup.add(h);
      if (isDrawn && newDraw) tween(h, { x: x + step * 0.6, y: y + hPx * 1.1 * u, z: zf }, h.position.clone(), now, 260, 0);
      else {
        const k = old.findIndex((o, j) => !used.has(j) && o.t === t);
        if (k >= 0) {
          used.add(k);
          if (Math.abs(old[k].x - x) > step * 0.05 || Math.abs(old[k].y - y) > step * 0.02) tween(h, { x: old[k].x, y: old[k].y, z: zf }, h.position.clone(), now, 200, 0);
        }
      }
      if (match || ready) {
        const ol = new T.Mesh(new T.PlaneGeometry(TW * 1.1, TH * 1.08), new T.MeshBasicMaterial({ color: match ? '#ff9d00' : '#19c37d', toneMapped: false }));
        ol.position.z = TD * 0.5 - 0.03;
        h.add(ol);
      }
      rec.push({ t, x, y });
    });
    animState.hand = rec;
    if (drawn != null) animState.drawn = view.wallRemaining + ':' + drawn;
  }

  // Name plates follow the people on screen.
  function placeBadges() {
    if (spectator) return;
    const W = GameViewport.width(), H = GameViewport.height(), safe = safeInset();
    camera.updateMatrixWorld(true);
    Object.keys(oppChars).forEach((seat) => {
      const oc = oppChars[seat], el = document.getElementById('rageBadge' + oc.vis);
      if (!el) return;
      const at = (y) => { const v = oc.basePos.clone(); v.y += y; v.project(camera); return [(v.x + 1) / 2 * W, (1 - v.y) / 2 * H]; };
      const w = el.offsetWidth || 120, h = el.offsetHeight || 34;
      const low = H < 480;
      let [x, y] = at(0);
      // Across the table: beside the head. Neighbours: against the screen edge, below the paws.
      if (oc.vis === 2) { x += w * 0.5 + H * 0.24; y = H * (low ? 0.17 : 0.2); }
      else { x = oc.vis === 3 ? 0 : W; y = H * (low ? 0.62 : 0.665); }
      x = Math.max(safe.l + 8 + w / 2, Math.min(W - safe.r - 8 - w / 2, x));
      y = Math.max(8 + h / 2, y);
      el.style.left = x + 'px'; el.style.top = y + 'px'; el.style.right = 'auto'; el.style.bottom = 'auto';
      el.style.transform = 'translate(-50%,-50%)';
      const bub = document.getElementById('bub' + oc.vis);
      if (bub) { bub.style.left = x + 'px'; bub.style.right = 'auto'; bub.style.top = Math.max(8, H * (oc.vis === 2 ? 0.3 : 0.44)) + 'px'; bub.style.transform = 'translateX(-50%)'; }
    });
  }

  function renderBoard() {
    clearGroup(dynamicTilesGroup);
    claimFx = null;
    if (!view) return;
    const claimCtx = claimContext();
    const fx = claimCtx ? { rings: [], handOutlines: [] } : null;
    const TW = GameTiles3D.TW, TH = GameTiles3D.TH, TD = GameTiles3D.TD;

    // Wall: tiles lie face down in two layers, jade side up.
    const WS = 0.54, gap = (TW + 0.012) * WS, WALL = 1.29;
    const stacks = Math.max(3, Math.round(10 * Math.max(0.25, Math.min(1, view.wallRemaining / 64))));
    (spectator ? [0, 1, 2, 3] : [1, 2, 3]).forEach((vis) => {
      const sf = SEATF[vis];
      for (let i = 0; i < stacks; i++) for (let layer = 0; layer < 2; layer++) {
        const [x, z] = seatPos(sf, (i - (stacks - 1) / 2) * gap, WALL);
        const d = layFlat(-1, sf.yaw, WS);
        d.position.set(x, tableTopY + TD * WS * (layer + 0.5) + 0.002, z);
        dynamicTilesGroup.add(d);
      }
    });

    const faceDownSeats = spectator ? [0, 1, 2, 3] : [absOf(1), absOf(2), absOf(3)];
    faceDownSeats.forEach((abs) => {
      const vis = visOf(abs);
      const opp2N = view.players[abs].handCount;
      const sf = SEATF[vis], s = 0.42, out = 1.56, g = TW * s + 0.006;
      for (let i = 0; i < opp2N; i++) {
        const along = (i - (opp2N - 1) / 2) * g;
        const [x, z] = seatPos(sf, along, out);
        const h = GameTiles3D.createTile(0, { hidden: true });
        h.scale.setScalar(s);
        h.rotation.y = Math.atan2(sf.o[0], sf.o[1]);
        h.position.set(x, tableTopY + TH * s / 2, z);
        dynamicTilesGroup.add(h);
      }
    });

    const prev = animState;
    const next = { discards: view.players.map((p) => p.discards.length), melds: view.players.map((p) => p.melds.length), kinds: view.players.map((p) => p.melds.map((m) => m.type)), hand: prev.hand, drawn: prev.drawn, fly: prev.fly, meldFx: prev.meldFx, lastPos: null };
    const fresh = !prev.discards || next.discards.some((n, i) => n < prev.discards[i]);
    const RIV_S = 0.72, RIV_OUT = 1.1, SIDE_S = 0.72, SIDE_OUT = 1.12;
    let lastEv = null;
    for (let i = view.events ? view.events.length - 1 : -1; i >= 0 && !lastEv; i--) if (view.events[i].type === 'discard') lastEv = view.events[i];
    if (!fresh) next.discards.forEach((n, i) => { if (n > prev.discards[i]) next.fly = { seat: i, n, t0: performance.now() }; });
    for (let abs = 0; abs < 4; abs++) {
      const vis = visOf(abs);
      const sf = SEATF[vis];
      const side = vis === 1 || vis === 3;
      const S = side ? SIDE_S : RIV_S;
      const rTW = TW * S + 0.006, rTH = TH * S + 0.006;
      const ROUT = side ? SIDE_OUT : RIV_OUT;
      const visibleDiscards = view.players[abs].discards.filter((d) => !d.claimed);
      visibleDiscards.forEach((dObj, i) => {
        const row = Math.floor(i / 6), col = i % 6;
        const along = (col - 2.5) * rTW;
        const out = ROUT - rTH / 2 - row * rTH;
        const [x, z] = seatPos(sf, along, out);
        const d = layFlat(dObj.tile, sf.yaw, S);
        d.position.set(x, tableTopY + TD * S / 2, z);
        dynamicTilesGroup.add(d);
        if (next.fly && next.fly.seat === abs && i === visibleDiscards.length - 1 && view.players[abs].discards.length === next.fly.n && !view.players[abs].discards[next.fly.n - 1].claimed) {
          const [sx, sz] = seatPos(sf, 0, vis === 0 ? 2.1 : 1.62);
          tween(d, { x: sx, y: tableTopY + 0.5, z: sz }, d.position.clone(), next.fly.t0, 300, 0.3, true);
          markLatest(x, z, S);
          next.lastPos = { x, z, tile: dObj.tile };
        }
        if (fx && claimCtx.from === abs && i === visibleDiscards.length - 1) {
          d.position.y += 0.045;
          const ring = new T.Mesh(
            new T.PlaneGeometry(TW * S * 2.5, TW * S * 2.5),
            new T.MeshBasicMaterial({ map: CLAIM_RING_TEX, transparent: true, depthWrite: false, depthTest: false })
          );
          ring.rotation.x = -Math.PI / 2;
          ring.position.set(x, tableTopY + 0.012, z);
          ring.renderOrder = 20;
          dynamicTilesGroup.add(ring);
          fx.rings.push(ring);
        }
      });
    }

    for (let abs = 0; abs < 4; abs++) {
      const fl = view.players[abs].flowers;
      if (!fl.length) continue;
      const sf = SEATF[visOf(abs)];
      const s = RIV_S * 0.7;
      fl.forEach((t, i) => {
        const row = Math.floor(i / 4), col = i % 4;
        const [x, z] = seatPos(sf, 0.84 + col * (TW * s + 0.005), RIV_OUT - TH * s / 2 - row * (TH * s + 0.005));
        const d = layFlat(t, sf.yaw, s);
        d.position.set(x, tableTopY + TD * s / 2, z);
        dynamicTilesGroup.add(d);
      });
    }

    for (let abs = 0; abs < 4; abs++) {
      const melds = view.players[abs].melds;
      if (!melds.length) continue;
      const vis = visOf(abs);
      const sf = SEATF[vis];
      const s = vis === 0 ? 0.62 : 0.50;
      const out = vis === 0 ? 1.26 : 1.5;
      let along = vis === 0 ? -0.74 : -0.95;
      melds.forEach((m, mi) => {
        const isNew = !fresh && prev.melds && (mi >= prev.melds[abs] || (prev.kinds && prev.kinds[abs][mi] !== m.type));
        if (isNew) next.meldFx = { key: abs + ':' + mi + ':' + m.type, t0: performance.now(), ...claimedFrom(m, prev.lastPos) };
        const mfx = next.meldFx && next.meldFx.key === abs + ':' + mi + ':' + m.type ? next.meldFx : null;
        const ci = mfx && mfx.from && !m.concealed ? m.tiles.indexOf(mfx.tile) : -1;
        m.tiles.forEach((t, ti) => {
          const [x, z] = seatPos(sf, along, out);
          const d = layFlat(t, sf.yaw, s);
          d.position.set(x, tableTopY + TD * s / 2, z);
          dynamicTilesGroup.add(d);
          if (mfx) {
            const [hx, hz] = seatPos(sf, along * 0.6, vis === 0 ? 2.0 : 1.75);
            const src = ti === ci ? { x: mfx.from.x, y: tableTopY + 0.12, z: mfx.from.z } : { x: hx, y: tableTopY + 0.45, z: hz };
            tween(d, src, d.position.clone(), mfx.t0 + (ti === ci ? 140 : ti * 50), ti === ci ? 420 : 300, ti === ci ? 0.55 : 0.15, ti !== ci);
            if (ti === 1) glow(d.position, mfx.t0 + 520);
          }
          along += TW * s + 0.005;
        });
        along += 0.035;
      });
    }

    animState = next;
    renderHand();

    if (centerIndicator) centerIndicator.userData.update(E.WIND_NAMES[view.roundWind], view.wallRemaining);
    const me = view.players[mySeat];
    if (spectator) {
      elTitleSub.textContent = '電視轉播 · ' + E.WIND_NAMES[view.roundWind] + '風局 · 剩 ' + view.wallRemaining + ' 張';
      elPlayerInjury.style.display = 'none';
    } else {
      elTitleSub.textContent = E.WIND_NAMES[view.roundWind] + '風局 · 剩 ' + view.wallRemaining + ' 張 · 資產 ' + assetText(view.assets ? view.assets[mySeat] : 5000);
      drawInjuryBadge(me);
    }
    if (fx) claimFx = fx;
    placeBadges();
    tableModeGroup.updateMatrixWorld(true);
  }

  function drawInjuryBadge(me) {
    const lvl = me.injury | 0;
    if (lvl <= 0) { elPlayerInjury.style.display = 'none'; return; }
    const cv = elPlayerInjury.querySelector('canvas');
    const g = cv.getContext('2d');
    const src = GameChars.spriteUrl(me.kind, 'battered');
    const img = new Image();
    const paint = () => {
      g.clearRect(0, 0, cv.width, cv.height);
      if (img.naturalWidth) {
        const k = Math.min(cv.width / img.naturalWidth, cv.height / img.naturalHeight);
        const dw = img.naturalWidth * k, dh = img.naturalHeight * k;
        g.drawImage(img, (cv.width - dw) / 2, (cv.height - dh) / 2, dw, dh);
      }
    };
    img.onload = paint;
    img.src = src;
    if (img.complete) paint();
    elPlayerInjury.querySelector('.piLbl').textContent = me.charName + ' · ' + GameChars.INJURY_NAMES[lvl];
    elPlayerInjury.style.display = 'block';
  }

  function tileFaceDataUrl(t) {
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(MahjongTiles.tileSVG(t));
  }

  // The ready-hand discard to offer: the selected tile if it works, otherwise the one with most tiles left.
  function tingPick(canDiscard) {
    const opts = canDiscard && view.ting && !view.ting.on ? view.ting.options : null;
    if (!opts) return null;
    if (selectedIdx < 0) return opts[0];
    const { base, drawn } = visibleHand();
    const tile = (drawn != null ? base.concat([drawn]) : base)[selectedIdx];
    return opts.find((o) => o.discard === tile) || null;
  }
  function waitPanel(waits, title) {
    const el = document.createElement('div');
    el.className = 'waits';
    const total = waits.reduce((n, w) => n + w.left, 0);
    el.innerHTML = '<div class="wt">' + title + '（剩 ' + total + ' 張）</div><div class="wr">' + waits.map((w) =>
      '<span class="w' + (w.left ? '' : ' none') + '"><img alt="' + E.tileName(w.t) + '" src="' + tileFaceDataUrl(w.t) + '"><i>' + w.left + '</i></span>').join('') + '</div>';
    return el;
  }

  function refreshUi() {
    if (!view) return;
    if (spectator) {
      elActionBar.style.display = 'none';
      elPeekBanner.style.display = 'none';
      elPeekPanel.style.display = 'none';
      const turnP = view.players[view.turn];
      if (view.phase === 'over') elStatus.textContent = view.result && view.result.type === 'win' ? '胡牌結算！' : '流局！';
      else if (view.phase === 'claim' || view.phase === 'rob') elStatus.textContent = '等待叫牌…';
      else elStatus.textContent = (turnP ? (turnP.nickname || turnP.charName) : '') + '出牌中…';
      if (view.phase === 'over') showEndSoon();
      else elEndModal.style.display = 'none';
      return;
    }
    const auto = !!(view.ting && view.ting.on);
    const isMyDiscard = view.phase === 'discard' && view.turn === mySeat && !auto;
    const needDraw = isMyDiscard && awaitingDrawReveal;
    const canDiscard = isMyDiscard && !awaitingDrawReveal;
    elBtnDraw.classList.toggle('glow', needDraw);
    elBtnDraw.classList.toggle('dim', !needDraw);
    elBtnDiscard.classList.toggle('glow', canDiscard && selectedIdx >= 0);
    elBtnDiscard.classList.toggle('dim', !canDiscard || selectedIdx < 0);
    elBtnPeek.classList.toggle('active', peekMode);
    elPeekBanner.style.display = peekMode ? 'block' : 'none';

    const turnP = view.players[view.turn];
    if (view.phase === 'over') elStatus.textContent = view.result && view.result.type === 'win' ? '胡牌結算！' : '流局！';
    else if (view.claim) elStatus.textContent = view.players[view.claim.from].charName + '打出 ' + E.tileName(view.claim.tile) + '！';
    else if (view.phase === 'claim' || view.phase === 'rob') elStatus.textContent = '等待其他玩家回應…';
    else if (auto) elStatus.textContent = '聽牌中，電腦代打';
    else if (needDraw) elStatus.textContent = '請按右側「摸牌」';
    else if (canDiscard) elStatus.textContent = selectedIdx >= 0 ? '按捨牌或點對手砸牌' : '輪到你出牌';
    else elStatus.textContent = (turnP ? (turnP.nickname || turnP.charName) : '') + '思考中…';

    elActionBar.innerHTML = '';
    const btns = [];
    const pick = tingPick(canDiscard);
    if (canDiscard) {
      (view.selfActions || []).forEach((a) => {
        if (a.type === 'tsumo') btns.push({ label: '自摸胡！', cls: 'hu', fn: () => GameNet.send({ t: 'tsumo' }) });
        else if (a.type === 'ankan' || a.type === 'kakan') btns.push({ label: (a.type === 'ankan' ? '暗槓 ' : '加槓 ') + E.tileName(a.tile), cls: 'meld', fn: () => GameNet.send({ t: 'kong', action: a }) });
      });
      if (pick) btns.push({ label: '聽牌 +1台', cls: 'ting', fn: () => { selectedIdx = -1; GameNet.send({ t: 'ting', tile: pick.discard }); } });
    } else if (auto) {
      // Declared: nothing left to press, only the waits are shown.
    } else if (view.claim) {
      const opts = view.claim.options || {};
      if (opts.hu) btns.push({ label: opts.rob ? '搶槓胡！' : '胡牌！', cls: 'hu', fn: () => GameNet.send({ t: 'claim', action: { type: 'hu' } }) });
      if (opts.kan) btns.push({ label: '槓', cls: 'meld', fn: () => GameNet.send({ t: 'claim', action: { type: 'kan' } }) });
      if (opts.pon) btns.push({ label: '碰', cls: 'meld', fn: () => GameNet.send({ t: 'claim', action: { type: 'pon' } }) });
      if (opts.chi) opts.chi.forEach((combo) => {
        btns.push({ label: '吃 ' + E.tileName(combo[0]) + E.tileName(combo[1]), cls: 'meld', fn: () => GameNet.send({ t: 'claim', action: { type: 'chi', combo } }) });
      });
      btns.push({ label: '過', cls: 'pass', fn: () => GameNet.send({ t: 'claim', action: { type: 'pass' } }) });
    }
    const waiting = auto && view.phase !== 'over';
    if (btns.length || waiting) {
      if (waiting) elActionBar.appendChild(waitPanel(view.ting.waits, '聽牌中，等這些牌'));
      else if (pick) elActionBar.appendChild(waitPanel(pick.waits, '打 ' + E.tileName(pick.discard) + ' 聽'));
      if (view.claim && !auto) {
        const ct = document.createElement('div');
        ct.id = 'claimTargetTile';
        ct.style.backgroundImage = 'url("' + tileFaceDataUrl(view.claim.tile) + '")';
        ct.innerHTML = '<span class="ctag">目標牌</span>';
        elActionBar.appendChild(ct);
      }
      btns.forEach((b) => {
        const el = document.createElement('button');
        el.className = 'actbtn ' + b.cls;
        el.textContent = b.label;
        el.addEventListener('click', () => { GameAudio.unlock(); b.fn(); });
        elActionBar.appendChild(el);
      });
      elActionBar.style.display = 'flex';
    } else elActionBar.style.display = 'none';

    if (view.phase === 'over') showEndSoon();
    else elEndModal.style.display = 'none';
  }

  // Let the winning call-out play before the settlement covers the table.
  function showEndSoon() {
    clearTimeout(endHoldTimer);
    // Just back from a brawl: the final state is still on its way.
    if (afterBrawl || finaleDue) elEndModal.style.display = 'none';
    if (afterBrawl) return;
    const left = endHoldUntil - performance.now();
    if (left > 0) { endHoldTimer = setTimeout(() => { if (view && view.phase === 'over' && !GameBrawl.isActive()) showEndSoon(); }, left); return; }
    if (GameFinale.active()) return;
    if (!finaleDue) { showEndModal(); return; }
    finaleDue = false;
    GameFinale.play(view, () => { if (view && view.phase === 'over' && !GameBrawl.isActive()) showEndModal(); });
  }

  function moneyText(n) {
    const v = Math.round(Number(n) || 0);
    const abs = Math.abs(v).toLocaleString('en-US');
    if (v > 0) return '+$' + abs;
    if (v < 0) return '-$' + abs;
    return '$0';
  }
  function assetText(n) {
    const v = Math.round(Number(n) || 0);
    return (v < 0 ? '-$' : '$') + Math.abs(v).toLocaleString('en-US');
  }

  function showEndModal() {
    const r = view.result;
    const board = view.settlement;
    if (!r && !board) return;
    let html = '<div class="end-head">本局結算與總資產排行榜</div>';
    if (r && r.type === 'win') {
      const winner = view.players[r.winner];
      const tiles = (r.concealed || []).map((t) => '<div class="end-tile">' + MahjongTiles.tileSVG(t) + '</div>').join('');
      const items = (r.items || []).map((it) => '<span class="tai-chip">' + it.name + ' +' + it.tai + '台</span>').join('');
      const how = r.winType === 'tsumo' ? '自摸' : '胡牌';
      html += '<div class="end-sub">' + (winner.nickname || winner.charName) + ' ' + how + '！共 ' + r.tai + ' 台</div>';
      if (tiles) html += '<div class="end-tiles">' + tiles + '</div>';
      if (items) html += '<div class="end-tais">' + items + '</div>';
    } else {
      html += '<div class="end-sub">' + (r && r.interrupted ? '亂鬥結束，本局流局' : '流局！') + '</div>';
    }
    const rows = board && board.rows ? board.rows : [];
    html += '<div class="rank-list">' + rows.map((row) => {
      const netCls = row.net > 0 ? 'pos' : (row.net < 0 ? 'neg' : '');
      const assetCls = row.assets < 0 ? 'neg' : '';
      const tag = row.debtTag ? '<span class="debt-tag">' + row.debtTag + '</span>' : '';
      const who = view.players[row.seat] || {};
      const hurt = (who.injury | 0) > 0 || (who.hp != null && who.hp <= 19);
      const face = GameChars.spriteUrl(row.kind, hurt ? 'battered' : 'normal');
      return '<div class="rank-row" data-seat="' + row.seat + '">' +
        '<div class="rank-who"><span class="rank-no">第' + row.rank + '名</span>' +
        '<img class="rank-face" alt="" src="' + face + '">' +
        '<span class="rank-name">' + (row.nickname || row.charName) + '</span></div>' +
        '<div class="rank-line"><span>麻將</span><b>' + row.mahjongText + '</b></div>' +
        '<div class="rank-line"><span>醫藥費</span><b>' + row.medicalText + '</b></div>' +
        '<div class="rank-line"><span>傢俱賠償</span><b>' + row.furnitureText + '</b></div>' +
        '<div class="rank-total"><span class="' + netCls + '">本局 ' + moneyText(row.net) + '</span>' +
        '<span class="' + assetCls + '">總資產 ' + assetText(row.assets) + '</span>' + tag + '</div>' +
        '</div>';
    }).join('') + '</div>';
    elEndBody.innerHTML = html;
    elEndModal.style.display = 'flex';
  }

  // Countdown beside the status text: 25 s to discard, 12 s to answer a claim.
  let clockEnd = 0;
  function paintClock() {
    const left = clockEnd ? Math.ceil((clockEnd - performance.now()) / 1000) : 0;
    if (left > 0) elStatus.dataset.clock = ' ' + left + ' 秒'; else delete elStatus.dataset.clock;
    elStatus.classList.toggle('hurry', left > 0 && left <= 5);
  }
  setInterval(paintClock, 250);

  function applyState(next) {
    clockEnd = next.clockMs != null ? performance.now() + next.clockMs : 0;
    paintClock();
    const prev = view;
    view = next;
    spectator = !!next.spectator;
    mySeat = spectator ? 0 : next.you;
    document.body.classList.toggle('spectator', spectator);
    layoutChairs();
    fitTable();
    if (!spectator) resetPlayCamera();
    if (window.GameDirector) {
      GameDirector.bindUi();
      const dir = GameDirector.getState();
      if (spectator && !dir.active) GameDirector.setActive(true);
      if (!spectator && dir.active) GameDirector.setActive(false);
    }
    maybeDirectorEvent(prev, next);
    if (!prev || prev.phase !== next.phase || prev.mode !== next.mode) realignSoon();
    const drawKey = next.turn + ':' + next.drawn + ':' + next.wallRemaining + ':' + next.phase;
    const auto = !!(next.ting && next.ting.on);
    if (auto) selectedIdx = -1;
    if (!auto && next.phase === 'discard' && next.turn === mySeat && next.drawn != null && drawKey !== lastDrawnKey) {
      awaitingDrawReveal = true;
      lastDrawnKey = drawKey;
    }
    if (!(next.phase === 'discard' && next.turn === mySeat && next.drawn != null)) {
      awaitingDrawReveal = false;
    }
    if (!prev || prev.players.map((p) => p.kind).join() !== next.players.map((p) => p.kind).join() || (prev && prev.you !== next.you) || (prev && !!prev.spectator !== spectator)) {
      rebuildOpponents();
    } else {
      next.players.forEach((p) => {
        if (!spectator && p.seat === mySeat) return;
        const oc = oppChars[p.seat];
        if (oc) GameChars.setInjury(oc.obj, p.injury || 0);
      });
    }
    const calls = prev ? callsBetween(prev, next) : [];
    if (next.fx && next.fx.type === 'discard') GameAudio.discard();
    if (next.fx && next.fx.type === 'meld') GameAudio.meld();
    // Announce once per ending; a page that loads into a finished hand goes straight to the ranking.
    if (next.phase !== 'over') { finaleDue = false; GameFinale.stop(); }
    else if ((prev && prev.phase !== 'over') || afterBrawl) finaleDue = true;
    if (next.mode !== 'brawl') afterBrawl = false;
    if (calls.some((c) => c.win)) endHoldUntil = performance.now() + 1150;
    updateRageHud();
    renderBoard();
    refreshUi();
    calls.forEach((c) => callOut(c.seat, c.text, c.cls));
    publishDebug();
  }

  /* ---------- 吃碰槓聽胡：every seat gets the same call-out ---------- */
  let endHoldUntil = 0, endHoldTimer = 0, finaleDue = false, afterBrawl = false;
  const CALL = { chi: ['吃', 'chi'], pon: ['碰', 'pon'], minkan: ['槓', 'kan'], ankan: ['暗槓', 'kan'], kakan: ['加槓', 'kan'] };
  function callsBetween(a, b) {
    const out = [];
    if (a.handIndex === b.handIndex) b.players.forEach((p, i) => {
      const old = (a.players[i] || {}).melds || [];
      p.melds.forEach((m, k) => {
        if (old[k] && old[k].type === m.type) return;
        const c = CALL[m.type] || (m.tiles.length > 3 ? CALL.minkan : CALL.pon);
        out.push({ seat: i, text: c[0], cls: c[1] });
      });
      if (p.ting && !(a.players[i] || {}).ting) out.push({ seat: i, text: '聽', cls: 'ting' });
    });
    if (b.phase === 'over' && a.phase !== 'over' && b.result && b.result.type === 'win') {
      out.push({ seat: b.result.winner, text: b.result.winType === 'tsumo' ? '自摸' : '胡', cls: 'hu', win: true });
    }
    return out;
  }
  function callOut(seat, text, cls) {
    if (elPlayUi.hidden) return;
    const oc = oppChars[seat], W = GameViewport.width(), H = GameViewport.height();
    let x = W / 2, y = H * 0.6;
    if (oc) {
      camera.updateMatrixWorld(true);
      const v = oc.basePos.clone(); v.y += 0.55; v.project(camera);
      x = (v.x + 1) / 2 * W; y = (1 - v.y) / 2 * H;
      oc.hopAt = performance.now();
      oc.obj.userData.smugT = 1.6;
    }
    const size = Math.max(54, Math.min(120, H * 0.19)) * (cls === 'hu' ? 1.35 : 1);
    const el = document.createElement('div');
    el.className = 'callout ' + cls;
    el.innerHTML = '<i></i><b></b>';
    el.lastChild.textContent = text;
    el.style.fontSize = size + 'px';
    el.style.left = Math.max(size * 1.1, Math.min(W - size * 1.1, x)) + 'px';
    el.style.top = Math.max(size * 0.8, Math.min(H - size, y)) + 'px';
    elPlayUi.appendChild(el);
    setTimeout(() => el.remove(), cls === 'hu' ? 1700 : 1250);
    if (cls !== 'chi' && cls !== 'pon' && cls !== 'kan') GameAudio.meld();
  }

  function meldLabel(kind) {
    if (kind === 'chi') return '吃！';
    if (kind === 'pon') return '碰！';
    if (kind === 'minkan' || kind === 'ankan' || kind === 'kakan') return '槓！';
    return '叫牌！';
  }

  let lastDirectorKey = '';
  function maybeDirectorEvent(prev, next) {
    if (!spectator || !window.GameDirector || !next) return;
    const fx = next.fx || {};
    const key = next.seq + ':' + (fx.type || '') + ':' + (fx.player == null ? '' : fx.player) + ':' + (fx.meld || '') + ':' + next.phase;
    if (key === lastDirectorKey) return;
    lastDirectorKey = key;
    if (fx.type === 'meld' && fx.player != null) {
      GameDirector.closeUp({ seat: fx.player, label: meldLabel(fx.meld), duration: 1800 });
      bubbleForSeatSafe(fx.player, meldLabel(fx.meld));
    } else if (next.phase === 'over' && next.result && next.result.type === 'win' && next.result.winner != null) {
      GameDirector.closeUp({ seat: next.result.winner, label: '胡！', duration: 2000 });
      bubbleForSeatSafe(next.result.winner, '胡！');
    }
  }

  function bubbleForSeatSafe(seat, text) {
    showBubble(visOf(seat), text, 1800);
  }

  function directorHelpers() {
    return {
      brawlActive: !!(window.GameBrawl && GameBrawl.isActive()),
      koSeat: (window.GameBrawl && GameBrawl.getKoSeat) ? GameBrawl.getKoSeat() : -1,
      seatPos: (seat) => {
        const oc = oppChars[seat];
        const kind = view && view.players[seat] ? view.players[seat].kind : 'cat';
        const slot = view ? seatLayout(spectator ? seat : visOf(seat), kind) : ((spectator ? VIS_POS : PLAY_POS)[seat] || VIS_POS[seat]);
        const ry = oc ? oc.obj.rotation.y : (slot ? slot.ry : 0);
        const face = { fx: Math.sin(ry), fz: Math.cos(ry) };
        if (oc) return { x: oc.basePos.x, y: oc.basePos.y, z: oc.basePos.z, fx: face.fx, fz: face.fz };
        return slot ? { x: slot.pos[0], y: slot.pos[1], z: slot.pos[2], fx: face.fx, fz: face.fz } : null;
      },
      brawlPos: (seat) => (window.GameBrawl && GameBrawl.getFighterPos) ? GameBrawl.getFighterPos(seat) : null,
    };
  }

  function enterBrawl(snap) {
    GameFinale.stop();
    finaleDue = false;
    afterBrawl = true;
    elPlayUi.hidden = true;
    handGroup.visible = false;
    tableModeGroup.visible = false;
    elEndModal.style.display = 'none';
    GameBrawl.start({
      scene, camera, mySeat, isHost: !!(view && view.host), spectator, snapshot: snap,
    });
    if (spectator && window.GameDirector) {
      const seat = snap && snap.triggerSeat != null ? snap.triggerSeat : -1;
      if (seat >= 0) GameDirector.closeUp({ seat, brawl: true, label: '掀桌！', duration: 1800 });
    }
    publishDebug();
  }

  function leaveBrawl() {
    GameBrawl.stop();
    tableModeGroup.visible = true;
    elPlayUi.hidden = false;
    realignSoon();
    if (!spectator) resetPlayCamera();
    if (view) {
      rebuildOpponents();
      renderBoard();
      refreshUi();
    }
    publishDebug();
  }

  function playThrow(from, to, tile) {
    const start = new T.Vector3(0, tableTopY + 0.3, visOf(from) === 0 ? 1.3 : 0);
    const oc = oppChars[to];
    const end = oc ? oc.basePos.clone().add(new T.Vector3(0, 1.3, 0)) : new T.Vector3(0, 1.3, -2.2);
    if (spectator || visOf(from) !== 0) {
      const src = oppChars[from];
      if (src) start.copy(src.basePos).add(new T.Vector3(0, 1.1, 0));
    }
    const fly = GameTiles3D.createTile(tile);
    fly.scale.setScalar(0.68);
    fly.position.copy(start);
    fxGroup.add(fly);
    throwAnim = { mesh: fly, start, end, startMs: performance.now(), durMs: 360, to };
    GameAudio.throwTile();
    if (spectator && window.GameDirector) {
      GameDirector.closeUp({ seat: to, label: '砸中！', duration: 1800 });
      showBubble(visOf(to), '好痛！', 1600);
    }
  }

  const raycaster = new T.Raycaster();
  const pointerNdc = new T.Vector2();
  function onPointer(e) {
    if (spectator || GameBrawl.isActive() || !view || view.phase === 'over') return;
    if (!renderer || e.target !== renderer.domElement) return;
    GameAudio.unlock();
    const rect = renderer.domElement.getBoundingClientRect();
    pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointerNdc, camera);
    if (!peekMode && handMeshes.length) {
      const hits = raycaster.intersectObjects(handMeshes, false);
      if (hits.length) {
        const idx = hits[0].object.userData.handIdx;
        if (selectedIdx === idx && view.phase === 'discard' && view.turn === mySeat && !awaitingDrawReveal) discardSelected();
        else { selectedIdx = idx; GameAudio.select(); renderBoard(); refreshUi(); }
        return;
      }
    }
    const boxes = Object.values(oppChars).map((o) => o.obj.userData.hitbox).filter(Boolean);
    const ohits = raycaster.intersectObjects(boxes, false);
    if (ohits.length) {
      const seat = ohits[0].object.userData.hitSeat;
      tapOpponent(seat);
    }
  }

  function tapOpponent(seat) {
    if (peekMode) {
      peekMode = false;
      GameNet.send({ t: 'peek', target: seat });
      refreshUi();
      return;
    }
    if (view.phase === 'discard' && view.turn === mySeat && !awaitingDrawReveal && selectedIdx >= 0) {
      const hand = visibleHand();
      const all = hand.drawn != null ? hand.base.concat([hand.drawn]) : hand.base;
      const tile = all[selectedIdx];
      selectedIdx = -1;
      GameNet.send({ t: 'throw', target: seat, tile });
      return;
    }
    showToast('先選一張手牌，輪到你時點對手就能砸牌');
  }

  function discardSelected() {
    if (!view || view.phase !== 'discard' || view.turn !== mySeat || awaitingDrawReveal) return;
    if (selectedIdx < 0) { showToast('請先點選一張手牌！'); return; }
    const hand = visibleHand();
    const all = hand.drawn != null ? hand.base.concat([hand.drawn]) : hand.base;
    const tile = all[selectedIdx];
    selectedIdx = -1;
    GameAudio.discard();
    GameNet.send({ t: 'discard', tile });
  }

  function publishDebug() {
    const oppHands = view ? view.players.filter((p) => p.seat !== mySeat).map((p) => p.hand) : [];
    window.__mj = {
      ready: booted,
      view,
      mySeat,
      myHand: view ? myHand() : [],
      spectator,
      allHands: view ? view.players.map((p) => p.hand) : [],
      opponentHands: oppHands,
      opponentHandCounts: view ? view.players.filter((p) => p.seat !== mySeat).map((p) => p.handCount) : [],
      phase: view && view.phase,
      turn: view && view.turn,
      claim: view && view.claim,
      brawlActive: GameBrawl.isActive(),
      brawlStage: GameBrawl.getStage(),
      injuries: view ? view.players.map((p) => p.injury) : [],
      awaitingDrawReveal,
      selectedIdx,
      claimHighlight: !!(view && view.claim),
      director: window.GameDirector ? GameDirector.getState() : null,
      modelsReady: !!(window.GameChars && GameChars.modelsReady && GameChars.modelsReady()),
      injuryBadge: elPlayerInjury.style.display !== 'none' ? {
        top: elPlayerInjury.getBoundingClientRect().top,
        bottom: elPlayerInjury.getBoundingClientRect().bottom,
        left: elPlayerInjury.getBoundingClientRect().left,
      } : null,
    };
  }

  let bootPromise = null;
  function boot() {
    if (bootPromise) return bootPromise;
    initScene();
    bootPromise = Promise.all([GameTiles3D.preloadAll(), GameChars.preloadAll()]).then(() => {
      booted = true;
      requestAnimationFrame(animate);
      publishDebug();
    }).catch((err) => {
      console.error(err);
      bootPromise = null;
      throw err;
    });
    return bootPromise;
  }

  let lastT = performance.now();
  let lastDraw = 0;
  let lastRender = 0;
  function animate(now) {
    requestAnimationFrame(animate);
    if (!renderer || document.hidden) return;
    if (headless && now - lastDraw < 80) return;
    lastDraw = now;
    const rawDt = Math.min(0.25, (now - lastT) / 1000);
    const dt = Math.min(0.05, rawDt);
    lastT = now;
    if (GameBrawl.isActive()) {
      GameBrawl.update(dt);
      GameChars.updateInjuries(dt);
    } else {
      stepTweens();
      stepGlows();
      if (latestMark) { latestMark.position.y = latestMark.userData.y + Math.sin(now / 170) * 0.035; latestMark.rotation.y = now / 500; }
      if (throwAnim) {
        const p = Math.min(1, (performance.now() - throwAnim.startMs) / throwAnim.durMs);
        const pos = new T.Vector3().lerpVectors(throwAnim.start, throwAnim.end, p);
        pos.y += Math.sin(p * Math.PI) * 1.15;
        throwAnim.mesh.position.copy(pos);
        throwAnim.mesh.rotation.x += dt * 16;
        if (p >= 1) {
          fxGroup.remove(throwAnim.mesh);
          GameAudio.bonk();
          const oc = oppChars[throwAnim.to];
          if (oc && oc.obj.userData.setPose) {
            oc.obj.userData.setPose('hit');
            updateRageHud();
            setTimeout(() => {
              if (oc.obj.userData.setPose) oc.obj.userData.setPose((oc.obj.userData.injuryLevel | 0) > 0 ? 'battered' : 'normal');
              updateRageHud();
            }, 700);
          }
          if (spectator) {
            const hit = throwAnim.end;
            const star = GameRoom.impactStar(hit.x, hit.y, hit.z, 0.28);
            fxGroup.add(star);
            setTimeout(() => { fxGroup.remove(star); }, 700);
          }
          throwAnim = null;
        }
      }
      if (claimFx) {
        claimFxTime += dt;
        const w = Math.sin(claimFxTime * 7);
        claimFx.rings.forEach((ring) => {
          const sc = 1 + w * 0.12;
          ring.scale.set(sc, sc, 1);
        });
      }
      GameChars.updateInjuries(dt);
      const tableTime = performance.now() / 1000;
      Object.keys(oppChars).forEach((seat) => {
        const oc = oppChars[seat];
        GameChars.updateTable(oc.obj, dt, tableTime, camera);
        if (!oc.hopAt) return;
        const p = (performance.now() - oc.hopAt) / 620;
        oc.obj.position.y = oc.basePos.y + (p < 1 ? Math.abs(Math.sin(p * Math.PI * 2)) * 0.2 * (1 - p * 0.5) : 0);
        if (p >= 1) oc.hopAt = 0;
      });
    }
    if (spectator && window.GameDirector) GameDirector.update(rawDt, camera, directorHelpers());
    if (!headless || now - lastRender > 320) {
      renderer.render(scene, camera);
      lastRender = now;
    }
  }

  elBtnFlip.addEventListener('click', () => { GameAudio.unlock(); GameNet.send({ t: 'flip' }); });
  elBtnPeek.addEventListener('click', () => { GameAudio.unlock(); peekMode = !peekMode; refreshUi(); });
  elBtnDraw.addEventListener('click', () => {
    GameAudio.unlock();
    if (!awaitingDrawReveal) return;
    awaitingDrawReveal = false;
    GameAudio.draw();
    renderBoard();
    refreshUi();
    publishDebug();
  });
  elBtnDiscard.addEventListener('click', discardSelected);
  [1, 2, 3].forEach((vis) => {
    const badge = document.getElementById('rageBadge' + vis);
    badge.addEventListener('click', () => {
      if (spectator) return;
      const seat = Number(badge.dataset.seat);
      if (!Number.isNaN(seat)) tapOpponent(seat);
    });
  });
  document.getElementById('btnMute').addEventListener('click', () => {
    const m = GameAudio.toggleMute();
    document.getElementById('btnMute').textContent = m ? '🔇' : '🔊';
  });
  document.getElementById('btnHelp').addEventListener('click', () => { document.getElementById('helpModal').style.display = 'flex'; });
  const elBtnFullscreen = document.getElementById('btnFullscreen');
  function fullscreenElement() {
    return document.fullscreenElement || document.webkitFullscreenElement || null;
  }
  function fullscreenSupported() {
    const root = document.documentElement;
    return !!(document.fullscreenEnabled || document.webkitFullscreenEnabled || root.requestFullscreen || root.webkitRequestFullscreen);
  }
  function syncFullscreenButton() {
    if (!elBtnFullscreen) return;
    if (!fullscreenSupported()) {
      elBtnFullscreen.hidden = true;
      return;
    }
    elBtnFullscreen.hidden = false;
    const on = !!fullscreenElement();
    elBtnFullscreen.title = on ? '離開全螢幕' : '全螢幕';
    elBtnFullscreen.textContent = on ? '⤢' : '⛶';
  }
  function toggleFullscreen() {
    const root = document.documentElement;
    if (fullscreenElement()) {
      const exit = document.exitFullscreen || document.webkitExitFullscreen;
      if (exit) Promise.resolve(exit.call(document)).catch(() => {});
      return;
    }
    const req = root.requestFullscreen || root.webkitRequestFullscreen;
    if (!req) {
      showToast('此瀏覽器無法直接全螢幕，請用 Safari 分享 → 加入主畫面', 3200);
      return;
    }
    Promise.resolve(req.call(root)).catch(() => {
      showToast('此瀏覽器無法直接全螢幕，請用 Safari 分享 → 加入主畫面', 3200);
    });
  }
  if (elBtnFullscreen) {
    elBtnFullscreen.addEventListener('click', toggleFullscreen);
    document.addEventListener('fullscreenchange', () => { syncFullscreenButton(); realignSoon(); });
    document.addEventListener('webkitfullscreenchange', () => { syncFullscreenButton(); realignSoon(); });
    syncFullscreenButton();
  }
  document.getElementById('helpClose').addEventListener('click', () => { document.getElementById('helpModal').style.display = 'none'; });
  document.getElementById('endNext').addEventListener('click', () => GameNet.send({ t: 'nextHand' }));
  document.getElementById('endFlip').addEventListener('click', () => GameNet.send({ t: 'flip', line: '不服氣！掀桌重來！！' }));
  function syncRendererSize() {
    if (!renderer) return;
    const stage = document.getElementById('stage');
    const rect = stage && stage.getBoundingClientRect ? stage.getBoundingClientRect() : null;
    const w = Math.max(1, Math.round((rect && rect.width > 1 ? rect.width : 0) || window.innerWidth || GameViewport.width()));
    const h = Math.max(1, Math.round((rect && rect.height > 1 ? rect.height : 0) || window.innerHeight || GameViewport.height()));
    const canvas = renderer.domElement;
    canvas.style.width = '';
    canvas.style.height = '';
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    if (!spectator && !(window.GameBrawl && GameBrawl.isActive && GameBrawl.isActive())) {
      setPlayCamera(camera.aspect);
    }
    camera.updateProjectionMatrix();
    if (view && !(window.GameBrawl && GameBrawl.isActive())) {
      // Turning the device changes how wide the table is and where people sit.
      if (fitTable()) { rebuildOpponents(); renderBoard(); }
      renderHand(); placeBadges();
    }
  }
  function realignView() {
    window.scrollTo(0, 0);
    if (window.GameViewport) GameViewport.sync();
    syncRendererSize();
  }
  function realignSoon() {
    realignView();
    if (window.GameViewport && GameViewport.settle) GameViewport.settle();
    [100, 350, 700].forEach((ms) => setTimeout(realignView, ms));
  }
  window.addEventListener('resize', realignSoon);
  window.addEventListener('orientationchange', realignSoon);
  window.addEventListener('pageshow', realignSoon);
  window.addEventListener('gameviewport', syncRendererSize);
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', realignSoon);
    window.visualViewport.addEventListener('scroll', realignView);
  }

  return {
    boot,
    applyState,
    enterBrawl,
    leaveBrawl,
    playThrow,
    showToast,
    showPeek(msg) {
      if (spectator) return;
      const sample = (msg.hand || []).slice(0, 8);
      elPeekPanel.innerHTML = '<div class="pk-title">偷看到 ' + msg.name + ' 的手牌（共 ' + msg.hand.length + ' 張）</div><div class="pk-row">' +
        sample.map((t) => '<div class="pk-tile">' + MahjongTiles.tileSVG(t) + '</div>').join('') + '</div>';
      elPeekPanel.style.display = 'block';
      clearTimeout(peekHideTimer);
      peekHideTimer = setTimeout(() => { elPeekPanel.style.display = 'none'; }, 2700);
      GameAudio.peek();
      if (msg.caught) GameAudio.caught();
    },
    toast: showToast,
    bubbleForSeat(seat, text) { showBubble(visOf(seat), text, 1800); },
    reactHit(seat) {
      const oc = oppChars[seat];
      if (!oc || !oc.obj.userData.setPose) return;
      oc.obj.userData.setPose('hit');
      updateRageHud();
      setTimeout(() => {
        if (oc.obj.userData.setPose) oc.obj.userData.setPose((oc.obj.userData.injuryLevel | 0) > 0 ? 'battered' : 'normal');
        updateRageHud();
      }, 700);
    },
    realignView,
    realignSoon,
    selectHand(i) { selectedIdx = i; renderBoard(); refreshUi(); publishDebug(); },
    getView: () => view,
    seatDebug() {
      const rows = [];
      Object.keys(oppChars).forEach((seat) => {
        const oc = oppChars[seat];
        const box = new T.Box3();
        oc.obj.traverse((obj) => {
          if (!obj.isMesh || obj.userData.hitSeat != null || obj === oc.obj.userData.hitbox || obj === oc.obj.userData.shadow) return;
          if (obj.material && obj.material.visible === false) return;
          box.expandByObject(obj);
        });
        const vis = oc.vis;
        const ch = chairs[vis];
        rows.push({
          seat: Number(seat),
          vis,
          kind: oc.obj.userData.kind,
          pos: oc.obj.position.toArray(),
          scale: oc.obj.scale.x,
          box: box.isEmpty() ? null : { min: box.min.toArray(), max: box.max.toArray() },
          chair: ch ? { pos: ch.position.toArray(), ry: ch.rotation.y, visible: ch.visible } : null,
        });
      });
      return { spectator, camera: { fov: camera.fov, pos: camera.position.toArray() }, rows, chairs: chairs.map((ch) => ch && ({ pos: ch.position.toArray(), visible: ch.visible })) };
    },
  };
})();
