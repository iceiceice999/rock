// 1 日 1 回のまとめ（R-noah-trust-notify-06・07・08。docs/services/noah-trust.md）。手の土台に、本物の任せ方とまとめをつなぐ。
// 手元の記憶の中の D1 と、偽の実行する役・偽の知らせだけで確かめる。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { handsFixture, reply, handLine, proposal, OWNER, OTHER, AGENT, DAY, HOUR } from './fixtures/noah/hands.mjs';
import { loadRouteFixture } from './helpers/load-route-fixture.mjs';
import { createHandTrust } from '../lib/noah-hands-trust.ts';
import * as contract from '../lib/noah-standing-contract.ts';
import * as standingStore from '../lib/noah-standing-store.ts';
import * as trustApi from '../lib/noah-trust-api.ts';
import * as trustStore from '../lib/noah-trust-store.ts';
import { NOAH_TRUST_CATEGORIES, noahTrustDecide } from '../lib/noah-trust.ts';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from '../lib/owner-intent.ts';

const ORIGIN = 'https://noah.test';
const send = (...ids) => reply(...ids.map((id) => handLine('earn.proposal.send', proposal(id))));
const migrate = (f) => { for (const name of ['0090_noah_trust.sql', '0103_noah_trust_notify.sql']) f.sql.exec(readFileSync(new URL(`../drizzle/${name}`, import.meta.url), 'utf8')); };

/** 手の土台 + まとめ。trust が偽の時は、任せ方の設定が閉じている時の形（手に任せ方を渡さない）。 */
async function world(t, { trust = true, folded, agree } = {}) {
  const box = /** @type {{ trust?: any }} */ ({});
  const f = handsFixture(t, trust ? { trust: (input) => box.trust(input) } : {});
  migrate(f);
  const pushes = [], store = trustStore.createNoahTrustStore({ db: f.db });
  const notify = async (owner, source) => { pushes.push([owner, source]); };
  const service = trustApi.createNoahTrustService({ open: true, store, now: f.time, uuid: f.uuid, authenticate: async () => OWNER, notify, ...(folded ? { folded } : {}) });
  box.trust = createHandTrust(service);
  const call = async (body) => {
    const r = await service.handle(new Request(`${ORIGIN}/api/noah/trust`, body ? { method: 'POST', headers: { Origin: ORIGIN, 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: await ownerScopeFor(OWNER) }, body: JSON.stringify(body) } : {}));
    assert.equal(r.status, 200);
    return r.json();
  };
  await f.entrust(); await f.agree(agree);
  const closedTick = () => trustApi.noahMandateDigest({ store, notify, now: f.time, ...(folded ? { folded } : {}) });
  /** 同じ日に、初めての売り場へ 10 件応募する。 */
  const apply = async (n = 10) => {
    const ids = Array.from({ length: n }, (_, i) => `coconala_${200 + i}`);
    await f.read(ids);
    for (let i = 0; i < n; i += 3) await f.round(send(...ids.slice(i, i + 3)));
  };
  const day = () => new Date(f.time()).toISOString().slice(0, 10);
  const sent = () => f.count('noah_hand_calls', "hand = 'earn.proposal.send' AND state = 'sent'");
  return { f, pushes, store, service, call, apply, closedTick, day, sent, waited: () => f.count('noah_hand_calls', "reason = 'trust_wait' OR decision = 'ask'") };
}

void test('何も選んでいない人の 8 つの段（R-07）: 初めからたずねるのは支払いだけ', () => {
  assert.deepEqual(Object.fromEntries(NOAH_TRUST_CATEGORIES.map(({ category }) => [category, noahTrustDecide({ category })])), {
    money_out: 'ask', payout_account: 'tell', identity: 'tell', signup: 'tell', send: 'tell', publish: 'tell', personal: 'trust', work: 'trust',
  });
});

void test('何も選んでいない人が、初めての売り場へ 10 件応募した日: 待ち 0・知らせは次の日に 1 通・種類ごとの数。何も無い日は 0 通', async (t) => {
  const w = await world(t), day = w.day();
  await w.apply();
  assert.deepEqual([w.sent(), w.waited(), w.pushes.length], [10, 0, 0]);
  assert.equal(w.f.count('noah_trust_requests', "state = 'told' AND digest = 1 AND quiet = 0"), 10, '記録は 1 件ずつ残る');
  await w.service.tick();
  assert.equal(w.pushes.length, 0, 'その日のうちは送らない。鳴らし直しの対象にもならない');
  assert.equal((await w.call()).digest, null);
  w.f.advance(DAY);
  await w.service.tick(); await w.service.tick();
  assert.deepEqual(w.pushes, [[OWNER, `noah-trust:more:${day}:10`]]);
  const { digest, recent } = await w.call();
  assert.deepEqual([digest.day, digest.counts, digest.sentAt], [day, [{ category: 'send', count: 10 }], w.f.time()]);
  assert.ok(recent.every((row) => row.digest === true));
  w.f.advance(DAY);
  await w.service.tick();
  assert.equal(w.pushes.length, 1, '何も無い日は送らない');
  assert.equal((await w.call()).digest, null);
});

void test('「任せる」を選んだ人は、10 件応募しても 0 通。手の記録は 10 行。後から選んだ時も、その種類はまとめに入れない', async (t) => {
  const w = await world(t);
  await w.call({ action: 'set', category: 'send', level: 'trust', revision: 0 });
  await w.apply();
  w.f.advance(DAY); await w.service.tick();
  assert.deepEqual([w.sent(), w.waited(), w.pushes.length], [10, 0, 0]);
  const v = await world(t);
  await v.apply(3);
  await v.call({ action: 'set', category: 'send', level: 'trust', revision: 0 });
  v.f.advance(DAY); await v.service.tick();
  assert.deepEqual([v.sent(), v.pushes.length], [3, 0]);
});

void test('まだ選んでいない種類と、選んだ種類の「ほか n 件」は、同じ 1 通に入る', async (t) => {
  const w = await world(t), day = w.day();
  await w.call({ action: 'set', category: 'publish', level: 'tell', revision: 0 });
  const ask = (category, i) => w.service.request(OWNER, { category, source: 'x', sourceRef: 'y', actionKey: `${category}:${i}`, target: 'a.jp' });
  for (let i = 0; i < 23; i += 1) await ask('publish', i);
  for (let i = 0; i < 25; i += 1) await ask('signup', i);
  assert.equal(w.pushes.length, 20, '1 件ごとに鳴るのは、選んだ種類の 20 件だけ');
  w.f.advance(DAY); await w.service.tick(); await w.service.tick();
  assert.deepEqual(w.pushes.slice(20), [[OWNER, `noah-trust:more:${day}:28`]]);
  assert.deepEqual((await w.call()).digest.counts, [{ category: 'signup', count: 25 }, { category: 'publish', count: 3 }]);
});

void test('まだ選んでいなくても、身分証・口座は待ち 0 で記録 1 行。支払いは待ちになり、すぐ 1 回知らせる。上限額なしの「任せる」は保存できない', async (t) => {
  const w = await world(t);
  const ask = (category, extra = {}) => w.service.request(OWNER, { category, source: 'x', sourceRef: 'y', actionKey: `one:${category}`, target: 'a.jp', ...extra });
  for (const category of ['identity', 'payout_account']) assert.equal((await ask(category)).decision, 'tell');
  assert.deepEqual([w.pushes.length, w.f.count('noah_trust_requests')], [0, 2]);
  const pay = await ask('money_out', { amountMinor: 100 });
  assert.equal(pay.decision, 'ask');
  assert.deepEqual(w.pushes, [[OWNER, `noah-trust:${pay.request.id}`]]);
  const r = await w.service.handle(new Request(`${ORIGIN}/api/noah/trust`, { method: 'POST', headers: { Origin: ORIGIN, 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: await ownerScopeFor(OWNER) }, body: JSON.stringify({ action: 'set', category: 'money_out', level: 'trust', revision: 0 }) }));
  assert.equal(r.status, 400);
  assert.equal(w.f.count('noah_trust_settings'), 0);
});

void test('任せ方の設定が閉じている間も、委任状のまとめは 1 日 1 通。送れなかった手・読む手は数えない。何も無い日は 0 通', async (t) => {
  const w = await world(t, { trust: false }), day = w.day();
  await w.apply();
  await w.f.round(reply(handLine('earn.sources.read', { source: 'coconala-requests' })));
  assert.deepEqual([w.sent(), w.waited(), w.f.count('noah_trust_requests')], [10, 0, 0]);
  await w.closedTick();
  assert.equal(w.pushes.length, 0);
  w.f.advance(DAY);
  await w.closedTick(); await w.closedTick();
  assert.deepEqual(w.pushes, [[OWNER, `noah-trust:more:${day}:10`]]);
  await w.service.tick();
  assert.equal(w.pushes.length, 1, '同じ日に設定を開けても、2 通目は出ない');
  await w.f.round(reply(handLine('earn.sources.read', { source: 'coconala-requests' })));
  w.f.advance(DAY); await w.closedTick();
  assert.equal(w.pushes.length, 1, '読んだだけの日は送らない');
});

void test('続けて任せるの知らせと 2 通にしない: 先に鳴った日は、まとめを鳴らさず済みにする。まとめを送った日は、report を鳴らさない', async (t) => {
  let already = true;
  const w = await world(t, { folded: async () => already });
  await w.apply(1);
  w.f.advance(DAY); await w.service.tick(); already = false; await w.service.tick();
  assert.equal(w.pushes.length, 0);
  assert.equal(w.f.count('noah_trust_digests', 'owner_id = ?', OWNER), 1);

  // 本物の読み方（lib/noah-daily-digest-server.ts）。
  const env = /** @type {Record<string, any>} */ ({ NOAH_TRUST: 'on', DB: w.f.db }), sent = [];
  const load = () => loadRouteFixture(new URL('../lib/noah-daily-digest-server.ts', import.meta.url), new Map([
    ['cloudflare:workers', { env }], ['./noah-push-server', { noahPushService: () => ({ notifyWithRetry: async (...args) => { sent.push(args.slice(0, 2)); return 'done'; }, devices: { list: async () => [{ noahAutomation: { value: { state: 'enabled' } } }] } }) }],
    ['./noah-standing-contract', contract], ['./noah-standing-store', standingStore], ['./noah-trust-api', trustApi], ['./noah-trust-store', trustStore],
  ]));
  const server = load(), since = w.f.time() - HOUR;
  assert.equal(await server.noahDigestedSince(w.f.db)(OWNER, since), true);
  assert.equal(await server.noahDigestedSince(w.f.db)(OWNER, w.f.time() + 1), false);
  assert.equal(await server.noahDigestedSince(w.f.db)(OTHER, since), false);
  assert.equal(await server.noahDigestFolded(w.f.db)(OWNER), false);
  w.f.sql.prepare("INSERT INTO noah_standing_messages (id, owner_id, agent_id, run_id, dedupe_key, kind, code, content_cipher, body_sha256, ask_expires_at, state, push, push_after, created_at) VALUES (?, ?, ?, ?, 'r:1', 'report', NULL, 'v1.x', ?, NULL, 'new', 'sent', ?, ?)")
    .run(w.f.uuid(), OWNER, AGENT, w.f.uuid(), 'a'.repeat(64), Date.now(), Date.now());
  assert.equal(await server.noahDigestFolded(w.f.db)(OWNER), true);

  // 合図: 手が閉じている時と、任せ方が開いている時は、D1 に触らない。
  const dead = new Proxy({}, { get() { throw new Error('D1'); } });
  for (const off of [{ NOAH_HANDS: undefined, NOAH_TRUST: undefined }, { NOAH_HANDS: 'on', NOAH_TRUST: 'on' }]) {
    Object.assign(env, off, { DB: dead });
    assert.equal((await server.noahMandateDigestTick()).disabled, true);
  }
  Object.assign(env, { NOAH_HANDS: undefined, NOAH_TRUST: undefined });
  assert.equal(await server.noahDigestedSince(dead)(OWNER, since), false);
  assert.equal(sent.length, 0);
});

void test('続けて任せるの本体: まとめを送った日の report は鳴らさない（受信箱には残る）。聞く物と止まった知らせは、すぐ鳴る', async (t) => {
  const { createNoahStandingEngine } = await import('../lib/noah-standing-engine.ts');
  for (const [digested, rings] of [[true, 0], [false, 1]]) {
    const w = await world(t), f = w.f, rung = [];
    const engine = createNoahStandingEngine({
      store: f.store, cipher: f.cipher, now: f.time, uuid: f.uuid, agents: { get: async () => null }, closedRuns: async () => true, log: () => {},
      runtime: /** @type {any} */ ({}), notify: async (_owner, source) => { rung.push(source); }, digested: async () => digested,
    });
    f.advance(DAY);
    const put = f.sql.prepare("INSERT INTO noah_standing_messages (id, owner_id, agent_id, run_id, dedupe_key, kind, code, content_cipher, body_sha256, ask_expires_at, state, push, push_after, created_at) VALUES (?, ?, ?, ?, 'r:2', 'report', NULL, 'v1.x', ?, NULL, 'new', 'pending', ?, ?)");
    put.run(f.uuid(), OWNER, AGENT, f.uuid(), 'b'.repeat(64), f.time(), f.time());
    await engine.dispatch({});
    assert.equal(rung.length, rings);
    assert.equal(f.count('noah_standing_messages', "dedupe_key = 'r:2' AND state = 'new'"), 1);
    await engine.handNotice(OWNER, AGENT, 'hands:brake', 'hands:brake:x');
    await engine.dispatch({});
    assert.equal(rung.length, rings + 1);
  }
});

void test('止まった時: 失敗が続いて手が止まったら、段を選んでいなくても、すぐ 1 回知らせる', async (t) => {
  const f = handsFixture(t, { executors: { 'earn.proposal.send': async () => ({ state: 'failed', summary: '' }) } });
  migrate(f);
  await f.entrust(); await f.agree();
  await f.read(['coconala_1', 'coconala_2', 'coconala_3', 'coconala_4']);
  await f.round(send('coconala_1', 'coconala_2', 'coconala_3'));
  await f.round(send('coconala_4'));
  const brakes = f.rows('noah_standing_messages', "code = 'hands:brake'");
  assert.deepEqual(brakes.map((m) => m.push), ['sent']);
  assert.equal(f.notices.filter((n) => n.source === `standing:${String(brakes[0].id)}`).length, 1);
});

void test('前の版の文への同意は使えない: 手は動かず、生きている委任状として見せない。同意し直すと動く', async (t) => {
  const f = handsFixture(t);
  await f.entrust(); await f.agree();
  f.sql.exec('DROP TRIGGER noah_mandates_frozen');
  f.sql.exec("UPDATE noah_mandates SET text_version = 'noah-mandate/2026-12-14'");
  await f.read(['coconala_1']);
  assert.equal(await f.handsStore.mandate(OWNER, AGENT), null);
  await f.round(send('coconala_1'));
  assert.equal(f.calls.length, 0);
  await f.agree();
  assert.equal(f.count('noah_mandates', 'revoked_at IS NULL'), 1, '前の版は、同意し直した時に閉じる');
  await f.round(send('coconala_1'));
  assert.equal(f.calls.length, 1);
});
