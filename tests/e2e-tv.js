/* TV public screen + 2 humans + 2 AI at 1024x768. */
'use strict';

const { spawn } = require('child_process');
const path = require('path');
const { chromium } = require('playwright');
const WebSocket = require('ws');

const PORT = 19290 + Math.floor(Math.random() * 200);
const BASE = 'http://127.0.0.1:' + PORT;

function wait(ms) { return new Promise((r) => setTimeout(r, ms)); }

function wsClient() {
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
    if (ws.readyState === 1) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('ws open timeout')), 8000);
      ws.on('open', () => { clearTimeout(t); resolve(); });
      ws.on('error', (err) => { clearTimeout(t); reject(err); });
    });
  }
  function send(msg) { ws.send(JSON.stringify(msg)); }
  function waitFor(pred, ms) {
    const hit = inbox.find(pred);
    if (hit) return Promise.resolve(hit);
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('timeout')), ms || 8000);
      waiters.push({ pred, resolve: (m) => { clearTimeout(t); resolve(m); } });
    });
  }
  function last(pred) {
    for (let i = inbox.length - 1; i >= 0; i--) if (pred(inbox[i])) return inbox[i];
    return null;
  }
  return { ws, inbox, ready, send, waitFor, last };
}

async function waitWs(page, type, ms) {
  const end = Date.now() + (ms || 15000);
  while (Date.now() < end) {
    const hit = await page.evaluate((t) => (window.__wsLog || []).some((raw) => raw.indexOf('"t":"' + t + '"') >= 0), type).catch(() => false);
    if (hit) return true;
    await wait(150);
  }
  return false;
}

async function actIfNeeded(player) {
  const st = player.last((m) => m.t === 'state' && m.players);
  if (!st || st.mode === 'brawl') return false;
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
  const child = spawn(process.execPath, [path.join(__dirname, '..', 'server', 'index.js')], {
    env: Object.assign({}, process.env, { PORT: String(PORT), ALLOW_TEST_HOOKS: '1' }),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  await new Promise((resolve, reject) => {
    child.stdout.on('data', (d) => { if (String(d).includes('listening')) resolve(); });
    child.stderr.on('data', (d) => process.stderr.write(d));
    setTimeout(() => reject(new Error('server start timeout')), 8000);
  });

  const browser = await chromium.launch({
    headless: true,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'],
  });

  const tvCtx = await browser.newContext({ viewport: { width: 1024, height: 768 } });
  await tvCtx.addInitScript(() => {
    window.__wsLog = [];
    const Orig = window.WebSocket;
    window.WebSocket = function (url, protocols) {
      const ws = protocols !== undefined ? new Orig(url, protocols) : new Orig(url);
      ws.addEventListener('message', (ev) => { window.__wsLog.push(String(ev.data)); });
      return ws;
    };
    window.WebSocket.prototype = Orig.prototype;
    window.WebSocket.OPEN = Orig.OPEN;
    window.WebSocket.CLOSED = Orig.CLOSED;
    window.WebSocket.CONNECTING = Orig.CONNECTING;
    window.WebSocket.CLOSING = Orig.CLOSING;
  });
  const playerCtx = await browser.newContext({ viewport: { width: 1024, height: 768 } });
  const tv = await tvCtx.newPage();
  const player = await playerCtx.newPage();
  tv.on('pageerror', (e) => console.log('tv pageerror', e.message));
  player.on('pageerror', (e) => console.log('player pageerror', e.message));

  const results = [];
  function check(cond, msg) {
    results.push({ ok: !!cond, msg });
    console.log(cond ? 'ok' : 'FAIL', msg);
  }

  const guest = wsClient();
  try {
    await tv.goto(BASE, { waitUntil: 'domcontentloaded' });
    await tv.bringToFront();
    await tv.waitForFunction(() => window.LobbyApp && window.GameNet, null, { timeout: 20000 });
    check(await tv.locator('#btnCreate').isVisible(), 'landing shows normal room create');
    check(await tv.locator('#btnCreateTv').isVisible(), 'landing shows TV public screen create');
    await tv.fill('#nickInput', '客廳電視');
    await tv.click('#btnCreateTv');
    await tv.click('#btnCreateTvGo');
    await tv.waitForSelector('#qrBox img, #qrBox table, #qrBox canvas', { timeout: 8000 });
    const code = (await tv.textContent('#roomCodeLabel')).trim();
    check(code.length === 4, 'TV lobby shows 4-char room code');
    const qrBox = await tv.locator('#qrBox').boundingBox();
    check(qrBox && qrBox.width >= 260, 'TV lobby shows a large QR code');
    check(await tv.locator('#btnStart').isVisible(), 'TV can start without taking a seat');
    const seats = await tv.locator('#seatList .seat').count();
    check(seats === 4, 'TV lobby shows 4 seats filling live');

    await player.goto(BASE + '/?room=' + code, { waitUntil: 'domcontentloaded' });
    await player.waitForFunction(() => window.LobbyApp && window.GameNet, null, { timeout: 20000 });
    await player.fill('#nickInput', '阿貓');
    await player.click('#btnJoinGo');
    await player.waitForSelector('#lobbyRoom:not([hidden])', { timeout: 8000 });

    await guest.ready();
    guest.send({ t: 'join', code, nickname: '阿兔' });
    await guest.waitFor((m) => m.t === 'seated');
    await tv.waitForFunction(() => {
      const lobby = window.__lobby && window.__lobby.lobby();
      return lobby && lobby.seats.filter((s) => s.occupied).length >= 2;
    }, null, { timeout: 8000 });
    check(true, 'TV lobby updates as family members join');

    await tv.click('#btnStart');
    await tv.waitForFunction(() => window.__mj && window.__mj.ready && window.__mj.spectator, null, { timeout: 60000 });
    await player.waitForFunction(() => window.__mj && window.__mj.myHand && window.__mj.myHand.length >= 16, null, { timeout: 30000 });
    await guest.waitFor((m) => m.t === 'state' && m.players && m.players[m.you] && m.players[m.you].hand, 15000);

    const tvInfo = await tv.evaluate(() => ({
      spectator: window.__mj.spectator,
      myHand: window.__mj.myHand,
      allHands: window.__mj.allHands,
      counts: window.__mj.view.players.map((p) => p.handCount),
      controls: getComputedStyle(document.querySelector('.uicol.right')).display,
      flip: getComputedStyle(document.querySelector('.uicol.left')).display,
    }));
    check(tvInfo.spectator, 'TV enters spectator table view');
    check(!tvInfo.myHand.length && tvInfo.allHands.every((h) => h == null), 'TV client has no concealed hand tile ids');
    check(tvInfo.counts.every((n) => n >= 16), 'TV sees all four hand counts');
    check(tvInfo.controls === 'none' && tvInfo.flip === 'none', 'TV hides player controls');
    const director0 = await tv.evaluate(() => ({
      bar: !document.getElementById('directorBar').hidden,
      mode: document.getElementById('btnDirectorMode').textContent,
      state: window.__mj.director,
      playerBar: null,
    }));
    const playerHasDirector = await player.evaluate(() => !document.getElementById('directorBar').hidden);
    check(director0.bar && director0.mode.indexOf('自動導播') >= 0 && director0.state && director0.state.mode === 'auto', 'TV defaults to automatic director camera');
    check(!playerHasDirector, 'player devices do not show the TV director controls');
    await tv.bringToFront();
    await tv.click('#btnDirectorCycle');
    const afterCycle = await tv.evaluate(() => window.GameDirector && window.GameDirector.getState().shot);
    check(afterCycle && afterCycle !== 'overhead', 'manual camera cycle changes the TV shot');
    await tv.click('#btnDirectorMode');
    const fixed = await tv.evaluate(() => ({
      mode: document.getElementById('btnDirectorMode').textContent,
      state: window.GameDirector && window.GameDirector.getState(),
      hands: window.__mj.allHands,
    }));
    check(fixed.mode.indexOf('固定全景') >= 0 && fixed.state.mode === 'fixed', 'TV can switch to a fixed panorama');
    check(fixed.hands.every((h) => h == null), 'camera changes still hide every concealed hand');
    await tv.click('#btnDirectorMode');

    const leaked = await tv.evaluate(() => {
      const logs = window.__wsLog || [];
      return logs.some((raw) => {
        let msg;
        try { msg = JSON.parse(raw); } catch (e) { return false; }
        if (msg.t === 'peek') return true;
        if (msg.t === 'state' && msg.players && msg.players.some((p) => Array.isArray(p.hand))) return true;
        if (msg.t === 'state' && msg.drawn != null) return true;
        return false;
      });
    });
    check(!leaked, 'TV WebSocket never received concealed hand tile ids');

    await player.waitForFunction(() => document.getElementById('btnMute').textContent.indexOf('🔇') >= 0, null, { timeout: 8000 });
    check(true, 'player device defaults to muted while TV is connected');
    const tvMute = await tv.evaluate(() => document.getElementById('btnMute').textContent);
    check(tvMute.indexOf('🔊') >= 0, 'TV public screen defaults to audio on');

    const playUntil = Date.now() + 20000;
    while (Date.now() < playUntil) {
      await actIfNeeded(guest);
      await player.evaluate(() => {
        const mj = window.__mj;
        if (!mj || !mj.view) return;
        if (mj.claim) {
          const pass = [...document.querySelectorAll('#actionBar .actbtn')].find((b) => b.textContent === '過');
          if (pass) pass.click();
          return;
        }
        if (mj.phase === 'discard' && mj.turn === mj.mySeat) {
          if (mj.awaitingDrawReveal) document.getElementById('btnDraw').click();
          else {
            window.GameApp.selectHand(0);
            document.getElementById('btnDiscard').click();
          }
        }
      });
      const rivers = await tv.evaluate(() => window.__mj && window.__mj.view && window.__mj.view.players.map((p) => p.discards.length));
      if (rivers && rivers.some((n) => n > 0)) break;
      await wait(220);
    }
    const rivers = await tv.evaluate(() => window.__mj.view.players.map((p) => p.discards.length));
    check(rivers.some((n) => n > 0), 'TV displays live discard rivers');

    let threw = false;
    for (let i = 0; i < 36 && !threw; i++) {
      const st = guest.last((m) => m.t === 'state' && m.players);
      if (st && st.claim) guest.send({ t: 'claim', action: { type: 'pass' } });
      else if (st && st.phase === 'discard' && st.turn === st.you) {
        const target = st.players.find((p) => p.seat !== st.you).seat;
        guest.send({ t: 'throw', target, tile: st.players[st.you].hand[0] });
        threw = true;
        break;
      }
      await player.evaluate(() => {
        const mj = window.__mj;
        if (!mj || !mj.view) return;
        if (mj.claim) {
          const pass = [...document.querySelectorAll('#actionBar .actbtn')].find((b) => b.textContent === '過');
          if (pass) pass.click();
          return;
        }
        if (mj.phase === 'discard' && mj.turn === mj.mySeat) {
          if (mj.awaitingDrawReveal) document.getElementById('btnDraw').click();
          else {
            window.GameApp.selectHand(0);
            document.getElementById('btnDiscard').click();
          }
        }
      });
      await wait(250);
    }
    await tv.bringToFront();
    if (threw) check(await waitWs(tv, 'throwFx', 15000), 'TV receives thrown-tile animation');
    check(threw, 'a human can throw a tile while the TV is broadcasting');

    const peekTarget = await player.evaluate(() => window.__mj.view.players.find((p) => p.seat !== window.__mj.mySeat).seat);
    await player.evaluate((seat) => GameNet.send({ t: 'peek', target: seat }), peekTarget);
    await tv.bringToFront();
    const sawPeek = await waitWs(tv, 'peekShow', 15000);
    if (!sawPeek) {
      console.log('peek dump', await tv.evaluate(() => ({
        types: (window.__wsLog || []).slice(-12).map((raw) => { try { return JSON.parse(raw).t; } catch (e) { return 'bad'; } }),
        mode: window.__mj && window.__mj.view && window.__mj.view.mode,
        hidden: document.hidden,
      })).catch((e) => String(e)));
    }
    check(sawPeek, 'TV shows peek notice without tile faces');
    const peekLeak = await tv.evaluate(() => (window.__wsLog || []).some((raw) => {
      try {
        const msg = JSON.parse(raw);
        return msg.t === 'peek' || (msg.t === 'peekShow' && msg.hand);
      } catch (e) { return false; }
    }));
    check(!peekLeak, 'TV peek notice never includes tile faces');

    guest.send({ t: 'flip' });
    await tv.bringToFront();
    await tv.waitForFunction(() => window.GameBrawl && window.GameBrawl.isActive(), null, { timeout: 30000 });
    await player.waitForFunction(() => window.GameBrawl && window.GameBrawl.isActive(), null, { timeout: 30000 });
    check(true, 'TV enters the brawl broadcast');
    const fightUntil = Date.now() + 30000;
    let tvFight = false;
    while (Date.now() < fightUntil) {
      const st = await tv.evaluate(() => window.GameBrawl && window.GameBrawl.getStage());
      const pst = await player.evaluate(() => window.GameBrawl && window.GameBrawl.getStage());
      if (st === 'fight' || st === 'ko' || pst === 'fight' || pst === 'ko') { tvFight = true; break; }
      await wait(120);
    }
    check(tvFight, 'TV brawl reaches the fight stage');
    const joyState = await Promise.all([
      tv.evaluate(() => getComputedStyle(document.getElementById('brawlJoy')).display),
      player.evaluate(() => getComputedStyle(document.getElementById('brawlJoy')).display),
    ]);
    check(joyState[0] === 'none', 'TV brawl hides the joystick');
    check(joyState[1] !== 'none', 'player device keeps its own brawl controls');

    const koSeat = await player.evaluate(() => window.__mj.mySeat);
    guest.send({ t: 'test', op: 'hp', target: koSeat, value: 0 });
    await tv.waitForFunction(() => window.GameBrawl && !window.GameBrawl.isActive(), null, { timeout: 30000 });
    await player.waitForFunction(() => window.__mj && window.__mj.injuries && window.__mj.injuries.some((n) => n > 0), null, { timeout: 30000 });
    const tvInj = await tv.evaluate(() => window.__mj.injuries);
    check(tvInj.some((n) => n > 0), 'TV returns to the table with injury visuals after KO');
    await tv.waitForFunction(() => document.getElementById('endModal').style.display === 'flex' && document.querySelectorAll('#endBody .rank-row').length === 4, null, { timeout: 15000 });
    const tvBoard = await tv.evaluate(() => document.getElementById('endBody').innerText);
    check(tvBoard.indexOf('本局結算與總資產排行榜') >= 0, 'TV shows the settlement leaderboard');
    check(tvBoard.indexOf('醫藥費') >= 0 && tvBoard.indexOf('傢俱賠償') >= 0, 'TV settlement lists medical and furniture fees');

    await tv.close();
    await wait(500);
    const afterUntil = Date.now() + 12000;
    let guestAlive = false;
    while (Date.now() < afterUntil) {
      const acted = await actIfNeeded(guest);
      await player.evaluate(() => {
        const mj = window.__mj;
        if (!mj || !mj.view || mj.brawlActive) return;
        if (mj.claim) {
          const pass = [...document.querySelectorAll('#actionBar .actbtn')].find((b) => b.textContent === '過');
          if (pass) pass.click();
          return;
        }
        if (mj.phase === 'discard' && mj.turn === mj.mySeat) {
          if (mj.awaitingDrawReveal) document.getElementById('btnDraw').click();
          else {
            window.GameApp.selectHand(0);
            document.getElementById('btnDiscard').click();
          }
        }
      }).catch(() => {});
      const guestState = guest.last((m) => m.t === 'state' && m.players);
      if (guestState && guestState.players[guestState.you] && guestState.players[guestState.you].hand && (acted || guestState.phase)) {
        guestAlive = true;
        if (acted) break;
      }
      await wait(200);
    }
    const guestState = guest.last((m) => m.t === 'state' && m.players);
    check(guestAlive && guestState && guestState.players[guestState.you].hand, 'TV disconnect does not interrupt the human players');
    const playerStill = await player.evaluate(() => window.__mj && window.__mj.view && window.__mj.myHand && window.__mj.myHand.length >= 1);
    check(playerStill, 'remaining player page keeps its own table view');

    const tv2 = await tvCtx.newPage();
    tv2.on('pageerror', (e) => console.log('tv2 pageerror', e.message));
    await tv2.goto(BASE + '/?room=' + code, { waitUntil: 'domcontentloaded' });
    await tv2.waitForFunction(() => window.__mj && window.__mj.ready && window.__mj.spectator, null, { timeout: 90000 });
    const resumed = await tv2.evaluate(() => ({
      spectator: window.__mj.spectator,
      hands: window.__mj.allHands,
    }));
    check(resumed.spectator && resumed.hands.every((h) => h == null), 'TV reconnect resumes the no-leak broadcast');

    await player.close();
    const watch = await browser.newPage({ viewport: { width: 1024, height: 768 } });
    watch.on('pageerror', (e) => console.log('watch pageerror', e.message));
    await watch.goto(BASE, { waitUntil: 'domcontentloaded' });
    await watch.waitForFunction(() => window.LobbyApp && window.GameNet, null, { timeout: 20000 });
    await watch.click('#btnJoin');
    await watch.fill('#joinCode', code);
    await watch.click('#btnWatchGo');
    try {
      await watch.waitForFunction(() => window.__mj && window.__mj.ready && window.__mj.spectator, null, { timeout: 90000 });
    } catch (err) {
      console.log('watch dump', await watch.evaluate(() => ({
        session: window.__lobby && window.__lobby.session(),
        mj: window.__mj || null,
        err: (document.getElementById('lobbyError') || {}).textContent,
        play: document.getElementById('playUi') && document.getElementById('playUi').hidden,
      })).catch((e) => String(e)));
      throw err;
    }
    check(true, 'mid-game TV watch join works');

    await tv2.screenshot({ path: '/tmp/hlmj-tv.png', timeout: 60000 }).catch((e) => console.log('tv screenshot', e.message));
    await player.screenshot({ path: '/tmp/hlmj-tv-player.png', timeout: 60000 }).catch((e) => console.log('player screenshot', e.message));
  } finally {
    try { guest.ws.close(); } catch (e) {}
    await browser.close();
    child.kill();
  }

  const failed = results.filter((r) => !r.ok);
  if (failed.length) {
    console.log('e2e tv failed', failed.length);
    process.exit(1);
  }
  console.log('e2e tv passed', results.length);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
