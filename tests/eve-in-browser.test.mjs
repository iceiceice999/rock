import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { downloadEveBrowserPart, downloadEveBrowserParts, EveInBrowser, eveBrowserDesign, eveBrowserAdapterSelection, EVE_BROWSER_EXTRACTION_SKILL, EVE_BROWSER_MB, EVE_BROWSER_SKILL } from '../lib/eve-in-browser.ts';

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

void test('the two trained parts are separate fixed files, and each use turns on only its own part', () => {
  assert.deepEqual([EVE_BROWSER_SKILL.url, EVE_BROWSER_SKILL.bytes, EVE_BROWSER_SKILL.digest],
    ['/eve-local/eve-design-lora-v2.gguf', 14565056, 'ea33640ad088c03385d216aac1319f47b1fdc15217ebc956a3724b3927ed85e3']);
  assert.deepEqual([EVE_BROWSER_EXTRACTION_SKILL.url, EVE_BROWSER_EXTRACTION_SKILL.bytes, EVE_BROWSER_EXTRACTION_SKILL.digest],
    ['/eve-local/eve-extract-lora.gguf', 14565056, 'a589d8091112c0d2529a50815a5c510e7f6ce4ea315efb8e4a6f67c261d91817']);
  assert.equal(EVE_BROWSER_MB, 557);
  assert.deepEqual(eveBrowserAdapterSelection('design'), [{id:0,scale:1},{id:1,scale:0}]);
  assert.deepEqual(eveBrowserAdapterSelection('extract'), [{id:0,scale:0},{id:1,scale:1}]);
  assert.deepEqual(eveBrowserAdapterSelection('talk'), [{id:0,scale:0},{id:1,scale:0}]);
  // 抜き出しの部品が無い端末では、読み込んだ設計の部品だけを切り替える。
  assert.deepEqual(eveBrowserAdapterSelection('design', 1), [{id:0,scale:1}]);
  assert.deepEqual(eveBrowserAdapterSelection('talk', 1), [{id:0,scale:0}]);
});

/** 抜き出しの答えを返す頭脳のふり。数える長さは、文字数の代わりに 1。 */
function fakeEngine(extracted = '[["りんご","298円"]]', tokens = () => 1) {
  const seen = [];
  return { seen, engine: {
    async tokenize(text) { return Array(tokens(text)).fill(0); },
    async createCompletion(options) { seen.push(options); return { choices: [{ text: options.grammar?.startsWith('root ::= "[" (row') ? extracted : '[["search"]]' }] }; },
    async *createChatCompletion(options) { seen.push(options); yield { choices: [{ delta: { content: 'A reply' } }] }; },
  } };
}
const receipt = 'レシート\nりんご 298円\n牛乳 210円';

void test('design, extract, talk and design again explicitly reset both adapter scales', async () => {
  const eve = new EveInBrowser(), fake = fakeEngine();
  eve.engine = fake.engine;
  await eve.design('Research tea.');
  assert.deepEqual(await eve.extract(receipt, '買った物', ['品物', '値段']), { rows: [{ values: ['りんご', '298円'], line: 'りんご 298円' }], missing: 0, full: false });
  await eve.talk([{role:'user',content:'Hello'}]);
  await eve.design('Research tea.');
  assert.deepEqual(fake.seen.map(options=>options.lora.map(item=>item.scale)),[[1,0],[0,1],[0,0],[1,0]]);
  assert.equal(fake.seen[1].temperature, 0);
  assert.equal(fake.seen[1].max_tokens, 800);
  assert.match(fake.seen[1].prompt, /Find: 買った物\nFields: 品物 \| 値段\nText:\nレシート/u);
});

void test('a word that is not in the text is dropped and counted, and a full answer is flagged', async () => {
  const eve = new EveInBrowser();
  eve.engine = fakeEngine('[["りんご","300円"]]').engine;
  assert.deepEqual(await eve.extract(receipt, '買った物', ['品物', '値段']), { rows: [{ values: ['りんご', ''], line: 'りんご 298円' }], missing: 1, full: false });
  eve.engine = fakeEngine(JSON.stringify(Array(12).fill(['牛乳', '210円']))).engine;
  const many = await eve.extract(receipt, '買った物', ['品物', '値段']);
  assert.deepEqual([many.rows.length, many.full], [1, true]);
});

void test('a text that does not fit is refused before writing, never cut short', async () => {
  const eve = new EveInBrowser(), fake = fakeEngine('[]', text => text.length > 100 ? 1300 : 700);
  eve.engine = fake.engine;
  await assert.rejects(eve.extract('長い文'.repeat(40), '物', ['品物']), /長すぎ/u);
  await assert.rejects(eve.extract('あ'.repeat(20_001), '物', ['品物']), /長すぎ/u);
  assert.equal(fake.seen.length, 0);
  await assert.rejects(eve.extract('  ', '物', ['品物']), /文章を入れて/u);
  await assert.rejects(eve.extract('りんご', ' ', ['品物']), /何を探すか/u);
  await assert.rejects(eve.extract('りんご', '物', []), /1〜6個/u);
  await assert.rejects(eve.extract('りんご', '物', Array(7).fill('列')), /1〜6個/u);
  eve.engine = fakeEngine('[["りんご"').engine;
  await assert.rejects(eve.extract('りんご', '物', ['品物']), /途中で切れ/u);
});

void test('without the extraction part, chat and design still work and extraction says why it cannot', async () => {
  const eve = new EveInBrowser(), fake = fakeEngine();
  eve.engine = fake.engine;
  eve.loaded = 1;
  await eve.design('Research tea.');
  await eve.talk([{role:'user',content:'Hello'}]);
  await assert.rejects(eve.extract(receipt, '買った物', ['品物']), /抜き出しの部品が、まだこの端末にありません/u);
  await assert.rejects(eve.runSkill('extract', 'test'), /抜き出しの部品/u);
  assert.deepEqual(fake.seen.map(options=>options.lora.map(item=>item.scale)),[[1],[0]]);
});

void test('a missing extraction file does not stop the rest of the download; a missing required part does', async context => {
  const make = (name, value) => { const data = new TextEncoder().encode(value); return { data, part: { name, url: '/' + name, bytes: data.length, digest: createHash('sha256').update(data).digest('hex') } }; };
  const design = make('design', 'design weights'), extraction = make('extract', 'extraction weights'), base = make('base', 'base weights');
  const served = new Map([design, base].map(item => [item.part.url, item.data]));
  const fetched = [];
  context.mock.method(globalThis, 'fetch', async url => { fetched.push(url); return served.has(url) ? new Response(served.get(url)) : new Response('not found', { status: 404 }); });
  const stores = new Map(), open = async digest => stores.get(digest) ?? stores.set(digest, modelStore()).get(digest);
  const parts = [design.part, extraction.part, base.part], progress = [];
  await downloadEveBrowserParts(parts, extraction.part, undefined, value => progress.push(value), open);
  assert.deepEqual(fetched, ['/design', '/extract', '/base']);
  assert.equal(await (await open(design.part.digest)).verified(), true);
  assert.equal(await (await open(base.part.digest)).verified(), true);
  assert.equal(await (await open(extraction.part.digest)).verified(), false);
  assert.equal(progress.at(-1), 1);
  served.delete('/base');
  stores.clear();
  await assert.rejects(downloadEveBrowserParts(parts, extraction.part, undefined, undefined, open), /受け取れませんでした/u);
});

void test('the staging script places only the fixed parts and never overwrites a different file', async context => {
  const { placeEveLocalParts } = await import('../scripts/stage-eve-local-runtime.mjs');
  const dir = await mkdtemp(join(tmpdir(), 'eve-parts-'));
  context.after(() => rm(dir, { recursive: true, force: true }));
  const from = join(dir, 'from'), out = join(dir, 'out'), data = Buffer.from('trained weights');
  const parts = [{ url: '/eve-local/a.gguf', bytes: data.length, digest: createHash('sha256').update(data).digest('hex') }];
  await mkdir(from);
  await writeFile(join(from, 'a.gguf'), 'other weights!!');
  await assert.rejects(placeEveLocalParts(from, out, parts), /does not match/u);
  await writeFile(join(from, 'a.gguf'), data);
  assert.deepEqual(await placeEveLocalParts(from, out, parts), ['a.gguf']);
  assert.deepEqual(await placeEveLocalParts(from, out, parts), ['a.gguf']);
  await writeFile(join(out, 'a.gguf'), 'something else');
  await assert.rejects(placeEveLocalParts(from, out, parts), /already there/u);
  assert.equal(await readFile(join(out, 'a.gguf'), 'utf8'), 'something else');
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
