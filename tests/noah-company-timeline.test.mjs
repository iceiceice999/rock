import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { companyReport, draft, runJobs } from '../scripts/eve-amc.mjs';
import { approveGoalCycle } from '../scripts/amc-goal-cycle.mjs';
import * as workPanels from '../lib/noah-work-panels.ts';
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
    modules:{'@/lib/noah-work-panels':workPanels,'@/lib/noah-company-timeline':{companyStats,companyTimeline,eveCompanies,measuredRows,myCompanies,publicCompanies}},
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

void test('活動記録: 応答が届いた依頼の行だけに、終わりの 1 枚を小さく、状態の文より前に出す。成果の文字は渡さない',async ()=>{
  const {screen} = await import('./fixtures/noah/screen.mjs');
  const seen = [];
  const base = {agentId:'id',host:'studio.test',mode:'agent',updatedAt:10,workId:'1'};
  const asks = [{...base,id:'done',state:'succeeded',result:'SECRET'},{...base,id:'wait',workId:'2',updatedAt:9,state:'running'},{...base,id:'bad',workId:'3',updatedAt:8,state:'failed'}];
  const ui = screen({
    modules:{'@/lib/noah-work-panels':workPanels,'@/lib/noah-company-timeline':{companyStats,companyTimeline,eveCompanies,measuredRows,myCompanies,publicCompanies},
      './noah-work-panels':{NoahWorkPanels:props=>{seen.push(props);return {type:'work-panels',props:{},key:null};}}},
    fetch:async ({url})=>url==='/api/noah/ask' ? {body:{asks,ownerScope:'a'}} : {body:url==='/api/noah/combinations' ? [] : {entries:[{toolId:'art',name:'Photo',publishedAt:100,isAgent:true,packageKey:'app1',version:'1.0'}],ownerScope:'a'}},
  });
  const page=ui.mount('components/noah-company-timeline.tsx',{cards:[{id:'id',name:'写真係'}]});
  await page.flush();
  assert.equal(page.find('article').length,1);
  assert.equal(seen.length,0,'公開情報は仕事の記録ではない');
  await page.click('自分の依頼');
  assert.deepEqual(page.find('article').map(row=>page.nodes(row).some(node=>node.type==='work-panels')),[true,false,false]);
  const nodes = page.nodes(page.find('article')[0]);
  assert.ok(nodes.findIndex(node=>node.type==='work-panels') < nodes.findIndex(node=>node.props['data-stage']));
  assert.ok(seen.every(props=>props.compact===true && !('sign' in props) && props.run.state==='succeeded'));
  assert.deepEqual({...seen.at(-1).run.steps[0].agent},{id:'id',name:'写真係'});
});
