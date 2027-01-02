// Copyright (c) 2026 Ben Gordon (Benji, @benjix). MIT license. https://github.com/benjilx/cli-kit
// Git in the glitch style, three rows each: commit, push, pull, merge, stash, revert. Each one runs the real git command
// Watch them:  node git.js          run one:  node git.js commit -m "fix the login"
//   gitLines(kind, t, { text, said, end, bad, bg, color })     three lines, 47 wide, t seconds in. end is when it was done, and bad is what went wrong
(function () {
  'use strict';
  const { sheetRun } = require('./sheet.js'), { glitchSet, fist, seg, rnd, clamp, ease, mod, hyp, sin, WHITE, RED, CYAN, GOLD, GREEN, GRAY } = require('./glitch.js').glitchPen;
  const abs = Math.abs, floor = Math.floor, cos = Math.cos, PI = Math.PI, WOOD = [214, 150, 84];
  // how far through a hit it is: a slow lift, and then a fast swing. 1 is the moment it lands
  const swing = (t, every) => { const q = mod(t, every) / every; return q < .62 ? 1 - ease(q / .62) : q < .78 ? ((q - .62) / .16) ** 2 : 1; };
  const burst = (x, y, q, size = 1) => { if (q < 0 || q > .4) return false; const r = hyp(x, y * 1.2); return r > 3 + q * 22 * size && r < 6 + q * 44 * size && abs(sin(Math.atan2(y * 1.2, x) * 4 + .5)) > .72; };
  // each one gives the color of a dot, from the middle: x is -30 to 30, y is -6 to 6. u is seconds since it was done, or -1
  const DRAW = {
    commit(t, u, { bad } = {}) { // a fist stamps the changes one after another, and each one joins the line
      const e = u < 0 ? t : t - u, n = floor(e), q = u < 0 ? mod(t, 1) : 0, slid = u < 0 ? ease(clamp(q / .34)) : 1 - (1 - ease(clamp(mod(e, 1) / .34))) * (1 - clamp(u / .08)), hit = u < 0 ? q - .5 : u - .16; // hit is seconds since it landed
      const up = hit < -.14 ? 0 : hit < 0 ? ((hit + .14) / .14) ** 2 : 1 - ease(clamp((hit - .16) / .26)), low = -6.4 + 12 * up, hop = hit > 0 ? -1.7 * Math.exp(-hit * 9) * abs(cos(hit * 16)) : 0;
      return (x, y) => { if (y < low && y > low - 3.6 && abs(x) < 10.4) return [...RED, 8]; if (up > .02 && fist(x / .8, (y - low + 8.2) / .62)) return [...WHITE, 7];
        const at = x / 21 + n - 1 + slid, k = Math.round(at), X = (at - k) * 21, Y = y - .4 - (k === n ? 0 : hop) - (u >= 0 && k > n ? 70 * u * u : 0), done = k < n || (k === n && hit >= 0); if (abs(X) > 9) return k + (X > 0 ? .5 : -.5) < n && abs(Y) < .6 ? [...GOLD, 1] : null;
        if (abs(Y) > 5.2) return null; if (abs(X) > 7.9 || abs(Y) > 4.1) return [...(done ? bad && k === n ? RED : GREEN : WHITE), 3]; if (done && bad && k === n) return abs(X) < 3.4 && abs(abs(X) - abs(Y) * 1.6) < .9 ? [...RED, 4] : null; if (done) return Math.min(seg(X, Y, -3.4, .2, -1, 2), seg(X, Y, -1, 2, 3.8, -2)) < 1.05 ? [...GREEN, 4] : null;
        return (abs(Y + 1.2) < .55 && X > -5.4 && X < 4) || (abs(Y - .9) < .55 && X > -5.4 && X < 5.4 - 5 * rnd(k, 3)) ? [...GRAY, 2] : null; };
    },
    push(t, u) { // two hands shove a block off the edge
      const heave = u < 0 ? sin(t * 7) : 0, bx = u < 0 ? -4 + 11 * (1 - Math.exp(-t / 3)) + 1.2 * heave : 7 + 12 * ease(clamp(u / .16)), v = u < .14 ? 0 : u - .14, by = 60 * v * v, tip = v * 7, hx = Math.min(bx, 13) - 6.2, ct = cos(tip), st = sin(tip), sink = u > .3 ? u - .3 : -1;
      return (x, y) => { const X0 = x - bx - v * 14, Y0 = y - .1 - by, X = X0 * ct + Y0 * st, Y = Y0 * ct - X0 * st; if (abs(X) < 5.6 && abs(Y) < 4.2) { if (abs(X) > 4.4 || abs(Y) > 3.1) return [...CYAN, 3]; return abs(abs(X) - abs(Y) * 1.3) < .8 ? [...CYAN, 3] : null; }
        for (const [ay, s] of [[-2.2, 1], [2.2, -1]]) { const e = hx - 1 + (s > 0 ? 0 : -1.4 * abs(heave)); if (x < e && x > e - 2.6 && abs(y - ay) < 2) return [...WHITE, 4]; if (x <= e - 2.6 && abs(y - ay - .4 * sin(x * .3 + t * 20) * (u < 0 ? .5 : 0)) < 1.05) return x < e - 13 ? [...RED, 3] : [...WHITE, 3]; }
        if (y > 4.4 && x < 15) return y < 5.4 || mod(x + floor(y) * 2, 5) < 2 ? [...GRAY, 1] : null; if (sink > 0 && sink < .5) { const r = sink * 34; if (y > 6 - 9 * sin(clamp(sink / .5) * PI) * (1 - abs(x - 23) / 9) && abs(abs(x - 23) - r * .22) < 1.4) return [...GOLD, 2]; }
        return u < 0 && x > bx - 5 && x < bx + 9 && abs(y - 3.9) < .5 && rnd(floor(t * 14), floor(x)) < .25 ? [...GRAY, 1] : null; };
    },
    pull(t, u) { // a rope drags a crate in from the dark
      const tug = mod(t, .8) / .8, cx = u < 0 ? 24 - 14 * (1 - Math.exp(-t / 3.4)) - 2.4 * ease(clamp(tug / .35)) + 2.4 * ease(clamp((tug - .5) / .5)) : 24 - 14 * (1 - Math.exp(-(t - u) / 3.4)) - 14 * ease(clamp(u / .24)), hx = -22 + (u < 0 ? 2 * sin(tug * PI * 2) : 0), tight = u < 0 ? .5 + .5 * cos(tug * PI * 2) : clamp(u * 5) * 2.4, T = floor(t * 12);
      return (x, y) => { const X = (x - hx) / .8, Y = (y + .4) / .8; if (fist(X, Y)) return [...WHITE, 4]; if (x > cx - 7.4 && x < cx + 7.4 && y > -5.2 && y < 4.6) { const a = x - cx, b = y + .3; if (abs(a) > 6 || abs(b) > 3.6) return [...WOOD, 3]; if (abs(a * .62 - b) < .9 || abs(a * .62 + b) < .9) return [...WOOD, 3]; return null; }
        if (u >= .2 && x > hx + 5 && x < cx - 7 && y > 0 && y < 4.6) return abs(y - 3.4 - .7 * sin(x * 1.1)) < .8 ? [...GOLD, 2] : null;
        if (x > hx + 5 && x < cx - 7 && u < .2) { const k = (x - hx - 5) / Math.max(1, cx - hx - 12), Y0 = -.4 + 3.2 * tight * sin(k * PI) * .8; if (abs(y - Y0) < 1.05) return mod(floor(x + y * 1.4 - hx), 4) === 0 ? null : [...GOLD, 2]; }
        if (y > 4.6 && y < 5.7) return [...GRAY, 1]; if (u < 0 && x > 14 && rnd(floor(x) + T * 3, floor(y)) < (x - 14) / 60) return [...GRAY, 0]; return null; };
    },
    merge(t, u, { bad }) { // two halves of a face slam together. If there is a conflict, they do not line up
      const q = mod(t, 1.15) / 1.15, gap = u < 0 ? 1.6 + 15 * (q < .55 ? ease(q / .55) : q < .72 ? 1 - ((q - .55) / .17) ** 2 : 0) : u < .09 ? 12 * (1 - (u / .09) ** 2) : bad ? 1.4 : 0, off = bad ? 2.1 : u < 0 ? .9 * (1 - clamp(gap / 8)) : 0, hit = u < 0 ? (q - .72) * 1.15 : u - .09;
      return (x, y) => { const side = x < 0 ? -1 : 1, X = x - side * gap, Y = y + side * off; if (hit >= 0 && hit < .3 && abs(x) < 4 + hit * 30 && abs(abs(y) - 2 - hit * 14) < 1.1 && abs(x) > hit * 18 && mod(floor(x), 3)) return [...GOLD, 5]; if (X * side < 0) return null; const e = hyp(X / 13, Y / 5.7); if (e > 1) return null; const ink = side < 0 ? WHITE : bad && u >= 0 ? RED : CYAN;
        if (hyp((abs(X) - 5.2) / 2.5, (Y + 1.3) / 1.4) < 1) return u >= .2 && !bad ? (abs(Y + 1.7) < .55 ? [...ink, 3] : null) : hyp(abs(X) - 5.2, Y + 1.3) < .8 ? [...ink, 3] : null; // the eyes shut when it is happy
        const my = u >= .2 && !bad ? 3.4 - (X / 7) ** 2 * 1.9 : 2.7; if (abs(X) < 7 && abs(Y - my) < .95) return (u < .2 || bad) && mod(floor(X + 30), 3) === 0 ? [...ink, 2] : null; return [...ink, 2]; };
    },
    stash(t, u) { // everything goes under the rug
      const q = mod(t, 1.05) / 1.05, stroke = q < .55 ? ease(q / .55) : 1 - ease((q - .55) / .45), bx = u < 0 ? -25 + 21 * stroke : -4 - 20 * ease(clamp((u - .1) / .3)), full = u < 0 ? 1 - Math.exp(-t / 2.6) : 1, lift = u < 0 ? 2.4 * (q < .62 ? sin(clamp(q / .62) * PI) : 0) : 2.4 * (1 - clamp(u / .12)), T = floor(t / 1.05), lump = 2 + 4.4 * full * (u < 0 ? 1 : 1 - .15 * sin(clamp(u / .3) * PI));
      return (x, y) => { const top = 4.2 - lump * Math.exp(-(((x - 15) / 6.5) ** 2)) - lift * clamp((8 - x) / 8); if (x > 1 && x < 28 && y > top && y < top + 2.3) return mod(floor(x), 6) < 2 ? [...GOLD, 3] : [...RED, 3]; if (x >= 28 && x < 30 && y > 3.8 && y < 6 && mod(floor(y * 2), 2)) return [...GOLD, 2]; if (x > 1 && x < 28 && y >= top + 2.3 && y < 5.6 && rnd(floor(x), floor(y)) < .5) return [...GRAY, 1];
        const X = x - bx; if (y > .8 && y < 5.4 && abs(X) < 1.6 + (y - .8) * .75) return y < 2.2 ? [...RED, 5] : mod(floor(X + 40), 2) ? [...GOLD, 5] : null; if (seg(x, y, bx, .6, bx - 5, -6) < .95) return [...WOOD, 5];
        if (u < 0) for (let i = 0; i < 6; i++) { const home = -19 + i * 3.4 + 2 * rnd(i, T), gx = q < .55 ? Math.max(home, bx + 4.6 + i * .7) : home, gy = 4.4 - (gx > home ? 2.2 * rnd(i, T + 9) : 0); if (q > .55 && home < bx + 3) continue; if (gx < 6 && hyp(x - gx, y - gy) < 1.15) return [...[CYAN, WHITE, RED][i % 3], 4]; } return y > 5 ? [...GRAY, 0] : null; };
    },
    revert(t, u) { // a smashed glass flies back together
      const e = u < 0 ? .4 + .24 * sin(t * 2.2) : u < .24 ? .4 * (1 - ease(u / .24)) : 0, W = Y => (Y < 1 ? 8.4 * Math.sqrt(clamp(1 - ((Y + 5.6) / 6.8) ** 2)) + .5 : Y < 4.2 ? .95 : 5.4);
      const CUT = [[-5, -4.4], [0, -5], [5, -4.2], [-3.4, -1.6], [3.2, -2], [0, .6], [0, 3], [-3.6, 5.2], [3.6, 5.2]], bits = CUT.map(([a, b], i) => { const s = e * (1.4 + rnd(i, 3)), r = e * (rnd(i, 5) - .5) * 5; return { x: a * 2.7 * s, y: (b + 1.4) * .5 * s - e * 1.2 * (rnd(i, 8) - .3), c: cos(r), s: sin(r), a, b }; });
      const near1 = (x, y) => { let k = 0, m = 99; CUT.forEach(([a, b], i) => { const d = hyp(x - a, (y - b) * 1.2); if (d < m) { m = d; k = i; } }); return k; };
      return (x, y) => { for (let i = 0; i < 9; i++) { const b = bits[i], X0 = x - b.x - b.a, Y0 = y - b.y - b.b, X = X0 * b.c + Y0 * b.s + b.a, Y = Y0 * b.c - X0 * b.s + b.b; if (Y < -5.8 || Y > 5.8 || abs(X) > W(Y) || (e > 0 && near1(X, Y) !== i)) continue; if (Y < .4 && abs(X) < W(Y) - 1.5) { if (Y > -3 + .4 * sin(X + t * 6)) return [...RED, 3]; if (e === 0) return null; if (Y > -4) continue; } return [...WHITE, 4]; }
        if (u >= .24 && u < .6 && abs(hyp(x / 1.6, y) - 6 - (u - .24) * 40) < 1.2 && abs(sin(Math.atan2(y * 1.6, x) * 6)) > .5) return [...GOLD, 2]; if (e > .1) for (let i = 0; i < 12; i++) if (hyp(x - (rnd(i, 1) - .5) * 62 * e, y - (rnd(i, 2) - .5) * 13 * e) < .75) return [...CYAN, 1]; return null; };
    },
  };
  const TEXT = { commit: ['Committing', 'Committed'], push: ['Pushing', 'Pushed'], pull: ['Pulling', 'Pulled'], merge: ['Merging', 'Merged'], stash: ['Stashing', 'Stashed'], revert: ['Reverting', 'Reverted'] };
  const SET = glitchSet(DRAW, TEXT, { seed: 31 }), GITS = SET.kinds, FULL = 5.3, gitLines = SET.lines;
  const gitAll = (t, o = {}) => SET.all(t, { ...o, end: FULL });
  async function main(args = process.argv.slice(2)) { throw Error('Unavailable in Eve'); }
  module.exports = { GITS, gitLines, gitAll, main };

})();
