import test from 'node:test';
import assert from 'node:assert/strict';
import { screen } from './fixtures/noah/screen.mjs';
import { seedEveConsent } from './fixtures/eve-consent.mjs';
import { EVE_CONSENT_KEY, eveConsent, answerEveConsent } from '../lib/eve-unfiltered-consent.ts';
import { NOAH_UNFILTERED_NOTICE } from '../lib/noah-model-catalog.mjs';

const digest = 'a'.repeat(64);
const start = 'このタブで応答をオンにする';
const stop = 'このタブの応答をオフにする';

function render({ cached = false, agreed = false, prepare } = {}) {
  const events = [];
  let permission = agreed, endpoint;
  const web = {
    state: 'off',
    toggle() { assert.fail('must never change the Web default'); },
    retry() { assert.fail('must not start a full Web download'); },
    eve() {
      assert.equal(this.state, 'on');
      return { talk() { events.push('web talk'); } };
    },
  };
  const ui = screen({ modules: {
    '@/lib/eve-in-browser': {
      EVE_BROWSER_BASE: { digest }, EVE_TALK_MB: 528,
      eveTalkReady: async () => cached,
      prepareEveTalk: async options => {
        assert.equal(permission, true);
        events.push('prepare');
        await prepare?.(options);
        cached = true;
      },
      createEveTalkEngine: () => ({
        talk() { events.push('talk'); return { reply: '答え' }; },
        close() { events.push('close'); },
      }),
    },
    '@/lib/eve-unfiltered-consent': {
      EVE_CONSENT_KEY,
      eveConsent: () => permission ? { answer: 'agreed' } : null,
      answerEveConsent(base, next) { assert.equal(base, digest); permission = next; events.push(next ? 'accept' : 'decline'); },
    },
    '@/lib/eve-telegram-device-client': {
      createEveTelegramDeviceClient(options) {
        assert.equal(permission, true);
        assert.equal(cached, true);
        events.push('listen');
        endpoint = options;
        return { stop: () => events.push('stop') };
      },
    },
  } });
  const props = { ownerScope: 'owner-one', version: 'v1', inside: web };
  const page = ui.mount('components/eve-telegram-device.tsx', props);
  return { page, events, props, client: () => endpoint, withdraw: () => {
    permission = false;
    ui.dispatch(Object.assign(new Event('storage'), { key: EVE_CONSENT_KEY }));
  } };
}

void test('opening the panel never starts a download, and declining does not change Web or start polling', async () => {
  const { page, events } = render();
  await page.flush();
  assert.match(page.text(), /528 MB/);
  assert.deepEqual(events, []);
  await page.click(start);
  for (const line of NOAH_UNFILTERED_NOTICE) assert.ok(page.text().includes(line));
  assert.equal(page.nodes().filter(n => n.props['data-eye-lock'] === 'consent').length, 1);
  assert.deepEqual(events, []);
  await page.click('オフのまま');
  assert.deepEqual(events, ['decline']);
  assert.equal(page.find('button', start)[0].props['aria-checked'], false);
});

void test('Telegram prepares only the talk engine, leaves Web off and releases it on stop', async () => {
  const { page, events, client, props } = render();
  await page.flush();
  await page.click(start);
  await page.click('18歳以上です。同意して受け取る');
  assert.deepEqual(events, ['accept', 'prepare', 'listen']);
  assert.match(page.text(), /待機中.*\/local/);
  assert.equal(props.inside.state, 'off');
  await client().talk([], {});
  client().onStatus('generating');
  await page.flush();
  assert.match(page.text(), /回答を作っています/);
  client().onStatus('saved');
  await page.flush();
  assert.match(page.text(), /\/last/);
  await page.click(stop);
  assert.deepEqual(events.slice(-3).sort((a, b) => a.localeCompare(b)), ['close', 'stop', 'talk']);
  assert.equal(client().isReady(), false);
});

void test('cached consent is required even on a prepared device; storage change disables the session', async () => {
  const { page, events, client, withdraw } = render({ cached: true });
  await page.flush();
  await page.click(start);
  await page.click('18歳以上です。同意して使う');
  assert.deepEqual(events, ['accept', 'listen']);
  withdraw();
  await page.flush();
  assert.equal(client().isReady(), false);
  assert.equal(events.at(-1), 'stop');
  assert.equal(page.find('button', stop).length, 0);
});

void test('cached talk model is reused, Web mode can change without a new claim loop', async () => {
  const { page, events, client, props } = render({ cached: true, agreed: true });
  await page.flush();
  await page.click(start);
  await client().talk([], {});
  props.inside = { ...props.inside, state: 'on' };
  await page.flush();
  await client().talk([], {});
  assert.deepEqual(events, ['listen', 'talk', 'close', 'web talk']);
  client().onStatus('disconnected');
  await page.flush();
  assert.equal(events.at(-1), 'stop');
  assert.match(page.text(), /ページを更新/);
});

void test('interrupted downloads never start a receiver on late completion', async () => {
  let resolve, signal;
  const { page, events } = render({ agreed: true, prepare(options) {
    signal = options.signal;
    options.progress(0.45);
    return new Promise(done => { resolve = done; });
  } });
  await page.flush();
  await page.click(start);
  assert.match(page.text(), /45%/);
  await page.click('準備を中断');
  assert.ok(signal.aborted);
  resolve();
  await page.flush();
  assert.deepEqual(events, ['prepare']);
});

void test('space errors show recovery instructions without any fallback', async () => {
  const { page, events } = render({ agreed: true, prepare() { throw Object.assign(new Error('secret'), { name: 'QuotaExceededError' }); } });
  await page.flush();
  await page.click(start);
  assert.match(page.text(), /1GB/);
  assert.doesNotMatch(page.text(), /secret/);
  assert.deepEqual(events, ['prepare']);
});

void test('consent is scoped to the version of the notice and base, without any user identity', () => {
  const before = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  let value;
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: () => value, setItem(key, data) { assert.equal(key, EVE_CONSENT_KEY); value = data; },
  } });
  try {
    assert.equal(eveConsent(digest), null);
    for (const answer of ['agreed', 'declined']) {
      value = seedEveConsent(digest, answer);
      assert.equal(eveConsent(digest).answer, answer);
      assert.equal(eveConsent('b'.repeat(64)), null);
      for (const patch of [{ notice: 'expired' }, { at: '???' }, { schema: 'unknown' }, { adult: answer !== 'agreed' }]) {
        value = JSON.stringify({ ...JSON.parse(seedEveConsent(digest, answer)), ...patch });
        assert.equal(eveConsent(digest), null);
      }
    }
    answerEveConsent(digest, true);
    assert.deepEqual(Object.keys(JSON.parse(value)).sort((a, b) => a.localeCompare(b)), ['adult', 'answer', 'at', 'base', 'notice', 'schema']);
    value = null;
    assert.equal(eveConsent(digest), null);
  } finally {
    if (before) Object.defineProperty(globalThis, 'localStorage', before);
    else delete globalThis.localStorage;
  }
});
