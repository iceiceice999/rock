// 応援の上乗せ（W-noah-fees-5。R-noah-fees-06）。応援する人が、決済の実費を上乗せで払う。作った人は、応援の額を受け取る。会社の取り分は 0。
// 押す前に見せた合計を月の上限に数える → 寄港日の明細 1 つに、上乗せを 1 回だけ計算する → 入金 → 返金、の順に確かめる。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { akiraFixture, REVIEWER } from './fixtures/noah/akira.mjs';
import { AKIRA_CLOSED, AKIRA_DECIDED } from '../lib/noah-akira-config.ts';
import { akiraAllocateWithin, akiraPaidMoves, akiraSplit, akiraTestFee } from '../lib/noah-akira.ts';
import { SUPPORT_SURCHARGE_BPS } from '../lib/noah-fee-policy.ts';
import { NOAH_SUPPORT_MESSAGES } from '../lib/noah-i18n-support.ts';
import { createNoahSupportStore } from '../lib/noah-support-store.ts';
import {
  NOAH_SUPPORT_FEE_LABEL, NOAH_SUPPORT_MAX_MINOR, noahSupportFeeBps, noahSupportFeeEstimate, noahSupportQuote, noahSupportSurcharge,
} from '../lib/noah-support.ts';

const SUPPORT_SQL = readFileSync(new URL('../drizzle/0086_noah_supports.sql', import.meta.url), 'utf8');
const AGENT = 'tool-agent-1';
const CREATOR = 'creator-1';
const FAN = 'fan-1';
const DAY = 86_400_000;
const BPS = noahSupportFeeBps(AKIRA_DECIDED);
let requests = 0;
const request = () => `20000000-0000-4000-8000-${String(++requests).padStart(12, '0')}`;
/** 上乗せを入れた時に、画面が送る物（押す前に見せた合計）。 */
const on = (amount) => ({ surcharge: true, total: amount + noahSupportSurcharge(amount, BPS) });

/** 種を決めた乱数（mulberry32）。下の桁も偏らない（剰余を使わず、上の桁から取る）。 */
function randomFrom(seed) {
  let state = seed >>> 0;
  return (max) => {
    state = (state + 0x6D2B79F5) >>> 0;
    let n = Math.imul(state ^ (state >>> 15), state | 1);
    n ^= n + Math.imul(n ^ (n >>> 7), n | 61);
    return Math.floor((((n ^ (n >>> 14)) >>> 0) / 4_294_967_296) * max);
  };
}

function supportFixture(t, options = {}) {
  const makers = options.makers ?? { [AGENT]: CREATOR };
  const f = akiraFixture(t, {
    agentFacts: { agent: async (ref) => ({ maker: makers[ref] ?? null, companyRun: false }) },
    support: options.support === undefined ? { open: true, pool: null } : options.support,
    ...(options.rules ? { rules: options.rules } : {}),
    ...(options.stripe ? { stripe: options.stripe } : {}),
  });
  if (options.table !== false) f.sql.exec(SUPPORT_SQL.replaceAll('--> statement-breakpoint', ''));
  const give = (who, amount, extra = {}, agentRef = AGENT, id = request()) => f.post(who, { action: 'support.create', request: id, agentRef, amount, ...extra });
  const ready = async (who, capMinor = 3_000) => {
    f.method(who);
    assert.equal((await f.post(who, { action: 'settings', capMinor })).status, 200);
  };
  const lines = (where = '1=1') => f.sql.prepare(`SELECT * FROM noah_akira_lines WHERE ${where} ORDER BY created_at, id`).all();
  const feeLines = (where = "state <> 'void'") => lines(`json_extract(detail, '$.supportFee') IS NOT NULL AND ${where}`);
  const close = async () => {
    f.advance(40 * DAY);
    return f.operator({ action: 'close', month: '2026-12' });
  };
  const collect = async (outcome = 'succeeded') => {
    const statement = f.sql.prepare("SELECT id FROM noah_akira_statements WHERE state IN ('open', 'past_due') AND cause <> 'instant'").get();
    return f.operator({ action: 'collect', statement: statement.id, rail: 'akira_test', outcome });
  };
  const moved = (kind, lineId) => f.sql.prepare(`SELECT COALESCE(SUM(amount_minor), 0) AS n FROM noah_akira_moves WHERE kind=? ${lineId ? 'AND line_id=?' : ''}`).get(...(lineId ? [kind, lineId] : [kind])).n;
  const audit = async () => (await f.call(REVIEWER, 'GET', '?audit=1')).body.audit;
  return { ...f, give, ready, lines, feeLines, close, collect, moved, audit };
}

/** 監査の J1〜J11 が、全部 0。 */
async function assertAudit(f) {
  const audit = await f.audit();
  for (const key of ['J1', 'J2', 'J3', 'J4', 'J5', 'J6', 'J7', 'J8', 'J9', 'J10', 'J11']) assert.equal(audit[key], 0, key);
}

void test('the surcharge formula is ceil(S ÷ (1 − rate)) − S in whole yen, and one sum never costs more than its parts', () => {
  assert.equal(BPS, 360);
  for (const [amount, fee] of [[0, 0], [1, 1], [26, 1], [27, 2], [100, 4], [500, 19], [1_000, 38], [NOAH_SUPPORT_MAX_MINOR, 3_735]]) {
    assert.equal(noahSupportSurcharge(amount, BPS), fee, String(amount));
  }
  // 率が 0 の時は 0。率が高い時も、整数のまま。
  assert.equal(noahSupportSurcharge(1_000, 0), 0);
  assert.equal(noahSupportSurcharge(3, 9_999), 3 * 9_999);
  assert.equal(noahSupportSurcharge(99_999_999, 1), 10_001);
  for (const bad of [[-1, BPS], [1.5, BPS], [1, -1], [1, 10_000], [1, 0.5], [Number.NaN, BPS]]) assert.throws(() => noahSupportSurcharge(...bad), RangeError);
  // 合計から実費の率を引いた残りは、額を下回らない。1 円少ない上乗せでは、下回る（一番小さい上乗せ）。
  const random = randomFrom(7);
  for (let round = 0; round < 400; round += 1) {
    const bps = 1 + random(2_000);
    const parts = Array.from({ length: 1 + random(12) }, () => 1 + random(round % 3 === 0 ? 3 : 5_000));
    const sum = parts.reduce((a, b) => a + b, 0);
    const fee = noahSupportSurcharge(sum, bps);
    assert.ok(BigInt(sum + fee) * BigInt(10_000 - bps) >= BigInt(sum) * 10_000n);
    assert.ok(BigInt(sum + fee - 1) * BigInt(10_000 - bps) < BigInt(sum) * 10_000n);
    // まとめた上乗せは、1 件ごとの上乗せの足し算を超えない。
    assert.ok(fee <= parts.reduce((a, b) => a + noahSupportSurcharge(b, bps), 0), `${String(bps)}:${parts.join(',')}`);
  }
  // 率の読み方: 取り分の決まりの定数だけから。会社が実費を持つ決まりの時は 0（上乗せを取らない）。
  assert.equal(BPS, SUPPORT_SURCHARGE_BPS);
  assert.equal(noahSupportFeeBps(AKIRA_CLOSED), 0);
  for (const testFeeBps of [0, 1, 9_999, 10_000]) assert.equal(noahSupportFeeBps({ ...AKIRA_DECIDED, testFeeBps }), SUPPORT_SURCHARGE_BPS);
  // 押す前に見せる 3 つの額。入り: 応援 + 実費 = 合計、作った人は応援の額。切り: 合計は応援の額、作った人は実費の計算を引いた額。
  assert.deepEqual(noahSupportQuote(500, BPS, true), { surcharge: true, amountMinor: 500, feeMinor: 19, totalMinor: 519, creatorMinor: 500 });
  assert.deepEqual(noahSupportQuote(500, BPS, false), { surcharge: false, amountMinor: 500, feeMinor: 18, totalMinor: 500, creatorMinor: 482 });
  assert.deepEqual(noahSupportQuote(500, 0, true), { surcharge: false, amountMinor: 500, feeMinor: 0, totalMinor: 500, creatorMinor: 500 });
  assert.equal(noahSupportFeeEstimate(500, BPS), akiraTestFee(500, BPS));
});

void test('pressing with the surcharge writes the support line and one fee line of the shown amount, and bills nothing yet', async (t) => {
  const f = supportFixture(t);
  await f.ready(FAN);
  const summary = (await f.call(FAN, 'GET', `?support=${AGENT}`)).body;
  assert.equal(summary.feeBps, BPS);
  const created = await f.give(FAN, 500, on(500));
  assert.equal(created.status, 200, JSON.stringify(created.body));
  assert.deepEqual(
    { state: created.body.support.state, surcharge: created.body.support.surcharge, fee: created.body.support.feeMinor, refunded: created.body.support.refunded },
    { state: 'pending', surcharge: true, fee: 19, refunded: false },
  );
  const [base, fee] = f.lines();
  assert.equal(f.lines().length, 2);
  assert.deepEqual(JSON.parse(base.detail), { support: true, surcharge: true, quote: 19 });
  assert.deepEqual(JSON.parse(fee.detail), { support: true, supportFee: base.id });
  assert.deepEqual(
    { kind: fee.kind, amount: fee.amount_minor, creator: fee.creator_owner_id, agent: fee.agent_ref, take: fee.take_bps, bearer: fee.psp_bearer, state: fee.state, month: fee.month, owner: fee.owner_id },
    { kind: 'purchase', amount: 19, creator: CREATOR, agent: AGENT, take: 0, bearer: 'creator', state: 'open', month: base.month, owner: FAN },
  );
  // その場で請求しない。
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_akira_statements').get().n, 0);
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_akira_collections').get().n, 0);
  // 見せた合計（応援 + 上乗せ）が、まだ払っていない額に入る。
  assert.equal((await f.call(FAN, 'GET')).body.me.unpaidMinor, 519);
  const mine = (await f.call(FAN, 'GET', `?support=${AGENT}`)).body.mine;
  assert.deepEqual(mine.map(item => [item.amountMinor, item.surcharge, item.feeMinor]), [[500, true, 19]]);
});

void test('the shown total must match: a different total, a missing total and a bad choice write nothing', async (t) => {
  const f = supportFixture(t);
  await f.ready(FAN);
  assert.equal((await f.give(FAN, 500, { surcharge: true, total: 518 })).status, 409);
  assert.equal((await f.give(FAN, 500, { surcharge: true, total: 520 })).status, 409);
  assert.equal((await f.give(FAN, 500, { surcharge: true })).status, 409);
  assert.equal((await f.give(FAN, 500, { surcharge: 'yes', total: 519 })).status, 400);
  assert.equal((await f.give(FAN, 500, { surcharge: true, total: 0 })).status, 400);
  assert.equal((await f.give(FAN, 500, { surcharge: false, total: 519 })).status, 409);
  assert.equal((await f.give(FAN, 500, { extra: 1 })).status, 400);
  assert.equal(f.lines().length, 0);
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_supports').get().n, 0);
  // 切った時と、何も送らない古い画面は、今までと同じ 1 行（上乗せの行は無い）。
  assert.equal((await f.give(FAN, 500, { surcharge: false, total: 500 })).status, 200);
  const old = await f.give(FAN, 300);
  assert.equal(old.status, 200);
  assert.deepEqual([old.body.support.surcharge, old.body.support.feeMinor], [false, 0]);
  assert.deepEqual(f.lines().map(line => line.detail), ['{"support":true}', '{"support":true}']);
});

void test('the monthly cap counts the shown total: exactly the cap passes, 1 yen over is refused and writes nothing', async (t) => {
  for (const [capMinor, status] of [[519, 200], [518, 409], [500, 409]]) {
    const f = supportFixture(t);
    await f.ready(FAN, capMinor);
    const result = await f.give(FAN, 500, on(500));
    assert.equal(result.status, status, String(capMinor));
    assert.equal(f.lines().length, status === 200 ? 2 : 0, String(capMinor));
    assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_supports').get().n, status === 200 ? 1 : 0);
    // 上限ちょうどまで使った後は、1 円も足せない。
    if (status === 200) assert.equal((await f.give(FAN, 1, on(1))).status, 409);
  }
});

void test('the same press twice, a late duplicate and three presses at once never double the support or the surcharge', async (t) => {
  const f = supportFixture(t);
  await f.ready(FAN, 3_000);
  const id = request();
  const first = await f.give(FAN, 500, on(500), AGENT, id);
  const again = await f.give(FAN, 500, on(500), AGENT, id);
  assert.deepEqual([first.status, again.status, again.body.duplicate], [200, 200, true]);
  assert.equal(again.body.support.feeMinor, 19);
  // 同じ番号で、上乗せの選び方だけが違う物は、断る。
  assert.equal((await f.give(FAN, 500, {}, AGENT, id)).status, 409);
  assert.equal((await f.give(FAN, 500, { surcharge: false }, AGENT, id)).status, 409);
  assert.equal(f.lines().length, 2);
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_supports').get().n, 1);

  // 同時に 3 つ（2 つのタブ・押し直し）。合計が上限を超えない。通らなかった応援の上乗せの行は、残らない。
  const g = supportFixture(t);
  await g.ready(FAN, 3_000);
  const results = await Promise.all([g.give(FAN, 1_400, on(1_400)), g.give(FAN, 1_400, on(1_400)), g.give(FAN, 1_400, on(1_400))]);
  const passed = results.filter(result => result.status === 200).length;
  assert.equal(passed, 2, JSON.stringify(results.map(result => result.status)));
  assert.equal(results.filter(result => result.status === 409).length, 1);
  const unpaid = g.sql.prepare("SELECT COALESCE(SUM(amount_minor), 0) AS n FROM noah_akira_lines WHERE state IN ('open', 'billed')").get().n;
  assert.ok(unpaid <= 3_000, String(unpaid));
  assert.equal(g.sql.prepare('SELECT COUNT(*) AS n FROM noah_supports').get().n, 2);
  // 生きている上乗せの行は、応援 1 件に 1 つまで。
  assert.equal(g.sql.prepare(`SELECT COUNT(*) AS n FROM (SELECT json_extract(detail, '$.supportFee') AS base FROM noah_akira_lines
    WHERE json_extract(detail, '$.supportFee') IS NOT NULL AND state <> 'void' GROUP BY base HAVING COUNT(*) > 1)`).get().n, 0);
});

void test('a batch that fails at the fee line writes neither line nor the support', async (t) => {
  const f = supportFixture(t);
  await f.ready(FAN);
  f.hooks.failBatch = (_n, _index, query) => query.includes('FROM noah_akira_lines b WHERE b.id=?6');
  assert.equal((await f.give(FAN, 500, on(500))).status, 503);
  f.hooks.failBatch = null;
  assert.equal(f.lines().length, 0);
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_supports').get().n, 0);
});

void test('100 supports of 1 yen: the surcharge is computed once on the sum, the creator receives the support amount, the company row is 0', async (t) => {
  const f = supportFixture(t);
  await f.ready(FAN, 3_000);
  for (let n = 0; n < 100; n += 1) assert.equal((await f.give(FAN, 1, on(1))).status, 200);
  // 押した時は、1 件ごとに見せた額（1 円 + 1 円）が、上限に数えられている。
  assert.equal(f.lines("state='open'").reduce((sum, line) => sum + line.amount_minor, 0), 200);
  assert.equal((await f.close()).body.formed, 1);
  const statement = f.sql.prepare('SELECT * FROM noah_akira_statements').get();
  // 上乗せは、まとめた 100 円に 1 回だけ（4 円）。1 件ごとの足し算（100 円）ではない。
  assert.equal(noahSupportSurcharge(100, BPS), 4);
  assert.deepEqual([statement.total_minor, statement.collect_minor, statement.line_count], [104, 104, 104]);
  assert.equal(f.feeLines("state='billed'").reduce((sum, line) => sum + line.amount_minor, 0), 4);
  assert.equal(f.feeLines("state='void' AND close_reason='support_fee_replaced'").length, 100);
  assert.equal(f.lines("state='open'").length, 0);
  // 本人の一覧では、割り当てた上乗せの合計が 4 円。
  const mine = (await f.call(FAN, 'GET', `?support=${AGENT}`)).body.mine;
  assert.equal(mine.length, 20);

  assert.equal((await f.collect()).status, 200);
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_akira_collections').get().n, 1);
  const balances = f.balances();
  assert.equal(balances[`person:${CREATOR}`], 100);
  assert.equal(balances.company ?? 0, 0);
  assert.equal(balances[`person:${FAN}`] ?? 0, 0);
  assert.equal(f.moved('market_take'), 0);
  assert.equal(f.moved('psp_share'), f.moved('psp_fee'));
  assert.equal(Object.values(balances).reduce((a, b) => a + b, 0), 0);
  // 応援の行は、どれも、作った人の受け取りが応援の額と同じ（実費は、上乗せの行で受ける）。
  for (const line of f.lines("json_extract(detail, '$.surcharge') = 1")) {
    assert.equal(f.moved('sale', line.id), line.amount_minor);
    assert.equal(f.moved('psp_share', line.id), 0);
  }
  await assertAudit(f);
});

void test('a single 1 yen support stays below the minimum charge: nothing is billed and nothing is replaced', async (t) => {
  const f = supportFixture(t);
  await f.ready(FAN);
  assert.equal((await f.give(FAN, 1, on(1))).status, 200);
  const closed = await f.close();
  assert.deepEqual([closed.body.formed, closed.body.carried], [0, 1]);
  assert.deepEqual(f.lines().map(line => [line.amount_minor, line.state]), [[1, 'open'], [1, 'open']]);
});

void test('paid from the receiving balance only: no surcharge row; part balance: the surcharge covers the card part only', async (t) => {
  const f = supportFixture(t);
  await f.ready(FAN);
  assert.equal((await f.operator({ action: 'adjust', from: 'company', to: `person:${FAN}`, amountMinor: 1_000, reference: 'seed-balance-1', note: '試験のために残高を入れる' })).status, 200);
  assert.equal((await f.give(FAN, 500, on(500))).status, 200);
  assert.equal((await f.close()).body.formed, 1);
  const statement = f.sql.prepare('SELECT * FROM noah_akira_statements').get();
  assert.deepEqual([statement.total_minor, statement.offset_minor, statement.collect_minor, statement.line_count], [500, 500, 0, 1]);
  // 上乗せの行は 0（見せた額の行は、取り消した）。
  assert.equal(f.feeLines().length, 0);
  assert.equal((await f.collect()).status, 200);
  const balances = f.balances();
  assert.equal(balances[`person:${CREATOR}`], 500);
  assert.equal(balances[`person:${FAN}`], 500);
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_akira_collections').get().n, 0);
  await assertAudit(f);

  // 残高が 200 円の時: カードで払う 300 円の分だけに、上乗せ（12 円）。
  const g = supportFixture(t);
  await g.ready(FAN);
  await g.operator({ action: 'adjust', from: 'company', to: `person:${FAN}`, amountMinor: 200, reference: 'seed-balance-2', note: '試験のために残高を入れる' });
  assert.equal((await g.give(FAN, 500, on(500))).status, 200);
  await g.close();
  const part = g.sql.prepare('SELECT * FROM noah_akira_statements').get();
  assert.equal(noahSupportSurcharge(300, BPS), 12);
  assert.deepEqual([part.total_minor, part.offset_minor, part.collect_minor], [512, 200, 312]);
  // 見せた額（500 円の全部をカードで払う時の 19 円）を超えない。
  assert.ok(noahSupportSurcharge(300, BPS) <= noahSupportSurcharge(500, BPS));
  assert.equal((await g.collect()).status, 200);
  const fee = akiraTestFee(312, BPS);
  const [base] = g.lines("json_extract(detail, '$.surcharge') = 1");
  assert.equal(g.moved('sale', base.id), 500);
  assert.equal(g.balances()[`person:${CREATOR}`], 500 + 12 - fee);
  assert.equal(g.balances().company, -200);
  await assertAudit(g);
});

void test('several creators and a usage line in one statement: no creator gets less than the support, and in this mix the usage line carries the same fee as without the marks', async (t) => {
  const makers = { [AGENT]: CREATOR, 'tool-agent-2': 'creator-2' };
  const f = supportFixture(t, { makers });
  await f.ready(FAN, 3_000);
  assert.equal((await f.give(FAN, 26, on(26))).status, 200);
  assert.equal((await f.give(FAN, 1, on(1), 'tool-agent-2')).status, 200);
  assert.equal((await f.operator({ action: 'line.add', ownerId: FAN, kind: 'agent_usage', amount: 300, reference: 'use-1', label: 'use', month: '2026-12', creatorOwnerId: 'creator-3' })).status, 200);
  await f.close();
  const statement = f.sql.prepare('SELECT * FROM noah_akira_statements').get();
  // 上乗せは、まとめた 27 円に 2 円。見せた額の足し算（1 円 + 1 円）を超えない。
  assert.equal(statement.total_minor, 26 + 1 + 300 + 2);
  assert.equal(f.feeLines().reduce((sum, line) => sum + line.amount_minor, 0), 2);
  assert.equal((await f.collect()).status, 200);
  const balances = f.balances();
  // 上乗せは、見せた額（1 円ずつ）まで 1 件ずつ。応援の組が持つ実費は 1 円なので、余りの 1 円は、作った人に届く。どちらも、応援の額を下回らない。
  assert.deepEqual(f.feeLines().map(line => line.amount_minor), [1, 1]);
  assert.deepEqual([balances[`person:${CREATOR}`], balances['person:creator-2']], [26, 2]);
  for (const line of f.lines("json_extract(detail, '$.surcharge') = 1")) assert.equal(f.moved('sale', line.id), line.amount_minor);
  // この組み合わせでは、使った分の行の実費は、上乗せの印が無い時の計算と同じ（ほかの組み合わせでは、端数で 1 円か 2 円動く事がある）。
  const rows = f.lines("state='paid'");
  const plain = akiraSplit({
    lines: rows.map(line => ({ id: line.id, kind: line.kind, amountMinor: line.amount_minor, creatorOwnerId: line.creator_owner_id, takeBps: line.take_bps, pspBearer: line.psp_bearer })),
    offsetMinor: 0, collectMinor: statement.collect_minor, feeMinor: akiraTestFee(statement.collect_minor, BPS),
  });
  const usage = rows.find(line => line.kind === 'agent_usage');
  assert.equal(f.moved('psp_share', usage.id), plain.rows.find(row => row.id === usage.id).feeShareMinor);
  assert.equal(balances['person:creator-3'], plain.rows.find(row => row.id === usage.id).creatorNetMinor);
  assert.equal(f.moved('market_take'), 0);
  assert.equal(Object.values(balances).reduce((a, b) => a + b, 0), 0);
  await assertAudit(f);
});

void test('a threshold statement is merged into the month statement: the surcharge is recomputed once and old fee lines are void', async (t) => {
  const f = supportFixture(t);
  await f.ready(FAN, 30_000);
  // 1,000 円 + 38 円で、しきい値の明細ができる（請求は寄港日まで待つ）。
  assert.equal((await f.give(FAN, 1_000, on(1_000))).status, 200);
  const early = f.sql.prepare('SELECT * FROM noah_akira_statements').get();
  assert.deepEqual([early.cause, early.total_minor, early.line_count], ['threshold', 1_038, 2]);
  assert.equal((await f.give(FAN, 500, on(500))).status, 200);
  assert.equal((await f.close()).body.formed, 1);
  const statements = f.sql.prepare('SELECT * FROM noah_akira_statements ORDER BY created_at, id').all();
  assert.deepEqual(statements.map(row => [row.cause, row.state]), [['threshold', 'void'], ['month', 'open']]);
  // まとめた 1,500 円に 1 回（57 円）。前の明細の上乗せの行と、見せた額の行は、取り消してある。
  assert.equal(noahSupportSurcharge(1_500, BPS), 57);
  assert.deepEqual([statements[1].total_minor, statements[1].line_count], [1_557, 4]);
  assert.deepEqual(f.feeLines("state='billed'").map(line => line.amount_minor).sort((a, b) => a - b), [19, 38]);
  assert.equal(f.feeLines("state='void' AND close_reason='support_fee_replaced'").length, 3);
  assert.equal(f.lines("state='open'").length, 0);
  assert.equal((await f.collect()).status, 200);
  assert.equal(f.balances()[`person:${CREATOR}`], 1_500 + 57 - akiraTestFee(1_557, BPS));
  for (const line of f.lines("json_extract(detail, '$.surcharge') = 1")) assert.equal(f.moved('sale', line.id), line.amount_minor);
  await assertAudit(f);
});

void test('a failed charge keeps the same statement and the same surcharge; the retry charges once', async (t) => {
  const f = supportFixture(t);
  await f.ready(FAN, 30_000);
  assert.equal((await f.give(FAN, 1_000, on(1_000))).status, 200);
  const statement = f.sql.prepare('SELECT * FROM noah_akira_statements').get();
  assert.equal((await f.collect('failed')).status, 200);
  assert.equal(f.sql.prepare('SELECT state FROM noah_akira_statements WHERE id=?').get(statement.id).state, 'past_due');
  // 失敗の後に閉めても、押し直しても、明細も上乗せも増えない。
  await f.close();
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_akira_statements').get().n, 1);
  assert.deepEqual(f.feeLines().map(line => [line.amount_minor, line.state, line.statement_id]), [[38, 'billed', statement.id]]);
  assert.equal((await f.collect()).status, 200);
  const collections = f.sql.prepare('SELECT state, amount_minor FROM noah_akira_collections ORDER BY attempt').all();
  assert.deepEqual(collections.map(row => [row.state, row.amount_minor]), [['failed', 1_038], ['succeeded', 1_038]]);
  assert.equal(f.balances()[`person:${CREATOR}`], 1_000 + 38 - akiraTestFee(1_038, BPS));
  await assertAudit(f);
});

void test('cancel before billing voids both lines and frees the cap', async (t) => {
  const f = supportFixture(t);
  await f.ready(FAN, 519);
  const support = (await f.give(FAN, 500, on(500))).body.support;
  assert.equal((await f.give(FAN, 500, on(500))).status, 409);
  const cancelled = await f.post(FAN, { action: 'support.cancel', support: support.id });
  assert.equal(cancelled.status, 200);
  assert.deepEqual(f.lines().map(line => [line.state, line.close_reason]), [['void', 'support_cancelled'], ['void', 'support_cancelled']]);
  assert.equal((await f.give(FAN, 500, on(500))).status, 200);
});

void test('refund returns the support and its surcharge once; the creator returns only what the creator received', async (t) => {
  const f = supportFixture(t);
  await f.ready(FAN, 30_000);
  const support = (await f.give(FAN, 1_000, on(1_000))).body.support;
  // 請求の前は、返金ではなく取り消し。
  assert.equal((await f.operator({ action: 'support.refund', support: support.id, reason: '試験' })).status, 409);
  assert.equal((await f.collect()).status, 200);
  const fee = akiraTestFee(1_038, BPS);
  const received = 1_000 + 38 - fee;
  assert.equal(f.balances()[`person:${CREATOR}`], received);
  // 審査者でない人には 404。番号が無い時も 404。
  assert.equal((await f.post(FAN, { action: 'support.refund', support: support.id, reason: 'x' })).status, 404);
  assert.equal((await f.operator({ action: 'support.refund', support: request(), reason: '試験' })).status, 404);
  assert.equal((await f.operator({ action: 'support.refund', support: support.id })).status, 400);

  const refunded = await f.operator({ action: 'support.refund', support: support.id, reason: '本人の申し出' });
  assert.equal(refunded.status, 200, JSON.stringify(refunded.body));
  assert.deepEqual([refunded.body.duplicate, refunded.body.refundedMinor, refunded.body.feeMinor, refunded.body.support.refunded], [false, 1_038, 38, true]);
  const balances = f.balances();
  // 応援した人には、払った全部（応援 + 上乗せ）が戻る。作った人は、受け取った額だけを返す（マイナスにならない）。
  assert.equal(balances[`person:${FAN}`] ?? 0, 0);
  assert.equal(balances[`person:${CREATOR}`] ?? 0, 0);
  assert.equal(f.moved('refund_out'), 1_038);
  assert.equal(f.moved('refund_sale'), received);
  // 決済の会社が戻さない実費は、会社が持つ（返金にかかる決済の実費）。
  assert.equal(balances.company, -fee);
  assert.equal(Object.values(balances).reduce((a, b) => a + b, 0), 0);
  assert.deepEqual(f.lines().filter(line => line.state !== 'void').map(line => line.state), ['refunded', 'refunded']);

  // 同じ返金を 2 回送っても、1 回分。
  const entries = f.sql.prepare("SELECT COUNT(*) AS n FROM noah_akira_entries WHERE kind='refund'").get().n;
  const again = await f.operator({ action: 'support.refund', support: support.id, reason: '本人の申し出' });
  assert.deepEqual([again.status, again.body.duplicate], [200, true]);
  assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM noah_akira_entries WHERE kind='refund'").get().n, entries);
  assert.equal(entries, 2);
  assert.deepEqual(f.balances(), balances);
  // 返金した応援は、合計にも、本人の一覧にも出ない。
  const summary = (await f.call(FAN, 'GET', `?support=${AGENT}`)).body;
  assert.deepEqual([summary.totalMinor, summary.people, summary.mineMinor, summary.mine.length], [0, 0, 0, 0]);
  await assertAudit(f);
});

void test('refund without the surcharge: the creator returns the net and never goes below zero for that support', async (t) => {
  const f = supportFixture(t);
  await f.ready(FAN, 30_000);
  const support = (await f.give(FAN, 1_000)).body.support;
  assert.equal((await f.collect()).status, 200);
  const fee = akiraTestFee(1_000, BPS);
  assert.equal(f.balances()[`person:${CREATOR}`], 1_000 - fee);
  const refunded = await f.operator({ action: 'support.refund', support: support.id, reason: '本人の申し出' });
  assert.deepEqual([refunded.status, refunded.body.refundedMinor, refunded.body.feeMinor], [200, 1_000, 0]);
  const balances = f.balances();
  assert.equal(balances[`person:${CREATOR}`] ?? 0, 0);
  assert.equal(balances[`person:${FAN}`] ?? 0, 0);
  assert.equal(balances.company, -fee);
  // 返金の後に、作った人の受け取り（入金 − 返金）がマイナスの行は 0。
  const negative = f.sql.prepare(`SELECT COUNT(*) AS n FROM (SELECT line_id,
      SUM(CASE kind WHEN 'sale' THEN amount_minor WHEN 'refund_sale' THEN -amount_minor ELSE 0 END) AS net
    FROM noah_akira_moves WHERE line_id IS NOT NULL GROUP BY line_id HAVING net < 0)`).get().n;
  assert.equal(negative, 0);
});

void test('if the rate changes after the press, the charge never passes the shown total', async (t) => {
  // 率は定数なので、変わるのは、コードを替えた時だけ。前の率（1%・10%）で見せた応援が残っている形を作る。今の率では 19 円。
  for (const [shownBps, shown, expected] of [[100, 6, 6], [1_000, 56, 19]]) {
    assert.equal(noahSupportSurcharge(500, shownBps), shown);
    const f = supportFixture(t);
    await f.ready(FAN);
    assert.equal((await f.give(FAN, 500, on(500))).status, 200);
    f.sql.prepare("UPDATE noah_akira_lines SET detail=json_set(detail, '$.quote', ?) WHERE json_extract(detail, '$.surcharge')=1").run(shown);
    f.sql.prepare("UPDATE noah_akira_lines SET amount_minor=? WHERE json_extract(detail, '$.supportFee') IS NOT NULL").run(shown);
    assert.equal((await f.close()).body.formed, 1);
    const statement = f.sql.prepare('SELECT * FROM noah_akira_statements').get();
    assert.equal(statement.total_minor, 500 + expected, String(shownBps));
    assert.ok(statement.total_minor <= 500 + shown);
  }
});

void test('the surcharge rate cannot be moved by the settings text: testFeeBps 9,999 changes neither the shown nor the billed surcharge', async (t) => {
  for (const testFeeBps of [0, 1, 9_999]) {
    const f = supportFixture(t, { rules: JSON.stringify({ testFeeBps }) });
    await f.ready(FAN, 30_000);
    assert.equal((await f.call(FAN, 'GET', `?support=${AGENT}`)).body.feeBps, SUPPORT_SURCHARGE_BPS);
    // 3 円の応援に見せる合計は 4 円。30,000 円の合計は、断る。
    assert.equal((await f.give(FAN, 3, { surcharge: true, total: 30_000 })).status, 409);
    assert.equal((await f.give(FAN, 3, { surcharge: true, total: 4 })).status, 200);
    assert.equal((await f.give(FAN, 500, { surcharge: true, total: 519 })).status, 200);
    assert.equal((await f.close()).body.formed, 1);
    assert.equal(f.sql.prepare('SELECT total_minor FROM noah_akira_statements').get().total_minor, 503 + noahSupportSurcharge(503, 360));
  }
});

void test('with the fee on the company there is no surcharge to choose, and the old flow is unchanged', async (t) => {
  for (const rules of [{ pspBearerZeroTake: 'company' }]) {
    const f = supportFixture(t, { rules: JSON.stringify(rules) });
    await f.ready(FAN);
    assert.equal((await f.call(FAN, 'GET', `?support=${AGENT}`)).body.feeBps, 0);
    assert.equal((await f.give(FAN, 500, { surcharge: true, total: 500 })).status, 409);
    assert.equal((await f.give(FAN, 500, { surcharge: true, total: 519 })).status, 409);
    assert.equal(f.lines().length, 0);
    assert.equal((await f.give(FAN, 500, { surcharge: false, total: 500 })).status, 200);
    assert.deepEqual(f.lines().map(line => line.detail), ['{"support":true}']);
  }
});

void test('closed setting and missing table: the entrance answers exactly as before and writes nothing', async (t) => {
  const answers = [];
  for (const options of [{ support: { open: false, pool: null } }, { support: null }, { table: false }]) {
    const f = supportFixture(t, options);
    await f.ready(FAN);
    const got = [
      await f.give(FAN, 500, on(500)),
      await f.give(FAN, 500),
      await f.post(FAN, { action: 'support.refund', support: request(), reason: 'x' }),
      await f.operator({ action: 'support.refund', support: request(), reason: 'x' }),
      await f.operator({ action: 'support.refund' }),
      await f.call(FAN, 'GET', `?support=${AGENT}`),
    ];
    for (const result of got) assert.deepEqual([result.status, result.body], [404, { error: '見つかりません。' }]);
    assert.equal(f.lines().length, 0);
    answers.push(JSON.stringify((await f.call(FAN, 'GET')).body));
  }
  // お金の画面の答えも、応援の設定で変わらない。
  const open = supportFixture(t);
  await open.ready(FAN);
  const body = JSON.stringify((await open.call(FAN, 'GET')).body);
  for (const answer of answers) assert.equal(answer, body);
  // アキラ決済が閉じている時も、閉じる。
  const closed = akiraFixture(t, { open: false, agentFacts: { agent: async () => ({ maker: CREATOR, companyRun: false }) }, support: { open: true, pool: null } });
  closed.sql.exec(SUPPORT_SQL.replaceAll('--> statement-breakpoint', ''));
  assert.equal((await closed.post(FAN, { action: 'support.create', request: request(), agentRef: AGENT, amount: 500, ...on(500) })).status, 404);
  assert.equal((await closed.operator({ action: 'support.refund', support: request(), reason: 'x' })).status, 404);
});

void test('the split with surcharge marks: sums stay exact, the support group never takes the rounding yen, and a shortage stays on the support rows', () => {
  const random = randomFrom(11);
  for (let round = 0; round < 3_000; round += 1) {
    const lines = [];
    const supports = 1 + random(6);
    for (let n = 0; n < supports; n += 1) lines.push({ id: `s${String(n)}`, kind: 'purchase', amountMinor: 1 + random(3_000), creatorOwnerId: `c${String(random(3))}`, takeBps: 0, pspBearer: 'creator', surcharge: 'base' });
    for (let n = 0; n < random(4); n += 1) lines.push({ id: `u${String(n)}`, kind: 'agent_usage', amountMinor: 1 + random(3_000), creatorOwnerId: 'maker', takeBps: 0, pspBearer: 'creator' });
    if (random(3) === 0) lines.push({ id: 'p', kind: 'plan', amountMinor: 800, creatorOwnerId: null, takeBps: 10_000, pspBearer: 'company' });
    const bases = lines.filter(line => line.surcharge === 'base');
    for (const base of bases) if (random(4) !== 0) lines.push({ id: `f-${base.id}`, kind: 'purchase', amountMinor: 1 + random(120), creatorOwnerId: base.creatorOwnerId, takeBps: 0, pspBearer: 'creator', surcharge: 'fee' });
    const total = lines.reduce((sum, line) => sum + line.amountMinor, 0);
    const offsetMinor = random(3) === 0 ? random(total + 1) : 0;
    const collectMinor = total - offsetMinor;
    const feeMinor = collectMinor === 0 ? 0 : random(Math.floor(collectMinor / 20) + 1);
    const split = akiraSplit({ lines, offsetMinor, collectMinor, feeMinor });
    const plain = akiraSplit({ lines: lines.map(({ surcharge: _mark, ...line }) => line), offsetMinor, collectMinor, feeMinor });
    // 入金の取引の検査（行ごとの上限・合計）を通る。
    akiraPaidMoves({ realm: 'test', payer: 'payer', rail: 'akira_test', statementId: 'st', lines: lines.map(line => ({ id: line.id, kind: line.kind, creatorOwnerId: line.creatorOwnerId })), split });
    assert.equal(split.rows.reduce((sum, row) => sum + row.cardPartMinor, 0), collectMinor);
    assert.equal(split.rows.reduce((sum, row) => sum + row.feePartMinor, 0), feeMinor);
    const marked = lines.flatMap((line, i) => line.surcharge ? [i] : []);
    const sum = (rows, key, at) => at.reduce((a, i) => a + rows[i][key], 0);
    assert.equal(sum(split.rows, 'cardPartMinor', marked), sum(plain.rows, 'cardPartMinor', marked));
    const fees = lines.flatMap((line, i) => line.surcharge === 'fee' ? [i] : []);
    if (!fees.length) {
      assert.deepEqual(split, plain);
      continue;
    }
    // 応援の組が持つ実費は、切り捨て。残り（端数を含む）は、印の無い行が持つ。印の無い行の、カードの分は変わらない。
    const cardMinor = sum(split.rows, 'cardPartMinor', marked);
    const groupFee = collectMinor === 0 ? 0 : Math.floor(feeMinor * cardMinor / collectMinor);
    assert.equal(sum(split.rows, 'feePartMinor', marked), groupFee);
    lines.forEach((line, i) => {
      if (!line.surcharge) assert.equal(split.rows[i].cardPartMinor, plain.rows[i].cardPartMinor);
      if (!line.surcharge) assert.ok(split.rows[i].feePartMinor <= split.rows[i].cardPartMinor);
    });
    // 組の実費は、先に上乗せの行で受ける。足りない分だけが、応援の行（受け取る側）に出る。率が高すぎる時も、会社は払わない。
    const baseAt = lines.flatMap((line, i) => line.surcharge === 'base' ? [i] : []);
    const shortage = Math.max(0, groupFee - sum(split.rows, 'cardPartMinor', fees));
    assert.equal(sum(split.rows, 'feeShareMinor', baseAt), shortage);
    assert.equal(sum(split.rows, 'creatorNetMinor', baseAt), sum(split.rows, 'amountMinor', baseAt) - shortage);
    assert.equal(split.companyNetMinor, lines.some(line => line.id === 'p') ? 800 - split.rows.find(row => row.id === 'p').feePartMinor : 0);
  }
});

void test('same rate for the fee and the surcharge: the creator receives exactly the support in every mix of lines', () => {
  const random = randomFrom(20_261_225);
  const usage = (n, amountMinor) => ({ id: `u${String(n)}`, kind: 'agent_usage', amountMinor, creatorOwnerId: 'maker', takeBps: 0, pspBearer: 'creator' });
  const check = (supports, others) => {
    const bases = supports.map((amountMinor, n) => ({ id: `s${String(n)}`, kind: 'purchase', amountMinor, creatorOwnerId: `c${String(n)}`, takeBps: 0, pspBearer: 'creator', surcharge: 'base' }));
    const surcharge = noahSupportSurcharge(supports.reduce((a, b) => a + b, 0), BPS);
    const parts = akiraAllocateWithin(surcharge, supports, supports.map(amount => noahSupportSurcharge(amount, BPS)));
    assert.equal(parts.reduce((a, b) => a + b, 0), surcharge);
    const fees = parts.flatMap((amountMinor, n) => amountMinor > 0 ? [{ ...bases[n], id: `f${String(n)}`, amountMinor, surcharge: 'fee' }] : []);
    const lines = [...others, ...bases, ...fees];
    const collectMinor = lines.reduce((sum, line) => sum + line.amountMinor, 0);
    const feeMinor = akiraTestFee(collectMinor, BPS);
    const split = akiraSplit({ lines, offsetMinor: 0, collectMinor, feeMinor });
    assert.equal(split.rows.reduce((sum, row) => sum + row.feePartMinor, 0), feeMinor);
    lines.forEach((line, i) => {
      if (line.surcharge === 'base') assert.equal(split.rows[i].creatorNetMinor, line.amountMinor, JSON.stringify([supports, others.map(other => other.amountMinor)]));
    });
  };
  check([5_537], [usage(0, 317), usage(1, 453)]);
  for (let round = 0; round < 20_000; round += 1) {
    const top = round % 2 ? 200 : 6_000;
    const others = Array.from({ length: random(5) }, (_, n) => random(5) === 0
      ? { id: `p${String(n)}`, kind: 'plan', amountMinor: 800, creatorOwnerId: null, takeBps: 10_000, pspBearer: 'company' } : usage(n, 1 + random(top)));
    check(Array.from({ length: 1 + random(5) }, () => 1 + random(top)), others);
  }
});

void test('mixed statements through the store, with and without a balance: the creator receives the support, the surcharge stays inside each shown amount', async (t) => {
  const random = randomFrom(5_537);
  const makers = { [AGENT]: CREATOR, 'tool-agent-2': 'creator-2' };
  for (let round = 0; round < 60; round += 1) {
    const f = supportFixture(t, { makers });
    await f.ready(FAN, 30_000);
    // 使った分を先に入れて、しきい値の明細ができる前に止める。最初の回は、1 円足りなくなっていた組み合わせ。
    const usages = round === 0 ? [317, 453] : Array.from({ length: random(4) }, () => 1 + random(300));
    const supports = round === 0 ? [5_537] : Array.from({ length: 1 + random(4) }, () => 1 + random(round % 2 ? 60 : 3_000));
    if (round > 0 && random(3) === 0) await f.operator({ action: 'adjust', from: 'company', to: `person:${FAN}`, amountMinor: 1 + random(1_500), reference: 'seed-mix', note: '試験のために残高を入れる' });
    for (const [n, amount] of usages.entries()) assert.equal((await f.operator({ action: 'line.add', ownerId: FAN, kind: 'agent_usage', amount, reference: `use-${String(n)}`, label: 'use', month: '2026-12', creatorOwnerId: 'creator-3' })).status, 200);
    for (const amount of supports) assert.equal((await f.give(FAN, amount, on(amount), random(2) ? AGENT : 'tool-agent-2')).status, 200);
    if ((await f.close()).status !== 200 || !f.sql.prepare("SELECT 1 FROM noah_akira_statements WHERE state='open'").get()) continue;
    assert.equal((await f.collect()).status, 200);
    const note = JSON.stringify({ round, usages, supports });
    const fees = f.feeLines("state='paid'");
    for (const base of f.lines("state='paid' AND json_extract(detail, '$.surcharge') = 1")) {
      assert.equal(f.moved('sale', base.id), base.amount_minor, note);
      assert.equal(f.moved('psp_share', base.id), 0, note);
      const own = fees.filter(line => JSON.parse(line.detail).supportFee === base.id).reduce((sum, line) => sum + line.amount_minor, 0);
      assert.ok(own <= JSON.parse(base.detail).quote, note);
    }
    assert.equal(f.moved('psp_share'), f.moved('psp_fee'), note);
    await assertAudit(f);
  }
});

void test('a processor rate above the surcharge: the receiver carries the shortage, visible as psp_share on the support line; the company pays 0', async (t) => {
  // 決済の会社の実費が 5%、上乗せは 3.6% の計算。1,038 円に 52 円の実費。上乗せの 38 円で足りない 14 円。
  const f = supportFixture(t, { rules: JSON.stringify({ testFeeBps: 500 }) });
  await f.ready(FAN, 30_000);
  assert.equal((await f.give(FAN, 1_000, on(1_000))).status, 200);
  assert.equal((await f.collect()).status, 200);
  const [base] = f.lines("json_extract(detail, '$.surcharge') = 1");
  assert.equal(f.moved('psp_fee'), 52);
  assert.equal(f.moved('psp_share', base.id), 14);
  assert.equal(f.moved('sale', base.id), 986);
  assert.equal(f.balances()[`person:${CREATOR}`], 986);
  assert.equal(f.balances().company ?? 0, 0);
  await assertAudit(f);
});

void test('one support never gets more surcharge than it was shown: 1 yen and 26 yen next to a usage line', async (t) => {
  const f = supportFixture(t);
  await f.ready(FAN, 30_000);
  assert.equal((await f.operator({ action: 'line.add', ownerId: FAN, kind: 'agent_usage', amount: 300, reference: 'use-1', label: 'use', month: '2026-12', creatorOwnerId: 'creator-3' })).status, 200);
  for (const amount of [1, 26]) assert.equal((await f.give(FAN, amount, on(amount))).status, 200);
  await f.close();
  const mine = (await f.call(FAN, 'GET', `?support=${AGENT}`)).body.mine;
  assert.deepEqual(mine.map(item => [item.amountMinor, item.feeMinor]).sort((a, b) => a[0] - b[0]), [[1, 1], [26, 1]]);

  // 分け方そのもの: 合計は 1 円も違わず、上限を超えない。上限の足し算より多い分は、割り当てない。
  const random = randomFrom(26);
  for (let round = 0; round < 2_000; round += 1) {
    const weights = Array.from({ length: 1 + random(8) }, () => 1 + random(500));
    const caps = weights.map(() => random(6));
    const room = caps.reduce((a, b) => a + b, 0);
    const total = random(room + 3);
    const parts = akiraAllocateWithin(total, weights, caps);
    assert.equal(parts.reduce((a, b) => a + b, 0), Math.min(total, room));
    parts.forEach((part, i) => assert.ok(part >= 0 && part <= caps[i]));
  }
});

void test('the threshold does not count the surcharge: 964 to 999 yen supports stay open and can be cancelled, as without the surcharge', async (t) => {
  for (const [amount, statements] of [[963, 0], [964, 0], [999, 0], [1_000, 1]]) {
    for (const extra of [on(amount), {}]) {
      const f = supportFixture(t);
      await f.ready(FAN, 30_000);
      const created = await f.give(FAN, amount, extra);
      assert.equal(created.status, 200);
      assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_akira_statements').get().n, statements, String(amount));
      const cancelled = await f.post(FAN, { action: 'support.cancel', support: created.body.support.id });
      assert.equal(cancelled.status, statements ? 409 : 200, String(amount));
    }
  }
});

void test('unpaid lines of an earlier month count for the surcharge too: 1 yen over the cap writes nothing', async (t) => {
  // 前の月の使った分 2,481 円が未払い。500 円 + 19 円で、ちょうど 3,000 円。
  for (const [capMinor, status] of [[3_000, 200], [2_999, 409], [2_981, 409], [2_980, 409]]) {
    const f = supportFixture(t);
    await f.ready(FAN, capMinor);
    assert.equal((await f.operator({ action: 'line.add', ownerId: FAN, kind: 'agent_usage', amount: 2_481, reference: 'use-nov', label: 'use', month: '2026-11', creatorOwnerId: 'creator-3' })).status, 200);
    assert.equal((await f.give(FAN, 500, on(500))).status, status, String(capMinor));
    assert.equal(f.lines().length, status === 200 ? 3 : 1, String(capMinor));
    assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_supports').get().n, status === 200 ? 1 : 0);
  }
});

void test('the number of a cancelled support is refused, not answered as supported', async (t) => {
  for (const extra of [on(500), {}]) {
    const f = supportFixture(t);
    await f.ready(FAN);
    const id = request();
    assert.equal((await f.give(FAN, 500, extra, AGENT, id)).status, 200);
    assert.equal((await f.post(FAN, { action: 'support.cancel', support: id })).status, 200);
    const before = f.lines().length;
    const again = await f.give(FAN, 500, extra, AGENT, id);
    assert.equal(again.status, 409);
    assert.match(again.body.error, /取り消してあります/u);
    assert.ok(Object.hasOwn(NOAH_SUPPORT_MESSAGES, again.body.error));
    assert.equal(f.lines().length, before);
    // 新しい番号なら、応援できる。
    assert.equal((await f.give(FAN, 500, extra)).status, 200);
  }
});

void test('the number of a refunded support is refused, not answered as supported, and a new number works', async (t) => {
  for (const extra of [on(1_000), {}]) {
    for (const by of ['support', 'line']) {
      const f = supportFixture(t);
      await f.ready(FAN, 30_000);
      const id = request();
      assert.equal((await f.give(FAN, 1_000, extra, AGENT, id)).status, 200);
      assert.equal((await f.collect()).status, 200);
      // 請求が済んだだけの応援の送り直しは、今までと同じ（重ねの 200）。
      const charged = await f.give(FAN, 1_000, extra, AGENT, id);
      assert.deepEqual([charged.status, charged.body.duplicate, charged.body.support.refunded], [200, true, false]);
      const [base] = f.lines("state='paid' AND json_extract(detail, '$.supportFee') IS NULL");
      const body = by === 'support' ? { action: 'support.refund', support: id } : { action: 'refund', line: base.id };
      assert.equal((await f.operator({ ...body, reason: '本人の申し出' })).status, 200);
      const before = [f.lines().length, f.balances()];
      const again = await f.give(FAN, 1_000, extra, AGENT, id);
      assert.equal(again.status, 409);
      assert.match(again.body.error, /返金してあります/u);
      assert.ok(Object.hasOwn(NOAH_SUPPORT_MESSAGES, again.body.error));
      // ほかの人には、返金した事を教えない。
      const other = await f.give('fan-2', 1_000, extra, AGENT, id);
      assert.deepEqual([other.status, /返金/u.test(other.body.error)], [409, false]);
      assert.deepEqual([f.lines().length, f.balances()], before);
      assert.equal((await f.give(FAN, 1_000, extra)).status, 200);
    }
  }
});

void test('the operator refund by line returns the pair, whichever line is named, stops the thanks, and does it once', async (t) => {
  for (const named of ['base', 'fee']) {
    const f = supportFixture(t);
    await f.ready(FAN, 30_000);
    const support = (await f.give(FAN, 1_000, on(1_000))).body.support;
    const refund = async (line, reason = '本人の申し出') => f.operator({ action: 'refund', line, reason });
    const [base] = f.lines("json_extract(detail, '$.surcharge') = 1");
    const quoted = f.feeLines("state='void'")[0];
    // 請求の前と、取り消した上乗せの行は、返せない。何も書かない。
    assert.equal((await refund(base.id)).status, 409);
    assert.equal((await refund(quoted.id)).status, 409);
    assert.equal((await f.collect()).status, 200);
    assert.equal((await refund(quoted.id)).status, 409);
    assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM noah_akira_entries WHERE kind='refund'").get().n, 0);
    assert.equal((await f.audit()).J19, 0);
    const [fee] = f.feeLines("state='paid'");
    // 審査者でない人には 404。理由が無い時は 400。
    assert.equal((await f.post(FAN, { action: 'refund', line: base.id, reason: 'x' })).status, 404);
    assert.equal((await refund(base.id, ' ')).status, 400);

    const line = named === 'base' ? base : fee;
    const done = await refund(line.id);
    assert.equal(done.status, 200, JSON.stringify(done.body));
    assert.deepEqual([done.body.line.id, done.body.line.state, done.body.duplicate, done.body.refundedMinor, done.body.feeMinor], [line.id, 'refunded', false, 1_038, 38]);
    assert.deepEqual(f.lines("state <> 'void'").map(row => row.state), ['refunded', 'refunded']);
    assert.equal(f.moved('refund_out'), 1_038);
    const balances = f.balances();
    assert.deepEqual([balances[`person:${FAN}`] ?? 0, balances[`person:${CREATOR}`] ?? 0, balances.company], [0, 0, -akiraTestFee(1_038, BPS)]);
    // お礼を止める印が、support.refund と同じに付く。
    const row = f.sql.prepare('SELECT state, thanks_at, settled_at FROM noah_supports WHERE id=?').get(support.id);
    assert.equal(row.state, 'charged');
    assert.ok(row.thanks_at !== null && row.settled_at !== null);
    // どちらの行・どちらの操作で送り直しても、1 回分。
    for (const again of [await refund(base.id), await refund(fee.id), await f.operator({ action: 'support.refund', support: support.id, reason: 'もう一度' })]) {
      assert.deepEqual([again.status, again.body.duplicate], [200, true]);
    }
    assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM noah_akira_entries WHERE kind='refund'").get().n, 2);
    assert.deepEqual(f.balances(), balances);
    assert.equal((await f.audit()).J19, 0);
    await assertAudit(f);
  }
});

void test('a refund by line that cannot return the pair writes nothing; a processor that stops half way shows in J19 and the next call finishes', async (t) => {
  const setup = async (stripe) => {
    const f = supportFixture(t, stripe ? { stripe } : {});
    await f.ready(FAN, 30_000);
    const support = (await f.give(FAN, 1_000, on(1_000))).body.support;
    assert.equal((await f.collect()).status, 200);
    // 本物の決済の会社で集めた形にする（通信はしない）。
    f.sql.prepare("UPDATE noah_akira_collections SET rail='stripe_card', provider_ref='pi_test_1'").run();
    const [base] = f.lines("json_extract(detail, '$.surcharge') = 1");
    const [fee] = f.feeLines("state='paid'");
    return { f, support, base, fee };
  };
  const untouched = (f, support) => {
    assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM noah_akira_entries WHERE kind='refund'").get().n, 0);
    assert.deepEqual(f.lines("state <> 'void'").map(row => row.state), ['paid', 'paid']);
    assert.equal(f.sql.prepare('SELECT thanks_at FROM noah_supports WHERE id=?').get(support.id).thanks_at, null);
  };
  // 決済の接続が無い。
  const closed = await setup(null);
  const refused = await closed.f.operator({ action: 'refund', line: closed.base.id, reason: '試験' });
  assert.equal(refused.status, 409);
  assert.match(refused.body.error, /接続設定/u);
  untouched(closed.f, closed.support);

  const sent = [];
  let stopped = null;
  const stripe = { refund: async (input) => {
    sent.push(input);
    if (input.lineId === stopped) throw Error('timeout');
    return { refundRef: 're_1', status: 'succeeded' };
  } };
  const { f, support, base, fee } = await setup(stripe);
  // 決済の番号が無い。決済の会社へは、何も送らない。
  f.sql.prepare('UPDATE noah_akira_collections SET provider_ref=NULL').run();
  assert.equal((await f.operator({ action: 'refund', line: fee.id, reason: '試験' })).status, 409);
  assert.equal(sent.length, 0);
  untouched(f, support);
  f.sql.prepare("UPDATE noah_akira_collections SET provider_ref='pi_test_1'").run();
  // 上乗せの行の途中で、決済の会社の答えが止まった。監査に 1 と出る。もう一度呼ぶと、残りだけを返す。
  stopped = fee.id;
  assert.equal((await f.operator({ action: 'refund', line: base.id, reason: '試験' })).status, 409);
  assert.equal((await f.audit()).J19, 1);
  // 応援の行は、もう返した。お礼は、この時点で止まっている。
  assert.notEqual(f.sql.prepare('SELECT thanks_at FROM noah_supports WHERE id=?').get(support.id).thanks_at, null);
  stopped = null;
  const done = await f.operator({ action: 'refund', line: base.id, reason: '試験' });
  assert.deepEqual([done.status, done.body.duplicate, done.body.refundedMinor], [200, false, 1_038]);
  assert.deepEqual(sent.map(item => [item.lineId, item.amountMinor]), [[base.id, 1_000], [fee.id, 38], [fee.id, 38]]);
  assert.equal((await f.audit()).J19, 0);
});

void test('when the processor stops at the fee line, the refusal says the support line is already returned; a stop at the support line does not', async (t) => {
  const left = '応援の行は返しました。上乗せの行が残っています。もう一度押してください。';
  let stopped = null;
  const sent = [];
  const stripe = { refund: async (input) => {
    if (input.lineId === stopped) throw Error('timeout');
    sent.push(input.amountMinor);
    return { refundRef: 're_1', status: 'succeeded' };
  } };
  const f = supportFixture(t, { stripe });
  await f.ready(FAN, 30_000);
  const support = (await f.give(FAN, 1_000, on(1_000))).body.support;
  assert.equal((await f.collect()).status, 200);
  f.sql.prepare("UPDATE noah_akira_collections SET rail='stripe_card', provider_ref='pi_test_1'").run();
  const [base] = f.lines("json_extract(detail, '$.surcharge') = 1");
  const [fee] = f.feeLines("state='paid'");
  // 応援の行で止まった時は、何も返していない。今までの文のまま。
  stopped = base.id;
  const first = await f.operator({ action: 'refund', line: fee.id, reason: '試験' });
  assert.deepEqual([first.status, first.body.error], [409, '返金の結果を確かめています。']);
  assert.deepEqual(f.lines("state <> 'void'").map(row => row.state), ['paid', 'paid']);
  // 上乗せの行で止まった時は、応援の行を返した事を書く。押し直してまた止まっても、どの押し方でも、同じ文。応援の行は、2 回返さない。
  stopped = fee.id;
  for (const body of [{ action: 'refund', line: fee.id }, { action: 'refund', line: base.id }, { action: 'support.refund', support: support.id }]) {
    const half = await f.operator({ ...body, reason: '試験' });
    assert.deepEqual([half.status, half.body.error], [409, left]);
  }
  assert.deepEqual(sent, [1_000]);
  assert.equal((await f.audit()).J19, 1);
  stopped = null;
  assert.equal((await f.operator({ action: 'refund', line: fee.id, reason: '試験' })).status, 200);
  assert.deepEqual(sent, [1_000, 38]);
  assert.equal((await f.audit()).J19, 0);

  // 断りでない誤り（分け方が合わない・DB の誤り）は、「もう一度押してください」に替えない。
  const g = supportFixture(t);
  await g.ready(FAN, 30_000);
  assert.equal((await g.give(FAN, 1_000, on(1_000))).status, 200);
  assert.equal((await g.collect()).status, 200);
  const [other] = g.lines("json_extract(detail, '$.surcharge') = 1");
  const supports = createNoahSupportStore(g.store, { db: g.deps.db, now: g.deps.now, facts: null, pool: null });
  await assert.rejects(() => supports.refundByLine(other.id, REVIEWER, {
    check: async () => undefined, refund: async (id) => { if (id === other.id) return { duplicate: false }; throw Error('split mismatch'); },
  }), /split mismatch/u);
});

void test('when only the fee line cannot be returned, the support line is not returned either', async (t) => {
  const f = supportFixture(t);
  await f.ready(FAN, 30_000);
  const support = (await f.give(FAN, 1_000, on(1_000))).body.support;
  assert.equal((await f.collect()).status, 200);
  const [base] = f.lines("json_extract(detail, '$.surcharge') = 1");
  const [fee] = f.feeLines("state='paid'");
  const supports = createNoahSupportStore(f.store, { db: f.deps.db, now: f.deps.now, facts: null, pool: null });
  const checked = [];
  const port = {
    check: async (id) => { checked.push(id); if (id === fee.id) throw Error('fee line cannot be returned'); },
    refund: async () => assert.fail('nothing may be returned'),
  };
  for (const run of [() => supports.refundByLine(base.id, REVIEWER, port), () => supports.refundByLine(fee.id, REVIEWER, port), () => supports.refund({ support: support.id, actor: REVIEWER }, port)]) {
    await assert.rejects(run, /fee line cannot be returned/u);
  }
  assert.deepEqual(checked, [base.id, fee.id, base.id, fee.id, base.id, fee.id]);
  assert.equal(f.sql.prepare('SELECT thanks_at FROM noah_supports WHERE id=?').get(support.id).thanks_at, null);
});

/**
 * 応援の対（1,000 円 + 38 円）と、その応援の行を指す印が付いた、別の人の・別の明細の行（1,200 円）。どちらも入金済み。
 * ふつうの道では作れない。運営の line.add で印を付け、その場の明細（上乗せの置き換えをしない）で入金にする。
 */
async function strayFeeLine(t) {
  const f = supportFixture(t);
  for (const who of [FAN, 'fan-2']) await f.ready(who, 30_000);
  assert.equal((await f.give(FAN, 1_000, on(1_000))).status, 200);
  assert.equal((await f.collect()).status, 200);
  const [base] = f.lines("json_extract(detail, '$.surcharge') = 1");
  assert.equal((await f.operator({
    action: 'line.add', ownerId: 'fan-2', kind: 'purchase', amount: 1_200, reference: 'stray-1', label: 'x', month: '2026-12', creatorOwnerId: 'creator-3', instant: true, detail: { support: true, supportFee: base.id },
  })).status, 200);
  const { statement } = await f.store.formStatement({ ownerId: 'fan-2', cause: 'instant', lineIds: [f.lines("reference='stray-1'")[0].id] });
  await f.store.simulateCollection(statement.id);
  const [stray] = f.lines("reference='stray-1'");
  assert.equal(stray.state, 'paid');
  assert.notEqual(stray.statement_id, base.statement_id);
  const refunds = () => f.sql.prepare("SELECT COUNT(*) AS n FROM noah_akira_entries WHERE kind='refund'").get().n;
  return { f, base, stray, refunds };
}

void test('a fee-marked line of another statement cannot return the support it points at: 409 and nothing is written', async (t) => {
  const { f, base, stray, refunds } = await strayFeeLine(t);
  const before = f.balances();
  const refused = await f.operator({ action: 'refund', line: stray.id, reason: '試験' });
  assert.deepEqual([refused.status, refused.body.error], [409, 'この支払いは返金できません。']);
  assert.equal(refunds(), 0);
  assert.deepEqual(f.balances(), before);
  assert.deepEqual(f.lines(`id IN ('${String(base.id)}', '${String(stray.id)}')`).map(row => row.state), ['paid', 'paid']);
});

void test('returning a support takes only the fee lines of its own statement', async (t) => {
  const { f, base, stray, refunds } = await strayFeeLine(t);
  const done = await f.operator({ action: 'refund', line: base.id, reason: '試験' });
  assert.deepEqual([done.status, done.body.refundedMinor, done.body.feeMinor], [200, 1_038, 38]);
  assert.equal(refunds(), 2);
  assert.equal(f.lines(`id='${String(stray.id)}'`)[0].state, 'paid');
  assert.equal(f.moved('refund_out'), 1_038);
});

void test('J19 counts a pair whose fee line alone is returned, and goes back to 0 once the support line is returned too', async (t) => {
  const f = supportFixture(t);
  await f.ready(FAN, 30_000);
  assert.equal((await f.give(FAN, 1_000, on(1_000))).status, 200);
  assert.equal((await f.collect()).status, 200);
  assert.equal((await f.audit()).J19, 0);
  const [fee] = f.feeLines("state='paid'");
  // ふつうの道では起きない。帳簿の側から、上乗せの行だけを返す。
  await f.store.refundLine(fee.id, REVIEWER);
  assert.equal((await f.audit()).J19, 1);
  const [base] = f.lines("json_extract(detail, '$.surcharge') = 1");
  assert.equal((await f.operator({ action: 'refund', line: base.id, reason: '試験' })).status, 200);
  assert.equal((await f.audit()).J19, 0);
  assert.equal(f.moved('refund_out'), 1_038);
});

void test('refund by line without the surcharge returns the one line; other lines keep the old road; J19 is absent while supports are closed', async (t) => {
  const f = supportFixture(t);
  await f.ready(FAN, 30_000);
  const support = (await f.give(FAN, 700)).body.support;
  assert.equal((await f.operator({ action: 'line.add', ownerId: FAN, kind: 'agent_usage', amount: 400, reference: 'use-1', label: 'use', month: '2026-12', creatorOwnerId: 'creator-3' })).status, 200);
  assert.equal((await f.collect()).status, 200);
  const [usage] = f.lines("kind='agent_usage'");
  // 応援でない行は、今までの道（決済の接続が無い時は 409）。
  assert.deepEqual((await f.operator({ action: 'refund', line: usage.id, reason: '試験' })).body, { error: '決済の接続設定が完了していません。' });
  assert.deepEqual((await f.operator({ action: 'refund', line: 'x', reason: '試験' })).body, { error: '決済の接続設定が完了していません。' });
  const [base] = f.lines("json_extract(detail, '$.support') = 1");
  const done = await f.operator({ action: 'refund', line: base.id, reason: '試験' });
  assert.deepEqual([done.status, done.body.refundedMinor, done.body.feeMinor], [200, 700, 0]);
  assert.equal(f.lines("kind='agent_usage'")[0].state, 'paid');
  assert.notEqual(f.sql.prepare('SELECT thanks_at FROM noah_supports WHERE id=?').get(support.id).thanks_at, null);
  const closed = supportFixture(t, { support: { open: false, pool: null } });
  assert.equal(Object.hasOwn(await closed.audit(), 'J19'), false);
});

void test('the name of the fee line and every new refusal are in the dictionary of 6 languages', () => {
  const source = readFileSync(new URL('../lib/noah-support-store.ts', import.meta.url), 'utf8');
  const texts = [NOAH_SUPPORT_FEE_LABEL, '上乗せの選び方を確かめてください。', '合計の額を確かめてください。', '今は、決済の実費の上乗せを選べません。画面を更新して、もう一度確かめてください。',
    '合計の額が変わりました。画面を更新して、もう一度確かめてください。', 'この応援は、取り消してあります。もう一度応援する時は、新しく押してください。',
    'この応援は、返金してあります。もう一度応援する時は、新しく押してください。'];
  for (const text of texts) {
    if (text !== NOAH_SUPPORT_FEE_LABEL) assert.ok(source.includes(`'${text}'`), text);
    assert.equal(new Set(NOAH_SUPPORT_MESSAGES[text]).size, 5, text);
  }
});

void test('two closes at once form one statement with one surcharge; more than 1,000 rows are split without losing a line', async (t) => {
  const f = supportFixture(t);
  await f.ready(FAN, 3_000);
  for (const amount of [300, 200]) assert.equal((await f.give(FAN, amount, on(amount))).status, 200);
  f.advance(40 * DAY);
  const closes = await Promise.all([f.operator({ action: 'close', month: '2026-12' }), f.operator({ action: 'close', month: '2026-12' })]);
  assert.deepEqual(closes.map(result => result.status), [200, 200]);
  const statements = f.sql.prepare("SELECT * FROM noah_akira_statements WHERE state <> 'void'").all();
  assert.equal(statements.length, 1);
  assert.equal(statements[0].total_minor, 500 + noahSupportSurcharge(500, BPS));
  assert.equal(f.feeLines("state='billed'").reduce((sum, line) => sum + line.amount_minor, 0), noahSupportSurcharge(500, BPS));
  assert.equal(f.lines("state='open'").length, 0);

  // 上乗せを選んだ応援の行が 1,100 行（上乗せの行は、まだ無い）。1 つの明細は 1,000 行まで。
  const g = supportFixture(t);
  g.method(FAN);
  await g.store.saveSettings(FAN, { capMinor: 30_000 });
  const insert = g.sql.prepare(`INSERT INTO noah_akira_lines (id, realm, owner_id, kind, amount_minor, reference, label, month, creator_owner_id, agent_ref, take_bps, psp_bearer, detail, state, created_at)
    VALUES (?, 'test', ?, 'purchase', 30, ?, '応援', '2026-12', ?, ?, 0, 'creator', '{"support":true,"surcharge":true,"quote":2}', 'open', ?)`);
  for (let n = 0; n < 1_100; n += 1) insert.run(`line-${String(n).padStart(4, '0')}`, FAN, `support:bulk-${String(n)}`, CREATOR, AGENT, g.deps.now() + n);
  const formed = await g.store.formStatement({ ownerId: FAN, cause: 'threshold' });
  assert.ok(formed.statement, JSON.stringify(formed));
  const bases = g.lines("state='billed' AND json_extract(detail, '$.surcharge') = 1");
  const fees = g.feeLines("state='billed'");
  assert.equal(formed.statement.line_count, bases.length + fees.length);
  assert.ok(formed.statement.line_count <= 1_000);
  const baseMinor = bases.reduce((sum, line) => sum + line.amount_minor, 0);
  // この明細に入った応援の合計に、1 回だけ。残りの行は、請求待ちのまま（次の明細へ）。
  assert.equal(fees.reduce((sum, line) => sum + line.amount_minor, 0), noahSupportSurcharge(baseMinor, BPS));
  assert.equal(formed.statement.total_minor, baseMinor + noahSupportSurcharge(baseMinor, BPS));
  assert.equal(g.lines("state='open'").length, 1_100 - bases.length);
  assert.equal(new Set(fees.map(line => JSON.parse(line.detail).supportFee)).size, fees.length);
  await g.store.simulateCollection(formed.statement.id);
  assert.equal(g.balances()[`person:${CREATOR}`], formed.statement.total_minor - akiraTestFee(formed.statement.total_minor, BPS));
  for (const line of bases.slice(0, 50)) assert.equal(g.moved('sale', line.id), 30);
  assert.equal((await g.store.audit()).J3, 0);
});
