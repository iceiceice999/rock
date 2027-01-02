// Copyright (c) 2026 Ben Gordon (Benji, @benjix). MIT license. https://github.com/benjilx/cli-kit
// A download that flies you to a galaxy. The stars go as fast as your connection does. If it drops, you drift, and it picks up where it left off.
// Use it:  node galaxy.js https://example.com/demo.mov          a sample:  node galaxy.js
//   galaxyStart()                       a sky full of stars
//   galaxyStep(s, seconds, speed)       moves through it. speed is in bytes a second
//   galaxyLines(s, { name, got, size, speed, lost, end, bg, color })     21 lines, 43 wide. end is how long ago it finished, or null
(function () {
  'use strict';
  const { pixelMix: mix } = require('./pixels.js'), { sheet } = require('./sheet.js');
  const clamp = v => Math.max(0, Math.min(1, v)), ease = p => p * p * (3 - 2 * p), near = v => Math.floor(v + .5), rnd = n => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
  const WHITE = [255, 255, 255], DIM = [150, 150, 150], GREEN = [48, 209, 88], RED = [255, 105, 97], SKY = [120, 190, 255], VIOLET = [150, 130, 255], MB = 1e6, STARS = 150;
  const size = n => (n >= 1e9 ? `${(near(n / 1e8) / 10).toFixed(1)} GB` : n >= 1e8 ? `${near(n / MB)} MB` : n >= MB ? `${(near(n / 1e5) / 10).toFixed(1)} MB` : `${near(n / 1000)} KB`);
  // how fast it feels, 0 to 1: a phone signal is a stroll, and 100 MB a second is flat out
  const feel = speed => clamp(Math.log1p(speed / 4e5) / Math.log1p(250));
  function galaxyStart() { return { t: 0, v: 0, go: 0, tilt: 0 }; }
  function galaxyStep(s, dt, speed) { const to = feel(speed), k = to > s.v ? 3.4 : 6; s.v += (to - s.v) * (1 - Math.exp(-dt * k)); s.go += (.012 + Math.pow(s.v, 2.2) * 1.5) * dt; s.t += dt; return s; }
  function galaxyLines(s, { name = 'demo.mov', got = 0, size: all = null, speed = 0, lost = false, end = null, bg = [40, 40, 40], color = true } = {}) {
    const g = sheet(43, 21), cx = 42.5, cy = 37.5, big = end === null ? 0 : 1 - Math.pow(1 - clamp(end / 1.15), 3), R = big * 20, fast = Math.pow(s.v, 1.8);
    for (let i = 0; i < STARS; i++) { const z = 1 - ((s.go * (.75 + rnd(i) * .5) + rnd(i + 500)) % 1), a = rnd(i + 900) * Math.PI * 2 + i * 2.4, len = .004 + fast * .3 * (1.15 - z), off = 5 + rnd(i + 77) * 7, r0 = off / (z + .06), r1 = off / (z + len + .06), ca = Math.cos(a), sa = Math.sin(a), n = Math.max(1, Math.ceil(r0 - r1)), tint = mix(i % 3 ? SKY : VIOLET, WHITE, i % 5 === 0 ? 1 : .25);
      if (r1 > 62) continue; for (let j = 0; j < n; j++) { const r = r0 - j, q = 1 - j / n, x = cx + ca * r, y = cy + sa * r; if (r < 9 || (Math.abs(x - cx) < 15 && Math.abs(y - cy) < 7 && !big) || y > 75) continue; if (big && Math.hypot((x - cx) * .8, (y - cy) * 1.3) < R * 1.7) continue; const lit = clamp((r - 7) / 22) * (.35 + .65 * q) * (fast < .02 ? .55 + .45 * Math.sin(s.t * 2 + i) : 1); if (lit > .12) g.dot(x, y, mix(bg, mix(tint, WHITE, q * q * fast), lit)); } }
    if (big) { // you arrive at a galaxy: two arms of stars around a bright middle, turning, faster near the center
      const turn = (1 - big) * 2.6, tip = -.34, ct = Math.cos(tip), st = Math.sin(tip);
      g.box(0, 0, 43, 38, (x, y) => { const dx = (x - 21.25) * 2, dy = (y - 18.75) * 2, u = dx * ct + dy * st, w = (dy * ct - dx * st) / .46, r = Math.hypot(u, w) / big; return r < 40 ? [...mix([255, 214, 170], [90, 110, 220], clamp(r / 16)), .42 * Math.pow(1 - r / 40, 2.4)] : null; });
      for (let i = 0; i < 900; i++) { const kind = i % 10, core = kind < 3, loose = kind === 9, q = rnd(i + 40), r = core ? 1 + 8 * q * q : 5 + 36 * Math.pow(q, .8), arm = loose ? rnd(i + 80) * Math.PI * 2 : (i % 2) * Math.PI + (rnd(i + 80) + rnd(i + 81) - 1) * (core ? 3 : .62);
        const a = arm + Math.log(r / 4 + 1) * 2.1 - s.t * 1.5 / (1 + r * .09) - turn, u = Math.cos(a) * r * big, w = Math.sin(a) * r * big * .46, x = cx + u * ct - w * st, y = cy + u * st + w * ct; if (y > 75) continue;
        const far = r / 41, tint = core ? mix([255, 244, 220], [255, 206, 140], q) : i % 13 === 0 ? [255, 130, 190] : mix([225, 236, 255], i % 3 ? [110, 170, 255] : [180, 140, 255], far), lit = (core ? 1 : 1 - far * .22) * (.82 + .18 * Math.sin(s.t * 2.2 + i * 1.7)) * clamp(big * 2.5); g.dot(x, y, mix(bg, tint, lit)); } }
    const mid = (y, w, c) => g.say(near(21.5 - [...w].length / 2), y, w, c), p = all ? Math.floor(Math.min(1, got / all) * 100) + '%' : size(got), short = [...name].slice(0, 22).join('');
    if (!big) { mid(9, short, null); mid(10, p, DIM); }
    if (end !== null) { g.say(0, 20, '✔', GREEN); g.say(2, 20, short); const w = size(got); g.say(43 - w.length, 20, w, DIM); } else { g.say(0, 20, all ? `${size(got)} of ${size(all)}` : size(got), DIM); const w = lost ? 'Connection lost' : `${size(speed)}/s`; g.say(43 - w.length, 20, w, lost ? RED : null); }
    return g.lines({ bg, color });
  }
  // the sample: slow, then fast, then the connection drops for a moment, and then it is back
  const RATE = t => (t < .5 ? 3 + 4 * t : t < 2.1 ? 5 + 137 * ease((t - .5) / 1.6) : t < 2.9 ? 142 + 5 * Math.sin(t * 9) : t < 3.05 ? 142 * (1 - (t - 2.9) / .15) : t < 4.3 ? 0 : t < 4.9 ? 146 * ease((t - 4.3) / .6) : 146 + 5 * Math.sin(t * 8)) * MB, OVER = 6.3;
  const SUM = (() => { const a = [0]; for (let i = 0; i < OVER * 60; i++) a.push(a[i] + Math.max(0, RATE(i / 60)) / 60); return a; })();
  function galaxySample(s, t, o = {}) { const got = SUM[Math.min(SUM.length - 1, Math.floor(t * 60))]; return galaxyLines(s, { ...o, got, size: SUM[SUM.length - 1], speed: near(RATE(t) / MB) * MB, lost: t > 3.05 && t < 4.3, end: t >= OVER ? t - OVER : null }); }
  const galaxyRate = t => (t >= OVER ? 0 : Math.max(0, RATE(t)));
  async function main(args = process.argv.slice(2)) { throw Error('Unavailable in Eve'); }
  module.exports = { galaxyStart, galaxyStep, galaxyLines, galaxySample, galaxyRate, main };

})();
