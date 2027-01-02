// Copyright (c) 2026 Ben Gordon (Benji, @benjix). MIT license. https://github.com/benjilx/cli-kit
// Thinking that folds: an agent's thinking streams in as dim text, a few lines at a time, then folds into one line, "Thought for 6s".
// Use it:    cli-kit think                    plays a sample
//            cat notes.txt | cli-kit think -  streams your own text, then folds it
// In code:   const { thinkLive } = require('./think.js'); const t = thinkLive(); t.write('The total is too high'); t.done()
// Only text: const { think } = require('./think.js'); const lines = think({ text, shown: 120, seconds: 3, ms: Date.now() })
//
// shown is how many characters have arrived (all of them when left out), lines is how many rows stay on the screen,
// and fold goes from 0, open, to 1, folded into the one line.
(function () {
  const FRAMES = ['◌', '○', '◎', '◉', '●', '◉', '◎', '○'], STEP = 120, SPEED = 50;
  const len = s => [...s].length;
  const took = s => { s = Math.max(0, Math.floor(s)); return s < 60 ? s + 's' : Math.floor(s / 60) + 'm ' + String(s % 60).padStart(2, '0') + 's'; };
  // the text as lines no wider than w, broken at spaces; a word wider than the line is cut
  function wrap(text, w) {
    const out = [];
    for (const para of String(text).split('\n')) {
      let line = '';
      for (let word of para.split(' ').filter(Boolean)) {
        while (len(word) > w) { if (line) { out.push(line); line = ''; } out.push([...word].slice(0, w).join('')); word = [...word].slice(w).join(''); }
        if (!line) line = word; else if (len(line) + 1 + len(word) <= w) line += ' ' + word; else { out.push(line); line = word; }
      }
      out.push(line);
    }
    while (out.length && !out[out.length - 1]) out.pop();
    return out;
  }
  // how many characters the text has once it is wrapped: what shown counts up to
  const size = (text, width = 41) => wrap(text, Math.max(8, Math.floor(width)) - 2).reduce((a, l) => a + len(l), 0);

  // the picture as rows of [text, tone]: 0 is plain, 1 is dim
  function pieces({ text = '', shown = null, seconds = 0, fold = 0, lines = 4, ms = 0, width = 41 } = {}) {
    const W = Math.max(8, Math.floor(width)), all = wrap(text, W - 2), time = took(seconds);
    if (fold >= 1) return [[['▶ Thought for ' + time, 1]]];
    let left = shown == null ? Infinity : Math.max(0, Math.floor(shown)); const got = [];
    for (const l of all) { if (left <= 0) break; const cs = [...l]; got.push(cs.slice(0, left).join('')); left -= cs.length; }
    const keep = Math.max(1, Math.floor(lines)), body = got.slice(-keep), rows = Math.ceil(body.length * (1 - Math.max(0, fold)));
    return [[[FRAMES[Math.floor(ms / STEP) % FRAMES.length], 0], [' Thinking', 0], ['  ' + time, 1]], ...body.slice(0, rows).map(l => [['│ ' + l, 1]])];
  }

  const paint = (rows, color) => rows.map(row => row.map(([s, tone]) => (!color || !tone ? s : '\x1b[2m' + s + '\x1b[22m')).join(''));
  // the picture as lines of text, ready to print
  function think(state = {}) { return paint(pieces(state), state.color !== false); }

  const SAMPLE = 'The total is too high at checkout. Tax is added in cart.js when an item goes in, and again in checkout.js when the order is placed. The tests expect tax once, at checkout. So the fix is to take it out of cart.js and keep the one in checkout.js. The cart test checks the old total, so that changes too.';
  // the sample t seconds in: the text arrives at 50 characters a second, then folds in 0.4 s
  function demo(t, width = 41) { const n = size(SAMPLE, width), end = n / SPEED; return { text: SAMPLE, shown: Math.min(n, Math.floor(t * SPEED)), seconds: Math.min(t, end), fold: Math.max(0, Math.min(1, (t - end - .3) / .4)), end: end + .7, width }; }

  // thinking that stays on the screen while it arrives: write(text) adds to it, done() folds it into one line
  function thinkLive({ out = process.stderr, lines = 4, width } = {}) { throw Error('Unavailable in Eve'); }

  function read() { throw Error('Unavailable in Eve'); }

  async function main(args = process.argv.slice(2)) { throw Error('Unavailable in Eve'); }

  const root = typeof window !== 'undefined' ? window : {};
  root.thinkPieces = pieces; root.thinkDemo = demo;
  if (typeof module !== 'undefined') {
    module.exports = { think, thinkPieces: pieces, thinkDemo: demo, thinkLive, thinkSize: size, main };

  }
})();
