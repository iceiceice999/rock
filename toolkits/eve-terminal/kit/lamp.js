// Copyright (c) 2026 Ben Gordon (Benji, @benjix). MIT license. https://github.com/benjilx/cli-kit
// Dark mode on a pull cord: a lamp hangs in the window. Drag its cord down and let go, and the whole window goes light or dark.
//   cli-kit lamp          pull with the mouse, or press space. q leaves the window as it is
//   cli-kit lamp off      puts your own colors back
// The pieces, as plain functions:
//   lampStart({ cols, rows })                 a lamp with its cord hanging still
//   lampStep(lamp, hand)                      moves it on by a sixtieth of a second. hand is [x, y] in dots while the cord is held, and null when it is not
//   lampNear(lamp, x, y)                      is this character on the cord or its pull?
//   lampLines(lamp, { color })                the lamp as lines of braille dots
//   lampColors(lamp, from, to)                { bg, fg } for the window at this moment, between two pairs of colors
(function () {
  'use strict';
  const BIT = [[1, 2, 4, 64], [8, 16, 32, 128]], N = 14, LONG = 26, REACH = 11, CLICK = 7, near = v => Math.floor(v + .5), clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  function lampStart({ cols = 41, rows = 17 } = {}) {
    const ax = cols + 7, ay = 19;
    return { cols, rows, ax, ay, pts: Array.from({ length: N + 1 }, (_, i) => [ax, ay + i * LONG / N, ax, ay + i * LONG / N]), out: 0, held: false, armed: false, on: false, glow: 0 };
  }
  function lampStep(l, hand = null) {
    const { ax, ay, pts } = l;
    if (hand) {
      l.held = true; let dx = hand[0] - ax, dy = hand[1] - ay; const d = Math.sqrt(dx * dx + dy * dy) || 1, k = Math.min(1, (LONG + REACH) / d); dx *= k; dy *= k;
      l.out = clamp(d * k - LONG, 0, REACH); if (l.out >= CLICK) l.armed = true;
      const e = pts[N]; e[2] = e[0]; e[3] = e[1]; e[0] = ax + dx; e[1] = ay + dy;
    } else {
      if (l.held && l.armed) l.on = !l.on;
      // let go: the cord slides back up at its own pace, so it does not fly into the lamp
      if (l.held) for (const p of pts) { p[2] = p[0]; p[3] = p[1]; }
      l.held = l.armed = false; l.out = Math.max(0, l.out - .55);
    }
    // each bead keeps going the way it was going, a little slower, and falls
    for (let i = 1; i <= N; i++) { if (hand && i === N) continue; const p = pts[i], vx = (p[0] - p[2]) * .978, vy = (p[1] - p[3]) * .978; p[2] = p[0]; p[3] = p[1]; p[0] += vx; p[1] += vy + .05; }
    const seg = (LONG + l.out) / N;
    for (let k = 0; k < 24; k++) for (let i = 0; i < N; i++) { const a = pts[i], b = pts[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], d = Math.sqrt(dx * dx + dy * dy) || 1; if (d <= seg) continue;
      const g = (d - seg) / d, fa = i === 0, fb = hand && i === N - 1; if (fa && fb) continue; const wa = fa ? 0 : fb ? 1 : .5, wb = fb ? 0 : fa ? 1 : .5;
      a[0] += dx * g * wa; a[1] += dy * g * wa; b[0] -= dx * g * wb; b[1] -= dy * g * wb; }
    l.glow = clamp(l.glow + (l.on ? 1 : -1) / 14, 0, 1);
    return l;
  }
  const lampNear = (l, x, y) => { const [px, py] = l.pts[N]; return Math.abs(x * 2 + 1 - px) <= 7 && Math.abs(y * 4 + 2 - py - 2) <= 10; };
  function lampLines(l, { color = false } = {}) {
    const { cols, rows } = l, lay = () => new Array(cols * rows).fill(0), shade = lay(), bulb = lay(), cord = lay(), cx = cols;
    const dot = (g, x, y) => { x = near(x); y = near(y); if (x >= 0 && y >= 0 && x < cols * 2 && y < rows * 4) g[(y >> 2) * cols + (x >> 1)] |= BIT[x & 1][y & 3]; };
    for (let y = 0; y < 5; y++) dot(shade, cx, y);
    for (let y = 5; y < 19; y++) { const w = 4 + Math.floor((y - 5) * 13 / 13 + .5); for (let x = -w; x <= w; x++) dot(shade, cx + x, y); }
    for (let y = 0; y < 5; y++) for (let x = -5; x <= 5; x++) if (x * x + y * y <= 26) dot(bulb, cx + x, 20 + y);
    for (let i = 0; i < N; i++) { const a = l.pts[i], b = l.pts[i + 1]; for (let k = 0; k < 4; k++) dot(cord, a[0] + (b[0] - a[0]) * k / 4, a[1] + (b[1] - a[1]) * k / 4); }
    const [px, py] = l.pts[N]; for (let y = 0; y < 6; y++) { const w = y === 0 ? 1 : y === 5 ? 1 : 2; for (let x = -w; x <= w; x++) dot(cord, near(px) + x, near(py) + y); }
    const lit = l.glow > .5 ? '38;2;255;176;0' : '38;2;120;120;124';
    return Array.from({ length: rows }, (_, r) => { let s = '', f = '';
      for (let c = 0; c < cols; c++) { const i = r * cols + c, ch = cord[i] || shade[i] || bulb[i], want = color && !cord[i] && !shade[i] && bulb[i] ? lit : '', b = cord[i] ? cord[i] | shade[i] : shade[i] | bulb[i];
        if (ch && want !== f) { s += want ? `\x1b[${want}m` : '\x1b[39m'; f = want; } s += ch ? String.fromCharCode(0x2800 + b) : ' '; }
      return (s + (f ? '\x1b[39m' : '')).replace(/ +$/, ''); });
  }
  const mix = (a, b, p) => a.map((v, i) => near(v + (b[i] - v) * p));
  const lampColors = (l, from, to) => { const p = l.glow * l.glow * (3 - 2 * l.glow); return { bg: mix(from.bg, to.bg, p), fg: mix(from.fg, to.fg, p) }; };
  const LIGHT = { bg: [250, 250, 247], fg: [29, 29, 31] }, DARK = { bg: [40, 40, 40], fg: [255, 255, 255] };
  const bright = c => c[0] * .3 + c[1] * .59 + c[2] * .11 > 128, hex = c => '#' + c.map(v => v.toString(16).padStart(2, '0')).join('');

  async function main(args = process.argv.slice(2)) { throw Error('Unavailable in Eve'); }
  module.exports = { lampStart, lampStep, lampNear, lampLines, lampColors, main };

})();
