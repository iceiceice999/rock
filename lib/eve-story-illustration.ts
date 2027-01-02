export type ArtDirection = {
  seed: number;
  place: 'platform' | 'beach' | 'rooftop' | 'cafe' | 'forest' | 'room' | 'city' | 'snow';
  time: 'dawn' | 'day' | 'sunset' | 'night';
  weather: 'clear' | 'rain' | 'snow' | 'stars';
  prop: 'letter' | 'key' | 'flower' | 'camera' | 'ring' | 'book' | 'umbrella' | 'none';
  pose: 'meet' | 'walk' | 'offer' | 'part' | 'embrace' | 'alone';
};

type Brush = CanvasRenderingContext2D;
type Palette = { ink: string; skin: string; skinLight: string; hairA: string; hairB: string; coatA: string; coatB: string; accent: string };
type Point = { x: number; y: number };

const TAU = Math.PI * 2;
const places: ArtDirection['place'][] = ['platform', 'beach', 'rooftop', 'cafe', 'forest', 'room', 'city', 'snow'];

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function random(seed: number) {
  let value = (seed >>> 0) || 0x6d2b79f5;
  return () => {
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function color(hex: string, alpha: number) {
  return `${hex}${Math.round(clamp(alpha, 0, 1) * 255).toString(16).padStart(2, '0')}`;
}

function ellipse(c: Brush, x: number, y: number, rx: number, ry: number, fill: string, stroke?: string, line = 0) {
  c.beginPath();
  c.ellipse(x, y, rx, ry, 0, 0, TAU);
  if (fill) { c.fillStyle = fill; c.fill(); }
  if (stroke && line) { c.strokeStyle = stroke; c.lineWidth = line; c.stroke(); }
}

function circle(c: Brush, x: number, y: number, r: number, fill: string, stroke?: string, line = 0) {
  ellipse(c, x, y, r, r, fill, stroke, line);
}

function eye(c: Brush, x: number, y: number, iris: string, ink: string) {
  ellipse(c, x, y, 12, 10, '#fffaf3', ink, 3);
  circle(c, x, y + 1, 6, iris);
  circle(c, x + 2, y - 2, 2.2, '#ffffff');
}

function polygon(c: Brush, points: Point[], fill: string, stroke?: string, line = 0) {
  c.beginPath();
  points.forEach((point, index) => index ? c.lineTo(point.x, point.y) : c.moveTo(point.x, point.y));
  c.closePath();
  if (fill) { c.fillStyle = fill; c.fill(); }
  if (stroke && line) { c.strokeStyle = stroke; c.lineWidth = line; c.stroke(); }
}

function path(c: Brush, draw: () => void, fill: string, stroke?: string, line = 0) {
  c.beginPath();
  draw();
  c.closePath();
  if (fill) { c.fillStyle = fill; c.fill(); }
  if (stroke && line) { c.strokeStyle = stroke; c.lineWidth = line; c.stroke(); }
}

function line(c: Brush, points: Point[], stroke: string, width = 3) {
  c.beginPath();
  points.forEach((point, index) => index ? c.lineTo(point.x, point.y) : c.moveTo(point.x, point.y));
  c.strokeStyle = stroke;
  c.lineWidth = width;
  c.lineCap = 'round';
  c.stroke();
}

function rounded(c: Brush, x: number, y: number, width: number, height: number, radius: number, fill: string, stroke?: string, lineWidth = 0) {
  c.beginPath();
  c.roundRect(x, y, width, height, radius);
  if (fill) { c.fillStyle = fill; c.fill(); }
  if (stroke && lineWidth) { c.strokeStyle = stroke; c.lineWidth = lineWidth; c.stroke(); }
}

function palette(time: ArtDirection['time'], seed: number): Palette {
  const warm = (seed & 1) === 0;
  if (time === 'dawn') return { ink: '#1d2344', skin: '#f4b89f', skinLight: '#ffd7bd', hairA: warm ? '#33275b' : '#263c66', hairB: '#b85e7f', coatA: '#e56e78', coatB: '#2d6d96', accent: '#ffd17c' };
  if (time === 'day') return { ink: '#182b45', skin: '#d98e76', skinLight: '#ffc7a8', hairA: warm ? '#3a2732' : '#193b52', hairB: '#88556d', coatA: '#e46b54', coatB: '#285a80', accent: '#f6c66e' };
  if (time === 'sunset') return { ink: '#35203d', skin: '#d88670', skinLight: '#ffb88c', hairA: warm ? '#341c2a' : '#2f244e', hairB: '#bd5366', coatA: '#e85c65', coatB: '#334b83', accent: '#ffd277' };
  return { ink: '#11152f', skin: '#d78c78', skinLight: '#ffbea2', hairA: warm ? '#17172e' : '#202b52', hairB: '#7653a7', coatA: '#d45575', coatB: '#345a9c', accent: '#8df0dc' };
}

function sky(c: Brush, time: ArtDirection['time']) {
  const stops = time === 'dawn' ? ['#5f5c99', '#ec9a9b', '#f8d49a'] :
    time === 'day' ? ['#72c4e7', '#bfe8ee', '#f4d99b'] :
      time === 'sunset' ? ['#352258', '#c35576', '#f4a15e'] : ['#0d1538', '#242b62', '#4a397d'];
  const gradient = c.createLinearGradient(0, 0, 0, 1000);
  stops.forEach((stop, index) => gradient.addColorStop(index / (stops.length - 1), stop));
  c.fillStyle = gradient;
  c.fillRect(0, 0, 1000, 1000);
}

function lightSource(c: Brush, time: ArtDirection['time'], rng: () => number) {
  const x = 150 + rng() * 700;
  const y = time === 'night' ? 170 : 200;
  const glow = c.createRadialGradient(x, y, 20, x, y, 260);
  glow.addColorStop(0, time === 'night' ? '#a7f5f0aa' : '#fff4b888');
  glow.addColorStop(1, '#ffffff00');
  c.fillStyle = glow;
  c.fillRect(0, 0, 1000, 760);
  if (time === 'night') circle(c, x, y, 48, '#fff3c6');
  else circle(c, x, y, 62, '#fff0b1');
}

function stars(c: Brush, rng: () => number, amount: number, alpha: number) {
  for (let i = 0; i < amount; i++) {
    const x = rng() * 1000, y = rng() * 470, r = .8 + rng() * 2.4;
    circle(c, x, y, r, color('#ffffff', alpha * (.55 + rng() * .45)));
    if (r > 2) line(c, [{ x: x - 7, y }, { x: x + 7, y }], color('#fff4d4', alpha * .45), 1);
  }
}

function drawPlatform(c: Brush, p: Palette, shot: number, time: number) {
  c.fillStyle = color('#1a2748', .9); c.fillRect(0, 520, 1000, 480);
  polygon(c, [{ x: 0, y: 660 }, { x: 1000, y: 620 }, { x: 1000, y: 1000 }, { x: 0, y: 1000 }], '#192039');
  line(c, [{ x: 0, y: 660 }, { x: 1000, y: 620 }], '#c3d6dc', 5);
  for (let i = 0; i < 12; i++) line(c, [{ x: i * 100 - 30, y: 668 }, { x: i * 100 + 50, y: 1000 }], color('#93afbd', .18), 3);
  rounded(c, 80, 350, 255, 100, 16, color('#17223d', .92), '#a8d9df', 3);
  line(c, [{ x: 105, y: 380 }, { x: 310, y: 380 }], p.accent, 6);
  line(c, [{ x: 115, y: 408 }, { x: 245, y: 408 }], '#e8d7a8', 3);
  c.fillStyle = '#233a54'; c.fillRect(70, 470, 860, 22);
  for (let i = 0; i < 8; i++) circle(c, 95 + i * 114, 480, 5, p.accent);
  c.strokeStyle = color('#d9eff0', .45); c.lineWidth = 4;
  c.beginPath(); c.moveTo(120, 525); c.lineTo(120, 190); c.lineTo(860, 190); c.lineTo(860, 525); c.stroke();
  for (let i = 0; i < 6; i++) line(c, [{ x: 180 + i * 125, y: 190 }, { x: 180 + i * 125, y: 525 }], color('#d9eff0', .2), 2);
  const trainX = ((time * 120 + shot * 170) % 1400) - 380;
  rounded(c, trainX, 535, 330, 92, 22, '#e8edf0', '#304663', 4);
  for (let i = 0; i < 3; i++) rounded(c, trainX + 28 + i * 88, 552, 62, 34, 5, '#71b7c9', '#29445c', 3);
  circle(c, trainX + 62, 630, 13, '#101828'); circle(c, trainX + 260, 630, 13, '#101828');
}

function drawBeach(c: Brush, p: Palette, time: number, rng: () => number) {
  c.fillStyle = '#edc482'; c.fillRect(0, 570, 1000, 430);
  c.fillStyle = color('#89d5dc', .75); c.fillRect(0, 500, 1000, 110);
  line(c, [{ x: 0, y: 565 }, { x: 1000, y: 565 }], '#fff4ce', 8);
  for (let i = 0; i < 12; i++) {
    const y = 625 + i * 27, wave = Math.sin(i * 1.7 + time * 2) * 24;
    line(c, [{ x: 40 + wave, y }, { x: 280 + wave, y: y - 6 }, { x: 520 + wave, y }, { x: 760 + wave, y: y - 6 }, { x: 1010 + wave, y }], color('#fff4d4', .36), 3);
  }
  polygon(c, [{ x: 90, y: 565 }, { x: 165, y: 388 }, { x: 240, y: 565 }], p.coatB, p.ink, 4);
  line(c, [{ x: 165, y: 388 }, { x: 165, y: 740 }], p.ink, 4);
  circle(c, 165, 385, 9, p.accent);
  for (let i = 0; i < 13; i++) circle(c, rng() * 1000, 650 + rng() * 260, 2 + rng() * 5, color('#d18b65', .4));
}

function drawRooftop(c: Brush, p: Palette, time: ArtDirection['time'], rng: () => number) {
  c.fillStyle = '#253052'; c.fillRect(0, 520, 1000, 480);
  for (let i = 0; i < 16; i++) {
    const x = i * 70 - 20, h = 100 + rng() * 250;
    rounded(c, x, 520 - h, 60, h, 5, i % 3 ? '#252846' : '#30345d', '#555b86', 2);
    for (let j = 0; j < 5; j++) circle(c, x + 16 + (j % 2) * 24, 552 - h + Math.floor(j / 2) * 34, 3, color(p.accent, .5));
  }
  polygon(c, [{ x: 0, y: 630 }, { x: 1000, y: 590 }, { x: 1000, y: 1000 }, { x: 0, y: 1000 }], '#182039');
  line(c, [{ x: 0, y: 630 }, { x: 1000, y: 590 }], '#d3e9e5', 5);
  line(c, [{ x: 80, y: 630 }, { x: 80, y: 380 }, { x: 920, y: 350 }, { x: 920, y: 600 }], color('#d3e9e5', .75), 4);
  line(c, [{ x: 80, y: 490 }, { x: 920, y: 465 }], color('#d3e9e5', .42), 3);
  rounded(c, 720, 460, 120, 95, 14, '#394361', '#9db2cb', 3);
  circle(c, 755, 455, 16, '#30364c', '#9db2cb', 3);
  if (time === 'night') stars(c, rng, 30, .8);
}

function drawCafe(c: Brush, p: Palette, time: ArtDirection['time'], rng: () => number) {
  c.fillStyle = '#d97d68'; c.fillRect(0, 0, 1000, 1000);
  rounded(c, 85, 120, 830, 570, 20, '#f6d6a8', '#5a3045', 10);
  c.fillStyle = '#8f5460'; c.fillRect(100, 135, 800, 30);
  for (let i = 0; i < 3; i++) {
    rounded(c, 130 + i * 260, 205, 190, 370, 8, time === 'night' ? '#29365c' : '#8fc6d0', '#60384c', 7);
    line(c, [{ x: 225 + i * 260, y: 205 }, { x: 225 + i * 260, y: 575 }], '#60384c', 6);
  }
  rounded(c, 120, 730, 760, 34, 16, '#693a43', '#f3b87a', 4);
  for (let i = 0; i < 5; i++) {
    const x = 180 + i * 160;
    line(c, [{ x, y: 764 }, { x: x - 14, y: 970 }], '#4b2d3c', 9);
    circle(c, x - 6, 790, 16, i % 2 ? '#f3c275' : '#a8d9d0');
  }
  line(c, [{ x: 65, y: 155 }, { x: 120, y: 235 }], '#4b2d3c', 8);
  circle(c, 55, 140, 28, '#ffe3a4');
  for (let i = 0; i < 9; i++) circle(c, rng() * 1000, 90 + rng() * 140, 3, color('#fff0c4', .55));
  c.fillStyle = p.ink; c.font = 'bold 32px sans-serif'; c.fillText('after rain', 405, 105);
}

function drawForest(c: Brush, p: Palette, time: ArtDirection['time'], rng: () => number) {
  c.fillStyle = '#244d4b'; c.fillRect(0, 0, 1000, 1000);
  for (let i = 0; i < 15; i++) {
    const x = i * 78 - 35, h = 280 + rng() * 260;
    polygon(c, [{ x, y: 700 }, { x: x + 48, y: 340 - h / 4 }, { x: x + 96, y: 700 }], i % 2 ? '#173c43' : '#1a4546');
    polygon(c, [{ x: x + 6, y: 610 }, { x: x + 48, y: 220 - h / 5 }, { x: x + 90, y: 610 }], i % 2 ? '#2b6c58' : '#235f54');
    line(c, [{ x: x + 48, y: 575 }, { x: x + 48, y: 940 }], '#50373e', 20);
  }
  polygon(c, [{ x: 390, y: 1000 }, { x: 460, y: 600 }, { x: 545, y: 600 }, { x: 650, y: 1000 }], '#9c765b');
  line(c, [{ x: 432, y: 1000 }, { x: 487, y: 620 }], '#d3aa75', 10);
  line(c, [{ x: 608, y: 1000 }, { x: 530, y: 620 }], '#d3aa75', 10);
  for (let i = 0; i < 30; i++) circle(c, rng() * 1000, 280 + rng() * 540, 2 + rng() * 4, color('#c5f59b', .5 + rng() * .4));
  if (time === 'night' || time === 'dawn') lightSource(c, time, rng);
  c.fillStyle = color(p.ink, .25); c.fillRect(0, 0, 1000, 1000);
}

function drawRoom(c: Brush, p: Palette, time: ArtDirection['time'], rng: () => number) {
  c.fillStyle = '#e9b185'; c.fillRect(0, 0, 1000, 1000);
  c.fillStyle = '#9b5262'; c.fillRect(0, 0, 1000, 160);
  rounded(c, 110, 125, 410, 420, 12, time === 'night' ? '#29385c' : '#9ed6dc', '#603b4d', 11);
  line(c, [{ x: 315, y: 125 }, { x: 315, y: 545 }], '#603b4d', 8);
  line(c, [{ x: 110, y: 335 }, { x: 520, y: 335 }], '#603b4d', 8);
  rounded(c, 610, 250, 250, 360, 12, '#68404a', '#3b2838', 7);
  for (let i = 0; i < 4; i++) line(c, [{ x: 625, y: 300 + i * 70 }, { x: 840, y: 300 + i * 70 }], '#c18b68', 4);
  for (let i = 0; i < 6; i++) circle(c, 645 + (i % 3) * 72, 280 + Math.floor(i / 3) * 70, 12, i % 2 ? p.accent : '#d98872');
  c.fillStyle = '#7a4853'; c.fillRect(0, 700, 1000, 300);
  rounded(c, 170, 700, 660, 230, 28, '#c9828d', '#673a52', 7);
  circle(c, 810, 180, 42, '#ffd896', '#714255', 5);
  line(c, [{ x: 810, y: 222 }, { x: 810, y: 420 }], '#714255', 5);
  for (let i = 0; i < 12; i++) circle(c, rng() * 1000, rng() * 620, 2, color('#fff0c2', .4));
}

function drawCity(c: Brush, p: Palette, time: ArtDirection['time'], rng: () => number) {
  c.fillStyle = '#242b4c'; c.fillRect(0, 510, 1000, 490);
  for (let i = 0; i < 14; i++) {
    const x = i * 76 - 30, h = 140 + rng() * 290;
    rounded(c, x, 510 - h, 68, h, 4, i % 3 ? '#303257' : '#3b3564', '#55547b', 2);
    for (let j = 0; j < 12; j++) rounded(c, x + 11 + (j % 3) * 18, 530 - h + Math.floor(j / 3) * 35, 8, 12, 2, color(j % 4 ? p.accent : '#ffde9b', .5));
  }
  c.fillStyle = '#1c233c'; c.fillRect(0, 650, 1000, 350);
  line(c, [{ x: 0, y: 720 }, { x: 1000, y: 690 }], '#bdced7', 5);
  for (let i = 0; i < 9; i++) line(c, [{ x: i * 125, y: 735 }, { x: i * 125 + 80, y: 1000 }], color('#a9c1d0', .28), 4);
  line(c, [{ x: 170, y: 670 }, { x: 170, y: 340 }], '#5d6a82', 9);
  circle(c, 170, 325, 34, '#ffe6a5', '#47546f', 5);
  for (let i = 0; i < 20; i++) circle(c, rng() * 1000, 500 + rng() * 250, 2 + rng() * 4, color('#fff0b7', .45));
}

function drawSnow(c: Brush, p: Palette, time: ArtDirection['time'], rng: () => number) {
  c.fillStyle = '#b9d6e5'; c.fillRect(0, 0, 1000, 1000);
  c.fillStyle = '#f4f7f3'; c.fillRect(0, 600, 1000, 400);
  for (let i = 0; i < 7; i++) {
    const x = 55 + i * 150, h = 200 + rng() * 230;
    polygon(c, [{ x, y: 620 }, { x: x + 65, y: 340 - h / 5 }, { x: x + 130, y: 620 }], '#4a7891', '#31566e', 4);
    line(c, [{ x: x + 65, y: 610 }, { x: x + 65, y: 900 }], '#644e55', 14);
  }
  rounded(c, 80, 500, 300, 130, 16, '#e7c2a8', '#536d82', 5);
  rounded(c, 620, 450, 290, 180, 18, '#d8887e', '#536d82', 5);
  for (let i = 0; i < 40; i++) circle(c, rng() * 1000, rng() * 900, 2 + rng() * 4, color('#ffffff', .6 + rng() * .4));
  if (time === 'night') stars(c, rng, 24, .75);
}

function weather(c: Brush, kind: ArtDirection['weather'], time: number, rng: () => number) {
  if (kind === 'rain') {
    c.strokeStyle = color('#bce9ff', .58); c.lineWidth = 3; c.lineCap = 'round';
    for (let i = 0; i < 85; i++) { const x = (rng() * 1200 + time * 180) % 1200 - 100, y = rng() * 720; c.beginPath(); c.moveTo(x, y); c.lineTo(x - 24, y + 70); c.stroke(); }
  } else if (kind === 'snow') {
    for (let i = 0; i < 55; i++) { const x = (rng() * 1100 + Math.sin(time + i) * 25) % 1100 - 50, y = (rng() * 850 + time * 30) % 850; circle(c, x, y, 2 + rng() * 6, color('#ffffff', .75)); }
  } else if (kind === 'stars') stars(c, rng, 70, .86);
}

function drawProp(c: Brush, kind: ArtDirection['prop'], x: number, y: number, scale: number, p: Palette, angle = 0) {
  c.save(); c.translate(x, y); c.rotate(angle); c.scale(scale, scale);
  if (kind === 'letter') {
    rounded(c, -38, -27, 76, 54, 4, '#fff1cf', '#9d5364', 4);
    line(c, [{ x: -37, y: -25 }, { x: 0, y: 4 }, { x: 37, y: -25 }], '#c8757d', 3);
    circle(c, 0, 5, 9, p.accent, '#9d5364', 2);
  } else if (kind === 'key') {
    line(c, [{ x: -5, y: 28 }, { x: 28, y: -5 }], '#f7cd6d', 10); circle(c, -12, 35, 16, '', '#f7cd6d', 7); line(c, [{ x: 23, y: -10 }, { x: 38, y: -25 }], '#f7cd6d', 7);
  } else if (kind === 'flower') {
    line(c, [{ x: 0, y: 35 }, { x: 0, y: -4 }], '#4b9e6e', 5);
    for (let i = 0; i < 6; i++) { const a = i * TAU / 6; ellipse(c, Math.cos(a) * 13, -16 + Math.sin(a) * 13, 10, 17, '#f27b8c'); }
    circle(c, 0, -16, 8, p.accent);
  } else if (kind === 'camera') {
    rounded(c, -39, -24, 78, 53, 8, '#33445f', '#eff1d2', 4); rounded(c, -18, -35, 32, 14, 4, '#33445f', '#eff1d2', 4); circle(c, 0, 2, 19, '#1b2034', '#8de2df', 5); circle(c, 0, 2, 8, '#d6f0e9');
  } else if (kind === 'ring') { circle(c, 0, 0, 20, '', '#f7d276', 9); circle(c, 0, 0, 10, '', '#f7d276', 4); polygon(c, [{ x: -8, y: -17 }, { x: 0, y: -32 }, { x: 8, y: -17 }, { x: 0, y: -7 }], '#fff0a1', '#d89558', 3);
  } else if (kind === 'book') { rounded(c, -40, -28, 80, 56, 4, '#ee8d7e', '#432b4b', 4); line(c, [{ x: 0, y: -26 }, { x: 0, y: 26 }], '#ffe3b4', 3); line(c, [{ x: -28, y: -12 }, { x: -8, y: -15 }], '#ffe3b4', 3); line(c, [{ x: 8, y: -12 }, { x: 28, y: -15 }], '#ffe3b4', 3);
  } else if (kind === 'umbrella') { c.beginPath(); c.arc(0, 5, 48, Math.PI, 0); c.lineTo(0, 8); c.closePath(); c.fillStyle = p.coatA; c.fill(); line(c, [{ x: 0, y: 5 }, { x: 0, y: 54 }, { x: 18, y: 67 }], p.ink, 5); circle(c, 19, 67, 5, '', p.ink, 3); }
  c.restore();
}

function drawCharacter(c: Brush, x: number, floor: number, scale: number, facing: number, female: boolean, p: Palette, pose: ArtDirection['pose'], time: number, motion: number, prop?: ArtDirection['prop'], profile = false) {
  c.save(); c.translate(x, floor); c.scale(facing * scale, scale);
  const sway = Math.sin(time * 2 + motion) * 5;
  const headY = -330;
  const jacket = female ? p.coatA : p.coatB;
  const hair = female ? p.hairB : p.hairA;
  ellipse(c, 0, -225, 70, 105, color('#11152a', .18));
  path(c, () => { c.moveTo(-70, -250); c.quadraticCurveTo(-77, -370, 0, -410); c.quadraticCurveTo(82, -370, 70, -250); c.quadraticCurveTo(55, -194, 0, -184); c.quadraticCurveTo(-55, -194, -70, -250); }, p.skinLight, p.ink, 5);
  path(c, () => { c.moveTo(-78, -276); c.quadraticCurveTo(-103, -382, -4, -430); c.quadraticCurveTo(86, -408, 82, -280); c.lineTo(48, -240); c.quadraticCurveTo(44, -332, -10, -350); c.quadraticCurveTo(-45, -320, -56, -240); c.closePath(); }, hair, p.ink, 7);
  if (female) path(c, () => { c.moveTo(-62, -342); c.quadraticCurveTo(-132, -270, -100, -150); c.quadraticCurveTo(-68, -210, -42, -270); c.closePath(); }, hair);
  else { line(c, [{ x: -45, y: -380 }, { x: 8, y: -423 }, { x: 66, y: -374 }], p.accent, 7); }
  if (profile) {
    eye(c, 19, headY, female ? '#4c8fa8' : '#8064bd', p.ink);
    line(c, [{ x: 9, y: -350 }, { x: 31, y: -354 }], p.ink, 4);
    line(c, [{ x: 58, y: -335 }, { x: 76, y: -324 }, { x: 57, y: -315 }], p.ink, 3);
    line(c, [{ x: 55, y: -295 }, { x: 70, y: -294 }], '#a84d62', 4);
  } else {
    eye(c, -27, headY, female ? '#4c8fa8' : '#8064bd', p.ink); eye(c, 29, headY, female ? '#4c8fa8' : '#8064bd', p.ink);
    line(c, [{ x: -41, y: -350 }, { x: -20, y: -354 }], p.ink, 4); line(c, [{ x: 20, y: -354 }, { x: 41, y: -350 }], p.ink, 4);
    line(c, [{ x: 0, y: -316 }, { x: 8, y: -301 }, { x: 0, y: -298 }], color('#8f5360', .8), 3);
    line(c, [{ x: -10, y: -225 }, { x: 12, y: -225 }], '#a84d62', 4);
  }
  rounded(c, -26, -216, 52, 70, 16, p.skinLight, p.ink, 4);
  path(c, () => { c.moveTo(-94, -178); c.quadraticCurveTo(-132, -108, -118, 48); c.lineTo(118, 48); c.quadraticCurveTo(132, -108, 94, -178); c.quadraticCurveTo(0, -226, -94, -178); }, jacket, p.ink, 7);
  path(c, () => { c.moveTo(-43, -194); c.lineTo(0, -125); c.lineTo(43, -194); c.lineTo(22, 10); c.lineTo(-22, 10); c.closePath(); }, female ? '#fff2dd' : '#e6d8f3', p.ink, 4);
  line(c, [{ x: -25, y: -145 }, { x: 0, y: -105 }, { x: 25, y: -145 }], p.accent, 5);
  const walk = pose === 'walk' ? Math.sin(time * 4 + motion) * 32 : 0;
  line(c, [{ x: -42, y: 38 }, { x: -52 + walk, y: 190 }, { x: -64 + walk, y: 325 }], p.ink, 24);
  line(c, [{ x: 42, y: 38 }, { x: 55 - walk, y: 190 }, { x: 72 - walk, y: 325 }], p.ink, 24);
  line(c, [{ x: -74 + walk, y: 325 }, { x: -20 + walk, y: 325 }], '#241c35', 14); line(c, [{ x: 48 - walk, y: 325 }, { x: 100 - walk, y: 325 }], '#241c35', 14);
  let left = { x: -108, y: -90 }, right = { x: 108, y: -90 };
  if (pose === 'walk') { left = { x: -140, y: -78 + sway }; right = { x: 120, y: -170 - sway }; }
  if (pose === 'offer') { left = { x: -140, y: -88 }; right = { x: 115, y: -160 }; }
  if (pose === 'part') { left = { x: -145, y: -150 }; right = { x: 130, y: -70 }; }
  if (pose === 'embrace') { left = { x: -110, y: -120 }; right = { x: 120, y: -135 }; }
  line(c, [{ x: -76, y: -150 }, left], jacket, 25); line(c, [{ x: 76, y: -150 }, right], jacket, 25);
  ellipse(c, left.x, left.y, 17, 19, p.skinLight, p.ink, 4); ellipse(c, right.x, right.y, 17, 19, p.skinLight, p.ink, 4);
  if (prop && prop !== 'none' && pose === 'offer') drawProp(c, prop, 125, -80, .72, p, -.08);
  c.restore();
}

function drawHandDetail(c: Brush, art: ArtDirection, p: Palette) {
  if (art.prop === 'none') return;
  const y = 760;
  line(c, [{ x: 275, y: y + 44 }, { x: 430, y: y - 8 }], p.coatA, 28);
  ellipse(c, 442, y - 8, 18, 20, p.skinLight, p.ink, 4);
  line(c, [{ x: 725, y: y + 44 }, { x: 570, y: y - 8 }], p.coatB, 28);
  ellipse(c, 558, y - 8, 18, 20, p.skinLight, p.ink, 4);
  drawProp(c, art.prop, 500, y, 1.0, p, -.04);
}

/** Draw one original, non-explicit illustrated frame from a stable story direction. */
export function illustrate(c: CanvasRenderingContext2D, width: number, height: number, art: ArtDirection, shot: number, time: number): void {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) throw Error('描画サイズが正しくありません。');
  if (!places.includes(art.place)) throw Error('背景の指定が正しくありません。');
  const p = palette(art.time, art.seed);
  const rng = random((art.seed ^ Math.imul((shot | 0) + 1, 0x9e3779b9)) >>> 0);
  const tick = Number.isFinite(time) ? time : 0;
  const frame = Math.max(0, shot | 0);
  c.save();
  c.scale(width / 1000, height / 1000);
  c.clearRect(0, 0, 1000, 1000);
  sky(c, art.time);
  if (art.time === 'night' || art.time === 'dawn') lightSource(c, art.time, rng);
  if (art.time === 'night') stars(c, rng, 34, .7);
  if (art.place === 'platform') drawPlatform(c, p, frame, tick);
  else if (art.place === 'beach') drawBeach(c, p, tick, rng);
  else if (art.place === 'rooftop') drawRooftop(c, p, art.time, rng);
  else if (art.place === 'cafe') drawCafe(c, p, art.time, rng);
  else if (art.place === 'forest') drawForest(c, p, art.time, rng);
  else if (art.place === 'room') drawRoom(c, p, art.time, rng);
  else if (art.place === 'snow') drawSnow(c, p, art.time, rng);
  else drawCity(c, p, art.time, rng);
  const establishing = frame === 0, handShot = frame === 2, profileShot = frame === 3;
  const spread = establishing ? (art.pose === 'part' ? 320 : 250) : profileShot ? (art.pose === 'part' ? 220 : 175) : art.pose === 'part' ? 260 : art.pose === 'alone' ? 170 : art.pose === 'embrace' ? 82 : 150;
  const drift = art.pose === 'walk' ? Math.sin(tick * 2) * 30 : 0;
  const leftX = 500 - spread + drift, rightX = 500 + spread + drift;
  const floor = establishing ? 980 : handShot ? 965 : profileShot ? 1000 : 940;
  const characterScale = establishing ? .58 : handShot ? 1.08 : profileShot ? 1.12 : .8;
  const profile = profileShot;
  c.save();
  if (art.pose === 'alone') {
    drawCharacter(c, 475, floor, characterScale, 1, true, p, art.pose, tick, 1, art.prop, profile);
    c.globalAlpha = .64;
    drawCharacter(c, 650, floor - 80, .56, -1, false, p, 'part', tick, 2, undefined, profile);
    c.globalAlpha = 1;
  } else {
    drawCharacter(c, leftX, floor, characterScale, 1, true, p, art.pose, tick, 1, art.pose === 'offer' ? art.prop : undefined, profile);
    drawCharacter(c, rightX, floor + (art.pose === 'walk' ? 8 : 0), characterScale, -1, false, p, art.pose, tick, 2, undefined, profile);
    if (art.pose === 'embrace') {
      line(c, [{ x: leftX + 75, y: floor - 130 }, { x: rightX - 70, y: floor - 132 }], p.coatA, 24);
      line(c, [{ x: rightX - 75, y: floor - 110 }, { x: leftX + 65, y: floor - 115 }], p.coatB, 24);
    }
  }
  c.restore();
  if (frame === 2) drawHandDetail(c, art, p);
  weather(c, art.weather, tick, rng);
  if (art.weather === 'rain') {
    c.fillStyle = color('#172651', .12);
    c.fillRect(0, 0, 1000, 1000);
  }
  if (art.weather === 'snow') {
    c.fillStyle = color('#d9f2ff', .1);
    c.fillRect(0, 0, 1000, 1000);
  }
  const vignette = c.createRadialGradient(500, 470, 300, 500, 500, 730);
  vignette.addColorStop(0, '#ffffff00'); vignette.addColorStop(1, color(p.ink, .36));
  c.fillStyle = vignette; c.fillRect(0, 0, 1000, 1000);
  c.restore();
}
