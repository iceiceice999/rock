// Copyright (c) 2026 Ben Gordon (Benji, @benjix). MIT license. https://github.com/benjilx/cli-kit
// An aquarium for slow commands: fish swim across the window while a command runs, and scatter when it finishes.
// Use it:    cli-kit aquarium npm test        runs the command, with fish until it ends, then prints what it printed
//            cli-kit aquarium                 only the fish, until you press a key
// In code:   const { aquariumRun } = require('./aquarium.js'); const { code, output } = await aquariumRun(['npm', 'test'])
// Only text: const { aquarium } = require('./aquarium.js'); const lines = aquarium({ t: 3.2 })    10 lines, 41 wide
//
// t is seconds since it started, and it keeps running while they leave. gone is seconds since the fish were told to leave, or null while they stay.
// The command's own exit code is passed on. Its output is held until the fish have left, so use it for commands that don't ask you questions.
(function () {
  // five fish, a shark with its fin on the row above it, and a turtle near the sand. row is the row the body is on.
  const H = 10, FISH = [
    { s: ['><>'], row: 1, v: 7, x: 3, tone: 'yellow' }, { s: ['<°)))><'], row: 2, v: -4, x: 30, tone: 'cyan' }, { s: ['     /|', '><(_____°>'], row: 4, v: 6, x: 30, tone: 0 },
    { s: ['<><'], row: 5, v: -8, x: 20, tone: 'yellow' }, { s: ['><(((°>'], row: 6, v: 5, x: 12, tone: 'magenta' }, { s: ['><>'], row: 7, v: 6, x: 25, tone: 'cyan' }, { s: ['o(:::)='], row: 8, v: -2, x: 24, tone: 'green' }];
  const WEED = [[6, 2], [30, 3], [35, 2]], BUBBLES = [[4, 2.2, 0], [15, 1.6, 4], [22, 2.6, 7], [37, 1.9, 2]], WAVES = '~~ ~  ~~~ ~ ', LEAVE = .8;
  // how far, in columns, everything has fled after gone seconds: slow at first, then fast
  const scatter = gone => 90 * Math.max(0, gone) * Math.max(0, gone);
  const mod = (a, n) => ((a % n) + n) % n, took = s => { s = Math.max(0, Math.floor(s)); return s < 60 ? s + 's' : Math.floor(s / 60) + 'm ' + String(s % 60).padStart(2, '0') + 's'; };

  // the picture as rows of [text, tone]: 0 is plain, 1 is dim, 'white' is the shark, and 'yellow', 'cyan', 'magenta', 'green' are colors
  function pieces({ t = 0, gone = null, width = 41 } = {}) {
    const W = Math.max(20, Math.floor(width)), grid = Array.from({ length: H }, () => Array.from({ length: W }, () => [' ', 0])), set = (r, c, ch, tone) => { if (r >= 0 && r < H && c >= 0 && c < W && ch !== ' ') grid[r][c] = [ch, tone]; };
    const shift = Math.floor(t * 3);
    for (let c = 0; c < W; c++) { set(0, c, WAVES[mod(c + shift, WAVES.length)], 1); set(H - 1, c, '▁', 1); }
    for (const [c, rate, phase] of BUBBLES) { const col = Math.round(c * (W - 1) / 40), y = H - 2 - Math.floor(mod(t * rate + phase, H + 1)); if (y >= 1) set(y, col, y >= 4 ? 'o' : '°', 1); }
    for (const [c, tall] of WEED) { const col = Math.round(c * (W - 1) / 40); for (let k = 0; k < tall; k++) set(H - 2 - k, col, (Math.floor(t * 1.5) + k) % 2 ? '(' : ')', 'green'); }
    for (const f of FISH) { const n = Math.max(...f.s.map(l => [...l].length)), x = Math.floor(mod(f.x + f.v * t, W + n)) - n + (gone == null ? 0 : Math.round(Math.sign(f.v) * scatter(gone))); f.s.forEach((l, k) => [...l].forEach((ch, i) => set(f.row - (f.s.length - 1 - k), x + i, ch, f.tone || 'white'))); }
    // cells next to each other in one tone become one piece, and spaces at the end of a row are left off
    return grid.map(row => { let end = row.length; while (end && row[end - 1][0] === ' ') end--; const out = []; for (const [ch, tone] of row.slice(0, end)) { const last = out[out.length - 1]; if (last && (last[1] === tone || ch === ' ')) last[0] += ch; else out.push([ch, ch === ' ' ? 0 : tone]); } return out; });
  }

  const CODE = { 1: ['\x1b[2m', '\x1b[22m'], white: ['', ''], yellow: ['\x1b[33m', '\x1b[39m'], cyan: ['\x1b[36m', '\x1b[39m'], magenta: ['\x1b[35m', '\x1b[39m'], green: ['\x1b[32m', '\x1b[39m'], red: ['\x1b[31m', '\x1b[39m'] };
  const paint = (rows, color) => rows.map(row => row.map(([s, tone]) => (!color || !tone ? s : CODE[tone][0] + s + CODE[tone][1])).join(''));
  // the picture as lines of text, ready to print
  function aquarium(state = {}) { return paint(pieces(state), state.color !== false); }
  // the line under the tank while the command runs, and the line that replaces the tank when it ends
  const running = (cmd, seconds, color = true) => paint([[[cmd, 0], ['  ' + took(seconds), 1]]], color)[0];
  const ended = (cmd, seconds, code, color = true) => paint([code ? [['✖ ', 'red'], [cmd, 0], [`  failed after ${took(seconds)}, exit ${code}`, 1]] : [['✔ ', 'green'], [cmd, 0], ['  done in ' + took(seconds), 1]]], color)[0];

  // runs the command with fish on the screen until it ends: gives back { code, seconds, output }
  function aquariumRun(cmd, { out = process.stderr, show = process.stdout } = {}) { throw Error('Unavailable in Eve'); }

  async function main(args = process.argv.slice(2)) { throw Error('Unavailable in Eve'); }

  const root = typeof window !== 'undefined' ? window : {};
  root.aquariumPieces = pieces; root.aquariumEnded = ended; root.aquariumRunning = running; root.AQUARIUM_LEAVE = LEAVE; root.AQUARIUM = { H, FISH, WEED, BUBBLES, WAVES, scatter };
  if (typeof module !== 'undefined') {
    module.exports = { aquarium, aquariumPieces: pieces, aquariumRun, main };

  }
})();
