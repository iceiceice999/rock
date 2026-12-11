import test from 'node:test';
import assert from 'node:assert/strict';
import { noahMakeOnMiss } from '../lib/noah-make-on-miss.ts';

const candidate = (id, changes = {}) => ({
  id, usableParts: true, jevPassed: true, neededConnections: [], runnableHere: true, coveredByPlan: true, ...changes,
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

void test('一つでも確認済みの条件が欠ければ、すぐ使えると答えない', () => {
  for (const field of ['usableParts', 'jevPassed', 'runnableHere', 'coveredByPlan']) {
    for (const value of [false, null, undefined, 'true']) {
      assert.equal(noahMakeOnMiss({ candidates: [candidate('x', { [field]: value })], connected: new Set(), build }).kind, 'wait', field);
    }
  }
  const withConnection = candidate('x', { neededConnections: ['drive'] });
  assert.equal(noahMakeOnMiss({ candidates: [withConnection], connected: null, build }).kind, 'wait');
  assert.equal(noahMakeOnMiss({ candidates: [withConnection], connected: new Set(['drive']), build }).kind, 'ready');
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
