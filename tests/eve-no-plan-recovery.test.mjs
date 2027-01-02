import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EVE_NO_PLAN_RECOVERY_FALLBACK_HREF,
  EVE_NO_PLAN_RECOVERY_MAX_CHARS,
  eveNoPlanGoal,
} from '../lib/eve-no-plan-recovery.ts';

void test('no-plan recovery copies only the latest prior user goal', () => {
  assert.equal(eveNoPlanGoal([
    { role: 'user', content: '最初の依頼' },
    { role: 'assistant', content: '提示しますが設計案はありません。' },
    { role: 'user', content: '確認してから作りたい仕事' },
    { role: 'assistant', content: '別の返答' },
  ], 3), '確認してから作りたい仕事');
});

void test('no-plan recovery never uses assistant prose and bounds the editable goal', () => {
  const goal = 'あ'.repeat(EVE_NO_PLAN_RECOVERY_MAX_CHARS + 20);
  assert.equal(eveNoPlanGoal([{ role: 'assistant', content: goal }], 1), '');
  const limited = eveNoPlanGoal([{ role: 'user', content: goal }], 1);
  assert.equal(limited.length, EVE_NO_PLAN_RECOVERY_MAX_CHARS);
  assert.ok(limited.endsWith('…'));
});

void test('no-plan recovery exposes the ordinary create form as its explicit fallback', () => {
  assert.equal(EVE_NO_PLAN_RECOVERY_FALLBACK_HREF, '/noah/engineering?step=create&lang=ja#engineering-work');
});
