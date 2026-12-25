// 稼ぎたい向きの負に、「稼ぎたいの一言」の入口を 1 つ目に出す（W-eve-need-resolution-7）。ここでは通信しない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NOAH_NEED_EARN_PHRASE, noahNeedMoneyLean } from '../lib/noah-need-earn.ts';
import { noahHashEmbedder } from '../lib/noah-need-embed.ts';
import { noahNeedRun } from '../lib/noah-need-engine.ts';
import { noahCardProfiles, noahNeedFeedRoutes } from '../lib/noah-need-route.ts';
import { NOAH_NEED_EVENT_SOURCES, noahNeedEvents } from '../lib/noah-need-sources.ts';
import { noahIsEarnPhrase } from '../lib/noah-wish.ts';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const realProfiles = noahCardProfiles(JSON.parse(read('data/noah-part-cards.json')).cards);
const DAY = 86_400_000;
const NOW = Date.parse('2026-12-08T15:00:00Z');
const ALL = Object.fromEntries(NOAH_NEED_EVENT_SOURCES.map((source) => [source, true]));
const told = (text, days = 1, source = 'pain-entrance') => ({ source, text, at: NOW - days * DAY });
const run = (raw, { consent = ALL, profiles = realProfiles } = {}) => noahNeedRun({
  events: noahNeedEvents(raw, consent, NOW), embedder: noahHashEmbedder(), profiles, now: NOW, tzOffsetMinutes: 540,
});
const PROMISE = /[0-9０-９¥￥$＄円万]|必ず|絶対|確実|保証|稼げ|儲か|もうか/u;

void test('稼ぎたい向きの負: 入口が 1 つ出て、理由の文があり、約束の語が無い', async () => {
  for (const text of ['稼ぎたい', 'お金が足りない', 'お金がない', 'お金がほしい', '副業を始めたい', '収入を増やしたい', '在宅で稼ぐ方法を知りたい', '月に5万円稼ぎたい']) {
    const { earn } = await run([told(text)]);
    assert.ok(earn, text);
    assert.match(earn.reason, /稼ぎたい、と読みました。Eve に一言で頼めます。$/u, text);
    assert.doesNotMatch(earn.reason, PROMISE, text);
    assert.equal(earn.phrase, NOAH_NEED_EARN_PHRASE);
  }
  assert.equal(noahIsEarnPhrase(NOAH_NEED_EARN_PHRASE), true, 'Eve の相談で、今ある「稼ぎたい」の答えが出る言葉を渡す');
});

void test('稼ぎたい向きの負に合う Agent があっても、並べる代わりに入口を出し、ほかの負の道は残す', async () => {
  // 「稼ぐ方法」に確かに当たるカードを 1 枚足して、入口が無ければ道に並ぶ事も確かめる。
  const [card] = noahCardProfiles([{ ...realProfiles[0].card, server: 'test.earn', tool: 'search_earn', name: 'earn-finder', pain: '副業で収入を増やしたい', description: 'search' }]);
  const profiles = [...realProfiles, card];
  const both = await run([told('副業で収入を増やしたい'), told('ドバイの不動産の相場を知りたい')], { profiles });
  const names = (feed) => feed.flatMap((route) => route.steps.map((step) => step.name)).filter(Boolean);
  assert.ok(names(noahNeedFeedRoutes(both.routes, profiles)).includes('earn-finder'), '入口が無ければ、並んでいた');
  assert.ok(both.earn);
  assert.equal(names(both.feed).includes('earn-finder'), false);
  assert.ok(both.feed.length >= 1, 'ほかの負の道は残る');
  assert.ok(both.feed.every((route) => route.frameId !== both.earn.frameId && route.reason));
});

void test('稼ぐ向きでないお金の負・ほかの負: 入口は出ず、道の並びは変わらない', async () => {
  for (const text of ['サブスクを減らしたい', '電気代の払い忘れを防ぎたい', '保険料を比べたい', 'お金がないので固定費を安くしたい', '副業の確定申告のやり方', '献立が毎日決まらない', 'ドバイの不動産の相場を知りたい', '友達が稼ぎたいと言っていた', '転職したい']) {
    const result = await run([told(text)]);
    assert.equal(result.earn, null, text);
    assert.deepEqual(result.feed, noahNeedFeedRoutes(result.routes, realProfiles), text);
  }
});

void test('慎重な負は入口にしない。届いたメールや見た頁の題名では決めない。新しい言葉が勝つ', async () => {
  assert.equal((await run([told('借金を返すために稼ぎたい')])).earn, null);
  assert.equal((await run([told('副業したい人へのお知らせ', 1, 'mail'), told('副業したい人へのお知らせ', 2, 'mail')])).earn, null);
  assert.equal((await run([told('お金がない', 5), told('お金がないから節約', 1)])).earn, null);
  assert.equal(noahNeedMoneyLean('お金').lean, null);
});

void test('入口を開けていない人（出来事 0 件）には、何も出ない', async () => {
  const result = await run([told('稼ぎたい')], { consent: {} });
  assert.equal(result.earn, null);
  assert.deepEqual([result.frames, result.feed, result.gaps], [[], [], []]);
});

void test('画面: 入口は道の一覧より上にあり、部品の文に約束の語が無い', () => {
  const panel = read('components/noah-need-panel.tsx');
  assert.ok(panel.indexOf('<NoahNeedEarnEntry') > 0 && panel.indexOf('<NoahNeedEarnEntry') < panel.indexOf('result.feed.map('));
  const entry = read('components/noah-need-earn-entry.tsx');
  const jsx = entry.slice(entry.indexOf('return <div'));
  assert.match(jsx, /\{earn\.reason\}/u);
  assert.doesNotMatch(jsx.replace(/<\/?h3>/gu, ''), PROMISE);
});
