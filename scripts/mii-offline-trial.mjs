// Fixed public data only. Never export a session, an account identifier or model prose.
import assert from 'node:assert/strict';
import { randomUUID, createHash } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { writeFileSync, appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { poolApp } from '../tests/fixtures/noah/compute-pool.mjs';
import { NOAH_EVE_HERMES_PROJECT as projectId } from '../lib/noah-cloud-contract.ts';

export const lot = {agents:['market:tool:rockstar-csv-cleanup'],
  source:'item,qty\napple , 3\napple , 3\npear,4'};
const hash = text => createHash('sha256').update(text).digest('hex');

// Closed rehearsal using the pool API, SQLite and two test participants, no live grants.
export async function isolatedPool() {
  const cleanup = [];
  try {
    const pool = poolApp({after:fn=>cleanup.push(fn)}, {canaryReward:0});
    await pool.grant('requester', 10);
    const peers = [];
    for (const name of ['one','two']) {
      const peer = await pool.join(name);
      await peer.prove();
      peers.push(peer);
    }
    const {requestId} = await pool.request('requester', [lot]);
    for (const peer of peers) assert.equal(await peer.work(),1);
    const {jobs,results} = await pool.board('requester',requestId);
    assert.equal(jobs[0].status,'done');
    assert.equal(results[0].verifiedBy,'quorum');
    assert.equal((await pool.store.ledger.audit()).balanced,true);
    return {mode:'isolated',requestId, text:results[0].result.text};
  } finally { for (const fn of cleanup.reverse()) fn(); }
}

// Private runner only. Never give a hosted public workflow an eSIM credential.
// The only permitted input here is the public sample. Refusal must not trigger a local fallback.
export async function livePool(token, requestId, send=fetch, pause=sleep) {
  if (!token?.startsWith('rock_esim_') || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(requestId))
    throw Error('An authorized eSIM and a stable request UUID are required');
  const origin='https://avoado.si';
  const url=origin+'/api/noah/shared-compute/pool';
  const headers={Authorization:'Bearer '+token,Origin:origin,'Content-Type':'application/json'};
  async function api(query,body){
    const r=await send(url+query,{headers,method:body?'POST':'GET',redirect:'error',
      signal:AbortSignal.timeout(20000),body:body?JSON.stringify(body):undefined});
    if(!r.ok) throw Error('Pool HTTP '+r.status);
    return r.json();
  }
  const status=await api('?requestId='+requestId);
  if(!status.open || !status.accepting || !status.ownerScope || status.jobConsentVersion!=='pool-requester-v1')
    throw Error('Shared pool unavailable or consent changed');
  headers['X-Rock-Owner-Scope']=status.ownerScope;
  if(!status.jobs.length) await api('',{action:'submit',requestId,workload:'eve-agent-chain-v1',
    lots:[lot],consentVersion:status.jobConsentVersion,acceptThirdParty:true});
  for(let i=0;i<40;i++){
    const board=await api('?requestId='+requestId);
    if(board.ownerScope!==status.ownerScope) throw Error('Pool owner changed');
    if(board.jobs?.[0]?.status==='done'){
      const r=board.results?.[0];
      if(r?.status!=='verified' || !r.receiptId || r.verifiedBy!=='quorum') throw Error('No participant quorum');
      return {mode:'live',requestId,text:r.result.text};
    }
    if(board.jobs?.[0]?.status!=='open') throw Error('Pool job unavailable');
    await pause(5000);
  }
  throw Error('Pool job pending. Resume with the same request UUID');
}

export async function cloud(csv, jobId, send=fetch, pause=sleep) {
  const origin='https://avoado.si';
  let cookie;
  let scope = null;
  async function call(path,body) {
    const headers={Origin:origin,Accept:'application/json'};
    if(cookie) headers.Cookie=cookie;
    if(scope) headers['X-Rock-Owner-Scope']=scope;
    if(body) headers['Content-Type']='application/json';
    const res=await send(origin+'/api/noah/'+path,{method:body?'POST':'GET',headers,
      redirect:'error',signal:AbortSignal.timeout(30000),body:body?JSON.stringify(body):undefined});
    const set=res.headers.get('set-cookie');
    if(set?.startsWith('__Host-noah_access=')) cookie=set.split(';')[0];
    if(!res.ok) throw Error('Noah '+path.split('?')[0]+' HTTP '+res.status);
    return res.json();
  }
  await call('session',{});
  assert.ok(cookie);
  const path='cloud-agents', query=path+'?projectId='+projectId;
  const status=await call(query);
  assert.equal(status.profile?.key,'hermes');
  scope=status.ownerScope;
  assert.ok(scope);
  const connectionId=randomUUID();
  await call(path,{action:'connect',projectId,id:connectionId,confirm:true});
  for(let i=0;i<24;i++){
    await pause(2500);
    const {connection:c}=await call(query);
    if(c?.id===connectionId && c.state==='connected') break;
    if(c?.state==='failed'||i===23) throw Error('Noah connection unavailable');
  }
  const prompt='次の公開サンプルの在庫を集計し、合計個数を半角数字で記して短く日本語で報告してください。\n'+csv;
  let {job}=await call(path,{action:'start',projectId,connectionId,jobId,prompt,confirm:true});
  for(let i=0;i<60;i++){
    assert.equal(job?.id,jobId);
    if(job.state==='returned'){
      const text=job.result?.text?.normalize('NFKC');
      const expected=csv.trim().split('\n').slice(1).reduce((sum,row)=>sum+Number(row.split(',')[1]),0);
      const total=text?.match(/(?<![0-9])[0-9]{1,4}(?![0-9])/g)?.map(Number).find(n=>n===expected);
      if(total===undefined) throw Error('Total not verified');
      return {jobId,total,resultSha256:hash(text),completedAt:job.completedAt};
    }
    if(!['queued','running'].includes(job.state)) throw Error('Noah '+job.state);
    await pause(3000);
    ({job}=await call(query+'&jobId='+jobId));
  }
  throw Error('Noah result pending');
}

export async function trial(){
  const startedAt=Date.now();
  const args=process.argv.slice(2);
  if(args.length && (args.length!==2 || args[0]!=='--share-public-sample' || process.env.GITHUB_ACTIONS))
    throw Error('Unsupported mode');
  const pool=args.length ? await livePool(process.env.MII_ESIM_TOKEN,args[1]) : await isolatedPool();
  assert.equal(pool.text,'item,qty\r\napple,3\r\npear,4\r\n');
  const result=await cloud(pool.text,pool.requestId);
  const receipt={version:1,run:process.env.GITHUB_RUN_ID??'local',startedAt,pool,...result,receivedAt:Date.now()};
  writeFileSync('mii-result.json',JSON.stringify(receipt)+'\n',{flag:'wx',mode:0o600});
  if(process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT,'summary=MII1-'+result.jobId+'-'+result.total+'\n');
  console.log('Verified public CSV and Noah result',result.jobId);
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) await trial();
