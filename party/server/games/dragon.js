'use strict';
/* 一二三，舞龍頭：全隊一起按住前進，大熊回頭時全隊都要放開。 */
const TIME = 90, PT = 25, SPEED = 2.55, BACK = 10, GRACE = 0.8, LATE = 1.6, WARN = 1.2; // 從寬：變紅後 0.8 秒內放開都不算；一直沒放的，1.6 秒後才判（多留給網路延遲）
const rnd = (a, b) => a + Math.random() * (b - a);
class Dragon {
  constructor(room, prac) {
    this.room = room; this.name = 'dragon'; this.left = prac ? PT : TIME; this.t = 0; this.hold = new Set();
    this.d = {}; for (const t of room.liveTeams()) this.d[t] = { pos: 0, fin: 0, stun: 0, caught: 0, hit: 0 };
    this.fins = 0; this.lookNo = 0; this.pend = new Map(); this.go();
  }
  go() {
    const t = this.t; this.st = 'go'; this.fake = false; this.warn = false;
    this.dur = t < 30 ? rnd(4, 5) : t < 70 ? rnd(2.4, 5) : rnd(1.8, 3.2);
    // 喊聲「一、二、三、木頭人」平均分配在這段時間內
    if (t >= 30 && t < 70 && Math.random() < 0.25) this.fake = true;
    this.sleft = this.dur; this.botPlan = new Map(); this.room.push('go');
  }
  look() {
    this.st = 'look'; this.sleft = 2.2; this.lookNo++; this.judged = new Set(); this.redo = new Set(); this.room.push('look');
    // 記下回頭那一刻還按著的人；手機會回報自己是在變紅後多久放開的
    this.pend = new Map(); for (const id of this.hold) this.pend.set(id, this.t);
  }
  input(p, m) {
    const d = this.d[p.team]; if (!d || d.fin) return;
    if (m.a === 'down') {
      this.hold.add(p.id);
      // 變紅之後才按下去算犯規；變紅之前按、只是訊息晚到的，照一般放手時間判斷
      if (this.st === 'look') { this.pend.set(p.id, this.t); if (m.k === this.lookNo) this.redo.add(p.id); }
    } else if (m.a === 'up') {
      if (!this.hold.delete(p.id)) return;
      if (this.st === 'look' && this.pend.has(p.id)) {
        const at = this.pend.get(p.id); this.pend.delete(p.id);
        // 紅燈時不小心碰到，馬上放開也不算；變紅前就放手、只是訊息晚到（k 還是舊的）不算犯規
        const dt = this.redo.delete(p.id) ? this.t - at : m.k !== this.lookNo ? 0 : Number.isFinite(m.dt) ? m.dt / 1000 : 2.2 - this.sleft;
        if (dt > GRACE) this.caught(p.team);
      }
    }
    this.room.teamPush(p.team);
  }
  caught(t) {
    const d = this.d[t]; if (d.fin || this.judged.has(t) || this.t < 0.1) return;
    this.judged.add(t); d.pos = Math.max(0, d.pos - BACK); d.caught++; d.hit = 2.2; this.room.teamPush(t);
  }
  tick(dt) {
    this.t += dt; this.left -= dt; this.sleft -= dt;
    const teams = this.room.liveTeams();
    for (const p of this.room.players.values()) {
      if (!p.auto) continue; const d = this.d[p.team]; if (!d || d.fin) { this.hold.delete(p.id); continue; }
      let plan = this.botPlan.get(p.id);
      if (!plan) { const human = this.room.members(p.team).some((q) => !q.auto); plan = { on: rnd(0.15, 0.9), off: Math.random() < (human ? 0.008 : 0.022) ? 0.9 : rnd(-0.35, 0.3) }; this.botPlan.set(p.id, plan); }
      if (this.st === 'go') { if (this.dur - this.sleft > plan.on && this.sleft > -plan.off) this.hold.add(p.id); else this.hold.delete(p.id); if (this.sleft <= -plan.off) this.hold.delete(p.id); }
      else if (this.hold.has(p.id) && 2.2 - this.sleft >= plan.off) { this.hold.delete(p.id); this.pend.delete(p.id); if (plan.off > GRACE) this.caught(p.team); }
    }
    for (const t of teams) {
      const d = this.d[t]; if (d.hit > 0) d.hit -= dt;
      if (d.fin || this.st !== 'go') continue;
      const n = this.held(t), size = this.room.members(t).length || 1;
      d.pos += SPEED * (n / size) * dt;
      if (d.pos >= 100) { d.pos = 100; d.fin = ++this.fins; d.at = this.t; this.room.teamPush(t); this.room.push('fin'); }
    }
    if (this.st === 'look') for (const [id, at] of this.pend) { // 一直沒放開的人
      if (this.t - at <= LATE) continue; const p = this.room.players.get(id); this.pend.delete(id); if (p && this.hold.has(id)) this.caught(p.team);
    }
    if (this.st === 'go' && !this.warn && this.sleft <= WARN) { this.warn = true; this.room.push('warn'); } // 每次回頭前都先預告
    if (this.sleft <= 0) { if (this.st === 'go') { if (this.fake) this.go(); else this.look(); } else this.go(); }
    return this.left <= 0 || teams.every((t) => this.d[t].fin);
  }
  held(t) { let n = 0; for (const p of this.room.members(t)) if (this.hold.has(p.id)) n++; return n; }
  release() { this.hold.clear(); this.pend.clear(); }
  gone(p) { this.hold.delete(p.id); this.pend.delete(p.id); }
  skip() { this.left = 0; }
  chant() { return this.st === 'go' ? Math.min(4, Math.floor((1 - Math.max(0, this.sleft) / this.dur) * 4.4)) : 5; }
  screen() {
    const d = {}; for (const t of this.room.liveTeams()) { const x = this.d[t]; d[t] = [Math.round(x.pos * 10) / 10, this.held(t), x.fin, x.hit > 0 ? 1 : 0]; }
    return { st: this.st, w: this.warn && this.st === 'go' ? 1 : 0, k: this.lookNo, fake: this.fake && this.sleft < 0.45 ? 1 : 0, left: Math.max(0, this.left), chant: this.chant(), d };
  }
  phone(p) {
    const x = this.d[p.team];
    return { st: this.st, w: this.warn && this.st === 'go' ? 1 : 0, k: this.lookNo, left: Math.max(0, this.left), pos: Math.round(x.pos), fin: x.fin, hit: x.hit > 0 ? 1 : 0, chant: this.chant(), held: this.room.members(p.team).map((q) => (this.hold.has(q.id) ? 1 : 0)) };
  }
  value(t) { const x = this.d[t]; return x ? (x.fin ? 1e6 - x.at * 100 : x.pos) : 0; }
  label(t) { const x = this.d[t]; return !x ? '' : x.fin ? `${x.at.toFixed(1)} 秒抵達` : `${Math.round(x.pos)} 步`; }
}
Dragon.secs = [PT, TIME];
Dragon.screenHz = 12; Dragon.phoneHz = 4;
module.exports = Dragon;
