import test from 'node:test';
import assert from 'node:assert/strict';
import { EVE_GIG_DESIGN, EVE_GIG_DESTINATIONS, EVE_GIG_PROMISE } from '../lib/eve-earn-mandate.ts';
import { eveButtonMandate } from '../lib/eve-earn-mandate-server.ts';
import { checkPersonalPlanHands } from '../lib/noah-personal-agents.ts';
import { handMonthsLater } from '../lib/noah-hands.ts';
import { mandateWorkKinds } from '../lib/noah-hand-terms.ts';

const OWNER = 'owner-a';
const AGENT = '11111111-1111-4111-8111-111111111111';
const NOW = 1_800_000_000_000;

function fakeHands({ open = true, scope = null, registration = { attached: true, missing: [] }, connected = true, owner = OWNER, agreeStatus = 200 } = {}) {
  const calls = [];
  const state = {
    open,
    scope,
    mandates: [],
    calls: [],
    dove: { sentToday: 2, waiting: 1 },
  };
  const hands = async (_owner, request) => {
    if (_owner !== owner) return Response.json({ ...state, mandates: [], ...(state.scope ? { scope: state.scope } : {}), agentHands: EVE_GIG_DESIGN.hands }, { status: request.method === 'POST' ? 403 : 200 });
    if (request.method === 'GET') return Response.json({ ...state, ...(state.scope ? { scope: state.scope } : {}), agentHands: EVE_GIG_DESIGN.hands });
    const body = await request.json();
    calls.push(body);
    if (body.action === 'mandate.agree') {
      if (agreeStatus !== 200) return Response.json({ error: 'forbidden' }, { status: agreeStatus });
      state.mandates = [{
        agentId: body.agentId, hands: body.hands, level: body.level, destinations: body.destinations, future: body.future,
        sendsPerDay: body.sendsPerDay, signupsPerMonth: body.signupsPerMonth, mode: body.mode, acks: body.acks,
        textVersion: body.textVersion, agreedAt: NOW, revokedAt: null, expiresAt: handMonthsLater(NOW, body.months),
        ...(scope ? { scope: { workKinds: mandateWorkKinds().map((item) => item.id), priceCapYen: scope.priceCapYenDefault, term: 1 } } : {}), id: 'mandate-1',
      }];
      return Response.json({ open: true, mandates: state.mandates, dove: state.dove });
    }
    if (body.action === 'mandate.revoke') {
      const live = state.mandates.find((item) => item.agentId === body.agentId && item.revokedAt === null);
      if (!live) return Response.json({ error: 'not-found' }, { status: 404 });
      live.revokedAt = NOW;
      return Response.json({ open: true, mandates: state.mandates, dove: state.dove });
    }
    return Response.json({ error: 'unknown' }, { status: 400 });
  };
  return { state, calls, hands, registration, connected };
}

void test('固定のgig設計と同意文は本人情報を含まず、手の共通検査を通る', () => {
  assert.deepEqual(EVE_GIG_DESIGN.hands, ['earn.sources.read', 'earn.proposal.send']);
  assert.match(EVE_GIG_PROMISE, /^版: eve-gig-mandate-v1/u);
  assert.match(EVE_GIG_PROMISE, /条件:/u);
  assert.match(EVE_GIG_PROMISE, /coconala-requests/u);
  assert.match(EVE_GIG_PROMISE, /earn\.sources\.read/u);
  assert.match(EVE_GIG_PROMISE, /earn\.proposal\.send/u);
  assert.match(EVE_GIG_PROMISE, /段 none/u);
  assert.match(EVE_GIG_PROMISE, /ask/u);
  assert.match(EVE_GIG_PROMISE, /24時間の応募上限10件/u);
  assert.match(EVE_GIG_PROMISE, /登録上限0件/u);
  assert.match(EVE_GIG_PROMISE, /期限1か月/u);
  assert.match(EVE_GIG_PROMISE, /始めの7日/u);
  assert.doesNotMatch(JSON.stringify(EVE_GIG_DESIGN) + EVE_GIG_PROMISE, /Alice|alice@example|1234567|PASSPORT/u);
  assert.equal(checkPersonalPlanHands(EVE_GIG_DESIGN, () => true).valid, true);
  const blocked = checkPersonalPlanHands(EVE_GIG_DESIGN, (hand) => hand !== 'earn.proposal.send');
  assert.deepEqual(blocked.disconnected, ['earn.proposal.send']);
  assert.equal(blocked.valid, false);
});

void test('openは手・Dove・standingの全条件、permittedは手の接続とregistrationNeedsを通す', async () => {
  const f = fakeHands({ registration: { attached: false, missing: ['登録情報の保存と再利用の同意'] } });
  const calls = [];
  const mandate = eveButtonMandate({
    hands: f.hands,
    handsOpen: async () => true,
    doveOpen: async () => true,
    connected: (hand) => { calls.push(hand); return f.connected; },
    registration: async () => f.registration,
    now: () => NOW,
  });
  assert.equal(await mandate.open(OWNER), true);
  assert.deepEqual(await mandate.missing(OWNER), ['登録情報の保存と再利用の同意']);
  assert.equal(await mandate.permitted(OWNER), false);
  assert.deepEqual(calls, ['earn.sources.read', 'earn.proposal.send']);

  const closed = eveButtonMandate({ hands: f.hands, handsOpen: async () => false, doveOpen: async () => true, registration: async () => ({ attached: true, missing: [] }) });
  assert.equal(await closed.open(OWNER), false);
  assert.equal(await closed.permitted(OWNER), false);
});

void test('同じgig委任状は作り直さず、既存APIのagree/revokeを本人として呼ぶ', async () => {
  const allKinds = mandateWorkKinds().map((item) => item.id);
  const f = fakeHands({ scope: { workKinds: allKinds, priceCapYenDefault: 100_000 } });
  const mandate = eveButtonMandate({
    hands: f.hands,
    handsOpen: async () => true,
    doveOpen: async () => true,
    connected: () => true,
    registration: async () => f.registration,
    now: () => NOW,
  });
  assert.equal(await mandate.agree(OWNER, AGENT), true);
  assert.equal(await mandate.agree(OWNER, AGENT), true);
  assert.equal(f.calls.filter((call) => call.action === 'mandate.agree').length, 1);
  assert.deepEqual(f.calls[0].hands, EVE_GIG_DESIGN.hands);
  assert.deepEqual(f.calls[0].destinations, EVE_GIG_DESTINATIONS);
  assert.equal(f.calls[0].level, 'none');
  assert.equal(f.calls[0].future, 'ask');
  assert.deepEqual(f.calls[0].workKinds, allKinds);
  assert.equal(f.calls[0].priceCapYen, 100_000);

  assert.deepEqual(await mandate.status(OWNER, AGENT), { active: true, until: handMonthsLater(NOW, 1), sent: 2, waiting: 1 });
  assert.equal(await mandate.revoke(OWNER, AGENT), true);
  assert.equal(await mandate.revoke(OWNER, AGENT), false);
  assert.deepEqual(await mandate.status(OWNER, AGENT), { active: false, until: null, sent: 2, waiting: 1 });
  assert.deepEqual(f.calls.map((call) => call.action), ['mandate.agree', 'mandate.revoke', 'mandate.revoke']);
});

void test('旧版・範囲違い・別人の委任状をactiveと見なさず、403のagreeは失敗する', async () => {
  const allKinds = mandateWorkKinds().map((item) => item.id);
  const f = fakeHands({ scope: { workKinds: allKinds, priceCapYenDefault: 100_000 } });
  f.state.mandates = [{
    agentId: AGENT, hands: EVE_GIG_DESIGN.hands, level: 'contact', destinations: ['coconala-requests'], future: 'ask',
    sendsPerDay: 10, signupsPerMonth: 0, mode: 'auto', acks: [], textVersion: 'noah-mandate/old', agreedAt: NOW,
    expiresAt: handMonthsLater(NOW, 1), revokedAt: null, scope: { workKinds: allKinds, priceCapYen: 100_000, term: 1 },
  }];
  const mandate = eveButtonMandate({ hands: f.hands, handsOpen: async () => true, doveOpen: async () => true, connected: () => true, registration: async () => f.registration, now: () => NOW });
  assert.equal((await mandate.status(OWNER, AGENT)).active, false);
  const other = eveButtonMandate({ hands: f.hands, handsOpen: async () => true, doveOpen: async () => true, connected: () => true, registration: async () => f.registration, now: () => NOW });
  assert.equal((await other.status('owner-b', AGENT)).active, false);

  const denied = fakeHands({ scope: { workKinds: allKinds, priceCapYenDefault: 100_000 }, agreeStatus: 403 });
  const blocked = eveButtonMandate({ hands: denied.hands, handsOpen: async () => true, doveOpen: async () => true, connected: () => true, registration: async () => denied.registration, now: () => NOW });
  assert.equal(await blocked.agree(OWNER, AGENT), false);
  assert.equal(denied.calls.filter((call) => call.action === 'mandate.agree').length, 1);
});

void test('同時のagreeは一つの既存mandate.agreeに直列化される', async () => {
  const f = fakeHands();
  const deps = { hands: f.hands, handsOpen: async () => true, doveOpen: async () => true, connected: () => true, registration: async () => f.registration, now: () => NOW };
  const first = eveButtonMandate(deps);
  const second = eveButtonMandate(deps);
  const results = await Promise.all([first.agree(OWNER, AGENT), second.agree(OWNER, AGENT)]);
  assert.deepEqual(results, [true, true]);
  assert.equal(f.calls.filter((call) => call.action === 'mandate.agree').length, 1);
});

void test('照合できない委任状・紙を超える範囲・登録の未接続では同意を送らない', async () => {
  const f = fakeHands({ scope: { workKinds: mandateWorkKinds(), priceCapYenDefault: 200_000 } });
  const gate = { hands: f.hands, handsOpen: async () => true, doveOpen: async () => true, connected: () => true, registration: async () => f.registration, now: () => NOW };
  assert.equal(await eveButtonMandate(gate).agree(OWNER, AGENT), false);
  const broken = eveButtonMandate({ ...gate, hands: async (o, req) => req.method === 'GET' ? new Response(null, { status: 503 }) : f.hands(o, req) });
  assert.equal(await broken.agree(OWNER, AGENT), false);
  const detached = eveButtonMandate({ ...gate, registration: async () => ({ attached: false, missing: [] }) });
  assert.equal(await detached.permitted(OWNER), false);
  assert.equal(f.calls.length, 0);
});
