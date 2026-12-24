/* Keep the table full-bleed and centered. Zoom stays locked; the canvas is never shifted by visualViewport offsets. */
window.GameViewport = (function () {
  'use strict';

  const state = { width: 0, height: 0, scale: 1 };
  let lastTap = 0;
  let installed = false;
  let settleTimer = 0;
  let settleGen = 0;

  function container() {
    return document.getElementById('stage') || document.documentElement;
  }

  function visibleSize() {
    const vv = window.visualViewport;
    const width = Math.max(window.innerWidth || 0, vv && vv.width ? vv.width : 0);
    const height = Math.max(window.innerHeight || 0, vv && vv.height ? vv.height : 0);
    return { width, height };
  }

  function read() {
    const el = container();
    // A size pinned before a rotation must not feed back into the next measurement.
    [document.documentElement, document.body, el, document.getElementById('playUi')].forEach((n) => { if (n) { n.style.width = ''; n.style.height = ''; } });
    const rect = el && el.getBoundingClientRect ? el.getBoundingClientRect() : null;
    const vis = visibleSize();
    let width = rect && rect.width > 1 ? rect.width : (vis.width || window.innerWidth || 1);
    let height = rect && rect.height > 1 ? rect.height : (vis.height || window.innerHeight || 1);
    // iOS Safari can leave the layout box short after the keyboard or toolbar collapses.
    if (vis.width > width + 1) width = vis.width;
    if (vis.height > height + 1) height = vis.height;
    if (!(width > 1)) width = window.innerWidth || 1;
    if (!(height > 1)) height = window.innerHeight || 1;
    const scale = window.visualViewport && window.visualViewport.scale ? window.visualViewport.scale : 1;
    return { width: Math.max(1, Math.round(width)), height: Math.max(1, Math.round(height)), scale };
  }

  function pinBox(el, width, height) {
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const short = rect.width + 1 < width || rect.height + 1 < height || rect.top > 1 || rect.left > 1;
    if (short) {
      el.style.width = width + 'px';
      el.style.height = height + 'px';
    } else if (el.style.width || el.style.height) {
      el.style.width = '';
      el.style.height = '';
    }
  }

  function apply() {
    const next = read();
    state.width = next.width;
    state.height = next.height;
    state.scale = next.scale;
    const root = document.documentElement;
    const body = document.body;
    root.style.setProperty('--vv-width', next.width + 'px');
    root.style.setProperty('--vv-height', next.height + 'px');
    pinBox(root, next.width, next.height);
    if (body) {
      body.style.left = '';
      body.style.top = '';
      body.style.right = '';
      body.style.bottom = '';
      body.style.margin = '0';
      body.style.padding = '0';
      pinBox(body, next.width, next.height);
    }
    pinBox(document.getElementById('stage'), next.width, next.height);
    pinBox(document.getElementById('playUi'), next.width, next.height);
    const canvas = document.querySelector('#stage canvas');
    if (canvas) {
      canvas.style.width = '';
      canvas.style.height = '';
    }
    window.scrollTo(0, 0);
    window.dispatchEvent(new Event('gameviewport'));
  }

  function settle() {
    apply();
    const gen = ++settleGen;
    [100, 350, 700].forEach((ms) => {
      setTimeout(() => {
        if (gen !== settleGen) return;
        apply();
      }, ms);
    });
  }

  function isField(node) {
    if (!node || !node.closest) return false;
    return !!node.closest('input, select, textarea, [contenteditable="true"]');
  }

  function lock() {
    const active = document.activeElement;
    if (active && active !== document.body && typeof active.blur === 'function') active.blur();
    window.scrollTo(0, 0);
    settle();
  }

  function preventGesture(event) {
    event.preventDefault();
  }

  function onTouchEnd(event) {
    if (isField(event.target)) {
      lastTap = 0;
      return;
    }
    const now = Date.now();
    if (now - lastTap <= 320) event.preventDefault();
    lastTap = now;
  }

  function onViewportEvent() {
    apply();
    clearTimeout(settleTimer);
    settleTimer = setTimeout(settle, 40);
  }

  function install() {
    if (installed) return;
    installed = true;
    apply();
    window.addEventListener('resize', onViewportEvent);
    window.addEventListener('orientationchange', onViewportEvent);
    window.addEventListener('pageshow', onViewportEvent);
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', onViewportEvent);
      window.visualViewport.addEventListener('scroll', onViewportEvent);
    }
    document.addEventListener('fullscreenchange', onViewportEvent);
    document.addEventListener('webkitfullscreenchange', onViewportEvent);
    document.addEventListener('gesturestart', preventGesture, { passive: false });
    document.addEventListener('gesturechange', preventGesture, { passive: false });
    document.addEventListener('gestureend', preventGesture, { passive: false });
    document.addEventListener('touchend', onTouchEnd, { passive: false });
  }

  install();

  return {
    width: () => state.width || read().width,
    height: () => state.height || read().height,
    scale: () => state.scale,
    lock,
    sync: apply,
    settle,
    install,
  };
})();
