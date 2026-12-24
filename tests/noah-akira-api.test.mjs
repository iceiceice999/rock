// アキラ決済の入口（task 211 の手順 5・7）。閉・審査者・書き込みの検査・利用者の見え方。
import assert from 'node:assert/strict';
import test from 'node:test';

import { akiraFixture, REVIEWER, SAMPLE_RULES } from './fixtures/noah/akira.mjs';

const MONTH = '2026-12';

void test('closed: users get { open: false } and 404 on writes, even with tables', async (t) => {
  const f = akiraFixture(t, { open: false });
  assert.deepEqual((await f.call('user-1', 'GET')).body, { open: false });
  const write = await f.post('user-1', { action: 'settings', capMinor: 3_000 });
  assert.equal(write.status, 404);
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_akira_people').get().n, 0);
  const operator = await f.operator({ action: 'close', month: '2026-11' });
  assert.equal(operator.status, 404);
  const audit = await f.call(REVIEWER, 'GET', '?audit=1');
  assert.equal(audit.status, 200);
  assert.equal(audit.body.open, false);
});

void test('closed: a database without the tables writes nothing', async (t) => {
  const f = akiraFixture(t, { tables: false });
  assert.deepEqual((await f.call('user-1', 'GET')).body, { open: false });
  assert.equal((await f.post('user-1', { action: 'settings', capMinor: 3_000 })).status, 404);
  assert.deepEqual((await f.call(REVIEWER, 'GET', '?audit=1')).body, { open: false, ready: false });
});

void test('broken rules close the money features', async (t) => {
  const f = akiraFixture(t, { rules: '{not json' });
  assert.deepEqual((await f.call('user-1', 'GET')).body, { open: false });
});

void test('operator actions are hidden from non-reviewers', async (t) => {
  const f = akiraFixture(t);
  for (const query of ['?audit=1', '?ledger=company', `?statements=${MONTH}`]) {
    assert.equal((await f.call('user-1', 'GET', query)).status, 404);
  }
  for (const action of ['line.add', 'close', 'collect', 'statement.void', 'adjust']) {
    assert.equal((await f.post('user-1', { action })).status, 404);
  }
});

void test('writes need the same origin, the owner scope, JSON and a small body', async (t) => {
  const f = akiraFixture(t);
  assert.equal((await f.post(null, { action: 'settings' })).status, 401);
  assert.equal((await f.post('user-1', { action: 'settings' }, { origin: 'https://evil.test' })).status, 403);
  assert.equal((await f.post('user-1', { action: 'settings' }, { 'x-rock-owner-scope': 'owner-v1:' + '0'.repeat(64) })).status, 409);
  assert.equal((await f.post('user-1', { action: 'settings' }, { 'content-type': 'text/plain' })).status, 415);
  assert.equal((await f.post('user-1', { action: 'settings', pad: 'x'.repeat(5_000) })).status, 413);
});

void test('a user saves settings and sees balance, cap and open lines', async (t) => {
  const f = akiraFixture(t);
  const saved = await f.post('user-1', { action: 'settings', capMinor: 3_000, offset: false });
  assert.equal(saved.status, 200);
  assert.equal(saved.body.me.capMinor, 3_000);
  assert.equal(saved.body.me.offset, false);
  assert.equal((await f.post('user-1', { action: 'settings', capMinor: 30_001 })).status, 400);
  const view = await f.call('user-1', 'GET');
  assert.equal(view.body.open, true);
  assert.equal(view.body.realm, 'test');
  const { balanceMinor, offset, capMinor, usageThisMonthMinor, unpaidMinor, method, restricted } = view.body.me;
  assert.deepEqual({ balanceMinor, offset, capMinor, usageThisMonthMinor, unpaidMinor, method, restricted }, { balanceMinor: 0, offset: false, capMinor: 3_000, usageThisMonthMinor: 0, unpaidMinor: 0, method: null, restricted: false });
  assert.equal(view.body.me.payoutAgreed, false);
  assert.equal(view.body.limits.capDefaultMinor, 3_000);
  assert.deepEqual(view.body.openLines, []);
});

void test('operator runs a cycle and each side sees only its own receipt', async (t) => {
  const f = akiraFixture(t, { rules: SAMPLE_RULES });
  f.method('payer');
  await f.post('payer', { action: 'settings', capMinor: 5_000 });
  const add = (kind, amount, reference, creatorOwnerId) => f.operator({
    action: 'line.add', ownerId: 'payer', kind, amount, reference, label: reference, month: MONTH, ...(creatorOwnerId ? { creatorOwnerId } : {}),
  });
  assert.equal((await add('plan', 800, 'api-plan')).status, 200);
  // 2026-12-21 の本人決定（R-noah-fees-02）で、使った分の行は入口から足せない。一周の計算は、残した関数（store.addLine）で足した行で確かめる。
  assert.equal((await add('cloud_usage', 123, 'api-cloud')).status, 409);
  assert.equal((await add('agent_usage', 70, 'api-b', 'creator-b')).status, 409);
  const direct = (kind, amountMinor, reference, creatorOwnerId = null) => f.store.addLine({ ownerId: 'payer', kind, amountMinor, reference, label: reference, month: MONTH, creatorOwnerId });
  assert.equal((await direct('cloud_usage', 123, 'api-cloud')).ok, true);
  assert.equal((await direct('agent_usage', 70, 'api-b', 'creator-b')).ok, true);
  const last = await direct('agent_usage', 500, 'api-a', 'creator-a');
  const statementId = last.statement.id;
  const collected = await f.operator({ action: 'collect', statement: statementId, rail: 'akira_test' });
  assert.equal(collected.status, 200);
  assert.equal(collected.body.statement.state, 'paid');
  assert.equal((await f.operator({ action: 'collect', statement: statementId, rail: 'stripe_card' })).status, 409);

  const mine = await f.call('payer', 'GET', `?statement=${statementId}`);
  assert.equal(mine.status, 200);
  assert.equal(mine.body.lines.length, 4);
  assert.equal(mine.body.lines[3].receipt.find(row => row.key === 'toCreator').amountMinor, 482);
  assert.equal((await f.call('someone-else', 'GET', `?statement=${statementId}`)).status, 404);

  const sales = await f.call('creator-a', 'GET', `?sales=${MONTH}`);
  assert.equal(sales.body.lines.length, 1);
  assert.equal(sales.body.lines[0].receipt.find(row => row.key === 'receive').amountMinor, 482);
  assert.equal(JSON.stringify(sales.body).includes('payer'), false, '買った人の ID を返さない');

  const audit = await f.call(REVIEWER, 'GET', '?audit=1');
  assert.equal(audit.body.audit.J1, 0);
  assert.equal(audit.body.audit.J2, 0);
  const ledger = await f.call(REVIEWER, 'GET', '?ledger=person:creator-a');
  assert.equal(ledger.body.balanceMinor, 482);
  const listed = await f.call(REVIEWER, 'GET', `?statements=${MONTH}`);
  assert.equal(listed.body.statements.length, 1);
});

void test('refused lines answer with the reason and adjust needs a reason', async (t) => {
  const f = akiraFixture(t);
  const refused = await f.operator({ action: 'line.add', ownerId: 'u', kind: 'cloud_usage', amount: 10, reference: 'r-1', label: '従量', month: MONTH });
  // 使った分は、入口が種類で断る（R-noah-fees-02）。関数の理由（cap_required）は、関数を直接呼んで確かめる。
  assert.equal(refused.status, 409);
  assert.match(refused.body.error, /2026-12-21 の決定で使わない/u);
  assert.deepEqual(await f.store.addLine({ ownerId: 'u', kind: 'cloud_usage', amountMinor: 10, reference: 'r-1', label: '従量', month: MONTH }), { ok: false, reason: 'cap_required' });
  const noMethod = await f.operator({ action: 'line.add', ownerId: 'u', kind: 'plan', amount: 10, reference: 'r-2', label: '月額', month: MONTH });
  assert.equal(noMethod.status, 409);
  assert.equal(noMethod.body.reason, 'method_required');
  const short = await f.operator({ action: 'adjust', from: 'company', to: 'person:u', amountMinor: 10, reference: 'adj-1', note: '短い' });
  assert.equal(short.status, 400);
  const badAccount = await f.operator({ action: 'adjust', from: 'company', to: 'wallet:u', amountMinor: 10, reference: 'adj-2', note: '口の名前が違う直しの試験' });
  assert.equal(badAccount.status, 400);
  const ok = await f.operator({ action: 'adjust', from: 'company', to: 'person:u', amountMinor: 10, reference: 'adj-3', note: '正しい直しの試験です' });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.entry.state, 'posted');
});
