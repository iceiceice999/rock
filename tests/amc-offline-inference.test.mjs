import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import http from 'node:http';
import os from 'node:os';
import { Readable } from 'node:stream';
import { test } from 'node:test';
import { NOAH_MODELS } from '../lib/noah-model-catalog.mjs';
import {
  offlineModels,
  withOfflineModel,
} from '../scripts/amc-offline-inference.mjs';

const [small, large] = ['qwen2.5:1.5b', 'qwen3:4b'].map((id) =>
  NOAH_MODELS.find((item) => item.id === id),
);
const tag = (model) => ({
  name: model.id,
  size: model.bytes,
  digest: model.digest,
});
const listed = { models: [tag(small)] };
const format = {
  type: 'object',
  required: ['answer', 'line'],
  additionalProperties: false,
  properties: {
    answer: { type: 'string', enum: ['A', 'B'] },
    line: { type: 'integer' },
  },
};
const message = { role: 'assistant', content: '{"answer":"A","line":7}' };
const reply = {
  model: small.id,
  message,
  done: true,
  done_reason: 'stop',
  prompt_eval_count: 18,
  eval_count: 10,
};
const ask = (onUsage, maxTokens = 48) =>
  withOfflineModel(
    '.',
    small.id,
    (infer) => infer('select', 'private data', format),
    { maxTokens, onUsage },
  );

function simulate(t, responses, memory = 16 * 1024 ** 3) {
  const calls = [];
  t.mock.method(os, 'totalmem', () => memory);
  t.mock.method(http, 'request', (options, callback) => {
    const request = new EventEmitter();
    request.end = (text) => {
      calls.push({ options, body: text && JSON.parse(text) });
      assert.ok(responses.length, 'unexpected request');
      const data = responses.shift();
      if (data instanceof Error) return request.emit('error', data);
      const response = Readable.from([Buffer.from(JSON.stringify(data))]);
      response.statusCode = data.statusCode ?? 200;
      callback(response);
    };
    return request;
  });
  return calls;
}

await test('ローカルの固定版・容量と搭載メモリの1/4を照合する', async (t) => {
  const models = [
    tag(small),
    { ...tag(large), digest: 'sha256:' + large.digest },
    { ...tag(small), name: 'codex' },
    { ...tag(small), name: 'huihui-qwen3:4b' },
  ];
  simulate(
    t,
    [
      { models },
      { models: [...models, tag(small)] },
      ...[
        { digest: 'different' },
        { size: 10 },
        { remote_host: 'outside' },
        { remote_model: 'remote' },
      ].map((change) => ({ models: [{ ...tag(small), ...change }] })),
    ],
    small.bytes * 4,
  );
  assert.deepEqual(await offlineModels(), [
    { id: small.id, bytes: small.bytes, sha256: small.digest },
  ]);
  for (let i = 0; i < 5; i++) assert.deepEqual(await offlineModels(), []);
});

await test('ローカルの固定URLにだけJSONを送り、前後で版を検査しトークン実測を返す', async (t) => {
  const calls = simulate(t, [
    { models: [{ ...tag(small), digest: 'sha256:' + small.digest }] },
    reply,
    listed,
  ]);
  const usage = [];
  assert.deepEqual(await ask((x) => usage.push(x)), { answer: 'A', line: 7 });
  assert.deepEqual(usage, [{ input: 18, output: 10 }]);
  assert.deepEqual(
    calls.map(({ options }) => options.path),
    ['/api/tags', '/api/chat', '/api/tags'],
  );
  for (const { options } of calls) {
    assert.equal(options.hostname, '127.0.0.1');
    assert.equal(options.port, 11434);
    assert.notEqual(options.agent, http.globalAgent);
    assert.deepEqual(options.agent.options.proxyEnv, {});
    assert.ok(options.signal instanceof AbortSignal);
    assert.equal(options.method, options.path === '/api/chat' ? 'POST' : 'GET');
  }
  assert.deepEqual(calls[1].body, {
    model: small.id,
    format,
    stream: false,
    think: false,
    messages: [
      { role: 'system', content: 'select' },
      { role: 'user', content: 'private data' },
    ],
    options: { temperature: 0, num_ctx: 8192, num_predict: 48 },
  });
});

await test('未許可名・不正な上限は送信前に拒否。停止や転送時も別経路に移らない', async (t) => {
  const calls = simulate(t, [
    { statusCode: 307, location: 'https://example.invalid' },
    Error('private data'),
    { models: [] },
  ]);
  for (const id of ['claude', 'codex', 'huihui-qwen3:4b', 'qwen3:cloud'])
    await assert.rejects(
      withOfflineModel('.', id, () => assert.fail('must not start model')),
      /unsupported/,
    );
  for (const max of [0, 769, -1, 1.2])
    await assert.rejects(ask(undefined, max), /maxTokens/);
  assert.equal(calls.length, 0);
  await assert.rejects(ask(), /unavailable/);
  await assert.rejects(ask(), /unavailable/);
  await assert.rejects(ask(), /missing/);
  assert.deepEqual(
    calls.map(({ options }) => options.path),
    Array(3).fill('/api/tags'),
  );
});

await test('モデルすり替え・途中終了・ツール・形式不一致でも実測のみを記録し応答を捨てる', async (t) => {
  const invalid = [
    { done: false },
    { done_reason: 'length' },
    { model: large.id },
    { message: { ...message, refusal: true } },
    { message: { ...message, tool_calls: [{}] } },
    { message: { ...message, content: '{"answer":"C","line":7}' } },
    { message: { ...message, content: '{"answer":"A","line":"7"}' } },
    { message: { ...message, content: 'private data' } },
  ];
  simulate(t, [
    ...invalid.flatMap((change) => [listed, { ...reply, ...change }]),
    listed,
    reply,
    { models: [] },
    listed,
    { ...reply, eval_count: undefined },
  ]);
  const usage = [];
  for (const _ of invalid)
    await assert.rejects(
      ask((x) => usage.push(x)),
      /^Error: AMC /,
    );
  await assert.rejects(
    ask((x) => usage.push(x)),
    /missing/,
  );
  await assert.rejects(
    ask((x) => usage.push(x)),
    /usage/,
  );
  assert.deepEqual(
    usage,
    Array(invalid.length + 1).fill({ input: 18, output: 10 }),
  );
});
