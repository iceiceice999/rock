// 同意の有無が、応募の道（本人のパソコン・本人の一覧）を決める所の、つなぎの試験。
// 決まりの関数の後ろの引数・組み立て（lib/noah-hands-server.ts）・任せ方の「たずねる」・案を比べている間・止まった知らせの鍵。手元の記憶の中の D1 だけ。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { handsFixture, handLine, reply, proposal, OWNER, AGENT, DAY, HOUR } from './fixtures/noah/hands.mjs';
import { loadRouteFixture } from './helpers/load-route-fixture.mjs';
import { NOAH_HAND_DISPATCH_CIPHER_INFO, createNoahHandDispatchStore, createProposalDispatchExecutor, handOwnerSends } from '../lib/noah-hands-dispatch.ts';
import { noahHandRule } from '../lib/noah-hands-rule.ts';
import { createHandTrust, handApprovedEvent } from '../lib/noah-hands-trust.ts';
import { NOAH_MANDATE_ACK_VERSION, sha256 } from '../lib/noah-hands.ts';
import { createNoahHandTerms, mandateNoticeDelivered, sweepMandateNotices } from '../lib/noah-hand-terms.ts';
import { NOAH_PROPOSAL_SCORING_CIPHER_INFO, createNoahProposalScoringRun } from '../lib/noah-proposal-scoring-run.ts';
import { createNoahProposalScoringStore } from '../lib/noah-proposal-scoring-store.ts';
import { eveCloudModels } from '../lib/eve-personal-build.ts';
import { noahSnsCipher } from '../lib/noah-sns-accounts.ts';
import { closedNoahTrust, createNoahTrustService } from '../lib/noah-trust-api.ts';
import { createNoahTrustStore } from '../lib/noah-trust-store.ts';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from '../lib/owner-intent.ts';

const TODAY = '2026-12-14', KEY = 'cd'.repeat(32), ORIGIN = 'https://noah.test', DEVICE = '99999999-9999-4999-8999-999999999999';
const ddl = (name) => readFileSync(new URL(`../drizzle/${name}`, import.meta.url), 'utf8');
const ACK = [{ destination: 'coconala-requests', version: NOAH_MANDATE_ACK_VERSION }];
const SEND = (posting = 'coconala_100', extra) => reply(handLine('earn.proposal.send', proposal(posting, extra)));
const yes = async () => true;

void test('決まりの関数: 同意の有無と「番号だけの登録」は、名前で渡す。4 通りの組み合わせで、互いに混ざらない', () => {
  for (const acked of [true, false]) for (const numberOnly of [true, false]) {
    const at = `acked ${String(acked)}・numberOnly ${String(numberOnly)}`;
    // 応募は、同意だけで決まる（同意あり: 端末が送る形なので、門が同意を確かめる silent。無し: 本人が送る形なので通す）。
    for (const level of ['none', 'document']) assert.equal(noahHandRule('earn.proposal.send', 'coconala-requests', TODAY, level, { acked, numberOnly }), acked ? 'silent' : 'allowed', at);
    // 登録は、番号だけかどうかだけで決まる。
    assert.equal(noahHandRule('registration.start', 'agentboard', TODAY, 'document', { acked, numberOnly }), numberOnly ? 'allowed' : 'person', at);
    assert.equal(noahHandRule('registration.start', 'coconala-requests', TODAY, 'document', { acked, numberOnly }), 'person', at);
  }
  // 省いた時は、入口の聞き方（同意すれば、端末が送る売り場か）と、番号だけではない登録。
  assert.equal(noahHandRule('earn.proposal.send', 'coconala-requests', TODAY), 'silent');
  assert.equal(noahHandRule('registration.start', 'agentboard', TODAY, 'document'), 'person');
});

/** 本物の lib/noah-hands-server.ts を組み立て、手を動かす役に渡した部品を返す。 */
async function wired({ dove = true, trust = closedNoahTrust() } = {}) {
  let given; const looked = [];
  const stub = new Proxy({}, { get: () => () => undefined });
  const provider = { id: 'agentboard', fields: [] };
  const real = new Map(Object.entries({
    'cloudflare:workers': { env: { NOAH_HANDS: 'on', ...(dove ? { NOAH_DOVE: 'on', NOAH_HANDS_KEY: KEY } : {}) }, waitUntil: () => {} },
    './noah-hands-runner': { createNoahHandsRunner: (d) => { given = d; return {}; } },
    './noah-hands-executors': { ...stub, registrationDestinationLevel: () => 'document', registrationNeedsImage: () => false, createPaymentReadback: () => undefined, createPaymentReadbackExecutor: () => undefined, createRegistrationExecutor: () => undefined, createSourcesReadExecutor: () => undefined, firstEarningStatus: () => undefined },
    './noah-registration': { parseRegistrationProviders: () => [provider] }, './noah-registration-runtime-server': { noahRegistrationRuntime: () => ({ providers: [] }) },
    './noah-identity-seal-server': { noahIdentitySealEnabled: () => false },
    './noah-hands': await import('../lib/noah-hands.ts'), './noah-hands-rule': { noahHandRule }, './noah-sns-accounts': { noahSnsCipher }, './noah-hands-trust': { createHandTrust },
    './noah-hands-dispatch': { NOAH_HAND_DISPATCH_CIPHER_INFO, handOwnerSends, createProposalDispatchExecutor, createNoahHandDispatchStore: () => ({ device: async (owner) => { looked.push(owner); return null; } }) },
    './noah-trust-server': { noahTrustService: () => trust },
  }));
  loadRouteFixture(new URL('../lib/noah-hands-server.ts', import.meta.url), { has: () => true, get: (name) => real.get(name) ?? stub }).noahHandsRunner({});
  return { given, looked };
}
void test('組み立て: 手を動かす役へ渡す決まりは、同意の有無を通す（外すと、同意の無い売り場の応募の文が、本人の一覧に入らない）。番号だけの登録も、同じ関数で分かれる', async () => {
  const { given } = await wired();
  assert.equal(given.rule('earn.proposal.send', 'coconala-requests', true), 'silent');
  assert.equal(given.rule('earn.proposal.send', 'coconala-requests', false), 'allowed');
  for (const acked of [true, false]) assert.equal(given.rule('registration.start', 'agentboard', acked), 'allowed', '番号だけの登録');
});
void test('組み立て: 「本人が送る道か」を渡すのは、任せ方と Dove の両方が開いている時だけ', async () => {
  const open = { open: true, pass: async () => ({ decision: 'run' }) };
  assert.ok(!('ownerSends' in (await wired()).given));
  assert.ok(!('ownerSends' in (await wired({ dove: false, trust: open })).given));
  const { given, looked } = await wired({ trust: open });
  assert.equal(await given.ownerSends(OWNER, 'coconala-requests', TODAY, true, 'earn.proposal.send'), true, 'パソコンがつながっていない');
  assert.deepEqual(looked, [OWNER]);
});

/** 手の土台 + 本物の箱 + 本物の任せ方（send の段は level）。scoring の時は、案を比べる役も本物。 */
async function world(t, { level = 'ask', acks = ACK, mac = false, scoring = false, ownerSends, scopes = true } = {}) {
  const box = /** @type {any} */ ({});
  const f = handsFixture(t, {
    rule: (hand, id, acked) => noahHandRule(hand, id, TODAY, undefined, { acked }),
    destination: (_hand, id) => (['coconala-requests', 'crowdworks-jobs'].includes(id) ? { level: 'none' } : null),
    executors: { 'earn.proposal.send': (ctx, args) => box.execute(ctx, args) }, trust: (input) => box.trust(input), ownerSends: (...args) => box.ownerSends(...args),
  });
  for (const name of ['0095_noah_hand_dispatches.sql', '0121_noah_proposal_scoring.sql', '0090_noah_trust.sql', '0103_noah_trust_notify.sql', ...(scopes ? ['0140_noah_hand_applications.sql'] : [])]) f.sql.exec(ddl(name));
  const store = createNoahHandDispatchStore({ db: f.db }), direct = createProposalDispatchExecutor({ store, cipher: noahSnsCipher(KEY, NOAH_HAND_DISPATCH_CIPHER_INFO) });
  const service = createNoahTrustService({
    open: true, store: createNoahTrustStore({ db: f.db }), now: f.time, uuid: f.uuid, authenticate: async () => OWNER, notify: async () => undefined,
    approved: async (owner, row) => { const event = handApprovedEvent(owner, row, f.time()); if (event) await f.engine.enqueue(event); },
  });
  const post = async (body) => {
    const r = await service.handle(new Request(`${ORIGIN}/api/noah/trust`, { method: 'POST', headers: { Origin: ORIGIN, 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: await ownerScopeFor(OWNER) }, body: JSON.stringify(body) }));
    assert.equal(r.status, 200);
  };
  await post({ action: 'set', category: 'send', level, revision: 0 });
  box.trust = createHandTrust(service); box.ownerSends = ownerSends ?? handOwnerSends(store);
  const scoringStore = createNoahProposalScoringStore({ db: f.db });
  const CRITERIA = ['understanding', 'proof', 'risk', 'effort', 'trust', 'next'];
  let drafts = 0;
  const run = createNoahProposalScoringRun({
    store: scoringStore, cipher: noahSnsCipher(KEY, NOAH_PROPOSAL_SCORING_CIPHER_INFO), dispatch: direct, now: f.time, uuid: f.uuid, maxCandidates: 3, seed: () => 'fixed-seed-for-test',
    runtime: async (body) => {
      if (body.action === 'eve-models') return Response.json({ models: eveCloudModels });
      if (body.action === 'owner-usage') return Response.json({ used: 0, limit: 2400 });
      if (body.action === 'proposal-draft') { drafts += 1; return Response.json({ text: `案その${drafts}です。${'CSVの列をそろえ、重複を消し、変えた所の一覧を付けます。制作にはAIを使い、納品前に担当者が内容を確認します。'.repeat(4)}` }); }
      const at = (e) => (e.text.startsWith('案その1') ? 5 : 3), entries = body.packet.entries;
      return Response.json({ ranking: [...entries].sort((a, b) => at(b) - at(a)).map((e) => e.label), scores: entries.map((e) => ({ label: e.label, criteria: Object.fromEntries(CRITERIA.map((id) => [id, at(e)])), gates: { facts: true, rules: true, asks: true }, evidence: '採点の理由です' })) });
    },
    readPosting: async (_source, id) => ({ id, channel: 'coconala', url: null, title: '売上の表の整形', category: null, body: '毎週の売上の表をそろえてください。列の名前は見本に合わせます。'.repeat(3), budgetMinYen: 3000, budgetMaxYen: 8000, closesOn: '2026-12-18', deliveryOn: null, applicants: null, clientRequiresNda: false }),
    authorModel: async () => undefined, notice: async () => undefined, failed: async () => undefined, log: () => undefined,
  });
  box.execute = scoring ? run.executor : direct;
  const connect = async () => store.addDevice({ id: DEVICE, ownerId: OWNER, name: 'Mac', keySha256: await sha256('k'), now: f.time() });
  if (mac) await connect();
  await f.entrust(); await f.agree({ acks, destinations: ['coconala-requests', 'crowdworks-jobs'] });
  await f.read(['coconala_100', 'coconala_101']);
  await f.handsStore.putPostings({ ownerId: OWNER, agentId: AGENT, source: 'crowdworks-jobs', now: f.time(), postings: [{ posting: 'crowdworks_77', propose: true, floorYen: 3000 }] });
  return {
    f, store, run, scoringStore, connect,
    waiting: () => f.rows('noah_trust_requests', "state = 'waiting' ORDER BY rowid"),
    approve: (row) => post({ action: 'decide', requestId: row.id, answer: 'approve', via: 'screen', revision: row.revision }),
    requests: () => f.count('noah_trust_requests'),
    boxes: () => f.rows('noah_hand_dispatches').map((r) => (r.device_id ? 'device' : 'owner')),
    listed: async () => (await store.ownerWaiting(OWNER, AGENT, f.time())).length,
    taken: async () => (await store.take(await store.device(OWNER), f.time(), yes)).job !== null,
    steps: async (n = 12) => { for (let i = 0; i < n; i += 1) { await run.step(); f.advance(60_000); } },
  };
}

void test('任せ方が「たずねる」でも、本人が自分で送る応募は、許可を聞かずに本人の一覧へ入る（押すのは 1 回）。端末へは渡らない', async (t) => {
  for (const [name, options, text] of [
    ['注意に同意していない（パソコンあり）', { acks: [], mac: true }, SEND()],
    ['同意したが、パソコンが無い', {}, SEND()],
    ['本人が送ると決まっている売り場', { mac: true }, SEND('crowdworks_77', { source: 'crowdworks-jobs' })],
  ]) {
    const w = await world(t, options);
    await w.f.round(text);
    assert.deepEqual([w.requests(), w.boxes(), await w.listed()], [0, ['owner'], 1], name);
    // 後からパソコンがつながっても、聞いていない応募は、端末へ渡らない。
    if (!options.mac) await w.connect();
    assert.equal(await w.taken(), false, name);
  }
});

void test('任せ方が「たずねる」の時、自動で送る応募は、許可の前は 0 件。許可の後に 1 件だけ、端末へ渡る', async (t) => {
  const w = await world(t, { mac: true });
  await w.f.round(SEND());
  assert.deepEqual([w.waiting().length, w.boxes(), await w.listed()], [1, [], 0]);
  assert.equal(await w.taken(), false);
  await w.approve(w.waiting()[0]);
  await w.f.round(SEND());
  assert.deepEqual([w.boxes(), await w.taken()], [['device'], true]);
});

void test('どちらの道かを読めない時は、今までどおり許可を聞く。聞かなかった応募を、実行する役が端末へ入れる事も無い', async (t) => {
  const w = await world(t, { ownerSends: async () => { throw new Error('D1'); } });
  await w.f.round(SEND());
  assert.deepEqual([w.waiting().length, w.boxes()], [1, []]);
  // 「本人が送る道」と決めた後、箱へ入れる前に、パソコンがつながった形。
  const late = await world(t, { ownerSends: async () => true, mac: true });
  await late.f.round(SEND());
  assert.deepEqual([late.requests(), late.boxes(), await late.taken()], [0, ['owner'], false]);
});

void test('案を比べている間にパソコンがつながっても、聞いていない応募は、本人の一覧に入る。聞いて許可された応募は、端末へ渡る', async (t) => {
  const w = await world(t, { scoring: true });
  await w.f.round(SEND());
  assert.deepEqual([w.requests(), w.boxes()], [0, []]);
  await w.connect();
  await w.steps();
  assert.deepEqual([w.boxes(), await w.listed(), await w.taken()], [['owner'], 1, false]);
  const auto = await world(t, { scoring: true, mac: true });
  await auto.f.round(SEND());
  await auto.approve(auto.waiting()[0]);
  await auto.f.round(SEND());
  await auto.steps();
  assert.deepEqual([auto.boxes(), await auto.taken()], [['device'], true]);
});

void test('案を比べている途中で本人が期限を延ばしたら、延ばした委任状の下で続ける。止めた時・出し直した時は、送らずに閉じる', async (t) => {
  for (const [name, change, boxes] of [
    ['延ばした', async (w, id) => {
      const [m] = w.f.rows('noah_mandates');
      assert.equal(await createNoahHandTerms({ db: w.f.db }).extend({ ownerId: OWNER, agentId: AGENT, mandateId: id, newId: w.f.uuid(), textVersion: String(m.text_version), designDigest: String(m.design_digest), now: w.f.time() }), 'extended');
    }, ['device']],
    ['止めた', async (w) => { assert.equal(await w.f.handsStore.revoke(OWNER, AGENT, w.f.time()), true); }, []],
    ['出し直した', async (w) => { await w.f.agree({ acks: ACK, destinations: ['coconala-requests'] }); }, []],
  ]) {
    const w = await world(t, { scoring: true, mac: true, level: 'trust' });
    await w.f.agree({ acks: ACK, destinations: ['coconala-requests'], months: 1 });
    w.f.advance(5 * DAY); await w.f.read(['coconala_100']);
    await w.f.round(SEND());
    await w.steps(2);
    await change(w, String(w.f.rows('noah_mandates', 'revoked_at IS NULL')[0].id));
    await w.steps();
    assert.deepEqual(w.boxes(), boxes, name);
    assert.equal(w.f.rows('noah_hand_calls')[0].state, boxes.length ? 'claimed' : 'failed', name);
    assert.equal(await w.taken(), boxes.length > 0, name);
  }
});

void test('文の版が上がって手が止まった知らせ: 見回りと、Agent が起きた時の、どちらが先でも、同じ委任状で 1 回だけ鳴る。その後に切れても、増えない', async (t) => {
  for (const first of ['見回り', '起きた時']) {
    const f = handsFixture(t);
    f.sql.exec(ddl('0140_noah_hand_applications.sql'));
    await f.entrust(); const id = await f.agree();
    f.sql.exec('DROP TRIGGER noah_mandates_frozen'); f.sql.exec("UPDATE noah_mandates SET text_version = 'noah-mandate/2026-12-14'");
    const sweep = () => sweepMandateNotices({ terms: createNoahHandTerms({ db: f.db }), notice: f.engine.handNotice, delivered: (o, a, k) => mandateNoticeDelivered(f.db, o, a, k), now: f.time });
    const rows = () => f.rows('noah_standing_messages', "code LIKE 'hands:mandate%' ORDER BY rowid").map((m) => [m.code, m.dedupe_key]);
    if (first === '見回り') assert.equal(await sweep(), 1);
    await f.round('今日の分です。');
    await sweep(); await sweep();
    await f.round('今日の分です。');
    const told = [[first === '見回り' ? 'hands:mandate-reagree' : 'hands:mandate', `hands:mandate:${id}`]];
    assert.deepEqual(rows(), told, first);
    f.set(Number(f.rows('noah_mandates')[0].expires_at) + HOUR);
    await sweep(); await sweep();
    assert.deepEqual(rows(), told, `${first}・切れた後`);
  }
});

void test('委任状が切れて手が止まった知らせ: 見回りと、Agent が起きた時の、どちらが先でも、同じ委任状で 1 回だけ鳴る。切れる前の知らせは別に残る', async (t) => {
  for (const first of ['見回り', '起きた時']) {
    const f = handsFixture(t);
    f.sql.exec(ddl('0140_noah_hand_applications.sql'));
    await f.entrust(); const id = await f.agree();
    const sweep = () => sweepMandateNotices({ terms: createNoahHandTerms({ db: f.db }), notice: f.engine.handNotice, delivered: (o, a, k) => mandateNoticeDelivered(f.db, o, a, k), now: f.time });
    const rows = () => f.rows('noah_standing_messages', "code LIKE 'hands:mandate%' ORDER BY rowid").map((m) => m.dedupe_key);
    f.set(Number(f.rows('noah_mandates')[0].expires_at) - 6 * DAY);
    assert.equal(await sweep(), 1);
    assert.deepEqual(rows(), [`hands:mandate:${id}:soon-7`]);
    f.advance(6 * DAY + HOUR);
    if (first === '見回り') await sweep();
    await f.round('今日の分です。');
    await sweep(); await sweep();
    await f.round('今日の分です。');
    assert.deepEqual(rows(), [`hands:mandate:${id}:soon-7`, `hands:mandate:${id}`], first);
  }
});
