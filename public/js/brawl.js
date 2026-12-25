/* Networked brawl renderer. Server owns positions, HP, props, and hits. */
window.GameBrawl = (function () {
  'use strict';
  const T = THREE;

  let active = false;
  let stage = 'idle';
  let scene = null, camera = null;
  let brawlGroup = null;
  let fighters = [];
  let props = [];
  let projectiles = [];
  let mySeat = 0;
  let isHost = false;
  let spectator = false;
  let latest = null;
  let onFlipDone = null;

  const joy = { active: false, pointerId: null, dx: 0, dy: 0, cx: 0, cy: 0, maxR: 46 };
  const punchState = { holding: false, holdTime: 0 };
  let inputAcc = 0;

  let elRoot, elBanner, elBannerSub, elTopBar, elTimer, elBackBtn, elJoy, elKnob, elPunch, elTags, elGrab, elKo;

  function ensureDom() {
    if (elRoot) return;
    elRoot = document.getElementById('brawlUi');
    elBanner = document.getElementById('flipBanner');
    elBannerSub = document.getElementById('flipBannerSub');
    elTopBar = document.getElementById('brawlTopBar');
    elTimer = document.getElementById('brawlTimer');
    elBackBtn = document.getElementById('brawlBackBtn');
    elJoy = document.getElementById('brawlJoy');
    elKnob = document.getElementById('brawlKnob');
    elPunch = document.getElementById('brawlPunch');
    elTags = document.getElementById('brawlTags');
    elGrab = document.getElementById('brawlGrab');
    elKo = document.getElementById('koBanner');

    elBackBtn.addEventListener('click', () => {
      if (!isHost) {
        if (window.GameApp) window.GameApp.toast('等房主按「坐回牌桌」');
        return;
      }
      GameNet.send({ t: 'sitBack' });
    });
    elGrab.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      if (stage !== 'fight') return;
      GameNet.send({ t: 'brawlInput', grab: true, dx: joy.dx, dy: joy.dy });
    });

    function joyStart(clientX, clientY, pid) {
      const rect = elJoy.getBoundingClientRect();
      joy.cx = rect.left + rect.width / 2;
      joy.cy = rect.top + rect.height / 2;
      joy.active = true;
      joy.pointerId = pid;
      joyMove(clientX, clientY);
    }
    function joyMove(clientX, clientY) {
      if (!joy.active) return;
      let dx = clientX - joy.cx;
      let dy = clientY - joy.cy;
      const dist = Math.hypot(dx, dy);
      if (dist > joy.maxR) { dx = dx / dist * joy.maxR; dy = dy / dist * joy.maxR; }
      joy.dx = dx / joy.maxR;
      joy.dy = dy / joy.maxR;
      elKnob.style.transform = 'translate(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px)';
    }
    function joyEnd() {
      joy.active = false; joy.pointerId = null; joy.dx = 0; joy.dy = 0;
      elKnob.style.transform = 'translate(0px,0px)';
      GameNet.send({ t: 'brawlInput', dx: 0, dy: 0 });
    }
    elJoy.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      try { elJoy.setPointerCapture(e.pointerId); } catch (err) {}
      joyStart(e.clientX, e.clientY, e.pointerId);
    });
    elJoy.addEventListener('pointermove', (e) => {
      if (!joy.active || (joy.pointerId != null && e.pointerId !== joy.pointerId)) return;
      e.preventDefault();
      joyMove(e.clientX, e.clientY);
    });
    elJoy.addEventListener('pointerup', (e) => { if (joy.pointerId === e.pointerId) joyEnd(); });
    elJoy.addEventListener('pointercancel', joyEnd);

    elPunch.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      if (stage !== 'fight') return;
      punchState.holding = true;
      punchState.holdTime = 0;
      elPunch.classList.add('charging');
    });
    function releasePunch() {
      if (!punchState.holding) return;
      const charged = punchState.holdTime >= 0.32;
      punchState.holding = false;
      punchState.holdTime = 0;
      elPunch.classList.remove('charging');
      if (stage === 'fight') GameNet.send({ t: 'brawlInput', punch: true, charged, dx: joy.dx, dy: joy.dy });
    }
    elPunch.addEventListener('pointerup', releasePunch);
    elPunch.addEventListener('pointercancel', releasePunch);
  }

  function makePropMesh(kind) {
    const g = new T.Group();
    if (kind === 'chair') {
      const ch = GameRoom.makeChair(); ch.scale.setScalar(0.72); g.add(ch);
    } else if (kind === 'tiles') {
      for (let i = 0; i < 3; i++) {
        const t = GameTiles3D.createTile((i * 7 + 3) % 34);
        t.scale.setScalar(0.95); t.rotation.x = -Math.PI / 2;
        t.position.y = GameTiles3D.TD * 0.5 + i * GameTiles3D.TD * 0.98;
        g.add(t);
      }
    } else if (kind === 'cushion') {
      const m = new T.MeshStandardMaterial({ color: '#6b2a24', roughness: 0.95 });
      const c = new T.Mesh(new T.RoundedBoxGeometry(0.62, 0.2, 0.62, 3, 0.09), m);
      c.position.y = 0.1; c.castShadow = true; g.add(c);
    } else {
      const cup = GameRoom.teaCup(); cup.scale.setScalar(1.7); g.add(cup);
    }
    return g;
  }

  /* ---- cartoon hit burst and dust ---- */
  const fxTex = {};
  let fx = [];
  function fxTexture(kind) {
    if (fxTex[kind]) return fxTex[kind];
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const g = c.getContext('2d');
    if (kind === 'burst') {
      g.translate(128, 128);
      [['#c8401a', 122, 62], ['#ffb52e', 98, 50], ['#fff3c4', 66, 34]].forEach(([col, a, b]) => {
        g.fillStyle = col; g.beginPath();
        for (let i = 0; i < 24; i++) { const r = i % 2 ? b : a * (i % 4 ? 0.8 : 1), q = i * Math.PI / 12; g.lineTo(Math.cos(q) * r, Math.sin(q) * r); }
        g.fill();
      });
    } else {
      [[90, 150, 52], [150, 140, 60], [120, 105, 46], [185, 165, 38], [60, 175, 34]].forEach(([x, y, r]) => {
        const q = g.createRadialGradient(x, y - r * 0.3, 2, x, y, r);
        q.addColorStop(0, 'rgba(255,236,205,.85)'); q.addColorStop(0.6, 'rgba(225,185,140,.5)'); q.addColorStop(1, 'rgba(200,150,100,0)');
        g.fillStyle = q; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
      });
    }
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace;
    return (fxTex[kind] = t);
  }
  function addFx(kind, x, y, z, size, life) {
    if (!brawlGroup || fx.length > 14) return;
    const s = new T.Sprite(new T.SpriteMaterial({ map: fxTexture(kind), transparent: true, depthTest: false, toneMapped: false }));
    s.position.set(x, y, z); s.renderOrder = 9; s.scale.setScalar(size * 0.4);
    brawlGroup.add(s);
    fx.push({ s, size, life, t: 0, rise: kind === 'puff' ? 0.5 : 0 });
  }
  function hitFx(target, from) {
    const now = performance.now();
    if (now - (target.fxAt || 0) < 220) return; // one burst per blow, even in a pile-up
    target.fxAt = now;
    const dx = from ? from.x - target.x : 0, dz = from ? from.z - target.z : 0, d = Math.hypot(dx, dz) || 1;
    addFx('burst', target.x + dx / d * 0.55, 1.3, target.z + dz / d * 0.55 + 0.3, 1.0, 0.24);
    addFx('puff', target.x, 0.2, target.z + 0.3, 1.1, 0.5);
  }
  function stepFx(dt) {
    fx = fx.filter((p) => {
      p.t += dt;
      const k = Math.min(1, p.t / p.life);
      p.s.scale.setScalar(p.size * (0.4 + 0.6 * Math.min(1, k * 3)));
      p.s.position.y += p.rise * dt;
      p.s.material.opacity = k < 0.55 ? 1 : 1 - (k - 0.55) / 0.45;
      if (k < 1) return true;
      brawlGroup.remove(p.s); p.s.material.dispose();
      return false;
    });
  }

  function buildArena(snap) {
    brawlGroup = new T.Group();
    scene.add(brawlGroup);
    const table = GameRoom.makeTable();
    const pivot = new T.Group();
    pivot.add(table);
    table.position.y = -GameRoom.TOP_Y / 2;
    pivot.rotation.order = 'YXZ';
    pivot.rotation.set(1.18, 0.42, 0.2);
    pivot.position.set(0.1, 1.62, -2.95);
    brawlGroup.add(pivot);
    brawlGroup.add(GameRoom.toppledChair(-5.2, -1.6, 1.2, 'tilt'));
    brawlGroup.add(GameRoom.toppledChair(5.3, -1.5, -1.0, 'back'));
    for (let i = 0; i < 36; i++) {
      const tl = GameTiles3D.createTile((i * 5) % 34);
      tl.scale.setScalar(0.82);
      tl.rotation.set(-Math.PI / 2, i * 0.7, 0);
      tl.position.set(((i * 37) % 100) / 10 - 5, GameTiles3D.TD * 0.42, -1 + ((i * 17) % 50) / 10);
      brawlGroup.add(tl);
    }

    GameRoom.setMood('brawl');

    elTags.innerHTML = '';
    fighters = snap.fighters.map((d) => {
      const obj = GameChars.createCharacter(d.kind, { mode: 'brawl' });
      obj.position.set(d.x, 0, d.z);
      obj.rotation.y = 0;
      obj.scale.setScalar(1);
      brawlGroup.add(obj);
      const tagEl = document.createElement('div');
      tagEl.className = 'tag' + (!spectator && d.seat === mySeat ? ' me' : '');
      tagEl.innerHTML = '<img class="tagFace" alt="" src="' + GameChars.spriteUrl(d.kind, d.pose || 'normal') + '"><div class="nm">' + d.name + '</div><div class="hp"><div class="fill" style="width:100%"></div><span>100</span></div>';
      elTags.appendChild(tagEl);
      return {
        seat: d.seat, kind: d.kind, obj, tagEl,
        fillEl: tagEl.querySelector('.fill'), hpSpan: tagEl.querySelector('.hp span'),
        x: d.x, y: d.y, z: d.z, ry: d.ry, tx: d.x, ty: d.y, tz: d.z, tryaw: d.ry,
        hp: d.hp, pose: d.pose,
      };
    });

    props = snap.props.map((p) => {
      const obj = makePropMesh(p.kind);
      obj.position.set(p.x, 0, p.z);
      brawlGroup.add(obj);
      return { id: p.id, kind: p.kind, obj };
    });
    projectiles = [];
  }

  function start(opts) {
    ensureDom();
    if (active) stop();
    scene = opts.scene;
    camera = opts.camera;
    mySeat = opts.mySeat;
    isHost = !!opts.isHost;
    spectator = !!opts.spectator;
    onFlipDone = opts.onReady;
    active = true;
    stage = 'flip';
    latest = opts.snapshot;
    buildArena(opts.snapshot);
    GameAudio.flip();
    elRoot.style.display = 'block';
    elBanner.style.display = 'block';
    elBannerSub.textContent = (opts.snapshot.triggerName ? opts.snapshot.triggerName + '：' : '') + (opts.snapshot.triggerLine || '不打了！掀桌！！');
    elTopBar.style.display = 'none';
    elJoy.style.display = 'none';
    elPunch.style.display = 'none';
    elGrab.style.display = 'none';
    elKo.style.display = 'none';
    elTags.style.display = 'none';
    elBackBtn.style.display = isHost ? 'inline-block' : 'none';
  }

  function applySnapshot(snap) {
    if (!active || !snap) return;
    latest = snap;
    stage = snap.stage;
    if (snap.stage === 'fight' || snap.stage === 'ko') {
      elBanner.style.display = 'none';
      elTopBar.style.display = 'flex';
      elJoy.style.display = spectator ? 'none' : 'block';
      elPunch.style.display = spectator ? 'none' : 'flex';
      elGrab.style.display = spectator ? 'none' : 'flex';
      elTags.style.display = 'block';
    }
    elTimer.textContent = snap.stage === 'fight' ? ('亂鬥倒數 ' + Math.ceil(snap.timeLeft) + ' 秒') : '亂鬥進行中';
    if (snap.stage === 'ko') {
      const who = snap.fighters.find((f) => f.seat === snap.koSeat);
      elKo.innerHTML = '<b>KO！</b><span>' + (who ? who.name : '有人') + ' 倒下了，大家回牌桌繼續打麻將～</span>';
      elKo.style.display = 'block';
    }
    snap.fighters.forEach((d) => {
      const f = fighters.find((x) => x.seat === d.seat);
      if (!f) return;
      f.tx = d.x; f.ty = d.y; f.tz = d.z; f.tryaw = d.ry;
      f.hp = d.hp;
      if (d.pose && d.pose !== f.pose && f.obj.userData.setPose) {
        f.pose = d.pose;
        f.obj.userData.setPose(d.pose);
      }
      f.obj.userData.holding = d.held >= 0;
      const face = f.tagEl.querySelector('.tagFace');
      if (face) {
        const src = GameChars.spriteUrl(f.kind, d.ko ? 'battered' : (d.pose || 'normal'));
        if (face.getAttribute('src') !== src) face.src = src;
      }
      f.fillEl.style.width = d.hp + '%';
      f.hpSpan.textContent = d.ko ? 'KO' : String(d.hp);
      if (d.ko && !f.ko) addFx('puff', f.x, 0.25, f.z + 0.3, 1.5, 0.6);
      f.ko = !!d.ko;
      f.walking = d.walking;
    });
    snap.props.forEach((p) => {
      const local = props.find((x) => x.id === p.id);
      if (!local) return;
      if (p.state === 'held') {
        const h = fighters.find((f) => f.seat === p.holder);
        if (h) {
          const hand = GameChars.handWorldPos && GameChars.handWorldPos(h.obj);
          if (hand) local.obj.position.copy(hand);
          else local.obj.position.set(h.x, (h.obj.userData.topY || 2.0) + 0.18, h.z);
        }
      } else if (p.state === 'ground') {
        local.obj.position.set(p.x, 0, p.z);
        local.obj.visible = true;
      } else {
        local.obj.visible = false;
      }
    });
    // projectiles shown as the hidden prop mesh moved along the arc
    (snap.projectiles || []).forEach((pr) => {
      const local = props.find((x) => x.id === pr.prop);
      if (!local) return;
      local.obj.visible = true;
      local.obj.position.set(pr.x, pr.y, pr.z);
    });
    const me = snap.fighters.find((f) => f.seat === mySeat);
    if (me) {
      if (me.held >= 0) {
        elGrab.classList.add('holding');
        elGrab.querySelector('.gtx').textContent = '丟出！';
        elGrab.querySelector('.gsub').textContent = '砸向對手';
      } else {
        elGrab.classList.remove('holding');
        elGrab.querySelector('.gtx').textContent = '撿起';
        elGrab.querySelector('.gsub').textContent = '靠近物品';
      }
    }
    (snap.events || []).forEach((ev) => {
      const who = fighters.find((f) => f.seat === ev.seat);
      if (ev.type === 'punch') { GameAudio.punch(); if (who) who.obj.userData.punchT = 0.36; }
      if (ev.type === 'hit') { GameAudio.bonk(); if (who) hitFx(who, fighters.find((f) => f.seat === ev.from)); }
      if (ev.type === 'pickup') GameAudio.select();
      if (ev.type === 'throwProp') GameAudio.throwTile();
      if (ev.type === 'hit' && ev.ko) GameAudio.ko();
    });
  }

  function stop() {
    if (brawlGroup && scene) scene.remove(brawlGroup);
    GameRoom.setMood('table');
    brawlGroup = null;
    fx = [];
    fighters = [];
    props = [];
    active = false;
    stage = 'idle';
    if (elRoot) elRoot.style.display = 'none';
    if (elKo) elKo.style.display = 'none';
  }

  const _v = new T.Vector3();
  const aim = { x: 0 };
  function updateTags() {
    if (!fighters.length || !elTags || elTags.style.display === 'none') return;
    const W = GameViewport.width(), H = GameViewport.height();
    for (const f of fighters) {
      const topY = (f.obj.userData.topY || 1.9) + 0.35;
      _v.set(f.x, f.y + topY, f.z).project(camera);
      const sx = (_v.x * 0.5 + 0.5) * W;
      const sy = (-_v.y * 0.5 + 0.5) * H;
      f.tagEl.style.transform = 'translate(' + (sx - 50).toFixed(0) + 'px,' + (sy - 36).toFixed(0) + 'px)';
    }
  }

  function update(dt) {
    if (!active) return;
    if (punchState.holding) punchState.holdTime += dt;
    inputAcc += dt;
    if (!spectator && stage === 'fight' && inputAcc >= 0.05) {
      inputAcc = 0;
      GameNet.send({ t: 'brawlInput', dx: joy.dx, dy: joy.dy });
    }

    const k = Math.min(1, dt * 5);
    const directed = spectator && window.GameDirector && GameDirector.ownsCamera();
    if (directed) {
      // TV director owns the spectator brawl camera.
    } else if (stage === 'flip') {
      camera.fov += (55 - camera.fov) * k;
      camera.position.y += (8.5 - camera.position.y) * k;
      camera.position.z += (11.0 - camera.position.z) * k;
      camera.lookAt(0, 1.2, -1.5);
    } else {
      // Low enough to see faces; slides and backs off just enough to keep everyone in the picture.
      let lo = Infinity, hi = -Infinity, near = -Infinity;
      fighters.forEach((f) => { lo = Math.min(lo, f.x); hi = Math.max(hi, f.x); near = Math.max(near, f.z); });
      if (!fighters.length) { lo = hi = near = 0; }
      const half = (hi - lo) / 2 + 1.5;
      const fits = 3.9 * Math.min(1, camera.aspect / 1.44);
      const back = Math.max(0, half - fits) * 1.5 + Math.max(0, near - 1.5) * 1.15;
      const cx = (lo + hi) / 2 * 0.75;
      camera.fov += (39 - camera.fov) * k;
      camera.position.x += (cx - camera.position.x) * k;
      camera.position.y += (6.3 + back * 0.62 - camera.position.y) * k;
      camera.position.z += (8.1 + back * 0.8 - camera.position.z) * k;
      aim.x += (cx - aim.x) * k;
      camera.lookAt(aim.x, 0.62, 0.05);
    }
    camera.aspect = GameViewport.width() / GameViewport.height();
    camera.updateProjectionMatrix();

    for (const f of fighters) {
      f.x += (f.tx - f.x) * Math.min(1, dt * 12);
      f.y += (f.ty - f.y) * Math.min(1, dt * 12);
      f.z += (f.tz - f.z) * Math.min(1, dt * 12);
      let dr = f.tryaw - f.ry;
      while (dr > Math.PI) dr -= Math.PI * 2;
      while (dr < -Math.PI) dr += Math.PI * 2;
      f.ry += dr * Math.min(1, dt * 10);
      f.obj.position.set(f.x, 0, f.z);
      f.obj.rotation.y = 0;
      const spd = f.walking ? 2.4 : 0;
      GameChars.updateWalk(f.obj, dt, spd, performance.now() / 1000, camera, {
        vx: f.tx - f.x,
        vz: f.tz - f.z,
        holding: !!f.obj.userData.holding,
        ko: !!f.ko,
        faceX: Math.sin(f.ry),
        faceZ: Math.cos(f.ry),
      });
    }
    if (latest && latest.props) {
      latest.props.forEach((p) => {
        if (p.state !== 'held') return;
        const local = props.find((x) => x.id === p.id);
        const h = fighters.find((f) => f.seat === p.holder);
        if (!local || !h) return;
        const hand = GameChars.handWorldPos && GameChars.handWorldPos(h.obj);
        if (hand) local.obj.position.copy(hand);
      });
    }
    stepFx(dt);
    updateTags();
  }

  return {
    start, stop, update, applySnapshot,
    isActive: () => active,
    getStage: () => stage,
    setHost: (v) => { isHost = !!v; if (elBackBtn) elBackBtn.style.display = isHost ? 'inline-block' : 'none'; },
    getMyHp: () => {
      const f = latest && latest.fighters.find((x) => x.seat === mySeat);
      return f ? f.hp : null;
    },
    getMyPos: () => {
      const f = latest && latest.fighters.find((x) => x.seat === mySeat);
      return f ? { x: f.x, z: f.z, walking: !!f.walking, held: f.held } : null;
    },
    getProps: () => (latest && latest.props) ? latest.props.map((p) => ({ id: p.id, state: p.state, holder: p.holder })) : [],
    getFighterPos: (seat) => {
      const f = fighters.find((x) => x.seat === seat);
      if (!f) return null;
      return { x: f.x, y: f.y, z: f.z, fx: Math.sin(f.ry), fz: Math.cos(f.ry) };
    },
    getKoSeat: () => (latest && latest.koSeat != null ? latest.koSeat : -1),
    getTriggerSeat: () => (latest && latest.triggerSeat != null ? latest.triggerSeat : -1),
  };
})();
