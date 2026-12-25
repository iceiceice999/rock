// 予測の賞（作業票 287）。順位・上限・渡す（寄港日・1 回だけ・途中で止まっても 2 重にならない）・閉じた設定。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { akiraFixture } from './fixtures/noah/akira.mjs';
import { akiraMonthStart } from '../lib/noah-akira.ts';
import { POOL_DEFAULTS } from '../lib/noah-compute-pool-config.ts';
import { createPointsLedger } from '../lib/noah-compute-points.ts';
import {
  NOAH_FORECAST_PRIZE_PERSON_CAP_MINOR, NOAH_NEURON_BILLING_YEN_PER_USD, noahForecastPrizeValueMinor, noahForecastPrizes, noahForecastRanking,
} from '../lib/noah-forecast-prize.ts';
import { createNoahPointMarketApi } from '../lib/noah-point-market-api.ts';
import { PORT_DAY_SEED, PORT_DAY_SQL } from './fixtures/noah/port-day.mjs';

// 寄港日（試験の種。2026 年 12 月を締めた後は 1 月 22 日、2027 年 2 月は 13 日、3 月は 25 日）。
const windowAt = (opensAt) => ({ opensAt, closesAt: opensAt + 48 * 3_600_000 });
const PORT_DAY = windowAt(Date.UTC(2027, 0, 22));
import { ownerScopeFor } from '../lib/owner-intent.ts';

const base = 'https://noah.test';
const DAY = 86_400_000;
const MONTH = '2026-12'; // 賞の月: この月に結果が出た市場（2026-11 の市場。答え合わせは 2026-12-01 0:00 JST）。
const migration = (name) => readFileSync(new URL(`../drizzle/${name}`, import.meta.url), 'utf8').replaceAll('--> statement-breakpoint', '');

void test('順位: 増えた分の多い順。同じ時は先に参加した人。取引 3 件より少ない人・除く人・増えていない人は入れない', () => {
  const ranking = noahForecastRanking([
    { owner: 'a', gainMilli: 5000, trades: 3, firstAt: 20 },
    { owner: 'b', gainMilli: 5000, trades: 4, firstAt: 10 },
    { owner: 'c', gainMilli: 9000, trades: 2, firstAt: 1 },
    { owner: 'd', gainMilli: 9000, trades: 9, firstAt: 1, excluded: true },
    { owner: 'e', gainMilli: 0, trades: 9, firstAt: 1 },
    { owner: 'f', gainMilli: 7000, trades: 3, firstAt: 30 },
  ]);
  assert.deepEqual(ranking.map((row) => [row.owner, row.rank]), [['f', 1], ['b', 2], ['a', 3]]);
});

void test('上限: 1 人は 16,000 円分まで。合計は売上の 2% まで。超える時は下の順位から削る。売上 0 の月は賞が 0', () => {
  const ranking = Array.from({ length: 12 }, (_, index) => ({ owner: `o${index + 1}`, rank: index + 1, gainMilli: 1000 * (20 - index), trades: 3, firstAt: index }));
  // 売上 0（渡さない時も同じ）: 賞は全部 0。
  assert.deepEqual(noahForecastPrizes(ranking, { esimRevenueMinor: 0 }).prizes, []);
  assert.deepEqual(noahForecastPrizes(ranking).prizes, []);
  // 十分な売上: 候補の表のまま。1 位は 100,000 ニューロン（173 円）とたまご券 10 枚（3,000 円）。
  const full = noahForecastPrizes(ranking, { esimRevenueMinor: 10_000_000 });
  assert.equal(full.prizes.length, 12);
  assert.deepEqual([full.prizes[0].neurons, full.prizes[0].eggTickets, full.prizes[0].valueMinor], [100_000, 10, 3173]);
  assert.deepEqual([full.prizes[1].neurons, full.prizes[1].eggTickets, full.prizes[1].valueMinor], [30_000, 3, 952]);
  assert.deepEqual([full.prizes[11].neurons, full.prizes[11].eggTickets, full.prizes[11].valueMinor], [0, 1, 300]);
  assert.equal(full.totalMinor, 3173 + 952 * 9 + 300 * 2);
  // 合計の上限 10,000 円（売上 500,000 円の 2%）: 12 位・11 位・10 位が消え、9 位はたまご券が 0 になる。上の順位は変わらない。
  const capped = noahForecastPrizes(ranking, { esimRevenueMinor: 500_000 });
  assert.equal(capped.capMinor, 10_000);
  assert.ok(capped.totalMinor <= capped.capMinor);
  assert.equal(capped.totalMinor, capped.prizes.reduce((sum, row) => sum + row.valueMinor, 0));
  assert.deepEqual(capped.prizes.map((row) => row.rank), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.deepEqual([capped.prizes[8].neurons, capped.prizes[8].eggTickets], [30_000, 0]);
  assert.deepEqual(capped.prizes.slice(0, 8), full.prizes.slice(0, 8));
  // 1 人の上限: 円が安い時（1 ドル 20,000 円）でも、1 位は 16,000 円分を超えない。たまご券から削る。
  const yen = noahForecastPrizes(ranking.slice(0, 1), { esimRevenueMinor: 10_000_000, yenPerUsd: 20_000 });
  assert.equal(yen.prizes[0].eggTickets, 0);
  assert.ok(yen.prizes[0].valueMinor <= NOAH_FORECAST_PRIZE_PERSON_CAP_MINOR);
  assert.equal(yen.prizes[0].valueMinor, noahForecastPrizeValueMinor(yen.prizes[0].neurons, 0, 20_000));
  assert.ok(noahForecastPrizeValueMinor(yen.prizes[0].neurons + 1, 0, 20_000) > NOAH_FORECAST_PRIZE_PERSON_CAP_MINOR);
  assert.equal(NOAH_NEURON_BILLING_YEN_PER_USD, 157);
});

const OWNERS = ['u1', 'u2', 'u3', 'u4', 'few', 'creator', 'kid', 'loser'];

function setup(t, options = {}) {
  const f = akiraFixture(t);
  for (const name of ['0067_noah_compute_pool.sql', '0081_noah_point_market.sql', '0082_noah_characters.sql', '0087_noah_forecast_prizes.sql']) f.sql.exec(migration(name));
  // 2 回流しても、定義が変わらない。
  const schema = () => f.sql.prepare("SELECT name,sql FROM sqlite_schema ORDER BY name").all();
  const first = schema();
  f.sql.exec(migration('0087_noah_forecast_prizes.sql'));
  assert.deepEqual(schema(), first);
  f.sql.exec(`
    CREATE TABLE noah_intake_families(id TEXT PRIMARY KEY, listed INT, hidden_at INT, withdrawn_at INT, claimed_by TEXT, representative_id TEXT);
    CREATE TABLE noah_intake_candidates(id TEXT PRIMARY KEY, name TEXT);
    CREATE TABLE sky_tool_packages(tool_id TEXT,user_id TEXT);
    CREATE TABLE noah_connections(id TEXT PRIMARY KEY, owner_id TEXT, family_key TEXT);
    CREATE TABLE noah_asks(connection_id TEXT, owner_id TEXT, work_id TEXT, state TEXT, finished_at INTEGER);
    CREATE TABLE work_jobs(id TEXT PRIMARY KEY, user_id TEXT);
    ${PORT_DAY_SQL}
    INSERT INTO noah_intake_families VALUES ('agent.one',1,NULL,NULL,'creator',NULL), ('agent.two',1,NULL,NULL,'someone',NULL);
  `);
  const scopes = new Map();
  const ready = (async () => { for (const owner of OWNERS) scopes.set(owner, await ownerScopeFor(owner)); })();
  // D1 は batch を 1 つずつ流す。試験の台（node:sqlite）でも、batch を順番に流して、その間の読み込みは混ぜる。
  let line = Promise.resolve();
  const db = { prepare: (query) => f.db.prepare(query), batch: (statements) => {
    const run = line.then(() => f.db.batch(statements));
    line = run.catch(() => {});
    return run;
  } };
  const ledger = createPointsLedger(db, { ...POOL_DEFAULTS, cohort: 'main', owners: null });
  let at = akiraMonthStart('2027-01') + DAY;
  const handler = () => createNoahPointMarketApi({
    db, now: () => at,
    authenticate: async () => null,
    prizes: options.closed ? undefined : {
      open: true,
      portDaySeed: options.portDaySeed === undefined ? PORT_DAY_SEED : options.portDaySeed,
      ledger: options.noLedger ? null : ledger,
      isOperator: async (request) => request.headers.get('x-test-user') === 'operator',
      resolveOwners: async (wanted) => new Map([...scopes].filter(([, scope]) => wanted.includes(scope)).map(([owner, scope]) => [scope, owner])),
      isChild: async (owner) => owner === 'kid',
    },
  });
  async function seed() {
    await ready;
    const close = akiraMonthStart('2026-11'), resolve = akiraMonthStart('2026-12');
    // agent.one の 2026-11 は「はい」。agent.two の 2026-11 は、まだ答え合わせをしていない（仕事の記録が無いので「いいえ」になる）。
    f.sql.prepare('INSERT INTO noah_point_markets VALUES (?,?,?,?,?,?,?)').run('agent.one', '2026-11', close - 20 * DAY, close, resolve, 'yes', resolve);
    f.sql.prepare('INSERT INTO noah_point_markets VALUES (?,?,?,?,?,?,?)').run('agent.two', '2026-11', close - 20 * DAY, close, resolve, null, null);
    let n = 0;
    const put = (owner, agent, side, quantity, cost, placedAt) => {
      const scope = scopes.get(owner);
      f.sql.prepare('INSERT OR IGNORE INTO noah_point_accounts VALUES (?,?,1000000)').run(scope, `line:${owner}`);
      f.sql.prepare('INSERT INTO noah_point_orders VALUES (?,?,?,?,?,?,?,?)').run(`id-${++n}`, scope, agent, '2026-11', side, quantity, cost, placedAt);
    };
    const t0 = close - 10 * DAY;
    // u1: はいを 3 回（+30 口、30,000 払い → +0 …）。増えた分は 当たり口 ×1000 − 払い。
    for (let i = 0; i < 3; i++) put('u1', 'agent.one', 'yes', 10, 4000, t0 + i);           // +18,000
    for (let i = 0; i < 3; i++) put('u2', 'agent.one', 'yes', 10, 5000, t0 + 10 + i);      // +15,000
    for (let i = 0; i < 3; i++) put('u3', 'agent.one', 'yes', 10, 5000, t0 + 20 + i);      // +15,000（u2 より後）
    for (let i = 0; i < 2; i++) put('u4', 'agent.one', 'yes', 10, 5000, t0 + 30 + i);
    put('u4', 'agent.two', 'no', 10, 5000, t0 + 40);                                         // +10,000 +5,000（agent.two は「いいえ」）
    for (let i = 0; i < 2; i++) put('few', 'agent.one', 'yes', 50, 1000, t0 + i);            // 取引 2 件: 外す
    for (let i = 0; i < 3; i++) put('creator', 'agent.one', 'yes', 50, 1000, t0 + i);        // 作った人: 外す
    for (let i = 0; i < 3; i++) put('kid', 'agent.one', 'yes', 50, 1000, t0 + i);            // こども: 外す
    for (let i = 0; i < 3; i++) put('loser', 'agent.one', 'no', 10, 5000, t0 + i);           // 減った: 外す
  }
  async function call(method, query, body, user = 'operator') {
    const response = await handler()(new Request(`${base}/api/noah/point-market?${query}`, {
      method, headers: method === 'POST' ? { origin: base, 'content-type': 'application/json', 'x-test-user': user } : {},
      ...(body ? { body: JSON.stringify(body) } : {}),
    }));
    return { status: response.status, body: await response.json() };
  }
  const portDay = PORT_DAY;
  return { f, ledger, seed, call, scopes, portDay, set: (next) => { at = next; },
    tickets: (owner) => f.sql.prepare('SELECT tickets FROM noah_egg_tickets WHERE owner_id=?').get(owner)?.tickets ?? 0,
    neurons: (owner) => f.sql.prepare("SELECT COALESCE(SUM(remaining),0) AS n FROM noah_compute_point_lots WHERE owner_scope=?").get(scopes.get(owner)).n,
    hooks: f.hooks ?? null };
}

void test('preview: 月を締めた後に、答え合わせをして、順位と賞を表に書く。関係者・こども・取引の少ない人・減った人は外す', async (t) => {
  const s = setup(t);
  await s.seed();
  s.set(akiraMonthStart('2026-12') + 5 * DAY);
  assert.equal((await s.call('POST', `prizes=${MONTH}`, { action: 'prizes.preview', esimRevenueMinor: 10_000_000 })).body.error, 'month_open');
  s.set(akiraMonthStart('2027-01') + DAY);
  assert.equal((await s.call('POST', `prizes=${MONTH}`, { action: 'prizes.preview' }, 'stranger')).status, 403);
  assert.equal((await s.call('POST', `prizes=${MONTH}`, { action: 'prizes.preview', esimRevenueMinor: -1 })).status, 400);
  const preview = await s.call('POST', `prizes=${MONTH}`, { action: 'prizes.preview', esimRevenueMinor: 10_000_000 });
  assert.equal(preview.status, 200, JSON.stringify(preview.body));
  assert.equal(s.f.sql.prepare("SELECT outcome FROM noah_point_markets WHERE agent_ref='agent.two'").get().outcome, 'no');
  const rows = s.f.sql.prepare('SELECT owner_scope,rank,neurons,egg_tickets,granted_at FROM noah_forecast_prizes WHERE month=? ORDER BY rank').all(MONTH);
  const who = new Map([...s.scopes].map(([owner, scope]) => [scope, owner]));
  assert.deepEqual(rows.map((row) => [who.get(row.owner_scope), row.rank, row.neurons, row.egg_tickets, row.granted_at]), [
    ['u1', 1, 100_000, 10, null], ['u2', 2, 30_000, 3, null], ['u3', 3, 30_000, 3, null], ['u4', 4, 30_000, 3, null],
  ]);
  // 売上を渡さない preview は、賞が全部 0（表の行が無くなる）。
  const zero = await s.call('POST', `prizes=${MONTH}`, { action: 'prizes.preview' });
  assert.equal(zero.status, 200);
  assert.deepEqual(zero.body.prizes, []);
  // GET: 上位 10 人。持ち主の印は返さない。
  await s.call('POST', `prizes=${MONTH}`, { action: 'prizes.preview', esimRevenueMinor: 10_000_000 });
  const view = await s.call('GET', `prizes=${MONTH}`);
  assert.equal(view.body.state, 'previewed');
  assert.equal(view.body.top.length, 4);
  assert.ok(!JSON.stringify(view.body).includes('owner-v1:'));
});

void test('grant: 寄港日でない時は 409。寄港日に 1 回だけ渡す。2 回押しても・同時に押しても 1 回。台帳の 3 つの式が合う', async (t) => {
  const s = setup(t);
  await s.seed();
  assert.equal((await s.call('POST', `prizes=${MONTH}`, { action: 'prizes.grant' })).body.error, 'not_port_day');
  s.set(s.portDay.opensAt + 3600_000);
  assert.equal((await s.call('POST', `prizes=${MONTH}`, { action: 'prizes.grant' })).body.error, 'not_previewed');
  s.set(s.portDay.opensAt - 2 * DAY);
  assert.equal((await s.call('POST', `prizes=${MONTH}`, { action: 'prizes.preview', esimRevenueMinor: 10_000_000 })).status, 200);
  assert.equal((await s.call('POST', `prizes=${MONTH}`, { action: 'prizes.grant' })).body.error, 'not_port_day');
  s.set(s.portDay.opensAt + 3600_000);
  const [one, two] = await Promise.all([
    s.call('POST', `prizes=${MONTH}`, { action: 'prizes.grant' }),
    s.call('POST', `prizes=${MONTH}`, { action: 'prizes.grant' }),
  ]);
  assert.equal(one.status, 200);
  assert.equal(two.status, 200);
  assert.equal(one.body.granted + two.body.granted, 4);
  const again = await s.call('POST', `prizes=${MONTH}`, { action: 'prizes.grant' });
  assert.deepEqual([again.body.granted, again.body.alreadyGranted, again.body.remaining], [0, 4, 0]);
  assert.deepEqual([s.neurons('u1'), s.tickets('u1')], [100_000, 10]);
  assert.deepEqual([s.neurons('u2'), s.tickets('u2')], [30_000, 3]);
  assert.deepEqual([s.neurons('few'), s.tickets('few'), s.tickets('creator'), s.tickets('kid')], [0, 0, 0, 0]);
  // 台帳: 発行（grant）の操作が 1 人 1 回。口は送れない「もらった枠」。期限は渡した月の翌月の終わり。
  const ops = s.f.sql.prepare("SELECT owner_scope,kind,amount,ref FROM noah_compute_point_ops ORDER BY amount DESC").all();
  assert.deepEqual(ops.map((op) => [op.kind, op.amount, op.ref]), [
    ['grant', 100_000, `forecast-prize:${MONTH}`], ['grant', 30_000, `forecast-prize:${MONTH}`], ['grant', 30_000, `forecast-prize:${MONTH}`], ['grant', 30_000, `forecast-prize:${MONTH}`],
  ]);
  const lot = s.f.sql.prepare('SELECT source,giftable,expires_at FROM noah_compute_point_lots WHERE owner_scope=?').get(s.scopes.get('u1'));
  assert.deepEqual([lot.source, lot.giftable], ['gift', 0]);
  assert.equal(lot.expires_at, akiraMonthStart('2027-03'));
  const audit = await s.ledger.audit();
  assert.equal(audit.balanced, true, JSON.stringify(audit));
  assert.equal(audit.issued, 190_000);
  // 渡した後は、preview で書き直せない。表の行は変えられない。
  assert.equal((await s.call('POST', `prizes=${MONTH}`, { action: 'prizes.preview', esimRevenueMinor: 1 })).body.error, 'already_granted');
  assert.throws(() => s.f.sql.prepare('UPDATE noah_forecast_prizes SET neurons=1 WHERE month=?').run(MONTH), /final/);
  assert.throws(() => s.f.sql.prepare('DELETE FROM noah_forecast_prizes WHERE month=?').run(MONTH), /kept/);
  // 送れない: おすそわけ・タンクに入れられない。
  await assert.rejects(s.ledger.giftCreate(s.scopes.get('u1'), 100, 'r1', s.portDay.opensAt + 7200_000), /送れる計算枠が足りません/);
  await assert.rejects(s.ledger.tankDeposit(s.scopes.get('u1'), 100, 'r2', s.portDay.opensAt + 7200_000), /タンクに入れられる計算枠が足りません/);
  // 後の寄港日でも、渡していない行が無ければ、何もしない。
  const later = windowAt(Date.UTC(2027, 1, 13));
  s.set(later.opensAt + 3600_000);
  assert.equal((await s.call('POST', `prizes=${MONTH}`, { action: 'prizes.grant' })).body.granted, 0);
});

void test('grant: 途中で止まっても 2 重に渡さない。台帳が閉じている時はニューロンの賞を残し、後の寄港日に渡せる', async (t) => {
  const s = setup(t, { noLedger: true });
  await s.seed();
  s.set(s.portDay.opensAt - 2 * DAY);
  await s.call('POST', `prizes=${MONTH}`, { action: 'prizes.preview', esimRevenueMinor: 10_000_000 });
  s.set(s.portDay.opensAt + 3600_000);
  const held = await s.call('POST', `prizes=${MONTH}`, { action: 'prizes.grant' });
  assert.deepEqual([held.body.granted, held.body.remaining, held.body.held.map((row) => row.reason)], [0, 4, ['ledger_closed', 'ledger_closed', 'ledger_closed', 'ledger_closed']]);
  assert.equal(s.tickets('u1'), 0);

  const live = setup(t);
  await live.seed();
  live.set(live.portDay.opensAt - 2 * DAY);
  await live.call('POST', `prizes=${MONTH}`, { action: 'prizes.preview', esimRevenueMinor: 10_000_000 });
  live.set(live.portDay.opensAt + 3600_000);
  // 1 人目の batch の、最後の文（granted_at）で失敗させる: 台帳もたまご券も、その人の分は何も残らない。
  let failed = false;
  live.f.hooks.failBatch = (_n, _index, query) => !failed && query.includes('UPDATE noah_forecast_prizes SET granted_at') && (failed = true);
  const broken = await live.call('POST', `prizes=${MONTH}`, { action: 'prizes.grant' });
  assert.equal(broken.status, 503);
  assert.deepEqual([live.neurons('u1'), live.tickets('u1')], [0, 0]);
  assert.equal((await live.ledger.audit()).balanced, true);
  live.f.hooks.failBatch = undefined;
  // 後の寄港日（運営が 1 回逃した）でも、渡していない行を渡せる。
  const later = windowAt(Date.UTC(2027, 2, 25));
  live.set(later.opensAt + 3600_000);
  const done = await live.call('POST', `prizes=${MONTH}`, { action: 'prizes.grant' });
  assert.equal(done.body.granted, 4);
  assert.deepEqual([live.neurons('u1'), live.tickets('u1')], [100_000, 10]);
  assert.equal((await live.ledger.audit()).balanced, true);
});

void test('設定が閉じている時: ?prizes は 404。市場の GET の返事に賞の項目を足さない', async (t) => {
  const s = setup(t, { closed: true });
  await s.seed();
  assert.equal((await s.call('GET', `prizes=${MONTH}`)).status, 404);
  assert.equal((await s.call('POST', `prizes=${MONTH}`, { action: 'prizes.preview' })).status, 404);
  const market = await s.call('GET', 'agentRef=agent.one');
  assert.equal(market.status, 200);
  assert.equal('prizes' in market.body, false);
  const open = setup(t);
  await open.seed();
  const line = await open.call('GET', 'agentRef=agent.one');
  assert.deepEqual(line.body.prizes, { month: '2027-01', provisional: true, rank: null, first: { neurons: 100_000, eggTickets: 10 } });
});

void test('grant: 寄港日の種が無い環境では、いつも断る', async (t) => {
  const s = setup(t, { portDaySeed: null });
  await s.seed();
  s.set(s.portDay.opensAt - 2 * DAY);
  assert.equal((await s.call('POST', `prizes=${MONTH}`, { action: 'prizes.preview', esimRevenueMinor: 10_000_000 })).status, 200);
  for (let day = 0; day < 31; day++) {
    s.set(Date.UTC(2027, 0, 1 + day, 12));
    const refused = await s.call('POST', `prizes=${MONTH}`, { action: 'prizes.grant' });
    assert.deepEqual([refused.status, refused.body.error], [409, 'not_port_day']);
  }
  assert.equal(s.tickets('u1'), 0);
});
