// Copyright (c) 2026 Ben Gordon (Benji, @benjix). MIT license. https://github.com/benjilx/cli-kit
// Six glitch spinners, three rows each: eyes, teeth, fingers, fly, wires, call. Every line is redrawn as it moves, and the picture tears
// Watch them:  node glitch.js          around a command:  node glitch.js eyes npm test
//   glitchLines(kind, t, { text, said, end, bg, color })     three lines, 47 wide, t seconds in. end is when the job was done
(function () {
  'use strict';
  const { sheet, sheetRun } = require('./sheet.js');
  const WIDE = 60, DONE = .5, near = v => Math.floor(v + .5), clamp = v => Math.max(0, Math.min(1, v)), ease = p => p * p * (3 - 2 * p), mod = (a, b) => ((a % b) + b) % b, hyp = Math.hypot, sin = Math.sin;
  const WHITE = [255, 255, 255], RED = [255, 34, 46], CYAN = [0, 220, 255], GOLD = [255, 214, 40], GREEN = [48, 230, 96], GRAY = [128, 128, 136];
  const rnd = (a, b = 0) => { let h = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const seg = (x, y, a, b, c, d) => { const p = clamp(((x - a) * (c - a) + (y - b) * (d - b)) / ((c - a) ** 2 + (d - b) ** 2 || 1)); return hyp(x - a - (c - a) * p, y - b - (d - b) * p); };
  // each one gives the color of a dot, from the middle: x is -30 to 30, y is -6 to 6. A fourth number says which color wins in a character
  const DRAW = {
    eyes(t, u) { // they read along a line, and jump back
      const spot = [-4, -2, 0, 2, 4], q = mod(t, 1.7), n = Math.min(4, Math.floor(q / .3)), was = n ? spot[n - 1] : 4, gx = u < 0 ? was + (spot[n] - was) * ease(clamp((q - n * .3) / .09)) : 0;
      const wink = u < 0 ? 1 - .92 * sin(Math.PI * clamp((mod(t, 2.9) - 2.6) / .2)) : 1 - ease(clamp(u / .35));
      const eye = (x, y) => { const s = x < 0 ? -1 : 1, dx = x - s * 15, nose = -s * dx; if (Math.abs(dx) > 13) return null; const h = 5.7 * Math.sqrt(1 - (dx / 13) ** 2);
        if (wink < .12) { const lid = 1 + h * .42; if (Math.abs(y - lid) < .8) return WHITE; return y > lid && y < lid + 2.4 && mod(near(dx), 5) === 2 ? WHITE : null; }
        const top = (-h + clamp((nose + 4) / 15) * 4) * wink, low = h * .9 * wink; if (y < top || y > low) return null; return WHITE; }; eye.iris = wink > .5 ? near(gx / 2) : null; return eye;
    },
    teeth(t, u) { // the bottom row grinds from side to side
      const g = u < 0 ? 3.4 * sin(t * 6.5) : 3.4 * sin((t - u) * 6.5) * (1 - ease(clamp(u / .3))), ray = u < .3 ? 0 : 5 * sin(Math.PI * clamp((u - .3) / .7));
      return (x, y) => { const v = y - 1 + 3 * (x / 29) ** 2, H = 5.2 * Math.sqrt(Math.max(0, 1 - (x / 29.6) ** 2));
        if (u < 0) for (let i = 0; i < 4; i++) { const a = t * 2.6 + i / 4, k = Math.floor(a), l = a - k, sx = (rnd(k, i) - .5) * 40, px = sx + (rnd(k, i + 9) - .5) * 26 * l, py = 1 - 3 * (sx / 29) ** 2 - 9 * l + 15 * l * l; if (hyp(x - px, y - py) < .9) return [...GOLD, 4]; }
        if (ray && ((Math.abs(x + 7) < .6 && Math.abs(y + 2) < ray) || (Math.abs(y + 2) < .6 && Math.abs(x + 7) < ray * 1.6))) return [...WHITE, 5];
        if (Math.abs(v) > H || Math.abs(v) < .55) return null; const X = x + 3.5 + (v > 0 ? g : 0), n = Math.floor(X / 7); if (mod(X, 7) < 1.1) return null; if (u >= .2 && v < 0 && n === -1) return [...GOLD, 3]; return WHITE; };
    },
    fingers(t, u) { // they drum on the desk, one after another, and the coffee jumps
      if (u >= .12) { const pop = 1 + .22 * sin(Math.PI * clamp((u - .12) / .25)); return (x, y) => { x = x / pop; y = (y - 5.5) / pop + 5.5; if (x > 11.4 && x < 21 && y > -1.4) return x < 13 ? null : [...CYAN, 1]; if (seg(x, y, 1.5, 1.5, -1.6, -3.8) < 1.9 || seg(x, y, 3.4, 1, .4, -1.4) < 1.6) return WHITE; for (let i = 0; i < 3; i++) if (seg(x, y, -5.4 + (i === 2 ? 1 : 0), .2 + i * 2.5, 3, .2 + i * 2.5) < .95) return WHITE; return x > 3 && x < 11.4 && y > -1 && y < 6 ? WHITE : null; }; }
      const a = 2.1 * t - 4 * (1 - Math.exp(-t / 5)), F = [0, 1, 2, 3].map(i => { const q = mod(a - i * .12, 1), up = q < .3 ? ease(q / .3) : q < .42 ? 1 - ((q - .3) / .12) ** 2 : 0; return { c: -12.5 + i * 8, tip: 5 - up * 5.6, hit: q > .42 && q < .54 }; }), jump = F.some(f => f.hit) ? 1 : 0;
      return (x, y) => { for (const { c, tip } of F) { const d = Math.abs(x - c), e = tip - y; if (d < 3 && y > -3.4 && e > 0) return e < 1.1 && d > 2 ? null : e > .9 && e < 3 ? [...RED, 5] : [...WHITE, 3]; }
        if (y < -4.4 ? Math.abs(x) < 8.6 : y < -3.4 ? x > -13.6 && x < 13.6 : y < -1.4 && F.some(f => Math.abs(x - f.c) < 3)) return [...WHITE, 2]; if (seg(x, y, 13, -3.2, 18, -.6) < 1.7 || seg(x, y, 18, -.6, 21.5, 3) < 1.9) return seg(x, y, 21, 2.6, 22, 3.6) < 1.1 ? [...RED, 4] : [...WHITE, 2];
        const Y = y + jump * 1.1; if (x > -29 && x < -21.5 && Y > -1.6 && Y < 4.9) return x < -27 ? (Math.abs(Y - 1.6) < 1.9 && !(x > -28 && Math.abs(Y - 1.6) < .9) ? [...GOLD, 1] : null) : [...GOLD, 1]; return y > 5 ? [...GRAY, 0] : null; };
    },
    fly(t, u) { // around and around, and then onto the words, to rub its hands
      const lap = 3, air = s => [16 * sin(s * 3.1) + 4 * sin(s * 9.7), 3.4 * sin(s * 5.3 + 1) + 1.1 * sin(s * 13), 1.45], sit = [46, -3.7, 1], at = s => { const q = mod(s, lap), p = q < 1.9 ? 0 : q < 2.1 ? ease((q - 1.9) / .2) : q < 2.8 ? 1 : 1 - ease((q - 2.8) / .2), f = air(s); return [...f.map((v, i) => v + (sit[i] - v) * p), p]; };
      let m = at(t); if (u >= 0) { const f = at(t - u), p = ease(clamp(u / .14)); m = [f[0] * (1 - p), f[1] * (1 - p), f[2] + (1.45 - f[2]) * p, 0]; }
      const [fx, fy, S, down] = m, way = u >= 0 || at(t + .03)[0] >= fx || down > .9 ? 1 : -1, flap = Math.floor(t * 24) % 2, rub = sin(t * 34), old = u < 0 && down < .5 ? [2, 3, 4, 5, 6, 7, 8].map(k => at(t - k * .05)) : [];
      return (x, y) => {
        if (u >= .14) { const r = hyp(x, y * 1.05), a = Math.atan2(y, x), slam = 1 + .5 * (1 - clamp((u - .14) / .08)); if (r < 3.4 + 2.6 * Math.max(0, sin(a * 7 + 1)) * rnd(Math.floor((a + 4) * 3))) return [...RED, 3]; const px = x / slam, py = y / slam; if (Math.abs(px) < 11 && Math.abs(py) < 6) return Math.abs(px) > 10 || Math.abs(py) > 5 || mod(near(px - .5), 3) === 0 || mod(near(py - .5), 3) === 0 ? WHITE : null; return px >= 11 && px < 29.5 && Math.abs(py) < 1.1 ? [...GOLD, 1] : null; }
        const a = (x - fx) / S * way, b = (y - fy) / S; if (hyp(a - 3.4, b) < 1.75) return [...RED, 3]; if ((a / 3.6) ** 2 + (b / 1.9) ** 2 < 1) return [...WHITE, 2];
        if (down > .9) { if (b > .8 && b < 3 && Math.abs(mod(a + 3, 2.4) - 1) < .45 && Math.abs(a) < 3) return [...GRAY, 1]; if (seg(a, b, 4, 1, 6.6, .4 + rub) < .6 || seg(a, b, 4, 1, 6.6, .4 - rub) < .6) return [...WHITE, 2]; }
        if (seg(a, b, -.5, -1.4, flap && down < .9 ? -2.5 : -6.4, flap && down < .9 ? -5.6 : -2.6) < 1.5) return [...GRAY, 1];
        for (const p of old) if (hyp(x - p[0], y - p[1]) < .55) return [...GRAY, 0]; return null; };
    },
    wires(t, u) { // two cut ends jump at each other
      const p = u < 0 ? 0 : ease(clamp(u / .2)), T = Math.floor(t * 12), lx = (-8 + 2.2 * sin(t * 7.3)) * (1 - p), rx = (8 + 2.2 * sin(t * 8.9 + 1)) * (1 - p), wave = (x, s) => (sin(x * .2 * s + t * 9 * s) * 3.1 * (1 - Math.abs(x) / 31) + (s > 0 ? 1 : -1) * .8) * (1 - p), ly = wave(lx, 1), ry = wave(rx, -1), arc = u < 0 && mod(T, 5) !== 0;
      return (x, y) => { if (u >= .2) { const run = (u - .2) * 90; if (Math.abs(y) < (Math.abs(x) < 3 ? 2.6 : 1.5)) return Math.abs(Math.abs(x) - run) < 5 ? [...WHITE, 3] : Math.abs(x) < run ? [...GREEN, 2] : x < 0 ? RED : CYAN; return u < .6 && Math.abs(hyp(x, y * 1.6) - run * .5) < .8 && rnd(near(x), T) < .6 ? [...GOLD, 1] : null; }
        if (arc && x > lx && x < rx) { const f = (x - lx) / (rx - lx || 1), k = Math.floor(f * 6), e = i => (i === 0 || i === 6 ? 0 : (rnd(T, i) - .5) * 9), yy = ly + (ry - ly) * f + e(k) + (e(k + 1) - e(k)) * (f * 6 - k); if (Math.abs(y - yy) < 1) return [...WHITE, 4]; }
        if (u < 0) for (let i = 0; i < 5; i++) { const a = t * 1.9 + i / 5, k = Math.floor(a), l = a - k, sx = (rnd(k, i) - .5) * 30 * l, sy = -5 * l * rnd(k, i + 5) + 11 * l * l - 1; if (hyp(x - sx, y - sy) < .75) return [...GOLD, 3]; }
        const s = x < 0 ? 1 : -1, end = x < 0 ? lx : rx, d = s * (end - x); if (d < 0) return null; const w = y - wave(x, s); if (d < 5) return Math.min(Math.abs(w), Math.abs(w - (5 - d) * .5), Math.abs(w + (5 - d) * .5)) < .55 ? [...GOLD, 2] : null; return Math.abs(w) < 1.6 ? (x < 0 ? RED : CYAN) : null; };
    },
    call(t, u) { // it rings, and rings
      const q = mod(t, 1.5), on = u < 0 && q < 1 ? sin(Math.PI * clamp(q / .1) * .5) * clamp((1 - q) / .08) : 0, jx = sin(t * 41) * 1.5 * on, jy = -Math.abs(sin(t * 27)) * 1.9 * on, p = u < 0 ? 0 : ease(clamp(u / .35)), turn = sin(t * 33) * .1 * on - p * .3, ca = Math.cos(turn), sa = sin(turn), far = 16 + mod(t * 26, 6);
      return (x, y) => { const X = x - jx - p * 4, Y = y - jy + 2.4 - p * .9, a = X * ca + Y * sa, b = Y * ca - X * sa; if ((Math.abs(a) < 13 && b > -2.2 && b < .2) || (Math.abs(Math.abs(a) - 11) < 2.9 && b > -1.6 && b < 2.8)) return [...WHITE, 2];
        const bx = x - jx * .4; if (y > .6 && Math.abs(bx) < 6.5 + (y - .6) * 1.05) { const r = hyp(bx, (y - 3.6) * 1.1); return r < 2.5 && r > 1 ? null : [...RED, 1]; }
        const r = hyp(x, y * 1.5); if (on > .3 && Math.abs(y) < Math.abs(x) * .27 && r > 16 && r < 29 && mod(r - far, 6) < 1.7) return [...GOLD, 1]; return null; };
    },
  };
  const TEXT = { eyes: ['Reading it all', 'Read it'], teeth: ['Debugging', 'Fixed'], fingers: ['Waiting on CI', 'CI passed'], fly: ['Finding the bug', 'Got it'], wires: ['Connecting', 'Connected'], call: ['Calling the API', 'It picked up'] };
  const GLITCHES = Object.keys(DRAW), NAMES = { wires: 'live wires', call: 'missed call' }, AT = 32, FULL = 5.3;
  // the shaky pen: 12 dots tall, from fn(x, y). Lines are redrawn 9 times a second, a hair off, and a torn picture slides sideways in strips
  function paint(s, row, oy, fn, { t, i = 0, torn = false, wide = WIDE, iris = {}, shaky = 1 }) { const T = Math.floor(t * 12), B = Math.floor(t * 9);
    for (let y = 0; y < 12; y++) { const off = torn ? near((rnd(T, Math.floor(y / 3) + i * 8) - .5) * 13) : 0, shake = (rnd(B, y + i * 20) - .5) * .9 * shaky;
      for (let x = 0; x < wide; x++) { const X = x - 29.5 - off + shake, Y = y - 5.5; let k = fn(X, Y); if (!k && torn) k = fn(X + 3, Y) ? [...RED, -1] : fn(X - 3, Y) ? [...CYAN, -1] : null; if (k && !iris[(row + ((oy * 2 + y) >> 2)) * 47 + (x >> 1)]) s.dot(x, (row * 2 + oy) * 2 + y, k, k[3] || 0); } }
  }
  // a hand from the front, middle at 0. up is five amounts, thumb first: 0 is folded, 1 is up
  function hand(x, y, up) {
    if (y > 6) return null; for (let i = 0; i < 4; i++) { const h = up[i + 1], top = .4 - h * [5, 6.3, 6.1, 4.6][i]; if (Math.abs(x + 6.3 - i * 4.2) < 1.5 && y > top && y < 1.6) return h > .5 && y < top + 1.6 ? [...RED, 3] : WHITE; }
    const h = up[0]; if (seg(x, y, 7.6, 3.8, 8.6 + 3.6 * h, 3.6 - 4 * h) < 1.4) return h > .5 && y < .9 - h ? [...RED, 3] : WHITE; if (Math.abs(x) > 7.9 || y < 1.6) return null;
    for (let i = 0; i < 4; i++) if (up[i + 1] < .5 && Math.abs(x + 6.3 - i * 4.2) < 1.5 && Math.abs(y - 3.6) < .5) return null; return WHITE;
  }
  function put(s, row, oy, kind, t, { text = TEXT[kind][0], said = TEXT[kind][1], end = null } = {}) {
    const u = end !== null && t >= end ? t - end : -1, i = GLITCHES.indexOf(kind), fn = DRAW[kind](t, u), T = Math.floor(t * 12), torn = u >= 0 ? u < .16 : mod(T + i * 5, 17) < 2, wide = kind === 'fly' ? 94 : WIDE, iris = {};
    // the irises are solid pixels, so they sit on whole characters
    if (fn.iris !== undefined && fn.iris !== null) for (const mid of [7, 22]) ['.rrrr.', 'rrkkrr', 'rrkkrr', '.rrrr.'].forEach((l, j) => [...l].forEach((ch, k) => { const x = mid + (mid < 15 ? Math.min(1, fn.iris) : Math.max(-1, fn.iris)) + k - 2, y = row * 2 + 2 + j; if (!fn(x * 2 + 1 - 30, j * 2 - 3)) return; iris[(y >> 1) * 47 + x] = 1; if (ch === 'r') s.px(x, y, RED); }));
    paint(s, row, oy, fn, { t, i, torn, wide, iris });
    if (u >= DONE) { s.say(AT, row + 1, '✔', GREEN); s.say(AT + 2, row + 1, said, WHITE); } else s.say(AT, row + 1, text, WHITE);
  }
  function glitchLines(kind, t, o = {}) { const s = sheet(47, 3); put(s, 0, 0, kind, t, o); return s.lines(o); }
  // all six, one under the other, each with its name on top. They run together, and they are done together
  function glitchAll(t, o = {}) { const tall = o.tall !== false, s = sheet(47, tall ? 30 : 23); GLITCHES.forEach((k, i) => { if (tall) s.say(0, i * 5, NAMES[k] || k, WHITE); put(s, i * (tall ? 5 : 4) + (tall ? 1 : 0), tall ? 1 : 0, k, t, { end: FULL }); }); return s.lines(o); }
  async function main(args = process.argv.slice(2)) { throw Error('Unavailable in Eve'); }
  // the same hand as a fist, seen from the front
  function fist(x, y) { if (Math.abs(x) > 8.6 || y < -5.2 || y > 5.2) return null; if (y < .6) { const i = Math.floor((x + 8.6) / 4.3), c = i * 4.3 - 6.45; return Math.abs(x - c) < 1.6 && (y > -4 || Math.abs(x - c) < 1) ? WHITE : null; } if (y < 1.6) return x > 5 ? WHITE : null; return y < 4.2 || Math.abs(x) < 7 ? WHITE : null; }
  // six pictures as one set. draw is a function for each one, text is [while it runs, when it is done], and names are the ones to show on top
  function glitchSet(draw, text, { seed = 0, names = {}, mark = '✔', ink = GREEN, wait = DONE } = {}) {
    const kinds = Object.keys(draw);
    const put = (s, row, oy, kind, t, { text: busy = text[kind][0], said = text[kind][1], end = null, bad = false, p } = {}) => {
      const u = end !== null && t >= end ? t - end : -1, i = kinds.indexOf(kind), torn = u >= 0 ? u < .1 : mod(Math.floor(t * 12) + i * 5 + seed, 23) < 2, over = u >= wait;
      paint(s, row, oy, draw[kind](t, u, { bad, p }), { t, i: i + seed + 7, torn }); if (over) { s.say(32, row + 1, bad ? '✖' : mark, bad ? RED : ink); s.say(34, row + 1, bad || said, WHITE); } else s.say(32, row + 1, busy, WHITE); };
    return { kinds, put, lines(kind, t, o = {}) { const s = sheet(47, 3); put(s, 0, 0, kind, t, o); return s.lines(o); },
      all(t, o = {}) { const tall = o.tall !== false, s = sheet(47, tall ? 30 : 23); kinds.forEach((k, i) => { if (tall) s.say(0, i * 5, names[k] || k, WHITE); put(s, i * (tall ? 5 : 4) + (tall ? 1 : 0), tall ? 1 : 0, k, t, { end: o.end }); }); return s.lines(o); } };
  }
  module.exports = { GLITCHES, glitchLines, glitchAll, main, glitchPen: { glitchSet, paint, hand, fist, seg, rnd, near, clamp, ease, mod, hyp, sin, WHITE, RED, CYAN, GOLD, GREEN, GRAY } };

})();
