import test from 'node:test'
import assert from 'node:assert/strict'
import {run,examples} from './ledger.mjs'
const setup=()=>{const state={};return (input=examples['06'])=>run('06',input,state,{now:'2027-01-01T00:00:00Z'})}
test('未入金から着金・再送・金額不明・確定まで',()=>{
 const go=setup(),r=go()
 assert.deepEqual(r.estimate,{gross:1000,fee:100,profit:700,author:420,operator:280,loss:0})
 assert.deepEqual(r.history.map(h=>h.phase),['unpaid','received','refund_unknown'])
 assert.equal(r.net,null);assert.equal(r.adjusted,null);assert.equal(r.received,1000)
 const next=go({order:r.order,events:[{type:'refund',id:'RF-1',receipt:'TX-1',amount:200}]})
 assert.equal(next.adjusted.profit,520);assert.equal(next.net,800);assert.equal(next.history[2].amount,null)
 assert.equal(next.paymentExecuted,false)
})
test('返金超過は原子的に取り消し、入金ID競合を拒否',()=>{
 const go=setup(),r=go()
 assert.throws(()=>go({order:r.order,events:[{type:'refund',id:'RF-1',receipt:'TX-1',amount:1001}]}))
 assert.equal(go({order:r.order}).net,null)
 assert.throws(()=>go({...examples['06'],order:'別'}))
})
test('分割入金、端数、見込と現金を区別',()=>{
 const go=setup(),r=go({...examples['06'],sales:101,cost:0,events:[{type:'receipt',id:'a',amount:50}]})
 assert.equal(r.phase,'partial');assert.equal(r.estimate.author+r.estimate.operator,91)
 assert.equal(go({order:r.order,events:[{type:'receipt',id:'b',amount:51}]}).received,101)
})
