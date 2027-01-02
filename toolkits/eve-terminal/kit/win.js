// Copyright (c) 2026 Ben Gordon (Benji, @benjix). MIT license. https://github.com/benjilx/cli-kit
// Six ways to finish: bullseye, champagne, finish, jackpot, summit, fireworks. Each one is a progress bar until the job is done, and then it pays off
// Watch them:  node win.js          around a command:  node win.js champagne npm test
//   winLines(kind, t, { p, end, ok, bg, color })     four lines, 47 wide. p is 0 to 1, end is when the job was done, and ok is false if it failed
(function () {
  'use strict';
  const { stackLines, stackRun } = require('./stack.js'), { rnd, clamp, ease, mod, hyp, seg, sin, WHITE, GREEN, RED } = require('./glitch.js').glitchPen;
  const cos = Math.cos, floor = Math.floor, abs = Math.abs, PI = Math.PI, mix = (a, b, p) => a.map((v, i) => v + (b[i] - v) * p), GOLD = [255, 206, 66], DIMMED = [96, 100, 112], PARTY = [[255, 206, 66], [255, 84, 96], [84, 214, 255], [90, 232, 130], [255, 255, 255]];
  const SEVEN = ['1111111', '1111111', '0000111', '0001110', '0011100', '0011100', '0011000', '0011000'], FRUIT = [['0011100', '0111110', '1111111', '1111111', '1111111', '0111110', '0011100', '0001000'], ['0001000', '0011100', '0111110', '1111111', '1111111', '0111110', '0011100', '0001000'], ['1111111', '1000001', '1011101', '1011101', '1011101', '1011101', '1000001', '1111111']], FC = [[255, 84, 96], [84, 214, 255], [90, 232, 130]];
  const DRAW = {
    bullseye(t, p, u) { // the arrow is the bar, and it never misses
      const cx = 20, hit = u >= 0, shake = hit ? 1.5 * sin(u * 62) * Math.exp(-u * 6) : 0, tip = -16 + (cx + 15.4) * p, wob = hit ? 2.2 * sin(u * 48) * Math.exp(-u * 4.5) : .9 * sin(t * 21) * (1 - p * .5);
      return (x, y) => { const X = x - cx - shake * .4, d = hyp(X * 1.25, y), k = clamp((tip - x) / 14), ay = wob * k * k + 1.2 * sin(p * PI) * -1;
        if (x < tip + .6 && x > tip - 14) { if (abs(y - ay) < .62) return [...(x > tip - 2.4 ? [214, 220, 232] : [214, 158, 92]), 6]; if (x < tip - 9.6 && abs(abs(y - ay) - (tip - 9.2 - x) * .42) < .8 && abs(y - ay) < 2.6) return [255, 84, 96, 5]; if (!hit && x > tip - 2.6 && abs(y - ay) < (tip + .6 - x) * .55) return [214, 220, 232, 6]; }
        if (d < 1.7) return [...GOLD, 4]; if ((d > 3.1 && d < 4.9) || (d > 6.3 && d < 8)) return [...(d < 5 ? [250, 250, 252] : [255, 60, 72]), d < 5 ? 3 : 2]; if (hit && u < .5) { const w = 8 + u * 34; if (abs(hyp(X * 1.05, y * 1.5) - w) < 1 && mod(Math.atan2(y, X) / PI * 8, 1) < .5) return [...GOLD, 1]; }
        if (!hit && x < tip - 15 && x > tip - 30 && abs(abs(y - ay) - 2) < .5 && rnd(floor(x * .5 + t * 22), floor(y)) > .55) return [...DIMMED, 0]; return y > 7 && x > cx - 6 && x < cx + 6 && abs(abs(X) - 4) < .8 ? [150, 110, 70, 0] : null; };
    },
    champagne(t, p, u) { // it shakes harder and harder, and then the cork goes
      const pop = u >= 0, j = pop ? -1.8 * Math.exp(-u * 9) : (rnd(floor(t * 26), 1) - .5) * 3 * p ** 1.5, jy = pop ? 0 : (rnd(floor(t * 26), 2) - .5) * 2.2 * p ** 1.5, neck = -4.5, cork = pop ? neck + 1 + 150 * u : neck + 1, cy = pop ? -1.5 * u : 0, spray = pop ? clamp(u / .16) * (1 - .5 * clamp((u - .45) / 1.1)) : 0;
      return (x, y) => { const X = x - j, Y = y - jy; const h = X < -14 ? 5.2 : X < -9 ? 5.2 - 3.1 * ease((X + 14) / 5) : 2.1; if (X > -29.5 && X < neck && abs(Y) < h) { if (X > -9.5) return [...GOLD, 4]; if (X > -26 && X < -16.5) return abs(Y) < 2.2 && X > -24 && X < -18.5 ? [186, 146, 60, 5] : [244, 236, 214, 4]; const fizz = rnd(floor(X * 1.1), floor(Y + t * 10)) > 1.02 - .4 * p; return fizz ? [214, 255, 170, 4] : [32, 128, 74, 4]; }
        const kx = x - cork - (pop ? 0 : j), ky = y - cy - (pop ? 0 : jy), a = pop ? u * 26 : 0, qx = kx * cos(a) + ky * sin(a), qy = ky * cos(a) - kx * sin(a); if (qx > -1 && qx < 3 && abs(qy) < (qx > .8 ? 2.7 : 1.9)) return [222, 172, 112, 6];
        if (spray && x > neck) { const far = (x - neck) / 34, w = 1.4 + 6.4 * Math.sqrt(clamp(far)) * spray + 1.6 * sin(x * .4 - t * 16), fall = 4 * far * far * (1.3 - spray); if (far < spray * 1.02 && abs(y - fall) < w && rnd(floor(x * .8 - t * 34), floor(y)) < (.98 - .62 * far) * Math.sqrt(spray)) return mix([255, 255, 255], [255, 214, 92], clamp(far * 1.3)).concat(3); }
        if (!pop && p > .55 && x > neck + 3 && x < neck + 7 && abs(abs(y) - (x - neck - 1) * .7) < .7 && mod(floor(t * 9), 2)) return [...GOLD, 1]; return null; };
    },
    finish(t, p, u) { // someone runs the whole bar, and breaks the tape
      const line = 17, x0 = u < 0 ? -25 + (line - 2 + 25) * p : line - 2 + 6 * (1 - Math.exp(-u * 3)), slow = u < 0 ? 1 : 0, f = u < 0 ? t * 11 : 0, arms = u < 0 ? 0 : ease(clamp(u / .22)), hop = u < 0 ? abs(sin(f)) * 1.1 : 1.6 * abs(sin(u * 8)) * clamp(1.5 - u), hy = -3.6 - hop;
      const leg = a => { const s = sin(a), k = u < 0 ? 1 : 0; return [1.6 * s * k + (k ? 0 : a > 1 ? 1.4 : -1.4), 3.2 + hy + 3.6, 4 * s * k + (k ? -1.8 * Math.max(0, -cos(a)) : a > 1 ? 1.8 : -1.8), 6.9 - (k ? 3 * Math.max(0, cos(a)) : hop)]; }, L = [leg(f), leg(f + PI)];
      return (x, y) => { const X = x - x0, lean = slow * .22, cxx = X - (-y + 3) * lean * .5; if (hyp(cxx - .4 * slow, y - hy + 1) < 1.75) return [255, 214, 170, 6]; if (seg(cxx, y, 0, hy + 1.4, 0, hy + 5.4) < 1.35) return [64, 168, 255, 5]; for (const [a, b, c, d] of L) if (seg(X, y, 0, hy + 5.4, a, b) < .8 || seg(X, y, a, b, c, d) < .8) return [235, 238, 245, 4];
        if (arms ? seg(cxx, y, 0, hy + 1.8, -4.6, hy - 2.2) < .62 || seg(cxx, y, 0, hy + 1.8, 4.6, hy - 2.2) < .62 : seg(cxx, y, 0, hy + 2, 2.6 * sin(f + PI) + .6, hy + 4) < .75 || seg(cxx, y, 0, hy + 2, 2.6 * sin(f) + .6, hy + 4) < .75) return [255, 214, 170, 5];
        if (u >= 0) for (const s of [-1, 1]) { const q = clamp(u / .5); if (x > line - 1 && x < line + 13 * q && abs(X) > 2.6 && abs(y - s * (2.2 + 1.6 * sin((x - line) * .5 - t * 9) * q) + 1) < .7 && u < 9) return [...RED, 2]; }
        if (y > 7) return x > line - 2 && x < line + 2 ? (mod(floor(x), 2) ? [255, 255, 255, 1] : null) : x < x0 ? [90, 232, 130, 1] : [78, 82, 94, 1]; if (u < 0 ? abs(x - line) < 1.6 : x > line - 1.6 && x < line + 1.6 && y < -8) return mod(floor((x - line + 1.6) / 1.6) + floor(y / 2), 2) ? [255, 255, 255, 1] : null;
        if (u >= 0) for (let i = 0; i < 26; i++) { const a = rnd(i, 7) * 60 - 30, b = -9 + mod(u * (6 + 6 * rnd(i, 8)) + rnd(i, 9) * 5, 16.5); if (abs(x - a - sin(u * 5 + i)) < .6 && abs(y - b) < .8 && b < u * 14 - 7) return [...PARTY[i % 5], 0]; } return null; };
    },
    jackpot(t, p, u) { // each reel stops at a third of the way
      const S = [.36, .7, 1], blink = u >= 0 && u < 1.1 && mod(floor(u * 5.6), 2);
      const reel = S.map((s, i) => { if (p >= s && !(i === 2 && u < 0)) return null; return t * (30 - i * 3); });
      return (x, y) => { for (let i = 0; i < 3; i++) { const cx = -20 + i * 20, X = x - cx; if (abs(X) > 8.6) continue; const edge = abs(X) > 7.6 || abs(y) > 7; if (edge) return abs(X) > 7.6 && abs(y) > 7 ? null : [...(u >= 0 ? (blink ? [255, 255, 255] : GOLD) : reel[i] === null ? GOLD : DIMMED), 1]; const gx = floor(X + 3.5); if (gx < 0 || gx > 6) return null;
          if (reel[i] === null) { const gy = floor(y + 4); return gy >= 0 && gy < 8 && SEVEN[gy][gx] === '1' ? [...(blink ? [255, 255, 255] : [255, 60, 72]), 3] : null; } const r = y + 6 + reel[i], n = floor(r / 12), gy = floor(mod(r, 12) - 2), k = mod(n * 2 + i, 4); if (gy < 0 || gy > 7) return null; return (k === 3 ? SEVEN : FRUIT[k])[gy][gx] === '1' ? [...(k === 3 ? [255, 60, 72] : FC[k]).map(v => v * .8), 2] : null; }
        if (u >= 0) for (let i = 0; i < 12; i++) { const s = i % 2 ? 10 : -10, b = -8 + mod(u * 17 + rnd(i, 4) * 17, 17); if (abs(x - s) < 1.1 && abs(y - b) < .9) return [...GOLD, 4]; } return null; };
    },
    summit(t, p, u) { // up the mountain, and the flag goes in at the top
      const top = 10, H = x => (x < top ? -4.4 + 11.6 * ((top - x) / 40) ** .8 + 1.1 * sin(x * .55) * clamp((top - x) / 7) : -4.4 + (x - top) * .62 + .9 * sin(x * .8) * clamp((x - top) / 4)), px = -29 + (top + 29) * p, py = H(px) - 1.6, wave = u < 0 ? 0 : clamp(u / .2);
      return (x, y) => { const g = H(x), d = y - g; if (u >= 0) { if (abs(x - top) < .6 && y < H(top) && y > -8) return [230, 234, 242, 5]; const fx = x - top - .6, fy = y + 5.6 - 1 * sin(fx * .7 - t * 8) * clamp(fx / 5); if (fx > 0 && fx < 10 * wave && abs(fy) < 2.2) return [...RED, 6]; if (hyp(x - top + 3, y - H(top - 3) + 2.9) < 1.3) return [255, 190, 90, 6]; if (seg(x, y, top - 3, H(top - 3) - 1.6, top - 3, H(top - 3)) < 1) return [84, 170, 255, 5]; if (seg(x, y, top - 2.6, H(top - 3) - 1.4, top - .4, H(top) - 3) < .6) return [84, 170, 255, 5]; }
        else { const st = sin(t * 12); if (hyp(x - px, y - py + 2.2) < 1.3) return [255, 190, 90, 6]; if (seg(x, y, px, py - .7, px, py + .8) < 1) return [84, 170, 255, 5]; if (seg(x, y, px + 1, py - .6, px + 2.6, py + 1.6 + st * .5) < .45) return [200, 204, 214, 5]; }
        if (d > 0) { const snow = g < -.6 + 1.2 * sin(x * .9) && d < 3.2 - (g + 4.4) * .7, done = x < px; if (d < 1.05 && done && u < 0) return [90, 232, 130, 4]; if (snow) return [246, 250, 255, 2]; const sh = rnd(floor(x * .7 + d * .5), floor(d * .5)); return [...mix([64, 72, 92], [104, 116, 142], sh * (x < top ? .9 : .35)), 1]; }
        return hyp((x - mod(t * 1.4 + 22, 74) + 37) / 3.2, y + 5.4) < 1 || hyp((x - mod(t * 1.4 + 26, 74) + 37) / 3.4, y + 4.7) < 1 ? [150, 158, 174, 0] : null; };
    },
    fireworks(t, p, u) { // the fuse burns along the line, and then it all goes up
      const end = 24, fx = -29 + (end + 29) * p, B = [[-18, -1, 0, 0], [2, -2.4, .16, 1], [20, -.6, .32, 2], [-7, 1.6, .62, 3], [12, 1, .8, 0]];
      return (x, y) => { if (u < 0) { const w = 5.4 + .9 * sin(x * .32), d = hyp(x - fx, y - 5.4 - .9 * sin(fx * .32)); if (d < 1.4) return [255, 255, 255, 6]; if (d < 5.6 && rnd(floor(x + 40 + t * 31), floor(y + t * 17)) > .55 + d * .07) return mix(GOLD, [255, 92, 30], d / 6).concat(5); if (x > fx && x < end && abs(y - w) < .75) return [196, 160, 112, 2]; if (x < fx && abs(y - w) < .75) return [70, 66, 64, 1];
          for (let i = 0; i < 3; i++) { const X = x - 21.6 - i * 3.6; if (abs(X) < 1.35 && y > -3.4 + i * 1.1 && y < 6.6) return [...PARTY[i], 3]; if (y <= -3.4 + i * 1.1 && y > -6.2 + i * 1.1 && abs(X) < (y + 6.6 - i * 1.1) * .55) return [240, 242, 248, 3]; } return null; }
        for (const [bx, by, at, c] of B) { const q = mod(u - at, 1.5 + at * .3) ; if (u < at) continue; const d = hyp((x - bx) * .82, y - by - 1.6 * q * q), a = Math.atan2(y - by, x - bx), R = 11.5 * (1 - Math.exp(-q * 5)), ray = abs(mod(a / (2 * PI) * 12 + bx * .13, 1) - .5) * d * .52; if (q < .09 && d < 3.4) return [255, 255, 255, 6]; if (d < R && d > R - 2.8 - 2 * (1 - q) && ray < .62 && q < 1.15 && (q < .6 || rnd(floor(x * 2 + t * 13), floor(y)) > (q - .6) * 1.7)) return mix(PARTY[c], WHITE, clamp(.5 - q)).concat(4); } return null; };
    },
  };
  const WINS = Object.keys(DRAW), NAME = { bullseye: 'Bullseye', champagne: 'Champagne', finish: 'Finish line', jackpot: 'Jackpot', summit: 'Summit', fireworks: 'Fireworks' };
  const row = (kind, t, { p = 0, end = null, ok = true, known = true } = {}) => { if (!DRAW[kind]) throw new Error(`No finish called "${kind}". Try: ${WINS.join(', ')}`); const over = end !== null && t >= end, u = over && ok ? t - end : -1; return { fn: DRAW[kind](over && !ok ? end : t, u >= 0 ? 1 : Math.min(p, .995), u), name: NAME[kind], note: over ? (ok ? '✔ done' : '✖ failed') : known ? `${floor(p * 100 + 1e-6)}%` : 'working', ink: over ? (ok ? GREEN : RED) : undefined }; };
  const winLines = (kind, t, o = {}) => stackLines([row(kind, t, o)], o), winAll = (t, o = {}) => stackLines(WINS.map(k => row(k, t, { p: clamp(.08 + t / 4.6), end: 4.23 })), o);
  const main = (args = process.argv.slice(2)) => { throw Error('Unavailable in Eve'); };
  module.exports = { WINS, winLines, winAll, main };

})();
