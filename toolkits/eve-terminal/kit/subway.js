// Copyright (c) 2026 Ben Gordon (Benji, @benjix). MIT license. https://github.com/benjilx/cli-kit
// The history of a git project as a subway map: branches are lines, commits are stations, and merges are transfers.
// See it:      node subway.js        (inside any git project)
// More of it:  node subway.js 30
// Use it:      const { subway } = require('./subway.js'); console.log(subway(12).join('\n'))
//
// Every cell holds which ways its line goes (up 1, down 2, left 4, right 8) and which lane colors it.
(function () {
  const COLORS = [220, 203, 75, 114, 141, 215];
  const BOX = { 1: '│', 2: '│', 3: '│', 4: '─', 8: '─', 12: '─', 10: '╭', 6: '╮', 9: '╰', 5: '╯', 11: '├', 7: '┤', 14: '┬', 13: '┴', 15: '┼' };
  const local = n => (n.startsWith('origin/') ? n.slice(7) : n);

  const ref = refs => {
    const parts = refs.split(',').map(r => r.trim()).filter(Boolean);
    for (const r of parts) if (r.startsWith('HEAD -> ')) return r.slice(8);
    for (const r of parts) if (!r.startsWith('tag: ') && r !== 'HEAD' && !r.endsWith('/HEAD')) return local(r);
    return '';
  };
  const merged = (subject, k) => {
    const found = /^Merge (?:remote-tracking )?branch/.test(subject) ? [...subject.matchAll(/'([^']+)'/g)].map(m => m[1]) : [];
    const m = /Merge pull request #\d+ from [^/\s]+\/(\S+)/.exec(subject);
    return local(k < found.length ? found[k] : m && !k ? m[1] : '');
  };
  // how many columns the text takes: emoji and Chinese, Japanese, and Korean characters take two
  const wide = chars => chars.reduce((n, ch) => { const c = ch.codePointAt(0); return n + (c >= 0x1F000 || (c >= 0x1100 && c <= 0x115F) || (c >= 0x2E80 && c <= 0xA4CF) || (c >= 0xAC00 && c <= 0xD7A3) || (c >= 0xF900 && c <= 0xFAFF) || (c >= 0xFE30 && c <= 0xFE4F) || (c >= 0xFF00 && c <= 0xFF60) || (c >= 0xFFE0 && c <= 0xFFE6) ? 2 : 1); }, 0);

  // commits is a list of [hash, [parents], subject, refs], newest first. Gives the lines, or null when more than 8 lines run side by side.
  function draw(commits, color = false, width = 72) {
    const lanes = [], rows = [], names = [];
    let most = 0;
    const free = () => { const i = lanes.indexOf(null); if (i >= 0) return i; lanes.push(null); return lanes.length - 1; };
    const put = (cells, x, bits, lane) => { const c = cells[x] || (cells[x] = [0, lane]); c[0] |= bits; if (bits & 12) c[1] = lane; };
    const across = (cells, a, b, lane) => { const lo = 1 + 3 * Math.min(a, b), hi = 1 + 3 * Math.max(a, b); put(cells, lo, 8, lane); put(cells, hi, 4, lane); for (let x = lo + 1; x < hi; x++) put(cells, x, 12, lane); };
    const call = (lane, text) => { if (text && !names.some(n => n[1] === text)) names.push([lane, text]); };

    commits.forEach(([h, parents, subject, refs], at) => {
      const waiting = []; lanes.forEach((l, i) => { if (l === h) waiting.push(i); });
      const ending = waiting.slice(1);
      if (at) {
        const cells = {};
        lanes.forEach((l, i) => { if (l !== null) put(cells, 1 + 3 * i, ending.includes(i) ? 1 : 3, i); });
        for (const i of ending.slice().reverse()) { across(cells, waiting[0], i, i); lanes[i] = null; }
        if (ending.length) cells[1 + 3 * waiting[0]][1] = waiting[0];
        rows.push([cells, null]);
      }
      const col = waiting.length ? waiting[0] : free();
      if (!waiting.length) call(col, ref(refs));
      const cells = {};
      lanes.forEach((l, i) => { if (l !== null && i !== col) put(cells, 1 + 3 * i, 3, i); });
      lanes[col] = parents.length ? parents[0] : null;
      parents.slice(1).forEach((p, k) => {
        let j = lanes.findIndex((l, i) => l === p && i !== col);
        if (j < 0) {
          const keep = lanes[col]; lanes[col] = 'taken'; j = free(); lanes[col] = keep;
          lanes[j] = p; put(cells, 1 + 3 * j, 2, j); call(j, merged(subject, k));
        }
        across(cells, col, j, j);
      });
      most = Math.max(most, lanes.length);
      rows.push([cells, [col, parents.length > 1, at]]);
      while (lanes.length && lanes[lanes.length - 1] === null) lanes.pop();
    });
    if (most > 8) return null;

    const paint = (text, code) => (color && code && text ? `\x1b[${code}m${text}\x1b[0m` : text);
    const tone = lane => `38;5;${COLORS[lane % COLORS.length]}`;
    // nothing runs past the window: a narrow one loses the short code first, then the text, then the right side of the map
    const tx = Math.max(10, 3 * most + 1), code = width - 9 - tx >= 12, room = Math.max(0, code ? width - 9 - tx : width - tx), out = [''];
    for (const [cells, station] of rows) {
      let line = '';
      for (let x = 0; x < Math.min(tx, width); x++) {
        if (station && x === 1 + 3 * station[0]) line += station[1] ? '◉' : paint('●', tone(station[0]));
        else if (cells[x]) line += paint(BOX[cells[x][0]], tone(cells[x][1]));
        else line += ' ';
      }
      if (station && room >= 2) {
        const [h, , full, refs] = commits[station[2]];
        let subject = Array.from(full), here = refs.split(',').some(r => r.trim().split(' ')[0] === 'HEAD') ? '  ← you are here' : '';
        if (wide(subject) + here.length > room && room - here.length < 12) here = '';
        if (wide(subject) + here.length > room) { while (subject.length && wide(subject) + here.length > room - 1) subject.pop(); subject.push('…'); }
        line += paint(subject.join(''), station[1] ? '2' : '') + paint(here, tone(station[0]));
        if (code) line += ' '.repeat(Math.max(2, width - 7 - tx - wide(subject) - here.length)) + paint(h.slice(0, 7), '2');
      }
      out.push(line.trimEnd());
    }
    let legend = '', used = 0;
    for (const [l, n] of names.slice(0, 6)) {
      const w = wide(Array.from(n));
      if (used + 3 + w + (legend ? 2 : 0) > width) break;
      legend += (legend ? '   ' : ' ') + paint('●', tone(l)) + ' ' + n;
      used += 3 + w + (used ? 2 : 0);
    }
    if (legend) out.push('', legend);
    return out;
  }

  // The last commits of a git project as a subway map: a list of lines to print. Throws outside a git project.
  function subway(count = 20, { cwd, color = false, width = 72 } = {}) { throw Error('Unavailable in Eve'); }

  async function main(args) { throw Error('Unavailable in Eve'); }

  module.exports = { subway, draw, main };

})();
