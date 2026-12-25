// 掲載中の Agent の詳細の「一番上の箱」と「相場とニュース」の式（lib/noah-detail-top.ts）と、売り買いの段階（lib/noah-market-phase.ts）。
// 作業票 297（旧 292）。設計: docs/noah/memo-20261214-design.md の 3 章・4.1。
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  NOAH_DETAIL_TOP_DEFAULT, NOAH_DETAIL_TOP_SAMPLES, noahClip, noahDetailComments, noahDetailDemo, noahDetailDoing, noahDetailHolders, noahDetailOutcome, noahDetailLine, noahDetailQuality, noahDetailStanding,
  noahDetailTopParam, noahDetailTopSample, noahDetailUses, noahDetailView, noahGlanceNews, noahGlanceOutlook, noahGlanceShown, noahJstMonth, noahSparkPath,
} from '../lib/noah-detail-top.ts';
import { NOAH_MARKET_PHASE_ERROR, noahMarketOrderAllowed, noahMarketPhase } from '../lib/noah-market-phase.ts';

const NOW = Date.UTC(2026, 11, 14, 3);

void test('297: the samples are a, b, c and d; the default is a; unknown values fall back to the default', () => {
  assert.deepEqual(NOAH_DETAIL_TOP_SAMPLES, ['a', 'b', 'c', 'd']);
  assert.equal(NOAH_DETAIL_TOP_DEFAULT, 'a');
  for (const value of ['a', 'b', 'c']) assert.equal(noahDetailTopParam(value), value);
  for (const value of ['', 'A', null, undefined, ['a'], 1]) assert.equal(noahDetailTopParam(value), null);
  assert.equal(noahDetailTopSample(null, { demo: null }), 'a');
  assert.equal(noahDetailView('market'), 'market');
  for (const value of ['Market', '', undefined, ['market']]) assert.equal(noahDetailView(value), null);
});

void test('297: sample b falls back to a when the Agent has no example, starter or pin; the material order is example, starter, pin', () => {
  const pin = { give: '写真', get: '動く絵' };
  const example = { input: '東京駅から次の電車', output: '10:02 発 山手線' };
  assert.deepEqual(noahDetailDemo({ example, starter: { input: 'x' }, pin }), { give: example.input, get: example.output, source: 'example' });
  assert.deepEqual(noahDetailDemo({ starter: { input: '家を探して' }, pin }), { give: '家を探して', get: '動く絵', source: 'starter' });
  assert.deepEqual(noahDetailDemo({ starter: { input: '家を探して' }, summary: 'Finds homes.' }), { give: '家を探して', get: 'Finds homes.', source: 'starter' });
  assert.deepEqual(noahDetailDemo({ pin }), { give: '写真', get: '動く絵', source: 'pin' });
  assert.equal(noahDetailDemo({ summary: 'Only a summary.' }), null);
  assert.equal(noahDetailTopSample('b', { demo: null }), 'a');
  assert.equal(noahDetailTopSample('b', { demo: noahDetailDemo({ pin }) }), 'b');
  assert.equal(noahDetailTopSample('c', { demo: null }), 'c');
});

void test('297: counts are never invented: holders come from the Pass, else users, and hide under 1; comments come from the feedback summary', () => {
  assert.equal(noahDetailHolders({ pass: { holders: 12 }, users: 40 }), 12);
  assert.equal(noahDetailHolders({ pass: null, users: 3 }), 3);
  assert.equal(noahDetailHolders({ pass: { holders: 0 }, users: 40 }), null);
  assert.equal(noahDetailHolders({ users: 0 }), null);
  assert.equal(noahDetailHolders({}), null);
  assert.equal(noahDetailHolders({ users: 1.5 }), null);
  assert.equal(noahDetailComments({ comments: 7 }), 7);
  assert.equal(noahDetailComments({ comments: 0 }), 0);
  assert.equal(noahDetailComments(null), null);
  assert.equal(noahDetailComments({ comments: -1 }), null);
});

void test('297: the one sentence of sample a is the pin exchange, else the first 60 characters of the description', () => {
  assert.deepEqual(noahDetailLine({ pin: { give: 'A', get: 'B' }, summary: 'x' }), { give: 'A', get: 'B' });
  const long = 'あ'.repeat(80);
  assert.deepEqual(noahDetailLine({ summary: long }), { text: `${'あ'.repeat(60)}…` });
  assert.deepEqual(noahDetailLine({ summary: '短い説明。' }), { text: '短い説明。' });
  assert.equal(noahDetailLine({ summary: '  ' }), null);
  assert.equal(noahClip('a  b\nc', 10), 'a b c');
});

void test('297: the box of sample c lists at most three distinct uses', () => {
  assert.deepEqual(noahDetailUses(['検索', null, '検索', ' 予約 ', '', '取消', '変更']), ['検索', '予約', '取消']);
  assert.deepEqual(noahDetailUses([]), []);
});

void test('297: the glance shows the outlook of the default month and says 今月 only for the current Japan month', () => {
  const market = (month, extra = {}) => ({ month, closesAt: NOW + 1e9, resolvesAt: NOW + 2e9, outcome: null, open: true, yes: 0, no: 0, revision: 0, heldYes: 0, heldNo: 0, threshold: 20, ...extra });
  assert.equal(noahJstMonth(Date.UTC(2026, 11, 31, 16)), '2027-01');
  const next = noahGlanceOutlook([market('2027-01')], NOW);
  assert.deepEqual([next.month, next.percent, next.current], ['2027-01', 50, false]);
  const current = noahGlanceOutlook([market('2026-12', { yes: 30 })], NOW);
  assert.equal(current.current, true);
  assert.ok(current.percent > 50);
  assert.equal(noahGlanceOutlook([], NOW), null);
});

void test('297: news lines come only from records, newest first, at most three; the version line has no date and comes last', () => {
  const activity = [
    { side: 'yes', quantity: 10, costMilli: 5000, placedAt: NOW - 1000 },
    { side: 'no', quantity: -2, costMilli: -800, placedAt: NOW - 5000 },
    { side: 'yes', quantity: 0, costMilli: 0, placedAt: NOW },
  ];
  const news = noahGlanceNews({ activity, comment: { content: 'とても便利でした。'.repeat(10), createdAt: NOW - 3000 }, version: 3 });
  assert.deepEqual(news.map((line) => line.kind), ['trade', 'comment', 'trade']);
  assert.deepEqual(news[0], { kind: 'trade', at: NOW - 1000, buy: true, side: 'yes', units: 10 });
  assert.equal(news[2].buy, false);
  assert.equal(Array.from(news[1].text).length, 41);
  assert.deepEqual(noahGlanceNews({ version: 2 }), [{ kind: 'version', at: null, version: 2 }]);
  assert.deepEqual(noahGlanceNews({ version: 1 }), []);
  assert.deepEqual(noahGlanceNews({}), []);
  assert.equal(noahGlanceShown({ markets: [], news: [] }), false);
  assert.equal(noahGlanceShown({ markets: [], news: [{ kind: 'version', at: null, version: 2 }] }), true);
});

void test('297: the sparkline stays inside its box and draws a flat middle line without history', () => {
  assert.equal(noahSparkPath([], 120, 40), 'M0,20L120,20');
  const d = noahSparkPath([{ t: 0, p: 0 }, { t: 5, p: 1 }, { t: 10, p: 0.5 }], 120, 40);
  assert.equal(d, 'M0,38L60,2L120,20');
});

void test('297: only NOAH_MARKET_PHASE=2 opens phase 2; phase 1 lets holders sell but refuses buys with market-phase', () => {
  assert.equal(noahMarketPhase('2'), 2);
  for (const value of [undefined, '', '1', 'on', 'true', 2, ' 3']) assert.equal(noahMarketPhase(value), 1);
  assert.equal(noahMarketOrderAllowed(1, 5), false);
  assert.equal(noahMarketOrderAllowed(1, -5), true);
  assert.equal(noahMarketOrderAllowed(2, 5), true);
  assert.equal(NOAH_MARKET_PHASE_ERROR, 'market-phase');
});

void test('297: before the browser has loaded a language table, the detail facts (道具・人・相手のサーバー) are returned as they are instead of recursing forever', async () => {
  const { noahTranslateWith } = await import('../lib/noah-i18n-core.ts');
  for (const text of ['相手のサーバー（mcp.example）', '道具 3 個', '41 人が利用', '最後に確かめた日 12/12']) {
    assert.equal(noahTranslateWith({}, 'en', text), text);
    assert.equal(noahTranslateWith({}, 'ar', text), text);
  }
  assert.equal(noahTranslateWith({ '相手のサーバー（{host}）': 'Provider server ({host})' }, 'en', '相手のサーバー（mcp.example）'), 'Provider server (mcp.example)');
});


void test('324: sample d is opt-in and preserves d even without demo material', () => {
  assert.equal(noahDetailTopParam('d'), 'd');
  for (const input of ['e', 'D', '', null]) assert.equal(noahDetailTopParam(input), null);
  assert.equal(noahDetailTopSample('d', { demo: null }), 'd');
});

void test('324: only valid observed deposits and complete costs become amounts', () => {
  const source = { kind: 'owner-observations', state: 'observed', paidYen: 12300, matchedWorkCount: 2, pendingWorkCount: 1, costYen: 300, netYen: 12000 };
  const read = (overrides, status = 200) => noahDetailOutcome({ status, observation: { ...source, ...overrides } });
  assert.deepEqual(read({}, 401), { kind: 'signed-out' });
  assert.deepEqual(read({}, 500), { kind: 'unknown' });
  assert.deepEqual(read({ kind: 'estimate' }), { kind: 'unknown' });
  assert.deepEqual(read({}), { kind: 'paid', paidYen: 12300, partial: false, matched: 2, pending: 1, costYen: 300, netYen: 12000 });
  assert.equal(read({ paidYen: 0 }).paidYen, 0);
  assert.equal(read({ state: 'partial' }).partial, true);
  assert.deepEqual(read({ state: 'unobserved' }), { kind: 'none', pending: 1 });
  assert.deepEqual(read({ paidYen: null }), { kind: 'none', pending: 1 });
  assert.deepEqual(read({ state: 'over-limit' }), { kind: 'over-limit' });
  for (const paidYen of [-1, 1.25, '12300']) assert.deepEqual(read({ paidYen }), { kind: 'unknown' });
  assert.deepEqual([read({ costYen: null }).costYen, read({ costYen: null }).netYen], [null, null]);
  assert.equal(read({ netYen: -100 }).netYen, -100);
});

void test('324: doing prefers clipped standing text, falls back to pending, and hides future timestamps', () => {
  assert.deepEqual(noahDetailDoing({ standing: { text: ' 仕事を  読む ', at: NOW - 60 }, pending: 2, now: NOW }), { text: '仕事を 読む', at: NOW - 60 });
  assert.deepEqual(noahDetailDoing({ standing: { text: '  ', at: NOW }, pending: 3, now: NOW }), { pending: 3 });
  assert.deepEqual(noahDetailDoing({ pending: 3, now: NOW }), { pending: 3 });
  assert.equal(noahDetailDoing({ now: NOW }), null);
  assert.deepEqual(noahDetailDoing({ standing: { text: '照合', at: NOW + 60 }, now: NOW }), { text: '照合', at: null });
});

// W-noah-detail-2（docs/precedents/rulings/noah-detail.md の 7 章）
const SCOPE = `owner-v1:${'a'.repeat(64)}`;
const notice = (extra = {}) => ({ id: 'm', agentId: 'agent-1', kind: 'report', code: null, title: '募集を読みました', body: '本文', question: null, state: 'new', createdAt: NOW - 600_000, ...extra });
const standing = (messages, extra = {}) => noahDetailStanding({ view: { open: true, ownerScope: SCOPE, agents: [{ agentId: 'agent-1', state: 'on' }], messages, ...extra }, ownerScope: SCOPE, agentId: 'agent-1', now: NOW,
  codeText: (code) => ({ failures: '止めました。', 'ask-expired': '質問を取り消しました。' })[code] ?? null });

void test('R-noah-detail-03: the current notice is the newest one of this Agent and this owner, and only one', () => {
  const others = notice({ agentId: 'agent-2', title: '別の Agent', createdAt: NOW });
  assert.deepEqual(standing([others, notice(), notice({ title: '新しい', createdAt: NOW - 1000 }), notice({ title: '捨てた', state: 'dropped', createdAt: NOW })]), { text: '新しい', at: NOW - 1000, fixed: false });
  // 別の人の印・印が無い・開いていない・当たる行が無い・形が違う時は、出さない。
  assert.equal(standing([notice()], { ownerScope: `owner-v1:${'b'.repeat(64)}` }), null);
  assert.equal(noahDetailStanding({ view: { open: true, ownerScope: null, messages: [notice()] }, ownerScope: null, agentId: 'agent-1', now: NOW, codeText: () => null }), null);
  assert.equal(standing([notice()], { open: false }), null);
  assert.equal(standing([others]), null);
  for (const messages of [undefined, null, 'x', [null], [notice({ createdAt: Number.NaN })]]) assert.equal(standing(messages), null);
});

void test('R-noah-detail-03: asks and fixed notices have their own text; without a notice only the count remains', () => {
  assert.deepEqual(standing([notice({ kind: 'ask', question: 'どちらにしますか？' })]), { text: 'どちらにしますか？', at: NOW - 600_000, fixed: false });
  assert.deepEqual(standing([notice({ kind: 'ask', question: 'どちら？', state: 'expired' })]), { text: '質問を取り消しました。', at: NOW - 600_000, fixed: true });
  assert.deepEqual(standing([notice({ kind: 'notice', code: 'failures', title: '' })]), { text: '止めました。', at: NOW - 600_000, fixed: true });
  assert.equal(standing([notice({ kind: 'notice', code: 'new-code', title: '', body: '' })]), null);
  assert.deepEqual(noahDetailDoing({ standing: standing([]), pending: 2, now: NOW }), { pending: 2 });
});

void test('R-noah-detail-03: a stopped Agent or a notice older than 24 hours is not called current', () => {
  for (const agents of [[], undefined, [{ agentId: 'agent-1', state: 'paused' }], [{ agentId: 'agent-1', state: 'attention' }], [{ agentId: 'agent-2', state: 'on' }]]) assert.equal(standing([notice()], { agents }), null);
  const day = 24 * 3_600_000;
  assert.equal(standing([notice({ createdAt: NOW - day })])?.at, NOW - day);
  assert.equal(standing([notice({ createdAt: NOW - day - 1 })]), null);
});

void test('R-noah-detail-13: quality words come only from the handshake record; no record, an unknown level or a blocked Agent gives none, and there is no score', () => {
  assert.deepEqual(noahDetailQuality({ level: 1, badge: 'unverified' }), ['responded']);
  assert.deepEqual(noahDetailQuality({ level: 2, badge: 'one_click' }), ['responded', 'returned']);
  assert.deepEqual(noahDetailQuality({ level: 2 }), ['responded', 'returned']);
  for (const [index, level] of [0, undefined, null, '1', '2', 3, -1, 1.5, Number.NaN, Infinity, true, [2], { level: 2 }].entries()) assert.deepEqual(noahDetailQuality({ level, badge: 'one_click' }), [], `case ${index}`);
  for (const level of [0, 1, 2]) assert.deepEqual(noahDetailQuality({ level, badge: 'blocked' }), []);
  assert.deepEqual(noahDetailQuality({}), []);
  // 返すのは、決まった 2 つの言葉の名前だけ（数や点は返さない）。
  for (const word of noahDetailQuality({ level: 2 })) assert.match(word, /^(?:responded|returned)$/u);
  // 既定の見本は、この作業で変えていない。
  assert.equal(NOAH_DETAIL_TOP_DEFAULT, 'a');
});
