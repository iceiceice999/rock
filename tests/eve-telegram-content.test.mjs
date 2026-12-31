import test from 'node:test';
import assert from 'node:assert/strict';
import { telegramAnswer, telegramClock, telegramCompare, telegramDraft, telegramHelp, telegramOriginals, telegramRejection, telegramUsageText } from '../lib/eve-telegram-content.ts';
import { NOAH_FREE_CLOUD_LIMITS } from '../lib/noah-cloud-contract.ts';

void test('a draft button never substitutes a preamble for the actual message or asks the model again', () => {
  for (const draft of [telegramDraft(1), telegramDraft(2)]) {
    for (const preface of ['以下が問い合わせの下書きです。', '下書きはこちらです：', '承知しました。以下の通りです。', 'こちらになります。', '【問い合わせ文案】', 'Here is your draft:', '以下はそのまま送れる問い合わせ文です。', '---']) {
      const reply = telegramAnswer(preface, draft);
      assert.match(reply, /定型文/u, preface);
      assert.match(reply, /教えていただけますか/u);
      assert.doesNotMatch(reply, /送信しました|予約済み/u);
    }
    const body = '今夜、会場でギターをお借りできますか。';
    assert.equal(telegramAnswer('下記のとおりです。\n\n' + body, draft), body);
    for (const sentence of ['空きは？', '参加を希望しています。', '下記の持ち物でよろしいでしょうか。\n・筆と紙', 'Could I borrow a guitar?', 'はじめまして。参加方法を教えてください。']) {
      assert.equal(telegramAnswer(sentence, draft), sentence);
    }
  }
  assert.equal(telegramAnswer('以下の通りです。', telegramCompare), '以下の通りです。');
  assert.equal(telegramAnswer('承知しました。', '下書きを作って'), '承知しました。');
});

void test('usage separates accounting, reservation and missing information', () => {
  const { ownerDailyNeurons: limit, jobNeurons: reserve } = NOAH_FREE_CLOUD_LIMITS;
  const blocked = telegramUsageText({ used: limit - reserve + 1, limit });
  assert.match(blocked, /1,201 \/ 2,400/u);
  assert.match(blocked, /残り 1,199/u);
  assert.match(blocked, /1,200.*確保/u);
  assert.match(blocked, /確保できません/u);
  assert.doesNotMatch(blocked, /使い切|残り0|[0-9]回分/u);
  const boundary = telegramUsageText({ used: limit - reserve, limit });
  assert.doesNotMatch(boundary, /確保できません|必ず/u);
  assert.match(boundary, /混雑/u);
  assert.match(telegramUsageText({ used: limit, limit }), /残り 0 /u);
  assert.match(telegramUsageText(null), /確認できません/u);
  assert.doesNotMatch(telegramUsageText(null), /残り 0/u);
});

void test('the question cannot be promised beyond its original expiry; a busy signal is not a daily reset', () => {
  const time = Date.parse('2026-12-31T23:59:59Z'), later = time + 86_400_000;
  assert.equal(telegramClock(time), '1月1日 8:59（日本時間）');
  assert.match(telegramRejection('owner', 'Q', time, later), /1月1日 9:00.*日本時間/u);
  assert.match(telegramRejection('global', 'Q', time, time + 500), /送り直し/u);
  assert.match(telegramRejection('global', 'Q', time + 1000, later), /1月2日 9:00/u);
  assert.doesNotMatch(telegramRejection('busy', 'Q', time, later), /更新|使い切/u);
  const message = telegramRejection('owner', '☕'.repeat(179) + '🌱と続き', time, later);
  assert.ok(message.includes('🌱…'));
  assert.ok(message.length < 4096);
});

void test('reviewing two originals keeps exceptions and order, without clipping or creating a claim', () => {
  const first = 'レンタルあり\n'.padEnd(1794, 'あ') + '日曜は休止。';
  const second = '/stop\n'.padEnd(1793, 'い') + '先週の予定です';
  const result = telegramOriginals([first, second]);
  assert.ok(result.includes(first) && result.indexOf(second) > result.indexOf(first));
  assert.ok(result.length <= 4096);
  assert.match(telegramHelp, /\/batch.*まとめて相談/u);
  assert.match(telegramHelp, /\/last/u);
  assert.match(telegramHelp, /\/usage/u);
  assert.match(telegramHelp, /\/stop/u);
});
