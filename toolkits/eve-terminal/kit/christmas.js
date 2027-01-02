// Copyright (c) 2026 Ben Gordon (Benji, @benjix). MIT license. https://github.com/benjilx/cli-kit
// A Christmas tree in your terminal, made of the characters git log --graph draws with. The lights twinkle and it snows.
// Watch it:  node christmas.js          node christmas.js --log   hangs your last seven commits beside it
// Only text: const { christmas } = require('./christmas.js'); const lines = christmas(seconds)
//
// christmas(t, { width, color, commits }) gives 15 lines back. t is seconds; it loops every 8. The tree sits in the middle.
// commits is a list of [hash, message], newest first: with it the tree moves left and up to seven hang beside it.
(function () {
  const TREE = ['*', '/|\\', '/*|\\', '//|*\\', '/*/|\\\\', '//|*|\\\\', '/*/||*\\\\', '//|/*|\\\\*\\', '//*/||\\\\*\\', '/|*//|\\|*\\\\', '/*//|*|\\\\|*\\', '//|*//|\\*\\|\\\\', '|||', '|||'];
  const DEMO = [['4fe21c0', 'add star'], ['b71d9a3', 'hang lights'], ['09ce5f2', 'fix lights'], ['e3a8b14', 'fix lights'], ['71c04dd', 'lights final'], ['c5520ea', 'water tree'], ['a10f3b7', 'buy tree']];
  const COLORS = ['red', 'yellow', 'green', 'blue', 'magenta'], MID = 9, AT = 19, LOOP = 8, H = TREE.length;
  // a number from 0 to 1 that is always the same for the same two whole numbers
  const hash = (i, k) => { let x = ((Math.imul(i, 73856093) ^ Math.imul(k, 19349663)) >>> 0); x = Math.imul(x ^ (x >>> 13), 1274126177) >>> 0; x = (x ^ (x >>> 16)) >>> 0; return x / 4294967296; };
  const frac = x => x - Math.floor(x), sway = x => { const u = frac(x); return u < .5 ? 4 * u - 1 : 3 - 4 * u; };
  const cut = (s, n) => { const a = [...String(s)]; return a.length > n ? a.slice(0, Math.max(0, n - 1)).join('') + '…' : a.join(''); };

  // the picture as rows of [text, tone]: 0 is plain, 1 is dim, a color name is that color, and a color name with - after it is that color dimmed
  function pieces(t = 0, { commits, width = 43 } = {}) {
    const list = commits || [], W = Math.max(40, Math.floor(width)), mid = list.length ? MID : Math.floor((W - 1) / 2), T = frac(Math.max(0, t) / LOOP) * LOOP, grid = Array.from({ length: H }, () => new Array(W).fill(null));
    const set = (r, c, ch, tone) => { if (r >= 0 && r < H && c >= 0 && c < W) grid[r][c] = [ch, tone]; };
    TREE.forEach((s, r) => {
      const x = mid - Math.floor(s.length / 2);
      [...s].forEach((ch, i) => {
        if (ch !== '*') { set(r, x + i, ch, r > 11 ? 0 : 1); return; }
        if (r === 0) { set(r, x + i, '★', 'yellow'); return; }
        const id = r * 31 + i * 7, off = frac(T / 1.6 + hash(id, 2)) > .62, color = COLORS[id % 5];
        set(r, x + i, off ? 'o' : '●', off ? color + '-' : color);
      });
    });
    list.slice(0, 7).forEach(([id, said], n) => {
      const r = n * 2, short = String(id).slice(0, 7), text = cut(said, W - AT - 8);
      [...short].forEach((ch, i) => set(r, AT + i, ch, 'yellow')); [...text].forEach((ch, i) => set(r, AT + 8 + i, ch, 0));
    });
    // snow falls through the empty places, and keeps one column clear of the tree and the words
    for (let i = 0; i < 26; i++) {
      const laps = 1 + i % 2, r = Math.floor(frac(T / LOOP * laps + hash(i, 1)) * 15), c = Math.floor(hash(i, 2) * (W - 2) + sway(T / LOOP * laps + hash(i, 3)) * 1.2 + .5);
      if (r >= H || c < 0 || c >= W || grid[r][c] || (c > 0 && grid[r][c - 1]) || (c < W - 1 && grid[r][c + 1])) continue;
      grid[r][c] = [i % 3 ? '·' : '*', 1];
    }
    const rows = grid.map(line => { const out = []; let end = W; while (end > 0 && !line[end - 1]) end--; for (let c = 0; c < end; c++) { const [ch, tone] = line[c] || [' ', 0]; if (out.length && out[out.length - 1][1] === tone) out[out.length - 1][0] += ch; else out.push([ch, tone]); } return out; });
    rows.push([['~'.repeat(W - 1), 1]]);
    return rows;
  }

  const CODE = { red: 31, yellow: 33, green: 32, blue: 34, magenta: 35 };
  const paint = (rows, color) => rows.map(row => row.map(([s, tone]) => (!color || !tone ? s : tone === 1 ? `\x1b[2m${s}\x1b[22m` : tone.endsWith('-') ? `\x1b[2;${CODE[tone.slice(0, -1)]}m${s}\x1b[22;39m` : `\x1b[${CODE[tone]}m${s}\x1b[39m`)).join(''));
  // the picture as lines of text, ready to print
  function christmas(t = 0, { commits, width = 43, color = true } = {}) { return paint(pieces(t, { commits, width }), color); }

  // the last seven commits of the project you are in, newest first; null when this is not a git project
  function recent(cwd) { throw Error('Unavailable in Eve'); }

  async function main(args = process.argv.slice(2)) { throw Error('Unavailable in Eve'); }

  const api = { christmas, christmasPieces: pieces, main, DEMO };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api;  }
  if (typeof window !== 'undefined') window.christmasPieces = pieces;
})();
