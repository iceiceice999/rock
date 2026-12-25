import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { MODEL_SPARE_BYTES, createSha256, fetchNoahModel, modelFetchProblem } from '../lib/noah-model-fetch.mjs';
import { WLLAMA, WLLAMA_COMPAT, checkPackage } from '../toolkits/noah-llm-trial/build.mjs';
import { startModelShare } from '../toolkits/noah-llm-trial/share.mjs';

const body = randomBytes(100_003), chunkBytes = 10_000;
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const model = { digest: sha256(body), bytes: body.length };

/** 端末の置き場所の代わり。末尾でない所への書き込みは失敗する（store.mjs と同じ約束）。 */
function memoryStore(limit = Infinity) {
  let parts = [], done = false;
  const size = () => parts.reduce((sum, part) => sum + part.length, 0);
  return {
    resets: 0,
    async size() { return size(); },
    async append(offset, bytes) {
      if (size() !== offset) throw new Error('offset');
      if (offset + bytes.length > limit) throw Object.assign(new Error('full'), { name: 'QuotaExceededError' });
      parts.push(bytes);
    },
    async *chunks() { yield* parts; },
    async verified() { return done; },
    async markVerified() { done = true; },
    async reset() { parts = []; done = false; this.resets++; },
    bytes: () => Buffer.concat(parts),
  };
}
/** 配る元の代わり。asked に、頼まれた範囲を残す。 */
function source(data = body, before = async () => {}) {
  const asked = [];
  const fetcher = async (_url, { headers }) => {
    const [from, to] = headers.Range.slice(6).split('-').map(Number);
    asked.push(from);
    await before(asked.length);
    return new Response(data.subarray(from, to + 1), { status: 206, headers: { 'Content-Range': `bytes ${from}-${to}/${data.length}` } });
  };
  return { asked, fetcher };
}
const get = (store, options) => fetchNoahModel({ model, url: 'http://mac/model.gguf', store, chunkBytes, wait: async () => {}, ...options });
const code = expected => error => error.code === expected;

void test('SHA-256 は、どこで区切って足しても、node の計算と同じ', () => {
  for (const length of [0, 1, 55, 56, 63, 64, 65, 119, 128, 1_000]) {
    const data = randomBytes(length);
    for (const step of [1, 7, 64, 100]) {
      const sha = createSha256();
      for (let at = 0; at < length; at += step) sha.update(data.subarray(at, at + step));
      assert.equal(sha.hex(), sha256(data), `${length}/${step}`);
    }
  }
});

void test('受入 2: 途中で切れて、もう一度始めると、保存できた所の次から取る', async () => {
  const store = memoryStore();
  const broken = source(body, async count => { if (count > 3) throw new TypeError('network'); });
  await assert.rejects(get(store, broken), code('network'));
  assert.equal(await store.size(), 30_000);
  assert.equal(await store.verified(), false);
  const again = source();
  assert.deepEqual(await get(store, again), { resumedFrom: 30_000 });
  assert.equal(again.asked[0], 30_000);
  assert.ok(store.bytes().equals(body));
  assert.equal(await store.verified(), true);
});

void test('本人が止めた時も、続きから再開する。入った後は、もう取りに行かない', async () => {
  const store = memoryStore(), stop = new AbortController();
  await assert.rejects(get(store, { ...source(), signal: stop.signal, onProgress: have => { if (have === 50_000) stop.abort(); } }), { name: 'AbortError' });
  const again = source();
  await get(store, again);
  assert.equal(again.asked[0], 50_000);
  const third = source();
  await get(store, third);
  assert.deepEqual(third.asked, []);
});

void test('1 回だけの通信の失敗と短い返事は、同じ所から自分で取り直す', async () => {
  const store = memoryStore(), good = source();
  let count = 0;
  const fetcher = async (...args) => {
    const response = await good.fetcher(...args);
    if (++count === 2) return new Response('x', { status: 206, headers: response.headers });
    if (count === 4) return new Response('', { status: 503 });
    return response;
  };
  await get(store, { fetcher });
  assert.ok(store.bytes().equals(body));
});

void test('受入 3: 1 バイトでも台帳と違うモデルは、使わずに消す。古い版は残す', async () => {
  const bad = Buffer.from(body); bad[70_000] ^= 1;
  const store = memoryStore();
  let dropped = 0;
  await assert.rejects(get(store, { ...source(bad), dropOld: async () => { dropped++; } }), code('digest'));
  assert.deepEqual([await store.size(), await store.verified(), dropped], [0, false, 0]);
});

void test('大きさが違う物・範囲を無視して全部返す元・404 は、保存する前に断る', async () => {
  for (const fetcher of [source(body.subarray(0, 90_000)).fetcher, async () => new Response(body), async () => new Response('', { status: 404 })]) {
    const store = memoryStore();
    await assert.rejects(get(store, { fetcher }), code('source'));
    assert.equal(await store.size(), 0);
  }
});

void test('古い版は、新しい版の確かめが済んだ後にだけ消す。消せなくても新しい版は使える', async () => {
  const store = memoryStore(), seen = [];
  await get(store, { ...source(), dropOld: async () => { seen.push(await store.verified()); throw new Error('locked'); } });
  await get(store, { ...source(), dropOld: async () => { seen.push('again'); } });
  assert.deepEqual(seen, [true, 'again']);
});

void test('2 つの画面が同時に始めても、中身は混ざらず、片方だけが入れる', async () => {
  const store = memoryStore();
  const results = await Promise.allSettled([get(store, source()), get(store, source())]);
  assert.deepEqual(results.map(result => result.status).sort(), ['fulfilled', 'rejected']);
  assert.equal(results.find(result => result.status === 'rejected').reason.code, 'busy');
  assert.ok(store.bytes().equals(body));
  assert.equal(store.resets, 0);
});

void test('保存中に空きが無くなったら、その失敗を伝え、取れた所までは残す', async () => {
  const store = memoryStore(45_000);
  await assert.rejects(get(store, source()), { name: 'QuotaExceededError' });
  assert.equal(await store.size(), 40_000);
});

void test('Wi-Fi の時だけ: 携帯の回線では始めず、分からない時は本人に確かめ、設定を切れば取る', () => {
  const problem = options => modelFetchProblem({ model, freeBytes: 1e9, ...options })?.code;
  assert.equal(problem({ network: 'wifi' }), undefined);
  assert.equal(problem({ network: 'cellular', wifiConfirmed: true }), 'cellular');
  assert.equal(problem({}), 'confirm-wifi');
  assert.equal(problem({ wifiConfirmed: true }), undefined);
  assert.equal(problem({ network: 'cellular', wifiOnly: false }), undefined);
});

void test('取り込みの途中で携帯の回線に変わったら、次の分を取らずに止まり、続きから再開できる', async () => {
  const store = memoryStore(), first = source();
  let network = 'wifi';
  const guard = have => modelFetchProblem({ model, have, freeBytes: 1e9, network });
  await assert.rejects(get(store, { ...first, guard, onProgress: have => { if (have === 20_000) network = 'cellular'; } }), code('cellular'));
  assert.equal(first.asked.length, 2);
  network = 'wifi';
  assert.deepEqual(await get(store, { ...source(), guard }), { resumedFrom: 20_000 });
});

void test('空き: 足りない時は 1 バイトも取る前に知らせる。取れた分は、要る空きから引く', async () => {
  const problem = options => modelFetchProblem({ model, network: 'wifi', ...options });
  const need = model.bytes + MODEL_SPARE_BYTES;
  assert.equal(problem({ freeBytes: need }), null);
  assert.equal(problem({ freeBytes: need - 1 }).code, 'space');
  assert.match(problem({ freeBytes: need - 5_000_000 }).message, /あと 5 MB/);
  assert.equal(problem({ freeBytes: need - 1_000, have: 1_000 }), null);
  assert.equal(problem({ freeBytes: null }).code, 'confirm-space');
  assert.equal(problem({ freeBytes: null, spaceConfirmed: true }), null);
  assert.equal(problem({ freeBytes: 0, have: model.bytes }), null);
  const full = source();
  await assert.rejects(get(memoryStore(), { ...full, guard: have => problem({ have, freeBytes: 0 }) }), code('space'));
  assert.deepEqual(full.asked, []);
});

void test('同じ Wi-Fi で写す: 本物の通信で写せる。止めて始め直しても続きから。決めたファイルのほかは返さない', async t => {
  const directory = mkdtempSync(join(tmpdir(), 'noah-model-share-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  for (const name of ['index.html', 'app.js', 'wllama.wasm', 'wllama-compat.wasm']) writeFileSync(join(directory, name), name);
  const file = join(directory, 'blob');
  writeFileSync(file, body);
  const start = () => startModelShare({ ip: '127.0.0.1', directory, file, model });
  const store = memoryStore();
  let share = await start();
  t.after(() => share.stop());
  await assert.rejects(get(store, { url: `${share.url}model.gguf`, onProgress: have => { if (have === 40_000) share.stop(); } }), code('network'));
  share = await start();
  assert.deepEqual(await get(store, { url: `${share.url}model.gguf` }), { resumedFrom: 40_000 });
  assert.ok(store.bytes().equals(body));

  const page = await fetch(share.url);
  assert.equal(await page.text(), 'index.html');
  assert.match(page.headers.get('content-security-policy'), /default-src 'none'/);
  const root = new URL('/', share.url).href;
  for (const url of [root, `${root}model.gguf`, `${share.url}blob`, `${share.url}..%2fblob`, `${share.url}constructor`]) assert.equal((await fetch(url)).status, 404, url);
  assert.equal((await fetch(share.url, { method: 'POST' })).status, 404);
  for (const range of [undefined, 'bytes=5-2', `bytes=${body.length}-${body.length + 1}`, 'bytes=0-1,4-5'])
    assert.equal((await fetch(`${share.url}model.gguf`, { headers: range ? { Range: range } : {} })).status, 416, range);
});

void test('配る側も、台帳と合わないファイルと、家の外に出る住所では配らない', async t => {
  const directory = mkdtempSync(join(tmpdir(), 'noah-model-share-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const file = join(directory, 'blob'), bad = Buffer.from(body);
  bad[0] ^= 1;
  writeFileSync(file, bad);
  await assert.rejects(startModelShare({ ip: '127.0.0.1', directory, file, model }), /台帳/);
  await assert.rejects(startModelShare({ ip: '0.0.0.0', directory, file, model }), /配布できません/);
  assert.throws(() => checkPackage(Buffer.from('x'), WLLAMA), /版が一致しません/);
  assert.throws(() => checkPackage(Buffer.from('x'), WLLAMA_COMPAT), /版が一致しません/);
});
