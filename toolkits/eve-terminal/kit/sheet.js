// Copyright (c) 2026 Ben Gordon (Benji, @benjix). MIT license. https://github.com/benjilx/cli-kit
// A sheet to draw on in the terminal: pixels, dots, and words together. download, upload, fail, chrome, action, and elevator are drawn on it.
//   sheet(cols, rows)          { px(x, y, [r, g, b], a), dot(x, y, [r, g, b], over), say(col, row, text, [r, g, b]), box, lines({ bg, color }) }
//                              a character is one pixel across and two down, or two dots across and four down. Words go over dots, and dots over pixels
//   sheetStack(names, tall, draw)      several pieces under each other, each with its name on top
//   sheetRun(name, args, o)    runs a command and draws while it runs. draw(t, { p, end, ok, last, printed }) gives the lines. p follows the percent the command prints. keep: false leaves at once if it fails
(function () {
  'use strict';
  const { pixelMix: mix, pixelCode: code } = require('./pixels.js');
  const near = v => Math.floor(v + .5), BITS = [[1, 2, 4, 64], [8, 16, 32, 128]];
  function sheet(cols, rows) {
    const P = new Array(cols * rows * 2).fill(null), D = new Array(cols * rows).fill(null), T = new Array(cols * rows).fill(null);
    const s = { cols, rows, top: 0, low: Infinity, // nothing is drawn above top or below low, in pixels
      px(x, y, c, a = 1) { x = Math.floor(x); y = Math.floor(y); if (!c || a <= .02 || x < 0 || y < s.top || y >= s.low || x >= cols || y >= rows * 2) return; const i = y * cols + x, q = P[i]; a = Math.min(1, a); if (!q || a >= 1) { P[i] = [c[0], c[1], c[2], a]; return; } const o = q[3] * (1 - a), n = a + o; P[i] = [(c[0] * a + q[0] * o) / n, (c[1] * a + q[1] * o) / n, (c[2] * a + q[2] * o) / n, n]; },
      // every pixel in a box, from fn(x, y): [r, g, b] or [r, g, b, a], or null. x and y are the middle of the pixel, from the corner of the box
      box(x, y, w, h, fn) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const c = fn(i + .5, j + .5); if (c) s.px(x + i, y + j, c, c[3] === undefined ? 1 : c[3]); } },
      dot(x, y, c, over = 0) { x = Math.floor(x); y = Math.floor(y); if (x < 0 || y < 0 || x >= cols * 2 || y >= rows * 4) return; const i = (y >> 2) * cols + (x >> 1), b = BITS[x & 1][y & 3], q = D[i] || (D[i] = { m: 0, s: [0, 0, 0], n: 0, o: over }); q.m |= b; if (over < q.o) return; if (over > q.o) { q.o = over; q.s = [0, 0, 0]; q.n = 0; } for (let k = 0; k < 3; k++) q.s[k] += c[k]; q.n++; },
      say(x, y, text, c = null) { [...text].forEach((ch, i) => { if (ch !== ' ' && x + i >= 0 && x + i < cols && y >= 0 && y < rows) T[y * cols + x + i] = { ch, c }; }); },
      lines({ bg = [40, 40, 40], color = true } = {}) { const out = [], at = i => (P[i] && P[i][3] >= .05 ? mix(bg, P[i], P[i][3]) : null), lit = c => c && c[0] * .3 + c[1] * .59 + c[2] * .11 > 100;
        for (let r = 0; r < rows; r++) { let o = '', f = '';
          for (let x = 0; x < cols; x++) { const a = at(r * 2 * cols + x), b = at((r * 2 + 1) * cols + x), w = T[r * cols + x], d = D[r * cols + x]; let ch = ' ', want = '';
            if (w || d) { ch = w ? w.ch : String.fromCharCode(0x2800 + d.m); const ink = w ? w.c : d.s.map(v => near(v / d.n)); if (color) want = [ink && code(ink.map(near), 38, color), (a || b) && code(mix(a || bg, b || bg, .5).map(near), 48, color)].filter(Boolean).join(';'); }
            else if (!color) ch = lit(a) ? lit(b) ? '█' : '▀' : lit(b) ? '▄' : ' ';
            else if (a && !b) { ch = '▀'; want = code(a.map(near), 38, color); } else if (b) { ch = '▄'; want = code(b.map(near), 38, color) + (a ? ';' + code(a.map(near), 48, color) : ''); }
            if (want !== f) { o += (f ? '\x1b[0m' : '') + (want ? `\x1b[${want}m` : ''); f = want; } o += ch; }
          out.push(f ? o + '\x1b[0m' : o.replace(/ +$/, '')); }
        return out; } };
    return s;
  }
  // several pieces, one under the other: the name of each, and the piece under it. If the window is short, the name goes beside it. draw(s, row, kind, i)
  const STACK = 29, sheetTall = () => { throw Error('Unavailable in Eve'); };
  function sheetStack(names, tall, draw) { const s = sheet(47, tall ? STACK : 23); names.forEach((n, i) => { const y = i * (tall ? 5 : 4); s.say(tall ? 0 : 30, y, n, tall ? [255, 255, 255] : [150, 150, 150]); s.top = (y + (tall ? 1 : 0)) * 2; s.low = s.top + (tall ? 7 : 8); draw(s, y + (tall ? 1 : 0), n, i); }); return s; }
  const bare = d => d.replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '');
  // the last percent in what a command printed, 0 to 1, or null
  const percent = text => { let p = null; for (const m of text.matchAll(/(\d{1,3}(?:\.\d+)?)\s?%|\[\s*(\d{1,6})\/(\d{1,6})\]/g)) { const v = m[1] !== undefined ? +m[1] / 100 : +m[3] ? +m[2] / +m[3] : 0; if (v <= 1) p = v; } return p; };
  async function sheetRun(name, args, { rows, cols = 43, hold = 1.6, keep = true, seconds = null, draw }) { throw Error('Unavailable in Eve'); }
  module.exports = { sheet, sheetStack, sheetTall, sheetRun, sheetPercent: percent };
})();
