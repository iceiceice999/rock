// 設定 NOAH_STANDING を「運営の人だけ・その印の本人だけ」に開ける形（作業票 412 の束 1。合格の条件 4.1）。
// 入口は、本物の route と組み立てを通す（台は tests/fixtures/noah/earn-world.mjs）。閉じている人への返事は、設定が無い時と、status・headers・body まで同じ。
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { earnWorld, GUEST, OPERATOR } from './fixtures/noah/earn-world.mjs';
import { automationLines } from '../lib/eye/operations.ts';
import { noahStandingSwitch } from '../lib/noah-automation-status.ts';
import { noahSettingAllows, readNoahSetting } from '../lib/noah-setting-scope.ts';
import { ownerScopeFor } from '../lib/owner-intent.ts';
import { NOAH_HANDS_LIMITS, NOAH_MANDATE_TEXT_VERSION, sha256 } from '../lib/noah-hands.ts';
import { eveCloudBuildModels } from '../lib/eve-personal-build.ts';
import { personalAgents } from '../lib/noah-personal-agents.ts';

const AGENT = '11111111-1111-4111-8111-111111111111', KEY = '7'.repeat(64);
const PLAN = { name: '仕事を取る Agent', summary: '募集を読み、応募の文を作る', input: '募集', outcome: '応募の文', acceptance: '募集ごとに 1 件', steps: [{ role: '読む', output: 'まとめ' }], hands: ['earn.sources.read', 'earn.proposal.send'] };
const plain = ({ hands: _hands, ...plan }) => plan;
const CLOSED = [undefined, '', '  ', 'off', 'true', 'ON', 'operater', 'operator,on', 'on,operator', 'operator,owner-v1:abc', `operator;owner-v1:${'a'.repeat(64)}`, `OWNER-V1:${'a'.repeat(64)}`];
const operator = async (owner) => owner === OPERATOR;
const same = ({ status, headers, text }) => ({ status, headers, text });

await test('値の読み方: 無い・空・知らない語が 1 つでも入っている時は閉じる。on は、その 1 語だけの時に全員', async () => {
  for (const value of CLOSED) {
    assert.equal(readNoahSetting(value), null, String(value));
    assert.equal(await noahSettingAllows(readNoahSetting(value), OPERATOR, operator), false, String(value));
  }
  const allows = (value, owner, check = operator) => noahSettingAllows(readNoahSetting(value), owner, check), scope = await ownerScopeFor(GUEST);
  assert.deepEqual([await allows('on', GUEST), await allows('on', null)], [true, true]);
  assert.deepEqual([await allows('operator', OPERATOR), await allows('operator', GUEST), await allows('operator', null)], [true, false, false]);
  assert.deepEqual([await allows(scope, GUEST), await allows(scope, OPERATOR), await allows(scope, null)], [true, false, false]);
  for (const mixed of [`operator,${scope}`, ` ${scope} , operator `]) assert.deepEqual([await allows(mixed, OPERATOR), await allows(mixed, GUEST), await allows(mixed, 'owner-x')], [true, true, false]);
  assert.equal(await allows('operator', OPERATOR, async () => { throw Error('読めない'); }), false, '運営の確かめが読めない時は、開かない');
});

/** 3 つの入口へ、同じ要求を送る。 */
const POSTS = [
  ['noah/standing', { action: 'pump' }], ['noah/standing', { action: 'nope' }], ['noah/standing', { action: 'earn', op: 'start', sendId: 'say:1', timeZone: 'UTC' }],
  ['noah/hands', { action: 'mandate.revoke', agentId: AGENT }], ['noah/hands', { action: 'brake.set', scope: 'all', reason: 'x' }], ['noah/hands/after', { action: 'item.report', agentId: AGENT, callId: AGENT, result: 'sent' }],
];
const GETS = [['noah/standing', ''], ['noah/standing', '?personalAgentId=bad'], ['noah/hands', ''], ['noah/hands', `?agentId=${AGENT}`], ['noah/hands/after', `?agentId=${AGENT}`], ['eve/earn', '']];
/** 手を持つ設計の保存。 */
const save = (w, plan = PLAN, id = AGENT) => w.send('noah/personal-agents', { id, plan, confirm: true, buildModel: eveCloudBuildModels[0] });
async function replies(w) {
  const out = [];
  for (const [path, query] of GETS) out.push(same(await w.send(path, undefined, { query })));
  for (const [path, body] of POSTS) out.push(same(await w.send(path, body)));
  out.push(same(await save(w)));
  return out;
}

await test('4.1 の 1・3・5: 設定が閉じている時・人を限った時の、開いていない人とサインインなしへの返事は、設定が無い時と status・headers・body まで同じ', async (t) => {
  for (const who of [GUEST, null]) {
    const base = await earnWorld(t, { env: { NOAH_STANDING: undefined } });
    base.world.owner = who;
    const closed = await replies(base);
    // 今ある「閉じている時」の返事。
    assert.deepEqual(closed.slice(0, 5).map((reply) => reply.text), Array(5).fill('{"open":false}'));
    assert.deepEqual(closed.slice(6, 12).map((reply) => [reply.status, reply.text]), Array(6).fill([404, '{"error":"not_found"}']));
    if (who) assert.deepEqual([closed[12].status, JSON.parse(closed[12].text).error], [400, '設計案の入力・成果・手順・合格条件を確認してください。']);
    for (const value of ['', 'nope', 'operator,typo', 'operator', await ownerScopeFor(OPERATOR), `operator,${await ownerScopeFor('owner-x')}`]) {
      const w = await earnWorld(t, { env: { NOAH_STANDING: value } });
      w.world.owner = who;
      assert.deepEqual(await replies(w), closed, `${String(who)}: ${value}`);
      assert.equal(w.count('noah_standing_agents') + w.count('noah_mandates') + w.count('noah_hand_brakes'), 0);
      assert.equal(w.rpc.length, 0, 'クラウドへ行かない');
    }
  }
});

await test('4.1 の 3・4: 運営の人（operator）と、その印の本人（owner-v1:…）への返事は、on の時と同じ', async (t) => {
  for (const [who, value] of [[OPERATOR, 'operator'], [GUEST, await ownerScopeFor(GUEST)], [GUEST, `operator,${await ownerScopeFor(GUEST)}`]]) {
    const on = await earnWorld(t), limited = await earnWorld(t, { env: { NOAH_STANDING: value } });
    on.world.owner = limited.world.owner = who;
    const [a, b] = [await replies(on), await replies(limited)];
    assert.deepEqual(b, a, value);
    assert.equal(JSON.parse(a[0].text).open, true);
    assert.equal(a[12].status, 200, '手を持つ設計を保存できる');
  }
});

await test('4.1 の 5: 人を限った時、運営でない人には、Eve が手を持つ設計を出さない。手の無い設計は、今と同じ', async (t) => {
  const ask = async (value, who) => {
    const w = await earnWorld(t, { env: { NOAH_STANDING: value } });
    w.world.owner = who; w.world.chat = { reply: 'できました', plan: { ...PLAN, steps: [{ ...PLAN.steps[0], agentId: null }] } };
    const reply = await w.send('noah/eve-chat', { id: randomUUID(), messages: [{ role: 'user', content: '仕事を取ってきて' }] });
    assert.equal(reply.status, 200, reply.text);
    return reply.body;
  };
  assert.deepEqual((await ask('operator', OPERATOR)).plan.hands, PLAN.hands);
  assert.deepEqual((await ask('on', GUEST)).plan.hands, PLAN.hands);
  const guest = await ask('operator', GUEST), closed = await ask(undefined, GUEST);
  assert.equal(guest.plan.hands, undefined);
  assert.deepEqual(guest, closed);
  const w = await earnWorld(t, { env: { NOAH_STANDING: 'operator' } });
  w.world.owner = GUEST;
  assert.equal((await save(w, plain(PLAN))).status, 200);
});

/** 続けて任せている Agent を 1 つ置き、起きる出来事を 1 つ入れる。 */
async function entrusted(w, owner, plan = PLAN) {
  const records = personalAgents(w.f.db), { parts, enqueue } = w.service();
  await records.create(owner, records.record(AGENT, plan, plan.name), 32);
  await parts.runtime.connect(owner, AGENT, AGENT);
  let seen; for (let i = 0; i < 4; i += 1) seen = await parts.runtime.inspect(owner, AGENT);
  await parts.store.enableAgent({ ownerId: owner, agentId: AGENT, connectionId: seen.connectionId, profileDigest: seen.digest, agentRevision: 1, timeZone: 'UTC', dailyRuns: 4, now: Date.now() });
  assert.equal((await enqueue({ ownerId: owner, agentId: AGENT, source: 'owner_message', eventKey: 'now:1', payload: { at: Date.now() } })).accepted, true);
}
await test('4.1 の 6: 開いていない人の Agent は、合図が来ても始まらない（失敗にも数えない）。開けた後の合図で始まる', async (t) => {
  const w = await earnWorld(t, { env: { NOAH_STANDING: 'operator' } });
  w.world.seats.add(GUEST);
  await entrusted(w, GUEST);
  for (let i = 0; i < 5; i += 1) { w.f.sql.exec('UPDATE noah_standing_events SET not_before = 0'); assert.equal((await w.service().tick()).started, 0); }
  assert.equal(w.starts().length, 0);
  const row = () => ({ ...w.f.sql.prepare('SELECT state, reason, fail_streak FROM noah_standing_agents').get() });
  // 版が替わっていても、1 日の回数を使い切っていても、閉じている間は、確かめが要る状態にも、知らせにもしない。
  for (const change of ['agent_revision = 9', `agent_revision = 1, run_day = '${new Date().toISOString().slice(0, 10)}', run_count = 4`]) {
    w.f.sql.exec(`UPDATE noah_standing_events SET not_before = 0`); w.f.sql.exec(`UPDATE noah_standing_agents SET ${change}`);
    await w.service().tick();
    assert.deepEqual([row(), w.count('noah_standing_messages')], [{ state: 'on', reason: null, fail_streak: 0 }, 0], change);
  }
  w.f.sql.exec('UPDATE noah_standing_agents SET run_count = 0');
  assert.deepEqual(row(), { state: 'on', reason: null, fail_streak: 0 });
  w.env.NOAH_STANDING = `operator,${await ownerScopeFor(GUEST)}`;
  w.f.sql.exec('UPDATE noah_standing_events SET not_before = 0');
  await w.service().tick();
  assert.equal(w.starts().length, 1);
});

/** 委任状に同意する（今ある入口）。 */
const agree = (w) => w.send('noah/hands', { action: 'mandate.agree', agentId: AGENT, hands: PLAN.hands, level: 'none', destinations: ['coconala-requests'], future: 'ask', sendsPerDay: NOAH_HANDS_LIMITS.sendsPerDayDefault, signupsPerMonth: 0, months: 1, mode: 'auto', acks: [], textVersion: NOAH_MANDATE_TEXT_VERSION, workKinds: ['csv-cleanup'], priceCapYen: 100000 });
await test('実行の途中で、その人に閉じた時: 返ってきた手の頼みは 1 つも動かない。開いたままなら、同じ頼みが手の記録に残る', async (t) => {
  for (const [after, expected] of [['operator', 0], [undefined, 1]]) {
    const w = await earnWorld(t, { env: { NOAH_STANDING: 'on' } });
    w.world.owner = GUEST; w.world.seats.add(GUEST);
    await entrusted(w, GUEST);
    const offered = (await w.send('noah/hands', undefined, { query: `?agentId=${AGENT}` })).body.scope.workKinds;
    const agreed = await agree({ send: (path, body) => w.send(path, { ...body, workKinds: offered.map((kind) => kind.id ?? kind) }) });
    assert.equal(agreed.status, 200, agreed.text);
    await w.service().tick();
    assert.equal(w.starts().length, 1);
    if (after) w.env.NOAH_STANDING = after;
    void w.answer('まとめ\n@@noah\nuse: earn.sources.read || {"source":"coconala-requests"}');
    w.f.sql.exec('UPDATE noah_standing_agents SET running_since = 1');
    await w.service().tick();
    assert.equal(w.f.sql.prepare('SELECT running_run_id AS id FROM noah_standing_agents').get().id, null, '実行は受け終えた');
    assert.equal(w.count('noah_hand_calls'), expected, String(after));
  }
});

await test('端末の口: 鍵の持ち主に開いていない時は、渡す物が無い時と同じ返事。応募は渡らず、待ちのまま残る', async (t) => {
  const w = await earnWorld(t, { env: { NOAH_STANDING: 'operator' } }), now = Date.now();
  assert.equal(w.service().open, true);
  for (const [id, owner, key] of [['a', OPERATOR, KEY], ['b', GUEST, '8'.repeat(64)]]) w.f.sql.prepare('INSERT INTO noah_hand_devices(id, owner_id, name, key_sha256, created_at) VALUES (?, ?, ?, ?, ?)').run(id.repeat(36), owner, 'パソコン', await sha256(key), now);
  w.f.sql.prepare("INSERT INTO noah_hand_dispatches(call_id, owner_id, agent_id, run_id, seq, hand, payload_cipher, payload_sha256, state, created_at, expires_at) VALUES (?, ?, ?, ?, 0, 'earn.proposal.send', 'x', ?, 'waiting', ?, ?)").run(randomUUID(), GUEST, AGENT, randomUUID(), 'a'.repeat(64), now, now + 3_600_000);
  const take = (key) => w.send('noah/hands/device', { action: 'take' }, { headers: { Authorization: `Bearer ${key}` } });
  const none = same(await take(KEY));
  assert.deepEqual([none.status, none.text], [200, '{"job":null}']);
  assert.deepEqual(same(await take('8'.repeat(64))), none);
  assert.equal(w.count('noah_hand_dispatches', "state = 'waiting'"), 1);
  assert.equal((await take('9'.repeat(64))).status, 401);
});

await test('読む口: 続けて任せるがその人に開いていない時は、運転の様子を付けない。開いている人には付く', async (t) => {
  const w = await earnWorld(t, { env: { NOAH_STANDING: 'operator' } });
  assert.deepEqual(Object.keys((await w.send('eve/earn')).body), ['open', 'plan', 'run', 'earn']);
  w.world.owner = GUEST;
  assert.deepEqual(Object.keys((await w.send('eve/earn')).body), ['open', 'plan', 'run']);
});

await test('Eye の表示: 人を限って開いている時は、「一部の人に開いている」と出す（閉じているとは出さない）。書き間違いは、閉じている', async () => {
  const db = { prepare: () => ({ first: async () => ({ at: null }) }) };
  const limited = await noahStandingSwitch({ setting: 'operator', ready: () => true, db });
  assert.deepEqual([limited.open, limited.limited, automationLines(limited).state], [true, true, '一部の人に開いている']);
  const all = await noahStandingSwitch({ setting: 'on', ready: () => true, db });
  assert.deepEqual([Object.hasOwn(all, 'limited'), automationLines(all).state], [false, '開いている']);
  assert.deepEqual([(await noahStandingSwitch({ setting: 'operator,typo', ready: () => true, db })).reason, (await noahStandingSwitch({ setting: 'operator', ready: () => false, db })).reason], ['setting', 'incomplete']);
});
