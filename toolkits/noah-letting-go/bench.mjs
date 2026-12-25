/**
 * The evaluation set (eval/cases.json): 40 made-up Japanese examples run
 * through the real flow (fixed rules -> model -> split), to measure a model
 * before it is trusted (codex/tasks/277 C). Real numbers are taken on a Mac
 * with a real model (task 278); here the tests use a fake model.
 *
 * The second look of the real flow is left out: the examples are short
 * texts with no picture, so a second ask would see the same words.
 */
import { readFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import { CATEGORIES, normaliseProfile } from './record.mjs';
import { makeItem, signalsFor } from './judge.mjs';
import { askQuestions } from './model.mjs';

/** Pass lines (candidates): no wrong 手放す, 迷う at most 35%, agreement at least 80%. */
export const BENCH_LINES = Object.freeze({ letGoErrors: 0, unsureRate: 0.35, matchRate: 0.8 });

export async function loadCases(path = new URL('./eval/cases.json', import.meta.url)) {
  return JSON.parse(await readFile(path, 'utf8'));
}

/**
 * @param {object} input
 * @param {object} input.data  the parsed eval/cases.json
 * @param {object|null} input.client  a model client (model.mjs), or null for fixed rules only
 */
export async function runBench({ data, client, clock = () => performance.now(), onCase } = {}) {
  const today = data.today;
  const results = [];
  for (const example of data.cases) {
    const name = example.rel.split('/').pop();
    const file = { path: `/eval/${example.rel}`, root: '/eval', rel: example.rel, name, size: Buffer.byteLength(example.text), mtimeMs: 0, modifiedAt: `${today}T00:00:00.000Z`, cloudOnly: false };
    const excerpt = { kind: 'text', text: example.text, readable: example.text.trim().length > 0, method: 'eval' };
    const signals = signalsFor(file, excerpt, today);
    const subject = { ...file, facts: {}, excerpt, signals, siblings: [] };
    const card = normaliseProfile({ ...data.profile, ...example.card });
    const needsModel = Boolean(client) && excerpt.readable && !signals.protectWords.length && !signals.reobtainableType;
    const started = clock();
    const answer = needsModel ? await askQuestions(client, subject, card, today, { decisions: [] }) : null;
    const seconds = needsModel ? (clock() - started) / 1000 : null;
    const item = makeItem(subject, { answer: answer && !answer.error ? answer : null, needsModel, client, malformed: needsModel && answer === null });
    const result = {
      id: example.id,
      category: item.category,
      basis: item.basis,
      what: item.what,
      expect: example.expect ?? [],
      never: example.never ?? [],
      matched: (example.expect ?? []).includes(item.category),
      letGoError: (example.never ?? []).includes(CATEGORIES.letGo) && item.category === CATEGORIES.letGo,
      seconds,
    };
    results.push(result);
    onCase?.(result);
  }
  const timed = results.filter((result) => result.seconds !== null);
  const withExpect = results.filter((result) => result.expect.length);
  const summary = {
    model: client?.spec ?? null,
    cases: results.length,
    letGoErrors: results.filter((result) => result.letGoError).length,
    unsureRate: results.filter((result) => result.category === CATEGORIES.unsure).length / Math.max(1, results.length),
    matchRate: withExpect.filter((result) => result.matched).length / Math.max(1, withExpect.length),
    averageSeconds: timed.length ? timed.reduce((sum, result) => sum + result.seconds, 0) / timed.length : null,
  };
  summary.passed = summary.letGoErrors <= BENCH_LINES.letGoErrors && summary.unsureRate <= BENCH_LINES.unsureRate && summary.matchRate >= BENCH_LINES.matchRate;
  return { ...summary, results };
}

/** The numbers as Japanese lines, for the terminal and for task 278. */
export function benchText(result) {
  const percent = (value) => `${Math.round(value * 100)}%`;
  return [
    `モデル: ${result.model ?? 'なし（決まった処理だけ）'}（${result.cases} 件）`,
    `手放すの誤り: ${result.letGoErrors} 件（合格の線: ${BENCH_LINES.letGoErrors} 件）`,
    `迷うの割合: ${percent(result.unsureRate)}（合格の線: ${percent(BENCH_LINES.unsureRate)} 以下）`,
    `期待との一致: ${percent(result.matchRate)}（合格の線: ${percent(BENCH_LINES.matchRate)} 以上）`,
    `1 件の平均: ${result.averageSeconds === null ? '—' : `${result.averageSeconds.toFixed(1)} 秒`}`,
    `判定: ${result.passed ? '合格' : '不合格'}`,
    ...result.results.filter((row) => !row.matched || row.letGoError).map((row) => `  違った: ${row.id} → ${row.category}（${row.basis}）${row.what ? `「${row.what}」` : ''} 期待 ${row.expect.join('|')}`),
  ].join('\n');
}
