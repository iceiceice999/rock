// 学習の門へ渡す、Spider の検査の結果（W-eve-own-llm-data-2）。文の中の人・番号は、全部作り物。
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { inspectLearningText } from '../lib/eve-learning-inspect.ts';
import { decideLearning, decideLearningAll, EVE_LEARNING_PURPOSE, readLearningRecord } from '../lib/eve-learning-gate.ts';
import { PERSONAL_TEXT_INSPECTION_VERSION, PERSONAL_TEXT_LIMIT } from '../toolkits/spider-guard/personal-text.mjs';

const sha = text => createHash('sha256').update(text).digest('hex');
const NOW = Date.UTC(2026, 11, 25);
const DAY = 86_400_000;
const ME = `owner-v1:${sha('me')}`;
const SOURCE = '架空花子さん（090-0000-0000）へ、12,800円の請求書を送る。';
/** 消した後に検知が残る入力。 */
const REMAINS = 'This is Jane Sample0 9 0 0 0 0 0 0 0 0 0';

const consent = {
  id: '00000000-0000-4000-8000-000000000002', ownerScope: ME, purpose: EVE_LEARNING_PURPOSE, stepRefs: ['extract'],
  startsAt: NOW - 30 * DAY, endsAt: NOW + 30 * DAY, thirdPartyFree: true, revokedAt: null,
};
const recordFrom = ({ spiderFindings, spiderComplete, textSha256 }) => ({
  workId: '00000000-0000-4000-8000-000000000001', ownerScope: ME, stepRef: 'extract', shelf: 'earn', kind: 'invoice-extract',
  acceptedByJev: true, evaluationVersion: 'jev-eval/3', fixCount: 0, reRequestCount: 0, spiderFindings, spiderComplete,
  modelUnfiltered: false, textSha256, completedAt: NOW - DAY,
});

void test('hash は、消した後の文の hash。消す前の文の hash ではない', async () => {
  const result = await inspectLearningText(SOURCE);
  assert.equal(result.spiderComplete, true);
  assert.equal(result.spiderFindings, 0);
  assert.equal(result.version, PERSONAL_TEXT_INSPECTION_VERSION);
  assert.ok(!result.text.includes('花子') && !result.text.includes('0000'));
  assert.ok(result.text.includes('12,800円の請求書'));
  assert.equal(result.textSha256, sha(result.text));
  assert.notEqual(result.textSha256, sha(SOURCE));
  assert.notEqual(result.textSha256, sha(SOURCE.normalize('NFKC')));
});

void test('途中で止まった時は、hash も文も null', async () => {
  for (const value of [null, undefined, 1, {}, 'あ'.repeat(PERSONAL_TEXT_LIMIT + 1), 'a@example.com '.repeat(3_000)]) {
    assert.deepEqual(await inspectLearningText(value), {
      spiderFindings: 0, spiderComplete: false, textSha256: null, text: null, version: PERSONAL_TEXT_INSPECTION_VERSION,
    });
  }
});

void test('検知が残った時は、件数だけを返し、hash も文も null', async () => {
  const result = await inspectLearningText(REMAINS);
  assert.ok(result.spiderFindings > 0);
  assert.equal(result.spiderComplete, false);
  assert.equal(result.textSha256, null);
  assert.equal(result.text, null);
});

void test('空の文は、検査が終わっていても材料にしない', async () => {
  for (const value of ['', ' \n\t　', '\u200b']) {
    const result = await inspectLearningText(value);
    assert.deepEqual([result.spiderComplete, result.spiderFindings, result.textSha256, result.text], [true, 0, null, null]);
  }
});

void test('検査が最後まで終わった記録は、門を通る', async () => {
  const record = readLearningRecord(recordFrom(await inspectLearningText(SOURCE)));
  assert.ok(record);
  assert.equal(decideLearning(record, [consent], new Set(), NOW).eligible, true);
});

void test('検査が途中で落ちた記録は、門を通らない', async () => {
  for (const value of [null, 'あ'.repeat(PERSONAL_TEXT_LIMIT + 1), REMAINS]) {
    const stopped = recordFrom(await inspectLearningText(value));
    // textSha256 が null なので、記録として読めない。
    assert.equal(readLearningRecord(stopped), null);
    assert.deepEqual(decideLearningAll([stopped], [consent], new Set(), NOW), { decisions: [], unreadableRecords: 1, unreadableConsents: 0 });
    // だれかが hash を埋めても、spiderComplete=false で落ちる。
    const filled = readLearningRecord({ ...stopped, textSha256: sha('x') });
    assert.ok(filled);
    const decision = decideLearning(filled, [consent], new Set(), NOW);
    assert.equal(decision.eligible, false);
    assert.deepEqual(decision.reasons, ['spider-incomplete']);
  }
});
