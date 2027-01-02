// Copyright (c) 2026 Ben Gordon (Benji, @benjix). MIT license. https://github.com/benjilx/cli-kit
// Steps: runs your commands in order as a checklist. Each gets a tick and its time, and you only see the output of the one that failed.
// Use it:    cli-kit steps "npm install" "npm test" "npm run build"
// In code:   const { stepsRun } = require('./steps.js'); await stepsRun(['npm install', ['Check types', async () => { ... }]])
// Only text: const { steps } = require('./steps.js'); const lines = steps({ items: [{ name: 'npm install', state: 'done', seconds: 2.1 }, ...] })
//
// A step is a command to run in the shell, or [name, function]. It stops at the first one that fails and passes on its exit code.
(function () {
  const SPIN = '⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏';
  const cut = (s, n) => { const a = [...String(s)]; return a.length > n ? a.slice(0, Math.max(0, n - 1)).join('') + '…' : a.join(''); };
  const took = s => (Math.floor(Math.max(0, s) * 10 + 1e-6) / 10).toFixed(1) + 's';

  // the picture as rows of [text, tone]: 0 is plain, 1 is dim, 'green' and 'red' are colors
  // items is a list of { name, state, seconds }, and state is 'todo', 'run', 'done', or 'fail'
  function pieces({ items = [], tick = 0, width = 43 } = {}) {
    const W = Math.max(24, Math.floor(width)), room = W - 9, wide = Math.min(room, Math.max(0, ...items.map(s => [...String(s.name)].length))), rows = [];
    let total = 0, done = 0, failed = false;
    for (const s of items) {
      const name = cut(s.name, room), pad = ' '.repeat(wide - [...name].length), time = s.state === 'todo' ? '' : took(s.seconds || 0);
      if (s.state === 'done') { done++; total += s.seconds || 0; rows.push([['✔ ', 'green'], [name + pad, 0], [' '.repeat(7 - time.length) + time, 1]]); }
      else if (s.state === 'fail') { failed = true; total += s.seconds || 0; rows.push([['✖ ', 'red'], [name + pad, 0], [' '.repeat(7 - time.length) + time, 1]]); }
      else if (s.state === 'run') rows.push([[SPIN[tick % 10] + ' ', 0], [name + pad, 0], [' '.repeat(7 - time.length) + time, 1]]);
      else rows.push([['· ' + name, 1]]);
    }
    const n = items.length, word = n === 1 ? ' step' : ' steps';
    rows.push(failed ? [['Stopped at step ' + (done + 1) + ' of ' + n, 'red']] : done === n && n ? [[n + word + ' in ' + took(total), 1]] : [[done + ' of ' + n + word, 1]]);
    return rows;
  }

  const CODE = { 1: ['\x1b[2m', '\x1b[22m'], green: ['\x1b[32m', '\x1b[39m'], red: ['\x1b[31m', '\x1b[39m'] };
  const paint = (rows, color) => rows.map(row => row.map(([s, tone]) => (!color || !tone ? s : CODE[tone][0] + s + CODE[tone][1])).join(''));
  // the picture as lines of text, ready to print
  function steps(state = {}) { return paint(pieces(state), state.color !== false); }

  // runs one command in the shell and keeps what it printed
  const shell = cmd => { throw Error('Unavailable in Eve'); };

  // runs the steps in order: gives back { ok, code, failed, seconds }
  async function stepsRun(list, { out = process.stderr } = {}) { throw Error('Unavailable in Eve'); }

  async function main(args = process.argv.slice(2)) { throw Error('Unavailable in Eve'); }

  const api = { steps, stepsPieces: pieces, stepsRun, main };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api;  }
  if (typeof window !== 'undefined') window.stepsPieces = pieces;
})();
