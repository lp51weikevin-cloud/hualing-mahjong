/* iPad Safari viewport lock: no input zoom, controls stay inside the visible area. */
'use strict';

const { spawn } = require('child_process');
const path = require('path');
const { chromium } = require('playwright');

const PORT = 19340 + Math.floor(Math.random() * 200);
const BASE = 'http://127.0.0.1:' + PORT;
const VIEWPORT = 'width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover';

function wait(ms) { return new Promise((r) => setTimeout(r, ms)); }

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

  const results = [];
  function check(cond, msg) {
    results.push({ ok: !!cond, msg });
    console.log(cond ? 'ok' : 'FAIL', msg);
  }

  function sizeWait(label) { return Number(String(label).split('x')[0]); }
  function sizeHeight(label) { return Number(String(label).split('x')[1]); }

  async function assertControls(page, label) {
    const report = await page.evaluate(() => {
      const vv = window.visualViewport;
      const width = vv ? vv.width : window.innerWidth;
      const height = vv ? vv.height : window.innerHeight;
      const left = vv ? vv.offsetLeft : 0;
      const top = vv ? vv.offsetTop : 0;
      const fields = [...document.querySelectorAll('input, select, textarea')].map((el) => ({
        id: el.id,
        size: parseFloat(getComputedStyle(el).fontSize),
      }));
      function box(id) {
        const el = document.getElementById(id);
        if (!el) return { id, missing: true };
        const style = getComputedStyle(el);
        const hidden = el.hidden || style.display === 'none' || style.visibility === 'hidden';
        const r = el.getBoundingClientRect();
        const inside = r.width > 8 && r.height > 8
          && r.left >= left - 1 && r.top >= top - 1
          && r.right <= left + width + 1 && r.bottom <= top + height + 1;
        return { id, hidden, inside, r: { l: r.left, t: r.top, r: r.right, b: r.bottom } };
      }
      const actionBar = document.getElementById('actionBar');
      const previous = actionBar.style.display;
      actionBar.style.display = 'flex';
      if (!actionBar.children.length) {
        actionBar.innerHTML = '<button class="actbtn">吃</button><button class="actbtn">碰</button><button class="actbtn">槓</button><button class="actbtn hu">胡</button>';
      }
      const controls = ['btnDraw', 'btnDiscard', 'btnFlip', 'btnPeek', 'btnMute', 'btnHelp'].map(box);
      const fullscreenBtn = box('btnFullscreen');
      const fullscreenSupported = !!(document.fullscreenEnabled || document.webkitFullscreenEnabled);
      controls.push(fullscreenSupported ? fullscreenBtn : Object.assign({}, fullscreenBtn, { hidden: false, inside: true, skipped: true }));
      const claims = [...actionBar.querySelectorAll('button')].map((el, i) => {
        const r = el.getBoundingClientRect();
        return {
          id: 'claim' + i,
          hidden: false,
          inside: r.width > 8 && r.height > 8 && r.left >= left - 1 && r.top >= top - 1 && r.right <= left + width + 1 && r.bottom <= top + height + 1,
        };
      });
      actionBar.style.display = previous;
      const meta = document.querySelector('meta[name="viewport"]');
      const body = getComputedStyle(document.body);
      const canvas = document.querySelector('#stage canvas');
      const canvasBox = canvas ? canvas.getBoundingClientRect() : null;
      const stageBox = document.getElementById('stage').getBoundingClientRect();
      return {
        meta: meta && meta.getAttribute('content'),
        appleCapable: document.querySelector('meta[name="apple-mobile-web-app-capable"]') && document.querySelector('meta[name="apple-mobile-web-app-capable"]').getAttribute('content'),
        appleBar: document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]') && document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]').getAttribute('content'),
        mobileCapable: document.querySelector('meta[name="mobile-web-app-capable"]') && document.querySelector('meta[name="mobile-web-app-capable"]').getAttribute('content'),
        canvasBox,
        stageBox,
        bodyLeft: body.left,
        bodyTop: body.top,
        scrollX: window.scrollX,
        scrollY: window.scrollY,
        fields,
        controls,
        claims,
        scale: vv ? vv.scale : 1,
        bodyOverflow: body.overflow,
        bodyPosition: body.position,
        stageTouch: getComputedStyle(document.getElementById('stage')).touchAction,
        drawTouch: getComputedStyle(document.getElementById('btnDraw')).touchAction,
        width,
        height,
      };
    });
    check(report.meta === VIEWPORT, label + ' viewport meta locks scale');
    check(report.fields.length >= 4 && report.fields.every((f) => f.size >= 16), label + ' inputs are at least 16px');
    check(report.scale === 1, label + ' visual viewport scale stays 1');
    check(report.bodyPosition === 'fixed' && report.bodyOverflow === 'hidden', label + ' page is locked to the viewport');
    check(report.appleCapable === 'yes' && report.mobileCapable === 'yes' && report.appleBar === 'black-translucent', label + ' home-screen fullscreen meta tags are present');
    check(report.scrollX === 0 && report.scrollY === 0, label + ' page stays scrolled to the origin');
    check(report.bodyLeft === '0px' && report.bodyTop === '0px', label + ' body is not shifted by viewport offsets');
    check(report.canvasBox && Math.abs(report.canvasBox.left) <= 1 && Math.abs(report.canvasBox.top) <= 1 && Math.abs(report.canvasBox.width - sizeWait(label)) <= 2 && Math.abs(report.canvasBox.height - sizeHeight(label)) <= 2, label + ' canvas fills the window without offset');
    check(report.stageBox && Math.abs(report.stageBox.width - sizeWait(label)) <= 2 && Math.abs(report.stageBox.height - sizeHeight(label)) <= 2, label + ' stage fills the window');
    check(report.stageTouch === 'none', label + ' table canvas disables browser zoom gestures');
    check(report.drawTouch === 'manipulation', label + ' action buttons use touch-action manipulation');
    for (const item of report.controls.concat(report.claims)) {
      check(!item.hidden && item.inside, label + ' ' + item.id + ' stays inside the visible area');
    }
  }

  try {
    for (const size of [{ width: 1024, height: 768 }, { width: 1180, height: 820 }]) {
      const page = await browser.newPage({ viewport: size, isMobile: true, hasTouch: true });
      page.on('pageerror', (e) => console.log('pageerror', e.message));
      await page.goto(BASE, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => window.LobbyApp && window.GameViewport, null, { timeout: 20000 });
      await page.fill('#nickInput', '小綾');
      await page.click('#btnSolo');
      await page.waitForFunction(() => window.__mj && window.__mj.myHand && window.__mj.myHand.length >= 16, null, { timeout: 60000 });
      const focused = await page.evaluate(() => document.activeElement && document.activeElement.id);
      check(!focused || focused === 'body', size.width + 'x' + size.height + ' start blurs the nickname field');
      await assertControls(page, size.width + 'x' + size.height);

      await page.evaluate(() => GameNet.send({ t: 'test', op: 'forceSettle' }));
      await page.waitForFunction(() => document.getElementById('endModal').style.display === 'flex' && document.querySelectorAll('#endBody .rank-row').length === 4, null, { timeout: 15000 });
      const board = await page.evaluate(() => {
        const vv = window.visualViewport;
        const width = vv ? vv.width : window.innerWidth;
        const height = vv ? vv.height : window.innerHeight;
        const modal = document.getElementById('endModal').getBoundingClientRect();
        const next = document.getElementById('endNext').getBoundingClientRect();
        const body = document.getElementById('endBody');
        const card = document.querySelector('#endModal .mcard').getBoundingClientRect();
        return {
          rows: document.querySelectorAll('#endBody .rank-row').length,
          text: body.innerText,
          canScroll: body.scrollHeight >= body.clientHeight,
          overflow: getComputedStyle(body).overflowY,
          cardInside: card.left >= -1 && card.top >= -1 && card.right <= width + 1 && card.bottom <= height + 1,
          nextInside: next.left >= -1 && next.top >= -1 && next.right <= width + 1 && next.bottom <= height + 1 && next.height > 8,
          modalShown: modal.width > 8,
        };
      });
      check(board.rows === 4, size.width + 'x' + size.height + ' settlement lists four characters');
      check(board.text.indexOf('本局結算與總資產排行榜') >= 0, size.width + 'x' + size.height + ' settlement title is visible');
      check(board.text.indexOf('負債') >= 0 || board.text.indexOf('破產') >= 0, size.width + 'x' + size.height + ' debt tag is visible');
      check(board.overflow === 'auto' || board.overflow === 'scroll', size.width + 'x' + size.height + ' settlement body can scroll');
      check(board.cardInside && board.nextInside && board.modalShown, size.width + 'x' + size.height + ' settlement card and next button stay inside the screen');
      await page.click('#endNext');
      await page.waitForFunction(() => window.__mj && window.__mj.phase !== 'over' && window.__mj.myHand && window.__mj.myHand.length >= 16, null, { timeout: 20000 });

      await page.click('#btnFlip');
      await page.waitForFunction(() => window.GameBrawl && window.GameBrawl.isActive() && window.GameBrawl.getStage() === 'fight', null, { timeout: 20000 });
      await wait(200);
      const brawl = await page.evaluate(() => {
        const vv = window.visualViewport;
        const width = vv ? vv.width : window.innerWidth;
        const height = vv ? vv.height : window.innerHeight;
        return ['brawlPunch', 'brawlGrab', 'brawlJoy', 'brawlBackBtn'].map((id) => {
          const el = document.getElementById(id);
          const r = el.getBoundingClientRect();
          const style = getComputedStyle(el);
          return {
            id,
            shown: style.display !== 'none' && r.width > 8 && r.height > 8,
            inside: r.left >= -1 && r.top >= -1 && r.right <= width + 1 && r.bottom <= height + 1,
          };
        });
      });
      for (const item of brawl) check(item.shown && item.inside, size.width + 'x' + size.height + ' ' + item.id + ' stays inside the visible area');
      await page.screenshot({ path: '/tmp/hlmj-viewport-' + size.width + '.png', timeout: 60000 }).catch(() => {});
      await page.close();
    }
  } finally {
    await browser.close();
    child.kill();
  }

  const failed = results.filter((r) => !r.ok);
  if (failed.length) {
    console.log('e2e viewport failed', failed.length);
    process.exit(1);
  }
  console.log('e2e viewport passed', results.length);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
