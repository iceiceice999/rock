import test from 'node:test';
import assert from 'node:assert/strict';
import { eveGoal } from '../lib/eve-goal-contract.ts';
import {
  suggestDayGoal, dayContract, startDayGoal, updateAvailability, reviseDayGoal,
  dayResult, packDayGoal, unpackDayGoal, decideDaySlot, showWindow,
} from '../lib/eve-day-goal.ts';

const now = new Date(2027, 0, 2, 9);
const ask = '今日中に明日の打ち合わせ候補を30分で決めたい';
const goal = startDayGoal(suggestDayGoal(ask, now));
const mine = updateAvailability(goal, 'mine', '10:00-11:00 14:00-16:00');
const both = updateAvailability(mine, 'peer', '10:30-12:00 14:30-16:00');

void test('目的を既存の一回の仕事として検証。空き時間の原文を渡さない', () => {
  assert.deepEqual(suggestDayGoal(ask, now), { kind: 'meeting', minutes: 30, date: '2027-01-03' });
  assert.equal(suggestDayGoal('明日は読書の時間を45分取りたい', now).kind, 'focus');
  for (const input of ['「' + ask + '」の例文', '明日30分の会議を予約して', '明日30分の会議の候補を探してメールして',
    '本を探して', '明日30分の会議で話す議題を決めたい', '明日30分の会議候補を探して。資料も作って', '今日か明日30分の会議を決めたい', '明日の午後に30分の打合せ候補を探して',
    '明日の会議を30分か60分で決めたい', '明日1時間30分の会議を決めたい', '明日の会議を1.5分で決めたい'])
    assert.equal(suggestDayGoal(input, now), null, input);
  const contract = eveGoal(dayContract(both));
  assert.equal(contract.trigger.kind, 'once');
  assert.doesNotMatch(JSON.stringify(contract), /10:00|16:00|権限/);
});

void test('再読み込みで変更分だけを受け取る。候補の選択を自動復元しない', () => {
  const picked = decideDaySlot(both, [630,660], 'pick', now);
  const data = packDayGoal({ ...picked, original: '入力原文' }, now);
  assert.doesNotMatch(data, /入力原文|本人の氏名|10:30/);
  const restored = unpackDayGoal(data, now);
  assert.equal(dayResult(restored, now).state, 'candidate');
  const revised = decideDaySlot(restored, [630,660], 'exclude', now);
  assert.equal(showWindow(dayResult(revised, now).slot), '14:30–15:00');
  assert.equal(revised.version, 1);
  const later = unpackDayGoal(packDayGoal(revised, now), now);
  assert.deepEqual(later, revised);
  assert.throws(() => decideDaySlot(later,[630,660],'pick',now));
  const target = reviseDayGoal(later, { ...later, minutes: 60 });
  assert.equal(target.history[0].minutes, 30);
  assert.deepEqual(unpackDayGoal(packDayGoal(target, now), now), target);
  assert.deepEqual(dayResult(target, now).slot, [870,930]);
});

void test('破損、時差、期限切れの記録を捨てる', () => {
  const data = packDayGoal(both, now);
  for (const raw of ['', data.slice(1), data.repeat(100), data.replace('eve-day/1','eve-day/2'), data.replace('2027-01-03','2027-02-30'),
    data.replace('"zone":"','"zone":"other-'), data.replace('[600,660]','[660,660]'), data.replace('"version":1','"version":0')])
    assert.equal(unpackDayGoal(raw, now), null);
  assert.equal(unpackDayGoal(data, new Date(2027,0,3)), null);
});
