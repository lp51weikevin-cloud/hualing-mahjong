/* 3D Mahjong tile builder with cached SVG-to-Canvas textures and shared materials */
window.GameTiles3D = (function () {
  'use strict';
  const T = THREE;
  const TW = 0.30, TH = 0.40, TD = 0.23;
  const tileBodyGeo = new T.RoundedBoxGeometry(TW, TH, TD, 3, 0.035);
  const faceGeo = new T.PlaneGeometry(TW * 0.95, TH * 0.95);
  const backGeo = new T.RoundedBoxGeometry(TW * 1.006, TH * 1.006, TD * 0.4, 3, 0.035);

  const M = {
    ivory: new T.MeshStandardMaterial({ color: '#fbf4e2', roughness: 0.5, metalness: 0, emissive: '#000000', emissiveIntensity: 0 }),
    tileBack: new T.MeshStandardMaterial({ color: '#0f7a4b', roughness: 0.38, metalness: 0 }),
  };

  const faceCache = {};
  const faceMatCache = {};
  const faceJobs = [];

  function faceTex(t, back) {
    const key = back ? 'b' : t;
    if (faceCache[key]) return faceCache[key];
    const c = document.createElement('canvas'); c.width = 360; c.height = 504;
    const tex = new T.CanvasTexture(c);
    tex.colorSpace = T.SRGBColorSpace;
    tex.anisotropy = 8;
    tex.generateMipmaps = true;
    tex.minFilter = T.LinearMipmapLinearFilter;
    faceCache[key] = tex;
    let svg;
    if (back) {
      const petal = [0, 45, 90, 135, 180, 225, 270, 315].map((r) => '<ellipse cx="30" cy="33" rx="3.2" ry="8" transform="rotate(' + r + ' 30 42)"/>').join('');
      svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 84" width="360" height="504">' +
        '<defs><linearGradient id="yb" x1="0" y1="0" x2="0.4" y2="1"><stop offset="0" stop-color="#1c9a63"/><stop offset="1" stop-color="#0b6a40"/></linearGradient></defs>' +
        '<rect width="60" height="84" rx="6" fill="url(#yb)"/>' +
        '<rect x="5" y="5" width="50" height="74" rx="4" fill="none" stroke="#bfeccb" stroke-width="1.5" opacity="0.7"/>' +
        '<g fill="none" stroke="#d3f5da" stroke-width="1.3" opacity="0.75">' + petal + '<circle cx="30" cy="42" r="19"/></g></svg>';
    } else {
      svg = MahjongTiles.tileSVG(t)
        .replace('<svg ', '<svg width="360" height="504" ')
        .replace('width="60"', '')
        .replace('height="84"', '');
      if (svg.indexOf('xmlns=') < 0) svg = svg.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ');
    }
    faceJobs.push(new Promise(res => {
      const img = new Image();
      img.onload = () => {
        const cx = c.getContext('2d');
        cx.fillStyle = back ? '#0f7a4b' : '#fbf4e2';
        cx.fillRect(0, 0, 360, 504);
        cx.imageSmoothingQuality = 'high';
        cx.drawImage(img, 0, 0, 360, 504);
        tex.needsUpdate = true;
        res();
      };
      img.onerror = () => res();
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    }));
    return tex;
  }

  function faceMaterial(map) {
    return new T.MeshStandardMaterial({
      map,
      color: '#ffffff',
      roughness: 0.86,
      metalness: 0,
      emissive: '#000000',
      emissiveIntensity: 0,
      envMapIntensity: 0.08,
    });
  }

  function getFaceMat(t) {
    if (!faceMatCache[t]) faceMatCache[t] = faceMaterial(faceTex(t, false));
    return faceMatCache[t];
  }

  // Hand tiles sit in front of the camera: unlit faces stay equally readable everywhere.
  const crispCache = {};
  function getCrispMat(t) {
    if (!crispCache[t]) crispCache[t] = new T.MeshBasicMaterial({ map: faceTex(t, false), toneMapped: false });
    return crispCache[t];
  }

  const backMat = faceMaterial(faceTex(0, true));

  function preloadAll() {
    faceTex(0, true);
    for (let t = 0; t < 42; t++) getFaceMat(t);
    return Promise.all(faceJobs.slice());
  }

  function createTile(t, opt) {
    opt = opt || {};
    const g = new T.Group();
    const body = new T.Mesh(tileBodyGeo, M.ivory);
    body.castShadow = true; body.receiveShadow = true; g.add(body);
    if (!opt.hidden) {
      const f = new T.Mesh(faceGeo, opt.crisp ? getCrispMat(t) : getFaceMat(t));
      f.position.z = TD / 2 + 0.002;
      g.add(f);
    }
    const gb = new T.Mesh(backGeo, M.tileBack);
    gb.position.z = -TD * 0.302;
    g.add(gb);
    const b = new T.Mesh(faceGeo, backMat);
    b.position.z = -TD / 2 - 0.004;
    b.rotation.y = Math.PI;
    g.add(b);
    g.userData.tile = t;
    return g;
  }

  return { TW, TH, TD, createTile, preloadAll };
})();
