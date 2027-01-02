// Copyright (c) 2026 Ben Gordon (Benji, @benjix). MIT license. https://github.com/benjilx/cli-kit
// Six controls in the glitch style: an eye for a switch, a wire for a slider, a hand for a stepper, a mouth for a password, a stamp for a checkbox, and a button under a cover
// Try them:  node press.js          click them, drag the wire, type in the mouth. Keys: tab, space, the arrows, and esc
//   pressStart({ on, volume, count, code, ok })     pressStep(s, seconds)     pressDown(s, x, y)     pressDrag(s, x)     pressUp(s)     pressType(s, key)
//   pressLines(s, { focus, bg, color })             30 lines, 47 wide
(function () {
  'use strict';
  const { sheet } = require('./sheet.js'), { paint, hand, seg, rnd, clamp, ease, mod, hyp, sin, WHITE, RED, CYAN, GOLD, GREEN, GRAY } = require('./glitch.js').glitchPen;
  const abs = Math.abs, floor = Math.floor, DIM = [150, 150, 150], PRESS = ['switch', 'slider', 'stepper', 'password', 'checkbox', 'button'], LONG = 8, SHUT = 1.75;
  const mix = (a, b, p) => a.map((v, i) => v + (b[i] - v) * p);
  // on, volume 0 to 1, count 0 to 5, code is how many letters are typed, and ok is the checkbox. at holds when each one was last touched
  function pressStart({ on = false, volume = .15, count = 1, code = 0, ok = false, tall = true } = {}) {
    return { t: 0, on, volume, count, code, ok, tall, held: null, open: null, fired: null, side: 0, at: PRESS.map(() => -9), mark: ok, soft: { on: +on, volume, up: [0, 1, 2, 3, 4].map(i => +(i < count)), zip: code / LONG, open: 0 } };
  }
  function pressStep(s, dt) {
    s.t += dt; const f = s.soft, to = (a, b, k) => a + (b - a) * (1 - Math.exp(-dt * k));
    f.on = to(f.on, +s.on, 20); f.volume = to(f.volume, s.volume, 24); f.zip = to(f.zip, s.code / LONG, 18); f.up = f.up.map((v, i) => to(v, +(i < s.count), 24));
    if (s.open !== null && s.t - (s.fired === null ? s.open + 3 : s.fired) > SHUT) { s.open = null; } f.open = to(f.open, +(s.open !== null), 16); if (s.open === null && f.open < .02) s.fired = null;
    if (s.t - s.at[4] > .13) s.mark = s.ok; return s;
  }
  function touch(s, k, side = 0) {
    const i = PRESS.indexOf(k); s.at[i] = s.t; if (k === 'switch') s.on = !s.on; else if (k === 'stepper') { s.side = side; s.count = Math.max(0, Math.min(5, s.count + side)); } else if (k === 'checkbox') s.ok = !s.ok; else if (k === 'password') s.code = 0;
    else if (k === 'button') { if (s.open === null) { s.open = s.t; s.fired = null; } else if (s.fired === null) s.fired = s.t; }
  }
  const high = s => (s.tall ? 5 : 4), slide = x => clamp((x * 2 - 30 + 20) / 46);
  // x and y are in characters, from the corner
  function pressDown(s, x, y) { const i = floor(y / high(s)), k = PRESS[i], row = y - i * high(s); if (!k || x < 0 || x > 30 || row < (s.tall ? 1 : 0) || row >= (s.tall ? 4 : 3)) return null; s.held = k; if (k === 'slider') { s.at[1] = s.t; s.volume = slide(x); } else if (k === 'stepper') { const side = x < 9 ? -1 : x > 21 ? 1 : 0; if (side) touch(s, k, side); } else touch(s, k); return k; }
  function pressDrag(s, x) { if (s.held === 'slider') s.volume = slide(x); }
  function pressUp(s) { s.held = null; }
  // types into the password. It only counts the letters, it does not keep them
  function pressType(s, k) { const was = s.code; if (k === '\x7f' || k === '\b') s.code = Math.max(0, was - 1); else if (k === 'space' || [...k].length === 1) s.code = Math.min(LONG, was + 1); if (s.code !== was) s.at[3] = s.t; }
  const DRAW = {
    switch(s) { // an eye. On is open
      const w = s.soft.on, look = 3.4 * sin(s.t * 1.7) * clamp(w * 2 - 1);
      return (x, y) => { if (abs(x) > 17) return null; const h = 5.8 * (1 - (x / 17) ** 2) ** .8; if (w < .14) { const lid = .6 + h * .42; if (abs(y - lid) < .85) return WHITE; return y > lid && y < lid + 2.6 && mod(floor(x + 40), 5) === 2 ? WHITE : null; }
        if (abs(y) > h * w) return null; const r = hyp(x - look, y); return r < 1.7 ? null : r < 4.6 ? [...RED, 3] : [...WHITE, 1]; };
    },
    slider(s) { // a wire. The more you pull, the tighter and hotter it gets
      const v = s.soft.volume, kx = -20 + 46 * v, L = kx + 26, A = 4.4 * Math.pow(1 - v, .8), c = v < .5 ? mix(CYAN, GOLD, v * 2) : mix(GOLD, RED, v * 2 - 1), wire = x => A * sin((x + 26) / L * Math.PI * 4) * clamp((kx - x) / 5) + .6 * v ** 3 * sin(s.t * 70 + x * .12), big = s.held === 'slider' ? 4.6 : 3.9;
      return (x, y) => { const r = hyp(x - kx, y); if (r < big) return r < 1.7 ? null : [...WHITE, 4]; if (x < -25.5) return x > -29 && abs(y) < 4.6 ? [...GRAY, 3] : null; if (x < kx && Math.min(abs(y - wire(x)), abs(y - wire(x + .6)), abs(y - wire(x - .6))) < .85) return [...c, 2];
        if (v > .93 && r > 5.4 && r < 8 && abs(sin(Math.atan2(y, x - kx) * 3 + floor(s.t * 12))) > .8) return [...GOLD, 1]; return null; };
    },
    stepper(s) { // it holds up the number
      const f = s.soft.up, up = [f[4], f[0], f[1], f[2], f[3]], q = s.t - s.at[2], hot = side => q < .18 && s.side === side, hop = q < .2 ? sin(q / .2 * Math.PI) * 1.1 : 0;
      return (x, y) => { const h = hand(x, y + hop, up); if (h) return h; for (const side of [-1, 1]) { const X = x - side * 22, bar = abs(X) < 4.4 && abs(y) < 1.1, post = side > 0 && abs(X) < 1.2 && abs(y) < 4; if (bar || post) return hot(side) ? [...GOLD, 2] : [...GRAY, 2]; } return null; };
    },
    password(s) { // it zips shut as you type
      const z = s.soft.zip, zx = -25 + 49 * z, bite = .4 * sin(s.t * 8) * (1 - z), seam = s.tall ? 2 : 0; // on one line of characters, so the gold stays inside the lips
      return (x, y) => { if (abs(x) > 26) return null; const edge = Math.sqrt(1 - (x / 26) ** 2); if (z > .02 && hyp(x - zx, y) < 2) return [...WHITE, 5]; if (z > .02 && seg(x, y, zx, 1, zx + 1.4 * sin(s.t * 9), 4.6) < .95) return [...WHITE, 5];
        if (x < zx) { if (abs(y) > .6 + 4.6 * edge) return null; return abs(y - seam) < 1.25 ? (mod(floor(x + 60) + (y > seam ? 1 : 0), 2) ? [...GOLD, 3] : null) : [...RED, 2]; }
        const q = clamp((x - zx) / Math.max(1, 26 - zx)), h = Math.max(.6 + 4.6 * edge * (1 - q) * z, Math.min(5.7, 6.6 * sin(Math.PI * Math.min(1, .14 + q * .86)) ** .55 * (1 - .35 * z)) * Math.min(1, edge * 1.7)) + bite; if (abs(y) > h) return null; if (abs(y) > h - 1.35) return [...RED, 2]; if (h > 2.6 && (y < -h + 3.4 || y > h - 2.7)) return mod(x + 60, 4) < .9 ? null : [...WHITE, 3]; return null; };
    },
    checkbox(s) { // the stamp comes down
      const q = s.t - s.at[4], go = q < .12 ? ease(q / .12) : q < .26 ? 1 : 1 - ease(clamp((q - .26) / .26)), sx = 21 * (1 - go), bump = q > .1 && q < .2 ? .8 : 0;
      return (x, y) => { const X = x - sx, Y = y - bump; if (abs(X) < 8.4 && Y > 1.4 && Y < 5.4) return Y > 4 ? [...RED, 4] : [...WHITE, 4]; if (abs(X) < 1.5 + clamp(-2 - Y) * 1.8 && Y > -5.6 && Y <= 1.4) return [...RED, 4]; if (go > .02 && abs(X) < 9.4 && Y > .4) return null;
        if (q > .11 && q < .34) { const w = (q - .11) * 60; if (y > .5 && abs(abs(x) - 11 - w) < 1.6 && abs(y - 3.6) < 2.4 - w * .12) return [...GOLD, 3]; }
        if (abs(x) < 9.4 && abs(y) < 5.8) { if (abs(x) > 8 || abs(y) > 4.7) return [...WHITE, 1]; if (s.mark && Math.min(seg(x, y, -4.6, -.2, -1.4, 2.6), seg(x, y, -1.4, 2.6, 4.8, -3)) < 1.25) return [...RED, 2]; } return null; };
    },
    button(s) { // it is under a cover, so you have to mean it
      const c = s.soft.open, q = s.fired === null ? 9 : s.t - s.fired, down = q < .1 ? ease(q / .1) : q < .3 ? 1 : q < 9 ? 1 - .45 * ease(clamp((q - .3) / .2)) : 0, a = -1.95 * c, ca = Math.cos(a), sa = sin(a), ry = 5.4 - 3 * down;
      return (x, y) => { const X = x + 14, Y = y - 4.2, lx = X * ca + Y * sa - 14, ly = Y * ca - X * sa; if (ly <= .3) { const e = hyp(lx / 14, ly / 9.8); if (e < 1.02 && e > .87) return [...CYAN, 3]; if (e <= .87 && c < .4 && abs(lx - ly * .6 - 6) < .7) return [...CYAN, 3]; }
        if (y > 4.2) return abs(x) < 16 ? [...GRAY, 1] : null; if (hyp(x / 9.6, (y - 4.2) / ry) < 1) return [...RED, 2]; if (q < .55) { const r = hyp(x, (y - 3) * 1.4), an = Math.atan2((y - 3) * 1.4, x); if (r > 11 + q * 14 && r < 15 + q * 40 && abs(sin(an * 6)) > .72) return [...GOLD, 2]; } return null; };
    },
  };
  const said = (s, k) => k === 'switch' ? [s.on ? 'On' : 'Off'] : k === 'slider' ? [Math.floor(s.soft.volume * 100 + .5) + '%'] : k === 'stepper' ? [`${s.count} ${s.count === 1 ? 'agent' : 'agents'}`] : k === 'password' ? (s.code ? ['•'.repeat(s.code)] : ['Password', DIM]) : k === 'checkbox' ? [s.mark ? 'Approved' : 'Not yet', s.mark ? null : DIM] : s.fired !== null ? ['Deployed', null, '✔'] : [s.open !== null ? 'Press it' : 'Deploy'];
  function pressLines(s, { focus = null, bg, color } = {}) {
    const n = high(s), g = sheet(47, s.tall ? 30 : 23), T = floor(s.t * 12);
    PRESS.forEach((k, i) => { const row = i * n + (s.tall ? 1 : 0), on = focus === i; if (s.tall) g.say(0, i * n, k, on ? GOLD : WHITE); else if (on) g.say(31, row, '›', GOLD);
      paint(g, row, s.tall ? 1 : 0, DRAW[k](s), { t: s.t, i: i + 21, torn: s.held !== k && mod(T + i * 5 + 9, 31) < 1, shaky: s.held === k ? .4 : 1 }); const [w, c, tick] = said(s, k); if (tick) g.say(32, row + 1, tick, GREEN); g.say(tick ? 34 : 32, row + 1, w, c || WHITE); });
    return g.lines({ bg, color });
  }
  // plays all six by itself: everyone starts together, three times over
  const BEATS = [.4, 2.8, 5.2], LOOP = 8, PLAN = { on: [true, false, true], volume: [.72, .28, 1], count: [3, 1, 5], code: [5, 2, 8], ok: [true, false, true] };
  function pressAuto(s, t) {
    const v = mod(t, LOOP), n = BEATS.filter(b => b <= v).length - 1; if (n < 0) return s; const id = floor(t / LOOP) * 3 + n, q = v - BEATS[n]; if (id !== s.beat) { s.beat = id; s.from = { volume: s.volume, count: s.count, code: s.code }; s.pushed = 0; if (s.on !== PLAN.on[n]) touch(s, 'switch'); if (s.ok !== PLAN.ok[n]) touch(s, 'checkbox'); }
    s.volume = s.from.volume + (PLAN.volume[n] - s.from.volume) * ease(clamp(q / .95)); s.held = q < .95 ? 'slider' : null;
    const step = (key, every) => { const to = PLAN[key][n], a = s.from[key], k = Math.min(abs(to - a), floor(q / every) + 1); return a + Math.sign(to - a) * k; }, c = step('count', .24); if (c !== s.count) touch(s, 'stepper', Math.sign(c - s.count)); const w = step('code', .13); if (w !== s.code) { s.code = w; s.at[3] = s.t; }
    if (s.pushed < 1) { s.pushed = 1; if (s.open === null) touch(s, 'button'); } if (s.pushed < 2 && q > .5) { s.pushed = 2; if (s.fired === null) touch(s, 'button'); } return s;
  }
  async function main(args = process.argv.slice(2)) { throw Error('Unavailable in Eve'); }
  module.exports = { PRESS, pressStart, pressStep, pressDown, pressDrag, pressUp, pressType, pressAuto, pressLines, main };

})();
