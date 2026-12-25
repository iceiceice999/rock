// 手の門の「登録エージェントが付いていて、その手に要る項目がそろっている」（R-noah-registration-agent-03、W-noah-registration-agent-4、受入 3）。
// 実在の売り場・登録先へは送らない（実行する役は、全部 fixtures の偽物）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { handsFixture, reply, handLine, proposal, PLAN_H, SECRETS, OWNER, AGENT, NOW, DIGEST } from './fixtures/noah/hands.mjs';
import { handGate, handGateFailures } from '../lib/noah-hand-gate.ts';
import { HAND_REGISTRATION_REUSE, HAND_REGISTRATION_SEAT, handNeedsRegistration, handRegistration, handSeat, withHandSeat } from '../lib/noah-hands-registration.ts';
import { handMonthsLater, handTarget, NOAH_HAND_NAMES, NOAH_MANDATE_TEXT_VERSION } from '../lib/noah-hands.ts';
import { emptyNoahProfile, PROFILE_CONSENT_VERSION } from '../lib/noah-profile-contract.ts';
import { noahHandRule } from '../lib/noah-hands-rule.ts';
import { registrationHandoff } from '../lib/noah-hands-executors.ts';
import { createNoahHandsApi } from '../lib/noah-hands-api.ts';
import { createNoahHandsStore } from '../lib/noah-hands-store.ts';
import { noahFirstEarningStore } from '../lib/noah-first-earning.ts';
import { ownerScopeFor } from '../lib/owner-intent.ts';

const TODAY = '2026-12-13';
const profile = (fields = {}, over = {}) => ({ ...emptyNoahProfile(), reuseEnabled: true, consents: [{ version: PROFILE_CONSENT_VERSION, at: 1, action: 'save', fields: Object.keys(fields), documents: [] }], fields, ...over });
const SITE = [{ profileField: 'name', required: true }, { profileField: 'address', required: true }, { profileField: 'phone', required: false }, { profileField: 'identityDocument', required: true }, { required: true }];
const DOC = { id: 'd', name: SECRETS[3], type: 'image/png', bytes: 1, uploadedAt: 1 };
const FULL = { name: SECRETS[0], email: 'taro@example.test' };
const SEND = handLine('earn.proposal.send', proposal('coconala_100'));
const READ = handLine('earn.sources.read', { source: 'coconala-requests' });
const events = (f) => f.context().wokenBy.map((w) => w.text ?? '').join('\n');

/** 今の登録情報（途中で替えられる）と、eSIM か試しかを、本番と同じ関数で読む土台。初めは eSIM の人。 */
function withProfile(t, first, options = {}) {
  let current = first; const asked = [], seat = { esim: async () => true, trial: async () => null };
  const registration = async (owner, hand) => { asked.push(hand); return withHandSeat(handRegistration(current, hand, hand === 'registration.start' ? SITE : undefined), await handSeat(() => seat.esim(owner), () => seat.trial(owner))); };
  return { ...handsFixture(t, { registration, ...options }), registration, asked, seat, save: (next) => { current = next; } };
}
/** 試しの状態を、本物の表と lib/noah-first-earning.ts で読む。 */
async function withTrial(t) {
  const f = withProfile(t, profile(FULL));
  f.sql.exec(readFileSync(new URL('../drizzle/0060_noah_first_earning.sql', import.meta.url), 'utf8'));
  const first = noahFirstEarningStore(f.db), scope = await ownerScopeFor(OWNER);
  f.seat.esim = async () => false;
  f.seat.trial = async (owner) => first.status(await ownerScopeFor(owner), f.time());
  await f.entrust(); await f.agree(); await f.read(['coconala_100', 'coconala_101', 'coconala_102', 'coconala_103']);
  return {
    ...f, enroll: () => first.enroll(scope, 'reviewer', f.time()),
    stage: (stage) => f.sql.prepare("UPDATE noah_first_earnings SET stage = ?, order_digest = ?, payout_digest = ?, amount_yen = 5000, bank_date = '2026-12-12' WHERE owner_scope = ?").run(stage, 'a'.repeat(64), stage === 'bank_confirmed' ? 'b'.repeat(64) : null, scope),
    sent: () => f.calls.filter((c) => c.hand === 'earn.proposal.send').map((c) => c.args.posting),
  };
}
const APPLY = (id) => reply(handLine('earn.proposal.send', proposal(id)));
const input = (over = {}) => {
  const args = proposal('coconala_100');
  return {
    now: NOW, open: true, bound: true, ownerId: OWNER, hand: 'earn.proposal.send', args, destination: 'coconala-requests', target: handTarget('earn.proposal.send', args), level: 'none', known: true,
    design: { hands: PLAN_H.hands, digest: DIGEST }, rule: 'allowed', brakes: [], previous: null, today: TODAY, offerFloorYen: () => 3000,
    mandate: { id: 'm', ownerId: OWNER, agentId: AGENT, designDigest: DIGEST, hands: PLAN_H.hands, level: 'contact', destinations: ['coconala-requests', 'test-site'], future: 'auto', sendsPerDay: 10, signupsPerMonth: 5, mode: 'auto', acks: [], textVersion: NOAH_MANDATE_TEXT_VERSION, agreedAt: NOW, expiresAt: handMonthsLater(NOW, 12), revokedAt: null },
    posting: { decision: 'propose', floorYen: 3000, readAt: NOW - 1 }, counts: { sendsToday: 0, signupsThisMonth: 0, runsThisRun: 0 }, ...over,
  };
};

void test('項目: 足りない物の名前だけを返す。同意が無い・止めた・古い版の時は、付いていないと読む', () => {
  assert.deepEqual(handRegistration(emptyNoahProfile(), 'earn.proposal.send'), { attached: false, missing: [HAND_REGISTRATION_REUSE, '氏名', 'メール'] });
  assert.deepEqual(handRegistration(profile(FULL), 'earn.proposal.send'), { attached: true, missing: [] });
  assert.deepEqual(handRegistration(profile({ ...FULL, email: '  ' }), 'earn.proposal.send').missing, ['メール']);
  assert.equal(handRegistration(profile(FULL, { reuseEnabled: false }), 'earn.proposal.send').attached, false);
  assert.equal(handRegistration(profile(FULL, { consents: [{ version: 'old', at: 1, action: 'save', fields: [], documents: [] }] }), 'earn.proposal.send').attached, false);
  // 登録の手は、その登録先の必須の項目だけを見る（任意の電話番号は聞かない）。
  // 書類は新しく足せないので、無くても・期限が切れても、足りない項目に数えない（前は数えていて、直せない案内で止まり続けた）。
  assert.deepEqual(handRegistration(profile(FULL), 'registration.start', SITE).missing, ['住所']);
  const all = { ...FULL, address: SECRETS[1] };
  assert.deepEqual(handRegistration(profile(all, { documents: [DOC] }), 'registration.start', SITE).missing, []);
  assert.deepEqual(handRegistration(profile(all), 'registration.start', SITE).missing, []);
  const expired = handRegistration(profile({ ...all, identityExpiry: '2026-12-12' }, { documents: [DOC] }), 'registration.start', SITE);
  assert.deepEqual(expired.missing, []);
  for (const secret of SECRETS) assert.ok(!JSON.stringify(expired).includes(secret));
});

void test('門: 登録が無い時は止めて名前を返す。渡し忘れも止まる。見るのは、新しく仕事を取りに行く手だけ', () => {
  const missing = ['氏名'];
  assert.deepEqual(handGate(input({ registration: { attached: true, missing: [] } })), { decision: 'run', reason: null });
  assert.deepEqual(handGate(input({ registration: { attached: true, missing } })), { decision: 'ask', reason: 'registration_missing', missing });
  assert.deepEqual(handGate(input({ registration: { attached: false, missing: [] } })), { decision: 'ask', reason: 'registration_missing', missing: [] });
  assert.equal(handGate(input()).reason, 'registration_missing');
  // ほかも欠けていたら、聞かずに止める。
  assert.equal(handGate(input({ registration: { attached: true, missing }, brakes: ['all'] })).decision, 'skip');
  // もう受けた仕事の続き（返信・納品・入金の読み戻し）と、探す手は、登録が無くても、この条件では止まらない。
  const gated = NOAH_HAND_NAMES.filter((hand) => handGateFailures(input({ hand })).failures.includes('registration_missing'));
  assert.deepEqual(gated, ['registration.start', 'earn.proposal.send']);
  assert.deepEqual(NOAH_HAND_NAMES.filter(handNeedsRegistration), gated);
  for (const hand of ['earn.reply.send', 'earn.delivery.submit', 'earn.payment.readback']) {
    const base = input({ hand, design: { hands: [hand], digest: DIGEST } });
    assert.equal(handGate({ ...base, mandate: { ...base.mandate, hands: [hand] }, registration: { attached: false, missing: [HAND_REGISTRATION_SEAT] } }).decision, 'run', hand);
  }
});

void test('eSIM か試しか: どちらかが真なら付いている。どちらでもない時は名前だけ。真が無くて読めない物がある時は投げる', async () => {
  const no = async () => false, yes = async () => true, none = async () => null, broken = async () => { throw new Error(SECRETS[0]); };
  const stage = (value) => async () => ({ stage: value });
  assert.equal(await handSeat(yes, none), true);
  assert.equal(await handSeat(yes, broken), true);
  for (const value of ['preparing', 'contracted', 'delivered', 'payout_pending', 'bank_reported']) assert.equal(await handSeat(no, stage(value)), true, value);
  assert.equal(await handSeat(broken, stage('preparing')), true);
  for (const value of ['bank_confirmed', 'cancelled']) assert.equal(await handSeat(no, stage(value)), false, value);
  assert.equal(await handSeat(no, none), false);
  await assert.rejects(handSeat(broken, none), { message: 'hand-seat-unavailable' });
  await assert.rejects(handSeat(no, broken), { message: 'hand-seat-unavailable' });
  await assert.rejects(handSeat(broken, stage('bank_confirmed')), { message: 'hand-seat-unavailable' });
  const full = handRegistration(profile(FULL), 'earn.proposal.send');
  assert.deepEqual(withHandSeat(full, true), { attached: true, missing: [] });
  assert.deepEqual(withHandSeat(full, false), { attached: false, missing: [HAND_REGISTRATION_SEAT] });
  assert.deepEqual(withHandSeat(handRegistration(emptyNoahProfile(), 'earn.proposal.send'), false).missing, [HAND_REGISTRATION_SEAT, HAND_REGISTRATION_REUSE, '氏名', 'メール']);
  assert.doesNotMatch(HAND_REGISTRATION_SEAT, /[0-9０-９円¥$]/u);
});

void test('試し: 最初の入金の前は、eSIM が無くても応募まで進む。終わると新しい応募だけ止まり、探す手と相談の回は動く。eSIM を入れると、また進む', async (t) => {
  const f = await withTrial(t);
  // まだ試しに登録していない人は、止まる。
  await f.round(APPLY('coconala_100'));
  assert.deepEqual(f.sent(), []);
  await f.enroll();
  await f.round(APPLY('coconala_100'));
  f.stage('bank_reported'); // 本人の報告だけでは、試しは終わらない。
  await f.round(APPLY('coconala_101'));
  assert.deepEqual(f.sent(), ['coconala_100', 'coconala_101']);
  f.stage('bank_confirmed');
  await f.round(reply(READ, handLine('earn.proposal.send', proposal('coconala_102'))));
  assert.deepEqual(f.sent(), ['coconala_100', 'coconala_101']);
  assert.equal(f.calls.at(-1).hand, 'earn.sources.read');
  const row = f.rows('noah_hand_calls', "target_key = 'coconala_102'")[0];
  assert.deepEqual([row.decision, row.reason, row.state], ['ask', 'registration_missing', 'skipped']);
  await f.round(reply('say: 相談の返事'));
  assert.ok(events(f).includes(JSON.stringify({ missing: [HAND_REGISTRATION_SEAT] }).slice(1, -1)));
  // もう出した応募の記録は、そのまま残る。
  assert.deepEqual(f.rows('noah_hand_calls', "target_key IN ('coconala_100', 'coconala_101') AND decision = 'run'").map((r) => r.state), ['sent', 'sent']);
  f.seat.esim = async () => true;
  await f.round(APPLY('coconala_103'));
  assert.equal(f.sent().at(-1), 'coconala_103');
  // eSIM をやめると、また止まる。
  f.seat.esim = async () => false;
  await f.read(['coconala_104']); await f.round(APPLY('coconala_104'));
  assert.equal(f.sent().at(-1), 'coconala_103');
  const kept = JSON.stringify([f.rows('noah_hand_calls'), f.logs, events(f)]);
  for (const value of [SECRETS[0], FULL.email]) assert.ok(!kept.includes(value), value);
});

void test('eSIM も試しも読めない時は止まる。名前は返さない（無いとは言い切れないため）', async (t) => {
  const f = await withTrial(t); await f.enroll();
  f.seat.esim = f.seat.trial = async () => { throw new Error('unavailable'); };
  await f.round(reply(READ, handLine('earn.proposal.send', proposal('coconala_100'))));
  assert.deepEqual(f.calls.map((c) => c.hand), ['earn.sources.read']);
  await f.round(reply('say: 続き'));
  assert.doesNotMatch(events(f), /"missing"/u);
});

void test('自分の用事だけの回: 登録も eSIM も無い人でも始まって返り、登録の状態を 1 回も読まない', async (t) => {
  const { hands: _hands, ...plain } = PLAN_H;
  for (const options of [{}, { plan: plain }]) {
    const f = withProfile(t, emptyNoahProfile(), options);
    f.seat.esim = f.seat.trial = async () => { throw new Error('unavailable'); };
    await f.entrust();
    await f.round(reply('say: 今日の予定をまとめました。'));
    assert.equal(f.rt.starts.length, 1);
    await f.round(reply('say: 続きです。')); // 前の回を受け終えているので、次の回も始まる。
    assert.equal(f.rt.starts.length, 2);
    assert.deepEqual(f.asked, []);
    assert.equal(f.count('noah_hand_calls'), 0);
  }
});

void test('受入 3: 登録が無い人の仕事を取る手は動かず、名前が Agent に返る。相談の回と読む手は動く。足せば、同じ募集に 1 回だけ出る', async (t) => {
  const f = withProfile(t, profile({ address: SECRETS[1] }, { reuseEnabled: false }));
  await f.entrust(); await f.agree({ level: 'document' });
  await f.round(reply(READ, SEND, handLine('registration.start', { destination: 'kyc-site', level: 'document' })));
  assert.deepEqual(f.calls.map((c) => c.hand), ['earn.sources.read']);
  assert.deepEqual(f.asked, ['earn.proposal.send', 'registration.start']);
  const row = f.rows('noah_hand_calls', "hand = 'earn.proposal.send'")[0];
  // まだ読んでいない募集でもあるので、聞かずに止まる（skip）。
  assert.deepEqual([row.decision, row.reason, row.state], ['skip', 'registration_missing', 'skipped']);
  await f.round(reply('say: 相談の返事')); // 登録が無くても、相談の回は始まり、返る。
  assert.match(events(f), /"missing":\["登録情報の保存と再利用の同意","氏名","メール"\]/u);
  const kept = [events(f), JSON.stringify(f.rows('noah_hand_calls')), JSON.stringify(f.logs)].join('\n');
  for (const secret of SECRETS) assert.ok(!kept.includes(secret), secret);
  // 止めた行は「出した」に数えない。そろえた後は通り、2 回目は出ない。
  f.save(profile(FULL)); await f.read(['coconala_100']);
  await f.round(reply(SEND)); await f.round(reply(SEND));
  assert.equal(f.calls.filter((c) => c.hand === 'earn.proposal.send').length, 1);
});

void test('登録情報を読めない時は、止まる（動かした手は 0）', async (t) => {
  const f = handsFixture(t, { registration: async () => { throw new Error(SECRETS[0]); } });
  await f.entrust(); await f.agree(); await f.read(['coconala_100']);
  await f.round(reply(SEND));
  assert.equal(f.calls.length, 0);
  assert.equal(f.rows('noah_hand_calls')[0].reason, 'registration_missing');
  assert.ok(!JSON.stringify([f.logs, f.rows('noah_hand_calls')]).includes(SECRETS[0]));
});

void test('同じ実行を同時に 2 回受けても、止めた記録は 1 行・知らせは 1 回。もう一度止まっても、知らせは増えない', async (t) => {
  const f = withProfile(t, emptyNoahProfile());
  await f.entrust(); await f.agree(); await f.read(['coconala_100']);
  await f.engine.enqueue({ ownerId: OWNER, agentId: AGENT, source: 'owner_message', eventKey: 'now:x', payload: { at: NOW, text: '進めて' } });
  await f.engine.tick();
  f.rt.jobs.set(f.rt.starts[0].runId, { state: 'returned', text: reply(SEND) });
  await Promise.all([f.engine.settleRuns({}), f.engine.settleRuns({})]);
  assert.equal(f.count('noah_hand_calls'), 1);
  assert.equal(f.count('noah_standing_messages', "code = 'hands:ask'"), 1);
  await f.round(reply(SEND));
  assert.equal(f.calls.length, 0);
  assert.equal(f.count('noah_hand_calls'), 2);
  assert.equal(f.count('noah_standing_messages', "code = 'hands:ask'"), 1);
});

void test('設定が閉じている時: 登録情報を読まず、手の記録も 0（今の動きと同じ）', async (t) => {
  const f = withProfile(t, emptyNoahProfile(), { open: false });
  await f.entrust(); await f.agree();
  await f.round(reply(SEND));
  assert.equal(f.count('noah_hand_calls'), 0);
  assert.deepEqual(f.asked, []);
});

void test('画面の入口: 止まった手に、今足りない名前だけを付ける。そろえたら空。読めない時は付けない', async (t) => {
  const f = withProfile(t, profile({ name: SECRETS[0] }));
  await f.entrust(); await f.agree(); await f.read(['coconala_100']);
  await f.round(reply(READ, SEND));
  const view = async (registration) => {
    const handle = createNoahHandsApi({ open: true, authenticate: async () => OWNER, store: createNoahHandsStore({ db: f.db }), agents: { get: async () => ({ plan: PLAN_H }) }, destinations: () => [], isOperator: async () => false, now: () => NOW, ...(registration ? { registration } : {}) });
    const text = await (await handle(new Request('https://noah.test/api/noah/hands'))).text();
    assert.ok(!text.includes(SECRETS[0]));
    const { calls } = JSON.parse(text);
    assert.equal('missing' in calls.find((c) => c.hand === 'earn.sources.read'), false);
    return calls.find((c) => c.hand === 'earn.proposal.send').missing;
  };
  assert.deepEqual(await view(f.registration), ['メール']);
  f.save(profile(FULL));
  assert.deepEqual(await view(f.registration), []);
  assert.equal(await view(async () => { throw new Error('unavailable'); }), undefined);
  assert.equal(await view(), undefined);
});

void test('書類が要る登録: 書類が無い人は person_only で本人に渡り、登録の画面への道（handoff）が返る。直せる項目が欠けている間だけ、その名前が出る', async (t) => {
  const site = { id: 'kyc-site', name: '見本', agentIds: ['agent-x'], fields: SITE.map((field, i) => ({ ...field, key: `f${i}`, label: field.profileField ?? 'x', type: field.profileField === 'identityDocument' ? 'file' : 'text' })) };
  // 本番と同じ決まりの関数（書類の段の登録は person）。
  const f = withProfile(t, profile(FULL), { rule: (hand, id) => noahHandRule(hand, id, TODAY, id === 'kyc-site' ? 'document' : 'none') });
  await f.entrust(); await f.agree({ level: 'document' });
  const signup = async () => {
    await f.round(reply(handLine('registration.start', { destination: 'kyc-site', level: 'document' })));
    const handle = createNoahHandsApi({ open: true, authenticate: async () => OWNER, store: createNoahHandsStore({ db: f.db }), agents: { get: async () => ({ plan: PLAN_H }) }, destinations: () => [], isOperator: async () => false, now: () => NOW, registration: f.registration, handoff: () => registrationHandoff(site) });
    return (await (await handle(new Request('https://noah.test/api/noah/hands'))).json()).calls;
  };
  const [first] = await signup();
  assert.deepEqual([first.reason, first.missing, first.handoff], ['registration_missing', ['住所'], undefined]);
  f.save(profile({ ...FULL, address: SECRETS[1] })); f.advance(1000);
  const next = (await signup()).find((c) => c.id !== first.id);
  assert.deepEqual([next.decision, next.reason, next.state, next.missing], ['ask', 'person_only', 'skipped', undefined]);
  assert.equal(next.handoff.url, '/noah/registration?agent=agent-x');
  assert.ok(!next.handoff.fields.includes('identityDocument'), '書類は、登録情報から入る項目に数えない');
  assert.equal(f.calls.length, 0);
});

void test('相談・作る・つなぐ・自分の用事の道は、門を通らない（門を呼ぶのは手を動かす役だけ。その役を使うのは、続けて任せる本体だけ）', () => {
  const root = new URL('../', import.meta.url);
  const files = ['lib', 'app/api'].flatMap((dir) => readdirSync(new URL(dir, root), { recursive: true }).map(String).filter((name) => /\.tsx?$/u.test(name)).map((name) => `${dir}/${name}`));
  const sources = files.map((name) => [name, readFileSync(new URL(name, root), 'utf8')]);
  const users = (pattern) => sources.filter(([, text]) => pattern.test(text)).map(([name]) => name).sort();
  // 登録の頼み直し（lib/noah-registration-after.ts。W-noah-registration-agent-8）も、同じ門を通す。動かすのは、続けて任せるの合図だけ。
  assert.deepEqual(users(/\bhandGate(?:Failures)?\(/u), ['lib/noah-hand-gate.ts', 'lib/noah-hands-runner.ts', 'lib/noah-registration-after.ts']);
  assert.deepEqual(users(/from '\.\/noah-registration-after/u).filter((name) => !['lib/noah-hands-server.ts', 'lib/noah-standing-server.ts', 'lib/noah-standing-engine.ts'].includes(name)), []);
  assert.deepEqual(users(/\bcreateNoahHandsRunner\(/u), ['lib/noah-hands-runner.ts', 'lib/noah-hands-server.ts']);
  assert.deepEqual(users(/\bnoahHandsRunner\b/u), ['lib/noah-hands-server.ts', 'lib/noah-standing-server.ts']);
  assert.deepEqual(users(/\bhandRegistration\(/u), ['lib/noah-hands-registration.ts', 'lib/noah-hands-server.ts']);
  // eSIM か試しかを読むのも、門の組み立てだけ。端末へ渡す直前も、同じ読み方を使う。
  assert.deepEqual(users(/\bhandSeat\(/u), ['lib/noah-hands-registration.ts', 'lib/noah-hands-server.ts']);
  assert.deepEqual(users(/\bregistrationNeeds\(/u), ['lib/noah-hands-device-server.ts', 'lib/noah-hands-server.ts']);
  // 本番の組み立ては、門と画面の両方に、同じ読み方を渡す。
  assert.equal(sources.find(([name]) => name === 'lib/noah-hands-server.ts')[1].match(/registration: registrationNeeds\(providers\)/gu).length, 2);
});
