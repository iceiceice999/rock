import assert from 'node:assert/strict';
import test from 'node:test';
import { eveChatCandidates } from '../lib/eve-chat-api.ts';

const cards = [
  ['calc', '表に使う計算式を作成する。'],
  ['layout', '帳票の形式を作る。'],
  ['order', '表の行を並べ替える。数式の作成には未対応。'],
  ['src', '添付ファイルの出典ページを特定する。'],
  ['web', 'Webの出典URLを一覧にする。'],
  ['en', '日本語から英語に翻訳する。'],
  ['ja', '英語から日本語に翻訳する。'],
  ['stop', '日本語への翻訳には対応していません。'],
].map(([name, summary], i) => ({ card: { id: 'project-' + String(i).repeat(64), name, summary } }));

void test('相談の候補が空なら機能で補い、入力順を逆にしても否定と翻訳先を守る', () => {
  const cases = [
    ['売上を合計する式を書けますか', ['calc']],
    ['添付した規程から引用したページを探せますか', ['src']],
    ['请把这句话翻成日文', ['ja']],
    ['请把这一段翻成英语', ['en']],
    ['请不要翻译成英文', []],
    ['数式を作らないでほしい', []],
    ['文章の形式を書き出してほしい', []],
    ['前の続きだけお願い', []],
  ];
  for (const rows of [cards, [...cards].reverse()]) {
    for (const [query, expected] of cases) {
      assert.deepEqual(eveChatCandidates(rows, query).map(c => c.name), expected, query);
    }
  }
});

void test('機能で補う時も非対象IDを除き、同点では元の先頭6件を保つ', () => {
  const entries = Array.from({ length: 9 }, (_, i) => ({
    card: { id: i ? 'project-' + String(i).repeat(64) : 'fake-tool', name: '担当' + i, summary: '表の式を作る。' },
  }));
  assert.deepEqual(eveChatCandidates(entries, '明細を合計する式を作って').map(c => c.name),
    ['担当1','担当2','担当3','担当4','担当5','担当6']);
});

void test('既存の一致があれば機能からの候補を足さない', () => {
  const entries = [...cards, { card: { id: 'project-' + 'a'.repeat(64), name: 'uniquejob', summary: '優先する既存の一致' } }];
  assert.deepEqual(eveChatCandidates(entries, 'uniquejob 売上を合計する式を作って').map(c => c.name), ['uniquejob']);
});

void test('文字の一致だけで、できない担当や逆向きの翻訳を候補にしない', () => {
  const entries = [
    ['formula', '表の合計式を作成できる。'],
    ['formulaExplain', '数式の使い方を説明する。'],
    ['formulaNo', '数式は作れない。'],
    ['format', '表の形式を書き出す。'],
    ['evidence', '添付資料の出典ページを特定する。'],
    ['evidenceExplain', '添付資料の出典ページを説明する。'],
    ['en', '日本語から英語に翻訳する。'],
    ['ja', '英語から日本語に翻訳する。'],
    ['stop', '英語への翻訳は対応していません。'],
  ].map(([name, summary], i) => ({ card: { id: 'project-' + String(i).repeat(64), name, summary } }));

  assert.deepEqual(eveChatCandidates(entries, 'この列の数式を作って').map(c => c.name), ['formula']);
  assert.deepEqual(eveChatCandidates(entries, '添付資料から出典ページを探して').map(c => c.name), ['evidence']);
  assert.deepEqual(eveChatCandidates(entries, 'この文章を英語に翻訳して').map(c => c.name), ['en']);
  assert.deepEqual(eveChatCandidates(entries, 'この文章を日本語に翻訳して').map(c => c.name), ['ja']);
  assert.deepEqual(eveChatCandidates(entries, '数式を作ってくれませんか').map(c => c.name), ['formula']);
  assert.deepEqual(eveChatCandidates(entries, '数式を作らないで').map(c => c.name), []);
  assert.deepEqual(eveChatCandidates(entries, '英語へ翻訳しないで').map(c => c.name), []);
});

void test('否定された機能を除いて、別の明示的な仕事の一致は残す', () => {
  const entries = [
    ['format', '表の形式を書き出す。'],
    ['uniquejob', '優先する既存の一致'],
  ].map(([name, summary], i) => ({ card: { id: 'project-' + String(i).repeat(64), name, summary } }));
  assert.deepEqual(eveChatCandidates(entries, '数式を作らないで。uniquejob で表を整理して').map(c => c.name), ['format', 'uniquejob']);
});
