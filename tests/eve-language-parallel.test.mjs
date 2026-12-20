import test from 'node:test';
import assert from 'node:assert/strict';
import fs, { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { runTeam } from '../lib/eve-team.ts';
import { draft, eveAdapters, runJobs, status } from '../scripts/eve-amc.mjs';
import { approveGoalCycle, readGoalCycle, resumeGoalCycle, runGoalCycle, stopGoalCycle } from '../scripts/amc-goal-cycle.mjs';

const read = name => readFileSync(new URL('../examples/eve-agent-engineering/' + name, import.meta.url),'utf8');
const source = read('team.eve');
const replay = JSON.parse(read('team-replay.json'));

async function ready(t, request = { source, replay }) {
  const root = mkdtempSync(join(tmpdir(), 'eve-parallel-'));
  t.after(() => rmSync(root, {recursive:true, force:true}));
  const directory = join(root, 'run');
  const plan = await draft(directory, request);
  assert.equal(plan.goal.maxParallel, 2);
  await approveGoalCycle({ directory, expectedRevision:0, owner:'test' });
  return directory;
}

void test('interpreter overlaps two independent agents and keeps a first attempt for the dependent agents', async () => {
  let active = 0, peak = 0;
  const run = await runTeam(source.replace('budget 10','budget 5'),async ({child,attempt}) => {
    peak = Math.max(peak,++active);
    await new Promise(resolve => setImmediate(resolve));
    active--;
    return replay[child.name][attempt-1];
  });
  assert.equal(peak,2);
  assert.deepEqual(run.trace.map(t=>t.remaining),[4,3,2,1,0]);
  assert.deepEqual(run.trace.map(t=>t.name),['担当1','担当2','担当2','担当3','成果']);
  assert.equal(run.status,'review');
});

void test('AMC reserves both calls before dispatch, retries only a rejected child and traces actual reservations',async t=>{
  const directory = await ready(t);
  const adapters = eveAdapters(directory);
  const run = adapters.worker.run;
  let active = 0, peak = 0;
  const observed = [];
  adapters.worker.run = async ctx => {
    const state = readGoalCycle(directory);
    observed.push({id:ctx.spec.id, spent:state.totalAttempts, peer:state.concurrentIntent?.taskId});
    peak = Math.max(peak,++active);
    await new Promise(resolve => setImmediate(resolve));
    active--;
    return run(ctx);
  };
  await runGoalCycle({directory,...adapters});
  const result = status(directory);
  assert.equal(peak,2);
  assert.deepEqual(observed.map(t=>t.spent),[2,2,3,4,5]);
  assert.deepEqual(observed.slice(0,2).map(t=>t.peer),['child2','child2']);
  assert.deepEqual(observed.map(t=>t.id),['child1','child2','child2','child3','child4']);
  assert.deepEqual(result.trace.map(t=>t.decision),['matched','retry','matched','matched','matched']);
  assert.deepEqual(result.trace.map(t=>t.remaining),[9,8,7,6,5]);
  assert.ok(result.trace.every(t=>t.elapsedMs>=0 && t.role && t.reason));
  assert.equal(result.phase,'awaiting_owner_acceptance');
  assert.equal(result.evaluated,false);
});

void test('AMC holds a rejected child when both initial submissions exhaust the spare budget',async t=>{
  const directory = await ready(t, {source:source.replace('budget 10','budget 4'),replay});
  const [result] = await runJobs([directory]);
  assert.deepEqual(result.trace.map(t=>t.decision), ['matched','hold']);
  assert.equal(result.phase,'handoff');
  assert.equal(result.spent,2);
  assert.equal(result.remaining,2);
  assert.equal(result.output,undefined);
});

void test('a clean stop validates both children, resumes inspection without replay, and rejects edits to the second output',async t=>{
  for (const tamper of [false,true]) {
    const directory = await ready(t);
    const rename = fs.renameSync;
    try {
      fs.renameSync = (from,to) => {
        rename(from,to);
        if (to !== join(directory,'state.json')) return;
        const state = readGoalCycle(directory);
        if (state.phase === 'ready' && state.goal.tasks.filter(t=>t.status==='submitted').length===2)
          stopGoalCycle(directory);
      };
      syncBuiltinESMExports();
      await runGoalCycle({directory,...eveAdapters(directory)});
    } finally {
      fs.renameSync = rename;
      syncBuiltinESMExports();
    }
    const paused = status(directory);
    assert.equal(paused.phase,'paused');
    assert.deepEqual(paused.trace.map(t=>t.decision),['pending','pending']);
    const resume = () => resumeGoalCycle({directory,expectedRevision:paused.revision});
    if (tamper) {
      writeFileSync(join(directory,'child2.json'),'{}');
      await assert.rejects(resume,/changed after submission/);
      continue;
    }
    await resume();
    const [result] = await runJobs([directory]);
    assert.equal(result.spent,5);
    assert.deepEqual(result.trace.slice(0,2).map(t=>t.startedAt),paused.trace.map(t=>t.startedAt));
    assert.equal(result.phase,'awaiting_owner_acceptance');
  }
});

void test('an interrupted pair retains both intents for reconciliation and cannot be replayed',async t=>{
  const directory = await ready(t);
  const adapters = eveAdapters(directory);
  let calls = 0;
  adapters.worker.run = async () => { calls++; throw Error('unconfirmed'); };
  const interrupted = await runGoalCycle({directory,...adapters});
  assert.equal(interrupted.phase,'handoff');
  assert.equal(interrupted.operation.status,'intent');
  assert.equal(interrupted.concurrentIntent.status,'intent');
  assert.equal(interrupted.totalAttempts,2);
  assert.deepEqual(status(directory).trace.map(t=>t.decision),['unknown','unknown']);
  await runGoalCycle({directory,...adapters});
  assert.equal(calls,2);
  await assert.rejects(resumeGoalCycle({directory,expectedRevision:interrupted.revision}));
});
