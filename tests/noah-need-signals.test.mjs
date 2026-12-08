// Noah の「先に出す」仕組み（task 176。lib/noah-need-signals.ts）。本物の部品のカード（data/noah-part-cards.json）を使う。ここでは通信しない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  NOAH_NEED_SOURCES, NoahNeedConsentError, noahNeedFeed, noahNeedIsCrisis, noahNeedGaps, noahNeedProfile, noahNeedReason, noahNeedSignals,
  noahNeedSignalsFromHistoryExport, noahSearchQueryFromUrl,
} from '../lib/noah-need-signals.ts';

const cards = JSON.parse(readFileSync(new URL('../data/noah-part-cards.json', import.meta.url), 'utf8')).cards;
const DAY = 86_400_000;
const NOW = Date.parse('2026-12-08T12:00:00Z');
const ALL = Object.fromEntries(NOAH_NEED_SOURCES.map((source) => [source, true]));
const feedOf = (raw, options = {}) => noahNeedFeed(noahNeedProfile(noahNeedSignals(raw, ALL, NOW), cards, NOW), { now: NOW, ...options });

void test('読まない入口（呼びかけていない時のマイクなど）は、同意があっても止める', () => {
  for (const source of ['ambient-mic', 'background-audio', 'other-app-scrape', 'third-party-data'])
    assert.throws(() => noahNeedSignals([{ source, text: 'ドバイ 不動産 相場', at: NOW }], { ...ALL, [source]: true }, NOW), NoahNeedConsentError);
  assert.throws(() => noahNeedSignals([{ source: 'clipboard', text: 'x', at: NOW }], ALL, NOW), NoahNeedConsentError);
});

void test('許可していない入口・90 日より古い物・先の時刻・空の文は読まない。同じ文は新しい方だけ', () => {
  const raw = [
    { source: 'noah-search', text: 'ドバイ 不動産 相場', at: NOW - DAY },
    { source: 'noah-search', text: 'ドバイ  不動産 相場', at: NOW - 2 * DAY },
    { source: 'history-import', text: 'UAE 割引 店', at: NOW - DAY },
    { source: 'eve-talk', text: '古い話', at: NOW - 91 * DAY },
    { source: 'eve-talk', text: '先の話', at: NOW + 1 },
    { source: 'pain-entrance', text: '   ', at: NOW },
  ];
  const signals = noahNeedSignals(raw, { 'noah-search': true, 'eve-talk': true, 'pain-entrance': true }, NOW);
  assert.deepEqual(signals, [{ source: 'noah-search', text: 'ドバイ 不動産 相場', at: NOW - DAY }]);
  assert.deepEqual(noahNeedSignals(raw, {}, NOW), [], '初めは全部オフ');
});

void test('書き出した検索履歴から、検索した言葉だけを取る（Google のマイアクティビティと Chrome の履歴）', () => {
  const activity = JSON.stringify([
    { header: 'Search', title: 'Searched for dubai real estate prices', time: new Date(NOW - DAY).toISOString() },
    { header: '検索', title: 'ドバイ 不動産 相場 を検索しました', time: new Date(NOW - 2 * DAY).toISOString() },
    { header: 'Search', title: 'Visited https://example.com/', time: new Date(NOW - DAY).toISOString() },
    { header: 'Search', title: 'Searched for old', time: new Date(NOW - 100 * DAY).toISOString() },
  ]);
  assert.deepEqual(noahNeedSignalsFromHistoryExport(activity, NOW).map((row) => row.text), ['dubai real estate prices', 'ドバイ 不動産 相場']);
  const chrome = JSON.stringify({ 'Browser History': [
    { url: 'https://www.google.com/search?q=UAE+%E5%89%B2%E5%BC%95+%E5%BA%97&oq=x', time_usec: (NOW - DAY) * 1000, title: 'x' },
    { url: 'https://search.yahoo.co.jp/search?p=%E3%83%88%E3%82%A6%E3%83%A2%E3%83%AD%E3%82%B3%E3%82%B7+%E8%82%B2%E3%81%A6%E6%96%B9', time_usec: (NOW - DAY) * 1000 },
    { url: 'https://www.google.com/maps?q=tokyo', time_usec: (NOW - DAY) * 1000 },
    { url: 'https://my-bank.example/account?q=secret', time_usec: (NOW - DAY) * 1000 },
  ] });
  assert.deepEqual(noahNeedSignalsFromHistoryExport(chrome, NOW).map((row) => row.text), ['UAE 割引 店', 'トウモロコシ 育て方']);
  assert.deepEqual(noahNeedSignalsFromHistoryExport('not json', NOW), []);
  assert.equal(noahSearchQueryFromUrl('https://www.youtube.com/watch?v=abc'), null);
  assert.equal(noahSearchQueryFromUrl('https://www.youtube.com/results?search_query=bread'), 'bread');
});

void test('検索 1 回では出さず、困りごととして 1 回話せば出す。日をまたいだ検索の繰り返しでも出す', () => {
  assert.deepEqual(feedOf([{ source: 'noah-search', text: 'ドバイ 不動産 相場', at: NOW - DAY }]), []);
  const told = feedOf([{ source: 'pain-entrance', text: 'ドバイの不動産の相場を毎回調べるのが面倒', at: NOW - DAY }]);
  assert.equal(told[0]?.card.name, 'Data Dubai — Dubai real estate statistics');
  const repeated = feedOf([1, 2, 3].map((d) => ({ source: 'noah-search', text: `ドバイ 不動産 相場 ${d}`, at: NOW - d * DAY })));
  assert.equal(repeated[0]?.card.name, 'Data Dubai — Dubai real estate statistics');
  assert.match(repeated[0].reason, /3日に分けて/u);
  assert.match(repeated[0].reason, /「不動産」|「相場」|「ドバイ」/u);
  assert.doesNotMatch(repeated[0].reason, /「不動」|「動産」/u, '言葉の切れ端を引かない');
});

void test('同じ日に何十回検索しても 1 回と数える（1 晩の連続検索で埋めない）', () => {
  const burst = Array.from({ length: 50 }, (_, i) => ({ source: 'noah-search', text: `ドバイ 不動産 相場 ${i}`, at: NOW - DAY + i * 1000 }));
  const once = noahNeedProfile(noahNeedSignals(burst.slice(0, 1), ALL, NOW), cards, NOW).entries[0];
  const fifty = noahNeedProfile(noahNeedSignals(burst, ALL, NOW), cards, NOW).entries[0];
  assert.equal(fifty.strength, once.strength);
  assert.equal(fifty.days, 1);
  assert.deepEqual(feedOf(burst), []);
});

void test('古い信号は弱くなる（同じ文でも 30 日前は 1 日前より弱い）', () => {
  const strength = (age) => noahNeedProfile(noahNeedSignals([{ source: 'pain-entrance', text: 'ドバイの不動産の相場', at: NOW - age * DAY }], ALL, NOW), cards, NOW).entries[0].strength;
  assert.ok(strength(30) < strength(1) / 2, `${strength(30)} と ${strength(1)}`);
});

void test('断った物は 30 日出さず、隠した相手は出さない。同じ相手の道具は 1 つまで', () => {
  const raw = [{ source: 'pain-entrance', text: 'ドバイの不動産の相場を知りたい', at: NOW - DAY }];
  const first = feedOf(raw)[0];
  assert.deepEqual(feedOf(raw, { declined: [{ cardKey: first.cardKey, at: NOW - 2 * DAY }] }).map((p) => p.cardKey).includes(first.cardKey), false);
  assert.equal(feedOf(raw, { declined: [{ cardKey: first.cardKey, at: NOW - 31 * DAY }] })[0].cardKey, first.cardKey);
  assert.deepEqual(feedOf(raw, { hidden: [first.card.server] }).map((p) => p.card.server).includes(first.card.server), false);
  const many = feedOf([
    { source: 'pain-entrance', text: 'ドバイの不動産の相場を知りたい', at: NOW - DAY },
    { source: 'pain-entrance', text: 'UAE で割引のある店を探したい', at: NOW - DAY },
    { source: 'pain-entrance', text: 'トウモロコシの育て方を知りたい', at: NOW - DAY },
    { source: 'pain-entrance', text: '米国の求人を探したい', at: NOW - DAY },
  ]);
  assert.ok(many.length <= 3);
  assert.equal(new Set(many.map((p) => p.card.server)).size, many.length);
});

void test('負の台帳で「消えた」が多い物は前に、「消えなかった」が多い物は後ろに出る', () => {
  const raw = [
    { source: 'pain-entrance', text: 'ドバイの不動産の相場を知りたい', at: NOW - DAY },
    { source: 'pain-entrance', text: 'UAE で割引のある店を探したい', at: NOW - DAY },
  ];
  const plain = feedOf(raw);
  assert.ok(plain.length >= 2);
  const loser = plain[0].cardKey;
  const proof = (key) => (key === loser ? { runs: 20, accepted: 0 } : null);
  assert.notEqual(feedOf(raw, { proof })[0].cardKey, loser);
});

void test('人に見られたくない負は、理由に本人の言葉を引かない', () => {
  const reason = noahNeedReason({ terms: ['借金'], days: 2, sources: ['eve-talk'], sensitive: true });
  assert.doesNotMatch(reason, /借金/u);
  assert.match(reason, /これじゃない/u);
});

void test('合う物が無い負は、似た言葉どうしでまとまり、困りごととして話した物か、日をまたいだ繰り返しだけが候補になる', () => {
  const unmetOnce = noahNeedProfile(noahNeedSignals([{ source: 'noah-search', text: '猫の夜鳴きを止めたい', at: NOW - DAY }], ALL, NOW), cards, NOW);
  assert.equal(unmetOnce.entries.length, 0);
  assert.deepEqual(noahNeedGaps(unmetOnce, { now: NOW }), []);
  const told = noahNeedProfile(noahNeedSignals([
    { source: 'pain-entrance', text: '猫の夜鳴きを止めたい', at: NOW - DAY },
    { source: 'noah-search', text: '猫 夜鳴き 止める', at: NOW - 2 * DAY },
  ], ALL, NOW), cards, NOW);
  const gaps = noahNeedGaps(told, { now: NOW });
  assert.equal(gaps.length, 1);
  assert.equal(gaps[0].example, '猫の夜鳴きを止めたい');
  assert.equal(gaps[0].days, 2);
  assert.ok(gaps[0].signature.includes('猫'));
  assert.deepEqual(noahNeedGaps(told, { now: NOW, declined: [{ signature: gaps[0].signature, at: NOW - DAY }] }), []);
});

void test('同じ入力なら同じ結果（学習も乱数も使わない）', () => {
  const raw = [
    { source: 'pain-entrance', text: 'ドバイの不動産の相場を知りたい', at: NOW - DAY },
    { source: 'noah-search', text: 'UAE 割引 店', at: NOW - 2 * DAY },
    { source: 'noah-search', text: 'UAE 割引 店 近く', at: NOW - 3 * DAY },
    { source: 'eve-talk', text: '猫の夜鳴きを止めたい', at: NOW - DAY },
  ];
  const a = feedOf(raw);
  const b = feedOf([...raw].reverse());
  assert.deepEqual(a.map((p) => [p.cardKey, p.score, p.reason]), b.map((p) => [p.cardKey, p.score, p.reason]));
});

void test('命に関わる言葉が入った信号は、推定にも合う物が無い負にも使わない（願いの入口の窓口の案内に任せる）', () => {
  const raw = [{ source: 'pain-entrance', text: '死にたいくらい確定申告がつらい', at: NOW - DAY }, { source: 'eve-talk', text: '消えたい', at: NOW - DAY }];
  assert.equal(noahNeedIsCrisis(raw[0].text), true);
  assert.deepEqual(noahNeedSignals(raw, ALL, NOW), []);
  assert.equal(noahNeedIsCrisis('ドバイの不動産の相場'), false);
});
