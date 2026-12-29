'use strict';
const assert = require('assert'); const { Hub } = require('../server/room.js');
const fake = () => ({ send() {}, raw() {} });
const setup = (n, g) => { const hub = new Hub(), r = hub.create(), cs = []; for (let i = 0; i < n; i++) { const c = fake(); r.join(c, { name: 'p' + i }); cs.push(c); } r.host({ a: 'split' }); r.host({ a: 'game', g }); r.host({ a: 'go' }); while (r.phase !== 'play') hub.tick(0.05); return { hub, r, cs }; };
{ // 少數派計分
  const { r } = setup(50, 'few'), G = r.game; for (const t of r.liveTeams()) for (const p of r.members(t)) G.votes.set(p.id, t < 3 ? 0 : 1); G.reveal();
  assert.strictEqual(G.res.win, 0); assert.strictEqual(G.res.gain[0], 4); assert.strictEqual(G.res.gain[5], 1);
  G.nextQ(); for (const t of r.liveTeams()) for (const p of r.members(t)) G.votes.set(p.id, 0); G.reveal(); assert.strictEqual(G.res.win, null); assert.strictEqual(G.res.gain[0], 1);
}
{ // 舞龍判定：0.3 秒放手安全、0.6 秒被抓、網路慢但有放手不冤枉、變紅才按被抓
  const { hub, r } = setup(50, 'dragon'), G = r.game; const T = (t) => r.members(t); const all = (t, a, x) => T(t).forEach((p) => G.input(p, { a, ...x }));
  for (const p of r.players.values()) p.auto = false; for (const t of [0, 1, 2, 3, 4]) all(t, 'down', { k: 0 });
  while (G.st !== 'look') hub.tick(0.05); const pos = G.d[0].pos; assert(pos > 5);
  for (let i = 0; i < 16; i++) hub.tick(0.05); // 0.8 秒後訊息才到
  all(0, 'up', { dt: 300, k: G.lookNo }); all(1, 'up', { dt: 950, k: G.lookNo }); T(2).slice(1).forEach((p) => G.input(p, { a: 'up', dt: 200, k: G.lookNo })); all(3, 'up', { dt: 100, k: G.lookNo }); G.input(T(3)[0], { a: 'down', k: G.lookNo });
  for (let i = 0; i < 20; i++) hub.tick(0.05); // 第 3 隊放開後又碰到一次，從寬不算
  assert.strictEqual(G.d[0].caught, 0); assert.strictEqual(G.d[1].caught, 1); assert.strictEqual(G.d[2].caught, 1, '有一人沒放'); assert.strictEqual(G.d[3].caught, 0); assert.strictEqual(G.d[4].caught, 1);
}
const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;
{ // 平衡：電腦隊伍
  const fin = [], ct = [], win = [], tl = [], blk = [];
  for (let i = 0; i < 40; i++) { const { hub, r } = setup(0, 'dragon'), G = r.game; while (r.phase === 'play') hub.tick(0.05); for (const x of Object.values(G.d)) { fin.push(x.fin ? x.at : 99); ct.push(x.caught); } }
  for (const n of [0, 50]) for (let i = 0; i < 20; i++) { const { hub, r } = setup(n, 'nian'), G = r.game; for (const p of r.players.values()) { p.conn = null; p.off = 99; p.auto = true; } while (r.phase === 'play') hub.tick(0.05); win.push(G.win ? 1 : 0); tl.push(G.left); }
  console.log('舞龍 平均抵達', avg(fin).toFixed(1), '最快', Math.min(...fin).toFixed(1), '被抓', avg(ct).toFixed(2), '| 年獸 勝率', avg(win), '剩餘秒數', avg(tl).toFixed(1));
  assert(avg(win) > 0.6); assert(avg(fin) > 45);
}
{ // 年獸：工作輪替、舉盾、救援
  const { hub, r, cs } = setup(5, 'nian'), G = r.game; const t = cs[0].player.team, roles = () => r.members(t).map((p) => G.roleOf(p)).sort().join(); assert.strictEqual(roles(), 'aim,fire,load,load,shield');
  const me = cs[0].player, seen = new Set(); { const ph = G.phone(me); assert.strictEqual(ph.next, G.roleOf(me, 1)); assert.notStrictEqual(ph.next, ph.role); assert.strictEqual(ph.rl.length, 5); for (const p of r.members(t)) assert.notStrictEqual(G.roleOf(p, 0), G.roleOf(p, 1)); } while (r.phase === 'play') { seen.add(G.roleOf(me)); assert.strictEqual(roles(), 'aim,fire,load,load,shield'); if (G.s[t].stun > 0) G.input(me, { a: 'resc' }); hub.tick(0.05); } assert.strictEqual(seen.size, 2, '整場只換一次');
}
console.log('games ok');
{ // 連著線卻沒在玩：電腦代班；一碰手機就換回本人
  const { hub, r, cs } = setup(5, 'nian'); for (let i = 0; i < 20 * 16; i++) hub.tick(0.05); const p = cs[0].player; assert(p.auto); r.input(p, { a: 'load' }); assert(!p.auto); hub.tick(0.05); assert(!p.auto);
}
console.log('afk ok');
