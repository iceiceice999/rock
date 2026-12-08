// 負の読み取り（task 176。lib/noah-need-frame.ts）。代わりの埋め込み（言葉の切れ端）で回す。ここでは通信しない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { noahHashEmbedder } from '../lib/noah-need-embed.ts';
import { noahNeedFrameEligible, noahNeedFrames } from '../lib/noah-need-frame.ts';
import { NOAH_NEED_EVENT_SOURCES, noahNeedEvents } from '../lib/noah-need-sources.ts';

const DAY = 86_400_000;
const HOUR = 3_600_000;
const NOW = Date.parse('2026-12-08T15:00:00Z'); // 日本時間の 12/9 0:00
const ALL = Object.fromEntries(NOAH_NEED_EVENT_SOURCES.map((source) => [source, true]));
const embedder = noahHashEmbedder();
/** 日本時間で d 日前の h 時。 */
const jst = (d, h) => NOW - d * DAY - 24 * HOUR + h * HOUR;
async function frames(raw) {
  const events = noahNeedEvents(raw, ALL, NOW);
  const vectors = await embedder.embed(events.map((event) => event.text), 'same');
  return { events, frames: noahNeedFrames({ events, vectors, sameThreshold: embedder.sameThreshold, now: NOW, tzOffsetMinutes: 540 }) };
}

void test('似た言葉の出来事は 1 つの流れにまとまり、違う負は別の流れになる', async () => {
  const { frames: list } = await frames([
    { source: 'eve-talk', text: '毎週日曜の夜に献立が決まらない', at: jst(1, 21) },
    { source: 'noah-search', text: '献立が決まらない 簡単', at: jst(3, 22) },
    { source: 'noah-search', text: 'ドバイ 不動産 相場', at: jst(2, 22) },
  ]);
  assert.equal(list.length, 2);
  const menu = list.find((frame) => frame.domain.top === 'food');
  assert.equal(menu.events.length, 2);
  assert.equal(menu.kind.top, 'decide');
  assert.equal(menu.stage.current, 'compare');
  assert.equal(menu.recurrence.period, 'weekly');
  assert.equal(menu.recurrence.basis, 'words');
  assert.equal(menu.told, true);
});

void test('同じ物の繰り返しの印（品名・店・予定の UID）は、言葉が違っても同じ流れにし、日の間隔から繰り返しを読む', async () => {
  const { frames: list } = await frames([28, 21, 14, 7].map((d) => ({ source: 'purchase', text: d === 7 ? 'おいしい牛乳 1L' : '明治おいしい牛乳 1000ml', at: jst(d, 9), series: '牛乳', amountYen: 268 })));
  assert.equal(list.length, 1);
  assert.equal(list[0].recurrence.period, 'weekly');
  assert.equal(list[0].recurrence.basis, 'intervals');
  assert.equal(list[0].recurrence.everyDays, 7);
  // ひと月の額 ＝ 金額の合計 ÷（一番古い出来事から今までの月数。1 か月より短い時は 1 か月とみなし、大きく見積もらない）。
  assert.equal(list[0].loss.yenPerMonth, Math.round(268 * 4 / Math.max(1, (NOW - jst(28, 9)) / (30 * DAY))));
  assert.equal(list[0].when.bucket, null, '注文の時刻は、困った時刻として数えない');
});

void test('強さ: 同じ日・同じ入口は 1 回だけ、日をまたぐと強くなる。期日を過ぎた物は強める', async () => {
  const burst = (await frames(Array.from({ length: 30 }, (_, i) => ({ source: 'noah-search', text: `献立が決まらない ${i}`, at: jst(1, 20) + i * 60_000 })))).frames[0];
  const once = (await frames([{ source: 'noah-search', text: '献立が決まらない 0', at: jst(1, 20) }])).frames[0];
  // 同じ日・同じ入口の中では一番新しい 1 回だけを数える（30 分の差の古さの分だけ違う）。
  assert.ok(Math.abs(burst.strength - once.strength) < 0.01, `${burst.strength} と ${once.strength}`);
  assert.equal(noahNeedFrameEligible(burst), false, '検索 1 日だけでは出さない');
  const spread = (await frames([1, 3, 5].map((d) => ({ source: 'noah-search', text: '献立が決まらない', at: jst(d, 20) })))).frames[0];
  assert.ok(spread.strength > once.strength * 2);
  assert.equal(noahNeedFrameEligible(spread), true);
  const due = (await frames([{ source: 'reminder', text: '住民税の支払い', at: NOW, due: NOW - 2 * DAY, overdue: true }])).frames[0];
  assert.equal(due.due.overdue, true);
  assert.equal(noahNeedFrameEligible(due), true, '期日を過ぎた物は、1 日でも出す');
});

void test('時間帯と曜日は、話した・調べた時刻の 6 割以上がそろった時だけ読む', async () => {
  const evening = (await frames([1, 2, 3, 4].map((d) => ({ source: 'noah-search', text: '献立が決まらない', at: jst(d, 19) })))).frames[0];
  assert.equal(evening.when.bucket, 'evening');
  assert.match(evening.summary, /夕方から夜に多い/u);
  const mixed = (await frames([[1, 8], [2, 13], [3, 19], [4, 23]].map(([d, h]) => ({ source: 'noah-search', text: '献立が決まらない', at: jst(d, h) })))).frames[0];
  assert.equal(mixed.when.bucket, null);
});

void test('ひと月の出費は、店ごとの毎月の額を足し、手数料をならして足す', async () => {
  const raw = [60, 30, 1].flatMap((d) => [
    { source: 'money', text: 'ADOBE の毎月の支払い', at: jst(d, 9), amountYen: 6480, series: 'adobe', recurrence: 'monthly' },
    { source: 'money', text: 'ADOBE NETFLIX の毎月の支払い', at: jst(d, 9) + 1000, amountYen: 1490, series: 'netflix', recurrence: 'monthly' },
  ]);
  const { frames: list } = await frames(raw);
  const all = list.reduce((sum, frame) => sum + (frame.loss.yenPerMonth ?? 0), 0);
  assert.equal(all, 6480 + 1490);
  assert.ok(list.every((frame) => frame.sensitive), '家計の流れは慎重');
  assert.ok(list.every((frame) => frame.words.length === 0 && frame.evidence.every((item) => item.text === null)), '慎重な流れは言葉と根拠の文を持たない');
});

void test('試した結果: 消えなかった物を覚え、消えた後に新しい出来事が無ければ「消えた」にする', async () => {
  const base = { source: 'noah-outcome', text: '献立が決まらない' };
  const notSolved = (await frames([
    { source: 'eve-talk', text: '献立が決まらない', at: jst(3, 20) },
    { ...base, at: jst(2, 20), outcome: { cardKey: 'a#b', result: 'not-solved' } },
  ])).frames[0];
  assert.deepEqual(notSolved.tried.notSolved, ['a#b']);
  assert.equal(notSolved.resolved, false);
  assert.match(notSolved.summary, /試して消えなかった物が 1 つ/u);
  const solved = (await frames([
    { source: 'eve-talk', text: '献立が決まらない', at: jst(3, 20) },
    { ...base, at: jst(1, 20), outcome: { cardKey: 'a#b', result: 'solved' } },
  ])).frames[0];
  assert.equal(solved.resolved, true);
  assert.equal(noahNeedFrameEligible(solved), false);
});

void test('段階の道のり: 調べる → 比べる と進んだら、今は比べている所', async () => {
  const frame = (await frames([
    { source: 'noah-search', text: 'ドバイ 不動産 相場', at: jst(5, 22) },
    { source: 'noah-search', text: 'ドバイ 不動産 相場 比較', at: jst(1, 22) },
  ])).frames[0];
  assert.deepEqual(frame.stage.path, ['research', 'compare']);
  assert.equal(frame.stage.current, 'compare');
});

void test('同じ入力なら、並べ替えても同じ結果', async () => {
  const raw = [
    { source: 'eve-talk', text: '毎週日曜の夜に献立が決まらない', at: jst(1, 21) },
    { source: 'noah-search', text: 'ドバイ 不動産 相場', at: jst(2, 22) },
    { source: 'reminder', text: '住民税の支払い', at: NOW, due: NOW - DAY, overdue: true },
  ];
  const a = (await frames(raw)).frames;
  const b = (await frames([...raw].reverse())).frames;
  assert.deepEqual(a.map((frame) => [frame.id, frame.strength, frame.summary]), b.map((frame) => [frame.id, frame.strength, frame.summary]));
});
