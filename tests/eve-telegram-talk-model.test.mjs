import { readFile } from 'node:fs/promises';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EVE_BROWSER_BASE,
  EVE_TALK_MB,
  createEveTalkEngine,
  eveTalkReady,
  prepareEveTalk,
} from '../lib/eve-in-browser.ts';
import { NOAH_UNFILTERED_CONSENT } from '../lib/noah-model-catalog.mjs';

const CONSENT_KEY = 'eve-unfiltered-consent-v1';

function storage(value = null) {
  return {
    getItem(key) { return key === CONSENT_KEY ? value : null; },
    setItem() {},
    removeItem() {},
  };
}

function agreedStorage() {
  return storage(JSON.stringify({
    schema: 'eve-unfiltered-consent-record/1',
    notice: NOAH_UNFILTERED_CONSENT,
    base: EVE_BROWSER_BASE.digest,
    answer: 'agreed',
    adult: true,
    at: new Date(0).toISOString(),
  }));
}

function installStorage(value) {
  const previous = globalThis.localStorage;
  globalThis.localStorage = value;
  return () => {
    if (previous === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = previous;
  };
}

void test('相談専用の受け取りは土台だけの容量を表示する', () => {
  assert.equal(EVE_TALK_MB, Math.round(EVE_BROWSER_BASE.bytes / 1e6));
});

void test('相談専用の準備済み検査は通信を開始しない', async () => {
  const previousCaches = globalThis.caches;
  const previousFetch = globalThis.fetch;
  let fetched = 0;
  globalThis.caches = { open: async () => ({ match: async () => null }) };
  globalThis.fetch = async () => { fetched++; throw Error('fetch must not run'); };
  try {
    assert.equal(await eveTalkReady(), false);
    assert.equal(fetched, 0);
  } finally {
    if (previousCaches === undefined) delete globalThis.caches;
    else globalThis.caches = previousCaches;
    globalThis.fetch = previousFetch;
  }
});

void test('同意がなければ準備は通信も実行も始めない', async () => {
  const restoreStorage = installStorage(storage());
  const previousFetch = globalThis.fetch;
  let fetched = 0;
  globalThis.fetch = async () => { fetched++; throw Error('fetch must not run'); };
  try {
    await assert.rejects(prepareEveTalk(), error => error?.code === 'needs-consent');
    assert.equal(fetched, 0);
  } finally {
    globalThis.fetch = previousFetch;
    restoreStorage();
  }
});

void test('専用エンジンは開いていても同意なしの生成を拒む', async () => {
  const restoreStorage = installStorage(storage());
  const model = createEveTalkEngine();
  let generated = 0;
  model.engine = {
    async tokenize() { return [1]; },
    async *createChatCompletion() { generated++; yield { choices: [{ delta: { content: 'should not run' } }] }; },
    async exit() {},
  };
  try {
    await assert.rejects(model.talk([{ role: 'user', content: '質問' }]), error => error?.code === 'needs-consent');
    assert.equal(generated, 0);
  } finally {
    restoreStorage();
    await model.close();
  }
});

void test('同意済みの専用エンジンはLoRA指定なしで相談する', async () => {
  const restoreStorage = installStorage(agreedStorage());
  const model = createEveTalkEngine();
  let request;
  model.engine = {
    async tokenize() { return [1]; },
    async *createChatCompletion(options) { request = options; yield { choices: [{ delta: { content: '回答' } }] }; },
    async exit() {},
  };
  try {
    const result = await model.talk([{ role: 'user', content: '質問' }]);
    assert.equal(result.reply, '回答');
    assert.equal(request.lora, undefined);
  } finally {
    restoreStorage();
    await model.close();
  }
});

void test('準備専用経路はLoRA・Web選択・Service Worker設定を参照しない', async () => {
  const source = await readFile(new URL('../lib/eve-in-browser.ts', import.meta.url), 'utf8');
  const body = source.slice(source.indexOf('export async function prepareEveTalk'), source.indexOf('\n\nconst cut', source.indexOf('export async function prepareEveTalk')));
  assert.match(body, /EVE_BROWSER_BASE/u);
  assert.doesNotMatch(body, /EVE_BROWSER_SKILL|EVE_BROWSER_EXTRACTION_SKILL|ADAPTERS|persist|registerEveOffline|rememberEveBrowser/u);
  const readyStart = source.indexOf('export async function eveTalkReady');
  const readyBody = source.slice(readyStart, source.indexOf('\n\nexport async function downloadEveBrowserPart', readyStart));
  assert.match(readyBody, /ready\(EVE_BROWSER_BASE\)/u);
  assert.doesNotMatch(readyBody, /PARTS|EVE_BROWSER_SKILL|EVE_BROWSER_EXTRACTION_SKILL/u);
});
