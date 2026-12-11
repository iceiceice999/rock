// Eve のモデルの棚の例題と測定（task 249）。作業票 codex/tasks/249-eve-shelf-wiring.md の 10 章 X1〜X8。
// 設計: docs/noah/model-shelf-wiring-20261211.md の 3 章。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  readShelfExamSet, shelfExamMessages, scoreShelfExamItem, buildShelfExamRecord, readShelfExamRecord, runShelfExam,
} from '../lib/eve-shelf-exam.ts';
import { personalWorkPrompt } from '../lib/noah-personal-agents.ts';
import { NOAH_CLOUD_MODEL } from '../lib/noah-cloud-contract.ts';
import { NoahAgentError } from '../lib/noah-agent-upload.ts';

const raw = () => JSON.parse(readFileSync(new URL('../data/eve-shelf-exams/extract-v1.json', import.meta.url), 'utf8'));
const SHA = 'a'.repeat(64);
const fails = (value, pattern) => assert.throws(() => readShelfExamSet(value), (error) => error instanceof NoahAgentError && (!pattern || pattern.test(error.message)));
const edit = (fn) => { const value = raw(); fn(value); return value; };
const allIds = (set) => set.designs.flatMap((d) => d.items.map((i) => i.id));
const answer = (id, values = {}) => ({ id, content: 'ok', finish: 'stop', ms: 100, inputTokens: 10, outputTokens: 5, ...values });

void test('X1: extract-v1 reads', () => {
  const set = readShelfExamSet(raw());
  assert.equal(set.id, 'extract-v1');
  assert.equal(set.stepRef, 'extract');
  assert.equal(set.designs.length, 2);
  assert.equal(allIds(set).length, 10);
});

void test('X2: the rules R2 to R6 fail', () => {
  fails(edit((v) => v.designs[0].items[0].includes.push('どこにも無い語')), /R2/);
  fails(edit((v) => v.designs[0].items[0].excludes.push('佐藤')), /R3/);
  fails(edit((v) => v.designs[0].items[0].excludes.push('佐藤花子')), /R4/);
  fails(edit((v) => { v.designs[0].items[0].input = 'あ'.repeat(601); v.designs[0].items[0].includes = ['あ']; }), /R5/);
  fails(edit((v) => { v.designs[0].items[0].input = 'あ'.repeat(200); v.designs[0].items[0].includes = ['あ'.repeat(101)]; }));
  fails(edit((v) => { v.designs[0].items[0].includes = []; }));
  fails(edit((v) => { v.designs[0].items[0].includes = Array(13).fill('佐藤'); }));
  assert.doesNotThrow(() => readShelfExamSet(edit((v) => { v.designs[0].items[0].includes = Array(12).fill('佐藤'); })));
  fails(edit((v) => { v.designs[0].items[0].excludes = Array.from({ length: 13 }, (_, i) => `ん${i}`); }));
  fails(edit((v) => { for (const n of [1, 3]) v.designs[0].items[n].includes = v.designs[0].items[n].includes.filter((w) => w !== '要確認'); }), /R6/);
});

void test('X3: design and item counts, workload, instructions length and duplicate ids fail', () => {
  fails(edit((v) => { v.designs = [v.designs[0]]; }));
  fails(edit((v) => { v.designs = [v.designs[0], v.designs[1], { ...v.designs[1], id: 'd3' }]; }));
  fails(edit((v) => { v.designs[0].items.pop(); }));
  fails(edit((v) => { v.designs[0].items.push({ ...v.designs[0].items[0], id: 'd1-6' }); }));
  fails(edit((v) => { v.designs[0].plan.workload = 'classify'; }));
  fails(edit((v) => { v.designs[0].instructions = 'あ'.repeat(901); }));
  assert.doesNotThrow(() => readShelfExamSet(edit((v) => { v.designs[0].instructions = 'あ'.repeat(900); })));
  fails(edit((v) => { v.designs[1].items[0].id = 'd1-1'; }));
  fails(edit((v) => { v.designs[0].plan.extra = 'x'; }));
  fails(edit((v) => { v.extra = 1; }));
});

void test('X4: shelfExamMessages matches the production prompt', () => {
  const set = readShelfExamSet(raw()), design = set.designs[1], item = design.items[2];
  const messages = shelfExamMessages(set, design, item);
  assert.equal(messages.length, 2);
  assert.deepEqual(messages[0], { role: 'system', content: set.system });
  assert.equal(messages[1].role, 'user');
  const expected = personalWorkPrompt({ ...raw().designs[1].plan, build: { model: NOAH_CLOUD_MODEL, instructions: design.instructions } }, item.input);
  assert.equal(messages[1].content, expected);
  assert.ok(messages[1].content.includes('Built procedure: ' + JSON.stringify(design.instructions)));
  assert.ok(messages[1].content.includes(JSON.stringify(item.input)));
});

void test('X5: scoreShelfExamItem needs stop, every include and no exclude', () => {
  const item = { id: 'x', input: '', includes: ['48,000円', '1月31日'], excludes: ['52,800'] };
  assert.equal(scoreShelfExamItem(item, { content: 'チラシ・48,000円・1月31日', finish: 'stop' }), true);
  assert.equal(scoreShelfExamItem(item, { content: 'チラシ・48,000円', finish: 'stop' }), false);
  assert.equal(scoreShelfExamItem(item, { content: '48,000円（税込 52,800円）・1月31日', finish: 'stop' }), false);
  assert.equal(scoreShelfExamItem(item, { content: 'チラシ・48,000円・1月31日', finish: 'length' }), false);
  assert.equal(scoreShelfExamItem(item, { content: null, finish: 'stop' }), false);
});

void test('X6: runShelfExam calls each item once, keeps going after a throw, and never retries', async () => {
  const set = readShelfExamSet(raw());
  const seen = [];
  let clock = 0, calls = 0;
  const record = await runShelfExam({
    set, setSha256: SHA, modelRef: NOAH_CLOUD_MODEL, place: 'cloud', measuredOn: '2026-12-12',
    now: () => clock,
    costOf: () => null,
    infer: async (messages) => {
      calls += 1; seen.push(messages[1].content); clock += 100 * calls;
      if (calls === 3) throw new Error('boom');
      return { content: 'answer', finish: 'stop', inputTokens: 10, outputTokens: 5 };
    },
  });
  assert.equal(calls, 10);
  assert.equal(new Set(seen).size, 10);
  assert.deepEqual(record.items.map((i) => i.id), allIds(set));
  assert.equal(record.items[2].passed, false);
  assert.equal(record.items[2].finish, 'error');
  assert.equal(record.items[2].inputTokens, null);
  assert.equal(record.costMilliYen, null);
  assert.equal(record.total, 10);
  await assert.rejects(runShelfExam({ set, setSha256: SHA, modelRef: 'x/model-abliterated', place: 'cloud', measuredOn: '2026-12-12', now: () => 0, costOf: () => 0, infer: async () => { calls += 100; return {}; } }), NoahAgentError);
  assert.equal(calls, 10);
});

void test('X7: buildShelfExamRecord needs every item exactly once and stores no answer text', () => {
  const set = readShelfExamSet(raw()), ids = allIds(set);
  const base = { set, setSha256: SHA, modelRef: NOAH_CLOUD_MODEL, place: 'cloud', measuredOn: '2026-12-12', costMilliYen: 12 };
  assert.throws(() => buildShelfExamRecord({ ...base, answers: ids.slice(0, 9).map((id) => answer(id)) }), NoahAgentError);
  assert.throws(() => buildShelfExamRecord({ ...base, answers: [...ids.slice(0, 9), ids[0]].map((id) => answer(id)) }), NoahAgentError);
  assert.throws(() => buildShelfExamRecord({ ...base, answers: [...ids.slice(0, 9), 'zz-9'].map((id) => answer(id)) }), NoahAgentError);
  const secret = '答えの本文がここにある-48,000円-1月31日';
  const msList = [70, 10, 100, 40, 20, 90, 30, 80, 60, 50];
  const record = buildShelfExamRecord({ ...base, answers: ids.map((id, i) => answer(id, { content: secret, ms: msList[i] })) });
  assert.equal(record.medianMs, 50);
  assert.equal(record.total, 10);
  assert.ok(!JSON.stringify(record).includes(secret));
  assert.ok(!JSON.stringify(record).includes('答えの本文'));
  assert.deepEqual(readShelfExamRecord(JSON.parse(JSON.stringify(record))), record);
});

void test('X8: readShelfExamRecord checks passed, total, medianMs and unfiltered models', () => {
  const set = readShelfExamSet(raw()), ids = allIds(set);
  const record = buildShelfExamRecord({ set, setSha256: SHA, modelRef: NOAH_CLOUD_MODEL, place: 'cloud', measuredOn: '2026-12-12', costMilliYen: null, answers: ids.map((id, i) => answer(id, { ms: (i + 1) * 10 })) });
  const copy = (values) => ({ ...JSON.parse(JSON.stringify(record)), ...values });
  assert.doesNotThrow(() => readShelfExamRecord(copy({})));
  assert.throws(() => readShelfExamRecord(copy({ passed: record.passed - 1 })), NoahAgentError);
  assert.throws(() => readShelfExamRecord(copy({ total: 9 })), NoahAgentError);
  assert.throws(() => readShelfExamRecord(copy({ medianMs: record.medianMs + 1 })), NoahAgentError);
  assert.throws(() => readShelfExamRecord(copy({ modelRef: 'huihui-qwen3-4b-2507-abliterated:q4km-instruct-v1' })), NoahAgentError);
  assert.throws(() => readShelfExamRecord(copy({ extra: 1 })), NoahAgentError);
});
