// Eve のモデルの棚の、リポジトリにある本物の file を確かめる（task 249）。作業票 codex/tasks/249-eve-shelf-wiring.md の 10 章 F1〜F7。
// 設計: docs/noah/model-shelf-wiring-20261211.md の 2 章と 3 章。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { readShelfLedger, shelfDigest } from '../lib/eve-shelf-ledger.ts';
import { readShelfOwnTraining, shelfOwnProblems } from '../lib/eve-shelf-own.ts';
import { readShelfExamSet } from '../lib/eve-shelf-exam.ts';
import { eveChatWorkloads } from '../lib/eve-chat.ts';
import { EVE_LEARNING_STEPS } from '../lib/eve-learning-contract.ts';

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');
const jsonFiles = (dir) => readdirSync(new URL(dir, root)).filter((name) => name.endsWith('.json')).sort();
const ledgers = () => jsonFiles('data/eve-model-shelf/').map((name) => ({ name, raw: JSON.parse(read(`data/eve-model-shelf/${name}`)) }));
const sets = () => jsonFiles('data/eve-shelf-exams/').map((name) => ({ name, raw: JSON.parse(read(`data/eve-shelf-exams/${name}`)) }));

void test('F1: every ledger file reads, and its name is its month', () => {
  assert.ok(ledgers().length >= 1);
  for (const { name, raw } of ledgers()) assert.equal(`${readShelfLedger(raw).month}.json`, name);
});

void test('F2: every exam set reads, and the five steps all have one', () => {
  const read = sets().map(({ name, raw }) => {
    const set = readShelfExamSet(raw);
    assert.equal(`${set.id}.json`, name);
    return set.stepRef;
  });
  for (const step of ['extract', 'classify', 'synthesize', 'plan', 'reformat']) assert.ok(read.includes(step), step);
});

void test('F3: every exam set system text equals the cloud runner personalTextInstructions', () => {
  const lines = read('services/noah-cloud-agents/free-worker.mjs').split('\n');
  const start = lines.findIndex((line) => line.trim() === 'const personalTextInstructions = [');
  const end = lines.findIndex((line, i) => i > start && line.trim() === "].join('\\n');");
  assert.ok(start >= 0 && end > start, 'personalTextInstructions not found in the runner');
  const text = lines.slice(start + 1, end).map((line) => {
    const literal = line.trim().replace(/,$/, '');
    assert.ok(literal.startsWith("'") && literal.endsWith("'"), literal);
    return literal.slice(1, -1).replace(/\\'/g, "'");
  }).join('\n');
  for (const { name, raw } of sets()) assert.equal(raw.system, text, name);
});

void test('F4: ledger exam hashes match the current exam sets', async () => {
  const digests = new Map();
  for (const { raw } of sets()) digests.set(raw.id, await shelfDigest(raw));
  for (const { name, raw } of ledgers()) {
    for (const step of raw.steps) assert.equal(step.examSetSha256, digests.get(step.examSet), `${name} ${step.stepRef}`);
  }
});

void test('F5: 2026-12.json holds no measured numbers, no sponsors and no prices', () => {
  const ledger = readShelfLedger(JSON.parse(read('data/eve-model-shelf/2026-12.json')));
  // 形を整える（reformat）の 2 行を足して 10 行（W-eve-model-shelf-2）。
  assert.equal(ledger.rows.length, 10);
  for (const row of ledger.rows) {
    assert.equal(row.exam, null);
    assert.deepEqual([row.accepted30d, row.attempts30d, row.costMilliYen30d, row.medianMs30d], [0, 0, 0, 0]);
  }
  assert.deepEqual(ledger.sponsors, []);
  assert.deepEqual(ledger.prices, []);
});

void test('F6: lib/eve-shelf-current.ts loads every ledger file', () => {
  const body = read('lib/eve-shelf-current.ts');
  for (const { name } of ledgers()) {
    assert.ok(body.includes(`'${name}'`), name);
    assert.ok(body.includes(`../data/eve-model-shelf/${name}`), name);
  }
});

void test('F7: exam inputs contain no mail address, URL or long number', () => {
  for (const { name, raw } of sets()) {
    for (const design of raw.designs) {
      for (const item of design.items) {
        assert.ok(!item.input.includes('@'), `${name} ${item.id} @`);
        assert.ok(!/http/i.test(item.input), `${name} ${item.id} http`);
        assert.ok(!/\d{10,}/.test(item.input), `${name} ${item.id} digits`);
      }
    }
  }
});

void test('F8: the learning steps, the shelf steps, the exam sets and the design workloads share one set of names', () => {
  const [ledger] = ledgers().map(({ raw }) => readShelfLedger(raw));
  const steps = ledger.steps.map((step) => step.stepRef).sort();
  assert.deepEqual(steps, [...eveChatWorkloads].sort());
  assert.deepEqual(sets().map(({ raw }) => String(raw.stepRef)).sort((x, y) => (x < y ? -1 : x > y ? 1 : 0)), steps);
  for (const { ref } of EVE_LEARNING_STEPS) assert.ok(steps.includes(ref), ref);
  // 工程ごとに、同じ他社のモデルの行がある（測る相手の抜けが無い）。自社の行は、通った工程にだけ足すので数えない。
  const providers = (step) => ledger.rows.filter((row) => row.stepRef === step && row.ownerKind === 'provider').map((row) => row.modelRef).sort();
  assert.ok(providers(steps[0]).length >= 2);
  for (const step of steps) assert.deepEqual(providers(step), providers(steps[0]), step);
});

void test('F9: a specialist of our own is on the shelf only after it passed every question, with the source of its training data', () => {
  const training = readShelfOwnTraining(JSON.parse(readFileSync(new URL('../data/eve-shelf-own-training.json', import.meta.url), 'utf8')));
  for (const { name, raw } of ledgers()) assert.deepEqual(shelfOwnProblems(readShelfLedger(raw), training), [], name);
});
