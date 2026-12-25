// 送り方を決める 1 つの関数（W-noah-job-fetch-1 の残り。R-noah-job-fetch-14）。売り場の表と売り場の印が違う時は、厳しい方。
// 手元の記憶の中の D1 だけ。実在の売り場への送信は 0（箱へ入れるだけ）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadRouteFixture } from './helpers/load-route-fixture.mjs';
import { handsFixture, handLine, reply, proposal, OWNER, AGENT, PLAN_H } from './fixtures/noah/hands.mjs';
import { VENUE_SEND_ORDER, markSendCeiling, noahApplySendMode, noahHandRule, strictSendMode } from '../lib/noah-hands-rule.ts';
import { NOAH_HAND_SOURCES, isAfterHand, NOAH_MANDATE_ACK_VERSION, NOAH_MANDATE_TEXT_VERSION, NOAH_VENUES, handDesignDigest, handMonthsLater, sha256, venueSendMode } from '../lib/noah-hands.ts';
import { NOAH_HAND_DISPATCH_CIPHER_INFO, createNoahHandDispatchStore, createProposalDispatchExecutor, handDispatchRoute, newHandDeviceKey } from '../lib/noah-hands-dispatch.ts';
import { createNoahHandsApi } from '../lib/noah-hands-api.ts';
import { noahTranslate } from '../lib/noah-i18n.ts';
import { NOAH_ACCOUNTS, noahEarnRule } from '../lib/noah-business.ts';
import { noahSnsCipher } from '../lib/noah-sns-accounts.ts';

const TODAY = '2026-12-14';
const DDL95 = readFileSync(new URL('../drizzle/0095_noah_hand_dispatches.sql', import.meta.url), 'utf8');
const ACK = [{ destination: 'coconala-requests', version: NOAH_MANDATE_ACK_VERSION }];
const SEND = (posting = 'coconala_100', extra) => handLine('earn.proposal.send', proposal(posting, extra));
const destination = (_hand, id) => (['coconala-requests', 'crowdworks-jobs'].includes(id) ? { level: 'none' } : null);
const DESTINATIONS = ['coconala-requests', 'crowdworks-jobs'];
function fixture(t, options = {}) {
  const f = handsFixture(t, { rule: (hand, id, acked) => noahHandRule(hand, id, TODAY, undefined, { acked }), destination, ...options });
  f.sql.exec(DDL95); f.sql.exec(DDL95);
  const readAll = async (ids) => f.handsStore.putPostings({ ownerId: OWNER, agentId: AGENT, source: 'coconala-requests', now: f.time(), postings: ids.map((posting) => ({ posting, propose: true, floorYen: 3000 })) });
  const sends = () => f.rows('noah_hand_calls', "hand = 'earn.proposal.send'").map((r) => [r.target_key, r.decision, r.reason, r.state]);
  return { ...f, readAll, sends };
}

void test('送り方: 売り場の表と売り場の印が違う時は、厳しい方。どの組み合わせでも、どちらよりも自動に近くならない', () => {
  assert.deepEqual([...VENUE_SEND_ORDER], ['api', 'owner-device', 'api-confirm', 'owner-manual']);
  const rank = (send) => VENUE_SEND_ORDER.indexOf(send);
  for (const table of VENUE_SEND_ORDER) for (const mark of ['allowed', 'accepted', 'silent', 'forbidden', 'unknown']) for (const acked of [false, true]) {
    const mode = strictSendMode(table, mark, acked);
    assert.ok(rank(mode) >= rank(table), `表より自動に近い: ${table} ${mark} ${acked} → ${mode}`);
    assert.ok(rank(mode) >= rank(markSendCeiling(mark, acked)), `印より自動に近い: ${table} ${mark} ${acked} → ${mode}`);
    // 2 つが合う時は、表のとおり。合わない時は、途中の形にせず、本人が送る。
    assert.equal(mode, rank(table) >= rank(markSendCeiling(mark, acked)) ? table : 'owner-manual');
  }
  // 聞かずにクラウドから送るのは、表も印も許す時だけ。
  assert.equal(strictSendMode('api', 'allowed', false), 'api');
  for (const mark of ['accepted', 'silent', 'forbidden', 'unknown']) for (const acked of [false, true]) assert.notEqual(strictSendMode('api', mark, acked), 'api', mark);
  // 本人の端末が送るのは、印が許すか、何も書いていなくて本人が注意に同意した時だけ。
  assert.equal(strictSendMode('owner-device', 'silent', true), 'owner-device');
  assert.equal(strictSendMode('owner-device', 'silent', false), 'owner-manual');
  for (const acked of [false, true]) for (const mark of ['forbidden', 'unknown', 'accepted']) assert.equal(strictSendMode('owner-device', mark, acked), 'owner-manual', mark);
  // 自動を禁じる印の売り場は、本人が 1 件ずつ押す形か、本人が自分で送る形だけ（受入 22）。
  assert.equal(strictSendMode('api-confirm', 'forbidden', true), 'api-confirm');
  for (const table of ['api', 'owner-device']) for (const acked of [false, true]) assert.equal(strictSendMode(table, 'forbidden', acked), 'owner-manual', table);
});

void test('送り方: 今の売り場の表の全部の行。聞かずに送る売り場は 0。印が silent でも、表が unknown の売り場は本人が送る', () => {
  const modes = (acked) => Object.fromEntries(Object.values(NOAH_VENUES).map((v) => [v.account, noahApplySendMode(v.id, TODAY, acked)]));
  assert.deepEqual(modes(true), { coconala: 'owner-device', crowdworks: 'owner-manual', upwork: 'api-confirm', lancers: 'owner-manual', atsoho: 'owner-manual', mercor: 'owner-manual', fiverr: 'owner-manual', agentboard: 'owner-manual' });
  assert.deepEqual(modes(false), { ...modes(true), coconala: 'owner-manual' });
  for (const v of Object.values(NOAH_VENUES)) for (const acked of [false, true]) {
    const mode = noahApplySendMode(v.id, TODAY, acked);
    assert.notEqual(mode, 'api', v.id);
    // 表だけの答え（venueSendMode）より、自動に近くならない。
    assert.ok(VENUE_SEND_ORDER.indexOf(mode) >= VENUE_SEND_ORDER.indexOf(venueSendMode(v, acked)), v.id);
    if (v.terms.state === 'unknown' || v.terms.state === 'manual-only') assert.equal(mode, 'owner-manual', v.id);
  }
  // 印が silent で、表が unknown の売り場（受入 22）。
  const silentUnknown = Object.values(NOAH_VENUES).filter((v) => v.terms.state === 'unknown' && noahEarnRule(NOAH_ACCOUNTS.find((a) => a.id === v.account), 'apply', 'own', TODAY) === 'silent');
  assert.ok(silentUnknown.length >= 1);
  for (const v of silentUnknown) assert.equal(noahApplySendMode(v.id, TODAY, true), 'owner-manual', v.id);
  // 売り場の表に無い相手は、何もしない。売り場の印の ID では引かない（表の ID だけ）。
  for (const id of ['elsewhere', 'coconala', 'toString', '__proto__', '']) assert.equal(noahApplySendMode(id, TODAY, true), null, id);
  assert.equal(handDispatchRoute('owner-device', true), 'device');
  for (const [mode, connected] of [['owner-device', false], ['owner-manual', true], ['api', true], ['api-confirm', true]]) assert.equal(handDispatchRoute(mode, connected), 'owner', mode);
});

void test('箱へ入れる所: 送り方の関数の答えどおりに入る。端末へ渡るのは owner-device の時だけ。同意の無い委任状の応募は、端末へ渡らない', async (t) => {
  const cipher = noahSnsCipher('cd'.repeat(32), NOAH_HAND_DISPATCH_CIPHER_INFO);
  const run = async ({ sendMode, device = true, acks = ACK, rule }) => {
    const box = {}, asked = [];
    const f = fixture(t, { ...(rule ? { rule } : {}), executors: { 'earn.proposal.send': (ctx, args) => box.execute(ctx, args) } });
    const store = createNoahHandDispatchStore({ db: f.db });
    box.execute = createProposalDispatchExecutor({ store, cipher, ...(sendMode ? { sendMode: (id, today, acked) => { asked.push([id, today, acked]); return sendMode; } } : {}) });
    if (sendMode === null) box.execute = createProposalDispatchExecutor({ store, cipher, sendMode: () => null });
    if (device) await store.addDevice({ id: f.uuid(), ownerId: OWNER, name: 'Mac', keySha256: await sha256(newHandDeviceKey()), now: f.time() });
    await f.entrust(); await f.agree({ acks, destinations: DESTINATIONS }); await f.readAll(['coconala_100']);
    await f.round(reply(SEND()));
    return { rows: f.rows('noah_hand_dispatches').map((r) => (r.device_id ? 'device' : 'owner')), state: f.sends()[0][3], asked, today: new Date(f.time()).toISOString().slice(0, 10) };
  };
  // 今の売り場の表と印のまま（ココナラ）。
  assert.deepEqual((await run({})).rows, ['device']);
  assert.deepEqual((await run({ device: false })).rows, ['owner']);
  // 門を通った後でも、その手の記録の委任状に同意が無ければ、端末へは渡さない（本人が送る一覧へ）。
  assert.deepEqual((await run({ acks: [], rule: () => 'allowed' })).rows, ['owner']);
  // 決める関数に渡るのは、売り場の ID・今日・その委任状の同意。
  const asked = await run({ sendMode: 'owner-manual' });
  assert.deepEqual(asked.asked, [['coconala-requests', asked.today, true]]);
  assert.deepEqual((await run({ sendMode: 'owner-manual', acks: [], rule: () => 'allowed' })).asked, [['coconala-requests', asked.today, false]]);
  // クラウドから送る部品はまだ無いので、api と api-confirm は、本人が送る一覧に入る（端末へも、売り場へも送らない）。
  for (const sendMode of ['owner-manual', 'api', 'api-confirm']) assert.deepEqual((await run({ sendMode })).rows, ['owner'], sendMode);
  assert.deepEqual((await run({ sendMode: 'owner-device' })).rows, ['device']);
  assert.deepEqual((await run({ sendMode: 'owner-device', device: false })).rows, ['owner']);
  // 売り場の表に無い時は、箱に入れない。
  const none = await run({ sendMode: null });
  assert.deepEqual([none.rows, none.state], [[], 'failed']);
});

void test('門へ渡す決まりは、送り方の関数と同じ答え。本人が送る形と、本人が押す形は通る。端末が送る形だけ、同意を確かめる', () => {
  for (const v of Object.values(NOAH_VENUES).filter((x) => x.readReady)) for (const acked of [false, true]) {
    const mode = noahApplySendMode(v.id, TODAY, acked), rule = noahHandRule('earn.proposal.send', v.id, TODAY, undefined, { acked });
    assert.equal(rule === 'allowed', mode === 'owner-manual' || mode === 'api-confirm', `${v.id} ${acked}`);
  }
  // 省くと「同意すれば、どうなるか」（入口が、注意の欄を出すかを決める読み方）。
  assert.equal(noahHandRule('earn.proposal.send', 'coconala-requests', TODAY), 'silent');
  assert.equal(noahHandRule('earn.proposal.send', 'coconala-requests', TODAY, undefined, { acked: false }), 'allowed');
});

void test('本番のつなぎ（lib/noah-hands-server.ts）は、同意の有無を決まりの関数へ渡す。同意が無ければ本人が送る形、あれば端末が送る形', () => {
  const asked = [], stub = (names) => Object.fromEntries(names.map((name) => [name, () => ({})]));
  const deps = new Map([
    ['cloudflare:workers', { env: { NOAH_HANDS: 'on' }, waitUntil: () => {} }],
    ['./fund-store', { database: () => assert.fail('D1 に触らない'), requestUser: async () => OWNER }],
    ['./noah-hands-api', stub(['createNoahHandsApi'])],
    ['./noah-hands-executors', stub(['createRegistrationExecutor', 'createSourcesReadExecutor', 'createPaymentReadback', 'createPaymentReadbackExecutor', 'firstEarningStatus', 'readVenuePublicPage', 'registrationDestinationLevel', 'registrationHandoff', 'registrationOwnerSetting'])],
    ['./noah-connect-requirements', stub(['canonicalJson', 'sha256Hex'])],
    ['./noah-reward-lens-server', stub(['noahRewardOrder'])],
    // 本体に渡る部品を、そのまま受け取る。
    ['./noah-hands-runner', { createNoahHandsRunner: (parts) => parts }],
    ['./noah-hands-store', stub(['createNoahHandsStore'])],
    ['./noah-personal-agents', stub(['personalAgents'])],
    ['./noah-profile-server', stub(['noahProfileStore'])],
    ['./noah-registration', { ...stub(['createNoahRegistrationApi', 'registrationFingerprint']), parseRegistrationProviders: () => [] }],
    ['./noah-registration-profile', stub(['registrationProfileResolver'])],
    ['./noah-registration-runtime-server', { noahRegistrationRuntime: () => ({ providers: [] }) }],
    ['./noah-reviewer', stub(['noahReviewerAccess'])],
    ['./owner-intent', { OWNER_SCOPE_HEADER: 'x', ownerScopeFor: async () => 'x' }],
    ['./noah-hands-dispatch', { NOAH_HAND_DISPATCH_CIPHER_INFO, ...stub(['createNoahHandDispatchStore', 'createProposalDispatchExecutor']) }],
    // 決まりは本物。日付だけ、決まりを確かめた日に固める。
    ['./noah-hands-rule', { noahHandRule: (hand, id, _today, level, how) => { asked.push(how.acked); return noahHandRule(hand, id, TODAY, level, how); } }],
    ['./noah-sns-accounts', { noahSnsCipher: () => null }],
    ['./noah-hands', { NOAH_HAND_SOURCES, isAfterHand }],
    ['./noah-hands-after', stub(['noahAfterHandRule'])], ['./noah-hands-after-server', stub(['noahAfterExecutors', 'noahAfterHeld', 'noahAfterOwnerSends', 'noahOrderPaymentExecutor'])],
    ['./noah-hand-terms', stub(['createNoahHandTerms'])],
    // 登録・任せ方・初回の売上の部品（この試験では、呼ばれない）。
    ['./esim-cloud-access', stub(['esimCloudAccessStore'])], ['./noah-first-earning', stub(['noahFirstEarningStore'])], ['./noah-hands-registration', stub(['handNeedsRegistration', 'handRegistration', 'handSeat', 'withHandSeat'])],
    ['./noah-registration-after', stub(['ownerVenueStates'])], ['./noah-hands-number', stub(['createNumberChooser'])], ['./noah-identity-seal-server', { ...stub(['noahIdentitySealStore', 'noahIdentityStage']), noahIdentitySealEnabled: () => false }],
    ['./noah-registration-contract', stub(['agentRegistrationFields'])], ['./noah-hands-trust', stub(['createHandTrust'])], ['./noah-trust-server', { noahTrustService: () => ({ open: false }) }],
  ]);
  const { noahHandsRunner } = loadRouteFixture(new URL('../lib/noah-hands-server.ts', import.meta.url), deps);
  const { rule } = noahHandsRunner({});
  assert.equal(rule('earn.proposal.send', 'coconala-requests', false), 'allowed');
  assert.equal(rule('earn.proposal.send', 'coconala-requests', true), 'silent');
  assert.deepEqual(asked, [false, true]);
});

void test('同意の無い silent の売り場: 応募の文が「あなたが送る応募」に出て、知らせは 1 回。端末への受け渡しは 0 件。注意の欄は、今までどおり出る', async (t) => {
  const box = {};
  const f = fixture(t, { executors: { 'earn.sources.read': async () => ({ state: 'sent', summary: 'ok' }), 'earn.proposal.send': (ctx, args) => box.execute(ctx, args) } });
  const cipher = noahSnsCipher('cd'.repeat(32), NOAH_HAND_DISPATCH_CIPHER_INFO);
  const store = createNoahHandDispatchStore({ db: f.db });
  box.execute = createProposalDispatchExecutor({ store, cipher });
  const key = await sha256(newHandDeviceKey());
  await store.addDevice({ id: f.uuid(), ownerId: OWNER, name: 'Mac', keySha256: key, now: f.time() });
  const device = await store.deviceByKey(key);
  // 前からある 2 つの引数の渡し方（入口）でも、注意の欄の印が付く。
  const api = createNoahHandsApi({ open: true, authenticate: async () => OWNER, store: f.handsStore, agents: { get: async () => ({ plan: PLAN_H }) }, destinations: () => [], isOperator: async () => false, now: f.time, uuid: f.uuid,
    rule: (hand, id) => noahHandRule(hand, id, TODAY), dispatch: store, dispatchCipher: cipher });
  const view = async () => (await api(new Request(`https://noah.test/api/noah/hands?agentId=${AGENT}`))).json();
  await f.entrust(); await f.agree({ acks: [], destinations: DESTINATIONS }); await f.readAll(['coconala_100', 'coconala_101']);
  await f.round(reply(SEND('coconala_100')));
  let page = await view();
  assert.deepEqual(page.proposals.map((p) => p.url), ['https://coconala.com/requests/100']);
  assert.equal(page.destinations.find((d) => d.id === 'coconala-requests').needsAck, true);
  assert.equal(f.count('noah_standing_messages', "code = 'hands:proposal'"), 1);
  assert.deepEqual(await store.take(device, f.time(), async () => true), { job: null, closed: [] });
  // 同じ募集をもう一度書いても、増えない。後から注意に同意しても、前の応募は本人の一覧のまま（端末へ移らない）。
  await f.round(reply(SEND('coconala_100')));
  await f.agree({ acks: ACK, destinations: DESTINATIONS });
  assert.deepEqual(await store.take(device, f.time(), async () => true), { job: null, closed: [] });
  assert.deepEqual(f.rows('noah_hand_dispatches').map((r) => r.device_id), [null]);
  // 同意した委任状の下の、新しい応募は、端末へ渡る。
  await f.round(reply(SEND('coconala_101')));
  assert.ok((await store.take(device, f.time(), async () => true)).job);
  page = await view();
  assert.equal(f.rows('noah_hand_dispatches', 'device_id IS NOT NULL').length, 1);
  // 注意の欄の文: 入れない間に起きる事を、本当の動きのとおりに書く。6 つの言葉にある。
  const text = /\{t\('(この注意を読んで[^']+)'\)\}/u.exec(readFileSync(new URL('../components/noah-hands.tsx', import.meta.url), 'utf8'))[1];
  assert.match(text, /入れない間は、応募の文を作り、あなたが送ります/);
  for (const locale of ['en', 'zh-CN', 'ko', 'es', 'ar']) assert.notEqual(noahTranslate(locale, text), text, locale);
});

void test('前の版の同意: 注意の版が古ければ、本人が送る一覧へ。文の版が古ければ、送らない。箱で待っている間に版が上がった応募も、端末へ渡らない', async (t) => {
  const DDL140 = readFileSync(new URL('../drizzle/0140_noah_hand_applications.sql', import.meta.url), 'utf8');
  const OLD_ACK = 'noah-mandate-ack/2020-01-01', OLD_TEXT = 'noah-mandate/2020-01-01';
  for (const scopes of [false, true]) {
    const run = async ({ ackVersion = NOAH_MANDATE_ACK_VERSION, textVersion = NOAH_MANDATE_TEXT_VERSION, later } = {}) => {
      const box = {};
      const f = fixture(t, { executors: { 'earn.proposal.send': (ctx, args) => box.execute(ctx, args) } });
      if (scopes) f.sql.exec(DDL140);
      const store = createNoahHandDispatchStore({ db: f.db });
      box.execute = createProposalDispatchExecutor({ store, cipher: noahSnsCipher('cd'.repeat(32), NOAH_HAND_DISPATCH_CIPHER_INFO) });
      const key = await sha256(newHandDeviceKey());
      await store.addDevice({ id: f.uuid(), ownerId: OWNER, name: 'Mac', keySha256: key, now: f.time() });
      await f.entrust();
      const id = f.uuid(), now = f.time();
      const { mandateScopeStatement } = await import('../lib/noah-hand-terms.ts');
      await f.handsStore.agree({ id, ownerId: OWNER, agentId: AGENT, designDigest: await handDesignDigest(PLAN_H), hands: ['earn.proposal.send'], level: 'none', destinations: DESTINATIONS, future: 'auto', sendsPerDay: 10, signupsPerMonth: 5, mode: 'auto',
        acks: [{ destination: 'coconala-requests', version: ackVersion }], textVersion, agreedAt: now, expiresAt: handMonthsLater(now, 12) }, scopes ? [mandateScopeStatement(f.db, { mandateId: id, scope: { workKinds: ['csv-cleanup'], priceCapYen: 5000 }, months: 12, now })] : []);
      await f.readAll(['coconala_100']);
      await f.round(reply(SEND()));
      // 箱に入った後で版が上がった形: 委任状の行の版を、古い版に置き換えて作る（行を守る trigger は、試験の中だけで外す）。
      if (later) { f.sql.exec('DROP TRIGGER noah_mandates_frozen'); f.sql.prepare(`UPDATE noah_mandates SET ${later[0]} = ?`).run(later[1]); }
      const boxes = f.rows('noah_hand_dispatches').map((r) => (r.device_id ? 'device' : 'owner'));
      const taken = await store.take(await store.deviceByKey(key), now + 1, async () => true);
      const sent = f.sends()[0]; // 手の記録が無い時（委任状が無い物と同じに読まれて、手が 1 つも動かない）は null。
      return { call: sent?.slice(1) ?? null, boxes, job: !!taken.job, closed: taken.closed.length, waiting: (await store.ownerWaiting(OWNER, AGENT, now + 1)).length, after: sent?.[3] ?? null };
    };
    const label = scopes ? '範囲の表がある' : '範囲の表が無い';
    assert.deepEqual(await run(), { call: ['run', null, 'claimed'], boxes: ['device'], job: true, closed: 0, waiting: 0, after: 'claimed' }, label);
    assert.deepEqual(await run({ ackVersion: OLD_ACK }), { call: ['run', null, 'claimed'], boxes: ['owner'], job: false, closed: 0, waiting: 1, after: 'claimed' }, label);
    assert.deepEqual(await run({ textVersion: OLD_TEXT }), { call: null, boxes: [], job: false, closed: 0, waiting: 0, after: null }, label);
    // 版を上げる前に箱へ入った応募（最大 6 時間待つ）。
    assert.deepEqual(await run({ later: ['text_version', OLD_TEXT] }), { call: ['run', null, 'failed'], boxes: ['device'], job: false, closed: 1, waiting: 0, after: 'failed' }, label);
    assert.deepEqual(await run({ later: ['acks', JSON.stringify([{ destination: 'coconala-requests', version: OLD_ACK }])] }), { call: ['run', null, 'failed'], boxes: ['device'], job: false, closed: 1, waiting: 0, after: 'failed' }, label);
    // 本人が送る一覧の応募も、文の版が古い委任状の物は出さない。
    assert.equal((await run({ ackVersion: OLD_ACK, later: ['text_version', OLD_TEXT] })).waiting, 0, label);
  }
});
