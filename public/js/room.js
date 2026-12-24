/* ============================================================
 * 夜晚溫馨客廳場景、麻將桌、椅子與燈光模組 (window.GameRoom)
 * ============================================================ */
window.GameRoom = (function () {
  'use strict';
  const T = THREE;
  let _s = 7;
  function rnd() { _s = (_s * 1664525 + 1013904223) >>> 0; return _s / 4294967296; }
  function rr(a, b) { return a + (b - a) * rnd(); }

  function canvasTex(w, h, draw, rep) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new T.CanvasTexture(c);
    t.colorSpace = T.SRGBColorSpace;
    if (rep) { t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(rep[0], rep[1]); }
    t.anisotropy = 4;
    return t;
  }
  function box(w, h, d, mat, r) {
    const g = r ? new T.RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2, h / 2, d / 2)) : new T.BoxGeometry(w, h, d);
    const m = new T.Mesh(g, mat); m.castShadow = true; m.receiveShadow = true; return m;
  }
  function sph(rx, ry, rz, mat, seg) {
    const m = new T.Mesh(new T.SphereGeometry(1, seg || 24, seg || 18), mat);
    m.scale.set(rx, ry, rz); m.castShadow = true; m.receiveShadow = true; return m;
  }

  const woodFloor = canvasTex(512, 512, (g, w, h) => {
    const planks = 6, ph = h / planks;
    for (let i = 0; i < planks; i++) {
      const base = 70 + Math.random() * 25;
      g.fillStyle = 'rgb(' + (base + 52) + ',' + (base * 0.66 + 20) + ',' + (base * 0.38 + 10) + ')';
      g.fillRect(0, i * ph, w, ph);
      for (let k = 0; k < 40; k++) {
        g.strokeStyle = 'rgba(40,20,8,' + (0.05 + Math.random() * 0.12) + ')';
        g.lineWidth = 0.6 + Math.random();
        g.beginPath(); const y = i * ph + Math.random() * ph;
        g.moveTo(0, y); g.bezierCurveTo(w * .3, y + rr(-3, 3), w * .6, y + rr(-3, 3), w, y + rr(-2, 2)); g.stroke();
      }
      g.fillStyle = 'rgba(20,10,4,0.8)'; g.fillRect(0, i * ph, w, 2);
      const jx = Math.random() * w; g.fillRect(jx, i * ph, 2, ph);
    }
  }, [5, 4]);

  const woodDark = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#5a3320'; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 90; k++) {
      g.strokeStyle = 'rgba(' + (Math.random() > .5 ? '30,14,6' : '140,85,45') + ',' + (0.08 + Math.random() * 0.15) + ')';
      g.lineWidth = 0.5 + Math.random() * 1.5;
      g.beginPath(); const y = Math.random() * h; g.moveTo(0, y); g.bezierCurveTo(w * .3, y + rr(-4, 4), w * .6, y + rr(-4, 4), w, y + rr(-2, 2)); g.stroke();
    }
  }, [2, 1]);

  const feltTex = canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#2f8a5e'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 60000; i++) {
      const v = Math.random();
      g.fillStyle = v > .5 ? 'rgba(255,255,230,0.05)' : 'rgba(0,30,15,0.08)';
      g.fillRect(Math.random() * w, Math.random() * h, 1.5, 1.5);
    }
  });

  const M = {
    wood: new T.MeshStandardMaterial({ map: woodDark, roughness: 0.55 }),
    woodDark: new T.MeshStandardMaterial({ color: '#3b2214', roughness: 0.7 }),
    floor: new T.MeshStandardMaterial({ map: woodFloor, roughness: 0.45 }),
    felt: new T.MeshStandardMaterial({ map: feltTex, roughness: 0.95 }),
    gold: new T.MeshStandardMaterial({ color: '#d9a441', roughness: 0.4, metalness: 0.5 }),
    cushion: new T.MeshStandardMaterial({ color: '#8e2f2a', roughness: 0.9 }),
  };

  let scene = null;
  let renderer = null;
  function buildRoom() {} // overridden below by night living room

/* ---------------- table & chairs ---------------- */
const TW_ = 3.3, TD_ = 3.3, TOP_Y = 0.86;
function makeTable() {
  const g = new T.Group();
  const body = box(TW_, 0.16, TD_, M.wood, 0.05); body.position.y = TOP_Y - 0.08; g.add(body);
  const rim = box(TW_ + 0.02, 0.22, TD_ + 0.02, M.wood, 0.06); rim.position.y = TOP_Y - 0.02; g.add(rim);
  const felt = box(TW_ - 0.36, 0.03, TD_ - 0.36, M.felt, 0.012); felt.position.y = TOP_Y + 0.085; felt.receiveShadow = true; g.add(felt);
  // gold inlay line around felt
  const goldMat = M.gold;
  [[0, TD_ / 2 - 0.25, TW_ - 0.46, 0.025], [0, -TD_ / 2 + 0.25, TW_ - 0.46, 0.025]].forEach(([x, z, w, d]) => { const l = box(w, 0.006, d, goldMat); l.position.set(x, TOP_Y + 0.101, z); g.add(l); });
  [[TW_ / 2 - 0.25, 0], [-TW_ / 2 + 0.25, 0]].forEach(([x, z]) => { const l = box(0.025, 0.006, TD_ - 0.46, goldMat); l.position.set(x, TOP_Y + 0.101, z); g.add(l); });
  // apron + legs
  [[0, TD_ / 2 - 0.2, TW_ - 0.3, 0.1], [0, -TD_ / 2 + 0.2, TW_ - 0.3, 0.1]].forEach(([x, z, w, d]) => { const a = box(w, 0.22, d, M.woodDark, 0.02); a.position.set(x, TOP_Y - 0.27, z); g.add(a); });
  [[TW_ / 2 - 0.2, 0], [-TW_ / 2 + 0.2, 0]].forEach(([x, z]) => { const a = box(0.1, 0.22, TD_ - 0.3, M.woodDark, 0.02); a.position.set(x, TOP_Y - 0.27, z); g.add(a); });
  [[1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(([sx, sz]) => {
    const leg = box(0.16, TOP_Y - 0.2, 0.16, M.wood, 0.03); leg.position.set(sx * (TW_ / 2 - 0.25), (TOP_Y - 0.2) / 2, sz * (TD_ / 2 - 0.25)); g.add(leg);
  });
  g.userData.top = TOP_Y + 0.1;
  return g;
}
function makeChair() {
  const g = new T.Group();
  const seat = box(0.8, 0.1, 0.76, M.wood, 0.04); seat.position.y = 0.5; g.add(seat);
  const cush = box(0.7, 0.1, 0.66, M.cushion, 0.05); cush.position.y = 0.59; g.add(cush);
  const back = box(0.8, 0.68, 0.09, M.wood, 0.04); back.position.set(0, 0.89, -0.34); g.add(back);
  const pad = box(0.66, 0.42, 0.06, M.cushion, 0.03); pad.position.set(0, 0.94, -0.28); g.add(pad);
  [[1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(([sx, sz]) => { const l = box(0.08, 0.5, 0.08, M.woodDark, 0.02); l.position.set(sx * 0.33, 0.25, sz * 0.31); g.add(l); });
  [-1, 1].forEach(s => { const p = box(0.07, 0.38, 0.07, M.wood, 0.02); p.position.set(s * 0.33, 1.04, -0.34); g.add(p); });
  return g;
}
const SEATS = [
  { kind: 'cat', name: '花貓（你）', x: 0, z: 1 },
  { kind: 'fox', name: '小狐', x: -1, z: 0 },
  { kind: 'bear', name: '棕熊', x: 0, z: -1 },
  { kind: 'rabbit', name: '白兔', x: 1, z: 0 },
];


function buildLights(mode) {
  const hemi = new T.HemisphereLight('#ffe2bd', '#3a2216', mode === 'table' ? 0.75 : 0.6); scene.add(hemi);
  const key = new T.DirectionalLight('#ffd9a8', mode === 'table' ? 1.55 : 1.6);
  key.position.set(2.5, 7, 4); key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  const c = key.shadow.camera; c.left = -8; c.right = 8; c.top = 8; c.bottom = -8; c.near = 0.5; c.far = 25;
  key.shadow.bias = -0.0008; key.shadow.normalBias = 0.02; key.shadow.radius = 4;
  scene.add(key);
  const fill = new T.DirectionalLight('#ffc890', 0.3); fill.position.set(-4, 4, -3); scene.add(fill);
  // warm lantern glow from above the table + soft rim from behind
  const glow = new T.PointLight('#ffb463', mode === 'table' ? 6.2 : 8, 9, 1.5); glow.position.set(0, 3.4, 0.2); scene.add(glow);
  const rimL = new T.DirectionalLight('#ffcf99', 0.9); rimL.position.set(-1.5, 3.5, -6); scene.add(rimL);
  const rimR = new T.DirectionalLight('#ffe0b8', 0.5); rimR.position.set(4, 2.5, 5); scene.add(rimR);
  try {
    const pmrem = new T.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new THREE.RoomEnvironment(renderer), 0.04).texture;
    scene.environmentIntensity = 0.25;
  } catch (e) { console.warn('env', e); }
}

/* ---------------- scenes ---------------- */

function starShape(r) {
  const sh = new T.Shape();
  for (let i = 0; i < 10; i++) {
    const a = i / 10 * Math.PI * 2 - Math.PI / 2, rad = i % 2 ? r * 0.45 : r;
    if (i === 0) sh.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
    else sh.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
  }
  sh.closePath();
  return new T.ExtrudeGeometry(sh, { depth: 0.025, bevelEnabled: false });
}
function toppledChair(x, z, rotY, lean) {
  const ch = makeChair();
  const wrap = new T.Group(); wrap.add(ch);
  wrap.position.set(x, 0.4, z); wrap.rotation.y = rotY;
  if (lean === 'back') { wrap.rotation.x = -Math.PI / 2 + 0.15; wrap.position.y = 0.42; }
  else if (lean === 'side') { wrap.rotation.z = Math.PI / 2 - 0.1; wrap.position.y = 0.42; }
  else { wrap.rotation.x = -0.9; wrap.position.y = 0.55; }
  return wrap;
}
function puffCloud(x, y, z, s) {
  const grp = new T.Group(); grp.position.set(x, y, z);
  const m = new T.MeshBasicMaterial({ color: '#fff6e6', transparent: true, opacity: 0.65, depthWrite: false });
  for (let i = 0; i < 5; i++) {
    const p = sph(s * rr(0.5, 1), s * rr(0.4, 0.8), s * 0.5, m, 8);
    p.position.set(rr(-s, s) * 1.1, rr(-s, s) * 0.5, rr(-s, s));
    p.castShadow = false; grp.add(p);
  }
  return grp;
}
function impactStar(x, y, z, s) {
  const grp = new T.Group(); grp.position.set(x, y, z);
  const st = new T.Mesh(starShape(s), new T.MeshBasicMaterial({ color: '#fff27a' }));
  st.rotation.x = -0.7; grp.add(st);
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * Math.PI * 2;
    const l = box(0.03, 0.18, 0.015, new T.MeshBasicMaterial({ color: '#ffe58a' }));
    l.position.set(Math.cos(a) * s * 1.7, Math.sin(a) * s * 1.2, Math.sin(a) * s * 0.6);
    l.rotation.z = a - Math.PI / 2; grp.add(l);
  }
  return grp;
}


const NIGHTB = true;
function nrand(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

/* dark patterned rug (navy-charcoal with muted warm motifs) */
const rugTex = canvasTex(1024, 1024, (g, w, h) => {
  const R = nrand(7);
  g.fillStyle = '#1d2233'; g.fillRect(0, 0, w, h);
  // carpet pile noise
  for (let i = 0; i < 90000; i++) {
    const v = R();
    g.fillStyle = v > 0.5 ? 'rgba(120,120,150,0.06)' : 'rgba(0,0,0,0.12)';
    g.fillRect(R() * w, R() * h, 1 + R() * 2, 1 + R() * 2);
  }
  const S = 128;
  for (let j = -1; j < h / S + 1; j++) for (let i = -1; i < w / S + 1; i++) {
    const cx = i * S + ((j % 2) ? S / 2 : 0) + S / 2, cy = j * S + S / 2;
    // diamond lattice
    g.strokeStyle = 'rgba(150,110,70,0.28)'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(cx, cy - 52); g.lineTo(cx + 52, cy); g.lineTo(cx, cy + 52); g.lineTo(cx - 52, cy); g.closePath(); g.stroke();
    // rosette
    g.fillStyle = 'rgba(120,40,38,0.55)';
    for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; g.beginPath(); g.ellipse(cx + Math.cos(a) * 14, cy + Math.sin(a) * 14, 9, 5, a, 0, 7); g.fill(); }
    g.fillStyle = 'rgba(170,130,70,0.55)'; g.beginPath(); g.arc(cx, cy, 7, 0, 7); g.fill();
    g.fillStyle = 'rgba(40,60,80,0.6)'; g.beginPath(); g.arc(cx, cy, 3, 0, 7); g.fill();
    // small corner dots
    [[S / 2, 0], [0, S / 2]].forEach(([dx, dy]) => { g.fillStyle = 'rgba(160,120,70,0.3)'; g.beginPath(); g.arc(cx + dx, cy + dy, 3, 0, 7); g.fill(); });
  }
}, [3, 3]);

/* dark wood panelling with vertical boards */
const panelTex = canvasTex(512, 512, (g, w, h) => {
  const R = nrand(3);
  g.fillStyle = '#3a2417'; g.fillRect(0, 0, w, h);
  const bw = 64;
  for (let i = 0; i < w / bw; i++) {
    const base = 20 + R() * 7;
    g.fillStyle = 'rgb(' + (base + 22) + ',' + (base * 0.66 + 8) + ',' + (base * 0.44 + 4) + ')';
    g.fillRect(i * bw, 0, bw, h);
    for (let k = 0; k < 30; k++) {
      g.strokeStyle = 'rgba(' + (R() > .5 ? '20,10,4' : '120,75,40') + ',' + (0.06 + R() * 0.14) + ')';
      g.lineWidth = 0.5 + R() * 1.4; g.beginPath(); const x = i * bw + R() * bw;
      g.moveTo(x, 0); g.bezierCurveTo(x + R() * 6 - 3, h * .3, x + R() * 6 - 3, h * .6, x + R() * 4 - 2, h); g.stroke();
    }
    g.fillStyle = 'rgba(10,5,2,0.85)'; g.fillRect(i * bw, 0, 3, h);
    g.fillStyle = 'rgba(140,95,55,0.18)'; g.fillRect(i * bw + 3, 0, 2, h);
  }
}, [4, 1]);

const nightWinTex = canvasTex(512, 512, (g, w, h) => {
  const R = nrand(9);
  const grd = g.createLinearGradient(0, 0, 0, h); grd.addColorStop(0, '#070d26'); grd.addColorStop(0.7, '#14204a'); grd.addColorStop(1, '#1d2a55');
  g.fillStyle = grd; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 140; i++) { const s = R() > 0.85 ? 3 : 1.6; g.fillStyle = 'rgba(255,245,215,' + (0.35 + R() * 0.65) + ')'; g.beginPath(); g.arc(R() * w, R() * h * 0.75, s, 0, 7); g.fill(); }
  // moon
  g.save(); g.shadowColor = 'rgba(220,230,255,0.8)'; g.shadowBlur = 30;
  g.fillStyle = '#eef0f5'; g.beginPath(); g.arc(w * 0.62, h * 0.3, 46, 0, 7); g.fill(); g.restore();
  g.fillStyle = 'rgba(170,180,205,0.35)'; [[-14, -10, 9], [12, 8, 12], [4, -22, 6], [-20, 16, 5]].forEach(([dx, dy, r]) => { g.beginPath(); g.arc(w * 0.62 + dx, h * 0.3 + dy, r, 0, 7); g.fill(); });
  // distant hills / rooftops silhouette
  g.fillStyle = '#05070f'; g.beginPath(); g.moveTo(0, h); g.lineTo(0, h * 0.82);
  for (let x = 0; x <= w; x += 32) g.lineTo(x, h * (0.8 + R() * 0.08) - (R() > 0.7 ? 22 : 0));
  g.lineTo(w, h); g.closePath(); g.fill();
  for (let i = 0; i < 16; i++) { g.fillStyle = 'rgba(255,190,90,' + (0.4 + R() * 0.5) + ')'; g.fillRect(R() * w, h * 0.84 + R() * h * 0.12, 5, 7); }
});

const darkWoodMat = new T.MeshStandardMaterial({ color: '#4a2e1c', roughness: 0.55 });
const darkerWoodMat = new T.MeshStandardMaterial({ color: '#2e1b10', roughness: 0.6 });
const trimMat = new T.MeshStandardMaterial({ color: '#5a3a24', roughness: 0.5 });

function nightWindow(x, y, z, ry, ww, wh) {
  const grp = new T.Group(); grp.position.set(x, y, z); grp.rotation.y = ry;
  const frame = box(ww + 0.22, wh + 0.22, 0.12, darkWoodMat, 0.02); frame.position.z = -0.02; grp.add(frame);
  const win = new T.Mesh(new T.PlaneGeometry(ww, wh), new T.MeshBasicMaterial({ map: nightWinTex })); win.position.z = 0.05; grp.add(win);
  const bar1 = box(0.05, wh, 0.04, darkWoodMat); bar1.position.z = 0.07; grp.add(bar1);
  const bar2 = box(ww, 0.05, 0.04, darkWoodMat); bar2.position.z = 0.07; grp.add(bar2);
  const sill = box(ww + 0.4, 0.08, 0.22, trimMat, 0.02); sill.position.set(0, -wh / 2 - 0.12, 0.1); grp.add(sill);
  // heavy dark curtains, deep burgundy-brown
  const curtMat = new T.MeshStandardMaterial({ color: '#4a2326', roughness: 1, side: T.DoubleSide });
  [-1, 1].forEach(s => {
    const geo = new T.PlaneGeometry(ww * 0.34, wh + 0.5, 24, 4);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) { const u = p.getX(i) / (ww * 0.34) + 0.5; p.setZ(i, Math.sin(u * Math.PI * 6) * 0.05); }
    geo.computeVertexNormals();
    const c = new T.Mesh(geo, curtMat); c.position.set(s * (ww / 2 + ww * 0.08), 0.12, 0.12); c.castShadow = true; grp.add(c);
  });
  const rod = new T.Mesh(new T.CylinderGeometry(0.035, 0.035, ww + ww * 0.7, 12), new T.MeshStandardMaterial({ color: '#3a2616', roughness: 0.4, metalness: 0.3 }));
  rod.rotation.z = Math.PI / 2; rod.position.set(0, wh / 2 + 0.3, 0.14); grp.add(rod);
  const val = box(ww + ww * 0.55, 0.36, 0.08, curtMat, 0.04); val.position.set(0, wh / 2 + 0.12, 0.16); grp.add(val);
  return grp;
}

function bookshelf(x, z, ry, wd, ht) {
  const grp = new T.Group(); grp.position.set(x, 0, z); grp.rotation.y = ry;
  const R = nrand(Math.floor(x * 31 + z * 17 + 100));
  const d = 0.42;
  const backP = box(wd, ht, 0.06, darkerWoodMat); backP.position.set(0, ht / 2, -d / 2); grp.add(backP);
  [-1, 1].forEach(s => { const side = box(0.08, ht, d, darkWoodMat, 0.01); side.position.set(s * (wd / 2), ht / 2, 0); grp.add(side); });
  const top = box(wd + 0.12, 0.1, d + 0.08, trimMat, 0.02); top.position.set(0, ht + 0.04, 0); grp.add(top);
  const shelves = 5, sh = ht / shelves;
  const bookCols = ['#5a2a22', '#2c4034', '#33344a', '#6a5028', '#452a36', '#52442c', '#243a48', '#5e4226', '#3a2820', '#4a4828', '#6a5a40'];
  for (let k = 0; k <= shelves; k++) { const s = box(wd, 0.05, d, darkWoodMat); s.position.set(0, k * sh + 0.025, 0); grp.add(s); }
  for (let k = 0; k < shelves; k++) {
    let bx = -wd / 2 + 0.1;
    const y0 = k * sh + 0.05;
    while (bx < wd / 2 - 0.14) {
      const r = R();
      if (r > 0.9 && bx < wd / 2 - 0.5) { // small decor: box / vase
        const dec = new T.Mesh(new T.CylinderGeometry(0.08, 0.11, 0.24, 14), new T.MeshStandardMaterial({ color: R() > 0.5 ? '#8a6a3a' : '#3f5a50', roughness: 0.4 }));
        dec.position.set(bx + 0.13, y0 + 0.12, 0.02); dec.castShadow = true; grp.add(dec); bx += 0.3; continue;
      }
      const bwid = 0.05 + R() * 0.07, bh = sh * (0.55 + R() * 0.3);
      const b = box(bwid, bh, 0.26, new T.MeshStandardMaterial({ color: bookCols[Math.floor(R() * bookCols.length)], roughness: 0.8 }), 0.006);
      const lean = (R() > 0.93) ? 0.18 : 0;
      b.position.set(bx + bwid / 2, y0 + bh / 2 - lean * 0.1, 0.0); b.rotation.z = lean; b.castShadow = true; grp.add(b);
      bx += bwid + 0.006;
    }
  }
  return grp;
}

function tableLamp(x, z, baseY, s) {
  s = s || 1;
  const grp = new T.Group(); grp.position.set(x, baseY, z);
  const brass = new T.MeshStandardMaterial({ color: '#8a6a30', roughness: 0.35, metalness: 0.6 });
  const base = new T.Mesh(new T.CylinderGeometry(0.13 * s, 0.17 * s, 0.06 * s, 20), brass); base.position.y = 0.03 * s; grp.add(base);
  const stem = new T.Mesh(new T.CylinderGeometry(0.025 * s, 0.03 * s, 0.55 * s, 12), brass); stem.position.y = 0.33 * s; grp.add(stem);
  const shadeTex = canvasTex(128, 64, (g, w, h) => {
    const grd = g.createLinearGradient(0, 0, 0, h); grd.addColorStop(0, '#d9b27a'); grd.addColorStop(1, '#f0cf96');
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(90,60,30,0.18)'; for (let x = 0; x < w; x += 8) g.fillRect(x, 0, 1, h);
  });
  const shade = new T.Mesh(new T.CylinderGeometry(0.2 * s, 0.32 * s, 0.36 * s, 28, 1, true), new T.MeshStandardMaterial({ map: shadeTex, emissive: '#ffb85a', emissiveMap: shadeTex, emissiveIntensity: 0.9, roughness: 0.9, side: T.DoubleSide }));
  shade.position.y = 0.76 * s; grp.add(shade);
  const inner = new T.Mesh(new T.CircleGeometry(0.3 * s, 24), new T.MeshBasicMaterial({ color: '#ffd58a' })); inner.rotation.x = Math.PI / 2; inner.position.y = 0.6 * s; grp.add(inner);
  const bulb = new T.PointLight('#ffb45a', 7 * s, 6.5, 1.5); bulb.position.y = 0.68 * s; grp.add(bulb);
  grp.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return grp;
}

function sideCabinet(x, z, ry, wd) {
  const grp = new T.Group(); grp.position.set(x, 0, z); grp.rotation.y = ry;
  const body = box(wd, 0.85, 0.6, darkWoodMat, 0.03); body.position.y = 0.47; grp.add(body);
  const top = box(wd + 0.08, 0.06, 0.66, trimMat, 0.02); top.position.y = 0.92; grp.add(top);
  [-1, 1].forEach(s => { const door = box(wd / 2 - 0.08, 0.62, 0.03, darkerWoodMat, 0.01); door.position.set(s * wd / 4, 0.48, 0.31); grp.add(door);
    const knob = new T.Mesh(new T.SphereGeometry(0.025, 10, 8), new T.MeshStandardMaterial({ color: '#a08040', metalness: 0.6, roughness: 0.3 })); knob.position.set(s * 0.06, 0.48, 0.34); grp.add(knob); });
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b]) => { const l = box(0.07, 0.08, 0.07, darkerWoodMat); l.position.set(a * (wd / 2 - 0.08), 0.04, b * 0.22); grp.add(l); });
  return grp;
}

function sofa(x, z, ry) {
  const grp = new T.Group(); grp.position.set(x, 0, z); grp.rotation.y = ry;
  const fab = new T.MeshStandardMaterial({ color: '#4a3a2c', roughness: 1 });
  const fabD = new T.MeshStandardMaterial({ color: '#3c2e23', roughness: 1 });
  const seat = box(2.2, 0.36, 0.95, fab, 0.1); seat.position.y = 0.36; grp.add(seat);
  const back = box(2.2, 0.75, 0.28, fabD, 0.1); back.position.set(0, 0.78, -0.36); grp.add(back);
  [-1, 1].forEach(s => { const arm = box(0.3, 0.62, 0.95, fabD, 0.1); arm.position.set(s * 1.2, 0.45, 0); grp.add(arm); });
  [-0.55, 0.55].forEach((cx, i) => { const cush = box(0.95, 0.14, 0.8, fab, 0.06); cush.position.set(cx, 0.6, 0.04); grp.add(cush);
    const pil = box(0.45, 0.42, 0.14, new T.MeshStandardMaterial({ color: i ? '#5a4a2e' : '#5a3030', roughness: 1 }), 0.06); pil.position.set(cx * 1.5, 0.85, -0.16); pil.rotation.x = -0.2; grp.add(pil); });
  return grp;
}

function plantPot(x, z) {
  const grp = new T.Group(); grp.position.set(x, 0, z);
  const pot = new T.Mesh(new T.CylinderGeometry(0.3, 0.23, 0.46, 18), new T.MeshStandardMaterial({ color: '#6a4430', roughness: 0.7 })); pot.position.y = 0.23; pot.castShadow = true; grp.add(pot);
  for (let i = 0; i < 9; i++) {
    const leaf = sph(0.08, 0.5, 0.025, new T.MeshStandardMaterial({ color: i % 2 ? '#2c5a30' : '#3a6a36', roughness: 0.7, side: T.DoubleSide }), 10);
    const a = i / 9 * Math.PI * 2; leaf.position.set(Math.cos(a) * 0.16, 0.95, Math.sin(a) * 0.16);
    leaf.rotation.z = Math.cos(a) * 0.4; leaf.rotation.x = -Math.sin(a) * 0.4; leaf.rotation.y = -a; leaf.castShadow = true; grp.add(leaf);
  }
  return grp;
}

if (NIGHTB) {
  buildRoom = function () {
    const room = new T.Group(); scene.add(room);
    const floor = new T.Mesh(new T.PlaneGeometry(16, 14), new T.MeshStandardMaterial({ map: rugTex, roughness: 1 }));
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; room.add(floor);
    const wallMat = new T.MeshStandardMaterial({ map: panelTex, roughness: 0.7 });
    const WH = 12;
    const back = new T.Mesh(new T.PlaneGeometry(16, WH), wallMat); back.position.set(0, WH / 2, -6.2); back.receiveShadow = true; room.add(back);
    [-1, 1].forEach(s => { const w = new T.Mesh(new T.PlaneGeometry(14, WH), wallMat); w.position.set(s * 7.4, WH / 2, -0.5); w.rotation.y = -s * Math.PI / 2; w.receiveShadow = true; room.add(w); });
    if (true) { const ceil = new T.Mesh(new T.PlaneGeometry(16, 14), new T.MeshStandardMaterial({ map: panelTex, roughness: 0.9 })); ceil.rotation.x = Math.PI / 2; ceil.position.set(0, WH, -0.5); room.add(ceil); }
    // wainscot rail and skirting
    const rail = box(16, 0.09, 0.07, trimMat, 0.02); rail.position.set(0, 1.25, -6.15); room.add(rail);
    [-1, 1].forEach(s => { const r = box(0.07, 0.09, 14, trimMat, 0.02); r.position.set(s * 7.35, 1.25, -0.5); room.add(r); });
    const skirt = box(16, 0.22, 0.08, darkerWoodMat, 0.02); skirt.position.set(0, 0.11, -6.15); room.add(skirt);
    [-1, 1].forEach(s => { const k = box(0.08, 0.22, 14, darkerWoodMat, 0.02); k.position.set(s * 7.35, 0.11, -0.5); room.add(k); });

    // night windows
    room.add(nightWindow(3.35, 2.75, -6.17, 0, 2.3, 2.5));
    room.add(nightWindow(-7.37, 2.75, 0.2, Math.PI / 2, 2.4, 2.5));
    room.add(nightWindow(7.37, 2.75, 0.2, -Math.PI / 2, 2.4, 2.5));

    // bookshelves on back-left and side walls
    room.add(bookshelf(-3.35, -5.92, 0, 2.6, 2.7));
    [-1, 1].forEach(s => { room.add(bookshelf(s * 7.1, -3.9, -s * Math.PI / 2, 2.4, 2.6)); });

    // wooden sign in the middle
    const signTex = canvasTex(512, 256, (g, w, h) => {
      g.fillStyle = '#24150c'; g.fillRect(0, 0, w, h);
      g.strokeStyle = '#a8803e'; g.lineWidth = 10; g.strokeRect(14, 14, w - 28, h - 28);
      g.fillStyle = '#f0d49a'; g.font = 'bold 120px "Noto Serif CJK TC", serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('花 綾 麻 將', w / 2, h / 2 + 6);
    });
    const sign = box(3.0, 1.4, 0.12, darkerWoodMat, 0.03); sign.position.set(0, 3.25, -6.1); room.add(sign);
    const signFace = new T.Mesh(new T.PlaneGeometry(2.8, 1.25), new T.MeshStandardMaterial({ map: signTex, roughness: 0.6 })); signFace.position.set(0, 3.25, -6.03); room.add(signFace);

    [[-5.6, 2.75], [-3.35, 3.25]].forEach(([fx, fy], fi) => {
      const fr = box(0.9, 0.7, 0.05, darkerWoodMat, 0.01); fr.position.set(fx, fy, -6.15); room.add(fr);
      const picTex = canvasTex(128, 96, (g, w, h) => {
        g.fillStyle = fi === 1 ? '#3b4a3a' : '#3a3448'; g.fillRect(0, 0, w, h);
        g.fillStyle = '#1e2a22'; g.beginPath(); g.moveTo(0, h); g.lineTo(w * 0.35, h * 0.4); g.lineTo(w * 0.6, h * 0.75); g.lineTo(w * 0.8, h * 0.5); g.lineTo(w, h); g.fill();
        g.fillStyle = '#d8c48a'; g.beginPath(); g.arc(w * 0.75, h * 0.25, 9, 0, 7); g.fill();
      });
      const pic = new T.Mesh(new T.PlaneGeometry(0.76, 0.56), new T.MeshStandardMaterial({ map: picTex, roughness: 0.8 })); pic.position.set(fx, fy, -6.12); room.add(pic);
      const inner = box(0.82, 0.62, 0.02, new T.MeshStandardMaterial({ color: '#8a6a34', roughness: 0.4, metalness: 0.4 })); inner.position.set(fx, fy, -6.135); room.add(inner);
    });
    // side cabinets with warm table lamps
    room.add(sideCabinet(-5.6, -5.55, 0, 1.7));
    room.add(tableLamp(-5.6, -5.55, 0.95, 1.25));
    room.add(sideCabinet(5.9, -5.55, 0, 1.5));
    room.add(tableLamp(5.9, -5.55, 0.95, 1.15));
    // plants
    room.add(plantPot(-6.6, 3.4)); room.add(plantPot(6.6, 3.4));
  };

  const _buildLights = buildLights;
  buildLights = function (mode) {
    _buildLights(mode);
    const k = 1;
    scene.traverse(o => {
      if (o.isHemisphereLight) { o.color.set('#ffd2a0'); o.groundColor.set('#1a1410'); o.intensity = 0.22 * k; }
      else if (o.isDirectionalLight) { o.intensity *= 0.42 * k; o.color.set('#ffcf96'); }
      else if (o.isPointLight) { o.color.set('#ffb258'); }
    });
    scene.environmentIntensity = 0.08;
    const warm = new T.PointLight('#ffb45a', 6, 7, 1.4); warm.position.set(0, 2.6, 0.6); scene.add(warm);
  };
}

/* ---------------- main ---------------- */



  function makeCenterIndicator(topY) {
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const g = c.getContext('2d');
    const tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace;
    const topMat = new T.MeshStandardMaterial({ map: tex, roughness: 0.48 });
    const ind = new T.Mesh(
      new T.BoxGeometry(0.32, 0.032, 0.32),
      [M.woodDark, M.woodDark, topMat, M.woodDark, M.woodDark, M.woodDark]
    );
    ind.position.set(0, topY + 0.016, 0);
    ind.receiveShadow = true;
    ind.userData.update = function (windChar, remaining) {
      g.fillStyle = '#2a1a12'; g.fillRect(0, 0, 256, 256);
      g.strokeStyle = '#d9b26a'; g.lineWidth = 8; g.strokeRect(12, 12, 232, 232);
      g.fillStyle = '#f3d27a'; g.font = 'bold 110px "Noto Serif CJK TC", serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(windChar || '東', 128, 102);
      g.fillStyle = '#ffe9bd'; g.font = 'bold 42px "PingFang TC","Noto Sans CJK TC",sans-serif';
      g.fillText('剩 ' + (remaining != null ? remaining : 0), 128, 198);
      tex.needsUpdate = true;
    };
    ind.userData.update('東', 64);
    return ind;
  }

  function makeTeaCups(topY) {
    const grp = new T.Group();
    [[-1.35, 1.25], [1.35, -1.4]].forEach(([x, z]) => {
      const saucer = new T.Mesh(new T.CylinderGeometry(0.2, 0.18, 0.025, 24), new T.MeshStandardMaterial({ color: '#6b3a22', roughness: 0.5 }));
      saucer.position.set(x, topY + 0.012, z); saucer.receiveShadow = true; grp.add(saucer);
      const cup = new T.Mesh(new T.CylinderGeometry(0.12, 0.09, 0.17, 24), new T.MeshStandardMaterial({ color: '#7a4326', roughness: 0.45 }));
      cup.position.set(x, topY + 0.1, z); cup.castShadow = true; grp.add(cup);
      const tea = new T.Mesh(new T.CircleGeometry(0.105, 24), new T.MeshStandardMaterial({ color: '#b8762a', roughness: 0.2 }));
      tea.rotation.x = -Math.PI / 2; tea.position.set(x, topY + 0.18, z); grp.add(tea);
    });
    return grp;
  }

  function init(sc, rend) {
    scene = sc;
    renderer = rend;
    buildRoom();
    buildLights('table');
  }

  return {
    TW_, TD_, TOP_Y, M,
    init, makeTable, makeChair, toppledChair, puffCloud, impactStar,
    makeCenterIndicator, makeTeaCups,
  };
})();
