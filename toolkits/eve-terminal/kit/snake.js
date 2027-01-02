// Copyright (c) 2026 Ben Gordon (Benji, @benjix). MIT license. https://github.com/benjilx/cli-kit
// Play snake while the install runs: everything the command installs is the snake's food, and the arrow keys steer.
// Try it:     node snake.js                      a sample install
// Use it:     node snake.js npm install          (or: cli-kit snake npm install)
// In code:    const { snakeRun } = require('./snake.js'); const { code, eaten } = await snakeRun(['npm', 'install'])
//
// With npm it asks npm to say which packages it fetches, so each food has a package's name. Those extra lines are not shown afterward.
// With any other command, each line it prints is a food. What the command printed is held back and shown when it ends, with its exit code passed on.
// The pieces, as plain functions that only make text:
//   snakeStart(width, height)            a new board
//   snakeStep(state, name, steer)        one move; name is the food waiting to come in, if any; steer is 0 right, 1 down, 2 left, 3 up.
//                                        Leave steer out and the snake finds its own way. Gives back true when it ate
//   snake(state, { label, right, hint, color }) the board as lines of text
// Steering, the edges wrap around. Running into yourself costs your length, never the install.
// With no keyboard (a script, a pipe) or with --auto, the snake plays itself.
(function () {
  'use strict';
  const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]], FOODS = [81, 255, 39, 44, 177, 105, 220, 214, 203, 204];
  const key = (x, y) => x + ',' + y;

  function snakeStart(width = 20, height = 10, seed = 7) {
    const w = Math.max(6, Math.floor(width)), h = Math.max(4, Math.floor(height)), y = h >> 1;
    return { w, h, body: [[4, y], [3, y], [2, y]], dir: 0, grow: 0, food: null, foods: 0, eaten: 0, crashes: 0, hurt: 0, seed };
  }

  // one move. If there is no food on the board and a name is waiting, the food comes in first
  function snakeStep(s, name, steer) {
    if (!s.food && name) {
      const taken = new Set(s.body.map(([x, y]) => key(x, y))), free = [];
      for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) if (!taken.has(key(x, y))) free.push([x, y]);
      if (free.length) { s.seed = (s.seed * 48271) % 2147483647; const [x, y] = free[s.seed % free.length]; s.food = { x, y, name: String(name), n: s.foods++ }; }
    }
    const blocked = new Set((s.grow ? s.body : s.body.slice(0, -1)).map(([x, y]) => key(x, y))), [hx, hy] = s.body[0];
    const open = (x, y) => x >= 0 && y >= 0 && x < s.w && y < s.h && !blocked.has(key(x, y));
    if (s.hurt) s.hurt--;
    if (steer === 0 || steer === 1 || steer === 2 || steer === 3) { // steered: the edges wrap, and running into yourself costs your length
      const d = (steer + 2) % 4 === s.dir ? s.dir : steer, nx = (hx + DIRS[d][0] + s.w) % s.w, ny = (hy + DIRS[d][1] + s.h) % s.h;
      s.dir = d;
      if (blocked.has(key(nx, ny))) { s.body.length = Math.min(3, s.body.length); s.grow = 0; s.crashes++; s.hurt = 5; return false; }
      s.body.unshift([nx, ny]);
      let ate = false;
      if (s.food && nx === s.food.x && ny === s.food.y) { ate = true; s.food = null; s.eaten++; if (s.body.length < s.w * s.h / 3) s.grow++; }
      if (s.grow) s.grow--; else s.body.pop();
      return ate;
    }
    let go = -1;
    if (s.food) { // the shortest way there, around its own body
      const from = new Map([[key(hx, hy), -1]]), q = [[hx, hy, -1]];
      for (let i = 0; i < q.length && go < 0; i++) { const [x, y, first] = q[i];
        for (let d = 0; d < 4; d++) { const nx = x + DIRS[d][0], ny = y + DIRS[d][1], k = key(nx, ny); if (!open(nx, ny) || from.has(k)) continue; const f = first < 0 ? d : first; from.set(k, f); if (nx === s.food.x && ny === s.food.y) { go = f; break; } q.push([nx, ny, f]); } }
    }
    if (go < 0) for (const d of [s.dir, (s.dir + 1) % 4, (s.dir + 3) % 4]) if (open(hx + DIRS[d][0], hy + DIRS[d][1])) { go = d; break; }
    if (go < 0) return false; // boxed in: wait for the tail to move
    s.dir = go; s.body.unshift([hx + DIRS[go][0], hy + DIRS[go][1]]);
    let ate = false;
    if (s.food && s.body[0][0] === s.food.x && s.body[0][1] === s.food.y) { ate = true; s.food = null; s.eaten++; if (s.body.length < s.w * s.h / 3) s.grow++; }
    if (s.grow) s.grow--; else s.body.pop();
    return ate;
  }

  // the board as lines: a line of words on top, then the box
  function snake(s, { label = '', right = '', hint = '', color = true } = {}) {
    const W = s.w * 2, body = new Set(s.body.map(([x, y]) => key(x, y))), head = key(s.body[0][0], s.body[0][1]);
    const tone = (t, c) => (color ? `\x1b[${c}m${t}\x1b[0m` : t), f = s.food, fc = f ? `38;5;${FOODS[f.n % FOODS.length]}` : '';
    const name = f ? f.name : '', room = W + 2 - right.length - label.length - (f ? 4 : 1), shown = name.length > room ? name.slice(0, Math.max(0, room - 1)) + '…' : name;
    const left = label + (f ? ' ' + tone('■', fc) + ' ' + shown : ''), used = label.length + (f ? 3 + shown.length : 0);
    const lines = [(color && label ? `\x1b[2m${label}\x1b[0m` + left.slice(label.length) : left) + ' '.repeat(Math.max(1, W + 2 - used - right.length)) + tone(right, 2), tone('╭' + '─'.repeat(W) + '╮', 2)];
    for (let y = 0; y < s.h; y++) { let row = '';
      for (let x = 0; x < s.w; x++) { const k = key(x, y); row += k === head ? tone(color ? '██' : '▓▓', s.hurt ? 91 : 92) : body.has(k) ? tone('██', 32) : f && f.x === x && f.y === y ? tone(color ? '▐▌' : '<>', fc) : tone('· ', 2); }
      lines.push(tone('│', 2) + row + tone('│', 2)); }
    lines.push(tone('╰' + '─'.repeat(W) + '╯', 2));
    if (hint) lines.push(tone(hint, 2));
    return lines;
  }

  // the name of what a line is about: a package from the npm registry, the thing after "Collecting" or "Downloading", else its first real word
  const STOP = new Set(['npm', 'http', 'fetch', 'get', 'post', 'warn', 'info', 'error', 'the', 'and', 'for', 'with', 'from', 'added', 'done', 'using']);
  function nameOf(line) {
    const text = String(line).replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '');
    let m = /registry\.[\w.-]+\/((?:@|%40)[\w.-]+(?:\/|%2[fF])[\w.-]+|[\w.-]+)/.exec(text);
    if (m) return m[1][0] === '-' ? null : { name: decodeURIComponent(m[1]).slice(0, 24), pkg: true };
    m = /^\s*(?:Collecting|Downloading|Installing|Compiling|Fetching|Unpacking|Building|Resolving)\s+([^\s(]+)/.exec(text);
    if (m) return { name: m[1].replace(/[=<>~!].*$/, '').slice(0, 24), pkg: true };
    for (const w of text.split(/\s+/)) { const c = w.replace(/^[^A-Za-z@]+|[^A-Za-z0-9]+$/g, ''); if (c.length >= 2 && !STOP.has(c.toLowerCase())) return { name: c.slice(0, 24), pkg: false }; }
    return null;
  }

  const took = s => (s < 60 ? Math.round(s) + 's' : Math.floor(s / 60) + 'm ' + Math.round(s % 60) + 's');
  const summary = (name, seconds, code, r, color) => { const t = (s, c) => (color ? `\x1b[${c}m${s}\x1b[0m` : s);
    return code ? t('✖ ', 31) + name + t(`  failed after ${took(seconds)}, exit ${code}`, 2) : t('✔ ', 32) + name + t(`  done in ${took(seconds)}` + (r && r.seen ? `  ·  ate ${r.eaten} of ${r.seen} ${r.pkg ? (r.seen === 1 ? 'package' : 'packages') : (r.seen === 1 ? 'line' : 'lines')}` : ''), 2); };

  // the game on the screen: feed(line) hands it what the command printed, end() gives a moment for the last bite and clears the board
  const KEYS = { '\x1b[C': 0, '\x1bOC': 0, d: 0, l: 0, '\x1b[B': 1, '\x1bOB': 1, s: 1, j: 1, '\x1b[D': 2, '\x1bOD': 2, a: 2, h: 2, '\x1b[A': 3, '\x1bOA': 3, w: 3, k: 3 };
  function game({ out, input, label, color, auto, onQuit }) { throw Error('Unavailable in Eve'); }

  // runs the command with the snake on the screen until it ends: gives back { code, seconds, output, eaten, seen }
  function snakeRun(cmd, { out = process.stderr, show = process.stdout, input = process.stdin, auto = false } = {}) { throw Error('Unavailable in Eve'); }

  const SAMPLE = ['react', 'next', 'typescript', 'tailwindcss', 'zod', 'eslint', 'lodash', 'date-fns', 'sharp', 'swc'];
  async function main(args = process.argv.slice(2)) { throw Error('Unavailable in Eve'); }

  module.exports = { snake, snakeStart, snakeStep, snakeRun, nameOf, main };

})();
