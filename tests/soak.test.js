/* Whole matches with idle people: every timeout path must keep the table moving. */
'use strict';
process.env.CLAIM_MS = '3'; process.env.AI_DELAY_MS = '1';
const { RoomHub } = require('../server/gameRoom.js');
const fake = () => ({ readyState: 1, send() {}, close() {} });
const HANDS = 6, ROOMS = 60;
process.on('uncaughtException', (e) => { console.error('FAIL', e); process.exit(1); });
let done = 0;
for (let i = 0; i < ROOMS; i++) {
  const r = new RoomHub().create({ turnMs: 2 });
  const people = 2 + (i % 3);
  const ws = Array.from({ length: people }, fake);
  ws.forEach((w, k) => r.sit(w, 'P' + k, (k * 2 + i) % 4));
  r.startGame(r.hostSeat().ws);
  let hands = 0;
  const t = setInterval(() => {
    if (r.state.phase !== 'over') return;
    if (++hands >= HANDS) { clearInterval(t); r.clearTimers(); if (++done === ROOMS) { console.log('soak passed ' + ROOMS * HANDS + ' hands'); process.exit(0); } return; }
    r.nextHand(0);
  }, 3);
}
setTimeout(() => { console.log('FAIL a table stopped moving, finished ' + done + '/' + ROOMS); process.exit(1); }, 100000);
