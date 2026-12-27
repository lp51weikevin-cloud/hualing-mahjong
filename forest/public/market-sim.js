/* 森林夜市：純邏輯，不碰畫面，大螢幕和測試共用。時間單位秒。 */
const DISH = {
  boba: { z: '珍奶', img: 'shake', pay: 60, plate: 0 }, chicken: { z: '雞排', img: 'fry', pay: 90, plate: 1 },
  omelette: { z: '蚵仔煎', img: 'omelette', pay: 80, plate: 1 }, sausage: { z: '香腸', img: 'sausage', pay: 50, plate: 0 }
};
const JOB = {
  pot: ['煮珍珠', '冒大泡就關火'], shake: ['搖飲料', '用力搖手機'], omelette: ['煎蚵仔煎', '往上甩一下，翻面'], sausage: ['烤香腸', '慢慢轉手機，別停'],
  fry: ['炸雞排', '金黃色就往上提'], chop: ['切雞排', '手機往下剁 5 刀'], wash: ['洗盤子', '手指在盤子上搓'], serve: ['送餐', '手機端平，不要打翻'], event: ['', '']
};
const EVENT = { dark: ['停電了！', '按住手電筒，要 $ 個人一起', '停電'], rain: ['下大雨！', '手機端平撐棚子，要 $ 個人', '大雨'], monkey: ['猴子偷吃！', '用力搖，把猴子搧走', '猴子'] };
const NIGHTS = [
  { menu: ['boba', 'chicken'], gap: 4.4, wait: 52, ev: [] },
  { menu: ['boba', 'chicken', 'sausage', 'omelette'], gap: 3.6, wait: 46, ev: [[.35, 'dark'], [.7, 'monkey']] },
  { menu: ['boba', 'chicken', 'sausage', 'omelette'], gap: 2.9, wait: 40, ev: [[.2, 'rain'], [.45, 'monkey'], [.72, 'dark']] }
];
const MAX = { pearl: 6, fried: 4, boba: 3, chicken: 3, omelette: 3, sausage: 4 }; // 檯面放不下就要先送出去
const OUT = { pot: 'pearl', fry: 'fried', sausage: 'sausage', omelette: 'omelette', shake: 'boba', chop: 'chicken' };
const COOK = { pot: 9, fry: 7, sausage: 9, omelette: 4.5 };
class Market {
  constructor(night, seconds, rnd = Math.random, players = 4) {
    Object.assign(this, { night, rnd, len: seconds, left: seconds, money: 0, served: 0, lost: 0, burnt: 0, spill: 0, orders: [], oid: 0, next: 1, cooks: new Map(), log: [], over: false, evi: 0, event: null });
    this.cfg = { ...NIGHTS[night] }; if (night === 0 && players > 5) this.cfg.menu = ['boba', 'chicken', 'sausage']; this.has = { pearl: 0, fried: 0, boba: 0, chicken: 0, omelette: 0, sausage: 0 };
    this.s = {}; for (const k in COOK) this.s[k] = { on: false, p: 0, h: 0, side: 0, burnt: false, clean: 0 };
    this.shake = 0; this.cut = 0; this.rub = 0; this.plates = players > 5 ? 6 : 4; this.dirty = 0; this.back = []; this.burnBy = {};
  }
  get n() { let k = 0; this.cooks.forEach((c) => { k += c.on ? 1 : 0; }); return Math.max(1, k); }
  jobs() { const m = this.cfg.menu, j = ['pot', 'shake', 'fry', 'chop']; if (m.includes('omelette')) j.push('omelette'); if (m.includes('sausage')) j.push('sausage'); return [...j, 'wash', 'serve']; }
  join(id, name, lv) { const c = this.cooks.get(id) || { id, st: null, hold: false, flat: null, runs: 0, msg: '', msgT: 0, did: 0 }; Object.assign(c, { name, easy: ['kg', 'el'].includes(lv), on: true }); this.cooks.set(id, c); return c; }
  leave(id) { const c = this.cooks.get(id); if (c) { this.quit(c); c.on = false; } }
  at(st) { return [...this.cooks.values()].filter((c) => c.on && c.st === st); }
  who(st) { return this.at(st)[0] || null; }
  cap(st) { return this.n > 5 && ['shake', 'chop', 'wash', 'serve'].includes(st) ? 2 : 1; } // 人多時，不顧爐火的工作可以兩個人一起
  full(st) { return this.at(st).length >= this.cap(st); }
  say(c, s) { c.msg = s; c.msgT = 1.6; }
  room(st) { return this.has[OUT[st]] < MAX[OUT[st]]; }
  ev(k, x) { this.log.push([k, x]); }
  quit(c) { c.carry = null; c.st = null; c.hold = false; c.flat = null; }
  go(id, st) {
    const c = this.cooks.get(id); if (!c || !c.on || this.over || c.st === st) return;
    if (st === 'event') { if (!this.event) return; } else { if (!this.jobs().includes(st)) return; if (this.full(st)) { this.say(c, this.at(st).map((w) => w.name).join('、') + '正在用'); return; } }
    this.quit(c); c.st = st; c.runs++; c.msgT = 0;
  }
  burn(k) { const s = this.s[k]; s.on = false; s.burnt = true; s.clean = 0; s.p = s.h = s.side = 0; this.burnt++; this.burnBy[k] = (this.burnBy[k] || 0) + 1; this.ev('burn', k); }
  main(c) { // 主按鈕或對應的甩、剁
    const k = c.st, s = this.s[k];
    if (s) {
      if (s.burnt) { if (++s.clean >= 4) { s.burnt = false; this.say(c, '清乾淨了'); } return; }
      if (!s.on) { if (!this.room(k)) return this.say(c, '檯面放滿了，先送出去'); s.on = true; s.p = s.h = s.side = 0; return; }
      if (s.p < 1) { this.say(c, '還沒好，再等一下'); return; }
      if (k === 'omelette' && !s.side) { s.side = 1; s.p = 0; this.ev('flip'); return; }
      s.on = false; s.p = s.h = s.side = 0; c.did++; const [a, q] = { pot: ['pearl', 3], fry: ['fried', 2], sausage: ['sausage', 2], omelette: ['omelette', 1] }[k]; this.has[a] += q; this.ev('done', k); this.say(c, '完成！'); return;
    }
    if (k === 'chop') { if (!this.has.fried) return this.say(c, '還沒有炸好的雞排'); if (!this.room(k)) return this.say(c, '檯面放滿了，先送出去'); if (++this.cut >= 5) { this.cut = 0; this.has.fried--; this.has.chicken++; c.did++; this.ev('done', k); } }
    if (k === 'shake') this.move(c, 'shake', .7); if (k === 'wash') this.move(c, 'rub', .35); if (k === 'event' && this.event?.k === 'monkey') this.move(c, 'shake', .7);
  }
  move(c, a, v) { // 連續動作
    v = Math.min(3, Math.max(0, +v || 0)) * (c.easy ? 1.4 : 1);
    if (a === 'shake' && c.st === 'shake') { if (!this.has.pearl) return this.say(c, '還沒有煮好的珍珠'); if (!this.room('shake')) return this.say(c, '檯面放滿了，先送出去'); this.shake += v / 6; if (this.shake >= 1) { this.shake = 0; this.has.pearl--; this.has.boba++; c.did++; this.ev('done', 'shake'); } }
    if (a === 'shake' && c.st === 'event' && this.event?.k === 'monkey') this.event.p += v / 13;
    if (a === 'rub' && c.st === 'wash') { if (!this.dirty) return this.say(c, '盤子都是乾淨的'); this.rub += v / 3.2; if (this.rub >= 1) { this.rub = 0; this.dirty--; this.plates++; c.did++; this.ev('done', 'wash'); } }
    if (a === 'turn' && c.st === 'sausage' && this.s.sausage.on) this.s.sausage.h = Math.max(0, this.s.sausage.h - v * .16);
  }
  act(id, m) {
    const c = this.cooks.get(id); if (!c || !c.on || this.over) return;
    if (m.a === 'go') return this.go(id, String(m.v)); if (!c.st) return;
    if (m.a === 'main') { if (c.st === 'sausage' && this.s.sausage.on && this.s.sausage.p < 1) return this.move(c, 'turn', 1.6); return this.main(c); }
    if (m.a === 'flick') { const s = this.s[c.st]; if (s && s.on && s.p >= 1) this.main(c); return; }
    if (m.a === 'hit') { if (c.st === 'chop') this.main(c); return; }
    if (m.a === 'hold') c.hold = !!m.v; else if (m.a === 'flat') c.flat = +m.v; else this.move(c, m.a, m.v);
  }
  steady(c) { return c.hold || (c.flat !== null && c.flat < 24); }
  held(d) { let k = 0; this.cooks.forEach((c) => { if (c.carry && (d ? c.carry.o.d === d : DISH[c.carry.o.d].plate)) k++; }); return k; } // 已經端在手上的份數
  match() { const mine = new Set([...this.cooks.values()].map((c) => c.carry?.o)); return this.orders.find((o) => !mine.has(o) && this.has[o.d] > this.held(o.d) && (!DISH[o.d].plate || this.plates > this.held())); }
  step(dt) {
    if (this.over) return; const n = this.n; this.left -= dt;
    if (this.left <= 0) { this.left = 0; this.over = true; this.ev('over'); return; }
    this.cooks.forEach((c) => { if (c.msgT > 0) c.msgT -= dt; });
    // 爐火
    for (const k in COOK) {
      const s = this.s[k]; if (!s.on) continue; const easy = this.who(k)?.easy, was = s.p; s.p += dt / COOK[k]; if (was < 1 && s.p >= 1) this.ev('ready', k);
      if (k === 'sausage') { s.h += dt * (s.p >= 1 ? .13 : .1) * (easy ? .6 : 1); if (s.h >= 1) this.burn(k); } else if (s.p >= 1) { s.h += dt / (easy ? 11 : 7); if (s.h >= 1) this.burn(k); }
    }
    // 盤子回收
    this.back = this.back.filter((t) => { if (this.left <= t) { this.dirty++; return false; } return true; });
    // 客人
    const rain = this.event?.k === 'rain' ? 1.6 : 1; this.next -= dt;
    if (this.next <= 0 && this.orders.length < 6 && this.left > 12) { const m = this.cfg.menu, last = this.orders.at(-1)?.d, p = m.filter((d) => d !== last || this.rnd() < .35); const w = this.cfg.wait * (n < 4 ? 1.25 : 1); this.orders.push({ id: ++this.oid, d: p[Math.floor(this.rnd() * p.length)], left: w, max: w }); this.next = Math.max(this.cfg.gap, (this.night ? 17 : 20) / n) * (.75 + this.rnd() * .5); this.ev('order'); }
    this.orders = this.orders.filter((o) => { o.left -= dt * rain; if (o.left > 0) return true; this.cooks.forEach((c) => { if (c.carry?.o === o) { c.carry = null; this.say(c, '客人走掉了'); } }); this.lost++; this.ev('lost'); return false; });
    // 送餐
    for (const w of this.at('serve')) {
      if (!w.carry) { const o = this.match(); if (o) w.carry = { o, p: 0, bad: 0 }; }
      const c = w.carry; if (!c) continue; const d = DISH[c.o.d];
      if (this.steady(w)) { c.p += dt / (w.easy ? 1.9 : 2.3); c.bad = 0; } else if (w.flat !== null && w.flat > 48) {
        c.bad += dt; if (c.bad > .6) { this.has[c.o.d]--; if (d.plate) { this.plates--; this.dirty++; } w.carry = null; this.spill++; this.ev('spill'); this.say(w, '打翻了！'); continue; }
      }
      if (c.p >= 1) { this.has[c.o.d]--; if (d.plate) { this.plates--; this.back.push(this.left - 5); } this.orders.splice(this.orders.indexOf(c.o), 1); const pay = Math.round(d.pay * (.7 + .5 * c.o.left / c.o.max) / 5) * 5; this.money += pay; this.served++; w.did++; w.carry = null; this.ev('pay', pay); }
    }
    // 突發狀況
    if (!this.event && this.evi < this.cfg.ev.length && 1 - this.left / this.len >= this.cfg.ev[this.evi][0]) { const k = this.cfg.ev[this.evi++][1]; this.event = { k, p: 0, t: 0, need: k === 'rain' ? Math.max(1, Math.ceil(n * .7)) : k === 'dark' ? Math.min(2, n) : 1, steal: 5 }; this.ev('event', k); }
    const e = this.event;
    if (e) {
      e.t += dt; let k = 0; this.cooks.forEach((c) => { if (c.on && c.st === 'event' && this.steady(c)) k++; }); e.now = k; e.need = Math.min(e.need, n);
      if (e.k !== 'monkey' && k >= e.need) e.p += dt / 2.2;
      if (e.k === 'monkey' && (e.steal -= dt) <= 0) { e.steal = 6; const d = Object.keys(DISH).find((x) => this.has[x] > this.held(x)); if (d) { this.has[d]--; this.ev('steal', d); } else { this.money = Math.max(0, this.money - 20); this.ev('steal', 'money'); } }
      if (e.p >= 1 || e.t > 40) { this.event = null; this.cooks.forEach((c) => { if (c.st === 'event') { this.quit(c); this.say(c, e.p >= 1 ? '搞定了！' : '總算過去了'); } }); this.ev('eventOver', e.k); }
    }
  }
  info(k, me) { // 每個攤位：進度、文字、警示(2 急、1 有事做)
    const s = this.s[k], h = this.has;
    if (s) { if (s.burnt) return { p: 1 - s.clean / 4, t: '焦了！快清理', al: 2, l: '刮乾淨' }; if (!s.on) return this.room(k) ? { p: 0, t: '沒在煮', al: 1, l: '開始' } : { p: 0, t: '檯面滿了', al: 0, l: '等送餐' }; const r = s.p >= 1; return { p: Math.min(1, s.p), t: k === 'sausage' && s.h > .55 ? '快焦了！' : r ? '好了！' : k === 'omelette' ? (s.side ? '煎第二面' : '煎第一面') : '煮著', al: r || s.h > .55 ? 2 : 0, l: r ? (k === 'omelette' ? (s.side ? '起鍋' : '翻面') : k === 'pot' ? '關火' : k === 'fry' ? '撈起來' : '夾起來') : k === 'sausage' ? '轉一轉' : '等一下', hot: s.h, r }; }
    if (k === 'shake') return { p: this.shake, t: !this.room(k) ? '檯面滿了' : h.pearl ? `珍珠 ${h.pearl} 份` : '等珍珠', al: h.pearl && this.room(k) ? 1 : 0, l: '搖！' };
    if (k === 'chop') return { p: this.cut / 5, t: !this.room(k) ? '檯面滿了' : h.fried ? `雞排 ${h.fried} 塊` : '等雞排', al: h.fried && this.room(k) ? 1 : 0, l: '剁！' };
    if (k === 'wash') return { p: this.rub, t: this.dirty ? `髒盤子 ${this.dirty} 個` : '都乾淨', al: this.plates === 0 && this.dirty ? 2 : this.dirty ? 1 : 0, l: '搓！' };
    if (k === 'serve') { const c = me?.carry, m = this.match(), stuck = !m && this.orders.some((o) => h[o.d] > 0); return { p: c ? c.p : 0, t: c ? '送' + DISH[c.o.d].z : m ? '有餐可以送' : stuck ? '沒有乾淨盤子' : '等餐', al: m && !this.full('serve') ? 2 : 0, l: '按住送餐', hold: true }; }
    const e = this.event; return e ? { p: Math.min(1, e.p), t: e.k === 'monkey' ? '搧走牠' : `${e.now || 0} / ${e.need} 人`, al: 2, l: e.k === 'monkey' ? '搧！' : e.k === 'dark' ? '按住照亮' : '按住撐住', hold: e.k !== 'monkey' } : { p: 0, t: '', al: 0, l: '' };
  }
  view(id) { // 給一支手機的畫面資料
    const c = this.cooks.get(id); if (!c) return null; const e = this.event, st = c.st, i = st && this.info(st, c), J = st === 'event' && e ? [EVENT[e.k][0], EVENT[e.k][1].replace('$', e.need)] : st && JOB[st];
    return { st, ti: J?.[0], d: J?.[1], ek: e?.k || null, en: e ? EVENT[e.k][2] : '', p: i ? Math.round(i.p * 40) / 40 : 0, t: i?.t, l: i?.l, hold: !!i?.hold, hot: i?.al === 2, r: !!i?.r, msg: c.msgT > 0 ? c.msg : '', tiles: this.jobs().map((k) => { const w = this.at(k).filter((x) => x !== c); return [k, w.length >= this.cap(k) ? w.map((x) => x.name).join('、') : '', this.info(k).al]; }) };
  }
}
if (typeof module !== 'undefined') module.exports = { Market, DISH, JOB, EVENT, NIGHTS };
