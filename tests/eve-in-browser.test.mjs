import { createHash } from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import { downloadEveBrowserPart, EveInBrowser, eveBrowserDesign } from '../lib/eve-in-browser.ts';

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
