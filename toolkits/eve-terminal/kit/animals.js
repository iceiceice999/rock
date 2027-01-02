// Copyright (c) 2026 Ben Gordon (Benji, @benjix). MIT license. https://github.com/benjilx/cli-kit
// Six glitch animals, three rows each: cheetah, bat, shark, python, frog, spider. They run, flap, leap, and crawl until the job is done
// Watch them:  node animals.js          around a command:  node animals.js cheetah npm test
//   animalLines(kind, t, { text, said, end, bg, color })     three lines, 47 wide, t seconds in. end is when the job was done
(function () {
  'use strict';
  const { sheet, sheetRun } = require('./sheet.js');
  const { paint, seg, rnd, near, clamp, ease, mod, hyp, sin, WHITE, RED, CYAN, GOLD, GREEN, GRAY } = require('./glitch.js').glitchPen;
  const { cos, abs, floor, sqrt, max, min, PI } = Math, mix = (a, b, p) => a + (b - a) * p, W = o => [...WHITE, o], R = o => [...RED, o], G = o => [...GRAY, o], Y = o => [...GOLD, o], C = o => [...CYAN, o];
  // a leg from hip to foot, with a knee. bend is how far the knee goes, and which way
  const leg = (hx, hy, fx, fy, long, bend = 1) => { const d = hyp(fx - hx, fy - hy) || 1, h = min(2.6, sqrt(max(0, long * long - d * d)) / 2) * bend; return [hx, hy, (hx + fx) / 2 - (fy - hy) / d * h, (hy + fy) / 2 + (fx - hx) / d * h, fx, fy]; };
  const onLeg = (x, y, l, r) => min(seg(x, y, l[0], l[1], l[2], l[3]), seg(x, y, l[2], l[3], l[4], l[5])) < r;
  // each one gives the color of a dot, from the middle: x is -30 to 30, y is -6 to 6. u is the time since it was done, or -1
  const DRAW = {
    cheetah(t, u) { // a full gallop: it folds up, and it stretches out
      const run = u < .22, a = t * 2 * PI * 2.5, e = run ? cos(a) : .1, stop = ease(clamp((u - .22) / .3)), bx = u < 0 ? 5 * sin(t * 1.9) + 1 : run ? mix(5 * sin((t - u) * 1.9) + 1, 0, u / .22) : 3 * sin(PI * stop) * (1 - stop), L = 6.6 + 2.3 * e, by = run ? -.9 - 1.1 * sin(a) : -.8;
      const hip = [bx - L, by + .3], sh = [bx + L, by - .3], mid = [bx, by - .5 + 1.5 * e], legs = [];
      for (const [i, off] of [[0, 0], [1, .75]]) { const f = a - off;
        legs.push([run ? leg(sh[0], sh[1] + 1, sh[0] - 1 + 8.6 * cos(f), 5.2 - 4 * max(0, -sin(f)), 9.5, -1) : leg(sh[0], sh[1] + 1, sh[0] + (i ? -2.6 : .8), 5.2, 6.4, -1), i], [run ? leg(hip[0], hip[1] + 1, hip[0] + 1 - 8.6 * cos(f + .5), 5.2 - 4 * max(0, sin(f + .5)), 9.5, 1) : leg(hip[0], hip[1] + 1, hip[0] + (i ? 2.4 : -1), 5.2, 7, 1), i]); }
      const hx = sh[0] + 4.6, hy = sh[1] - 2.3 + (run ? .5 * sin(a + 1) : 0), way = i => (run ? sin(a - i * .9) * 1.3 : -i * 1.1 * stop), tail = [0, 1, 2, 3].map(i => [hip[0] - 1 - i * (run ? 4 : 2.6), hip[1] - .6 - i * .3 + way(i)]), far = t * 74, still = u >= .9, tape = u >= .1;
      return (x, y) => {
        if (hyp(x - hx - .9, y - hy + .4) < .55) return null; if (hyp((x - hx) / 1.15, y - hy) < 1.9 || hyp(x - hx - 2.2, y - hy - .6) < 1.15 || hyp(x - hx + 1.1, y - hy + 1.9) < .85) return W(5);
        if (tape && seg(x, y, sh[0] + 1.6, sh[1] - 2.2, sh[0] + 1.6, sh[1] + 2.4) < .95) return R(5);
        if (tape && u < .62) { const k = sh[0] - x, len = min(1, (u - .1) * 6) * 24, drop = clamp((u - .34) / .28) ** 2; if (k > 0 && k < len && abs(y - sh[1] + 3.2 + sin(k * .42 - t * 30) * 1.1 - drop * 11) < .7) return R(7); }
        const d = min(seg(x, y, ...hip, ...mid) - .1, seg(x, y, ...mid, ...sh)); if (d < 1.9 || seg(x, y, ...sh, hx, hy) < 1.2) { const sx = near(x - bx), sy = near(y - by); return d < 1.3 && mod(sx + sy * 2, 5) === 0 && mod(sy, 2) === 0 ? null : W(4); }
        for (const [l, i] of legs) if (onLeg(x, y, l, i ? .8 : .95)) return i ? G(2) : W(3);
        for (let i = 0; i < 3; i++) if (seg(x, y, ...tail[i], ...tail[i + 1]) < .85) return i === 2 ? R(3) : W(3);
        if (u < .5) { if (run) for (let i = 0; i < 5; i++) { const n = [-5.2, -3.2, -.8, 1.8, 3.6][i], v = far * (.9 + i * .13), k = floor((x + v) / 34), s = mod(x + v, 34); if (abs(y - n) < .5 && s < 5 + 9 * rnd(k, i) && rnd(k, i + 40) < .6) return G(0); }
          const push = run ? hip[0] + 1 - 6 : sh[0] + 3; for (let i = 0; i < 6; i++) { const l = mod(t * 3 + i / 6, 1), kx = push - (run ? 1 : -.6) * l * 13, ky = 5 - 5 * l * rnd(floor(t * 3 + i / 6), i); if (hyp(x - kx, y - ky) < .7) return Y(1); } }
        return y > 5 ? (still ? G(0) : mod(x + far, 11) < 8 ? G(0) : null) : null; };
    },
    bat(t, u) { // it flaps about, and comes right at you
      if (u >= .14) { const v = u - .14, sway = .3 * sin(v * 13) * max(0, 1 - v / .7), wrap = ease(clamp(v / .3)); // it hangs up
        return (x, y) => { if (y < -5 && abs(x) < 17) return G(1); const X = x - sway * (y + 5) * 1.5; if (hyp(abs(X) - 1.6, y + 4.5) < .8) return G(2);
          if (y > 2) { if (hyp(abs(X) - 1.5, y - 3.5) < .55) return null; if (hyp(X / 1.75, y - 3.2) < 1.8) return W(5); for (const s of [-1, 1]) if (seg(X, y, s * 2, 4, s * 2.8, 5.8) < .85) return W(5); return null; }
          const w = mix(13, 6, wrap) * (y < -1.5 ? 1 - .3 * ((y + 1.5) / 2.7) ** 2 : 1 - .45 * ((y + 1.5) / 3.5) ** 2); return abs(X) < w && y > -4.2 ? (abs(X) < .6 && y > -3 ? null : G(4)) : null; }; }
      const T = t, q = mod(T + .5, 2.15), near_ = q > 1.2 && q < 1.85 ? sin(PI * (q - 1.2) / .65) ** 1.4 : 0, S = .92 + 1.25 * near_, bx = (12 * sin(T * 2.35) + 3 * sin(T * 5.9)) * (1 - near_), by = (1.6 * sin(T * 4.3 + 1)) * (1 - near_) + .7 * near_, w = T * 2 * PI * 3.4, up = sin(w), tip = sin(w - .9), tilt = .16 * cos(T * 2.35) * (1 - near_), jaw = near_ > .35;
      return (x, y) => { const X = (x - bx) / S, V = (y - by) / S, a = X * cos(tilt) + V * sin(tilt), b = V * cos(tilt) - X * sin(tilt), m = abs(a);
        if (hyp(m - (jaw ? 1.3 : 1.1), b + .55) < (jaw ? .62 : .5)) return jaw ? R(6) : null; if (jaw && hyp(a / 1.4, b - 1.15) < .85) return abs(m - .75) < .32 && b < 1.4 ? W(6) : null;
        if (m < 2.7 && b < -1 && b > -4.4 && abs(m - 1.7) < (b + 4.4) * .42) return W(5); if (hyp(a / 1.12, b * .95) < 2.6) return W(5);
        const reach = 15.5 - 2.2 * max(0, -up); if (m < 1.8 || m > reach) return null; const f = (m - 1.8) / (reach - 1.8), top = -(f < .45 ? up * 5 * (f / .45) : mix(up * 5, tip * 4.2 - 1, (f - .45) / .55)) - .6, thick = 5.2 * (1 - f) ** .8 + .7 + .9 * abs(sin(f * PI * 3));
        return b > top && b < top + thick ? (b < top + 1.1 ? W(4) : abs(mod(f * 3, 1) - .02) < .07 ? W(4) : G(3)) : null; };
    },
    shark(t, u) { // the fin first, then all of it
      const len = 2.05, n = floor(t / len), q = mod(t, len), way = n % 2 ? -1 : 1, calm = u < 0 ? 1 : 1 - ease(clamp(u / .85)), tw = u < 0 ? t : t - u + (u < .85 ? u - u * u / 1.7 : .425), sea = x => 3.7 + (.35 + .5 * calm) * sin(x * .33 + tw * 6) + .35 * calm * sin(x * .8 - tw * 9);
      const body = (x, y, cx, cy, turn, open, beat) => { const ca = cos(turn), sa = sin(turn), a = (x - cx) * ca + (y - cy) * sa, b = (y - cy) * ca - (x - cx) * sa, bend = a < 0 ? sin(beat) * .012 * a * a : 0, v = b - bend;
        if (hyp(a - 7.2, v + 1.2) < .55 || (abs(v) < 1.2 && abs(a - 3) < .5)) return null;
        const h = 3.1 * sqrt(max(0, 1 - (a / (a > 0 ? 12.5 : 13.5)) ** 2)) * (a < -6 ? .72 : 1); if (open > .1 && a > 4.5 && v > .2) { const g = .2 + (a - 4.5) * .5 * open; return v > g && v < g + 1.5 && a < 10.4 ? W(6) : v <= g && v < .9 && a < 10.5 && mod(floor(a), 2) === 0 ? W(6) : null; }
        if (abs(a) < 13 && abs(v) < h) return v > .9 && a > -7 ? W(6) : W(5);
        if (a > -3.4 && a < 2 && v < -2 && v > -2.4 - (2 - a) * .72 && a > -3.4 + (v + 6) * -.25) return W(5); if (a > .5 && a < 4 && v > 1.8 && v < 2 + (4 - a) * .9) return G(5);
        if (a < -11 && a > -16 && abs(abs(v) - (-11 - a) * .95) < 1.15) return W(5); return null; };
      if (u >= .12) { const v = u - .12, k = ease(clamp(v / .25)), cx = mix(-6, -3.4, k), cy = mix(-1.5, 1.1, k) + 1.1 * sin(v * 14) * max(0, 1 - v / .7) ** 2, thrash = .22 * sin(v * 30) * max(0, 1 - v / .6);
        return (x, y) => { const s = sea(x); if (y < s) { const c = body(x, y, cx, cy, -.1 + thrash, 0, 0); if (c) return c; const fx = cx + 14.5, fy = cy - 1.2 + thrash * 14; if (hyp((x - fx) / 3.2, (y - fy) / 1.5) < 1) return R(4); if (x > fx + 2 && x < fx + 5.4 && abs(y - fy) < (x - fx - 1.8) * .62) return R(4); if (v < .45) for (let i = 0; i < 8; i++) { const px = cx + 9 + (rnd(i, 3) - .4) * 60 * v, py = 2 - 30 * v * (.5 + rnd(i, 4) * .5) + 62 * v * v; if (hyp(x - px, y - py) < .75) return C(3); } return null; } return abs(y - s) < .75 || (y > 5 && mod(near(x) + 2, 7) < 3) ? C(1) : null; }; }
      const dive = clamp((q - .72) / 1.2), leap = q > .72 && q < 1.92, cx = mix(-13, 20, dive), arc = p => 10 - 10.2 * 4 * p * (1 - p), turn = leap ? -Math.atan2(46 * (1 - 2 * dive), 35) * .62 : 0, open = leap ? sin(PI * clamp((dive - .18) / .52)) : 0, fin = mix(-27, 0, clamp(q / .74)) + 1.6 * sin(q * 13), hide = 6 * clamp((q - .6) / .2) + 5 * clamp((.14 - q) / .14), fp = clamp((q - .6) / 1.15), fx = mix(0, 35, fp), fy = 9 - 11.8 * 4 * fp * (1 - fp), ft = -Math.atan2(47 * (1 - 2 * fp), 33) * .7;
      return (x0, y) => { const x = x0 * way, s = sea(x0); if (y < s) { if (q > .6 && fp < 1) { const a = (x - fx) * cos(ft) + (y - fy) * sin(ft), b = (y - fy) * cos(ft) - (x - fx) * sin(ft); if (hyp(a / 2.7, b / 1.35) < 1 || (a < -1.8 && a > -4.6 && abs(b) < (-1.6 - a) * .65)) return R(8); }
          if (leap) { const c = body(x, y, cx, arc(dive), turn, open, t * 26); if (c) return c; }
          else { const k = x - fin, top = -3.6 + hide; if (y > top && k > -5 + (s - y) * .32 && k < 5 - (s - y) * .98) return W(4); }
          for (const [at0, px] of [[.76, -13], [1.62, 14]]) { const l = q - at0; if (l > 0 && l < .5) for (let i = 0; i < 9; i++) { const qx = px + (rnd(i + n * 9, at0 * 50 | 0) - .5) * 46 * l, qy = 3 - (16 + 14 * rnd(i, 5)) * l + 48 * l * l; if (hyp(x - qx, y - qy) < .75) return C(3); } } return null; }
        if (abs(y - s) < .75) return !leap && abs(x - fin) < 7 && x < fin + 3 ? W(1) : C(1); return y > s + 1 && mod(near(x0 + tw * 16) + near(y) * 5, 13) < 3 ? C(0) : null; };
    },
    python(t, u) { // it goes where its head went, over itself
      if (u >= .12) { const v = u - .12, sit = 1 + .35 * sin(v * 15) * max(0, 1 - v / .6), hy = -3.2 + 1.5 * sin(v * 12) * max(0, 1 - v / .7), lick = v < .72 && mod(v, .3) < .15;
        return (x, y) => { const hx = 7.5; if (hyp(x - hx - 1.2, y - hy + .4) < .55) return null; if (hyp((x - hx - .6) / 1.7, y - hy) < 1.75) return W(7); if (lick && seg(x, y, hx + 3, hy + .3, hx + 7, hy + .3) < .6) return R(6); if (seg(x, y, hx - 1, hy, 5, -.6) < 1.4 && y < -1) return W(6);
          for (let i = 0; i < 2; i++) { const cy = 4 - i * 3.5 * min(sit, 1.12), c = hyp((x + 1) / [19, 13][i], (y - cy) / 1.75); if (c < 1) return mod(floor((x + 30) / 2) + i * 3, 6) < 2 ? Y(5) : W(4); } return x < -17 && x > -26 && abs(y - 4.9 + (x + 17) * -.06) < .75 ? W(3) : null; }; }
      const at = s => { const a = 2 * PI * s; return [25 * sin(a), 3.05 * sin(2 * a) + .95 * sin(a * 11)]; }, go = t * .47 + .028 * sin(t * 6.5), N = 64, long = .46, P = []; for (let i = 0; i <= N; i++) P.push(at(go - i / N * long));
      const [hx, hy] = P[0], b = P[2], d = hyp(hx - b[0], hy - b[1]) || 1, ux = (hx - b[0]) / d, uy = (hy - b[1]) / d, lick = mod(t, .42) < .24, fat = i => (i < 5 ? 1.35 + .1 * i : 1.75) * (i > N * .62 ? 1 - .72 * (i / N - .62) / .38 : 1);
      return (x, y) => { const a = (x - hx) * ux + (y - hy) * uy, c = (y - hy) * ux - (x - hx) * uy; if (hyp(a - .8, abs(c) - 1) < .55) return null; if (hyp((a - .2) / 2.9, c / 2.05) < 1) return W(7); if (lick && ((a > 2.5 && a < 5 && abs(c) < .6) || (a >= 5 && a < 7 && abs(abs(c) - (a - 5) * .7) < .55))) return R(6); const halo = hyp((a - .2) / 3.9, c / 3) < 1;
        for (let i = 1; i < N; i++) { if (halo && i > 9) return null; const s = seg(x, y, ...P[i], ...P[i + 1]), r = fat(i); if (s < r) { return mod(near(go * N / long - i), 10) < 3 ? Y(5) : W(4); } if (s < r + .75 && i < N - 6) { let own = false; for (let j = i + 1; j < min(N, i + 5); j++) if (seg(x, y, ...P[j], ...P[j + 1]) < fat(j)) own = true; if (!own) return null; } } return null; };
    },
    frog(t, u) { // it jumps, and it misses, and it jumps again
      const len = 1.3, n = floor(t / len), q = mod(t, len), s = n % 2 ? 1 : -1, tq = (q - .08) / .3; let fx, fy, dir, air = 0, squash = 0, tongue = 0, reach = 19, gulp = 0, bug;
      if (u >= .1) { fx = -4; fy = 2; dir = 1; const v = u - .1; tongue = v < .12 ? ease(v / .12) : v < .2 ? 1 : 1 - ease(clamp((v - .2) / .14)); reach = 17; gulp = v > .34 ? .28 * sin(PI * clamp((v - .34) / .3)) : 0; bug = v < .12 ? [23, .6, 1] : v < .34 ? [fx + (6 + reach * tongue) * 1.2, .8, 0] : null; }
      else { const j = clamp((q - .56) / .5); dir = q < 1.16 ? -s : s; fx = s * mix(18, -18, j); air = j > 0 && j < 1 ? sin(PI * j) : 0; fy = 2 - 4.6 * air; squash = q > .42 && q < .56 ? sin(PI * .5 * (q - .42) / .14) : q > 1.06 ? 1 - clamp((q - 1.06) / .16) : 0; tongue = tq > 0 && tq < 1 ? sin(PI * tq) : 0;
        const m = ease(clamp((q - .5) / .5)), dodge = tq > 0 && tq < 1.6 ? sin(PI * clamp(tq / 1.6)) : 0; bug = [s * mix(-15, 15, m) + 2.4 * sin(t * 17) + s * -5 * dodge, -2.2 + 1.7 * sin(t * 13) - 1.6 * dodge, 1]; }
      const tilt = air ? -.42 * cos(PI * clamp((q - .56) / .5)) : 0, flap = floor(t * 24) % 2, ca = cos(tilt), sa = sin(tilt), sq = 1 - .3 * squash;
      const K = o => [...GREEN, o], fly = (x, y) => { if (!bug) return null; const p = x - bug[0], r = y - bug[1]; if (hyp(p, r) < 1.15) return R(1); for (const g of [-1, 1]) if (bug[2] && seg(p, r, 0, -.8, g * (flap ? 2 : 3.4), flap ? -3.2 : -1.6) < .7) return G(0); return null; };
      return (x, y) => { const X = (x - fx) * dir / 1.2, V = ((y - fy - 3.4) / sq) / 1.2 + 3.4, a = X * ca + V * sa, b = V * ca - X * sa;
        if (tongue > .04) { const e = 6 + reach * tongue; if ((a > 5 && a < e && abs(b + .7 - .5 * sin((a - 5) * .5) * (1 - tongue)) < .75) || hyp(a - e, b + .7) < 1.4) return R(7); if (a > 3.6 && a < 7.8 && abs(b + .7) < 1.2) return null; }
        const eye = hyp(a - 2.9, b + 3.5); if (eye < 1.9) return hyp(a - 3.1, b + 3.6) < .8 ? null : K(6); if (tongue < .04 && a > 2.4 && abs(b + .1 + (a - 2.4) * .1) < .5) return null;
        if (!air) { const th = hyp((a + 4.2) / 1.25, b - 1.4); if (th < 2.05) return K(4); if (th < 2.9 && a > -5.5 && b < 2.6) return null; }
        if (seg(a, b, -3.6, .7, 3.6, -.8) < 2.55 + 2.4 * gulp) return K(5);
        if (air) { if (min(seg(a, b, -5, 1.6, -9.5, 2.6), seg(a, b, -9.5, 2.6, -13.5, 1.6), seg(a, b, -13.5, 1.6, -16, 3.2)) < .95) return K(4); if (min(seg(a, b, 3, 1, 5.5, 3), seg(a, b, 5.5, 3, 8, 2.6)) < .8) return K(4); }
        else { if (hyp((a + 4.6) / 1.35, b - 1.2) < 2.2) return K(4); if (seg(a, b, -7, 3.3, -1.6, 3.3) < .75 || min(seg(a, b, 3, .8, 3.6, 3.2), seg(a, b, 3.6, 3.3, 6.2, 3.3)) < .8) return K(4); }
        if (u < .1) { const l = q - 1.06; if (l > 0 && l < .24) for (const g of [-1, 1]) for (let i = 0; i < 2; i++) if (hyp(x - fx - g * (8 + l * 40 + i * 3), y - 4.8 + l * 9 * (i + 1) - l * l * 30) < .7) return Y(2); }
        const f = fly(x, y); if (f) return f;
        return y > 5 ? (abs(x - fx) < 9 && !air ? null : G(0)) : null; };
    },
    spider(t, u) { // it darts from one place to the next, and leaves a web
      const beat = .5, n = floor(t / beat), l = mod(t, beat) / beat, spot = i => [-17, 9, -4, 18, -11, 4, 16, -8][mod(i, 8)], from = u < 0 ? 0 : t - u, ex = (() => { const at = v => { const k = floor(v / beat); return mix(spot(k), spot(k + 1), ease(clamp(mod(v, beat) / beat / .62))); }; return u < 0 ? at(t) : mix(at(from), 0, ease(clamp(u / .3))); })();
      const move = u < 0 ? l < .62 : u < .3, S = 1, rest = u < 0 ? 0 : ease(clamp((u - .3) / .3)), by = (move ? -.2 + .7 * sin(ex * 1.6) : .4) * (1 - rest) + (u > .3 && u < .75 ? .9 * sin((u - .3) * 28) * (1 - (u - .3) / .45) : 0) - .2 * rest, made = u < 0 ? clamp(mod(t, 7) / 5.6) : 1, legs = [];
      for (const d of [-1, 1]) for (let i = 0; i < 4; i++) { const f = mod(d * -.0 + ex / 8 + i * .5 + (d > 0 ? .25 : 0), 1), sw = f < .5 ? 1 - f * 4 : (f - .5) * 4 - 1, up = f < .5 || !move ? 0 : sin((f - .5) * 2 * PI) * 2.2, wave = !move && u < 0 && i === 0 ? 2.6 + 1.6 * sin(t * 32) : 0, fx = ex + d * [5.5, 9.5, 13.5, 17][i] * 1 + sw * 1.9 * (1 - rest), fy = mix(5.2 - up - wave * 2.2, [5.3, 4.2, 5.2, 1.6][i], rest), kx = ex + d * [4.4, 6.8, 9.4, 11.6][i], ky = by + [-3.6, -4.6, -4.4, -3][i] - (up * .4); legs.push([ex + d * 1.6, by + .2, kx, max(-5.3, ky), fx, fy]); }
      const net = (x, y) => { const X = x / 5, r = hyp(X, y), a = Math.atan2(y, X) / PI * 6, k = mod(a + .5, 1) - .5, i = mod(near(a), 12), on = made * 12; if (r > 6.4) return false; if (i < on && abs(k) * r * .52 < .34 / (1 + .6 * abs(cos(near(a) * PI / 6)))) return true; const sag = r + .55 * (1 - 4 * k * k) * .9, side = mod(floor(a), 12); for (let g = 0; g < 3; g++) if (side < made * 40 - 6 - g * 9 && abs(sag - [2.5, 4.3, 6][g]) < .3) return true; return false; };
      return (x, y) => { const a = x - ex, b = y - by; if (abs(a) < .35 + .5 * abs(b + 1.2) && abs(b + 1.2) < 1.7) return R(8); if (hyp(abs(a) - .9, b - 2.2) < .5) return null; if (hyp(a / 1.6, b + 1.2) < 3 || hyp(a / 1.15, b - 1.9) < 1.8) return W(6);
        let d = 99; for (const g of legs) d = min(d, seg(x, y, g[0], g[1], g[2], g[3]), seg(x, y, g[2], g[3], g[4], g[5])); if (d < .72) return W(5); if (d < 1.7 || hyp(a / 1.25, b) < 4.4) return null; return net(x, y) ? G(0) : null; };
    },
  };
  const TEXT = { cheetah: ['Running tests', 'All passed'], bat: ['Overnight build', 'Built'], shark: ['Searching logs', 'Found it'], python: ['Updating Python', 'Updated'], frog: ['Catching errors', 'Caught'], spider: ['Crawling a site', 'Crawled'] };
  const ANIMALS = Object.keys(DRAW), WAIT = .5, STILL = .95, FULL = 6;
  // the picture tears now and then, and once more when it is done. After that it does not move at all
  function put(s, row, oy, kind, t, { text = TEXT[kind][0], said = TEXT[kind][1], end = null } = {}) {
    const u = end !== null && t >= end ? t - end : -1, i = ANIMALS.indexOf(kind), at = u > STILL ? end + STILL : t, torn = u >= 0 ? u < .14 : mod(floor(t * 12) + i * 5, 17) < 2;
    paint(s, row, oy, DRAW[kind](at, min(u, STILL)), { t: at, i: i + 31, torn, shaky: u >= STILL ? 0 : .7 });
    if (u >= WAIT) { s.say(32, row + 1, '✔', GREEN); s.say(34, row + 1, said, WHITE); } else s.say(32, row + 1, text, WHITE);
  }
  function animalLines(kind, t, o = {}) { const s = sheet(47, 3); put(s, 0, 0, kind, t, o); return s.lines(o); }
  // all six, one under the other, each with its name on top. They run together, and they stop together
  function animalsAll(t, o = {}) { const tall = o.tall !== false, s = sheet(47, tall ? 30 : 23); ANIMALS.forEach((k, i) => { if (tall) s.say(0, i * 5, k, WHITE); put(s, i * (tall ? 5 : 4) + (tall ? 1 : 0), tall ? 1 : 0, k, t, { end: FULL }); }); return s.lines(o); }
  async function main(args = process.argv.slice(2)) { throw Error('Unavailable in Eve'); }
  module.exports = { ANIMALS, animalLines, animalsAll, main };

})();
