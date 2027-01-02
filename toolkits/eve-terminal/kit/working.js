// Copyright (c) 2026 Ben Gordon (Benji, @benjix). MIT license. https://github.com/benjilx/cli-kit
// What your agent is doing, in the glitch style, three rows each: thinking, searching, writing, running, asking, done
// Watch them:  node working.js          around a command:  node working.js searching npm test
//   workingLines(kind, t, { text, said, end, bg, color })     three lines, 47 wide, t seconds in. end is when it was done
(function () {
  'use strict';
  const { sheet, sheetRun } = require('./sheet.js'), { paint, hand, fist, seg, rnd, clamp, ease, mod, hyp, sin, WHITE, RED, CYAN, GOLD, GREEN, GRAY } = require('./glitch.js').glitchPen;
  const abs = Math.abs, floor = Math.floor;
  // each one gives the color of a dot, from the middle: x is -30 to 30, y is -6 to 6. u is seconds since it was done, or -1
  const DRAW = {
    thinking(t, u) { // the top of the head is open, and static pours out
      const open = u < 0 ? .75 + .25 * abs(sin(t * 5)) : 1 - ease(clamp(u / .22)), T = floor(t * 14), look = u < 0 ? 1.6 * sin(t * 1.9) : 0, a = -.62 * open, ca = Math.cos(a), sa = sin(a);
      return (x, y) => { const X = x + 11, Y = y + .6, lx = X * ca + Y * sa - 11, ly = Y * ca - X * sa - .6;
        if (ly < (open < .1 ? .6 : -.6) && hyp(lx / 11.5, (ly - 3.5) / 8.6) < 1) return [...WHITE, 2]; // the lid
        if (y > .2 && hyp(x / 11.5, (y - 3.5) / 8.6) < 1) { if (abs(y - 2.7) < 1.3 && abs(abs(x - look) - 4.6) < 1.7) return u >= .22 && y > 2.6 ? WHITE : null; return WHITE; }
        if (u > .22 && y < 1) { const an = Math.atan2(y - 3.5, x), r = hyp(x, (y - 3.5) * 1.3); if (r > 15.5 && r < 15.5 + 9 * clamp((u - .22) / .15) && abs(sin(an * 5)) > .95) return [...GOLD, 1]; }
        if (open > .1) { const d = abs(x), low = -2.5 + Math.max(0, d - 11) ** 1.55 * .13; if (y < low + 1.5 && y > low - 4.5 - d * .05 && d < 30 * open && rnd(floor(x) * 31 + T, floor(y) + T * 7) < .62 * (1.15 - d / 31)) return [...[WHITE, CYAN, RED, WHITE][floor(rnd(floor(x / 2), floor(y / 2) + T) * 4)], 1]; } return null; };
    },
    searching(t, u) { // the light finds eyes, and they are gone
      const hit = u < 0 ? 0 : ease(clamp(u / .2)), a = .3 * sin(t * 2.3) * (1 - hit), ca = Math.cos(a), sa = sin(a), T = floor(t * 10);
      const eyes = [[-7, -3.4, 0], [4, 3.4, 1], [13, -3.6, 2], [24, 2.8, 3], [27, -4, 4]];
      return (x, y) => { const X = x + 27, Y = y, b = X * ca + Y * sa, d = Y * ca - X * sa; if (b > -4 && b < 7 && abs(d) < 1.7) return b > 1 && b < 2.4 && d < 0 ? [...WHITE, 3] : [...RED, 3]; if (b >= 7 && b < 10.5 && abs(d) < 1.7 + (b - 7) * .5) return [...WHITE, 3];
        if (hit && x > 9 && x < 24.6 && abs(y) < 5.8) { if (x - 24 - y > 2.2) return null; if (x > 11.4 && ((abs(y + 1.5) < .6 && x < 18) || (abs(y - .5) < .6 && x < 21.6) || (abs(y - 2.5) < .6 && x < 19.6))) return null; return [...WHITE, 4]; }
        const lit = b >= 10.5 && abs(d) < 2.6 + (b - 10.5) * .13; if (lit) return rnd(floor(x), floor(y) + T * 3) < 1.05 - b / 75 ? [...GOLD, 1] : null;
        if (!hit) for (const [ex, ey, i] of eyes) { if (mod(t + i * .7, 2.1) < .12) continue; if (abs(abs(x - ex) - 1.9) < 1.1 && abs(y - ey) < 1.1) return [...WHITE, 2]; } return null; };
    },
    writing(t, u) { // it scribbles until the pencil snaps, and then it takes another
      const LAP = 2.65, at = u < 0 ? t : t - u, q = mod(at, LAP), go = u < 0 ? clamp(q / 1.95) : 1, px = u < 0 ? -27 + 40 * go : -27 + 40 * ease(clamp(clamp(q / 1.95) + clamp(u / .2))), broke = u < 0 ? clamp((q - 1.95) / .5) : 0, lift = u < 0 ? 0 : 9 * ease(clamp((u - .22) / .25)), ink = v => 1.3 + 3 * sin(v * .95) * (.6 + .4 * sin(v * .37 + 1)), ty = ink(px) - lift - (broke > .55 ? (1 - broke) * 14 : 0), swap = u < 0 && broke > .15 && broke < .55;
      return (x, y) => { const X = x - px - (broke ? sin(broke * 40) * .5 : 0), Y = y - ty;
        if (!swap) { const d = seg(X, Y, 0, 0, 17, -6.6); if (d < 1.2 && !(broke && broke < .55 && X < 6)) return X < 2 ? [...WHITE, 5] : X > 14.6 ? [...RED, 5] : [...GOLD, 5]; if (d > 1.9 && (seg(X, Y, 10, -1.6, 12, -1) < 2 || seg(X, Y, 12, -.6, 30, 2.4) < 2.2)) return [...WHITE, 3]; }
        if (broke && broke < .7) { const k = broke / .7, bx = px + 2 - 13 * k, by = -1 - 13 * k + 22 * k * k, c = Math.cos(k * 9), s = sin(k * 9), A = (x - bx) * c + (y - by) * s, B = (y - by) * c - (x - bx) * s; if (abs(A) < 3.6 && abs(B) < 1.1) return A < -2 ? [...WHITE, 4] : [...GOLD, 4]; for (let i = 0; i < 5; i++) if (hyp(x - px - 2 - (rnd(i, 4) - .5) * 24 * k, y + 1 - (rnd(i, 5) - .8) * 12 * k) < .7) return [...RED, 4]; }
        if (u > .2 && abs(y - 5.4) < .7 && x > -27 && x < -27 + 200 * (u - .2) && x < 14) return [...RED, 1]; if (x > -28 && x < px && Math.min(abs(y - ink(x)), abs(y - ink(x + .5)), abs(y - ink(x - .5))) < .75) return [...CYAN, 1]; return null; };
    },
    running(t, u) { // the legs go as fast as they can, and get nowhere
      const stop = u < 0 ? 0 : ease(clamp(u / .3)), w = u < 0 ? t * 13 : (t - u) * 13 + 2 * stop, by = u < 0 ? -abs(sin(w)) * .9 : 0, road = t * 46 - (u > 0 ? u * 46 * stop : 0);
      const legs = [0, Math.PI].map(o => { const s = sin(w + o), c = Math.cos(w + o), hip = [-1, -6 + by], th = .95 * s * (1 - stop) + (o ? .32 : -.32) * stop, kn = [hip[0] + 6.4 * sin(th), hip[1] + 5.4 * Math.cos(th)], sh = th - (.25 + 1.15 * clamp(c * .5 + .5)) * (1 - stop) - .05 * stop, ft = [kn[0] + 6.8 * sin(sh), Math.min(4.3, kn[1] + 5.6 * Math.cos(sh))]; return { hip, kn, ft }; });
      return (x, y) => { for (const { hip, kn, ft } of legs) { if (seg(x, y, ft[0], ft[1], ft[0] + 3, ft[1] + .3) < 1.35) return [...RED, 4]; if (Math.min(seg(x, y, ...hip, ...kn), seg(x, y, ...kn, ...ft)) < 1.35) return [...WHITE, 3]; } if (abs(x + 1) < 3 && y < -4.6) return [...WHITE, 3];
        if (u >= 0) { const fx = 34 - 19 * stop; if (x > fx - 4.1 && x < fx + 13 && y < 5.4) return x < fx - 3 ? [...GRAY, 2] : y < 2 ? (mod(floor((x - fx + 5) / 4) + floor((y + 6) / 4), 2) ? [...WHITE, 1] : null) : null; }
        if (y > 5) return mod(x + road, 9) < 5.5 ? [...GRAY, 0] : null; if (u < 0) { const r = floor((y + 6) / 2), l = mod(x + t * (38 + 9 * r) + r * 17, 34); if (mod(floor(y + 6), 2) === 0 && l < 7 && abs(x + 1) > 9 && r < 5) return [...CYAN, 0]; for (let i = 0; i < 4; i++) { const k = mod(t * 2.4 + i / 4, 1); if (hyp(x + 9 + 15 * k, y - 4.4 + 4 * k * rnd(i, floor(t * 2.4 + i / 4))) < 1.5 * (1 - k)) return [...GRAY, 1]; } } return null; };
    },
    asking(t, u) { // it knocks on the glass, from the inside
      const q = mod(t, 1.5), n = floor(q / .24), k = u < 0 && n < 3 ? mod(q, .24) / .24 : 1, hit = u < 0 && n < 3 ? Math.exp(-k * 4) : 0, size = u < 0 ? .82 + .26 * hit : 1, up = u < 0 ? 0 : ease(clamp(u / .16)), wave = u < 0 ? 0 : 3 * sin(Math.min(u, 1) * 13) * clamp(1.05 - u);
      return (x, y) => { if (u >= 0) { const h = hand(x - wave * (6 - y) / 8, y, [up, up, up, up, up]); if (h) return h; } else { const X = x / size, Y = (y - .2) / size, f = fist(X, Y); if (f) return Y < -1.5 && hit > .25 ? [...RED, 3] : [...WHITE, 2]; }
        const r = hyp(x, y * 1.7); if (hit > .12) { const a = Math.atan2(y * 1.7, x), far = 11 + 15 * k; if (r > 11 && abs(r - far) < 2.6 && abs(sin(a * 5)) > .35) return [...GOLD, 1]; }
        if (u < 0 && abs(x) > 12) { const crack = (s, a, b) => { const X = s * x; return X > 10 && X < a && abs(y - b * (X - 10) / 14 - 1.1 * sin(floor(X / 3) * 2.3 + s)) < .6; }; if (crack(1, 25, -4) || crack(1, 22, 3.6) || crack(-1, 24, 4) || crack(-1, 27, -3.2)) return [...CYAN, 0]; }
        if (u >= 0 && u < .5 && abs(r - 9 - u * 44) < 1.4 && abs(x) > 12) return [...GOLD, 1]; if (abs(x) > 28.6 && abs(y) < 5.8) return [...GRAY, 0]; return null; };
    },
    done(t, u) { // it holds the mic, and then it does not
      const fall = u < 0 ? 0 : u, d = fall < .2 ? 130 * fall * fall / 1 : 0, land = 3.4, y0 = -1.2, my = u < 0 ? y0 + .5 * sin(t * 6) : fall < .19 ? y0 + 128 * fall * fall : fall < .45 ? land - 3.6 * sin(Math.PI * (fall - .19) / .26) : fall < .62 ? land - 1.2 * sin(Math.PI * (fall - .45) / .17) : land, tilt = u < 0 ? .12 * sin(t * 4) : .5 * sin(Math.min(1, fall / .62) * Math.PI) * (fall < .3 ? 1 : .5), ca = Math.cos(tilt), sa = sin(tilt), off = u < 0 ? 0 : 9 * ease(clamp(u / .3)), roll = u < 0 ? 0 : 0;
      return (x, y) => { const X = (x - roll) * ca + (y - my) * sa, Y = (y - my) * ca - (x - roll) * sa;
        if (u < .5) { const hy = y + off - (u < 0 ? my - y0 : 0), open = u < 0 ? 0 : 1.4; for (let i = 0; i < 4; i++) if (abs(x + 7.5 - i * 3.3 + (i - 1.5) * -open) < 1.3 && hy > -6 && hy < 1.8 - (i === 3 ? 1 : 0)) return hy > .2 - (i === 3 ? 1 : 0) ? [...RED, 5] : [...WHITE, 4]; }
        if (hyp(X - 12, Y) < 4.4) return mod(floor(X + 40) + floor(Y + 40), 2) ? [...WHITE, 2] : null; if (X > 6.4 && X < 8.6 && abs(Y) < 3) return [...RED, 3]; if (X > -17 && X <= 6.4 && abs(Y) < 1.3 + (X + 17) * .045) return [...GRAY, 2];
        if (u < 0) { const r = hyp(x - 12, y * 1.25 - my), f = mod(t * 22, 5); if (x > 15 && r > 6 && r < 18 && abs(y) < (x - 11) * .55 && mod(r - f, 5) < 1.4) return [...CYAN, 1]; } else if (fall > .19 && fall < .6) { const w = (fall - .19) * 70; if (y > 1 && abs(abs(x) - 12 - w * .7) < 1 + (6 - y) * .25 && y > 3 - w * .1) return [...GOLD, 1]; } return y > 5 && u >= 0 ? [...GRAY, 0] : null; };
    },
  };
  const TEXT = { thinking: ['Planning it', 'Got an idea'], searching: ['Reading files', 'Found it'], writing: ['Editing code', 'Code written'], running: ['Running tests', 'Tests passed'], asking: ['Can I push?', 'You said yes'], done: ['Wrapping up', 'Done'] };
  const WORKING = Object.keys(DRAW), NAMES = { asking: 'needs you' }, AT = 32, FULL = 5.3, DONE = .5;
  function put(s, row, oy, kind, t, { text = TEXT[kind][0], said = TEXT[kind][1], end = null } = {}) {
    const u = end !== null && t >= end ? t - end : -1, i = WORKING.indexOf(kind), T = floor(t * 12), torn = u >= 0 ? u < .1 : mod(T + i * 5 + 3, 19) < 2;
    paint(s, row, oy, DRAW[kind](t, u), { t, i: i + 7, torn });
    if (u >= DONE) { s.say(AT, row + 1, '✔', GREEN); s.say(AT + 2, row + 1, said, WHITE); } else s.say(AT, row + 1, text, WHITE);
  }
  function workingLines(kind, t, o = {}) { const s = sheet(47, 3); put(s, 0, 0, kind, t, o); return s.lines(o); }
  // all six, one under the other, each with its name on top. They run together, and they are done together
  function workingAll(t, o = {}) { const tall = o.tall !== false, s = sheet(47, tall ? 30 : 23); WORKING.forEach((k, i) => { if (tall) s.say(0, i * 5, NAMES[k] || k, WHITE); put(s, i * (tall ? 5 : 4) + (tall ? 1 : 0), tall ? 1 : 0, k, t, { end: FULL }); }); return s.lines(o); }
  async function main(args = process.argv.slice(2)) { throw Error('Unavailable in Eve'); }
  module.exports = { WORKING, workingLines, workingAll, main };

})();
