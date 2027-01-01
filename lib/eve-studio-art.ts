export type Setting = 'city' | 'room' | 'sea';

// Night scenes for a four-panel story. All coordinates are relative to this panel.
export function drawStudioArt(c: CanvasRenderingContext2D, width: number, height: number,
  setting: Setting, shot: number, time: number) {
  c.save();
  c.scale(width / 1000, height / 1000);
  const sea = setting === 'sea', room = setting === 'room';
  const ink = '#151226', light = room ? '#ffc582' : sea ? '#83f2ec' : '#ffa0c0';
  const sky = c.createLinearGradient(0, 0, 0, 1000);
  sky.addColorStop(0, room ? '#321528' : '#0f1538');
  sky.addColorStop(.6, room ? '#ca5450' : sea ? '#377ba2' : '#755498');
  sky.addColorStop(1, ink);
  c.fillStyle = sky;
  c.fillRect(0, 0, 1000, 1000);
  function path(d: string, color: string, weight = 0) {
    const p = new Path2D(d);
    if (weight) { c.lineWidth = weight; c.strokeStyle = color; c.stroke(p); }
    else { c.fillStyle = color; c.fill(p); }
  }
  function dot(x: number, y: number, r: number, color: string) {
    c.fillStyle = color;
    c.beginPath();
    c.ellipse(x, y, r * height / width, r, 0, 0, Math.PI * 2);
    c.fill();
  }
  const t = Math.sin(time * Math.PI);
  // Shift the skyline for each cut while the actors stay in the same place.
  const shift = [0, 117, 247, 450][shot % 4];
  const moonX = 752 - shift * .6;
  const glow = c.createRadialGradient(moonX, 210, 25, moonX, 210, 335);
  glow.addColorStop(0, light + 'ab'); glow.addColorStop(1, light + '00');
  c.fillStyle = glow;
  c.fillRect(0, 0, 1000, 1000);
  dot(moonX, 210, 96, '#fff1ce');
  for (let i = 0; i < 65; i++) dot(i * 97 % 1000, i * i * 83 % 520, i % 3 + 1, '#ffffff99');
  if (sea) {
    c.fillStyle = '#143565'; c.fillRect(0, 560, 1000, 500);
    for (let i = 0; i < 90; i++) {
      c.fillStyle = i % 2 ? '#ffffaf' : '#6cbec4';
      c.fillRect(740 + Math.sin(i * 137 + time * 2) * i * 2.6, 560 + i * 5, 48 * Math.sin(i * 71), 2 + i / 32);
    }
  } else {
    for (let i = 0; i < 20; i++) {
      const x = i * 55 - 40, y = 328 + ((i + shot) * 157) % 345;
      c.fillStyle = i % 2 ? '#292146' : '#332953'; c.fillRect(x, y, 76, 820);
      for (let j = 0; j < 14; j++) {
        c.fillStyle = (j + i + shot) % 4 ? '#aca3e444' : (i % 3 ? light : '#ffe1ae');
        c.fillRect(x + (j % 2) * 30 + 9, y + Math.floor(j / 2) * 44 + 14, 16, 20);
      }
    }
  }
  if (room) {
    path('M0 0H148L60 560L120 1000H0Z M1000 0H864L915 620L863 1000H1000Z', '#511f34');
    path('M470 0V1000 M0 363H1000', ink, 20);
  }
  if (setting === 'city') {
    c.strokeStyle = '#bce8ff66'; c.lineWidth = 2; c.beginPath();
    for (let i = 1; i < 155; i++) {
      const x = (i * 131 + time * 95) % 1100, y = (i * i * 63 + time * 750) % 1120 - 120;
      c.moveTo(x,y); c.lineTo(x - 14, y + 58);
    }
    c.stroke();
  }
  path('M0 897 Q580 836 1000 902 V1000H0Z', ink);
  function profile(facing: number, x: number, y: number, scale: number) {
    c.save();
    c.translate(x,y);
    c.scale(facing * scale * height / width,scale);
    const hair = facing < 0;
    if (hair) path('M-143 23Q-220 22 -215 225 Q-221 360 -330 460Q-150 420 -138 351Q-137 390 -160 448L-50 355Z', ink);
    const face = 'M-140 225 Q-207 172 -185 70C-176 -56 -37 -62 -10 38L-7 89L-12 106L9 146Q10 151 -7 154L-8 167L-2 175L-11 183Q-4 190 -10 198Q-10 235 -33 236L-80 224L-76 284Q-22 315 -8 348L80 760H-327L-307 373Q-303 314 -159 284Z';
    path(face, ink); path('M-19 29L-10 48L-7 89L-12 106L9 146Q10 151 -7 154L-8 167L-2 175L-11 183Q-4 190 -10 198Q-10 235 -33 236L-80 224', light, 4);
    path('M-54 93Q-36 108 -18 94Q-31 113 -54 93M-150 267L-72 317L-109 371L-206 294Z', light);
    if (hair) {
      path('M-161 33 Q-12 -80 13 48 L-27 16 Q-88 70 -113 178Z', ink);
      dot(-121, 170, 7, light);
      path('M-125 178L-127 223',light,2);
    } else {
      path('M-195 90L-215 14L-180 20L-175 -16L-122 -11Q-105 -62 53 -26L11 27L-72 44L-130 124Z', ink);
    }
    c.restore();
  }
  if (shot === 2) {
    c.save();
    c.translate(500, 595);
    c.scale(height / width, 1);
    c.translate(-500, -595);
    const hands = 'M-620 810L234 548Q296 514 353 520L486 558L614 529Q707 509 793 574L1640 850V1190L763 704Q637 783 585 730L501 692Q427 731 360 709L287 671L-620 1180Z';
    path(hands, ink); path(hands,light,6);
    path('M364 590Q405 560 481 590L591 624Q640 640 574 658L472 637M622 564Q558 555 541 577M634 648Q691 692 627 707L542 670M331 556L367 690M697 551L661 713',light,7);
    c.restore();
  } else {
    const scale = shot === 3 ? 2.24 : shot === 1 ? 1.03 : .47;
    const offset = shot === 3 ? 38 - t * 15 : shot === 1 ? 104 - t * 14 : 53;
    const y = shot === 3 ? 202 : shot === 1 ? 304 : 525;
    profile(1, 502 - offset, y, scale);
    profile(-1, 502 + offset, y + scale * 38, scale * .98);
  }
  for (let i = 1; i < 22; i++) dot(i * 113 % 1000, (i * i * 61 + time * 45) % 1000, i % 6 + 1, light + '80');
  c.restore();
}
