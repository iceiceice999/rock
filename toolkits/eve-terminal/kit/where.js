// Copyright (c) 2026 Ben Gordon (Benji, @benjix). MIT license. https://github.com/benjilx/cli-kit
// Where your tokens went today: a mouth for each project you used Claude Code in, and the hungriest is the biggest
// Try it:  node where.js
//   whereRead({ day })                 what Claude Code used since the start of the day, from the sessions it saves on this computer: [{ name, tokens }], the most first
//   whereLines(t, list, { bg, color }) five projects at most, 27 lines, 47 wide
(function () {
  'use strict';
  const fs = undefined, path = require('path'), os = undefined, { sheet, sheetRun } = require('./sheet.js'), { paint, mod, hyp, sin, WHITE, RED, CYAN, GOLD, GREEN, GRAY } = require('./glitch.js').glitchPen;
  const abs = Math.abs, floor = Math.floor, DIM = [150, 150, 150], many = n => n >= 999500 ? (floor(n / 1e5 + .5) / 10).toFixed(1) + 'M' : n >= 1e3 ? floor(n / 1e3 + .5) + 'K' : String(floor(n + .5));
  // the sessions are long, so it finds the start of the day by halving, and reads only from there. Nothing is kept but the counts
  const stamp = l => { const m = /"timestamp":"([^"]+)"/.exec(l); return m ? Date.parse(m[1]) : NaN; };
  async function dayStart(f, size, day) {
    const buf = Buffer.alloc(1 << 16), first = async at => { let tail = ''; for (let p = at; p < size && p < at + (1 << 25); p += buf.length) { const { bytesRead } = await f.read(buf, 0, buf.length, p); if (!bytesRead) break; tail += buf.toString('latin1', 0, bytesRead); const v = stamp(tail); if (!isNaN(v)) return v; tail = tail.slice(-80); } return NaN; };
    let a = 0, b = size; while (b - a > 1 << 20) { const m = floor((a + b) / 2), v = await first(m); if (!isNaN(v) && v < day) a = m; else b = m; } return a;
  }
  // the repo a folder is in, or null. A worktree counts as the repo it came from
  const repos = {}; function repoOf(d) { throw Error('Unavailable in Eve'); }
  async function whereRead({ day = new Date().setHours(0, 0, 0, 0), dir = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'projects') } = {}) { throw Error('Unavailable in Eve'); }
  // a mouth and its coins. size is .45 to 1, and fast is how many it eats a second
  const mouth = (t, size, fast, ink) => { const T = t * fast, q = mod(T, 1), open = .12 + .66 * abs(sin(q * Math.PI)), R = 5.8 * size, cx = -28 + R * 1.5, lip = cx + R * .7, gap = 9.6 * (.7 + .3 * size);
    return (x, y) => { const X = x - cx, r = hyp(X / 1.5, y); if (r < R) { const a = abs(Math.atan2(y, X / 1.5)); if (a < open) return a > open - .34 && r > R * .4 && mod(floor(x), 2) ? [...WHITE, 4] : null; return hyp(X + .4 * size, y + R * .55) < 1.15 * Math.max(.7, size) ? null : [...ink, 3]; }
      const n = floor((x - lip) / gap - .5 + q); if (n < 0) return null; const at = lip + (n + 1 - q) * gap, d = hyp((x - at) / 1.3, y - .6 * sin(at * .3)), w = 1.5 + 1.4 * size; return at > lip && d < w && !(w > 2.3 && d > w - 2 && d < w - 1.2) ? [...GOLD, 2] : null; }; };
  const INKS = [RED, CYAN, GREEN, WHITE, GRAY];
  function whereLines(t, list, o = {}) {
    const tall = o.tall !== false, top = list.slice(0, tall ? 5 : 4), all = list.reduce((s, v) => s + v.tokens, 0), s = sheet(47, tall ? 27 : 22), most = top.length ? top[0].tokens : 1, T = floor(t * 12);
    top.forEach((v, i) => { const k = v.tokens / most, y = i * 5; s.say(0, y, v.name.slice(0, 28), WHITE); paint(s, y + 1, 1, mouth(t + i * .37, .45 + .55 * Math.sqrt(k), .8 + 2 * k, INKS[i]), { t, i: i + 91, torn: mod(T + i * 5 + 3, 27) < 2 }); s.say(32, y + 2, (v.tokens / all * 100 < 1 ? '<1' : floor(v.tokens / all * 100 + .5)) + '%', WHITE); s.say(32, y + 3, many(v.tokens) + ' tokens', DIM); });
    s.say(0, tall ? 26 : 21, 'today', DIM); s.say(6, tall ? 26 : 21, many(all) + ' tokens', WHITE); return s.lines(o);
  }
  // made-up projects, for the picture
  const whereSample = t => { const p = 1 - Math.exp(-t / 3), at = (a, b) => a + (b - a) * p; return [['cli-kit', at(1.9e6, 3.42e6)], ['tidy-site', at(1.4e6, 1.72e6)], ['taxi-game', at(6.8e5, 9.1e5)], ['personal-site', at(3.9e5, 4.4e5)], ['notes', at(9.1e4, 1.2e5)]].map(([name, tokens]) => ({ name, tokens })); };
  async function main(args = process.argv.slice(2)) { throw Error('Unavailable in Eve'); }
  module.exports = { whereRead, whereLines, whereSample, main };

})();
