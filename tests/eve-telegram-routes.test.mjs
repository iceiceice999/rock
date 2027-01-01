import assert from 'node:assert/strict';
import test from 'node:test';
import { TelegramConsultError } from '../lib/eve-telegram-consult.ts';
import { telegramDeviceAnswer, telegramDeviceMessages, telegramDialog } from '../lib/eve-telegram-dialog.ts';
import { validEveMessages } from '../lib/eve-chat.ts';

const now = 10_000;
const ask = async () => { throw Error('cloud should not run'); };
const run = (text, result, extra = {}, time = now) =>
  telegramDialog({ text, ...extra }, 1, result && { seq: 1, result }, time, ask);

void test('both cloud approval and rejected admission can be switched with one fresh button', async () => {
  for (const error of [new TelegramConsultError('confirm', true), new TelegramConsultError('busy', false, 'owner')]) {
    let calls = 0;
    const source = await run('/add text');
    const held = await telegramDialog({ text: 'original' }, 1, { seq: 1, result: source }, now,
      async () => { calls++; throw error; }, { expires: now + 1000 });
    const button = held.buttons.flat().find(b => b.data === '1:local');
    const queued = await telegramDialog({ text: button.data, callback: 'button' }, 2,
      { seq: 1, result: held }, now, ask, { expires: now + 1000 });
    assert.deepEqual(queued.device, { kind: 'local', question: 'original', until: now + 1000 });
    assert.deepEqual(queued.context, { sources: ['text'], history: [], local: true });
    assert.equal(calls, 1);
    const messages = telegramDeviceMessages(queued.context, queued.device.question);
    assert.match(messages.at(-1).content, /資料1.*text.*質問.*original/su);
    assert.equal(validEveMessages(messages), true);
    const typed = await run('/local', held);
    assert.equal(typed.device.question, 'original');
  }
});

void test('short local replies preserve the draft controls, failure never becomes a new answer', async () => {
  const ready = await run('/add 二つめ', await run('/add 一つめ', await run('/local')));
  const compare = await run('1:compare', ready, { callback: 'x' });
  const answer = telegramDeviceAnswer(1, compare, '違いはこちらです');
  const drafting = await run('1:two', answer, { callback: 'x' });
  const draft = telegramDeviceAnswer(1, drafting, '下書きです。\n参加は可能ですか？');
  assert.equal(draft.text, '参加は可能ですか？');
  assert.equal(draft.answer, true);
  assert.equal(draft.device, undefined);
  assert.equal(draft.context.history.at(-1).content, draft.text);
  const failed = telegramDeviceAnswer(1, drafting, null);
  assert.equal(failed.answer, undefined);
  assert.equal(failed.context.local, true);
  assert.deepEqual(failed.context.history, answer.context.history);
  const waiting = await run('次の文', drafting);
  assert.equal(waiting.context, undefined);
  assert.equal(waiting.device, undefined);
  assert.equal((await run('/cancel', drafting)).context.local, true);
  assert.equal((await run('/new', drafting)).context.local, true);
  assert.deepEqual((await run('/cloud', drafting)).context, { sources: [], history: [] });
});

void test('too-long local input is rejected before claiming and old history is bounded by encoded length', async () => {
  const input = 'あ'.repeat(1800);
  const source = await run('/add ' + input, await run('/add ' + input));
  const rejected = await run('/local ' + 'い'.repeat(4000), source);
  assert.equal(rejected.context.local, true);
  assert.equal(rejected.device, undefined);
  assert.match(rejected.text, /短く/u);
  const history = Array.from({ length: 8 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: input }));
  const messages = telegramDeviceMessages({ history, sources: [input, input] }, '何？');
  assert.ok(messages.length < history.length);
  assert.ok(validEveMessages(messages));
  assert.ok(messages.at(-1).content.endsWith('何？'));
});

void test('pool accepts only an explicit public input, keeps receipts out of chat and blocks common private data', async () => {
  const base = await run('/add 非公開の資料');
  const forwarded = await run('/pool csv public,public', base, { forwarded: true });
  assert.deepEqual(forwarded.context.sources, ['非公開の資料', '/pool csv public,public']);
  assert.equal(forwarded.device, undefined);
  for (const input of ['/pool', '/pool ask any', '/pool csv person@example.test', '/pool csv phone\n090-1111-2222',
    '/pool cite ＴＯＫＥＮ＝test', '/pool csv password,username\nabcd,fake', '/pool csv 暗証番号 0000',
    '/pool cite ' + 'あ'.repeat(1366)]) {
    const result = await run(input, base);
    assert.equal(result.device, undefined);
    assert.equal(result.context, undefined);
    assert.ok(!result.text.includes('example.test'));
  }
  const queued = await run('/pool csv name,n\npear,1', base);
  assert.equal(queued.device.kind, 'csv');
  assert.equal(queued.device.source, 'name,n\npear,1');
  const receipt = telegramDeviceAnswer(1, queued, 'public receipt');
  assert.equal(receipt.answer, true);
  assert.deepEqual(receipt.context, base.context);
  assert.equal(receipt.device, undefined);
  queued.device.submitted = true;
  assert.match((await run('/cancel', queued)).text, /続く場合/u);
});
