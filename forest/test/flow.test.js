const assert = require('assert'), WebSocket = require('ws'); process.env.PORT = '3199'; require('../server');
const Q = require('../public/questions.js');
const open = (m) => new Promise((ok) => { const w = new WebSocket('ws://localhost:3199/ws'); w.q = []; w.on('message', (d) => w.q.push(JSON.parse(d))); w.on('open', () => { w.send(JSON.stringify(m)); setTimeout(() => ok(w), 120); }); });
const nap = () => new Promise((r) => setTimeout(r, 120));
(async () => {
  assert.equal(new Set(Q.all.map((q) => q.id)).size, Q.all.length);
  for (const q of Q.all) { assert(q.z && q.e, q.id); if (!['kg', 'life'].includes(q.lv)) assert(q.x, q.z); if (q.lv === 'j1') assert(q.n && q.ne, q.z); if (q.t) assert(q.r, q.z); }
  const s = await open({ t: 'screen' }), r = s.q[0]; assert.equal(r.t, 'room');
  const h = await open({ t: 'join', role: 'host', room: r.room, key: r.host }), f = await open({ t: 'join', role: 'rod', room: r.room, key: r.rod });
  assert.equal(h.q[0].t, 'ok'); assert.equal(f.q[0].t, 'ok');
  h.send('{"t":"act","a":"home"}'); f.send('{"t":"tilt","x":0.5,"y":0}'); f.send('{"t":"act","a":"home"}'); await nap();
  assert.equal(s.q.filter((m) => m.t === 'act').length, 1); assert(s.q.some((m) => m.t === 'tilt'));
  s.send('{"to":"host","m":{"t":"view","v":{}}}'); await nap(); assert(h.q.some((m) => m.t === 'view')); assert(!f.q.some((m) => m.t === 'view'));
  const bad = await open({ t: 'join', role: 'host', room: r.room, key: r.rod }); assert.equal(bad.q[0].t, 'gone');
  const f2 = await open({ t: 'join', role: 'rod', room: r.room, key: r.rod }); assert(f.q.some((m) => m.t === 'replaced')); assert.equal(f2.q[0].t, 'ok');
  const c = await open({ t: 'join', role: 'cook', room: r.room, key: r.cook, id: 'aaaaaaaa11', p: 2 }); assert.equal(c.q[0].t, 'ok'); assert(s.q.some((m) => m.t === 'cook' && m.p === 2 && m.on));
  c.send('{"t":"c","m":{"a":"main"}}'); s.send('{"to":"cook","id":"aaaaaaaa11","m":{"t":"v"}}'); await nap(); assert(s.q.some((m) => m.t === 'c' && m.id === 'aaaaaaaa11')); assert(c.q.some((m) => m.t === 'v'));
  c.close(); await nap(); assert(s.q.some((m) => m.t === 'cook' && !m.on));
  for (let i = 0; i < 8; i++) await open({ t: 'join', role: 'cook', room: r.room, key: r.cook, id: 'bbbbbbbb0' + i }); const c9 = await open({ t: 'join', role: 'cook', room: r.room, key: r.cook, id: 'cccccccc00' }); assert.equal(c9.q[0].t, 'full');
  console.log('ok'); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
