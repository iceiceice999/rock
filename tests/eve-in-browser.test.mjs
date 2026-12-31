import { createHash } from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import { downloadEveBrowserPart, EveInBrowser, eveBrowserDesign, eveBrowserAdapterSelection, EVE_BROWSER_EXTRACTION_SKILL, EVE_BROWSER_SKILL } from '../lib/eve-in-browser.ts';

const chunk = 4 * 1024 * 1024;
const bytes = new Uint8Array(chunk + 1).fill(42);
const part = { name: 'fixture', url: '/fixture', bytes: bytes.length, digest: createHash('sha256').update(bytes).digest('hex') };

function modelStore(initial = []) {
  const state = { parts: [...initial], stamp: 1, verified: false };
  return {
    async size() { return state.parts.reduce((size, value) => size + value.length, 0); },
    async verified() { return state.verified; },
    async stamp() { return state.stamp; },
    async *chunks() { yield* state.parts; },
    async markVerified(stamp, size) {
      state.verified = stamp === state.stamp && size === await this.size();
      return state.verified;
    },
    async append(at, value) { assert.equal(at, await this.size()); state.parts.push(value); },
    async reset() { state.parts = []; state.stamp++; state.verified = false; },
  };
}

void test('resume from a saved chunk and verify the complete file', async context => {
  const store = modelStore([bytes.subarray(0, chunk)]);
  context.mock.method(globalThis, 'fetch', async (url, { headers }) => {
    assert.equal(url, part.url);
    assert.equal(headers.Range, `bytes=${chunk}-`);
    return new Response(bytes.subarray(chunk), { status: 206, headers: { 'content-range': `bytes ${chunk}-${chunk}/${part.bytes}` } });
  });
  const progress = [];
  await downloadEveBrowserPart(part, store, undefined, size => progress.push(size));
  assert.deepEqual(progress, [part.bytes]);
  assert.equal(await store.verified(), true);
});

void test('reject a mismatched 206 without changing the saved chunk', async context => {
  const store = modelStore([bytes.subarray(0, chunk)]);
  context.mock.method(globalThis, 'fetch', async () => new Response(bytes.subarray(chunk), { status: 206, headers: { 'content-range': `bytes 0-0/${part.bytes}` } }));
  await assert.rejects(downloadEveBrowserPart(part, store, undefined, () => {}), /受け取りの位置/u);
  assert.equal(await store.size(), chunk);
  assert.equal(await store.verified(), false);
});

void test('discard a complete file when its digest differs', async context => {
  const store = modelStore();
  context.mock.method(globalThis, 'fetch', async () => new Response(new Uint8Array(part.bytes)));
  await assert.rejects(downloadEveBrowserPart(part, store, undefined, () => {}), /違うので捨てました/u);
  assert.equal(await store.size(), 0);
  assert.equal(await store.verified(), false);
});

void test('combine five roles into four steps and truncate without splitting an emoji', () => {
  const line = 'Research and write ' + 'a'.repeat(300);
  const { plan } = eveBrowserDesign(line + '. Code it. Organize it. Draw it.', '[["search","write"],["code"],["chores"],["image"]]');
  assert.equal(plan.steps.length, 4);
  assert.equal(plan.steps.at(-1).role, 'Organizer + Illustrator');
  assert.equal(plan.steps[0].output.length, 180);

  const prefix = 'Do only the research part of this: ';
  const edge = 'a'.repeat(178 - prefix.length) + '🧪' + 'b'.repeat(20);
  const result = eveBrowserDesign(edge, '[["search"]]');
  assert.equal(result.plan.steps[0].output, prefix + 'a'.repeat(178 - prefix.length) + '…');
});

void test('reject empty input and a completion with no answer', async () => {
  const eve = new EveInBrowser();
  await assert.rejects(eve.talk([]), /相談の文/u);
  eve.engine = {
    async tokenize() { return [1]; },
    async *createChatCompletion() { yield { choices: [{ delta: { content: ' ' } }] }; },
  };
  await assert.rejects(eve.talk([{ role: 'user', content: 'A question' }]), /答えが空/u);
});

void test('two distinct trained adapters are pinned and never applied together', () => {
  assert.notEqual(EVE_BROWSER_EXTRACTION_SKILL.digest, EVE_BROWSER_SKILL.digest);
  assert.match(EVE_BROWSER_EXTRACTION_SKILL.digest, /^[a-f0-9]{64}$/u);
  assert.equal(EVE_BROWSER_SKILL.url, '/eve-local/eve-design-lora-v2.gguf');
  assert.equal(EVE_BROWSER_EXTRACTION_SKILL.url, '/eve-local/eve-extract-lora.gguf');
  assert.deepEqual(eveBrowserAdapterSelection('design'), [{id:0,scale:1},{id:1,scale:0}]);
  assert.deepEqual(eveBrowserAdapterSelection('extract'), [{id:0,scale:0},{id:1,scale:1}]);
  assert.deepEqual(eveBrowserAdapterSelection('talk'), [{id:0,scale:0},{id:1,scale:0}]);
});

void test('design, extract, talk and design again explicitly reset both adapter scales', async () => {
  const eve = new EveInBrowser(), seen = [];
  eve.engine = {
    async tokenize() { return [1]; },
    async createCompletion(options) { seen.push(options.lora); return {choices:[{text:'[["search"]]'}]}; },
    async *createChatCompletion(options) { seen.push(options.lora); yield {choices:[{delta:{content:'A reply'}}]}; },
  };
  await eve.design('Research tea.');
  assert.equal((await eve.runSkill('extract','A switching test')).skill,'extract');
  await eve.talk([{role:'user',content:'Hello'}]);
  await eve.design('Research tea.');
  assert.deepEqual(seen.map(pair=>pair.map(item=>item.scale)),[[1,0],[0,1],[0,0],[1,0]]);
});

void test('abort releases the request lock; close waits for a running completion and exits once', async () => {
  const eve = new EveInBrowser();
  let finish, exited=0;
  const gate = new Promise(resolve=>{finish=resolve;});
  eve.engine = { async tokenize(){return [1];}, async createCompletion(){await gate;return {choices:[{text:'ok'}]};}, async exit(){exited++;} };
  const abort = new AbortController(); abort.abort();
  await assert.rejects(eve.runSkill('extract','test',{signal:abort.signal}),{name:'AbortError'});
  const running = eve.runSkill('design','test');
  await assert.rejects(eve.runSkill('extract','test'),/途中/u);
  const closing = eve.close();
  assert.equal(exited,0);
  await assert.rejects(eve.runSkill('extract','test'),/閉じて/u);
  finish(); await running; await closing; await eve.close();
  assert.equal(exited,1);
});

void test('real extraction uses its own training format, evidence and token limit after design', async () => {
  const {extractGrammar,extractPrompt}=await import('../lib/eve-extract.ts');
  const {extractCsv}=await import('../lib/eve-extract-ui.ts');
  const eve = new EveInBrowser(), seen = [];
  const ask={find:'商品',fields:['品名','金額']}, source='ペン 100円\n本 200円';
  eve.engine={async tokenize(){return [1];},async createCompletion(options){
    seen.push(options);
    return {choices:[{text:'[["ペン","200円"],["本","200円"],["架空","300円"]]'}]};
  }};
  const result=await eve.extract(ask,source);
  assert.equal(seen[0].prompt,extractPrompt(ask,source));
  assert.equal(seen[0].grammar,extractGrammar(ask));
  assert.equal(seen[0].max_tokens,800);
  assert.deepEqual(seen[0].lora.map(item=>item.scale),[0,1]);
  assert.deepEqual(result.rows,[{values:['ペン',''],line:'ペン 100円'},{values:['本','200円'],line:'本 200円'}]);
  assert.equal(result.missing,3);
  const csv=extractCsv(['=cmd','価格'],[{values:['"本"','+10'],line:'  @input,1'}]);
  assert.equal(csv,'"\'=cmd","価格","根拠の行"\r\n"""本""","\'+10","\'  @input,1"\r\n');
  for (const fields of [[],['品名','品名'],['a|b'],['a','b','c','d','e','f','g']]) {
    await assert.rejects(eve.extract({...ask,fields},source),/項目/u);
  }
  await assert.rejects(eve.extract(ask,' '),/文章/u);
  await assert.rejects(eve.extract({...ask,find:' '},source),/文章/u);
  eve.engine.tokenize=async()=>Array(1230);
  await assert.rejects(eve.extract(ask,source),/長すぎ/u);
  assert.equal(seen.length,1);
});
