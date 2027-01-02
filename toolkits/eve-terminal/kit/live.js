// Copyright (c) 2026 Ben Gordon (Benji, @benjix). MIT license. https://github.com/benjilx/cli-kit
// Eight spinners that show what the job is doing. Each one reacts to something real instead of looping through frames:
//   radar       a line sweeps round a small scope, and every find leaves a dot that fades away
//   breath      one dot grows and shrinks at a calm breathing pace, for when all there is to do is wait
//   morse       one light blinks the name of the current step in real Morse code
//   orbit       a planet with one moon for every job running at once
//   metronome   an arm that swings faster the busier the job is
//   dice        dice tumble while the job works, and land on how many things it did
//   pulse       a heartbeat line that is flat while nothing answers, and beats each time something does
//   lock        a combination lock: one dial per step, spinning until that step is done
// Watch them:  node live.js          one of them:  node live.js radar
// Use one:     const { liveSpin } = require('./live.js'); const s = liveSpin('radar', 'src/'); s.found(); s.stop('3 found');
//
// live(name, t, opts) gives one line of text for time t in seconds. Leave t out and it is the clock.
//   radar       { found }         the times, in seconds, at which something was found
//   morse       { text }          the words to send, such as the name of the step
//   orbit       { jobs }          1 to 4. A number in between, such as 2.5, draws the moons part way through spreading out
//   metronome   { rate, phase }   rate is 0 to 1, how busy. phase is where the arm is: keep it with beat(phase, rate, dt), so a change of rate never makes the arm jump
//   dice        { value, done, count }   done is the time the job finished: the die slows for 0.6 seconds from then, and stops on value, 1 to 6. For several dice give count, and value as a list: they stop one after another
//   pulse       { beats }         the times, in seconds, at which something answered
//   lock        { steps, done, code }   steps is how many dials, done is how many have clicked into place, code is the digits they stop on
//   every one   { color }         true for full color, 256 for older terminals, false for none
// liveLines('radar', t, opts) is the radar two lines tall, with a rim. For the others it is the same one line.
// morseUnits('build') is what the light does, one number per unit of time: 1 is on, 0 is off.
//
// liveSpin(name, detail, opts) draws one on a real terminal until you stop it, and you feed it while it runs.
// opts are the ones above, and verb, width (43, the most characters the line may take), and tall: true for the two-line radar.
//   s.set({ rate: 0.8 })   s.set({ jobs: 3 })   s.set({ text: 'test', detail: 'step 2 of 4' })   s.found()
//   s.set({ value: 4, done: true })   then, a little over half a second later,   s.stop('4 files formatted')
(function () {
  'use strict';
  const out = process.stdout, TAU = Math.PI * 2, given = v => v !== undefined && v !== null, clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), turn = x => x - Math.floor(x);
  // the nearest whole number. A millionth of slack settles the exact halves, so every language rounds them the same way
  const rnd = x => Math.floor(Math.floor(x * 1e6 + .5) / 1e6 + .5);
  const mixc = (a, b, k) => a.map((v, i) => rnd(v + (b[i] - v) * k));
  const WHITE = [255, 255, 255], GREY = [110, 110, 112], GREEN = [48, 209, 88], PALE = [214, 255, 224], DEEP = [20, 70, 36];
  const BIT = [[1, 2, 4, 64], [8, 16, 32, 128]];
  // a sheet of braille dots, w characters wide and h lines tall. put(x, y, v) lights a dot, and v is how bright its character should be
  const sheet = (w, h = 1) => { const bits = new Array(w * h).fill(0), lit = new Array(w * h).fill(0);
    const put = (x, y, v = 1) => { if (x < 0 || y < 0 || x >= w * 2 || y >= h * 4) return; const i = (y >> 2) * w + (x >> 1); bits[i] |= BIT[x & 1][y & 3]; lit[i] = Math.max(lit[i], v); };
    // the lines, as cells: a cell is [character, its color, the color behind it], and a color is [r, g, b]
    const rows = colorOf => Array.from({ length: h }, (_, r) => Array.from({ length: w }, (_, c) => [String.fromCharCode(0x2800 + bits[r * w + c]), colorOf(lit[r * w + c], c), null]));
    return { put, rows }; };

  // radar: the twelve dots round the edge of two braille characters, clockwise from the top left
  const RING = [[0, 0], [1, 0], [2, 0], [3, 0], [3, 1], [3, 2], [3, 3], [2, 3], [1, 3], [0, 3], [0, 2], [0, 1]];
  const SWEEP = 1.6, FADE = 3, glow = v => (v >= .6 ? mixc(GREEN, PALE, (v - .6) / .4) : mixc(DEEP, GREEN, v / .6));
  const fresh = (found, t) => (found || []).filter(f => t - f >= 0 && t - f < FADE);
  // breath: the order the dots come on, from the middle out
  const SWELL = [[1, 1], [2, 2], [2, 1], [1, 2], [1, 0], [2, 3], [3, 1], [0, 2], [2, 0], [1, 3], [3, 2], [0, 1], [0, 0], [3, 3], [3, 0], [0, 3]];
  // morse: International Morse code. A dot is one unit on, a dash three, with one off between them, three between letters, seven between words
  const MORSE = { A: '.-', B: '-...', C: '-.-.', D: '-..', E: '.', F: '..-.', G: '--.', H: '....', I: '..', J: '.---', K: '-.-', L: '.-..', M: '--', N: '-.', O: '---', P: '.--.', Q: '--.-', R: '.-.', S: '...', T: '-', U: '..-', V: '...-', W: '.--', X: '-..-', Y: '-.--', Z: '--..',
    0: '-----', 1: '.----', 2: '..---', 3: '...--', 4: '....-', 5: '.....', 6: '-....', 7: '--...', 8: '---..', 9: '----.', '.': '.-.-.-', ',': '--..--', '?': '..--..', '/': '-..-.', '-': '-....-', '=': '-...-', '+': '.-.-.', ':': '---...', '@': '.--.-.' };
  const UNIT = .09;
  // for every unit of time: is the light on, which letter is being sent, and how many of its dots and dashes have started
  const plan = text => { const units = [], code = [], sent = [];
    const words = String(text).toUpperCase().split(/\s+/).map(w => [...w].filter(ch => MORSE[ch])).filter(w => w.length);
    for (const w of words) w.forEach((ch, at) => { const m = MORSE[ch];
      for (let i = 0; i < m.length; i++) { const add = (on, n) => { for (; n > 0; n--) { units.push(on); code.push(m); sent.push(i + 1); } };
        add(1, m[i] === '-' ? 3 : 1); add(0, i < m.length - 1 ? 1 : at < w.length - 1 ? 3 : 7); } });
    return { units, code, sent }; };
  const morseUnits = text => plan(text).units;
  // metronome: one swing, from one side to the other, takes 1.6 seconds when idle and half a second when flat out
  // beat moves the arm on by dt seconds. phase counts swings: 0 is the middle, 0.5 is hard right, 1 the middle again, 1.5 hard left, and 2 is 0
  const beat = (phase, rate, dt) => { const p = phase + dt / (1.6 - 1.1 * clamp(rate)); return p - 2 * Math.floor(p / 2); };
  // dice: a face for every tumble, 0 to 5, never the same twice in a row. The even ones are picked freely, and each odd one keeps clear of both its neighbours.
  // Counted back from the stop, the first is the face it lands on and the third is never that face, so the number is new when it lands
  const FACES = '⚀⚁⚂⚃⚄⚅', FLIP = .09, SLOW = .6, mash = (k, a, b) => { const x = ((k % 65521) * a + b) % 65521; return x * x % 65521 >> 3; };
  const tumble = k => { const even = m => (m > 1 ? mash(m, 3571, 1237) % 6 : m * 3); if (k % 2 === 0) return even(k / 2);
    const a = even((k - 1) / 2), b = even((k + 1) / 2), rest = [0, 1, 2, 3, 4, 5].filter(f => f !== a && f !== b); return rest[mash(k, 2749, 811) % rest.length]; };

  const DRAW = {
    // a hand turns round a scope two characters wide, and each find stays on the rim where the hand was, fading out
    radar(t, o) { const at = s => (1 + Math.floor(turn(s / SWEEP) * 12)) % 12, s = sheet(2), [x, y] = RING[at(t)];
      s.put(x, y, .6); s.put(clamp(x, 1, 2), clamp(y, 1, 2), .6);
      for (const f of fresh(o.found, t)) s.put(RING[at(f)][0], RING[at(f)][1], 1 - (t - f) / FADE);
      return s.rows(glow)[0]; },
    // four seconds in, four seconds out, through sixteen sizes
    breath(t) { const e = .5 - .5 * Math.cos(TAU * turn(t / 8)), n = 1 + rnd(15 * e), s = sheet(2), c = mixc([64, 120, 200], [140, 196, 255], e);
      for (let i = 0; i < n; i++) s.put(SWELL[i][0], SWELL[i][1]);
      return s.rows(() => c)[0]; },
    // the light, then the dots and dashes of the letter it is sending, so anyone can check it. There is room for four, the most a letter has, and for more when the text has digits or signs
    morse(t, o) { const p = plan(given(o.text) ? o.text : 'wait'), n = p.units.length, i = n ? Math.floor(Math.max(0, t) / UNIT) % n : 0, on = n > 0 && p.units[i] === 1;
      const wide = p.code.reduce((w, m) => Math.max(w, m.length), 4), cells = [on ? ['●', [255, 214, 102], null] : ['·', GREY, null], [' ', null, null]];
      for (let k = 0; k < wide; k++) cells.push(n && k < p.sent[i] ? [p.code[i][k] === '-' ? '–' : '·', on && k === p.sent[i] - 1 ? WHITE : [150, 150, 152], null] : [' ', null, null]);
      return cells; },
    // the orbit is seen a little from above: a moon crosses low in front of the planet and comes back behind it, out of sight
    orbit(t, o) { const jobs = clamp(given(o.jobs) ? o.jobs : 1, 1, 4), n = Math.ceil(jobs - 1e-9), s = sheet(4);
      for (const [x, y] of [[3, 1], [4, 1], [3, 2], [4, 2]]) s.put(x, y);
      for (let k = 0; k < n; k++) { const a = TAU * turn(t / 2 + k / jobs); s.put(rnd(3.5 + 3.5 * Math.cos(a)), rnd(1.75 + 1.25 * Math.sin(a))); }
      return s.rows((v, c) => (c === 1 || c === 2 ? [255, 159, 10] : [200, 204, 214]))[0]; },
    // the arm is a line of dots from the pivot at the bottom of the middle character to a tip that swings fourteen dots wide
    metronome(t, o) { const rate = clamp(o.rate || 0), tip = Math.sin(Math.PI * (given(o.phase) ? o.phase : beat(0, rate, Math.max(0, t)))), s = sheet(7), c = mixc([196, 196, 202], [255, 159, 10], rate);
      s.put(6, 3); s.put(7, 3);
      for (let i = 0; i <= 26; i++) s.put(rnd(6.5 + 6.5 * tip * i / 26), rnd(3 - 3 * i / 26));
      return s.rows(() => c)[0]; },
    // the tumbles left before it stops shrink with the square of the time left, so it slows evenly to a stop
    dice(t, o) { const vals = (Array.isArray(o.value) ? o.value : [given(o.value) ? o.value : 1]).map(v => clamp(Math.floor(v), 1, 6)), count = clamp(Math.floor(given(o.count) ? o.count : vals.length), 1, 6), cells = [];
      for (let d = 0; d < count; d++) { const value = vals[d % vals.length]; let face = tumble(1 + Math.floor(Math.max(0, t) / FLIP) + 7 * d), still = false;
        if (given(o.done)) { const left = o.done + .15 * d + SLOW - t, k = left <= 0 ? 0 : left < SLOW ? left * left / (2 * SLOW * FLIP) : SLOW / (2 * FLIP) + (left - SLOW) / FLIP, j = Math.ceil(k - 1e-9);
          face = (value - 1 + tumble(j)) % 6; still = j === 0; }
        if (d) cells.push([' ', null, null]); cells.push([FACES[face], still ? WHITE : [176, 176, 182], null]); }
      return cells; },
    // the line moves left twelve dots a second. Each answer is a small rise, a tall spike, and a dip, and the line is green for two seconds after one
    pulse(t, o) { const s = sheet(7), beats = (o.beats || o.found || []).filter(b => b <= t), col = Array.from({ length: 14 }, () => [2, 2]); let age = 9;
      for (const b of beats) { const x = rnd(13 - (t - b) * 12); age = Math.min(age, t - b); for (const [dx, y0, y1] of [[-1, 1, 2], [0, 0, 2], [1, 2, 3]]) if (x + dx >= 0 && x + dx < 14) col[x + dx] = [y0, y1]; }
      for (let x = 0; x < 14; x++) for (let y = col[x][0]; y <= col[x][1]; y++) s.put(x, y);
      const c = mixc([120, 124, 132], GREEN, clamp(1 - age / 2)); return s.rows(() => c)[0]; },
    // a dial still spinning shows a new digit every 80 milliseconds, in grey. One that has clicked shows its digit in white, and all of them go green together at the end
    lock(t, o) { const n = clamp(Math.floor(given(o.steps) ? o.steps : 3), 1, 6), done = clamp(Math.floor(given(o.done) ? o.done : 0), 0, n), code = [...String(given(o.code) ? o.code : '')].filter(ch => ch >= '0' && ch <= '9'), tick = Math.floor(Math.max(0, t) / .08), cells = [];
      for (let i = 0; i < n; i++) { if (i) cells.push([' ', null, null]); cells.push(i < done ? [code[i] || String([4, 7, 2, 9, 1, 6][i]), done === n ? GREEN : WHITE, null] : [String((tick * 7 + i * 3 + 1) % 10), GREY, null]); }
      return cells; },
  };
  const LIVE = Object.keys(DRAW), VERB = { radar: 'Scanning', breath: 'Waiting', morse: 'Running', orbit: 'Running', metronome: 'Working', dice: 'Working', pulse: 'Waiting', lock: 'Running' };
  // the radar two lines tall: a rim, a hand from the middle, and each find at its own distance along the hand
  const scope = (t, o) => { const ang = s => TAU * turn(s / SWEEP), s = sheet(4, 2), a = ang(t);
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const d = (2 * x - 7) * (2 * x - 7) + (2 * y - 7) * (2 * y - 7); if (d === 50 || d === 58) s.put(x, y, .25); }
    for (let r = .5; r <= 3; r += .5) s.put(rnd(3.5 + r * Math.sin(a)), rnd(3.5 - r * Math.cos(a)), .6);
    for (const f of fresh(o.found, t)) { const r = [2.5, 1.5, 2, 3][Math.floor(turn(f * 7.3) * 4) % 4]; s.put(rnd(3.5 + r * Math.sin(ang(f))), rnd(3.5 - r * Math.cos(ang(f))), 1 - (t - f) / FADE); }
    return s.rows(glow); };

  const c256 = c => 16 + 36 * Math.floor((c[0] * 5 + 127) / 255) + 6 * Math.floor((c[1] * 5 + 127) / 255) + Math.floor((c[2] * 5 + 127) / 255);
  const code = (c, color) => '\x1b[38' + (color === 256 ? ';5;' + c256(c) : ';2;' + c[0] + ';' + c[1] + ';' + c[2]) + 'm';
  // cells to one line of text
  const paint = (cells, color) => {
    if (!color) return cells.map(c => c[0]).join('');
    let s = '', f = '';
    for (const [ch, fg] of cells) { const nf = fg && ch !== ' ' ? code(fg, color) : ch === ' ' ? f : ''; if (nf !== f) { s += nf || '\x1b[39m'; f = nf; } s += ch; }
    return s + (f ? '\x1b[39m' : '');
  };
  const mode = () => (process.env.NO_COLOR ? false : /truecolor|24bit/i.test(process.env.COLORTERM || '') ? true : 256);
  const faint = (s, color) => (color && s ? `\x1b[2m${s}\x1b[22m` : s);
  const need = name => { if (!DRAW[name]) throw new Error(`No live spinner called "${name}". Try one of these: ${LIVE.join(', ')}`); };
  const now = t => (given(t) ? t : Date.now() / 1000 % 3600), tint = o => (o.color === undefined ? true : o.color);

  // one spinner as a line of text, ready to print
  function live(name, t, opts = {}) { need(name); return paint(DRAW[name](now(t), opts), tint(opts)); }
  // the same as lines: two for the radar, one for the rest
  function liveLines(name, t, opts = {}) { need(name); return name === 'radar' ? scope(now(t), opts).map(row => paint(row, tint(opts))) : [live(name, t, opts)]; }

  // the spinner, its verb, and the detail in grey, cut short so the whole line fits in `width` characters. With tall set, the radar's second line follows
  const lines = (name, t, o, color) => { const rows = o.tall && name === 'radar' ? scope(t, o) : [DRAW[name](t, o)], cells = rows[0], verb = String(given(o.verb) ? o.verb : VERB[name]), room = Math.max(0, (o.width || 43) - cells.length - 3 - [...verb].length), d = [...String(given(o.detail) ? o.detail : '')];
    return [`${paint(cells, color)}  ${verb} ${faint(d.length > room ? d.slice(0, Math.max(0, room - 1)).join('') + '…' : d.join(''), color)}`, ...rows.slice(1).map(row => paint(row, color))]; };
  const line = (name, t, o, color) => lines(name, t, o, color)[0];

  // starts one on the terminal, and gives back { set, found, stop } to feed it and to end it
  function liveSpin(name, detail = '', opts = {}) { throw Error('Unavailable in Eve'); }

  // what main feeds each one, so there is something real to react to: how long a run is, the line it ends on, and what the job is doing at second u of run number `run`
  const io = x => { x = clamp(x); return x * x * (3 - 2 * x); }, HITS = [.5, 1.3, 2.4, 2.9, 4.1];
  const SHOW = {
    radar: [4.8, '5 found', (u, run) => ({ found: [...HITS.map(h => h + (run - 1) * 4.8), ...HITS.map(h => h + run * 4.8)].filter(f => f >= 0 && f <= u + run * 4.8), detail: `src/  ${HITS.filter(h => h <= u).length} found` })],
    breath: [8, 'Server is up', () => ({ detail: 'for the server' })],
    morse: [morseUnits('build').length * UNIT, 'Built', () => ({ text: 'build', detail: 'build' })],
    orbit: [4.8, '3 jobs finished', u => { const jobs = 1 + 2 * (io((u - .8) / .8) - io((u - 3.2) / .8)); return { jobs, detail: rnd(jobs) === 1 ? '1 job' : `${rnd(jobs)} jobs at once` }; }],
    metronome: [4.8, 'Load test passed', u => { const rate = .5 - .5 * Math.cos(TAU * u / 4.8); return { rate, verb: 'Sending', detail: `${rnd(40 + 560 * rate)} requests a second` }; }],
    dice: [4.8, '4 files formatted', (u, run) => ({ value: 1 + (3 + run * 5) % 6, done: u >= 2.6 ? 2.6 + run * 4.8 : undefined, verb: 'Formatting', detail: 'src/' })],
    pulse: [4.8, 'Server is up', (u, run) => ({ beats: [...HITS.map(h => h + (run - 1) * 4.8), ...HITS.map(h => h + run * 4.8)].filter(f => f >= 0 && f <= u + run * 4.8), detail: 'for the server' })],
    lock: [4.8, '3 steps done', u => { const done = u < 1.4 ? 0 : u < 2.8 ? 1 : u < 4.2 ? 2 : 3; return { steps: 3, done, detail: `step ${Math.min(3, done + 1)} of 3` }; }],
  };
  const feed = (name, T) => { const [secs, , at] = SHOW[name], run = Math.floor(T / secs); return at(T - run * secs, run); };

  async function main(args) { throw Error('Unavailable in Eve'); }

  module.exports = { LIVE, MORSE, live, liveLines, liveSpin, morseUnits, beat, main };

})();
