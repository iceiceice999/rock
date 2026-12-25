import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { compileTeam } from '../lib/eve-team.ts';
import { draft, runJobs, status } from '../scripts/eve-amc.mjs';
import { approveGoalCycle, readGoalCycle } from '../scripts/amc-goal-cycle.mjs';
import { pinTeam, teamContract } from '../scripts/eve-team-amc.mjs';
import { designTeam, writeTeam } from '../scripts/eve-team-design.mjs';
import { selectedModel, selectEngine } from '../scripts/eve-language-local.mjs';

const read = name=>readFileSync(new URL('../examples/eve-agent-engineering/'+name,import.meta.url),'utf8');
const source = read('team.eve');
const replay = JSON.parse(read('team-replay.json'));
const model = 'auto';
const small = 'qwen2.5:1.5b', big = 'qwen3:4b';
const options = {
  list: async policy => {
    assert.equal(policy.localOnly,true);
    return { installed:[small,big].map(name=>({name,digest:selectedModel(name).digest,size:selectedModel(name).bytes})),
      maxModelBytes:8_000_000_000 };
  },
  shelf:async ()=>null,
};

void test('goal only creates separate assignments; model text cannot inject declarations or change limits',async ()=>{
  const row = {role:'分類係',goal:'分類する',needs:'request',expect:'資料に一致',keyword:'',quote:false};
  const plan = {agents:[row,{...row,role:'統合係',needs:'all',goal:'まとめる'}]};
  let designer;
  const goal = '設計メモを分類してまとめる " }';
  const built = await designTeam(goal,model,{...options,
    onEngine:engine=>{designer=engine;},
    infer:async ()=>({choices:[{finish_reason:'stop',message:{content:JSON.stringify(plan)}}]}),
  });
  assert.equal(designer.model,small);
  const team = compileTeam(built);
  assert.equal(team.goal,goal);
  assert.deepEqual(team.children.map(c=>c.inputs),[['依頼'],['依頼','担当1'],['担当1','担当2']]);
  for (const change of [{needs:'previous'},{quote:true,keyword:'存在しない'},{tries:5},{model:'other'}])
    assert.throws(()=>writeTeam(goal,{agents:[{...row,...change}]}));
  const different = compileTeam(writeTeam('別の依頼',{agents:[{...row,role:'校正係'}]}));
  assert.equal(different.children.length,1);
  assert.equal(different.children[0].role,'校正係');
});

void test('only eligible local engines are pinned, operation by operation, without inference for assembly',async ()=>{
  const request = await pinTeam({source,model},options);
  assert.deepEqual(request.engines.map(e=>e.model),[small,small,small,null]);
  const edit = await pinTeam({source:source.replaceAll('提案','統合'),model},options);
  assert.deepEqual(edit.engines.map(e=>e.model),[small,small,big,null]);
  assert.deepEqual(request.engines.map(e=>e.operation),['extract','extract','plan','bundle']);
  assert.equal(teamContract(request).plan.tasks.length,4);
  const explicit = await pinTeam({source,model:big},options);
  assert.deepEqual(explicit.engines.map(e=>e.model),[big,big,big,null]);
  assert.equal(explicit.engines[0].basis,'fixed');
  request.engines[0].model='huihui';
  assert.throws(()=>teamContract(request));
  await assert.rejects(selectEngine('plan',model,{...options,list:async ()=>({installed:[],maxModelBytes:1})}));
});

async function ready(t,request) {
  const folder=mkdtempSync(join(tmpdir(),'eve-team-'));
  t.after(()=>rmSync(folder,{recursive:true,force:true}));
  const directory=join(folder,'job');
  await draft(directory,request);
  await approveGoalCycle({directory,owner:'synthetic-test',expectedRevision:0});
  return directory;
}

void test('AMC runs verified dependencies only, reworks one child, detects edits to intermediate files',async t=>{
  const directory = await ready(t,{source,replay});
  const [r] = await runJobs([directory]);
  assert.equal(r.phase,'awaiting_owner_acceptance');
  assert.equal(r.evaluated,false);
  assert.deepEqual(r.agents.map(c=>c.attempts),[1,2,1,1]);
  assert.equal(r.spent,5);
  assert.ok(r.output.includes(replay.担当2[1]) && !r.output.includes(replay.担当2[0]));
  assert.equal(readGoalCycle(directory).plan.tasks[2].dependsOn.length,2);
  writeFileSync(join(directory,'child1.json'),'{}');
  assert.throws(()=>status(directory),/変更/);
});

void test('AMC holds a failed child and downstream dependents while independent agents proceed',async t=>{
  const directory=await ready(t,{source,replay:{...replay,担当1:['誤り','誤り','誤り']}});
  const [r]=await runJobs([directory]);
  assert.equal(r.phase,'handoff');
  assert.deepEqual(r.agents.map(c=>c.status),['blocked','done','pending','pending']);
  assert.deepEqual(r.agents.map(c=>c.attempts),[3,2,0,0]);
  assert.equal(r.output,undefined);
});

void test('assembly and pick need no engine; changing the generated file invalidates the plan',async t=>{
  const directory=await ready(t,{source:read('handoff.eve'),model});
  const [r]=await runJobs([directory]);
  assert.equal(r.phase,'awaiting_owner_acceptance');
  assert.match(r.output,/USB給電/);
  assert.ok(r.agents.every(c=>c.engine.model===null));
  writeFileSync(join(directory,'agent.eve'),source);
  assert.throws(()=>status(directory),/変更/);
});
