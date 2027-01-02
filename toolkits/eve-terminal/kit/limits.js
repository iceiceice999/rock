// Copyright (c) 2026 Ben Gordon (Benji, @benjix). MIT license. https://github.com/benjilx/cli-kit
// Six gauges for agents in the glitch style, three rows each: context, tokens, cost, rate limit, time left, agents running
// Watch them:  node limits.js          one:  node limits.js context 62          in Claude Code:  set it as your status line, and it reads the real numbers
//   limitsLines(kind, t, value, { bg, color })     three lines, 47 wide, t seconds in. value is a percent for context and rate, tokens, dollars, seconds, or how many agents
(function () {
  'use strict';
  const { sheet, sheetRun } = require('./sheet.js'), { paint, fist, hand, seg, rnd, clamp, ease, mod, hyp, sin, WHITE, RED, CYAN, GOLD, GREEN, GRAY } = require('./glitch.js').glitchPen;
  const abs = Math.abs, floor = Math.floor, PI = Math.PI, FULL = 5.3, DIM = [150, 150, 150], WINDOW = 5 * 3600;
  // each one gives the color of a dot, from the middle: x is -30 to 30, y is -6 to 6. v is the number, and u is seconds since the limit was lifted, or -1
  const DRAW = {
    context(t, v) { // a jar fills with eyes
      const many = clamp(v / 100) * 14, look = 1.05 * sin(t * 1.5), wob = v > 85 ? .35 * sin(t * 30) : 0;
      return (x, y) => { x -= wob; const n0 = floor((x + 21) / 6), row = y > .15 ? 0 : 1, i = row * 7 + (row ? 6 - n0 : n0); if (n0 >= 0 && n0 < 7 && i < many) { const grow = Math.min(1, many - i), drop = (1 - grow) * -4, ex = x + 21 - n0 * 6 - 3, ey = y - (row ? -2.3 : 2.5) - drop, r = hyp(ex / 1.15, ey); if (r < 2.35) { if (mod(t * .8 + rnd(i, 2) * 5, 3.4) < .13) return abs(ey) < .6 ? [...WHITE, 3] : null; return hyp((ex - look) / 1.1, ey) < .95 ? null : [...WHITE, 3]; } }
        if (abs(x) > 22 && abs(x) < 23.4 && y > -5) return [...CYAN, 2]; if (y > 5 && abs(x) < 23) return [...CYAN, 2]; if (y < -5 && abs(x) < 24.5) return [...(v > 85 ? RED : GRAY), 2]; return null; };
    },
    tokens(t, v, u, of, stop) { // a mouth eats coins
      const T = t * 2.4, most = stop === null ? Infinity : floor(stop * 2.4) + 3, fed = floor(T) + 1 > most, q = fed ? 0 : mod(T, 1), open = fed ? .1 : .16 + .62 * abs(sin(q * PI));
      return (x, y) => { const X = x + 17, r = hyp(X / 1.5, y); if (r < 5.9) { const a = abs(Math.atan2(y, X / 1.5)); if (a < open) return a > open - .3 && r > 2.4 && mod(floor(x), 2) ? [...WHITE, 4] : null; if (hyp(X + .5, y + 3.2) < 1.15) return null; return [...RED, 3]; }
        for (let i = 0; i < 5; i++) { if (floor(T) + i + 1 > most) break; const cx = -12 + (i + 1 - mod(T, 1)) * 10.4, d = hyp((x - cx) / 1.3, y - .7 * sin(cx * .3)); if (cx > -13 && d < 3) return d < 1.9 && d > 1.1 ? null : [...GOLD, 2]; } if (abs(X + 1) < 12 && r > 6.6 && r < 8 && !fed && q < .16 && x < -8 && abs(y) > 4) return [...GOLD, 1]; return null; };
    },
    cost(t, v) { // a dollar bill burns for every dollar, and the next one is under it
      const p = mod(Math.floor(v * 100 + .5) / 100, 1), T = floor(t * 15), at = 27 - 55 * p, dark = [58, 104, 74];
      // 1 is the green, 2 is the white in the middle, and the dollar sign is a hole in it
      const bill = (x, y) => { const X = abs(x), Y = abs(y - .5); if (X > 28 || Y > 4.6) return 0; if (hyp(x / 8.6, (y - .5) / 5) < 1) { const c = floor(x + 2.5), r = floor(y + 3), on = r >= 0 && r < 7 && c >= 0 && c < 5 && [4, 30, 5, 14, 20, 15, 4][r] >> c & 1; return on ? 0 : 2; } return (X > 25 && X < 26.6 && Y < 3) || (X > 14 && X < 21 && Y < 1) ? 0 : 1; };
      return (x, y) => { const edge = at + 1.6 * sin(y * 1.1 + t * 5) + 1.1 * (rnd(floor(y + 9), T) - .5), d = x - edge, lick = 5.4 + 3.4 * rnd(floor(x / 3) + 40, T) * (1 - clamp(abs(d - 1) / 6)); // how far the fire has come, and how high it goes
        if (d > -2.6 && d < 5 && y > 5.6 - lick * 1.5 * (1 - clamp(abs(d - .8) / 5.2)) && y < 5.8) return [...(abs(d) < 1.1 ? WHITE : d < 2.4 ? GOLD : RED), 5];
        if (d > 3 && d < 15 && y < 2 && rnd(floor(x / 2), floor(y + t * 9)) < .05) return [...(rnd(floor(x), T) < .5 ? GOLD : RED), 4]; if (d < 0) { const k = bill(x, y); return k ? [...(k === 2 ? WHITE : GREEN), 3] : null; } return abs(x) < 28 && abs(y - .5) < 4.6 && (abs(x) > 26.8 || abs(y - .5) > 3.6) ? [...dark, 1] : null; };
    },
    rate(t, v, u) { // a hand squeezes the hose shut
      const g = u >= 0 ? ease(clamp((u - .05) / .2)) : 0, sq = u >= 0 ? 1 - g : clamp(v / 100), flow = 1 - sq, T = floor(t * 14), up = -7 * g + (sq > .93 ? .4 * sin(t * 42) : 0), bulge = 2.2 * sq * (u >= 0 ? 0 : 1);
      return (x, y) => { const k = Math.exp(-((x / 6) ** 2)), wide = 2.7 + bulge * Math.exp(-(((x + 13) / 6) ** 2)) - 2.1 * sq * k, X = x / .92, Y = (y - up * .8 + .2) / .92; if (g < 1 && fist(X, Y)) return [...WHITE, 5]; if (x < 14) { if (abs(y - .6) < wide) return abs(y - .6) > wide - 1.15 ? [...GREEN, 3] : flow > .04 && mod(x - t * 40 * flow, 7) < 3 ? [...CYAN, 2] : null; return null; }
        if (x < 16.4) return abs(y - .6) < 3.9 ? [...GOLD, 4] : null; const d = x - 16, sag = d * d * .018, w = (.7 + d * .13) * (.35 + 1.4 * flow); if (flow > .06 && abs(y - .6 - sag * (1.4 - flow)) < w && rnd(floor(x - t * 60), floor(y) + 3) < .86) return [...(rnd(floor(x), T + floor(y)) < .25 ? WHITE : CYAN), 2];
        if (flow <= .06) { const q = mod(t * 1.3, 1); if (hyp(x - 17.4, y - 2.6 - q * q * 5) < 1) return [...CYAN, 2]; } return null; };
    },
    left(t, v, u, of) { // the fuse burns down, and then there is a new one
      const again = u >= .55 ? ease(clamp((u - .55) / .35)) : 0, p = again ? 1 - again : u >= 0 ? 1 : 1 - clamp(v / of), bx = 21, sx = -28 + 41 * p, wave = x => -1.2 + 2.6 * sin(x * .24 + 1) * clamp((14 - x) / 6), sy = wave(sx), T = floor(t * 16);
      return (x, y) => { if (u >= 0 && !again) { const r = hyp((x - 13) / 1.7, y), an = Math.atan2(y, (x - 13) / 1.7); if (u < .5) { const far = 3 + u * 34; if (r < far && r > u * 30 - 3 && r < far * (.62 + .5 * rnd(floor((an + PI) * 4), 3))) return [...[GOLD, RED, WHITE][floor(rnd(floor(x / 2), T) * 3)], 4]; } return u >= .3 && y > 5 && x > 4 && rnd(floor(x / 2), 5) < .5 ? [...GRAY, 1] : null; }
        const r = hyp((x - bx) / 1.2, y - 1.1 - (again ? 11 * (1 - again) : 0)); if (r < 4.8) return hyp(x - bx + 2.4, y + .9) < 1.2 ? [...WHITE, 4] : [...(!again && p > .8 && mod(floor(t * 8), 2) ? RED : GRAY), 3]; if ((!again || again > .8) && x > bx - 7.4 && x < bx - 4 && y > -3.6 && y < 0) return [...GRAY, 3]; if (x > sx && x < bx - 7 && abs(y - wave(x)) < .95) return [...WHITE, 2];
        if (again) return null; const d = hyp(x - sx, y - sy); if (d < 1.4) return [...WHITE, 5]; if (d < 4.6 && abs(sin(Math.atan2(y - sy, x - sx) * 4 + T * 1.7)) > .72) return [...(rnd(T, floor(d)) < .5 ? GOLD : RED), 4]; return x < sx - 2 && x > -29 && y > 4.8 && rnd(floor(x), 9) < .5 ? [...GRAY, 1] : null; };
    },
    agents(t, v) { // one more shadow on the wall for each
      const n = Math.ceil(v - 1e-6), at = [0, -12, 12, -22, 22, -6, 6, -17, 17].slice(0, n), last = v - (n - 1);
      return (x, y) => { for (let i = at.length - 1; i >= 0; i--) { const back = i > 4 ? .8 : 1, rise = (i === n - 1 ? 1 - ease(clamp(last)) : 0) * 11, X = (x - at[i] - .5 * sin(t * 1.3 + i * 2)) / back, Y = y - rise - (i % 2 ? .6 : 0) - .3 * sin(t * 2 + i); const head = hyp(X / 3.1, (Y + 2) / 3.3) < 1, body = Y > 1.2 && abs(X) < 5.4 && hyp(X / 5.4, (Y - 5.6) / 4.4) < 1; if (!head && !body) continue; if (head && abs(Y + 2.2) < .75 && abs(abs(X) - 1.35) < .75) { if (mod(t + i * 1.3, 2.7) > .12) return null; } return [...(i > 4 ? [84, 84, 92] : i % 2 ? [150, 150, 158] : WHITE), i > 4 ? 1 : 3 + (i === 0 ? 1 : 0)]; } return y > 5 ? [...GRAY, 0] : null; };
    },
  };
  const ORDER = ['agents', 'tokens', 'left', 'rate', 'cost', 'context']; // top to bottom
  const LIMITS = Object.keys(DRAW), NAMES = { rate: 'rate limit', left: 'time left', agents: 'agents running' };
  const clock = s => { s = Math.max(0, Math.ceil(s - 1e-6)); const h = floor(s / 3600), m = floor(s / 60) % 60; return h ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}:${String(s % 60).padStart(2, '0')}`; }, commas = n => String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, ',');
  const says = (k, v, u) => k === 'context' ? [Math.round(v) + '%', v > 85 ? 'almost full' : 'full'] : k === 'tokens' ? [commas(v), 'tokens'] : k === 'cost' ? ['$' + (Math.floor(v * 100 + .5) / 100).toFixed(2), 'so far'] : k === 'rate' ? (u >= 0 ? ['0%', 'open again'] : [Math.round(v) + '%', v >= 99.5 ? 'limit hit' : 'used']) : k === 'left' ? (u >= 0 ? ['Reset', ''] : [clock(v), 'until it resets']) : [`${floor(v + 1e-6)}`, floor(v + 1e-6) === 1 ? 'agent' : 'agents'];
  function put(s, row, oy, k, t, v, { end = null, of = WINDOW } = {}) {
    const i = LIMITS.indexOf(k), u = end !== null && t >= end && (k === 'rate' || k === 'left') ? t - end : -1, torn = u >= 0 ? u < .1 : mod(floor(t * 12) + i * 5 + 2, 25) < 2; paint(s, row, oy, DRAW[k](t, v, u, of, end), { t, i: i + 61, torn });
    const [a, b] = says(k, v, u); s.say(32, row + 1, a, (k === 'context' && v > 85) || (k === 'rate' && u < 0 && v >= 99.5) ? RED : WHITE); s.say(32, row + 2, b, DIM);
  }
  function limitsLines(kind, t, value, o = {}) { const s = sheet(47, 3); put(s, 0, 0, kind, t, value, o); return s.lines(o); }
  // made-up numbers, to watch all six at once. The clock is a real one
  const sample = t => { const p = clamp(t / FULL), step = q => clamp((p - q) / .06); return { context: 34 + 58 * p, tokens: 84210 + 12690 * p, cost: .84 + 1.27 * p, rate: 52 + 48 * clamp(p / .8), left: FULL - t, agents: 1 + step(.12) + step(.32) + step(.52) + step(.72) }; };
  function limitsAll(t, o = {}) { const tall = o.tall !== false, s = sheet(47, tall ? 30 : 23), v = sample(t); ORDER.forEach((k, i) => { if (tall) s.say(0, i * 5, NAMES[k] || k, WHITE); put(s, i * (tall ? 5 : 4) + (tall ? 1 : 0), tall ? 1 : 0, k, t, v[k], { end: FULL, of: FULL + .6 }); }); return s.lines(o); }
  // the numbers Claude Code gives a status line
  function limitsRead(d, now = Date.now() / 1000) {
    const o = {}, num = v => typeof v === 'number' && isFinite(v) && v >= 0, c = d.context_window || {}, r = (d.rate_limits || {}).five_hour || {}; if (num(c.used_percentage)) o.context = c.used_percentage; if (num(c.total_input_tokens) || num(c.total_output_tokens)) o.tokens = (c.total_input_tokens || 0) + (c.total_output_tokens || 0);
    if (d.cost && num(d.cost.total_cost_usd)) o.cost = d.cost.total_cost_usd; if (num(r.used_percentage)) o.rate = r.used_percentage; if (num(r.resets_at)) o.left = Math.max(0, r.resets_at - now); return o;
  }
  async function main(args = process.argv.slice(2)) { throw Error('Unavailable in Eve'); }
  module.exports = { LIMITS, limitsLines, limitsAll, limitsRead, main };

})();
