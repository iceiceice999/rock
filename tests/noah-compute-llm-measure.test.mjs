import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  FAKE_ROLES, NOT_MEASURED, accepts, agreement, gradeKnown, judgeChecks, makeSwapped, measure, pairAccepts,
  recheckAnswer, recheckRun, renderTables, speed,
} from '../toolkits/noah-llm-lot-bench/bench.mjs';
import { SOURCE, buildQuestions, loadQuestions } from '../toolkits/noah-llm-lot-bench/build-questions.mjs';
import { llamaServer, verifyFakeModel, verifyModel } from '../toolkits/noah-llm-lot-bench/llama.mjs';
import { DOC, MARKS, currentTables } from '../toolkits/noah-llm-lot-bench/cli.mjs';

const { header: qHeader, questions, sha256: questionsSha256 } = loadQuestions();

// 作り物の小さいモデル。seed が重み、noise が機械ごとの小数のずれ。本物の LLM ではない。
const VOCAB = 64;
const END = 0;
const unit = (...parts) => createHash('sha256').update(JSON.stringify(parts)).digest().readUInt32BE(0) / 2 ** 32;
function toy({ seed = 'weights', noise = 0, machine = 'a' } = {}) {
  const top = (question, prefix) => Array.from({ length: VOCAB }, (_, id) => ({
    id, logprob: -10 * unit(seed, question.id, prefix, id) + noise * unit(machine, question.id, prefix, id),
  })).sort((a, b) => b.logprob - a.logprob).slice(0, 20);
  return {
    vocabSize: VOCAB, endIds: [END], top: async (q, prefix) => top(q, prefix),
    async generate(question) {
      const tokens = [];
      while (tokens.length < Math.min(question.maxTokens, 50)) {
        const [best] = top(question, tokens);
        if (best.id === END) return { tokens, stop: 'eos', text: '' };
        tokens.push(best.id);
      }
      return { tokens, stop: 'limit', text: '' };
    },
  };
}
const small = questions.filter((q) => q.length === 'short');
let clock = 0;
const run = (runner, header = {}) => measure({
  questions: small, questionsSha256, runner, now: () => (clock += 500),
  header: { source: 'synthetic', role: 'honest', machine: '作り物', group: 'linux-cpu', runId: `run-${clock}`, model: { id: 'qwen2.5:1.5b', ggufSha256: 'a' }, ...header },
});
const reference = await run(toy());
const otherMachine = await run(toy({ noise: 0.05, machine: 'b' }));

await test('問いは 200 本。短い問いと長い問いが半分ずつで、材料は公開中の棚の説明だけ', () => {
  assert.equal(questions.length, 200);
  assert.equal(new Set(questions.map((q) => q.id)).size, 200);
  assert.equal(small.length, 100);
  assert.deepEqual([...new Set(questions.map((q) => q.kind))].sort((a, b) => a.localeCompare(b)), ['extract', 'rephrase', 'score']);
  assert.equal(qHeader.source, SOURCE);
  const raw = readFileSync(new URL('../' + SOURCE, import.meta.url), 'utf8');
  // 棚の説明が後で変わっても、測った問いは変えない。同じ版の時だけ、作り直して丸ごと比べる。
  if (createHash('sha256').update(raw).digest('hex') === qHeader.sourceSha256) {
    assert.equal(buildQuestions(raw), readFileSync(new URL('../toolkits/noah-llm-lot-bench/questions.jsonl', import.meta.url), 'utf8'));
  }
  for (const q of questions) {
    assert.ok(Buffer.byteLength(q.prompt) <= 8 * 1024);
    assert.doesNotMatch(q.prompt, /[\w.+-]+@[\w-]+\.|https?:|\bsk-|\bgh[po]_|BEGIN [A-Z ]*KEY|\d{2,4}-\d{2,4}-\d{4}/);
    if (q.kind === 'extract') assert.ok(q.prompt.includes(q.expected));
  }
});

await test('E1: 同じ機械の 2 回は一致し、違う機械の不一致は数に出る', async () => {
  const again = await run(toy());
  assert.deepEqual(agreement(reference, again), { compared: 100, matched: 100, mismatched: [] });
  const other = agreement(reference, otherMachine);
  assert.ok(other.mismatched.length > 0 && other.matched > 0);
  assert.equal(other.matched + other.mismatched.length, 100);
});

await test('E1: 同じ記録・違うモデル・書き換えた記録は比べない', async () => {
  assert.throws(() => agreement(reference, reference), /同じ記録/);
  assert.throws(() => agreement(reference, { ...otherMachine, header: { ...otherMachine.header, model: { id: 'x', ggufSha256: 'b' } } }), /モデル/);
  assert.throws(() => agreement(reference, { ...otherMachine, header: { ...otherMachine.header, questionsSha256: 'x' } }), /条件/);
  assert.throws(() => agreement(reference, { ...otherMachine, header: { ...otherMachine.header, llamaCpp: 'b2' } }), /条件/);
  const edited = structuredClone(otherMachine);
  edited.rows[0].tokens.push(1);
  assert.throws(() => agreement(reference, edited), /ハッシュ/);
});

const fakeRuns = [
  await run(toy({ seed: 'other-model' }), { role: 'fake-other-model', model: { id: 'other', ggufSha256: 'b' } }),
  await run(toy({ noise: 3, machine: 'quant' }), { role: 'fake-other-quant', model: { id: 'quant', ggufSha256: 'c' } }),
  makeSwapped(reference),
];
const scorer = toy();
const check = (claims) => recheckRun({ questions, reference, claims, scorer });
const checks = await Promise.all([otherMachine, ...fakeRuns].map(check));

await test('E2: 植えた偽の答え 3 種類が、検算を通った件数 0。正しい答えの不合格も数える', () => {
  const result = judgeChecks(checks);
  assert.ok(result.width > 0 && result.widthSamples > 0);
  for (const role of FAKE_ROLES) {
    assert.ok(result.fakes[role].tested > 50, role);
    assert.equal(result.fakes[role].passed, 0, role);
  }
  assert.equal(result.honestTested, 50);
  assert.ok(result.honestRejected < 50);
});

await test('E2: 偽の答えが幅の中に入った時は、通った件数として数える（隠さない）', () => {
  const leaky = checks.map((c) => (c.header.role === 'fake-other-quant' ? { ...c, rows: c.rows.map((r) => ({ ...r, same: false, maxMargin: 0 })) } : c));
  assert.equal(judgeChecks(leaky).fakes['fake-other-quant'].passed, 100);
});

await test('E2: 途中で切った答え・範囲の外の番号・終わりの印を混ぜた答えは、どの幅でも落ちる', async () => {
  const row = reference.rows.find((r) => r.stop === 'limit');
  const question = small.find((q) => q.id === row.id);
  const margin = (answer) => recheckAnswer({ question, scorer, answer: { ...row, ...answer } });
  assert.equal(await margin({}), 0);
  for (const answer of [
    { tokens: row.tokens.slice(0, 10) }, { tokens: [] }, { tokens: [...row.tokens, 1] },
    { tokens: row.tokens.with(3, VOCAB) }, { tokens: row.tokens.with(3, -1) }, { tokens: row.tokens.with(3, END) }, { stop: 'word' },
  ]) assert.equal(accepts({ maxMargin: await margin(answer) }, Infinity), false);
  const cut = await margin({ tokens: row.tokens.slice(0, 10), stop: 'eos' });
  assert.ok(cut === null || cut > judgeChecks(checks).width);
  await assert.rejects(recheckAnswer({ question, answer: row, scorer: { ...scorer, top: async () => [] } }), /検算の数/);
});

await test('方法 A: 本物と偽の組は通らない。ただし、同じ偽の 2 台は通るので、A だけでは足りない', () => {
  const honest = new Map(reference.rows.map((r) => [r.id, r]));
  for (const fake of fakeRuns) {
    const different = fake.rows.filter((r) => r.tokensSha256 !== honest.get(r.id).tokensSha256);
    assert.ok(different.length > 50);
    assert.equal(different.filter((r) => pairAccepts(r, honest.get(r.id))).length, 0);
  }
  assert.equal(pairAccepts(undefined, reference.rows[0]), false);
  const [bad] = fakeRuns[0].rows;
  assert.equal(pairAccepts(bad, { ...bad }), true);
});

await test('方法 C: 抜き出しと採点は決まった正解と比べる。言い換えは合格にしない', () => {
  for (const q of small) {
    assert.equal(gradeKnown(q, `<think>\n\n</think>\n\n${q.expected}\n`), true);
    assert.equal(gradeKnown(q, `${q.expected}たぶん`), false);
    assert.equal(gradeKnown(q, ''), false);
  }
  assert.equal(gradeKnown(questions.find((q) => q.kind === 'rephrase'), '何でも'), null);
});

await test('E3: 速さは時計から出す。電力は電力計の数がある時だけ', () => {
  const tokens = reference.rows.reduce((n, r) => n + r.tokens.length, 0);
  assert.deepEqual(speed(reference), { tokensPerSecond: tokens / 50, medianSeconds: 0.5, maxSeconds: 0.5, whPerLot: null });
  const withHeader = (h) => speed({ ...reference, header: { ...reference.header, ...h } }).whPerLot;
  assert.equal(withHeader({ powerWh: 10 }), null);
  assert.equal(withHeader({ powerWh: 10, meter: '電力計' }), 0.1);
});

const cells = (text) => text.split('\n').filter((l) => l.startsWith('|') && !l.startsWith('| ---')).map((l) => l.slice(2, -2).split(' | '));
await test('表: 記録が無い所は、全部「測っていない」。数字を 1 つも書かない', () => {
  const rows = cells(renderTables({ questions, questionsSha256 }));
  // 最初に測るモデルは Qwen（R-noah-compute-pool-08）。
  assert.match(renderTables({ questions, questionsSha256 }).split('\n').find((line) => line.includes('測っていない')), /\| qwen/);
  const data = rows.filter((r) => r[0].startsWith('qwen') || r[1].startsWith('qwen'));
  assert.equal(data.length, 8 + 2 + 7 + 6);
  for (const r of data) {
    const values = r.slice(r[0].startsWith('qwen') ? 1 : 2);
    assert.ok(values.length && values.every((c) => c === NOT_MEASURED), r.join(' | '));
  }
});

await test('表: 測った所だけ数が入る。作り物・二重の記録・違う問いは断る', () => {
  const device = (r) => ({ ...r, header: { ...r.header, source: 'device' } });
  assert.throws(() => renderTables({ runs: [reference], questions, questionsSha256 }), /作り物/);
  assert.throws(() => renderTables({ checks, questions, questionsSha256 }), /作り物/);
  const runs = [device(reference), device(otherMachine)];
  assert.throws(() => renderTables({ runs: [runs[0], runs[0]], questions, questionsSha256 }), /2 回/);
  assert.throws(() => renderTables({ runs, questions, questionsSha256: 'x' }), /問いのファイル/);
  const text = renderTables({ runs, checks: checks.map(device), questions, questionsSha256 });
  assert.match(text, /\| Linux の CPU（作り物）と Linux の CPU（作り物） \| qwen2\.5:1\.5b \| \d+ \/ 100 本（[\d.]+%） \| 100 \/ 200 本 \|/);
  assert.match(text, /\| qwen2\.5:1\.5b \| 0\.\d{4}（不一致の例 \d+ 件から）/);
  assert.match(text, /\| Mac の GPU と Mac の GPU \| qwen2\.5:1\.5b \| 測っていない/);
  assert.match(text, /\| qwen3:4b \| 測っていない \| 測っていない/);
  // 本物の検算が無い時は、幅を決められない。偽の答えの数も出さない。
  assert.equal(judgeChecks(checks.slice(1)), null);
});

await test('結果の文書の表は、results/ の記録から作った物と同じ', () => {
  const doc = readFileSync(DOC, 'utf8');
  assert.equal(doc.split(MARKS[0])[1].split(MARKS[1])[0].trim(), currentTables().trim());
  assert.match(doc, /「みんなの計算だけで開発できる」とは書きません/);
});

await test('モデル: ハッシュが合わない物・無検閲の物・決めていない物は止まる', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'llm-lot-'));
  t.after(() => rmSync(dir, { recursive: true }));
  const gguf = join(dir, 'weights.gguf');
  const manifest = join(dir, 'manifest.json');
  writeFileSync(gguf, '重みの代わり');
  writeFileSync(manifest, '{"layers":[]}');
  await assert.rejects(verifyModel({ id: 'qwen2.5:1.5b', manifestPath: manifest, ggufPath: gguf }), /一覧と合いません/);
  await assert.rejects(verifyModel({ id: 'huihui-qwen3-4b-2507-abliterated:q4km-instruct-v1', manifestPath: manifest, ggufPath: gguf }), /無検閲/);
  await assert.rejects(verifyModel({ id: 'qwen3:4b', manifestPath: manifest, ggufPath: '/models/x-abliterated.gguf' }), /無検閲/);
  await assert.rejects(verifyModel({ id: 'llama3', manifestPath: manifest, ggufPath: gguf }), /決めた 2 つ/);
  await assert.rejects(verifyFakeModel({ id: 'qwen2.5:1.5b-q8', ggufPath: gguf, expectedSha256: 'x' }), /合いません/);
});

await test('llama.cpp の役: 手元だけを呼び、違うモデルと同時 2 つを断る', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'llm-lot-'));
  t.after(() => rmSync(dir, { recursive: true }));
  const gguf = join(dir, 'weights.gguf');
  writeFileSync(gguf, 'x');
  const seen = [];
  const fetcher = (props = {}) => async (url, init) => {
    const body = init.body && JSON.parse(init.body);
    seen.push([url.pathname, body]);
    const reply = {
      '/props': { model_path: gguf, build_info: 'b1', total_slots: 1, eos_token: '<end>', ...props },
      '/v1/models': { data: [{ meta: { n_vocab: 100 } }] },
      '/apply-template': { prompt: 'P' },
      '/tokenize': { tokens: body?.content === '<end>' ? [9] : [1, 2] },
      '/completion': body?.n_probs
        ? { completion_probabilities: [{ top_logprobs: [{ id: 5, logprob: -0.1, token: 'x' }] }] }
        : { tokens: [5, 6, 9], stop_type: 'eos', content: 'はい' },
    }[url.pathname];
    return { ok: true, json: async () => reply };
  };
  await assert.rejects(llamaServer({ origin: 'https://example.com', ggufPath: gguf, fetcher: fetcher() }), /手元/);
  assert.equal(seen.length, 0);
  await assert.rejects(llamaServer({ ggufPath: gguf, fetcher: fetcher({ model_path: dir }) }), /違うモデル/);
  await assert.rejects(llamaServer({ ggufPath: gguf, fetcher: fetcher({ total_slots: 2 }) }), /同時に 1 つ/);
  const llama = await llamaServer({ ggufPath: gguf, fetcher: fetcher() });
  const runner = llama.forModel('qwen2.5:1.5b');
  assert.deepEqual(await runner.generate(small[0]), { tokens: [5, 6], stop: 'eos', text: 'はい' });
  const sent = seen.at(-1)[1];
  assert.deepEqual([sent.temperature, sent.seed, sent.cache_prompt, sent.n_predict], [0, 182, false, small[0].maxTokens]);
  assert.deepEqual(await runner.top(small[0], [5]), [{ id: 5, logprob: -0.1 }]);
  assert.deepEqual(seen.at(-1)[1].prompt, [1, 2, 5]);
});
