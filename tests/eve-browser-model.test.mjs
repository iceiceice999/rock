import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { EVE_PUBLIC_MODEL, parseEveBrowserModelInfo, readEveBrowserModel, importEveBrowserModel } from '../lib/eve-browser-model.ts';
import { restoreEveLocalWork } from '../lib/eve-local-saved.ts';

const info = (over = {}) => ({ schema: 1, name: 'Eve-0.8B-Q4_K_M.gguf', digest: 'a'.repeat(64), bytes: 528000000, importedAt: 1798500000000, ...over });
const plan = () => ({ name: 'Draft', summary: 'Use the supplied facts.', input: 'The supplied facts', outcome: 'A short draft', acceptance: 'contains "READY"',
  steps: [{ agentId: null, role: 'Draft', output: 'contains "READY"' }] });
const work = (over = {}) => ({ prompt: 'Write a draft only.', reply: { reply: 'Here is the proposed work.', plan: plan() }, run: null, ...over });

function withStorage(getItem, action) {
  const before = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem, setItem: () => { throw Error('unexpected write'); } } });
  try { return action(); }
  finally { if (before) Object.defineProperty(globalThis, 'localStorage', before); else delete globalThis.localStorage; }
}

// Exercise the production downloader and SHA-256 with a controlled IndexedDB seam.
// A corrupt complete cache is represented without allocating the 533 MB artifact.
const storeKey = Symbol.for('eve-public-download-test-store');
let downloadModule;
async function withDownloadStore(store, fetcher, action, getItem = () => null) {
  if (!downloadModule) {
    const root = fileURLToPath(new URL('../', import.meta.url));
    const built = await build({ absWorkingDir: root, stdin: {
      contents: 'export { downloadPublicEveModel, readVerifiedEveBrowserModel } from "./lib/eve-browser-model.ts";', resolveDir: root, loader: 'ts',
    }, bundle: true, platform: 'node', format: 'esm', write: false, logLevel: 'silent', plugins: [{
      name: 'model-store-seam', setup(builder) {
        builder.onResolve({ filter: /noah-llm-trial\/store\.mjs$/ }, () => ({ path: 'model-store', namespace: 'test-store' }));
        builder.onLoad({ filter: /.*/, namespace: 'test-store' }, () => ({ contents:
          'export const browserModelStore = async digest => globalThis[Symbol.for("eve-public-download-test-store")](digest);', loader: 'js' }));
      },
    }] });
    downloadModule = await import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString('base64')}`);
  }
  const names = ['navigator', 'fetch', 'localStorage'];
  const before = new Map(names.map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
  const priorStore = Object.getOwnPropertyDescriptor(globalThis, storeKey);
  const writes = [];
  Object.defineProperties(globalThis, {
    navigator: { configurable: true, value: {} },
    fetch: { configurable: true, value: fetcher },
    localStorage: { configurable: true, value: { getItem, setItem: (...entry) => writes.push(entry) } },
    [storeKey]: { configurable: true, value: digest => { assert.equal(digest, EVE_PUBLIC_MODEL.digest); return store; } },
  });
  try { await action(downloadModule.downloadPublicEveModel, writes, downloadModule.readVerifiedEveBrowserModel); }
  finally {
    for (const [name, descriptor] of before) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor); else delete globalThis[name];
    }
    if (priorStore) Object.defineProperty(globalThis, storeKey, priorStore); else delete globalThis[storeKey];
  }
}

void test('startup selects only persisted model bytes with a verification marker, without hashing or fetching', async () => {
  const saved = info({ digest: EVE_PUBLIC_MODEL.digest, bytes: EVE_PUBLIC_MODEL.bytes });
  const store = { size: async () => saved.bytes, verified: async () => true,
    chunks: () => assert.fail('startup must not reread the full model'), reset: () => assert.fail('startup must not mutate the model'),
  };
  await withDownloadStore(store, () => assert.fail('startup must remain offline'), async (_download, writes, probe) => {
    assert.deepEqual(await probe(), saved);
    assert.deepEqual(writes, []);
  }, () => JSON.stringify(saved));
});

void test('missing, incomplete, unverified or inaccessible cached bytes leave stale model metadata unselected', async () => {
  const saved = info({ digest: EVE_PUBLIC_MODEL.digest, bytes: EVE_PUBLIC_MODEL.bytes });
  for (const state of [{ bytes: 0, verified: false }, { bytes: saved.bytes - 1, verified: true },
    { bytes: saved.bytes + 1, verified: true }, { bytes: saved.bytes, verified: false }, { error: new Error('IndexedDB unavailable') }]) {
    const store = { size: async () => { if (state.error) throw state.error; return state.bytes; },
      verified: async () => state.verified,
      chunks: () => assert.fail('startup must not hash bytes'), reset: () => assert.fail('startup must not delete bytes'),
    };
    await withDownloadStore(store, () => assert.fail('startup must not fetch a replacement'), async (_download, writes, probe) => {
      assert.equal(await probe(), null);
      assert.deepEqual(writes, [], 'a fresh public download remains an explicit user action');
    }, () => JSON.stringify(saved));
  }
});

void test('a pending startup probe cannot restore an older cross-tab model selection', async () => {
  const saved = info({ digest: EVE_PUBLIC_MODEL.digest, bytes: EVE_PUBLIC_MODEL.bytes });
  let current = saved;
  const store = { size: async () => { current = info({ importedAt: saved.importedAt + 1 }); return saved.bytes; }, verified: async () => true };
  await withDownloadStore(store, () => assert.fail('startup must not fetch'), async (_download, writes, probe) => {
    assert.equal(await probe(), null);
    assert.deepEqual(writes, []);
  }, () => JSON.stringify(current));
});

void test('a complete unverified download rehashes persisted bytes without an EOF Range request', async () => {
  let fetched = 0, read = 0, reset = 0;
  const store = { size: async () => EVE_PUBLIC_MODEL.bytes, verified: async () => false,
    stamp: async () => 'interrupted-before-verification',
    async *chunks() { read++; yield new TextEncoder().encode('corrupt persisted bytes'); },
    reset: async () => { reset++; }, markVerified: () => assert.fail('corrupt bytes cannot be marked verified'),
  };
  await withDownloadStore(store, async () => { fetched++; return new Response(null, { status: 416 }); }, async (download, writes) => {
    await assert.rejects(download(), /did not pass its integrity check/);
    assert.equal(fetched, 0, 'complete persisted bytes must never request bytes=<size>-');
    assert.equal(read, 1, 'unverified persisted bytes must still be hashed');
    assert.equal(reset, 1, 'a failed digest must clear the corrupt cache');
    assert.deepEqual(writes, [], 'corrupt bytes cannot become selectable model metadata');
  });
});

void test('an incomplete public model resumes the missing byte range before integrity verification', async () => {
  const offset = EVE_PUBLIC_MODEL.bytes - 4, tail = new Uint8Array([1, 2, 3, 4]);
  const appended = [], requests = [];
  const store = { size: async () => offset, stamp: async () => 'partial',
    append: async (at, bytes) => appended.push({ at, bytes: Array.from(bytes) }),
    async *chunks() { yield tail; }, reset: async () => {},
    markVerified: () => assert.fail('corrupt bytes cannot be marked verified'),
  };
  await withDownloadStore(store, async (url, options) => {
    requests.push({ url, range: options.headers.Range });
    return new Response(tail, { status: 206, headers: { 'content-range': `bytes ${offset}-${EVE_PUBLIC_MODEL.bytes - 1}/${EVE_PUBLIC_MODEL.bytes}` } });
  }, async (download, writes) => {
    await assert.rejects(download(), /did not pass its integrity check/);
    assert.deepEqual(requests, [{ url: EVE_PUBLIC_MODEL.url, range: `bytes=${offset}-` }]);
    assert.deepEqual(appended, [{ at: offset, bytes: Array.from(tail) }]);
    assert.deepEqual(writes, []);
  });
});

void test('model metadata returns only a bounded canonical record', () => {
  assert.deepEqual(parseEveBrowserModelInfo(info({ extra: 'do not retain', unsafe: { status: 'accepted' } })), info());
  for (const value of [null, [], true, {}, info({ schema: 2 }), info({ digest: ['a'.repeat(64)] }), info({ digest: 'A'.repeat(64) }),
    info({ name: '' }), info({ name: '   ' }), info({ name: 'x'.repeat(201) }), info({ bytes: 9.5 }), info({ bytes: 8 }),
    info({ bytes: 900 * 1024 * 1024 + 1 }), info({ importedAt: null }), info({ importedAt: -1 }), info({ importedAt: 'today' })]) {
    assert.equal(parseEveBrowserModelInfo(value), null);
  }
});

void test('corrupt or inaccessible local metadata does not crash startup', () => {
  for (const text of ['{', 'null', '[]', JSON.stringify(info({ digest: null }))]) {
    assert.equal(withStorage(() => text, readEveBrowserModel), null);
  }
  assert.equal(withStorage(() => { throw Error('storage disabled'); }, readEveBrowserModel), null);
  assert.deepEqual(withStorage(() => JSON.stringify(info()), readEveBrowserModel), info());
});

void test('invalid GGUF files and mismatched manifests are rejected before IndexedDB import', async () => {
  await assert.rejects(importEveBrowserModel({ name: 'huge.gguf', size: 900 * 1024 * 1024 + 1 }), /900 MiB/);
  await assert.rejects(importEveBrowserModel(new File(['GGUF00000000'], 'wrong.bin')), /GGUF/);
  await assert.rejects(importEveBrowserModel(new File(['nope00000000'], 'bad.gguf')), /Invalid GGUF header/);
  await assert.rejects(importEveBrowserModel(new File(['GGUF00000000'], 'fake.gguf'), { expectedDigest: '0'.repeat(64) }), /SHA-256/);
  const controller = new AbortController(); controller.abort();
  await assert.rejects(importEveBrowserModel(new File(['GGUF00000000'], 'fake.gguf'), { signal: controller.signal }), { name: 'AbortError' });
});

void test('saved work strips unrelated fields and validates both English and Chinese plans', () => {
  assert.deepEqual(restoreEveLocalWork(work({ injected: { execute: true } })), work());
  const chinese = work({ prompt: '只写草稿，不要发送。', reply: { reply: '这是建议的计划。', plan: { ...plan(), name: '草稿', acceptance: '包含“确认”，最多20字。' } } });
  assert.deepEqual(restoreEveLocalWork(chinese), chinese);
  for (const value of [null, [], {}, work({ prompt: 2 }), work({ prompt: 'x'.repeat(6001) })]) assert.equal(restoreEveLocalWork(value), null);
});

void test('malformed persisted reply and run cannot crash plan or result rendering', () => {
  for (const reply of [{}, { reply: 'ok', plan: {} }, { reply: 'ok', plan: { ...plan(), steps: 'not an array' } },
    { reply: 'ok', plan: { ...plan(), steps: [null] } }, { reply: 'ok', plan: { ...plan(), steps: [{ agentId: 'unbound', role: 'Send', output: 'Sent' }] } }]) {
    assert.deepEqual(restoreEveLocalWork(work({ reply, run: { steps: null } })), { prompt: 'Write a draft only.', reply: null, run: null });
  }
  for (const run of [{}, { schema: 'eve-local-run/1', id: 'run', output: '', steps: 'x' },
    { schema: 'eve-local-run/1', id: 'run', output: '', steps: [null] },
    { schema: 'eve-local-run/1', id: 'run', output: '', steps: [{ index: 0, output: 1 }] },
    { schema: 'eve-local-run/1', id: 'run', output: '', steps: [{ index: 0, output: 'x'.repeat(12001) }] }]) {
    assert.equal(restoreEveLocalWork(work({ run })).run, null);
  }
});

void test('a forged accepted receipt restores only unverified text, never acceptance or execution authority', () => {
  const source = work({ run: { schema: 'eve-local-run/1', id: 'saved', status: 'accepted', output: 'READY',
    verdict: { verdict: 'pass', authority: 'advisory-only' }, reason: 'passed',
    steps: [{ index: 0, status: 'accepted', output: 'READY', attempts: 20, engine: { model: 'remote' },
      operationId: 'old', receipt: { status: 'succeeded' }, verdict: { verdict: 'pass' } }] } });
  const restored = restoreEveLocalWork(source);
  assert.equal(restored.run.status, 'needs-review'); assert.equal(restored.run.verdict, null);
  assert.equal(restored.run.output, 'READY'); assert.equal(restored.run.steps[0].status, 'unverified');
  assert.equal(restored.run.steps[0].engine, null); assert.equal(restored.run.steps[0].receipt, null);
  assert.equal(restored.run.steps[0].operationId, null); assert.equal(restored.run.steps[0].attempts, 0);
});

void test('an interrupted cached run preserves partial text and leaves future steps pending', () => {
  const source = work({ reply: { reply: 'Review this plan.', plan: { ...plan(), steps: [...plan().steps, { agentId: null, role: 'Review', output: 'contains "DONE"' }] } },
    run: { schema: 'eve-local-run/1', id: 'partial', status: 'running', output: '', steps: [{ index: 0, output: 'partial' }, { index: 1, output: null }] } });
  const restored = restoreEveLocalWork(source);
  assert.deepEqual(restored.run.steps.map(step => step.status), ['unverified', 'pending']);
  assert.equal(restored.run.status, 'needs-review');
});
