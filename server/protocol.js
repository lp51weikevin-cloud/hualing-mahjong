/* Lobby + game protocol, shared by the Node server and the in-page host. */
'use strict';

function createHandler(hub) {
  function reply(ws, msg) {
    if (ws.readyState === 1) ws.send(JSON.stringify(msg));
  }

  function handle(ws, msg) {
    if (msg.t === 'ping') { reply(ws, { t: 'pong' }); return; }

    if (msg.t === 'create') {
      const room = hub.create({ pin: msg.pin || '' });
      const seat = room.sit(ws, msg.nickname, 0, null);
      reply(ws, { t: 'seated', code: room.code, seat: seat.seat, token: seat.token, host: true });
      room.broadcastLobby();
      room.audioPolicy();
      return;
    }

    if (msg.t === 'createTv') {
      const room = hub.create({ pin: msg.pin || '', tvMode: true });
      const spec = room.addSpectator(ws, msg.nickname || '電視');
      reply(ws, { t: 'tvSeated', code: room.code, token: spec.token, host: true, role: 'tv' });
      room.broadcastLobby();
      return;
    }

    if (msg.t === 'solo') {
      const room = hub.create({ pin: '' });
      const seat = room.sit(ws, msg.nickname || '花貓', 0, null);
      reply(ws, { t: 'seated', code: room.code, seat: seat.seat, token: seat.token, host: true });
      room.startGame(ws);
      return;
    }

    if (msg.t === 'watch') {
      const room = hub.get(msg.code);
      if (!room) { reply(ws, { t: 'error', error: '找不到這個房間' }); return; }
      if (!hub.checkPin(room, msg.pin || '')) {
        reply(ws, { t: 'error', error: '房間密碼不對' });
        return;
      }
      const spec = room.addSpectator(ws, msg.nickname || '電視', msg.token || null);
      if (!spec) { reply(ws, { t: 'error', error: '電視畫面名額滿了' }); return; }
      reply(ws, { t: 'tvSeated', code: room.code, token: spec.token, host: room.tvMode, role: 'tv', reclaimed: !!msg.token });
      if (room.started) room.pushState();
      else room.broadcastLobby();
      return;
    }

    if (msg.t === 'join' || msg.t === 'reconnect') {
      const room = hub.get(msg.code);
      if (!room) { reply(ws, { t: 'error', error: '找不到這個房間' }); return; }
      if (msg.t === 'join' && !hub.checkPin(room, msg.pin || '')) {
        reply(ws, { t: 'error', error: '房間密碼不對' });
        return;
      }
      if (msg.t === 'reconnect') {
        const spec = room.spectatorByToken(msg.token);
        if (spec) {
          room.addSpectator(ws, spec.nickname, spec.token);
          reply(ws, { t: 'tvSeated', code: room.code, token: spec.token, host: room.tvMode, role: 'tv', reclaimed: true });
          if (room.started) room.pushState();
          else room.broadcastLobby();
          return;
        }
        const existing = room.seatByToken(msg.token);
        if (!existing) { reply(ws, { t: 'error', error: '重新連線失敗，請再加入一次' }); return; }
        room.bind(existing, ws, existing.nickname);
        reply(ws, {
          t: 'seated', code: room.code, seat: existing.seat, token: existing.token,
          host: existing.token === room.hostToken, reclaimed: true,
        });
        if (room.started) {
          room.pushState();
          if (room.mode === 'table') room.pump();
        } else room.broadcastLobby();
        room.audioPolicy();
        return;
      }
      if (room.started) {
        const existing = msg.token ? room.seatByToken(msg.token) : null;
        if (existing) {
          room.bind(existing, ws, existing.nickname);
          reply(ws, { t: 'seated', code: room.code, seat: existing.seat, token: existing.token, host: existing.token === room.hostToken, reclaimed: true });
          room.pushState();
          if (room.mode === 'table') room.pump();
          return;
        }
        reply(ws, { t: 'error', error: '這局已經開始，請用原本的裝置回來' });
        return;
      }
      const seat = room.sit(ws, msg.nickname, msg.seat, msg.token);
      if (!seat) { reply(ws, { t: 'error', error: '房間滿了' }); return; }
      reply(ws, { t: 'seated', code: room.code, seat: seat.seat, token: seat.token, host: seat.token === room.hostToken });
      room.broadcastLobby();
      room.audioPolicy();
      return;
    }

    const room = ws.roomCode && hub.get(ws.roomCode);
    if (room && ws.role === 'tv') {
      if (msg.t === 'start') {
        const r = room.startGame(ws);
        if (!r.ok) reply(ws, { t: 'error', error: r.error });
        return;
      }
      if (msg.t === 'sitBack') {
        const r = room.sitBack(null, ws);
        if (r && !r.ok) reply(ws, { t: 'error', error: r.error });
        return;
      }
      if (msg.t === 'nextHand') { room.nextHand(-1); return; }
      return;
    }
    if (!room || ws.seat == null) { reply(ws, { t: 'error', error: '尚未加入房間' }); return; }
    const seat = ws.seat;

    if (msg.t === 'sit') { room.chooseSeat(ws, msg.seat | 0); return; }
    if (msg.t === 'start') {
      const r = room.startGame(ws);
      if (!r.ok) reply(ws, { t: 'error', error: r.error });
      return;
    }
    if (msg.t === 'discard') { room.discard(seat, msg.tile | 0); return; }
    if (msg.t === 'claim') { room.claim(seat, msg.action || { type: 'pass' }); return; }
    if (msg.t === 'kong') { room.kong(seat, msg.action); return; }
    if (msg.t === 'ting') { room.setTing(seat, msg.tile); return; }
    if (msg.t === 'tsumo') { room.tsumo(seat); return; }
    if (msg.t === 'peek') { room.peek(seat, msg.target | 0); return; }
    if (msg.t === 'throw') { room.throwTile(seat, msg.target | 0, msg.tile | 0); return; }
    if (msg.t === 'flip') { room.flip(seat, msg.line); return; }
    if (msg.t === 'sitBack') {
      const r = room.sitBack(seat, ws);
      if (r && !r.ok) reply(ws, { t: 'error', error: r.error });
      return;
    }
    if (msg.t === 'nextHand') { room.nextHand(seat); return; }
    if (msg.t === 'brawlInput') { room.brawlInput(seat, msg); return; }
    if (msg.t === 'test') { room.debug(seat, msg); return; }
  }

  return handle;
}

module.exports = { createHandler };
