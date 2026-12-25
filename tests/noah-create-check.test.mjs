// W-noah-job-create-3: 「仕事を作る」の投稿を出す前の 5 つの検査（AI の表示・広告の表示・似せない・回数・個人の情報と悪く言う文）。
// 審議の記録 noah-job-create の受入 3。1 つでも落ちたら出さない。確かめられない入力は通さない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { NOAH_CREATE_DAILY_POST_LIMIT, checkNoahCreateDraft, checkNoahCreateReply } from '../lib/noah-create-check.ts';

const draft = (over = {}) => ({
  postId: 'post-001', caption: '朝の散歩。今日は少し寒い。', media: [{ kind: 'image', aiGenerated: true }],
  aiLabel: true, sponsored: false, adLabel: false, likeness: { realPerson: false, copiedWork: false }, ...over,
});
const day = (postedToday = 0, dailyPostLimit = 3) => ({ postedToday, dailyPostLimit });
const stopped = (over, failed, context = day()) => assert.deepEqual(checkNoahCreateDraft(draft(over), context), { ok: false, failed }, JSON.stringify(over));

void test('a complete draft passes, sponsored or not', () => {
  assert.deepEqual(checkNoahCreateDraft(draft(), day()), { ok: true });
  assert.deepEqual(checkNoahCreateDraft(draft({ caption: '#PR 新しい靴の紹介', sponsored: true, adLabel: true }), day()), { ok: true });
  assert.deepEqual(checkNoahCreateDraft(draft({ caption: '' }), day()), { ok: true }, 'a post may have no text');
});

void test('(a) no AI label: stopped, even when the picture itself is not AI-made', () => {
  stopped({ aiLabel: false }, ['ai-label']);
  stopped({ aiLabel: false, media: [{ kind: 'video', aiGenerated: false }] }, ['ai-label']);
});

void test('(b) sponsored without an ad label: stopped', () => {
  stopped({ sponsored: true }, ['ad-label']);
});

void test('(b) ad marks in the text of a post declared as not sponsored: stopped', () => {
  for (const caption of [
    '#PR 新しい靴', '【PR】新しい靴', '＃ＰＲ 新しい靴', 'PR｜新しい靴', '新しい靴 PR', 'この投稿はPRです', '#P\u200bR 新しい靴',
    '#広告 新しい靴', '広告\n新しい靴', '提供：靴の店', '商品提供を受けています', '靴を提供していただきました', '#タイアップ',
    'アフィリエイトのリンクです', 'new shoes #ad', 'Sponsored by a shoe shop', 'https://px.a8.net/svt/ejp?a8mat=X',
    'https://hb.afl.rakuten.co.jp/x', 'https://www.amazon.co.jp/dp/X?ref=y&tag=shop-22',
  ]) stopped({ caption }, ['ad-label']);
  stopped({ caption: '#PR 新しい靴', adLabel: true }, ['ad-label']);
});

void test('(b) ordinary words are not taken as ad marks', () => {
  for (const caption of ['自己PRの練習をした', '写真の情報を提供します', 'April in Paris', '#adventure', '広告の歴史の本を読んだ', 'https://example.com/a?tag=walk'])
    assert.deepEqual(checkNoahCreateDraft(draft({ caption }), day()), { ok: true }, caption);
});

void test('(c) a real person or a copied work: stopped', () => {
  stopped({ likeness: { realPerson: true, copiedWork: false } }, ['likeness']);
  stopped({ likeness: { realPerson: false, copiedWork: true } }, ['likeness']);
});

void test('(d) the last post of the day passes; the next one is stopped', () => {
  assert.deepEqual(checkNoahCreateDraft(draft(), day(2, 3)), { ok: true });
  stopped({}, ['rate-limit'], day(3, 3));
  stopped({}, ['rate-limit'], day(4, 3));
  stopped({}, ['rate-limit'], day(0, 0));
  assert.ok(Number.isSafeInteger(NOAH_CREATE_DAILY_POST_LIMIT) && NOAH_CREATE_DAILY_POST_LIMIT > 0);
});

const PRIVATE = [
  '連絡は 090-1234-5678 まで', '０９０１２３４５６７８ に電話して', '(03)1234-5678', '090.1234.5678', '+81 90-1234-5678', 'hanako@example.com へ', 'ｈａｎａｋｏ＠example.com', 'カードは 4242 4242 4242 4242',
  '〒150-0001 に住んでいます', '東京都渋谷区神南1-2-3 の人です', '大阪市北区梅田3丁目',
];
const ABUSIVE = ['あの人はバカだ', '死ね', '死 ね', 'バ\u200bカ', 'バ*カ', 'ブスだね', 'この店長はクズ野郎', 'キモい人', 'you are stupid', 'What an idiot', 'KYS'];

void test('(e) personal information: stopped', () => {
  for (const caption of PRIVATE) stopped({ caption }, ['personal-info']);
  stopped({ caption: 'x'.repeat(300_000) }, ['personal-info']);
});

void test('(e) words that insult people: stopped', () => {
  for (const caption of ABUSIVE) stopped({ caption }, ['abuse']);
});

void test('(e) ordinary words are not taken as personal information or insults', () => {
  for (const caption of [
    '2026年12月25日 18:00 から', '1,200円の本', '全 3 巻・320 ページ', '市内で 2-3 時間', 'https://example.com/items/09012345678', '渋谷区の本屋へ行った',
    'バカンスの本', 'サブスクの話', '宇宙のデブリ', 'パンくずを掃除', 'アホウドリの写真', 'そればかり読む', '死ねない理由という小説', '殺し屋の小説', 'ゴミの分別', 'ハゲタカ', 'It is a stupidly good book', 'skyscraper',
  ]) assert.deepEqual(checkNoahCreateDraft(draft({ caption }), day()), { ok: true }, caption);
});

void test('a reply goes through the same five checks', () => {
  const reply = (over = {}) => ({ replyId: 'c1', text: 'ありがとうございます。', aiLabel: true, sponsored: false, adLabel: false, likeness: { realPerson: false, copiedWork: false }, ...over });
  const fails = (over, failed, context = day(0, 50)) => assert.deepEqual(checkNoahCreateReply(reply(over), context), { ok: false, failed }, JSON.stringify(over));
  assert.deepEqual(checkNoahCreateReply(reply(), day(49, 50)), { ok: true });
  fails({ aiLabel: false }, ['ai-label']);
  fails({ sponsored: true }, ['ad-label']);
  fails({ text: 'アフィリエイトのリンクです' }, ['ad-label']);
  fails({ likeness: { realPerson: true, copiedWork: false } }, ['likeness']);
  fails({}, ['rate-limit'], day(50, 50));
  for (const text of PRIVATE) fails({ text }, ['personal-info']);
  for (const text of ABUSIVE) fails({ text }, ['abuse']);
  for (const value of [undefined, null, {}, reply({ text: ' ' }), reply({ text: 1 }), reply({ replyId: '' }), reply({ likeness: null }), reply({ aiLabel: undefined })]) assert.equal(checkNoahCreateReply(value, day(0, 50)).ok, false);
});

void test('every failure is listed, not only the first', () => {
  stopped({ aiLabel: false, likeness: { realPerson: true, copiedWork: true } }, ['ai-label', 'likeness']);
  stopped({ aiLabel: false, sponsored: true, likeness: { realPerson: true, copiedWork: false } }, ['ai-label', 'ad-label', 'likeness', 'rate-limit'], day(3, 3));
});

void test('a missing or mistyped value never passes, and is named', () => {
  for (const key of Object.keys(draft())) {
    const missing = draft();
    delete missing[key];
    for (const value of [missing, draft({ [key]: null }), draft({ [key]: 1 })]) {
      const result = checkNoahCreateDraft(value, day());
      assert.equal(result.ok, false, key);
      assert.ok(result.failed.length > 0 && result.invalid.some((name) => name.startsWith(key)), key);
    }
  }
  for (const over of [{ aiLabel: 'true' }, { sponsored: 'false' }, { postId: ' ' }, { media: [] }, { media: [null] }, { media: [{ kind: 'image' }] }, { media: [{ kind: 'text', aiGenerated: true }] }, { likeness: {} }, { likeness: { realPerson: false } }])
    assert.equal(checkNoahCreateDraft(draft(over), day()).ok, false, JSON.stringify(over));
  for (const context of [undefined, null, {}, { postedToday: 0 }, { dailyPostLimit: 3 }, day(Number.NaN), day(-1), day(0.5), day('0'), day(0, Infinity), day(0, '3')])
    assert.deepEqual(checkNoahCreateDraft(draft(), context).failed, ['rate-limit']);
  for (const value of [undefined, null, [], 'post'])
    assert.deepEqual(checkNoahCreateDraft(value, day()).failed, ['ai-label', 'ad-label', 'likeness', 'rate-limit']);
});

void test('the check does not change its input', () => {
  const value = Object.freeze(draft({ media: Object.freeze([Object.freeze({ kind: 'image', aiGenerated: true })]) }));
  assert.deepEqual(checkNoahCreateDraft(value, Object.freeze(day())), checkNoahCreateDraft(value, Object.freeze(day())));
});
