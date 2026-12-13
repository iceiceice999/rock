import assert from 'node:assert/strict';
import { intent, ranked } from '../route.mjs';
import { noahModel } from '../../../../../../lib/noah-model-catalog.mjs';

for (const [text, route] of [
  ['画像を生成して','image'],['猫を描いて','image'],['青い海の画像を生成して','image'],
  ['画像を表示するアプリを作って','code'],['カウンターを作って','code'],
  ['画像の作り方を教えて','answer'],['これを英語に翻訳して','translate'],
  ['ニュースを検索して','unsupported']
]) assert.equal(intent(text, ''), route);
assert.equal(intent('色を変えて', '<html>'), 'code');
const models = ['qwen3:4b','qwen2.5:1.5b'].map(name=>({name,digest:noahModel(name).digest}));
assert.equal(ranked(models,'image')[0],'qwen2.5:1.5b');
assert.equal(ranked(models,'answer')[0],'qwen3:4b');
assert.equal(ranked(models.slice(0,1),'code')[0],'qwen3:4b');
assert.deepEqual(ranked([{name:'qwen3:4b',digest:'bad'}],'code'),[]);
assert.deepEqual(ranked(models, 'unsupported'), []);
