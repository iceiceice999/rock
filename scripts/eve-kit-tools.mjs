import kit from '../toolkits/eve-terminal/kit/index.js';

// These cards are deliberately demonstrations. They only consume the kit's
// frame renderers and fixed, synthetic input; none of them discovers files,
// runs a command, talks to a network, or calls a CLI `main`/`run` entrypoint.

const WEATHER_KINDS = ['clear', 'cloudy', 'fog', 'drizzle', 'rain', 'snow', 'storm'];
const CHART_KINDS = ['line', 'columns', 'candles', 'heat', 'bars', 'ring'];
const XMAS_NAMES = Array.isArray(kit.XMAS) && kit.XMAS.length
  ? kit.XMAS
  : ['tree', 'cane', 'globe', 'deer', 'wreath', 'snowman', 'stocking', 'flake', 'cookie', 'chimney', 'gift', 'fire'];
const CAT_POSES = Array.isArray(kit.POSES) && kit.POSES.length
  ? kit.POSES
  : ['sit', 'touch', 'more', 'sleep', 'meow'];

const DEMO_ROWS = [
  { name: 'cache', bytes: 184e6 },
  { name: 'build', bytes: 96e6 },
  { name: 'artifacts', bytes: 54e6 },
  { name: 'logs', bytes: 18e6 },
  { name: 'and 3 more', bytes: 9e6 },
];
const DEMO_BUBBLES = [
  { name: 'cache', bytes: 184e6 },
  { name: 'build', bytes: 96e6 },
  { name: 'models', bytes: 72e6 },
  { name: 'logs', bytes: 31e6 },
  { name: 'tmp', bytes: 13e6 },
];
const DEMO_TRAIL = [
  { t: 1704096720, dir: '/demo', cmd: 'eve status' },
  { t: 1704096750, dir: '/demo', cmd: 'eve inspect' },
  { t: 1704097200, dir: '/demo/terminal', cmd: 'npm test' },
  { t: 1704097260, dir: '/demo/terminal', cmd: 'git diff' },
  { t: 1704100800, dir: '/demo/space', cmd: 'eve preview' },
  { t: 1704100860, dir: '/demo/space', cmd: 'eve check' },
];
const DEMO_COMMITS = [
  ['a1b2c3d', 'draw the terminal shell'],
  ['b2c3d4e', 'add offline preview cards'],
  ['c3d4e5f', 'make progress safe to stop'],
  ['d4e5f6a', 'polish the Eve prompt'],
];

const finite = (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback;
const clamp = (value, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, finite(value, lo)));
const timeOf = value => Math.max(0, finite(value));

// Clip only visible characters while preserving the kit's ANSI color resets.
// The kit mostly emits CSI color sequences, so this stays small and avoids a
// dependency on terminal-width packages in the Eve CLI.
const ESC = String.fromCharCode(27);
const CSI = /^\[[0-?]*[ -/]*[@-~]/;
function clipLine(value, width) {
  const text = String(value ?? ''), limit = Math.max(1, Math.floor(width));
  let out = '', i = 0, visible = 0, ansi = false;
  while (i < text.length && visible < limit) {
    if (text[i] === ESC) {
      const match = text.slice(i + 1).match(CSI);
      if (match) { out += ESC + match[0]; i += match[0].length + 1; ansi = true; continue; }
    }
    const code = text.codePointAt(i), char = String.fromCodePoint(code);
    out += char; i += char.length; visible++;
  }
  return ansi ? out + '\x1b[0m' : out;
}

function frame(lines, width = 80, height = 12) {
  const w = Math.max(1, Math.floor(finite(width, 80)));
  const h = Math.max(1, Math.floor(finite(height, 12)));
  const rows = (Array.isArray(lines) ? lines : [lines]).slice(0, h).map(line => clipLine(line, w));
  while (rows.length < h) rows.push('');
  return rows;
}

function heading(label, color) {
  return color ? `\x1b[2m${label}\x1b[22m` : label;
}

function stepDelta(state, time, key) {
  const now = timeOf(time), previous = state[key];
  state[key] = now;
  return previous === undefined ? 1 / 30 : clamp(now - previous, 0, .2);
}

function demoSubway(time, color) {
  const active = Math.floor(timeOf(time) * 2) % DEMO_COMMITS.length;
  const dot = (i, branch = false) => i === active ? (color ? '\x1b[33m◉\x1b[39m' : '◉') : branch ? (color ? '\x1b[36m●\x1b[39m' : '●') : '●';
  return [
    heading('offline history · demo only', color),
    `  ${dot(0)}──${dot(1)}──${dot(2)}──${dot(3)}  main`,
    '       ╲',
    `        ${dot(active, true)}──${color ? '\x1b[36m●\x1b[39m' : '●'}  preview`,
    '',
    ...DEMO_COMMITS.map(([hash, message], i) => `  ${i === active ? '>' : ' '} ${hash}  ${message}`),
  ];
}

function pushCard({ time, p, color, width, height, done }) {
  const t = done ? 4.2 : Math.max(-1, timeOf(time) - .45);
  const liftoff = done || clamp(p) >= .72 ? .8 : null;
  return frame(kit.push(t, liftoff, { color: Boolean(color) }), width, height);
}

function monitorCard({ time, color, width, height }) {
  const beats = [23.9, 24.6, 22.8, 25.1, 23.4, 24.2, null, 31.7, 24.9, 23.6];
  return frame(kit.monitor(beats, timeOf(time) % beats.length, {
    host: 'eve-offline',
    first: 1,
    color: Boolean(color),
  }), width, height);
}

function catCard(pose, { time, color, width, height }) {
  return frame([
    heading(`cat/${pose} · offline`, color),
    ...kit.cat(pose, timeOf(time) % 3, {
      color: Boolean(color),
      sleep: 3,
    }),
  ], width, height);
}

function burnCard({ time, color, width, height, done }) {
  const t = done ? 3.1 : timeOf(time) % 3.2;
  return frame(kit.burn({ rows: DEMO_ROWS, name: 'eve-cache (demo)', t, color: Boolean(color) }), width, height);
}

function bubblesCard({ time, color, width, height, state }) {
  if (!state.bubbles) state.bubbles = kit.bubblesStart(DEMO_BUBBLES.map(item => ({ ...item })));
  kit.bubblesStep(state.bubbles, stepDelta(state, time, 'bubblesTime'));
  if (state.bubbles.list.length) {
    const cursor = ((Number.isInteger(state.bubblesCursor) ? state.bubblesCursor : 0) % state.bubbles.list.length + state.bubbles.list.length) % state.bubbles.list.length;
    state.bubblesCursor = cursor;
    kit.bubblesPick(state.bubbles, state.bubbles.list[cursor]);
  }
  return frame(kit.bubblesLines(state.bubbles, {
    bg: [30, 30, 38],
    color: Boolean(color),
    foot: 'offline demo · arrows select · space pops the synthetic bubble',
  }), width, height);
}

function bubblesKey(state, key) {
  if (!state.bubbles) state.bubbles = kit.bubblesStart(DEMO_BUBBLES.map(item => ({ ...item })));
  const list = state.bubbles.list;
  if (!Array.isArray(list) || !list.length) return;
  const current = Number.isInteger(state.bubblesCursor) ? state.bubblesCursor : 0;
  if (key === 'left' || key === 'up') state.bubblesCursor = (current - 1 + list.length) % list.length;
  else if (key === 'right' || key === 'down') state.bubblesCursor = (current + 1) % list.length;
  else if (key === 'space' || key === 'enter') {
    kit.bubblesPick(state.bubbles, list[current % list.length]);
    kit.bubblesPop(state.bubbles);
  }
}

function tossCard({ time, p, color, width, height, state, done }) {
  const cols = Math.max(20, Math.min(50, Math.floor(finite(width, 80) - 2)));
  const rows = 10;
  if (state.tossCols !== cols) {
    state.tossCols = cols;
    state.tossBin = Math.max(38, Math.min(cols * 2 - 8, 70));
    state.tossZone = kit.tossZone(state.tossBin, cols, rows);
    state.tossShot = null;
  }
  const progress = clamp(p);
  const scriptedPhase = done || progress >= .9 ? 'made' : progress < .18 ? 'sheet' : progress < .34 ? 'crumple' : progress < .58 ? 'aim' : 'fly';
  const phase = state.tossShoot && !done ? 'fly' : scriptedPhase;
  const power = state.tossPower ?? (phase === 'aim' ? (.5 + .45 * Math.sin(timeOf(time) * 2.1)) : progress >= .58 ? .68 : 0);
  let path = state.tossShot?.path || [];
  let result = state.tossShot?.result || '';
  if (phase === 'fly' || phase === 'made') {
    if (!state.tossShot) state.tossShot = kit.tossShot(power, state.tossBin, cols, rows);
    path = state.tossShot.path;
    result = phase === 'made' ? 'in' : state.tossShot.result;
  }
  const tick = phase === 'fly' && path.length
    ? state.tossShoot && progress < .58
      ? Math.min(path.length - 1, Math.floor(timeOf(time) * 30) % path.length)
      : Math.min(path.length - 1, Math.floor(((progress - .58) / .32) * path.length))
    : phase === 'made' ? Math.max(0, path.length - 1) : Math.floor(timeOf(time) * 30);
  return frame(kit.tossFrame({
    name: 'offline-note.txt',
    size: '12 KB',
    cols,
    rows,
    bin: state.tossBin,
    zone: state.tossZone,
    phase,
    tick,
    power,
    path,
    result,
    color: Boolean(color),
  }), width, height);
}

function tossKey(state, key) {
  const power = state.tossPower ?? .5;
  if (key === 'left' || key === 'down') {
    state.tossPower = clamp(power - .05);
    state.tossShot = null;
    state.tossShoot = false;
  } else if (key === 'right' || key === 'up') {
    state.tossPower = clamp(power + .05);
    state.tossShot = null;
    state.tossShoot = false;
  } else if (key === 'space' || key === 'enter') {
    state.tossShoot = true;
    state.tossShot = null;
  } else if (key === 'r' || key === 'q' || key === 'esc') {
    state.tossShoot = false;
    state.tossShot = null;
  }
}

function globeCard({ time, color, width, height, state, done }) {
  const size = Math.max(8, Math.min(24, Math.floor(Math.max(8, finite(width, 80) - 12) / 2) * 2));
  const lon = stateLon(state, -30 + (timeOf(time) * 24) % 360);
  const lat = stateLat(state, 15);
  const lines = [
    heading('GET demo.local · offline', color),
    ...kit.globe(lon, lat, {
      size,
      mark: state.globeMarked === false ? null : { lat: 35.7, lon: 139.7, name: 'Tokyo' },
      color: Boolean(color),
    }),
    kit.globeDone(done ? 200 : 102, done ? 1.2 : .4 + (timeOf(time) % 1), { color: Boolean(color) }),
  ];
  return frame(lines, width, height);
}

function stateLon(state, fallback) {
  return Number.isFinite(state.globeLon) ? state.globeLon : fallback;
}

function stateLat(state, fallback) {
  return Number.isFinite(state.globeLat) ? state.globeLat : fallback;
}

function globeKey(state, key) {
  if (key === 'left') state.globeLon = stateLon(state, -30) - 15;
  else if (key === 'right') state.globeLon = stateLon(state, -30) + 15;
  else if (key === 'up') state.globeLat = clamp(stateLat(state, 15) + 10, -80, 80);
  else if (key === 'down') state.globeLat = clamp(stateLat(state, 15) - 10, -80, 80);
  else if (key === 'space' || key === 'enter') state.globeMarked = state.globeMarked === false;
}

function typoCard({ time, color, width, height }) {
  const fixed = timeOf(time) % 3 > 1.4;
  const before = fixed ? 'git status' : 'gti sttaus';
  const after = fixed ? 'git status  ✓' : 'git status';
  return frame([
    heading('typo · safe preview (no shell hook)', color),
    `入力  ${before}`,
    `候補  ${after}`,
    fixed ? 'space で適用済み' : 'space で候補を適用',
    'Enter は入力を変更しない',
  ], width, height);
}

function cursorCard({ time, color, width, height, done }) {
  const seconds = timeOf(time);
  const line = done
    ? kit.cursorDone(0, Math.max(seconds, .1), { color: Boolean(color) })
    : `${kit.cursor(seconds)}  offline job in progress`;
  return frame([heading('cursor · stop-safe demo', color), line], width, height);
}

function heatCard({ time, color, width, height }) {
  const sample = 'npm run verify';
  const count = Math.min(sample.length, Math.floor((timeOf(time) * 4) % (sample.length + 1)));
  const typed = sample.split('').map((char, index) => {
    if (!color || index >= count || char === ' ') return char;
    const code = 21 + Math.min(5, Math.floor((index + timeOf(time) * 2) % 6));
    return `\x1b[38;5;${code}m${char}\x1b[39m`;
  }).join('');
  return frame([
    heading('heat · thermal typing preview (no zsh eval)', color),
    `入力  ${typed}`,
    '速度に応じて色だけが変わる',
    '実際のシェル設定は変更しない',
  ], width, height);
}

function trailCard({ p, color, width, height, state }) {
  if (!state.trailStops) state.trailStops = kit.trailStops(DEMO_TRAIL.map(item => ({ ...item })));
  const selected = state.trailStops.length ? Math.min(state.trailStops.length - 1, Math.floor(clamp(p) * state.trailStops.length)) : -1;
  const clock = seconds => {
    const minute = Math.floor((seconds - 1704096000) / 60) % 1440;
    return `${String(Math.floor(minute / 60) % 24).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
  };
  return frame(kit.trail(state.trailStops, {
    selected,
    home: '/demo',
    color: Boolean(color),
    width: Math.max(30, Math.floor(finite(width, 80))),
    clock,
  }), width, height);
}

function chartData(kind, progress, numbers = []) {
  const supplied = Array.isArray(numbers) ? numbers.filter(value => Number.isFinite(value)) : [];
  const values = supplied.length ? supplied : [4, 8, 5, 11, 9, 14, 12, 16, 13, 18, 15, 20];
  if (kind === 'line') return values;
  if (kind === 'columns') return values;
  if (kind === 'candles') {
    const usable = supplied.length - (supplied.length % 4);
    return usable >= 4
      ? Array.from({ length: usable / 4 }, (_, index) => supplied.slice(index * 4, index * 4 + 4))
      : [[10, 14, 8, 12], [12, 16, 10, 15], [15, 17, 12, 13], [13, 18, 11, 17], [17, 20, 14, 19]];
  }
  if (kind === 'heat') {
    const columns = Math.max(1, Math.ceil(Math.sqrt(values.length)));
    return Array.from({ length: Math.ceil(values.length / columns) }, (_, row) => values.slice(row * columns, (row + 1) * columns));
  }
  if (kind === 'bars') return values.map((value, index) => [['scan', 'build', 'test', 'ship'][index] || `n${index + 1}`, value]);
  return clamp(supplied.length ? supplied[0] : .2 + .72 * progress);
}

function chartsCard(kind, { p, color, width, height, state }) {
  const chartHeight = Math.max(2, Math.floor(finite(height, 12) - 1));
  const lines = typeof kit.chart === 'function'
    ? kit.chart(kind, chartData(kind, clamp(p), state?.numbers), {
      width: Math.max(8, Math.floor(finite(width, 80))),
      height: chartHeight,
      color: Boolean(color),
    })
    : [`${kind} (kit renderer unavailable)`];
  return frame([heading(`${kind} · offline data`, color), ...lines], width, height);
}

function weatherCard(kind, { time, color, width, height }) {
  return frame(kit.weather(kind, timeOf(time), {
    city: 'Eve',
    temp: '18°C',
    night: Math.floor(timeOf(time) / 8) % 2 === 1,
    color: Boolean(color),
  }), width, height);
}

function snowCard({ time, color, width, height, state }) {
  const w = Math.max(12, Math.floor(finite(width, 80)));
  const h = Math.max(4, Math.floor(finite(height, 12)));
  if (!state.snow || state.snow.w !== w || state.snow.h !== h) {
    state.snow = kit.snowStart([
      'EVE // offline snow',
      'no command output is connected',
      'pressing stop leaves the text intact',
    ], w, h, 1337);
    state.snowTime = undefined;
  }
  const dt = stepDelta(state, time, 'snowTime');
  for (let i = 0; i < Math.max(1, Math.min(4, Math.ceil(dt * 10))); i++) kit.snowStep(state.snow);
  return frame(kit.snowDraw(state.snow, { color: Boolean(color) }), width, height);
}

function sunsetCard({ time, color, width, height }) {
  const place = kit.sunTimes(2027, 1, 1, 35.7, 139.7);
  const minute = (timeOf(time) * 90) % 1440;
  const tint = kit.sunsetTint(minute, place.rise, place.set, [30, 30, 30]);
  const strip = color
    ? kit.sunsetStrip(place.rise, place.set, [30, 30, 30], Math.max(12, Math.min(40, Math.floor(finite(width, 80)))))
    : 'night ─ dawn ─ day ─ golden hour ─ dusk';
  return frame([
    heading('sunset · fixed Tokyo demo', color),
    strip,
    `phase  ${tint.name}`,
    `rgb    ${tint.rgb.join(', ')}`,
  ], width, height);
}

function christmasCard({ time, color, width, height }) {
  return frame(kit.christmas(timeOf(time), {
    commits: [],
    width: Math.max(40, Math.floor(finite(width, 80))),
    color: Boolean(color),
  }), width, height);
}

function xmasCard(name, { time, color, width, height }) {
  return frame(kit.xmas(name, timeOf(time), { color: Boolean(color) }), width, height);
}

function card(id, group, label, render, key) {
  return key ? { id, group, label, state: {}, render, key } : { id, group, label, state: {}, render };
}

const toolCards = [
  card('subway', 'tools', '履歴の地下鉄（オフライン見本）', ({ time = 0, color = false, width = 80, height = 12 }) => frame(demoSubway(time, Boolean(color)), width, height)),
  card('push', 'tools', 'push ロケット（見本）', pushCard),
  card('monitor', 'tools', 'monitor ハートモニター（見本）', monitorCard),
  ...CAT_POSES.map(pose => card(`cat/${pose}`, 'tools', `cat/${pose} ${pose} ポーズ`, args => catCard(pose, args))),
  card('burn', 'tools', 'burn 安全なゴミ箱見本', burnCard),
  card('bubbles', 'tools', 'bubbles 容量バブル見本', bubblesCard, bubblesKey),
  card('toss', 'tools', 'toss 紙玉ゲーム見本', tossCard, tossKey),
  card('globe', 'tools', 'globe 地球見本', globeCard, globeKey),
  card('typo', 'tools', 'typo 自動修正見本', typoCard),
  card('cursor', 'tools', 'cursor ローダー見本', cursorCard),
  card('heat', 'tools', 'heat 入力温度見本', heatCard),
  card('trail', 'tools', 'trail 作業経路見本', trailCard),
  ...CHART_KINDS.map(kind => card(`charts/${kind}`, 'tools', `charts/${kind} グラフ`, args => chartsCard(kind, args))),
  ...WEATHER_KINDS.map(kind => card(`weather/${kind}`, 'scenery', `weather/${kind} 天気`, args => weatherCard(kind, args))),
  card('snow', 'scenery', 'snow 雪の見本', snowCard),
  card('sunset', 'scenery', 'sunset 空色の見本', sunsetCard),
  card('christmas', 'scenery', 'christmas ツリー', christmasCard),
  ...XMAS_NAMES.map(name => card(`xmas/${name}`, 'scenery', `xmas/${name} クリスマスローダー`, args => xmasCard(name, args))),
];

export { toolCards };
