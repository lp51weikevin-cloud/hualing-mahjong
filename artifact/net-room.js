/* GameNet for the hosted page: the room owner's device runs the real server code
 * (server/protocol.js + gameRoom.js); everyone else reaches it through claude.use("room").
 *
 * Host -> guest: sealed packets on topic "p" (numbered, re-sent until acknowledged),
 *                brawl snapshots on topic "b" (public, newest wins).
 * Guest -> host: presence, which any admitted viewer may set: key, queued commands, ack, joystick.
 * Hands are private: every guest has an AES-GCM key agreed by ECDH with the host. */
window.GameNet = (function () {
  'use strict';
  const SAVE = 'hlmj.host';
  const SAVE_TTL = 12 * 3600 * 1000;
  const FLUSH_MS = 100, BRAWL_MS = 80, RESEND_MS = 450, MAX_UNACKED = 12, PIECE = 3300;
  const handlers = {};
  let mode = 'idle';      // idle | host | guest
  let hub = null, handle = null, localWs = null, solo = false;
  let link = null;        // active network side: { close() }
  let guest = null;
  const te = new TextEncoder(), td = new TextDecoder();

  function on(type, fn) { handlers[type] = fn; }
  function emit(msg) {
    const fn = handlers[msg.t];
    if (fn) fn(msg);
    if (handlers['*'] && fn !== handlers['*']) handlers['*'](msg);
  }
  function banner(show) { const el = document.getElementById('connBanner'); if (el) el.hidden = !show; }
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
    del(k) { try { localStorage.removeItem(k); } catch (e) {} },
  };

  /* ---------- bytes ---------- */
  function b64(u8) { let s = ''; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192)); return btoa(s); }
  function unb64(s) { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
  async function pipe(u8, stream) { return new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(stream)).arrayBuffer()); }
  async function pack(obj, replacer) {
    const raw = te.encode(JSON.stringify(obj, replacer));
    let body = raw, flag = 0;
    if (window.CompressionStream) { try { body = await pipe(raw, new CompressionStream('deflate')); flag = 1; } catch (e) { body = raw; } }
    const out = new Uint8Array(body.length + 1); out[0] = flag; out.set(body, 1);
    return out;
  }
  // Everything from another device is data, never markup.
  function clean(k, v) { return typeof v === 'string' ? v.replace(/[<>]/g, '') : v; }
  async function unpack(u8) {
    let body = u8.subarray(1);
    if (u8[0] === 1) body = await pipe(body, new DecompressionStream('deflate'));
    return JSON.parse(td.decode(body), clean);
  }
  const newKeys = () => crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveKey']);
  const pubOf = async (kp) => b64(new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey)));
  async function agree(kp, pub) {
    const other = await crypto.subtle.importKey('raw', unb64(pub), { name: 'ECDH', namedCurve: 'P-256' }, false, []);
    return crypto.subtle.deriveKey({ name: 'ECDH', public: other }, kp.privateKey, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  async function seal(key, obj) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, await pack(obj)));
    const out = new Uint8Array(12 + ct.length); out.set(iv); out.set(ct, 12);
    return b64(out);
  }
  async function open(key, s) {
    const u = unb64(s);
    return unpack(new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.subarray(0, 12) }, key, u.subarray(12))));
  }

  /* ---------- lobby channel ---------- */
  let roomNs = null;
  function useRoom() {
    if (!roomNs) {
      roomNs = (async () => {
        if (!window.claude || !claude.use || !crypto.subtle) return null;
        return Promise.race([claude.use('room'), new Promise((r) => setTimeout(() => r(null), 12000))]);
      })().catch(() => null).then((ns) => { if (!ns) roomNs = null; return ns; });
    }
    return roomNs;
  }
  async function joinChannel(code) {
    const ns = await useRoom();
    if (!ns) throw new Error('offline');
    return ns.join('hlmj-' + String(code).toLowerCase());
  }

  /* ---------- host ---------- */
  let saveTimer = 0;
  function saveSoon() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      const room = localWs && hub && hub.get(localWs.roomCode);
      if (!room || room.mode !== 'table') return;
      store.set(SAVE, JSON.stringify({ at: Date.now(), solo, code: room.code, room: room.serialize() }));
    }, 300);
  }
  function readSave(code) {
    try {
      const s = JSON.parse(store.get(SAVE) || 'null');
      if (s && s.code === code && Date.now() - s.at < SAVE_TTL) return s;
    } catch (e) {}
    return null;
  }
  function makeHub() {
    hub = new GameServer.RoomHub();
    handle = GameServer.createHandler(hub);
    localWs = { readyState: 1, send(s) { const m = JSON.parse(s); Promise.resolve().then(() => { emit(m); if (m.t === 'state' || m.t === 'lobby') saveSoon(); }); }, close() {} };
    mode = 'host';
  }
  function localSend(msg) {
    try { handle(localWs, msg); } catch (e) { console.error(e); emit({ t: 'error', error: '遊戲忙碌，請再試一次' }); }
  }

  async function openHost(code) {
    const R = await joinChannel(code);
    const kp = await newKeys(), pub = await pubOf(kp);
    const guests = new Map();
    let brawlStr = '', brawl = null, brawlEvents = [], dead = false, warned = false;

    function emitSafe(topic, data) {
      R.emit(topic, data).catch((e) => {
        if (e && e.code === 'not_permitted' && !warned) { warned = true; emit({ t: 'error', error: '你的權限不能開房，請用遊戲擁有者的裝置開房。' }); }
      });
    }

    function addGuest(peer) {
      const g = { peer, key: null, k: '', out: [], sq: 0, un: [], lastCmd: 0, ackDirty: false, ackAt: 0, lastState: null, j: null, chain: Promise.resolve(), gone: false };
      g.ws = {
        readyState: 1,
        close() {},
        send(str) {
          if (g.gone) return;
          const m = JSON.parse(str);
          if (m.t === 'brawl') {
            if (str === brawlStr) return;   // same tick, already queued for everyone
            brawlStr = str; brawl = m.brawl;
            brawlEvents.push.apply(brawlEvents, m.brawl.events || []);
            return;
          }
          if (m.t === 'state' || m.t === 'lobby') { g.out = g.out.filter((x) => x.t !== m.t); g.lastState = m; }
          g.out.push(m);
        },
      };
      guests.set(peer, g);
      return g;
    }

    function readGuest(p) {
      const d = p.presence || {};
      if (typeof d.k !== 'string' || d.h) return;
      let g = guests.get(p.peer);
      if (g && g.k && g.k !== d.k) {          // same page, new attempt: nothing carries over
        if (!g.gone) { g.gone = true; const room = hub.get(code); if (room) room.disconnect(g.ws); }
        g = null;
      }
      if (!g) g = addGuest(p.peer);
      if (!g.k) { g.k = d.k; g.ready = agree(kp, d.k).then((key) => { g.key = key; }); }
      if (g.gone) {
        g.gone = false;
        if (g.ws.token) g.chain = g.chain.then(() => run(g, { t: 'reconnect', code, token: g.ws.token }));
      }
      if (d.hk !== pub.slice(0, 16)) return;   // still talking to an earlier session of this host
      g.un = g.un.filter((u) => u.q > (d.a | 0));
      g.j = Array.isArray(d.j) ? d.j : null;
      const cmds = Array.isArray(d.m) ? d.m : [];
      g.chain = g.chain.then(async () => {
        await g.ready;
        for (const c of cmds) {
          if (!Array.isArray(c) || !(c[0] > g.lastCmd)) continue;
          const msg = await open(g.key, c[1]);
          g.lastCmd = c[0]; g.ackDirty = true;
          if (/^(create|createTv|solo)$/.test(msg.t)) continue;
          if (msg.code != null && String(msg.code).toUpperCase() !== code) continue;
          run(g, msg);
        }
      }).catch((e) => console.warn('guest', e));
    }
    function run(g, msg) { try { handle(g.ws, msg); } catch (e) { console.error(e); } }

    async function sendPacket(g, pkt) {
      const s = await seal(g.key, pkt);
      const id = Math.random().toString(36).slice(2, 8), n = Math.ceil(s.length / PIECE);
      for (let i = 0; i < n; i++) emitSafe('p', { to: g.peer, id, i, n, s: s.slice(i * PIECE, (i + 1) * PIECE) });
    }

    const flush = setInterval(() => {
      if (!R.connected()) return;
      const now = Date.now(), room = hub.get(code);
      guests.forEach((g) => {
        if (g.gone || !g.key) return;
        if (g.j && room && room.mode === 'brawl' && g.ws.seat != null) room.brawlInput(g.ws.seat, { dx: g.j[0], dy: g.j[1] });
        if (g.un.length > MAX_UNACKED) {      // far behind: start again from the newest picture
          g.un = [];
          const pkt = { q: ++g.sq, r: 1, c: g.lastCmd, m: g.lastState ? [g.lastState] : [] };
          g.un.push({ q: g.sq, pkt, at: now }); sendPacket(g, pkt);
        }
        if (g.out.length || (g.ackDirty && now - g.ackAt > 200)) {
          const pkt = { q: ++g.sq, c: g.lastCmd, m: g.out };
          g.out = []; g.ackDirty = false; g.ackAt = now;
          g.un.push({ q: pkt.q, pkt, at: now }); sendPacket(g, pkt);
        } else {
          const u = g.un.find((x) => now - x.at > RESEND_MS);
          if (u) { u.at = now; sendPacket(g, Object.assign({}, u.pkt, { c: g.lastCmd })); }
        }
      });
    }, FLUSH_MS);
    const brawlTick = setInterval(async () => {
      if (!brawl) return;
      const snap = Object.assign({}, brawl, { events: brawlEvents });
      brawl = null; brawlEvents = [];
      const u = await pack(snap, (k, v) => (typeof v === 'number' ? Math.round(v * 1000) / 1000 : v));
      const s = b64(u);
      if (s.length < 3900) emitSafe('b', { z: s });
    }, BRAWL_MS);

    const off = R.onPeers((ch) => {
      ch.left.forEach((p) => {
        const g = guests.get(p.peer);
        if (!g || g.gone) return;
        g.gone = true; g.out = []; g.j = null;
        const room = hub.get(code);
        if (room) room.disconnect(g.ws);
      });
      ch.joined.concat(ch.updated).forEach((p) => { if (!p.sameTab) readGuest(p); });
    }, () => { if (!dead) emit({ t: 'note', text: '線上連線已中斷' }); });
    await R.presence({ h: 1, k: pub });
    return { close() { dead = true; clearInterval(flush); clearInterval(brawlTick); off(); R.leave(); } };
  }

  async function startLocal(msg) {
    leave(true);
    if (msg.t !== 'solo') {
      if (!(await useRoom())) { emit({ t: 'error', error: '這個畫面目前不能連線。請登入 Claude 後重新整理，或先用「單人試玩」。' }); return; }
    }
    solo = msg.t === 'solo';
    makeHub();
    localSend(msg);
    if (!solo) goOnline(localWs.roomCode);
  }
  function goOnline(code) {
    openHost(code).then((l) => { if (mode === 'host' && localWs.roomCode === code) link = l; else l.close(); })
      .catch((e) => { console.warn(e); emit({ t: 'error', error: '房間開好了，但線上連線失敗。請重新整理再試。' }); });
  }

  /* ---------- guest ---------- */
  async function startGuest(first) {
    leave(true);
    mode = 'guest';
    const G = guest = { code: String(first.code || '').toUpperCase(), cmds: [], n: 0, host: null, key: null, hk: '', ack: 0, held: new Map(), parts: new Map(), token: null, tableMode: '', j: [0, 0], closed: false, chain: Promise.resolve(), sealing: Promise.resolve() };
    G.first = first;
    let R, kp;
    try { R = await joinChannel(G.code); kp = await newKeys(); }
    catch (e) {
      if (guest !== G) return;
      emit({ t: 'error', error: '連不上線上房間。請先登入 Claude，並確認對方已邀請你。' });
      leave(true); return;
    }
    if (guest !== G) { R.leave(); return; }
    const pub = await pubOf(kp);
    G.push = () => { if (!G.closed) R.presence({ k: pub, hk: G.hk, a: G.ack, m: G.cmds.map((c) => [c[0], c[1]]), j: G.j }).catch(() => {}); };
    let lostTimer = 0;
    const giveUp = setTimeout(() => {
      if (guest === G && !G.key) { emit({ t: 'error', error: '找不到這個房間。請確認房號，房主的遊戲畫面也要開著。' }); leave(true); }
    }, 9000);

    async function meet(p) {
      const k = p.presence.k;
      if (G.host === p.peer && G.k === k) return;
      const again = !!G.k;
      G.host = p.peer; G.k = k; G.hk = k.slice(0, 16);
      const key = await agree(kp, k);
      if (G.k !== k) return;
      G.key = key; G.ack = 0; G.held.clear(); G.parts.clear(); G.cmds = [];
      clearTimeout(giveUp);
      if (again && G.token) G.send({ t: 'reconnect', code: G.code, token: G.token });
      else if (!again) { G.send(G.first); (G.wait || []).splice(0).forEach(G.send); }
      banner(false);
    }
    G.send = (msg) => {
      if (!G.key) { (G.wait = G.wait || []).push(msg); return; }
      const id = ++G.n, key = G.key;
      G.sealing = G.sealing.then(async () => {
        const s = await seal(key, msg);
        if (G.key !== key) return;
        G.cmds.push([id, s]);
        G.push();
      }).catch((e) => console.warn(e));
    };
    function take(pkt) {
      if (pkt.r) { G.held.clear(); G.ack = pkt.q - 1; }
      if (pkt.q <= G.ack) { G.push(); return; }
      G.held.set(pkt.q, pkt);
      while (G.held.has(G.ack + 1)) {
        const x = G.held.get(G.ack + 1);
        G.held.delete(++G.ack);
        G.cmds = G.cmds.filter((c) => c[0] > x.c);
        x.m.forEach((m) => {
          if (m.t === 'seated' || m.t === 'tvSeated') G.token = m.token;
          if (m.t === 'state') G.tableMode = m.mode;
          try { emit(m); } catch (e) { console.error(e); }
        });
      }
      G.push();
    }
    G.offs = [
      R.on('p', (m) => {
        const d = m.data;
        if (!d || m.peer !== G.host || !G.me || d.to !== G.me || typeof d.s !== 'string') return;
        let part = G.parts.get(d.id);
        if (!part) { part = { n: d.n | 0, a: [] }; G.parts.set(d.id, part); if (G.parts.size > 20) G.parts.delete(G.parts.keys().next().value); }
        part.a[d.i | 0] = d.s;
        if (part.a.filter(Boolean).length < part.n) return;
        G.parts.delete(d.id);
        const key = G.key;
        G.chain = G.chain.then(async () => { const pkt = await open(key, part.a.join('')); if (key === G.key) take(pkt); }).catch(() => {});
      }),
      R.on('b', (m) => {
        if (m.peer !== G.host || G.tableMode !== 'brawl' || !m.data) return;
        G.chain = G.chain.then(async () => { const brawl = await unpack(unb64(m.data.z)); if (G.tableMode === 'brawl') emit({ t: 'brawl', brawl }); }).catch(() => {});
      }),
      R.onPeers((ch) => {
        const me = ch.peers.find((p) => p.sameTab);
        if (me) G.me = me.peer;
        const hosts = ch.peers.filter((p) => !p.sameTab && p.presence && p.presence.h === 1 && typeof p.presence.k === 'string');
        // Stay with the current host; follow it when its page was reloaded.
        const h = hosts.find((p) => p.peer === G.host) || hosts[0];
        if (h) { clearTimeout(lostTimer); lostTimer = 0; banner(false); meet(h).catch((e) => console.warn(e)); }
        else if (G.key && !lostTimer) lostTimer = setTimeout(() => banner(true), 2000);
      }, () => banner(true)),
      () => { clearTimeout(giveUp); clearTimeout(lostTimer); },
    ];
    G.R = R;
    G.push();
  }

  /* ---------- API ---------- */
  function send(msg) {
    if (msg.t === 'solo' || msg.t === 'create' || msg.t === 'createTv') { startLocal(msg); return; }
    if (msg.t === 'reconnect') {
      const s = readSave(msg.code);
      if (s) {
        try {
          solo = s.solo; makeHub();
          const room = GameServer.Room.restore(s.room);
          hub.rooms.set(room.code, room);
          localSend(msg);
          if (localWs.roomCode) { if (!solo) goOnline(room.code); return; }
        } catch (e) { console.warn('restore', e); }
        store.del(SAVE); mode = 'idle';
      }
      startGuest(msg); return;
    }
    if (msg.t === 'join' || msg.t === 'watch') { startGuest(msg); return; }
    if (mode === 'host') { localSend(msg); return; }
    if (mode === 'guest' && guest && guest.send) {
      if (msg.t === 'brawlInput' && !msg.punch && !msg.grab) {
        const j = [Math.round((msg.dx || 0) * 100) / 100, Math.round((msg.dy || 0) * 100) / 100];
        if (j[0] !== guest.j[0] || j[1] !== guest.j[1]) { guest.j = j; guest.push(); }
        return;
      }
      guest.send(msg);
    }
  }
  function leave(quiet) {
    if (link) { link.close(); link = null; }
    if (hub) { hub.rooms.forEach((r) => r.clearTimers()); hub = null; localWs = null; clearTimeout(saveTimer); }
    if (guest) { guest.closed = true; (guest.offs || []).forEach((f) => f()); if (guest.R) guest.R.leave(); guest = null; }
    if (!quiet) store.del(SAVE);
    mode = 'idle';
    banner(false);
  }
  function connect() { banner(false); useRoom(); Promise.resolve().then(() => emit({ t: 'open' })); }

  return { connect, send, on, emit, leave: () => leave(false), mode: () => mode };
})();
