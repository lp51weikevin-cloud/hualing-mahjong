/* Two-tablet multiplayer flow at 1024x768. */
'use strict';

const { spawn } = require('child_process');
const path = require('path');
const { chromium } = require('playwright');

const PORT = 19090 + Math.floor(Math.random() * 200);
const BASE = 'http://127.0.0.1:' + PORT;

function wait(ms) { return new Promise((r) => setTimeout(r, ms)); }

async function waitReady(page) {
  await page.waitForFunction(() => window.__mj && window.__mj.ready, null, { timeout: 60000 });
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
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
  });

  const hostCtx = await browser.newContext({ viewport: { width: 1024, height: 768 } });
  const guestCtx = await browser.newContext({ viewport: { width: 1024, height: 768 } });
  const host = await hostCtx.newPage();
  const guest = await guestCtx.newPage();
  host.on('pageerror', (e) => console.log('host pageerror', e.message));
  guest.on('pageerror', (e) => console.log('guest pageerror', e.message));

  const results = [];
  function check(cond, msg) {
    results.push({ ok: !!cond, msg });
    console.log(cond ? 'ok' : 'FAIL', msg);
  }

  try {
    await host.goto(BASE, { waitUntil: 'domcontentloaded' });
    await host.waitForFunction(() => window.LobbyApp && window.GameNet, null, { timeout: 20000 });
    await host.fill('#nickInput', '主持人');
    await host.click('#btnCreate');
    await host.click('#btnCreateGo');
    await host.waitForSelector('#qrBox img, #qrBox table, #qrBox canvas', { timeout: 8000 });
    const code = (await host.textContent('#roomCodeLabel')).trim();
    check(code.length === 4, 'host sees 4-char room code');
    const qrVisible = await host.locator('#qrBox').isVisible();
    check(qrVisible, 'host lobby shows QR code');

    await guest.goto(BASE + '/?room=' + code, { waitUntil: 'domcontentloaded' });
    await guest.waitForFunction(() => window.LobbyApp && window.GameNet, null, { timeout: 20000 });
    await guest.fill('#nickInput', '客人');
    await guest.click('#btnJoinGo');
    await guest.waitForSelector('#lobbyRoom:not([hidden])', { timeout: 8000 });
    check(true, 'guest joined via room URL');

    await host.click('#btnStart');
    await waitReady(host);
    await waitReady(guest);
    try {
      await host.waitForFunction(() => window.__mj && window.__mj.myHand && window.__mj.myHand.length >= 16, null, { timeout: 20000 });
      await guest.waitForFunction(() => window.__mj && window.__mj.myHand && window.__mj.myHand.length >= 16, null, { timeout: 20000 });
    } catch (err) {
      console.log('host dump', await host.evaluate(() => ({ mj: window.__mj, lobby: document.getElementById('lobby').hidden, err: document.getElementById('lobbyError').textContent })));
      console.log('guest dump', await guest.evaluate(() => ({ mj: window.__mj, lobby: document.getElementById('lobby').hidden, err: document.getElementById('lobbyError').textContent })));
      throw err;
    }

    const hostInfo = await host.evaluate(() => ({
      hand: window.__mj.myHand,
      opp: window.__mj.opponentHands,
      counts: window.__mj.opponentHandCounts,
      seat: window.__mj.mySeat,
    }));
    const guestInfo = await guest.evaluate(() => ({
      hand: window.__mj.myHand,
      opp: window.__mj.opponentHands,
      counts: window.__mj.opponentHandCounts,
      seat: window.__mj.mySeat,
    }));
    check(hostInfo.hand.length >= 16, 'host sees own tiles');
    check(guestInfo.hand.length >= 16, 'guest sees own tiles');
    check(hostInfo.opp.every((h) => h == null), 'host client has no opponent tile ids');
    check(guestInfo.opp.every((h) => h == null), 'guest client has no opponent tile ids');
    check(hostInfo.counts.every((n) => n >= 16), 'host sees opponent tile counts');
    check(hostInfo.seat !== guestInfo.seat, 'two humans sit in different seats');

    // Play a few turns: whoever must draw or discard does so.
    let sawClaim = false;
    let threw = false;
    const claimDeadline = Date.now() + 50000;
    let steps = 0;
    while (Date.now() < claimDeadline && (!sawClaim || steps < 8)) {
      steps++;
      for (const page of [host, guest]) {
        const acted = await page.evaluate(() => {
          const mj = window.__mj;
          if (!mj || !mj.view) return { acted: false };
          if (mj.claim) {
            const bar = document.getElementById('actionBar');
            const highlighted = !!(mj.claimHighlight && bar && getComputedStyle(bar).display !== 'none' && bar.querySelector('.actbtn') && document.getElementById('claimTargetTile'));
            return { acted: false, claim: highlighted, rawClaim: true };
          }
          if (mj.phase === 'discard' && mj.turn === mj.mySeat) {
            if (mj.awaitingDrawReveal) { document.getElementById('btnDraw').click(); return { acted: true }; }
            window.GameApp.selectHand(0);
            document.getElementById('btnDiscard').click();
            return { acted: true };
          }
          return { acted: false };
        });
        if (acted.rawClaim && !acted.claim) {
          console.log('claim seen without highlight', await page.evaluate(() => ({
            claim: window.__mj && window.__mj.claim,
            highlight: window.__mj && window.__mj.claimHighlight,
            bar: document.getElementById('actionBar') && document.getElementById('actionBar').innerHTML.slice(0, 180),
          })));
        }
        if (acted.claim) {
          sawClaim = true;
          await page.evaluate(() => {
            const pass = [...document.querySelectorAll('#actionBar .actbtn')].find((b) => b.textContent === '過');
            if (pass) pass.click();
          });
        } else if (acted.rawClaim) {
          await page.evaluate(() => {
            const pass = [...document.querySelectorAll('#actionBar .actbtn')].find((b) => b.textContent === '過');
            if (pass) pass.click();
          });
        }
        if (acted.acted) await wait(180);
      }
      await wait(220);
    }
    const rivers = await host.evaluate(() => window.__mj.view.players.map((p) => p.discards.length));
    check(rivers.some((n) => n > 0), 'discards appear after several turns');
    check(sawClaim, 'claim highlight appears when a discard can be claimed');

    for (let step = 0; step < 16 && !threw; step++) {
      for (const page of [host, guest]) {
        const did = await page.evaluate(() => {
          const mj = window.__mj;
          if (!mj || !mj.view) return false;
          if (mj.claim) {
            const pass = [...document.querySelectorAll('#actionBar .actbtn')].find((b) => b.textContent === '過');
            if (pass) pass.click();
            return true;
          }
          if (mj.phase === 'discard' && mj.turn === mj.mySeat) {
            if (mj.awaitingDrawReveal) { document.getElementById('btnDraw').click(); return true; }
            const target = mj.view.players.find((p) => p.seat !== mj.mySeat);
            GameNet.send({ t: 'throw', target: target.seat, tile: mj.myHand[0] });
            return 'throw';
          }
          return false;
        });
        if (did === 'throw') { threw = true; break; }
        if (did) await wait(220);
      }
      await wait(280);
    }
    check(threw, 'selected tile can be thrown at an opponent');
    check(await host.locator('#btnFlip').isVisible(), 'flip button visible');
    check(await host.locator('#btnPeek').isVisible(), 'peek button visible');

    await host.evaluate(() => {
      const end = document.getElementById('endModal');
      if (end) end.style.display = 'none';
      GameNet.send({ t: 'flip' });
    });
    try {
      await host.waitForFunction(() => window.GameBrawl && window.GameBrawl.isActive(), null, { timeout: 30000 });
      await guest.waitForFunction(() => window.GameBrawl && window.GameBrawl.isActive(), null, { timeout: 30000 });
    } catch (err) {
      console.log('flip dump host', await host.evaluate(() => ({
        active: window.GameBrawl && window.GameBrawl.isActive(),
        phase: window.__mj && window.__mj.phase,
        play: document.getElementById('playUi').hidden,
      })));
      throw err;
    }
    check(true, 'both clients enter brawl after 翻桌');

    const stageLog = [];
    const fightDeadline = Date.now() + 20000;
    let sawFight = false;
    while (Date.now() < fightDeadline) {
      const st = await host.evaluate(() => ({
        active: !!(window.GameBrawl && window.GameBrawl.isActive()),
        stage: window.GameBrawl ? window.GameBrawl.getStage() : null,
        hp: window.GameBrawl ? window.GameBrawl.getMyHp() : null,
      }));
      stageLog.push(st.stage + ':' + st.active + ':' + st.hp);
      if (st.stage === 'fight' || st.stage === 'ko') { sawFight = true; break; }
      await wait(120);
    }
    if (!sawFight) {
      console.log('brawl dump', stageLog.slice(-12), await host.evaluate(() => ({
        active: window.GameBrawl && window.GameBrawl.isActive(),
        stage: window.GameBrawl && window.GameBrawl.getStage(),
        mj: window.__mj && { brawlActive: window.__mj.brawlActive, brawlStage: window.__mj.brawlStage, phase: window.__mj.phase },
      })));
      throw new Error('brawl never reached fight');
    }
    const beforeMove = await host.evaluate(() => window.GameBrawl.getMyPos());
    const joy = await host.locator('#brawlJoy').boundingBox();
    if (joy) {
      await host.mouse.move(joy.x + joy.width / 2, joy.y + joy.height / 2);
      await host.mouse.down();
      await host.mouse.move(joy.x + joy.width / 2 + 36, joy.y + joy.height / 2 - 10);
      await wait(800);
      await host.mouse.up();
    }
    await host.evaluate(() => GameNet.send({ t: 'brawlInput', grab: true }));
    await wait(400);
    const afterMove = await host.evaluate(() => ({
      pos: window.GameBrawl.getMyPos(),
      props: window.GameBrawl.getProps(),
      hp: window.GameBrawl.getMyHp(),
    }));
    const moved = beforeMove && afterMove.pos && (Math.hypot(afterMove.pos.x - beforeMove.x, afterMove.pos.z - beforeMove.z) > 0.05 || afterMove.pos.walking);
    check(!!moved, 'brawl joystick input moves the player');
    check(afterMove.hp != null, 'brawl HP is synced to host');
    check(afterMove.props.length > 0, 'brawl props are synced for pickup and throw');

    const koSeat = await host.evaluate(() => window.__mj.mySeat);
    await host.evaluate((seat) => GameNet.send({ t: 'test', op: 'hp', target: seat, value: 0 }), koSeat);
    await host.waitForFunction(() => window.GameBrawl && !window.GameBrawl.isActive(), null, { timeout: 30000 });
    await guest.waitForFunction(() => window.GameBrawl && !window.GameBrawl.isActive(), null, { timeout: 30000 });
    await host.waitForFunction(() => window.__mj && window.__mj.injuries && window.__mj.injuries.some((n) => n > 0), null, { timeout: 30000 });
    const injHost = await host.evaluate(() => window.__mj.injuries);
    const injGuest = await guest.evaluate(() => window.__mj.injuries);
    check(JSON.stringify(injHost) === JSON.stringify(injGuest), 'injury tiers match on both clients');
    check(injHost.some((n) => n > 0), 'KO returns players to table with injury visuals');
    await host.waitForFunction(() => window.__mj && window.__mj.injuryBadge, null, { timeout: 15000 });
    const badge = await host.evaluate(() => window.__mj.injuryBadge);
    check(badge && badge.top > 768 * 0.55, 'injury badge stays on the bottom edge, away from opponent faces');
    await host.waitForFunction(() => document.getElementById('endModal').style.display === 'flex' && document.querySelectorAll('#endBody .rank-row').length === 4, null, { timeout: 15000 });
    const settleUi = await host.evaluate(() => ({
      title: document.querySelector('#endBody .end-head') && document.querySelector('#endBody .end-head').textContent,
      rows: document.querySelectorAll('#endBody .rank-row').length,
      text: document.getElementById('endBody').innerText,
      next: document.getElementById('endNext').getBoundingClientRect(),
      assets: window.__mj.view && window.__mj.view.assets,
      debt: window.__mj.view && window.__mj.view.settlement && window.__mj.view.settlement.rows.some((r) => r.debt),
    }));
    check(settleUi.title === '本局結算與總資產排行榜', 'hand end shows the settlement leaderboard');
    check(settleUi.rows === 4, 'settlement lists all four characters');
    check(settleUi.text.indexOf('醫藥費') >= 0 && settleUi.text.indexOf('傢俱賠償') >= 0, 'settlement shows medical and furniture lines');
    check(settleUi.debt && (settleUi.text.indexOf('負債') >= 0 || settleUi.text.indexOf('破產') >= 0), 'a negative balance shows a debt tag');
    check(settleUi.next.top >= 0 && settleUi.next.bottom <= 768 && settleUi.next.height > 8, 'next-hand button stays on the 1024x768 screen');
    check(settleUi.assets && settleUi.assets.some((n) => n < 0), 'brawl fees can push assets into debt');

    const guestSeat = await guest.evaluate(() => window.__mj.mySeat);
    await guest.close();
    await wait(3600);
    const hostStill = await host.evaluate(() => window.__mj && window.__mj.view && window.__mj.view.players);
    check(hostStill && hostStill.some((p) => p.ai), 'disconnected seat is taken over by AI');

    const guest2 = await guestCtx.newPage();
    guest2.on('pageerror', (e) => console.log('guest2 pageerror', e.message));
    await guest2.goto(BASE + '/?room=' + code, { waitUntil: 'domcontentloaded' });
    try {
      await guest2.waitForFunction(() => window.LobbyApp && window.GameNet, null, { timeout: 90000 });
      await guest2.waitForFunction(() => window.__mj && window.__mj.ready && window.__mj.myHand && window.__mj.myHand.length >= 1, null, { timeout: 90000 });
    } catch (err) {
      console.log('reconnect dump', await guest2.evaluate(() => ({
        lobby: !!window.LobbyApp,
        mj: window.__mj || null,
        err: (document.getElementById('lobbyError') || {}).textContent,
        play: document.getElementById('playUi') && document.getElementById('playUi').hidden,
        stored: localStorage.getItem('hlmj.session'),
      })).catch((e) => String(e)));
      throw err;
    }
    const reclaimed = await guest2.evaluate(() => window.__mj.mySeat);
    check(reclaimed === guestSeat, 'reconnect reclaims the same seat');

    await host.screenshot({ path: '/tmp/hlmj-host.png', timeout: 60000 }).catch((e) => console.log('host screenshot', e.message));
    await guest2.screenshot({ path: '/tmp/hlmj-guest.png', timeout: 60000 }).catch((e) => console.log('guest screenshot', e.message));
  } finally {
    await browser.close();
    child.kill();
  }

  const failed = results.filter((r) => !r.ok);
  if (failed.length) {
    console.log('e2e failed', failed.length);
    process.exit(1);
  }
  console.log('e2e passed', results.length);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
