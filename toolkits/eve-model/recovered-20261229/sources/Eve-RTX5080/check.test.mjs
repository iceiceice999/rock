import {test} from 'node:test';
import assert from 'node:assert/strict';
import {model,pick5080,offload,client,verify,safeText} from './runtime.mjs';
import {example,plan,savePlan} from './planner.mjs';
import {compileTeam} from './lib/eve-team.ts';
import {mkdtempSync,rmSync,readFileSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:http';
import {once} from 'node:events';
const session={verified:model.sha,consent:model.sha};
const a={role:'抜き出し',goal:'担当と期限を表にする',expect:'不明なら未定にする',keyword:'期限',quote:false,needs:'request',work:'chores'};
const b={role:'作成',goal:'表から確認文の下書きを書く',expect:'送信しない',keyword:'',quote:false,needs:'previous',work:'write'};
test('GPU 5080 only',()=>{assert.equal(pick5080('Available devices:\n  Vulkan0: Intel\n Vulkan1: NVIDIA GeForce RTX 5080 (16 GiB)'), 'Vulkan1');assert.throws(()=>pick5080('Vulkan0: NVIDIA GeForce RTX 3080'));assert.throws(()=>pick5080('RTX 5080'));});
test('require actual offload',()=>{assert.equal(offload('load_tensors: offloaded 33/33 layers to GPU'),'33/33');assert.equal(offload('offloaded 0/33 layers to GPU'),null);assert.equal(offload('available 5080'),null);});
test('local endpoint only',()=>{assert.throws(()=>client('http://192.168.1.1:8080',{}));});
test('model consent and matching verified bytes required',async()=>{await assert.rejects(plan(example,{...session,consent:null}));await assert.rejects(plan(example,{...session,verified:'other'}));});
test('reject broken dependencies; one retry',async()=>{let n=0;await assert.rejects(plan(example,{...session,ask:async()=>{n++;return {agents:[b]}}}));assert.equal(n,2)});
test('model refusal is final',async()=>{let n=0;await assert.rejects(plan(example,{...session,ask:async()=>{n++;throw Error('refused')}}));assert.equal(n,1)});
test('control characters',()=>{assert.equal(safeText('a\u001b\u0007b'),'ab')});
test('corrupt weights',async()=>{const dir=mkdtempSync(join(tmpdir(),'test-'));try{const file=join(dir,'x');writeFileSync(file,'abc');await assert.rejects(verify(file,{bytes:3,sha:'bad'}));await assert.rejects(verify(file,model))}finally{rmSync(dir,{force:true,recursive:true})}});
test('loopback simulated inference, Eve 2 compiler and explicit save',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'test-'));
 const server=createServer(async(req,res)=>{
 let s='';for await(const chunk of req)s+=chunk;
 const d=JSON.parse(s);const ok=req.url==='/v1/chat/completions'&&req.headers.authorization==='Bearer test'&&d.response_format.json_schema.schema.properties.agents.items.required.includes('work')&&d.messages.at(-1).content===example;
 res.writeHead(ok?200:403,{'Content-Type':'application/json'});
 res.end(JSON.stringify({choices:[{message:{content:JSON.stringify({agents:[a,b]})},finish_reason:'stop'}]}));
 });
 server.listen(0,'127.0.0.1');await once(server,'listening');
 try{const v=await plan(example,{...session,ask:client('http://127.0.0.1:'+server.address().port,{Authorization:'Bearer test'})});
 assert.equal(v.taskCount,2);assert.ok(v.source.startsWith('eve 2'));const saved=savePlan(dir,v);
 const t=compileTeam(readFileSync(join(saved,'plan.eve'),'utf8'));
 assert.deepEqual(t.children[1].inputs,['依頼','担当1']);assert.ok(readFileSync(join(saved,'plan.txt'),'utf8').includes('送信しない'));
 }finally{server.close();rmSync(dir,{force:true,recursive:true})}
});
