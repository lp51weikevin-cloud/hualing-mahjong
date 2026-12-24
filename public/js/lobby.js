window.LobbyApp = (function () {
  'use strict';
  const STORE = 'hlmj.session';
  let session = null;
  let lobby = null;
  let bootedGame = false;

  const $ = (id) => document.getElementById(id);

  // The hosted page (artifact/) supplies its own link format; the Node version uses ?room=.
  const Platform = window.GamePlatform || {
    joinUrl(code) {
      const url = new URL(location.href);
      url.searchParams.set('room', code);
      url.hash = '';
      return url.toString();
    },
    roomFromUrl: () => new URLSearchParams(location.search).get('room'),
    rememberRoom(code) {
      const url = new URL(location.href);
      if (code) url.searchParams.set('room', code);
      history.replaceState(null, '', url.pathname + url.search);
    },
    restart() { location.href = location.pathname; },
  };

  function saveSession( partial ) {
    session = Object.assign({}, session || {}, partial);
    const data = JSON.stringify({
      roomCode: session.roomCode,
      token: session.token,
      seat: session.seat,
      nickname: session.nickname,
      role: session.role || 'player',
    });
    try { localStorage.setItem(STORE, data); } catch (e) {}
    Platform.rememberRoom(session.roomCode);
  }

  function loadSession() {
    try { return JSON.parse(localStorage.getItem(STORE) || 'null'); } catch (e) { return null; }
  }

  function nick() {
    return ($('nickInput').value || '').trim() || '玩家';
  }

  function showError(msg) {
    $('lobbyError').textContent = msg || '';
    $('roomError').textContent = msg || '';
  }

  function joinUrl(code) {
    return Platform.joinUrl(code);
  }

  function drawQr(code) {
    const box = $('qrBox');
    box.innerHTML = '';
    if (!window.qrcode) { box.textContent = 'QR 產生失敗'; return; }
    const qr = qrcode(0, 'M');
    qr.addData(joinUrl(code));
    qr.make();
    box.innerHTML = qr.createImgTag(5, 8);
    $('joinUrlLabel').textContent = joinUrl(code);
    $('roomCodeLabel').textContent = code;
  }

  function renderLobby(msg) {
    lobby = msg;
    $('lobbyHome').hidden = true;
    $('lobbyRoom').hidden = false;
    $('lobby').hidden = false;
    const tv = session && session.role === 'tv';
    $('lobbyRoom').classList.toggle('tv-mode', !!tv);
    document.querySelector('#lobbyRoom .lobby-brand').textContent = tv ? '電視公共畫面' : '房間大廳';
    drawQr(msg.code);
    const list = $('seatList');
    list.innerHTML = '';
    msg.seats.forEach((s) => {
      const btn = document.createElement('button');
      btn.className = 'seat' + (!tv && session && session.seat === s.seat ? ' mine' : '');
      btn.dataset.seat = String(s.seat);
      const who = s.occupied ? (s.nickname || '玩家') : '空位 · 開局後由電腦加入';
      btn.innerHTML = '<span>' + s.charName + '</span><small>' + who + (s.youHost ? ' · 房主' : '') + '</small>';
      if (!tv) btn.addEventListener('click', () => GameNet.send({ t: 'sit', seat: s.seat }));
      list.appendChild(btn);
    });
    $('btnStart').hidden = !msg.youCanStart;
    $('roomHint').textContent = tv
      ? '請家人掃描 QR Code，用自己的手機或 iPad 入座。電視不佔座位。'
      : '點空位入座。開局後，沒人坐的位子由電腦補上。';
  }

  let wakeLock = null;
  async function keepAwake() {
    if (!session || (session.role !== 'tv' && !Platform.keepHostAwake) || !navigator.wakeLock) return;
    try { wakeLock = await navigator.wakeLock.request('screen'); } catch (e) {}
  }

  function applyAudioPolicy(tvPresent) {
    const muteBtn = $('btnMute');
    if (session && session.role === 'tv') {
      GameAudio.setMuted(false);
      if (muteBtn) muteBtn.textContent = '🔊';
      return;
    }
    if (tvPresent && !window.__userUnmuted) {
      GameAudio.setMuted(true);
      if (muteBtn) muteBtn.textContent = '🔇';
    } else if (!tvPresent && !window.__userUnmuted && GameAudio.isMuted()) {
      GameAudio.setMuted(false);
      if (muteBtn) muteBtn.textContent = '🔊';
    }
  }

  function enterGame() {
    if (window.GameViewport) GameViewport.lock();
    $('lobby').hidden = true;
    $('playUi').hidden = false;
    document.body.classList.toggle('spectator', !!(session && session.role === 'tv'));
    window.scrollTo(0, 0);
    if (window.GameApp && GameApp.realignSoon) GameApp.realignSoon();
    else if (window.GameApp && GameApp.realignView) GameApp.realignView();
    if (!bootedGame) {
      bootedGame = true;
      GameApp.boot();
    }
  }

  function onMessage(msg) {
    if (msg.t === 'open') {
      const saved = loadSession();
      const roomQ = Platform.roomFromUrl();
      if (saved && saved.token && saved.roomCode && (!roomQ || roomQ.toUpperCase() === saved.roomCode)) {
        session = saved;
        showError(saved.role === 'tv' ? '正在回到電視畫面…' : '正在回到原本的座位…');
        GameNet.send({ t: 'reconnect', code: saved.roomCode, token: saved.token });
        if (saved.role === 'tv') keepAwake();
      }
      return;
    }
    if (msg.t === 'error') { showError(msg.error); return; }
    if (msg.t === 'seated') {
      saveSession({ roomCode: msg.code, token: msg.token, seat: msg.seat, nickname: nick(), role: 'player' });
      if (msg.host) keepAwake();
      showError('');
      return;
    }
    if (msg.t === 'tvSeated') {
      saveSession({ roomCode: msg.code, token: msg.token, seat: null, nickname: nick() || '電視', role: 'tv' });
      document.body.classList.add('spectator');
      GameAudio.setMuted(false);
      keepAwake();
      showError('');
      return;
    }
    if (msg.t === 'audioPolicy') { applyAudioPolicy(!!msg.tvPresent); return; }
    if (msg.t === 'peekShow') {
      const text = msg.caught
        ? (msg.fromName + ' 偷看被 ' + msg.targetName + ' 抓到了！')
        : (msg.fromName + ' 偷偷看了 ' + msg.targetName + ' 一下…');
      if (window.GameApp) {
        GameApp.toast(text, 3200);
        if (GameApp.bubbleForSeat) GameApp.bubbleForSeat(msg.from, msg.caught ? '被抓到了！' : '偷看一下…');
        if (msg.caught && GameApp.bubbleForSeat) GameApp.bubbleForSeat(msg.target, '抓到了！');
        if (msg.caught && window.GameDirector) GameDirector.closeUp({ seat: msg.target, label: '抓到了！', duration: 1800 });
        if (msg.caught && GameApp.reactHit) GameApp.reactHit(msg.from);
      }
      if (window.GameAudio) {
        GameAudio.peek();
        if (msg.caught) GameAudio.caught();
      }
      return;
    }
    if (msg.t === 'lobby') { renderLobby(msg); return; }
    if (msg.t === 'state') {
      enterGame();
      if (msg.tvPresent != null) applyAudioPolicy(!!msg.tvPresent);
      window.__lastState = msg;
      if (msg.mode !== 'brawl' && window.GameBrawl && GameBrawl.isActive()) GameApp.leaveBrawl();
      const apply = () => {
        try { GameApp.applyState(window.__lastState || msg); }
        catch (err) { console.error(err); showError('牌桌畫面更新失敗'); }
      };
      if (window.GameApp) GameApp.boot().then(apply).catch((err) => {
        console.error(err);
        showError('牌桌載入失敗，請重新整理');
      });
      else window.__pendingState = msg;
      return;
    }
    if (msg.t === 'brawl') {
      const go = () => {
        if (!GameBrawl.isActive() && msg.brawl) GameApp.enterBrawl(msg.brawl);
        else GameBrawl.applySnapshot(msg.brawl);
        if (window.__mj) {
          window.__mj.brawlActive = GameBrawl.isActive();
          window.__mj.brawlStage = GameBrawl.getStage();
        }
      };
      if (window.GameApp) GameApp.boot().then(go).catch((err) => console.error(err));
      return;
    }
    if (msg.t === 'brawlStart') {
      if (window.GameDirector && session && session.role === 'tv' && msg.trigger != null) {
        GameDirector.closeUp({ seat: msg.trigger, brawl: true, label: '掀桌！', duration: 1800 });
      }
      return;
    }
    if (msg.t === 'brawlEnd') {
      GameApp.leaveBrawl();
      const mine = (msg.summary || []).find((s) => session && s.seat === session.seat);
      if (mine) GameApp.toast('回到牌桌 · ' + ['健康', '輕傷', '中傷', '重傷'][mine.injury]);
      return;
    }
    if (msg.t === 'peek') { GameApp.showPeek(msg); return; }
    if (msg.t === 'caught') { GameApp.toast((msg.name || '對手') + ' 發現你在偷看！'); GameAudio.caught(); return; }
    if (msg.t === 'throwFx') { GameApp.playThrow(msg.from, msg.to, msg.tile); return; }
    if (msg.t === 'note') { GameApp.toast(msg.text); return; }
  }

  function boot() {
    GameNet.on('*', onMessage);
    GameNet.connect();

    const saved = loadSession();
    if (saved && saved.nickname) $('nickInput').value = saved.nickname;
    const roomQ = Platform.roomFromUrl();
    if (roomQ) {
      $('joinRow').hidden = false;
      $('joinCode').value = roomQ.toUpperCase();
    }

    $('btnCreate').addEventListener('click', () => {
      $('createPinRow').hidden = false; $('joinRow').hidden = true;
      $('btnCreateGo').hidden = false; $('btnCreateTvGo').hidden = true;
    });
    $('btnCreateTv').addEventListener('click', () => {
      $('createPinRow').hidden = false; $('joinRow').hidden = true;
      $('btnCreateGo').hidden = true; $('btnCreateTvGo').hidden = false;
    });
    $('btnJoin').addEventListener('click', () => { $('joinRow').hidden = false; $('createPinRow').hidden = true; });
    function lockViewport() {
      if (window.GameViewport) GameViewport.lock();
    }
    $('btnCreateGo').addEventListener('click', () => {
      lockViewport();
      GameNet.send({ t: 'create', nickname: nick(), pin: $('createPin').value.trim() });
    });
    $('btnCreateTvGo').addEventListener('click', () => {
      lockViewport();
      GameNet.send({ t: 'createTv', nickname: nick() || '電視', pin: $('createPin').value.trim() });
    });
    $('btnJoinGo').addEventListener('click', () => {
      lockViewport();
      GameNet.send({ t: 'join', code: $('joinCode').value.trim().toUpperCase(), pin: $('joinPin').value.trim(), nickname: nick() });
    });
    $('btnWatchGo').addEventListener('click', () => {
      lockViewport();
      GameNet.send({ t: 'watch', code: $('joinCode').value.trim().toUpperCase(), pin: $('joinPin').value.trim(), nickname: nick() || '電視' });
    });
    $('btnSolo').addEventListener('click', () => {
      lockViewport();
      GameNet.send({ t: 'solo', nickname: nick() });
    });
    $('btnStart').addEventListener('click', () => {
      lockViewport();
      GameNet.send({ t: 'start' });
    });
    $('btnCopyLink').addEventListener('click', async () => {
      const code = $('roomCodeLabel').textContent;
      try { await navigator.clipboard.writeText(joinUrl(code)); $('roomError').textContent = '連結已複製'; }
      catch (e) { $('roomError').textContent = joinUrl(code); }
    });
    function leaveRoom() {
      try { localStorage.removeItem(STORE); } catch (e) {}
      if (GameNet.leave) GameNet.leave();
      Platform.restart();
    }
    $('btnLeave').addEventListener('click', leaveRoom);
    $('helpLeave').addEventListener('click', leaveRoom);

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') keepAwake();
    });
    document.getElementById('btnMute').addEventListener('click', () => {
      setTimeout(() => { window.__userUnmuted = !GameAudio.isMuted(); }, 0);
    });

    window.__lobby = {
      session: () => session,
      lobby: () => lobby,
    };
  }

  return { boot };
})();
