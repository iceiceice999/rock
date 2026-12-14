import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {cloud,isolatedPool,livePool} from '../scripts/mii-offline-trial.mjs';

const csv='item,qty\r\napple,3\r\npear,4\r\n';
void test('isolated ledger and two participants verify the CSV',async()=>{
  const r=await isolatedPool();
  assert.equal(r.mode,'isolated');
  assert.equal(r.text,csv);
});
void test('closed pool never silently uses the fixture',async()=>{
  await assert.rejects(livePool('rock_esim_test',randomUUID(),async()=>new Response('',{status:401})),/401/);
});
void test('only quorum verified results cross from a live pool',async()=>{
  const requestId=randomUUID();
  const board={open:true,accepting:true,ownerScope:'owner',jobConsentVersion:'pool-requester-v1',jobs:[]};
  let submits=0;
  const send=async(url,{body})=>{
    if(body){
      assert.equal(JSON.parse(body).requestId,requestId);submits++;
      board.jobs=[{status:'done'}];board.results=[{status:'verified',receiptId:'valid',verifiedBy:'quorum',result:{text:csv}}];
    }
    return Response.json(board);
  };
  assert.equal((await livePool('rock_esim_test',requestId,send)).text,csv);
  board.results[0].verifiedBy='referee';
  await assert.rejects(livePool('rock_esim_test',requestId,send),/quorum/);
  assert.equal(submits,1);
});
void test('Noah gets the same id, starts once and rejects incorrect totals',async()=>{
  let n=0,connection,starts=0;
  const id=randomUUID();
  const send=async(url,init)=>{
    const body=JSON.parse(init.body||'{}');
    if(url.endsWith('/session')) return Response.json({},{headers:{'set-cookie':'__Host-noah_access=test; Secure'}});
    if(body.action==='connect') connection={id:body.id,state:'connected'};
    if(body.action==='start'){
      starts++;assert.equal(body.jobId,id);
      return Response.json({job:{id,state:'running'}});
    }
    if(url.includes('jobId=')) return Response.json({job:{id,state:'returned',result:{text:n++?'17個':'7個'}}});
    return Response.json({profile:{key:'hermes'},connection,ownerScope:'owner'});
  };
  const run=()=>cloud(csv,id,send,async()=>{});
  assert.equal((await run()).total,7);
  assert.equal(starts,1);
  await assert.rejects(run(),/Total/);
});
