// Copyright (c) 2026 Ben Gordon (Benji, @benjix). MIT license. https://github.com/benjilx/cli-kit
// One skeleton with six agent jobs, three rows each: thinking, reading, writing, searching, waiting for you, and wrapping up
// Watch them:  node bones.js          around a command:  node bones.js writing npm test
//   bonesLines(kind, t, { text, said, end, bg, color })     three lines, 47 wide, t seconds in. end is when the job was done
(function () {
  'use strict';
  const { sheetRun } = require('./sheet.js'), { glitchSet, seg, rnd, clamp, ease, mod, hyp, sin, WHITE, RED, CYAN, GOLD, GREEN, GRAY } = require('./glitch.js').glitchPen;
  const abs = Math.abs, floor = Math.floor;
  // a skull from the front, 14 wide and 12 tall. It gives 1 for bone, 0 for a hole in it, and -1 for outside. jaw is how far it hangs, and shut closes the eyes
  function skull(x, y, { jaw = 0, look = 0, down = 0, shut = false } = {}) {
    if (hyp(x / 7, (y + 1.5) / 4.4) < 1 || (abs(x) < 4.2 && y > 0 && y < 3)) { if (hyp((abs(x - look * .5) - 3) / 1.3, y + .9 - down * .5) < 1.55) return shut && y > -1 ? 1 : 0; return abs(x - look * .3) < .7 && y > 1 && y < 2.2 ? 0 : y > 2 && mod(floor(x + 60), 2) ? 0 : 1; }
    const Y = y - jaw; if (abs(x) < 3.8 && y >= 3 && Y < 5.8) return Y < 3.9 ? (jaw > .5 || mod(floor(x + 60), 2) ? 0 : 1) : Y < 4.6 && mod(floor(x + 60), 2) ? 0 : 1; return -1;
  }
  const bone = (x, y, a, b, c, d, w = .8) => seg(x, y, a, b, c, d) < w || hyp(x - a, y - b) < w + .55 || hyp(x - c, y - d) < w + .55;
  // a bone with two knuckles on each end
  const fat = (x, y, a, b, c, d, w = .75, k = 1.05) => { if (seg(x, y, a, b, c, d) < w) return true; const L = hyp(c - a, d - b) || 1, nx = -(d - b) / L * k, ny = (c - a) / L * k; return [[a, b], [c, d]].some(([X, Y]) => hyp(x - X - nx, y - Y - ny) < 1.1 || hyp(x - X + nx, y - Y + ny) < 1.1); };
  const head = (x, y, cx, cy, o, over = 4) => { const k = skull(x - cx, y - cy, o); return k < 0 ? undefined : k ? [...WHITE, over] : null; };
  // each one gives the color of a dot, from the middle: x is -30 to 30, y is -6 to 6. u is seconds since it was done, or -1
  const DRAW = {
    thinking(t, u) { // it taps its skull, until the thought turns into a light
      const on = u < 0, q = mod(t, .62) / .62, tap = on ? (q < .5 ? 1 - ease(q / .5) : q < .68 ? ((q - .5) / .18) ** 2 : 1) : 0, hit = on && q > .68, up = on ? 0 : ease(clamp(u / .22)), lit = on ? 0 : clamp((u - .08) / .16), pop = on ? 1 : 1 + .08 * sin(Math.PI * clamp((u - .08) / .3)), fx = -26.4 + 3.4 * tap - 1 * up, fy = -1.6 - 3.4 * up, kx = -27.6 + 1.6 * tap, ky = 1.6 - up;
      return (x, y) => { const h = head(x, y, -14 + (hit ? .7 : 0), 0, { look: on ? 1 + 1.4 * sin(t * 1.4) : 2, down: -1, jaw: .8 * lit }); if (h !== undefined) return h;
        if (seg(x, y, fx, fy, kx, ky) < .95 || seg(x, y, kx, ky, -26.4, 7) < 1.15 || hyp(x - kx, y - ky) < 1.5) return [...WHITE, 5]; if (hyp(x + 4.6, y - 2.8) < 1.1 || hyp(x + .6, y - 1.4) < 1.7) return [...CYAN, 4];
        const X = (x - 16.5) / pop, Y = (y + .3) / pop, a = Math.atan2(Y / 5.4, X / 12.6), r = hyp(X / 12.6, Y / 5.4) / (1 + .055 * Math.cos(a * 8)); if (r < 1.02 && r > (Math.abs(sin(a)) > .75 ? .8 : .9)) return [...CYAN, 3]; if (r >= 1.02) return null;
        if (on) { for (let i = 0; i < 3; i++) { const j = Math.max(0, sin(t * 6 - i * .9)); if (hyp(X + 6 - i * 6, Y - .9 + 2 * j) < 1.75) return [...GOLD, 5]; } return null; }
        if (abs(X) < 1.9 && Y > 1.6 && Y < 3.8) return [...GRAY, 7]; if (hyp(X / 1.25, Y + 1) < 2.9 * lit) return [...GOLD, 6]; return lit === 1 && (abs(Y + .8) < .6 && abs(X) > 5.2 && abs(X) < 8.4) ? [...GOLD, 5] : null; };
    },
    reading(t, u) { // it turns the pages, and shuts the book
      const on = u < 0, q = mod(t, 1.1) / 1.1, turn = on ? ease(clamp((q - .5) / .42)) : 0, a = Math.PI * turn, wide = 12.4 * Math.cos(a), tall = 3.4 * sin(a), n = floor(t / 1.1), shut = on ? 0 : ease(clamp(u / .28));
      return (x, y) => { const h = head(x, y, -18, 0, { look: on ? -1.4 + 4.4 * mod(q * 2, 1) : 0, down: on ? 1.6 : 0 }); if (h !== undefined) return h; const X = x - 11;
        if (shut > .55) { if (abs(X) > 9 || abs(y) > 5.4) return null; if (X < -6.8) return [...WHITE, 3]; return abs(y) < 2.2 && abs(X - 1) < 4.4 ? (skull((X - 1) * 1.9, y * 2.6) === 1 ? [...WHITE, 4] : null) : [...RED, 3]; }
        const w = 14 * (1 - shut) + 8 * shut; for (const s of [-1, 1]) if (bone(x, y, 11 + s * (w - .4), 3.2, 11 + s * (w + 2.4), 6.4, 1)) return [...WHITE, 6];
        if (turn > .03 && turn < .97) { const p = X / wide; if (p > .04 && p < 1) { const top = -2.4 - tall * p, low = 4 - tall * p; if (y > top && y < low) return [...WHITE, 5]; } }
        if (abs(X) > w || y < -3.4 || y > 5) return null; const dip = Math.exp(-abs(X) / 2.4), top = -3.2 + dip, low = 4 + dip * .9; if (y < top || y > low + .9) return null; if (abs(X) < .7 || abs(X) > w - 1.2 || y < top + 1 || y > low) return [...CYAN, 3];
        const row = floor(y + 20); return mod(row, 2) && abs(X) > 2.6 && abs(X) < 11 - 5 * rnd(row, (X > 0 ? 7 : 3) + n) ? [...GRAY, 2] : null; };
    },
    writing(t, u) { // bony fingers on the keys, and then the page comes up
      const on = u < 0, T = floor(t * 8), key = [0, 1].map(i => on && mod(T + i, 2) ? floor(rnd(T, i + 2) * 4) : -1), lift = on ? 0 : 11 * ease(clamp(u / .16)), page = on ? 0 : ease(clamp((u - .1) / .3));
      return (x, y) => { const h = head(x, y, -20, 0, { look: on ? 1.6 * sin(t * 3) + 1 : 1.5, down: on ? 1.4 : -.5 }); if (h !== undefined) return h;
        if (page > .02) { const X = x - 13, Y = y - 11 * (1 - page); if (y < 2 && abs(X) < 9.4 && Y > -6) return abs(X) > 8 || Y < -4.8 ? [...WHITE, 7] : mod(floor(Y + 40), 2) && abs(X) < 6 && !(X > 1 && Y > 0) ? [...GRAY, 6] : null; }
        for (const s of [0, 1]) { const bx = -1 + s * 16, Y = y + lift; for (let f = 0; f < 4; f++) { const dn = key[s] === f ? 1.9 : 0, fx = bx + f * 4; if (seg(x, Y, fx + (f - 1.5) * -.5, -2.6, fx, .2 + dn) < .75) return [...WHITE, 6]; } if (Y < -2.4 && Y > -4.6 && x > bx - .4 && x < bx + 12.4) return [...WHITE, 5]; if (Y <= -4.6 && x > bx + 3 && x < bx + 9) return [...WHITE, 4]; }
        if (y > 2.8 && y < 5.8 && x > -4 && x < 30) { const k = floor((x + 3) / 4), hot = key.some((v, s) => v >= 0 && k === v + s * 4); return mod(x + 3, 4) < 1 ? null : [...(hot ? GOLD : GRAY), 2]; } return null; };
    },
    searching(t, u) { // it goes over the page with a glass, until it finds the gold
      const on = u < 0, way = v => [13 + 8.5 * sin(v * 1.9 - 1.3), -.3 + .5 * sin(v * 3.8)], from = way(on ? t : t - u), go = on ? 0 : ease(clamp(u / .22)), gx = from[0] + (19 - from[0]) * go, gy = from[1] + (-.3 - from[1]) * go, got = !on && u > .2, big = got ? 1 + .1 * sin(Math.PI * clamp((u - .2) / .25)) : 1;
      const word = (x, row) => rnd(floor((x + 60) / 5), row) > .1 && mod(floor(x + 60), 5) > 0;
      return (x, y) => { const X = (x - gx) / 1.22, Y = y - gy, r = hyp(X, Y) / big; if (r > 4.75 && r < 5.95) return [...(got ? GOLD : CYAN), 8];
        if (r <= 4.75) { if (got) return hyp(X * 1.05, Y) < 3 ? [...GOLD, 9] : null; return abs(Y) < 1.6 && abs(X) < 3.9 && mod(x * .55 + 40, 3) > .8 ? [...WHITE, 9] : null; }
        if (fat(x, y, gx - 6.4, gy + 4.2, gx - 14, 4.9, .95, .9)) return [...WHITE, 7]; const h = head(x, y, -20, 0, { look: Math.max(-1, Math.min(3, (gx - 6) / 5)), down: .6, jaw: got ? 1.2 : 0 }); if (h !== undefined) return h;
        if (got && r > 7 && r < 9.4 && abs(sin(Math.atan2(Y, X) * 3)) < .3) return [...GOLD, 3]; const row = floor(y + 6); return x > -9 && x < 29 && (row === 1 || row === 5) && word(x, row) ? [...GRAY, 1] : null; };
    },
    waiting(t, u) { // you have been gone so long that a spider moved in. Then it waves
      const on = u < 0, web = on ? clamp(.4 + t / 4) : 1, drop = on ? 0 : 60 * u * u, cx = -29, cy = -7, sy = -2 + 2 * sin(t * 1.3), nod = on ? .5 + .5 * sin(t * 1.5) : 0, up = on ? 0 : ease(clamp((u - .3) / .25)), sway = up * .34 * sin((u - .3) * 9) * (1 - clamp((u - 1.1) / .5));
      return (x, y) => { const h = head(x, y, !on && u < .45 ? 1.2 * sin(u * 60) : 0, nod, { shut: on && mod(t, 2.6) > .5, jaw: on ? .5 * nod : .8 * up, look: on ? 2 * sin(t) : 0 }); if (h !== undefined) { if (on && h && x < 1 && web > .8 && abs(mod(hyp(x - cx, y - cy) - 2, 6)) < .7) return [...GRAY, 5]; return h; }
        const Y = y - drop; if (drop < 14) { const r = hyp(x - cx, Y - cy), an = Math.atan2(Y - cy, x - cx); if (r < 30 * web && x < 0) { for (const a of [.1, .38, .72, 1.1, 1.45]) if (abs(an - a) * r < .6) return [...GRAY, 2]; if (r > 5 && mod(r + 1.3 * abs(sin((an - .1) * 9.4)) - 2, 6) < .95) return [...GRAY, 2]; }
          const X = x - 19, e = abs(X); if (Y < sy - 1.5 && e < .55) return [...GRAY, 2]; if (hyp(X / 1.25, Y - sy) < 2.1) return [...RED, 4]; if (e > 1.8 && e < 7) for (const k of [-1, 1]) { const kn = sy + k * .9 - 2.2, foot = sy + k * 1.4 + 2 + .5 * sin(t * 8 + k * 2 + (X > 0 ? 1 : 0)), ly = e < 4.2 ? sy + (kn - sy) * (e - 1.8) / 2.4 : kn + (foot - kn) * (e - 4.2) / 2.4; if (abs(Y - ly) < .7) return [...RED, 3]; } }
        if (up > .02) { const py = 8 * (1 - up), ox = 16, oy = 7 + py, ca = Math.cos(sway), sa = sin(sway), a = x - ox, b = y - oy, hx = a * ca + b * sa, hy = b * ca - a * sa; if (abs(hx) < 1.6 && hy > -4.6) return abs(hx) < .5 && hy > -3 ? null : [...WHITE, 5]; if (abs(hx) < 3.6 && hy <= -4.6 && hy > -7.4) return [...WHITE, 5]; for (const f of [-1.5, -.5, .5, 1.5]) if (seg(hx, hy, f * 2, -7, f * 3, -12 + abs(f) * .6) < .72) return [...WHITE, 5]; if (seg(hx, hy, -3, -5.4, -7, -7.6) < .72) return [...WHITE, 5]; } return null; };
    },
    finishing(t, u) { // it drops the mic, the arm goes with it, and the shades come down
      const on = u < 0, beat = abs(sin(t * 7)), out = on ? 0 : ease(clamp(u / .2)), v = Math.max(0, u - .36), w = Math.max(0, u - .92), fall = Math.min(44 * v * v, 5.4) - (v > .35 && v < .75 ? 2 * sin(Math.PI * (v - .35) / .4) : 0), lie = clamp((v - .2) / .3), cool = on ? 0 : ease(clamp((u - 1.15) / .22)), m = (a, b) => a + (b - a) * out;
      const hx = m(1.6, 13), hy = m(4, -3.4), mx = m(-4.2, 16.5), my = m(1.4, .4) + fall * .82, bx = m(1.6, 16.5) + 6 * lie * (on ? 0 : 1), by = (on || out < 1 ? m(4.2, -5.4) : -5.4 + 6.2 * lie) + fall * .82, ex = m(10, 2), ey = m(7, 4.4), a = 1 - clamp(w / .39), tx = ex + (hx - ex), ty = hy * a + 5 * (1 - a);
      return (x, y) => { if (cool > .02) { const X = x + 15, Y = y + 1.2 + 9 * (1 - cool); if (abs(X) < 6.9 && abs(Y) < 1.5 ) return Y > -.5 && abs(X) < 1.1 ? null : [...CYAN, 9]; }
        if (hyp((x - mx) / 1.1, y - my) < 2.7) return [...(hyp(x - mx + .9, y - my + .9) < 1 ? WHITE : GRAY), 8]; if (seg(x, y, mx, my, bx, by) < 1.25) return [...RED, 7];
        const h = head(x, y, -15, on ? -.5 * beat : 0, { jaw: on ? 1.5 * beat : cool > .9 ? 0 : .8, look: 2 * out, shut: on && beat > .5 }); if (h !== undefined) return h;
        if (on || out < 1 ? fat(x, y, hx, hy, ex, ey, .95, .9) : fat(x, y, tx, w ? ty : hy, ex, Math.min(5, ey + (w ? .6 : 0)), .95, .9)) return [...WHITE, 6]; if (!on && seg(x, y, -8, 6, ex - 2.4, 5.6) < .9) return [...WHITE, 5];
        if (!on && v > .34 && v < .62) { const d = abs(x - mx - 2); if (y > 1.4 && d > 7 + (v - .34) * 14 && d < 9.5 + (v - .34) * 22 && abs(y - 5.4 + (d - 6) * .45) < .8) return [...GOLD, 4]; }
        if (on) for (let i = 0; i < 2; i++) { const p = mod(t * .7 + i / 2, 1), nx = 6 + p * 19, ny = 1.8 - 1.8 * sin(p * 6 + i * 2); if (hyp((x - nx) / 1.3, y - ny - 1.2) < 1.75 || (abs(x - nx - 1.9) < .7 && y > ny - 5 && y < ny + 1.2) || (abs(y - ny + 4.2) < .9 && x > nx + 1.4 && x < nx + 5)) return [...[GOLD, CYAN][(i + floor(t * .7 + i / 2)) % 2], 2]; } return null; };
    },
  };
  const TEXT = { thinking: ['Thinking', 'Got it'], reading: ['Reading', 'Read it'], writing: ['Writing', 'Written'], searching: ['Searching', 'Found it'], waiting: ['Waiting for you', 'You are back'], finishing: ['Wrapping up', 'Done'] };
  const SET = glitchSet(DRAW, TEXT, { seed: 61, names: { waiting: 'waiting for you', finishing: 'wrapping up' }, wait: .75 }), BONES = SET.kinds, FULL = 5.1, bonesLines = SET.lines, bonesAll = (t, o = {}) => SET.all(t, { ...o, end: FULL });
  async function main(args = process.argv.slice(2)) { throw Error('Unavailable in Eve'); }
  module.exports = { BONES, bonesLines, bonesAll, main, bonesPen: { skull, bone, fat } };

})();
