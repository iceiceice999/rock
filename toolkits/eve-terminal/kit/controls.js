// Copyright (c) 2026 Ben Gordon (Benji, @benjix). MIT license. https://github.com/benjilx/cli-kit
// Ten controls for the terminal, drawn as text: a color slider, a range with two knobs, a button, a stepper, chips, a dropdown,
// a picker wheel, a switch, a search box, and a dial.
// Watch them:  node controls.js            the first six, on a loop
// Try one:     node controls.js wheel      or toggle, search, dial, stepper, range: real keys, q to leave
// Use one:     const { controls } = require('./controls.js'); console.log(controls.range(20, 80, { prefix: '$' }));
//
// Each one takes what it should show and gives back text. They draw; your code decides what the keys do.
//   controls.color(0.4)                                   a rainbow strip, a knob, a swatch, and the hex code (0 to 1)
//   controls.range(20, 80, { min, max, prefix, width })   two knobs, and the part between them lit
//                 { active: 'lo' }                        the knob the keys move is ringed, and its number is bright
//                 { smooth: true, at: [lo, hi] }          a solid bar whose knobs move in eighths of a character
//   controls.button('Save', { tone, pressed })            tone is blue, green, or grey
//   controls.stepper(3, { minus, plus })                  minus or plus lights that key
//                   { from: 2, roll: 0.4, rows: 3 }       the digits that change roll like an odometer, as three lines
//   controls.chips(['bug', 'docs'], ['bug'])              the picked ones fill with color
//   controls.dropdown(['Local', 'Staging'], { value, open, highlight })   gives lines: the box, then the list when open
//   controls.wheel(['Mon', 'Tue'], 0.4, { rows, wrap })   a drum of choices; the middle line is the picked one (lines)
//   controls.toggle(true, { label: 'Wi-Fi', k })          a switch; k is where the knob is, 0 to 1
//   controls.search('dep', items, { fade, rows })         a search box over a list that closes up as you type (lines)
//   controls.dial(40, { min, max, step, label })          a round knob with ticks that light as it turns (lines)
// Every one takes color: true for full color, 256 for older terminals, false for none.
//
// The moving ones come with a step that works out the motion, so a key press glides instead of jumping:
//   wheelStep({ pos, to, v, n }, 'down', dt)      up and down turn it one place; pos eases after
//   toggleStep({ on, k, v }, dt)                  flip on yourself; the knob springs across
//   searchStep({ query, items, fade }, dt)        rows that stopped matching fade, then close up one at a time
//   searchKey(state, 'a')                         typing: a letter adds, 'back' takes one away
//   dialStep({ value, to, min, max, step }, 'right', dt)   left and right turn it a step, with a click at each tick
//   stepperStep({ n, from, roll }, 'up', dt)      up and down change the number and start the roll
//   rangeKey({ lo, hi, active, min, max, step }, 'tab')    tab swaps knobs, left and right move one; they never cross
//   rangeStep(state, dt)                          eases state.at, where the knobs are drawn, toward lo and hi
// Each takes the state and gives back a new one. dt is the seconds since the last call.
(function () {
  'use strict';
  const rnd = x => Math.floor(x + .5), clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), io = x => { x = clamp(x); return x * x * (3 - 2 * x); }, mix = (a, b, k) => a + (b - a) * k;
  const WHITE = [255, 255, 255], GREY = [110, 110, 112], TRACK = [58, 58, 60], KEY = [72, 72, 74], BLUE = [10, 132, 255], GREEN = [48, 209, 88];
  const SOFT = [170, 170, 172], DARK = [40, 40, 42], BAND = [44, 44, 46], EIGHT = ' ▏▎▍▌▋▊▉█', BIT = [[1, 2, 4, 64], [8, 16, 32, 128]];
  const TONE = { blue: [BLUE, [8, 88, 176]], green: [GREEN, [30, 142, 62]], grey: [[90, 90, 94], [58, 58, 61]] };
  const CHIP = [[255, 69, 58], BLUE, [191, 90, 242], [255, 159, 10], GREEN, [100, 210, 255]];
  const c256 = c => 16 + 36 * Math.floor((c[0] * 5 + 127) / 255) + 6 * Math.floor((c[1] * 5 + 127) / 255) + Math.floor((c[2] * 5 + 127) / 255);
  const code = (c, ground, color) => '\x1b[' + (ground ? 48 : 38) + (color === 256 ? ';5;' + c256(c) : ';2;' + c[0] + ';' + c[1] + ';' + c[2]) + 'm';
  // cells are [text, its color, the color behind it, bold]; a color is [r, g, b], or null for the terminal's own
  const paint = (cells, color) => { let out = '', f = '', b = '', w = false;
    for (const [s, fg, bg, bold] of cells) { const nf = fg ? code(fg, 0, color) : '', nb = bg ? code(bg, 1, color) : ''; if (nf !== f) { out += nf || '\x1b[39m'; f = nf; } if (nb !== b) { out += nb || '\x1b[49m'; b = nb; } if (!!bold !== w) { w = !w; out += w ? '\x1b[1m' : '\x1b[22m'; } out += s; }
    return out + (f ? '\x1b[39m' : '') + (b ? '\x1b[49m' : '') + (w ? '\x1b[22m' : ''); };
  // a place on the rainbow, red to violet
  const hue = u => { const h = clamp(u) * 300, f = n => { const k = (n + h / 60) % 6; return rnd(255 * (1 - Math.max(0, Math.min(k, 4 - k, 1)))); }; return [f(5), f(3), f(1)]; };
  const hex = c => '#' + c.map(v => v.toString(16).padStart(2, '0')).join('').toUpperCase();

  // ---- shared by the newer controls
  const len = s => [...s].length, pad = (s, w) => s + ' '.repeat(Math.max(0, w - len(s))), lpad = (s, w) => ' '.repeat(Math.max(0, w - len(s))) + s;
  const cut = (s, n) => { const a = [...s]; return a.length > Math.max(1, n) ? a.slice(0, Math.max(1, n) - 1).join('') + '…' : s; };
  const mixc = (a, b, k) => a.map((v, i) => rnd(v + (b[i] - v) * clamp(k)));
  const trim = s => s.replace(/ +$/, '');
  // how bright a wheel row is, by how many rows it sits from the middle: white, then two greys, then nearly gone
  const SHADE = [WHITE, [152, 152, 157], [99, 99, 102], [68, 68, 70]];
  const shade = d => { const i = Math.min(3, Math.floor(d)); return mixc(SHADE[i], SHADE[Math.min(3, i + 1)], d - i); };
  // a spring toward `to`, worked out in small slices so any dt gives the same motion. w is how stiff, z is 1 for no bounce.
  // It gives back [where, speed], and lands exactly on `to` once it is close enough to call still.
  const spring = (x, v, to, dt, w, z) => { dt = clamp(dt, 0, .25); const n = Math.max(1, Math.ceil(dt * 240)), h = dt / n;
    for (let i = 0; i < n; i++) { v += (-w * w * (x - to) - 2 * z * w * v) * h; x += v * h; }
    return Math.abs(x - to) < .002 && Math.abs(v) < .05 ? [to, 0] : [x, v]; };
  // a value as text in whole steps, without the stray digits that fractions leave behind: three steps of 0.1 reads 0.3
  const places = s => { let d = 0; while (d < 6 && Math.abs(s * 10 ** d - rnd(s * 10 ** d)) > 1e-9) d++; return d; };
  const stepText = (value, min, unit) => { const d = Math.max(places(unit), places(min)), p = 10 ** d, n = rnd(min * p) + rnd((value - min) / unit) * rnd(unit * p), a = Math.abs(n), whole = Math.floor(a / p);
    return (n < 0 ? '-' : '') + whole + (d ? '.' + lpad(String(a - whole * p), d).replace(/ /g, '0') : ''); };
  // the knob of the dial: a ring of braille dots, two rows of four
  const RING = ['⡴⠋⠙⢦', '⠳⣄⣠⠞'], DIAL = [null, [84, 84, 88], [128, 128, 132], BLUE, WHITE], DULL = [150, 150, 154], OFF = [84, 84, 88], QUIET = [142, 142, 147];
  const GAP = .13;   // how far a search row's fade trails the row above it, so rows close up one at a time

  // the range with its newer options: a ringed knob for the one the keys move, and a solid bar that moves in eighths
  const rangeNew = (lo, hi, { min, max, w, prefix, color, active, smooth, where }) => {
    const span = (max - min) || 1, fa = clamp(((where ? where[0] : lo) - min) / span), fb = clamp(((where ? where[1] : hi) - min) / span);
    const cells = [[prefix + lo + ' ', active === 'lo' ? WHITE : active ? SOFT : null, null, active === 'lo']];
    if (!smooth || !color) { const a = rnd(fa * (w - 1)), b = rnd(fb * (w - 1)), l = Math.min(a, b), h = Math.max(a, b);
      for (let i = 0; i < w; i++) { const on = (i === a && active === 'lo') || (i === b && active === 'hi'); cells.push(i === a || i === b ? [on ? '◉' : '●', on ? WHITE : null, null] : i > l && i < h ? ['━', BLUE, null] : ['─', GREY, null]); }
    } else {
      // everything in eighths of a character: [where a knob starts, where it ends, its middle]
      const T = 8 * w, ends = (f, wide) => { const c = rnd(4 + f * (T - 8)), s = clamp(c - wide / 2, 0, T - wide); return [s, s + wide, c]; };
      const A = ends(fa, active === 'lo' ? 12 : 8), B = ends(fb, active === 'hi' ? 12 : 8), l = Math.min(A[2], B[2]), h = Math.max(A[2], B[2]), ca = active === 'hi' ? DULL : WHITE, cb = active === 'lo' ? DULL : WHITE;
      const at = p => { const inA = p >= A[0] && p < A[1], inB = p >= B[0] && p < B[1]; return inA && inB ? (active === 'hi' ? cb : ca) : inA ? ca : inB ? cb : p >= l && p < h ? BLUE : KEY; };
      // one character shows two colors at most: the left part as a block, the rest as what is behind it
      for (let i = 0; i < w; i++) { const first = at(8 * i); let e = 1; while (e < 8 && at(8 * i + e) === first) e++; cells.push(e === 8 ? [' ', null, first] : [EIGHT[e], first, at(8 * i + 7)]); }
    }
    cells.push([' ' + prefix + hi, active === 'hi' ? WHITE : active ? SOFT : null, null, active === 'hi']);
    return color ? paint(cells, color) : cells.map(c => c[0]).join(''); };

  // the stepper while its digits roll. roll runs from 1 (the old number, just pressed) down to 0 (the new one, at rest);
  // below zero the digits come down from above instead. One line cannot show two half digits, so with rows: 3 the old
  // digit leaves through the line above as the new one arrives from below, each as bright as it is close to the middle.
  const stepperNew = (n, { minus, plus, color, roll, from, rows, digits }) => {
    const r = clamp(roll || 0, -1, 1), m = Math.abs(r), s = r < 0 ? -1 : 1, to = String(n), was = m && from !== undefined ? String(from) : to, wide = Math.max(len(to), len(was), Math.floor(digits || 0));
    const A = [...lpad(was, wide)], B = [...lpad(to, wide)], tall = Math.floor(rows || 1) >= 3, near = m > .5 ? s : 0, far = m > .5 ? 0 : -s;
    // each line as [character, how bright from 0 to 1]: the line above, the middle, the line below
    const grid = [-1, 0, 1].map(j => A.map((a, i) => { const b = B[i];
      if (a === b) return j ? [' ', 0] : [b, 1];
      if (!tall) return j ? [' ', 0] : m > .5 ? [a, 2 * m - 1] : [b, 1 - 2 * m];
      return j === near ? [b, 1 - m] : j === far ? [a, m] : [' ', 0]; }));
    const line = j => { const row = grid[j + 1], band = tall ? BAND : null;
      if (!color) return j ? trim('    ' + row.map(([ch, k]) => (k >= .3 ? ch : ' ')).join('')) : '[-] ' + row.map(c => c[0]).join('') + ' [+]';
      const cells = row.map(([ch, k]) => (k < .06 ? [' ', null, j ? null : band] : [ch, k >= 1 ? WHITE : mixc(DARK, WHITE, k), j ? null : band]));
      if (j) { while (cells.length && cells[cells.length - 1][0] === ' ') cells.pop(); return cells.length ? paint([['    ', null, null], ...cells], color) : ''; }
      return paint([[' − ', WHITE, minus ? GREY : KEY], [' ', null, band], ...cells, [' ', null, band], [' + ', WHITE, plus ? GREY : KEY]], color); };
    return tall ? [line(-1), line(0), line(1)] : line(0); };

  const controls = {
    color(v = 0, { width = 16, color = true } = {}) { const w = Math.max(4, Math.floor(width)), k = rnd(clamp(v) * (w - 1)), c = hue(v);
      if (!color) return '─'.repeat(k) + '█' + '─'.repeat(w - 1 - k) + '  ' + hex(c);
      const cells = []; for (let i = 0; i < w; i++) cells.push(i === k ? ['█', WHITE, null] : ['▄', hue(i / (w - 1)), null]);
      return paint([...cells, ['  ', null, null], ['██', c, null], [' ' + hex(c), null, null]], color); },
    range(lo = 0, hi = 100, { min = 0, max = 100, width = 18, prefix = '', color = true, active, smooth = false, at: where } = {}) { const w = Math.max(4, Math.floor(width)), at = x => rnd(clamp((x - min) / (max - min || 1)) * (w - 1)), a = Math.min(at(lo), at(hi)), b = Math.max(at(lo), at(hi));
      if (active !== undefined || smooth || where !== undefined) return rangeNew(lo, hi, { min, max, w, prefix, color, active, smooth, where });
      const cells = [[prefix + lo + ' ', null, null]]; for (let i = 0; i < w; i++) cells.push(i === a || i === b ? ['●', null, null] : i > a && i < b ? ['━', BLUE, null] : ['─', GREY, null]);
      cells.push([' ' + prefix + hi, null, null]); return color ? paint(cells, color) : cells.map(c => c[0]).join(''); },
    button(text = 'OK', { tone = 'blue', pressed = false, color = true } = {}) { const t = TONE[tone] || TONE.blue;
      return color ? paint([['  ' + text + '  ', WHITE, pressed ? t[1] : t[0]]], color) : (pressed ? '[[' : '[ ') + text + (pressed ? ']]' : ' ]'); },
    stepper(n = 0, { minus = false, plus = false, color = true, roll, from, rows, digits } = {}) { const s = String(n);
      if (roll !== undefined || rows !== undefined || digits !== undefined) return stepperNew(n, { minus, plus, color, roll, from, rows, digits });
      return color ? paint([[' − ', WHITE, minus ? GREY : KEY], [' ' + s + ' ', null, null], [' + ', WHITE, plus ? GREY : KEY]], color) : '[-] ' + s + ' [+]'; },
    chips(items = [], picked = [], { color = true } = {}) { const cells = [];
      items.forEach((s, i) => { const on = picked.includes(s); if (i) cells.push([' ', null, null]); cells.push(color ? [' ' + s + ' ', on ? WHITE : [170, 170, 172], on ? CHIP[i % CHIP.length] : TRACK] : [(on ? '[' : '(') + s + (on ? ']' : ')'), null, null]); });
      return color ? paint(cells, color) : cells.map(c => c[0]).join(''); },
    dropdown(options = [], { value = 0, open = false, highlight = value, width, color = true } = {}) { const w = Math.max(...options.map(o => [...String(o)].length), 1) + 4, W = Math.max(w, Math.floor(width || 0)), fit = s => (' ' + s).padEnd(W - 2);
      const lines = [color ? paint([[fit(options[value] === undefined ? '' : String(options[value])) + (open ? '▴ ' : '▾ '), WHITE, KEY]], color) : '[' + fit(String(options[value] === undefined ? '' : options[value])) + (open ? '^' : 'v') + ']'];
      if (open) options.forEach((o, i) => lines.push(color ? paint([[fit(String(o)) + '  ', i === highlight ? WHITE : [200, 200, 202], i === highlight ? BLUE : TRACK]], color) : (i === highlight ? '>' : ' ') + fit(String(o))));
      return lines; },
    // a picker wheel. pos may sit between two items while it turns: text cannot move by part of a line, so the lines
    // trade brightness instead, the one leaving the middle dimming as the one arriving brightens.
    wheel(options = [], pos = 0, { rows = 5, width, wrap = false, color = true } = {}) {
      const list = options.map(String), n = list.length, R = Math.max(1, Math.floor(rows)), mid = Math.floor(R / 2), W = clamp(Math.floor(width || Math.max(1, ...list.map(len)) + 6), 8, 43), c = rnd(pos), f = pos - c, lines = [];
      for (let r = 0; r < R; r++) { const j = r - mid, d = Math.abs(j - f), i = wrap && n ? c + j - Math.floor((c + j) / n) * n : c + j, inset = Math.min(2, Math.abs(j)), s = i >= 0 && i < n ? cut(list[i], W - 4 - inset) : '';
        if (!color) lines.push(s ? (j ? ' '.repeat(2 + inset) : '› ') + s : j ? '' : '›');
        else lines.push(!j ? paint([[pad('  ' + s, W), shade(d), BAND, d < .25]], color) : s ? paint([[' '.repeat(2 + inset) + s, shade(d), null]], color) : ''); }
      return lines; },
    // a switch. k is where the knob is, 0 for off to 1 for on, and may run a little past either end.
    toggle(on = false, { label = '', k, color = true } = {}) { k = k === undefined ? (on ? 1 : 0) : k;
      if (!color) { const p = rnd(clamp(k) * 3); return '(' + ' '.repeat(p) + (k > .5 ? '●' : '○') + ' '.repeat(3 - p) + ') ' + (label ? label + ' ' : '') + (on ? 'on' : 'off'); }
      // the track is 48 eighths wide and the knob 16, resting 2 in from either end
      const g = io((k - .2) / .6), track = mixc(OFF, GREEN, g), x = clamp(rnd(2 + k * 28), 0, 32), cells = [];
      for (let i = 0; i < 6; i++) { const a = x - 8 * i, b = a + 16; cells.push(a >= 8 || b <= 0 ? [' ', null, track] : a <= 0 && b >= 8 ? [' ', null, WHITE] : a > 0 ? [EIGHT[a], track, WHITE] : [EIGHT[b], WHITE, track]); }
      if (label) cells.push([' ' + label, mixc(QUIET, WHITE, g), null]);
      return paint(cells, color); },
    // a search box and its list. fade says how far each row that stopped matching has gone, { text: 0 to 1 }:
    // up to 0.6 it dims where it is, then its line goes and the rows below close up, the top ones first.
    search(query = '', items = [], { fade = {}, rows, width = 30, caret = true, mark, color = true } = {}) {
      const q = String(query), ql = q.toLowerCase(), list = items.map(String), n = list.length, R = rows === undefined ? n : Math.max(0, Math.floor(rows)), W = clamp(Math.floor(width), 12, 43), m = mark === undefined ? (color ? '⌕' : '>') : String(mark);
      const room = Math.max(1, W - 6 - len(m)), shown = [...q].slice(-room).join(''), gap = ' '.repeat(room - len(shown)), bar = caret ? '▏' : ' ', lines = [];
      if (!color) lines.push('╭' + '─'.repeat(W - 2) + '╮', '│ ' + m + ' ' + shown + bar + gap + ' │', '╰' + '─'.repeat(W - 2) + '╯');
      else lines.push(paint([['╭' + '─'.repeat(W - 2) + '╮', GREY, null]], color), paint([['│ ' + m + ' ', GREY, null], [shown, WHITE, null], [bar, BLUE, null], [gap + ' │', GREY, null]], color), paint([['╰' + '─'.repeat(W - 2) + '╯', GREY, null]], color));
      let any = false;
      for (let i = 0; i < n && lines.length < 3 + R; i++) { const f = clamp(typeof fade[list[i]] === 'number' ? fade[list[i]] : 0), s = cut(list[i], W - 2), hit = list[i].toLowerCase().indexOf(ql); if (hit >= 0) any = true;
        if (f >= .6 + .4 * i / n) continue;
        if (!color) { lines.push(f < .3 ? '  ' + s : ''); continue; }
        if (f >= .6) { lines.push(''); continue; }
        const a = hit < 0 || !q ? 0 : Math.min(hit, len(s)), b = hit < 0 || !q ? 0 : Math.min(hit + q.length, len(s)), base = mixc(SOFT, DARK, f / .6);
        lines.push(paint([['  ' + s.slice(0, a), base, null], [s.slice(a, b), mixc(WHITE, DARK, f / .6), null, f < .3], [s.slice(b), base, null]].filter(c => c[0]), color)); }
      if (lines.length === 3 && R && !any) lines.push(color ? paint([['  No matches', GREY, null]], color) : '  No matches');
      while (lines.length < 3 + R) lines.push('');
      return lines; },
    // a round knob. It sweeps three quarters of a turn, from lower left round the top to lower right.
    // Each tick is one dot until the pointer reaches it, then two.
    dial(value = 0, { min = 0, max = 100, step, label = '', color = true } = {}) {
      const span = (max - min) || 1, v = clamp(value, Math.min(min, max), Math.max(min, max)), u = clamp((v - min) / span), turn = k => (225 - 270 * k) * Math.PI / 180; let nt = step > 0 ? rnd(Math.abs(span) / step) : 10; if (!(nt >= 1 && nt <= 12)) nt = 10;
      // 16 dots by 16, as 4 lines of 8 braille characters; kind picks the color and the brightest in a character wins
      const g = [0, 1, 2, 3].map(() => Array(8).fill(0)), kind = [0, 1, 2, 3].map(() => Array(8).fill(0));
      const dot = (x, y, k) => { if (x < 0 || y < 0 || x > 15 || y > 15) return; g[y >> 2][x >> 1] |= BIT[x & 1][y & 3]; kind[y >> 2][x >> 1] = Math.max(kind[y >> 2][x >> 1], k); };
      // a dot r dots out from the middle at angle a; one that lands dead centre takes both middle columns
      const put = (r, a, k) => { const dx = r * Math.cos(a), y = rnd(7.5 - r * Math.sin(a) + 1e-9); if (Math.abs(dx) < 1e-6) { dot(7, y, k); dot(8, y, k); } else dot(rnd(7.5 + dx + 1e-9), y, k); };
      for (let r = 0; r < 2; r++) for (let c = 0; c < 4; c++) { g[1 + r][2 + c] = RING[r].charCodeAt(c) - 0x2800; kind[1 + r][2 + c] = 2; }
      for (let i = 0; i <= nt; i++) { const lit = (v - min) / span >= i / nt - 1e-9; put(7.5, turn(i / nt), lit ? 3 : 1); if (lit) put(6.4, turn(i / nt), 3); }
      for (const r of [.9, 1.8, 2.7]) put(r, turn(u), 4);
      const text = stepText(v, min, step > 0 ? step : 1), under = len(text) <= 4, lines = [];
      for (let r = 0; r < 4; r++) { const cells = [];
        for (let c = 0; c < 8; c++) cells.push(g[r][c] ? [String.fromCharCode(0x2800 + g[r][c]), DIAL[kind[r][c]], null] : [' ', null, null]);
        if (r === 3 && under) cells.splice(2, 4, [pad(' '.repeat(Math.floor((4 - len(text)) / 2)) + text, 4), WHITE, null]);
        const side = r === 1 ? cut(String(label), 33) : r === 2 && !under ? text : ''; if (side) cells.push(['  ' + side, r === 1 ? SOFT : WHITE, null]);
        while (cells.length && /^ *$/.test(cells[cells.length - 1][0])) cells.pop();
        if (cells.length) { const end = cells[cells.length - 1]; cells[cells.length - 1] = [trim(end[0]), end[1], end[2]]; }
        lines.push(color ? paint(cells, color) : cells.map(c => c[0]).join('')); }
      return lines; },
  };

  // ---- the motion. Each takes the state and gives back a new one; nothing here touches the terminal.
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  // state { pos, to, v }, and n (how many items) to stop at the ends, or n with wrap: true to go round
  function wheelStep(state = {}, key = '', dt = 1 / 30) { let { pos = 0, to = pos, v = 0, n = 0, wrap = false } = state;
    if (key === 'up') to -= 1; else if (key === 'down') to += 1;
    if (n && !wrap) to = clamp(to, 0, n - 1);
    [pos, v] = spring(pos, v, to, dt, 26, 1);
    if (n && wrap && pos === to && (to < 0 || to >= n)) pos = to = to - Math.floor(to / n) * n;
    return { ...state, pos, to, v }; }
  // state { on, k, v }: the knob springs to the side `on` says, a little past it, and back
  function toggleStep(state = {}, dt = 1 / 30) { const { on = false, k = on ? 1 : 0, v = 0 } = state, [x, s] = spring(k, v, on ? 1 : 0, dt, 14, .67);
    return { ...state, on, k: clamp(x, -.12, 1.12), v: s }; }
  // state { query, items, fade }: every row that does not match fades toward 1, every row that does fades back to 0.
  // A row still fading waits for the one above it, so lines close up one at a time, and they come back from the bottom up.
  function searchStep(state = {}, dt = 1 / 30) { const fade = state.fade || {}, list = (state.items || Object.keys(fade)).map(String), q = String(state.query || '').toLowerCase(), by = clamp(dt, 0, .25) / .35, out = {};
    const was = s => clamp(typeof fade[s] === 'number' ? fade[s] : 0); let above = 1, below = 0;
    for (const s of list) if (!s.toLowerCase().includes(q)) { const f = was(s); if (f >= 1) out[s] = 1; else out[s] = above = Math.min(above >= 1 ? 1 : Math.max(f, above - GAP), f + by); }
    for (const s of [...list].reverse()) if (s.toLowerCase().includes(q)) { const f = was(s); if (f <= 0) out[s] = 0; else out[s] = below = Math.max(below <= 0 ? 0 : Math.min(f, below + GAP), f - by); }
    return { ...state, items: list, fade: out }; }
  // typing in the search box: a character adds to the query, 'back' takes the last one away
  function searchKey(state = {}, key = '') { const q = [...String(state.query || '')];
    return { ...state, query: key === 'back' ? q.slice(0, -1).join('') : key === 'space' ? q.join('') + ' ' : [...key].length === 1 && key >= ' ' && key !== '\x7f' ? q.join('') + key : q.join('') }; }
  // state { value, to, min, max, step }: left and right move `to` one step, and value eases after it,
  // slowing as it crosses each tick so the turn has a click to it. pos and v are kept in the state for the easing.
  function dialStep(state = {}, key = '', dt = 1 / 30) { const { min = 0, max = 100 } = state, step = state.step > 0 ? state.step : (max - min) / 10 || 1; let { value = min, to = value, pos = value, v = 0 } = state;
    if (key === 'left') to -= step; else if (key === 'right') to += step;
    to = clamp(to, Math.min(min, max), Math.max(min, max));
    const [p, s] = spring((pos - min) / step, v, (to - min) / step, dt, 20, 1), whole = Math.floor(p), part = p - whole;
    const still = p === (to - min) / step;
    return { ...state, value: still ? to : min + (whole + mix(part, part * part * (3 - 2 * part), .7)) * step, to, pos: still ? to : min + p * step, v: s }; }
  // state { n, from, roll }, and min and max if it has ends: up and down change n and start the roll,
  // and lit names the key to light ('plus' or 'minus') for a moment after a press
  function stepperStep(state = {}, key = '', dt = 1 / 30) { let { n = 0, from = n, roll = 0, v = 0, lit = '', hold = 0 } = state; const d = key === 'up' || key === 'right' || key === '+' ? 1 : key === 'down' || key === 'left' || key === '-' ? -1 : 0;
    if (d) { const m = clamp(n + d, state.min === undefined ? -Infinity : state.min, state.max === undefined ? Infinity : state.max); lit = d > 0 ? 'plus' : 'minus'; hold = .18; if (m !== n) { from = n; n = m; roll = d; v = 0; } }
    [roll, v] = spring(roll, v, 0, dt, 22, 1); hold = Math.max(0, hold - clamp(dt, 0, .25)); if (!hold) lit = '';
    return { ...state, n, from, roll, v, lit, hold }; }
  // state { lo, hi, active, min, max, step }: tab swaps the knob the keys move, left and right move it a step.
  // The knobs can meet but never cross; set gap to keep them further apart.
  function rangeKey(state = {}, key = '') { let { lo = 0, hi = 100, active = 'lo' } = state; const { min = 0, max = 100, step = 1, gap = 0 } = state, d = key === 'left' ? -step : key === 'right' ? step : 0;
    if (key === 'tab') active = active === 'lo' ? 'hi' : 'lo';
    else if (d && active === 'lo') lo = Math.max(min, Math.min(hi - gap, lo + d));
    else if (d) hi = Math.min(max, Math.max(lo + gap, hi + d));
    return { ...state, lo, hi, active }; }
  // eases state.at, the two places the knobs are drawn, toward lo and hi
  function rangeStep(state = {}, dt = 1 / 30) { const { lo = 0, hi = 100, min = 0, max = 100 } = state, unit = ((max - min) || 1) / 20, at = state.at || [lo, hi], v = state.v || [0, 0];
    const a = spring((at[0] - min) / unit, v[0], (lo - min) / unit, dt, 24, 1), b = spring((at[1] - min) / unit, v[1], (hi - min) / unit, dt, 24, 1);
    return { ...state, at: [a[1] === 0 && a[0] === (lo - min) / unit ? lo : min + a[0] * unit, b[1] === 0 && b[0] === (hi - min) / unit ? hi : min + b[0] * unit], v: [a[1], b[1]] }; }

  // the timing used in the video: a value that eases between stops and comes back round, seq = [[time, value], ...]
  const cyc = (T, seq, d = .3) => { let i = seq.length - 1; for (let k = 0; k < seq.length; k++) if (T >= seq[k][0]) i = k; if (T < seq[0][0]) return seq[seq.length - 1][1]; const a = seq[(i - 1 + seq.length) % seq.length][1], b = seq[i][1]; return mix(a, b, io((T - seq[i][0]) / d)); };
  const within = (T, ts, d) => ts.some(t => T >= t && T < t + d);
  // all six at one moment of the 8-second loop, as lines of text
  function controlsFrame(t = 0, color = true) {
    const m = t % 8, T = m < 0 ? m + 8 : m, done = T >= 2.37 && T < 6.9, L = s => s.padEnd(10), open = cyc(T, [[1.2, 1], [3.5, 0], [5.0, 1], [6.7, 0]], .25) > .5;
    const drop = controls.dropdown(['Local', 'Staging', 'Production'], { value: T >= 3.5 && T < 6.7 ? 2 : 1, open, highlight: rnd(cyc(T, [[2.2, 2], [5.8, 1]], .28)), width: 15, color });
    return [
      L('color') + controls.color(cyc(T, [[.6, .1], [2.6, .56], [4.7, .84], [6.5, .3]], .9), { color }), '',
      L('range') + controls.range(rnd(cyc(T, [[1.2, .35], [5.6, .15]], .7) * 100), rnd(cyc(T, [[2.6, .6], [4.2, .9], [6.4, .75]], .7) * 100), { prefix: '$', color }), '',
      L('button') + controls.button(done ? 'Saved ✔' : 'Save', { tone: done ? 'green' : 'blue', pressed: T >= 2.2 && T < 2.37, color }) + '  ' + controls.button('Cancel', { tone: 'grey', color }), '',
      L('stepper') + controls.stepper(rnd(cyc(T, [[1, 3], [1.8, 4], [2.6, 5], [4.6, 4], [5.4, 3], [6.2, 2]], .3)), { minus: within(T, [4.6, 5.4, 6.2], .22), plus: within(T, [1, 1.8, 2.6], .22), color }) + ' guests', '',
      L('chips') + controls.chips(['bug', 'docs', 'design', 'urgent'], [['bug', .8, 6.6], ['design', 2.0, 6.8], ['urgent', 3.2, 7.0]].filter(([, a, b]) => T >= a && T < b).map(x => x[0]), { color }), '',
      L('dropdown') + drop[0], ...[1, 2, 3].map(i => (drop[i] ? L('') + drop[i] : '')),
    ];
  }
  const mode = () => (process.env.NO_COLOR ? false : /truecolor|24bit/i.test(process.env.COLORTERM || '') ? true : 256);

  // ---- try one with real keys:  node controls.js wheel
  const CITY = ['Lisbon', 'Madrid', 'Paris', 'Rome', 'Vienna', 'Prague', 'Berlin', 'Oslo'], FILES = ['deploy.yml', 'package.json', 'README.md', 'docker-compose.yml', 'index.js', 'deps.lock'];
  // for each: the state it starts in, what a key does, what time does, and how it is drawn
  const TRY = {
    wheel: { keys: 'up and down turn it', start: () => ({ pos: 2, to: 2, v: 0, n: CITY.length }), press: (s, k) => wheelStep(s, k, 0), step: (s, dt) => wheelStep(s, '', dt), draw: (s, color) => controls.wheel(CITY, s.pos, { color }) },
    toggle: { keys: 'space flips it', start: () => ({ on: false, k: 0, v: 0 }), press: (s, k) => (k === 'space' || k === 'enter' ? { ...s, on: !s.on } : k === 'left' ? { ...s, on: false } : k === 'right' ? { ...s, on: true } : s), step: toggleStep, draw: (s, color) => [controls.toggle(s.on, { label: 'Wi-Fi', k: s.k, color })] },
    search: { keys: 'type to search', typing: true, start: () => ({ query: '', items: FILES, fade: {} }), press: searchKey, step: searchStep, draw: (s, color) => controls.search(s.query, s.items, { fade: s.fade, color }) },
    dial: { keys: 'left and right turn it', start: () => ({ value: 40, to: 40, min: 0, max: 100, step: 10 }), press: (s, k) => dialStep(s, k === 'up' ? 'right' : k === 'down' ? 'left' : k, 0), step: (s, dt) => dialStep(s, '', dt), draw: (s, color) => controls.dial(s.value, { step: s.step, label: 'Volume', color }) },
    stepper: { keys: 'up and down change it', start: () => ({ n: 8, from: 8, roll: 0, min: 0, max: 99 }), press: (s, k) => stepperStep(s, k, 0), step: (s, dt) => stepperStep(s, '', dt), draw: (s, color) => { const l = controls.stepper(s.n, { from: s.from, roll: s.roll, minus: s.lit === 'minus', plus: s.lit === 'plus', rows: 3, digits: 2, color }); return [l[0], l[1] + ' guests', l[2]]; } },
    range: { keys: 'left and right move a knob, tab swaps', start: () => ({ lo: 20, hi: 80, active: 'lo', min: 0, max: 100, step: 5 }), press: rangeKey, step: rangeStep, draw: (s, color) => [controls.range(s.lo, s.hi, { prefix: '$', active: s.active, smooth: true, at: s.at, color })] },
  };
  // what the keyboard sent, as names: up, down, left, right, tab, space, enter, back, esc, stop, or the character typed
  const KEYS = { '\x1b[A': 'up', '\x1b[B': 'down', '\x1b[C': 'right', '\x1b[D': 'left', '\x1bOA': 'up', '\x1bOB': 'down', '\x1bOC': 'right', '\x1bOD': 'left', '\x1b[Z': 'tab', '\t': 'tab', ' ': 'space', '\r': 'enter', '\n': 'enter', '\x7f': 'back', '\b': 'back', '\x1b': 'esc', '\x03': 'stop' };
  const keysIn = data => (String(data).match(/\x1b\[[0-9;]*[A-Za-z~]|\x1bO[A-D]|[\s\S]/gu) || []).map(s => KEYS[s] || (s[0] === '\x1b' || s < ' ' ? '' : s));

  // runs one control until q, Esc, or ctrl-C. It draws only while something is moving, and puts the terminal back as it was.
  function tryOne(name) { throw Error('Unavailable in Eve'); }

  async function main(args = process.argv.slice(2)) { throw Error('Unavailable in Eve'); }

  module.exports = { controls, controlsFrame, wheelStep, toggleStep, searchStep, searchKey, dialStep, stepperStep, rangeKey, rangeStep, main };

})();
