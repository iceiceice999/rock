import test from 'node:test';
import assert from 'node:assert/strict';
import fs, { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { companyReport, draft, status, runJobs, eveAdapters } from '../scripts/eve-amc.mjs';
import { eveCompanies, companyStats } from '../lib/noah-company-timeline.ts';
import { designAgent, selectedModel, localProposer } from '../scripts/eve-language-local.mjs';
import { approveGoalCycle, readGoalCycle, recoverGoalCycleLock, stopGoalCycle, resumeGoalCycle, runGoalCycle } from '../scripts/amc-goal-cycle.mjs';
import { compileEve } from '../lib/eve-language.ts';
import { NOAH_UNFILTERED_CONSENT } from '../lib/noah-model-catalog.mjs';

const root = new URL('../', import.meta.url);
const examples = 'examples/eve-agent-engineering/';
const read = name => readFileSync(new URL(examples + name,root),'utf8');
const json = file => JSON.parse(readFileSync(file,'utf8'));
const source = read('meeting.eve');
const data = JSON.parse(read('meeting-input.json'));
const replay = JSON.parse(read('meeting-replay.json'));
const meeting = { source, data, replay };
const base = t => {
  const dir = mkdtempSync(join(tmpdir(),'eve-amc-'));
  t.after(() => rmSync(dir, { recursive:true, force:true }));
  return dir;
};
const approve = directory => approveGoalCycle({ directory, owner:'synthetic-test', expectedRevision:0 });

// Terminate a separate process after the receipt is durable but before the
// corresponding state rename. This also leaves a real stale supervisor lock.
async function interrupted(t, kind = 'worker', request = meeting) {
  const directory = join(fs.realpathSync(base(t)),'interrupted');
  await draft(directory,request);
  await approve(directory);
  const child = spawnSync(process.execPath,['--input-type=module','-e',`
    import fs from 'node:fs';
    import { syncBuiltinESMExports } from 'node:module';
    import { join } from 'node:path';
    import { runJobs } from './scripts/eve-amc.mjs';
    const [directory,kind] = process.argv.slice(1);
    const rename = fs.renameSync;
    fs.renameSync = (src,dst) => {
      if (dst === join(directory,'state.json')) {
        const op = JSON.parse(fs.readFileSync(dst)).operation;
        if (op?.status === 'intent' && op.kind === kind &&
            fs.existsSync(join(directory,'operations',op.id+'.json'))) process.exit(73);
      }
      rename(src,dst);
    };
    syncBuiltinESMExports();
    await runJobs([directory]);
  `,directory,kind],{cwd:root,encoding:'utf8',timeout:15000});
  assert.equal(child.status,73,child.stderr);
  const state = recoverGoalCycleLock(directory);
  assert.equal(state.operation.status,'intent');
  return {directory,receipt:join(directory,'operations',state.operation.id+'.json')};
}

void test('a saved Eve submission goes to review once, retaining stop, attempt and Noah company identity',async t=>{
  const {directory} = await interrupted(t,'worker',{source:read('handoff.eve'),model:'auto',company:'検証室'});
  stopGoalCycle(directory);
  const [paused] = await runJobs([directory]);
  assert.equal(paused.phase,'paused');
  assert.equal(paused.tasks[0].status,'submitted');
  // handoff.eve has two independent workers. Both reservations and submissions survive.
  assert.equal(paused.tasks[1].status,'submitted');
  assert.equal(paused.invocations,'2/6');
  await resumeGoalCycle({directory,expectedRevision:paused.revision});
  const alias = directory+'/.';
  const [done,duplicate] = await runJobs([directory,alias]);
  assert.equal(done.phase,'awaiting_owner_acceptance');
  assert.deepEqual(duplicate,{...done,directory:alias});
  assert.deepEqual(done.agents.map(a=>a.attempts),[1,1,1]);
  assert.equal(done.invocations,'6/6');
  const rows = eveCompanies(JSON.stringify(companyReport([directory,alias])));
  assert.deepEqual(Object.fromEntries(companyStats(rows,'eve')),{'依頼':1,'検査済み':1,'本人受入':0,'未検査・保留':0});
  assert.match(rows[0].text,/USB給電/);
});

void test('recovered table still faces normal rejection and budgeted rework',async t=>{
  const {directory} = await interrupted(t);
  const [result] = await runJobs([directory]);
  assert.equal(result.phase,'awaiting_owner_acceptance');
  assert.equal(result.spent,4);
  assert.equal(result.invocations,'4/4');
  assert.deepEqual(result.output,data);
});

void test('ambiguous, altered or reviewing operations never run again or count as accepted',async t=>{
  for (const fault of ['missing','malformed','wrong operation','changed output','reviewer',
    'invocations','totalAttempts','oversized']) {
    const {directory,receipt} = await interrupted(t,fault==='reviewer'?'reviewer':'worker');
    if (fault==='missing') fs.unlinkSync(receipt);
    if (fault==='malformed') writeFileSync(receipt,'{');
    if (fault==='wrong operation') writeFileSync(receipt,JSON.stringify({...json(receipt),operation:{}}));
    if (fault==='changed output') writeFileSync(join(directory,'result.json'),'{}');
    if (fault==='invocations' || fault==='totalAttempts') {
      const file = join(directory,'state.json');
      writeFileSync(file,JSON.stringify({...json(file),[fault]:0}));
    }
    if (fault==='oversized') {
      const record = json(receipt);
      record.result.summary = 'a'.repeat(1_500_000);
      writeFileSync(receipt,JSON.stringify(record));
    }
    const before = readGoalCycle(directory);
    const [result] = await runJobs([directory]);
    assert.equal(result.phase,'handoff',fault);
    assert.equal(result.output,undefined);
    assert.equal(readGoalCycle(directory).invocations,before.invocations);
    assert.equal((await runJobs([directory]))[0].revision,result.revision);
  }
});

void test('a local design is a compiled draft; it cannot choose an operation or insert syntax', async () => {
  const id = 'qwen2.5:1.5b';
  const m = selectedModel(id);
  const plan = {name:'作業係', key:'作業', fields:[{name:'担当',optional:false},{name:'期限',optional:true}]};
  const make = (reply,goal = read('meeting-instruction.txt')) => designAgent(goal,id,{
    list:async () => ({installed:[{ name:id,size:m.bytes,digest:m.digest }], maxModelBytes:m.bytes}),
    infer:async () => ({choices:[{finish_reason:'stop',message:{content:JSON.stringify(reply)}}]}),
  });
  const p = compileEve(await make(plan));
  assert.equal(p.goal,read('meeting-instruction.txt').trim());
  assert.deepEqual(p.fields.map(f => f.optional),[true,true]);
  assert.equal(p.budget,3);
  const instruction = '品番をキーに色とサイズを一覧にする。 サイズは未定を許す。';
  const draftPlan = {name:'商品係',key:'品番',fields:[{name:'色',optional:true},{name:'サイズ',optional:false}]};
  assert.deepEqual(compileEve(await make(draftPlan,instruction)).fields.map(f=>f.optional),[false,true]);
  await assert.rejects(make({...draftPlan,fields:draftPlan.fields.slice(0,1)},instruction),/列/);
  await assert.rejects(make(draftPlan,'表を照合。 重量は未定を許す。'),/未定/);
  for (const change of [{name:'a { goal "x"'},{key:'担当'},{fields:[]},{model:'x'},{fields:[{name:'b',optional:'true'}]}])
    await assert.rejects(make({...plan,...change}));
});

void test('Huihui requires verified consent and exact alias throughout, without changing the regular model list', async () => {
  const model = selectedModel('huihui');
  const alias = 'owner-test:1';
  const row = { name:alias, size:model.bytes, digest:model.digest };
  const prepared = { name:model.id, alias, digest:model.digest, consent:NOAH_UNFILTERED_CONSENT };
  const inventory = installed => ({installed, maxModelBytes:model.bytes});
  let installed = [row,prepared];
  const list = async policy => {
    assert.deepEqual(policy,{localOnly:true,huihui:true});
    return inventory(installed);
  };
  const request = { key:'作業', gives:['担当','期限'], goal:'照合', source:data, known:[] };
  let revoke = false;
  const transport = async (url,options) => {
    assert.equal(url,'http://127.0.0.1:11434/api/chat');
    assert.equal(JSON.parse(options.body).model,alias);
    if (revoke) installed = [row];
    return Response.json({ model:alias, done:true, done_reason:'stop', message:{content:JSON.stringify(data)} });
  };
  const ask = await localProposer('huihui',{list,transport});
  assert.deepEqual(await ask(request),data);
  revoke = true;
  await assert.rejects(ask(request),/同意/);
  for (installed of [[row],[row,{...prepared,consent:'old'}],[{...row,size:1},prepared],[prepared]]) {
    await assert.rejects(localProposer('huihui',{list}),/同意/);
  }
  await assert.rejects(localProposer(model.id,{list}));
});

void test('AMC reworks a misattributed batch exactly once, charges both attempts, and never accepts for the owner', async t => {
  const dir = join(base(t),'meeting');
  await draft(dir,meeting);
  assert.equal((await runJobs([dir]))[0].phase,'draft');
  assert.equal(readGoalCycle(dir).invocations,0);
  await approve(dir);
  const [r] = await runJobs([dir]);
  assert.equal(r.phase,'awaiting_owner_acceptance');
  assert.equal(r.tasks[0].attempts,2);
  assert.equal(r.spent,4);
  assert.deepEqual(r.output,data);
  assert.ok(r.history.some(h => h.phase === 'retry_pending'));
  const result = json(join(dir,'result.json'));
  assert.equal(result.trace[0].issue.reason,'mismatch');
  assert.deepEqual(result.trace.map(s => s.skill),['一括係','担当係','日程係']);
  assert.equal(result.evaluated,false);
  assert.equal((await runJobs([dir]))[0].revision,r.revision);
  writeFileSync(join(dir,'result.json'),JSON.stringify({...result,output:[]}));
  assert.throws(() => status(dir),/変更/);
});

void test('one job can pause, others complete or report missing evidence or budget, then resume after restart', async t => {
  const folder = base(t);
  const dirs = ['pause','review','budget','missing','good'].map(s => join(folder,s));
  for (const [i,req] of [
    meeting, {source,data:JSON.parse(read('meeting-review.json'))},
    {...meeting,source:source.replace('budget 4','budget 3')},
    {source:read('catalog.eve'),data:JSON.parse(read('catalog-input.json'))}, {source,data},
  ].entries()) {
    await draft(dirs[i],req);
    await approve(dirs[i]);
  }
  stopGoalCycle(dirs[0]);
  const progress = [];
  const results = await runJobs([...dirs, dirs[0] + '/.'], undefined, (n, total) => progress.push([n, total]));
  assert.deepEqual(progress, [0,1,2,3,4,5].map(n => [n,5]));
  assert.equal(results.pop().phase, 'paused');
  assert.deepEqual(results.map(r => r.phase),['paused','handoff','handoff','handoff','awaiting_owner_acceptance']);
  assert.equal(json(join(dirs[1],'result.json')).doubts.length,2);
  assert.equal(json(join(dirs[2],'result.json')).spent,1);
  assert.equal(json(join(dirs[3],'result.json')).spent,0);
  assert.equal(results[4].spent,3);
  await assert.rejects(resumeGoalCycle({directory:dirs[0],expectedRevision:0}));
  await resumeGoalCycle({directory:dirs[0],expectedRevision:results[0].revision});
  const result = spawnSync(process.execPath,['--experimental-strip-types','scripts/eve-amc.mjs','run',dirs[0]],{ cwd:root,encoding:'utf8' });
  assert.equal(result.status,0,result.stderr || result.stdout);
  assert.deepEqual(JSON.parse(result.stdout)[0].output,data);
});

void test('resume after each saved worker result or rejection, without replaying completed work', async t => {
  const folder = base(t);
  for (const [index,kind,attempt] of [[0,'worker',1],[1,'reviewer',1],[2,'worker',2],[3,'reviewer',1]]) {
    const directory = join(folder,String(index));
    await draft(directory,meeting);
    await approve(directory);
    const adapters = eveAdapters(directory);
    // Interrupt immediately after AMC durably publishes the operation receipt.
    const rename = fs.renameSync;
    let paused;
    try {
      fs.renameSync = (from,to) => {
        rename(from,to);
        if (to !== join(directory,'state.json')) return;
        const state = json(to);
        if (state.operation?.kind === kind && state.operation.status === 'result' &&
            state.attempts.table === attempt && state.phase !== 'paused') stopGoalCycle(directory);
      };
      syncBuiltinESMExports();
      paused = await runGoalCycle({directory,...adapters});
    } finally {
      fs.renameSync = rename;
      syncBuiltinESMExports();
    }
    assert.equal(paused.phase,'paused');
    assert.equal(paused.operation.status,'result');
    const resume = () => resumeGoalCycle({directory,expectedRevision:paused.revision});
    if (index === 3) {
      writeFileSync(join(directory,'result.json'),'{}');
      await assert.rejects(resume);
      continue;
    }
    await resume();
    const [result] = await runJobs([directory]);
    assert.equal(result.phase,'awaiting_owner_acceptance');
    assert.equal(result.spent,4);
    assert.equal(result.tasks[0].attempts,2);
    assert.equal(result.invocations,'4/4');
  }
});

void test('a changed input or model never runs under the original approval', async t => {
  const dir = join(base(t),'changed');
  await draft(dir,meeting);
  await approve(dir);
  for (const req of [{source,data,model:'qwen2.5:1.5b'}, {...meeting, data:[data[0]]}, {...meeting,source:source+'#'}]) {
    writeFileSync(join(dir,'request.json'),JSON.stringify(req));
    const [r] = await runJobs([dir]);
    assert.equal(r.phase,'error');
    assert.equal(readGoalCycle(dir).invocations,0);
  }
});

void test('CLI creates new state only and requires explicit revision and owner', t => {
  const dir = join(base(t),'cli');
  const invoke = (command,...args) => spawnSync(process.execPath,['--experimental-strip-types','scripts/eve-amc.mjs',command,dir,...args],
    {cwd:root,encoding:'utf8'});
  const init = () => invoke('init',examples+'meeting.eve',examples+'meeting-input.json','--replay',examples+'meeting-replay.json');
  assert.equal(init().status,0);
  assert.equal(init().status,2);
  assert.equal(invoke('run').status,3);
  assert.equal(invoke('approve','0').status,2);
  assert.equal(invoke('approve','1','synthetic-test').status,2);
  assert.equal(invoke('approve','0','synthetic-test').status,0);
  assert.equal(invoke('run').status,0);
  assert.equal(JSON.parse(invoke('status').stdout).phase,'awaiting_owner_acceptance');
});
