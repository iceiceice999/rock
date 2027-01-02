// Copyright (c) 2026 Ben Gordon (Benji, @benjix). MIT license. https://github.com/benjilx/cli-kit
// A question card for agents: the agent asks, you pick one of its choices, or type something else.
// Use it:    cli-kit ask "Which sign-in should I add?" "Email and password" "Google"      prints your answer
// In code:   const { askRun } = require('./ask.js'); const answer = await askRun({ question: 'Which sign-in should I add?', options: ['Email and password', 'Google'] })
// Only text: const { ask } = require('./ask.js'); const lines = ask({ question, options, at: 2, text: 'magic link' })
//
// Up and down move and Enter chooses. On the last row, "Something else", you type your own answer. Esc leaves with nothing.
(function () {
  const OTHER = 'Something else';
  // the question on as many lines as it needs
  function wrap(s, n) { const out = []; let line = ''; for (const w of String(s).split(' ').filter(Boolean)) { const word = [...w].slice(0, n).join(''); if (line && [...line].length + 1 + [...word].length > n) { out.push(line); line = word; } else line = line ? line + ' ' + word : word; } if (line || !out.length) out.push(line); return out; }
  const cut = (s, n) => { const a = [...String(s)]; return a.length > n ? a.slice(0, Math.max(0, n - 1)).join('') + '…' : a.join(''); };

  // the picture as rows of [text, tone]: 0 is plain, 1 is dim, 'green' is green
  function pieces({ question = '', options = [], at = 0, text = '', width = 41 } = {}) {
    const W = Math.max(30, Math.floor(width)), inner = W - 2, n = options.length, sel = Math.max(0, Math.min(n, Math.floor(at))), rows = [];
    const line = parts => { const used = parts.reduce((a, p) => a + [...p[0]].length, 0); return [['│ ', 1], ...parts, [' '.repeat(Math.max(0, inner - 1 - used)) + '│', 1]]; };
    rows.push([['╭─ ', 1], ['Question', 0], [' ' + '─'.repeat(inner - 11) + '╮', 1]]);
    for (const l of wrap(question, inner - 2)) rows.push(line([[l, 0]]));
    rows.push(line([]));
    options.forEach((o, i) => rows.push(line(i === sel ? [['❯ ', 'green'], [cut(o, inner - 4), 0]] : [['  ' + cut(o, inner - 4), 1]])));
    const typed = [...String(text)].slice(-(inner - 5)).join('');
    rows.push(line(sel !== n ? [['  ' + OTHER, 1]] : typed ? [['❯ ', 'green'], [typed + '█', 0]] : [['❯ ', 'green'], ['█', 0], ['Type your answer', 1]]));
    rows.push([['╰' + '─'.repeat(inner) + '╯', 1]]);
    return rows;
  }

  const CODE = { 1: ['\x1b[2m', '\x1b[22m'], green: ['\x1b[32m', '\x1b[39m'] };
  const paint = (rows, color) => rows.map(row => row.map(([s, tone]) => (!color || !tone ? s : CODE[tone][0] + s + CODE[tone][1])).join(''));
  // the picture as lines of text, ready to print
  function ask(state = {}) { return paint(pieces(state), state.color !== false); }

  // the keyboard and the screen of the terminal itself, even when stdin and stdout are pipes
  function terminal() { throw Error('Unavailable in Eve'); }

  // shows the card and waits: gives back the answer, or null if you left or there is nobody to ask
  function askRun({ question = '', options = [] } = {}) { throw Error('Unavailable in Eve'); }

  async function main(args = process.argv.slice(2)) { throw Error('Unavailable in Eve'); }

  const api = { ask, askPieces: pieces, askRun, main };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api;  }
  if (typeof window !== 'undefined') window.askPieces = pieces;
})();
