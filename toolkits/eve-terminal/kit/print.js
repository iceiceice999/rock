// Copyright (c) 2026 Ben Gordon (Benji, @benjix). MIT license. https://github.com/benjilx/cli-kit
// Twelve ways to print one line: typewriter, flip, decode, slide, unfold, squeeze, wave, fade, highlight, shuffle, glitch, and rain.
// Watch them:  node print.js
// Try one:     node print.js decode "deploying to production"
// Use it:      const { reveal } = require('./print.js'); await reveal('hello, world', 'decode')
// Only text:   const { effect } = require('./print.js'); const line = effect('decode', 'hello, world', seconds)
//
// Every effect uses only whole characters in whole cells, so all of them work in a real terminal.
(function () {
  const NOISE = '#%&$?!/<>*+=', DROPS = ["'", '·', '.', '_'];
  const rnd = x => Math.floor(x + .5), clamp = x => Math.max(0, Math.min(1, x)), ease = x => { x = clamp(x); return x * x * (3 - 2 * x); };
  const hash = (a, b = 0) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };

  // a split-flap board: every letter flips through the alphabet and lands on its own, left to right
  const ABC = 'abcdefghijklmnopqrstuvwxyz', NUM = '0123456789';
  function flap(ch, left) {
    const low = ch.toLowerCase(), a = ABC.indexOf(low), n = NUM.indexOf(ch);
    if (a >= 0) { const c = ABC[((a - left) % 26 + 26) % 26]; return ch === low ? c : c.toUpperCase(); }
    return n >= 0 ? NUM[((n - left) % 10 + 10) % 10] : ch;
  }

  // the letters in a mixed-up order that is the same every time: where each place's letter comes from
  const mixed = M => M.map((_, i) => i).sort((a, b) => hash(a, 7) - hash(b, 7));

  // one effect at s seconds, as a row of cells: [character, tone]. tone 1 is plain, a smaller number is grayer, or 'inv', 'red', 'cyan'.
  // f is a tick that goes up 30 times a second: the cursor blinks and the noise changes with it.
  function cells(name, M, s, f) {
    const L = M.length, out = [], blink = (f >> 4) % 2 === 0;
    const put = (c, chars, tone = 1) => chars.forEach((ch, i) => { if (c + i >= 0) out[c + i] = [ch, tone]; });
    const each = fn => M.forEach((ch, i) => { const q = fn(i, ch); if (q) out[i] = q; });
    if (name === 'typewriter') { const n = Math.min(L, Math.floor(s / (L * .125) * (L + 1))); put(0, M.slice(0, n)); if (n < L || blink) put(n, ['█']); }
    else if (name === 'flip') each((i, ch) => { if (ch === ' ') return null; const left = Math.ceil((.5 + i * .08 - s) * 15); return left <= 0 ? [ch, 1] : [flap(ch, left), .6]; });
    else if (name === 'decode') each((i, ch) => (s > .25 + i * .1 ? [ch, 1] : ch === ' ' ? null : [NOISE[Math.floor(hash(i, f >> 1) * 12)], .5]));
    else if (name === 'slide') { const u = 1 - clamp(s / .9), x = rnd(14 * u * u * u); put(x, M); if (x) put(0, Array(x).fill('·'), .3); }
    else if (name === 'unfold') { const half = L / 2, n = Math.min(Math.ceil(half), Math.ceil(clamp(s / .9) * half)), mid = Math.floor(half), a = Math.max(0, mid - n), b = Math.min(L, mid + n); put(a, M.slice(a, b)); if (a > 0 || b < L) { if (a >= 1) put(a - 1, ['['], .55); if (b < L) put(b, [']'], .55); } }
    else if (name === 'squeeze') { const g = 1 - ease(s / 1.1); M.forEach((ch, i) => put(i + rnd(i * g), [ch])); }
    else if (name === 'wave') { const x = -2 + (s % 1.5) * (L + 1); each((i, ch) => (Math.abs(i - x) < 1.6 ? [ch.toUpperCase(), 1] : [ch, .72])); }
    else if (name === 'fade') each((i, ch) => { const v = clamp((s - i * .07) / .6); return v > .04 ? [ch, Math.ceil(v * 5) / 5] : null; });
    else if (name === 'highlight') { const n = Math.floor(clamp(s / .5) * L), a = Math.floor(clamp((s - .75) / .5) * L); put(0, M.slice(0, a)); if (n > a) put(a, M.slice(a, n), 'inv'); }
    else if (name === 'shuffle') { const now = mixed(M), n = Math.min(L, Math.max(0, Math.floor((s - .2) / .08))); for (let k = 0; k < n; k++) { const j = now.indexOf(k); now[j] = now[k]; now[k] = k; } now.forEach((from, i) => { if (M[from] !== ' ') out[i] = [M[from], i < n ? 1 : .6]; }); }
    else if (name === 'glitch') each((i, ch) => { const h = hash(i, f >> 1); return s < 1.3 && ch !== ' ' && h > .72 ? [NOISE[Math.floor(hash(i + 40, f >> 1) * 12)], h > .86 ? 'red' : 'cyan'] : [ch, 1]; });
    else if (name === 'rain') each((i, ch) => { if (ch === ' ') return null; const k = Math.floor((s - hash(i, 5) * .8) / .1); return k < 0 ? null : k < 4 ? [DROPS[k], .7] : [ch, 1]; });
    else return null;
    for (let i = 0; i < out.length; i++) if (!out[i]) out[i] = [' ', 1];
    return out;
  }

  // how many seconds each one takes to finish
  const LENGTH = { typewriter: L => L * .125, flip: L => .5 + L * .08, decode: L => .3 + L * .1, slide: () => .9, unfold: () => .9, squeeze: () => 1.1, wave: () => 1.5, fade: L => .6 + L * .07, highlight: () => 1.25, shuffle: L => .25 + L * .08, glitch: () => 1.3, rain: () => 1.25 };
  const EFFECTS = Object.keys(LENGTH);
  const seconds = (name, text) => { const M = [...String(text)]; return LENGTH[name](M.length, M); };

  function paint(row, color) {
    let out = '';
    for (let i = 0; i < row.length;) {
      let j = i, s = ''; const tone = row[i][1];
      while (j < row.length && row[j][1] === tone) s += row[j++][0];
      out += !color || tone === 1 ? s : tone === 'inv' ? `\x1b[7m${s}\x1b[27m` : `\x1b[38;5;${tone === 'red' ? 203 : tone === 'cyan' ? 80 : 232 + rnd(tone * 21)}m${s}\x1b[39m`;
      i = j;
    }
    return color ? out.replace(/ +$/, '') : out.replace(/\s+$/, '');
  }
  const check = name => { if (!LENGTH[name]) throw new Error(`No text effect called "${name}". Try one of these: ${EFFECTS.join(', ')}`); };

  // the line at `seconds` into the effect, as text ready to print. Once the effect has finished it is the plain text.
  function effect(name, text, at, { tick = Math.floor(at * 30 + 1e-6), color = true } = {}) {
    check(name);
    const M = [...String(text)];
    return at >= LENGTH[name](M.length, M) ? M.join('') : paint(cells(name, M, at, tick), color);
  }

  // prints the text with an effect, and leaves the plain text on the line when it has finished
  async function reveal(text, name = 'typewriter', { out = process.stdout } = {}) { throw Error('Unavailable in Eve'); }

  // the twelve in the video: how long each one's loop is, and where it is when it opens
  const RUN = { typewriter: [4, .9], flip: [3, .55], decode: [2.4, .75], slide: [2, .22], unfold: [2.4, .42], squeeze: [3, .1], wave: [3, .85], fade: [2.4, .62], highlight: [3, .95], shuffle: [3, .35], glitch: [2, .4], rain: [3, .62] };
  function rows(f, color, text = 'hello, world') {
    const M = [...text];
    return EFFECTS.map(n => { const [c, o] = RUN[n], s = ((f + rnd(o * 30)) % rnd(c * 30)) / 30, label = n.padEnd(13); return ((color ? `\x1b[38;5;244m${label}\x1b[39m` : label) + paint(cells(n, M, s, f), color)).replace(/\s+$/, ''); });
  }

  async function main(args = process.argv.slice(2)) { throw Error('Unavailable in Eve'); }

  module.exports = { EFFECTS, effect, reveal, seconds, textRows: rows, main };

})();
