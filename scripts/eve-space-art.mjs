// A 56 × 16 dot sky fits in 28 × 4 terminal cells. Each braille cell can have
// just one foreground, so brighter details win when two dots share a cell.
export const scenes = {
  moon: 'Moon', eclipse: 'Eclipse', saturn: 'Saturn',
  'black-hole': 'Black hole', comet: 'Comet', landing: 'Landing',
};

const inks = [
  // 256-colour index, ANSI fallback, RGB
  [60, 90, '565975'], [103, 37, '9294b2'], [98, 35, '9a80cd'],
  [68, 34, '568fee'], [117, 96, '86dcff'], [202, 31, 'fb542d'],
  [208, 33, 'ff9046'], [179, 33, 'dfa250'], [223, 93, 'ffce92'],
  [220, 93, 'ffda55'], [254, 97, 'f4f2e6'], [231, 97, 'ffffff'],
];
const masks = [1, 2, 4, 64, 8, 16, 32, 128];
const tau = 2 * Math.PI;
const { sin, cos, sqrt, round, abs, hypot } = Math;
const shades = inks.map(([index, ansi, rgb]) => ({
  1: '\x1b[' + ansi + 'm',
  2: '\x1b[38;5;' + index + 'm',
  3: '\x1b[38;2;' + rgb.match(/../g).map(pair => parseInt(pair, 16)).join(';') + 'm',
}));

export function sky(scene, fraction, time, depth) {
  const bits = new Uint8Array(112);
  const colors = new Uint8Array(112);
  function dot(x, y, ink) {
    x = round(x);
    y = round(y);
    if (x < 0 || y < 0 || x >= 56 || y >= 16) return;
    const index = (y >> 2) * 28 + (x >> 1);
    bits[index] |= masks[(x % 2) * 4 + y % 4];
    colors[index] = Math.max(colors[index], ink);
  }
  function disc(cx, cy, radius, shade) {
    for (let y = -radius; y <= radius; y++) {
      for (let x = -radius; x <= radius; x++) {
        if (hypot(x, y) > radius + 0.15) continue;
        const ink = shade(x, y);
        if (ink !== null) dot(cx + x, cy + y, ink);
      }
    }
  }
  const p = Math.max(0, Math.min(1, fraction));
  const turn = time * tau;
  const done = p === 1;
  const flare = (x, y, n) => {
    for (let a = 0; a < 8; a++) {
      const r = a % 2 ? n * 0.55 : n;
      for (let i = 0; i < r; i++) dot(x + i * cos(a * tau / 8), y + i * sin(a * tau / 8), i < 3 ? 11 : 9);
    }
  };

  // Keep a stable constellation behind each object. Only brightness changes.
  const seed = Object.keys(scenes).indexOf(scene) * 13;
  for (let i = 1; i <= 20; i++) {
    const t = i * 137 + seed;
    dot((t * 17) % 56, (t * t * 7 + i * 5 + seed) % 16, sin(turn * 0.33 + t) > 0.76 ? 1 : 0);
  }

  if (scene === 'moon') {
    const cx = 8 + 39 * p;
    disc(cx, 7, 6, (x, y) => {
      if (x < (1 - 2 * p) * sqrt(36 - y * y)) return 0;
      return hypot(x + 2, y - 2) < 1.8 || hypot(x - 2, y + 3) < 1.3 ? 8 : 10;
    });
    if (done) for (let i = 0; i < 16; i++) dot(cx + 8 * cos(i * tau / 16), 7 + 8 * sin(i * tau / 16), 9);
  } else if (scene === 'eclipse') {
    const offset = 15 * (1 - p);
    for (let i = 0; i < 24; i++) {
      const a = i * tau / 24 + turn / 22;
      const r = 7 + p ** 4 * (9 + 7 * sin(i * 7 + turn * 0.3));
      for (let d = 6; d <= r; d++) {
        if (hypot(d * cos(a) + offset, d * sin(a)) > 6)
          dot(28 + d * cos(a), 7 + d * sin(a), d > 10 ? 6 : 9);
      }
    }
    disc(28, 7, 5, (x, y) => hypot(x + offset, y) < 5.8 ? null : 9);
    for (let i = 0; i < 48; i++) dot(28 - offset + 5.7 * cos(i * tau / 48), 7 + 5.7 * sin(i * tau / 48), p > 0.8 ? 11 : 1);
  } else if (scene === 'saturn') {
    // Draw the far arc behind the planet, then pass the near arc in front.
    const ring = front => {
      for (let i = 0; i <= 200 * p; i++) {
        const a = Math.PI + i * tau / 200;
        if ((sin(a) > 0) !== front) continue;
        for (const r of [16, 17, 20, 21, 22]) {
          const x = r * cos(a);
          dot(28 + x, 7.5 + 0.17 * r * sin(a) - 0.22 * x, sin(a * 3 - turn / 2) > 0.8 ? 10 : 8);
        }
      }
    };
    ring(false);
    disc(28, 7, 6, (x, y) => y + x / 4 > 3 ? 6 : y + x / 4 < -2 ? 8 : 7);
    ring(true);
  } else if (scene === 'black-hole') {
    for (let i = 0; i < 300; i++) {
      const a = tau * i / 300;
      const r = 6 + p * ((i * 11) % 20);
      const x = r * cos(a), y = (1 + r / 13) * sin(a);
      if (abs(x) < 5 && y < 0) continue;
      dot(28 + x, 9 + y - x * 0.065, sin(turn / 2 - a * 4 + r) > 0.5 ? 6 : 5);
    }
    for (let i = 0; i < 64; i++) {
      const a = i * tau / 64;
      dot(28 + 5.7 * cos(a), 8 + 5.7 * sin(a), sin(a) < 0 ? 10 : 6);
    }
  } else if (scene === 'comet') {
    const cx = 6 + p * 42;
    for (let i = 0; i < cx; i++) {
      for (let j = -2; j <= 2; j++) {
        if (sin(i * 1.7 + j * 7 + turn) < i / 40 - 1.05) continue;
        dot(cx - i, 8 + j * (1 + i / 35) + sin(i / 4 + turn / 3), i < 12 ? 4 : 3);
      }
    }
    disc(cx, 8, 3, (x) => x < -1 ? 4 : 11);
    if (done) flare(cx, 8, 8);
  } else if (scene === 'landing') {
    const cx = 6 + 39 * (1 - (1 - p) ** 1.4);
    const cy = 9 - 4 * sin(Math.PI * p);
    const angle = 1.05 * (1 - p ** 1.7);
    const ship = (x, y, ink) => dot(cx + x * cos(angle) - y * sin(angle), cy + x * sin(angle) + y * cos(angle), ink);
    for (let x = 0; x < 56; x++) dot(x, 15, abs(x - 45) < 8 ? 1 : 0);
    for (let y = -5; y <= 3; y++) {
      const width = y === -5 ? 0 : y < -3 ? 1 : 2;
      for (let x = -width; x <= width; x++) ship(x, y, y < -2 ? 5 : y === -1 && abs(x) < 2 ? 3 : 10);
    }
    for (const side of [-1, 1]) for (let y = 2; y <= 5; y++) ship(side * (y - 0.5), y, 5);
    if (done) {
      for (let i = -10; i <= 10; i++) dot(cx + i, 14 - abs(sin(i * 2)) * 1.4, 1);
    } else {
      for (let i = 4; i < 8 + 1.5 * sin(turn * 3); i++) ship(0, i, i < 6 ? 9 : 6);
    }
  }

  return Array.from({length:4}, (_, row) => {
    let line = '', prev = -1;
    for (let i = row * 28; i < (row + 1) * 28; i++) {
      if (!bits[i]) { line += ' '; continue; }
      if (depth && prev !== colors[i]) line += shades[prev = colors[i]][depth];
      line += String.fromCharCode(0x2800 + bits[i]);
    }
    return line + (depth ? '\x1b[0m' : '');
  });
}
