/* ============================================================
 * 角色模組 (window.GameChars) — 獨立封裝，方便之後替換美術編輯 bot 的 3D 角色
 * ============================================================ */
window.GameChars = (function () {
  'use strict';
  const T = THREE;
  const { PLUSH, PLUSH_SIZE } = window.PLUSH_ASSETS;

  function canvasTex(w, h, draw) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new T.CanvasTexture(c);
    t.colorSpace = T.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }
  function box(w, h, d, mat, r) {
    const g = r ? new T.RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2, h / 2, d / 2)) : new T.BoxGeometry(w, h, d);
    const m = new T.Mesh(g, mat); m.castShadow = true; m.receiveShadow = true; return m;
  }
  const eyeMat = new T.MeshPhysicalMaterial({ color: '#120e18', roughness: 0.05, clearcoat: 1, clearcoatRoughness: 0.05 });
  const hiMat = new T.MeshBasicMaterial({ color: '#ffffff' });
  const shadowTex = canvasTex(128, 128, (g, w, h) => {
    const grd = g.createRadialGradient(64, 64, 4, 64, 64, 62);
    grd.addColorStop(0, 'rgba(30,14,6,0.55)'); grd.addColorStop(0.6, 'rgba(30,14,6,0.28)'); grd.addColorStop(1, 'rgba(30,14,6,0)');
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
  });

const bandaidMat = new T.MeshStandardMaterial({ color: '#f2c99a', roughness: 0.8 });
const bandaidPadMat = new T.MeshStandardMaterial({ color: '#fff3e0', roughness: 0.9 });
function bandaid() {
  const g = new T.Group();
  const o = box(0.33, 0.125, 0.02, new T.MeshStandardMaterial({ color: '#b9844a', roughness: 0.8 }), 0.012); o.position.z = -0.004; g.add(o);
  const b = box(0.30, 0.10, 0.025, bandaidMat, 0.012); g.add(b);
  const p = box(0.10, 0.085, 0.03, bandaidPadMat, 0.01); g.add(p);
  const dotM = new T.MeshBasicMaterial({ color: '#c9965a' });
  [-1, 1].forEach(sx => { for (let k = -1; k <= 1; k++) { const d = new T.Mesh(new T.CircleGeometry(0.009, 8), dotM); d.position.set(sx * 0.105, k * 0.028, 0.014); g.add(d); } });
  return g;
}
function starShape(r) {
  const sh = new T.Shape();
  for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2 + Math.PI / 2, rr2 = i % 2 ? r * 0.45 : r; const x = Math.cos(a) * rr2, y = Math.sin(a) * rr2; if (i) sh.lineTo(x, y); else sh.moveTo(x, y); }
  sh.closePath();
  return new T.ExtrudeGeometry(sh, { depth: r * 0.25, bevelEnabled: false });
}
const starMat = new T.MeshStandardMaterial({ color: '#ffd23a', emissive: '#ffb000', emissiveIntensity: 0.55, roughness: 0.4 });
function starsOverhead(parent, y, rad, n, tilt) {
  const g = new T.Group(); g.position.y = y;
  for (let i = 0; i < n; i++) {
    const a = i / n * Math.PI * 2 + 0.4;
    const st = new T.Mesh(starShape(0.11), starMat); st.castShadow = false;
    st.position.set(Math.cos(a) * rad, Math.sin(a * 2) * 0.04, Math.sin(a) * rad * 0.7);
    st.rotation.set(tilt || 0.3, -a, a * 0.7);
    g.add(st);
  }
  // little motion arcs
  for (let i = 0; i < 3; i++) {
    const arc = new T.Mesh(new T.TorusGeometry(rad * (0.75 + i * 0.12), 0.008, 4, 12, 0.7), new T.MeshBasicMaterial({ color: '#fff1a8', transparent: true, opacity: 0.8 }));
    const a = i * 2.1; arc.position.set(Math.cos(a) * rad, 0, Math.sin(a) * rad * 0.7); arc.rotation.x = Math.PI / 2; arc.rotation.z = -a; g.add(arc);
  }
  parent.add(g);
  return g;
}

  const plushTexCache = {};
  const plushJobs = [];
  function plushTex(kind, pose) {
    const key = kind + '_' + pose;
    if (plushTexCache[key]) return plushTexCache[key];
    const img = new Image();
    const tex = new T.Texture(img);
    tex.colorSpace = T.SRGBColorSpace;
    tex.anisotropy = 4;
    plushJobs.push(new Promise(res => {
      img.onload = () => { tex.needsUpdate = true; res(); };
      img.onerror = () => res();
      img.src = PLUSH[kind][pose];
    }));
    plushTexCache[key] = tex;
    return tex;
  }

  const PLUSH_BODY = {
    rabbit: [[356, 377], [412, 467], [386, 456]],
    bear:   [[487, 499], [440, 526], [440, 508]],
    cat:    [[477, 500], [425, 526], [415, 500]],
    fox:    [[471, 491], [440, 541], [425, 518]],
  };
  const PLUSH_H = { rabbit: 1.95, bear: 1.9, cat: 1.9, fox: 1.9 };

  function plushChar(kind, opt) {
    opt = opt || {};
    const pose = opt.poseIdx != null ? opt.poseIdx : ((opt.expr === 'battered') ? 2 : ((opt.hit || opt.expr === 'hit') ? 1 : 0));
    const root = new T.Group();
    const [bw, bh] = PLUSH_SIZE[kind][pose];
    const [bodyH, footRow] = PLUSH_BODY[kind][pose];
    const upp = PLUSH_H[kind] / bodyH;
    const w = bw * upp, h = bh * upp;
    const mat = new T.SpriteMaterial({ map: plushTex(kind, pose), transparent: true, alphaTest: 0.35, depthWrite: true });
    const sp = new T.Sprite(mat);
    sp.center.set(0.5, (bh - footRow) / bh);
    sp.scale.set(w, h, 1);
    mat.color.set('#fff1e0');
    root.add(sp);
    if (opt.shadow !== false) {
      const sh = new T.Mesh(new T.PlaneGeometry(w * 0.95, Math.min(w * 0.6, 1.1)), new T.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
      sh.rotation.x = -Math.PI / 2; sh.position.set(0, 0.012, 0.1);
      root.add(sh);
      root.userData.shadow = sh;
    }
    root.userData.sprite = sp;
    root.userData.kind = kind;
    root.userData.topY = h - (bh - footRow) * upp;
    root.userData.plush = true;
    root.userData.setPose = function (poseName) {
      const pIdx = poseName === 'battered' ? 2 : (poseName === 'hit' ? 1 : 0);
      const [bw2, bh2] = PLUSH_SIZE[kind][pIdx];
      const [bH2, fR2] = PLUSH_BODY[kind][pIdx];
      const u2 = PLUSH_H[kind] / bH2;
      sp.material.map = plushTex(kind, pIdx);
      sp.material.needsUpdate = true;
      sp.center.set(0.5, (bh2 - fR2) / bh2);
      sp.scale.set(bw2 * u2, bh2 * u2, 1);
    };
    return root;
  }

const BEAR3D = {
  fur: '#b3855a',
  muzzle: '#b98d63',
  nose: '#6b3f26',
  earIn: '#9c6c45',
  nshells: 20,
  furLen: 0.06,
  density: 90,
  shells: 0,
};
function bearFurMat(shellT, len, opt) {
  opt = opt || {};
  const m = new T.MeshStandardMaterial({ color: opt.color || BEAR3D.fur, roughness: 1.0, metalness: 0.0 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uShell = { value: shellT };
    sh.uniforms.uLen = { value: len };
    sh.uniforms.uDens = { value: opt.density || BEAR3D.density };
    sh.uniforms.uCurl = { value: 0.15 };
    sh.uniforms.uGrav = { value: 0.2 };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nfloat fh0(vec3 p){ p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }')
      .replace('#include <common>', '#include <common>\nattribute float aFur;\nuniform float uCurl;\nuniform float uGrav;\nuniform float uLen;\nuniform float uShell;\nvarying vec3 vFurP;\nvarying float vFurA;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n{ vec3 fn = normalize(objectNormal); float h = uLen * aFur; transformed += fn * h; vec3 up = abs(fn.y) < 0.95 ? vec3(0.0,1.0,0.0) : vec3(1.0,0.0,0.0); vec3 tg = normalize(cross(up, fn)); vec3 bt = cross(fn, tg); float ph = fh0(position * 3.0) * 6.2831; float sw = sin(uShell * 7.0 + ph * 3.0); vec3 lean = tg * cos(ph) + bt * sin(ph) * 0.6; vec3 grav = vec3(0.0,-1.0,0.0) - fn * dot(vec3(0.0,-1.0,0.0), fn); transformed += (lean * (0.9 + 0.5 * sw) * uCurl + grav * 1.2 * uGrav) * h * uShell; }\nvFurP = position;\nvFurA = aFur;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + [
        'uniform float uShell; uniform float uDens;',
        'varying vec3 vFurP; varying float vFurA;',
        'float fh(vec3 p){ p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }',
        'float strandDist(vec3 p, out float rnd){',
        '  vec3 ip = floor(p); vec3 fp = fract(p); float best = 9.0; rnd = 0.0;',
        '  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {',
        '    vec3 o = vec3(float(x), float(y), float(z));',
        '    vec3 c = ip + o;',
        '    vec3 jit = vec3(fh(c), fh(c + 11.3), fh(c + 27.7));',
        '    float d = length(o + jit - fp);',
        '    if (d < best) { best = d; rnd = fh(c + 5.1); }',
        '  }',
        '  return best;',
        '}'].join('\n'))
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + [
        'float fRnd; float fD = strandDist(vFurP * uDens, fRnd);',
        'if (uShell > 0.0) {',
        '  float hLen = 0.55 + 0.45 * fRnd;',
        '  if (uShell > hLen * (0.35 + 0.65 * vFurA)) discard;',
        '  float rad = 0.47 * (1.0 - 0.8 * uShell / max(hLen, 0.01));',
        '  if (fD > rad) discard;',
        '}',
        'float fShade = 0.62 + 0.38 * uShell;',
        'float fVar = 0.90 + 0.20 * fRnd;',
        'diffuseColor.rgb *= fShade * fVar;'].join('\n'))
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n' + [
        '{',
        '  vec3 pn = vec3(fh(floor(vFurP * uDens)), fh(floor(vFurP * uDens) + 3.3), fh(floor(vFurP * uDens) + 7.7)) - 0.5;',
        '  normal = normalize(normal + pn * 0.35);',
        '}'].join('\n'));
  };
  m.customProgramCacheKey = () => 'bearfur' + shellT.toFixed(3) + '_' + len.toFixed(3);
  return m;
}
function bearPrep(geo, furLenFactor) {
  geo = geo.index ? geo.toNonIndexed() : geo;
  const n = geo.attributes.position.count;
  const a = new Float32Array(n);
  a.fill(furLenFactor === undefined ? 1 : furLenFactor);
  geo.setAttribute('aFur', new T.BufferAttribute(a, 1));
  return geo;
}
function bearAddFur(parent, geo, opt) {
  opt = opt || {};
  const len = (opt.len === undefined ? BEAR3D.furLen : opt.len);
  const shells = opt.shells || BEAR3D.nshells;
  const g = new T.Group();
  const base = new T.Mesh(geo, bearFurMat(0, 0, opt));
  base.castShadow = true; base.receiveShadow = true;
  g.add(base);
  for (let i = 1; i <= shells; i++) {
    const t = i / shells;
    const s = new T.Mesh(geo, bearFurMat(t, len, opt));
    s.castShadow = false; s.receiveShadow = true;
    g.add(s);
  }
  parent.add(g);
  return g;
}
function ellipsoid(rx, ry, rz, seg) {
  const g = new T.SphereGeometry(1, seg || 48, Math.round((seg || 48) * 0.7));
  g.scale(rx, ry, rz);
  g.computeVertexNormals();
  return g;
}
function limbGeo(r0, r1, len, seg) {
  const pts = [];
  const N = 14;
  for (let i = 0; i <= N; i++) {
    const a = -Math.PI / 2 + (i / N) * Math.PI / 2;
    pts.push(new T.Vector2(Math.max(0.001, Math.cos(a) * r0), Math.sin(a) * r0));
  }
  for (let i = 0; i <= N; i++) {
    const a = (i / N) * Math.PI / 2;
    pts.push(new T.Vector2(Math.max(0.001, Math.cos(a) * r1), len + Math.sin(a) * r1));
  }
  const g = new T.LatheGeometry(pts, seg || 32);
  g.computeVertexNormals();
  return g;
}
function bearSmooth(color, rough, extra) {
  return new T.MeshPhysicalMaterial(Object.assign({ color, roughness: rough === undefined ? 0.35 : rough, metalness: 0 }, extra || {}));
}

function bear3D(opt) {
  opt = opt || {};
  const expr = opt.expr || '';
  const battered = expr === 'battered' || expr === 'batteredSit';
  const xeyes = expr === 'x' || expr === 'spiral' || expr === 'squish';
  const root = new T.Group();
  const B = new T.Group(); root.add(B);

  // ---- body: pear shape, sitting ----
  const body = ellipsoid(0.50, 0.50, 0.45, 56);
  {
    const p = body.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i) / 0.50;
      const k = 1 - 0.16 * Math.max(0, y);
      p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * (1 - 0.06 * Math.max(0, y)));
    }
    body.computeVertexNormals();
  }
  const bodyG = bearAddFur(B, bearPrep(body), { len: 0.055 });
  bodyG.position.set(0, 0.50, -0.02);

  // ---- legs stretched forward, soles facing front ----
  [-1, 1].forEach(s => {
    const leg = limbGeo(0.20, 0.235, 0.40, 36);
    leg.scale(1.0, 1.0, 0.92);
    const lg = bearAddFur(B, bearPrep(leg), { len: 0.055 });
    lg.position.set(s * 0.27, 0.235, 0.20);
    lg.rotation.x = Math.PI / 2 - 0.10;
    lg.rotation.z = -s * 0.10;
    const sole = new T.Mesh(ellipsoid(0.165, 0.17, 0.05, 32), bearSmooth('#a8764c', 0.95));
    sole.position.set(s * 0.305, 0.245, 0.83);
    sole.rotation.x = -0.10;
    B.add(sole);
    const padM = bearSmooth('#8f6240', 0.95);
    const big = new T.Mesh(ellipsoid(0.065, 0.075, 0.02, 20), padM); big.position.set(s * 0.305, 0.215, 0.878); B.add(big);
    for (let k = 0; k < 3; k++) {
      const toe = new T.Mesh(ellipsoid(0.03, 0.034, 0.018, 16), padM);
      toe.position.set(s * 0.305 + (k - 1) * 0.066, 0.35, 0.865); B.add(toe);
    }
  });

  // ---- arms: long, hanging down at the sides ----
  [-1, 1].forEach(s => {
    const arm = limbGeo(0.125, 0.13, 0.60, 32);
    const ag = bearAddFur(B, bearPrep(arm), { len: 0.055 });
    ag.position.set(s * 0.55, 0.72, 0.08);
    ag.rotation.z = Math.PI - s * (-0.18);
    ag.rotation.x = -0.05;
  });

  // ---- head ----
  const head = new T.Group(); head.position.set(0, 1.27, 0.02); B.add(head);
  bearAddFur(head, bearPrep(ellipsoid(0.50, 0.455, 0.46, 64)), { len: 0.055 });

  // ears
  [-1, 1].forEach(s => {
    const ear = ellipsoid(0.17, 0.165, 0.095, 36);
    const eg = bearAddFur(head, bearPrep(ear), { len: 0.06 });
    eg.position.set(s * 0.35, 0.38, -0.05);
    eg.rotation.z = -s * 0.35;
    const inner = new T.Mesh(ellipsoid(0.09, 0.085, 0.03, 24), bearSmooth(BEAR3D.earIn, 1.0));
    inner.position.set(s * 0.345, 0.375, 0.035); inner.rotation.z = -s * 0.35; head.add(inner);
  });

  // muzzle
  const muz = bearAddFur(head, bearPrep(ellipsoid(0.225, 0.165, 0.15, 40)), { len: 0.035, color: BEAR3D.muzzle });
  muz.position.set(0, -0.11, 0.385);

  // nose
  const nose = new T.Mesh(ellipsoid(0.088, 0.062, 0.045, 32), bearSmooth(BEAR3D.nose, 0.3, { clearcoat: 0.6, clearcoatRoughness: 0.3 }));
  nose.position.set(0, -0.03, 0.585); nose.castShadow = true; head.add(nose);

  // mouth
  const mouthMat = bearSmooth('#4a2a18', 0.6);
  const ml = new T.Mesh(new T.CapsuleGeometry(0.007, 0.05, 4, 8), mouthMat); ml.position.set(0, -0.105, 0.585); head.add(ml);
  const smile = new T.Mesh(new T.TorusGeometry(0.05, 0.007, 6, 20, Math.PI), mouthMat);
  smile.position.set(0, -0.135, 0.575); smile.rotation.z = Math.PI; smile.rotation.x = -0.25; head.add(smile);

  // eyes: black beads
  const eyeMat = bearSmooth('#0d0a08', 0.12, { clearcoat: 1.0, clearcoatRoughness: 0.08 });
  const hiMat = new T.MeshBasicMaterial({ color: '#ffffff' });
  [-1, 1].forEach(s => {
    if (battered && s === 1) {
      const cl = new T.Mesh(new T.TorusGeometry(0.04, 0.009, 6, 18, Math.PI), eyeMat);
      cl.position.set(s * 0.19, 0.06, 0.49); cl.rotation.z = Math.PI; cl.rotation.y = s * 0.35; head.add(cl);
      return;
    }
    if (xeyes) {
      const xg = new T.Group();
      [1, -1].forEach(r => { const b = new T.Mesh(new T.CapsuleGeometry(0.009, 0.075, 4, 8), eyeMat); b.rotation.z = r * Math.PI / 4; xg.add(b); });
      xg.position.set(s * 0.185, 0.07, 0.495); xg.rotation.y = s * 0.35; head.add(xg);
      return;
    }
    const e = new T.Mesh(new T.SphereGeometry(0.044, 24, 18), eyeMat);
    e.position.set(s * 0.18, 0.07, 0.475); head.add(e);
    const hi = new T.Mesh(new T.SphereGeometry(0.012, 10, 8), hiMat);
    hi.position.set(s * 0.18 - 0.014, 0.087, 0.515); head.add(hi);
  });

  if (battered) {
    const bruiseMat = new T.MeshStandardMaterial({ color: '#6e4a86', roughness: 1, transparent: true, opacity: 0.85, depthWrite: false });
    const br = new T.Mesh(new T.SphereGeometry(0.105, 24, 18), bruiseMat);
    br.scale.set(1.25, 1.05, 0.35); br.position.set(0.20, 0.03, 0.455); br.rotation.y = 0.4; head.add(br);
    const br2 = new T.Mesh(new T.SphereGeometry(0.06, 20, 14), new T.MeshStandardMaterial({ color: '#8a5aa0', roughness: 1, transparent: true, opacity: 0.6, depthWrite: false }));
    br2.scale.set(1.2, 1.1, 0.35); br2.position.set(0.25, -0.07, 0.455); br2.rotation.y = 0.5; head.add(br2);
    const bd = new T.Group();
    const bm = bearSmooth('#f6e3cf', 0.8);
    [1, -1].forEach(r => { const b = box(0.25, 0.07, 0.025, bm, 0.01); b.rotation.z = r * Math.PI / 4; bd.add(b); });
    bd.position.set(-0.15, 0.25, 0.455); bd.rotation.y = -0.3; bd.rotation.x = -0.35; head.add(bd);
    const bump = bearAddFur(head, bearPrep(ellipsoid(0.10, 0.08, 0.10, 24)), { len: 0.04 });
    bump.position.set(0.12, 0.44, 0.05);
    const ba = bandaid(); ba.scale.setScalar(1.45); ba.position.set(-0.18, 0.62, 0.47); ba.rotation.z = -0.15; B.add(ba);
    starsOverhead(B, 1.95, 0.42, 6, 0.2);
    if (opt.wobble) B.rotation.z = opt.wobble;
  }

  root.userData.bear3d = true;
  root.userData.topY = battered ? 2.1 : 1.8;
  root.userData.head = head;
  return root;
}



  /* ================= v2: injury levels (modular, reusable by art bot) ================= */
  function injuryLevelForHp(hp, maxHp) {
    // Keep in step with server/gameRoom.js and the medical bands in server/settle.js.
    const r = Math.max(0, hp) / (maxHp || 100) * 100;
    if (r >= 100) return 0;
    if (r >= 60) return 1;
    if (r >= 20) return 2;
    return 3;
  }
  const INJURY_NAMES = ['健康', '輕傷', '中傷', '重傷'];

  const FACE = {
    cat:    { u: 0.50, v: 0.36, w: 0.50 },
    fox:    { u: 0.38, v: 0.43, w: 0.46 },
    rabbit: { u: 0.50, v: 0.25, w: 0.42 },
    bear:   { u: 0.50, v: 0.27, w: 0.55 },
  };

  function drawBandage(g, x, y, L, Wd, rot) {
    g.save(); g.translate(x, y); g.rotate(rot);
    g.fillStyle = 'rgba(120,70,30,0.35)';
    g.beginPath(); g.roundRect(-L / 2 + 2, -Wd / 2 + 3, L, Wd, Wd * 0.35); g.fill();
    g.fillStyle = '#f6d3a6'; g.strokeStyle = '#b9824a'; g.lineWidth = Math.max(2, Wd * 0.09);
    g.beginPath(); g.roundRect(-L / 2, -Wd / 2, L, Wd, Wd * 0.35); g.fill(); g.stroke();
    g.fillStyle = '#fff4e2';
    g.beginPath(); g.roundRect(-L * 0.17, -Wd * 0.40, L * 0.34, Wd * 0.80, Wd * 0.2); g.fill();
    g.fillStyle = '#c9965a';
    [-0.36, 0.36].forEach(k => { for (let j = -1; j <= 1; j++) { g.beginPath(); g.arc(k * L, j * Wd * 0.22, Wd * 0.045, 0, 7); g.fill(); } });
    g.restore();
  }
  function drawBruise(g, x, y, r, alpha) {
    const grd = g.createRadialGradient(x, y, r * 0.1, x, y, r);
    grd.addColorStop(0, 'rgba(78,40,120,' + alpha + ')');
    grd.addColorStop(0.55, 'rgba(110,62,150,' + (alpha * 0.75) + ')');
    grd.addColorStop(1, 'rgba(120,70,160,0)');
    g.fillStyle = grd; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
  }
  function drawBump(g, x, y, r) {
    const grd = g.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.1, x, y, r);
    grd.addColorStop(0, '#ffb0a4'); grd.addColorStop(0.6, '#e8604e'); grd.addColorStop(1, '#a8322a');
    g.fillStyle = grd; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
    g.strokeStyle = '#7a1f1a'; g.lineWidth = Math.max(2, r * 0.08); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.8)'; g.lineWidth = Math.max(2, r * 0.07);
    for (let i = 0; i < 5; i++) { const a = -Math.PI * 0.9 + i * Math.PI * 0.45; g.beginPath(); g.moveTo(x + Math.cos(a) * r * 1.15, y + Math.sin(a) * r * 1.15); g.lineTo(x + Math.cos(a) * r * 1.5, y + Math.sin(a) * r * 1.5); g.stroke(); }
  }
  function drawHeadWrap(g, cx, cy, fw, fh) {
    g.save();
    g.fillStyle = '#fbf8f0'; g.strokeStyle = '#b9ad98'; g.lineWidth = Math.max(2, fw * 0.018);
    const w = fw * 1.02, h = fh * 0.24;
    g.beginPath(); g.roundRect(cx - w / 2, cy - h / 2, w, h, h * 0.3); g.fill(); g.stroke();
    g.strokeStyle = 'rgba(170,155,130,0.8)'; g.lineWidth = Math.max(1.5, fw * 0.012);
    for (let i = -2; i <= 2; i++) { g.beginPath(); g.moveTo(cx + i * w * 0.18 - w * 0.05, cy - h / 2); g.lineTo(cx + i * w * 0.18 + w * 0.05, cy + h / 2); g.stroke(); }
    g.fillStyle = '#f3eee2'; g.strokeStyle = '#b9ad98';
    g.beginPath(); g.moveTo(cx + w / 2 - 4, cy - h * 0.3); g.lineTo(cx + w / 2 + fw * 0.13, cy - h * 0.9); g.lineTo(cx + w / 2 + fw * 0.10, cy + h * 0.2); g.closePath(); g.fill(); g.stroke();
    g.restore();
  }

  function drawStar(g, x, y, r, rot) {
    g.save(); g.translate(x, y); g.rotate(rot || 0);
    g.beginPath();
    for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5; const rr = i % 2 ? r * 0.45 : r; g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
    g.closePath();
    g.fillStyle = '#ffd23a'; g.fill();
    g.lineWidth = Math.max(2, r * 0.12); g.strokeStyle = '#c8860a'; g.stroke();
    g.restore();
  }

  function makeInjuryOverlayTexture(kind, level) {
    const img = plushTex(kind, 0).image;
    const W = (img && img.width) || PLUSH_SIZE[kind][0][0];
    const H = (img && img.height) || PLUSH_SIZE[kind][0][1];
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d');
    const F = FACE[kind] || FACE.cat;
    const cx = F.u * W, fw = F.w * W, fh = fw * 0.8;
    const cy = F.v * H;
    const L = fw * 0.40, Wd = fw * 0.14;
    if (level >= 1) {
      drawBandage(g, cx + fw * 0.27, cy + fh * 0.22, L, Wd, -0.35);
      drawBruise(g, cx - fw * 0.27, cy + fh * 0.18, fw * 0.08, 0.55);
    }
    if (level >= 2) {
      drawBruise(g, cx - fw * 0.25, cy + fh * 0.02, fw * 0.17, 0.8);
      drawBruise(g, cx + fw * 0.24, cy + fh * 0.30, fw * 0.13, 0.7);
      drawBandage(g, cx - fw * 0.22, cy - fh * 0.30, L * 1.05, Wd, 0.7);
      drawBandage(g, cx - fw * 0.22, cy - fh * 0.30, L * 1.05, Wd, -0.7);
      drawBump(g, cx + fw * 0.22, cy - fh * 0.62, fw * 0.13);
    }
    if (level >= 3) {
      drawBruise(g, cx + fw * 0.25, cy + fh * 0.02, fw * 0.17, 0.85);
      drawBruise(g, cx - fw * 0.26, cy + fh * 0.30, fw * 0.12, 0.7);
      drawBandage(g, cx + fw * 0.24, cy - fh * 0.28, L, Wd, 0.7);
      drawBandage(g, cx + fw * 0.24, cy - fh * 0.28, L, Wd, -0.7);
      drawHeadWrap(g, cx, cy - fh * 0.40, fw, fh);
    }
    if (level >= 3) {
      // dizzy stars circling the head (drawn on the sprite so they stay visible in the close table camera)
      const sr = fw * 0.11;
      const sy = Math.max(sr * 1.2, cy - fh * 0.98);
      drawStar(g, cx - fw * 0.34, sy + sr * 0.5, sr, -0.3);
      drawStar(g, cx, sy - sr * 0.2, sr * 1.15, 0.2);
      drawStar(g, cx + fw * 0.34, sy + sr * 0.5, sr, 0.5);
    }
    if (img && img.width) {
      g.globalCompositeOperation = 'destination-in';
      g.drawImage(img, 0, 0, W, H);
      g.globalCompositeOperation = 'source-over';
    }
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace;
    return t;
  }

  function makeBearInjury(level) {
    const grp = new T.Group();
    const bruiseMat = (a) => new T.MeshStandardMaterial({ color: '#5e3a80', roughness: 1, transparent: true, opacity: a, depthWrite: false });
    const addBruise = (x, y, r, a) => {
      const b = new T.Mesh(new T.SphereGeometry(r, 20, 14), bruiseMat(a));
      b.scale.set(1.2, 1.0, 0.3); b.position.set(x, y, 0.455); grp.add(b);
    };
    const addCross = (x, y, s) => {
      const bd = new T.Group();
      [1, -1].forEach(r => { const b = bandaid(); b.scale.setScalar(s); b.rotation.z = r * Math.PI / 4; bd.add(b); });
      bd.position.set(x, y, 0.47); grp.add(bd);
    };
    if (level >= 1) {
      const ba = bandaid(); ba.scale.setScalar(1.25); ba.position.set(0.22, -0.08, 0.47); ba.rotation.z = -0.3; grp.add(ba);
      addBruise(-0.22, -0.02, 0.06, 0.55);
    }
    if (level >= 2) {
      addBruise(-0.19, 0.05, 0.12, 0.82);
      addBruise(0.21, -0.12, 0.08, 0.7);
      addCross(-0.16, 0.25, 1.1);
      const bumpMat = new T.MeshStandardMaterial({ color: '#d9503f', roughness: 0.8 });
      const bump = new T.Mesh(new T.SphereGeometry(0.11, 24, 18), bumpMat);
      bump.position.set(0.14, 0.46, 0.12); bump.castShadow = true; grp.add(bump);
    }
    if (level >= 3) {
      addBruise(0.19, 0.05, 0.12, 0.85);
      addCross(0.18, 0.25, 1.0);
      const wrapMat = new T.MeshStandardMaterial({ color: '#fbf8f0', roughness: 0.95 });
      const wrap = new T.Mesh(new T.CylinderGeometry(0.515, 0.515, 0.15, 40, 1, true), wrapMat);
      wrap.position.set(0, 0.19, 0); grp.add(wrap);
      const knot = new T.Mesh(new T.SphereGeometry(0.07, 14, 10), wrapMat); knot.position.set(0.48, 0.22, 0.12); grp.add(knot);
    }
    return grp;
  }

  const injuryRoots = [];
  function setInjury(root, level) {
    if (root && root.userData && (root.userData.glb || root.userData.sprite25d) && typeof root.userData.setInjury === 'function') {
      root.userData.setInjury(level);
      return;
    }
    level = Math.max(0, Math.min(3, level | 0));
    const ud = root.userData;
    ud.injuryLevel = level;
    const host = ud.anim || root;
    if (ud.injuryObj) { ud.injuryObj.parent.remove(ud.injuryObj); ud.injuryObj = null; }
    if (ud.injuryStars) { ud.injuryStars.parent.remove(ud.injuryStars); ud.injuryStars = null; }
    if (level <= 0) return;
    if (ud.bear3d) {
      const head = ud.head;
      const inj = makeBearInjury(level);
      head.add(inj); ud.injuryObj = inj;
      if (level >= 3) { const st = starsOverhead(head, 0.62, 0.34, 4, 0.2); st.position.z = 0.62; st.traverse(o => { if (o.material) { o.material = o.material.clone(); o.material.depthTest = false; } o.renderOrder = 30; }); ud.injuryStars = st; }
    } else if (ud.sprite) {
      const sp = ud.sprite;
      const kind = ud.kind;
      const mat = new T.SpriteMaterial({ map: makeInjuryOverlayTexture(kind, level), transparent: true, depthWrite: false });
      const ov = new T.Sprite(mat);
      ov.center.copy(sp.center);
      ov.scale.copy(sp.scale);
      ov.renderOrder = 2;
      host.add(ov);
      ud.injuryObj = ov;
      if (level >= 3) {
        const st = starsOverhead(host, (ud.topY || 1.9) + 0.12, 0.36, 4, 0.1);
        ud.injuryStars = st;
      }
    }
  }

  function updateInjuries(dt) {
    injuryRoots.forEach(r => { if (r.userData.injuryStars) r.userData.injuryStars.rotation.y += dt * 2.4; });
  }

  /* ================= v2: plush walking animation ================= */
  function updateWalk(root, dt, speed, time) {
    const ud = root.userData;
    const anim = ud.anim;
    if (!anim) return;
    const moving = speed > 0.35;
    const target = moving ? Math.min(1, speed / 2.2) : 0;
    ud.walkAmt = (ud.walkAmt || 0) + (target - (ud.walkAmt || 0)) * Math.min(1, dt * 9);
    const amt = ud.walkAmt;
    const freq = 9.5;
    ud.walkPhase = (ud.walkPhase || 0) + dt * freq * (0.4 + 0.6 * amt);
    const ph = ud.walkPhase;
    const sway = Math.sin(ph) * 0.17 * amt;
    const bob = Math.abs(Math.sin(ph)) * 0.13 * amt;
    const lean = 0.10 * amt;
    const breathe = moving ? 0 : Math.sin(time * 2.2) * 0.012;
    anim.rotation.z = sway;
    anim.rotation.x = lean;
    anim.position.y = bob + breathe;
    const sq = 1 + Math.sin(ph * 2) * 0.035 * amt + breathe;
    anim.scale.set(1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq));
    if (ud.limbs) {
      ud.limbs.arms.forEach((a, i) => { a.rotation.x = (i === 0 ? 1 : -1) * Math.sin(ph) * 0.55 * amt; });
    }
  }

  function addHitbox(root, kind, seatIdx) {
    // Generous invisible collider so iPad touch raycasting on Fox / Bear / Rabbit is effortless
    const r = kind === 'bear' ? 1.25 : 1.35;
    const h = kind === 'bear' ? 2.6 : 2.8;
    const hb = new T.Mesh(
      new T.CylinderGeometry(r, r * 0.9, h, 12),
      new T.MeshBasicMaterial({ visible: false })
    );
    hb.position.set(0, h * 0.5, 0);
    hb.userData.hitSeat = seatIdx;
    hb.userData.hitKind = kind;
    root.add(hb);
    root.userData.hitbox = hb;
    return hb;
  }

  function createFallbackCharacter(kind, opt) {
    opt = opt || {};
    let root;
    if (kind === 'bear') {
      root = bear3D(opt);
      root.userData.kind = 'bear';
      const stars = starsOverhead(root, 1.98, 0.45, 3, 0.14);
      stars.visible = false;
      root.userData.hitStars = stars;
      root.userData.setPose = function (poseName) {
        stars.visible = (poseName === 'hit' || poseName === 'battered');
      };
    } else {
      root = plushChar(kind, opt);
    }
    if (opt.seatIdx != null) addHitbox(root, kind, opt.seatIdx);
    const anim = new T.Group();
    root.children.slice().forEach(ch => { if (ch !== root.userData.hitbox) anim.add(ch); });
    root.add(anim);
    root.userData.anim = anim;
    if (root.userData.bear3d) {
      const B = anim.children.find(c => c.isGroup) || anim;
      const arms = [];
      B.children.forEach(ch => {
        if (Math.abs(Math.abs(ch.position.x) - 0.55) < 0.03 && Math.abs(ch.position.y - 0.72) < 0.03) arms.push(ch);
      });
      if (arms.length) root.userData.limbs = { arms };
    }
    injuryRoots.push(root);
    root.userData.setInjury = (lvl) => setInjury(root, lvl);
    return root;
  }

  const MODEL_KINDS = ['cat', 'fox', 'bear', 'rabbit'];
  const MODEL_STATES = ['normal', 'hit', 'battered'];
  // Every frame is trimmed; SPRITE_META (sprite_meta.js) keeps where the crop sat in the full
  // square render, so all frames of one character line up: kind -> frame -> [x, y, w, h].
  const META = window.SPRITE_META || {};
  const TABLE_FRAMES = ['table_normal', 'table_smug', 'table_nervous', 'table_hit'];
  const TABLE = { size: 4, ax: 0.5, ay: 0.8303 };
  const BRAWL = { size: 3.35, ax: 0.5, ay: 0.745 };
  // The tail sits on one side, so the seated picture is nudged to keep the face centred.
  const TABLE_SHIFT = { fox: 0.0508, cat: 0.03 };
  const BRAWL_TOP = { cat: 1.95, fox: 2.0, bear: 1.9, rabbit: 1.95 };
  const SPRITE_TINT = { cat: '#fff2e2', fox: '#fff2e2', bear: '#fff2e2', rabbit: '#f4e4d0' };
  const glbCache = {};
  const spriteTex = {};
  let modelsReady = false;
  const _camRight = new T.Vector3();
  const _toTable = new T.Vector3();
  const _seatOut = new T.Vector3();

  function tablePose(state) {
    if (state === 'hit' || state === 'smug') return state;
    return state === 'battered' || state === 'nervous' ? 'nervous' : 'normal';
  }

  function spriteUrl(kind, state) {
    const pose = tablePose(state);
    const who = MODEL_KINDS.indexOf(kind) >= 0 ? kind : 'cat';
    return spritePath(who, 'table_' + pose);
  }

  const ART = 2;
  function spritePath(kind, frame) {
    const key = kind + '/' + frame;
    // Browsers keep pictures for an hour. Raise ART whenever pictures change, or old ones get drawn at the new size.
    return (window.SPRITE_URLS && window.SPRITE_URLS[key]) || (window.ASSET_BASE || '/') + 'assets/characters_25d/sprites/' + key + '.webp?v=' + ART;
  }

  function loadSpriteTex(kind, frame, onDone) {
    const key = kind + '/' + frame;
    if (spriteTex[key]) {
      if (onDone) onDone(spriteTex[key].userData && spriteTex[key].userData.failed ? null : spriteTex[key]);
      return spriteTex[key];
    }
    const tex = new T.TextureLoader().load(
      spritePath(kind, frame),
      () => { tex.userData.ready = true; if (onDone) onDone(tex); },
      undefined,
      () => { tex.userData.failed = true; if (onDone) onDone(null); }
    );
    tex.colorSpace = T.SRGBColorSpace;
    tex.generateMipmaps = true;
    tex.minFilter = T.LinearMipmapLinearFilter;
    tex.magFilter = T.LinearFilter;
    tex.anisotropy = 4;
    tex.userData = tex.userData || {};
    spriteTex[key] = tex;
    return tex;
  }

  const geoCache = {};
  function frameGeometry(kind, frame) {
    const key = kind + '/' + frame;
    if (geoCache[key]) return geoCache[key];
    const box = (META[kind] && META[kind][frame]) || [0, 0, 1, 1];
    const seated = frame.indexOf('table_') === 0;
    const A = seated ? TABLE : BRAWL;
    const ax = A.ax - (seated && frame.slice(-2) === '_s' ? TABLE_SHIFT[kind] || 0 : 0);
    const geo = new T.PlaneGeometry(box[2] * A.size, box[3] * A.size);
    geo.translate((box[0] + box[2] / 2 - ax) * A.size, (A.ay - box[1] - box[3] / 2) * A.size, 0);
    return (geoCache[key] = geo);
  }

  function applyBillboardFrame(root, frame) {
    const kind = root.userData.kind;
    const mesh = root.userData.billboard;
    if (!mesh || root.userData.frame === frame) return;
    const tex = loadSpriteTex(kind, frame);
    // Keep the last picture up until the next one has arrived, so nothing blinks.
    if (root.userData.frame && !(tex.userData && tex.userData.ready)) return;
    mesh.geometry = frameGeometry(kind, frame);
    mesh.material.map = tex;
    root.userData.frame = frame;
    if (root.userData.mode === 'table') root.userData.topY = 1.6;
  }

  function createSpriteCharacter(kind, opt) {
    opt = opt || {};
    const mode = opt.mode === 'brawl' ? 'brawl' : 'table';
    const root = new T.Group();
    root.userData.kind = kind;
    root.userData.sprite25d = true;
    root.userData.mode = mode;
    root.userData.injuryLevel = 0;
    root.userData.pose = 'normal';
    root.userData.flipX = false;
    root.userData.walkPhase = 0;
    root.userData.throwT = 0;
    root.userData.wasHolding = false;
    const mesh = new T.Mesh(
      new T.PlaneGeometry(1, 1),
      new T.MeshBasicMaterial({
        map: loadSpriteTex(kind, mode === 'brawl' ? 'idle_0' : 'table_normal'),
        color: SPRITE_TINT[kind] || '#fff2e2',
        transparent: true,
        alphaTest: 0.02,
        depthWrite: true,
        depthTest: true,
        polygonOffset: mode === 'table',
        polygonOffsetFactor: mode === 'table' ? -2 : 0,
        polygonOffsetUnits: mode === 'table' ? -6 : 0,
        side: T.DoubleSide,
      })
    );
    mesh.renderOrder = mode === 'table' ? 1 : 0;
    root.add(mesh);
    root.userData.billboard = mesh;
    const shadow = new T.Mesh(
      new T.PlaneGeometry(1.15, 0.72),
      new T.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.set(0, mode === 'table' ? -0.02 : 0.012, 0.04);
    root.add(shadow);
    root.userData.shadow = shadow;
    applyBillboardFrame(root, mode === 'brawl' ? 'idle_0' : 'table_normal');
    if (mode === 'table') shadow.visible = false;
    else { shadow.renderOrder = -3; root.userData.topY = BRAWL_TOP[kind] || 1.95; }
    if (opt.seatIdx != null) addHitbox(root, kind, opt.seatIdx);
    root.userData.setPose = function (poseName) {
      const next = poseName === 'hit' || poseName === 'battered' ? poseName : 'normal';
      root.userData.pose = next;
    };
    root.userData.setInjury = function (level) {
      level = Math.max(0, Math.min(3, level | 0));
      root.userData.injuryLevel = level;
      if (root.userData.pose === 'hit') return;
      root.userData.setPose(level > 0 ? 'battered' : 'normal');
    };
    injuryRoots.push(root);
    return root;
  }

  // Seated people are drawn from the front, or turned toward the table from its left side.
  function tableFrame(root, camera) {
    const u = root.userData;
    let pose = u.pose === 'hit' ? 'hit' : (u.pose === 'battered' || u.injuryLevel > 0 ? 'nervous' : 'normal');
    if (pose !== 'hit' && u.smugT > 0) pose = 'smug';
    let side = 0;
    if (camera) {
      _camRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
      _toTable.set(-root.position.x, 0, -root.position.z);
      if (_toTable.lengthSq() > 1e-6) side = _toTable.normalize().dot(_camRight);
    }
    const turned = Math.abs(side) > 0.5;
    u.flipX = turned && side < 0;
    return 'table_' + pose + (turned ? '_s' : '');
  }

  function syncBillboard(root, camera, dt, time) {
    const mesh = root.userData.billboard;
    if (!mesh || !camera) return;
    root.rotation.set(0, 0, 0);
    mesh.quaternion.copy(camera.quaternion);
    const breathe = 1 + Math.sin(time * 2.2 + (root.userData.kind || '').length) * 0.018;
    const hit = root.userData.pose === 'hit';
    const angry = (root.userData.anger || 0) >= 70;
    const shake = hit ? Math.sin(time * 42) * 0.045 : (angry ? Math.sin(time * 18) * 0.02 : 0);
    // Position is in the seat root's space, so aim the offset at the camera
    // instead of along world Z. That keeps every seat in front of its chair.
    mesh.position.set(0, 0, 0);
    if (root.userData.mode === 'table') {
      // mesh.position is in the seat root's space. The chair sits outward from
      // the seat, so a camera behind that chair must not pull the plane into it.
      _toTable.copy(camera.position);
      root.worldToLocal(_toTable);
      if (_toTable.lengthSq() > 1e-6) _toTable.normalize();
      _seatOut.set(root.position.x, 0, root.position.z);
      if (_seatOut.lengthSq() < 1e-6) _seatOut.set(0, 0, 1);
      else _seatOut.normalize();
      const towardChair = _toTable.x * _seatOut.x + _toTable.z * _seatOut.z;
      const push = 0.22;
      if (towardChair > 0.12) {
        // Camera is behind this chair. Ease the plane toward the table and up
        // so the cushion stops slicing the legs, without leaving the seat.
        _seatOut.multiplyScalar(-0.12);
        mesh.position.set(_seatOut.x, 0, _seatOut.z);
      } else {
        mesh.position.copy(_toTable).multiplyScalar(push);
        mesh.position.y += 0.04;
      }
    }
    _camRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
    mesh.position.addScaledVector(_camRight, shake);
    const flip = !!root.userData.flipX;
    mesh.scale.set((flip ? -1 : 1) * breathe, breathe, 1);
  }

  // What someone holds up rides above the head, between both paws.
  function handWorldPos(root) {
    if (!root || !root.userData.billboard) return null;
    root.updateMatrixWorld(true);
    return new T.Vector3(0, 1.72, 0.06).applyMatrix4(root.matrixWorld);
  }

  const NODE_NAMES = ['CharacterRoot', 'Body', 'Head', 'FaceGroup', 'LeftEar', 'RightEar', 'LeftArm', 'RightArm', 'LeftLeg', 'RightLeg', 'Tail', 'Stars'];

  function bindNodes(model) {
    const nodes = {};
    const rest = {};
    NODE_NAMES.forEach((name) => {
      const node = model.getObjectByName(name);
      nodes[name] = node;
      if (!node) return;
      rest[name] = {
        px: node.position.x, py: node.position.y, pz: node.position.z,
        rx: node.rotation.x, ry: node.rotation.y, rz: node.rotation.z,
      };
    });
    return { nodes, rest };
  }

  function restOf(root, name) {
    return (root.userData.rest && root.userData.rest[name]) || { px: 0, py: 0, pz: 0, rx: 0, ry: 0, rz: 0 };
  }

  function mountModel(root, kind, state) {
    const src = glbCache[kind + '_' + state];
    if (!src) return false;
    const anim = root.userData.anim;
    if (root.userData.model) anim.remove(root.userData.model);
    const model = src.clone(true);
    model.traverse((obj) => {
      if (obj.isMesh) { obj.castShadow = true; obj.receiveShadow = true; }
    });
    anim.add(model);
    const box = new T.Box3().setFromObject(model);
    const bound = bindNodes(model);
    root.userData.model = model;
    root.userData.nodes = bound.nodes;
    root.userData.rest = bound.rest;
    root.userData.pose = state;
    root.userData.topY = Math.max(1.4, box.max.y);
    root.userData.glb = true;
    return true;
  }

  function createGlbCharacter(kind, opt) {
    const root = new T.Group();
    root.userData.kind = kind;
    root.userData.injuryLevel = 0;
    root.userData.pose = 'normal';
    const anim = new T.Group();
    root.add(anim);
    root.userData.anim = anim;
    const shadow = new T.Mesh(
      new T.PlaneGeometry(1.35, 0.9),
      new T.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.set(0, 0.012, 0.08);
    root.add(shadow);
    root.userData.shadow = shadow;
    if (!mountModel(root, kind, 'normal')) return null;
    if (opt.seatIdx != null) addHitbox(root, kind, opt.seatIdx);
    root.userData.setPose = function (poseName) {
      const next = poseName === 'hit' || poseName === 'battered' ? poseName : 'normal';
      if (next === 'normal' && root.userData.injuryLevel > 0) {
        mountModel(root, kind, 'battered');
        return;
      }
      if (root.userData.pose !== next) mountModel(root, kind, next);
    };
    root.userData.setInjury = function (level) {
      level = Math.max(0, Math.min(3, level | 0));
      root.userData.injuryLevel = level;
      if (root.userData.pose === 'hit') return;
      mountModel(root, kind, level > 0 ? 'battered' : 'normal');
    };
    injuryRoots.push(root);
    return root;
  }

  function createCharacter(kind, opt) {
    opt = opt || {};
    if (modelsReady) return createSpriteCharacter(kind, opt);
    return createFallbackCharacter(kind, opt);
  }

  function preloadModels() {
    if (!window.GLTFLoader) return Promise.resolve(false);
    const loader = new window.GLTFLoader();
    const jobs = [];
    MODEL_KINDS.forEach((kind) => {
      MODEL_STATES.forEach((state) => {
        const key = kind + '_' + state;
        jobs.push(loader.loadAsync('/assets/characters/glb/' + key + '.glb').then((gltf) => {
          glbCache[key] = gltf.scene;
        }).catch((err) => {
          console.warn('character glb failed', key, err);
        }));
      });
    });
    return Promise.all(jobs).then(() => {
      modelsReady = MODEL_KINDS.every((kind) => MODEL_STATES.every((state) => !!glbCache[kind + '_' + state]));
      return modelsReady;
    });
  }

  function loadFrames(pick) {
    const jobs = [];
    MODEL_KINDS.forEach((kind) => Object.keys(META[kind] || {}).filter(pick).forEach((frame) => {
      jobs.push(new Promise((resolve) => { loadSpriteTex(kind, frame, (tex) => resolve(!!tex)); }));
    }));
    return Promise.all(jobs);
  }

  // The brawl pictures come one by one: all at once would freeze a phone just as the first hand is dealt.
  // Every doll gets its standing and walking pictures first.
  function trickle(pick) {
    const queue = [];
    MODEL_KINDS.forEach((kind) => Object.keys(META[kind] || {}).filter(pick).forEach((frame) => queue.push([kind, frame])));
    const rank = (f) => (/idle|stand/.test(f) ? 0 : /walk/.test(f) ? 1 : 2);
    queue.sort((a, b) => rank(a[1]) - rank(b[1]));
    const next = () => {
      const job = queue.shift();
      if (job) loadSpriteTex(job[0], job[1], () => setTimeout(next, 24));
    };
    next();
  }

  // The table only waits for the seated pictures; the brawl frames follow in the background.
  function preloadSprites() {
    const seated = (f) => f.indexOf('table_') === 0;
    return loadFrames(seated).then((ok) => {
      modelsReady = ok.length >= MODEL_KINDS.length * TABLE_FRAMES.length && ok.every(Boolean);
      trickle((f) => !seated(f));
      return modelsReady;
    });
  }

  function preloadAll() {
    ['cat', 'fox', 'rabbit', 'bear'].forEach(k => { plushTex(k, 0); plushTex(k, 1); plushTex(k, 2); });
    return Promise.all(plushJobs.slice().concat([preloadSprites()]));
  }

  const prevUpdateInjuries = updateInjuries;
  function updateInjuriesAndStars(dt) {
    prevUpdateInjuries(dt);
    injuryRoots.forEach((root) => {
      const stars = root.userData.nodes && root.userData.nodes.Stars;
      if (stars && root.userData.pose !== 'normal') stars.rotation.y += dt * 2.4;
    });
  }

  const prevUpdateWalk = updateWalk;
  function updateWalkOrGlb(root, dt, speed, time, camera, motion) {
    if (root && root.userData.sprite25d) {
      updateBrawlSprite(root, dt, speed, time, camera, motion || {});
      return;
    }
    if (!root.userData.glb) { prevUpdateWalk(root, dt, speed, time); return; }
    const nodes = root.userData.nodes || {};
    const moving = speed > 0.35;
    const target = moving ? Math.min(1, speed / 2.2) : 0;
    root.userData.walkAmt = (root.userData.walkAmt || 0) + (target - (root.userData.walkAmt || 0)) * Math.min(1, dt * 9);
    const amt = root.userData.walkAmt;
    root.userData.walkPhase = (root.userData.walkPhase || 0) + dt * 10 * (0.35 + 0.65 * amt);
    const swing = Math.sin(root.userData.walkPhase);
    const leftLeg = restOf(root, 'LeftLeg');
    const rightLeg = restOf(root, 'RightLeg');
    const leftArm = restOf(root, 'LeftArm');
    const rightArm = restOf(root, 'RightArm');
    const body = restOf(root, 'Body');
    const head = restOf(root, 'Head');
    const face = restOf(root, 'FaceGroup');
    const tail = restOf(root, 'Tail');
    if (nodes.LeftLeg) nodes.LeftLeg.rotation.x = leftLeg.rx + swing * 0.55 * amt;
    if (nodes.RightLeg) nodes.RightLeg.rotation.x = rightLeg.rx - swing * 0.55 * amt;
    if (root.userData.holding) {
      if (nodes.LeftArm) nodes.LeftArm.rotation.x = leftArm.rx - 2.1;
      if (nodes.RightArm) nodes.RightArm.rotation.x = rightArm.rx - 2.1;
    } else {
      if (nodes.LeftArm) nodes.LeftArm.rotation.x = leftArm.rx - swing * 0.45 * amt;
      if (nodes.RightArm) nodes.RightArm.rotation.x = rightArm.rx + swing * 0.45 * amt;
    }
    if (nodes.Body) nodes.Body.position.y = body.py + Math.abs(swing) * 0.05 * amt;
    if (nodes.Head) nodes.Head.rotation.x = head.rx + (moving ? 0.04 : Math.sin(time * 1.6) * 0.03);
    if (nodes.FaceGroup) nodes.FaceGroup.rotation.x = face.rx;
    if (nodes.Tail) nodes.Tail.rotation.y = tail.ry + Math.sin(time * 2.2) * 0.18;
  }

  const _look = new T.Vector3();
  function updateBrawlSprite(root, dt, speed, time, camera, motion) {
    const u = root.userData;
    const holding = !!motion.holding;
    if (u.wasHolding && !holding) u.throwT = 0.38;
    u.wasHolding = holding;
    if (u.throwT > 0) u.throwT -= dt;
    if (u.punchT > 0) u.punchT -= dt;
    u.hitT = u.pose === 'hit' ? (u.hitT || 0) + dt : 0;

    // Turn relative to the camera: 0 faces the viewer, 180 shows the back; left is the mirror image.
    const moving = speed > 0.35;
    if (camera) {
      const vx = motion.vx || 0, vz = motion.vz || 0;
      const useV = moving && Math.hypot(vx, vz) > 0.02;
      const x = useV ? vx : (motion.faceX || 0), z = useV ? vz : (motion.faceZ != null ? motion.faceZ : 1);
      _camRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
      camera.getWorldDirection(_look); _look.y = 0;
      if (_look.lengthSq() > 1e-6) _look.normalize();
      const right = x * _camRight.x + z * _camRight.z;
      const toward = -(x * _look.x + z * _look.z);
      const len = Math.hypot(right, toward);
      if (len > 1e-4) {
        u.yaw = Math.atan2(Math.abs(right), toward) * 180 / Math.PI;
        if (Math.abs(right) / len > 0.12) u.flipX = right < 0;
      }
    }
    const yaw = u.yaw || 0;
    const five = Math.round(yaw / 45) * 45;
    const two = yaw <= 90 ? 45 : 135;
    let frame;
    if (motion.ko) frame = 'ko_' + (yaw < 22 ? 0 : 45);
    else if (u.pose === 'hit') frame = 'fly' + (u.hitT < 0.1 ? 0 : u.hitT < 0.34 ? 1 : 2) + '_' + two;
    else if (u.throwT > 0) frame = 'throw' + (u.throwT > 0.24 ? 1 : 2) + '_' + two;
    else if (holding) frame = 'throw0_' + two;
    else if (u.punchT > 0) frame = 'punch' + (u.punchT > 0.29 ? 0 : u.punchT > 0.12 ? 1 : 2) + '_' + two;
    else if (moving) {
      u.walkPhase += dt * 13;
      frame = 'walk' + (Math.floor(u.walkPhase) % 8) + '_' + five;
    } else frame = 'idle_' + five;
    applyBillboardFrame(root, frame);
    u.topY = (BRAWL_TOP[u.kind] || 1.95) + (holding ? 1.0 : 0) - (motion.ko ? 0.5 : 0);
    syncBillboard(root, camera, dt, time);
    if (holding && moving && u.billboard) u.billboard.position.y += Math.abs(Math.sin(time * 11)) * 0.09;
  }

  function updateTable(root, dt, time, camera) {
    if (root && root.userData.sprite25d) {
      if (root.userData.smugT > 0) root.userData.smugT -= dt;
      applyBillboardFrame(root, tableFrame(root, camera));
      syncBillboard(root, camera, dt, time || 0);
      return;
    }
    if (!root || !root.userData.glb) return;
    const nodes = root.userData.nodes || {};
    const nod = Math.sin(time * 1.5 + (root.userData.kind || '').length) * 0.045;
    const head = restOf(root, 'Head');
    const face = restOf(root, 'FaceGroup');
    const leftEar = restOf(root, 'LeftEar');
    const rightEar = restOf(root, 'RightEar');
    const tail = restOf(root, 'Tail');
    const body = restOf(root, 'Body');
    if (nodes.Head) nodes.Head.rotation.x = head.rx + nod;
    if (nodes.FaceGroup) nodes.FaceGroup.rotation.z = face.rz + nod * 0.25;
    if (nodes.LeftEar) nodes.LeftEar.rotation.z = leftEar.rz + Math.sin(time * 2.1) * 0.04;
    if (nodes.RightEar) nodes.RightEar.rotation.z = rightEar.rz - Math.sin(time * 2.1 + 0.4) * 0.04;
    if (nodes.Tail) nodes.Tail.rotation.y = tail.ry + Math.sin(time * 1.8) * 0.16;
    if (nodes.Body) nodes.Body.position.y = body.py + Math.sin(time * 2.0) * 0.012;
  }

  return {
    createCharacter, preloadAll, starsOverhead, bandaid, shadowTex, setInjury, injuryLevelForHp, INJURY_NAMES,
    updateInjuries: updateInjuriesAndStars, updateWalk: updateWalkOrGlb, updateTable, makeInjuryOverlayTexture,
    plushImage: (k, state) => spriteUrl(k, state || 'normal'),
    spriteUrl, modelsReady: () => modelsReady, handWorldPos,
  };
})();
