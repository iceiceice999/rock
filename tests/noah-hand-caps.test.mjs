// 手の中心: 応募の鍵（同じ募集に 2 回応募しない）と、上限の表（R-noah-job-fetch-01 の「千人が使っても壊れない条件」）。
// 送り方を 1 つの関数で決める所は tests/noah-hand-send-mode.test.mjs。
// 手元の記憶の中の D1 だけ。実在の売り場への送信は 0（実行する役は、全部この中の偽物か、箱へ入れるだけの物）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { handsFixture, handLine, reply, proposal, OWNER, OTHER, AGENT, AGENT2, PLAN_H, HOUR, DAY } from './fixtures/noah/hands.mjs';
import { NOAH_EARN_CAPS, mandateNoticeWindowMs, prototypeLimit, venueApplicationLimit } from '../lib/noah-hand-caps.ts';
import { applicationKey, applicationUse } from '../lib/noah-hand-applications.ts';
import { handGate, handGateFailures } from '../lib/noah-hand-gate.ts';
import { noahHandRule } from '../lib/noah-hands-rule.ts';
import { NOAH_HANDS_LIMITS, NOAH_MANDATE_ACK_VERSION, NOAH_MANDATE_TEXT_VERSION, handMonthsLater } from '../lib/noah-hands.ts';
import { NOAH_HAND_DISPATCH_CIPHER_INFO, createNoahHandDeviceApi, createNoahHandDispatchStore, createProposalDispatchExecutor } from '../lib/noah-hands-dispatch.ts';
import { createNoahHandsApi } from '../lib/noah-hands-api.ts';
import { NOAH_STANDING_LIMITS } from '../lib/noah-standing-contract.ts';
import { noahSnsCipher } from '../lib/noah-sns-accounts.ts';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from '../lib/owner-intent.ts';

const TODAY = '2026-12-14';
const read = (name) => readFileSync(new URL(`../drizzle/${name}`, import.meta.url), 'utf8');
const DDL95 = read('0095_noah_hand_dispatches.sql'), DDL140 = read('0140_noah_hand_applications.sql');
const ACK = [{ destination: 'coconala-requests', version: NOAH_MANDATE_ACK_VERSION }];
const SEND = (posting = 'coconala_100', extra) => handLine('earn.proposal.send', proposal(posting, extra));
const CROWD = (posting) => handLine('earn.proposal.send', proposal(posting, { source: 'crowdworks-jobs' }));
const destination = (_hand, id) => (['coconala-requests', 'crowdworks-jobs'].includes(id) ? { level: 'none' } : null);
const DESTINATIONS = ['coconala-requests', 'crowdworks-jobs'];
/** 実行の印を付ける・外す（claim は、動いている実行の行だけを足す）。 */
const running = (f, agentId, runId) => f.sql.prepare('UPDATE noah_standing_agents SET running_run_id = ?, running_since = ? WHERE owner_id = ? AND agent_id = ?').run(runId, runId === null ? null : f.time(), OWNER, agentId);

/** 鍵の表（drizzle/0140）がある D1。keys: false は、migration を当てる前の D1。 */
function fixture(t, { keys = true, ...options } = {}) {
  const f = handsFixture(t, { rule: (hand, id, acked) => noahHandRule(hand, id, TODAY, undefined, { acked }), destination, ...options });
  for (const ddl of keys ? [DDL95, DDL140] : [DDL95]) { f.sql.exec(ddl); f.sql.exec(ddl); }
  const readAll = async (ids, source = 'coconala-requests', who = {}) => f.handsStore.putPostings({ ownerId: who.owner ?? OWNER, agentId: who.agentId ?? AGENT, source, now: f.time(), postings: ids.map((posting) => ({ posting, propose: true, floorYen: 3000 })) });
  const sends = (where = '1 = 1') => f.rows('noah_hand_calls', `hand = 'earn.proposal.send' AND ${where}`).map((r) => [r.target_key, r.decision, r.reason, r.state]);
  return { ...f, readAll, sends, keysOf: () => f.rows('noah_hand_applications').map((r) => [r.owner_id, r.venue, r.posting]) };
}

// ---------------- 上限の表 ----------------
void test('上限の表: 記録の表の 7 行と同じ数。凍らせてある。数字の説明に「候補」と書いてある', () => {
  assert.deepEqual(JSON.parse(JSON.stringify(NOAH_EARN_CAPS)), {
    applications: { windowMs: 24 * HOUR, rampDays: 7, rampPerWindow: 1, perWindow: 10 },
    draftsPerApplication: 10, prototypesPerDay: 10, ownersPerPosting: 3,
    wakesPerDay: { standard: 4, ownerMax: 12, earn: 12 },
    signupsPerMonth: 5, mandateMonths: 12, mandateNoticeDays: [30, 7],
  });
  assert.ok(Object.isFrozen(NOAH_EARN_CAPS) && Object.isFrozen(NOAH_EARN_CAPS.applications) && Object.isFrozen(NOAH_EARN_CAPS.wakesPerDay) && Object.isFrozen(NOAH_EARN_CAPS.mandateNoticeDays));
  // 表の中の項目は、どれも、すぐ上の説明に「候補」と書いてある。
  const source = readFileSync(new URL('../lib/noah-hand-caps.ts', import.meta.url), 'utf8');
  const body = source.slice(source.indexOf('export const NOAH_EARN_CAPS'), source.indexOf('});', source.indexOf('export const NOAH_EARN_CAPS')));
  for (const key of Object.keys(NOAH_EARN_CAPS)) {
    const at = body.indexOf(`\n  ${key}:`);
    assert.ok(at > 0, key);
    assert.match(body.slice(body.lastIndexOf('/**', at), at), /候補/, `${key}: 説明に「候補」が無い`);
  }
});

void test('上限の表を引く所: 委任状の初めの値・起きる回数・入口の返事が、表と同じ数', async (t) => {
  // lib/noah-hands.ts と lib/noah-standing-contract.ts は、ほかの担当も触る file なので、数を表から引く形にまだ直していない。食い違ったら、ここで落ちる。
  assert.equal(NOAH_HANDS_LIMITS.sendsPerDayDefault, NOAH_EARN_CAPS.applications.perWindow);
  assert.equal(NOAH_HANDS_LIMITS.signupsPerMonthDefault, NOAH_EARN_CAPS.signupsPerMonth);
  assert.equal(NOAH_HANDS_LIMITS.monthsDefault, NOAH_EARN_CAPS.mandateMonths);
  assert.ok(NOAH_EARN_CAPS.mandateMonths <= NOAH_HANDS_LIMITS.monthsMax && NOAH_EARN_CAPS.applications.perWindow <= NOAH_HANDS_LIMITS.sendsPerDayMax);
  assert.equal(NOAH_STANDING_LIMITS.dailyRunsDefault, NOAH_EARN_CAPS.wakesPerDay.standard);
  assert.equal(NOAH_STANDING_LIMITS.dailyRunsMax, NOAH_EARN_CAPS.wakesPerDay.ownerMax);
  assert.ok(NOAH_EARN_CAPS.wakesPerDay.earn <= NOAH_STANDING_LIMITS.dailyRunsMax);
  const f = fixture(t);
  const api = createNoahHandsApi({ open: true, authenticate: async () => OWNER, store: f.handsStore, agents: { get: async () => ({ plan: PLAN_H }) }, destinations: () => [], isOperator: async () => false, now: f.time });
  const { limits } = await (await api(new Request(`https://noah.test/api/noah/hands?agentId=${AGENT}`))).json();
  assert.deepEqual(limits, { sendsPerDayDefault: 10, sendsPerDayMax: 30, signupsPerMonthDefault: 5, signupsPerMonthMax: 10, repliesPerDay: 30, deliveriesPerDay: 10, monthsDefault: 12, monthsMax: 12 });
});

void test('応募の数: 始めの 7 日は 24 時間に 1 件。7 日ちょうどから 10 件。試作は、その日に出せる応募の数を超えない', () => {
  const now = Date.UTC(2026, 11, 25);
  assert.equal(venueApplicationLimit(null, now), 1);
  for (const [age, limit] of [[0, 1], [DAY, 1], [7 * DAY - 1, 1], [7 * DAY, 10], [400 * DAY, 10], [-DAY, 1]]) assert.equal(venueApplicationLimit(now - age, now), limit, String(age));
  for (const [sendable, limit] of [[0, 0], [1, 1], [9.9, 9], [10, 10], [11, 10], [-3, 0], [Number.NaN, 0], [Number.POSITIVE_INFINITY, 0]]) assert.equal(prototypeLimit(sendable), limit, String(sendable));
  assert.equal(mandateNoticeWindowMs(), 30 * DAY);
});

// ---------------- 応募の鍵 ----------------
void test('鍵の形: 売り場は売り場の印の ID、番号は募集の ID の `_` より後ろ。表に無い相手は null', () => {
  assert.deepEqual(applicationKey('coconala-requests', 'coconala_100'), { venue: 'coconala', posting: '100' });
  assert.deepEqual(applicationKey('coconala', 'coconala_100'), { venue: 'coconala', posting: '100' });
  assert.deepEqual(applicationKey('crowdworks-jobs', 'crowdworks_77'), { venue: 'crowdworks', posting: '77' });
  assert.deepEqual(applicationKey('upwork-jobs', '~01ab_cd'), { venue: 'upwork', posting: 'cd' });
  assert.deepEqual(applicationKey('upwork-jobs', 'plain'), { venue: 'upwork', posting: 'plain' });
  for (const [destination_, posting] of [['elsewhere', 'x_1'], ['coconala-requests', 'coconala_'], ['coconala-requests', `coconala_${'9'.repeat(121)}`], ['constructor', 'a_1']]) assert.equal(applicationKey(destination_, posting), null, posting);
});

void test('同じ募集に 2 回応募しない: 同じ回・次の回・別の Agent・失敗の後の、どれでも鍵は 1 つ。箱も 1 行', async (t) => {
  const box = {};
  const f = fixture(t, { executors: { 'earn.proposal.send': (ctx, args) => box.execute(ctx, args) } });
  const store = createNoahHandDispatchStore({ db: f.db });
  box.execute = createProposalDispatchExecutor({ store, cipher: noahSnsCipher('cd'.repeat(32), NOAH_HAND_DISPATCH_CIPHER_INFO) });
  await f.entrust(); await f.entrust({ agentId: AGENT2 });
  await f.agree({ acks: ACK, destinations: DESTINATIONS }); await f.agree({ agentId: AGENT2, acks: ACK, destinations: DESTINATIONS });
  await f.readAll(['coconala_100']); await f.readAll(['coconala_100'], 'coconala-requests', { agentId: AGENT2 });
  // 同じ回に 2 回書いても、1 つだけ。
  await f.round(reply(SEND(), SEND()));
  assert.deepEqual(f.sends().map((r) => [r[1], r[2], r[3]]), [['run', null, 'claimed'], ['skip', 'already', 'skipped']]);
  // 次の回と、同じ本人の別の Agent。
  await f.round(reply(SEND()));
  await f.round(reply(SEND()), { agentId: AGENT2 });
  assert.equal(f.sends("state <> 'skipped'").length, 1);
  assert.deepEqual(f.keysOf(), [[OWNER, 'coconala', '100']]);
  assert.equal(f.count('noah_hand_dispatches'), 1);
  // 送らずに閉じた（失敗）後も、同じ募集には出さない。
  f.advance(73 * HOUR);
  assert.equal((await store.sweep(f.time())).length, 1);
  assert.equal(f.sends("state = 'failed'").length, 1);
  await f.readAll(['coconala_100']);
  await f.round(reply(SEND()));
  assert.deepEqual(f.sends().at(-1).slice(1), ['skip', 'already', 'skipped']);
  assert.deepEqual([f.keysOf().length, f.count('noah_hand_dispatches')], [1, 1]);
  // 鍵と手の記録は、1 対 1。
  assert.equal(f.rows('noah_hand_applications')[0].call_id, f.rows('noah_hand_calls', "hand = 'earn.proposal.send' AND state <> 'skipped'")[0].id);
});

void test('同時に 2 つ来ても、鍵を取れるのは 1 つ。手の記録に行が無くても、鍵があれば出さない', async (t) => {
  const f = fixture(t);
  await f.entrust(); await f.entrust({ agentId: AGENT2 });
  const mandate = await f.agree({ acks: ACK, destinations: DESTINATIONS }), mandate2 = await f.agree({ agentId: AGENT2, acks: ACK, destinations: DESTINATIONS });
  // 2 つの Agent の実行の印を付ける（claim は、動いている実行の行だけを足す）。
  const runs = [f.uuid(), f.uuid()];
  running(f, AGENT, runs[0]); running(f, AGENT2, runs[1]);
  const now = f.time();
  const call = (agentId, runId, mandateId, posting, destination_ = 'coconala-requests') => ({
    id: f.uuid(), ownerId: OWNER, agentId, runId, seq: 0, hand: 'earn.proposal.send', destination: destination_, targetKey: posting, argsDigest: 'a'.repeat(64), mandateId, decision: 'run', reason: null, state: 'claimed', createdAt: now,
  });
  const guard = (mandateId) => ({ mandateId, now, brakeScopes: ['all'], sendsPerDay: 10, signupsPerMonth: 5, sendsSince: now - DAY, signupsSince: now - 30 * DAY });
  const won = await Promise.all([f.handsStore.claim(call(AGENT, runs[0], mandate, 'coconala_500'), guard(mandate)), f.handsStore.claim(call(AGENT2, runs[1], mandate2, 'coconala_500'), guard(mandate2))]);
  assert.deepEqual(won.filter(Boolean).length, 1);
  assert.deepEqual([f.keysOf().length, f.sends("state = 'claimed'").length], [1, 1]);
  // 鍵だけが在る募集（手の記録は別の売り場の ID の下に在る、という形を作る）: 門は already、claim も入らない。
  f.sql.prepare('INSERT INTO noah_hand_applications (owner_id, venue, posting, call_id, taken_at) VALUES (?, ?, ?, ?, ?)').run(OWNER, 'crowdworks', '900', f.uuid(), now - 8 * DAY);
  const use = await f.handsStore.application(OWNER, 'crowdworks-jobs', 'crowdworks_900', now);
  assert.deepEqual(use, { held: true, owners: 0, venueTaken: 0, venueFirstAt: now - 8 * DAY });
  assert.equal(await f.handsStore.claim({ ...call(AGENT, runs[0], mandate, 'crowdworks_900', 'crowdworks-jobs'), seq: 1 }, guard(mandate)), false);
  assert.equal(f.keysOf().length, 2);
});

void test('表の守り: 同じ鍵の 2 行目・書き換え・削除・REPLACE は、どれも入らない', (t) => {
  const f = fixture(t);
  const insert = (verb, owner, posting, call) => f.sql.prepare(`${verb} INTO noah_hand_applications (owner_id, venue, posting, call_id, taken_at) VALUES (?, 'coconala', ?, ?, 1)`).run(owner, posting, call);
  insert('INSERT', OWNER, '1', f.uuid());
  const call = f.rows('noah_hand_applications')[0].call_id;
  for (const verb of ['INSERT', 'INSERT OR REPLACE', 'REPLACE']) {
    assert.throws(() => insert(verb, OWNER, '1', f.uuid()), /taken once/);
    assert.throws(() => insert(verb, OTHER, '2', call), /taken once/, '1 つの手の記録は、鍵を 1 つだけ持つ');
  }
  assert.throws(() => f.sql.exec("UPDATE noah_hand_applications SET taken_at = 2"), /append-only/);
  assert.throws(() => f.sql.exec('DELETE FROM noah_hand_applications'), /append-only/);
  assert.deepEqual(f.rows('noah_hand_applications').map((r) => [r.call_id, r.taken_at]), [[call, 1]]);
  for (const bad of [['', 'coconala', '1'], [OWNER, '', '1'], [OWNER, 'coconala', ''], [OWNER, 'coconala', 'x'.repeat(121)]]) {
    assert.throws(() => f.sql.prepare('INSERT INTO noah_hand_applications (owner_id, venue, posting, call_id, taken_at) VALUES (?, ?, ?, ?, 1)').run(...bad, f.uuid()), /constraint/i);
  }
});

// ---------------- 数の上限 ----------------
void test('応募の上限: 1 つの売り場で、始めの 7 日は 24 時間に 1 件。超えた応募は鍵を取らず、次の日に出せる。別の売り場は別に数える', async (t) => {
  const f = fixture(t);
  await f.entrust(); await f.agree({ acks: ACK, destinations: DESTINATIONS, sendsPerDay: 30 });
  await f.readAll(['coconala_100', 'coconala_101', 'coconala_102']); await f.readAll(['crowdworks_7', 'crowdworks_8'], 'crowdworks-jobs');
  await f.round(reply(SEND('coconala_100'), SEND('coconala_101'), CROWD('crowdworks_7')));
  assert.deepEqual(f.sends(), [['coconala_100', 'run', null, 'sent'], ['coconala_101', 'skip', 'cap', 'skipped'], ['crowdworks_7', 'run', null, 'sent']]);
  assert.deepEqual(f.keysOf(), [[OWNER, 'coconala', '100'], [OWNER, 'crowdworks', '7']]);
  // 24 時間たつ前は、まだ出せない。たった後は、待っていた同じ募集を出せる（上限に当たった応募は、失敗にも、害の合図にもならない）。
  f.advance(23 * HOUR);
  await f.round(reply(SEND('coconala_101')));
  assert.deepEqual(f.sends().at(-1), ['coconala_101', 'skip', 'cap', 'skipped']);
  f.advance(HOUR + 1000);
  await f.round(reply(SEND('coconala_101'), SEND('coconala_102')));
  assert.deepEqual(f.sends().slice(-2), [['coconala_101', 'run', null, 'sent'], ['coconala_102', 'skip', 'cap', 'skipped']]);
  assert.equal(f.count('noah_hand_brakes'), 0);
  assert.equal(f.sends("state IN ('failed', 'unknown')").length, 0);
});

void test('応募の上限: 始めの 7 日の後は、24 時間に 10 件。11 件目は次の日まで待つ。委任状の数が小さい時は、小さい方', async (t) => {
  const f = fixture(t);
  await f.entrust(); const mandate = await f.agree({ acks: ACK, destinations: DESTINATIONS, sendsPerDay: 30 });
  const ids = Array.from({ length: 12 }, (_, i) => `coconala_${String(200 + i)}`);
  const LATER = { dueOn: '2027-03-31' };
  await f.readAll(['coconala_100']);
  await f.round(reply(SEND('coconala_100')));
  assert.equal(f.keysOf().length, 1);
  // 最初の応募から 7 日たった。
  f.advance(7 * DAY);
  await f.readAll(ids);
  for (let i = 0; i < 12; i += 3) await f.round(reply(...ids.slice(i, i + 3).map((id) => SEND(id, LATER))));
  const done = f.sends().filter((r) => ids.includes(r[0]));
  assert.deepEqual(done.map((r) => r[2]), [...Array.from({ length: 10 }, () => null), 'cap', 'cap']);
  assert.equal(f.keysOf().length, 11);
  // 門の先の確かめと、claim の文は、同じ数で止まる（門を通さずに claim を呼んでも、11 件目は入らない）。
  const run = f.uuid();
  running(f, AGENT, run);
  const now = f.time();
  const direct = await f.handsStore.claim({ id: f.uuid(), ownerId: OWNER, agentId: AGENT, runId: run, seq: 0, hand: 'earn.proposal.send', destination: 'coconala-requests', targetKey: 'coconala_999', argsDigest: 'a'.repeat(64), mandateId: mandate, decision: 'run', reason: null, state: 'claimed', createdAt: now },
    { mandateId: mandate, now, brakeScopes: ['all'], sendsPerDay: 30, signupsPerMonth: 5, sendsSince: now - DAY, signupsSince: now - 30 * DAY });
  assert.equal(direct, false);
  // 次の日は、また出せる。
  running(f, AGENT, null);
  f.advance(DAY + 1000);
  await f.readAll(ids);
  await f.round(reply(SEND(ids[10], LATER)));
  assert.deepEqual(f.sends().at(-1), [ids[10], 'run', null, 'sent']);
  // 委任状の 24 時間の数（本人が選んだ数）が小さい時は、そちらで止まる。
  const g = fixture(t);
  await g.entrust(); await g.agree({ acks: ACK, destinations: DESTINATIONS, sendsPerDay: 0 }); await g.readAll(['coconala_100']);
  await g.round(reply(SEND()));
  assert.deepEqual(g.sends(), [['coconala_100', 'skip', 'cap', 'skipped']]);
  assert.equal(g.keysOf().length, 0);
});

void test('同じ募集に応募できる人は 3 人まで。4 人目は鍵を取らず、失敗にも害の合図にもならない', async (t) => {
  const f = fixture(t);
  await f.entrust(); await f.agree({ acks: ACK, destinations: DESTINATIONS }); await f.readAll(['coconala_100', 'coconala_300']);
  for (const who of ['a', 'b', 'c']) f.sql.prepare('INSERT INTO noah_hand_applications (owner_id, venue, posting, call_id, taken_at) VALUES (?, ?, ?, ?, ?)').run(`owner-${who}`, 'coconala', '100', f.uuid(), f.time());
  assert.deepEqual(await f.handsStore.application(OWNER, 'coconala-requests', 'coconala_100', f.time()), { held: false, owners: 3, venueTaken: 0, venueFirstAt: null });
  for (let i = 0; i < 4; i += 1) await f.round(reply(SEND('coconala_100')));
  assert.deepEqual(f.sends().map((r) => r.slice(1)), Array.from({ length: 4 }, () => ['skip', 'cap', 'skipped']));
  assert.deepEqual([f.keysOf().filter((k) => k[0] === OWNER).length, f.count('noah_hand_brakes'), f.calls.length], [0, 0, 0]);
  // 門を通さずに claim を呼んでも、4 人目は入らない。
  const run = f.uuid(), now = f.time(), mandate = f.rows('noah_mandates')[0].id;
  running(f, AGENT, run);
  const claim = (posting) => f.handsStore.claim({ id: f.uuid(), ownerId: OWNER, agentId: AGENT, runId: run, seq: posting === 'coconala_100' ? 0 : 1, hand: 'earn.proposal.send', destination: 'coconala-requests', targetKey: posting, argsDigest: 'a'.repeat(64), mandateId: mandate, decision: 'run', reason: null, state: 'claimed', createdAt: now },
    { mandateId: mandate, now, brakeScopes: ['all'], sendsPerDay: 10, signupsPerMonth: 5, sendsSince: now - DAY, signupsSince: now - 30 * DAY });
  assert.equal(await claim('coconala_100'), false);
  // 2 人しか鍵を持っていない募集は、取れる。
  for (const who of ['a', 'b']) f.sql.prepare('INSERT INTO noah_hand_applications (owner_id, venue, posting, call_id, taken_at) VALUES (?, ?, ?, ?, ?)').run(`owner-${who}`, 'coconala', '300', f.uuid(), f.time());
  assert.equal(await claim('coconala_300'), true);
});

void test('送らずに閉じた応募は、3 人の枠にも、売り場の 24 時間の数にも数えない。結果不明と送った物は数える。本人の 2 回目は、変わらず出ない', async (t) => {
  const f = fixture(t);
  await f.entrust(); await f.agree({ acks: ACK, destinations: DESTINATIONS }); await f.readAll(['coconala_100', 'coconala_101', 'coconala_102']);
  /** ほかの人の手の記録と鍵を 1 組置く。 */
  const taken = (owner, posting, state) => {
    const id = f.uuid();
    f.sql.prepare(`INSERT INTO noah_hand_calls (id, owner_id, agent_id, run_id, seq, hand, destination, target_key, args_digest, mandate_id, decision, reason, state, created_at, settled_at)
      VALUES (?, ?, ?, ?, 0, 'earn.proposal.send', 'coconala-requests', ?, ?, NULL, 'run', NULL, ?, ?, ?)`).run(id, owner, AGENT, f.uuid(), `coconala_${posting}`, 'b'.repeat(64), state, f.time(), state === 'claimed' ? null : f.time());
    f.sql.prepare('INSERT INTO noah_hand_applications (owner_id, venue, posting, call_id, taken_at) VALUES (?, ?, ?, ?, ?)').run(owner, 'coconala', posting, id, f.time());
  };
  for (const [i, state] of ['failed', 'failed', 'failed', 'sent', 'unknown'].entries()) taken(`owner-${i}`, '100', state);
  for (const [i, state] of ['claimed', 'sent', 'unknown'].entries()) taken(`owner-${i}`, '101', state);
  assert.equal((await f.handsStore.application(OWNER, 'coconala-requests', 'coconala_100', f.time())).owners, 2);
  assert.equal((await f.handsStore.application(OWNER, 'coconala-requests', 'coconala_101', f.time())).owners, 3);
  await f.round(reply(SEND('coconala_101'), SEND('coconala_100')));
  assert.deepEqual(f.sends(`owner_id = '${OWNER}'`).map((r) => [r[0], r[2], r[3]]), [['coconala_101', 'cap', 'skipped'], ['coconala_100', null, 'sent']]);
  // 売り場の 24 時間の数（始めの 7 日は 1 件）: 送らずに閉じた後は、同じ日に、別の募集へ出せる。閉じた募集へは、もう出せない。
  const states = [];
  const g = fixture(t, { executors: { 'earn.proposal.send': async () => ({ state: states.shift(), summary: '' }) } });
  await g.entrust(); await g.agree({ acks: ACK, destinations: DESTINATIONS }); await g.readAll(['coconala_100', 'coconala_101', 'coconala_102']);
  states.push('failed', 'sent');
  await g.round(reply(SEND('coconala_100'), SEND('coconala_101'), SEND('coconala_102')));
  assert.deepEqual(g.sends(), [['coconala_100', 'run', null, 'failed'], ['coconala_101', 'run', null, 'sent'], ['coconala_102', 'skip', 'cap', 'skipped']]);
  await g.round(reply(SEND('coconala_100')));
  assert.deepEqual(g.sends().at(-1), ['coconala_100', 'skip', 'already', 'skipped']);
  assert.deepEqual(await g.handsStore.application(OWNER, 'coconala-requests', 'coconala_100', g.time()), { held: true, owners: 0, venueTaken: 1, venueFirstAt: g.time() });
  // 結果不明は、送ったかもしれないので数える。
  const h = fixture(t, { executors: { 'earn.proposal.send': async () => ({ state: 'unknown', summary: '' }) } });
  await h.entrust(); await h.agree({ acks: ACK, destinations: DESTINATIONS }); await h.readAll(['coconala_100', 'coconala_101']);
  await h.round(reply(SEND('coconala_100'), SEND('coconala_101')));
  assert.deepEqual(h.sends().map((r) => r[2]), [null, 'cap']);
});

void test('門の先の確かめ: 鍵を持っている → already。人数か売り場の数に達した → cap。様子が無い時（表が無い時）は、前と同じ', async () => {
  const now = Date.UTC(2026, 11, 14, 3);
  const mandate = { id: 'm', ownerId: OWNER, agentId: AGENT, designDigest: 'd'.repeat(64), hands: ['earn.proposal.send'], level: 'none', destinations: ['coconala-requests'], future: 'auto', sendsPerDay: 10, signupsPerMonth: 5, mode: 'auto', acks: [], textVersion: NOAH_MANDATE_TEXT_VERSION, agreedAt: now - 1000, expiresAt: handMonthsLater(now, 12), revokedAt: null };
  const input = (application) => ({
    now, open: true, bound: true, ownerId: OWNER, hand: 'earn.proposal.send', args: proposal(), destination: 'coconala-requests', target: { destination: 'coconala-requests', targetKey: 'coconala_100' }, level: 'none', known: true,
    design: { hands: ['earn.proposal.send'], digest: 'd'.repeat(64) }, mandate, rule: 'allowed', brakes: [], previous: null, today: '2026-12-14', offerFloorYen: () => 3000,
    posting: { decision: 'propose', floorYen: 3000, readAt: now - 1000 }, registration: { attached: true, missing: [] }, counts: { sendsToday: 0, signupsThisMonth: 0, runsThisRun: 0 }, ...(application === undefined ? {} : { application }),
  });
  const free = { held: false, owners: 0, venueTaken: 0, venueFirstAt: null };
  for (const none of [undefined, null]) assert.deepEqual(handGate(input(none)), { decision: 'run', reason: null });
  assert.deepEqual(handGate(input(free)), { decision: 'run', reason: null });
  assert.deepEqual(handGateFailures(input({ ...free, held: true })).failures, ['already']);
  assert.deepEqual(handGateFailures(input({ ...free, owners: 2 })).failures, []);
  assert.deepEqual(handGateFailures(input({ ...free, owners: 3 })).failures, ['cap']);
  assert.deepEqual(handGateFailures(input({ ...free, venueTaken: 1 })).failures, ['cap'], '始めの 7 日は 1 件');
  assert.deepEqual(handGateFailures(input({ ...free, venueTaken: 1, venueFirstAt: now - 6 * DAY })).failures, ['cap']);
  assert.deepEqual(handGateFailures(input({ ...free, venueTaken: 9, venueFirstAt: now - 7 * DAY })).failures, []);
  assert.deepEqual(handGateFailures(input({ ...free, venueTaken: 10, venueFirstAt: now - 7 * DAY })).failures, ['cap']);
});

// ---------------- migration を当てる前・設定が閉じている時 ----------------
void test('表が無い時（migration を当てる前）と、設定が閉じている時: 入口の返事は、前と 1 文字も変わらない', async (t) => {
  // tests/fixtures/noah/hands-replies-before-0140.json は、この変更を合わせる前の土台（c260e31a6）で、下と同じ筋書きを流して控えた返事。
  // その後、受注の後の手を合わせた時に取り直した。前の控えとの違いは、台帳の connected と、受注の後の 3 つの手の行と、limits の repliesPerDay・deliveriesPerDay だけ。
  // ほかの変更が、わざと入口の返事を変えた時だけ、その変更の中で控えを取り直す（NOAH_HANDS_REPLIES_WRITE=1 を付けて、この試験だけを流す）。
  const file = new URL('./fixtures/noah/hands-replies-before-0140.json', import.meta.url);
  const before = JSON.parse(readFileSync(file, 'utf8'));
  const box = {};
  const f = handsFixture(t, {
    rule: (hand, id, acked) => noahHandRule(hand, id, TODAY, undefined, { acked }),
    destination: (_hand, id) => (['coconala-requests', 'crowdworks-jobs'].includes(id) ? { level: 'none' } : id === 'test-site' ? { level: 'contact' } : null),
    executors: { 'earn.sources.read': async () => ({ state: 'sent', summary: 'ok' }), 'registration.start': async () => ({ state: 'sent', summary: '' }), 'earn.proposal.send': (ctx, args) => box.execute(ctx, args) },
  });
  f.sql.exec(DDL95);
  const cipher = noahSnsCipher('cd'.repeat(32), NOAH_HAND_DISPATCH_CIPHER_INFO);
  const dispatch = createNoahHandDispatchStore({ db: f.db });
  box.execute = createProposalDispatchExecutor({ store: dispatch, cipher });
  const { createNoahHandTerms } = await import('../lib/noah-hand-terms.ts');
  const make = (open) => createNoahHandsApi({
    open, authenticate: async () => OWNER, store: f.handsStore, agents: { get: async (o, id) => (o === OWNER && id === AGENT ? { plan: PLAN_H } : null) },
    destinations: () => [{ id: 'test-site', level: 'contact' }], isOperator: async () => false, now: f.time, uuid: f.uuid,
    rule: (hand, id) => noahHandRule(hand, id, TODAY), dispatch, dispatchCipher: cipher, terms: createNoahHandTerms({ db: f.db }),
  });
  const api = make(true), shut = make(false), scope = await ownerScopeFor(OWNER), ORIGIN = 'https://noah.test';
  const get = async (h, q = `?agentId=${AGENT}`) => { const r = await h(new Request(`${ORIGIN}/api/noah/hands${q}`)); return [r.status, await r.text()]; };
  const post = async (h, body) => { const r = await h(new Request(`${ORIGIN}/api/noah/hands`, { method: 'POST', body: JSON.stringify(body), headers: { Origin: ORIGIN, 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: scope } })); return [r.status, await r.text()]; };
  const agree = { action: 'mandate.agree', agentId: AGENT, hands: ['earn.sources.read', 'earn.proposal.send'], level: 'contact', destinations: ['coconala-requests', 'crowdworks-jobs', 'test-site'], future: 'auto', sendsPerDay: 10, signupsPerMonth: 5, months: 12, mode: 'auto', acks: ['coconala-requests'], textVersion: NOAH_MANDATE_TEXT_VERSION };
  const out = {};
  out.closedGet = await get(shut); out.closedPost = await post(shut, agree);
  await f.entrust();
  out.empty = await get(api);
  out.emptyAll = await get(api, '');
  out.agree = await post(api, agree);
  out.extra = await post(api, { ...agree, workKinds: ['csv-cleanup'], priceCapYen: 100000 });
  out.extend = await post(api, { action: 'mandate.extend', agentId: AGENT, mandateId: '00000000-0000-4000-8000-000000000001' });
  await f.read(['coconala_100']);
  await f.handsStore.putPostings({ ownerId: OWNER, agentId: AGENT, source: 'crowdworks-jobs', now: f.time(), postings: [{ posting: 'crowdworks_77', propose: true, floorYen: 3000 }] });
  await f.round(reply(handLine('earn.sources.read', { source: 'coconala-requests' }), handLine('earn.proposal.send', proposal('coconala_100')), handLine('earn.proposal.send', proposal('crowdworks_77', { source: 'crowdworks-jobs' }))));
  await f.round(reply(handLine('earn.proposal.send', proposal('coconala_100'))));
  out.busy = await get(api);
  out.rows = JSON.stringify({ calls: f.rows('noah_hand_calls').map((r) => [r.seq, r.hand, r.destination, r.target_key, r.decision, r.reason, r.state]), boxes: f.rows('noah_hand_dispatches').map((r) => [r.state, r.device_id, r.expires_at - r.created_at]), mandates: f.rows('noah_mandates').length, events: f.count('noah_standing_events'), messages: f.rows('noah_standing_messages').map((m) => m.code) });
  out.revoke = await post(api, { action: 'mandate.revoke', agentId: AGENT });
  if (process.env.NOAH_HANDS_REPLIES_WRITE === '1') { writeFileSync(file, JSON.stringify(out, null, 1)); return; }
  assert.deepEqual(Object.keys(out), Object.keys(before));
  for (const key of Object.keys(before)) assert.deepEqual(out[key], before[key], key);
  // 鍵の表が無い D1 では、様子は「無い」。期限の見回りは、何も書かない。端末の口も、前と同じに動く。
  assert.equal(await applicationUse(f.db, OWNER, { venue: 'coconala', posting: '100' }, f.time()), null);
  assert.equal(await f.handsStore.application(OWNER, 'coconala-requests', 'coconala_100', f.time()), null);
  assert.deepEqual(await createNoahHandTerms({ db: f.db }).due(f.time() + 400 * DAY), []);
  assert.equal(await createNoahHandTerms({ db: f.db }).ready(), false);
  const device = createNoahHandDeviceApi({ open: true, store: dispatch, cipher, registered: async () => true, now: f.time, enqueue: f.engine.enqueue, harm: async () => undefined });
  assert.equal((await device(new Request(`${ORIGIN}/api/noah/hands/device`, { method: 'POST', headers: { Authorization: `Bearer ${'ab'.repeat(32)}`, 'Content-Type': 'application/json' }, body: '{"action":"take"}' }))).status, 401);
});

void test('migration 0140: 2 回流しても定義は変わらない。前からある表の定義も変わらない', (t) => {
  const f = handsFixture(t);
  f.sql.exec(DDL95);
  const schema = () => f.sql.prepare("SELECT type, name, tbl_name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type, name").all().map((r) => ({ ...r }));
  const before = schema();
  f.sql.exec(DDL140);
  const once = schema();
  f.sql.exec(DDL140);
  assert.deepEqual(schema(), once);
  const added = once.filter((r) => !before.some((b) => b.type === r.type && b.name === r.name));
  assert.deepEqual(added.filter((r) => r.type === 'table').map((r) => r.name), ['noah_hand_applications', 'noah_hand_mandate_notices', 'noah_hand_mandate_scopes']);
  // 足した物のうち、前からある表に付くのは、委任状の期限の索引 1 つだけ。
  assert.deepEqual(added.filter((r) => !['noah_hand_applications', 'noah_hand_mandate_notices', 'noah_hand_mandate_scopes'].includes(r.tbl_name)).map((r) => [r.type, r.name, r.tbl_name]), [['index', 'noah_mandates_due', 'noah_mandates']]);
  for (const row of before) assert.deepEqual(once.find((r) => r.type === row.type && r.name === row.name), row, row.name);
  assert.doesNotMatch(DDL140, /\b(?:DROP|DELETE FROM|ALTER TABLE|UPDATE\s+noah_)/i);
  assert.equal(read('0140_noah_hand_applications.sql'), readFileSync(new URL('../drizzle-main/0140_noah_hand_applications.sql', import.meta.url), 'utf8'));
});
