// Copyright (c) 2026 Ben Gordon (Benji, @benjix). MIT license. https://github.com/benjilx/cli-kit
// A subagent tree: an agent and the agents it started, as a live tree. Each one has its own spinner, what it is doing, and its time.
// Use it:    cli-kit agents                   plays a sample run
// In code:   const { agentsLive } = require('./agents.js'); const tree = agentsLive({ title: 'Fix the checkout bug' })
//            tree.set([{ name: 'explore', state: 'run', detail: 'reading cart.js', seconds: 2 }]); tree.stop()
// Only text: const { agents } = require('./agents.js'); const lines = agents({ title, agents: [...], seconds: 12, ms: Date.now() })
//
// An agent is { name, state, detail, seconds, children }. state is 'run', 'done', 'fail', or 'wait'. children is a list of the same.
// column keeps the second column at least that far in, so it does not move when a longer name arrives.
(function () {
  const FRAMES = ['◌', '○', '◎', '◉', '●', '◉', '◎', '○'], STEP = 120;
  const len = s => [...s].length, cut = (s, w) => (len(s) <= w ? s : w < 1 ? '' : [...s].slice(0, w - 1).join('') + '…');
  // 4s, 59s, 2m 05s
  const took = s => { s = Math.max(0, Math.floor(s)); return s < 60 ? s + 's' : Math.floor(s / 60) + 'm ' + String(s % 60).padStart(2, '0') + 's'; };
  // the tree as a list of rows, top to bottom, each with the lines drawn in front of it
  const flat = (list, bars = [], out = []) => {
    list.forEach((a, i) => { const last = i === list.length - 1; out.push({ a, pre: bars.map(b => (b ? '│  ' : '   ')).join('') + (last ? '└─ ' : '├─ ') }); if (a.children && a.children.length) flat(a.children, [...bars, !last], out); });
    return out;
  };
  // the whole run: failed if one failed and nothing is still going, done when all are done
  const whole = rows => { const s = rows.map(r => r.a.state || 'run'); return s.some(x => x === 'fail') && !s.some(x => x === 'run' || x === 'wait') ? 'fail' : s.length && s.every(x => x === 'done') ? 'done' : 'run'; };
  const mark = (state, ms, i) => (state === 'done' ? ['✔', 'green'] : state === 'fail' ? ['✖', 'red'] : state === 'wait' ? ['·', 1] : [FRAMES[(Math.floor(ms / STEP) + i * 3) % FRAMES.length], 0]);

  // the picture as rows of [text, tone]: 0 is plain, 1 is dim, 'green' is green, 'red' is red
  function pieces({ title = 'Agents', agents = [], seconds = null, state = null, ms = 0, width = 41, column = 0 } = {}) {
    const W = Math.max(24, Math.floor(width)), list = flat(agents), time = a => (a.seconds == null || a.state === 'wait' ? '' : took(a.seconds));
    const top = seconds == null ? '' : took(seconds), timeW = Math.max(len(top), ...list.map(r => len(time(r.a)))), right = timeW ? timeW + 1 : 0;
    const col = Math.min(Math.max(column - 2, ...list.map(r => len(r.pre) + 2 + len(String(r.a.name || '')))) + 2, W - right - 4);
    const rows = [], head = cut(String(title), W - 2 - right);
    rows.push([mark(state || whole(list), ms, 0), [' ' + head, 0], [' '.repeat(W - 2 - len(head) - len(top)) + top, 1]]);
    list.forEach(({ a, pre }, i) => {
      const st = a.state || 'run', name = cut(String(a.name || ''), col - 2 - len(pre) - 2), t = time(a), room = W - col - right, detail = cut(String(a.detail == null ? (st === 'wait' ? 'waiting' : '') : a.detail), room);
      rows.push([[pre, 1], mark(st, ms, i + 1), [' ' + name, st === 'wait' ? 1 : 0], [' '.repeat(col - len(pre) - 2 - len(name)) + detail, 1], [' '.repeat(W - col - len(detail) - len(t)) + t, 1]]);
    });
    // nothing but spaces at the end of a row is left off
    return rows.map(row => { row = row.map(p => [...p]); while (row.length && !row[row.length - 1][0].trim()) row.pop(); if (row.length) row[row.length - 1][0] = row[row.length - 1][0].replace(/\s+$/, ''); return row.filter(p => p[0] !== ''); });
  }

  const CODE = { 1: ['\x1b[2m', '\x1b[22m'], green: ['\x1b[32m', '\x1b[39m'], red: ['\x1b[31m', '\x1b[39m'] };
  const paint = (rows, color) => rows.map(row => row.map(([s, tone]) => (!color || !tone ? s : CODE[tone][0] + s + CODE[tone][1])).join(''));
  // the picture as lines of text, ready to print
  function agents(state = {}) { return paint(pieces(state), state.color !== false); }

  // a sample run, t seconds in: four agents fix a bug one after another, and the tests start two of their own
  function demo(t) {
    const step = (name, from, to, doing, said, children) => {
      const a = { name };
      if (t < from) a.state = 'wait';
      else if (t < to) { a.state = 'run'; a.seconds = t - from; a.detail = typeof doing === 'function' ? doing(t - from) : doing; }
      else { a.state = 'done'; a.seconds = to - from; a.detail = said; }
      if (children && t >= from) a.children = children;
      return a;
    };
    return { title: 'Fix the checkout bug', seconds: Math.min(t, 9), column: 17, agents: [
      step('explore', 0, 2, s => (s < 1 ? 'reading cart.js' : 'reading checkout.js'), 'found the bug'),
      step('fix', 2, 4, 'editing checkout.js', '1 file changed'),
      step('tests', 4, 7, 'running 12 tests', '12 of 12 passed', [step('unit', 4.2, 5.2, 'running', '8 passed'), step('browser', 4.2, 6.2, 'running', '4 passed')]),
      step('review', 7, 9, 'reading the diff', 'looks good'),
    ] };
  }

  // a tree that stays on the screen and redraws as you change it: set(agents) updates it, stop() leaves the last picture
  function agentsLive({ title = 'Agents', out = process.stderr, width } = {}) { throw Error('Unavailable in Eve'); }

  function main() { throw Error('Unavailable in Eve'); }

  const root = typeof window !== 'undefined' ? window : {};
  root.agentsPieces = pieces; root.agentsDemo = demo;
  if (typeof module !== 'undefined') {
    module.exports = { agents, agentsPieces: pieces, agentsDemo: demo, agentsLive, main };

  }
})();
