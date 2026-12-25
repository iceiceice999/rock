// 任せ方の保存・入口・仕組みの側が呼ぶ関数（作業票 298・docs/services/noah-trust.md の合格の条件）。手元の記憶の中の D1 だけで確かめる。
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { d1 } from './fixtures/noah/sns.mjs';
import { loadRouteFixture } from './helpers/load-route-fixture.mjs';
import { handApprovedEvent } from '../lib/noah-hands-trust.ts';
import * as trustRules from '../lib/noah-trust.ts';
import * as trustApi from '../lib/noah-trust-api.ts';
import * as trustStore from '../lib/noah-trust-store.ts';
import { createNoahTrustStore } from '../lib/noah-trust-store.ts';
import { createNoahTrustService, closedNoahTrust, noahTrustNotifier } from '../lib/noah-trust-api.ts';
import { createNoahPush } from '../lib/noah-push.ts';
import { NOAH_TRUST_CATEGORIES, NOAH_TRUST_CATEGORY_CODES, NOAH_TRUST_LEVELS, NOAH_TRUST_WAITING_MAX, NOAH_TRUST_WAIT_MS } from '../lib/noah-trust.ts';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from '../lib/owner-intent.ts';

const ORIGIN = 'https://noah.test', URL_ = `${ORIGIN}/api/noah/trust`;
const OWNER = 'user-trust-1', OTHER = 'user-trust-2';
const NOW = Date.UTC(2026, 11, 14, 3, 0, 0);
const HOUR = 3_600_000, DAY = 86_400_000;
const DDL = readFileSync(new URL('../drizzle/0090_noah_trust.sql', import.meta.url), 'utf8');
const DDL_NOTIFY = readFileSync(new URL('../drizzle/0103_noah_trust_notify.sql', import.meta.url), 'utf8');

function world(t, { open = true, delegation, notifyFails = false, notify } = {}) {
  const sql = new DatabaseSync(':memory:'); t.after(() => sql.close());
  sql.exec(DDL); sql.exec(DDL); sql.exec(DDL_NOTIFY); // IF NOT EXISTS なので、2 回当てても壊れない。
  const { db } = d1(sql);
  const store = createNoahTrustStore({ db });
  let clock = NOW, n = 0, owner = OWNER;
  const pushes = [];
  const service = createNoahTrustService({
    open, store, now: () => clock, uuid: () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`,
    authenticate: async () => owner,
    notify: notify ?? (async (o, source) => { if (notifyFails) throw new Error('push down'); pushes.push({ owner: o, source }); }),
    ...(delegation ? { delegation } : {}),
  });
  const get = async () => { const r = await service.handle(new Request(URL_)); return { status: r.status, body: await r.json(), headers: r.headers }; };
  const post = async (body, headers = {}) => {
    const r = await service.handle(new Request(URL_, { method: 'POST', headers: { Origin: ORIGIN, 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: await ownerScopeFor(owner), ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) }));
    return { status: r.status, body: await r.json() };
  };
  const rows = (table) => sql.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all();
  const ask = (over = {}) => ({ category: 'signup', source: 'reward-scout', sourceRef: 'scout-1', actionKey: `k-${Math.random().toString(36).slice(2)}`, target: 'lancers.jp', items: ['name', 'email'], ...over });
  /** 今の本人が、その種類の「知らせる」を自分で選ぶ（1 件ごとに鳴る。選んでいない種類は、1 日 1 回のまとめ）。 */
  const tell = async (category) => { assert.equal((await post({ action: 'set', category, level: 'tell', revision: 0 })).status, 200); };
  return { sql, db, store, service, get, post, tell, rows, pushes, ask, as: (o) => { owner = o; }, tick: (ms) => { clock += ms; }, at: () => clock };
}

void test('migration: 何も入っていない DB に 2 回流しても、定義は変わらない', () => {
  const sql = new DatabaseSync(':memory:');
  sql.exec(DDL);
  const first = sql.prepare("SELECT type, name, sql FROM sqlite_master ORDER BY name").all();
  sql.exec(DDL);
  assert.deepEqual(sql.prepare("SELECT type, name, sql FROM sqlite_master ORDER BY name").all(), first);
  assert.deepEqual(first.filter(r => r.type === 'table').map(r => r.name), ['noah_trust_requests', 'noah_trust_settings']);
  // 表の決まりそのものも、床より低い段と、上限額の無い任せるを断る。
  assert.throws(() => sql.prepare("INSERT INTO noah_trust_settings (owner_id, category, level, updated_at) VALUES ('o','identity','trust',1)").run());
  assert.throws(() => sql.prepare("INSERT INTO noah_trust_settings (owner_id, category, level, updated_at) VALUES ('o','money_out','trust',1)").run());
  assert.throws(() => sql.prepare("INSERT INTO noah_trust_settings (owner_id, category, level, cap_minor, updated_at) VALUES ('o','send','tell',5,1)").run());
  sql.prepare("INSERT INTO noah_trust_settings (owner_id, category, level, cap_minor, updated_at) VALUES ('o','money_out','trust',5,1)").run();
  sql.close();
});

void test('閉じている時: GET は { open: false }、POST は 404、request は work だけ trust、ほかは screen-only の ask。D1 にも本人の確かめにも触らない', async () => {
  let touched = 0;
  const db = new Proxy({}, { get() { touched += 1; throw new Error('D1'); } });
  const service = createNoahTrustService({ open: false, store: createNoahTrustStore({ db }), notify: async () => { touched += 1; }, authenticate: async () => { touched += 1; return OWNER; } });
  const got = await service.handle(new Request(URL_));
  assert.equal(got.status, 200);
  assert.deepEqual(await got.json(), { open: false });
  assert.equal(got.headers.get('cache-control'), 'private, no-store');
  assert.equal((await service.handle(new Request(URL_, { method: 'POST', headers: { Origin: ORIGIN, 'Content-Type': 'application/json' }, body: '{"action":"set"}' }))).status, 404);
  for (const category of NOAH_TRUST_CATEGORY_CODES)
    assert.deepEqual(await service.request(OWNER, { category, source: 'x', sourceRef: 'y', actionKey: 'z', target: 'a' }), category === 'work' ? { decision: 'trust' } : { decision: 'ask', via: 'screen-only' });
  assert.equal(await service.consume(OWNER, '00000000-0000-4000-8000-000000000001'), false);
  assert.deepEqual(await service.tick(), { disabled: true });
  assert.equal(touched, 0);
  assert.equal(closedNoahTrust().open, false);
});

void test('GET: 8 つの種類・既定・床・版。値の入らない形', async (t) => {
  const w = world(t);
  const { status, body, headers } = await w.get();
  assert.equal(status, 200);
  assert.equal(headers.get('cache-control'), 'private, no-store');
  assert.equal(body.open, true);
  assert.equal(body.ownerScope, await ownerScopeFor(OWNER));
  assert.deepEqual(body.categories.map(c => [c.category, c.level, c.floor, c.capMinor, c.revision]), [
    ['money_out', 'ask', 'tell', null, 0], ['payout_account', 'tell', 'tell', null, 0], ['identity', 'tell', 'tell', null, 0], ['personal', 'trust', null, null, 0],
    ['signup', 'tell', null, null, 0], ['send', 'tell', null, null, 0], ['publish', 'tell', null, null, 0], ['work', 'trust', null, null, 0],
  ]);
  assert.deepEqual([body.waiting, body.recent], [[], []]);
});

void test('合格: 上限額の無い支払いの「任せる」は保存 0 件（入口で 400、表でも断る）。口座・身分証は、行を書かない段では保存しない', async (t) => {
  const w = world(t);
  for (const [category, level, capMinor] of [['money_out', 'trust', null], ['money_out', 'trust', 0], ['send', 'tell', 100]]) {
    const r = await w.post({ action: 'set', category, level, capMinor, revision: 0 });
    assert.equal(r.status, 400, `${category} ${level} ${capMinor}`);
  }
  assert.equal(w.rows('noah_trust_settings').length, 0);
  const ok = await w.post({ action: 'set', category: 'money_out', level: 'trust', capMinor: 5000, revision: 0 });
  assert.equal(ok.status, 200);
  assert.deepEqual(ok.body.categories[0], { category: 'money_out', level: 'trust', defaultLevel: 'ask', floor: 'tell', trustNeedsCap: true, capMinor: 5000, revision: 1 });
  // 版
  assert.equal((await w.post({ action: 'set', category: 'money_out', level: 'ask', revision: 0 })).status, 409);
  assert.equal((await w.post({ action: 'set', category: 'money_out', level: 'ask', revision: 2 })).status, 409);
  assert.equal((await w.post({ action: 'set', category: 'money_out', level: 'ask', revision: 1 })).status, 200);
  assert.equal((await w.post({ action: 'set', category: 'signup', level: 'trust', revision: 1 })).status, 409, '行が無いのに版 1');
  // 知らない鍵・知らない操作・知らない種類と段
  assert.equal((await w.post({ action: 'set', category: 'send', level: 'tell', revision: 0, extra: 1 })).status, 400);
  assert.equal((await w.post({ action: 'drop' })).status, 400);
  assert.equal((await w.post({ action: 'set', category: 'nope', level: 'tell', revision: 0 })).status, 400);
  assert.equal((await w.post({ action: 'set', category: 'send', level: 'never', revision: 0 })).status, 400);
  for (const category of ['identity', 'payout_account']) assert.equal((await w.post({ action: 'set', category, level: 'trust', revision: 0 })).status, 200);
  assert.deepEqual(w.rows('noah_trust_settings').filter(r => ['identity', 'payout_account'].includes(r.category)).map(r => [r.category, r.level, r.quiet]), [['identity', 'tell', 1], ['payout_account', 'tell', 1]]);
});

void test('入口の確かめ: 同じ Noah から・アカウント・JSON・大きさ・壊れた JSON', async (t) => {
  const w = world(t);
  const body = { action: 'set', category: 'send', level: 'ask', revision: 0 };
  assert.equal((await w.post(body, { Origin: 'https://evil.test' })).status, 403);
  assert.equal((await w.post(body, { 'Sec-Fetch-Site': 'cross-site' })).status, 403);
  assert.equal((await w.post(body, { [OWNER_SCOPE_HEADER]: 'other' })).status, 409);
  assert.equal((await w.post(body, { 'Content-Type': 'text/plain' })).status, 415);
  assert.equal((await w.post(JSON.stringify({ ...body, pad: 'x'.repeat(5000) }))).status, 413);
  assert.equal((await w.post('{"action":')).status, 400);
  assert.equal((await w.service.handle(new Request(URL_, { method: 'DELETE' }))).status, 405);
  assert.equal(w.rows('noah_trust_settings').length, 0);
});

void test('合格: ask は許可の前に進まない。やめた後・期限切れの後も進まない。同じ許可は 2 回使えない', async (t) => {
  const w = world(t);
  // 既定は待たずに進める段（K7）。この試験は、本人が登録を「たずねる」にした時。
  assert.equal((await w.post({ action: 'set', category: 'signup', level: 'ask', revision: 0 })).status, 200);
  const first = await w.service.request(OWNER, w.ask({ actionKey: 'signup:1' }));
  assert.equal(first.decision, 'ask');
  assert.equal(first.request.state, 'waiting');
  assert.equal(await w.service.consume(OWNER, first.request.id), false, '許可の前は使えない');
  // 同じ鍵の 2 回目は同じ行（行も知らせも増えない）
  const again = await w.service.request(OWNER, w.ask({ actionKey: 'signup:1' }));
  assert.equal(again.request.id, first.request.id);
  assert.equal(w.rows('noah_trust_requests').length, 1);
  assert.equal(w.pushes.length, 1);
  // 他人は読めない・答えられない・使えない（無い物と同じ 404）
  w.as(OTHER);
  assert.deepEqual((await w.get()).body.waiting, []);
  assert.equal((await w.post({ action: 'decide', requestId: first.request.id, answer: 'approve', via: 'screen', revision: 1 })).status, 404);
  assert.equal(await w.service.consume(OTHER, first.request.id), false);
  w.as(OWNER);
  const view = await w.get();
  assert.deepEqual(view.body.waiting.map(r => [r.id, r.category, r.target, r.items, r.state]), [[first.request.id, 'signup', 'lancers.jp', ['email', 'name'], 'waiting']]);
  assert.equal((await w.post({ action: 'decide', requestId: first.request.id, answer: 'approve', via: 'screen', revision: 2 })).status, 409, '版が違う');
  assert.equal((await w.post({ action: 'decide', requestId: first.request.id, answer: 'maybe', via: 'screen', revision: 1 })).status, 400);
  assert.equal((await w.post({ action: 'decide', requestId: first.request.id, answer: 'approve', via: 'mail', revision: 1 })).status, 400);
  const approved = await w.post({ action: 'decide', requestId: first.request.id, answer: 'approve', via: 'screen', revision: 1 });
  assert.equal(approved.status, 200);
  assert.deepEqual(approved.body.waiting, []);
  assert.equal((await w.post({ action: 'decide', requestId: first.request.id, answer: 'deny', via: 'screen', revision: 2 })).status, 409, '待ちでない物');
  assert.equal((await w.service.request(OWNER, w.ask({ actionKey: 'signup:1' }))).request.state, 'approved');
  assert.equal(await w.service.consume(OWNER, first.request.id), true);
  assert.equal(await w.service.consume(OWNER, first.request.id), false, '2 回目は偽');
  assert.deepEqual(await w.service.request(OWNER, w.ask({ actionKey: 'signup:1' })), { decision: 'deny', reason: 'used', request: { ...(await w.get()).body.recent[0] } });

  // やめた後
  const second = await w.service.request(OWNER, w.ask({ actionKey: 'signup:2' }));
  assert.equal((await w.post({ action: 'decide', requestId: second.request.id, answer: 'deny', via: 'device', revision: 1 })).status, 200);
  assert.equal(await w.service.consume(OWNER, second.request.id), false);
  assert.equal((await w.service.request(OWNER, w.ask({ actionKey: 'signup:2' }))).decision, 'deny');

  // 期限切れの後（答えられない・使えない）
  const third = await w.service.request(OWNER, w.ask({ actionKey: 'signup:3' }));
  assert.equal(third.request.expiresAt, w.at() + NOAH_TRUST_WAIT_MS);
  w.tick(NOAH_TRUST_WAIT_MS);
  assert.equal((await w.get()).body.waiting.length, 0);
  assert.equal((await w.post({ action: 'decide', requestId: third.request.id, answer: 'approve', via: 'screen', revision: 1 })).status, 409);
  assert.equal(await w.service.consume(OWNER, third.request.id), false);
  assert.deepEqual([(await w.service.request(OWNER, w.ask({ actionKey: 'signup:3' }))).decision, (await w.service.request(OWNER, w.ask({ actionKey: 'signup:3' }))).reason], ['deny', 'expired']);
  assert.equal(w.rows('noah_trust_requests').find(r => r.id === third.request.id).state, 'expired');

  // 許可の後でも、期限を過ぎたら使えない
  const fourth = await w.service.request(OWNER, w.ask({ actionKey: 'signup:4' }));
  await w.post({ action: 'decide', requestId: fourth.request.id, answer: 'approve', via: 'screen', revision: 1 });
  w.tick(NOAH_TRUST_WAIT_MS);
  assert.equal(await w.service.consume(OWNER, fourth.request.id), false);
  assert.equal((await w.service.request(OWNER, w.ask({ actionKey: 'signup:4' }))).reason, 'expired', '使えない許可を、許可済みと答えない');
});

void test('合格: tell は必ず行を書いてから進む。trust は行を書かない。deny は進まない', async (t) => {
  const w = world(t);
  await w.tell('signup');
  const told = await w.service.request(OWNER, w.ask({ category: 'signup', actionKey: 'send:1' }));
  assert.equal(told.decision, 'tell');
  assert.equal(w.rows('noah_trust_requests').find(r => r.id === told.request.id).state, 'told');
  assert.equal(w.pushes.length, 1);
  assert.equal((await w.service.request(OWNER, w.ask({ category: 'signup', actionKey: 'send:1' }))).request.id, told.request.id);
  assert.equal(w.pushes.length, 1, '同じ鍵で知らせを重ねない');
  assert.deepEqual(await w.service.request(OWNER, w.ask({ category: 'work', actionKey: 'work:1' })), { decision: 'trust' });
  assert.equal(w.rows('noah_trust_requests').length, 1);
  // 知らせが届かなくても、行は書かれる（tell は行なしに進まない）。
  const t2 = world(t, { notifyFails: true });
  const r2 = await t2.service.request(OWNER, t2.ask({ category: 'identity', actionKey: 'p:1' }));
  assert.equal(r2.decision, 'tell');
  assert.equal(t2.rows('noah_trust_requests').length, 1);
  // 表が無い時は、tell も ask も 503 で止まる（行なしに進まない）。
  const sql = new DatabaseSync(':memory:'); t.after(() => sql.close());
  const bare = createNoahTrustService({ open: true, store: createNoahTrustStore({ db: d1(sql).db }), authenticate: async () => OWNER, notify: async () => {} });
  await assert.rejects(bare.request(OWNER, w.ask({ category: 'signup', actionKey: 'x' })), (e) => e.status === 503);
  assert.deepEqual(await bare.request(OWNER, w.ask({ category: 'work', actionKey: 'y' })), { decision: 'trust' });
  // 別の種類で同じ鍵は 409
  await assert.rejects(w.service.request(OWNER, w.ask({ category: 'publish', actionKey: 'send:1' })), (e) => e.status === 409);
});

void test('合格: 上限額を超えた支払いは、たずねずに進まない', async (t) => {
  const w = world(t);
  await w.post({ action: 'set', category: 'money_out', level: 'trust', capMinor: 5000, revision: 0 });
  const pay = (key, amountMinor) => w.service.request(OWNER, w.ask({ category: 'money_out', actionKey: key, target: 'Google 広告', items: ['paymentAmount'], amountMinor }));
  assert.equal((await pay('m:1', 5000)).decision, 'tell');
  assert.equal((await pay('m:2', 5001)).decision, 'ask');
  assert.equal((await pay('m:3', null)).decision, 'ask');
  assert.equal((await w.service.request(OWNER, w.ask({ category: 'money_out', actionKey: 'm:4', amountMinor: 4000, currency: 'USD' }))).decision, 'ask', '円の上限額と比べられない額は、分からない額');
  // 段を軽くした記録（source が noah-trust）は別の試験で確かめる。ここは、支払いの行だけ。
  assert.deepEqual(w.rows('noah_trust_requests').filter(r => r.source !== 'noah-trust').map(r => [r.kind, r.amount_minor, r.currency]), [['tell', 5000, 'JPY'], ['ask', 5001, 'JPY'], ['ask', null, null], ['ask', 4000, 'USD']]);
});

void test('合格: 接続ごとの「任せない」を、種類の「任せる」は上書きしない。範囲が読めない時も進まない', async (t) => {
  const seen = [];
  const modes = { a: 'deny', b: 'confirm', c: 'allow', d: null };
  const w = world(t, { delegation: async (owner, c) => { seen.push([owner, c.target]); if (c.target === 'boom') throw new Error('r2'); return modes[c.target]; } });
  await w.post({ action: 'set', category: 'signup', level: 'trust', revision: 0 });
  const conn = (target) => ({ target, action: 'register', digest: 'a'.repeat(64) });
  assert.deepEqual(await w.service.request(OWNER, w.ask({ actionKey: 's:a', connection: conn('a') })), { decision: 'deny', reason: 'delegation' });
  assert.equal((await w.service.request(OWNER, w.ask({ actionKey: 's:b', connection: conn('b') }))).decision, 'ask');
  assert.deepEqual(await w.service.request(OWNER, w.ask({ actionKey: 's:c', connection: conn('c') })), { decision: 'trust' });
  assert.deepEqual(await w.service.request(OWNER, w.ask({ actionKey: 's:d', connection: conn('d') })), { decision: 'trust' });
  assert.deepEqual(await w.service.request(OWNER, w.ask({ actionKey: 's:e', connection: conn('boom') })), { decision: 'deny', reason: 'delegation' });
  assert.deepEqual(await w.service.request(OWNER, w.ask({ category: 'work', actionKey: 'w:a', connection: conn('a') })), { decision: 'deny', reason: 'delegation' });
  assert.deepEqual(seen.map(s => s[0]), Array(6).fill(OWNER));
  // 読む口が無い時に接続を渡されたら、進めない。
  const w2 = world(t);
  assert.equal((await w2.service.request(OWNER, w2.ask({ category: 'work', actionKey: 'w', connection: conn('c') }))).decision, 'deny');
});

void test('合格: 表と知らせに、値そのものが入らない', async (t) => {
  const w = world(t);
  for (const over of [{ target: 'taro@example.com' }, { target: '口座 1234567' }, { target: '090-1234-5678' }, { items: ['山田太郎'] }, { items: ['bankNumber', '1234567'] }, { sourceRef: '山田 太郎' }, { actionKey: 'a b' }, { amountMinor: -1 }, { amountMinor: 1, currency: 'yen' }])
    await assert.rejects(w.service.request(OWNER, w.ask(over)), (e) => e.status === 400, JSON.stringify(over));
  assert.equal(w.rows('noah_trust_requests').length, 0);
  await w.tell('payout_account');
  await w.service.request(OWNER, w.ask({ category: 'payout_account', actionKey: 'pay:1', target: 'クラウドワークス', items: ['bankNumber', 'bankHolder'] }));
  const row = w.rows('noah_trust_requests')[0];
  assert.deepEqual(JSON.parse(row.items), ['bankHolder', 'bankNumber']);
  assert.equal(row.target, 'クラウドワークス');
  assert.deepEqual(w.pushes, [{ owner: OWNER, source: `noah-trust:${String(row.id)}` }], 'push の source は行の id だけ');
});

void test('知らせ: 本人が選んだ「知らせる」の push は 1 日 20 件まで。次の日に「ほか n 件」を 1 回', async (t) => {
  const w = world(t);
  await w.tell('signup'); w.as(OTHER); await w.tell('signup'); w.as(OWNER);
  for (let i = 0; i < 23; i += 1) await w.service.request(OWNER, w.ask({ category: 'signup', actionKey: `send:${i}` }));
  for (let i = 0; i < 2; i += 1) await w.service.request(OTHER, w.ask({ category: 'signup', actionKey: `send:${i}` }));
  assert.equal(w.pushes.filter(p => p.owner === OWNER).length, 20);
  assert.equal(w.rows('noah_trust_requests').length, 25, '行は全部書く');
  // ask の push は上限に数えない
  await w.service.request(OWNER, w.ask({ category: 'money_out', actionKey: 'ask:1', items: ['paymentAmount'] }));
  assert.equal(w.pushes.filter(p => p.owner === OWNER).length, 21);
  assert.deepEqual(await w.service.tick(), { processed: 0 }, 'その日のうちは、まとめを送らない');
  w.tick(DAY);
  assert.deepEqual(await w.service.tick(), { processed: 1 });
  assert.deepEqual(w.pushes.at(-1), { owner: OWNER, source: 'noah-trust:more:2026-12-14' });
  w.tick(HOUR);
  await w.service.tick();
  assert.equal(w.pushes.at(-1).source, 'noah-trust:more:2026-12-14', '同じ source（push の側で 2 回目は送らない）');
});

void test('合格: 切り替えが閉じている時、今ある登録・自動入力・続けて任せる・任せる範囲の動きの差分 0（任せ方を呼んでいない）', () => {
  const files = ['noah-identity-fill.ts', 'noah-identity-fill-server.ts', 'noah-profile-store.ts', 'noah-profile-api.ts', 'noah-profile-server.ts',
    'noah-registration.ts', 'noah-registration-server.ts', 'noah-registration-runtime-server.ts', 'noah-registration-profile.ts',
    'noah-standing-api.ts', 'noah-standing-engine.ts', 'noah-standing-server.ts', 'noah-standing-store.ts'];
  for (const file of files) assert.doesNotMatch(readFileSync(new URL(`../lib/${file}`, import.meta.url), 'utf8'), /noah-trust/, file);
  // 入口は standing と同じ形で、閉じている時は組み立ても D1 に触らない。
  const server = readFileSync(new URL('../lib/noah-trust-server.ts', import.meta.url), 'utf8');
  assert.deepEqual([...new Set(server.match(/config\.NOAH_[A-Z_]+/g))].sort((a, b) => a.localeCompare(b)), ['config.NOAH_TRUST']);
  assert.match(server, /if \(config\.NOAH_TRUST !== 'on' \|\| !config\.DB\) return closedNoahTrust\(\);/);
  const route = readFileSync(new URL('../app/api/noah/trust/route.ts', import.meta.url), 'utf8');
  assert.match(route, /export const GET = \(request: Request\) => noahTrustService\(\)\.handle\(request\);/);
  assert.match(route, /export const POST = \(request: Request\) => noahTrustService\(\)\.handle\(request\);/);
  assert.match(readFileSync(new URL('../.env.example', import.meta.url), 'utf8'), /^NOAH_TRUST=$/m);
});

void test('合格 1: 8 つの種類の全部で 3 つの段を保存でき、開き直しても残る', async (t) => {
  const w = world(t);
  for (const { category } of NOAH_TRUST_CATEGORIES) {
    let revision = 0;
    for (const level of [...NOAH_TRUST_LEVELS, ...NOAH_TRUST_LEVELS]) {
      const r = await w.post({ action: 'set', category, level, ...(category === 'money_out' ? { capMinor: 5000 } : {}), revision });
      assert.equal(r.status, 200, `${category} ${level}`);
      revision += 1;
      const row = (await w.get()).body.categories.find(c => c.category === category);
      assert.deepEqual([row.level, row.revision], [level, revision]);
    }
  }
});

void test('合格 4: 口座・身分証・支払いで「任せる」を選ぶと、待ち 0・合図 0・記録の行 1。1 日 20 件の数にも入れない', async (t) => {
  for (const [category, over] of [['payout_account', {}], ['identity', {}], ['money_out', { amountMinor: 100 }]]) {
    const w = world(t);
    assert.equal((await w.post({ action: 'set', category, level: 'trust', ...(category === 'money_out' ? { capMinor: 5000 } : {}), revision: 0 })).status, 200);
    w.pushes.length = 0;
    const before = w.rows('noah_trust_requests').length;
    const got = await w.service.request(OWNER, w.ask({ category, actionKey: 'q:0', ...over }));
    assert.deepEqual([got.decision, got.request.state, got.request.quiet], ['tell', 'told', true], category);
    const { body } = await w.get();
    assert.deepEqual([body.waiting.length, w.pushes.length, w.rows('noah_trust_requests').length - before], [0, 0, 1], category);
    assert.equal(body.recent.find(r => r.id === got.request.id).quiet, true);
    // 鳴らさない行は、後の合図でも鳴らず、「知らせる」の 20 件にも、次の日のまとめにも入らない。
    for (let i = 1; i < 25; i += 1) await w.service.request(OWNER, w.ask({ category, actionKey: `q:${i}`, ...over }));
    w.tick(HOUR); await w.service.tick();
    assert.equal(w.pushes.length, 0);
    await w.tell('signup');
    for (let i = 0; i < 20; i += 1) await w.service.request(OWNER, w.ask({ actionKey: `t:${i}` }));
    assert.equal(w.pushes.length, 20);
    w.tick(DAY);
    assert.deepEqual(await w.service.tick(), { processed: 0 });
    assert.equal(w.pushes.length, 20);
  }
});

void test('合格 5: 口座・身分証・支払いの段を軽くすると、知らせが 1 回出る。重くした時・ほかの種類・保存が入らなかった時は 0 回', async (t) => {
  for (const category of ['payout_account', 'identity', 'money_out']) {
    const w = world(t), cap = category === 'money_out' ? { capMinor: 5000 } : {};
    const set = async (level, revision, extra = cap) => { const n = w.pushes.length; const r = await w.post({ action: 'set', category, level, ...extra, revision }); return [r.status, w.pushes.length - n]; };
    assert.deepEqual(await set('ask', 0), [200, 0], `${category} 重くした`);
    assert.deepEqual(await set('tell', 1), [200, 1], `${category} たずねる → 知らせる`);
    assert.deepEqual(await set('trust', 1), [409, 0], `${category} 古い版`);
    assert.deepEqual(await set('trust', 2), [200, 1], `${category} 知らせる → 任せる`);
    assert.deepEqual(await set('trust', 3), [200, 0], `${category} 同じ段`);
    if (category === 'money_out') assert.deepEqual(await set('trust', 4, { capMinor: 6000 }), [200, 1], '上限額を上げた');
    const records = w.rows('noah_trust_requests');
    assert.equal(records.length, w.pushes.length);
    assert.ok(records.every(r => r.source === 'noah-trust' && r.category === category && r.quiet === 0 && r.notified_at !== null));
    w.tick(HOUR); await w.service.tick();
    assert.equal(w.pushes.length, records.length, '後の合図で、もう一度は鳴らない');
  }
  const w = world(t);
  await w.post({ action: 'set', category: 'signup', level: 'trust', revision: 0 });
  assert.equal(w.pushes.length, 0);
  // 1 日 20 件を使い切っていても、この知らせは出る（切れない）。
  await w.tell('publish');
  for (let i = 0; i < 22; i += 1) await w.service.request(OWNER, w.ask({ category: 'publish', actionKey: `p:${i}` }));
  const before = w.pushes.length;
  await w.post({ action: 'set', category: 'identity', level: 'trust', revision: 0 });
  assert.equal(w.pushes.length - before, 1);
});

void test('合格 6: 同じ鍵で、送り先・項目・額・通貨・種類のどれかを変えると 409 で、進まない。同じ中身なら前の答え', async (t) => {
  const w = world(t);
  const base = { category: 'money_out', actionKey: 'pay:1', target: 'Google 広告', items: ['paymentAmount'], amountMinor: 100, currency: 'JPY' };
  const first = await w.service.request(OWNER, w.ask(base));
  assert.equal((await w.post({ action: 'decide', requestId: first.request.id, answer: 'approve', via: 'screen', revision: 1 })).status, 200);
  for (const over of [{ amountMinor: 10_000 }, { amountMinor: null }, { target: 'ほかの店' }, { items: [] }, { currency: 'USD' }, { category: 'send' }])
    await assert.rejects(w.service.request(OWNER, w.ask({ ...base, ...over })), (e) => e.status === 409, JSON.stringify(over));
  const same = await w.service.request(OWNER, w.ask(base));
  assert.deepEqual([same.decision, same.request.id, same.request.state], ['ask', first.request.id, 'approved']);
  assert.equal(w.rows('noah_trust_requests').length, 1);
  assert.equal(await w.service.consume(OWNER, first.request.id), true);
  // 同時に来て、行を足せなかった道（読んだ時は無く、足す時にはもうある）でも、同じ比べ方をする。
  const raced = createNoahTrustService({ open: true, now: () => NOW, store: { ...w.store, byAction: async () => null }, authenticate: async () => OWNER, notify: async () => { throw new Error('鳴らない'); } });
  await assert.rejects(raced.request(OWNER, w.ask({ ...base, amountMinor: 10_000 })), (e) => e.status === 409);
  assert.equal((await raced.request(OWNER, w.ask(base))).request.id, first.request.id);
  assert.equal(w.rows('noah_trust_requests').length, 1);
});

void test('合格 7: 行を書いた直後に止まっても、次の合図で知らせが 1 回だけ出る', async (t) => {
  let down = true;
  const sent = [];
  const w = world(t, { notify: async (owner, source) => { if (down) throw new Error('止まった'); sent.push([owner, source]); } });
  await w.tell('signup');
  const told = await w.service.request(OWNER, w.ask({ actionKey: 'crash:1' }));
  assert.equal(w.rows('noah_trust_requests')[0].notified_at, null);
  down = false;
  await w.service.tick();
  assert.equal(sent.length, 0, '1 分より前の行は、まだ鳴らしている途中かもしれない');
  w.tick(60_000);
  await w.service.tick(); await w.service.tick();
  assert.deepEqual(sent, [[OWNER, `noah-trust:${told.request.id}`]]);
  w.tick(HOUR); await w.service.tick();
  assert.equal(sent.length, 1);
  // 24 時間より前の行は、鳴らし直さない。
  down = true; await w.service.request(OWNER, w.ask({ actionKey: 'crash:2' })); down = false;
  w.tick(DAY + 1); await w.service.tick();
  assert.equal(sent.length, 1);
});

void test('鳴らした後、印を付ける前に止まっても、本物の知らせの側が、同じ source を 2 回送らない', async (t) => {
  const sql = new DatabaseSync(':memory:'); t.after(() => sql.close());
  sql.exec('CREATE TABLE work_jobs(id TEXT PRIMARY KEY,user_id TEXT,payload TEXT,revision INTEGER,updated_at TEXT)');
  const { publicKey, privateKey } = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const config = { publicKey: Buffer.from(await crypto.subtle.exportKey('raw', publicKey)).toString('base64url'), privateKey: await crypto.subtle.exportKey('jwk', privateKey), subject: 'mailto:test@example.com' };
  let calls = 0;
  const push = createNoahPush({
    db: d1(sql).db, config, enabled: true, authenticate: async () => OWNER, now: () => NOW, fetcher: async () => { calls += 1; return new Response(null, { status: 201 }); },
    secrets: { available: true, load: async () => ({ account: { state: 'ready', credential: 'https://fcm.googleapis.com/fcm/send/trust' } }) },
  });
  await push.devices.create(OWNER, push.devices.record('00000000-0000-4000-a000-000000000001', { slot: 'push-1', state: 'enabled', since: NOW }, '画面外通知'), 5);
  const w = world(t, { notify: async (owner, source) => { await push.notifyOwner(owner, source); } });
  await w.tell('signup');
  await w.service.request(OWNER, w.ask({ actionKey: 'twice:1' }));
  assert.equal(calls, 1);
  w.sql.exec('UPDATE noah_trust_requests SET notified_at = NULL');
  w.tick(60_000); await w.service.tick();
  assert.equal(calls, 1);
  assert.ok(w.rows('noah_trust_requests')[0].notified_at, '印は付く');
});

void test('千人: 前の日に 21 件ずつの 1,000 人へ、くり返しの合図で 1 回ずつ「ほか 1 件」が届く。1 回の合図は 50 人まで', async (t) => {
  let fail = 7;
  const got = new Map();
  const w = world(t, { notify: async (owner, source) => {
    if (fail > 0) { fail -= 1; throw new Error('知らせの会社が止まっている'); }
    assert.equal(source, 'noah-trust:more:2026-12-14');
    got.set(owner, (got.get(owner) ?? 0) + 1);
  } });
  const add = w.sql.prepare("INSERT INTO noah_trust_requests (id, owner_id, category, kind, state, source, source_ref, action_key, target, items, created_at, expires_at, notified_at) VALUES (?, ?, 'signup', 'tell', 'told', 'x', 'y', ?, 'lancers.jp', '[]', ?, ?, ?)");
  w.sql.exec('BEGIN');
  for (let u = 0; u < 1000; u += 1) for (let i = 0; i < 21; i += 1) add.run(`00000000-0000-4000-8000-${String(u * 100 + i).padStart(12, '0')}`, `owner-${u}`, `a:${i}`, NOW + i, NOW + i + DAY, NOW + i);
  w.sql.exec('COMMIT');
  w.tick(DAY);
  let total = 0, rounds = 0;
  while (rounds < 22) { const { processed } = await w.service.tick(); assert.ok(processed <= 50); total += processed; rounds += 1; w.tick(60_000); }
  assert.equal(total, 1000);
  assert.equal(got.size, 1000);
  assert.ok([...got.values()].every(n => n === 1));
});

void test('待っている許可は 1 人 50 件まで。超えたら新しい動きを止めて知らせる。空けば、また聞ける', async (t) => {
  const w = world(t);
  await w.post({ action: 'set', category: 'signup', level: 'ask', revision: 0 });
  const asked = [];
  for (let i = 0; i < NOAH_TRUST_WAITING_MAX; i += 1) asked.push(await w.service.request(OWNER, w.ask({ actionKey: `w:${i}` })));
  assert.equal(NOAH_TRUST_WAITING_MAX, 50);
  assert.ok(asked.every(r => r.decision === 'ask'));
  assert.deepEqual(await w.service.request(OWNER, w.ask({ actionKey: 'w:50' })), { decision: 'deny', reason: 'full' });
  assert.deepEqual(w.pushes.at(-1), { owner: OWNER, source: 'noah-trust:full:2026-12-14' });
  assert.equal(w.rows('noah_trust_requests').length, 50);
  assert.equal((await w.get()).body.waiting.length, 50, '見えない待ちは無い');
  assert.equal((await w.service.request(OWNER, w.ask({ actionKey: 'w:3' }))).request.id, asked[3].request.id, '前からある待ちの答えは、変わらない');
  assert.equal((await w.service.request(OWNER, w.ask({ category: 'publish', actionKey: 'p:1' }))).decision, 'tell', '待たない動きは止めない');
  assert.equal((await w.service.request(OTHER, w.ask({ category: 'money_out', actionKey: 'o:1' }))).decision, 'ask', 'ほかの人は止まらない');
  await w.post({ action: 'decide', requestId: asked[0].request.id, answer: 'deny', via: 'screen', revision: 1 });
  assert.equal((await w.service.request(OWNER, w.ask({ actionKey: 'w:50' }))).decision, 'ask');
  w.tick(NOAH_TRUST_WAIT_MS);
  assert.equal((await w.service.request(OWNER, w.ask({ actionKey: 'w:51' }))).decision, 'ask', '期限の過ぎた待ちは数えない');
});

/** 本物の lib/noah-push.ts。外へ送る口だけ偽物（status の番号を返す。'timeout' は時間切れ）。 */
async function realPush(t, { enabled = true, device = true, now = () => NOW } = {}) {
  const sql = new DatabaseSync(':memory:'); t.after(() => sql.close());
  sql.exec('CREATE TABLE work_jobs(id TEXT PRIMARY KEY,user_id TEXT,payload TEXT,revision INTEGER,updated_at TEXT)');
  const { publicKey, privateKey } = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const config = { publicKey: Buffer.from(await crypto.subtle.exportKey('raw', publicKey)).toString('base64url'), privateKey: await crypto.subtle.exportKey('jwk', privateKey), subject: 'mailto:test@example.com' };
  const state = { status: 201, calls: 0, delivered: 0 };
  const make = (on) => createNoahPush({
    db: d1(sql).db, config, enabled: on, authenticate: async () => OWNER, now,
    fetcher: async () => { state.calls += 1; if (state.status === 'timeout') throw new Error('timeout'); if (state.status === 201) state.delivered += 1; return new Response(null, { status: state.status }); },
    secrets: { available: true, load: async () => ({ account: { state: 'ready', credential: 'https://fcm.googleapis.com/fcm/send/trust' } }) },
  });
  state.push = make(enabled);
  state.open = () => { state.push = make(true); };
  state.addDevice = () => state.push.devices.create(OWNER, state.push.devices.record('00000000-0000-4000-a000-000000000001', { slot: 'push-1', state: 'enabled', since: NOW }, '画面外通知'), 5);
  if (device) await state.addDevice();
  return state;
}

void test('合格 7: 本物の知らせにつなぎ、503・429・閉・端末 0 台では印を付けず、届くまで鳴らし直す。時間切れは送り直さない', async (t) => {
  for (const [name, options, broken, fix] of [
    ['503', {}, 503, (p) => { p.status = 201; }],
    ['429', {}, 429, (p) => { p.status = 201; }],
    ['閉', { enabled: false }, 201, (p) => p.open()],
    ['端末 0 台', { device: false }, 201, (p) => p.addDevice()],
  ]) {
    const box = /** @type {{ w?: any }} */ ({});
    const p = await realPush(t, { .../** @type {object} */ (options), now: () => box.w?.at() ?? NOW });
    const w = box.w = world(t, { notify: (owner, source) => noahTrustNotifier(p.push)(owner, source) });
    await w.tell('signup');
    p.status = broken;
    // 段を軽くした知らせ（必ず 1 回）と、「知らせる」の行。
    assert.equal((await w.post({ action: 'set', category: 'identity', level: 'trust', revision: 0 })).status, 200);
    await w.service.request(OWNER, w.ask({ actionKey: 'real:1' }));
    for (let i = 0; i < 12; i += 1) { w.tick(11 * 60_000); await w.service.tick(); }
    assert.equal(p.delivered, 0, name);
    assert.ok(w.rows('noah_trust_requests').every((r) => r.notified_at === null), `${/** @type {string} */ (name)}: 印を付けない`);
    await fix(p);
    for (let i = 0; i < 3; i += 1) { w.tick(11 * 60_000); await w.service.tick(); }
    assert.equal(p.delivered, 2, `${/** @type {string} */ (name)}: 1 つの行に 1 回ずつ`);
    assert.ok(w.rows('noah_trust_requests').every((r) => r.notified_at !== null), name);
  }
  const box = /** @type {{ w?: any }} */ ({});
  const p = await realPush(t, { now: () => box.w?.at() ?? NOW });
  const w = box.w = world(t, { notify: noahTrustNotifier(p.push) });
  await w.tell('signup');
  p.status = 'timeout';
  await w.service.request(OWNER, w.ask({ actionKey: 'real:2' }));
  p.status = 201; w.tick(HOUR); await w.service.tick();
  assert.equal(p.calls, 1, '結果が分からない物は送り直さない');
});

void test('まとめ: 本物の知らせが 503 の間は印を付けず、直ったら 1 回だけ届く', async (t) => {
  const box = /** @type {{ w?: any }} */ ({});
  const p = await realPush(t, { now: () => box.w?.at() ?? NOW });
  const w = box.w = world(t, { notify: noahTrustNotifier(p.push) });
  await w.tell('signup');
  for (let i = 0; i < 21; i += 1) await w.service.request(OWNER, w.ask({ actionKey: `d:${i}` }));
  assert.equal(p.delivered, 20);
  w.tick(DAY); p.status = 503;
  assert.deepEqual(await w.service.tick(), { processed: 0 });
  assert.equal(w.rows('noah_trust_digests').length, 0);
  p.status = 201; w.tick(11 * 60_000);
  assert.deepEqual(await w.service.tick(), { processed: 1 });
  w.tick(HOUR); await w.service.tick();
  assert.equal(p.delivered, 21);
});

void test('待ちの間に段を軽くしたら、request は待ちを閉じて進める。記録は 1 行残る。上限額と「やめる」は、そのまま効く', async (t) => {
  for (const [level, quiet, rings] of [['tell', false, 1], ['trust', true, 0]]) {
    const w = world(t);
    await w.post({ action: 'set', category: 'send', level: 'ask', revision: 0 });
    const input = w.ask({ category: 'send', actionKey: 'e:1' });
    const first = await w.service.request(OWNER, input);
    w.tick(HOUR);
    await w.post({ action: 'set', category: 'send', level, revision: 1 });
    const before = w.pushes.length, got = await w.service.request(OWNER, input);
    assert.deepEqual([got.decision, got.request.id, got.request.state, got.request.quiet, got.request.createdAt], ['tell', first.request.id, 'told', quiet, w.at()]);
    assert.deepEqual(w.pushes.slice(before).map((p) => p.source), Array(rings).fill(`noah-trust:${first.request.id}:told`));
    assert.equal((await w.service.request(OWNER, input)).decision, 'tell');
    assert.deepEqual([w.rows('noah_trust_requests').length, w.pushes.length - before, (await w.get()).body.waiting.length], [1, rings, 0]);
    assert.equal((await w.post({ action: 'decide', requestId: first.request.id, answer: 'approve', via: 'screen', revision: 1 })).status, 409, '閉じた待ちには答えられない');
  }
  const w = world(t);
  const pay = (key, amountMinor) => w.service.request(OWNER, w.ask({ category: 'money_out', actionKey: key, items: ['paymentAmount'], amountMinor }));
  await pay('p:1', 5001); const small = await pay('p:2', 5000), denied = await pay('p:3', 100);
  await w.post({ action: 'decide', requestId: denied.request.id, answer: 'deny', via: 'screen', revision: 1 });
  await w.post({ action: 'set', category: 'money_out', level: 'trust', capMinor: 5000, revision: 0 });
  assert.equal((await pay('p:1', 5001)).request.state, 'waiting', '上限を超える額は、待ったまま');
  assert.deepEqual([(await pay('p:2', 5000)).decision, (await pay('p:2', 5000)).request.id], ['tell', small.request.id]);
  assert.deepEqual([(await pay('p:3', 100)).decision, (await pay('p:3', 100)).reason], ['deny', 'denied']);
});

void test('組み立て（lib/noah-trust-server.ts）: 本物の知らせ・手の合図・任せる範囲につながる。閉じている時は D1 に触らない', async (t) => {
  const box = /** @type {{ w?: any }} */ ({});
  const p = await realPush(t, { now: Date.now }), events = [];
  const w = box.w = world(t);
  await w.tell('signup');
  const env = { NOAH_TRUST: 'on', DB: d1(w.sql).db };
  const load = () => loadRouteFixture(new URL('../lib/noah-trust-server.ts', import.meta.url), new Map([
    ['cloudflare:workers', { env }],
    ['./fund-store', { requestUser: async () => OWNER }],
    ['./noah-daily-digest-server', { noahDigestFolded: () => async () => false }],
    ['./noah-hands-trust', { handApprovedEvent }],
    ['./noah-profile-server', { noahProfileStore: () => ({ load: async () => { throw new Error('読めない'); } }) }],
    ['./noah-push-server', { noahPushService: () => p.push }],
    ['./noah-standing-server', { noahStandingService: () => ({ enqueue: async (event) => { events.push(event); return { accepted: true }; } }) }],
    ['./noah-trust', trustRules], ['./noah-trust-api', trustApi], ['./noah-trust-store', trustStore],
  ])).noahTrustService();
  const service = load();
  assert.equal(service.open, true);
  p.status = 503;
  await service.request(OWNER, w.ask({ actionKey: 'srv:1' }));
  assert.deepEqual([p.calls, w.rows('noah_trust_requests')[0].notified_at], [1, null], '503 は未送信');
  p.status = 201;
  await service.request(OWNER, w.ask({ actionKey: 'srv:2' }));
  assert.ok(w.rows('noah_trust_requests')[1].notified_at);
  const asked = await service.request(OWNER, w.ask({ category: 'money_out', actionKey: 'srv:3', source: 'noah-hands', sourceRef: 'agent-1:run-1:0' }));
  const r = await service.handle(new Request(URL_, { method: 'POST', headers: { Origin: ORIGIN, 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: await ownerScopeFor(OWNER) }, body: JSON.stringify({ action: 'decide', requestId: asked.request.id, answer: 'approve', via: 'screen', revision: 1 }) }));
  assert.equal(r.status, 200);
  assert.deepEqual(events.map((e) => [e.ownerId, e.agentId, e.eventKey]), [[OWNER, 'agent-1', `trust:${asked.request.id}`]]);
  assert.deepEqual(await service.request(OWNER, w.ask({ category: 'work', actionKey: 'srv:4', connection: { target: 'a', action: 'b', digest: 'c' } })), { decision: 'deny', reason: 'delegation' });
  env.NOAH_TRUST = undefined;
  env.DB = new Proxy({}, { get() { throw new Error('D1'); } });
  assert.equal(load().open, false);
});

void test('まとめ: 鳴らした後に済みの印が失敗し、次の合図までに数が変わっても、2 通目は出ない。端末 0 台の人は、その日の分を済みにして数え直さない', async (t) => {
  for (const device of [true, false]) {
    const box = /** @type {{ w?: any }} */ ({});
    const p = await realPush(t, { device, now: () => box.w?.at() ?? NOW });
    const w = box.w = world(t);
    let fail = device, counted = 0;
    const store = { ...w.store,
      markDigest: async (...args) => { if (fail) { fail = false; throw new Error('D1'); } return w.store.markDigest(...args); },
      digestDue: async (...args) => { counted += 1; return w.store.digestDue(...args); } };
    const service = createNoahTrustService({ open: true, store, now: w.at, authenticate: async () => OWNER, notify: noahTrustNotifier(p.push) });
    await service.request(OWNER, w.ask({ actionKey: 'c:1' })); await service.request(OWNER, w.ask({ category: 'publish', actionKey: 'c:2' }));
    w.tick(DAY);
    assert.deepEqual(await service.tick(), { processed: device ? 0 : 1 });
    await w.post({ action: 'set', category: 'publish', level: 'trust', revision: 0 });
    w.tick(60_000); await service.tick(); w.tick(60_000); await service.tick();
    assert.deepEqual([p.calls, counted], device ? [1, 2] : [0, 1]);
    assert.deepEqual(w.rows('noah_trust_digests').filter((r) => r.owner_id === OWNER).map((r) => r.more_count), [device ? 1 : 2]);
    const { digest } = await (await service.handle(new Request(URL_))).json();
    assert.deepEqual([digest.day, digest.counts.length], ['2026-12-14', 2], '数は画面に残る');
  }
});
