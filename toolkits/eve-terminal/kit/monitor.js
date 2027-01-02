// Copyright (c) 2026 Ben Gordon (Benji, @benjix). MIT license. https://github.com/benjilx/cli-kit
// ping, but it's a heart monitor: every reply is a beat, and a lost one is a flat line.
// Watch it:  node monitor.js            (pings 1.1.1.1 until you press Ctrl-C)
//            node monitor.js github.com
//            node monitor.js 1.1.1.1 10  (ten pings, then it stops)
//            node monitor.js --demo      (no network: the ten replies from the video)
// Only text: const { monitor } = require('./monitor.js'); const lines = monitor([23.9, 24.6, null, 25.1], 3.5)
//
// monitor(beats, t, { host, first, color }) gives 20 lines of text, 41 characters wide.
// beats = one entry per ping, oldest first: the reply time in ms, or null when no reply came.
// t = seconds on the monitor's clock: beat k is drawn during second k, so 3.5 is halfway through the fourth.
// first = the number of the first ping, for the lines at the bottom.
(function () {
  const BIT = [[1, 2, 4, 64], [8, 16, 32, 128]], CELLS = 40, DW = 80, BEAT = 16, ROWS = 9, MID = 23, WIDE = 43, TALL = 20;
  const CODE = { 1: '32', 2: '31', 3: '2', 4: '2;32', 5: '2;31' }, DEMO = [23.9, 24.6, 22.8, 25.1, 23.4, 24.2, null, 31.7, 24.9, 23.6];
  const DIG = { 0: ['111', '101', '101', '101', '111'], 1: ['110', '010', '010', '010', '111'], 2: ['111', '001', '111', '100', '111'], 3: ['111', '001', '111', '001', '111'], 4: ['101', '101', '111', '001', '001'], 5: ['111', '100', '111', '001', '111'], 6: ['111', '100', '111', '101', '111'], 7: ['111', '001', '001', '001', '001'], 8: ['111', '101', '111', '101', '111'], 9: ['111', '101', '111', '001', '111'] };
  const rnd = x => Math.floor(x + .5), one = v => v.toFixed(1);
  // big numbers out of half blocks, three lines tall
  function digits(s) {
    const rows = [0, 1, 2, 3, 4].map(y => [...s].map(ch => DIG[ch][y]).join('0')), out = [];
    for (let y = 0; y < 5; y += 2) { let line = ''; for (let x = 0; x < rows[0].length; x++) { const a = rows[y][x] === '1', b = y + 1 < 5 && rows[y + 1][x] === '1'; line += a && b ? '█' : a ? '▀' : b ? '▄' : ' '; } out.push(line); }
    return out;
  }
  // one beat, u = 0 to 1 across it: a small bump, the spike, a dip, a slow wave
  const g = (u, m, w) => Math.exp(-Math.pow((u - m) / w, 2));
  const wave = u => -3 * g(u, .2, .05) + 3.4 * g(u, .335, .018) - 20 * g(u, .38, .022) + 7 * g(u, .43, .02) - 4.6 * g(u, .64, .07);

  // the picture as rows of [text, tone]: 0 plain, 1 green, 2 red, 3 dim, 4 dim green, 5 dim red
  function pieces(beats, t, host = '1.1.1.1', first = 0) {
    t = Math.max(0, t);
    const grid = Array.from({ length: TALL }, () => Array.from({ length: WIDE }, () => [' ', 0]));
    const put = (r, c, s, tone) => [...s].forEach((ch, i) => { if (ch !== ' ' && c + i < WIDE) grid[r][c + i] = [ch, tone]; });
    const known = k => k >= 0 && k < beats.length, lostAt = k => beats[k] === null;
    const yAt = x => { const k = Math.floor(x / BEAT); return MID + (!known(k) || lostAt(k) ? 0 : wave(x / BEAT - k)); };
    const head = t * BEAT, hx = head % DW, cur = Math.floor(t + 1e-6), beat = t - cur, last = cur - (beat < .38 ? 1 : 0);
    // the trace: everything behind the sweep is this pass, everything ahead of the gap is the pass before
    const ok = new Uint8Array(CELLS * ROWS), bad = new Uint8Array(CELLS * ROWS);
    const set = (b, x, y) => { x = rnd(x); y = rnd(y); if (x < 0 || y < 0 || x >= DW || y >= ROWS * 4) return; b[(y >> 2) * CELLS + (x >> 1)] |= BIT[x & 1][y & 3]; };
    const line = (b, x0, y0, x1, y1) => { const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)))); for (let i = 0; i <= n; i++) set(b, x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n); };
    for (let i = 0; i < DW * 4; i++) {
      const x = i / 4, gap = (x - hx + DW) % DW; if (gap > 0 && gap < 5) continue;
      const gx = x <= hx ? head - hx + x : head - hx - DW + x, k = Math.floor(gx / BEAT); if (!known(k)) continue;
      const pen = lostAt(k) ? bad : ok; set(pen, x, yAt(gx)); if (i > 0) line(pen, x - .25, yAt(gx - .25), x, yAt(gx));
    }
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < CELLS; c++) { const a = ok[r * CELLS + c], b = bad[r * CELLS + c]; if (a | b) grid[6 + r][1 + c] = [String.fromCharCode(0x2800 + (a | b)), b ? 2 : 1]; }
    // the reading
    const v = known(last) ? beats[last] : undefined, lost = v === null, pulse = beat >= .38 && beat < .55 && known(cur) && !lostAt(cur);
    put(0, 1, '♥', lost ? 5 : pulse ? 1 : 4); put(0, 3, host.slice(0, WIDE - 4), 3);
    if (v === undefined) put(4, 1, 'waiting for the first reply', 3);
    else if (lost) { put(3, 1, '▀▀▀ ▀▀▀', 2); put(4, 9, 'no reply', 2); }
    else { const s = one(v), big = digits(s.split('.')[0]); big.forEach((b, i) => put(2 + i, 1, b, 1)); put(4, 2 + big[0].length, '.' + s.split('.')[1] + ' ms', 1); }
    // the last four pings, newest last
    for (let i = 0; i < 4; i++) { const k = last - 3 + i; if (!known(k)) continue; const m = beats[k], q = first + k; put(16 + i, 1, m === null ? 'Request timeout for icmp_seq ' + q : '64 bytes: icmp_seq=' + q + ' time=' + one(m) + ' ms', m === null ? 2 : i === 3 ? 0 : 3); }
    return grid.map(row => { const out = []; row.forEach(([ch, tone]) => { const p = out[out.length - 1]; if (p && p[1] === tone) p[0] += ch; else out.push([ch, tone]); }); return out; });
  }

  // the picture as lines of text, ready to print
  function monitor(beats, t, { host = '1.1.1.1', first = 0, color = true } = {}) {
    return pieces(beats, t, host, first).map(row => row.map(([s, tone]) => (color && tone ? `\x1b[${CODE[tone]}m${s}\x1b[0m` : s)).join('').replace(/\s+$/, ''));
  }

  // what one line from ping means: a reply time in ms, null for a lost one, undefined for anything else
  function read(text) {
    const m = /time[=<]\s*([\d.]+)\s*ms/i.exec(text);
    if (m) return parseFloat(m[1]);
    return /timeout|timed out|no answer|unreachable/i.test(text) ? null : undefined;
  }

  async function main(args = process.argv.slice(2)) { throw Error('Unavailable in Eve'); }

  module.exports = { monitor, monitorPieces: pieces, main };

})();
