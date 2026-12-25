// Agent の手と、本人の任せ方のつなぎ（W-noah-trust-notify-2）。手の土台に、本物の任せ方（createNoahTrustService）をつなぐ。
// 手元の記憶の中の D1 と、偽の実行する役・偽の知らせだけで確かめる。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { handsFixture, reply, handLine, proposal, OWNER, AGENT, HOUR } from './fixtures/noah/hands.mjs';
import { loadRouteFixture } from './helpers/load-route-fixture.mjs';
import { NOAH_HAND_LEDGER, NOAH_HAND_TRUST, NOAH_OUTBOUND_TRUST, handTrustCategories, noahVenue } from '../lib/noah-hands.ts';
import { createRegistrationExecutor, registrationDestinationLevel } from '../lib/noah-hands-executors.ts';
import { noahHandRule } from '../lib/noah-hands-rule.ts';
import { createHandTrust, handApprovedEvent } from '../lib/noah-hands-trust.ts';
import { closedNoahTrust, createNoahTrustService } from '../lib/noah-trust-api.ts';
import { createNoahTrustStore } from '../lib/noah-trust-store.ts';
import { NOAH_TRUST_CATEGORY_CODES } from '../lib/noah-trust.ts';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from '../lib/owner-intent.ts';

const ORIGIN = 'https://noah.test';
const READ = handLine('earn.sources.read', { source: 'coconala-requests' });
const send = (id, extra) => reply(handLine('earn.proposal.send', proposal(id, extra)));
const signup = (destination, level) => reply(handLine('registration.start', { destination, level }));

/** 手の土台 + 本物の任せ方。levels は本人が選んだ段。between は、任せ方が答えた後・手の記録を取る前に挟む事。 */
async function world(t, levels = {}, { between, agree, wake, fixture } = {}) {
  const box = /** @type {{ trust?: any }} */ ({});
  const f = handsFixture(t, { ...fixture, trust: async (input) => { const answer = await box.trust(input); await between?.(f, answer); return answer; } });
  for (const name of ['0090_noah_trust.sql', '0103_noah_trust_notify.sql']) f.sql.exec(readFileSync(new URL(`../drizzle/${name}`, import.meta.url), 'utf8'));
  const pushes = [];
  const service = createNoahTrustService({
    open: true, store: createNoahTrustStore({ db: f.db }), now: f.time, uuid: f.uuid, authenticate: async () => OWNER,
    notify: async (_owner, source) => { pushes.push(source); },
    approved: async (owner, row) => { wake?.(row); const event = handApprovedEvent(owner, row, f.time()); if (event) await f.engine.enqueue(event); },
  });
  box.trust = createHandTrust(service);
  const post = async (body) => {
    const r = await service.handle(new Request(`${ORIGIN}/api/noah/trust`, { method: 'POST', headers: { Origin: ORIGIN, 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: await ownerScopeFor(OWNER) }, body: JSON.stringify(body) }));
    assert.equal(r.status, 200);
    return r.json();
  };
  for (const [category, level] of Object.entries(levels)) await post({ action: 'set', category, level, revision: 0 });
  pushes.length = 0;
  await f.entrust(); await f.agree(agree);
  const waiting = () => f.rows('noah_trust_requests', "state = 'waiting' ORDER BY rowid");
  const answer = (row, value = 'approve') => post({ action: 'decide', requestId: row.id, answer: value, via: 'screen', revision: row.revision });
  const reasons = () => f.rows('noah_hand_calls', '1 = 1 ORDER BY rowid').map((r) => [r.state, r.reason]);
  const requests = () => f.rows('noah_trust_requests', "source = 'noah-hands' ORDER BY rowid");
  return { f, pushes, service, post, waiting, answer, reasons, requests };
}

void test('手と種類の表: 台帳の手は全部載っていて、7 章の表と同じ。登録は段で種類が増える', () => {
  assert.deepEqual(Object.keys(NOAH_HAND_TRUST).sort(), Object.keys(NOAH_HAND_LEDGER).sort());
  for (const list of Object.values(NOAH_HAND_TRUST)) { assert.ok(list.length > 0); assert.ok(list.every((c) => NOAH_TRUST_CATEGORY_CODES.includes(c))); }
  const table = Object.fromEntries(Object.keys(NOAH_HAND_LEDGER).filter((h) => h !== 'registration.start').map((h) => [h, handTrustCategories(h, 'none')]));
  assert.deepEqual(table, { 'earn.sources.read': ['work'], 'earn.proposal.send': ['send'], 'earn.reply.send': ['send'], 'earn.delivery.submit': ['send'], 'earn.payment.readback': ['work'] });
  assert.deepEqual(handTrustCategories('registration.start', 'contact'), ['signup', 'personal']);
  assert.deepEqual(handTrustCategories('registration.start', 'payout'), ['signup', 'personal', 'payout_account']);
  assert.deepEqual(handTrustCategories('registration.start', 'document'), ['signup', 'personal', 'payout_account', 'identity']);
});

void test('たずねる: 許可の前の実行 0。許可すると Agent が 1 回起きる。同じ引数の手が 1 回だけ進み、違う引数・2 回目は進まない', async (t) => {
  const w = await world(t, { work: 'ask' }), { f } = w;
  await f.round(reply(READ));
  await f.round(reply(READ));
  assert.equal(f.calls.length, 0);
  assert.deepEqual(w.reasons(), [['skipped', 'trust_wait'], ['skipped', 'trust_wait']]);
  assert.equal(w.waiting().length, 1);
  assert.equal(w.pushes.length, 1);
  const [row] = w.waiting(), before = f.rt.starts.length;
  await w.answer(row);
  assert.deepEqual(f.rows('noah_standing_events', "event_key LIKE 'trust:%'").map((e) => [e.agent_id, e.event_key]), [[AGENT, `trust:${String(row.id)}`]]);
  await f.engine.tick();
  assert.equal(f.rt.starts.length, before + 1);
  assert.ok(f.context().wokenBy.some((e) => e.text?.includes('本人が許可しました')));
  // 引数が違う手は、この許可を使えない。同じ引数の手は 1 回進み、同じ回の 2 回目は新しく聞く。
  f.rt.jobs.set(f.rt.starts.at(-1).runId, { state: 'returned', text: reply(handLine('earn.sources.read', { source: 'coconala-requests', max: 3 }), READ, READ) });
  await f.engine.tick();
  assert.equal(f.calls.length, 1);
  assert.deepEqual(f.calls[0].args, { source: 'coconala-requests' });
  assert.deepEqual(w.reasons().slice(2), [['skipped', 'trust_wait'], ['sent', null], ['skipped', 'trust_wait']]);
  assert.equal(f.rows('noah_trust_requests', 'id = ?', row.id)[0].state, 'used');
  await f.round(reply(READ));
  assert.equal(f.calls.length, 1);
});

void test('たずねる: 応募の額を変えたら、前の許可では進まない。「やめる」と答えたら進まず、Agent も起こさない', async (t) => {
  const w = await world(t, { send: 'ask' }), { f } = w;
  await f.read(['coconala_61', 'coconala_62']);
  await f.round(send('coconala_61'));
  await w.answer(w.waiting()[0]);
  await f.round(send('coconala_61', { priceYen: 6000 }));
  assert.equal(f.calls.length, 0);
  await f.round(send('coconala_61'));
  assert.equal(f.calls.length, 1);
  assert.equal(f.calls[0].args.priceYen, 5000);
  await f.round(send('coconala_62'));
  const row = w.waiting().at(-1);
  await w.answer(row, 'deny');
  assert.equal(f.count('noah_standing_events', 'event_key = ?', `trust:${String(row.id)}`), 0);
  await f.round(send('coconala_62'));
  assert.equal(f.calls.length, 1);
  assert.deepEqual(w.reasons().at(-1), ['skipped', 'trust_denied']);
  // 応募の文は、任せ方の表に入らない。
  assert.ok(!JSON.stringify(w.requests()).includes('はじめまして'));
});

void test('知らせる: 待たずに 1 回進み、行 1・合図 1。任せる: 待たずに進み、行 0・合図 0', async (t) => {
  const w = await world(t, { work: 'tell' });
  await w.f.round(reply(READ));
  assert.equal(w.f.calls.length, 1);
  assert.deepEqual(w.requests().map((r) => [r.kind, r.state, r.category]), [['tell', 'told', 'work']]);
  assert.equal(w.pushes.length, 1);
  const v = await world(t, { work: 'trust' });
  await v.f.round(reply(READ));
  assert.deepEqual([v.f.calls.length, v.requests().length, v.pushes.length], [1, 0, 0]);
});

void test('種類が 2 つ以上: いちばん厳しい答え。全部の許可がそろうまで進まず、「知らせる」の行も書かない', async (t) => {
  const w = await world(t, { signup: 'ask', personal: 'ask', payout_account: 'tell', identity: 'trust' }, { agree: { level: 'document' } }), { f } = w;
  const go = () => f.round(signup('kyc-site', 'document'));
  await go();
  assert.deepEqual(w.requests().map((r) => [r.category, r.state]), [['signup', 'waiting'], ['personal', 'waiting']]);
  await w.answer(w.waiting()[0]);
  await go();
  assert.equal(f.calls.length, 0);
  await w.answer(w.waiting()[0]);
  await go();
  assert.equal(f.calls.length, 1);
  assert.deepEqual(w.requests().map((r) => [r.category, r.state, r.quiet]), [['signup', 'used', 0], ['personal', 'used', 0], ['payout_account', 'told', 0], ['identity', 'told', 1]]);
});

void test('許可を使った後に claim が負けた時: 実行 0。許可は使い終わりで、次はもう一度聞く', async (t) => {
  let brake = false;
  const w = await world(t, { work: 'ask' }, {
    between: async (f, answer) => { if (answer === 'run' && brake) await f.handsStore.setBrake({ id: f.uuid(), scope: `owner:${OWNER}`, reason: 'x', setBy: 'operator', now: f.time() }); },
  }), { f } = w;
  await f.round(reply(READ));
  await w.answer(w.waiting()[0]);
  brake = true;
  await f.round(reply(READ));
  assert.equal(f.calls.length, 0);
  assert.deepEqual(w.reasons().at(-1), ['skipped', 'brake']);
  assert.deepEqual(w.requests().map((r) => r.state), ['used']);
  brake = false;
  await f.handsStore.clearBrake(`owner:${OWNER}`, f.time());
  await f.round(reply(READ));
  assert.equal(f.calls.length, 0);
  assert.deepEqual(w.requests().map((r) => r.state), ['used', 'waiting']);
});

void test('期限（24 時間）の後の許可では進まない。任せ方が読めない時も進まない', async (t) => {
  const w = await world(t, { work: 'ask' }), { f } = w;
  await f.round(reply(READ));
  await w.answer(w.waiting()[0]);
  f.advance(25 * HOUR);
  await f.round(reply(READ));
  assert.equal(f.calls.length, 0);
  assert.deepEqual(w.reasons().at(-1), ['skipped', 'trust_wait']);
  const broken = createHandTrust({ pass: async () => { throw new Error('D1'); } });
  assert.equal(await broken({ ownerId: OWNER, agentId: AGENT, runId: f.uuid(), seq: 0, hand: 'earn.sources.read', args: { source: 'coconala-requests' }, destination: 'coconala-requests', level: 'none' }), 'stop');
});

void test('許可の期限が過ぎた後に同じ手が来たら、新しく聞く', async (t) => {
  const w = await world(t, { work: 'ask' });
  await w.f.round(reply(READ));
  await w.answer(w.waiting()[0]);
  w.f.advance(25 * HOUR);
  await w.f.round(reply(READ));
  assert.equal(w.f.calls.length, 0);
  assert.equal(w.waiting().length, 1);
});

void test('登録先の段が変わった時は、別の動きとして決め直す（前の行とぶつかって止まり続けない）', async (t) => {
  const w = await world(t, { signup: 'ask' });
  const trust = createHandTrust(w.service);
  const input = (level, seq) => ({ ownerId: OWNER, agentId: AGENT, runId: '00000000-0000-4000-8000-00000000abcd', seq, hand: 'registration.start', args: { destination: 'test-site', level: 'contact' }, destination: 'test-site', level });
  assert.equal(await trust(input('contact', 0)), 'wait');
  assert.equal(await trust(input('document', 1)), 'wait');
  assert.equal(w.waiting().length, 2);
});

void test('手でない仕組みの許可では、Agent を起こさない', () => {
  assert.equal(handApprovedEvent(OWNER, { id: 'x', source: 'reward-scout', sourceRef: 'a:b:0', target: 'x' }, 1), null);
});

void test('組み立て: NOAH_TRUST が閉じている時は、手に任せ方を渡さない。開いている時だけ渡す', async () => {
  const build = async (service) => {
    let given;
    // つなぎに関わらない部品は、呼んでも何もしない偽物にする。
    const stub = new Proxy({}, { get: () => () => undefined });
    const real = new Map([
      ['cloudflare:workers', { env: { NOAH_HANDS: 'on' }, waitUntil: () => {} }],
      ['./noah-hands-runner', { createNoahHandsRunner: (d) => { given = d; return {}; } }],
      ['./noah-registration', { parseRegistrationProviders: () => [] }],
      ['./noah-registration-runtime-server', { noahRegistrationRuntime: () => ({ providers: [] }) }],
      ['./noah-hands-trust', { createHandTrust }],
      ['./noah-trust-server', { noahTrustService: () => service }],
    ]);
    const deps = { has: () => true, get: (name) => real.get(name) ?? stub };
    const loaded = loadRouteFixture(new URL('../lib/noah-hands-server.ts', import.meta.url), deps);
    loaded.noahHandsRunner({});
    return given;
  };
  assert.ok(!('trust' in await build(closedNoahTrust())));
  assert.equal(typeof (await build({ open: true, pass: async () => ({ decision: 'run' }) })).trust, 'function');
});

void test('待ちの間に段を「知らせる」「任せる」に変えたら、次の同じ手が進む。記録の行は残る。「やめる」は期限まで効く', async (t) => {
  for (const [level, quiet, rings] of [['tell', 0, 1], ['trust', 1, 0]]) {
    const w = await world(t, { work: 'ask' }), { f } = w;
    await f.round(reply(READ));
    assert.equal(f.calls.length, 0);
    await w.post({ action: 'set', category: 'work', level, revision: 1 });
    w.pushes.length = 0;
    await f.round(reply(READ));
    assert.equal(f.calls.length, 1);
    assert.deepEqual(w.requests().map((r) => [r.state, r.quiet]), [['told', quiet]]);
    assert.equal(w.pushes.length, rings);
  }
  const w = await world(t, { work: 'ask' }), { f } = w;
  await f.round(reply(READ));
  await w.answer(w.waiting()[0], 'deny');
  await w.post({ action: 'set', category: 'work', level: 'trust', revision: 1 });
  await f.round(reply(READ));
  assert.equal(f.calls.length, 0);
  f.advance(25 * HOUR);
  await f.round(reply(READ));
  assert.equal(f.calls.length, 1);
});

void test('2 つの待ちのうち 1 つだけ軽くした時は、残りの許可まで進まない', async (t) => {
  const w = await world(t, { signup: 'ask', personal: 'ask' }), { f } = w;
  const go = () => f.round(signup('test-site', 'contact'));
  await go();
  await w.post({ action: 'set', category: 'personal', level: 'trust', revision: 1 });
  await go();
  assert.equal(f.calls.length, 0);
  await w.answer(w.waiting().find((r) => r.category === 'signup'));
  await go();
  assert.equal(f.calls.length, 1);
  assert.deepEqual(w.requests().map((r) => [r.category, r.state, r.quiet]), [['signup', 'used', 0], ['personal', 'told', 1]]);
});

void test('起こす合図が失敗しても、次の tick が入れ直す。何回 tick が来ても 1 回だけ。使った後・期限の後は入れない', async (t) => {
  let down = true;
  const w = await world(t, { work: 'ask' }, { wake: () => { if (down) throw new Error('止まった'); } }), { f } = w;
  const woken = () => f.rows('noah_standing_events', "event_key LIKE 'trust:%'").map((e) => e.event_key);
  await f.round(reply(READ));
  const [row] = w.waiting();
  await w.answer(row);
  await w.service.tick();
  assert.deepEqual(woken(), []);
  down = false;
  await w.service.tick(); await w.service.tick();
  assert.deepEqual(woken(), [`trust:${String(row.id)}`]);
  await f.round(reply(READ));
  assert.equal(f.calls.length, 1);
  f.sql.exec("DELETE FROM noah_standing_events WHERE event_key LIKE 'trust:%'");
  await w.service.tick();
  assert.deepEqual(woken(), []);
  down = true;
  await f.round(reply(READ));
  await w.answer(w.waiting()[0]);
  down = false; f.advance(25 * HOUR);
  await w.service.tick();
  assert.deepEqual(woken(), []);
});

void test('種類が 2 つとも「たずねる」の登録: 全部の許可がそろった時に、1 回だけ起こす。1 つでも「やめる」なら起こさない', async (t) => {
  for (const [second, count] of [['approve', 1], ['deny', 0]]) {
    const w = await world(t, { signup: 'ask', personal: 'ask' }), { f } = w;
    const woken = () => f.count('noah_standing_events', "event_key LIKE 'trust:%'");
    await f.round(signup('test-site', 'contact'));
    await w.answer(w.waiting()[0]); await w.service.tick();
    assert.equal(woken(), 0);
    await w.answer(w.waiting()[0], second); await w.service.tick(); await w.service.tick();
    assert.equal(woken(), count);
  }
});

void test('終わった行（使った・知らせた）と送り先の名前が違っても、次の回は新しく決め直す', async (t) => {
  const w = await world(t, { work: 'tell' });
  const pass = (target, sourceRef) => w.service.pass(OWNER, ['work'], { source: 'noah-hands', sourceRef, actionKey: 'g:1', target, items: [] });
  assert.deepEqual(await pass('a.jp', 'r:1'), { decision: 'run' });
  assert.deepEqual(await pass('b.jp', 'r:2'), { decision: 'run' });
  await assert.rejects(pass('c.jp', 'r:2'), (e) => e.status === 409, '同じ 1 回の中では、別の中身にしない');
  await w.post({ action: 'set', category: 'work', level: 'ask', revision: 1 });
  assert.deepEqual(await pass('b.jp', 'r:3'), { decision: 'wait' });
  await assert.rejects(pass('c.jp', 'r:4'), (e) => e.status === 409, '待っている許可は、本人が見た中身だけ');
  await w.answer(w.waiting()[0]);
  assert.deepEqual(await pass('b.jp', 'r:4'), { decision: 'run' });
  assert.deepEqual(await pass('c.jp', 'r:5'), { decision: 'wait' });
});

void test('外へ出す道の一覧: 台帳の手は全部、手の表と同じ種類で載っている。対象外の道には理由がある', () => {
  for (const hand of Object.keys(NOAH_HAND_LEDGER)) assert.deepEqual(NOAH_OUTBOUND_TRUST[hand], NOAH_HAND_TRUST[hand], hand);
  assert.deepEqual(['sns.post', 'sns.reply', 'sns.dm'].map((path) => NOAH_OUTBOUND_TRUST[path]), [['publish'], ['send'], ['send']]);
  for (const [path, entry] of Object.entries(NOAH_OUTBOUND_TRUST)) {
    if (Array.isArray(entry)) assert.ok(entry.length > 0 && entry.every((c) => NOAH_TRUST_CATEGORY_CODES.includes(c)), path);
    else assert.ok(entry.excluded.length >= 20, `${path}: 対象外の理由が無い`);
  }
});

const QUIET = { signup: 'trust', personal: 'trust', payout_account: 'trust', identity: 'trust' };
void test('全部「任せる」でも、書類が要る登録と、顔の撮影・本人確認がある登録は本人に渡る（実行 0・任せ方の行 0）', async (t) => {
  const level = { agentboard: 'contact', 'crowdworks-jobs': 'contact', 'coconala-requests': 'none' };
  assert.deepEqual(noahVenue('agentboard').personOnly, []);
  assert.ok(noahVenue('coconala-requests').personOnly.includes('face'));
  for (const [destination, needs, runs] of [['agentboard', 'contact', 1], ['agentboard', 'document', 0], ['coconala-requests', 'contact', 0]]) {
    const known = { ...level, [destination]: needs };
    const w = await world(t, QUIET, {
      agree: { level: 'document', destinations: [destination] },
      fixture: { destination: (_hand, id) => (id in known ? { level: known[id] } : null), rule: (hand, id) => noahHandRule(hand, id, '2026-12-25', known[id]) },
    });
    await w.f.round(signup(destination, needs));
    assert.equal(w.f.calls.length, runs, `${destination} ${needs}`);
    if (runs) continue;
    assert.deepEqual(w.reasons(), [['skipped', 'person_only']]);
    assert.equal(w.requests().length, 0);
  }
});

void test('全部「任せる」でも、本人が書く欄（パスワード）がある登録は頼まない。登録先が本人の確かめを求めたら、本人に渡す', async (t) => {
  const provider = (fields) => ({ id: 'agentboard', name: '登録先', agentIds: ['a'], revision: '1', termsVersion: '1', fields });
  const email = { key: 'email', label: 'メール', type: 'email', required: true, profileField: 'email' };
  const login = provider([email, { key: 'pw', label: 'パスワード', type: 'password', required: true }]), open = provider([email]);
  assert.equal(registrationDestinationLevel(login), null);
  const started = [];
  for (const [p, sent] of [[login, 0], [open, 1]]) {
    const run = createRegistrationExecutor({ providers: [p], profile: async () => ({ revision: 1, documentIds: [] }), start: async (_owner, body) => { started.push(body); return { status: 200, body: { job: { state: 'needs_user' } } }; } });
    const w = await world(t, QUIET, { agree: { destinations: ['agentboard'] }, fixture: { destination: () => ({ level: 'contact' }), executors: { 'registration.start': run } } });
    started.length = 0;
    await w.f.round(signup('agentboard', 'contact'));
    assert.equal(started.length, sent);
    // 値もパスワードも渡さない。本人の確かめが要る事は、次に起きた Agent と手の記録に残る。
    if (sent) { assert.deepEqual(started[0].values, {}); await w.f.round(reply()); assert.ok(w.f.context().wokenBy.some((e) => e.text?.includes('本人の確かめが要ります'))); }
  }
});

void test('身分証の段は、預けた書類の項目を出す登録だけに効く。Agent が高い段を名乗っても、出さない身分証の行は書かない', async (t) => {
  const w = await world(t, { signup: 'trust', personal: 'trust', payout_account: 'ask', identity: 'ask' }, { agree: { level: 'document' } });
  await w.f.round(signup('test-site', 'document'));
  assert.equal(w.f.calls.length, 1);
  assert.equal(w.requests().length, 0);
  await w.f.round(signup('kyc-site', 'contact'));
  assert.equal(w.f.calls.length, 1);
  assert.deepEqual(w.requests().map((r) => [r.category, r.state, r.items_json ?? r.items]), [['payout_account', 'waiting', '["identityDocument"]'], ['identity', 'waiting', '["identityDocument"]']]);
});
