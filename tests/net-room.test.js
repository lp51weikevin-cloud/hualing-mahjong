/* The in-page host's network layer without rendering: 30% loss, late messages, joins, reloads, brawl. */
'use strict';
const vm = require('vm'), fs = require('fs'), path = require('path');
const D = path.join(__dirname, '..', 'artifact', 'dist', 'js');
const LOSS = 0.3;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0; const ok = (c, m) => { if (!c) failed++; console.log(c ? 'ok' : 'FAIL', m); };
const hub = new Map(); let n = 0, emits = 0, stamps = [], big = 0;
const list = (name) => [...(hub.get(name) || new Map())].map(([peer, x]) => ({ peer, presence: x.presence }));
const sync = (name) => (hub.get(name) || new Map()).forEach((x, peer) => setTimeout(() => x.peers(list(name).map((p) => ({ ...p, sameTab: p.peer === peer }))), 5));
function device(storage) {
  const peer = 'p' + (++n), names = new Set();
  const ns = { async join(name) {
    if (!hub.has(name)) hub.set(name, new Map());
    const on = {}, watch = []; let last = [], pres = {}, dead = false;
    hub.get(name).set(peer, { presence: {}, on, peers(now) { if (dead) return; const o = new Map(last.map((p) => [p.peer, p])); const ch = { peers: now, joined: now.filter((p) => !o.has(p.peer)), left: last.filter((p) => !now.some((q) => q.peer === p.peer)), updated: now.filter((p) => o.has(p.peer) && JSON.stringify(o.get(p.peer).presence) !== JSON.stringify(p.presence)) }; last = now; watch.forEach((f) => f(ch)); } });
    names.add(name); sync(name);
    return { connected: () => true, on(t, f) { (on[t] = on[t] || []).push(f); return () => { on[t] = []; }; }, onPeers(f) { watch.push(f); f({ peers: last, joined: last, left: [], updated: [] }); return () => { watch.length = 0; }; },
      async presence(p) { pres = { ...pres, ...JSON.parse(JSON.stringify(p)) }; if (JSON.stringify(pres).length > 4096) big++; if (hub.get(name).has(peer)) { hub.get(name).get(peer).presence = pres; sync(name); } },
      async emit(topic, data) { emits++; stamps.push(Date.now()); const s = JSON.stringify(data); if (s.length > 4096) big++; hub.get(name).forEach((x) => { if (Math.random() > LOSS) setTimeout(() => (x.on[topic] || []).forEach((f) => f({ topic, peer, data: JSON.parse(s) })), Math.random() * 120); }); },
      async leave() { dead = true; hub.get(name).delete(peer); sync(name); } };
  } };
  const timers = [];
  const w = { console, crypto: globalThis.crypto, TextEncoder, TextDecoder, Response, Blob, CompressionStream, DecompressionStream, btoa, atob, Uint8Array, Uint32Array, performance,
    setTimeout: (f, m) => { const t = setTimeout(f, m); timers.push(t); return t; }, setInterval: (f, m) => { const t = setInterval(f, m); timers.push(t); return t; }, clearTimeout, clearInterval,
    localStorage: { getItem: (k) => (k in storage ? storage[k] : null), setItem: (k, v) => { storage[k] = v; }, removeItem: (k) => { delete storage[k]; } },
    document: { getElementById: () => null }, claude: { use: async () => ns } };
  w.window = w; w.globalThis = w; vm.createContext(w);
  for (const f of ['engine', 'server', 'net-room']) vm.runInContext(fs.readFileSync(path.join(D, f + '.js'), 'utf8'), w);
  const d = { net: w.GameNet, storage, got: [], brawls: 0, kill() { timers.forEach((t) => { clearTimeout(t); clearInterval(t); }); names.forEach((x) => { hub.get(x).delete(peer); sync(x); }); } };
  d.net.on('*', (m) => { if (m.t === 'state') d.s = m; else if (m.t === 'seated' || m.t === 'tvSeated') d.me = m; else if (m.t === 'lobby') d.lobby = m; else if (m.t === 'brawl') { d.brawls++; d.brawl = m.brawl; } d.got.push(m.t + (m.error ? ':' + m.error : '')); });
  return d;
}
const until = async (f, ms) => { const t = Date.now(); while (Date.now() - t < (ms || 12000)) { if (f()) return Date.now() - t; await wait(50); } return null; };
const act = (d) => { const v = d.s; if (!v || v.mode !== 'table') return; if (v.claim) d.net.send({ t: 'claim', action: { type: 'pass' } }); else if (v.phase === 'discard' && v.turn === v.you) d.net.send({ t: 'discard', tile: v.players[v.you].hand[0] }); };
(async () => {
  let host = device({}); host.net.send({ t: 'create', nickname: 'A', pin: '9' });
  await until(() => host.me); const code = host.me.code;
  await wait(200);
  let g = [device({}), device({}), device({})], tv = device({});
  g.forEach((d, i) => d.net.send({ t: 'join', code, pin: '9', nickname: '<b>G' + i }));
  tv.net.send({ t: 'watch', code, pin: '9', nickname: 'TV' });
  ok(await until(() => g.every((d) => d.me) && tv.me && host.lobby.seats.every((s) => s.occupied)) !== null, 'three guests and a TV join');
  host.net.send({ t: 'start' });
  const all = () => [host, ...g, tv];
  ok(await until(() => all().every((d) => d.s)) !== null, 'everyone receives the first hand');
  ok(new Set([host, ...g].map((d) => d.s.you)).size === 4, 'four different seats');
  let worst = 0, stuck = 0;
  for (let i = 0; i < 40; i++) {
    if (host.s.phase === 'over') host.net.send({ t: 'nextHand' });
    [host, ...g].forEach(act); await wait(30);
    const t = await until(() => all().every((d) => d.s.seq === host.s.seq), 9000);
    if (t === null) stuck++; else worst = Math.max(worst, t);
  }
  ok(!stuck, 'all five screens converge after every move at 30% loss (slowest ' + worst + ' ms)');
  ok(g.every((d) => d.s.players.every((p, i) => (p.hand === null) === (i !== d.s.you))) && tv.s.players.every((p) => p.hand === null), 'hands stay private');
  const seat = g[0].me.seat, tok = g[0].me.token; g[0].kill(); await wait(500);
  g[0] = device({}); g[0].net.send({ t: 'reconnect', code, token: tok });
  ok(await until(() => g[0].s && g[0].s.you === seat) !== null, 'guest reload reclaims the seat');
  await wait(600); const hs = host.storage, ht = host.me.token; host.kill(); await wait(300);
  host = device(hs); host.net.send({ t: 'reconnect', code, token: ht });
  ok(await until(() => host.s && host.s.players.every((p) => p.connected), 15000) !== null, 'host reload: everyone comes back');
  if (host.s.phase === 'over') { host.net.send({ t: 'nextHand' }); await wait(500); }
  g[1].net.send({ t: 'flip' });
  ok(await until(() => all().every((d) => d.s.mode === 'brawl' && d.brawl && d.brawl.stage === 'fight')) !== null, 'brawl reaches everyone');
  const f0 = host.brawl.fighters.find((f) => f.seat === g[1].me.seat), z0 = f0.z; stamps = [];
  g[1].net.send({ t: 'brawlInput', dx: 0, dy: 1 }); await wait(1000);
  ok(Math.abs(host.brawl.fighters.find((f) => f.seat === g[1].me.seat).z - z0) > 0.4, 'guest joystick works');
  await wait(1000); ok(stamps.length / 2 < 38, 'traffic within budget: ' + stamps.length / 2 + '/s');
  host.net.send({ t: 'sitBack' });
  ok(await until(() => all().every((d) => d.s.mode === 'table' && d.s.settlement)) !== null, 'settlement reaches everyone');
  ok(big === 0, 'no message over 4 KiB');
  console.log(failed ? 'net-room FAILED' : 'net-room passed'); process.exit(failed ? 1 : 0);
})();
