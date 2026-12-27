import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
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
  assert.equal(Object.keys(EVE_EARN_PARTS).length, 11);
  for (const record of EVE_EARN_VERIFIED_PARTS) {
    const pass = passes.find((candidate) => candidate.ref === record.ref && candidate.version === record.version);
    assert.ok(pass, `${record.ref}: existing JSON pass is required`);
    const spec = EVE_PART_FILES[record.ref];
    assert.ok(spec, `${record.ref}: registry entry is required`);
    const source = spec.files.map(read).join('\n') + (spec.llm ? `\nmodel:${record.model}` : '');
    assert.equal(hash(source), record.version, `${record.ref}: source/model version changed`);
    assert.deepEqual(pass.files, spec.files, `${record.ref}: record files follow registry`);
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
