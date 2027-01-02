// Copyright (c) 2026 Ben Gordon (Benji, @benjix). MIT license. https://github.com/benjilx/cli-kit
// It's snowing in the terminal: snow falls around a command's output and settles on top of the letters.
//   cli-kit snow cal            run a command and let it snow on what it prints. Any key stops it, and the output is left behind as usual
//   git log | cli-kit snow      or pipe text in. Ctrl-C stops it
//   cli-kit snow                only snow, settling along the bottom
//   cli-kit snow --seconds 10   stop by itself after ten seconds
// The pieces, as plain functions that only make text:
//   snowStart(lines, width, height, seed)   a screen of text with no snow yet
//   snowStep(state)                         a tenth of a second later: new flakes, each one a little lower, some settled
//   snowText(state, lines)                  swap the text under the snow, for output that is still arriving
//   snowDraw(state, { color })              the screen as lines of text
(function () {
  'use strict';
  const CAP = ['▁', '▂', '▃'], FLAKE = ['·', '•', '*'], TICK = 0.1, M = 2147483647;

  const strip = s => String(s).replace(/\x1b\[[0-9;?]*[A-Za-z]|\x1b\][^\x07\x1b]*(\x07|\x1b\\)|\x1b[()][A-Za-z0-9]|\r/g, '');
  const untab = s => { let o = ''; for (const ch of s) o += ch === '\t' ? ' '.repeat(8 - o.length % 8) : ch; return o; };
  const rnd = st => { st.seed = st.seed * 48271 % M; return st.seed / M; };

  // lays the text out: two free rows on top for the snow, and the end of the text when it is taller than the screen
  function grid(lines, width, height) {
    const top = Math.min(2, Math.max(0, height - 1)), room = Math.max(0, height - top), text = lines.slice(Math.max(0, lines.length - room)), rows = [];
    for (let r = 0; r < height; r++) { const s = r >= top && r - top < text.length ? Array.from(untab(strip(text[r - top]))).slice(0, width) : []; while (s.length < width) s.push(' '); rows.push(s); }
    return rows;
  }
  function snowStart(lines = [], width = 80, height = 24, seed = 1) {
    return { w: width, h: height, rows: grid(lines, width, height), flakes: [], caps: {}, seed: seed % M || 1, tick: 0 };
  }
  function snowText(st, lines) {
    st.rows = grid(lines, st.w, st.h);
    for (const k of Object.keys(st.caps)) { const r = Math.floor(k / st.w), c = k % st.w; if (st.rows[r][c] !== ' ' || (r + 1 < st.h && st.rows[r + 1][c] === ' ')) delete st.caps[k]; }
    st.flakes = st.flakes.filter(f => st.rows[Math.max(0, Math.floor(f.y))][f.x] === ' ');
    return st;
  }
  const solid = (st, r, c) => r >= st.h || st.rows[r][c] !== ' ';
  function snowStep(st) {
    st.tick++;
    const born = Math.floor(st.tick * st.w / 28) - Math.floor((st.tick - 1) * st.w / 28);
    for (let i = 0; i < born; i++) { const x = Math.floor(rnd(st) * st.w), v = 0.3 + 0.5 * rnd(st), k = Math.floor(rnd(st) * 3); if (!solid(st, 0, x)) st.flakes.push({ x, y: -1, v, k }); }
    const keep = [];
    for (const f of st.flakes) {
      const d = rnd(st), row = Math.floor(f.y);
      if (d < 0.08 && row >= 0) { const nx = f.x + (d < 0.04 ? -1 : 1); if (nx >= 0 && nx < st.w && !solid(st, row, nx)) f.x = nx; }
      const to = f.y + f.v; let landed = false;
      for (let r = Math.max(0, row + 1); r <= Math.floor(to); r++) if (solid(st, r, f.x)) { if (r >= 1) { const key = (r - 1) * st.w + f.x; st.caps[key] = Math.min(6, (st.caps[key] || 0) + 1); } landed = true; break; }
      if (!landed) { f.y = to; keep.push(f); }
    }
    st.flakes = keep;
    return st;
  }
  function snowDraw(st, { color = false } = {}) {
    const snow = st.rows.map(() => ({}));
    for (const f of st.flakes) { const r = Math.floor(f.y); if (r >= 0 && r < st.h) snow[r][f.x] = FLAKE[f.k]; }
    for (const k of Object.keys(st.caps)) snow[Math.floor(k / st.w)][k % st.w] = CAP[st.caps[k] >= 6 ? 2 : st.caps[k] >= 3 ? 1 : 0];
    return st.rows.map((row, r) => { let s = '';
      for (let c = 0; c < st.w; c++) { const ch = snow[r][c]; s += !ch || row[c] !== ' ' ? row[c] : !color ? ch : ch === '·' ? '\x1b[2m·\x1b[22m' : `\x1b[97m${ch}\x1b[39m`; }
      return color ? s : s.replace(/ +$/, ''); });
  }

  // runs the command, or reads piped text, and lets it snow until a key is pressed. Gives back the command's exit code
  function snowRun(cmd, { seconds = 0, out = process.stdout } = {}) { throw Error('Unavailable in Eve'); }

  async function main(args = process.argv.slice(2)) { throw Error('Unavailable in Eve'); }

  module.exports = { snowStart, snowStep, snowText, snowDraw, snowRun, main };

})();
