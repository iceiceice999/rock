import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createNoahFirstEarningApi } from '../lib/noah-first-earning-api.ts';
import { FIRST_EARNING_LIMIT_MS, noahFirstEarningStore } from '../lib/noah-first-earning.ts';
import { createNoahCloudApi, createNoahCloudResultApi } from '../lib/noah-cloud-api.ts';
import { NOAH_CLOUD_PROFILES, NOAH_EVE_HERMES_PROJECT } from '../lib/noah-cloud-contract.ts';
import { NoahAgentError } from '../lib/noah-agent-upload.ts';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from '../lib/owner-intent.ts';
import { fixture } from './fixtures/noah/intake.mjs';

const origin = 'https://noah.test';
const pilotPath = '/api/noah/first-earning';
const cloudPath = '/api/noah/cloud-agents';
const seller = 'first-seller', reviewer = 'pilot-reviewer', other = 'other-seller';
const evidenceKey = 'test-only-evidence-'.repeat(2);
const project = NOAH_EVE_HERMES_PROJECT;
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const profile = NOAH_CLOUD_PROFILES.hermes;
const request = async (path, who, input) => new Request(origin + path, {
  ...(input ? { method: 'POST', body: JSON.stringify(input) } : {}),
  headers: { 'X-Test-User': who, Origin: origin, 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: await ownerScopeFor(who) },
});

async function setup(t) {
  const f = fixture(t);
  const sql = readFileSync(new URL('../drizzle/0060_noah_first_earning.sql', import.meta.url), 'utf8');
  assert.equal(sql, readFileSync(new URL('../drizzle-main/0060_noah_first_earning.sql', import.meta.url), 'utf8'));
  f.sql.exec(sql);
  f.sql.exec(sql); // A local preview can apply the same migration again safely.
  const scope = await ownerScopeFor(seller);
  const authenticate = async req => req.headers.get('X-Test-User');
  const pilot = createNoahFirstEarningApi({ db: f.db, now: f.time, authenticate, open: true, reviewers: [reviewer], evidenceKey });
  const get = (who, target) => request(pilotPath + (target ? '?' + new URLSearchParams({ scope: target }) : ''), who).then(pilot);
  const post = (who, action, values) => request(pilotPath, who, { action, ...values }).then(pilot);
  const status = async () => (await (await get(seller)).json()).firstEarning;
  const use = async (who, action, fields = {}) => {
    const result = await post(who, action, { revision: (await status())?.revision, ...(who === reviewer ? { scope } : {}), ...fields });
    assert.equal(result.status, 200, await result.clone().text());
    return (await result.json()).firstEarning;
  };
  return { f, scope, authenticate, get, post, status, use, store: noahFirstEarningStore(f.db, { evidenceKey }) };
}

void test('only an independently checked bank deposit unlocks the offer; seller can deliver and correct a report after the cap', async t => {
  const w = await setup(t);
  assert.equal((await w.get(other, w.scope)).status, 404);
  assert.equal((await w.post(seller, 'enroll', { scope: w.scope })).status, 403);
  await w.use(reviewer, 'enroll');
  assert.equal((await w.post(seller, 'deliver', { revision: 1 })).status, 409);
  const contracted = await w.use(reviewer, 'contract', { reference: 'coconala-987654' });
  assert.equal(contracted.offerPaidPlan, false);
  // Start the real admission API with most of the time already used.
  const populate = w.f.sql.prepare("INSERT INTO noah_first_earning_runs VALUES (?, ?, 'free', ?, ?, ?)");
  for (let n = 0; n < 37; n++) populate.run(w.scope, id(100 + n), 240_000, w.f.time(), 240_000);
  populate.run(w.scope, id(70), 240_000, w.f.time(), 119_000);

  const key = 'test-only-secret-'.repeat(3), starts = [];
  const cloud = createNoahCloudApi({
    db: w.f.db, now: w.f.time, authenticate: w.authenticate, firstEarning: true, freeRuntime: true, receiptKey: key,
    authorize: async (_owner, _target, action, _digest, confirmed) => {
      if (action === 'run' && !confirmed) throw new NoahAgentError('実行する内容を確認してください。', 409);
    },
    directory: async () => [{ card: { id: project, href: profile.repository, name: 'Hermes', sources: [] }, families: [] }],
    runtime: async input => {
      if (input.action === 'status') return Response.json({ trialProtocol: 1 });
      starts.push(input);
      return Response.json({ id: input.jobId, profile: 'hermes', version: profile.version, distribution: profile.sha256, mode: 'run', state: 'running', calls: 0 });
    },
  });
  const start = (jobId, confirm = false) => request(cloudPath, seller, {
    action: 'start', projectId: project, jobId, connectionId: id(80), prompt: '制作例', ...(confirm ? { confirm: true } : {}),
  }).then(cloud);
  const confirmation = await start(id(81));
  assert.equal(confirmation.status, 409);
  assert.equal((await confirmation.json()).confirmationRequired, true);
  assert.equal((await start(id(81), true)).status, 202);
  assert.equal(starts[0].trial.ms, 1000);
  // お試しの枠が切れても、使う事は無料のまま（2026-12-25、R-noah-free-paid-01）。枠を付けずに、ふつうの無料のクラウドで受け付ける。
  assert.equal((await start(id(82), true)).status, 202);
  assert.equal(starts.length, 2);
  assert.equal('trial' in starts[1], false);
  // 応答を失って送り直しても、後から枠が付いて中身が変わる事は無い（空きができていても同じ）。
  w.f.sql.prepare('UPDATE noah_first_earning_runs SET charged_ms = 0 WHERE job_id = ?').run(id(100));
  assert.equal((await start(id(82), true)).status, 202);
  assert.equal('trial' in starts[2], false);
  assert.equal(await w.store.reserved(w.scope, id(82)), false);
  w.f.sql.prepare('UPDATE noah_first_earning_runs SET charged_ms = 240000 WHERE job_id = ?').run(id(100));
  const result = createNoahCloudResultApi({ db: w.f.db, receiptKey: key, now: w.f.time });
  const receipt = (activeMs = 1000, text = '成果物') => result(new Request(origin + cloudPath + '/result', {
    method: 'POST', headers: { Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      ticket: starts[0].receipt,
      job: { id: id(81), profile: 'hermes', version: profile.version, distribution: profile.sha256, mode: 'run', state: 'returned', activeMs, calls: 1, result: { text, files: [], exitCode: 0, calls: 1 } },
    }),
  }));
  assert.equal((await receipt()).status, 200);
  assert.equal((await receipt(0, '重複通知で差し替えない')).status, 200);
  assert.equal((await w.status()).usedMs, FIRST_EARNING_LIMIT_MS);
  const saved = await request(`${cloudPath}?projectId=${project}&jobId=${id(81)}`, seller).then(cloud);
  assert.equal((await saved.json()).job.result.text, '成果物');
  assert.equal((await w.use(seller, 'deliver')).offerPaidPlan, false);
  assert.equal((await w.use(reviewer, 'payoutPending')).offerPaidPlan, false);
  assert.equal((await w.post(seller, 'reportBank', { revision: (await w.status()).revision, amountYen: 0, bankDate: '2026-11-20' })).status, 400);
  const reported = await w.use(seller, 'reportBank', { amountYen: 3900, bankDate: '2026-11-20' });
  assert.equal(reported.offerPaidPlan, false);
  assert.equal((await w.post(seller, 'verifyBank', { revision: reported.revision, reference: 'case-000001', checked: true })).status, 403);
  assert.equal((await w.post(reviewer, 'verifyBank', { scope: w.scope, revision: reported.revision, reference: 'case-000001' })).status, 403);
  const confirmed = await w.use(reviewer, 'verifyBank', { reference: 'case-000001', checked: true });
  assert.equal(confirmed.offerPaidPlan, true);
  assert.equal(confirmed.amountYen, 3900);
  assert.equal((await w.post(reviewer, 'verifyBank', {
    scope: w.scope, revision: reported.revision, reference: 'case-000001', checked: true,
  })).status, 409);
  const returned = await w.use(reviewer, 'returnBank');
  assert.equal(returned.offerPaidPlan, false);
  assert.equal((await w.post(reviewer, 'returnBank', { scope: w.scope, revision: confirmed.revision })).status, 409);
});

void test('the reviewer can cancel and restart an invited case without duplicating its transaction record', async t => {
  const w = await setup(t);
  await w.use(reviewer, 'enroll');
  const contracted = await w.use(reviewer, 'contract', { reference: 'coconala-cancel-1' });
  assert.equal((await w.post(seller, 'cancel', { revision: contracted.revision })).status, 403);
  const cancelled = await w.use(reviewer, 'cancel');
  assert.equal(cancelled.stage, 'cancelled');
  assert.equal(cancelled.availableMs, 0);
  assert.equal(cancelled.offerPaidPlan, false);
  assert.equal((await w.post(reviewer, 'cancel', { scope: w.scope, revision: contracted.revision })).status, 409);
  const restarted = await w.use(reviewer, 'restart');
  assert.equal(restarted.stage, 'preparing');
  const second = await w.use(reviewer, 'contract', { reference: 'coconala-cancel-1' });
  assert.equal(second.stage, 'contracted');
});

void test('reservations are atomic and shared across runtimes and replays; the preparation guide of 30 minutes never stops the trial', async t => {
  const w = await setup(t);
  await w.use(reviewer, 'enroll');
  const reserve = n => w.store.reserve(w.scope, id(n), 'free', w.f.time());
  // 150 分は、4 分の実行 37 回と、残りの 2 分。準備の段のまま、全部使える。
  const runs = await Promise.allSettled(Array.from({ length: 41 }, (_, n) => reserve(n + 1)));
  assert.equal(runs.filter(r => r.status === 'fulfilled').length, 38);
  assert.equal(Math.min(...runs.filter(r => r.value).map(r => r.value.ms)), 120_000);
  assert.ok(runs.filter(r => r.status === 'rejected').every(r => r.reason.status === 429));
  const held = await w.status();
  assert.deepEqual([held.stage, held.usedMs, held.availableMs], ['preparing', FIRST_EARNING_LIMIT_MS, 0]);
  assert.deepEqual(await reserve(1), await reserve(1));
  await assert.rejects(w.store.reserve(w.scope, id(1), 'managed', w.f.time()), { status: 409 });
  await w.store.settle(w.scope, id(1), 50);
  await w.store.settle(w.scope, id(1), 0);
  assert.equal((await reserve(50)).ms, 240_000 - 50);
  await assert.rejects(reserve(51), { status: 429 });
});

void test('the fast compute comes back when the month changes in Japan, and only then', async t => {
  const w = await setup(t);
  await w.use(reviewer, 'enroll');
  const at = Date.UTC(2026, 11, 31, 14, 59); // 日本時間の 12 月 31 日 23:59
  const fill = w.f.sql.prepare("INSERT INTO noah_first_earning_runs VALUES (?, ?, 'free', 240000, ?, 240000)");
  for (let n = 0; n < 38; n++) fill.run(w.scope, id(200 + n), at - 60_000);
  assert.equal((await w.store.status(w.scope, at)).availableMs, 0);
  await assert.rejects(w.store.reserve(w.scope, id(300), 'free', at), error => error.status === 429 && /月が替わると戻ります/u.test(error.message));
  const next = at + 60_000; // 1 月 1 日 0:00
  assert.deepEqual([(await w.store.status(w.scope, next)).usedMs, (await w.store.status(w.scope, next)).availableMs], [0, FIRST_EARNING_LIMIT_MS]);
  assert.equal((await w.store.reserve(w.scope, id(301), 'free', next)).ms, 240_000);
  assert.equal((await w.store.status(w.scope, next)).usedMs, 240_000);
  // 何か月たっても、時間では終わらない。
  const later = Date.UTC(2028, 5, 1);
  assert.ok(await w.store.reserve(w.scope, id(302), 'free', later));
});

void test('at the monthly cap the free cloud goes on without a reservation, and the other cloud still answers 429', async t => {
  const w = await setup(t);
  await w.use(reviewer, 'enroll');
  const fill = w.f.sql.prepare("INSERT INTO noah_first_earning_runs VALUES (?, ?, 'managed', 240000, ?, 240000)");
  for (let n = 0; n < 38; n++) fill.run(w.scope, id(200 + n), w.f.time() + 240_000);
  for (const freeRuntime of [true, false]) {
    const starts = [];
    const cloud = createNoahCloudApi({
      db: w.f.db, now: w.f.time, authenticate: w.authenticate, firstEarning: true, freeRuntime, receiptKey: 'test-only-secret-'.repeat(3), authorize: async () => {},
      directory: async () => [{ card: { id: project, href: profile.repository, name: 'Hermes', sources: [] }, families: [] }],
      runtime: async input => {
        if (input.action === 'status') return Response.json({ trialProtocol: 1 });
        starts.push(input);
        return Response.json({ id: input.jobId, profile: 'hermes', version: profile.version, distribution: profile.sha256, mode: 'run', state: 'running', calls: 0 });
      },
    });
    const body = await (await request(`${cloudPath}?projectId=${project}`, seller).then(cloud)).json();
    assert.deepEqual(body.firstEarning, { availableMs: 0, usedMs: 38 * 240_000, waits: freeRuntime, ended: false });
    const started = await request(cloudPath, seller, { action: 'start', projectId: project, jobId: id(freeRuntime ? 90 : 91), connectionId: id(80), prompt: '制作例', confirm: true }).then(cloud);
    if (freeRuntime) assert.deepEqual([started.status, starts.length, 'trial' in starts[0]], [202, 1, false]);
    else {
      assert.deepEqual([started.status, starts.length], [429, 0]);
      assert.match((await started.json()).error, /今月の無料AI枠の上限/u);
    }
  }
});
