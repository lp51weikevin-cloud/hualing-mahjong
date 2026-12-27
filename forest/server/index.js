// 靜態檔案 + 房間轉送。遊戲狀態全在大螢幕，伺服器只負責配對和轉送，不存任何資料。
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const { WebSocketServer } = require('ws');
const PUB = path.join(__dirname, '..', 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.webp': 'image/webp', '.mp3': 'audio/mpeg' };
const rid = (n) => crypto.randomBytes(n).toString('hex');
const rooms = new Map(); // id -> { secret, tokens:{host,rod}, screen, host:Set, rod, seen }

const server = http.createServer((req, res) => {
  let p;
  try { p = decodeURIComponent(req.url.split('?')[0]); } catch { res.writeHead(400).end(); return; }
  if (p === '/api/health') { res.writeHead(200, { 'content-type': 'application/json' }).end('{"ok":true}'); return; }
  if (p === '/') p = '/index.html';
  if (p === '/h' || p === '/f') p = '/phone.html';
  if (p === '/k') p = '/cook.html';
  const f = path.normalize(path.join(PUB, p));
  if (!f.startsWith(PUB + path.sep)) { res.writeHead(403).end(); return; }
  fs.readFile(f, (e, b) => {
    if (e) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('找不到這個頁面'); return; }
    const ext = path.extname(f);
    res.writeHead(200, { 'content-type': TYPES[ext] || 'application/octet-stream', 'cache-control': ext === '.webp' || ext === '.mp3' ? 'public, max-age=86400' : 'no-cache' }).end(b);
  });
});

const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 32 * 1024 });
const send = (ws, m) => { if (ws && ws.readyState === 1) ws.send(typeof m === 'string' ? m : JSON.stringify(m)); };
const peers = (r) => send(r.screen, { t: 'peers', host: r.host.size, rod: !!r.rod });

wss.on('connection', (ws) => {
  ws.alive = true; ws.n = 0;
  ws.on('pong', () => { ws.alive = true; });
  ws.on('error', () => {});
  ws.on('message', (raw) => {
    if (++ws.n > (ws.role === 'screen' ? 600 : 80)) return; // 每秒上限，見下方歸零
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m !== 'object') return;
    if (!ws.room) {
      if (m.t === 'screen') {
        let id = String(m.room || ''), r = rooms.get(id);
        if (!r || r.secret !== m.secret) {
          if (rooms.size >= 500) { ws.close(1013); return; }
          id = rid(5); r = { secret: rid(12), tokens: { host: rid(6), rod: rid(6), cook: rid(6) }, host: new Set(), rod: null, cooks: new Map(), screen: null, seen: Date.now() }; rooms.set(id, r);
        }
        const old = r.screen; r.screen = ws; ws.room = r; ws.role = 'screen';
        if (old && old !== ws) old.close(4001);
        send(ws, { t: 'room', room: id, secret: r.secret, host: r.tokens.host, rod: r.tokens.rod, cook: r.tokens.cook }); peers(r);
        r.cooks.forEach((c, id) => send(ws, { t: 'cook', on: true, id, ...c.info }));
      } else if (m.t === 'join') {
        const r = rooms.get(String(m.room)), role = ['rod', 'cook'].includes(m.role) ? m.role : 'host';
        if (!r || r.tokens[role] !== m.key) { send(ws, { t: 'gone' }); ws.close(4004); return; }
        if (role === 'cook') { // 同一支手機重新連線會沿用原本的位置
          const id = /^[a-z0-9]{8,24}$/.test(m.id) ? m.id : rid(6), old = r.cooks.get(id);
          if (!old && r.cooks.size >= 8) { send(ws, { t: 'full' }); ws.close(4003); return; }
          ws.room = r; ws.role = role; ws.cid = id; const info = { p: Number.isInteger(m.p) ? m.p : null, look: !!m.look }; // look：還在選名字，先不算玩家
          r.cooks.set(id, { ws, info }); if (old) old.ws.close(4002);
          send(ws, { t: 'ok' }); send(r.screen, { t: 'cook', on: true, id, ...info }); return;
        }
        ws.room = r; ws.role = role;
        if (role === 'rod') { const o = r.rod; r.rod = ws; if (o) { send(o, { t: 'replaced' }); o.close(4002); } } else r.host.add(ws);
        send(ws, { t: 'ok' }); send(r.screen, { t: 'hello', role }); peers(r);
      }
      return;
    }
    const r = ws.room; r.seen = Date.now();
    if (ws.role === 'screen') {
      if (ws !== r.screen) return;
      if (m.to === 'host') { const s = JSON.stringify(m.m); r.host.forEach((h) => send(h, s)); } else if (m.to === 'rod') send(r.rod, m.m); else if (m.to === 'cook') { if (m.id === '*') r.cooks.forEach((c) => send(c.ws, m.m)); else send(r.cooks.get(m.id)?.ws, m.m); }
    } else if (ws.role === 'host') { if (m.t === 'act') send(r.screen, { t: 'act', a: m.a, v: m.v }); }
    else if (ws.role === 'cook') { if (m.t === 'c' && r.cooks.get(ws.cid)?.ws === ws) send(r.screen, { t: 'c', id: ws.cid, m: m.m }); }
    else if (ws === r.rod) { if (m.t === 'tilt' || m.t === 'pull') send(r.screen, { t: m.t, x: +m.x || 0, y: +m.y || 0 }); }
  });
  ws.on('close', () => {
    const r = ws.room; if (!r) return;
    if (r.screen === ws) r.screen = null; if (r.rod === ws) r.rod = null; r.host.delete(ws); if (ws.role === 'cook' && r.cooks.get(ws.cid)?.ws === ws) { r.cooks.delete(ws.cid); send(r.screen, { t: 'cook', on: false, id: ws.cid }); } r.seen = Date.now(); peers(r);
  });
});
setInterval(() => wss.clients.forEach((w) => { w.n = 0; }), 1000).unref();
setInterval(() => {
  wss.clients.forEach((w) => { if (!w.alive) { w.terminate(); return; } w.alive = false; w.ping(); });
  for (const [id, r] of rooms) if (!r.screen && !r.host.size && !r.rod && !r.cooks.size && Date.now() - r.seen > 30 * 60e3) rooms.delete(id);
}, 25000).unref();

const port = process.env.PORT || 3000;
server.listen(port, () => console.log('forest-talk on ' + port));
