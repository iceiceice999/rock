// 奥の入口の画面が使う小さい式（task 260。lib/noah-deep-view.ts、spec-260 の 9 章）。通信も画面もしない。
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  NOAH_DEEP_EVE_TEXT, noahDeepAddWord, noahDeepAllDone, noahDeepDoorTags, noahDeepIsPicked, noahDeepOthers, noahDeepRemoveWord,
  noahDeepByLine, noahDeepSaveNowUrl, noahDeepSearchHref, noahDeepSections, noahDeepStartStates, noahDeepStatusLine, noahDeepSummaryLine, noahDeepUsedLine,
} from '../lib/noah-deep-view.ts';
import { noahDeepPlace, noahDeepPlan } from '../lib/noah-deep-places.ts';
import { noahTranslate } from '../lib/noah-i18n.ts';
import { noahDeepPick } from '../lib/noah-deep-terms.ts';

const ja = { ja: ['少子化対策', '財源', '消費税'], latin: [] };
const both = { ja: ['少子化対策'], latin: ['fertility'] };
const record = { place: 'kokkai', kind: 'minutes', title: '題', by: null, where: null, date: null, excerpt: null, url: 'https://kokkai.ndl.go.jp/txt/1', ref: '1' };
const ids = (rows) => rows.map((row) => row.place.id);

void test('欄の分け方: 日本語だけ・拡張が無い時、その場で出す 4 つは結果、arXiv は入口、案内の 5 つは案内', () => {
  const { results, doors, guides } = noahDeepSections(noahDeepPlan(ja, { extension: false }), false);
  assert.deepEqual(ids(results), ['egov-law', 'kokkai', 'pubmed', 'crossref']);
  assert.deepEqual(ids(doors), ['arxiv', 'cinii', 'jstage', 'estat', 'egov-data', 'ndl-search', 'ndl-digital']);
  assert.deepEqual(ids(guides), ['edinet', 'courts', 'jplatpat', 'kanpo', 'warp']);
});

void test('欄の分け方: 拡張がある時、arXiv は結果に入る（英語の言葉が無くても、言葉が要る事を結果に出す）', () => {
  for (const terms of [ja, both]) {
    const { results, doors } = noahDeepSections(noahDeepPlan(terms, { extension: true }), true);
    assert.ok(ids(results).includes('arxiv'));
    assert.ok(!ids(doors).includes('arxiv'));
  }
});

void test('押した直後の様子: ask と ask-extension は「たずねています」、言葉が足りない場所は「言葉が要る」', () => {
  const { results } = noahDeepSections(noahDeepPlan(ja, { extension: true }), true);
  const states = noahDeepStartStates(results);
  assert.deepEqual(states['kokkai'], { state: 'asking' });
  assert.deepEqual(states['egov-law'], { state: 'asking' });
  assert.deepEqual(states['pubmed'], { state: 'needs-terms' });
  assert.deepEqual(states['arxiv'], { state: 'needs-terms' });
  const withLatin = noahDeepStartStates(noahDeepSections(noahDeepPlan(both, { extension: true }), true).results);
  assert.deepEqual(withLatin['arxiv'], { state: 'asking' });
  assert.deepEqual(withLatin['pubmed'], { state: 'asking' });
});

void test('様子の文: spec 9 章の文のまま', () => {
  const kokkai = noahDeepPlace('kokkai');
  const pubmed = noahDeepPlace('pubmed');
  assert.deepEqual(noahDeepStatusLine(kokkai, { state: 'asking' }), { text: 'たずねています…' });
  assert.deepEqual(noahDeepStatusLine(kokkai, { state: 'needs-terms' }), { text: '探す言葉が要ります。' });
  assert.deepEqual(noahDeepStatusLine(pubmed, { state: 'needs-terms' }), { text: '英語の言葉が要ります。「言葉を足す」に、英語で入れてください。' });
  assert.deepEqual(noahDeepStatusLine(kokkai, { place: 'kokkai', state: 'found', records: [record, record, record], used: ['a'], narrowed: false }), { text: '{count} 件', values: { count: 3 } });
  assert.equal(noahDeepStatusLine(kokkai, { place: 'kokkai', state: 'empty', used: ['a'], narrowed: false }).text, '見つかりませんでした。言葉を減らすか、短い言葉に替えると、見つかる事があります。');
  const failed = (reason) => noahDeepStatusLine(kokkai, { place: 'kokkai', state: 'failed', reason }).text;
  assert.equal(failed('timeout'), '返事が遅いので、止めました。少し待ってから、もう一度押してください。');
  assert.equal(failed('network'), 'つながりませんでした。通信を確かめてから、もう一度押してください。');
  assert.equal(failed('status'), '相手が、今は応えられないと返しました。少し待ってから、もう一度押してください。');
  assert.equal(failed('shape'), '返った物の形が変わっていて、読めませんでした。その場所の頁で探してください。');
  assert.equal(failed('blocked'), failed('shape'));
});

void test('探した言葉の文: 減らした時も、実際に使った言葉を全て出す。たずねていない時は無い', () => {
  assert.deepEqual(noahDeepUsedLine({ place: 'kokkai', state: 'found', records: [record], used: ['少子化対策', '財源'], narrowed: false }), { text: '探した言葉: {terms}', values: { terms: '少子化対策、財源' } });
  assert.deepEqual(noahDeepUsedLine({ place: 'egov-law', state: 'found', records: [record], used: ['少子化対策'], narrowed: true }), { text: '全部の言葉では見つからなかったので、「{term}」だけで探しました。', values: { term: '少子化対策' } });
  assert.deepEqual(noahDeepUsedLine({ place: 'egov-law', state: 'found', records: [record], used: ['少子化対策', '財源'], narrowed: true }), { text: '全部の言葉では見つからなかったので、「{term}」だけで探しました。', values: { term: '少子化対策、財源' } });
  assert.equal(noahDeepUsedLine({ state: 'asking' }), null);
  assert.equal(noahDeepUsedLine({ place: 'kokkai', state: 'failed', reason: 'status' }), null);
});

void test('まとめ: 終わるまで出ない。1 件以上と 0 件で文が違う', () => {
  const found = { place: 'kokkai', state: 'found', records: [record, record], used: ['a'], narrowed: false };
  assert.equal(noahDeepSummaryLine({ kokkai: { state: 'asking' }, 'egov-law': found }), null);
  assert.equal(noahDeepAllDone({ kokkai: { state: 'asking' } }), false);
  assert.deepEqual(noahDeepSummaryLine({ kokkai: found, pubmed: { state: 'needs-terms' }, crossref: { place: 'crossref', state: 'failed', reason: 'timeout' } }), { text: '検索に出ない所から、{count} 件見つかりました。', values: { count: 2 } });
  assert.deepEqual(noahDeepSummaryLine({ pubmed: { state: 'needs-terms' }, kokkai: { place: 'kokkai', state: 'empty', used: ['a'], narrowed: false } }), { text: 'その場で出せる場所からは、見つかりませんでした。下の入口から、その場所で探せます。' });
});

void test('まとめの文: たずねた場所が全部失敗した時は、「見つかりませんでした」と言わない', () => {
  const failed = (place, reason) => ({ place, state: 'failed', reason });
  const lost = noahDeepSummaryLine({ kokkai: failed('kokkai', 'network'), 'egov-law': failed('egov-law', 'timeout'), pubmed: { state: 'needs-terms' } });
  assert.match(lost.text, /どこからも結果を受け取れませんでした/u);
  assert.doesNotMatch(lost.text, /見つかりませんでした/u);
  const mixed = noahDeepSummaryLine({ kokkai: failed('kokkai', 'network'), 'egov-law': { place: 'egov-law', state: 'empty', used: ['a'], narrowed: false } });
  assert.match(mixed.text, /見つかりませんでした/u, '1 つでも答えた場所があれば、今までの文');
  assert.equal(noahDeepSummaryLine({ kokkai: failed('kokkai', 'network'), pubmed: { state: 'asking' } }), null);
  assert.match(noahDeepSummaryLine({ pubmed: { state: 'needs-terms' } }).text, /見つかりませんでした/u);
});

void test('資料の「誰が」: Noah が付けた「ほか」だけを訳す。名前は相手の文のまま', () => {
  const show = (by, locale) => { const line = noahDeepByLine(by); return noahTranslate(locale, line.text, line.values); };
  assert.equal(show('Wakayama S ほか', 'ja'), 'Wakayama S ほか');
  assert.equal(show('Wakayama S ほか', 'en'), 'Wakayama S et al.');
  assert.equal(show('広田一（立憲民主・無所属）', 'en'), '広田一（立憲民主・無所属）');
  assert.equal(noahDeepByLine(null), null);
});

void test('入口の札: 手続きが要る場所、拡張が無い時の arXiv', () => {
  assert.deepEqual(noahDeepDoorTags(noahDeepPlace('cinii'), false), ['手続きが要ります']);
  assert.deepEqual(noahDeepDoorTags(noahDeepPlace('egov-data'), false), []);
  assert.deepEqual(noahDeepDoorTags(noahDeepPlace('arxiv'), false), ['拡張機能が要ります']);
  assert.deepEqual(noahDeepDoorTags(noahDeepPlace('arxiv'), true), []);
});

void test('その場所で探す: 検索の頁があれば言葉入り、無ければ入口', () => {
  assert.equal(noahDeepSearchHref(noahDeepPlace('kokkai'), ja), 'https://kokkai.ndl.go.jp/');
  assert.equal(noahDeepSearchHref(noahDeepPlace('pubmed'), both), 'https://pubmed.ncbi.nlm.nih.gov/?term=fertility');
  assert.equal(noahDeepSearchHref(noahDeepPlace('pubmed'), ja), 'https://pubmed.ncbi.nlm.nih.gov/');
});

void test('ほかの候補: 選ばれていない候補（部分の候補も含む）。外す・足すの往復', () => {
  const candidates = [
    { text: '少子化対策', script: 'ja', quoted: false, part: false, count: 1, at: 0 },
    { text: '財源', script: 'ja', quoted: false, part: false, count: 1, at: 6 },
    { text: '消費税', script: 'ja', quoted: false, part: false, count: 1, at: 12 },
    { text: '少子化', script: 'ja', quoted: false, part: true, count: 1, at: 0 },
    { text: '対策', script: 'ja', quoted: false, part: true, count: 1, at: 3 },
  ];
  let words = { removed: [], added: [] };
  let terms = noahDeepPick(candidates, words.removed, words.added);
  assert.deepEqual(noahDeepOthers(candidates, terms).map((c) => c.text), ['少子化', '対策']);
  // 外すと「ほかの候補」に戻る。
  words = noahDeepRemoveWord(words, '財源');
  terms = noahDeepPick(candidates, words.removed, words.added);
  assert.deepEqual(terms.ja, ['少子化対策', '消費税']);
  assert.deepEqual(noahDeepOthers(candidates, terms).map((c) => c.text), ['財源', '少子化', '対策']);
  // 候補から足すと、足した言葉が先に来て、上限を超えた分は後ろが外れる。
  words = noahDeepAddWord(words, '少子化');
  words = noahDeepAddWord(words, '財源');
  terms = noahDeepPick(candidates, words.removed, words.added);
  assert.deepEqual(terms.ja, ['少子化', '財源', '少子化対策']);
  assert.ok(noahDeepIsPicked(terms, '財源'));
  assert.deepEqual(words.removed, []);
  // 足した言葉を外すと、足した言葉から消える。
  words = noahDeepRemoveWord(words, '少子化');
  assert.deepEqual(words.added, ['財源']);
  assert.deepEqual(words.removed, ['少子化']);
  // 英語の言葉を足す。大文字と小文字が違う同じ語は 1 回。
  words = noahDeepAddWord(words, 'fertility');
  assert.deepEqual(noahDeepAddWord(words, 'Fertility').added, ['財源', 'fertility']);
  // noahDeepTermOk に通らない物は足さない。
  for (const bad of ['', ' ', 'a'.repeat(41), 'a\nb', 'https://x.jp', 3]) assert.equal(noahDeepAddWord(words, bad), null);
});

void test('Eve に写す文と、今の姿を保存する行き先', () => {
  assert.equal(NOAH_DEEP_EVE_TEXT, '「（場所の名前）」から「（探したい物）」を探す接続口がほしい。');
  assert.equal(noahDeepSaveNowUrl('https://www.stat.go.jp/x'), 'https://web.archive.org/save/https://www.stat.go.jp/x');
});
