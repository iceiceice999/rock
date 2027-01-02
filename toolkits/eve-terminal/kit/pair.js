// Copyright (c) 2026 Ben Gordon (Benji, @benjix). MIT license. https://github.com/benjilx/cli-kit
// Multiplayer terminal: someone on your Wi-Fi joins your command line. They get their own colored caret and name tag, and can type and fix the line with you. Only you can run it.
//   cli-kit pair                              prints a join command and copies it. Send it to the other person
//   cli-kit pair 192.168.1.24:51234 k7mq      joins, from their machine
//   cli-kit pair --as Alex ...                the name on your tag        --on 192.168.1.24   the address to listen on        --no-copy   leaves the clipboard alone
// In the line: arrows, word jumps, up and down for earlier lines, Tab for commands and file names. A guest's Enter asks the host to run it.
// How it stays safe: it only listens while it runs, a joiner needs the code, a guest's keys only ever edit the line, and only the host's Enter runs it, on the host's machine.
// Nothing leaves your network and nothing is encrypted, so use it on a network you trust. The guest sees the output of what you run.
// The pieces, as plain functions that only make text:
//   pairKey(state, id, key)                   the shared line after one key from one person. state = { text, at: { id: caret }, seen: [ids who typed] }
//   pairKeys(chunk)                           what a burst of typing means: letters, 'left', 'right', 'home', 'end', 'back', 'del', 'wleft', 'wright', 'wback', 'kill', 'clear', 'up', 'down', 'tab', 'enter', 'int', 'quit'
//   pairView(state, me, { prompt, names, color, width })   { tags, line, col }: the row of name tags, the line itself, and where your own cursor goes
//   pairFill(start, names)                    what Tab adds: the rest of the one name that starts that way, or as far as they all agree
//   pairInvite(address, port, code)           the join command
//   pairClean(text)                           output from the other machine with everything but text, color, and moves within the line taken out
(function () {
  'use strict';
  const os = undefined, path = require('path');
  // one color per seat: the host is seat 0
  const COLORS = [[10, 132, 255], [191, 90, 242], [48, 209, 88], [255, 159, 10], [255, 55, 95]];
  const MOVES = ['left', 'right', 'home', 'end', 'back', 'del', 'wleft', 'wright', 'wback', 'kill'], EXTRA = ['up', 'down', 'tab'], MOST = 2000, SEATS = 4;
  const one = k => typeof k === 'string' && Array.from(k).length === 1 && k.codePointAt(0) >= 32 && k.codePointAt(0) !== 127 && !(k.codePointAt(0) >= 128 && k.codePointAt(0) < 160);

  function pairKey(state, id, key) {
    const chars = Array.from(state.text || ''), at = Object.assign({}, state.at), seen = (state.seen || []).includes(id) ? state.seen.slice() : (state.seen || []).concat([id]), others = Object.keys(at).filter(k => k !== id);
    let p = Math.max(0, Math.min(chars.length, at[id] === undefined ? chars.length : at[id]));
    // where the word before the caret starts
    const back = () => { let q = p; while (q > 0 && chars[q - 1] === ' ') q--; while (q > 0 && chars[q - 1] !== ' ') q--; return q; };
    if (key === 'clear') { for (const k of Object.keys(at)) at[k] = 0; return { text: '', at: Object.assign(at, { [id]: 0 }), seen }; }
    if (one(key)) { if (chars.length < MOST) { chars.splice(p, 0, key); for (const k of others) if (at[k] > p) at[k]++; p++; } }
    else if (key === 'back') { if (p > 0) { chars.splice(p - 1, 1); for (const k of others) if (at[k] >= p) at[k]--; p--; } }
    else if (key === 'del') { if (p < chars.length) { chars.splice(p, 1); for (const k of others) if (at[k] > p) at[k]--; } }
    else if (key === 'wback') { const q = back(), cut = p - q; chars.splice(q, cut); for (const k of others) { if (at[k] >= p) at[k] -= cut; else if (at[k] > q) at[k] = q; } p = q; }
    else if (key === 'kill') { chars.splice(p); for (const k of others) if (at[k] > p) at[k] = p; }
    else if (key === 'left') p = Math.max(0, p - 1);
    else if (key === 'right') p = Math.min(chars.length, p + 1);
    else if (key === 'wleft') p = back();
    else if (key === 'wright') { while (p < chars.length && chars[p] === ' ') p++; while (p < chars.length && chars[p] !== ' ') p++; }
    else if (key === 'home') p = 0;
    else if (key === 'end') p = chars.length;
    else return { text: state.text || '', at, seen: state.seen || [] };
    at[id] = p;
    // someone who has not typed on this line yet waits at its end
    for (const k of Object.keys(at)) if (!seen.includes(k)) at[k] = chars.length;
    return { text: chars.join(''), at, seen };
  }

  const SEQ = { '\x1b[D': 'left', '\x1bOD': 'left', '\x1b[C': 'right', '\x1bOC': 'right', '\x1b[H': 'home', '\x1bOH': 'home', '\x1b[1~': 'home', '\x1b[F': 'end', '\x1bOF': 'end', '\x1b[4~': 'end', '\x1b[3~': 'del',
    '\x1b[A': 'up', '\x1bOA': 'up', '\x1b[B': 'down', '\x1bOB': 'down', '\x1bb': 'wleft', '\x1bf': 'wright', '\x1b[1;3D': 'wleft', '\x1b[1;3C': 'wright', '\x1b[1;5D': 'wleft', '\x1b[1;5C': 'wright', '\x1b\x7f': 'wback' };
  const CTRL = { '\x7f': 'back', '\b': 'back', '\x01': 'home', '\x05': 'end', '\x02': 'left', '\x06': 'right', '\x15': 'clear', '\x03': 'int', '\x04': 'quit', '\r': 'enter', '\n': 'enter', '\t': 'tab', '\x17': 'wback', '\x0b': 'kill', '\x10': 'up', '\x0e': 'down' };
  function pairKeys(chunk) {
    const out = [], s = String(chunk);
    for (let i = 0; i < s.length;) {
      if (s[i] === '\x1b') { const m = /^\x1b(?:\[[0-9;]*[A-Za-z~]|O[A-Za-z]|[bf\x7f])/.exec(s.slice(i, i + 12)); if (m) { if (SEQ[m[0]]) out.push(SEQ[m[0]]); i += m[0].length; } else i++; continue; }
      const ch = String.fromCodePoint(s.codePointAt(i)); i += ch.length;
      if (CTRL[ch]) out.push(CTRL[ch]); else if (one(ch)) out.push(ch);
    }
    return out;
  }

  function pairView(state, me, { prompt = '', names = {}, color = false, width = 0 } = {}) {
    const chars = Array.from(state.text || ''), at = state.at || {}, lead = Array.from(prompt).length, mine = at[me] === undefined ? chars.length : at[me];
    const room = width ? Math.max(8, width - lead - 1) : chars.length + 1, off = mine > room - 1 ? mine - (room - 1) : 0, vis = chars.slice(off, off + room);
    const peers = (state.seen || []).filter(k => k !== me && at[k] !== undefined && at[k] - off >= 0 && at[k] - off <= vis.length).map(k => ({ id: k, pos: at[k] - off })).sort((a, b) => a.pos - b.pos || Number(a.id) - Number(b.id));
    const paint = (s, id) => { const c = COLORS[Number(id) % COLORS.length]; return color ? `\x1b[48;2;${c[0]};${c[1]};${c[2]}m\x1b[97m${s}\x1b[0m` : s; };
    let tags = '', used = 0;
    for (const p of peers) {
      const label = color ? ` ${names[p.id] || 'guest'} ` : (names[p.id] || 'guest'), n = Array.from(label).length; let start = Math.max(lead + p.pos, used ? used + 1 : 0);
      if (width) start = Math.min(start, width - 1 - n);
      if (start < (used ? used + 1 : 0)) continue;
      tags += ' '.repeat(start - used) + paint(label, p.id); used = start + n;
    }
    let line = prompt;
    for (let i = 0; i <= vis.length; i++) { const p = peers.find(q => q.pos === i); if (i === vis.length) { if (p && color) line += paint(' ', p.id); } else line += p && color ? paint(vis[i], p.id) : vis[i]; }
    return { tags, line, col: lead + mine - off };
  }

  // names of folders end in a slash. One match is finished off, with a space after a file; several go as far as they agree
  function pairFill(start, names) {
    const hits = Array.from(new Set(names.filter(n => typeof n === 'string' && n.startsWith(start) && n !== start))).sort();
    if (!hits.length) return '';
    if (hits.length === 1) return hits[0].slice(start.length) + (hits[0].endsWith('/') ? '' : ' ');
    const a = Array.from(hits[0]), b = Array.from(hits[hits.length - 1]); let n = 0; while (n < a.length && n < b.length && a[n] === b[n]) n++;
    return a.slice(0, n).join('').slice(start.length);
  }

  const pairInvite = (address, port, code) => `cli-kit pair ${address}:${port} ${code}`;
  const pairClean = text => String(text).replace(/\x1b\[[0-?]*[ -\/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)?|\x1b[^\n]?|[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, m => (/^\x1b\[[0-9;]*[mKABCDG]$/.test(m) ? m : ''));
  const pairName = s => (String(s === undefined || s === null ? '' : s).replace(/[^A-Za-z0-9 _.-]/g, '').trim().slice(0, 12).trim()) || 'guest';
  const pairPrompt = (user, host, cwd, home) => `${user}@${String(host).split('.')[0]} ${cwd === home ? '~' : path.basename(cwd) || '/'} % `;

  const lan = () => { throw Error('Unavailable in Eve'); };
  const me = () => { throw Error('Unavailable in Eve'); };
  const dot = (id, color) => { const c = COLORS[Number(id) % COLORS.length]; return color ? `\x1b[38;2;${c[0]};${c[1]};${c[2]}m●\x1b[0m` : '●'; };
  function clip(text) { throw Error('Unavailable in Eve'); }
  // what Tab adds for the word before a caret: a command for the first word, a file or folder for the rest. Names that would need quoting are left out
  const PLAIN = /^[A-Za-z0-9._@%+=:,-]+\/?$/; let cmds = null;
  function complete(text, caret) { throw Error('Unavailable in Eve'); }
  // one message per line, as JSON
  const wire = (sock, onMsg) => { let buf = ''; sock.setEncoding('utf8'); sock.on('data', d => { buf += d; if (buf.length > 262144) return sock.destroy(); let i; while ((i = buf.indexOf('\n')) >= 0) { const raw = buf.slice(0, i); buf = buf.slice(i + 1); let m; try { m = JSON.parse(raw); } catch (e) { continue; } if (m && typeof m === 'object') onMsg(m); } }); };
  const send = (sock, m) => { try { sock.write(JSON.stringify(m) + '\n'); } catch (e) {} };
  // the two rows of a prompt: name tags above, the line below. The cursor rests on the line
  const paintRows = (ui, v) => ui.write('\r\x1b[1A' + v.tags + '\x1b[K\r\n' + v.line + '\x1b[K\r' + (v.col ? `\x1b[${v.col}C` : ''));
  // a short word after the line, gone at the next key
  const aside = (ui, state, id, text) => ui.write('\x1b7' + `\x1b[${Math.max(0, Array.from(state.text).length - (state.at[id] || 0)) + 2}C` + text + '\x1b[K\x1b8');

  function pairHost({ on, copy = true, name, ui = process.stdout, input = process.stdin } = {}) { throw Error('Unavailable in Eve'); }

  function pairJoin(address, port, code, { name, ui = process.stdout, input = process.stdin } = {}) { throw Error('Unavailable in Eve'); }

  async function main(args = process.argv.slice(2)) { throw Error('Unavailable in Eve'); }

  module.exports = { pairKey, pairKeys, pairView, pairFill, pairInvite, pairClean, pairName, pairPrompt, pairHost, pairJoin, main };

})();
