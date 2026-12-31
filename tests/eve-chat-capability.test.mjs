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
