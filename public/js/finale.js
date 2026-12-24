/* End-of-hand announcement: who won, with what, for how much. Then the ranking opens. */
window.GameFinale = (function () {
  'use strict';
  const E = window.MahjongEngine;
  const quick = !!navigator.webdriver;
  let root = null, timers = [], done = null;

  const face = (t) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(MahjongTiles.tileSVG(t));
  const later = (fn, ms) => timers.push(setTimeout(fn, ms));
  function el(cls, text, parent) {
    const n = document.createElement('div');
    n.className = cls;
    if (text != null) n.textContent = text;
    if (parent) parent.appendChild(n);
    return n;
  }
  const nameOf = (p) => p.nickname || p.charName;
  const money = (n) => (n < 0 ? '-$' : '+$') + Math.abs(n).toLocaleString('en-US');

  function person(p, pose, cls, parent) {
    const box = el('fn-who ' + cls, null, parent);
    const img = document.createElement('img');
    img.alt = ''; img.src = GameChars.spriteUrl(p.kind, pose);
    box.appendChild(img);
    return box;
  }

  function confetti(parent) {
    const colors = ['#ffd24a', '#e4422e', '#2fbf7f', '#4aa3e8', '#fff3cf'];
    for (let i = 0; i < 42; i++) {
      const c = el('fn-bit', null, parent);
      c.style.left = (i * 37 % 100) + '%';
      c.style.background = colors[i % 5];
      c.style.animationDelay = (i % 14) * 0.13 + 's';
      c.style.animationDuration = 2.1 + (i % 7) * 0.24 + 's';
    }
  }

  // Count from 0 up to n, then leave the exact figure.
  function countUp(node, n, from, dur, write) {
    write(0);
    for (let i = 1; i <= 16; i++) later(() => write(Math.round(n * i / 16)), from + dur * i / 16);
  }

  function win(view) {
    const r = view.result, w = view.players[r.winner];
    const self = r.winType === 'tsumo';
    root.classList.add('win');
    el('fn-rays', null, root);
    confetti(root);
    const main = el('fn-main', null, root);
    const left = el('fn-left', null, main);
    person(w, 'normal', 'hero', left);
    el('fn-name', nameOf(w), left);

    const right = el('fn-right', null, main);
    el('fn-title', self ? '自摸' : '胡牌', right);
    const by = r.discarder != null && r.discarder >= 0 ? view.players[r.discarder] : null;
    const tile = r.winTile != null ? E.tileName(r.winTile) : '';
    el('fn-sub', self ? '自己摸到 ' + tile + '，三家都要付！' : (by ? nameOf(by) + ' 放槍 ' + tile : '胡 ' + tile), right);

    const row = el('fn-tiles', null, right);
    const hand = (r.concealed || []).slice();
    const at = hand.lastIndexOf(r.winTile);
    if (at >= 0) hand.splice(at, 1);
    const groups = (w.melds || []).map((m) => m.tiles.filter((t) => t >= 0)).concat([hand]);
    let i = 0;
    const put = (t, parent, cls) => {
      const img = document.createElement('img');
      img.alt = E.tileName(t); img.src = face(t); if (cls) img.className = cls;
      img.style.animationDelay = 0.75 + i++ * 0.055 + 's';
      parent.appendChild(img);
    };
    groups.forEach((g) => { const s = el('fn-set', null, row); g.forEach((t) => put(t, s)); });
    if (at >= 0) put(r.winTile, el('fn-set', null, row), 'hit');

    const chips = el('fn-tais', null, right);
    const items = r.items || [];
    const t0 = 0.75 + i * 0.055 + 0.25;
    items.forEach((it, k) => {
      const c = el('fn-chip', it.name + (it.tai ? ' +' + it.tai + '台' : ''), chips);
      c.style.animationDelay = t0 + k * 0.2 + 's';
    });
    const t1 = t0 + items.length * 0.2 + 0.1;
    const sum = el('fn-sum', null, right);
    sum.style.animationDelay = t1 + 's';
    const tai = el('fn-tai', null, sum), pay = el('fn-pay', null, sum);
    const mine = view.settlement && view.settlement.rows.find((x) => x.seat === r.winner);
    tai.textContent = '共 ' + r.tai + ' 台';
    if (mine && mine.mahjong) countUp(pay, mine.mahjong, t1 * 1000 + 100, 600, (n) => { pay.textContent = money(n); });
    if (by) {
      const loser = person(by, 'hit', 'loser', root);
      el('fn-tag', '放槍', loser);
    }
    GameAudio.win();
    return Math.round((t1 + 2.3) * 1000);
  }

  function plain(view, title, sub, pose) {
    root.classList.add('plain');
    const main = el('fn-main col', null, root);
    const row = el('fn-row', null, main);
    view.players.forEach((p, k) => {
      const hurt = (p.injury | 0) > 0;
      const box = person(p, pose || (hurt ? 'battered' : 'normal'), 'small', row);
      box.style.animationDelay = k * 0.12 + 's';
      el('fn-name', nameOf(p), box);
    });
    el('fn-title', title, main);
    el('fn-sub', sub, main);
    GameAudio.shuffle();
    return 3000;
  }

  function finish() {
    if (!root) return;
    const cb = done;
    stop();
    if (cb) cb();
  }
  function stop() {
    timers.forEach(clearTimeout); timers = [];
    if (root) root.remove();
    root = null; done = null;
  }

  function play(view, onDone) {
    stop();
    const r = view.result;
    if (!r) { onDone(); return; }
    root = el('', null, document.body);
    root.id = 'finale';
    done = onDone;
    let ms;
    if (r.type === 'win') ms = win(view);
    else if (r.interrupted) ms = plain(view, '亂鬥結束', '這局不算，來看看誰要付醫藥費！');
    else ms = plain(view, '流局', '牌摸完了，沒有人胡牌');
    el('fn-skip', '點一下看排行榜', root);
    root.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); finish(); });
    later(finish, quick ? 500 : ms);
  }

  return { play, stop, active: () => !!root };
})();
