// Copyright (c) 2026 Ben Gordon (Benji, @benjix). MIT license. https://github.com/benjilx/cli-kit
// Your day in the terminal, as a map: every folder you worked in today is a stop. Pick one and jump back.
// Set it up:  add this line to ~/.zshrc      eval "$(cli-kit trail init)"
// Use it:     trail                           up and down to pick a stop, Enter to go there
// See it:     cli-kit trail --demo            a sample day
// Forget it:  cli-kit trail clear             deletes the notes it keeps
//
// The line in ~/.zshrc notes the time, the folder, and the command each time you run one, in ~/.cli-kit-trail on your own machine.
// Nothing leaves it. Set CLI_KIT_TRAIL to keep the notes somewhere else.
// The pieces, as plain functions that only make text:
//   trailStops(entries)                   entries [{ t, dir, cmd }] in order → stops [{ t, dir, count, cmds }]
//   trail(stops, { selected, home, color, width, clock }) the map as lines of text
(function () {
  'use strict';
  const fs = undefined, os = undefined, path = require('path');
  const file = () => { throw Error('Unavailable in Eve'); };

  const ZSH = [
    '# cli-kit trail: notes the time, the folder, and the command each time you run one, on this machine only',
    'zmodload zsh/datetime',
    'autoload -Uz add-zsh-hook',
    '_cli_kit_trail_note() { print -r -- "$EPOCHSECONDS"$\'\\t\'"$PWD"$\'\\t\'"${1//$\'\\n\'/ }" >> "${CLI_KIT_TRAIL:-$HOME/.cli-kit-trail}" }',
    'add-zsh-hook preexec _cli_kit_trail_note',
    'trail() { if (( $# )); then command cli-kit trail "$@"; return; fi; local d; d="$(command cli-kit trail --pick)" && [[ -n "$d" ]] && cd -- "$d" }',
    '',
  ].join('\n');

  // the notes file → entries. since is the earliest time to keep, in seconds
  function trailRead(text, since = 0) {
    const out = [];
    for (const line of String(text).split('\n')) { const a = line.indexOf('\t'), b = line.indexOf('\t', a + 1); if (a < 0 || b < 0) continue; const t = Number(line.slice(0, a)); if (!(t >= since)) continue; out.push({ t, dir: line.slice(a + 1, b), cmd: line.slice(b + 1) }); }
    return out;
  }

  // commands in a row in the same folder are one stop
  function trailStops(entries) {
    const stops = [];
    for (const e of entries) { const last = stops[stops.length - 1]; if (last && last.dir === e.dir) { last.count++; last.cmds.push(e.cmd); } else stops.push({ t: e.t, dir: e.dir, count: 1, cmds: [e.cmd] }); }
    return stops;
  }

  const clockOf = t => { const d = new Date(t * 1000), h = d.getHours() % 12 || 12, m = d.getMinutes(); return h + ':' + (m < 10 ? '0' : '') + m; };
  const short = (dir, home) => { if (home && dir === home) return '~'; if (home && dir.startsWith(home + '/')) return dir.slice(home.length + 1); return dir; };
  const fit = (s, n) => (s.length <= n ? s : n < 2 ? s.slice(0, n) : '…' + s.slice(s.length - n + 1));
  // the last three different commands at a stop, oldest first. When they don't fit in n, the oldest go first, then the end is cut
  const recent = (cmds, n) => { const seen = []; for (let i = cmds.length - 1; i >= 0 && seen.length < 3; i--) { const c = cmds[i].trim(); if (c && !seen.includes(c)) seen.unshift(c); }
    while (seen.length > 1 && seen.join(' · ').length > n) seen.shift();
    const s = seen.join(' · '); return s.length <= n ? s : s.slice(0, Math.max(0, n - 1)) + '…'; };

  function trail(stops, { selected = -1, home = '', color = true, width = 44, clock = clockOf, max = 9 } = {}) {
    const tone = (t, c) => (color ? `\x1b[${c}m${t}\x1b[0m` : t), total = stops.reduce((a, s) => a + s.count, 0), W = Math.max(30, width) - (color ? 2 : 0), pad = color ? ' ' : '';   // in color, one space each side, so the bar under the cursor has room
    const first = Math.max(0, Math.min(stops.length - max, selected < 0 ? stops.length - max : selected - (max >> 1))), shown = stops.slice(first, first + max);
    const right = total + (total === 1 ? ' command' : ' commands'), lines = [pad + tone('today', 2) + ' '.repeat(Math.max(1, W - 5 - right.length)) + tone(right, 2)];
    if (first > 0) lines.push(pad + tone(' '.repeat(7) + '┆  ' + first + ' earlier', 2));
    shown.forEach((s, k) => { const i = first + k, sel = i === selected, time = clock(s.t), n = String(s.count), name = fit(short(s.dir, home), W - 11 - n.length - 1);
      const row = ' '.repeat(5 - time.length) + time + '  ' + '●' + '  ' + name + ' '.repeat(Math.max(1, W - 10 - name.length - n.length)) + n;
      lines.push(!color ? (sel ? '>' + row.slice(1) : row) : sel ? `\x1b[7m ${row.slice(0, 7)}●  \x1b[1m${name}\x1b[22m` + ' '.repeat(Math.max(1, W - 10 - name.length - n.length)) + n + ' \x1b[0m' : ` \x1b[2m${row.slice(0, 7)}\x1b[22m\x1b[38;5;33m●\x1b[39m  ${name}` + ' '.repeat(Math.max(1, W - 10 - name.length - n.length)) + `\x1b[2m${n}\x1b[22m\x1b[0m`);
      if (sel) lines.push(pad + tone(' '.repeat(7), 2) + tone(i < stops.length - 1 ? '│' : ' ', '38;5;33') + tone('  ' + recent(s.cmds, W - 10), 2));
      else if (k < shown.length - 1) lines.push(pad + ' '.repeat(7) + tone('│', '38;5;33')); });
    return lines;
  }

  const DEMO = () => { const d = new Date(); d.setHours(9, 12, 0, 0); const t0 = Math.floor(d / 1000), H = '/Users/ben', at = (h, m) => t0 + (h - 9) * 3600 + (m - 12) * 60, many = (t, dir, n, cmds) => Array.from({ length: n }, (_, i) => ({ t: t + i * 20, dir, cmd: cmds[i % cmds.length] }));
    return { home: H, entries: [...many(at(9, 12), H, 3, ['ls', 'git status', 'cd acme-site']), ...many(at(9, 20), H + '/acme-site', 11, ['npm install', 'npm run dev', 'git commit']), ...many(at(11, 45), H + '/Downloads', 2, ['ls', 'open logo.png']), ...many(at(12, 30), H + '/cli-kit', 24, ['git pull', 'npm test', 'git push']), ...many(at(14, 40), H + '/acme-site/src', 8, ['ls', 'code .', 'git diff'])] }; };

  function today() { const d = new Date(); d.setHours(0, 0, 0, 0); return Math.floor(d / 1000); }
  function load() { throw Error('Unavailable in Eve'); }

  // the map on the screen: up and down pick a stop, Enter chooses it. Gives back the stop's folder, or '' when cancelled
  function pick(stops, { out, input, home, color }) {
    return new Promise(done => {
      let sel = stops.length - 1, up = 0;
      const draw = () => { const lines = trail(stops, { selected: sel, home, color, width: Math.min(44, (out.columns || 80) - 1) }).concat(color ? '\x1b[2m ↑ ↓ pick   enter go there   q close\x1b[0m' : '↑ ↓ pick   enter go there   q close'); out.write((up ? `\x1b[${up}A\r` : '') + lines.map(l => l + '\x1b[K\n').join('') + '\x1b[J'); up = lines.length; };
      const close = dir => { input.off('data', onKey); input.setRawMode(false); input.pause(); out.write(`\x1b[${up}A\r\x1b[J\x1b[?25h`); done(dir); };
      const onKey = d => { const k = String(d); if (k === '\x03' || k === 'q' || k === '\x1b') return close(''); if (k === '\r' || k === '\n') return close(stops[sel].dir); if (k === '\x1b[A' || k === '\x1bOA' || k === 'k') sel = Math.max(0, sel - 1); else if (k === '\x1b[B' || k === '\x1bOB' || k === 'j') sel = Math.min(stops.length - 1, sel + 1); else return; draw(); };
      out.write('\x1b[?25l'); input.setRawMode(true); input.resume(); input.on('data', onKey); draw();
    });
  }

  async function main(args = process.argv.slice(2)) { throw Error('Unavailable in Eve'); }

  module.exports = { trail, trailStops, trailRead, trailInit: ZSH, main };

})();
