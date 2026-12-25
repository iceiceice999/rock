import test from 'node:test';
import assert from 'node:assert/strict';
import { commitComparison, emptyComparison, fileDelta, impactKey, parseComparison, sampleFile, savedTime, toggleTimer } from '../lib/noah-impact-comparison.ts';
import { OWNER_SCOPE_HEADER } from '../lib/owner-intent.ts';
import { screen } from './fixtures/noah/screen.mjs';
const owner = 'owner-v1:' + 'a'.repeat(64);
const work = { id:'job', revision:2, title:'画材探し', trial:false };
function fixture() {
  const map = new Map();
  const localStorage = { getItem:k=>map.get(k)??null, setItem:(k,v)=>map.set(k,v), removeItem:k=>map.delete(k) };
  const navigator = { locks:{ request: async (_key, run) => run() } };
  return { map, localStorage, navigator };
}
await test('time is signed and needs two measurements plus owner confirmation; cannot double-start', () => {
  let r = emptyComparison();
  assert.equal(savedTime(r), null);
  r = toggleTimer(r,'manual',0);
  assert.throws(()=>toggleTimer(r,'assisted',1000));
  assert.throws(()=>toggleTimer(r,'manual',86400001));
  r = toggleTimer(r,'manual',1000);
  r = toggleTimer(toggleTimer(r,'assisted',2000),'assisted',3500);
  assert.equal(savedTime(r),null);
  r.comparable = true;
  assert.equal(savedTime(r),-500);
  assert.equal(savedTime({...r, assisted:1000}),0);
  assert.equal(savedTime({...r, assisted:0}),1000);
  assert.throws(()=>parseComparison(JSON.stringify({...r, used:10})));
  assert.throws(()=>parseComparison(JSON.stringify({...r, assisted:0, used:1001})));
  assert.equal(toggleTimer({...r, assisted:0, used:900},'manual',5000).used,null);
});
await test('files distinguish equal size, empty, unchanged, larger and smaller; no names or bodies', async () => {
  const before = await sampleFile(new File(['hello'],'personal.txt'));
  const after = await sampleFile(new Blob(['there']));
  const empty = await sampleFile(new Blob([]));
  assert.equal(fileDelta({before, after:null}),null);
  assert.deepEqual(fileDelta({before,after}),{same:false,bytes:0});
  assert.deepEqual(fileDelta({before:empty,after:empty}),{same:true,bytes:0});
  assert.equal(fileDelta({before,after:empty}).bytes,-5);
  assert.equal(fileDelta({before:empty,after}).bytes,5);
  assert.doesNotMatch(JSON.stringify(before), /personal|hello/);
  await assert.rejects(sampleFile({size:16777217}),/size/);
  assert.throws(()=>parseComparison(JSON.stringify({...emptyComparison(),before:{...before,digest:'bad'}})));
});
await test('measurements separated by owner, job, revision and stale writes rejected', () => {
  const {localStorage} = fixture();
  const key = impactKey(owner,'job',1);
  const r = commitComparison(localStorage,key,null,emptyComparison());
  assert.throws(()=>commitComparison(localStorage,key,null,null),/conflict/);
  for (const other of [impactKey(owner,'job',2),impactKey(owner,'other',1),impactKey('other','job',1)]) assert.equal(localStorage.getItem(other),null);
  assert.equal(commitComparison(localStorage,key,r,null),null);
});
await test('owner can compare, report free time and reopen a local draft in another tab', async () => {
  const store = fixture();
  let draft;
  const ui = screen({...store,fetch:async()=>({body:{ownerScope:owner}}),modules:{
    '@/lib/eve-chat-local': { newEveChat: who=>({id:'abcd1234',owner:who}), eveLocalStore:()=>({save:async chat=>{draft=chat;return chat;}}) },
  }});
  const page = ui.mount('components/noah-impact-comparison.tsx',{owner,work});
  await page.flush();
  await page.click('手作業を計る'); await page.tick(90000); await page.click('手作業を停止');
  await page.click('任せた時の本人の作業を計る'); await page.tick(30000); await page.click('任せた時の本人の作業を停止');
  assert.match(page.text(), /未比較/);
  await page.change(page.find('input').find(x=>x.props.type==='checkbox'),true);
  assert.match(page.text(), /60秒短縮/);
  await page.change(page.find('input').find(x=>x.props.type==='number'),'0.5');
  await page.click('分数を記録');
  assert.equal(ui.calls.length,0);
  assert.equal(JSON.parse(store.map.get(impactKey(owner, work.id, 2))).used,30000);
  await page.click('次の相談を下書きにする');
  assert.equal(ui.calls.length,1);
  assert.equal(ui.calls[0].headers[OWNER_SCOPE_HEADER],owner);
  assert.equal(draft.owner,owner); assert.equal(draft.assist,true);
  assert.match(draft.draft,/自由時間 30秒/);
  const link=page.find('a')[0].props;
  assert.equal(link.target,'_blank');
  assert.equal(link.href,'/noah/engineering?eveChat=abcd1234#eve-compose');
  await page.click('計測をリセット'); await page.click('この版の計測を消去する');
  assert.equal(store.map.size,0);
});
await test('account change prevents handoff',async()=>{
  const ui=screen({...fixture(),fetch:async()=>({status:409})});
  const page=ui.mount('components/noah-impact-comparison.tsx',{owner,work});
  await page.click('次の相談を下書きにする');
  assert.equal(page.find('a').length,0);
  assert.match(page.text(),/保存できません/);
});
