import test from 'node:test';
import assert from 'node:assert/strict';
import { noahMakeOnMiss } from '../lib/noah-make-on-miss.ts';

const candidate = (id, changes = {}) => ({
  id,
  evidence: {
    parts: { usable: true },
    jev: { kind: 'type-example', passed: true },
    owner: { scope: 'current-owner' },
    execution: { available: true, place: 'cloud' },
    budget: { within: true, basis: 'free' },
  },
  neededConnections: [],
  ...changes,
});
const build = { reason: '新しい型の確認が必要です。', timeEstimate: '試験が終わってから使えます。' };

void test('候補を既存順位で評価し、すぐ使える型を最大三つにする', () => {
  const input = {
    candidates: [
      candidate('connect', { neededConnections: ['drive'] }), candidate('first'), candidate('second'), candidate('second'),
      candidate('third', { neededConnections: ['docs'] }), candidate('fourth'),
    ],
    connected: new Set(['docs']),
    build,
  };
  const answer = noahMakeOnMiss(input);
  assert.equal(answer.kind, 'ready');
  assert.deepEqual(answer.candidateIds, ['first', 'second', 'third']);
  assert.deepEqual(noahMakeOnMiss(input), answer);
});

void test('部品・Jev の型例題・本人 scope・実行枠・支払枠のどれかが欠ければ、すぐ使えると答えない', () => {
  const conditions = [
    ['parts', { usable: false }],
    ['jev', { kind: 'dry-run', passed: true }],
    ['owner', { scope: 'another-owner' }],
    ['execution', { available: false, place: 'cloud' }],
    ['budget', { within: false, basis: 'free' }],
  ];
  for (const [field, value] of conditions) {
    const evidence = { ...candidate('x').evidence, [field]: value };
    assert.equal(noahMakeOnMiss({ candidates: [candidate('x', { evidence })], connected: new Set(), build }).kind, 'wait', field);
  }
  const withConnection = candidate('x', { neededConnections: ['drive'] });
  assert.equal(noahMakeOnMiss({ candidates: [withConnection], connected: null, build }).kind, 'wait');
  assert.equal(noahMakeOnMiss({ candidates: [withConnection], connected: new Set(['drive']), build }).kind, 'ready');
});

void test('棚の verified・live・dry-run の形だけは Jev 型例題の証拠にしない', () => {
  for (const jev of [
    { kind: 'dry-run', passed: true },
    { kind: 'verified', passed: true },
    { kind: 'type-example', passed: false },
    undefined,
  ]) {
    const evidence = { ...candidate('x').evidence, jev };
    assert.equal(noahMakeOnMiss({ candidates: [candidate('x', { evidence })], connected: new Set(), build }).kind, 'wait');
  }
});

void test('接続以外の条件がそろった時に限り、足りない口を出す', () => {
  const candidates = [candidate('first', { neededConnections: ['docs', 'drive', 'drive'] })];
  const answer = noahMakeOnMiss({ candidates, connected: new Set(['docs']), build });
  assert.equal(answer.kind, 'connect');
  assert.equal(answer.candidateId, 'first');
  assert.deepEqual(answer.connections, ['drive']);
});

void test('公式の口が無い時は候補より先に止め、理由と別の道を出す', () => {
  const cannotMake = { reason: '公式の口がありません。', alternative: '共有先を選ぶ' };
  const answer = noahMakeOnMiss({ candidates: [candidate('x')], connected: new Set(), build, cannotMake });
  assert.deepEqual(answer, { kind: 'unavailable', ...cannotMake });
  assert.equal(noahMakeOnMiss({ candidates: [], connected: null }).kind, 'unavailable');
});

void test('候補と接続の参照が不正なら、画面に ready/connect を出さず待つ', () => {
  assert.equal(noahMakeOnMiss({ candidates: [candidate('https://example.test/?q=secret')], connected: new Set(), build }).kind, 'wait');
  assert.equal(noahMakeOnMiss({ candidates: [candidate('x', { neededConnections: ['drive?query=secret'] })], connected: new Set(), build }).kind, 'wait');
});
