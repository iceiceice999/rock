import assert from 'node:assert/strict';
import { editing, intent, ranked } from '../route.mjs';
import { noahModel } from '../../../../../../lib/noah-model-catalog.mjs';

for (const [text, route] of [
  ['画像を生成して','image'],['猫を描いて','image'],['青い海の画像を生成して','image'],
  ['画像を表示するアプリを作って','code'],['カウンターを作って','code'],
  ['画像の作り方を教えて','answer'],['これを英語に翻訳して','translate'],
  ['ニュースを検索して','unsupported']
]) assert.equal(intent(text, ''), route);
assert.equal(intent('色を変えて', '<html>'), 'code');
// 直前が Agent の時と HTML の時で、行き先が分かれる。
const agent = { kind: 'agent', id: '12345678-1234-1234-1234-123456789abc', edits: 0, request: '' };
const page = { kind: 'code', id: 'Eve-20261225-120000-abcdef.html', edits: 0, request: '' };
for (const text of ['もっと短く直して', '要約も足して', 'ページの名前を変えて', '続きから直して']) assert.equal(intent(text, agent), 'agent-edit', text);
assert.equal(intent('もっと短く直して', page), 'code');
assert.equal(intent('見出しを足して', page), 'code');
assert.equal(intent('もっと短く直して', ''), 'answer');
for (const [text, route] of [['カウンターを作って','code'],['猫を描いて','image'],['直し方を教えて','answer'],
  ['これを英語に翻訳して','translate'],['ありがとう','answer']]) assert.equal(intent(text, agent), route, text);
assert.equal(editing('カウンターを作って'), false);
const models = ['qwen3:4b','qwen2.5:1.5b'].map(name=>({name,digest:noahModel(name).digest}));
assert.equal(ranked(models,'image')[0],'qwen2.5:1.5b');
assert.equal(ranked(models,'answer')[0],'qwen3:4b');
assert.equal(ranked(models.slice(0,1),'code')[0],'qwen3:4b');
assert.deepEqual(ranked([{name:'qwen3:4b',digest:'bad'}],'code'),[]);
assert.deepEqual(ranked(models, 'unsupported'), []);
