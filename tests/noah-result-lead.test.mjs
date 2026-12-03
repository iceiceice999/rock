import test from 'node:test';
import assert from 'node:assert/strict';
import { noahResultPresentation, noahResultLead } from '../lib/noah-result-presentation.ts';
// 本番で確かめた形（2026-12-04、EOSL.ai の list_vendors）: 1 行の前置きの後に、行の頭から JSON が続く。
const received=text=>({text,truncated:false,attachments:0});
void test('a short lead followed by JSON is shown as a summary and a readable list, never as one block of raw text',()=>{
  const text='24 vendors tracked, 4425 product families.\n{\n  "vendors": [\n    {"name":"Fortinet","families":736,"pageUrl":"https://eosl.ai/vendor/fortinet/","vendorId":"f1"},\n    {"name":"Zyxel","families":359,"pageUrl":"javascript:alert(1)"}\n  ]\n}';
  const view=noahResultPresentation(received(text));
  assert.equal(view.kind,'list');assert.equal(view.summary,'24 vendors tracked, 4425 product families.');assert.equal(view.count,2);
  assert.deepEqual(view.cards,[{title:'Fortinet',text:'families: 736',href:'https://eosl.ai/vendor/fortinet/'},{title:'Zyxel',text:'families: 359',href:undefined}]);
  assert.equal(view.raw,true,'the original data stays available');
  const data=noahResultPresentation(received('Found 1.\n{"status":"ok","total":3}'));
  assert.equal(data.kind,'data');assert.equal(data.summary,'Found 1.');assert.deepEqual(data.fields,[{label:'状態',value:'ok'},{label:'件数',value:'3'}]);
});
void test('text that only looks like data stays text: a lead is at most three lines and the rest must parse',()=>{
  for(const text of ['Hello world.\nThis {is} not json','note\n[1,2','a\nb\nc\nd\n{"x":1}','{broken']) {
    const view=noahResultPresentation(received(text));
    if(text==='{broken') assert.equal(view.kind,'data'); else {assert.equal(view.kind,'text');assert.equal(view.summary,text);assert.equal(view.raw,false);}
  }
  assert.equal(noahResultLead('{"a":1}'),null);assert.deepEqual(noahResultLead('One\nTwo\n[1]'),{lead:'One\nTwo',data:'[1]'});
  const cut=noahResultPresentation({...received('3 items.\n{"items":[{"title":"A"},{"title":"B"},{"title":"C'),truncated:true});
  assert.equal(cut.kind,'list');assert.deepEqual(cut.cards.map(card=>card.title),['A','B']);assert.equal(cut.summary,'成果の一部を表示しています');
});
