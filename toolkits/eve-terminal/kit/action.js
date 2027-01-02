// Copyright (c) 2026 Ben Gordon (Benji, @benjix). MIT license. https://github.com/benjilx/cli-kit
// Six action spinners, three rows each:
//   plane       a paper plane that keeps bouncing off the cloud, for retries
//   coin        a coin that lands on whatever it likes, for flaky tests
//   hypnosis    a spiral that pulls you in, for thinking
//   slots       three reels that just miss until the job is done, for coding
//   siren       red and blue light that sweeps over the words beside it, for when it is down
//   chair       an office chair running in a wheel, for work that goes nowhere
// Watch them:  node action.js          around a command:  node action.js slots npm test
// Use one:     const { actionSpin } = require('./action.js'); const stop = actionSpin('siren', 'Production is down'); stop('Back up');
//   actionLines(kind, t, { text, said, end, bg, color })     three lines, 47 wide, t seconds in. end is when the job was done, and said is what it says then
(function () {
  'use strict';
  const { pixelMix: mix } = require('./pixels.js'), { sheet, sheetRun } = require('./sheet.js');
  const WIDE = 17, DONE = .6, TAU = Math.PI * 2, clamp = v => Math.max(0, Math.min(1, v)), ease = p => p * p * (3 - 2 * p), near = v => Math.floor(v + .5), mod = (a, b) => ((a % b) + b) % b;
  const WHITE = [255, 255, 255], RED = [255, 46, 52], BLUE = [40, 120, 255], GRAY = [118, 118, 126], ORANGE = [255, 150, 44], GREEN = [48, 209, 88], GOLD = [255, 205, 66];
  // a picture made of dots, from what each dot should be: a color, or null. A fourth number says which dots win when a character has more than one color
  const plot = (s, oy, fn) => { for (let y = 0; y < 12; y++) for (let x = 0; x < WIDE * 2; x++) { const k = fn(x - 16.5, y - 5.5); if (k) s.dot(x, oy * 2 + y, k, k[3] || 0); } };
  const DRAW = {
    plane(s, oy, t, u) {
      // it flies at the cloud, bounces off, and tumbles. When the upload is done, it goes in
      const lap = 2, hit = 1.05, where = s => { const q = mod(s, lap); if (q < hit) { const p = q / hit; return [-21 + 19 * p * (.6 + .4 * p), near(2 - Math.sin(p * 2.2) * 2.6) + .5, 0]; } const v = (q - hit) / (lap - hit); return [-2 - 11 * v, .5 - 5 * v + 15 * v * v, -7 * v]; };
      const q = mod(t, lap), bump = u < 0 && q >= hit ? clamp(1 - (q - hit) / .35) : 0; let m = where(t); const home = u < 0 ? 0 : ease(clamp(u / .5)); if (u >= 0) { const f = where(t - u); m = [f[0] + (9 - f[0]) * home, near(f[1] - .5 + (.5 - f[1]) * home) + .5, f[2] * (1 - home)]; }
      const ca = Math.cos(m[2]), sa = Math.sin(m[2]), sky = u < 0 ? mix([196, 202, 216], RED, bump) : mix([196, 202, 216], GREEN, clamp((u - .35) / .2)), push = bump * 1.1 * Math.cos(bump * 5);
      plot(s, oy, (x, y) => { const cx = x - push; if ((cx > 5 && cx < 14.4 && y > 1 && y < 4.8) || Math.hypot(cx - 5, y - 2.4) < 2.5 || Math.hypot(cx - 9, y + 1) < 3.85 || Math.hypot(cx - 13.6, y - 1.5) < 3.4) return [...sky, 1];
        if (u >= .5) return null; const dx = x - m[0], dy = y - m[1], a = dx * ca + dy * sa, b = dy * ca - dx * sa; if (a > -4 && a < 4.2 && Math.abs(b) < (4.4 - a) * .44) return a < .6 && Math.abs(b) < .55 ? null : [...WHITE, 2];
        return u < 0 && q < hit && a < -5 && a > -13 && Math.abs(b) < .5 && mod(Math.floor(x + t * 30), 4) < 2 ? GRAY : null; });
    },
    coin(s, oy, t, u) {
      // it turns over and over, and lands on whatever it likes: no, no, yes, no. When the test is done, it lands on yes
      const lap = 2, spin = 1.3, land = n => n * 4 + [0, 0, 1, 0][mod(n, 4)], out = v => 1 - (1 - v) * (1 - v), turn = s => { const n = Math.floor(s / lap); return land(n - 1) + (land(n) - land(n - 1)) * out(clamp((s - n * lap) / spin)); };
      const q = mod(t, lap); let h = turn(t), set = q < .15 && t > lap ? 1 - q / .15 : clamp((q - 1.05) / .2); if (u >= 0) { const from = turn(t - u), to = Math.ceil((from + 1) / 2) * 2 + 1; h = from + (to - from) * out(clamp(u / .6)); set = clamp((u - .35) / .2); }
      const yes = mod(near(h), 2) === 1, c = Math.cos(h * Math.PI), wide = Math.max(.2, Math.abs(c)), k = mix(GOLD, yes ? GREEN : RED, set);
      plot(s, oy, (x, y) => { const a = x / wide, r = Math.hypot(a, y); if (r > 5.95) return null; if (set > .5) { const dash = (x0, y0, x1, y1) => { const p = clamp(((a - x0) * (x1 - x0) + (y - y0) * (y1 - y0)) / ((x1 - x0) ** 2 + (y1 - y0) ** 2)); return Math.hypot(a - x0 - (x1 - x0) * p, y - y0 - (y1 - y0) * p); }; if (yes ? Math.min(dash(-2.6, .4, -.8, 2.2), dash(-.8, 2.2, 2.8, -2)) < .75 : Math.min(dash(-2.5, -2.5, 2.5, 2.5), dash(2.5, -2.5, -2.5, 2.5)) < .5) return null; }
        return mix(k, WHITE, clamp(1 - Math.abs(a + y * .7 - c * 9) / 2.4) * .8 * (1 - set)); });
    },
    hypnosis(s, oy, t, u) {
      const q = mod(t, 2.6), split = u < 0 && t > 2 && q < .22 ? Math.sin(q / .22 * Math.PI) : 0, shut = u < 0 ? 1 : 1 - ease(clamp(u / .6));
      const on = (x, y) => { const r = Math.hypot(x, y * 1.25), a = Math.atan2(y * 1.25, x); return Math.sin(a + r * 1.02 - t * 6.5) > .1; };
      plot(s, oy, (x, y) => { if (Math.hypot(x / 17, y / 6.1) > Math.max(.09, shut)) return null; if (shut <= .09) return WHITE; if (split > .15) { const a = on(x - 2 * split, y), b = on(x + 2 * split, y); return a && b ? WHITE : a ? RED : b ? BLUE : null; } return on(x, y) ? WHITE : null; });
    },
    slots(s, oy, t, u) {
      const lap = 2.4, n = Math.floor(t / lap), q = t - n * lap, land = [.8, 1.15, 1.6], g = Array(WIDE * 6).fill(null), flash = u >= DONE ? clamp(1 - (u - DONE) / .5) : 0;
      for (let i = 0; i < 3; i++) { let pos, stop = land[i];
        const spin = (q, end, to) => { const v = 13; if (q >= end) { const w = q - end; return to + (w < .22 ? Math.sin(w / .22 * Math.PI) * -.16 : 0); } return to - (end - q) * v; };
        if (u < 0) { const hit = (n * 3 + 1) % 4; pos = spin(q, stop, 40 + (i < 2 ? hit : hit + 1)); if (q > 2.1) pos += Math.pow((q - 2.1) / .3, 2) * .3; } else pos = spin(u, .2 + i * .18, 40);
        for (let y = 0; y < 6; y++) for (let x = 0; x < 5; x++) { const v = pos * 6 + y, a = Math.floor(v), f = v - a, px = w => { const r = mod(w, 6), ch = r < 5 ? SYM[mod(Math.floor(w / 6), 4)][r][x] : '.'; return ch === '.' ? null : INK[ch]; };
          const plate = mix(mix([66, 66, 72], [44, 44, 48], Math.abs(y - 2.5) / 2.5), GOLD, flash * .75), p1 = px(a) || plate, p2 = px(a + 1) || plate; g[y * WIDE + i * 6 + x] = mix(p1, p2, f); } }
      g.forEach((c, i) => c && s.px(i % WIDE, oy + Math.floor(i / WIDE), c));
    },
    siren(s, oy, t, u) {
      const g = Array(WIDE * 6).fill(null), ok = u < 0 ? 0 : ease(clamp(u / .4)), a = t * 3.9, lit = .5 + .5 * Math.sin(a); // which color faces you
      for (let y = 0; y < 6; y++) for (let x = 0; x < s.cols; x++) { const l = light(x, y, t, u); if (l) s.px(x, oy + y, l.c, l.k); }
      for (let y = 0; y < 6; y++) for (let x = 0; x < WIDE; x++) { const dx = x - 8;
        if (y < 4 && Math.abs(dx) <= (y === 0 ? 1 : 2)) { const front = mix(mix(BLUE, RED, lit), GREEN, ok); g[y * WIDE + x] = mix(front, WHITE, clamp(1 - Math.hypot(dx - Math.cos(a) * 1.6 * (1 - ok), y - 2) / 1.7) * .85); } else if (y === 4 && Math.abs(dx) <= 3) g[y * WIDE + x] = [196, 198, 206]; else if (y === 5 && Math.abs(dx) <= 3) g[y * WIDE + x] = [120, 122, 132]; }
      g.forEach((c, i) => c && s.px(i % WIDE, oy + Math.floor(i / WIDE), c));
    },
    chair(s, oy, t, u) {
      const v = 7, full = s => s * v, turn = u < 0 ? full(t) : full(t - u) + v * .4 * (1 - Math.pow(1 - clamp(u / .6), 2)), go = u < 0 ? 1 : 1 - clamp(u / .6), hop = Math.max(0, Math.sin(t * 14)) * 1.1 * go, seat = [...ORANGE, 2];
      plot(s, oy, (x, y) => { const r = Math.hypot(x / 9.6, y / 6);
        if (r <= 1.01 && r > .83) return mod(Math.atan2(y / 6, x / 9.6) + turn, TAU / 10) < .17 ? null : [150, 152, 164];
        if (y > 4.4 && Math.abs(Math.abs(x) - 10.6 - (y - 4.4) * .6) < 1) return [110, 112, 122];
        if (r > .83) return null; const cy = y + hop - .1 + x * .06 * go;
        if (x > -5 && x < -3 && cy > -3.6 && cy < 1.2) return seat; if (x >= -3 && x < 3.4 && cy > -.2 && cy < 1.7) return seat; if (x > 1 && x < 3 && cy > -2.4 && cy < -1.2) return seat;
        if (Math.abs(x + .5) < .8 && cy >= 1.7 && cy < 3) return [...WHITE, 1]; if (Math.abs(x + .5) < 3.1 && cy >= 3 && cy < 4) return [...WHITE, 1]; return null; });
    },
  };
  const INK = { '#': [244, 240, 228], r: RED, g: GREEN, k: [24, 22, 26], b: [70, 150, 255] };
  const SYM = [['.###.', '#k#k#', '#####', '.###.', '.#.#.'], ['..g..', '.ggg.', '.g...', '...g.', '.ggg.'], ['rrrrr', '...rr', '..rr.', '.rr..', '.rr..'], ['.....', '.###.', '##b##', '.###.', '.....']];
  // the siren's light at a pixel: a cone on each side that opens as it goes, one red and one blue
  function light(x, y, t, u) { const dx = x - 8, s = Math.cos(t * 3.9), far = Math.abs(dx), face = dx > 0 ? s : -s, tall = clamp(1.3 + far * .16 - Math.abs(y - 2) * .62), on = Math.pow(Math.abs(face), 1.3) * Math.exp(-far / 17) * tall * (far < 2.5 ? 0 : 1); if (u >= 0 && u > .4) return null; const k = on * .72 * (u < 0 ? 1 : 1 - u / .4); return k < .03 ? null : { k, c: face > 0 ? RED : BLUE }; }
  const TEXT = { plane: ['Retrying the upload', 'Uploaded'], coin: ['Running the flaky test', 'It passed'], hypnosis: ['Thinking', 'Got it'], slots: ['Coding', 'It works'], siren: ['Production is down', 'Back up'], chair: ['Refactoring', 'Never mind'] };
  const ACTIONS = Object.keys(DRAW), NAMES = { plane: 'paper plane', coin: 'coin toss', chair: 'office chair' }, AT = 22, FULL = 4.6;
  function put(s, row, oy, kind, t, { text = TEXT[kind][0], said = TEXT[kind][1], end = null } = {}) {
    const u = end !== null && t >= end ? t - end : -1; DRAW[kind](s, row * 2 + oy, t, u);
    if (u >= DONE) { s.say(AT, row + 1, '✔', GREEN); s.say(AT + 2, row + 1, said, WHITE); } else s.say(AT, row + 1, text, WHITE);
  }
  function actionLines(kind, t, o = {}) { const s = sheet(47, 3); put(s, 0, 0, kind, t, o); return s.lines(o); }
  // all six, one under the other, each with its name on top. They run together, and they are done together
  function actionAll(t, o = {}) { const tall = o.tall !== false, s = sheet(47, tall ? 30 : 23); ACTIONS.forEach((k, i) => { if (tall) s.say(0, i * 5, NAMES[k] || k, WHITE); put(s, i * (tall ? 5 : 4) + (tall ? 1 : 0), tall ? 1 : 0, k, t, { end: FULL }); }); return s.lines(o); }
  // starts one and gives back a function that stops it: stop('Back up')
  function actionSpin(kind, text, o = {}) { throw Error('Unavailable in Eve'); }
  async function main(args = process.argv.slice(2)) { throw Error('Unavailable in Eve'); }
  module.exports = { ACTIONS, actionLines, actionAll, actionSpin, main };

})();
