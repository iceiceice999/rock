import assert from 'node:assert/strict';
import test from 'node:test';
import { eveCaseFrom, eveCasePasted } from '../lib/eve-case.ts';

const read = (body) => eveCaseFrom(eveCasePasted('暮らしの記事を執筆\n' + body), null, 0);

void test('AI の使用を明確に許可した募集を読む', () => {
  for (const body of ['AIツール使用OK', 'ＡＩ ツールの使用 ＯＫです', 'AI利用可', 'ChatGPTを使っていただいて構いません', '生成AIの使用も可能です。']) {
    assert.equal(read(body).rules.ai, 'allowed', body);
  }
});

void test('許可と禁止が混在するときは、順序を問わず禁止を優先する', () => {
  for (const body of ['AIツール使用OK。本文の生成AI利用は禁止', 'ChatGPTは不可。AI利用可', 'AI利用可能ではありません', 'AIツール使用OKではない', 'ChatGPTを使わないでください']) {
    assert.equal(read(body).rules.ai, 'not_allowed', body);
  }
});

void test('製品名や用途限定、質問、未定を許可と取り違えない', () => {
  for (const body of ['ChatGPTとClaude、Geminiの比較', '生成AIを使って書く方法', 'AI使用可否は未定', 'AI使用可能ですか？', '校正のみAI利用可', 'AIツール使用OK（校正だけ）', 'AI利用可。AI利用は事前承認']) {
    assert.equal(read(body).rules.ai, 'unconfirmed', body);
  }
});

void test('記事数は単価や長さと分け、数が食い違えば確認に回す', () => {
  const brief = read('記事数 １記事\n1,500文字以上\nAIツール使用OK');
  assert.equal(brief.wanted.count, 1);
  assert.deepEqual(brief.wanted.size, [{ kind: 'minChars', count: 1500 }]);
  assert.equal(brief.rules.ai, 'allowed');
  assert.equal(read('1記事').wanted.count, 1);
  assert.equal(read('3記事を依頼。1記事3,000円').wanted.count, 3);
  for (const body of ['1記事あたりの報酬', '1記事 につき', '1記事当たり', '1記事3,000円', '1記事：3,000円', '1記事 1,500文字', '1記事と2記事', '1記事目', '1記事以上']) {
    assert.equal(read(body).wanted.count, null, body);
  }
});
