'use strict';
/* 玩法動畫說明：大螢幕演出 + 手機手勢示範。每一步的秒數由伺服器決定。 */
const TUT = {
  few: [['vote', '跟隊友討論，每人投一票'], ['vote', '5 個人多數決，決定全隊答案'], ['vote', '選到比較少隊的那邊，得 3 分'], ['vote', '全隊選一樣，再加 1 分']],
  dragon: [['hold', '大熊背對時，全隊按住手機往前跑'], ['release', '大熊一回頭，馬上放開手指'], ['wrong', '只要一個人沒放開，全隊退 10 步'], ['hold', '先衝到終點的隊伍，名次越前面']],
  nian: [['load', '裝填手：往上滑，把毛線球裝進砲管'], ['aim', '瞄準手：左右拖，對準發光的弱點'], ['fire', '點火手：裝滿 10 發，按下點火'], ['shield', '盾牌手：年獸噴火時，按住擋火'], ['resc', '被燒到就全隊狂點救援，工作會輪流換']],
};
const HAND = `<img class="hand" src="${pic('paw')}" alt="">`;
/* 手勢示範（大螢幕的手機模型和真的手機共用） */
function demo(k) {
  const c = (w, sub, cls) => `<div class="dc ${cls}"><b class="kai">${t(w)}</b><span>${t(sub)}</span></div>`;
  const M = {
    vote: () => `<div class="dv"><i class="o1"></i><i class="o2"></i></div>`, hold: () => c('按住', '龍往前跑', 'g'), release: () => c('放開', '手指離開螢幕', 'r'), wrong: () => c('放開', '手指離開螢幕', 'r'),
    load: () => '<div class="dl"></div><div class="da">↑</div>', aim: () => `<div class="dn"><img src="${pic('nian')}" alt=""><i class="gl2"></i><i class="rg"></i></div><div class="ds"><i></i></div>`, fire: () => c('點火', '裝滿了，快按！', 'f'), shield: () => c('舉盾', '按住擋火', 's'), resc: () => c('狂點', '救回砲車', 'o'),
  };
  return `<div class="demo d-${k}">${M[k]()}${HAND}</div>`;
}
/* ---------- 大螢幕場景 ---------- */
const TutScene = (() => {
  let timers = [], live = [];
  const at = (ms, f) => timers.push(setTimeout(f, ms));
  const stop = () => { timers.forEach(clearTimeout); live.forEach((a) => a.cancel()); timers = []; live = []; };
  const A = (el, fr, o) => { const a = el.animate(fr, { fill: 'forwards', easing: 'ease-in-out', ...o }); live.push(a); return a; };
  const im = (a, p, x, y, w, id = '') => `<img class="ts" ${id ? `id="${id}"` : ''} src="${spr(a, p)}" alt="" style="left:${x}px;top:${y}px;width:${w}px;height:${w * 1.13}px">`;
  const five = ['sheep', 'cat', 'penguin', 'fox', 'panda'];
  const badge = (v, x, y, d) => `<div class="tb ${v ? 'b' : 'a'}" style="left:${x}px;top:${y}px;animation-delay:${d}s"></div>`;
  const S1 = {
    few: [
      (r) => { // 討論、投票
        r.innerHTML = `<div class="tq">${bi('吃宵夜要選哪個？')}</div><div class="two"><div class="a kai">${bi('鹹酥雞')}</div><div class="b kai">${bi('滷味')}</div></div>${five.map((a, i) => im(a, 'idle', 90 + i * 240, 350, 215, 'm' + i)).join('')}`;
        [['這邊！', 0], ['不要，那邊人多', 2], ['跟我選！', 4]].forEach(([w, i], n) => at(700 + n * 900, () => { const e = document.createElement('div'); e.className = 'bub'; e.style.left = 90 + i * 240 + 'px'; e.style.top = '262px'; e.innerHTML = bi(w); r.append(e); Snd.tick(); A($('#m' + i, r), [{ transform: 'none' }, { transform: 'translateY(-26px)' }, { transform: 'none' }], { duration: 420 }); }));
        [0, 0, 1, 0, 1].forEach((v, i) => at(3900 + i * 330, () => { r.insertAdjacentHTML('beforeend', badge(v, 150 + i * 240, 560, 0)); Snd.join(); }));
      },
      (r) => { // 多數決
        r.innerHTML = `${five.map((a, i) => im(a, 'idle', 90 + i * 240, 240, 215, 'm' + i)).join('')}${[0, 0, 1, 0, 1].map((v, i) => badge(v, 150 + i * 240, 450, i * 0.25)).join('')}<div class="cnt a" id="ca">0</div><div class="cnt b" id="cb">0</div><div class="ans kai" id="an"></div>`;
        let a = 0, b = 0; [0, 0, 1, 0, 1].forEach((v, i) => at(1900 + i * 480, () => { if (v) $('#cb', r).textContent = ++b; else $('#ca', r).textContent = ++a; Snd.tick(); A($('#m' + i, r), [{ transform: 'none' }, { transform: 'translateY(-20px)' }, { transform: 'none' }], { duration: 350 }); }));
        at(4600, () => { $('#cb', r).classList.add('lo'); $('#ca', r).classList.add('hi'); $('#an', r).innerHTML = bi('全隊答案：橘色！'); Snd.good(); five.forEach((k, i) => { $('#m' + i, r).src = spr(k, 'cheer'); }); });
      },
      (r) => { // 少數贏
        const T7 = [0, 1, 1, 0, 1, 1, 1], pos = [[70, 210], [810, 170], [1080, 170], [330, 210], [700, 390], [935, 390], [1170, 390]];
        r.innerHTML = `<div class="two big"><div class="a"></div><div class="b"></div></div>${T7.map((v, i) => `<div class="tg" id="g${i}" style="left:${60 + i * 185}px;top:30px"><img src="${spr(ANIMALS[(i * 3) % 10][0], 'idle')}" alt=""><img src="${spr(ANIMALS[(i * 3 + 4) % 10][0], 'idle')}" alt=""><span class="name" style="--c:${TEAMS[i][1]}">${tb(i)}</span></div>`).join('')}<div class="tr a" id="ra"></div><div class="tr b" id="rb"></div>`;
        T7.forEach((v, i) => at(900 + i * 260, () => { const e = $('#g' + i, r); A(e, [{ left: e.style.left, top: '30px' }, { left: pos[i][0] + 'px', top: pos[i][1] + 'px' }], { duration: 650 }); Snd.tick(); }));
        at(3700, () => { $('#ra', r).innerHTML = bi('{0} 隊', 2); $('#rb', r).innerHTML = bi('{0} 隊', 5); });
        at(4700, () => { Snd.good(); $('#ra', r).innerHTML = `+3`; $('#ra', r).classList.add('win'); $('#rb', r).classList.add('lose'); T7.forEach((v, i) => { const e = $('#g' + i, r); e.classList.add(v ? 'lose' : 'win'); [...e.querySelectorAll('img')].forEach((m, j) => { m.src = spr(ANIMALS[(i * 3 + j * 4) % 10][0], v ? 'ko' : 'cheer'); }); }); confetti(50, 60, 640); });
      },
      (r) => { // 全隊同票
        r.innerHTML = `${five.map((a, i) => im(a, 'idle', 90 + i * 240, 200, 215, 'm' + i)).join('')}<div class="ans kai" id="an" style="top:470px"></div>`; five.forEach((k, i) => at(700 + i * 300, () => { r.insertAdjacentHTML('beforeend', badge(0, 150 + i * 240, 410, 0)); Snd.tick(); })); at(2900, () => { $('#an', r).innerHTML = `${bi('默契滿分！')} <u>+1</u>`; five.forEach((k, i) => { $('#m' + i, r).src = spr(k, 'cheer'); }); Snd.good(); });
      },
    ],
    dragon: [0, 1, 2, 3].map((n) => (r) => {
      const W = 620, ri = ['cat', 'panda', 'pig', 'frog', 'rabbit'], dg = (i, y, id, rid) => `<div class="dg" id="${id}" style="width:${W}px;height:${W * 0.262}px;left:0;bottom:auto;top:${y}px"><div class="in" style="position:absolute;inset:0"><img class="bd" src="${pic('dragon_' + i)}" alt="">${rid.map((a, j) => `<img class="rd" id="${id}r${j}" src="${spr(a, 'ride')}" alt="" style="left:${W * (0.03 + j * 0.136)}px;width:${W * 0.15}px;height:${W * 0.18}px;bottom:${W * 0.115}px">`).join('')}</div></div>`;
      r.innerHTML = `<div class="tf"></div>${n === 3 ? '<div class="tgoal"></div>' : ''}<div class="beam2" id="bm"></div>${dg(0, n === 3 ? 170 : 300, 'd0', ri)}${n === 3 ? dg(5, 400, 'd1', ri.slice().reverse()) : ''}<div id="tb2"><img class="bk" src="${pic('bear_back')}" alt=""><img class="fr" src="${pic('bear_front')}" alt=""><svg viewBox="0 0 425 626"><circle cx="124" cy="193" r="34" fill="#fff"/><circle cx="263" cy="199" r="34" fill="#fff"/><circle cx="116" cy="198" r="18" fill="#d1201a"/><circle cx="253" cy="204" r="18" fill="#d1201a"/><path d="M76 132l84 34M312 140l-86 32" stroke="#4a2410" stroke-width="20" stroke-linecap="round"/></svg></div><div class="sh kai" id="sh"></div>`;
      const d = $('#d0', r), bear = $('#tb2', r), say = (s, c = '') => { $('#sh', r).innerHTML = s ? bi(s) : ''; $('#sh', r).className = 'sh kai ' + c; }, run = (e, a, b, ms) => { e.classList.add('run'); A(e, [{ transform: `translateX(${a}px)` }, { transform: `translateX(${b}px)` }], { duration: ms, easing: 'linear' }).onfinish = () => e.classList.remove('run'); }, look = (on) => { bear.classList.toggle('lk', on); $('#bm', r).classList.toggle('on', on); if (on) Snd.look(); };
      if (n === 0) { say('一'); Snd.beat(0); run(d, 20, 330, 5600); at(1500, () => { say('二'); Snd.beat(1); }); at(3000, () => { say('三'); Snd.beat(2); }); }
      if (n === 1) { run(d, 20, 210, 2400); say('舞龍頭'); at(600, () => Snd.beat(3)); at(2400, () => { look(true); say('不准動！', 'st'); }); at(4300, () => { say('安全！', 'ok'); Snd.good(); }); }
      if (n === 2) { run(d, 60, 300, 1800); at(1800, () => { look(true); say('不准動！', 'st'); }); at(2500, () => { const e = $('#d0r2', r); e.classList.add('bad'); r.insertAdjacentHTML('beforeend', `<div class="bub red" style="left:${300 + W * 0.2}px;top:205px">${bi('我忘了放開！')}</div>`); }); at(3900, () => { r.querySelector('.bub').remove(); say('退 10 步', 'st'); Snd.bad(); d.classList.add('hit'); A(d, [{ transform: 'translateX(300px)' }, { transform: 'translateX(20px)' }], { duration: 1300 }); ri.forEach((a, j) => { $('#d0r' + j, r).src = spr(a, 'ko'); }); }); at(5400, () => d.classList.remove('hit')); }
      if (n === 3) { run($('#d1', r), 10, 330, 4200); run(d, 10, 600, 3200); at(3200, () => { Snd.win(); confetti(80, 0, 1400); $('#sh', r).className = 'sh kai ok'; $('#sh', r).innerHTML = bi('第 {0} 名！', 1); ri.forEach((a, j) => { $('#d0r' + j, r).src = spr(a, 'cheer'); }); }); }
    }),
    nian: [0, 1, 2, 3, 4].map((n) => (r) => {
      const RI = ['pig', 'sheep', 'fox', 'frog', 'penguin'], rn = ['裝填手', '瞄準手', '點火手', '盾牌手', '裝填手'], px = [40, 215, 560, 735, 900], hot = [[0, 4], [1], [2], [3], [0, 1, 2, 3, 4]][n];
      r.innerHTML = `<div class="tn" id="nb"><img class="no" src="${pic('nian')}" alt=""><img class="hu" src="${pic('nian_hurt')}" alt=""><i class="tgl" id="gl"></i></div><div class="ring" id="rg" style="--c:${TEAMS[0][1]};left:760px;top:330px;display:none"></div><img class="tc2" id="cn" src="${pic('cannon_0')}" alt=""><div class="tam" id="am">${'<i></i>'.repeat(10)}</div><div class="dome2" id="dm"></div>${RI.map((a, i) => `<div class="tm2 ${hot.includes(i) ? 'hot' : ''}" id="p${i}" style="left:${px[i] * 0.72}px"><img src="${spr(a, 'idle')}" alt=""><span>${tn2(rn[i])}</span></div>`).join('')}<div class="sh kai" id="sh" style="left:0;top:-14px"></div>`;
      const am = (k) => [...$('#am', r).children].forEach((e, i) => e.classList.toggle('on', i < k)), nb = $('#nb', r), sh = (s, c = '') => { $('#sh', r).innerHTML = s; $('#sh', r).className = 'sh kai ' + c; };
      const fly = (x0, y0, x1, y1, ms, cls = 'shell') => { const e = document.createElement('div'); e.className = cls; e.style.left = x0 + 'px'; e.style.top = y0 + 'px'; r.append(e); A(e, [{ transform: 'none', opacity: 1 }, { transform: `translate(${(x1 - x0) / 2}px,${(y1 - y0) / 2 - 90}px) rotate(200deg)`, offset: 0.5 }, { transform: `translate(${x1 - x0}px,${y1 - y0}px) rotate(400deg)`, opacity: 1 }], { duration: ms, easing: 'linear' }).onfinish = () => e.remove(); };
      if (n === 0) for (let i = 0; i < 10; i++) at(500 + i * 480, () => { fly(i % 2 ? 730 : 90, 440, 400, 250, 420); setTimeout(() => { am(i + 1); Snd.tick(); if (i === 9) { $('#am', r).classList.add('full'); Snd.good(); sh(bi('裝滿了！'), 'ok'); } }, 420); });
      if (n > 0) am(10);
      if (n === 1) { nb.classList.add('wk'); const g = $('#rg', r); g.style.display = ''; A(g, [{ left: '760px' }, { left: '1150px', offset: 0.35 }, { left: '900px', offset: 0.65 }, { left: '1010px', offset: 0.8 }, { left: '1010px' }], { duration: 4800 }); A($('#cn', r), [{ transform: 'rotate(4deg)' }, { transform: 'rotate(22deg)', offset: 0.35 }, { transform: 'rotate(10deg)', offset: 0.65 }, { transform: 'rotate(16deg)', offset: 0.8 }, { transform: 'rotate(16deg)' }], { duration: 4800 }); at(4300, () => { sh(bi('對準了！'), 'ok'); Snd.weak(); }); }
      if (n === 2) { nb.classList.add('wk'); $('#cn', r).style.transform = 'rotate(16deg)'; $('#am', r).classList.add('full'); at(1700, () => { am(0); Snd.shot(); for (let i = 0; i < 6; i++) setTimeout(() => fly(430, 210, 1010 + (i % 3) * 14 - 14, 350, 560), i * 80); }); at(2500, () => { nb.classList.add('hurt'); Snd.weak(); sh(t('弱點 {0}！', 26), 'ok'); }); at(4300, () => nb.classList.remove('hurt')); }
      if (n === 3) { at(500, () => { nb.classList.add('rage'); Snd.roar(); sh(bi('要噴火了！'), 'st'); }); at(2500, () => { $('#dm', r).classList.add('on'); Snd.tick(); }); at(3400, () => { Snd.flame(); for (let i = 0; i < 12; i++) setTimeout(() => fly(960, 265, 560, 330, 520, 'fire'), i * 90); }); at(5300, () => { nb.classList.remove('rage'); sh(bi('擋住了！'), 'ok'); Snd.good(); }); at(6300, () => $('#dm', r).classList.remove('on')); }
      if (n === 4) { RI.forEach((a, i) => { $(`#p${i} img`, r).src = spr(a, 'ko'); }); r.classList.add('burn'); sh(bi('快救援！'), 'st'); for (let i = 0; i < 9; i++) at(400 + i * 190, () => { Snd.tick(); A($(`#p${i % 5}`, r), [{ transform: 'none' }, { transform: 'translateY(-22px)' }, { transform: 'none' }], { duration: 170 }); }); at(2300, () => { r.classList.remove('burn'); Snd.good(); RI.forEach((a, i) => { $(`#p${i} img`, r).src = spr(a, 'cheer'); }); sh(bi('換工作！'), 'ok'); }); [3100, 4500].forEach((ms, k) => at(ms, () => { Snd.join(); RI.forEach((a, i) => { const e = $(`#p${i} span`, r); e.innerHTML = tn2(rn[(i + k + 1) % 5]); A(e, [{ transform: 'scale(.4)' }, { transform: 'scale(1.25)' }, { transform: 'none' }], { duration: 420 }); }); })); }
    }),
  };
  const tn2 = (s) => (LANG.cur === 'both' ? `${s}<small>${EN[s]}</small>` : t(s));
  return { play(root, g, i) { stop(); root.className = 'tscene s-' + g; S1[g][i](root); }, stop };
})();
