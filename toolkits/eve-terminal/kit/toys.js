// Copyright (c) 2026 Ben Gordon (Benji, @benjix). MIT license. https://github.com/benjilx/cli-kit
// Ten loading states that are two lines tall, drawn in braille dots: eight for the holidays and two desk toys.
// Watch them:  node toys.js
// Watch one:   node toys.js reindeer
// Use one:     const { track } = require('./bars.js'); for await (const x of track(items, 'reindeer')) ...
// Only text:   const { toy } = require('./toys.js'); const [top, bottom] = toy('sleigh', done / total)
//
// Every toy is a function (c, p, f, h) that sets dots on c, a strip 44 dots wide and 8 tall (22 characters by 2).
// p = 0 to 1, f = a tick that goes up 30 times a second, h = 0 to 1 after it reaches 100%.
// A dot is bright, dim, red, yellow, green, or blue. A character has one color, as in a real terminal.
(function (root) {
  const W = 22, TAU = Math.PI * 2, PI = Math.PI;
  const [BRIGHT, DIM, RED, YELLOW, GREEN, BLUE] = [0, 1, 2, 3, 4, 5];
  const rnd = x => Math.floor(x + .5), clamp = x => Math.max(0, Math.min(1, x)), ease = x => { x = clamp(x); return x * x * (3 - 2 * x); };
  const BIT = [[1, 2, 4, 64], [8, 16, 32, 128]];

  class Strip {
    constructor() { this.b = Array.from({ length: 6 }, () => new Uint8Array(W * 2)); }
    set(l, x, y) { x = rnd(x); y = rnd(y); if (x < 0 || y < 0 || x >= W * 2 || y >= 8) return; this.b[l][(y >> 2) * W + (x >> 1)] |= BIT[x & 1][y & 3]; }
    line(l, x0, y0, x1, y1) { const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)))); for (let i = 0; i <= n; i++) this.set(l, x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n); }
    fill(l, cx, cy, r) { for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) if ((x - cx) * (x - cx) + (y - cy) * (y - cy) <= r * r + .3) this.set(l, x, y); }
    art(l, x, rows) { rows.forEach((s, y) => { for (let i = 0; i < s.length; i++) if (s[i] === '#') this.set(l, x + i, y); }); }
  }

  const FIVE = [6, 14, 22, 30, 38];
  const DEER = ['.....#.#.', '......#..', '......##.', '#.....#..', '.######..', '.######..'];
  const LEGS = [['.#....#..', '.#....#..'], ['.#....#..', '#......#.'], ['.#....#..', '..#..#...']];
  const SLEIGH = ['##...........', '.##..........', '.##.......##.', '.###.....##..', '.##########..', '..########...', '...#....#...#', '.###########.'];
  // a toy train, 37 dots long: three cars and the engine
  const TRAIN = ['...........................####....#.', '...........................####....#.', '...........................####....#.', '#######..#######..#######..####.#####', '#######..#######..#######..##########', '#####################################', '##...##..##...##..##...##...##.##.##.'];
  // the candy cane, one character at a time from the straight end to the tip of the hook: [where, which dots]
  const CANE = [[23, 246], [24, 246], [25, 246], [26, 246], [27, 246], [28, 246], [29, 246], [30, 246], [31, 246], [32, 246], [33, 246], [34, 246], [35, 246], [36, 246], [37, 246], [38, 246], [39, 246], [40, 246], [41, 246], [42, 126], [43, 15], [21, 198], [20, 183], [19, 126], [18, 240]];

  const TOYS = {
    // five bells on strings, and the end ones swing
    jinglebells(c, p, f, h) { const th = .7 * (1 - ease(h)) * Math.sin(f / 30 * TAU / 1.2); c.line(DIM, 10, 0, 34, 0); [14, 18, 22, 26, 30].forEach((x, i) => { const a = (i === 0 && th < 0) || (i === 4 && th > 0) ? th : 0, bx = x + 5.5 * Math.sin(a), by = 5.5 * Math.cos(a); c.line(DIM, x, 1, bx, by - 2); c.fill(BRIGHT, bx, by, 1.5); }); },
    // glides across and leaves a track
    sleigh(c, p) { const x = rnd(31 * ease(p)); for (let i = 0; i < x; i += 2) c.set(DIM, i, 7); c.art(BRIGHT, x, SLEIGH); },
    // three cars and an engine pull in, with smoke over the cars
    toytrain(c, p, f, h) { const x = rnd(-27 + 34 * p); for (let i = 0; i < 44; i += 2) if (i < x - 1 || i > x + 37) c.set(DIM, i, 7); c.art(BRIGHT, x, TRAIN); for (let k = 0; k < 3; k++) { const px = x + 24 - 7 * k - Math.floor(f / 5) % 7; if (k >= 3 * h && px >= 0) { c.set(BRIGHT, px, 0); if (k < 2) c.set(BRIGHT, px + 1, 0); } } },
    // five trees grow one at a time, and each gets its star when it is done
    trees(c, p) { FIVE.forEach((cx, k) => { const q = clamp(p * 5 - k); if (!q) { [-3, -1, 1, 3].forEach(dx => c.set(DIM, cx + dx, 7)); return; } const n = Math.max(1, rnd(q * 7)); [1, 3, 5, 3, 5, 7, 1].forEach((w, j) => { if (j >= 7 - n) for (let x = 0; x < w; x++) c.set(BRIGHT, cx - (w >> 1) + x, j + 1); }); if (q >= 1) c.set(BRIGHT, cx, 0); }); },
    // stripes fill in from the straight end, and the hook comes last
    candycane(c, p, f) { const n = rnd(p * CANE.length), turn = p < 1 ? Math.floor(f / 10) : 0; CANE.forEach(([at, dots], i) => { c.b[i >= n ? DIM : (i + turn) % 2 ? RED : BRIGHT][at] |= dots; }); },
    // flakes fall, and the snow on the ground builds up from the left
    snowfall(c, p, f, h) { const t = f / 30, w = rnd(p * 44), top = x => 8 - Math.min(rnd(3.6 + 1.3 * Math.sin(x * .45) + .5 * Math.sin(x * 1.3 + 1)), w - x); for (let x = 0; x < w; x++) for (let y = top(x); y < 8; y++) c.set(BRIGHT, x, y); for (let i = 0; i < 16; i++) { const x = (i * 7 + 3) % 44 + rnd(Math.sin(t * 1.3 + i)), y = Math.floor((t * (3 + i % 3) + i * 2.7) % 10) - 1; if (y < 9 * h - 1 || x < 0 || x > 43 || (x < w && y >= top(x) - 1)) continue; c.set(BRIGHT, x, y); } },
    // a wave runs down the coil until it settles
    slinky(c, p, f, h) { const r = 1 - ease(h); for (let i = 0; i <= 600; i++) { const s = i / 600; c.set(BRIGHT, 1.5 + s * 41 + 2.4 * r * Math.sin(TAU * (s * 2.5 - f / 30 / 1.2)) * Math.sin(PI * s), 3.5 + 3.4 * Math.sin(TAU * 10 * s)); } },
    // four trot in, a quarter each, and the one in front has a red nose
    reindeer(c, p) { for (let k = 0; k < 4; k++) { const back = Math.max(0, (k + 1) / 4 - p) * 136, x = rnd(34 - 11 * k - back); if (x < -8) continue; c.art(BRIGHT, x, DEER.concat(LEGS[back > 0 ? 1 + (Math.floor(back / 3) & 1) : 0])); c.set(k === 0 && back <= 0 ? RED : BRIGHT, x + 8, 2); } },
    // five fidget spinners that slow to a stop
    fidget(c, p) { const a0 = -PI / 2 - 40.5 + (p < 1 ? 81 * (p - p * p / 2) : 40.5); FIVE.forEach((cx, i) => { for (let k = 0; k < 3; k++) { const a = (i % 2 ? -1 : 1) * a0 + k * TAU / 3; c.fill(BRIGHT, cx + 2.9 * Math.cos(a), 3.5 + 2.9 * Math.sin(a), .8); } c.set(BRIGHT, cx, 3); c.set(BRIGHT, cx, 4); }); },
    // five boxes drop in one at a time, and each gets a bow
    presents(c, p) { FIVE.forEach((cx, k) => { const q = clamp(p * 5 - k); if (!q) { [-3, -1, 1, 3].forEach(dx => c.set(DIM, cx + dx, 7)); return; } const off = -rnd(Math.max(0, 1 - q / .7) * 5); for (let x = -3; x <= 3; x++) { c.set(BRIGHT, cx + x, 3 + off); if (x) for (let y = 4; y < 8; y++) c.set(BRIGHT, cx + x, y + off); } if (q >= 1) { c.set(BRIGHT, cx - 1, 1); c.set(BRIGHT, cx + 1, 1); c.set(BRIGHT, cx, 2); } }); },
  };

  // the two lines of a toy as pieces of text: [text, 1] is bright, [text, 0] is dim, [text, 'red'] is red, and so on
  const TONE = [1, 0, 'red', 'yellow', 'green', 'blue'], CODE = { red: 31, yellow: 33, green: 32, blue: 34 };
  const pieces = (name, p, f = 0, h = 0) => {
    const c = new Strip(); TOYS[name](c, clamp(p), f, h);
    return [0, 1].map(row => { const out = []; for (let i = 0; i < W; i++) { const at = row * W + i; let dots = 0, tone = 1; for (let l = RED; l <= BLUE; l++) if (!dots && c.b[l][at]) { dots = c.b[l][at]; tone = TONE[l]; } if (!dots) { dots = c.b[BRIGHT][at] | c.b[DIM][at]; tone = c.b[BRIGHT][at] || !dots ? 1 : 0; } const ch = dots ? String.fromCharCode(0x2800 + dots) : ' '; if (out.length && out[out.length - 1][1] === tone) out[out.length - 1][0] += ch; else out.push([ch, tone]); } return out; });
  };
  // one toy as two lines of text, ready to print
  const toy = (name, p, f = Math.floor(Date.now() / 1000 * 30), h = 0, color = true) => {
    if (!TOYS[name]) throw new Error(`No toy called "${name}". Try one of these: ${Object.keys(TOYS).join(', ')}`);
    return pieces(name, p, f, h).map(row => row.map(([s, on]) => (!color || on === 1 ? s : on === 0 ? `\x1b[2m${s}\x1b[22m` : `\x1b[${CODE[on]}m${s}\x1b[39m`)).join(''));
  };

  // the timing used in the video: nine seconds to load, then a second and a half at rest
  const at = t => { const u = t % 10.5; return { p: Math.min(1, u / 9), h: clamp(u - 9) }; };

  root.TOYS = TOYS; root.toyAt = at;
  if (typeof module !== 'undefined') {
    module.exports = { TOYS, toy, toyPieces: pieces };

  }
})(typeof window !== 'undefined' ? window : {});
