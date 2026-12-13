import test from 'node:test';
import assert from 'node:assert/strict';
import { modelReference } from '../lib/eve-model-source.ts';

void test('model page, plain Hub ID and Git remotes normalize without fetching', () => {
  const hub = { source: 'huggingface', id: 'org/Model-1.5', url: 'https://huggingface.co/org/Model-1.5' };
  assert.deepEqual(modelReference(' org/Model-1.5 '), hub);
  assert.deepEqual(modelReference(hub.url + '/'), hub);
  const git = { source: 'github', id: 'org/llm', url: 'https://github.com/org/llm' };
  assert.deepEqual(modelReference(git.url + '.git'), git);
  assert.deepEqual(modelReference('git@github.com:org/llm.git'), git);
});

void test('reject unrelated hosts, credentials, query strings, traversal and non-model Hub pages', () => {
  for (const value of ['https://github.com.evil.test/org/id', 'https://token@github.com/org/id',
    'org/..', 'org/model?token=123', 'https://huggingface.co/datasets/id', 'spaces/demo', 'file:///tmp/a',
    'https://github.com/org/id/tree/main', 'user/%2E%2E', 'user/.git', 'org/' + 'x'.repeat(100)]) {
    assert.equal(modelReference(value), null);
  }
});

import { modelDirectory, generationField, mcpBuildResult } from '../lib/eve-model-source.ts';
void test('reuse pending and warm lookups per owner and revision, never share rejected results', async () => {
  let calls = 0;
  const load = modelDirectory(async () => {
    calls++;
    return Response.json({ ownerScope:'one', connections:[], host:'test', tools:[] });
  });
  const c = { id:'demo', revision:1 };
  await Promise.all([load('one', c), load('one', c)]);
  await load('one', c);
  assert.equal(calls,1);
  await load('one', {...c,revision:2});
  await load('one', c, true);
  await assert.rejects(load('two', c));
  await assert.rejects(load('two', c));
  assert.equal(calls,5);
});
void test('only prompt-capable candidates and complete text results are eligible', () => {
  const tool = {name:'generate_text', usable:true, form:{ usable:true, fields:[{name:'prompt',kind:'text'}]}};
  assert.equal(generationField(tool), 'prompt');
  assert.equal(generationField({...tool,name:'search_repositories'}), undefined);
  tool.form.fields.push({name:'api_key',kind:'text'});
  assert.equal(generationField(tool), undefined);
  const ask = { id:'test', mode:'form', state:'succeeded', host:'test', tool:'chat', result:{text:'ok',truncated:false,attachments:0} };
  assert.equal(mcpBuildResult(ask,'test').instructions,'ok');
  for (const override of [{mode:'agent'},{state:'running'},{id:'other'},{result:{text:'a'.repeat(901)}},{result:{text:'ok',truncated:true}}]) {
    assert.equal(mcpBuildResult({...ask,...override},'test'),null);
  }
});
