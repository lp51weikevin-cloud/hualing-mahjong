'use strict';
/* 主持人手機遙控：只送指令，畫面都在大螢幕。指令附上目前階段，畫面已經換了就不會誤觸。 */
setLang(guess() === 'en' ? 'en' : 'zh'); staticText();
const app = $('#app'), U = new URLSearchParams(location.search), rec = store.get('party-remote') || {};
const code = (U.get('r') || rec.code || '').toUpperCase().slice(0, 4); let key = U.get('k'), token = rec.code === code ? rec.token : null, S = null, last = '', sure = null, sureT;
if (U.get('k')) history.replaceState(0, '', `/host?r=${code}`);
$('#code').textContent = code;
const warn = (z) => { $('#warn').hidden = !z; $('#warn').textContent = z ? t(z) : ''; };
const net = new Net(() => net.send({ t: 'remote', code, key, token }), (m) => {
  if (m.t === 'remoted') { token = m.token; key = null; store.set('party-remote', { code, token }); keepAwake(); return; }
  if (m.t === 'noremote') { net.stop(); store.set('party-remote', null); S = null; $('#time').hidden = true; warn(null); app.innerHTML = `<div class="st" style="margin:auto"><h1 class="kai">${t('遙控連結失效了')}</h1><p>${t('請在大螢幕按「手機遙控」，再掃一次新的 QR Code。')}</p></div>`; return; }
  if (m.t === 'rs') { S = m; S.at = performance.now(); draw(); }
}, (ok) => { app.style.opacity = ok ? 1 : 0.4; app.style.pointerEvents = ok ? '' : 'none'; if (!ok) warn('連線中斷，重新連線中…'); else if (S) draw(); });
const H = (a, o) => { try { if (navigator.vibrate) navigator.vibrate(25); } catch (e) { /* iPhone 不支援 */ } net.send({ t: 'h', a, ph: S.ph, ...o }); };
const gn = (g) => t(GAME[g].name).replace(/[！!]/, '');
/* 按鈕：[指令, 文字, 樣式, 參數, 是否要按兩次] */
const B = (a, z, c = '', o = {}, twice = false) => { const id = a + JSON.stringify(o); return `<button class="${c}${sure === id ? ' sure' : ''}" data-a="${a}" data-o="${esc(JSON.stringify(o))}" ${twice ? 'data-w="1"' : ''}>${sure === id ? t('再按一次確認') : z}</button>`; };
// 時間列：伺服器給秒數，手機自己往下數；停著等主持人時，預計結束時間會往後延
const mins = (s) => Math.max(1, Math.round(s / 60));
function times() {
  if (!S) return; const go = (performance.now() - S.at) / 1000, run = !S.pause && ['intro', 'official', 'count', 'play'].includes(S.ph) ? go : 0;
  const e = $('#time'); e.hidden = S.gl === null; if (e.hidden) return; const x = Math.max(0, S.gl - run), d = new Date(Date.now() + x * 1000), c = (a, b) => `<div><span>${a}</span><b>${b}</b></div>`;
  const h = c(t('這關還要約'), x < 60 ? t('不到 1 分鐘') : t('{0} 分鐘', mins(x))) + c(t('這關結束約'), `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`); if (e.innerHTML !== h) e.innerHTML = h;
}
setInterval(times, 1000);
const st = (z, sub = '', tm = '') => `<div class="st"><h1 class="kai">${z}</h1>${sub ? `<p>${sub}</p>` : ''}${tm ? '<div class="tm kai" id="tm"></div>' : ''}</div>`;
const clock = (n) => (n >= 60 ? `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}` : String(n));
const ab = (g) => `<small>${t('約 {0} 分鐘', S.est[g])}</small>`;
const games = () => { const nx = ORDER.find((g) => !S.played.includes(g)); return ORDER.map((g) => B('game', S.played.includes(g) ? t('再玩 {0}', gn(g)) + ab(g) : gn(g) + ab(g), g === nx ? 'g' : 's', { g })).join(''); };
const danger = () => `<div class="rw">${B('redo', t('重新開始這關'), 'o', {}, true)}${B('stop', t('停止'), 'r', {}, true)}</div>`;
const qnR = () => `<p class="ql">${t('少數派題數（約 {0} 分鐘）', S.est.few)}</p><div class="rw qr">${[6, 8, 10].map((v) => B('qn', t('{0} 題', v), S.qn === v ? 'y' : 's', { v })).join('')}</div>`;
const VIEW = {
  lobby: () => st(t('等大家加入'), t('{0} 人加入', S.n)) + `<div class="rw">${B('cfg', t('自動平均'), S.mode === 'auto' ? 'y' : 's', { mode: 'auto' })}${B('cfg', t('自己選隊'), S.mode === 'pick' ? 'y' : 's', { mode: 'pick' })}</div><div class="rw">${B('cfg', '－', 's', { count: Math.max(0, S.count === 3 ? 0 : Math.max(3, (S.count || S.auto) - 1)) })}<div class="num">${S.count ? t('{0} 隊', S.count) : t('自動 {0}', S.auto)}</div>${B('cfg', '＋', 's', { count: Math.min(10, (S.count || S.auto) + 1) })}</div>` + (S.mode === 'pick' ? `<div class="rw">${B('cfg', '－', 's', { cap: Math.max(3, S.cap - 1) })}<div class="num">${t('每隊最多 {0} 人', S.cap)}</div>${B('cfg', '＋', 's', { cap: Math.min(20, S.cap + 1) })}</div>` : '') + qnR() + B('split', S.n ? t('{0} 人到齊，分隊！', S.n) : t('先用電腦玩家試玩'), 'g big'),
  teams: () => st(t('選一關'), t('{0} 隊', S.teams)) + games() + (S.played.includes('few') ? '' : qnR()) + (S.played.length ? B('rest', t('休息一下'), 'y') : '') + B('mix', t('重新分隊'), 's', {}, true),
  intro: () => st(gn(S.game), `${t('正在說明玩法')} ${S.step + 1} / ${S.steps}`) + `<div class="rw">${B('step', t('上一步'), 's', { d: -1 })}${S.step + 1 < S.steps ? B('step', t('下一步'), '', { d: 1 }) : B('try', t('下一步'))}</div>` + B('try', t('直接試玩'), 'g') + B('go', t('跳過說明，正式開始'), 's', {}, true) + B('pause', t('暫停'), 'y big', { on: true }) + B('stop', t('停止，回到選關'), 'r', {}, true),
  ready: () => st(t('試玩結束'), gn(S.game)) + B('go', t('正式開始！'), 'g big') + `<div class="rw">${B('try', t('再試玩一次'), 's')}${B('tut', t('再看一次說明'), 's')}</div>` + B('stop', t('停止，回到選關'), 'r', {}, true),
  official: () => VIEW.count(), count: () => st(gn(S.game), t('倒數中')) + B('pause', t('暫停'), 'y big', { on: true }) + danger(),
  play: () => st(gn(S.game), t(S.prac ? '試玩中' : '正式比賽中'), S.left === null ? '' : clock(S.left)) + B('pause', t('暫停'), 'y big', { on: true }) + danger() + B('skip', t(S.prac ? '結束試玩' : '直接結算'), 's', {}, !S.prac),
  result: () => st(t('頒獎中'), gn(S.game)) + B('resume', t('保留隊伍，繼續玩'), 'g big') + B('mix', t('重新分隊，繼續玩'), '', {}, true) + B('rest', t('休息一下'), 'y') + B('redo', t('重賽，這次不算'), 's', {}, true),
  break: () => st(t('休息中'), t('隊伍都留著，不用重新掃碼')) + B('resume', t('保留隊伍，繼續玩'), 'g big') + B('mix', t('重新分隊，繼續玩'), '', {}, true) + B('lobby', t('回到等待室'), 's', {}, true),
};
const MUS = ['音樂：關', '音樂：小', '音樂：中', '音樂：大'], vol = () => B('mus', t(MUS[S.mus]), 's', { v: [2, 0, 3, 1][S.mus] });
function draw() {
  warn(S.scr ? null : '大螢幕沒有連線，請檢查投影的電腦'); let h;
  if (S.pause) h = S.rs ? st(t('準備繼續'), gn(S.game), String(S.rs)) + B('pause', t('暫停'), 'y big', { on: true }) : st(t('暫停中'), gn(S.game)) + B('pause', t('繼續'), 'g big', { on: false }) + danger() + (S.ph === 'play' ? B('skip', t(S.prac ? '結束試玩' : '直接結算'), 's', {}, !S.prac) : '');
  else h = VIEW[S.ph]();
  h += vol();
  // 時間單獨更新，按鈕不重建，手指按著時才不會漏掉
  if (h !== last) { last = h; const y = app.scrollTop; app.innerHTML = h; app.scrollTop = y; }
  const tm = $('#tm'); if (tm) tm.textContent = S.rs ? S.rs : clock(S.left || 0);
  document.querySelectorAll('[data-l]').forEach((b) => b.classList.toggle('on', b.dataset.l === LANG.cur)); times();
}
document.addEventListener('click', (e) => {
  const l = e.target.closest('[data-l]'); if (l) { setLang(l.dataset.l); staticText(); if (S) draw(); return; }
  const b = e.target.closest('[data-a]'); if (!b || !S) return; keepAwake(); const o = JSON.parse(b.dataset.o), id = b.dataset.a + b.dataset.o;
  if (b.dataset.w && sure !== id) { sure = id; clearTimeout(sureT); sureT = setTimeout(() => { sure = null; if (S) draw(); }, 4000); draw(); return; }
  sure = null; clearTimeout(sureT); H(b.dataset.a, o); draw();
});
document.addEventListener('contextmenu', (e) => e.preventDefault());
document.querySelectorAll('[data-l]').forEach((b) => b.classList.toggle('on', b.dataset.l === LANG.cur));
if (code.length !== 4) location.replace('/'); else app.innerHTML = `<div class="st" style="margin:auto"><h1 class="kai">${t('連線中…')}</h1></div>`;
