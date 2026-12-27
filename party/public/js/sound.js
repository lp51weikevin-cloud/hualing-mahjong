'use strict';
/* 音效用瀏覽器即時合成；配樂和短音樂是 /assets/music 的檔案，載不到時退回合成的簡單配樂。 */
const Snd = (() => {
  let ac = null, out = null, on = true, bgm = null, step = 0, next = 0, noise = null;
  const start = () => { if (ac) { ac.resume(); return; } const C = window.AudioContext || window.webkitAudioContext; if (!C) return; ac = new C(); out = ac.createGain(); out.gain.value = 0.5; const c = ac.createDynamicsCompressor(); out.connect(c); c.connect(ac.destination); noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; setup(); };
  const tone = (f, t, d, v = 0.3, type = 'triangle', f2) => { if (!ac || !on) return; const o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + d); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + d); o.connect(g); g.connect(out); o.start(t); o.stop(t + d + 0.02); };
  const hiss = (t, d, v, fr, type = 'bandpass') => { if (!ac || !on) return; const s = ac.createBufferSource(), g = ac.createGain(), f = ac.createBiquadFilter(); s.buffer = noise; f.type = type; f.frequency.value = fr; g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d); s.connect(f); f.connect(g); g.connect(out); s.start(t, Math.random() * 0.5, d + 0.02); };
  const T = () => (ac ? ac.currentTime + 0.01 : 0);
  const drum = (t = T(), v = 0.7) => { tone(150, t, 0.28, v, 'sine', 48); hiss(t, 0.05, v * 0.3, 900); };
  const gong = (t = T()) => { for (const [f, v] of [[196, 0.35], [262, 0.22], [311, 0.16], [523, 0.08]]) tone(f, t, 1.8, v, 'sine', f * 0.985); hiss(t, 0.7, 0.12, 3500); };
  const PENTA = [523, 587, 659, 784, 880, 1047], MEL = [4, 3, 2, 3, 4, 4, 4, -1, 3, 3, 3, -1, 4, 5, 5, -1, 4, 3, 2, 3, 4, 4, 4, 2, 3, 3, 2, 3, 0, -1, 0, -1];
  const sched = () => { if (!ac || !bgm) return; while (next < ac.currentTime + 0.25) { const s = step % 32, q = bgm.q, m = MEL[(s + bgm.sh) % 32]; if (on) { if (s % 4 === 0) drum(next, 0.2); if (s % 4 === 2) hiss(next, 0.05, 0.05, 5000); if (m >= 0) tone(PENTA[m] * bgm.k, next, 0.2, 0.055, 'triangle'); } next += q; step++; } };
  setInterval(sched, 90);
  // ---------- 配樂檔 ----------
  // 循環曲的檔案前後各多 0.5 秒（前面接曲尾、後面接曲頭），循環點設在中間，MP3 頭尾的空白就不會被聽到
  const TR = { lobby: 89.6, how: 57.6, practice: 64, few: 80, nian: 90, nianfinal: 45, dragon: 0, party: -1 }, LV = [0, 0.3, 0.6, 1], BASE = 0.55, KEEP = 3;
  const FALL = { lobby: 'lobby', how: 'lobby', practice: 'play', few: 'lobby', nian: 'boss', nianfinal: 'boss', dragon: 'play', party: 'lobby' };
  const raw = {}, buf = new Map(), dec = {}, STING = ['s_gong', 's_teams', 's_official', 's_win', 's_lose', 's_rank'];
  let vol = null, duck = null, mute = null, lv = 2, now = null, want = null, hushed = false, stg = null, tok = 0;
  const bytes = (n) => raw[n] || (raw[n] = fetch(`/assets/music/${n}.mp3?v=1`).then((r) => { if (!r.ok) throw new Error(n); return r.arrayBuffer(); }).catch((e) => { setTimeout(() => { delete raw[n]; }, 15000); throw e; })); // 失敗的話 15 秒後才再試，不要一直重抓
  // 解開的音樂很佔記憶體（一分鐘約 20 MB），iPad 只留最近幾首
  const load = (n) => {
    if (buf.has(n)) { const b = buf.get(n); buf.delete(n); buf.set(n, b); return Promise.resolve(b); }
    return dec[n] || (dec[n] = bytes(n).then((a) => new Promise((ok, no) => ac.decodeAudioData(a.slice(0), ok, no))).then((b) => { delete dec[n]; buf.set(n, b); const big = [...buf.keys()].filter((k) => k in TR); for (const k of big) if (big.length > KEEP && k !== n && k !== want && !(now && now.n === k)) { buf.delete(k); big.length--; } return b; }, (e) => { delete dec[n]; throw e; }));
  };
  const ramp = (g, v, s) => { const p = g.gain, c = ac.currentTime; p.cancelScheduledValues(c); p.setValueAtTime(p.value, c); p.linearRampToValueAtTime(v, c + s); };
  const setVol = () => { if (vol) ramp(vol, on ? LV[lv] * BASE : 0, 0.15); };
  const setup = () => { vol = ac.createGain(); duck = ac.createGain(); mute = ac.createGain(); mute.connect(duck); duck.connect(vol); vol.gain.value = LV[lv] * BASE; vol.connect(ac.destination); STING.forEach((n) => load(n).catch(() => {})); Object.keys(TR).reduce((p, n) => p.then(() => bytes(n)).then(() => {}, () => {}), Promise.resolve()); };
  const drop = (x, s = 0.35) => { if (!x) return; ramp(x.g, 0, s); try { x.s.stop(ac.currentTime + s + 0.05); } catch (e) { /* 已經停了 */ } };
  const at = () => (now ? ac.currentTime - now.t0 : 0);
  const begin = (n, b, off) => { const L = TR[n], s = ac.createBufferSource(), g = ac.createGain(), pad = L > 0 ? 0.5 : 0; s.buffer = b; if (L) { s.loop = true; if (L > 0) { s.loopStart = 0.5; s.loopEnd = 0.5 + L; } } s.connect(g); g.connect(mute); const o = Math.max(0, L > 0 ? off % L : Math.min(off, b.duration - 0.01)); if (o > 0.05) { g.gain.value = 0; ramp(g, 1, 0.12); } s.start(0, pad + o); now = { n, s, g, t0: ac.currentTime - o }; };
  const track = (n, pos) => {
    if (!ac) return; const f = typeof pos === 'function' ? pos : () => 0;
    if (want === n) { if (n === 'dragon' && now && now.n === n && Math.abs(at() - f()) > 0.5 && f() < 89) { const b = now.s.buffer; drop(now, 0.05); begin(n, b, f()); } return; }
    want = n; const k = ++tok; drop(now); now = null; synth(null); if (!n) return;
    load(n).then((b) => { if (k === tok) begin(n, b, f()); }, () => { if (k === tok) synth(FALL[n]); });
  };
  const sting = (n, fall) => {
    if (!ac || !on) return; const b = buf.get(n); if (!b) { if (fall) fall(); return; }
    if (n === 's_rank' && stg && stg.end - ac.currentTime > 0.8) return; // 沒打倒年獸的音樂還沒放完，就不蓋掉它
    if (stg) drop(stg, 0.15); const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = b; s.connect(g); g.connect(vol); s.start(); const me = stg = { s, g, end: ac.currentTime + b.duration };
    ramp(duck, 0.08, 0.1); s.onended = () => { if (stg === me) { stg = null; ramp(duck, 1, 0.8); } };
  };
  const hush = (h) => { if (!ac || h === hushed) return; hushed = h; ramp(mute, h ? 0 : 1, h ? 0.03 : 0.06); };
  const synth = (kind) => { const M = { lobby: { q: 0.23, k: 0.5, sh: 0 }, play: { q: 0.17, k: 0.5, sh: 8 }, boss: { q: 0.145, k: 0.375, sh: 0 } }; bgm = kind ? { ...M[kind], kind } : null; step = 0; next = ac.currentTime + 0.05; };
  return { start, sting, hush, track, prep(n) { if (ac) load(n).catch(() => {}); }, level(v) { lv = v; setVol(); }, get state() { return { want, now: now && now.n, at: at(), hushed, sting: !!stg, kept: [...buf.keys()], ac: ac && ac.state, vol }; }, toggle() { on = !on; setVol(); return on; }, get on() { return on; },
    join() { tone(660, T(), 0.1, 0.2); tone(990, T() + 0.08, 0.16, 0.2); }, tick() { tone(1200, T(), 0.05, 0.12, 'square'); }, beat(n) { drum(T(), 0.8); tone(330 + n * 70, T(), 0.2, 0.25); }, gong() { gong(); }, look() { const b = buf.get('s_gong'); if (ac && on && b) { const s = ac.createBufferSource(), g = ac.createGain(); g.gain.value = 0.8; s.buffer = b; s.connect(g); g.connect(ac.destination); s.start(); return; } hiss(T(), 0.25, 0.3, 1800); tone(220, T(), 0.45, 0.4, 'sawtooth', 110); }, bad() { tone(300, T(), 0.4, 0.2, 'sawtooth', 90); }, shot() { drum(T(), 0.35); hiss(T(), 0.14, 0.2, 1200); }, weak() { tone(880, T(), 0.12, 0.14); tone(1320, T() + 0.06, 0.16, 0.12); }, roar() { tone(140, T(), 0.9, 0.5, 'sawtooth', 60); hiss(T(), 0.8, 0.25, 500); }, flame() { hiss(T(), 0.9, 0.5, 700, 'lowpass'); }, good() { [523, 659, 784].forEach((f, i) => tone(f, T() + i * 0.09, 0.22, 0.22)); }, win() { gong(); [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, T() + 0.15 + i * 0.13, 0.3, 0.25)); for (let i = 0; i < 14; i++) hiss(T() + 0.3 + Math.random() * 1.8, 0.06, 0.3, 2500); } };
})();
