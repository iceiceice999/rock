import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createWorldImpactApi, readWorldImpact } from '../lib/noah-world-impact-store.ts';
import { impactEdges, mergeImpactEntries, parseImpactCursor, summarizeImpact } from '../lib/noah-world-impact.ts';
import { ownerScopeFor, OWNER_SCOPE_HEADER } from '../lib/owner-intent.ts';

const A = 'owner-a', B = 'owner-b', DATE = '2026-12-25T06:00:00.000Z';
function fixture() {
  const sql = new DatabaseSync(':memory:');
  sql.exec(`CREATE TABLE work_jobs(id TEXT PRIMARY KEY, user_id TEXT NOT NULL, payload TEXT NOT NULL, revision INTEGER NOT NULL, updated_at TEXT NOT NULL);
    CREATE INDEX idx_work_jobs_user_updated ON work_jobs(user_id,updated_at);
    CREATE TABLE noah_asks(id TEXT PRIMARY KEY,owner_id TEXT NOT NULL,work_id TEXT NOT NULL);`);
  const db = { prepare(query) { return { bind(...args) { return { all: async () => ({ results: sql.prepare(query).all(...args) }) }; } }; } };
  function work(id, fields, owner = A, revision = 1, updatedAt = DATE) {
    const payload = { id, title: 'Work ' + id, createdAt: DATE, status: 'active', ...fields };
    sql.prepare('INSERT INTO work_jobs VALUES(?,?,?,?,?)').run(id, owner, JSON.stringify(payload), revision, updatedAt);
  }
  const ask = (id, workId, owner = A) => sql.prepare('INSERT INTO noah_asks VALUES(?,?,?)').run(id, owner, workId);
  return { db, work, ask, sql };
}
const local = (result, state='returned') => ({ templateId:'noah-agent-local', noahExecution:{ verification:'host_observed_unverified',state,result } });
const remote = (result, state='returned') => ({ templateId:'noah-agent-remote',noahRemote:{ verification:'relay_observed_unverified',state,result } });
const amc = (accepted = false) => ({ templateId:'amc',amcGoal:{ schema:'amc-goal/1', state:accepted ? 'accepted':'active',
  overallAcceptance: { accepted, reviewer: accepted ? 'reviewer':null,evidence:accepted ? ['proof']:[] },tasks:[] } });

await test('returns genuine recorded outputs without treating model claims as verified external change', async () => {
  const f = fixture();
  f.work('local', local({ text:'secret-prompt and claim $1 million',files:[{ name:'private.txt',base64:'private' }],exitCode:0 }));
  f.work('remote', { ...remote({text:'I changed every person in the world',images:[{data:'secret image'}],attachments:99}), externalDelta: { value:1e12 } });
  f.ask('ask-1','remote');
  f.work('fake', { templateId:'noah-agent-local',noahExecution:{state:'returned',result:{files:[{}]}} });
  f.work('setup', { templateId:'noah-automation',noahAutomation:{kind:'schedule'} });
  const {entries} = await readWorldImpact(f.db,A,null);
  assert.equal(entries.length,2);
  assert.equal(entries.find(r=>r.id==='local').fileCount,1);
  assert.equal(entries.find(r=>r.id==='remote').imageCount,1);
  assert.equal(entries.find(r=>r.id==='remote').detailId,'ask-1');
  assert.ok(entries.every(r=>r.observed&&!r.inspected&&r.externalDelta===null));
  assert.doesNotMatch(JSON.stringify(entries), /secret|private\.txt|million|changed every person/);
  assert.equal(summarizeImpact(entries).artifactWorks,2);
});

await test('distinguishes missing, failed, received and inspected from owner acceptance', async () => {
  const f=fixture();
  f.work('failed',local({text:'error',files:[],exitCode:2}));
  f.work('unknown',remote(undefined,'unknown'));
  f.work('waiting',remote(undefined,'your_turn'));
  f.work('partial',{...amc(true),amcGoal:{...amc(true).amcGoal,overallAcceptance:{accepted:true,reviewer:null,evidence:[]}}});
  f.work('accepted',amc(true));
  f.work('checked',{templateId:'noah-package-run',status:'review',noahPackageRun:{schema:'noah-package-run/1',state:'succeeded',inspection:{passed:true},steps:[]}});
  f.work('money',{templateId:'noah-revenue-operation',noahRevenue:{schema:'noah-work-revenue/1'}});
  const {entries}=await readWorldImpact(f.db,A,null), by=Object.fromEntries(entries.map(r=>[r.id,r]));
  assert.equal(by.failed.state,'failed');
  assert.equal(by.unknown.state,'unknown');
  assert.equal(by.waiting.state,'waiting');
  assert.equal(by.partial.accepted,false);
  assert.equal(by.accepted.state,'accepted');
  assert.equal(by.checked.state,'inspected');
  assert.equal(by.money.state,'ledger');
  assert.equal(by.money.observed,false);
  assert.equal(by.unknown.fileCount,null);
  assert.equal(summarizeImpact(entries).accepted,1);
});

await test('trials are not production output; no cost or world delta is invented', async () => {
  const f=fixture();
  f.work('trial',{templateId:'noah-eve-text',noahEve:{schema:'noah.eve-run/1',executionKind:'local-test',state:'observed',result:'demo'}});
  const {entries}=await readWorldImpact(f.db,A,null);
  const m=summarizeImpact(entries);
  assert.equal(entries[0].observed,true);
  assert.equal(m.trials,1);
  assert.equal(m.observed,0);
  assert.ok(entries.every(r=>r.externalDelta===null));
});

await test('relationships require same-owner canonical Work and deduplicate repeated attempts', async () => {
  const f=fixture();
  f.work('root',amc());
  f.work('foreign-root',amc(),B);
  f.work('delegate',{templateId:'cloud-agent',coordination:{schema:'rockstaros-jennifer-task-job/1',rootJobId:'root'}});
  f.work('bad-delegate',{templateId:'cloud-agent',coordination:{schema:'rockstaros-jennifer-task-job/1',rootJobId:'foreign-root'}});
  f.work('child',remote({},'returned')); f.ask('child-ask','child');
  f.work('foreign-child',remote({},'returned'),B); f.ask('foreign-ask','foreign-child',B);
  f.work('package',{templateId:'noah-package-run',noahPackageRun:{schema:'noah-package-run/1',state:'running',
    steps:[{attempts:[{askId:'child-ask'},{askId:'child-ask'},{askId:'foreign-ask'}]}]}});
  const {entries}=await readWorldImpact(f.db,A,null);
  assert.equal(entries.find(r=>r.id==='bad-delegate').parentId,null);
  assert.deepEqual(entries.find(r=>r.id==='package').childIds,['child']);
  assert.deepEqual(impactEdges(entries).sort((a,b)=>a.from.localeCompare(b.from)),[{from:'package',to:'child'},{from:'root',to:'delegate'}]);
  assert.ok(!JSON.stringify(entries).includes('foreign-root'));
  assert.ok(!JSON.stringify(entries).includes('foreign-child'));
});

await test('keyset pagination reaches all owned supported jobs with identical timestamps', async () => {
  const f=fixture();
  for(let i=0;i<65;i++) f.work('work-'+String(i).padStart(3,'0'),local({text:'x',files:[],exitCode:0}));
  f.work('another-owner',local({text:'y',files:[],exitCode:0}),B);
  let cursor=null, entries=[], pages=0;
  do {
    const page=await readWorldImpact(f.db,A,cursor);
    assert.ok(page.entries.length<=24);
    entries=mergeImpactEntries(entries,page.entries);
    cursor=page.nextCursor;
    pages++;
    assert.ok(pages<5);
  } while(cursor);
  assert.equal(entries.length,65); assert.equal(pages,3);
  assert.equal(entries[0].id,'work-064'); assert.equal(entries.at(-1).id,'work-000');
  assert.ok(!entries.some(r=>r.id==='another-owner'));
  assert.equal(mergeImpactEntries(entries,entries).length,65);
  const old=entries[0];
  assert.equal(mergeImpactEntries([old], [{...old, revision:old.revision-1, title:'stale'}])[0].title,old.title);
});

await test('API is GET only, owner-scoped, non-cacheable and pins pagination owner', async () => {
  const f=fixture();f.work('only-a',local({text:'a',files:[],exitCode:0}));f.work('only-b',local({text:'b',files:[],exitCode:0}),B);
  const api=createWorldImpactApi({db:f.db,authenticate:async r=>{const owner=r.headers.get('test-owner');if(!owner)throw Error('UNAUTHORIZED');return owner;}});
  const req=(owner,opts={})=>new Request('https://test.invalid/api/noah/world-impact'+(opts.query??''),{method:opts.method??'GET',headers:{...(owner?{'test-owner':owner}:{}),...(opts.scope?{[OWNER_SCOPE_HEADER]:opts.scope}:{})}});
  assert.equal((await api(req(null))).status,401);
  assert.equal((await api(req(A,{method:'POST'}))).status,405);
  const a=await api(req(A)), body=await a.json();
  assert.equal(a.headers.get('cache-control'),'no-store, private');
  assert.deepEqual(body.entries.map(r=>r.id),['only-a']);
  const scope=await ownerScopeFor(A), cursor=encodeURIComponent(JSON.stringify([DATE,'only-a']));
  assert.equal(body.ownerScope,scope);
  assert.equal((await api(req(B,{scope,query:'?cursor='+cursor}))).status,409);
  assert.equal((await api(req(A,{query:'?cursor='+cursor}))).status,409);
  assert.equal((await api(req(A,{scope,query:'?cursor=invalid'}))).status,400);
  assert.equal((await api(req(A,{scope,query:'?cursor='+cursor}))).status,200);
  assert.throws(()=>parseImpactCursor('["not a time","id"]'));
});
