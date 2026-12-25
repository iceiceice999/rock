// 任せ方の保存・入口・仕組みの側が呼ぶ関数（作業票 298・docs/services/noah-trust.md の合格の条件）。手元の記憶の中の D1 だけで確かめる。
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { d1 } from './fixtures/noah/sns.mjs';
import { createNoahTrustStore } from '../lib/noah-trust-store.ts';
import { createNoahTrustService, closedNoahTrust } from '../lib/noah-trust-api.ts';
import { NOAH_TRUST_CATEGORY_CODES, NOAH_TRUST_WAIT_MS } from '../lib/noah-trust.ts';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from '../lib/owner-intent.ts';

const ORIGIN = 'https://noah.test', URL_ = `${ORIGIN}/api/noah/trust`;
const OWNER = 'user-trust-1', OTHER = 'user-trust-2';
const NOW = Date.UTC(2026, 11, 14, 3, 0, 0);
const HOUR = 3_600_000, DAY = 86_400_000;
const DDL = readFileSync(new URL('../drizzle/0090_noah_trust.sql', import.meta.url), 'utf8');

function world(t, { open = true, delegation, notifyFails = false } = {}) {
  const sql = new DatabaseSync(':memory:'); t.after(() => sql.close());
  sql.exec(DDL); sql.exec(DDL); // IF NOT EXISTS なので、2 回当てても壊れない。
  const { db } = d1(sql);
  const store = createNoahTrustStore({ db });
  let clock = NOW, n = 0, owner = OWNER;
  const pushes = [];
  const service = createNoahTrustService({
    open, store, now: () => clock, uuid: () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`,
    authenticate: async () => owner,
    notify: async (o, source) => { if (notifyFails) throw new Error('push down'); pushes.push({ owner: o, source }); },
    ...(delegation ? { delegation } : {}),
  });
  const get = async () => { const r = await service.handle(new Request(URL_)); return { status: r.status, body: await r.json(), headers: r.headers }; };
  const post = async (body, headers = {}) => {
    const r = await service.handle(new Request(URL_, { method: 'POST', headers: { Origin: ORIGIN, 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: await ownerScopeFor(owner), ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) }));
    return { status: r.status, body: await r.json() };
  };
  const rows = (table) => sql.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all();
  const ask = (over = {}) => ({ category: 'signup', source: 'reward-scout', sourceRef: 'scout-1', actionKey: `k-${Math.random().toString(36).slice(2)}`, target: 'lancers.jp', items: ['name', 'email'], ...over });
  return { sql, store, service, get, post, rows, pushes, ask, as: (o) => { owner = o; }, tick: (ms) => { clock += ms; }, at: () => clock };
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
    ['signup', 'tell', null, null, 0], ['send', 'trust', null, null, 0], ['publish', 'tell', null, null, 0], ['work', 'trust', null, null, 0],
  ]);
  assert.deepEqual([body.waiting, body.recent], [[], []]);
});

void test('合格: 床より低い段の保存は 0 件（入口で 400、表でも断る）', async (t) => {
  const w = world(t);
  for (const [category, level, capMinor] of [['identity', 'trust', null], ['payout_account', 'trust', null], ['money_out', 'trust', null], ['money_out', 'trust', 0], ['send', 'tell', 100]]) {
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
  assert.ok(w.rows('noah_trust_settings').every(r => !(['identity', 'payout_account'].includes(r.category) && r.level === 'trust')));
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
});

void test('合格: tell は必ず行を書いてから進む。trust は行を書かない。deny は進まない', async (t) => {
  const w = world(t);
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
  assert.deepEqual(w.rows('noah_trust_requests').map(r => [r.kind, r.amount_minor, r.currency]), [['tell', 5000, 'JPY'], ['ask', 5001, 'JPY'], ['ask', null, null]]);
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
  await w.service.request(OWNER, w.ask({ category: 'payout_account', actionKey: 'pay:1', target: 'クラウドワークス', items: ['bankNumber', 'bankHolder'] }));
  const row = w.rows('noah_trust_requests')[0];
  assert.deepEqual(JSON.parse(row.items), ['bankHolder', 'bankNumber']);
  assert.equal(row.target, 'クラウドワークス');
  assert.deepEqual(w.pushes, [{ owner: OWNER, source: `noah-trust:${String(row.id)}` }], 'push の source は行の id だけ');
});

void test('知らせ: tell の push は 1 日 20 件まで。次の日に「ほか n 件」を 1 回', async (t) => {
  const w = world(t);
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
  assert.deepEqual(w.pushes.at(-1), { owner: OWNER, source: 'noah-trust:more:2026-12-14:3' });
  w.tick(HOUR);
  await w.service.tick();
  assert.equal(w.pushes.at(-1).source, 'noah-trust:more:2026-12-14:3', '同じ source（push の側で 2 回目は送らない）');
});

void test('合格: 切り替えが閉じている時、今ある登録・自動入力・続けて任せる・任せる範囲の動きの差分 0（任せ方を呼んでいない）', () => {
  const files = ['noah-identity-fill.ts', 'noah-identity-fill-server.ts', 'noah-profile-store.ts', 'noah-profile-api.ts', 'noah-profile-server.ts',
    'noah-registration.ts', 'noah-registration-runtime-server.ts',
    'noah-standing-api.ts', 'noah-standing-engine.ts', 'noah-standing-server.ts', 'noah-standing-store.ts'];
  for (const file of files) assert.doesNotMatch(readFileSync(new URL(`../lib/${file}`, import.meta.url), 'utf8'), /noah-trust/, file);
  // 登録が任せ方を読むのは、預けた番号を入れる所だけ（R-noah-registration-agent-07）。閉じている時は、段の表を読まずに「たずねる」。
  // 動きの確かめは tests/noah-registration-seal-handover.test.mjs。
  const registration = readFileSync(new URL('../lib/noah-registration-profile.ts', import.meta.url), 'utf8');
  assert.match(registration, /if\(!deps\.service\.open\)return 'ask';/);
  assert.deepEqual(registration.match(/category:'[a-z_]+'/g), ["category:'identity'", "category:'identity'"]);
  // 入口は standing と同じ形で、閉じている時は組み立ても D1 に触らない。
  const server = readFileSync(new URL('../lib/noah-trust-server.ts', import.meta.url), 'utf8');
  assert.deepEqual([...new Set(server.match(/config\.NOAH_[A-Z_]+/g))].sort((a, b) => a.localeCompare(b)), ['config.NOAH_TRUST']);
  assert.match(server, /if \(config\.NOAH_TRUST !== 'on' \|\| !config\.DB\) return closedNoahTrust\(\);/);
  const route = readFileSync(new URL('../app/api/noah/trust/route.ts', import.meta.url), 'utf8');
  assert.match(route, /export const GET = \(request: Request\) => noahTrustService\(\)\.handle\(request\);/);
  assert.match(route, /export const POST = \(request: Request\) => noahTrustService\(\)\.handle\(request\);/);
  assert.match(readFileSync(new URL('../.env.example', import.meta.url), 'utf8'), /^NOAH_TRUST=$/m);
});
