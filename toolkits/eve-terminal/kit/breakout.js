// Copyright (c) 2026 Ben Gordon (Benji, @benjix). MIT license. https://github.com/benjilx/cli-kit
// Play breakout while your tests run: every test file the command names becomes a brick, and the arrow keys move the paddle.
// Try it:     node breakout.js                   a sample test run
// Use it:     node breakout.js npm test          (or: cli-kit breakout npm test)
// In code:    const { breakoutRun } = require('./breakout.js'); const { code, broke } = await breakoutRun(['npm', 'test'])
//
// With a test runner, each test file it names is a brick. With any other command, each line it prints is a brick.
// What the command printed is held back and shown when it ends, with its exit code passed on.
// Missing the ball costs nothing: it comes back on the paddle. With no keyboard (a script, a pipe) or with --auto, the paddle plays itself.
// The pieces, as plain functions that only make text:
//   breakoutStart()                       a new board
//   breakoutAdd(state, name)              a new brick with this name; false when the wall is full
//   breakoutStep(state, move)             one tick; move is -1 left, 1 right, 0 stay. Leave it out and the paddle plays itself. Gives back how many bricks broke
//   breakout(state, { label, right, hint, color }) the board as lines of text
(function () {
  'use strict';
  const W = 41, H = 12, BW = 9, PER = 4, ROWS = 5, PW = 9, MID = 4, ROWC = [33, 135, 37, 208, 205];
  const slotX = i => (i % PER) * (BW + 1) + 1, slotY = i => Math.floor(i / PER);

  function breakoutStart() { return { w: W, h: H, bricks: new Array(PER * ROWS).fill(null), paddle: (W - PW) / 2, x: (W - 1) / 2, y: H - 2, dx: 1, dy: -1, wait: 6, broke: 0, misses: 0, hits: 0, since: 0, flash: null }; }

  function breakoutAdd(s, name) { const i = s.bricks.indexOf(null); if (i < 0) return false; s.bricks[i] = String(name); return true; }

  const brickAt = (s, x, y) => { if (y < 0 || y >= ROWS) return -1; const col = Math.floor((x - 1) / (BW + 1)); if (x < 1 || col >= PER || (x - 1) % (BW + 1) >= BW) return -1; const i = y * PER + col; return s.bricks[i] ? i : -1; };

  function breakoutStep(s, move) {
    if (s.flash && --s.flash.n <= 0) s.flash = null;
    if (move === undefined) { let t = -1; for (let i = s.bricks.length - 1; i >= 0; i--) if (s.bricks[i]) { t = i; break; } // aim at the lowest brick left
      const far = t < 0 ? 0 : slotX(t) + MID - s.x, want = s.x - (s.since > 60 ? [1, 8, 3, 5][s.hits % 4] : far < -8 ? 1 : far < 0 ? 3 : far <= 8 ? 5 : 8); move = want < s.paddle - 1 ? -1 : want > s.paddle + 1 ? 1 : 0; } // plays itself: follow the ball, landing it on the part of the paddle that sends it at a brick
    s.since++;
    s.paddle = Math.max(0, Math.min(W - PW, s.paddle + move * 3));
    if (s.wait) { s.wait--; s.x = s.paddle + MID; s.y = H - 2; return 0; } // the ball rests on the paddle
    let broke = 0;
    const hit = i => { s.flash = { i, n: 2, name: s.bricks[i] }; s.bricks[i] = null; s.broke++; s.since = 0; broke++; };
    for (let k = 0, n = Math.abs(s.dx), sx = s.dx > 0 ? 1 : -1; k < n; k++) {
      const nx = s.x + sx; if (nx < 0 || nx >= W) { s.dx = -s.dx; break; }
      const b = brickAt(s, nx, s.y); if (b >= 0) { hit(b); s.dx = -s.dx; break; }
      s.x = nx;
    }
    const ny = s.y + s.dy;
    if (ny < 0) s.dy = 1;
    else if (brickAt(s, s.x, ny) >= 0) { hit(brickAt(s, s.x, ny)); s.dy = -s.dy; }
    else if (ny === H - 1) {
      const off = s.x - s.paddle;
      if (off >= -1 && off <= PW) { s.dy = -1; s.hits++; s.dx = s.since > 150 ? [-2, 1, -1, 2][s.hits % 4] : off < 2 ? -2 : off < 5 ? -1 : off < 7 ? 1 : 2; } // where it lands on the paddle sets the angle; a ball going in circles gets a new one
      else { s.misses++; s.wait = 8; s.dy = -1; s.dx = s.dx > 0 ? 1 : -1; s.x = s.paddle + MID; s.y = H - 2; }
    } else s.y = ny;
    return broke;
  }

  function breakout(s, { label = '', right = '', hint = '', color = true } = {}) {
    const tone = (t, c) => (color ? `\x1b[${c}m${t}\x1b[0m` : t);
    const lines = [tone(label, 2) + ' '.repeat(Math.max(1, W + 2 - label.length - right.length)) + tone(right, 2), tone('╭' + '─'.repeat(W) + '╮', 2)];
    for (let y = 0; y < H; y++) { let row = '';
      for (let x = 0; x < W;) {
        if (y < ROWS && x >= 1 && (x - 1) % (BW + 1) === 0 && Math.floor((x - 1) / (BW + 1)) < PER) { const i = y * PER + Math.floor((x - 1) / (BW + 1)), name = s.bricks[i], gone = s.flash && s.flash.i === i;
          if (name || gone) { const t = (name || s.flash.name).slice(0, BW - 2), pad = BW - t.length, text = ' '.repeat(pad >> 1) + t + ' '.repeat(pad - (pad >> 1));
            row += color ? (gone ? `\x1b[30;47m${text}\x1b[0m` : `\x1b[97;48;5;${ROWC[y]}m${text}\x1b[0m`) : '[' + text.slice(1, -1) + ']'; x += BW; continue; } }
        if (x === s.x && y === s.y) row += tone('●', 97);
        else if (y === H - 1 && x >= s.paddle && x < s.paddle + PW) row += tone('▀', 97);
        else row += ' ';
        x++; }
      lines.push(tone('│', 2) + row + tone('│', 2)); }
    lines.push(tone('╰' + '─'.repeat(W) + '╯', 2));
    if (hint) lines.push(tone(hint, 2));
    return lines;
  }

  // the name of what a line is about: a test file, else its first real word
  const STOP = new Set(['npm', 'run', 'test', 'tests', 'pass', 'fail', 'ok', 'the', 'and', 'for', 'with', 'from', 'running', 'done', 'using', 'ran']);
  function nameOf(line) {
    const text = String(line).replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '');
    let m = /([\w-]+)[._-](?:test|spec)\.[a-z]+/.exec(text) || /(?:^|[\/\s])test_(\w+)\.py/.exec(text) || /(?:^|[\/\s])(\w+)_test\.(?:go|py|rb|dart)/.exec(text) || /^test (?:[\w:]+::)?(\w+) \.\.\. /.exec(text);
    if (m) return { name: m[1].slice(0, 24), test: true };
    for (const w of text.split(/\s+/)) { const c = w.replace(/^[^A-Za-z@]+|[^A-Za-z0-9]+$/g, ''); if (c.length >= 2 && !STOP.has(c.toLowerCase())) return { name: c.slice(0, 24), test: false }; }
    return null;
  }

  const took = s => (s < 60 ? Math.round(s) + 's' : Math.floor(s / 60) + 'm ' + Math.round(s % 60) + 's');
  const summary = (name, seconds, code, r, color) => { const t = (s, c) => (color ? `\x1b[${c}m${s}\x1b[0m` : s);
    const tail = r && r.seen ? `  ·  broke ${r.broke} of ${r.seen} ${r.test ? (r.seen === 1 ? 'test' : 'tests') : (r.seen === 1 ? 'line' : 'lines')}` : '';
    return code ? t('✖ ', 31) + name + t(`  failed after ${took(seconds)}, exit ${code}` + tail, 2) : t('✔ ', 32) + name + t(`  done in ${took(seconds)}` + tail, 2); };

  // the game on the screen: feed(line) hands it what the command printed, end() gives a moment to clear the wall and takes the board away
  const KEYS = { '\x1b[C': 1, '\x1bOC': 1, d: 1, l: 1, '\x1b[D': -1, '\x1bOD': -1, a: -1, h: -1 };
  function game({ out, input, label, color, auto, onQuit }) { throw Error('Unavailable in Eve'); }

  // runs the command with the game on the screen until it ends: gives back { code, seconds, output, broke, seen }
  function breakoutRun(cmd, { out = process.stderr, show = process.stdout, input = process.stdin, auto = false } = {}) { throw Error('Unavailable in Eve'); }

  const SAMPLE = ['auth', 'cart', 'pay', 'user', 'api', 'mail', 'hooks', 'store', 'utils', 'routes', 'db', 'ui'];
  async function main(args = process.argv.slice(2)) { throw Error('Unavailable in Eve'); }

  module.exports = { breakout, breakoutStart, breakoutAdd, breakoutStep, breakoutRun, nameOf, main };

})();
