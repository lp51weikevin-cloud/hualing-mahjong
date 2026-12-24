/* Server privacy + lobby protocol checks. */
'use strict';

const { spawn } = require('child_process');
const path = require('path');
const WebSocket = require('ws');

const PORT = 18080 + Math.floor(Math.random() * 200);
const child = spawn(process.execPath, [path.join(__dirname, '..', 'server', 'index.js')], {
  env: Object.assign({}, process.env, { PORT: String(PORT), ALLOW_TEST_HOOKS: '1' }),
  stdio: ['ignore', 'pipe', 'pipe'],
});

let failed = 0;
function ok(cond, msg) {
  if (cond) console.log('ok', msg);
  else { failed++; console.log('FAIL', msg); }
}

function wait(ms) { return new Promise((r) => setTimeout(r, ms)); }

function client() {
  const ws = new WebSocket('ws://127.0.0.1:' + PORT + '/ws');
  const inbox = [];
  const waiters = [];
  ws.on('message', (raw) => {
    const msg = JSON.parse(String(raw));
    inbox.push(msg);
    for (let i = waiters.length - 1; i >= 0; i--) {
      if (waiters[i].pred(msg)) {
        waiters[i].resolve(msg);
        waiters.splice(i, 1);
      }
    }
  });
  function ready() {
    return new Promise((resolve, reject) => {
      ws.on('open', resolve);
      ws.on('error', reject);
    });
  }
  function send(msg) { ws.send(JSON.stringify(msg)); }
  function waitFor(pred, ms) {
    const hit = inbox.find(pred);
    if (hit) return Promise.resolve(hit);
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('timeout ' + pred)), ms || 4000);
      waiters.push({ pred, resolve: (m) => { clearTimeout(t); resolve(m); } });
    });
  }
  return { ws, inbox, ready, send, waitFor };
}

async function main() {
  await new Promise((resolve, reject) => {
    child.stdout.on('data', (d) => { if (String(d).includes('listening')) resolve(); });
    child.stderr.on('data', (d) => process.stderr.write(d));
    child.on('exit', (c) => reject(new Error('server exit ' + c)));
    setTimeout(() => reject(new Error('server start timeout')), 5000);
  });

  const a = client();
  const b = client();
  await a.ready();
  await b.ready();
  a.send({ t: 'create', nickname: '阿貓' });
  const seatedA = await a.waitFor((m) => m.t === 'seated');
  ok(seatedA.code && seatedA.code.length === 4, 'room code is 4 chars');
  const lobby = await a.waitFor((m) => m.t === 'lobby');
  ok(lobby.seats.length === 4, 'four seats');

  b.send({ t: 'join', code: seatedA.code, nickname: '阿兔' });
  const seatedB = await b.waitFor((m) => m.t === 'seated');
  ok(seatedB.seat !== seatedA.seat, 'second player gets another seat');

  a.send({ t: 'start' });
  const stateA = await a.waitFor((m) => m.t === 'state' && m.players);
  const stateB = await b.waitFor((m) => m.t === 'state' && m.players);

  const handA = stateA.players[stateA.you].hand;
  const handB = stateB.players[stateB.you].hand;
  ok(Array.isArray(handA) && handA.length >= 16, 'player A sees own hand');
  ok(Array.isArray(handB) && handB.length >= 16, 'player B sees own hand');
  ok(stateA.players[stateB.you].hand == null, 'A does not receive B hand tiles');
  ok(stateB.players[stateA.you].hand == null, 'B does not receive A hand tiles');
  ok(stateA.players[stateB.you].handCount >= 16, 'A sees B hand count');
  const leaked = JSON.stringify(stateA).includes('"hand":[' ) && stateA.players.some((p) => p.seat !== stateA.you && Array.isArray(p.hand));
  ok(!leaked, 'snapshot JSON has no opponent hand arrays');
  ok(!JSON.stringify(stateA).includes('"wall"'), 'wall tiles are not sent');

  // Peek sends the target hand only to the peeker.
  a.send({ t: 'peek', target: stateB.you });
  const peek = await a.waitFor((m) => m.t === 'peek');
  ok(Array.isArray(peek.hand) && peek.hand.length === handB.length, 'peek returns target hand to peeker');
  const bSawPeek = b.inbox.some((m) => m.t === 'peek');
  ok(!bSawPeek, 'peek snapshot is not broadcast to the target');

  const tokenB = seatedB.token;
  const seatB = seatedB.seat;
  b.ws.close();
  await wait(3400);
  const afterDrop = a.inbox.filter((m) => m.t === 'state').pop();
  ok(afterDrop && afterDrop.players[seatB].ai, 'disconnect hands the seat to AI');

  const b2 = client();
  await b2.ready();
  b2.send({ t: 'reconnect', code: seatedA.code, token: tokenB });
  const reseated = await b2.waitFor((m) => m.t === 'seated' && m.reclaimed);
  ok(reseated.seat === seatB, 'reconnect returns the same seat');
  const restored = await b2.waitFor((m) => m.t === 'state' && m.players && m.players[m.you].hand);
  ok(restored.you === seatB && restored.players[seatB].hand.length >= 1, 'reclaimed seat receives its own hand again');
  ok(restored.players.some((p) => p.seat !== seatB && p.hand == null), 'reclaimed snapshot still hides other hands');

  a.ws.close();
  b2.ws.close();
}

main().then(() => {
  child.kill();
  if (failed) {
    console.log('privacy failed', failed);
    process.exit(1);
  }
  console.log('privacy passed');
  process.exit(0);
}).catch((err) => {
  console.error(err);
  child.kill();
  process.exit(1);
});
