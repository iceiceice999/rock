import test from 'node:test';
import assert from 'node:assert/strict';
import { eveNeedBuildRun } from '../scripts/eve-need-build.mjs';

const NOW = Date.parse('2026-12-12T12:00:00Z');
const request = (person, signature) => ({ person, signature, brief: `${signature.join('')}を何とかしたい`, sensitive: false, at: NOW - 86_400_000 });

void test('日次のEve buildは既存の純粋計画を使い、実行記録へ本人の印と文を入れない', () => {
  const result = eveNeedBuildRun({ now: NOW, requests: [request('person-a', ['献立']), request('person-b', ['献立']), request('person-c', ['献立'])] });
  assert.equal(result.run.sharedCount, 1);
  assert.equal(result.run.requestCount, 3);
  assert.equal(JSON.stringify(result.run).includes('person-a'), false);
  assert.equal(JSON.stringify(result.run).includes('何とかしたい'), false);
  assert.equal(JSON.stringify(result.specs).includes('何とかしたい'), false);
});
