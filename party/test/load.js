'use strict';
/* 壓力測試：node test/load.js <ws 網址> <手機數> [延遲毫秒]  — 每支模擬手機都會照規則真的在玩 */
const WebSocket = require('ws'); const URL = process.argv[2] || 'ws://localhost:3100/ws', N = +process.argv[3] || 60, LAG = +process.argv[4] || 0;
const st = { rx: 0, bytes: 0, rtt: [], gap: [], close: 0, look: [] }, ph = []; let S = null, code; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const pct = (a, p) => { const b = a.slice().sort((x, y) => x - y); return b.length ? Math.round(b[Math.min(b.length - 1, Math.floor(b.length * p))]) : 0; };
function phone(i) {
  const ws = new WebSocket(URL), o = { ws, g: null, team: null, hold: false, k: 0 }; const jit = () => LAG * (0.5 + Math.random()); const tx = (m) => setTimeout(() => ws.readyState === 1 && ws.send(JSON.stringify(m)), jit()), I = (a, x) => tx({ t: 'i', a, ...x }); o.tx = tx;
  ws.on('open', () => { ws.send(JSON.stringify({ t: 'join', code, name: '手機' + i, animal: 'pig' })); o.pi = setInterval(() => { o.p0 = performance.now(); if (ws.readyState === 1) ws.send('{"t":"ping"}'); }, 1000); });
  ws.on('close', (c) => { if (!o.kill) { st.close++; console.log('  斷線', i, c, S && S.ph, S && S.game); } clearInterval(o.pi); }); ws.on('error', () => {});
  ws.on('message', (d) => setTimeout(() => { st.rx++; st.bytes += d.length; const m = JSON.parse(d); if (m.t === 'pong') { st.rtt.push(performance.now() - o.p0); return; } if (m.t === 'ok') { o.token = m.token; return; } if (m.t !== 's') return; const g = m.g; o.s = m; if (!g) return;
    if (m.game === 'few' && g.st === 'vote' && g.my === null && Math.random() < 0.3) I('vote', { v: Math.random() < 0.5 ? 0 : 1 });
    if (m.game === 'dragon') { if (g.st === 'go' && !o.hold && !g.fin) { o.hold = true; o.k = g.k; setTimeout(() => I('down', { k: g.k }), 100 + Math.random() * 300); } if (g.st === 'look' && o.hold) { o.hold = false; const re = 150 + Math.random() * 200; setTimeout(() => I('up', { k: g.k, dt: re }), re); } }
    if (m.game === 'nian') { const n = performance.now(); if (g.stun) { if (n - (o.r || 0) > 180) { o.r = n; I('resc'); } } else if (g.role === 'load' && g.ammo < 10 && n - (o.l || 0) > 600) { o.l = n; I('load'); } else if (g.role === 'aim' && n - (o.a || 0) > 100) { o.a = n; I('aim', { x: g.ph > 1 ? g.wx : g.bx }); } else if (g.role === 'fire' && g.ammo >= 10 && n - (o.f || 0) > 400) { o.f = n; I('fire'); } else if (g.role === 'shield') { const w = g.atk > 0 && g.atk < 1.4; if (w !== !!o.sh) { o.sh = w; I('shield', { on: w }); } } } }, jit()));
  return o;
}
(async () => {
  const scr = new WebSocket(URL); let lastG = 0; const H = (a, x) => scr.send(JSON.stringify({ t: 'h', a, ...x }));
  scr.on('message', (d) => { const m = JSON.parse(d); if (m.t === 'full') { S = m; code = m.code; } if (m.t === 'g') { const n = performance.now(); if (lastG) st.gap.push(n - lastG); lastG = n; S.g = m.g; } else lastG = 0; });
  scr.on('open', () => scr.send('{"t":"host"}')); setInterval(() => scr.readyState === 1 && scr.send('{"t":"ping"}'), 8000); while (!S) await wait(50); const t0 = performance.now(); for (let i = 0; i < N; i++) ph.push(phone(i)); while (S.players.length < N) { await wait(50); if (performance.now() - t0 > 60000) throw new Error('加入逾時 ' + S.players.length); }
  console.log(`${N} 支手機全部加入：${Math.round(performance.now() - t0)} ms，房號 ${code}`); H('split'); await wait(500);
  for (const g of ['few', 'dragon', 'nian']) {
    H('game', { g }); await wait(600); H('go'); st.rx = st.bytes = 0; st.rtt = []; st.gap = []; const s0 = performance.now(); while (S.ph !== 'play') await wait(50);
    if (g === 'dragon') { await wait(15000); const v = ph.slice(0, 5); for (const p of v) { p.kill = true; p.ws.terminate(); } await wait(2500); for (const [i, p] of v.entries()) { const q = phone(1000 + i); q.ws.removeAllListeners('open'); q.ws.on('open', () => q.ws.send(JSON.stringify({ t: 'join', code, token: p.token }))); ph[i] = q; } }
    while (S.ph === 'play') await wait(100); const s = (performance.now() - s0) / 1000, R = S.result;
    console.log(`${g}：${s.toFixed(0)} 秒，來回延遲 中位 ${pct(st.rtt, 0.5)} ms／95% ${pct(st.rtt, 0.95)} ms／最久 ${pct(st.rtt, 1)} ms，大螢幕更新間隔 中位 ${pct(st.gap, 0.5)}／99% ${pct(st.gap, 0.99)} ms，總流量 ${(st.bytes * 8 / s / 1e6).toFixed(2)} Mbps${g === 'nian' ? '，' + (R.win ? '打贏' : '沒打贏') : ''}，前三名 ${R.rows.slice(0, 3).map((x) => x.label).join('、')}`);
  }
  H('final'); await wait(500); const on = S.players.filter((p) => !p.bot).length; console.log(`結束時真人 ${on} 人，非預期斷線 ${st.close}`); process.exit(on === N && st.close === 0 ? 0 : 1);
})().catch((e) => { console.log('FAIL', e.message); process.exit(1); });
