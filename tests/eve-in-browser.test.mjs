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

void test('two slots use the approved same weights only as an explicitly marked extraction trial', () => {
  assert.equal(EVE_BROWSER_EXTRACTION_SKILL.digest, EVE_BROWSER_SKILL.digest);
  assert.equal(EVE_BROWSER_EXTRACTION_SKILL.trial, true);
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
  assert.equal((await eve.runSkill('extract','A switching test')).trial,true);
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

void test('端末内の直前の設計を次の発言で部分取消・全取消。元の設計と禁止を保ち再推論しない', async () => {
  const { retireBrowserPlan } = await import('../lib/eve-in-browser.ts');
  const eve = new EveInBrowser();
  let calls = 0;
  eve.runSkill = async () => {
    calls++;
    return { text: '[["search"],["write"],"no"]' };
  };
  const first = await eve.designTurn('相場を調べて。短い案内を書いて。送信しないで。');
  const previous = { role: 'assistant', content: first.reply, plan: first.plan, browserSource: first.browserSource };
  const revised = await eve.designTurn('やっぱり検索しないで。', previous);
  assert.equal(revised.replace, true);
  assert.deepEqual(revised.plan.steps.map(s => s.role), ['文章の担当']);
  assert.match(revised.plan.steps[0].output, /禁止: 送信しないで。 やっぱり検索しないで。/u);
  const en = await eve.designTurn('Cancel the search.', previous);
  assert.deepEqual(en.plan.steps.map(s => s.role), ['文章の担当']);
  assert.match(en.plan.steps[0].output, /Cancel the search\./u);
  const history = retireBrowserPlan([previous], revised.replace);
  assert.equal(history[0].plan, null);
  assert.deepEqual(history[0].retiredPlan, first.plan);
  assert.equal(previous.plan.steps.length, 2);
  const last = await eve.designTurn('全部やめて。', { ...previous, plan: revised.plan, browserSource: revised.browserSource });
  assert.equal(last.plan, null);
  assert.equal(last.replace, true);
  assert.equal(calls, 1);
  eve.runSkill = async () => ({ text: '["no"]' });
  assert.equal((await eve.designTurn('全部やめて。', { ...previous, browserSource: undefined })).replace, false);
});
