import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import * as index from '../lib/eve-market-index.ts';
import * as intent from '../lib/owner-intent.ts';
import * as bounded from '../lib/noah-bounded-body.ts';
import {observe} from '../lib/eve-market-observations.ts';
import {valueScore} from '../lib/eve-market-values.ts';
import {loadRouteFixture} from './route-fixture.mjs';

const key='wb:JPN:AG.YLD.CREL.KG';
void test('validate model proposals, omit missing data and reject arbitrary destinations',async()=>{
  const {plan}=index.proposal(JSON.stringify({title:'田畑',reason:'収量',items:[[key,-3],['利用実績',1]]}));
  assert.deepEqual(plan.keys,[key]);
  assert.equal(index.localIndex('日本の穀物の収量').keys[0],key);
  const row=await observe(key,Date.UTC(2026,0,1),async url=>{
    assert.equal(url,'https://api.worldbank.org/v2/country/JPN/indicator/AG.YLD.CREL.KG?format=json&date=2007:2026&per_page=20');
    return Response.json([{},[null,70,10,90].map((value,i)=>({indicator:{id:key.slice(7),value:'Yield'},countryiso3code:'JPN',date:String(2026-i),value}))]);
  });
  assert.equal(row.score,75);
  assert.equal(valueScore({users:20},plan.weights,1,[row]).score,43.75);
  assert.equal(valueScore({users:20},plan.weights,1,[{...row,score:null}]).score,100);
  for(const bad of ['https://example.org','wiki:../private','wb:USA:../A','wiki:身元?name']) {
    await assert.rejects(observe(bad,0,()=>assert.fail()));
    assert.equal(index.formulaOf({...plan,keys:[bad]}),null);
  }
});
void test('D1 publication requires consent & same owner, only shares formula, follows private, removal cascades',async()=>{
  const db=new DatabaseSync(':memory:');
  const sql=readFileSync('drizzle/0089_noah_indices.sql','utf8');
  assert.equal(sql,readFileSync('drizzle-main/0089_noah_indices.sql','utf8'));
  db.exec('PRAGMA foreign_keys=ON;'+sql+sql);
  const api=loadRouteFixture(new URL('../app/api/noah/indices/route.ts',import.meta.url),new Map([
    ['@/lib/fund-store',{requestUser:r=>r.headers.get('fixture'),database:()=>({prepare:q=>({bind:(...args)=>({
      run:()=>({meta:db.prepare(q).run(...args)}),all:()=>({results:db.prepare(q).all(...args)})
    })})})}],['@/lib/owner-intent',intent],['@/lib/noah-bounded-body',bounded],['@/lib/eve-market-index',index]
  ]));
  const origin='https://example.org';
  async function run(user,body,scope=user,agent='agent'){
    const headers={fixture:user,origin,'content-type':'application/json',[intent.OWNER_SCOPE_HEADER]:await intent.ownerScopeFor(scope)};
    return api.GET(new Request(origin+'/?agent='+agent,{method:body?'POST':'GET',headers,body:JSON.stringify(body)}));
  }
  const post={action:'publish',formula:{...index.localIndex('日本の平均寿命'),prompt:'SECRET'},interest:'関係あり',confirm:true};
  assert.equal((await run('alice',post,'bob')).status,403);
  assert.equal((await run('alice',{...post,confirm:false})).status,400);
  const created=await (await run('alice',post)).json();
  assert.equal(created.items[0].mine,1);
  const id=created.items[0].id;
  assert.equal((await run('alice',post)).status,409);
  assert.equal((await run('bob',{action:'withdraw',id})).status,404);
  assert.equal((await run('bob',{action:'follow',id},'bob','other')).status,409);
  await run('bob',{action:'follow',id});
  assert.equal((await (await run('bob')).json()).items[0].following,1);
  const publicView=await (await run('carol')).json();
  assert.equal(publicView.items[0].following,0);
  assert.doesNotMatch(JSON.stringify(publicView),/alice|bob|SECRET/);
  await run('bob',{action:'unfollow',id});
  assert.equal((await (await run('bob')).json()).items[0].following,0);
  await run('bob',{action:'follow',id});
  await run('alice',{action:'withdraw',id});
  assert.equal(db.prepare('SELECT count(*) n FROM noah_index_follows').get().n,0);
});

void test('Eve consultation binds the owner and accepts only a measurable plan from chat',async t=>{
  const {consultCloud}=await import('../lib/eve-market-consult.ts');
  const reply=JSON.stringify({title:'健康と使いやすさ',reason:'寿命は地域の背景',items:[['wb:JPN:SP.DYN.LE00.IN',3],['接続の手軽さ',1]]});
  const prompt='日本で健康に長く暮らせることと、簡単な操作を大切にする';
  const calls=t.mock.method(globalThis,'fetch',async (url,opts)=>{
    assert.equal(url,'/api/noah/eve-chat');
    if(!opts.method) return Response.json({available:true,ownerScope:'fixture'});
    assert.equal(opts.headers[intent.OWNER_SCOPE_HEADER],'fixture');
    const body=JSON.parse(opts.body);
    assert.equal(body.confirm,false);
    assert.ok(body.messages[0].content.includes(prompt));
    return Response.json({reply});
  });
  const {plan}=await consultCloud(prompt,new AbortController().signal);
  assert.equal(calls.mock.callCount(),2);
  assert.equal(plan.weights[2],1);
  assert.equal(plan.weights.at(-1),3);
  assert.deepEqual(plan.keys,['wb:JPN:SP.DYN.LE00.IN']);
});
