/* 控制面板：大螢幕自己的面板和手機遙控器用同一份。v 是大螢幕送來的狀態。 */
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const LANG = [['zh', '國語'], ['tw', '台語'], ['en', 'English']];
const LEVELS = [['kg', '幼稚園'], ['e3', '小三'], ['j1', '國一'], ['nu', '營養系'], ['md', '醫學系'], ['el', '長輩']];
const DIFF = LEVELS.map(([k, s]) => [k, k === 'el' ? '生活題' : s]);
const LAMP = { thing: ['哪一類', '做什麼用', '長什麼樣', '什麼做的', '有哪些部分', '哪裡看得到'], idea: ['是什麼', '為什麼', '舉個例子', '像什麼', '和什麼不同', '哪裡用得到'] };
const btn = (a, s, v = '', c = '', x = '') => `<button type="button" class="b ${c}" data-a="${a}" data-v="${esc(v)}" ${/\bon\b/.test(c) ? 'aria-pressed="true"' : ''} ${x}>${s}</button>`;
const seg = (a, list, cur) => `<div class="g3">${list.map(([v, s]) => btn(a, s, v, v === cur ? 'on' : '')).join('')}</div>`;

function controls(v) {
  const lang = seg('lang', LANG, v.lang), home = btn('home', '回主畫面', '', 'line'), vol = `<h2>音樂</h2>${seg('vol', [['0', '關閉'], ['1', '小聲'], ['2', '大聲']], String(v.vol))}`;
  if (v.v === 'home') return `<h2>選一個遊戲</h2>${btn('game', '你說我猜', 'talk', 'go')}${btn('game', '聽我說釣魚', 'fish', 'go')}${btn('game', '故事接龍', 'story', 'go')}${btn('game', '森林夜市（每人一支手機）', 'market', 'go')}<h2>題目難度</h2>${seg('lv', DIFF, v.lv)}<h2>題目語言</h2>${lang}${vol}${btn('setup', '名字和其他設定', '', 'line')}`;
  if (v.v === 'setup') return `<h2>森林夜市的名字</h2><p>只有夜市用得到，其他遊戲不用設定。</p>${v.players.map((p, i) => `<div class="pl"><input id="n${i}" data-n="${i}" maxlength="8" value="${esc(p.n)}" aria-label="第 ${i + 1} 位的名字"><select id="l${i}" data-l="${i}" aria-label="第 ${i + 1} 位的級別">${LEVELS.map(([k, s]) => `<option value="${k}" ${k === p.lv ? 'selected' : ''}>${s}</option>`).join('')}</select>${btn('del', '刪', i, '', `aria-label="刪除 ${esc(p.n)}" ${v.players.length < 3 ? 'disabled' : ''}`)}</div>`).join('')}
    ${btn('add', '加一位', '', 'line', v.players.length > 9 ? 'disabled' : '')}<h2>課業題占多少</h2>${seg('mix', [[0, '不要'], [50, '一半'], [100, '全部']].map((x) => [String(x[0]), x[1]]), String(v.mix))}<h2>倒數計時</h2>${seg('timed', [['0', '不倒數'], ['60', '60 秒'], ['90', '90 秒']], String(v.timed))}${btn('home', '完成', '', 'go')}`;
  if (v.v === 'cover') return v.game === 'fish' ? `<h2>誰想釣魚都可以</h2><p>請他坐好、閉上眼睛，其他人負責指揮。</p>${btn('start', '開始', '', 'go')}${lang}${vol}${home}` : `<h2>題目難度</h2><p>看是誰來猜，選適合他的。</p>${seg('lv', DIFF, v.lv)}${btn('start', '開始', '', 'go')}${lang}${vol}${home}`;
  if (v.v === 'ask' || v.v === 'opts') {
    const q = v.q, names = LAMP[q.idea ? 'idea' : 'thing'];
    return `<div class="word"><b class="kai">${esc(q.main)}</b><small>${esc([q.sub, q.ban && '不能說：' + q.ban].filter(Boolean).join('　'))}</small></div>
    ${v.v === 'ask' ? `<p>說到哪一項，就點亮那盞燈。</p><div class="g2">${names.map((s, i) => btn('lamp', s, i, v.lamps[i] ? 'on' : '')).join('')}</div>` : `<p>大螢幕已出現 4 個選項，請猜的人轉過來選。</p>`}
    ${btn('right', '猜對了', '', 'go')}<div class="g2">${v.v === 'ask' ? btn('opts', '給 4 個選項') : btn('back', '收起選項')}${btn('skip', '換一題')}${v.v === 'ask' ? (q.x ? btn('tip', v.tip ? '收起小抄' : '電視上給小抄', '', v.tip ? 'on' : '') : '') : ''}${btn('pause', v.pause ? '繼續' : '暫停')}${home}</div>${lang}
    <p>太難或太簡單，直接換難度</p>${seg('lv', DIFF, v.lv)}`;
  }
  if (v.v === 'right') return `<div class="word"><b class="kai">${esc(v.q.main)}</b><small>${esc(v.q.x)}</small></div>${btn('next', '下一題', '', 'go')}${btn('nextp', '換人猜')}${btn('finish', '今天玩到這裡', '', 'line')}${home}`;
  if (v.v === 'fish') return `<h2>釣${esc(v.want)}</h2><p>${v.rod ? '手機釣竿已連上。' : '還沒有手機釣竿，可以在湖面上用手指或滑鼠拖浮標。'}</p>${btn('pull', '拉竿！', '', 'go')}<div class="g2">${btn('skipfish', '換一條')}${btn('pause', v.pause ? '繼續' : '暫停')}${btn('nextp', '換人釣')}${home}</div>${lang}`;
  if (v.v === 'mlobby') return `<h2>森林夜市</h2><p>${v.cooks ? `已經有 ${v.cooks} 支手機加入。` : '請大家掃大螢幕上的 QR Code，選自己的名字。'}</p>${seg('night', [['0', '第 1 晚'], ['1', '第 2 晚'], ['2', '第 3 晚']], String(v.night))}${btn('mstart', '開攤', '', 'go', v.cooks ? '' : 'disabled')}${vol}${home}`;
  if (v.v === 'mplay') return `<h2>第 ${v.night + 1} 晚營業中</h2>${btn('mpause', v.mpause ? '繼續' : '暫停', '', 'go')}${btn('mstop', '提早收攤', '', 'line')}${vol}`;
  if (v.v === 'mres') return `<h2>收攤了</h2>${btn('mnext', v.night > 1 ? '回主畫面' : '準備下一晚', '', 'go')}${btn('magain', '這一晚再來一次', '', 'line')}${home}`;
  if (v.v === 'story') return `<h2>${v.done ? '故事說完了' : '換下一個人接一句'}</h2><p>${v.done ? '請一個人看著全部的圖，把故事從頭再說一次。' : '要用到新翻開的那張圖。'}</p>${v.done ? btn('game', '再玩一次', 'story', 'go') : btn('card', '說完了，下一張', '', 'go')}${lang}${home}`;
  if (v.v === 'end') return `<h2>今天的森林</h2><p>答對 ${v.ok} 題，點亮 ${v.lit} 盞燈，釣到 ${v.got} 條魚。</p>${btn('again', '再玩一場', '', 'go')}${home}`;
  return home;
}
/* 只在內容變了才重畫；正在打字時不蓋掉 */
function paint(el, v) {
  const h = controls(v);
  if (el._h === h) return;
  const f = document.activeElement;
  if (v.v === 'setup' && el.contains(f) && f.dataset.n !== undefined && el._n === v.players.length) { el._late = v; return; }
  const top = el._v === v.v ? el.scrollTop : 0; el.innerHTML = h; el._h = h; el._v = v.v; el._n = v.players?.length; el.scrollTop = top;
}
function wire(el, act) {
  el.addEventListener('click', (e) => { const b = e.target.closest('[data-a]'); if (b && !b.disabled) act(b.dataset.a, b.dataset.v); });
  el.addEventListener('change', (e) => { const d = e.target.dataset; if (d.n !== undefined) act('name', [+d.n, e.target.value]); if (d.l !== undefined) act('plv', [+d.l, e.target.value]); });
  el.addEventListener('focusout', () => setTimeout(() => { if (el._late) { const v = el._late; el._late = null; paint(el, v); } }, 60));
}
