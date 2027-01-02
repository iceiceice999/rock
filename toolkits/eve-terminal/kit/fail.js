// Copyright (c) 2026 Ben Gordon (Benji, @benjix). MIT license. https://github.com/benjilx/cli-kit
// Six error states: one progress bar, and six ways to lose it.
//   crack    it cracks and shatters       fuse     a spark runs along it, and it blows
//   melt     it gets hot and drips        snap     it bends until it breaks in two
//   sink     one end dips, and it goes under       burn     it burns down like a match
// Watch them:  node fail.js          around a command:  node fail.js melt npm test
//   failLines(kind, t, p, { text, said, end, bg, color })     4 lines, 47 wide. t is seconds, p is 0 to 1, and end is when it failed
(function () {
  'use strict';
  const { pixelMix: mix } = require('./pixels.js'), { sheet, sheetRun, sheetStack, sheetTall } = require('./sheet.js');
  const clamp = v => Math.max(0, Math.min(1, v)), ease = p => p * p * (3 - 2 * p), near = v => Math.floor(v + .5), rnd = n => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
  const WIDE = 24, WHITE = [255, 255, 255], BLACK = [0, 0, 0], DIM = [150, 150, 150], RED = [255, 69, 58], GREEN = [48, 209, 88], TRACK = [70, 70, 76], ASH = [84, 80, 80], YELLOW = [255, 226, 110], ORANGE = [255, 140, 36];
  // the bar itself, 24 pixels by 4. A lighter line on top, a darker one below, and round ends
  const bar = (x, y, p, ink = GREEN) => { if (x < 0 || y < 0 || x >= WIDE || y >= 4) return null; const end = (x < 1 || x >= WIDE - 1) && (y < 1 || y >= 3), on = clamp(p * WIDE - Math.floor(x)), c = mix(TRACK, ink, on); return [...(y < 1 ? mix(c, WHITE, .28) : y >= 3 ? mix(c, BLACK, .22) : c), end ? .45 : 1]; };
  const smoke = (s, x, y, t, k, n = 4) => { for (let i = 0; i < n; i++) { const v = (t * .75 + i / n) % 1; s.px(x + Math.sin(v * 5 + i * 2) * 1.2 + (i % 2), y - v * 5, [168, 164, 164], k * .5 * clear(t) * Math.sin(v * Math.PI)); } };
  // each one runs, then everything in the air clears, and it is still 3 seconds after it failed
  const rest = u => (u < 2.6 ? u : 2.6 + (v => (v - v * v / 2) * .4)(clamp((u - 2.6) / .4))), clear = u => clamp((2.8 - u) / .5);
  // u is seconds since it failed. (0, oy) is the corner of the block, and the bar starts one pixel below it
  const DRAW = {
    crack(s, oy, u, p) {
      // six pieces, cut on a slant. The cracks run out from the end of the progress, and then the pieces drop and tip
      const CUTS = [[4.2, .7], [8.1, -.9], [12.2, .5], [16, -.8], [19.8, .9]], TIP = [.42, -.5, .46, -.4, .5, -.44], SLIDE = [-.2, -.5, .2, -.3, .5, .4], LOW = [1.8, .6, 2, .8, 1.9, 1], who = (x, y) => CUTS.reduce((n, [c, k]) => n + (x + (y - 2) * k > c ? 1 : 0), 0), at = p * WIDE;
      if (u < .7) { const far = ease(clamp(u / .45)) * 24, shake = u < .14 ? Math.floor(u * 60) % 2 : 0; s.box(shake, oy + 1, WIDE, 4, (x, y) => (Math.abs(x - at) < far && who(x, y) !== who(x + 1, y) ? [20, 24, 22] : bar(x, y, p))); return; }
      const v = u - .7, mid = i => ((i ? CUTS[i - 1][0] : 0) + (i < 5 ? CUTS[i][0] : WIDE)) / 2;
      s.box(-1, oy, WIDE + 2, 8, (X, y) => { const x = X - 1; for (let i = 0; i < 6; i++) { const w = Math.max(0, v - i % 3 * .05), fall = Math.min(1, 11 * w * w), a = TIP[i] * fall, dx = x - mid(i) - SLIDE[i] * fall, dy = y - 3 - LOW[i] * fall, bx = dx * Math.cos(a) + dy * Math.sin(a) + mid(i), by = dy * Math.cos(a) - dx * Math.sin(a) + 2; if (who(bx, by) !== i || who(bx + 1, by) !== i) continue; const c = bar(bx, by, p); if (c) return [...mix(c, BLACK, fall * .14), c[3]]; } return null; });
      for (let i = 0; i < 8; i++) { const w = (rnd(i) - .5) * 26, y = 2 - (6 + rnd(i + 5) * 9) * v + 32 * v * v; if (y < 7 && y > -1) s.px(at + w * v, oy + y, mix(GREEN, WHITE, .6), clamp(1.6 - v * 2.4)); }
      if (v < .1) s.box(0, oy + 1, WIDE, 4, () => [...WHITE, .4 * (1 - v / .1)]);
    },
    fuse(s, oy, u, p) {
      const end = Math.ceil(p * WIDE), run = .75, x0 = clamp(u / run) * end, dead = u >= run;
      s.box(0, oy + 1, WIDE, 4, (x, y) => { const c = bar(x, y, p); if (x >= end) return dead ? [...mix(c, BLACK, .3 * clamp((u - run) * 4)), c[3]] : c; const hot = clamp(1 - (x0 - x) / 3), d = [...mix(y < 1 ? [92, 84, 84] : [68, 62, 62], RED, dead ? clamp(1 - (u - run) * 2.2) * hot : hot), c[3]]; return x < x0 ? d : c; });
      if (!dead) { s.box(near(x0) - 2, oy, 5, 6, (x, y) => { const r = Math.hypot(x - 2.5, y - 3); return r < 2.7 ? [...mix(WHITE, YELLOW, clamp(r / 2)), clamp(1.5 - r / 2)] : null; }); for (let i = 0; i < 6; i++) { const v = (u * 4.2 + i / 6) % 1, a = rnd(i + Math.floor(u * 4.2 + i / 6) * 9) * 3.1 + 1.6; s.px(x0 + Math.cos(a) * v * 5, oy + 3 - Math.sin(a) * v * 4 + v * v * 3, YELLOW, 1 - v); } }
      else { const v = (u - run) / .35; if (v < 1) s.box(near(end) - 6, oy - 1, 13, 9, (x, y) => { const r = Math.hypot(x - 6.5, (y - 4) * 1.2), k = 1.5 + v * 5; return r < k ? [...mix(WHITE, ORANGE, clamp(r / k + v * .4)), (1 - v) * 1.2] : null; }); smoke(s, near(end) - 1, oy + 1, u, clamp((u - run - .2) * 2) * 1.6); if (u > run + .6 && (u * 2.3) % 1 < .16) s.px(near(end) - 1 + (Math.floor(u * 2.3) % 3), oy + 1, YELLOW, .9); }
    },
    melt(s, oy, u, p) {
      const heat = ease(clamp(u / .6)), go = clamp((u - .35) / 1.9), end = p * WIDE;
      for (let x = 0; x < WIDE; x++) { const lit = x + .5 < end, wet = lit ? (.35 + .65 * Math.abs(Math.sin(x * 1.05 + .6))) : .12, top = 1 + ease(go) * wet * 2.7, low = 5 + Math.pow(go, 1.3) * (lit && x % 4 === 1 ? 3 : wet * 1.2), ink = lit ? mix(GREEN, mix([255, 70, 40], ORANGE, .5 + .5 * Math.sin(x * .8 + u * 3)), heat) : GREEN;
        for (let y = 0; y < 8; y++) { const cover = clamp(Math.min(y + 1, low) - Math.max(y, top)); if (cover <= 0) continue; const c = bar(x + .5, Math.min(3.5, Math.max(.5, (y + .5 - top) / Math.max(1, low - top) * 4)), p, ink); s.px(x, oy + y, lit ? mix(c, YELLOW, heat * clamp((y - top) / 9)) : c, cover * (y > 1 && y < 4 ? 1 : c[3])); } }
      for (let i = 0; i < 4; i++) { const x = 1 + 4 * ((i * 3 + 1) % Math.max(1, Math.floor(end / 4))), v = u * .9 + i * .27 - 1.1; if (v > 0 && v % 1 < .5) s.px(x, oy + 5 + (v % 1) * 6, ORANGE, .95 * clear(u)); }
    },
    snap(s, oy, u, p) {
      const at = 13, bend = u < .75 ? Math.pow(u / .75, 1.6) : 0, v = u - .75;
      if (v < 0) { for (let x = 0; x < WIDE; x++) { const w = x + .5, k = 1 - Math.pow((w - at) / (w < at ? at : WIDE - at), 2), up = 1 + 1.4 - bend * 2.4 * k - 1.4 * (1 - bend) + (bend > .6 ? Math.sin(u * 90) * .12 : 0); for (let y = -1; y < 8; y++) { const c = clamp(Math.min(y + 1, up + 4) - Math.max(y, up)); if (c > 0) { const q = bar(w, Math.min(3.5, Math.max(.5, y + .5 - up)), p); s.px(x, oy + y, mix(q, WHITE, bend * .5 * k * k), c * q[3]); } } } return; }
      const a = .3 * (1 - Math.exp(-v * 7) * Math.cos(v * 16)), low = Math.min(1, v * 6);
      s.box(-1, oy - 1, WIDE + 2, 9, (X, Y) => { const x = X - 1, y = Y - 1; for (const left of [true, false]) { const px = left ? 0 : WIDE, th = left ? a : -a, dx = x - px, dy = y - 3 - low * .4, bx = dx * Math.cos(th) + dy * Math.sin(th) + px, by = dy * Math.cos(th) - dx * Math.sin(th) + 2, tooth = at + (Math.floor(by * 1.3) % 2 ? .8 : -.7); if (left ? bx < tooth - .3 : bx > tooth + .5) { const c = bar(bx, by, p); if (c) return Math.abs(bx - tooth) < 1.3 ? [...mix(c, WHITE, .45), c[3]] : c; } } return null; });
      for (let i = 0; i < 7; i++) { const w = (rnd(i) - .5) * 22, h = -10 - rnd(i + 5) * 12, y = 2 + h * v + 30 * v * v; if (y < 7 && y > -1) s.px(at + w * v, oy + y, mix(GREEN, WHITE, .5), clamp(1.6 - v * 2)); }
    },
    sink(s, oy, u, p) {
      const rise = ease(clamp(u / .5)), go = clamp((u - .4) / 2), tilt = .2 * ease(clamp((u - .3) / .8)), down = Math.pow(go, 1.7) * 7.5, W = x => 8 - rise * 4.2 + Math.sin(x * .55 + u * 4) * .45 * rise * clear(u);
      s.box(-1, oy - 1, WIDE + 3, 9, (X, Y) => { const x = X - 1, y = Y - 1, dx = x - 9, dy = y - 3 - down, bx = dx * Math.cos(tilt) + dy * Math.sin(tilt) + 9, by = dy * Math.cos(tilt) - dx * Math.sin(tilt) + 2; return y < 8 ? bar(bx, by, p) : null; });
      for (let x = 0; x < WIDE; x++) for (let y = 0; y < 8; y++) { const w = W(x), c = clamp(y + 1 - w); if (c > 0 && u > 0) s.px(x, oy + y, y < w + .5 ? [150, 214, 255] : mix([40, 128, 235], [16, 62, 140], clamp((y - w) / 4)), c * (y < w + .5 ? .95 : .74)); }
      for (let i = 0; i < 6; i++) { const v = u * 1.1 - .9 - i * .33; if (v > 0 && v < 1.1) { const y = 8 - v * 4.2; if (y > W(6 + i * 2.4) + .3) s.px(5 + ((i * 7) % 13) + Math.sin(v * 9) * .6, oy + y, [214, 240, 255], .9 * clear(u)); } }
    },
    burn(s, oy, u, p) {
      const end = Math.ceil(p * WIDE), front = end - clamp(u / 2.1) * (end + 1), out = clamp((u - 2.1) / .3);
      s.box(0, oy + 1, WIDE, 4, (x, y) => { const c = bar(x, y, p); if (x >= end) return [...mix(c, BLACK, .2 * out), c[3]]; if (x < front) return [...mix(c, ORANGE, clamp(1 - (front - x) / 4) * .7), c[3]]; const old = clamp((x - front) / 7), thin = 1.9 * old * (.6 + .4 * rnd(Math.floor(x))); if (y < thin || y > 4 - thin * .3) return null; const glow = clamp(1 - (x - front) / 3.5) * (1 - out) + clamp(Math.sin(x * 2.7 + u * 5) - .72) * 1.6 * clamp(1.6 - out * 1.2); return mix(ASH, ORANGE, clamp(glow)); });
      if (out < 1) s.box(near(front) - 3, oy - 1, 7, 8, (x, y) => { const d = x - 3.5, tall = (6.4 + Math.sin(u * 23) * .9 + Math.sin(u * 37) * .6) * (1 - out), h = (7 - y) / tall, w = 2.7 * Math.sqrt(Math.max(0, 1 - h)) * (.55 + .7 * Math.min(1, h * 2.2)), lean = Math.sin(u * 15 + h * 2) * h * .8; if (h < 0 || h > 1 || Math.abs(d - lean) > w) return null; const k = Math.abs(d - lean) / w * .6 + h * .7; return k < .38 ? mix(WHITE, YELLOW, k * 2.6) : mix(YELLOW, [255, 84, 24], clamp((k - .38) * 1.7)); });
      smoke(s, near(Math.max(1, front)) + 1, oy + 1, u, clamp((u - 2.1) * 2), 3);
    },
  };
  const TEXT = { crack: ['Building', 'Build broke'], fuse: ['Starting', 'Crashed'], melt: ['Training', 'GPU too hot'], snap: ['Connecting', 'No internet'], sink: ['Saving', 'Disk full'], burn: ['Waiting', 'Timed out'] }, FAILS = Object.keys(DRAW);
  function put(s, row, kind, t, p, { text = TEXT[kind][0], said = TEXT[kind][1], end = null, ok = false } = {}) {
    const u = end !== null && t >= end ? t - end : -1, x = WIDE + 6, words = (w, n) => [...w].slice(0, n).join('');
    if (u >= 0 && !ok) { DRAW[kind](s, row * 2, rest(u), p); const at = `${Math.floor(p * 100)}%`, w = words(said, 15); s.say(x, row + 1, '✘', RED); s.say(x + 2, row + 1, w); if ([...w].length + at.length < 15) s.say(x + 3 + [...w].length, row + 1, at, DIM); return; } // and how far it got
    if (u >= 0) p = 1; const glint = (t * 26) % 60; s.box(0, row * 2 + 1, WIDE, 4, (a, b) => { const c = bar(a, b, p); return a < p * WIDE ? [...mix(c, WHITE, clamp(1 - Math.abs(a - glint + b * .6) / 3) * .35), c[3]] : c; });
    if (u >= 0) { s.say(x, row + 1, '✔', GREEN); s.say(x + 2, row + 1, words(text, 15)); return; } const w = words(text, 12), n = `${Math.floor(p * 100)}%`; s.say(x, row + 1, w); s.say(x + [...w].length + 1, row + 1, n, DIM);
  }
  function failLines(kind, t, p, o = {}) { const s = sheet(47, 4); put(s, 0, kind, t, p, o); return s.lines(o); }
  // all six, one after another. Each stops at its own percent
  const WHEN = [.9, 1.6, 2.3, 3, 3.6, 4.1], STOP = [.75, .625, .875, .75, .917, .792];
  function failAll(t, o = {}) { return sheetStack(FAILS, o.tall !== false, (s, row, k, i) => put(s, row, k, t, STOP[i] * (1 - Math.pow(1 - clamp((t + 1.2) / (WHEN[i] + 1.2)), 1.5)), { end: WHEN[i] })).lines(o); }
  async function main(args = process.argv.slice(2)) { throw Error('Unavailable in Eve'); }
  module.exports = { FAILS, failLines, failAll, main };

})();
