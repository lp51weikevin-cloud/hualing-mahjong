'use strict';
const crypto = require('crypto');
const { TEAMS, ANIMALS, BOT_NAMES } = require('./teams.js');
const BANK = require('./questions.js');
const GAMES = { few: require('./games/few.js'), dragon: require('./games/dragon.js'), nian: require('./games/nian.js') };
const ORDER = ['few', 'dragon', 'nian'];

const MAX_HUMANS = 80, SEATS = 5, OFFLINE_AUTO = 4, AFK = 14; // AFK：連著線但沒在玩，電腦暫時代班，一碰手機就換回本人
// 每一步動畫說明的秒數；播完自動進入試玩
const TUT = { few: [7, 7, 7.5, 6], dragon: [6.5, 7, 7.5, 6], nian: [6.5, 7, 6, 7.5, 6.5] };
const LIVE = ['intro', 'official', 'count', 'play']; // 可以暫停、重來、停止的階段
const RESUME = 3; // 按繼續後倒數幾秒才真的開始
// 遙控器能做的事（踢人、改題目只能在大螢幕）
const REMOTE = ['cfg', 'split', 'mix', 'lobby', 'game', 'go', 'try', 'tut', 'step', 'pause', 'redo', 'stop', 'skip', 'rest', 'resume', 'mus', 'qn'];
const id = (n = 9) => crypto.randomBytes(n).toString('base64url');
// 名字長度用寬度算：中文 1 個字算 2，英文字母算 1，最多 20（中文 10 字、英文 20 字母）
const NAME_MAX = 20, wide = (c) => (c.codePointAt(0) < 0x2e80 ? 1 : 2);
const cutName = (s, max = NAME_MAX) => { let w = 0, o = ''; for (const c of s) { w += wide(c); if (w > max) break; o += c; } return o.trim(); };
const cleanName = (s) => cutName(Array.from(String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, '').trim()).join(''));

class Room {
  constructor(code) {
    this.code = code; this.hostToken = id(18); this.players = new Map(); this.roster = {}; this.screens = new Set(); this.remotes = new Set(); this.remoteToken = id(18); this.pairKey = null; this.acR = 0;
    this.phase = 'lobby'; this.mode = 'auto'; this.count = 0; this.game = null; this.gameName = null; this.prac = false; this.step = 0; this.played = []; this.result = null;
    this.mus = 2; this.cap = 6; this.qn = 6; this.used = new Set(); this.seq = 0; this.paused = false; this.rs = 0; this.custom = []; this.useBank = true; this.dirty = new Set(); this.all = null; this.full = true; this.acc = { s: 0, p: 0 }; this.idle = 0; this.created = Date.now();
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
      p = { id: id(6), token: id(18), name: this.unique(name), animal: ANIMALS.includes(m.animal) ? m.animal : ANIMALS[Math.floor(Math.random() * ANIMALS.length)], team: null, want: null, wantAt: 0, bot: false, auto: false, off: 0, conn: null };
      this.players.set(p.id, p);
      if (this.phase !== 'lobby') this.seatLate(p);
    } else if (this.phase === 'lobby') { const name = cleanName(m.name); if (name && name !== p.name) p.name = this.unique(name, p); if (ANIMALS.includes(m.animal)) p.animal = m.animal; }
    if (p.conn && p.conn !== conn) { p.conn.send({ t: 'bye', why: '你在另一個視窗加入了' }); p.conn.player = null; }
    p.conn = conn; p.off = 0; p.auto = false; conn.player = p; conn.room = this; this.full = true;
    if (this.phase === 'lobby' && this.mode === 'pick') for (const q of this.humans()) if (q.conn) this.dirty.add(q.id); // 人變多，隊數和上限可能跟著變
    conn.send({ t: 'ok', code: this.code, token: p.token }); this.sendPhone(p, true); return {};
  }
  unique(name, self) { const used = new Set([...this.players.values()].filter((q) => q !== self).map((q) => q.name)); let n = name, i = 2; while (used.has(n)) n = cutName(name, NAME_MAX - 2) + i++; return n; }
  seatLate(p) {
    let best = null; for (const t of this.liveTeams()) { const h = this.members(t).filter((q) => !q.bot).length; if (!best || h < best.h) best = { t, h }; }
    if (!best) return; p.team = best.t; const list = this.roster[best.t], i = list.findIndex((x) => this.players.get(x) && this.players.get(x).bot);
    if (i >= 0) { const b = this.players.get(list[i]); if (this.game && this.game.gone) this.game.gone(b); this.players.delete(b.id); list[i] = p.id; } else list.push(p.id);
    for (const q of this.members(best.t)) if (q.conn) this.sendPhone(q, true);
  }
  drop(conn) { const p = conn.player; if (p && p.conn === conn) { p.conn = null; if (this.game && this.game.gone && p.team !== null) this.game.gone(p); this.full = true; } if (this.screens.delete(conn) || this.remotes.delete(conn)) this.full = true; }
  remove(p) { this.players.delete(p.id); if (p.team !== null && this.roster[p.team]) this.roster[p.team] = this.roster[p.team].filter((x) => x !== p.id); if (p.conn) { p.conn.send({ t: 'bye', why: '主持人請你重新加入' }); p.conn.player = null; } this.full = true; }
  // 隊數寧可少開：15 人以上每隊都有 5 個以上真人，不用電腦補
  autoCount() { const n = this.humans().length; return Math.max(3, Math.min(10, Math.floor(n / SEATS))); }
  // 自己選隊：開幾隊、每隊最多幾人（位子一定夠所有人坐）
  pickTeams() { return this.count || this.autoCount(); }
  pickCap() { return Math.max(this.cap, Math.ceil(this.humans().length / this.pickTeams())); }
  wants(t) { return this.humans().filter((q) => q.want === t).length; }
  /* mix：玩到一半重新分隊，一律隨機。手機鎖著或暫時離線的人不移除，平均分到各隊，回來就能接著玩 */
  split(mix) {
    for (const p of [...this.players.values()]) if (p.bot || (!mix && !p.conn && p.off > 180)) this.players.delete(p.id);
    const pick = this.mode === 'pick' && !mix, hs = this.humans(), n = this.count || this.autoCount(), ids = TEAMS.map((t) => t.i).slice(0, n); this.roster = {};
    for (const t of ids) this.roster[t] = [];
    const bySize = () => ids.slice().sort((a, b) => this.roster[a].length - this.roster[b].length || a - b), put = (p, t) => { p.team = t; this.roster[t].push(p.id); };
    const sh = hs.map((p) => [p, (p.conn ? 0 : 1) + Math.random()]).sort((a, b) => a[1] - b[1]).map((x) => x[0]), chose = (p) => pick && p.want !== null && p.want < n;
    for (const p of hs) p.moved = false;
    for (const p of sh) if (chose(p)) put(p, p.want);
    for (const p of sh) if (!chose(p)) put(p, bySize()[0]);
    // 各隊最多差 1 人：從人最多的隊，把最晚選的人移到人最少的隊
    for (let k = 0; k < 200; k++) {
      const o = bySize(), lo = o[0], hi = o[o.length - 1]; if (this.roster[hi].length - this.roster[lo].length <= 1) break;
      const p = this.members(hi).sort((a, b) => b.wantAt - a.wantAt)[0]; this.roster[hi] = this.roster[hi].filter((x) => x !== p.id); put(p, lo); p.moved = true;
    }
    const names = BOT_NAMES.slice().sort(() => Math.random() - 0.5); let k = 0;
    for (const t of ids) while (this.roster[t].length < SEATS) { const b = { id: id(6), token: null, name: this.unique(names[k % names.length]), animal: ANIMALS[(k * 3 + t) % 10], team: t, want: null, bot: true, auto: true, off: 0, conn: null }; k++; this.players.set(b.id, b); this.roster[t].push(b.id); }
    if (!mix) this.played = []; this.phase = 'teams'; this.result = null; this.push('teams');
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
    return { t: 'rs', ...this.common(), mus: this.mus, qn: this.qn, cap: this.pickCap(), code: this.code, mode: this.mode, count: this.count, auto: this.autoCount(), n: hs.length, on: hs.filter((p) => p.conn).length, played: this.played, teams: this.liveTeams().length, left: this.phase === 'play' && this.game ? Math.max(0, Math.ceil(this.game.over ? 0 : this.game.left)) : null, scr: this.screens.size, ...this.timing() };
  }
  // ---- 時間預估（秒）：照遊戲設定的上限算，中間加上主持人講話、看成績的時間 ----
  secs(g) { return typeof GAMES[g].secs === 'function' ? GAMES[g].secs(this.qn) : GAMES[g].secs; }
  gameSecs(g) { const [a1, b1] = this.secs(g); return TUT[g].reduce((a, b) => a + b, 0) + 10.8 + a1 + b1; }
  gameLeft() { // 現在這一關還要多久；不在關卡中就是 null
    const g = this.gameName, ph = this.phase; if (!g || ![...LIVE, 'ready'].includes(ph)) return null; const [pr, re] = this.secs(g), cd = Math.max(0, this.cd);
    if (ph === 'intro') return cd + TUT[g].slice(this.step + 1).reduce((a, b) => a + b, 0) + 3.6 + pr + 7.2 + re;
    if (ph === 'ready') return 7.2 + re; if (ph === 'official') return cd + 3.6 + re; if (ph === 'count') return cd + (this.prac ? pr + 7.2 : 0) + re;
    const x = this.game; return !x ? 0 : (x.over ? 0 : x.remain ? x.remain() : Math.max(0, x.left)) + (this.prac ? 7.2 + re : 0);
  }
  timing() { const l = this.gameLeft(); return { gl: l === null ? null : Math.round(l), est: Object.fromEntries(Object.keys(GAMES).map((g) => [g, Math.round(this.gameSecs(g) / 60)])) }; }
  sendRemotes() { if (!this.remotes.size) return; const s = JSON.stringify(this.remoteState()); for (const c of this.remotes) c.raw(s); this.acR = 0; }
  // ---- 主持人 ----
  host(m) {
    const a = m.a;
    if (a === 'cfg' && this.phase === 'lobby') {
      if (m.mode === 'auto' || m.mode === 'pick') { this.mode = m.mode; }
      if (Number.isInteger(m.count) && (m.count === 0 || (m.count >= 3 && m.count <= 10))) this.count = m.count;
      if (Number.isInteger(m.cap) && m.cap >= 3 && m.cap <= 20) this.cap = m.cap;
      for (const q of this.humans()) if (q.want !== null && q.want >= this.pickTeams()) q.want = null; // 隊數變少，選到沒開的隊就重選
      this.push('cfg');
    } else if (a === 'qs' && Array.isArray(m.qs)) {
      this.custom = m.qs.slice(0, 60).filter((q) => Array.isArray(q) && (q.length === 3 || q.length === 6)).map((q) => q.map((x, i) => Array.from(String(x).trim()).slice(0, i > 3 || /^[\x00-\x7f]*$/.test(String(x)) ? (i % 3 ? 22 : 70) : i === 3 ? 70 : i ? 10 : 30).join(''))).filter((q) => q.every(Boolean)); this.useBank = m.bank !== false; this.full = true;
    } else if (a === 'mus' && Number.isInteger(m.v) && m.v >= 0 && m.v <= 3) { this.mus = m.v; this.full = true; // 配樂音量：0 關、1 小、2 中、3 大
    } else if (a === 'qn' && [6, 8, 10].includes(m.v) && !['official', 'count', 'play'].includes(this.phase)) { this.qn = m.v; this.full = true; // 少數派一場幾題
    } else if (a === 'split' && this.phase === 'lobby') this.split();
    else if (a === 'mix' && ['teams', 'result', 'break'].includes(this.phase)) this.split(true);
    else if (a === 'lobby') { for (const p of [...this.players.values()]) if (p.bot) this.players.delete(p.id); else p.team = null; this.roster = {}; this.clear(); this.phase = 'lobby'; this.push('lobby'); }
    else if (a === 'game' && GAMES[m.g] && ['teams', 'result', 'intro', 'ready', 'break'].includes(this.phase)) { this.gameName = m.g; this.game = null; this.prac = false; this.startTut(0); }
    else if (a === 'step' && this.phase === 'intro' && Number.isInteger(m.d)) this.startTut(Math.max(0, Math.min(TUT[this.gameName].length - 1, this.step + (m.d > 0 ? 1 : m.d < 0 ? -1 : 0))));
    else if (a === 'tut' && this.phase === 'ready') this.startTut(0);
    else if (a === 'try' && ['intro', 'ready'].includes(this.phase)) this.startCount(true);
    else if (a === 'go' && ['intro', 'ready'].includes(this.phase)) { this.phase = 'official'; this.cd = 3.6; this.push('official'); }
    else if (a === 'pause' && LIVE.includes(this.phase)) this.setPause(typeof m.on === 'boolean' ? m.on : !this.paused || this.rs > 0);
    else if (a === 'redo' && (LIVE.includes(this.phase) || this.phase === 'ready' || this.phase === 'result')) this.redo();
    else if (a === 'stop' && (LIVE.includes(this.phase) || this.phase === 'ready')) { this.clear(); this.prac = false; this.phase = 'teams'; this.push('teams'); }
    else if (a === 'skip' && this.phase === 'play' && this.game) { this.paused = false; this.rs = 0; this.game.skip(); this.push('pause'); }
    else if (a === 'rest' && ['result', 'teams'].includes(this.phase)) { this.phase = 'break'; this.push('teams'); } // 節目中間休息：隊伍留著，晚到的人可以加入
    else if (a === 'resume' && ['result', 'break'].includes(this.phase)) { this.phase = 'teams'; this.push('teams'); }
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
  /* 重新開始這關：說明從頭播、試玩重來、正式比賽重新宣告；已經頒獎的，成績作廢重比 */
  redo() {
    const ph = this.phase;
    if (ph === 'result') { const i = this.played.lastIndexOf(this.result.game); if (i >= 0) this.played.splice(i, 1); this.gameName = this.result.game; this.result = null; this.prac = false; }
    this.clear();
    if (ph === 'intro') this.startTut(0); else if (this.prac) this.startCount(true); else { this.phase = 'official'; this.cd = 3.6; this.push('official'); }
  }
  startTut(i) { this.phase = 'intro'; this.step = i; this.cd = TUT[this.gameName][i]; this.push('step'); }
  startCount(prac) { this.prac = prac; this.phase = 'count'; this.cd = 3.6; this.push('count'); }
  finish() {
    if (this.prac) { this.game = null; this.phase = 'ready'; this.paused = false; this.push('ready'); return; } // 試玩不計分
    const g = this.game, ts = this.liveTeams().sort((a, b) => g.value(b) - g.value(a)), rows = []; // 每個遊戲各自排名，不累計
    ts.forEach((t, i) => { const r = i && g.value(t) === g.value(ts[i - 1]) ? rows[i - 1].rank : i + 1; rows.push({ t, rank: r, label: g.label(t) }); });
    this.result = { game: g.name, rows, win: g.win, awards: g.awards ? g.awards() : [] }; this.played.push(g.name); this.phase = 'result'; this.game = null; this.paused = false; this.push('result');
  }
  input(p, m) {
    if (this.phase === 'lobby') {
      if (m.a === 'want' && this.mode === 'pick' && (m.v === null || (Number.isInteger(m.v) && m.v >= 0 && m.v < this.pickTeams()))) {
        if (m.v !== null && m.v !== p.want && this.wants(m.v) >= this.pickCap()) { if (p.conn) p.conn.send({ t: 'toast', msg: '這隊剛滿了，選別隊' }); this.sendPhone(p); return; }
        p.want = m.v; p.wantAt = ++this.seq; this.full = true; for (const q of this.humans()) if (q.conn) this.dirty.add(q.id); }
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
    if (withMe) o.me = { id: p.id, name: p.name, animal: p.animal, team: p.team, moved: p.moved ? 1 : 0, code: this.code, mates: p.team === null ? [] : this.members(p.team).map((q) => ({ id: q.id, name: q.name, animal: q.animal, bot: q.bot ? 1 : 0 })) };
    if (this.phase === 'lobby') { o.mode = this.mode; o.want = p.want; if (this.mode === 'pick') { o.tn = this.pickTeams(); o.cap = this.pickCap(); o.cnt = TEAMS.slice(0, o.tn).map((t) => this.wants(t.i)); } }
    if (this.phase === 'play' && this.game && p.team !== null) o.g = this.game.phone(p);
    if (this.phase === 'result' && p.team !== null) o.r = { row: this.result.rows.find((x) => x.t === p.team) || null, of: this.result.rows.length, win: this.result.win };
    p.conn.send(o);
  }
  screenFull(ev) {
    return { t: 'full', ev, ...this.common(), mus: this.mus, qn: this.qn, cap: this.pickCap(), tn: this.pickTeams(), est: this.timing().est, rem: this.remotes.size, code: this.code, mode: this.mode, count: this.count, auto: this.autoCount(), played: this.played, nq: this.custom.length, bank: this.useBank ? 1 : 0,
      players: [...this.players.values()].map((p) => ({ id: p.id, name: p.name, animal: p.animal, team: this.phase === 'lobby' ? p.want : p.team, bot: p.bot ? 1 : 0, on: p.conn || p.bot ? 1 : 0 })), roster: this.roster, result: this.phase === 'result' ? this.result : null, g: this.phase === 'play' && this.game ? this.game.screen() : null };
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
