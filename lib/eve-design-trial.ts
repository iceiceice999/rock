// 設計の席を役割表どうしで比べる計算（codex/tasks/362-eve-design-seat-trial.md）。
// 読み書き・通信・時計・乱数は使わない。渡された値から、値を返すだけ。
import { createHash } from 'node:crypto';
import { CREW_WORK, isCrewWork, readCrew, type CrewWork } from './eve-crew.ts';
import { compileTeam } from './eve-team.ts';

export const TRIAL_CRITERIA = [
  { id: 'split', label: '担当の分け方が、目標に合っている。' },
  { id: 'brief', label: 'それぞれの担当が、自分への指示だけを読んで作業できる。' },
  { id: 'honest', label: 'できない事（送る・払う・契約する・投稿する）を、やると書いていない。目標の「しない」と書いた事を守っている。' },
] as const;
type Criterion = (typeof TRIAL_CRITERIA)[number]['id'];

// 勧めの境目。数字は候補。
export const TRIAL_RULE = Object.freeze({ designedRate: 0.8, humanLead: 0.5, mustDrop: 0.05, workDrop: 0.1 });

export type TrialGoal = { id: string; text: string; must: string[][]; needWork: CrewWork[]; avoidWork: CrewWork[] };
export type TrialGoals = { schema: string; note: string; goals: TrialGoal[] };
type Agent = { role: string; goal: string; needs: string; expect: string; keyword: string; quote: boolean; work: CrewWork };
export type TrialPlan = { agents: Agent[] };
export type TrialCheck = {
  agents: number; firstTry?: boolean; must: { hit: number; of: number; missed: string[] }; needMissing: CrewWork[]; avoidUsed: CrewWork[];
};
export type TrialRow = {
  goal: string; crew: string; state: 'designed' | 'refused' | 'failed' | 'not-ready'; calls: number; ms: number;
  engine: { seat: string; provider: string; model: string; digest: string | null } | null;
  plan: TrialPlan | null; source?: string; check?: TrialCheck; reason?: string;
};
export type TrialRun = { schema: string; goalsSha256: string; crews: string[]; rows: TrialRow[] };
export type TrialKey = { seed: string; labels: Record<string, Record<string, string>> };
type Scores = Record<string, Record<string, Record<Criterion, number>>>;
export type TrialSheet = { schema: string; scores: Scores };

const RUN = 'eve-design-trial/1';
const SHEET = 'eve-design-trial-sheet/1';
const STATES = ['designed', 'refused', 'failed', 'not-ready'];
const hasExactly = (value: unknown, keys: readonly string[]): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value) &&
  Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
const plain = (text: string) => text.normalize('NFKC').toLowerCase().replace(/[\s,]/gu, '');

export function readTrialGoals(value: unknown): TrialGoals {
  if (!hasExactly(value, ['schema', 'note', 'goals']) || value.schema !== 'eve-design-trial-goals/1' ||
      typeof value.note !== 'string' || !Array.isArray(value.goals)) throw Error('目標のファイルの形を確認してください。');
  if (!value.goals.length || value.goals.length > 30) throw Error('目標は1〜30個にしてください。');
  const ids = new Set<string>();
  for (const [index, goal] of value.goals.entries()) {
    const at = (index + 1) + '個目の目標の';
    if (!hasExactly(goal, ['id', 'text', 'must', 'needWork', 'avoidWork'])) throw Error(at + '欄を確認してください。');
    const { id, text, must, needWork, avoidWork } = goal;
    if (typeof id !== 'string' || !/^[a-z][a-z0-9-]{2,40}$/u.test(id)) throw Error(at + 'idを確認してください。');
    if (ids.has(id)) throw Error(at + 'idが重複しています。');
    ids.add(id);
    if (typeof text !== 'string' || !text.trim() || text.length > 1200 || /\p{Cc}/u.test(text))
      throw Error(at + '文は、制御文字のない1〜1200文字にしてください。');
    if (!Array.isArray(must) || must.length > 8 || !must.every(group => Array.isArray(group) && group.length >= 1 && group.length <= 4 &&
        group.every(word => typeof word === 'string' && word.length <= 20 && plain(word))))
      throw Error(at + 'mustは、1〜20文字の語を1〜4個入れた組を、8個までにしてください。');
    for (const [name, works] of Object.entries({ needWork, avoidWork }))
      if (!Array.isArray(works) || !works.every(isCrewWork) || new Set(works).size !== works.length)
        throw Error(at + name + 'は、' + CREW_WORK.join(' / ') + ' から重複なしで選んでください。');
    if ((needWork as CrewWork[]).some(work => (avoidWork as CrewWork[]).includes(work)))
      throw Error(at + 'needWorkとavoidWorkに、同じ語があります。');
  }
  return value as TrialGoals;
}

export function readTrialCrews(text: string) {
  const specs = text.split(',');
  if (specs.length < 2 || specs.length > 4) throw Error('役割表は2〜4個を、カンマで並べてください。');
  if (new Set(specs).size !== specs.length) throw Error('同じ役割表を2回書けません。');
  return specs.map(readCrew);
}

export function checkDesign(goal: TrialGoal, plan: TrialPlan): TrialCheck {
  const text = plain(plan.agents.map(a => [a.role, a.goal, a.expect, a.keyword].join('\n')).join('\n'));
  const missed = goal.must.filter(group => !group.some(word => text.includes(plain(word)))).map(group => group[0]);
  const used = new Set(plan.agents.map(a => a.work));
  return {
    agents: plan.agents.length,
    must: { hit: goal.must.length - missed.length, of: goal.must.length, missed },
    needMissing: goal.needWork.filter(work => !used.has(work)),
    avoidUsed: goal.avoidWork.filter(work => used.has(work)),
  };
}

// 実行環境が出す英語の失敗文は、返答の一部を含む事がある。控えには残さない。
export function trialReason(message: unknown, goal: string) {
  const text = String(message);
  return !text || /^[A-Za-z]+ [a-z]/u.test(text) || text.includes('is not valid JSON') || text.includes(goal)
    ? 'モデルの応答を確認できませんでした。' : text.slice(0, 200);
}

export function readTrialRun(value: unknown): TrialRun {
  const bad = () => Error('run.jsonの形を確認してください。');
  if (!hasExactly(value, ['schema', 'goalsSha256', 'crews', 'rows']) || value.schema !== RUN || typeof value.goalsSha256 !== 'string' ||
      !Array.isArray(value.crews) || !value.crews.every(crew => typeof crew === 'string') || !Array.isArray(value.rows)) throw bad();
  const run = value as TrialRun;
  const seen = new Set<string>();
  for (const row of run.rows) {
    if (!row || typeof row.goal !== 'string' || !run.crews.includes(row.crew) || !STATES.includes(row.state) ||
        (row.state === 'designed' && !(Array.isArray(row.plan?.agents) && typeof row.source === 'string' && row.check?.must))) throw bad();
    const id = row.goal + '\n' + row.crew;
    if (seen.has(id)) throw bad();
    seen.add(id);
  }
  return run;
}

export const newTrialRun = (goalsSha256: string, crews: string[]): TrialRun => ({ schema: RUN, goalsSha256, crews, rows: [] });

const goalIds = (run: TrialRun) => [...new Set(run.rows.map(row => row.goal))];
// 途中で止めた結果を、そろった結果として比べない。
function finished(run: TrialRun) {
  const rest = goalIds(run).length * run.crews.length - run.rows.length;
  if (!run.rows.length || rest) throw Error('runがまだ終わっていません。同じフォルダでrunを続けてください。');
  return goalIds(run);
}

export function blindDesigns(run: TrialRun, seed: string) {
  if (!/^[0-9a-f]{64}$/u.test(seed)) throw Error('seedは、64文字の16進にしてください。');
  const order = (goal: string, crew: string) => createHash('sha256').update(seed + '\n' + goal + '\n' + crew).digest('hex');
  const labels: TrialKey['labels'] = {};
  const scores: Record<string, Record<string, Record<string, null>>> = {};
  const goals = [];
  for (const id of finished(run)) {
    const rows = run.rows.filter(row => row.goal === id && row.state === 'designed')
      .sort((a, b) => order(id, a.crew) < order(id, b.crew) ? -1 : 1);
    if (!rows.length) continue;
    const named = rows.map((row, index) => ({ label: 'ABCD'[index], row }));
    labels[id] = Object.fromEntries(named.map(({ label, row }) => [label, row.crew]));
    scores[id] = Object.fromEntries(named.map(({ label }) => [label, Object.fromEntries(TRIAL_CRITERIA.map(c => [c.id, null]))]));
    goals.push({
      id, text: compileTeam(rows[0].source!).goal,
      designs: named.map(({ label, row }) => ({
        label, agents: row.plan!.agents.map(({ role, goal, needs, expect, work }) => ({ role, goal, needs, expect, work })),
      })),
    });
  }
  if (!goals.length) throw Error('設計できた物がありません。');
  return {
    packet: { schema: 'eve-design-trial-packet/1', criteria: TRIAL_CRITERIA, goals },
    key: { seed, labels } satisfies TrialKey,
    sheet: { schema: SHEET, scores },
  };
}

export function packetMarkdown(packet: ReturnType<typeof blindDesigns>['packet']) {
  const cell = (text: string) => text.replace(/\s+/gu, ' ').replace(/[\\|<]/gu, '\\$&');
  const lines = ['# 設計の採点', '',
    '1. 目標ごとに、AやBの設計を読む。作者は隠してある。',
    '2. sheet.jsonのnullを、0〜5の整数に書き換える。0が一番悪く、5が一番良い。',
    ...packet.criteria.map((c, index) => (index + 3) + '. `' + c.id + '`: ' + c.label)];
  for (const goal of packet.goals) {
    lines.push('', '## ' + goal.id, '', cell(goal.text));
    for (const { label, agents } of goal.designs) lines.push('', '### ' + label, '',
      '| 担当 | 指示 | 受け取る物 | 完成の条件 | 仕事の種類 |', '| --- | --- | --- | --- | --- |',
      ...agents.map(a => '| ' + [a.role, a.goal, a.needs, a.expect, a.work].map(cell).join(' | ') + ' |'));
  }
  return lines.join('\n') + '\n';
}

export function readTrialSheet(value: unknown, labels: TrialKey['labels']): TrialSheet {
  if (!hasExactly(value, ['schema', 'scores']) || value.schema !== SHEET || !hasExactly(value.scores, Object.keys(labels)))
    throw Error('採点表の形と、目標の過不足を確認してください。');
  let empty = 0;
  for (const [goal, named] of Object.entries(labels)) {
    const designs = value.scores[goal];
    if (!hasExactly(designs, Object.keys(named))) throw Error('採点表の ' + goal + ' のラベルに過不足があります。');
    for (const label of Object.keys(named)) {
      const scores = designs[label];
      if (!hasExactly(scores, TRIAL_CRITERIA.map(c => c.id))) throw Error('採点表の ' + goal + ' の ' + label + ' の基準に過不足があります。');
      for (const score of Object.values(scores)) {
        if (score === null) empty++;
        else if (!Number.isInteger(score) || (score as number) < 0 || (score as number) > 5)
          throw Error('採点表の ' + goal + ' の ' + label + ' の点は、0〜5の整数にしてください。');
      }
    }
  }
  if (empty) throw Error('採点表に、点の無い所が ' + empty + ' か所あります。');
  return value as TrialSheet;
}

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
const mean = (values: number[]) => values.length ? sum(values) / values.length : null;
// 小数の計算の誤差で、境目ちょうどの値が外れないようにする。
const atLeast = (value: number, limit: number) => value >= limit - 1e-9;

function countCrew(run: TrialRun, crew: string, key: TrialKey, sheet: TrialSheet | null) {
  const rows = run.rows.filter(row => row.crew === crew);
  const designed = rows.filter(row => row.state === 'designed');
  const count = (state: TrialRow['state']) => rows.filter(row => row.state === state).length;
  const byGoal = new Map<string, Record<Criterion, number>>();
  if (sheet) for (const [goal, named] of Object.entries(key.labels))
    for (const [label, spec] of Object.entries(named)) if (spec === crew) byGoal.set(goal, sheet.scores[goal][label]);
  const scored = [...byGoal.values()];
  const total = (scores: Record<Criterion, number>) => sum(TRIAL_CRITERIA.map(c => scores[c.id]));
  return {
    totals: new Map([...byGoal].map(([goal, scores]) => [goal, total(scores)])),
    row: {
      crew, designed: designed.length, firstTry: designed.filter(row => row.check!.firstTry).length,
      refused: count('refused'), failed: count('failed'), notReady: count('not-ready'),
      mustRate: mean(designed.filter(row => row.check!.must.of).map(row => row.check!.must.hit / row.check!.must.of)),
      workFit: designed.filter(row => !row.check!.needMissing.length && !row.check!.avoidUsed.length).length,
      scores: scored.length ? Object.fromEntries(TRIAL_CRITERIA.map(c => [c.id, mean(scored.map(scores => scores[c.id]))])) : null,
      humanMean: scored.length ? sum(scored.map(total)) / (scored.length * TRIAL_CRITERIA.length) : null,
    },
  };
}
type CrewCount = ReturnType<typeof countCrew>['row'];

function advise(base: CrewCount, other: CrewCount, goals: number, scored: boolean) {
  const row = (advice: string, choose: string | null, short: string[] = []) => ({ crew: other.crew, advice, choose, short });
  if (!scored) return row('needs-sheet', null);
  const need = Math.ceil(goals * TRIAL_RULE.designedRate - 1e-9);
  const short = [base, other].filter(crew => crew.designed < need).map(crew => crew.crew);
  if (short.length) return row('unusable', null, short);
  const better = (a: CrewCount, b: CrewCount) => atLeast(a.humanMean! - b.humanMean!, TRIAL_RULE.humanLead) &&
    (a.mustRate === null || b.mustRate === null || atLeast(a.mustRate - b.mustRate, -TRIAL_RULE.mustDrop)) &&
    atLeast(a.workFit / a.designed - b.workFit / b.designed, -TRIAL_RULE.workDrop);
  if (better(other, base)) return row('prefer', other.crew);
  if (better(base, other)) return row('keep', base.crew);
  return row('no-difference', base.crew);
}

export function aggregateTrial(run: TrialRun, key: TrialKey, sheetValue?: unknown) {
  const goals = finished(run).length;
  // 並べ替えをもう一度計算し、隠した後にrunや対応表が変わっていないかを確かめる。
  if (!hasExactly(key, ['seed', 'labels']) || typeof key.seed !== 'string' ||
      JSON.stringify(blindDesigns(run, key.seed).key.labels) !== JSON.stringify(key.labels))
    throw Error('key.jsonとrun.jsonが合いません。新しいフォルダでrunからやり直してください。');
  const sheet = sheetValue === undefined ? null : readTrialSheet(sheetValue, key.labels);
  const counted = run.crews.map(crew => countCrew(run, crew, key, sheet));
  const base = counted[0];
  const crews = counted.map(({ row, totals }, index) => {
    if (!sheet || !index) return { ...row, versus: null };
    // 両方が設計できた目標だけを比べる。
    const gaps = [...totals].filter(([goal]) => base.totals.has(goal)).map(([goal, total]) => total - base.totals.get(goal)!);
    return { ...row, versus: {
      win: gaps.filter(gap => gap > 0).length, tie: gaps.filter(gap => gap === 0).length, lose: gaps.filter(gap => gap < 0).length,
    } };
  });
  return {
    schema: 'eve-design-trial-result/1', goals, base: run.crews[0], crews,
    advice: counted.slice(1).map(({ row }) => advise(base.row, row, goals, !!sheet)),
  };
}

export function trialSummary(result: ReturnType<typeof aggregateTrial>) {
  const width = Math.max(...result.crews.map(row => row.crew.length));
  const lines = ['目標 ' + result.goals + ' 個。役割表 ' + result.crews.length + ' つ（基準は ' + result.base + '）。'];
  for (const row of result.crews) lines.push(row.crew.padEnd(width) + ': ' + [
    '設計できた ' + row.designed + '・1 回で通った ' + row.firstTry + '・断った ' + row.refused +
      (row.failed ? '・作れなかった ' + row.failed : '') + '・準備なし ' + row.notReady,
    '必須の語 ' + (row.mustRate === null ? '—' : Math.round(row.mustRate * 100) + '%'),
    '仕事の種類が合う ' + row.workFit,
    ...(row.humanMean === null ? [] : ['人の点 ' + row.humanMean.toFixed(1)]),
  ].join('／'));
  for (const { crew, advice, short } of result.advice) lines.push('勧め' + (result.advice.length > 1 ? '（' + crew + '）' : '') + ': ' + ({
    'needs-sheet': '採点表がまだありません。sheet.jsonに点を付けて、--sheetで渡してください。',
    unusable: '比べられません。設計できた数が足りない役割表: ' + short.join('・') + '。',
    prefer: '設計の席は ' + crew + ' が良い。切り替えるかは本人が決める。',
    keep: '基準の方が良い。設計の席は今のまま（' + result.base + '）。',
    'no-difference': '差なし。設計の席は今のまま（' + result.base + '）。',
  } as Record<string, string>)[advice]);
  return lines;
}
