import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes, randomUUID } from 'node:crypto';
import { createNoahProfileStore, profileKeys, validateProfileFields } from '../lib/noah-profile-store.ts';
import { createNoahProfileApi } from '../lib/noah-profile-api.ts';
import { registrationProfileResolver } from '../lib/noah-registration-profile.ts';
import { createNoahRegistrationApi, parseRegistrationProviders } from '../lib/noah-registration.ts';
import { PROFILE_CONSENT_VERSION } from '../lib/noah-profile-contract.ts';
import { ownerScopeFor } from '../lib/owner-intent.ts';
function fixture(now = Date.now){
  const objects=new Map();let etag=0;
  const bucket={async get(key){const item=objects.get(key);return item?{size:item.text.length,etag:item.etag,text:async()=>item.text}:null;},async put(key,text,options){const old=objects.get(key);if(options?.onlyIf?.etagMatches&&old?.etag!==options.onlyIf.etagMatches)return null;if(options?.onlyIf?.etagDoesNotMatch==='*'&&old)return null;const item={text,etag:String(++etag)};objects.set(key,item);return item;},async delete(key){objects.delete(key);}};
  const keys={active:'v1',keys:{v1:randomBytes(32).toString('hex')}};
  const store=createNoahProfileStore(bucket,keys,now);
  const authenticate=async r=>{const user=r.headers.get('X-Test-User');if(!user)throw Error('UNAUTHORIZED');return user;};
  const api=createNoahProfileApi({store,authenticate});
  const request=async(body,user='alice',headers={})=>new Request('https://noah.test/api/noah/profile',{method:body?'POST':'GET',headers:{'X-Test-User':user,Origin:'https://noah.test','Content-Type':'application/json','X-Rock-Owner-Scope':await ownerScopeFor(user),...headers},...(body?{body:JSON.stringify(body)}:{})});
  return {objects,bucket,keys,store,api,request,authenticate};
}
const grant={target:'agent-one',name:'Agent',action:'read',label:'読む',digest:'a'.repeat(64),mode:'allow'};
const consent=(version=PROFILE_CONSENT_VERSION,fields=['email'])=>({version,at:Date.now(),action:'save',fields,documents:[]});
void test('owner vault is encrypted, authenticated, bounded and concurrent changes fail closed',async()=>{
  const f=fixture();const saved=await f.api.collection(await f.request({action:'fields',revision:0,consentVersion:PROFILE_CONSENT_VERSION,reuse:true,fields:{name:'Synthetic Alice',email:'alice@example.test',bankNumber:'0000123'}}));assert.equal(saved.status,200);
  const body=await saved.json();assert.equal(body.revision,1);assert.equal(body.fields.name,'Synthetic Alice');
  const raw=[...f.objects.values()].map(v=>v.text).join('');assert.doesNotMatch(raw,/Synthetic|alice@example|0000123/);
  assert.equal((await f.store.load('bob')).profile.revision,0);
  assert.equal((await f.api.collection(await f.request({action:'fields',revision:1,fields:{}},'bob',{'X-Rock-Owner-Scope':await ownerScopeFor('alice')}))).status,409);
  assert.equal((await f.api.collection(await f.request({action:'fields',revision:1,fields:{}},'alice',{Origin:'https://attacker.test'}))).status,403);
  assert.equal((await f.api.collection(new Request('https://noah.test/api/noah/profile'))).status,401);
  const writes=await Promise.allSettled([f.store.change('alice',1,p=>({...p,paused:true})),f.store.change('alice',1,p=>({...p,paused:false}))]);assert.equal(writes.filter(v=>v.status==='fulfilled').length,1);
  assert.equal((await f.api.collection(await f.request({action:'fields',revision:1,fields:{}}))).status,409);
  assert.throws(()=>validateProfileFields({password:'secret'}));assert.throws(()=>validateProfileFields({birthDate:'2026-99-31'}));assert.throws(()=>validateProfileFields({birthDate:'2026-02-30'}));
});
void test('portfolio tools are restricted to the existing catalog and persist only for the current owner', async () => {
  const f = fixture();
  const add = { action:'portfolioTool', revision:0, id:'coconala', included:true };
  assert.equal((await f.api.collection(await f.request({...add, id:'other'}))).status, 400);
  assert.equal((await f.api.collection(await f.request(add,'bob',{'X-Rock-Owner-Scope':await ownerScopeFor('alice')}))).status, 409);
  const added = await f.api.collection(await f.request(add));
  assert.equal(added.status, 200);
  assert.deepEqual((await added.json()).portfolioTools, ['coconala']);
  assert.deepEqual((await (await f.api.collection(await f.request(undefined))).json()).portfolioTools, ['coconala']);
  assert.equal((await f.store.load('bob')).profile.portfolioTools, undefined);
  assert.equal((await f.api.collection(await f.request(add))).status, 409);
  const removed = await f.api.collection(await f.request({...add, revision:1, included:false}));
  assert.deepEqual((await removed.json()).portfolioTools, []);
});

void test('profile links save in order, reject unsafe or stale writes, and can be removed', async () => {
  const f = fixture();
  const first = { label: 'SNS', url: 'https://social.example/' };
  const second = { label: 'Website', url: 'https://website.example/work' };
  const save = async (revision, links) => f.api.collection(await f.request({ action: 'appearance', displayName: 'Alice', revision, links }));
  assert.equal((await save(0, [first, second])).status, 200);
  for (const url of ['javascript:alert(1)', '//example.test/', 'https://x:secret@example.test/']) {
    assert.equal((await save(1, [{ label: 'Example', url }])).status, 400);
  }
  assert.equal((await save(1, Array(13).fill(first))).status, 400);
  assert.equal((await save(0, [])).status, 409);
  assert.deepEqual((await f.store.load('alice')).profile.links, [first, second]);
  assert.equal((await f.store.load('bob')).profile.links, undefined);
  assert.doesNotMatch([...f.objects.values()].map(item => item.text).join(''), /social\.example/);
  const edited = { ...first, label: 'Social accounts' };
  assert.deepEqual((await (await save(1, [second, edited])).json()).links, [second, edited]);
  assert.deepEqual((await (await save(2, [edited])).json()).links, [edited]);
  const appearance = await f.api.collection(new Request('https://noah.test/api/noah/profile?view=appearance', { headers: { 'X-Test-User': 'alice' } }));
  assert.equal((await appearance.json()).links, undefined);
  assert.equal((await f.api.collection(await f.request({ action: 'clear', revision: 3 }))).status, 200);
  assert.equal((await f.store.load('alice')).profile.links, undefined);
});

void test('copied ciphertext, tampering and missing keys cannot expose data or bypass denials',async()=>{
  const f=fixture();await f.store.change('alice',0,p=>({...p,reuseEnabled:true,fields:{name:'Private Alice'}}));const [path,value]=[...f.objects][0];
  const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('bob'));const hex=Buffer.from(hash).toString('hex');f.objects.set(`noah-private/v1/${hex}/profile`,value);await assert.rejects(()=>f.store.load('bob'));
  f.objects.set(path,{...value,text:value.text.replace(/ciphertext":"./,'ciphertext":"!')});await assert.rejects(()=>f.store.load('alice'));
  await assert.rejects(()=>createNoahProfileStore(f.bucket,null).authorize('alice','agent','read','a'.repeat(64),true));
  assert.equal(profileKeys('{}'),null);assert.equal(profileKeys(JSON.stringify(f.keys)).active,'v1');
});
void test('documents require owner, verify content, encrypt at rest, and delete by revision',async()=>{
  const f=fixture(),bytes=new TextEncoder().encode('%PDF-1.7\nSynthetic identity fixture');
  const p=await f.store.addDocument('alice',0,'identity.pdf','application/pdf',bytes);const doc=p.documents[0];
  assert.deepEqual((await f.store.document('alice',doc.id)).bytes,bytes);await assert.rejects(()=>f.store.document('bob',doc.id),{status:404});
  assert.doesNotMatch([...f.objects.values()].map(v=>v.text).join(''),/Synthetic identity|identity.pdf/);
  const response=await f.api.document(await f.request(),doc.id);assert.equal(response.status,200);assert.match(response.headers.get('content-disposition'),/^attachment/);assert.equal(response.headers.get('cache-control'),'private, no-store');
  await assert.rejects(()=>f.store.addDocument('alice',1,'bad.png','image/png',bytes));
  await assert.rejects(()=>f.store.addDocument('alice',1,'huge.pdf','application/pdf',new Uint8Array(6*1024*1024)));
  await f.store.removeDocument('alice',1,doc.id);await assert.rejects(()=>f.store.document('alice',doc.id),{status:404});assert.equal(f.objects.size,1);
});
void test('allow, per-run confirmation, deny, changed definition and global pause enforce independently',async()=>{
  const f=fixture();await f.store.change('alice',0,p=>({...p,grants:[{...grant,mode:'confirm'}]}));
  await assert.rejects(()=>f.store.authorize('alice',grant.target,grant.action,grant.digest,false),{status:409});await f.store.authorize('alice',grant.target,grant.action,grant.digest,true);
  await f.store.change('alice',1,p=>({...p,grants:[grant]}));await f.store.authorize('alice',grant.target,grant.action,grant.digest,false);
  await assert.rejects(()=>f.store.authorize('alice',grant.target,grant.action,'b'.repeat(64),false),{status:409});
  await f.store.change('alice',2,p=>({...p,grants:[{...grant,mode:'deny'}]}));await assert.rejects(()=>f.store.authorize('alice',grant.target,grant.action,grant.digest,true),{status:403});
  await f.store.change('alice',3,p=>({...p,paused:true}));await assert.rejects(()=>f.store.authorize('alice','other','read',grant.digest,true),{status:403});await f.store.authorize('bob','other','read',grant.digest,false);
});
const providers=()=>parseRegistrationProviders(JSON.stringify(['one','two'].map(id=>({id,name:id,agentIds:[id],revision:1,providerOrigin:`https://${id}.example.com`,verificationUrl:`https://${id}.example.com/verify`,termsUrl:`https://${id}.example.com/terms`,termsVersion:'v1',executorName:'Agent',executorUrl:'https://registration.example.com/run',fields:[{key:'contact',label:'メール',type:'email',profileField:'email',required:true,maxLength:320},{key:'identity',label:'書類',type:'file',profileField:'identityDocument',required:false,maxLength:160}]}))));
void test('two providers receive only explicitly mapped selected saved fields; revocation blocks deferred dispatch',async()=>{
  const f=fixture();await f.store.change('alice',0,p=>({...p,reuseEnabled:true,fields:{email:'synthetic@example.test',bankNumber:'private-number',name:'Private Name'},consents:[consent(PROFILE_CONSENT_VERSION,['email','bankNumber','name'])]}));
  const resolve=registrationProfileResolver(f.store,f.authenticate),request=await f.request({});
  for(const provider of providers()){const resolved=await resolve(request,provider,{revision:1,fields:['contact']});assert.deepEqual(resolved.values,{contact:'synthetic@example.test'});assert.deepEqual(resolved.documents,{});await resolved.beforeSend();}
  await assert.rejects(()=>resolve(request,providers()[0],{revision:1,fields:['password']}));
  await assert.rejects(async()=>resolve(await f.request({},'bob'),providers()[0],{revision:1,fields:['contact']}));
  const resolved=await resolve(request,providers()[0],{revision:1,fields:['contact']});await f.store.change('alice',1,p=>({...p,paused:true}));await assert.rejects(()=>resolved.beforeSend(),{status:403});
});
void test('a profile with only an older consent receipt cannot be reused for the expanded explanation',async()=>{
  const f=fixture();await f.store.change('alice',0,p=>({...p,reuseEnabled:true,fields:{email:'old-consent@example.test'},consents:[consent('2026-11-22.1')]}));
  const resolve=registrationProfileResolver(f.store,f.authenticate),request=await f.request({});
  await assert.rejects(()=>resolve(request,providers()[0],{revision:1,fields:['contact']}),{status:409});
});
void test('a stored document never reaches the resolver output; stale profile is rejected',async()=>{
  const f=fixture();const p=await f.store.addDocument('alice',0,'identity.pdf','application/pdf',new TextEncoder().encode('%PDF-1.7\nsynthetic'),PROFILE_CONSENT_VERSION);
  await f.store.change('alice',1,p=>({...p,fields:{email:'synthetic@example.test'}}));
  const resolve=registrationProfileResolver(f.store,f.authenticate),provider=providers()[0],request=await f.request({});
  for(const reuse of [{revision:2,fields:['identity'],documentId:p.documents[0].id},{revision:2,fields:['identity']}])await assert.rejects(()=>resolve(request,provider,reuse));
  const resolved=await resolve(request,provider,{revision:2,fields:['contact']});assert.deepEqual(resolved.documents,{});
  await f.store.change('alice',2,p=>({...p,fields:{name:'changed'}}));await assert.rejects(()=>resolved.beforeSend(),{status:409});
});

// 仮の決め（R-noah-registration-agent-02）: 前に預けた書類も、登録先へは渡さない。画像を求める欄には、Noah は何も入れない。
void test('a stored identity document is never sent to a registration agent; a file field stays empty and nothing is read or started',async t=>{
 const f=fixture(),sql=new DatabaseSync(':memory:');t.after(()=>sql.close());sql.exec('CREATE TABLE work_jobs(id TEXT PRIMARY KEY,user_id TEXT,payload TEXT,revision INTEGER,updated_at TEXT)');
 const db={prepare(query){const s={args:[],bind(...args){return {...s,args};},async first(){return sql.prepare(query).get(...this.args)??null;},async run(){return {meta:{changes:Number(sql.prepare(query).run(...this.args).changes)}};}};return s;}};
 const old=await f.store.addDocument('alice',0,'identity.pdf','application/pdf',new TextEncoder().encode('%PDF-1.7\nsynthetic'),PROFILE_CONSENT_VERSION);
 await f.store.change('alice',1,p=>({...p,fields:{email:'reusable@example.test'}}));
 const sent=[];let read=0;const store={...f.store,document:async(...args)=>{read++;return f.store.document(...args);}};
 const api=createNoahRegistrationApi({db,providers:providers(),token:'synthetic-token-'.repeat(4),resolveProfile:registrationProfileResolver(store,f.authenticate),fetcher:async(_url,init)=>{const body=JSON.parse(init.body);sent.push(body);return Response.json({id:body.id,state:'needs_user'});}});
 const start=async(profile,values={})=>api(new Request('https://noah.test/api/noah/registration',{method:'POST',headers:{Origin:'https://noah.test','Content-Type':'application/json','X-Test-User':'alice','X-Rock-Owner-Scope':await ownerScopeFor('alice'),'X-Noah-Registration-Key':randomBytes(32).toString('hex')},body:JSON.stringify({action:'start',id:randomUUID(),providerId:'one',agentId:'one',revision:1,termsVersion:'v1',values,profile,consent:true,termsAccepted:true})}));
 const refused=await start({revision:2,fields:['contact','identity'],documentId:old.documents[0].id});
 assert.equal(refused.status,409);assert.match((await refused.json()).error,/あなたが直接出してください/);
 assert.notEqual((await start({revision:2,fields:['contact','identity']})).status,202);
 assert.notEqual((await start({revision:2,fields:['contact']},{identity:'data:image/png;base64,AAAA'})).status,202);
 assert.deepEqual([sent.length,read,sql.prepare('SELECT COUNT(*) AS n FROM work_jobs').get().n],[0,0,0]);
 assert.equal((await start({revision:2,fields:['contact']})).status,202);
 assert.deepEqual(sent[0].values,{contact:'reusable@example.test',identity:''});assert.equal(Object.hasOwn(sent[0],'documents'),false);assert.equal(read,0);
 assert.equal((await f.store.load('alice')).profile.documents.length,1,'the document is kept until the owner deletes it');
});
void test('registration HTTP dispatch reuses an encrypted profile across two providers without copying it into Work',async t=>{
 const f=fixture(),sql=new DatabaseSync(':memory:');t.after(()=>sql.close());sql.exec('CREATE TABLE work_jobs(id TEXT PRIMARY KEY,user_id TEXT,payload TEXT,revision INTEGER,updated_at TEXT)');
 const db={prepare(query){const s={args:[],bind(...args){return {...s,args};},async first(){return sql.prepare(query).get(...this.args)??null;},async run(){return {meta:{changes:Number(sql.prepare(query).run(...this.args).changes)}};}};return s;}};
 await f.store.change('alice',0,p=>({...p,reuseEnabled:true,fields:{email:'reusable@example.test',bankNumber:'private-bank'},consents:[consent(PROFILE_CONSENT_VERSION,['email','bankNumber'])]}));
 const sent=[],api=createNoahRegistrationApi({db,providers:providers(),token:'synthetic-token-'.repeat(4),resolveProfile:registrationProfileResolver(f.store,f.authenticate),fetcher:async(url,init)=>{const body=JSON.parse(init.body);sent.push(body);return Response.json({id:body.id,state:'needs_user'});}});
 for(const provider of providers()){
  const response=await api(new Request('https://noah.test/api/noah/registration',{method:'POST',headers:{Origin:'https://noah.test','Content-Type':'application/json','X-Test-User':'alice','X-Rock-Owner-Scope':await ownerScopeFor('alice'),'X-Noah-Registration-Key':randomBytes(32).toString('hex')},body:JSON.stringify({action:'start',id:randomUUID(),providerId:provider.id,agentId:provider.id,revision:1,termsVersion:'v1',values:{},profile:{revision:1,fields:['contact']},consent:true,termsAccepted:true})}));
  assert.equal(response.status,202);assert.equal((await response.json()).job.state,'needs_user');
 }
 assert.equal(sent.length,2);assert.deepEqual(sent.map(v=>v.values),[{contact:'reusable@example.test',identity:''},{contact:'reusable@example.test',identity:''}]);
 assert.doesNotMatch(JSON.stringify(sql.prepare('SELECT * FROM work_jobs').all()),/reusable@example|private-bank/);
});

void test('save consent is atomic, versioned and required; reuse stop works even at the receipt limit',async()=>{
 const f=fixture();
 const missing=await f.api.collection(await f.request({action:'fields',revision:0,fields:{email:'a@example.test'},reuse:true}));assert.equal(missing.status,409);assert.equal((await f.store.load('alice')).profile.revision,0);
 const saved=await f.api.collection(await f.request({action:'fields',revision:0,fields:{email:'a@example.test'},reuse:true,consentVersion:PROFILE_CONSENT_VERSION}));const p=await saved.json();assert.equal(saved.status,200);assert.equal(p.consents.length,1);assert.deepEqual(p.consents[0].fields,['email']);assert.equal(p.consents[0].version,PROFILE_CONSENT_VERSION);assert.ok(p.consents[0].at>0);
 const resolve=registrationProfileResolver(f.store,f.authenticate),r=await f.request({});const pending=await resolve(r,providers()[0],{revision:1,fields:['contact']});
 await f.store.change('alice',1,p=>({...p,consents:Array.from({length:128},()=>p.consents[0])}));
 const stopped=await f.api.collection(await f.request({action:'reuse',revision:2,enabled:false,consentVersion:PROFILE_CONSENT_VERSION}));assert.equal(stopped.status,200);const end=await stopped.json();assert.equal(end.reuseEnabled,false);assert.equal(end.consents.length,129);assert.equal(end.fields.email,'a@example.test');
 await assert.rejects(()=>resolve(r,providers()[0],{revision:end.revision,fields:['contact']}),{status:403});await assert.rejects(()=>pending.beforeSend(),{status:409});
});

void test('profile screen persists through the API, records consent and keeps file selection mounted',async()=>{
 const {screen}=await import('./fixtures/noah/screen.mjs');
 const ownerIntent=await import('../lib/owner-intent.ts');
 const f=fixture(),listeners=new Set(),document={hidden:false,addEventListener(_name,fn){listeners.add(fn);},removeEventListener(_name,fn){listeners.delete(fn);}};
 const ui=screen({document,modules:{'@/lib/owner-intent':ownerIntent},fetch:async r=>{
  if(r.url==='/api/noah/profile'){const response=await f.api.collection(await f.request(r.body));return {status:response.status,body:await response.json()};}
  if(r.url==='/api/noah/profile/seal')return {body:{available:true,ownerScope:await ownerScopeFor('alice'),keys:[{kid:'k1',jwk:{}}],consentVersion:'1',seals:[],handovers:[]}};
  if(r.url.startsWith('/api/noah/intake'))return {body:{items:[]}};
  if(r.url.startsWith('/api/noah/registration'))return {body:{providers:[]}};
  if(photos)return {status:404,body:{}};
  throw Error('Unexpected request');
 }});
 let photos=false;
 const page=ui.mount('components/noah-profile.tsx#NoahProfileRegistrationSettings');await page.flush();
 assert.doesNotMatch(page.text(),/再利用は停止中|再利用を再開/);
 const name=page.find('label').find(n=>page.text(n)==='氏名');
 assert.equal(page.nodes(name).find(n=>n.type==='input').props.autoComplete,'name');
 await page.submit(page.find('form')[0], {name:'Synthetic profile'});assert.match(page.text(),/保存済み/);const persisted=(await f.store.load('alice')).profile;assert.equal(persisted.fields.name,'Synthetic profile');assert.equal(persisted.consents.length,1);
 // 登録情報の画面には、画像や書類を選ぶ欄が無い（R-noah-registration-agent-02）。選ぶ欄が残るのは、プロフィールの写真だけ。
 assert.equal(page.find('input').filter(n=>n.props.type==='file').length,0);
 photos=true;const profile=ui.mount('components/noah-profile.tsx');await profile.flush();await profile.click('プロフィールを編集');
 const pickers=()=>profile.find('input').filter(n=>n.props.type==='file').length,before=pickers();assert.ok(before>0);const picker=profile.find('input').find(n=>n.props.type==='file');await profile.press(picker);document.hidden=true;listeners.forEach(fn=>fn());await profile.flush();assert.equal(pickers(),before,'file chooser must not unmount during background transition');
 document.hidden=false;listeners.forEach(fn=>fn());await page.flush();assert.match(page.text(),/Synthetic profile|保存済み/);
 await page.click('再利用を停止');assert.equal((await f.store.load('alice')).profile.reuseEnabled,false);
});

void test('a maximum-size identity file survives the encrypted round trip',async()=>{const f=fixture(),bytes=new Uint8Array(5*1024*1024);bytes.set(new TextEncoder().encode('%PDF-1.7\n'));bytes[bytes.length-1]=255;const p=await f.store.addDocument('alice',0,'synthetic.pdf','application/pdf',bytes,PROFILE_CONSENT_VERSION);assert.deepEqual((await f.store.document('alice',p.documents[0].id)).bytes,bytes);});

void test('appearance updates only profile presentation and keeps the owner and revision checks', async () => {
  const f = fixture();
  const user = 'noah-browser:fixture';
  const initial = await f.store.change(user, 0, profile => ({
    ...profile, fields: { displayName: 'Old name', name: 'Legal name' }, reuseEnabled: true,
    consents: [consent()],
  }));
  const avatar = 'data:image/jpeg;base64,/9j/2wBDAAYEBQYFBAYGBQYHBwYIChAKCgkJChQODwwQFxQYGBcUFhYaHSUfGhsjHBYWICwgIyYnKSopGR8tMC0oMCUoKSj/2wBDAQcHBwoIChMKChMoGhYaKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCj/wAARCAACAAIDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAj/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFAEBAAAAAAAAAAAAAAAAAAAAAP/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/AKTAB//Z';
  const appearance = { action: 'appearance', revision: initial.revision, displayName: ' New name ', avatar };
  const response = await f.api.collection(await f.request(appearance, user));
  assert.equal(response.status, 200);
  const saved = await response.json();
  assert.deepEqual(saved.fields, { displayName: 'New name', name: 'Legal name' });
  assert.equal(saved.avatar, avatar);
  assert.equal(saved.reuseEnabled, true);
  assert.deepEqual(saved.consents, initial.consents);
  assert.equal((await f.store.load('bob')).profile.avatar, undefined);
  assert.ok([...f.objects.values()].every(item => !item.text.includes(avatar)));
  assert.equal((await f.api.collection(await f.request(appearance, user))).status, 409);
  const next = { ...appearance, revision: saved.revision };
  assert.equal((await f.api.collection(await f.request({ ...next, avatar: 'data:image/svg+xml;base64,PHN2Zz4=' }, user))).status, 400);
  const renamed = await f.api.collection(await f.request({ action: 'appearance', revision: saved.revision, displayName: '' }, user));
  assert.equal(renamed.status, 200);
  const unnamed = await renamed.json();
  assert.equal(unnamed.fields.displayName, undefined);
  assert.equal(unnamed.avatar, avatar);
  const removed = await f.api.collection(await f.request({ ...next, revision: unnamed.revision, avatar: null }, user));
  assert.equal(removed.status, 200);
  assert.equal((await removed.json()).avatar, undefined);
});

void test('one companion belongs to each owner across concurrent draws, reads and profile edits', async () => {
  const f = fixture();
  const get = async user => (await f.api.companion(await f.request(undefined, user))).json();
  const post = async (body, user = 'alice', headers = {}) => f.api.companion(await f.request(body, user, headers));
  assert.equal((await get('alice')).companion, null);
  assert.equal(f.objects.size, 0, 'reading the tutorial never draws or saves');
  assert.equal((await post({ characterId: 'tora' })).status, 400);
  assert.equal((await post({}, 'alice', { Origin: 'https://other.test' })).status, 403);
  assert.equal((await post({}, 'alice', { 'X-Rock-Owner-Scope': await ownerScopeFor('bob') })).status, 409);
  assert.equal(f.objects.size, 0);
  // The owner had a stopped delegation before this tutorial existed.
  await f.store.change('alice', 0, p => ({ ...p, paused: true, fields: { name: 'Private fixture' } }));
  const responses = await Promise.all([post({}), post({})]);
  const [first, second] = await Promise.all(responses.map(response => response.json()));
  assert.deepEqual(first.companion, second.companion);
  assert.match(first.companion.id, /^[0-9a-f-]{36}$/);
  assert.ok(['tora', 'mugi', 'sora'].includes(first.companion.characterId));
  assert.deepEqual(Object.keys(first).sort(), ['available', 'companion', 'ownerScope']);
  const { profile } = await f.store.load('alice');
  assert.equal(profile.paused, true);
  assert.equal(profile.reuseEnabled, false);
  assert.deepEqual(profile.consents, []);
  assert.equal(profile.revision, 2, 'the losing tap must not increment the profile revision');
  assert.equal(profile.fields.name, 'Private fixture');
  await f.store.change('alice', profile.revision, p => ({ ...p, fields: {} }));
  assert.deepEqual((await get('alice')).companion, first.companion);
  assert.equal((await get('bob')).companion, null);
  assert.notEqual((await (await post({}, 'bob')).json()).companion.id, first.companion.id);
  assert.deepEqual((await (await post({})).json()).companion, first.companion);
});

void test('the drawn companion accepts a nickname on its own and only asks for missing details on return', async () => {
  const { screen } = await import('./fixtures/noah/screen.mjs');
  const f = fixture();
  const companion = await f.store.companion('alice', true);
  const ui = screen({ fetch: async request => {
    assert.equal(request.url, '/api/noah/profile');
    const response = await f.api.collection(await f.request(request.body));
    return { status: response.status, body: await response.json() };
  } });
  const visit = async () => {
    const page = ui.mount('components/noah-profile.tsx', { fromCompanion: true });
    await page.flush();
    return page;
  };
  let page = await visit();
  assert.ok(page.find('img').some(node => node.props.src === `/brand/companions/${companion.characterId}.png`));
  assert.deepEqual(page.find('input').map(node => node.props.name), ['displayName', 'name', 'email', 'phone']);
  assert.equal(page.find('textarea')[0].props.autoComplete, 'street-address');
  assert.equal(page.find('a').find(link => page.text(link) === '今はスキップ')?.props.href, '/noah');
  assert.equal(ui.calls.filter(call => call.method === 'POST').length, 0);
  await page.submit(page.find('form')[0], { displayName: 'Mint' });
  const posts = ui.calls.filter(call => call.method === 'POST');
  assert.equal(posts.length, 1);
  assert.deepEqual(posts[0].body, {action:'displayName',value:'Mint',consentVersion:PROFILE_CONSENT_VERSION,revision:1});
  const saved = (await f.store.load('alice')).profile;
  assert.deepEqual(saved.fields, { displayName: 'Mint' });
  assert.deepEqual(saved.consents[0].fields, ['displayName']);
  assert.equal(saved.reuseEnabled, true);
  assert.deepEqual(saved.companion, companion);
  assert.match(page.text(), /よろしく、Mintさん/);
  assert.ok(page.find('span').some(node => node.props['data-companion-mood'] === 'celebrate'));
  page = await visit();
  assert.match(page.text(), /Mintさん、おかえり/);
  assert.ok(page.find('span').some(node => node.props['data-companion-mood'] === 'ready'));
  assert.deepEqual(page.find('input').map(node => node.props.name), ['name', 'email', 'phone']);
  assert.equal(ui.calls.filter(call => call.method === 'POST').length, 1);
});

void test('saving a nickname keeps earlier details, stopped reuse and the selected companion intact', async () => {
  const f = fixture();
  const makeRequest = revision => ({ action:'displayName', value:'Mint', revision, consentVersion:PROFILE_CONSENT_VERSION });
  assert.equal((await f.api.collection(await f.request(makeRequest(0)))).status,409);
  const companion = await f.store.companion('alice', true);
  await f.store.change('alice',1,p=>f.store.consent({...p,fields:{email:'old@example.test'}},PROFILE_CONSENT_VERSION,false,['email'],[]));
  const response = await f.api.collection(await f.request(makeRequest(2)));
  assert.equal(response.status,200);
  const saved = await response.json();
  assert.deepEqual(saved.fields,{ email:'old@example.test', displayName:'Mint' });
  assert.deepEqual(saved.consents.at(-1).fields,['displayName']);
  assert.equal(saved.reuseEnabled,false);
  assert.deepEqual(saved.companion,companion);
  assert.equal((await f.api.collection(await f.request(makeRequest(3)))).status,409);
  assert.deepEqual((await f.store.load('bob')).profile.fields,{});
});

void test('the extension receives only reusable contact fields for its connected companion owner', async () => {
  const f = fixture();
  const aliceScope = await ownerScopeFor('alice');
  const url = 'https://noah.test/api/noah/profile?view=companion-autofill';
  const read = (user, ownerScope) => f.api.collection(new Request(url, { headers: {
    ...(user && { 'X-Test-User': user }),
    ...(ownerScope && { 'X-Rock-Owner-Scope': ownerScope }),
  } }));
  const fields = { name: 'Synthetic Alice', email: 'alice@example.test', phone: '09012345678', address: 'Test address' };
  const profile = { ...fields, displayName: 'Mint', bankNumber: '0000123' };
  const makeReusable = async user => {
    await f.store.companion(user, true);
    return f.store.change(user, 1, p => f.store.consent({ ...p, fields: profile }, PROFILE_CONSENT_VERSION, true, Object.keys(profile), []));
  };
  assert.equal((await read()).status, 401);
  assert.equal((await read('alice', aliceScope)).status, 403);
  const saved = await makeReusable('alice');
  await makeReusable('bob');
  assert.deepEqual(await (await read('alice')).json(), { ownerScope: aliceScope });
  const contact = await read('alice', aliceScope);
  assert.equal(contact.headers.get('cache-control'), 'private, no-store');
  assert.deepEqual(await contact.json(), { ownerScope: aliceScope, fields });
  assert.equal((await read('bob', aliceScope)).status, 409);
  const paused = await f.store.change('alice', saved.revision, p => ({ ...p, paused: true }));
  assert.equal((await read('alice', aliceScope)).status, 403);
  await f.store.change('alice', paused.revision, p => ({ ...p, paused: false, reuseEnabled: false }));
  assert.equal((await read('alice', aliceScope)).status, 403);
});


void test('iPhone pairing issues a scoped, expiring credential and refuses previously revoked reuse', async () => {
  let time = Date.now();
  const f = fixture(() => time);
  const url = 'https://noah.test/api/noah/profile?view=companion-device';
  const aliceScope = await ownerScopeFor('alice');
  const issue = (headers = {}, endpoint = url) => f.api.collection(new Request(endpoint, { method: 'POST', headers: {
    'X-Test-User': 'alice', Origin: 'https://noah.test', 'X-Rock-Owner-Scope': aliceScope, ...headers,
  } }));
  const read = (token, endpoint = url) => f.api.collection(new Request(endpoint, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  }));
  const privateFields = { name: 'テスト 花子', email: 'synthetic@example.test', bankNumber: '0000012' };
  await f.store.companion('alice', true);
  await f.store.change('alice', 1, p => f.store.consent({ ...p, fields: privateFields },
    PROFILE_CONSENT_VERSION, true, Object.keys(privateFields), []));

  assert.equal((await issue({ Origin: 'https://outside.test' })).status, 403);
  assert.equal((await issue({ 'X-Rock-Owner-Scope': 'wrong-owner' })).status, 409);
  assert.equal((await read()).status, 401);
  const issued = await issue();
  assert.equal(issued.status, 200);
  assert.match(issued.headers.get('cache-control'), /no-store/);
  const { token, expiresAt } = await issued.json();
  assert.match(token, /^af1\.[A-Za-z0-9_-]+$/);
  assert.equal(expiresAt, time + 7 * 86_400_000);

  const contact = await read(token);
  assert.deepEqual((await contact.json()).fields, { name: privateFields.name, email: privateFields.email });
  assert.equal((await read(token.replace(/^af1\../, 'af1._'))).status, 401);
  assert.equal((await read(token, url.replace('noah.test', 'other.test'))).status, 401);
  assert.equal((await read(token, url.replace('?view=companion-device', ''))).status, 401);

  const change = async (body) => {
    const { profile } = await f.store.load('alice');
    const response = await f.api.collection(await f.request({ ...body, revision: profile.revision }));
    assert.equal(response.status, 200);
  };
  await change({ action: 'pause', paused: true });
  assert.equal((await read(token)).status, 403);
  await change({ action: 'pause', paused: false });
  assert.equal((await read(token)).status, 200);
  await change({ action: 'reuse', enabled: false, consentVersion: PROFILE_CONSENT_VERSION });
  assert.equal((await read(token)).status, 403);
  await change({ action: 'reuse', enabled: true, consentVersion: PROFILE_CONSENT_VERSION });
  assert.equal((await read(token)).status, 401);
  const reconnected = await (await issue()).json();
  assert.equal((await read(reconnected.token)).status, 200);
  time = reconnected.expiresAt;
  assert.equal((await read(reconnected.token)).status, 401);
});

void test('the header appearance view returns only owner display data and the companion character', async () => {
  const { store, api } = fixture();
  await store.change('alice', 0, profile => ({
    ...profile, fields: { displayName: 'First name', email: 'private@example.test' },
    companion: { id: 'private-companion-id', characterId: 'sora' },
  }));
  const url = 'https://noah.test/api/noah/profile?view=appearance';
  const response = await api.collection(new Request(url, { headers: { 'X-Test-User': 'alice' } }));
  assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
  assert.deepEqual(await response.json(), { displayName: 'First name', characterId: 'sora' });
  const bob = await api.collection(new Request(url, { headers: { 'X-Test-User': 'bob' } }));
  assert.deepEqual(await bob.json(), {});
  assert.equal((await api.collection(new Request(url))).status, 401);
});

void test('the browser power control pauses every existing delegation for its owner', async () => {
  const f = fixture();
  await f.store.change('alice', 0, profile => ({ ...profile, fields: { email: 'alice@example.test' },
    grants: [{ ...grant, mode: 'deny' }] }));
  const scope = await ownerScopeFor('alice');
  const read = await f.api.agentPower(await f.request(undefined));
  assert.deepEqual(await read.json(), { ownerScope: scope, paused: false, revision: 1 });

  const pause = { paused: true, revision: 1 };
  assert.equal((await f.api.agentPower(await f.request(pause, 'alice', { Origin: 'chrome-extension://other' }))).status, 403);
  assert.equal((await f.api.agentPower(await f.request(pause, 'bob', { 'X-Rock-Owner-Scope': scope }))).status, 409);
  assert.equal((await f.api.agentPower(await f.request({ ...pause, grants: [] }))).status, 400);
  assert.deepEqual(await (await f.api.agentPower(await f.request(pause))).json(),
    { ownerScope: scope, paused: true, revision: 2 });
  assert.equal((await f.api.agentPower(await f.request({ paused: false, revision: 1 }))).status, 409);
  for (const target of ['connected-agent-one', 'connected-agent-two']) {
    await assert.rejects(f.store.authorize('alice', target, 'run', grant.digest, true), /すべての委任を停止/);
    await f.store.authorize('bob', target, 'run', grant.digest, true);
  }
  const resume = await f.api.agentPower(await f.request({ paused: false, revision: 2 }));
  assert.deepEqual(await resume.json(), { ownerScope: scope, paused: false, revision: 3 });
  await f.store.authorize('alice', 'connected-agent-two', 'run', grant.digest, true);
  await assert.rejects(f.store.authorize('alice', grant.target, grant.action, grant.digest, true), /任せない/);
});
