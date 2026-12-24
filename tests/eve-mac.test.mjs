import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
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
