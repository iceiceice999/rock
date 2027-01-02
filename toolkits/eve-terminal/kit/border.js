// Copyright (c) 2026 Ben Gordon (Benji, @benjix). MIT license. https://github.com/benjilx/cli-kit
// The edge of the window is the progress bar, and the percent sits in the window's title.
// Watch it:  node border.js
// Use it:    const { track } = require('./bars.js'); for await (const x of track(items, 'border', { title: 'npm install' })) ...
// Only text: const { border } = require('./border.js'); const lines = border(done / total, { width: 40, height: 15, lines: ['npm install'] })
// The title: const { title } = require('./border.js'); title('npm install — 56%'); ... title()
//
// border(progress, { width, height, lines, color }) gives `height` lines, each `width` characters.
// The bar starts at the top left and runs clockwise. Your lines sit inside, one row and two columns in from the edge.
// title(text) puts text in the title of the terminal window or tab, so the percent shows while you are somewhere else. title() gives the title back.
// Any bar can do it: track(items, 'hearts', { title: 'npm install' }).
// When a step fails:  await borderEach(items, async x => { ... }, { title: 'npm install' })  turns the edge red where it stopped, then throws the error on.
// Watch that:  node border.js --fail
(function () {
  const rnd = x => Math.floor(x + .5), clamp = x => Math.max(0, Math.min(1, x));
  const LIGHT = { h: '─', v: '│', tl: '╭', tr: '╮', br: '╯', bl: '╰' }, HEAVY = { h: '━', v: '┃', tl: '┏', tr: '┓', br: '┛', bl: '┗' };
  const plain = s => String(s).replace(/\x1b\[[0-9;]*m/g, ''), long = s => [...plain(s)].length;

  // where the i-th step of the bar sits: [row, column, which piece of the box]
  const edge = (i, W, H) => {
    if (i < W) return [0, i, i === 0 ? 'tl' : i === W - 1 ? 'tr' : 'h']; i -= W;
    if (i < H - 2) return [i + 1, W - 1, 'v']; i -= H - 2;
    if (i < W) return [H - 1, W - 1 - i, i === 0 ? 'br' : i === W - 1 ? 'bl' : 'h']; i -= W;
    return [H - 2 - i, 0, 'v'];
  };

  // the picture as rows of [text, tone]: tone 2 is the part that is done (3 when it failed), 1 is the part still to go, 0 is your text
  function pieces(progress, width = 40, height = 15, lines = [], failed = false) {
    const W = Math.max(8, Math.floor(width)), H = Math.max(3, Math.floor(height)), N = 2 * (W + H) - 4, n = rnd(clamp(progress) * N);
    const grid = Array.from({ length: H }, () => new Array(W).fill(null));
    for (let i = 0; i < N; i++) { const [r, c, k] = edge(i, W, H); grid[r][c] = i < n ? [HEAVY[k], failed ? 3 : 2] : [LIGHT[k], 1]; }
    const room = W - 6, rows = [];
    for (let r = 0; r < H; r++) {
      const out = [], add = (s, tone) => { if (!s) return; if (out.length && out[out.length - 1][1] === tone) out[out.length - 1][0] += s; else out.push([s, tone]); };
      if (r === 0 || r === H - 1) { for (let c = 0; c < W; c++) add(...grid[r][c]); rows.push(out); continue; }
      let text = r >= 2 && r < H - 1 && lines[r - 2] !== undefined && lines[r - 2] !== null ? String(lines[r - 2]) : '';
      if (long(text) > room) text = [...plain(text)].slice(0, Math.max(0, room - 1)).join('') + (room > 0 ? '…' : '');
      add(...grid[r][0]); add('  ' + text + ' '.repeat(W - 4 - long(text)), 0); add(...grid[r][W - 1]);
      rows.push(out);
    }
    return rows;
  }

  const paint = (rows, color) => rows.map(row => row.map(([s, tone]) => (!color || !tone ? s : tone === 2 ? `\x1b[32m${s}\x1b[39m` : tone === 3 ? `\x1b[31m${s}\x1b[39m` : `\x1b[2m${s}\x1b[22m`)).join(''));
  // the picture as lines of text, ready to print
  // failed: true turns the part that is done red
  function border(progress, { width = 40, height = 15, lines = [], color = true, failed = false } = {}) { return paint(pieces(progress, width, height, lines, failed), color); }

  // text for the title of the window or tab; title() gives the old title back
  function title(text = '', out = process.stderr) { throw Error('Unavailable in Eve'); }
  // remembers the title the window has now, so title() can give it back
  title.keep = (out = process.stderr) => { throw Error('Unavailable in Eve'); };

  // four lines of text laid out the way the video has them: a line apart, with the percent lower down
  const spread = (four, height) => (height >= 13 ? ['', four[0], '', four[1], '', four[2], '', '', '', four[3]] : height >= 7 ? four : four.slice(Math.max(0, 4 - Math.max(0, height - 3)))).map(x => x || '');
  const percent = p => Math.floor(p * 100 + 1e-9) + '%';

  // one whole window: goes to the other screen, so what was there comes back when it ends
  function screen(out) {
    let size = '';
    return {
      open() { out.write('\x1b[?1049h\x1b[?25l\x1b[?7l\x1b[2J'); },
      draw(progress, lines, color, failed = false) {
        const W = out.columns || 80, H = out.rows || 24;
        if (size !== W + 'x' + H) { size = W + 'x' + H; out.write('\x1b[2J'); }
        out.write(border(progress, { width: W, height: H, lines: lines(H), color, failed }).map((l, r) => `\x1b[${r + 1};1H${l}`).join(''));
      },
      close() { out.write('\x1b[?7h\x1b[?25h\x1b[?1049l'); },
    };
  }

  // for await (const x of track(items, 'border', { title: 'npm install' })) ...   (bars.js sends it here)
  async function* track(list, { title: name = '', out = process.stderr } = {}) { throw Error('Unavailable in Eve'); }

  // await borderEach(items, async x => { ... }, { title: 'npm install' }): the same bar, and when a step throws, the edge turns red where it stopped,
  // the error's first line shows in the window, it holds for a moment, and then the error is thrown on to you
  async function borderEach(list, fn, { title: name = '', out = process.stderr, hold = 1500 } = {}) { throw Error('Unavailable in Eve'); }

  // the install in the video: 212 packages in eight seconds
  const SECS = 8, PACKAGES = 212, NAMES = ['react', 'react-dom', 'vite', 'typescript', 'eslint', 'prettier', 'tailwindcss', 'postcss', 'zod', 'vitest', 'esbuild', 'rollup', 'chalk', 'semver', 'glob', 'yaml'], SPIN = '⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏';
  const demoAt = T => { const u = clamp(T / SECS); return T >= SECS ? 1 : .12 + .88 * (u + .05 * Math.sin(u * Math.PI * 4)); };
  // with --fail the install stops after five seconds on a package that does not exist
  const FAIL = 5, MISSING = 'lodahs';
  function demoLines(T, height, color = true, failed = false) {
    const p = demoAt(T), done = T >= SECS, f = Math.floor(T * 30 + 1e-6), green = s => (color ? `\x1b[32m${s}\x1b[39m` : s), dim = s => (color ? `\x1b[2m${s}\x1b[22m` : s), red = s => (color ? `\x1b[31m${s}\x1b[39m` : s);
    if (failed) return spread(['npm install', red('✖') + ' 404 not found ' + dim(MISSING), dim(Math.floor(p * PACKAGES) + ' of ' + PACKAGES + ' packages'), red('failed at ' + percent(p))], height);
    return spread(['npm install',
      done ? green('✔') + ' added ' + PACKAGES + ' packages' : green(SPIN[(f >> 1) % 10]) + ' installing ' + dim(NAMES[Math.floor(p * PACKAGES / 3) % NAMES.length]),
      dim(done ? 'in ' + SECS + 's' : Math.min(PACKAGES, Math.floor(p * PACKAGES)) + ' of ' + PACKAGES + ' packages'),
      done ? green('100%') : percent(p)], height);
  }

  async function main(args = process.argv.slice(2)) { throw Error('Unavailable in Eve'); }

  module.exports = { border, borderPieces: pieces, borderEach, title, track, main, demoAt, demoLines };

})();
