// Eve のモデルの棚の台帳（task 247）。作業票 codex/tasks/247-eve-shelf-wiring.md の 10 章 L1〜L12。
// 設計: docs/noah/model-shelf-wiring-20261211.md の 2 章。
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  readShelfLedger, shelfDateJst, pickShelfLedger, shelfSponsorTier, shelfCandidates, shelfPriceRow, shelfCanonicalJson, shelfDigest,
} from '../lib/eve-shelf-ledger.ts';
import { chooseShelfModel } from '../lib/eve-model-shelf.ts';
import { NoahAgentError } from '../lib/noah-agent-upload.ts';

const SHA = 'a'.repeat(64), OTHER = 'b'.repeat(64), REC = 'c'.repeat(64);
const M20 = '@cf/openai/gpt-oss-20b', M120 = '@cf/openai/gpt-oss-120b';
const exam = (values = {}) => ({ examSet: 'extract-v1', examSetSha256: SHA, recordSha256: REC, measuredOn: '2026-12-12', passed: 10, total: 10, medianMs: 2100, costMilliYen: 12, ...values });
const row = (values = {}) => ({ stepRef: 'extract', modelRef: M20, place: 'cloud', ownerKind: 'provider', providerRef: 'cloudflare-workers-ai', exam: null, accepted30d: 0, attempts30d: 0, costMilliYen30d: 0, medianMs30d: 0, ...values });
const ledger = (values = {}) => ({
  schema: 'eve-shelf-ledger/1', month: '2026-12', markupBps: 3000, yenPerUsd: 157,
  steps: [{ stepRef: 'extract', nameJa: '抽出', examSet: 'extract-v1', examSetSha256: SHA }, { stepRef: 'plan', nameJa: '計画', examSet: 'plan-v1', examSetSha256: OTHER }],
  rows: [row(), row({ modelRef: M120 })],
  sponsors: [], prices: [],
  ...values,
});
const fails = (value, message) => assert.throws(() => readShelfLedger(value), NoahAgentError, message);

void test('L1: a correct ledger reads; unknown, missing and mistyped keys fail at every level', () => {
  const read = readShelfLedger(ledger());
  assert.equal(read.month, '2026-12');
  assert.equal(read.rows.length, 2);
  fails({ ...ledger(), extra: 1 }, 'top unknown');
  const { prices: _p, ...noPrices } = ledger(); fails(noPrices, 'top missing');
  fails(ledger({ markupBps: '3000' }), 'top type');
  fails(ledger({ steps: [{ ...ledger().steps[0], extra: 1 }] }), 'steps unknown');
  const { nameJa: _n, ...noName } = ledger().steps[0]; fails(ledger({ steps: [noName] }), 'steps missing');
  fails(ledger({ rows: [row({ extra: 1 })] }), 'rows unknown');
  const { exam: _e, ...noExam } = row(); fails(ledger({ rows: [noExam] }), 'rows missing');
  fails(ledger({ rows: [row({ attempts30d: '1' })] }), 'rows type');
  fails(ledger({ rows: [row({ exam: { ...exam(), extra: 1 } })] }), 'exam unknown');
  const { medianMs: _m, ...noMedian } = exam(); fails(ledger({ rows: [row({ exam: noMedian })] }), 'exam missing');
  fails(ledger({ rows: [row({ exam: exam({ total: '10' }) })] }), 'exam type');
  const sponsor = { providerRef: 'cloudflare-workers-ai', tier: 30, startsOn: '2026-12-01', endsOn: '2027-01-01', receiptRef: 'INV-1' };
  assert.equal(readShelfLedger(ledger({ sponsors: [sponsor] })).sponsors.length, 1);
  fails(ledger({ sponsors: [{ ...sponsor, extra: 1 }] }), 'sponsors unknown');
  const { receiptRef: _r, ...noReceipt } = sponsor; fails(ledger({ sponsors: [noReceipt] }), 'sponsors missing');
  fails(ledger({ sponsors: [{ ...sponsor, tier: '30' }] }), 'sponsors type');
  const price = { stepRef: 'extract', bucket: 'S', baselineModelRef: M20, baselineMilliYen: 1200, accepted: 25, attempts: 30, priceMilliYen: 1600 };
  assert.equal(readShelfLedger(ledger({ prices: [price] })).prices.length, 1);
  fails(ledger({ prices: [{ ...price, extra: 1 }] }), 'prices unknown');
  const { attempts: _a, ...noAttempts } = price; fails(ledger({ prices: [noAttempts] }), 'prices missing');
  fails(ledger({ prices: [{ ...price, bucket: 's' }] }), 'prices type');
  fails(null, 'not an object');
  fails(ledger({ schema: 'eve-shelf-ledger/2' }), 'schema');
  fails(ledger({ month: '2026-13' }), 'month');
});

void test('L2: duplicate steps, duplicate rows, unknown step rows, accepted > attempts and passed > total fail', () => {
  fails(ledger({ steps: [ledger().steps[0], ledger().steps[0]] }), 'duplicate step');
  fails(ledger({ rows: [row(), row()] }), 'duplicate row');
  assert.equal(readShelfLedger(ledger({ rows: [row(), row({ place: 'device' })] })).rows.length, 2);
  fails(ledger({ rows: [row({ stepRef: 'classify' })] }), 'step not in steps');
  fails(ledger({ rows: [row({ accepted30d: 2, attempts30d: 1 })] }), 'accepted > attempts');
  fails(ledger({ rows: [row({ exam: exam({ passed: 11 }) })] }), 'passed > total');
});

void test('L3: unfiltered model names are never on the shelf', () => {
  fails(ledger({ rows: [row({ modelRef: 'huihui-qwen3-4b-2507-abliterated:q4km-instruct-v1' })] }), 'catalog unfiltered');
  fails(ledger({ rows: [row({ modelRef: 'someone/model-abliterated-7b' })] }), 'abliterated word');
});

void test('L4: sponsor contracts are checked; back-to-back periods pass', () => {
  const s = (values = {}) => ({ providerRef: 'cloudflare-workers-ai', tier: 30, startsOn: '2026-12-01', endsOn: '2027-01-01', receiptRef: 'INV-1', ...values });
  const own = row({ modelRef: 'own-expert', ownerKind: 'own', providerRef: 'avokado' });
  fails(ledger({ sponsors: [s({ tier: 40 })] }), 'tier 40');
  fails(ledger({ sponsors: [s({ startsOn: '2026-12-02' })] }), 'not first day');
  fails(ledger({ sponsors: [s({ endsOn: '2026-12-01' })] }), 'ends before start');
  fails(ledger({ sponsors: [s({ receiptRef: '   ' })] }), 'blank receipt');
  fails(ledger({ rows: [row(), own], sponsors: [s({ providerRef: 'avokado' })] }), 'own provider');
  fails(ledger({ sponsors: [s({ providerRef: 'nobody' })] }), 'no rows');
  fails(ledger({ sponsors: [s(), s({ startsOn: '2026-12-01', endsOn: '2027-02-01', receiptRef: 'INV-2' })] }), 'overlap');
  assert.equal(readShelfLedger(ledger({ sponsors: [s(), s({ startsOn: '2027-01-01', endsOn: '2027-02-01', receiptRef: 'INV-2' })] })).sponsors.length, 2);
});

void test('L5: prices must be 0.1-yen multiples, have 20 accepted, and point at a provider cloud row of the same step', () => {
  const p = (values = {}) => ({ stepRef: 'extract', bucket: 'S', baselineModelRef: M20, baselineMilliYen: 1200, accepted: 25, attempts: 30, priceMilliYen: 1600, ...values });
  fails(ledger({ prices: [p({ priceMilliYen: 1650 })] }), 'unit');
  fails(ledger({ prices: [p({ accepted: 19 })] }), 'accepted 19');
  const own = row({ modelRef: 'own-expert', ownerKind: 'own', providerRef: 'avokado' });
  fails(ledger({ rows: [row(), own], prices: [p({ baselineModelRef: 'own-expert' })] }), 'own baseline');
  const planRow = row({ stepRef: 'plan', modelRef: 'plan-only' });
  fails(ledger({ rows: [row(), planRow], prices: [p({ baselineModelRef: 'plan-only' })] }), 'other step baseline');
  fails(ledger({ prices: [p(), p()] }), 'duplicate price');
});

void test('L6: examPassed and examScoreBps follow the hash and the full score', () => {
  const at = '2026-12-15';
  const one = (e) => shelfCandidates(readShelfLedger(ledger({ rows: [row({ exam: e })] })), 'extract', 'cloud', at)[0];
  assert.deepEqual([one(null).examPassed, one(null).examScoreBps], [false, 0]);
  const other = one(exam({ examSetSha256: OTHER }));
  assert.deepEqual([other.examPassed, other.examScoreBps], [false, 0]);
  const nine = one(exam({ passed: 9 }));
  assert.deepEqual([nine.examPassed, nine.examScoreBps], [false, 9000]);
  const ten = one(exam());
  assert.deepEqual([ten.examPassed, ten.examScoreBps], [true, 10000]);
  assert.deepEqual(shelfCandidates(readShelfLedger(ledger()), 'classify', 'cloud', at), []);
  assert.deepEqual(shelfCandidates(readShelfLedger(ledger()), 'extract', 'cloud', at).map((c) => c.modelRef), [M120, M20]);
});

void test('L7: medianSeconds uses 30-day data, then the exam, then 0; rounds up', () => {
  const at = '2026-12-15';
  const one = (values) => shelfCandidates(readShelfLedger(ledger({ rows: [row(values)] })), 'extract', 'cloud', at)[0].medianSeconds;
  assert.equal(one({ attempts30d: 1, medianMs30d: 4000, exam: exam({ medianMs: 2100 }) }), 4);
  assert.equal(one({ exam: exam({ medianMs: 2100 }) }), 3);
  assert.equal(one({}), 0);
  assert.equal(one({ exam: exam({ examSetSha256: OTHER, medianMs: 2100 }) }), 0);
  assert.equal(one({ attempts30d: 1, medianMs30d: 1001 }), 2);
});

void test('L8: sponsor tiers apply from the start day, not on the end day, and only to provider rows', () => {
  const s = { providerRef: 'cloudflare-workers-ai', tier: 50, startsOn: '2026-12-01', endsOn: '2027-01-01', receiptRef: 'INV-1' };
  const l = readShelfLedger(ledger({ sponsors: [s] }));
  assert.equal(shelfSponsorTier(l, 'cloudflare-workers-ai', '2026-12-01'), 50);
  assert.equal(shelfSponsorTier(l, 'cloudflare-workers-ai', '2026-12-31'), 50);
  assert.equal(shelfSponsorTier(l, 'cloudflare-workers-ai', '2027-01-01'), 0);
  assert.equal(shelfSponsorTier(l, 'cloudflare-workers-ai', '2026-11-30'), 0);
  const own = row({ modelRef: 'own-expert', ownerKind: 'own', providerRef: 'avokado' });
  const user = row({ modelRef: 'user-model', ownerKind: 'user', providerRef: 'someone' });
  const mixed = readShelfLedger(ledger({ rows: [row(), own, user], sponsors: [s] }));
  const byName = Object.fromEntries(shelfCandidates(mixed, 'extract', 'cloud', '2026-12-10').map((c) => [c.modelRef, c.sponsorTier]));
  assert.deepEqual(byName, { [M20]: 50, 'own-expert': 0, 'user-model': 0 });
});

void test('L9: shelfDateJst moves to the next day at 15:00 UTC, across months and years', () => {
  assert.equal(shelfDateJst(Date.UTC(2026, 11, 10, 14, 59, 59, 999)), '2026-12-10');
  assert.equal(shelfDateJst(Date.UTC(2026, 11, 10, 15, 0, 0)), '2026-12-11');
  assert.equal(shelfDateJst(Date.UTC(2026, 10, 30, 15, 0, 0)), '2026-12-01');
  assert.equal(shelfDateJst(Date.UTC(2026, 11, 31, 15, 0, 0)), '2027-01-01');
  assert.equal(shelfDateJst(Date.UTC(2026, 11, 31, 14, 59, 0)), '2026-12-31');
});

void test('L10: pickShelfLedger uses the newest month at or before the date', () => {
  const dec = readShelfLedger(ledger()), jan = readShelfLedger(ledger({ month: '2027-01' }));
  assert.equal(pickShelfLedger([jan, dec], '2026-12-31'), dec);
  assert.equal(pickShelfLedger([dec, jan], '2027-01-01'), jan);
  assert.equal(pickShelfLedger([dec, jan], '2026-11-30'), null);
  assert.equal(pickShelfLedger([dec, jan], '2027-03-05'), jan);
  assert.equal(pickShelfLedger([], '2027-03-05'), null);
});

void test('L11: shelfDigest ignores key order and whitespace but not array order', async () => {
  const a = { b: 1, a: [1, 2, { y: 1, x: 2 }] }, b = JSON.parse('{ "a" : [1, 2, {"x":2,   "y":1}], "b": 1 }');
  assert.equal(shelfCanonicalJson(a), '{"a":[1,2,{"x":2,"y":1}],"b":1}');
  assert.equal(await shelfDigest(a), await shelfDigest(b));
  assert.match(await shelfDigest(a), /^[a-f0-9]{64}$/);
  assert.notEqual(await shelfDigest({ a: [1, 2] }), await shelfDigest({ a: [2, 1] }));
});

void test('L12: the ledger feeds chooseShelfModel end to end', () => {
  const s = { providerRef: 'sponsor-co', tier: 100, startsOn: '2026-12-01', endsOn: '2027-01-01', receiptRef: 'INV-9' };
  const base = row({ exam: exam({ medianMs: 3000 }) });
  const fast = row({ modelRef: 'sponsor/fast', providerRef: 'sponsor-co', exam: exam({ medianMs: 1000 }) });
  const sponsoredSlow = row({ modelRef: 'sponsor/slow', providerRef: 'sponsor-co', exam: exam({ medianMs: 5000 }) });
  // (a) どちらも 10/10、検収の記録なし → 速い方。
  const a = readShelfLedger(ledger({ rows: [base, fast] }));
  const ca = chooseShelfModel(shelfCandidates(a, 'extract', 'cloud', '2026-12-10'), { sponsorOpen: false });
  assert.equal(ca.chosen.modelRef, 'sponsor/fast'); assert.equal(ca.sponsored, false);
  // (b) 契約が有効でも、検収の記録が無ければ柵が立たず、広告は効かない。
  const b = readShelfLedger(ledger({ rows: [base, sponsoredSlow], sponsors: [s] }));
  const cb = chooseShelfModel(shelfCandidates(b, 'extract', 'cloud', '2026-12-10'), { sponsorOpen: true });
  assert.equal(cb.chosen.modelRef, M20); assert.equal(cb.sponsored, false);
  // (c) 両方に検収の記録が 20 件以上、実費が同じ幅、契約が有効 → 契約のある提供元。
  const counted = { accepted30d: 25, attempts30d: 25, costMilliYen30d: 2500, medianMs30d: 1000 };
  const c = readShelfLedger(ledger({ rows: [row({ ...counted, exam: exam() }), row({ ...counted, modelRef: 'sponsor/slow', providerRef: 'sponsor-co', medianMs30d: 5000, exam: exam() })], sponsors: [s] }));
  const cc = chooseShelfModel(shelfCandidates(c, 'extract', 'cloud', '2026-12-10'), { sponsorOpen: true });
  assert.equal(cc.chosen.modelRef, 'sponsor/slow'); assert.equal(cc.sponsored, true);
  // (d) 同じ台帳でも、契約の期間の外の日は広告が効かない。
  const cd = chooseShelfModel(shelfCandidates(c, 'extract', 'cloud', '2027-01-05'), { sponsorOpen: true });
  assert.equal(cd.chosen.modelRef, M20); assert.equal(cd.sponsored, false);
  assert.equal(shelfPriceRow(c, 'extract', 'S'), null);
});
