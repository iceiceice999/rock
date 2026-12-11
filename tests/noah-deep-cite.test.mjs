// 奥の入口の「引用の文」（task 260。lib/noah-deep-cite.ts、spec-260 の 6 章）。通信はしない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { noahDeepCitation, noahDeepDay, noahDeepTag } from '../lib/noah-deep-cite.ts';
import { noahDeepPlace } from '../lib/noah-deep-places.ts';

const kokkai = noahDeepPlace('kokkai');
const pubmed = noahDeepPlace('pubmed');
const speech = {
  place: 'kokkai', kind: 'minutes', title: '参議院 外交防衛委員会 第4号', by: '広田一（立憲民主・無所属）', where: '第222回国会', date: '2026-11-12',
  excerpt: '…もう少子化、一人っ子が多い…', url: 'https://kokkai.ndl.go.jp/txt/122213950X00420261112/35', ref: '122213950X00420261112_035',
};
const paper = { place: 'pubmed', kind: 'paper', title: 'Limitations of serial cloning in mammals.', by: null, where: null, date: null, excerpt: null, url: 'https://pubmed.ncbi.nlm.nih.gov/41876466/', ref: 'PMID:41876466' };

void test('引用の文: 抜粋がある時', () => {
  assert.equal(noahDeepCitation(speech, kokkai, '2026-12-11'), [
    '「…もう少子化、一人っ子が多い…」',
    '参議院 外交防衛委員会 第4号／広田一（立憲民主・無所属）／第222回国会／2026-11-12',
    '出どころ: 国会会議録検索システム（国立国会図書館） https://kokkai.ndl.go.jp/txt/122213950X00420261112/35',
    '番号: 122213950X00420261112_035｜取得日: 2026-12-11',
  ].join('\n'));
});

void test('引用の文: 抜粋が無い時・誰が・どこで・日付が無い時は、区切りごと省く。空の行は作らない', () => {
  const text = noahDeepCitation(paper, pubmed, '2026-12-11');
  assert.equal(text, [
    'Limitations of serial cloning in mammals.',
    '出どころ: PubMed（米国国立医学図書館） https://pubmed.ncbi.nlm.nih.gov/41876466/',
    '番号: PMID:41876466｜取得日: 2026-12-11',
  ].join('\n'));
  assert.doesNotMatch(text, /\n\n|／$|^／/mu);
  assert.equal(noahDeepCitation({ ...paper, where: 'Nature communications' }, pubmed, '2026-12-11').split('\n')[0], 'Limitations of serial cloning in mammals.／Nature communications');
  assert.equal(noahDeepCitation({ ...paper, by: 'Wakayama S ほか', date: '2026-03' }, pubmed, 'x').split('\n')[0], 'Limitations of serial cloning in mammals.／Wakayama S ほか／2026-03');
  assert.equal(noahDeepCitation({ ...paper, excerpt: '' }, pubmed, 'x').split('\n').length, 3, '空の抜粋は行を作らない');
});

void test('札の 1 行。日付が無ければ「日付なし」', () => {
  assert.equal(noahDeepTag(speech, kokkai, '2026-12-11'), '出どころ: 国会会議録検索システム（国立国会図書館）｜122213950X00420261112_035｜2026-11-12｜取得 2026-12-11');
  assert.equal(noahDeepTag(paper, pubmed, '2026-12-11'), '出どころ: PubMed（米国国立医学図書館）｜PMID:41876466｜日付なし｜取得 2026-12-11');
});

void test('場所と持ち主が同じなら、札と引用に名前を一度だけ出す', () => {
  const place = noahDeepPlace('crossref');
  assert.match(noahDeepTag(paper, place, '2026-12-11'), /^出どころ: Crossref｜/u);
  assert.match(noahDeepCitation(paper, place, '2026-12-11'), /^出どころ: Crossref https:/mu);
});

void test('noahDeepDay に時刻帯を渡した時の日付', () => {
  const at = Date.parse('2026-12-10T16:30:00Z');
  assert.equal(noahDeepDay(at, 'Asia/Tokyo'), '2026-12-11');
  assert.equal(noahDeepDay(at, 'UTC'), '2026-12-10');
  assert.equal(noahDeepDay(at, 'America/Los_Angeles'), '2026-12-10');
  assert.equal(noahDeepDay(new Date(at), 'Asia/Tokyo'), '2026-12-11');
  assert.match(noahDeepDay(at), /^\d{4}-\d{2}-\d{2}$/u, '渡さなければ端末の時刻帯');
  assert.throws(() => noahDeepDay(Number.NaN, 'UTC'), RangeError);
  assert.throws(() => noahDeepDay(at, 'Not/AZone'), RangeError);
});
