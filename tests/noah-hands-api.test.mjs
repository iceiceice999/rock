// 手の入口（/api/noah/hands）と、この作業票でつなぐ実行する役（作業票 293 の 3.6・3.7）。
// 実在の売り場・登録先へは送らない（公開の募集は、保存した HTML を返す偽物。登録の入口は偽物）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { handsFixture, OWNER, OTHER, AGENT, PLAN, PLAN_H, NOW } from './fixtures/noah/hands.mjs';
import { createNoahHandsApi } from '../lib/noah-hands-api.ts';
import { createNoahHandsStore } from '../lib/noah-hands-store.ts';
import { createRegistrationExecutor, createSourcesReadExecutor, registrationDestinationLevel } from '../lib/noah-hands-executors.ts';
import { NOAH_MANDATE_TEXT_VERSION } from '../lib/noah-hands.ts';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from '../lib/owner-intent.ts';

const ORIGIN = 'https://noah.test';
function api(f, { open = true, owner = OWNER, operator = false, rule } = {}) {
  const agents = new Map([[`${OWNER}:${AGENT}`, PLAN_H], [`${OTHER}:${AGENT}`, PLAN]]);
  const handle = createNoahHandsApi({
    open, authenticate: async () => owner, store: createNoahHandsStore({ db: f.db }),
    agents: { async get(o, id) { const plan = agents.get(`${o}:${id}`); return plan ? { plan } : null; } },
    destinations: () => [{ id: 'test-site', level: 'contact' }], isOperator: async () => operator, rule, now: () => NOW, uuid: f.uuid,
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
  action: 'mandate.agree', agentId: AGENT, hands: ['earn.sources.read', 'earn.proposal.send'], level: 'contact', destinations: 'verified',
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
    [{ level: 'everything' }, 400], [{ mode: 'yolo' }, 400], [{ agentId: '22222222-2222-4222-8222-222222222222' }, 404], [{ extra: 1 }, 400],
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
    fields: [{ key: 'name', label: '氏名', type: 'text', profileField: 'name', required: true, maxLength: 80 }, { key: 'doc', label: '書類', type: 'file', profileField: 'identityDocument', required: true, maxLength: 200 }],
  };
  assert.equal(registrationDestinationLevel(provider), 'document');
  assert.equal(registrationDestinationLevel({ ...provider, fields: [{ key: 'pw', label: 'pw', type: 'password', required: true, maxLength: 10 }] }), null);
  assert.equal(registrationDestinationLevel({ ...provider, fields: [{ key: 'free', label: 'free', type: 'text', required: true, maxLength: 10 }] }), null);
  assert.equal(createRegistrationExecutor({ providers: [provider], start: null, profile: async () => ({ revision: 1, documentIds: [] }) }), undefined);
  const sent = [];
  const ex = createRegistrationExecutor({ providers: [provider], start: async (owner, body) => { sent.push({ owner, body }); return { status: 202, body: { job: { state: 'running' } } }; }, profile: async () => ({ revision: 7, documentIds: ['doc-new', 'doc-old'] }) });
  const ctx = { ownerId: OWNER, agentId: AGENT, callId: '00000000-0000-4000-8000-000000000123', destination: 'test-site', level: 'document', now: NOW, today: '2026-12-13' };
  const out = await ex(ctx, { destination: 'test-site', level: 'document' });
  assert.equal(out.state, 'sent');
  assert.deepEqual(sent[0].body, {
    action: 'start', id: ctx.callId, providerId: 'test-site', agentId: 'agent-x', revision: 2, termsVersion: '2026-12-01', values: {}, consent: true, termsAccepted: true,
    profile: { revision: 7, fields: ['name', 'doc'], documentId: 'doc-new' },
  });
  const failing = createRegistrationExecutor({ providers: [provider], start: async () => ({ status: 409, body: { error: 'x' } }), profile: async () => ({ revision: 1, documentIds: ['d'] }) });
  assert.equal((await failing(ctx, { destination: 'test-site', level: 'document' })).state, 'failed');
  const lost = createRegistrationExecutor({ providers: [provider], start: async () => { throw new Error('net'); }, profile: async () => ({ revision: 1, documentIds: ['d'] }) });
  assert.equal((await lost(ctx, { destination: 'test-site', level: 'document' })).state, 'unknown');
  const noDoc = createRegistrationExecutor({ providers: [provider], start: async () => ({ status: 202, body: {} }), profile: async () => ({ revision: 1, documentIds: [] }) });
  assert.equal((await noDoc(ctx, { destination: 'test-site', level: 'document' })).state, 'failed');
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
