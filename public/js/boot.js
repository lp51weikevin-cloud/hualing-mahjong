import * as THREE from 'three';
import { RoundedBoxGeometry } from '/vendor/three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from '/vendor/three/examples/jsm/environments/RoomEnvironment.js';
import { GLTFLoader } from '/vendor/three/examples/jsm/loaders/GLTFLoader.js';

const THREE_NS = Object.assign({}, THREE);
THREE_NS.RoundedBoxGeometry = RoundedBoxGeometry;
THREE_NS.RoomEnvironment = RoomEnvironment;
window.THREE = THREE_NS;
window.GLTFLoader = GLTFLoader;

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = resolve;
    s.onerror = () => reject(new Error('load ' + src));
    document.body.appendChild(s);
  });
}

const scripts = [
  '/src/engine.js',
  '/js/tiles.js',
  '/js/audio.js',
  '/js/assets_plush.js',
  '/js/tile3d.js',
  '/js/sprite_meta.js',
  '/js/characters.js',
  '/js/room.js',
  '/js/viewport.js',
  '/js/brawl.js',
  '/js/director.js',
  '/js/net.js',
  '/js/finale.js',
  '/js/game.js',
  '/js/lobby.js',
];

(async function () {
  for (const src of scripts) await loadScript(src);
  if (window.LobbyApp) window.LobbyApp.boot();
})().catch((err) => {
  console.error(err);
  const el = document.getElementById('lobbyError');
  if (el) el.textContent = '遊戲載入失敗，請重新整理。';
});
