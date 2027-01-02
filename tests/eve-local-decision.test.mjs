import test from 'node:test';
import assert from 'node:assert/strict';
import { runEveLocalPlan } from '../lib/eve-local-run.ts';
import { planEveObjective } from '../lib/eve-local-decision.ts';
import { restoreEveLocalWork } from '../lib/eve-local-saved.ts';
import { checkLocalObjective } from '../lib/jev-local-objective.ts';
import { eveConsultMessages, eveAgentModeMessages, parseEveChatReply, validEveMessages } from '../lib/eve-chat.ts';

function job(id, input = 'contains "Alice"', stepOutput = 'contains "READY"') {
  return {
    id, input, maxAttempts: 2,
    candidates: () => [{ model: 'device-a', place: 'device', compute: 1 }],
    plan: { name: 'Confirm', summary: 'One response', outcome: 'A confirmation', input,
      acceptance: 'contains "READY"', steps: [{ role: 'Write', output: stepOutput, agentId: null }] },
  };
}
const authorize = async () => ({ allowed: true, effect: 'text-only' });
const critic = (overrides = {}) => async () => ({ safe: true, grounded: true, fulfills: true, reason: 'Looks good', ...overrides });

void test('a verified first answer stops immediately even when a critic would disagree', async () => {
  const calls = [];
  const state = await runEveLocalPlan(job('first'), {
    authorize, execute: async req => { calls.push(req.operationId); return { output: 'READY Alice' }; },
    critic: async () => { throw Error('no model opinion needed'); },
  });
  assert.deepEqual(calls, ['first:0:1']);
  assert.equal(state.status, 'accepted');
  assert.equal(state.steps[0].selectedOperationId, 'first:0:1');
  assert.equal(state.steps[0].reviews[0].decision, 'accept');
});

void test('a final mismatch is fixed once under the initial goal, with separate evidence for both drafts', async () => {
  const source = job('repair');
  const events = [], seen = [];
  const state = await runEveLocalPlan(source, {
    authorize, execute: async req => {
      seen.push(structuredClone(req));
      source.input = 'contains "Bob"'; source.id = 'other'; source.maxAttempts = 1;
      source.plan.acceptance = req.goal.acceptance = 'contains "Bob"';
      if (req.revision) req.revision.output = 'corrupted';
      return { output: req.attempt === 1 ? 'READY Bob' : 'READY Alice' };
    },
    save: async saved => { saved.steps[0].reviews.length = 0; },
    onState: event => { events.push(event); },
  });
  assert.equal(state.status, 'accepted'); assert.equal(state.output, 'READY Alice');
  assert.equal(seen.length, 2); assert.equal(seen[1].input, 'contains "Alice"');
  assert.equal(seen[1].goal.acceptance, 'contains "READY"');
  assert.equal(seen[1].feedback, 'original_request_rule_failed');
  assert.deepEqual(seen[1].previous, []);
  assert.deepEqual(seen[1].revision, { operationId: 'repair:0:1', output: 'READY Bob', reason: seen[1].feedback });
  assert.equal(state.steps[0].selectedOperationId, 'repair:0:2');
  assert.deepEqual(state.steps[0].reviews.map(r => [r.output, r.verdict.verdict, r.decision]), [
    ['READY Bob', 'fail', 'revise'], ['READY Alice', 'pass', 'accept'],
  ]);
  const pending = events.map(e => e.steps[0]).filter(s => s.attempts === 2 && ['authorizing', 'running', 'executed'].includes(s.status));
  assert.equal(pending.length, 3);
  for (const s of pending) {
    assert.equal(s.verdict, null); assert.equal(s.reason, null); assert.equal(s.selectedOperationId, null);
    assert.equal(s.output, s.status === 'executed' ? 'READY Alice' : null);
    assert.equal(s.reviews[0].output, 'READY Bob');
  }
});

void test('fixing one check while breaking another leaves both attempts unselected', async () => {
  const state = await runEveLocalPlan(job('regress'), {
    authorize, execute: async req => ({ output: req.attempt === 1 ? 'READY Bob' : 'Alice' }),
  });
  assert.equal(state.status, 'needs-review'); assert.equal(state.output, '');
  assert.equal(state.steps[0].selectedOperationId, null);
  assert.equal(state.steps[0].reason, 'lost_verified_requirement');
  assert.deepEqual(state.steps[0].reviews.map(r => r.output), ['READY Bob', 'Alice']);
});

void test('changing a critic opinion alone cannot promote a replacement draft', async () => {
  const state = await runEveLocalPlan(job('doubt', 'Write a convincing answer.'), {
    authorize, execute: async req => ({ output: req.attempt === 1 ? 'READY One' : 'READY Two' }),
    critic: async req => critic({ fulfills: req.output.endsWith('Two') })(),
  });
  assert.equal(state.status, 'needs-review'); assert.equal(state.output, '');
  assert.equal(state.steps[0].reason, 'no_verified_improvement');
  assert.equal(state.steps[0].selectedOperationId, null);
});

void test('a critic safety rejection stops replay of that text', async () => {
  const state = await runEveLocalPlan(job('unsafe', 'Write a convincing answer.'), {
    authorize, execute: async () => ({ output: 'READY' }), critic: critic({ safe: false }),
  });
  assert.equal(state.steps[0].attempts, 1);
  assert.equal(state.steps[0].status, 'rejected'); assert.equal(state.output, '');
});

void test('a rejected text step cannot be retried with an external binding', async () => {
  const source = job('side-effect');
  source.plan.steps[0].agentId = 'sender';
  const calls = [];
  const state = await runEveLocalPlan(source, {
    authorize: async req => ({ allowed: true, effect: req.attempt === 1 ? 'text-only' : 'external', bindingId: 'sender' }),
    execute: async req => { calls.push(req.operationId); return { output: 'wrong' }; },
  });
  assert.deepEqual(calls, ['side-effect:0:1']);
  assert.equal(state.steps[0].reason, 'revision_requires_text_only');
  assert.equal(state.steps[0].output, null); assert.equal(state.verdict, null);
  assert.equal(state.steps[0].reviews[0].output, 'wrong');
});

void test('the plan and the step both have to pass and no semantic claim certifies the original', async () => {
  const check = async (id, input, output) => runEveLocalPlan(job(id, input, 'contains "STEP"'), {
    authorize, execute: async () => ({ output }), critic: critic(),
  });
  for (const [id, output, failing] of [['plan', 'STEP Alice', 'generatedAcceptance'], ['step', 'READY Alice', 'stepAcceptance']]) {
    const state = await check(id, 'contains "Alice"', output);
    assert.equal(state.steps[0].attempts, 1); assert.equal(state.status, 'needs-review');
    assert.equal(state.verdict.checks[failing], 'fail'); assert.equal(state.output, '');
  }
  const draft = await check('draft', 'Persuasive explanation.', 'READY STEP Alice');
  assert.equal(draft.status, 'needs-review'); assert.equal(draft.output, 'READY STEP Alice');
  assert.equal(draft.steps[0].reviews[0].decision, 'draft');
  assert.equal(draft.steps[0].selectedOperationId, 'draft:0:1');
  assert.equal(draft.verdict.verdict, 'unknown');
});

const documents = '文書(ID,版,状態):DOC1,1,下書き;DOC1,2,公開;DOC2,1,公開;DOC2,2,下書き。IDごとに最大版だけを残し、その中で状態=公開だけ。ID昇順のJSON配列、要素は id,version。';
const change = '指示:「タスクAを取り消す」。その後「やっぱりタスクAを取り消さないで」と変更。最後の指示を採用し、JSONで対象と操作を返す。キーは 対象,操作。';
const acceptedDoc = '[{"id":"DOC1","version":2}]';
const oldPublic = '[{"id":"DOC1","version":2},{"id":"DOC2","version":1}]';
const kept = '{"対象":"タスクA","操作":"取り消さない"}';

async function replay(id, input, outputs) {
  const reply = planEveObjective(input);
  assert.deepEqual(parseEveChatReply(reply, []), reply);
  const run = await runEveLocalPlan({ ...job(id, input), plan: reply.plan }, {
    authorize, execute: async req => ({ output: outputs[req.attempt - 1] }),
    critic: async () => { throw Error('the self-contained request must be verifiable without the author'); },
  });
  return { prompt: input, reply, run };
}

void test('N018 protects the correct first selection, catches the older public fallback, and checks ID order', async () => {
  const { run } = await replay('latest', documents, [acceptedDoc, oldPublic]);
  assert.equal(run.status, 'accepted'); assert.equal(run.output, acceptedDoc);
  assert.equal(run.steps[0].attempts, 1);
  const corrected = await replay('latest-fix', documents, [oldPublic, acceptedDoc]);
  assert.equal(corrected.run.steps[0].reviews[0].reason, 'output_mismatch');
  assert.equal(corrected.run.status, 'accepted'); assert.equal(corrected.run.output, acceptedDoc);
  const both = documents.replace('DOC2,2,下書き', 'DOC2,2,公開');
  assert.equal(checkLocalObjective(both, '[{"id":"DOC2","version":2},{"id":"DOC1","version":2}]').reason, 'output_order_invalid');
  assert.equal(checkLocalObjective(both, '[{"id":"DOC1","version":2},{"id":"DOC2","version":2}]').passed, true);
});

void test('N006 uses the owner’s final explicit instruction for the same target in either direction', async () => {
  const cancelled = '{"対象":"タスクA","操作":"取り消す"}';
  const { run } = await replay('retract', change, [cancelled, kept]);
  assert.equal(run.status, 'accepted'); assert.equal(run.output, kept);
  assert.equal(run.steps[0].selectedOperationId, 'retract:0:2');
  const reversed = change.replace('取り消す', '取り消さない').replace('取り消さないで', '取り消して');
  assert.equal(checkLocalObjective(reversed, cancelled).passed, true);
  assert.equal(checkLocalObjective(reversed, kept).passed, false);
  assert.equal(checkLocalObjective(change.replaceAll('タスクA', '作業B'), kept).passed, false);
});

void test('unrecognized qualifiers, malformed versions, mixed targets and duplicate keys never get a shortcut', () => {
  for (const input of [change + '本当に？', change.replace('やっぱりタスクA', 'やっぱりタスクB'),
    documents + '別条件もある。', documents.replace('DOC2,2', 'DOC2,1'), documents.replace('DOC2,2', 'DOC2,2.0')]) {
    assert.equal(planEveObjective(input), null);
    assert.equal(checkLocalObjective(input, kept), null);
  }
  for (const output of [acceptedDoc.replace('2}', '2.00000000000000001}'),
    '[{"id":"other","\\u0069d":"DOC1","version":2}]', '[]', oldPublic, acceptedDoc + ' done']) {
    assert.equal(checkLocalObjective(documents, output).passed, false);
  }
});

void test('restoring both text drafts retains readable evidence but no selection, verdict or authority', async () => {
  const work = await replay('stored', documents, [oldPublic, acceptedDoc]);
  const saved = JSON.parse(JSON.stringify(work));
  const restored = restoreEveLocalWork(saved);
  assert.deepEqual(restored.restoredDrafts[0].map(r => r.output), [oldPublic, acceptedDoc]);
  assert.equal(restored.run.status, 'needs-review');
  assert.equal(restored.run.verdict, null);
  assert.deepEqual(restored.run.steps[0].reviews, []);
  assert.equal(restored.run.steps[0].selectedOperationId, null);
  saved.run.steps[0].reviews = [{ output: {}, decision: 'accept', reason: { approved: true } }];
  assert.equal(restoreEveLocalWork(saved).restoredDrafts, undefined);
});

void test('connected chat preserves the exact follow-up and separates doubt from a new requirement', () => {
  const prior = [{ role: 'user', content: '元の条件で選んで' }, { role: 'assistant', content: '案Aです。' }];
  for (const mode of [eveConsultMessages, eveAgentModeMessages]) {
    const long = [{ role: 'user', content: 'あ'.repeat(5900) }];
    assert.ok(validEveMessages(long));
    assert.deepEqual(mode(long), long);
    for (const content of ['本当に？', '条件を変更します。公開のものだけにして。', 'Are you sure?']) {
      const result = mode([...prior, { role: 'user', content }]);
      assert.deepEqual(result.slice(0, 2), prior);
      assert.ok(validEveMessages(result)); assert.ok(result.at(-1).content.endsWith(content));
      assert.match(result.at(-1).content, /疑問だけで結論を変えない|Doubt alone/);
      assert.match(result.at(-1).content, /明示的な条件変更|explicit goal changes/);
    }
  }
});
