import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createEveFundApi } from '../lib/eve-fund-api.ts';
import { eveRevenueWorks } from '../lib/eve-fund-revenue.ts';
import { eveFundBaseline } from '../lib/eve-fund.ts';
import { createNoahAvailabilityStore } from '../lib/noah-agent-availability.ts';
import { noahRevenueConfig } from '../lib/noah-revenue-operation.ts';
import { createNoahWorkRevenueApi } from '../lib/noah-work-revenue-api.ts';
import { createReceiptSignature } from '../lib/receipt-signature.ts';
import { ownerScopeFor, OWNER_SCOPE_HEADER } from '../lib/owner-intent.ts';
import { fixture } from './fixtures/noah/intake.mjs';

// 指示書 4.11 の模擬。金額はすべて作り話で、実際の入金ではない。外へは通信しない。
const site = 'https://noah.test';
const DAY = 86_400_000;
const agentId = 'affiliate:ai-tools:blog';
const project = 'project-' + 'c'.repeat(64);
const owners = ['owner-a', 'owner-b', 'owner-c', 'owner-d', 'owner-e'];
const sha = (value) => createHash('sha256').update(value).digest('hex');
const migration = (name) => readFileSync(new URL(`../drizzle/${name}.sql`, import.meta.url), 'utf8');

function setup(t, { forecasts = true, authorOwner = 'author-owner' } = {}) {
  const f = fixture(t);
  for (const name of ['0059_noah_agent_availability', '0060_noah_first_earning', ...(forecasts ? ['0070_eve_fund_forecasts'] : [])]) f.sql.exec(migration(name));
  const config = noahRevenueConfig({
    NOAH_REVENUE_PROVIDER_ID: 'sample-issuer',
    NOAH_REVENUE_PROVIDER_SECRET: 'k'.repeat(40),
    NOAH_REVENUE_PROVIDER_TARGET: JSON.stringify({ familyKey: project, endpoint: 'https://agent.example/mcp', tool: 'run', combinationId: agentId }),
    NOAH_REVENUE_OPERATOR_ACCOUNTS: JSON.stringify(Object.fromEntries(owners.map((owner) => [owner, 'account-' + owner]))),
    NOAH_REVENUE_AUTHOR_OWNERS: JSON.stringify({ noellesugar99: authorOwner }),
  });
  let current = null;
  const authenticate = async () => { if (!current) throw Error('UNAUTHORIZED'); return current; };
  const fund = createEveFundApi({ db: f.db, now: f.time, revenueConfig: config, authenticate, reviewers: ['reviewer-1', 'reviewer-2'] });
  const work = createNoahWorkRevenueApi({ ...f.deps, authenticate, revenueConfig: config });
  let ref = 0;
  return {
    f, config,
    as(user) { current = user; },
    setTime(iso) { f.advance(Date.parse(iso) - f.time()); },
    async start(owner) {
      current = owner;
      const response = await work.start(new Request(site + '/api/noah/revenue/work', { method: 'POST',
        body: JSON.stringify({ combinationId: agentId, requestId: crypto.randomUUID() }),
        headers: { origin: site, 'content-type': 'application/json', [OWNER_SCOPE_HEADER]: await ownerScopeFor(owner) } }));
      assert.equal(response.status, 201);
      return { owner, workId: (await response.json()).workId };
    },
    /** 提供元の署名つきの証憑を送る（受け口は本番と同じ lib/noah-work-revenue-api.ts）。 */
    async deliver({ owner, workId }, stage, amountYen, observedAt = f.time()) {
      const id = `r${++ref}`;
      const raw = JSON.stringify({ schema: 'noah-revenue-receipt/1', providerId: config.providerId, workId, combinationId: agentId, version: 1, stage,
        source: { approved: 'asp-approval', paid: 'bank-deposit', cost: 'final-work-cost' }[stage], amountYen, currency: 'JPY',
        reference: 'external-' + id, observedAt, evidenceSha256: sha('voucher/' + id), operatorRef: 'account-' + owner });
      const signature = await createReceiptSignature(raw, config.secret, Math.floor(f.time() / 1000));
      const response = await work.receipt(new Request(site + '/api/noah/revenue/receipts', { method: 'POST', body: raw,
        headers: { 'content-type': 'application/json', 'avocado-provider-signature': signature } }));
      assert.equal(response.status, 201, await response.text());
    },
    async get(user = 'reviewer-1') {
      current = user;
      const response = await fund(new Request(site + '/api/noah/fund'));
      return { status: response.status, body: await response.json() };
    },
    async post(body, user = 'reviewer-1') {
      current = user;
      const response = await fund(new Request(site + '/api/noah/fund', { method: 'POST', body: JSON.stringify(body),
        headers: { origin: site, 'content-type': 'application/json', [OWNER_SCOPE_HEADER]: await ownerScopeFor(user) } }));
      return { status: response.status, body: await response.json() };
    },
    agent(body) { return body.agents.find((agent) => agent.agentId === agentId && agent.version === 1); },
  };
}

/** 11 月（日本時間）に確定した 3 件と、入金だけの 1 件（作者の分は 20%）。 */
async function novemberWorks(s) {
  const a = await s.start('owner-a'), b = await s.start('owner-b'), c = await s.start('owner-c'), d = await s.start('owner-d');
  await s.deliver(a, 'approved', 12_000);
  await s.deliver(a, 'paid', 10_000);
  await s.deliver(a, 'cost', 2_000); // 10,000 − 2,000 − 作者 1,600 = 6,400
  await s.deliver(b, 'paid', 3_000);
  await s.deliver(b, 'cost', 3_000); // 0（入金が費用を超えないので作者の分なし）
  await s.deliver(c, 'paid', 1_000);
  await s.deliver(c, 'cost', 1_500); // −500
  await s.deliver(d, 'paid', 5_000); // 最終の費用がまだ: 照合待ち
  return { a, b, c, d };
}

void test('per-Agent expectation and actual come only from reconciled receipts; self-reported first earnings stay apart', async (t) => {
  const s = setup(t);
  await novemberWorks(s);
  // 初回の実売上の表: 別の担当が照合した 1 件と、本人の申告だけの 1 件。どちらも Agent の印が無い。
  const insert = s.f.sql.prepare(`INSERT INTO noah_first_earnings(owner_scope,stage,revision,updated_at,reviewed_by,order_digest,payout_digest,amount_yen,bank_date)
    VALUES(?,?,1,?,?,?,?,?,?)`);
  insert.run('owner-v1:' + 'a'.repeat(64), 'bank_confirmed', s.f.time(), 'reviewer-1', 'd'.repeat(64), 'e'.repeat(64), 12_000, '2026-11-20');
  insert.run('owner-v1:' + 'b'.repeat(64), 'bank_reported', s.f.time(), 'reviewer-1', 'f'.repeat(64), null, 8_000, '2026-11-20');
  s.setTime('2026-12-02T03:00:00Z');

  const { status, body } = await s.get();
  assert.equal(status, 200);
  assert.equal(body.mode, 'PAPER');
  assert.equal(body.receiving, 'connected');
  assert.equal(body.overLimit, false);
  const agent = s.agent(body);
  assert.equal(agent.title, 'AI の道具の紹介 × 自分のブログ（金融以外）');
  // 見込み（spec-110）: 確定 3 人月 6,400・0・−500 の平均 1,966.6… → 1,967 円。入金だけの 1 人月は未確定として別に数える。
  assert.deepEqual(agent.expectation, {
    state: 'provisional', confirmedPersonMonths: 3, pendingPersonMonths: 1, people: 3, sumYen: 5_900,
    meanYen: 1_967, medianYen: 0, minYen: -500, maxYen: 6_400, zeroMonths: 1, deficitMonths: 1,
    first: { confirmedPersonMonths: 3, meanYen: 1_967 }, continuing: { confirmedPersonMonths: 0, meanYen: null }, firstMonth: '2026-11', lastMonth: '2026-11',
  });
  assert.deepEqual(agent.months, [{ month: '2026-11', expectedYen: null, expectedFrom: 0, actualYen: 1_967, confirmedPersonMonths: 3,
    pendingPersonMonths: 1, netYen: 5_900, differenceYen: null }]);
  // 直近 30 日の実績（この Agent 全体）。
  assert.deepEqual([agent.recent.countedWorks, agent.recent.pendingWorks, agent.recent.inFlightWorks, agent.recent.owners,
    agent.recent.paidYen, agent.recent.costYen, agent.recent.authorShareYen, agent.recent.netYen], [3, 1, 1, 3, 14_000, 6_500, 1_600, 5_900]);
  assert.deepEqual(agent.valuation, { state: 'provisional', bookYen: 5_900, confirmedNetYen: 5_900, reserveYen: 0, confirmedWorks: 3, inFlightWorks: 1 });
  assert.equal(agent.runtime, 'unverified', 'the configured provider has no availability record yet');
  // 初回の実売上は、照合済みと本人の申告だけを分けて別に出し、Agent ごとの数には入れない。
  assert.deepEqual(body.unattributed.firstEarnings, { confirmedCases: 1, confirmedYen: 12_000, reportedCases: 1, reportedYen: 8_000 });
  // 実績の無い Agent は、0 円ではなく「算定不能」。
  const empty = body.agents.find((entry) => entry.agentId === 'affiliate:ai-agent-cloud:blog:a8');
  assert.deepEqual([empty.expectation.state, empty.expectation.meanYen, empty.valuation.bookYen, empty.baseline], ['unobserved', null, null, null]);
  // 持ち主・仕事・提供元・口座・証憑の値は返さない。
  const text = JSON.stringify(body);
  for (const secret of ['owner-a', 'account-owner-a', 'sample-issuer', 'external-r1', sha('voucher/r1')]) assert.ok(!text.includes(secret), secret);
  // 審査者でなければ見えない。読むだけでは何も書かない。
  assert.equal((await s.get('owner-a')).status, 404);
  s.as(null);
  assert.equal((await s.get(null)).status, 404);
  assert.equal((await s.post({ action: 'judge' }, null)).status, 401);
  assert.equal((await s.post({ action: 'judge' }, 'owner-a')).status, 404);
});

void test('PAPER forecasts are recorded once per person, frozen, and judged against the window after the settle days', async (t) => {
  const s = setup(t, { authorOwner: 'reviewer-2' });
  const { a } = await novemberWorks(s);
  s.setTime('2026-12-02T03:00:00Z'); // 12:00 JST
  const created = s.f.time();
  const person = await s.post({ action: 'forecast', agentId, version: 1, basis: 'person', p10Yen: 0, p50Yen: 5_000, p90Yen: 20_000, note: ' 年末なので少し多め ' });
  assert.equal(person.status, 201, JSON.stringify(person.body));
  const recorded = person.body.forecasts[0];
  assert.deepEqual([recorded.basis, recorded.p10Yen, recorded.p50Yen, recorded.p90Yen, recorded.note, recorded.byMe, recorded.status],
    ['person', 0, 5_000, 20_000, '年末なので少し多め', true, 'open']);
  const startAt = Date.parse('2026-12-02T15:00:00Z'); // 12 月 3 日 0:00（日本時間）
  assert.deepEqual([recorded.startAt, recorded.endAt, recorded.judgeAt, recorded.createdAt], [startAt, startAt + 30 * DAY, startAt + 37 * DAY, created]);
  // 同じ人の 2 件目・形の違う数・無い Agent・作者の人の予測は、記録しない。
  assert.equal((await s.post({ action: 'forecast', agentId, version: 1, basis: 'person', p10Yen: 1, p50Yen: 2, p90Yen: 3 })).status, 409);
  assert.equal((await s.post({ action: 'forecast', agentId, version: 1, basis: 'person', p10Yen: 3, p50Yen: 2, p90Yen: 1 }, 'reviewer-2')).status, 403);
  assert.equal((await s.post({ action: 'forecast', agentId: 'missing:agent', version: 1, basis: 'person', p10Yen: 0, p50Yen: 0, p90Yen: 0 })).status, 404);
  assert.equal((await s.post({ action: 'forecast', agentId, version: 1, basis: 'person', p10Yen: 3, p50Yen: 2, p90Yen: 1 }, 'reviewer-1')).status, 400);
  assert.equal((await s.post({ action: 'forecast', agentId, version: 1, basis: 'person', p10Yen: 0, p50Yen: 0, p90Yen: 0, stake: 100 }, 'reviewer-2')).status, 400);
  // 既定の予測は、サーバーが過去の数だけで作る（画面から送った数は使わない）。作者でも記録できる。
  const expected = eveFundBaseline(eveRevenueWorks(s.f.sql.prepare('SELECT user_id AS owner, payload FROM work_jobs').all()
    .map((row) => ({ owner: row.owner, job: JSON.parse(row.payload) })), s.config).filter((work) => work.agentId === agentId), s.f.time());
  // 使われ始めたのは 11 月 20 日なので、見る期間は直近 30 日だけ（その前の 60 日は観測していない）。
  assert.deepEqual(expected, { p10Yen: 5_900, p50Yen: 5_900, p90Yen: 5_900 });
  const baseline = await s.post({ action: 'forecast', agentId, version: 1, basis: 'expectation' }, 'reviewer-2');
  assert.equal(baseline.status, 201);
  assert.deepEqual(baseline.body.forecasts.filter((f) => f.basis === 'expectation').map((f) => [f.p10Yen, f.p50Yen, f.p90Yen, f.byMe]), [[5_900, 5_900, 5_900, true]]);
  assert.equal((await s.post({ action: 'forecast', agentId, version: 1, basis: 'expectation', p50Yen: 1 })).status, 400);
  assert.equal((await s.post({ action: 'forecast', agentId, version: 1, basis: 'expectation' })).status, 409);

  // 期間の中: owner-a の 2 件目が確定、owner-e は入金だけ（費用待ち）、d の費用は期間の後に届く。
  s.setTime('2026-12-10T03:00:00Z');
  const second = await s.start('owner-a');
  await s.deliver(second, 'paid', 9_000);
  await s.deliver(second, 'cost', 1_000); // 9,000 − 1,000 − 1,600 = 6,400
  const e = await s.start('owner-e');
  await s.deliver(e, 'paid', 4_000);
  assert.ok(a);
  s.setTime(new Date(startAt + 30 * DAY).toISOString());
  assert.deepEqual((await s.get()).body.forecasts.map((f) => f.status), ['waiting', 'waiting']);
  assert.deepEqual([(await s.post({ action: 'judge' })).body.judged, (await s.post({ action: 'judge' })).body.held], [0, 0]);
  s.setTime(new Date(startAt + 37 * DAY).toISOString());
  const held = (await s.get()).body.forecasts;
  assert.deepEqual(held.map((f) => [f.status, f.heldReason, f.inFlightWorks]), [['held', 'evidence', 1], ['held', 'evidence', 1]]);
  const stillHeld = await s.post({ action: 'judge' });
  assert.deepEqual([stillHeld.status, stillHeld.body.judged, stillHeld.body.held], [200, 0, 2]);
  // 遅れて届いた費用（日付は期間の中）で、そろう。
  await s.deliver(e, 'cost', 0, startAt + 9 * DAY); // 4,000 − 0 − 800 = 3,200
  const judged = await s.post({ action: 'judge' });
  assert.deepEqual([judged.status, judged.body.judged, judged.body.held], [200, 2, 0]);
  const results = Object.fromEntries(judged.body.forecasts.map((f) => [f.basis, [f.status, f.result.actualYen, f.result.hit, f.result.errorYen, f.result.pinballYen, f.result.countedWorks]]));
  // 実績 = 6,400 + 3,200 = 9,600 円。人: 0〜20,000 に入った（当たり）、誤差 +4,600、(960 + 2,300 + 1,040) ÷ 3 = 1,433.3…
  // 既定: 5,900〜5,900 を超えた（外れ）、誤差 +3,700、(370 + 1,850 + 3,330) ÷ 3 = 1,850
  assert.deepEqual(results, { person: ['resolved', 9_600, true, 4_600, 1_433, 2], expectation: ['resolved', 9_600, false, 3_700, 1_850, 2] });
  assert.deepEqual(judged.body.calibration, {
    expectation: { resolved: 1, hits: 0, meanAbsErrorYen: 3_700, meanPinballYen: 1_850 },
    person: { resolved: 1, hits: 1, meanAbsErrorYen: 4_600, meanPinballYen: 1_433 },
  });
  // 答え合わせの後は、記録も答えも直せない・消せない（DB の trigger）。もう一度押しても変わらない。
  assert.throws(() => s.f.sql.prepare("UPDATE eve_fund_forecasts SET p50_yen=9600 WHERE basis='person'").run(), /frozen/);
  assert.throws(() => s.f.sql.prepare("UPDATE eve_fund_forecasts SET actual_yen=0 WHERE basis='person'").run(), /frozen/);
  assert.throws(() => s.f.sql.prepare('DELETE FROM eve_fund_forecasts').run(), /append-only/);
  const again = await s.post({ action: 'judge' });
  assert.deepEqual([again.body.judged, again.body.forecasts.map((f) => f.result.actualYen)], [0, [9_600, 9_600]]);
  // 答え合わせが済んだので、同じ人が次の予測を記録できる。
  assert.equal((await s.post({ action: 'forecast', agentId, version: 1, basis: 'person', p10Yen: 0, p50Yen: 9_000, p90Yen: 30_000 })).status, 201);
});

void test('stopping an Agent alone neither raises nor lowers its valuation, even while time passes and its window resolves at zero', async (t) => {
  const s = setup(t);
  await novemberWorks(s);
  const availability = createNoahAvailabilityStore(s.f.db, s.f.time);
  const markAvailable = () => s.f.sql.prepare(`INSERT INTO noah_agent_availability(project_id,protocol,manifest_hash,endpoints_json,state,checked_at,success_at,success_digest,next_check_at,revision)
    VALUES(?,?,?,?,'verified',?,?,?,?,1) ON CONFLICT(project_id) DO UPDATE SET state='verified',checked_at=excluded.checked_at,success_at=excluded.success_at,failure_at=NULL`)
    .run(project, 'mcp', 'a'.repeat(64), '[]', s.f.time(), s.f.time(), 'b'.repeat(64), s.f.time() + 3_600_000);
  s.setTime('2026-12-02T03:00:00Z');
  markAvailable();
  const running = (await s.get()).body;
  const before = s.agent(running);
  assert.equal(before.runtime, 'available');
  assert.equal((await s.post({ action: 'forecast', agentId, version: 1, basis: 'person', p10Yen: 1_000, p50Yen: 5_000, p90Yen: 9_000 })).status, 201);

  // 作者が Agent を止める: 接続の確かめが失敗し続け、45 日たつ。その間、入金は無い。
  s.setTime('2027-01-16T03:00:00Z');
  await availability.failed(project);
  const stopped = (await s.get()).body;
  const after = s.agent(stopped);
  assert.equal(after.runtime, 'unavailable', 'the operator still sees that the Agent is stopped');
  assert.deepEqual(after.valuation, before.valuation, 'the valuation does not move because the Agent stopped');
  assert.deepEqual(after.expectation, before.expectation, 'stopped months create no person-months, so the average does not move');
  assert.deepEqual(after.months, before.months);
  // 止めていた期間の予測は、確定した入金が無いので実績 0 円で答え合わせされる。それでも評価は変わらない（予測は評価に入れない）。
  const judged = await s.post({ action: 'judge' });
  assert.deepEqual([judged.body.judged, judged.body.forecasts[0].result.actualYen, judged.body.forecasts[0].result.hit], [1, 0, false]);
  assert.deepEqual(s.agent(judged.body).valuation, before.valuation);
  // 動き直しても、確かめた収益が増えるまでは同じ。確定した入金が増えた時だけ動く。
  markAvailable();
  const restarted = s.agent((await s.get()).body);
  assert.equal(restarted.runtime, 'available');
  assert.deepEqual(restarted.valuation, before.valuation);
  const next = await s.start('owner-b');
  await s.deliver(next, 'paid', 2_500);
  await s.deliver(next, 'cost', 500); // 2,500 − 500 − 400 = 1,600
  const earned = s.agent((await s.get()).body).valuation;
  assert.deepEqual([earned.bookYen, earned.confirmedWorks, earned.state], [7_500, 4, 'provisional']);
});

void test('too many revenue Works give no partial totals, and a D1 without the forecast table reads as not ready', async (t) => {
  const s = setup(t, { forecasts: false });
  assert.equal((await s.post({ action: 'forecast', agentId, version: 1, basis: 'person', p10Yen: 0, p50Yen: 0, p90Yen: 0 })).status, 503);
  assert.equal((await s.post({ action: 'judge' })).status, 503);
  const ready = (await s.get()).body;
  assert.deepEqual([ready.forecastsReady, ready.forecasts.length, ready.overLimit], [false, 0, false]);
  const insert = s.f.sql.prepare('INSERT INTO work_jobs (id,user_id,payload,revision,updated_at) VALUES (?,?,?,0,?)');
  const at = new Date(s.f.time()).toISOString();
  const blank = JSON.stringify({ templateId: 'noah-revenue-operation', createdAt: at, noahRevenue: { schema: 'noah-work-revenue/1', combinationId: agentId, version: 1, receipts: [] } });
  for (let i = 0; i < 2_001; i++) insert.run('w' + i, 'owner-' + (i % 7), blank, at);
  const over = (await s.get()).body;
  assert.deepEqual([over.overLimit, over.agents.length], [true, 0]);
});
