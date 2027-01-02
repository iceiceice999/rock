// Copyright (c) 2026 Ben Gordon (Benji, @benjix). MIT license. https://github.com/benjilx/cli-kit
// What is taking up your disk, as bubbles. The bigger the folder, the bigger the bubble. Pop one, and it goes to the Trash
// Run it:  node bubbles.js [folder]          made-up folders:  node bubbles.js --demo
//   bubblesStart(items)     bubblesStep(state, dt)     bubblesLines(state, { bg, color })     30 lines, 47 wide. An item is { name, bytes }
//   bubblesAt(state, x, y)     bubblesPick(state, bubble)     bubblesPop(state)
(function () {
  'use strict';
  const { sheet, sheetRun } = require('./sheet.js'), { rnd, clamp, ease, mod, hyp, sin, WHITE, GREEN } = require('./glitch.js').glitchPen;
  const floor = Math.floor, abs = Math.abs, cos = Math.cos, PI = Math.PI, DIM = [150, 150, 150], W = 47, H = 52, mix = (a, b, p) => a.map((v, i) => v + (b[i] - v) * p);
  const HUE = [[92, 200, 255], [255, 128, 150], [255, 206, 92], [110, 232, 160], [255, 158, 88], [130, 170, 255], [120, 236, 226], [255, 178, 200]];
  const size = b => { const u = ['B', 'KB', 'MB', 'GB', 'TB']; let i = 0; while (b >= 999.5 && i < 4) { b /= 1000; i++; } return `${i > 1 && b < 99.95 ? b.toFixed(1) : Math.round(b)} ${u[i]}`; };
  function bubblesStart(items) {
    const top = items.filter(v => v.bytes > 0).sort((a, b) => b.bytes - a.bytes).slice(0, 11), sum = top.reduce((s, v) => s + v.bytes, 0) || 1, k = Math.sqrt(W * H * .56 / PI / top.reduce((s, v) => s + Math.max(v.bytes / sum, .012), 0));
    return { t: 0, total: items.reduce((s, v) => s + v.bytes, 0), freed: 0, last: null, on: null, drops: [], list: top.map((v, i) => { const a = i * 2.4, r = Math.max(2.6, Math.min(14.5, k * Math.sqrt(Math.max(v.bytes / sum, .012)))); return { ...v, r, x: W / 2 + cos(a) * (4 + i * 2), y: H / 2 + sin(a) * (4 + i * 2), vx: 0, vy: 0, hue: HUE[i % HUE.length], i }; }) };
  }
  function bubblesStep(s, dt) { // they drift to the middle, and push each other out of the way
    s.t += dt; const L = s.list; for (const b of L) { const pull = 2.6; b.vx += ((W / 2 - b.x) * pull + 5 * sin(s.t * .9 + b.i * 2)) * dt; b.vy += ((H / 2 - b.y) * pull * .8 + 5 * cos(s.t * .8 + b.i * 1.3)) * dt; b.vx *= Math.exp(-dt * 2.2); b.vy *= Math.exp(-dt * 2.2); b.x += b.vx * dt; b.y += b.vy * dt; b.grow = Math.min(1, (b.grow || 0) + dt * 2.5); }
    for (let k = 0; k < 6; k++) { for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) { const a = L[i], b = L[j], dx = b.x - a.x, dy = b.y - a.y, d = hyp(dx, dy) || .01, gap = a.r + b.r + .5 - d; if (gap <= 0) continue; const m = a.r ** 2 + b.r ** 2, p = gap * .5, ux = dx / d, uy = dy / d, wa = b.r ** 2 / m, wb = a.r ** 2 / m; a.x -= ux * p * wa * 1.6; a.y -= uy * p * wa * 1.6; b.x += ux * p * wb * 1.6; b.y += uy * p * wb * 1.6; const v = (b.vx - a.vx) * ux + (b.vy - a.vy) * uy; if (v < 0) { a.vx += ux * v * wa; a.vy += uy * v * wa; b.vx -= ux * v * wb; b.vy -= uy * v * wb; } } for (const b of L) { b.x = Math.max(b.r, Math.min(W - b.r, b.x)); b.y = Math.max(b.r, Math.min(H - b.r, b.y)); } }
    for (const d of s.drops) { d.a += dt; d.x += d.vx * dt; d.y += d.vy * dt; d.vy += 46 * dt; } s.drops = s.drops.filter(d => d.a < d.life); return s;
  }
  const bubblesAt = (s, x, y) => s.list.find(b => hyp(x - b.x, y * 2 - b.y) < b.r + .3) || null, bubblesPick = (s, b) => { s.on = b || null; if (b) s.last = null; return s; };
  function bubblesPop(s) { const b = s.on; if (!b) return null; s.list = s.list.filter(v => v !== b); s.on = null; s.freed += b.bytes; s.last = b; const n = floor(18 + b.r * 5); for (let i = 0; i < n; i++) { const a = i / n * 2 * PI + rnd(i, 3), v = 14 + 34 * rnd(i, 4); s.drops.push({ x: b.x + cos(a) * b.r * .95, y: b.y + sin(a) * b.r * .95, vx: cos(a) * v, vy: sin(a) * v - 10, a: 0, life: .35 + .5 * rnd(i, 5), hue: b.hue }); } for (const q of s.list) { const dx = q.x - b.x, dy = q.y - b.y, d = hyp(dx, dy) || 1, k = 260 / (d + 6); q.vx += dx / d * k; q.vy += dy / d * k; } return b; }
  const cut = (n, w) => ([...n].length <= w ? n : [...n].slice(0, Math.max(1, w - 1)).join('') + '…');
  function bubblesLines(s, { bg = [40, 40, 40], color, foot = null } = {}) {
    const g = sheet(W, 30); for (const b of s.list) { const on = s.on === b, sw = on ? 1 + .035 * sin(s.t * 9) : 1, wob = clamp(hyp(b.vx, b.vy) / 60) * .12, r = b.r * ease(b.grow || 0) * sw; if (r < .6) continue;
      g.box(b.x - r - 2, b.y - r - 2, 2 * r + 4, 2 * r + 4, (u, v) => { const x = floor(b.x - r - 2) + floor(u) + .5 - b.x, y = floor(b.y - r - 2) + floor(v) + .5 - b.y, an = Math.atan2(y, x), rr = r * (1 + wob * cos(2 * an + s.t * 8) + .012 * sin(3 * an + s.t * 2 + b.i)), d = hyp(x, y) / rr, edge = clamp((1 - d) * rr + .5); if (edge <= 0) return null; const film = mix(b.hue, HUE[(b.i + 3) % 8], .5 + .5 * sin(an * 2 + s.t * 1.1 + b.i)), rim = clamp(1 - (1 - d) * rr / (1.5 + r * .1)); let c = mix(b.hue, bg, .36 - .2 * d), a = (.34 + .3 * d * d) * edge; if (rim > 0) { c = mix(c, on ? WHITE : film, rim * .9); a = Math.max(a, (.55 + .45 * rim) * edge); }
        const hx = x / rr + .42, hy = y / rr + .5, sp = clamp(1.25 - hyp(hx * 1.1 + hy * .5, hy * 1.7 - hx * .5) * 5.4); if (r > 3 && sp > 0) { c = mix(c, WHITE, sp); a = Math.max(a, sp * .95); } return [...c, a]; }); }
    for (const d of s.drops) g.px(d.x, d.y, mix(d.hue, WHITE, .4), 1 - (d.a / d.life) ** 2);
    for (const b of s.list) { if ((b.grow || 0) < 1) continue; const row = Math.round(b.y / 2 - .5), big = b.r > 7, span = q => floor(2 * Math.sqrt(Math.max(0, b.r ** 2 - (q * 2 + 1 - b.y) ** 2)) - 1.4), put = (q, w, c) => { const t = cut(w, span(q)); if ([...t].length > 2) g.say(Math.round(b.x - [...t].length / 2), q, t, c); }; if (span(row) < 5) continue; put(big ? row - 1 : row, b.name, WHITE); if (big) put(row + (big ? 0 : 1), size(b.bytes), mix(b.hue, WHITE, .72)); }
    const line = foot || (s.on ? [[s.on.name, WHITE], [`  ${size(s.on.bytes)}`, WHITE], ['   click again to pop', DIM]] : s.last ? [['✔ ', GREEN], [`${s.last.name} is in the Trash`, WHITE], ['   u to undo', DIM]] : [[size(s.total - s.freed), WHITE], [' in here', DIM]]); let x = 0; for (const [w, c] of line) { g.say(x, 27, w, c); x += [...w].length; } if (s.freed) g.say(0, 28, `${size(s.freed)} back`, DIM); return g.lines({ bg, color });
  }
  const bubblesSample = () => [['Movies', 18.4], ['node_modules', 26.2], ['Photos', 14.1], ['Downloads', 11.8], ['.cache', 6.9], ['Music', 5.2], ['Xcode', 9.6], ['Docker', 7.7], ['.npm', 2.4], ['logs', 3.1], ['tmp', 1.2]].map(([name, g]) => ({ name, bytes: g * 1e9 }));
  // asks du for each thing in the folder, a few at a time
  function bubblesRead(dir, each) { throw Error('Unavailable in Eve'); }
  // things that stay where they are, whatever you click
  const KEEP = new Set(['Library', 'Applications', 'Desktop', 'Documents', 'System', 'Users', 'usr', 'bin', 'etc', 'var', 'private', '.git', '.ssh', '.gnupg', '.config', '.zshrc', '.bashrc', '.profile', '.local', '.aws', '.kube', '.docker', '.claude', '.codex', '.password-store', 'home', 'root', 'boot', 'dev', 'proc', 'sys', 'run', 'lib', 'lib64', 'sbin', 'opt', 'srv', 'Volumes']);
  async function main(args = process.argv.slice(2)) { throw Error('Unavailable in Eve'); }
  module.exports = { bubblesStart, bubblesStep, bubblesLines, bubblesAt, bubblesPick, bubblesPop, bubblesRead, bubblesSample, main };

})();
