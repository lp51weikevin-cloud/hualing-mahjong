/* 聽牌模式: auto play after declaring, auto win, cancel, privacy. */
'use strict';
process.env.TING_MS = '2'; process.env.AI_DELAY_MS = '1'; process.env.CLAIM_MS = '20';
const { RoomHub, Room } = require('../server/gameRoom.js');
const E = require('../src/engine.js');
let failed = 0; const ok = (c, m) => { if (!c) failed++; console.log(c ? 'ok' : 'FAIL', m); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const fake = () => ({ readyState: 1, send() {}, close() {} });
const hub = new RoomHub();
// 123456789萬 123筒 77索 45筒 + 東 to throw: waits 三/六筒 (tiles 11, 14)
const HAND = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 24, 24, 12, 13, 27];
function table() {
  const r = hub.create({ turnMs: 60000 });
  r.sit(fake(), 'A', 0); r.sit(fake(), 'B', 1);
  r.startGame(r.seats[0].ws); r.clearTimers();
  const st = r.state; st.phase = 'discard'; st.turn = 0; st.pending = null; st.rob = null; st.forbid[0] = null;
  st.players[0].hand = HAND.slice(); st.players[0].melds = []; st.drawn = 27;
  return r;
}
(async () => {
  let r = table();
  const v = r.viewFor(0);
  const opt = v.ting.options.find((o) => o.discard === 27);
  ok(opt && opt.waits.map((w) => w.t).join() === '11,14', 'offers 東 and names the waits');
  ok(opt.waits[0].left === 3 - r.state.players.slice(1).reduce((n, p) => n, 0) && opt.waits[1].left <= 4, 'counts tiles still unseen');
  ok(r.viewFor(1).ting === null && r.viewFor(1).players[0].hand === null, 'others get neither waits nor hand');
  ok(!r.setTing(1).ok, 'cannot declare out of turn');
  ok(r.setTing(0, 27).ok && r.seats[0].ting, 'declaring discards and turns the mode on');
  ok(r.viewFor(1).players[0].ting === true, 'the table sees the badge');
  ok(!r.discard(0, 0).ok && !r.claim(0, { type: 'pass' }).ok, 'manual moves are locked');
  r.clearTimers();

  // Self-draw: a waiting tile arrives.
  let st = r.state; st.phase = 'discard'; st.turn = 0; st.pending = null; st.players[0].hand = HAND.slice(0, 16).concat([14]); st.drawn = 14;
  r.pump(); await wait(40);
  ok(st.phase === 'over' && st.result.winner === 0 && st.result.winType === 'tsumo', 'wins by self-draw automatically');
  ok(st.result.items.some((i) => i.name === '聽牌' && i.tai === 1) && st.result.tai === st.result.items.reduce((a, i) => a + i.tai, 0), 'winning after declaring adds one tai');
  r.clearTimers();

  // Useless tile: thrown straight back, hand unchanged.
  r = table(); r.setTing(0, 27); r.clearTimers(); st = r.state;
  st.phase = 'discard'; st.turn = 0; st.pending = null; st.players[0].hand = HAND.slice(0, 16).concat([33]); st.drawn = 33;
  const n = st.players[0].discards.length;
  r.tingAct(0);
  ok(st.players[0].discards[n].tile === 33 && st.players[0].hand.slice().sort((a, b) => a - b).join() === HAND.slice(0, 16).sort((a, b) => a - b).join(), 'throws the drawn tile and keeps the hand');
  r.clearTimers();

  // Win on somebody's discard, ignore a pon.
  r = table(); r.setTing(0, 27); r.clearTimers(); st = r.state;
  const give = (tile) => { st.phase = 'discard'; st.turn = 1; st.pending = null; st.players[0].hand = HAND.slice(0, 16); st.players[1].hand[0] = tile; st.drawn = null; st.forbid[1] = null; r.seats[1].ting = false; return r.discard(1, tile); };
  give(24); r.clearTimers();
  ok(st.players[0].melds.length === 0 && st.phase !== 'over', 'does not pon while waiting');
  give(11); r.clearTimers();
  ok(st.phase === 'over' && st.result.winner === 0, 'wins on a discard automatically');

  r = table(); r.setTing(0, 27); r.clearTimers();
  const back = Room.restore(JSON.parse(JSON.stringify(r.serialize())));
  ok(back.seats[0].ting === true, 'mode survives save and restore');
  ok(back.state.players[0].ting === true, 'the bonus survives too');
  ok(!r.setTing(0, 27).ok && r.seats[0].ting, 'cannot be declared twice or taken back'); r.clearTimers(); back.clearTimers();
  r.seats[0].aiTakeover = true; st = r.state;
  st.phase = 'discard'; st.turn = 0; st.pending = null; st.players[0].hand = HAND.slice(0, 16).concat([33]); st.drawn = 33;
  r.pump(); await wait(15); r.clearTimers();
  ok(HAND.slice(0, 16).every((t) => st.players[0].hand.includes(t)) && st.players[0].melds.length === 0, 'a dropped connection keeps the ready hand');
  r.seats[0].aiTakeover = false;
  r.beginHand(); ok(r.seats.every((s) => !s.ting) && !r.state.players[0].ting, 'new hand starts normal'); r.clearTimers();
  console.log(failed ? 'ting FAILED ' + failed : 'ting passed'); process.exit(failed ? 1 : 0);
})();
