// 委任状の範囲と期限（W-noah-job-fetch-16）。範囲は 5 つ: Agent・売り場・仕事の種類・金額の上限・期限。
// 手元の記憶の中の D1 だけ。実在の売り場への送信は 0（実行する役は、全部この中の偽物か、箱へ入れるだけの物）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { handsFixture, handLine, reply, proposal, OWNER, OTHER, AGENT, PLAN_H, MIN, HOUR, DAY } from './fixtures/noah/hands.mjs';
import { NOAH_EARN_CAPS } from '../lib/noah-hand-caps.ts';
import {
  NOAH_MANDATE_TERMS, createNoahHandTerms, mandateCoversProposal, mandateNoticeDelivered, mandateRenewable, mandateScopeInput, mandateScopeStatement, mandateTextNoticeKind, mandateWorkKinds, sweepMandateNotices,
} from '../lib/noah-hand-terms.ts';
import { handGate, handGateFailures } from '../lib/noah-hand-gate.ts';
import { noahHandRule } from '../lib/noah-hands-rule.ts';
import { NOAH_HANDS_LIMITS, NOAH_MANDATE_ACK_VERSION, NOAH_MANDATE_TEXT_VERSION, handDesignDigest, handMonthsLater, sha256 } from '../lib/noah-hands.ts';
import { NOAH_HAND_DISPATCH_CIPHER_INFO, createNoahHandDeviceApi, createNoahHandDispatchStore, createProposalDispatchExecutor, newHandDeviceKey } from '../lib/noah-hands-dispatch.ts';
import { createNoahHandsApi } from '../lib/noah-hands-api.ts';
import { createNoahHandsRunner } from '../lib/noah-hands-runner.ts';
import { NOAH_LOCALES } from '../lib/noah-i18n-core.ts';
import { SKY_GIG_OFFERS } from '../lib/sky-gig-offers.ts';
import { noahSnsCipher } from '../lib/noah-sns-accounts.ts';
import { noahTranslate } from '../lib/noah-i18n.ts';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from '../lib/owner-intent.ts';

/** 文字と数を、小さい順に並べる。 */
const order = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

const TODAY = '2026-12-14', ORIGIN = 'https://noah.test';
const read = (name) => readFileSync(new URL(`../drizzle/${name}`, import.meta.url), 'utf8');
const DDL95 = read('0095_noah_hand_dispatches.sql'), DDL140 = read('0140_noah_hand_applications.sql');
const ACK = [{ destination: 'coconala-requests', version: NOAH_MANDATE_ACK_VERSION }];
const KINDS = SKY_GIG_OFFERS.map((o) => o.id);
const SEND = (posting = 'coconala_100', extra) => handLine('earn.proposal.send', proposal(posting, extra));
const destination = (_hand, id) => (['coconala-requests', 'crowdworks-jobs'].includes(id) ? { level: 'none' } : null);

function fixture(t, { scopes = true, ...options } = {}) {
  const f = handsFixture(t, { rule: (hand, id, acked) => noahHandRule(hand, id, TODAY, undefined, { acked }), destination, ...options });
  for (const ddl of scopes ? [DDL95, DDL140] : [DDL95]) { f.sql.exec(ddl); f.sql.exec(ddl); }
  const terms = createNoahHandTerms({ db: f.db });
  /** 範囲の行つきの委任状を、保存の口で直に置く（期限を日で決めたい時）。 */
  async function agree({ agentId = AGENT, owner = OWNER, workKinds = KINDS, priceCapYen = 100_000, months = 12, expiresAt, mode = 'auto', acks = ACK, textVersion = NOAH_MANDATE_TEXT_VERSION, scope = true, sendsPerDay = 30 } = {}) {
    const id = f.uuid(), now = f.time();
    const plan = f.agents.get(`${owner}:${agentId}`)?.plan ?? PLAN_H;
    await f.handsStore.agree({
      id, ownerId: owner, agentId, designDigest: await handDesignDigest(plan), hands: ['earn.sources.read', 'earn.proposal.send'], level: 'none', destinations: ['coconala-requests', 'crowdworks-jobs'], future: 'auto',
      sendsPerDay, signupsPerMonth: 5, mode, acks, textVersion, agreedAt: now, expiresAt: expiresAt ?? handMonthsLater(now, months),
    }, scope ? [mandateScopeStatement(f.db, { mandateId: id, scope: { workKinds, priceCapYen }, months, now })] : []);
    return id;
  }
  const readAll = (ids, source = 'coconala-requests') => f.handsStore.putPostings({ ownerId: OWNER, agentId: AGENT, source, now: f.time(), postings: ids.map((posting) => ({ posting, propose: true, floorYen: 3000 })) });
  const sends = () => f.rows('noah_hand_calls', "hand = 'earn.proposal.send'").map((r) => [r.target_key, r.decision, r.reason, r.state]);
  /** その Agent の今の設計の digest（本物は lib/noah-hand-terms-server.ts）。 */
  const designDigest = async (o, id) => { const record = f.agents.get(`${o}:${id}`); return record ? handDesignDigest(record.plan) : null; };
  const sweep = (notice = f.engine.handNotice) => sweepMandateNotices({ terms: createNoahHandTerms({ db: f.db }), notice, designDigest, delivered: (o, a, k) => mandateNoticeDelivered(f.db, o, a, k), now: f.time });
  const notices = (where = "code LIKE 'hands:mandate-%'") => f.rows('noah_standing_messages', where).map((m) => m.code);
  return { ...f, terms, agree, readAll, sends, sweep, notices };
}
async function api(f, { owner = OWNER, deps = {} } = {}) {
  const handle = createNoahHandsApi({
    open: true, authenticate: async () => owner, store: f.handsStore, isOperator: async () => false, now: f.time, uuid: f.uuid, destinations: () => [],
    agents: { get: async (o, id) => { const record = f.agents.get(`${o}:${id}`); return record ? { plan: record.plan } : null; } },
    rule: (hand, id) => noahHandRule(hand, id, TODAY), terms: createNoahHandTerms({ db: f.db }), ...deps,
  });
  const scope = await ownerScopeFor(owner);
  return {
    get: async (agentId = AGENT) => (await handle(new Request(`${ORIGIN}/api/noah/hands?agentId=${agentId}`))).json(),
    post: async (body) => { const r = await handle(new Request(`${ORIGIN}/api/noah/hands`, { method: 'POST', body: JSON.stringify(body), headers: { Origin: ORIGIN, 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: scope } })); return { status: r.status, body: await r.json() }; },
  };
}
const agreeBody = (over = {}) => ({
  action: 'mandate.agree', agentId: AGENT, hands: ['earn.sources.read', 'earn.proposal.send'], level: 'none', destinations: ['coconala-requests', 'crowdworks-jobs'], future: 'auto',
  sendsPerDay: 10, signupsPerMonth: 5, months: 12, mode: 'auto', acks: ['coconala-requests'], textVersion: NOAH_MANDATE_TEXT_VERSION, ...over,
});

// ---------------- 範囲: 仕事の種類と、1 件の金額の上限 ----------------
void test('範囲の入力: 省くと、今ある種類の全部と、金額の上限の初めの値（候補）。合わない物は受けない', () => {
  assert.deepEqual(mandateWorkKinds().map((k) => k.id), KINDS);
  assert.ok(mandateWorkKinds().every((k) => k.label.length > 0));
  assert.deepEqual(mandateScopeInput(undefined, undefined), { workKinds: KINDS, priceCapYen: NOAH_MANDATE_TERMS.priceCapYenDefault });
  // 種類は、一覧の順に並べ直す。
  assert.deepEqual(mandateScopeInput([KINDS[3], KINDS[0]], 5000), { workKinds: [KINDS[0], KINDS[3]], priceCapYen: 5000 });
  for (const kinds of [[], ['nothing'], [KINDS[0], KINDS[0]], 'all', [1], null, [KINDS[0], 'bank.transfer']]) assert.equal(mandateScopeInput(kinds, 5000), null, JSON.stringify(kinds));
  for (const cap of [0, -1, 1.5, '5000', null, NOAH_HANDS_LIMITS.priceMaxYen + 1, Number.NaN]) assert.equal(mandateScopeInput([KINDS[0]], cap), null, String(cap));
  assert.deepEqual(mandateScopeInput([KINDS[0]], NOAH_HANDS_LIMITS.priceMaxYen)?.priceCapYen, NOAH_HANDS_LIMITS.priceMaxYen);
  // 範囲の表があるのに行が無い委任状（表を足す前に同意した物。scope は null）は、いつも外。表がまだ無い時（scope の鍵が無い）は、見ない。
  assert.equal(mandateCoversProposal({ scope: null }, { offer: 'csv-cleanup', priceYen: 1 }), false);
  assert.equal(mandateCoversProposal({}, { offer: 'x', priceYen: 9e9 }), true);
  const scope = { workKinds: ['csv-cleanup'], priceCapYen: 5000 };
  assert.equal(mandateCoversProposal({ scope }, { offer: 'csv-cleanup', priceYen: 5000 }), true);
  assert.equal(mandateCoversProposal({ scope }, { offer: 'csv-cleanup', priceYen: 5001 }), false);
  assert.equal(mandateCoversProposal({ scope }, { offer: 'slides', priceYen: 100 }), false);
});

void test('入口: 範囲の表がある時は scope が届き、同意は仕事の種類と金額の上限を、委任状と同じまとまりで置く', async (t) => {
  const f = fixture(t), a = await api(f);
  const empty = await a.get();
  assert.deepEqual(empty.scope, { workKinds: mandateWorkKinds(), priceCapYenDefault: 100_000, priceCapYenMax: 10_000_000, noticeDays: [30, 7], firstDays: 7, firstPerDay: 1, widen: false });
  // 範囲を省いた同意（表を当てる前に開いた画面から来る）は 409。本人に見せていない範囲を、黙って当てない。委任状も置かない。
  for (const over of [{}, { workKinds: KINDS }, { priceCapYen: 100_000 }]) assert.deepEqual(await a.post(agreeBody(over)), { status: 409, body: { error: '委任状の文が更新されました。読み直して同意してください。' } }, JSON.stringify(Object.keys(over)));
  assert.deepEqual([f.count('noah_mandates'), f.count('noah_hand_mandate_scopes')], [0, 0]);
  // 画面の初めの値（見えていて、本人が変えられる）のまま同意した時。
  const full = (over = {}) => agreeBody({ workKinds: empty.scope.workKinds.map((k) => k.id), priceCapYen: empty.scope.priceCapYenDefault, ...over });
  const first = await a.post(full());
  assert.equal(first.status, 200);
  const [m] = first.body.mandates;
  assert.deepEqual([m.workKinds, m.priceCapYen, m.term, m.renewable], [KINDS, 100_000, 1, false]);
  assert.deepEqual(f.rows('noah_hand_mandate_scopes').map((r) => [r.mandate_id, r.root_id, r.term, r.months, r.price_cap_yen]), [[m.id, m.id, 1, 12, 100_000]]);
  // 選んだ時は、そのとおり。前の委任状は止まり、範囲の行は消えずに残る。
  const second = await a.post(agreeBody({ workKinds: ['csv-cleanup', 'sheet-automation'], priceCapYen: 8000, months: 3 }));
  const live = second.body.mandates.find((x) => x.revokedAt === null);
  assert.deepEqual([live.workKinds, live.priceCapYen, live.term], [['sheet-automation', 'csv-cleanup'], 8000, 1]);
  assert.deepEqual([f.count('noah_mandates'), f.count('noah_mandates', 'revoked_at IS NULL'), f.count('noah_hand_mandate_scopes')], [2, 1, 2]);
  assert.equal(f.rows('noah_hand_mandate_scopes', 'mandate_id = ?', live.id)[0].months, 3);
  // 合わない範囲は 400 で、委任状も置かない（範囲の無い委任状を作る道は無い）。
  for (const over of [{ workKinds: [] }, { workKinds: ['nothing'] }, { priceCapYen: 0 }, { priceCapYen: 10_000_001 }, { workKinds: 'all' }, { scope: 1 }]) assert.equal((await a.post(full(over))).status, 400, JSON.stringify(over));
  assert.equal(f.count('noah_mandates'), 2);
  // 別の人には、範囲も委任状も見えない。
  assert.deepEqual((await (await api(f, { owner: OTHER })).get()).mandates, []);
});

void test('門: 仕事の種類の外・金額の上限の外は out_of_scope で、送らない。範囲の中は、初めての売り場でも聞かずに進む', async (t) => {
  const f = fixture(t);
  await f.entrust(); await f.agree({ workKinds: ['csv-cleanup'], priceCapYen: 5000 });
  await f.readAll(['coconala_100', 'coconala_101', 'coconala_102']); await f.readAll(['crowdworks_1'], 'crowdworks-jobs');
  await f.round(reply(SEND('coconala_100', { offer: 'slides' }), SEND('coconala_101', { priceYen: 5001 }), SEND('coconala_102', { priceYen: 5000 })));
  assert.deepEqual(f.sends(), [['coconala_100', 'ask', 'out_of_scope', 'skipped'], ['coconala_101', 'ask', 'out_of_scope', 'skipped'], ['coconala_102', 'run', null, 'sent']]);
  // 範囲の外の応募は、鍵も取らない。種類か金額だけが外の時は、進め方が auto でも、本人に 1 回だけ知らせる（R-noah-job-fetch-15）。何回続いても、同じ委任状・同じ相手なら増えない。
  assert.deepEqual(f.rows('noah_hand_applications').map((r) => r.posting), ['102']);
  assert.equal(f.count('noah_standing_messages', "code = 'hands:ask'"), 1);
  await f.round(reply(SEND('coconala_100', { offer: 'slides' }), SEND('coconala_101', { priceYen: 5001 })));
  assert.equal(f.count('noah_standing_messages', "code = 'hands:ask'"), 1);
  // 初めての売り場でも、範囲の中なら待たない（受入 14）。
  await f.round(reply(handLine('earn.proposal.send', proposal('crowdworks_1', { source: 'crowdworks-jobs' }))));
  assert.deepEqual(f.sends().at(-1), ['crowdworks_1', 'run', null, 'sent']);
  assert.equal(f.calls.filter((c) => c.hand === 'earn.proposal.send').length, 2);
  // 進め方が「範囲の外の時だけ聞く」の時は、動かさずに 1 回だけ知らせる。
  const g = fixture(t);
  await g.entrust(); await g.agree({ workKinds: ['csv-cleanup'], priceCapYen: 5000, mode: 'confirm' }); await g.readAll(['coconala_100', 'coconala_101']);
  for (let i = 0; i < 2; i += 1) await g.round(reply(SEND('coconala_100', { offer: 'slides' }), SEND('coconala_101', { priceYen: 9000 })));
  assert.deepEqual(g.sends().map((r) => r.slice(1)), Array.from({ length: 4 }, () => ['ask', 'out_of_scope', 'skipped']));
  assert.deepEqual([g.count('noah_standing_messages', "code = 'hands:ask'"), g.calls.length], [1, 0]);
});

void test('門: 聞くのは、欠けたのが種類か金額だけの時。手・相手・段の外と、ほかの条件も欠けた時は、auto では聞かない', async (t) => {
  const f = fixture(t);
  await f.agree({ workKinds: ['csv-cleanup'], priceCapYen: 5000 });
  const mandate = await f.handsStore.mandate(OWNER, AGENT), now = f.time();
  const gate = (over = {}, m = {}) => handGate({
    now, open: true, bound: true, ownerId: OWNER, hand: 'earn.proposal.send', args: proposal('coconala_100', { priceYen: 5001 }), destination: 'coconala-requests', target: { destination: 'coconala-requests', targetKey: 'coconala_100' }, level: 'none', known: true,
    design: { hands: ['earn.sources.read', 'earn.proposal.send'], digest: mandate.designDigest }, mandate: { ...mandate, ...m }, rule: 'allowed', brakes: [], previous: null, today: TODAY, offerFloorYen: () => 3000,
    posting: { decision: 'propose', floorYen: 3000, readAt: now }, registration: { attached: true, missing: [] }, counts: { sendsToday: 0, signupsThisMonth: 0, runsThisRun: 0 }, ...over,
  });
  assert.deepEqual(gate(), { decision: 'ask', reason: 'out_of_scope' });
  assert.deepEqual(gate({}, { scope: null }), { decision: 'ask', reason: 'out_of_scope' });
  assert.deepEqual(gate({}, { hands: ['earn.sources.read'] }), { decision: 'skip', reason: 'out_of_scope' });
  assert.deepEqual(gate({ known: false }), { decision: 'skip', reason: 'out_of_scope' });
  assert.deepEqual(gate({ level: 'contact' }), { decision: 'skip', reason: 'out_of_scope' });
  assert.deepEqual(gate({ brakes: ['all'] }), { decision: 'skip', reason: 'out_of_scope' });
  assert.deepEqual(gate({ counts: { sendsToday: 30, signupsThisMonth: 0, runsThisRun: 0 } }), { decision: 'skip', reason: 'out_of_scope' });
});

void test('門の後・鍵を取る前に「期限を延ばす」が入った時: 理由は revoked（数の上限と書かない）。送信も鍵も 0。次の回は、新しい委任状で動く', async (t) => {
  const f = fixture(t);
  await f.entrust(); const id = await f.agree({ expiresAt: f.time() + 5 * DAY });
  await f.readAll(['coconala_100']);
  const digest = f.rows('noah_mandates')[0].design_digest;
  const extend = () => f.terms.extend({ ownerId: OWNER, agentId: AGENT, mandateId: id, newId: f.uuid(), textVersion: NOAH_MANDATE_TEXT_VERSION, designDigest: digest, now: f.time() });
  const run = f.uuid(), sent = [];
  f.sql.prepare('UPDATE noah_standing_agents SET running_run_id = ?, running_since = ? WHERE owner_id = ? AND agent_id = ?').run(run, f.time(), OWNER, AGENT);
  const runner = createNoahHandsRunner({
    open: true, store: { ...f.handsStore, claim: async (...a) => { assert.equal(await extend(), 'extended'); return f.handsStore.claim(...a); } }, now: f.time, uuid: f.uuid, rule: () => 'allowed', destination: () => ({ level: 'none' }), registration: async () => ({ attached: true, missing: [] }),
    executors: { 'earn.proposal.send': async () => { sent.push(1); return { state: 'sent', summary: '' }; } }, log: () => undefined,
  });
  await runner.act({ ownerId: OWNER, agentId: AGENT, runId: run, plan: PLAN_H, uses: [{ hand: 'earn.proposal.send', args: proposal('coconala_100') }] });
  assert.deepEqual(f.sends(), [['coconala_100', 'skip', 'revoked', 'skipped']]);
  assert.deepEqual([sent.length, f.count('noah_hand_applications')], [0, 0]);
  f.sql.prepare('UPDATE noah_standing_agents SET running_run_id = NULL, running_since = NULL WHERE owner_id = ? AND agent_id = ?').run(OWNER, AGENT);
  await f.round(reply(SEND('coconala_100')));
  assert.deepEqual(f.sends().at(-1), ['coconala_100', 'run', null, 'sent']);
});

void test('範囲の行が無い委任状（表を足す前に同意した物）: 応募は 0 件。読む手は動く。同意し直すと、また動く', async (t) => {
  const f = fixture(t);
  await f.entrust(); await f.agree({ scope: false });
  assert.equal((await f.handsStore.mandate(OWNER, AGENT)).scope, null);
  await f.readAll(['coconala_100', 'coconala_101']);
  await f.round(reply(handLine('earn.sources.read', { source: 'coconala-requests' }), SEND('coconala_100', { priceYen: 9_000_000 }), SEND('coconala_101')));
  assert.deepEqual(f.sends().map((r) => [r[0], r[2], r[3]]), [['coconala_100', 'out_of_scope', 'skipped'], ['coconala_101', 'out_of_scope', 'skipped']]);
  assert.deepEqual([f.count('noah_hand_applications'), f.calls.map((c) => c.hand)], [0, ['earn.sources.read']]);
  await f.agree();
  await f.round(reply(SEND('coconala_101')));
  assert.deepEqual(f.sends().at(-1), ['coconala_101', 'run', null, 'sent']);
});

void test('範囲の外が 3 回続いたら、範囲を広げる案を 1 つ出す。範囲の中の手が 1 つ入れば、消える', async (t) => {
  const f = fixture(t), a = await api(f);
  await f.entrust(); await f.agree({ workKinds: ['csv-cleanup'], priceCapYen: 5000 });
  await f.readAll(['coconala_100', 'coconala_101', 'coconala_102', 'coconala_103']);
  await f.round(reply(SEND('coconala_100', { priceYen: 6000 }), SEND('coconala_101', { priceYen: 6000 })));
  assert.equal((await a.get()).scope.widen, false);
  // 読む手が間に入っても、続きは切れない（読む手は、範囲の外にならない）。
  await f.round(reply(handLine('earn.sources.read', { source: 'coconala-requests' }), SEND('coconala_102', { priceYen: 6000 }), handLine('earn.sources.read', { source: 'coconala-requests' })));
  assert.equal(NOAH_MANDATE_TERMS.widenStreak, 3);
  assert.equal((await a.get()).scope.widen, true);
  await f.round(reply(SEND('coconala_103')));
  assert.equal((await a.get()).scope.widen, false);
});

// ---------------- 期限 ----------------
void test('期限が切れた後の送信は 0 件: 新しい手は動かず、箱で待っていた応募も、端末にも本人の一覧にも出ない', async (t) => {
  const box = {};
  const f = fixture(t, { executors: { 'earn.proposal.send': (ctx, args) => box.execute(ctx, args) } });
  const cipher = noahSnsCipher('cd'.repeat(32), NOAH_HAND_DISPATCH_CIPHER_INFO);
  const store = createNoahHandDispatchStore({ db: f.db });
  box.execute = createProposalDispatchExecutor({ store, cipher });
  const key = newHandDeviceKey();
  await store.addDevice({ id: f.uuid(), ownerId: OWNER, name: 'Mac', keySha256: await sha256(key), now: f.time() });
  const device = createNoahHandDeviceApi({ open: true, store, cipher, registered: async () => true, now: f.time, enqueue: f.engine.enqueue, harm: async () => undefined });
  const take = async () => (await (await device(new Request(`${ORIGIN}/api/noah/hands/device`, { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: '{"action":"take"}' }))).json()).job;
  await f.entrust(); await f.agree({ expiresAt: f.time() + 2 * HOUR });
  await f.readAll(['coconala_100', 'coconala_101']);
  await f.round(reply(SEND('coconala_100')));
  assert.deepEqual(f.sends(), [['coconala_100', 'run', null, 'claimed']]);
  // 期限の 1 ms 前までは、渡る。期限を過ぎたら、渡らない（渡す文が、委任状の期限をもう一度見る）。
  f.advance(2 * HOUR);
  assert.equal(await take(), null);
  assert.deepEqual(f.rows('noah_hand_dispatches').map((r) => [r.state, r.payload_cipher]), [['expired', null]]);
  assert.deepEqual(f.sends(), [['coconala_100', 'run', null, 'failed']]);
  assert.deepEqual(await store.ownerWaiting(OWNER, AGENT, f.time()), []);
  // 期限の後の回: Agent が応募を書いても、手は 1 つも動かない。
  await f.round(reply(SEND('coconala_101')));
  assert.equal(f.rows('noah_hand_dispatches').length, 1);
  assert.equal(f.sends().filter((r) => r[3] === 'claimed' || r[3] === 'sent').length, 0);
  // 門も、期限ちょうどから expired。
  const mandate = await f.handsStore.mandate(OWNER, AGENT);
  const input = (now) => ({ now, open: true, bound: true, ownerId: OWNER, hand: 'earn.sources.read', args: { source: 'coconala-requests' }, destination: 'coconala-requests', target: null, level: 'none', known: true, design: { hands: ['earn.sources.read'], digest: mandate.designDigest }, mandate, rule: 'allowed', brakes: [], previous: null, today: TODAY, counts: { sendsToday: 0, signupsThisMonth: 0, runsThisRun: 0 } });
  assert.deepEqual(handGate(input(mandate.expiresAt - 1)), { decision: 'run', reason: null });
  assert.deepEqual(handGateFailures(input(mandate.expiresAt)).failures, ['expired']);
});

void test('期限の知らせ: 30 日前と 7 日前に 1 回ずつ。切れた時に 1 回。何回見回っても、増えない', async (t) => {
  const f = fixture(t);
  await f.entrust();
  const id = await f.agree({ months: 12 });
  const expires = f.rows('noah_mandates')[0].expires_at;
  const at = async (ms) => { f.set(ms); const marked = await f.sweep(); await f.sweep(); return marked; };
  assert.equal(await at(f.time()), 0);
  assert.equal(await at(expires - 30 * DAY - 1), 0);
  assert.equal(await at(expires - 30 * DAY), 1);
  assert.deepEqual(f.notices(), ['hands:mandate-soon']);
  assert.equal(await at(expires - 20 * DAY), 0);
  assert.equal(await at(expires - 7 * DAY - 1), 0);
  assert.equal(await at(expires - 7 * DAY), 1);
  assert.deepEqual(f.notices(), ['hands:mandate-soon', 'hands:mandate-soon']);
  assert.equal(await at(expires - 1), 0);
  assert.equal(await at(expires), 1);
  for (let i = 0; i < 3; i += 1) assert.equal(await at(expires + i * DAY), 0);
  assert.deepEqual(f.notices().toSorted(order), ['hands:mandate-expired', 'hands:mandate-soon', 'hands:mandate-soon']);
  assert.deepEqual(f.rows('noah_hand_mandate_notices').map((r) => [r.mandate_id, r.kind]).toSorted((x, y) => (x[1] < y[1] ? -1 : 1)), [[id, 'expired'], [id, 'soon-30'], [id, 'soon-7']]);
  // 知らせの行に、文は置かない（符号だけ）。画面は、符号から文を作る。
  assert.ok(f.rows('noah_standing_messages', "code LIKE 'hands:mandate-%'").every((m) => m.content_cipher === null && m.kind === 'notice'));
  const screen = readFileSync(new URL('../components/noah-standing.tsx', import.meta.url), 'utf8');
  for (const code of ['hands:mandate-soon', 'hands:mandate-expired']) {
    const text = new RegExp(`case '${code}': return '([^']+)';`).exec(screen)?.[1] ?? '';
    assert.match(text, /期限を延ばす/, code);
    assert.notEqual(noahTranslate('en', text), text, `辞書に無い: ${text}`);
  }
  assert.deepEqual([...NOAH_EARN_CAPS.mandateNoticeDays], [30, 7]);
});

void test('期限の知らせ: 遅れて見回った時は、いちばん急ぐ 1 つだけ。同意した時にもう幅の中だった日数は、知らせない。止めた委任状は知らせない', async (t) => {
  // 見回りを始めたのが、期限の 5 日前: 7 日前の知らせだけ。30 日前の知らせは、後からも出ない。
  const f = fixture(t);
  await f.entrust(); await f.agree({ months: 12 });
  const expires = f.rows('noah_mandates')[0].expires_at;
  f.set(expires - 5 * DAY);
  assert.equal(await f.sweep(), 1); assert.equal(await f.sweep(), 0);
  assert.deepEqual(f.rows('noah_hand_mandate_notices').map((r) => r.kind).toSorted(order), ['soon-30', 'soon-7']);
  assert.deepEqual(f.notices(), ['hands:mandate-soon']);
  // 期限が 1 か月の委任状: 同意した時に、もう 30 日の幅の中の時は、30 日前を知らせない（7 日前と、切れた時だけ）。
  const g = fixture(t);
  await g.entrust(); await g.agree({ expiresAt: g.time() + 20 * DAY });
  const end = g.rows('noah_mandates')[0].expires_at;
  assert.equal(await g.sweep(), 0);
  g.set(end - 7 * DAY); assert.equal(await g.sweep(), 1);
  g.set(end + MIN); assert.equal(await g.sweep(), 1); assert.equal(await g.sweep(), 0);
  assert.deepEqual(g.notices().toSorted(order), ['hands:mandate-expired', 'hands:mandate-soon']);
  // 本人が止めた委任状は、切れても知らせない。
  const h = fixture(t);
  await h.entrust(); await h.agree({ expiresAt: h.time() + 2 * DAY });
  await h.handsStore.revoke(OWNER, AGENT, h.time());
  h.advance(3 * DAY);
  assert.equal(await h.sweep(), 0);
  assert.deepEqual(h.notices(), []);
});

void test('期限の知らせ: 期限までが 31 日以下の委任状には、30 日前を知らせない（7 日前と、切れた時だけ）。32 日からは知らせる', async (t) => {
  assert.equal(NOAH_MANDATE_TERMS.shortTermDays, 31);
  for (const [days, codes] of [[28, 0], [30, 0], [31, 0], [32, 1]]) {
    const f = fixture(t);
    await f.entrust(); await f.agree({ expiresAt: f.time() + days * DAY });
    const end = f.rows('noah_mandates')[0].expires_at;
    f.set(end - 7 * DAY - 1); await f.sweep();
    assert.equal(f.notices().length, codes, `${days} 日`);
    f.set(end - 7 * DAY); assert.equal(await f.sweep(), 1, `${days} 日`);
    f.set(end); assert.equal(await f.sweep(), 1, `${days} 日`); assert.equal(await f.sweep(), 0);
    assert.equal(f.notices().length, codes + 2, `${days} 日`);
  }
  // 1 か月の委任状（28〜31 日）は、同意の翌日に鳴らない。
  const g = fixture(t);
  await g.entrust(); await g.agree({ months: 1 });
  g.advance(DAY + HOUR);
  assert.equal(await g.sweep(), 0);
  assert.deepEqual(g.notices(), []);
});

void test('出し直しが要る委任状: 返事に reagree が付き、延ばせるとは言わない。知らせも、出し直しを案内する。出し直すと消える', async (t) => {
  const causes = {
    // 文の版が上がった時だけ、期限が遠い間に、止まった知らせがある（次の試験）。切れた時の知らせと鍵が同じなので、切れた時には鳴らない。
    '文の版': { over: { textVersion: 'noah-mandate/2020-01-01' }, status: 409, stopped: 'hands:mandate-reagree' },
    '注意の版': { over: { acks: [{ destination: 'coconala-requests', version: 'noah-mandate-ack/2020-01-01' }] }, status: 409 },
    '範囲の行': { over: { scope: false }, status: 404 },
    '設計': { over: {}, status: 409, redesign: true },
  };
  for (const [name, { over, status, redesign, stopped = 'hands:mandate-expired-reagree' }] of Object.entries(causes)) {
    const f = fixture(t), a = await api(f);
    await f.entrust(); const id = await f.agree({ expiresAt: f.time() + 60 * DAY, ...over });
    if (redesign) f.agents.set(`${OWNER}:${AGENT}`, { name: '鳩', revision: 2, plan: { ...PLAN_H, summary: '別の設計' } });
    // 期限が遠い時も、近い時も、切れた後も、同じ。
    for (const days of [0, 40, 30]) {
      f.advance(days * DAY);
      const [m] = (await a.get()).mandates;
      assert.deepEqual([m.id, m.reagree, m.renewable ?? false], [id, true, false], `${name} ${days}`);
      await f.sweep();
    }
    // 延ばす口が断る物と、同じ物に付く。
    assert.equal((await a.post({ action: 'mandate.extend', agentId: AGENT, mandateId: id })).status, status, name);
    assert.deepEqual(f.notices().toSorted(order), [stopped, 'hands:mandate-soon-reagree'], name);
    // 出し直すと、印は消える。止めた前の委任状にも付かない。
    const done = await a.post(agreeBody({ workKinds: ['csv-cleanup'], priceCapYen: 5000 }));
    assert.equal(done.status, 200);
    assert.ok(done.body.mandates.every((m) => !('reagree' in m)), name);
  }
  // 今の版の委任状には、付かない。延ばせる時は、前と同じに renewable。
  const g = fixture(t), b = await api(g);
  await g.entrust(); await g.agree({ expiresAt: g.time() + 20 * DAY });
  const [m] = (await b.get()).mandates;
  assert.deepEqual(['reagree' in m, m.renewable], [false, true]);
  // 設計を読めない時は、出し直しを案内する（押せないボタンを案内しない）。知らせは失わない。
  g.advance(21 * DAY);
  assert.equal(await sweepMandateNotices({ terms: g.terms, notice: g.engine.handNotice, designDigest: async () => { throw new Error('down'); }, delivered: (o, x, k) => mandateNoticeDelivered(g.db, o, x, k), now: g.time }), 1);
  assert.deepEqual(g.notices(), ['hands:mandate-expired-reagree']);
  // 文: 出し直しの 2 つは、「期限を延ばす」を案内しない。全部の言葉にある。
  const screen = readFileSync(new URL('../components/noah-standing.tsx', import.meta.url), 'utf8');
  for (const code of ['hands:mandate-soon-reagree', 'hands:mandate-expired-reagree']) {
    const text = new RegExp(`case '${code}': return '([^']+)';`).exec(screen)?.[1] ?? '';
    assert.match(text, /もう一度同意してください/, code); assert.doesNotMatch(text, /延ばす/, code);
    for (const locale of NOAH_LOCALES.slice(1)) assert.notEqual(noahTranslate(locale, text), text, `${locale}: ${text}`);
  }
});

void test('文の版が上がって手が止まった時: 期限が遠くても、最初の見回りで 1 回だけ知らせる。出し直した後・別の人・注意の版だけの時・止めた時は 0 回', async (t) => {
  const OLD = 'noah-mandate/2020-01-01', CODE = 'hands:mandate-reagree', OLD_ACK = [{ destination: 'coconala-requests', version: 'noah-mandate-ack/2020-01-01' }];
  const f = fixture(t, { executors: { 'earn.sources.read': async () => ({ state: 'sent', summary: 'ok' }), 'earn.proposal.send': async () => assert.fail('送ってはいけない') } }), a = await api(f);
  await f.entrust(); await f.entrust({ owner: OTHER });
  const id = await f.agree({ textVersion: OLD }), other = await f.agree({ owner: OTHER });
  await f.readAll(['coconala_100']);
  assert.equal(await f.sweep(), 1);
  // 手は 1 つも動かない（委任状が無い物と同じ）。Agent が起きた時の知らせも、同じ鍵なので増えない。
  await f.round(reply(SEND()));
  assert.deepEqual([f.sends(), f.rows('noah_standing_messages', "code = 'hands:mandate'").length], [[], 0]);
  const told = () => f.rows('noah_standing_messages', 'code = ?', CODE).map((m) => [m.owner_id, m.agent_id, m.dedupe_key]);
  assert.deepEqual(told(), [[OWNER, AGENT, `hands:mandate:${id}`]]);
  for (let i = 0; i < 5; i += 1) { assert.equal(await f.sweep(), 0); f.advance(DAY); }
  assert.deepEqual([told().length, f.notices().length], [1, 1]);
  // 出し直した後は 0 回（前の委任状にも、新しい委任状にも）。今の版に同意している別の人にも 0 回。
  assert.equal((await a.post(agreeBody({ workKinds: ['csv-cleanup'], priceCapYen: 5000 }))).status, 200);
  for (let i = 0; i < 3; i += 1) { assert.equal(await f.sweep(), 0); f.advance(DAY); }
  assert.deepEqual([f.notices().length, f.count('noah_hand_mandate_notices', 'mandate_id = ?', other)], [1, 0]);
  // 知らせる前に出し直した・止めた時、注意の版だけが上がった時、範囲の行だけが無い時は、出さない。
  for (const [name, over, then] of [['出し直した', { textVersion: OLD }, (g) => g.agree()], ['止めた', { textVersion: OLD }, (g) => g.handsStore.revoke(OWNER, AGENT, g.time())],
    ['注意の版だけ', { acks: OLD_ACK }], ['範囲の行だけ', { scope: false }]]) {
    const g = fixture(t);
    await g.entrust(); await g.agree(over); await then?.(g);
    assert.deepEqual([await g.sweep(), g.notices()], [0, []], name);
  }
  // もう期限の幅に入っている時は、1 回にまとめる。次の 7 日前は、今までどおり。切れた時は、止まった事をもう知らせてあるので、印だけ置いて鳴らさない。切れた後に見回った時は、切れた知らせだけ。
  const h = fixture(t);
  await h.entrust(); await h.agree({ textVersion: OLD, expiresAt: h.time() + 60 * DAY });
  h.advance(30 * DAY); // ちょうど 30 日前
  assert.deepEqual([await h.sweep(), await h.sweep(), h.notices()], [1, 0, [CODE]]);
  h.advance(23 * DAY); assert.deepEqual([await h.sweep(), await h.sweep()], [1, 0]);
  h.advance(7 * DAY); assert.deepEqual([await h.sweep(), await h.sweep()], [1, 0]);
  assert.deepEqual(h.notices().toSorted(order), [CODE, 'hands:mandate-soon-reagree']);
  const late = fixture(t);
  await late.entrust(); await late.agree({ textVersion: OLD, expiresAt: late.time() + 2 * DAY });
  late.advance(3 * DAY);
  assert.deepEqual([await late.sweep(), await late.sweep(), late.notices()], [1, 0, ['hands:mandate-expired-reagree']]);
  // 入れられなかった時は、印を置かず、次の見回りで 1 回だけ入る。
  const lost = fixture(t);
  await lost.entrust(); await lost.agree({ textVersion: OLD });
  assert.equal(await lost.sweep(async () => undefined), 0);
  assert.deepEqual([await lost.sweep(), await lost.sweep(), lost.notices()], [1, 0, [CODE]]);
  // 範囲の表がまだ無い時は、何もしない。
  const bare = fixture(t, { scopes: false });
  await bare.entrust(); await bare.agree({ textVersion: OLD, scope: false });
  assert.deepEqual([await bare.sweep(), bare.notices()], [0, []]);
  // 種類の名前は、版ごとに違い、送った印の表の決まり（20 文字まで）に入る。今の版の名前は、切れずに全部入る。
  assert.equal(mandateTextNoticeKind(), `soon-v${NOAH_MANDATE_TEXT_VERSION.split('/')[1]}`);
  assert.notEqual(mandateTextNoticeKind('noah-mandate/2026-12-25'), mandateTextNoticeKind('noah-mandate/2026-12-25b'));
  assert.ok(mandateTextNoticeKind('noah-mandate/2026-12-25-long-name').length <= 20);
  // 文: 全部の言葉にある。押せない「期限を延ばす」は案内しない。
  const text = new RegExp(`case '${CODE}': return '([^']+)';`).exec(readFileSync(new URL('../components/noah-standing.tsx', import.meta.url), 'utf8'))?.[1] ?? '';
  assert.match(text, /手を止めました。.*もう一度同意してください/); assert.doesNotMatch(text, /延ばす/);
  for (const locale of NOAH_LOCALES.slice(1)) assert.notEqual(noahTranslate(locale, text), text, locale);
});

void test('千人の時: 文の版が上がった委任状が 120 あっても、見回りをくり返すと、全員に 1 回ずつ届く。期限が先に来る物を先に知らせる', async (t) => {
  const f = fixture(t);
  const owners = Array.from({ length: 120 }, (_, i) => `owner-${String(i).padStart(3, '0')}`);
  for (const [i, owner] of owners.entries()) {
    f.agents.set(`${owner}:${AGENT}`, { name: '鳩', revision: 1, plan: PLAN_H });
    await f.entrust({ owner });
    await f.agree({ owner, textVersion: 'noah-mandate/2020-01-01', expiresAt: f.time() + (300 - i) * DAY });
  }
  const rounds = [await f.sweep()];
  assert.deepEqual(f.rows('noah_standing_messages', "code = 'hands:mandate-reagree'").map((m) => m.owner_id).toSorted(order), owners.slice(70));
  for (let i = 0; i < 4; i += 1) rounds.push(await f.sweep());
  assert.deepEqual(rounds, [50, 50, 20, 0, 0]);
  assert.deepEqual(f.rows('noah_standing_messages', "code = 'hands:mandate-reagree'").map((m) => m.owner_id).toSorted(order), owners);
});

void test('同意し直しても、「あなたが送る応募」の文と一覧はそのまま残る。端末へは渡らない。本人が止めた後は、同意しても戻らない', async (t) => {
  const box = {}, cipher = noahSnsCipher('cd'.repeat(32), NOAH_HAND_DISPATCH_CIPHER_INFO);
  const start = async ({ textVersion } = {}) => {
    const f = fixture(t, { executors: { 'earn.proposal.send': (ctx, args) => box.execute(ctx, args) } });
    const store = createNoahHandDispatchStore({ db: f.db });
    box.execute = createProposalDispatchExecutor({ store, cipher });
    const a = await api(f, { deps: { dispatch: store, dispatchCipher: cipher } });
    await f.entrust(); await f.agree({ acks: [] }); await f.readAll(['coconala_100', 'coconala_101']);
    await f.round(reply(SEND()));
    if (textVersion) { f.sql.exec('DROP TRIGGER noah_mandates_frozen'); f.sql.prepare('UPDATE noah_mandates SET text_version = ?').run(textVersion); }
    f.advance(MIN);
    const again = async (over = {}) => { const r = await a.post(agreeBody({ workKinds: ['csv-cleanup'], priceCapYen: 5000, ...over })); assert.equal(r.status, 200); f.advance(MIN); return r.body; };
    return { ...f, store, a, again };
  };
  const f = await start();
  const before = (await f.a.get()).proposals;
  assert.equal(before.length, 1);
  // Mac をつないで、注意にも同意し直す（2 回）。文・期限・一覧は同じ。端末へは渡らず、行の形も変わらない。
  const key = newHandDeviceKey();
  await f.store.addDevice({ id: f.uuid(), ownerId: OWNER, name: 'Mac', keySha256: await sha256(key), now: f.time() });
  for (let i = 0; i < 2; i += 1) assert.deepEqual((await f.again()).proposals, before, `${i + 1} 回目`);
  const device = await f.store.deviceByKey(await sha256(key));
  assert.deepEqual(await f.store.take(device, f.time()), { job: null, closed: [] });
  assert.deepEqual(f.rows('noah_hand_dispatches').map((r) => [r.state, r.device_id]), [['waiting', null]]);
  // 別の人・別の Agent には出ない。ブレーキの間は出さず、外れたらまた出る。
  assert.deepEqual([await f.store.ownerWaiting(OTHER, AGENT, f.time()), (await f.a.get('b535ad77-8070-4019-9ed6-ba9ba224cd03')).proposals ?? []], [[], []]);
  await f.handsStore.setBrake({ id: f.uuid(), scope: `owner:${OWNER}`, reason: 'x', setBy: 'operator', now: f.time() });
  assert.deepEqual((await f.a.get()).proposals, []);
  await f.handsStore.clearBrake(`owner:${OWNER}`, f.time());
  // 残った応募に、1 回だけ答えられる。同じ募集へ、2 つ目は作らない。
  await f.round(reply(SEND()));
  assert.equal(f.count('noah_hand_dispatches'), 1);
  const report = { action: 'proposal.report', agentId: AGENT, callId: before[0].callId, result: 'sent' };
  const answered = await f.a.post(report);
  assert.deepEqual([answered.status, answered.body.proposals, (await f.a.post(report)).status], [200, [], 404]);
  // 文の版が古い間は出さず、出し直すと、また出る。
  const g = await start({ textVersion: 'noah-mandate/2020-01-01' });
  assert.deepEqual((await g.a.get()).proposals, []);
  assert.equal((await g.again()).proposals.length, 1);
  // 72 時間（候補）の期限は、延びない。
  g.advance(72 * HOUR); assert.deepEqual((await g.a.get()).proposals, []);
  // 本人が止めたら消える。その後に同意しても、もう一度同意し直しても、戻らない。
  const h = await start();
  await h.again();
  const stopped = await h.a.post({ action: 'mandate.revoke', agentId: AGENT });
  assert.deepEqual([stopped.status, stopped.body.proposals], [200, []]);
  h.advance(MIN);
  for (let i = 0; i < 2; i += 1) assert.deepEqual((await h.again()).proposals, []);
});

void test('仕事の種類の名前は、全部の言葉の辞書にある（英語の画面でも、何に同意するかが読める）', () => {
  assert.equal(mandateWorkKinds().length, SKY_GIG_OFFERS.length);
  for (const { label } of mandateWorkKinds()) for (const locale of NOAH_LOCALES.slice(1)) {
    const text = noahTranslate(locale, label);
    assert.ok(text && text !== label, `${locale}: ${label}`);
    if (locale !== 'zh-CN') assert.doesNotMatch(text, /[\u3040-\u30ff\u4e00-\u9fff]/u, `${locale}: ${label}`);
  }
});

void test('期限の知らせを失わない: 入れられなかった時は印を置かず、次の見回りで 1 回だけ入る。続けて任せていない Agent は、くり返さない', async (t) => {
  const f = fixture(t);
  await f.entrust(); await f.agree({ expiresAt: f.time() + 2 * DAY });
  f.advance(3 * DAY);
  // 知らせの口が、何も入れずに戻った・誤りで落ちた。
  assert.equal(await f.sweep(async () => undefined), 0);
  assert.equal(await f.sweep(async () => { throw new Error('down'); }), 0);
  assert.deepEqual([f.notices().length, f.count('noah_hand_mandate_notices')], [0, 0]);
  assert.equal(await f.sweep(), 1);
  // 知らせを入れた後、印を置く前に止まった形: 次の見回りは、もう一度入れるが、同じ鍵なので 1 行のまま。
  const g = fixture(t);
  await g.entrust(); const id = await g.agree({ expiresAt: g.time() + 2 * DAY });
  g.advance(3 * DAY);
  await g.engine.handNotice(OWNER, AGENT, 'hands:mandate-expired', `hands:mandate:${id}`);
  assert.equal(await g.sweep(), 1); assert.equal(await g.sweep(), 0);
  assert.deepEqual(g.notices(), ['hands:mandate-expired']);
  // 続けて任せていない Agent（知らせる先が無い）は、印だけ置いて、次からは見ない。
  const h = fixture(t);
  await h.agree({ expiresAt: h.time() + 2 * DAY });
  h.advance(3 * DAY);
  assert.equal(await h.sweep(), 1); assert.equal(await h.sweep(), 0);
  assert.deepEqual([h.notices().length, h.count('noah_hand_mandate_notices')], [0, 3]);
});

void test('千人の時: 期限が切れた委任状が 120 あっても、見回りをくり返すと、全員に 1 回ずつ届く', async (t) => {
  const f = fixture(t);
  const owners = Array.from({ length: 120 }, (_, i) => `owner-${String(i).padStart(3, '0')}`);
  for (const owner of owners) {
    f.agents.set(`${owner}:${AGENT}`, { name: '鳩', revision: 1, plan: PLAN_H });
    await f.entrust({ owner });
    await f.agree({ owner, expiresAt: f.time() + DAY });
  }
  f.advance(2 * DAY);
  const rounds = [];
  for (let i = 0; i < 5; i += 1) rounds.push(await f.sweep());
  assert.deepEqual(rounds, [50, 50, 20, 0, 0]);
  const got = f.rows('noah_standing_messages', "code = 'hands:mandate-expired'").map((m) => m.owner_id).toSorted(order);
  assert.deepEqual(got, owners);
});

// ---------------- 延ばす ----------------
void test('延ばす: 期限の知らせが出る幅に入ってから、1 回押すと 1 期ぶん延びる。同じ委任状に 2 回押しても、延びるのは 1 回分', async (t) => {
  const f = fixture(t), a = await api(f);
  await f.entrust();
  const first = (await a.post(agreeBody({ months: 12, workKinds: ['csv-cleanup'], priceCapYen: 7000 }))).body.mandates[0];
  // まだ幅に入っていない間は、延ばせない（何も変わらない）。
  assert.equal(mandateRenewable({ ...first, scope: {} }, f.time()), false);
  assert.equal((await a.post({ action: 'mandate.extend', agentId: AGENT, mandateId: first.id })).status, 409);
  f.set(first.expiresAt - 30 * DAY - 1);
  assert.equal((await a.post({ action: 'mandate.extend', agentId: AGENT, mandateId: first.id })).status, 409);
  assert.equal(f.count('noah_mandates'), 1);
  // 幅に入った。画面に「延ばせる」と出る。
  f.set(first.expiresAt - 30 * DAY);
  assert.equal((await a.get()).mandates[0].renewable, true);
  const done = await a.post({ action: 'mandate.extend', agentId: AGENT, mandateId: first.id });
  assert.equal(done.status, 200);
  const live = done.body.mandates.find((m) => m.revokedAt === null);
  assert.equal(live.expiresAt, handMonthsLater(first.expiresAt, 12));
  assert.deepEqual([live.workKinds, live.priceCapYen, live.term, live.renewable, live.hands, live.acks], [['csv-cleanup'], 7000, 2, false, first.hands, first.acks]);
  assert.notEqual(live.id, first.id);
  assert.deepEqual(f.rows('noah_hand_mandate_scopes', 'mandate_id = ?', live.id).map((r) => [r.root_id, r.term, r.months]), [[first.id, 2, 12]]);
  // 同じ委任状に、もう 1 回押す（2 つのタブ・押し直し・遅れて届いた 2 回目）: 何も変わらない。
  for (let i = 0; i < 3; i += 1) {
    const again = await a.post({ action: 'mandate.extend', agentId: AGENT, mandateId: first.id });
    assert.equal(again.status, 200);
    assert.equal(again.body.mandates.find((m) => m.revokedAt === null).expiresAt, live.expiresAt);
  }
  assert.deepEqual([f.count('noah_mandates'), f.count('noah_mandates', 'revoked_at IS NULL'), f.count('noah_hand_mandate_scopes')], [2, 1, 2]);
  // 延ばしたばかりの委任状は、まだ延ばせない（続けて押しても、2 期ぶんは延びない）。
  assert.equal((await a.post({ action: 'mandate.extend', agentId: AGENT, mandateId: live.id })).status, 409);
  // 延ばした後の委任状で、手は動く。
  await f.readAll(['coconala_100']);
  await f.round(reply(SEND('coconala_100', { dueOn: '2028-12-31' })));
  assert.deepEqual(f.sends().at(-1), ['coconala_100', 'run', null, 'sent']);
});

void test('延ばす: 同時に 2 回押しても、新しい委任状は 1 つ', async (t) => {
  const f = fixture(t);
  await f.entrust();
  const id = await f.agree({ expiresAt: f.time() + 10 * DAY, months: 6 });
  const digest = f.rows('noah_mandates')[0].design_digest;
  const press = () => createNoahHandTerms({ db: f.db }).extend({ ownerId: OWNER, agentId: AGENT, mandateId: id, newId: f.uuid(), textVersion: NOAH_MANDATE_TEXT_VERSION, designDigest: digest, now: f.time() });
  const outcomes = await Promise.all([press(), press(), press()]);
  assert.deepEqual(outcomes.toSorted(order), ['already', 'already', 'extended']);
  assert.deepEqual([f.count('noah_mandates'), f.count('noah_mandates', 'revoked_at IS NULL'), f.count('noah_hand_mandate_scopes')], [2, 1, 2]);
  // 範囲の表の守り: 同じ期の 2 行目は入らない。書き換え・削除はできない。
  const live = f.rows('noah_mandates', 'revoked_at IS NULL')[0];
  assert.equal(live.expires_at, handMonthsLater(f.time() + 10 * DAY, 6));
  const dup = (verb) => f.sql.prepare(`${verb} INTO noah_hand_mandate_scopes (mandate_id, root_id, term, months, work_kinds, price_cap_yen, created_at) VALUES (?, ?, 2, 6, '["x"]', 1, 1)`).run(f.uuid(), id);
  for (const verb of ['INSERT', 'INSERT OR REPLACE', 'REPLACE']) assert.equal(Number(dup(verb).changes), 0, verb);
  assert.throws(() => f.sql.exec('UPDATE noah_hand_mandate_scopes SET price_cap_yen = 9'), /append-only/);
  assert.throws(() => f.sql.exec('DELETE FROM noah_hand_mandate_scopes'), /append-only/);
  assert.throws(() => f.sql.prepare("INSERT OR REPLACE INTO noah_hand_mandate_scopes (mandate_id, root_id, term, months, work_kinds, price_cap_yen, created_at) VALUES (?, ?, 1, 6, '[\"x\"]', 1, 1)").run(id, id), /cannot be replaced/);
  assert.deepEqual(f.rows('noah_hand_mandate_scopes').map((r) => r.term).toSorted(order), [1, 2]);
});

void test('延ばす: 切れた後に押した時は、押した時から 1 期。止めた委任状・別の人・範囲の無い委任状・設計や文が変わった委任状は、延びない', async (t) => {
  const f = fixture(t), a = await api(f);
  await f.entrust();
  const id = await f.agree({ expiresAt: f.time() + DAY, months: 2 });
  f.advance(40 * DAY);
  assert.equal((await a.get()).mandates[0].renewable, true);
  // 別の人は、あるか無いかも分からない。
  assert.equal((await (await api(f, { owner: OTHER })).post({ action: 'mandate.extend', agentId: AGENT, mandateId: id })).status, 404);
  for (const mandateId of ['22222222-2222-4222-8222-222222222222', 'x', null]) assert.ok([400, 404].includes((await a.post({ action: 'mandate.extend', agentId: AGENT, mandateId })).status));
  assert.equal((await a.post({ action: 'mandate.extend', agentId: AGENT, mandateId: id, months: 12 })).status, 400);
  const done = await a.post({ action: 'mandate.extend', agentId: AGENT, mandateId: id });
  assert.equal(done.status, 200);
  assert.equal(done.body.mandates.find((m) => m.revokedAt === null).expiresAt, handMonthsLater(f.time(), 2));
  // 本人が止めた委任状は、延ばせない（止めた後に、押し直しの 2 回目が届いても、生き返らない）。
  const live = done.body.mandates.find((m) => m.revokedAt === null).id;
  f.advance(50 * DAY);
  await f.handsStore.revoke(OWNER, AGENT, f.time());
  assert.equal((await a.post({ action: 'mandate.extend', agentId: AGENT, mandateId: live })).status, 404);
  assert.equal(f.count('noah_mandates', 'revoked_at IS NULL'), 0);
  // 範囲の行が無い委任状（表を足す前に同意した物）は、延ばさずに、出し直してもらう。
  const old = await f.agree({ expiresAt: f.time() + DAY, scope: false });
  assert.equal((await a.post({ action: 'mandate.extend', agentId: AGENT, mandateId: old })).status, 404);
  // 文の版が変わった委任状・設計が変わった委任状は、読み直して出し直す（409）。
  const stale = await f.agree({ expiresAt: f.time() + DAY, textVersion: 'noah-mandate/old' });
  assert.equal((await a.post({ action: 'mandate.extend', agentId: AGENT, mandateId: stale })).status, 409);
  // 売り場の注意の版が変わった同意も、次の期へ写さない（W-noah-trust-notify-6: 前の版の同意は使えない）。
  const oldAck = await f.agree({ expiresAt: f.time() + DAY, acks: [{ destination: 'coconala-requests', version: 'noah-mandate-ack/2020-01-01' }] });
  assert.deepEqual(await a.post({ action: 'mandate.extend', agentId: AGENT, mandateId: oldAck }), { status: 409, body: { error: '委任状の文が更新されました。読み直して同意してください。' } });
  assert.deepEqual(f.rows('noah_mandates', 'revoked_at IS NULL').map((r) => r.id), [oldAck]);
  const kept = await f.agree({ expiresAt: f.time() + DAY });
  f.agents.set(`${OWNER}:${AGENT}`, { name: '鳩', revision: 2, plan: { ...PLAN_H, summary: '別の設計' } });
  assert.equal((await a.post({ action: 'mandate.extend', agentId: AGENT, mandateId: kept })).status, 409);
  assert.equal(f.rows('noah_mandates', 'revoked_at IS NULL')[0].id, kept);
  // 自分の物でない Agent は 404。
  assert.equal((await a.post({ action: 'mandate.extend', agentId: '22222222-2222-4222-8222-222222222222', mandateId: kept })).status, 404);
});

void test('延ばした時: 箱で待っていた応募は、延ばした委任状の下で続く。止めた時・出し直した時は、続かない', async (t) => {
  const cipher = noahSnsCipher('cd'.repeat(32), NOAH_HAND_DISPATCH_CIPHER_INFO);
  const setup = async () => {
    const box = {};
    const f = fixture(t, { executors: { 'earn.proposal.send': (ctx, args) => box.execute(ctx, args) } });
    const store = createNoahHandDispatchStore({ db: f.db });
    box.execute = createProposalDispatchExecutor({ store, cipher });
    const key = newHandDeviceKey();
    await store.addDevice({ id: f.uuid(), ownerId: OWNER, name: 'Mac', keySha256: await sha256(key), now: f.time() });
    const device = createNoahHandDeviceApi({ open: true, store, cipher, registered: async () => true, now: f.time, enqueue: f.engine.enqueue, harm: async () => undefined });
    const take = async () => (await (await device(new Request(`${ORIGIN}/api/noah/hands/device`, { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: '{"action":"take"}' }))).json()).job;
    await f.entrust();
    const id = await f.agree({ expiresAt: f.time() + 5 * HOUR, months: 1 });
    await f.readAll(['coconala_100']);
    await f.round(reply(SEND('coconala_100')));
    assert.deepEqual(f.sends(), [['coconala_100', 'run', null, 'claimed']]);
    const extend = () => f.terms.extend({ ownerId: OWNER, agentId: AGENT, mandateId: id, newId: f.uuid(), textVersion: NOAH_MANDATE_TEXT_VERSION, designDigest: f.rows('noah_mandates')[0].design_digest, now: f.time() });
    return { f, store, take, extend };
  };
  // 延ばす → 前の期限を過ぎても、渡る。
  const a = await setup();
  assert.equal(await a.extend(), 'extended');
  a.f.advance(5 * HOUR + MIN);
  assert.equal((await a.take())?.action.target, '100');
  // 延ばした後に本人が止めたら、渡らない。
  const b = await setup();
  assert.equal(await b.extend(), 'extended');
  await b.f.handsStore.revoke(OWNER, AGENT, b.f.time());
  assert.equal(await b.take(), null);
  assert.deepEqual(b.f.sends(), [['coconala_100', 'run', null, 'failed']]);
  // 延ばさずに出し直した（別の委任状）時は、前の委任状の応募は続かない（同意の範囲が変わったかもしれないため）。
  const c = await setup();
  await c.f.agree({ months: 12 });
  assert.equal(await c.take(), null);
  assert.deepEqual(c.f.sends(), [['coconala_100', 'run', null, 'failed']]);
  // 延ばさずに期限が切れた時も、続かない。
  const d = await setup();
  d.f.advance(5 * HOUR);
  assert.equal(await d.take(), null);
});

void test('範囲の表が無い時（migration を当てる前）: 延ばす操作は無い・同意は前の形・門は種類と金額を見ない', async (t) => {
  const f = fixture(t, { scopes: false }), a = await api(f);
  await f.entrust();
  const view = await a.get();
  assert.ok(!('scope' in view));
  assert.equal((await a.post(agreeBody({ workKinds: ['csv-cleanup'] }))).status, 400);
  const agreed = await a.post(agreeBody());
  assert.equal(agreed.status, 200);
  assert.deepEqual(Object.keys(agreed.body.mandates[0]), ['id', 'agentId', 'hands', 'level', 'destinations', 'sendsPerDay', 'signupsPerMonth', 'mode', 'future', 'acks', 'agreedAt', 'expiresAt', 'permanent', 'revokedAt']);
  assert.deepEqual(await a.post({ action: 'mandate.extend', agentId: AGENT, mandateId: agreed.body.mandates[0].id }), { status: 400, body: { error: '操作を確認してください。' } });
  assert.equal(await f.terms.extend({ ownerId: OWNER, agentId: AGENT, mandateId: agreed.body.mandates[0].id, newId: f.uuid(), textVersion: NOAH_MANDATE_TEXT_VERSION, designDigest: 'd'.repeat(64), now: f.time() }), 'none');
  assert.equal(await f.sweep(), 0);
  await f.readAll(['coconala_100']);
  await f.round(reply(SEND('coconala_100', { offer: 'slides', priceYen: 9_000_000 })));
  assert.notEqual(f.sends()[0][2], 'out_of_scope');
});
