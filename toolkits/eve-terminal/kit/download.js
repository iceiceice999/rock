// Copyright (c) 2026 Ben Gordon (Benji, @benjix). MIT license. https://github.com/benjilx/cli-kit
// Six download states. Every file arrives as itself:
//   photo    a mosaic that sharpens into the picture         song     its waveform, then it plays
//   video    film coming off the reel, then it runs          font     Aa and Bb, inked in
//   vacuum   loose files, sealed into one tight brick        model    a wireframe that gets its faces
// Watch them:  node download.js          around a command:  node download.js song curl -O https://example.com/demo.mp3
//   downloadLines(kind, t, p, { name, size, end, bg, color })     3 lines, 47 wide. t is seconds, p is 0 to 1, and end is when it finished
(function () {
  'use strict';
  const { pixelMix: mix } = require('./pixels.js'), { sheet, sheetRun, sheetStack, sheetTall } = require('./sheet.js');
  const clamp = v => Math.max(0, Math.min(1, v)), ease = p => p * p * (3 - 2 * p), near = v => Math.floor(v + .5), mod = (a, b) => ((a % b) + b) % b, TAU = Math.PI * 2;
  const WHITE = [255, 255, 255], DIM = [150, 150, 150], GREEN = [48, 209, 88], PLATE = [58, 58, 62];
  // a wave, from a film by Daniel Torobekov (Pexels), 24 pixels by 6, and two pairs of letters, 48 dots by 12
  const PHOTO = 'acfacf9cf9cf9cf8cf8cf8cf8cf8cf7cf7cf7cf7cf7cf7cf7cf7cf7cf7cf7cf7cf8cf8cfcdfcdfbdfbdfbdfadfacfacfacf9cf8cf8cf8cf8cf8cf8cf8bf8bf7bf7bf7bf7bf6bf7bfbdfacf9ce8be8be8beacfbdf9cfacfadfadfbdfadf9cf9cf9cf8cf8cf8bf7bf7bf7bf6bf7ad7ad69d69d69d59d9beeffeffeffdef8be5ad4ad39c49c49d59d59d59d59d59d48d48d8ad8ad8ad79d79d69c69cabdbcdbbd9bd37a16a16a16a16a16a16a16a16a16a16a16a16a79b79b68b68b68b68b58b47a47a36937a36a37a26a169169169069059059059059058058'.match(/.../g).map(h => [...h].map(c => parseInt(c, 16) * 17));
  const INK = [...'0000000000000200007f0c00030000318c0007000031cc000780e0318d80038370338ee00983303f8c6009c07031cc601fc1b031cc6010e33031cc6020e370318e4030f3307e0f80'].map(c => parseInt(c, 16).toString(2).padStart(4, '0')).join('');
  const SONG = Array.from({ length: 48 }, (_, i) => { const h = Math.sin(i * 12.9898) * 43758.5453, r = h - Math.floor(h), part = i < 7 ? .25 + i * .06 : i < 20 ? .66 : i < 26 ? .36 : i < 43 ? 1 : 1 - (i - 42) * .17; return Math.max(.08, part * (.55 + .45 * r)); });
  // a crystal lying on its side: a point, two rings of six, and a point. Every face is a list of corners
  const SIDES = 6, V = [[-1, 0, 0], ...[-.52, .5].flatMap(x => Array.from({ length: SIDES }, (_, i) => [x, Math.cos(i / SIDES * TAU), Math.sin(i / SIDES * TAU)])), [1, 0, 0]], FACES = Array.from({ length: SIDES }, (_, i) => { const n = (i + 1) % SIDES; return [[0, 1 + n, 1 + i], [1 + i, 1 + n, 7 + n, 7 + i], [7 + i, 7 + n, 13]]; }).flat();
  // each one draws in a space 24 pixels by 6, or 48 dots by 12, from line oy down. u is seconds since it finished, or -1
  // once they land they play for a moment, and everything is still 1.5 seconds later
  const calm = u => clamp((u - 1.1) / .4), flow = u => Math.min(u, 1.1) + (v => (v - v * v / 2) * .4)(calm(u));
  const DRAW = {
    photo(s, oy, t, p, u, pic = PHOTO) {
      // four passes, each one sharper than the last
      const sizes = [6, 3, 2, 1], q = clamp(p) * 3.6, step = Math.min(3, Math.floor(q)), far = p >= 1 ? 1 : step === 3 ? (q - 3) / .6 : q - step, shine = u >= 0 ? u / 1.1 * 36 - 5 : -99;
      const avg = (x, y, n) => { const x0 = Math.floor(x / n) * n, y0 = Math.floor(y / n) * n, c = [0, 0, 0]; let k = 0; for (let j = y0; j < Math.min(6, y0 + n); j++) for (let i = x0; i < Math.min(24, x0 + n); i++) { const v = pic[j * 24 + i]; c[0] += v[0]; c[1] += v[1]; c[2] += v[2]; k++; } return c.map(v => v / k); };
      s.box(0, oy + 1, 24, 5, (x, y) => { y += 1; const n = sizes[step], here = (Math.floor(x / n) * n) / 24, old = step ? avg(x, y, sizes[step - 1]) : PLATE, c = mix(old, avg(x, y, n), clamp((far * 1.15 - here) / .15)); return mix(c, WHITE, clamp(1 - Math.abs(x + (6 - y) * .6 - shine) / 2.5) * .55); });
    },
    song(s, oy, t, p, u, wave = SONG) {
      const A = [255, 138, 40], B = [255, 62, 98], head = u >= 0 ? u * 40 : -1;
      for (let i = 0; i < 48; i++) { const f = clamp((p * 49.5 - i) / 2.5), beat = u >= 0 ? 1 + .22 * Math.sin(t * 13 + i * .9) * clamp(u * 3) * (1 - calm(u)) : 1, up = f <= 0 ? 0 : f < 1 ? 1.35 * f - .35 * f * f * f : 1, h = Math.max(.5, wave[i] * 4.7 * up * beat), on = f > 0, k = mix(mix(A, B, i / 48), WHITE, u >= 0 ? clamp(1 - Math.abs(i - head) / 2) * .9 : clamp(1 - (p * 49 - i) / 3) * .7);
        for (let j = 0; j < 12; j++) if (Math.abs(j - 5.5) < h + .05) s.dot(i, oy * 2 + j, on ? k : [92, 92, 96], on ? 1 : 0); }
    },
    video(s, oy, t, p, u) {
      // the strip comes off the reel, and the reel gets smaller. Every frame is the sun, a little higher
      const wide = p * 24.4, r = 3 * Math.sqrt(1 - p) + .001, slide = u >= 0 ? Math.floor(flow(u) * 9) : 0, FW = 6, INKY = [22, 22, 26];
      const film = (x, y) => { const X = x + slide, n = Math.floor(X / FW), f = X - n * FW; if (y < 1 || y > 5) return mod(X, 2) < 1 ? [226, 226, 230] : INKY; if (f < 1) return INKY;
        const k = mod(n, 6) / 5, top = 3 - near(k * 2), sky = mix(mix([62, 34, 104], [250, 116, 66], clamp((y - 1) / 3)), mix([64, 152, 250], [170, 216, 255], clamp((y - 1) / 3)), ease(k)), sun = Math.abs(f - 3.5) < 1.1 && y > top && y < top + 2; if (y > 4) return mix(mix([48, 30, 72], [24, 98, 170], k), [255, 220, 130], Math.abs(f - 3.5) < 1.1 ? .5 : 0); return sun ? [255, 232, 120] : sky; };
      s.box(0, oy + 1, 24, 5, (x, y) => { y *= 1.2; const cx = Math.min(wide, 24), d = Math.hypot(x - cx, y - 3); if (p < 1 && d < r + .4) { if (d < .8) return WHITE; const a = Math.atan2(y - 3, x - cx) - p * 16; return Math.sin(a * 3) > .3 && d > 1 && d < r - .5 ? [40, 40, 46] : [172, 176, 188, clamp(r + .6 - d)]; } return x < cx ? film(x, y) : null; });
    },
    model(s, oy, t, p, u) {
      const T = u < 0 ? t : t - u + flow(u), a = T * 1.42, b = Math.sin(T * .8) * .16, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), big = u >= 0 && u < .4 ? 1 + Math.sin(u / .4 * Math.PI) * .06 : 1;
      const P = V.map(([x, y, z]) => { const y1 = y * ca - z * sa, z1 = z * ca + y * sa, X = x * 21.5, Y = y1 * 4.4; return [23.5 + (X * cb - Y * sb) * big, 6 + (Y * cb + X * sb * .45) * big, z1]; }), level = p * 52 - 2, N = V.map(([x, y, z]) => [x, y * ca - z * sa, z * ca + y * sa]);
      for (const f of FACES) { const q = f.map(i => P[i]), m = f.map(i => N[i]).reduce((c, v) => [c[0] + v[0], c[1] + v[1], c[2] + v[2]], [0, 0, 0]), l = Math.hypot(m[0] * 1.1, m[1], m[2]) || 1, n = [m[0] * 1.1 / l, m[1] / l, m[2] / l], edge = (c, d, x, y) => (d[0] - c[0]) * (y - c[1]) - (d[1] - c[1]) * (x - c[0]); let area = 0; q.forEach((c, i) => { const d = q[(i + 1) % q.length]; area += c[0] * d[1] - d[0] * c[1]; }); if (n[2] <= .04 || Math.abs(area) < 1) continue;
        const lit = clamp(n[0] * -.4 + n[1] * -.6 + n[2] * .66), k = mix(mix([8, 70, 92], [44, 214, 196], lit), WHITE, Math.pow(lit, 9) * .8), sign = Math.sign(area), pairs = q.map((c, i) => [c, q[(i + 1) % q.length]]);
        for (let y = 0; y < 12; y++) for (let x = 0; x < 48; x++) if (x < level && pairs.every(([c, d]) => edge(c, d, x, y) * sign >= -.01)) s.dot(x, oy * 2 + y, k, 1);
        for (const [c, d] of pairs) { const L = Math.ceil(Math.hypot(d[0] - c[0], d[1] - c[1])); for (let i = 0; i <= L; i++) { const x = near(c[0] + (d[0] - c[0]) * i / (L || 1)), y = near(c[1] + (d[1] - c[1]) * i / (L || 1)); if (x >= level && y >= 0 && y < 12) s.dot(x, oy * 2 + y, [150, 236, 226], 0); } } }
    },
    font(s, oy, t, p, u) {
      const edge = u >= 0 ? 99 : p * 52 - 2, shine = u >= 0 ? u * 44 - 6 : -99;
      for (let y = 0; y < 12; y++) for (let x = 0; x < 48; x++) if (INK[y * 48 + x] === '1') { const d = edge - x - (y - 6) * .3; s.dot(x, oy * 2 + y, d > 0 ? mix(mix([90, 190, 255], WHITE, clamp(d / 8)), [90, 190, 255], clamp(1 - Math.abs(x + y * .5 - shine) / 5)) : [78, 78, 82], d > 0 ? 1 : 0); }
    },
    vacuum(s, oy, t, p, u) {
      // loose files in a puffy bag. The hose takes the air out until they are one tight brick, and then the bag is sealed
      const K = [[255, 92, 88], [255, 205, 66], [72, 160, 255], [48, 209, 88], [186, 130, 255]], N = K.length, q = ease(clamp(p)), to = (a, b) => a + (b - a) * q, FILM = [206, 226, 242], jolt = u >= 0 && u < .3 ? Math.sin(u / .3 * Math.PI) * .35 : 0;
      const pad = to(1.3, .8), w = to(3, 2.1), gap = to(1, 0), wide = pad * 2 + N * w + (N - 1) * gap - jolt, high = to(2.5, 1.75) + Math.sin(t * 2.6) * .12 * (1 - q), over = (a, b, v) => clamp(Math.min(v + .5, b) - Math.max(v - .5, a));
      const away = u < 0 ? 0 : ease(clamp((u - .3) / .4)) * 16, seal = u < 0 ? 0 : clamp(u / .12) * clamp((.6 - u) / .3), shine = u < 0 ? -99 : (u - .5) / .5 * 22 - 4;
      // the hose, and the air going through it
      for (let x = Math.floor(wide); x < 24; x++) { const X = x - wide - away; if (X < -.7) continue; const lip = X < 1; for (let y = lip ? 2 : 3; y <= (lip ? 4 : 3); y++) s.px(x, oy + y, lip ? [126, 132, 146] : (x + Math.floor(away)) % 2 ? [92, 96, 108] : [112, 116, 130]); if (u < 0 && !lip) s.px(x, oy + 3, [214, 238, 255], clamp(1 - mod(x - t * 16, 6) / 2.2) * .9); }
      s.box(0, oy, 24, 7, (x, y) => { const v = y - 3.5, k = clamp(x / wide), end = Math.min(x, wide - x), h = high * Math.sqrt(clamp((end + .35) / to(2.6, .9))), inside = clamp(h - Math.abs(v) + .5) * over(0, wide, x); if (inside <= 0) return null;
        let c = null, a = 0; for (let n = 0; n < N; n++) { const x0 = pad + n * (w + gap) - jolt * .5, bob = Math.sin(t * 3.1 + n * 1.9) * .95 * (1 - q), m = over(x0, x0 + w, x) * over(-1.5 + bob, 1.5 + bob, v); if (m > a) { a = m; c = v - bob < -.6 ? mix(K[n], WHITE, .32) : v - bob > .6 ? mix(K[n], [0, 0, 0], .16) : K[n]; } }
        const rim = clamp(1.25 - (h - Math.abs(v))) * .5 + (1 - clamp(end / 1.2)) * .3, film = .2 + rim * .75, m = c ? mix(FILM, c, a) : FILM, A = Math.max(film, a) * inside; let out = mix(m, FILM, a * (rim * .22 + .04));
        out = mix(out, WHITE, clamp(1 - Math.abs(x + v * .7 - shine) / 1.8) * .7); if (seal > 0 && wide - x < 1.4) return [...mix(out, [255, 236, 190], seal), Math.max(A, seal * inside)]; return [...out, A]; });
    },
  };
  const FILES = { photo: ['sea.jpg', '4.2 MB'], song: ['demo.mp3', '6.8 MB'], video: ['clip.mp4', '38 MB'], model: ['gem.obj', '2.1 MB'], font: ['serif.ttf', '96 KB'], vacuum: ['site.zip', '12 MB'] }, DOWNLOADS = Object.keys(DRAW), NAMES = { vacuum: 'vacuum seal' };
  function put(s, row, kind, t, p, { name = FILES[kind][0], size = FILES[kind][1], end = null, pic, wave } = {}) {
    const u = end !== null && t >= end ? t - end : -1; p = u >= 0 ? 1 : clamp(p); DRAW[kind](s, row * 2, t, p, u, pic || wave); const right = u >= 0 ? size : `${Math.floor(p * 100)}%`, word = [...name].slice(0, (u >= 0 ? 14 : 16) - right.length).join(''), x = u >= 0 ? 32 : 30;
    if (u >= 0) s.say(30, row + 1, '✔', GREEN); s.say(x, row + 1, word); s.say(x + [...word].length + 1, row + 1, right, DIM);
  }
  function downloadLines(kind, t, p, o = {}) { const s = sheet(47, 3); put(s, 0, kind, t, p, o); return s.lines(o); }
  // all six, one under the other. They fill up together, and land together
  const FULL = 4.2;
  function downloadAll(t, o = {}) { return sheetStack(DOWNLOADS.map(k => NAMES[k] || k), o.tall !== false, (s, row, n, i) => { const k = DOWNLOADS[i], v = clamp(t / FULL); put(s, row, k, t, v + Math.sin(v * TAU * 2) * .035, { end: FULL }); }).lines(o); }
  async function main(args = process.argv.slice(2)) { throw Error('Unavailable in Eve'); }
  module.exports = { DOWNLOADS, downloadLines, downloadAll, main };

})();
