import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { get } from 'node:https';
import childProcess from 'node:child_process';
import { createServer } from 'node:http';
import { syncBuiltinESMExports } from 'node:module';
import { Socket } from 'node:net';
import os from 'node:os';
import { engineeringModels } from '../lib/eve-agent-engineering.ts';
import {
  designAgent,
  eveMacServer,
  sendDesign,
  validGoal,
} from '../scripts/eve-mac.mjs';
import {
  exportDesign,
  fields,
  handoff,
  sections,
  validDesign,
} from '../scripts/eve-mac-plan.ts';
import { readEveExportPlan } from '../lib/eve-personal-build.ts';
const goal = { goal: '非公開の下書き' };
const design = {
  name: '担当別に整理',
  summary: '会議の後に整理',
  input: '原稿',
  role: '担当を抽出',
  outcome: '本人に一覧を返す',
  acceptance: '未定欄がある時は未定と書く',
};
const fake = {
  select: async () => ({ model: 'local' }),
  designAgent: async () => exportDesign(design),
};
const signal = new AbortController().signal;

void test('only a bounded goal is accepted; no chat, file, provider, command or delegated rights', () => {
  assert.ok(validGoal(goal));
  for (const input of [
    null,
    { goal: '  ' },
    { goal: 'x'.repeat(2801) },
    { goal: 'a\0b' },
    { ...goal, provider: 'codex' },
    { ...goal, source: 'file' },
    { ...goal, mode: 'chat' },
    { ...goal, messages: [] },
  ])
    assert.equal(validGoal(input), false);
});
void test('a single local design call keeps the requested destination and returns data only', async () => {
  let attempts = 0;
  const result = await designAgent(
    { goal: '会議後、本人の受信箱に返す' },
    signal,
    {
      async designAgent(input) {
        attempts++;
        assert.match(input, /本人の受信箱/);
        assert.doesNotMatch(input, /このMacの画面にだけ/);
        const data = exportDesign(design);
        data.messages[0].plan.steps[0].agentId = 'untrusted';
        return data;
      },
    },
  );
  assert.deepEqual(result, design);
  assert.equal(attempts, 1);
  await assert.rejects(
    designAgent(goal, signal, { designAgent: async () => ({ messages: [] }) }),
  );
});
void test('edited fields are the only specification for any receiving LLM and the Eve import', () => {
  const changed = {
    ...design,
    outcome: 'タスク別の表を本人のMacに表示',
    acceptance: '担当の不明な行は「未定」\n空欄ゼロ',
  };
  const text = handoff(changed);
  for (const key of fields) assert.ok(text.includes(changed[key]));
  assert.ok(!text.includes(design.outcome) && !text.includes(goal.goal));
  const plan = readEveExportPlan(exportDesign(changed));
  assert.equal(plan.outcome, changed.outcome);
  assert.equal(plan.acceptance, changed.acceptance);
  assert.deepEqual(plan.steps, [
    { agentId: null, role: changed.role, output: changed.outcome },
  ]);
});
void test('empty, overflow, hidden fields and provider choices cannot become a handoff', () => {
  for (const k of fields) {
    for (const value of [' ', 'bad\0data', 'x'.repeat(sections[k][1] + 1)])
      assert.equal(validDesign({ ...design, [k]: value }), false);
  }
  for (const data of [
    { ...design, model: 'x' },
    { ...design, permissions: true },
    { ...design, goal },
    [],
    null,
  ])
    assert.throws(() => handoff(data));
});
void test('no CLI before Mac confirmation, including cancellation, malformed input or stop', async () => {
  let called = 0;
  const run = async () => {
    called++;
  };
  assert.equal(await sendDesign(design, signal, async () => false, run), null);
  await assert.rejects(
    sendDesign({ ...design, extra: 1 }, signal, async () => true, run),
  );
  await assert.rejects(
    sendDesign(design, AbortSignal.abort(), async () => true, run),
  );
  assert.equal(called, 0);
});
void test('direct handoff uses the same edited document as copy, fixed recipient, no commands, no retry', async () => {
  const value = { proposal: '案', tests: '検証例' };
  const changed = { ...design, role: '担当ごとに並べる' };
  let tries = 0;
  const reply = await sendDesign(
    changed,
    signal,
    async () => true,
    async (provider, messages, schema) => {
      assert.equal(provider, 'codex');
      assert.deepEqual(messages, [{ role: 'user', content: handoff(changed) }]);
      assert.deepEqual(schema.required, ['proposal', 'tests']);
      assert.equal(schema.additionalProperties, false);
      return JSON.stringify({ ...value, other: 'hidden' });
    },
  );
  assert.deepEqual(reply, value);
  await assert.rejects(
    sendDesign(
      design,
      signal,
      async () => true,
      async () => {
        tries++;
        return '{}';
      },
    ),
  );
  assert.equal(tries, 1);
});
async function start(
  t,
  runner = fake,
  send = () => {
    throw Error('unexpected handoff');
  },
) {
  const server = eveMacServer(
    { '/': ['text/html', 'Eve'] },
    () => runner,
    send,
  );
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const origin = 'http://127.0.0.1:' + server.address().port;
  const post = (body, headers = {}, path = '/design') =>
    fetch(origin + path, {
      method: 'POST',
      headers: {
        origin,
        'x-eve-local': '1',
        'content-type': 'application/json',
        ...headers,
      },
      body: JSON.stringify(body),
    });
  return { origin, post };
}

void test('only same-origin requests can start design or handoff. Readiness never generates or sends', async (t) => {
  let made = 0,
    sent = 0;
  const { post, origin } = await start(
    t,
    {
      ...fake,
      designAgent: async () => {
        made++;
        return exportDesign(design);
      },
    },
    async () => {
      sent++;
      return null;
    },
  );
  const r = await fetch(origin);
  assert.match(r.headers.get('content-security-policy'), /connect-src 'self'/);
  assert.equal(r.headers.get('cache-control'), 'no-store');
  assert.equal((await fetch(origin + '/etc/passwd')).status, 404);
  for (const h of [
    { origin: 'https://example.com' },
    { 'x-eve-local': '0' },
    { 'content-type': 'text/plain' },
  ]) {
    assert.equal((await post(goal, h)).status, 403);
    assert.equal((await post(design, h, '/codex')).status, 403);
  }
  assert.equal((await post({ goal: 'x'.repeat(19000) })).status, 413);
  assert.equal((await post({ ...goal, execute: true })).status, 400);
  assert.equal(
    (await post({ ...design, provider: 'other' }, {}, '/codex')).status,
    400,
  );
  assert.equal((await post(goal, {}, '/ask')).status, 404);
  assert.equal((await post(null, {}, '/ready')).status, 200);
  assert.equal(made, 0);
  assert.deepEqual((await (await post(goal)).json()).design, design);
  assert.equal(made, 1);
  assert.equal(sent, 0);
  assert.equal((await post(design, {}, '/codex')).status, 403);
  assert.equal(sent, 1);
});
void test('overlaps and failures never retry or leak private input', async (t) => {
  const entered = Promise.withResolvers(),
    resume = Promise.withResolvers();
  let attempts = 0;
  const { post } = await start(t, {
    designAgent: async () => {
      attempts++;
      entered.resolve();
      await resume.promise;
      throw Error('private-input');
    },
  });
  const first = post(goal);
  await entered.promise;
  assert.equal((await post(goal)).status, 409);
  assert.equal((await post(design, {}, '/codex')).status, 409);
  resume.resolve();
  const r = await first;
  assert.equal(r.status, 503);
  assert.doesNotMatch(await r.text(), /private-input/);
  assert.equal(attempts, 1);
});

// 行き先で見張る。このMacの外への通信と、外のCLIを含む別のプログラムの起動は、記録して止める。
// Ollama の決まった受け口だけを、試験の中の見せかけの受け口（port）へつなぎ替える。
function onlyThisMac(t, port, deadline) {
  const outside = [];
  const stop = (to) => {
    outside.push(String(to));
    throw Error('blocked by test: ' + to);
  };
  const inside = (host) =>
    ['127.0.0.1', 'localhost', '[::1]', '::1'].includes(host);
  const { fetch: realFetch } = globalThis;
  t.mock.method(globalThis, 'fetch', async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (!inside(url.hostname)) stop(url.origin);
    if (url.port === '11434') url.port = String(port);
    return realFetch(url, init);
  });
  // fetch を通らない通信（http・https・tls）と、転送された先もここを通る。
  const connect = Reflect.get(Socket.prototype, 'connect');
  t.mock.method(Socket.prototype, 'connect', function (...args) {
    const first = Array.isArray(args[0]) ? args[0][0] : args[0];
    const to = typeof first === 'object' ? first : { host: args[1] };
    const host = typeof to.host === 'string' ? to.host : 'localhost';
    if (!to.path && !inside(host)) stop(host);
    return connect.apply(this, args);
  });
  t.mock.method(childProcess.ChildProcess.prototype, 'spawn', ({ file }) =>
    stop(file),
  );
  t.mock.method(childProcess, 'spawnSync', stop);
  // 試験を動かす機械のメモリの量で、選べるモデルが変わらないようにする。
  t.mock.method(os, 'totalmem', () => 64 * 1024 ** 3);
  syncBuiltinESMExports();
  t.after(() => {
    t.mock.restoreAll();
    syncBuiltinESMExports();
  });
  // 本物の時間切れの道を通す。待つ長さだけを短くする。
  const timeout = Reflect.get(AbortSignal, 'timeout');
  t.mock.method(AbortSignal, 'timeout', (ms) =>
    timeout.call(AbortSignal, ms === deadline ? 60 : ms),
  );
  return outside;
}

// 見せかけの Ollama。reply が無ければ、頼まれた項目を answers から返す。
async function localModel(t, answers, { tags, reply } = {}) {
  const chats = [];
  const server = createServer(async (req, res) => {
    let text = '';
    for await (const chunk of req) text += chunk;
    if (req.url === '/api/tags') {
      const models =
        tags ??
        engineeringModels.map(({ id, digest, bytes }) => ({
          name: id,
          digest,
          size: bytes,
        }));
      return res.end(JSON.stringify({ models }));
    }
    const body = JSON.parse(text);
    chats.push(body);
    const done = {
      model: body.model,
      done: true,
      done_reason: 'stop',
      message: {
        content: JSON.stringify(
          Object.fromEntries(body.format.required.map((k) => [k, answers[k]])),
        ),
      },
    };
    if (reply) return reply(res, done);
    res.end(JSON.stringify(done));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  return { chats, server, port: server.address().port };
}

// 差し替えを渡さず、Mac の Eve が起動する時と同じ組み立てで動かす。
async function startAsShipped(t) {
  const server = eveMacServer({ '/': ['text/html', 'Eve'] });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const origin = 'http://127.0.0.1:' + server.address().port;
  return (path, body) =>
    fetch(origin + path, {
      method: 'POST',
      headers: {
        origin,
        'x-eve-local': '1',
        'content-type': 'application/json',
      },
      body: JSON.stringify(body),
    });
}

void test('見張りは、fetch・https・外のCLIのどの道でも、外への呼び出しを記録して止める', async (t) => {
  const outside = onlyThisMac(t, 1);
  await assert.rejects(fetch('https://cloud.example.invalid/v1'), /blocked/);
  assert.throws(() => get('https://api.example.invalid/'), /blocked/);
  assert.throws(() => childProcess.execFile('codex', ['exec']), /blocked/);
  assert.throws(() => childProcess.spawnSync('claude'), /blocked/);
  assert.deepEqual(outside, [
    'https://cloud.example.invalid',
    'api.example.invalid',
    'codex',
    'claude',
  ]);
});

void test('外への通信を全部止めても、端末の中のモデルだけでAgentモードの設計が最後まで終わる', async (t) => {
  const { chats, port } = await localModel(t, design);
  const outside = onlyThisMac(t, port);
  const post = await startAsShipped(t);
  const ready = await post('/ready', null);
  assert.equal(ready.status, 200);
  assert.equal(chats.length, 0);
  const res = await post('/design', goal);
  assert.equal(res.status, 200);
  const made = await res.json();
  assert.deepEqual(made.design, design);
  // 画面に出たモデルの名前は、実際に端末の中で頼んだモデルと同じ。
  assert.equal(made.model, (await ready.json()).model);
  assert.deepEqual(
    chats.map((c) => c.model),
    [made.model],
  );
  assert.match(chats[0].messages.at(-1).content, /非公開の下書き/);
  // 出来た設計は、そのまま書き出しと引き継ぎの文書に使える。
  assert.equal(
    readEveExportPlan(exportDesign(made.design)).outcome,
    design.outcome,
  );
  assert.ok(handoff(made.design).includes(design.acceptance));
  assert.deepEqual(outside, []);
});

const notReady = /Ollamaを起動し、端末モデルの準備を確認/;
const notMade = /設計書を完成できませんでした/;
const content = (text) => (res, done) =>
  res.end(JSON.stringify({ ...done, message: { content: text } }));
const localFailures = [
  { name: 'Ollamaにつながらない', closed: true, error: notReady, chats: 0 },
  { name: 'モデルが無い', tags: [], error: notReady, chats: 0 },
  {
    // Ollama の名前でも、クラウドで動く物は端末の中のモデルではない。
    name: 'クラウドで動くモデルしか無い',
    tags: [{ name: 'example:480b-cloud', digest: 'f'.repeat(64), size: 1 }],
    error: notReady,
    chats: 0,
  },
  {
    name: '途中で切れる',
    reply: (res) => res.destroy(),
  },
  {
    name: 'エラーを返す',
    reply: (res) => res.writeHead(500).end('{}'),
  },
  {
    name: '外へ転送しようとする',
    reply: (res) =>
      res
        .writeHead(307, { location: 'https://cloud.example.invalid/api/chat' })
        .end(),
  },
  { name: '応答がJSONではない', reply: (res) => res.end('<html>') },
  { name: '設計がJSONではない', reply: content('設計しました') },
  { name: '設計の項目が足りない', reply: content('{"name":"案"}') },
  { name: '設計が空', reply: content('') },
  {
    name: 'モデルが断る',
    reply: content(JSON.stringify({ ...design, role: 'お手伝いできません' })),
  },
  {
    name: '書き終わらない',
    reply: (res, done) =>
      res.end(JSON.stringify({ ...done, done_reason: 'length' })),
  },
  { name: 'モデルの時間切れ', reply: () => {}, deadline: 180000 },
  { name: '依頼全体の時間切れ', reply: () => {}, deadline: 190000 },
];
async function failsOnThisMac(t, failure) {
  const model = await localModel(t, design, failure);
  if (failure.closed) {
    model.server.close();
    await once(model.server, 'close');
  }
  const outside = onlyThisMac(t, model.port, failure.deadline);
  const post = await startAsShipped(t);
  const res = await post('/design', goal);
  assert.equal(res.status, 503);
  const body = await res.json();
  assert.deepEqual(Object.keys(body), ['error']);
  assert.match(body.error, failure.error ?? notMade);
  assert.equal(model.chats.length, failure.chats ?? 1);
  assert.deepEqual(outside, []);
}
void test('端末の中のモデルが失敗したら、外へ1回も送らず、失敗を本人に返す', async (t) => {
  for (const failure of localFailures)
    await t.test(failure.name, (t) => failsOnThisMac(t, failure));
});

void test('クラウドの鍵と行き先が環境にあっても、端末の中の失敗を外へ回さない', async (t) => {
  const cloud = {
    OPENAI_API_KEY: 'dummy-for-test',
    ANTHROPIC_API_KEY: 'dummy-for-test',
    OPENAI_BASE_URL: 'https://cloud.example.invalid/v1',
    ANTHROPIC_BASE_URL: 'https://cloud.example.invalid',
    OLLAMA_API_KEY: 'dummy-for-test',
    OLLAMA_HOST: 'https://cloud.example.invalid',
  };
  const before = Object.keys(cloud).map((key) => [key, process.env[key]]);
  t.after(() => {
    for (const [key, value] of before)
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
  });
  Object.assign(process.env, cloud);
  for (const failure of localFailures)
    await t.test(failure.name, (t) => failsOnThisMac(t, failure));
});
