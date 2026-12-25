// 定期便の台帳（task 124）。仕様: docs/noah/spec-124-teikibin-ledger.md の 10 章の表を、上から順に確かめる。
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseNoahTeikibinFlags,
  teikibinClose,
  teikibinCode,
  teikibinIdentityKey,
  teikibinMonth,
  teikibinMonthOf,
  teikibinNewCode,
  teikibinPreviousMonth,
} from '../lib/noah-teikibin.ts';
import { NOW, REVIEWER, teikibinFixture } from './fixtures/noah/teikibin.mjs';

const P1 = '00000000-0000-4000-8000-0000000000a1';
const P2 = '00000000-0000-4000-8000-0000000000a2';
const P3 = '00000000-0000-4000-8000-0000000000a3';
const sums = (values) => ({ income: 0, refund: 0, platform_fee: 0, direct_cost: 0, creator_share: 0, ...values });
const base = { month: '2026-11', form: 'cash', reserveBps: 0, dividendBps: 5000, planPriceMinor: null, contributions: [], people: [] };
const total = (lines, pick) => lines.reduce((sum, line) => sum + pick(line), 0);

void test('close math: shares add up to cash, fees are paid even when the surplus is negative, a zero rate shares nothing, everyone gets the same amount and the remainder is carried', () => {
  // 入金 100,000 − 手数料 10,000 − 実費 20,000 − 作った人の分 10,000 − 予備 10,000 − 作業料 5,000 = 余剰 45,000。半分を 3 人で等分。
  const result = teikibinClose({
    ...base,
    reserveBps: 1000,
    sums: sums({ income: 100_000, platform_fee: 10_000, direct_cost: 20_000, creator_share: 10_000 }),
    contributions: [{ id: '00000000-0000-4000-8000-0000000000c1', personId: P1, kind: 'compute', units: 10, rate: 500 }],
    people: [{ id: P1, planOptIn: false }, { id: P2, planOptIn: false }, { id: P3, planOptIn: false }],
  });
  assert.equal(result.settlement.surplusMinor, 45_000);
  assert.equal(result.settlement.dividendPoolMinor, 22_500);
  assert.equal(result.settlement.companyMinor, 22_500);
  assert.deepEqual(result.lines.map((line) => [line.personId, line.feeMinor, line.dividendMinor, line.cashMinor]), [
    [P1, 5000, 7500, 12_500],
    [P2, 0, 7500, 7500],
    [P3, 0, 7500, 7500],
  ]);
  const s = result.settlement;
  assert.equal(total(result.lines, (line) => line.cashMinor) + 10_000 + 30_000 + s.reserveMinor + s.companyMinor, 100_000);

  const zero = teikibinClose({ ...base, dividendBps: 0, sums: sums({ income: 50_000 }), people: [{ id: P1, planOptIn: false }] });
  assert.equal(zero.lines[0].dividendMinor, 0);
  assert.equal(zero.lines[0].payoutState, 'none');
  assert.equal(zero.settlement.companyMinor, 50_000);

  const short = teikibinClose({
    ...base,
    sums: sums({ income: 10_000, direct_cost: 20_000 }),
    contributions: [{ id: '00000000-0000-4000-8000-0000000000c2', personId: P2, kind: 'judgment', units: 1, rate: 5000 }],
    people: [{ id: P1, planOptIn: false }, { id: P2, planOptIn: false }],
  });
  assert.equal(short.settlement.dividendPoolMinor, 0);
  assert.equal(short.settlement.companyShortfallMinor, 15_000);
  assert.deepEqual(short.lines.map((line) => [line.personId, line.feeMinor, line.cashMinor]), [[P1, 0, 0], [P2, 5000, 5000]]);

  const remainder = teikibinClose({ ...base, dividendBps: 10_000, sums: sums({ income: 10 }), people: [{ id: P3, planOptIn: false }, { id: P1, planOptIn: false }, { id: P2, planOptIn: false }] });
  // 2026-12-25（R-noah-distribution-01）: 全員に同じ額。割り切れない 1 円は、ID の若い人に寄せず、次の月へ回す。
  assert.deepEqual(remainder.lines.map((line) => [line.personId, line.dividendMinor]), [[P1, 3], [P2, 3], [P3, 3]]);
  assert.deepEqual([remainder.settlement.dividendPoolMinor, remainder.settlement.carryOutMinor], [10, 1]);
  assert.throws(() => teikibinClose({ ...base, sums: sums({ income: 100, refund: 101 }) }), /返金が入金を超えています/);
});

void test('the paid plan is taken only when the share covers the price, and goods months move the share but never the work fee', () => {
  const input = {
    ...base,
    dividendBps: 10_000,
    planPriceMinor: 3000,
    sums: sums({ income: 9000 }),
    contributions: [{ id: '00000000-0000-4000-8000-0000000000c3', personId: P1, kind: 'compute', units: 2, rate: 1000 }],
    people: [{ id: P1, planOptIn: true }, { id: P2, planOptIn: true }, { id: P3, planOptIn: false }],
  };
  // 余剰 7,000 を 3 人で: 2334・2333・2333。値段 3,000 に届かないので、誰も差し引かない。
  const short = teikibinClose(input);
  assert.deepEqual(short.lines.map((line) => line.deductionMinor), [0, 0, 0]);
  assert.deepEqual(short.lines.map((line) => line.paidPlan), [0, 0, 0]);
  // 余剰 18,000 を 3 人で 6,000 ずつ。有料を選んだ 2 人だけ 3,000 を差し引く。
  const cash = teikibinClose({ ...input, sums: sums({ income: 20_000 }) });
  assert.deepEqual(cash.lines.map((line) => [line.deductionMinor, line.paidPlan, line.cashMinor, line.goodsMinor]), [
    [3000, 1, 2000 + 3000, 0],
    [3000, 1, 3000, 0],
    [0, 0, 6000, 0],
  ]);
  assert.equal(cash.deductionsMinor, 6000);
  const goods = teikibinClose({ ...input, form: 'goods', sums: sums({ income: 20_000 }) });
  assert.deepEqual(goods.lines.map((line) => [line.cashMinor, line.goodsMinor, line.payoutState, line.goodsState]), [
    [2000, 3000, 'pending', 'pending'],
    [0, 3000, 'none', 'pending'],
    [0, 6000, 'none', 'pending'],
  ]);
  for (const result of [short, cash, goods]) {
    assert.equal(
      total(result.lines, (line) => line.cashMinor + line.goodsMinor + line.deductionMinor),
      total(result.lines, (line) => line.feeMinor + line.dividendMinor),
    );
  }
});

void test('months, codes, switches and identity keys are read strictly', async () => {
  assert.equal(teikibinMonthOf(NOW), '2026-12');
  assert.equal(teikibinMonthOf(Date.UTC(2026, 10, 30, 15)), '2026-12'); // 11/30 15:00 UTC = 12/1 0:00 JST
  assert.equal(teikibinPreviousMonth('2027-01'), '2026-12');
  assert.equal(teikibinMonth('2026-11', NOW), '2026-11');
  for (const bad of ['2025-12', '2027-01', '2026-13', '2026-1', 202611, null]) assert.throws(() => teikibinMonth(bad, NOW), /月を確かめてください/);
  assert.match(teikibinNewCode(), /^[ABCDEFGHJKMNPQRSTUVWXYZ2-9]{4}-[ABCDEFGHJKMNPQRSTUVWXYZ2-9]{4}$/u);
  assert.equal(teikibinCode(' k7qm 2xpa '), 'K7QM-2XPA');
  assert.throws(() => teikibinCode('K7QM-2XP0'), /受け取り番号/);
  assert.deepEqual(parseNoahTeikibinFlags({}), { open: false, key: null, warnings: [] });
  assert.equal(parseNoahTeikibinFlags({ NOAH_TEIKIBIN: 'yes' }).open, false);
  assert.match(parseNoahTeikibinFlags({ NOAH_TEIKIBIN: 'yes' }).warnings[0], /true か false/);
  assert.equal(parseNoahTeikibinFlags({ NOAH_TEIKIBIN_KEY: 'short' }).key, null);
  // 空白・ハイフン・全角の違いでは、同じ口座が別人に見えない。方式が違えば、別の鍵。
  const key = 'k'.repeat(40);
  assert.equal(await teikibinIdentityKey(key, 'bank_account', '０００１ - 123 4567'), await teikibinIdentityKey(key, 'bank_account', '0001-1234567'));
  assert.notEqual(await teikibinIdentityKey(key, 'bank_account', '0001-1234567'), await teikibinIdentityKey(key, 'esim_line', '0001-1234567'));
});

void test('records are idempotent by reference, refuse a different body, and can be recorded again after a void', async (t) => {
  const f = teikibinFixture(t);
  const entry = { action: 'entry', month: '2026-11', kind: 'income', amount: 39_500, source: 'noah', reference: 'noah:order-1', note: '3件' };
  const first = await f.operator(entry);
  assert.equal(first.status, 200);
  const again = await f.operator(entry);
  assert.equal(again.body.entry.id, first.body.entry.id);
  const changed = await f.operator({ ...entry, amount: 40_000 });
  assert.equal(changed.status, 409);
  assert.match(changed.body.error, /違う内容/);
  assert.equal((await f.operator({ action: 'void-entry', id: first.body.entry.id, reason: '金額の打ち間違い' })).status, 200);
  f.advance(60_000);
  const fixed = await f.operator({ ...entry, amount: 40_000 });
  assert.equal(fixed.status, 200);
  assert.notEqual(fixed.body.entry.id, first.body.entry.id);
  const detail = await f.call(REVIEWER, 'GET', '?month=2026-11');
  assert.equal(detail.body.sums.income, 40_000);
  assert.deepEqual(detail.body.entries.map((row) => [row.amountMinor, row.voided]), [[40_000, false], [39_500, true]]);
});

void test('closed months are frozen, future months are refused, the running month cannot close, and an earlier month cannot close after a later one', async (t) => {
  const f = teikibinFixture(t);
  await f.member('alice');
  assert.equal((await f.operator({ action: 'entry', month: '2026-11', kind: 'income', amount: 10_000, source: 'noah', reference: 'n-1' })).status, 200);
  assert.equal((await f.operator({ action: 'entry', month: '2027-01', kind: 'income', amount: 10_000, source: 'noah', reference: 'n-2' })).status, 400);
  const running = await f.close('2026-12');
  assert.equal(running.status, 409);
  assert.match(running.body.error, /月が終わってから/);
  assert.equal((await f.close('2026-11')).status, 200);
  const frozen = await f.operator({ action: 'entry', month: '2026-11', kind: 'income', amount: 5, source: 'noah', reference: 'n-3' });
  assert.equal(frozen.status, 409);
  assert.match(frozen.body.error, /締めた月は変えられません/);
  const earlier = await f.close('2026-10');
  assert.equal(earlier.status, 409);
  assert.match(earlier.body.error, /後の月が締めてあります/);
  assert.equal((await f.close('2026-11')).status, 409);
});

void test('only verified people who are not revoked share; one bank account verifies one code; the raw value is never stored; no key means no verification', async (t) => {
  const f = teikibinFixture(t);
  const alice = await f.member('alice', '0001-001-7654321');
  const bob = await f.member('bob');
  const carol = (await f.post('carol', { action: 'join' })).body.person.code;
  const dave = (await f.post('dave', { action: 'join' })).body.person.code;
  // 同じ口座（書き方だけ違う）で、別の番号は確かめない。
  const twice = await f.operator({ action: 'verify', code: dave, method: 'bank_account', identity: '0001 001 7654321' });
  assert.equal(twice.status, 409);
  assert.match(twice.body.error, /この口座は、もう別の受け取り番号/);
  assert.equal((await f.operator({ action: 'revoke', code: bob, reason: '重複の申し込み' })).status, 200);
  for (const row of f.sql.prepare('SELECT * FROM noah_teikibin_people').all()) {
    for (const value of Object.values(row)) assert.doesNotMatch(String(value), /7654321/);
  }
  await f.operator({ action: 'entry', month: '2026-11', kind: 'income', amount: 10_000, source: 'noah', reference: 'n-1' });
  const closed = await f.close('2026-11', { dividend: 10_000 });
  assert.equal(closed.body.month.people, 1);
  const lines = await f.call(REVIEWER, 'GET', '?payouts=2026-11');
  assert.deepEqual(lines.body.lines.map((line) => [line.code, line.dividendMinor]), [[alice, 10_000]]);
  assert.equal(carol.length, 9);
  const noKey = teikibinFixture(t, { key: null });
  const code = (await noKey.post('erin', { action: 'join' })).body.person.code;
  const refused = await noKey.operator({ action: 'verify', code, method: 'bank_account', identity: '0001-1' });
  assert.equal(refused.status, 503);
  assert.match(refused.body.error, /NOAH_TEIKIBIN_KEY/);
});

void test('a close needs the digest the operator previewed; a record added after the preview refuses it', async (t) => {
  const f = teikibinFixture(t);
  await f.member('alice');
  await f.operator({ action: 'entry', month: '2026-11', kind: 'income', amount: 10_000, source: 'noah', reference: 'n-1' });
  const preview = await f.call(REVIEWER, 'GET', '?preview=2026-11&form=cash&reserve=0&dividend=5000');
  assert.equal(preview.status, 200);
  assert.deepEqual(preview.body.problems, []);
  assert.equal(preview.body.sample[0].dividendMinor, 5000);
  await f.operator({ action: 'entry', month: '2026-11', kind: 'direct_cost', amount: 2000, source: 'cloud', reference: 'cloud-11' });
  const stale = await f.operator({ action: 'close', month: '2026-11', form: 'cash', reserveBps: 0, dividendBps: 5000, planPrice: null, digest: preview.body.digest });
  assert.equal(stale.status, 409);
  assert.match(stale.body.error, /記録が変わりました/);
  const fresh = await f.close('2026-11');
  assert.equal(fresh.status, 200);
  assert.equal(fresh.body.month.poolMinor, 4000);
});

void test('an interrupted close resumes from the saved result, even if someone is verified in between', async (t) => {
  const f = teikibinFixture(t);
  for (const owner of ['alice', 'bob', 'carol']) await f.member(owner);
  await f.operator({ action: 'entry', month: '2026-11', kind: 'income', amount: 9000, source: 'noah', reference: 'n-1' });
  f.hooks.failBatch = () => true;
  const broken = await f.close('2026-11', { dividend: 10_000 });
  assert.equal(broken.status, 503);
  assert.equal(f.sql.prepare("SELECT state FROM noah_teikibin_months WHERE month='2026-11'").get().state, 'closing');
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_teikibin_lines').get().n, 0);
  // 止まっている間は、その月に書けない。確かめた人が増えても、締めの結果は変わらない。
  assert.equal((await f.operator({ action: 'entry', month: '2026-11', kind: 'income', amount: 1, source: 'noah', reference: 'n-2' })).status, 409);
  await f.member('dave');
  f.hooks.failBatch = undefined;
  const resumed = await f.operator({ action: 'close', month: '2026-11', form: 'cash', reserveBps: 0, dividendBps: 10_000, planPrice: null, digest: 'f'.repeat(64) });
  assert.equal(resumed.status, 200);
  assert.equal(resumed.body.month.state, 'closed');
  assert.deepEqual(f.sql.prepare('SELECT dividend_minor AS d FROM noah_teikibin_lines ORDER BY person_id').all().map((row) => row.d), [3000, 3000, 3000]);
});

void test('closing writes many people in bounded batches', async (t) => {
  const f = teikibinFixture(t);
  const insert = f.sql.prepare("INSERT INTO noah_teikibin_people(id, owner_id, code, identity_key, method, verified_by, verified_at, created_at) VALUES (?, ?, ?, ?, 'bank_account', 'op', 1, 1)");
  for (let i = 0; i < 1000; i++) {
    const n = String(i).padStart(4, '0');
    insert.run(`00000000-0000-4000-8000-00000000${n}`, `owner-${n}`, `AAAA-${['2', '3', '4', '5', '6', '7', '8', '9'][i % 8]}${'ABCDEFGH'[Math.floor(i / 8) % 8]}${'JKMNPQRS'[Math.floor(i / 64) % 8]}${'TUVWXYZ2'[Math.floor(i / 512) % 8]}`, n.padStart(64, '0'));
  }
  await f.operator({ action: 'entry', month: '2026-11', kind: 'income', amount: 1_000_000, source: 'noah', reference: 'n-1' });
  f.batches.length = 0; // 入金の記録（行と、入金の元）の batch は数えない。締めの batch だけを見る。
  const closed = await f.close('2026-11', { dividend: 10_000 });
  assert.equal(closed.status, 200);
  assert.equal(closed.body.month.people, 1000);
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n, SUM(dividend_minor) AS d FROM noah_teikibin_lines').get().d, 1_000_000);
  // 1 文 9 人 → 112 文 → 45 文ずつ 3 回の batch。
  assert.deepEqual(f.batches, [45, 45, 22]);
});

void test('payouts are marked paid once with a unique transfer number; hold, release, goods and the CSV follow the states', async (t) => {
  const f = teikibinFixture(t);
  const alice = await f.member('alice');
  const bob = await f.member('bob');
  await f.operator({ action: 'entry', month: '2026-10', kind: 'income', amount: 4000, source: 'noah', reference: 'n-10' });
  await f.close('2026-10', { dividend: 10_000 });
  f.goto(PORT_DAY); // 振込の表は、寄港日にだけ出る（下の試験で確かめる）。
  const csv = await f.call(REVIEWER, 'GET', '?export=2026-10');
  assert.match(csv.type, /text\/csv/);
  assert.equal(csv.bom, true);
  assert.equal(csv.body, `月,受け取り番号,金額（円）\r\n${[alice, bob].sort((a, b) => a.localeCompare(b)).map((code) => `2026-10,${code},2000`).join('\r\n')}\r\n`);
  assert.equal((await f.operator({ action: 'paid', month: '2026-10', code: alice, payoutRef: 'gmo-0001' })).body.line.payoutState, 'paid');
  assert.equal((await f.operator({ action: 'paid', month: '2026-10', code: alice, payoutRef: 'gmo-0001' })).status, 200);
  const reused = await f.operator({ action: 'paid', month: '2026-10', code: bob, payoutRef: 'gmo-0001' });
  assert.equal(reused.status, 409);
  assert.match(reused.body.error, /もう使われています/);
  assert.equal((await f.operator({ action: 'hold', month: '2026-10', code: bob })).body.line.payoutState, 'held');
  assert.equal((await f.operator({ action: 'paid', month: '2026-10', code: bob, payoutRef: 'gmo-0002' })).status, 409);
  assert.equal((await f.operator({ action: 'release', month: '2026-10', code: bob })).body.line.payoutState, 'pending');
  assert.equal((await f.call(REVIEWER, 'GET', '?export=2026-10')).body, `月,受け取り番号,金額（円）\r\n2026-10,${bob},2000\r\n`);
  await f.operator({ action: 'entry', month: '2026-11', kind: 'income', amount: 4000, source: 'noah', reference: 'n-11' });
  await f.close('2026-11', { dividend: 10_000, form: 'goods' });
  const goods = await f.operator({ action: 'goods', month: '2026-11', code: alice, assignmentRef: 'dock-assignment-1' });
  assert.equal(goods.body.line.goodsState, 'assigned');
  assert.equal((await f.operator({ action: 'goods', month: '2026-11', code: alice, assignmentRef: 'dock-assignment-2' })).status, 409);
  assert.equal((await f.operator({ action: 'paid', month: '2026-11', code: bob, payoutRef: 'gmo-0003' })).status, 409);
});

void test('people see only closed months; a closed switch hides amounts and refuses joining; reviewers can look before opening', async (t) => {
  const closed = teikibinFixture(t, { open: false });
  assert.deepEqual((await closed.call('alice', 'GET')).body, { open: false, signedIn: true, ownerScope: (await closed.call('alice', 'GET')).body.ownerScope });
  assert.equal((await closed.post('alice', { action: 'join' })).status, 404);
  const preview = await closed.call(REVIEWER, 'GET');
  assert.equal(preview.body.open, true);
  assert.equal(preview.body.reviewerPreview, true);
  assert.deepEqual((await closed.call(null, 'GET')).body, { open: false, signedIn: false });

  const f = teikibinFixture(t);
  const code = await f.member('alice');
  await f.operator({ action: 'entry', month: '2026-11', kind: 'income', amount: 9000, source: 'noah', reference: 'c-1' });
  await f.operator({ action: 'entry', month: '2026-12', kind: 'income', amount: 9_000_000, source: 'noah', reference: 'c-2' });
  await f.close('2026-11', { dividend: 10_000 });
  const mine = await f.call('alice', 'GET');
  assert.equal(mine.body.person.code, code);
  assert.equal(mine.body.person.verified, true);
  // 今の月（締めていない）の 900 万円は、どこにも出ない（R14）。
  assert.deepEqual(mine.body.months.map((m) => [m.month, m.dividendMinor, m.payoutState]), [['2026-11', 9000, 'pending']]);
  assert.doesNotMatch(JSON.stringify(mine.body), /9000000|payoutRef|identity/);
  assert.equal((await f.call('bob', 'GET')).body.person, null);
});

void test('operator actions need a reviewer, the same origin, the owner scope, JSON and a small body', async (t) => {
  const f = teikibinFixture(t);
  const entry = { action: 'entry', month: '2026-11', kind: 'income', amount: 1, source: 'noah', reference: 'n-1' };
  assert.equal((await f.post('alice', entry)).status, 404);
  assert.equal((await f.call('alice', 'GET', '?state=1')).status, 404);
  assert.equal((await f.post(REVIEWER, entry, { origin: 'https://evil.test' })).status, 403);
  assert.equal((await f.post(REVIEWER, entry, { 'X-Rock-Owner-Scope': 'owner-v1:' + '0'.repeat(64) })).status, 409);
  assert.equal((await f.post(REVIEWER, entry, { 'content-type': 'text/plain' })).status, 415);
  const big = await f.post(REVIEWER, { ...entry, note: 'x'.repeat(5000) });
  assert.equal(big.status, 413);
  assert.match(big.body.error, /4 KiB/);
  assert.equal((await f.post(REVIEWER, { ...entry, extra: 1 })).status, 400);
  assert.equal((await f.post(null, { action: 'join' })).status, 401);
});

void test('the paid-plan reader marks only people whose previous month was deducted', async (t) => {
  const f = teikibinFixture(t);
  await f.member('alice');
  await f.member('bob');
  await f.post('alice', { action: 'plan', optIn: true });
  await f.operator({ action: 'entry', month: '2026-11', kind: 'income', amount: 10_000, source: 'noah', reference: 'n-1' });
  const closed = await f.close('2026-11', { dividend: 10_000, price: 3000 });
  assert.equal(closed.status, 200);
  assert.equal(await f.store.paidPlan('alice'), true);
  assert.equal(await f.store.paidPlan('bob'), false);
  assert.equal(await f.store.paidPlan('nobody'), false);
  const view = await f.call('alice', 'GET');
  assert.equal(view.body.planPriceMinor, 3000);
  assert.deepEqual(view.body.months.map((m) => [m.dividendMinor, m.deductionMinor, m.cashMinor, m.paidPlan]), [[5000, 3000, 2000, true]]);
  // 次の月の、その次（2027-01）には、もう有料ではない（毎月、前の月で決まる）。
  f.advance(31 * 86_400_000);
  assert.equal(await f.store.paidPlan('alice'), false);
});

void test('the operator overview promises only what the worst closed month covers', async (t) => {
  const f = teikibinFixture(t);
  await f.member('alice');
  await f.member('bob');
  for (const [month, amount] of [['2026-09', 30_000], ['2026-10', 10_000], ['2026-11', 50_000]]) {
    await f.operator({ action: 'entry', month, kind: 'income', amount, source: 'noah', reference: `c-${month}` });
    await f.close(month, { dividend: 10_000 });
  }
  const state = await f.call(REVIEWER, 'GET', '?state=1&target=150000');
  assert.equal(state.body.people.verified, 2);
  assert.equal(state.body.coverage.sustainablePerPersonMinor, 5000);
  assert.equal(state.body.coverage.requiredMonthlyPoolMinor, 300_000);
  assert.equal(state.body.coverage.promiseAllowed, false);
  assert.equal(state.body.keyReady, true);
  assert.deepEqual(state.body.months.map((m) => [m.month, m.poolMinor, m.pendingPayouts]), [['2026-11', 50_000, 2], ['2026-10', 10_000, 2], ['2026-09', 30_000, 2]]);
});

// ---------------------------------------------------------------------------
// 画面（9.1 章）
// ---------------------------------------------------------------------------
import { screen } from './fixtures/noah/screen.mjs';
import * as ownerIntent from '../lib/owner-intent.ts';
import { NOAH_MESSAGES } from '../lib/noah-i18n.ts';

const screenModules = { '@/lib/owner-intent': ownerIntent };
const closedMonth = {
  month: '2026-11', form: 'cash', feeMinor: 2000, dividendMinor: 5000, deductionMinor: 3000, cashMinor: 4000, goodsMinor: 0,
  paidPlan: true, payoutState: 'pending', goodsState: 'none', paidAt: null,
};
const member = { open: true, signedIn: true, person: { code: 'K7QM-2XPA', verified: true, revoked: false, planOptIn: true }, planPriceMinor: 3000, months: [closedMonth], ownerScope: 'scope-a' };

void test('the page shows no amounts while closed and no join button', async () => {
  const ui = screen({ modules: screenModules, fetch: async () => ({ body: { open: false, signedIn: true, ownerScope: 'scope-a' } }) });
  const page = ui.mount('components/noah-teikibin.tsx', {});
  await page.flush();
  assert.match(page.text(), /届ける準備をしています/);
  assert.doesNotMatch(page.text(), /[￥¥]|受け取りを申し込む|受け取り番号/);
});

void test('people join from the page with their owner scope and then see their receipt number', async () => {
  let state = { open: true, signedIn: true, person: null, months: [], planPriceMinor: null, ownerScope: 'scope-a' };
  const ui = screen({
    modules: screenModules,
    fetch: async (request) => {
      if (request.method === 'POST') {
        state = { ...state, person: { code: 'K7QM-2XPA', verified: false, revoked: false, planOptIn: false } };
        const { ownerScope: _scope, ...reply } = state;
        return { body: reply };
      }
      return { body: state };
    },
  });
  const page = ui.mount('components/noah-teikibin.tsx', {});
  await page.flush();
  assert.match(page.text(), /まだ締めた月はありません/);
  await page.click('受け取りを申し込む');
  await page.flush();
  const sent = ui.calls.find((call) => call.method === 'POST');
  assert.deepEqual(sent.body, { action: 'join' });
  assert.equal(sent.headers[ownerIntent.OWNER_SCOPE_HEADER], 'scope-a');
  assert.match(page.text(), /K7QM-2XPA/);
  assert.match(page.text(), /運営があなたを確かめると、次の締めから受け取れます/);
});

void test('each closed month is one box with the amount, the parts, the state, and the plan note; other languages are translated', async () => {
  const ui = screen({ modules: screenModules, fetch: async () => ({ body: member }) });
  const page = ui.mount('components/noah-teikibin.tsx', {});
  await page.flush();
  const text = page.text();
  assert.match(text, /2026年11月/);
  assert.match(text, /受け取る額[￥¥]4,000/);
  assert.match(text, /等分[￥¥]5,000/);
  assert.match(text, /差し引き−[￥¥]3,000/);
  assert.match(text, /振込待ち/);
  assert.match(text, /有料の値段: [￥¥]3,000/);
  assert.match(text, /収入として扱われる場合があります/);
  const english = screen({ modules: screenModules, locale: 'en', fetch: async () => ({ body: { ...member, months: [{ ...closedMonth, form: 'goods', cashMinor: 2000, goodsMinor: 2000, goodsState: 'assigned' }] } }) });
  const en = english.mount('components/noah-teikibin.tsx', {});
  await en.flush();
  assert.match(en.text(), /November 2026/);
  assert.match(en.text(), /Transfer pending/);
  assert.match(en.text(), /Delivery items chosen/);
  assert.match(en.text(), /Regular delivery/);
  for (const label of ['振込待ち', '保留', '振込済み', '届ける準備中', '届ける物が決まりました', '受け取りなし']) assert.ok(NOAH_MESSAGES[label], label);
});

// ---------------------------------------------------------------------------
// 開け方・同意した金額・頁・締めの送り直しと訂正（2026-12-04。ローンチ設計監査の 12・15・21・22 番。仕様の R7・R15・R18・R19）
// ---------------------------------------------------------------------------
import { TEIKIBIN_PLAN_TERMS_LEGACY, TEIKIBIN_PLAN_TERMS_VERSION, TEIKIBIN_TABLES } from '../lib/noah-teikibin.ts';
import { teikibinPlanSource } from '../lib/noah-teikibin-store.ts';
import { noahPlanActive, noahPlanOf } from '../lib/noah-plan.ts';
import { KEY } from './fixtures/noah/teikibin.mjs';

/** 試験の種の、2026 年 12 月の寄港日が開く時刻（tests/fixtures/noah/port-day.mjs）。 */
const PORT_DAY = Date.UTC(2026, 11, 24);

const DAY = 86_400_000;
const TERMS = TEIKIBIN_PLAN_TERMS_VERSION;

void test('the switch opens only with the flag, a valid key and every ledger table; otherwise people get no joining, no amounts and no paid plan', async (t) => {
  const noKey = parseNoahTeikibinFlags({ NOAH_TEIKIBIN: 'true' });
  assert.equal(noKey.open, false);
  assert.match(noKey.warnings.join('\n'), /NOAH_TEIKIBIN は true ですが、鍵/);
  const shortKey = parseNoahTeikibinFlags({ NOAH_TEIKIBIN: 'true', NOAH_TEIKIBIN_KEY: 'k'.repeat(31) });
  assert.equal(shortKey.open, false);
  assert.equal(shortKey.warnings.length, 2);
  const keyed = parseNoahTeikibinFlags({ NOAH_TEIKIBIN: 'true', NOAH_TEIKIBIN_KEY: KEY });
  assert.deepEqual(keyed, { open: true, key: KEY, warnings: [] });
  assert.equal(parseNoahTeikibinFlags({ NOAH_TEIKIBIN: 'false', NOAH_TEIKIBIN_KEY: KEY }).open, false);

  // 鍵が無い: 審査者が値段つきで月を締めても、一般の人には、額・値段・申し込み・有料の同意・有料の枠が出ない。
  const f = teikibinFixture(t, { flags: noKey });
  await f.operator({ action: 'entry', month: '2026-11', kind: 'income', amount: 10_000, source: 'noah', reference: 'n-1' });
  assert.equal((await f.close('2026-11', { dividend: 10_000, price: 800 })).status, 200);
  const shown = await f.call('alice', 'GET');
  assert.deepEqual(shown.body, { open: false, signedIn: true, ownerScope: shown.body.ownerScope });
  assert.deepEqual((await f.call(null, 'GET')).body, { open: false, signedIn: false });
  assert.equal((await f.post('alice', { action: 'join' })).status, 404);
  assert.equal((await f.post('alice', { action: 'plan', optIn: true, priceMinor: 800, termsVersion: TERMS })).status, 404);
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_teikibin_people').get().n, 0);
  assert.equal(teikibinPlanSource(noKey, f.deps), null);
  assert.equal(noahPlanActive({ open: true, source: teikibinPlanSource(noKey, f.deps) }), false);
  const state = await f.call(REVIEWER, 'GET', '?state=1');
  assert.deepEqual([state.body.open, state.body.keyReady, state.body.missingTables], [false, false, []]);
  assert.match(state.body.warnings.join('\n'), /鍵/);

  // 鍵はあるが、0071 の表が無い: 開かない。有料の読み方は「今は読めない」（読み方が無い時と同じ）。
  const old = teikibinFixture(t, { flags: keyed, migrations: ['0055_noah_teikibin.sql'] });
  const oldShown = await old.call('alice', 'GET');
  assert.deepEqual(oldShown.body, { open: false, signedIn: true, ownerScope: oldShown.body.ownerScope });
  assert.equal((await old.post('alice', { action: 'join' })).status, 404);
  const oldSource = teikibinPlanSource(keyed, old.deps);
  assert.equal(await oldSource('alice'), null);
  assert.equal(await noahPlanOf(oldSource, 'alice'), null);
  const oldState = await old.call(REVIEWER, 'GET', '?state=1');
  assert.equal(oldState.status, 200);
  assert.equal(oldState.body.open, false);
  assert.deepEqual(oldState.body.missingTables, ['noah_teikibin_plan_consents', 'noah_teikibin_corrections', 'noah_teikibin_entry_origins']);
  assert.match(oldState.body.warnings.join('\n'), /要る D1 の表がありません/);

  // 表が 1 つも無い: 運営の全体は空で読め、無い表を全部知らせる。
  const none = teikibinFixture(t, { flags: keyed, migrations: [] });
  const noneState = await none.call(REVIEWER, 'GET', '?state=1');
  assert.equal(noneState.status, 200);
  assert.deepEqual(noneState.body.missingTables, [...TEIKIBIN_TABLES]);
  assert.deepEqual(noneState.body.months, []);
  assert.equal((await none.call('alice', 'GET')).body.open, false);

  // 全部そろえば開き、有料の読み方は台帳を読む（同意も差し引きも無いので、無料）。
  const ready = teikibinFixture(t, { flags: keyed });
  assert.equal((await ready.call('alice', 'GET')).body.open, true);
  assert.equal((await ready.post('alice', { action: 'join' })).status, 200);
  assert.equal(await teikibinPlanSource(keyed, ready.deps)('alice'), false);
  assert.equal(await noahPlanOf(teikibinPlanSource(keyed, ready.deps), 'alice'), 'free');
});

void test('a revised price is never taken from people who agreed only to the old price; each consent keeps the amount, the first month, the wording version and the times', async (t) => {
  const f = teikibinFixture(t);
  const alice = await f.member('alice'), bob = await f.member('bob'), carol = await f.member('carol'), dave = await f.member('dave');
  // 10 月を、有料 3,000 円で締める（まだ誰も同意していない）。
  await f.operator({ action: 'entry', month: '2026-10', kind: 'income', amount: 40_000, source: 'noah', reference: 'n-10' });
  assert.equal((await f.close('2026-10', { dividend: 10_000, price: 3000 })).status, 200);
  const before = await f.call('alice', 'GET');
  assert.deepEqual([before.body.planPriceMinor, before.body.planTermsVersion, before.body.planFromMonth, before.body.person.planConsent], [3000, TERMS, '2026-11', null]);
  // alice は画面の値段と文面の版で同意する。bob は前の送り方（値段も版も送らない）。carol は同意してから撤回する。dave は同意しない。
  const agreed = await f.post('alice', { action: 'plan', optIn: true, priceMinor: 3000, termsVersion: TERMS });
  assert.equal(agreed.status, 200);
  assert.deepEqual(agreed.body.person.planConsent, { priceMinor: 3000, fromMonth: '2026-11', termsVersion: TERMS, consentedAt: NOW });
  assert.equal((await f.post('alice', { action: 'plan', optIn: true, priceMinor: 3000, termsVersion: TERMS })).status, 200);
  assert.equal((await f.post('bob', { action: 'plan', optIn: true })).status, 200);
  assert.equal((await f.post('carol', { action: 'plan', optIn: true, priceMinor: 3000, termsVersion: TERMS })).status, 200);
  f.advance(60_000);
  assert.equal((await f.post('carol', { action: 'plan', optIn: false })).body.person.planOptIn, false);
  // 画面が古い（値段か文面の版が今の物と違う）同意は、断る。
  const stalePrice = await f.post('dave', { action: 'plan', optIn: true, priceMinor: 2500, termsVersion: TERMS });
  assert.equal(stalePrice.status, 409);
  assert.match(stalePrice.body.error, /値段が変わりました/);
  const staleTerms = await f.post('dave', { action: 'plan', optIn: true, priceMinor: 3000, termsVersion: '2026-11-01' });
  assert.equal(staleTerms.status, 409);
  assert.match(staleTerms.body.error, /説明が新しく/);

  // 11 月の締めで、値段を 4,000 円に改定する。3,000 円にしか同意していない alice と bob からは引かない。
  await f.operator({ action: 'entry', month: '2026-11', kind: 'income', amount: 40_000, source: 'noah', reference: 'n-11' });
  const draft = await f.call(REVIEWER, 'GET', '?preview=2026-11&form=cash&reserve=0&dividend=10000&price=4000');
  assert.deepEqual([draft.body.staleConsents, draft.body.deductionsMinor], [2, 0]);
  assert.equal((await f.close('2026-11', { dividend: 10_000, price: 4000 })).status, 200);
  const november = await f.call(REVIEWER, 'GET', '?payouts=2026-11');
  assert.deepEqual(november.body.lines.map((line) => [line.dividendMinor, line.deductionMinor]), [[10_000, 0], [10_000, 0], [10_000, 0], [10_000, 0]]);
  assert.equal(november.body.totals.deductionMinor, 0);
  assert.equal(await f.store.paidPlan('alice'), false);
  // 本人の画面: 今の値段は 4,000 円、同意は 3,000 円のまま（引かれない事が分かる）。
  const revised = await f.call('alice', 'GET');
  assert.deepEqual([revised.body.planPriceMinor, revised.body.person.planConsent.priceMinor, revised.body.planFromMonth], [4000, 3000, '2026-12']);

  // alice だけ 4,000 円に同意し直す。12 月の締め（1 月に入ってから）で、alice からだけ 4,000 円を引く。
  f.advance(60_000);
  assert.equal((await f.post('alice', { action: 'plan', optIn: true, priceMinor: 4000, termsVersion: TERMS })).status, 200);
  f.advance(31 * DAY);
  await f.operator({ action: 'entry', month: '2026-12', kind: 'income', amount: 40_000, source: 'noah', reference: 'n-12' });
  assert.equal((await f.close('2026-12', { dividend: 10_000, price: 4000 })).status, 200);
  const december = await f.call(REVIEWER, 'GET', '?payouts=2026-12');
  assert.deepEqual(Object.fromEntries(december.body.lines.map((line) => [line.code, line.deductionMinor])), { [alice]: 4000, [bob]: 0, [carol]: 0, [dave]: 0 });
  assert.equal(await f.store.paidPlan('alice'), true);
  assert.equal(await f.store.paidPlan('bob'), false);

  // 同意の行には、金額・適用する月・文面の版・同意と撤回の時刻が残る。撤回しても、行は消えない。
  const rows = f.sql
    .prepare(`SELECT p.owner_id AS owner, c.price_minor AS price, c.from_month AS month, c.terms_version AS terms, c.consented_at AS at, c.withdrawn_at AS withdrawn
                FROM noah_teikibin_plan_consents c JOIN noah_teikibin_people p ON p.id=c.person_id ORDER BY c.consented_at, p.owner_id`)
    .all()
    .map((row) => ({ ...row }));
  assert.deepEqual(rows, [
    { owner: 'alice', price: 3000, month: '2026-11', terms: TERMS, at: NOW, withdrawn: NOW + 120_000 },
    { owner: 'bob', price: 3000, month: '2026-11', terms: TEIKIBIN_PLAN_TERMS_LEGACY, at: NOW, withdrawn: null },
    { owner: 'carol', price: 3000, month: '2026-11', terms: TERMS, at: NOW, withdrawn: NOW + 60_000 },
    { owner: 'alice', price: 4000, month: '2026-12', terms: TERMS, at: NOW + 120_000, withdrawn: null },
  ]);
  // 締めの結果に、差し引きの元にした同意の行が残る。
  const saved = JSON.parse(f.sql.prepare("SELECT settlement FROM noah_teikibin_months WHERE month='2026-12'").get().settlement);
  const aliceConsent = f.sql
    .prepare("SELECT c.id FROM noah_teikibin_plan_consents c JOIN noah_teikibin_people p ON p.id=c.person_id WHERE p.owner_id='alice' AND c.withdrawn_at IS NULL")
    .get().id;
  assert.deepEqual(saved.consents.map(([, consent]) => consent), [aliceConsent]);
});

void test('an agreement given before any price existed counts only for the first price set after it, and is refused once a price was set and paused', async (t) => {
  const start = Date.UTC(2026, 7, 5, 3); // 2026-08-05 12:00（日本時間）
  const f = teikibinFixture(t, { now: start });
  const erin = await f.member('erin');
  await f.member('fay');
  assert.equal((await f.post('erin', { action: 'plan', optIn: true })).status, 200);
  assert.deepEqual((await f.call('erin', 'GET')).body.person.planConsent, { priceMinor: null, fromMonth: '2026-07', termsVersion: TEIKIBIN_PLAN_TERMS_LEGACY, consentedAt: start });
  // 値段が無い間に、画面から値段つきで同意する事はできない。
  assert.equal((await f.post('fay', { action: 'plan', optIn: true, priceMinor: 3000, termsVersion: TERMS })).status, 409);
  for (const [month, price, expected] of [['2026-07', 3000, 3000], ['2026-08', 3000, 3000], ['2026-09', 4000, 0]]) {
    if (month !== '2026-07') f.advance(31 * DAY);
    await f.operator({ action: 'entry', month, kind: 'income', amount: 10_000, source: 'noah', reference: `n-${month}` });
    assert.equal((await f.close(month, { dividend: 10_000, price })).status, 200, month);
    const line = (await f.call(REVIEWER, 'GET', `?payouts=${month}`)).body.lines.find((row) => row.code === erin);
    assert.deepEqual([line.dividendMinor, line.deductionMinor], [5000, expected], month);
  }
  assert.equal((await f.call('erin', 'GET')).body.person.planConsent.priceMinor, 3000);
  // 値段を一度決めた後で、値段なしで締めた（有料を止めた）時は、金額の無い同意を受けない（後で決める値段に結び付けない）。
  f.advance(31 * DAY);
  await f.operator({ action: 'entry', month: '2026-10', kind: 'income', amount: 10_000, source: 'noah', reference: 'n-2026-10' });
  assert.equal((await f.close('2026-10', { dividend: 10_000 })).status, 200);
  const paused = await f.post('fay', { action: 'plan', optIn: true });
  assert.equal(paused.status, 409);
  assert.match(paused.body.error, /今は有料を選べません/);
});

/** 0 から数えた番号を、受け取り番号の形（PAGE-XXXX）にする。 */
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const pageCode = (index) => {
  let rest = index, text = '';
  for (let digit = 0; digit < 4; digit++) {
    text = ALPHABET[rest % ALPHABET.length] + text;
    rest = Math.floor(rest / ALPHABET.length);
  }
  return `PAGE-${text}`;
};

void test('the 501st person is listed for payouts and can be marked paid; the pages add up to the ledger, and so do the pages of the month records', async (t) => {
  const f = teikibinFixture(t);
  const person = f.sql.prepare("INSERT INTO noah_teikibin_people(id, owner_id, code, identity_key, method, verified_by, verified_at, created_at) VALUES (?, ?, ?, ?, 'bank_account', 'op', 1, 1)");
  const entry = f.sql.prepare("INSERT INTO noah_teikibin_entries(id, month, kind, amount_minor, source, reference, note, recorded_by, created_at) VALUES (?, '2026-11', 'income', ?, 'noah', ?, '', 'op', ?)");
  const origin = f.sql.prepare("INSERT INTO noah_teikibin_entry_origins(entry_id, origin, confirmed_by, recorded_at) VALUES (?, 'product_price', 'op', 1)");
  const work = f.sql.prepare("INSERT INTO noah_teikibin_contributions(id, month, person_id, kind, accepted_units, unit_rate_minor, reference, recorded_by, created_at) VALUES (?, '2026-11', ?, 'judgment', 1, ?, ?, 'op', ?)");
  const codes = [];
  for (let i = 0; i < 501; i++) {
    const id = `00000000-0000-4000-8000-1${String(i).padStart(11, '0')}`;
    codes.push(pageCode(i));
    person.run(id, `owner-${i}`, pageCode(i), String(i).padStart(64, '0'));
    // 3 行ずつ同じ時刻にして、時刻が同じ行も、ID の順で漏れなく次の頁に続く事を確かめる。
    entry.run(`00000000-0000-4000-8000-2${String(i).padStart(11, '0')}`, 1000 + i, `bulk-${i}`, NOW - Math.floor(i / 3));
    origin.run(`00000000-0000-4000-8000-2${String(i).padStart(11, '0')}`);
    work.run(`00000000-0000-4000-8000-3${String(i).padStart(11, '0')}`, id, 10 + (i % 7), `review-${i}`, NOW - Math.floor(i / 3));
  }
  // 月の記録（入金 501 行・寄与 501 行）は、頁に分けて最後まで読める。頁の合計は、月の合計と合う。
  const detail = await f.call(REVIEWER, 'GET', '?month=2026-11');
  assert.deepEqual([detail.body.entries.length, detail.body.contributions.length], [500, 500]);
  assert.deepEqual(detail.body.counts, { entries: 501, contributions: 501 });
  const readRest = async (key, rows, after) => {
    for (let next = after; next;) {
      const page = await f.call(REVIEWER, 'GET', `?${key}=2026-11&after=${encodeURIComponent(next)}`);
      assert.equal(page.status, 200);
      rows.push(...page.body[key]);
      next = page.body.next;
    }
    return rows;
  };
  const entries = await readRest('entries', [...detail.body.entries], detail.body.next.entries);
  const contributions = await readRest('contributions', [...detail.body.contributions], detail.body.next.contributions);
  assert.deepEqual([new Set(entries.map((row) => row.id)).size, new Set(contributions.map((row) => row.id)).size], [501, 501]);
  assert.equal(entries.reduce((sum, row) => sum + row.amountMinor, 0), detail.body.sums.income);
  assert.equal((await f.call(REVIEWER, 'GET', '?entries=2026-11&after=bad')).status, 400);

  // 締めると、501 人目も人ごとの結果に出る（受け取り番号の順に、500 行と 1 行）。
  const closed = await f.close('2026-11', { dividend: 10_000 });
  assert.equal(closed.status, 200);
  assert.equal(closed.body.month.lines, 501);
  const sorted = [...codes].sort();
  const first = await f.call(REVIEWER, 'GET', '?payouts=2026-11');
  assert.equal(first.body.lines.length, 500);
  assert.equal(first.body.next, sorted[499]);
  const second = await f.call(REVIEWER, 'GET', `?payouts=2026-11&after=${first.body.next}`);
  assert.deepEqual(second.body.lines.map((line) => line.code), [sorted[500]]);
  assert.equal(second.body.next, null);
  const lines = [...first.body.lines, ...second.body.lines];
  assert.deepEqual(lines.map((line) => line.code), sorted);
  // 件数と総額が、台帳（締めの結果・頁の合計・寄与の合計・振込の一覧）と合う。
  const totals = first.body.totals;
  assert.deepEqual(second.body.totals, totals);
  const sum = (rows, pick) => rows.reduce((total, row) => total + pick(row), 0);
  assert.equal(totals.lines, 501);
  assert.equal(totals.dividendMinor, sum(lines, (line) => line.dividendMinor));
  // 割り切れない端数は、次の月へ回す分として締めの結果に残る（2026-12-25、R-noah-distribution-01）。
  const { carryInMinor, carryOutMinor } = closed.body.month;
  assert.ok(carryInMinor === 0 && carryOutMinor > 0 && carryOutMinor < 501);
  assert.equal(totals.dividendMinor + carryOutMinor, closed.body.month.poolMinor);
  assert.equal(totals.feeMinor, sum(lines, (line) => line.feeMinor));
  assert.equal(totals.feeMinor, closed.body.month.feesMinor);
  assert.equal(totals.feeMinor, sum(contributions, (row) => row.feeMinor));
  assert.equal(totals.cashMinor, sum(lines, (line) => line.cashMinor));
  assert.equal(totals.cashMinor + carryOutMinor, closed.body.month.netCashMinor);
  assert.deepEqual(totals.payouts.pending, { count: 501, cashMinor: totals.cashMinor });
  f.goto(PORT_DAY);
  const csv = (await f.call(REVIEWER, 'GET', '?export=2026-11')).body.trim().split('\r\n').slice(1);
  assert.equal(csv.length, 501);
  assert.equal(sum(csv, (row) => Number(row.split(',')[2])), totals.cashMinor);
  // 501 人目にも、振込済みを付けられる。運営の全体の「振込待ち」とも合う。
  assert.equal((await f.operator({ action: 'paid', month: '2026-11', code: sorted[500], payoutRef: 'gmo-501' })).body.line.payoutState, 'paid');
  const after = (await f.call(REVIEWER, 'GET', '?payouts=2026-11')).body.totals.payouts;
  assert.deepEqual([after.paid.count, after.pending.count], [1, 500]);
  const state = await f.call(REVIEWER, 'GET', '?state=1');
  assert.deepEqual([state.body.months[0].pendingPayouts, state.body.months[0].pendingCashMinor], [500, after.pending.cashMinor]);
});

void test('a close resent with different content is refused; a correction links the original entry and month, the reason and the approver, and counts in a later open month', async (t) => {
  const f = teikibinFixture(t);
  await f.member('alice');
  const income = await f.operator({ action: 'entry', month: '2026-08', kind: 'income', amount: 10_000, source: 'noah', reference: 'noah:order-8' });
  const typo = await f.operator({ action: 'entry', month: '2026-08', kind: 'direct_cost', amount: 999, source: 'cloud', reference: 'cloud-typo' });
  assert.equal((await f.operator({ action: 'void-entry', id: typo.body.entry.id, reason: '打ち間違い' })).status, 200);
  assert.equal((await f.close('2026-08', { dividend: 10_000 })).status, 200);
  // 同じ月を、違う中身（率・値段・渡し方・予備）で送り直すと断る。同じ中身でも、締め終えた月は今までどおり 409。
  const resend = (change) => f.operator({ action: 'close', month: '2026-08', form: 'cash', reserveBps: 0, dividendBps: 10_000, planPrice: null, digest: '0'.repeat(64), ...change });
  for (const change of [{ dividendBps: 5000 }, { planPrice: 500 }, { form: 'goods' }, { reserveBps: 100 }]) {
    const refused = await resend(change);
    assert.equal(refused.status, 409, JSON.stringify(change));
    assert.match(refused.body.error, /違う中身/);
  }
  const same = await resend({});
  assert.equal(same.status, 409);
  assert.match(same.body.error, /もう締めてあります/);
  // 締めの途中で止まった月も、違う中身の送り直しは断り（保存した結果のまま）、同じ中身なら続きから終える。
  await f.operator({ action: 'entry', month: '2026-10', kind: 'income', amount: 6000, source: 'noah', reference: 'n-10' });
  f.hooks.failBatch = () => true;
  assert.equal((await f.close('2026-10', { dividend: 10_000 })).status, 503);
  f.hooks.failBatch = undefined;
  const changed = await f.operator({ action: 'close', month: '2026-10', form: 'cash', reserveBps: 0, dividendBps: 5000, planPrice: null, digest: '0'.repeat(64) });
  assert.equal(changed.status, 409);
  assert.match(changed.body.error, /違う中身/);
  assert.equal(f.sql.prepare("SELECT state FROM noah_teikibin_months WHERE month='2026-10'").get().state, 'closing');
  const resumed = await f.operator({ action: 'close', month: '2026-10', form: 'cash', reserveBps: 0, dividendBps: 10_000, planPrice: null, digest: '0'.repeat(64) });
  assert.deepEqual([resumed.status, resumed.body.month.state, resumed.body.month.poolMinor], [200, 'closed', 6000]);

  // 訂正: 8 月のココナラの売上のうち 3,000 円を、12 月に返金した。元の記録・元の月・理由・承認した人を結んで、12 月に入れる。
  const body = { action: 'correction', originalId: income.body.entry.id, month: '2026-12', kind: 'refund', amount: 3000, source: 'coconala', reference: 'coconala:refund-8', reason: '8月の注文の一部返金' };
  const fixed = await f.operator(body);
  assert.equal(fixed.status, 200);
  assert.equal(fixed.body.entry.month, '2026-12');
  assert.deepEqual(fixed.body.entry.correction, {
    originalId: income.body.entry.id, originalMonth: '2026-08', originalReference: 'noah:order-8', reason: '8月の注文の一部返金', approvedBy: REVIEWER, approvedAt: NOW,
  });
  assert.deepEqual({ ...f.sql.prepare('SELECT * FROM noah_teikibin_corrections').get() }, {
    entry_id: fixed.body.entry.id, original_entry_id: income.body.entry.id, original_month: '2026-08', applied_month: '2026-12',
    reason: '8月の注文の一部返金', approved_by: REVIEWER, approved_at: NOW,
  });
  // 送り直し: 同じ中身は同じ行。理由が違えば断る。ふつうの記録として、同じ番号も断る。
  assert.equal((await f.operator(body)).body.entry.id, fixed.body.entry.id);
  assert.equal((await f.operator({ ...body, reason: '別の理由で直す' })).status, 409);
  assert.equal((await f.operator({ action: 'entry', month: '2026-12', kind: 'refund', amount: 3000, source: 'coconala', reference: 'coconala:refund-8' })).status, 409);
  // 断る形: 元の月が開いている・取り消した記録・無い記録・元の月以前・締めた月・後の月が締めてある月。
  const open = await f.operator({ action: 'entry', month: '2026-12', kind: 'direct_cost', amount: 100, source: 'cloud', reference: 'cloud-12' });
  for (const { change, status, message } of [
    { change: { originalId: open.body.entry.id, reference: 'fix-open' }, status: 409, message: /まだ締めていません/ },
    { change: { originalId: typo.body.entry.id, reference: 'fix-void' }, status: 409, message: /取り消した記録/ },
    { change: { originalId: '00000000-0000-4000-8000-00000000ffff', reference: 'fix-missing' }, status: 404, message: /見つかりません/ },
    { change: { month: '2026-08', reference: 'fix-same-month' }, status: 409, message: /元の月より後/ },
    { change: { month: '2026-10', reference: 'fix-closed' }, status: 409, message: /締めた月は変えられません/ },
    { change: { month: '2026-09', reference: 'fix-stranded' }, status: 409, message: /後の月が締めてあります/ },
  ]) {
    const refused = await f.operator({ ...body, ...change });
    assert.equal(refused.status, status, change.reference);
    assert.match(refused.body.error, message, change.reference);
  }
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_teikibin_corrections').get().n, 1);
  // 元の月の画面には、後の月の直しが出る。元の記録は変わらない。
  const august = await f.call(REVIEWER, 'GET', '?month=2026-08');
  const original = august.body.entries.find((row) => row.id === income.body.entry.id);
  assert.equal(original.amountMinor, 10_000);
  assert.deepEqual(original.correctedBy, [{ entryId: fixed.body.entry.id, month: '2026-12', kind: 'refund', amountMinor: 3000, reason: '8月の注文の一部返金', voided: false }]);
  // 反映する月（12 月）の締めに入る: 入金 20,000 − 返金 3,000 − 実費 100。締めた後は、直しも変えられない。
  f.advance(31 * DAY);
  await f.operator({ action: 'entry', month: '2026-12', kind: 'income', amount: 20_000, source: 'noah', reference: 'n-12' });
  const december = await f.close('2026-12', { dividend: 10_000 });
  assert.equal(december.status, 200);
  assert.deepEqual([december.body.month.netCashMinor, december.body.month.poolMinor], [17_000, 16_900]);
  assert.equal((await f.operator({ action: 'void-entry', id: fixed.body.entry.id, reason: '取り消したい' })).status, 409);
});

void test('the page shows the monthly amount and the first close month before agreeing, and sends the shown amount and wording version', async () => {
  let state = { ...member, person: { ...member.person, planOptIn: false, planConsent: null }, planTermsVersion: TERMS, planFromMonth: '2026-11' };
  const ui = screen({
    modules: screenModules,
    fetch: async (request) => {
      if (request.method === 'POST') {
        state = { ...state, person: { ...state.person, planOptIn: true, planConsent: { priceMinor: 3000, fromMonth: '2026-11', termsVersion: TERMS, consentedAt: NOW } } };
        const { ownerScope: _scope, ...reply } = state;
        return { body: reply };
      }
      return { body: state };
    },
  });
  const page = ui.mount('components/noah-teikibin.tsx', {});
  await page.flush();
  assert.match(page.text(), /本人の分から月 [￥¥]3,000 払う/);
  assert.match(page.text(), /同意すると、2026年11月分の締めから差し引きます。/);
  assert.match(page.text(), /新しい値段にもう一度同意するまで差し引きません/);
  const [box] = page.find('input');
  assert.equal(box.props.checked, false);
  box.props.onChange({ target: { checked: true } });
  await page.flush();
  const sent = ui.calls.find((call) => call.method === 'POST');
  assert.deepEqual(sent.body, { action: 'plan', optIn: true, priceMinor: 3000, termsVersion: TERMS });
  assert.equal(sent.headers[ownerIntent.OWNER_SCOPE_HEADER], 'scope-a');
  assert.match(page.text(), /2026年12月5日 に、月 [￥¥]3,000 で同意しました。2026年11月分の締めから差し引きます。/);
  assert.equal(page.find('input')[0].props.checked, true);
});

void test('an agreement to an old price is shown as not deducted until the person agrees to the new price, in every language', async () => {
  const view = {
    ...member,
    person: { ...member.person, planOptIn: true, planConsent: { priceMinor: 2000, fromMonth: '2026-10', termsVersion: TERMS, consentedAt: Date.UTC(2026, 9, 1) } },
    planTermsVersion: TERMS,
    planFromMonth: '2026-12',
  };
  const ui = screen({ modules: screenModules, fetch: async (request) => ({ body: request.method === 'POST' ? { ...view, person: { ...view.person, planOptIn: false, planConsent: null } } : view }) });
  const page = ui.mount('components/noah-teikibin.tsx', {});
  await page.flush();
  assert.match(page.text(), /前に同意した額（[￥¥]2,000）と今の値段が違う間は、差し引きません/);
  assert.match(page.text(), /同意すると、2026年12月分の締めから差し引きます/);
  assert.equal(page.find('input')[0].props.checked, false);
  // 前の値段の同意は、ここからやめられる（撤回の時刻が残る）。
  await page.click('前の同意をやめる');
  assert.deepEqual(ui.calls.find((call) => call.method === 'POST').body, { action: 'plan', optIn: false });
  assert.doesNotMatch(page.text(), /前に同意した額/);
  const english = screen({ modules: screenModules, locale: 'en', fetch: async () => ({ body: view }) }).mount('components/noah-teikibin.tsx', {});
  await english.flush();
  assert.match(english.text(), /Pay ¥3,000 a month for the paid plan/);
  assert.match(english.text(), /While the price differs from the ¥2,000 you agreed to before, nothing is deducted/);
  assert.match(english.text(), /If you agree, it is deducted from the December 2026 close onward/);
});

void test('the operator screen reads the payouts page by page up to the 501st person, shows the month totals, and sends a correction for a closed month', async () => {
  const codes = Array.from({ length: 501 }, (_, index) => pageCode(index)).sort();
  const line = (code) => ({ code, feeMinor: 0, dividendMinor: 1000, deductionMinor: 0, cashMinor: 1000, goodsMinor: 0, payoutState: 'pending', payoutRef: null, goodsState: 'none', goodsRef: null });
  const totals = {
    lines: 501, feeMinor: 0, dividendMinor: 501_000, deductionMinor: 0, cashMinor: 501_000, goodsMinor: 0,
    payouts: { pending: { count: 501, cashMinor: 501_000 }, held: { count: 0, cashMinor: 0 }, paid: { count: 0, cashMinor: 0 } },
    goods: { pending: 0, assigned: 0 },
  };
  const closedMonth = {
    month: '2026-11', state: 'closed', form: 'cash', people: 501, netCashMinor: 501_000, poolMinor: 501_000, companyMinor: 0, shortfallMinor: 0,
    planPriceMinor: null, pendingPayouts: 501, pendingCashMinor: 501_000, pendingGoods: 0,
  };
  const original = {
    id: '00000000-0000-4000-8000-0000000000e1', kind: 'income', amountMinor: 501_000, source: 'coconala', reference: 'coconala:order-11', note: '',
    voided: false, voidReason: null, correction: null, correctedBy: [],
  };
  const ui = screen({
    modules: screenModules,
    fetch: async ({ url, method }) => {
      if (method === 'POST') return { body: { entry: { ...original, id: '00000000-0000-4000-8000-0000000000e2' } } };
      if (url.includes('state=1')) {
        return {
          body: {
            currentMonth: '2026-12', open: false, keyReady: false, missingTables: ['noah_teikibin_plan_consents', 'noah_teikibin_corrections'],
            warnings: ['要る D1 の表がありません。'], months: [closedMonth], people: { total: 501, verified: 501, revoked: 0 }, coverage: null, ownerScope: 'scope-a',
          },
        };
      }
      if (url.includes('?month=')) {
        return {
          body: {
            month: '2026-11', entries: [original], contributions: [], sums: { income: 501_000, refund: 0, platform_fee: 0, direct_cost: 0, creator_share: 0 },
            close: closedMonth, counts: { entries: 1, contributions: 0 }, next: { entries: null, contributions: null },
          },
        };
      }
      if (url.includes('payouts=') && url.includes('after=')) return { body: { month: '2026-11', lines: [line(codes[500])], next: null, totals } };
      if (url.includes('payouts=')) return { body: { month: '2026-11', lines: codes.slice(0, 500).map(line), next: codes[499], totals } };
      if (url.includes('people=')) return { body: { people: [], next: null } };
      throw Error(`unexpected ${url}`);
    },
  });
  const page = ui.mount('components/noah-teikibin-operator.tsx', {});
  await page.flush();
  assert.match(page.text(), /要る D1 の表: 2 個が足りない/);
  assert.match(page.text(), /全部の行501 行（表示 500 行）/);
  assert.equal(page.text().includes(codes[500]), false);
  await page.click('人ごとの結果の続きを読む');
  assert.ok(ui.calls.some((call) => call.url === `/api/noah/teikibin?payouts=2026-11&after=${encodeURIComponent(codes[499])}`));
  assert.match(page.text(), /全部の行501 行（表示 501 行）/);
  assert.ok(page.text().includes(codes[500]));
  assert.equal(page.find('button', '人ごとの結果の続きを読む').length, 0);
  // 締めた月の記録を直す: 「直す」を押して形を送ると、元の記録の ID・反映する月・理由を送る。
  await page.click('直す');
  const [form] = page.find('form').filter((node) => node.props['aria-label'] === '締めた月の記録を直す');
  assert.ok(form);
  form.props.onSubmit({
    preventDefault() {},
    currentTarget: { values: { month: '2026-12', kind: 'refund', amount: '1000', source: 'coconala', reference: 'coconala:refund-11', note: '', reason: '11月の注文の返金' }, reset() {} },
  });
  await page.flush();
  const sent = ui.calls.find((call) => call.method === 'POST');
  assert.deepEqual(sent.body, {
    action: 'correction', originalId: original.id, month: '2026-12', kind: 'refund', amount: 1000, source: 'coconala', reference: 'coconala:refund-11', note: '', reason: '11月の注文の返金',
  });
  assert.equal(sent.headers[ownerIntent.OWNER_SCOPE_HEADER], 'scope-a');
  // 送った後も、読んだ頁の数（2 頁）まで読み直すので、501 人目は消えない。
  assert.ok(page.text().includes(codes[500]));
});

void test('pressing 直す on any row of a closed month brings the box back to its start and moves to the first field of that row\'s correction form', async () => {
  const closedMonth = {
    month: '2026-11', state: 'closed', form: 'cash', people: 2, netCashMinor: 4000, poolMinor: 4000, companyMinor: 0, shortfallMinor: 0,
    planPriceMinor: null, pendingPayouts: 0, pendingCashMinor: 0, pendingGoods: 0,
  };
  const entry = (id, source, reference) => ({ id, kind: 'income', amountMinor: 2000, source, reference, note: '', voided: false, voidReason: null, correction: null, correctedBy: [] });
  const entries = [entry('00000000-0000-4000-8000-0000000000e1', 'coconala', 'coconala:order-1'), entry('00000000-0000-4000-8000-0000000000e2', 'noah', 'noah:order-2')];
  const totals = {
    lines: 0, feeMinor: 0, dividendMinor: 0, deductionMinor: 0, cashMinor: 0, goodsMinor: 0,
    payouts: { pending: { count: 0, cashMinor: 0 }, held: { count: 0, cashMinor: 0 }, paid: { count: 0, cashMinor: 0 } }, goods: { pending: 0, assigned: 0 },
  };
  // 直しの形だけを、ブラウザの要素として持つ（箱を横に戻す・最初の欄へ移る、を記録する）。
  const moves = [];
  const ui = screen({
    modules: screenModules,
    hostElement: (type, props) => (type === 'form' && props['aria-label'] === '締めた月の記録を直す'
      ? {
        // 部品の中で作った物は別の realm なので、数だけを残す。
        closest: (selector) => (selector === 'section' ? { scrollTo: (position) => moves.push(['box left', position.left]) } : null),
        querySelector: (selector) => (selector === 'input' ? { focus: () => moves.push(['first field']) } : null),
      }
      : null),
    fetch: async ({ url }) => {
      if (url.includes('state=1')) {
        return {
          body: {
            currentMonth: '2026-12', open: true, keyReady: true, missingTables: [], warnings: [], months: [closedMonth],
            people: { total: 2, verified: 2, revoked: 0 }, coverage: null, ownerScope: 'scope-a',
          },
        };
      }
      if (url.includes('?month=')) {
        return {
          body: {
            month: '2026-11', entries, contributions: [], sums: { income: 4000, refund: 0, platform_fee: 0, direct_cost: 0, creator_share: 0 },
            close: closedMonth, counts: { entries: 2, contributions: 0 }, next: { entries: null, contributions: null },
          },
        };
      }
      if (url.includes('payouts=')) return { body: { month: '2026-11', lines: [], next: null, totals } };
      if (url.includes('people=')) return { body: { people: [], next: null } };
      throw Error(`unexpected ${url}`);
    },
  });
  const page = ui.mount('components/noah-teikibin-operator.tsx', {});
  await page.flush();
  const rows = page.find('button', '直す').filter((node) => page.text(node) === '直す');
  assert.equal(rows.length, 2);
  assert.deepEqual(moves, []);
  // 1 行目: 表を横に動かして押しても、箱を始めに戻してから、形の最初の欄へ移る。
  await page.press(rows[0]);
  assert.deepEqual(moves, [['box left', 0], ['first field']]);
  assert.match(page.text(), /入金 2,000 円（coconala:order-1）」を直します/);
  // 2 行目: 形はその行の物になり、もう一度、最初の欄へ移る（出どころの初めの値も、その行の物）。
  await page.press(page.find('button', '直す').filter((node) => page.text(node) === '直す')[1]);
  assert.deepEqual(moves.slice(2), [['box left', 0], ['first field']]);
  assert.match(page.text(), /入金 2,000 円（noah:order-2）」を直します/);
  const [source] = page.find('select').filter((node) => node.props.name === 'source');
  assert.equal(source.props.defaultValue, 'noah');
  const [form] = page.find('form').filter((node) => node.props['aria-label'] === '締めた月の記録を直す');
  assert.equal(form.key, entries[1].id);
});

void test('planDeductionFor (task 216): none, wait, deducted and not_deducted', async (t) => {
  const f = teikibinFixture(t);
  assert.equal(await f.store.planDeductionFor('nobody', '2026-12'), 'none');
  await f.member('alice');
  await f.member('bob');
  assert.equal(await f.store.planDeductionFor('bob', '2026-12'), 'none', '有料の同意が無い');
  await f.post('alice', { action: 'plan', optIn: true });
  assert.equal(await f.store.planDeductionFor('alice', '2026-12'), 'wait', '前の月がまだ締めていない');
  await f.operator({ action: 'entry', month: '2026-11', kind: 'income', amount: 10_000, source: 'noah', reference: 'n-1' });
  assert.equal((await f.close('2026-11', { dividend: 10_000, price: 3000 })).status, 200);
  assert.equal(await f.store.planDeductionFor('alice', '2026-12'), 'deducted');
  await f.post('bob', { action: 'plan', optIn: true });
  assert.equal(await f.store.planDeductionFor('bob', '2026-12'), 'not_deducted');
});

void test('the transfer table comes out on a port day only; the date stays hidden until 72 hours before; recording a finished transfer is never blocked', async (t) => {
  const HOUR = 3_600_000;
  const f = teikibinFixture(t);
  const alice = await f.member('alice');
  await f.operator({ action: 'entry', month: '2026-11', kind: 'income', amount: 4000, source: 'noah', reference: 'n-11' });
  assert.equal((await f.close('2026-11', { dividend: 10_000 })).status, 200);
  const table = () => f.call(REVIEWER, 'GET', '?export=2026-11');
  for (const [at, status, text] of [
    [PORT_DAY - 72 * HOUR - 1, 409, /寄港日に出します。次の寄港日は、開く 72 時間前に知らせます。$/u],
    [PORT_DAY - 72 * HOUR, 409, /次の寄港日: 2026-12-24（UTC）/u],
    [PORT_DAY - 1, 409, /次の寄港日: 2026-12-24（UTC）/u],
    [PORT_DAY, 200, new RegExp(alice, 'u')],
    [PORT_DAY + 48 * HOUR - 1, 200, new RegExp(alice, 'u')],
    [PORT_DAY + 48 * HOUR, 409, /開く 72 時間前に知らせます。$/u],
  ]) {
    f.goto(at);
    const reply = await table();
    assert.equal(reply.status, status, new Date(at).toISOString());
    assert.match(status === 200 ? reply.body : reply.body.error, text);
  }
  // 寄港日に振り込んだ記録は、次の日でも書ける（お金は、もう出ている）。
  assert.equal((await f.operator({ action: 'paid', month: '2026-11', code: alice, payoutRef: 'gmo-1' })).status, 200);
  // 種が無い環境では、どの日も出さない。
  const closed = teikibinFixture(t, { portDaySeed: null });
  for (const at of [PORT_DAY, PORT_DAY + 7 * 24 * HOUR]) {
    closed.goto(at);
    const reply = await closed.call(REVIEWER, 'GET', '?export=2026-11');
    assert.equal(reply.status, 503);
    assert.match(reply.body.error, /NOAH_PORT_DAY_SEED/u);
  }
  assert.equal((await f.call('alice', 'GET', '?export=2026-11')).status, 404, '運営でない人には、今までどおり 404');
});
