import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { companyReport, draft, runJobs } from '../scripts/eve-amc.mjs';
import { approveGoalCycle } from '../scripts/amc-goal-cycle.mjs';
import { companyStats, companyTimeline, eveCompanies, measuredRows, myCompanies, publicCompanies } from '../lib/noah-company-timeline.ts';

const example = name => readFileSync(new URL('../examples/eve-agent-engineering/' + name, import.meta.url),'utf8');
const stats = (rows,source) => Object.fromEntries(companyStats(companyTimeline(rows),source));

void test('same Agent across releases, no Tools, no publications counted as deliveries',()=>{
  const one = {toolId:'a',name:'Studio',publishedAt:100,isAgent:true,packageKey:'a?b',version:'1',authorId:'secret'};
  const two = {...one,version:'2',packageKey:'b',publishedAt:200,name:'New Studio'};
  const rows = companyTimeline(publicCompanies([one,two,one,{...one,toolId:'tool',isAgent:false}],
    [{id:'x',title:'Studio',state:'preparing',checkedAt:'2026-10-09',summary:'Short'}]));
  assert.deepEqual(stats(rows,'public'),{'会社':2,'公開版':2,'掲載情報':1});
  assert.deepEqual(rows.map(row=>row.name),['Studio','New Studio','Studio']);
  assert.equal(rows[2].href,'/noah?package=a%3Fb');
  assert.doesNotMatch(JSON.stringify(rows),/secret/);
});

void test('owner work is one row per request, incomplete deliveries and stops remain visible',()=>{
  const base = {agentId:'id',host:'Studio',mode:'agent',updatedAt:10,state:'succeeded',id:'a',workId:'1',result:'PRIVATE'};
  const rows = companyTimeline(myCompanies([base,{...base,mode:'revenue',id:'ledger',workId:'9'},{...base,state:'running',updatedAt:2},
    {...base,mode:'form',id:'b',workId:'2',delivery:'missing_image'},
    {...base,id:'c',workId:'3',state:'stopped'}, {...base,id:'d',workId:'4',state:'failed'},
    {...base,id:'e',workId:'5',state:'queued'}, {...base,id:'f',workId:'6',state:'your_turn'},
    {...base,id:'g',workId:'7',state:'limit'}, {...base,id:'h',workId:'8',state:'unknown'}]));
  assert.deepEqual(stats(rows,'mine'),{'依頼':8,'応答あり':1,'進行中':1,'要確認':6});
  assert.equal(new Set(rows.map(row=>row.company)).size,1);
  assert.equal(rows[0].href,'/noah/tasks/a');
  assert.doesNotMatch(JSON.stringify(rows),/PRIVATE|受入済|検査済/);
});

void test('Eve local job is one result across three roles. Receipt recheck and company binding survive export',async t=>{
  const base=mkdtempSync(join(tmpdir(),'noah-company-'));
  t.after(()=>rmSync(base,{recursive:true,force:true}));
  const directory=join(base,'job');
  const source=example('handoff.eve');
  await draft(directory,{source,model:'auto',company:'設計室'});
  const read=()=>eveCompanies(JSON.stringify(companyReport([directory,directory])));
  assert.equal(stats(read(),'eve')['依頼'],0);
  await approveGoalCycle({directory,owner:'synthetic-test',expectedRevision:0});
  await runJobs([directory]);
  const rows=read();
  assert.equal(rows.length,1);
  assert.equal(rows[0].roles.length,3);
  assert.equal(rows[0].name,'設計室');
  assert.match(rows[0].text,/USB給電/);
  assert.deepEqual(stats(rows,'eve'),{'依頼':1,'検査済み':1,'本人受入':0,'未検査・保留':0});
  assert.doesNotMatch(JSON.stringify(companyReport([directory])),/synthetic-test|request.json|engines|owner_id/);
  const request = join(directory,'request.json');
  const stored = readFileSync(request,'utf8');
  writeFileSync(request,stored.replace('設計室','他の会社'));
  assert.throws(read);
  writeFileSync(request,stored);
  writeFileSync(join(directory,'child1.json'),'{}');
  assert.throws(read);
});

void test('untrusted local reports cannot provide navigation or silently inflate counts with replays',()=>{
  const job = {company:'Studio',id:'a'.repeat(64),at:'2026-12-13',phase:'accepted',roles:[{role:'maker',attempts:4}],
    replay:true,output:'<script>text</script>',href:'https://example.org'};
  const parse = changes => eveCompanies(JSON.stringify({schema:'eve-company/1',jobs:[{...job,...changes}]}));
  assert.equal(parse({})[0].href,undefined);
  assert.equal(stats(parse({}),'eve')['本人受入'],0);
  assert.equal(stats(parse({phase:'handoff',replay:false}),'eve')['未検査・保留'],1);
  assert.equal(parse({phase:'handoff'})[0].text,'');
  for (const bad of [{phase:'constructor'},{roles:[]},{replay:'false'},{output:null},{at:'bad'}]) assert.throws(()=>parse(bad));
});

void test('Noah timeline keeps public, personal and local records separate',async ()=>{
  const {screen} = await import('./fixtures/noah/screen.mjs');
  const entry = {toolId:'art',name:'Photo studio',publishedAt:100,isAgent:true,packageKey:'app1',version:'1.0'};
  const listing = {id:'draw',title:'Draw Studio',state:'ready',checkedAt:'2026-10-09',summary:'Paint'};
  const ask = {agentId:'id',host:'Private studio',mode:'agent',updatedAt:10,state:'succeeded',id:'one',workId:'1',result:'SECRET'};
  let signedOut = false, partial = false;
  const ui = screen({
    modules:{'@/lib/noah-company-timeline':{companyStats,companyTimeline,eveCompanies,measuredRows,myCompanies,publicCompanies}},
    fetch:async ({url})=>{
      if (url.startsWith('/api/noah/feed?')) return partial ? {status:503,body:{}} : {body:{entries:[entry],ownerScope:'a'}};
      if (url==='/api/noah/combinations') return {body:[listing]};
      if (url==='/api/noah/ask') return signedOut ? {status:401,body:{}} : {body:{asks:[ask],ownerScope:'a'}};
      return {body:{}};
    },
  });
  const page=ui.mount('components/noah-company-timeline.tsx');
  await page.flush();
  assert.equal(page.find('article').length,2);
  assert.equal(ui.calls.some(call=>call.url==='/api/noah/ask'),false);
  await page.click('Photo studio');
  assert.equal(page.find('article').length,1);
  assert.doesNotMatch(page.text(page.find("article")[0]),/Draw Studio/);
  await page.click('自分の依頼');
  assert.match(page.text(),/Private studio/);
  assert.doesNotMatch(page.text(),/SECRET|Photo studio/);
  assert.equal(page.find('a','結果を見る')[0].props.href,'/noah/tasks/one');
  signedOut = true;
  await page.press(page.find('button').find(b=>b.props['aria-label']==='更新'));
  assert.doesNotMatch(page.text(),/Private studio/);
  assert.match(page.text(),/サインイン/);
  const before=ui.calls.length;
  await page.click('Eveの記録');
  assert.equal(ui.calls.length,before);
  partial = true;
  await page.click('公開情報');
  assert.match(page.text(),/公開版を読み込めません/);
  assert.equal(page.find('dl').length,0);
  assert.equal(page.find('article').length,1);
});
