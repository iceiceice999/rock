import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, readlinkSync, rmSync, truncateSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { MODEL_SPARE_BYTES, createSha256, fetchNoahModel, modelFetchProblem } from '../lib/noah-model-fetch.mjs';
import { WLLAMA, WLLAMA_COMPAT, checkPackage } from '../toolkits/noah-llm-trial/build.mjs';
import { shareHandler, startModelShare } from '../toolkits/noah-llm-trial/share.mjs';

const body = randomBytes(100_003), chunkBytes = 10_000;
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const model = { digest: sha256(body), bytes: body.length };

/** 端末の置き場所の代わり。末尾でない所への書き込みは失敗する（store.mjs と同じ約束）。 */
function memoryStore(limit = Infinity) {
  let parts = [], mark, runs = 0;
  const size = () => parts.reduce((sum, part) => sum + part.length, 0);
  return {
    resets: 0,
    async size() { return size(); },
    async append(offset, bytes) {
      if (size() !== offset) throw new Error('offset');
      if (offset + bytes.length > limit) throw Object.assign(new Error('full'), { name: 'QuotaExceededError' });
      parts.push(bytes);
      if (offset === 0) mark = `run-${++runs}`;
    },
    async *chunks() { yield* parts; },
    async verified() { return mark === true; },
    async stamp() { return mark; },
    async markVerified(stamp, bytes) {
      const same = stamp !== undefined && mark === stamp && size() === bytes;
      if (same) mark = true;
      return same;
    },
    async reset() { parts = []; mark = undefined; this.resets++; },
    leaveOnlyMark() { parts = []; mark = true; },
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

void test('確かめている間に、別の画面が消した・取り直した時は、「確かめた」印を残さない', async () => {
  for (const refill of [false, true]) {
    const store = memoryStore(), bad = Buffer.from(body);
    bad[1] ^= 1;
    // hash の計算が終わり、印を書く直前に割り込む。
    const disturbed = { ...store, markVerified: async (...args) => {
      await store.reset();
      if (refill) await store.append(0, bad);
      return store.markVerified(...args);
    } };
    await assert.rejects(get(disturbed, source()), code('changed'));
    assert.equal(await store.verified(), false);
    if (refill) await assert.rejects(get(store, source()), code('digest'));
    await get(store, source());
    assert.ok(store.bytes().equals(body));
  }
});

void test('印だけが残った状態から始めても、違う中身は通らない', async () => {
  const bad = Buffer.from(body); bad[70_000] ^= 1;
  const store = memoryStore();
  store.leaveOnlyMark();
  const stop = new AbortController();
  // 全部届いた所で止め、hash を見る前に終わらせる。次の回が、古い印で近道しない事を見る。
  await assert.rejects(get(store, { ...source(bad), signal: stop.signal, onProgress: have => { if (have === model.bytes) stop.abort(); } }), { name: 'AbortError' });
  assert.equal(await store.size(), model.bytes);
  await assert.rejects(get(store, source(bad)), code('digest'));
  assert.equal(await store.verified(), false);
});

/** 決めた返し方をする、本物の配る元。 */
async function serve(t, handler) {
  const server = createServer(handler);
  await new Promise(done => { server.listen(0, '127.0.0.1', done); });
  t.after(() => { server.closeAllConnections(); server.close(); });
  return `http://127.0.0.1:${server.address().port}/`;
}
const ranged = (req, res) => {
  const [from, to] = req.headers.range.slice(6).split('-').map(Number);
  res.writeHead(206, { 'Content-Range': `bytes ${from}-${to}/${body.length}` });
  return body.subarray(from, to + 1);
};

void test('途中で黙った配る元は時間切れにして取り直す。少しずつでも届いていれば切らない', { timeout: 20_000 }, async t => {
  let asked = 0;
  const url = await serve(t, async (req, res) => {
    const part = ranged(req, res), first = ++asked;
    if (first === 1) { res.write(part.subarray(0, 100)); return; } // 続きを送らない。
    if (first === 2) for (let at = 0; at < 8_000; at += 1_000) { res.write(part.subarray(at, at + 1_000)); await new Promise(done => { setTimeout(done, 100); }); }
    res.end(first === 2 ? part.subarray(8_000) : part);
  });
  const store = memoryStore();
  await get(store, { url, stallMs: 500 }); // 2 回目は、全部で 800 ミリ秒かかる。
  assert.equal(asked, 12);
  assert.ok(store.bytes().equals(body));
});

void test('ずっと黙った配る元でも、待ち続けずに終わる。待っている間も止められる', { timeout: 20_000 }, async t => {
  const url = await serve(t, () => {});
  await assert.rejects(get(memoryStore(), { url, stallMs: 50 }), code('network'));
  await assert.rejects(get(memoryStore(), { url, signal: AbortSignal.timeout(50) }), { name: 'TimeoutError' });
});

void test('受け取る側が途中で切っても、配る側はモデルのファイルを閉じる', { skip: !existsSync('/proc/self/fd') && '開いたファイルの一覧（/proc）がある機械だけ' }, async t => {
  const directory = mkdtempSync(join(tmpdir(), 'noah-model-share-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const file = join(directory, 'blob'), bytes = 256 * 1024 * 1024;
  writeFileSync(file, ''); truncateSync(file, bytes);
  const opened = () => readdirSync('/proc/self/fd').filter(fd => { try { return readlinkSync(`/proc/self/fd/${fd}`) === file; } catch { return false; } }).length;
  const url = await serve(t, shareHandler('/r/', {}, file, { bytes }));
  const stop = new AbortController();
  const response = await fetch(`${url}r/model.gguf`, { headers: { Range: `bytes=0-${bytes - 1}` }, signal: stop.signal });
  await response.body.getReader().read();
  assert.equal(opened(), 1);
  stop.abort();
  for (let i = 0; i < 50 && opened(); i++) await new Promise(done => { setTimeout(done, 20); });
  assert.equal(opened(), 0);
});

// 本物の IndexedDB で確かめる。Chrome が無い機械では飛ばす。
const chrome = process.env.ROCK_TEST_CHROME || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync);
void test('携帯の中の置き場所（IndexedDB）も、同じ約束を守る', { skip: !chrome && 'ROCK_TEST_CHROME に Chrome の場所を指定する', timeout: 60_000 }, async t => {
  const { build } = await import('esbuild');
  const local = path => JSON.stringify(new URL(path, import.meta.url).pathname);
  const { outputFiles } = await build({ bundle: true, format: 'esm', write: false, stdin: { resolveDir: tmpdir(), contents: `
    import { browserModelStore as open, dropOtherModels } from ${local('../toolkits/noah-llm-trial/store.mjs')};
    import { fetchNoahModel } from ${local('../lib/noah-model-fetch.mjs')};
    const is = (got, want, name) => { if (JSON.stringify(got) !== JSON.stringify(want)) throw Error(name + ': ' + JSON.stringify(got)); };
    const fails = run => run().then(() => false, () => true);
    const part = n => new Uint8Array(n).fill(7);
    async function main() {
      const a = await open('a'), other = await open('a'), old = await open('old');
      await a.append(0, part(10)); await a.append(10, part(5));
      is(await other.size(), 15, '別の画面からも見える');
      is([await fails(() => a.append(10, part(5))), await fails(() => a.append(20, part(5))), await a.size()], [true, true, 15], '末尾のほかには書かない');
      const both = await Promise.allSettled([a.append(15, part(3)), other.append(15, part(4))]);
      is(both.map(r => r.status).sort(), ['fulfilled', 'rejected'], '同時に書くと片方だけ');
      const bytes = await a.size(), stamp = await a.stamp();
      is([await a.markVerified(stamp, bytes + 1), await a.verified()], [false, false], '大きさが違えば印を書かない');
      await other.reset();
      is([await a.markVerified(stamp, bytes), await a.markVerified(undefined, 0), await a.verified()], [false, false, false], '消された後は印を書かない');
      await a.append(0, part(bytes));
      is([await a.markVerified(stamp, bytes), await a.verified()], [false, false], '取り直した後は、前の番号で印を書かない');
      is([await a.markVerified(await a.stamp(), bytes), await a.verified()], [true, true], '同じ中身なら印を書く');
      await old.append(0, part(2)); await dropOtherModels('a');
      is([await old.size(), await a.size(), await a.verified()], [0, bytes, true], 'ほかの版だけを消す');
      const model = ${JSON.stringify(model)}, store = await open(model.digest);
      const get = () => fetchNoahModel({ model, url: '/model', store, chunkBytes: 10000 });
      is([await get(), await get(), (await store.blob()).size], [{ resumedFrom: 0 }, { resumedFrom: model.bytes }, model.bytes], '取り込み');
    }
    main().then(() => 'ok', error => error.stack).then(text => fetch('/done', { method: 'POST', body: text }));` } });
  let finish;
  const result = new Promise(done => { finish = done; });
  const url = await serve(t, async (req, res) => {
    if (req.url === '/model') { res.end(ranged(req, res)); return; }
    if (req.url === '/done') { let text = ''; for await (const piece of req) text += piece; res.end(); finish(text); return; }
    res.setHeader('Content-Type', req.url === '/app.js' ? 'text/javascript' : 'text/html; charset=utf-8');
    res.end(req.url === '/app.js' ? outputFiles[0].text : '<!doctype html><script type="module" src="/app.js"></script>');
  });
  const profile = mkdtempSync(join(tmpdir(), 'noah-model-chrome-'));
  const child = spawn(chrome, ['--headless=new', '--no-first-run', '--no-proxy-server', ...(process.getuid?.() === 0 ? ['--no-sandbox'] : []), `--user-data-dir=${profile}`, url], { stdio: 'ignore', detached: true });
  const closed = new Promise(done => { child.once('exit', done); child.once('error', done); });
  // Chrome の子の処理も一緒に止める。残ると、消している間に書き足して、片付けが失敗する。
  t.after(async () => { try { process.kill(-child.pid, 'SIGKILL'); } catch { child.kill('SIGKILL'); } await closed; rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); });
  assert.equal(await Promise.race([result, closed.then(() => 'Chrome が先に終わりました。')]), 'ok');
});
