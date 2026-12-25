// 休ませた売り場と、結果が分からないまま終わった物を、黙って消さない（2 回目の見直し 7 番）。
// 手元の記憶の中の D1 と、偽の売り場だけで確かめる。実在の売り場への送信は 0。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { afterFixture, sampleDesk, replyArgs, handLine, reply, SAMPLE_VENUE, SOURCE, OWNER, OTHER, AGENT, MIN, HOUR } from './fixtures/noah/hands-after.mjs';
import { createNoahHandsAfterApi, noahAfterSweep } from '../lib/noah-hands-after-api.ts';
import { NOAH_AFTER_UNSURE_NOTICE } from '../lib/noah-hands-after-server.ts';
import { ownerScopeFor, OWNER_SCOPE_HEADER } from '../lib/owner-intent.ts';

const HANDS = ['earn.sources.read', 'earn.proposal.send', 'earn.reply.send'];
const ORDERS = ['coconala_100', 'coconala_101', 'coconala_102'];
const REPLY = (order, message = 'm1') => handLine('earn.reply.send', replyArgs(order, message));
const sample = (t, over = {}) => afterFixture(t, { hands: HANDS, venue: SAMPLE_VENUE, stamp: 'allowed', orders: ORDERS, desk: sampleDesk({ messages: { 'coconala_100:m1': '承知しました。', 'coconala_101:m1': '承知しました。' } }), ...over });
const codes = (f) => f.rows('noah_standing_messages', "kind = 'notice' AND code IN ('hands:brake', 'hands:unsure') ORDER BY created_at, code").map((m) => m.code);
function sweepOf(f, logs = []) {
  const brake = (scope, now) => f.handsStore.setBrake({ id: f.uuid(), scope, reason: 'after-unknown', setBy: 'auto', now });
  return () => noahAfterSweep({
    now: f.time, enqueue: f.engine.enqueue, notice: f.common.notice, store: f.store, desk: f.common.desk, log: (line, owner) => logs.push([line, owner]),
    rest: (owner, source, now) => brake(`pair:${owner}:${source}`, now), restVenue: (source, now) => brake(`destination:${source}`, now),
    rested: (owner, agentId, key) => f.engine.handNotice(owner, agentId, 'hands:brake', key), unsure: (owner, agentId) => f.engine.gatherNotice(owner, agentId, NOAH_AFTER_UNSURE_NOTICE),
  });
}
const api = (f, owner = OWNER) => createNoahHandsAfterApi({ open: true, authenticate: async () => owner, store: f.store, cipher: f.cipher, now: f.time });
/** 止まっている物が無い時は、返事に stopped の欄が無い（前と同じ形）。 */
const viewOf = async (f, owner) => ({ stopped: [], ...await (await api(f, owner)(new Request(`https://noah.test/api/noah/hands/after?agentId=${AGENT}`))).json() });

void test('結果が分からないまま終わった 2 件目も、本人に知らせる（売り場をもう休ませた後でも）。同じ区切りの物は、まとめて 1 回', async (t) => {
  const f = await sample(t), sweep = sweepOf(f);
  f.desk.sendResult = 'throw';
  f.desk.receiptResult = 'unknown';
  await f.round(reply(REPLY('coconala_100')));
  const at = f.time();
  for (const m of [1, 6]) { f.set(at + m * MIN); await sweep(); }
  await f.round(reply(REPLY('coconala_101')));
  assert.deepEqual(codes(f), []); // 確かめている間は、まだ言わない
  f.set(at + 36 * MIN); await sweep();
  assert.deepEqual([f.items('1 = 1 ORDER BY order_key').map((i) => [i.state, i.checks]), codes(f)], [[['unknown', 3], ['unknown', 1]], ['hands:brake', 'hands:unsure']]);
  for (const m of [41, 71, 72]) { f.set(at + m * MIN); await sweep(); }
  assert.deepEqual(f.items('1 = 1 ORDER BY order_key').map((i) => [i.state, i.checks]), [['unknown', 3], ['unknown', 3]]);
  assert.deepEqual(codes(f), ['hands:brake', 'hands:unsure', 'hands:unsure']);
  // 2 件が同じ時に終わった時は、1 回。
  const g = await sample(t), both = sweepOf(g);
  g.desk.sendResult = 'throw';
  g.desk.receiptResult = 'unknown';
  await g.round(reply(REPLY('coconala_100'), REPLY('coconala_101')));
  const start = g.time();
  for (const m of [1, 6, 36]) { g.set(start + m * MIN); await both(); }
  assert.deepEqual([g.items().map((i) => i.checks), codes(g)], [[3, 3], ['hands:brake', 'hands:unsure']]);
});

void test('売り場を止めている間も、待っている下書きは、「止めています」の印つきで残る。本人の答えも受ける。外れたら、元の一覧に戻る。委任状を止めた後は、どちらにも出ない', async (t) => {
  for (const scope of ['all', `destination:${SOURCE}`, `owner:${OWNER}`, `pair:${OWNER}:${SOURCE}`]) {
    const f = await afterFixture(t, { hands: HANDS, orders: ORDERS });
    await f.round(reply(REPLY('coconala_100'), REPLY('coconala_101')));
    assert.deepEqual([(await viewOf(f)).items.length, (await viewOf(f)).stopped], [2, []]);
    await f.handsStore.setBrake({ id: f.uuid(), scope, reason: 'x', setBy: 'operator', now: f.time() });
    const view = await viewOf(f);
    assert.deepEqual([view.items, view.stopped.map((i) => [i.order, i.why, i.text])], [[], ['coconala_100', 'coconala_101'].map((order) => [order, 'rule_forbidden', replyArgs().text])], scope);
    assert.deepEqual((await viewOf(f, OTHER)).stopped, []);
    const answered = await api(f)(new Request('https://noah.test/api/noah/hands/after', {
      method: 'POST', headers: { Origin: 'https://noah.test', 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: await ownerScopeFor(OWNER) }, body: JSON.stringify({ action: 'item.report', agentId: AGENT, callId: view.stopped[0].callId, result: 'sent' }),
    }));
    assert.deepEqual([answered.status, (await answered.json()).stopped.map((i) => i.order)], [200, ['coconala_101']]);
    await f.handsStore.clearBrake(scope, f.time());
    assert.deepEqual([(await viewOf(f)).items.map((i) => i.order), (await viewOf(f)).stopped], [['coconala_101'], []]);
    await f.handsStore.setBrake({ id: f.uuid(), scope, reason: 'x', setBy: 'operator', now: f.time() });
    await f.handsStore.revoke(OWNER, AGENT, f.time());
    assert.deepEqual([(await viewOf(f)).items, (await viewOf(f)).stopped], [[], []]);
  }
  // 別の売り場・別の本人のブレーキでは、止まっている事にしない。
  const g = await afterFixture(t, { hands: HANDS });
  await g.round(reply(REPLY('coconala_100')));
  for (const scope of ['destination:crowdworks-jobs', `owner:${OTHER}`, `pair:${OTHER}:${SOURCE}`]) await g.handsStore.setBrake({ id: g.uuid(), scope, reason: 'x', setBy: 'operator', now: g.time() });
  assert.deepEqual([(await viewOf(g)).items.length, (await viewOf(g)).stopped], [1, []]);
  // 時間で外れる自動のブレーキは、外れた後、印も消える。
  await g.handsStore.setBrake({ id: g.uuid(), scope: `destination:${SOURCE}`, reason: 'x', setBy: 'auto', now: g.time() });
  assert.equal((await viewOf(g)).stopped.length, 1);
  g.advance(HOUR);
  assert.deepEqual([(await viewOf(g)).items.length, (await viewOf(g)).stopped], [1, []]);
});

void test('記録 owner-rest には、どの本人の事かの印（owner-v1:…）が付く。本人の ID は、どこにも出ない。売り場の全員の記録には付けない', async (t) => {
  const f = await sample(t), logs = [];
  f.desk.sendResult = 'throw';
  f.desk.receiptResult = 'unknown';
  await f.round(reply(REPLY('coconala_100')));
  const at = f.time(), sweep = sweepOf(f, logs);
  for (const m of [1, 6, 36]) { f.set(at + m * MIN); await sweep(); }
  assert.deepEqual(logs, [[{ stage: 'owner-rest', source: SOURCE, outcome: 'rested' }, await ownerScopeFor(OWNER)]]);
  assert.notEqual(await ownerScopeFor(OWNER), await ownerScopeFor(OTHER));
  assert.ok(!JSON.stringify(logs).includes(OWNER));
  // 組み立て（cloudflare:workers を読むので、文字で確かめる）: 印は記録に足す。知らせは、まとめて出す役につなぐ。
  const service = readFileSync(new URL('../lib/noah-hands-after-service.ts', import.meta.url), 'utf8');
  assert.match(service, /log: \(line, owner\) => console\.info\(JSON\.stringify\(\{ event: 'noah-hands-after', \.\.\.line, \.\.\.\(owner \? \{ owner \} : \{\}\) \}\)\)/u);
  assert.match(service, /unsure: \(owner, agentId\) => gatherNotice\(owner, agentId, NOAH_AFTER_UNSURE_NOTICE\)/u);
});
