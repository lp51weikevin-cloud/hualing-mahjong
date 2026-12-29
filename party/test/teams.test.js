'use strict';
// 名字長度、分隊人數、選隊上限、六人工作、題數
const assert = require('assert'); const { Hub } = require('../server/room.js');
const conn = () => ({ out: [], player: null, room: null, send(o) { this.out.push(JSON.parse(JSON.stringify(o))); }, raw(s) { this.out.push(JSON.parse(s)); } });
const last = (c, t) => [...c.out].reverse().find((m) => m.t === t);
const hub = new Hub(), run = (s) => { for (let t = 0; t < s; t += 0.05) hub.tick(0.05); };
const mk = (n) => { const r = hub.create(), ps = []; r.screens.add(conn()); for (let i = 0; i < n; i++) { const c = conn(); r.join(c, { name: 'P' + i, animal: 'pig' }); ps.push(c); } return [r, ps]; };
const sizes = (r) => r.liveTeams().map((t) => r.members(t).length), diff = (r) => Math.max(...sizes(r)) - Math.min(...sizes(r));
{ // 名字：中文 10、英文 20
  const r = hub.create(), nm = (s) => { const c = conn(); r.join(c, { name: s }); return c.player.name; };
  assert.strictEqual(nm('一二三四五六七八九十多出來'), '一二三四五六七八九十'); assert.strictEqual(nm('Alexander-Montgomery-Smith'), 'Alexander-Montgomery'); assert.strictEqual(nm('王小明 Kevin'), '王小明 Kevin');
  const d = nm('一二三四五六七八九十'); assert.strictEqual(d, '一二三四五六七八九2');
}
for (const [n, teams] of [[15, 3], [16, 3], [31, 6], [43, 8], [52, 10], [60, 10]]) { // 15 人以上不補電腦
  const [r] = mk(n); r.host({ a: 'split' }); assert.strictEqual(r.liveTeams().length, teams, n + ' 人'); assert.strictEqual([...r.players.values()].filter((p) => p.bot).length, 0, n + ' 人不補電腦'); assert(diff(r) <= 1);
  const c = conn(); r.join(c, { name: '晚到' }); assert(diff(r) <= 1, '晚到的人進人少的隊'); r.host({ a: 'mix' }); assert(diff(r) <= 1);
}
{ // 選隊上限：滿了就不能再選；分隊時最多差 1 人，被移動的人收到通知
  const [r, ps] = mk(60); r.host({ a: 'cfg', mode: 'pick' }); assert.strictEqual(r.pickCap(), 6);
  for (const c of ps) r.input(c.player, { a: 'want', v: 0 });
  assert.strictEqual(r.wants(0), 6); assert.strictEqual(last(ps[9], 'toast').msg, '這隊剛滿了，選別隊'); assert.strictEqual(ps[9].player.want, null);
  r.input(ps[0].player, { a: 'want', v: 1 }); assert.strictEqual(r.wants(0), 5); r.input(ps[9].player, { a: 'want', v: 0 }); assert.strictEqual(r.wants(0), 6);
  r.input(ps[9].player, { a: 'want', v: 10 }); assert.strictEqual(ps[9].player.want, 0, '沒有開的隊不能選');
  r.host({ a: 'split' }); assert(sizes(r).every((x) => x === 6)); assert.strictEqual(ps[9].player.team, 0);
}
{ const [r, ps] = mk(30); r.host({ a: 'cfg', mode: 'pick', count: 6 }); // 30 人 6 隊：前兩隊各擠 6 人、其他沒人選
  ps.forEach((c, i) => { if (i < 12) r.input(c.player, { a: 'want', v: i < 6 ? 0 : 1 }); }); r.host({ a: 'split' }); assert(diff(r) <= 1); run(0.2);
  const mv = ps.filter((c) => c.player.moved); assert.strictEqual(mv.length, 2); assert(ps[5].player.moved && ps[11].player.moved, '移的是最晚選的人'); assert.strictEqual(last(ps[5], 's').me.moved, 1); }
{ // 位子永遠夠坐
  const [r, ps] = mk(24); r.host({ a: 'cfg', mode: 'pick', count: 3 }); assert.strictEqual(r.pickCap(), 8); for (const c of ps) for (let t = 0; t < 3 && c.player.want === null; t++) r.input(c.player, { a: 'want', v: t }); assert(ps.every((c) => c.player.want !== null)); r.host({ a: 'cfg', count: 4 }); r.host({ a: 'split' }); assert(diff(r) <= 1); }
{ // 六人打年獸：2 裝填 1 瞄準 1 點火 2 盾牌；換工作時每個人都換；任一盾牌手都擋得住
  const [r, ps] = mk(60); r.host({ a: 'split' }); r.host({ a: 'game', g: 'nian' }); r.host({ a: 'go' }); run(8); const g = r.game;
  for (const t of r.liveTeams()) { const m = r.members(t), a = m.map((p) => g.roleOf(p, 0)), b = m.map((p) => g.roleOf(p, 1)); assert.deepStrictEqual(a.slice().sort(), ['aim', 'fire', 'load', 'load', 'shield', 'shield']); assert.deepStrictEqual(b.slice().sort(), a.slice().sort()); assert(a.every((x, i) => x !== b[i]), '每個人都換工作'); }
  const t = 0, sh = r.members(t).filter((p) => g.roleOf(p) === 'shield'), s = g.s[t]; r.input(sh[0], { a: 'shield', on: true }); r.input(sh[1], { a: 'shield', on: true }); r.input(sh[0], { a: 'shield', on: false }); assert(s.hold, '還有一個人舉著'); r.input(sh[1], { a: 'shield', on: false }); assert(!s.hold); assert(ps.length); }
{ // 題數 6／8／10，同一場派對不重複，開始後不能改
  const [r] = mk(20); r.host({ a: 'qn', v: 10 }); assert.strictEqual(r.qn, 10); r.host({ a: 'qn', v: 7 }); assert.strictEqual(r.qn, 10); r.host({ a: 'split' }); const all = [];
  for (let i = 0; i < 8; i++) { r.host({ a: 'game', g: 'few' }); r.host({ a: 'go' }); run(8); assert.strictEqual(r.game.total, 10); r.host({ a: 'qn', v: 6 }); assert.strictEqual(r.qn, 10); all.push(...r.game.qs.map((q) => q[0])); while (r.phase === 'play') { r.host({ a: 'skip' }); run(0.1); } }
  assert.strictEqual(all.length, 80); assert.strictEqual(new Set(all).size, 80, '80 題都不重複'); r.host({ a: 'game', g: 'few' }); r.host({ a: 'go' }); run(8); assert.strictEqual(r.game.total, 10); }
{ // 每次回頭前都有預告
  const [r, ps] = mk(15); r.host({ a: 'split' }); r.host({ a: 'game', g: 'dragon' }); r.host({ a: 'go' }); run(8); let was = 'go', w = 0, looks = 0; while (r.phase === 'play' && r.game.left > 1) { const x = r.game; if (x.st === 'look' && was === 'go') { looks++; assert(w >= 1, '預告至少 1 秒：' + w); w = 0; } if (x.st === 'go' && x.warn) w += 0.05; was = x.st; run(0.05); } assert(looks > 5); assert(ps.length); }
console.log('teams ok'); process.exit(0);
