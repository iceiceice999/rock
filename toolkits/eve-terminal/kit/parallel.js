// Copyright (c) 2026 Ben Gordon (Benji, @benjix). MIT license. https://github.com/benjilx/cli-kit
// Parallel bars: several progress bars at once, one for each thing that is running, finishing in any order.
// Use it:    cli-kit parallel "npm test" "npm run lint" "npm run build"      runs them all at once, with a row for each
//            cli-kit parallel --show "npm test" "npm run lint"            prints what each one printed, too
//            cli-kit parallel                 a sample: six checks run side by side, and finish in their own order
// In code:   const { parallelLive } = require('./parallel.js')
//            const bars = parallelLive(); const a = bars.add('lint'), b = bars.add('build')
//            a.set(0.4); b.done(); a.fail('no network'); bars.stop()
// Only text: const { parallel } = require('./parallel.js'); const lines = parallel({ tasks, seconds: 4 })
//
// A task is { name, state, done, note }. state is 'run', 'busy', 'done', 'fail', or 'wait'. done is how far along it is, from 0 to 1.
// 'busy' is for work that can't say how far along it is, like a shell command: a block slides back and forth until it ends.
// note is the words at the end of its row. Left out, it is the percent while it runs, and "waiting" before it starts.
(function () {
  const FRAMES = ['◌', '○', '◎', '◉', '●', '◉', '◎', '○'], PART = ' ▏▎▍▌▋▊▉';
  const len = s => [...s].length, cut = (s, w) => (len(s) <= w ? s : [...s].slice(0, Math.max(0, w - 1)).join('') + '…');
  const took = s => { s = Math.max(0, Math.floor(s)); return s < 60 ? s + 's' : Math.floor(s / 60) + 'm ' + String(s % 60).padStart(2, '0') + 's'; };
  const clamp = v => Math.min(1, Math.max(0, Number(v) || 0)), SEG = 4;
  // where the sliding block of a busy row is, in cells from the left of its bar: it goes there and back every 2.8 seconds, and each row is a little out of step
  const slide = (ms, i, bar) => { const phase = ((ms / 1400 + i * .23) % 2 + 2) % 2; return (phase < 1 ? phase : 2 - phase) * Math.max(0, bar - SEG); };

  // the bars as rows of [text, tone]: 0 is plain, 1 is dim, 'green' and 'red' are colors
  function pieces({ tasks = [], seconds = null, ms = 0, width = 41 } = {}) {
    const W = Math.max(24, Math.floor(width)), NOTE = 7, names = Math.min(14, W - 5 - NOTE, Math.max(4, ...tasks.map(t => len(String(t.name))))), BAR = W - 2 - names - 2 - 1 - NOTE;
    const rows = tasks.map((t, i) => {
      const state = t.state || 'run', f = state === 'done' ? 1 : clamp(t.done), eighths = Math.floor(f * BAR * 8 + 1e-9), full = Math.floor(eighths / 8), part = eighths % 8;
      const busy = state === 'busy', at = busy ? Math.floor(slide(ms, i, BAR) + .5) : 0;
      const bar = busy ? ' '.repeat(at) + '█'.repeat(Math.min(SEG, BAR)) : '█'.repeat(full) + (part ? PART[part] : ''), mark = state === 'done' ? ['✔ ', 'green'] : state === 'fail' ? ['✖ ', 'red'] : state === 'wait' ? ['· ', 1] : [FRAMES[(Math.floor(ms / 120) + i * 3) % FRAMES.length] + ' ', 0];
      const note = cut(t.note != null ? String(t.note) : state === 'wait' ? 'waiting' : state === 'fail' ? 'failed' : state === 'done' ? 'done' : busy ? '' : Math.floor(f * 100 + 1e-9) + '%', NOTE);
      return [mark, [cut(String(t.name), names).padEnd(names) + '  ', state === 'wait' ? 1 : 0], [bar, state === 'done' ? 'green' : state === 'fail' ? 'red' : busy ? 1 : 0], [' '.repeat(BAR - len(bar) + 1 + NOTE - len(note)), 0], [note, 1]];
    });
    if (seconds != null) { const n = tasks.filter(t => t.state === 'done').length, bad = tasks.filter(t => t.state === 'fail').length; rows.push([]); rows.push([[`${n} of ${tasks.length} done` + (bad ? `, ${bad} failed` : '') + '  ' + took(seconds), 1]]); }
    return rows;
  }

  const CODE = { 1: ['\x1b[2m', '\x1b[22m'], green: ['\x1b[32m', '\x1b[39m'], red: ['\x1b[31m', '\x1b[39m'] };
  const paint = (rows, color) => rows.map(row => row.map(([s, tone]) => (!color || !tone ? s : CODE[tone][0] + s + CODE[tone][1])).join(''));
  // the bars as lines of text, ready to print
  function parallel(state = {}) { return paint(pieces(state), state.color !== false); }

  // six checks on a project: when each starts, and how long it takes. They overlap, and the short ones finish first.
  const DEMO = [['lint', 0, 2.4], ['unit tests', .2, 5.6], ['types', .4, 3.4], ['format', 1.0, 1.6], ['build', 2.6, 3.6], ['docs', 3.0, 2.2]], DEMO_END = 6.2;
  // the sample t seconds in: what to hand to parallel()
  function parallelDemo(t) {
    return { seconds: Math.min(t, DEMO_END), ms: Math.round(t * 1000), tasks: DEMO.map(([name, start, dur]) => (t < start ? { name, state: 'wait' } : t >= start + dur ? { name, state: 'done', note: dur.toFixed(1) + 's' } : { name, state: 'run', done: (t - start) / dur })) };
  }

  // bars that stay on the screen and redraw as you change them: add(name) gives a task with set(done), done(note), and fail(note)
  function parallelLive({ out = process.stderr, width } = {}) { throw Error('Unavailable in Eve'); }

  // runs every command at once, with a row for each: gives back { code, results }, where a result is { cmd, code, seconds, output }
  function parallelRun(cmds, { out = process.stderr, show = process.stdout, always = false, width } = {}) { throw Error('Unavailable in Eve'); }

  async function main(args = process.argv.slice(2)) { throw Error('Unavailable in Eve'); }

  const root = typeof window !== 'undefined' ? window : {};
  root.parallelPieces = pieces; root.parallelDemo = parallelDemo; root.PARALLEL_END = DEMO_END; root.parallelSlide = slide; root.PARALLEL_SEG = SEG;
  if (typeof module !== 'undefined') {
    module.exports = { parallel, parallelPieces: pieces, parallelDemo, parallelLive, parallelRun, main };

  }
})();
