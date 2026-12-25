// 入金を読み戻す手と、予定（planned）の手の止まり方（docs/precedents/rulings/eve-use-more.md の W-eve-use-more-3）。手元の記憶の中の D1 だけ。外へは送らない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { handsFixture, handLine, reply, proposal, OWNER, OTHER, AGENT, PLAN, NOW } from './fixtures/noah/hands.mjs';
import { createPaymentReadbackExecutor, firstEarningStatus } from '../lib/noah-hands-executors.ts';
import { noahFirstEarningStore } from '../lib/noah-first-earning.ts';
import { noahHandRule } from '../lib/noah-hands-rule.ts';
import { NOAH_HAND_LEDGER, NOAH_MANDATE_ACK_VERSION, handArgs, handTarget, plannedHands } from '../lib/noah-hands.ts';
import { createNoahPersonalAgentsApi } from '../lib/noah-personal-agents.ts';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from '../lib/owner-intent.ts';

const HAND = 'earn.payment.readback';
const LIST = ['earn.proposal.send', HAND];
const KEY = 'test-only-evidence-'.repeat(2);
const DATE = '2026-11-20';
const line = (source = 'coconala-requests') => handLine(HAND, { source });

/** 本物の照合の記録（0060・0102）を、実行する役につなぐ。 */
async function setup(t, { bound = true, broken = false } = {}) {
  let status = null;
  const executor = createPaymentReadbackExecutor({ status: async (...args) => status(...args) });
  let sends = 0;
  const f = handsFixture(t, {
    plan: { ...PLAN, hands: LIST }, rule: (hand, destination) => noahHandRule(hand, destination, '2026-12-25'),
    executors: { 'earn.proposal.send': async () => { sends += 1; return { state: 'unknown', summary: '' }; }, ...(bound ? { [HAND]: executor } : {}) },
  });
  for (const name of ['0060_noah_first_earning.sql', '0102_noah_income_evidence.sql']) {
    // 0102 の、定期便の台帳を指す表は使わない（外の鍵は、使う時だけ見られる）。
    f.sql.exec(readFileSync(new URL(`../drizzle/${name}`, import.meta.url), 'utf8'));
  }
  const store = noahFirstEarningStore(f.db, { evidenceKey: KEY });
  status = broken ? async () => { throw Error('D1'); } : firstEarningStatus('true', () => store);
  const scope = await ownerScopeFor(OWNER);
  await store.enroll(scope, 'reviewer', f.time());
  const confirm = async (over = {}, target = scope) => {
    const { revision } = await store.status(target, f.time());
    await store.transition(target, 'reviewer', true, 'receipt', { revision, venue: 'coconala', kind: 'payout', reference: 'payout-0001', amountYen: 4200, bankDate: DATE, checked: true, ...over }, f.time());
  };
  await f.entrust(); await f.agree({ hands: LIST });
  /** 1 回動かして、出来事に入ったまとめを返す。 */
  const run = async (text = line()) => {
    await f.round(reply(text));
    await f.round(reply('say: no'));
    const [last] = f.context().wokenBy.filter((w) => w.source === 'hand_result').slice(-1);
    return JSON.parse(last.text);
  };
  return { f, store, scope, confirm, run, sends: () => sends };
}

void test('引数: 読める売り場の source だけ。ほかの鍵・知らない売り場は拒む。2 回出さない鍵は作らない', () => {
  assert.equal(NOAH_HAND_LEDGER[HAND].status, 'ready');
  assert.equal(NOAH_HAND_LEDGER[HAND].kind, 'read');
  assert.deepEqual(handArgs(HAND, { source: 'coconala-requests' }), { source: 'coconala-requests' });
  for (const bad of [{}, { source: 'upwork-jobs' }, { source: 'constructor' }, { source: 1 }, { source: 'coconala-requests', amountYen: 1 }, { source: 'coconala-requests', owner: OTHER }, null, []]) assert.equal(handArgs(HAND, bad), null, JSON.stringify(bad));
  assert.equal(handTarget(HAND, { source: 'coconala-requests' }), null);
  assert.equal(noahHandRule(HAND, 'coconala-requests', '2026-12-25'), 'allowed');
});

void test('照合済みの入金だけを数える。無い時は 0 件（入金が無いとは言わない）。番号と照合した人は出さない', async (t) => {
  const w = await setup(t);
  assert.deepEqual(JSON.parse((await w.run()).summary), { source: 'coconala-requests', verified: 0 });
  await w.confirm();
  const result = await w.run();
  assert.equal(result.state, 'sent');
  assert.deepEqual(JSON.parse(result.summary), { source: 'coconala-requests', verified: 1, amountYen: 4200, receivedOn: DATE, kind: 'payout' });
  assert.doesNotMatch(JSON.stringify(result), /payout-0001|reviewer/u);
});

void test('本人の申告・注文だけの確認・取り消した入金・別の売り場・別の本人の入金は、数えない', async (t) => {
  const executor = (row) => createPaymentReadbackExecutor({ status: async () => row })({ ownerId: OWNER, now: 1 }, { source: 'coconala-requests' });
  const ok = { stage: 'bank_confirmed', amountYen: 4200, bankDate: DATE, source: { venue: 'coconala', kind: 'bank' } };
  assert.equal(JSON.parse((await executor(ok)).summary).verified, 1);
  for (const row of [null, { ...ok, stage: 'bank_reported', source: null }, { ...ok, stage: 'payout_pending' }, { ...ok, stage: 'cancelled' }, { ...ok, source: null }, { ...ok, amountYen: null },
    { ...ok, source: { venue: 'coconala', kind: 'order' } }, { ...ok, source: { venue: 'lancers', kind: 'bank' } }]) {
    assert.deepEqual(JSON.parse((await executor(row)).summary), { source: 'coconala-requests', verified: 0 }, JSON.stringify(row));
  }
  // 別の本人に照合済みの入金があっても、自分の手には出ない。
  const w = await setup(t);
  const other = await ownerScopeFor(OTHER);
  await w.store.enroll(other, 'reviewer', w.f.time());
  await w.confirm({}, other);
  assert.equal(JSON.parse((await w.run()).summary).verified, 0);
  // 取り消した後は、0 に戻る。
  await w.confirm({ reference: 'payout-0002' });
  assert.equal(JSON.parse((await w.run()).summary).verified, 1);
  const { revision } = await w.store.status(w.scope, w.f.time());
  await w.store.transition(w.scope, 'reviewer', true, 'returnBank', { revision }, w.f.time());
  assert.equal(JSON.parse((await w.run()).summary).verified, 0);
});

void test('読むだけ: 照合の記録は 1 行も変わらない。読めない時は失敗と書き、0 件とは書かない', async (t) => {
  const w = await setup(t);
  await w.confirm();
  const all = () => JSON.stringify([w.f.rows('noah_first_earnings'), w.f.rows('noah_first_earning_receipts')]);
  const before = all();
  await w.run();
  assert.equal(all(), before);
  const broken = await setup(t, { broken: true });
  const result = await broken.run();
  assert.equal(result.state, 'failed');
  assert.doesNotMatch(result.summary, /verified/u);
});

void test('門: 照合の記録の設定が閉じている時は unbound。手を任せていない委任状・ブレーキの間・途中で止めた委任状では動かない', async (t) => {
  assert.equal(createPaymentReadbackExecutor({ status: null }), undefined);
  const closed = await setup(t, { bound: false });
  assert.equal((await closed.run()).reason, 'unbound');
  const narrow = await setup(t);
  await narrow.f.agree({ hands: ['earn.proposal.send'] });
  assert.equal((await narrow.run()).reason, 'out_of_scope');
  const braked = await setup(t);
  await braked.f.handsStore.setBrake({ id: braked.f.uuid(), scope: 'all', reason: 'x', setBy: 'operator', now: braked.f.time() });
  assert.equal((await braked.run()).reason, 'brake');
  // Agent が考えている間に、本人が委任状を止めた。
  const { f } = await setup(t);
  await f.engine.enqueue({ ownerId: OWNER, agentId: AGENT, source: 'owner_message', eventKey: `now:${f.uuid()}`, payload: { at: f.time(), text: '進めて' } });
  await f.engine.tick();
  await f.handsStore.revoke(OWNER, AGENT, f.time());
  f.rt.jobs.set(f.rt.starts.at(-1).runId, { state: 'returned', text: reply(line()) });
  await f.engine.tick();
  assert.deepEqual(f.rows('noah_hand_calls').map((r) => [r.hand, r.state, r.reason]), [[HAND, 'skipped', 'revoked']]);
});

void test('つなぎ: 設定が true の時だけ読む口を作る。本人の ID ではなく、本人の印で読む', async () => {
  const seen = [], store = () => { seen.push('store'); return { status: async (...args) => { seen.push(args); return null; } }; };
  for (const setting of [undefined, '', 'false', 'on', 'TRUE', '1']) assert.equal(firstEarningStatus(setting, store), null);
  assert.deepEqual(seen, []);
  assert.equal(await firstEarningStatus('true', store)(OWNER, NOW), null);
  assert.deepEqual(seen, ['store', [await ownerScopeFor(OWNER), NOW]]);
});

void test('害に数えない: 入金の記録を 3 回読めなくても、応募は止まらず、害の知らせも出ない。応募の失敗は、間に読む手が挟まっても数える', async (t) => {
  const send = (n) => handLine('earn.proposal.send', proposal(`coconala_${n}`));
  const quiet = await setup(t, { broken: true });
  await quiet.f.read(['coconala_1']);
  await quiet.f.agree({ hands: LIST, acks: [{ destination: 'coconala-requests', version: NOAH_MANDATE_ACK_VERSION }] });
  await quiet.f.round(reply(line(), line(), line()));
  assert.equal(quiet.f.count('noah_hand_calls', "hand = ? AND state = 'failed'", HAND), 3);
  assert.equal(quiet.f.count('noah_hand_brakes'), 0);
  assert.equal(quiet.f.count('noah_standing_messages', "code = 'hands:brake'"), 0);
  assert.equal((await quiet.run(send(1))).state, 'unknown');
  assert.equal(quiet.sends(), 1);
  const harmed = await setup(t);
  await harmed.f.read(['coconala_1', 'coconala_2', 'coconala_3']);
  await harmed.f.agree({ hands: LIST, acks: [{ destination: 'coconala-requests', version: NOAH_MANDATE_ACK_VERSION }] });
  for (const n of [1, 2, 3]) { await harmed.f.round(reply(send(n), line())); harmed.f.advance(1000); }
  assert.equal(harmed.sends(), 3);
  assert.equal(harmed.f.count('noah_hand_brakes', "set_by = 'auto'"), 1);
});

void test('同じ募集への応募は 1 回だけ。結果が分からない後は、送り直さずに、前の結果（unknown）を返す', async (t) => {
  const w = await setup(t);
  await w.f.read(['coconala_1']);
  await w.f.agree({ hands: LIST, acks: [{ destination: 'coconala-requests', version: NOAH_MANDATE_ACK_VERSION }] });
  const send = handLine('earn.proposal.send', proposal('coconala_1'));
  assert.equal((await w.run(send)).state, 'unknown');
  for (let i = 0; i < 2; i++) {
    const again = await w.run(send);
    assert.deepEqual([again.state, again.reason, again.previous], ['skipped', 'already', 'unknown']);
  }
  assert.equal(w.sends(), 1);
});

void test('予定の手を持つ設計は、作る前に止めて、どの手が無いかを出す。使える手だけの設計は、この理由で止まらない', async (t) => {
  // 台帳の予定の手は、今は 0。予定の手が在る時の動きは残すので、2 つを、この試験の間だけ予定にして確かめる。
  for (const hand of ['earn.reply.send', 'earn.delivery.submit']) { const entry = NOAH_HAND_LEDGER[hand], before = entry.status; entry.status = 'planned'; t.after(() => { entry.status = before; }); }
  assert.deepEqual(plannedHands(['earn.delivery.submit', 'earn.sources.read', 'earn.reply.send', 'web.open']), ['earn.reply.send', 'earn.delivery.submit']);
  assert.deepEqual(plannedHands([HAND]), []);
  for (const value of [undefined, null, 'earn.reply.send', {}]) assert.deepEqual(plannedHands(value), []);
  let built = 0;
  const empty = { bind: () => empty, first: async () => null, all: async () => ({ results: [] }), run: async () => ({ meta: { changes: 0 } }) };
  const api = createNoahPersonalAgentsApi({
    authenticate: async () => OWNER, db: { prepare: () => empty, batch: async () => [] }, handsOpen: true,
    authorizeBuild: async () => { built += 1; throw Error('stop'); }, runtime: async () => { throw Error('runtime'); },
  });
  const save = async (hands) => {
    const response = await api(new Request('https://noah.test/api/noah/personal-agents', {
      method: 'POST', headers: { Origin: 'https://noah.test', 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: await ownerScopeFor(OWNER) },
      body: JSON.stringify({ id: AGENT, confirm: true, plan: { name: '鳩', summary: '仕事を取る', input: '募集', outcome: '応募', acceptance: '1 件', steps: [{ agentId: null, role: '読む', output: '一覧' }], hands } }),
    }));
    return { status: response.status, error: (await response.json()).error };
  };
  const stopped = await save(['earn.sources.read', 'earn.reply.send', 'earn.delivery.submit']);
  assert.equal(stopped.status, 400);
  assert.match(stopped.error, /予定.*返信を送る・納品する/u);
  assert.equal(built, 0);
  assert.doesNotMatch((await save(['earn.sources.read', HAND])).error, /予定/u);
  assert.equal(built, 1);
});
