// 手の台帳・門・返事の読み取り・文の版（作業票 293 の 4 章の合格条件のうち、通信しない所）。
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  NOAH_HAND_LEDGER, NOAH_MANDATE_ACK_VERSION, NOAH_MANDATE_TEXT_VERSION, designHands, handArgs, handTarget, handDesignDigest, handPromptLines, mandateAcked, registrationFieldLevel, maxLevel, handMonthsLater,
} from '../lib/noah-hands.ts';
import { handGate, handGateFailures, HAND_GATE_REASONS } from '../lib/noah-hand-gate.ts';
import { parseStandingResult } from '../lib/noah-standing-contract.ts';
import { personalStandingPrompt, personalStandingPromptV2, NOAH_STANDING_PROMPT_VERSION, NOAH_STANDING_PROMPT_VERSION_V2 } from '../lib/noah-personal-agents.ts';
import { evePersonalPlan } from '../lib/eve-personal-build.ts';
import { PROPOSAL_TEXT, proposal } from './fixtures/noah/hands.mjs';

const NOW = Date.UTC(2026, 11, 13, 1, 0, 0);
const OWNER = 'user-owner-1';
const DIGEST = 'd'.repeat(64);
const mandate = (over = {}) => ({
  id: '00000000-0000-4000-8000-0000000000aa', ownerId: OWNER, agentId: '11111111-1111-4111-8111-111111111111', designDigest: DIGEST,
  hands: ['earn.sources.read', 'registration.start', 'earn.proposal.send'], level: 'contact', destinations: ['coconala-requests', 'kyc-site', 'test-site'], future: 'auto', sendsPerDay: 10, signupsPerMonth: 5,
  mode: 'auto', acks: [], textVersion: NOAH_MANDATE_TEXT_VERSION, agreedAt: NOW - 1000, expiresAt: handMonthsLater(NOW, 12), revokedAt: null, ...over,
});
/** 8 つの条件を全部満たす入力（応募の手）。 */
const passing = (over = {}) => {
  const args = proposal();
  return {
    now: NOW, open: true, bound: true, ownerId: OWNER, hand: 'earn.proposal.send', args, destination: 'coconala-requests',
    target: handTarget('earn.proposal.send', args), level: 'none', known: true,
    design: { hands: ['earn.sources.read', 'registration.start', 'earn.proposal.send'], digest: DIGEST }, mandate: mandate(), rule: 'allowed', brakes: [], previous: null,
    today: '2026-12-13', offerFloorYen: (offer) => (offer === 'csv-cleanup' ? 3000 : null), posting: { decision: 'propose', floorYen: 3000, readAt: NOW - 1000 }, counts: { sendsToday: 0, signupsThisMonth: 0, runsThisRun: 0 }, registration: { attached: true, missing: [] }, ...over,
  };
};

// W-noah-job-fetch-3 で、返信・納品・入金を読み戻す手が ready になった（前は ready 3 つ・planned 3 つ）。形の合わない引数が null になる事は、前と同じ。
void test('台帳: ready は 6 つ、planned は 0。台帳に無い手・形の合わない引数は null', () => {
  assert.deepEqual(Object.entries(NOAH_HAND_LEDGER).filter(([, e]) => e.status === 'ready').map(([n]) => n), ['earn.sources.read', 'registration.start', 'earn.proposal.send', 'earn.reply.send', 'earn.delivery.submit', 'earn.payment.readback']);
  for (const hand of ['earn.reply.send', 'earn.delivery.submit', 'web.open', 'code.run', '']) assert.equal(handArgs(hand, { source: 'coconala-requests' }), null, hand);
  // 入金を読み戻す手だけは、受注を指さない頼みがある。
  assert.deepEqual(handArgs('earn.payment.readback', { source: 'coconala-requests' }), { source: 'coconala-requests' });
});

void test('引数: 形と大きさ。これ以外の鍵は拒む', () => {
  assert.deepEqual(handArgs('earn.sources.read', { source: 'coconala-requests' }), { source: 'coconala-requests' });
  assert.deepEqual(handArgs('earn.sources.read', { source: 'coconala-requests', max: 4 }), { source: 'coconala-requests', max: 4 });
  for (const bad of [{ source: 'coconala-requests', max: 5 }, { source: 'coconala-requests', max: 0 }, { source: 'https://evil.example' }, { source: 'a', url: 'x' }, null, []]) assert.equal(handArgs('earn.sources.read', bad), null);
  assert.ok(handArgs('earn.proposal.send', proposal()));
  for (const bad of [proposal('p', { text: 'short' }), proposal('p', { priceYen: 1.5 }), proposal('p', { dueOn: '2026-02-30' }), { ...proposal(), extra: 1 }, proposal('p', { text: 'あ'.repeat(3001) })]) assert.equal(handArgs('earn.proposal.send', bad), null);
});

void test('registration.start の引数に、値を入れられる鍵は 0', () => {
  assert.deepEqual(handArgs('registration.start', { destination: 'test-site', level: 'contact' }), { destination: 'test-site', level: 'contact' });
  for (const key of ['name', 'address', 'email', 'phone', 'bankNumber', 'passport', 'values', 'documents', 'fields', 'profile']) {
    assert.equal(handArgs('registration.start', { destination: 'test-site', level: 'contact', [key]: 'x' }), null, key);
  }
  assert.equal(handArgs('registration.start', { destination: 'test-site', level: 'none' }), null);
});

void test('直し 1.6: 対象の鍵は決まった形だけ（大文字・先頭の 0・前後の空白・知らない源は、直さずに拒む）', () => {
  assert.ok(handArgs('earn.proposal.send', proposal('coconala_123')));
  for (const posting of ['COCONALA_123', 'coconala_0123', ' coconala_123', 'coconala_123 ', 'Coconala_123', 'coconala_', 'coconala_1234567890123']) {
    assert.equal(handArgs('earn.proposal.send', proposal(posting)), null, posting);
  }
  assert.equal(handArgs('earn.proposal.send', proposal('coconala_1', { source: 'other-board' })), null);
  for (const destination of ['Test-Site', ' test-site', 'test-site ', 'a:b', 'test.site']) assert.equal(handArgs('registration.start', { destination, level: 'contact' }), null, destination);
  for (const source of ['Coconala-Requests', 'a:b']) assert.equal(handArgs('earn.sources.read', { source }), null, source);
});

void test('2 回出さない鍵: 応募は source と posting、登録は destination、読む手は作らない', () => {
  assert.deepEqual(handTarget('earn.proposal.send', proposal('coconala_7')), { destination: 'coconala-requests', targetKey: 'coconala_7' });
  assert.deepEqual(handTarget('registration.start', { destination: 'test-site', level: 'contact' }), { destination: 'test-site', targetKey: 'test-site' });
  assert.equal(handTarget('earn.sources.read', { source: 'coconala-requests' }), null);
});

void test('設計の手: 4 つまで・ready だけ・重なりなし・台帳の順。無い時と空は undefined', () => {
  assert.equal(designHands(undefined), undefined);
  assert.equal(designHands([]), undefined);
  assert.deepEqual(designHands(['earn.proposal.send', 'earn.sources.read']), ['earn.sources.read', 'earn.proposal.send']);
  assert.equal(designHands(['earn.sources.read', 'earn.sources.read']), null);
  assert.equal(designHands(['web.open']), null);
  assert.equal(designHands(['a', 'b', 'c', 'd', 'e']), null);
  assert.equal(designHands('earn.sources.read'), null);
});

// 前の試験が「台帳にあるが planned の手」で守っていた事を、今つながっていない手で守る（見直し 8 番）。台帳に無い手（web.open）とは、別の事を見ている。
void test('設計の手: 台帳にあっても、今つながっていない手は、新しい設計に入らない（1 つでも混ざれば、全部を断る）。もう保存した設計は読める', () => {
  const connected = (hand) => hand !== 'earn.payment.readback';
  assert.equal(NOAH_HAND_LEDGER['earn.payment.readback'].status, 'ready');
  assert.equal(designHands(['earn.payment.readback'], connected), null);
  assert.equal(designHands(['earn.sources.read', 'earn.payment.readback'], connected), null);
  assert.deepEqual(designHands(['earn.reply.send', 'earn.sources.read'], connected), ['earn.sources.read', 'earn.reply.send']);
  assert.equal(designHands([], connected), undefined);
  assert.equal(designHands(['web.open'], () => true), null);
  assert.deepEqual(designHands(['earn.payment.readback']), ['earn.payment.readback']);
});

void test('手を持たない設計は、保存した JSON の差が 0（hands の鍵を足さない）', () => {
  const input = { name: '献立', summary: '毎日の献立を考える', input: '冷蔵庫の中身', outcome: '献立', acceptance: '3 品', workload: 'plan', steps: [{ agentId: null, role: '考える', output: '献立' }] };
  const expected = { name: '献立', summary: '毎日の献立を考える', input: '冷蔵庫の中身', outcome: '献立', acceptance: '3 品', workload: 'plan', steps: [{ role: '考える', output: '献立' }] };
  assert.equal(JSON.stringify(evePersonalPlan(input)), JSON.stringify(expected));
  assert.equal(JSON.stringify(evePersonalPlan({ ...input, hands: [] })), JSON.stringify(expected));
  assert.equal(JSON.stringify(evePersonalPlan({ ...input, hands: ['earn.proposal.send', 'earn.sources.read'] })), JSON.stringify({ ...expected, hands: ['earn.sources.read', 'earn.proposal.send'] }));
  assert.equal(evePersonalPlan({ ...input, hands: ['web.open'] }), null);
});

void test('v1 の文: 手を持つ設計でも、手の無い設計と 1 字も変わらない。版は v1 のまま', () => {
  const plan = { name: '鳩', steps: [{ role: 'a', output: 'b' }] };
  assert.equal(personalStandingPrompt({ ...plan, hands: ['earn.sources.read'] }, '{}'), personalStandingPrompt(plan, '{}'));
  assert.equal(NOAH_STANDING_PROMPT_VERSION, 'noah-standing-v1');
  assert.equal(NOAH_STANDING_PROMPT_VERSION_V2, 'noah-standing-v2');
  const v1 = personalStandingPrompt(plan, '{}');
  assert.ok(v1.includes('The only permission is to return text.'));
  const v2 = personalStandingPromptV2({ ...plan, hands: ['earn.sources.read'] }, '{}', handPromptLines(['earn.sources.read']), ['coconala-requests']);
  assert.ok(!v2.includes('The only permission is to return text.'));
  assert.ok(v2.includes("Nothing happens outside except the operations you write as use: lines that pass Noah's gate."));
  assert.ok(v2.includes('use: <hand> || <JSON arguments on one line>'));
  assert.ok(v2.includes('- earn.sources.read: '));
});

void test('返事の読み取り: v1 では use: は ignored に数えるだけ。v2 では 3 つまで、4 つ目から ignored', () => {
  const text = ['本文', '@@noah', 'use: earn.sources.read || {"source":"coconala-requests"}', 'use: a || {"x":1}', 'use: b || {"x":2}', 'use: c || {"x":3}', 'use: bad || not json'].join('\n');
  const v1 = parseStandingResult(text);
  assert.deepEqual(v1.uses, []);
  assert.equal(v1.ignored, 5);
  const v2 = parseStandingResult(text, 'v2');
  assert.deepEqual(v2.uses.map((u) => u.hand), ['earn.sources.read', 'a', 'b']);
  assert.deepEqual(v2.uses[0].args, { source: 'coconala-requests' });
  assert.equal(v2.ignored, 2);
  assert.deepEqual(parseStandingResult('本文\n@@noah\nuse: x || [1]', 'v2').uses, []);
});

void test('門: 8 つ全部を満たすと run', () => {
  assert.deepEqual(handGate(passing()), { decision: 'run', reason: null });
  assert.equal(PROPOSAL_TEXT.length >= 200, true);
});

void test('門: 条件を 1 つだけ欠くと、その印で skip（条件ごと）', () => {
  const cases = [
    ['closed', { open: false }],
    ['unbound', { bound: false }],
    ['not_in_design', { design: { hands: ['earn.sources.read'], digest: DIGEST } }],
    ['design_changed', { design: { hands: ['earn.sources.read', 'registration.start', 'earn.proposal.send'], digest: 'e'.repeat(64) } }],
    ['no_mandate', { mandate: null }],
    ['expired', { mandate: mandate({ expiresAt: NOW }) }],
    ['revoked', { mandate: mandate({ revokedAt: NOW - 1 }) }],
    ['out_of_scope', { mandate: mandate({ hands: ['earn.sources.read'] }) }],
    ['out_of_scope', { known: false }],
    ['new_destination', { mandate: mandate({ destinations: ['other-site'], future: 'ask' }) }],
    ['unverified', { rule: undefined }],
    ['unverified', { rule: 'unknown' }],
    ['rule_silent', { rule: 'silent' }],
    ['rule_forbidden', { rule: 'forbidden' }],
    ['brake', { brakes: ['all'] }],
    ['brake', { brakes: ['destination:coconala-requests'] }],
    ['brake', { brakes: [`owner:${OWNER}`] }],
    ['brake', { brakes: [`pair:${OWNER}:coconala-requests`] }],
    ['already', { previous: 'unknown' }],
    ['content', { args: proposal('coconala_100', { text: PROPOSAL_TEXT.replaceAll('AIを使', 'ツールを使') }) }],
    ['content', { args: proposal('coconala_100', { priceYen: 2999 }) }],
    ['content', { args: proposal('coconala_100', { dueOn: '2026-12-13' }) }],
    ['content', { args: proposal('coconala_100', { text: PROPOSAL_TEXT + ' https://example.com' }) }],
    ['content', { args: proposal('coconala_100', { offer: 'no-such-offer' }) }],
    ['not_read', { posting: null }],
    ['not_read', { posting: { decision: 'skip', floorYen: 3000, readAt: NOW - 1000 } }],
    ['not_read', { posting: { decision: 'propose', floorYen: 3000, readAt: NOW - 15 * 86_400_000 } }],
    ['not_read', { posting: { decision: 'propose', floorYen: 9000, readAt: NOW - 1000 } }],
    ['cap', { counts: { sendsToday: 10, signupsThisMonth: 0, runsThisRun: 0 } }],
    ['cap', { counts: { sendsToday: 0, signupsThisMonth: 0, runsThisRun: 3 } }],
  ];
  const regArgs = { destination: 'test-site', level: 'contact' };
  const registration = (over) => ({ hand: 'registration.start', args: regArgs, destination: 'test-site', target: handTarget('registration.start', regArgs), level: 'contact', posting: undefined, ...over });
  cases.push(['owner_denied', registration({ owner: 'deny' })], ['owner_denied', registration({ owner: 'paused' })]);
  // 後から足された相手: future が auto でも、本人確認の段なら聞く。auto で段が低ければ通る。
  const kyc = { destination: 'kyc-site', level: 'document' };
  assert.deepEqual(handGate(passing(registration({ args: kyc, destination: 'kyc-site', target: handTarget('registration.start', kyc), level: 'document', mandate: mandate({ destinations: ['coconala-requests'], level: 'document' }) }))), { decision: 'ask', reason: 'new_destination' });
  assert.equal(handGate(passing({ mandate: mandate({ destinations: ['other-site'] }) })).decision, 'run');
  for (const [reason, over] of cases) {
    const result = handGate(passing(over));
    assert.equal(result.decision, reason === 'new_destination' ? 'ask' : 'skip', reason);
    assert.equal(result.reason, reason, JSON.stringify(over).slice(0, 80));
  }
  assert.deepEqual(handGate(passing({ previous: 'unknown' })).previous, 'unknown');
  // 聞く印（本人の「毎回確かめる」・条件の変更）。名乗る手で、ほかが全部満たされた時。
  assert.deepEqual(handGate(passing(registration({ owner: 'confirm' }))), { decision: 'ask', reason: 'owner_confirm' });
  assert.deepEqual(handGate(passing(registration({ owner: 'changed' }))), { decision: 'ask', reason: 'changed' });
  assert.deepEqual(handGate(passing(registration({ owner: 'none' }))), { decision: 'run', reason: null });
  // 本人だけがする工程がある登録: 動かさずに、本人に知らせる。
  assert.deepEqual(handGate(passing(registration({ rule: 'person' }))), { decision: 'ask', reason: 'person_only' });
  assert.equal(handGate(passing(registration({ rule: 'person', brakes: ['all'] }))).decision, 'skip');
  // 聞く印でも、ほかが 1 つ欠けたら skip（ブレーキの時は聞かない）。
  assert.equal(handGate(passing(registration({ owner: 'confirm', brakes: ['all'] }))).decision, 'skip');
  assert.equal(new Set([...cases.map(([r]) => r), 'owner_confirm', 'changed', 'registration_missing', 'person_only']).size, HAND_GATE_REASONS.length);
});

void test('門: 名乗る手の段・月の数。読む手は、決まりの関数が無くても通る', () => {
  const args = { destination: 'kyc-site', level: 'document' };
  const base = passing({ hand: 'registration.start', args, destination: 'kyc-site', target: handTarget('registration.start', args), level: 'document' });
  assert.equal(handGate(base).reason, 'out_of_scope');
  assert.equal(handGate({ ...base, mandate: mandate({ level: 'document' }) }).decision, 'run');
  assert.equal(handGate({ ...base, mandate: mandate({ level: 'document' }), counts: { sendsToday: 0, signupsThisMonth: 5, runsThisRun: 0 } }).reason, 'cap');
  const read = passing({ hand: 'earn.sources.read', args: { source: 'coconala-requests' }, target: null, rule: undefined });
  assert.equal(handGate(read).decision, 'run');
});

void test('門: silent は委任状の acks にその相手がある時だけ通る。ask は confirm で範囲だけ欠けた時', () => {
  assert.equal(handGate(passing({ rule: 'silent', mandate: mandate({ acks: [{ destination: 'coconala-requests', version: NOAH_MANDATE_ACK_VERSION }] }) })).decision, 'run');
  assert.equal(handGate(passing({ mandate: mandate({ mode: 'confirm', hands: ['earn.sources.read'] }) })).decision, 'ask');
  // 範囲のほかにも欠けている時は skip（聞かない）。
  assert.equal(handGate(passing({ mandate: mandate({ mode: 'confirm', hands: ['earn.sources.read'] }), brakes: ['all'] })).decision, 'skip');
  assert.equal(handGate(passing({ mandate: mandate({ mode: 'confirm' }), brakes: ['all'] })).decision, 'skip');
  assert.deepEqual(handGateFailures(passing({ open: false, brakes: ['all'] })).failures, ['closed', 'brake']);
});

void test('門（R-06）: 委任状の範囲の中なら、初めての売り場でも聞かずに通る。範囲の外と、後から足された相手を「聞く」にした時は、今までどおり', () => {
  // previous が null・数が 0: この売り場へ、まだ 1 度も出していない。
  const first = { previous: null, counts: { sendsToday: 0, signupsThisMonth: 0, runsThisRun: 0 } };
  assert.deepEqual(handGate(passing({ ...first, mandate: mandate({ destinations: ['coconala-requests'], future: 'ask' }) })), { decision: 'run', reason: null });
  assert.deepEqual(handGate(passing({ ...first, mandate: mandate({ destinations: ['test-site'], future: 'auto' }) })), { decision: 'run', reason: null });
  assert.deepEqual(handGate(passing({ ...first, mandate: mandate({ destinations: ['test-site'], future: 'ask' }) })), { decision: 'ask', reason: 'new_destination' });
  assert.equal(handGate(passing({ ...first, known: false })).decision, 'skip');
});

void test('段: 登録先の項目から決める。値は読まない', () => {
  assert.equal(registrationFieldLevel('displayName'), 'contact');
  assert.equal(registrationFieldLevel('bankNumber'), 'payout');
  assert.equal(registrationFieldLevel('identityDocument'), 'document');
  assert.equal(registrationFieldLevel(undefined), 'none');
  assert.equal(maxLevel(['contact', 'document', 'payout']), 'document');
});

void test('設計の digest: 棚の記録と選んだモデルでは変わらず、手か手順が変わると変わる', async () => {
  const plan = { name: '鳩', steps: [{ role: 'a', output: 'b' }], hands: ['earn.sources.read'], build: { model: 'm', instructions: 'x' } };
  const d = await handDesignDigest(plan);
  assert.equal(await handDesignDigest({ ...plan, model: 'other', shelf: { at: 1 } }), d);
  assert.notEqual(await handDesignDigest({ ...plan, hands: ['earn.sources.read', 'earn.proposal.send'] }), d);
  assert.notEqual(await handDesignDigest({ ...plan, build: { model: 'm', instructions: 'y' } }), d);
});

void test('設計の digest: 試験に通った印が替わっても変わらず、印の無い今までの Agent の値も変わらない', async () => {
  const plan = { name: '鳩', steps: [{ role: 'a', output: 'b' }], hands: ['earn.sources.read'], build: { model: 'm', instructions: 'x' } };
  // 印を足す前の版で計算した値。
  const before = 'b87f70cc5e47666561cde2e5f5051bfb26ee4681c80e8a482b4aa1760e2b312e';
  for (const value of [plan, { ...plan, trial: 'untested' }, { ...plan, trial: 'passed' }]) assert.equal(await handDesignDigest(value), before);
});

void test('前の版の同意は使えない: 注意の版が違えば rule_silent、文の版が違えば no_mandate（止めた物は revoked のまま）', () => {
  const ack = (version, destination = 'coconala-requests') => [{ destination, version }];
  assert.equal(mandateAcked(ack(NOAH_MANDATE_ACK_VERSION), 'coconala-requests'), true);
  for (const acks of [ack('noah-mandate-ack/2020-01-01'), ack(NOAH_MANDATE_ACK_VERSION, 'crowdworks-jobs'), ack(undefined), [], [null], [1], undefined, null, 'x', {}]) assert.equal(mandateAcked(acks, 'coconala-requests'), false, JSON.stringify(acks));
  assert.deepEqual(handGate(passing({ rule: 'silent', mandate: mandate({ acks: ack('noah-mandate-ack/2020-01-01') }) })), { decision: 'skip', reason: 'rule_silent' });
  const old = { textVersion: 'noah-mandate/2020-01-01' };
  assert.deepEqual(handGate(passing({ mandate: mandate(old) })), { decision: 'skip', reason: 'no_mandate' });
  assert.deepEqual(handGate(passing({ mandate: mandate({ ...old, mode: 'confirm' }) })), { decision: 'skip', reason: 'no_mandate' });
  assert.deepEqual(handGate(passing({ mandate: mandate({ ...old, revokedAt: NOW - 1 }) })), { decision: 'skip', reason: 'revoked' });
  const read = { hand: 'earn.sources.read', args: { source: 'coconala-requests' }, target: null, rule: undefined };
  assert.equal(handGate(passing({ ...read, mandate: mandate(old) })).reason, 'no_mandate');
});
