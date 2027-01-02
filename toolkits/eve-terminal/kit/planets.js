// Copyright (c) 2026 Ben Gordon (Benji, @benjix). MIT license. https://github.com/benjilx/cli-kit
// Six planets, or close to it: sun, earth, mars, jupiter, saturn, pluto. Each one is a real progress bar
// Watch them:  node planets.js          around a command:  node planets.js earth npm test
(function () {
  'use strict';
  const { stackKit, stackPen: { mix } } = require('./stack.js'), { rnd, clamp, ease, mod, hyp, sin } = require('./glitch.js').glitchPen, { cos, floor, abs, sqrt, atan2, asin, PI, max, min } = Math, W = [255, 255, 255];
  const sky = (seed, t, n = 16) => { const S = new Map(); for (let i = 0; i < n; i++) { const k = .3 + .7 * rnd(i + seed * 40, floor(t * 1.6 + rnd(i, seed) * 6)); S.set(`${floor(rnd(i, seed) * 60)},${floor(rnd(i, seed + 9) * 16)}`, [150 * k + 30, 156 * k + 30, 176 * k + 30, -1]); } return (x, y) => S.get(`${floor(x + 30)},${floor(y + 8)}`) || null; };
  // smooth noise that goes round, for land and clouds
  const soft = (x, y, s) => { const i = floor(x), j = floor(y), f = x - i, g = y - j, a = f * f * (3 - 2 * f), b = g * g * (3 - 2 * g), v = (p, q) => rnd(mod(p, 12) + s * 17, q + 40); return (v(i, j) * (1 - a) + v(i + 1, j) * a) * (1 - b) + (v(i, j + 1) * (1 - a) + v(i + 1, j + 1) * a) * b; };
  // the place on a ball: [across, 0 to 12 for one turn, and down, -1 to 1]
  const on = (X, Y, R, turn) => { const w = sqrt(max(.001, 1 - (Y / R) ** 2)); return [mod((asin(max(-1, min(1, X / R / w))) / PI + turn) * 6, 12), Y / R]; };
  const HEART = ['.###..###.', '####..####', '##########', '##########', '.########.', '..######..', '...####...', '....##....'], PROBE = ['', '#..##', '#####', '#..##'];
  const DRAW = {
    sun(t, p, u) { // its light gets to both sides
      const R = 6.2, back = sky(1, t, 8), far = 7.5 + 22 * p, pop = u < 0 ? 0 : 1 - clamp(u / .8);
      return (x, y) => { const d = hyp(x, y), a = atan2(y, x); if (d < R) { const n = soft(x * .45 + t * .7, y * .45 + 8, 1) * .6 + soft(x * .9 - t * .9, y * .9 + 4, 2) * .4; return mix(mix([255, 96, 24], [255, 226, 110], n * 1.7 - .35), W, pop * .6 + clamp((1.6 - d) / 5)).concat(5); }
        const edge = 1.3 + 1.1 * soft(a * 2.4 + 12, t * 1.6 + 8, 3) + pop * 2; if (d < R + edge) return [255, 122, 34, 4];
        const lane = floor((y + 8) / 2), s = abs(x), gust = far * (.8 + .2 * rnd(lane, 5)) + (u >= 0 ? 6 : 0); if (s > 8 && s < gust && abs(y) < 7) { const v = mod(s * .5 - t * 9 + rnd(lane, 3) * 20 + lane * 3, 7); if (v < 3.4 - 1.6 * (s / 30) && mod(floor(y + 8), 2) === 0) return mix([255, 214, 120], [220, 84, 34], s / 30).concat(3); } return back(x, y); };
    },
    earth(t, p, u) { // morning comes all the way round
      const R = 7.4, back = sky(2, t), q = t * .55 + 2.4, mx = 21 * cos(q), my = 4.4 * sin(q), behind = sin(q) < 0, glow = u < 0 ? 0 : 1 - clamp(u / .9);
      return (x, y) => { const d = hyp(x, y), moon = hyp(x - mx, y - my) < 1.9; if (moon && (!behind || d > R)) return [206, 206, 198, 7];
        if (d < R) { const [a, b] = on(x, y, R, t * .16), high = soft(a * .8, b * 2.2 + 9, 4) * .65 + soft(a * 1.7, b * 4 + 5, 5) * .35, land = high > .5, ice = abs(b) > .86, w = sqrt(1 - (y / R) ** 2), day = x / R < -cos(PI * clamp(p * .97 + .03)) * w, cloud = soft(a * 1.1 + t * .16, b * 5 + 12, 6) > .74;
          if (land && high < .53) return null; if (!day) return land ? (rnd(floor((x + 30) / 2), floor((y + 8) / 4) + floor(t * .55 * 2)) > .8 ? [255, 200, 100, 4] : [70, 84, 122, 3]) : [40, 54, 98, 2]; return (cloud || ice ? [240, 246, 250] : land ? [84, 178, 88] : [44, 124, 226]).concat(4); }
        if (d < R + 1.1 && x / d < -cos(PI * p)) return [120, 190, 255, 1]; if (glow && d < R + 2.6) return [150, 210, 255, 1]; for (let i = 1; i < 10; i++) { const r = q - i * .13; if (hyp(x - 21 * cos(r), y - 4.4 * sin(r)) < .6 && (sin(r) > 0 || d > R + 1)) return [110, 114, 126, 0]; } return back(x, y); };
    },
    mars(t, p, u) { // dust comes together, until there is a planet
      const R = 1.6 + 5.6 * ease(p), back = sky(3, t), hit = u < 0 ? 0 : 1 - clamp(u / .6);
      return (x, y) => { const d = hyp(x, y); if (d < R) { const [a, b] = on(x, y, R, t * .15), n = soft(a, b * 2.6 + 9, 7), cap = b < -.8, sh = .62 + .42 * clamp((4 - x) / 9); return mix((cap ? [250, 238, 226] : n > .6 ? [150, 62, 36] : n > .36 ? [214, 98, 52] : [240, 146, 88]).map(v => v * sh), W, hit * .5).concat(4); }
        const ry = y / .3, r = hyp(x, ry), a = atan2(ry, x), out = 29 - 12 * p; if (u < 0 && r > R + 1.5 && r < out && (y > 0 || d > R + .6)) { const n = floor(r * .62), v = rnd(mod(floor(a * 5.4 + t * 26 / (3 + r * .5) + n * .8), 34), n); if (v > .3 + .5 * p * (r / out)) return mix([250, 170, 104], [140, 62, 40], r / out).concat(y > 0 ? 5 : 2); }
        if (u >= 0) { for (const [r2, s, k] of [[12, 1.9, 0], [19, 1.15, 2.1]]) { const q = t * s + k; if (hyp(x - r2 * cos(q), y - r2 * .24 * sin(q)) < (k ? .9 : 1.3) && (sin(q) > 0 || d > R)) return [196, 178, 164, 6]; } } return back(x, y); };
    },
    jupiter(t, p, u) { // four moons come out, one for every quarter. The far one goes first, so none has to pass another
      const R = 7.5, cx = -19, back = sky(4, t), B = [[196, 142, 100], [240, 214, 178], [178, 104, 66], [250, 232, 204], [206, 146, 100], [232, 200, 160], [166, 112, 82]], M = [[25, 2.9, [150, 144, 150]], [14.5, 3.3, [186, 166, 142]], [4.5, 2.4, [214, 226, 236]], [-5, 2.6, [246, 222, 110]]];
      const red = (x, y) => { const X = x - cx; if (hyp(X, y) >= R) return false; const [a, b] = on(X, y, R, t * .3); return hyp((mod(a + 3, 12) - 6) / .72, (b - .267) / .25) < 1; };
      // a character has one color, so the dots around the spot are left out where they would turn red too
      const near = (x, y) => { const i = floor((x + 30) / 2) * 2 - 29.5, j = floor((y + 8) / 4) * 4 - 7.5; for (let k = 0; k < 8; k++) if (red(i + k % 2, j + (k >> 1))) return true; return false; };
      const at = M.map(([mx, r, c], i) => { const q = clamp((p - i * .25) / .22); return [cx + (mx - cx) * ease(q), .4 * sin(t * 2 + i), r + (u >= 0 ? .6 * sin(PI * clamp((u - (3 - i) * .09) / .35)) : 0), c, q]; });
      return (x, y) => { const X = x - cx, d = hyp(X, y); if (d < R) { if (red(x, y)) return [226, 74, 44, 5]; if (near(x, y)) return null; if ([-4, 0, 4].some(v => abs(y - v - .9 * sin(X * .7 - t * 3 + v)) < .5)) return null; const k = [0, 1, 4, 3, 2, 5, 6][max(0, min(3, floor((y + 8) / 4))) * 2]; return B[k].map(v => v * (.66 + .36 * clamp((5 - X) / 8))).concat(4); }
        for (const [px, py, r, c, q] of at) if (q > 0) { const e = hyp(x - px, y - py); if (e < r) return [...c, 5]; if (e < r + 2 && d > R + 1) return null; } return back(x, y); };
    },
    saturn(t, p, u) { // its rings go all the way round
      const R = 5.6, back = sky(5, t), q = .34, c = cos(q), s = sin(q), shine = u < 0 ? 0 : 1 - clamp(u / .6);
      return (x, y) => { const d = hyp(x, y), X = x * c + y * s, Y = -x * s + y * c; for (const [w, col] of [[22, [240, 212, 156]], [26, [176, 142, 96]], [17, [206, 170, 116]]]) { const e = hyp(X / w, Y / (w * .2)), a = mod(atan2(Y / .2, X) + PI * .5, 2 * PI) / (2 * PI); if (abs(e - 1) < .95 / (w * .2 + abs(X) * .35) && a < p && (Y > 0 || d > R + .5)) return mix(rnd(floor(a * 70 + t * 5), w) > .35 ? col : mix(col, W, .5), W, max(shine, u < 0 && p - a < .03 && d > R + 3 ? 1 : 0)).concat(Y > 0 ? 6 : 2); }
        if (d < R) { const n = soft(X * .22 + t * .5 + 6, Y * .7 + 9, 8); return mix([214, 156, 76], [255, 226, 150], n * .8 + clamp((1 - X) / 14)).map(v => v * (.72 + .3 * clamp((4 - x) / 7))).concat(4); } return back(x, y); };
    },
    pluto(t, p, u) { // a probe flies past, and we get to see its heart
      const R = 7.7, back = sky(6, t), at = floor(-1 + 54 * p), seen = at + 2, beat = u < 0 ? 0 : max(0, sin(u * 6)) ** 2, warm = mix([255, 244, 226], [255, 120, 136], beat * .85);
      return (x, y) => { const i = floor(x + 30), j = floor(y + 8), X = x - 1, d = hyp(X, y), q = i - at, c = floor(i / 2), ball = d < R;
        if (j < 4 && q > -2 && q < 7) return PROBE[j] && PROBE[j][q] === '#' ? [255, 214, 110, 9] : null; // nothing touches the probe
        if (ball) { if (u < 0 && floor(seen / 2) === c && j > 3) return [130, 226, 255, 8]; if (i >= seen) return mod(i + j, 2) ? null : [84, 84, 94, 2];
          const row = HEART[j - 4]; if (row && i > 25 && i < 36) { if (row[i - 26] === '#') return warm.concat(6); const r0 = j < 8 ? 0 : 4, k = (c - 13) * 2; if ([0, 1, 2, 3].some(r => HEART[r0 + r].slice(k, k + 2).includes('#'))) return null; }
          const n = soft(X * .4 + 9, y * .5 + 9, 9); return mix([124, 78, 60], [212, 164, 126], n * 1.2 - .1).map(v => v * (.72 + .3 * clamp((5 - X) / 9))).concat(4); }
        return j === 2 && i < at - 2 && mod(i, 4) === 0 && d > R + 1.6 ? [112, 118, 132, 0] : j === 2 ? null : back(x, y); };
    },
  };
  const K = stackKit('planets', 'Six planets, or close to it, and each one is a real progress bar.', DRAW, { sun: 'Sun', earth: 'Earth', mars: 'Mars', jupiter: 'Jupiter', saturn: 'Saturn', pluto: 'Pluto' });
  module.exports = { PLANETS: K.kinds, planetsLines: K.lines, planetsAll: K.all, main: K.main };

})();
