// Eve が、本人の頼みを本当に作る番（lib/eve-need-builder.ts。W-eve-need-resolution-2・8）。
// 表は本物の migration（drizzle）、作る口・クラウドの口・頼みの口も本物。外への通信（作るモデルと、クラウドの RPC）だけを偽物にする。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { EVE_NEED_LEASE_MS, EVE_NEED_MAX_ATTEMPTS, eveNeedBuilderTick, eveNeedCompose, eveNeedDeskFrom, eveNeedHalt, eveNeedPersonalPlan } from '../lib/eve-need-builder.ts';
import { EVE_NEED_DAILY_BUILDS } from '../lib/eve-need-birth.ts';
import { EVE_NEED_FAIL_TEXT } from '../lib/eve-need-offer.ts';
import { createEveNeedRequestsApi } from '../lib/eve-need-requests.ts';
import { eveNeedSpec } from '../lib/eve-need-spec.ts';
import { EVE_NEED_SHELF_PREFIX } from '../lib/eve-need-types.ts';
import { EVE_BUILD_INSTRUCTIONS_LIMIT } from '../lib/eve-personal-build.ts';
import { jevTrialNeeds } from '../lib/jev-trial.ts';
import { NOAH_CLOUD_ALL_OUT_TEXT, NOAH_CLOUD_MODEL, NOAH_CLOUD_PROFILES, NOAH_EVE_HERMES_PROJECT } from '../lib/noah-cloud-contract.ts';
import { NoahAgentError } from '../lib/noah-agent-upload.ts';
import { NOAH_PAIN_KINDS, NOAH_PAIN_STAGES } from '../lib/noah-need-concepts.ts';
import { personalAgents } from '../lib/noah-personal-agents.ts';
import { ownerScopeFor, OWNER_SCOPE_HEADER } from '../lib/owner-intent.ts';
import { loadRouteFixture } from './helpers/load-route-fixture.mjs';
import { fixture } from './fixtures/noah/intake.mjs';

const read = (name) => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
const MIGRATION = read('drizzle/0103_eve_need_builds.sql');
const LIMITS = /CREATE TABLE IF NOT EXISTS `rockstar_account_rate_limits` \([^;]+\);/.exec(read('drizzle/0028_rockstar_accounts.sql'))[0];
const MINUTE = 60_000, DAY = 86_400_000, SECRET = '山田花子の秘密の一文';
const FRAME = { kind: 'forget', stage: 'keep', domain: null, period: null, bucket: null };
const entry = { cloudProfile: 'hermes', card: { id: NOAH_EVE_HERMES_PROJECT, feedbackId: NOAH_EVE_HERMES_PROJECT, href: 'https://github.com/NousResearch/hermes-agent', name: 'Hermes', sources: [] }, families: [] };
const GOOD = '期日\n1 月 10 日\n次にする事\n書類を出す\nできた物\n一覧\n';

/** R2 のまね。書く時の条件（onlyIf）を守る。 */
function memoryBucket() {
  const files = new Map();
  let etag = 0;
  return {
    files,
    async get(key) { const file = files.get(key); await Promise.resolve(); return file ? { etag: file.etag, text: async () => file.value } : null; },
    async put(key, value, { onlyIf }) {
      const file = files.get(key);
      if (onlyIf.etagDoesNotMatch ? file : file?.etag !== onlyIf.etagMatches) return null;
      files.set(key, { value, etag: String(etag += 1) });
      return { ok: true };
    },
  };
}

function world(t, { open = true } = {}) {
  const f = fixture(t), bucket = memoryBucket();
  f.sql.exec(MIGRATION); f.sql.exec(LIMITS);
  const w = {
    f, bucket, builds: [], starts: [], notified: [], confirmed: [], text: () => GOOD,
    build: (input) => Response.json({ id: input.id, model: NOAH_CLOUD_MODEL, instructions: `手順: ${input.plan.name}`, selection: 'measured' }),
    rpc: null, authorize: async () => {},
    config: { BUCKET: bucket, NOAH_CLOUD_URL: 'https://noah-free-cloud-agents.example.workers.dev', NOAH_CLOUD_KEY: 'k'.repeat(40), ...(open ? { EVE_NEED_BUILDER: 'true' } : {}) },
  };
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(url, `${w.config.NOAH_CLOUD_URL}/rpc`, '作るモデルの受付のほかへ、通信しない');
    const input = JSON.parse(init.body);
    assert.equal(input.action, 'eve-build');
    w.builds.push(input);
    return w.build(input);
  });
  const connections = new Map(), jobs = new Map();
  w.base = {
    db: f.db, now: f.time, receiptKey: 'k'.repeat(40), freeRuntime: true, profiles: undefined, directory: async () => [entry],
    authenticate: async () => { throw Error('本人の名義は、番が渡す'); },
    authorize: async (...args) => { w.confirmed.push(args[4]); await w.authorize(...args); },
    runtime: async (input) => {
      const special = w.rpc?.(input);
      if (special) return special;
      if (input.action === 'status') return Response.json({ connection: connections.get(input.project) ?? null });
      if (input.action === 'connect') { connections.set(input.project, { id: input.id, state: 'connected' }); return Response.json({ connection: connections.get(input.project) }, { status: 202 }); }
      if (input.action === 'start') {
        w.starts.push(input);
        const { profile, purpose, model, jobId } = input, { sha256: distribution, version } = NOAH_CLOUD_PROFILES.hermes;
        jobs.set(jobId, { id: jobId, profile, purpose, model, distribution, version, mode: 'run', state: 'returned', calls: 1, result: { text: w.text(input), files: [], exitCode: 0, calls: 1, operationCount: 0 } });
        return Response.json({ ...jobs.get(jobId), state: 'running', result: undefined });
      }
      return jobs.has(input.jobId) ? Response.json(jobs.get(input.jobId)) : Response.json({ error: 'not_found' }, { status: 404 });
    },
  };
  w.sources = { cloud: () => w.base, notify: async (...args) => { w.notified.push(args); } };
  w.tick = () => eveNeedBuilderTick(w.config, w.sources);
  /** 毎分の合図を、続けて何回か。until が真になったら止める。 */
  w.run = async (turns = 30, until = () => false) => { for (let n = 0; n < turns && !until(); n += 1) { await w.tick(); f.advance(MINUTE); } };
  w.call = async (owner, body) => {
    const api = createEveNeedRequestsApi({ authenticate: async () => owner, bucket, now: f.time, builder: eveNeedDeskFrom(w.config, () => f.db, f.time) });
    const response = await api(new Request('https://avoado.si/api/eve/need-requests', { method: body ? 'POST' : 'GET', ...(body ? { body: JSON.stringify(body) } : {}),
      headers: { Origin: 'https://avoado.si', 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: await ownerScopeFor(owner) } }));
    return { status: response.status, body: await response.json() };
  };
  w.ask = async (owner, extra = {}) => {
    const reply = await w.call(owner, { signature: ['書類', '期日'], brief: '書類の期日を忘れる', sensitive: false, frame: FRAME, ...extra });
    assert.equal(reply.status, 200); return reply.body;
  };
  w.view = async (owner) => (await w.call(owner)).body.builds;
  w.rows = () => f.sql.prepare('SELECT * FROM eve_need_builds ORDER BY created_at, id').all();
  w.agents = (owner) => personalAgents(f.db).list(owner);
  w.cells = () => [...bucket.files.keys()].filter((key) => key.startsWith(`${EVE_NEED_SHELF_PREFIX}cells/`));
  w.cellBuilds = () => w.builds.filter((input) => / × /u.test(input.plan.name));
  return w;
}
const settled = (w) => () => w.rows().every((row) => ['offered', 'failed'].includes(row.state));

void test('migration は、2 回流しても定義が変わらない。2 つの置き場は同じ中身', () => {
  const sql = new DatabaseSync(':memory:'), shape = () => sql.prepare('SELECT type, name, sql FROM sqlite_master ORDER BY name').all();
  sql.exec(MIGRATION); const once = shape(); sql.exec(MIGRATION);
  assert.deepEqual(shape(), once); sql.close();
  assert.equal(read('drizzle-main/0103_eve_need_builds.sql'), MIGRATION);
  assert.doesNotMatch(MIGRATION.replace(/^--.*$/gmu, ''), /\b(?:DROP|DELETE|UPDATE|ALTER|INSERT)\b/iu);
});

void test('どの種類・段階の設計も、自分用 Agent の形になり、Jev が読める合格条件を持つ', () => {
  for (const kind of [null, ...NOAH_PAIN_KINDS]) for (const stage of [null, ...NOAH_PAIN_STAGES]) for (const period of [null, 'daily']) for (const brief of [null, 'あ'.repeat(200)]) {
    const plan = eveNeedPersonalPlan(eveNeedSpec({ mode: brief ? 'personal' : 'shared', coarse: { kind, stage, domain: 'health', period, bucket: null }, signature: Array(8).fill('あ'.repeat(24)), brief }), brief);
    assert.ok(plan, `${kind} ${stage}`);
    assert.equal(jevTrialNeeds(plan.acceptance)?.length, 3, plan.acceptance);
  }
  const part = (n) => ({ schema: 'eve-need-cell/1', key: 'make:any', does: `部品${n}`, accept: '一覧が返る', instructions: Array(30).fill('長い手順の 1 行。'.repeat(3)).join('\n') });
  const text = eveNeedCompose([1, 2, 3, 4].map(part));
  assert.ok(text.length <= EVE_BUILD_INSTRUCTIONS_LIMIT);
  for (const n of [1, 2, 3, 4]) assert.match(text, new RegExp(`${n}\\. 部品${n}`, 'u'));
});

void test('頼むと、作って・試して・Jev に通った物だけが、本人に届く。使う・消えたと答えられる', async (t) => {
  const w = world(t);
  assert.deepEqual((await w.ask('a')).builds.map((view) => [view.state, view.text, view.agentId]), [['queued', '順番を待っています。', null]]);
  await w.run(30, settled(w));
  const [view] = await w.view('a'), [agent] = await w.agents('a');
  assert.equal(view.state, 'offered'); assert.match(view.text, /試しに作っておきました。使う？/u);
  assert.equal(view.agentId, agent.id); assert.equal(agent.noahAutomation.value.trial, 'passed');
  assert.ok(w.starts.length > 0);
  assert.deepEqual(w.notified, [['a', `eve-need:${view.id}`]], '知らせは 1 回で、中身を持たない');
  assert.ok(w.confirmed.length > 0 && w.confirmed.every((value) => value === false), '本人がいない所で、確認した事にしない');
  // 試しの 1 回ごとの知らせは、もう送った印にしてある。
  for (const start of w.starts) assert.equal(w.f.sql.prepare("SELECT COUNT(*) AS n FROM work_jobs WHERE json_extract(payload,'$.noahAutomation.value.source')=? AND json_extract(payload,'$.noahAutomation.value.done')=1").get(start.jobId).n, 1);
  assert.equal((await w.call('a', { id: view.id, action: 'solved' })).status, 409, '使う前に「消えた」とは答えられない');
  assert.equal((await w.call('a', { id: view.id, action: 'accept' })).status, 200);
  assert.equal((await w.call('a', { id: view.id, action: 'accept' })).status, 409);
  const done = await w.call('a', { id: view.id, action: 'solved' });
  assert.equal(done.body.builds[0].solved, true);
});

void test('いらないと答えた物は、一覧から消え、Agent も残らない', async (t) => {
  const w = world(t);
  await w.ask('a'); await w.run(30, settled(w));
  const [view] = await w.view('a');
  assert.deepEqual((await w.call('a', { id: view.id, action: 'decline' })).body.builds, []);
  assert.deepEqual(await w.agents('a'), []);
});

void test('同じ人が同じ頼みを 10 回送っても、行も Agent も 1 つ（受入 4）', async (t) => {
  const w = world(t);
  await Promise.all(Array.from({ length: 5 }, () => w.ask('a')));
  await w.run(4);
  for (let n = 0; n < 3; n += 1) await w.ask('a');
  await w.run(30, settled(w));
  for (let n = 0; n < 2; n += 1) await w.ask('a');
  await w.run(10);
  // 次の日に送っても、差し出したままの物があれば足さない。
  w.f.advance(DAY); await w.ask('a'); await w.run(10);
  assert.equal(w.rows().length, 1); assert.equal((await w.agents('a')).length, 1); assert.equal(w.notified.length, 1);
});

void test('途中で止まった番は、期限の前は誰も取れず、期限の後に 1 回だけ続きから始まる', async (t) => {
  const w = world(t);
  let release;
  await w.ask('a'); await w.ask('b', { signature: ['別の事'], brief: '別の事' });
  w.build = () => new Promise((resolve) => { release = () => resolve(Response.json({ error: 'late' }, { status: 502 })); });
  const dead = w.tick();
  while (!release) await new Promise((resolve) => setImmediate(resolve));
  w.build = (input) => Response.json({ id: input.id, model: NOAH_CLOUD_MODEL, instructions: '手順', selection: 'measured' });
  const held = w.rows().find((row) => row.state === 'building');
  w.f.advance(EVE_NEED_LEASE_MS - 1);
  await Promise.all([w.tick(), w.tick(), w.tick()]);
  assert.equal(w.builds.length, 1, '期限の前は、ほかの行の作る番も始まらない');
  assert.deepEqual(w.rows().find((row) => row.id === held.id), held);
  w.f.advance(1);
  await Promise.all([w.tick(), w.tick(), w.tick()]);
  assert.equal(w.rows().find((row) => row.id === held.id).attempts, 1, '取れたのは 1 つだけ');
  // 止まっていた番が後から戻って来ても、次の番が書いた物を変えない。
  const before = w.rows(); release(); await dead; assert.deepEqual(w.rows(), before);
  await w.run(60, settled(w));
  assert.deepEqual(w.rows().map((row) => row.state), ['offered', 'offered']);
  for (const owner of ['a', 'b']) assert.equal((await w.agents(owner)).length, 1);
});

/** ほかの番が進み終わるまで、少し待つ（止めてある番は、待たない）。 */
const settle = () => new Promise((resolve) => { setTimeout(resolve, 60); });

void test('試す番も、同時に 3 つの合図が来て取れるのは 1 つだけ。期限の前は、次の合図も取れない', async (t) => {
  const w = world(t), calls = [];
  let release;
  await w.ask('a'); await w.run(30, () => w.rows()[0].state === 'trial');
  assert.equal(w.rows()[0].state, 'trial');
  const gate = new Promise((resolve) => { release = resolve; }), runtime = w.base.runtime;
  w.base.runtime = async (input) => { calls.push(input.action); await gate; return runtime(input); };
  const turns = [w.tick(), w.tick(), w.tick()];
  await settle();
  assert.equal(calls.length, 1, 'クラウドを呼んだのは、番を取れた 1 つだけ');
  w.f.advance(EVE_NEED_LEASE_MS - 1);
  turns.push(w.tick(), w.tick(), w.tick());
  await settle();
  assert.equal(calls.length, 1, '期限の前は、次の合図も取れない');
  release(); await Promise.all(turns);
  await w.run(30, settled(w));
  assert.equal(w.rows()[0].state, 'offered'); assert.equal(w.notified.length, 1);
});

void test('次の番が取り直して作っている間に、止まっていた番が結果を書きに戻っても、行は変わらない', async (t) => {
  for (const late of [() => Response.json({ error: 'late' }, { status: 502 }), () => Response.json({ error: 'bad' }, { status: 422 }), (input) => Response.json({ id: input.id, model: NOAH_CLOUD_MODEL, instructions: '遅れた手順', selection: 'measured' })]) {
    const w = world(t), build = w.build, held = [];
    w.build = (input) => new Promise((resolve) => { held.push((reply) => resolve(reply(input))); });
    await w.ask('a');
    const old = w.tick(); await settle();
    w.f.advance(EVE_NEED_LEASE_MS);
    const next = w.tick(); await settle();
    assert.equal(held.length, 2, '次の番も、作っている途中');
    const before = w.rows();
    assert.deepEqual([before[0].state, before[0].attempts], ['building', 1]);
    held[0](late); await old;
    assert.deepEqual(w.rows(), before);
    w.build = build; held[1](build); await next;
    await w.run(60, settled(w));
    assert.equal(w.rows()[0].state, 'offered'); assert.equal((await w.agents('a')).length, 1);
    t.mock.restoreAll();
  }
});

void test('待ちが 40 件を超えて、毎日新しい頼みが来ても、古い頼みから順に届く', async (t) => {
  const w = world(t), asked = [];
  const askMany = async (count) => { for (let n = 0; n < count; n += 1) { const owner = `p${asked.length}`; asked.push(owner); await w.ask(owner, { signature: [`負${owner}`], brief: `負${owner}` }); w.f.advance(1000); } };
  const quiet = () => w.rows().every((row) => ['offered', 'failed'].includes(row.state) || (row.state === 'queued' && row.lease_until > w.f.time()));
  await askMany(60);
  for (let day = 0; day < 4; day += 1) {
    if (day) { w.f.advance(DAY); await askMany(20); }
    await w.run(400, quiet); assert.ok(quiet());
  }
  const arrived = w.notified.map(([owner]) => owner);
  assert.ok(arrived.length >= 60);
  assert.deepEqual(arrived, asked.slice(0, arrived.length));
});

void test('いらないと答えた日・失敗した日にもう一度頼むと、明日と返る。次の日は、また列に入る', async (t) => {
  for (const end of ['decline', 'fail']) {
    const w = world(t);
    if (end === 'fail') w.text = () => 'だめ';
    assert.equal(Object.hasOwn(await w.ask('a'), 'tomorrow'), false);
    assert.equal(Object.hasOwn(await w.ask('a'), 'tomorrow'), false, 'もう待っている頼みは、明日と言わない');
    await w.run(60, settled(w));
    if (end === 'decline') {
      assert.equal(Object.hasOwn(await w.ask('a'), 'tomorrow'), false, '差し出し中の頼みは、明日と言わない');
      await w.call('a', { id: (await w.view('a'))[0].id, action: 'decline' });
    }
    assert.equal((await w.ask('a')).tomorrow, true); assert.equal(w.rows().length, 1);
    w.f.advance(DAY);
    assert.equal(Object.hasOwn(await w.ask('a'), 'tomorrow'), false);
    assert.deepEqual(w.rows().map((row) => row.state), [end === 'fail' ? 'failed' : 'declined', 'queued']);
    t.mock.restoreAll();
  }
});

void test('3 回止まったら、理由を出して終わる', async (t) => {
  const w = world(t);
  await w.ask('a');
  w.f.sql.prepare("UPDATE eve_need_builds SET state='building', attempts=?, lease_until=?").run(EVE_NEED_MAX_ATTEMPTS - 1, w.f.time());
  await w.tick();
  assert.deepEqual((await w.view('a')).map((view) => [view.state, view.text]), [['failed', EVE_NEED_FAIL_TEXT.stopped]]);
});

void test('Jev の試験に落ちた物は、一度も差し出されない。3 回で failed になり、理由が出る（受入 5）', async (t) => {
  for (const text of ['見出しの無い文章', '「期日」と「次にする事」は作れません', '']) {
    const w = world(t); w.text = () => text;
    await w.ask('a');
    const seen = new Set();
    await w.run(60, () => { for (const row of w.rows()) seen.add(row.state); return settled(w)(); });
    assert.equal(seen.has('offered'), false);
    assert.deepEqual((await w.view('a')).map((view) => [view.state, view.text, view.agentId]), [['failed', EVE_NEED_FAIL_TEXT.trial, null]]);
    assert.equal(w.rows()[0].attempts, EVE_NEED_MAX_ATTEMPTS); assert.equal(w.starts.length, EVE_NEED_MAX_ATTEMPTS);
    assert.deepEqual(await w.agents('a'), []); assert.deepEqual(w.notified, []);
    t.mock.restoreAll();
  }
});

void test('1 回目に落ちても、手順を書き直して通れば届く', async (t) => {
  const w = world(t); w.text = () => (w.starts.length > 1 ? GOOD : 'だめ');
  await w.ask('a'); await w.run(60, settled(w));
  assert.equal(w.rows()[0].state, 'offered'); assert.equal(w.rows()[0].attempts, 1);
  assert.equal(w.builds.filter((input) => input.plan.name.endsWith('係')).length, 1);
});

void test('ほかの人の頼みと様子は見えず、答えられもしない', async (t) => {
  const w = world(t);
  await w.ask('a', { brief: SECRET }); await w.run(30, settled(w));
  const [view] = await w.view('a');
  const other = await w.call('b');
  assert.deepEqual([other.body.builds, other.body.requests], [[], []]);
  for (const action of ['accept', 'decline', 'solved']) assert.equal((await w.call('b', { id: view.id, action })).status, 409);
  assert.equal(w.rows()[0].state, 'offered'); assert.deepEqual(await w.agents('b'), []);
});

void test('1 日の枠を超えた物は「明日の順番」になり、次の日に続きが作られる。何も返らない頼みは無い（受入 3）', async (t) => {
  const w = world(t), owners = Array.from({ length: EVE_NEED_DAILY_BUILDS + 4 }, (_, n) => `p${n}`);
  for (const [n, owner] of owners.entries()) await w.ask(owner, { signature: [`負${n}`], brief: `負${n}` });
  // その日のうちに、枠を使い切って、始まった物が終わるまで。
  await w.run(400, () => w.rows().every((row) => ['offered', 'failed'].includes(row.state) || (row.state === 'queued' && row.lease_until > w.f.time())));
  const texts = [];
  for (const owner of owners) { const views = await w.view(owner); assert.equal(views.length, 1); texts.push(views[0].state === 'offered' ? '届いた' : views[0].text); }
  assert.deepEqual([...new Set(texts)].sort((a, b) => a.localeCompare(b)), ['届いた', '明日の順番です。'].sort((a, b) => a.localeCompare(b)));
  const cells = w.cellBuilds().length;
  assert.equal(texts.filter((text) => text === '届いた').length, EVE_NEED_DAILY_BUILDS - cells, 'マスの部品も、同じ枠の中で数える');
  assert.ok(w.rows().every((row) => row.attempts === 0), '枠の都合は、失敗に数えない');
  w.f.advance(DAY);
  await w.run(200, settled(w));
  for (const owner of owners) assert.equal((await w.view(owner))[0].state, 'offered');
});

void test('同じマスを要る 2 人の頼みで、部品は 1 つしか作られない。もうある部品は、作らずに使う（受入 7）', async (t) => {
  const w = world(t);
  await w.ask('a', { signature: ['書類'] }); await w.ask('b', { signature: ['薬'], brief: '薬を忘れる' });
  while (!settled(w)()) { await Promise.all([w.tick(), w.tick()]); w.f.advance(MINUTE); }
  const names = w.cellBuilds().map((input) => input.plan.name);
  assert.ok(names.length > 0); assert.equal(new Set(names).size, names.length); assert.equal(w.cells().length, names.length);
  assert.equal(w.builds.length, names.length, '部品をつないで組むので、本人の Agent のためにモデルを呼ばない');
  await w.ask('c', { signature: ['傘'], brief: '傘を忘れる' }); await w.run(40, settled(w));
  assert.equal(w.builds.length, names.length);
  assert.match((await w.agents('c'))[0].noahAutomation.value.build.instructions, /^1\. /u);
});

void test('消えたと答えた型は、3 人目からの頼みで、作らず・試さずに届く。本人の 1 文は、表・型・部品に入らない', async (t) => {
  const w = world(t);
  await w.ask('a', { signature: ['秘密甲'], brief: SECRET }); await w.run(40, settled(w));
  const [view] = await w.view('a');
  await w.call('a', { id: view.id, action: 'accept' }); await w.call('a', { id: view.id, action: 'solved' });
  await w.ask('b', { signature: ['秘密乙'], brief: `${SECRET}2` }); await w.run(40, () => w.rows().every((row) => row.state !== 'queued' && row.state !== 'building' && row.state !== 'trial'));
  assert.equal(w.rows()[1].via, 'built', '3 人に満たない間は、型を出さない');
  const before = [w.builds.length, w.starts.length];
  await w.ask('c', { signature: ['秘密丙'], brief: `${SECRET}3` }); await w.tick();
  assert.deepEqual([w.rows()[2].state, w.rows()[2].via], ['offered', 'type']); assert.deepEqual([w.builds.length, w.starts.length], before);
  const shelf = [...w.bucket.files].filter(([key]) => key.startsWith(EVE_NEED_SHELF_PREFIX));
  assert.ok(shelf.some(([key]) => key.includes('/types/')));
  const limits = w.f.sql.prepare('SELECT * FROM rockstar_account_rate_limits').all();
  for (const kept of [w.rows(), shelf.map(([key, file]) => [key, file.value]), limits, w.notified, w.cellBuilds()]) assert.doesNotMatch(JSON.stringify(kept), /秘密|山田/u);
});

void test('部品をつないだ組み方が試験に落ち、書き直した手順で通った物は、型にしない。次の人にも、試してから届く', async (t) => {
  const w = world(t), composed = (agent) => agent.noahAutomation.value.build.instructions.startsWith('1. ');
  // 部品をつないだ組み方は、誰の分でも落ちる。書き直した手順だけが通る。
  w.text = () => (w.rows().find((row) => row.state === 'trial').attempts ? GOOD : 'だめ');
  for (const [n, owner] of ['a', 'b', 'c'].entries()) {
    const before = w.starts.length;
    await w.ask(owner, { signature: [`別${owner}`], brief: `別${owner}` });
    await w.run(60, settled(w));
    const row = w.rows()[n];
    assert.deepEqual([row.state, row.via, row.attempts], ['offered', 'built', 1]);
    assert.ok(w.starts.length > before + 1, '試しを通る道に戻る');
    assert.deepEqual((await w.agents(owner)).map(composed), [false], 'Jev に落ちた組み方は、差し出されない');
    await w.call(owner, { id: row.id, action: 'accept' });
    assert.equal((await w.call(owner, { id: row.id, action: 'solved' })).body.builds[0].solved, true);
  }
  assert.equal([...w.bucket.files.keys()].some((key) => key.startsWith(`${EVE_NEED_SHELF_PREFIX}types/`)), false);
});

void test('クラウドが止まっている時（5xx・例外）は、失敗に数えずに待ち、戻ったら続きから進む', async (t) => {
  for (const down of [() => Response.json({ error: 'down' }, { status: 503 }), () => { throw Error('network'); }]) {
    const w = world(t), build = w.build;
    w.build = down; await w.ask('a'); await w.run(60);
    assert.deepEqual(w.rows().map((row) => [row.state, row.attempts]), [['queued', 0]]); assert.ok(w.builds.length <= 7, '10 分おきにだけ試す');
    assert.deepEqual(w.f.sql.prepare("SELECT * FROM rockstar_account_rate_limits WHERE request_key='eve-one-tap-all'").all(), [], '作れなかった分は、枠に数えない');
    w.build = build; w.rpc = down; await w.run(60);
    assert.deepEqual(w.rows().map((row) => [row.state, row.attempts]), [['trial', 0]]);
    // 受け付けた後で、結果を取りに行けなくなった時も同じ。
    w.rpc = (input) => (input.action === 'job' ? down() : null); await w.run(60);
    assert.deepEqual(w.rows().map((row) => [row.state, row.attempts]), [['trial', 0]]);
    w.rpc = null; await w.run(60, settled(w));
    assert.equal(w.rows()[0].state, 'offered');
    t.mock.restoreAll();
  }
});

void test('断りの読み方: 待つ物・すぐ終わる物・1 回の失敗に数える物', () => {
  const at = Date.UTC(2026, 11, 25, 3), midnight = Date.UTC(2026, 11, 26);
  assert.deepEqual(eveNeedHalt(429, NOAH_CLOUD_ALL_OUT_TEXT, at), { kind: 'wait', until: midnight, everyone: true });
  for (const status of [0, 429, 500, 503, 504]) assert.equal(eveNeedHalt(status, 'x', at).kind, 'wait');
  assert.deepEqual(eveNeedHalt(403, 'x', at), { kind: 'fail', reason: 'authorize' });
  assert.equal(eveNeedHalt(502, 'ビルドの結果を確認できませんでした。', at).kind, 'again');
  assert.equal(eveNeedHalt(422, 'x', at).kind, 'again');
});

void test('「毎回確認する」にしている人の分は、確認した事にせず、理由を出して止める', async (t) => {
  const w = world(t);
  w.authorize = async (_owner, _target, _action, _digest, confirmed) => { if (!confirmed) throw new NoahAgentError('この操作は毎回の確認が必要です。内容を確認して実行してください。', 409); };
  await w.ask('a'); await w.run(20, settled(w));
  assert.deepEqual((await w.view('a')).map((view) => view.text), [EVE_NEED_FAIL_TEXT.authorize]);
  assert.equal(w.starts.length, 0); assert.deepEqual(await w.agents('a'), []);
});

void test('千人が同時に頼み、合図が重なっても、消えた頼みも二重の物も無い（受入 9）', async (t) => {
  const w = world(t), owners = Array.from({ length: 1000 }, (_, n) => `p${n}`);
  await Promise.all(owners.flatMap((owner, n) => {
    const own = { signature: [`負${n}`], brief: `負${n}` };
    return [w.ask(owner, own), ...(n % 10 ? [] : [w.ask(owner, own)]), ...(n % 50 ? [] : [w.tick()])];
  }));
  assert.equal(w.rows().length, 1000); assert.equal(new Set(w.rows().map((row) => row.owner_id)).size, 1000);
  const quiet = () => w.rows().every((row) => ['offered', 'failed'].includes(row.state) || (row.state === 'queued' && row.lease_until > w.f.time()));
  for (let n = 0; n < 400 && !quiet(); n += 1) { await Promise.all([w.tick(), w.tick(), w.tick()]); w.f.advance(MINUTE); }
  assert.ok(quiet());
  const rows = w.rows(), offered = rows.filter((row) => row.state === 'offered');
  assert.equal(rows.length, 1000); assert.equal(offered.length, EVE_NEED_DAILY_BUILDS - w.cellBuilds().length);
  const views = await Promise.all(owners.map((owner) => w.view(owner)));
  assert.ok(views.every((list) => list.length === 1 && (list[0].state === 'offered' || list[0].text === '明日の順番です。')));
  const made = w.f.sql.prepare("SELECT user_id, COUNT(*) AS n FROM work_jobs WHERE json_extract(payload,'$.noahAutomation.kind')='personal-agent' GROUP BY user_id").all();
  assert.equal(made.length, offered.length); assert.ok(made.every((row) => row.n === 1));
  assert.equal(new Set(w.cellBuilds().map((input) => input.plan.name)).size, w.cellBuilds().length);
});

void test('順番待ちが 30 日を超えても、様子は見え続ける', async (t) => {
  const w = world(t); await w.ask('a'); w.f.advance(31 * DAY);
  assert.equal((await w.view('a')).length, 1);
  await w.run(40, settled(w)); assert.equal(w.rows()[0].state, 'offered');
});

void test('設定が閉じている時は、合図も口も今までと同じ。D1 に触らない', async (t) => {
  for (const value of [undefined, '', 'false', '1', 'TRUE']) {
    const w = world(t); w.config.EVE_NEED_BUILDER = value;
    w.sources.cloud = () => { throw Error('閉じている時は、組み立てない'); };
    assert.equal(eveNeedDeskFrom(w.config, () => { throw Error('D1 に触った'); }), null);
    const reply = await w.ask('a');
    assert.deepEqual(Object.keys(reply).sort(), ['ownerScope', 'recorded', 'requests']);
    assert.deepEqual(Object.keys((await w.call('a')).body).sort(), ['ownerScope', 'requests']);
    w.f.queries.length = 0;
    assert.deepEqual(await w.tick(), { step: 'closed' });
    assert.deepEqual([w.f.queries, w.rows(), w.builds], [[], [], []]);
    t.mock.restoreAll();
  }
  const paid = world(t); paid.base.freeRuntime = false; await paid.ask('a');
  assert.deepEqual(await paid.tick(), { step: 'closed' }, '無料のクラウドでない時は、進めない');
  assert.doesNotMatch(read('wrangler.local.jsonc'), /EVE_NEED_BUILDER/u);
});

void test('毎分の合図の口: 作る番が失敗しても、返事の形とほかの処理は変わらない', async () => {
  const service = (name) => () => ({ tick: async () => name }), route = async (tick, env = {}) => {
    const deps = new Map([
      ['cloudflare:workers', { env }], ['@/lib/eve-revenue-server', { tickRevenue: async () => null }], ['@/lib/noah-automation-auth', { automationWakeAuthorized: async () => true }],
      ['@/lib/noah-hands-device-server', { sweepNoahHandDispatches: async () => null }], ['@/lib/noah-port-day-server', { noahPortDayNotices: service('port') }],
      ['@/lib/noah-push-server', { noahPushService: service('push') }], ['@/lib/noah-cloud-server', { noahScheduleService: service('schedule'), noahCloudDependencies: () => { throw Error('閉'); } }],
      ['@/lib/noah-sns-server', { noahSnsService: service('sns') }], ['@/lib/noah-standing-server', { noahStandingService: service('standing') }], ['@/lib/noah-trust-server', { noahTrustService: service('trust') }],
      ['@/lib/noah-bunshin-server', { noahBunshinService: service('bunshin') }], ['@/lib/noah-x-likes-server', { noahXLikesService: service('likes') }], ['@/lib/eve-need-builder', { eveNeedBuilderTick: tick }],
    ]);
    const response = await loadRouteFixture(new URL('../app/api/noah/automation/tick/route.ts', import.meta.url), deps).POST(new Request('https://avoado.si/api/noah/automation/tick', { method: 'POST' }));
    return [response.status, await response.json()];
  };
  const same = [200, { schedules: 'schedule', notifications: 'push', sns: 'sns', xLikes: 'likes', standing: 'standing' }];
  assert.deepEqual(await route(eveNeedBuilderTick), same);
  assert.deepEqual(await route(async () => { throw Error('だめ'); }), same);
  assert.deepEqual(await route(eveNeedBuilderTick, { EVE_NEED_BUILDER: 'true', BUCKET: memoryBucket() }), same);
});
