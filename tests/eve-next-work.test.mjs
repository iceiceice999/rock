import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { nextWork, checkProposals } from '../lib/eve-next-work.ts';
import { orderInput, workPass } from '../scripts/eve-next-work.mjs';

const item = id => ({ id, description:'集計表を作る', owner:'本人', input:'公開資料', output:'表', acceptance:'元の件数と一致' });
function fixture(t, ids=['A','B','C','C']) {
  const root=mkdtempSync(join(tmpdir(),'eve-planner-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const data={goal:'集計する',incoming:ids.map(item),active:['A'],done:['B']};
  const calls=[];
  const run=(opts={})=>workPass({root,batches:[{name:'owner',read:()=>data}], infer:async (_,w)=>{calls.push(w.id);return '新しい資料がある';},...opts});
  return {root,run,calls,data};
}
void test('one pass creates only the new task and restart does not repeat it',async t=>{
  const f=fixture(t);
  assert.equal((await f.run()).created,1);
  assert.equal((await f.run()).created,0);
  assert.deepEqual(f.calls,['C']);
  assert.match(readFileSync(join(f.root,'次の仕事.txt'),'utf8'),/新しい資料がある/);
});
void test('known reasons, empty scans, and active jobs use no model',async t=>{
  const f=fixture(t,['A','B']);
  await f.run();
  f.data.incoming.push({...item('C'),reason:'公開済み'});
  assert.equal((await f.run()).created,1);
  f.data.incoming=[];
  await f.run();
  assert.equal(f.calls.length,0);
});
void test('replay, conflict, impersonation and out-of-scope IDs cannot become proposals',t=>{
  const f=fixture(t);
  const batch=nextWork(f.data);
  const a={id:'C',reason:'必要'};
  for (const reply of [[a,a],[{...a,id:'A'}],[{...a,owner:'別人'}],[{...a,send:true}],[{...a,output:'別物'}]])
    assert.throws(()=>checkProposals(batch,reply));
  f.data.incoming.push({...item('C'),input:'差し替え'});
  assert.throws(()=>nextWork(f.data));
});
void test('a new pass processes the remaining records, three at most per pass',async t=>{
  const f=fixture(t,['C','D','E','F','G']);
  assert.equal((await f.run()).created,3);
  assert.equal((await f.run()).created,2);
  assert.equal((await f.run()).created,0);
});
void test('concurrent passes claim once, lost inference is held across restarts',async t=>{
  const f=fixture(t);
  let calls=0;
  const opts={infer:async()=>{calls++;throw Error('unknown');}};
  await Promise.all([f.run(opts),f.run(opts)]);
  assert.equal((await f.run()).review,1);
  assert.equal(calls,1);
  assert.equal(f.calls.length,0);
});
void test('stop, cancellation and newly taken jobs prevent late acceptance',async t=>{
  for (const effect of ['stop','active','change']) {
    const f=fixture(t);
    const result=await f.run({infer:async()=>{
      if(effect==='stop')writeFileSync(join(f.root,'STOP'),'');
      if(effect==='active')f.data.active.push('C');
      if(effect==='change')f.data.goal='別件';
      return 'draft';
    }});
    assert.equal(result.created,0);
    assert.equal(result.review,1);
    assert.equal((await f.run()).calls,0);
  }
});
void test('existing search contributes fresh public references only',async t=>{
  const f=fixture(t);
  const raw={at:1200, jobs:[{id:'8'}],discovery:{development:[
    {id:'8',applicants:1,ceiling:10},{id:'42',applicants:3,ceiling:20,privateText:'private'},
  ]}};
  assert.throws(()=>orderInput(raw,8000000));
  const batch=orderInput(raw,1300);
  assert.doesNotMatch(JSON.stringify(batch),/private/);
  assert.deepEqual(nextWork(batch).candidates.map(w=>w.id),['coconala:42']);
  assert.equal((await f.run({batches:[{name:'search',read:()=>batch}]})).calls,0);
});
