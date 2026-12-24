const sans = '"Helvetica Neue",Arial,"Hiragino Sans","Yu Gothic",sans-serif',
  mono = '"SF Mono",Menlo,monospace',
  serif = '"Hiragino Mincho ProN","Yu Mincho",serif';
const black = "#121b1b",
  cream = "#fff9ea",
  lime = "#dcff42",
  blue = "#1a3dd4";
let c;
function fill(x, y, w, h, color, r = 0) {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.fillStyle = color;
  c.fill();
}
function border(x, y, w, h, r, col, sz = 1) {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.strokeStyle = col;
  c.lineWidth = sz;
  c.stroke();
}
function line(x, y, X, Y, col, w = 2, d = []) {
  c.beginPath();
  c.moveTo(x, y);
  c.lineTo(X, Y);
  c.strokeStyle = col;
  c.setLineDash(d);
  c.lineWidth = w;
  c.stroke();
  c.setLineDash([]);
}
function text(t, x, y, size, color, font = sans, weight = 600, spacing = 0, align = "left") {
  c.font = weight + " " + size + "px " + font;
  c.textAlign = align;
  c.fillStyle = color;
  c.textBaseline = "middle";
  c.letterSpacing = spacing + "px";
  c.fillText(t, x, y);
  c.letterSpacing = "0px";
}
function dot(x, y, r, col) {
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fillStyle = col;
  c.fill();
}
function ring(x, y, r, col, w = 2) {
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.strokeStyle = col;
  c.lineWidth = w;
  c.stroke();
}
function grad(x, y, X, Y, ...colors) {
  const g = c.createLinearGradient(x, y, X, Y);
  colors.forEach((k, i) => g.addColorStop(i / (colors.length - 1), k));
  return g;
}
function img(i, x, y, w, h, ox = 0.5, oy = 0.5) {
  const im = photos[i],
    scale = Math.max(w / im.width, h / im.height),
    sw = w / scale,
    sh = h / scale;
  c.drawImage(im, (im.width - sw) * ox, (im.height - sh) * oy, sw, sh, x, y, w, h);
}
function transform(x, y, angle, fn) {
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  fn();
  c.restore();
}
function brand(x, y, invert = false, s = 1) {
  c.save();
  c.translate(x, y);
  c.scale(s, s);
  if (invert) dot(32, 0, 32, cream);
  c.drawImage(photos[4], -3, -35, 70, 70);
  text("Nöah", 74, 2, 45, invert ? "white" : black, sans, 750, -2);
  c.restore();
}
function rng(seed) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}
function grain(level) {
  c.save();
  let r = rng(2701);
  c.globalAlpha = level;
  for (let i = 0; i < 17700; i++) {
    let x = r() * 1200,
      y = r() * 630;
    c.fillStyle = i % 2 ? "#44310a" : "#fff";
    c.fillRect(x, y, 1.6, 1.4);
  }
  c.restore();
}
function stamp(x, y, angle = 0) {
  const ink = "#d94121";
  transform(x, y, angle, () => {
    c.globalAlpha = 0.96;
    ring(0, 0, 93, ink, 5);
    ring(0, 0, 84, ink, 2);
    text("湘 南", 0, -43, 30, ink, serif, 800, 2, "center");
    text("SHONAN", 0, 54, 17, ink, mono, 700, 2, "center");
    c.beginPath();
    c.arc(0, 2, 19, Math.PI, Math.PI * 2);
    c.fillStyle = ink;
    c.fill();
    for (let i = 0; i < 3; i++) {
      c.beginPath();
      for (let j = -68; j <= 68; j++) {
        let Y = 10 + i * 10 + 3 * Math.sin(j * 0.15);
        c.lineTo(j, Y);
      }
      c.strokeStyle = ink;
      c.lineWidth = 3;
      c.stroke();
    }
    for (const [a, b] of [
      [39, -19],
      [-52, -7],
    ]) {
      c.beginPath();
      c.moveTo(a - 11, b - 5);
      c.quadraticCurveTo(a, b - 6, a + 2, b + 1);
      c.quadraticCurveTo(a + 5, b - 8, a + 16, b - 9);
      c.lineWidth = 3;
      c.stroke();
    }
    const r = rng(224);
    for (let i = 0; i < 680; i++) {
      const a = r() * 6.28,
        d = Math.sqrt(r()) * 95;
      fill(Math.cos(a) * d, Math.sin(a) * d, r() * 2.6 + 1, 2, "#fff8e670");
    }
  });
}
function ticket(time = 0) {
  const end = finish(),
    accent = "#183630";
  fill(0, 0, 1200, 630, cream);
  img(state.photo, 0, 0, 1200, 449, 0.56, state.photo === 1 ? 0.42 : 0.54);
  fill(0, 0, 1200, 449, grad(0, 0, 830, 310, "#00172582", "#0815263b", "#07192900"));
  brand(49, 57, true, 0.92);
  line(245, 39, 245, 75, "#ffffff99", 1.5);
  text("旅のしおり", 267, 59, 24, "#fff", sans, 600, 2);
  c.save();
  c.shadowBlur = 12;
  c.shadowColor = "#09193433";
  c.shadowOffsetY = 2;
  text("海まで、", 56, 197, 100, "white", serif, 700, 3);
  text("あと一駅。", 56, 314, 100, "white", serif, 700, 3);
  c.restore();
  text("S H O N A N     /     O N E   D A Y", 62, 405, 18, "#fff", mono, 600, 0);
  const stops = state.route.map((i) => points[i]);
  line(20, 451, 1180, 451, "#bbad95", 2, [10, 8]);
  text(clockStr(state.start) + "  集合", 54, 497, 25, accent, mono, 600, 0.6);
  text(stops[0].short, 51, 565, 53, accent, sans, 800, -2);
  text(clockStr(end) + "  解散", 420, 497, 25, accent, mono, 600, 0.6);
  text(stops.at(-1).short, 415, 565, 53, accent, sans, 800, -2);
  line(258, 550, 378, 550, accent, 3.2);
  line(354, 535, 378, 550, accent, 3);
  line(354, 565, 378, 550, accent, 3);
  for (let i = 0; i < state.route.length - 2; i++) dot(280 + i * 25, 550, 6, accent);
  if (time) {
    const tr = Math.min(1, time / 2.5);
    const x = 263 + tr * 103;
    fill(x - 17, 516, 34, 23, accent, 5);
    fill(x - 12, 520, 9, 9, cream, 1);
    fill(x + 2, 520, 9, 9, cream, 1);
    dot(x - 8, 540, 4, accent);
    dot(x + 8, 540, 4, accent);
  }
  stamp(799, 510, -0.24);
  line(942, 459, 942, 630, "#9c988d", 2, [6, 8]);
  strip()
    .split("")
    .forEach((bit, i) => {
      if (bit === "1") fill(968 + 4 * i, 492, 4, 68, accent);
    });
  text("NO. " + ticketNum(), 1070, 585, 17, accent, mono, 600, 1, "center");
  grain(0.08);
  c.save();
  c.globalCompositeOperation = "destination-out";
  for (const x of [0, 1200]) dot(x, 451, 21, "#000");
  c.restore();
}
function portrait() {
  fill(0, 0, 1200, 630, "#f4f0df");
  for (let x = 0; x < 1200; x += 32) line(x, 0, x, 630, "#4d694617", 1);
  for (let y = 0; y < 630; y += 32) line(0, y, 1200, y, "#4d694617", 1);
  c.save();
  c.beginPath();
  c.moveTo(1200, 0);
  c.lineTo(1200, 630);
  let r = rng(42);
  for (let y = 631; y >= -4; y -= 3)
    c.lineTo(660 - y * 0.13 + (r() - 0.5) * 12 + Math.sin(y * 0.05) * 6, y);
  c.closePath();
  c.clip();
  img(3, 555, 0, 645, 630, 0.48, 0.39);
  c.restore();
  brand(46, 64, false, 1.04);
  text("PHOTOGRAPHER", 52, 160, 24, blue, mono, 700, 3.6);
  text("青山 みどり", 44, 247, 94, black, sans, 850, -4);
  text("@midori", 52, 338, 44, black, sans, 600, -1);
  transform(300, 329, -0.12, () => {
    text("Midori", 0, 0, 82, blue, '"Snell Roundhand","Brush Script MT",cursive', 700);
    c.beginPath();
    c.moveTo(-17, 45);
    c.quadraticCurveTo(80, 24, 235, 33);
    c.strokeStyle = blue;
    c.lineWidth = 4;
    c.stroke();
  });
  transform(-28, 447, -0.088, () => {
    c.shadowColor = "#34261866";
    c.shadowBlur = 16;
    c.shadowOffsetY = 8;
    fill(0, 0, 800, 240, "#141412");
    c.shadowColor = "transparent";
    for (let i = 0; i < 25; i++) {
      for (let y of [8, 216]) fill(10 + i * 32, y, 16, 14, "#fbf7e6", 2);
    }
    [0, 1, 2].forEach((i) => {
      img(i, 22 + 259 * i, 33, 245, 167, i === 2 ? 0.67 : 0.78);
      text("0" + (i + 1) + "   /   35MM", 65 + 259 * i, 207, 11, "#ff973d", mono, 500, 2);
    });
  });
  grain(0.09);
}
function wheel(x, y, t) {
  dot(x, y, 99, "#141619");
  ring(x, y, 95, "#787776", 2);
  dot(x, y, 82, "#262728");
  for (let j = 0; j < 4; j++) ring(x, y, 79 - j * 4, "#121212", 1.4);
  dot(x, y, 61, "#0a0b0c");
  dot(x, y, 55, grad(x - 30, y - 50, x + 45, y + 60, "#adacab", "#ecece6", "#948e85", "#e9e9d9"));
  dot(x, y, 36, "#111315");
  transform(x, y, t, () => {
    for (let i = 0; i < 6; i++)
      transform(0, 0, (i * Math.PI) / 3, () => {
        fill(-6, -38, 12, 15, "#deddd4", 2);
        dot(0, -46, 3, "#555");
      });
  });
}
function tape(t = 0) {
  const base = grad(0, 0, 0, 630, "#434643", "#1b1d1d", "#1b1c1c", "#333430");
  fill(0, 0, 1200, 630, base, 34);
  border(5, 5, 1190, 620, 32, "#080908", 8);
  border(13, 14, 1174, 602, 28, "#797977", 2);
  for (let j = 0; j < 15; j++) line(21, 74 + j * 30, 1179, 74 + j * 30, "#10101080", 2);
  fill(51, 40, 1098, 475, "#090a0a", 24);
  fill(56, 46, 1088, 461, lime, 21);
  fill(56, 239, 1088, 219, "#131416");
  fill(56, 449, 1088, 12, lime);
  for (let i = 0; i < 5; i++) fill(56, 228 + i * 12, 1088, 2 + i * 1.4, "#111");
  brand(84, 94, false, 0.84);
  text("VOICE MEMO     /     TO DO", 1100, 95, 22, "#171910", mono, 700, 2, "right");
  line(93, 129, 1106, 129, "#20211a", 2);
  text("議事録アシスタント", 87, 192, 81, "#111411", sans, 900, -4);
  fill(1012, 150, 90, 70, "#151713", 8);
  text(config.agent[0] ? "B" : "A", 1057, 189, 59, lime, sans, 800, 0, "center");
  fill(245, 262, 710, 183, "#343435", 90);
  fill(251, 267, 698, 173, "#080808", 90);
  wheel(350, 352, t);
  wheel(849, 352, t);
  fill(465, 301, 270, 100, "#272c28", 7);
  border(465, 301, 270, 100, 7, "#4d5249", 2);
  const rr = rng(59);
  for (let j = 0; j < 44; j++) {
    let h = (0.15 + rr() * 0.85) * Math.abs(Math.sin(j / 5 + t * 2)) * 66 + 5;
    fill(480 + 5.5 * j, 350 - h / 2, 3.6, h, lime, 1.7);
  }
  text("REC", 145, 360, 29, "#e4e3dc", mono, 600);
  dot(115, 357, 12, "#ff562a");
  text("60", 1046, 354, 66, "#deddd3", sans, 800, -3, "center");
  text("会話を、次の行動に。", 603, 481, 29, black, sans, 800, 4, "center");
  c.beginPath();
  c.moveTo(215, 630);
  c.lineTo(265, 533);
  c.lineTo(935, 533);
  c.lineTo(985, 630);
  c.fillStyle = "#292a2a";
  c.fill();
  c.lineWidth = 4;
  c.strokeStyle = "#131414";
  c.stroke();
  for (let i = 0; i < 16; i++) line(300, 544 + i * 5, 900, 544 + i * 5, "#404142", 2);
  for (let x of [329, 445, 755, 871]) {
    dot(x, 581, 27, "#565753");
    dot(x, 581, 23, "#101213");
    dot(x, 582, 15, "#252626");
  }
  for (let [x, y] of [
    [37, 37],
    [1163, 37],
    [37, 593],
    [1163, 593],
    [600, 564],
  ]) {
    dot(x, y, 17, "#0d0d0c");
    dot(x, y, 12, grad(x - 8, y - 8, x + 8, y + 8, "#969792", "#deded7", "#666"));
    transform(x, y, x * 0.195, () => {
      line(-8, 0, 8, 0, "#202120", 4);
      line(0, -8, 0, 8, "#202120", 4);
    });
  }
  grain(0.09);
}
