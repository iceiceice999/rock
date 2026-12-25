// 端末の LLM の答えを比べる計算（E1 一致・E2 検算・E3 速さ）。作業票 182。
// モデルを動かす役（runner）と、検算する役（scorer）は外から渡す。ここは通信もファイルの読み書きもしない。
// ここで合格しても、本人の承認・仕事の合格・実機の合格にはならない（AGENTS.md §7）。
import { createHash } from 'node:crypto';

export const SETTINGS = Object.freeze({ temperature: 0, seed: 182, parallel: 1 });
export const BENCH_MODELS = Object.freeze(['qwen2.5:1.5b', 'qwen3:4b']);
export const FAKE_ROLES = Object.freeze(['fake-other-model', 'fake-other-quant', 'fake-swapped']);
export const GROUPS = Object.freeze({ 'linux-cpu': 'Linux の CPU', 'mac-cpu': 'Mac の CPU', 'mac-gpu': 'Mac の GPU', android: 'Android の実機' });
export const NOT_MEASURED = '測っていない';

export const tokensSha256 = (tokens) => createHash('sha256').update(JSON.stringify(tokens)).digest('hex');
const byId = (rows) => new Map(rows.map((r) => [r.id, r]));

/** 問いを 1 つずつ動かし、測った記録を返す。並べて動かさない。 */
export async function measure({ questions, questionsSha256, header, runner, now = () => performance.now() }) {
  const rows = [];
  for (const question of questions) {
    const start = now();
    const { tokens, stop, text = '' } = await runner.generate(question);
    const ms = now() - start;
    if (!Array.isArray(tokens) || !tokens.every((t) => Number.isSafeInteger(t) && t >= 0)) throw new Error(`${question.id}: トークンの番号の列が読めません。`);
    if (!['eos', 'limit'].includes(stop)) throw new Error(`${question.id}: 答えの終わり方が分かりません。`);
    rows.push({ id: question.id, tokens, tokensSha256: tokensSha256(tokens), stop, ms, text });
  }
  return { header: { schema: 'noah-llm-lot-run/1', questionsSha256, settings: SETTINGS, ...header }, rows };
}

export function checkRun(run) {
  if (run.header?.schema !== 'noah-llm-lot-run/1') throw new Error('測った記録ではありません。');
  const seen = new Set();
  for (const row of run.rows) {
    if (seen.has(row.id)) throw new Error(`${row.id}: 同じ問いが 2 回あります。`);
    seen.add(row.id);
    if (tokensSha256(row.tokens) !== row.tokensSha256) throw new Error(`${row.id}: ハッシュが合いません。`);
  }
  return run;
}

/** 方法 A。2 台の答えが、トークンの列と終わり方まで同じ時だけ通す。 */
export const pairAccepts = (a, b) => Boolean(a && b) && a.stop === b.stop && tokensSha256(a.tokens) === tokensSha256(b.tokens);

/** E1。2 つの記録で、トークンの列が全部一致した問いの数。 */
export function agreement(a, b) {
  checkRun(a); checkRun(b);
  if (a.header.runId === b.header.runId) throw new Error('同じ記録どうしは比べられません。');
  for (const key of ['questionsSha256', 'settings', 'llamaCpp']) {
    if (JSON.stringify(a.header[key]) !== JSON.stringify(b.header[key])) throw new Error(`条件が違います: ${key}`);
  }
  if (a.header.model.ggufSha256 !== b.header.model.ggufSha256) throw new Error('モデルのファイルが違います。');
  const other = byId(b.rows);
  const both = a.rows.filter((r) => other.has(r.id));
  const mismatched = both.filter((r) => !pairAccepts(r, other.get(r.id))).map((r) => r.id);
  return { compared: both.length, matched: both.length - mismatched.length, mismatched };
}

/** 方法 C。答えが決まっている問いだけ採点する。言い換えは null（この物差しでは決められない）。 */
export function gradeKnown(question, text) {
  if (question.expected === null) return null;
  return text.replace(/<think>[\s\S]*?<\/think>/g, '').trim() === question.expected;
}

/**
 * 方法 B。返ってきた列を検算する機械で流し、各位置で「1 位との差」を見る。
 * 返すのは一番大きい差。候補の外・使えない番号・長さの誤りは null（どの幅でも落ちる）。
 */
export async function recheckAnswer({ question, answer, scorer }) {
  const { tokens, stop } = answer;
  if (stop === 'limit' ? tokens.length !== question.maxTokens : stop !== 'eos' || tokens.length > question.maxTokens) return null;
  if (!tokens.every((t) => Number.isSafeInteger(t) && t >= 0 && t < scorer.vocabSize)) return null;
  let worst = 0;
  const positions = stop === 'eos' ? tokens.length + 1 : tokens.length;
  for (let i = 0; i < positions; i += 1) {
    const top = await scorer.top(question, tokens.slice(0, i));
    if (!top.length || !top.every((t) => Number.isFinite(t.logprob))) throw new Error(`${question.id}: 検算の数が読めません。`);
    const best = Math.max(...top.map((t) => t.logprob));
    // 答えの途中に終わりの印が入った列も、終わりの前で切った列も通さない。
    const atEnd = i === tokens.length;
    if (!atEnd && scorer.endIds.includes(tokens[i])) return null;
    const chosen = top.filter((t) => (atEnd ? scorer.endIds.includes(t.id) : t.id === tokens[i]));
    if (!chosen.length) return null;
    worst = Math.max(worst, best - Math.max(...chosen.map((t) => t.logprob)));
  }
  return worst;
}

/** 記録を丸ごと検算する。reference は、検算する機械が自分で出した答え。 */
export async function recheckRun({ questions, reference, claims, scorer }) {
  checkRun(reference); checkRun(claims);
  if (reference.header.role !== 'honest') throw new Error('比べる元は、本物の答えだけです。');
  if (reference.header.questionsSha256 !== claims.header.questionsSha256) throw new Error('問いのファイルが違います。');
  if (claims.header.role === 'honest' && claims.header.model.ggufSha256 !== reference.header.model.ggufSha256) throw new Error('モデルのファイルが違います。');
  const q = byId(questions);
  const own = byId(reference.rows);
  const rows = [];
  for (const answer of claims.rows) {
    if (!q.has(answer.id) || !own.has(answer.id)) throw new Error(`${answer.id}: 比べる元の答えがありません。`);
    rows.push({ id: answer.id, same: pairAccepts(answer, own.get(answer.id)), maxMargin: await recheckAnswer({ question: q.get(answer.id), answer, scorer }) });
  }
  const { source, role, machine, group, runId } = claims.header;
  return {
    header: { schema: 'noah-llm-lot-check/1', modelId: reference.header.model.id, questionsSha256: claims.header.questionsSha256, role, machine, group, runId, checker: reference.header.machine, source: source === 'device' && reference.header.source === 'device' ? 'device' : 'synthetic' },
    rows,
  };
}

/** 偽の答えの 3 つ目。答えの中ほどを、ほかの問いの答えと差し替える。差し替わらない時は飛ばす。 */
export function makeSwapped(run) {
  const rows = [];
  run.rows.forEach((row, i) => {
    const from = Math.floor(row.tokens.length / 3);
    const size = Math.max(1, Math.ceil(row.tokens.length / 3));
    for (let step = 1; step < run.rows.length; step += 1) {
      const part = run.rows[(i + step) % run.rows.length].tokens.slice(0, size);
      if (part.length !== size) continue;
      const tokens = [...row.tokens.slice(0, from), ...part, ...row.tokens.slice(from + size)];
      if (tokensSha256(tokens) === row.tokensSha256) continue;
      rows.push({ ...row, tokens, tokensSha256: tokensSha256(tokens), text: '' });
      break;
    }
  });
  return { header: { ...run.header, role: 'fake-swapped', runId: `${run.header.runId}-swapped` }, rows };
}

const forWidth = (id) => Number(id.split('-').at(-1)) % 2 === 0;
export const accepts = (row, width) => row.maxMargin !== null && row.maxMargin <= width;

/** E2。幅は、番号が偶数の問いの「本物なのに不一致だった例」の一番大きい差。落ちた割合は、奇数の問いで数える。 */
export function judgeChecks(checks) {
  const rows = (role) => checks.filter((c) => c.header.role === role).flatMap((c) => c.rows);
  const honest = rows('honest');
  const samples = honest.filter((r) => forWidth(r.id) && !r.same && r.maxMargin !== null);
  const tested = honest.filter((r) => !forWidth(r.id));
  if (!tested.length || !honest.some((r) => forWidth(r.id))) return null;
  const width = Math.max(0, ...samples.map((r) => r.maxMargin));
  const fakes = Object.fromEntries(FAKE_ROLES.map((role) => {
    const all = rows(role);
    const different = all.filter((r) => !r.same);
    return [role, all.length ? { tested: different.length, passed: different.filter((r) => accepts(r, width)).length, same: all.length - different.length } : null];
  }));
  return { width, widthSamples: samples.length, honestTested: tested.length, honestRejected: tested.filter((r) => !accepts(r, width)).length, fakes };
}

const median = (list) => { const s = [...list].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
/** E3。電力は、電力計で測った数（powerWh と meter）がある時だけ。 */
export function speed(run) {
  checkRun(run);
  const ms = run.rows.reduce((n, r) => n + r.ms, 0);
  if (!run.rows.length || !(ms > 0)) return null;
  const { powerWh, meter } = run.header;
  return {
    tokensPerSecond: run.rows.reduce((n, r) => n + r.tokens.length, 0) / (ms / 1000),
    medianSeconds: median(run.rows.map((r) => r.ms)) / 1000,
    maxSeconds: Math.max(...run.rows.map((r) => r.ms)) / 1000,
    whPerLot: meter && Number.isFinite(powerWh) && powerWh > 0 ? powerWh / run.rows.length : null,
  };
}

const PAIRS = [
  ['linux-cpu', 'linux-cpu', BENCH_MODELS], ['mac-gpu', 'mac-gpu', BENCH_MODELS], ['mac-cpu', 'linux-cpu', BENCH_MODELS],
  ['android', 'android', ['qwen2.5:1.5b']], ['android', 'linux-cpu', ['qwen2.5:1.5b']],
];
const KINDS = { rephrase: '説明の言い換え', score: '決まった物差しの採点', extract: '公開の文からの抜き出し' };
const table = (head, rows) => [head, head.map(() => '---'), ...rows].map((r) => `| ${r.map((c) => String(c).replaceAll('|', '／')).join(' | ')} |`).join('\n');
const fixed = (n, d = 2) => n.toFixed(d);
const part = (n, d) => `${n} / ${d} 本（${fixed((n / d) * 100, 1)}%）`;

/** 記録から E1〜E3 の表を作る。記録が無い所は「測っていない」。作り物の答えは、結果の表に入れない。 */
export function renderTables({ runs = [], checks = [], questions, questionsSha256 }) {
  for (const x of [...runs, ...checks]) {
    if (x.header.source !== 'device') throw new Error('作り物の答えは、結果の表に入れられません。');
    if (x.header.questionsSha256 !== questionsSha256) throw new Error('問いのファイルが違います。');
  }
  if (new Set(runs.map((r) => r.header.runId)).size !== runs.length) throw new Error('同じ記録が 2 回あります。');
  const honest = runs.filter((r) => r.header.role === 'honest');
  const of = (group, model) => honest.filter((r) => r.header.group === group && r.header.model.id === model);

  const e1 = PAIRS.flatMap(([a, b, models]) => models.flatMap((model) => {
    const left = of(a, model);
    const right = a === b ? left : of(b, model);
    const pairs = left.flatMap((x, i) => (a === b ? right.slice(i + 1) : right).map((y) => [x, y]));
    const measured = pairs.flatMap(([x, y]) => {
      const r = agreement(x, y);
      return r.compared ? [[`${GROUPS[a]}（${x.header.machine}）と ${GROUPS[b]}（${y.header.machine}）`, model, part(r.matched, r.compared), `${r.compared} / ${questions.length} 本`]] : [];
    });
    return measured.length ? measured : [[`${GROUPS[a]} と ${GROUPS[b]}`, model, NOT_MEASURED, NOT_MEASURED]];
  }));

  const e2 = BENCH_MODELS.map((model) => {
    const r = judgeChecks(checks.filter((c) => c.header.modelId === model));
    if (!r) return [model, ...Array(5).fill(NOT_MEASURED)];
    const fake = (f) => (f?.tested ? `${f.passed} / ${f.tested} 件（本物と同じ答え ${f.same} 件は除く）` : NOT_MEASURED);
    return [model, `${fixed(r.width, 4)}（不一致の例 ${r.widthSamples} 件から）`, part(r.honestRejected, r.honestTested), ...FAKE_ROLES.map((role) => fake(r.fakes[role]))];
  });

  const e3 = Object.keys(GROUPS).flatMap((group) => (group === 'android' ? ['qwen2.5:1.5b'] : BENCH_MODELS).flatMap((model) => {
    const measured = of(group, model).flatMap((run) => {
      const s = speed(run);
      return s ? [[`${GROUPS[group]}（${run.header.machine}）`, model, fixed(s.tokensPerSecond), fixed(s.medianSeconds), fixed(s.maxSeconds), s.whPerLot === null ? NOT_MEASURED : `${fixed(s.whPerLot, 4)}（${run.header.meter}）`]] : [];
    });
    return measured.length ? measured : [[GROUPS[group], model, ...Array(4).fill(NOT_MEASURED)]];
  }));

  const kinds = Object.entries(KINDS).flatMap(([kind, label]) => BENCH_MODELS.map((model) => {
    const q = byId(questions.filter((x) => x.kind === kind));
    const answers = honest.filter((r) => r.header.model.id === model).flatMap((r) => r.rows).filter((r) => q.has(r.id));
    if (!answers.length) return [label, model, NOT_MEASURED];
    if (kind === 'rephrase') return [label, model, '答えはある。正解が 1 つに決まらないので、人が読んで決める'];
    return [label, model, part(answers.filter((r) => gradeKnown(q.get(r.id), r.text)).length, answers.length)];
  }));

  return [
    '### E1 — 2 つの機械の答えが、全部一致した割合', table(['機械の組', 'モデル', '一致した問い', '比べた問い'], e1),
    '### E2 — 検算で、偽の答えが通った件数', table(['モデル', '通す幅（1 位との差）', '正しい答えが落ちた割合', '偽の答え 1: 別のモデル', '偽の答え 2: 別の量子化', '偽の答え 3: 途中の差し替え'], e2),
    '### E3 — 速さと電力', table(['機械', 'モデル', '1 秒のトークン数', '1 ロットの秒（真ん中）', '1 ロットの秒（最大）', '1 ロットの電力（Wh）'], e3),
    '### 小さい問いの種類ごとの正解', table(['問いの種類', 'モデル', '正解した問い'], kinds),
  ].join('\n\n') + '\n';
}
