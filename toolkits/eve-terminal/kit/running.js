// Copyright (c) 2026 Ben Gordon (Benji, @benjix). MIT license. https://github.com/benjilx/cli-kit
// The coding agents running in your terminals right now: a face for each, in its own color, and how long it has been going
// Try it:  node running.js
//   runningRead()                              who is running on this computer, the longest first: [{ id, name, seconds }], or null if it cannot tell
//   runningStep(state, list, dt)               moves the faces up and down as agents come and go. state starts as {}
//   runningLines(t, list, state, { bg, color }) 26 lines, 47 wide
(function () {
  'use strict';
  const { sheet, sheetRun } = require('./sheet.js'), { rnd, clamp, ease, mod, hyp, sin, WHITE, RED, CYAN, GRAY } = require('./glitch.js').glitchPen;
  const abs = Math.abs, floor = Math.floor, DIM = [150, 150, 150];
  const big = (s, row, fn, t, torn, seed = 0) => { const T = floor(t * 14), K = 60 / 94; for (let j = 0; j < 20; j++) { const cut = torn ? Math.round((rnd(floor(j / 4) + seed, T) - .5) * 20) : 0; for (let i = 0; i < 94; i++) { const at = q => (q < 0 || q >= 94 ? null : fn((q + .5) * K - 30, (j - 9.5) * K)), c = at(i - cut); if (c) s.dot(i, j + row * 4, c, c[3] || 0); else if (torn) { const a = at(i - cut - 3), b = at(i - cut + 3); if (a) s.dot(i, j + row * 4, CYAN, 0); else if (b) s.dot(i, j + row * 4, RED, 0); } } } };
  const AGENTS = { claude: 'Claude Code', codex: 'Codex', grok: 'Grok Build', opencode: 'OpenCode', gemini: 'Gemini CLI', agy: 'Antigravity', antigravity: 'Antigravity', aider: 'Aider', amp: 'Amp' };
  // a color for each, close to its own
  const TINT = { 'Claude Code': [232, 125, 88], Codex: [48, 209, 88], 'Grok Build': [255, 255, 255], OpenCode: [255, 69, 58], 'Gemini CLI': [80, 214, 240], Antigravity: [86, 146, 255], Aider: [150, 222, 84], Amp: [255, 204, 64] };
  function runningList(comm, args = '') { // from two lists of what is running: number, parent, how long, and program, and then number and the whole command
    const full = {}, all = {}; for (const l of args.split('\n')) { const m = /^\s*(\d+)\s+(.*)$/.exec(l); if (m) full[m[1]] = m[2]; }
    for (const l of comm.split('\n')) { const m = /^\s*(\d+)\s+(\d+)\s+(?:(\d+)-)?(?:(\d+):)?(\d+):(\d+)\s+(.*?)\s*$/.exec(l); if (!m) continue; let n = m[7].split('/').pop(); if (/^(node|bun|deno|python[\d.]*|Python)$/.test(n)) { const w = (full[m[1]] || '').split(/\s+/).slice(1).find(v => v[0] !== '-'); n = w ? w.split('/').pop().replace(/\.(js|mjs|cjs|py)$/, '') : n; } all[m[1]] = { id: m[1], up: m[2], seconds: (+m[3] || 0) * 86400 + (+m[4] || 0) * 3600 + +m[5] * 60 + +m[6], kind: Object.hasOwn(AGENTS, n) ? n : null }; }
    return Object.values(all).filter(a => { if (!a.kind) return false; let p = all[a.up]; for (let i = 0; p && i < 40; i++) { if (p.kind === a.kind) return false; p = all[p.up]; } return true; }).map(a => ({ id: a.id, name: AGENTS[a.kind], seconds: a.seconds })).sort((a, b) => b.seconds - a.seconds); // a helper that an agent started is not one more agent
  }
  const ps = list => { throw Error('Unavailable in Eve'); };
  async function runningRead() { const [a, b] = await Promise.all([ps('pid=,ppid=,etime=,comm='), ps('pid=,args=')]); return a === null ? null : runningList(a, b || ''); }
  const AT = [0, -12, 12, -22, 22, -6, 6, -17, 17], ago = v => { v = floor(v); const h = floor(v / 3600), m = floor(v / 60); return h ? `${h}h ${String(m % 60).padStart(2, '0')}m` : m ? `${m}m ${String(v % 60).padStart(2, '0')}s` : `${v}s`; };
  // each agent keeps its own place on the wall. s is { slots }, and list is who is there now
  function runningStep(s, list, dt) { const slots = s.slots || (s.slots = []), here = new Set(list.map(a => a.id)); list.forEach(a => { if (!slots.some(v => v && v.id === a.id)) { let i = 0; while (slots[i]) i++; slots[i] = { id: a.id, name: a.name, up: 0 }; } }); slots.forEach((v, i) => { if (!v) return; v.up = clamp(v.up + (here.has(v.id) ? dt / .4 : -dt / .3)); if (!v.up && !here.has(v.id)) slots[i] = null; }); return s; }
  function runningLines(t, list, state, o = {}) {
    const tall = o.tall !== false, s = sheet(47, tall ? 25 : 16), n = list.length, slots = state.slots || [];
    const draw = (x, y) => { for (let i = AT.length - 1; i >= 0; i--) { const up = slots[i] ? slots[i].up : 0; if (up < .02) continue; const back = i > 4 ? .8 : 1, X = (x - AT[i] - .5 * sin(t * 1.3 + i * 2)) / back, Y = y - 11 * (1 - ease(up)) - (i % 2 ? .6 : 0) - .3 * sin(t * 2 + i), head = hyp(X / 3.1, (Y + 2) / 3.3) < 1; if (!head && !(Y > 1.2 && abs(X) < 5.4 && hyp(X / 5.4, (Y - 5.6) / 4.4) < 1)) continue; if (head && abs(Y + 2.2) < .75 && abs(abs(X) - 1.35) < .75 && mod(t + i * 1.3, 2.7) > .12) return null; const c = TINT[slots[i].name] || WHITE, far = i > 4 ? .84 : i % 2 ? .9 : 1; return [c[0] * far, c[1] * far, c[2] * far, i > 4 ? 1 : i === 0 ? 4 : 3]; } return y > 5.4 ? [...GRAY, 0] : null; };
    big(s, 0, draw, t, mod(floor(t * 12), 31) < 1, 3); s.say(0, 6, `${n} ${n === 1 ? 'agent' : 'agents'} running`, WHITE); const room = 8, more = n > room ? n - room + 1 : 0, gap = tall ? 2 : 1; list.slice(0, more ? room - 1 : room).forEach((a, i) => { s.say(0, 8 + i * gap, a.name, TINT[a.name] || WHITE); s.say(32, 8 + i * gap, ago(a.seconds), DIM); }); if (more) s.say(0, 8 + (room - 1) * gap, `and ${more} more`, DIM); return ['', ...s.lines(o)];
  }
  // made-up agents, for the picture. The clocks are real ones
  const runningSample = t => [['Claude Code', 4331, -9, 9], ['Codex', 1583, -9, 5.2], ['Antigravity', 492, -9, 9], ['Grok Build', 0, .9, 9], ['Claude Code', 0, 2.2, 9], ['OpenCode', 0, 3.6, 9]].map(([name, was, from, to], id) => ({ id, name, from, to, seconds: from < 0 ? was + t : t - from })).filter(a => t >= a.from && t < a.to);
  async function main(args = process.argv.slice(2)) { throw Error('Unavailable in Eve'); }
  module.exports = { runningRead, runningStep, runningLines, runningList, runningSample, runningPen: { TINT, ago }, main };

})();
