// Eve が、本人の頼みを本当に作る番（lib/eve-need-builder.ts。W-eve-need-resolution-2・8）。
// 表は本物の migration（drizzle）、作る口・クラウドの口・頼みの口も本物。外への通信（作るモデルと、クラウドの RPC）だけを偽物にする。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { EVE_NEED_LEASE_MS, EVE_NEED_MAX_ATTEMPTS, eveNeedBuilderTick, eveNeedCompose, eveNeedDeskFrom, eveNeedHalt, eveNeedPersonalPlan } from '../lib/eve-need-builder.ts';
import { EVE_NEED_DAILY_BUILDS } from '../lib/eve-need-birth.ts';
import { EVE_NEED_FAIL_TEXT } from '../lib/eve-need-offer.ts';
import { createEveNeedRequestsApi, EVE_NEED_REQUEST_KEY, eveNeedPerson, eveNeedRequestFile } from '../lib/eve-need-requests.ts';
import { eveNeedSpec } from '../lib/eve-need-spec.ts';
import { createEveNeedShelf, EVE_NEED_SHELF_PREFIX, eveNeedOperatorType } from '../lib/eve-need-types.ts';
import { eveOneTapTrialInput } from '../lib/eve-one-tap.ts';
import { createEveTrialRetryApi } from '../lib/eve-trial-retry.ts';
import { EVE_RETRIAL_PATH } from '../lib/eve-trial-retry-run.ts';
import { EVE_BUILD_INSTRUCTIONS_LIMIT } from '../lib/eve-personal-build.ts';
import { jevTrialNeeds } from '../lib/jev-trial.ts';
import { createNoahBrowserSessions, NOAH_BROWSER_SESSION_SECONDS } from '../lib/noah-browser-session.ts';
import { NOAH_BROWSER_DAILY } from '../lib/noah-browser-quota.ts';
import { createNoahCloudApi } from '../lib/noah-cloud-api.ts';
import { NOAH_CLOUD_ALL_OUT_TEXT, NOAH_CLOUD_MODEL, NOAH_CLOUD_PROFILES, NOAH_EVE_HERMES_PROJECT, NOAH_PERSONAL_TEXT_PURPOSE } from '../lib/noah-cloud-contract.ts';
import { createNoahMakeAdoptApi } from '../lib/noah-make-adopt-api.ts';
import { createNoahMakeCandidatesApi } from '../lib/noah-make-candidates-api.ts';
import { NOAH_MAKE_ADOPT_PATH, NOAH_MAKE_READY_MIN_TYPES, NOAH_MAKE_TYPES_PATH, noahMakeEvidence } from '../lib/noah-make-candidates.ts';
import { noahMakeSearchAnswer } from '../lib/noah-make-on-miss.ts';
import { createNoahMakeCatalog, NOAH_MAKE_CATALOG_KEY } from '../lib/noah-make-catalog.ts';
import { NoahAgentError } from '../lib/noah-agent-upload.ts';
import { NOAH_PAIN_KINDS, NOAH_PAIN_STAGES } from '../lib/noah-need-concepts.ts';
import { createNoahPersonalAgentsApi, PERSONAL_AGENT_CAP, personalAgents } from '../lib/noah-personal-agents.ts';
import { ownerScopeFor, OWNER_SCOPE_HEADER } from '../lib/owner-intent.ts';
import { loadRouteFixture } from './helpers/load-route-fixture.mjs';
import { fixture } from './fixtures/noah/intake.mjs';

const read = (name) => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
const MIGRATION = read('drizzle/0111_eve_need_builds.sql');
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
    rpc: null, authorize: async () => {}, deskDb: f.db,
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
  w.call = async (owner, body, query = '') => {
    const api = createEveNeedRequestsApi({ authenticate: async () => owner, bucket, now: f.time, builder: eveNeedDeskFrom(w.config, () => w.deskDb, f.time) });
    const response = await api(new Request('https://avoado.si/api/eve/need-requests' + query, { method: body ? 'POST' : 'GET', ...(body ? { body: JSON.stringify(body) } : {}),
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
  assert.equal(read('drizzle-main/0111_eve_need_builds.sql'), MIGRATION);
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
  assert.equal(w.rows()[0].presses, 11);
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
  assert.deepEqual([...new Set(texts)].sort((a, b) => a.localeCompare(b)), ['届いた', '次の受付枠を待っています。'].sort((a, b) => a.localeCompare(b)));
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

/** 1 人目が頼んで、使って、消えたと答える。棚に型が 1 つ残る。 */
async function solvedBy(w, owner, extra) {
  await w.ask(owner, extra); await w.run(40, settled(w));
  const [view] = await w.view(owner);
  await w.call(owner, { id: view.id, action: 'accept' }); await w.call(owner, { id: view.id, action: 'solved' });
}
const limitsOf = (w) => w.f.sql.prepare('SELECT * FROM rockstar_account_rate_limits ORDER BY request_key, window').all();
const typesOf = (w) => [...w.bucket.files].filter(([key]) => key.startsWith(`${EVE_NEED_SHELF_PREFIX}types/`)).map(([key, file]) => `${key} ${file.value}`);

void test('消えたと答えた型は、2 人目の頼みから、作らず・試さず・枠を使わずに届く。本人の 1 文は、表・型・部品に入らない', async (t) => {
  const w = world(t);
  await solvedBy(w, 'a', { signature: ['秘密甲'], brief: SECRET });
  assert.equal(typesOf(w).length, 1);
  const count = () => [w.builds.length, w.starts.length, w.notified.length, limitsOf(w)], before = count();
  for (const [n, owner] of ['b', 'c'].entries()) {
    const reply = await w.ask(owner, { signature: [`秘密${owner}`], brief: `${SECRET}${owner}` });
    // 合図は 1 回も来ていない。押した返事に、もう入っている。
    assert.equal(Object.hasOwn(reply, 'tomorrow'), false);
    assert.equal(reply.builds[0].state, 'offered');
    const row = w.rows()[n + 1], [agent] = await w.agents(owner);
    assert.deepEqual([row.state, row.via, row.lease_until, row.offered_at, row.presses], ['offered', 'type', null, w.f.time(), 1]);
    assert.equal(reply.builds[0].agentId, agent.id); assert.equal(agent.noahAutomation.value.trial, 'untested');
    assert.equal(agent.noahAutomation.value.typeExamplePassed, true);
    assert.match(reply.builds[0].text, /試運転できます。/u);
    w.f.advance(1000);
  }
  assert.deepEqual(count(), before, 'モデル・クラウド・知らせ・1 日の枠のどれも使わない');
  await w.run(5); assert.deepEqual(count(), before);
  const shelf = [...w.bucket.files].filter(([key]) => key.startsWith(EVE_NEED_SHELF_PREFIX));
  for (const kept of [w.rows(), shelf.map(([key, file]) => [key, file.value]), limitsOf(w), w.notified, w.cellBuilds()]) assert.doesNotMatch(JSON.stringify(kept), /秘密|山田/u);
});

void test('今日の枠を使い切った後でも、型がある負はすぐ届く', async (t) => {
  const w = world(t); await solvedBy(w, 'a');
  w.f.sql.prepare("UPDATE rockstar_account_rate_limits SET attempts = ? WHERE request_key = 'eve-one-tap-all'").run(EVE_NEED_DAILY_BUILDS);
  assert.equal((await w.ask('b')).builds[0].state, 'offered');
});

void test('慎重な負の型に、分野が無い。慎重な頼みも、型からすぐ届く', async (t) => {
  const w = world(t), extra = { sensitive: true, frame: { ...FRAME, domain: 'health', bucket: 'night' } };
  await solvedBy(w, 'a', extra);
  assert.equal(typesOf(w).length, 1); assert.doesNotMatch(typesOf(w)[0], /health|night|健康/u);
  assert.equal((await w.ask('b', extra)).builds[0].state, 'offered'); assert.equal(w.rows()[1].via, 'type');
});

void test('人数の入った文は、2 人だけの負では出ず、3 人で出る。型を 2 人目に使う時も出ない', async (t) => {
  for (const count of [2, 3]) {
    const w = world(t), owners = ['a', 'b', 'c'].slice(0, count);
    for (const owner of owners) await w.ask(owner);
    await w.run(60, settled(w));
    const texts = (await Promise.all(owners.map((owner) => w.view(owner)))).map(([view]) => view.text);
    assert.deepEqual(texts.map((text) => /[0-9]人/u.test(text)), owners.map(() => count === 3), texts.join());
    t.mock.restoreAll();
  }
  const w = world(t); await solvedBy(w, 'a');
  assert.doesNotMatch((await w.ask('b')).builds[0].text, /[0-9０-９] ?人/u);
});

void test('型の道で途中で止まった行は、期限の前は動かず、期限の後に 1 回だけ続きから届く', async (t) => {
  // Agent を置く前に止まった時と、置いた後に止まった時。
  for (const stop of [/^(?:INSERT INTO work_jobs|UPDATE eve_need_builds SET (?!presses))/u, /^UPDATE eve_need_builds SET (?!presses)/u]) {
    const w = world(t); await solvedBy(w, 'a');
    const before = [w.builds.length, w.starts.length, limitsOf(w)], told = w.notified.length;
    w.deskDb = { ...w.f.db, prepare: (query) => { if (stop.test(query)) throw Error('止まった'); return w.f.db.prepare(query); } };
    assert.equal((await w.ask('b')).builds[0].state, 'queued');
    w.deskDb = w.f.db;
    const held = w.rows()[1];
    w.f.advance(EVE_NEED_LEASE_MS - 1); await Promise.all([w.tick(), w.tick(), w.tick()]);
    assert.deepEqual(w.rows()[1], held);
    w.f.advance(1); await Promise.all([w.tick(), w.tick(), w.tick()]); await w.run(3);
    const row = w.rows()[1], agents = await w.agents('b');
    assert.deepEqual([row.state, row.via, row.attempts, row.agent_id], ['offered', 'type', 0, held.agent_id]);
    assert.deepEqual(agents.map((agent) => agent.id), [held.agent_id]); assert.equal(w.notified.length, told + 1);
    assert.deepEqual([w.builds.length, w.starts.length, limitsOf(w)], before);
    t.mock.restoreAll();
  }
});

void test('型を使う時に合図や、みんなの枠切れの書き直しが重なっても、Agent は 1 つで、その場で届く', async (t) => {
  const w = world(t); await solvedBy(w, 'a');
  const replies = await Promise.all([w.ask('b'), w.tick(), w.ask('b'), w.tick(), w.ask('b'), w.tick()]);
  assert.equal(replies[0].recorded, true);
  assert.deepEqual([w.rows()[1].state, w.rows()[1].via, w.rows()[1].presses], ['offered', 'type', 3]);
  assert.equal((await w.agents('b')).length, 1);
  // Agent を置いている間に、ほかの番が、待っている行を全部「明日の順番」に書き直した。
  let hit = 0;
  w.deskDb = { ...w.f.db, prepare: (query) => {
    if (query.startsWith('INSERT INTO work_jobs')) hit += w.f.sql.prepare("UPDATE eve_need_builds SET lease_until = ?, updated_at = updated_at + 1 WHERE state = 'queued'").run((Math.floor(w.f.time() / DAY) + 1) * DAY).changes;
    return w.f.db.prepare(query);
  } };
  assert.equal((await w.ask('c')).builds[0].state, 'offered'); assert.equal(hit, 1);
  assert.equal((await w.agents('c')).length, 1);
});

void test('自分用 Agent の数が上限の人には、型からも置かず、理由を出す', async (t) => {
  const w = world(t); await solvedBy(w, 'a');
  const store = personalAgents(w.f.db), [sample] = await w.agents('a');
  for (let n = 0; n < PERSONAL_AGENT_CAP; n += 1) await store.create('b', { ...sample, id: `full-${n}` }, PERSONAL_AGENT_CAP);
  const [view] = (await w.ask('b')).builds;
  assert.deepEqual([view.state, view.text], ['failed', EVE_NEED_FAIL_TEXT.full]); assert.equal((await w.agents('b')).length, PERSONAL_AGENT_CAP);
});

const operatorSpec = (frame = FRAME) => eveNeedSpec({ mode: 'shared', coarse: frame, signature: [], brief: null });
const operatorRoles = (frame) => operatorSpec(frame).parts.filter((part) => part.role !== 'act').slice(0, 4).map((part) => part.role);
const operatorCells = (frame = FRAME) => operatorRoles(frame).map((role) => `${role}:${frame.domain ?? 'any'}`);
/** 部品をつないだ手順を、運営が試して通した型。 */
async function operatorType(parts, frame = FRAME) {
  const plan = eveNeedPersonalPlan(operatorSpec(frame), null), [first, second] = jevTrialNeeds(plan.acceptance).filter((need) => need.kind === 'include').map((need) => need.word);
  const input = { coarse: frame, roles: operatorRoles(frame), parts: operatorCells(frame), acceptance: plan.acceptance, instructions: eveNeedCompose(parts) };
  for (const count of [1, 2, 3]) { const type = await eveNeedOperatorType({ ...input, outputs: Array(count).fill(`${first}\n${second}`) }); if (type) return type; }
  throw Error('型を作れない');
}
const operatorPart = (key) => ({ schema: 'eve-need-cell/1', key, does: '運営の部品', accept: '一覧が返る', instructions: '運営が試した手順' });

void test('部品が無い時・作り直された時は、型があっても、試していない手順を差し出さない。作って試す道を通る', async (t) => {
  for (const prepare of [
    // 運営の型だけがあり、部品が無い。
    async (w) => { await createEveNeedShelf(w.bucket).addType(await operatorType(operatorCells().map(operatorPart))); },
    // 「消えた」から生まれた型があり、部品のファイルが壊れて、違う手順で作り直される。
    async (w) => { await solvedBy(w, 'a'); w.bucket.files.get(w.cells()[0]).value = '{'; w.build = (input) => Response.json({ id: input.id, model: NOAH_CLOUD_MODEL, instructions: `作り直した手順: ${input.plan.name}`, selection: 'measured' }); },
  ]) for (const pass of [false, true]) {
    const w = world(t); await prepare(w);
    assert.equal(typesOf(w).length, 1);
    const starts = w.starts.length, row = () => w.rows().find((one) => one.owner_id === 'b'), seen = new Set(), old = typesOf(w)[0];
    w.text = () => (pass ? GOOD : 'だめ');
    assert.equal((await w.ask('b')).builds[0].state, 'queued');
    await w.run(80, () => { seen.add(row().state); return settled(w)(); });
    assert.ok(w.starts.length > starts, 'クラウドで試した'); assert.ok(seen.has('trial'));
    assert.deepEqual([row().state, row().via, seen.has('offered')], [pass ? 'offered' : 'failed', 'built', pass]);
    if (!pass) { assert.deepEqual(await w.agents('b'), []); t.mock.restoreAll(); continue; }
    // 使えなくなった型は、次の「消えた」で置き換わり、3 人目からはすぐ届く。
    for (const action of ['accept', 'solved']) assert.equal((await w.call('b', { id: row().id, action })).status, 200);
    assert.equal(typesOf(w).length, 1); assert.notEqual(typesOf(w)[0], old);
    const before = [w.builds.length, w.starts.length, typesOf(w)];
    assert.equal((await w.ask('c')).builds[0].state, 'offered');
    // 今の設計に合う型は、次の「消えた」でも変わらない。
    for (const action of ['accept', 'solved']) await w.call('c', { id: w.rows().find((one) => one.owner_id === 'c').id, action });
    assert.deepEqual([w.builds.length, w.starts.length, typesOf(w)], before);
    t.mock.restoreAll();
  }
});

void test('試験に通った後で部品が変わった時は、「消えた」と答えても、使えない型を残さない', async (t) => {
  const w = world(t); await w.ask('a'); await w.run(40, settled(w));
  const file = w.bucket.files.get(w.cells()[0]); file.value = JSON.stringify({ ...JSON.parse(file.value), instructions: '後から変わった手順' });
  const [view] = await w.view('a'); await w.call('a', { id: view.id, action: 'accept' });
  assert.equal((await w.call('a', { id: view.id, action: 'solved' })).body.builds[0].solved, true);
  assert.deepEqual(typesOf(w), []);
});

void test('先に順番待ちに入った人にも、後から型ができれば、押し直した時か次の合図で、枠を使わずに届く', async (t) => {
  for (const press of [true, false]) {
    const w = world(t); await w.ask('a'); await w.run(40, settled(w));
    const [view] = await w.view('a'); await w.call('a', { id: view.id, action: 'accept' });
    w.f.sql.prepare("UPDATE rockstar_account_rate_limits SET attempts = ? WHERE request_key = 'eve-one-tap-all'").run(EVE_NEED_DAILY_BUILDS);
    await w.ask('b'); await w.ask('c', { signature: ['別の言葉'] }); await w.run(3);
    for (const owner of ['b', 'c']) assert.equal((await w.view(owner))[0].text, '次の受付枠を待っています。');
    await w.call('a', { id: view.id, action: 'solved' });
    const before = [w.builds.length, w.starts.length, limitsOf(w)], told = w.notified.length;
    if (press) {
      // 合図は 1 回も来ていない。押し直した返事に、もう入っている。
      const reply = await w.ask('b');
      assert.equal(Object.hasOwn(reply, 'tomorrow'), false); assert.equal(reply.builds[0].state, 'offered'); assert.equal(w.notified.length, told);
      // 押し直しと合図が重なっても、Agent は 1 つ。
      await Promise.all([w.ask('c', { signature: ['別の言葉'] }), w.ask('c', { signature: ['別の言葉'] }), w.tick()]);
    } else {
      await w.tick();
      for (const owner of ['b', 'c']) assert.equal((await w.view(owner))[0].state, 'offered');
      assert.deepEqual(w.notified.slice(told).map(([owner]) => owner), ['b', 'c']);
    }
    await w.run(2);
    for (const row of w.rows().slice(1)) assert.deepEqual([row.state, row.via, row.lease_until], ['offered', 'type', null]);
    for (const owner of ['b', 'c']) assert.equal((await w.agents(owner)).length, 1);
    assert.deepEqual([w.builds.length, w.starts.length, limitsOf(w)], before);
    t.mock.restoreAll();
  }
});

void test('待っている負の種類が、1 回に読む数より多くても、型がある負は順に届く', async (t) => {
  const w = world(t), shelf = createEveNeedShelf(w.bucket);
  const frames = NOAH_PAIN_KINDS.flatMap((kind) => NOAH_PAIN_STAGES.map((stage) => ({ ...FRAME, kind, stage })));
  assert.ok(frames.length > 40);
  for (const [n, frame] of frames.entries()) await w.ask(`p${n}`, { signature: [`負${n}`], frame });
  w.f.sql.prepare('UPDATE eve_need_builds SET lease_until = ?').run((Math.floor(w.f.time() / DAY) + 1) * DAY);
  const key = (frame) => `${frame.kind}.${frame.stage}`, sorted = [...frames].sort((a, b) => (key(a) < key(b) ? -1 : 1));
  for (const frame of [sorted[0], sorted.at(-1)]) {
    for (const cell of operatorCells(frame)) await shelf.addCell(operatorPart(cell));
    await shelf.addType(await operatorType(operatorCells(frame).map(operatorPart), frame));
  }
  await w.run(4);
  assert.deepEqual(w.rows().filter((row) => row.state === 'offered').map((row) => row.type_key).sort((a, b) => (a < b ? -1 : 1)), [sorted[0], sorted.at(-1)].map((frame) => `${key(frame)}.any.any`));
  assert.deepEqual([w.builds, w.starts], [[], []]);
});

void test('運営が先に作った型も、次の人にすぐ使われる', async (t) => {
  const w = world(t);
  await w.ask('a', { signature: ['傘'] }); await w.run(40, settled(w));
  assert.equal(typesOf(w).length, 0);
  // 運営が試したのは、棚にある部品をつないだ手順。
  const type = await operatorType(await Promise.all(operatorCells().map(createEveNeedShelf(w.bucket).cell)));
  assert.equal(type.origin, 'operator');
  await createEveNeedShelf(w.bucket).addType(type);
  const before = [w.builds.length, w.starts.length];
  assert.equal((await w.ask('b')).builds[0].state, 'offered'); assert.equal(w.rows()[1].via, 'type');
  assert.deepEqual([w.builds.length, w.starts.length], before);
});

void test('前の日に枠切れで回された行は、部品を作る間も、一時の待ちや失敗の後も、次の日の一番前', async (t) => {
  for (const trouble of ['none', 'cloud', 'trial']) {
    const w = world(t), build = w.build;
    await w.ask('carried', { signature: ['回された'], brief: '回された', frame: { ...FRAME, kind: 'decide', domain: 'food' } });
    w.f.sql.prepare('UPDATE eve_need_builds SET lease_until = ?').run((Math.floor(w.f.time() / DAY) + 1) * DAY);
    assert.equal((await w.view('carried'))[0].text, '次の受付枠を待っています。');
    w.f.advance(DAY);
    // その日の新しい頼み。3 人が同じ事を頼んだ「みんなの分」なので、回された行の印が無ければ、こちらが先になる。
    for (const owner of ['x', 'y', 'z']) await w.ask(owner);
    let bad = trouble === 'trial';
    w.text = () => { if (bad) { bad = false; return 'だめ'; } return '候補\n比べる軸\n期日\n次にする事'; };
    if (trouble === 'cloud') {
      w.build = () => Response.json({ error: 'down' }, { status: 503 });
      await w.tick(); assert.ok(w.rows()[0].lease_until > w.f.time(), '回された行が、一時の待ちに入った');
      await w.run(4); w.build = build; w.f.advance(20 * MINUTE);
    }
    await w.run(60, () => w.rows().some((row) => row.via === 'built'));
    assert.ok(w.cellBuilds().length > 1, '部品を作って、列に戻る番があった');
    assert.deepEqual(w.rows().filter((row) => row.via).map((row) => row.owner_id), ['carried']);
    await w.run(90, settled(w)); assert.equal(w.notified.length, 4); assert.equal(w.notified[0][0], 'carried');
    assert.equal(w.rows()[0].attempts, trouble === 'trial' ? 1 : 0);
    t.mock.restoreAll();
  }
});

void test('1 人がたくさん頼んでいても、その日にまだ作っていない人の行が先', async (t) => {
  const w = world(t);
  for (let n = 0; n < 45; n += 1) { await w.ask('a', { signature: [`負${n}`], brief: `負${n}` }); w.f.advance(1000); }
  await w.ask('b', { signature: ['別'], brief: '別' }); w.f.advance(1000); await w.ask('c', { signature: ['外'], brief: '外' });
  await w.run(100, () => w.notified.length >= 4);
  assert.deepEqual(w.notified.slice(0, 4).map(([owner]) => owner), ['a', 'b', 'c', 'a']);
});

void test('押した回数と、差し出した時刻が残る。押し直しは、進んでいる番の邪魔をしない', async (t) => {
  const w = world(t), build = w.build;
  await w.ask('a');
  w.build = async (input) => { const { updated_at } = w.rows()[0]; await w.ask('a'); assert.equal(w.rows()[0].updated_at, updated_at); return build(input); };
  await w.run(40, settled(w));
  const pressed = 1 + w.builds.length, [row] = w.rows();
  assert.ok(pressed > 1); assert.deepEqual([row.state, row.presses, row.attempts], ['offered', pressed, 0]);
  assert.ok(row.offered_at > row.created_at && row.offered_at <= w.f.time());
  await w.ask('a'); assert.equal(w.rows()[0].presses, pressed + 1);
  w.f.advance(MINUTE); await w.call('a', { id: row.id, action: 'accept' });
  assert.equal((await w.call('a', { id: row.id, action: 'accept' })).status, 409);
  await w.call('a', { id: row.id, action: 'solved' });
  assert.deepEqual([w.rows()[0].presses, w.rows()[0].offered_at], [pressed + 2, row.offered_at], '「消えた」と、断られた 2 回目は数えない');
  assert.equal((await w.ask('a')).tomorrow, true); assert.equal(w.rows()[0].presses, pressed + 2);
  await w.ask('b', { signature: ['いらない'] }); await w.run(40, () => w.rows()[1].state === 'offered');
  await w.call('b', { id: w.rows()[1].id, action: 'decline' }); assert.deepEqual([w.rows()[1].state, w.rows()[1].presses], ['declined', 2]);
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
  assert.ok(views.every((list) => list.length === 1 && (list[0].state === 'offered' || list[0].text === '次の受付枠を待っています。')));
  const made = w.f.sql.prepare("SELECT user_id, COUNT(*) AS n FROM work_jobs WHERE json_extract(payload,'$.noahAutomation.kind')='personal-agent' GROUP BY user_id").all();
  assert.equal(made.length, offered.length); assert.ok(made.every((row) => row.n === 1));
  assert.equal(new Set(w.cellBuilds().map((input) => input.plan.name)).size, w.cellBuilds().length);
});

void test('29・30・31・50 日の待ちと追加受付。期限後の本文は読まず、再入力と同時の合図でも同じ行を 1 回だけ進める', async (t) => {
  for (const days of [29, 30, 31, 50]) {
    const w = world(t);
    const original = (await w.ask('a')).builds[0].id;
    const oldKey = w.rows()[0].request_key;
    w.f.advance(days * DAY);
    const later = { signature: ['別'], brief: '別の頼み' };
    await w.ask('a', later);
    const view = (await w.view('a')).find(build => build.id === original);
    assert.ok(view);
    assert.equal((await w.view('b')).length, 0);
    if (days < 30) {
      assert.notEqual(view.text, EVE_NEED_FAIL_TEXT.missing);
      await w.run(40, settled(w));
      assert.equal(w.rows().find(row => row.id === original).state, 'offered');
      continue;
    }
    assert.match(view.text, /保存期限/u);
    assert.deepEqual(view.signature, []);
    await w.tick();
    assert.equal(w.rows().find(row => row.id === original).reason, 'renew');
    await Promise.all([w.ask('a'), w.ask('a'), w.tick()]);
    const renewed = w.rows().find(row => row.id === original);
    assert.notEqual(renewed.request_key, oldKey);
    assert.equal(renewed.reason, null);
    assert.equal(w.rows().length, 2);
    await w.run(60, settled(w));
    assert.equal(w.rows().find(row => row.id === original).state, 'offered');
    assert.equal(w.rows().filter(row => row.signature_hash === renewed.signature_hash).length, 1);
  }
});

void test('期限切れの頼みを止めたら、後から届いた入力で復活しない。条件を変えた入力は別の頼みになる', async (t) => {
  const w = world(t);
  const original = (await w.ask('a')).builds[0].id;
  w.f.advance(31 * DAY);
  await w.tick();
  assert.equal(w.rows()[0].reason, 'renew');
  const changed = (await w.ask('a', { sensitive: true })).builds.find(build => build.id !== original);
  assert.ok(changed);
  assert.equal((await w.call('b', { id: original, action: 'decline' })).status, 409);
  assert.equal((await w.call('a', { id: original, action: 'decline' })).status, 200);
  await Promise.all([w.ask('a'), w.tick()]);
  assert.equal(w.rows().find(row => row.id === original).state, 'declined');
  assert.equal(w.rows().length, 2);
});

void test('保存中の頼みを 300 件まで保持し、あふれる新規要求と再送が競合しても消さない。本人の一覧をページで読める', async (t) => {
  const w = world(t);
  const request = n => ({ signature: [`負${n}`], brief: `頼み${n}`, sensitive: false, frame: FRAME });
  for (let n = 0; n < 299; n += 1) await w.ask('a', request(n));
  const race = await Promise.all([w.call('a', request(299)), w.call('a', request(300)), w.call('a', request(0))]);
  assert.equal(race[2].status, 200);
  assert.deepEqual(race.slice(0, 2).map(reply => reply.status).sort((left, right) => left - right), [200, 409]);
  assert.match(race.find(reply => reply.status === 409).body.error, /いっぱい/u);
  assert.equal(w.rows().length, 300);
  assert.equal((await w.call('a')).body.requests.length, 300);
  const seen = new Set();
  let page = (await w.call('a')).body;
  assert.equal((await w.call('b', null, '?after=' + page.nextBuild)).body.builds.length, 0);
  let pages = 0;
  while (page) {
    for (const build of page.builds) { assert.ok(!seen.has(build.id)); seen.add(build.id); }
    pages += 1;
    page = page.nextBuild ? (await w.call('a', null, '?after=' + page.nextBuild)).body : null;
  }
  assert.equal(pages, 15);
  assert.equal(seen.size, 300);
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
      ['@/lib/noah-hands-device-server', { sweepNoahHandDispatches: async () => null }], ['@/lib/noah-proposal-scoring-server', { stepNoahProposalScoring: async () => null }], ['@/lib/noah-port-day-server', { noahPortDayNotices: service('port') }],
      ['@/lib/noah-push-server', { noahPushService: service('push') }], ['@/lib/noah-cloud-server', { noahScheduleService: service('schedule'), noahCloudDependencies: () => { throw Error('閉'); } }],
      ['@/lib/noah-sns-server', { noahSnsService: service('sns') }], ['@/lib/noah-standing-server', { noahStandingService: service('standing') }], ['@/lib/noah-trust-server', { noahTrustService: service('trust') }],
      ['@/lib/noah-bunshin-server', { noahBunshinService: service('bunshin') }], ['@/lib/noah-x-likes-server', { noahXLikesService: service('likes') }], ['@/lib/eve-need-builder', { eveNeedBuilderTick: tick }],
      // 同じ合図にぶら下がる、ほかの仕事（学習の入口・リンクのページ・紹介のお礼）。
      ['@/lib/eve-learning-server', { eveLearningService: service('learning') }], ['@/lib/noah-link-use-server', { tickNoahLinkUses: async () => null }], ['@/lib/noah-referral-server', { noahReferralService: service('referral') }], ['@/lib/noah-identity-seal-server', { noahIdentitySealKeeper: service('seal') }], ['@/lib/noah-daily-digest-server', { noahMandateDigestTick: async () => null }], ['@/lib/noah-hand-terms-server', { sweepNoahMandateTerms: async () => null }], ['@/lib/noah-hands-after-service', { sweepNoahHandsAfter: async () => null }],
    ]);
    const response = await loadRouteFixture(new URL('../app/api/noah/automation/tick/route.ts', import.meta.url), deps).POST(new Request('https://avoado.si/api/noah/automation/tick', { method: 'POST' }));
    return [response.status, await response.json()];
  };
  const same = [200, { schedules: 'schedule', notifications: 'push', sns: 'sns', xLikes: 'likes', standing: 'standing' }];
  assert.deepEqual(await route(eveNeedBuilderTick), same);
  assert.deepEqual(await route(async () => { throw Error('だめ'); }), same);
  assert.deepEqual(await route(eveNeedBuilderTick, { EVE_NEED_BUILDER: 'true', BUCKET: memoryBucket() }), same);
});

void test('時計が依頼より少し遅い番は再入力にせず待ち、同じ行を元の時刻から進める', async (t) => {
  const w = world(t);
  const [queued] = (await w.ask('a')).builds;
  w.f.advance(-10);
  await w.tick();
  const [after] = await w.view('a');
  assert.equal(after.id, queued.id);
  assert.equal(after.text, '順番を待っています。');
  assert.deepEqual(after.signature, []);
  assert.equal(w.rows()[0].reason, null);
  assert.equal(w.builds.length, 0);
  assert.equal((await w.call('a', { id: queued.id, action: 'decline' })).status, 409);
  w.f.advance(10);
  await w.run(40, settled(w));
  assert.equal(w.rows()[0].state, 'offered');
  assert.equal((await w.view('a'))[0].id, queued.id);
});

void test('次ページの位置を受け取った後に末尾の提案を採用しても、もとの位置から残りを読める', async (t) => {
  const w = world(t);
  for (let n = 0; n < 21; n += 1) {
    await w.ask('a', { signature: [`負${n}`], brief: `頼み${n}` });
    w.f.advance(1);
  }
  const first = (await w.call('a')).body;
  assert.equal(first.builds.length, 20);
  assert.ok(first.nextBuild);
  const terminal = first.builds.at(-1).id;
  w.f.sql.prepare("UPDATE eve_need_builds SET state = 'offered' WHERE id = ?").run(terminal);
  assert.equal((await w.call('a', { id: terminal, action: 'accept' })).status, 200);
  const next = await w.call('a', null, '?after=' + encodeURIComponent(first.nextBuild));
  assert.equal(next.status, 200);
  const [remaining] = w.rows();
  assert.deepEqual(next.body.builds.map(build => build.id), [remaining.id]);
  assert.equal(next.body.nextBuild, undefined);
  assert.equal((await w.call('a', null, '?after=' + terminal)).status, 409);
  assert.equal((await w.call('b', null, '?after=' + encodeURIComponent(first.nextBuild))).body.builds.length, 0);
});

void test('保存期限直後、合図より先に再入力待ちの依頼を取り消せる', async (t) => {
  const w = world(t);
  const [original] = (await w.ask('a')).builds;
  w.f.advance(30 * DAY);
  assert.match((await w.view('a'))[0].text, /保存期限/u);
  assert.equal(w.rows()[0].reason, null);
  assert.equal((await w.call('a', { id: original.id, action: 'decline' })).status, 200);
  await w.tick();
  assert.equal(w.rows()[0].state, 'declined');
  assert.equal((await w.view('a')).length, 0);
  assert.equal(w.builds.length, 0);
});

void test('一人分の依頼ファイルが破損しても、本人の待ちと原本を保ち、ほかの人の依頼を試して届ける', async (t) => {
  for (const state of ['queued', 'building', 'trial']) {
    const w = world(t);
    const [original] = (await w.ask('a')).builds;
    const file = eveNeedRequestFile(await eveNeedPerson('a'));
    const intact = w.bucket.files.get(file);
    const damaged = { ...intact, value: intact.value.slice(0, -1) };
    w.bucket.files.set(file, damaged);
    w.f.sql.prepare('UPDATE eve_need_builds SET state = ? WHERE id = ?').run(state, original.id);
    w.f.advance(MINUTE);
    const [healthy] = (await w.ask('b', { signature: ['別の頼み'] })).builds;
    for (let n = 0; n < 12; n += 1) {
      await w.tick();
      w.f.advance(MINUTE);
    }
    const stalled = w.rows().find(row => row.id === original.id);
    assert.deepEqual([stalled.state, stalled.reason, stalled.attempts], [state === 'trial' ? 'trial' : 'queued', null, 0]);
    assert.equal(w.rows().find(row => row.id === healthy.id).state, 'offered');
    assert.equal(w.bucket.files.get(file), damaged);
    assert.equal((await w.call('a', { signature: ['再送'], brief: '再送', sensitive: true, frame: FRAME })).status, 503);
    assert.equal(w.bucket.files.get(file), damaged);
    if (state === 'queued') {
      w.bucket.files.set(file, intact);
      await w.run(45, () => w.rows().find(row => row.id === original.id).state === 'offered');
      assert.equal(w.rows().find(row => row.id === original.id).state, 'offered');
    }
  }
});

void test('先に並んだ試行の本文が読めなくても、同じ合図で別の人の試行を進める', async (t) => {
  const w = world(t);
  const [original] = (await w.ask('a')).builds;
  w.f.sql.prepare("UPDATE eve_need_builds SET state = 'trial', lease_until = ? WHERE id = ?").run(w.f.time() + DAY, original.id);
  w.f.advance(MINUTE);
  const [healthy] = (await w.ask('b', { signature: ['別の頼み'] })).builds;
  const healthyRow = () => w.rows().find(row => row.id === healthy.id);
  await w.run(12, () => healthyRow().state === 'trial');
  assert.equal(healthyRow().state, 'trial');
  const file = eveNeedRequestFile(await eveNeedPerson('a')), originalFile = w.bucket.files.get(file);
  w.bucket.files.set(file, { ...originalFile, value: originalFile.value.slice(0, -1) });
  w.f.sql.prepare('UPDATE eve_need_builds SET lease_until = NULL WHERE id = ?').run(original.id);
  const before = healthyRow().updated_at;
  await w.tick();
  assert.ok(healthyRow().updated_at > before);
});

void test('共有の旧ファイルに別の本人の壊れた行があっても、正常な本人は依頼を送り成果を受け取れる', async (t) => {
  const w = world(t);
  const a = await eveNeedPerson('a'), b = await eveNeedPerson('b');
  const schema = 'eve-need-requests/1';
  const entry = { person: b, at: w.f.time() - MINUTE, signature: ['見直し'], brief: '引き継いだ頼み', sensitive: false };
  const legacy = JSON.stringify({ schema, requests: [
    { ...entry, person: a, brief: 42 },
    { ...entry, person: a, brief: '別の人の頼み' },
    entry,
  ] });
  w.bucket.files.set(EVE_NEED_REQUEST_KEY, { value: legacy, etag: 'legacy' });
  const initial = await w.call('b');
  assert.equal(initial.status, 200);
  assert.deepEqual(initial.body.requests.map(request => request.brief), [entry.brief]);
  assert.deepEqual((await w.call('a')).body.requests.map(request => request.brief), ['別の人の頼み']);
  const [saved] = (await w.ask('b')).builds;
  await w.run(30, () => w.rows()[0].state === 'offered');
  const accepted = await w.call('b', { id: saved.id, action: 'accept' });
  assert.equal(accepted.status, 200);
  assert.equal(accepted.body.builds[0].state, 'accepted');
  assert.equal(w.bucket.files.get(EVE_NEED_REQUEST_KEY).value, legacy);
  assert.equal(w.bucket.files.get(EVE_NEED_REQUEST_KEY).etag, 'legacy');
});

void test('作成設定が閉じても 301 件目は未期限の待ちの本文を押し出さない', async (t) => {
  const w = world(t);
  const request = n => ({ signature: [`負${n}`], brief: `頼み${n}`, sensitive: false, frame: FRAME });
  const [first] = (await w.ask('a', request(0))).builds;
  const file = eveNeedRequestFile(await eveNeedPerson('a'));
  delete w.config.EVE_NEED_BUILDER;
  for (let n = 1; n < 300; n += 1) {
    w.f.advance(1);
    assert.equal((await w.call('a', request(n))).status, 200);
  }
  const full = w.bucket.files.get(file);
  const rejected = await w.call('a', request(300));
  assert.equal(rejected.status, 409);
  assert.match(rejected.body.error, /いっぱい/u);
  assert.equal((await w.call('a', request(0))).status, 200);
  assert.equal(w.bucket.files.get(file), full);
  w.config.EVE_NEED_BUILDER = 'true';
  const [pending] = await w.view('a');
  assert.equal(pending.id, first.id);
  assert.equal(pending.text, '順番を待っています。');
  assert.deepEqual(pending.signature, ['負0']);
  await w.run(30, () => w.rows()[0].state === 'offered');
  assert.equal(w.rows()[0].state, 'offered');
  delete w.config.EVE_NEED_BUILDER;
  w.f.advance(30 * DAY);
  const expired = await w.call('a', request(300));
  assert.equal(expired.status, 200);
  assert.deepEqual(expired.body.requests.map(entry => entry.brief), ['頼み300']);
});

void test('後からできた型を、順番待ちの千人に既存の作成枠とは別で届ける', async t => {
  const w = world(t), shelf = createEveNeedShelf(w.bucket);
  const owners = Array.from({ length: 1000 }, (_, n) => `waiting-${n}`);
  await Promise.all(owners.map(owner => w.ask(owner)));
  w.f.sql.prepare('UPDATE eve_need_builds SET lease_until = ?').run((Math.floor(w.f.time() / DAY) + 1) * DAY);
  for (const part of operatorCells().map(operatorPart)) await shelf.addCell(part);
  await shelf.addType(await operatorType(operatorCells().map(operatorPart)));
  const blocked = 'required-role-not-in-type';
  const absentRole = ['gather', 'compare', 'explain', 'make', 'remind'].find(role => !operatorRoles().includes(role));
  const before = limitsOf(w);
  const blockedReply = await w.ask(blocked, { missing: [absentRole] });
  assert.equal(blockedReply.builds[0].state, 'queued');
  w.f.sql.prepare('UPDATE eve_need_builds SET lease_until = ? WHERE owner_id = ?').run((Math.floor(w.f.time() / DAY) + 1) * DAY, blocked);
  const numberOffered = () => w.f.sql.prepare("SELECT COUNT(*) AS n FROM eve_need_builds WHERE state = 'offered'").get().n;
  await w.tick();
  assert.equal(numberOffered(), 8);
  for (let turn = 0; turn < 124; turn += 1) { w.f.advance(MINUTE); await w.tick(); }
  assert.equal(numberOffered(), 1000);
  assert.equal(w.notified.length, 1000);
  assert.equal(new Set(w.notified.map(([owner]) => owner)).size, 1000);
  assert.equal((await w.view(blocked))[0].state, 'queued');
  assert.equal((await w.agents(blocked)).length, 0);
  assert.deepEqual([w.builds, w.starts, limitsOf(w)], [[], [], before]);
});

async function preparePublicTypes(bucket) {
  const shelf = createEveNeedShelf(bucket);
  const frames = NOAH_PAIN_KINDS.flatMap(kind => NOAH_PAIN_STAGES.map(stage => ({ ...FRAME, kind, stage })));
  const listings = [];
  for (const frame of frames.slice(0, NOAH_MAKE_READY_MIN_TYPES)) {
    const parts = operatorCells(frame).map(operatorPart);
    for (const part of parts) await shelf.addCell(part);
    const type = await operatorType(parts, frame);
    await shelf.addType(type);
    listings.push({ typeKey: type.key, proof: type.proof, keys: ['資料整理', '書類保存'] });
  }
  const file = types => bucket.files.set(NOAH_MAKE_CATALOG_KEY, { value: JSON.stringify({ schema: 'noah-make-catalog/1', types }), etag: 'public' });
  return { frames, listings, file };
}

void test('公開した型を千人が同時に選び、五百件を再送しても本人に一体。部品の変更と名義違いは拒む', async t => {
  const w = world(t);
  const { frames, listings, file } = await preparePublicTypes(w.bucket);
  const gets = [];
  const bucket = { ...w.bucket, get: key => { gets.push(key); return w.bucket.get(key); } };
  const makeCatalog = () => createNoahMakeCatalog(bucket, w.f.time);
  const auth = async request => {
    const authenticated = request.headers.get('Authorization');
    if (!authenticated) throw Error('UNAUTHORIZED');
    return authenticated;
  };
  const get = catalog => createNoahMakeCandidatesApi({ open: true, cloud: true, authenticate: auth, shelf: catalog.rows })(
    new Request(`https://avoado.si${NOAH_MAKE_TYPES_PATH}`, { headers: { Authorization: 'account' } }));
  const pick = async (catalog, owner, typeId, setup = {}) => {
    const api = createNoahMakeAdoptApi({ open: true, authenticate: auth, catalog, database: () => w.f.db, ...setup.deps });
    return api(new Request(`https://avoado.si${NOAH_MAKE_ADOPT_PATH}`, {
      method: 'POST', body: JSON.stringify({ typeId, ...setup.extra }),
      headers: { Origin: 'https://avoado.si', Authorization: owner, 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: await ownerScopeFor(owner), ...setup.headers },
    }));
  };
  assert.deepEqual((await (await get(makeCatalog())).json()).types, []);
  file(listings.slice(1));
  assert.deepEqual((await (await get(makeCatalog())).json()).types, []);
  file([...listings, listings[0]]);
  assert.equal((await get(makeCatalog())).status, 503);
  file(listings);
  const catalog = makeCatalog(), green = await (await get(catalog)).json();
  assert.equal(green.types.length, NOAH_MAKE_READY_MIN_TYPES);
  assert.ok(green.types.every(type => type.adopt === true && type.connections.length === 0));
  assert.doesNotMatch(JSON.stringify(green.types), /"(acceptance|instructions|person|proof|typeKey)":/u);
  const type = green.types[0], requesters = Array.from({ length: 1000 }, (_, n) => `reader-${n}`);
  const rejected = await Promise.all([
    pick(catalog, 'wrong-owner', type.id, { headers: { [OWNER_SCOPE_HEADER]: await ownerScopeFor('another') } }),
    pick(catalog, 'wrong-site', type.id, { headers: { Origin: 'https://outside.example' } }),
    pick(catalog, 'wrong-schema', type.id, { extra: { brief: '検索の文' } }),
    pick(catalog, 'closed', type.id, { deps: { open: false } }),
    pick(catalog, 'unknown', 'a'.repeat(64)),
  ]);
  assert.deepEqual(rejected.map(response => response.status), [409, 403, 400, 404, 409]);
  const requests = requesters.flatMap((owner, index) => index % 2 ? [owner, owner] : [owner]);
  const before = limitsOf(w), readsBefore = gets.length;
  const responses = await Promise.all(requests.map(owner => pick(catalog, owner, type.id)));
  assert.ok(responses.every(response => response.status === 200));
  assert.ok(gets.length - readsBefore < 25, '同じ型の棚確認は同時の選択で使い回す');
  const results = await Promise.all(responses.map(response => response.json()));
  assert.equal(new Set(results.map(result => result.id)).size, 1000);
  const rows = w.f.sql.prepare("SELECT user_id, id FROM work_jobs WHERE json_extract(payload,'$.noahAutomation.kind')='personal-agent'").all();
  assert.equal(rows.length, 1000);
  assert.equal(new Set(rows.map(row => row.user_id)).size, 1000);
  assert.ok(await personalAgents(w.f.db).get(requesters[0], results[0].id));
  assert.equal(await personalAgents(w.f.db).get(requesters[1], results[0].id), null);

  const cap = personalAgents(w.f.db);
  const saved = (await w.agents(requesters[0]))[0];
  for (let n = 1; n < PERSONAL_AGENT_CAP; n += 1) await cap.create(requesters[0], cap.record(`other-${n}`, saved.noahAutomation.value, saved.title), PERSONAL_AGENT_CAP);
  assert.equal((await pick(catalog, requesters[0], type.id)).status, 200, '上限に達していても、同じ物の再送は読める');
  assert.equal((await pick(catalog, requesters[0], green.types[1].id)).status, 409);

  const partKey = w.cells().find(key => key.endsWith('/' + operatorCells(frames[0])[0].replace(':', '.') + '.json'));
  const original = w.bucket.files.get(partKey);
  w.bucket.files.delete(partKey);
  assert.equal((await pick(catalog, 'missing-part', type.id)).status, 409);
  assert.equal(await makeCatalog().select(type.id), null);
  w.bucket.files.set(partKey, original);
  const originalTypePath = `${EVE_NEED_SHELF_PREFIX}types/${listings[0].typeKey}.json`;
  const old = w.bucket.files.get(originalTypePath);
  const { origin: _operator, ...privateType } = JSON.parse(old.value);
  w.bucket.files.set(originalTypePath, { ...old, value: JSON.stringify({ ...privateType, owner: 'hidden', brief: SECRET }) });
  assert.equal((await pick(catalog, 'private', type.id)).status, 409);
  w.bucket.files.set(originalTypePath, old);
  file(listings.slice(1));
  assert.equal((await pick(catalog, 'withdrawn', type.id)).status, 409);
  assert.deepEqual([w.builds, w.starts, limitsOf(w)], [[], [], before]);
  assert.ok(gets.every(key => key === NOAH_MAKE_CATALOG_KEY || key.startsWith(EVE_NEED_SHELF_PREFIX + 'types/') || key.startsWith(EVE_NEED_SHELF_PREFIX + 'cells/')));
});

void test('ブラウザだけの千人は登録枠の500人まで保存し、再送で枠を使わず、翌日に残りが進む', async t => {
  const w = world(t), { listings, file } = await preparePublicTypes(w.bucket);
  file(listings);
  const catalog = createNoahMakeCatalog(w.bucket, w.f.time);
  const listing = createNoahMakeCandidatesApi({ open: true, cloud: true, authenticate: async () => 'browser-fixture', shelf: catalog.rows });
  const typeId = (await (await listing(new Request('https://avoado.si' + NOAH_MAKE_TYPES_PATH))).json()).types[0].id;
  const requests = Array.from({ length: 1000 }, (_, i) => 'noah-browser:' + String(i).padStart(64, '0'));
  // SQLite の単一の接続ではトランザクションを重ねられないので、D1 の batch と同様に順番に処理する。
  let tail = Promise.resolve();
  const db = { ...w.f.db, batch(statements) {
    const next = tail.then(() => w.f.db.batch(statements));
    tail = next.catch(() => {});
    return next;
  } };
  const api = createNoahMakeAdoptApi({ open: true, authenticate: async req => req.headers.get('X-Browser-Fixture'), database: () => db, catalog, now: w.f.time });
  const adopt = async (owner) => api(new Request('https://avoado.si' + NOAH_MAKE_ADOPT_PATH, {
    method: 'POST', headers: { Origin: 'https://avoado.si', 'Content-Type': 'application/json', 'X-Browser-Fixture': owner, [OWNER_SCOPE_HEADER]: await ownerScopeFor(owner) },
    body: JSON.stringify({ typeId }),
  }));
  w.f.hooks.fail = query => query.includes('AND changes() = 1');
  assert.equal((await adopt(requests[0])).status, 503);
  assert.equal((await w.agents(requests[0])).length, 0, '登録枠の記録に失敗した時は Agent も保存しない');
  delete w.f.hooks.fail;
  const results = await Promise.all(requests.map(adopt));
  const saved = requests.filter((_, i) => results[i].status === 200), waiting = requests.filter((_, i) => results[i].status === 429);
  assert.equal(saved.length, NOAH_BROWSER_DAILY.agents); assert.equal(waiting.length, 500);
  assert.ok((await Promise.all(saved.map(adopt))).every(response => response.status === 200));
  const reservations = () => w.f.sql.prepare("SELECT attempts FROM rockstar_account_rate_limits WHERE request_key = 'noah-quota:agents' ORDER BY window").all().map(row => row.attempts);
  assert.deepEqual(reservations(), [500]);
  assert.equal((await w.agents(waiting[0])).length, 0);
  w.f.advance(DAY);
  assert.ok((await Promise.all(waiting.map(adopt))).every(response => response.status === 200));
  assert.deepEqual(reservations(), [500, 500]);
  assert.equal(w.f.sql.prepare("SELECT COUNT(*) AS n FROM work_jobs WHERE json_extract(payload,'$.noahAutomation.kind')='personal-agent'").get().n, 1000);
  assert.deepEqual([w.builds, w.starts], [[], []]);
});

void test('空の検索からブラウザー本人のカードを開き、許可した依頼だけを実行し再送の成果を読む', async t => {
  const w = world(t), { listings, file } = await preparePublicTypes(w.bucket);
  file(listings);
  const catalog = createNoahMakeCatalog(w.bucket, w.f.time);
  const sessions = createNoahBrowserSessions({ active: 'test', keys: { test: 'a'.repeat(64) } }, w.f.time);
  const origin = 'https://avoado.si';
  const cookie = (await sessions.issue(new Request(origin + '/api/noah/session', { method: 'POST' }))).split(';')[0];
  const headers = { Cookie: cookie };
  const get = pathname => new Request(origin + pathname, { headers });
  const owner = await sessions.authenticate(get(NOAH_MAKE_TYPES_PATH)), ownerScope = await ownerScopeFor(owner);
  const post = (pathname, body, extra = {}) => new Request(origin + pathname, {
    method: 'POST', headers: { ...headers, Origin: origin, 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: ownerScope, ...extra }, body: JSON.stringify(body),
  });

  const list = createNoahMakeCandidatesApi({ open: true, cloud: true, authenticate: sessions.authenticate, shelf: catalog.rows });
  const adoption = createNoahMakeAdoptApi({ open: true, authenticate: sessions.authenticate, database: () => w.f.db, catalog, now: w.f.time });
  const words = '資料整理と書類保存を手伝って';
  assert.equal(noahMakeSearchAnswer(words).kind, 'wait');
  const shown = await (await list(get(NOAH_MAKE_TYPES_PATH))).json(), answer = noahMakeSearchAnswer(words, noahMakeEvidence(words, shown));
  assert.equal(answer.kind, 'ready');
  const typeId = answer.candidateIds[0], pick = extra => adoption(post(NOAH_MAKE_ADOPT_PATH, { typeId }, extra));
  assert.equal((await pick({ [OWNER_SCOPE_HEADER]: '' })).status, 409);
  const adopted = await pick(); assert.equal(adopted.status, 200);
  const { id } = await adopted.json();
  assert.equal((await (await pick()).json()).id, id);
  assert.deepEqual([w.builds, w.starts, w.confirmed], [[], [], []]);

  const personal = createNoahPersonalAgentsApi({ db: w.f.db, authenticate: sessions.authenticate,
    authorizeBuild: async () => assert.fail('adoption must not call the build authorization'),
    runtime: async () => assert.fail('adoption must not build') });
  const detail = async () => (await (await personal(get('/api/noah/personal-agents?id=' + id))).json());
  const { agent } = await detail();
  assert.equal(agent.id, id); assert.equal(agent.trial, 'untested'); assert.equal(agent.hands, undefined);
  assert.equal(agent.typeExamplePassed, true);
  assert.match(agent.build.instructions, /運営が試した手順/u);

  w.authorize = async (_owner, _project, _action, _digest, confirm) => {
    if (!confirm) throw new NoahAgentError('本人の確認が必要', 409);
  };
  const cloud = createNoahCloudApi({ ...w.base, authenticate: sessions.authenticate });
  const target = { projectId: NOAH_EVE_HERMES_PROJECT, personalAgentId: id };
  const operate = body => cloud(post('/api/noah/cloud-agents', { ...target, ...body }));
  const connectionId = crypto.randomUUID(), jobId = crypto.randomUUID();
  assert.equal((await operate({ action: 'connect', id: connectionId, confirm: false })).status, 409);
  assert.equal((await operate({ action: 'connect', id: connectionId, confirm: true })).status, 202);
  const start = { action: 'start', connectionId, jobId, prompt: '仕事で使う材料の一文です。' };
  assert.equal((await operate({ ...start, confirm: false })).status, 409);
  const tooSoon = await operate({ ...start, confirm: true });
  assert.equal(tooSoon.status, 409);
  assert.match((await tooSoon.json()).error, /試験に通っていません/u);
  assert.equal(w.starts.length, 0);
  const retryApi = createEveTrialRetryApi({ db: w.f.db, open: false, typeTrialOpen: true, authenticate: sessions.authenticate });
  const retry = (jobId) => retryApi(post(EVE_RETRIAL_PATH, { id, confirm: true, ...(jobId ? { jobId } : {}) }));
  assert.equal((await retry(crypto.randomUUID())).status, 404, '型の例題だけでは本人用の試験に合格しない');
  const firstTest = await (await retry()).json();
  assert.equal(firstTest.state, 'start');
  const trial = { ...start, jobId: firstTest.jobId, prompt: eveOneTapTrialInput(agent), confirm: true };
  w.text = () => '合格条件の見出しが無い試行';
  assert.equal((await operate(trial)).status, 202);
  await cloud(get('/api/noah/cloud-agents?' + new URLSearchParams({ ...target, jobId: trial.jobId })));
  assert.equal((await (await retry(trial.jobId)).json()).state, 'failed');
  assert.equal((await detail()).agent.trial, 'untested');
  const second = await (await retry()).json();
  assert.equal(second.state, 'start'); assert.notEqual(second.jobId, firstTest.jobId);
  w.text = () => GOOD;
  assert.equal((await operate({ ...trial, jobId: second.jobId })).status, 202);
  await cloud(get('/api/noah/cloud-agents?' + new URLSearchParams({ ...target, jobId: second.jobId })));
  assert.equal((await (await retry(second.jobId)).json()).state, 'passed');
  assert.equal((await detail()).agent.trial, 'passed');
  assert.equal((await (await pick()).json()).id, id);
  assert.equal((await detail()).agent.trial, 'passed', '保存の再送が試運転の結果を上書きしない');
  const started = await operate({ ...start, confirm: true });
  assert.equal(started.status, 202, JSON.stringify(await started.clone().json()));
  const result = await cloud(get('/api/noah/cloud-agents?' + new URLSearchParams({ ...target, jobId })));
  assert.equal((await result.json()).job.result.text, GOOD);
  const replay = await operate({ ...start, confirm: true });
  assert.equal((await replay.json()).job.result.text, GOOD);
  assert.deepEqual(w.starts.map(body => [body.jobId, body.purpose, body.personalAgentId, body.model]),
    [trial.jobId, second.jobId, jobId].map(job => [job, NOAH_PERSONAL_TEXT_PURPOSE, id, NOAH_CLOUD_MODEL]));
  assert.deepEqual(new Set((await detail()).jobs.map(job => job.id)), new Set([jobId, trial.jobId, second.jobId]));
  w.f.advance(NOAH_BROWSER_SESSION_SECONDS * 1000);
  assert.equal((await pick()).status, 401);
  assert.equal((await personal(get('/api/noah/personal-agents?id=' + id))).status, 401);
  assert.equal((await w.agents(owner)).length, 1);
});

void test('後から型を届ける場合もブラウザの日次登録枠を守り、枠が戻った時に一度だけ差し出す', async t => {
  const w = world(t), shelf = createEveNeedShelf(w.bucket), owner = 'noah-browser:' + 'd'.repeat(64);
  await w.ask(owner);
  const parts = operatorCells().map(operatorPart);
  for (const part of parts) await shelf.addCell(part);
  await shelf.addType(await operatorType(parts));
  const tomorrow = (Math.floor(w.f.time() / DAY) + 1) * DAY;
  w.f.sql.prepare("INSERT INTO rockstar_account_rate_limits(request_key, window, attempts) VALUES ('noah-quota:agents', ?, ?)").run(tomorrow / MINUTE, NOAH_BROWSER_DAILY.agents);
  await w.tick();
  assert.equal((await w.view(owner))[0].text, '次の受付枠を待っています。');
  assert.equal((await w.agents(owner)).length, 0);
  assert.deepEqual(w.notified, []);
  w.f.advance(DAY);
  await w.tick();
  await w.tick();
  assert.equal((await w.view(owner))[0].state, 'offered');
  assert.equal((await w.agents(owner)).length, 1);
  assert.equal(w.notified.length, 1);
  assert.equal((await w.agents(owner))[0].noahAutomation.value.trial, 'untested');
  assert.deepEqual([w.builds, w.starts], [[], []]);
});
