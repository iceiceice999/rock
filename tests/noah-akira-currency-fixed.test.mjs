// 市場が閉じている間は、支払いは円・日本語のまま（W-company-role-6・R-company-role-06・R-company-role-09）。
// 決済の会社との契約が済むまで、本物のお金を動かす設定が閉じている事も、ここで見る（R-noah-payments-06）。
// 決済の会社へ渡す通貨の印と、違う通貨の答えを入金にしない事は tests/noah-akira-provider.test.mjs が見る。ここは、まだ見ていない所だけ。
import assert from 'node:assert/strict';
import test from 'node:test';
import { akiraFixture } from './fixtures/noah/akira.mjs';
import { akiraStripe } from '../lib/noah-akira-stripe.ts';
import { parseAkiraFlags, parseAkiraRules } from '../lib/noah-akira-config.ts';
import { parseNoahMarketRules } from '../lib/noah-market-config.ts';

void test('the market and the payments stay closed until someone sets them', () => {
  assert.equal(parseAkiraFlags({}).open, false);
  assert.equal(parseAkiraFlags({}).realm, 'test');
  assert.equal(parseNoahMarketRules(undefined).marketOpen, false);
  assert.equal(parseNoahMarketRules('{"marketOpen":"yes"}').marketOpen, false);
});

void test('with no settings, the Akira entrance cannot charge the eSIM monthly fee, collect, pay out or trade', async (t) => {
  const market = parseNoahMarketRules(undefined);
  assert.deepEqual([market.marketOpen, market.careOpen], [false, false]);
  assert.equal(parseAkiraRules(undefined).instantRail, 'akira_test');
  // eSIM の月額・払い出しに、別の親の切り替えは無い。どれも NOAH_AKIRA が閉じている間は、入口が断る。
  const f = akiraFixture(t, { flags: parseAkiraFlags({}) });
  const tables = ['lines', 'statements', 'collections', 'payouts', 'entries'];
  for (const action of ['plan.accrue', 'line.add', 'close', 'collect', 'collect.due', 'refund', 'payout.run', 'payout.send', 'title.record']) {
    assert.equal((await f.operator({ action, planKey: 'esim', month: '2026-11' })).status, 404, action);
  }
  for (const action of ['method.start', 'pay', 'title.offer']) assert.equal((await f.post('payer', { action })).status, 404, action);
  for (const name of tables) assert.equal(f.sql.prepare(`SELECT COUNT(*) AS n FROM noah_akira_${name}`).get().n, 0, name);
});

void test('every form sent to the payment company is in yen and Japanese', async () => {
  const sent = [];
  const provider = akiraStripe({ secretKey: ['sk', 'test', 'CurrencyFixtureOnly'].join('_'), realm: 'test', origin: 'https://noah.test' }, async (url, init) => {
    sent.push(new URLSearchParams(init.body));
    return Response.json({ id: 'cs_test_1', livemode: false, url: 'https://checkout.stripe.com/c/pay/cs_test_1' });
  });
  await provider.setupCheckout({ customer: 'cus_1', ownerScope: 'scope', round: 1, returnTo: '/noah' });
  const pay = { statementId: 'statement-1', attempt: 1, amountMinor: 800, customer: 'cus_1', label: '見本', save: false, returnTo: '/noah' };
  await provider.payCheckout({ ...pay, currency: 'jpy' });
  assert.equal(sent.length, 2);
  for (const body of sent) {
    assert.equal(body.get('locale'), 'ja');
    const currencies = [...body].filter(([key]) => /currency\]?$/u.test(key)).map(([, value]) => value);
    assert.deepEqual(currencies, ['jpy']);
  }
  await assert.rejects(provider.payCheckout({ ...pay, currency: 'usd' }), { status: 409 });
  assert.equal(sent.length, 2, 'ドルの支払いは、会社へ送る前に断る');
});

void test('a dollar line cannot enter the ledger, so yen and dollars are never added together', async (t) => {
  const f = akiraFixture(t, { rules: JSON.stringify({ takeBps: 0, pspBearer: 'creator', portDayOnly: false }) });
  f.method('payer');
  const { line } = await f.store.addLine({ ownerId: 'payer', kind: 'purchase', amountMinor: 800, reference: 'buy-1', label: '見本', month: '2026-12', creatorOwnerId: 'creator', agentRef: 'agent-one', instant: true });
  assert.ok(line, '円の行は作れる');
  const rows = () => f.sql.prepare('SELECT currency, SUM(amount_minor) AS total FROM noah_akira_lines GROUP BY currency').all().map((row) => ({ ...row }));
  assert.deepEqual(rows(), [{ currency: 'jpy', total: 800 }]);
  assert.throws(() => f.sql.prepare("UPDATE noah_akira_lines SET currency='usd' WHERE id=?").run(line.id), /CHECK constraint failed/u);
  const copy = f.sql.prepare('SELECT * FROM noah_akira_lines WHERE id=?').get(line.id);
  const dollar = { ...copy, id: 'line-usd', reference: 'buy-usd', currency: 'usd' }, keys = Object.keys(dollar);
  assert.throws(() => f.sql.prepare(`INSERT INTO noah_akira_lines (${keys.join(',')}) VALUES (${keys.map(() => '?').join(',')})`).run(...Object.values(dollar)), /CHECK constraint failed/u);
  assert.deepEqual(rows(), [{ currency: 'jpy', total: 800 }]);
});
