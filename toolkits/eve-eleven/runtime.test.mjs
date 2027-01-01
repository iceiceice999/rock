import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {openStore,localModels} from './cli.mjs'
import {execute,ids,examples} from './agents.mjs'
import {calendar} from './calendar.mjs'
const now='2027-01-01T00:00:00.000Z',ctx={now,runId:'test'}
test('11本は個別に選択でき、全例が保存可能',async()=>{
 const db=openStore(':memory:')
 try{
  assert.equal(ids.length,11)
  for(const id of ids){
    const r=await db.run(id,examples[id],id,ctx)
    assert.notEqual(r.result.status,'failed',id)
    assert.deepEqual(JSON.parse(db.get(id).report),JSON.parse(JSON.stringify(r)))
  }
  assert.equal(db.history().length,11)
 }finally{db.close()}
})
test('再起動後も同じ実行を返し、異なる注文内容の上書きを拒否',async t=>{
 const folder=mkdtempSync(join(tmpdir(),'eve-eleven-'))
 t.after(()=>rmSync(folder,{recursive:true,force:true}))
 const file=join(folder,'db')
 let db=openStore(file)
 const first=await db.run('06',examples['06'],'one',ctx)
 db.close()
 db=openStore(file)
 try{
  assert.deepEqual(await db.run('06',examples['06'],'one'),first)
  await assert.rejects(db.run('06',{order:'different'},'one'))
  assert.equal((await db.run('06',{order:first.result.order},'two')).result.received,1000)
 }finally{db.close()}
})
test('未完了を再送せず、破棄された遅着応答を採用しない',async()=>{
 const db=openStore(':memory:')
 let resolve
 const x={...examples['03'],mode:'local-model'}
 try{
  const pending=db.run('03',x,'pending',{infer:()=>resolve?Promise.reject(Error('interrupted')):new Promise(r=>{resolve=r})})
  await assert.rejects(db.run('03',x,'pending'),/不明/)
  await assert.rejects(db.run('03',x,'other'),/前回/)
  db.abandon('pending')
  resolve({text:'{}'})
  await assert.rejects(pending,/破棄/)
 }finally{db.close()}
})
test('宛先同意と三連続無信号、再送時の受信箱を照合',async()=>{
 const db=openStore(':memory:')
 try{
  await db.run('10',{action:'consent',recipientId:'owner'})
  for(const eventId of ['a','a','b','c','c']){
   const r=await db.run('10',{...examples['10'],eventId})
   assert.equal(r.result.status,'done')
  }
  assert.equal(db.inbox().length,1)
 }finally{db.close()}
})
test('空の工程、循環、偽の完了を拒否',async()=>{
 const x=await execute('01',{steps:[{id:'a',dependsOn:['b']},{id:'b',dependsOn:['a']},{id:'c'}]}, {},ctx)
 assert.equal(x.result.status,'blocked')
 assert.deepEqual(x.result.outputs,{})
})
test('工程から入力行数を計算し、後続工程に保存',async()=>{
 const {result}=await execute('01',{steps:[{id:'a',kind:'count',csv:'k\na\nb',header:true},{id:'b',kind:'save',dependsOn:['a']}]},{},ctx)
 assert.deepEqual(result.outputs.b,{rows:2})
})
test('原文の引用が正しくても担当を変えた応答は棄却',async()=>{
 const x={...examples['03'],mode:'local-model',definition:'担当を抜き出す'}
 const infer=async()=>({text:JSON.stringify([{assignee:'別人',task:'原稿',due:'1月10日',source:'青木は原稿を1月10日まで。'}])})
 assert.equal((await execute('03',x,{},{...ctx,infer})).result.status,'failed')
})
test('別モデル、外部URL、プロトタイプ変更を拒否',async()=>{
 await assert.rejects(localModels({candidate:'https://example.invalid'})({model:'candidate',prompt:'hello'}))
 await assert.rejects(execute('04',JSON.parse('{"__proto__":{"owner":true}}'),{},ctx))
})
test('カレンダー出力は改行を命令にせず、週次の発火のみ',()=>{
 const body=calendar({id:'1',version:1,state:'active',nextAt:now,text:'整理\nATTENDEE:malicious'},now)
 assert.match(body,/RRULE:FREQ=WEEKLY/)
 assert.doesNotMatch(body,/\r\nATTENDEE:/)
 assert.throws(()=>calendar({state:'deleted'},now))
})
test('1,350 と 350 を区別し、失格モデルを順位に入れない',async()=>{
 const x=examples['02']
 const r=await execute('02',{...x,answers:Object.fromEntries(x.modelIds.map(id=>[id,{total:1350,duplicateCount:1,missingDayCount:1}]))},{},ctx)
 assert.equal(r.result.task.validTotal,350);assert.deepEqual(r.result.ranking,[])
})
