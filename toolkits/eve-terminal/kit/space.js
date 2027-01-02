// Copyright (c) 2026 Ben Gordon (Benji, @benjix). MIT license. https://github.com/benjilx/cli-kit
// Six loaders from space: moon, eclipse, saturn, blackhole, comet, landing. Each one is a real progress bar
// Watch them:  node space.js          around a command:  node space.js eclipse npm test
//   spaceLines(kind, t, { p, end, bg, color })     four lines, 47 wide. p is 0 to 1, and end is when the job was done
(function () {
  'use strict';
  const { stackLines, stackRun } = require('./stack.js'), { rnd, clamp, ease, mod, hyp, seg, sin, WHITE, GREEN } = require('./glitch.js').glitchPen;
  const cos = Math.cos, floor = Math.floor, abs = Math.abs, PI = Math.PI, mix = (a, b, p) => a.map((v, i) => v + (b[i] - v) * p), GOLD = [255, 206, 84], HOT = [255, 140, 40];
  // a few stars behind each one. They twinkle, but stay where they are
  const sky = (seed, t, n = 15) => { const S = new Map(); for (let i = 0; i < n; i++) { const k = .3 + .7 * rnd(i + seed * 40, floor(t * 1.6 + rnd(i, seed) * 6)); S.set(`${floor(rnd(i, seed) * 60)},${floor(rnd(i, seed + 9) * 16)}`, [150 * k + 30, 156 * k + 30, 176 * k + 30, -1]); } return (x, y) => S.get(`${floor(x + 30)},${floor(y + 8)}`) || null; };
  const DRAW = {
    moon(t, p, u) { // it goes from new to full on its way across
      const cx = -21 + 42 * ease(p), cy = 2.6 * (2 * ease(p) - 1) ** 2 - .6, R = 7.1, back = sky(1, t), C = [[-2.4, -2, 1.7], [2.2, 1.4, 2.1], [-1, 3.4, 1.3], [3.4, -3, 1.2], [-4.2, 1.4, 1.1]], glow = u < 0 ? 0 : clamp(u / .3);
      return (x, y) => { const X = x - cx, Y = y - cy, d = hyp(X, Y); if (d < R) { const w = Math.sqrt(1 - (Y / R) ** 2), lit = X / R > cos(PI * p) * w - .001; if (!lit) return [66, 70, 84, 2]; const dent = C.some(([a, b, r]) => hyp(X - a, Y - b) < r); return dent ? [158, 152, 138, 3] : [250, 246, 226, 3]; }
        if (glow && d < R + 2.4 && d > R + 1.2 && mod(floor(Math.atan2(Y, X) * 6 + t * 3), 2)) return [250, 240, 190, 1]; return back(x, y); };
    },
    eclipse(t, p, u) { // the moon slides over the sun, and at the end only the light around it is left
      const R = 6.4, mx = -15.4 * (1 - p), full = clamp((p - .9) / .1), back = sky(2, t), flash = u < 0 ? 0 : clamp(1 - u / .35);
      return (x, y) => { const d = hyp(x, y), m = hyp(x - mx, y) < R + .25, a = Math.atan2(y, x);
        if (d < R) return m ? (hyp(x - mx, y) > R - .8 && full < 1 ? [84, 74, 62, 4] : null) : mix([255, 170, 40], [255, 236, 150], clamp(1.2 - d / R)).concat(3);
        if (m && x < 0 && d > R + .3 && full < .5) return hyp(x - mx, y) > R - .75 ? [96, 96, 108, 2] : null;
        if (full > 0) { const e = hyp(x / 3.6, y / 1.15), ray = 5.4 + 3.4 * full * (.45 + .55 * abs(sin(a * 5 + .5 * sin(t * 1.3)))) + flash * 2; if (d < R + 1.3) return [255, 255, 255, 5]; if (e < ray && rnd(floor(a * 26), floor(d * .8 - t * 7)) > .18 + .5 * (e / ray)) return mix([255, 246, 222], HOT, clamp((d - R) / 15)).concat(2); }
        else { const w = 1.2 + .5 * sin(t * 4); if (d > R + 1.4 && d < R + 3.4 + w && mod(a / (2 * PI) * 14 + t * .5, 1) < .28) return [...GOLD, 1]; } return back(x, y); };
    },
    saturn(t, p, u) { // the rings are drawn, one turn from start to end
      const R = 5.6, tilt = -.2, ct = cos(tilt), st = sin(tilt), back = sky(3, t), shine = u < 0 ? 0 : 1 - clamp(u / .5);
      return (x, y) => { const X = x * ct + y * st, Y = -x * st + y * ct, d = hyp(X, Y), rx = X, ry = Y / .27, r = hyp(rx, ry), a = mod(Math.atan2(ry, rx) + PI, 2 * PI) / (2 * PI), ring = r > 8.6 && r < 25 && !(r > 16.6 && r < 18.2) && a < p, front = Y > 0;
        if (ring && (front || d > R)) { const n = floor(r * .8), spin = rnd(floor(a * 90 + t * (26 / Math.sqrt(r)) * 1.6), n), c = r < 16.6 ? mix([226, 186, 116], [255, 232, 180], spin) : mix([150, 128, 104], [196, 172, 140], spin); return mix(c, WHITE, abs(a - p) < .02 && u < 0 ? .9 : shine * .7).concat(front ? 4 : 2); }
        if (d < R) { const b = mod(floor((Y + .5 * sin(X * .5 + t * 2)) * .8 + 9), 3), sh = .62 + .38 * clamp((3 - X) / 7 + .2); return [[232, 150, 74], [250, 190, 112], [214, 124, 60]][b].map(v => v * sh).concat(3); } return back(x, y); };
    },
    blackhole(t, p, u) { // it pulls the light in, and gets brighter the more it eats
      const far = 9 + 20 * p, back = sky(4, t, 22), beam = u < 0 ? 0 : 1 - clamp((u - .1) / .7);
      return (x, y) => { const d = hyp(x, y), ry = y / .17, r = hyp(x, ry), hole = d < 4.3, over = hyp(x / 1.02, (y + .2) / 1.02), a = Math.atan2(ry, x);
        if (r > 5 && r < far && (y > .9 || d > 4.6) && abs(y) < 4.2) { const v = rnd(floor(a * 5 + t * 34 / (2 + r * .32)), floor(r * .55)); if (v > .12 + .42 * (r / far) ** 2) return mix([255, 250, 226], r < far * .55 ? HOT : [214, 62, 24], clamp((r - 6) / (far - 6) * 1.25)).concat(6); }
        if (over > 4.6 && over < 6.7 && y < .6) return mix([255, 236, 190], HOT, clamp((over - 4.6) / 2.1) * (.6 + .4 * rnd(floor(a * 8 + t * 14), 3))).concat(4); if (hole) return null; if (over > 4.6 && over < 5.5) return [220, 96, 34, 3];
        if (beam && abs(x) < .3 + beam * .8 && abs(y) > 5.6) return [190, 226, 255, 5]; const q = back(x, y); if (q) return q;
        for (let i = 0; i < 7; i++) { const s = mod(t * .42 + i / 7, 1), R = 30 * (1 - s ** 2) + 5, b = i * 2.4 + s * s * 5; if (u < 0 && hyp(x - R * cos(b), y - R * .26 * sin(b)) < .8) return [240, 240, 255, 5]; } return null; };
    },
    comet(t, p, u) { // its tail is the bar
      const hx = -27 + 50 * p, hy = 1.6 * sin(p * 5 + .6), back = sky(5, t), pop = u < 0 ? 0 : clamp(u / .45);
      return (x, y) => { if (pop) { const d = hyp(x - hx, y - hy), a = Math.atan2(y - hy, x - hx); if (d < 2.6 + 1.6 * (1 - pop)) return [255, 255, 255, 6]; if (pop < 1 && d > pop * 9 && d < pop * 13 && mod(a / (2 * PI) * 12, 1) < .4) return [...GOLD, 5]; const s = abs(x - hx) < .6 ? abs(y - hy) : abs(y - hy) < .6 ? abs(x - hx) * .7 : 99; if (s < 5.6 + .8 * sin(t * 7)) return [255, 255, 255, 5]; }
        const X = hx - x, d = hyp(x - hx, y - hy); if (d < 2.5) return [255, 255, 255, 6]; if (d < 3.7) return [170, 232, 255, 5];
        const cy = 1.6 * sin((x + 27) / 50 * 5 + .6), w = 3.3 * clamp(1 - X / 62) + .4; if (X > 0 && x > -29.6 && abs(y - cy) < w) { const n = rnd(floor(x * .5 + t * 26), floor((y - cy) * 1.3 + 40)); if (n > .1 + .62 * clamp(X / 50)) return mix([190, 240, 255], [36, 110, 214], clamp(X / 40 + abs(y - cy) / w * .35)).concat(3); } return back(x, y); };
    },
    landing(t, p, u) { // a booster comes home. It is upright by the time it gets there
      const q = 1 - (1 - p) ** 1.55, x0 = -25 + 45 * q, y0 = -3.4 + 5.9 * (1 - (1 - p) ** 2), lean = -.95 * (1 - p) ** 1.1, c = cos(lean), s = sin(lean), back = sky(6, t), legs = clamp((p - .82) / .14), burn = u < 0, fl = 4.6 + 2 * rnd(floor(t * 24), 3) + 2 * (1 - p);
      return (x, y) => { const dx = x - x0, dy = y - y0, X = dx * c - dy * s, Y = dx * s + dy * c;
        if (abs(X) < 1.6 && Y > -5 && Y < 3.4) return Y < -3.4 && abs(X) > (Y + 5.5) * .8 ? null : Y > 1.2 && Y < 2.2 ? [40, 44, 54, 6] : Y < -2.2 ? [255, 70, 60, 6] : [240, 242, 248, 6];
        if (legs && abs(abs(X) - 1.6 - (Y - 1.6) * 1.1 * legs) < .8 && Y > 1.6 && Y < 4.8) return [170, 176, 188, 5]; if (burn && Y >= 3.4 && Y < 3.4 + fl && abs(X) < 1.7 * (1 - (Y - 3.4) / fl) + .3) return Y < 5 ? [255, 250, 220, 5] : mix(GOLD, [255, 92, 30], clamp((Y - 5) / 3)).concat(5);
        if (y > 7 && x > 9 && x < 30) return mod(floor(x), 4) < 2 && u >= 0 ? [...(mod(floor(t * 5) + floor(x / 4), 2) ? GOLD : [120, 126, 138]), 2] : [120, 126, 138, 2]; if (y > 7) return mod(floor(x), 3) ? [70, 74, 84, 0] : null;
        const near = clamp((p - .84) / .16), dust = u < 0 ? near : clamp(1 - (u - .1) / .8); if (dust && y > 3.6 && y < 7) { const far = abs(x - x0); if (far > 2.4 && far < 4 + 11 * (u < 0 ? near : 1) && rnd(floor(x - Math.sign(x - x0) * t * 22), floor(y)) < .62 * dust * clamp(1.4 - far / 15) * clamp((y - 2.4) / 3)) return [176, 170, 160, 3]; }
        const bx = (x + 25) / 45, by = -3.4 + 5.9 * (1 - (1 - (1 - (1 - clamp(bx)) ** (1 / 1.55))) ** 2); if (x < x0 - 2 && x > -30 && abs(y - by) < .55 && mod(floor(x), 4) < 1 && u < 1.2) return [112, 118, 132, 0]; return back(x, y); };
    },
  };
  const SPACE = Object.keys(DRAW), NAME = { moon: 'Moon', eclipse: 'Eclipse', saturn: 'Saturn', blackhole: 'Black hole', comet: 'Comet', landing: 'Landing' };
  const row = (kind, t, { p = 0, end = null, ok = true, known = true } = {}) => { if (!DRAW[kind]) throw new Error(`No space loader called "${kind}". Try: ${SPACE.join(', ')}`); const over = end !== null && t >= end, u = over && ok ? t - end : -1; return { fn: DRAW[kind](over && !ok ? end : t, u >= 0 ? 1 : p, u), name: NAME[kind], note: over ? (ok ? '✔ done' : '✖ failed') : known ? `${floor(p * 100 + 1e-6)}%` : 'working', ink: over ? (ok ? GREEN : [255, 86, 86]) : undefined }; };
  const spaceLines = (kind, t, o = {}) => stackLines([row(kind, t, o)], o), spaceAll = (t, o = {}) => stackLines(SPACE.map(k => row(k, t, { p: clamp(.05 + t / 5.6), end: 5.32 })), o);
  const main = (args = process.argv.slice(2)) => { throw Error('Unavailable in Eve'); };
  module.exports = { SPACE, spaceLines, spaceAll, main };

})();
