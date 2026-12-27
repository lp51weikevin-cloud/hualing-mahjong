const $ = (s) => document.querySelector(s), st = $('#st'), pn = $('#pn');
const PER = 3, KEY = 'forest-talk';
const S = { v: 'home', game: 'talk', lang: 'zh', mix: 50, timed: 0, vol: 1, left: 0, pause: false, pi: 0, n: 0, q: null, lamps: [0, 0, 0, 0, 0, 0], opts: [], used: [], lit: 0, ok: 0, got: 0, prog: 0, want: 'gold', sp: 0, tip: false, deck: [], si: 0,
  players: [['幼稚園', 'kg'], ['小三', 'e3'], ['國一', 'j1'], ['營養系', 'nu'], ['醫學系', 'md'], ['長輩', 'el']].map(([n, lv]) => ({ n, lv })) };
try { const o = JSON.parse(localStorage.getItem(KEY)); if (o) for (const k of ['lang', 'mix', 'timed', 'vol', 'players']) if (o[k] !== undefined) S[k] = o[k]; } catch {}
const keep = () => { try { localStorage.setItem(KEY, JSON.stringify({ lang: S.lang, mix: S.mix, timed: S.timed, vol: S.vol, players: S.players })); } catch {} };
const pick = (a) => a[Math.floor(Math.random() * a.length)], mix = (a) => { a = [...a]; for (let i = a.length; i > 1;) { const j = Math.floor(Math.random() * i--); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const P = () => S.players[S.pi % S.players.length]; // 你說我猜：P() 是猜的人，題目難度跟著他
const speaker = () => { const a = S.players.filter((x) => x !== P()); return a[S.sp % a.length]; }; // 沙發上輪流說的人

/* ---------- 聲音：全部即時合成 ---------- */
let ac;
const wake = () => { try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); ac.resume(); music(); } catch {} };
function tone(f, t = 0, d = .5, g = .16, ty = 'triangle') { if (!ac) return; const o = ac.createOscillator(), a = ac.createGain(), s = ac.currentTime + t; o.type = ty; o.frequency.value = f; a.gain.setValueAtTime(0, s); a.gain.linearRampToValueAtTime(g, s + .015); a.gain.exponentialRampToValueAtTime(.0001, s + d); o.connect(a).connect(ac.destination); o.start(s); o.stop(s + d); }
function splash() { if (!ac) return; const n = ac.sampleRate * .5, b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 3; const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); f.type = 'bandpass'; f.frequency.value = 1100; g.gain.value = .5; s.buffer = b; s.connect(f).connect(g).connect(ac.destination); s.start(); }
/* 配樂：兩軌各自首尾重疊循環。有人說話時只留很小的森林聲。 */
const TR = { song: { len: 71.1111, f: 'snd/song.mp3' }, forest: { len: 48, f: 'snd/forest.mp3' } };
function music() {
  if (music.on) return; music.on = true;
  for (const k in TR) { const t = TR[k]; t.g = ac.createGain(); t.g.gain.value = 0; t.g.connect(ac.destination);
    fetch(t.f).then((x) => { if (!x.ok) throw 0; return x.arrayBuffer(); }).then((b) => new Promise((ok, no) => ac.decodeAudioData(b, ok, no))).then((buf) => { let at = ac.currentTime + .1; const go = () => { while (at < ac.currentTime + 8) { const s = ac.createBufferSource(); s.buffer = buf; s.connect(t.g); s.start(Math.max(at, ac.currentTime)); at = Math.max(at, ac.currentTime) + t.len; } }; go(); setInterval(go, 2000); level(); }).catch(() => {}); }
}
function level() {
  if (!music.on) return; const talk = ['ask', 'opts', 'fish', 'story'].includes(S.v), v = [0, .5, 1][S.vol];
  const to = { song: S.v === 'mplay' ? .3 * v : talk || S.pause ? 0 : .5 * v, forest: (talk ? .16 : .34) * v };
  for (const k in to) TR[k].g.gain.setTargetAtTime(to[k], ac.currentTime, .5);
}
const SC = [392, 440, 523, 587, 659, 784], yay = () => [523, 659, 784, 1047].forEach((f, i) => tone(f, i * .11, .6));

/* ---------- 題目 ---------- */
function say(q) { // 依語言決定大螢幕顯示的字
  if (q.en) return { main: q.e.toLowerCase(), sub: S.lang === 'en' ? '' : q.z };
  if (S.lang === 'en') return { main: q.e, sub: '' };
  if (S.lang === 'tw') return q.t ? { main: q.t, sub: q.r } : { main: q.z, sub: '用台語說說看' };
  return { main: q.z, sub: '' };
}
const ban = (q) => (S.lang === 'en' || q.en ? (S.lang === 'en' ? q.ne : q.n) : q.n);
function draw(lv) {
  const own = Q.all.filter((q) => q.lv === (lv === 'el' ? 'life' : lv)), life = Q.all.filter((q) => q.lv === 'life');
  let pool = lv === 'kg' || lv === 'el' ? own : Math.random() * 100 < S.mix ? own : life;
  let left = pool.filter((q) => !S.used.includes(q.id));
  if (!left.length) { S.used = S.used.filter((i) => !pool.some((q) => q.id === i)); left = pool.filter((q) => q !== S.q); }
  if (pool === own && lv !== 'kg' && lv !== 'el') { // 科目平均：先挑這場出最少的科目
    const c = {}; own.forEach((q) => { c[q.s] = (c[q.s] || 0) + (S.used.includes(q.id) ? 1 : 0); });
    const m = Math.min(...left.map((q) => c[q.s])); left = left.filter((q) => c[q.s] === m);
  }
  S.q = pick(left); S.used.push(S.q.id); S.lamps = [0, 0, 0, 0, 0, 0]; S.left = S.timed; S.pause = false; S.tip = ['nu', 'md'].includes(S.q.lv);
}
function options() {
  const q = S.q, same = Q.all.filter((x) => x.lv === q.lv && x.id !== q.id), near = mix(same.filter((x) => x.s === q.s)), far = mix(same.filter((x) => x.s !== q.s));
  S.opts = mix([q, ...[...near, ...far].slice(0, 3)]).map((x) => x.id);
}

/* ---------- 釣魚 ---------- */
const FISH = { gold: ['金色的魚', '金色的魚', 'the golden fish'], blue: ['藍色的魚', '藍色的魚', 'the blue fish'], green: ['綠色的魚', '青色的魚', 'the green fish'], pink: ['粉紅色的魚', '粉紅仔色的魚', 'the pink fish'] };
const want = () => FISH[S.want][LANG.findIndex((l) => l[0] === S.lang)];
const F = { fish: [], b: { x: 640, y: 620 }, to: { x: 640, y: 620 }, bite: 0, near: 0, msg: '', msgT: 0, last: 0, cool: 0, rod: false };
const LAKE = { x0: 130, x1: 1790, y0: 455, y1: 800 };
function newFish() {
  S.want = pick(Object.keys(FISH).filter((k) => k !== S.want)); F.bite = F.near = 0;
  const done = []; F.fish = Object.keys(FISH).map((k, i) => { let x, y, n = 0; do { x = 260 + Math.random() * 1400; y = LAKE.y0 + 30 + Math.random() * 290; } while (++n < 40 && ((k === S.want && Math.hypot(x - F.b.x, y - F.b.y) < 420) || done.some((f) => Math.hypot(f.cx - x, (f.cy - y) * 2) < 300) || (y > 700 && Math.abs(x - 960) < 260))); const f = { k, x, y, cx: x, cy: y, ph: i * 1.7, dir: 1 }; done.push(f); return f; });
}
const note = (s) => { F.msg = s; F.msgT = performance.now() + 2200; };
function pull() {
  if (S.v !== 'fish' || S.pause || performance.now() < F.cool) return; F.cool = performance.now() + 900; splash();
  if (F.bite > 0) { S.got++; S.n++; S.prog++; yay(); rod({ t: 'got' }); note('釣到了！'); newFish(); if (S.n >= PER) setTimeout(() => { if (S.v === 'fish') act('nextp'); }, 2200); push(); } else { const o = F.fish.find((f) => f.k !== S.want && Math.hypot(f.x - F.b.x, f.y - F.b.y) < 95); rod({ t: 'miss' }); note(o ? '不是這條，放回去！' : '還沒咬餌，再等一下'); }
}
function tick(now) {
  requestAnimationFrame(tick); const dt = Math.min(.05, (now - F.last) / 1000 || 0), md = Math.min(.25, (now - F.last) / 1000 || 0); F.last = now; MK.tick(md);
  if (S.v !== 'fish' || S.pause) return;
  const k = 1 - Math.exp(-dt * 5); F.b.x += (F.to.x - F.b.x) * k; F.b.y += (F.to.y - F.b.y) * k;
  for (const f of F.fish) {
    if (F.bite > 0 && f.k === S.want) { f.x += (F.b.x - f.x) * k; f.y += (F.b.y + 26 - f.y) * k; } else { f.ph += dt * .35; const nx = f.cx + Math.sin(f.ph) * 130; if (Math.abs(nx - f.x) > .02) f.dir = nx > f.x ? 1 : -1; f.x = nx; f.y = f.cy + Math.sin(f.ph * 1.7) * 16; }
    const e = $('#f-' + f.k), s = .55 + (f.y - 420) / 700; if (e) e.style.transform = `translate(${f.x - 200}px,${f.y - 110}px) scale(${s * f.dir},${s})`;
  }
  const w = F.fish.find((f) => f.k === S.want);
  if (F.bite > 0) { F.bite -= dt; if (F.bite <= 0) { rod({ t: 'miss' }); note('跑掉了，再試一次'); w.cx = w.cx > 960 ? 420 : 1480; w.x = w.cx; F.near = 0; } } else if (w && Math.hypot(w.x - F.b.x, w.y - F.b.y) < 105) { F.near += dt; if (F.near > .7) { F.bite = 3; splash(); tone(880, 0, .2); tone(880, .22, .3); rod({ t: 'bite' }); } } else F.near = 0;
  const by = F.b.y + (F.bite > 0 ? 12 + Math.sin(now / 45) * 9 : Math.sin(now / 420) * 5), tx = 800 + (F.b.x - 960) * .32, ty = 520;
  const L = $('#line'); if (!L) return;
  L.innerHTML = `<path d="M827 865 C 822 ${740} ${tx + 30} ${610} ${tx} ${ty}" stroke="#7a4f2c" stroke-width="9" fill="none" stroke-linecap="round"/><path d="M${tx} ${ty} Q ${(tx + F.b.x) / 2} ${Math.max(ty, by) - 10} ${F.b.x} ${by - 14}" stroke="#fff" stroke-width="2.4" fill="none"/>${[18, 40, 66].map((r) => `<ellipse cx="${F.b.x}" cy="${F.b.y + 6}" rx="${r + (F.bite > 0 ? Math.sin(now / 90) * 8 : 0)}" ry="${r * .3}" fill="none" stroke="#fff" stroke-width="2.5" opacity=".8"/>`).join('')}<ellipse cx="${F.b.x}" cy="${by}" rx="15" ry="17" fill="#e8542f"/><ellipse cx="${F.b.x}" cy="${by - 10}" rx="14" ry="8" fill="#fff"/>`;
  const m = $('#msg'), s = F.bite > 0 ? '咬餌了，快喊「拉！」' : now < F.msgT ? F.msg : ''; if (m && m.textContent !== s) { m.textContent = s; m.hidden = !s; }
}

/* ---------- 畫面 ---------- */
const img = (n, c, x) => `<img class="${c}" src="img/${n}.webp" alt="" draggable="false" ${x || ''}>`;
const size = (s, max) => `font-size:${Math.min(max, Math.floor(max * 5.4 / Math.max(5.4, [...s].reduce((a, c) => a + (c.charCodeAt(0) > 255 ? 1 : .62), 0))))}px`;
const lamps = (pop) => { const n = LAMP[S.q.idea ? 'idea' : 'thing']; return `<svg class="bg" viewBox="0 0 1920 1080" aria-hidden="true"><path d="M150 800L160 215M1770 800L1760 215" stroke="#6b4a33" stroke-width="7"/><path d="M160 222C600 300 1320 300 1760 222" stroke="#6b4a33" stroke-width="4" fill="none"/></svg>` + n.map((s, i) => img(S.lamps[i] ? 'lamp' + i : 'lampoff', 'lamp' + (pop === i ? ' pop' : ''), `style="left:${185 + i * 250}px"`) + `<div class="lt" style="left:${210 + i * 250}px"><span class="${S.lamps[i] ? 'on' : ''}">${s}</span></div>`).join(''); };
let pop = -1;
function render() {
  if (S.v === 'mplay') { if (!$('#mk')) { st.className = ''; MK.mount(); } MK.draw(); const z = $('#pz'); if (MK.paused && !z) st.insertAdjacentHTML('beforeend', '<div id="pz">暫停一下</div>'); if (!MK.paused && z) z.remove(); return; }
  const dark = Math.max(0, .5 - S.prog * .035), night = `<div class="night" style="opacity:${dark}"></div>`, q = S.q, w = q && say(q), p = P(), ln = LANG.find((l) => l[0] === S.lang)[1];
  let h = '';
  if (S.v === 'home' || S.v === 'setup') h = img('forest', 'bg') + night + `<h1 class="t1" style="font-size:112px;color:#fff;text-shadow:0 4px 18px #10243f99">森林說說看</h1><div class="t2" style="top:176px;color:#fff;text-shadow:0 3px 12px #10243f">說得愈清楚，森林愈亮</div>
    ${img('talk', 'sp sway', 'style="left:70px;top:590px;width:260px;height:247px"')}${img('back', 'sp sway', 'style="left:250px;top:600px;width:260px;height:247px;animation-delay:-1.2s"')}
    ${img('lamp1', '', 'style="width:220px;height:235px;left:640px;top:425px"')}${img('hint', 'sp jump', 'style="left:600px;top:585px;width:300px;height:285px"')}
    ${img('angler', 'sp sway', 'style="left:1010px;top:590px;width:280px;height:266px"')}${img('fish-gold', '', 'style="left:1205px;top:560px;width:210px"')}
    ${img('runner', 'sp jump', 'style="left:1500px;top:590px;width:290px;height:275px;animation-delay:-.4s"')}${img('k-serve', '', 'style="left:1530px;top:490px;width:230px"')}
    ${[['story', '故事接龍', '看圖說故事'], ['talk', '你說我猜', '用說的給他猜'], ['fish', '聽我說釣魚', '閉眼聽家人指揮'], ['market', '森林夜市', '每人一支手機']].map(([g, t, d], i) => `<button type="button" class="pick" style="left:${80 + i * 450}px;width:410px" data-a="game" data-v="${g}">${t}<small>${d}</small></button>`).join('')}`;
  if (S.v === 'cover') {
    const fish = S.game === 'fish';
    if (fish) h = img('lake', 'bg') + `<div class="big"><b style="${size('輪到' + p.n, 120)}">輪到${esc(p.n)}</b><p>坐好、閉上眼睛，手機就是釣竿<br>其他人看電視，用說的指揮他</p></div>` + img('angler', 'sp sway', 'style="left:760px;top:700px"');
    else h = img('forest', 'bg') + night + `<div class="big" style="left:80px;top:230px;width:800px;min-height:560px;align-items:flex-start;text-align:left;gap:26px"><b style="${size(p.n + '來猜', 104)}">${esc(p.n)}來猜</b><p>${esc(p.n)}站到電視前，<br>背對電視、面向沙發</p><p>其他人坐在沙發上看題目，<br>輪流用說的給他猜</p><p style="font-size:38px;color:#8a4a10">題目難度：${esc(Q.levels[p.lv])}</p></div>`
      + `<svg class="bg" viewBox="0 0 1920 1080" aria-hidden="true"><rect x="1030" y="150" width="740" height="430" rx="26" fill="#23303a"/><rect x="1052" y="172" width="696" height="386" rx="10" fill="#fff9e6"/><path d="M1340 580h120l24 44h-168z" fill="#23303a"/><rect x="1000" y="620" width="800" height="26" rx="12" fill="#7a4f2c"/></svg><div class="t2" style="left:1052px;width:696px;top:186px;text-align:center;font-size:56px;color:#23392f">題目在這裡</div>`
      + img('hint', 'sp sway', 'style="left:1200px;top:330px"') + `<div class="tag" style="left:1580px;top:470px;font-size:32px;padding:8px 22px">${esc(p.n)}</div>`
      + [0, 1, 2].map((i) => img('back', 'sp', `style="left:${1010 + i * 210}px;top:690px;width:340px;height:323px;filter:hue-rotate(${[0, 215, 250][i]}deg)"`)).join('')
      + `<svg class="bg" viewBox="0 0 1920 1080" aria-hidden="true"><rect x="960" y="880" width="880" height="220" rx="46" fill="#c9553a"/><rect x="960" y="880" width="880" height="34" rx="17" fill="#e27a5c"/><rect x="920" y="850" width="110" height="260" rx="50" fill="#b5452d"/><rect x="1770" y="850" width="110" height="260" rx="50" fill="#b5452d"/></svg><div class="t2" style="left:960px;width:880px;top:950px;text-align:center;color:#fff;font-size:44px">沙發上的人看題目、用說的</div>`;
  }
  if (S.v === 'ask') h = img('forest', 'bg') + night + `<h1 class="t1">你說我猜</h1><div class="t2">${esc(p.n)}猜，第 ${S.n + 1} 題，共 ${PER} 題</div><div class="tag" style="right:64px;top:${S.timed ? 48 : 48}px">${ln}　${esc(q.s)}題${S.timed ? `　<span id="clk">${S.left}</span> 秒` : ''}</div>` + lamps(pop) + `<div class="card">${q.p ? img('p-' + q.p, '') : `<b style="${size(w.main, 118)};line-height:1.2">${esc(w.main)}</b>${w.sub ? `<small>${esc(w.sub)}</small>` : ''}${ban(q) ? `<small class="ban">不能說：${esc(ban(q))}</small>` : ''}${S.tip && q.x ? `<small style="font-size:32px;font-family:\'Noto Sans TC\',sans-serif">小抄：${esc(q.x)}</small>` : ''}`}</div>` + img('talk', 'sp sway', 'style="left:100px;top:625px"') + img('hint', 'sp sway', 'style="left:1410px;top:625px"') + `<div class="tag" style="left:64px;top:1000px;width:480px;text-align:center;font-size:34px;padding:8px;background:var(--lit)">換${esc(speaker().n)}說一句</div><div class="tag" style="left:1376px;top:1000px;width:480px;text-align:center;font-size:34px;padding:8px">${esc(p.n)}背對電視猜</div>`;
  if (S.v === 'opts') h = img('forest', 'bg') + night + `<h1 class="t1">大家剛剛說的是哪一個？</h1><div class="t2">${esc(p.n)}可以轉過來選了</div>` + S.opts.map((id, i) => { const o = Q.all[id], s = say(o); return `<button type="button" class="opt" style="left:${270 + (i % 2) * 720}px;top:${330 + (i >> 1) * 210}px;${o.p ? 'padding:0;overflow:hidden' : size(s.main, 62)}" data-a="choose" data-v="${id}">${o.p ? img('p-' + o.p, '', 'style="height:170px"') : esc(s.main)}</button>`; }).join('') + img('hint', 'sp sway', 'style="left:760px;top:710px"') + `<div class="t2" id="no" style="top:760px;left:0;width:760px;text-align:right;font-size:44px"></div>`;
  if (S.v === 'right') h = img('forest', 'bg') + night + `<div class="big" style="top:150px">${q.p ? img('p-' + q.p, '', 'style="width:460px;border-radius:24px"') : ''}<b style="${size(w.main, q.p ? 90 : 120)}">${esc(w.main)}</b>${w.sub && w.sub !== '用台語說說看' ? `<p style="font-size:40px">${esc(w.sub)}</p>` : ''}${q.x ? `<p>${esc(q.x)}</p>` : ''}<p style="font-size:40px;color:#8a4a10">答對了！點亮 ${S.lamps.filter(Boolean).length} 盞燈</p></div>` + ['talk', 'hint', 'back'].map((n, i) => img(n, 'sp jump', `style="left:${330 + i * 430}px;top:700px;animation-delay:-${i * .25}s"`)).join('');
  if (S.v === 'fish') h = img('lake', 'bg', 'id="lk"') + `<h1 class="t1">釣${esc(want())}</h1><div class="t2">${esc(p.n)}拿釣竿，其他人用說的指揮</div><div class="tag" style="right:64px;top:48px">釣到 ${S.n} 條，共 ${PER} 條</div>` + F.fish.map((f) => img('fish-' + f.k, 'f', `id="f-${f.k}"`)).join('') + `<svg id="line" class="bg" viewBox="0 0 1920 1080" style="pointer-events:none"></svg>` + img('angler', 'sp', 'style="left:760px;top:650px;pointer-events:none"') + `<div class="tag" id="msg" style="left:50%;top:250px;transform:translateX(-50%);font-size:60px;white-space:nowrap" hidden></div><div class="tag" style="left:64px;bottom:36px">閉眼睛的人只能聽，不能偷看</div><div class="tag" style="right:64px;bottom:36px">說清楚方向和遠近，不能只說「那邊」</div>`;
  if (S.v === 'story') { const c = S.deck.slice(0, S.si + 1), last = S.deck[S.si], done = S.si >= S.deck.length; h = img('forest', 'bg') + `<h1 class="t1">${done ? '從頭再說一次吧！' : `輪到${esc(p.n)}接一句`}</h1><div class="t2">${done ? '看著六張圖，把整個故事說完整' : `故事裡要出現「${esc(say(Q.all[last]).main)}」`}</div>` + S.deck.map((id, i) => i < c.length ? img('p-' + Q.all[id].p, 'pic' + (i === S.si ? ' new' : ''), `style="left:${90 + (i % 3) * 590}px;top:${222 + (i / 3 | 0) * 420}px"`) : `<div class="pic" style="left:${90 + (i % 3) * 590}px;top:${222 + (i / 3 | 0) * 420}px;background:#fff9e666"></div>`).join(''); }
  if (S.v === 'mlobby') h = MK.lobby();
  if (S.v === 'mres') h = MK.result();
  if (S.v === 'end') h = img('forest', 'bg') + `<div class="big"><b>森林亮起來了！</b><p>全家答對 ${S.ok} 題，點亮 ${S.lit} 盞燈，釣到 ${S.got} 條魚</p></div>` + ['talk', 'back', 'hint', 'angler'].map((n, i) => img(n, 'sp jump', `style="left:${210 + i * 370}px;top:700px;animation-delay:-${i * .2}s"`)).join('');
  if (S.pause) h += '<div id="pz">暫停一下</div>';
  st.className = ['ask', 'opts'].includes(S.v) && dark > .12 ? 'dim' : ''; st.innerHTML = h; pop = -1;
}
const view = () => { const p = P(), q = S.q; return { v: S.v, game: S.game, lang: S.lang, mix: S.mix, timed: S.timed, vol: S.vol, pause: S.pause, players: S.players, name: p.n, lv: p.lv, speaker: speaker().n, tip: S.tip, lamps: S.lamps, last: S.n >= PER, ok: S.ok, lit: S.lit, got: S.got, want: want(), rod: F.rod, done: S.si >= S.deck.length, night: MK.night, cooks: MK.count(), mpause: MK.paused, q: q && { ...say(q), idea: q.idea, ban: ban(q), x: q.x } }; };
function push() { render(); level(); const v = view(); paint(pn, v); out({ to: 'host', m: { t: 'view', v } }); out({ to: 'cook', id: '*', m: { t: 'names', list: MK.names() } }); rod({ t: 'mode', on: S.v === 'fish' || (S.v === 'cover' && S.game === 'fish'), name: P().n }); MK.tell(); }

/* ---------- 動作 ---------- */
const clear = () => { S.n = 0; S.pause = false; };
const A = {
  home() { S.v = 'home'; S.pause = false; keep(); }, setup() { S.v = 'setup'; },
  game(g) { if (!['talk', 'fish', 'story', 'market'].includes(g)) return; S.game = g; clear(); if (g === 'market') { closeQr(); MK.night = 0; MK.total = 0; MK.res = []; MK.m = null; S.v = 'mlobby'; return; } if (g === 'story') { S.deck = mix(Q.pics).slice(0, 6).map((q) => q.id); S.si = 0; S.v = 'story'; } else S.v = 'cover'; if (g === 'fish') { closeQr(); if (NET.room && !F.rod) showQr('rod'); } },
  lang(v) { if (LANG.some((l) => l[0] === v)) { S.lang = v; keep(); } },
  mix(v) { S.mix = +v; keep(); }, timed(v) { S.timed = +v; keep(); },
  vol(v) { if ([0, 1, 2].includes(+v)) S.vol = +v; keep(); },
  add() { if (S.players.length < 10) S.players.push({ n: '玩家' + (S.players.length + 1), lv: 'el' }); keep(); },
  del(i) { if (S.players.length > 2 && S.players[+i]) { S.players.splice(+i, 1); S.pi = 0; } keep(); },
  name(a) { const p = Array.isArray(a) && S.players[a[0]]; if (p) p.n = String(a[1]).trim().slice(0, 8) || p.n; keep(); },
  plv(a) { const p = Array.isArray(a) && S.players[a[0]]; if (p && Q.levels[a[1]]) p.lv = a[1]; keep(); },
  start() { if (S.v !== 'cover') return; closeQr(); if (S.game === 'fish') { S.v = 'fish'; S.n = 0; F.b = { x: 640, y: 620 }; F.to = { ...F.b }; newFish(); rod({ t: 'zero' }); } else { S.n = 0; draw(P().lv); S.v = 'ask'; } },
  nextp() { S.pi = (S.pi + 1) % S.players.length; clear(); S.v = 'cover'; },
  lamp(i) { if (S.v !== 'ask' || !(+i >= 0 && +i < 6)) return; S.lamps[+i] = S.lamps[+i] ? 0 : 1; if (S.lamps[+i]) { tone(SC[+i], 0, .9); pop = +i; S.sp++; } },
  skip() { if (S.v === 'ask' || S.v === 'opts') { draw(P().lv); S.v = 'ask'; } },
  tip() { if (S.v === 'ask') S.tip = !S.tip; }, says() { if (S.v === 'ask') S.sp++; },
  lv(v) { if (S.v === 'cover' && Q.levels[v]) { P().lv = v; keep(); return; } if ((S.v === 'ask' || S.v === 'opts') && Q.levels[v]) { P().lv = v; keep(); draw(v); S.v = 'ask'; } },
  opts() { if (S.v === 'ask') { options(); S.v = 'opts'; } }, back() { if (S.v === 'opts') S.v = 'ask'; },
  choose(id) { if (S.v !== 'opts') return; if (+id === S.q.id) return A.right(); tone(220, 0, .3); $('#no').textContent = '不是喔，再想想'; return false; },
  right() { if (S.v !== 'ask' && S.v !== 'opts') return; if (!S.lamps.some(Boolean)) S.lamps[0] = 1; S.ok++; S.n++; S.prog++; S.lit += S.lamps.filter(Boolean).length; S.pause = false; S.v = 'right'; yay(); },
  next() { if (S.v !== 'right') return; if (S.n >= PER) return A.nextp(); draw(P().lv); S.v = 'ask'; },
  pause() { if (['ask', 'opts', 'fish'].includes(S.v)) S.pause = !S.pause; },
  finish() { S.v = 'end'; yay(); }, again() { S.ok = S.lit = S.got = S.prog = 0; S.pi = 0; S.v = 'home'; },
  pull() { pull(); return false; }, skipfish() { if (S.v === 'fish') newFish(); },
  night(v) { if (S.v === 'mlobby' && [0, 1, 2].includes(+v)) MK.night = +v; },
  mstart() { if (S.v === 'mlobby' && MK.start()) S.v = 'mplay'; }, mpause() { if (S.v === 'mplay') MK.paused = !MK.paused; },
  mstop() { if (S.v === 'mplay') { MK.m.left = .01; MK.paused = false; return false; } },
  mnext() { if (S.v !== 'mres') return; if (MK.night > 1) { S.v = 'home'; return; } MK.night++; S.v = 'mlobby'; }, magain() { if (S.v === 'mres') { MK.total -= MK.res.pop().money; S.v = 'mlobby'; } },
  card() { if (S.v !== 'story') return; S.si++; S.pi = (S.pi + 1) % S.players.length; if (S.si >= S.deck.length) yay(); else tone(587, 0, .5); }
};
function act(a, v) { if (!Object.hasOwn(A, a)) return; if (A[a](v) !== false) push(); }
setInterval(() => { if (!S.timed || S.v !== 'ask' || S.pause || S.left <= 0) return; S.left--; const c = $('#clk'); if (c) c.textContent = S.left; if (S.left <= 5 && S.left > 0) tone(660, 0, .12); if (!S.left) { tone(330, 0, .8); act('opts'); } }, 1000);

/* ---------- 連線：沒有伺服器（例如網頁預覽）時自動改用畫面上的控制面板 ---------- */
const NET = { room: null }; let ws, retry = 0, hosts = 0;
const out = (m) => { if (ws && ws.readyState === 1 && NET.room) ws.send(JSON.stringify(m)); }, rod = (m) => out({ to: 'rod', m });
function connect() {
  if (!/^https?:$/.test(location.protocol) || /claude|anthropic|frame\./.test(location.hostname)) return;
  let saved = {}; try { saved = JSON.parse(sessionStorage.getItem(KEY + '-room')) || {}; } catch {}
  ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
  ws.onopen = () => { retry = 0; ws.send(JSON.stringify({ t: 'screen', room: saved.room, secret: saved.secret })); };
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.t === 'room') { Object.assign(NET, m); try { sessionStorage.setItem(KEY + '-room', JSON.stringify({ room: m.room, secret: m.secret })); } catch {} $('#bh').hidden = false; push(); }
    if (m.t === 'peers') { const h = hosts, r = F.rod; hosts = m.host; F.rod = m.rod; if (!h && hosts) { panel(false); closeQr(); } if (h && !hosts) panel(true); if (!r && F.rod) closeQr(); push(); }
    if (m.t === 'hello') push();
    if (m.t === 'cook') { if (m.on) { MK.join(m.id, m); } else MK.drop(m.id); push(); }
    if (m.t === 'c' && S.v === 'mplay' && !MK.paused && m.m) MK.m.act(m.id, m.m);
    if (m.t === 'act') { act(m.a, m.v); }
    if (m.t === 'tilt' && S.v === 'fish') aim(960 + Math.max(-1, Math.min(1, m.x)) * 840, 628 + Math.max(-1, Math.min(1, m.y)) * 175);
    if (m.t === 'pull') pull();
  };
  ws.onclose = (e) => { if (e.code !== 4001) setTimeout(connect, Math.min(8000, 800 * 2 ** retry++)); };
}
const aim = (x, y) => { F.to = { x: Math.max(LAKE.x0, Math.min(LAKE.x1, x)), y: Math.max(LAKE.y0, Math.min(LAKE.y1, y)) }; };
const qrSvg = (role, path) => { const q = qrcode(0, 'M'); q.addData(`${location.origin}/${path}#${NET.room}.${NET[role]}`); q.make(); return q.createSvgTag({ scalable: true, margin: 2 }); };
function showQr(role) {
  const b = $('#qr');
  b.innerHTML = `<div><h2 style="margin:0">${role === 'rod' ? '拿釣竿的人掃這裡' : '主持人掃這裡'}</h2>${qrSvg(role, role === 'rod' ? 'f' : 'h')}<p>${role === 'rod' ? '手機會變成釣竿，連上後這個視窗會自動關閉。' : '手機會變成遙控器，連上後大螢幕的控制會收起來。'}</p><button type="button" class="b" id="qx">${role === 'rod' ? '不用手機，直接玩' : '關閉'}</button></div>`; b.hidden = false; $('#qx').onclick = closeQr; $('#qx').focus();
}
const closeQr = () => { $('#qr').hidden = true; };
const panel = (on) => { pn.hidden = !on; $('#bp').textContent = on ? '隱藏控制' : '顯示控制'; fit(); };
function fit() { const b = $('#box'), s = Math.min(b.clientWidth / 1920, b.clientHeight / 1080); st.style.transform = `scale(${s}) translate(-50%,-50%)`; }
new ResizeObserver(fit).observe($('#box'));
wire(pn, act);
st.addEventListener('click', (e) => { const b = e.target.closest('[data-a]'); if (b) act(b.dataset.a, b.dataset.v); });
const drag = (e) => { if (S.v !== 'fish' || S.pause || (e.type === 'pointermove' && !e.buttons)) return; const r = st.getBoundingClientRect(); aim((e.clientX - r.left) / r.width * 1920, (e.clientY - r.top) / r.height * 1080); };
st.style.touchAction = 'none'; st.addEventListener('pointerdown', drag); st.addEventListener('pointermove', drag); st.addEventListener('dragstart', (e) => e.preventDefault());
addEventListener('pointerdown', wake); addEventListener('keydown', wake);
addEventListener('keydown', (e) => { if (/INPUT|SELECT|BUTTON/.test(e.target.tagName)) return; const d = { ArrowLeft: [-90, 0], ArrowRight: [90, 0], ArrowUp: [0, -50], ArrowDown: [0, 50] }[e.key]; if (S.v === 'fish') { if (d) aim(F.to.x + d[0], F.to.y + d[1]); if (e.key === ' ') pull(); } });
let idle; const showBar = () => { $('#corner').classList.remove('hide'); clearTimeout(idle); idle = setTimeout(() => $('#corner').classList.add('hide'), 3500); }; for (const e of ['pointermove', 'pointerdown', 'keydown']) addEventListener(e, showBar); showBar();
$('#bp').onclick = () => panel(pn.hidden); $('#bh').onclick = () => showQr('host');
$('#bf').onclick = () => { const p = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.(); p?.catch?.(() => {}); };
if (!document.fullscreenEnabled) $('#bf').hidden = true;
let lock; const awake = async () => { try { lock = await navigator.wakeLock?.request('screen'); } catch {} }; document.addEventListener('visibilitychange', () => { if (!document.hidden) awake(); }); addEventListener('pointerdown', awake, { once: true });
window.claude?.hot?.snapshot?.(() => S);
const boot = (d) => { if (d && d.players) Object.assign(S, d); if (/^m/.test(S.v)) S.v = 'home'; push(); fit(); connect(); requestAnimationFrame(tick); };
if (window.claude?.hot?.ready) window.claude.hot.ready(boot); else boot(window.claude?.hot?.data);
