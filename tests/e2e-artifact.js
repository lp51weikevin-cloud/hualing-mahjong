/* The hosted page: host in one browser context, guest and TV in others, over a lossy fake of claude.use("room"). */
'use strict';
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const DIST = path.join(__dirname, '..', 'artifact', 'dist');
const LOSS = 0.15;
const T = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', json: 'application/json' };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const ok = (c, m) => { if (!c) failed++; console.log(c ? 'ok' : 'FAIL', m); };

(async () => {
  const srv = http.createServer((q, r) => {
    const f = path.join(DIST, q.url === '/' ? 'index.html' : q.url.split('?')[0]);
    fs.readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { 'Content-Type': T[f.split('.').pop()] || 'text/plain' }); r.end(d); });
  }).listen(0);
  const URL_ = 'http://127.0.0.1:' + srv.address().port + '/';
  const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });

  const docs = new Map();   // peer -> { page, rooms:Map(name -> presence) }
  let nPeer = 0, sent = 0, maxBytes = 0, log = [], tooBig = 0;
  const push = (d, kind, data) => d.page.evaluate(([k, x]) => window.__room && window.__room(k, x), [kind, data]).catch(() => {});
  const peersOf = (name) => [...docs].filter(([, d]) => d.rooms.has(name)).map(([peer, d]) => ({ peer, presence: d.rooms.get(name) }));
  const sync = (name) => peersOf(name).forEach(({ peer }) => push(docs.get(peer), 'peers', { name, peers: peersOf(name) }));
  async function person(size) {
    const ctx = await browser.newContext({ viewport: size });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => { failed++; console.log('FAIL pageerror', e.message); });
    page.on('console', (m) => { if (m.type() === 'error') console.log('console', m.text().slice(0, 200)); });
    let peer = null;
    const drop = () => { if (peer && docs.has(peer)) { const names = [...docs.get(peer).rooms.keys()]; docs.delete(peer); names.forEach(sync); } };
    page.on('close', drop);
    await page.exposeFunction('__hub', (op, name, a, b) => {
      if (op === 'hello') { drop(); peer = 'peer' + (++nPeer); docs.set(peer, { page, rooms: new Map() }); return peer; }
      const d = docs.get(peer); if (!d) return;
      if (op === 'join') { d.rooms.set(name, {}); sync(name); }
      if (op === 'leave') { d.rooms.delete(name); sync(name); }
      if (op === 'presence') { const n = Buffer.byteLength(JSON.stringify(a)); maxBytes = Math.max(maxBytes, n); if (n > 4096) tooBig++; d.rooms.set(name, a); sync(name); }
      if (op === 'emit') {
        const s = JSON.stringify(b), n = Buffer.byteLength(s); maxBytes = Math.max(maxBytes, n); if (n > 4096) { tooBig++; return; }
        sent++; log.push(s);
        peersOf(name).forEach((p) => { if (Math.random() > LOSS) push(docs.get(p.peer), 'msg', { name, topic: a, peer, data: b }); });
      }
    });
    await page.addInitScript(() => {
      const rooms = {};
      let me = null;
      window.__room = (k, x) => {
        const r = rooms[x.name]; if (!r) return;
        if (k === 'msg') { (r.on[x.topic] || []).forEach((f) => f({ peer: x.peer, topic: x.topic, data: x.data, sameTab: x.peer === me })); return; }
        const old = new Map(r.list.map((p) => [p.peer, p]));
        const now = x.peers.map((p) => ({ ...p, sameTab: p.peer === me }));
        const ch = { peers: now, joined: now.filter((p) => !old.has(p.peer)), left: r.list.filter((p) => !now.some((q) => q.peer === p.peer)), updated: now.filter((p) => old.has(p.peer) && JSON.stringify(old.get(p.peer).presence) !== JSON.stringify(p.presence)) };
        r.list = now; r.watch.forEach((f) => f(ch));
      };
      const ns = {
        async join(name) {
          me = me || await window.__hub('hello');
          const r = rooms[name] = { on: {}, watch: [], list: [] }; let mine = {};
          await window.__hub('join', name);
          return {
            emit: async (t, d) => { window.__hub('emit', name, t, d); },
            on: (t, f) => { (r.on[t] = r.on[t] || []).push(f); return () => {}; },
            presence: async (p) => { mine = Object.assign({}, mine, p); await window.__hub('presence', name, mine); },
            onPeers: (f) => { r.watch.push(f); setTimeout(() => f({ peers: r.list, joined: r.list, left: [], updated: [] })); return () => {}; },
            peers: () => r.list, connected: () => true, leave: async () => { delete rooms[name]; await window.__hub('leave', name); },
          };
        },
      };
      window.claude = { use: async (n) => (n === 'room' ? ns : null) };
    });
    await page.goto(URL_);
    await page.waitForFunction(() => !document.getElementById('btnSolo').disabled, null, { timeout: 60000 });
    return page;
  }
  const st = (p) => p.evaluate(() => window.__lastState);
  const myTurnPlay = (p) => p.evaluate(() => { const v = window.__lastState; if (!v) return; if (v.claim) GameNet.send({ t: 'claim', action: { type: 'pass' } }); else if (v.phase === 'discard' && v.turn === v.you && v.mode === 'table') GameNet.send({ t: 'discard', tile: v.players[v.you].hand[0] }); });

  // solo
  const solo = await person({ width: 1180, height: 820 });
  await solo.click('#btnSolo');
  await solo.waitForFunction(() => window.__mj && window.__mj.ready && window.__mj.view, null, { timeout: 60000 });
  ok(await solo.evaluate(() => window.__mj.modelsReady), '2.5D sprites load in the hosted page');
  await wait(1500);
  await solo.screenshot({ path: '/tmp/art-solo.png' });
  const h0 = JSON.stringify((await st(solo)).players[0].hand);
  await solo.reload(); await solo.waitForFunction(() => window.__lastState, null, { timeout: 60000 });
  ok(JSON.stringify((await st(solo)).players[0].hand) === h0, 'solo game survives a reload');
  await solo.click('#btnHelp'); await solo.click('#helpLeave');
  await solo.waitForFunction(() => !window.__lastState && document.getElementById('btnSolo') && !document.getElementById('btnSolo').disabled, null, { timeout: 60000 });
  ok(await solo.isVisible('#lobbyHome'), 'leaving returns to the lobby');
  await solo.close();

  // host + guest + tv
  const host = await person({ width: 1024, height: 768 });
  await host.fill('#nickInput', '爸爸'); await host.click('#btnCreate'); await host.fill('#createPin', '77'); await host.click('#btnCreateGo');
  await host.waitForSelector('#lobbyRoom:not([hidden])');
  const code = await host.textContent('#roomCodeLabel');
  ok(/#room-/.test(await host.textContent('#joinUrlLabel')) && await host.$('#qrBox img'), 'room shows link and QR');
  const guest = await person({ width: 1024, height: 768 });
  const join = async (p, name, pin, btn) => { await p.fill('#nickInput', name); await p.click('#btnJoin'); await p.fill('#joinCode', code); await p.fill('#joinPin', pin); await p.click(btn); };
  await join(guest, '小綾', '00', '#btnJoinGo');
  await guest.waitForFunction(() => /密碼/.test(document.getElementById('lobbyError').textContent), null, { timeout: 15000 });
  ok(true, 'wrong PIN is refused');
  await guest.fill('#joinPin', '77'); await guest.click('#btnJoinGo');
  await guest.waitForSelector('#lobbyRoom:not([hidden])', { timeout: 15000 });
  const tv = await person({ width: 1280, height: 720 });
  await join(tv, '電視', '77', '#btnWatchGo');
  await tv.waitForSelector('#lobbyRoom:not([hidden])', { timeout: 15000 });
  await host.waitForFunction(() => /小綾/.test(document.getElementById('seatList').textContent), null, { timeout: 10000 });
  await host.click('#btnStart');
  for (const p of [host, guest, tv]) await p.waitForFunction(() => window.__mj && window.__mj.ready && window.__mj.view, null, { timeout: 60000 });
  ok((await st(host)).you === 0 && (await st(guest)).you === 1 && (await st(tv)).spectator, 'host, guest and TV are in the same game');
  ok((await st(host)).clockMs > 0 && await host.evaluate(() => !!document.getElementById('statusPill').dataset.clock), 'countdown shows with two people');
  for (let i = 0; i < 60; i++) { await myTurnPlay(host); await myTurnPlay(guest); await wait(250); if ((await st(host)).phase === 'over') break; }
  const river = (s) => JSON.stringify(s.players.map((p) => p.discards.length));
  // Nobody plays now, so the table comes to rest and every screen must reach the same picture.
  let a, b, c, waited = 0;
  do { await wait(500); waited += 500; [a, b, c] = [await st(host), await st(guest), await st(tv)]; }
  while (waited < 9000 && !(a.seq === b.seq && a.seq === c.seq && waited > 2500));
  console.log('settled after ' + waited + ' ms, seq', a.seq, b.seq, c.seq);
  ok(a.players[1].discards.length > 1, 'guest discards reach the host (' + river(a) + ')');
  ok(river(a) === river(b) && river(a) === river(c), 'all screens agree despite message loss');
  ok(a.players[1].hand === null && b.players[0].hand === null && c.players.every((p) => p.hand === null), 'no screen receives another hand');
  ok(!log.some((s) => /"hand"|"discard"|token/.test(s)), 'nothing readable on the shared channel');

  // guest reload, host reload
  await guest.reload(); await guest.waitForFunction(() => window.__lastState && window.__lastState.you === 1, null, { timeout: 60000 });
  ok(true, 'guest reload returns to the same seat');
  const assets = JSON.stringify((await st(host)).players[0].discards);
  await host.reload(); await host.waitForFunction(() => window.__lastState && window.__lastState.you === 0, null, { timeout: 60000 });
  ok(JSON.stringify((await st(host)).players[0].discards) === assets, 'host reload keeps the game');
  await host.waitForFunction(() => window.__lastState.players[1].connected && !window.__lastState.players[1].ai, null, { timeout: 20000 });
  ok(true, 'guest rejoins after the host reloads');

  // brawl
  if ((await st(host)).phase === 'over') await host.evaluate(() => GameNet.send({ t: 'nextHand' }));
  await wait(1000);
  await guest.evaluate(() => GameNet.send({ t: 'flip' }));
  for (const p of [host, guest, tv]) await p.waitForFunction(() => GameBrawl.isActive() && GameBrawl.getStage() === 'fight', null, { timeout: 30000 });
  ok(true, 'table flip reaches every screen');
  const p0 = await guest.evaluate(() => GameBrawl.getMyPos());
  const box = await (await guest.$('#brawlJoy')).boundingBox();
  await guest.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await guest.mouse.down(); await guest.mouse.move(box.x + box.width / 2 + 5, box.y + box.height, { steps: 4 });
  let moved = 0;
  for (let i = 0; i < 30 && moved < 0.3; i++) { await wait(300); const p1 = await guest.evaluate(() => GameBrawl.getMyPos()); if (p0 && p1) moved = Math.hypot(p1.x - p0.x, p1.z - p0.z); }
  await guest.screenshot({ path: '/tmp/art-brawl.png' }).catch(() => {}); await guest.mouse.up();
  ok(moved >= 0.3, 'guest joystick moves the fighter');
  const s0 = sent; await wait(2000); const rate = (sent - s0) / 2;
  ok(rate < 38, 'brawl traffic stays inside the channel budget (' + rate + '/s)');
  await host.click('#brawlBackBtn');
  for (const p of [host, guest, tv]) await p.waitForFunction(() => !GameBrawl.isActive() && window.__lastState.phase === 'over' && document.querySelectorAll('.rank-row').length === 4, null, { timeout: 20000 });
  await wait(800);
  ok(!(await guest.evaluate(() => GameBrawl.isActive())), 'everyone returns to the settlement');
  ok(tooBig === 0, 'every message fits 4 KiB (largest ' + maxBytes + ')');
  // host gone
  await host.close();
  await guest.waitForFunction(() => !document.getElementById('connBanner').hidden, null, { timeout: 10000 });
  ok(true, 'guest is told when the host is gone');
  await browser.close(); srv.close();
  console.log(failed ? 'artifact FAILED ' + failed : 'artifact passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
