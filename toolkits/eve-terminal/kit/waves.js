// Copyright (c) 2026 Ben Gordon (Benji, @benjix). MIT license. https://github.com/benjilx/cli-kit
// A download that fills the window with water, drawn in braille dots: the level is the progress.
// Watch it:  node waves.js
// Use it:    const { track } = require('./bars.js'); for await (const x of track(items, 'waves')) ...
// Only text: const { waves } = require('./waves.js'); const lines = waves(done / total)
//
// waves(progress, { tick, after, width, height, color }) gives `height` lines, each `width` characters.
// progress = 0 to 1, tick = goes up 30 times a second, after = 0 to 1 once it has reached 100% (the water settles).
// A character has one color, as in a real terminal: the waterline is light blue and the water under it is a darker blue.
(function () {
  const BIT = [[1, 2, 4, 64], [8, 16, 32, 128]];
  const rnd = x => Math.floor(x + .5), clamp = x => Math.max(0, Math.min(1, x)), ease = x => { x = clamp(x); return x * x * (3 - 2 * x); };
  // seven bubbles: how fast each one rises, where in its trip it starts, how far across it sits, and how big it is
  const SPEED = [16, 21, 14, 23, 18, 20, 15], START = [.1, .55, .8, .3, .65, .2, .9], PLACE = [.12, .31, .47, .58, .72, .86, .95], SIZE = [1.6, 2.1, 1.4, 2.2, 1.8, 1.5, 2];

  // the picture as rows of [text, tone]: tone 2 is the waterline, 1 is the water, 0 is plain text
  function pieces(progress, tick = 0, after = 0, width = 43, height = 21) {
    const p = clamp(progress), t = tick / 30, DW = width * 2, DY = height * 4, XS = rnd(DW * .14);
    const calm = p < 1 ? 1 : 1 - ease(after), lvl = DY - p * (DY - 7);
    const top = new Uint8Array(width * height), body = new Uint8Array(width * height);
    const set = (b, x, y) => { x = rnd(x); y = rnd(y); if (x < 0 || y < 0 || x >= DW || y >= DY) return; b[(y >> 2) * width + (x >> 1)] |= BIT[x & 1][y & 3]; };
    const surf = x => { const d = Math.abs(x - XS); return lvl + calm * (1.5 * Math.sin(x * .16 + t * 2.6) + Math.sin(x * .07 - t * 1.7) + 2.4 * Math.exp(-d / 9) * Math.sin(t * 10 - d * .7)); };
    const bubbles = [];
    for (let k = 0; k < 7; k++) { const y = DY + 4 - ((t * SPEED[k] + START[k] * DY) % (DY + 8)), x = 5 + PLACE[k] * (DW - 10) + 1.5 * Math.sin(t * 3 + k); if (y > surf(x) + 5) bubbles.push([x, y, SIZE[k]]); }
    for (let x = 0; x < DW; x++) {
      const ys = rnd(surf(x)); set(top, x, ys); set(top, x, ys + 1);
      for (let y = Math.max(0, ys + 3); y < DY; y++) if ((x + y) % 2 === 0 && !bubbles.some(([bx, by, br]) => (x - bx) * (x - bx) + (y - by) * (y - by) <= br * br + 1)) set(body, x, y);
    }
    for (const [x, y, r] of bubbles) { const n = Math.ceil(r * 8); for (let i = 0; i < n; i++) { const a = i / n * 2 * Math.PI; set(top, x + r * Math.cos(a), y + r * Math.sin(a)); } }
    // the stream that pours in while it loads
    if (p < 1) for (let y = 0; y < surf(XS); y++) { set(top, XS + ((y + tick) % 7 === 0 ? 1 : 0), y); set(top, XS + 1, y); }
    // the percent rides one line above the water
    const label = Math.floor(p * 100 + 1e-9) + '%', lr = Math.max(0, Math.floor((lvl - 3) / 4) - 1), lc = Math.max(0, Math.min(width - label.length, rnd(width * .65) - 1));
    const rows = [];
    for (let r = 0; r < height; r++) {
      const out = [], add = (ch, tone) => { if (out.length && out[out.length - 1][1] === tone) out[out.length - 1][0] += ch; else out.push([ch, tone]); };
      for (let c = 0; c < width; c++) {
        if (r === lr && c >= lc && c < lc + label.length) { add(label[c - lc], 0); continue; }
        const at = r * width + c, dots = top[at] | body[at];
        add(dots ? String.fromCharCode(0x2800 + dots) : ' ', top[at] ? 2 : dots ? 1 : 0);
      }
      rows.push(out);
    }
    return rows;
  }

  const CODE = { 1: '38;5;68', 2: '38;5;153' };
  // the picture as lines of text, ready to print
  function waves(progress, { tick = Math.floor(Date.now() / 1000 * 30), after = 0, width = 43, height = 21, color = true } = {}) {
    return pieces(progress, tick, after, width, height).map(row => row.map(([s, tone]) => (color && tone ? `\x1b[${CODE[tone]}m${s}\x1b[39m` : s)).join('').replace(/\s+$/, ''));
  }

  // the download in the video: 840 MB in nine seconds, then the water settles
  async function main() { throw Error('Unavailable in Eve'); }

  module.exports = { waves, wavesPieces: pieces, main };

})();
