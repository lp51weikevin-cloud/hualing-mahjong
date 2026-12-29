'use strict';
const TEAMS = [['鈕扣隊', '#e0342b'], ['毛線隊', '#f08a1d'], ['鉛筆隊', '#cfa414'], ['積木隊', '#5fae3a'], ['風箏隊', '#14997e'], ['氣球隊', '#2fa7d8'], ['線軸隊', '#3a62d6'], ['陀螺隊', '#8a4bd0'], ['緞帶隊', '#e0559b'], ['木馬隊', '#8b5a3a']];
const ANIMALS = [['cat', '小貓'], ['rabbit', '兔兔'], ['bear', '小熊'], ['fox', '狐狸'], ['sheep', '綿羊'], ['panda', '熊貓'], ['pig', '小豬'], ['penguin', '企鵝'], ['elephant', '大象'], ['frog', '青蛙']];
const GAME = {
  few: { name: '少數派贏', sub: '跟隊友討論，押人少的那邊', steps: [['討論', '每題 20 秒，跟隊友喊話、套別隊的話'], ['投票', '每個人各投一票，多數決定全隊答案'], ['得分', '選到比較少隊的那邊 +3 分，全隊同票再 +1']] },
  dragon: { name: '一二三，舞龍頭！', sub: '全隊一條龍，一人沒停，全隊後退', time: '90 秒', steps: [['按住', '大熊背對時，全隊按住手機，龍就往前跑'], ['放開', '大熊一回頭，全隊都要馬上放開'], ['小心', '只要一個人沒放，整條龍退 10 步']] },
  nian: { name: '合力打年獸', sub: '全場一起打，中間換一次工作', time: '最長 3 分鐘', steps: [['分工', '裝填往上滑、瞄準左右拖、點火按一下'], ['舉盾', '年獸要噴火時，盾牌手按住擋火'], ['救人', '被燒到了，全隊一起狂點救回來']] },
};
const ORDER = ['few', 'dragon', 'nian'];
const V = '?v=4';
const spr = (a, p) => `/assets/sp/${a}_${p}.webp${V}`;
const pic = (n) => `/assets/${n}.webp${V}`;
// 名字長度用寬度算：中文 1 個字算 2，英文字母算 1（跟伺服器一致）
const wide = (s) => { let w = 0; for (const c of String(s)) w += c.codePointAt(0) < 0x2e80 ? 1 : 2; return w; };
const cutName = (s, max = 20) => { let w = 0, o = ''; for (const c of s) { w += wide(c); if (w > max) break; o += c; } return o; };
/* 名字放不下時：先縮小字，再分兩行，不用「…」截掉。框的寬高固定，字放進去 */
function fitText(e, max, min) {
  const go = (ws, a, b, br = 'normal') => { e.style.whiteSpace = ws; e.style.overflowWrap = br; for (let f = a; f >= b; f -= 0.5) { e.style.fontSize = f + 'px'; if (e.scrollWidth <= e.clientWidth && e.scrollHeight <= e.clientHeight + 1) return true; } return false; };
  const one = max * 0.72; e.style.lineHeight = '1.12'; if (go('nowrap', max, Math.max(min, one))) return; go('normal', max, min) || go('nowrap', one, min) || go('normal', min + 2, 6, 'anywhere');
}
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = (s, r = document) => r.querySelector(s);
const store = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 私密瀏覽 */ } } };
class Net {
  constructor(onOpen, onMsg, onState) { this.o = onOpen; this.m = onMsg; this.s = onState; this.tries = 0; this.dead = false; this.open(); setInterval(() => { this.send({ t: 'ping' }); if (this.ok && Date.now() - this.seen > 22000) this.kill(); }, 8000); document.addEventListener('visibilitychange', () => { if (!document.hidden && !this.ok && !this.dead) { this.tries = 0; clearTimeout(this.re); this.open(); } else if (!document.hidden) this.send({ t: 'ping' }); }); window.addEventListener('online', () => { if (!this.ok && !this.dead) { clearTimeout(this.re); this.open(); } }); }
  open() {
    if (this.ws && this.ws.readyState < 2) return; const ws = this.ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws');
    ws.onopen = () => { if (ws !== this.ws) return; this.ok = true; this.tries = 0; this.seen = Date.now(); this.s(true); this.o(); };
    ws.onmessage = (e) => { if (ws !== this.ws) return; this.seen = Date.now(); let m; try { m = JSON.parse(e.data); } catch (x) { return; } if (m.t !== 'pong') this.m(m); };
    ws.onclose = () => { if (ws === this.ws) this.lost(); };
  }
  kill() { const w = this.ws; this.ws = null; try { w.close(); } catch (e) { /* 已關閉 */ } this.lost(); }
  lost() { this.ok = false; if (this.dead) return; this.s(false); clearTimeout(this.re); this.re = setTimeout(() => this.open(), Math.min(5000, 400 * 2 ** this.tries++)); }
  stop() { this.dead = true; if (this.ws) this.ws.close(); }
  send(o) { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(o)); }
}
let wake = null; async function keepAwake() { try { if (navigator.wakeLock && !document.hidden) wake = await navigator.wakeLock.request('screen'); } catch (e) { /* 不支援 */ } }
document.addEventListener('visibilitychange', () => { if (!document.hidden && wake) keepAwake(); });
