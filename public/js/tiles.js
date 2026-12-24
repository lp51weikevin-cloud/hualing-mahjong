/* Mahjong tile faces (SVG). 0-8 萬, 9-17 筒, 18-26 索, 27-33 字, 34-41 花 */
window.MahjongTiles = (function () {
  'use strict';
  const NUM = ['一', '二', '三', '四', '五', '六', '七', '八', '九'];
  const HONOR = ['東', '南', '西', '北', '中', '發', '白'];
  const FLOWER = ['春', '夏', '秋', '冬', '梅', '蘭', '竹', '菊'];
  const RED = '#9d120c';
  const GREEN = '#0b6a28';
  const BLUE = '#0c3d8c';
  const INK = '#1a1410';
  const IVORY = '#f3ebd9';

  function svgWrap(inner) {
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 84" width="60" height="84">' +
      '<rect x="1" y="1" width="58" height="82" rx="6" fill="' + IVORY + '" stroke="#c4ae86" stroke-width="1.6"/>' +
      '<rect x="3.2" y="3.2" width="53.6" height="77.6" rx="4.5" fill="' + IVORY + '"/>' +
      inner + '</svg>';
  }

  function text(x, y, str, fill, size) {
    return '<text x="' + x + '" y="' + y + '" text-anchor="middle" dominant-baseline="middle" ' +
      'font-family="PingFang TC, Noto Serif CJK TC, Noto Sans CJK TC, WenQuanYi Zen Hei, Songti TC, serif" ' +
      'font-weight="900" font-size="' + size + '" fill="' + fill + '" stroke="' + fill + '" stroke-width="0.7" paint-order="stroke">' + str + '</text>';
  }

  function wan(n) {
    return svgWrap(
      text(30, 28, NUM[n], BLUE, 28) +
      text(30, 60, '萬', RED, 26)
    );
  }

  const DOT_POS = {
    1: [[30, 42]],
    2: [[30, 26], [30, 58]],
    3: [[18, 24], [30, 42], [42, 60]],
    4: [[20, 26], [40, 26], [20, 58], [40, 58]],
    5: [[20, 24], [40, 24], [30, 42], [20, 60], [40, 60]],
    6: [[20, 22], [40, 22], [20, 42], [40, 42], [20, 62], [40, 62]],
    7: [[18, 20], [30, 28], [42, 36], [20, 52], [40, 52], [20, 66], [40, 66]],
    8: [[20, 20], [40, 20], [20, 36], [40, 36], [20, 52], [40, 52], [20, 68], [40, 68]],
    9: [[18, 20], [30, 20], [42, 20], [18, 42], [30, 42], [42, 42], [18, 64], [30, 64], [42, 64]],
  };
  const DOT_COLOR = [RED, BLUE, GREEN];

  function tong(n) {
    const pts = DOT_POS[n + 1];
    let inner = '';
    pts.forEach((p, i) => {
      const col = n === 0 ? RED : DOT_COLOR[i % 3];
      const r = n === 0 ? 14 : 7.1;
      inner += '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="' + r + '" fill="' + col + '"/>';
      inner += '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="' + (r * 0.34) + '" fill="' + IVORY + '"/>';
      if (n === 0) inner += '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="3.6" fill="' + RED + '"/>';
    });
    return svgWrap(inner);
  }

  function bambooStick(x, y, h, col) {
    return '<rect x="' + (x - 2.7) + '" y="' + y + '" width="5.4" height="' + h + '" rx="1.8" fill="' + col + '"/>' +
      '<rect x="' + (x - 3.1) + '" y="' + (y + h * 0.42) + '" width="6.2" height="1.8" rx="0.6" fill="#e7f6dc"/>';
  }

  function suo(n) {
    if (n === 0) {
      return svgWrap(
        '<ellipse cx="30" cy="46" rx="13" ry="17" fill="' + GREEN + '"/>' +
        '<circle cx="30" cy="28" r="7.6" fill="' + GREEN + '"/>' +
        '<circle cx="32.5" cy="26.5" r="1.6" fill="' + IVORY + '"/>' +
        '<path d="M36 30 L47 26.5 L37.5 34.5 Z" fill="' + RED + '"/>' +
        '<path d="M21 58 Q30 71 41 56" fill="none" stroke="' + RED + '" stroke-width="2.8"/>'
      );
    }
    const count = n + 1;
    const cols = count <= 3 ? count : 3;
    const rows = Math.ceil(count / cols);
    let inner = '';
    let drawn = 0;
    for (let r = 0; r < rows; r++) {
      const inRow = Math.min(cols, count - drawn);
      for (let c = 0; c < inRow; c++) {
        const x = 30 + (c - (inRow - 1) / 2) * 12;
        const y = 16 + r * (52 / Math.max(1, rows - 0.15));
        const col = (r + c) % 2 ? BLUE : GREEN;
        inner += bambooStick(x, y, rows === 1 ? 46 : 20, col);
        drawn++;
      }
    }
    return svgWrap(inner);
  }

  function honor(i) {
    if (i === 4) return svgWrap(text(30, 44, '中', RED, 38));
    if (i === 5) return svgWrap(text(30, 44, '發', GREEN, 38));
    if (i === 6) {
      return svgWrap('<rect x="15" y="21" width="30" height="42" rx="3" fill="none" stroke="' + BLUE + '" stroke-width="4.4"/>');
    }
    return svgWrap(text(30, 44, HONOR[i], INK, 36));
  }

  function flower(i) {
    const red = i < 4;
    return svgWrap(
      text(30, 30, FLOWER[i], red ? RED : BLUE, 24) +
      text(30, 58, String(i % 4 + 1), '#6a4318', 18)
    );
  }

  function tileSVG(t) {
    if (t < 9) return wan(t);
    if (t < 18) return tong(t - 9);
    if (t < 27) return suo(t - 18);
    if (t < 34) return honor(t - 27);
    return flower(t - 34);
  }

  return { tileSVG };
})();
