/* Link format and small differences of the hosted page. PAGE_URL is filled in by build.js. */
window.GamePlatform = {
  joinUrl: (code) => '__PAGE_URL__#room-' + code.toLowerCase(),
  roomFromUrl() { const m = /^#room-([a-z0-9]{4})$/i.exec(location.hash); return m ? m[1].toUpperCase() : null; },
  rememberRoom() {},
  keepHostAwake: true,
  restart() { try { location.hash = ''; } catch (e) {} location.reload(); },
};
