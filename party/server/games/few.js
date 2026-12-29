'use strict';
/* 少數派贏：全隊討論後押一邊，選到較少隊伍的那邊得分。 */
const VOTE = 20, SHOW = 8, PV = 14;
const PRAC = ['現在肚子餓嗎？', '好餓', '還好', 'Are you hungry right now?', 'Starving', 'I am fine'];
class Few {
  constructor(room, prac) {
    this.room = room; this.name = 'few';
    const all = room.questions; let bank = all.filter((q) => !room.used.has(q[0])); if (bank.length < room.qn) { room.used.clear(); bank = all.slice(); } // 同一場派對不重複出題
    for (let i = bank.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [bank[i], bank[j]] = [bank[j], bank[i]]; }
    this.vt = prac ? PV : VOTE; this.qs = prac ? [PRAC] : bank.slice(0, room.qn); this.prac = prac; this.total = this.qs.length;
    this.n = -1; this.score = {}; for (const t of room.liveTeams()) this.score[t] = 0;
    this.nextQ();
  }
  nextQ() {
    this.n++; if (!this.prac) this.room.used.add(this.qs[this.n][0]); this.st = 'vote'; this.left = this.vt; this.votes = new Map(); this.res = null; this.grace = null;
    this.botAt = new Map(); this.room.push('q');
  }
  input(p, m) {
    if (m.a !== 'vote' || this.st !== 'vote' || (m.v !== 0 && m.v !== 1)) return;
    this.votes.set(p.id, m.v); this.room.teamPush(p.team);
  }
  tick(dt) {
    this.left -= dt;
    if (this.st === 'vote') {
      for (const p of this.room.players.values()) {
        if (!p.auto || this.votes.has(p.id)) continue;
        let at = this.botAt.get(p.id);
        if (at === undefined) { at = this.vt - 2 - Math.random() * (this.vt - 6); this.botAt.set(p.id, at); }
        if (this.left <= at) {
          // 電腦隊友會參考隊上真人的意見
          const mate = this.room.members(p.team).filter((q) => !q.auto && this.votes.has(q.id));
          const v = mate.length && Math.random() < 0.8 ? this.votes.get(mate[0].id) : (Math.random() < this.lean(p.team) ? 0 : 1);
          this.votes.set(p.id, v); this.room.teamPush(p.team);
        }
      }
      const humans = [...this.room.players.values()].filter((p) => !p.auto);
      const all = [...this.room.players.values()].every((p) => this.votes.has(p.id));
      if (all && humans.length && this.grace === null && this.vt - this.left > 6) { this.grace = 3; this.left = Math.min(this.left, 3); this.room.push('q'); }
      if (this.left <= 0) this.reveal();
    } else if (this.left <= 0) {
      if (this.n + 1 >= this.total) return true;
      this.nextQ();
    }
    return false;
  }
  lean(t) { return ((t * 7 + this.n * 13) % 10) / 10 * 0.8 + 0.1; }
  tally(t) { const c = [0, 0]; for (const p of this.room.members(t)) if (this.votes.has(p.id)) c[this.votes.get(p.id)]++; return c; }
  reveal() {
    const ans = {}, uni = {}, gain = {}, side = [[], []];
    for (const t of this.room.liveTeams()) {
      const c = this.tally(t);
      if (c[0] + c[1] === 0) { ans[t] = null; gain[t] = 0; continue; }
      const v = c[0] === c[1] ? (Math.random() < 0.5 ? 0 : 1) : (c[0] > c[1] ? 0 : 1);
      ans[t] = v; side[v].push(t); uni[t] = Math.min(c[0], c[1]) === 0 && c[0] + c[1] >= 2; gain[t] = uni[t] ? 1 : 0;
    }
    let win = null;
    if (side[0].length && side[1].length) {
      if (side[0].length < side[1].length) win = 0; else if (side[1].length < side[0].length) win = 1; else win = 2;
    }
    if (win === 2) for (const t of [...side[0], ...side[1]]) gain[t] += 1;
    else if (win !== null) for (const t of side[win]) gain[t] += 3;
    for (const t in gain) this.score[t] += gain[t];
    this.res = { ans, uni, gain, side, win }; this.st = 'show'; this.left = SHOW; this.room.push('reveal');
  }
  skip() { if (this.st === 'vote') this.left = 0; else this.left = 0; }
  screen() {
    const voted = {}; for (const t of this.room.liveTeams()) { const c = this.tally(t); voted[t] = [c[0] + c[1], this.room.members(t).length]; }
    return { st: this.st, n: this.n + 1, total: this.total, q: this.qs[this.n], left: Math.max(0, this.left), voted, res: this.res, score: this.score };
  }
  phone(p) {
    const c = this.tally(p.team), o = { st: this.st, n: this.n + 1, total: this.total, q: this.qs[this.n], left: Math.max(0, this.left), c, my: this.votes.has(p.id) ? this.votes.get(p.id) : null, size: this.room.members(p.team).length, vs: this.room.members(p.team).map((q) => (this.votes.has(q.id) ? this.votes.get(q.id) : null)) };
    if (this.res) { o.gain = this.res.gain[p.team]; o.ans = this.res.ans[p.team]; o.win = this.res.win; o.uni = !!this.res.uni[p.team]; o.sides = this.res.side.map((s) => s.length); o.score = this.score[p.team]; }
    return o;
  }
  remain() { return Math.max(0, this.left) + (this.st === 'vote' ? SHOW : 0) + (this.total - this.n - 1) * (this.vt + SHOW); }
  value(t) { return this.score[t] || 0; }
  label(t) { return `${this.score[t] || 0} 分`; }
}
Few.secs = (qn) => [PV + SHOW, qn * (VOTE + SHOW)]; // 試玩、正式最長各幾秒
Few.screenHz = 3; Few.phoneHz = 0;
module.exports = Few;
