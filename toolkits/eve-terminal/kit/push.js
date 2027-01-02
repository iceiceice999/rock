// Copyright (c) 2026 Ben Gordon (Benji, @benjix). MIT license. https://github.com/benjilx/cli-kit
// git push, but it's a rocket launch: the engines light when git starts talking, and it lifts off when the push lands.
// Watch it:  node push.js                    (runs the real git push in this project)
//            node push.js origin main        (anything after it goes to git push)
//            node push.js --demo             (no git, no network: the launch from the video)
// Only text: const { push } = require('./push.js'); const lines = push(1.5, 0.7)
//
// push(t, liftoff, { color }) gives 16 lines of text, 43 characters wide.
// t = seconds since the engines lit (below 0: engines off, the rocket waits on the pad).
// liftoff = the second it leaves the pad, on the same clock, or null while it is still waiting.
(function () {
  const ROCKET = ['   /\\   ', '  /  \\  ', '  |  |  ', '  |()|  ', '  |  |  ', ' /|  |\\ ', '/_|__|_\\'];
  const WIDE = 43, TALL = 16, COL = 17, TOP = 6, GONE = 2.5;
  const STARS = [[0, 5, '.'], [0, 31, '*'], [1, 12, '.'], [1, 38, '.'], [2, 2, '*'], [2, 27, '.'], [3, 9, '.'], [3, 34, '.'], [3, 41, '*'], [4, 4, '.'], [4, 29, '.'], [5, 13, '*'], [5, 37, '.'], [6, 1, '.'], [6, 30, '.'], [8, 7, '.'], [8, 40, '.'], [10, 33, '*'], [11, 3, '.']];
  const CODE = { 1: '33', 2: '38;5;208', 3: '2', 4: '31' }, rnd = x => Math.floor(x + .5);
  const DEMO = { enumerate: .3, write: .8, written: 3.0, ignite: 2.5, liftoff: .7, to: ['To github.com:ben/app.git', '   8c1f3a2..e4f5a6b  main -> main'] };

  // the picture as rows of [text, tone]: 0 plain, 1 yellow, 2 orange, 3 dim, 4 red
  function pieces(t, liftoff = null) {
    const grid = Array.from({ length: TALL }, () => Array.from({ length: WIDE }, () => [' ', 0]));
    const put = (r, c, s, tone) => { if (r < 0 || r >= TALL) return; [...s].forEach((ch, i) => { if (ch !== ' ' && c + i >= 0 && c + i < WIDE) grid[r][c + i] = [ch, tone]; }); };
    const up = liftoff !== null && liftoff !== undefined && t >= liftoff, since = up ? t - liftoff : 0, dy = up ? -rnd(3.6 * since * since) : 0;
    STARS.forEach(([r, c, ch]) => put(r, c, ch, 3));
    put(TALL - 1, 0, '─'.repeat(WIDE), 3);
    if (t >= 0) {
      // smoke along the pad: it builds for a second, and clears once the rocket is away
      const n = rnd(9 * Math.min(1, t / 1.2) * (up ? Math.max(0, 1 - Math.max(0, since - .8)) : 1));
      for (let j = 1; j <= n; j++) { put(TALL - 2, COL - j, 'oO°o'[j % 4], 3); put(TALL - 2, COL + 7 + j, 'oO°o'[j % 4], 3); }
    }
    ROCKET.forEach((s, i) => put(TOP + i + dy, COL, s, 0));
    if (t >= 0 && since < GONE) {
      const r = TOP + 7 + dy, a = Math.floor(t * 12) % 2;
      if (up) for (let j = 3; j < 9; j++) if (r + j <= TALL - 2) put(r + j, COL + 3 + (j + Math.floor(t * 6)) % 2, '.', 3);
      put(r, COL + 2, a ? '\\||/' : '/||\\', 1);
      if (up) { put(r + 1, COL + 2, a ? ' \\/ ' : ' || ', 2); put(r + 2, COL + 2, a ? ' :  ' : '  : ', 4); }
    }
    return grid.map(row => { const out = []; row.forEach(([ch, tone]) => { const p = out[out.length - 1]; if (p && p[1] === tone) p[0] += ch; else out.push([ch, tone]); }); return out; });
  }

  // the picture as lines of text, ready to print
  function push(t, liftoff = null, { color = true } = {}) {
    return pieces(t, liftoff).map(row => row.map(([s, tone]) => (color && tone ? `\x1b[${CODE[tone]}m${s}\x1b[0m` : s)).join('').replace(/\s+$/, ''));
  }

  // what git has said so far, as the lines a terminal would be showing
  function said(text) {
    return text.split('\n').map(l => l.split('\r').filter(x => x.trim()).pop() || '').map(l => l.replace(/\s+$/, '')).filter(Boolean);
  }

  // the demo: what git says at second T of the video
  function demoSaid(T, landed) {
    const lines = [], p = Math.min(1, Math.max(0, (T - DEMO.write) / (DEMO.written - DEMO.write)));
    if (T >= DEMO.enumerate) lines.push('Enumerating objects: 12, done.');
    if (T >= DEMO.write) lines.push('Writing objects: ' + Math.floor(p * 100 + 1e-6) + '% (' + Math.floor(p * 7 + 1e-6) + '/7)' + (p >= 1 ? ', done.' : ''));
    if (landed) lines.push(...DEMO.to);
    return lines;
  }

  async function main(args = process.argv.slice(2)) { throw Error('Unavailable in Eve'); }

  module.exports = { push, pushPieces: pieces, main };

})();
