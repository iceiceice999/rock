/**
 * 登録の 1 ボタン自動入力（「Appleで続ける」「Google で続ける」。指示書 160 の 4.14）と、
 * どこでも自動入力（task 157、PR #187）の役目の分け方を確かめる。
 * どこでも自動入力は Noah の外の入力欄のための物なので、Noah 自身の画面（avoado.si と、その下のホスト）では、
 * 拡張機能のページの側が動かず（manifest の exclude_matches）、裏で動く部分も候補を出さない・入れない・覚えない。
 * Noah の画面の欄は、保存した情報の再利用・「Appleで続ける」「Google で続ける」・ブラウザの自動入力で埋める。
 * 本物の Chrome での確かめは scripts/test-noah-identity-fill-autofill.mjs。
 */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { autofillNoahOwnOrigin } from '../lib/noah-autofill-plan.ts';
import { NOAH_PUBLIC_ORIGIN } from '../lib/noah-public-origin.ts';

const NOAH_HOST = new URL(NOAH_PUBLIC_ORIGIN).hostname;

void test('入力欄を読む拡張は Noah 自身の画面を外し、ロゴ操作だけが設定ページで動く', async () => {
  const manifest = JSON.parse(await readFile(new URL('../toolkits/noah-autofill-extension/manifest.json', import.meta.url), 'utf8'));
  const formScripts = manifest.content_scripts.filter(entry => entry.js.includes('content.js'));
  assert.equal(formScripts.length, 1);
  assert.ok(formScripts[0].matches.includes('https://*/*'), 'the form script still runs on other HTTPS pages');
  assert.deepEqual(formScripts[0].exclude_matches, [`https://*.${NOAH_HOST}/*`]);
  const bridge = manifest.content_scripts.find(entry => entry.js.includes('agent-power-bridge.js'));
  assert.ok(bridge, 'the logo bridge is registered');
  assert.deepEqual(bridge.js, ['agent-power-bridge.js']);
  assert.deepEqual(bridge.matches, [`https://${NOAH_HOST}/noah/preferences*`]);
});

void test('Noah 自身の画面かどうかは、avoado.si と、その下のホストだけで決める（似た名前のホストは含めない）', () => {
  for (const origin of ['https://avoado.si', 'https://avoado.si/noah/registration?agent=fixture-agent', 'https://columbia.avoado.si', 'https://AVOADO.SI', 'https://avoado.si.', 'http://avoado.si']) {
    assert.equal(autofillNoahOwnOrigin(origin), true, origin);
  }
  for (const origin of ['https://forms.example.test', 'https://avoado.si.example.test', 'https://notavoado.si', 'https://avoado.sia', 'http://localhost:5199', 'http://127.0.0.1:5199', 'app:com.example.shop', 'not a url', '']) {
    assert.equal(autofillNoahOwnOrigin(origin), false, origin);
  }
});

/** 拡張機能が使う chrome の API だけの作り物。保存先はメモリ。ページへの頼み（tabs.sendMessage）は届かない。 */
function fakeChrome() {
  const area = () => {
    const data = {};
    const list = (keys) => (keys == null ? Object.keys(data) : Array.isArray(keys) ? keys : [keys]);
    return {
      data,
      async get(keys) { return Object.fromEntries(list(keys).filter((key) => key in data).map((key) => [key, structuredClone(data[key])])); },
      async set(items) { for (const [key, value] of Object.entries(items)) data[key] = structuredClone(value); },
      async remove(keys) { for (const key of list(keys)) delete data[key]; },
    };
  };
  const listeners = [], openTabs = new Map(), sentToTabs = [];
  return {
    listeners, openTabs, sentToTabs,
    storage: { local: area(), session: area() },
    runtime: { id: 'noah-autofill-test', onMessage: { addListener: (listener) => listeners.push(listener) }, sendMessage: async () => null, openOptionsPage: async () => undefined },
    tabs: {
      query: async () => [],
      get: async (id) => openTabs.get(id),
      sendMessage: async (id, message) => {
        sentToTabs.push({ id, message });
        throw Error('Could not establish connection. Receiving end does not exist.');
      },
    },
    action: { setBadgeText: async () => undefined, setBadgeBackgroundColor: async () => undefined },
  };
}

void test('裏で動く部分: Noah 自身の画面から来た頼みには、候補を出さない・入れない・覚えない。ほかのページでは今までどおり', async () => {
  const fake = fakeChrome();
  globalThis.chrome = fake;
  const { fillTab } = await import('../toolkits/noah-autofill-extension/src/engine.ts');
  await import('../toolkits/noah-autofill-extension/src/background.ts');
  assert.equal(fake.listeners.length, 1);
  // ブラウザが付ける送り主（ページの一番上の画面）として、頼みを渡す。
  const ask = (message, url) => new Promise((resolve) => {
    const waits = fake.listeners[0](message, { id: fake.runtime.id, tab: { id: 1 }, url, frameId: 0 }, resolve);
    if (waits !== true) resolve(undefined);
  });
  const vault = { fullName: '試験 花子', email: 'hanako@example.test' };
  await fake.storage.local.set({ settings: {
    consented: true, enabled: true, learnBasic: true, inlineSuggest: true,
    globalAutofillConsent: true,
  }, vault });
  // Noah の Agent ごとの登録の「氏名」「メール」の欄と同じ形。
  const fields = [
    { tag: 'input', type: 'text', autocomplete: 'name', name: 'fullName', id: 'noah-registration-fullName', label: '氏名', lang: 'ja', visible: true, value: '' },
    { tag: 'input', type: 'email', autocomplete: 'email', name: 'contact', id: 'noah-registration-contact', label: 'メール', lang: 'ja', visible: true, value: '' },
  ];
  const typed = [{ ...fields[0], value: 'ノア 太郎' }, { ...fields[1], value: 'noah.taro@example.test' }];
  const noah = 'https://avoado.si/noah/registration?agent=fixture-agent', campus = 'https://columbia.avoado.si/noah/profile', outside = 'https://forms.example.test/signup';

  // ほかのページ: 今までどおり、候補を出せる。
  assert.deepEqual(await ask({ type: 'noah:state' }, outside), { active: true, inline: true, pageAutomatic: true });
  assert.equal((await ask({ type: 'noah:preview', fields }, outside)).show, true);

  // Noah 自身の画面: 何もしない。
  for (const url of [noah, campus]) {
    assert.deepEqual(await ask({ type: 'noah:state' }, url), { active: false, inline: false, pageAutomatic: false }, url);
    assert.equal(await ask({ type: 'noah:auto-fill', fields, focused: 0 }, url), undefined, url);
    assert.equal(await ask({ type: 'noah:page-fill', fields }, url), null, url);
    assert.deepEqual(await ask({ type: 'noah:preview', fields }, url), { show: false }, url);
    assert.equal(await ask({ type: 'noah:inline-fill', fields, tier: 'basic' }, url), null, url);
    assert.deepEqual(await ask({ type: 'noah:learn', fields: typed, touched: [0, 1], trigger: 'submit' }, url), { ok: true }, url);
    assert.deepEqual(await ask({ type: 'noah:learn', fields: typed, touched: [0, 1], trigger: 'leave' }, url), { ok: true }, url);
  }
  assert.deepEqual(fake.storage.local.data.vault, vault, 'nothing is saved from Noah pages');
  assert.equal(fake.storage.local.data.pending, undefined, 'nothing waits for confirmation from Noah pages');

  // 比べ: 同じ値をほかのページで送ると、覚える候補になる（覚える仕組みそのものは動いている）。
  await ask({ type: 'noah:learn', fields: typed, touched: [0, 1], trigger: 'submit' }, outside);
  const pending = fake.storage.local.data.pending ?? [];
  assert.ok(pending.length > 0 && pending.every((item) => item.host === 'forms.example.test'), JSON.stringify(pending));

  // ポップアップの「このページに入れる」: Noah の画面では、ページへ頼まずに「Noah の画面では使いません」の理由を返す。
  fake.openTabs.set(7, { id: 7, url: noah });
  assert.deepEqual(await fillTab(7, 'basic'), { ok: false, reason: 'noah' });
  assert.deepEqual(fake.sentToTabs, []);
  // ほかのページでは、今までどおりページへ頼む（この作り物ではページが答えないので「使えません」になる）。
  fake.openTabs.set(8, { id: 8, url: outside });
  assert.deepEqual(await fillTab(8, 'basic'), { ok: false, reason: 'unsupported' });
  assert.deepEqual(fake.sentToTabs.map(({ id, message }) => [id, message.type]), [[8, 'noah:collect']]);
});
