// クラウドの仕事を、ニューロンの台帳につなぐ所（作業票 283 の 2.3・2.4）。受付で取り置き、実行器の知らせで確定し、超えた分を後払いの明細へ。
import test from 'node:test';
import assert from 'node:assert/strict';
import { createNoahCloudApi, createNoahCloudResultApi } from '../lib/noah-cloud-api.ts';
import { createNoahNeuronMeter, noahNeuronAkiraPostpay } from '../lib/noah-neuron-meter.ts';
import { NOAH_NEURON_MONTHLY_INCLUDED } from '../lib/noah-neuron.ts';
import { createPointsLedger } from '../lib/noah-compute-points.ts';
import { POOL_SYSTEM } from '../lib/noah-compute-pool-config.ts';
import { parseAkiraRules } from '../lib/noah-akira-config.ts';
import { createNoahAkiraStore } from '../lib/noah-akira-store.ts';
import { createNoahAkiraLines } from '../lib/noah-akira-lines.ts';
import { akiraMonthOf } from '../lib/noah-akira.ts';
import { NOAH_CLOUD_PROFILES, NOAH_EVE_HERMES_PROJECT, NOAH_FREE_CLOUD_LIMITS } from '../lib/noah-cloud-contract.ts';
import { ownerScopeFor } from '../lib/owner-intent.ts';
import { AKIRA_SQL } from './fixtures/noah/akira.mjs';
import { poolConfig, poolFixture } from './fixtures/noah/compute-pool.mjs';

const JOB = NOAH_FREE_CLOUD_LIMITS.jobNeurons;
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const distribution = NOAH_CLOUD_PROFILES.hermes.sha256, version = NOAH_CLOUD_PROFILES.hermes.version;
const project = NOAH_EVE_HERMES_PROJECT, origin = 'https://noah.test';
const entry = { cloudProfile: 'hermes', card: { id: project, feedbackId: project, href: 'https://github.com/NousResearch/hermes-agent', name: 'Hermes', sources: [] }, families: [] };

async function world(t, options = {}) {
  const f = poolFixture(t);
  const batch = f.db.batch.bind(f.db);
  let queue = Promise.resolve();
  f.db.batch = (statements) => { const next = queue.then(() => batch(statements)); queue = next.catch(() => {}); return next; };
  f.sql.exec(AKIRA_SQL.replaceAll('--> statement-breakpoint', ''));
  const config = poolConfig();
  const store = createNoahAkiraStore({ db: f.db, now: f.time, rules: parseAkiraRules(undefined), realm: 'test' });
  const lines = createNoahAkiraLines(store, { db: f.db, now: f.time, teikibin: null });
  // 競り合いの試験のための口: 次の 1 回だけ、eSIM の判定か 1 日の無料の分を読む所で止める（受付の「仕事はまだ無い」を読んだ後）。
  let paused = null;
  const gate = async () => { if (!paused) return; const p = paused; paused = null; p.reached(); await p.release; };
  const pauseNext = () => { let reached, release; const r = new Promise((done) => { reached = done; }); const g = new Promise((done) => { release = done; }); paused = { reached, release: g }; return { reached: r, release }; };
  const meter = createNoahNeuronMeter({
    db: f.db, config, isEsim: async (user) => { await gate(); return (options.esim ?? ['eve']).includes(user); },
    postpay: noahNeuronAkiraPostpay(store, lines, akiraMonthOf, f.time), report: () => {},
  });
  const ledger = createPointsLedger(f.db, config);
  let owner = options.owner ?? 'eve', admission = 200, day = { used: 0, limit: 2400 }, receipt;
  const records = new Map(), starts = [], usageCalls = [];
  const secret = crypto.randomUUID() + crypto.randomUUID();
  const neurons = options.closed ? undefined : meter;
  const api = createNoahCloudApi({
    db: f.db, now: f.time, receiptKey: secret, freeRuntime: true, neurons,
    authenticate: async () => owner, directory: async () => [entry], authorize: async () => {},
    runtime: async (input) => {
      if (input.action === 'owner-usage') { usageCalls.push(input); await gate(); return Response.json(day); }
      if (input.action === 'start') {
        await gate();
        starts.push(input); receipt = input.receipt;
        if (admission !== 200) return Response.json({ error: '利用枠が埋まっています' }, { status: admission });
        if (!records.has(input.jobId)) records.set(input.jobId, { id: input.jobId, profile: 'hermes', version, distribution, mode: 'run', state: options.initialState ?? 'running', calls: 0 });
        return Response.json(records.get(input.jobId));
      }
      if (input.action === 'stop' && records.has(input.jobId)) { const stopped = { ...records.get(input.jobId), state: 'cancelled' }; records.set(input.jobId, stopped); return Response.json(stopped); }
      if (input.action === 'job') await gate();
      if (input.action === 'job') return records.has(input.jobId) ? Response.json(records.get(input.jobId)) : Response.json({ error: 'not_found' }, { status: 404 });
      return Response.json({ connection: null });
    },
  });
  const request = async (body) => api(new Request(origin + '/api/noah/cloud-agents', { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json', 'X-Rock-Owner-Scope': await ownerScopeFor(owner) }, body: JSON.stringify({ projectId: project, ...body }) }));
  const start = (n) => request({ action: 'start', jobId: id(n), connectionId: id(900), prompt: `job ${n}` });
  const resultApi = createNoahCloudResultApi({ db: f.db, receiptKey: secret, now: f.time, neurons });
  const returned = (n, neuronsUsed) => ({ id: id(n), profile: 'hermes', version, distribution, mode: 'run', state: 'returned', calls: 1, result: { text: 'ok', files: [], exitCode: 0, calls: 1 }, ...(neuronsUsed === undefined ? {} : { usage: { inputTokens: 10, outputTokens: 10, neurons: neuronsUsed } }) });
  const deliver = (job) => resultApi(new Request(origin + '/api/noah/cloud-agents/result', { method: 'POST', headers: { Authorization: `Bearer ${secret}` }, body: JSON.stringify({ ticket: receipt, job }) }));
  const total = async (who) => (await ledger.balance(who.startsWith('pool:') ? who : await ownerScopeFor(who), f.time())).total;
  const audit = async () => { const result = await ledger.audit(); assert.equal(result.balanced, true, JSON.stringify(result)); };
  const method = (who, cap) => f.sql.prepare(`INSERT INTO noah_akira_people (realm, owner_id, offset_opt, monthly_cap_minor, payer_ref, method_ref, method_label, payer_terms, payer_agreed_at, created_at, updated_at)
    VALUES ('test', ?, 1, ?, 'cus_1', 'pm_1', 'Visa 4242', 'akira-payer-1', 1, 1, 1)`).run(who, cap);
  return {
    f, ledger, meter, starts, usageCalls, records, start, request, deliver, returned, total, audit, method, pauseNext,
    startWith: (n, prompt) => request({ action: 'start', jobId: id(n), connectionId: id(900), prompt }),
    lineRows: () => f.sql.prepare("SELECT owner_id, amount_minor, detail FROM noah_akira_lines WHERE kind='cloud_usage'").all(),
    jobRow: (n) => JSON.parse(f.sql.prepare('SELECT payload FROM work_jobs WHERE id=?').get(id(n)).payload),
    setState: (n, state) => records.set(id(n), { ...records.get(id(n)), state }),
    owner: (value) => { owner = value; }, admission: (status) => { admission = status; }, day: (value) => { day = value; },
  };
}

void test('eSIM の人: 受付で台帳から取り置き、実行器の知らせで使った分だけ確定し、余りが戻る。知らせが 2 回来ても 1 回', async (t) => {
  const w = await world(t);
  const response = await w.start(1);
  assert.equal(response.status, 202, await response.clone().text());
  assert.equal(w.starts[0].funding, 'ledger');
  assert.equal(w.usageCalls.length, 0, 'eSIM の人は、1 日の無料の分を読まない');
  assert.equal(await w.total('eve'), NOAH_NEURON_MONTHLY_INCLUDED - JOB);
  assert.equal(await w.total(POOL_SYSTEM.escrow), JOB);
  // 同じ依頼の送り直しは、取り置きを増やさない。実行器にも同じ払い方で送る。
  assert.equal((await w.start(1)).status, 202);
  assert.equal(w.starts[1].funding, 'ledger');
  assert.equal(await w.total('eve'), NOAH_NEURON_MONTHLY_INCLUDED - JOB);
  await w.audit();
  assert.equal((await w.deliver(w.returned(1, 300))).status, 200);
  assert.equal((await w.deliver(w.returned(1, 300))).status, 200);
  assert.equal(await w.total('eve'), NOAH_NEURON_MONTHLY_INCLUDED - 300);
  assert.equal(await w.total(POOL_SYSTEM.escrow), 0);
  assert.equal(await w.total(POOL_SYSTEM.treasury), 300);
  await w.audit();
});

void test('止めた仕事・受付で断られた仕事は、全部戻る', async (t) => {
  const w = await world(t);
  await w.start(1);
  const stopped = await w.request({ action: 'stop', jobId: id(1) });
  assert.equal(stopped.status, 200);
  assert.equal(await w.total('eve'), NOAH_NEURON_MONTHLY_INCLUDED);
  w.admission(429);
  assert.equal((await w.start(2)).status, 429);
  assert.equal(await w.total('eve'), NOAH_NEURON_MONTHLY_INCLUDED);
  assert.equal(await w.total(POOL_SYSTEM.escrow), 0);
  await w.audit();
});

void test('知らせが届かず受付の期限を過ぎた仕事は、全部戻る', async (t) => {
  const w = await world(t);
  await w.start(1);
  w.records.delete(id(1));
  w.f.advance(10 * 60_000);
  assert.equal((await w.request({ action: 'job', jobId: id(1) })).status, 200);
  assert.equal(await w.total('eve'), NOAH_NEURON_MONTHLY_INCLUDED);
  await w.audit();
});

void test('eSIM の人: 台帳が足りない分は後払いの明細に載る。上限 0 なら受け付けない', async (t) => {
  const w = await world(t);
  await w.meter.ensureBase('eve', await ownerScopeFor('eve'), w.f.time());
  for (let i = 0; i < 99; i++) await w.ledger.tankDeposit(await ownerScopeFor('eve'), 1000, `tank-${i}`, w.f.time());
  const refused = await w.start(1);
  assert.equal(refused.status, 402);
  assert.deepEqual(await refused.json(), { error: 'ニューロンが足りません。続けるには、月の上限を決めてください。', href: '/noah/manage/cloud?view=money' });
  assert.equal(w.starts.length, 0, '実行器へは送らない');
  w.method('eve', 3000);
  assert.equal((await w.start(2)).status, 202);
  assert.equal((await w.deliver(w.returned(2, 1150))).status, 200);
  const rows = w.lineRows();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].owner_id, 'eve');
  assert.equal(rows[0].amount_minor, 1);
  assert.equal(JSON.parse(rows[0].detail).neurons, 150);
  assert.equal(await w.total('eve'), 0);
  await w.audit();
});

void test('無料の人: 無料の分があれば今のまま。超えたら台帳から。台帳も無ければ今のまま実行器が止める', async (t) => {
  const w = await world(t, { owner: 'fay' });
  assert.equal((await w.start(1)).status, 202);
  assert.equal(w.starts[0].funding, undefined);
  w.day({ used: 2000, limit: 2400 });
  assert.equal((await w.start(2)).status, 202);
  assert.equal(w.starts[1].funding, undefined, '台帳が空なら、今のまま');
  await w.ledger.grant({ owner: await ownerScopeFor('fay'), amount: 2000, source: 'starter', ref: 'starter', giftable: false, expiresAt: w.f.time() + 30 * 86_400_000, now: w.f.time() });
  assert.equal((await w.start(3)).status, 202);
  assert.equal(w.starts[2].funding, 'ledger');
  assert.equal(await w.total('fay'), 2000 - JOB);
  // 返した仕事で、使った量が届かない時は、取り置いた分を使った事にする（少なく数えない）。
  assert.equal((await w.deliver(w.returned(3))).status, 200);
  assert.equal(await w.total('fay'), 2000 - JOB);
  assert.equal(await w.total(POOL_SYSTEM.escrow), 0);
  await w.audit();
});

void test('設定が閉じている時、実行器への送り方も、台帳も、今のまま', async (t) => {
  const w = await world(t, { closed: true });
  assert.equal((await w.start(1)).status, 202);
  assert.equal('funding' in w.starts[0], false);
  assert.equal(w.usageCalls.length, 0);
  assert.equal(w.f.sql.prepare('SELECT count(*) AS n FROM noah_compute_point_ops').get().n, 0);
  assert.equal((await w.deliver(w.returned(1, 300))).status, 200);
  assert.equal(w.f.sql.prepare('SELECT count(*) AS n FROM noah_compute_point_ops').get().n, 0);
});

// 同じ依頼 ID の競り合い（PR #343 の見張りの指摘）。2 つ目は「仕事はまだ無い」を読んだ後、受付（admit）の中で止め、1 つ目が仕事を作り終えてから進める。
// race: 'paused'＝決まった順（2 つ目を止めて 1 つ目を先に作る）。'together'＝止めずに同時に送る（試験の台の自然な交互の順）。
async function race(w, first, second, mode) {
  if (mode === 'together') return Promise.all([first(), second()]);
  const pause = w.pauseNext();
  const late = second();
  await pause.reached;
  const early = await first();
  pause.release();
  return [early, await late];
}

for (const mode of ['paused', 'together']) {
  void test(`同じ依頼 ID・同じ入力を同時に 2 つ（${mode}）: 仕事は 1 つ、取り置きは 1 つ残り、確定で使った分だけ引かれる`, async (t) => {
    const w = await world(t);
    const [a, b] = await race(w, () => w.start(1), () => w.start(1), mode);
    assert.equal(a.status, 202, await a.clone().text());
    assert.equal(b.status, 202, await b.clone().text());
    assert.equal(w.f.sql.prepare('SELECT count(*) AS n FROM work_jobs').get().n, 1);
    assert.deepEqual(w.starts.map((s) => s.funding), ['ledger', 'ledger'], '2 つ目も、保存された仕事の払い方で送る');
    assert.equal(await w.total('eve'), NOAH_NEURON_MONTHLY_INCLUDED - JOB, '取り置きは戻されていない');
    assert.equal(await w.total(POOL_SYSTEM.escrow), JOB, '預かり口の残り＝仕事の funding.reserved');
    await w.audit();
    assert.equal((await w.deliver(w.returned(1, 300))).status, 200);
    assert.equal(await w.total('eve'), NOAH_NEURON_MONTHLY_INCLUDED - 300);
    assert.equal(await w.total(POOL_SYSTEM.escrow), 0);
    assert.equal(await w.total(POOL_SYSTEM.treasury), 300);
    await w.audit();
  });

  void test(`動いている仕事と同じ依頼 ID・違う入力（${mode}）: 2 つ目は 409、1 つ目の取り置きは変わらず、ふつうに確定する`, async (t) => {
    const w = await world(t);
    const [a, b] = await race(w, () => w.start(1), () => w.startWith(1, 'other input'), mode);
    // together の時は、どちらが勝つかは交互の順で決まる。勝った方が 202、負けた方が 409。
    assert.deepEqual([a.status, b.status].sort((x, y) => x - y), [202, 409]);
    assert.equal(w.f.sql.prepare('SELECT count(*) AS n FROM work_jobs').get().n, 1);
    const reserved = JSON.parse(w.f.sql.prepare('SELECT payload FROM work_jobs').get().payload).noahRemote.cloud.neuron.reserved;
    assert.equal(reserved, JOB);
    assert.equal(await w.total(POOL_SYSTEM.escrow), reserved, '預かり口の残り＝仕事の funding.reserved');
    assert.equal(await w.total('eve'), NOAH_NEURON_MONTHLY_INCLUDED - JOB);
    await w.audit();
    // 後から（競り合いでなく）送った違う入力も 409 で、取り置きは変わらない。
    assert.equal((await w.startWith(1, 'third input')).status, 409);
    assert.equal(await w.total(POOL_SYSTEM.escrow), JOB);
    assert.equal((await w.deliver(w.returned(1, 300))).status, 200);
    assert.equal(await w.total('eve'), NOAH_NEURON_MONTHLY_INCLUDED - 300);
    assert.equal(await w.total(POOL_SYSTEM.escrow), 0);
    assert.equal(await w.total(POOL_SYSTEM.treasury), 300);
    await w.audit();
  });
}

void test('持ち主のいない取り置き（勝った仕事は無料の 1 日の分で動く）は、全部戻る', async (t) => {
  const w = await world(t, { owner: 'fay' });
  const scope = await ownerScopeFor('fay');
  await w.ledger.grant({ owner: scope, amount: 2000, source: 'starter', ref: 'starter', giftable: false, expiresAt: w.f.time() + 30 * 86_400_000, now: w.f.time() });
  // 2 つ目は 1 日の分を読む所で止まる。1 つ目は 1 日の分に入るので、払い方なしで仕事を作る。その後、2 つ目は 1 日の分が埋まったと読み、台帳から取り置く。
  const pause = w.pauseNext();
  const late = w.start(1);
  await pause.reached;
  const early = await w.start(1);
  assert.equal(early.status, 202);
  w.day({ used: 2000, limit: 2400 });
  pause.release();
  const second = await late;
  assert.equal(second.status, 202, await second.clone().text());
  assert.equal(JSON.parse(w.f.sql.prepare('SELECT payload FROM work_jobs').get().payload).noahRemote.cloud.neuron, undefined);
  assert.deepEqual(w.starts.map((s) => s.funding), [undefined, undefined], '2 つ目も、保存された仕事の払い方（無し）で送る');
  assert.equal(await w.total('fay'), 2000, '持ち主のいない取り置きは戻る');
  assert.equal(await w.total(POOL_SYSTEM.escrow), 0);
  await w.audit();
});

for (const mode of ['paused', 'together']) {
  void test(`eSIM の人・台帳 0（全部が後払いの枠）の競り合い（${mode}）: 後払いの行は 2 重にならず、消えない`, async (t) => {
    const w = await world(t);
    const scope = await ownerScopeFor('eve');
    await w.meter.ensureBase('eve', scope, w.f.time());
    for (let i = 0; i < 100; i++) await w.ledger.tankDeposit(scope, 1000, `tank-${i}`, w.f.time());
    assert.equal(await w.total('eve'), 0);
    w.method('eve', 100_000);
    // 仕事 1: 同じ入力の競り合い。仕事 2: 違う入力の競り合い。どちらも、確定の知らせを 2 回送る。
    const races = [[() => w.start(1), () => w.start(1), [202, 202]], [() => w.start(2), () => w.startWith(2, 'other input'), [202, 409]]];
    for (const [n, [first, second, expected]] of races.entries()) {
      const [a, b] = await race(w, first, second, mode);
      assert.deepEqual([a.status, b.status].sort((x, y) => x - y), expected);
      assert.deepEqual(JSON.parse(w.f.sql.prepare('SELECT payload FROM work_jobs WHERE id=?').get(id(n + 1)).payload).noahRemote.cloud.neuron, { funding: 'ledger', plan: 'esim', reserved: 0, overageMax: JOB });
      assert.equal(w.lineRows().length, n, '受付と、負けた方の戻しでは、行を書かない');
      assert.equal((await w.deliver(w.returned(n + 1, 1150))).status, 200);
      assert.equal((await w.deliver(w.returned(n + 1, 1150))).status, 200);
      assert.equal(w.lineRows().length, n + 1, '確定で 1 行。2 回目の知らせでは増えない');
    }
    const rows = w.lineRows();
    assert.equal(rows.length, 2, '仕事 1 つに 1 行');
    assert.deepEqual(rows.map((row) => JSON.parse(row.detail).neurons), [1150, 1150]);
    assert.equal(await w.total('eve'), 0);
    assert.equal(await w.total(POOL_SYSTEM.escrow), 0);
    await w.audit();
  });
}

// 確定の印（PR #343 の 2 つ目の指摘）: 1 つの仕事の確定は「使った」か「全部戻した」の、先に決まった方が勝つ。後から来た方は、台帳にも後払いにも書かない。
// 台帳の残りを: 'mixed'＝1,000（取り置き 1,000・後払いの枠 200）、'postpay'＝0（取り置き 0・全部が後払いの枠）にする。
async function drained(w, kind) {
  const scope = await ownerScopeFor('eve');
  await w.meter.ensureBase('eve', scope, w.f.time());
  for (let i = 0; i < (kind === 'mixed' ? 99 : 100); i++) await w.ledger.tankDeposit(scope, 1000, `tank-${i}`, w.f.time());
  w.method('eve', 100_000);
  return kind === 'mixed' ? 1000 : 0;
}

for (const kind of ['mixed', 'postpay']) {
  void test(`「不明」で全部戻した仕事に、遅れて結果が届いても、台帳も後払いの明細も変わらない（${kind}）`, async (t) => {
    const w = await world(t);
    const have = await drained(w, kind);
    assert.equal((await w.start(1)).status, 202);
    assert.equal(w.jobRow(1).noahRemote.cloud.neuron.reserved, have);
    w.records.delete(id(1));
    w.f.advance(10 * 60_000);
    assert.equal((await w.request({ action: 'job', jobId: id(1) })).status, 200);
    assert.equal(w.jobRow(1).noahRemote.state, 'unknown');
    assert.equal(w.jobRow(1).noahRemote.cloud.neuron.settled, 'released');
    assert.equal(await w.total('eve'), have);
    // 遅れて届いた結果（取り置きを超えて使った）。先に「全部戻した」と決まったので、何も書かない。会社が持つ。
    assert.equal((await w.deliver(w.returned(1, 1150))).status, 200);
    assert.equal((await w.deliver(w.returned(1, 1150))).status, 200);
    assert.equal(w.lineRows().length, 0, '後払いの行は書かない');
    assert.equal(await w.total('eve'), have);
    assert.equal(await w.total(POOL_SYSTEM.escrow), 0);
    assert.equal(await w.total(POOL_SYSTEM.treasury), 0);
    assert.equal(w.jobRow(1).noahRemote.state, 'unknown');
    assert.equal(w.jobRow(1).noahRemote.cloud.neuron.settled, 'released');
    await w.audit();
  });

  void test(`逆の順: 結果で確定した後に、時間切れの戻しが来ても、何も変わらない（${kind}）`, async (t) => {
    const w = await world(t);
    const have = await drained(w, kind);
    assert.equal((await w.start(1)).status, 202);
    // 見に行く要求は、仕事を「動いている」と読んだ後、実行器の返事の所で止まる。その間に結果が届いて確定する。
    const pause = w.pauseNext();
    const poll = w.request({ action: 'job', jobId: id(1) });
    await pause.reached;
    assert.equal((await w.deliver(w.returned(1, 1150))).status, 200);
    const lines = w.lineRows();
    assert.equal(lines.length, 1);
    assert.equal(w.jobRow(1).noahRemote.cloud.neuron.settled, 'used');
    const after = { eve: await w.total('eve'), treasury: await w.total(POOL_SYSTEM.treasury) };
    assert.deepEqual(after, { eve: 0, treasury: have });
    // 実行器は記録を無くし、期限も過ぎた。止まっていた要求は「不明」にしようとするが、版が変わったので書けず、全部戻さない。
    w.records.delete(id(1));
    w.f.advance(10 * 60_000);
    pause.release();
    assert.equal((await poll).status, 200);
    assert.deepEqual(w.lineRows(), lines, '行は 1 件のまま、額も変わらない');
    assert.deepEqual({ eve: await w.total('eve'), treasury: await w.total(POOL_SYSTEM.treasury) }, after);
    assert.equal(await w.total(POOL_SYSTEM.escrow), 0);
    assert.equal(w.jobRow(1).noahRemote.state, 'returned');
    await w.audit();
  });
}

// 前の直しの 3: 「失敗」「不明」に書き換えられた時だけ全部戻す。止まっている間に、ほかの呼び出しが仕事を「動いている」に進めた（版が変わった）時は戻さず、
// 動いている仕事は、ふつうに確定する。
void test('受付で断られた送り直し: 止まっている間に仕事が動き出したら、全部戻さない', async (t) => {
  const w = await world(t, { initialState: 'queued' });
  assert.equal((await w.start(1)).status, 202);
  assert.equal(w.jobRow(1).noahRemote.state, 'queued');
  const pause = w.pauseNext();
  const resend = w.start(1);
  await pause.reached;
  w.setState(1, 'running');
  assert.equal((await w.request({ action: 'job', jobId: id(1) })).status, 200);
  assert.equal(w.jobRow(1).noahRemote.state, 'running');
  w.admission(429);
  pause.release();
  assert.equal((await resend).status, 429);
  assert.equal(w.jobRow(1).noahRemote.state, 'running', '動いている仕事を「失敗」にしない');
  assert.equal(await w.total('eve'), NOAH_NEURON_MONTHLY_INCLUDED - JOB, '取り置きは戻さない');
  assert.equal(await w.total(POOL_SYSTEM.escrow), JOB);
  assert.equal((await w.deliver(w.returned(1, 300))).status, 200);
  assert.equal(await w.total('eve'), NOAH_NEURON_MONTHLY_INCLUDED - 300);
  assert.equal(await w.total(POOL_SYSTEM.treasury), 300);
  await w.audit();
});

for (const path of ['job', 'start']) {
  void test(`期限切れで「不明」にする所（${path}）: 止まっている間に仕事が動き出したら、全部戻さない`, async (t) => {
    const w = await world(t, { initialState: 'queued' });
    assert.equal((await w.start(1)).status, 202);
    const pause = w.pauseNext();
    w.f.advance(10 * 60_000);
    // job: 見に行く要求。start: 期限を過ぎた送り直し（実行器の記録を読んでから「不明」にする）。どちらも実行器の返事の所で止まる。
    const late = path === 'job' ? w.request({ action: 'job', jobId: id(1) }) : w.start(1);
    await pause.reached;
    w.setState(1, 'running');
    assert.equal((await w.request({ action: 'job', jobId: id(1) })).status, 200);
    assert.equal(w.jobRow(1).noahRemote.state, 'running');
    w.records.delete(id(1));
    pause.release();
    assert.equal((await late).status, 200);
    assert.equal(w.jobRow(1).noahRemote.state, 'running', '動いている仕事を「不明」にしない');
    assert.equal(await w.total('eve'), NOAH_NEURON_MONTHLY_INCLUDED - JOB, '取り置きは戻さない');
    assert.equal(await w.total(POOL_SYSTEM.escrow), JOB);
    assert.equal((await w.deliver(w.returned(1, 300))).status, 200);
    assert.equal(await w.total('eve'), NOAH_NEURON_MONTHLY_INCLUDED - 300);
    assert.equal(await w.total(POOL_SYSTEM.treasury), 300);
    await w.audit();
  });
}
