// Copyright (c) 2026 Ben Gordon (Benji, @benjix). MIT license. https://github.com/benjilx/cli-kit
// A permission card for agents: the agent wants to do something, and you choose Allow once, Always allow, or No.
// Use it:    cli-kit allow git push origin main          prints once, always, or no; the exit code is 0 for a yes and 1 for a no
// In code:   const { allowRun } = require('./allow.js'); const answer = await allowRun({ who: 'agent', what: 'run a command', detail: 'git push origin main' })
// Only text: const { allow } = require('./allow.js'); const lines = allow({ who: 'agent', what: 'run a command', detail: 'git push origin main', at: 0 })
//
// Up and down move, Enter chooses, and y, a, and n choose straight away. Esc is a no.
// Remembering an "always" is yours to do: this only asks.
(function () {
  const CHOICES = [['once', 'Allow once'], ['always', 'Always allow'], ['no', 'No']];
  const cut = (s, n) => { const a = [...String(s)]; return a.length > n ? a.slice(0, Math.max(0, n - 1)).join('') + '…' : a.join(''); };

  // the picture as rows of [text, tone]: 0 is plain, 1 is dim, 'green' is green
  function pieces({ who = 'agent', what = 'run a command', detail = '', at = 0, width = 41 } = {}) {
    const W = Math.max(30, Math.floor(width)), inner = W - 2, sel = Math.max(0, Math.min(2, Math.floor(at))), rows = [];
    const line = parts => { const used = parts.reduce((a, p) => a + [...p[0]].length, 0); return [['│ ', 1], ...parts, [' '.repeat(Math.max(0, inner - 1 - used)) + '│', 1]]; };
    rows.push([['╭─ ', 1], ['Permission', 0], [' ' + '─'.repeat(inner - 13) + '╮', 1]]);
    rows.push(line([[cut(who + ' wants to ' + what, inner - 2), 0]]));
    rows.push(line([]));
    rows.push(line([['  ' + cut(detail, inner - 4), 0]]));
    rows.push(line([]));
    CHOICES.forEach(([, label], i) => rows.push(line(i === sel ? [['❯ ', 'green'], [label, 0]] : [['  ' + label, 1]])));
    rows.push([['╰' + '─'.repeat(inner) + '╯', 1]]);
    return rows;
  }

  const CODE = { 1: ['\x1b[2m', '\x1b[22m'], green: ['\x1b[32m', '\x1b[39m'] };
  const paint = (rows, color) => rows.map(row => row.map(([s, tone]) => (!color || !tone ? s : CODE[tone][0] + s + CODE[tone][1])).join(''));
  // the picture as lines of text, ready to print
  function allow(state = {}) { return paint(pieces(state), state.color !== false); }

  // the keyboard and the screen of the terminal itself, even when stdin and stdout are pipes
  function terminal() { throw Error('Unavailable in Eve'); }

  // shows the card and waits: gives back 'once', 'always', or 'no'
  function allowRun({ who = 'agent', what = 'run a command', detail = '' } = {}) { throw Error('Unavailable in Eve'); }

  async function main(args = process.argv.slice(2)) { throw Error('Unavailable in Eve'); }

  const api = { allow, allowPieces: pieces, allowRun, main, CHOICES };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api;  }
  if (typeof window !== 'undefined') window.allowPieces = pieces;
})();
