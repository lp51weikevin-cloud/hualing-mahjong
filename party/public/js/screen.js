'use strict';
const LK = 'party-screen-lang', sl = (() => { try { return localStorage.getItem(LK); } catch (e) { return null; } })(); LANG.cur = ['zh', 'en', 'both'].includes(sl) ? sl : 'both';
const view = $('#view'), fx = $('#fx'), stage = $('#stage');
let S = null, G = null, key = '', cur = null;
const net = new Net(() => { const h = store.get('party-host') || {}; const u = new URLSearchParams(location.search).get('new'); if (S || (!u && h.code && Date.now() - h.at < 6 * 3600e3)) net.send({ t: 'host', code: (S && S.code) || h.code, token: h.token }); else net.send({ t: 'host' }); }, onMsg, (ok) => { $('#lost').hidden = ok || !S; });
const H = (a, o) => net.send({ t: 'h', a, ...o });
const P = (id) => S.players.find((p) => p.id === id) || { animal: 'cat', name: '' };
const mem = (t) => (S.roster[t] || []).map(P);
const live = () => Object.keys(S.roster).map(Number).sort((a, b) => a - b);
const tn = (i) => t(TEAMS[i][0]), tb = (i) => (LANG.cur === 'both' ? `${TEAMS[i][0]}<small>${EN[TEAMS[i][0]]}</small>` : tn(i));
const tag = (i) => `<span class="name" style="--c:${TEAMS[i][1]}">${tb(i)}</span>`;
const url = () => `${location.origin}/p?r=${S.code}`;
// 名字：框固定大小，字自動縮小或分兩行，不切掉
const nm = (p, max, st = '') => `<b class="nm2${p.bot ? ' bot' : ''}" data-m="${max}" style="${st}"><span>${esc(p.name)}</span></b>`;
const fitN = (r = view) => r.querySelectorAll('.nm2').forEach((e) => fitText(e, Number(e.dataset.m), 10));
const qnB = () => `<button class="btn s" data-qn>${t('少數派：{0} 題，約 {1} 分鐘', S.qn, S.est.few)}</button>`;
function fit() { const s = Math.min(innerWidth / 1920, innerHeight / 1080); stage.style.transform = `scale(${s})`; } addEventListener('resize', fit); fit();
function onMsg(m) {
  if (m.t === 'hosted') { const o = store.get('party-host') || {}; store.set('party-host', { code: m.code, token: m.token, at: Date.now() }); if (o.code !== m.code) { const q = store.get('party-qs'); if (q) H('qs', q); } if (location.search) history.replaceState(0, '', '/screen'); return; }
  if (m.t === 'pair') return showPair(m.key);
  if (m.t === 'err') { alert(t(m.msg)); return; }
  if (m.t === 'full') { const old = S; S = m; if (m.g) G = m.g; musUI(); hostUI(old); remoteUI(old); $('#lost').hidden = true; render(old); if (!old || old.ph !== m.ph) showBar(); return; }
  if (m.t === 'g' && S && S.ph === 'play') { G = m.g; if (cur && cur.up) cur.up(G); tune(); }
}
// 配樂：舞龍跟著倒數走，大熊回頭就靜音；打年獸剩 45 秒或血剩兩成換決戰曲
let rage = false;
function tune() {
  if (!S) return; const p = S.ph, g = p === 'play' ? G : null; Snd.hush(!!g && !S.pause && S.game === 'dragon' && g.st === 'look');
  if (p !== 'play' || S.prac) rage = false;
  if (S.pause) return Snd.track(null);
  if (p === 'intro') { Snd.track('how'); Snd.prep('practice'); } else if (p === 'result') Snd.track('party'); else if (p === 'break') Snd.track(null);
  else if (p === 'official' || p === 'count') { Snd.track(null); Snd.prep(S.prac ? 'practice' : S.game); }
  else if (p !== 'play') Snd.track('lobby');
  else if (!g) return; else if (S.prac) Snd.track(g.over ? null : 'practice');
  else if (S.game === 'dragon') Snd.track('dragon', () => 90 - G.left);
  else if (S.game === 'nian') { if (g.over) return Snd.track(null); if (g.left < 80) Snd.prep('nianfinal'); if (g.left <= 45 || g.hp <= g.max * 0.2) rage = true; if (rage) Snd.track('nianfinal', () => Math.max(0, 45 - G.left)); else Snd.track('nian', () => 180 - G.left); }
  else Snd.track('few');
}
function render(old) {
  if (S.ph !== 'intro') { TutScene.stop(); Film.stop(); }
  stage.dataset.ph = S.ph; stage.dataset.bg = stage.className === 'boss' ? 'nian' : S.ph === 'play' && S.game !== 'nian' ? S.game : 'lobby';
  const k = [S.code, S.ph, S.prac, S.game, S.ph === 'count' ? S.cd : '', S.ph === 'result' ? S.played.length : ''].join();
  if (S.ph === 'lobby' && old && old.ph === 'lobby' && S.players.length > old.players.length) Snd.join();
  if (k !== key) {
    key = k; fx.textContent = ''; stage.className = S.game === 'nian' && ['intro', 'ready', 'official', 'count', 'play'].includes(S.ph) ? 'boss' : ''; view.innerHTML = '';
    cur = ({ lobby, teams, intro, ready, official, count, play, result, break: rest })[S.ph]();
  }
  if (S.ph === 'play' && S.prac && !$('.prac')) view.insertAdjacentHTML('beforeend', ribbon()); if (cur && cur.sync) cur.sync(old); if (S.ph === 'play' && G && cur.up) cur.up(G, S.ev); tune();
}
// ---------- 主持人控制：右下角暫停鍵，暫停後出現大按鈕 ----------
const LIVE = ['intro', 'official', 'count', 'play']; let sure = null;
function hostUI(old) {
  const on = LIVE.includes(S.ph); $('#hold').hidden = !on || !!S.pause; $('#hold span').textContent = t('暫停'); const el = $('#paused'); el.hidden = !S.pause; $('#bar').classList.toggle('up', !!S.pause); $('#bar').classList.toggle('solo', !on || !!S.pause);
  if (!S.pause) { sure = null; if (old && old.pause) { el.innerHTML = ''; tune(); if (S.ph === 'play') Snd.gong(); } return; }
  if (!old || !old.pause) { tune(); Film.pause(); }
  if (S.rs > 0) { el.innerHTML = `<div class="pz"><div class="kai t">${bi('準備繼續')}</div><div class="kai t n">${S.rs}</div></div>`; Snd.beat(3 - S.rs); return; }
  const B = (a, z, c) => `<button class="btn ${c}" data-c="${a}">${bi(sure === a ? '再按一次確認' : z)}</button>`;
  el.innerHTML = `<div class="pz"><div class="kai t">${bi('暫停中')}</div><p>${bi('全部手機都停住了，不會扣分')}</p><button class="btn g go" data-c="resume">${bi('繼續')}</button><div class="rw">${B('redo', '重新開始這關', 'o')}${B('stop', '停止，回到選關', 'r')}${S.ph === 'play' ? B('skip', S.prac ? '結束試玩' : '直接結算', 's') : ''}</div></div>`;
  el.querySelectorAll('[data-c]').forEach((b) => { b.onclick = () => { const a = b.dataset.c; if (a === 'resume') return H('pause', { on: false }); if (sure !== a && !(a === 'skip' && S.prac)) { sure = a; hostUI(S); setTimeout(() => { if (sure === a && S.pause) { sure = null; hostUI(S); } }, 4000); return; } sure = null; H(a); }; });
}
// ---------- 主持人手機遙控：配對 ----------
let pairing = 0;
function remoteUI(old) { $('#bRem').textContent = t(S.rem ? '遙控已連上' : '手機遙控'); $('#bRem').classList.toggle('on', !!S.rem); if (pairing && old && S.rem > old.rem) { pairing = 0; $('#modal').hidden = true; Snd.good(); } }
function askPair() { pairing = 1; if (!S.rem) return net.send({ t: 'pair' }); const m = $('#modal'); m.hidden = false; m.innerHTML = `<div style="text-align:center"><h2>${t('主持人手機遙控')}</h2><p>${t('已經有 {0} 支遙控器連著。', S.rem)}</p><div class="r" style="justify-content:center"><button class="btn s" id="r0">${t('關閉')}</button><button class="btn r" id="r1">${t('中斷所有遙控器')}</button><button class="btn" id="r2">${t('再連一支')}</button></div></div>`; $('#r0').onclick = () => { pairing = 0; m.hidden = true; }; $('#r1').onclick = () => { net.send({ t: 'unpair' }); pairing = 0; m.hidden = true; }; $('#r2').onclick = () => net.send({ t: 'pair' }); }
function showPair(k) { const m = $('#modal'), q = qrcode(0, 'M'); q.addData(`${location.origin}/host?r=${S.code}&k=${k}`); q.make(); m.hidden = false; pairing = 1; m.innerHTML = `<div style="text-align:center"><h2>${t('主持人手機遙控')}</h2><div style="width:min(300px,48vh);margin:14px auto">${q.createSvgTag({ scalable: true, margin: 0 })}</div><p>${t('用主持人的手機掃這個 QR Code。只能用一次，兩分鐘內有效，別的客人之後再掃也沒用。')}</p><div class="r" style="justify-content:center"><button class="btn s" id="r0">${t('關閉')}</button></div></div>`; $('#r0').onclick = () => { pairing = 0; m.hidden = true; }; }
// ---------- 等待室 ----------
function lobby() {
  view.innerHTML = `<div id="floor"></div><div class="abs kai t" style="left:92px;top:34px;font-size:136px;line-height:1.2">${t('絨毛運動會')}${LANG.cur === 'both' ? '<span style="font-size:54px;margin-left:28px">Fluffy Games</span>' : ''}</div>
<div class="abs jp" style="left:98px;top:226px;font-size:46px;font-weight:900;line-height:1.25">${bi('手機掃右邊 QR Code，免登入')}</div><div class="abs jp" id="jl" style="left:98px;top:300px;font-size:34px;font-weight:700">${t('或打開 {0} 輸入房號', `<b style="color:#ffe08a">${esc(location.host)}</b>`)} <b style="font-size:74px;letter-spacing:.12em;color:#ffe08a;margin-left:14px;vertical-align:-10px">${S.code}</b></div>
<div id="qr"></div><div class="abs jp" style="left:98px;top:408px;display:flex;gap:44px;z-index:5"><div class="opt">${t('分隊')}<button data-mode="auto">${t('自動平均')}</button><button data-mode="pick">${t('自己選隊')}</button></div><div class="opt">${t('隊數')}<button data-n="-1" aria-label="${t('減少隊數')}">－</button><span id="cnt" style="min-width:118px;text-align:center"></span><button data-n="1" aria-label="${t('增加隊數')}">＋</button></div><div class="opt" id="capo">${t('每隊最多')}<button data-cap="-1" aria-label="${t('減少人數上限')}">－</button><span id="capn" style="min-width:86px;text-align:center"></span><button data-cap="1" aria-label="${t('增加人數上限')}">＋</button></div></div>
<div id="lobby"><div id="crowd"></div></div><div class="foot"><button class="btn s" id="qe">${t('自訂題目')}</button><span id="qnw">${qnB()}</span><button class="btn g" data-h="split"></button></div>`;
  // 加入資訊的底框跟著內容調整寬度（正式網址比較長）；真的太長才把那一行縮小，不能碰到 QR Code
  const box0 = () => { if (!$('#jl')) return; const MAX = 1160; view.querySelectorAll('.jp').forEach((l) => { l.style.transform = ''; l.style.transformOrigin = '0 50%'; const w = l.scrollWidth; if (w > MAX) l.style.transform = `scale(${MAX / w})`; }); view.style.setProperty('--pw', Math.max(820, ...[...view.querySelectorAll('.jp')].map((e) => Math.min(MAX, e.offsetWidth))) + 74 + 'px'); };
  box0(); document.fonts.ready.then(box0);
  const q = qrcode(0, 'M'); q.addData(url()); q.make(); $('#qr').innerHTML = q.createSvgTag({ scalable: true, margin: 0 });
  const seen = new Map();
  view.querySelectorAll('[data-mode]').forEach((b) => { b.onclick = () => H('cfg', { mode: b.dataset.mode }); });
  view.querySelectorAll('[data-n]').forEach((b) => { b.onclick = () => { let c = (S.count || S.auto) + Number(b.dataset.n); if (S.count === 3 && b.dataset.n === '-1') c = 0; H('cfg', { count: c > 10 ? 10 : c < 3 ? 0 : c }); }; });
  view.querySelectorAll('[data-cap]').forEach((b) => { b.onclick = () => H('cfg', { cap: Math.max(3, Math.min(20, S.cap + Number(b.dataset.cap))) }); });
  $('#qe').onclick = editQ; let was = '', optk = '';
  return { sync() {
    const box = $('#crowd'), n = S.players.length; let w = 200, a = 0;
    // 依人數挑排數：名字框夠寬、娃娃夠大
    if (n) { let bs = 0; for (let r = 1; r <= 5; r++) { const c = Math.ceil(n / r), W = Math.min(200, Math.floor(1850 / c) - 8), A = Math.min(W * 1.12, Math.floor(424 / r) - 54), v = Math.min(W * 0.52, A); if (v > bs) { bs = v; w = W; a = A; } } }
    box.style.setProperty('--w', w + 'px'); box.style.setProperty('--a', a + 'px'); const refit = was !== w + '/' + a; was = w + '/' + a;
    for (const [id, el] of seen) if (!S.players.some((p) => p.id === id)) { el.remove(); seen.delete(id); }
    for (const p of S.players) { let el = seen.get(p.id); if (!el) { el = document.createElement('div'); el.className = 'pp'; el.innerHTML = '<img alt=""><b class="nm2" data-m="30"></b>'; el.onclick = () => { if (confirm(t('請「{0}」離開房間？', P(p.id).name))) H('kick', { id: p.id }); }; seen.set(p.id, el); box.append(el); } const im = $('img', el), src = spr(p.animal, 'idle'); if (im.getAttribute('src') !== src) im.src = src; { const b = $('b', el); if (b.textContent !== p.name || refit) { b.innerHTML = `<span>${esc(p.name)}</span>`; fitText(b, 30, 10); } } el.style.setProperty('--c', p.team === null ? '#ffffff66' : TEAMS[p.team][1]); el.classList.toggle('zz', !p.on); }
    let h = $('#hint'); if (!n && !h) { h = document.createElement('div'); h.id = 'hint'; h.style.cssText = 'font-size:44px;font-weight:900;text-align:center;line-height:1.6'; h.innerHTML = `${bi('等大家加入…')}<br><span style="font-size:32px;font-weight:700;color:#ffd9b0">${bi('人不夠沒關係，電腦玩家會自動補滿每一隊')}</span>`; box.append(h); } else if (n && h) h.remove();
    view.querySelectorAll('[data-mode]').forEach((b) => b.classList.toggle('on', b.dataset.mode === S.mode)); $('#cnt').textContent = S.count ? t('{0} 隊', S.count) : t('自動 {0}', S.auto); $('#capo').hidden = S.mode !== 'pick'; $('#capn').textContent = t('{0} 人', S.cap); $('#qnw').innerHTML = qnB(); if (optk !== S.mode) { optk = S.mode; box0(); }
    const on = S.players.length; $('[data-h=split]').textContent = on ? t('{0} 人到齊，分隊！', on) : t('先用電腦玩家試玩');
  } };
}
function editQ() {
  const q = store.get('party-qs') || { qs: [], bank: true }, m = $('#modal'); m.hidden = false;
  m.innerHTML = `<div><h2>${t('自訂少數派題目')}</h2><p>${t('一行一題，用「/」分開：')}<b>${t('題目 / 選項一 / 選項二')}</b><br>${t('例如：老闆會先敬酒還是先抽獎？/ 先敬酒 / 先抽獎')}<br>${t('要中英對照，後面再接英文的三格：')}<b>題目 / 選項一 / 選項二 / question / option 1 / option 2</b></p><textarea id="qt" spellcheck="false"></textarea><label><input type="checkbox" id="qb"> ${t('也混入內建的 80 題（隨機出題，同一場派對不重複）')}</label><div class="r"><button class="btn s" id="qx">${t('取消')}</button><button class="btn" id="qs">${t('儲存')}</button></div></div>`;
  $('#qt').value = q.qs.map((x) => x.join(' / ')).join('\n'); $('#qb').checked = q.bank !== false; $('#qx').onclick = () => { m.hidden = true; };
  $('#qs').onclick = () => { const lines = $('#qt').value.split('\n').map((l) => l.trim()).filter(Boolean), qs = lines.map((l) => l.split(/[/／|｜]/).map((x) => x.trim())), bad = qs.findIndex((x) => (x.length !== 3 && x.length !== 6) || x.some((y) => !y)); if (bad >= 0) { alert(`${t('第 {0} 題格式不對：', bad + 1)}\n${lines[bad]}\n\n${t('請用「題目 / 選項一 / 選項二」')}`); return; } const o = { qs, bank: $('#qb').checked || !qs.length }; store.set('party-qs', o); H('qs', o); m.hidden = true; };
}
// ---------- 分隊、選關、說明 ----------
const gn = (g) => t(GAME[g].name).replace(/[！!]/, '');
const gameBtns = () => { const nx = ORDER.find((g) => !S.played.includes(g)); return ORDER.map((g) => `<button class="btn ${g === nx ? 'g' : 's'} ${S.played.includes(g) ? 'done' : ''}" data-game="${g}">${S.played.includes(g) ? t('再玩 {0}', gn(g)) : gn(g)}</button>`).join(''); };
const bindG = () => view.querySelectorAll('[data-game]').forEach((b) => { b.onclick = () => H('game', { g: b.dataset.game }); });
function teams() {
  const ts = live(); view.innerHTML = `<div class="kai t h1">${bi('找到你的隊友！')}</div><div class="sub">${bi('看手機上的隊名和顏色，跟隊友坐在一起')}</div><div class="grid ${ts.length <= 3 ? 'few-t' : ''}">${ts.map((t0, i) => `<div class="tc" style="--c:${TEAMS[t0][1]};animation-delay:${i * 0.09}s"><h3>${tb(t0)}</h3><div class="m">${mem(t0).map((p) => `<div class="${p.bot ? 'bot' : ''}"><img src="${spr(p.animal, 'idle')}" alt="">${nm(p, ts.length <= 3 ? 34 : 26)}</div>`).join('')}</div></div>`).join('')}</div><div class="foot"><button class="btn s" data-h="mix">${t('重新分隊')}</button>${S.played.includes('few') ? '' : qnB()}${gameBtns()}${S.played.length ? `<button class="btn s" data-h="rest">${t('休息一下')}</button>` : ''}</div>`;
  bindG(); fitN(); document.fonts.ready.then(() => fitN()); Film.preload(ORDER.find((g) => !S.played.includes(g)) || 'few'); Snd.sting('s_teams', Snd.good); const r0 = JSON.stringify(S.roster); return { sync() { const q = $('[data-qn]'); if (q) q.outerHTML = qnB(); if (JSON.stringify(S.roster) !== r0) { key = ''; view.innerHTML = ''; cur = teams(); key = [S.code, S.ph, S.game, '', ''].join(); } } };
}
function intro() { // 動畫說明
  TutScene.stop(); const g = GAME[S.game]; let at = -1;
  view.innerHTML = `<div class="kai t h1">${bi(g.name)}</div><div class="pill" style="left:44px;top:34px;padding:8px 28px;font-size:36px">${t('玩法說明')} <span id="sn"></span></div><div id="scene"></div><div class="mock"><div id="mk"></div></div><div class="cap"><div id="cp"></div><div class="dots"></div></div><div class="foot tut"><button class="btn s" id="pv">${t('上一步')}</button><button class="btn s" id="nx">${t('下一步')}</button><button class="btn g" data-h="try">${t('直接試玩')}</button><button class="btn s" data-h="go">${t('跳過說明，正式開始')}</button></div>`;
  $('#pv').onclick = () => H('step', { d: -1 }); $('#nx').onclick = () => (S.step + 1 >= S.steps ? H('try') : H('step', { d: 1 }));
  return { sync() { if (S.ev === 'step' || at !== S.step) { at = S.step; const x = TUT[S.game][at]; $('#sn').textContent = `${at + 1} / ${S.steps}`; $('#cp').innerHTML = bi(x[1]); $('#mk').innerHTML = demo(x[0]); $('.dots').innerHTML = TUT[S.game].map((_, i) => `<i class="${i === at ? 'on' : ''}"></i>`).join(''); fx.textContent = ''; TutScene.stop(); if (!Film.play($('#scene'), S.game, at)) TutScene.play($('#scene'), S.game, at); } } };
}
function ready() { Snd.good(); const a = ['sheep', 'cat', 'panda', 'fox', 'pig', 'penguin', 'rabbit', 'frog']; view.innerHTML = `<div class="kai t h1" style="font-size:96px">${bi('試玩結束，都學會了嗎？')}</div><div class="rdy">${a.map((x, i) => `<img src="${spr(x, i % 2 ? 'idle' : 'cheer')}" alt="" style="animation-delay:-${i * 0.13}s">`).join('')}</div><div class="cap" style="top:690px"><div>${bi('接下來是正式比賽，會計分！')}</div></div><div class="foot" style="bottom:60px"><button class="btn s" data-h="tut">${t('再看一次說明')}</button><button class="btn s" data-h="try">${t('再試玩一次')}</button><button class="btn g" data-h="go" style="font-size:56px;padding:22px 80px">${t('正式開始！')}</button></div>`; return {}; }
function official() { view.innerHTML = `<div class="rays"></div><div class="ann kai t">${bi('正式比賽開始！')}</div><div class="off2">${bi(GAME[S.game].name)}</div><div class="off3">${bi('現在開始計分！')}</div>`; Snd.sting('s_official', Snd.win); confetti(140); return {}; }
function count() { const w = S.prac ? '試玩開始！' : '開始！'; view.innerHTML = `${S.prac ? ribbon() : ''}<div id="cd" class="kai t"><span>${S.cd > 0 ? S.cd : bi(w)}</span></div>`; if (!S.cd) $('#cd').style.fontSize = '260px'; if (S.cd) Snd.beat(3 - S.cd); else Snd.gong(); return {}; }
const ribbon = () => `<div class="prac">${t('試玩中，不計分')}${LANG.cur === 'both' ? ' · ' + EN['試玩中，不計分'] : ''}</div>`;
const clock = (s) => { const n = Math.ceil(s); return n >= 60 ? `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}` : String(n); };
let lastSec = -1; const tickSec = (l, hot) => { const n = Math.ceil(l), c = $('.clock'); if (c && n !== lastSec) { lastSec = n; c.textContent = clock(l); c.classList.toggle('hot', n <= hot); if (n <= hot && n > 0) Snd.tick(); } };
const play = () => ({ few: fewV, dragon: dragonV, nian: nianV })[S.game]();
// ---------- 少數派 ----------
function fewV() {
  let k = ''; lastSec = -1;
  return { up(g) {
    const kk = g.n + g.st;
    if (k !== kk) {
      k = kk; lastSec = -1; const wl = (s) => [...s].reduce((a, c) => a + (c.charCodeAt(0) < 256 ? 0.55 : 1), 0), q3 = [0, 1, 2].map((i) => qa(g.q, i)), e3 = [0, 1, 2].map((i) => (LANG.cur === 'both' && g.q[i + 3] ? `<span class="en">${esc(g.q[i + 3])}</span>` : '')), L = wl(q3[0]), fs = L > 24 ? 52 : L > 17 ? 64 : 80, f2 = (s) => Math.min(110, Math.floor(820 / Math.max(1, wl(s))));
      view.innerHTML = `<div class="kai t h1" style="font-size:78px;top:12px">${bi(g.st === 'vote' ? '選人少的那邊！' : '開票！')}</div><div class="pill" style="left:44px;top:34px;padding:8px 28px;font-size:42px">${t('第 {0} 題 / {1}', g.n, g.total)}</div>${g.st === 'vote' ? '<div class="pill kai clock"></div>' : ''}<div id="q" style="font-size:${fs}px"><div>${esc(q3[0])}${e3[0]}</div></div><div class="side a" id="sa"><h2 class="kai" style="font-size:${f2(q3[1])}px">${esc(q3[1])}${e3[1]}</h2><p></p><div class="gs"></div></div><div class="side b" id="sb"><h2 class="kai" style="font-size:${f2(q3[2])}px">${esc(q3[2])}${e3[2]}</h2><p></p><div class="gs"></div></div><div class="vs"></div>${g.st === 'vote' ? `<div id="chips" class="${live().length <= 5 ? 'lg' : ''}">${live().map((i) => `<div class="chip" data-t="${i}" style="--c:${TEAMS[i][1]}"><div class="z">${mem(i).slice(0, 6).map((p) => `<img src="${spr(p.animal, 'idle')}" alt="">`).join('')}</div><i>${tb(i)}</i><span></span></div>`).join('')}</div>` : ''}`;
      if (g.st === 'show') this.show(g); else Snd.good(); if (S.prac) view.insertAdjacentHTML('beforeend', ribbon());
    }
    if (g.st === 'vote') { tickSec(g.left, 5); view.querySelectorAll('.chip').forEach((c) => { const v = g.voted[c.dataset.t]; $('span', c).textContent = v[0] >= v[1] ? t('好了') : `${v[0]}/${v[1]}`; c.classList.toggle('ok', v[0] >= v[1]); }); }
  }, show(g) {
    const r = g.res; Snd.gong();
    ['#sa', '#sb'].forEach((id, i) => { const el = $(id), ts = r.side[i], w = r.win === i, tie = r.win === 2; const why = w ? '少數派，每隊 +3 分！' : tie ? '平手，每隊 +1 分' : r.win === null ? (ts.length ? '全部選同一邊，沒有少數派' : '') : '人太多了'; $('p', el).innerHTML = `${t('{0} 隊', ts.length)}　${why ? t(why) : ''}${LANG.cur === 'both' && why ? `<span class="en">${EN[why]}</span>` : ''}`; if (!w && !tie) el.classList.add('lose'); $('.gs', el).style.setProperty('--k', ts.length > 6 ? 1 : ts.length > 4 ? 1.2 : ts.length > 2 ? 1.45 : 1.75); $('.gs', el).innerHTML = ts.map((k0, j) => `<div class="gp ${w || tie ? 'win' : ''}" style="animation-delay:${0.25 + j * 0.12}s"><div class="z">${mem(k0).slice(0, 6).map((p) => `<img src="${spr(p.animal, w ? 'cheer' : tie ? 'idle' : 'ko')}" alt="">`).join('')}</div>${tag(k0)}${r.gain[k0] ? `<u>+${r.gain[k0]}</u>` : ''}</div>`).join(''); });
    if (r.win === 0 || r.win === 1) { setTimeout(() => { Snd.good(); confetti(60, r.win ? 960 : 0, 960); }, 500); }
  } };
}
// ---------- 舞龍 ----------
function dragonV() {
  const ts = live(), n = ts.length, lh = Math.min(806 / n, 170), f = Math.min(1.5, lh / 80.6), top = (806 - lh * n) / 2, W = 404 * f, els = {}; lastSec = -1;
  view.innerHTML = `<div class="kai t h1" style="top:14px">${bi('一二三，舞龍頭！')}</div><div class="sub">${bi('全隊一條龍，一人沒停，全隊後退')}</div><div class="pill kai clock"></div><div id="field">${ts.map((k0, i) => `<div class="lane" style="top:${top + i * lh}px;height:${lh}px;z-index:${i + 1}">${tag(k0)}<div class="dg" data-t="${k0}" style="width:${W}px;height:${W * 0.262}px"><div class="in" style="position:absolute;inset:0"><img class="bd" src="${pic('dragon_' + k0)}" alt="">${mem(k0).slice(0, 6).map((p, j, a) => `<img class="rd" src="${spr(p.animal, 'ride')}" alt="" style="left:${W * (0.03 + j * (0.68 / a.length))}px;width:${W * 0.15}px;height:${W * 0.18}px;bottom:${W * 0.128}px">`).join('')}</div><div class="say">${LANG.cur === 'both' ? `有人動了！退 10 步 ${EN['退 10 步']}` : t('有人動了！退 10 步')}</div></div></div>`).join('')}</div><div id="goal"></div><div id="den"></div><div id="beam"></div><div id="chant" class="kai"></div><div id="bear"><img class="bk" src="${pic('bear_back')}" alt=""><img class="fr" src="${pic('bear_front')}" alt=""><svg viewBox="0 0 425 626"><circle cx="124" cy="193" r="34" fill="#fff"/><circle cx="263" cy="199" r="34" fill="#fff"/><circle cx="116" cy="198" r="18" fill="#d1201a"/><circle cx="253" cy="204" r="18" fill="#d1201a"/><path d="M76 132l84 34M312 140l-86 32" stroke="#4a2410" stroke-width="20" stroke-linecap="round"/></svg></div><div class="pill" id="dtip"></div>`;
  view.querySelectorAll('.dg').forEach((e) => { els[e.dataset.t] = e; }); const X0 = 150, X1 = 1430 - W; let st = '', ch = -1, wn = false; const hit = {}, fin = {};
  return { up(g) {
    tickSec(g.left, 10);
    if (g.st !== st) { st = g.st; stage.classList.toggle('look', st === 'look'); ch = -1; const c = $('#chant'); c.classList.toggle('stop', st === 'look'); if (st === 'look') { c.innerHTML = bi('不准動！'); Snd.look(); $('#dtip').innerHTML = bi('全隊放開手！'); $('#dtip').classList.remove('wn'); wn = false; } else $('#dtip').innerHTML = bi('全隊按住，往前跑！'); }
    if (st === 'go' && g.chant !== ch) { if (g.chant > ch && g.chant > 0) Snd.beat(g.chant - 1); ch = g.chant; $('#chant').innerHTML = ['一', '二', '三', '舞龍頭'].map((w, i) => `<span class="${i < ch ? 'on' : ''}">${bi(w)}</span>`).join(' '); }
    stage.classList.toggle('peek', st === 'go' && (!!g.w || !!g.fake)); if (st === 'go' && !!g.w !== wn) { wn = !!g.w; if (wn) Snd.tick(); $('#dtip').innerHTML = bi(wn ? '準備放開！' : '全隊按住，往前跑！'); $('#dtip').classList.toggle('wn', wn); }
    for (const k in g.d) { const [pos, held, fi, h] = g.d[k], e = els[k]; if (!e) continue; e.style.transform = `translateX(${X0 + (X1 - X0) * pos / 100}px)`; e.classList.toggle('run', st === 'go' && held > 0 && !fi); e.classList.toggle('hit', !!h); if (h && !hit[k]) Snd.bad(); hit[k] = h; if (fi && !fin[k]) { fin[k] = 1; const b = document.createElement('div'); b.className = 'fin kai'; b.textContent = t('第 {0}', fi); b.style.right = '-120px'; e.append(b); Snd.good(); } }
  } };
}
// ---------- 打年獸 ----------
const U = 800, WK = { chest: [0, 498], paw: [-0.22, 668], tail: [0.36, 285] };
function nianV() {
  const ts = live(), n = ts.length, front = n <= 6 ? n : 6, low = { 3: [235, 700, 1645], 4: [228, 690, 1240, 1698] }[n], back = n - front, ct = {}, pos = {}; lastSec = -1;
  const mk = (t, cx, by, s, z) => { pos[t] = [cx, by - 225 * s]; const m = mem(t), w = 94 * s, pl = n > 6 ? [[-184, -92], [92, -92], [-164, -14], [72, -14], [-168, -166], [80, -166]] : n > 4 ? [[-172, -134], [62, -134], [-172, -8], [62, -8], [-172, -260], [62, -260]] : [[-185, -134], [95, -134], [-185, -8], [95, -8], [-185, -260], [95, -260]], fz = n > 4 ? 23 : 27; /* 7 隊以上太擠，不放名字 */ return `<div class="ct" data-t="${t}" style="--z:${z};left:${cx - 160 * s}px;top:${by - 270 * s}px;width:${320 * s}px;height:${270 * s}px"><img class="cn" src="${pic('cannon_' + t)}" alt="" style="left:${30 * s}px;bottom:${6 * s}px;width:${260 * s}px">${m.slice(0, pl.length).map((p, i) => `<img class="mb" data-i="${i}" src="${spr(p.animal, 'idle')}" alt="" style="left:${(160 + pl[i][0]) * s}px;bottom:${-pl[i][1] * s - 24 * s}px;width:${w}px;height:${w * 1.13}px;z-index:${i > 1 && i < 4 ? 3 : 0}">${n > 6 ? '' : `${nm(p, fz, `position:absolute;transform:translateX(-50%);left:${(160 + pl[i][0] + 47) * s}px;bottom:${-pl[i][1] * s - 34 * s}px;width:${w * 1.16}px;height:${38 * Math.max(s, 0.95)}px;padding:0 2px;border-radius:9px;z-index:${i > 1 && i < 4 ? 4 : 1}`)}`}`).join('')}<div class="am" style="bottom:${26 * s}px">${'<i></i>'.repeat(10)}</div><div class="name" style="--c:${TEAMS[t][1]};bottom:${-14 * s}px">${tb(t)}</div><div class="dome" style="left:${-30 * s}px;right:${-30 * s}px;top:${10 * s}px;bottom:${-20 * s}px"></div></div>`; };
  const fs = n <= 4 ? 1.15 : 0.92, bx = back === 1 ? [200] : back === 2 ? [180, 1740] : back === 3 ? [165, 480, 1755] : [165, 480, 1440, 1755];
  let html = ''; ts.slice(0, back).forEach((t, i) => { html += mk(t, bx[i], 742, 0.84, 2); }); ts.slice(back).forEach((t, i) => { html += mk(t, low ? low[i] : front === 6 ? 165 + i * 318 : [165, 500, 960, 1420, 1755][i], 1035, fs, 12); });
  view.innerHTML = `<div id="ground"></div><div id="beast"><div class="in"><img class="no" src="${pic('nian')}" alt=""><img class="hu" src="${pic('nian_hurt')}" alt=""><div id="glow"></div></div></div>${ts.map((t) => `<div class="ring" data-r="${t}" style="--c:${TEAMS[t][1]}"></div>`).join('')}${html}<div id="hp"><div><span class="kai" style="font-size:54px;color:#ffe9a8;line-height:1.2">${LANG.cur === 'both' ? '年獸 Nian' : t('年獸')}</span><span id="hpt"></span></div><div class="b"><i></i></div></div><div class="pill kai clock" style="left:44px;right:auto"></div><div class="pill" id="tip" style="left:44px;top:182px;padding:10px 26px;font-size:36px;line-height:1.3;z-index:30"></div><div class="pill" id="rk"></div>`;
  fitN(); view.querySelectorAll('.ct').forEach((e) => { ct[e.dataset.t] = e; }); const beast = $('#beast'), glow = $('#glow'), prev = {}; let hurtT = 0, wk = '', ph = 0, atk = false, over = 0, rkT = 0, lb = 0;
  const anim = (cls, x, y, frames, ms, txt) => { const e = document.createElement('div'); e.className = cls; e.style.left = x + 'px'; e.style.top = y + 'px'; if (txt) e.textContent = txt; fx.append(e); const a = e.animate(frames, { duration: ms, easing: 'ease-out', fill: 'forwards' }); a.onfinish = () => e.remove(); setTimeout(() => e.remove(), ms + 400); };
  const shoot = (k, aim, d, q, g) => { const [x, y] = pos[k], tx = 960 + aim * U, ty = q === 2 ? 150 + WK[g.weak][1] : 420 + Math.random() * 120; Snd.shot(); anim('boom', x, y, [{ transform: 'scale(.3)', opacity: 1 }, { transform: 'scale(1.2)', opacity: 0 }], 320); for (let i = 0; i < 4; i++) { const sx = (Math.random() - 0.5) * 70; setTimeout(() => anim('shell', x, y, [{ transform: 'rotate(0)' }, { transform: `translate(${(tx - x) / 2 + sx}px,${(ty - y) / 2 - 120}px) rotate(200deg)`, offset: 0.55 }, { transform: `translate(${tx - x + sx}px,${ty - y}px) rotate(420deg)` }], 480), i * 55); }
    setTimeout(() => { anim('boom', tx, ty, [{ transform: 'scale(.3)', opacity: 1 }, { transform: 'scale(1.5)', opacity: 0 }], 380); anim('dmg ' + (q === 2 ? 'w' : q ? '' : 'x'), tx + (Math.random() - 0.5) * 160, ty - 40, [{ transform: 'translate(-50%,-20%) scale(.5)', opacity: 1 }, { transform: 'translate(-50%,-140%) scale(1)', opacity: 1, offset: 0.6 }, { transform: 'translate(-50%,-220%)', opacity: 0 }], 1100, q === 2 ? t('弱點 {0}！', d) : q ? String(d) : t('打偏 {0}', d)); if (q === 2) { Snd.weak(); beast.classList.add('hurt'); hurtT = performance.now(); } }, 500); };
  return { up(g) {
    if (!over) tickSec(g.left, 10); beast.style.transform = `translateX(${g.bx * U}px)`; if (hurtT && performance.now() - hurtT > 420 && !over) { beast.classList.remove('hurt'); hurtT = 0; }
    $('#hp i').style.width = (g.hp / g.max * 100) + '%'; $('#hpt').textContent = `${t('第 {0} 階段', g.ph)}　${g.hp.toLocaleString()} / ${g.max.toLocaleString()}`;
    const w = g.ph > 1 ? g.weak : '', tipk = w + g.ph + (g.left <= 30 && !S.prac); if (wk !== tipk) { wk = tipk; glow.hidden = !w; if (w) { glow.style.left = 273 + WK[w][0] * U + 'px'; glow.style.top = WK[w][1] + 'px'; } $('#tip').innerHTML = (w ? `<div style="color:#ffe14a">${bi('弱點在{0}！傷害兩倍', g.weakN)}</div>` : `<div>${bi('先練習裝填和瞄準')}</div>`) + (g.left <= 30 && !S.prac ? `<div style="color:#ffe14a">${bi('最後 30 秒，傷害加倍！')}</div>` : `<div>${bi('裝滿 10 發再點火最痛')}</div>`); }
    if (g.ph !== ph) { if (ph) { Snd.roar(); big(g.ph === 3 ? '年獸暴走了！' : '弱點出現了！', 1600); } ph = g.ph; }
    if (!!g.atk !== atk) { atk = !!g.atk; beast.classList.toggle('rage', atk); if (atk) Snd.roar(); }
    for (const t in g.s) { const e = ct[t]; if (!e) continue; const [am, aim, sh, stun, dmg] = g.s[t], p = prev[t] || {}; const wr = g.atk && g.atk.teams.includes(Number(t)); if (p.am !== am) { const box = $('.am', e); [...box.children].forEach((x, i) => x.classList.toggle('on', i < am)); box.classList.toggle('full', am >= 10); } e.classList.toggle('sh', !!sh); e.classList.toggle('warn', !!wr && !over); if (p.stun !== stun) { e.classList.toggle('stun', !!stun); e.querySelectorAll('.mb').forEach((im) => { im.src = spr(mem(t)[im.dataset.i].animal, stun ? 'ko' : 'idle'); }); } const cx = pos[t][0], ang = Math.max(-26, Math.min(26, (960 + aim * U - cx) / 34)); $('.cn', e).style.transform = `rotate(${ang * 0.5}deg)`; const ring = view.querySelector(`.ring[data-r="${t}"]`); ring.style.left = 960 + aim * U + 'px'; ring.style.top = (w ? 150 + WK[w][1] : 560) + 'px'; prev[t] = { am, stun, dmg }; }
    if (performance.now() - rkT > 600) { rkT = performance.now(); const o = ts.slice().sort((a, b) => g.s[b][4] - g.s[a][4]).slice(0, 3); $('#rk').innerHTML = `<h4>${t('傷害排行')}${LANG.cur === 'both' ? ' ' + EN['傷害排行'] : ''}</h4>` + o.map((t) => `<div><span><i style="background:${TEAMS[t][1]}"></i>${tb(t)}</span><span>${g.s[t][4]}</span></div>`).join(''); }
    for (const v of g.ev) {
      if (v[0] === 'f') shoot(v[1], v[2], v[3], v[4], g);
      else if (v[0] === 'b') { Snd.flame(); const mx = 1000 - 40 + g.bx * U, my = 555; for (const k of [...v[1], ...v[2]]) { const [x, y] = pos[k]; for (let i = 0; i < 7; i++) setTimeout(() => anim('fire', mx, my, [{ transform: 'scale(.4)', opacity: 1 }, { transform: `translate(${x - mx + (Math.random() - 0.5) * 90}px,${y + 70 - my}px) scale(1.7)`, opacity: 0.9, offset: 0.8 }, { transform: `translate(${x - mx}px,${y + 90 - my}px) scale(2.1)`, opacity: 0 }], 520), i * 60); } for (const k of v[2]) setTimeout(() => anim('dmg', pos[k][0], pos[k][1], [{ transform: 'translate(-50%,0) scale(.6)' }, { transform: 'translate(-50%,-80%) scale(1)', opacity: 1, offset: 0.7 }, { transform: 'translate(-50%,-110%)', opacity: 0 }], 1100, t('擋住了！')), 480); }
      else if (v[0] === 'w' || v[0] === 'l') { over = 1; $('#glow').hidden = true; view.querySelectorAll('.ring').forEach((r) => { r.hidden = true; }); if (v[0] === 'w') { beast.classList.remove('rage'); beast.classList.add('hurt', 'ko'); beast.style.transform = `translateX(${g.bx * U}px) translateY(60px) rotate(12deg) scale(.86)`; big('打倒年獸了！', 5000); if (S.prac) Snd.win(); else Snd.sting('s_win', Snd.win); confetti(220); } else { beast.classList.add('ko'); big('年獸跑掉了！', 5000); Snd.sting('s_lose', Snd.bad); beast.style.transform = 'translateX(1500px)'; } }
    }
    if (over && !g.ev.some((v) => v[0] === 'w' || v[0] === 'l')) { beast.style.transform = g.over === 1 ? `translateX(${g.bx * U}px) translateY(60px) rotate(12deg) scale(.86)` : 'translateX(1500px)'; }
  } };
}
function big(s, ms) { const e = document.createElement('div'); e.className = 'big kai t'; e.innerHTML = bi(s); fx.append(e); setTimeout(() => e.remove(), ms); }
function confetti(n, x0 = 0, w = 1920) { const C = ['#ffd23c', '#ff6a55', '#fff', '#7fe0c0', '#7fc4ff']; for (let i = 0; i < n; i++) { const e = document.createElement('i'); e.className = 'cf'; e.style.left = x0 + Math.random() * w + 'px'; e.style.background = C[i % 5]; fx.append(e); const a = e.animate([{ transform: 'translateY(0) rotate(0)' }, { transform: `translate(${(Math.random() - 0.5) * 300}px,1180px) rotate(${900 * Math.random()}deg)` }], { duration: 2200 + Math.random() * 2600, delay: Math.random() * 900, easing: 'cubic-bezier(.3,.2,.6,1)', fill: 'backwards' }); a.onfinish = () => e.remove(); } }
// ---------- 結果 ----------
function result() { // 每個遊戲玩完當場頒獎
  const r = S.result, rk = r.rows, one = rk.filter((x) => x.rank === 1), top = rk.slice(0, 3), P3 = [[740, 330], [250, 250], [1230, 190]], g = gn(S.game), sub = r.game === 'nian' ? bi(r.win ? '年獸被打倒了！' : '年獸跑掉了，下次再戰') : '';
  view.innerHTML = `<div class="kai t h1" style="font-size:84px">${one.length > 2 ? (t('{0} 並列冠軍！', g) + (LANG.cur === 'both' ? `<span class="en">${EN['{0} 並列冠軍！'].replace('{0}', EN[GAME[r.game].name].replace('!', ''))}</span>` : '')) : t('{0} 冠軍：{1}！', g, one.map((x) => tn(x.t)).join(' & '))}</div>${sub ? `<div class="sub" style="top:138px">${sub}</div>` : ''}${top.map((x, i) => `<div class="pod ${mem(x.t).length > 5 ? 'many' : ''}" style="left:${P3[i][0] - (rk.length > 3 ? 150 : 0)}px"><div class="z">${mem(x.t).map((p) => `<div><img src="${spr(p.animal, 'cheer')}" alt="">${nm(p, 26)}</div>`).join('')}</div>${tag(x.t)}<div class="bx kai" style="height:${P3[i][1]}px">${x.rank}<div class="s">${esc(lab(x.label))}</div></div></div>`).join('')}${rk.length > 3 ? `<div class="pill rest">${rk.slice(3).map((x) => `<div><span>${x.rank}　${tb(x.t)}</span><span>${esc(lab(x.label))}</span></div>`).join('')}</div>` : ''}${r.awards.length ? `<div class="aw">${r.awards.map(([k, b, u]) => `<div>${t(k)}${LANG.cur === 'both' ? ' ' + EN[k] : ''} <b>${esc(b.name)}</b> ${b.v} ${t(u)}</div>`).join('')}</div>` : ''}<div class="foot"><button class="btn s" id="rm">${t('重賽，這次不算')}</button><button class="btn s" data-h="rest">${t('休息一下')}</button><button class="btn s" data-h="mix">${t('重新分隊，繼續玩')}</button><button class="btn g" data-h="resume">${t('保留隊伍，繼續玩')}</button></div>`;
  fitN(); { const b = $('#rm'); let ok = false; b.onclick = () => { if (ok) return H('redo'); ok = true; b.textContent = t('再按一次確認'); setTimeout(() => { ok = false; b.textContent = t('重賽，這次不算'); }, 4000); }; }
  { const nx = ORDER.find((x) => !S.played.includes(x)); if (nx) Film.preload(nx); } Snd.sting('s_rank', Snd.win); confetti(260); let n = 0; const iv = setInterval(() => { if (S.ph !== 'result' || ++n > 8) clearInterval(iv); else confetti(60); }, 3500); return {};
}
function rest() { // 節目中間的休息畫面
  const url = `${location.origin}/p?r=${S.code}`, q = qrcode(0, 'M'); q.addData(url); q.make(); Film.preload(ORDER.find((x) => !S.played.includes(x)) || 'few');
  view.innerHTML = `<div class="kai t h1">${bi('休息一下，等等再玩')}</div><div class="sub">${bi('不用重新掃碼，等一下打開手機就能接著玩')}</div><div class="brk"><div class="tl" style="--h:${Math.min(96, Math.floor((588 - (live().length - 1) * 8) / live().length))}px">${live().map((x) => `<div>${tag(x)}<b class="nl2"></b></div>`).join('')}</div><div class="late"><div class="q">${q.createSvgTag({ scalable: true, margin: 0 })}</div><b>${bi('晚到的人，掃這裡加入')}</b><i>${S.code}</i></div></div><div class="foot"><button class="btn s" data-h="lobby">${t('回到等待室')}</button><button class="btn s" data-h="mix">${t('重新分隊，繼續玩')}</button><button class="btn g" data-h="resume">${t('保留隊伍，繼續玩')}</button></div>`;
  const sync = () => { view.querySelectorAll('.tl>div').forEach((e, i) => { const z = mem(live()[i]).filter((p) => !p.bot).map((p) => `<span>${esc(p.name)}</span>`).join(''), b = e.lastChild; if (b.dataset.z !== z) { b.dataset.z = z; b.innerHTML = z; for (let f = 32; f >= 13; f--) { b.style.fontSize = f + 'px'; if (b.scrollHeight <= b.clientHeight + 1 && b.scrollWidth <= b.clientWidth) break; } } }); }; sync(); return { sync };
}
// ---------- 操作 ----------
document.addEventListener('click', (e) => { Snd.start(); tune(); keepAwake(); if (e.target.closest('[data-qn]')) return H('qn', { v: { 6: 8, 8: 10, 10: 6 }[S.qn] }); const b = e.target.closest('[data-h]'); if (!b) return; const a = b.dataset.h; if (a === 'mix' && !confirm(t('重新分隊會打散現在的隊伍，確定嗎？'))) return; if (a === 'lobby' && !confirm(t('重新分隊會打散現在的隊伍，確定嗎？'))) return; H(a); });
$('#bRem').onclick = askPair;
$('#hold').onclick = () => H('pause', { on: true });
const MUS = ['音樂：關', '音樂：小', '音樂：中', '音樂：大'], musUI = () => { if (!S) return; $('#bMus').textContent = t(MUS[S.mus]); Snd.level(S.mus); };
$('#bMus').onclick = () => S && H('mus', { v: [2, 0, 3, 1][S.mus] });
$('#bSnd').onclick = () => { $('#bSnd').textContent = t(Snd.toggle() ? '聲音：開' : '聲音：關'); };
const LN = { both: '中英並列', zh: '中文', en: 'English' }, NX = { both: 'zh', zh: 'en', en: 'both' };
function chrome() { stage.dataset.lang = LANG.cur; staticText(); $('#bLang').textContent = LN[LANG.cur]; $('#bSnd').textContent = t(Snd.on ? '聲音：開' : '聲音：關'); if (S) { musUI(); hostUI(null); remoteUI(null); } document.documentElement.lang = LANG.cur === 'en' ? 'en' : 'zh-Hant'; }
$('#bLang').onclick = () => { LANG.cur = NX[LANG.cur]; try { localStorage.setItem(LK, LANG.cur); } catch (e) { /* 私密瀏覽 */ } chrome(); if (S) { key = ''; render(S); } }; chrome();
$('#bFull').onclick = () => { const d = document, el = d.documentElement; if (d.fullscreenElement || d.webkitFullscreenElement) (d.exitFullscreen || d.webkitExitFullscreen).call(d); else { const f = el.requestFullscreen || el.webkitRequestFullscreen; if (f) f.call(el); } };
var hideT; function showBar() { const b = $('#bar'); b.classList.remove('off'); clearTimeout(hideT); hideT = setTimeout(() => { if (S && LIVE.includes(S.ph) && S.ph !== 'intro') b.classList.add('off'); }, 3000); } ['pointermove', 'pointerdown', 'keydown'].forEach((x) => addEventListener(x, showBar)); showBar();
addEventListener('keydown', (e) => { if (e.target.closest('textarea,input')) return; if (/^(p|Escape)$/i.test(e.key) && S && LIVE.includes(S.ph)) H('pause', { on: !S.pause || S.rs > 0 }); if (e.key === ' ' && e.target === document.body) { const g = view.querySelector('.foot .btn.g'); if (g) g.click(); e.preventDefault(); } });
// 先載好圖片，避免開始時閃一下
addEventListener('load', () => { const L = []; for (const [a] of ANIMALS) for (const p of ['idle', 'ride', 'ko', 'cheer']) L.push(spr(a, p)); for (let i = 0; i < 10; i++) L.push(pic('dragon_' + i), pic('cannon_' + i)); L.push(pic('nian'), pic('nian_hurt'), pic('bear_back'), pic('bear_front')); const go = () => { const u = L.shift(); if (!u) return; const i = new Image(); i.onload = i.onerror = go; i.src = u; }; go(); go(); go(); });
