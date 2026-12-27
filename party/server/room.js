'use strict';
const crypto = require('crypto');
const { TEAMS, ANIMALS, BOT_NAMES } = require('./teams.js');
const BANK = require('./questions.js');
const GAMES = { few: require('./games/few.js'), dragon: require('./games/dragon.js'), nian: require('./games/nian.js') };
const ORDER = ['few', 'dragon', 'nian'];
const POINTS = [10, 8, 7, 6, 5, 4, 3, 2, 1, 1];
const MAX_HUMANS = 80, SEATS = 5, OFFLINE_AUTO = 4, AFK = 14; // AFK：連著線但沒在玩，電腦暫時代班，一碰手機就換回本人
// 每一步動畫說明的秒數；播完自動進入試玩
const TUT = { few: [7, 7, 7.5, 6], dragon: [6.5, 7, 7.5, 6], nian: [6.5, 7, 6, 7.5, 6.5] };
const SEAT = 180, TALK = 90, AWARD = 120; // 估計秒數：分隊後找隊友坐好、每關主持人講話＋看成績、最後頒獎
const LIVE = ['intro', 'official', 'count', 'play']; // 可以暫停、重來、停止的階段
const RESUME = 3; // 按繼續後倒數幾秒才真的開始
// 遙控器能做的事（踢人、改題目只能在大螢幕）
const REMOTE = ['cfg', 'split', 'lobby', 'game', 'go', 'try', 'tut', 'step', 'pause', 'redo', 'stop', 'skip', 'final', 'mus', 'nm'];
const id = (n = 9) => crypto.randomBytes(n).toString('base64url');
const cleanName = (s) => Array.from(String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, '').trim()).slice(0, 8).join('');

class Room {
  constructor(code) {
    this.code = code; this.hostToken = id(18); this.players = new Map(); this.roster = {}; this.screens = new Set(); this.remotes = new Set(); this.remoteToken = id(18); this.pairKey = null; this.acR = 0; this.began = 0;
    this.phase = 'lobby'; this.mode = 'auto'; this.count = 0; this.game = null; this.gameName = null; this.prac = false; this.step = 0; this.played = []; this.total = {}; this.result = null;
    this.mus = 2; this.names = 1; this.paused = false; this.rs = 0; this.custom = []; this.useBank = true; this.dirty = new Set(); this.all = null; this.full = true; this.acc = { s: 0, p: 0 }; this.idle = 0; this.created = Date.now();
  }
  get questions() { const q = [...this.custom, ...(this.useBank ? BANK : [])]; return q.length >= 1 ? q : BANK; }
  // ---- 名單 ----
  liveTeams() { return Object.keys(this.roster).map(Number).sort((a, b) => a - b); }
  members(t) { return (this.roster[t] || []).map((i) => this.players.get(i)).filter(Boolean); }
  humans() { return [...this.players.values()].filter((p) => !p.bot); }
  join(conn, m) {
    let p = m.token && [...this.players.values()].find((q) => q.token === m.token);
    if (!p) {
      const name = cleanName(m.name); if (!name) return { err: '請輸入名字' };
      if (this.humans().length >= MAX_HUMANS) return { err: '這個派對已經滿了' };
      p = { id: id(6), token: id(18), name: this.unique(name), animal: ANIMALS.includes(m.animal) ? m.animal : ANIMALS[Math.floor(Math.random() * ANIMALS.length)], team: null, want: null, bot: false, auto: false, off: 0, conn: null };
      this.players.set(p.id, p);
      if (this.phase !== 'lobby') this.seatLate(p);
    } else if (this.phase === 'lobby') { const name = cleanName(m.name); if (name && name !== p.name) p.name = this.unique(name, p); if (ANIMALS.includes(m.animal)) p.animal = m.animal; }
    if (p.conn && p.conn !== conn) { p.conn.send({ t: 'bye', why: '你在另一個視窗加入了' }); p.conn.player = null; }
    p.conn = conn; p.off = 0; p.auto = false; conn.player = p; conn.room = this; this.full = true;
    conn.send({ t: 'ok', code: this.code, token: p.token }); this.sendPhone(p, true); return {};
  }
  unique(name, self) { const used = new Set([...this.players.values()].filter((q) => q !== self).map((q) => q.name)); let n = name, i = 2; while (used.has(n)) n = Array.from(name).slice(0, 6).join('') + i++; return n; }
  seatLate(p) {
    let best = null; for (const t of this.liveTeams()) { const h = this.members(t).filter((q) => !q.bot).length; if (!best || h < best.h) best = { t, h }; }
    if (!best) return; p.team = best.t; const list = this.roster[best.t], i = list.findIndex((x) => this.players.get(x) && this.players.get(x).bot);
    if (i >= 0) { const b = this.players.get(list[i]); if (this.game && this.game.gone) this.game.gone(b); this.players.delete(b.id); list[i] = p.id; } else list.push(p.id);
    for (const q of this.members(best.t)) if (q.conn) this.sendPhone(q, true);
  }
  drop(conn) { const p = conn.player; if (p && p.conn === conn) { p.conn = null; if (this.game && this.game.gone && p.team !== null) this.game.gone(p); this.full = true; } if (this.screens.delete(conn) || this.remotes.delete(conn)) this.full = true; }
  remove(p) { this.players.delete(p.id); if (p.team !== null && this.roster[p.team]) this.roster[p.team] = this.roster[p.team].filter((x) => x !== p.id); if (p.conn) { p.conn.send({ t: 'bye', why: '主持人請你重新加入' }); p.conn.player = null; } this.full = true; }
  autoCount() { const n = this.humans().length; return Math.max(3, Math.min(10, Math.ceil(n / SEATS))); }
  split() {
    for (const p of [...this.players.values()]) if (p.bot || (!p.conn && p.off > 180)) this.players.delete(p.id);
    const hs = this.humans(), n = this.count || this.autoCount(); this.roster = {};
    let ids = TEAMS.map((t) => t.i).slice(0, n);
    if (this.mode === 'pick') { const w = [...new Set(hs.map((p) => p.want).filter((x) => x !== null))]; ids = [...new Set([...w, ...ids])].slice(0, Math.max(w.length, 3, Math.min(n, 10))).sort((a, b) => a - b); }
    for (const t of ids) this.roster[t] = [];
    const small = () => ids.slice().sort((a, b) => this.roster[a].length - this.roster[b].length || a - b)[0];
    const sh = hs.slice().sort(() => Math.random() - 0.5);
    if (this.mode === 'pick') for (const p of sh) if (p.want !== null) { p.team = p.want; this.roster[p.team].push(p.id); }
    for (const p of sh) if (this.mode !== 'pick' || p.want === null) { p.team = small(); this.roster[p.team].push(p.id); }
    const names = BOT_NAMES.slice().sort(() => Math.random() - 0.5); let k = 0;
    for (const t of ids) while (this.roster[t].length < SEATS) { const b = { id: id(6), token: null, name: this.unique(names[k % names.length]), animal: ANIMALS[(k * 3 + t) % 10], team: t, want: null, bot: true, auto: true, off: 0, conn: null }; k++; this.players.set(b.id, b); this.roster[t].push(b.id); }
    this.total = {}; for (const t of ids) this.total[t] = 0; this.played = []; this.phase = 'teams'; this.result = null; this.push('teams');
  }
  // ---- 主持人手機遙控 ----
  newKey() { this.pairKey = { k: id(9), exp: Date.now() + 120000 }; return this.pairKey.k; } // 只能用一次，兩分鐘內有效
  pairRemote(m) {
    if (typeof m.token === 'string' && m.token === this.remoteToken) return this.remoteToken;
    const p = this.pairKey; if (!p || typeof m.key !== 'string' || m.key !== p.k || Date.now() > p.exp) return null;
    this.pairKey = null; return this.remoteToken;
  }
  unpair() { this.remoteToken = id(18); this.pairKey = null; for (const c of this.remotes) { c.send({ t: 'noremote' }); c.isRemote = false; c.room = null; } this.remotes.clear(); this.full = true; }
  remote(m) { if (REMOTE.includes(m.a) && m.ph === this.phase) this.host(m); } // 畫面已經換了的舊指令不算
  remoteState() {
    const hs = this.humans();
    return { t: 'rs', ...this.common(), mus: this.mus, nm: this.names, code: this.code, mode: this.mode, count: this.count, auto: this.autoCount(), n: hs.length, on: hs.filter((p) => p.conn).length, played: this.played, teams: this.liveTeams().length, left: this.phase === 'play' && this.game ? Math.max(0, Math.ceil(this.game.over ? 0 : this.game.left)) : null, scr: this.screens.size, ...this.timing() };
  }
  // ---- 時間預估（秒）：照遊戲設定的上限算，中間加上主持人講話、看成績的時間 ----
  gameSecs(g) { return TUT[g].reduce((a, b) => a + b, 0) + 10.8 + GAMES[g].secs[0] + GAMES[g].secs[1]; }
  gameLeft() { // 現在這一關還要多久；不在關卡中就是 null
    const g = this.gameName, ph = this.phase; if (!g || ![...LIVE, 'ready'].includes(ph)) return null; const [pr, re] = GAMES[g].secs, cd = Math.max(0, this.cd);
    if (ph === 'intro') return cd + TUT[g].slice(this.step + 1).reduce((a, b) => a + b, 0) + 3.6 + pr + 7.2 + re;
    if (ph === 'ready') return 7.2 + re; if (ph === 'official') return cd + 3.6 + re; if (ph === 'count') return cd + (this.prac ? pr + 7.2 : 0) + re;
    const x = this.game; return !x ? 0 : (x.over ? 0 : x.remain ? x.remain() : Math.max(0, x.left)) + (this.prac ? 7.2 + re : 0);
  }
  timing() {
    const now = this.gameLeft(), todo = Object.keys(GAMES).filter((g) => !this.played.includes(g) && !(now !== null && g === this.gameName));
    return { el: this.began ? Math.round((Date.now() - this.began) / 1000) : null, gl: now === null ? null : Math.round(now), rest: this.phase === 'final' ? 0 : Math.round((this.phase === 'lobby' ? SEAT : this.phase === 'teams' && !this.played.length ? Math.max(0, SEAT - (Date.now() - this.began) / 1000) : 0) + (now === null ? 0 : now + TALK) + todo.reduce((a, g) => a + this.gameSecs(g) + TALK, 0) + AWARD), est: Object.fromEntries(Object.keys(GAMES).map((g) => [g, Math.round(this.gameSecs(g) / 60)])) };
  }
  sendRemotes() { if (!this.remotes.size) return; const s = JSON.stringify(this.remoteState()); for (const c of this.remotes) c.raw(s); this.acR = 0; }
  // ---- 主持人 ----
  host(m) {
    const a = m.a;
    if (a === 'cfg' && this.phase === 'lobby') {
      if (m.mode === 'auto' || m.mode === 'pick') { this.mode = m.mode; }
      if (Number.isInteger(m.count) && (m.count === 0 || (m.count >= 3 && m.count <= 10))) this.count = m.count;
      this.push('cfg');
    } else if (a === 'qs' && Array.isArray(m.qs)) {
      this.custom = m.qs.slice(0, 60).filter((q) => Array.isArray(q) && (q.length === 3 || q.length === 6)).map((q) => q.map((x, i) => Array.from(String(x).trim()).slice(0, i > 3 || /^[\x00-\x7f]*$/.test(String(x)) ? (i % 3 ? 22 : 70) : i === 3 ? 70 : i ? 10 : 30).join(''))).filter((q) => q.every(Boolean)); this.useBank = m.bank !== false; this.full = true;
    } else if (a === 'nm') { this.names = m.v ? 1 : 0; this.full = true; // 舞龍點名：1 開、0 關
    } else if (a === 'mus' && Number.isInteger(m.v) && m.v >= 0 && m.v <= 3) { this.mus = m.v; this.full = true; // 配樂音量：0 關、1 小、2 中、3 大
    } else if (a === 'split' && (this.phase === 'lobby' || this.phase === 'teams')) { if (this.phase === 'lobby') this.began = Date.now(); this.split(); }
    else if (a === 'lobby') { for (const p of [...this.players.values()]) if (p.bot) this.players.delete(p.id); else p.team = null; this.roster = {}; this.clear(); this.phase = 'lobby'; this.began = 0; this.push('lobby'); }
    else if (a === 'game' && GAMES[m.g] && ['teams', 'result', 'intro', 'ready', 'final'].includes(this.phase)) { this.gameName = m.g; this.game = null; this.prac = false; this.startTut(0); }
    else if (a === 'step' && this.phase === 'intro' && Number.isInteger(m.d)) this.startTut(Math.max(0, Math.min(TUT[this.gameName].length - 1, this.step + (m.d > 0 ? 1 : m.d < 0 ? -1 : 0))));
    else if (a === 'tut' && this.phase === 'ready') this.startTut(0);
    else if (a === 'try' && ['intro', 'ready'].includes(this.phase)) this.startCount(true);
    else if (a === 'go' && ['intro', 'ready'].includes(this.phase)) { this.phase = 'official'; this.cd = 3.6; this.push('official'); }
    else if (a === 'pause' && LIVE.includes(this.phase)) this.setPause(typeof m.on === 'boolean' ? m.on : !this.paused || this.rs > 0);
    else if (a === 'redo' && (LIVE.includes(this.phase) || this.phase === 'ready' || this.phase === 'result')) this.redo();
    else if (a === 'stop' && (LIVE.includes(this.phase) || this.phase === 'ready')) { this.clear(); this.prac = false; this.phase = 'teams'; this.push('teams'); }
    else if (a === 'skip' && this.phase === 'play' && this.game) { this.paused = false; this.rs = 0; this.game.skip(); this.push('pause'); }
    else if (a === 'final' && ['result', 'teams'].includes(this.phase)) { this.phase = 'final'; this.push('final'); }
    else if (a === 'kick') { const p = this.players.get(m.id); if (p && !p.bot && this.phase === 'lobby') this.remove(p); }
  }
  clear() { this.game = null; this.paused = false; this.rs = 0; }
  setPause(on) {
    if (on) { this.paused = true; this.rs = 0; if (this.game && this.game.release) this.game.release(); }
    else if (!this.paused) return;
    else if (this.phase === 'play') this.rs = RESUME; // 倒數完才繼續，讓大家準備好
    else { this.paused = false; if (this.phase === 'intro') return this.startTut(this.step); }
    this.push('pause');
  }
  /* 重新開始這關：說明從頭播、試玩重來、正式比賽重新宣告；已經結算的會先收回這關的分數 */
  redo() {
    const ph = this.phase;
    if (ph === 'result') { for (const x of this.result.rows) this.total[x.t] -= x.pt; const i = this.played.lastIndexOf(this.result.game); if (i >= 0) this.played.splice(i, 1); this.gameName = this.result.game; this.result = null; this.prac = false; }
    this.clear();
    if (ph === 'intro') this.startTut(0); else if (this.prac) this.startCount(true); else { this.phase = 'official'; this.cd = 3.6; this.push('official'); }
  }
  startTut(i) { this.phase = 'intro'; this.step = i; this.cd = TUT[this.gameName][i]; this.push('step'); }
  startCount(prac) { this.prac = prac; this.phase = 'count'; this.cd = 3.6; this.push('count'); }
  finish() {
    if (this.prac) { this.game = null; this.phase = 'ready'; this.paused = false; this.push('ready'); return; } // 試玩不計分
    const g = this.game, ts = this.liveTeams().sort((a, b) => g.value(b) - g.value(a)), mul = g.name === 'nian' ? 2 : 1, rows = [];
    ts.forEach((t, i) => { const r = i && g.value(t) === g.value(ts[i - 1]) ? rows[i - 1].rank : i + 1; const pt = g.value(t) > 0 ? POINTS[r - 1] * mul : 0; this.total[t] = (this.total[t] || 0) + pt; rows.push({ t, rank: r, pt, label: g.label(t), total: this.total[t] }); });
    this.result = { game: g.name, rows, win: g.win, awards: g.awards ? g.awards() : [], mul }; this.played.push(g.name); this.phase = 'result'; this.game = null; this.paused = false; this.push('result');
  }
  input(p, m) {
    if (this.phase === 'lobby') {
      if (m.a === 'want' && this.mode === 'pick' && (m.v === null || (Number.isInteger(m.v) && m.v >= 0 && m.v < 10))) { p.want = m.v; this.full = true; for (const q of this.humans()) if (q.conn) this.dirty.add(q.id); }
      if (m.a === 'animal' && ANIMALS.includes(m.v)) { p.animal = m.v; this.full = true; this.sendPhone(p, true); }
      return;
    }
    if (this.phase === 'play' && this.game && !this.paused && p.team !== null) { p.afk = 0; if (p.auto) { p.auto = false; if (this.game.gone) this.game.gone(p); } this.game.input(p, m); }
  }
  // ---- 傳送 ----
  push(ev) { this.all = ev; this.full = true; }
  teamPush(t) { for (const i of this.roster[t] || []) this.dirty.add(i); }
  common() { return { ph: this.phase, pause: this.paused ? 1 : 0, rs: Math.ceil(this.rs), game: this.gameName, prac: this.prac ? 1 : 0, step: this.step, steps: this.gameName ? TUT[this.gameName].length : 0, cd: this.phase === 'count' ? Math.max(0, Math.ceil(this.cd - 0.6)) : 0 }; }
  sendPhone(p, withMe) {
    if (!p.conn) return; const o = { t: 's', ...this.common() };
    if (withMe) o.me = { id: p.id, name: p.name, animal: p.animal, team: p.team, code: this.code, mates: p.team === null ? [] : this.members(p.team).map((q) => ({ id: q.id, name: q.name, animal: q.animal, bot: q.bot ? 1 : 0 })) };
    if (this.phase === 'lobby') { o.mode = this.mode; o.want = p.want; if (this.mode === 'pick') { o.cnt = TEAMS.map((t) => this.humans().filter((q) => q.want === t.i).length); } }
    if (this.phase === 'play' && this.game && p.team !== null) o.g = this.game.phone(p);
    if ((this.phase === 'result' || this.phase === 'final') && p.team !== null) { const r = this.result && this.result.rows.find((x) => x.t === p.team); const rk = this.ranking(); o.r = { row: r || null, total: this.total[p.team] || 0, rank: rk.find((x) => x.t === p.team).rank, of: rk.length, win: this.result ? this.result.win : undefined }; }
    p.conn.send(o);
  }
  ranking() { const ts = this.liveTeams().sort((a, b) => this.total[b] - this.total[a]), out = []; ts.forEach((t, i) => out.push({ t, total: this.total[t], rank: i && this.total[t] === this.total[ts[i - 1]] ? out[i - 1].rank : i + 1 })); return out; }
  screenFull(ev) {
    return { t: 'full', ev, ...this.common(), mus: this.mus, nm: this.names, rem: this.remotes.size, code: this.code, mode: this.mode, count: this.count, auto: this.autoCount(), played: this.played, nq: this.custom.length, bank: this.useBank ? 1 : 0,
      players: [...this.players.values()].map((p) => ({ id: p.id, name: p.name, animal: p.animal, team: this.phase === 'lobby' ? p.want : p.team, bot: p.bot ? 1 : 0, on: p.conn || p.bot ? 1 : 0 })), roster: this.roster, total: this.total, result: this.phase === 'result' ? this.result : null, rank: this.liveTeams().length ? this.ranking() : [], g: this.phase === 'play' && this.game ? this.game.screen() : null };
  }
  sendScreens(o) { if (!this.screens.size) return; const s = JSON.stringify(o); for (const c of this.screens) c.raw(s); }
  tick(dt) {
    let alive = this.screens.size > 0 || this.remotes.size > 0;
    for (const p of this.players.values()) { if (p.bot) continue; if (p.conn) { alive = true; p.off = 0; const act = this.phase === 'play' && this.gameName !== 'few' && !this.paused; if (!act || (this.game.hold && this.game.hold.has && this.game.hold.has(p.id) && !p.auto)) p.afk = 0; else p.afk = (p.afk || 0) + dt; p.auto = p.afk > AFK; } else { p.off += dt; if (!p.auto && p.off > OFFLINE_AUTO) p.auto = true; } }
    this.idle = alive ? 0 : this.idle + dt;
    if (this.paused && this.rs > 0) { const b = Math.ceil(this.rs); this.rs -= dt; if (this.rs <= 0) { this.rs = 0; this.paused = false; this.push('pause'); } else if (Math.ceil(this.rs) !== b) this.push('pause'); }
    if (!this.paused) {
      if (this.phase === 'intro') { this.cd -= dt; if (this.cd <= 0) { if (this.step + 1 < TUT[this.gameName].length) this.startTut(this.step + 1); else this.startCount(true); } }
      else if (this.phase === 'official') { this.cd -= dt; if (this.cd <= 0) this.startCount(false); }
      else if (this.phase === 'count') { const b = Math.ceil(this.cd - 0.6); this.cd -= dt; if (this.cd <= 0) { this.phase = 'play'; this.game = new GAMES[this.gameName](this, this.prac); this.push('play'); } else if (Math.ceil(this.cd - 0.6) !== b) this.push('cd'); }
      else if (this.phase === 'play' && this.game && this.game.tick(dt)) this.finish();
    }
    // 傳給手機：重要事件立刻全部送，平常只送有變化的隊伍
    const G = this.game && this.game.constructor; this.acc.p += dt; this.acc.s += dt;
    if (this.all) { for (const p of this.players.values()) if (p.conn) this.sendPhone(p, ['teams', 'lobby', 'cfg'].includes(this.all)); this.dirty.clear(); this.acc.p = 0; }
    else if (G && this.phase === 'play' && !this.paused && G.phoneHz && this.acc.p >= 1 / G.phoneHz) { this.acc.p = 0; for (const p of this.players.values()) if (p.conn) this.sendPhone(p); this.dirty.clear(); }
    else if (this.dirty.size) { for (const i of this.dirty) { const p = this.players.get(i); if (p) this.sendPhone(p); } this.dirty.clear(); }
    this.acR += dt; if (this.full || (this.acR >= 1 && this.phase === 'play')) this.sendRemotes();
    if (this.full) { this.sendScreens(this.screenFull(this.all)); this.full = false; this.acc.s = 0; }
    else if (G && this.phase === 'play' && !this.paused && this.acc.s >= 1 / G.screenHz) { this.acc.s = 0; this.sendScreens({ t: 'g', g: this.game.screen() }); }
    this.all = null;
  }
}
class Hub {
  constructor() { this.rooms = new Map(); }
  create() {
    if (this.rooms.size >= 60) { const old = [...this.rooms.values()].sort((a, b) => b.idle - a.idle)[0]; if (old.idle < 60) return null; this.rooms.delete(old.code); }
    const A = 'ACDEFGHJKMNPQRTUVWXY3479'; let c; do { c = Array.from({ length: 4 }, () => A[crypto.randomInt(A.length)]).join(''); } while (this.rooms.has(c));
    const r = new Room(c); this.rooms.set(c, r); return r;
  }
  get(c) { return this.rooms.get(String(c || '').toUpperCase().trim()); }
  tick(dt) { for (const r of this.rooms.values()) { try { r.tick(dt); } catch (e) { console.error('room', r.code, e); } if (r.idle > 1800) this.rooms.delete(r.code); } }
}
module.exports = { Hub, Room, GAMES, ORDER };
