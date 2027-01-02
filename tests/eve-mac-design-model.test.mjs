import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { engineeringModels } from '../lib/eve-agent-engineering.ts';
import { operationRunner } from '../scripts/eve-operation.mjs';
import {
  designModelFromHeader,
  eveMacServer,
} from '../scripts/eve-mac.mjs';
import { exportDesign } from '../scripts/eve-mac-plan.ts';

const design = {
  name: '担当別に整理',
  summary: '会議の後に整理',
  input: '原稿',
  role: '担当を抽出',
  outcome: '本人に一覧を返す',
  acceptance: '未定欄がある時は未定と書く',
};
const signal = new AbortController().signal;
const modelRow = (name) => {
  const model = engineeringModels.find((row) => row.id === name);
  assert.ok(model, name);
  return { name: model.id, digest: model.digest, size: model.bytes };
};

void test('design model header accepts auto and only the two approved tags', () => {
  assert.equal(designModelFromHeader(undefined), 'auto');
  assert.equal(designModelFromHeader('auto'), 'auto');
  assert.equal(designModelFromHeader('qwen3:4b'), 'qwen3:4b');
  assert.equal(designModelFromHeader('qwen2.5:1.5b'), 'qwen2.5:1.5b');
  for (const value of ['', 'qwen2.5-tools:1.5b-v1', 'codex', ['qwen3:4b']])
    assert.equal(designModelFromHeader(value), null);
});

void test('explicit local model filters live inventory and never falls back', async () => {
  const runner = operationRunner(
    { localOnly: true, localModel: 'qwen3:4b' },
    {
      available: async () => ({
        installed: [modelRow('qwen3:4b'), modelRow('qwen2.5:1.5b')],
        maxModelBytes: Number.MAX_SAFE_INTEGER,
        codex: false,
        claude: false,
      }),
      shelf: async () => null,
    },
  );
  assert.equal((await runner.select('plan', signal)).model, 'qwen3:4b');

  const missing = operationRunner(
    { localOnly: true, localModel: 'qwen3:4b' },
    {
      available: async () => ({
        installed: [modelRow('qwen2.5:1.5b')],
        maxModelBytes: Number.MAX_SAFE_INTEGER,
        codex: false,
        claude: false,
      }),
      shelf: async () => null,
    },
  );
  await assert.rejects(missing.select('plan', signal));
});

async function start(t, createRunner) {
  const server = eveMacServer(
    { '/': ['text/html', 'Eve'] },
    createRunner,
    async () => null,
  );
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const origin = 'http://127.0.0.1:' + server.address().port;
  const post = (body, headers = {}) => fetch(origin + '/design', {
    method: 'POST',
    headers: {
      origin,
      'x-eve-local': '1',
      'content-type': 'application/json',
      ...headers,
    },
    body: JSON.stringify(body),
  });
  return post;
}

void test('design keeps the { goal } body and passes only the header-selected model to the runner', async (t) => {
  const seen = [];
  const post = await start(t, (trace, selected) => {
    seen.push(selected);
    return {
      select: async () => ({ model: selected }),
      designAgent: async (input) => {
        assert.match(input, /会議を整理/);
        return exportDesign(design);
      },
    };
  });
  const response = await post(
    { goal: '会議を整理' },
    { 'X-Eve-Design-Model': 'qwen2.5:1.5b' },
  );
  assert.equal(response.status, 200);
  assert.deepEqual(seen, ['qwen2.5:1.5b']);
});

void test('invalid design model header is rejected without changing body validation', async (t) => {
  let created = false;
  const post = await start(t, () => {
    created = true;
    throw Error('runner must not be created');
  });
  const response = await post(
    { goal: '会議を整理' },
    { 'X-Eve-Design-Model': 'codex' },
  );
  assert.equal(response.status, 400);
  assert.equal(created, false);
});
