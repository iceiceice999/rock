import test from 'node:test';
import assert from 'node:assert/strict';
import { workChoices, divisionDraft } from '../lib/eve-work-choices.ts';
import { screen } from './fixtures/noah/screen.mjs';

await test('explicit preferences stay separate and an ambiguous task is never handed off', () => {
  const { tasks } = workChoices('資料探しは任せたい。絵は自分で描く。提出は任せたい。提出は自分でやる。ギターは自分で弾きたい。');
  assert.deepEqual(tasks.map(x => [x.label, x.side]), [['資料探し','agent'],['絵','self'],['提出','hold'],['ギター','self']]);
  const draft = divisionDraft(tasks, []);
  assert.match(draft, /代行しない）　絵、ギター/);
  assert.match(draft, /任せたい工程　資料探し/);
  assert.doesNotMatch(draft, /提出/);
  assert.equal(divisionDraft(tasks.filter(x => x.side === 'hold'),[]), '');
  assert.equal(workChoices('おはよう').tasks.length, 0);
});
await test('quoted requests and negative leads do not trigger delegation or invented introductions', () => {
  const found = workChoices('書類整理はやりたくない。返信：今回は対象外です。別枠を紹介します。送金は任せたい。');
  assert.deepEqual(found.tasks.map(x=>x.label), ['書類整理']);
  assert.deepEqual(found.leads.map(x=>x.kind), ['今の経路が終了','別の相談先','別の経路']);
  assert.equal(workChoices('返信：紹介はできません。奨学金はありません。').leads.length, 0);
  assert.equal(workChoices('「こんにちは。提出は任せたい。」').tasks.length, 0);
  assert.equal(workChoices('I hate filing.').tasks[0].label, 'filing');
});
await test('editing a proposed split and opting into one lead only updates a draft offline', async () => {
  let result = '';
  const ui = screen();
  const page = ui.mount('components/eve-work-choices.tsx', {
    draft:'資料探しは任せたい。絵は自分で描く。返信：別枠を紹介します。', previous:'過去は任せたい', disabled:false, append:value=>{result=value;},
  });
  await page.flush();
  assert.doesNotMatch(page.text(), /過去/);
  await page.click('使える道具を探す');
  await page.change(page.find('select')[0], 'self');
  await page.change(page.find('input')[0], true);
  await page.click('分担案を下書きに追加');
  assert.match(result, /資料探し、絵/);
  assert.match(result, /担当範囲/);
  assert.doesNotMatch(result, /Agentに任せたい工程|別の経路の条件|紹介します/);
  assert.equal(ui.calls.length, 0);
});
