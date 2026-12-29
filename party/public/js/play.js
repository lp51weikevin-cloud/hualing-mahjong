'use strict';
setLang(guess() === 'en' ? 'en' : 'zh'); staticText();
const app = $('#app'), code = (new URLSearchParams(location.search).get('r') || '').toUpperCase().slice(0, 4);
const skey = 'party-' + code; let again = null, me = null, S = null, view = null, vkey = '', joined = false, pick = store.get('party-me') || {}, waitJoin = false;
if (!ANIMALS.some((a) => a[0] === pick.animal)) pick.animal = ANIMALS[Math.floor(Math.random() * 10)][0];
const net = new Net(() => { const s = store.get(skey); if (s && s.token) net.send({ t: 'join', code, token: s.token, name: pick.name, animal: pick.animal }); else if (joined || waitJoin) join(); }, onMsg, (ok) => { $('#net').hidden = ok || !joined; });
const I = (a, o) => net.send({ t: 'i', a, ...o });
const buzz = (p) => { try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) { /* iPhone 不支援 */ } };
function join() { net.send({ t: 'join', code, name: pick.name, animal: pick.animal, token: (store.get(skey) || {}).token }); }
function onMsg(m) {
  if (m.t === 'ok') { joined = true; waitJoin = false; store.set(skey, { token: m.token }); $('#net').hidden = true; keepAwake(); return; }
  if (m.t === 'noroom') { store.set(skey, null); joined = false; return end('找不到這個派對', '房號可能打錯了，或派對已經結束。請重新掃大螢幕上的 QR Code。'); }
  if (m.t === 'err') { waitJoin = false; const e = $('#er'); if (e) e.textContent = t(m.msg); return; }
  if (m.t === 'bye') { net.stop(); store.set(skey, null); return end('已離開派對', m.why); }
  if (m.t === 'toast') { toast(m.msg); return; }
  if (m.t === 's') { if (m.me) me = m.me; S = m; S.at = performance.now(); draw(); }
}
function end(a, s) { vkey = 'end'; view = null; app.className = ''; again = () => end(a, s); app.innerHTML = `${lsw()}<div class="grow"><h1 class="kai">${esc(t(a))}</h1><p class="s">${esc(t(s))}</p><button class="b" onclick="location.href='/'">${t('回首頁')}</button></div>`; }
// 掃碼後第一件事：每個人自己選語言，不自動判斷。這場派對選過就記住
const LS = 'party-lang-ok';
function askLang() {
  if (store.get(LS) === code) return; const e = document.createElement('div'); e.id = 'lang';
  e.innerHTML = `<img src="${spr(pick.animal, 'cheer')}" alt=""><p>選一種語言<br>Choose your language</p><button data-l="zh">中文</button><button data-l="en">English</button><small>之後隨時可以換　You can switch any time</small>`; document.body.append(e);
  e.querySelectorAll('button').forEach((b) => { b.onclick = () => { store.set(LS, code); setLang(b.dataset.l); staticText(); e.remove(); if (vkey === 'form') form(); else if (vkey === 'end') again(); else if (S) { vkey = ''; draw(); } }; });
}
function form() {
  vkey = 'form'; app.className = 'scroll'; app.innerHTML = `${lsw()}<h1 class="kai" style="margin-top:6px">${t('絨毛運動會')}</h1><p class="s" style="margin:4px 0 10px">${t('房號 {0}', esc(code))}</p><input id="nm" placeholder="${t('輸入你的名字')}" autocomplete="nickname" enterkeyhint="done"><p class="s nh"><b id="nl"></b>${t('名字短一點，大螢幕看得更清楚')}</p><p class="s" style="margin-top:6px">${t('選一隻動物')}</p>${zoo(pick.animal)}<button class="b" id="jo">${t('加入派對')}</button><p class="s" id="er" role="alert" style="color:#ffe08a;margin-top:12px"></p>`;
  const i = $('#nm'); i.value = pick.name || ''; bindZoo((a) => { pick.animal = a; });
  const len = () => { const c = cutName(i.value); if (c !== i.value) i.value = c; $('#nl').textContent = wide(i.value) >= 19 ? t('已經到最長了。') : ''; }; i.oninput = (e) => { if (!e.isComposing) len(); }; i.addEventListener('compositionend', len); len();
  const go = () => { pick.name = cutName(i.value.trim()).trim(); if (!pick.name) { $('#er').textContent = t('請先輸入名字'); i.focus(); return; } store.set('party-me', pick); i.blur(); waitJoin = true; $('#er').textContent = t(net.ok ? '加入中…' : '主機正在醒來，請等一下（最多約 1 分鐘）…'); if (net.ok) join(); }; $('#jo').onclick = go; i.onkeydown = (e) => { if (e.key === 'Enter') go(); };
}
const lsw = () => `<div class="lsw"><button data-l="zh" class="${LANG.cur === 'zh' ? 'on' : ''}">中文</button><button data-l="en" class="${LANG.cur === 'en' ? 'on' : ''}">English</button></div>`;
const zoo = (a) => `<div class="an">${ANIMALS.map(([k, n]) => `<button data-a="${k}" class="${k === a ? 'on' : ''}"><img src="${spr(k, 'idle')}" alt="">${t(n)}</button>`).join('')}</div>`;
const bindZoo = (f) => app.querySelectorAll('[data-a]').forEach((b) => { b.onclick = () => { app.querySelectorAll('[data-a]').forEach((x) => x.classList.toggle('on', x === b)); f(b.dataset.a); }; });
// 最上面一排：隊名（中英都有）＋語言切換。切換鈕固定在右上角，離按住的區域最遠
const tn2 = (i) => { const z = TEAMS[i][0], e = EN[z]; return LANG.cur === 'en' ? `${e}<small>${z}</small>` : `${z}<small>${e}</small>`; };
const lbtn = () => `<button class="lg1" data-l="${LANG.cur === 'en' ? 'zh' : 'en'}">${LANG.cur === 'en' ? '中文' : 'English'}</button>`;
const bar = (x) => `<div class="tprow"><div class="team" style="--c:${TEAMS[me.team][1]}"><div>${S && S.prac && ['count', 'play'].includes(S.ph) ? `<em>${t('試玩')}</em>` : ''}${tn2(me.team)}${S && S.prac && S.ph !== 'intro' ? '' : `<u>${x}</u>`}</div></div>${lbtn()}</div>`;
/* 隊友名牌：白底深色字，自己是亮黃底。c = '' 大張（分隊、頒獎、休息）、'sm' 遊戲中的小張 */
const mates = (c = '') => `<div class="mt ${c}" style="--n:${c ? 3 : me.mates.length > 6 ? 4 : 3}">${me.mates.slice(0, 9).map((p) => `<div class="${p.id === me.id ? 'mine' : ''}"><img src="${spr(p.animal, 'idle')}" alt=""><b>${esc(p.name)}</b>${c === 'sm jb' ? '<i></i>' : ''}</div>`).join('')}</div>`;
const fitMates = () => app.querySelectorAll('.mt').forEach((m) => { const s = m.classList.contains('sm'); m.querySelectorAll('b').forEach((e) => fitText(e, s ? 18 : 21, 9)); });
function toast(z) { const o = $('.tst'); if (o) o.remove(); const e = document.createElement('div'); e.className = 'tst'; e.setAttribute('role', 'alert'); e.textContent = t(z); document.body.append(e); buzz([60, 40, 60]); setTimeout(() => e.remove(), 2600); }
function draw() {
  if (!me) return; const g = S.g, k = [LANG.cur, S.ph, S.ph === 'lobby' ? S.mode + S.tn : '', S.game, me.team, me.mates.map((x) => x.id + x.animal).join(), S.pause, S.rs, S.prac, S.ph === 'intro' ? S.step : '', S.ph === 'count' ? S.cd : '', g ? (S.game === 'few' ? g.n + g.st : S.game === 'nian' ? g.role + g.stun + (g.over || 0) : g.fin ? 'f' : '') : ''].join('|');
  if (k !== vkey) { if (view && view.off) view.off(); vkey = k; app.className = ''; app.style.background = ''; view = build() || {}; if (view.up) view.up(S.g || S); fit(); } else if (view.up) view.up(S.g || S);
}
// 英文字比較長，大字放不下時自動縮小
function fit() { fitMates(); app.querySelectorAll('.team>div').forEach((e) => { e.style.fontSize = ''; const m = e.parentNode.clientWidth - 22; if (e.offsetWidth > m) e.style.fontSize = Math.max(11, Math.floor(20 * m / e.offsetWidth * 2) / 2) + 'px'; }); app.querySelectorAll('h1,.num,.hold b').forEach((e) => { if (e.dataset.fs === undefined) e.dataset.fs = e.style.fontSize; e.style.fontSize = e.dataset.fs; e.style.whiteSpace = 'nowrap'; const max = e.closest('.c') ? e.closest('.c').clientWidth * 0.84 : app.clientWidth - 32; const r = document.createRange(); r.selectNodeContents(e); const w = r.getBoundingClientRect().width; if (w > max) e.style.fontSize = Math.floor(parseFloat(getComputedStyle(e).fontSize) * max / w) + 'px'; }); }
// 畫面不准被拖動或放大：iPhone 收鍵盤後會留下位移，也會被手指拉動
const home = () => { window.scrollTo(0, 0); document.body.scrollTop = 0; };
document.addEventListener('focusout', () => setTimeout(home, 60)); if (window.visualViewport) visualViewport.addEventListener('resize', () => { if (!/INPUT/.test((document.activeElement || {}).tagName)) home(); });
document.addEventListener('touchmove', (e) => { if (e.cancelable && (e.touches.length > 1 || !app.classList.contains('scroll'))) e.preventDefault(); }, { passive: false });
for (const k of ['gesturestart', 'dblclick', 'contextmenu']) document.addEventListener(k, (e) => e.preventDefault(), { passive: false });
function build() {
  if (!app.classList.contains('scroll')) { app.scrollTop = 0; home(); }
  if (S.pause) { app.innerHTML = `${bar(esc(me.name))}<div class="grow">${S.rs ? `<h2>${t('準備繼續')}</h2><div class="num kai" style="font-size:44vw">${S.rs}</div>` : `<h1 class="kai">${t('暫停中')}</h1><img class="me" src="${spr(me.animal, 'idle')}" alt=""><p class="s">${t('等主持人繼續')}</p>`}</div>`; return; }
  return ({ lobby, teams, intro, ready, official, count, play, result, break: rest })[S.ph]();
}
function lobby() {
  app.className = 'scroll'; app.innerHTML = `${lsw()}<h1 class="kai" style="margin-top:6px">${t('{0}，歡迎！', esc(me.name))}</h1><img class="me" src="${spr(me.animal, 'cheer')}" alt="">${S.mode === 'pick' ? `<h2>${t('選你的隊伍')}</h2><p class="s">${t('開始前都可以換隊')}</p><div class="tp">${TEAMS.slice(0, S.tn).map((x, i) => `<button data-t="${i}" style="--c:${x[1]}"><b>${t(x[0])}</b><small>${LANG.cur === 'en' ? x[0] : EN[x[0]]}</small><span></span></button>`).join('')}</div>` : `<p class="foot">${t('隊伍會自動分配')}</p>`}<p class="s" style="margin:8px 0 0">${t('等主持人開始，可以換動物')}</p>${zoo(me.animal)}<div style="height:20px;flex:none"></div>`;
  bindZoo((a) => { pick.animal = a; store.set('party-me', pick); I('animal', { v: a }); $('.me').src = spr(a, 'cheer'); }); app.querySelectorAll('[data-t]').forEach((b) => { b.onclick = () => I('want', { v: Number(b.dataset.t) === S.want ? null : Number(b.dataset.t) }); });
  return { up() { app.querySelectorAll('[data-t]').forEach((b) => { const i = Number(b.dataset.t), on = i === S.want, n = (S.cnt || [])[i] || 0, full = n >= S.cap && !on; b.classList.toggle('on', on); b.classList.toggle('max', full); b.disabled = full; $('span', b).textContent = full ? t('已滿') : `${n} / ${S.cap}`; }); } };
}
function teams() {
  buzz(me.moved ? [120, 60, 120] : 80); app.style.background = TEAMS[me.team][1]; const z = TEAMS[me.team][0];
  app.innerHTML = `${lsw()}<div class="grow"><div class="tcard"><p>${me.moved ? t('為了人數平均，你換到') : t('你是')}</p><h1 class="kai">${t(z)}</h1><small>${LANG.cur === 'en' ? z : EN[z]}</small></div><img class="me" src="${spr(me.animal, 'cheer')}" alt=""><p class="tagp">${t('你的隊友')}</p>${mates()}<p class="tagp">${t('舉起手機，找同樣顏色的人！')}</p></div>`;
}
function intro() { const x = TUT[S.game][S.step]; app.innerHTML = `${bar(esc(me.name))}<p class="s" style="margin-top:8px">${t('玩法說明')} ${S.step + 1} / ${S.steps}</p><div class="pm">${demo(x[0])}</div><h2 style="min-height:3.6em;display:grid;place-items:center">${t(x[1])}</h2><p class="foot">${t('看大螢幕的說明')}</p>`; const m = $('.pm'); m.style.setProperty('--ds', Math.min(1, m.clientHeight / 490, m.clientWidth / 310)); }
function ready() { buzz(60); app.innerHTML = `${bar(esc(me.name))}<div class="grow"><h1 class="kai">${t('準備正式比賽')}</h1><img class="me" src="${spr(me.animal, 'cheer')}" alt=""><h2>${t('接下來是正式比賽，會計分！')}</h2><p class="s">${t('還有問題嗎？趕快問隊友')}</p></div><p class="foot">${t('等主持人按開始')}</p>`; }
function official() { buzz([100, 60, 100, 60, 250]); app.className = 'gold'; app.innerHTML = `${bar(esc(me.name))}<div class="grow"><h1 class="kai" style="font-size:12vw">${t('正式比賽開始！')}</h1><img class="me" src="${spr(me.animal, 'cheer')}" alt=""><h2>${t('現在開始計分！')}</h2></div>`; }
function count() { app.innerHTML = `${bar(esc(me.name))}<div class="grow"><div class="num kai" style="font-size:${S.cd ? 46 : 24}vw">${S.cd || t(S.prac ? '試玩開始！' : '開始！')}</div>${S.prac ? `<p class="s">${t('這次不計分，大膽試！')}</p>` : ''}</div>`; }
const play = () => (S.g ? ({ few, dragon, nian })[S.game]() : (app.innerHTML = `<div class="grow"><h2>${t('準備中…')}</h2></div>`, {}));
// 按住類的按鈕：手指離開、滑出、來電中斷都算放開
function holdBtn(el, dn, up) { let id = null; const end = (e) => { if (id === null || (e && e.pointerId !== undefined && e.pointerId !== id)) return; id = null; el.classList.remove('held'); up(); }; el.onpointerdown = (e) => { e.preventDefault(); if (id !== null) return; id = e.pointerId; try { el.setPointerCapture(id); } catch (x) { /* 舊瀏覽器 */ } el.classList.add('held'); dn(); }; el.onpointerup = end; el.onpointercancel = end; el.onlostpointercapture = end; const b = () => end(); addEventListener('blur', b); document.addEventListener('visibilitychange', b); return () => { removeEventListener('blur', b); document.removeEventListener('visibilitychange', b); end(); }; }
// ---------- 少數派 ----------
function few() {
  const g = S.g;
  if (g.st === 'show') {
    const good = g.gain >= 3, got = g.gain > 0; buzz(good ? [60, 50, 60] : 40); app.className = got ? 'gold' : 'grey'; const mine = g.ans === null ? t('全隊都沒投票') : t('全隊選「{0}」', esc(qa(g.q, g.ans + 1))); const ti = t(g.win === null ? '沒有少數派' : g.win === 2 ? '平手！' : g.ans === g.win ? '少數派！' : '人太多了');
    app.innerHTML = `${bar(t('第 {0} 題', g.n))}<div class="grow"><h1 class="kai" style="font-size:16vw">${ti}</h1><p class="s">${mine}<br>${t('{0} {1} 隊，{2} {3} 隊', esc(qa(g.q, 1)), g.sides[0], esc(qa(g.q, 2)), g.sides[1])}</p><img class="me" src="${spr(me.animal, good ? 'cheer' : got ? 'idle' : 'ko')}" alt=""><div class="num kai">+${t('{0} 分', g.gain)}</div>${g.uni ? `<p class="s">${t('全隊同票 +1')}</p>` : ''}</div><p class="foot">${t('本隊目前 {0} 分', g.score)}</p>`; return;
  }
  const two = (i) => { const o = LANG.cur === 'en' ? g.q[i] : g.q[i + 3]; return `<em>${esc(qa(g.q, i))}</em>${o && o !== qa(g.q, i) ? `<small>${esc(o)}</small>` : ''}`; };
  buzz(40); app.innerHTML = `${bar(esc(me.name))}<div class="qq"><div><span>${t('第 {0} 題 / {1}', g.n, g.total)}</span><b id="sec"></b></div><p>${esc(qa(g.q, 0))}</p></div><div class="vote"><button class="op a" data-v="0">${two(1)}<span></span></button><button class="op bb" data-v="1">${two(2)}<span></span></button></div>${mates('sm st')}<p class="foot" id="ft"></p>`;
  { const p = $('.qq p'); fitText(p, 46, 20); p.style.whiteSpace = 'normal'; p.style.lineHeight = '1.2'; for (let f = 46; f >= 18; f--) { p.style.fontSize = f + 'px'; if (p.scrollHeight <= p.clientHeight + 1 && p.scrollWidth <= p.clientWidth) break; } app.querySelectorAll('.op em').forEach((e) => { e.style.whiteSpace = 'nowrap'; const m = e.parentNode.clientWidth - 24; e.style.fontSize = ''; const w = e.offsetWidth, f = parseFloat(getComputedStyle(e).fontSize); if (w > m) e.style.fontSize = Math.max(22, Math.floor(f * m / w)) + 'px'; if (e.offsetWidth > m) e.style.whiteSpace = 'normal'; }); }
  let my = g.my, end = S.at + g.left * 1000; const tick = () => { const e = $('#sec'); if (e) { const n = Math.max(0, Math.ceil((end - performance.now()) / 1000)); e.textContent = n; e.classList.toggle('hot', n <= 5); } }; const iv = setInterval(tick, 200);
  const show = (c) => app.querySelectorAll('.op').forEach((b) => { const v = Number(b.dataset.v); b.classList.toggle('on', my === v); $('span', b).textContent = t(my === v ? '{0} 票（含你）' : '{0} 票', c[v]); });
  app.querySelectorAll('.op').forEach((b) => { b.onclick = () => { my = Number(b.dataset.v); buzz(20); I('vote', { v: my }); app.querySelectorAll('.op').forEach((x) => x.classList.toggle('on', x === b)); }; });
  return { up(x) { if (x.my !== null) my = x.my; end = S.at + x.left * 1000; tick(); show(x.c); app.querySelectorAll('.mt>div').forEach((e, i) => { const v = x.vs[i]; e.classList.toggle('va', v === 0); e.classList.toggle('vb', v === 1); }); const r = x.size - x.c[0] - x.c[1]; $('#ft').textContent = my === null ? t('選人少的那邊才得分，跟隊友討論！') : r > 0 ? t('還有 {0} 人沒投，時間內可以改', r) : t('全隊投完了，時間內可以改'); }, off() { clearInterval(iv); } };
}
// ---------- 舞龍 ----------
function dragon() {
  if (S.g.fin) { buzz([80, 60, 80]); app.className = 'gold'; app.innerHTML = `${bar(t('抵達終點'))}<div class="grow"><h1 class="kai" style="font-size:18vw">${t('第 {0} 名！', S.g.fin)}</h1><img class="me" src="${spr(me.animal, 'cheer')}" alt=""><p class="s">${t('幫其他隊加油，或故意喊亂他們')}</p></div>`; return; }
  // 大熊跟大螢幕同步：背對（綠）→ 快回頭（黃，每次都有預告）→ 回頭（紅）。所有東西位置固定，按鈕不會動
  app.innerHTML = `${bar(esc(me.name))}<h1 class="kai" id="hd"></h1><div class="bearb"><div class="bi"><img class="bk" src="${pic('bear_back')}" alt=""><img class="fr" src="${pic('bear_front')}" alt=""><svg viewBox="0 0 425 626"><circle cx="124" cy="193" r="34" fill="#fff"/><circle cx="263" cy="199" r="34" fill="#fff"/><circle cx="116" cy="198" r="18" fill="#d1201a"/><circle cx="253" cy="204" r="18" fill="#d1201a"/><path d="M76 132l84 34M312 140l-86 32" stroke="#4a2410" stroke-width="20" stroke-linecap="round"/></svg></div></div><p class="s" id="sb"></p><div class="hold" id="h"><div class="c"><b class="kai"></b><span></span></div></div><div class="bar"><i></i></div><p class="foot" id="ft"></p>${mates('sm')}`;
  let st = '', k = 0, red = 0, was = 0; const h = $('#h'), sub = () => { const dn = h.classList.contains('held'), z = t(st === 'look' ? (dn ? '快放開！' : '手指離開螢幕') : dn ? '已按住 ✓' : '龍往前跑'), e = $('span', h); if (e.textContent !== z) e.textContent = z; };
  const off = holdBtn(h, () => { I('down', { k }); buzz(15); sub(); }, () => { I('up', { k, dt: Math.round(performance.now() - red) }); sub(); });
  return { off, up(g) {
    k = g.k; const now = g.st === 'look' ? 'look' : g.w ? 'soon' : 'go';
    if (now !== st) { const stop = now === 'look'; st = now; if (stop) { red = performance.now(); buzz(150); } else if (now === 'soon') buzz(40); app.className = { look: 'stop', soon: 'pre', go: 'go' }[now]; $('#hd').textContent = t({ look: '不准動！', soon: '準備放開！', go: '可以走！' }[now]); $('b', h).textContent = t(stop ? '放開' : '按住'); fit(); }
    sub(); const n = g.held.reduce((a, b) => a + b, 0); $('#sb').textContent = g.hit ? t('有人動了！全隊退 10 步') : st === 'look' ? t('大熊正在看…') : st === 'soon' ? t('大熊快要回頭了！') : t('{0} 人按住，速度 {1}%', n, Math.round(n / g.held.length * 100)); if (g.hit && !was) buzz([200, 80, 200]); was = g.hit;
    app.querySelectorAll('.mt>div').forEach((e, i) => e.classList.toggle('dn1', !!g.held[i])); $('.hold+.bar i').style.width = g.pos + '%'; $('#ft').textContent = t('已走 {0} / 100 步，剩 {1} 秒', g.pos, Math.ceil(g.left));
  } };
}
// ---------- 打年獸 ----------
const RC = { load: '#a04e06', aim: '#235c9f', fire: '#b02a1e', shield: '#0c6459' }, RH = { load: '往上滑，把毛線球裝進砲管', aim: '左右拖，對準年獸', fire: '裝滿 10 發，就按下去', shield: '年獸要噴火時，按住擋火' };
const RS = { load: '<circle cx="50" cy="60" r="31" fill="#ffd9a0" stroke="#fff" stroke-width="6"/><path d="M26 50q24-20 48 2M22 64q28-22 56 0M32 80q18-20 40-8" fill="none" stroke="#d9771a" stroke-width="5" stroke-linecap="round"/><path d="M50 34V6M36 20L50 6l14 14" fill="none" stroke="#fff" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>', aim: '<circle cx="50" cy="50" r="33" fill="none" stroke="#fff" stroke-width="8"/><circle cx="50" cy="50" r="9" fill="#ffe14a"/><path d="M50 4v22M50 74v22M4 50h22M74 50h22" stroke="#fff" stroke-width="8" stroke-linecap="round"/>', fire: '<path d="M52 4c6 22 30 30 30 58a32 32 0 0 1-64 0c0-16 10-22 14-36 8 6 10 12 10 18 8-10 12-24 10-40z" fill="#ffd23c" stroke="#fff" stroke-width="5" stroke-linejoin="round"/><path d="M50 52c4 10 14 14 14 25a14 14 0 0 1-28 0c0-10 10-13 14-25z" fill="#ff7a1a"/>', shield: '<path d="M50 6l36 12v28c0 24-16 40-36 48C30 86 14 70 14 46V18z" fill="#bdf0ff" stroke="#fff" stroke-width="7" stroke-linejoin="round"/><path d="M50 20v58M28 42h44" stroke="#16897c" stroke-width="8" stroke-linecap="round"/>' };
const ico = (r) => `<svg class="ic" viewBox="0 0 100 100" aria-hidden="true">${RS[r]}</svg>`; let told = '';
// 開始和換工作時，先用整個畫面說清楚現在的工作；點一下可以提早關
function tell(g) {
  const k = `${S.prac}${g.turn}${g.role}`; if (told === k || g.stun || g.over) return; told = k; const e = document.createElement('div'); e.className = 'tell'; e.style.background = RC[g.role];
  e.innerHTML = `<p>${t(g.turn ? '換工作了！你是' : '你是')}</p>${ico(g.role)}<h1 class="kai">${t(RN[g.role])}</h1><h2>${t(RH[g.role])}</h2>`; app.appendChild(e); buzz([120, 60, 120]); e.onpointerdown = (x) => { x.preventDefault(); e.remove(); }; setTimeout(() => e.remove(), 2600);
}
const RN = { load: '裝填手', aim: '瞄準手', fire: '點火手', shield: '盾牌手' };
function nian() {
  const g0 = S.g; buzz(60);
  if (g0.over) { app.className = g0.over === 1 ? 'gold' : 'grey'; app.innerHTML = `${bar(t('打年獸'))}<div class="grow"><h1 class="kai" style="font-size:15vw">${t(g0.over === 1 ? '打倒年獸了！' : '年獸跑掉了')}</h1><img class="me" src="${spr(me.animal, g0.over === 1 ? 'cheer' : 'ko')}" alt=""><p class="s">${t('本隊傷害 {0}', g0.dmg)}</p></div>`; return; }
  if (g0.stun) { app.className = 'stun'; buzz([200, 60, 200]); app.innerHTML = `${bar(t(RN[g0.role]))}<h1 class="kai" style="margin-top:8px">${t('被燒到了！')}</h1><p class="s">${t('全隊一起狂點，救回砲車')}</p><div class="hold" id="h"><div class="c"><b class="kai">${t('狂點')}</b><span></span></div></div><div class="bar"><i></i></div><p class="foot">${t('幾秒後也會自己恢復')}</p>`; const h = $('#h'); h.onpointerdown = (e) => { e.preventDefault(); h.classList.add('held'); setTimeout(() => h.classList.remove('held'), 70); buzz(15); I('resc'); }; return { up(g) { $('span', h).textContent = `${g.resc} / 10`; $('.bar i').style.width = g.resc * 10 + '%'; } }; }
  app.className = 'boss'; const r = g0.role; app.style.background = `linear-gradient(${RC[r]},#26345c 85%)`; const ammo = `<div class="am" style="margin:8px 0">${'<i></i>'.repeat(10)}</div>`; const hd = `${bar(esc(me.name))}<div class="job">${ico(r)}<div><b class="kai">${t(RN[r])}</b><span>${t(RH[r])}</span></div></div>${mates('sm jb')}<p class="calm" id="al"></p>`; const ft = '<p class="foot" id="ft" style="margin-top:8px"></p>'; let sp = null, off = null;
  const amUp = (g) => { app.querySelectorAll('.am i').forEach((e, i) => e.classList.toggle('on', i < g.ammo)); const a = $('.am'); if (a) a.classList.toggle('full', g.ammo >= 10); };
  if (r === 'load') {
    app.innerHTML = `${hd}${ammo}<div class="zone" id="z"><p class="tx"></p><div class="arr">↑</div><div class="crk"></div></div>${ft}`; const z = $('#z'), c = $('.crk'); let y0 = null, last = 0, id = null, am = g0.ammo;
    z.onpointerdown = (e) => { e.preventDefault(); id = e.pointerId; y0 = e.clientY; c.style.transition = 'none'; }; const fin = (e) => { if (y0 === null || e.pointerId !== id) return; const d = y0 - e.clientY; y0 = null; if (d > 36) { if (performance.now() - last > 390 && am < 10) { last = performance.now(); buzz(20); I('load'); c.style.transition = 'transform .16s ease-in'; c.style.transform = 'translateY(-110vh)'; setTimeout(() => { c.style.transition = 'none'; c.style.transform = 'translateY(240px)'; requestAnimationFrame(() => { c.style.transition = 'transform .16s ease-out'; c.style.transform = ''; }); }, 170); return; } } c.style.transition = 'transform .15s'; c.style.transform = ''; };
    z.onpointermove = (e) => { if (y0 !== null && e.pointerId === id) c.style.transform = `translateY(${Math.min(20, e.clientY - y0)}px)`; }; z.onpointerup = fin; z.onpointercancel = fin; sp = (g) => { am = g.ammo; $('.tx').textContent = g.ammo >= 10 ? t('滿了！叫隊友點火！') : t('往上滑，裝毛線球 {0} / 10', g.ammo); };
  } else if (r === 'aim') {
    app.innerHTML = `${hd}<div class="zone" id="z"><p class="tx"></p><img class="bst" src="${pic('nian')}" alt=""><div class="gl"></div><div class="rt"></div><div class="sl"><b></b></div></div>${ft}`; const z = $('#z'), R = 0.6; let x = Math.max(-R, Math.min(R, g0.aim)), sent = 0, w = z.clientWidth, h = z.clientHeight, dn = null, tm = null; const im = $('.bst'), PX = (w - 108) / 2 / R, unit = PX, iw = 0.8125 * unit; im.style.width = iw + 'px'; const ih = iw * 1.108, ty = h < 230 ? 30 : Math.max(44, (h - 120 - ih) / 2); im.style.top = ty + 'px';
    const WY = { 胸口: 0.692, 左邊爪子: 0.928, 尾巴: 0.396 }; let last = g0; const put = () => { const y = ty + ih * (last.ph > 1 ? WY[last.weakN] : 0.6); $('.rt').style.left = w / 2 + x * unit + 'px'; $('.rt').style.top = y + 'px'; $('.sl b').style.left = `calc(50% + ${x * PX}px)`; im.style.marginLeft = (last.bx * unit - iw * 0.42) + 'px'; const gl = $('.gl'); gl.hidden = last.ph < 2; gl.style.left = w / 2 + last.wx * unit + 'px'; gl.style.top = y + 'px'; $('.rt').classList.toggle('hit', last.ph > 1 ? Math.abs(x - last.wx) < 0.1 : Math.abs(x - last.bx) < 0.32); };
    const send = () => { const n = performance.now(); if (n - sent > 90) { sent = n; I('aim', { x }); } else { clearTimeout(tm); tm = setTimeout(send, 95 - (n - sent)); } }; const mv = (e) => { const b = z.getBoundingClientRect(); x = Math.max(-R, Math.min(R, (e.clientX - b.left - w / 2) / PX)); put(); send(); }; z.onpointerdown = (e) => { e.preventDefault(); dn = e.pointerId; try { z.setPointerCapture(dn); } catch (q) { /* 舊瀏覽器 */ } mv(e); }; z.onpointermove = (e) => { if (e.pointerId === dn) mv(e); }; z.onpointerup = z.onpointercancel = () => { dn = null; }; off = () => clearTimeout(tm);
    sp = (g) => { last = g; put(); $('.tx').textContent = g.ph > 1 ? t('對準發光的{0}', t(g.weakN)) : t('對準年獸，跟著牠移動'); };
  } else if (r === 'fire') {
    app.innerHTML = `${hd}${ammo}<div class="hold fire" id="h"><div class="c"><b class="kai">${t('點火')}</b><span></span></div></div>${ft}`; const h = $('#h'); let am = g0.ammo; h.onpointerdown = (e) => { e.preventDefault(); h.classList.add('held'); setTimeout(() => h.classList.remove('held'), 110); if (am >= 3) { buzz(60); I('fire'); } }; sp = (g) => { am = g.ammo; h.classList.toggle('no', am < 3); h.classList.toggle('full', am >= 10); $('span', h).textContent = am >= 10 ? t('裝滿了，快按！') : am >= 3 ? t('{0} 發，滿 10 發更痛', am) : t('等隊友裝填'); };
  } else {
    app.innerHTML = `${hd}<div class="hold shd" id="h"><div class="c"><b class="kai">${t('舉盾')}</b><span></span></div></div><p class="s">${t('盾牌力氣')}</p><div class="bar"><i></i></div>${ft}`; off = holdBtn($('#h'), () => { buzz(20); I('shield', { on: true }); }, () => I('shield', { on: false })); sp = (g) => { $('.bar i').style.width = g.en + '%'; $('#h span').textContent = t($('#h').classList.contains('held') ? '已舉盾 ✓' : '按住擋火'); };
  }
  app.querySelectorAll('.mt>div').forEach((e, i) => { const x = g0.rl[i]; if (x) { const z = $('i', e); z.textContent = t(RN[x]); z.style.background = RC[x]; } }); tell(g0);
  let atk = 0; return { off, up(g) { if (sp) sp(g); amUp(g); const a = $('#al'); a.className = g.atk ? 'alarm' : 'calm'; a.textContent = g.atk ? (r === 'shield' ? t('要噴火了！按住！ {0}', g.atk.toFixed(1)) : t('要噴火了！ {0}', g.atk.toFixed(1))) : g.last && r === 'fire' ? (g.last[1] === 2 ? t('打中弱點 {0}！', g.last[0]) : g.last[1] ? t('傷害 {0}', g.last[0]) : t('打偏了，等隊友瞄準')) : r === 'shield' ? t('等年獸噴火再舉，盾牌會累') : t('年獸血量 {0}%', g.hp); if (g.atk && !atk) buzz(r === 'shield' ? [120, 50, 120] : 60); atk = g.atk; const f = $('#ft'), soon = g.next && g.swap <= 6; f.classList.toggle('soon', !!soon); f.textContent = soon ? t('{0} 秒後換成{1}！', g.swap, t(RN[g.next])) : `${t('本隊傷害 {0}', g.dmg)}　${g.next ? t('下一個工作：{0}', t(RN[g.next])) : t('這是最後一個工作')}`; } };
}
// ---------- 成績 ----------
function result() { const w = S.r && S.r.row; if (!w) { app.innerHTML = `${bar(esc(me.name))}<div class="grow"><h2>${t('看大螢幕')}</h2></div>`; return; } const top = w.rank <= 3; app.className = top ? 'gold' : ''; buzz(w.rank === 1 ? [80, 50, 80, 50, 160] : 60); app.innerHTML = `${bar(t(GAME[S.game].name))}<div class="grow"><h1 class="kai" style="font-size:20vw">${w.rank === 1 ? t('冠軍！') : t('第 {0} 名', w.rank)}</h1><img class="me" src="${spr(me.animal, top ? 'cheer' : 'idle')}" alt=""><h2>${esc(lab(w.label))}</h2>${mates()}</div><p class="foot">${t('共 {0} 隊，看大螢幕頒獎', S.r.of)}</p>`; }
function rest() { app.innerHTML = `${bar(esc(me.name))}<div class="grow"><h1 class="kai">${t('休息中')}</h1><img class="me" src="${spr(me.animal, 'idle')}" alt=""><p class="s">${t('你的隊伍')}</p>${mates()}<p class="s">${t('等一下還有遊戲！再打開這個頁面就能接著玩，不用重新掃碼')}</p></div>`; }
// 語言各人各選，等待畫面可以隨時換
document.addEventListener('click', (e) => { const b = e.target.closest('[data-l]'); if (!b || b.closest('#lang')) return; const nm = $('#nm'); if (nm) pick.name = nm.value.trim(); setLang(b.dataset.l); staticText(); if (vkey === 'form') form(); else if (vkey === 'end') again(); else { if (view && view.off) { view.off(); view = null; } vkey = ''; draw(); } });
document.addEventListener('contextmenu', (e) => e.preventDefault()); document.addEventListener('gesturestart', (e) => e.preventDefault()); document.addEventListener('dblclick', (e) => e.preventDefault());
document.addEventListener('touchmove', (e) => { if (!app.classList.contains('scroll')) e.preventDefault(); }, { passive: false });
if (code.length === 4) askLang();
if (code.length !== 4) location.replace('/'); else if (!(store.get(skey) || {}).token) form(); else app.innerHTML = `<div class="grow"><h2>${t('回到派對中…')}</h2></div>`;
