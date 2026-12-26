'use strict';
/* 3D 影片說明：影片在下，文字和火光用網頁疊上去（所以能切換語言）。播不出來時回傳 false，改用 TutScene 的動畫。 */
const Film = (() => {
  let timers = [], live = []; const bad = new Set(); const V3 = '?v=3', src = (g, i) => `/assets/film/${g}${i}.mp4${V3}`;
  const at = (s, f) => timers.push(setTimeout(f, s * 1000)), stop = () => { timers.forEach(clearTimeout); live.forEach((a) => a.cancel()); timers = []; live = []; };
  const A = (el, fr, o) => { const a = el.animate(fr, { fill: 'forwards', easing: 'ease-in-out', ...o }); live.push(a); return a; };
  const add = (r, h) => { r.insertAdjacentHTML('beforeend', h); return r.lastElementChild; };
  const two = (z) => (LANG.cur === 'both' ? `${z}<small>${EN[z]}</small>` : t(z));
  const puff = (r, cls, x, y, x1, y1, ms, s0 = 0.4, s1 = 1.8) => { const e = add(r, `<div class="${cls}" style="left:${x}px;top:${y}px"></div>`); A(e, [{ transform: `scale(${s0})`, opacity: 0 }, { transform: `translate(${(x1 - x) * 0.2}px,${(y1 - y) * 0.2}px) scale(${(s0 + s1) / 2})`, opacity: 1, offset: 0.2 }, { transform: `translate(${(x1 - x) * 0.85}px,${(y1 - y) * 0.85}px) scale(${s1 * 0.95})`, opacity: 0.95, offset: 0.85 }, { transform: `translate(${x1 - x}px,${y1 - y}px) scale(${s1})`, opacity: 0 }], { duration: ms, easing: 'linear' }).onfinish = () => e.remove(); };
  const say = (r, z, c = '', ...a) => { let e = $('.sh', r); if (!e) e = add(r, '<div class="sh kai"></div>'); e.className = 'sh kai ' + c; e.innerHTML = z ? bi(z, ...a) : ''; if (z) A(e, [{ transform: 'scale(1.5)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 260 }); };
  const role = (r, z, x, y = 556) => add(r, `<div class="rl" style="left:${x}px;top:${y}px">${two(z)}</div>`);
  const ammo = (r, n) => { let e = $('.tam', r); if (!e) e = add(r, `<div class="tam">${'<i></i>'.repeat(10)}</div>`); [...e.children].forEach((x, i) => x.classList.toggle('on', i < n)); e.classList.toggle('full', n >= 10); };
  const O = {
    few: [
      (r) => { add(r, `<div class="fq"><b>${bi('吃宵夜要選哪個？')}</b><i class="a">${bi('鹹酥雞')}</i><i class="b">${bi('滷味')}</i></div>`); [['這邊！', 215, 0.7], ['不要，那邊人多', 700, 1.6], ['跟我選！', 1190, 2.5]].forEach(([z, x, s]) => at(s, () => { const e = add(r, `<div class="bub" style="left:${x}px;top:128px">${bi(z)}</div>`); Snd.tick(); at(1.9, () => e.remove()); })); [0, 1, 2, 3, 4].forEach((i) => at(3.95 + i * 0.33, () => Snd.join())); },
      (r) => { add(r, '<div class="cnt a">0</div><div class="cnt b">0</div>'); let a = 0, b = 0; [0, 0, 1, 0, 1].forEach((v, i) => at(1.95 + i * 0.48, () => { if (v) $('.cnt.b', r).textContent = ++b; else $('.cnt.a', r).textContent = ++a; Snd.tick(); })); at(4.6, () => { $('.cnt.b', r).classList.add('lo'); $('.cnt.a', r).classList.add('hi'); add(r, `<div class="ans kai">${bi('全隊答案：橘色！')}</div>`); Snd.good(); }); },
      (r) => { at(3.4, () => { add(r, `<div class="fl a">${bi('{0} 隊', 2)}</div><div class="fl b">${bi('{0} 隊', 5)}</div>`); Snd.tick(); }); at(4.7, () => { const e = $('.fl.a', r); e.innerHTML = '+3'; e.classList.add('win'); A(e, [{ transform: 'scale(2)' }, { transform: 'none' }], { duration: 350 }); Snd.good(); }); },
      (r) => { [0, 1, 2, 3, 4].forEach((i) => at(0.9 + i * 0.3, () => Snd.join())); at(2.9, () => { add(r, `<div class="ans kai">${bi('默契滿分！')}</div><div class="fl a win" style="left:1100px">+1</div>`); Snd.good(); }); },
    ],
    dragon: [
      (r) => { ['一', '二', '三'].forEach((z, i) => at(0.3 + i * 1.8, () => { say(r, z); Snd.beat(i); })); },
      (r) => { at(0.3, () => { say(r, '舞龍頭'); Snd.beat(3); }); at(2.3, () => { say(r, '不准動！', 'st'); Snd.look(); }); at(4.4, () => { say(r, '安全！', 'ok'); Snd.good(); }); },
      (r) => { at(1.65, () => { say(r, '不准動！', 'st'); Snd.look(); }); at(2.5, () => { const e = add(r, `<div class="bub red" style="left:410px;top:112px">${bi('我忘了放開！')}</div>`); at(1.3, () => e.remove()); }); at(3.9, () => { say(r, '退 10 步', 'st'); Snd.bad(); }); },
      (r) => { at(3.2, () => { say(r, '第 {0} 名！', 'ok', 1); Snd.win(); }); },
    ],
    nian: [
      (r) => { role(r, '裝填手', 78); role(r, '裝填手', 615); ammo(r, 0); for (let i = 0; i < 10; i++) at(1.05 + i * 0.48, () => { ammo(r, i + 1); Snd.tick(); if (i === 9) { say(r, '裝滿了！', 'ok'); Snd.good(); } }); },
      (r) => { role(r, '瞄準手', 175, 520); ammo(r, 10); add(r, '<div class="tgl on" style="left:1058px;top:392px"></div>'); const g = add(r, `<div class="frg" style="left:0;top:392px"></div>`); A(g, [{ transform: 'translateX(860px)' }, { transform: 'translateX(1200px)', offset: 0.36 }, { transform: 'translateX(980px)', offset: 0.7 }, { transform: 'translateX(1058px)', offset: 0.95 }, { transform: 'translateX(1058px)' }], { duration: 4400 }); at(4.3, () => { g.classList.add('ok'); say(r, '對準了！', 'ok'); Snd.weak(); }); },
      (r) => { role(r, '點火手', 520, 520); ammo(r, 10); const g = add(r, '<div class="tgl on" style="left:1058px;top:392px"></div>'); at(1.75, () => { ammo(r, 0); Snd.shot(); for (let i = 0; i < 6; i++) puff(r, 'fx-b', 440, 222, 440 + (Math.random() - 0.3) * 140, 170 + Math.random() * 60, 500, 0.4, 2.2); }); [2.4, 2.55, 2.7, 2.85].forEach((s, k) => at(s, () => { puff(r, 'fx-b', 1050 + (k % 2) * 40 - 20, 380 - k * 14, 1050, 360, 460, 0.5, 2.6); if (!k) { Snd.weak(); g.remove(); } })); at(2.75, () => say(r, '弱點 {0}！', 'ok', 26)); },
      (r) => { role(r, '盾牌手', 615); ammo(r, 10); at(0.4, () => { say(r, '要噴火了！', 'st'); Snd.roar(); }); at(3.3, () => { Snd.flame(); say(r, ''); for (let i = 0; i < 62; i++) at(i * 0.03, () => { const y = 372 + (Math.random() - 0.5) * 190; puff(r, 'fx-f', 1082, 305 + (Math.random() - 0.5) * 24, 742 + Math.random() * 26, y, 460 + Math.random() * 160, 0.35, 1.5 + Math.random()); }); }); at(5.45, () => { say(r, '擋住了！', 'ok'); Snd.good(); }); },
      (r) => { const X = [78, 175, 520, 615, 400], N = ['裝填手', '瞄準手', '點火手', '盾牌手', '裝填手']; for (let i = 0; i < 46; i++) at(i * 0.043, () => { const x = 30 + Math.random() * 660; puff(r, 'fx-f', x, 500 + Math.random() * 60, x + (Math.random() - 0.5) * 50, 300 + Math.random() * 90, 620, 0.7, 0.35); }); say(r, '快救援！', 'st'); for (let i = 0; i < 9; i++) at(0.3 + i * 0.19, () => Snd.tick()); at(2.3, () => { say(r, '換工作！', 'ok'); Snd.good(); N.slice(0, 4).forEach((z, i) => role(r, z, X[i], i === 1 || i === 2 ? 508 : 556)); }); [3, 4.4].forEach((s) => at(s, () => Snd.join())); },
    ],
  };
  return {
    pause() { stop(); const v = document.querySelector('.film video'); if (v) v.pause(); TutScene.stop(); },
    preload(g) { for (let i = 0; i < TUT[g].length; i++) fetch(src(g, i)).then((r) => { if (r.status === 404) bad.add(g + i); }).catch(() => {}); },
    play(root, g, i) {
      stop(); if (bad.has(g + i)) return false; root.className = 'tscene film s-' + g; root.innerHTML = `<video muted playsinline webkit-playsinline preload="auto" src="${src(g, i)}"></video><div class="ov"></div>`;
      const v = $('video', root), ov = $('.ov', root); let on = false; const go = () => { if (on) return; on = true; O[g][i](ov); };
      const fail = () => { if (on || !root.isConnected) return; bad.add(g + i); stop(); TutScene.play(root, g, i); };
      v.onplaying = go; v.onerror = fail; at(5, () => { if (!on) fail(); }); const p = v.play(); if (p) p.catch(fail); return true;
    }, stop,
  };
})();
