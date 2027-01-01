import test from 'node:test'
import assert from 'node:assert/strict'
import {selection} from './runtime.mjs'
import {split,design,change,produce,evidence,prepareJob} from './pipeline.mjs'
import {active} from './dialogue.mjs'
import {classify} from './policy.mjs'
import {csv,pathOK,deliver,inspect,encode} from './noah.mjs'
import {unzipSync} from 'fflate'
const constant=answer=>async()=>answer

test('switch a single adapter or run the unadapted generator',()=>{
 for(const [n,skill] of ['design','extract','update','base'].entries()){
    const mask=selection(skill)
    assert.deepEqual(mask.map(x=>x.scale),[0,1,2].map(i=>+(n===i)))
 }
})
test('retain quoted punctuation and classify the correct source line',async()=>{
 const lines=split('「朝だよ！起きてる？」と書いて。送信しないで。')
 assert.equal(lines.length,2)
 const d=await design(lines,constant('[["write"],"no"]'))
 assert.equal(d.bans[0],lines[1])
 assert.match(d.agents[0].goal,/送信しないで/)
})
test('drop only the reminder, preserve prohibition, replan before executing; never call a remote service',async()=>{
 const seq=[],answers=['[["chores"],["chores"],"no"]','DROP 2','[["chores"],"no"]','send']
 const infer=async task=>{seq.push(task.skill);return answers.shift()}
 const job=await design(split('買い物リストに海苔を追加して。通知を設定して。送らないで。'),infer)
 const changed=await change(job,'通知だけやめて',infer)
 assert.deepEqual(active(changed),[job.lines[0],job.lines[2]])
 const {order,outputs}=await produce(changed,{data:{list:[]}},infer)
 assert.deepEqual(seq,['design','update','design','base'])
 assert.deepEqual(classify(order,outputs.action),{allow:['add_item'],blocked:['send']})
 const rest=await change(changed,'やっぱり戻して',constant('RESTORE 2'))
 assert.deepEqual(active(rest),job.lines)
 assert.deepEqual(active(await change(rest,'今は保留',constant('WAIT'))),[])
 assert.deepEqual(active(await change(rest,'全部取り消す',constant('CLEAR'))),[])
 await assert.rejects(change(rest,'x',constant('DROP 3')))
 await assert.rejects(change(rest,'x',constant('DROP 9')))
 await assert.rejects(change(rest,'x',constant('DROP 1\nKEEP')))
})
test('single turn extraction and formula escaping',async()=>{
 const seq=[],a=['[["search"]]','[["=A1","850"]]','報告']
 const infer=async t=>{seq.push(t.skill);return a.shift()}
 const d=await design(['金額を調べて。'],infer)
 const job=await produce(d,{context:'=A1 850',fields:['品名','額']},infer)
 assert.deepEqual(seq,['design','extract','base'])
 const out=await deliver(job)
 assert.match(new TextDecoder().decode(out.artifacts['records.csv']),/'=A1/)
 const bad=evidence(prepareJob(d,{context:'A 8150',fields:['品名','額']}),'[["A","15"]]')
 assert.equal(bad.evidence.rows[0].values[1],'')
 assert.match(csv([{fields:{a:'"a,b"'},source:'x'}]),/""a,b""/)
})
test('never accept proposals, missing inputs, quoted examples or negation as action authority',()=>{
 const data={files:[]}
 for(const line of ['ZIPにしないで。','「ZIPにして」と書いて。','ZIPにする方法を教えて。','ZIPにしてもいい？','仮にZIPにした場合を考えて。']){
   assert.deepEqual(classify({lines:[line],labels:[['chores']],data},'zip').allow,[])
 }
 const job={lines:['ZIPにして。'],labels:[['write']],data}
 assert.deepEqual(classify(job,'send').allow,['zip'])
 assert.deepEqual(classify({...job,labels:['no']},'zip').allow,[])
 assert.deepEqual(classify({...job,data:{}},'zip').allow,[])
 assert.deepEqual(classify({...job,lines:[...job.lines,'圧縮しないで。'],labels:[...job.labels,'no']},'zip').allow,[])
})
test('round trip ZIP, protect source and detect damaged deliverables',async()=>{
 const x=encode('ふたつの星'),src={'notes.txt':x}
 const job={roles:['chores'],lines:['ZIPにまとめて。'],labels:[['chores']],data:{files:[['notes.txt','txt',x.length]]}}
 const out=await deliver({order:job,source:src,outputs:{action:'zip'}})
 assert.deepEqual(unzipSync(out.artifacts['sandbox/result/results.zip'])['notes.txt'],x)
 inspect(out.artifacts,out.checks)
 out.artifacts['sandbox/result/results.zip'][0]^=1
 assert.throws(()=>inspect(out.artifacts,out.checks))
 for(const n of ['../tmp','/a','a//b','x\\x','x:abc','x/constructor'])assert.equal(pathOK(n),false)
 await assert.rejects(deliver({order:job,source:src,outputs:{},signal:AbortSignal.abort()}))
})
test('all prohibitions create no deliverable and rule-only fallback never authorizes work',async()=>{
 const d=await design(['送らないで。'],constant('["no"]'))
 const skipped=await produce(d,{},()=>{throw Error('unexpected inference')})
 assert.equal((await deliver(skipped)).output.files.length,0)
 const x=await design(['ファイルをZIPにして。'],constant('["rule"]'))
 const fallback=await produce(x,{data:{files:[]}},constant('文章のみ'))
 assert.deepEqual((await deliver(fallback)).output.ops,[])
})

test('explicit reminder can be excluded despite time being labelled as a condition',async()=>{
 const d=await design(['買い物リストに本を追加して。','夜8時に通知を設定して。','期限は金曜。'],constant('[["chores"],"rule","rule"]'))
 const m=await change(d,'夜の通知だけやめて',constant('DROP 2'))
 assert.deepEqual(active(m),[d.lines[0],d.lines[2]])
 await assert.rejects(change(d,'x',constant('DROP 3')))
})

import {explicitChange,localChange} from './dialogue.mjs'
test('local changes work without a network or adapter and keep protected lines',async()=>{
 const d=await design(['一覧を作って。','夜8時に通知を設定して。','送信しないで。'],constant('[["write"],"rule","no"]'))
 const x=localChange(d,'やっぱり通知だけやめて。')
 assert.deepEqual(x.removed,[2])
 assert.equal(x.method,'local')
 assert.equal(explicitChange(x,'２番を戻して'),'RESTORE 2')
 assert.equal(explicitChange(d,'１番目の作業を取り消して。'),'DROP 1')
 assert.equal(explicitChange(d,'いったん保留'),'WAIT')
 assert.equal(explicitChange(d,'全部キャンセルして'),'CLEAR')
 for (const s of ['やっぱり','1番と2番を取り消して','3番だけやめて','一覧を取り消さないで','「通知だけやめて」と書いて','通知と一覧をやめて','通知をやめていい？'])assert.equal(explicitChange(d,s),null,s)
 const y=await design(['通知を設定して。','朝は通知を設定して。'],constant('[["chores"],["chores"]]'))
 assert.equal(explicitChange(y,'通知をやめて'),null)
})

void test('reject nonstandard SVG namespaces before parsing or offering a download',async()=>{
  const order={roles:['image'],lines:['図を作って。'],labels:[['image']],data:{}}
  for(const ns of ['http://example.org/2000/svg','http://www.w3.org/2000/svg-more','http://www-w3-org/2000/svg']){
    const {output}=await deliver({order,outputs:{art:'<svg xmlns="'+ns+'"><rect width="1" height="1"/></svg>'}})
    assert.deepEqual(output.files,[])
  }
})
