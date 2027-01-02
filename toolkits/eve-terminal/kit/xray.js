// Copyright (c) 2026 Ben Gordon (Benji, @benjix). MIT license. https://github.com/benjilx/cli-kit
// The coding agents running on this computer, under an X-ray. Each one has its own color, and its heart slows down as its session limit runs out, and stops at zero
// Try it:  node xray.js
//   xrayRead()                              who is running: [{ id, name, seconds, cpu, left, resets }]. left is the percent of the session limit that is left, and resets is seconds from now
//                                           Claude Code tells its status line, so that one needs cli-kit statusline. Codex saves it. For the others left is null: it shows how long they have been going, and the heart goes by how hard they work
//   xrayStart()     xrayStep(s, list, seconds)     xrayLines(s, list, { bg, color })      five agents at most, 27 lines, 47 wide
(function () {
  'use strict';
  const { sheet, sheetRun } = require('./sheet.js'), { paint, rnd, clamp, mod, hyp, sin, WHITE, RED, CYAN } = require('./glitch.js').glitchPen, { skull } = require('./bones.js').bonesPen, { runningRead, runningPen: { TINT, ago } } = require('./running.js');
  const abs = Math.abs, floor = Math.floor, DIM = [150, 150, 150], SCAN = 1.5, MOST = 5;
  function xrayLoad(text, ids) { // adds up an agent and all it started, from a list of number, parent, and percent
    const kids = {}, own = {}; for (const l of text.split('\n')) { const m = /^\s*(\d+)\s+(\d+)\s+([\d.,]+)/.exec(l); if (!m) continue; own[m[1]] = parseFloat(m[3].replace(',', '.')); (kids[m[2]] = kids[m[2]] || []).push(m[1]); }
    return ids.map(id => { let sum = 0; const go = [id], seen = new Set(); while (go.length) { const k = go.pop(); if (seen.has(k)) continue; seen.add(k); sum += own[k] || 0; go.push(...(kids[k] || [])); } return sum; });
  }
  // the session limit as each agent last said it: { left, resets }, or null. Once it has reset, all of it is back
  const limit = (used, at, now) => typeof used !== 'number' || !isFinite(used) || !(at > 0) ? null : at <= now ? { left: 100, resets: null } : { left: 100 * clamp(1 - used / 100), resets: at - now };
  function xrayLimit(name, now = Date.now() / 1000) { throw Error('Unavailable in Eve'); }
  // on Linux ps only gives the average since a program started, so there it compares two looks at how much work each one has done, in hundredths of a second
  let last = null;
  function xrayWork(dir = '/proc', now = Date.now() / 1000) { throw Error('Unavailable in Eve'); }
  const load = () => { throw Error('Unavailable in Eve'); };
  async function xrayRead() { const list = await runningRead(); if (!list) return null; let out = ''; try { out = await load(); } catch (e) { /* no pulse, then */ } const cpu = xrayLoad(out, list.map(a => a.id)); return list.map((a, i) => ({ ...a, cpu: cpu[i], left: null, resets: null, ...xrayLimit(a.name) })); }
  const rate = a => a.left == null ? 48 + 100 * clamp(a.cpu / 100) ** .6 : a.left > 0 ? 34 + 60 * clamp(a.left / 100) ** .6 : 0; // beats a minute
  const xrayStart = () => ({ t: 0, who: {} });
  function xrayStep(s, list, dt) { s.t += dt; const here = new Set(list.map(a => String(a.id))); for (const a of list) { const w = s.who[a.id] || (s.who[a.id] = { born: s.t, beat: rnd(Object.keys(s.who).length, 5), rate: rate(a) || 34, gone: rate(a) ? 0 : 9 }); w.low = a.left != null && a.left < 15; if (rate(a)) { w.gone = 0; w.rate += (rate(a) - w.rate) * (1 - Math.exp(-dt * 4)); w.beat += dt * w.rate / 60; } else w.gone += dt; } for (const id in s.who) if (!here.has(id)) delete s.who[id]; return s; }
  // a skull, a rib cage with the heart in it, and the heartbeat. The scan goes along once, and shows the bones where it has been
  const HEART = (x, y) => y < 0 ? hyp(abs(x) - 1.9, y + .9) < 2.3 : abs(x) < 4.1 - y * .98 && y < 4.4;
  const PULSE = [[0, 0], [1.4, -4.8], [3.2, 3.4], [4.6, 0]], pulse = d => { for (let i = 1; i < 4; i++) if (d < PULSE[i][0]) { const [a, b] = PULSE[i - 1], [c, e] = PULSE[i]; return b + (e - b) * (d - a) / (c - a); } return 0; };
  function body(t, w, ink) {
    const age = t - w.born, scan = -30 + 62 * clamp(age / SCAN), dead = w.gone > 0, p = mod(w.beat, 1), kick = dead ? 0 : p < .2 ? sin(p / .2 * Math.PI) : p > .28 && p < .46 ? .5 * sin((p - .28) / .18 * Math.PI) : 0, size = .86 + .3 * kick, gap = Math.max(6, 12 * 60 / w.rate), at = x => { const d = 29 - x - w.gone * 12; return dead && d < 0 ? 0 : pulse(mod(w.beat - d / gap, 1) * gap); }; // a heart that has stopped leaves a flat line
    const flesh = (x, y) => hyp((x + 21) / 8, y / 5.9) < 1 || (x > -15 && x < -10 && abs(y) < 2.4) || (x >= -11 && x < 11 && abs(y) < 5.8 - 1.4 * clamp((x - 2) / 9));
    return (x, y) => { if (age < SCAN + .1 && abs(x - scan) < .8) return [...CYAN, 9]; if (x > scan) return flesh(x, y) ? [...ink, 2] : null;
      const k = skull(x + 21, y, { jaw: w.low ? .9 * kick : 0, shut: dead }); if (k >= 0) return k ? [...ink, 4] : null; const hx = x, hy = y + .4; if (HEART(hx / size, hy / size)) return dead ? [...DIM, 8] : [...RED, 8]; if (abs(x) < 6 && abs(y) < 5) return abs(x) < 1.1 && abs(y) > 4.9 ? [...ink, 3] : null;
      if (abs(y) < .9 && x > -13.5 && x < 13) return [...ink, 3]; for (const [cx, h] of [[-10.5, 4.4], [-7, 5.4], [6.4, 5.2], [10, 4]]) if (abs(y) < h && abs(x - cx - 1.6 * (y / h) ** 2) < 1) return [...ink, 3];
      if (x > 14.5 && x < 29.5) { const a = at(x - .5), b = at(x + .5); if (y > Math.min(a, b) - .6 && y < Math.max(a, b) + .6) return [...RED, 5]; } return null; };
  }
  function xrayLines(s, list, o = {}) {
    const tall = o.tall !== false, most = tall ? MOST : 4, g = sheet(47, tall ? 27 : 22), T = floor(s.t * 12), top = list.slice(0, most), foot = tall ? 26 : 21;
    top.forEach((a, i) => { const w = s.who[a.id]; if (!w) return; const y = i * 5, ink = TINT[a.name] || WHITE, said = a.left != null, left = said ? Math.ceil(a.left - 1e-9) : 0; g.say(0, y, a.name, ink); paint(g, y + 1, 1, body(s.t, w, ink), { t: s.t, i: i + 131, torn: s.t - w.born > SCAN && mod(T + i * 5 + 3, 33) < 1, shaky: .5 }); if (said) g.say(32, y + 2, `${left}% left`, left <= 20 ? RED : WHITE); if (!said || a.resets != null) g.say(32, y + (said ? 3 : 2), said ? `resets ${ago(a.resets)}` : ago(a.seconds), DIM); });
    g.say(0, foot, `${list.length} ${list.length === 1 ? 'agent' : 'agents'} running`, WHITE); if (list.length > most) g.say(18, foot, `and ${list.length - most} not shown`, DIM); return g.lines(o);
  }
  // made-up agents, for the picture. The clocks are real ones
  const xraySample = t => [['Claude Code', 10032, 62, 61, 4.6], ['Codex', 15741, 88, 88, 9], ['Antigravity', 3927, 34, 33, 5.4], ['Grok Build', 2304, 9, 8, 2.4], ['OpenCode', 727, 1, 0, 3.2]].map(([name, resets, a, b, at], id) => ({ id, name, seconds: 60 + t, cpu: 0, left: t < at ? a : b, resets: resets - t }));
  async function main(args = process.argv.slice(2)) { throw Error('Unavailable in Eve'); }
  module.exports = { xrayRead, xrayLoad, xrayWork, xrayLimit, xrayStart, xrayStep, xrayLines, xraySample, main };

})();
