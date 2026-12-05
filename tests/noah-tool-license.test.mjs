// 小さな道具の「売る設定」と「有料の鍵」。仕様: docs/services/eve-small-tools.md の 9 章。
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  noahToolClaimLicense, noahToolLicenseKey, noahToolParseKey, noahToolPublicConfig, noahToolSalesConfig, noahToolVerifyLicense,
} from '../lib/noah-tool-license.ts';

// 試験だけで使う、作り物の文字（本物の秘密ではない）。言葉だけにして、秘密の検査が候補にしない形にする。
const SECRET = 'test-license-signing-secret-that-is-long-enough';
const ENV = {
  SMALL_TOOLS_CHECKOUT_URL: 'https://buy.stripe.com/test_abc', SMALL_TOOLS_PRICE_JA: '月 300 円（税込）', SMALL_TOOLS_PRICE_EN: 'US$2 per month',
  SMALL_TOOLS_STRIPE_KEY: 'rk_test_dummy', SMALL_TOOLS_STRIPE_PRICES: 'price_tools0001, price_esim00001', SMALL_TOOLS_LICENSE_SECRET: SECRET,
  SMALL_TOOLS_SELLER_NAME: '試験の販売者', SMALL_TOOLS_SELLER_CONTACT_URL: 'mailto:seller@example.com', SMALL_TOOLS_SELLER_NOTICE: '特定商取引法にもとづく表示（試験）',
};
const NOW = Date.UTC(2026, 11, 4);
const END = Math.floor(NOW / 1000) + 20 * 86_400;
const subscription = (over = {}) => ({ id: 'sub_TestSubscription01', status: 'active', current_period_end: END, items: { data: [{ price: { id: 'price_tools0001' } }] }, ...over });
/** Stripe の代わり。path ごとの答えを返し、呼ばれた URL を記録する。 */
function stripe(replies) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url: String(url), auth: init.headers.Authorization });
    const path = new URL(url).pathname;
    const reply = replies[path];
    if (!reply) return new Response('{}', { status: 404 });
    if (reply instanceof Error) throw reply;
    if (typeof reply.http === 'number') return new Response('{}', { status: reply.http });
    return Response.json(reply);
  };
  return { fetchImpl, calls };
}

void test('sales config is on only when every value is set, and never leaks what is missing', () => {
  const on = noahToolSalesConfig(ENV, 'https://example.test/');
  assert.equal(on.selling, true);
  assert.deepEqual(on.license, { checkoutUrl: ENV.SMALL_TOOLS_CHECKOUT_URL, verifyUrl: 'https://example.test/api/tools/license' });
  assert.deepEqual(on.priceLabel, { ja: '月 300 円（税込）', en: 'US$2 per month' });
  assert.equal(on.seller.name, '試験の販売者');
  assert.ok(!JSON.stringify(on).includes(SECRET) && !JSON.stringify(on).includes('rk_test_dummy'), 'secrets must not be in the public config');
  for (const name of Object.keys(ENV)) {
    const off = noahToolSalesConfig({ ...ENV, [name]: '' }, 'https://example.test');
    assert.equal(off.selling, false, name);
    assert.deepEqual(off.missing, [name]);
    assert.deepEqual(noahToolPublicConfig({ ...ENV, [name]: '' }, 'https://example.test'), { selling: false });
  }
  // 形の違う値は、無い物として扱う。
  assert.deepEqual(noahToolSalesConfig({ ...ENV, SMALL_TOOLS_CHECKOUT_URL: 'http://buy.example/' }, 'https://e.test').missing, ['SMALL_TOOLS_CHECKOUT_URL']);
  assert.deepEqual(noahToolSalesConfig({ ...ENV, SMALL_TOOLS_STRIPE_PRICES: 'tools, prod_x' }, 'https://e.test').missing, ['SMALL_TOOLS_STRIPE_PRICES']);
  assert.deepEqual(noahToolSalesConfig({ ...ENV, SMALL_TOOLS_LICENSE_SECRET: 'short' }, 'https://e.test').missing, ['SMALL_TOOLS_LICENSE_SECRET']);
  assert.deepEqual(noahToolSalesConfig({ ...ENV, SMALL_TOOLS_SELLER_CONTACT_URL: 'javascript:alert(1)' }, 'https://e.test').missing, ['SMALL_TOOLS_SELLER_CONTACT_URL']);
  assert.deepEqual(noahToolSalesConfig({}, 'https://e.test').missing.length, 9);
});

void test('a key is the subscription id plus a signature; any change breaks it', async () => {
  const key = await noahToolLicenseKey('sub_TestSubscription01', SECRET);
  assert.match(key, /^NT1-TestSubscription01-[0-9a-f]{32}$/);
  assert.match(key, /^[A-Za-z0-9-]{8,128}$/, 'must fit the format the tools accept');
  assert.equal(await noahToolParseKey(key, SECRET), 'sub_TestSubscription01');
  assert.equal(await noahToolParseKey(`  ${key}\n`, SECRET), 'sub_TestSubscription01');
  assert.equal(await noahToolParseKey(key, `${SECRET}x`), null);
  assert.equal(await noahToolParseKey(key.replace('TestSubscription01', 'TestSubscription02'), SECRET), null);
  assert.equal(await noahToolParseKey(`${key.slice(0, -1)}${key.endsWith('0') ? '1' : '0'}`, SECRET), null);
  assert.equal(await noahToolParseKey('TEST-KEY-12345', SECRET), null);
  await assert.rejects(noahToolLicenseKey('cus_notASubscription', SECRET));
  await assert.rejects(noahToolLicenseKey('sub_TestSubscription01', 'short'));
});

void test('verify: forged keys never reach Stripe; live subscriptions pass; cancelled or other products fail', async () => {
  const key = await noahToolLicenseKey('sub_TestSubscription01', SECRET);
  const path = '/v1/subscriptions/sub_TestSubscription01';

  let s = stripe({ [path]: subscription() });
  let reply = await noahToolVerifyLicense({ product: 'text-count', key, env: ENV, fetchImpl: s.fetchImpl, now: NOW });
  assert.deepEqual(reply, { status: 200, body: { valid: true, until: END * 1000 } });
  assert.equal(s.calls.length, 1);
  assert.equal(s.calls[0].url, `https://api.stripe.com${path}`);
  assert.equal(s.calls[0].auth, 'Bearer rk_test_dummy');

  s = stripe({ [path]: subscription() });
  reply = await noahToolVerifyLicense({ product: 'text-count', key: 'NT1-TestSubscription01-00000000000000000000000000000000', env: ENV, fetchImpl: s.fetchImpl, now: NOW });
  assert.deepEqual(reply, { status: 200, body: { valid: false, reason: 'invalid' } });
  assert.equal(s.calls.length, 0, 'a forged key must not cause a Stripe call');

  for (const [label, sub] of [
    ['cancelled', subscription({ status: 'canceled' })], ['unpaid', subscription({ status: 'past_due' })],
    ['another product', subscription({ items: { data: [{ price: { id: 'price_somethingElse' } }] } })],
  ]) {
    reply = await noahToolVerifyLicense({ product: 'text-count', key, env: ENV, fetchImpl: stripe({ [path]: sub }).fetchImpl, now: NOW });
    assert.deepEqual(reply, { status: 200, body: { valid: false, reason: 'invalid' } }, label);
  }
  // 2 つ目の価格（例: 月額の利用者）でも有料になる。期限が item の側にある新しい形も読む。
  reply = await noahToolVerifyLicense({ product: 'text-tools', key, env: ENV, now: NOW, fetchImpl: stripe({ [path]: { status: 'trialing', items: { data: [{ price: { id: 'price_esim00001' }, current_period_end: END + 5 }] } } }).fetchImpl });
  assert.deepEqual(reply, { status: 200, body: { valid: true, until: (END + 5) * 1000 } });
  // 期限が読めない時は、1 日だけ信じる。
  reply = await noahToolVerifyLicense({ product: 'text-tools', key, env: ENV, now: NOW, fetchImpl: stripe({ [path]: subscription({ current_period_end: undefined }) }).fetchImpl });
  assert.deepEqual(reply, { status: 200, body: { valid: true, until: NOW + 86_400_000 } });

  assert.deepEqual(await noahToolVerifyLicense({ product: 'text-count', key, env: ENV, now: NOW, fetchImpl: stripe({}).fetchImpl }), { status: 200, body: { valid: false, reason: 'invalid' } }, 'unknown subscription');
  assert.deepEqual(await noahToolVerifyLicense({ product: 'text-count', key, env: ENV, now: NOW, fetchImpl: stripe({ [path]: { http: 500 } }).fetchImpl }), { status: 503, body: { valid: false, reason: 'server' } });
  assert.deepEqual(await noahToolVerifyLicense({ product: 'text-count', key, env: ENV, now: NOW, fetchImpl: stripe({ [path]: new Error('offline') }).fetchImpl }), { status: 503, body: { valid: false, reason: 'server' } });
  assert.deepEqual(await noahToolVerifyLicense({ product: 'text-count', key, env: { ...ENV, SMALL_TOOLS_STRIPE_KEY: '' }, now: NOW }), { status: 503, body: { valid: false, reason: 'not-connected' } });
  for (const bad of [{ product: 'Text Count', key }, { product: '../x', key }, { product: 'text-count', key: 5 }, { product: 'text-count', key: 'x'.repeat(129) }, { key }]) {
    assert.deepEqual(await noahToolVerifyLicense({ ...bad, env: ENV, now: NOW, fetchImpl: stripe({}).fetchImpl }), { status: 400, body: { valid: false, reason: 'format' } });
  }
});

void test('claim: a completed subscription checkout returns a key that verifies; anything else does not', async () => {
  const session = '/v1/checkout/sessions/cs_test_Session0001';
  const sub = '/v1/subscriptions/sub_TestSubscription01';
  const done = { status: 'complete', mode: 'subscription', subscription: 'sub_TestSubscription01' };

  let s = stripe({ [session]: done, [sub]: subscription() });
  const reply = await noahToolClaimLicense({ sessionId: 'cs_test_Session0001', env: ENV, fetchImpl: s.fetchImpl, now: NOW });
  assert.equal(reply.status, 200);
  assert.equal(reply.body.until, END * 1000);
  assert.equal(await noahToolParseKey(reply.body.key, SECRET), 'sub_TestSubscription01');
  assert.deepEqual(s.calls.map((call) => new URL(call.url).pathname), [session, sub]);
  assert.equal((await noahToolVerifyLicense({ product: 'copy-link', key: reply.body.key, env: ENV, fetchImpl: stripe({ [sub]: subscription() }).fetchImpl, now: NOW })).body.valid, true);

  // 展開された形（subscription が物）も読む。
  s = stripe({ [session]: { ...done, subscription: { id: 'sub_TestSubscription01' } }, [sub]: subscription() });
  assert.ok((await noahToolClaimLicense({ sessionId: 'cs_test_Session0001', env: ENV, fetchImpl: s.fetchImpl, now: NOW })).body.key);

  for (const [label, replies] of [
    ['still open', { [session]: { ...done, status: 'open' }, [sub]: subscription() }],
    ['one-off payment', { [session]: { ...done, mode: 'payment', subscription: null }, [sub]: subscription() }],
    ['other product', { [session]: done, [sub]: subscription({ items: { data: [{ price: { id: 'price_somethingElse' } }] } }) }],
    ['unknown session', {}],
  ]) {
    assert.deepEqual(await noahToolClaimLicense({ sessionId: 'cs_test_Session0001', env: ENV, fetchImpl: stripe(replies).fetchImpl, now: NOW }), { status: 200, body: { reason: 'not-paid' } }, label);
  }
  for (const bad of [null, '', 'cs_test_', 'sub_TestSubscription01', 'cs_test_abc/../../v1/customers']) {
    const guard = stripe({});
    assert.deepEqual(await noahToolClaimLicense({ sessionId: bad, env: ENV, fetchImpl: guard.fetchImpl, now: NOW }), { status: 400, body: { reason: 'format' } });
    assert.equal(guard.calls.length, 0);
  }
  assert.deepEqual(await noahToolClaimLicense({ sessionId: 'cs_test_Session0001', env: {}, now: NOW }), { status: 503, body: { reason: 'not-connected' } });
  assert.deepEqual(await noahToolClaimLicense({ sessionId: 'cs_test_Session0001', env: ENV, now: NOW, fetchImpl: stripe({ [session]: { http: 500 } }).fetchImpl }), { status: 503, body: { reason: 'server' } });
});

void test('missing or malformed license inputs return 400 even when sales are not configured', async () => {
  const { calls, fetchImpl } = stripe({});
  const env = {};
  for (const sessionId of [null, 'bad-session']) {
    assert.deepEqual(await noahToolClaimLicense({ sessionId, env, fetchImpl }), { status: 400, body: { reason: 'format' } });
  }
  assert.deepEqual(await noahToolVerifyLicense({ product: 'text-count', key: undefined, env, fetchImpl }), { status: 400, body: { valid: false, reason: 'format' } });
  assert.equal(calls.length, 0);
});
