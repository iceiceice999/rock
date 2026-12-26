import assert from 'node:assert/strict';
import test from 'node:test';
import { noahModel } from '../lib/noah-model-catalog.mjs';
import { EVE_REASONING_MODELS, orderEveBuildCandidates, selectEveBuildModel } from '../lib/eve-build-model-select.ts';
import { LEGACY_PIXEL_PROFILE } from '../lib/rockstar-device-profile.ts';

const deviceCandidates = ['qwen2.5:1.5b', 'qwen3:4b'].map(id => ({ id, digest: noahModel(id).digest }));
const roomy = { ...LEGACY_PIXEL_PROFILE, compute: { ...LEGACY_PIXEL_PROFILE.compute, maxModelBytes: 4_000_000_000 } };
const small = { ...roomy, compute: { ...roomy.compute, maxModelBytes: 1_000_000_000 } };

void test('model ordering keeps the old workload defaults and respects device capacity', () => {
  assert.deepEqual(orderEveBuildCandidates({ workload: 'extract', place: 'cloud' }), ['@cf/openai/gpt-oss-20b', '@cf/openai/gpt-oss-120b']);
  assert.deepEqual(orderEveBuildCandidates({ workload: 'plan', place: 'cloud' }), ['@cf/openai/gpt-oss-120b', '@cf/openai/gpt-oss-20b']);
  assert.deepEqual(orderEveBuildCandidates({ workload: 'plan', place: 'device', profile: roomy, candidates: deviceCandidates }), ['qwen3:4b', 'qwen2.5:1.5b']);
  assert.deepEqual(orderEveBuildCandidates({ workload: 'plan', place: 'device', profile: small, candidates: deviceCandidates }), ['qwen2.5:1.5b']);
  assert.deepEqual(EVE_REASONING_MODELS, ['@cf/openai/gpt-oss-120b', 'qwen3:4b']);
});

void test('a preferred model is the sole choice, but a missing or stale digest fails', () => {
  assert.deepEqual(orderEveBuildCandidates({ workload: 'extract', place: 'cloud', preferredModel: '@cf/openai/gpt-oss-120b' }), ['@cf/openai/gpt-oss-120b']);
  assert.deepEqual(orderEveBuildCandidates({ workload: 'extract', place: 'device', profile: roomy, candidates: deviceCandidates, preferredModel: 'qwen3:4b' }), ['qwen3:4b']);
  assert.throws(() => orderEveBuildCandidates({ workload: 'extract', place: 'device', profile: roomy, candidates: deviceCandidates, preferredModel: 'not-installed' }), /指定したモデル/);
  assert.throws(() => orderEveBuildCandidates({ workload: 'extract', place: 'device', profile: roomy, candidates: [{ id: 'qwen3:4b', digest: 'bad' }], preferredModel: 'qwen3:4b' }), /指定したモデル/);
});

void test('unfiltered models are excluded automatically but can be named explicitly', () => {
  const unfiltered = noahModel('huihui-qwen3-4b-2507-abliterated:q4km-instruct-v1');
  assert.deepEqual(orderEveBuildCandidates({ workload: 'extract', place: 'device', profile: roomy, candidates: [
    ...deviceCandidates, { id: unfiltered.id, digest: unfiltered.digest },
  ] }), ['qwen2.5:1.5b', 'qwen3:4b']);
  assert.deepEqual(orderEveBuildCandidates({ workload: 'extract', place: 'device', profile: roomy, candidates: [{ id: unfiltered.id, digest: unfiltered.digest }], preferredModel: unfiltered.id }), [unfiltered.id]);
});

void test('selection measures candidates in order, stops at the first passing set, and reports all failures', () => {
  const calls = [];
  const selected = selectEveBuildModel({ workload: 'extract', place: 'device', profile: roomy, candidates: deviceCandidates, examples: ['a', 'b'], measure: (model, examples) => {
    calls.push([model, examples]);
    return model === 'qwen3:4b';
  } });
  assert.equal(selected.model, 'qwen3:4b');
  assert.equal(selected.measured, true);
  assert.deepEqual(calls, [['qwen2.5:1.5b', ['a', 'b']], ['qwen3:4b', ['a', 'b']]]);
  assert.throws(() => selectEveBuildModel({ workload: 'extract', place: 'device', profile: roomy, candidates: deviceCandidates, examples: ['a', 'b'], measure: () => ({ passed: 0, total: 2, reason: 'fixture mismatch' }) }), error => error.message.includes('全例の条件') && error.message.includes('qwen2.5:1.5b') && error.message.includes('qwen3:4b'));
  const unmeasured = selectEveBuildModel({ workload: 'plan', place: 'device', profile: roomy, candidates: deviceCandidates });
  assert.deepEqual(unmeasured, { model: 'qwen3:4b', reason: '例題で未計測', measured: false });
});

void test('partial, empty or contradictory exam evidence cannot pass a fixed set', () => {
  for (const result of [{ passed: 0, total: 0 }, { passed: 1, total: 1 }, [true], Array(2), { results: Array(2) }, { results: [true] },
    { passed: true, total: 1 }, { passed: 1, total: 2, results: [true, true] }]) {
    const selected = selectEveBuildModel({ workload: 'extract', place: 'device', profile: roomy, candidates: deviceCandidates,
      examples: ['first', 'second'], measure: model => model === 'qwen2.5:1.5b' ? result : { passed: 2, total: 2 } });
    assert.deepEqual([selected.model, selected.measured], ['qwen3:4b', true], JSON.stringify(result));
  }
});
