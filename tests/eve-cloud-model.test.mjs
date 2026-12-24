import test from 'node:test';
import assert from 'node:assert/strict';
import { selectCloudModels } from '../scripts/eve-cloud-model.mjs';

const coder = 'qwen2.5-coder-1.5b-instruct';
const general = 'qwen2.5-1.5b-instruct';
const code = 'ACBA';
const writing = 'BACA';

function simulate(work, candidates, log = []) {
  let time = 0;
  return selectCloudModels({
    models: Object.keys(candidates).map((id) => ({ id })),
    work,
    directory: 'local-pins',
    now: () => time,
    async withModel(directory, id, run, { onUsage, maxTokens }) {
      const { answers, ms = 12, error, usage } = candidates[id];
      if (error) throw error;
      let i = 0;
      time += 10000;
      return run(async (system, prompt, schema) => {
        log.push({ directory, id, system, prompt, schema, maxTokens });
        if (usage?.[i]) onUsage(usage[i]);
        time += Array.isArray(ms) ? ms[i] : ms;
        const answer = answers[i++];
        return typeof answer === 'string' ? { answer } : answer;
      });
    },
  });
}

await test('Eve gives the same four independent probes to both models and keeps only timings and scores', async () => {
  const log = [];
  const result = await simulate(
    'code',
    {
      [general]: { answers: code, ms: [8, 12, 25, 45] },
      [coder]: { answers: code },
    },
    log,
  );
  assert.equal(log.length, 8);
  assert.deepEqual(
    log.slice(0, 4).map((x) => x.prompt),
    log.slice(4).map((x) => x.prompt),
  );
  assert.equal(new Set(log.map((x) => x.prompt)).size, 4);
  for (const { directory, schema, prompt, maxTokens } of log) {
    assert.equal(maxTokens, 48);
    assert.equal(directory, 'local-pins');
    assert.deepEqual(schema.properties.answer.enum, ['A', 'B', 'C']);
    assert.deepEqual(schema.required, ['answer']);
    assert.equal(JSON.stringify(result).includes(prompt), false);
  }
  assert.deepEqual(result.scores[0], {
    id: general,
    owner: { passed: 2, total: 2, medianMs: 10, usage: null },
    reviewer: { passed: 2, total: 2, medianMs: 35, usage: null },
  });
  assert.equal(result.owner.id, coder);
  assert.equal(result.reviewer.id, general);
  assert.match(result.reviewer.reason, /異なるモデル/);
});

await test('Eve uses the writing probes and prefers the generalist for tied writing results regardless of inventory order', async () => {
  for (const order of [
    [coder, general],
    [general, coder],
  ]) {
    const candidates = Object.fromEntries(
      order.map((id) => [id, { answers: writing }]),
    );
    const result = await simulate('writing', candidates);
    assert.equal(result.owner.id, general);
    assert.match(result.owner.reason, /文章修正.*2\/2.*汎用/);
    assert.equal(result.reviewer.id, coder);
  }
});

await test('Quality beats speed and specialty. Reviewer quality beats model diversity', async () => {
  const result = await simulate('code', {
    [coder]: { answers: 'AABB' },
    [general]: { answers: code, ms: 3500 },
  });
  assert.equal(result.owner.id, general);
  assert.equal(result.reviewer.id, general);
  assert.match(result.owner.reason, /3500ms/);
  assert.equal(result.scores[0].reviewer.passed, 1);
});

await test('Latency breaks ties, but review selects a different equally qualified candidate', async () => {
  const result = await simulate('code', {
    [coder]: { answers: code, ms: 3100 },
    [general]: { answers: code, ms: 460 },
  });
  assert.equal(result.owner.id, general);
  assert.match(result.owner.reason, /応答が最短/);
  assert.equal(result.reviewer.id, coder);
});

await test('An unavailable model or invalid output cannot win and raw messages never reach score records', async () => {
  for (const failure of [
    { error: Error('PRIVATE detail') },
    { answers: [{ answer: 'A', detail: 'PRIVATE' }] },
  ]) {
    const result = await simulate('code', {
      [coder]: failure,
      [general]: { answers: code },
    });
    assert.equal(result.owner.id, general);
    assert.equal(result.reviewer.id, general);
    assert.equal(result.scores[0].owner.medianMs, null);
    assert.equal(JSON.stringify(result).includes('PRIVATE'), false);
  }
});

await test('Each stage must have a qualifying candidate and cancellation is not a fallback request', async () => {
  await assert.rejects(
    simulate('code', { [coder]: { answers: 'BCAC' } }),
    /コード検収/,
  );
  await assert.rejects(
    simulate('code', { [coder]: { answers: 'BBBB' } }),
    /コード修正/,
  );
  await assert.rejects(simulate('writing', {}), /文章修正/);
  await assert.rejects(simulate('constructor', {}), /比較対象/);
  const log = [];
  await assert.rejects(
    simulate(
      'code',
      {
        [coder]: { error: new DOMException('stop', 'AbortError') },
        [general]: { answers: code },
      },
      log,
    ),
    { name: 'AbortError' },
  );
  assert.equal(log.length, 0);
  await assert.rejects(
    selectCloudModels({ work: 'code', models: [{ id: coder }, { id: coder }] }),
    /重複/,
  );
});

await test('Eve measures input and output separately per stage and minimizes total tokens before latency', async () => {
  const result = await simulate('code', {
    [general]: {
      answers: code,
      ms: 3200,
      usage: [
        { input: 23, output: 5 },
        { input: 24, output: 4 },
        { input: 64, output: 9 },
        { input: 70, output: 10 },
      ],
    },
    [coder]: {
      answers: code,
      ms: 10,
      usage: Array(4).fill({ input: 20, output: 12 }),
    },
  });
  assert.deepEqual(result.scores[0].owner.usage, { input: 47, output: 9 });
  assert.deepEqual(result.scores[0].reviewer.usage, { input: 134, output: 19 });
  assert.equal(result.owner.id, general);
  assert.match(result.owner.reason, /入力47・出力9.*トークンが最少/);
  assert.equal(result.reviewer.id, coder);
});

await test('Quality and independent review outrank token savings', async () => {
  const cheap = { ms: 10, usage: Array(4).fill({ input: 8, output: 5 }) };
  const expensive = {
    ms: 2300,
    usage: Array(4).fill({ input: 89, output: 20 }),
  };
  const result = await simulate('code', {
    [coder]: { answers: 'AABA', ...cheap },
    [general]: { answers: code, ...expensive },
  });
  assert.equal(result.owner.id, general);
  const tied = await simulate('code', {
    [coder]: { answers: code, ...cheap },
    [general]: { answers: code, ...expensive },
  });
  assert.equal(tied.reviewer.id, general);
});

await test('Partial, invalid and missing usage do not count as zero tokens', async () => {
  const valid = { input: 30, output: 8 };
  for (const entry of [
    null,
    { input: -10, output: 4 },
    { input: 0, output: 0 },
    { input: 1 },
  ]) {
    const result = await simulate('code', {
      [coder]: { answers: code, usage: [valid, entry, valid, valid] },
      [general]: { answers: code, ms: 2100, usage: Array(4).fill(valid) },
    });
    assert.equal(result.scores[0].owner.usage, null);
    assert.deepEqual(result.scores[0].reviewer.usage, {
      input: 60,
      output: 16,
    });
    assert.equal(result.owner.id, general);
    assert.match(result.owner.reason, /確認できた/);
  }
});

await test('Eve measures page-specific imports, navigation and regression cases separately', async () => {
  const log = [];
  const route = await simulate(
    'page',
    { [coder]: { answers: 'BBBA' }, [general]: { answers: 'ACCA' } },
    log,
  );
  assert.equal(route.owner.id, general);
  assert.equal(route.reviewer.id, coder);
  assert.match(route.owner.reason, /ページ修正/);
  assert.match(log[0].prompt, /redirect/);
  assert.match(log[1].prompt, /import Card/);
});
