import assert from 'node:assert/strict';
import test from 'node:test';
import { earnBrief, earnDesign } from '../lib/eve-earn-brief.ts';

void test('複数月の期間を月額目標に変えない', () => {
  for (const duration of ['12か月', '3ヶ月', '６カ月', '2箇月', '12か月間', '1年']) {
    const text = '3000000円を稼げるようにエージェントを設計して。売上目標の対象期間は合計' + duration + '。週10時間。';
    const result = earnBrief(text);
    assert.equal(result.targetYen, 3000000);
    assert.equal(result.monthly, false, duration);
    assert.doesNotMatch(earnDesign(text).summary, /月に300万円/);
  }
});

void test('月額を明記した場合だけ月額の例を維持する', () => {
  for (const cadence of ['月に', '毎月', '月収', '月額', '12か月間で毎月']) {
    const result = earnBrief(cadence + '300万円を稼ぐ');
    assert.equal(result.monthly, true, cadence);
    assert.equal(result.targetYen, 3000000);
  }
});
