// Copyright (c) 2026 Ben Gordon (Benji, @benjix). MIT license. https://github.com/benjilx/cli-kit
// cat, quite literally: a cat for the terminal, and the commands that mean what they say.
//   cli-kit cat            the cat
//   cli-kit cat touch      pet it
//   cli-kit cat sleep 3    asleep for three seconds
//   cli-kit cat more       more cat
//   cli-kit cat meow       it says so
//   eval "$(cli-kit cat --shell)"   then type them the short way: cat, touch cat, more cat, sleep 3, echo cat
(() => {
  const POSES = ['sit', 'touch', 'more', 'sleep', 'meow'];
  const SIT = e => ['  /\\       /\\', ' /  \\_____/  \\', '/    ' + e + '   ' + e + '    \\', '\\     =^=     /', ' \\           /', '  )         (', ' (   |   |   )', ' (___|___|___)'];
  const LOAF = ['   /\\_____/\\', '  /  -   -  \\', ' (    =^=    )', '(             )', '(___u_____u___)__'];
  const KIT = [' /\\___/\\', '( o   o )', '(  =^=  )', ' ) | | (', '(__|_|__)'];
  const C = 13, CODE = { pink: '38;5;211', dim: '38;5;244' };
  // how long each one moves for, in seconds
  const LENGTH = { sit: 0, touch: 1.5, more: .7, meow: .6 };

  // a pose as rows; a row is a list of [column, text, color]
  function rows(pose, u, sleep) {
    const from = lines => lines.map(s => [[C, s]]);
    const tail = R => { R[7].push([C + 14, '_']); R[6].push([C + 15, '/']); return R; };
    if (pose === 'sit') return tail(from(SIT('o')));
    if (pose === 'touch') { const R = tail(from(SIT('^'))); if (u >= .25) R[0].push([C + 7, '♥', 'pink']); if (u >= .6) R[2].push([C + 19, 'purr', 'dim']); if (u >= .95) R[0].push([C + 17, '♥', 'pink']); return R; }
    if (pose === 'meow') { const R = tail(from(SIT('o'))); if (u >= .3) { R[4].push([C + 7, 'o']); R[3].push([C + 19, 'meow']); } return R; }
    if (pose === 'sleep') { const R = from(LOAF), k = u >= sleep ? 3 : Math.floor((u % 1.5) / .375 + 1e-6); if (k >= 1) R[2].push([C + 17, 'z']); if (k >= 2) R[1].push([C + 19, 'z']); if (k >= 3) R[0].push([C + 21, 'Z']); return R; }
    const R = tail(from(SIT('o')));
    KIT.forEach((s, i) => { R[3 + i].push([1, s]); if (u >= .3) R[3 + i].push([31, s]); });
    R[7].push([10, '_']); R[6].push([11, '/']);
    if (u >= .3) { R[7].push([40, '_']); R[6].push([41, '/']); }
    return R;
  }

  // the cat as lines of text. `seconds` is how far into the pose it is; leave it out for the pose once it has settled.
  function cat(pose = 'sit', seconds = Infinity, { color = true, sleep = 3 } = {}) {
    if (!POSES.includes(pose)) throw new Error(`No cat pose called "${pose}". Try one of these: ${POSES.join(', ')}`);
    return rows(pose, seconds, sleep).map(segs => {
      // later pieces sit on top of earlier ones, cell by cell
      const cells = [];
      for (const [c, s, col] of segs) [...s].forEach((ch, i) => { if (ch !== ' ') cells[c + i] = [ch, (color && col) || null]; });
      let out = '', on = null;
      for (let i = 0; i < cells.length; i++) {
        const [ch, col] = cells[i] || [' ', on];
        if (col !== on) { out += col ? `\x1b[${CODE[col]}m` : '\x1b[39m'; on = col; }
        out += ch;
      }
      return on ? out + '\x1b[39m' : out;
    });
  }

  const SHELL = '';

  async function main(args = process.argv.slice(2)) { throw Error('Unavailable in Eve'); }

  module.exports = { POSES, cat, main };

})();
