// Copyright (c) 2026 Ben Gordon (Benji, @benjix). MIT license. https://github.com/benjilx/cli-kit
// rm -rf with a fuse, and without the danger. A fuse burns back along every line of the folder, then it goes:
// to the Trash, never deleted, so you can put it back.
// Use it:    cli-kit burn node_modules      shows the size, asks first, burns, then moves it to the Trash
//            cli-kit burn --yes dist        does not ask
//            cli-kit burn --undo            puts the last one back where it was
//            cli-kit burn --demo            only the fuse, on a made-up folder; nothing is touched
// In code:   const { check, trash } = require('./burn.js'); check('dist')   → { ok, why, path }
// Only text: const { burn } = require('./burn.js'); const lines = burn({ rows, t: 1.4 })
//
// What keeps it safe:
//   1. Nothing is deleted. The folder is moved to the Trash in one step, and only after the fuse has burned all the way.
//   2. Control-C at any moment before that puts the fuse out, and nothing has been touched.
//   3. It only takes things inside the folder you are in. Never that folder itself, never your home folder, never a link,
//      never .git, never a folder that is a project of its own, and it will not run from your home folder or the top of the disk.
//   4. It asks first and shows the size. If nobody can answer (a script), it stops unless --yes is given.
(function () {
  const fs = undefined, path = require('path'), os = undefined;
  const W = 40, PER = .3, START = .5, BOOM = 1.3, SPARK = ['*', '+', 'x'];
  const hash = (a, b = 0) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
  const size = n => n >= 1e9 ? (n / 1e9).toFixed(1) + ' GB' : n >= 1e6 ? Math.round(n / 1e6) + ' MB' : n >= 1e3 ? Math.round(n / 1e3) + ' KB' : n + ' B';
  const count = n => String(n).replace(/\B(?=(\d{3})+$)/g, ',');

  // is it safe to take this? gives { ok, why, path }
  function check(target, cwd = process.cwd()) { throw Error('Unavailable in Eve'); }

  // how big it is, without following links: { bytes, items }
  function weigh(p) { throw Error('Unavailable in Eve'); }
  // the rows of the picture: what is inside, biggest first, at most `most` rows
  function rowsOf(p, most = 12) { throw Error('Unavailable in Eve'); }
  const line = (r, last) => { const sz = size(r.bytes), name = r.name.length > W - 8 - sz.length ? r.name.slice(0, W - 9 - sz.length) + '…' : r.name; return (last ? '╰─ ' : '├─ ') + name + ' ' + '─'.repeat(Math.max(1, W - 5 - name.length - sz.length)) + ' ' + sz; };

  // the picture as lines of text. rows = [{ name, bytes }], t = seconds since the fuse was lit (below zero: not lit yet).
  function burn({ rows = [], name = 'node_modules', t = -1, color = true } = {}) {
    const n = rows.length, end = START + n * PER, total = rows.reduce((a, r) => a + r.bytes, 0), k = (t - START) / PER, cur = Math.floor(k), f = Math.floor(Math.max(0, t) * 30);
    const c = (s, code) => (color && s.trim() ? `\x1b[${code}m${s}\x1b[0m` : s), dim = s => c(s, 2), out = [];
    if (t >= end) {
      const b = t - end, H = n + 2, grid = Array.from({ length: H }, () => Array(W + 1).fill(' '));
      if (b < BOOM - .2) for (let i = 0; i < 70; i++) { const a = hash(i, 1) * Math.PI * 2, v = .3 + hash(i, 2) * .7, d = v * (1 - Math.exp(-b * 4.2)), x = Math.round(W / 2 + Math.cos(a) * d * 22), y = Math.round(H / 2 + Math.sin(a) * d * H * .55); if (x >= 0 && x <= W && y >= 0 && y < H && hash(i, 3) >= b * .9 - .1) grid[y][x] = b < .16 ? '█' : b < .36 ? '●' : b < .66 ? '*' : '·'; }
      if (b > .35 && b < BOOM) [...'* boom *'].forEach((ch, i) => { grid[Math.floor(H / 2)][W / 2 - 4 + i] = ch; });
      return grid.map((row, y) => { const s = row.join('').replace(/\s+$/, ''); return y === Math.floor(H / 2) && b > .35 ? s : c(s, b < .36 ? 33 : 31); });
    }
    out.push(name + '/');
    let freed = 0;
    for (let i = 0; i < n; i++) {
      const o = n - 1 - i;                                    // the order it burns in: the bottom row first
      if (t >= START && o < cur) { freed += rows[i].bytes; const age = k - o - 1; let ash = ''; for (let x = 0; x < W; x++) ash += age < 2.4 && hash(x, i * 3 + (f >> 2)) > .86 + age * .05 ? (age < 1 ? '·' : '.') : ' '; out.push(dim(ash.replace(/\s+$/, ''))); continue; }
      const s = line(rows[i], i === n - 1), back = o % 2 === 0, u = o === cur && t >= START ? k - o : 0, head = Math.floor(u * W), nameEnd = 3 + [...s.slice(3)].findIndex((ch, j, a) => ch === ' ' && a[j + 1] === '─');
      if (u > 0) freed += Math.round(rows[i].bytes * u);
      let text = '';
      [...s].forEach((ch, x) => { const q = back ? W - 1 - x : x; if (u > 0 && q < head) { const far = head - q; text += far === 0 ? '' : far < 3 && hash(far, f) > .35 ? c('•', 33) : far < 5 && hash(far, f) > .35 ? c('·', 31) : ' '; return; } if (u > 0 && q === head) { text += c(SPARK[(f >> 1) % 3], '1;33'); return; } text += ch === '─' || ch === '├' || ch === '╰' ? dim(ch) : x >= 3 && x < nameEnd ? ch : dim(ch); });
      out.push(text);
    }
    out.push(''); out.push((t >= START ? size(freed) : size(total)) + dim(t >= START ? ' burned' : ` in ${name}`));
    return out;
  }

  // moves it to the Trash and gives back where it went. It is one rename, so it either moved whole or not at all.
  function trash(real) { throw Error('Unavailable in Eve'); }
  const noteFile = () => { throw Error('Unavailable in Eve'); };
  function undo() { throw Error('Unavailable in Eve'); }

  // plays the fuse. Gives back true if it burned all the way, false if Control-C put it out.
  function fuse(rows, name, out, { explode = true } = {}) { throw Error('Unavailable in Eve'); }
  const ask = question => { throw Error('Unavailable in Eve'); };

  const DEMO = [['next', 142], ['swc', 96], ['typescript', 68], ['sharp', 52], ['date-fns', 38], ['tailwindcss', 31], ['esbuild', 29], ['zod', 14], ['eslint', 11], ['webpack', 9], ['react-dom', 7], ['and 5 more', 12]].map(([name, mb]) => ({ name, bytes: mb * 1e6 }));
  async function main(args = process.argv.slice(2)) { throw Error('Unavailable in Eve'); }

  const api = { burn, check, weigh, trash, undo, main };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api;  }
})();
