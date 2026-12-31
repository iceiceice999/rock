import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { matchSkillFits, skillFits, skillMethod } from '../lib/eve-skill-fit.ts';
import { EVE_PART_FILES, EVE_DRAFT_FILES } from '../lib/eve-part-registry.ts';
import { buildEngineeringAgent, engineeringInstructions } from '../lib/eve-agent-engineering.ts';
import { sourceProject } from '../lib/noah-source-project.ts';

const omitted = new Set('S05 S19 S21 S30 S36 S41 S46 S58 S60 S63 S68 T08 T10 T14 T16 T19 T22 T23 T24 T27 T31 T32 T47 T48 T49 T51 T62 T64 T71 T78 T80 T81 T87'.split(' '));
const ids = s => matchSkillFits(s).map(x => x.id);
const sample = JSON.parse(readFileSync(new URL('../examples/eve-agent-engineering/meeting-actions.json', import.meta.url)));

void test('426: closed set from 425; every reference has one owner, a real part to check and a distinct method', () => {
  const parts = Object.values({...EVE_PART_FILES, ...EVE_DRAFT_FILES}).map(x => x.capability);
  for(const [kind, size, counts] of [['S',76,[50,8,7]], ['T',87,[55,6,4]]]) {
    const actual = skillFits.filter(f => f.id.startsWith(kind));
    const all = Array.from({length:size}, (_,i)=>kind+String(i+1).padStart(2,'0'));
    assert.deepEqual(actual.map(f=>f.id),all.filter(id=>!omitted.has(id)));
    assert.deepEqual(['noah','eve','shared'].map(owner=>actual.filter(f=>f.owner===owner).length), counts);
  }
  for(const id of omitted) assert.deepEqual(ids(id), []);
  assert.equal(new Set(skillFits.map(skillMethod)).size,130);
  for (const fit of skillFits) {
    assert.deepEqual(ids(fit.id),[fit.id]);
    assert.deepEqual(ids(fit.goal),[fit.id]);
    assert.ok(fit.input && fit.method && fit.check && parts.includes(fit.part),fit.id);
    assert.equal(Boolean(fit.handoff),fit.owner==='shared');
    assert.equal(skillMethod({...fit, method:'untrusted'}),fit.method);
  }
});

void test('aliases collapse by task; literal tool names are bounded and omitted parents cannot supply instructions', () => {
  assert.deepEqual(ids('ＭＣＰとMCPとZapier'),['T33']);
  assert.deepEqual(ids('v0 by Vercel'),['T07']);
  assert.deepEqual(ids('OllamaとローカルLLMと翻訳と訳文'),['T28','S73']);
  assert.deepEqual(ids('Replicate と Hugging Face'), ['T18','T29']);
  assert.deepEqual(ids('make a list of linear functions and striped patterns'),[]);
  assert.deepEqual(ids('使い終わった備品を配布して'),[]);
  assert.deepEqual(ids('retranslation codexes E2Business'),[]);
  assert.deepEqual(ids('T27'),[]);
  assert.deepEqual(ids(''),[]);
  assert.deepEqual(ids('x'.repeat(5000)+' 翻訳'),[]);
  assert.equal(skillMethod({id:'T27',method:'forged'}),'');
  for(const word of ['ComfyUI','Remotion','Rive','Shopify']){
    assert.equal(ids(word+' '+word).length,1);
  }
});

void test('the existing builder uses the same procedure for comparison and delivery without changing the model, grants or author rules', async () => {
  const rules={...sample, name:'訳文を点検',purpose:'翻訳の確認',input:'原文と訳文',output:'差分表',rules:'行番号は残す'};
  const fit=matchSkillFits('翻訳')[0];
  const before=structuredClone(rules);
  const built=buildEngineeringAgent(rules);
  const files=Object.fromEntries((await sourceProject(built.name,built.bytes)).files.map(f=>[f.name,f.content]));
  assert.deepEqual(JSON.parse(files['agent-rules.json']),before);
  assert.deepEqual(built.manifest.permissions,['read_input','write_files']);
  assert.equal(built.manifest.endpointUrl,null);
  assert.equal(engineeringInstructions(rules).split(fit.method).length,2);
  assert.ok(files['agent.mjs'].includes(JSON.stringify(engineeringInstructions(rules))));
  assert.equal(engineeringInstructions({...rules,examples:[{prompt:'Ollama',includes:['Ollama'],excludes:[]}]}),engineeringInstructions(rules));
});

void test('a prohibition or quotation cannot win over the requested alternative', () => {
  for(const text of ['Zapierと連携せずMakeで作る','Zapierは利用せずMakeで作る','Zapierは使わずMakeで作って','『Zapier』は使いません。Makeで作って','Zapierの使用は禁止。Makeで作って']) {
    assert.deepEqual(ids(text),['T34'],text);
  }
  for(const text of ['ZapierもMakeも使わない','Stripe は使わないで','翻訳しないで','do not use Ollama','不要使用Qdrant','原文: Shopifyで送る','「契約書」についての引用']) {
    assert.deepEqual(ids(text),[],text);
  }
  assert.deepEqual(ids('Ollamaは未起動です'),['T28']);
});

void test('separate work in the same family survives in either order', () => {
  assert.deepEqual(ids('LangGraphで中断してZapierで転記'),['T36','T33']);
  assert.deepEqual(ids('Zapierで転記してLangGraphで再開'),['T33','T36']);
  assert.deepEqual(ids('DifyのテンプレートとMakeの分岐を別々に確認'),['T35','T34']);
  assert.deepEqual(ids('MCPでZapierとZapierとMakeを使う'),['T33','T34']);
});
