// 定期便を「全員に、同じ額」の土台として保つ（docs/precedents/rulings/noah-distribution.md の W-noah-distribution-2・3、R-noah-distribution-01・04）。
// (a) 残りが 0 か負の月は配らず、だれにも請求しない。(b) 割り切れない端数は次の月へ回す。(c) 同じ月を 2 回締めても行が増えない。
// 入金には「入金の元」が必ず付き、入会の時に払うお金という種類は無い。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { TEIKIBIN_ORIGIN_LABELS, TEIKIBIN_ORIGINS, teikibinCanonicalInput, teikibinClose } from '../lib/noah-teikibin.ts';
import { NOAH_VENUES } from '../lib/noah-hands.ts';
import { settleCompanyOrder } from '../lib/sky-company-order.ts';
import { screen } from './fixtures/noah/screen.mjs';
import { REVIEWER, teikibinFixture } from './fixtures/noah/teikibin.mjs';

const people = (n) => Array.from({ length: n }, (_, i) => ({ id: `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`, planOptIn: false }));
const sums = (values) => ({ income: 0, refund: 0, platform_fee: 0, direct_cost: 0, creator_share: 0, ...values });
const base = { month: '2026-11', form: 'cash', reserveBps: 0, dividendBps: 10_000, planPriceMinor: null, contributions: [] };
const total = (lines, key) => lines.reduce((sum, line) => sum + line[key], 0);

void test('(a) a month with nothing left, or a loss, pays 0 and charges nobody', async (t) => {
  for (const values of [{ income: 5000, direct_cost: 5000 }, { income: 5000, direct_cost: 9000 }, { income: 5000, refund: 5000 }, {}]) {
    const result = teikibinClose({ ...base, sums: sums(values), people: people(3), carryInMinor: 2 });
    assert.equal(result.settlement.dividendPoolMinor, 0);
    for (const line of result.lines) {
      assert.deepEqual([line.dividendMinor, line.cashMinor, line.goodsMinor, line.deductionMinor], [0, 0, 0, 0]);
      assert.equal(line.payoutState, 'none');
    }
    // 前の月の端数は、消えずに次へ回る。
    assert.equal(result.settlement.carryOutMinor, 2);
  }
  const f = teikibinFixture(t);
  await f.member('alice');
  await f.operator({ action: 'entry', month: '2026-11', kind: 'income', amount: 1000, source: 'noah', reference: 'n-1' });
  await f.operator({ action: 'entry', month: '2026-11', kind: 'direct_cost', amount: 1500, source: 'cloud', reference: 'c-1' });
  const closed = await f.close('2026-11', { dividend: 10_000, price: 100 });
  assert.equal(closed.status, 200);
  assert.deepEqual([closed.body.month.poolMinor, closed.body.month.shortfallMinor], [0, 500]);
  assert.deepEqual({ ...f.sql.prepare('SELECT dividend_minor AS d, deduction_minor AS x, cash_minor AS c, payout_state AS s FROM noah_teikibin_lines').get() }, { d: 0, x: 0, c: 0, s: 'none' });
});

void test('(b) everyone gets the same amount; across many months every yen is either shared or still carried', () => {
  let carry = 0, paid = 0, pooled = 0;
  for (let month = 0; month < 60; month++) {
    const count = [3, 7, 1000, 0, 1][month % 5], income = [10, 1, 999_999, 501, 0, 7][month % 6];
    const result = teikibinClose({ ...base, sums: sums({ income }), people: people(count), carryInMinor: carry });
    assert.ok(new Set(result.lines.map((line) => line.dividendMinor)).size <= 1, '全員が同じ額');
    const s = result.settlement;
    assert.equal(s.carryInMinor, carry);
    assert.ok(s.carryOutMinor >= 0);
    paid += total(result.lines, 'dividendMinor'); pooled += s.dividendPoolMinor; carry = s.carryOutMinor;
    assert.equal(paid + carry, pooled, '端数が消えない・増えない');
    assert.equal(s.companyMinor, s.netCashMinor - s.dividendPoolMinor, '端数を会社に入れない');
  }
});

void test('(b) the ledger carries the remainder of the latest closed month into the next one, exactly once', async (t) => {
  const f = teikibinFixture(t);
  for (const owner of ['alice', 'bob', 'carol']) await f.member(owner);
  await f.operator({ action: 'entry', month: '2026-09', kind: 'income', amount: 101, source: 'noah', reference: 'n-9' });
  await f.operator({ action: 'entry', month: '2026-11', kind: 'income', amount: 100, source: 'noah', reference: 'n-11' });
  const query = '?preview=2026-11&form=cash&reserve=0&dividend=10000';
  const early = await f.call(REVIEWER, 'GET', query);
  assert.equal(early.body.settlement.carryInMinor, 0);
  assert.equal((await f.close('2026-09', { dividend: 10_000 })).status, 200); // 33 円ずつ、2 円を回す。
  // 前の月を締める前に見た下書きでは締められない（回ってくる端数が変わった）。
  const stale = await f.operator({ action: 'close', month: '2026-11', form: 'cash', reserveBps: 0, dividendBps: 10_000, planPrice: null, digest: early.body.digest });
  assert.equal(stale.status, 409);
  assert.equal((await f.close('2026-10', { dividend: 10_000 })).status, 200); // 入金の無い月。2 円のまま回す。
  const preview = await f.call(REVIEWER, 'GET', query);
  assert.deepEqual([preview.body.settlement.carryInMinor, preview.body.settlement.carryOutMinor], [2, 0]);
  assert.equal((await f.close('2026-11', { dividend: 10_000 })).status, 200); // 100 + 2 = 102 → 34 円ずつ。
  const lines = f.sql.prepare('SELECT month, dividend_minor AS d FROM noah_teikibin_lines ORDER BY month, person_id').all().map((row) => [row.month, row.d]);
  assert.deepEqual(lines, [['2026-09', 33], ['2026-09', 33], ['2026-09', 33], ['2026-10', 0], ['2026-10', 0], ['2026-10', 0], ['2026-11', 34], ['2026-11', 34], ['2026-11', 34]]);
});

void test('(b) if an earlier month is closed at the same time, the later close is refused instead of losing or doubling the remainder', async (t) => {
  const f = teikibinFixture(t);
  await f.member('alice');
  await f.member('bob');
  await f.operator({ action: 'entry', month: '2026-10', kind: 'income', amount: 101, source: 'noah', reference: 'n-10' });
  await f.operator({ action: 'entry', month: '2026-11', kind: 'income', amount: 100, source: 'noah', reference: 'n-11' });
  const preview = await f.call(REVIEWER, 'GET', '?preview=2026-11&form=cash&reserve=0&dividend=10000');
  // 11 月の締めが計算を終え、月の行を書く直前に、別の操作で 10 月が締まる。
  const original = { ...f.db };
  const prepare = (query) => original.prepare(query);
  let raced = false;
  f.db.prepare = (query) => {
    const statement = prepare(query);
    if (!/INSERT OR IGNORE INTO noah_teikibin_months/u.test(query) || raced) return statement;
    raced = true;
    return { bind: (...args) => ({ run: async () => { assert.equal((await f.close('2026-10', { dividend: 10_000 })).status, 200); return statement.bind(...args).run(); } }) };
  };
  const late = await f.operator({ action: 'close', month: '2026-11', form: 'cash', reserveBps: 0, dividendBps: 10_000, planPrice: null, digest: preview.body.digest });
  assert.equal(raced, true);
  assert.equal(late.status, 409);
  assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM noah_teikibin_months WHERE month='2026-11'").get().n, 0);
  assert.equal((await f.close('2026-11', { dividend: 10_000 })).status, 200);
  assert.equal(JSON.parse(f.sql.prepare("SELECT settlement FROM noah_teikibin_months WHERE month='2026-11'").get().settlement).settlement.carryInMinor, 1);
});

void test('(c) closing the same month twice, also at the same time, never adds rows', async (t) => {
  const f = teikibinFixture(t);
  for (let i = 0; i < 20; i++) await f.member(`person-${i}`);
  await f.operator({ action: 'entry', month: '2026-11', kind: 'income', amount: 10_007, source: 'noah', reference: 'n-1' });
  const both = await Promise.all([f.close('2026-11', { dividend: 10_000 }), f.close('2026-11', { dividend: 10_000 })]);
  assert.ok(both.some((result) => result.status === 200));
  for (const result of both) assert.ok([200, 409].includes(result.status));
  assert.equal((await f.close('2026-11', { dividend: 10_000 })).status, 409);
  const state = f.sql.prepare('SELECT COUNT(*) AS n, SUM(dividend_minor) AS d, COUNT(DISTINCT dividend_minor) AS kinds FROM noah_teikibin_lines').get();
  assert.deepEqual({ ...state }, { n: 20, d: 10_000, kinds: 1 });
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_teikibin_months').get().n, 1);
});

void test('one order settlement without a carry keeps its old rule; an invalid carry is refused; the digest covers the carry', () => {
  const order = { orderId: 'order-1', cashReceivedMinor: 10, refundsMinor: 0, platformFeeMinor: 0, directCostsMinor: 0, reserveBps: 0, dividendBps: 10_000, contributions: [], dividendParticipants: ['p-1', 'p-2', 'p-3'] };
  const plain = settleCompanyOrder(order);
  assert.deepEqual(plain.lines.map((line) => line.dividendMinor), [4, 3, 3]);
  assert.equal('carryOutMinor' in plain, false);
  for (const carryInMinor of [-1, 0.5, Number.NaN]) assert.throws(() => settleCompanyOrder({ ...order, carryInMinor }), /端数/u);
  const input = { ...base, sums: sums({ income: 10 }), people: people(1) };
  assert.notDeepEqual(teikibinCanonicalInput(input), teikibinCanonicalInput({ ...input, carryInMinor: 1 }));
});

void test('every income row says which of the three company revenues it is; support, joining money and an unconfirmed entry are refused', async (t) => {
  assert.deepEqual([...TEIKIBIN_ORIGINS], ['product_price', 'esim_fee', 'title_sale_fee']);
  assert.doesNotMatch(Object.values(TEIKIBIN_ORIGIN_LABELS).join(''), /入会|会費|参加費|紹介料|応援|寄/u);
  const ddl = readFileSync(new URL('../drizzle/0102_noah_income_evidence.sql', import.meta.url), 'utf8');
  assert.match(ddl, /CHECK \(origin IN \('product_price', 'esim_fee', 'title_sale_fee'\)\)/u);

  const f = teikibinFixture(t);
  await f.member('alice');
  const entry = { action: 'entry', month: '2026-11', kind: 'income', amount: 1000, source: 'bank', reference: 'n-1', companyRevenue: true };
  for (const origin of [undefined, null, '', 'gift', 'support', 'donation', 'entry_fee', 'join', 'membership', 'other']) {
    const refused = await f.operator({ ...entry, origin });
    assert.equal(refused.status, 400, String(origin));
    assert.match(refused.body.error, /入金の元/u);
  }
  for (const companyRevenue of [undefined, false, 'true', 1]) {
    const refused = await f.operator({ ...entry, origin: 'product_price', companyRevenue });
    assert.equal(refused.status, 400, String(companyRevenue));
    assert.match(refused.body.error, /会社の売上である事を確かめて/u);
  }
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_teikibin_entries').get().n, 0);
  for (const origin of ['gift', 'entry_fee']) assert.throws(() => f.sql.prepare("INSERT INTO noah_teikibin_entry_origins VALUES ('x', ?, 'op', 1)").run(origin), /CHECK/u);
  for (const [index, origin] of TEIKIBIN_ORIGINS.entries()) {
    const saved = await f.operator({ ...entry, reference: `ref-${index}`, origin });
    assert.deepEqual([saved.status, saved.body.entry.origin], [200, origin]);
  }
  assert.deepEqual(f.sql.prepare('SELECT DISTINCT confirmed_by AS by FROM noah_teikibin_entry_origins').all().map((row) => row.by), [REVIEWER]);
  // 送り直しは 1 行のまま。元だけを変えた送り直しは断る。
  assert.equal((await f.operator({ ...entry, reference: 'ref-0', origin: 'product_price' })).status, 200);
  assert.equal((await f.operator({ ...entry, reference: 'ref-0', origin: 'esim_fee' })).status, 409);
  const { companyRevenue: _confirm, ...cost } = { ...entry, kind: 'direct_cost', reference: 'cost-1' };
  assert.equal((await f.operator({ ...cost, origin: 'product_price' })).status, 400);
  assert.equal((await f.operator({ ...cost, companyRevenue: true })).status, 400);
  assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM noah_teikibin_entries e LEFT JOIN noah_teikibin_entry_origins g ON g.entry_id=e.id WHERE e.kind='income' AND g.origin IS NULL").get().n, 0);
  assert.equal((await f.close('2026-11')).status, 200);
  // 締めた月の直しの入金にも、元と確かめが要る。
  const [row] = (await f.call(REVIEWER, 'GET', '?month=2026-11')).body.entries;
  const correction = { action: 'correction', originalId: row.id, month: '2026-12', kind: 'income', amount: 10, source: 'bank', reference: 'fix-1', reason: '入れ忘れ', companyRevenue: true };
  assert.equal((await f.operator({ ...correction, origin: undefined })).status, 400);
  assert.equal((await f.operator({ ...correction, source: 'coconala', origin: 'product_price' })).status, 409);
  assert.equal((await f.operator({ ...correction, origin: 'esim_fee' })).body.entry.origin, 'esim_fee');
});

void test('income from a job done under a person’s own name never enters the ledger, by its source or by its number', async (t) => {
  const f = teikibinFixture(t);
  await f.member('alice');
  const entry = { action: 'entry', month: '2026-11', kind: 'income', amount: 1000, origin: 'product_price', companyRevenue: true };
  const accounts = [...new Set(Object.values(NOAH_VENUES).map((venue) => venue.account))];
  assert.ok(accounts.includes('coconala') && accounts.includes('upwork') && accounts.length >= 7);
  const personal = [{ source: 'coconala', reference: 'n-1' }, ...accounts.flatMap((id) => [`${id}:order-1`, `${id}_123456`, `${id.toUpperCase()} 99`, `${id}-jobs:7`].map((reference) => ({ source: 'bank', reference })))];
  for (const item of personal) {
    const refused = await f.operator({ ...entry, ...item });
    assert.equal(refused.status, 409, JSON.stringify(item));
    assert.match(refused.body.error, /本人の名義の仕事の入金/u);
  }
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_teikibin_entries').get().n, 0);
  // 0102 より前に入った、本人の仕事の入金の行がある月は、取り消すまで締められない（元にも入らない）。
  f.sql.prepare("INSERT INTO noah_teikibin_entries(id, month, kind, amount_minor, source, reference, note, recorded_by, created_at) VALUES ('00000000-0000-4000-8000-00000000beef', '2026-11', 'income', 9000, 'coconala', 'coconala:order-9', '', 'op', 1)").run();
  assert.equal((await f.close('2026-11', { dividend: 10_000 })).status, 409);
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_teikibin_lines').get().n, 0);
  // 会社の売上は入る。費用と返金は、売り場の名前があってもよい。
  assert.equal((await f.operator({ ...entry, source: 'noah', reference: 'noah:order-1' })).status, 200);
  assert.equal((await f.operator({ action: 'entry', month: '2026-11', kind: 'platform_fee', amount: 10, source: 'coconala', reference: 'coconala:fee-1' })).status, 200);
});

void test('with only the old tables the operator pages and cost records keep working; income and closing wait for the migration with one clear line', async (t) => {
  const f = teikibinFixture(t, { migrations: ['0055_noah_teikibin.sql', '0071_noah_teikibin_consents.sql'] });
  await f.member('alice');
  f.sql.prepare("INSERT INTO noah_teikibin_entries(id, month, kind, amount_minor, source, reference, note, recorded_by, created_at) VALUES ('00000000-0000-4000-8000-00000000cafe', '2026-11', 'income', 900, 'noah', 'old-1', '', 'op', 1)").run();
  for (const query of ['?state=1', '?month=2026-11', '?entries=2026-11', '?contributions=2026-11', '?preview=2026-11&form=cash&reserve=0&dividend=0', '?people=1', '?payouts=2026-11']) {
    assert.equal((await f.call(REVIEWER, 'GET', query)).status, 200, query);
  }
  const state = (await f.call(REVIEWER, 'GET', '?state=1')).body;
  assert.deepEqual([state.missingTables, state.open, state.warnings], [['noah_teikibin_entry_origins'], true, []]);
  assert.equal((await f.call('alice', 'GET')).body.open, true, '利用者の頁は、今までどおり開いている');
  assert.equal((await f.call(REVIEWER, 'GET', '?month=2026-11')).body.entries[0].origin, null);
  assert.match((await f.call(REVIEWER, 'GET', '?preview=2026-11&form=cash&reserve=0&dividend=0')).body.problems.join(), /0102_noah_income_evidence\.sql/u);
  assert.equal((await f.operator({ action: 'entry', month: '2026-11', kind: 'direct_cost', amount: 5, source: 'cloud', reference: 'cost-1' })).status, 200);
  const income = await f.operator({ action: 'entry', month: '2026-11', kind: 'income', amount: 5, source: 'noah', reference: 'n-1' });
  assert.equal(income.status, 409);
  assert.match(income.body.error, /0102_noah_income_evidence\.sql/u);
  assert.equal((await f.close('2026-11')).status, 409);
  assert.equal((await f.operator({ action: 'void-entry', id: '00000000-0000-4000-8000-00000000cafe', reason: '入れ直す' })).status, 200);
});

void test('an old income row without an origin blocks the close until it is entered again', async (t) => {
  const f = teikibinFixture(t);
  await f.member('alice');
  const id = '00000000-0000-4000-8000-00000000abcd';
  f.sql.prepare("INSERT INTO noah_teikibin_entries(id, month, kind, amount_minor, source, reference, note, recorded_by, created_at) VALUES (?, '2026-11', 'income', 900, 'noah', 'old-1', '', 'op', 1)").run(id);
  const preview = await f.call(REVIEWER, 'GET', '?preview=2026-11&form=cash&reserve=0&dividend=10000');
  assert.match(preview.body.problems.join(), /種類がまだ無い入金の記録が 1 件/u);
  assert.equal((await f.close('2026-11')).status, 409);
  assert.equal((await f.operator({ action: 'void-entry', id, reason: '元を付けて入れ直す' })).status, 200);
  assert.equal((await f.operator({ action: 'entry', month: '2026-11', kind: 'income', amount: 900, source: 'noah', origin: 'esim_fee', companyRevenue: true, reference: 'old-1' })).status, 200);
  assert.equal((await f.close('2026-11')).status, 200);
});

void test('the operator form requires the origin only for income and sends it', async () => {
  const month = { month: '2026-11', entries: [], contributions: [], sums: sums({}), close: null, counts: { entries: 0, contributions: 0 }, next: { entries: null, contributions: null } };
  const ui = screen({ modules: { '@/lib/owner-intent': { OWNER_SCOPE_HEADER: 'X-Rock-Owner-Scope' } }, fetch: async ({ url, method }) => {
    if (method === 'POST') return { body: { entry: {} } };
    if (url.includes('state=1')) return { body: { currentMonth: '2026-12', open: false, keyReady: true, missingTables: [], warnings: [], months: [], people: { total: 0, verified: 0, revoked: 0 }, coverage: null, ownerScope: 'scope-a' } };
    if (url.includes('?month=')) return { body: month };
    return { body: { people: [], lines: [], next: null } };
  } });
  const page = ui.mount('components/noah-teikibin-operator.tsx', {});
  await page.flush();
  const [select] = page.find('select').filter((node) => node.props.name === 'origin');
  assert.deepEqual(page.nodes(select).filter((node) => node.type === 'option').map((node) => page.text(node)), ['選んでください', ...Object.values(TEIKIBIN_ORIGIN_LABELS)]);
  const [form] = page.find('form').filter((node) => page.nodes(node).includes(select));
  const values = { amount: '1000', source: 'bank', reference: 'n-1', note: '' };
  for (const [kind, origin] of [['income', 'esim_fee'], ['refund', 'esim_fee']]) {
    form.props.onSubmit({ preventDefault() {}, currentTarget: { values: { ...values, kind, origin, companyRevenue: 'on' }, reset() {} } });
    await page.flush();
  }
  assert.deepEqual(ui.calls.filter((call) => call.method === 'POST').map((call) => [call.body.kind, call.body.origin, call.body.companyRevenue]), [['income', 'esim_fee', true], ['refund', undefined, undefined]]);
});
