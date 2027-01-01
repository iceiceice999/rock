import test from 'node:test';
import assert from 'node:assert/strict';
import { EveInBrowser, eveBrowserAdapterSelection } from '../lib/eve-in-browser.ts';
import { executeLocal, newId, reopenLocal, importUpdate, collectInput, planLocal, editLocal, active, toggleLocal } from '../toolkits/eve-local-noah/site.mjs';
const signal = new AbortController().signal;
void test('site: choose one adapter, including optional B-D, and always clear it for generation', async () => {
  const engine = new EveInBrowser(), seen = [];
  engine.open = async () => ({
    tokenize: async () => [1],
    createCompletion: async options => { seen.push(options); return {choices:[{text:'OK'}]}; },
  });
  const ask = skill => engine.localTask({skill,prompt:'x',n_predict:8,stop:['end']},signal);
  await assert.rejects(ask('update'));
  engine.withUpdate = true;
  for (const skill of ['design','extract','update','base']) assert.equal(await ask(skill),'OK');
  assert.deepEqual(seen.map(o=>o.lora.map(x=>x.scale)),[[1,0,0],[0,1,0],[0,0,1],[0,0,0]]);
  assert.deepEqual(eveBrowserAdapterSelection('base').map(x=>x.scale),[0,0]);
  assert.ok(seen.every(o=>o.temperature===0 && o.seed===1 && o.max_tokens===8 && o.stop[0]==='end'));
});
void test('site: reject truncated adapter and a wrong account before opening any local database',async()=>{
  await assert.rejects(importUpdate(new File(['partial'],'B-D.gguf'),signal,()=>{}),/完全/);
  const id = newId('a');
  assert.notEqual(id,newId('a'));
  await assert.rejects(reopenLocal('b',id),/この会話/);
  await assert.rejects(reopenLocal('b',id,true),/この会話/);
});
void test('site: model-free changes cannot suppress constraints or guess an ambiguous target',async()=>{
  const draft=await planLocal('メモを書いて。メモをまとめて。送らないで。',async()=> '[["write"],["write"],"no"]');
  const forbidden = ()=>assert.fail('unexpected inference');
  await assert.rejects(editLocal(draft,'メモを取り消して',forbidden,false));
  await assert.rejects(editLocal(draft,'3番を取り消して',forbidden,false));
  const edited=await editLocal(draft,'2番を取り消して',forbidden,false);
  assert.deepEqual(active(edited),[draft.lines[0],draft.lines[2]]);
  assert.deepEqual(active(toggleLocal(edited,2)),draft.lines);
  let calls=0;
  const updated=await editLocal(draft,'最初を取り消して',async task=>{
    assert.equal(task.skill,'update'); calls++;return 'DROP 1';
  },true);
  assert.equal(calls,1);
  assert.deepEqual(active(updated),draft.lines.slice(1));
});
void test('site: inputs preserve evidence and reject duplicates, paths, invalid UTF-8 and empty extraction',async()=>{
  const file=new File(['商品 茶 数量 3'],'一覧.txt');
  const data=await collectInput([file],'見積','品名、数量','',signal);
  assert.deepEqual(data.fields,['品名','数量']);
  assert.equal(data.context,'見積\n商品 茶 数量 3');
  assert.equal(Object.getPrototypeOf(data.source),null);
  for(const files of [[file,file],[new File(['a'],'../a.txt')],[new File([Uint8Array.of(255)],'a.txt')],[]])
    await assert.rejects(collectInput(files,'','品名','',signal));
  await assert.rejects(collectInput([file],'','品名、品名','',signal));
});
void test('site: a table ends at the grounded rows, separate prose is still routed when requested',async()=>{
  const input=await collectInput([],'ペン 100円','品名、金額','',signal);
  for(const extra of [false,true]){
    const called=[];
    const infer=async task=>{
      called.push(task.skill);
      if(task.skill==='design')return extra?'[["search"],["write"]]':'[["search","chores"]]';
      if(task.skill==='extract')return '[["ペン","100円"]]';
      return 'ペンは100円です。';
    };
    const plan=await planLocal('商品の情報を調べて表にして。'+(extra?'説明も書いて。':''),infer);
    const result=await executeLocal('local',plan,input,infer,signal,true);
    assert.equal(result.output.records,1);
    assert.equal(Boolean(result.artifacts['answer.txt']),extra);
    assert.deepEqual(called,extra?['design','extract','base']:['design','extract']);
    assert.match(new TextDecoder().decode(result.artifacts['records.csv']),/ペン 100円/);
  }
});
