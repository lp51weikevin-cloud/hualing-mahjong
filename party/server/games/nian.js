'use strict';
/* 打年獸：一隊一台砲車，裝填、瞄準、點火、舉盾分工，整場只在中間換一次工作。 */
const TIME = 180, PT = 45, HP = 570, FULL = 10;
const ROLES = ['load', 'aim', 'fire', 'shield', 'load'];
// 弱點在年獸身上的左右位置（以年獸中心為 0）
const WEAK = [{ n: '胸口', x: 0, k: 'chest' }, { n: '左邊爪子', x: -0.22, k: 'paw' }, { n: '尾巴', x: 0.36, k: 'tail' }];
const rnd = (a, b) => a + Math.random() * (b - a);
class Nian {
  constructor(room, prac) {
    // 試玩和正式一樣，只在一半的時候換一次，而且兩次的工作跟正式比賽相同；年獸不扣血
    this.prac = prac; this.TURN = (prac ? PT : TIME) / 2; this.room = room; this.name = 'nian'; this.left = prac ? PT : TIME; this.t = 0; this.turn = 0; this.ev = [];
    const teams = room.liveTeams(); this.max = this.hp = teams.length * HP; this.bx = 0;
    this.s = {}; for (const t of teams) this.s[t] = { ammo: 0, aim: 0, hold: false, en: 3, stun: 0, resc: 0, dmg: 0, shots: 0, bt: rnd(0, 1), bl: 0, flash: 0 };
    this.stat = new Map(); this.weak = 0; this.weakLeft = 8; this.atkIn = prac ? 6 : 9; this.atk = null; this.over = 0; this.shieldBy = new Map(); this.assign();
  }
  phase() { if (this.prac) return 2; const r = this.hp / this.max; return r > 0.8 ? 1 : r > 0.35 ? 2 : 3; }
  roleOf(p, turn = this.turn) { const m = this.room.members(p.team), i = m.findIndex((q) => q.id === p.id); return i < 0 ? 'load' : ROLES[((i + turn * 2) % m.length) % 5]; }
  assign() { for (const t of this.room.liveTeams()) this.s[t].hold = false; this.room.push('role'); }
  bump(p, k) { const s = this.stat.get(p.id) || { load: 0, resc: 0, block: 0 }; s[k]++; this.stat.set(p.id, s); }
  input(p, m) {
    const s = this.s[p.team]; if (!s || this.over) return;
    if (s.stun > 0) { if (m.a === 'resc') { this.bump(p, 'resc'); if (++s.resc >= 10) { s.stun = 0; s.resc = 0; } this.room.teamPush(p.team); } return; }
    const role = this.roleOf(p);
    if (m.a === 'load' && role === 'load') { const now = this.t; if (now - (p.lastLoad || -1) < 0.4) return; p.lastLoad = now; this.load(p, s); }
    else if (m.a === 'aim' && role === 'aim' && Number.isFinite(m.x)) s.aim = Math.max(-1, Math.min(1, m.x));
    else if (m.a === 'fire' && role === 'fire') this.fire(p.team);
    else if (m.a === 'shield' && role === 'shield') { s.hold = !!m.on; s.by = p.id; this.room.teamPush(p.team); }
  }
  load(p, s) { if (s.ammo >= FULL) return; s.ammo++; this.bump(p, 'load'); this.room.teamPush(p.team); }
  weakX() { return this.bx + WEAK[this.weak].x; }
  fire(t) {
    const s = this.s[t]; if (s.ammo < 3) return;
    const n = s.ammo, full = n >= FULL; s.ammo = 0; s.shots++;
    const on = Math.abs(s.aim - this.weakX()) < 0.1 && this.phase() > 1, body = Math.abs(s.aim - this.bx) < 0.32;
    let d = n * (full ? 1.3 : 1) * (on ? 2 : body ? 1 : 0.3); if (this.left <= 30 && !this.prac) d *= 2; d = Math.round(d);
    s.dmg += d; if (!this.prac) this.hp = Math.max(0, this.hp - d); this.ev.push(['f', t, Math.round(s.aim * 100) / 100, d, on ? 2 : body ? 1 : 0]);
    this.lastShot = { t, d, on }; s.last = [d, on ? 2 : body ? 1 : 0, s.shots]; this.room.teamPush(t);
  }
  tick(dt) {
    this.t += dt; const teams = this.room.liveTeams();
    if (this.over) { this.over -= dt; return this.over <= 0; }
    this.left -= dt; const ph = this.phase();
    this.bx = Math.sin(this.t * (0.35 + ph * 0.12)) * (ph === 1 ? 0.12 : 0.2);
    if (!this.turn && this.t >= this.TURN && !this.atk) { this.turn = 1; this.atkIn = Math.max(this.atkIn, 5); this.assign(); } // 噴火中不換；換完留 5 秒看清楚新工作
    this.weakLeft -= dt; if (this.weakLeft <= 0) { this.weak = (this.weak + 1) % WEAK.length; this.weakLeft = 8; }
    if (this.atk) {
      this.atk.left -= dt;
      if (this.atk.left <= 0) {
        const hit = [], ok = [];
        for (const t of this.atk.teams) { const s = this.s[t]; if (!s) continue; if (s.hold && s.en > 0) { ok.push(t); if (s.by) { const q = this.room.players.get(s.by); if (q) this.bump(q, 'block'); } } else { hit.push(t); s.stun = 5; s.resc = 0; s.ammo = Math.max(0, s.ammo - 5); } }
        this.ev.push(['b', hit, ok]); this.atk = null; this.atkIn = this.prac ? 6 : ph === 1 ? rnd(8, 10) : ph === 2 ? rnd(7, 9) : rnd(5.5, 7); this.room.push('atk');
      }
    } else if ((this.atkIn -= dt) <= 0) {
      const sh = teams.slice().sort(() => Math.random() - 0.5), n = ph === 3 ? teams.length : Math.max(1, Math.ceil(teams.length * 0.6));
      if (this.prac && this.left < 4) { this.atkIn = 9; return false; } this.atk = { teams: this.prac ? teams.slice() : sh.slice(0, n), left: [0, 2.4, 2.2, 1.8][ph], warn: [0, 2.4, 2.2, 1.8][ph] }; this.room.push('atk');
    }
    for (const t of teams) {
      const s = this.s[t]; if (s.stun > 0) { s.stun -= dt; if (s.stun <= 0) this.room.teamPush(t); }
      if (s.hold) { s.en = Math.max(0, s.en - dt); if (s.en === 0) { s.hold = false; this.room.teamPush(t); } } else s.en = Math.min(3, s.en + dt * 0.7);
      this.bots(t, s, dt);
    }
    if (this.hp <= 0) { this.win = true; this.over = 5; this.ev.push(['w']); this.room.push('over'); } else if (this.left <= 0 && this.prac) return true; else if (this.left <= 0) { this.win = false; this.over = 5; this.ev.push(['l']); this.room.push('over'); }
    return false;
  }
  bots(t, s, dt) {
    for (const p of this.room.members(t)) {
      if (!p.auto) continue; const r = this.roleOf(p);
      if (s.stun > 0) { if (Math.random() < dt * 1.2) this.input(p, { a: 'resc' }); continue; }
      if (r === 'load') { p.bl = (p.bl === undefined ? rnd(0, 1) : p.bl) - dt; if (p.bl <= 0) { p.bl = rnd(0.55, 1.05); this.load(p, s); } }
      else if (r === 'aim') { const g = (this.phase() > 1 ? this.weakX() : this.bx) + Math.sin(this.t * 1.3 + t) * 0.12; s.aim += Math.max(-0.5 * dt, Math.min(0.5 * dt, g - s.aim)); }
      else if (r === 'fire') { if (s.ammo >= FULL) { s.bt -= dt; if (s.bt <= 0) { s.bt = rnd(0.2, 1.1); this.fire(t); } } }
      else if (r === 'shield') {
        const a = this.atk && this.atk.teams.includes(t) ? this.atk : null;
        if (a) { if (a.bot === undefined) a.bot = {}; if (a.bot[t] === undefined) a.bot[t] = Math.random() < 0.8; if (a.bot[t] && a.left < 0.8 && !s.hold) { s.hold = true; s.by = p.id; this.room.teamPush(t); } } else if (s.hold) { s.hold = false; this.room.teamPush(t); }
      }
    }
  }
  release() { for (const t in this.s) this.s[t].hold = false; }
  gone(p) { if (this.roleOf(p) === 'shield') this.s[p.team].hold = false; }
  skip() { if (!this.over) { this.win = false; this.over = 0.1; } }
  screen() {
    const s = {}; for (const t of this.room.liveTeams()) { const x = this.s[t]; s[t] = [x.ammo, Math.round(x.aim * 100) / 100, x.hold ? 1 : 0, x.stun > 0 ? 1 : 0, x.dmg]; }
    const ev = this.ev; this.ev = [];
    return { left: Math.max(0, this.left), hp: this.hp, max: this.max, ph: this.phase(), bx: Math.round(this.bx * 1000) / 1000, weak: WEAK[this.weak].k, weakN: WEAK[this.weak].n, atk: this.atk && { teams: this.atk.teams, left: this.atk.left, warn: this.atk.warn }, s, ev, over: this.over ? (this.win ? 1 : 2) : 0 };
  }
  phone(p) {
    const s = this.s[p.team], a = this.atk && this.atk.teams.includes(p.team) ? Math.round(this.atk.left * 10) / 10 : 0;
    return { left: Math.round(this.left * 10) / 10, role: this.roleOf(p), swap: this.turn ? 0 : Math.max(1, Math.ceil(this.TURN - this.t)), next: this.turn ? null : this.roleOf(p, 1), turn: this.turn, rl: this.room.members(p.team).map((q) => this.roleOf(q)), ammo: s.ammo, aim: Math.round(s.aim * 100) / 100, bx: Math.round(this.bx * 100) / 100, wx: Math.round(this.weakX() * 100) / 100, weakN: WEAK[this.weak].n, ph: this.phase(), hold: s.hold ? 1 : 0, en: Math.round(s.en / 3 * 100), stun: s.stun > 0 ? 1 : 0, resc: s.resc, atk: a, dmg: s.dmg, last: s.last || null, over: this.over ? (this.win ? 1 : 2) : 0, hp: Math.ceil(this.hp / this.max * 100) };
  }
  awards() {
    const best = (k) => { let b = null; for (const [id, s] of this.stat) { const p = this.room.players.get(id); if (p && !p.bot && s[k] > 0 && (!b || s[k] > b.v)) b = { name: p.name, animal: p.animal, team: p.team, v: s[k] }; } return b; };
    return [['裝填王', best('load'), '發'], ['擋火王', best('block'), '次'], ['救援王', best('resc'), '下']].filter((x) => x[1]);
  }
  value(t) { return this.s[t] ? this.s[t].dmg : 0; }
  label(t) { return `傷害 ${this.s[t] ? this.s[t].dmg : 0}`; }
}
Nian.secs = [PT, TIME + 5];
Nian.screenHz = 12; Nian.phoneHz = 5;
module.exports = Nian;
