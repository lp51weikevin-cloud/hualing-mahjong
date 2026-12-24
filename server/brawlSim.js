/* Server-authoritative 3D brawl simulation. Clients only send input. */
'use strict';

const PROP_SPOTS = [
  [-4.3, 2.2], [-1.6, 3.6], [1.7, 3.7], [4.4, 2.3],
  [-4.6, 0.3], [4.7, 0.9], [-2.2, 1.4], [2.3, 1.9],
];
const PROP_KINDS = ['chair', 'tiles', 'cushion', 'cup', 'cushion', 'tiles', 'chair', 'cup'];

const KIND_SPAWN = {
  cat: { x: 0, z: 2.35, ry: Math.PI },
  rabbit: { x: 2.8, z: 0.35, ry: -0.9 },
  bear: { x: 3.4, z: -1.7, ry: -2.2 },
  fox: { x: -2.8, z: 0.4, ry: 0.9 },
};

function createBrawl(seats, trigger) {
  const fighters = seats.map((s) => {
    const sp = KIND_SPAWN[s.kind] || KIND_SPAWN.cat;
    return {
      seat: s.seat,
      kind: s.kind,
      name: s.name,
      human: !!s.human,
      x: sp.x, y: 0, z: sp.z, ry: sp.ry,
      vx: 0, vy: 0, vz: 0,
      hp: 100, ko: false,
      cd: 0, hitTimer: 0, spinSpeed: 0,
      walking: false,
      pose: 'normal',
      held: -1,
      inputDx: 0, inputDy: 0,
      aiTimer: 0.5 + Math.random() * 0.8,
      aiPropCd: 2.5 + Math.random() * 3,
      hitsDealt: 0, hitsTaken: 0,
    };
  });
  const props = PROP_SPOTS.map((p, i) => ({
    id: i,
    kind: PROP_KINDS[i],
    x: p[0], z: p[1],
    state: 'ground',
    holder: -1,
  }));
  return {
    stage: 'flip',
    stageT: 0,
    timeLeft: 45,
    fighters,
    props,
    projectiles: [],
    triggerName: trigger.name || '',
    triggerLine: trigger.line || '不打了！掀桌！！',
    triggerSeat: trigger.seat == null ? -1 : trigger.seat,
    koSeat: -1,
    events: [],
  };
}

function fighterBySeat(b, seat) {
  return b.fighters.find((f) => f.seat === seat);
}

function nearestGroundProp(b, f, maxD) {
  let best = null, bd = maxD;
  for (const p of b.props) {
    if (p.state !== 'ground') continue;
    const d = Math.hypot(p.x - f.x, p.z - f.z);
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}

function pickUp(b, f) {
  if (!f || f.ko || f.held >= 0) return false;
  const p = nearestGroundProp(b, f, 1.45);
  if (!p) return false;
  p.state = 'held';
  p.holder = f.seat;
  f.held = p.id;
  b.events.push({ type: 'pickup', seat: f.seat, prop: p.id });
  return true;
}

function throwHeld(b, f) {
  if (!f || f.held < 0) return false;
  const p = b.props[f.held];
  f.held = -1;
  const fx = Math.sin(f.ry), fz = Math.cos(f.ry);
  let tgt = null, bd = 8.5;
  for (const o of b.fighters) {
    if (o === f || o.ko) continue;
    const dx = o.x - f.x, dz = o.z - f.z, d = Math.hypot(dx, dz);
    if (d < 0.01) continue;
    const dot = (dx / d) * fx + (dz / d) * fz;
    if ((dot > 0.35 || d < 2.2) && d < bd) { bd = d; tgt = o; }
  }
  let dirx = fx, dirz = fz, dist = 5;
  if (tgt) {
    dirx = (tgt.x - f.x) / bd;
    dirz = (tgt.z - f.z) / bd;
    dist = bd;
    f.ry = Math.atan2(dirx, dirz);
  }
  p.state = 'flying';
  p.holder = -1;
  b.projectiles.push({
    prop: p.id,
    owner: f.seat,
    target: tgt ? tgt.seat : -1,
    t: 0,
    dur: Math.max(0.42, Math.min(0.95, dist / 7.5)),
    sx: f.x + dirx * 0.4, sy: 2.25, sz: f.z + dirz * 0.4,
    tx: f.x + dirx * dist, tz: f.z + dirz * dist,
    x: f.x, y: 2.25, z: f.z,
  });
  b.events.push({ type: 'throwProp', seat: f.seat, prop: p.id });
  return true;
}

function applyHit(b, target, attacker, dmg, nx, nz, charged) {
  target.hp = Math.max(0, target.hp - dmg);
  target.hitsTaken += 1;
  if (attacker) attacker.hitsDealt += 1;
  target.vx += nx * (charged ? 9.5 : 6.2);
  target.vz += nz * (charged ? 9.5 : 6.2);
  target.vy = charged ? 4.8 : 3.4;
  target.hitTimer = 0.65;
  target.spinSpeed = (Math.random() < 0.5 ? 1 : -1) * (charged ? 13 : 9);
  target.pose = target.hp <= 0 ? 'battered' : 'hit';
  if (target.hp <= 0) target.ko = true;
  b.events.push({
    type: 'hit',
    seat: target.seat,
    from: attacker ? attacker.seat : -1,
    hp: target.hp,
    ko: target.ko,
  });
}

function performAttack(b, attacker, charged) {
  if (!attacker || attacker.ko || attacker.cd > 0 || b.stage !== 'fight') return;
  attacker.cd = charged ? 0.55 : 0.36;
  const fx = Math.sin(attacker.ry), fz = Math.cos(attacker.ry);
  if (charged) {
    attacker.vx += fx * 7.2;
    attacker.vz += fz * 7.2;
  }
  b.events.push({ type: 'punch', seat: attacker.seat, charged: !!charged });
  const range = charged ? 2.8 : 2.25;
  for (const target of b.fighters) {
    if (target === attacker || target.ko) continue;
    const dx = target.x - attacker.x;
    const dz = target.z - attacker.z;
    const dist = Math.hypot(dx, dz);
    if (dist <= range) {
      const nx = dist > 0.01 ? dx / dist : fx;
      const nz = dist > 0.01 ? dz / dist : fz;
      const dmg = attacker.human ? (charged ? 32 : 20) : 11;
      applyHit(b, target, attacker, dmg, nx, nz, charged);
    }
  }
}

function faceNearest(f, fighters) {
  let best = null, bestD = 3.8;
  for (const o of fighters) {
    if (o === f || o.ko) continue;
    const d = Math.hypot(o.x - f.x, o.z - f.z);
    if (d < bestD) { bestD = d; best = o; }
  }
  if (best) f.ry = Math.atan2(best.x - f.x, best.z - f.z);
}

function setInput(b, seat, msg) {
  const f = fighterBySeat(b, seat);
  if (!f || b.stage !== 'fight') return;
  if (msg.dx != null) f.inputDx = Math.max(-1, Math.min(1, Number(msg.dx) || 0));
  if (msg.dy != null) f.inputDy = Math.max(-1, Math.min(1, Number(msg.dy) || 0));
  if (msg.punch) {
    faceNearest(f, b.fighters);
    performAttack(b, f, !!msg.charged);
  }
  if (msg.grab) {
    if (f.held >= 0) throwHeld(b, f);
    else pickUp(b, f);
  }
}

function landProp(p, x, z) {
  p.state = 'ground';
  p.holder = -1;
  p.x = Math.max(-5, Math.min(5, x));
  p.z = Math.max(-1.8, Math.min(4.3, z));
}

function stepAi(b, f, dt) {
  if (f.human || f.ko || f.hitTimer > 0.15) return;
  let tgt = null, bestD = 999;
  for (const other of b.fighters) {
    if (other === f || other.ko) continue;
    const d = Math.hypot(other.x - f.x, other.z - f.z);
    if (d < bestD) { bestD = d; tgt = other; }
  }
  f.aiPropCd -= dt;
  let propGoal = null;
  if (f.held >= 0) {
    if (tgt && Math.hypot(tgt.x - f.x, tgt.z - f.z) < 6.2 && f.aiPropCd <= 0) {
      f.ry = Math.atan2(tgt.x - f.x, tgt.z - f.z);
      throwHeld(b, f);
      f.aiPropCd = 3.5 + Math.random() * 3;
    }
  } else if (f.aiPropCd <= -1.5) {
    propGoal = nearestGroundProp(b, f, 4.5);
    if (propGoal && Math.hypot(propGoal.x - f.x, propGoal.z - f.z) < 1.1) {
      pickUp(b, f);
      propGoal = null;
      f.aiPropCd = 1 + Math.random();
    }
    if (f.aiPropCd <= -6) f.aiPropCd = 3 + Math.random() * 3;
  }
  if (propGoal) {
    const dx = propGoal.x - f.x, dz = propGoal.z - f.z;
    const dist = Math.max(0.01, Math.hypot(dx, dz));
    f.ry = Math.atan2(dx, dz);
    f.vx += (dx / dist * 2.8 - f.vx) * Math.min(1, dt * 5);
    f.vz += (dz / dist * 2.8 - f.vz) * Math.min(1, dt * 5);
  } else if (tgt) {
    const dx = tgt.x - f.x, dz = tgt.z - f.z;
    const dist = Math.max(0.01, Math.hypot(dx, dz));
    f.ry = Math.atan2(dx, dz);
    if (dist > 1.65) {
      f.vx += (dx / dist * 2.6 - f.vx) * Math.min(1, dt * 5);
      f.vz += (dz / dist * 2.6 - f.vz) * Math.min(1, dt * 5);
    } else {
      f.aiTimer -= dt;
      if (f.aiTimer <= 0) {
        performAttack(b, f, false);
        f.aiTimer = 1.15 + Math.random() * 0.85;
      }
    }
  }
}

function step(b, dt) {
  b.events = [];
  b.stageT += dt;
  if (b.stage === 'flip') {
    if (b.stageT >= 1.35) {
      b.stage = 'fight';
      b.stageT = 0;
    }
    return b;
  }
  if (b.stage === 'ko') {
    if (b.stageT >= 1.5) b.stage = 'over';
    return b;
  }
  if (b.stage !== 'fight') return b;

  b.timeLeft = Math.max(0, b.timeLeft - dt);

  for (const f of b.fighters) {
    if (f.human && !f.ko && f.hitTimer <= 0.15) {
      const spd = 4.6;
      if (Math.hypot(f.inputDx, f.inputDy) > 0.08) {
        f.vx += (f.inputDx * spd - f.vx) * Math.min(1, dt * 12);
        f.vz += (f.inputDy * spd - f.vz) * Math.min(1, dt * 12);
        f.ry = Math.atan2(f.inputDx, f.inputDy);
      }
    }
    stepAi(b, f, dt);
  }

  for (let i = 0; i < b.fighters.length; i++) {
    for (let j = i + 1; j < b.fighters.length; j++) {
      const a = b.fighters[i], c = b.fighters[j];
      const dx = c.x - a.x, dz = c.z - a.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.001 && d < 1.45) {
        const push = (1.45 - d) * 4 * dt;
        const nx = dx / d, nz = dz / d;
        a.x -= nx * push; a.z -= nz * push;
        c.x += nx * push; c.z += nz * push;
      }
    }
  }

  for (const f of b.fighters) {
    if (f.cd > 0) f.cd -= dt;
    if (f.hitTimer > 0) {
      f.hitTimer -= dt;
      f.ry += f.spinSpeed * dt;
      if (f.hitTimer <= 0 && !f.ko) f.pose = f.hp <= 35 ? 'battered' : 'normal';
    }
    const damp = Math.pow(0.08, dt);
    f.vx *= damp;
    f.vz *= damp;
    f.x += f.vx * dt;
    f.z += f.vz * dt;
    if (f.y > 0 || f.vy !== 0) {
      f.vy -= 16 * dt;
      f.y += f.vy * dt;
      if (f.y <= 0) { f.y = 0; f.vy = 0; }
    }
    f.x = Math.max(-5.1, Math.min(5.1, f.x));
    f.z = Math.max(-2.0, Math.min(4.2, f.z));
    f.walking = f.y === 0 && !f.ko && f.hitTimer <= 0 && Math.hypot(f.vx, f.vz) > 0.35;
  }

  for (const p of b.props) {
    if (p.state === 'held') {
      const h = fighterBySeat(b, p.holder);
      if (h) { p.x = h.x; p.z = h.z; }
    }
  }

  for (let i = b.projectiles.length - 1; i >= 0; i--) {
    const pr = b.projectiles[i];
    pr.t += dt;
    const k = Math.min(1, pr.t / pr.dur);
    const target = pr.target >= 0 ? fighterBySeat(b, pr.target) : null;
    if (target && !target.ko) {
      pr.tx += (target.x - pr.tx) * Math.min(1, dt * 4);
      pr.tz += (target.z - pr.tz) * Math.min(1, dt * 4);
    }
    pr.x = pr.sx + (pr.tx - pr.sx) * k;
    pr.z = pr.sz + (pr.tz - pr.sz) * k;
    pr.y = pr.sy + (0.25 - pr.sy) * k + Math.sin(k * Math.PI) * 1.5;
    let hit = null;
    for (const o of b.fighters) {
      if (o.seat === pr.owner || o.ko) continue;
      if (Math.hypot(o.x - pr.x, o.z - pr.z) < 0.95 && pr.y < 2.4) { hit = o; break; }
    }
    const prop = b.props[pr.prop];
    if (hit) {
      const dx = hit.x - pr.x, dz = hit.z - pr.z;
      const d = Math.max(0.01, Math.hypot(dx, dz));
      const owner = fighterBySeat(b, pr.owner);
      const dmg = owner && owner.human ? 30 : 16;
      applyHit(b, hit, owner, dmg, dx / d, dz / d, true);
      b.projectiles.splice(i, 1);
      landProp(prop, pr.x, pr.z + 0.4);
    } else if (k >= 1) {
      b.projectiles.splice(i, 1);
      landProp(prop, pr.x, pr.z);
    }
  }

  const koF = b.fighters.find((f) => f.hp <= 0);
  if (koF) {
    b.stage = 'ko';
    b.stageT = 0;
    b.koSeat = koF.seat;
  } else if (b.timeLeft <= 0) {
    b.stage = 'over';
  }
  return b;
}

function snapshot(b) {
  return {
    stage: b.stage,
    timeLeft: b.timeLeft,
    triggerName: b.triggerName,
    triggerLine: b.triggerLine,
    triggerSeat: b.triggerSeat,
    koSeat: b.koSeat,
    fighters: b.fighters.map((f) => ({
      seat: f.seat, kind: f.kind, name: f.name,
      x: f.x, y: f.y, z: f.z, ry: f.ry,
      hp: f.hp, ko: f.ko, walking: f.walking, pose: f.pose,
      held: f.held, human: f.human,
    })),
    props: b.props.map((p) => ({
      id: p.id, kind: p.kind, x: p.x, z: p.z, state: p.state, holder: p.holder,
    })),
    projectiles: b.projectiles.map((pr) => ({
      prop: pr.prop, kind: b.props[pr.prop].kind,
      x: pr.x, y: pr.y, z: pr.z,
    })),
    events: b.events.slice(),
  };
}

function result(b) {
  return b.fighters.map((f) => ({
    seat: f.seat, kind: f.kind, name: f.name, hp: f.hp, maxHp: 100,
  }));
}

module.exports = { createBrawl, setInput, step, snapshot, result };
