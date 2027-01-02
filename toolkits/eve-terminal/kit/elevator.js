// Copyright (c) 2026 Ben Gordon (Benji, @benjix). MIT license. https://github.com/benjilx/cli-kit
// An elevator that keeps opening on the wrong floor while your command runs. When it is done, the next floor is yours
// Try it:  node elevator.js        around a command:  node elevator.js npm install
//   elevatorLines(t, { end, note, said, bg, color })     21 lines, 43 wide. end is when the command was done
(function () {
  'use strict';
  const { pixelMix: mix } = require('./pixels.js'), { sheet, sheetRun } = require('./sheet.js');
  const LAP = 2.2, GO = 1.64, X0 = 5, X1 = 38, Y0 = 6, Y1 = 38, near = v => Math.floor(v + .5), clamp = v => Math.max(0, Math.min(1, v)), ease = p => p * p * (3 - 2 * p), hyp = Math.hypot, sin = Math.sin, WHITE = [255, 255, 255], RED = [255, 34, 46], GOLD = [255, 214, 40], GREEN = [48, 209, 88], DIM = [140, 140, 140], INK = [14, 12, 18];
  const rnd = (a, b = 0) => { let h = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  // what is behind the doors. x is 0 to 33, y is 0 to 32, and q is seconds since they started to open
  const FLOORS = [
    { name: 9, fn(x, y, q, t) { const h = 13 + 7 * sin(x * .42 + t * 3.1) * sin(x * .19 - t * 2.3) + 5 * sin(x * .95 - t * 7) + 3 * sin(x * 1.7 + t * 11), v = (y - (28 - h * 1.35)) / 20; for (let i = 0; i < 9; i++) { const a = t * .9 + i / 9, k = Math.floor(a), l = a - k; if (hyp(x - rnd(k, i) * 33 - 2 * sin(l * 9), y - 26 + l * 30) < .7) return GOLD; } return v < 0 ? (v > -.18 ? [120, 8, 20] : [34, 4, 12]) : v < .2 ? RED : v < .48 ? [255, 122, 20] : v < .8 ? GOLD : [255, 250, 220]; } },
    { name: 3, fn(x, y, q, t) { const fx = 3 + q * 8.5, fy = 13 + sin(t * 3), dx = x - fx, dy = y - fy, lx = fx + 13 + sin(t * 4), ly = fy - 8 + sin(t * 5), glow = hyp(x - lx, y - ly); if (glow < 1.6) return [255, 255, 230];
      if (dx > -1 && dx < 13 && Math.abs(dy + 8 - .02 * (dx - 13) ** 2) < .6 && dy < -3) return [20, 60, 90]; const body = hyp(dx / 10.5, dy / 7.6), jaw = dx > 2 && Math.abs(dy - 1.5) < (dx - 2) * .52; if (hyp(dx - 3.5, dy + 3.2) < 1.9) return hyp(dx - 4.1, dy + 3.2) < .9 ? INK : WHITE;
      if (body < 1) { if (jaw) { const e = Math.abs(dy - 1.5) - (dx - 2) * .52; return e > -2.4 + 2.2 * Math.abs(((x - fx) % 2.4) / 1.2 - 1) ? WHITE : [150, 10, 34]; } return [16, 44, 70]; } if (dx < -7 && dx > -14 && Math.abs(dy) < (-dx - 7) * .8) return [16, 44, 70];
      for (let i = 0; i < 6; i++) { const l = (t * .5 + i / 6) % 1; if (Math.abs(hyp(x - 3 - i * 5.5 - sin(l * 12), y - 33 + l * 36) - 1.1) < .5) return [150, 226, 255]; } const deep = mix([10, 120, 170], [4, 24, 62], clamp(Math.floor(y / 5) / 6)); return glow < 7 ? mix([190, 240, 200], deep, Math.floor(glow) / 7) : deep; } },
    { name: 5, fn(x, y, q, t) { y += 2.5; const cx = 16.5, turned = q > .8; if (turned) { const r = hyp((x - cx) / 4.6, (y - 13.5) / 5.6); if (r < 1) { if (Math.abs(Math.abs(x - cx) - 1.9) < 1.05 && Math.abs(y - 13) < 1.4) return INK; if (Math.abs(x - cx) < 1.6 && Math.abs(y - 17) < .6) return INK; return [240, 236, 224]; } }
      const hood = hyp((x - cx) / 6, (y - 13) / 7) < 1, body = y > 17 && hyp((x - cx) / 10.5, (y - 30) / 12.5) < 1; if (hood || body) return hood && !turned && Math.abs(x - cx) < .6 ? [120, 10, 22] : hood ? [226, 30, 44] : [196, 22, 36];
      if (y > 24 && y < 26) return [92, 70, 60]; if (y >= 26) return [20, 18, 30]; if (x > 4 && x < 29 && y > 4 && y < 21) { if (x < 5 || x > 28 || y < 5 || y > 20) return [60, 64, 80]; const l = Math.floor((y + t * 7) / 2); return Math.floor(y + t * 7) % 2 === 0 && x < 7 + rnd(l) * 20 ? [70, 220, 255] : [16, 46, 78]; } return [26, 24, 44]; } },
  ];
  const HOME = { name: 1, fn(x, y, q, t) { const r = hyp(x - 16.5, y - 13), hill = 22 + 2.4 * sin(x * .24 + .6), a = Math.atan2(y - 13, x - 16.5); if (y > hill + 4 + sin(x * .5) * .8) return [38, 150, 74]; if (y > hill) return [74, 196, 96]; if (r < 5.6) return [255, 236, 130]; if (r < 9.5 && Math.abs(sin(a * 5 + t * .7)) > .72) return [255, 220, 90]; const cl = (cx, cy) => hyp((x - cx) / 4.4, (y - cy) / 1.7) < 1 || hyp((x - cx - 1) / 2, (y - cy + 1.3) / 1.7) < 1; return cl(5 + q * .8, 7) || cl(27 + q * .8, 5) ? WHITE : [96, 190, 255]; } };
  // end is when the job was done. If the elevator is not moving yet, the next stop is yours
  const homeLap = end => Math.ceil((end + LAP - GO) / LAP);
  function elevatorLines(t, { end = null, note = 'Working', said = 'Done', bg = [40, 40, 40], color = true } = {}) {
    const s = sheet(43, 21), last = end === null ? Infinity : homeLap(end), home = last * LAP, there = t >= home, n = there ? 0 : Math.floor(t / LAP), q = there ? t - home : t - n * LAP, F = there ? HOME : FLOORS[n % 3], T = Math.floor(t * 12);
    const back = v => 1 + 2.2 * (v - 1) ** 3 + 1.2 * (v - 1) ** 2, open = Math.max(0, clamp(back(clamp((q - .08) / .36)))) * (there ? 1 : 1 - ease(clamp((q - 1.4) / .24))), going = !there && q > GO, shake = going ? near(sin(t * 60) * .8) : 0, half = (X1 - X0) / 2, mid = (X0 + X1) / 2, torn = !there && (open > 0 && q < .24 || F.name === 5 && q > .75 && q < .9), lit = there ? [255, 236, 170] : [[255, 130, 40], [60, 190, 220], [80, 170, 230]][n % 3];
    const next = n + 1 >= last ? HOME.name : FLOORS[(n + 1) % 3].name, up = next > F.name;
    s.box(0, 0, 43, 38, (x, y) => { const X = x + shake, Y = y; let c;
      // you, from behind, waiting
      const hd = hyp((X - mid) / 4.3, (Y - 28.5 - .25 * sin(t * 2.4)) / 4.6), sh = Y > 30 ? hyp((X - mid) / 9.6, (Y - 40) / 8.6) : 9, me = Math.min(hd, sh);
      if (me < 1) { const rim = clamp((me - .72) / .2) * open; return mix(hd < 1 ? [150, 14, 28] : [112, 10, 22], lit, rim > .5 ? .75 : 0); }
      if (X > X0 && X < X1 && Y > Y0) { const off = torn ? near((rnd(T, Math.floor(Y / 3)) - .5) * 12) : 0, gap = open * half, d = Math.abs(X - mid); if (d < gap) { const sx = X - X0 - off, k = F.fn(clamp(sx / 33) * 33, Y - Y0, q, t); return torn && rnd(T, Math.floor(Y / 3) + 60) < .3 ? mix(k, RED, .6) : k; }
        const e = d - gap; c = e < 1 ? [206, 210, 220] : mix([150, 154, 166], [92, 96, 108], Math.floor(clamp(e / half) * 5) / 5); if (Math.floor(X) % 7 === 3) c = mix(c, WHITE, .12); return c; }
      if (X > X0 - 1.6 && X < X1 + 1.6 && Y > Y0 - 1.6) return [34, 34, 40]; if (X > 16 && X < 27 && Y > .9 && Y < 4.1) return INK; c = Math.floor(Y) % 9 === 8 ? [58, 58, 66] : [70, 70, 80]; if (X > X1 + 2 && X < X1 + 4 && Y > 20 && Y < 25) return Y > 22 && Y < 23 ? c : going && Y < 22 === up ? GOLD : [120, 120, 130]; const spill = open * clamp(1 - Math.abs(X - mid) / 40) * .22; return mix(c, lit, spill); });
    const show = going ? near(F.name + (next - F.name) * clamp((q - GO) / (LAP - GO))) : F.name, ink = there ? GREEN : RED; // it counts the floors on the way
    s.say(21, 1, String(show), ink); if (going || there) s.say(19, 1, there ? '✔' : up ? '▲' : '▼', ink);
    const here = there && q > .3; if (here) { s.say(0, 20, '✔', GREEN); s.say(2, 20, said, WHITE); } else s.say(0, 20, note, WHITE); const w = here ? 'Your floor' : open > .3 && !there ? 'Wrong floor' : ''; s.say(43 - w.length, 20, w, here ? WHITE : RED); return s.lines({ bg, color });
  }
  const OVER = 5.9;
  const elevatorSample = (t, o = {}) => elevatorLines(t, { ...o, end: OVER, note: 'Installing', said: 'Installed' });
  async function main(args = process.argv.slice(2)) { throw Error('Unavailable in Eve'); }
  module.exports = { elevatorLines, elevatorSample, main };

})();
