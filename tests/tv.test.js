/* TV spectator protocol: no concealed tiles, peek privacy, disconnect keeps the table going. */
'use strict';

const { spawn } = require('child_process');
const path = require('path');
const WebSocket = require('ws');

const PORT = 18180 + Math.floor(Math.random() * 200);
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
      const t = setTimeout(() => reject(new Error('timeout ' + pred)), ms || 5000);
      waiters.push({ pred, resolve: (m) => { clearTimeout(t); resolve(m); } });
    });
  }
  function last(pred) {
    for (let i = inbox.length - 1; i >= 0; i--) if (pred(inbox[i])) return inbox[i];
    return null;
  }
  return { ws, inbox, ready, send, waitFor, last };
}

function tvLeaks(tv, liveHands) {
  const problems = [];
  for (const msg of tv.inbox) {
    if (msg.t === 'peek') problems.push('TV received peek hand payload');
    if (msg.t === 'peekShow' && (msg.hand || msg.tile != null || msg.tiles)) problems.push('peekShow leaked tiles');
    if (msg.t !== 'state' || !msg.players) continue;
    if (msg.drawn != null) problems.push('TV state included drawn tile');
    if (msg.players.some((p) => p.hand != null)) problems.push('TV state included a hand array');
    if (msg.fx && msg.fx.type === 'draw' && msg.fx.tile != null) problems.push('TV saw a drawn tile id');
    if (msg.fx && msg.fx.type === 'meld' && msg.fx.meld === 'ankan' && msg.fx.tile != null) problems.push('TV saw a concealed kong tile');
    if (msg.phase !== 'over') {
      const raw = JSON.stringify(msg);
      for (const hand of liveHands) {
        if (hand && hand.length >= 8 && raw.includes(JSON.stringify(hand))) problems.push('TV JSON contained a concealed hand');
      }
    }
  }
  return problems;
}

async function actIfNeeded(player) {
  const st = player.last((m) => m.t === 'state' && m.players);
  if (!st) return false;
  if (st.claim) {
    player.send({ t: 'claim', action: { type: 'pass' } });
    return true;
  }
  if (st.phase === 'discard' && st.turn === st.you) {
    const hand = st.players[st.you].hand || [];
    if (!hand.length) return false;
    player.send({ t: 'discard', tile: hand[0] });
    return true;
  }
  return false;
}

async function main() {
  await new Promise((resolve, reject) => {
    child.stdout.on('data', (d) => { if (String(d).includes('listening')) resolve(); });
    child.stderr.on('data', (d) => process.stderr.write(d));
    child.on('exit', (c) => reject(new Error('server exit ' + c)));
    setTimeout(() => reject(new Error('server start timeout')), 5000);
  });

  const tv = client();
  const a = client();
  const b = client();
  await tv.ready();
  await a.ready();
  await b.ready();

  tv.send({ t: 'createTv', nickname: '客廳電視' });
  const tvSeated = await tv.waitFor((m) => m.t === 'tvSeated');
  ok(tvSeated.code && tvSeated.code.length === 4, 'TV room code is 4 chars');
  const tvLobby = await tv.waitFor((m) => m.t === 'lobby' && m.tvMode);
  ok(tvLobby.spectator && tvLobby.youCanStart, 'TV lobby can start without taking a seat');
  ok(tvLobby.seats.every((s) => !s.occupied), 'TV host does not occupy a seat');

  a.send({ t: 'join', code: tvSeated.code, nickname: '阿貓' });
  const seatedA = await a.waitFor((m) => m.t === 'seated');
  b.send({ t: 'join', code: tvSeated.code, nickname: '阿兔' });
  const seatedB = await b.waitFor((m) => m.t === 'seated');
  ok(seatedA.seat !== seatedB.seat, 'two humans sit in different seats');
  const lobbyA = await a.waitFor((m) => m.t === 'lobby' && m.youCanStart);
  ok(lobbyA.youCanStart, 'first human can start a TV room');
  const muteA = await a.waitFor((m) => m.t === 'audioPolicy' && m.tvPresent);
  ok(muteA.tvPresent, 'players are told a TV is connected');

  tv.send({ t: 'start' });
  const stateA = await a.waitFor((m) => m.t === 'state' && m.players);
  const stateB = await b.waitFor((m) => m.t === 'state' && m.players);
  const stateTv = await tv.waitFor((m) => m.t === 'state' && m.spectator);
  ok(stateTv.you === -1 && stateTv.spectator, 'TV receives a spectator snapshot');
  ok(stateTv.players.every((p) => p.hand == null), 'TV snapshot hides every concealed hand');
  ok(stateTv.players.every((p) => p.handCount >= 16), 'TV still sees hand counts');
  ok(stateA.players[stateA.you].hand.length >= 16, 'human A still sees own hand');
  ok(stateB.players[stateB.you].hand.length >= 16, 'human B still sees own hand');
  ok(stateA.tvPresent && stateB.tvPresent, 'player snapshots note the TV');

  a.send({ t: 'peek', target: seatedB.seat });
  const peek = await a.waitFor((m) => m.t === 'peek');
  const peekShow = await tv.waitFor((m) => m.t === 'peekShow');
  ok(Array.isArray(peek.hand) && peek.hand.length >= 16, 'peeker still receives the target hand');
  ok(!peekShow.hand && peekShow.from === seatedA.seat && peekShow.target === seatedB.seat, 'TV peek notice has no tile faces');
  ok(!tv.inbox.some((m) => m.t === 'peek'), 'TV never receives the peek hand message');

  const deadline = Date.now() + 8000;
  while (Date.now() < deadline) {
    await actIfNeeded(a);
    await actIfNeeded(b);
    await wait(180);
    const tvNow = tv.last((m) => m.t === 'state' && m.players);
    if (tvNow && tvNow.players.some((p) => p.discards.length > 0)) break;
  }
  const tvAfter = tv.last((m) => m.t === 'state' && m.players);
  ok(tvAfter && tvAfter.players.some((p) => p.discards.length > 0), 'TV sees live discards');

  let threw = false;
  const throwDeadline = Date.now() + 10000;
  while (Date.now() < throwDeadline && !threw) {
    for (const p of [a, b]) {
      const st = p.last((m) => m.t === 'state' && m.players);
      if (!st) continue;
      if (st.claim) { p.send({ t: 'claim', action: { type: 'pass' } }); continue; }
      if (st.phase === 'discard' && st.turn === st.you && st.players[st.you].hand && st.players[st.you].hand.length) {
        const target = st.you === seatedA.seat ? seatedB.seat : seatedA.seat;
        p.send({ t: 'throw', target, tile: st.players[st.you].hand[0] });
        threw = true;
        break;
      }
    }
    if (!threw) await wait(160);
  }
  const throwFx = threw ? await tv.waitFor((m) => m.t === 'throwFx', 4000) : null;
  ok(throwFx && throwFx.tile != null, 'TV receives thrown-tile animation');

  const liveHands = [
    (a.last((m) => m.t === 'state' && m.players[m.you] && m.players[m.you].hand) || { players: [] }).players,
  ];
  const hands = [a, b].map((p) => {
    const st = p.last((m) => m.t === 'state' && m.players);
    return st ? st.players[st.you].hand : null;
  });
  const leaks = tvLeaks(tv, hands);
  ok(leaks.length === 0, 'TV socket never received concealed hand tile ids' + (leaks.length ? ' (' + leaks[0] + ')' : ''));

  a.send({ t: 'flip' });
  const brawlTv = await tv.waitFor((m) => m.t === 'brawl' && m.brawl, 6000);
  ok(brawlTv.brawl.fighters.length === 4, 'TV receives the 4-character brawl broadcast');
  a.send({ t: 'test', op: 'hp', target: seatedA.seat, value: 0 });
  const brawlEnd = await tv.waitFor((m) => m.t === 'brawlEnd', 8000);
  ok(brawlEnd && brawlEnd.summary && brawlEnd.summary.some((s) => s.hp <= 0), 'TV sees KO return to the table');
  const tvSettle = await tv.waitFor((m) => m.t === 'state' && m.settlement && m.settlement.rows && m.settlement.rows.length === 4, 6000);
  ok(tvSettle.settlement.title === '本局結算與總資產排行榜', 'TV receives the four-seat settlement board');
  ok(tvSettle.players.every((p) => p.hand == null), 'TV settlement still hides concealed hands');
  ok(tvSettle.assets && tvSettle.assets.length === 4, 'TV settlement includes accumulated assets');
  ok(tvSettle.settlement.rows.some((r) => r.medical < 0 || r.furniture < 0), 'TV settlement includes medical or furniture deductions');

  const tvToken = tvSeated.token;
  tv.ws.close();
  await wait(400);
  const before = a.inbox.filter((m) => m.t === 'state').length;
  const playDeadline = Date.now() + 8000;
  let humanActed = false;
  while (Date.now() < playDeadline) {
    if (await actIfNeeded(a) || await actIfNeeded(b)) humanActed = true;
    await wait(180);
    if (a.inbox.filter((m) => m.t === 'state').length > before && humanActed) break;
  }
  const afterDrop = a.last((m) => m.t === 'state' && m.players);
  ok(afterDrop && afterDrop.players[seatedA.seat].hand, 'TV disconnect does not interrupt human A');
  ok(humanActed || afterDrop.phase, 'humans can keep playing after the TV leaves');
  ok(!afterDrop.tvPresent, 'player snapshot notices the TV left');

  const tv2 = client();
  await tv2.ready();
  tv2.send({ t: 'reconnect', code: tvSeated.code, token: tvToken });
  const reseated = await tv2.waitFor((m) => m.t === 'tvSeated' && m.reclaimed);
  ok(reseated.role === 'tv', 'TV reconnect resumes broadcasting');
  const resumed = await tv2.waitFor((m) => m.t === 'state' && m.spectator);
  ok(resumed.players.every((p) => p.hand == null), 'reconnected TV still sees no concealed hands');

  const watch = client();
  await watch.ready();
  watch.send({ t: 'watch', code: tvSeated.code, nickname: '另一台電視' });
  const watched = await watch.waitFor((m) => m.t === 'tvSeated');
  const mid = await watch.waitFor((m) => m.t === 'state' && m.spectator);
  ok(watched.code === tvSeated.code && mid.players.every((p) => p.hand == null), 'mid-game TV join stays private');

  a.ws.close();
  b.ws.close();
  tv2.ws.close();
  watch.ws.close();
}

main().then(() => {
  child.kill();
  if (failed) {
    console.log('tv privacy failed', failed);
    process.exit(1);
  }
  console.log('tv privacy passed');
  process.exit(0);
}).catch((err) => {
  console.error(err);
  child.kill();
  process.exit(1);
});
