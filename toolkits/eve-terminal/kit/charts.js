// Copyright (c) 2026 Ben Gordon (Benji, @benjix). MIT license. https://github.com/benjilx/cli-kit
// Six charts in typed characters: line, columns, candles, heat, bars, and ring.
// Watch them:        node charts.js
// Your own numbers:  seq 1 20 | node charts.js line        (or: node charts.js line 3 9 4 7)
// In your code:      const { chart } = require('./charts.js'); console.log(chart('line', [3, 9, 4, 7]).join('\n'))
//
// chart(kind, data, { width, height, low, high, color }) gives `height` lines of text.
// line, columns   a list of numbers
// candles         a list of [open, high, low, close]
// heat            a list of rows, each a list of numbers
// bars            a list of [name, number], one line each
// ring            one number from 0 to 1
// low and high are the bottom and the top of the chart. Leave them out and they come from your numbers.
(function () {
  const CHARTS = ['line', 'columns', 'candles', 'heat', 'bars', 'ring'];
  const UP = '▁▂▃▄▅▆▇█', LEFT = ' ▏▎▍▌▋▊▉', SHADE = '·░▒█', BIT = [[1, 2, 4, 64], [8, 16, 32, 128]];
  const rnd = x => Math.floor(x + .5), clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));

  function dots(w, h) {      // a drawing surface of braille dots: w x h characters, 2w x 4h dots
    const b = new Uint8Array(w * h), set = (x, y) => { x = rnd(x); y = rnd(y); if (x >= 0 && y >= 0 && x < w * 2 && y < h * 4) b[(y >> 2) * w + (x >> 1)] |= BIT[x & 1][y & 3]; };
    return {
      set, line(x0, y0, x1, y1) { const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)))); for (let i = 0; i <= n; i++) set(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n); },
      rows: () => Array.from({ length: h }, (_, r) => [[Array.from({ length: w }, (_, c) => b[r * w + c] ? String.fromCharCode(0x2800 + b[r * w + c]) : ' ').join(''), 0]]),
    };
  }
  // more numbers than there is room for: neighbors share a place, as their average
  function squeeze(v, n) {
    if (v.length <= n) return v;
    return Array.from({ length: n }, (_, i) => { const a = Math.floor(i * v.length / n), b = Math.floor((i + 1) * v.length / n); let sum = 0; for (let k = a; k < b; k++) sum += v[k]; return sum / (b - a); });
  }
  const range = (v, low, high) => { low = low ?? Math.min(...v); high = high ?? Math.max(...v); return [low, high > low ? high : low + 1]; };

  // each one gives rows of [text, tone]: tone 0 is plain, 1 is dim
  const DRAW = {
    line(v, w, h, low, high) {
      v = squeeze(v, w * 2); [low, high] = range(v, low, high); const d = dots(w, h), y = q => (h * 4 - 1) * (1 - (q - low) / (high - low)), x = i => v.length > 1 ? i * (w * 2 - 1) / (v.length - 1) : 0;
      for (let i = 0; i < v.length; i++) d.line(x(Math.max(0, i - 1)), y(v[Math.max(0, i - 1)]), x(i), y(v[i])); return d.rows();
    },
    columns(v, w, h, low, high) {
      v = squeeze(v, w); [low, high] = range(v, low ?? Math.min(0, ...v), high); const gap = v.length * 2 <= w ? 2 : 1, e = v.map(q => clamp(rnd((q - low) / (high - low) * h * 8), 1, h * 8));
      return Array.from({ length: h }, (_, r) => [[e.map(q => { const k = clamp(q - (h - 1 - r) * 8, 0, 8); return (gap > 1 ? ' ' : '') + (k ? UP[k - 1] : ' '); }).join(''), 0]]);
    },
    candles(v, w, h, low, high) {
      const gap = v.length * 2 <= w ? 2 : 1; v = v.slice(-w); [low, high] = range(v.flat(), low, high); const row = q => clamp(Math.floor((high - q) / (high - low) * h), 0, h - 1);
      return Array.from({ length: h }, (_, r) => v.flatMap(([o, hi, lo, c]) => [[gap > 1 ? ' ' : '', 0], r >= row(Math.max(o, c)) && r <= row(Math.min(o, c)) ? [c >= o ? '█' : '░', 0] : r >= row(hi) && r <= row(lo) ? ['│', 1] : [' ', 0]]));
    },
    heat(v, w, h, low, high) {
      [low, high] = range(v.flat(), low, high); return v.map(row => squeeze(row, w).map(q => { const k = clamp(Math.floor((q - low) / (high - low) * 4), 0, 3); return [SHADE[k], k ? 0 : 1]; }));
    },
    bars(v, w, h, low, high) {
      const names = v.map(([n]) => String(n)), wide = Math.min(Math.max(...names.map(n => [...n].length)), Math.max(1, w >> 1)), room = Math.max(1, w - wide - 1); low = low ?? 0; high = range(v.map(q => q[1]), low, high)[1];
      return v.map(([, q], i) => { const n = [...names[i]].slice(0, wide).join(''), e = clamp(rnd((q - low) / (high - low) * room * 8), 0, room * 8); return [[n + ' '.repeat(wide - [...n].length + 1), 1], ['█'.repeat(e >> 3) + (e & 7 ? LEFT[e & 7] : ''), 0]]; });
    },
    ring(p, w, h) {
      p = clamp(p); const d = dots(h * 2 + 1, h), cx = h * 2 + .5, cy = h * 2 - .5, R = h * 2 - .6, r0 = R * 32 / 47, n = Math.max(240, h * 48);
      for (let a = 0; a < n; a++) { const q = a / n, an = q * 2 * Math.PI - Math.PI / 2, cos = Math.cos(an), sin = Math.sin(an); if (q <= p && p > 0) for (let k = 0; r0 + k * .5 <= R + .01; k++) d.set(cx + (r0 + k * .5) * cos, cy + (r0 + k * .5) * sin); else d.set(cx + (R - .2) * cos, cy + (R - .2) * sin); }
      return d.rows();
    },
  };
  const paint = (rows, color) => rows.map(row => row.map(([s, tone]) => (color && tone && s.trim() ? `\x1b[2m${s}\x1b[22m` : s)).join('').replace(/\s+$/, ''));

  function chart(kind, data, { width = 40, height = 5, low, high, color = true } = {}) {
    if (!DRAW[kind]) throw new Error(`Nothing called "${kind}". There is ${CHARTS.join(', ')}.`);
    if (kind !== 'ring' && !data.length) return [];
    return paint(DRAW[kind](data, Math.max(1, width), Math.max(1, height), low, high), color);
  }

  // the six in the video, T seconds in. Every wave repeats inside 8 seconds, so it loops.
  function demo(T, color = true) {
    const TAU = 2 * Math.PI, w = (k, ph = 0) => Math.sin(TAU * (k * T / 8) + ph), hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); }, seq = n => Array.from({ length: n }, (_, i) => i);
    const line = seq(38).map(x => 10 - 5.2 * Math.sin(TAU * (x / 38 + T / 8)) - 3 * Math.sin(TAU * (x * 2 / 38 + T / 4) + 1));
    const cols = seq(9).map(i => 20 + 13 * w(1, i * .7) + 6 * w(2, i * 1.9)), P = i => 10 + 5.6 * Math.sin(TAU * i / 16) + 2.6 * Math.sin(TAU * 3 * i / 16 + .8), s = Math.floor(T * 2), u = T * 2 - s, ease = u * u * (3 - 2 * u);
    const candles = seq(9).map(k => { const i = s + k, o = P(i), c = k === 8 ? o + (P(i + 1) - o) * ease : P(i + 1); return [o, Math.max(o, c) + 1.4 + 1.8 * hash(i % 16, 3), Math.min(o, c) - 1.4 - 1.8 * hash(i % 16, 5), c]; });
    const heat = seq(5).map(y => seq(19).map(x => (2 + w(1, x * .45 + y * .9) + w(1, -x * .22 + y * 1.7 + 2)) / 4)), sum = heat.flat().reduce((a, v) => a + Math.min(3, Math.floor(v * 4)), 0);
    const days = ['mon', 'tue', 'wed', 'thu', 'fri'].map((n, i) => [n, 6.5 + 3.4 * w(1, i * 1.3) + 1.6 * w(2, i * 2.1)]), ring = .58 + .2 * w(1, .4), last = 90 + candles[8][3];
    const put = (kind, value, data, o, pad = 0) => { const n = kind.length, rows = [[[kind, 1], [' '.repeat(19 - n - value.length) + value, 0]], ...DRAW[kind](data, 19, 5, ...o).map(r => [[' '.repeat(pad), 0], ...r])]; return rows; };
    const all = [
      [put('line', '$' + rnd(184 + (10 - line[37]) * 2.1), line.map(y => 19 - y), [0, 19]), put('columns', String(rnd(Math.max(...cols))), cols, [0, 40])],
      [put('candles', (Math.floor(last * 10 + .5) / 10).toFixed(1), candles, [-.1, 19.9]), put('heat', String(sum), heat, [0, 1])],
      [put('bars', rnd(Math.max(...days.map(d => d[1])) * 4) + 'h', days, [0, 15]), put('ring', Math.floor(ring * 100 + 1e-9) + '%', ring, [], 4)],
    ];
    const long = row => row.reduce((n, [t]) => n + [...t].length, 0);
    return paint(all.flatMap(([a, b], i) => [...(i ? [[]] : []), ...a.map((row, r) => [...row, [' '.repeat(22 - long(row)), 0], ...b[r]])]), color);
  }

  // text to numbers. One line is one candle, one row of the heat map, or one bar: "name 12"
  function read(kind, text) {
    const nums = l => (l.match(/-?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?/gi) || []).map(Number), lines = text.split(/\r?\n/).filter(l => l.trim());
    if (kind === 'ring') { const [v] = nums(text); return v === undefined ? null : text.includes('%') || v > 1 ? v / 100 : v; }
    if (kind === 'bars') return lines.map(l => /^(.*?)[\s,:=]+(-?[\d.]+)\S*\s*$/.exec(l)).filter(Boolean).map(m => [m[1].trim(), Number(m[2])]);
    if (kind === 'candles') return lines.map(nums).filter(r => r.length > 3).map(r => r.slice(-4));
    if (kind === 'heat') return lines.map(nums).filter(r => r.length);
    return nums(text);
  }

  async function main(args = process.argv.slice(2)) { throw Error('Unavailable in Eve'); }

  module.exports = { CHARTS, chart, chartsDemo: demo, chartsRead: read, main };

})();
