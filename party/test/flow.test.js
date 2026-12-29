'use strict';
const assert = require('assert'); const { Hub } = require('../server/room.js');
const conn = () => { const c = { out: [], player: null, room: null, send(o) { this.out.push(JSON.parse(JSON.stringify(o))); }, raw(s) { this.out.push(JSON.parse(s)); } }; return c; };
const last = (c, t) => [...c.out].reverse().find((m) => m.t === t);
const hub = new Hub(); const run = (s, dt = 0.05) => { for (let t = 0; t < s; t += dt) hub.tick(dt); };
for (const humans of [0, 1, 7, 23, 50, 60]) {
  const r = hub.create(), sc = conn(); r.screens.add(sc); const ps = [];
  for (let i = 0; i < humans; i++) { const c = conn(); assert.deepStrictEqual(r.join(c, { name: i % 3 ? '同名' : '玩家' + i, animal: 'pig' }), {}); ps.push(c); }
  assert.strictEqual(new Set(ps.map((c) => c.player.name)).size, humans, '名字不重複');
  r.host({ a: 'split' }); run(0.2); const ts = r.liveTeams();
  assert.strictEqual(ts.length, Math.max(3, Math.min(10, Math.floor(humans / 5))));
  const sz = ts.map((t) => r.members(t).length); assert(Math.min(...sz) >= 5 && Math.max(...sz) <= 6, String(sz));
  const hz = ts.map((t) => r.members(t).filter((p) => !p.bot).length); assert(Math.max(...hz) - Math.min(...hz) <= 1, '真人平均分配');
  for (const g of ['few', 'dragon', 'nian']) {
    r.host({ a: 'game', g }); run(0.2); assert.strictEqual(r.phase, 'intro'); 
    if (humans === 7 || humans === 0) { // 說明自動播完 → 試玩 → 等主持人 → 宣告 → 倒數 → 正式
      assert.strictEqual(r.step, 0); r.host({ a: 'step', d: 1 }); assert.strictEqual(r.step, 1); r.host({ a: 'step', d: -1 }); run(40); assert.strictEqual(r.phase, 'play'); assert(r.prac); if (ps[0]) assert.strictEqual(last(ps[0], 's').prac, 1);
      const seen = new Set(); while (r.phase === 'play') { if (g === 'nian' && ps[0]) seen.add(r.game.roleOf(ps[0].player)); run(0.5); } if (g === 'nian' && ps[0]) assert.strictEqual(seen.size, 2, '試玩練正式比賽會做的兩種工作'); assert.strictEqual(r.phase, 'ready'); assert(!r.played.includes(g)); run(30); assert.strictEqual(r.phase, 'ready', '等主持人');
      r.host({ a: 'try' }); run(4); assert(r.prac && r.phase === 'play'); r.host({ a: 'skip' }); for (let i = 0; i < 6 && r.phase === 'play'; i++) { run(1); if (r.phase === 'play') r.host({ a: 'skip' }); } assert.strictEqual(r.phase, 'ready');
    }
    r.host({ a: 'go' }); run(0.2); assert.strictEqual(r.phase, 'official'); run(7.4); assert.strictEqual(r.phase, 'play'); assert(!r.prac);
    if (g === 'dragon' && humans === 7) { // 中途斷線、重連、晚到
      const c = ps[0], tok = c.player.token, t = c.player.team; r.drop(c); run(6); assert(r.players.get(c.player.id).auto); const c2 = conn(); r.join(c2, { token: tok }); assert.strictEqual(c2.player.team, t); run(0.2); assert(!c2.player.auto); ps[0] = c2;
      const l = conn(); r.join(l, { name: '晚到' }); assert(l.player.team !== null); assert.strictEqual(r.members(l.player.team).length, 5); run(1); assert(last(l, 's').g); ps.push(l);
    }
    if (g === 'few') { r.host({ a: 'pause' }); run(1); const left = r.game.left; run(5); assert.strictEqual(r.game.left, left); r.host({ a: 'pause' }); }
    let k = 0; while (r.phase === 'play' && k++ < 400) run(1); assert.strictEqual(r.phase, 'result', g + ' 有結束');
    assert.strictEqual(r.result.rows.length, ts.length); JSON.stringify(r.screenFull());
  }
  if (ps[0]) assert(last(ps[0], 's').r.row.rank >= 1); const ros = JSON.stringify(r.roster); r.host({ a: 'rest' }); run(0.2); assert.strictEqual(r.phase, 'break'); { const late = conn(), n0 = r.humans().length; r.join(late, { name: '晚到' }); run(0.2); if (late.player) { assert(late.player.team !== null, '休息時晚到的人直接進隊'); assert.strictEqual(last(late, 's').ph, 'break'); r.remove(late.player); assert.strictEqual(r.humans().length, n0); } else assert(n0 >= 80); } r.host({ a: 'resume' }); assert.strictEqual(r.phase, 'teams'); assert.strictEqual(Object.keys(r.roster).length, Object.keys(JSON.parse(ros)).length, '隊伍留著'); assert.strictEqual(r.played.length, 3); r.host({ a: 'lobby' }); run(0.2); assert.strictEqual(r.phase, 'lobby'); assert.strictEqual(r.humans().length, ps.length);
}
{ // 主持人：暫停、繼續倒數、重新開始、停止、結算後重賽
  const r = hub.create(), c = conn(); r.join(c, { name: 'a' }); r.host({ a: 'split' }); const p = c.player;
  r.host({ a: 'game', g: 'dragon' }); run(2); r.host({ a: 'pause', on: true }); run(60); assert.strictEqual(r.step, 0, '說明也能暫停'); r.host({ a: 'pause', on: false }); run(7); assert.strictEqual(r.step, 1);
  r.host({ a: 'redo' }); assert.strictEqual(r.step, 0); r.host({ a: 'try' }); run(5); assert(r.prac && r.phase === 'play'); r.host({ a: 'redo' }); run(5); assert(r.prac && r.phase === 'play', '試玩重來還是試玩');
  r.host({ a: 'stop' }); assert.strictEqual(r.phase, 'teams'); assert.strictEqual(r.game, null); r.host({ a: 'game', g: 'dragon' }); r.host({ a: 'go' }); run(9); assert(!r.prac && r.phase === 'play');
  r.input(p, { a: 'down', k: 0 }); assert(r.game.hold.has(p.id)); r.host({ a: 'pause', on: true }); assert(!r.game.hold.has(p.id), '暫停等於全部放開'); run(0.1); assert.strictEqual(last(c, 's').pause, 1); const left = r.game.left; run(5); r.host({ a: 'pause', on: false }); run(2); assert.strictEqual(r.game.left, left, '倒數時還沒開始'); assert(last(c, 's').rs >= 1); r.host({ a: 'pause' }); run(3); assert(r.paused, '倒數中可以再按暫停'); r.host({ a: 'pause', on: false }); run(4); assert(!r.paused && r.game.left < left);
  r.host({ a: 'redo' }); assert.strictEqual(r.phase, 'official'); run(9); assert(r.game.left > 85); assert.strictEqual(r.played.length, 0); r.host({ a: 'skip' }); run(1); assert.strictEqual(r.phase, 'result'); assert(r.result.rows[0].rank === 1 && r.result.rows[0].pt === undefined, '每關各自排名，沒有積分'); r.host({ a: 'redo' }); assert.strictEqual(r.phase, 'official'); assert(!r.played.includes('dragon'));
  run(9); r.host({ a: 'pause', on: true }); r.host({ a: 'stop' }); assert(!r.paused); r.host({ a: 'stop' }); assert.strictEqual(r.phase, 'teams');
}
{ // 手機遙控：一次性鑰匙、token 重連、過期階段的指令無效、權限範圍、中斷
  const r = hub.create(); assert.strictEqual(r.pairRemote({}), null); assert.strictEqual(r.pairRemote({ key: undefined, token: undefined }), null); const k = r.newKey(); assert.strictEqual(r.pairRemote({ key: 'x' }), null); const tk = r.pairRemote({ key: k }); assert(tk && tk !== r.hostToken); assert.strictEqual(r.pairRemote({ key: k }), null, '鑰匙只能用一次'); assert.strictEqual(r.pairRemote({ token: tk }), tk);
  const k2 = r.newKey(); r.pairKey.exp = 0; assert.strictEqual(r.pairRemote({ key: k2 }), null, '過期');
  const c = conn(), p = conn(); r.join(p, { name: 'a' }); r.remotes.add(c); r.remote({ a: 'kick', id: p.player.id, ph: 'lobby' }); assert.strictEqual(r.humans().length, 1); r.remote({ a: 'split', ph: 'play' }); assert.strictEqual(r.phase, 'lobby'); r.remote({ a: 'split', ph: 'lobby' }); assert.strictEqual(r.phase, 'teams'); r.remote({ a: 'game', g: 'nian', ph: 'teams' }); run(0.1); assert.strictEqual(last(c, 'rs').ph, 'intro'); r.remote({ a: 'go', ph: 'intro' }); run(9); assert(last(c, 'rs').left > 0); assert(!JSON.stringify(last(c, 'rs')).includes(r.hostToken));
  r.unpair(); assert.strictEqual(r.remotes.size, 0); assert.strictEqual(r.pairRemote({ token: tk }), null); assert(last(c, 'noremote'));
}
{ // 時間預估：每一關從說明跑到結束，實際花的時間不能超過預估，也不能差太多
  for (const g of ['few', 'dragon', 'nian']) { const r = hub.create(), p = conn(); r.join(p, { name: 'a' }); assert.strictEqual(r.timing().gl, null); r.host({ a: 'split' }); r.host({ a: 'game', g }); const est = r.gameLeft(); let n = 0, lastL = est; assert(Math.abs(est - r.gameSecs(g)) < 0.1); while (r.phase !== 'result' && n < 20000) { r.tick(0.05); n++; if (r.phase === 'ready') r.host({ a: 'go' }); const l = r.gameLeft(); if (l !== null) { assert(l <= lastL + 0.3, g + ' 剩餘時間變多 ' + r.phase + ' ' + lastL + ' ' + l); lastL = l; } } const real = n * 0.05; console.log('  時間', g, '預估上限', Math.round(est), '實際', Math.round(real)); assert(real <= est + 1.5 && real > est * 0.3); assert.strictEqual(r.gameLeft(), null); assert(r.timing().est[g] >= 3); }
}
{ // 舞龍判定從寬：0.7 秒放手不算、1 秒算、紅燈輕碰不算、一直按著 1.6 秒後算；畫面資料不帶是誰
  const mk = () => { const r = hub.create(), p = conn(); r.join(p, { name: '阿明' }); r.host({ a: 'split' }); r.host({ a: 'game', g: 'dragon' }); r.host({ a: 'go' }); while (r.phase !== 'play') r.tick(0.05); const g = r.game, me = p.player; for (const q of r.players.values()) q.auto = false; g.tick(0.2); return { g, me, T: me.team, dn: (k) => g.input(me, { a: 'down', k }), up: (k, dt) => g.input(me, { a: 'up', k, dt }), go: (s) => { for (let i = 0; i < Math.round(s / 0.05); i++) g.tick(0.05); }, n: () => g.d[me.team].caught }; };
  let x = mk(); x.dn(0); x.g.look(); x.go(0.7); x.up(1, 700); assert.strictEqual(x.n(), 0); x = mk(); x.dn(0); x.g.look(); x.go(1); x.up(1, 1000); assert.strictEqual(x.n(), 1);
  x = mk(); x.g.look(); x.go(1); x.dn(1); x.go(0.3); x.up(1, 1300); assert.strictEqual(x.n(), 0); x = mk(); x.dn(0); x.g.look(); x.go(1.5); assert.strictEqual(x.n(), 0); x.go(0.2); assert.strictEqual(x.n(), 1); assert.strictEqual(x.g.screen().d[x.T].length, 4);
  x = mk(); x.dn(0); x.g.look(); x.go(1.4); x.up(0, 0); assert.strictEqual(x.n(), 0, '訊息晚到不算');
}
{ // 玩到一半：保留隊伍或重新分隊；鎖著手機的人不會掉，平均分到各隊
  const r = hub.create(), cs = []; for (let i = 0; i < 20; i++) { const c = conn(); r.join(c, { name: 'm' + i }); cs.push(c); } r.host({ a: 'split' }); const before = JSON.stringify(r.roster); r.host({ a: 'game', g: 'dragon' }); r.host({ a: 'go' }); run(9); r.host({ a: 'skip' }); run(1); r.host({ a: 'rest' });
  const ps = cs.map((c) => c.player); for (const c of cs.slice(0, 8)) r.drop(c); run(400); r.host({ a: 'resume' }); assert.strictEqual(JSON.stringify(r.roster), before, '保留隊伍'); r.host({ a: 'rest' }); r.host({ a: 'mix' }); run(0.2);
  assert.strictEqual(r.phase, 'teams'); assert.strictEqual(r.humans().length, 20, '離線的人留著'); assert.notStrictEqual(JSON.stringify(r.roster), before); assert.deepStrictEqual(r.played, ['dragon']); const off = r.liveTeams().map((t) => r.members(t).filter((p) => !p.bot && !p.conn).length); assert(Math.max(...off) - Math.min(...off) <= 1, '離線的人平均分'); for (const t of r.liveTeams()) assert.strictEqual(r.members(t).length, 5);
  const back = conn(); r.join(back, { token: ps[0].token }); assert.strictEqual(back.player, ps[0]); run(0.2); assert(last(back, 's').me.team !== null); r.host({ a: 'game', g: 'few' }); r.host({ a: 'mix' }); assert.strictEqual(r.phase, 'intro', '比賽中不能重新分隊');
}
{ // 自己選隊
  const r = hub.create(), cs = []; r.host({ a: 'cfg', mode: 'pick', count: 0 }); for (let i = 0; i < 9; i++) { const c = conn(); r.join(c, { name: 'p' + i }); cs.push(c); if (i < 6) r.input(c.player, { a: 'want', v: 2 }); }
  r.host({ a: 'split' }); assert(r.members(2).filter((p) => !p.bot).length === 3); assert(r.liveTeams().length >= 3); assert(cs.every((c) => c.player.team !== null));
}
{ // 亂傳資料不會當機
  const r = hub.create(), c = conn(); r.join(c, { name: '<b>x</b>' }); for (const m of [{ a: 'want', v: 'x' }, { a: 'animal', v: {} }, { a: 'vote', v: 9 }]) r.input(c.player, m); r.host({ a: 'split' }); for (const g of ['few', 'dragon', 'nian']) { r.host({ a: 'game', g }); r.host({ a: 'go' }); run(8); for (const m of [{ a: 'vote', v: '0' }, { a: 'up', dt: 'x' }, { a: 'down', k: null }, { a: 'aim', x: 'NaN' }, { a: 'shield' }, { a: 'fire' }, { a: 'load' }, {}]) r.input(c.player, m); r.host({ a: 'skip' }); run(1); while (r.phase === 'play') { r.host({ a: 'skip' }); run(1); } }
  r.host({ a: 'qs', qs: [['a', 'b', 'c'], 'x', [1, 2, 3], ['', 'a', 'b']], bank: false }); assert.strictEqual(r.questions.length, 2);
  assert(r.join(conn(), { name: '   ' }).err);
}
console.log('flow ok');
