import assert from 'node:assert/strict';
import {createInterface} from 'node:readline';
import {randomUUID} from 'node:crypto';
import {setTimeout as wait} from 'node:timers/promises';
import {
  SIGNATURE_WORKLOAD as workload, normalizeSignatureInput, normalizeSignatureResult,
  runSignature, sampleSignatureInput, signatureUnits
} from '../../../../../public/noah-shared-compute/pool-programs.mjs';

const digest='76c43c53fbc151b317296707275a22858b98d9fbfd8ede4937f5ce6e8ce776a7';
const lines=createInterface({input:process.stdin});
const iterator=lines[Symbol.asyncIterator]();
async function usb(message) {
  console.log(JSON.stringify(message));
  const {value}=await iterator.next();
  const answer=JSON.parse(value);
  if(answer===null) throw Error('USB unavailable');
  return answer;
}

// Board calculates all 64 minima; the gateway ranks matching pairs.
function combine(signatures) {
  const pairs=[];
  for(let i=0;i<signatures.length;i++) for(let j=i+1;j<signatures.length;j++){
    let same=0;
    for(let k=0;k<512;k+=8)
      if(signatures[i].slice(k,k+8)===signatures[j].slice(k,k+8)) same++;
    if(same>=32) pairs.push([i,j,same]);
  }
  pairs.sort((a,b)=>b[2]-a[2]||a[0]-b[0]||a[1]-b[1]);
  return normalizeSignatureResult({signatures,pairs:pairs.slice(0,400)});
}

async function offer(call, trial=false) {
  const start=performance.now();
  const {leases,now}=await call('claim',{max:1,workloads:[workload]});
  if(!leases.length) { console.error('No lease'); return false; }
  const lease=leases[0];
  const {runId,leaseId}=lease;
  let submitting=false;
  try {
    if(lease.workload!==workload || lease.artifactSha256!==digest) throw Error('Unsupported program');
    const input=normalizeSignatureInput(lease.input);
    const budget=Math.min(10000,lease.lotMs,lease.expiresAt-now-2000);
    if(!(budget>0) || signatureUnits(input)>1 || input.docs.length>64) throw Error('Outside board limits');
    const signatures=await usb({docs:input.docs,ms:budget});
    assert.equal(signatures.length,input.docs.length);
    const result=combine(signatures);
    const elapsedMs=Math.ceil(performance.now()-start);
    if(elapsedMs>=budget) throw Error('Time budget exhausted');
    if(trial) assert.deepEqual(result,runSignature(input));
    submitting=true;
    const {state}=await call('complete',{runId,leaseId,result,elapsedMs});
    assert.ok(['accepted','returned'].includes(state));
    console.error('Cardputer',input.docs.length,'docs',elapsedMs,'ms',state);
    return true;
  } finally {
    if(!submitting) await call('release',{runId,leaseId});
  }
}

async function deliver(board,tag) {
  const r=board.results?.[0];
  assert.ok(board.jobs.length===1 && board.jobs[0].status==='done' &&
            board.results.length===1 && r.status==='verified' && r.receiptId && r.verifiedBy==='quorum');
  const {signatures,pairs}=normalizeSignatureResult(r.result);
  assert.equal(signatures.length,192);
  assert.equal(await usb({done:[tag,signatures.length,pairs.length].join(' ')}),true);
  console.error('quorum',r.receiptId,signatures.length,'docs',pairs.length,'pairs');
}

async function trial() {
  const {poolApp}=await import('../../../../../tests/fixtures/noah/compute-pool.mjs');
  const cleanup=[];
  try {
    const pool=poolApp({after:fn=>cleanup.push(fn)},{canaryReward:0});
    const card=await pool.join('card');
    const call=async (...args)=>{
      const {status,data}=await card.call(...args);
      assert.equal(status,200);
      return data;
    };
    const one=await pool.join('one'), two=await pool.join('two');
    await one.prove(); await two.prove();
    await pool.grant('card',40); await pool.grant('other',10);
    const id=randomUUID(),tag=id.slice(0,8);
    const seed=await usb({ask:tag});
    const big=sampleSignatureInput(seed,192,44);
    await pool.request('card',[big],workload,id);
    assert.equal(await one.work(),1);
    assert.equal(await two.work(),1);
    const board=await pool.board('card',id);
    assert.deepEqual(board.results[0].result,runSignature(big));
    await deliver(board,tag);
    for(let i=0;i<pool.config.newHostCanaries;i++) assert.ok(await offer(call,true));
    const small={docs:['  A　B😀','a b😀 ', ' ', 'Z', '海'.repeat(50)+' ABC', '海'.repeat(50)+' abc']};
    const {requestId}=await pool.request('other',[small],workload);
    assert.ok(await offer(call,true));
    assert.equal(await one.work(),1);
    const result=(await pool.board('other',requestId)).results[0];
    assert.equal(result.verifiedBy,'quorum');
    assert.deepEqual(result.result,runSignature(small));
    assert.equal((await pool.store.ledger.audit()).balanced,true);
    console.error('isolated contribution quorum',result.receiptId);

  } finally { for(const fn of cleanup.reverse()) fn(); }
}

const origin='https://avoado.si';
async function api(query,headers,body) {
  const response=await fetch(origin+'/api/noah/shared-compute/pool'+query,{
    headers:{'Content-Type':'application/json',...headers},redirect:'error',
    method:body?'POST':'GET',body:body?JSON.stringify(body):undefined,
    signal:AbortSignal.timeout(15000)
  });
  if(!response.ok) throw Error('Pool HTTP '+response.status);
  return response.json();
}

async function liveRequest(id) {
  const token=process.env.MII_ESIM_TOKEN;
  if(!token?.startsWith('rock_esim_') ||
    !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(id))
    throw Error('Require eSIM token and stable UUID');
  const tag=id.slice(0,8);
  await usb({ask:tag});
  const headers={Authorization:'Bearer '+token,Origin:origin};
  const query='?requestId='+id;
  const status=await api(query,headers);
  assert.ok(status.open && status.ownerScope && status.jobConsentVersion==='pool-requester-v1');
  headers['X-Rock-Owner-Scope']=status.ownerScope;
  if(!status.jobs.length){
    assert.ok(status.accepting);
    const lot=sampleSignatureInput(parseInt(tag,16),192,44);
    assert.ok(signatureUnits(lot)<=4);
    await api('',headers,{action:'submit',requestId:id,workload,lots:[lot],
      consentVersion:'pool-requester-v1',acceptThirdParty:true});
  }
  for(let i=0;i<30;i++){
    const b=await api(query,headers);
    assert.ok(b.ownerScope===status.ownerScope && b.jobs[0]?.requestId===id && b.jobs[0].workload===workload);
    if(b.jobs[0].status==='done') return deliver(b,tag);
    assert.equal(b.jobs[0].status,'open');
    await wait(3000);
  }
  throw Error('Pending; retry with same UUID');
}
try {
  const [, ,mode,id]=process.argv;
  if(mode==='trial') await trial();
  else if(mode==='request') await liveRequest(id);
  else if(mode==='offer'){
    const {MII_POOL_DEVICE_ID:deviceId,MII_POOL_DEVICE_TOKEN:deviceToken}=process.env;
    if(!deviceId || !deviceToken) throw Error('Require enrolled device');
    const {probe,eligible,explain,loadPrograms}=await import('../../../../../public/noah-shared-compute/pool-runner.mjs');
    const declared={};
    for(const flag of process.argv.slice(4)){
      const key=new Map([['--on-ac','power'],['--cool','thermal'],['--unmetered','network']]).get(flag);
      assert.ok(key);
      declared[key]=true;
    }
    const measured=await probe({signal:AbortSignal.timeout(8000)});
    if(!eligible(measured,declared)) throw Error(explain(measured,declared).join(' '));
    assert.equal((await loadPrograms([workload]))[workload]?.sha256,digest);
    await offer((action,body)=>api('',{},{action,deviceId,deviceToken,...body}));
  } else throw Error('Unknown mode');
} finally { lines.close(); process.stdin.unref?.(); }
