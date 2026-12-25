import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runTeam } from '../lib/eve-team.ts';
import { chapterLines, plans, protectDraft, workshopProgram, FREE_TIER_REVIEW_DAYS, freeTierRecords, freeTierRow, freeTierState } from '../lib/eve-workshop.ts';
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
void test('無料枠の行は、確かめた日と公式のページが無ければ「未確認」、30日を過ぎたら「見直しが要る」',()=>{
  const page='https://example.com/pricing';
  const state=(confirmed,today='2026-12-25')=>freeTierState({page,confirmed},today);
  assert.equal(FREE_TIER_REVIEW_DAYS,30);
  assert.equal(state('2026-12-25'),'公式のページを確認');
  assert.equal(state('2026-11-25'),'公式のページを確認'); // ちょうど 30 日
  assert.equal(state('2026-11-24'),'見直しが要る'); // 31 日
  assert.equal(state('2026-12-15','2027-01-14'),'公式のページを確認'); // 年をまたぐ 30 日
  assert.equal(state('2026-12-15','2027-01-15'),'見直しが要る');
  for (const bad of [null,'','不明','2026/12/20','2026-02-30','2026-13-01','2026-12-26']) assert.equal(state(bad),'未確認',String(bad));
  assert.equal(state('2026-12-20','不明'),'未確認');
  assert.equal(freeTierState({page:null,confirmed:'2026-12-20'},'2026-12-25'),'未確認');
  assert.equal(freeTierState({page:null,confirmed:'2026-01-01'},'2026-12-25'),'未確認');
});
void test('無料枠の表は全部の行に7つの列があり、記録の無い提供元を確かめた事にしない',()=>{
  const {routes}=compareFreeCatalog(catalog,null,{step:'extract',inputBytes:4096});
  const rows=routes.map(r=>freeTierRow(r,'2026-12-25'));
  assert.equal(rows.length,routes.length);
  for (const row of rows) {
    for (const key of ['provider','model','limit','until','card']) assert.ok(typeof row[key]==='string' && row[key],key);
    assert.ok('page' in row && 'confirmed' in row);
    if (!row.page || !row.confirmed) assert.equal(row.state,'未確認');
    else assert.equal(new URL(row.page).protocol,'https:');
  }
  // 一覧の調査日を、公式のページで確かめた日に使い回さない。
  assert.deepEqual([...new Set(rows.filter(r=>r.state!=='未確認').map(r=>r.provider))],['cloudflare-workers-ai']);
  assert.ok(Object.keys(freeTierRecords).every(id=>routes.some(r=>r.provider===id)));
  const route={provider:'constructor',model:'m',card:true,flags:['limited-time']};
  assert.deepEqual(freeTierRow(route,'2026-12-25'),{provider:'constructor',model:'m',limit:'未確認',
    until:'期間限定（終わる日は未確認）',card:'必要',page:null,confirmed:null,state:'未確認'});
});
