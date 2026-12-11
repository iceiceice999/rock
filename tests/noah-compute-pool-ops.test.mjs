import assert from 'node:assert/strict';
import test from 'node:test';
import journal from '../drizzle-main/meta/_journal.json' with { type: 'json' };
import { ownerScopeFor } from '../lib/owner-intent.ts';
import { POOL_SYSTEM } from '../lib/noah-compute-pool-config.ts';
import {
  createComputePoolOpsApi,
  poolOpsReport,
} from '../lib/noah-compute-pool-ops.ts';
import { noahReviewerAccess } from '../lib/noah-reviewer.ts';
import { fixture } from './fixtures/noah/intake.mjs';
import {
  poolApp,
  poolConfig as fixturePoolConfig,
} from './fixtures/noah/compute-pool.mjs';

const poolTables = [
  'noah_compute_point_ops',
  'noah_compute_point_lots',
  'noah_compute_point_entries',
  'noah_compute_pool_jobs',
  'noah_compute_pool_lots',
  'noah_compute_pool_runs',
  'noah_compute_pool_hosts',
  'noah_compute_devices',
];

const rows = (f) => Object.fromEntries(
  poolTables.map((table) => [
    table,
    f.sql.prepare(`SELECT count(*) AS n FROM ${table}`).get().n,
  ]),
);

async function body(response) {
  return { status: response.status, data: await response.json(), headers: response.headers };
}

async function syntheticPool(t) {
  const app = poolApp(t, {
    canaryReward: 7,
    companyEnabled: true,
    companyMintDaily: 123,
    companyBacklogMax: 20,
  });
  const now = app.f.time();
  const people = Array.from({ length: 30 }, (_, i) => `ops-person-${i}`);
  await app.grant(people[0], 5_000);

  const kinds = ['node', 'browser', 'android'];
  const devices = [];
  for (const [i, who] of [...people, ...people.slice(0, 10)].entries())
    devices.push(await app.join(who, kinds[i % kinds.length]));

  // A claim is the source of the active-host timestamp. Keep all 40 synthetic
  // devices in the five-minute window without exposing any token or owner data.
  app.f.sql.prepare('UPDATE noah_compute_pool_hosts SET last_claim_at=?').run(now);
  await devices[0].prove();
  await app.store.mintCompany(19, 'ops-company-funds', now);

  const jobs = [];
  for (let i = 0; i < 7; i++) jobs.push(await app.request(people[0], [app.eveLot(i)]));
  const [waitingUser, waitingCompany, doneOne, doneTwo, failed, cancelled, expired] = jobs;

  app.f.sql.prepare(
    `UPDATE noah_compute_pool_jobs SET owner_scope=? WHERE id=?`,
  ).run(POOL_SYSTEM.company, waitingCompany.jobId);
  app.f.sql.prepare(
    `UPDATE noah_compute_pool_jobs SET created_at=?, deadline=? WHERE id=?`,
  ).run(now - 3_210, now + 20 * 60_000, waitingUser.jobId);
  app.f.sql.prepare(
    `UPDATE noah_compute_pool_lots SET created_at=? WHERE job_id=?`,
  ).run(now - 3_210, waitingUser.jobId);

  const finish = (jobId, status, finishedAt, verifiedBy = null) => {
    if (verifiedBy) {
      app.f.sql.prepare(
        `UPDATE noah_compute_pool_lots
         SET status='verified', input_json=NULL, result_hash=?, result_json='{}',
             receipt_id=?, verified_by=?, verified_at=? WHERE job_id=?`,
      ).run(`ops-result-${jobId}`, `ops-receipt-${jobId}`, verifiedBy, finishedAt, jobId);
      app.f.sql.prepare(
        `UPDATE noah_compute_pool_jobs
         SET status='done', verified_lots=1, paid=10, settled=1, finished_at=? WHERE id=?`,
      ).run(finishedAt, jobId);
    } else {
      app.f.sql.prepare(
        `UPDATE noah_compute_pool_lots SET status='failed', input_json=NULL WHERE job_id=?`,
      ).run(jobId);
      app.f.sql.prepare(
        `UPDATE noah_compute_pool_jobs SET status=?, settled=1, finished_at=? WHERE id=?`,
      ).run(status, finishedAt, jobId);
    }
  };
  finish(doneOne.jobId, 'done', now - 2_000, 'referee');
  finish(doneTwo.jobId, 'done', now - 1_000, 'quorum');
  finish(failed.jobId, 'failed', now - 3_000);
  finish(cancelled.jobId, 'cancelled', now - 4_000);
  finish(expired.jobId, 'expired', now - 5_000);

  const ownerScopes = await Promise.all(people.slice(0, 3).map(ownerScopeFor));
  const invalid = app.f.sql.prepare(
    `INSERT INTO noah_compute_pool_runs
      (id,job_id,seq,device_id,owner_scope,lease_id,leased_at,lease_until,status,
       result_hash,elapsed_ms,finished_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
  );
  for (const [i, jobId] of [waitingUser.jobId, waitingCompany.jobId, doneOne.jobId].entries()) {
    invalid.run(
      `ops-invalid-${i}`,
      jobId,
      0,
      devices[i === 1 ? 1 : 0].deviceId,
      ownerScopes[i === 1 ? 1 : 0],
      `ops-lease-${i}`,
      now - 2_000,
      now - 1_000,
      'rejected',
      `ops-invalid-hash-${i}`,
      1,
      now - 1_000,
    );
  }
  app.f.sql.prepare(
    'UPDATE noah_compute_pool_hosts SET quarantined_until=? WHERE device_id=?',
  ).run(now + 10_000, devices[2].deviceId);
  return { app, now, people, devices };
}

void test('pool operations API is reviewer-only and GET-only', async (t) => {
  const app = poolApp(t);
  const access = noahReviewerAccess(async (request) => {
    const owner = request.headers.get('x-test-owner');
    if (!owner) throw new Error('UNAUTHORIZED');
    return owner;
  }, 'ops-reviewer');
  const api = createComputePoolOpsApi({
    db: app.f.db,
    config: app.config,
    access,
    now: app.f.time,
  });

  const anonymous = await body(await api(new Request('https://noah.test/ops')));
  assert.equal(anonymous.status, 404);
  assert.deepEqual(anonymous.data, { error: '見つかりません。' });
  const nonReviewer = await body(await api(new Request('https://noah.test/ops', {
    headers: { 'x-test-owner': 'not-a-reviewer' },
  })));
  assert.equal(nonReviewer.status, 404);
  assert.deepEqual(nonReviewer.data, { error: '見つかりません。' });

  const reviewer = await body(await api(new Request('https://noah.test/ops', {
    headers: { 'x-test-owner': 'ops-reviewer' },
  })));
  assert.equal(reviewer.status, 200);
  assert.equal(reviewer.headers.get('cache-control'), 'private, no-store');
  const post = await body(await api(new Request('https://noah.test/ops', {
    method: 'POST',
    headers: { 'x-test-owner': 'ops-reviewer' },
  })));
  assert.equal(post.status, 405);

  const pinnedOwner = 'pinned-ops-reviewer';
  const pinnedAccess = noahReviewerAccess(
    async () => pinnedOwner,
    '',
    await ownerScopeFor(pinnedOwner),
  );
  const pinnedApi = createComputePoolOpsApi({
    db: app.f.db,
    config: app.config,
    access: pinnedAccess,
    now: app.f.time,
  });
  assert.equal(
    (await pinnedApi(new Request('https://noah.test/ops'))).status,
    200,
  );
});

void test('30 people and 40 devices produce read-only operations metrics', async (t) => {
  const { app, now, devices } = await syntheticPool(t);
  const before = rows(app.f);
  const batchesBefore = app.f.batches.length;
  const queryStart = app.f.queries.length;
  const report = await poolOpsReport(app.f.db, app.config, now);

  assert.equal(report.audit.balanced, true, JSON.stringify(report.audit));
  assert.deepEqual(report.devicesActive, { node: 14, browser: 13, android: 13 });
  assert.equal(report.peopleActive, 30);
  assert.deepEqual(report.waitingLots, { user: 1, company: 1 });
  assert.equal(report.oldestWaitingMs, 3_210);
  assert.deepEqual({ ...report.jobs24h }, { done: 2, failed: 1, cancelled: 1, expired: 1 });
  assert.equal(report.refereeShare24h, 0.5);
  assert.deepEqual({ ...report.invalid24h }, { devices: 2, runs: 3 });
  assert.equal(report.quarantined, 1);
  assert.deepEqual(report.mint24h, {
    canary: { amount: 14, cap: app.config.mintDailyCap },
    company: { amount: 19, cap: app.config.companyMintDaily },
  });
  assert.equal(report.mode, 'on');
  assert.ok(report.tables.table > 0);
  assert.ok(report.tables.index > 0);
  assert.ok(report.migrations.error);
  assert.deepEqual(rows(app.f), before);
  assert.equal(app.f.batches.length, batchesBefore);
  assert.ok(app.f.queries.slice(queryStart).every((query) => /^\s*SELECT\b/i.test(query)));
  assert.equal(devices.length, 40);
  const serialized = JSON.stringify(report);
  assert.equal(serialized.includes('ops-person-0'), false);
  assert.equal(serialized.includes(devices[0].deviceId), false);
});

void test('a corrupted ledger is reported, while a missing pool schema stays null', async (t) => {
  const app = poolApp(t, { canaryReward: 0 });
  await app.grant('ops-ledger-owner', 100);
  const row = app.f.sql.prepare(
    'SELECT op_id,lot_id FROM noah_compute_point_entries LIMIT 1',
  ).get();
  app.f.sql.prepare(
    'UPDATE noah_compute_point_entries SET delta=delta+1 WHERE op_id=? AND lot_id=?',
  ).run(row.op_id, row.lot_id);
  const broken = await poolOpsReport(app.f.db, app.config, app.f.time());
  assert.equal(broken.audit.balanced, false);
  assert.ok(broken.audit.brokenLots > 0 || broken.audit.brokenOps > 0);

  const base = fixture(t);
  const absent = await poolOpsReport(base.db, fixturePoolConfig(), base.time());
  assert.deepEqual({
    audit: absent.audit,
    devicesActive: absent.devicesActive,
    peopleActive: absent.peopleActive,
    waitingLots: absent.waitingLots,
    oldestWaitingMs: absent.oldestWaitingMs,
    jobs24h: absent.jobs24h,
    refereeShare24h: absent.refereeShare24h,
    invalid24h: absent.invalid24h,
    quarantined: absent.quarantined,
    mint24h: absent.mint24h,
    mode: absent.mode,
  }, {
    audit: null,
    devicesActive: null,
    peopleActive: null,
    waitingLots: null,
    oldestWaitingMs: null,
    jobs24h: null,
    refereeShare24h: null,
    invalid24h: null,
    quarantined: null,
    mint24h: null,
    mode: null,
  });
  assert.deepEqual(absent.tables, { table: 0, index: 0 });
  assert.ok(absent.migrations.error);
});

void test('migration receipt order and pending tags are visible without writing', async (t) => {
  const app = poolApp(t);
  app.f.sql.exec(
    'CREATE TABLE __drizzle_migrations (id INTEGER PRIMARY KEY, hash TEXT NOT NULL, created_at INTEGER NOT NULL)',
  );
  const insert = app.f.sql.prepare(
    'INSERT INTO __drizzle_migrations(id,hash,created_at) VALUES (?,?,?)',
  );
  insert.run(1, 'hash-oldest', 4102444800034);
  insert.run(2, 'hash-middle', 4102444800038);
  insert.run(3, 'hash-newest', 4102444800039);
  const before = app.f.sql.prepare('SELECT count(*) AS n FROM __drizzle_migrations').get().n;
  const report = await poolOpsReport(app.f.db, app.config, app.f.time());
  assert.deepEqual(report.migrations.applied.map((row) => ({ ...row })), [
    { hash: 'hash-newest', created_at: 4102444800039 },
    { hash: 'hash-middle', created_at: 4102444800038 },
    { hash: 'hash-oldest', created_at: 4102444800034 },
  ]);
  assert.deepEqual(
    report.migrations.pending,
    journal.entries.filter(({ when }) => when > 4102444800039).map(({ tag }) => tag),
  );
  assert.ok(report.migrations.pending.includes('0068_noah_trial_reach'));
  assert.equal(
    app.f.sql.prepare('SELECT count(*) AS n FROM __drizzle_migrations').get().n,
    before,
  );
});
