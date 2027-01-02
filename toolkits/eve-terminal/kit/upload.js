// Copyright (c) 2026 Ben Gordon (Benji, @benjix). MIT license. https://github.com/benjilx/cli-kit
// Six upload states. Each one carries your file up and away:
//   rocket    it fuels up, and launches when the file is in        tube      a capsule loads, and gets sucked away
//   truck     boxes go in the back, and it drives off              bottle    your file goes in, and a wave takes it
//   airship   it fills with air, and floats off                    cannon    the fuse burns down, and off it goes
// Watch them:  node upload.js          around a command:  node upload.js rocket scp -v site.zip me@example.com:
//   uploadLines(kind, t, p, { name, end, bg, color })     3 lines, 47 wide. t is seconds, p is 0 to 1, and end is when it finished
(function () {
  'use strict';
  const { pixelMix: mix } = require('./pixels.js'), { sheet, sheetRun, sheetStack, sheetTall } = require('./sheet.js');
  const clamp = v => Math.max(0, Math.min(1, v)), ease = p => p * p * (3 - 2 * p), near = v => Math.floor(v + .5), rnd = n => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
  const WHITE = [255, 255, 255], DIM = [150, 150, 150], GREEN = [48, 209, 88], RED = [255, 76, 70], BLUE = [64, 156, 255], ORANGE = [255, 146, 40], YELLOW = [255, 226, 110], STEEL = [150, 154, 166];
  const smoke = (g, x, y, v, n, wide) => { for (let i = 0; i < n; i++) { const a = rnd(i) * 6.3, r = v * wide * (.4 + .6 * rnd(i + 20)); for (const [dx, dy] of [[0, 0], [1, 0], [0, 1]]) g(x + Math.cos(a) * r + dx, y + Math.sin(a) * r * .5 + dy - v, [206, 206, 212], .85 * (1 - v)); } };
  const down = g => (x, y, c, a) => g(x, y + 1, c, a);
  // every one draws in 24 pixels by 6, and leaves past the right edge, so nothing crosses the words. g(x, y, color, a) sets a pixel. u is seconds since it finished, or -1
  // they all leave .3 seconds after the last byte, are out of sight .8 later, and everything is still by 1.5
  const leave = u => (u < .3 ? 0 : Math.pow((u - .3) / .8, 2)), calm = u => clamp((u - 1.1) / .4), flow = u => Math.min(u, 1.1) + (v => (v - v * v / 2) * .4)(calm(u));
  const DRAW = {
    rocket(g, t, p, u) {
      const go = 20 * leave(u), shake = u >= 0 && u < .6 ? Math.floor(t * 30) % 2 : 0, x0 = near(4 + go);
      for (let x = 2; x < 23; x++) g(x, 5, x % 3 ? [84, 86, 96] : [120, 122, 134]); g = down(g);
      if (u >= 0) { const f = clamp(u / .3) * (4 + Math.sin(t * 41) * 1.3 + clamp(go / 12) * 9); for (let i = 0; i < f; i++) { const k = i / f; for (let y = k < .4 ? 1 : 2; y <= (k < .4 ? 3 : 2); y++) g(x0 - 1 - i, y, k < .3 ? WHITE : mix(YELLOW, [255, 90, 30], (k - .3) / .7), 1 - k * .3); } if (u < 1.5) smoke(g, 3, 4, clamp(u / 1.5), 9, 6); }
      for (let x = 0; x < 15; x++) for (let y = 0; y < 5; y++) { const half = x < 11 ? 1 : x < 13 ? 1 : 0, d = Math.abs(y - 2); let c = null; if (x < 3 && d === 2) c = x < 2 || d < 2 ? RED : [214, 50, 50]; else if (x === 0 && d < 2) c = [96, 98, 110]; else if (d <= half) c = x >= 11 ? RED : y === 1 ? [246, 248, 252] : y === 3 ? [170, 176, 192] : [222, 226, 236]; else if (x === 3 && d === 2) c = RED;
        if (x > 1 && x < 8 && d === 0) c = mix([46, 50, 62], ORANGE, clamp(p * 6 - (x - 2))); if (x === 9 && d === 0) c = [90, 190, 255]; if (c) g(x0 + x, y + (shake && x < 0 ? 1 : 0), c); }
    },
    tube(g, t, p, u) {
      const go = 21 * leave(u), air = u < 0 ? t * .5 : (t - u) * .5 + flow(u) * 2.6, still = calm(u), back = u >= 0 && u < .3 ? -Math.sin(u / .3 * Math.PI) * 1.2 : 0, x0 = near(3 + go + back);
      for (let x = 0; x < 24; x++) { for (let y = 2; y < 5; y++) g(x, y, [120, 170, 210], .15); g(x, 1, [176, 202, 224], .8); g(x, 5, [130, 156, 180], .8); } for (const x of [1, 12, 22]) for (const y of [1, 5]) g(x, y, WHITE);
      for (let i = 0; i < 7; i++) { const v = (air + i / 7) % 1, n = u >= 0 ? 4 : 2; for (let j = 0; j < n; j++) g(v * 24 - j, 2 + i % 3, [206, 232, 255], (u >= 0 ? .6 : .26) * (1 - still) * (1 - j / n)); }
      if (x0 < 23) for (let x = 0; x < 11; x++) for (let y = 2; y < 5; y++) { if (x0 + x > 23) continue; const end = x === 0 || x === 10, fill = clamp(p * 9 - (x - 1)); g(x0 + x, y, end ? (y === 2 ? [255, 120, 112] : RED) : mix([44, 48, 60], y !== 3 ? [240, 242, 248] : x % 4 === 0 ? [240, 242, 248] : BLUE, fill)); }
    },
    truck(g, t, p, u) {
      const go = 21 * leave(u), x0 = near(3 + go), K = [[255, 205, 66], [255, 92, 88], [48, 209, 88], [186, 130, 255], [255, 150, 44]], n = p * 5, shut = u >= .1;
      for (let x = 0; x < 24; x++) g(x, 5, (x + 99) % 5 < 3 ? [92, 92, 98] : [66, 66, 72]); g = down(g);
      for (let x = 0; x < 11; x++) for (let y = 0; y < 4; y++) g(x0 + x, y, shut ? (y === 0 ? [250, 250, 252] : x === 0 ? [186, 190, 202] : [222, 226, 236]) : y === 0 || y === 3 || x === 10 ? [222, 226, 236] : [40, 42, 50]);
      if (!shut) for (let i = 0; i < 5; i++) { const f = clamp(n - i), x = f < 1 ? -3 + (12 - i * 2) * ease(f) : 9 - i * 2 - 1; if (f > 0) for (let a = 0; a < 2; a++) for (let y = 1; y < 3; y++) g(f < 1 ? near(x) + a : x0 - 3 + x + a + 1, y, y === 1 ? mix(K[i], WHITE, .35) : K[i]); } else for (let x = 3; x < 8; x++) g(x0 + x, 2, BLUE);
      for (let x = 12; x < 17; x++) for (let y = 1; y < 4; y++) if (!(x === 16 && y === 1)) g(x0 + x, y, x > 13 && y === 1 ? [150, 214, 255] : y === 1 ? [96, 176, 255] : y === 2 ? BLUE : [44, 118, 214]); g(x0 + 11, 3, [90, 92, 102]); g(x0 + 16, 3, YELLOW);
      for (const w of [2, 8, 13]) for (let a = 0; a < 2; a++) g(x0 + w + a, 4, a === Math.floor(t * (go ? 12 : 0)) % 2 ? [150, 152, 164] : [24, 24, 28]); if (go > 0 && u < 2) for (let i = 0; i < 4; i++) { const v = (t * 2.4 + i / 4) % 1; g(x0 - 1 - v * 5, 3 - v * 1.5, [180, 180, 186], .6 * (1 - v)); }
    },
    bottle(g, t, p, u) {
      const go = 20 * leave(u), swell = u < 0 ? 0 : Math.sin(clamp(u / 1.5) * Math.PI) * 1.9, crest = u < .3 ? -3 + Math.max(0, u) / .3 * 7 : 4 + go, T = u < 0 ? t : t - u + flow(u), W = x => 4.4 + Math.sin(x * .5 - T * 2.4) * .45 * (1 - calm(u)) - swell * Math.exp(-Math.pow((x - crest) / 4, 2)), x0 = near(4 + go), y0 = near(W(x0 + 7) - 3.5 + Math.sin(T * 2) * .2);
      const GLASS = [104, 206, 164], DEEP = [48, 134, 104]; for (let x = 0; x < 15; x++) for (let y = 0; y < 4; y++) { let c = null; if (x < 9) c = (x === 0 && (y === 0 || y === 3)) ? null : y === 0 ? [186, 248, 220] : y === 3 ? DEEP : x === 0 ? GLASS : mix([44, 74, 70], y === 1 ? [252, 246, 226] : x % 3 === 0 ? [252, 246, 226] : BLUE, clamp(p * 7 - (x - 1)) * (x < 8 ? 1 : 0)); else if (x === 9 && y < 4 && y > 0) c = GLASS; else if (x > 9 && x < 13 && (y === 1 || y === 2)) c = y === 1 ? [160, 236, 202] : GLASS; else if (x >= 13 && (y === 1 || y === 2)) c = y === 1 ? [222, 166, 108] : [186, 130, 80]; if (c) g(x0 + x, y0 + y, c); }
      for (let x = 0; x < 24; x++) for (let y = 0; y < 6; y++) { const w = W(x + .5), c = clamp(y + 1 - w); if (c > 0) g(x, y, y < w + .5 ? [168, 220, 255] : mix([46, 134, 236], [18, 62, 146], clamp((y - w) / 3)), c * (y < w + .5 ? .8 : .9)); }
    },
    airship(g, t, p, u) {
      const go = 25 * leave(u), bob = Math.sin(t * 2.4) * .2, full = .5 + .5 * ease(clamp(p)), cx = 11 + go, rx = 5 + full * 5.4, ry = 1.95 * full;
      for (let y = 0; y < 5; y++) for (let x = Math.floor(cx - rx) - 3; x < cx + rx + 2; x++) { const dx = (x + .5 - cx) / rx, dy = (y + .5 - 2.8 - bob * (p > .8 ? 1 : 0)) / ry, d = (Math.hypot(dx, dy) - 1) * ry; if (d < .5) g(x, y, mix(mix(Math.abs(dy) < .32 ? [255, 206, 70] : RED, WHITE, clamp(-dy - .15) * .55), [0, 0, 0], clamp(dy) * .25), clamp(.8 - d * 1.6)); }
      const tail = near(cx - rx); for (const [a, b] of [[-2, 1], [-1, 1], [-2, 2], [-1, 4], [-2, 4]]) if (full > .8 || b === 2) g(tail + a + 1, b, [214, 160, 40]); const c = near(cx); for (let i = -2; i < 3; i++) g(c + i, 4, i === 2 ? [150, 214, 255] : [96, 98, 112]); for (let i = -1; i < 2; i++) g(c + i, 5, i === 0 ? WHITE : BLUE, u < 0 && p < .15 ? .35 : 1); if (Math.floor(t * 12) % 2) g(c - 3, 4, WHITE, .8); else { g(c - 3, 3, WHITE, .5); g(c - 3, 5, WHITE, .5); }
    },
    cannon(g, t, p, u) {
      if (u >= 0) u -= .3; // the last of the fuse
      const kick = u < 0 ? 0 : 2.4 * Math.exp(-u * 5) * (u < .05 ? u / .05 : 1), x0 = near(5 - kick), IRON = [92, 98, 116], v = u < 0 ? 0 : u * 24;
      for (let x = 0; x < 24; x++) g(x, 5, [86, 120, 78]); g = down(g); if (u >= 0 && u < 1.6) { const X = 17 + v, Y = 1.4 - Math.sin(clamp(v / 30) * Math.PI) * 1.2; for (let a = 0; a < 4; a++) for (let b = 0; b < 3; b++) g(X + a, near(Y) + b, b === 1 && a < 3 ? BLUE : [244, 244, 248]); for (let i = 1; i < 9; i++) g(X - i, near(Y) + 1, [255, 226, 160], .7 * (1 - i / 9)); }
      for (let x = 0; x < 13; x++) for (let y = 1; y < 4; y++) { if ((x === 0) && y !== 2) continue; g(x0 + x, y, mix(y === 1 ? [150, 158, 178] : y === 2 ? IRON : [60, 64, 78], ORANGE, u >= 0 && x > 8 ? clamp(.6 - u) : 0)); } for (const y of [0, 4]) g(x0 + 12, y, y ? [60, 64, 78] : [150, 158, 178]); g(x0 + 11, 0, [150, 158, 178]);
      for (const [a, b] of [[4, 3], [5, 3], [3, 4], [6, 4], [4, 5], [5, 5], [3, 5], [6, 5]]) g(x0 + a, b, [186, 130, 76]); g(x0 + 4, 4, [120, 80, 46]); g(x0 + 5, 4, [120, 80, 46]);
      const L = 5, left = (1 - p) * L; if (u < 0) { for (let i = 0; i < left; i++) g(x0 + 2 - (i > 1 ? i - 1 : 0), 0, [206, 190, 160]); const a = Math.max(0, Math.ceil(left) - 1), sx = x0 + 2 - (a > 1 ? a - 1 : 0); g(sx, 0, Math.sin(t * 40) > 0 ? WHITE : YELLOW); g(sx - 1, Math.floor(t * 20) % 2, YELLOW, .75); g(sx + (Math.floor(t * 14) % 2 ? 1 : -1), 1 - Math.floor(t * 17) % 2, ORANGE, .6); }
      else { if (u < .22) { const k = u / .22; for (let x = 0; x < 9; x++) for (let y = 0; y < 6; y++) { const d = Math.hypot(x - 1, (y - 2) * 1.3); if (d < 1.6 + k * 1.6) g(18 + x, y, mix(WHITE, ORANGE, clamp(d / 4 + k * .4)), 1 - k * .7); } } if (u < 1.2) smoke(g, 20, 2.6, clamp(u / 1.2), 10, 6); }
    },
  };
  const FILES = { rocket: 'app.js', tube: 'data.csv', truck: 'site.zip', bottle: 'notes.md', airship: 'logo.svg', cannon: 'demo.mov' }, UPLOADS = Object.keys(DRAW);
  function put(s, row, kind, t, p, { name = FILES[kind], end = null } = {}) {
    const u = end !== null && t >= end ? t - end : -1, g = (x, y, c, a = 1) => { x = Math.floor(x); y = Math.floor(y); if (x >= 0 && y >= 0 && x < 24 && y < 6) s.px(x, row * 2 + y, c, a); }; p = u >= 0 ? 1 : clamp(p); DRAW[kind](g, t, p, u);
    if (u >= 0) { s.say(30, row + 1, '✔', GREEN); s.say(32, row + 1, [...name].slice(0, 15).join(''), WHITE); return; } const n = `${Math.floor(p * 100)}%`, w = [...name].slice(0, 16 - n.length); s.say(30, row + 1, w.join('')); s.say(31 + w.length, row + 1, n, DIM);
  }
  function uploadLines(kind, t, p, o = {}) { const s = sheet(47, 3); put(s, 0, kind, t, p, o); return s.lines(o); }
  // all six, one under the other. They fill up together, and leave together
  const FULL = 4.2;
  function uploadAll(t, o = {}) { return sheetStack(UPLOADS, o.tall !== false, (s, row, k) => put(s, row, k, t, t / FULL, { end: FULL })).lines(o); }
  async function main(args = process.argv.slice(2)) { throw Error('Unavailable in Eve'); }
  module.exports = { UPLOADS, uploadLines, uploadAll, main };

})();
