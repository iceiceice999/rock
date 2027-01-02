// Copyright (c) 2026 Ben Gordon (Benji, @benjix). MIT license. https://github.com/benjilx/cli-kit
// Twenty-four loading states, and twelve tqdm bars, made only of typed characters.
// Watch them:  node bars.js
// Watch one:   node bars.js hearts
// Twelve more: node bars.js tqdm      (plain tqdm bars, see TQDM below)
// Ten animals: node bars.js zoo       (see ZOO below)
// Six in blood red: node bars.js blood  (see BLOOD below)
// Two lines tall: node toys.js        (ten more, and track() takes their names too)
// Use one:     const { bar } = require('./bars.js'); process.stdout.write('\r' + bar('hearts', done / total))
//
// Every bar is a function (p, w, f, h) that returns pieces of text: [text, 1] is bright, [text, 0] is dim, [text, 'red'] is red.
// p = 0 to 1, w = width in characters, f = a tick that goes up 30 times a second, h = 0 to 1 after it reaches 100%.
(function (root) {
  const rep = (s, n) => s.repeat(Math.max(0, n));
  const cut = (s, w) => s.slice(0, w);
  // the same input always gives the same number from 0 to 1, so nothing flickers
  const hash = (a, b = 0) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };

  const BARS = {
    // eighths of a block, so it never jumps a whole character
    smooth(p, w) { const n = Math.round(p * w * 8), full = n >> 3, part = n & 7; return [[rep('█', full) + (part ? ' ▏▎▍▌▋▊▉'[part] : ''), 1], [rep('·', w - full - (part ? 1 : 0)), 0]]; },
    // a soft front edge
    fade(p, w) { const x = p * (w + 3); let s = '', n = 0; for (let i = 0; i < w; i++) { const d = x - i; if (d >= 4 || p >= 1) s += '█'; else if (d >= 3) s += '▓'; else if (d >= 2) s += '▒'; else if (d >= 1) s += '░'; else break; n++; } return [[s, 1], [rep('·', w - n), 0]]; },
    // fills from the bottom, and settles as it gets there
    water(p, w, f) { let s = ''; const a = 1.7 * Math.min(1, p * 5) * Math.min(1, (1 - p) * 4); for (let i = 0; i < w; i++) { const v = p * 7 + 1 + a * Math.sin(i * .62 - f * Math.PI * 2 / 40) + a * .5 * Math.sin(i * .29 + f * Math.PI * 2 / 60); s += '▁▂▃▄▅▆▇█'[Math.max(0, Math.min(7, Math.round(v) - 1))]; } return [[s, 1]]; },
    // bricks slide in from the right and stack up
    bricks(p, w) { const n = Math.floor(w / 2), q = p * n, k = Math.min(n, Math.floor(q)), r = q - k, from = 2 * n - 2, at = Math.round(from + (2 * k - from) * Math.min(1, r * 1.25) ** 2); return [[cut(rep('█▌', k) + (k < n ? rep(' ', at - 2 * k) + '█▌' : ''), w).padEnd(w), 1]]; },
    // eats its way across and gets longer
    snake(p, w, f) { const x = Math.min(w - 1, Math.floor(p * w)); let s = ''; for (let i = 0; i < x; i++) s += (i + Math.floor(f / 9)) % 2 ? '~' : '-'; let food = ''; for (let i = x + 1; i < w; i++) food += i % 3 === 2 ? '•' : ' '; return [[s + '@', 1], [food, 0]]; },
    // one more carriage every few percent
    train(p, w, f) { const x = Math.round(p * w), t = rep(Math.floor(f / 9) % 2 ? '[oo]-' : '[••]-', 12) + '[##>'; return [[t.slice(t.length - x), 1], [rep('─', w - x), 0]]; },
    // each one knocks over the next
    domino(p, w) { const x = Math.floor(p * (w + 2)), d = Math.max(0, x - 2), l = Math.min(w, x) - d; return [[rep('▁', d) + rep('/', l), 1], [rep('|', w - d - l), 0]]; },
    // teeth meet behind the slider
    zip(p, w) { const x = Math.floor(p * w); return [[rep('╪', x) + (x < w ? '◆' : ''), 1], [rep(':', w - x - 1), 0]]; },
    // cuts the grass
    mow(p, w, f) { const m = '\\o=o', x = Math.floor(p * w), body = m.slice(Math.max(0, 4 - x)), n = x - body.length; return [[rep('.', Math.max(0, n - 1)) + (n > 0 ? (p < 1 && (f >> 2) % 2 ? "'" : '.') : '') + (p >= 1 ? '....' : body), 1], [rep('"', w - x), 0]]; },
    // a string of lights that twinkles once they're all on
    lights(p, w, f, h) { const out = [], n = Math.floor(w / 2), on = Math.floor(p * n + 1e-9); for (let i = 0; i < n; i++) { out.push(['─', 0]); const tw = h > 0 && (i + (f >> 2)) % 3 === 0; out.push(i < on ? [tw ? '○' : '●', 1] : ['○', 0]); } if (w % 2) out.push([' ', 0]); return out; },
    // burns down to the end
    fuse(p, w, f, h) { if (p >= 1) { const m = h < .18 ? '*' : h < .34 ? '* *' : h < .5 ? '*  ·  *' : '*  · boom ·  *', a = Math.floor((w - m.length) / 2); return [[rep(' ', a) + m + rep(' ', w - a - m.length), 1]]; } const x = Math.floor(p * (w - 1)); return [[rep(' ', x), 1], ['*+x+'[(f >> 1) % 4], 1], [rep('─', w - x - 2), 0], ['●', 1]]; },
    // types what every progress bar means
    almost(p, w, f) { const m = 'i said i was almost there.', x = Math.round(p * w), s = m.padEnd(w).slice(0, x); return x < w ? [[s + '█', 1], [rep('·', w - x - 1), 0]] : [[s, 1]]; },

    // set two
    // eats the dots
    starlight(p, w, f) { const x = Math.min(w - 1, Math.floor(p * w)); let r = ''; for (let i = x + 1; i < w; i++) r += i % 3 === 1 ? '•' : ' '; return p >= 1 ? [[rep('-', w - 1), 0], ['✦', 1]] : [[rep('-', x), 0], [(f >> 2) % 2 ? '✦' : '·', 1], [r, 1]]; },
    // the one everybody knows
    classic(p, w) { const x = Math.round(p * (w - 2)); return [['[' + rep('#', x), 1], [rep('-', w - 2 - x), 0], [']', 1]]; },
    // the ball gets less and less room
    pong(p, w, f) { const x = Math.floor(p * (w - 1)), room = w - 1 - x; if (room < 1) return [[rep('█', w - 1) + '|', 1]]; const span = Math.max(1, room - 1), q = (f * .55) % (2 * span), b = Math.min(room - 1, Math.round(q < span ? q : 2 * span - q)); return [[rep('█', x) + rep(' ', b) + 'o' + rep(' ', room - 1 - b) + '|', 1]]; },
    // noise turns into words
    decode(p, w, f) { const m = cut('worth every second of it..'.padEnd(w, '.'), w), x = Math.floor(p * w); let b = ''; for (let i = x; i < w; i++) b += '#%&$?!/<>*+='[Math.floor(hash(i, f >> 1) * 12)]; return [[cut(m, x), 1], [b, 0]]; },
    // swims across
    fish(p, w, f) { const m = (f >> 3) % 2 ? '><(((º>' : '>-(((º>', x = Math.round(p * w), body = m.slice(Math.max(0, 7 - x)), n = x - body.length; let a = '', b = ''; for (let i = 0; i < w; i++) { const ch = (i + (f >> 2)) % 6 < 3 ? '~' : '-'; if (i < n) a += ch; else if (i >= x) b += ch; } return [[a, 0], [body, 1], [b, 0]]; },
    // lives in a video game
    hearts(p, w) { const all = Math.floor(w / 2), n = Math.floor(p * all + 1e-6); return [[rep('♥ ', n), 1], [rep('♡ ', all - n) + rep(' ', w % 2), 0]]; },
    // prints, then gets scanned
    barcode(p, w, f, h) { const x = Math.floor(p * w), at = h > .1 && h < .75 ? Math.floor((h - .1) / .65 * w) : -1, code = '▌▏█▌▎▌▏██▌▏▎█▌▌▏█▎▌██▏▌▎█▌'; return Array.from({ length: w }, (_, i) => i === at ? ['│', 'red'] : i < x ? [code[i % 26], 1] : ['·', 0]); },
    // the cell that is charging blinks
    battery(p, w, f) { const cells = Math.floor((w - 2) / 3), n = Math.floor(p * cells + 1e-6), a = [['[', 1]]; for (let i = 0; i < cells; i++) { const on = i < n || (i === n && (f >> 3) % 2); a.push([on ? '██' : '░░', on ? 1 : 0]); if (i < cells - 1) a.push([' ', 0]); } return [...a, [']▪', 1], [rep(' ', w - cells * 3 - 2), 0]]; },
    // dances until it is done
    disco(p, w, f) { const x = Math.round(p * w); let a = ''; for (let i = 0; i < x; i++) { const v = (Math.sin(f * Math.PI * 2 / 20 + i * 1.9) + Math.sin(f * Math.PI * 2 / 30 + i * .8) + 2) / 4; a += '▁▂▃▄▅▆▇█'[Math.min(7, Math.floor(v * 8))]; } return [[a, 1], [rep('▁', w - x), 0]]; },
    // a strike every time
    bowling(p, w, f, h) { const lane = w - 5; if (p >= 1) { const pins = h < .15 ? '\\/i\\/' : h < .3 ? '_\\_/_' : '_____', a = Math.floor((w - 9) / 2); return h < .45 ? [[rep('_', lane), 0], [pins, 1]] : [[rep('_', a), 0], [' strike! ', 1], [rep('_', w - 9 - a), 0]]; } const x = Math.min(lane - 1, Math.floor(p * lane)); return [[rep('_', x), 0], ['●', 1], [rep('_', lane - x - 1), 0], ['iiiii', 1]]; },
    // kernels pop in no particular order
    popcorn(p, w) { const n = Math.floor(p * w + 1e-6), order = [...Array(w).keys()].sort((a, b) => hash(a, 4) - hash(b, 4)); return order.map((_, i) => { const r = order.indexOf(i); return r >= n ? ['.', 0] : [p < 1 && r === n - 1 ? '*' : hash(i, 9) > .5 ? 'O' : 'o', 1]; }); },
    // louder and louder
    volume(p, w) { const x = Math.round(p * w); let s = ''; for (let i = 0; i < w; i++) s += '▁▂▃▄▅▆▇█'[Math.min(7, Math.floor(i / w * 8))]; return [[s.slice(0, x), 1], [s.slice(x), 0]]; },
  };

  // Twelve more that are plain tqdm: each is a string you can hand to tqdm yourself, tqdm(items, ascii=' >=').
  // The first character is empty, the last one is full, and the ones between are the steps of the leading edge.
  const TQDM = { eighths: ' ▏▎▍▌▋▊▉█', arrow: ' >=', pies: '○◔◑◕●', shade: ' ░▒▓█', tiles: '▱▰', bubbles: ' .oO@', braille: ' ⠁⠃⠇⡇⣇⣧⣷⣿', lines: '-=≡', stars: '☆★', rise: ' ▁▂▃▄▅▆▇█', dots: '·•●', sticks: '_/|' };
  // tqdm's own rule for drawing a bar from one of those strings (Bar.__format__ in tqdm/std.py)
  const tq = (set, p, w) => { const cs = [...set], ns = cs.length - 1, v = Math.floor(p * w * ns), full = Math.floor(v / ns), part = v % ns; return full < w ? [[rep(cs[ns], full) + (part ? cs[part] : ''), 1], [rep(cs[0], w - full - (part ? 1 : 0)), 0]] : [[rep(cs[ns], w), 1]]; };
  // Ten animals. Same rules as the bars above, and a piece can also be green, yellow, or blue.
  // joins single characters back into pieces
  const join = cells => { const out = []; cells.forEach(([ch, tone]) => { const last = out[out.length - 1]; if (last && last[1] === tone) last[0] += ch; else out.push([ch, tone]); }); return out; };
  const ZOO = {
    // hops along a row of carrots and eats every one
    bunny(p, w, f, h) { const x = Math.floor(p * (w - 5)), row = (a, b, on) => { let s = ''; for (let i = a; i < b; i++) s += i % 3 === 1 && i !== x - 1 && i !== x + 5 ? (on ? '.' : 'v') : ' '; return [s, on]; }; return [row(0, x, 1), [p >= 1 ? (h > .4 ? '(^.^)' : '(\\_/)') : x % 3 ? '(|_|)' : '(\\_/)', 1], row(x + 5, w, 0)]; },
    // bunches up, then stretches
    worm(p, w) { const k = Math.floor(p * 2 * Math.floor((w - 5) / 2) + 1e-9), x = p >= 1 ? w - 5 : 2 * (k >> 1); return k & 1 ? [[rep('_', x + 2), 1], ['/\\o', 'green'], [rep('·', w - x - 5), 0]] : [[rep('_', x), 1], ['----o', 'green'], [rep('·', w - x - 5), 0]]; },
    // hops from lily pad to lily pad, and leaves its jumps behind it
    frog(p, w) { const n = Math.floor((w - 2) / 6), s = p * n, k = Math.min(n, Math.floor(s + 1e-9)), q = k < n ? s - k : 0, air = q > .6 ? 1 + Math.min(4, Math.floor((q - .6) / .4 * 5)) : 0; return join([...Array(w)].map((_, i) => { const j = Math.floor((i - 1) / 6), d = i - 1 - 6 * j; if (i < 1 || j > n || (j === n && d)) return [' ', 0]; if (!d) return j === k && !air ? ['@', 'green'] : ['o', j <= k ? 1 : 0]; if (j < k) return [".·'·."[d - 1], 1]; if (j === k && air) return d === air ? ['@', 'green'] : d < air ? [".·'·."[d - 1], 1] : [' ', 0]; return [' ', 0]; })); },
    // its tongue reaches for a fly, and it changes color on the way: blue, yellow, green
    lizard(p, w, f, h) { const reach = w - 6, len = p < 1 ? Math.floor(p * reach) : Math.floor(reach * (1 - h) + 1e-9), body = ['@=(o>', p < 1 / 3 ? 'blue' : p < 2 / 3 ? 'yellow' : 'green']; if (p >= 1 && h >= 1) return [body, [rep(' ', w - 5), 0]]; return p < 1 ? [body, [rep('─', len), 'red'], [rep(' ', reach - len), 0], [(f >> 2) % 2 ? '*' : '+', 1]] : [body, [rep('─', len) + '*', 'red'], [rep(' ', reach - len), 0]]; },
    // crawls across and spins the thread behind it
    spider(p, w, f) { const x = Math.floor(p * (w - 1)); return [[rep('─', x), 1], [p < 1 && (f >> 3) % 2 ? 'Ж' : 'ж', 1], [rep('·', w - 1 - x), 0]]; },
    // five ducklings swim in behind their mother, one at a time
    ducks(p, w, f) { const s = p * 5, n = Math.min(5, Math.floor(s + 1e-9)), cells = [...Array(w)].map((_, i) => [(i + (f >> 3)) % 4 < 2 ? '~' : '-', 0]), set = (at, text, tone) => [...text].forEach((ch, i) => { if (at + i >= 0 && at + i < w) cells[at + i] = [ch, tone]; }); set(w - 5, '_(o)>', 1); for (let k = 0; k < 5; k++) { const slot = w - 5 - 4 * (k + 1); if (k < n) set(slot, '_o>', 'yellow'); else if (k === n) set(Math.floor((s - n) * (slot + 3)) - 3, '_o>', 'yellow'); } return join(cells); },
    // takes its time, and leaves a trail
    snail(p, w, f, h) { const x = Math.floor(p * (w - 3)); return [[rep('_', x), 1], [p >= 1 && h > .5 ? '_@ ' : (f >> 4) % 4 ? '_@"' : "_@'", 1], [rep('_', w - 3 - x), 0]]; },
    // flaps across the night, and the stars come out behind it
    bat(p, w, f, h) { const x = Math.floor(p * (w - 9)), sky = (a, b, tone) => { let s = ''; for (let i = a; i < b; i++) s += hash(i, 3) > .62 ? (tone ? '*' : '.') : ' '; return [s, tone]; }; return [sky(0, x, 1), [p >= 1 && h > .4 ? '\\/^-.-^\\/' : (f >> 2) % 2 ? '\\/^._.^\\/' : '/\\^._.^/\\', 1], sky(x + 9, w, 0)]; },
    // follows the crumbs to the cheese, and eats it
    mouse(p, w, f, h) { const x = Math.floor(p * (w - 10)), bite = p < 1 ? 0 : Math.min(4, Math.floor(h * 5 + 1e-9)); let crumbs = ''; for (let i = x + 6; i < w - 4; i++) crumbs += i % 2 ? '.' : ' '; return [[rep(' ', x + bite), 0], ['~(_)°>', 1], [crumbs, 0], ['[o°]'.slice(bite), 'yellow']]; },
    // walks sideways, and waves when it gets there
    crab(p, w, f, h) { const x = Math.floor(p * (w - 7)); return [[rep('.', x), 1], [p >= 1 ? ((f >> 2) % 2 && h < 1 ? '\\(;,;)/' : 'V(;,;)V') : (f >> 3) % 2 ? 'v(;,;)v' : 'V(;,;)V', 'red'], [rep('.', w - 7 - x), 0]]; },
  };

  // Six in blood red, to go with bpm (the heart monitor written in Blood). Same rules as the bars above.
  const part = v => { const full = Math.floor(v + 1e-9), rest = Math.floor((v - full) * 8 + 1e-9); return (rep('█', full) + (rest ? '▏▎▍▌▋▊▉'[rest - 1] : '')).padEnd(4); };
  const BLOOD = {
    // flat until it gets there, then it beats
    pulse(p, w, f) { const x = Math.round(p * w); let a = ''; for (let i = 0; i < x; i++) a += '__/\\__'[(((i - (f >> 2)) % 6) + 6) % 6]; return [[a, 'red'], [rep('_', w - x), 0]]; },
    // drop by drop
    drip(p, w, f) { const n = Math.floor(p * w + 1e-6), free = w - n, d = Math.floor((f % 18) / 18 * free); return free ? [[rep('·', d), 0], ['•', 'red'], [rep('·', free - d - 1), 0], [rep('●', n), 'red']] : [[rep('●', w), 'red']]; },
    // one bag empties into the other
    donor(p, w, f) { const tube = w - 12; let cells = []; for (let i = 0; i < tube; i++) cells.push(p > 0 && p < 1 && (((i - (f >> 1)) % 5) + 5) % 5 === 0 ? ['•', 'red'] : ['─', 0]); return [['[', 1], [part((1 - p) * 4), 'red'], [']', 1], ...join(cells), ['[', 1], [part(p * 4), 'red'], [']', 1]]; },
    // closes the cut one stitch at a time
    stitch(p, w) { const x = Math.round(p * w); return [[rep('┼', x), 1], [rep('─', w - x), 'red']]; },
    // cells flow as far as it has got
    vein(p, w, f) { const x = Math.round(p * w); let a = ''; for (let i = 0; i < x; i++) a += '● · '[(((i - (f >> 2)) % 4) + 4) % 4]; return [[a, 'red'], [rep('─', w - x), 0]]; },
    // six vials, filled one after the other
    vials(p, w) { const a = []; for (let k = 0; k < 6; k++) { const v = Math.max(0, Math.min(1, p * 6 - k)), n = Math.floor(v * 8 + 1e-9); a.push(['|', 1], [n ? '▁▂▃▄▅▆▇█'[n - 1] : ' ', 'red'], ['|', 1], [k < 5 ? ' ' : rep(' ', w - 23), 0]); } return a; },
  };

  const draw = name => BARS[name] || ZOO[name] || BLOOD[name] || (TQDM[name] && ((p, w) => tq(TQDM[name], p, w)));

  // one bar as a string, ready to print
  const COLOR = { red: 31, green: 32, yellow: 33, blue: 34 };
  const bar = (name, p, w = 26, f = Math.floor(Date.now() / 1000 * 30), h = 0) => draw(name)(Math.max(0, Math.min(1, p)), w, f, h).map(([s, on]) => (!s ? '' : COLOR[on] ? `\x1b[${COLOR[on]}m${s}\x1b[39m` : on ? s : `\x1b[2m${s}\x1b[22m`)).join('');

  // the timing used in the videos: seconds for one run, and how far along it is at the start
  const RUN = { smooth: [12, .50], fade: [4, .30], water: [12, .44], bricks: [12, .36], snake: [6, .52], train: [6, .60], domino: [4, .42], zip: [6, .30], mow: [6, .24], lights: [12, .62], fuse: [12, .46], almost: [12, .56],
    starlight: [12, .42], classic: [12, .30], pong: [12, .36], decode: [6, .40], fish: [12, .52], hearts: [6, .48], barcode: [6, .42], battery: [6, .56], disco: [12, .60], bowling: [4, .34], popcorn: [6, .30], volume: [4, .50],
    eighths: [12, .52], arrow: [6, .30], pies: [12, .62], shade: [4, .44], tiles: [12, .36], bubbles: [6, .56], braille: [12, .24], lines: [4, .70], stars: [12, .48], rise: [6, .40], dots: [12, .66], sticks: [4, .20],
    bunny: [12, .40], worm: [12, .30], frog: [6, .52], lizard: [6, .36], spider: [12, .58], ducks: [12, .46], snail: [12, .24], bat: [6, .30], mouse: [6, .62], crab: [4, .42],
    pulse: [6, .40], drip: [12, .30], donor: [12, .52], stitch: [6, .24], vein: [12, .62], vials: [6, .46] };
  const at = (name, t) => { const [secs, off] = RUN[name], u = (t / secs + off) % 1; return { p: Math.min(1, u / .86), h: Math.max(0, (u - .86) / .14) }; };

  // loops over items and draws a bar while it goes:  for await (const x of track(items, 'hearts')) ...
  // the percent in the window's title too:  track(items, 'hearts', { title: 'npm install' })
  async function* track(items, name = 'classic', width = 26, options = {}) { throw Error('Unavailable in Eve'); }

  root.BARS = BARS; root.TQDM = TQDM; root.ZOO = ZOO; root.BLOOD = BLOOD; root.BAR_RUN = RUN; root.barAt = at;
  if (typeof module !== 'undefined') {
    module.exports = { BARS, TQDM, ZOO, BLOOD, bar, track };

  }
})(typeof window !== 'undefined' ? window : {});
