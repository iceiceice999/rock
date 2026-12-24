function source(q, x, y, w, h, ox = 0.5, oy = 0.5) {
  const im = photos[5],
    unit = im.width / 2,
    side = unit - 6,
    sw = side * Math.min(1, w / h),
    sh = side * Math.min(1, h / w);
  c.drawImage(
    im,
    (q % 2) * unit + 3 + (side - sw) * ox,
    Math.floor(q / 2) * unit + 3 + (side - sh) * oy,
    sw,
    sh,
    x,
    y,
    w,
    h,
  );
}
function ellipse(x, y, w, h, color, a = 0) {
  c.beginPath();
  c.ellipse(x, y, w, h, a, 0, 2 * Math.PI);
  c.fillStyle = color;
  c.fill();
}
function polygon(p, color) {
  c.beginPath();
  p.forEach(([x, y]) => c.lineTo(x, y));
  c.closePath();
  c.fillStyle = color;
  c.fill();
}
function path(d, color, w = 0) {
  let p = new Path2D(d);
  if (w) {
    c.lineWidth = w;
    c.strokeStyle = color;
    c.stroke(p);
  } else {
    c.fillStyle = color;
    c.fill(p);
  }
}
function cut(x, y, w, h, r, fn) {
  c.save();
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.clip();
  fn();
  c.restore();
}
function shade(x, y, blur, fn, col = "#13100c59") {
  c.save();
  c.shadowBlur = blur;
  c.shadowOffsetX = x;
  c.shadowOffsetY = y;
  c.shadowColor = col;
  fn();
  c.restore();
}
function fit(t, x, y, max, size, color, font = sans, weight = 600) {
  c.font = weight + " " + size + "px " + font;
  text(t, x, y, Math.min(size, (size * max) / c.measureText(t).width), color, font, weight);
}
function music(t) {
  const [bpm, , tune] = config.music;
  fill(0, 0, 1200, 630, ["#f5b0a0", "#a8c2cd", "#c6b8ee"][tune]);
  shade(9, 10, 18, () => dot(842, 315, 307, "#0a0b0d"));
  const g = c.createConicGradient(0.8, 842, 315);
  [
    "#15161a",
    "#55545a",
    "#19171b",
    "#0c0d0f",
    "#101010",
    "#333438",
    "#131215",
    "#49484c",
    "#101013",
    "#121214",
    "#313236",
    "#101114",
    "#15161a",
  ].forEach((s, i) => g.addColorStop(i / 12, s));
  dot(842, 315, 300, g);
  for (let i = 117; i < 301; i += 3.1) ring(842, 315, i, i % 21 < 4 ? "#0009" : "#ffffff23", 1.25);
  for (let j = 0; j < 3; j++) {
    ring(842, 315, 158 + j * 49, "#0009", 3);
    ring(842, 315, 160 + j * 49, "#fff2", 1);
  }
  transform(842, 315, t, () => {
    dot(0, 0, 116, "#ef572f");
    dot(0, 0, 108, "#ffe3b4");
    ring(0, 0, 102, black, 1);
    text("SIDE A", 0, -65, 18, black, mono, 700, 0, "center");
    text("33 ⅓", 0, 59, 23, black, serif, 700, 0, "center");
    dot(0, 0, 9, "#0f0d0d");
  });
  shade(14, 1, 21, () => fill(0, 0, 634, 630, "#111"));
  img([2, 0, 1][tune], 0, 0, 630, 630, 0.7);
  fill(0, 0, 630, 630, grad(0, 0, 0, 620, "#1a142c24", "#180c0900", "#1006267d"));
  brand(35, 56, true, 0.86);
  text(choice("music", 2), 40, 227, 151, cream, serif, 700, 2);
  text(
    ["Afterglow", "Sea Glass", "Nocturne"][tune],
    52,
    349,
    75,
    cream,
    '"Snell Roundhand",Georgia',
    600,
  );
  text("VOL. 01    /    " + bpm + " BPM", 49, 569, 23, cream, mono, 600, 2);
  line(48, 524, 562, 524, cream, 1);
  fill(618, 0, 12, 630, "#fff3");
  grain(0.08);
}
function movie(t) {
  fill(0, 0, 1200, 630, "#0a0a10");
  source(0, 371, 0, 829, 630, 0.54, 0.28);
  fill(0, 0, 1200, 630, grad(350, 0, 748, 0, "#071011", "#031010a8", "#00121700"));
  const mode = config.movie[1];
  const ink = ["#ff462f", "#ffb567", "#f0dfb3"][mode];
  if (mode > 0) fill(0, 0, 1200, 630, ["", "#ff9e412f", "#29047842"][mode]);
  const rain = rng(35);
  cut(0, 41, 1200, 548, 0, () => {
    for (let i = 0; i < [85, 215, 460][config.movie[0]]; i++) {
      const size = 0.4 + rain() * 1.25;
      const x = rain() * 1350;
      const y = ((rain() * 850 + t * (600 + size * 550)) % 850) - 125;
      line(
        x - y * 0.12,
        y,
        x - (y + size * 30) * 0.12,
        y + size * 30,
        "rgba(203,241,255," + (rain() * 0.26 + 0.05) + ")",
        size,
      );
    }
  });
  brand(53, 106, true, 0.84);
  text("N ° 0 3     —    0 0 : 0 6", 55, 198, 20, ink, mono, 700);
  text(["午前", "夜明け", "帰り"][mode], 43, 303, 114, "#fff8e7", serif, 800, 6);
  text(["二時。", "前。", "道。"][mode], 46, 434, 114, ink, serif, 800, 6);
  text(["2 A.M. IN TOKYO", "BEFORE DAWN", "THE WAY HOME"][mode], 55, 545, 25, cream, mono, 600, 4);
  fill(0, 0, 1200, 42, "#101110");
  fill(0, 588, 1200, 42, "#101110");
  for (let i = 0; i < 24; i++) {
    for (let y of [11, 600]) fill(12 + i * 50, y, 28, 18, "#efe8d9", 4);
  }
  grain(0.06);
}
function floral(t = 0) {
  const [pal, n, seed] = config.art,
    co = colors[pal],
    r = rng(seed * 317 + 1203);
  fill(0, 0, 1200, 630, co[0]);
  for (let i = 0; i < n; i++) {
    let x = 110 + (960 * (i + 0.5)) / n + (r() - 0.5) * 140,
      y = 100 + r() * 325;
    const start = 600 + (r() - 0.5) * 880;
    transform(x, y, 0, () => {
      path("M 0 0 Q " + (start - x + 100) + " 240 " + (start - x) + " 650", co[1], 5);
      ellipse((start - x) * 0.45, 161, 24, 88, co[r() > 0.5 ? 4 : 1], 0.85);
    });
    transform(x, y, r() * 2 + 0.26 * Math.sin(t * 2 + i), () => {
      const len = 48 + r() * 80;
      const count = 5 + Math.floor(r() * 8);
      const ink = co[1 + (i % 3)];
      for (let j = 0; j < count; j++)
        transform(0, 0, (j * 2 * Math.PI) / count, () => {
          ellipse(0, -len * 0.56, (len * 1.43) / count, len * (0.49 + r() * 0.18), ink);
        });
      dot(0, 0, len * 0.24, co[((i + 2) % 3) + 1]);
      for (let k = 0; k < 16; k++)
        dot((r() - 0.5) * 0.33 * len, (r() - 0.5) * 0.33 * len, 2.1, co[0]);
    });
  }
  grain(0.24);
}
function artFrame(t) {
  fill(0, 0, 1200, 630, "#654023");
  for (let y = 0; y < 10; y++) {
    const b = y * 3;
    border(
      b,
      b,
      1200 - 2 * b,
      630 - 2 * b,
      1,
      [
        "#29190b",
        "#c59c56",
        "#e8c37a",
        "#88592d",
        "#53381e",
        "#916332",
        "#ba823a",
        "#996832",
        "#f0c675",
        "#4a2f19",
      ][y],
      3,
    );
  }
  for (let i = 0; i <= 1; i++) line(i * 1200, 0, i * 1140 + 30, 30, "#442814", 1.5);
  fill(30, 30, 1140, 570, "#faf1de");
  cut(64, 65, 1072, 499, 0, () => floral(t));
  fill(91, 92, 236, 80, cream, 1);
  brand(106, 131, false, 0.98);
  text("F L O R A    —    " + num(config.art[2]), 597, 581, 18, black, mono, 600, 2, "center");
}
function dictionary(t) {
  const [n, language] = config.word,
    word = words[n],
    forest = "#173c31",
    ox = "#9d3b27";
  fill(0, 0, 1200, 630, forest, 22);
  for (let j = 0; j < 6; j++) {
    fill(17 + j * 2, 22 - j * 2, 1166 - j * 4, 590 - j, j % 2 ? "#fdf4dd" : "#a99a78", 8);
  }
  fill(25, 20, 1150, 570, "#fcf2d8", 8);
  fill(901, 18, 173, 587, "#f3e7c7");
  fill(31, 35, 1138, 545, "#fff6dd");
  for (let y = 80; y < 550; y += 25) line(645, y, 1123, y, "#c9b99477", 1);
  brand(62, 89, false, 0.85);
  text("国語  /  " + ["EN", "FR", "ES"][language], 533, 89, 21, forest, mono, 600, 1, "right");
  line(64, 142, 541, 142, forest, 2);
  text(word[1], 71, 219, 30, ox, serif, 600, 6);
  fit(word[0], 62, 327, 474, 112, forest, serif, 800);
  line(66, 417, 537, 417, forest, 1);
  text("名詞", 70, 454, 28, ox, serif);
  text("n.  " + num(n + 1), 70, 531, 22, forest, mono);
  fill(1086, 15, 46, 116, ox);
  polygon(
    [
      [1086, 131],
      [1109, 110],
      [1132, 131],
    ],
    cream,
  );
  const tone1 = ["#5e7a37", "#e67834", "#d9697d", "#5b81ae", "#49799a", "#675c9b"][n];
  if (n === 0 || n === 2) {
    dot(875, 249, 126, n ? "#f3b6bb" : "#f1c34a");
    transform(884, 261, -0.57 + 0.13 * Math.sin(t * 2), () => {
      for (let j = 0; j < 3; j++)
        transform(0, 0, (j - 1) * 0.92, () => {
          path("M-16 145 Q0 0 -10 -180", forest, 4);
          for (let k = 0; k < 6; k++) {
            let s = k % 2 ? 1 : -1;
            ellipse(25 * s - 8, 53 - k * 36, 19, 45, k % 3 ? tone1 : forest, s * 0.79);
          }
        });
    });
  } else {
    dot(876, 222, 118, tone1);
    for (let i = 0; i < 8; i++) {
      c.beginPath();
      for (let j = 0; j < 400; j++) c.lineTo(678 + j, 265 + i * 12 + 13 * Math.sin(j / 58 + i / 3));
      c.strokeStyle = i % 2 ? forest : cream;
      c.lineWidth = 8;
      c.stroke();
    }
  }
  const txt = word[language + 2],
    a = txt.split(" ");
  let l = "",
    lines = [];
  for (let w of a) {
    if ((l + " " + w).length > 18 && l) {
      lines.push(l);
      l = w;
    } else l = (l ? l + " " : "") + w;
  }
  lines.push(l);
  lines.forEach((s, i) =>
    fit(s, 657, 472 + (i - (lines.length - 1) * 0.5) * 51, 457, 47, forest, "Georgia", 500),
  );
  fill(
    531,
    14,
    140,
    570,
    grad(531, 0, 672, 0, "#48301900", "#4a39151a", "#40290444", "#54450d16", "#47381700"),
  );
  line(601, 17, 601, 587, "#785d2d59");
  grain(0.15);
}
function terminal(t) {
  const bg = "#081c18",
    aqua = "#6affe1",
    [fn, f, a, n] = config.code;
  fill(0, 0, 1200, 630, bg);
  fill(0, 0, 1200, 95, "#16352e");
  for (let j = 0; j < 3; j++) dot(53 + 40 * j, 46, 11, ["#fc7252", "#f8d25f", "#78e79d"][j]);
  text("~/studio     —     wave.js", 600, 49, 26, "#d2efdc", mono, 500, 1, "center");
  brand(993, 47, true, 0.81);
  for (let x = 0; x < 1200; x += 40) line(x, 96, x, 630, "#4cfac011", 1);
  for (let y = 96; y < 630; y += 40) line(0, y, 1200, y, "#4cfac011", 1);
  text(">_", 54, 188, 60, aqua, mono, 600);
  text("WAVE", 46, 302, 117, "#d7ffdb", mono, 750, -5);
  text("LAB", 46, 420, 117, "#d7ffdb", mono, 750, -5);
  fill(277, 374, 42, 91, aqua);
  text("y = " + formula(), 55, 558, 30, aqua, mono, 500);
  cut(464, 101, 736, 520, 0, () => {
    for (let j = 0; j < n; j++) {
      c.beginPath();
      for (let i = 0; i <= 710; i += 3) {
        const x = i / 710,
          phase = 2 * Math.PI * x,
          depth = j / n,
          ang = f * phase + depth * 4 - t * 2.4;
        const y =
          [Math.sin(ang), Math.cos(ang), Math.sin(ang) * Math.cos(phase + t)][fn] *
          Math.sin(Math.PI * x) *
          a *
          15;
        c.lineTo(483 + i * (0.82 + depth * 0.18), 230 + depth * 260 + y - 30 * Math.sin(x * 3));
      }
      c.strokeStyle = "hsl(" + (155 + (50 * j) / n) + " 94% " + (78 - (32 * j) / n) + "%)";
      c.lineWidth = 3;
      c.stroke();
    }
  });
  for (let j = 1; j < 630; j += 5) line(0, j, 1200, j, "#050f0d3a", 1.5);
}
function recipe(t) {
  const red = "#ad3020",
    cafe = "#fff1cd";
  fill(0, 0, 1200, 630, cafe);
  for (let a = 0; a < 1200; a += 57) {
    fill(a, 0, 27, 630, "#cc2d2448");
    fill(0, a, 1200, 27, "#cc2d2448");
  }
  shade(2, 6, 16, () => fill(42, 38, 643, 557, "#fff5d6", 4));
  brand(81, 97, false, 0.85);
  line(86, 164, 555, 164, red, 2);
  text("Pasta", 70, 270, 141, red, "Georgia", 700, -6);
  text("al pomodoro", 82, 367, 62, red, "Georgia", 500, -2);
  line(86, 431, 554, 431, red, 2);
  text("トマトのパスタ", 83, 484, 49, black, sans, 800, -3);
  text(
    "20 分    /    " + config.food[0] + " 人分    /    " + choice("food", 1),
    86,
    552,
    25,
    red,
    sans,
    700,
  );
  shade(-8, 10, 25, () => dot(897, 310, 301, cafe));
  c.save();
  c.beginPath();
  c.arc(897, 310, 303, 0, Math.PI * 2);
  c.clip();
  source(1, 562, -8, 670, 670);
  c.restore();
  if (t)
    for (let j = 0; j < 3; j++) {
      const s = (t * 0.6 + j / 3) % 1,
        x = 794 + j * 85;
      c.save();
      c.globalAlpha = Math.sin(Math.PI * s) * 0.68;
      path(
        "M" + x + " " + (288 - s * 180) + " q " + 56 * Math.sin(t * 3 + j) + " -45 0 -96",
        "#fffdea",
        7,
      );
      c.restore();
    }
  grain(0.08);
}
function receiptArt(t) {
  const rec = ranked()[0];
  fill(0, 0, 1200, 630, "#fc5f00");
  source(2, 0, -30, 685, 685);
  fill(0, 0, 701, 630, grad(554, 0, 699, 0, "#fc5f0000", "#fd6100"));
  transform(867, 315 + 18 * Math.sin(t * 2), 0.048, () => {
    shade(-10, 12, 16, () => {
      const p = [];
      for (let i = 0; i <= 52; i++) p.push([-260 + i * 10, -286 + 8 * (i % 2)]);
      for (let i = 52; i >= 0; i--) p.push([-260 + i * 10, 286 - 8 * (i % 2)]);
      polygon(p, "#fffef2");
    });
    brand(-210, -215, false, 0.9);
    text("RECEIPT", 205, -212, 22, black, mono, 700, 2, "right");
    line(-212, -162, 212, -162, black, 2, [8, 5]);
    text("ヘッドホン", -212, -95, 68, black, sans, 800, -4);
    text(rec ? rec[0] : "該当なし", -210, -2, 51, black, mono, 700, -2);
    text(
      rec ? rec[2] + " g   /   " + rec[3] + " h" : "予算を変更してください",
      -210,
      65,
      25,
      black,
      mono,
    );
    line(-210, 119, 210, 119, black, 2, [8, 5]);
    text(rec ? yen(rec[1]) : "—", -210, 190, 61, black, mono, 700, -3);
  });
  grain(0.09);
}
function fashion(t) {
  const [p, m] = config.style,
    ink = "#1a262f";
  fill(0, 0, 1200, 630, "#143695");
  for (let i = -700; i < 1200; i += 3) line(i, 630, i + 630, 0, "#fff1", 1);
  source(3, 513, 0, 687, 630, 0.55, 0.1);
  line(502, 0, 502, 630, "#d5d6b2", 2.5, [11, 11]);
  transform(340 + 18 * Math.sin(t * 2), 329, -0.107 - 0.08 * Math.sin(t * 2), () => {
    shade(8, 17, 21, () => {
      polygon(
        [
          [-238, -175],
          [-152, -274],
          [152, -274],
          [238, -175],
          [238, 274],
          [-238, 274],
        ],
        "#f5f0e5",
      );
    });
    dot(0, -218, 24, "#a4976f");
    ring(0, -218, 19, "#e4dcb4", 4);
    dot(0, -218, 14, "#1b2866");
    path("M 0 -213 C -10 -235 52 -319 -26 -425", "#140e0d", 12);
    path("M 1 -212 Q 17 -355 -29 -422", "#b7aba0", 2);
    brand(-186, -131, false, 0.83);
    text("LOOK 0" + (m + 1), 182, -126, 23, ink, mono, 700, 0, "right");
    line(-186, -70, 187, -70, ink, 2);
    text(
      ["CITY", "DAY OFF", "NIGHT"][m],
      -193,
      0,
      m === 1 ? 82 : 108,
      ink,
      "Impact,Arial",
      700,
      -2,
    );
    text(["WALK", "STYLE", "OUT"][m], -193, 103, 106, ink, "Impact,Arial", 700, -2);
    for (let i = 0; i < 3; i++)
      fill(
        -184 + i * 124,
        178,
        122,
        54,
        ["#2049bb", tone[p], ["#2e2e31", "#9bb8d1", "#552135"][m]][i],
      );
  });
  grain(0.11);
}
function lab(t) {
  const bg = "#f1f1dc",
    ink = "#17338e",
    red = "#db4b27";
  fill(0, 0, 1200, 630, bg);
  for (let i = 0; i < 1200; i += 25) {
    line(0, i, 1200, i, "#176bb526", 1);
    line(i, 0, i, 630, "#176bb526", 1);
  }
  for (let j = 0; j < 8; j++) {
    dot(28, 45 + j * 78, 12, "#908e7f");
    dot(28, 48 + j * 78, 11, "#dfddd1");
    fill(
      0,
      40 + j * 78,
      36,
      11,
      grad(0, 40 + j * 78, 0, 51 + j * 78, "#777", "#f1f1f1", "#5e5e5e"),
      6,
    );
  }
  line(82, 0, 82, 630, "#c9353488", 1.8);
  brand(118, 72, false, 0.88);
  text("PHYSICS    01", 1095, 75, 23, ink, mono, 600, 2, "right");
  text("振り子の", 110, 218, 88, ink, sans, 800, -3);
  text("周期", 110, 332, 102, ink, sans, 800, -3);
  text("T = 2π√(L/g)", 118, 451, 50, ink, "Georgia", 500, 2);
  text(
    config.lab[0] + " cm   /   " + choice("lab", 1) + "   /   " + period().toFixed(2) + " s",
    119,
    554,
    30,
    red,
    mono,
    600,
  );
  const L = 198 + config.lab[0] * 0.94;
  const a = t === 0 ? 0.63 : 0.63 * Math.cos((2 * Math.PI * t) / period());
  line(693, 126, 967, 126, ink, 6);
  for (let k = 0; k < 13; k++) line(715 + k * 20, 112, 696 + k * 20, 126, ink, 1.7);
  dot(831, 130, 10, ink);
  line(831, 130, 831, 554, "#273a9e88", 2, [9, 6]);
  c.beginPath();
  c.arc(831, 130, L, 0.78, 2.36);
  c.strokeStyle = ink;
  c.setLineDash([10, 6]);
  c.lineWidth = 2;
  c.stroke();
  c.setLineDash([]);
  for (let a1 of [-0.63, 0]) {
    let x = 831 + Math.sin(a1) * L,
      y = 130 + Math.cos(a1) * L;
    line(831, 130, x, y, "#384d9488", 2, [8, 6]);
    ring(x, y, 39, "#384d94aa", 2);
  }
  let x = 831 + Math.sin(a) * L,
    y = 130 + Math.cos(a) * L;
  line(831, 130, x, y, ink, 4);
  dot(x, y, 41, grad(x - 25, y - 30, x + 18, y + 30, "#ff9771", red, "#a82b18"));
  text("L", 737, 209, 36, ink, serif, 600);
  text("θ", 842, 200, 33, red, serif, 500);
  grain(0.12);
}
const skyColors = [
  ["#43329c", "#fd88ae", "#ffda82"],
  ["#172060", "#3743ab", "#9887fd"],
  ["#0071ae", "#55bfdf", "#fff2a2"],
];
function pixStar(x, y, s, col = "#ffdf3f") {
  transform(x, y, 0, () => {
    for (const [k, w] of [1, 3, 9, 7, 5, 7, 3].entries())
      fill((-w * s) / 2, (k - 3) * s, w * s, s + 1, col);
    fill(-s, -1 * s, 2 * s, s, "#fffbb2");
  });
}
function plane(x, y, size) {
  const sprite = [
    "          bb    ",
    "        brrb    ",
    "bb     brrrb    ",
    "brbbbbbrrrrbbbb ",
    "brwwwwwwwwwwyyyb",
    "brrrrrrrrrrrrbb ",
    " bbbbbbwwwbbb   ",
    "       brb      ",
    "       bb       ",
  ];
  transform(x, y, 0, () => {
    sprite.forEach((row, i) =>
      [...row].forEach((ch, j) => {
        if (ch !== " ")
          fill(
            (j - 8) * size,
            (i - 4) * size,
            size + 0.6,
            size + 0.6,
            { b: "#191843", w: "#fff5df", y: "#ffda32", r: "#fb553c" }[ch],
          );
      }),
    );
  });
}
function sky(t) {
  const col = skyColors[config.game[1]];
  fill(0, 0, 1200, 630, grad(0, 20, 0, 635, ...col));
  const r = rng(923);
  for (let i = 0; i < 100; i++) {
    const x = Math.floor(r() * 150) * 8,
      y = Math.floor(r() * 69) * 8;
    fill(x, y, 5, 5, "#fff8");
  }
  for (let j = 0; j < 12; j++) {
    let x = ((r() * 1590 - ((t * (20 + 6 * j)) % 1590) + 1590) % 1590) - 200,
      y = 346 + Math.floor(r() * 35) * 8;
    for (let k = 0; k < 4; k++)
      fill(x + 13 * k, y - 13 * k, 180 - 34 * k, 15, j < 6 ? "#ffede085" : "#fff5d8");
  }
  for (let j = 0; j < 2; j++)
    for (let x = 0; x < 1200; x += 10) {
      let y =
        610 - 50 * j - 38 * Math.sin(x * 0.017 + j + t * 0.2) - 19 * Math.cos(x * 0.042 + t * 0.1);
      fill(x, Math.round(y / 10) * 10, 10, 200, ["#4f4995", "#352a6b"][j]);
    }
}
function cartridge(t) {
  const g = grad(0, 0, 0, 630, "#c5c3cb", "#b5b2bf", "#b7b5c5", "#807e8b");
  fill(0, 0, 1200, 630, g, 36);
  border(5, 5, 1190, 620, 32, "#737381", 8);
  border(11, 13, 1177, 605, 30, "#e4e4eb", 3);
  for (let y = 0; y < 8; y++) {
    fill(0, 60 + 25 * y, 157, 13, "#83828e", 5);
    fill(1043, 60 + 25 * y, 157, 13, "#83828e", 5);
  }
  fill(140, 20, 920, 92, "#aba9b4", 45);
  border(143, 22, 914, 88, 42, "#92909e", 3);
  brand(202, 66, false, 0.91);
  text("P O C K E T   /   1 1", 990, 66, 22, "#42404e", mono, 700, 1, "right");
  fill(116, 125, 968, 430, "#434058", 15);
  cut(126, 135, 948, 410, 8, () => {
    sky(t);
    text("星あつめ", 188, 320, 119, "#291f60", sans, 950, -5);
    text("星あつめ", 180, 307, 119, "#fff2b1", sans, 950, -5);
    text("S T A R   P I L O T", 194, 421, 28, "#211c5a", mono, 800);
    plane(856 + 25 * Math.sin(t * 2), 351 + 58 * Math.sin(t * 4), 14);
    pixStar(725, 211, 8);
    pixStar(976, 229, 5);
    pixStar(966, 468, 8);
    pixStar(701, 412, 4);
  });
  polygon(
    [
      [550, 574],
      [650, 574],
      [600, 605],
    ],
    "#7b7889",
  );
  grain(0.1);
}
const renderers = {
  trip: ticket,
  profile: portrait,
  agent: tape,
  music,
  movie,
  art: artFrame,
  word: dictionary,
  code: terminal,
  food: recipe,
  shop: receiptArt,
  style: fashion,
  lab,
  game: cartridge,
};
function paint(canvas, kind = canvas.dataset.kind, t = 0) {
  c = canvas.getContext("2d");
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.clearRect(0, 0, 1200, 630);
  c.imageSmoothingQuality = "high";
  c.save();
  renderers[kind](t);
  c.restore();
  if (kind !== "trip" && kind !== "profile") tileCode(kind);
}
