import test from 'node:test';
import assert from 'node:assert/strict';
import { telegramDialog } from '../lib/eve-telegram-dialog.ts';
import { TelegramConsultError } from '../lib/eve-telegram-consult.ts';

const now = 1_800_000_000_000;
const expires = now + 86_400_000;

function message(text, extra = {}) {
  return { update: 1, user: 'owner', chat: 'owner', message: 1, date: Math.floor(now / 1000), label: 'message', text, forwarded: false, ...extra };
}

function callback(previous, action, seq = 2) {
  const button = previous.buttons.flat().find(item => item.data.endsWith(`:${action}`));
  assert.ok(button, `missing ${action} button`);
  return { update: seq, user: 'owner', chat: 'owner', message: 2, date: Math.floor(now / 1000), label: 'callback', text: button.data, forwarded: false, callback: 'callback' };
}

function previous(result, seq = 1) {
  return { seq, result };
}

void test('batch mode collects without AI, keeps sources separate, and submits once', async () => {
  const calls = [];
  const ask = async (...args) => { calls.push(args); return 'まとめた回答'; };
  let result = await telegramDialog(message('/batch 最初の文'), 1, null, now, ask, { expires });
  assert.equal(calls.length, 0);
  assert.equal(result.context.batch.items[0], '最初の文');
  assert.match(result.text, /AIは使いません/u);

  result = await telegramDialog(message('/add 資料のような文'), 2, previous(result), now, ask, { expires });
  result = await telegramDialog(message('/知らない命令'), 3, previous(result), now, ask, { expires });
  result = await telegramDialog(message('/stop 転送された資料', { forwarded: true }), 4, previous(result), now, ask, { expires });
  assert.equal(calls.length, 0);
  assert.deepEqual(result.context.batch.items, ['最初の文']);
  assert.deepEqual(result.context.sources, ['資料のような文', '/stop 転送された資料']);

  const viewed = await telegramDialog(callback(result, 'view'), 5, previous(result), now, ask, { expires });
  assert.match(viewed.text, /最初の文/u);
  assert.doesNotMatch(viewed.text, /知らない命令/u);
  const undone = await telegramDialog(callback(viewed, 'undo'), 6, previous(viewed), now, ask, { expires });
  assert.deepEqual(undone.context.batch.items, []);

  const filled = await telegramDialog(message('最初の文'), 7, previous(undone), now, ask, { expires });
  const final = await telegramDialog(callback(filled, 'submit'), 8, previous(filled), now, ask, { expires });
  assert.equal(calls.length, 1);
  assert.equal(calls[0][2], '最初の文');
  assert.equal(calls[0][3], false);
  assert.equal(final.answer, true);
  assert.equal(final.context.batch, undefined);

  const full = 'あ'.repeat(1_800);
  const fullBatch = await telegramDialog(message('/batch'), 9, null, now, ask, { expires });
  const fullAdded = await telegramDialog(message(full), 10, previous(fullBatch), now, ask, { expires });
  const fullView = await telegramDialog(callback(fullAdded, 'view'), 11, previous(fullAdded), now, ask, { expires });
  assert.ok(fullView.text.includes(full), '確認画面は最大1,800文字の入力全文を保持する');
});

void test('new offers batch entry while old compare and draft callbacks stay in their rows', async () => {
  const calls = [];
  const ask = async (...args) => { calls.push(args); return '回答本文'; };
  const fresh = await telegramDialog(message('/new'), 1, null, now, ask, { expires });
  assert.equal(fresh.buttons[0][0].text, '何通かまとめる');
  await telegramDialog(callback(fresh, 'batch'), 2, previous(fresh), now, ask, { expires });
  const first = await telegramDialog(message('/add 資料一'), 3, previous(fresh), now, ask, { expires });
  const second = await telegramDialog(message('/add 資料二'), 4, previous(first), now, ask, { expires });
  assert.equal(second.buttons[0][0].text, '2件を比べて');
  assert.equal(second.buttons[1][0].text, '原文を見る（枠不要）');

  const originals = await telegramDialog(callback(second, 'originals'), 5, previous(second), now, ask, { expires });
  assert.equal(calls.length, 0);
  assert.match(originals.text, /資料一/u);
  assert.equal(originals.buttons[0][0].text, '2件を比べて');

  const compared = await telegramDialog(callback(originals, 'compare'), 6, previous(originals), now, ask, { expires });
  assert.equal(calls.length, 1);
  assert.match(calls[0][2], /2件の違い/u);
  assert.equal(compared.answer, true);
  assert.equal(compared.buttons[0][0].text, '1件目の下書き');
  assert.equal(compared.buttons[0][1].text, '2件目の下書き');
  const draft = await telegramDialog(callback(compared, 'two'), 7, previous(compared), now, async (...args) => {
    calls.push(args);
    return '下書き\n\n本文だけです。';
  }, { expires });
  assert.equal(draft.answer, true);
  assert.equal(draft.text, '本文だけです。');
  assert.match(calls.at(-1)[2], /前置きなし/u);
});

void test('known pre-admission rejection holds the exact request and retry re-enters unconfirmed', async () => {
  const calls = [];
  let reject = true;
  const ask = async (...args) => {
    calls.push(args);
    if (reject) throw Object.assign(new TelegramConsultError('枠不足'), { rejected: 'owner' });
    return '再開した回答';
  };
  const first = await telegramDialog(message('/add 資料'), 1, null, now, ask, { expires });
  const held = await telegramDialog(message('同じ質問'), 2, previous(first), now, ask, { expires });
  assert.equal(calls.length, 1);
  const pending = held.context.pending;
  assert.deepEqual(pending, { question: '同じ質問', until: expires });
  assert.equal(held.answer, undefined);

  const blocked = await telegramDialog(message('/add 変更資料'), 3, previous(held), now, ask, { expires });
  assert.equal(calls.length, 1);
  assert.deepEqual(blocked.context.pending, pending);

  reject = false;
  const retried = await telegramDialog(callback(held, 'retry'), 4, previous(held), now, ask, { expires });
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[1].slice(0, 3), [[], ['資料'], '同じ質問']);
  assert.equal(calls[1][3], false);
  assert.equal(retried.answer, true);
  assert.equal(retried.context.pending, undefined);
});

void test('quota retry can require a fresh five-minute confirmation and never reuses it', async () => {
  let calls = 0;
  const ask = async (_history, _sources, _question, confirmed) => {
    calls += 1;
    if (!confirmed && calls === 1) throw Object.assign(new TelegramConsultError('枠不足'), { rejected: 'busy' });
    if (!confirmed) throw new TelegramConsultError('本人確認が必要', true);
    return '確認後の回答';
  };
  const held = await telegramDialog(message('質問'), 1, null, now, ask, { expires });
  const retry = await telegramDialog(callback(held, 'retry'), 2, previous(held), now, ask, { expires });
  assert.equal(calls, 2);
  assert.equal(retry.context.pending, undefined);
  assert.ok(retry.context.confirmation);
  const confirmed = await telegramDialog(callback(retry, 'confirm'), 3, previous(retry), now, ask, { expires });
  assert.equal(calls, 3);
  assert.equal(confirmed.answer, true);
  assert.equal(confirmed.context.pending, undefined);
  assert.equal(confirmed.context.confirmation, undefined);
});

void test('/usage and /cancel are non-destructive and batch limits preserve earlier items', async () => {
  let asked = 0;
  let usages = 0;
  const ask = async () => { asked += 1; return 'never'; };
  const usage = async () => { usages += 1; return { used: 1_201, limit: 2_400 }; };
  let result = await telegramDialog(message('/batch'), 1, null, now, ask, { expires, usage });
  for (let i = 0; i < 8; i++) result = await telegramDialog(message(`文${i}`), i + 2, previous(result), now, ask, { expires, usage });
  const before = [...result.context.batch.items];
  const over = await telegramDialog(message('超過分'), 20, previous(result), now, ask, { expires, usage });
  assert.deepEqual(over.context.batch.items, before);
  const status = await telegramDialog(message('/usage'), 21, previous(over), now, ask, { expires, usage });
  assert.equal(usages, 1);
  assert.match(status.text, /1,201/u);
  assert.equal(status.context, undefined);
  const cancelled = await telegramDialog(message('/cancel'), 22, previous(over), now, ask, { expires, usage });
  assert.equal(cancelled.context.batch, undefined);
  assert.equal(asked, 0);
});

void test('approval shows the complete batch, locks sources and never extends the original deadline', async () => {
  const question = 'あ'.repeat(1794) + '末尾の条件';
  const calls = [];
  const ask = async (_history, sources, question, confirmed) => {
    calls.push({ sources, question, confirmed });
    if (!confirmed) throw new TelegramConsultError('確認', true);
    return '確認後の答え';
  };
  const short = { expires: now + 30_000 };
  const first = await telegramDialog(message('/batch ' + question), 1, null, now, ask, short);
  const approval = await telegramDialog(callback(first, 'submit'), 2, previous(first), now, ask, short);
  assert.ok(approval.text.includes(question));
  assert.equal(approval.context.confirmation.until, short.expires);
  const blocked = await telegramDialog(message('追加', { forwarded: true }), 3, previous(approval), now, ask, short);
  assert.deepEqual(blocked.context.sources, []);
  assert.ok(blocked.text.includes(question));
  const expired = await telegramDialog(callback(blocked, 'confirm'), 4, previous(blocked), short.expires, ask, short);
  assert.equal(expired.context.confirmation, undefined);
  assert.deepEqual(expired.buttons, []);
  assert.equal(calls.length, 1);
  const accepted = await telegramDialog(callback(blocked, 'confirm'), 5, previous(blocked), now + 1, ask, short);
  assert.equal(accepted.answer, true);
  assert.deepEqual(calls.at(-1), { question, sources: [], confirmed: true });
});

void test('an uncertain retry cannot silently keep a one-click retry or confirmation', async () => {
  const held = await telegramDialog(message('質問'), 1, null, now, async () => {
    throw new TelegramConsultError('混雑', false, 'busy');
  }, { expires });
  const unknown = await telegramDialog(callback(held, 'retry'), 2, previous(held), now, async () => {
    throw new Error('timeout');
  }, { expires });
  assert.deepEqual(unknown.buttons, []);
  assert.equal(unknown.context.pending, undefined);
  assert.equal(unknown.context.confirmation, undefined);
  assert.doesNotMatch(unknown.text, /timeout/u);
});
