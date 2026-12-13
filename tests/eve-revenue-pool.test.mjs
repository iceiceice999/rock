import test from 'node:test';
import assert from 'node:assert/strict';
import { poolApp } from './fixtures/noah/compute-pool.mjs';
import { revenuePool } from '../lib/eve-revenue-pool.ts';
import { resolveOperatorPool } from '../lib/noah-operator-pool.ts';
import { ownerScopeFor } from '../lib/owner-intent.ts';

const cards = [
  '動画編集 YouTube secret@example.com',
  '動画編集 YouTube 山田',
  '日本語 中国語 翻訳',
].map((title, i) => ({ requestId: String(i), category: '', title }));
const active = async () => true;
async function fixture(t) {
  const app = poolApp(t, {
    companyEnabled: true,
    companyMintDaily: 100,
    companyBacklogMax: 1,
    canaryReward: 0,
  });
  const pool = revenuePool(app.f.db, app.config, app.f.time);
  const a = await app.join('bob'),
    b = await app.join('cy');
  await a.prove();
  await b.prove();
  await app.store.mintCompany(20, 'test', app.f.time());
  return { pool, app, a, b };
}
void test('operator-only intake requires pinned accounts and respects public shutdown or drain', async () => {
  const settings = {
    NOAH_COMPUTE_OPERATOR_POOL: 'on',
    NOAH_REVIEWER_USER_IDS: 'a,noah-browser:b',
  };
  const { config } = await resolveOperatorPool(settings);
  assert.deepEqual(config.owners, [await ownerScopeFor('a')]);
  assert.equal(config.companyEnabled, true);
  assert.equal(config.companyMintDaily, 0);
  assert.equal(
    (await resolveOperatorPool({ ...settings, NOAH_COMPUTE_POOL: 'drain' }))
      .config.accepting,
    false,
  );
  assert.equal(
    (await resolveOperatorPool({ ...settings, NOAH_COMPUTE_POOL: 'off' }))
      .config,
    null,
  );
  assert.equal(
    (await resolveOperatorPool({ NOAH_COMPUTE_OPERATOR_POOL: 'on' })).config,
    null,
  );
});
void test('two owners verify one public label batch, reuse its receipt, and never receive raw listings', async (t) => {
  const { pool, a, b, app } = await fixture(t);
  const first = await pool.rank(cards, undefined, active);
  assert.equal(first.report.via, 'waiting', JSON.stringify(first.report));
  const lease = (await a.claim(1)).leases[0];
  assert.deepEqual(lease.input, {
    docs: ['動画 編集 YouTube', '動画 編集 YouTube', '翻訳 日本語 中国語'],
  });
  await a.finish(lease);
  assert.equal(
    (await pool.rank(cards, first.report, active)).report.via,
    'waiting',
  );
  await b.work();
  const done = await pool.rank(cards, first.report, active);
  assert.equal(done.report.via, 'pool', JSON.stringify(done.report));
  assert.deepEqual(
    done.cards.map((c) => c.requestId),
    ['0', '2', '1'],
  );
  assert.ok(done.report.receiptId);
  assert.deepEqual(await pool.rank(cards, undefined, active), done);
  assert.equal((await app.store.ledger.audit()).balanced, true);
});
void test('closed uses fixed reference, stop cancels pending work and refunds company balance', async (t) => {
  const { pool, app } = await fixture(t);
  assert.equal(
    (await revenuePool(app.f.db, null).rank(cards, undefined, active)).report
      .via,
    'cloud',
  );
  const pending = await pool.rank(cards, undefined, active);
  await pool.cancel(pending.report);
  assert.equal(
    await app.store.ledger
      .balance('pool:company', app.f.time())
      .then((v) => v.total),
    20,
  );
  assert.equal(
    (await pool.rank(cards, pending.report, active)).report.via,
    'cloud',
  );
});
