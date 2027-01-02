// Copyright (c) 2026 Ben Gordon (Benji, @benjix). MIT license. https://github.com/benjilx/cli-kit
// Unzip, quite literally: the window is zipped shut, and the files are behind it. Pull the zip down to take them out.
//   cli-kit unzip photos.zip       pull with the mouse, or press space. They go in a new folder named after the zip, so nothing is written over
//   cli-kit unzip                  a sample
//   zipLines(pull, { open, cols, rows, text, bg, color })      the zipper. pull and open are 0 to 1: how far down it is, and how far the sides have fallen away
//   zipList(files, cols, rows)                                 the files behind it, as lines of text
(function () {
  'use strict';
  const { pixels, pixelLines, pixelBox: box, pixelMix: mix } = require('./pixels.js');
  const clamp = v => Math.max(0, Math.min(1, v)), TOP = 3.5, pullY = (pull, rows) => TOP + pull * (rows * 2 - TOP - 2);
  function zipLines(pull, { open = 0, cols = 43, rows = 18, text = [], bg = [40, 40, 40], color = true } = {}) {
    const g = pixels(cols, rows), c = cols / 2, H = rows * 2, Y = pullY(pull, rows) + open * open * 16, slide = open * open * (c + 6);
    // how far each side is from the middle at a height
    const gap = y => { const d = Math.max(0, Y - 1 - y); return d * d / (d + 9) * .8 * Math.min(1.25, 36 / H) + slide; };
    for (let py = 0; py < H; py++) { const w = gap(py + .5);
      g.paint(0, py, cols, py + 1, (x, y) => { const left = x < c, u = Math.abs(x - c) - w, tooth = (py >> 1) % 2 === (left ? 0 : 1), a = clamp(u + .5); let k = null;
        if (u > -2.1 && u < 1.6 && tooth) return [...(left ? [246, 205, 108] : [214, 164, 66]), clamp(u + 2.1) * 1];
        if (a <= 0) return null;
        const n = Math.floor(u), twill = (n + py) % 3 === 0 ? -9 : (n + py) % 3 === 1 ? 4 : 0, far = clamp(u / 20) * 16;
        k = u < 2.6 ? [30, 48, 88] : [62 + twill - far * .5, 98 + twill - far * .7, 162 + twill - far];
        if (((n === 5) || (n === 7)) && py % 4 < 3) k = [236, 150, 62];
        return [...k, a]; }); }
    // the slider and its tab
    const tab = Y + 7.5; g.paint(c - 6, Y - 5, c + 6, Y + 15, (x, y) => { const a = box(x, y, c, tab, 2.6, 5.4, 2), hole = box(x, y, c, tab + 2.6, 1, 1.5, .9); return a <= 0 ? null : [...mix(mix([255, 224, 140], [206, 152, 52], clamp((x - c + 2.6) / 5.2)), [96, 66, 20], hole), a]; });
    g.paint(c - 6, Y - 5, c + 6, Y + 5, (x, y) => { const a = box(x, y, c, Y, 4.4, 3, 1.6); return a <= 0 ? null : [...mix([120, 82, 22], mix([255, 236, 170], [212, 158, 58], clamp((y - Y + 2.4) / 4.8)), box(x, y, c, Y, 3.6, 2.3, 1.1)), a]; });
    return pixelLines(g, { color, bg, text });
  }
  const size = n => n < 1000 ? `${n} B` : n < 1e6 ? `${near1(n / 1e3)} KB` : n < 1e9 ? `${near1(n / 1e6)} MB` : `${near1(n / 1e9)} GB`, near1 = v => v >= 10 ? String(Math.floor(v + .5)) : (Math.floor(v * 10 + .5) / 10).toFixed(1);
  function zipList(files, cols = 43, rows = 18) {
    const room = rows - 4, wide = Math.min(cols - 6, 29), pad = ' '.repeat(Math.floor((cols - wide) / 2)), all = files.length <= room, few = all ? files : files.slice(0, room - 1), cut = (s, n) => s.length > n ? s.slice(0, n - 1) + '…' : s;
    const out = few.map(([name, n]) => { const s = size(n), m = cut(name, wide - s.length - 2); return pad + m + ' '.repeat(wide - m.length - s.length) + s; }); if (!all) out.push(`${pad}and ${files.length - few.length} more`);
    const top = Math.max(1, Math.floor((rows - out.length) / 2)); return [...new Array(top).fill(''), ...out];
  }
  const zipSample = () => [['beach.jpg', 4210000], ['cabin.jpg', 3870000], ['dinner.jpg', 2640000], ['ferry.jpg', 5120000], ['first-snow.mov', 84300000], ['garden.jpg', 3310000], ['harbor.jpg', 4760000], ['market.jpg', 2980000], ['pier.jpg', 3540000], ['porch.jpg', 2210000], ['sunset.jpg', 6030000], ['trip-notes.txt', 1840]];
  const zipNear = (pull, x, y, { cols = 43, rows = 18 } = {}) => Math.abs(x + .5 - cols / 2) <= 5 && y * 2 + 1 >= pullY(pull, rows) - 4 && y * 2 + 1 <= pullY(pull, rows) + 15;

  async function main(args = process.argv.slice(2)) { throw Error('Unavailable in Eve'); }
  module.exports = { zipLines, zipList, zipNear, zipSample, main };

})();
