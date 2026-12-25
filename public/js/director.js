/* TV broadcast director camera. Spectators only; never changes tile privacy. */
window.GameDirector = (function () {
  'use strict';

  const SHOTS = ['overhead', 'orbit', 'seat0', 'seat1', 'seat2', 'seat3'];
  const SHOT_LABEL = {
    overhead: '全景轉播',
    orbit: '客廳環繞',
    seat0: '花貓側拍',
    seat1: '白兔側拍',
    seat2: '棕熊側拍',
    seat3: '小狐側拍',
  };

  let active = false;
  let mode = 'auto';
  let shotIndex = 0;
  let shotUntil = 0;
  let orbitAngle = 0.4;
  let closeup = null;
  let lastKoSeat = -1;
  let helpers = null;
  const look = { x: 0, y: 0.4, z: 0 };
  let fov = 48;
  let primed = false;

  const elBar = () => document.getElementById('directorBar');
  const elMode = () => document.getElementById('btnDirectorMode');
  const elCall = () => document.getElementById('directorCallout');

  function shotName() { return SHOTS[shotIndex]; }

  function getStateSafe() {
    return {
      active,
      mode,
      shot: closeup ? 'closeup' : (mode === 'fixed' ? 'overhead' : shotName()),
      closeup: closeup ? { seat: closeup.seat, label: closeup.label, brawl: closeup.brawl } : null,
    };
  }

  function syncUi() {
    const bar = elBar();
    if (bar) bar.hidden = !active;
    const btn = elMode();
    if (btn) btn.textContent = mode === 'auto' ? '自動導播' : '固定全景';
    document.body.classList.toggle('director-fixed', active && mode === 'fixed');
    document.body.classList.toggle('director-auto', active && mode === 'auto');
  }

  function showCallout(text) {
    const el = elCall();
    if (!el) return;
    if (!text) { el.style.display = 'none'; return; }
    el.textContent = text;
    el.style.display = 'block';
  }

  function nextShotDuration() {
    return 8000 + Math.random() * 4000;
  }

  function setActive(on) {
    active = !!on;
    if (active) {
      shotIndex = 0;
      shotUntil = performance.now() + nextShotDuration();
      closeup = null;
      lastKoSeat = -1;
      primed = false;
      showCallout('');
    } else {
      showCallout('');
    }
    syncUi();
  }

  function setMode(next) {
    mode = next === 'fixed' ? 'fixed' : 'auto';
    if (mode === 'fixed') {
      closeup = null;
      showCallout('');
      shotIndex = 0;
    } else {
      shotUntil = performance.now() + nextShotDuration();
    }
    syncUi();
  }

  function toggleMode() {
    setMode(mode === 'auto' ? 'fixed' : 'auto');
    return mode;
  }

  function cycle() {
    if (!active) return shotName();
    if (mode === 'fixed') setMode('auto');
    closeup = null;
    showCallout('');
    shotIndex = (shotIndex + 1) % SHOTS.length;
    shotUntil = performance.now() + nextShotDuration();
    if (window.GameApp && GameApp.toast) GameApp.toast(SHOT_LABEL[shotName()] || '換鏡頭', 1200);
    return shotName();
  }

  function closeUp(opts) {
    if (!active || mode !== 'auto' || !opts) return;
    const dur = Math.max(1500, Math.min(2000, opts.duration || 1800));
    closeup = {
      seat: opts.seat,
      brawl: !!opts.brawl,
      label: opts.label || '',
      until: performance.now() + dur,
    };
    showCallout(opts.label || '');
  }

  function seatAnchor(seat, brawl) {
    if (!helpers) return { x: 0, y: 1.1, z: 0 };
    if (brawl && helpers.brawlPos) {
      const p = helpers.brawlPos(seat);
      if (p) return p;
    }
    if (helpers.seatPos) {
      const p = helpers.seatPos(seat);
      if (p) return p;
    }
    return { x: 0, y: 1.1, z: 0 };
  }

  function targetForShot(name, brawlActive) {
    if (brawlActive) {
      return { pos: { x: 0, y: 10.2, z: 8.2 }, look: { x: 0, y: 0.2, z: -0.4 }, fov: 45 };
    }
    if (name === 'orbit') {
      // Swing across the front half only: a full circle runs into the side curtains and the back wall.
      const r = 6.8, a = Math.sin(orbitAngle * 0.7) * 1.0;
      return {
        pos: { x: Math.sin(a) * r, y: 4.15, z: Math.cos(a) * r },
        look: { x: 0, y: 0.85, z: 0 },
        fov: 46,
      };
    }
    if (name && name.indexOf('seat') === 0) {
      const seat = Number(name.slice(4));
      const p = seatAnchor(seat, false);
      const face = faceDir(p);
      // Front-oblique camera sits in front of the plush so the cute face stays visible.
      return {
        pos: { x: p.x + face.fx * 4.15 + face.sx * 1.25, y: 3.55, z: p.z + face.fz * 4.15 + face.sz * 1.25 },
        look: { x: p.x, y: 1.35, z: p.z },
        fov: 40,
      };
    }
    return { pos: { x: 0, y: 10.4, z: 0.15 }, look: { x: 0, y: 0.35, z: 0 }, fov: 48 };
  }

  function closeUpTarget(cu) {
    const p = seatAnchor(cu.seat, cu.brawl);
    if (cu.brawl) {
      const face = faceDir(p);
      return {
        pos: { x: p.x + face.fx * 3.15 + face.sx * 0.65, y: (p.y || 0) + 2.7, z: p.z + face.fz * 3.15 + face.sz * 0.65 },
        look: { x: p.x, y: (p.y || 0) + 1.45, z: p.z },
        fov: 36,
      };
    }
    const face = faceDir(p);
    return {
      pos: { x: p.x + face.fx * 3.05 + face.sx * 0.75, y: 2.85, z: p.z + face.fz * 3.05 + face.sz * 0.75 },
      look: { x: p.x, y: 1.5, z: p.z },
      fov: 36,
    };
  }

  function faceDir(p) {
    let fx = p && p.fx != null ? p.fx : 0;
    let fz = p && p.fz != null ? p.fz : 1;
    const len = Math.hypot(fx, fz) || 1;
    fx /= len;
    fz /= len;
    return { fx, fz, sx: fz, sz: -fx };
  }

  function damp(cur, target, k) {
    return cur + (target - cur) * k;
  }

  function update(dt, camera, nextHelpers) {
    helpers = nextHelpers || helpers;
    if (!active || !camera) return false;
    const now = performance.now();
    const brawlActive = !!(helpers && helpers.brawlActive);

    if (helpers && helpers.koSeat != null && helpers.koSeat >= 0 && helpers.koSeat !== lastKoSeat) {
      lastKoSeat = helpers.koSeat;
      closeUp({ seat: helpers.koSeat, brawl: true, label: 'KO！', duration: 1800 });
    }
    if (!brawlActive) lastKoSeat = -1;

    if (closeup && now >= closeup.until) {
      closeup = null;
      showCallout('');
      shotUntil = now + nextShotDuration();
    }

    if (mode === 'auto' && !closeup && !brawlActive && now >= shotUntil) {
      shotIndex = (shotIndex + 1) % SHOTS.length;
      shotUntil = now + nextShotDuration();
    }
    if (mode === 'auto' && shotName() === 'orbit' && !closeup && !brawlActive) {
      orbitAngle += dt * 0.18;
    }

    let target;
    if (mode === 'fixed') target = targetForShot('overhead', brawlActive);
    else if (closeup) target = closeUpTarget(closeup);
    else target = targetForShot(shotName(), brawlActive);

    if (!primed) {
      camera.position.set(target.pos.x, target.pos.y, target.pos.z);
      look.x = target.look.x; look.y = target.look.y; look.z = target.look.z;
      fov = target.fov;
      primed = true;
    } else {
      const k = 1 - Math.exp(-dt * (closeup ? 5.2 : 2.3));
      camera.position.x = damp(camera.position.x, target.pos.x, k);
      camera.position.y = damp(camera.position.y, target.pos.y, k);
      camera.position.z = damp(camera.position.z, target.pos.z, k);
      look.x = damp(look.x, target.look.x, k);
      look.y = damp(look.y, target.look.y, k);
      look.z = damp(look.z, target.look.z, k);
      fov = damp(fov, target.fov, k);
    }
    camera.fov = fov;
    camera.lookAt(look.x, look.y, look.z);
    camera.aspect = GameViewport.width() / GameViewport.height();
    camera.updateProjectionMatrix();
    return true;
  }

  function bindUi() {
    const modeBtn = elMode();
    const cycleBtn = document.getElementById('btnDirectorCycle');
    if (modeBtn && !modeBtn.dataset.bound) {
      modeBtn.dataset.bound = '1';
      modeBtn.addEventListener('click', () => {
        toggleMode();
        if (window.__mj) window.__mj.director = getStateSafe();
      });
    }
    if (cycleBtn && !cycleBtn.dataset.bound) {
      cycleBtn.dataset.bound = '1';
      cycleBtn.addEventListener('click', () => {
        cycle();
        if (window.__mj) window.__mj.director = getStateSafe();
      });
    }
  }

  return {
    bindUi,
    setActive,
    setMode,
    toggleMode,
    cycle,
    closeUp,
    update,
    ownsCamera: () => active,
    getState: getStateSafe,
  };
})();
