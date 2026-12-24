/* 花綾麻將亂鬥 — static client + authoritative WebSocket server */
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');
const { RoomHub } = require('./gameRoom.js');
const { createHandler } = require('./protocol.js');

const ROOT = path.join(__dirname, '..');
const PUBLIC = path.join(ROOT, 'public');
const PORT = Number(process.env.PORT || 3000);
const hub = new RoomHub();
const handle = createHandler(hub);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.glb': 'model/gltf-binary',
  '.ico': 'image/x-icon',
  '.map': 'application/json',
};

function safeJoin(root, reqPath) {
  let decoded;
  // Scanners send malformed escapes such as "/%"; those must not take the server down.
  try { decoded = decodeURIComponent((reqPath || '/').split('?')[0]); } catch (e) { return null; }
  if (decoded.includes('\0')) return null;
  const clean = path.normalize(decoded).replace(/^(\.\.[/\\])+/, '');
  const full = path.join(root, clean);
  if (full !== root && !full.startsWith(root + path.sep)) return null;
  return full;
}

function sendFile(res, file) {
  fs.readFile(file, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('找不到檔案');
      return;
    }
    const ext = path.extname(file);
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': (ext === '.html' || ext === '.js' || ext === '.css') ? 'no-cache' : 'public, max-age=3600',
    });
    res.end(data);
  });
}

const server = http.createServer((req, res) => {
  const url = req.url || '/';
  if (url.startsWith('/api/health')) {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ ok: true, rooms: hub.rooms.size }));
    return;
  }
  if (url.startsWith('/vendor/three/')) {
    const rel = url.slice('/vendor/three/'.length).split('?')[0];
    const file = safeJoin(path.join(ROOT, 'node_modules', 'three'), '/' + rel);
    if (!file) { res.writeHead(403); res.end(); return; }
    sendFile(res, file);
    return;
  }
  if (url.startsWith('/src/engine.js')) {
    sendFile(res, path.join(ROOT, 'src', 'engine.js'));
    return;
  }
  let filePath = url.split('?')[0];
  if (filePath === '/') filePath = '/index.html';
  const file = safeJoin(PUBLIC, filePath);
  if (!file) { res.writeHead(403); res.end(); return; }
  fs.stat(file, (err, st) => {
    if (!err && st.isFile()) sendFile(res, file);
    else sendFile(res, path.join(PUBLIC, 'index.html'));
  });
});

const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 64 * 1024 });

function reply(ws, msg) {
  if (ws.readyState === 1) ws.send(JSON.stringify(msg));
}

wss.on('connection', (ws) => {
  ws.isAlive = true;
  ws.missedPongs = 0;
  ws.on('error', () => {});
  ws.on('pong', () => { ws.isAlive = true; ws.missedPongs = 0; });

  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(String(raw)); } catch (e) { return; }
    if (!msg || typeof msg.t !== 'string') return;
    try { handle(ws, msg); } catch (err) {
      console.error('handle', err);
      reply(ws, { t: 'error', error: '伺服器忙碌，請再試一次' });
    }
  });

  ws.on('close', () => {
    const room = ws.roomCode && hub.get(ws.roomCode);
    if (room) room.disconnect(ws);
  });
});

const heartbeat = setInterval(() => {
  wss.clients.forEach((ws) => {
    if (!ws.isAlive) {
      ws.missedPongs = (ws.missedPongs || 0) + 1;
      if (ws.missedPongs >= 3) { try { ws.terminate(); } catch (e) {} return; }
    } else ws.missedPongs = 0;
    ws.isAlive = false;
    try { ws.ping(); } catch (e) {}
  });
}, 15000);

const sweeper = setInterval(() => hub.sweep(), 60000);

server.listen(PORT, '0.0.0.0', () => {
  console.log('花綾麻將亂鬥 listening on ' + PORT);
});

function shutdown() {
  clearInterval(heartbeat);
  clearInterval(sweeper);
  server.close();
  process.exit(0);
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

module.exports = { server, hub };
