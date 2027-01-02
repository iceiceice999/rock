// Copyright (c) 2026 Ben Gordon (Benji, @benjix). MIT license. https://github.com/benjilx/cli-kit
// Twelve more glitch animals, three rows each: dog, octopus, trex, crab, ostrich, chameleon, monkey, kangaroo, beaver, cat, elephant, penguin. They chase, hop, stomp, and sprint until the job is done
// Watch them:  node critters.js          around a command:  node critters.js dog npm test
//   critterLines(kind, t, { text, said, end, bg, color })     three lines, 51 wide, t seconds in. end is when the job was done
(function () {
  'use strict';
  const { sheet, sheetRun } = require('./sheet.js');
  const { paint, seg, rnd, near, clamp, ease, mod, hyp, sin, WHITE, RED, CYAN, GOLD, GREEN, GRAY } = require('./glitch.js').glitchPen;
  const { cos, abs, floor, sqrt, max, min, PI } = Math, mix = (a, b, p) => a + (b - a) * p, HOLE = null, BROWN = [184, 115, 62], dim = (c, k) => c.map(v => v * k);
  // a picture is a list of shapes, the front one first: a line with a thickness, an oval, or a gear. A color can be a function of the place, and HOLE cuts through
  const line = (a, b, c, d, r, ink) => [0, a, b, c, d, r, ink], oval = (x, y, rx, ry, ink, turn = 0) => [1, x, y, rx, ry, turn, ink], gear = (x, y, r, turn, ink) => [2, x, y, r, turn, 0, ink];
  const path = (pts, r, ink) => pts.slice(1).map((p, i) => line(pts[i][0], pts[i][1], p[0], p[1], typeof r === 'function' ? r(i) : r, ink));
  const inside = (s, x, y) => { if (s[0] === 0) return seg(x, y, s[1], s[2], s[3], s[4]) < s[5]; const X = x - s[1], Y = y - s[2]; if (s[0] === 1) { const c = cos(s[5]), n = sin(s[5]); return hyp((X * c + Y * n) / s[3], (Y * c - X * n) / s[4]) < 1; }
    const r = hyp(X, Y); return r > 1.1 && r < s[3] + (cos(6 * (Math.atan2(Y, X) - s[4])) > .1 ? 1 : -.2); };
  const show = (list, back) => (x, y) => { for (let i = 0; i < list.length; i++) if (inside(list[i], x, y)) { const c = list[i][6]; if (c === HOLE) return null; const k = typeof c === 'function' ? c(x, y) : c; return k && [k[0], k[1], k[2], list.length - i + 5]; } return back ? back(x, y) : null; };
  // a leg from hip to foot, with a knee. bend is which way the knee goes
  const leg = (hx, hy, fx, fy, long, bend, r, ink) => { const d = hyp(fx - hx, fy - hy) || 1, h = min(2.8, sqrt(max(0, long * long - d * d)) / 2) * bend; return path([[hx, hy], [(hx + fx) / 2 - (fy - hy) / d * h, (hy + fy) / 2 + (fx - hx) / d * h], [fx, fy]], r, ink); };
  const ground = (x, y, far, gap) => y > 5 && mod(x + far, 11) < gap ? [...GRAY, 0] : null;
  const W = o => [...WHITE, o], R = o => [...RED, o], K = o => [...GREEN, o], Y = o => [...GOLD, o];
  // the t. rex, dot by dot: o is the eye, and w is a tooth
  const HEAD = ['..##########..', '.###oo########', '##############', '##############', '#####w.w.w.w..'], JAW = ['####..........', '############..'], BODY = ['....................#####', '#................#########', '####...........###########', '.#######################..', '...####################...'];
  const DRAW = {
    dog(t, u) { // around and around, after its own tail
      if (u >= .1) { const v = u - .1, tug = 1.2 * sin(v * 26) * max(0, 1 - v / .75), hx = 7 + tug, hy = -2.4;
        return show([oval(hx - .6, hy - .6, .75, .75, HOLE), line(hx + 1.6, hy - 1, hx + 2.7, hy + 1.6, 1, GOLD), oval(hx, hy, 2.4, 2, WHITE), line(hx, hy + .6, hx - 3.8, hy + .8, 1.1, WHITE), ...path([[hx - 5, hy + .4], [hx - 8, hy - 1.4], [hx - 11.5, hy - 2.2]], .85, RED),
          ...path([[hx - 11.5, hy - 2.2], [-9.5, -4.6], [-12.6, -2.6], [-11.6, .4], [-9, 1.4]], .75, WHITE), line(7.6, 1, hx + .8, hy + 1, 1.6, WHITE), line(-8.4, 1.7, 7.4, 1.5, 1.75, WHITE), ...[-9, 7.6].map(x => line(x, 2, x - .3, 5.2, .95, WHITE)), ...[-6, 4.8].map(x => line(x, 2, x + .2, 5, .8, GRAY))], (x, y) => ground(x, y, 0, 11)); }
      const len = 1.7, n = floor(t / len), q = mod(t, len) / len, d = n % 2 ? -1 : 1, a = PI / 2 + 1.55 + 6 * PI * (q < .85 ? q * q * 1.18 : mix(.8526, 1, sin((q - .85) / .15 * PI / 2))), cx = 9 * sin(t * 1.85) + 2 * sin(t * 5.1), R = 10, bits = [];
      const at = (b, up = 0, r = R) => [cx + d * r * cos(b), -.3 + 1.5 * sin(b) - up, sin(b)], put = (z, ...s) => s.forEach(k => bits.push([z, k])), ink = (z, c = WHITE) => z < -.45 && c === WHITE ? GRAY : c;
      for (let i = 0; i < 7; i++) { const p = at(a - i * .36), o = at(a - (i + 1) * .36); put((p[2] + o[2]) / 2, line(p[0], p[1], o[0], o[1], 1.9, ink(p[2]))); }
      for (const [b, k] of [[.1, 0], [.45, 1], [2.1, 1], [2.45, 0]]) { const p = at(a - b), f = at(a - b + .38 * sin(t * 30 + k * PI + b)), y = 4.4 + .8 * p[2]; put(p[2] - .02, line(p[0], p[1] + 1, f[0], y - 1.2 * max(0, cos(t * 30 + k * PI + b)), .85, ink(p[2], k ? GRAY : WHITE))); }
      const h = at(a + .42, 2.4), m = at(a + .88, 1.8), e = at(a + .2, 3.6), e2 = at(a + .06, 1.6), eye = at(a + .56, 3); put(h[2] + .3, oval(eye[0], eye[1], .6, .6, HOLE)); put(h[2] + .2, line(e[0], e[1], e2[0], e2[1], 1.05, GOLD)); put(h[2] + .1, oval(h[0], h[1], 2.5, 2.1, ink(h[2])), line(h[0], h[1] + .4, m[0], m[1], 1.1, ink(h[2])));
      const wag = .8 * sin(t * 22), T = [at(a - 2.6, .6), at(a - 3.1, 2 + wag * .4), at(a - 3.6, 3 + wag), at(a - 4.15, 3.2 + wag)]; for (let i = 0; i < 3; i++) put(T[i][2], line(T[i][0], T[i][1], T[i + 1][0], T[i + 1][1], i > 1 ? .95 : .85, i > 1 ? RED : ink(T[i][2])));
      bits.sort((p, o) => o[0] - p[0]); const dust = []; for (let i = 0; i < 7; i++) { const l = mod(t * 2.6 + i / 7, 1), k = floor(t * 2.6 + i / 7), s = rnd(k, i) < .5 ? -1 : 1; dust.push(oval(cx + s * (11 + 11 * l), 5 - 5 * l * rnd(k, i + 9), .7, .7, GOLD)); }
      return show([...bits.map(b => b[1]), ...dust], (x, y) => ground(x, y, 0, 11));
    },
    octopus(t, u) { // it shoots from place to place, and every arm does its own thing
      const len = .95, n = floor(t / len), q = mod(t, len), spot = i => [-15, 12, -5, 17, -11, 6][mod(i, 6)], done = u < 0 ? 0 : ease(clamp(u / .3)), was = u < 0 ? t : t - u, wn = floor(was / len), home = mix(spot(wn), spot(wn + 1), ease(clamp(mod(was, len) / .5)));
      const go = clamp(q / .5), jet = u < 0 ? sin(PI * go) : 0, way = spot(n + 1) > spot(n) ? 1 : -1, cx = u < 0 ? mix(spot(n), spot(n + 1), ease(go)) : mix(home, 0, done), hop = u < 0 ? 0 : 1.6 * sin(PI * clamp((u - .2) / .4)), cy = (u < 0 ? .5 * sin(t * 4) : 0) - .3 + .8 * done - hop, tx = cx + way * 5.5 * jet, ty = mix(cy - 2.2, cy - .3, jet), L = [];
      L.push(oval(cx - 1.6 + way * jet, cy + .2, .75, 1.05, HOLE), oval(cx + 1.6 + way * jet, cy + .2, .75, 1.05, HOLE), line(cx, cy, tx, ty, 3.2 - .3 * jet, WHITE));
      for (let i = 0; i < 8; i++) { const k = i - 3.5, s = k < 0 ? -1 : 1, m = abs(k) + .5, w = sin(t * (5 + i * 1.3) + i * 2), w2 = cos(t * (6 + i * .9) + i * 3), b = [cx + k * .75, cy + 2], up = u < 0 ? 0 : ease(clamp((u - .12 - m * .05) / .32)), wave = u < 0 ? 0 : sin((u - .4) * 26 + i) * max(0, 1 - u / .9);
        let e1 = [cx + k * 2.9, cy + 3.6 + w * .8], e2 = [cx + k * 4.6 + w2 * 1.2, cy + 3.2 - w * 1.9 - m * .5], e3 = [cx + k * 5.5 + w * 1.6, cy + 3 + w2 * 2.6 - m * .7];
        const j = [[cx - way * 5, cy + 1.5 + k * .4], [cx - way * (10 + m), cy + 1 + k * .75 + w * .5], [cx - way * (14 + 1.4 * i), cy + .8 + k * 1.05 + w2 * .7]], h = [[s * m * 3, 3.9], [s * (m * 5.4 + 1.6), 2.4 - m * .2], [s * (m * 5.6 + 2.6) + wave, -4.3]];
        [e1, e2, e3] = [e1, e2, e3].map((p, g) => [0, 1].map(z => mix(mix(p[z], j[g][z], jet), h[g][z], up))); for (const p of [e1, e2, e3]) p[1] = min(5, max(-5, p[1]));
        L.push(oval(e3[0], e3[1], 1.25, 1.25, up > .5 ? GREEN : [RED, GOLD, CYAN][i % 3]), ...path([b, e1, e2, e3], g => [1.1, .9, .75][g], floor(abs(k)) % 2 ? WHITE : GRAY)); }
      if (u < .4) for (let i = 0; i < 6; i++) { const l = mod(t * 1.3 + i / 6, 1), k = floor(t * 1.3 + i / 6); L.push(oval(cx - way * (8 + 20 * l * rnd(k, i)), 4 - 9.5 * l, .7, .7, CYAN)); }
      return show(L);
    },
    trex(t, u) { // it stomps up, and roars in your face
      const run = u < .1, v = u - .1, q = mod(t + .35, 2.3) / 2.3, close = run ? ease(clamp((q - .3) / .24)) * (1 - ease(clamp((q - .8) / .16))) : 0, S = 1 + .75 * close, f = t * 2 * PI * 1.35, hit = run ? max(0, 1 - mod(f / PI + .1, 1) * 3) : 0, bx = run ? 4.5 * sin(t * 2.1) * (1 - close) - 2 - 13 * close : -3, by = run ? (hit > .5 ? .9 : 0) * (1 - close) - .5 * abs(sin(f)) : 0;
      const roar = run ? clamp((close - .35) * 2.2) * (.8 + .2 * sin(t * 44)) : 0, rage = roar > .3 ? .7 * sin(t * 50) : 0, clap = run ? 0 : v < .8 ? abs(sin(v * 3 * PI / .8)) : 0, open = run ? .5 * max(0, sin(f)) * (1 - roar) + 2.3 * roar : 0, up = -.2 * roar;
      const at = (art, x, y) => { const row = art[floor(y)], c = row && row[floor(x)]; return c && c !== '.' ? c : ''; }, L = [];
      for (const [o, far] of [[0, 0], [PI, 1]]) { const c = f + o, ink = far ? GRAY : GREEN, hip = far ? -.5 : -4, foot = run ? [hip + 4.6 * cos(c), 5 - 2.8 * max(0, sin(c))] : [hip - .5, 5]; L.push(line(foot[0], foot[1], foot[0] + 2.4, foot[1], .75, ink), ...leg(hip, 1.4, foot[0], foot[1], 5.4, -1, far ? .9 : 1.2, ink)); }
      if (run) L.push(...path([[7, 1], [9.6, 2.2 + .8 * sin(f * 2)], [11, 1.4 + .8 * sin(f * 2)]], .6, GREEN)); else for (const g of [-1, 1]) { const y = 2.7 + g * (1.95 - .8 * clap); L.push(oval(13, y + g * .1, 1.5, .8, GREEN), ...path([[6.5, 1.8], [9.4, 2.7 + g * (1.5 - .4 * clap)], [12, y]], .6, GREEN)); }
      const limbs = show(L), wag = x => x < 13 ? (run ? 1.1 * sin(f - (13 - x) * .16) : 0) * (13 - x) / 13 : 0;
      const pic = (x, y) => { const c = x + 16, r = y + 6, hx = c - 20 - rage, hy = r - up; let k;
        if (!run && hx > 5 && hx < 13 && hy >= 4 && hy < 5) return K(60); if ((k = at(HEAD, hx, hy))) return k === 'o' ? HOLE : k === 'w' ? (roar > .3 ? W(60) : K(60)) : K(60); if ((k = at(JAW, hx + open * .35, hy - 4 - open))) return K(60);
        if (open > .8 && hx > 4 && hx < 10 - open * .3 && hy >= 4 && hy < 5 + open) return hy > 4.8 ? R(58) : null;
        return at(BODY, c, r - 3 - wag(c)) ? K(40) : limbs(x, y); };
      return (x, y) => { const c = pic((x - bx) / S, (y - by + 6) / S - 6); if (c) return c;
        if (hit > .05) for (let i = 0; i < 7; i++) if (hyp(x - bx - 13 * close + (rnd(floor(f / PI + .1), i) - .5) * 52, y - 5 + 8 * (1 - hit) * rnd(i, 7)) < .75) return Y(1);
        return ground(x, y - (hit > .4 && mod(near(x), 5) < 2 ? 1 : 0), run ? t * 30 : 0, run ? 8 : 11); };
    },
    crab(t, u) { // sideways, at full speed, and never where it is looking
      const len = .62, spot = i => [-14, 13, -2, 14, -9, 6, -14, 3][mod(i, 8)], place = v => { const k = floor(v / len); return mix(spot(k), spot(k + 1), ease(clamp(mod(v, len) / len / .74))); }, q = mod(t, len) / len, done = u < 0 ? 0 : ease(clamp(u / .3)), cx = u < 0 ? place(t) : mix(place(t - u), -3, done), go = u < 0 ? q < .74 : u < .3, cy = 1 + (go ? .5 * sin(t * 40) : 0) - (u > .3 ? .9 * sin(PI * clamp((u - .3) / .25)) : 0), L = [];
      const lean = u < 0 && go ? (place(t + .03) > cx ? 1 : -1) * sin(PI * clamp(q / .74)) : 0, lift = u < 0 ? 0 : ease(clamp((u - .2) / .35));
      for (const s of [-1, 1]) { const ex = cx + s * 2.1 - lean * 1.6; L.push(oval(ex, cy - 4.6, .5, .5, HOLE), oval(ex, cy - 4.5, 1.35, 1.35, WHITE), line(cx + s * 1.8, cy - 1.5, ex, cy - 3.5, .55, RED)); }
      L.push(line(cx - 1.6, cy + .9, cx + 1.6, cy + .9, .5, HOLE), oval(cx, cy, 6.6, 2.7, RED));
      for (const s of [-1, 1]) { const hold = s > 0 ? lift : 0, snap = u < 0 ? .5 + .5 * sin(t * 19 + s) : s > 0 ? .75 : .5 * (1 - clamp(u / .9)) * (1 + sin(u * 24)) + .12, bx = cx + s * (10.5 + 1.2 * hold), by = cy - 2 - .9 * hold + (u < 0 ? 1.1 * sin(t * 9 + s * 2) : 0), an = s * .35;
        for (const o of [-1, 1]) { const g = an + o * (.18 + .62 * snap); L.push(line(bx + 1.7 * sin(g + o * .5), by - 1 * cos(g), bx + 4.2 * sin(g), by - 3.6 * cos(g), .95, RED)); }
        L.push(oval(bx, by, 1.9, 1.7, RED), ...path([[cx + s * 5.4, cy - .2], [cx + s * 8.6, cy + .5], [bx, by]], .85, RED)); if (hold > .05) L.unshift(gear(near(bx + 4.4 * hold), near(by - .4 * hold), 3.1 * hold, u * 5, GOLD));
        for (let i = 0; i < 3; i++) { const f = go ? t * 34 + i * 2.1 + s : i, x = cx + s * (6 + i * 2.6); L.push(...path([[cx + s * (4 - i), cy + 1], [x - s * .8, cy + 1.2 - i * .3], [x + 1.4 * cos(f) * (1 - done), 5 - (go ? 1.6 * max(0, sin(f)) : 0)]], .7, i === 1 ? dim(RED, .62) : RED)); } }
      if (u < 0) for (let i = 0; i < 6; i++) { const l = mod(t * 3 + i / 6, 1); if (go) L.push(oval(cx - lean * (12 + 12 * l), 5 - 4 * l * rnd(floor(t * 3 + i / 6), i), .7, .7, GOLD)); }
      return show(L, (x, y) => ground(x, y, 0, 11));
    },
    ostrich(t, u) { // flat out, past every warning
      const run = u < .1, a = t * 2 * PI * 2.7, bx = run ? 5 * sin(t * 1.7) - 4 : -5, by = run ? -.9 - .7 * abs(sin(a)) : .1, v = u - .1, far = t * 78, L = [], down = run ? 0 : ease(clamp(v / .16)), shake = run ? 0 : sin(v * 34) * max(0, 1 - v / .8);
      if (run) { const nx = bx + 8.2 + .9 * sin(a * 2), ny = -4.4 + .4 * cos(a * 2); L.push(oval(nx + .4, ny - .3, .5, .5, HOLE), line(nx + 1.8, ny + .3, nx + 4, ny + .6, .7, GOLD), oval(nx + .3, ny, 1.75, 1.35, WHITE), ...path([[bx + 3.8, by - .4], [bx + 6.4, by - .7], [nx - .4, ny + .4]], .8, WHITE)); }
      else { const hx = bx + 13.5; L.push(oval(hx, 5.8, 5.2, 1.9 + .5 * down, GOLD), ...path([[bx + 4, by - .6], [bx + 8.6, by - 2.6 + 1.2 * down], [hx - 1.4, mix(0, 2, down)], [hx, 5]], .9, WHITE)); if (v < .55) for (let i = 0; i < 8; i++) L.push(oval(hx + (rnd(i, 2) - .5) * 50 * v, 4 - 26 * v * (.5 + rnd(i, 3) * .5) + 56 * v * v, .75, .75, GOLD)); }
      L.push(line(bx - 1.5, by + .2, bx + 1.8, by + .5, .7, GRAY), oval(bx, by, 5.4, 2.6, WHITE, run ? -.1 : .12)); for (const k of [-.7, 0, .7]) L.push(line(bx - 4, by - .6, bx - 8 - abs(k) * -.6, by - 1.8 + k * 1.9 + (run ? .5 * sin(a * 2 + k) : -1.2 + shake * .9), .85, GRAY));
      for (const [o, r, ink] of [[0, .95, WHITE], [PI, .85, GRAY]]) { const f = a + o; L.push(...(run ? leg(bx + .2, by + 1.8, bx + .4 + 7.4 * cos(f), 5.1 - 3.6 * max(0, -sin(f)), 8, -1, r, ink) : leg(bx + (o ? 1.6 : -.6), by + 1.8, bx + (o ? 2.4 : -1.6), 5.1, 4.2, -1, r, ink))); }
      if (run) for (let i = 0; i < 6; i++) { const l = mod(t * 3 + i / 6, 1); L.push(oval(bx - 5 - 15 * l, 5 - 4.5 * l * rnd(floor(t * 3 + i / 6), i), .7, .7, GOLD)); }
      const pic = show(L); return (x, y) => { const c = pic(x, y); if (c) return c; if (run) { const X = mod(x + far, 41) - 20, Y = y + 4.8; if (Y > 0 && Y < 8 && abs(X) < Y * .72 + .3) return abs(X) < .8 && ((Y > 2.6 && Y < 5) || (Y > 6 && Y < 7)) ? null : [...RED, 1];
          for (let i = 0; i < 4; i++) { const n = [-5.2, -2.8, .4, 3.2][i], z = far * (.9 + i * .13), k = floor((x + z) / 34); if (abs(y - n) < .5 && mod(x + z, 34) < 5 + 9 * rnd(k, i) && rnd(k, i + 40) < .5) return [...GRAY, 0]; } }
        return ground(x, y, run ? far : 0, run ? 8 : 11); };
    },
    chameleon(t, u) { // each color goes by, and it catches up a moment later
      const run = u < 0, T = run ? t : t - u + min(u, .4) - min(u, .4) ** 2 / .8, far = T * 27, INK = [RED, GOLD, CYAN, GREEN], tint = p => INK[mod(floor(p / 21), 4)], late = run ? 13 : 13 * (1 - ease(clamp(u / .45))), gone = run ? -40 : mix(-24, 18, clamp((u - .45) / .5)), a = T * 2 * PI * 1.9, k = run ? 1 : 1 - clamp(u / .4), cx = 5 * sin(T * 1.6) * (run ? 1 : k) - 2, by = -.2 - .5 * abs(sin(a)) * k;
      const back = (x, y, o = 0) => { const X = near(x + 29.5 + far) + o, Y = near(y + 5.5); return mod(X + (Y % 4 < 2 ? 0 : 2), 4) === 0 && Y % 2 === 0 ? dim(tint(x + far), .62) : null; }, ink = (x, y) => x < gone ? back(x, y, 2) : tint(x + far - late), L = [], hx = cx + 8.6, hy = by - 1.5, ex = near(hx + .5), ey = -2, look = run ? [0, 1, 0, -1][mod(floor(t * 2.6), 4)] : 0, far2 = (x, y) => { const c = ink(x, y); return c && x >= gone ? dim(c, .6) : c; };
      const q = mod(t, 1.5), out = run ? sin(PI * clamp((q - .9) / .34)) : sin(PI * clamp((u - .05) / .3)); L.push(oval(ex + look, ey, 1, 1, HOLE), oval(ex, ey, 2.6, 2.6, WHITE), oval(ex, ey, 3.7, 4.2, HOLE)); if (out > .03) { const e = hx + 4 + 14 * out; L.push(oval(e, hy + 1, 1.35, 1.25, RED), line(hx + 3, hy + 1, e, hy + 1, .65, RED)); }
      L.push(line(hx + 1, hy + .9, hx + 4.4, hy + 1.3, 1.35, ink), path([[hx - 5, hy - 3.2], [hx - 3, hy - 1], [hx + 1.6, hy - 1.4]], 1.2, ink), line(hx - 3, hy + .6, hx, hy + .6, 2.1, ink), oval(cx + .4, by - .1, 6.6, 2.5, ink), oval(cx - 1, by - 1.6, 4.2, 1.7, ink));
      const C = [[cx - 5.4, by + .2], [cx - 9.5, by - .6]]; for (let i = 0; i <= 14; i++) { const g = -.35 - i * .56, r = 4.3 - i * .24; C.push([cx - 14.2 + 1.25 * r * cos(g), by + .9 + r * sin(g)]); } L.push(path(C, i => i < 2 ? 1.1 : .72, ink));
      for (const [x, o, back] of [[4.4, 0, 0], [-3.6, PI, 0], [6.8, PI, 1], [-1.2, 0, 1]]) { const f = a + o, fx = cx + x + 2.6 * cos(f) * k, fy = 5 - 2.2 * max(0, -sin(f)) * k, c = back ? far2 : ink; L.push(line(fx - .8, fy, fx + 1.2, fy, .6, c), leg(cx + x, by + 1.4, fx, fy, 4.8, x > 0 ? 1 : -1, .8, c)); }
      const all = L.flatMap(p => Array.isArray(p[0]) ? p : [p]), pic = show(all, back), solid = (x, y) => x >= gone && all.some(p => inside(p, x, y));
      return (x, y) => { const c = pic(x, y); if (c && c[3]) return c; return hyp(x - ex, y - ey) < 5.4 || solid(x - 2, y) || solid(x + 2, y) || solid(x, y - 1.5) || solid(x, y + 1.5) ? null : c; };
    },
    monkey(t, u) { // hand over hand, from branch to branch
      const L = [], D = 8.2, leaf = (x, i) => [oval(x + 2.6 - 5 * rnd(i, 3), -4.6, 1.1, .8, GREEN), line(x - 2.4, -5.6, x + 2.4, -5.6, .7, GRAY)];
      if (u >= .1) { const v = u - .1, b = 1.1 * sin(v * 24) * max(0, 1 - v / .75), y = -1.1 + b * .4;
        for (const s of [-1, 1]) L.push(oval(s * 1.7, y - .5, .6, .9, HOLE)); L.push(line(-1.3, y + 2.1, 1.3, y + 2.1, .5, HOLE), oval(-1.6, y - .5, 2, 2, WHITE), oval(1.6, y - .5, 2, 2, WHITE), oval(0, y + 1.8, 3.1, 1.7, WHITE));
        for (const s of [-1, 1]) L.push(oval(s * 6.2, y - .2, 1.9, 1.9, BROWN), path([[s * 3.6, 4], [s * 9.4, 3.4], [s * 11.6, -2.6 + b * s]], 1, BROWN), oval(s * 11.7, -3.6 + b * s, 1.3, 1.3, WHITE));
        L.push(oval(0, y, 5.2, 4.3, BROWN), oval(0, 4.4, 4.4, 1.6, BROWN), path([[4, 4.4], [15, 4.4], [18.4, 2.6], [17.6, .2], [15.6, .8]], .75, BROWN)); for (const x of [-22, -15, 23]) L.push(oval(x, 4.4, 1.6, .9, GREEN));
        return show(L.flatMap(p => Array.isArray(p[0]) ? p : [p]), (x, y) => ground(x, y, 0, 11)); }
      const k = t / .64, n = floor(k), q = k - n, g = -.908 * cos(PI * q), C = 4 * sin(t * 1.3), at = m => m * D - (k - .5) * D + C, px = at(n), sx = px + 5.2 * sin(g), sy = -5.2 + 5.2 * cos(g), hx = sx + 3.4 * sin(g), hy = sy + 3.4 * cos(g), e = ease(q), fx = mix(px - D, px + D, e), fy = -5.2 + 5.6 * sin(PI * e), mx = sx + 2.4, my = sy - .5;
      L.push(oval(mx + 1, my - .4, .55, .7, HOLE), oval(mx + 1.6, my + .4, 1.4, 1.3, WHITE), oval(mx - 2.6, my - .4, 1.1, 1.1, BROWN), oval(mx, my, 2.7, 2.4, BROWN), oval(mx, my, 3.5, 3.2, HOLE), path([[sx, sy], [(sx + px) / 2 - .6, (sy - 5.2) / 2], [px, -5]], .85, BROWN), path([[sx, sy], [(sx + fx) / 2, (sy + fy) / 2 + 1.2], [fx, fy]], .75, dim(BROWN, .7)), line(sx, sy + .4, hx, hy, 1.7, BROWN),
        path([[hx, hy], [hx + 2.6 + g, hy + .3], [hx + 3 + g * 2.4, hy + 1.7]], .8, BROWN), path([[hx, hy], [hx + .6 + g, hy + 1.2], [hx - .4 + g * 2.6, hy + 2]], .75, dim(BROWN, .7)), path([[hx, hy], [hx - 3.4, hy + .6 - g * .6], [hx - 6.4, hy - .6 - g], [hx - 7.4, hy - 3 - g], [hx - 5.6, hy - 3.8 - g]], .65, BROWN));
      for (let m = n - 5; m <= n + 5; m++) L.push(...leaf(at(m), m)); return show(L.flatMap(p => Array.isArray(p[0]) ? p : [p])); },
    kangaroo(t, u) { // one hop, one parcel, straight into the pouch
      const run = u < .1, v = u - .1, k = t / .72, n = floor(k), q = k - n, air = run && q > .14 ? (q - .14) / .86 : 0, up = sin(PI * air), h = 2.5 * up, cx = run ? -5 + 3 * sin(t * 1.2) : -4, far = t * 34, L = [], INK = [RED, CYAN, GREEN];
      const box = (x, y, ink, r = 1.5) => L.push(line(x - .8, y, x + .8, y, r, ink)), squash = run ? .8 * max(0, 1 - q / .14) : 1.1 * abs(sin(v * 13)) * max(0, 1 - v / .7), by = squash - h, a = run ? -.5 + .25 * up : -.5, P = (x, y) => { const c = cos(a + .5), s = sin(a + .5); return [cx + x * c - y * s, by + 1 + x * s + y * c]; }, bit = (x, y, X, Y, r, ink = GOLD) => L.push(line(...P(x, y), ...P(X, Y), r, ink));
      const [px, py] = P(4.2, 1.2), flick = run ? .5 * sin(t * 17) : 0;
      if (run) { const p = clamp((q - .1) / .72); if (p < 1) box(mix(px + 24, px + .8, p), mix(-9, py - .6, p ** .8), INK[mod(n, 3)]); else box(px + .6, py - .6 + (q - .82) * 9, INK[mod(n, 3)]); }
      else { const f = i => clamp((v - i * .1) / .28) ** 2; box(px + .8, py - .8, RED, 1.3); box(px + 9.6, mix(-14, 3.7, f(0)), CYAN, 1.7); box(px + 15.6, mix(-14, 3.7, f(1)), RED, 1.7); box(px + 12.6, mix(-14, .4, f(2)), GREEN, 1.7); }
      const e = P(6.9, -4.6); L.push(oval(e[0], e[1], .6, .65, HOLE)); bit(7.4, -3.7, 9, -3.3, .95); bit(5.6, -4.8, 4.4, -7 + flick, .7); bit(6.6, -5, 6.4, -7.2 - flick, .7); L.push(oval(...P(6.4, -4.1), 2, 1.5, GOLD)); bit(3, -1.4, 5.6, -3.6, 1.25);
      L.push(oval(px, py + .5, 1.9, 1.5, WHITE)); bit(3.4, -.8, 6.2, .2 + flick, .6);
      L.push(oval(cx + .4, by + 1.2, 4.4, 2.7, GOLD, a), oval(cx - 1.4, by + 2.4, 3, 2.1, GOLD));
      const fy = 5 - h, back = 5.4 * up; L.push(path([[cx - 1.6, by + 3.4], [cx - 2.6 - back * .4, fy - .6], [cx + 3 - back * 1.3, fy + .1 + up * .5]], .85, GOLD));
      const w = run ? up * 2.6 : 0; L.push(path([[cx - 3.4, by + 2.4], [cx - 7, 4 - h * .9], [cx - 11, 4.8 - h * .7 - w * .4], [cx - 14, 4.6 - h * .5 - w]], i => [1.35, 1, .75][i], GOLD));
      if (run && q < .4) for (let i = 0; i < 6; i++) L.push(oval(cx + (i % 2 ? 1 : -1) * (3 + q * 20 * (.5 + rnd(n, i))), 5 - 7 * q * (1 - q * 2) * rnd(i, n), .75, .75, WHITE));
      const pic = show(L.flatMap(p => Array.isArray(p[0]) ? p : [p])); return (x, y) => pic(x, y) || ground(x, y, run ? far : 0, run ? 8 : 11); },
    beaver(t, u) { // log after log, until the dam holds. Sometimes it does not
      const run = u < .1, SPOT = [[11.5, 3.9], [16, 3.9], [20.5, 3.9], [13.7, .2], [18.2, .2], [15.9, -3.5]], k = (t + 5.1) / .95, n = mod(floor(k), 6), f = k - floor(k), L = [], log = (x, y) => L.push(oval(x, y, .75, .75, HOLE), oval(x, y, 2.05, 1.95, WHITE));
      const q = n ? f : clamp((f - .4) / .6), burst = run && !n && f < .4 ? f / .4 : -1, go = q < .5, d = run ? go ? 1 : -1 : 1, bx = run ? go ? mix(-38, -1, sin(q * PI)) : mix(-1, -38, ease((q - .5) * 2)) : -3.5, a = t * 34, hop = run ? .6 * abs(sin(a / 2)) : 0, v = u - .1, slap = run ? .9 * sin(t * 20) : -3.4 * abs(sin(v * 11)) * max(0, 1 - v / .8), by = 1.4 - hop;
      if (run && burst < 0) { const p = clamp((q - .44) / .16), [ex, ey] = SPOT[n]; if (p < 1) log(mix(bx + 9.4, ex, p), mix(by + .2, ey, p) - 3 * sin(PI * p)); else log(ex, ey); }
      L.push(oval(bx + d * 5.4, by - 1.6, .6, .7, HOLE), line(bx + d * 6.9, by + .9, bx + d * 6.9, by + 1.9, .7, WHITE), oval(bx + d * 2.9, by - 3.6, 1, 1, BROWN), oval(bx + d * 6.6, by - .3, 1.6, 1.3, BROWN), oval(bx + d * 4.4, by - .9, 3, 2.6, BROWN), oval(bx + d * 4.4, by - .9, 3.9, 3.4, HOLE), oval(bx - d * 1.4, by + .5, 5, 2.9, BROWN));
      for (const [x, o] of [[-3, 0], [3, PI]]) L.push(line(bx + x, by + 2.6, bx + x + (run ? 1.6 * cos(a + o) : .6), 5.1, .85, BROWN)); L.push(line(bx - d * 5, by + 2, bx - d * 7, by + 2, .9, GRAY), oval(bx - d * 9.6, by + 2 + slap * .5, 3.9, 1.35, GRAY, d * slap * .16));
      if (burst < 0) for (let i = 0; i < (run ? n : 6); i++) log(...SPOT[i]); else SPOT.forEach(([x, y], i) => log(x - burst * (44 + 9 * rnd(i, 2)), mix(y, 2.4, clamp(burst * 2)) + sin(burst * 9 + i)));
      const front = burst < 0 ? 23.4 : mix(23, -46, burst), level = burst < 0 ? mix(4.4, -3.6, run ? n / 6 : 1) : mix(-3, 3.6, clamp(burst * 1.4)), pic = show(L.flatMap(p => Array.isArray(p[0]) ? p : [p]));
      return (x, y) => pic(x, y) || (x > front + sin(y * 1.4 + t * 9) * .6 && y > level + .7 * sin(x * .8 + (run ? t * 7 : (t - u) * 7 + v * 4)) ? [...CYAN, 0] : ground(x, y, 0, 11)); },
    cat(t, u) { // looks right at you, and does it anyway
      const run = u < .1, v = u - .1, L = [], k = (t + .35) / 1.45, q = k - floor(k), page = (x, y, a) => { const c = cos(a), n = sin(a); L.push(line(x - .9 * c + .9 * n, y - .9 * n - .9 * c, x + .9 * c + .9 * n, y + .9 * n - .9 * c, .4, HOLE), line(x - .9 * c - .7 * n, y - .9 * n + .7 * c, x + .9 * c - .7 * n, y + .9 * n + .7 * c, .4, HOLE), line(x + 1.1 * n, y - 1.1 * c, x - 1.1 * n, y + 1.1 * c, 2.1, CYAN)); };
      const tap = p => ease(clamp((q - p) / .07)), push = run ? 1.5 * tap(.3) + 1.6 * tap(.42) + 4.6 * tap(.56) : 0, back = run ? ease(clamp((q - .66) / .12)) : 1, fall = clamp((q - .6) / .3), fx = 4.6 + push + 7 * fall, lick = run ? 0 : max(0, sin(v * 16)) * max(0, 1 - v / .8);
      const hx = -4, hy = -1.5; for (const s of [-1, 1]) L.push(run ? oval(hx + s * 1.6 + (q > .28 && q < .66 ? 0 : .5), hy - .1, .65, 1.05, HOLE) : line(hx + s * 1.7 - .7, hy - .1, hx + s * 1.7 + .7, hy - .1, .5, HOLE)); L.push(oval(hx, hy + 1.2, .7, .5, HOLE));
      for (const s of [-1, 1]) L.push(path([[hx + s * 3.1, hy - 1], [hx + s * 2.9, hy - 3.7]], .8, WHITE), line(hx + s * 1.8, hy - 1.8, hx + s * 2.8, hy - 3.2, .8, WHITE)); L.push(oval(hx, hy, 4, 2.7, WHITE)); const RIM = oval(hx, hy + .2, 5, 3.7, HOLE);
      if (run) { const px = mix(fx - 2.6 - 7 * fall, 0, back), up = q < .3 ? 1.6 * ease(clamp((q - .18) / .1)) : 1.6 * (1 - back); L.push(path([[-3, 1], [(px - 3) / 2, 1.2 - up * .5], [px, 1.5 - up]], 1, WHITE)); page(fx, q < .16 ? mix(-9, 0, (q / .16) ** 2) : -.1 + 11 * fall * fall, fall * 2.6); } else L.push(path([[-3, 1], [-1, 1.6 - lick], [-1.5, 1.4 - 2 * lick]], 1, WHITE));
      const w = run ? sin(t * 5) : sin(v * 9) * max(0, 1 - v / .84); L.push(RIM, oval(-9, .2, 5, 2.6, WHITE), line(-5, 1, -5, 2, 1.2, WHITE), path([[-13, 1.6], [-16.6, 1.8], [-18.6 - w, 3.4], [-18 - 2 * w, 5.4]], .9, WHITE), line(-30, 3, 8.4, 3, .7, GRAY));
      if (!run) { page(13, 4.1, 1.3); page(18.6, 3.7, -.5); page(23.6, 4.2, 1.75); } else for (let i = 0; i < 7; i++) { const l = clamp((q - .88) / .12) || (q < .2 ? 1 + q * 3 : 0), a = PI * (.1 + .8 * rnd(i, 4)); if (l > 0 && l < 1.6) L.push(oval(16.5 + 11 * l * cos(a), 5.4 - 7 * l * sin(a) + 5 * l * l, .75, .75, CYAN)); }
      return show(L.flatMap(p => Array.isArray(p[0]) ? p : [p]), (x, y) => x > 9.4 ? ground(x, y, 0, 11) : null); },
    elephant(t, u) { // drinks in everything, and fills up
      const run = u < .1, v = u - .1, k = t / 2.4, full = run ? ease(k - floor(k)) * (1 - ease(clamp((k - floor(k) - .9) / .1))) : 1, cx = run ? -7 + 1.5 * sin(t * 1.4) : -7, a = t * 9, L = [], INK = [CYAN, GOLD, GREEN, RED], B = -.5 + (run ? .35 * sin(a * 2) : -.5 * sin(PI * clamp(v / .3)));
      const up = run ? 0 : ease(clamp(v / .3)), P = [[cx + 8.5, B - .6], [cx + 11.6, mix(B + 1.4, B, up)], [cx + 13.2, mix(3.6, -2.4, up)], [cx + 16.2 + (run ? .7 * sin(t * 13) : 0), mix(4.6, -4.9, up)]];
      L.push(oval(cx + 7.4, B - 1.7, .65, .75, HOLE), line(cx + 8.2, B + 1.6, cx + 11, B + 3, .7, WHITE));
      if (run) for (let i = 0; i < 3; i++) { const l = 3 * (1 - mod(t * 1.9 + i / 3, 1)), j = min(2, floor(l)), f = l - j; L.push(oval(mix(P[j][0], P[j + 1][0], f), mix(P[j][1], P[j + 1][1], f), 1.75, 1.5, GRAY)); }
      L.push(path(P, i => [1.6, 1.25, .95][i], GRAY)); const flap = run ? .7 * sin(t * 6) : .9 * sin(v * 20) * max(0, 1 - v / .8);
      L.push(oval(cx + 3 - flap * .4, B - .5, 2.7 + flap * .5, 3.3, WHITE), oval(cx + 3 - flap * .4, B - .5, 3.6 + flap * .5, 4.1, HOLE), oval(cx + 6.4, B - 1, 3.6, 3.3, GRAY), oval(cx - 4, B, 7.2 + 1.7 * full, 3.3 + 1.3 * full, GRAY));
      for (const [x, o, far] of [[-8.6, 0, 0], [1, PI, 0], [-5.4, PI, 1], [-2, 0, 1]]) L.push(line(cx + x, B + 2, cx + x + (run ? cos(a + o) : 0), 5 - (run ? 1.2 * max(0, sin(a + o)) : 0), 1.35, far ? dim(GRAY, .6) : GRAY)); L.push(path([[cx - 11 - full, B - 1], [cx - 14 - full, B + .6], [cx - 14.6 - full + flap, B + 2.6]], .6, GRAY));
      if (run) for (let i = 0; i < 12; i++) { const c = t * 1.5 + i / 12, l = c - floor(c), n = floor(c), e = l * l; L.push(oval(mix(31, P[3][0] + 1, e), mix(-5 + 10 * rnd(n, i), 4.6, e), .85, .85, INK[(i + n) % 4])); }
      else for (let i = 0; i < 12; i++) { const l = v - .16 - .15 * rnd(i, 8); if (l > 0) { const y = -5 - 9 * l + 46 * l * l * (.8 + .4 * rnd(i, 5)); L.push(oval(cx + 17 + (rnd(i, 6) - .35) * 32 * min(l, .5), min(y, 4.4), .85, .85, INK[i % 4])); } }
      return show(L.flatMap(p => Array.isArray(p[0]) ? p : [p]), (x, y) => ground(x, y, 0, 11)); },
    penguin(t, u) { // on its belly, with the parcel on its back
      const run = u < .1, v = u - .1, L = [], far = t * 62;
      if (!run) { const b = 1.4 * abs(sin(v * 13)) * max(0, 1 - v / .6), y = -b, w = 1.4 * sin(v * 24) * max(0, 1 - v / .8);
        L.push(oval(-5.4, y - 3.5, .55, .7, HOLE), line(-2, y - 2.6, .4, y - 2.3, .75, GOLD), oval(-4.4, y - 2.5, 1.5, 1.2, WHITE), oval(-5, y + 1.9, 1.7, 2.9, WHITE), oval(-8, 5, 1.7, .8, GOLD), oval(-4, 5, 1.7, .8, GOLD), oval(-6, y - 3, 3.6, 2.9, CYAN), oval(-6, y + 1.2, 4.3, 4, CYAN), path([[-9.6, y - .4], [-13, y + 1.6]], 1, CYAN), path([[-2.6, y - .4], [1.4, y - 3.4 + w]], 1, CYAN));
        L.push(line(9.5, .6, 9.5, 5, .7, WHITE), line(6.4, 1.4, 12.6, 1.4, 1.2, RED), line(6.4, 3.9, 12.6, 3.9, 1.3, RED)); return show(L.flatMap(p => Array.isArray(p[0]) ? p : [p]), (x, y) => ground(x, y, 0, 11)); }
      const cx = -3 + 4 * sin(t * 1.5), GAP = 58, z = mod(cx + far, GAP), jump = clamp((z - 20) / 30), h = z > 20 && z < 50 ? 2.6 * sin(PI * jump) : 0, tilt = h ? -.22 * cos(PI * jump) : 0, by = 2 - h, R = (x, y) => [cx + x * cos(tilt) - y * sin(tilt), by + x * sin(tilt) + y * cos(tilt)], O = (x, y, rx, ry, ink) => L.push(oval(...R(x, y), rx, ry, ink, tilt)), I = (a, b, c, d, r, ink) => L.push(line(...R(a, b), ...R(c, d), r, ink)), wob = h ? -.8 : .3 * sin(t * 30);
      O(8.4, -2, .55, .65, HOLE); I(10.4, -1.2, 12.8, -.8, .75, GOLD); O(8.8, -1, 1.7, 1.2, WHITE); O(7.6, -1.4, 3, 2.4, CYAN); I(-1, -4.6 + wob, -1, -2 + wob, .55, HOLE); I(-3, -3.6 + wob, 1, -3.6 + wob, 1.6, RED); O(-.4, -.8, 7.4, 1.4, CYAN); O(1.4, 2.5, 6.4, 1.1, WHITE); O(0, .5, 8, 2.5, CYAN); I(3, .6, -2.4, -.4 - (h ? 1.6 : 0) + .5 * sin(t * 18), .9, dim(CYAN, .62)); I(-7.4, .8, -10.6, .2 + .8 * sin(t * 24), .8, GOLD); I(-7, 1.4, -10, 1.8 - .8 * sin(t * 24), .7, GOLD);
      if (!h) for (let i = 0; i < 8; i++) { const c = t * 3.4 + i / 8, l = c - floor(c); L.push(oval(cx - 8 - 16 * l, 4.8 - 6 * l * (1 - l * .5) * rnd(floor(c), i), .75, .75, WHITE)); }
      const pic = show(L.flatMap(p => Array.isArray(p[0]) ? p : [p]));
      return (x, y) => { const c = pic(x, y); if (c) return c; const w = mod(x + far, GAP) - 35, top = abs(w) < 8 ? 5 - 2.4 * cos(w / 8 * PI / 2) : 5; if (y > top) return y > 5 && mod(x + far, 11) > 8 && abs(w) > 8 ? null : [...(abs(w) < 8 ? WHITE : GRAY), 0];
        for (const [i, n] of [-5, -2.6, .6].entries()) if (abs(y - n) < .5) { const g = x + far * (.9 + i * .1), m = floor(g / 30); if (mod(g, 30) < 4 + 8 * rnd(m, i + 3) && rnd(m, i + 60) < .55) return [...GRAY, 0]; } return null; }; },
  };
  const TEXT = { dog: ['Fixing the loop', 'Loop closed'], octopus: ['Running agents', 'All 8 done'], trex: ['Legacy code', 'Up to date'], crab: ['Moving to Rust', 'Rewritten'], ostrich: ['Hiding warnings', '0 warnings'], chameleon: ['Matching design', 'Matched'],
    monkey: ['Switching branches', 'On main'], kangaroo: ['Installing packages', 'Installed'], beaver: ['Building', 'Built'], cat: ['Deleting files', 'All gone'], elephant: ['Loading memory', 'Never forgets'], penguin: ['Shipping it', 'Shipped'] };
  const CRITTERS = Object.keys(DRAW), NAMES = { trex: 't. rex' }, WAIT = .5, STILL = .95, FULL = 6;
  // the picture tears now and then, and once more when it is done. After that it does not move at all
  function put(s, row, oy, kind, t, { text = TEXT[kind][0], said = TEXT[kind][1], end = null, over = 0 } = {}) { // over puts what it is doing on the line above
    const u = end !== null && t >= end ? t - end : -1, i = CRITTERS.indexOf(kind), at = u > STILL ? end + STILL : t, torn = u >= 0 ? u < .12 : mod(floor(t * 12) + i * 5 + 8, 19) < 2;
    paint(s, row, oy, DRAW[kind](at, min(u, STILL)), { t: at, i: i + 51, torn, shaky: u >= STILL ? 0 : kind === 'chameleon' ? 0 : .7 });
    const [c, r] = over ? [11, row - 1] : [32, row + 1]; if (u >= WAIT) { s.say(c, r, '✔', GREEN); s.say(c + 2, r, said, WHITE); } else s.say(c, r, text, WHITE);
  }
  function critterLines(kind, t, o = {}) { const s = sheet(51, 3); put(s, 0, 0, kind, t, o); return s.lines(o); }
  // all twelve, two side by side, each with its name on top. They run together, and they stop together. In a small window it is six, and then the other six
  const WIDE = 63, HIGH = 35, TURN = 8, half = s => ({ dot: (x, y, c, o) => s.dot(x + 66, y, c, o), say: (x, y, w, c) => s.say(x + 33, y, w, c) });
  function crittersAll(t, o = {}) {
    if (o.tall === false) { const s = sheet(51, 23), later = t >= TURN ? 1 : 0; for (let i = 0; i < 6; i++) put(s, i * 4, 0, CRITTERS[i + 6 * later], t - TURN * later, { end: FULL }); return s.lines(o); }
    const s = sheet(WIDE, HIGH); CRITTERS.forEach((k, i) => { const p = i > 5 ? half(s) : s, row = i % 6 * 6; p.say(0, row, NAMES[k] || k, GRAY); put(p, row + 1, 1, k, t, { end: FULL, over: 1 }); }); return s.lines(o);
  }
  async function main(args = process.argv.slice(2)) { throw Error('Unavailable in Eve'); }
  module.exports = { CRITTERS, critterLines, crittersAll, main };

})();
