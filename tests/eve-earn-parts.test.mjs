import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  EVE_EARN_PARTS,
  EVE_EARN_VERIFIED_PARTS,
  EVE_EARN_WORKER_ACTION,
  EveEarnPartPreparingError,
  createEveEarnParts,
  eveEarnPartReadiness,
  eveEarnVerifiedVersionOf,
  eveMakeWorkerEyecatch,
  eveVerifyEarnPart,
  eveWorkerCanvasRasterizer,
  eveWorkerLlm,
} from '../lib/eve-earn-parts.ts';
import { EVE_PART_FILES } from '../lib/eve-part-registry.ts';
import { EVE_VERIFIED } from '../lib/eve-combination-catalog.ts';
import { eveCheckAccept } from '../lib/eve-combination.ts';
import { EVE_VERIFY_TASKS } from '../lib/eve-verify.ts';
import { noahPlanBlueprints } from '../lib/noah-business.ts';
import { original, additions } from './fixtures/noah/eve-verified.mjs';

const owner = 'a'.repeat(64);
const jobId = '11111111-1111-4111-8111-111111111111';
const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const hash = (text) => createHash('sha256').update(text).digest('hex');

function savedPasses() {
  return readdirSync(new URL('../data/eve-verifications/', import.meta.url))
    .filter((file) => file.endsWith('-parts.json'))
    .flatMap((file) => JSON.parse(readFileSync(new URL(`../data/eve-verifications/${file}`, import.meta.url), 'utf8')).runs)
    .flatMap((run) => run.parts.filter((part) => part.verification?.ok));
}

void test('existing verification records cover every existing part and source hashes still match', () => {
  const passes = savedPasses();
  assert.equal(Object.keys(original).length, 11);
  const expected = Object.assign({}, original, ...additions.map(({ parts }) => parts));
  assert.deepEqual(EVE_VERIFIED, expected);
  assert.deepEqual(Object.fromEntries(Object.entries(EVE_EARN_PARTS).map(([key, p]) => [key, [p.ref]])), expected);
  const refs = Object.values(expected).flat().sort((a, b) => a.localeCompare(b));
  assert.deepEqual(Object.keys(EVE_PART_FILES).sort((a, b) => a.localeCompare(b)), refs);
  assert.deepEqual(EVE_EARN_VERIFIED_PARTS.map((p) => p.ref).sort((a, b) => a.localeCompare(b)), refs);
  for (const record of EVE_EARN_VERIFIED_PARTS) {
    const pass = passes.find((candidate) => candidate.ref === record.ref && candidate.version === record.version);
    assert.ok(pass, `${record.ref}: existing JSON pass is required`);
    const spec = EVE_PART_FILES[record.ref];
    assert.ok(spec, `${record.ref}: registry entry is required`);
    const source = spec.files.map(read).join('\n') + (spec.llm ? `\nmodel:${record.model}` : '');
    assert.equal(hash(source), record.version, `${record.ref}: source/model version changed`);
    assert.deepEqual(pass.files, spec.files, `${record.ref}: record files follow registry`);
    assert.equal(spec.capability, pass.capability);
    assert.deepEqual(expected[pass.capability], [record.ref]);
  }
});

void test('pure verified parts are ready without an LLM, while local Node/image records stay preparing for Worker use', async () => {
  const versions = eveEarnVerifiedVersionOf({ read });
  assert.equal(await versions('eve-part:results-csv'), EVE_EARN_VERIFIED_PARTS.find((p) => p.ref === 'eve-part:results-csv').version);
  assert.equal(await versions('eve-part:ad-check'), EVE_EARN_VERIFIED_PARTS.find((p) => p.ref === 'eve-part:ad-check').version);
  assert.equal(await versions('eve-part:eyecatch-image'), null, 'Node raster verification is not a Worker verification');
  assert.equal(await versions('eve-part:article-writer'), null, 'local Qwen verification is not a Worker verification');

  const parts = createEveEarnParts({ read });
  const result = await parts.call({ ref: 'eve-part:results-csv', version: await versions('eve-part:results-csv'), tool: 'run' }, {
    csv: '日付,クリック,発生,承認,承認報酬\n2026-11-20,120,3,1,8000\n', currency: 'JPY',
  });
  assert.deepEqual([result.output.approved, result.output.approvedYen, result.costYen], [1, 8000, 0]);
  await assert.rejects(
    () => parts.call({ ref: 'eve-part:article-writer', version: 'a'.repeat(64), tool: 'run' }, {}),
    EveEarnPartPreparingError,
  );
});

void test('free Worker action chat is adapted to EveLlm without adding an action or passing system role', async () => {
  const calls = [];
  const llm = eveWorkerLlm({
    runtime: async (body) => { calls.push(body); return Response.json({ reply: '固定の返事', model: 'worker-model#fixture' }); },
    owner, id: jobId, model: '@cf/openai/gpt-oss-20b',
  });
  const result = await llm({ messages: [{ role: 'system', content: '固定指示' }, { role: 'user', content: '入力' }], maxTokens: 20, temperature: 0 });
  assert.deepEqual(result, { text: '固定の返事', model: 'worker-model#fixture' });
  assert.equal(calls.length, 1);
  assert.deepEqual([calls[0].action, calls[0].owner, calls[0].id, calls[0].candidates], [EVE_EARN_WORKER_ACTION, owner, jobId, []]);
  assert.equal(calls[0].messages.length, 1);
  assert.equal(calls[0].messages[0].role, 'user');
  assert.match(calls[0].messages[0].content, /固定指示/u);
  assert.match(calls[0].messages[0].content, /入力/u);
  await assert.rejects(() => llm({ messages: [{ role: 'user', content: 'x' }], maxTokens: 20, temperature: 0.2 }), /温度/u);
});

void test('Worker canvas image keeps the existing element and fails closed when PNG/canvas is unavailable', async () => {
  const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]);
  let seen;
  const image = await eveMakeWorkerEyecatch({ title: '見本｜画像' }, async (element, size) => { seen = { element, size }; return png; });
  assert.deepEqual([image.mime, image.bytes, image.width, image.height, image.alt], ['image/png', png.length, 1200, 630, '見本｜画像']);
  assert.deepEqual(seen.size, { width: 1200, height: 630 });
  assert.equal(seen.element.type, 'div');
  await assert.rejects(() => eveMakeWorkerEyecatch({ title: 'x' }, async () => new Uint8Array([1, 2, 3])), /PNG/u);
  await assert.rejects(() => eveWorkerCanvasRasterizer({})(seen.element, seen.size), /OffscreenCanvas/u);

  const context = { fillStyle: '', font: '', globalAlpha: 1, fillRect() {}, fillText() {}, measureText: (text) => ({ width: text.length * 10 }) };
  class Canvas {
    constructor(width, height) { this.width = width; this.height = height; }
    getContext() { return context; }
    async convertToBlob() { return new Blob([png], { type: 'image/png' }); }
  }
  const rasterize = eveWorkerCanvasRasterizer({ OffscreenCanvas: Canvas });
  assert.deepEqual([...await rasterize(seen.element, seen.size)], [...png]);
});

void test('missing verified version is preparing and does not call the part', async () => {
  let calls = 0;
  const result = await eveVerifyEarnPart('tracking.results', {
    versionOf: async () => null,
    call: async () => { calls++; return { output: {} }; },
    now: () => Date.parse('2026-12-27T00:00:00Z'),
  });
  assert.deepEqual([result.state, result.ok, calls], ['preparing', false, 0]);
  assert.equal((await eveEarnPartReadiness('eve-part:results-csv', async () => null)).state, 'preparing');
});

void test('fixed sample is checked by Jev and only the passed version is reported as verified', async () => {
  let calls = 0;
  const version = EVE_EARN_VERIFIED_PARTS.find((part) => part.ref === 'eve-part:results-csv').version;
  const result = await eveVerifyEarnPart('tracking.results', {
    versionOf: async () => version,
    call: async (ref, input) => {
      calls++;
      assert.equal(ref.version, version);
      assert.equal(typeof input.csv, 'string');
      return { output: { clicks: 200, approved: 1, approvedYen: 8000 } };
    },
    now: () => Date.parse('2026-12-27T00:00:00Z'),
  });
  assert.deepEqual([result.state, result.ok, calls, result.outputHash?.length], ['verified', true, 1, 64]);
  assert.match(result.inputHash, /^[a-f0-9]{64}$/u);
});

void test('415.11 追加した部品の組ごとに、従来の設計図も含めて数える', () => {
  const verified = { ...original };
  const completed = () => {
    const plans = noahPlanBlueprints(verified);
    assert.equal(plans.length, 569);
    return new Set(plans.filter((p) => !p.gaps.length).map((p) => p.id));
  };
  let ids = completed();
  assert.equal(ids.size, 58);
  for (const { parts, complete } of additions) {
    Object.assign(verified, parts);
    const next = completed();
    assert.equal(next.size, complete);
    for (const id of ids) assert.ok(next.has(id), id);
    ids = next;
  }
});

void test('415.8,10 追加部品は見本と同じ版・入力・出力だけを通す。版違いは呼ばない', async () => {
  const passes = savedPasses();
  const unexpected = () => assert.fail('見本にモデルや通信は不要');
  const live = createEveEarnParts({ read, llm: unexpected, fetch: unexpected });
  const stale = createEveEarnParts({ read: (file) => read(file) + ' ', llm: unexpected, fetch: unexpected });
  for (const { parts } of additions) for (const [capability, [ref]] of Object.entries(parts)) {
    const version = await live.versionOf(ref);
    assert.match(version, /^[a-f0-9]{64}$/u);
    const record = passes.find((p) => p.ref === ref && p.version === version);
    assert.equal(record.verification.ok, true);
    const check = await eveVerifyEarnPart(capability, live);
    assert.equal(check.ok, true, capability);
    assert.equal(check.inputHash, record.verification.inputHash);
    assert.equal(check.outputHash, record.verification.outputHash);
    assert.deepEqual(check.sample, record.sample);
    const task = EVE_VERIFY_TASKS.find((t) => t.capability === capability);
    assert.equal(eveCheckAccept(task.accept, {}).ok, false);
    for (const field of task.accept.required ?? []) {
      const missing = { ...record.sample };
      delete missing[field];
      assert.equal(eveCheckAccept(task.accept, missing).ok, false);
    }
    for (const field of task.accept.mustBeTrue ?? []) {
      assert.equal(eveCheckAccept(task.accept, { ...record.sample, [field]: false }).ok, false);
    }
    assert.equal(await stale.versionOf(ref), null);
    await assert.rejects(() => stale.call({ ref, version, tool: 'run' }, task.input), EveEarnPartPreparingError);
    await assert.rejects(() => live.call({ ref, version: '0'.repeat(64), tool: 'run' }, task.input), /版が変わり/u);
  }
});

void test('見本の検査はモデル不要なら接続せず、指定違い・壊れた記録では上書きしない', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'eve-parts-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, 'samples.json');
  const caps = () => read('data/noah-business-capabilities.json');
  const before = caps();
  const probe = (only) => spawnSync(process.execPath, [
    '--experimental-strip-types', 'scripts/eve-verify-parts.mjs', '--only', only,
    '--llm', 'http://127.0.0.1:1', '--out', file,
  ], { encoding: 'utf8', cwd: new URL('../', import.meta.url) });
  const result = probe('publish.sns');
  assert.equal(result.status, 0, result.stderr);
  const sample = readFileSync(file, 'utf8');
  const { runs } = JSON.parse(sample);
  assert.equal(runs.length, 1);
  assert.equal(runs[0].model, null);
  assert.deepEqual(runs[0].parts.map((p) => [p.capability, p.verification.ok]), [['publish.sns', true]]);
  assert.equal(probe('publish.sns,unknown').status, 1);
  assert.equal(readFileSync(file, 'utf8'), sample);
  writeFileSync(file, '{');
  assert.equal(probe('publish.sns').status, 1);
  assert.equal(readFileSync(file, 'utf8'), '{');
  assert.equal(caps(), before);
});
