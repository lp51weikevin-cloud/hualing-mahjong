import * as THREE from 'three';
import { RoundedBoxGeometry } from './vendor/RoundedBoxGeometry.js';
import { RoomEnvironment } from './vendor/RoomEnvironment.js';

window.THREE = Object.assign({}, THREE, { RoundedBoxGeometry, RoomEnvironment });
window.ASSET_BASE = './';
const $ = (id) => document.getElementById(id);
const buttons = ['btnCreate', 'btnCreateTv', 'btnJoin', 'btnSolo'].map($);
buttons.forEach((b) => { b.disabled = true; });
$('lobbyError').textContent = '遊戲載入中…';

// One file holds all the sprites; they become blob: URLs so WebGL may use them inside the page's sandbox.
window.SPRITE_URLS = {};
async function loadSprites() {
  const r = await fetch('./assets/sprites.json');
  if (!r.ok) throw new Error('sprites ' + r.status);
  const all = await r.json();
  for (const key in all) {
    const b = atob(all[key]), u = new Uint8Array(b.length);
    for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
    window.SPRITE_URLS[key] = URL.createObjectURL(new Blob([u], { type: 'image/webp' }));
  }
}

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src; s.onload = resolve; s.onerror = () => reject(new Error('load ' + src));
    document.body.appendChild(s);
  });
}

(async function () {
  const art = loadSprites().then(() => null, (e) => e);
  for (const src of ['engine', 'server', 'platform', 'tiles', 'audio', 'assets_plush', 'tile3d', 'sprite_meta', 'characters', 'room', 'viewport', 'brawl', 'director', 'net-room', 'finale', 'game', 'lobby']) await loadScript('./js/' + src + '.js');
  const bad = await art;
  if (bad) throw bad;
  $('lobbyError').textContent = '';
  buttons.forEach((b) => { b.disabled = false; });
  LobbyApp.boot();
})().catch((err) => {
  console.error(err);
  $('lobbyError').textContent = '遊戲載入失敗，請重新整理。';
});
