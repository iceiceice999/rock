import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import conversation from '../examples/eve-agent-engineering/meeting-conversation.json' with { type: 'json' };
import example from '../examples/eve-agent-engineering/meeting-actions.json' with { type: 'json' };
import { trialConversation } from '../scripts/eve-conversation-trial.mjs';
import { readNoahArchive } from '../lib/noah-source-archive.ts';

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'eve-trial-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const file = (name, data) => {
    const path = join(root, name);
    writeFileSync(path, JSON.stringify(data));
    return path;
  };
  const plan = structuredClone(conversation.messages.at(-1).plan);
  plan.steps[0].agentId = 'private-catalog';
  const chat = file('chat.json', { owner: 'private-owner', draft: 'private-draft', messages: [
    { role: 'assistant', plan: { ...plan, name: 'private-old' } },
    { role: 'user', content: 'private-message' },
    { role: 'assistant', content: 'private-advice', plan, candidates: ['private-catalog'] },
    { role: 'assistant', content: 'private-comment', plan: null },
    { role: 'user', plan: { ...plan, name: 'private-fake' } },
  ] });
  const examples = file('examples.json', { ...example, name: 'private-name', endpoint: 'private-route' });
  const dir = join(root, 'result');
  const read = name => JSON.parse(readFileSync(join(dir, name), 'utf8'));
  const manager = { list: async () => [{ id: 'qwen3:4b', sourceAvailable: true }] };
  const runner = { inferFields: () => assert.fail('Unexpected example generation') };
  const calls = [];
  const reply = (content, finish_reason = 'stop') => ({ choices: [{ finish_reason, message: { content } }] });
  const infer = async ({ messages }) => {
    calls.push(messages);
    const row = example.examples.find(item => item.prompt === messages.at(-1).content);
    return reply(row.includes.join(' '));
  };
  return { calls, chat, dir, examples, file, plan, read, reply, options: { manager, runner, infer } };
}

void test('最新の設計と指定例だけを試す。会話や採点結果をZIPに入れず、採用・登録はしない', async t => {
  const { calls, chat, dir, examples, options, plan, read } = fixture(t);
  const result = await trialConversation(chat, dir, examples, options);
  assert.equal(result.matched, true);
  assert.equal(result.evaluated, false);
  assert.equal(result.registration, undefined);
  assert.equal(result.model, 'qwen3:4b');
  assert.equal(calls.length, 2);
  for (const [i, messages] of calls.entries()) {
    assert.equal(messages.length, 2);
    assert.equal(messages[1].content, example.examples[i].prompt);
    assert.ok(messages[0].content.includes(plan.acceptance));
    assert.ok(plan.steps.every(s => messages[0].content.includes(s.output)));
    assert.doesNotMatch(JSON.stringify(messages), /private-|月曜/);
  }
  const rules = read('rules.json');
  assert.equal(rules.workload, 'extract');
  assert.equal(rules.name, plan.name);
  assert.deepEqual(rules.examples, example.examples);
  assert.equal(read('trial.json').trials.length, 2);
  const files = readNoahArchive(readFileSync(join(dir, 'agent.zip')));
  for (const f of files) assert.doesNotMatch(Buffer.from(f.bytes).toString(), /private-|森 金曜 見積書/);
  assert.deepEqual(JSON.parse(Buffer.from(files.find(f => f.name === 'agent-rules.json').bytes).toString()), rules);
  assert.equal(statSync(dir).mode & 0o077, 0);
  for (const file of ['rules.json', 'trial.json', 'agent.zip']) assert.equal(statSync(join(dir, file)).mode & 0o077, 0);
  await assert.rejects(trialConversation(chat, dir, examples, options), /既に/);
  assert.equal(calls.length, 2);
});

void test('例題を指定しなければ設計から3件作り、生成した条件を回答側へ渡さない', async t => {
  const { chat, dir, options, read, reply } = fixture(t);
  options.runner.inferFields = async (messages, signal, fields, operation) => {
    assert.equal(operation, 'plan');
    assert.doesNotMatch(JSON.stringify(messages), /private-/);
    assert.deepEqual(fields, ['field','value','otherValue','base','normalRequired','missingRequired','conflictRequired']);
    return { parts: { field: '担当', value: '森', otherValue: '山田', base: '見積書を提出する。',
      normalRequired: '森', missingRequired: '確認待ち', conflictRequired: '確認待ち' } };
  };
  options.infer = async ({ messages }) => {
    assert.doesNotMatch(JSON.stringify(messages), /確認待ち/);
    return reply(messages[1].content.endsWith('森') ? '担当は森' : '確認待ち');
  };
  assert.equal((await trialConversation(chat, dir, undefined, options)).matched, true);
  assert.equal(read('trial.json').source, 'generated');
  assert.equal(read('trial.json').trials.length, 3);
  assert.deepEqual(read('rules.json').examples.map(e => e.prompt), [
    '見積書を提出する。\n担当：森', '見積書を提出する。', '見積書を提出する。\n担当：森\n担当：山田',
  ]);
});

void test('復唱・禁止語・必須語の欠落・途中終了・応答失敗を区別し、試作記録だけを残す', async t => {
  for (const reason of ['echo','forbidden','missing','cutoff','error']) {
    const { chat, dir, examples, options, read, reply } = fixture(t);
    options.infer = async ({ messages }) => {
      if (reason === 'error') throw Error('private-failure');
      if (reason === 'echo') return reply('  ' + messages[1].content + '\n');
      if (reason === 'missing') return reply('森');
      return reply('森 金曜 見積書' + (reason === 'forbidden' ? ' 月曜' : ''), reason === 'cutoff' ? 'length' : 'stop');
    };
    assert.equal((await trialConversation(chat, dir, examples, options)).matched, false);
    assert.equal(existsSync(join(dir, 'agent.zip')), false);
    const row = read('trial.json').trials[0];
    assert.equal(row.matched, false);
    if (reason === 'missing') assert.deepEqual(row.missing, ['金曜', '見積書']);
    if (reason === 'forbidden') assert.deepEqual(row.forbidden, ['月曜']);
    if (reason === 'echo') assert.equal(row.echo, true);
    if (reason === 'cutoff') assert.equal(row.finished, false);
    if (reason === 'error') assert.equal(row.error, 'incomplete');
    assert.doesNotMatch(JSON.stringify(read('trial.json')), /private-/);
  }
});

void test('不正な最新版、上限超過、登録指定では古い設計や他の経路に切り替えない', async t => {
  const { chat, dir, examples, file, options, plan } = fixture(t);
  for (const value of [{}, { messages: [...conversation.messages, {role:'assistant', plan:{}}] },
    { messages:[{role:'assistant', plan:{ ...plan, input:'a'.repeat(251) }}] }, 'a'.repeat(1024*1024)]) {
    await assert.rejects(trialConversation(file('bad.json', value), dir, examples, options), /最新|入力|1 MB/);
    assert.equal(existsSync(dir), false);
  }
  const proc = spawnSync(process.execPath, ['scripts/eve-agent-builder.mjs', '--conversation', chat, dir, '--register', 'local'], {encoding:'utf8'});
  assert.equal(proc.status, 1);
  assert.match(proc.stderr, /--examples/);
  assert.equal(existsSync(dir), false);
});

void test('指定モデル以外の返答、中断、拒否、ツール呼出しからZIPを作らない', async t => {
  for (const extra of [{ model:'other' }, { done_reason:'cancelled' }, { done_reason:undefined },
    { refusal:'refused' }, { tool_calls:[{}] }, { done:'true' }, {}]) {
    const { chat, dir, examples, options } = fixture(t);
    const { refusal, tool_calls, ...metadata } = extra;
    const savedFetch = globalThis.fetch;
    let calls = 0;
    try {
      globalThis.fetch = async (url, init) => {
        assert.equal(url, 'http://127.0.0.1:11434/api/chat');
        const content = example.examples[calls++].includes.join(' ');
        return Response.json({ model: JSON.parse(init.body).model, done: true, done_reason:'stop',
          message: { content, refusal, tool_calls }, ...metadata });
      };
      const result = await trialConversation(chat, dir, examples, { manager: options.manager });
      assert.equal(result.matched, Object.keys(extra).length === 0);
      assert.equal(existsSync(join(dir, 'agent.zip')), result.matched);
      assert.equal(calls, result.matched ? 2 : 1);
    } finally { globalThis.fetch = savedFetch; }
  }
});

void test('例題の修正後に同じ保存先で再試行できる。モデルの版が変われば試作を止める', async t => {
  const { chat, dir, examples, file, options, read } = fixture(t);
  const bad = file('invalid.json', [example.examples[0], example.examples[0]]);
  await assert.rejects(trialConversation(chat, dir, bad, options), /重複/);
  assert.equal(existsSync(dir), false);
  let first = true;
  options.manager.list = async () => {
    if (!first) return [];
    first = false;
    return [{ id: 'qwen3:4b', sourceAvailable: true }];
  };
  assert.equal((await trialConversation(chat, dir, examples, options)).matched, false);
  assert.equal(read('trial.json').trials[0].error, 'incomplete');
  assert.equal(existsSync(join(dir, 'agent.zip')), false);
});
