// Offline cards for the terminal parts of cli-kit.  The cards deliberately use
// only the kit's pure drawing/state functions: the Eve menu owns the terminal.
import kit from '../toolkits/eve-terminal/kit/index.js';

const K = kit || {};
const clamp = (n, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, Number.isFinite(Number(n)) ? Number(n) : lo));
const finite = (n, fallback = 0) => Number.isFinite(Number(n)) ? Number(n) : fallback;
const asText = value => value === undefined || value === null ? '' : String(value);
const rowsOf = value => {
  if (Array.isArray(value)) return value.map(row => {
    if (Array.isArray(row)) return row.map(part => Array.isArray(part) ? asText(part[0]) : asText(part)).join('');
    return asText(row);
  });
  if (value && Array.isArray(value.lines)) return rowsOf(value.lines);
  if (value && typeof value === 'object' && ('line' in value || 'tags' in value)) {
    return [asText(value.tags), asText(value.line)];
  }
  return [asText(value)];
};
const frame = (value, width, height) => {
  const h = Math.max(1, Math.floor(height || 24));
  // The gallery owns terminal-width clipping and ANSI sanitizing.  Cards only
  // need to return stable rows here, so a narrow preview never mutates a kit
  // frame or cuts a colour sequence in the middle.
  const out = rowsOf(value).slice(0, h).map(asText);
  return out.length ? out : [''];
};
const call = (fn, fallback, ...args) => {
  try { return typeof fn === 'function' ? fn(...args) : fallback; } catch { return fallback; }
};
const invoke = (name, fallback, ...args) => call(K?.[name], fallback, ...args);
const control = (name, fallback, ...args) => call(K.controls?.[name], fallback, ...args);
const mutate = (state, next) => {
  if (next && typeof next === 'object' && next !== state) Object.assign(state, next);
  return state;
};
const dtFor = (state, time) => {
  const t = finite(time);
  const last = state._time === undefined ? t : finite(state._time, t);
  state._time = t;
  return clamp(t - last, 0, .25);
};
const keyName = key => key === 'backspace' ? 'back' : key;
const keyDir = key => key === 'up' || key === 'right' ? 1 : key === 'down' || key === 'left' ? -1 : 0;
const words = ['package.json', 'README.md', 'deploy.yml', 'index.js', 'deps.lock', 'docker-compose.yml'];

function controlCard(id, label, render, key) {
  return { id: `controls/${id}`, group: 'controls', label, render, key };
}

const controlsCards = [
  controlCard('color', '色のスライダー', ({ time, color, width, height, state, p, done }) => {
    const v = state.value === undefined ? (done ? 1 : clamp((Math.sin(finite(time) * .8) + 1) / 2 * .7 + finite(p) * .3)) : clamp(state.value);
    state.value = v;
    return frame([`色  ${control('color', String(Math.round(v * 100)), v, { width: Math.max(8, Math.min(24, finite(width, 80) - 10)), color })}`], width, height);
  }, (state, key) => { const d = keyDir(key); if (d) state.value = clamp((state.value === undefined ? .5 : state.value) + d * .05); }),

  controlCard('range', '範囲スライダー', ({ time, color, width, height, state }) => {
    if (state.lo === undefined) Object.assign(state, { lo: 20, hi: 80, active: 'lo', min: 0, max: 100, step: 5 });
    const d = dtFor(state, time);
    mutate(state, invoke('rangeStep', state, state, d));
    return frame([control('range', `${state.lo} ───────── ${state.hi}`, state.lo, state.hi, { min: state.min, max: state.max, prefix: '$', active: state.active, smooth: true, at: state.at, color })], width, height);
  }, (state, key) => {
    if (typeof K?.rangeKey === 'function') mutate(state, invoke('rangeKey', state, state, keyName(key)));
    else if (key === 'tab') state.active = state.active === 'lo' ? 'hi' : 'lo';
  }),

  controlCard('button', 'ボタン', ({ color, width, height, state }) => frame([control('button', `[ ${state.pressed ? '保存済み' : '保存'} ]`, state.pressed ? '保存済み' : '保存', { tone: state.pressed ? 'green' : 'blue', pressed: !!state.pressed, color })], width, height), (state, key) => { if (key === 'space' || key === 'enter') state.pressed = !state.pressed; }),

  controlCard('stepper', '人数ステッパー', ({ time, color, width, height, state }) => {
    if (state.n === undefined) Object.assign(state, { n: 3, from: 3, roll: 0, min: 0, max: 9 });
    const d = dtFor(state, time);
    mutate(state, invoke('stepperStep', state, state, '', d));
    const out = control('stepper', `[-] ${state.n} [+]`, state.n, { from: state.from, roll: state.roll, minus: state.lit === 'minus', plus: state.lit === 'plus', rows: 3, digits: 2, color });
    return frame(Array.isArray(out) ? out : [out, '参加者'], width, height);
  }, (state, key) => { mutate(state, invoke('stepperStep', state, state, keyName(key), 0)); }),

  controlCard('chips', 'チップ選択', ({ color, width, height, state }) => {
    const items = ['bug', 'docs', 'design', 'urgent'];
    if (!Array.isArray(state.picked)) state.picked = ['docs'];
    return frame([control('chips', state.picked.map(v => `[${v}]`).join(' '), items, state.picked, { color })], width, height);
  }, (state, key) => {
    const items = ['bug', 'docs', 'design', 'urgent']; state.index = ((state.index ?? items.indexOf(state.picked?.[0] || 'docs')) + (keyDir(key) || 0) + items.length) % items.length;
    if (key === 'space' || key === 'enter') { const item = items[state.index]; state.picked = Array.isArray(state.picked) ? state.picked.slice() : []; const i = state.picked.indexOf(item); if (i >= 0) state.picked.splice(i, 1); else state.picked.push(item); }
  }),

  controlCard('dropdown', '環境ドロップダウン', ({ color, width, height, state }) => {
    const options = ['ローカル', 'ステージング', '本番']; state.value = Math.max(0, Math.min(options.length - 1, state.value ?? 1));
    return frame(control('dropdown', [`[${options[state.value]}]`], options, { value: state.value, open: !!state.open, highlight: state.highlight ?? state.value, width: Math.min(28, finite(width, 80)), color }), width, height);
  }, (state, key) => { if (key === 'space' || key === 'enter') state.open = !state.open; else if (state.open && (key === 'up' || key === 'down')) state.highlight = Math.max(0, Math.min(2, (state.highlight ?? state.value ?? 0) + (key === 'down' ? 1 : -1))); else if (!state.open && (key === 'up' || key === 'down')) state.value = Math.max(0, Math.min(2, (state.value ?? 1) + (key === 'down' ? 1 : -1))); if (key === 'enter' && state.open) { state.value = state.highlight ?? state.value; state.open = false; } }),

  controlCard('wheel', '選択ホイール', ({ time, color, width, height, state }) => {
    const options = ['月', '火', '水', '木', '金', '土', '日'];
    if (state.pos === undefined) Object.assign(state, { pos: 2, to: 2, v: 0, n: options.length });
    const d = dtFor(state, time); mutate(state, invoke('wheelStep', state, state, '', d));
    return frame(control('wheel', [options[Math.round(state.pos) % options.length]], options, state.pos, { rows: Math.min(5, Math.max(3, finite(height, 24))), width: Math.min(32, finite(width, 80)), color }), width, height);
  }, (state, key) => { mutate(state, invoke('wheelStep', state, state, keyName(key), 0)); }),

  controlCard('toggle', 'スイッチ', ({ time, color, width, height, state }) => {
    if (state.on === undefined) Object.assign(state, { on: false, k: 0, v: 0 });
    const d = dtFor(state, time); mutate(state, invoke('toggleStep', state, state, d));
    return frame([control('toggle', `( ${state.on ? '●' : '○'} ) Wi-Fi`, state.on, { label: 'Wi-Fi', k: state.k, color })], width, height);
  }, (state, key) => { if (key === 'space' || key === 'enter') state.on = !state.on; else if (key === 'left') state.on = false; else if (key === 'right') state.on = true; }),

  controlCard('search', '検索ボックス', ({ time, color, width, height, state }) => {
    if (!Array.isArray(state.items)) Object.assign(state, { query: '', items: words, fade: {} });
    const d = dtFor(state, time); mutate(state, invoke('searchStep', state, state, d));
    return frame(control('search', [`検索: ${state.query}`, ...state.items], state.query, state.items, { fade: state.fade, rows: Math.max(1, Math.min(5, finite(height, 24) - 3)), width: Math.min(44, finite(width, 80)), color }), width, height);
  }, (state, key) => { if (typeof K?.searchKey === 'function') mutate(state, invoke('searchKey', state, state, keyName(key))); else if (key === 'backspace') state.query = (state.query || '').slice(0, -1); else if (key?.length === 1) state.query = (state.query || '') + key; }),

  controlCard('dial', 'ダイヤル', ({ time, color, width, height, state }) => {
    if (state.value === undefined) Object.assign(state, { value: 40, to: 40, min: 0, max: 100, step: 10 });
    const d = dtFor(state, time); mutate(state, invoke('dialStep', state, state, '', d));
    return frame(control('dial', [`音量 ${state.value}`], state.value, { min: 0, max: 100, step: 10, label: '音量', color }), width, height);
  }, (state, key) => { mutate(state, invoke('dialStep', state, state, key === 'up' ? 'right' : key === 'down' ? 'left' : key, 0)); }),
];

function pressCard() {
  return controlCard('press', 'グリッチ操作盤', ({ time, color, width, height, state }) => {
    if (!state.model) state.model = invoke('pressStart', { t: 0, tall: true, on: false, volume: .25, count: 1, code: 0, ok: false, at: [] }, { tall: true });
    const d = dtFor(state, time); invoke('pressStep', null, state.model, d);
    return frame(invoke('pressLines', ['グリッチ操作盤'], state.model, { focus: state.focus ?? null, color }), width, height);
  }, (state, key) => {
    if (!state.model) state.model = invoke('pressStart', { t: 0, tall: true, on: false, volume: .25, count: 1, code: 0, ok: false, at: [] }, { tall: true });
    const m = state.model; const names = ['switch', 'slider', 'stepper', 'password', 'checkbox', 'button'];
    if (key === 'tab') state.focus = ((state.focus ?? -1) + 1) % names.length;
    else if (state.focus !== undefined && state.focus !== null) {
      const name = names[state.focus], d = keyDir(key);
      if (name === 'slider' && d) m.volume = clamp(m.volume + d * .06);
      else if (name === 'stepper' && d) m.count = Math.max(0, Math.min(5, m.count + d));
      else if (name === 'switch' && d) m.on = d > 0;
      else if (name === 'password' && key !== 'left' && key !== 'right' && key !== 'up' && key !== 'down') invoke('pressType', null, m, key === 'backspace' ? 'back' : key);
      else if (key === 'space' || key === 'enter') {
        if (name === 'switch') m.on = !m.on; else if (name === 'checkbox') m.ok = !m.ok; else if (name === 'button') { m.open = m.t || 0; m.fired = m.t || 0; }
      }
    }
  });
}

function chromeCard() {
  return controlCard('chrome', '液体金属操作盤', ({ time, color, width, height, state }) => {
    if (!state.model) state.model = invoke('chromeStart', { t: 0, tall: true, on: false, volume: .3, tab: 0, count: 1, code: 0 }, { tall: true });
    invoke('chromeStep', null, state.model, dtFor(state, time));
    return frame(invoke('chromeLines', ['液体金属'], state.model, { focus: state.focus ?? null, color, bg: [40, 40, 40] }), width, height);
  }, (state, key) => {
    const names = ['switch', 'slider', 'button', 'tabs', 'stepper', 'passcode'];
    if (!state.model) state.model = invoke('chromeStart', { t: 0, tall: true, on: false, volume: .3, tab: 0, count: 1, code: 0 }, { tall: true });
    const m = state.model;
    if (key === 'tab') state.focus = ((state.focus ?? -1) + 1) % names.length;
    else if (state.focus !== undefined && state.focus !== null) {
      const name = names[state.focus], d = keyDir(key);
      if (name === 'slider' && d) m.volume = clamp(m.volume + d * .06);
      else if (name === 'switch' && d) m.on = d > 0;
      else if (name === 'tabs' && d) m.tab = Math.max(0, Math.min(2, m.tab + d));
      else if (name === 'stepper' && d) m.count = Math.max(1, Math.min(4, m.count + d));
      else if ((key === 'space' || key === 'enter')) {
        if (name === 'switch') m.on = !m.on; else if (name === 'button') m.press = m.t || 0; else if (name === 'passcode') m.code = m.code > 3 ? 0 : m.code + 1;
      }
    }
  });
}

const pickCard = controlCard('pick', '候補を選ぶ', ({ color, width, height, state }) => {
  if (!Array.isArray(state.items)) Object.assign(state, { items: ['main', 'staging', 'fix/login', 'release/2.0'], at: 0, query: '' });
  return frame(invoke('pick', [`› ${state.items[state.at] || ''}`, '/ type to filter'], { items: state.items, at: state.at, query: state.query, title: 'ブランチを選択', height: Math.max(1, Math.min(6, finite(height, 24) - 3)), width: Math.min(48, finite(width, 80)), color }), width, height);
}, (state, key) => {
  if (!Array.isArray(state.items)) state.items = ['main', 'staging', 'fix/login', 'release/2.0'];
  if (key === 'up') state.at = Math.max(0, (state.at || 0) - 1); else if (key === 'down') state.at = Math.min(state.items.length - 1, (state.at || 0) + 1); else if (key === 'backspace') state.query = (state.query || '').slice(0, -1); else if (key?.length === 1) state.query = (state.query || '') + key; else if (key === 'enter') state.done = state.items[state.at || 0];
});

const askCard = controlCard('ask', '質問カード', ({ color, width, height, state }) => {
  if (!Array.isArray(state.options)) Object.assign(state, { question: 'どの環境にデプロイしますか？', options: ['ローカル', 'ステージング', '本番'], at: 0, text: '' });
  return frame(invoke('ask', [`質問: ${state.question}`, ...state.options], { question: state.question, options: state.options, at: state.at, text: state.text, width: Math.min(52, finite(width, 80)), color }), width, height);
}, (state, key) => {
  if (!Array.isArray(state.options)) state.options = ['ローカル', 'ステージング', '本番'];
  state.at = Math.max(0, Math.min(state.options.length, (state.at || 0) + (key === 'down' ? 1 : key === 'up' ? -1 : 0)));
  if (state.at === state.options.length && key === 'backspace') state.text = (state.text || '').slice(0, -1); else if (state.at === state.options.length && key?.length === 1) state.text = (state.text || '') + key; else if (key === 'enter') state.answer = state.at < state.options.length ? state.options[state.at] : state.text;
});

const allowCard = controlCard('allow', '権限カード', ({ color, width, height, state }) => {
  state.at = Math.max(0, Math.min(2, state.at ?? 0));
  return frame(invoke('allow', ['権限', '  一度だけ許可', '  常に許可', '  許可しない'], { who: 'Eve', what: 'コマンドを実行', detail: '安全な作業を続けますか？', at: state.at, width: Math.min(52, finite(width, 80)), color }), width, height);
}, (state, key) => { if (key === 'up') state.at = Math.max(0, (state.at ?? 0) - 1); else if (key === 'down') state.at = Math.min(2, (state.at ?? 0) + 1); else if (key === 'y') state.answer = 'once'; else if (key === 'a') state.answer = 'always'; else if (key === 'n' || key === 'enter') state.answer = ['once', 'always', 'no'][state.at ?? 0]; });

const lampCard = controlCard('lamp', '窓のランプ', ({ time, color, width, height, state }) => {
  if (!state.model) state.model = invoke('lampStart', { cols: Math.max(18, Math.min(41, finite(width, 80) - 1)), rows: Math.max(8, Math.min(17, finite(height, 24))) }, { cols: Math.max(18, Math.min(41, finite(width, 80) - 1)), rows: Math.max(8, Math.min(17, finite(height, 24)))});
  const m = state.model, d = dtFor(state, time);
  if (state.pullUntil && finite(time) < state.pullUntil) invoke('lampStep', null, m, [m.ax - 3, m.ay + 26]); else invoke('lampStep', null, m, null);
  if (d > .2) invoke('lampStep', null, m, null);
  return frame(invoke('lampLines', ['ランプ'], m, { color }), width, height);
}, (state, key) => { if (key === 'space' || key === 'enter') state.pullUntil = finite(state._time) + .7; });

const makeCard = controlCard('make', 'スピナーを作る', ({ time, color, width, height, state }) => {
  if (!Array.isArray(state.frames)) Object.assign(state, { frames: ['●  ', ' ● ', '  ●'], at: 0, cell: 0, interval: 100, verb: '処理中' });
  return frame(invoke('make', [`[${state.frames[state.at || 0]}] ${state.verb}`], { ...state, ms: finite(time) * 1000, width: Math.max(41, finite(width, 80)), color }), width, height);
}, (state, key) => {
  if (!Array.isArray(state.frames)) Object.assign(state, { frames: ['●  ', ' ● ', '  ●'], at: 0, cell: 0, interval: 100, verb: '処理中' });
  const map = { left: '\x1b[D', right: '\x1b[C', up: '\x1b[A', down: '\x1b[B', tab: '\t', backspace: '\x7f', space: ' ' };
  if (key === 'enter') state.done = true; else if (key !== 'esc' && key !== 'q') mutate(state, invoke('makePress', state, state, map[key] || key));
});

const extraControls = [pressCard(), chromeCard(), pickCard, askCard, allowCard, lampCard, makeCard];

function snakeCard() {
  return { id: 'snake', group: 'play', label: 'スネーク', render: ({ time, color, width, height, state }) => {
    if (!state.model) state.model = invoke('snakeStart', { w: 20, h: 10, body: [[3, 4]], dir: 0, food: null }, Math.max(10, Math.min(24, Math.floor((finite(width, 80) - 4) / 2))), Math.max(6, Math.min(12, finite(height, 24) - 2)));
    const t = finite(time), d = dtFor(state, t), count = Math.floor(t * 3);
    if (count !== state.moves && d >= 0) { state.moves = count; invoke('snakeStep', null, state.model, 'eve', state.dir); }
    const out = invoke('snake', [`snake  ${state.model.score || 0}`], state.model, { label: 'Eve', right: `${state.model.score || 0} eaten`, color });
    return frame(out, width, height);
  }, key: (state, key) => {
    const dirs = { right: 0, down: 1, left: 2, up: 3 }; if (dirs[key] !== undefined) state.dir = dirs[key]; if (key === 'space' && state.model) invoke('snakeStep', null, state.model, 'Eve', state.dir ?? 0);
  }};
}

function breakoutCard() {
  return { id: 'breakout', group: 'play', label: 'ブロック崩し', render: ({ time, color, width, height, state }) => {
    if (!state.model) { state.model = invoke('breakoutStart', { w: 24, h: 12, bricks: [], paddle: 8, x: 12, y: 10, dx: 1, dy: -1, wait: 0 }); ['build', 'test', 'lint', 'ship', 'Eve'].forEach(word => invoke('breakoutAdd', null, state.model, word)); }
    const t = finite(time), tick = Math.floor(t * 8); if (tick !== state.tick) { state.tick = tick; invoke('breakoutStep', null, state.model, state.move || 0); }
    return frame(invoke('breakout', ['ブロック崩し'], state.model, { label: 'Eve', right: `${state.model.broke || 0} broken`, color }), width, height);
  }, key: (state, key) => { if (key === 'left') state.move = -1; else if (key === 'right') state.move = 1; else if (key === 'space' && state.model) invoke('breakoutStep', null, state.model, 0); }};
}

const playCard = { id: 'play', group: 'play', label: '警告を跳ぶランナー', render: ({ time, color, width, height, state, done }) => {
  const t = finite(time); if (!Array.isArray(state.obstacles)) state.obstacles = [{ x: 48, word: 'warn', tone: 'yellow' }, { x: 82, word: 'error', tone: 'red' }, { x: 116, word: 'TODO', tone: 'yellow' }];
  if (!Array.isArray(state.jumps)) state.jumps = [];
  return frame(invoke('play', ['running'], { t, obstacles: state.obstacles, jumps: state.jumps, width: Math.max(24, Math.min(60, finite(width, 80))), step: 'npm run build', jumped: state.jumps.length, warnings: state.obstacles.length, ended: !!done, flag: done ? 150 : null, color }), width, height);
}, key: (state, key) => { if (key === 'space' || key === 'up') state.jumps = (state.jumps || []).concat([finite(state._time)]); }};

const pairCard = { id: 'pair', group: 'play', label: '二人の共有入力', render: ({ color, width, height, state }) => {
  if (!state.model) state.model = { text: 'npm run build', at: { '0': 13, '1': 13 }, seen: ['0', '1'] };
  const view = invoke('pairView', { tags: ' guest ', line: `eve % ${state.model.text}`, col: 0 }, state.model, '0', { prompt: 'eve % ', names: { '1': 'guest' }, color, width: Math.max(20, finite(width, 80)) });
  return frame([view.tags, view.line, '↑↓ 共有カーソル · 文字入力 · backspace'], width, height);
}, key: (state, key) => {
  if (!state.model) state.model = { text: '', at: { '0': 0, '1': 0 }, seen: ['0', '1'] };
  const mapped = { backspace: 'back', enter: 'enter', left: 'left', right: 'right', up: 'up', down: 'down', tab: 'tab', space: ' ' }[key] ?? key;
  if (mapped !== 'enter' && mapped !== 'up' && mapped !== 'down') state.model = invoke('pairKey', state.model, state.model, '0', mapped);
}};

const petCard = { id: 'pet', group: 'play', label: 'プロンプトのペット', render: ({ time, width, height, state, done }) => {
  const mood = state.mood || (done ? 'good' : 'ok'); const idle = state.idle ?? (finite(time) % 8); const pet = invoke('pet', { face: '(o.o)', tone: '' }, { mood, since: done ? 0 : 99, idle, clock: Math.floor(finite(time)), days: state.days || 1 });
  const tone = pet.tone ? ` [${pet.tone}]` : ''; return frame([`${pet.face}${tone}`, 'space: 成功  /  x: 失敗  /  ←→: 連続日数'], width, height);
}, key: (state, key) => { if (key === 'space') state.mood = 'good'; else if (key === 'x') state.mood = 'bad'; else if (key === 'left') state.days = Math.max(1, (state.days || 1) - 1); else if (key === 'right') state.days = (state.days || 1) + 1; }};

export const playCards = [...controlsCards, ...extraControls, snakeCard(), breakoutCard(), playCard, pairCard, petCard];
