'use strict';
/* 絨毛運動會 — 靜態網頁 + 權威 WebSocket 伺服器 */
const http = require('http'), fs = require('fs'), path = require('path'), zlib = require('zlib');
const { WebSocketServer } = require('ws');
const { Hub } = require('./room.js');
const PUBLIC = path.join(__dirname, '..', 'public'), PORT = Number(process.env.PORT || 3100);
const hub = new Hub();
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.webp': 'image/webp', '.png': 'image/png', '.mp4': 'video/mp4', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.json': 'application/json' };
const PAGES = { '/': 'index.html', '/screen': 'screen.html', '/p': 'play.html', '/host': 'host.html' };
const cache = new Map();
function file(rel) {
  if (cache.has(rel)) return cache.get(rel);
  const full = path.join(PUBLIC, rel); if (!full.startsWith(PUBLIC + path.sep)) return null;
  let data; try { data = fs.readFileSync(full); } catch (e) { return null; }
  const ext = path.extname(full), f = { data, type: MIME[ext] || 'application/octet-stream', gz: /html|js|css|svg|json/.test(ext) ? zlib.gzipSync(data) : null, live: /html|js|css/.test(ext) };
  if (process.env.NODE_ENV !== 'development') cache.set(rel, f); return f;
}
const server = http.createServer((req, res) => {
  let u; try { u = decodeURIComponent((req.url || '/').split('?')[0]); } catch (e) { res.writeHead(400); return res.end(); }
  if (u === '/api/health') { res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); return res.end(JSON.stringify({ ok: true, rooms: hub.rooms.size })); }
  if (u.includes('\0') || u.includes('..')) { res.writeHead(400); return res.end(); }
  const f = file(PAGES[u.length > 1 ? u.replace(/\/$/, '') : u] || u.slice(1));
  if (!f) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('找不到頁面'); }
  const h = { 'Content-Type': f.type, 'Cache-Control': f.live ? 'no-cache' : 'public, max-age=86400', 'X-Content-Type-Options': 'nosniff' };
  if (f.type === 'video/mp4') { // iPad 的 Safari 要能分段讀影片
    h['Accept-Ranges'] = 'bytes'; const r = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || ''), n = f.data.length;
    if (r && (r[1] || r[2])) { const a = r[1] ? Number(r[1]) : Math.max(0, n - Number(r[2])), b = r[1] && r[2] ? Math.min(Number(r[2]), n - 1) : n - 1; if (a > b || a >= n) { res.writeHead(416, { 'Content-Range': `bytes */${n}` }); return res.end(); } h['Content-Range'] = `bytes ${a}-${b}/${n}`; h['Content-Length'] = b - a + 1; res.writeHead(206, h); return res.end(req.method === 'HEAD' ? undefined : f.data.subarray(a, b + 1)); }
    h['Content-Length'] = n; res.writeHead(200, h); return res.end(req.method === 'HEAD' ? undefined : f.data);
  }
  if (f.gz && /gzip/.test(req.headers['accept-encoding'] || '')) { h['Content-Encoding'] = 'gzip'; res.writeHead(200, h); res.end(f.gz); } else { res.writeHead(200, h); res.end(f.data); }
});
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 16384, perMessageDeflate: false });
class Conn {
  constructor(ws) { this.ws = ws; this.player = null; this.room = null; this.isHost = false; this.budget = 60; this.alive = true; }
  raw(s) { if (this.ws.readyState === 1 && this.ws.bufferedAmount < 262144) this.ws.send(s); }
  send(o) { this.raw(JSON.stringify(o)); }
}
const conns = new Set();
wss.on('connection', (ws) => {
  const c = new Conn(ws); conns.add(c);
  ws.on('message', (data) => {
    c.alive = true; if (--c.budget < 0) return;
    let m; try { m = JSON.parse(data); } catch (e) { return; }
    if (!m || typeof m !== 'object') return;
    try { handle(c, m); } catch (e) { console.error('msg', e); }
  });
  ws.on('close', () => { conns.delete(c); if (c.room) c.room.drop(c); });
  ws.on('error', () => {});
});
function handle(c, m) {
  if (m.t === 'ping') return c.send({ t: 'pong', n: m.n });
  if (m.t === 'host') {
    let r = m.code && hub.get(m.code); if (r && r.hostToken !== m.token) r = null;
    if (!r) { if (m.only) return c.send({ t: 'nohost' }); r = hub.create(); }
    if (!r) return c.send({ t: 'err', msg: '現在派對太多了，請稍後再試' });
    if (c.room) c.room.drop(c); c.room = r; c.isHost = true; r.screens.add(c); c.send({ t: 'hosted', code: r.code, token: r.hostToken }); c.send(r.screenFull('hello')); return;
  }
  if (m.t === 'remote') { // 主持人手機遙控：第一次用大螢幕給的一次性鑰匙，之後用 token 重連
    const r = hub.get(m.code), token = r && r.pairRemote(m); if (!token) return c.send({ t: 'noremote' });
    if (c.room) c.room.drop(c); c.room = r; c.isRemote = true; r.remotes.add(c); c.send({ t: 'remoted', token }); c.send(r.remoteState()); r.full = true; return;
  }
  if (c.isRemote && c.room && m.t === 'h') return c.room.remote(m);
  if (c.isHost && c.room && m.t === 'pair') { c.send({ t: 'pair', key: c.room.newKey() }); return; }
  if (c.isHost && c.room && m.t === 'unpair') return c.room.unpair();
  if (m.t === 'join') {
    const r = hub.get(m.code); if (!r) return c.send({ t: 'noroom' });
    const e = r.join(c, m); if (e.err) c.send({ t: 'err', msg: e.err }); return;
  }
  if (c.isHost && m.t === 'h' && c.room) return c.room.host(m);
  if (c.player && m.t === 'i' && c.room) c.room.input(c.player, m);
}
let last = process.hrtime.bigint();
setInterval(() => { const now = process.hrtime.bigint(), dt = Math.min(0.5, Number(now - last) / 1e9); last = now; for (const c of conns) c.budget = Math.min(60, c.budget + dt * 30); hub.tick(dt); }, 50);
setInterval(() => { for (const c of conns) { if (!c.alive) { c.ws.terminate(); continue; } c.alive = false; } }, 25000);
server.listen(PORT, () => console.log('party on', PORT));
process.on('uncaughtException', (e) => console.error('uncaught', e)); process.on('unhandledRejection', (e) => console.error('unhandled', e));
