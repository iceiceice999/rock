// Copyright (c) 2026 Ben Gordon (Benji, @benjix). MIT license. https://github.com/benjilx/cli-kit
// Six optical illusions: bulge, spiral, tunnel, moire, waves, hidden. Each one is a real progress bar
// Watch them:  node illusion.js          around a command:  node illusion.js spiral npm test
(function () {
  'use strict';
  const { stackKit, stackPen: { mix } } = require('./stack.js'), { rnd, clamp, ease, mod, hyp, sin } = require('./glitch.js').glitchPen, { cos, floor, abs, atan2, sqrt, PI, max, min } = Math, W = [246, 248, 252], G = [120, 126, 140], ON = [255, 92, 72], DONE = [48, 209, 88];
  const DRAW = {
    bulge(t, p, u) { // a ball goes along under the board
      const cx = -34 + 68 * p, R = 12; return (x, y) => { const X = x - cx, d = hyp(X, y * 1.25) / R; let a = x, b = y, up = 0; if (d < 1) { const k = .42 + .58 * d ** 1.4; a = cx + X * k; b = y * k; up = 1 - d; } const q = mod(floor((a + 60) / 3) + floor((b + 30) / 3), 2); if (!q) return null; const done = u >= 0 ? clamp((u - (x + 30) / 60 * .5) * 5) : 0; return mix(x < cx ? mix(W, [96, 214, 255], .65) : G, W, up * 1.3).map((v, i) => v + ([110, 236, 160][i] - v) * done * max(0, 1 - (u - .5) * .9)).concat(2); }; },
    spiral(t, p, u) { // it pulls you in
      const turn = t * 3.2 + (u >= 0 ? 6 * ease(clamp(u / 1.2)) : 0); return (x, y) => { const X = x / 1.9, d = hyp(X, y), a = atan2(y, X), r = Math.log(d + .7) * 3.1, v = mod((a * 2 + r * 1.55 + turn) / (2 * PI), 1), far = 2 + 15 * p; if (v > .5) return null; if (d > far) return mod(floor(x) + floor(y), 2) ? [84, 88, 100, 0] : null; return mix(mix([255, 226, 120], ON, d / 9), [180, 34, 70], clamp((d - 8) / 7)).concat(2); }; },
    tunnel(t, p, u) { // it goes in and in, and there is a light at the end
      const go = t * 1.5, light = .4 + 2.7 * p ** 2 + (u >= 0 ? 2.4 * sin(PI * clamp(u / .8)) : 0); return (x, y) => { const X = x - 5 * sin(t * .8) * (1 - p), Y = y - 1.6 * sin(t * 1.1) * (1 - p), d = max(abs(X) / 3.6, abs(Y)); if (hyp(X / 2.2, Y) < light) return [255, 250, 226, 4]; const z = 7 / (d + .25) + go, a = floor(mod(atan2(Y * 3.6, X) / (2 * PI) + .5, 1) * 12), v = mod(floor(z * 2) + a, 2); return v ? mix([52, 74, 120], [150, 206, 255], clamp(d / 7)).concat(2) : null; }; },
    moire(t, p, u) { // two sets of rings, until they are one
      const gap = 12.5 * (1 - p), s = u < 0 ? 0 : 1; return (x, y) => { const q = y + 1.2 * sin(t * 1.3) * (1 - p), a = hyp((x - gap), q), b = hyp((x + gap), q), A = mod(a - t * 2.6, 3) < 1.35, B = mod(b - t * 2.6, 3) < 1.35; if (A !== B) return s ? null : A ? [96, 206, 255, 1] : [255, 120, 96, 1]; return A && B ? (s ? mix(DONE, W, clamp(1 - u / .8)) : W).concat(2) : null; }; },
    waves(t, p, u) { // flat lines that are not flat
      const at = -36 + 72 * p; return (x, y) => { const k = Math.exp(-(((x - at) / 11) ** 2)), swell = u >= 0 ? 1.7 * sin(x * .22 - u * 9) * max(0, 1 - u / 1.7) : 0, Y = y + (4.6 * k * cos((x - at) * .33)) + .55 * sin(x * .3 - t * 2.4) + swell, line = mod(Y + 40, 2.7) < 1.25; if (!line) return null; const h = clamp(.5 + .5 * sin((x - at) * .33 + 1) * k * 1.4); return (x < at ? mix([255, 196, 84], W, h) : mix(G, W, k)).concat(1); }; },
    hidden(t, p, u) { // stop it, and there is nothing there
      const cx = -23 + 46 * p, r = 6.8; return (x, y) => { const X = floor(x + 30), Y = floor(y + 8), inA = hyp(x - cx, y) < r, step = floor(t * 13), v = inA ? rnd(X - step + 400, Y + 90) : rnd(X, Y + 7), on = v > .52; if (!on) return null; if (u >= 0) { const g = clamp(u / .25); return inA ? mix(W, DONE, g).concat(2) : mix(W, [112, 118, 132], g).concat(1); } return [226, 230, 238, 1]; }; },
  };
  const K = stackKit('illusion', 'Six optical illusions, and each one is a real progress bar.', DRAW, { bulge: 'Bulge', spiral: 'Spiral', tunnel: 'Tunnel', moire: 'Moiré', waves: 'Waves', hidden: 'Hidden' });
  module.exports = { ILLUSIONS: K.kinds, illusionsLines: K.lines, illusionsAll: K.all, main: K.main };

})();
