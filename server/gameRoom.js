/* Authoritative room: lobby, Taiwan mahjong, peek/throw/flip, brawl, reconnect. */
'use strict';

const crypto = require('crypto');
const E = require('../src/engine.js');
const Brawl = require('./brawlSim.js');
const Settle = require('./settle.js');

const SEAT_KINDS = ['cat', 'rabbit', 'bear', 'fox'];
const SEAT_NAMES = ['花貓', '白兔', '棕熊', '小狐'];
const CODE_ALPH = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const GRACE_MS = 3000;
const CLAIM_MS = Number((typeof process !== 'undefined' && process.env.CLAIM_MS) || 0) || 12000;
const AI_DELAY_MS = Number((typeof process !== 'undefined' && process.env.AI_DELAY_MS) || 0) || 620;
// 雀魂賽事規則為每手 5 秒＋備用 20 秒；家庭局合併成單次 25 秒。
const TURN_MS = 25000;
// 聽牌模式：電腦代打時，讓大家看得清楚摸進和打出的牌。
const TING_MS = Number((typeof process !== 'undefined' && process.env.TING_MS) || 0) || 900;
const EMPTY_ROOM_MS = 10 * 60 * 1000;

function injuryLevelForHp(hp, maxHp) {
  // Same bands as the medical bill in settle.js, so the badge always matches the fee.
  const r = Math.max(0, hp) / (maxHp || 100) * 100;
  if (r >= 100) return 0;
  if (r >= 60) return 1;
  if (r >= 20) return 2;
  return 3;
}

function makeCode(existing) {
  for (let n = 0; n < 40; n++) {
    let c = '';
    for (let i = 0; i < 4; i++) c += CODE_ALPH[crypto.randomInt(CODE_ALPH.length)];
    if (!existing.has(c)) return c;
  }
  return crypto.randomBytes(3).toString('hex').slice(0, 4).toUpperCase();
}

function token() {
  return crypto.randomBytes(16).toString('hex');
}

function cleanName(name, fallback) {
  const s = String(name || '').replace(/[<>&]/g, '').trim().slice(0, 12);
  return s || fallback;
}

function hashPin(pin) {
  if (!pin) return '';
  return crypto.createHash('sha256').update(String(pin)).digest('hex');
}

class Room {
  constructor(code, opts) {
    this.code = code;
    this.pinHash = hashPin(opts.pin);
    this.hostToken = null;
    this.started = false;
    this.tvMode = !!opts.tvMode;
    this.firstHumanToken = null;
    this.spectators = [];
    this.mode = 'table'; // table | brawl
    this.seats = [0, 1, 2, 3].map((i) => ({
      seat: i,
      kind: SEAT_KINDS[i],
      charName: SEAT_NAMES[i],
      nickname: '',
      token: null,
      ws: null,
      connected: false,
      ai: true,
      aiTakeover: false,
      graceTimer: null,
      anger: 0,
      peekCount: 0,
      hp: 100,
      injury: 0,
    }));
    this.match = null;
    this.state = null;
    this.seq = 0;
    this.timers = [];
    this.brawl = null;
    this.brawlTimer = null;
    this.lastFx = null;
    this.claimTimer = null;
    this.claimDeadline = 0;
    this.turnMs = opts.turnMs || Number((typeof process !== 'undefined' && process.env.TURN_MS) || 0) || TURN_MS;
    this.turnTimer = null;
    this.turnKey = '';
    this.turnDeadline = 0;
    this.handNo = 0;
    this.emptySince = 0;
    this.closed = false;
    this.createdAt = Date.now();
    this.assets = [Settle.START_ASSETS, Settle.START_ASSETS, Settle.START_ASSETS, Settle.START_ASSETS];
    this.assetsAtHandStart = this.assets.slice();
    this.handLedger = Settle.emptyLedger();
    this.settlement = null;
  }

  noteFurniture(seat, kind) {
    if (seat == null || seat < 0 || seat > 3) return;
    this.handLedger.furniture[seat].push(Settle.furnitureSpec(kind));
  }

  settleHand() {
    if (!this.state || this.state.phase !== 'over') return;
    const built = Settle.buildSettlement({
      result: this.state.result,
      startAssets: this.assetsAtHandStart,
      ledger: this.handLedger,
      players: this.seats,
    });
    for (let i = 0; i < 4; i++) this.assets[i] = this.assetsAtHandStart[i] + built.bySeat[i].net;
    this.settlement = built;
    this.handLedger.settled = true;
    this.handLedger.appliedNet = built.bySeat.map((row) => row.net);
  }

  closeInterruptedHand() {
    if (!this.state || this.state.phase === 'over') return;
    this.state.phase = 'over';
    this.state.result = {
      type: 'draw',
      tenpai: this.state.players.map(() => false),
      dealerStays: true,
      interrupted: true,
    };
  }

  seatByToken(tok) {
    return this.seats.find((s) => s.token && s.token === tok) || null;
  }

  hostSeat() {
    return this.seats.find((s) => s.token && s.token === this.hostToken) || null;
  }

  humanCount() {
    return this.seats.filter((s) => s.token && !s.ai).length;
  }

  later(fn, ms) {
    const id = setTimeout(() => {
      this.timers = this.timers.filter((t) => t !== id);
      fn();
    }, ms);
    this.timers.push(id);
    return id;
  }

  clearTimers() {
    this.timers.forEach(clearTimeout);
    this.timers = [];
    if (this.claimTimer) clearTimeout(this.claimTimer);
    this.claimTimer = null;
    this.clearTurnTimer();
    for (const s of this.seats) { if (s.graceTimer) clearTimeout(s.graceTimer); s.graceTimer = null; }
    if (this.brawlTimer) clearInterval(this.brawlTimer);
    this.brawlTimer = null;
  }

  send(seat, msg) {
    const s = this.seats[seat];
    if (s && s.ws && s.ws.readyState === 1) {
      try { s.ws.send(JSON.stringify(msg)); } catch (e) {}
    }
  }

  sendWs(ws, msg) {
    if (ws && ws.readyState === 1) {
      try { ws.send(JSON.stringify(msg)); } catch (e) {}
    }
  }

  tvPresent() {
    return this.spectators.some((s) => s.connected && s.ws);
  }

  spectatorByToken(tok) {
    return this.spectators.find((s) => s.token && s.token === tok) || null;
  }

  broadcastSpectators(msg) {
    for (const s of this.spectators) {
      if (s.connected) this.sendWs(s.ws, msg);
    }
  }

  audioPolicy() {
    const msg = { t: 'audioPolicy', tvPresent: this.tvPresent() };
    for (const s of this.seats) this.send(s.seat, msg);
    this.broadcastSpectators(msg);
  }

  broadcastLobby() {
    const payload = this.lobbyPayload();
    for (const s of this.seats) {
      const youCanStart = !!(s.token && (s.token === this.hostToken || (this.tvMode && s.token === this.firstHumanToken)));
      this.send(s.seat, Object.assign({}, payload, { youCanStart }));
    }
    this.broadcastSpectators(Object.assign({}, payload, { spectator: true, youCanStart: true }));
  }

  lobbyPayload() {
    const host = this.hostSeat();
    return {
      t: 'lobby',
      code: this.code,
      started: this.started,
      tvMode: this.tvMode,
      tvPresent: this.tvPresent(),
      hasPin: !!this.pinHash,
      hostSeat: host ? host.seat : -1,
      seats: this.seats.map((s) => ({
        seat: s.seat,
        kind: s.kind,
        charName: s.charName,
        nickname: s.nickname,
        occupied: !!(s.token && !s.ai),
        connected: s.connected,
        ai: s.ai || s.aiTakeover,
        youHost: s.token && s.token === this.hostToken,
      })),
    };
  }

  assignSeat(prefer) {
    if (prefer != null && prefer >= 0 && prefer < 4) {
      const s = this.seats[prefer];
      if (!s.token || s.ai) return prefer;
    }
    const open = this.seats.find((s) => !s.token || s.ai);
    return open ? open.seat : -1;
  }

  sit(ws, nickname, preferSeat, existingToken) {
    let seat = existingToken ? this.seatByToken(existingToken) : null;
    if (seat) {
      this.bind(seat, ws, nickname || seat.nickname);
      return seat;
    }
    const idx = this.assignSeat(preferSeat);
    if (idx < 0) return null;
    const s = this.seats[idx];
    s.token = token();
    s.ai = false;
    s.aiTakeover = false;
    s.nickname = cleanName(nickname, s.charName);
    this.bind(s, ws, s.nickname);
    if (!this.hostToken) this.hostToken = s.token;
    if (this.tvMode && !this.firstHumanToken) this.firstHumanToken = s.token;
    return s;
  }

  addSpectator(ws, nickname, existingToken) {
    let spec = existingToken ? this.spectatorByToken(existingToken) : null;
    if (!spec) {
      if (this.spectators.filter((s) => s.connected).length >= 4) return null;
      spec = { token: token(), ws: null, connected: false, nickname: cleanName(nickname, '電視') };
      this.spectators.push(spec);
    }
    if (spec.ws && spec.ws !== ws) {
      try { spec.ws.close(); } catch (e) {}
    }
    spec.ws = ws;
    spec.connected = true;
    if (nickname) spec.nickname = cleanName(nickname, spec.nickname || '電視');
    ws.roomCode = this.code;
    ws.seat = null;
    ws.role = 'tv';
    ws.token = spec.token;
    if (this.tvMode && !this.hostToken) this.hostToken = spec.token;
    this.audioPolicy();
    return spec;
  }

  canStart(ws) {
    if (!ws) return false;
    if (ws.role === 'tv' && this.spectatorByToken(ws.token)) return true;
    const seat = this.seats.find((s) => s.ws === ws);
    if (!seat) return false;
    if (seat.token === this.hostToken) return true;
    return this.tvMode && seat.token === this.firstHumanToken;
  }

  canControlTable(ws) {
    if (!ws) return false;
    if (this.tvMode && ws.role === 'tv' && this.spectatorByToken(ws.token)) return true;
    const seat = this.seats.find((s) => s.ws === ws);
    return !!(seat && seat.token === this.hostToken);
  }

  bind(seat, ws, nickname) {
    if (seat.graceTimer) {
      clearTimeout(seat.graceTimer);
      seat.graceTimer = null;
    }
    if (seat.ws && seat.ws !== ws) {
      try { seat.ws.close(); } catch (e) {}
    }
    seat.ws = ws;
    seat.connected = true;
    seat.aiTakeover = false;
    if (nickname) seat.nickname = cleanName(nickname, seat.nickname || seat.charName);
    ws.roomCode = this.code;
    ws.seat = seat.seat;
    ws.role = 'player';
    ws.token = seat.token;
  }

  publicFx(viewer) {
    if (!this.lastFx) return null;
    const fx = Object.assign({}, this.lastFx);
    // Drawn tiles and concealed kongs stay private except to the actor.
    if (fx.type === 'draw' && fx.player !== viewer) fx.tile = null;
    if (fx.type === 'meld' && fx.meld === 'ankan' && fx.player !== viewer) fx.tile = null;
    return fx;
  }

  disconnect(ws) {
    const spec = this.spectators.find((s) => s.ws === ws);
    if (spec) {
      spec.ws = null;
      spec.connected = false;
      this.audioPolicy();
      if (!this.started) this.broadcastLobby();
      else this.pushState();
      return;
    }
    const seat = this.seats.find((s) => s.ws === ws);
    if (!seat) return;
    seat.ws = null;
    seat.connected = false;
    if (!this.started) {
      // Keep the seat reserved briefly so a refresh can reclaim it.
      seat.graceTimer = setTimeout(() => {
        if (!seat.connected && !this.started) {
          seat.token = null;
          seat.nickname = '';
          seat.ai = true;
          if (this.hostToken === ws.token) this.transferHost();
          this.broadcastLobby();
        }
      }, 15000);
      this.broadcastLobby();
      return;
    }
    seat.graceTimer = setTimeout(() => {
      if (!seat.connected) {
        seat.aiTakeover = true;
        this.note(seat.seat, seat.charName + ' 暫時離線，電腦代打中');
        this.pump();
        this.pushState();
      }
    }, GRACE_MS);
    this.pushState();
  }

  transferHost() {
    const next = this.seats.find((s) => s.connected && s.token);
    this.hostToken = next ? next.token : null;
  }

  chooseSeat(ws, seatIdx) {
    if (this.started) return { ok: false, error: '已經開局' };
    const cur = this.seats.find((s) => s.ws === ws);
    if (!cur) return { ok: false, error: '尚未入座' };
    if (seatIdx < 0 || seatIdx > 3) return { ok: false, error: '座位不對' };
    const dest = this.seats[seatIdx];
    if (dest === cur) return { ok: true };
    if (dest.token && !dest.ai && dest.connected) return { ok: false, error: '這個座位有人了' };
    // swap identity
    const keep = {
      nickname: cur.nickname, token: cur.token, ws: cur.ws, connected: true,
    };
    cur.token = null; cur.ws = null; cur.connected = false; cur.nickname = ''; cur.ai = true; cur.aiTakeover = false;
    dest.nickname = keep.nickname;
    dest.token = keep.token;
    dest.ws = keep.ws;
    dest.connected = true;
    dest.ai = false;
    dest.aiTakeover = false;
    dest.ws.seat = dest.seat;
    if (this.hostToken === keep.token) this.hostToken = keep.token;
    this.broadcastLobby();
    this.send(dest.seat, { t: 'seated', seat: dest.seat, token: dest.token, code: this.code });
    return { ok: true };
  }

  startGame(ws) {
    if (!this.canStart(ws)) return { ok: false, error: '只有電視畫面或房主可以開始' };
    if (this.started) return { ok: false, error: '已經開始' };
    for (const s of this.seats) {
      if (!s.token || s.ai) {
        s.ai = true;
        s.nickname = s.nickname || ('電腦' + s.charName);
        s.token = s.token || null;
      }
    }
    this.started = true;
    this.assets = [Settle.START_ASSETS, Settle.START_ASSETS, Settle.START_ASSETS, Settle.START_ASSETS];
    this.match = E.newMatch({
      names: this.seats.map((s) => s.nickname || s.charName),
      dealer: 0,
    });
    this.beginHand();
    return { ok: true };
  }

  beginHand() {
    this.mode = 'table';
    this.handNo++;
    this.seats.forEach((s) => { s.ting = false; });
    this.clearTurnTimer();
    this.brawl = null;
    if (this.brawlTimer) clearInterval(this.brawlTimer);
    this.brawlTimer = null;
    this.state = E.startHand(this.match);
    this.assetsAtHandStart = this.assets.slice();
    this.handLedger = Settle.emptyLedger();
    this.settlement = null;
    this.lastFx = { type: 'deal' };
    this.seq++;
    this.broadcastAll({ t: 'handStart' });
    this.pushState();
    this.pump();
  }

  isAi(seat) {
    const s = this.seats[seat];
    return !s || s.ai || s.aiTakeover || !s.connected;
  }

  connectedHumans() {
    return this.seats.filter((s) => s.token && !s.ai && s.connected).length;
  }

  isEmpty() {
    return !this.seats.some((s) => s.connected) && !this.spectators.some((s) => s.connected);
  }

  clearTurnTimer() {
    if (this.turnTimer) clearTimeout(this.turnTimer);
    this.turnTimer = null;
    this.turnKey = '';
    this.turnDeadline = 0;
  }

  // Only runs when somebody else is waiting; a solo player may think as long as they like.
  armTurnTimer(p) {
    if (this.connectedHumans() < 2) { this.clearTurnTimer(); return; }
    const key = this.handNo + ':' + this.state.events.length + ':' + p;
    if (this.turnTimer && this.turnKey === key) return;
    this.clearTurnTimer();
    this.turnKey = key;
    this.turnDeadline = Date.now() + this.turnMs;
    this.turnTimer = setTimeout(() => {
      this.clearTurnTimer();
      this.autoDiscard(p);
    }, this.turnMs);
  }

  autoDiscard(p) {
    const st = this.state;
    if (!st || this.mode !== 'table' || st.phase !== 'discard' || st.turn !== p || this.controlledByAi(p)) return;
    const hand = st.players[p].hand;
    // The drawn tile, or the last tile in hand right after a claim.
    const tries = (st.drawn != null ? [st.drawn] : []).concat(hand.slice().reverse());
    for (const tile of tries) {
      if (E.discard(st, p, tile).ok) {
        const s = this.seats[p];
        this.note(p, (s.nickname || s.charName) + ' 想太久，自動打出一張');
        this.afterEngine();
        return;
      }
    }
  }

  clockMs(viewer) {
    const st = this.state;
    if (!st || this.mode !== 'table') return null;
    if (st.phase === 'discard' && this.turnDeadline) return Math.max(0, this.turnDeadline - Date.now());
    const src = st.phase === 'claim' ? st.pending : (st.phase === 'rob' ? st.rob : null);
    if (src && this.claimDeadline && src.claims[viewer] && !src.responses[viewer]) return Math.max(0, this.claimDeadline - Date.now());
    return null;
  }

  isTing(seat) {
    return !!this.seats[seat].ting;
  }

  // 聽牌模式：打掉一張後聽牌，之後自動摸打，能胡就胡，不吃不碰不槓。
  // 胡牌多 1 台，所以宣告後不能取消，斷線也照樣打完。
  setTing(seat, tile) {
    const s = this.seats[seat], st = this.state;
    if (!st || this.mode !== 'table' || st.phase === 'over' || this.controlledByAi(seat)) return { ok: false };
    if (s.ting || st.phase !== 'discard' || st.turn !== seat) return { ok: false };
    const opts = this.tingOptions(seat);
    const pick = opts.find((o) => o.discard === tile) || opts[0];
    if (!pick) return { ok: false };
    const r = E.discard(st, seat, pick.discard);
    if (!r.ok) return r;
    s.ting = true;
    st.players[seat].ting = true;
    this.afterEngine();
    return { ok: true };
  }

  waitList(seat, tiles) {
    const pls = this.state.players;
    const seen = (t) => pls[seat].hand.filter((x) => x === t).length + pls.reduce((n, q, qi) => n +
      q.discards.filter((d) => d.tile === t && !d.claimed).length +
      q.melds.reduce((k, m) => k + (m.concealed && qi !== seat ? 0 : m.tiles.filter((x) => x === t).length), 0), 0);
    return tiles.map((t) => ({ t, left: Math.max(0, 4 - seen(t)) }));
  }

  // Discards that leave a ready hand, most live tiles first.
  tingOptions(seat) {
    const pl = this.state.players[seat];
    const fb = this.state.forbid[seat];
    return E.tenpaiDiscards(pl.hand, pl.melds.length)
      .filter((o) => o.discard !== fb)
      .map((o) => ({ discard: o.discard, waits: this.waitList(seat, o.waits) }))
      .sort((a, b) => b.waits.reduce((n, w) => n + w.left, 0) - a.waits.reduce((n, w) => n + w.left, 0));
  }

  tingView(seat) {
    const st = this.state, pl = st.players[seat];
    if (this.mode !== 'table' || st.phase === 'over') return null;
    const mine = st.phase === 'discard' && st.turn === seat;
    if (this.seats[seat].ting) {
      const hand = pl.hand.slice();
      if (mine && st.drawn != null) hand.splice(hand.lastIndexOf(st.drawn), 1);
      return { on: true, waits: this.waitList(seat, E.waits(hand, pl.melds.length)) };
    }
    if (!mine) return null;
    const options = this.tingOptions(seat);
    return options.length ? { on: false, options } : null;
  }

  tingAct(p) {
    const st = this.state;
    if (!st || this.mode !== 'table' || st.phase !== 'discard' || st.turn !== p || !this.isTing(p)) return;
    const canWin = E.selfActions(st, p).some((a) => a.type === 'tsumo');
    if (canWin) E.tsumo(st, p);
    else if (st.drawn == null || !E.discard(st, p, st.drawn).ok) return;
    this.afterEngine();
  }

  controlledByAi(seat) {
    const s = this.seats[seat];
    if (!s) return true;
    if (s.ai) return true;
    // Stay paused through the short reconnect grace; AI takes over only after it.
    if (s.aiTakeover) return true;
    return false;
  }

  pump() {
    if (!this.started || !this.state || this.mode !== 'table') return;
    if (this.state.phase === 'over') {
      this.settleHand();
      this.pushState();
      return;
    }
    if (this.state.phase === 'claim' && this.state.pending) {
      const qs = Object.keys(this.state.pending.claims).map(Number);
      let waitingHuman = false;
      for (const q of qs) {
        if (!this.state.pending) break;   // the last answer has already settled it
        if (this.state.pending.responses[q]) continue;
        if (this.isTing(q)) {
          E.respondClaim(this.state, q, { type: this.state.pending.claims[q].hu ? 'hu' : 'pass' });
        } else if (this.controlledByAi(q)) {
          E.respondClaim(this.state, q, E.aiClaim(this.state, q));
        } else waitingHuman = true;
      }
      if (this.state.phase !== 'claim') {
        this.afterEngine();
        return;
      }
      if (waitingHuman) this.armClaimTimeout('claim');
      this.pushState();
      return;
    }
    if (this.state.phase === 'rob' && this.state.rob) {
      const qs = Object.keys(this.state.rob.claims).map(Number);
      let waitingHuman = false;
      for (const q of qs) {
        if (!this.state.rob) break;
        if (this.state.rob.responses[q]) continue;
        if (this.controlledByAi(q) || this.isTing(q)) E.respondRob(this.state, q, E.aiClaim(this.state, q));
        else waitingHuman = true;
      }
      if (this.state.phase !== 'rob') {
        this.afterEngine();
        return;
      }
      if (waitingHuman) this.armClaimTimeout('rob');
      this.pushState();
      return;
    }
    if (this.state.phase === 'discard') {
      const p = this.state.turn;
      if (this.isTing(p)) {
        this.clearTurnTimer();
        this.later(() => this.tingAct(p), TING_MS);
      } else if (this.controlledByAi(p)) {
        this.clearTurnTimer();
        // After 吃碰槓, leave time for the call-out before the next tile.
        this.later(() => this.aiAct(p), this.lastFx && this.lastFx.type === 'meld' ? AI_DELAY_MS * 2 : AI_DELAY_MS);
      } else this.armTurnTimer(p);
      this.pushState();
    }
  }

  armClaimTimeout(kind) {
    if (this.claimTimer) return;
    this.claimDeadline = Date.now() + CLAIM_MS;
    this.claimTimer = setTimeout(() => {
      this.claimTimer = null;
      if (!this.state || this.mode !== 'table') return;
      if (kind === 'claim' && this.state.phase === 'claim' && this.state.pending) {
        for (const q of Object.keys(this.state.pending.claims)) {
          if (!this.state.pending) break;
          if (!this.state.pending.responses[q]) E.respondClaim(this.state, +q, { type: 'pass' });
        }
      } else if (kind === 'rob' && this.state.phase === 'rob' && this.state.rob) {
        for (const q of Object.keys(this.state.rob.claims)) {
          if (!this.state.rob) break;
          if (!this.state.rob.responses[q]) E.respondRob(this.state, +q, { type: 'pass' });
        }
      }
      this.afterEngine();
    }, CLAIM_MS);
  }

  aiAct(p) {
    if (!this.state || this.mode !== 'table' || this.state.phase !== 'discard' || this.state.turn !== p) return;
    if (!this.controlledByAi(p)) return;
    const act = E.aiTurn(this.state, p);
    if (act.type === 'tsumo') E.tsumo(this.state, p);
    else if (act.type === 'ankan' || act.type === 'kakan') E.kong(this.state, p, act);
    else E.discard(this.state, p, act.tile);
    this.afterEngine();
  }

  afterEngine() {
    if (this.claimTimer) { clearTimeout(this.claimTimer); this.claimTimer = null; }
    this.clearTurnTimer();
    const evs = this.state.events;
    const last = evs[evs.length - 1];
    if (last) this.lastFx = { type: last.type, player: last.player, tile: last.tile, meld: last.meld };
    this.seq++;
    if (this.state.phase === 'over') {
      this.settleHand();
      this.pushState();
      return;
    }
    this.pump();
  }

  note(seat, text) {
    this.broadcastAll({ t: 'note', seat, text });
  }

  broadcastAll(msg) {
    for (const s of this.seats) this.send(s.seat, msg);
    this.broadcastSpectators(msg);
  }

  publicPlayer(p, viewer) {
    const pl = this.state.players[p];
    const seat = this.seats[p];
    const showHand = p === viewer;
    return {
      seat: p,
      kind: seat.kind,
      charName: seat.charName,
      nickname: seat.nickname || seat.charName,
      handCount: pl.hand.length,
      hand: showHand ? pl.hand.slice() : null,
      melds: pl.melds.map((m) => ({
        type: m.type,
        tiles: m.concealed && p !== viewer ? m.tiles.map((t, i) => (i === 0 || i === 3 ? -1 : t)) : m.tiles.slice(),
        concealed: !!m.concealed,
        from: m.from,
      })),
      flowers: pl.flowers.slice(),
      discards: pl.discards.map((d) => ({ tile: d.tile, claimed: !!d.claimed })),
      anger: seat.anger,
      injury: seat.injury,
      hp: seat.hp,
      connected: seat.connected,
      ai: seat.ai || seat.aiTakeover,
      ting: !!seat.ting,
    };
  }

  viewFor(viewer) {
    if (!this.state) return null;
    const st = this.state;
    const you = viewer;
    let claim = null;
    if (st.phase === 'claim' && st.pending && st.pending.claims[you] && !st.pending.responses[you]) {
      claim = {
        kind: 'claim',
        from: st.pending.from,
        tile: st.pending.tile,
        options: st.pending.claims[you],
      };
    } else if (st.phase === 'rob' && st.rob && st.rob.claims[you] && !st.rob.responses[you]) {
      claim = { kind: 'rob', from: st.rob.from, tile: st.rob.tile, options: { hu: true, rob: true } };
    }
    const selfActions = (st.phase === 'discard' && st.turn === you) ? E.selfActions(st, you) : [];
    let result = null;
    if (st.phase === 'over' && st.result) {
      const r = st.result;
      result = {
        type: r.type,
        winner: r.winner,
        winType: r.winType,
        winTile: r.winTile,
        discarder: r.discarder,
        tai: r.tai,
        items: r.items,
        pay: r.pay,
        tenpai: r.tenpai,
        dealerStays: r.dealerStays,
        concealed: r.concealed || null,
      };
    }
    return {
      t: 'state',
      seq: this.seq,
      mode: this.mode,
      you,
      code: this.code,
      phase: st.phase,
      turn: st.turn,
      dealer: st.dealer,
      drawn: (st.turn === you && st.phase === 'discard') ? st.drawn : null,
      roundWind: this.match.roundWind,
      wallRemaining: E.wallRemaining(st),
      scores: this.match.scores.slice(),
      assets: this.assets.slice(),
      settlement: this.settlement,
      dealerStreak: this.match.dealerStreak,
      handIndex: this.match.handIndex,
      matchFinished: !!this.match.finished,
      players: [0, 1, 2, 3].map((p) => this.publicPlayer(p, you)),
      claim,
      clockMs: this.clockMs(you),
      selfActions: this.seats[you] && this.seats[you].ting ? [] : selfActions,
      ting: this.seats[you] ? this.tingView(you) : null,
      result,
      fx: this.publicFx(you),
      host: this.seats[you] && this.seats[you].token === this.hostToken,
      spectator: false,
      tvPresent: this.tvPresent(),
    };
  }

  viewForTv() {
    const view = this.viewFor(-1);
    if (!view) return null;
    view.you = -1;
    view.spectator = true;
    view.host = this.tvMode;
    view.claim = null;
    view.selfActions = [];
    view.drawn = null;
    view.players = view.players.map((p) => Object.assign({}, p, { hand: null }));
    view.fx = this.publicFx(-1);
    view.drawn = null;
    view.claim = null;
    view.selfActions = [];
    return view;
  }

  pushState() {
    if (!this.started) return;
    for (const s of this.seats) {
      if (s.ws && s.connected) this.send(s.seat, this.viewFor(s.seat));
    }
    const tvView = this.viewForTv();
    if (tvView) this.broadcastSpectators(tvView);
    if (this.mode === 'brawl' && this.brawl) {
      const snap = Brawl.snapshot(this.brawl);
      this.broadcastAll({ t: 'brawl', brawl: snap });
    }
  }

  assertTurn(seat) {
    return this.state && this.mode === 'table' && this.state.phase === 'discard' && this.state.turn === seat && !this.controlledByAi(seat) && !this.seats[seat].ting;
  }

  discard(seat, tile) {
    if (!this.assertTurn(seat)) return { ok: false, error: '還沒輪到你' };
    const r = E.discard(this.state, seat, tile);
    if (!r.ok) return r;
    this.afterEngine();
    return { ok: true };
  }

  claim(seat, action) {
    if (!this.state || this.controlledByAi(seat) || this.isTing(seat)) return { ok: false };
    let r;
    if (this.state.phase === 'claim') r = E.respondClaim(this.state, seat, action);
    else if (this.state.phase === 'rob') r = E.respondRob(this.state, seat, action);
    else return { ok: false, error: '現在不能叫牌' };
    if (!r.ok) return r;
    this.afterEngine();
    return { ok: true };
  }

  kong(seat, action) {
    if (!this.assertTurn(seat)) return { ok: false };
    const r = E.kong(this.state, seat, action);
    if (!r || !r.ok) return { ok: false, error: '不能槓' };
    this.afterEngine();
    return { ok: true };
  }

  tsumo(seat) {
    if (!this.assertTurn(seat)) return { ok: false };
    const r = E.tsumo(this.state, seat);
    if (!r.ok) return { ok: false, error: '不能自摸' };
    this.afterEngine();
    return { ok: true };
  }

  addAnger(seat, delta, line) {
    const s = this.seats[seat];
    s.anger = Math.min(100, s.anger + delta);
    if (s.anger >= 100 && this.mode === 'table') {
      this.startBrawl(seat, line || '受夠了！不打了！掀桌！！');
      return true;
    }
    return false;
  }

  peek(seat, target) {
    if (!this.state || this.mode !== 'table') return;
    if (target === seat || target < 0 || target > 3) return;
    const hand = E.sortTiles(this.state.players[target].hand.slice());
    const peeker = this.seats[seat];
    const catchProb = Math.min(0.85, 0.42 + (peeker.peekCount || 0) * 0.14);
    peeker.peekCount = (peeker.peekCount || 0) + 1;
    const caught = Math.random() < catchProb;
    this.send(seat, {
      t: 'peek',
      target,
      name: this.seats[target].nickname || this.seats[target].charName,
      hand,
      caught,
    });
    this.broadcastSpectators({
      t: 'peekShow',
      from: seat,
      target,
      fromName: peeker.nickname || peeker.charName,
      targetName: this.seats[target].nickname || this.seats[target].charName,
      caught,
    });
    if (caught) {
      this.send(target, { t: 'caught', from: seat, name: peeker.nickname || peeker.charName });
      this.send(seat, { t: 'note', text: '被抓到偷看了！' });
      this.addAnger(target, 35, '一直偷看我！不打了！掀桌！！');
    } else {
      this.addAnger(target, 12);
      this.send(target, { t: 'note', text: '咦？剛剛好像有人在看…' });
    }
    this.pushState();
  }

  throwTile(seat, target, tile) {
    if (!this.assertTurn(seat)) return { ok: false, error: '還沒輪到你' };
    if (target === seat || target < 0 || target > 3) return { ok: false };
    const r = E.discard(this.state, seat, tile);
    if (!r.ok) return r;
    this.lastFx = { type: 'throw', from: seat, to: target, tile };
    this.broadcastAll({ t: 'throwFx', from: seat, to: target, tile });
    const flipped = this.addAnger(target, 40, '敢拿牌砸我！？不打了！掀桌！！');
    if (!flipped) this.afterEngine();
    else this.pushState();
    return { ok: true };
  }

  flip(seat, line) {
    if (!this.started || this.mode === 'brawl') return;
    const s = this.seats[seat];
    if (!s || s.ai) return;
    this.startBrawl(seat, line || '牌運太差啦！掀桌！！');
  }

  startBrawl(seat, line) {
    if (this.mode === 'brawl') return;
    this.mode = 'brawl';
    if (this.claimTimer) { clearTimeout(this.claimTimer); this.claimTimer = null; }
    this.clearTurnTimer();
    const fighters = this.seats.map((s) => ({
      seat: s.seat,
      kind: s.kind,
      name: s.nickname || s.charName,
      human: !this.controlledByAi(s.seat),
    }));
    const who = this.seats[seat];
    this.brawl = Brawl.createBrawl(fighters, {
      name: who ? (who.nickname || who.charName) : '',
      line,
      seat,
    });
    this.handLedger.brawled = true;
    this.noteFurniture(seat, 'table');
    this.broadcastAll({ t: 'brawlStart', trigger: seat, line });
    this.pushState();
    let last = Date.now();
    this.brawlTimer = setInterval(() => {
      if (!this.brawl || this.mode !== 'brawl') return;
      const now = Date.now();
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      // Refresh who is human-controlled (reconnect / AI takeover).
      for (const f of this.brawl.fighters) f.human = !this.controlledByAi(f.seat);
      Brawl.step(this.brawl, dt);
      for (const ev of this.brawl.events) {
        if (ev.type === 'throwProp') {
          const prop = this.brawl.props[ev.prop];
          this.noteFurniture(ev.seat, prop ? prop.kind : 'other');
        }
      }
      const snap = Brawl.snapshot(this.brawl);
      this.broadcastAll({ t: 'brawl', brawl: snap });
      if (this.brawl.stage === 'over') this.endBrawl();
    }, 40);
  }

  sitBack(seat, ws) {
    if (ws && ws.role === 'tv') {
      if (!this.canControlTable(ws)) return { ok: false, error: '只有電視畫面可以叫大家坐回牌桌' };
    } else {
      const s = this.seats[seat];
      if (!s || s.token !== this.hostToken) return { ok: false, error: '只有房主可以叫大家坐回牌桌' };
    }
    if (this.mode !== 'brawl') return { ok: false };
    this.endBrawl();
    return { ok: true };
  }

  endBrawl() {
    if (this.mode !== 'brawl' || !this.brawl) return;
    if (this.brawlTimer) clearInterval(this.brawlTimer);
    this.brawlTimer = null;
    const res = Brawl.result(this.brawl);
    for (const r of res) {
      const s = this.seats[r.seat];
      s.hp = r.hp;
      s.injury = injuryLevelForHp(r.hp, 100);
      s.anger = 0;
      s.peekCount = 0;
    }
    const summary = res.map((r) => ({
      seat: r.seat,
      name: r.name,
      hp: r.hp,
      injury: injuryLevelForHp(r.hp, 100),
    }));
    for (const r of res) this.handLedger.hp[r.seat] = r.hp;
    this.brawl = null;
    this.mode = 'table';
    this.broadcastAll({ t: 'brawlEnd', summary });
    this.closeInterruptedHand();
    this.settleHand();
    this.pushState();
  }

  nextHand(seat) {
    if (!this.state || this.state.phase !== 'over') return;
    if (this.match.finished) {
      this.match = E.newMatch({
        names: this.seats.map((s) => s.nickname || s.charName),
        dealer: 0,
      });
    }
    this.beginHand();
  }

  brawlInput(seat, msg) {
    if (this.mode !== 'brawl' || !this.brawl) return;
    if (this.controlledByAi(seat)) return;
    Brawl.setInput(this.brawl, seat, msg);
  }

  // Snapshot for the in-page host, so a reload of the host's tab does not lose the game.
  serialize() {
    return JSON.parse(JSON.stringify({
      code: this.code, pinHash: this.pinHash, hostToken: this.hostToken, started: this.started,
      tvMode: this.tvMode, firstHumanToken: this.firstHumanToken, handNo: this.handNo,
      seats: this.seats.map((s) => ({
        nickname: s.nickname, token: s.token, ai: s.ai, ting: !!s.ting, anger: s.anger, peekCount: s.peekCount, hp: s.hp, injury: s.injury,
      })),
      spectators: this.spectators.map((s) => ({ token: s.token, nickname: s.nickname })),
      match: this.match,
      state: this.state && Object.assign({}, this.state, { match: null }),
      assets: this.assets, assetsAtHandStart: this.assetsAtHandStart,
      handLedger: this.handLedger, settlement: this.settlement,
    }));
  }

  static restore(d) {
    const room = new Room(d.code, { tvMode: d.tvMode });
    for (const k of ['pinHash', 'hostToken', 'started', 'firstHumanToken', 'handNo', 'assets', 'assetsAtHandStart', 'handLedger', 'settlement']) room[k] = d[k];
    d.seats.forEach((s, i) => Object.assign(room.seats[i], s, { aiTakeover: !!(d.started && s.token && !s.ai) }));
    room.spectators = d.spectators.map((s) => ({ token: s.token, nickname: s.nickname, ws: null, connected: false }));
    room.match = d.match;
    if (room.match) room.match.rng = Math.random;
    room.state = d.state;
    if (room.state) room.state.match = room.match;
    return room;
  }

  debug(seat, msg) {
    if (typeof process === 'undefined' || process.env.ALLOW_TEST_HOOKS !== '1') return;
    if (seat == null || seat < 0) return;
    if (msg.op === 'anger' && this.seats[msg.target]) {
      this.seats[msg.target].anger = msg.value | 0;
      this.pushState();
    }
    if (msg.op === 'hp' && this.brawl) {
      const f = this.brawl.fighters.find((x) => x.seat === (msg.target | 0));
      if (f) { f.hp = msg.value | 0; if (f.hp <= 0) f.ko = true; }
    }
    if (msg.op === 'forceSettle' && this.state) {
      this.handLedger.brawled = true;
      this.handLedger.hp = Array.isArray(msg.hp) ? msg.hp.map((n) => n | 0) : [0, 72, 40, 100];
      this.handLedger.furniture = [[], [], [], []];
      this.noteFurniture(0, 'table');
      this.noteFurniture(1, 'chair');
      this.noteFurniture(2, 'cup');
      this.noteFurniture(2, 'cushion');
      this.noteFurniture(3, 'tiles');
      if (this.state.phase !== 'over') {
        this.state.phase = 'over';
        this.state.result = msg.win
          ? { type: 'win', winType: msg.winType || 'tsumo', winner: msg.winner == null ? 0 : msg.winner | 0, discarder: msg.discarder == null ? 1 : msg.discarder | 0, tai: msg.tai == null ? 3 : msg.tai | 0, items: [], concealed: [] }
          : { type: 'draw', tenpai: [false, false, false, false], dealerStays: true };
      }
      this.settleHand();
      this.pushState();
    }
    if (msg.op === 'forcePeekCatch') {
      // next peek uses Math.random; tests can inspect privacy without forcing catch
    }
  }
}

class RoomHub {
  constructor() {
    this.rooms = new Map();
  }

  // Drop rooms nobody has been connected to for a while.
  sweep(now) {
    const t = now || Date.now();
    for (const [code, room] of this.rooms) {
      if (!room.isEmpty()) { room.emptySince = 0; continue; }
      if (!room.emptySince) { room.emptySince = t; continue; }
      if (t - room.emptySince >= EMPTY_ROOM_MS) {
        room.closed = true;
        room.clearTimers();
        this.rooms.delete(code);
      }
    }
  }

  create(opts) {
    const code = makeCode(this.rooms);
    const room = new Room(code, opts || {});
    this.rooms.set(code, room);
    return room;
  }

  get(code) {
    return this.rooms.get(String(code || '').toUpperCase()) || null;
  }

  checkPin(room, pin) {
    if (!room.pinHash) return true;
    return hashPin(pin) === room.pinHash;
  }
}

module.exports = { RoomHub, Room, SEAT_KINDS, SEAT_NAMES, injuryLevelForHp, GRACE_MS, TURN_MS, EMPTY_ROOM_MS };
