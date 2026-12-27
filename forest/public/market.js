/* 森林夜市的大螢幕：把 Market 的狀態畫出來。只建一次畫面，之後只改有變的地方。 */
const MK = { night: 0, m: null, total: 0, cooks: new Map(), res: [], sent: new Map(), acc: 0, paused: false, len: 180 };
const SPOT = { pot: [52, 520, 185], shake: [318, 516, 180], omelette: [742, 532, 210], fry: [985, 512, 190], chop: [1240, 522, 190], sausage: [1665, 520, 200] };
const TAGX = { pot: [58, 796], shake: [292, 796], omelette: [745, 796], fry: [994, 796], chop: [1228, 796], sausage: [1660, 796], wash: [200, 1012], serve: [715, 1026] };
const kimg = (k) => 'k-' + k;
MK.names = () => S.players.map((p) => ({ n: p.n, lv: p.lv }));
MK.count = () => [...MK.cooks.values()].filter((c) => c.on).length;
MK.join = (id, m) => { // 手機加入或重新連線
  if (m.look) { MK.drop(id); return; }
  const p = Number.isInteger(m.p) && S.players[m.p], old = MK.cooks.get(id);
  const c = old || {}; Object.assign(c, { id, on: true }); if (p) Object.assign(c, { name: p.n, lv: p.lv }); else if (!c.name) Object.assign(c, { name: '客人' + (MK.cooks.size + 1), lv: 'x' });
  MK.cooks.set(id, c); if (MK.m && !MK.m.over) MK.m.join(id, c.name, c.lv); MK.sent.delete(id);
};
MK.drop = (id) => { const c = MK.cooks.get(id); if (c) c.on = false; MK.m?.leave(id); };
MK.toCook = (id, v) => { const s = JSON.stringify(v); if (MK.sent.get(id) === s) return; MK.sent.set(id, s); out({ to: 'cook', id, m: { t: 'v', v } }); };
MK.tell = () => MK.cooks.forEach((c) => { if (!c.on) return; if (S.v === 'mplay' && MK.m) MK.toCook(c.id, MK.paused ? { s: 'wait', x: '暫停一下' } : { s: 'play', night: MK.night, name: c.name, ...MK.m.view(c.id) }); else MK.toCook(c.id, { s: 'wait', name: c.name, x: S.v === 'mres' ? '收攤了，看大螢幕' : '等主持人開攤' }); });
MK.start = () => { const n = MK.count(); if (!n) return false; MK.m = new Market(MK.night, MK.len, Math.random, n); MK.cooks.forEach((c) => { if (c.on) MK.m.join(c.id, c.name, c.lv); }); MK.paused = false; MK.sent.clear(); return true; };
MK.lobby = () => {
  const j = MK.count(), ok = !!NET.room;
  return img('market', 'bg') + `<div class="big" style="left:90px;top:110px;width:980px;min-height:760px;align-items:flex-start;text-align:left;gap:20px"><b style="font-size:96px">森林夜市</b><p style="font-size:44px">第 ${MK.night + 1} 晚　${['珍奶和雞排，先熟悉一下', '多了香腸和蚵仔煎，小心停電', '客人爆滿，還有大雨和猴子'][MK.night]}</p><p style="font-size:40px">每個人拿一支手機當廚具，看單子做菜。<br>一個攤位沒人顧就會焦，忙不過來就用喊的！</p><div style="display:flex;flex-wrap:wrap;gap:14px">${j ? [...MK.cooks.values()].filter((c) => c.on).map((c) => `<span class="tag" style="background:var(--lit);padding:8px 24px">${esc(c.name)}</span>`).join('') : '<span style="font-size:40px;color:#a02f1c">還沒有人加入</span>'}</div></div>`
    + `<div class="big" style="left:1130px;top:110px;width:700px;min-height:760px">${ok ? `<b style="font-size:60px">拿手機掃這裡</b><div style="width:440px;height:440px">${qrSvg('cook', 'k')}</div><p style="font-size:36px">最多 8 支手機</p>` : '<b style="font-size:60px">要用上線版玩</b><p style="font-size:40px">這個遊戲每人要一支手機，預覽版不能連手機。</p>'}</div>` + `<div class="tag" style="left:90px;top:920px;font-size:40px">${j ? '人到齊了，主持人按「開攤」' : '先選自己的名字，再等主持人開攤'}</div>`;
};
MK.mount = () => {
  const m = MK.m, open = new Set(m.jobs());
  st.innerHTML = img('market', 'bg') + `<div id="mk" style="inset:0">${Object.entries(SPOT).map(([k, [x, y, s]]) => `<div class="mkj ${open.has(k) ? '' : 'off'}" id="j-${k}" style="left:${x}px;top:${y}px;width:${s}px"><img src="img/${kimg(k)}.webp" alt="" draggable="false">${img('smoke', 'sm')}<div class="br"><i></i></div></div>`).join('')}
  ${[['珍珠奶茶', 60, 'pot'], ['蚵仔煎', 525, 'omelette'], ['雞排', 990, 'fry'], ['烤香腸', 1455, 'sausage']].map(([n, x, k]) => `<div class="sg" style="left:${x}px">${open.has(k) ? n : '今晚休息'}</div>`).join('')}
  ${[['boba', 90, 'pot'], ['omelette', 555, 'omelette'], ['chicken', 1020, 'fry'], ['sausage', 1485, 'sausage']].map(([d, x, k]) => open.has(k) ? `<div class="rd" id="r-${d}" style="left:${x}px"></div>` : '').join('')}
  <div class="mkj" id="j-wash" style="left:150px;top:960px;width:290px;height:20px"><div class="br" style="position:static"><i></i></div></div><div class="tag" id="pl" style="left:120px;top:842px;font-size:30px;padding:4px 20px"></div>
  <div id="j-serve" style="left:600px;top:700px"><img class="sp" src="img/runner.webp" alt="" style="position:absolute;left:0;top:0"><img src="img/k-serve.webp" alt="" id="tray" style="position:absolute;left:78px;top:-26px;width:250px"><div class="br" style="left:100px;top:356px;width:200px"><i></i></div></div>
  <div id="cust"></div>${Object.entries(TAGX).map(([k, [x, y]]) => `<div class="wh" id="w-${k}" style="left:${x}px;top:${y}px" hidden></div>`).join('')}
  <div id="tk"></div><div class="mt" id="mt" style="right:306px"></div><div class="mt" id="ms" style="right:36px;color:#ffd95f"></div><div id="mev"></div><div id="msgs"></div></div>`;
};
const set = (e, p, v) => { if (e && e['_' + p] !== v) { e['_' + p] = v; if (p === 'html') e.innerHTML = v; else if (p === 'text') e.textContent = v; else if (p === 'cls') e.className = v; else if (p === 'hid') e.hidden = v; else e.style[p] = v; } };
MK.draw = () => {
  const m = MK.m; if (!m || !$('#mk')) return;
  for (const k of [...m.jobs()]) {
    const i = m.info(k, m.who(k)), e = $('#j-' + k), a = m.at(k);
    if (k !== 'serve') set(e, 'cls', 'mkj' + (i.al === 2 ? ' hot' : '') + (m.s[k]?.burnt ? ' burnt' : '') + (a.length ? ' use' : ''));
    const b = e.querySelector('.br'), f = b.firstElementChild; set(f, 'width', Math.round(i.p * 100) + '%'); set(f, 'background', i.r || m.s[k]?.burnt || i.hot > .55 ? '#e0392f' : '#5fcf7a'); set(b, 'opacity', i.p > 0 ? '1' : '0');
    const w = $('#w-' + k), lone = !a.length && i.al === 2; set(w, 'hid', !a.length && !lone); set(w, 'cls', 'wh' + (lone ? ' bad' : '')); set(w, 'text', a.length ? a.map((c) => c.name).join('、') : k === 'serve' ? '快來送餐！' : k === 'wash' ? '沒盤子了！' : m.s[k]?.burnt ? '焦了！' : '沒人顧！');
  }
  for (const d in DISH) { const e = $('#r-' + d); if (e) { const q = m.has[d]; set(e, 'text', q ? `做好 ${q} 份` : '還沒做好'); set(e, 'cls', 'rd' + (q ? ' ok' : '')); } }
  const cr = m.at('serve').find((c) => c.carry), sv = $('#j-serve'); set(sv, 'transform', `translateX(${cr ? Math.round(cr.carry.p * 360) : 0}px)`); set($('#tray'), 'opacity', cr ? '1' : '0'); set($('#w-serve'), 'transform', sv._transform);
  set($('#pl'), 'text', `乾淨盤子 ${m.plates} 個`); set($('#pl'), 'background', m.plates ? '#fff9e6' : '#ffb3a8');
  set($('#cust'), 'html', m.orders.map((o, i) => img('c' + (o.id % 3), 'cu' + (o.left / o.max < .28 ? ' mad' : ''), `style="left:${1110 + i * 128}px;top:${734 + (i % 2) * 26}px"`)).join(''));
  const dark = m.event?.k === 'dark', tk = $('#tk'), sig = m.orders.map((o) => o.id).join() + dark;
  if (tk._sig !== sig) { tk._sig = sig; tk.innerHTML = m.orders.map((o) => `<div class="tc" id="o-${o.id}"><img src="img/${kimg(DISH[o.d].img)}.webp" alt=""><b>${dark ? '？' : DISH[o.d].z}</b><div class="br"><i></i></div></div>`).join(''); }
  m.orders.forEach((o) => { const f = $('#o-' + o.id + ' i'), p = o.left / o.max; set(f, 'width', Math.round(p * 100) + '%'); set(f, 'background', p > .55 ? '#5fbf72' : p > .28 ? '#ffb23e' : '#e0392f'); });
  const t = Math.ceil(m.left); set($('#mt'), 'text', `${t / 60 | 0}:${String(t % 60).padStart(2, '0')}`); set($('#mt'), 'color', t <= 20 ? '#ff9a88' : '#fff'); set($('#ms'), 'text', '$ ' + m.money);
  const e = m.event; set($('#mev'), 'cls', e ? e.k : '');
  set($('#mev'), 'html', e ? (e.k === 'monkey' ? img('monkey', 'mky') : '') + `<div class="evb"><b>${EVENT[e.k][0]}</b><span>${e.k === 'monkey' ? '快點手機上的「猴子」，用力搖！' : `點手機上的「${EVENT[e.k][2]}」，要 ${e.need} 個人一起，現在 ${e.now || 0} 個`}</span></div>` : '');
};
MK.pop = (s, x, y, c = '#fff') => { const b = $('#msgs'); if (!b) return; const d = document.createElement('div'); d.className = 'pop'; d.textContent = s; d.style.cssText = `left:${x}px;top:${y}px;color:${c}`; b.append(d); setTimeout(() => d.remove(), 1500); };
MK.hear = () => {
  for (const [k, x] of MK.m.log) {
    if (k === 'pay') { tone(784, 0, .2); tone(1047, .09, .35); MK.pop('+' + x, 1180, 640, '#ffd95f'); } if (k === 'burn') { tone(140, 0, .6, .2, 'sawtooth'); const s = SPOT[x]; MK.pop('焦了！', s[0], s[1] - 60, '#ff9a88'); }
    if (k === 'ready') { tone(1320, 0, .12); tone(1320, .16, .2); } if (k === 'done') tone(660, 0, .18); if (k === 'order') tone(523, 0, .15, .09); if (k === 'lost') { tone(300, 0, .3); MK.pop('客人走了', 1250, 650, '#ffb3a8'); } if (k === 'spill') { splash(); MK.pop('打翻了！', 760, 640, '#ff9a88'); }
    if (k === 'event') [660, 520, 660, 520].forEach((f, i) => tone(f, i * .16, .16, .2, 'square')); if (k === 'eventOver') yay(); if (k === 'steal') { tone(900, 0, .1); tone(1200, .1, .1); MK.pop(x === 'money' ? '猴子偷了 20 元' : '猴子偷走' + DISH[x].z, 820, 420, '#ffb3a8'); }
  }
  MK.m.log.length = 0;
};
MK.tick = (dt) => {
  if (S.v !== 'mplay' || !MK.m || MK.paused) return; MK.m.step(dt); MK.hear(); MK.acc += dt;
  if (MK.acc > .1) { MK.acc = 0; MK.draw(); MK.tell(); }
  if (MK.m.over) { const m = MK.m; MK.total += m.money; MK.res.push({ money: m.money, served: m.served }); S.v = 'mres'; yay(); push(); }
};
MK.result = () => {
  const m = MK.m, cs = [...m.cooks.values()], run = [...cs].sort((a, b) => b.runs - a.runs)[0], did = [...cs].sort((a, b) => b.did - a.did)[0], bk = Object.entries(m.burnBy).sort((a, b) => b[1] - a[1])[0], N = { pot: '珍珠', fry: '雞排', sausage: '香腸', omelette: '蚵仔煎' };
  const aw = [did && did.did && `<p>最能幹：${esc(did.name)}，完成 ${did.did} 件工作</p>`, run && run.runs > 1 && `<p>最會跑攤：${esc(run.name)}，換了 ${run.runs} 次攤位</p>`, bk ? `<p>今晚最常焦的是${N[bk[0]]}，${bk[1]} 次</p>` : '<p>今晚一個都沒焦，太神了</p>', m.spill ? `<p>打翻 ${m.spill} 次，地板很香</p>` : ''].filter(Boolean).join('');
  return img('market', 'bg') + `<div class="big" style="top:90px;min-height:560px"><b style="font-size:92px">${MK.night > 1 ? '三個晚上都收攤了！' : `第 ${MK.night + 1} 晚收攤`}</b><p style="font-size:60px;color:#8a4a10">今晚賺 ${m.money} 元，出了 ${m.served} 份餐</p>${aw}${MK.night > 1 || MK.res.length > 1 ? `<p style="font-size:52px;color:#8a4a10">總共賺了 ${MK.total} 元</p>` : ''}${m.lost ? `<p style="font-size:38px">有 ${m.lost} 位客人等不及走掉了</p>` : ''}</div>` + ['talk', 'runner', 'hint'].map((n, i) => img(n, 'sp jump', `style="left:${330 + i * 430}px;top:700px;animation-delay:-${i * .25}s"`)).join('');
};
