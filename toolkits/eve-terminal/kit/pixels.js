// Copyright (c) 2026 Ben Gordon (Benji, @benjix). MIT license. https://github.com/benjilx/cli-kit
// Small pictures in the terminal. Every character is two pixels, one above the other, and edges blend into the window so motion is smooth.
//   pixels(cols, rows)                                 { w, h, paint(x0, y0, x1, y1, fn) }. fn(x, y) gives [r, g, b, a] for a pixel, or null
//   pixelLines(picture, { color, bg, text, over })     the picture as lines. text is lines of plain text behind it, seen where the picture is empty.
//                                                      over(x, row, cover) can give [character, color code] to use instead. cover is 0 to 2 pixels
(function () {
  'use strict';
  const near = v => Math.floor(v + .5);
  function pixels(cols, rows) {
    const w = cols, h = rows * 2, d = new Array(w * h).fill(null);
    return { w, h, d, paint(x0, y0, x1, y1, fn) {
      for (let y = Math.max(0, Math.floor(y0)); y < Math.min(h, Math.ceil(y1)); y++) for (let x = Math.max(0, Math.floor(x0)); x < Math.min(w, Math.ceil(x1)); x++) {
        const p = fn(x + .5, y + .5); if (!p || p[3] <= 0) continue; const a = Math.min(1, p[3]), q = d[y * w + x];
        if (!q || a >= 1) { d[y * w + x] = [p[0], p[1], p[2], a]; continue; }
        const o = q[3] * (1 - a), s = a + o; d[y * w + x] = [(p[0] * a + q[0] * o) / s, (p[1] * a + q[1] * o) / s, (p[2] * a + q[2] * o) / s, s]; } } };
  }
  // how much of a pixel is inside a rounded box, 0 to 1
  const box = (x, y, cx, cy, hw, hh, r) => { const dx = Math.abs(x - cx) - hw + r, dy = Math.abs(y - cy) - hh + r, ox = Math.max(dx, 0), oy = Math.max(dy, 0); return Math.max(0, Math.min(1, .5 - (Math.sqrt(ox * ox + oy * oy) + Math.min(Math.max(dx, dy), 0) - r))); };
  const mix = (a, b, p) => [a[0] + (b[0] - a[0]) * p, a[1] + (b[1] - a[1]) * p, a[2] + (b[2] - a[2]) * p];
  const code = (c, k, color) => color === 256 ? `${k};5;${16 + 36 * near(c[0] / 51) + 6 * near(c[1] / 51) + near(c[2] / 51)}` : `${k};2;${c[0]};${c[1]};${c[2]}`;
  function pixelLines(g, { color = true, bg = [40, 40, 40], text = [], over = null } = {}) {
    const at = (x, y) => { const p = g.d[y * g.w + x]; return !p || p[3] < .06 ? null : mix(bg, p, p[3]).map(near); }, much = (x, y) => { const p = g.d[y * g.w + x]; return p ? p[3] : 0; }, out = [];
    for (let r = 0; r < g.h / 2; r++) { let s = '', f = ''; const words = text[r] || '';
      for (let x = 0; x < g.w; x++) { const t = words[x] || ' ', o = over && over(x, r, much(x, r * 2) + much(x, r * 2 + 1)); let a = at(x, r * 2), b = at(x, r * 2 + 1), ch, want;
        if (o) [ch, want] = o;
        else if (t !== ' ' && much(x, r * 2) + much(x, r * 2 + 1) < 1) { ch = t; want = ''; }
        else if (!color) { const lit = c => c && c[0] * .3 + c[1] * .59 + c[2] * .11 > 100; a = lit(a); b = lit(b); ch = a ? b ? '█' : '▀' : b ? '▄' : ' '; want = ''; }
        else if (!a && !b) { ch = ' '; want = ''; }
        else if (!b) { ch = '▀'; want = code(a, 38, color); }
        else if (!a) { ch = '▄'; want = code(b, 38, color); }
        else { ch = '▄'; want = code(b, 38, color) + ';' + code(a, 48, color); }
        if (want !== f) { s += (f ? '\x1b[0m' : '') + (want ? `\x1b[${want}m` : ''); f = want; } s += ch; }
      out.push(f ? s + '\x1b[0m' : s.replace(/ +$/, '')); }
    return out;
  }
  module.exports = { pixels, pixelLines, pixelBox: box, pixelMix: mix, pixelCode: code };
})();
