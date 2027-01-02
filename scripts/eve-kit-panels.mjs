import kit from '../toolkits/eve-terminal/kit/index.js';

const {
  starsStart, starsTouch, starsStep, starsLines,
  xrayStart, xrayStep, xrayLines,
  runningStep, runningLines,
  LIMITS, limitsAll, limitsLines, whereLines, meter, statusline,
  agents, receipt, think, compact,
  crowdLines, toastLines, steps, parallel, waterfall, board,
  aquarium, waves, galaxyStart, galaxyStep, galaxyLines,
  elevatorLines, zipLines, zipList, zipSample, border,
} = kit;

const number = value => {
  const result = Number(value);
  return Number.isFinite(result) ? result : 0;
};

const clamp = value => Math.max(0, Math.min(1, number(value)));

const wrapTime = (value, period) => {
  const t = Math.max(0, number(value));
  return period > 0 ? ((t % period) + period) % period : t;
};

const view = ({ time, p, color, width, height, done }) => ({
  t: Math.max(0, number(time)),
  p: clamp(p),
  color: color !== false,
  width: Math.max(24, Math.floor(number(width) || 47)),
  height: Math.max(6, Math.floor(number(height) || 20)),
  done: Boolean(done),
});

const tall = height => height >= 27;

// This is deliberately reconstructed from the clock on every frame. A panel can
// therefore be sampled at 0, 3, 6, or after a resize without depending on the
// order in which the gallery happened to visit cards.
const starEvents = [
  [0.1, 'src/index.ts', false],
  [0.48, 'src/terminal.ts', false],
  [0.86, 'src/panels.ts', true],
  [1.24, 'src/space.ts', false],
  [1.62, 'src/panels.ts', true],
  [2.0, 'tests/terminal.test.ts', true],
  [2.38, 'README.md', false],
  [2.76, 'package.json', false],
  [3.14, 'src/render.ts', true],
  [3.52, 'tests/render.test.ts', true],
];

function starsAt(time) {
  const s = starsStart();
  const target = Math.min(10, Math.max(0, time));
  let now = 0;
  let event = 0;
  while (now < target) {
    const next = Math.min(target, now + 0.08);
    while (event < starEvents.length && starEvents[event][0] <= next) {
      const [, name, edit] = starEvents[event++];
      starsTouch(s, { name, edit });
    }
    starsStep(s, next - now);
    now = next;
  }
  return s;
}

const xrayNames = [
  ['Codex', 81, 7200],
  ['Claude Code', 62, 5400],
  ['OpenCode', 37, null],
  ['Antigravity', 24, null],
  ['Grok Build', 12, null],
];

const xrayList = time => xrayNames.map(([name, left, resets], id) => ({
  id,
  name,
  seconds: 18 + time * (1 + id * 0.12),
  cpu: 18 + ((id * 17 + Math.floor(time * 4)) % 58),
  left: Math.max(0, left - time * (id === 0 ? 1.4 : 0.7)),
  resets: resets == null ? null : Math.max(0, resets - time),
}));

function xrayAt(time) {
  const s = xrayStart();
  const target = Math.min(10, Math.max(0, time));
  let now = 0;
  xrayStep(s, xrayList(0), 0);
  while (now < target) {
    const next = Math.min(target, now + 0.1);
    xrayStep(s, xrayList(next), next - now);
    now = next;
  }
  return { state: s, list: xrayList(target) };
}

const whereList = [
  { name: 'eve-cli', tokens: 3420000 },
  { name: 'terminal-kit', tokens: 1720000 },
  { name: 'local-tests', tokens: 910000 },
  { name: 'docs', tokens: 440000 },
  { name: 'examples', tokens: 120000 },
];

const runningList = time => [
  { id: 'codex', name: 'Codex', seconds: 38 + time },
  { id: 'claude', name: 'Claude Code', seconds: 64 + time },
  { id: 'open', name: 'OpenCode', seconds: 13 + time },
  ...(time >= 0.8 ? [{ id: 'anti', name: 'Antigravity', seconds: Math.max(0, time - 0.8) }] : []),
  ...(time >= 2.2 ? [{ id: 'grok', name: 'Grok Build', seconds: Math.max(0, time - 2.2) }] : []),
];

function runningAt(time) {
  const s = {};
  const target = Math.min(10, Math.max(0, time));
  let now = 0;
  runningStep(s, runningList(0), 0.4);
  while (now < target) {
    const next = Math.min(target, now + 0.1);
    runningStep(s, runningList(next), next - now);
    now = next;
  }
  return { state: s, list: runningList(target) };
}

const agentTree = time => {
  const t = Math.min(9, Math.max(0, time));
  const step = (name, from, to, detail, doneDetail) => {
    if (t < from) return { name, state: 'wait' };
    if (t < to) return { name, state: 'run', seconds: t - from, detail };
    return { name, state: 'done', seconds: to - from, detail: doneDetail };
  };
  return [
    step('scan', 0, 1.8, 'mapping files', 'map ready'),
    step('build', 1.3, 3.8, 'drawing panels', 'panel set ready'),
    step('verify', 2.6, 5.6, 'checking frames', 'frames stable'),
    { ...step('package', 4.5, 7.2, 'preparing bundle', 'bundle staged'), children: t >= 4.5 ? [
      step('smoke', 4.6, 5.8, 'running', 'passed'),
      step('narrow', 4.8, 6.4, 'running', 'passed'),
    ] : undefined },
  ];
};

const sampleTests = [
  { ok: true, name: 'panel catalogue', at: 0.45 },
  { ok: true, name: 'renderer frames', at: 1.25 },
  { ok: true, name: 'colour mode', at: 2.05 },
  { ok: true, name: 'narrow terminal', at: 2.85 },
  { ok: true, name: 'offline bundle', at: 3.65 },
];

const boardAt = (t, width, color) => board({
  ...kit.boardDemo(Math.min(6.4, Math.max(0, t)), width),
  width, color,
});

const limitVariantLabels = {
  agents: '稼働エージェント',
  tokens: 'トークン制限',
  left: 'リセットまで',
  rate: 'レート制限',
  cost: 'コスト制限',
  context: 'コンテキスト',
};

const limitVariantPanels = (Array.isArray(LIMITS) ? LIMITS : Object.keys(limitVariantLabels)).map(kind => ({
  id: `limits/${kind}`,
  group: 'agent',
  label: limitVariantLabels[kind] || `制限 ${kind}`,
  render(input) {
    const v = view(input);
    const values = {
      agents: 1 + Math.floor(v.p * 4),
      tokens: 84210 + Math.floor(v.p * 12690),
      left: Math.max(0, 7200 - v.t),
      rate: 52 + 48 * v.p,
      cost: 0.84 + 1.27 * v.p,
      context: 34 + 58 * v.p,
    };
    return limitsLines(kind, v.t, values[kind], { color: v.color, end: 8, of: 8.6 });
  },
}));

export const panels = [
  {
    id: 'stars', group: 'agent', label: '星のファイル',
    render(input) {
      const v = view(input);
      return starsLines(starsAt(v.t), { done: v.done, color: v.color, note: 'offline file map' });
    },
  },
  {
    id: 'xray', group: 'agent', label: 'エージェントX線',
    render(input) {
      const v = view(input);
      const current = xrayAt(v.t);
      return xrayLines(current.state, current.list, { color: v.color, tall: tall(v.height) });
    },
  },
  {
    id: 'running', group: 'agent', label: '実行中の顔',
    render(input) {
      const v = view(input);
      const current = runningAt(v.t);
      return runningLines(v.t, current.list, current.state, { color: v.color, tall: tall(v.height) });
    },
  },
  {
    id: 'limits', group: 'agent', label: '六つの制限',
    render(input) {
      const v = view(input);
      return limitsAll(v.t, { color: v.color, tall: tall(v.height) });
    },
  },
  ...limitVariantPanels,
  {
    id: 'where', group: 'agent', label: 'トークンの行き先',
    render(input) {
      const v = view(input);
      return whereLines(v.t, whereList, { color: v.color, tall: tall(v.height) });
    },
  },
  {
    id: 'meter', group: 'agent', label: '使用量メーター',
    render(input) {
      const v = view(input);
      const percent = 24 + 64 * v.p;
      const stepsState = [
        ['設計', 0.2], ['描画', 0.48], ['検証', 0.75], ['梱包', 0.92],
      ].map(([name, at]) => ({ name, percent: at * 5, done: v.p >= at }));
      return meter({ title: 'EVE USAGE', percent, resets: Math.max(0, 7200 - v.t), seconds: v.t, steps: stepsState, tick: Math.floor(v.t * 12), color: v.color });
    },
  },
  {
    id: 'statusline', group: 'agent', label: 'ステータスライン',
    render(input) {
      const v = view(input);
      const line = statusline({
        model: { display_name: 'Eve local' },
        terminal_width: v.width,
        context_window: { used_percentage: 18 + 67 * v.p },
        cost: { total_cost_usd: 0.12 + 0.37 * v.p },
        rate_limits: {
          five_hour: { used_percentage: 28 + 57 * v.p, resets_at: v.t + 7200 },
          seven_day: { used_percentage: 12 + 18 * v.p, resets_at: v.t + 400000 },
        },
      }, { now: v.t, spinner: 'thinking', width: v.width, color: v.color });
      return [line];
    },
  },
  {
    id: 'agents', group: 'agent', label: 'エージェントの木',
    render(input) {
      const v = view(input);
      return agents({ title: 'Eve agents', agents: agentTree(v.t), seconds: Math.min(v.t, 9), ms: v.t * 1000, width: v.width, column: 18, color: v.color, state: v.done ? 'done' : null });
    },
  },
  {
    id: 'receipt', group: 'agent', label: '実行レシート',
    render(input) {
      const v = view(input);
      return receipt({
        title: 'Eve terminal gallery', model: 'Local renderer', date: 'Jan 2, 2027  12:00 PM',
        seconds: 3 + Math.min(9, v.t), turns: 4, tools: 7, files: 5, added: 128, removed: 16,
        tests: [12, 12], tokensIn: 84210, tokensOut: 6932, costIn: 0.08, costOut: 0.04, color: v.color,
      });
    },
  },
  {
    id: 'think', group: 'agent', label: '折りたたむ思考',
    render(input) {
      const v = view(input);
      const text = 'Map the local renderers, keep the frame deterministic, then verify the narrow terminal.';
      const total = text.length;
      const shown = v.done ? total : Math.min(total, Math.floor(v.t * 34));
      const fold = v.done ? 1 : clamp((v.t - 3.1) / 0.7);
      return think({ text, shown, seconds: Math.min(5, v.t), fold, lines: Math.min(5, Math.max(2, v.height - 2)), ms: v.t * 1000, width: v.width, color: v.color });
    },
  },
  {
    id: 'compact', group: 'agent', label: 'コンパクト化',
    render(input) {
      const v = view(input);
      return compact({
        lines: ['> render the gallery', '● map the kit', '● draw the panels', '  all data is fixed', '● run the smoke frame', '  12 passed'],
        summary: 'Local gallery ready — 12 checks pass', progress: v.done ? 1 : clamp(v.t / 6), from: 0.92, to: 0.08, width: v.width, color: v.color,
      });
    },
  },
  {
    id: 'crowd', group: 'jobs', label: 'テストの群衆',
    render(input) {
      const v = view(input);
      return crowdLines(v.t, sampleTests, { end: v.done ? 4.1 : null, color: v.color, note: 'waiting for checks' });
    },
  },
  {
    id: 'toast', group: 'jobs', label: 'トースター',
    render(input) {
      const v = view(input);
      const end = v.done ? Math.min(4.8, Math.max(0, v.t)) : null;
      return toastLines(v.t, { end, ok: true, out: v.done ? Math.max(0, v.t - 4.8) : 0, cols: v.width, color: v.color });
    },
  },
  {
    id: 'steps', group: 'jobs', label: '手順チェック',
    render(input) {
      const v = view(input);
      const items = [
        ['install', 0.2], ['build', 0.48], ['test', 0.72], ['package', 0.9],
      ].map(([name, at], index) => ({ name, state: v.p >= at ? 'done' : v.p >= at - 0.24 ? 'run' : 'todo', seconds: 0.8 + index * 0.3 }));
      return steps({ items, tick: Math.floor(v.t * 10), width: v.width, color: v.color });
    },
  },
  {
    id: 'parallel', group: 'jobs', label: '並列チェック',
    render(input) {
      const v = view(input);
      return parallel({ ...kit.parallelDemo(v.done ? 6.2 : Math.min(6.2, v.t)), width: v.width, color: v.color });
    },
  },
  {
    id: 'waterfall', group: 'jobs', label: 'ウォーターフォール',
    render(input) {
      const v = view(input);
      return waterfall({ ...kit.waterfallDemo(v.done ? 6.4 : Math.min(6.4, v.t)), width: v.width, color: v.color });
    },
  },
  {
    id: 'board', group: 'jobs', label: 'タスクボード',
    render(input) {
      const v = view(input);
      return boardAt(v.done ? 6.4 : v.t, v.width, v.color);
    },
  },
  {
    id: 'aquarium', group: 'jobs', label: '水槽のジョブ',
    render(input) {
      const v = view(input);
      return aquarium({ t: wrapTime(v.t, 9), gone: v.done ? Math.max(0, v.t - 5.8) : null, width: v.width, color: v.color });
    },
  },
  {
    id: 'waves', group: 'jobs', label: '波のダウンロード',
    render(input) {
      const v = view(input);
      return waves(v.p, { tick: Math.floor(v.t * 30), after: v.done ? Math.max(0, v.t - 6) / 2 : 0, width: v.width, height: Math.min(21, v.height), color: v.color });
    },
  },
  {
    id: 'galaxy', group: 'jobs', label: '銀河の転送',
    render(input) {
      const v = view(input);
      const s = galaxyStart();
      const t = Math.min(9, v.t);
      galaxyStep(s, t, v.done ? 0 : 140000000 * (0.22 + 0.78 * v.p));
      return galaxyLines(s, {
        name: 'eve-bundle.tgz', got: 84000000 * v.p, size: 84000000,
        speed: v.done ? 0 : 140000000 * (0.22 + 0.78 * v.p),
        end: v.done ? Math.max(0, v.t - 6) : null, color: v.color,
      });
    },
  },
  {
    id: 'elevator', group: 'jobs', label: '迷うエレベーター',
    render(input) {
      const v = view(input);
      return elevatorLines(wrapTime(v.t, 8.2), { end: v.done ? Math.min(5.9, v.t) : null, note: 'Building', said: 'Ready', color: v.color });
    },
  },
  {
    id: 'unzip', group: 'jobs', label: 'ジッパー展開',
    render(input) {
      const v = view(input);
      const rows = Math.min(18, v.height);
      const cols = v.width;
      const pull = v.done ? 1 : v.p;
      return zipLines(pull, { open: v.done ? 1 : 0, cols, rows, text: zipList(zipSample(), cols, rows), color: v.color });
    },
  },
  {
    id: 'border', group: 'jobs', label: '境界プログレス',
    render(input) {
      const v = view(input);
      return border(v.p, {
        width: v.width, height: v.height,
        lines: ['Eve terminal', 'offline gallery', v.done ? 'READY' : 'rendering', `${Math.floor(v.p * 100)}%`],
        color: v.color, failed: false,
      });
    },
  },
];
