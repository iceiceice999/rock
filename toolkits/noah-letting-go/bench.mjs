#!/usr/bin/env node
/**
 * The evaluation set (eval/cases.json): 20 made-up Japanese examples (候補) run
 * through the real flow (fixed rules -> model -> split), to compare the models
 * on this PC before one becomes the default (W-noah-letting-go-4). Real numbers
 * are taken on a Mac with real models; the tests use a fake one.
 *
 *   node bench.mjs                 compare every candidate that is installed here
 *   node bench.mjs <名前> <名前>    compare these (a large one only when it is named)
 *
 * It downloads nothing. The table is printed and kept in one place
 * (~/.noah-letting-go/model-bench.json), which model.mjs chooseModel reads.
 *
 * The second look of the real flow is left out: the examples are short
 * texts with no picture, so a second ask would see the same words.
 */
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { pathToFileURL } from 'node:url';
import { CATEGORIES, JUDGE_VERSION, normaliseProfile } from './record.mjs';
import { makeItem, signalsFor } from './judge.mjs';
import { BENCH_FILE, BENCH_SCHEMA, askQuestions, memoryGB, modelClient, modelMemoryGB, modelsForThisPC, ollamaStatus, readBench } from './model.mjs';
import { ensureState, stateDirectory, writePrivate } from './state.mjs';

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
      noAnswer: needsModel && (!answer || Boolean(answer.error)),
    };
    results.push(result);
    onCase?.(result);
  }
  const timed = results.filter((result) => result.seconds !== null);
  const withExpect = results.filter((result) => result.expect.length);
  const summary = {
    model: client?.spec ?? null,
    cases: results.length,
    hits: results.filter((result) => result.matched && !result.letGoError).length,
    asked: timed.length,
    noAnswer: results.filter((result) => result.noAnswer).length,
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

/** Keeps one model's numbers beside the others. Numbers from another set of examples or other questions are dropped. */
async function saveRow(row, { dir, caseSet, now }) {
  const before = await readBench({ dir });
  const rows = before?.caseSet === caseSet ? before.rows.filter((known) => known.tag !== row.tag) : [];
  rows.push(row);
  await ensureState(dir);
  await writePrivate(join(dir, BENCH_FILE), { schema: BENCH_SCHEMA, judgeVersion: JUDGE_VERSION, caseSet, at: now.toISOString(), rows });
  return rows;
}

/**
 * Compares the models on this PC, one after another, and keeps each result when
 * that model is done. Without `tags`: the installed candidates of 7B and over that
 * fit this PC, or the small ones when this PC can run no other.
 * `waiting` are candidates that are not installed, with their size; nothing is downloaded.
 */
export async function compareModels({ data, tags = [], env = process.env, fetchImpl = fetch, dir = stateDirectory(env), totalGB = memoryGB(), clock, now = new Date(), onModel, onCase } = {}) {
  const stopped = { status: 'ollama-not-running', message: 'この Mac の AI を起動してください' };
  const status = await ollamaStatus({ env, fetchImpl });
  if (!status.running) return { ...stopped, rows: [], skipped: [], waiting: [] };
  const { enough, small } = modelsForThisPC({ totalGB });
  const pool = enough.length ? enough : small;
  const waiting = pool.filter((model) => !status.installed.includes(model.tag)).map(({ tag, sizeGB }) => ({ tag, sizeGB }));
  const targets = tags.length ? tags.map((tag) => tag.replace(/^ollama:/, '')) : pool.map((model) => model.tag).filter((tag) => status.installed.includes(tag));
  const caseSet = createHash('sha256').update(JSON.stringify(data)).digest('hex').slice(0, 16);
  const rows = [];
  const skipped = [];
  for (const tag of targets) {
    onModel?.(tag);
    let result;
    try {
      const client = await modelClient(`ollama:${tag}`, { env, fetchImpl });
      result = await runBench({ data, client, onCase, ...(clock ? { clock } : {}) });
    } catch (error) {
      if (error?.code === 'OLLAMA_NOT_RUNNING') return { ...stopped, rows, skipped, waiting };
      skipped.push({ tag, reason: error?.code === 'MODEL_MISSING' ? 'この Mac に入っていません' : error?.code === 'MODEL_NOT_LOCAL' ? 'クラウドで動く物なので使いません' : String(error?.message ?? error).slice(0, 80) });
      continue;
    }
    // An AI that stopped on the way would look like a weak model, so nothing is kept.
    if (!(await ollamaStatus({ env, fetchImpl })).running) return { ...stopped, rows, skipped, waiting };
    if (result.asked > 0 && result.noAnswer === result.asked) {
      skipped.push({ tag, reason: '1 件も答えませんでした' });
      continue;
    }
    const row = { tag, hits: result.hits, cases: result.cases, letGoErrors: result.letGoErrors, averageSeconds: result.averageSeconds, memoryGB: await modelMemoryGB(tag, { env, fetchImpl }) };
    rows.push(row);
    await saveRow(row, { dir, caseSet, now });
  }
  return { status: rows.length ? 'compared' : 'nothing-compared', message: rows.length ? null : '比べられるモデルが、この Mac に入っていません', rows, skipped, waiting };
}

/** The comparison as a Markdown table, the most right first. */
export function benchTable(rows) {
  return [
    '| モデル | 当たった数 | 1 件の速さ | 要るメモリー |',
    '| --- | --- | --- | --- |',
    ...[...rows]
      .sort((a, b) => b.hits - a.hits || a.letGoErrors - b.letGoErrors)
      .map((row) => `| ${row.tag} | ${row.hits} / ${row.cases} | ${row.averageSeconds === null ? '—' : `${row.averageSeconds.toFixed(1)} 秒`} | ${row.memoryGB === null ? '—' : `${row.memoryGB} GB`} |`),
  ].join('\n');
}

/** What the terminal shows: the table, then what the table cannot say. */
export function compareText(result) {
  return [
    ...(result.rows.length ? [benchTable(result.rows), ''] : []),
    ...(result.message ? [`${result.message}。`] : []),
    ...result.rows.filter((row) => row.letGoErrors > 0).map((row) => `残す物を「手放す」と間違えた: ${row.tag} ${row.letGoErrors} 件`),
    ...result.skipped.map((entry) => `比べなかった: ${entry.tag}（${entry.reason}）`),
    ...result.waiting.map((entry) => `まだ入っていない: ${entry.tag}（約 ${entry.sizeGB} GB）。入れる時は「ollama pull ${entry.tag}」`),
  ].join('\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = await compareModels({
    data: await loadCases(),
    tags: process.argv.slice(2),
    onModel: (tag) => process.stderr.write(`${tag} を測っています。\n`),
    onCase: (row) => process.stderr.write(`  ${row.id}: ${row.category}${row.seconds === null ? '' : `（${row.seconds.toFixed(1)} 秒）`}\n`),
  });
  process.stdout.write(`${compareText(result)}\n`);
  if (result.status !== 'compared') process.exitCode = 1;
}
