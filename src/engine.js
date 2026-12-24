/* ============================================================
 * 花綾麻將亂鬥 v3 — 規則引擎（純邏輯，不碰 DOM）
 * 之後接多人時，這一段可以直接放到伺服器當權威邏輯。
 * 牌的編號：0-8 一萬~九萬、9-17 一筒~九筒、18-26 一索~九索、
 *           27-30 東南西北、31-33 中發白、34-41 春夏秋冬梅蘭竹菊
 * ============================================================ */
(function (root) {
  'use strict';

  const NUM_CN = ['一', '二', '三', '四', '五', '六', '七', '八', '九'];
  const HONOR_NAMES = ['東', '南', '西', '北', '中', '發', '白'];
  const FLOWER_NAMES = ['春', '夏', '秋', '冬', '梅', '蘭', '竹', '菊'];
  const WIND_NAMES = ['東', '南', '西', '北'];
  const DEAD_WALL = 16;

  function tileName(t) {
    if (t < 9) return NUM_CN[t] + '萬';
    if (t < 18) return NUM_CN[t - 9] + '筒';
    if (t < 27) return NUM_CN[t - 18] + '索';
    if (t < 34) return HONOR_NAMES[t - 27];
    return FLOWER_NAMES[t - 34];
  }
  const isFlower = t => t >= 34;
  const isHonor = t => t >= 27 && t < 34;
  const suitOf = t => (t < 27 ? Math.floor(t / 9) : 3);
  const rankOf = t => (t < 27 ? t % 9 : -1);

  function buildDeck() {
    const d = [];
    for (let t = 0; t < 34; t++) for (let i = 0; i < 4; i++) d.push(t);
    for (let f = 34; f < 42; f++) d.push(f);
    return d;
  }
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function shuffle(arr, rng) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  const sortTiles = arr => arr.slice().sort((a, b) => a - b);
  function toCounts(tiles) {
    const c = new Array(34).fill(0);
    for (const t of tiles) if (t < 34) c[t]++;
    return c;
  }
  const sum = a => a.reduce((x, y) => x + y, 0);

  /* ---------------- 胡牌判斷：五組 + 一對 ---------------- */
  function canFormMelds(c, need) {
    if (need === 0) return sum(c) === 0;
    let i = 0;
    while (i < 34 && c[i] === 0) i++;
    if (i === 34) return false;
    if (c[i] >= 3) {
      c[i] -= 3;
      const ok = canFormMelds(c, need - 1);
      c[i] += 3;
      if (ok) return true;
    }
    if (i < 27 && i % 9 <= 6 && c[i + 1] > 0 && c[i + 2] > 0) {
      c[i]--; c[i + 1]--; c[i + 2]--;
      const ok = canFormMelds(c, need - 1);
      c[i]++; c[i + 1]++; c[i + 2]++;
      if (ok) return true;
    }
    return false;
  }
  function isWinningHand(concealed, meldCount) {
    const need = 5 - (meldCount || 0);
    if (concealed.length !== need * 3 + 2) return false;
    const c = toCounts(concealed);
    for (let i = 0; i < 34; i++) {
      if (c[i] >= 2) {
        c[i] -= 2;
        const ok = canFormMelds(c, need);
        c[i] += 2;
        if (ok) return true;
      }
    }
    return false;
  }

  /* ---------------- 向聽數（台灣十六張：五組一對） ---------------- */
  // 每個花色：由左到右遞迴拆解，記憶化 (位置, 剩餘張數)，回傳所有可行的 [面子, 搭子, 對子候選] 組合
  const suitMemo = new Map();
  function suitOptions(arr) {
    const memo = new Map();
    const go = (i) => {
      while (i < 9 && arr[i] === 0) i++;
      if (i >= 9) return [[0, 0, 0]];
      const key = i + '|' + arr.join('');
      const hit = memo.get(key);
      if (hit) return hit;
      const out = [];
      const branch = (dm, dt, dp, ni) => { for (const r of go(ni)) out.push([r[0] + dm, r[1] + dt, r[2] + dp]); };
      if (arr[i] >= 3) { arr[i] -= 3; branch(1, 0, 0, i); arr[i] += 3; }
      if (i <= 6 && arr[i + 1] && arr[i + 2]) { arr[i]--; arr[i + 1]--; arr[i + 2]--; branch(1, 0, 0, i); arr[i]++; arr[i + 1]++; arr[i + 2]++; }
      if (arr[i] >= 2) {
        arr[i] -= 2; branch(0, 0, 1, i); arr[i] += 2;
        arr[i] -= 2; branch(0, 1, 0, i); arr[i] += 2;
      }
      if (i <= 7 && arr[i + 1]) { arr[i]--; arr[i + 1]--; branch(0, 1, 0, i); arr[i]++; arr[i + 1]++; }
      if (i <= 6 && arr[i + 2]) { arr[i]--; arr[i + 2]--; branch(0, 1, 0, i); arr[i]++; arr[i + 2]++; }
      arr[i]--; branch(0, 0, 0, i); arr[i]++;
      const seen = new Set(); const u = [];
      for (const d of out) { const k = d[0] * 1000 + d[1] * 40 + d[2]; if (!seen.has(k)) { seen.add(k); u.push(d); } }
      memo.set(key, u);
      return u;
    };
    return go(0);
  }
  function computeDistances(c) {
    const res = [];
    for (let s = 0; s < 3; s++) {
      const key = c.slice(s * 9, s * 9 + 9).join('');
      let v = suitMemo.get(key);
      if (!v) { v = suitOptions(c.slice(s * 9, s * 9 + 9)); suitMemo.set(key, v); }
      res.push(v);
    }
    return res;
  }
  const suitCache = new Map();
  const shantenCache = new Map();
  function shantenFromCounts(c, meldCount) {
    const ck = c.join('') + '|' + (meldCount || 0);
    if (shantenCache.has(ck)) return shantenCache.get(ck);
    const target = 5 - (meldCount || 0);
    const dist = computeDistances(c);
    let best = 99;
    // 逐段合併：把各花色與字牌的 (面子, 搭子, 對子) 組合以 DP 合併，並去掉被支配的組合，避免笛卡兒積爆炸
    const dom = (a, b) => a[0] >= b[0] && a[1] >= b[1] && a[2] >= b[2];
    const prune = (list) => {
      const seen = new Set(); const u = [];
      for (const d of list) { const k = d[0] * 1000 + d[1] * 40 + d[2]; if (!seen.has(k)) { seen.add(k); u.push(d); } }
      return u.filter(a => !u.some(b => b !== a && dom(b, a) && (b[0] > a[0] || b[1] > a[1] || b[2] > a[2])));
    };
    let cur = [[0, 0, 0]];
    for (let sIdx = 0; sIdx < 3; sIdx++) {
      const key = c.slice(sIdx * 9, sIdx * 9 + 9).join('');
      let sd = suitCache.get(key);
      if (!sd) { sd = prune(dist[sIdx]); suitCache.set(key, sd); }
      const next = [];
      for (const a of cur) for (const d of sd) next.push([a[0] + d[0], a[1] + d[1], a[2] + d[2]]);
      cur = prune(next);
    }
    const honOpts = [];
    const recH = (h, m, t, p) => {
      if (h === 7) { honOpts.push([m, t, p]); return; }
      const n = c[27 + h];
      if (n >= 3) recH(h + 1, m + 1, t, p);
      if (n >= 2) { recH(h + 1, m, t, p + 1); recH(h + 1, m, t + 1, p); }
      recH(h + 1, m, t, p);
    };
    recH(0, 0, 0, 0);
    const hon = prune(honOpts);
    for (const a of cur) for (const h of hon) {
      const M = a[0] + h[0], T = a[1] + h[1], P = a[2] + h[2];
      for (let hu = 0; hu <= 1; hu++) {
        if (hu && P < 1) continue;
        const mm = Math.min(M, target);
        const tt = Math.max(0, Math.min(T, target - mm));
        const sh = 2 * target - 2 * mm - tt - hu;
        if (sh < best) best = sh;
      }
    }
    shantenCache.set(ck, best);
    return best;
  }
  function shanten(concealed, meldCount) {
    return shantenFromCounts(toCounts(concealed), meldCount);
  }
  function waits(concealed, meldCount) {
    const out = [];
    for (let t = 0; t < 34; t++) {
      if (concealed.filter(x => x === t).length >= 4) continue;
      if (isWinningHand(concealed.concat([t]), meldCount)) out.push(t);
    }
    return out;
  }
  function tenpaiDiscards(concealed, meldCount) {
    const out = [];
    const tried = new Set();
    for (const d of concealed) {
      if (tried.has(d)) continue;
      tried.add(d);
      const rest = concealed.slice();
      rest.splice(rest.indexOf(d), 1);
      if (shanten(rest, meldCount) === 0) {
        const w = waits(rest, meldCount);
        if (w.length) out.push({ discard: d, waits: w });
      }
    }
    return out;
  }

  function chiOptions(hand, tile) {
    if (tile >= 27) return [];
    const r = tile % 9;
    const has = x => hand.includes(x);
    const opts = [];
    if (r >= 2 && has(tile - 2) && has(tile - 1)) opts.push([tile - 2, tile - 1]);
    if (r >= 1 && r <= 7 && has(tile - 1) && has(tile + 1)) opts.push([tile - 1, tile + 1]);
    if (r <= 6 && has(tile + 1) && has(tile + 2)) opts.push([tile + 1, tile + 2]);
    return opts;
  }
  const countOf = (hand, t) => hand.filter(x => x === t).length;

  /* ---------------- 台數計算 ---------------- */
  function seatWindOf(p, dealer) { return (p - dealer + 4) % 4; }
  function flowerSeatIndex(f) {
    const k = f - 34;
    if (k < 4) return k;
    return { 4: 0, 5: 1, 6: 3, 7: 2 }[k];
  }
  function decomposeAll(c, need, acc, out) {
    if (need === 0) { if (sum(c) === 0) out.push(acc.slice()); return; }
    let i = 0;
    while (i < 34 && c[i] === 0) i++;
    if (i === 34) return;
    if (c[i] >= 3) {
      c[i] -= 3; acc.push({ type: 'triplet', tile: i });
      decomposeAll(c, need - 1, acc, out);
      acc.pop(); c[i] += 3;
    }
    if (i < 27 && i % 9 <= 6 && c[i + 1] && c[i + 2]) {
      c[i]--; c[i + 1]--; c[i + 2]--; acc.push({ type: 'seq', tile: i });
      decomposeAll(c, need - 1, acc, out);
      acc.pop(); c[i]++; c[i + 1]++; c[i + 2]++;
    }
  }
  function winningDecompositions(concealed, meldCount) {
    const need = 5 - meldCount;
    const c = toCounts(concealed);
    const res = [];
    for (let i = 0; i < 34; i++) {
      if (c[i] >= 2) {
        c[i] -= 2;
        const out = [];
        decomposeAll(c, need, [], out);
        for (const m of out) res.push({ pair: i, melds: m });
        c[i] += 2;
      }
    }
    return res;
  }

  function scoreWin(ctx) {
    const w = ctx.winner;
    const seatWind = seatWindOf(w, ctx.dealer);
    const melds = ctx.melds || [];
    const openMelds = melds.filter(m => !m.concealed);
    const menzen = openMelds.length === 0;
    const selfDraw = ctx.winType === 'tsumo';
    const allTiles = ctx.concealed.concat(...melds.map(m => m.tiles.filter(t => t < 34)));
    const flowers = ctx.flowers || [];
    const decomps = winningDecompositions(ctx.concealed, melds.length);

    const candidates = [];
    for (const d of (decomps.length ? decomps : [{ pair: -1, melds: [] }])) {
      const list = [];
      const add = (name, tai) => list.push({ name, tai });
      const dealerInvolved = w === ctx.dealer ||
        ((ctx.winType === 'ron' || ctx.winType === 'rob') && ctx.discarder === ctx.dealer);
      if (dealerInvolved) {
        add('莊家', 1);
        if (ctx.dealerStreak > 0) add('連' + ctx.dealerStreak + '拉' + ctx.dealerStreak, 2 * ctx.dealerStreak);
      }
      if (selfDraw) add('自摸', 1);
      if (menzen) add('門清', 1);
      if (ctx.ting) add('聽牌', 1);

      let fh = 0;
      for (const f of flowers) if (flowerSeatIndex(f) === seatWind) fh++;
      if (fh) add(fh > 1 ? '正花 ×' + fh : '正花', fh);
      const seasons = [34, 35, 36, 37].every(f => flowers.includes(f));
      const plants = [38, 39, 40, 41].every(f => flowers.includes(f));
      if (seasons) add('花槓（春夏秋冬）', 2);
      if (plants) add('花槓（梅蘭竹菊）', 2);

      const trips = [];
      for (const m of d.melds) if (m.type === 'triplet') trips.push(m.tile);
      for (const m of melds) if (m.type !== 'chi') trips.push(m.tiles[0]);
      for (const t of trips) {
        if (t >= 31) add('三元牌（' + tileName(t) + '）', 1);
        if (t >= 27 && t < 31) {
          if (t - 27 === ctx.roundWind) add('圈風（' + tileName(t) + '）', 1);
          if (t - 27 === seatWind) add('門風（' + tileName(t) + '）', 1);
        }
      }

      const allTrips = d.melds.every(m => m.type === 'triplet') && melds.every(m => m.type !== 'chi');
      const allSeq = d.melds.every(m => m.type === 'seq') && melds.every(m => m.type === 'chi');
      if (allTrips) add('碰碰胡', 4);
      if (allSeq && flowers.length === 0 && d.pair < 27) {
        const concealedBefore = ctx.concealed.slice();
        const wi = concealedBefore.indexOf(ctx.winTile);
        if (wi >= 0) concealedBefore.splice(wi, 1);
        const ws = waits(concealedBefore, melds.length);
        if (ws.length >= 2) add('平胡', 2);
      }
      const suits = new Set(allTiles.filter(t => t < 27).map(t => Math.floor(t / 9)));
      const hasHonor = allTiles.some(t => t >= 27);
      if (suits.size === 1 && !hasHonor) add('清一色', 8);
      else if (suits.size === 1 && hasHonor) add('混一色', 4);

      if (ctx.rinshan && selfDraw) add('槓上開花', 1);
      if (ctx.haitei && selfDraw) add('海底撈月', 1);
      if (ctx.winType === 'rob') add('搶槓', 1);
      if (list.length === 0) add('屁胡', 0);
      candidates.push(list);
    }
    let bestList = candidates[0], bestTai = -1;
    for (const l of candidates) {
      const t = l.reduce((a, b) => a + b.tai, 0);
      if (t > bestTai) { bestTai = t; bestList = l; }
    }
    return { tai: bestTai, items: bestList, menzen, seatWind };
  }

  /* ---------------- 對局狀態 ---------------- */
  const BASE = 3, PER_TAI = 1;

  function newMatch(opts) {
    opts = opts || {};
    const rng = opts.seed != null ? mulberry32(opts.seed) : Math.random;
    const dealer = opts.dealer != null ? opts.dealer : 0;
    return {
      rng,
      scores: [100, 100, 100, 100],
      dealer,
      firstDealer: dealer,
      dealerStreak: 0,
      roundWind: 0,
      handIndex: 0,
      finished: false,
      names: opts.names || ['你', '小兔', '小熊', '小狐'],
    };
  }

  function pushEvent(s, e) { s.events.push(e); }

  function startHand(match, fixedWall) {
    const wall = fixedWall ? fixedWall.slice() : shuffle(buildDeck(), match.rng);
    const s = {
      match,
      wall,
      head: 0,
      tail: wall.length,
      players: [0, 1, 2, 3].map(() => ({ hand: [], melds: [], flowers: [], discards: [] })),
      dealer: match.dealer,
      turn: match.dealer,
      phase: 'discard',
      drawn: null,
      lastDrawWasLast: false,
      afterKong: false,
      pending: null,
      rob: null,
      result: null,
      events: [],
      forbid: {},
    };
    for (let r = 0; r < 16; r++) for (let k = 0; k < 4; k++) {
      s.players[(match.dealer + k) % 4].hand.push(wall[s.head++]);
    }
    s.players[match.dealer].hand.push(wall[s.head++]);
    for (let k = 0; k < 4; k++) replaceFlowers(s, (match.dealer + k) % 4);
    for (const p of s.players) p.hand = sortTiles(p.hand);
    s.drawn = null;
    pushEvent(s, { type: 'deal' });
    return s;
  }

  function drawTail(s) {
    if (s.tail <= s.head) return null;
    return s.wall[--s.tail];
  }
  function replaceFlowers(s, p) {
    const pl = s.players[p];
    let guard = 0;
    while (guard++ < 20) {
      const idx = pl.hand.findIndex(isFlower);
      if (idx < 0) break;
      const f = pl.hand.splice(idx, 1)[0];
      pl.flowers.push(f);
      pushEvent(s, { type: 'flower', player: p, tile: f, initial: true });
      const t = drawTail(s);
      if (t == null) break;
      pl.hand.push(t);
    }
  }

  function wallRemaining(s) { return Math.max(0, s.tail - s.head - DEAD_WALL); }
  function liveLeft(s) { return s.tail - s.head; }

  function removeTiles(hand, tiles) {
    for (const t of tiles) {
      const i = hand.indexOf(t);
      if (i < 0) return false;
      hand.splice(i, 1);
    }
    return true;
  }

  function isTenpai(pl) {
    if (pl.hand.length !== 16 - 3 * pl.melds.length) return false;
    return shanten(pl.hand, pl.melds.length) === 0;
  }

  function endDraw(s) {
    s.phase = 'over';
    const tenpai = s.players.map(pl => isTenpai(pl));
    s.result = { type: 'draw', tenpai, dealerStays: true };
    finishHand(s, true);
    pushEvent(s, { type: 'ryukyoku', tenpai });
    return false;
  }

  function finishHand(s, dealerStays) {
    const m = s.match;
    if (dealerStays) m.dealerStreak += 1;
    else {
      m.dealer = (m.dealer + 1) % 4;
      m.dealerStreak = 0;
      if (m.dealer === m.firstDealer) {
        m.roundWind = (m.roundWind + 1) % 4;
        if (m.roundWind === 0) m.finished = true;
      }
    }
    m.handIndex += 1;
  }

  function drawFor(s, p, fromTail) {
    const pl = s.players[p];
    if (!fromTail && liveLeft(s) <= DEAD_WALL) return endDraw(s);
    if (liveLeft(s) <= 0) return endDraw(s);
    let tile = fromTail ? drawTail(s) : s.wall[s.head++];
    let fromReplacement = !!fromTail;
    while (tile != null && isFlower(tile)) {
      fromReplacement = true;
      pl.flowers.push(tile);
      pushEvent(s, { type: 'flower', player: p, tile });
      if (liveLeft(s) <= 0) { tile = null; break; }
      tile = drawTail(s);
    }
    if (tile == null) return endDraw(s);
    pl.hand.push(tile);
    s.turn = p;
    s.drawn = tile;
    s.afterKong = !!fromTail;
    s.lastDrawWasLast = liveLeft(s) <= DEAD_WALL;
    s.phase = 'discard';
    s.forbid[p] = null;
    pushEvent(s, { type: 'draw', player: p, tile, replacement: fromReplacement });
    return true;
  }

  function selfActions(s, p) {
    const acts = [];
    if (s.phase !== 'discard' || s.turn !== p) return acts;
    const pl = s.players[p];
    if (s.drawn != null && isWinningHand(pl.hand, pl.melds.length)) acts.push({ type: 'tsumo' });
    if (s.drawn == null && p === s.dealer && s.players.every(x => x.discards.length === 0) && isWinningHand(pl.hand, pl.melds.length)) acts.push({ type: 'tsumo', tenhou: true });
    const c = toCounts(pl.hand);
    for (let t = 0; t < 34; t++) if (c[t] === 4 && liveLeft(s) > 0) acts.push({ type: 'ankan', tile: t });
    for (const m of pl.melds) if (m.type === 'pon' && c[m.tiles[0]] >= 1) acts.push({ type: 'kakan', tile: m.tiles[0] });
    return acts;
  }

  function advanceAfterDiscard(s, p) {
    drawFor(s, (p + 1) % 4, false);
  }

  function discard(s, p, tile) {
    if (s.phase !== 'discard' || s.turn !== p) return { ok: false, error: 'not your turn' };
    const pl = s.players[p];
    const i = pl.hand.indexOf(tile);
    if (i < 0) return { ok: false, error: 'tile not in hand' };
    if (isFlower(tile)) return { ok: false, error: 'flower' };
    pl.hand.splice(i, 1);
    pl.hand = sortTiles(pl.hand);
    pl.discards.push({ tile, claimed: false });
    s.drawn = null;
    s.afterKong = false;
    pushEvent(s, { type: 'discard', player: p, tile });
    const claims = {};
    const wallGone = liveLeft(s) <= DEAD_WALL;
    for (let k = 1; k < 4; k++) {
      const q = (p + k) % 4;
      const o = s.players[q];
      const c = {};
      if (isWinningHand(o.hand.concat([tile]), o.melds.length)) c.hu = true;
      const n = countOf(o.hand, tile);
      if (n >= 2 && !wallGone) c.pon = true;
      if (n >= 3 && !wallGone) c.kan = true;
      if (q === (p + 1) % 4 && !wallGone) {
        const co = chiOptions(o.hand, tile);
        if (co.length) c.chi = co;
      }
      if (c.hu || c.pon || c.kan || c.chi) claims[q] = c;
    }
    if (Object.keys(claims).length) {
      s.phase = 'claim';
      s.pending = { from: p, tile, claims, responses: {} };
      pushEvent(s, { type: 'claimWindow', from: p, tile, claims });
    } else {
      advanceAfterDiscard(s, p);
    }
    return { ok: true };
  }

  function respondClaim(s, q, action) {
    if (s.phase !== 'claim' || !s.pending) return { ok: false, error: 'no claim window' };
    const pend = s.pending;
    if (!pend.claims[q]) return { ok: false, error: 'no claim available' };
    const c = pend.claims[q];
    action = action || { type: 'pass' };
    if (action.type === 'hu' && !c.hu) return { ok: false, error: 'cannot hu' };
    if (action.type === 'pon' && !c.pon) return { ok: false, error: 'cannot pon' };
    if (action.type === 'kan' && !c.kan) return { ok: false, error: 'cannot kan' };
    if (action.type === 'chi') {
      if (!c.chi) return { ok: false, error: 'cannot chi' };
      const combo = action.combo || c.chi[0];
      if (!c.chi.some(x => x[0] === combo[0] && x[1] === combo[1])) return { ok: false, error: 'bad chi' };
      action = { type: 'chi', combo: combo.slice() };
    }
    pend.responses[q] = action;
    resolveClaims(s);
    return { ok: true };
  }

  function resolveClaims(s) {
    const pend = s.pending;
    const qs = Object.keys(pend.claims).map(Number);
    if (!qs.every(q => pend.responses[q])) return;
    const order = q => (q - pend.from + 4) % 4;
    const pick = types => qs.filter(q => types.includes(pend.responses[q].type)).sort((a, b) => order(a) - order(b))[0];
    const from = pend.from, tile = pend.tile;
    const resp = pend.responses;
    const hu = pick(['hu']);
    s.pending = null;
    const markClaimed = () => { const d = s.players[from].discards; d[d.length - 1].claimed = true; };
    if (hu != null) { markClaimed(); return win(s, hu, 'ron', tile, from); }
    const pk = pick(['pon', 'kan']);
    if (pk != null) {
      markClaimed();
      const pl = s.players[pk];
      if (resp[pk].type === 'kan') {
        removeTiles(pl.hand, [tile, tile, tile]);
        pl.melds.push({ type: 'minkan', tiles: [tile, tile, tile, tile], from, concealed: false });
        pushEvent(s, { type: 'meld', player: pk, meld: 'minkan', tile, from });
        s.phase = 'discard';
        drawFor(s, pk, true);
      } else {
        removeTiles(pl.hand, [tile, tile]);
        pl.melds.push({ type: 'pon', tiles: [tile, tile, tile], from, concealed: false });
        pushEvent(s, { type: 'meld', player: pk, meld: 'pon', tile, from });
        s.turn = pk; s.phase = 'discard'; s.drawn = null;
        s.forbid[pk] = tile;
      }
      return;
    }
    const ch = pick(['chi']);
    if (ch != null) {
      markClaimed();
      const pl = s.players[ch];
      const combo = resp[ch].combo;
      removeTiles(pl.hand, combo);
      pl.melds.push({ type: 'chi', tiles: sortTiles(combo.concat([tile])), from, concealed: false, called: tile });
      pushEvent(s, { type: 'meld', player: ch, meld: 'chi', tile, from, combo });
      s.turn = ch; s.phase = 'discard'; s.drawn = null;
      s.forbid[ch] = tile;
      return;
    }
    pushEvent(s, { type: 'allPass', tile });
    s.phase = 'discard';
    advanceAfterDiscard(s, from);
  }

  function kong(s, p, action) {
    if (s.phase !== 'discard' || s.turn !== p) return { ok: false };
    const pl = s.players[p];
    const t = action.tile;
    if (action.type === 'ankan') {
      if (countOf(pl.hand, t) !== 4) return { ok: false };
      removeTiles(pl.hand, [t, t, t, t]);
      pl.melds.push({ type: 'ankan', tiles: [t, t, t, t], concealed: true });
      pushEvent(s, { type: 'meld', player: p, meld: 'ankan', tile: t });
      drawFor(s, p, true);
      return { ok: true };
    }
    if (action.type === 'kakan') {
      const m = pl.melds.find(x => x.type === 'pon' && x.tiles[0] === t);
      if (!m || countOf(pl.hand, t) < 1) return { ok: false };
      removeTiles(pl.hand, [t]);
      const robbers = {};
      for (let k = 1; k < 4; k++) {
        const q = (p + k) % 4;
        const o = s.players[q];
        if (isWinningHand(o.hand.concat([t]), o.melds.length)) robbers[q] = { hu: true };
      }
      if (Object.keys(robbers).length) {
        s.phase = 'rob';
        s.rob = { from: p, tile: t, claims: robbers, responses: {} };
        pushEvent(s, { type: 'robWindow', from: p, tile: t, claims: robbers });
        return { ok: true };
      }
      return completeKakan(s, p, t);
    }
    return { ok: false };
  }
  function completeKakan(s, p, t) {
    const pl = s.players[p];
    const m = pl.melds.find(x => x.type === 'pon' && x.tiles[0] === t);
    if (m) { m.type = 'kakan'; m.tiles = [t, t, t, t]; }
    pushEvent(s, { type: 'meld', player: p, meld: 'kakan', tile: t });
    s.phase = 'discard';
    drawFor(s, p, true);
    return { ok: true };
  }
  function respondRob(s, q, action) {
    if (s.phase !== 'rob' || !s.rob) return { ok: false };
    if (!s.rob.claims[q]) return { ok: false };
    s.rob.responses[q] = action || { type: 'pass' };
    const qs = Object.keys(s.rob.claims).map(Number);
    if (!qs.every(x => s.rob.responses[x])) return { ok: true };
    const rob = s.rob; s.rob = null;
    const order = q2 => (q2 - rob.from + 4) % 4;
    const hu = qs.filter(x => rob.responses[x].type === 'hu').sort((a, b) => order(a) - order(b))[0];
    if (hu != null) return win(s, hu, 'rob', rob.tile, rob.from);
    return completeKakan(s, rob.from, rob.tile);
  }

  function tsumo(s, p) {
    if (s.phase !== 'discard' || s.turn !== p) return { ok: false };
    const pl = s.players[p];
    if (!isWinningHand(pl.hand, pl.melds.length)) return { ok: false };
    const tile = s.drawn != null ? s.drawn : pl.hand[pl.hand.length - 1];
    if (s.drawn == null) { s.afterKong = false; }
    win(s, p, 'tsumo', tile, null);
    return { ok: true };
  }

  function win(s, p, winType, winTile, discarder) {
    const pl = s.players[p];
    const concealed = winType === 'tsumo' ? pl.hand.slice() : pl.hand.concat([winTile]);
    const rinshan = winType === 'tsumo' && s.afterKong;
    const haitei = winType === 'tsumo' && s.lastDrawWasLast;
    const streak = s.match.dealerStreak;
    const score = scoreWin({
      winner: p, dealer: s.dealer, dealerStreak: streak, roundWind: s.match.roundWind,
      winType, concealed, winTile, melds: pl.melds, flowers: pl.flowers, ting: !!pl.ting, rinshan, haitei, discarder,
    });
    const unit = BASE + score.tai * PER_TAI;
    const pay = [0, 0, 0, 0];
    if (winType === 'tsumo') {
      for (let q = 0; q < 4; q++) if (q !== p) { pay[q] = -unit; pay[p] += unit; }
    } else {
      pay[discarder] -= unit * 3; pay[p] += unit * 3;
    }
    for (let q = 0; q < 4; q++) s.match.scores[q] += pay[q];
    const dealerStays = p === s.dealer;
    s.result = {
      type: 'win', winner: p, winType, winTile, discarder, concealed: sortTiles(concealed),
      melds: pl.melds.map(m => ({ ...m, tiles: m.tiles.slice() })),
      flowers: pl.flowers.slice(), tai: score.tai, items: score.items, unit, pay, dealerStays,
      dealer: s.dealer, dealerStreak: streak,
    };
    s.phase = 'over';
    finishHand(s, dealerStays);
    pushEvent(s, { type: 'win', result: s.result });
  }

  /* ---------------- AI ---------------- */
  function visibleCounts(s, p) {
    const v = new Array(34).fill(0);
    s.players.forEach((q, qi) => {
      for (const d of q.discards) v[d.tile]++;
      for (const m of q.melds) {
        if (m.concealed && qi !== p) continue;
        for (const t of m.tiles) v[t]++;
      }
    });
    for (const t of s.players[p].hand) v[t]++;
    return v;
  }
  function evaluateDiscard(hand, meldCount, v) {
    const res = [];
    const tried = new Set();
    for (const d of hand) {
      if (tried.has(d)) continue;
      tried.add(d);
      const rest = hand.slice(); rest.splice(rest.indexOf(d), 1);
      const sh = shanten(rest, meldCount);
      res.push({ discard: d, shanten: sh, rest, accept: 0 });
    }
    // 只有向聽數最低的候選需要計算進張數，結果與全部計算相同
    const minSh = Math.min(...res.map(e => e.shanten));
    const rc = new Array(34);
    for (const e of res) {
      if (e.shanten !== minSh) continue;
      const rest = e.rest;
      for (let i = 0; i < 34; i++) rc[i] = 0;
      for (const x of rest) rc[x]++;
      for (let t = 0; t < 34; t++) {
        if (rc[t] >= 4) continue;
        if (shanten(rest.concat([t]), meldCount) < e.shanten) e.accept += Math.max(0, 4 - ((v ? v[t] : 0) - (e.discard === t ? 1 : 0)));
      }
    }
    for (const e of res) delete e.rest;
    res.sort((a, b) => a.shanten - b.shanten || b.accept - a.accept);
    return res;
  }
  function aiChooseDiscard(s, p) {
    const pl = s.players[p];
    const v = visibleCounts(s, p);
    const evals = evaluateDiscard(pl.hand, pl.melds.length, v);
    const fb = s.forbid[p];
    if (fb != null && evals.length > 1 && evals[0].discard === fb) {
      const alt = evals.find(e => e.discard !== fb);
      if (alt && alt.shanten === evals[0].shanten) return alt.discard;
    }
    return evals[0].discard;
  }
  function aiTurn(s, p) {
    const acts = selfActions(s, p);
    if (acts.some(a => a.type === 'tsumo')) return { type: 'tsumo' };
    const pl = s.players[p];
    const cur = shanten(pl.hand, pl.melds.length);
    for (const a of acts) {
      if (a.type === 'ankan') return a;
      if (a.type === 'kakan') {
        const rest = pl.hand.slice(); rest.splice(rest.indexOf(a.tile), 1);
        if (shanten(rest, pl.melds.length + 1) <= cur) return a;
      }
    }
    return { type: 'discard', tile: aiChooseDiscard(s, p) };
  }
  function aiClaim(s, q) {
    if (s.phase === 'rob') {
      return s.rob && s.rob.claims[q] ? { type: 'hu' } : { type: 'pass' };
    }
    if (s.phase !== 'claim' || !s.pending || !s.pending.claims[q]) return { type: 'pass' };
    const c = s.pending.claims[q];
    const tile = s.pending.tile;
    const pl = s.players[q];
    if (c.hu) return { type: 'hu' };
    const cur = shanten(pl.hand, pl.melds.length);
    const v = visibleCounts(s, q);
    const afterClaim = (hand, mc) => {
      const ev = evaluateDiscard(hand, mc, v).filter(e => e.discard !== tile);
      return ev[0] || evaluateDiscard(hand, mc, v)[0] || { shanten: 99 };
    };
    if (c.kan) {
      const h = pl.hand.slice(); removeTiles(h, [tile, tile, tile]);
      if (shanten(h, pl.melds.length + 1) <= cur) return { type: 'kan' };
    }
    if (c.pon) {
      const h = pl.hand.slice(); removeTiles(h, [tile, tile]);
      const a = afterClaim(h, pl.melds.length + 1);
      if (a.shanten < cur || (a.shanten === cur && tile >= 31)) return { type: 'pon' };
    }
    if (c.chi) {
      let best = null;
      for (const combo of c.chi) {
        const h = pl.hand.slice(); removeTiles(h, combo);
        const a = afterClaim(h, pl.melds.length + 1);
        if (a.shanten < cur && (!best || a.shanten < best.sh)) best = { combo, sh: a.shanten };
      }
      if (best) return { type: 'chi', combo: best.combo };
    }
    return { type: 'pass' };
  }

  function humanClaimOptions(s, q) {
    if (s.phase === 'claim' && s.pending && s.pending.claims[q] && !s.pending.responses[q]) return s.pending.claims[q];
    if (s.phase === 'rob' && s.rob && s.rob.claims[q] && !s.rob.responses[q]) return { hu: true, rob: true };
    return null;
  }

  const api = {
    NUM_CN, HONOR_NAMES, FLOWER_NAMES, WIND_NAMES, DEAD_WALL, BASE, PER_TAI,
    tileName, isFlower, isHonor, suitOf, rankOf, buildDeck, shuffle, mulberry32, sortTiles, toCounts,
    isWinningHand, shanten, shantenFromCounts, waits, tenpaiDiscards, chiOptions, scoreWin,
    seatWindOf, flowerSeatIndex, winningDecompositions,
    newMatch, startHand, drawFor, discard, respondClaim, respondRob, kong, tsumo,
    selfActions, wallRemaining, liveLeft, isTenpai, replaceFlowers,
    aiTurn, aiClaim, aiChooseDiscard, evaluateDiscard, humanClaimOptions,
  };
  root.MahjongEngine = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
