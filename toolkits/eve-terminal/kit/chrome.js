// Copyright (c) 2026 Ben Gordon (Benji, @benjix). MIT license. https://github.com/benjilx/cli-kit
// Six controls made of liquid metal: a switch, a slider, a button, tabs, a stepper, and a passcode. They play until you click one, drag the slider, or use the keys.
// Try them:  node chrome.js
//   chromeStart({ on, volume, tab, count, code })        a set of controls
//   chromeAuto(s, seconds)                               plays all six together, an 8 second loop
//   chromeDown(s, x, y), chromeDrag(s, x), chromeUp(s)   the mouse, in characters from the top left
//   chromeStep(s, seconds)                               moves the metal along
//   chromeLines(s, { bg, color, focus })                 29 lines, 47 wide. With tall: false, 23 lines
(function () {
  'use strict';
  const { pixelMix: mix } = require('./pixels.js'), { sheetStack, sheetTall } = require('./sheet.js');
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), near = v => Math.floor(v + .5), hyp = Math.hypot;
  const WHITE = [255, 255, 255], DIM = [150, 150, 150], GREEN = [48, 209, 88], INK = [18, 20, 26], WELL = [26, 26, 30];
  const TABS = ['Day', 'Week', 'Year'], TABX = [3.5, 11.5, 20], TABW = [3, 3.5, 3.5];
  // what the metal reflects, from straight up to straight down: a bright sky, a dark horizon, and a pale floor
  const SKY = [[-1, [255, 255, 255]], [-.5, [206, 216, 232]], [-.12, [126, 138, 160]], [.06, [30, 34, 46]], [.3, [74, 82, 102]], [.62, [170, 178, 196]], [1, [240, 244, 252]]];
  const sky = v => { v = clamp(v, -1, 1); let i = 0; while (i < SKY.length - 2 && v > SKY[i + 1][0]) i++; return mix(SKY[i][1], SKY[i + 1][1], clamp((v - SKY[i][0]) / (SKY[i + 1][0] - SKY[i][0]))); };
  // distances: a ball, a line with round ends, and two shapes that run together like drops do
  const ball = (x, y, cx, cy, r) => hyp(x - cx, y - cy) - r, rod = (x, y, a, b, c, d, r) => { const l = (c - a) ** 2 + (d - b) ** 2 || 1e-9, p = clamp(((x - a) * (c - a) + (y - b) * (d - b)) / l); return hyp(x - a - (c - a) * p, y - b - (d - b) * p) - r; }, join = (a, b, k) => { const h = Math.max(0, k - Math.abs(a - b)) / k; return Math.min(a, b) - h * h * k * .25; };
  // pale(x) is how much to calm it down behind a word, so the word can be read
  // paints the metal in a shape, fn(x, y), in the block at (ox, oy). thick is how far in from the edge it curves, and wave bends what it reflects
  // a little flatter than it is wide, so it keeps clear of the name above it
  const flat = y => 3 + (y - 3) * 1.3;
  function metal(s, ox, oy, t, shape, thick = 2.4, wave = null, pale = null) {
    const fn = (x, y) => shape(x, flat(y));
    s.box(ox, oy, 24, 6, (x, y) => { const d = fn(x, y); if (d > .5) return null; const e = .25, gx = fn(x + e, y) - fn(x - e, y), gy = fn(x, y + e) - fn(x, y - e), g = hyp(gx, gy) || 1, tip = clamp(1 + d / thick), v = gy / g * tip + gx / g * tip * .22 + Math.sin((x + ox) * .33 - t * 1.7 + y * .12) * .17 + (wave ? wave(x, y) : 0);
      const shine = Math.pow(clamp(1 - Math.abs((x + ox + (6 - y) * .8 + oy * .45) - ((t * 20) % 90 - 12)) / 4), 2) * .75; return [...mix(mix(sky(v), [206, 214, 230], pale && Math.abs(y - 3) < 1.1 ? pale(x) : 0), WHITE, shine), clamp(.5 - d)]; });
  }
  const spring = (q, to, k, c, dt) => { q[1] += ((to - q[0]) * k - q[1] * c) * dt; q[0] += q[1] * dt; };
  function chromeStart({ on = false, volume = .3, tab = 0, count = 1, code = 0, tall = true } = {}) {
    return { t: 0, tall, on, volume, tab, count, code, held: null, saved: 0, press: null, a: [on ? 1 : 0, 0], b: [on ? 1 : 0, 0], v: [volume, 0], lag: [volume, 0], dent: [0, 0], l: [TABX[tab] - TABW[tab], 0], r: [TABX[tab] + TABW[tab], 0], n: [0, 1, 2, 3].map(i => [i < count ? 1 : 0, 0]), mid: [count, 0], pin: [0, 1, 2, 3].map(i => (i < code ? 1 : 0)), fuse: code > 3 ? 1 : 0, beat: null };
  }
  function chromeStep(s, dt) {
    for (let left = Math.min(dt, .2); left > 1e-6; left -= 1 / 120) { const h = Math.min(left, 1 / 120); s.t += h;
      const go = s.on ? 1 : 0; spring(s.a, go, 620, 36, h); spring(s.b, go, 210, 19, h); spring(s.v, s.volume, 700, 40, h); spring(s.lag, s.volume, 150, 13, h); spring(s.dent, s.held === 'button' ? 1 : 0, 520, 19, h);
      const L = TABX[s.tab] - TABW[s.tab], R = TABX[s.tab] + TABW[s.tab], right = L > s.l[0]; spring(s.l, L, right ? 170 : 620, right ? 20 : 38, h); spring(s.r, R, right ? 620 : 170, right ? 38 : 20, h);
      s.n.forEach((q, i) => spring(q, i < s.count ? 1 : 0, 130, 15, h)); spring(s.mid, s.count, 130, 17, h);
      s.pin = s.pin.map((v, i) => clamp(v + (i < s.code ? h / .5 : -h / .25))); s.fuse = clamp(s.fuse + (s.code > 3 && s.pin[3] >= 1 ? h / .8 : -h / .25)); }
    return s;
  }
  // which control is under a character, and where in it
  const at = (s, x, y) => { const n = s.tall ? 5 : 4, r = Math.floor(y / n), l = y - r * n - (s.tall ? 1 : 0); return x < 0 || x >= 24 || y < 0 || r > 5 || l < 0 || l > 2 ? null : [CHROME[r], x]; };
  const press = (s, k, x) => { if (k === 'switch') s.on = !s.on; else if (k === 'slider') s.volume = clamp((x - 3) / 18); else if (k === 'button') { s.press = s.t; s.saved++; } else if (k === 'tabs') s.tab = x < 7.3 ? 0 : x < 15.8 ? 1 : 2; else if (k === 'stepper') { if (x > 17) s.count = Math.min(4, s.count + 1); else if (x < 5) s.count = Math.max(1, s.count - 1); } else if (k === 'passcode') s.code = s.code > 3 ? 0 : s.code + 1; };
  // all six at once, on the same beats, over and over
  const BEATS = [0, .5, 2, 3.5, 5], AUTO = { on: [true, false, true, false, true], volume: [.3, .85, .45, 1, .7], tab: [0, 1, 2, 1, 2], count: [1, 2, 3, 4, 3], code: [0, 1, 2, 3, 4] };
  function chromeAuto(s, t) { const v = t % 8, n = BEATS.filter(b => b <= v).length - 1, was = n ? AUTO.volume[n - 1] : AUTO.volume[4], beat = Math.floor(t / 8) * 5 + n; if (beat !== s.beat) { s.beat = beat; for (const k of ['on', 'tab', 'count', 'code']) s[k] = AUTO[k][n]; if (n) { s.press = s.t; s.saved++; } else s.press = null; } s.held = n && v - BEATS[n] < .14 ? 'button' : null; const e = clamp((v - BEATS[n]) / 1.1); s.volume = was + (AUTO.volume[n] - was) * e * e * (3 - 2 * e); return s; }
  function chromeDown(s, x, y) { const q = at(s, x, y); if (!q) return null; s.held = q[0]; press(s, ...q); return q[0]; }
  function chromeDrag(s, x) { if (s.held === 'slider') s.volume = clamp((x - 3) / 18); }
  function chromeUp(s) { s.held = null; }
  const well = (g, oy, fn, c) => g.box(0, oy, 24, 6, (x, y) => { const d = fn(x, flat(y)); return d > .5 ? null : [...(typeof c === 'function' ? c(x, y, d) : c), clamp(.5 - d)]; });
  // each one draws in 24 pixels by 6, from line oy down, and gives back its name and what it is set to
  const DRAW = {
    switch(g, oy, s) { const lit = clamp(s.a[0]), X = v => 3 + v * 9, w = Math.abs(s.a[0] - s.b[0]); well(g, oy, (x, y) => rod(x, y, 2.5, 3, 12.5, 3, 2.5), (x, y, d) => mix(mix(WELL, mix([24, 120, 56], GREEN, y / 6), lit), [0, 0, 0], clamp(1 + d) * .3)); metal(g, 0, oy, s.t, (x, y) => join(ball(x, y, X(s.a[0]), 3, 2 - Math.min(.5, w * .9)), ball(x, y, X(s.b[0]), 3, 2 - Math.min(1, w * 1.7)), 4), 2.4); return ['Dark mode', s.on ? 'On' : 'Off']; },
    slider(g, oy, s) { const X = v => 3 + v * 18, h = X(s.v[0]), w = clamp((s.v[0] - s.lag[0]) * 18, -5, 5); well(g, oy, (x, y) => rod(x, y, 1.2, 3, 22.8, 3, .9), [66, 66, 72]); metal(g, 0, oy, s.t, (x, y) => join(rod(x, y, 1.2, 3, h, 3, .95), join(ball(x, y, h, 3, 2.1 - Math.abs(w) * .1), ball(x, y, h - w, 3, 1.4 - Math.abs(w) * .1), 3), 2.6), 2.4); return ['Volume', `${near(s.volume * 100)}%`]; },
    button(g, oy, s) { const d = s.dent[0], u = s.press === null ? 9 : s.t - s.press; metal(g, 0, oy, s.t, (x, y) => rod(x, y, 2.7 + d * .9, 3, 21.3 - d * .9, 3, 2.5 - d * .5), 2.7, (x, y) => { const r = Math.hypot(x - 12, (y - 3) * 1.4); return u < 1.4 ? Math.sin(r * 1.1 - u * 17) * .8 * Math.exp(-u * 2.3) * clamp(u * 18 - r + 2) : 0; }, x => clamp((3.6 - Math.abs(x - 12)) / 1.4) * .85); g.say(10, oy / 2 + 1, 'Save', INK); return ['Settings', u < 9 ? 'Saved' : 'Not saved']; },
    tabs(g, oy, s) { well(g, oy, (x, y) => rod(x, y, 2.5, 3, 21.5, 3, 2.5), WELL); const l = s.l[0], r = s.r[0], w = Math.max(.1, r - l), thin = 2.45 * clamp(6.4 / w, .45, 1); metal(g, 0, oy, s.t, (x, y) => { const L = l + 2, R = Math.max(L + .1, r - 2), v = clamp((x - L) / (R - L)); return rod(x, y, L, 3, R, 3, 2.45 - (2.45 - thin) * Math.sin(v * Math.PI)); }, 2.5, null, x => (x > l + .6 && x < r - .6 ? .85 : 0)); TABS.forEach((n, i) => { const x = Math.floor(TABX[i] - n.length / 2 + .5), on = l < x + 1 && r > x + n.length - 1; g.say(x, oy / 2 + 1, n, on ? INK : [190, 190, 196]); }); return ['Range', TABS[s.tab]]; },
    stepper(g, oy, s) { const x0 = 12 - (s.mid[0] - 1) * 2, on = s.n.map((q, i) => [x0 + (i ? (i - 1 + clamp(q[0], 0, 1.3)) : 0) * 4, q[0]]); metal(g, 0, oy, s.t, (x, y) => on.reduce((d, [cx, v], i) => (v < .03 && i ? d : join(d, ball(x, y, cx, 3, 2.2 * clamp(.35 + v * .65, 0, 1.12)), 1.1)), 99), 2.3); g.say(1, oy / 2 + 1, '−', s.count > 1 ? WHITE : [96, 96, 100]); g.say(22, oy / 2 + 1, '+', s.count < 4 ? WHITE : [96, 96, 100]); return ['Guests', String(s.count)]; },
    passcode(g, oy, s) {
      // a drop lands in each ring. After the fourth they run together into one bar
      const X = [3, 9, 15, 21], f = s.fuse, e = f * f * (3 - 2 * f), drop = v => { const w = clamp(v / .55), z = clamp((v - .55) / .45); return [-2 + 5 * w * w, v < .55 ? 1.5 : 1.5 + .6 * z + Math.sin(z * Math.PI) * .5]; };
      X.forEach((cx, i) => { if (s.pin[i] < .5) for (let y = 0; y < 12; y++) for (let x = 0; x < 10; x++) if (Math.abs(hyp(x - 4.5, y - 5.5) - 3.9) < .5) g.dot(cx * 2 - 5 + x, oy * 2 + y, [142, 148, 164]); });
      if (s.pin[0] > 0) metal(g, 0, oy, s.t, (x, y) => { let d = 99; s.pin.forEach((v, i) => { if (v > 0) { const [cy, r] = drop(v); d = join(d, ball(x, y, X[i], cy, r), .6 + e * 4); } }); return f > 0 ? join(d, rod(x, y, 3, 3, 21, 3, 2.5 * e + Math.sin(f * Math.PI) * .2), 1.5) : d; }, 2.5, (x, y) => (f > 0 && f < 1 ? Math.sin(hyp(x - 12, y - 3) * 1.1 - f * 12) * .6 * (1 - f) : 0));
      return ['Passcode', f > .75 ? 'Unlocked' : `${s.code} of 4`]; },
  }, CHROME = Object.keys(DRAW);
  function chromeLines(s, o = {}) {
    return sheetStack(CHROME, s.tall, (g, y, n, i) => { const k = CHROME[i], [a, b] = DRAW[k](g, y * 2, s), done = (k === 'button' && s.press !== null) || (k === 'passcode' && s.fuse > .75); g.say(30, y + 1, a, o.focus === i ? GREEN : null); g.say(31 + a.length, y + 1, k === 'button' ? (s.press === null ? '' : b) : b, done ? GREEN : DIM); }).lines(o);
  }
  async function main(args = process.argv.slice(2)) { throw Error('Unavailable in Eve'); }
  module.exports = { chromeStart, chromeStep, chromeDown, chromeDrag, chromeUp, chromeAuto, chromeLines, main };

})();
