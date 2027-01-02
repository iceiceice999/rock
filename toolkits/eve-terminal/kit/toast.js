// Copyright (c) 2026 Ben Gordon (Benji, @benjix). MIT license. https://github.com/benjilx/cli-kit
// A toaster for slow commands: the bread browns while the command runs, and pops when it is done. Golden if it worked, burnt if it failed.
//   cli-kit toast npm test       runs it. The exit code is the command's own, and if it failed you see what it printed
//   cli-kit toast                a sample
//   toastLines(t, { end, ok, out, cols, bg, color })      the toaster t seconds in. end is when the command ended, and out is how long ago the toast was taken out
(function () {
  'use strict';
  const { pixels, pixelLines, pixelBox: box, pixelMix: mix } = require('./pixels.js');
  const ROWS = 18, clamp = v => Math.max(0, Math.min(1, v)), ease = p => p * p * (3 - 2 * p);
  const three = (a, b, c, p) => p < 1 ? mix(a, b, p) : mix(b, c, p - 1);
  // how far the slice is above its place in the toaster
  function lift(t, end) {
    if (end === null || t < end) { const p = clamp(t / .42); return 26 * (1 - p * p) + (t > .42 && t < .62 ? Math.sin((t - .42) / .2 * Math.PI) * 1.2 : 0); }
    const u = t - end; if (u < .27) { const q = 1 - u / .27; return 18 * (1 - q * q); }
    if (u < .5) { const q = (u - .27) / .23; return 18 - 9 * q * q; }
    if (u < .7) return 9 + Math.sin((u - .5) / .2 * Math.PI) * 1.8; if (u < .84) return 9 + Math.sin((u - .7) / .14 * Math.PI) * .6; return 9;
  }
  function toastLines(t, { end = null, ok = true, out = 0, cols = 43, bg = [40, 40, 40], color = true } = {}) {
    const g = pixels(cols, ROWS), c = cols / 2, done = end !== null && t >= end, u = done ? t - end : 0, up = lift(t, end) + (out > 0 ? out * out * 190 : 0);
    const heat = done ? clamp(1 - u / .5) : clamp((t - .3) / .5), brown = done ? (ok ? .72 + .28 * clamp(u / .2) : .72 + 1.28 * clamp(u / .22)) : .72 * (1 - Math.exp(-Math.max(0, t - .4) / 1.6));
    const jolt = done && u < .16 ? Math.sin(u / .16 * Math.PI) * 1.1 : t > .4 && t < .56 ? Math.sin((t - .4) / .16 * Math.PI) * .9 : 0, top = 20.5 - up;
    const slice = (x, y) => { const whole = (i) => Math.max(box(x, y, c, top + 4, 9.2 - i, 4 - i, 3.6 - i), box(x, y, c, top + 8.5, 7.8 - i, 6.5 - i, 1.4)), a = whole(0); if (a <= 0) return null;
      const inner = whole(1.35), mid = 1 - clamp(Math.sqrt((x - c) * (x - c) + (y - top - 7.5) * (y - top - 7.5)) / 9), b = clamp(brown) * (.8 + .3 * mid) + Math.max(0, brown - 1);
      const spot = !ok && done ? clamp(1 - u / 1.5) * [.9, 0, 0, 0, 0, 0, 0, .7, 0, 0, 0, 0, 0][(Math.floor(x) * 7 + Math.floor(y - top) * 11) % 13] * mid : 0;
      const k = mix(three([206, 146, 76], [150, 84, 32], [64, 44, 36], b), three([252, 233, 190], [222, 146, 62], [30, 22, 20], b), inner); return [...mix(k, [255, 106, 28], spot), a]; };
    // steam, or smoke
    if (done && out <= 0) { const life = ok ? 1.5 : 1.7, n = ok ? 5 : 8; for (let i = 0; i < n; i++) { const a = u - .3 - i * (ok ? .13 : .11), q = a / .85; if (a <= 0 || q >= 1 || u > life) continue;
      const px = c + ((i * 5) % 13 - 6) * 1.15 + Math.sin(a * 5 + i * 2) * 1.2, py = 11 - q * 12, r = 1.2 + q * (ok ? 1.6 : 2.6), k = Math.sin(Math.PI * q) * (ok ? .42 : .75);
      g.paint(px - 5, py - 5, px + 5, py + 5, (x, y) => { const d = Math.sqrt((x - px) * (x - px) + (y - py) * (y - py)) / r; return d > 1.6 ? null : [...(ok ? [235, 235, 240] : [112, 108, 110]), k * ease(clamp(1.6 - d))]; }); } }
    g.paint(c - 11, top - 1, c + 11, 21, slice);
    // the glow over the slot
    if (heat > 0) g.paint(c - 12, 13, c + 12, 21, (x, y) => [255, 132, 34, .42 * heat * clamp((y - 13) / 7) * clamp((y - 13) / 7) * clamp((11.5 - Math.abs(x - c)) / 3)]);
    const y0 = jolt; g.paint(c - 14, 34, c + 14, 36, (x, y) => [44, 45, 49, Math.max(box(x, y, c - 10, 34.6, 2.4, 1.1, .6), box(x, y, c + 10, 34.6, 2.4, 1.1, .6))]);
    // the lever
    const down = done ? clamp(1 - u / .09) : ease(clamp((t - .1) / .32)), ly = 23.5 + 7 * down + y0;
    g.paint(c + 14, 21, c + 20, 35, (x, y) => [150, 154, 163, box(x, y, c + 16.6, ly, 2.2, 1.3, 1)]);
    g.paint(c - 17, 18, c + 17, 36, (x, y) => { const a = box(x, y, c, 27 + y0, 15.5, 7.5 - y0 * .15, 4.2); if (a <= 0) return null; const p = clamp((y - 19.5 - y0) / 15);
      let k = p < .16 ? mix([255, 255, 255], [214, 219, 226], p / .16) : p < .7 ? mix([214, 219, 226], [158, 165, 176], (p - .16) / .54) : mix([158, 165, 176], [104, 110, 121], (p - .7) / .3); if (heat > 0 && p < .12) k = mix(k, [255, 176, 92], heat * .7 * clamp((12 - Math.abs(x - c)) / 3)); return [...k, a]; });
    // the slot, and the window in the front
    g.paint(c - 11, 19, c + 11, 22, (x, y) => [...mix([34, 30, 30], [255, 138, 38], heat), box(x, y, c, 20.4 + y0, 9.8, .7, .6)]);
    const wy = 28 + y0, win = (x, y) => box(x, y, c, wy, 10.5, 4.6, 1.8);
    g.paint(c - 12, 22, c + 12, 34, (x, y) => [66, 70, 78, box(x, y, c, wy, 11.5, 5.6, 2.6)]);
    g.paint(c - 12, 22, c + 12, 34, (x, y) => { const a = win(x, y); if (a <= 0) return null; let k = mix([27, 22, 22], [96, 34, 12], heat); const s = slice(x, y); if (s) k = mix(k, mix(s, [255, 120, 30], .16 * heat), s[3]);
      const e = Math.min(Math.abs(y - wy + 3.5), Math.abs(y - wy - 3.5)), hum = .9 + .1 * Math.sin(t * 5 + x * .5); return [...mix(k, mix([88, 82, 82], [255, 150, 44], heat), clamp(1.15 - e) * (.55 + .45 * heat) * (heat > 0 ? hum : 1)), a]; });
    return pixelLines(g, { color, bg });
  }
  const status = (name, t, end, ok, last, wide) => { const cut = (s, n) => [...s].length > n ? [...s].slice(0, n - 1).join('') + '…' : s, s = v => (v < 60 ? `${(Math.floor(v * 10 + .5) / 10).toFixed(1)}s` : `${Math.floor(v / 60)}m ${Math.floor(v % 60)}s`);
    return end === null || t < end ? [` ${cut(name, wide - 12)}  \x1b[2m${s(t)}\x1b[22m`, last ? ` \x1b[2m${cut(last, wide - 2)}\x1b[22m` : ''] : [ok ? ` \x1b[32m✔\x1b[39m ${cut(name, wide - 16)}  \x1b[2m${s(end)}\x1b[22m` : ` \x1b[31m✘\x1b[39m ${cut(name, wide - 24)} failed  \x1b[2m${s(end)}\x1b[22m`, last ? ` \x1b[2m${cut(last, wide - 2)}\x1b[22m` : '']; };
  // the sample: one that burns, and one that does not. Gives the lines s seconds in, and null when it is over
  const SAMPLE = [[1.9, false, 'login.test.js: expected 200, got 500'], [2.1, true, '42 passed']];
  function toastSample(s, o = {}) {
    let at = 0; for (let i = 0; i < 2; i++) { const [end, ok, last] = SAMPLE[i], stay = i ? end + 2.9 : end + 1.95, t = s - at; if (t < stay) { const out = i ? 0 : Math.max(0, t - end - 1.6); return [...toastLines(t, { ...o, end, ok, out }), '', ...status('npm test', t, end, ok, t >= end ? last : '', o.cols || 43)]; } at += stay; }
    return null;
  }
  async function main(args = process.argv.slice(2)) { throw Error('Unavailable in Eve'); }
  module.exports = { toastLines, toastSample, main };

})();
