/* 3D Mahjong tile builder with cached SVG-to-Canvas textures and shared materials */
window.GameTiles3D = (function () {
  'use strict';
  const T = THREE;
  const TW = 0.30, TH = 0.40, TD = 0.23;
  const tileBodyGeo = new T.RoundedBoxGeometry(TW, TH, TD, 3, 0.035);
  const faceGeo = new T.PlaneGeometry(TW * 0.9, TH * 0.9);
  const greenStripGeo = new T.BoxGeometry(TW * 0.96, 0.03, TD * 0.96);

  const M = {
    ivory: new T.MeshStandardMaterial({ color: '#f3ebd9', roughness: 0.78, metalness: 0, emissive: '#000000', emissiveIntensity: 0 }),
    tileGreen: new T.MeshStandardMaterial({ color: '#1a5c38', roughness: 0.7, metalness: 0 }),
    tileYellowSide: new T.MeshStandardMaterial({ color: '#d9a433', roughness: 0.68, metalness: 0 }),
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
      svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 84" width="360" height="504">' +
        '<defs><linearGradient id="yb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffdf6b"/><stop offset="1" stop-color="#f2b632"/></linearGradient></defs>' +
        '<rect width="60" height="84" rx="7" fill="#c98a1c"/>' +
        '<rect x="1" y="1" width="58" height="80" rx="7" fill="url(#yb)"/>' +
        '<rect x="6" y="6" width="48" height="70" rx="4" fill="none" stroke="#fff1b8" stroke-width="1.6" opacity="0.85"/>' +
        '<path d="M30 26 L41 41 L30 56 L19 41 Z" fill="none" stroke="#fff4c8" stroke-width="1.6" opacity="0.9"/></svg>';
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

  const backMat = faceMaterial(faceTex(0, true));

  function preloadAll() {
    faceTex(0, true);
    for (let t = 0; t < 42; t++) getFaceMat(t);
    return Promise.all(faceJobs.slice());
  }

  function createTile(t, opt) {
    opt = opt || {};
    const g = new T.Group();
    const backYellow = !!opt.yellowSides;
    const body = new T.Mesh(tileBodyGeo, backYellow ? M.tileYellowSide : M.ivory);
    body.castShadow = true; body.receiveShadow = true; g.add(body);
    if (!backYellow) {
      const f = new T.Mesh(faceGeo, getFaceMat(t));
      f.position.z = TD / 2 + 0.002;
      g.add(f);
      const gb = new T.Mesh(greenStripGeo, M.tileGreen);
      gb.position.y = -TH / 2 + 0.012;
      g.add(gb);
    }
    const b = new T.Mesh(faceGeo, backMat);
    b.position.z = -TD / 2 - 0.002;
    b.rotation.y = Math.PI;
    g.add(b);
    if (backYellow) {
      const fBack = new T.Mesh(faceGeo, backMat);
      fBack.position.z = TD / 2 + 0.002;
      g.add(fBack);
    }
    g.userData.tile = t;
    return g;
  }

  return { TW, TH, TD, createTile, preloadAll };
})();
