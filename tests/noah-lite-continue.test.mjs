// 端末から頼んだ成果を直す（R-eve-on-device-02）。保存は、本物の自分用 Agent の入口と見せかけの D1 で確かめる。
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createNoahPersonalAgentsApi, PERSONAL_AGENT_CAP, personalAgents } from '../lib/noah-personal-agents.ts';
import { noahModel } from '../lib/noah-model-catalog.mjs';
import { ownerScopeFor } from '../lib/owner-intent.ts';
import { fixture } from './fixtures/noah/intake.mjs';
import { EDIT_LIMIT, follow, nextVersionName, reviseDesign } from '../systems/rock-star-os/targets/avocado-mini/noah-lite/continue.mjs';

const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const owner = 'owner-a', port = 8123, origin = 'http://127.0.0.1:' + port, model = 'qwen2.5:1.5b';
const plan = { name: '文章を整える', summary: '文章を整える', input: '本人の文章', outcome: '整えた文章', acceptance: '事実を変えない', steps: [{ role: '整える', output: '整えた文章' }] };
const deviceBuild = { source: 'device', model, digest: noahModel(model).digest, instructions: '本人が渡した文章を整える。' };
const quick = { pauses: [1, 1] };

async function world(t, intercept = async (_, next) => next()) {
  const f = fixture(t), ownerScope = await ownerScopeFor(owner), calls = [];
  const api = createNoahPersonalAgentsApi({ db: f.db, authenticate: async () => owner, authorizeBuild: async () => {}, runtime: async () => { throw Error('cloud'); } });
  const transport = (url, init) => {
    const path = new URL(url).pathname, method = init.method ?? 'GET';
    assert.equal(new URL(url).origin, origin);
    assert.equal(init.redirect, 'error');
    init.signal.throwIfAborted();
    calls.push(method + ' ' + path);
    return intercept({ path, method, calls }, async () => {
      if (path === '/__noah/models/build-agent') return Response.json({ ownerScope, build: deviceBuild });
      assert.equal(path, '/api/noah/personal-agents');
      return api(new Request(url, init));
    });
  };
  const store = personalAgents(f.db);
  await store.create(owner, store.record(id(1), { ...plan, build: deviceBuild }, plan.name), 32);
  let turn = 0;
  const revise = async ({ plan: before }) => ({ ...before, acceptance: '事実を変えない。直し' + ++turn });
  const ask = (n, previous, fields = {}, options = {}) => follow(
    { request: 'もっと短く直して', previous: { kind: 'agent', request: '', ...previous }, utterance: id(n), port, confirm: true, ...fields },
    'synthetic', { transport, revise, ...quick, ...options });
  const fill = async count => { for (let n = 0; n < count; n++) await store.create(owner, store.record(id(100 + n), { ...plan, build: deviceBuild }, plan.name), PERSONAL_AGENT_CAP); };
  return { ask, calls, fill, list: async () => (await store.list(owner)).map(row => ({ id: row.id, ...row.noahAutomation.value })) };
}
const saves = calls => calls.filter(call => call === 'POST /api/noah/personal-agents').length;

void test('three edits add three versions and leave every earlier version unchanged', async t => {
  const w = await world(t);
  const original = (await w.list())[0];
  let last = { id: id(1), edits: 0 };
  for (const n of [2, 3, 4]) {
    const made = await w.ask(n, last);
    assert.deepEqual([made.task, made.id, made.edits], ['agent', id(n), n - 1]);
    last = made;
  }
  const rows = await w.list();
  assert.equal(rows.length, 4);
  assert.deepEqual(rows.find(row => row.id === id(1)), original);
  assert.deepEqual(rows.map(row => row.name).sort(), ['文章を整える', '文章を整える（2版）', '文章を整える（3版）', '文章を整える（4版）']);
  assert.equal(new Set(rows.map(row => row.acceptance)).size, 4);
  // 公開・接続・実行の入口は、一度も呼ばない。
  assert.deepEqual([...new Set(w.calls)].sort(), ['GET /api/noah/personal-agents', 'POST /__noah/models/build-agent', 'POST /api/noah/personal-agents']);
});

void test('ten edits add ten versions and the eleventh adds none', async t => {
  const w = await world(t);
  let last = { id: id(1), edits: 0 };
  for (let n = 2; n <= EDIT_LIMIT + 1; n++) {
    last = await w.ask(n, last);
    assert.equal(last.task, 'agent', String(n));
  }
  assert.equal(last.edits, EDIT_LIMIT);
  assert.equal((await w.ask(EDIT_LIMIT + 2, last)).task, 'refused');
  assert.equal((await w.list()).length, EDIT_LIMIT + 1);
});

void test('the same utterance twice, in turn or at once, makes one version', async t => {
  const w = await world(t);
  const last = { id: id(1), edits: 0 };
  const both = await Promise.all([w.ask(2, last), w.ask(2, last)]);
  assert.deepEqual(both.map(row => row.id), [id(2), id(2)]);
  assert.equal((await w.ask(2, last)).id, id(2));
  assert.equal((await w.list()).length, 2);
});

void test('a lost reply is checked by the same number and never sent again', async t => {
  const w = await world(t, async ({ path, method }, next) => {
    const response = await next();
    if (method === 'POST' && path.endsWith('personal-agents')) throw new TypeError('connection lost');
    return response;
  });
  assert.equal((await w.ask(2, { id: id(1), edits: 0 })).id, id(2));
  assert.equal(saves(w.calls), 1);
  assert.equal((await w.list()).length, 2);
});

void test('a version saved just as the time ran out is still found by its number', async t => {
  const stop = new AbortController();
  const w = await world(t, async ({ path, method }, next) => {
    const response = await next();
    if (method === 'POST' && path.endsWith('personal-agents')) { stop.abort(); throw stop.signal.reason; }
    return response;
  });
  assert.equal((await w.ask(2, { id: id(1), edits: 0 }, {}, { signal: stop.signal })).id, id(2));
  assert.equal(saves(w.calls), 1);
});

void test('a full list is refused before any model runs', async t => {
  const w = await world(t);
  await w.fill(PERSONAL_AGENT_CAP - 1);
  const reply = await w.ask(2, { id: id(1), edits: 0 }, {}, { revise: async () => assert.fail('model ran') });
  assert.match(reply.message, /上限/);
  assert.deepEqual(w.calls, ['GET /api/noah/personal-agents']);
});

void test('the command never prints the cookie or the request', () => {
  const script = fileURLToPath(new URL('../systems/rock-star-os/targets/avocado-mini/noah-lite/continue.mjs', import.meta.url));
  const run = (input, cookie) => {
    const { NOAH_LOCAL_COOKIE: _, ...env } = process.env;
    return spawnSync(process.execPath, ['--experimental-strip-types', script], { input, encoding: 'utf8', env: { ...env, ...(cookie ? { NOAH_LOCAL_COOKIE: cookie } : {}) } });
  };
  const data = { request: '秘密の文を直して', previous: { kind: 'agent', id: id(1), edits: 0, request: '前の秘密' }, utterance: id(2), port: 1, confirm: true };
  for (const cookie of [undefined, 'synthetic-cookie']) {
    const result = run(JSON.stringify(data), cookie);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(JSON.parse(result.stdout).task, 'refused');
    assert.doesNotMatch(result.stdout + result.stderr, /秘密|synthetic-cookie/);
  }
  for (const input of ['{秘密', JSON.stringify({ ...data, request: '秘密'.repeat(30) }), JSON.stringify({ ...data, previous: '<html>秘密</html>' })]) {
    const result = run(input, 'synthetic-cookie');
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    assert.doesNotMatch(result.stderr, /秘密|synthetic-cookie/);
  }
});

void test('a save that never arrived is reported as unconfirmed, not as made', async t => {
  const w = await world(t, async ({ path, method }, next) => {
    if (method === 'POST' && path.endsWith('personal-agents')) throw new TypeError('private text');
    return next();
  });
  const reply = await w.ask(2, { id: id(1), edits: 0 });
  assert.equal(reply.task, 'refused');
  assert.doesNotMatch(reply.message, /private/);
  assert.equal(saves(w.calls), 1);
  assert.equal((await w.list()).length, 1);
});

void test('nothing is saved past the limit, without confirmation, for a missing Agent, or with no change', async t => {
  const w = await world(t);
  assert.equal(EDIT_LIMIT, 10);
  const refused = [
    await w.ask(2, { id: id(1), edits: 10 }),
    await w.ask(2, { id: id(1), edits: 0 }, { confirm: false }),
    await w.ask(2, { id: id(9), edits: 0 }),
    await w.ask(1, { id: id(1), edits: 0 }),
    await w.ask(2, { id: id(1), edits: 0 }, { port: null }),
    await w.ask(2, { id: id(1), edits: 0 }, {}, { revise: async ({ plan: same }) => same }),
    await w.ask(2, { id: id(1), edits: 0 }, {}, { revise: async () => { throw Error('private text'); } }),
  ];
  for (const row of refused) assert.deepEqual([row.task, /private/.test(row.message)], ['refused', false]);
  assert.equal(saves(w.calls), 0);
  assert.equal((await w.list()).length, 1);
  await assert.rejects(w.ask(2, { id: id(1), edits: -1 }));
});

void test('a page keeps its own path and count; new work and questions are not edits', async t => {
  const w = await world(t);
  const page = { kind: 'code', id: 'Eve-20261225-120000-abcdef.html' };
  assert.deepEqual(await w.ask(2, { ...page, edits: 3 }), { task: 'none', edits: 4 });
  assert.equal((await w.ask(2, { ...page, edits: 10 })).task, 'refused');
  assert.deepEqual(await w.ask(2, { ...page, edits: 10 }, { request: 'カウンターを作って' }), { task: 'none', edits: 0 });
  assert.deepEqual(await w.ask(2, { id: id(1), edits: 10 }, { request: '直し方を教えて' }), { task: 'none', edits: 0 });
  assert.equal(w.calls.length, 0);
});

void test('the design keeps its shape and hands, and names count up', async () => {
  let seen;
  const runner = { inferFields: async (messages, _signal, fields, operation) => {
    seen = { messages, operation };
    return { parts: Object.fromEntries(fields.map(field => [field, field + '新'])) };
  } };
  const hands = ['earn.sources.read'];
  const next = await reviseDesign({ plan: { ...plan, hands }, request: '短く', before: '' }, AbortSignal.timeout(1000), runner);
  assert.equal(seen.operation, 'plan');
  assert.match(seen.messages[1].content, /短く/);
  assert.deepEqual(next, { name: plan.name, summary: 'summary新', input: 'input新', outcome: 'outcome新', acceptance: 'acceptance新', steps: [{ role: 'role1新', output: 'output1新' }], hands });
  assert.equal(nextVersionName('整える'), '整える（2版）');
  assert.equal(nextVersionName('整える（9版）'), '整える（10版）');
});
