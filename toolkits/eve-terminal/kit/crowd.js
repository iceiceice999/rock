// Copyright (c) 2026 Ben Gordon (Benji, @benjix). MIT license. https://github.com/benjilx/cli-kit
// Every test that passes is another face in a dark room. When one fails, they all turn and look at it
// Watch it:  node crowd.js          around your tests:  node crowd.js npm test
//   crowdRead(text)     the tests in what a command printed: [{ name, ok }]     crowdLines(t, tests, { end, bg, color })     30 lines, 47 wide. Each test has an at, when it came in
(function () {
  'use strict';
  const { sheet, sheetRun } = require('./sheet.js'), { rnd, near, clamp, ease, mod, hyp, sin, WHITE, RED, GREEN } = require('./glitch.js').glitchPen;
  const abs = Math.abs, floor = Math.floor, DIM = [150, 150, 150], ROWS = 5;
  // where everyone stands: five rows, and every other one is moved over. The back is smaller and darker
  const SEATS = []; for (let r = 0; r < ROWS; r++) for (let c = 0; c < (r % 2 ? 6 : 5); c++) SEATS.push({ r, x: (r % 2 ? 7.75 : 15.6) + c * 15.7, y: 13 + r * 19.6, k: .86 + .035 * r });
  const MID = SEATS.findIndex(s => s.r === 2 && abs(s.x - 47) < 1), ORDER = SEATS.map((_, i) => i).filter(i => i !== MID).sort((a, b) => rnd(a, 77) - rnd(b, 77)); // the middle one is for the first test that fails
  function crowdLines(t, tests, { end = null, bg, color, note = null } = {}) {
    const g = sheet(47, 30), B = floor(t * 9), T = floor(t * 12), good = tests.filter(v => v.ok && v.at <= t), bad = tests.filter(v => !v.ok && v.at <= t), first = bad[0], since = first ? t - first.at : -1, u = end !== null && t >= end ? t - end : -1, party = u >= 0 && !bad.length && good.length > 0, look = SEATS[MID], sits = new Map(), full = ORDER.length;
    good.slice(-full).forEach((v, i) => sits.set(ORDER[good.length > full ? (good.length - full + i) % full : i], v)); bad.slice(1, 9).forEach((v, i) => sits.set(ORDER[full - 1 - i], v)); if (first) sits.set(MID, first); else if (good.length > full) sits.set(MID, good[0]);
    // people in front cover the ones behind them. Each dot is a color and whether it is part of an eye, or null
    const HIGH = 106, grid = new Array(94 * HIGH).fill(null), torn = since >= .05 && since < .3;
    SEATS.forEach((seat, i) => { const v = sits.get(i); if (!v) return; const q = t - v.at, red = !v.ok, k = seat.k * (red ? 1.12 : 1), rise = (1 - ease(clamp(q / .22))) * 20, turn = since < 0 || i === MID ? 0 : ease(clamp((since - .12 - .22 * rnd(i, 4)) / .16)), hop = party ? 3.4 * abs(sin(u * 7 + rnd(i, 9) * 3)) * clamp(1.4 - u) : 0, cx = seat.x + (red ? 0 : .9 * sin(t * 1.1 + i * 2)), cy = seat.y + rise - hop, dx = look.x - seat.x, dy = look.y - seat.y, far = hyp(dx, dy) || 1;
      const idle = floor(t * .9 + rnd(i, 3) * 7), gx = (1 - turn) * (rnd(i, idle) - .5) * 2 + turn * dx / far * 1.55, gy = turn * dy / far * 1.45, shade = 50 + seat.r * 11, skin = red ? [168, 8, 26] : [shade, shade, shade + 8], w = red ? 255 : 158 + seat.r * 24, glow = [w, w, w], shut = q > .4 && !turn && !red && mod(t + rnd(i, 6) * 4, 3.1) < .12, lean = turn * dx / far * 2.2, wide = red ? 3.1 : 2.75;
      for (let y = floor(cy - 11); y < Math.min(HIGH, cy + 15); y++) { if (y < 0) continue; const j = (rnd(B, y + i) - .5) * .7; for (let x = Math.max(0, floor(cx - 13)); x < Math.min(94, cx + 14); x++) { const X = (x - cx - lean + j) / k, Y = (y - cy) / k, bx = (x - cx + j) / k, head = hyp(X / 7.4, Y / 9.2) < 1; if (!head && !(Y > 7 && hyp(bx / 10.6, (Y - 17) / 9.4) < 1)) continue;
        let c = [skin, 0]; if (head) { const side = X - gx * .4 > 0 ? 1 : -1, ex = X - gx * .4 - side * 3.35, ey = Y + .8 - gy * .3, r = hyp(ex, ey); if (r < wide + .9) c = shut ? (abs(ey) < .7 && r < wide ? [glow, 1] : null) : r < wide && hyp(ex - gx, ey - gy) > 1.25 ? [glow, 1] : null; else if (party && abs(X) < 4 && Y > 3.6 - X * X * .1 && Y < 5.8 - X * X * .16) c = [glow, 1]; else if (red && hyp(X / 2.2, (Y - 5.4) / 1.9) < 1) c = null; }
        grid[y * 94 + x] = c; } } });
    // a character has one color, so an eye keeps its character to itself
    for (let cy = 0; cy < 27; cy++) for (let cx = 0; cx < 47; cx++) { const d = []; for (let y = 0; y < 4; y++) for (let x = 0; x < 2; x++) { const Y = cy * 4 + y; if (Y >= HIGH) continue; const off = torn ? near((rnd(T, floor(Y / 6)) - .5) * 26) : 0, X = cx * 2 + x - off, c = X >= 0 && X < 94 ? grid[Y * 94 + X] : null; if (c) d.push([cx * 2 + x, Y, c]); } const eye = d.some(v => v[2][1]); for (const [x, y, c] of d) if (!eye || c[1]) g.dot(x, y, c[0]); }
    if (first && since > .06 && since < .5) for (let a = 0; a < 80; a++) { const an = a / 80 * Math.PI * 2, r = 12 + since * 90; if (mod(a, 8) < 5) g.dot(look.x + r * Math.cos(an), look.y + r * sin(an), RED, 60); }
    const say = (y, parts) => { let x = 0; for (const [w, c] of parts) { g.say(x, y, w, c); x += [...w].length; } }; for (let x = 0; x < 47; x++) for (const y of [27, 28]) g.say(x, y, '\u00a0', null);
    say(27, [[party && u > .2 ? '✔ ' : '', GREEN], [`${good.length} passed`, WHITE], ...(!tests.length && note ? [['   ' + note.slice(0, 34), DIM]] : [])]); if (first) say(28, [['✖ ', RED], [`${bad.length} failed`, RED], ['  ' + first.name.slice(0, 33 - String(bad.length).length), WHITE]]); return g.lines({ bg, color }).map(l => l.replace(/\u00a0/g, ' '));
  }
  // reads what jest, vitest, mocha, node, pytest, go, cargo, and TAP print
  function crowdRead(text) {
    const out = [], files = [], add = (ok, name, to = out) => to.push({ ok, name: (name || 'a test').replace(/\s*[([]?\d+(?:\.\d+)?\s?m?s[)\]]?\s*$/, '').replace(/\s+/g, ' ').trim() || 'a test' }); let m, yes = 0;
    for (const raw of String(text).replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '').split(/[\r\n]+/)) { const l = raw.replace(/\s+$/, ''); if (/^\s*(?:. )?(?:failing tests:?|Failed Tests\b.*|Summary of all failing tests|failures:|\d+ (?:passing|failing)\b.*|=+ (?:FAILURES|ERRORS|short test summary info) =+)$/i.test(l) || /^⎯+ Failed Tests/.test(l)) break;
      if ((m = l.match(/^\s*(ok|not ok) \d+(?:\s*-)?\s*(.*)$/))) { if (!/# (?:SKIP|TODO)/i.test(m[2])) add(m[1] === 'ok', m[2].replace(/\s*#.*$/, '')); } else if ((m = l.match(/^\s*([✓✔√✕✖✗×])\s+(.+)$/))) add('✓✔√'.includes(m[1]), m[2]); else if ((m = l.match(/^\s*--- (PASS|FAIL): (\S+)/))) add(m[1] === 'PASS', m[2]); else if ((m = l.match(/^test (.+) \.\.\. (ok|FAILED)$/))) add(m[2] === 'ok', m[1]);
      else if ((m = l.match(/^(\S+::.+?) (PASSED|FAILED|ERROR)\b/))) add(m[2] === 'PASSED', m[1].split('::').pop()); else if ((m = l.match(/^(\S+\.py) ([.FEsxX]+)(?:\s+\[\s*\d+%\])?$/))) for (const c of m[2]) { if (c === '.' || c === 'F' || c === 'E') add(c === '.', m[1]); } else if ((m = l.match(/^\s{2,}(\d+)\) (.+)$/)) && +m[1] === yes + 1) { yes++; add(false, m[2]); } else if ((m = l.match(/^(PASS|FAIL)\s+(\S+\.\S+)/))) add(m[1] === 'PASS', m[2], files); }
    return out.length ? out : files;
  }
  // a made-up run: 26 pass, and then one does not
  const SAMPLE = [...Array.from({ length: 26 }, (_, i) => ({ ok: true, name: 'a test', at: -.5 + 4.7 * (i / 26) ** .8 })), { ok: false, name: 'logs in with the wrong password', at: 4.7 }];
  const crowdSample = (t, o = {}) => crowdLines(t, SAMPLE, o);
  async function main(args = process.argv.slice(2)) { throw Error('Unavailable in Eve'); }
  module.exports = { crowdLines, crowdRead, crowdSample, main };

})();
