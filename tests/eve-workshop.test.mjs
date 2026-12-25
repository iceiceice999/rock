import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build as bundle } from 'esbuild';
import { runTeam } from '../lib/eve-team.ts';
import { chapterLines, plans, protectDraft, workshopProgram, FREE_TIER_REVIEW_DAYS, freeTierRecords, freeTierRow, freeTierState, unlistedFreeTiers } from '../lib/eve-workshop.ts';
import { compareFreeCatalog } from '../lib/eve-llm-free-catalog.ts';
import catalog from '../scripts/eve-llm-free-catalog.json' with { type:'json' };
import { eveLocalSynth } from '../lib/eve-voice.ts';
import { guides } from '../lib/eve-workshop-guides.ts';

for (const [kind, size] of Object.entries({article:6,decision:5,study:4})) {
  void test('Eve 制作室 ' + kind + ' は既存の形式で本人確認まで進む', async () => {
    const { team, source } = workshopProgram(kind,plans[kind].example,'説明を短く');
    assert.equal(team.children.length,size+1);
    assert.equal(team.budget,2*size+1);
    assert.ok(team.goal.endsWith('説明を短く'));
    const good = await runTeam(source,async ({child,inputs})=>{
      assert.equal(inputs.依頼,team.goal);
      return child.rules[0].value + 'の例';
    });
    assert.equal(good.status,'review');
    assert.equal(good.evaluated,false);
    assert.equal(good.spent,size+1);
    const bad = await runTeam(source,async ()=>'不足');
    assert.equal(bad.status,'waiting');
    assert.equal(bad.output,null);
    assert.equal(bad.trace.filter(t=>t.name===team.children[0].name).length,2);
  });
}
void test('目標や修正点が命令にならず、機密候補を含む時は保存を止める',()=>{
  const {team}=workshopProgram('study','仕事"\n}\n spawn 追加 = think(依頼) {','修正 \\ "');
  assert.equal(team.children.length,5);
  assert.ok(team.goal.includes('spawn 追加'));
  for (const value of ['','   ','あ'.repeat(1201),'\x00','a@example.org']) {
    assert.throws(()=>workshopProgram('study',value));
  }
  assert.throws(()=>workshopProgram('constructor','X'));
  assert.throws(()=>workshopProgram('study','依頼','a@example.org'));
  for (const example of ['電話は 090-1234-5678\n2026年','０９０－１２３４－５６７８','090(1234)5678','API_KEY=dummy']) {
    assert.throws(()=>workshopProgram('decision',example));
    assert.doesNotThrow(()=>workshopProgram('decision',protectDraft(example).masked,'確認'));
  }
  const {masked,count}=protectDraft('a@example.org 090-1234-5678');
  assert.equal(count,2);
  assert.equal(protectDraft('確認！ a@example.org').count,1);
  assert.doesNotMatch(workshopProgram('study',masked).source,/example|5678/);
});
void test('章・話者・改行・絵文字を保ち、台本の上限を守る',()=>{
  assert.deepEqual(chapterLines('冒頭\r\n# 青\nアキ：一。二！\n## 白\nB: 声'),[
    {chapter:'本文',speaker:'語り',text:'冒頭'},
    {chapter:'青',speaker:'アキ',text:'一。'},{chapter:'青',speaker:'アキ',text:'二！'},
    {chapter:'白',speaker:'B',text:'声'},
  ]);
  assert.deepEqual(chapterLines('🍎'.repeat(122)).map(x=>Array.from(x.text).length),[120,2]);
  assert.throws(()=>chapterLines('あ'.repeat(50001)));
  assert.throws(()=>chapterLines('あ。'.repeat(2001)));
});
void test('話者に割り当てた端末内の声が消えても別の声には送らない',()=>{
  class Voice {}
  const voices = [{lang:'ja-JP',voiceURI:'network',localService:false},
    {lang:'ja-JP',voiceURI:'a',localService:true},{lang:'ja-JP',voiceURI:'b',localService:true}];
  let spoken, failures=0, done=0;
  const engine = {getVoices:()=>voices,cancel(){},speak:u=>{spoken=u;}};
  assert.equal(eveLocalSynth(engine,Voice,'network'),null);
  const synth = eveLocalSynth(engine,Voice,'b',()=>failures++);
  synth.speak('確認',()=>done++);
  assert.equal(spoken.voice,voices[2]);
  spoken.onerror(); spoken.onend();
  assert.equal(done,1);
  assert.equal(failures,1);
  voices.pop(); spoken=null;
  synth.speak('確認',()=>done++);
  assert.equal(spoken,null);
  assert.equal(done,2);
  assert.equal(failures,2);
});
void test('制作室は単一のオフラインファイルを作り、既存のファイルは上書きしない', t=>{
  const dir=mkdtempSync(join(tmpdir(),'eve-workshop-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const path=join(dir,'studio.html');
  const build=()=>execFileSync(process.execPath,['--experimental-strip-types','scripts/eve-language.mjs','studio',path],{stdio:'pipe'});
  build();
  const html=readFileSync(path,'utf8');
  assert.match(html,/default-src 'none'/);
  assert.doesNotMatch(html,/<script[^>]+src=|<link[^>]+href=/i);
  assert.match(html,/CC BY 4.0/);
  for (const guide of guides) {
    assert.ok(new URL(guide.link).protocol==='https:');
    assert.ok(html.includes(guide.link));
  }
  const readable=html.replace(/\\u([0-9a-f]{4})/giu,(_,hex)=>String.fromCharCode(parseInt(hex,16)));
  assert.ok(html.includes(freeTierRecords['cloudflare-workers-ai'].page));
  for (const label of ['未確認','見直しが要る','無料枠の上限','期限','カード','公式のページ','確かめた日']) assert.ok(readable.includes(label),label);
  if (process.platform!=='win32') assert.equal(statSync(path).mode & 0o077,0);
  assert.throws(build);
  assert.equal(readFileSync(path,'utf8'),html);
});
void test('R-company-credits-03: 無料枠の行は、確かめた日と公式のページが無ければ「未確認」、30日を過ぎたら「見直しが要る」',()=>{
  const page='https://example.com/pricing';
  const state=(confirmed,today='2026-12-25')=>freeTierState({page,confirmed},today);
  assert.equal(FREE_TIER_REVIEW_DAYS,30);
  assert.equal(state('2026-12-25'),'確認済み');
  assert.equal(state('2026-11-25'),'確認済み'); // ちょうど 30 日
  assert.equal(state('2026-11-24'),'見直しが要る'); // 31 日
  assert.equal(state('2026-12-15','2027-01-14'),'確認済み'); // 年をまたぐ 30 日
  assert.equal(state('2026-12-15','2027-01-15'),'見直しが要る');
  for (const bad of [null,'','不明','2026/12/20','2026-02-30','2026-13-01','2026-12-26']) assert.equal(state(bad),'未確認',String(bad));
  assert.equal(state('2028-02-29','2028-03-01'),'確認済み'); // うるう年
  assert.equal(state('2027-02-29','2027-03-01'),'未確認');
  for (const bad of ['http://example.com/','javascript:alert(1)','example.com',''])
    assert.equal(freeTierState({page:bad,confirmed:'2026-12-20'},'2026-12-25'),'未確認',bad);
  assert.equal(state('2026-12-20','不明'),'未確認');
  assert.equal(freeTierState({page:null,confirmed:'2026-12-20'},'2026-12-25'),'未確認');
  assert.equal(freeTierState({page:null,confirmed:'2026-01-01'},'2026-12-25'),'未確認');
});
void test('R-company-credits-03: 無料枠の表は全部の行に7つの列があり、公式のページか確かめた日の無い行は「未確認」',()=>{
  const {routes}=compareFreeCatalog(catalog,null,{step:'extract',inputBytes:4096});
  const all=[...routes,...unlistedFreeTiers];
  const rows=all.map(r=>freeTierRow(r,'2026-12-25'));
  assert.equal(rows.length,routes.length+1);
  for (const row of rows) {
    for (const key of ['provider','model','limit','until','card']) assert.ok(typeof row[key]==='string' && row[key],key);
    assert.ok('page' in row && 'confirmed' in row);
    if (!row.page || !row.confirmed) assert.deepEqual([row.state,row.label],['未確認','未確認']);
    else assert.equal(new URL(row.page).protocol,'https:');
  }
  // 一覧の調査日を、公式のページで確かめた日に使い回さない。
  assert.deepEqual([...new Set(rows.filter(r=>r.state!=='未確認').map(r=>r.provider))],['cloudflare-workers-ai']);
  assert.ok(Object.keys(freeTierRecords).every(id=>routes.some(r=>r.provider===id)));
  const route={provider:'constructor',model:'m',card:true,flags:['limited-time']};
  assert.deepEqual(freeTierRow(route,'2026-12-25'),{provider:'constructor',model:'m',limit:'未確認',
    until:'期間限定（終わる日は未確認）',card:'必要（外部の一覧）',page:null,confirmed:null,state:'未確認',label:'未確認'});
});
void test('R-company-credits-03: 外部の一覧に無い製品は「未確認」の1行で、比較や自動の選定に入らない',()=>{
  assert.deepEqual(unlistedFreeTiers.map(r=>freeTierRow(r,'2026-12-25')),[{provider:'Anthropic',model:'Claude Duet',
    limit:'未確認',until:'未確認',card:'未確認',page:null,confirmed:null,state:'未確認',label:'未確認'}]);
  // 行には、つなぐ先も接続の方式も無い。
  assert.deepEqual(unlistedFreeTiers.map(r=>Object.keys(r)),[['provider','model','card','flags']]);
  const {routes,shelfComparison}=compareFreeCatalog(catalog,null,{step:'extract',inputBytes:4096});
  assert.equal(shelfComparison,null);
  for (const {provider,model} of unlistedFreeTiers)
    assert.ok(!routes.some(r=>r.provider===provider || r.model===model));
});
// 画面の部品を、そのまま HTML の文字にして調べる。ブラウザーは使わない。
async function modelScreen() {
  const route={provider:'cloudflare-workers-ai',model:'m1',family:'f',tier:'permanent',card:false,checked:'2026-12-10',flags:[],callNeuronsCap:null};
  const routes=[route,{...route,provider:'groq',model:'m2',card:true}];
  const {outputFiles}=await bundle({
    stdin:{resolveDir:process.cwd(),loader:'tsx',contents:`
      import { renderToStaticMarkup } from 'react-dom/server';
      import { ModelRow, Models } from './scripts/eve-workshop-entry.tsx';
      export const row = props => renderToStaticMarkup(<ModelRow {...props}/>);
      export const screen = () => renderToStaticMarkup(<Models/>);`},
    outdir:'unused',bundle:true,banner:{js:'const document={getElementById:()=>null};'},write:false,format:'cjs',platform:'node',jsx:'automatic',logLevel:'silent',
    define:{'process.env.NODE_ENV':'"production"',WORKSHOP_CATALOG:JSON.stringify({source:{license:'https://example.com/',changes:''},routes})},
    plugins:[{name:'no-mount',setup(b){
      b.onResolve({filter:/^react-dom\/client$/},()=>({path:'client',namespace:'no-mount'}));
      b.onLoad({filter:/.*/,namespace:'no-mount'},()=>({contents:'export const createRoot = () => ({render(){}});'}));
    }}],
  });
  const dir=mkdtempSync(join(tmpdir(),'eve-workshop-row-'));
  try{
    const file=join(dir,'row.cjs');
    writeFileSync(file,outputFiles.find(f=>f.path.endsWith('.js')).text);
    return {...createRequire(import.meta.url)(file),route};
  }finally{rmSync(dir,{recursive:true,force:true});}
}
const badges=html=>[...html.matchAll(/<div><b>([^<]*)<\/b><small>確かめた日/g)].map(m=>m[1]);
void test('R-company-credits-03: モデルの行は、未確認・31日・確かめた範囲を札に出し、https でないページはリンクにしない',async t=>{
  const {row,screen,route}=await modelScreen();
  const page=freeTierRecords[route.provider].page;
  const fresh=row({route,today:'2027-01-12'}); // ちょうど 30 日
  assert.deepEqual(badges(fresh),['上限は公式のページで確認済み']);
  assert.ok(fresh.includes('href="'+page+'"'));
  assert.match(fresh,/1日 10,000 neuron（アカウント全体で共有）/);
  assert.match(fresh,/カード　不要（外部の一覧）/);
  assert.match(fresh,/確かめた日　2026-12-13/);
  assert.deepEqual(badges(row({route,today:'2027-01-13'})),['見直しが要る']); // 31 日
  const unknown=row({route:{...route,provider:'groq',card:true},today:'2026-12-25'});
  assert.deepEqual(badges(unknown),['未確認']);
  assert.match(unknown,/公式のページ　未確認/);
  assert.match(unknown,/カード　必要（外部の一覧）/);
  assert.match(unknown,/確かめた日　なし/);
  assert.doesNotMatch(unknown,/<a /);
  const record={limit:'1日 1回',until:null,page:'https://example.com/',confirmed:'2026-12-13'};
  const custom=change=>row({route,today:'2026-12-25',records:{[route.provider]:{...record,...change}}});
  assert.deepEqual(badges(custom({until:'2027-03-31'})),['上限と期限は公式のページで確認済み']);
  assert.deepEqual(badges(custom({limit:null})),['未確認']);
  for (const bad of ['http://example.com/','javascript:alert(1)']) {
    assert.deepEqual(badges(custom({page:bad})),['未確認']);
    assert.doesNotMatch(custom({page:bad}),/<a /);
  }
  const extra=row({route:unlistedFreeTiers[0],today:'2026-12-25'});
  assert.deepEqual(badges(extra),['未確認']);
  assert.match(extra,/Claude Duet/);
  assert.match(extra,/外部の一覧に無い/);
  assert.match(extra,/無料枠の上限　未確認 · 期限　未確認 · カード　未確認/);
  assert.match(extra,/確かめた日　なし<\/small>枠の種類は未確認/);
  assert.doesNotMatch(extra,/<a |undefined/);
  // 一覧の画面は、開いた日の端末の日付で札を変える。
  t.mock.timers.enable({apis:['Date'],now:new Date(2026,11,25,12)});
  assert.deepEqual(badges(screen()),['上限は公式のページで確認済み','未確認','未確認']); // 最後は外部の一覧に無い行
  assert.match(screen(),/2社　1系統　2経路/); // 数には入れない
  assert.match(screen(),/30 日（候補）を過ぎると「見直しが要る」/);
  t.mock.timers.setTime(new Date(2027,0,13,12).getTime());
  assert.deepEqual(badges(screen()),['見直しが要る','未確認','未確認']);
});
