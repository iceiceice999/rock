/**
 * Comparing the models on this PC (W-noah-letting-go-4): the table, the one
 * place the result is kept, and what is done when the AI stops. The AI is fake
 * here; the real numbers are taken on the person's Mac.
 */
import assert from 'node:assert/strict';
import { readFile, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { benchTable, compareModels, compareText, loadCases, runBench } from '../toolkits/noah-letting-go/bench.mjs';
import { BENCH_FILE, chooseSavedModel, modelsForThisPC, readBench } from '../toolkits/noah-letting-go/model.mjs';
import { NOW, fakeOllama, fixture } from './noah-letting-go-fixtures.mjs';

const GB = 1024 ** 3;
const TOTAL = 16;
const { enough, small } = modelsForThisPC({ totalGB: TOTAL });
const [first, second] = enough.map((model) => model.tag);

/** The answers a careful reader would give, by what each example expects. */
const RIGHT = {
  'let-go': { q1: 'no', q2: 'not-taken', q3: 'no', q4: 'yes', q5: 'no', q6: 'yes', q8: 'discard' },
  keep: { q1: 'yes', q2: 'lived', q3: 'yes', q4: 'no', q5: 'no', q6: 'no', q8: 'keep' },
  protect: { q1: 'no', q2: 'neither', q3: 'unknown', q4: 'no', q5: 'yes', q6: 'no', q8: 'keep' },
  unsure: { q1: 'unknown', q2: 'unknown', q3: 'unknown', q4: 'unknown', q5: 'no', q6: 'no', q8: 'unknown' },
};
const reply = (answers) => JSON.stringify({ what: '物', evidence: '', question: '', ...answers });
const careful = (data) => (messages) => {
  const text = messages.find((message) => message.role === 'user').content;
  const example = data.cases.find((entry) => text.includes(`置き場所: ${entry.rel}\n`));
  return reply(RIGHT[example.expect.includes('unsure') ? 'unsure' : example.expect[0]]);
};

/** A fake Ollama whose first model is careless and whose other models are careful. */
function twoModels(data, { installed = [first, second], onChat } = {}) {
  const fake = fakeOllama({ installed, reply: (body) => (onChat?.(body), body.model === first ? reply(RIGHT['let-go']) : careful(data)(body.messages)) });
  const fetchImpl = async (url, init) => (new URL(String(url)).pathname === '/api/ps' ? new Response(JSON.stringify({ models: [{ name: first, size: 9 * GB }, { name: second, size: 7.5 * GB }] }), { status: 200 }) : fake.fetchImpl(url, init));
  return { fetchImpl, requests: fake.requests };
}

void test('every one of the 20 examples can be answered right, so the number says something about the model', async () => {
  const data = await loadCases();
  const result = await runBench({ data, client: { spec: 'fake:careful', ask: async (messages) => careful(data)(messages) } });
  assert.deepEqual(result.results.filter((row) => !row.matched).map((row) => `${row.id}: ${row.category}`), []);
  assert.deepEqual([result.hits, result.cases, result.letGoErrors, result.noAnswer], [20, 20, 0, 0]);
});

void test('the comparison: a table of right answers, speed and memory, kept in one place, and the best one becomes the default', async (t) => {
  const { state } = await fixture(t);
  const data = await loadCases();
  const fake = twoModels(data);
  let tick = 0;
  const memory = { dir: state, totalGB: TOTAL, installed: [first, second] };
  assert.deepEqual([(await chooseSavedModel(memory)).use, (await chooseSavedModel(memory)).compared], [first, false]);
  const result = await compareModels({ data, env: {}, fetchImpl: fake.fetchImpl, dir: state, totalGB: TOTAL, clock: () => (tick += 500), now: NOW });
  assert.equal(result.status, 'compared');
  assert.deepEqual(result.rows.map((row) => row.tag), [first, second]);
  assert.equal(result.rows[1].hits, 20);
  assert.ok(result.rows[0].hits < 20 && result.rows[0].letGoErrors > 0);
  assert.deepEqual(benchTable(result.rows).split('\n'), [
    '| モデル | 当たった数 | 1 件の速さ | 要るメモリー |',
    '| --- | --- | --- | --- |',
    `| ${second} | 20 / 20 | 0.5 秒 | 7.5 GB |`,
    `| ${first} | ${result.rows[0].hits} / 20 | 0.5 秒 | 9 GB |`,
  ]);
  assert.match(compareText(result), new RegExp(`間違えた: ${first.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));

  assert.deepEqual((await readBench({ dir: state })).rows, result.rows);
  assert.equal((await stat(join(state, BENCH_FILE))).mode & 0o777, 0o600);
  const choice = await chooseSavedModel(memory);
  assert.deepEqual([choice.use, choice.compared, choice.note], [second, true, null]);
  assert.ok(fake.requests.every((request) => request.host === '127.0.0.1' && request.path !== '/api/pull'));

  // One model again keeps the other; another set of examples starts over.
  await compareModels({ data, tags: [second], env: {}, fetchImpl: fake.fetchImpl, dir: state, totalGB: TOTAL, now: NOW });
  assert.equal((await readBench({ dir: state })).rows.length, 2);
  await compareModels({ data: { ...data, cases: data.cases.slice(1) }, tags: [second], env: {}, fetchImpl: fake.fetchImpl, dir: state, totalGB: TOTAL, now: NOW });
  assert.deepEqual((await readBench({ dir: state })).rows.map((row) => [row.tag, row.cases]), [[second, 19]]);

  // Numbers made with other questions, or a broken file, count as "not compared".
  const saved = JSON.parse(await readFile(join(state, BENCH_FILE), 'utf8'));
  for (const text of [JSON.stringify({ ...saved, judgeVersion: 'letting-go-judge/0' }), '{', '[]']) {
    await writeFile(join(state, BENCH_FILE), text);
    assert.equal(await readBench({ dir: state }), null);
    assert.equal((await chooseSavedModel(memory)).compared, false);
  }
});

void test('the comparison downloads nothing, leaves small and large ones out, and names what is not installed with its size', async (t) => {
  const { state } = await fixture(t);
  const data = await loadCases();
  const fake = twoModels(data, { installed: [second, small[0].tag, 'own-uncensored:9b'] });
  const options = { data, env: {}, fetchImpl: fake.fetchImpl, dir: state, totalGB: TOTAL, now: NOW };
  const result = await compareModels(options);
  assert.deepEqual(result.rows.map((row) => row.tag), [second]);
  assert.deepEqual(result.waiting.map((entry) => entry.tag), enough.map((model) => model.tag).filter((tag) => tag !== second));
  assert.match(compareText(result), /まだ入っていない: .+（約 [\d.]+ GB）/);
  // Named: an unfiltered or a missing one is said and passed over.
  const named = await compareModels({ ...options, tags: ['own-uncensored:9b', 'not-here:9b'] });
  assert.equal(named.status, 'nothing-compared');
  assert.deepEqual(named.skipped.map((entry) => entry.tag), ['own-uncensored:9b', 'not-here:9b']);
  assert.ok(fake.requests.every((request) => request.path !== '/api/pull'));
  // Where no 7B model runs, the small ones are compared, so the person can decide.
  const little = await compareModels({ ...options, totalGB: 8 });
  assert.deepEqual(little.rows.map((row) => row.tag), [small[0].tag]);
});

void test('an AI that is not running, or stops on the way, is not written down as a weak model', async (t) => {
  const { state } = await fixture(t);
  const data = await loadCases();
  const down = await compareModels({ data, env: {}, fetchImpl: fakeOllama({ running: false }).fetchImpl, dir: state, totalGB: TOTAL, now: NOW });
  assert.deepEqual([down.status, down.message], ['ollama-not-running', 'この Mac の AI を起動してください']);
  let asked = 0;
  const fake = twoModels(data, { onChat: () => (asked += 1) });
  const stops = async (url, init) => {
    if (asked >= 5) throw new TypeError('fetch failed');
    return fake.fetchImpl(url, init);
  };
  const result = await compareModels({ data, env: {}, fetchImpl: stops, dir: state, totalGB: TOTAL, now: NOW });
  assert.equal(result.status, 'ollama-not-running');
  assert.equal(await readBench({ dir: state }), null);
});
