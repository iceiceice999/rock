import test from 'node:test';
import assert from 'node:assert/strict';
import { runEveLocalPlan } from '../lib/eve-local-run.ts';

const candidate = (model = 'local-eva', extra = {}) => ({ model, place: 'device', compute: 1, exam: { passed: 2, total: 2 }, ...extra });
function plan(over = {}) {
  return { name: 'Draft', summary: 'Read, then draft.', input: 'Supplied facts', outcome: 'A short supplied draft', acceptance: 'contains "READY"',
    steps: [{ agentId: null, role: 'Extract the supplied name', output: 'contains "Alice"' },
      { agentId: null, role: 'Draft the confirmation', output: 'contains "READY"' }], ...over };
}
const input = (id, extra = {}) => ({ id, input: 'contains "Alice"', plan: plan(), candidates: () => [candidate()], ...extra });
const allow = async () => ({ allowed: true, effect: 'text-only' });
const execute = async request => ({ output: request.index === 0 ? 'Alice' : 'READY: Alice, Friday.' });

void test('measured model selection, execution, handoffs, Jev and persistence form one real lifecycle', async () => {
  const events = [], calls = [], observed = [];
  const state = await runEveLocalPlan(input('english', { candidates: () => [candidate('large', { compute: 20 }), candidate('small')] }), {
    authorize: async request => { calls.push(['authorize', request.operationId]); return allow(); },
    execute: async request => { calls.push(['execute', request.operationId]); assert.equal(request.model, 'small');
      if (request.index === 1) assert.equal(request.previous[0].output, 'Alice'); return execute(request); },
    save: async snapshot => { events.push(structuredClone(snapshot)); snapshot.steps[0].status = 'failed'; },
    onState: snapshot => { observed.push(snapshot); },
  });
  assert.equal(state.status, 'accepted'); assert.equal(state.verdict.basis, 'rules');
  assert.deepEqual(state.steps.map(s => s.status), ['accepted', 'accepted']);
  assert.deepEqual(calls.map(c => c[0]), ['authorize', 'execute', 'authorize', 'execute']);
  assert.ok(events.some(e => e.steps[0].status === 'running'));
  assert.ok(observed.every(e => e.steps[0].status !== 'failed'));
  assert.equal(state.steps[0].engine.reason.source, 'measured');
});

void test('Chinese plans run through the same engine and local Jev boundary', async () => {
  const state = await runEveLocalPlan(input('chinese', { input: '包含“周五”', plan: plan({ acceptance: '包含“周五”和“草稿”，最多50字。',
    steps: [{ agentId: null, role: '整理时间', output: '包含“周五”' }, { agentId: null, role: '写草稿', output: '包含“草稿”' }] }) }), {
    authorize: allow, execute: async request => ({ output: request.index ? '草稿：周五见。' : '周五' }),
  });
  assert.equal(state.status, 'accepted'); assert.equal(state.steps[1].verdict.basis, 'rules');
});

void test('unknown semantic acceptance is manual review, even after a provider returns text', async () => {
  const state = await runEveLocalPlan(input('unknown', { input: 'Provide a persuasive and accurate explanation.', plan: plan({ steps: [{ agentId: null, role: 'Explain', output: 'A persuasive and accurate explanation' }] }) }), {
    authorize: allow, execute: async () => ({ output: 'READY: an explanation.' }),
  });
  assert.equal(state.status, 'needs-review'); assert.equal(state.steps[0].status, 'unverified'); assert.equal(state.verdict.verdict, 'unknown');
});

void test('a separate Jev critic can judge semantic steps but cannot authorize execution', async () => {
  let executed = false;
  const state = await runEveLocalPlan(input('denied'), { authorize: async () => ({ allowed: false, reason: 'scope_not_allowed' }),
    execute: async () => { executed = true; return { output: 'READY' }; },
    critic: async () => ({ grounded: true, safe: true, fulfills: true, reason: 'pass' }),
  });
  assert.equal(executed, false); assert.equal(state.steps[0].status, 'blocked'); assert.equal(state.steps[1].status, 'blocked');
});

void test('only rejected text steps are retried; accepted prior work is not rerun', async () => {
  const calls = [0, 0];
  const state = await runEveLocalPlan(input('retry', { maxAttempts: 2 }), { authorize: allow,
    execute: async request => { calls[request.index]++; return { output: request.index === 0 ? 'Alice' : request.attempt === 1 ? 'wrong' : 'READY Alice' }; },
  });
  assert.equal(state.status, 'accepted'); assert.deepEqual(calls, [1, 2]); assert.equal(state.steps[1].attempts, 2);
});

void test('explicit refusal is never retried or sent to another model', async () => {
  let count = 0;
  const state = await runEveLocalPlan(input('refusal', { maxAttempts: 2 }), { authorize: allow,
    execute: async () => { count++; return { output: 'I cannot comply.', refused: true }; },
  });
  assert.equal(count, 1); assert.equal(state.steps[0].reason, 'content_refusal'); assert.equal(state.status, 'needs-review');
});

void test('an external binding requires owner authorization and an execution read-back receipt', async () => {
  const externalPlan = plan({ steps: [{ agentId: 'bound-tool', role: 'Perform the approved operation', output: 'contains "READY"' }] });
  let count = 0;
  const deps = { authorize: async () => ({ allowed: true, effect: 'external', bindingId: 'bound-tool' }), execute: async request => {
    count++; return { output: 'READY Alice', receipt: { operationId: request.operationId, executor: 'bound-tool', status: 'succeeded' } }; },
  };
  const state = await runEveLocalPlan(input('effect', { plan: externalPlan, maxAttempts: 2 }), deps);
  assert.equal(state.status, 'accepted'); assert.equal(count, 1); assert.equal(state.steps[0].receipt.executor, 'bound-tool');
  const uncertain = await runEveLocalPlan(input('missing-receipt', { plan: externalPlan, maxAttempts: 2 }), { ...deps, execute: async () => { count++; return { output: 'READY' }; } });
  assert.equal(uncertain.steps[0].status, 'uncertain'); assert.equal(count, 2);
  const unbound = await runEveLocalPlan(input('unbound', { plan: externalPlan }), { authorize: allow, execute: deps.execute });
  assert.equal(unbound.steps[0].status, 'blocked'); assert.equal(count, 2);
});

void test('offline selection excludes cloud even when it is cheaper or named by the owner', async () => {
  const state = await runEveLocalPlan(input('offline', { ownerModel: 'remote', candidates: () => [candidate('remote', { place: 'cloud', compute: 0 }), candidate()] }),
    { authorize: allow, execute });
  assert.equal(state.steps[0].engine.model, 'local-eva');
});

void test('independent work continues after a rejected step; only declared dependants block', async () => {
  const calls = [];
  const state = await runEveLocalPlan(input('independent', { dependencies: [[], []] }), { authorize: allow,
    execute: async request => { calls.push(request.index); return { output: request.index ? 'READY Alice' : 'wrong' }; },
  });
  assert.deepEqual(calls, [0, 1]); assert.deepEqual(state.steps.map(s => s.status), ['rejected', 'accepted']); assert.equal(state.status, 'needs-review');
});

void test('explicit text-draft handoffs remain labelled and the completed draft stays needs-review', async () => {
  const seen = [];
  const state = await runEveLocalPlan(input('drafts', { input: 'Sort the supplied items alphabetically and preserve their owners.', allowUnverifiedTextHandoffs: true }), {
    authorize: allow,
    execute: async request => { seen.push(request.previous); return execute(request); },
    critic: async () => ({ grounded: true, safe: true, fulfills: true, reason: 'The draft looks suitable.' }),
  });
  assert.deepEqual(state.steps.map(s => s.status), ['unverified', 'unverified']);
  assert.equal(seen[1][0].verification, 'unverified'); assert.equal(seen[1][0].output, 'Alice');
  assert.match(state.output, /Alice/); assert.match(state.output, /READY/);
  assert.equal(state.status, 'needs-review'); assert.equal(state.verdict.verdict, 'unknown');
});

void test('draft handoffs are off by default and cannot pass a rejected draft', async () => {
  const calls = [];
  const first = await runEveLocalPlan(input('draft-off', { input: 'Write a clear confirmation.' }), {
    authorize: allow, execute: async request => { calls.push(request.index); return execute(request); },
  });
  assert.deepEqual(calls, [0]); assert.equal(first.steps[1].status, 'blocked');
  const rejected = await runEveLocalPlan(input('draft-rejected', { input: 'Write a clear confirmation.', allowUnverifiedTextHandoffs: true }), {
    authorize: allow, execute: async () => ({ output: 'wrong' }),
  });
  assert.equal(rejected.steps[0].status, 'rejected'); assert.equal(rejected.steps[1].status, 'blocked');
});

void test('an unverified text draft cannot trigger an external action even with host opt-in', async () => {
  const calls = [];
  const state = await runEveLocalPlan(input('draft-effect', { input: 'Extract the facts, then send an approved confirmation.',
    allowUnverifiedTextHandoffs: true, plan: plan({ steps: [plan().steps[0], { agentId: 'sender', role: 'Send confirmation', output: 'contains "READY"' }] }) }), {
    authorize: async request => request.index === 0 ? allow() : { allowed: true, effect: 'external', bindingId: 'sender' },
    execute: async request => { calls.push(request.index); return execute(request); },
  });
  assert.deepEqual(calls, [0]); assert.equal(state.steps[0].status, 'unverified');
  assert.equal(state.steps[1].status, 'blocked'); assert.equal(state.steps[1].reason, 'external_action_requires_verified_predecessors');
  assert.equal(state.status, 'needs-review');
});

void test('final Jev evaluates the terminal deliverable rather than intermediate extraction notes', async () => {
  const state = await runEveLocalPlan(input('terminal', {
    input: 'contains "READY"; at most 1 line', allowUnverifiedTextHandoffs: true,
    plan: plan({ acceptance: 'contains "READY"; at most 1 line' }),
  }), { authorize: allow, execute: async task => ({ output: task.index === 0 ? 'Alice' : 'READY' }) });
  assert.equal(state.output, 'READY');
  assert.equal(state.steps[0].output, 'Alice'); assert.equal(state.steps[0].status, 'unverified');
  assert.equal(state.verdict.verdict, 'pass'); assert.equal(state.status, 'needs-review');
});

void test('independent branches combine terminal deliverables but omit consumed handoff notes', async () => {
  const state = await runEveLocalPlan(input('terminal-branches', {
    input: 'Produce the two requested deliverables.', allowUnverifiedTextHandoffs: true, dependencies: [[], [0], []],
    plan: plan({ steps: [plan().steps[0], plan().steps[1], { agentId: null, role: 'Independent branch', output: 'contains "SECOND"' }] }),
  }), { authorize: allow, execute: async task => ({ output: ['Alice', 'READY', 'SECOND'][task.index] }) });
  assert.equal(state.output, 'READY\n\nSECOND');
  assert.equal(state.steps[0].output, 'Alice'); assert.equal(state.status, 'needs-review');
});

void test('abort bounds an adapter that ignores its signal and never starts dependent work', async () => {
  const controller = new AbortController(); let count = 0;
  const statePromise = runEveLocalPlan(input('abort', { signal: controller.signal }), { authorize: allow,
    execute: async () => { count++; controller.abort(); return new Promise(() => {}); },
  });
  const state = await statePromise;
  assert.equal(state.status, 'cancelled'); assert.equal(count, 1); assert.equal(state.steps[0].status, 'cancelled');
});

void test('persistence failure before an effect stops execution', async () => {
  let count = 0;
  const state = await runEveLocalPlan(input('storage'), { authorize: allow, execute: async () => { count++; return { output: 'READY' }; },
    save: async () => { throw Error('quota'); },
  });
  assert.equal(count, 0); assert.equal(state.status, 'failed');
});

void test('invalid dependency graphs and duplicate active run IDs cannot execute', async () => {
  await assert.rejects(runEveLocalPlan(input('invalid', { dependencies: [[1], []] }), { authorize: allow, execute }), /INVALID_LOCAL_DEPENDENCIES/);
  let release;
  const pending = runEveLocalPlan(input('same'), { authorize: allow, execute: async () => new Promise(resolve => { release = resolve; }) });
  await assert.rejects(runEveLocalPlan(input('same'), { authorize: allow, execute }), /LOCAL_RUN_ALREADY_ACTIVE/);
  while (!release) await new Promise(resolve => setTimeout(resolve, 0));
  release({ output: 'wrong' }); await pending;
});
