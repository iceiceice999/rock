import test from 'node:test';
import assert from 'node:assert/strict';
import { voiceAlternatives } from '../lib/eve-voice-alternatives.ts';

void test('日本語は語幹だけを候補にし、活用と助詞はそのまま残す', () => {
  for (const [raw, expected] of [
    ['明日友人に合う', '明日友人に会う'],
    ['駅前で会った', '駅前で遭った'],
    ['答えが会わない', '答えが合わない'],
    ['図を書いて', '図を描いて'],
    ['写真を取ろう', '写真を撮ろう'],
    ['各人してください', '確認してください'],
    ['かいはつを始める', '開発を始める'],
    ['開議の予定', '会議の予定'],
    ['原稿の構成', '原稿の校正'],
  ]) assert.ok(voiceAlternatives(raw, 'ja-JP').includes(expected), raw);
  assert.deepEqual(voiceAlternatives('会員の書類と取引先の合計', 'ja'), []);
});

void test('英語は単語の内部や名前らしい表記を除き、大文字と小文字を保つ', () => {
  assert.deepEqual(voiceAlternatives('Their ready.', 'en-US'), ['There ready.', "They're ready."]);
  assert.deepEqual(voiceAlternatives('They’re ready.', 'en'), ['There ready.', 'Their ready.']);
  assert.deepEqual(voiceAlternatives('WRITE!', 'en'), ['RIGHT!']);
  assert.deepEqual(voiceAlternatives('add some flower', 'en'), ['add some flour']);
  assert.deepEqual(voiceAlternatives('I sea it.', 'en'), ['I see it.']);
  assert.deepEqual(voiceAlternatives('overseas, flowers, rewrite, there2, see_also, Red Sea, SeaView', 'en'), []);
});

void test('URL、メール、アカウントや製品番号には触れない', () => {
  const links = 'see@their.io https://example.com/see?query=flower right.com/there @write #sea SEA-100';
  assert.deepEqual(voiceAlternatives(links, 'en'), []);
  assert.deepEqual(voiceAlternatives(links + ' see', 'en'), [links + ' sea']);
  assert.deepEqual(voiceAlternatives('https://example.org/校正、会議@example.jp、株式会社機械、確認様、A仕様2', 'ja'), []);
});

void test('中国語、韓国語、スペイン語、アラビア語でも元の表記を一か所だけ変える', () => {
  for (const [language, raw, expected] of [
    ['zh-CN', '重新登陆账户', '重新登录账户'],
    ['ko', '카드로 결재했어요', '카드로 결제했어요'],
    ['es', 'El tubo una idea.', 'El tuvo una idea.'],
    ['ar', 'حظر الاجتماع', 'حضر الاجتماع'],
  ]) assert.deepEqual(voiceAlternatives(raw, language), [expected]);
});

void test('同じ語が繰り返されても別の候補を組み合わせず、原文を除いた最大6件に絞る', () => {
  const raw = 'there there there there';
  const output = voiceAlternatives(raw, 'en');
  assert.equal(output.length, 6);
  assert.equal(new Set(output).size, 6);
  for (const text of output) assert.equal(text.split(' ').filter(word => word !== 'there').length, 1);
  assert.deepEqual(voiceAlternatives('', 'ja'), []);
  assert.deepEqual(voiceAlternatives(raw, 'fr'), []);
});
