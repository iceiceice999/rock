// Copyright (c) 2026 Ben Gordon (Benji, @benjix). MIT license. https://github.com/benjilx/cli-kit
// Eighteen loaders built from blocks, dots, lines, and color instead of letters.
// Fifteen are one line: shine, comet, shimmer, liquid, sand, scanner, wave, dots, ring, aurora, helix, equalizer, dominoes, cells, roller.
// Three are a few lines tall: typewriter, tide, thread.
// Watch them:  node loaders.js          one of them:  node loaders.js liquid
// Use one:     const { loader } = require('./loaders.js'); process.stdout.write('\r' + loader('shine', done / total));
//
// loader(name, progress, { width, t, h, text, color }) gives one line of text, `width` characters wide.
//   t      seconds, for the parts that move by themselves (the light, the comet, the slosh). Leave it out and it is the clock.
//   h      0 to 1, how long it has been finished, for the ones that settle at the end
//   text   the words for comet, shimmer, dots, and ring
//   color  true for full color, 256 for older terminals, false for none
//   tasks  how many dominoes stand in the row (12), and failed, the number of the task that failed, counting from 0
//   cells  how many battery cells (5)
// loaderLines(name, progress, { width, rows, steps, t, color }) gives the tall ones as a list of lines. The list is always the same length.
//   steps  the names of the steps, for typewriter and thread
//   rows   how many lines of water, for tide
// Blocks move in eighths of a character, and dots sit where braille dots sit, so everything here is plain text.
(function () {
  'use strict';
  const rnd = x => Math.floor(x + .5), clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), io = x => { x = clamp(x); return x * x * (3 - 2 * x); };
  const mix = (a, b, k) => a + (b - a) * k, mixc = (a, b, k) => a.map((v, i) => rnd(mix(v, b[i], k)));
  const EIGHT = ' ▏▎▍▌▋▊▉█', TRACK = [58, 58, 60], WHITE = [255, 255, 255], GREY = [110, 110, 112], RED = [255, 69, 58], GREEN = [48, 209, 88];
  const BIT = [[1, 2, 4, 64], [8, 16, 32, 128]], braille = bits => String.fromCharCode(0x2800 + bits);
  // a cell is [character, its color, the color behind it]; a color is [r, g, b], or null for the terminal's own
  const pad = (cells, w) => { while (cells.length < w) cells.push([' ', null, null]); return cells.slice(0, w); };
  const words = (s, color) => [...s].map(ch => [ch, color, null]);
  // a bar filled to v characters, in eighths: colorAt(i) is the color of character i, tip the color of the part-filled one
  const fill = (w, v, colorAt, tip) => { const full = Math.floor(v + 1e-9), rest = Math.floor((v - full) * 8 + 1e-9), cells = [];
    for (let i = 0; i < w; i++) cells.push(i < full ? ['█', colorAt(i), TRACK] : i === full && rest ? [EIGHT[rest], tip || colorAt(i), TRACK] : [' ', null, TRACK]);
    return cells; };

  const SHINE = [[10, 132, 255], [191, 90, 242], [255, 55, 95]];
  // a domino standing, two shapes on the way over, nearly down, and lying flat: each is two characters
  const TILT = ['▌ ', '▞ ', '▄▀', '▂▄', '▂▂'], STAND = [170, 170, 172], CHARGE = [126, 226, 156], PAINT = [94, 92, 230];
  const INK = [174, 174, 178], BACK = 1 / 12, SEA = [10, 132, 255], DEEP = [0, 84, 204], SURF = [140, 200, 255], THREAD = [255, 159, 10], STEPS = ['Fetch packages', 'Compile', 'Bundle', 'Upload'];
  // the comet's path: the twelve dots round the edge of two braille characters, clockwise from the top left
  const RING = [[0, 0], [1, 0], [2, 0], [3, 0], [3, 1], [3, 2], [3, 3], [2, 3], [1, 3], [0, 3], [0, 2], [0, 1]];
  const LOADERS = {
    // a color bar, and a band of light that sweeps across what is filled
    shine(p, w, t) { const c = -4 + ((t * .62) % 1) * (w + 8);
      return fill(w, p * w, i => { const u = (i + .5) / w, base = u < .55 ? mixc(SHINE[0], SHINE[1], u / .55) : mixc(SHINE[1], SHINE[2], (u - .55) / .45); return mixc(base, WHITE, .6 * Math.exp(-((i + .5 - c) ** 2) / 4.5)); }); },
    // a ring of dots: a head and a short tail go round, and the ring closes when it is done
    comet(p, w, t, h, text) { const head = Math.floor(t / .9 * 12) % 12, bits = [0, 0];
      RING.forEach(([x, y], i) => { if (p >= 1 || (head - i + 12) % 12 < 4) bits[x >> 1] |= BIT[x & 1][y]; });
      return pad([[braille(bits[0]), null, null], [braille(bits[1]), null, null], [' ', null, null], ...words(text || (p >= 1 ? 'installed' : 'installing'), p >= 1 ? null : [190, 190, 192])], w); },
    // the words are the loader: a light passes through the letters
    shimmer(p, w, t, h, text) { const s = [...(text || 'Downloading update')], c = -5 + ((t / 1.6) % 1) * (s.length + 10);
      return pad(s.map((ch, i) => { let v = .36 + .64 * Math.exp(-((i - c) ** 2) / 9); if (p >= 1) v = mix(v, 1, io(h * 4)); const g = rnd(255 * v); return [ch, [g, g, g], null]; }), w); },
    // a tube that fills: the front sloshes, and settles as it gets there
    liquid(p, w, t) { const slosh = .7 * Math.sin(t * 7) * Math.min(1, p * 8) * (1 - p) ** .6, v = clamp(p * w + slosh, 0, w), full = Math.floor(v + 1e-9);
      return fill(w, v, i => (i === full - 1 && p < 1 ? [143, 219, 247] : [42, 168, 224]), [201, 238, 251]); },
    // grains fall in from the right and pile up into the bar
    sand(p, w, t) { const cols = w * 2, N = cols * 4, n = Math.floor(p * N + 1e-9), piled = new Array(w).fill(0), flying = new Array(w).fill(0);
      for (let j = 0; j < n; j++) { const c = j >> 2; piled[c >> 1] |= BIT[c & 1][3 - (j & 3)]; }
      for (let m = 0; m < 3; m++) { const j = n + m; if (j >= N) break; const u = (t * 1.8 + m / 3) % 1, c = j >> 2, x = rnd(mix(Math.min(cols - 1, c + 16), c, u)), y = rnd(mix(0, 3 - (j & 3), u * u)); flying[x >> 1] |= BIT[x & 1][y]; }
      return piled.map((b, i) => (b ? [braille(b | flying[i]), null, null] : flying[i] ? [braille(flying[i] | 192), [170, 170, 172], null] : [braille(192), GREY, null])); },
    // a light runs back and forth, its trail shrinks away behind it, and the line under it fills
    scanner(p, w, t, h) { const done = rnd(p * w), ph = (t / 1.5) % 1, u = ph < .5 ? ph * 2 : 2 - ph * 2, dir = ph < .5 ? 1 : -1, x = rnd(io(u) * (w - 2)), off = p >= 1 && h > .5;
      return Array.from({ length: w }, (_, i) => { const behind = dir > 0 ? x - i : i - (x + 1), lit = !off && (i === x || i === x + 1), trail = !off && !lit && behind > 0 && behind <= 6;
        return lit ? ['█', RED, null] : trail ? ['▁▂▃▄▅▆▇'[7 - behind], RED.map(v => rnd(v * (1 - behind / 9))), null] : ['▁', i < done ? null : GREY, null]; }); },
    // one thin wave in dots: calm ahead, bright behind, and it lies flat when it is done
    wave(p, w, t, h) { const front = p * w * 2 + (p >= 1 ? 6 : 0), flat = p >= 1 ? 1 - io(h * 2.2) : 1, bits = new Array(w).fill(0);
      for (let i = 0; i < w * 2; i++) { const k = io((front - i) / 5); bits[i >> 1] |= BIT[i & 1][clamp(rnd(1.5 + Math.sin(i * .42 - t * 4.2) * 1.5 * k * flat), 0, 3)]; }
      return bits.map((b, i) => [braille(b), i * 2 + 1 < front ? null : GREY, null]); },
    // five dots that swell and shrink, one after the other
    dots(p, w, t, h, text) { const cells = [];
      for (let i = 0; i < 5; i++) { const s = p >= 1 ? 1 : .5 + .5 * Math.sin(t * 5.2 - i * .9), g = rnd(mix(90, 255, s)); cells.push(['·•●'[Math.min(2, Math.floor(s * 3))], p >= 1 ? null : [g, g, g], null], [' ', null, null]); }
      return pad([...cells, ...words(text || (p >= 1 ? 'synced' : 'syncing'), p >= 1 ? null : [190, 190, 192])], w); },
    // a circle that draws itself clockwise, and turns green when it closes
    ring(p, w, t, h, text) { const n = p >= 1 ? 12 : Math.floor(p * 12 + 1e-9), bits = [0, 0], c = p >= 1 ? GREEN : null;
      RING.forEach(([x, y], i) => { if (i < n) bits[x >> 1] |= BIT[x & 1][y]; });
      return pad([[braille(bits[0]), c, null], [braille(bits[1]), c, null], [' ', null, null], ...words(text || (p >= 1 ? 'uploaded' : 'uploading'), p >= 1 ? null : [190, 190, 192])], w); },
    // slow bands of green and violet drift across the bar as it fills
    aurora(p, w, t) { return fill(w, p * w, i => { const u = (i + .5) / w, a = .5 + .5 * Math.sin(u * 7 - t * .9), b = .5 + .5 * Math.sin(u * 11 + t * .6 + 1.7); return mixc(mixc(GREEN, [64, 200, 224], b), [175, 82, 222], a * a); }); },
    // two strands of dots, and the twist travels along as it loads
    helix(p, w, t) { const front = p * w * 2 + (p >= 1 ? 6 : 0), bits = new Array(w).fill(0);
      for (let i = 0; i < w * 2; i++) { const s = Math.sin(i * .5 - t * 3.4) * 1.5 * io((front - i) / 5); bits[i >> 1] |= BIT[i & 1][clamp(rnd(1.5 + s), 0, 3)] | BIT[i & 1][clamp(rnd(1.5 - s), 0, 3)]; }
      return bits.map((b, i) => [braille(b), i * 2 + 1 >= front ? GREY : Math.cos(i - t * 3.4) > 0 ? null : [100, 210, 255], null]); },
    // thin bars that bounce, and each one settles as its part finishes
    equalizer(p, w, t) { const n = Math.ceil(w / 2), cells = [];
      for (let k = 0; k < n; k++) { const q = clamp(p * n - k), b = Math.abs(Math.sin(t * (3.1 + (k * 7 % 5) * .45) + k * 1.9)) * (.55 + .45 * Math.sin(t * 1.3 + k)), lvl = q >= 1 ? 3 : clamp(rnd(1 + 7 * b), 1, 8);
        cells.push(['▁▂▃▄▅▆▇█'[lvl - 1], q >= 1 ? GREEN : [200, 200, 202], null], [' ', null, null]); }
      return pad(cells, w); },
    // one domino per task: each tips into the next and ends lying down. One takes 1.6 tasks to fall, so the next is hit while it is still on its way.
    // A task that failed stays standing, in red with a cross beside it, and the ones after it are never touched.
    dominoes(p, w, t, h, text, o) { const n = clamp(Math.floor(o.tasks), 1, w >> 1), bad = Number.isInteger(o.failed) && o.failed >= 0 && o.failed < n, m = bad ? o.failed : n;
      const u = m ? Math.min(1, p * n / m) * (m + .6) : 0, lean = k => { const q = (u - k) / 1.6 + 1e-9; return q >= 1 ? 4 : q >= .68 ? 3 : q >= .38 ? 2 : q >= .1 ? 1 : 0; }, cells = [];
      for (let k = 0; k < n; k++) { const s = k < m ? lean(k) : 0, hit = bad && k === m && (!m || lean(m - 1) >= 2), c = hit ? RED : s === 4 ? GREEN : s ? WHITE : STAND;
        cells.push([TILT[s][0], c, null], [hit ? '×' : TILT[s][1], c, null]); }
      return pad(cells, w); },
    // battery cells that charge one at a time: a light crosses the one that has just filled, and the last one glows when all are full
    cells(p, w, t, h, text, o) { const n = clamp(Math.floor(o.cells), 1, w >> 1), cw = Math.max(1, Math.floor((w - n) / n)), v = p * n, out = [];
      for (let k = 0; k < n; k++) { const q = clamp(v - k), flash = clamp(1 - (v - k - 1) / .2), g = -1 + ((t / .25) % 1) * (cw + 2), glow = mixc(GREEN, WHITE, .4 * (.5 + .5 * Math.sin(t * 5)) * (1 - io(h)));
        out.push(...(q < 1 ? fill(cw, q * cw, () => CHARGE, [206, 246, 218]) : fill(cw, cw, k === n - 1 ? () => glow : i => mixc(GREEN, WHITE, flash * (.3 + .5 * Math.exp(-((i + .5 - g) ** 2) / 1.5))))), k < n - 1 ? [' ', null, null] : ['▍', p >= 1 ? GREEN : GREY, null]); }
      return pad(out, w); },
    // a paint roller goes back and forth over what is painted, the paint behind it is still wet, and it parks at the far end
    roller(p, w, t) { const full = Math.floor(p * w + 1e-9), cells = fill(w, p * w, () => PAINT, [170, 168, 255]), ph = (t / 1.4) % 1, dir = ph < .5 ? 1 : -1, park = io((p - .9) / .1);
      const x = rnd(Math.min(w - 2, full) * mix(io(ph < .5 ? ph * 2 : 2 - ph * 2), 1, park));
      for (let d = 1; d <= 3; d++) { const i = dir > 0 ? x - d : x + 1 + d; if (i >= 0 && i < full) cells[i] = ['█', mixc(PAINT, WHITE, .36 * (1 - park) * (4 - d) / 3), TRACK]; }
      for (let j = 0; j < 2; j++) cells[x + j] = ['▐▌'[j], WHITE, x + j < full ? PAINT : TRACK];
      return cells; },
  };

  // the tall ones: each gives a list of rows of cells, and the list is the same length from start to finish
  const LINES = {
    // a typewriter: the carriage types a line for the step, a tick and the step's name take its place, and the carriage goes back to the left one line down.
    // Going back takes the first twelfth of the next step.
    typewriter(p, o) { const w = Math.max(8, Math.floor(o.width)), n = o.steps.length, v = p * n, k = Math.min(n, Math.floor(v + 1e-9)), q = clamp(v - k), back = k > 0 && q < BACK;
      const x = back ? rnd((w - 2) * (1 - io(q / BACK))) : Math.min(w - 2, Math.floor((k ? (q - BACK) / (1 - BACK) : q) * (w - 1) + 1e-9));
      return o.steps.map((s, i) => (i < k ? pad([['✔', GREEN, null], [' ', null, null], ...words(s, null)], w) : i > k ? pad([], w)
        : Array.from({ length: w }, (_, c) => (c === x || c === x + 1 ? ['█', WHITE, TRACK] : !back && c < x ? ['▄', INK, TRACK] : [' ', null, TRACK])))); },
    // water rises in dots with a wave on top, and the percent floats on it like a buoy
    tide(p, o) { const w = Math.max(6, Math.floor(o.width)), R = Math.max(1, Math.floor(o.rows)), H = R * 4, level = p * H, amp = Math.min(1, level, H - level);
      const top = Array.from({ length: w * 2 }, (_, x) => clamp(rnd(level + amp * Math.sin(x * .33 - o.t * 2.6)), 0, H));
      const label = ' ' + (Math.floor(p * 100 + 1e-9) + '%').padStart(4) + ' ', from = (w - 6) >> 1, float = R - 1 - Math.min(R - 1, Math.floor(Math.max(0, level - 1e-9) / 4));
      return Array.from({ length: R }, (_, r) => Array.from({ length: w }, (_, c) => { if (r === float && c >= from && c < from + 6) return [label[c - from], null, null];
        const base = (R - 1 - r) * 4; let bits = 0; for (let s = 0; s < 2; s++) for (let y = 0; y < 4; y++) if (base + 3 - y < top[c * 2 + s]) bits |= BIT[s][y];
        return !bits ? [' ', null, null] : [braille(bits), Math.max(top[c * 2], top[c * 2 + 1]) <= base + 4 ? SURF : mixc(DEEP, SEA, R > 1 ? (R - 1 - r) / (R - 1) : 1), null]; })); },
    // one thread ties the list: it runs through each finished step, turns at the end of the line, and comes back through the next
    thread(p, o) { const names = o.steps.map(s => [...s].slice(0, 36)), n = names.length, w = Math.max(...names.map(s => s.length)) + 7, v = p * n, k = Math.min(n, Math.floor(v + 1e-9)), f = Math.floor(clamp(v - k) * w + 1e-9);
      const tip = mixc(THREAD, WHITE, .5 + .5 * Math.sin(o.t * 6));
      return names.map((s, i) => { const right = i % 2 === 0, last = i === n - 1;
        return Array.from({ length: w }, (_, c) => { const j = right ? c : w - 1 - c, end = c === 0 || c === w - 1, g = !end ? '─' : right ? (c ? (last ? '╴' : '╮') : i ? '╰' : '╶') : c ? '╯' : last ? '╶' : '╭';
          if (c >= 3 && c < 3 + s.length) return [s[c - 3], i < k || (i === k && j <= f) ? null : i === k ? [160, 160, 162] : GREY, null];
          if (c === 2 || c === 3 + s.length || i > k || (i === k && j > f)) return [' ', null, null];
          return i === k && j === f ? [end ? g : right ? '╼' : '╾', tip, null] : [g, THREAD, null]; }); }); },
  };

  const c256 = c => 16 + 36 * Math.floor((c[0] * 5 + 127) / 255) + 6 * Math.floor((c[1] * 5 + 127) / 255) + Math.floor((c[2] * 5 + 127) / 255);
  const code = (c, ground, color) => '\x1b[' + (ground ? 48 : 38) + (color === 256 ? ';5;' + c256(c) : ';2;' + c[0] + ';' + c[1] + ';' + c[2]) + 'm';
  // cells to one line of text
  const paint = (cells, color) => {
    if (!color) return cells.map(([ch, fg, bg]) => (ch === ' ' && bg === TRACK ? '░' : ch)).join('');
    let out = '', f = '', b = '';
    for (const [ch, fg, bg] of cells) { const nf = fg ? code(fg, 0, color) : '', nb = bg ? code(bg, 1, color) : '';
      if (nf !== f) { out += nf || '\x1b[39m'; f = nf; } if (nb !== b) { out += nb || '\x1b[49m'; b = nb; } out += ch; }
    return out + (f ? '\x1b[39m' : '') + (b ? '\x1b[49m' : '');
  };
  const mode = () => (process.env.NO_COLOR ? false : /truecolor|24bit/i.test(process.env.COLORTERM || '') ? true : 256);

  // one loader as a line of text, ready to print
  function loader(name, progress = 0, { width = 26, t, h = 0, text = '', color = true, tasks = 12, failed = null, cells = 5 } = {}) {
    if (!LOADERS[name]) throw new Error(`No loader called "${name}". Try one of these: ${Object.keys(LOADERS).join(', ')}`);
    return paint(LOADERS[name](clamp(progress), Math.max(4, Math.floor(width)), t === undefined ? Date.now() / 1000 % 3600 : t, clamp(h), text, { tasks, failed, cells }), color);
  }

  // one of the tall loaders as a list of lines, ready to print one under the other
  function loaderLines(name, progress = 0, { width = 30, rows = 5, steps, t, color = true } = {}) {
    if (!LINES[name]) throw new Error(`No tall loader called "${name}". Try one of these: ${Object.keys(LINES).join(', ')}`);
    return LINES[name](clamp(progress), { width, rows, steps: steps && steps.length ? steps.map(String) : STEPS, t: t === undefined ? Date.now() / 1000 % 3600 : t }).map(cells => paint(cells, color));
  }

  // the timing used in the video: seconds for one run, and how far along it is at the start
  const RUN = { shine: [6, .10], comet: [12, .45], shimmer: [4, .70], liquid: [6, .55], sand: [12, .20], scanner: [6, .85], wave: [6, .10], dots: [4, .70], ring: [6, .50], aurora: [12, .20], helix: [6, .85], equalizer: [12, .45],
    dominoes: [6, .30], cells: [6, .60], roller: [12, .05], typewriter: [12, .30], tide: [12, .55], thread: [12, .15] };
  const at = (name, t) => { const [secs, off] = RUN[name], u = (t / secs + off) % 1; return { p: Math.min(1, u / .86), h: Math.max(0, (u - .86) / .14), tl: u * secs }; };
  // a loader with its name in front: one line with the percent after it, or a few lines for the tall ones
  const row = (n, t, color) => { const { p, h, tl } = at(n, t);
    return LINES[n] ? loaderLines(n, p, { t: tl, color }).map((l, i) => (i ? ' '.repeat(12) : n.padEnd(12)) + l) : [`${n.padEnd(12)}${loader(n, p, { t: tl, h, color })}  ${(Math.floor(p * 100 + 1e-9) + '%').padStart(4)}`]; };

  async function main(args) { throw Error('Unavailable in Eve'); }

  module.exports = { LOADERS, LINE_LOADERS: LINES, loader, loaderLines, loaderAt: at, main };

})();
