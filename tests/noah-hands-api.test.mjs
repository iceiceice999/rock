// 手の入口（/api/noah/hands）と、この作業票でつなぐ実行する役（作業票 293 の 3.6・3.7）。
// 実在の売り場・登録先へは送らない（公開の募集は、保存した HTML を返す偽物。登録の入口は偽物）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { handsFixture, OWNER, OTHER, AGENT, PLAN, PLAN_H, NOW } from './fixtures/noah/hands.mjs';
import { createNoahHandsApi } from '../lib/noah-hands-api.ts';
import { createNoahHandsStore } from '../lib/noah-hands-store.ts';
import { createRegistrationExecutor, createSourcesReadExecutor, registrationDestinationLevel, registrationNeedsImage, registrationOwnerSetting } from '../lib/noah-hands-executors.ts';
import { NOAH_MANDATE_TEXT_VERSION } from '../lib/noah-hands.ts';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from '../lib/owner-intent.ts';

const ORIGIN = 'https://noah.test';
function api(f, { open = true, owner = OWNER, operator = false, rule, registrationKey, now = NOW } = {}) {
  const agents = new Map([[`${OWNER}:${AGENT}`, PLAN_H], [`${OTHER}:${AGENT}`, PLAN]]);
  const handle = createNoahHandsApi({
    open, authenticate: async () => owner, store: createNoahHandsStore({ db: f.db }),
    agents: { async get(o, id) { const plan = agents.get(`${o}:${id}`); return plan ? { plan } : null; } },
    destinations: () => [{ id: 'test-site', level: 'contact' }], isOperator: async () => operator, rule, now: () => now, uuid: f.uuid,
    ...(registrationKey ? { registrationKey } : {}),
  });
  return {
    get: async (query = '') => handle(new Request(`${ORIGIN}/api/noah/hands${query}`)),
    post: async (body, headers = {}) => handle(new Request(`${ORIGIN}/api/noah/hands`, {
      method: 'POST', body: JSON.stringify(body),
      headers: { Origin: ORIGIN, 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: await ownerScopeFor(owner), ...headers },
    })),
  };
}
const agreeBody = (over = {}) => ({
  action: 'mandate.agree', agentId: AGENT, hands: ['earn.sources.read', 'earn.proposal.send'], level: 'contact', destinations: ['coconala-requests', 'test-site'], future: 'auto',
  sendsPerDay: 10, signupsPerMonth: 5, months: 12, mode: 'auto', acks: [], textVersion: NOAH_MANDATE_TEXT_VERSION, ...over,
});

void test('閉じている時: GET は { open: false }、POST は 404。D1 に触らない', async (t) => {
  const f = handsFixture(t);
  const a = api(f, { open: false });
  assert.deepEqual(await (await a.get()).json(), { open: false });
  assert.equal((await a.post(agreeBody())).status, 404);
  assert.equal(f.count('noah_mandates'), 0);
});

void test('mandate.agree: 本人の Agent・持つ手・数の上限・文の版を確かめて、1 つだけ生きている委任状を置く', async (t) => {
  const f = handsFixture(t);
  const a = api(f);
  const ok = await a.post(agreeBody());
  assert.equal(ok.status, 200);
  const view = await ok.json();
  assert.equal(view.mandates.length, 1);
  assert.deepEqual(view.agentHands, ['earn.sources.read', 'registration.start', 'earn.proposal.send']);
  for (const [over, status] of [
    [{ sendsPerDay: 31 }, 400], [{ signupsPerMonth: 11 }, 400], [{ months: 13 }, 400], [{ months: 0 }, 400],
    [{ hands: ['earn.reply.send'] }, 400], [{ hands: [] }, 400], [{ textVersion: 'old' }, 409], [{ destinations: ['nowhere'] }, 400],
    [{ level: 'everything' }, 400], [{ mode: 'yolo' }, 400], [{ destinations: 'verified' }, 400], [{ destinations: [] }, 400], [{ future: 'always' }, 400], [{ agentId: '22222222-2222-4222-8222-222222222222' }, 404], [{ extra: 1 }, 400],
  ]) assert.equal((await a.post(agreeBody(over))).status, status, JSON.stringify(over));
  // 2 回目の同意は、前の物を止めてから置く。
  await a.post(agreeBody({ sendsPerDay: 3 }));
  assert.equal(f.count('noah_mandates', 'revoked_at IS NULL'), 1);
  assert.equal(f.rows('noah_mandates', 'revoked_at IS NULL')[0].sends_per_day, 3);
  // 止める。
  assert.equal((await a.post({ action: 'mandate.revoke', agentId: AGENT })).status, 200);
  assert.equal(f.count('noah_mandates', 'revoked_at IS NULL'), 0);
  assert.equal((await a.post({ action: 'mandate.revoke', agentId: AGENT })).status, 404);
});

void test('acks に入れられるのは、決まりが silent の相手だけ（forbidden と、関数が無い時は入れられない）', async (t) => {
  const f = handsFixture(t);
  assert.equal((await api(f).post(agreeBody({ acks: ['coconala-requests'] }))).status, 400);
  assert.equal((await api(f, { rule: () => 'forbidden' }).post(agreeBody({ acks: ['coconala-requests'] }))).status, 400);
  const ok = await api(f, { rule: () => 'silent' }).post(agreeBody({ acks: ['coconala-requests'] }));
  assert.equal(ok.status, 200);
  assert.match(f.rows('noah_mandates')[0].acks, /noah-mandate-ack/u);
});

void test('別の本人の委任状・手の記録を読めた回数は 0。ブレーキは運営だけ', async (t) => {
  const f = handsFixture(t);
  await f.entrust(); await f.agree();
  await f.round(['x', '@@noah', 'use: earn.sources.read || {"source":"coconala-requests"}'].join('\n'));
  const other = await (await api(f, { owner: OTHER }).get()).json();
  assert.deepEqual([other.mandates.length, other.calls.length], [0, 0]);
  const mine = await (await api(f).get(`?agentId=${AGENT}`)).json();
  assert.deepEqual([mine.mandates.length, mine.calls.length], [1, 1]);
  assert.equal((await api(f, { owner: OTHER }).post({ action: 'mandate.revoke', agentId: AGENT })).status, 404);
  assert.equal(f.count('noah_mandates', 'revoked_at IS NULL'), 1);
  assert.equal((await api(f).post({ action: 'brake.set', scope: 'all', reason: 'test' })).status, 404);
  const op = api(f, { operator: true });
  assert.equal((await op.post({ action: 'brake.set', scope: 'destination:coconala-requests', reason: '警告が来た' })).status, 200);
  assert.equal((await op.post({ action: 'brake.set', scope: 'nowhere', reason: 'x' })).status, 400);
  assert.equal(f.count('noah_hand_brakes', 'cleared_at IS NULL'), 1);
  assert.equal((await op.post({ action: 'brake.clear', scope: 'destination:coconala-requests' })).status, 200);
  assert.equal(f.count('noah_hand_brakes', 'cleared_at IS NULL'), 0);
});

void test('POST: 同じ Noah から・OWNER_SCOPE_HEADER・JSON だけ', async (t) => {
  const f = handsFixture(t);
  const a = api(f);
  assert.equal((await a.post(agreeBody(), { Origin: 'https://evil.test' })).status, 403);
  assert.equal((await a.post(agreeBody(), { [OWNER_SCOPE_HEADER]: 'owner-v1:' + '0'.repeat(64) })).status, 409);
  assert.equal((await a.post(agreeBody(), { 'Content-Type': 'text/plain' })).status, 415);
});

const fixtureFile = (name) => readFileSync(new URL(`./fixtures/noah/work-share/${name}`, import.meta.url), 'utf8');
void test('earn.sources.read: 読む設定が閉じていれば、つながらない。読んだまとめに、依頼者の本文は入れない', async () => {
  assert.equal(createSourcesReadExecutor({ readPage: null }), undefined);
  const pages = new Map([['https://coconala.com/requests', fixtureFile('coconala-board.html')], ['https://coconala.com/requests/9000001', fixtureFile('coconala-request-csv.html')]]);
  const read = [];
  const ex = createSourcesReadExecutor({ readPage: async (url) => { read.push(url); if (!pages.has(url)) throw new Error('no page'); return pages.get(url); } });
  const out = await ex({ ownerId: OWNER, agentId: AGENT, callId: 'c', destination: 'coconala-requests', level: 'none', now: NOW, today: '2026-11-20' }, { source: 'coconala-requests', max: 2 });
  assert.equal(out.state, 'sent');
  assert.ok(read.every((url) => url.startsWith('https://coconala.com/requests')));
  const lines = out.summary.split('\n').map((l) => JSON.parse(l));
  const csv = lines.find((l) => l.id === 'coconala_9000001');
  assert.deepEqual(Object.keys(csv).sort(), ['budgetYen', 'closesOn', 'deliverOn', 'id', 'offer', 'priceYen', 'propose', 'title', 'why']);
  assert.doesNotMatch(out.summary, /&などの記号/u);
  assert.ok(out.summary.length <= 2000);
  assert.equal((await ex({ today: '2026-11-20' }, { source: 'elsewhere' })).state, 'failed');
});

void test('registration.start: 今ある登録の入口を呼ぶだけ。渡すのは登録先の ID と項目の名前と版だけ。値は渡さない', async () => {
  const provider = {
    id: 'test-site', name: 'テスト登録先', agentIds: ['agent-x'], revision: 2, termsVersion: '2026-12-01', providerOrigin: 'https://t.example', verificationUrl: 'https://t.example/v', termsUrl: 'https://t.example/t', executorName: 'x', executorUrl: 'https://t.example/e', executorOrigin: 'https://t.example',
    execution: 'browser', identityBasis: { text: '身分証の番号が要ります。', source: 'https://t.example/help', checkedOn: '2026-12-01' },
    fields: [{ key: 'name', label: '氏名', type: 'text', profileField: 'name', required: true, maxLength: 80 }, { key: 'passport', label: '旅券の番号', type: 'text', seal: 'number', required: true, maxLength: 12 }],
  };
  assert.equal(registrationDestinationLevel(provider), 'document');
  assert.equal(registrationDestinationLevel({ ...provider, fields: [{ key: 'pw', label: 'pw', type: 'password', required: true, maxLength: 10 }] }), null);
  assert.equal(registrationDestinationLevel({ ...provider, fields: [{ key: 'free', label: 'free', type: 'text', required: true, maxLength: 10 }] }), null);
  const profile = async () => ({ revision: 7, fields: ['name'] });
  assert.equal(createRegistrationExecutor({ providers: [provider], start: null, profile }), undefined);
  const sent = [];
  const start = async (owner, body) => { sent.push({ owner, body }); return { status: 202, body: { job: { state: 'running' } } }; };
  const ctx = { ownerId: OWNER, agentId: AGENT, callId: '00000000-0000-4000-8000-000000000123', destination: 'test-site', level: 'document', now: NOW, today: '2026-12-13' };
  const args = { destination: 'test-site', level: 'document' };
  const permit = { nonce: 'n', expiresAt: 1, signature: 's' }, asked = [];
  const ex = createRegistrationExecutor({ providers: [provider], start, profile, identity: async (...input) => { asked.push(input); return { sealId: 'seal-1', permit }; } });
  assert.equal((await ex(ctx, args)).state, 'sent');
  assert.deepEqual(asked, [[OWNER, provider, ctx.callId]]);
  const body = {
    action: 'start', id: ctx.callId, providerId: 'test-site', agentId: 'agent-x', revision: 2, termsVersion: '2026-12-01', values: {}, consent: true, termsAccepted: true,
    profile: { revision: 7, fields: ['name'], sealId: 'seal-1', permit },
  };
  assert.deepEqual(sent[0].body, body);
  // W-3: 番号を出せない時（段が「たずねる」・許可が無い・読めない）は、番号を付けずに頼み、本人が画面で入れる。
  for (const identity of [undefined, async () => null, async () => { throw new Error('box'); }]) {
    await createRegistrationExecutor({ providers: [provider], start, profile, ...(identity ? { identity } : {}) })(ctx, args);
    assert.deepEqual(sent.at(-1).body.profile, { revision: 7, fields: ['name'] });
  }
  // 書類や顔の画像を求める登録先には、前に預けた書類があっても、頼まない。
  const before = sent.length, image = { ...provider, execution: undefined, fields: [provider.fields[0], { key: 'doc', label: '書類', type: 'file', profileField: 'identityDocument', required: true, maxLength: 200 }] };
  assert.equal(registrationNeedsImage(image), true); assert.equal(registrationNeedsImage(provider), false);
  assert.equal((await createRegistrationExecutor({ providers: [image], start, profile })(ctx, args)).state, 'failed');
  assert.equal(sent.length, before);
  const failing = createRegistrationExecutor({ providers: [provider], start: async () => ({ status: 409, body: { error: 'x' } }), profile });
  assert.equal((await failing(ctx, args)).state, 'failed');
  const lost = createRegistrationExecutor({ providers: [provider], start: async () => { throw new Error('net'); }, profile });
  assert.equal((await lost(ctx, args)).state, 'unknown');
});

void test('画面の文: 手の部品の文は全部、6 つの言葉の辞書にあり、{穴} がそろう', async () => {
  const { NOAH_HANDS_MESSAGES } = await import('../lib/noah-i18n-hands.ts');
  const { noahTranslate } = await import('../lib/noah-i18n.ts');
  const { NOAH_HAND_LEDGER, NOAH_MANDATE_TEXT } = await import('../lib/noah-hands.ts');
  const holes = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort((a, b) => a.localeCompare(b)).join(',');
  for (const [source, translations] of Object.entries(NOAH_HANDS_MESSAGES)) {
    assert.equal(translations.length, 5, source);
    for (const [index, translation] of translations.entries()) {
      assert.equal(holes(translation), holes(source), source);
      assert.equal(noahTranslate(['en', 'zh-CN', 'ko', 'es', 'ar'][index], source), translation, source);
    }
  }
  const component = readFileSync(new URL('../components/noah-hands.tsx', import.meta.url), 'utf8');
  const used = [...component.matchAll(/\bt\('([^']+)'/g)].map((m) => m[1]);
  const labels = [...component.matchAll(/: '([^']+)'/g)].map((m) => m[1]).filter((s) => /[ぁ-んァ-ン一-龥]/u.test(s));
  for (const text of [...used, ...labels, ...Object.values(NOAH_HAND_LEDGER).map((e) => e.label), NOAH_MANDATE_TEXT]) {
    assert.notEqual(noahTranslate('en', text), text, `not in the dictionary: ${text}`);
  }
});

void test('直し 1.4: 委任状は、同意した時の相手の一覧と future を固めて置く', async (t) => {
  const f = handsFixture(t);
  await api(f).post(agreeBody({ destinations: ['test-site', 'coconala-requests'], future: 'ask' }));
  const [row] = f.rows('noah_mandates');
  assert.equal(row.destinations, '["coconala-requests","test-site"]');
  assert.equal(row.future, 'ask');
});

void test('直し 1.2: 本番の形の本人 ID（`:` を含む）で、本人ごと・組ごとのブレーキを掛けて外せる。自動で掛かった物も外せる', async (t) => {
  const f = handsFixture(t);
  const op = api(f, { operator: true });
  const prod = 'sites-email-sha256:' + 'ab'.repeat(32);
  for (const scope of [`owner:${prod}`, `pair:${prod}:coconala-requests`, 'owner:local-preview:x1', `pair:local-preview:x1:test-site`]) {
    assert.equal((await op.post({ action: 'brake.set', scope, reason: '確かめ' })).status, 200, scope);
    assert.equal(f.count('noah_hand_brakes', 'scope = ? AND cleared_at IS NULL', scope), 1, scope);
    assert.equal((await op.post({ action: 'brake.clear', scope })).status, 200, scope);
    assert.equal(f.count('noah_hand_brakes', 'scope = ? AND cleared_at IS NULL', scope), 0, scope);
  }
  await f.handsStore.setBrake({ id: f.uuid(), scope: `pair:${prod}:coconala-requests`, reason: 'harm-streak', setBy: 'auto', now: NOW });
  assert.equal((await op.post({ action: 'brake.clear', scope: `pair:${prod}:coconala-requests` })).status, 200);
  assert.equal(f.count('noah_hand_brakes', 'cleared_at IS NULL'), 0);
  // 相手の部分に `:` や大文字は入らない（区切りが一意に決まる）。
  for (const scope of [`pair:${prod}:Bad`, `pair:${prod}:`, 'destination:a:b', 'owner:', 'owner:a b']) assert.equal((await op.post({ action: 'brake.set', scope, reason: 'x' })).status, 400, scope);
});

void test('直し 1.5: 手が頼んだ登録は、本人だけが、その仕事だけの鍵で開ける', async (t) => {
  const f = handsFixture(t);
  await f.entrust(); await f.agree();
  await f.round(['x', '@@noah', 'use: registration.start || {"destination":"test-site","level":"contact"}'].join('\n'));
  const [call] = f.rows('noah_hand_calls');
  assert.equal(call.state, 'sent');
  const keys = [];
  const registrationKey = async (owner, jobId) => { keys.push([owner, jobId]); return 'f'.repeat(64); };
  const mine = await api(f, { registrationKey }).post({ action: 'registration.open', callId: call.id });
  assert.equal(mine.status, 200);
  assert.deepEqual(await mine.json(), { jobId: call.id, providerId: 'test-site', key: 'f'.repeat(64), expiresAt: call.created_at + 86_400_000 });
  assert.deepEqual(keys, [[OWNER, call.id]]);
  // 別の本人・読む手の行・鍵の無い組み立ては、開けない。
  assert.equal((await api(f, { owner: OTHER, registrationKey }).post({ action: 'registration.open', callId: call.id })).status, 404);
  assert.equal((await api(f).post({ action: 'registration.open', callId: call.id })).status, 404);
  assert.equal((await api(f, { registrationKey }).post({ action: 'registration.open', callId: 'nope' })).status, 404);
  assert.equal(keys.length, 1);
});

void test('直し 1.3: 本人が登録先ごとに決めた事の読み方（値は読まない）', () => {
  const grant = (mode, digest = 'd1') => ({ target: 'registration:test-site', name: 'x', action: 'register', label: 'x', digest, mode });
  assert.equal(registrationOwnerSetting({ paused: false, grants: [] }, 'registration:test-site', 'd1'), 'none');
  assert.equal(registrationOwnerSetting({ paused: true, grants: [] }, 'registration:test-site', 'd1'), 'paused');
  assert.equal(registrationOwnerSetting({ paused: false, grants: [grant('allow')] }, 'registration:test-site', 'd1'), 'allow');
  assert.equal(registrationOwnerSetting({ paused: false, grants: [grant('confirm')] }, 'registration:test-site', 'd1'), 'confirm');
  assert.equal(registrationOwnerSetting({ paused: false, grants: [grant('allow', 'old')] }, 'registration:test-site', 'd1'), 'changed');
  assert.equal(registrationOwnerSetting({ paused: false, grants: [grant('allow'), grant('deny', 'old')] }, 'registration:test-site', 'd1'), 'deny');
  assert.equal(registrationOwnerSetting({ paused: false, grants: [{ ...grant('deny'), target: 'registration:other' }] }, 'registration:test-site', 'd1'), 'none');
});

void test('直し 1.3: 手の道は、登録の解決を「確かめ済み」にしないで呼ぶ（画面の道は今のまま）', async () => {
  const { registrationProfileResolver } = await import('../lib/noah-registration-profile.ts');
  const seen = [];
  const store = { authorize: async (...args) => { seen.push(args[4]); if (!args[4]) throw Object.assign(new Error('confirm'), { status: 409 }); }, load: async () => ({ profile: { revision: 1, fields: {}, documents: [], grants: [], paused: false, reuseEnabled: true, consents: [] } }) };
  const provider = { id: 'test-site', fields: [] };
  const request = async () => new Request('https://noah.test/', { headers: { [OWNER_SCOPE_HEADER]: await ownerScopeFor(OWNER) } });
  await registrationProfileResolver(store, async () => OWNER)(await request(), provider, undefined);
  await assert.rejects(registrationProfileResolver(store, async () => OWNER, false)(await request(), provider, undefined), /confirm/u);
  assert.deepEqual(seen, [true, false]);
});

void test('直し 1.10: NOAH_HANDS が閉じている時、自分用 Agent の入口は、手を持つ設計を保存しない（手の無い設計は今のまま）', async () => {
  const { createNoahPersonalAgentsApi } = await import('../lib/noah-personal-agents.ts');
  const plan = { name: '鳩', summary: '仕事を取ってくる', input: '募集', outcome: '応募', acceptance: '1 件', workload: 'plan', steps: [{ role: '選ぶ', output: '一覧', agentId: null }] };
  const touched = [];
  const call = async (handsOpen, body) => createNoahPersonalAgentsApi({
    authenticate: async () => OWNER, db: { prepare: () => { touched.push('db'); throw new Error('db'); } }, authorizeBuild: async () => {}, runtime: async () => { touched.push('runtime'); return Response.json({}); },
    ...(handsOpen === undefined ? {} : { handsOpen }),
  })(new Request(`${ORIGIN}/api/noah/personal-agents`, {
    method: 'POST', headers: { Origin: ORIGIN, 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: await ownerScopeFor(OWNER) },
    body: JSON.stringify({ id: '11111111-1111-4111-8111-111111111111', plan: body, confirm: true }),
  }));
  for (const open of [undefined, false]) {
    const closed = await call(open, { ...plan, hands: ['earn.sources.read'] });
    assert.equal(closed.status, 400);
    assert.deepEqual(touched, []);
  }
  // 手の無い設計と、開いている時の手を持つ設計は、門を越えて次へ進む（ここでは偽の D1 で止まる）。
  assert.notEqual((await call(false, plan)).status, 400);
  assert.notEqual((await call(true, { ...plan, hands: ['earn.sources.read'] })).status, 400);
  assert.ok(touched.includes('db'));
});

void test('直し 2-4: 手が頼んだ登録を開けるのは 24 時間以内だけ。登録の入口も、期限を過ぎた仕事は、仕事ごとの鍵でも読ませない', async (t) => {
  const f = handsFixture(t);
  await f.entrust(); await f.agree();
  await f.round(['x', '@@noah', 'use: registration.start || {"destination":"test-site","level":"contact"}'].join('\n'));
  const [call] = f.rows('noah_hand_calls');
  const registrationKey = async () => 'f'.repeat(64);
  assert.equal((await api(f, { registrationKey, now: call.created_at + 86_400_000 - 1 }).post({ action: 'registration.open', callId: call.id })).status, 200);
  assert.equal((await api(f, { registrationKey, now: call.created_at + 86_400_000 + 1 }).post({ action: 'registration.open', callId: call.id })).status, 404);
  // 鍵を前に受け取っていても、登録の入口は、仕事の期限（1 日）を過ぎた物を読ませない。
  const { DatabaseSync } = await import('node:sqlite');
  const { d1 } = await import('./fixtures/noah/sns.mjs');
  const { createNoahRegistrationApi } = await import('../lib/noah-registration.ts');
  const { sha256Hex } = await import('../lib/noah-connect-requirements.ts');
  const sql = new DatabaseSync(':memory:'); t.after(() => sql.close());
  sql.exec('CREATE TABLE work_jobs (id TEXT, user_id TEXT, payload TEXT, revision INTEGER, updated_at TEXT, PRIMARY KEY (user_id, id))');
  const key = 'f'.repeat(64), jobId = '00000000-0000-4000-8000-000000000777', at = NOW;
  const job = { id: jobId, templateId: 'noah-registration', revision: 0, noahRegistration: { providerId: 'gone', providerName: 'テスト登録先', providerOrigin: 'https://t.example', agentId: 'agent-x', state: 'needs_user', startedAt: at, lastCheckedAt: at, expiresAt: at + 86_400_000 } };
  sql.prepare('INSERT INTO work_jobs VALUES (?, ?, ?, 0, ?)').run(jobId, `noah-registration:${await sha256Hex(key)}`, JSON.stringify(job), new Date(at).toISOString());
  const read = (now) => createNoahRegistrationApi({ db: d1(sql).db, providers: [], token: 't'.repeat(40), now: () => now })(new Request(`${ORIGIN}/api/noah/registration?job=${jobId}`, { headers: { 'X-Noah-Registration-Key': key } }));
  assert.equal((await read(at + 1000)).status, 200);
  assert.equal((await read(at + 86_400_000)).status, 410);
});
