const $ = (i) => document.getElementById(i), [room, key] = location.hash.slice(1).split('.');
const BG = { pot: '#f3b58a', shake: '#ffd9a8', omelette: '#ffe28a', sausage: '#f4a08a', fry: '#ffcf7a', chop: '#cfe3c0', wash: '#bfe3f2', serve: '#cdd3f5', dark: '#7f8fd0', rain: '#9fc4e0', monkey: '#f0c39a' }, EI = { dark: 'torch', rain: 'umbrella', monkey: 'fan' };
const pic = (k) => `img/${EI[k] || 'k-' + k}.webp`;
let swap = false, id, me = null, ws, retry = 0, stop = false, ready = false, V = null, st = null, hold = false, moved = false;
try { id = sessionStorage.getItem('mk-id'); me = JSON.parse(sessionStorage.getItem('mk-me')); } catch {}
if (!/^[a-z0-9]{8,24}$/.test(id || '')) { id = [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, '0')).join(''); try { sessionStorage.setItem('mk-id', id); } catch {} }
const send = (m) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify({ t: 'c', m })); }, off = (s) => { $('off').textContent = s; $('off').hidden = !s; };
let ac; const beep = (f, d = .15, t = 0) => { if (!ac) return; const o = ac.createOscillator(), g = ac.createGain(), s = ac.currentTime + t; o.frequency.value = f; g.gain.setValueAtTime(.25, s); g.gain.exponentialRampToValueAtTime(.001, s + d); o.connect(g).connect(ac.destination); o.start(s); o.stop(s + d); };
const buzz = (p) => { try { navigator.vibrate?.(p); } catch {} };

/* 先用 rod 以外的方式拿名單：進房間後大螢幕會送 names */
function connect() {
  ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
  ws.onopen = () => { retry = 0; ws.send(JSON.stringify({ t: 'join', role: 'cook', room, key, id, p: me, look: !ready })); };
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.t === 'ok') off(''); if (m.t === 'gone') { stop = true; off('這個 QR Code 已經失效，請重新掃大螢幕上的。'); } if (m.t === 'full') { stop = true; off('已經有 8 支手機了，請等一位離開再掃。'); }
    if (m.t === 'names' && !ready) names(m.list); if (m.t === 'v') { V = m.v; if (ready) paint(); }
  };
  ws.onclose = (e) => { if (stop) return; if (e.code === 4002) { stop = true; off('這個位置已經在另一個分頁打開了。'); return; } if (swap) { swap = false; return connect(); } off('連線中斷，正在重新連線…'); setTimeout(connect, Math.min(5000, 500 * 2 ** retry++)); };
}
function names(list) { const h = JSON.stringify(list), b = $('nm'); if (b._h === h) return; b._h = h; b.replaceChildren(...list.map((p, i) => { const x = document.createElement('button'); x.type = 'button'; x.className = 'b kai'; x.textContent = p.n; x.onclick = () => enter(i); return x; }), (() => { const x = document.createElement('button'); x.type = 'button'; x.className = 'b kai'; x.textContent = '其他人'; x.onclick = () => enter(null); return x; })()); }
async function enter(i) {
  me = i; try { sessionStorage.setItem('mk-me', JSON.stringify(me)); } catch {}
  try { ac = new (window.AudioContext || window.webkitAudioContext)(); ac.resume(); } catch {}
  try { for (const E of [window.DeviceMotionEvent, window.DeviceOrientationEvent]) if (E?.requestPermission) await E.requestPermission(); } catch {}
  ready = true; $('in').hidden = true; $('gm').hidden = false; motion(); swap = true; ws.close(); // 帶著名字重新加入
  paint(); try { await navigator.wakeLock?.request('screen'); } catch {}
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && ready) navigator.wakeLock?.request('screen').catch(() => {}); });

/* ---------- 畫面：固定的元素，只改內容，按到一半不會被換掉 ---------- */
const put = (e, p, v) => { if (e['_' + p] !== v) { e['_' + p] = v; if (p === 'text') e.textContent = v; else if (p === 'src') e.src = v; else if (p === 'hid') e.hidden = v; else if (p === 'cls') e.className = v; else e.style[p] = v; } };
let tiles = {}, tsig = '';
function paint() {
  const v = V || { s: 'wait', x: '連線中…' }, play = v.s === 'play', cur = play ? v.st : null;
  if (cur !== st) { st = cur; hold = false; $('act').classList.remove('dn'); if (st) beep(520); }
  const face = st === 'event' ? v.ek : st;
  put($('gm'), 'background', face ? BG[face] : '#fff1cf'); put($('gm'), 'cls', play && v.hot ? 'hot' : '');
  put($('ti'), 'text', play ? (st ? v.ti : '去哪一攤？') : v.name || '森林夜市'); put($('de'), 'text', play ? (st ? v.d : '點下面的攤位，跑過去幫忙') : v.x);
  put($('im'), 'src', face ? pic(face) : 'img/runner.webp'); put($('la'), 'hid', !st); put($('la'), 'text', v.l || '');
  put($('ba'), 'visibility', st ? 'visible' : 'hidden'); put($('ba').firstElementChild, 'width', Math.round((v.p || 0) * 100) + '%'); put($('ba').firstElementChild, 'background', v.hot ? '#ff8a7a' : '#6fcf83'); put($('ba').lastElementChild, 'text', v.t || '');
  put($('ms'), 'hid', !(play && v.msg)); put($('ms'), 'text', v.msg || '');
  if (play && v.r && !paint.r) { beep(990, .12); beep(990, .12, .16); buzz([80, 60, 80]); } paint.r = play && v.r;
  if (play && v.ek && v.ek !== paint.e) { beep(700, .2); beep(500, .2, .2); buzz([200, 80, 200]); } paint.e = play ? v.ek : null;
  const sig = play ? v.tiles.map((t) => t[0]).join() + (v.ek || '') : ''; if (sig !== tsig) {
    tsig = sig; tiles = {}; $('ts').replaceChildren(...(play ? [...(v.ek ? [['event']] : []), ...v.tiles].map(([k]) => { const b = document.createElement('button'); b.type = 'button'; if (k === 'event') { b.id = 'ev'; } else { b.setAttribute('aria-label', k); b.innerHTML = `<img src="${pic(k)}" alt=""><span></span>`; } b.onpointerdown = (e) => { e.preventDefault(); send({ a: 'go', v: k }); }; tiles[k] = b; return b; }) : []));
  }
  if (play) { for (const [k, who, al] of v.tiles) { const b = tiles[k]; put(b, 'cls', 't' + (k === st ? ' me' : who ? ' oc' : al === 2 ? ' bad' : '')); put(b.lastElementChild, 'text', k === st ? '' : who); } if (tiles.event) { put(tiles.event, 'text', st === 'event' ? '大家撐住！' : v.en + '！快點這裡幫忙'); put(tiles.event, 'cls', 't' + (st === 'event' ? ' me' : '')); } }
}

/* ---------- 手指：每個動作都有按的替代方式 ---------- */
const A = $('act'); let last = null, rub = 0;
A.addEventListener('contextmenu', (e) => e.preventDefault());
A.addEventListener('pointerdown', (e) => { if (!st) return; try { A.setPointerCapture(e.pointerId); } catch {} A.classList.add('dn'); last = [e.clientX, e.clientY]; if (V.hold) { hold = true; send({ a: 'hold', v: 1 }); } else send({ a: 'main' }); });
A.addEventListener('pointermove', (e) => { if (!last || !st) return; const d = Math.hypot(e.clientX - last[0], e.clientY - last[1]); last = [e.clientX, e.clientY]; if (st === 'wash') rub += d / 420; if (st === 'sausage') turn += d / 160; });
const up = () => { last = null; A.classList.remove('dn'); if (hold) { hold = false; send({ a: 'hold', v: 0 }); } }; A.addEventListener('pointerup', up); A.addEventListener('pointercancel', up); A.addEventListener('lostpointercapture', up);

/* ---------- 動作 ---------- */
let shake = 0, turn = 0, peak = 0, flat = null, prev = null, lowpass = null;
function motion() {
  addEventListener('devicemotion', (e) => {
    const g = e.accelerationIncludingGravity, dt = Math.min(.1, (e.interval > 1 ? e.interval / 1000 : e.interval) || .016); let a = e.acceleration;
    if (g && g.x != null) { lowpass = lowpass ? lowpass.map((v, i) => v * .85 + [g.x, g.y, g.z][i] * .15) : [g.x, g.y, g.z]; const m = Math.hypot(...lowpass); if (m > 3) flat = Math.acos(Math.min(1, Math.abs(lowpass[2]) / m)) * 57.3; if (!a || a.x == null) a = { x: g.x - lowpass[0], y: g.y - lowpass[1], z: g.z - lowpass[2] }; }
    if (!a || a.x == null) return; const m = Math.hypot(a.x, a.y, a.z), n = Date.now();
    if (m > 5) shake += Math.min(20, m - 4) * dt * .16;
    if (m > 13 && n > peak) { peak = n + (st === 'chop' ? 230 : 650); if (st === 'chop') send({ a: 'hit' }); else if (st === 'omelette' || st === 'fry') send({ a: 'flick' }); }
    const r = e.rotationRate; if (r && r.alpha != null) turn += Math.max(0, Math.hypot(r.alpha, r.beta, r.gamma) - 25) * dt / 70;
  });
}
setInterval(() => { // 連續動作每秒最多送 9 次
  if (st === 'shake' || (st === 'event' && V?.ek === 'monkey')) { if (shake > .02) send({ a: 'shake', v: shake }); } if (st === 'sausage' && turn > .05) send({ a: 'turn', v: turn }); if (st === 'wash' && rub > .02) send({ a: 'rub', v: rub });
  if (flat !== null && (st === 'serve' || (st === 'event' && V?.ek === 'rain'))) { const f = Math.round(flat / 4) * 4; if (f !== prev) { prev = f; send({ a: 'flat', v: f }); } } else prev = null; shake = turn = rub = 0;
}, 110);
if (room && key) connect(); else off('請從大螢幕上的 QR Code 進來。');
