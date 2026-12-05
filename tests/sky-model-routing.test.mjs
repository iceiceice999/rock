import test from 'node:test';
import assert from 'node:assert/strict';
import { chooseSkyModel, discoverSkyLocalModels } from '../lib/sky-model-routing.ts';
import { NOAH_MODELS, isNoahUnfilteredModelName, noahAliasTail } from '../lib/noah-model-catalog.mjs';
import { engineeringModels } from '../lib/eve-agent-engineering.ts';

void test('task routing chooses installed coding or general model deterministically', () => {
  const models = [{provider:'ollama',model:'qwen3:4b'}, {provider:'ollama',model:'qwen2.5-coder:3b'}];
  assert.equal(chooseSkyModel('Pythonコードをデバッグ', models).model, 'qwen2.5-coder:3b');
  assert.equal(chooseSkyModel('文章を要約', models).model, 'qwen3:4b');
  assert.equal(chooseSkyModel('hello', []), null);
});

void test('discovery makes only local metadata GET calls and filters invalid IDs', async () => {
  const seen=[];
  const models=await discoverSkyLocalModels({SKY_LOCAL_LLM_BASE_URL:'http://127.0.0.1:4317/v1',SKY_LLM_COMPATIBLE_BASE_URL:'https://paid.example/v1'}, async (url, init) => {
    seen.push(url); assert.equal(init.redirect,'manual'); assert.equal(init.body,undefined);
    return Response.json(url.endsWith('/api/tags') ? {models:[{name:'qwen3:4b'}]} : {data:[{id:'local/coder'},{id:'invalid model'},null]});
  });
  assert.equal(seen.length,2);
  assert.ok(seen.every(url=>url.startsWith('http://127.0.0.1:')));
  assert.deepEqual(models.map(x=>x.model),['local/coder','qwen3:4b']);
});

void test('unreachable or remote local-config never becomes a cloud fallback', async () => {
  let calls=0;
  const models=await discoverSkyLocalModels({SKY_OLLAMA_BASE_URL:'https://remote.example', SKY_LOCAL_LLM_BASE_URL:'http://user:password@localhost:4317'}, async ()=>{calls++;throw Error('must not call');});
  assert.equal(calls,0); assert.deepEqual(models,[]);
  assert.deepEqual(await discoverSkyLocalModels({},async()=>{throw Error('offline');}),[]);
});

void test('automatic choice never picks an unfiltered model; the owner has to name one', () => {
  const unfiltered = NOAH_MODELS.find(model => model.unfiltered);
  const names = [unfiltered.id, unfiltered.createdFrom.id, 'noah-0123456789abcdef/' + noahAliasTail(unfiltered), 'huihui_ai/qwen3.5-abliterated:2b',
    'hf.co/someone/Qwen3.5-4B-Uncensored-GGUF:Q4_K_M', 'p-e-w/qwen3-heretic:4b'];
  for (const name of names) assert.equal(isNoahUnfilteredModelName(name), true, name);
  for (const name of ['qwen3:4b', 'qwen2.5:1.5b', 'qwen2.5-coder:3b', 'local/coder']) assert.equal(isNoahUnfilteredModelName(name), false, name);
  const only = names.map(model => ({ provider: 'ollama', model }));
  assert.equal(chooseSkyModel('文章を要約', only), null);
  assert.equal(chooseSkyModel('Pythonコードをデバッグ', [...only, { provider: 'ollama', model: 'qwen3:4b' }]).model, 'qwen3:4b');
  assert.equal(engineeringModels.some(model => model.unfiltered || isNoahUnfilteredModelName(model.id)), false);
});
