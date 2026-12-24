window.GameNet = (function () {
  'use strict';
  let ws = null;
  let handlers = {};
  let queue = [];
  let reconnectTimer = null;
  let wantOpen = false;

  function url() {
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    return proto + '//' + location.host + '/ws';
  }

  function emit(msg) {
    const fn = handlers[msg.t];
    if (fn) fn(msg);
    if (handlers['*'] && fn !== handlers['*']) handlers['*'](msg);
  }

  function connect() {
    wantOpen = true;
    if (ws && (ws.readyState === 0 || ws.readyState === 1)) return;
    ws = new WebSocket(url());
    ws.onopen = () => {
      document.getElementById('connBanner').hidden = true;
      queue.splice(0).forEach((m) => ws.send(JSON.stringify(m)));
      emit({ t: 'open' });
    };
    ws.onmessage = (ev) => {
      let msg;
      try { msg = JSON.parse(ev.data); } catch (e) { return; }
      emit(msg);
    };
    ws.onclose = () => {
      if (!wantOpen) return;
      document.getElementById('connBanner').hidden = false;
      clearTimeout(reconnectTimer);
      reconnectTimer = setTimeout(connect, 700);
      emit({ t: 'close' });
    };
  }

  function send(msg) {
    if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg));
    else queue.push(msg);
  }

  function on(type, fn) { handlers[type] = fn; }

  return { connect, send, on, emit };
})();
