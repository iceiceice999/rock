import test from 'node:test';
import assert from 'node:assert/strict';
import { createCompanyBacklog } from '../lib/noah-company-backlog.ts';
import { noahToolSha256 } from '../lib/noah-form.ts';
import { createNoahShelfStore } from '../lib/noah-shelf-store.ts';
import { familyId, hostOf, OPEN, uuid, world } from './fixtures/noah/connect-world.mjs';
import { mcpServer, tool } from './fixtures/noah/mcp-server.mjs';
import { decideExecutionPlacement } from '../lib/sky-company-order.ts';
import { POOL_SYSTEM, readPoolConfig } from '../lib/noah-compute-pool-config.ts';
import { poolUtilization } from '../lib/noah-compute-pool-store.ts';
import { ownerScopeFor } from '../lib/owner-intent.ts';
import { poolApp } from './fixtures/noah/compute-pool.mjs';

const DAY = 24 * 60 * 60_000;
const ROUND_MS = 20_000;

const publicPlacement = () =>
  decideExecutionPlacement({
    aiUse: 'allowed',
    dataMayLeaveCompany: true,
    containsPersonalOrSecretData: false,
    humanReviewRequired: false,
  });

const publicLots = (prefix, count = 1) =>
  Array.from({ length: count }, (_, i) => ({ docs: [prefix + '-' + i] }));

const serializeBatches = (app) => {
  const original = app.f.db.batch.bind(app.f.db);
  let tail = Promise.resolve();
  app.f.db.batch = (statements) => {
    const run = tail.then(() => original(statements));
    tail = run.catch(() => undefined);
    return run;
  };
};

const expectStatus = async (operation, status) => {
  await assert.rejects(
    async () => operation(),
    (error) => error?.status === status,
    'expected NoahAgentError status ' + status,
  );
};

const companyJob = (app, requestId, prefix, deadlineClass = 'now', count = 1) =>
  app.store.submitCompany({
    requestId,
    workloadId: 'public-text-signature-v1',
    lots: publicLots(prefix, count),
    placement: publicPlacement(),
    dataScope: 'public',
    deadlineClass,
    now: app.f.time(),
  });

void test('company intake is closed by default and only public grid placement is accepted', async (t) => {
  assert.equal(readPoolConfig({}), null);
  const parsed = readPoolConfig({ NOAH_COMPUTE_POOL: 'on' });
  assert.ok(parsed);
  assert.equal(parsed.companyEnabled, false);
  assert.equal(parsed.companyMintDaily, 0);
  assert.equal(parsed.companyBacklogMax, 0);

  const closed = poolApp(t, {});
  await expectStatus(
    () => closed.store.mintCompany(10, 'closed-1', closed.f.time()),
    503,
  );

  const app = poolApp(t, {
    companyEnabled: true,
    companyMintDaily: 100,
    companyBacklogMax: 10,
  });
  const before = app.f.sql.prepare(
    'SELECT count(*) AS n FROM noah_compute_pool_jobs WHERE owner_scope=?',
  ).get(POOL_SYSTEM.company).n;
  const blocked = decideExecutionPlacement({
    aiUse: 'not_allowed',
    dataMayLeaveCompany: true,
    containsPersonalOrSecretData: false,
    humanReviewRequired: false,
  });
  const companyOnly = decideExecutionPlacement({
    aiUse: 'allowed',
    dataMayLeaveCompany: false,
    containsPersonalOrSecretData: false,
    humanReviewRequired: false,
  });
  assert.equal(blocked.placement, 'blocked');
  assert.equal(companyOnly.placement, 'company_only');
  assert.equal(publicPlacement().placement, 'grid_allowed');

  await expectStatus(
    () => app.store.submitCompany({
      requestId: 'blocked-placement',
      workloadId: 'public-text-signature-v1',
      lots: publicLots('blocked'),
      placement: blocked,
      dataScope: 'public',
      deadlineClass: 'now',
      now: app.f.time(),
    }),
    400,
  );
  await expectStatus(
    () => app.store.submitCompany({
      requestId: 'company-only-placement',
      workloadId: 'public-text-signature-v1',
      lots: publicLots('company-only'),
      placement: companyOnly,
      dataScope: 'public',
      deadlineClass: 'now',
      now: app.f.time(),
    }),
    400,
  );
  await expectStatus(
    () => app.store.submitCompany({
      requestId: 'nonpublic-data',
      workloadId: 'public-text-signature-v1',
      lots: publicLots('secret'),
      placement: publicPlacement(),
      dataScope: 'client-secret',
      deadlineClass: 'now',
      now: app.f.time(),
    }),
    400,
  );
  const after = app.f.sql.prepare(
    'SELECT count(*) AS n FROM noah_compute_pool_jobs WHERE owner_scope=?',
  ).get(POOL_SYSTEM.company).n;
  assert.equal(after, before);
});

void test('twelve concurrent company mints keep separate caps and balanced books', async (t) => {
  const app = poolApp(t, {
    companyEnabled: true,
    companyMintDaily: 100,
    mintDailyCap: 20,
    newHostCanaries: 2,
    canaryReward: 10,
  });
  serializeBatches(app);
  const now = app.f.time();
  const outcomes = await Promise.all(
    Array.from({ length: 12 }, (_, i) =>
      app.store.mintCompany(10, 'company-mint-' + i, now).then(
        (result) => ({ ok: true, result }),
        (error) => ({ ok: false, status: error?.status }),
      ),
    ),
  );
  assert.equal(outcomes.length, 12);
  assert.equal(outcomes.filter((result) => result.ok && result.result.already === false).length, 10);
  assert.deepEqual(
    outcomes.filter((result) => !result.ok).map((result) => result.status),
    [429, 429],
  );

  const companyMints = app.f.sql.prepare(
    "SELECT COALESCE(SUM(amount),0) AS n FROM noah_compute_point_ops WHERE cohort=? AND kind='mint' AND owner_scope=?",
  ).get(app.config.cohort, POOL_SYSTEM.company).n;
  assert.equal(companyMints, 100);

  const worker = await app.join('canary-worker');
  await worker.prove();
  const ordinaryMints = app.f.sql.prepare(
    "SELECT COALESCE(SUM(amount),0) AS n FROM noah_compute_point_ops WHERE cohort=? AND kind='mint' AND owner_scope<>?",
  ).get(app.config.cohort, POOL_SYSTEM.company).n;
  assert.equal(ordinaryMints, 20);
  const audit = await app.store.ledger.audit();
  assert.equal(audit.balanced, true, JSON.stringify(audit));
  assert.equal(audit.brokenLots, 0);
  assert.equal(audit.brokenOps, 0);
  assert.equal((await app.store.companyMetrics(now)).companyMintedLastDay, 100);
});

void test('company request ids dedupe and the waiting-lot cap is enforced concurrently', async (t) => {
  const dedupe = poolApp(t, {
    companyEnabled: true,
    companyMintDaily: 500,
    companyBacklogMax: 10,
  });
  serializeBatches(dedupe);
  await dedupe.store.mintCompany(100, 'dedupe-funds', dedupe.f.time());
  const requestId = 'same-company-input';
  const duplicate = await Promise.all([
    companyJob(dedupe, requestId, 'same'),
    companyJob(dedupe, requestId, 'same'),
  ]);
  assert.equal(duplicate.filter((result) => result.already === false).length, 1);
  assert.equal(duplicate.filter((result) => result.already === true).length, 1);
  assert.equal(duplicate[0].jobId, duplicate[1].jobId);
  assert.equal(
    dedupe.f.sql.prepare(
      'SELECT count(*) AS n FROM noah_compute_pool_jobs WHERE owner_scope=?',
    ).get(POOL_SYSTEM.company).n,
    1,
  );

  const capped = poolApp(t, {
    companyEnabled: true,
    companyMintDaily: 500,
    companyBacklogMax: 2,
  });
  serializeBatches(capped);
  await capped.store.mintCompany(100, 'cap-funds', capped.f.time());
  const cappedResults = await Promise.all(
    Array.from({ length: 3 }, (_, i) =>
      companyJob(capped, 'cap-' + i, 'cap-' + i),
    ).map((operation) =>
      operation.then(
        (value) => ({ ok: true, value }),
        (error) => ({ ok: false, status: error?.status }),
      ),
    ),
  );
  assert.equal(cappedResults.filter((result) => result.ok).length, 2);
  assert.deepEqual(
    cappedResults.filter((result) => !result.ok).map((result) => result.status),
    [429],
  );
  assert.equal(
    capped.f.sql.prepare(
      "SELECT count(*) AS n FROM noah_compute_pool_jobs WHERE owner_scope=? AND status='open'",
    ).get(POOL_SYSTEM.company).n,
    2,
  );
});

void test('company deadlines are explicit and user lots win a mixed maximum claim', async (t) => {
  const app = poolApp(t, {
    companyEnabled: true,
    companyMintDaily: 500,
    companyBacklogMax: 20,
  });
  serializeBatches(app);
  await app.store.mintCompany(100, 'deadline-funds', app.f.time());
  const now = app.f.time();
  const requestIds = ['deadline-now', 'deadline-morning', 'deadline-day'];
  await companyJob(app, requestIds[0], 'deadline-now', 'now');
  await companyJob(app, requestIds[1], 'deadline-morning', 'morning');
  await companyJob(app, requestIds[2], 'deadline-day', 'day');
  const deadlines = app.f.sql.prepare(
    'SELECT request_id AS requestId,deadline FROM noah_compute_pool_jobs WHERE owner_scope=? ORDER BY request_id',
  ).all(POOL_SYSTEM.company);
  const byId = new Map(deadlines.map((row) => [row.requestId, row.deadline]));
  assert.equal(byId.get('deadline-now'), now + app.config.jobTtlMs);
  assert.equal(byId.get('deadline-morning'), Date.UTC(2026, 10, 20, 22));
  assert.equal(byId.get('deadline-day'), now + DAY);

  const priority = poolApp(t, {
    companyEnabled: true,
    companyMintDaily: 500,
    companyBacklogMax: 20,
    replication: 1,
    newHostCanaries: 0,
  });
  serializeBatches(priority);
  await priority.store.mintCompany(100, 'priority-funds', priority.f.time());
  await priority.grant('priority-user', 100);
  const user = await priority.request(
    'priority-user',
    [priority.eveLot(1), priority.eveLot(2)],
  );
  await companyJob(priority, 'priority-company', 'priority', 'now', 2);
  const worker = await priority.join('priority-worker');
  const claimed = await worker.claim(4);
  assert.equal(claimed.leases.length, 4);
  const owners = claimed.leases.map((lease) =>
    priority.f.sql.prepare(
      'SELECT j.owner_scope AS owner FROM noah_compute_pool_runs r JOIN noah_compute_pool_jobs j ON j.id=r.job_id WHERE r.id=?',
    ).get(lease.runId).owner,
  );
  const userOwner = await ownerScopeFor('priority-user');
  assert.deepEqual(owners.slice(0, 2), [userOwner, userOwner]);
  assert.deepEqual(
    owners.slice(2),
    [POOL_SYSTEM.company, POOL_SYSTEM.company],
  );
  assert.ok(user.jobId);
});

async function simulatePool(t, withCompany) {
  const app = poolApp(t, {
    companyEnabled: withCompany,
    companyMintDaily: 5_000,
    companyBacklogMax: 500,
    replication: 1,
    trustAfter: 0,
    newHostCanaries: 0,
    auditRate: 0,
    canaryRate: 0,
  });
  serializeBatches(app);
  const people = Array.from({ length: 30 }, (_, i) => 'simulation-person-' + i);
  for (const who of people) await app.grant(who, 500);
  const devices = [];
  for (const [i, who] of [...people, ...people.slice(0, 10)].entries())
    devices.push(await app.join(who, i % 3 === 0 ? 'browser' : 'node'));

  const userJobs = [];
  for (let i = 0; i < 20; i++)
    userJobs.push(await app.request('simulation-person-' + i, [app.eveLot(i)]));

  if (withCompany) {
    await app.store.mintCompany(2_000, 'simulation-company-funds', app.f.time());
    for (let i = 0; i < 170; i++)
      await companyJob(app, 'simulation-company-' + i, 'simulation-' + i);
  }

  let computingMs = 0;
  let eligibleMs = 0;
  let rounds = 0;
  for (; rounds < 10; rounds++) {
    const open = app.f.sql.prepare(
      "SELECT count(*) AS n FROM noah_compute_pool_lots l JOIN noah_compute_pool_jobs j ON j.id=l.job_id WHERE j.canary=0 AND j.status='open' AND l.status='open'",
    ).get().n;
    if (!open) break;
    // Eligibility is measured from observed waiting work, not heartbeats or lease time.
    eligibleMs += devices.length * ROUND_MS;
    for (const device of devices) {
      const reply = await device.claim(4);
      for (const lease of reply.leases) {
        const completed = await device.finish(lease, device.solve(lease), 100);
        assert.equal(completed.data.state, 'accepted', JSON.stringify(completed.data));
        computingMs += 100;
      }
    }
    await app.store.sweep(app.f.time(), 500);
    app.f.advance(ROUND_MS);
  }

  const remaining = app.f.sql.prepare(
    "SELECT count(*) AS n FROM noah_compute_pool_lots l JOIN noah_compute_pool_jobs j ON j.id=l.job_id WHERE j.canary=0 AND j.status='open' AND l.status='open'",
  ).get().n;
  assert.equal(remaining, 0);
  const waits = userJobs.map(({ jobId }) => {
    const row = app.f.sql.prepare(
      'SELECT finished_at AS finishedAt,created_at AS createdAt FROM noah_compute_pool_jobs WHERE id=?',
    ).get(jobId);
    assert.ok(row?.finishedAt !== null);
    return row.finishedAt - row.createdAt;
  }).sort((a, b) => a - b);
  const medianUserWait = (waits[9] + waits[10]) / 2;
  const utilization = poolUtilization(computingMs, eligibleMs);
  assert.notEqual(utilization, null);
  const metrics = await app.store.companyMetrics(app.f.time());
  const report = {
    people: people.length,
    devices: devices.length,
    company: withCompany,
    rounds,
    medianUserWait,
    computingMs,
    eligibleMs,
    utilization,
    companyMetrics: metrics,
  };
  t.diagnostic(JSON.stringify(report));
  return report;
}

void test('30 owners and 40 devices: company work raises utilization without delaying users', async (t) => {
  const baseline = await simulatePool(t, false);
  const withCompany = await simulatePool(t, true);
  assert.ok(
    withCompany.medianUserWait <= baseline.medianUserWait + ROUND_MS,
    JSON.stringify({ baseline, withCompany }),
  );
  assert.ok(
    withCompany.utilization > baseline.utilization,
    JSON.stringify({ baseline, withCompany }),
  );
  assert.equal(withCompany.companyMetrics.companyWaitingLots, 0);
  assert.ok(withCompany.companyMetrics.companyMintedLastDay >= 1_700);
});

void test('backlog pumps only public shelf promises and reuses the normalized input hash', async (t) => {
  const owner = 'local-company-shelf-reviewer';
  const env = { ...OPEN, NOAH_SHELF_PUBLIC: 'true' };
  const definition = tool('lookup', true, {
    description: 'Looks up a player.',
    inputSchema: { type: 'object', required: ['query'], properties: { query: { type: 'string', maxLength: 200 } } },
  });
  const server = mcpServer({ tools: [definition], call: () => ({ content: [{ type: 'text', text: 'Fixture answer' }] }) });
  const shelfWorld = await world(t, { [hostOf(1)]: server }, { reviewers: [owner], env });
  const pending = [];
  const reviewer = shelfWorld.as(owner, { waitUntil: work => pending.push(work) });
  const connectionId = uuid(1);
  assert.equal((await reviewer.connect(familyId(1), connectionId)).body.state, 'connected');
  const toolSha256 = await noahToolSha256({
    name: definition.name, description: definition.description,
    inputSchema: definition.inputSchema, readOnly: true,
  });
  assert.equal((await reviewer.ask({
    id: uuid(101), connectionId,
    form: { tool: 'lookup', toolSha256, input: { query: 'Local fixture' } },
    screen: 'narrow',
  })).status, 202);
  await Promise.all(pending);

  const publicPromise = '選手の名前から記録の要点を返します。';
  const card = { schema: 'noah-package/1', id: 'pkg:public-test', shelf: 'earn', topic: 'research',
    title: '選手を調べる', promise: publicPromise, give: '選手の名前', get: '記録の要点',
    have: ['topic'], want: 'summary', position: 10,
    steps: [{ ref: { kind: 'family', familyId: familyId(1), tool: 'lookup' }, consumes: ['topic'], produces: 'summary', ownerMinutes: 1 }],
    checks: [{ id: 'has-answer', text: '答えが返る', judge: 'rule' }], status: 'draft', revision: 1,
  };
  const shelf = createNoahShelfStore({ db: shelfWorld.f.db, now: shelfWorld.f.time });
  await shelf.put(card, null);
  assert.equal((await shelf.verify(owner, card.id, 1)).listed, true);
  await shelf.put({ ...card, id: 'pkg:public-copy-test', position: 11 }, null);
  assert.equal((await shelf.verify(owner, 'pkg:public-copy-test', 1)).listed, true);
  await shelf.put({ ...card, id: 'pkg:draft-test', promise: '公開前の下書きです。', position: 12 }, null);

  const app = poolApp(t, { companyEnabled: true, companyMintDaily: 100, companyBacklogMax: 4, newHostCanaries: 0 });
  const now = app.f.time();
  await app.store.mintCompany(100, 'public-shelf-fixture', now);
  const deps = { db: shelfWorld.f.db, submitCompany: app.store.submitCompany };
  const hidden = createCompanyBacklog({ ...deps, env: { ...env, NOAH_INTAKE_PUBLIC: 'false' } });
  assert.deepEqual(await hidden.pumpCompanyBacklog(now), { submitted: 0, already: 0, stopped: 'disabled' });
  const backlog = createCompanyBacklog({ ...deps, env });
  assert.deepEqual(await backlog.pumpCompanyBacklog(now), { submitted: 1, already: 0, stopped: null });
  assert.deepEqual(await createCompanyBacklog({ ...deps, env }).pumpCompanyBacklog(now), { submitted: 0, already: 1, stopped: null });
  const worker = await app.join('local-company-participant');
  const { leases } = await worker.claim(4);
  assert.equal(leases.length, 1);
  assert.deepEqual(leases[0].input, { docs: [publicPromise] });

  // A listed card holding key-like text comes first: it is skipped, and the next new card still goes.
  const badPromise = '選手の記録を返します。token=' + 'a1'.repeat(8);
  const goodPromise = '選手の名前から最近の試合を返します。';
  for (const [id, promise, position] of [['pkg:bad-test', badPromise, 1], ['pkg:good-test', goodPromise, 20]]) {
    await shelf.put({ ...card, id, promise, position }, null);
    assert.equal((await shelf.verify(owner, id, 1)).listed, true);
  }
  const order = (await shelf.list()).shelves.flatMap(({ cards }) => cards.map(({ promise }) => promise));
  assert.equal(order[0], badPromise);
  assert.deepEqual(await backlog.pumpCompanyBacklog(now), { submitted: 1, already: 1, stopped: null, refused: 1 });
  const stored = app.f.sql.prepare('SELECT l.input_json AS input FROM noah_compute_pool_lots l JOIN noah_compute_pool_jobs j ON j.id=l.job_id WHERE j.owner_scope=?')
    .all(POOL_SYSTEM.company).map(({ input }) => JSON.parse(input).docs[0]);
  assert.deepEqual(stored.sort((a, b) => a.localeCompare(b)), [publicPromise, goodPromise].sort((a, b) => a.localeCompare(b)));
  assert.deepEqual(await backlog.pumpCompanyBacklog(now), { submitted: 0, already: 2, stopped: null, refused: 1 });
});
