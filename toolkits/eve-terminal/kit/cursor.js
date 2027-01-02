// Copyright (c) 2026 Ben Gordon (Benji, @benjix). MIT license. https://github.com/benjilx/cli-kit
// The cursor is the loader: while a command runs, the cursor itself rounds into a ring and turns, then lands as a check.
//   cli-kit cursor npm run build     run a command with it. Its output prints as usual, and its exit code is passed on
//   cli-kit cursor                   a three second sample
// The pieces, as plain functions that only make text:
//   cursor(seconds)                              the one character to show, this long after Enter
//   cursorDone(code, seconds, { color })         the line it lands on: ✔ done in 3s, or ✘ failed after 3s, exit 1
(function () {
  'use strict';
  const MORPH = ['█', '▆', '■', '●'], RING = ['◐', '◓', '◑', '◒'], TICK = 0.1;

  // a block, shrinking to a dot, then a ring that turns
  function cursor(seconds) { const i = Math.max(0, Math.floor(seconds / TICK + 1e-9)); return i < MORPH.length ? MORPH[i] : RING[(i - MORPH.length) % RING.length]; }

  const took = s => (s < 0.95 ? Math.max(1, Math.floor(s * 10 + 0.5)) / 10 + 's' : s < 59.5 ? Math.floor(s + 0.5) + 's' : Math.floor((s + 0.5) / 60) + 'm ' + (Math.floor(s + 0.5) % 60) + 's');
  function cursorDone(code, seconds, { color = true } = {}) {
    const ok = code === 0, mark = ok ? '✔' : '✘', text = ok ? 'done in ' + took(seconds) : 'failed after ' + took(seconds) + ', exit ' + code;
    return color ? `\x1b[${ok ? 32 : 31}m${mark}\x1b[0m ${text}` : mark + ' ' + text;
  }

  // runs the command with the cursor as its loader. Gives back { code, seconds }
  function cursorRun(cmd, { ui = process.stderr, out = process.stdout, err = process.stderr, sample = 0 } = {}) { throw Error('Unavailable in Eve'); }

  async function main(args = process.argv.slice(2)) { throw Error('Unavailable in Eve'); }

  module.exports = { cursor, cursorDone, cursorRun, main };

})();
