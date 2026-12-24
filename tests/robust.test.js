/* Server hardening, turn timer, room cleanup, injury bands, save/restore. */
'use strict';
const http = require('http');
const net = require('net');
const path = require('path');
const { spawn } = require('child_process');
const { RoomHub, Room, injuryLevelForHp, EMPTY_ROOM_MS } = require('../server/gameRoom.js');
const Settle = require('../server/settle.js');
let failed = 0;
const ok = (c, m) => { if (!c) failed++; console.log(c ? 'ok' : 'FAIL', m); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const fake = () => ({ readyState: 1, sent: [], send(s) { this.sent.push(JSON.parse(s)); }, close() {} });

(async () => {
  const PORT = 18600 + Math.floor(Math.random() * 200);
  const child = spawn(process.execPath, [path.join(__dirname, '..', 'server', 'index.js')], { env: Object.assign({}, process.env, { PORT }), stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((r) => child.stdout.once('data', r));
  const raw = (p) => new Promise((r) => { const s = net.connect(PORT, '127.0.0.1', () => s.write('GET ' + p + ' HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n')); let d = ''; s.on('data', (x) => { d += x; }); s.on('close', () => r(d.split('\r\n')[0])); s.on('error', () => r('ERR')); });
  for (const p of ['/%', '/%E0%A4%A', '/vendor/three/%', '/%00', '/../package.json']) ok(!/ERR|^$/.test(await raw(p)), 'malformed path answered: ' + p);
  ok(/200/.test(await raw('/api/health')), 'server still alive after malformed paths');
  child.kill();

  const bands = { 0: [100], 1: [99, 76, 60], 2: [59, 46, 20], 3: [19, 1, 0] };
  const fee = { 0: 0, 1: -1200, 2: -2800, 3: -5500 };
  let match = true;
  for (const lv in bands) for (const hp of bands[lv]) if (injuryLevelForHp(hp, 100) !== +lv || Settle.medicalBill(hp, true).amount !== fee[lv]) match = false;
  ok(match, 'injury badge and medical bill use the same HP bands');

  const hub = new RoomHub();
  const r = hub.create({ turnMs: 120 });
  const a = fake(), b = fake();
  r.sit(a, 'A', 0); r.sit(b, 'B', 1);
  r.startGame(a);
  // The opening may begin with somebody's claim; get to seat 0's discard.
  ok(r.state.turn === 0 && r.state.phase === 'discard', 'dealer starts');
  ok(r.viewFor(0).clockMs > 0, 'clock is sent with the state');
  await wait(260);
  ok(r.state.players[0].discards.length >= 1, 'idle player is auto-discarded when others wait');
  r.clearTimers();

  const s = hub.create({ turnMs: 60 });
  const c = fake();
  s.sit(c, 'C', 0); s.startGame(c);
  await wait(200);
  ok(s.state.turn === 0 && s.state.players[0].discards.length === 0 && s.viewFor(0).clockMs === null, 'solo play has no time limit');

  const saved = JSON.parse(JSON.stringify(s.serialize()));
  const back = Room.restore(saved);
  const c2 = fake();
  back.bind(back.seatByToken(s.seats[0].token), c2);
  ok(JSON.stringify(back.viewFor(0).players[0].hand) === JSON.stringify(s.viewFor(0).players[0].hand), 'restored room keeps the hand');
  ok(back.discard(0, back.state.players[0].hand[0]).ok, 'restored room plays on');
  back.clearTimers();

  hub.sweep(1000);
  ok(hub.rooms.size === 2, 'occupied rooms are kept');
  s.disconnect(c); r.disconnect(a);
  hub.sweep(1000); hub.sweep(1000 + EMPTY_ROOM_MS);
  ok(hub.rooms.size === 1 && hub.get(r.code), 'empty room is removed, room with a player stays');
  hub.rooms.forEach((x) => x.clearTimers()); s.clearTimers();
  console.log(failed ? 'robust FAILED ' + failed : 'robust passed');
  process.exit(failed ? 1 : 0);
})();
