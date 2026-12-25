// 端末から頼んだ成果を直す（R-eve-on-device-02）。保存は、本物の自分用 Agent の入口と見せかけの D1 で確かめる。
import test from 'node:test';
import assert from 'node:assert/strict';
import childProcess, { spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { syncBuiltinESMExports } from 'node:module';
import { Socket } from 'node:net';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { engineeringModels } from '../lib/eve-agent-engineering.ts';
import { createNoahPersonalAgentsApi, PERSONAL_AGENT_CAP, personalAgents } from '../lib/noah-personal-agents.ts';
import { noahModel } from '../lib/noah-model-catalog.mjs';
import { ownerScopeFor } from '../lib/owner-intent.ts';
import { fixture } from './fixtures/noah/intake.mjs';
import { follow, nextVersionName, reviseDesign } from '../systems/rock-star-os/targets/avocado-mini/noah-lite/continue.mjs';
import { makePage } from '../systems/rock-star-os/targets/avocado-mini/noah-lite/page.mjs';
import { decideCriteria, judgeDraft, TRY_LIMIT } from '../systems/rock-star-os/targets/avocado-mini/noah-lite/until-met.mjs';

const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const owner = 'owner-a', port = 8123, origin = 'http://127.0.0.1:' + port, model = 'qwen2.5:1.5b';
const plan = { name: '文章を整える', summary: '文章を整える', input: '本人の文章', outcome: '整えた文章', acceptance: '事実を変えない', steps: [{ role: '整える', output: '整えた文章' }] };
const deviceBuild = { source: 'device', model, digest: noahModel(model).digest, instructions: '本人が渡した文章を整える。' };
const quick = { pauses: [1, 1], decide: async () => ['短い', '事実を変えない'], judge: async () => [] };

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
  assert.deepEqual([...new Set(w.calls)].sort((a, b) => (a < b ? -1 : 1)), ['GET /api/noah/personal-agents', 'POST /__noah/models/build-agent', 'POST /api/noah/personal-agents']);
});

// 後の版: 10 回の上限は、1 つの成果を自分で直して試す回数。本人が頼んだ直しの回数は止めない。
void test('eleven spoken edits add eleven versions, each with its own tries', async t => {
  const w = await world(t);
  let last = { id: id(1), edits: 0 };
  for (let n = 2; n <= 12; n++) {
    last = await w.ask(n, last);
    assert.equal(last.task, 'agent', String(n));
  }
  assert.equal(last.edits, 11);
  assert.equal((await w.list()).length, 12);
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
  assert.equal(reply.message, 'できたか確かめられませんでした。Noahで確かめてください。');
  assert.equal(saves(w.calls), 1);
  assert.equal((await w.list()).length, 1);
});

void test('nothing is saved without confirmation, for a missing Agent, or with no change', async t => {
  const w = await world(t);
  const refused = [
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
  assert.deepEqual(await w.ask(2, { ...page, edits: 10 }), { task: 'none', edits: 11 });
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

void test('every request that continues a page is counted; only a new page starts again', async () => {
  const ask = (request, edits) => follow({ request, previous: { kind: 'code', id: 'Eve-20261225-120000-abcdef.html', edits, request: '' } });
  const words = ['ボタンを赤くして', 'ゲームを速くして', 'さっき作ってくれたのを直して', '色を変えて'];
  let edits = 0;
  while (edits < 12) {
    const step = await ask(words[edits % words.length], edits);
    assert.deepEqual(step, { task: 'none', edits: edits + 1 });
    edits = step.edits;
  }
  for (const text of ['ゲームを作って', 'タイマーのアプリをつくってください']) assert.deepEqual(await ask(text, edits), { task: 'none', edits: 0 }, text);
  // 直前が無いと HTML にならない文は、直前の HTML を渡すので、続きとして数える。
  assert.deepEqual(await ask('もう一つ作って色を変えて', 3), { task: 'none', edits: 4 });
});

void test('a build reply for another owner is refused and nothing is saved', async t => {
  const other = await ownerScopeFor('owner-b');
  const w = await world(t, async ({ path }, next) =>
    path === '/__noah/models/build-agent' ? Response.json({ ownerScope: other, build: deviceBuild }) : next());
  assert.equal((await w.ask(2, { id: id(1), edits: 0 })).task, 'refused');
  assert.equal(saves(w.calls), 0);
  assert.equal((await w.list()).length, 1);
});

void test('the same number seen under another owner is not reported as made', async t => {
  const other = await ownerScopeFor('owner-b');
  let lost = false, rechecks = 0;
  const w = await world(t, async ({ method, path }, next) => {
    const response = await next();
    if (method === 'POST' && path.endsWith('personal-agents')) { lost = true; throw new TypeError('connection lost'); }
    if (!lost) return response;
    rechecks++;
    return Response.json({ ...await response.json(), ownerScope: other });
  });
  assert.equal((await w.ask(2, { id: id(1), edits: 0 })).task, 'refused');
  assert.equal(rechecks, 3);
  assert.equal(saves(w.calls), 1);
});

// tests/eve-mac.test.mjs と同じ見張り。このMacの外への通信と、別のプログラムの起動を、記録して止める。
// Ollama の決まった受け口だけを、見せかけの受け口（port）へつなぎ替える。
function onlyThisMac(t, port) {
  const outside = [];
  const stop = to => { outside.push(String(to)); throw Error('blocked by test: ' + to); };
  const realFetch = globalThis.fetch, connect = Reflect.get(Socket.prototype, 'connect');
  t.mock.method(globalThis, 'fetch', async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (url.hostname !== '127.0.0.1') stop(url.origin);
    if (url.port === '11434') url.port = String(port);
    return realFetch(url, init);
  });
  t.mock.method(Socket.prototype, 'connect', function (...args) {
    const first = Array.isArray(args[0]) ? args[0][0] : args[0];
    const to = typeof first === 'object' ? first : { host: args[1] };
    const host = to.host ?? 'localhost';
    if (!to.path && !['127.0.0.1', 'localhost'].includes(host)) stop(host);
    return connect.apply(this, args);
  });
  t.mock.method(childProcess.ChildProcess.prototype, 'spawn', ({ file }) => stop(file));
  t.mock.method(childProcess, 'spawnSync', stop);
  // 試験を動かす機械のメモリの量で、選べるモデルが変わらないようにする。
  t.mock.method(os, 'totalmem', () => 64 * 1024 ** 3);
  syncBuiltinESMExports();
  t.after(() => { t.mock.restoreAll(); syncBuiltinESMExports(); });
  return outside;
}

// 見せかけの Ollama。reply が無ければ、頼まれた項目を全部返す。
async function localModel(t, { models = engineeringModels.map(({ id: name, digest, bytes: size }) => ({ name, digest, size })), reply, answer = field => field + '新' } = {}) {
  const chats = [];
  const server = createServer(async (req, res) => {
    let text = '';
    for await (const chunk of req) text += chunk;
    if (req.url === '/api/tags') return res.end(JSON.stringify({ models }));
    const body = JSON.parse(text);
    chats.push(body.model);
    if (reply) return reply(res);
    res.end(JSON.stringify({ model: body.model, done: true, done_reason: 'stop',
      message: { content: JSON.stringify(Object.fromEntries(body.format.required.map(field => [field, answer(field)]))) } }));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.closeAllConnections(); server.close(); });
  return { chats, port: server.address().port };
}

void test('the watch records and stops a fetch and an outside CLI', async t => {
  const outside = onlyThisMac(t, 1);
  await assert.rejects(fetch('https://cloud.example.invalid/v1'), /blocked/);
  assert.throws(() => childProcess.execFile('codex', ['exec']), /blocked/);
  assert.deepEqual(outside, ['https://cloud.example.invalid', 'codex']);
});

void test('an Agent is edited by the model on this Mac only, with the runner used as shipped', async t => {
  const w = await world(t), { chats, port: at } = await localModel(t, { answer: field => field.startsWith('result') ? '満たす' : field + '新' }), outside = onlyThisMac(t, at);
  const made = await w.ask(2, { id: id(1), edits: 0 }, {}, { revise: undefined, decide: undefined, judge: undefined });
  assert.deepEqual([made.task, made.id], ['agent', id(2)]);
  assert.equal((await w.list()).find(row => row.id === id(2)).acceptance, 'acceptance新');
  // 条件を決める・直す・照らす の 3 回。全部この Mac の中のモデル。
  assert.equal(chats.length, 3);
  assert.deepEqual(outside, []);
});

for (const [name, setup, asked] of /** @type {[string, Record<string, unknown>, number][]} */ ([
  ['is missing', { models: [] }, 0],
  ['returns an error', { reply: res => res.writeHead(500).end('{}') }, 1],
  ['drops the connection', { reply: res => res.destroy() }, 1],
  ['returns a broken design', { reply: res => res.end('{}') }, 1],
])) void test('nothing goes outside and nothing is saved when the model on this Mac ' + name, async t => {
  const w = await world(t), { chats, port: at } = await localModel(t, setup), outside = onlyThisMac(t, at);
  assert.equal((await w.ask(2, { id: id(1), edits: 0 }, {}, { revise: undefined, decide: undefined, judge: undefined })).task, 'refused');
  assert.equal(chats.length, asked);
  assert.equal(saves(w.calls), 0);
  assert.deepEqual(outside, []);
});

void test('an Agent that never meets the conditions stops at ten tries, saves nothing and says what is left', async t => {
  const w = await world(t), told = [], short = [];
  const reply = await w.ask(2, { id: id(1), edits: 0 }, {}, {
    revise: async ({ plan: before, missing }) => { short.push(missing); return { ...before, summary: '直し' + short.length }; },
    judge: async ({ criteria }) => [criteria[0] + ': まだ長い'], tell: row => told.push(row),
  });
  assert.equal(TRY_LIMIT, 10);
  assert.deepEqual([reply.task, reply.message], ['refused', '10回で止めました。残り1つ: 短い: まだ長い']);
  assert.equal(short.length, 10);
  assert.deepEqual(short.slice(0, 2), [[], ['短い: まだ長い']]);
  assert.equal(saves(w.calls), 0);
  assert.equal(w.calls.includes('POST /__noah/models/build-agent'), false);
  // 作る前に条件を画面へ出す。直す時は、足りない所を出す。
  const texts = told.flatMap(row => row.text ?? []);
  assert.deepEqual(texts.slice(0, 2), ['1/10 条件: 短い／事実を変えない', '2/10 直し: 短い: まだ長い']);
  assert.ok(texts.every(text => Array.from(text).length <= 48));
});

void test('an Agent is fixed until the conditions are met, then saved once', async t => {
  const w = await world(t), told = [];
  let judged = 0;
  const made = await w.ask(2, { id: id(1), edits: 0 }, {}, { judge: async () => ++judged < 3 ? ['長い'] : [], tell: row => told.push(row) });
  assert.deepEqual([made.task, judged, saves(w.calls), (await w.list()).length], ['agent', 3, 1, 2]);
  assert.equal(told.filter(row => row.saving).length, 1);
  assert.deepEqual(told.at(-1), { saving: true });
});

void test('work ended between tries saves nothing', async t => {
  const stop = new AbortController(), w = await world(t);
  const reply = await w.ask(2, { id: id(1), edits: 0 }, {}, { signal: stop.signal, judge: async () => { stop.abort(); return ['長い']; } });
  assert.equal(reply.task, 'refused');
  assert.equal(saves(w.calls), 0);
});

const html = body => `<html><body>${body}</body></html>`;
void test('a page is fixed from its own last draft until it meets the conditions', async () => {
  const asked = [], replies = ['途中 <html><body>', html('<script>fetch("x")</script>'), html('青'), html('赤')];
  const made = await makePage({ request: '赤いボタンを作って', previous: '', tell() {}, decide: async () => ['赤いボタン'],
    ask: async (page, text) => { asked.push([page, text]); return { model: 'm', content: replies[asked.length - 1] }; },
    judge: async ({ draft }) => draft.includes('赤') ? [] : ['赤いボタン: 青いまま'] });
  assert.equal(made.content, '<!doctype html>\n' + html('赤'));
  assert.equal(made.left, undefined);
  assert.match(asked[0][1], /^赤いボタンを作って\n合格の条件: 赤いボタン$/);
  assert.match(asked[1][1], /足りない所: HTMLが最後まで/);
  assert.match(asked[2][1], /足りない所: 外への通信/);
  assert.equal(asked[3][0], '<!doctype html>\n' + html('青'));
});

void test('a page that never meets the conditions stops at ten with the reason; a shape that never comes is not kept', async () => {
  let asked = 0;
  const run = (content, judge) => makePage({ request: 'ボタンを作って', previous: '', tell() {}, decide: async () => ['赤い'], ask: async () => { asked++; return { model: 'm', content }; }, judge });
  const kept = await run(html('青'), async () => ['赤い: 青いまま']);
  assert.deepEqual([asked, kept.left, kept.content.includes('青')], [10, '10回で止めました。残り1つ: 赤い: 青いまま', true]);
  asked = 0;
  const none = await run('文だけ', async () => assert.fail('judged'));
  assert.deepEqual([asked, none.task], [10, 'refused']);
  asked = 0;
  // 断られた依頼は、くり返さない。
  await assert.rejects(run('その依頼には対応できません', async () => []));
  assert.equal(asked, 1);
});

void test('only a clear yes counts as met, and the conditions are short enough for the device', async () => {
  const runner = parts => ({ inferFields: async () => ({ parts }) });
  const signal = AbortSignal.timeout(1000), data = { request: '赤く', criteria: ['赤い', '動く'], draft: 'x' };
  assert.deepEqual(await judgeDraft(data, signal, runner({ result1: '満たす', result2: '満たす。' })), []);
  assert.deepEqual(await judgeDraft(data, signal, runner({ result1: '満たすと思うが不明', result2: 'ボタンが無い' })), ['赤い: 満たすと思うが不明', '動く: ボタンが無い']);
  const criteria = await decideCriteria('赤く', signal, runner({ condition1: 'あ'.repeat(90) + '\n', condition2: '赤い\nボタン' }));
  assert.deepEqual(criteria, ['あ'.repeat(30), '赤い ボタン']);
});
