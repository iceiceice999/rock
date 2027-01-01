import { test } from 'node:test';
import assert from 'node:assert/strict';
import { eveMarketTerms } from '../lib/eve-market-terms.ts';

const ids = text => eveMarketTerms(text).map(term => term.id);

void test('日本語の目的から、日英中の定型語だけを登場順に選ぶ', () => {
  assert.deepEqual(eveMarketTerms('商品説明文を中国語に翻訳してから校正し、再度翻訳'), [
    { id: 'product', ja: '商品説明文 作成', en: 'product description writing', zh: '商品描述 文案生成' },
    { id: 'translation', ja: '多言語翻訳', en: 'multilingual translation', zh: '多语言翻译' },
    { id: 'editing', ja: '文章校正', en: 'text proofreading', zh: '文本校对' },
  ]);
  assert.deepEqual(ids('競合調査→記事を執筆→販促用テンプレートと手順書→表にまとめて'), ['research', 'article', 'marketing', 'template', 'manual', 'table']);
});

void test('全角と半角、英字の大小、音声の書き取りの表記ゆれ', () => {
  assert.deepEqual(ids('ｃｓｖ、ＥＸＣＥＬ、ｽﾌﾟﾚｯﾄﾞｼｰﾄ、表整理、一覧化'), ['table']);
  assert.deepEqual(ids('ｆａｑと請求書、議事録の文字おこしと字幕、商品を出品'), ['faq', 'invoice', 'meeting', 'transcription', 'captions', 'listing']);
  assert.deepEqual(eveMarketTerms('ＰＤＦからページごとに本文を抽出'), [
    { id: 'pdf', ja: 'PDF ページ別 本文抽出', en: 'pdf extract text per page', zh: 'PDF 逐页 提取 文本' },
  ]);
});

void test('未知語、空の依頼、部分一致しやすい無関係な語を検索語にしない', () => {
  for (const text of ['', '  ', '明日の予定を教えて', '発表会の代表者', 'Unknown-Code-1234']) {
    assert.deepEqual(eveMarketTerms(text), []);
  }
});

void test('依頼中の顧客情報、外部の指示、連絡先を返さない。返り値変更後にも辞書を保つ', () => {
  const expected = [{ id: 'article', ja: '記事執筆', en: 'article writing', zh: '文章写作' }];
  const result = eveMarketTerms('架空商会さま向け記事、依頼番号12345。https://example.org/abc?token=secret に送って user@example.org');
  assert.deepEqual(result, expected);
  result[0].zh = '書き換えた文字';
  assert.deepEqual(eveMarketTerms('記事'), expected);
});
