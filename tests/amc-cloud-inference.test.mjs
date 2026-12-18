import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import {
  cloudModels,
  withModel,
  verifyAsset,
  completionRequest,
  checkedCompletion,
} from '../scripts/amc-cloud-inference.mjs';

const contract = {
  type: 'object',
  properties: {
    verdict: { type: 'string', enum: ['accept', 'decline'] },
    reason: { type: 'string' },
  },
};
const answer = { verdict: 'accept', reason: '候補を照合済み' };
const reply = (value) => ({
  usage: { prompt_tokens: 18, completion_tokens: 9 },
  choices: [
    { finish_reason: 'stop', message: { content: JSON.stringify(value) } },
  ],
});

await test('Eve は固定したコード・多言語の2モデルから選ぶ。未知のIDでは何も起動しない', async () => {
  assert.deepEqual(
    cloudModels.map((m) => m.id),
    ['qwen2.5-coder-1.5b-instruct', 'qwen2.5-1.5b-instruct'],
  );
  for (const m of cloudModels) {
    assert.equal(new URL(m.url).origin, 'https://huggingface.co');
    assert.match(m.url, /\/resolve\/[0-9a-f]{40}\//);
    assert.match(m.sha256, /^[a-f0-9]{64}$/);
    assert.ok(m.bytes > 0 && Object.isFrozen(m));
  }
  await assert.rejects(
    withModel('.', 'other', () => assert.fail('must not start model')),
    /unknown model/,
  );
});

await test('重みと実行物は再利用時も長さとSHA-256の両方が必要', async () => {
  const file = new URL(import.meta.url);
  const data = await readFile(file);
  const bytes = data.length;
  const sha256 = createHash('sha256').update(data).digest('hex');
  await verifyAsset(file, { bytes, sha256 });
  await assert.rejects(
    verifyAsset(file, { bytes: bytes - 1, sha256 }),
    /size mismatch/,
  );
  await assert.rejects(
    verifyAsset(file, { bytes, sha256: '0'.repeat(64) }),
    /SHA-256 mismatch/,
  );
});

await test('推論は依頼ごとに独立。入力から接続先・ツール・任意の参照を渡さない', () => {
  const body = completionRequest('方針', '資料', {
    ...contract,
    $ref: 'file:///unsafe',
    tools: ['anything'],
  });
  assert.deepEqual(body.messages, [
    { role: 'system', content: '方針' },
    { role: 'user', content: '資料' },
  ]);
  assert.equal(body.cache_prompt, false);
  assert.equal(body.tools, undefined);
  assert.equal(body.response_format.schema.$ref, undefined);
  assert.equal(body.response_format.schema.additionalProperties, false);
  assert.deepEqual(body.response_format.schema.required, ['verdict', 'reason']);
  assert.throws(() =>
    completionRequest('a', 'b', {
      type: 'object',
      properties: { obj: { type: 'object' } },
    }),
  );
});

await test('推論結果は指定フィールドだけを受け取り、切断・別の選択・余分な操作を拒否する', async () => {
  assert.deepEqual(await checkedCompletion(reply(answer), contract), answer);
  for (const invalid of [
    null,
    [],
    { verdict: 'accept' },
    { ...answer, run: 'something' },
    { ...answer, reason: 3 },
    { ...answer, verdict: 'approve' },
  ]) {
    await assert.rejects(checkedCompletion(reply(invalid), contract));
  }
  const response = reply(answer);
  response.choices[0].finish_reason = 'length';
  await assert.rejects(checkedCompletion(response, contract));
  response.choices[0].finish_reason = 'stop';
  response.choices[0].message.tool_calls = [{ name: 'unexpected' }];
  await assert.rejects(checkedCompletion(response, contract));
});

await test('出力上限の1〜768をサーバーへ渡し、範囲外はモデル起動前に拒否', async () => {
  for (const n of [1, 48, 768]) {
    assert.equal(completionRequest('a', 'b', contract, n).max_tokens, n);
  }
  assert.equal(completionRequest('a', 'b', contract).max_tokens, 768);
  for (const maxTokens of [0, -1, 1.5, NaN, Infinity, 769, '7', null]) {
    await assert.rejects(
      withModel(
        '.',
        cloudModels[0].id,
        () => assert.fail('must not start model'),
        { maxTokens },
      ),
      /maxTokens/,
    );
  }
});

await test('完了・上限打ち切り・不正JSON・HTTP失敗でも本文を調べる前に実測分だけを記録', async () => {
  const recorded = [];
  const options = {
    maxTokens: 9,
    onUsage: async (usage) => recorded.push(usage),
  };
  const response = reply(answer);
  assert.deepEqual(
    await checkedCompletion(response, contract, options),
    answer,
  );
  response.choices[0].finish_reason = 'length';
  await assert.rejects(
    checkedCompletion(response, contract, options),
    /incomplete/,
  );
  response.choices[0].finish_reason = 'stop';
  response.choices[0].message.content = 'private input';
  await assert.rejects(checkedCompletion(response, contract, options), {
    message: 'AMC malformed completion',
  });
  await assert.rejects(
    checkedCompletion(response, contract, options, 400),
    /HTTP 400/,
  );
  await assert.rejects(
    checkedCompletion(response, contract, { ...options, maxTokens: 8 }),
    /limit/,
  );
  assert.deepEqual(recorded, Array(5).fill({ input: 18, output: 9 }));
});

await test('使用量の欠落や不正値はゼロに置換せず停止。計測値がゼロの出力はそのまま記録', async () => {
  const record = [];
  const options = { onUsage: (usage) => record.push(usage) };
  const response = reply(answer);
  for (const usage of [
    undefined,
    {},
    { prompt_tokens: 18 },
    { prompt_tokens: 18, completion_tokens: -1 },
    { prompt_tokens: 1.9, completion_tokens: 2 },
    { prompt_tokens: null, completion_tokens: 2 },
  ]) {
    await assert.rejects(
      checkedCompletion({ ...response, usage }, contract, options),
      /usage/,
    );
  }
  assert.deepEqual(record, []);
  response.usage.completion_tokens = 0;
  response.choices[0].finish_reason = 'length';
  await assert.rejects(
    checkedCompletion(response, contract, options),
    /incomplete/,
  );
  assert.deepEqual(record, [{ input: 18, output: 0 }]);
});
