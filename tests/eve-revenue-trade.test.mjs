import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { tradeGateway, tradeHash } from '../lib/eve-revenue-gateway.ts';
import { cloudCopyPrice, eligibleCopy, orderSummary, tradeTick } from '../lib/eve-revenue-trade.ts';
import { ownerScopeFor } from '../lib/owner-intent.ts';
import { PROFILE_CONSENT_VERSION } from '../lib/noah-profile-contract.ts';
import { quote } from '../scripts/eve-revenue-plan.mjs';
import { servicePlan } from '../scripts/eve-revenue-scheme.mjs';

const start = Date.parse('2026-12-18T09:00:00+09:00');
const listing = {
  requestId: '123', url: 'https://coconala.com/requests/123', title: '商品名とキャッチコピー',
  category: 'ネーミング', open: true, orderRate: 50, applicants: 4,
  budgetText: '5000 円 〜 1万 円', closesText: '2026年12月24日', deliveryText: '', remarks: [],
  brief: '商品1点のネーミングとキャッチコピー。生成AI使用可。',
};
const output = [
  '商品名案A　片手ノート', '商品名案B　朝の青', 'キャッチコピー　片手でひらく朝のノート。',
  '選定理由　機能を伝えるならA。表紙を印象づけるならB。', '確認事項　表紙の色を確認する。',
].join('\n');
async function setup() {
  let time = start, rev = 1, runs = 0;
  const signed = {}, providers = {};
  const profile = { revision: 1, reuseEnabled: true, fields: { skills: '執筆', phone: 'private-phone' },
    consents: [{ version: PROFILE_CONSENT_VERSION, action: 'save' }] };
  const ownerScope = await ownerScopeFor('operator');
  for (const name of ['market', 'broker', 'jev', 'wallet']) {
    const pair = generateKeyPairSync('ed25519');
    signed[name] = pair.privateKey;
    providers[name] = { origin: 'https://' + name + '.example', token: crypto.randomUUID(),
      key: Buffer.from(pair.publicKey.export({ format: 'jwk' }).x, 'base64url').toString('base64') };
  }
  const config = { seller: '1234', ownerScope, providers };
  const expires = start + 86400000;
  const grant = { allowed: true, unattended: true, cloud: true, expires,
    ownerApproved: true, platformPermitted: true, reviewPolicy: 'copy-review/1' };
  const responses = {
    next: { listing: '123' }, permission: { cloudApply: true, cloudDeliver: true, exclusiveCloud: true,
      identityVerified: true, bankRegistered: true, scopeMatched: true, active: true, fixedPrice: true, expires },
    apply: { ...grant }, deliver: { ...grant }, send: {}, receipt: { status: 'completed' },
    order: { status: 'funded', room: '456', gross: 8000, scopeAccepted: true, redacted: true,
      aiAllowed: true, buyerApprovedAutomatedReview: true, humanReviewRequired: false,
      reviewPolicy: grant.reviewPolicy, cloudProcessingApproved: true, material: '片手で開く。主題語「ノート」。' },
    review: { independent: true, pass: true, contentChecked: true, rightsChecked: true,
      scopeChecked: true, humanReviewed: false, reviewPolicy: grant.reviewPolicy },
    accepted: { status: 'accepted', acceptedAt: start + 6 * 360000 },
    paid: { status: 'bank_posted', deposit: 'entry-01', currency: 'JPY', gross: 8000,
      bank: 6240, fee: 1760, direct: 100, costFinal: true, postedAt: start + 7 * 360000 },
  };
  const sent = [], calls = [], controls = {};
  const fetcher = async (url, init) => {
    const role = new URL(url).hostname.split('.')[0];
    const req = JSON.parse(init.body);
    assert.equal(init.redirect, 'error');
    assert.equal(init.credentials, 'omit');
    assert.equal(init.headers.get('authorization'), 'Bearer ' + providers[role].token);
    assert.doesNotMatch(init.body, /private-phone|Bearer /);
    assert.equal(req.ownerScope, ownerScope);
    const { action, fields } = req;
    calls.push([role, action]);
    if (action === 'send') {
      assert.equal(init.headers.get('idempotency-key'), fields.id);
      assert.ok(fields.grant.signature);
      sent.push(fields);
      if (controls.timeout) throw Error('private provider failure');
    }
    if (controls.during === action) controls.change();
    const body = { request: await tradeHash(req), ...responses[action] };
    const signature = sign(null, Buffer.from(JSON.stringify(body)), signed[controls.wrong === action ? 'wallet' : role]);
    return Response.json({ body, signature: signature.toString('base64') });
  };
  const gateway = await tradeGateway(JSON.stringify(config), fetcher);
  let state = { running: true, owner: 'operator', agentId: 'a', connectionId: 'c', digest: 'd',
    orders: { enabled: true, pin: gateway.pin, revision: 1, due: 0, closed: {} } };
  const deps = {
    now: () => time, profile: async () => profile,
    read: async () => ({ value: structuredClone(state), etag: String(rev) }),
    async save(value, etag) {
      if (etag !== String(rev)) return null;
      state = structuredClone(value);
      if (controls.stopAtClaim && state.orders.job?.stage === 'apply_check') state.running = false;
      const token = String(++rev);
      if (controls.stopAtClaim && !state.running) rev++;
      return token;
    },
    runtime: {
      inspect: async () => ({ connected: true, digest: 'd', connectionId: 'c' }),
      start: async (_, job) => {
        assert.match(job.prompt({}), /主題語/);
        runs++;
        return { kind: 'admitted' };
      },
      poll: async () => ({ state: 'returned', text: output }),
    },
  };
  const tick = () => tradeTick(deps, gateway, async () => ({ ...listing, ...controls.page }));
  const step = async (count = 1) => {
    for (let i = 0; i < count; i++) { await tick(); time += 360000; }
  };
  return { config, responses, calls, sent, state: () => state, controls, profile, runs: () => runs, tick, step };
}

await test('クラウドの対象は既存の単価と一致し、応募時に募集と同意を再確認する', async () => {
  assert.equal(cloudCopyPrice, quote(servicePlan('copy').estimate, 1).price);
  for (const edit of [{ open: false }, { brief: '商品2点のネーミングとキャッチコピー。生成AI使用可。' },
    { brief: listing.brief + '電話で相談。' }, { brief: listing.brief + '人の確認必須' },
    { budgetText: '1000円' }, { closesText: '2026年12月10日' }])
    assert.equal(await eligibleCopy({ ...listing, ...edit }, start), null);
  const x = await setup();
  x.controls.during = 'apply';
  x.controls.change = () => x.controls.page = { brief: listing.brief + '変更あり。' };
  await x.step();
  assert.equal(x.sent.length, 0);
});
await test('独立した4署名を照合し、送信後は受領と銀行記録を分けて計上する', async () => {
  const x = await setup();
  await x.step(7);
  assert.equal(x.state().orders.job.stage, 'accepted');
  assert.equal(orderSummary(x.state().orders).bankYen, 0);
  assert.deepEqual(x.sent.map(s => s.step), ['apply', 'deliver']);
  assert.equal(x.sent[1].text, output + '\n');
  assert.equal(x.runs(), 1);
  await x.step(4);
  assert.equal(orderSummary(x.state().orders).bankYen, 6240);
  assert.equal(orderSummary(x.state().orders).paid, 1);
  assert.equal(x.sent.length, 2);
  assert.doesNotMatch(JSON.stringify(x.state()), /主題語|片手ノート|entry-01/);
});
await test('未登録・鍵共有・平文URLを拒否し、試作設定や他の本人では何も送らない', async () => {
  assert.equal(await tradeGateway(), null);
  const x = await setup();
  for (const edit of [{ origin: 'http://example.com' }, { key: x.config.providers.market.key },
    { origin: x.config.providers.market.origin }, { token: x.config.providers.market.token }]) {
    const config = structuredClone(x.config);
    Object.assign(config.providers.jev, edit);
    await assert.rejects(tradeGateway(JSON.stringify(config)));
  }
  x.state().planOnly = true;
  await x.step();
  x.state().planOnly = false;
  x.state().owner = 'other';
  await x.step();
  assert.equal(x.calls.length, 0);
  assert.equal(x.state().orders.enabled, false);
});
await test('通信断と同時実行でも応募・納品を一度しか送らない', async () => {
  const x = await setup();
  x.controls.timeout = true;
  await Promise.all([x.tick(), x.tick()]);
  x.responses.receipt.status = 'unknown';
  await x.step(4);
  assert.equal(x.sent.length, 1);
  assert.equal(x.state().orders.job.stage, 'apply_check');
  assert.doesNotMatch(JSON.stringify(x.state()), /private provider/);
  x.responses.receipt.status = 'completed';
  await x.step(4);
  assert.equal(x.sent.length, 2);
  assert.equal(x.state().orders.job.stage, 'deliver_check');
  x.responses.receipt.status = 'unknown';
  await x.step(3);
  assert.equal(x.sent.length, 2);
});
await test('Macとの排他・期限・本人確認・口座・個別の許可と署名・停止を照合する', async () => {
  for (const [name, edit] of [['permission', { exclusiveCloud: false }], ['permission', { identityVerified: false }],
    ['permission', { bankRegistered: false }], ['permission', { cloudDeliver: false }],
    ['apply', { cloud: false }], ['apply', { ownerApproved: false }], ['apply', { expires: start }],
    ['apply', { request: 'replay' }]]) {
    const x = await setup();
    Object.assign(x.responses[name], edit);
    await x.step();
    assert.equal(x.sent.length, 0);
  }
  for (const change of [{ wrong: 'apply' }, { stopAtClaim: true }]) {
    const x = await setup();
    Object.assign(x.controls, change);
    await x.step();
    assert.equal(x.sent.length, 0);
  }
});
await test('同意・素材・検収・納品許可が失効したら制作または納品の手前で保留する', async () => {
  for (const [step, edit] of [['order', { buyerApprovedAutomatedReview: false }],
    ['order', { cloudProcessingApproved: false }], ['order', { status: 'pending' }],
    ['review', { independent: false }], ['review', { rightsChecked: false }],
    ['deliver', { ownerApproved: false }]]) {
    const x = await setup();
    Object.assign(x.responses[step], edit);
    await x.step(6);
    assert.equal(x.sent.length, 1);
    if (step === 'order') assert.equal(x.runs(), 0);
  }
  const x = await setup();
  await x.step(4);
  x.responses.order.material += '変更';
  await x.step();
  assert.equal(x.sent.length, 1);
});
await test('振込予定・受領撤回・手数料相違・二重の銀行明細は計上しない', async () => {
  const x = await setup();
  await x.step(7);
  for (const edit of [{ status: 'pending' }, { fee: 100 }, { postedAt: start }, { costFinal: false }]) {
    const saved = x.responses.paid;
    x.responses.paid = { ...saved, ...edit };
    await x.step();
    assert.equal(orderSummary(x.state().orders).paid, 0);
    x.responses.paid = saved;
  }
  x.responses.accepted.status = 'cancelled';
  await x.step();
  assert.equal(orderSummary(x.state().orders).paid, 0);
  x.responses.accepted.status = 'accepted';
  x.state().orders.closed['456'] = { state: 'paid', bank: 6240, deposit: await tradeHash('entry-01') };
  await x.step();
  assert.equal(orderSummary(x.state().orders).paid, 1);
  assert.equal(x.state().orders.job.stage, 'accepted');
});
await test('受注の後に本人が要る条件が出たら、止めて知らせる。勝手に進めず・断らず、条件が消えたら続ける', async () => {
  const x = await setup();
  const material = x.responses.order.material;
  x.responses.order.material = material + '納品の前に電話で連絡してください。';
  await x.step(8);
  assert.equal(x.state().orders.job.stage, 'person_needed');
  assert.match(orderSummary(x.state().orders).status, /本人の対応が要る条件（電話）/);
  assert.equal(orderSummary(x.state().orders).stage, 'person_needed');
  assert.equal(x.runs(), 0);
  assert.deepEqual(x.sent.map(s => s.step), ['apply']);
  assert.doesNotMatch(JSON.stringify(x.state()), /納品の前に/);
  assert.deepEqual(x.state().orders.closed, {});
  x.responses.order.status = 'pending';
  await x.step(3);
  assert.equal(x.state().orders.job.stage, 'person_needed');
  Object.assign(x.responses.order, { status: 'funded', material });
  await x.step(8);
  assert.equal(x.runs(), 1);
  assert.deepEqual(x.sent.map(s => s.step), ['apply', 'deliver']);
  // 制作の後に条件が足された時も、納品しない。相手が断った時は、閉じる。
  const y = await setup();
  await y.step(4);
  y.responses.order.material += '面談をお願いします。';
  await y.step(4);
  assert.equal(y.state().orders.job.stage, 'person_needed');
  assert.equal(y.sent.length, 1);
  y.responses.order.status = 'declined';
  await y.step(3);
  assert.deepEqual(y.state().orders.closed, { 123: { state: 'declined' } });
});
