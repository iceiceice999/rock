// 持ち主が、自分の Agent の名義と成績を 1 つの JSON で受け取る口（W-company-role-5・R-company-role-04 の守り 1）。
// 本物の表（drizzle 0028・0072・0103）と、本物の入口（lib/noah-personal-agents.ts）・画面の部品で確かめる。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { eveAgentRecordsPort } from '../lib/eve-agent-records.ts';
import { createNoahPersonalAgentsApi, personalAgents } from '../lib/noah-personal-agents.ts';
import { NOAH_ENGINEERING_EVE_MESSAGES } from '../lib/noah-i18n-engineering-eve.ts';
import * as cloud from '../lib/noah-cloud-contract.ts';
import * as engineering from '../lib/noah-engineering.ts';
import * as intent from '../lib/owner-intent.ts';
import { fixture } from './fixtures/noah/intake.mjs';
import { screen } from './fixtures/noah/screen.mjs';

const { ownerScopeFor, OWNER_SCOPE_HEADER } = intent;
const origin = 'https://noah.test', DAY = 86_400_000, T0 = Date.UTC(2026, 11, 25, 3);
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const sqlFile = name => readFileSync(new URL(`../drizzle/${name}.sql`, import.meta.url), 'utf8');
const accountLimits = /CREATE TABLE IF NOT EXISTS `rockstar_account_rate_limits` \([^;]+\);/.exec(sqlFile('0028_rockstar_accounts'))[0];
const titlesTable = /CREATE TABLE IF NOT EXISTS noah_akira_titles \([^;]+\);/.exec(sqlFile('0072_noah_akira_market'))[0];
const OPEN = { EVE_BUILD_RESULTS: 'on' };
const design = name => ({ name, summary: '秘密の用途', input: '秘密の依頼の文', outcome: '一覧', acceptance: '秘密の合格条件', steps: [{ role: '並べる', output: '一覧', agentId: null }] });

async function world(t, env = OPEN) {
  const f = fixture(t); f.sql.exec(accountLimits); f.sql.exec(titlesTable); f.sql.exec(sqlFile('0103_eve_build_results'));
  const sent = []; t.mock.method(globalThis, 'fetch', async (...args) => { sent.push(args); throw Error('外への通信'); });
  let time = T0, serial = 0;
  const agent = async (owner, n, name) => { const store = personalAgents(f.db); assert.ok(await store.create(owner, store.record(id(n), design(name), name), 32)); };
  const title = (n, owner, { at = T0 - DAY, cause = 'first', realm = 'test' } = {}) => f.sql.prepare('INSERT INTO noah_akira_titles VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(`title-${++serial}`, realm, `personal:${id(n)}`, owner, cause, cause === 'trade' ? 'secret-trade' : null, at, 'secret-recorder', at);
  const result = (n, model, passed = 1) => f.sql.prepare('INSERT INTO eve_build_results VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(id(n), `personal:${id(n)}`, 'plan', model, 'cloud', passed, 1200, 3400, T0 - DAY);
  await agent('owner-a', 1, 'A の表'); await agent('owner-a', 2, 'A の別の表'); await agent('owner-b', 3, 'B の表');
  title(1, 'owner-a'); title(2, 'owner-a'); title(3, 'owner-b');
  result(1, 'model-a1'); result(2, 'model-a2', 0); result(3, 'model-b');
  const call = async (query, { owner = 'owner-a', scope, settings = env } = {}) => {
    const api = createNoahPersonalAgentsApi({ db: f.db, authenticate: async () => { if (!owner) throw Error('UNAUTHORIZED'); return owner; },
      authorizeBuild: async () => assert.fail(), runtime: async () => assert.fail(), records: eveAgentRecordsPort(settings, f.db, () => time) });
    const header = scope === undefined ? await ownerScopeFor(owner ?? 'owner-a') : scope;
    const response = await api(new Request(`${origin}/api/noah/personal-agents?${query}`, { headers: header ? { [OWNER_SCOPE_HEADER]: header } : {} }));
    return { status: response.status, body: await response.json(), cache: response.headers.get('cache-control') };
  };
  return { f, sent, call, title, get: (n, options) => call(`id=${id(n)}&records=1`, options), advance: ms => { time += ms; },
    counts: () => f.sql.prepare('SELECT attempts FROM rockstar_account_rate_limits').all().map(row => row.attempts) };
}

void test('持ち主は、自分の Agent の名義と成績だけを受け取る。ほかの人と、ほかの Agent の行は入らない', async t => {
  const w = await world(t), got = await w.get(1);
  assert.equal(got.status, 200); assert.match(got.cache, /no-store/);
  assert.deepEqual(got.body.records, {
    schema: 'eve-agent-records/1', exportedAt: '2026-12-25T03:00:00.000Z', agentRef: `personal:${id(1)}`, name: 'A の表',
    titles: [{ cause: 'first', effectiveAt: '2026-12-24T03:00:00.000Z' }],
    results: [{ stepRef: 'plan', modelRef: 'model-a1', place: 'cloud', costMilliYen: 1200, durationMs: 3400, passed: true, recordedAt: '2026-12-24T03:00:00.000Z' }],
  });
  assert.equal((await w.get(2)).body.records.results[0].passed, false, '落ちた成績も隠さない');
  // 人の番号・依頼の文・ほかの人の物を、返事のどこにも書かない。
  for (const secret of ['owner-a', 'owner-b', 'model-a2', 'model-b', '秘密', 'secret-']) assert.ok(!JSON.stringify(got.body).includes(secret), secret);
  assert.equal(w.sent.length, 0);
});

void test('持ち主でない人・本人確認の無い人・本人の印が合わない求めは断られ、1 行も返らず、数えない', async t => {
  const w = await world(t);
  for (const [status, reply] of [
    [404, await w.get(3)], [404, await w.get(1, { owner: 'owner-b' })], [404, await w.call('id=x&records=1')], [404, await w.get(99)],
    [401, await w.get(1, { owner: null })],
    [409, await w.get(1, { scope: null })], [409, await w.get(1, { scope: await ownerScopeFor('owner-b') })],
  ]) {
    assert.equal(reply.status, status);
    assert.deepEqual(Object.keys(reply.body), ['error']);
    assert.ok(!JSON.stringify(reply.body).includes('model-'));
  }
  assert.deepEqual(w.counts(), []); assert.equal(w.sent.length, 0);
});

void test('名義がほかの人へ移った後は断る。戻って来たら、自分の名義の行だけを渡す。試験用と本物の名義を混ぜない', async t => {
  const w = await world(t);
  w.title(1, 'owner-b', { at: T0 - 2000, cause: 'trade' });
  const lost = await w.get(1);
  assert.equal(lost.status, 403); assert.deepEqual(Object.keys(lost.body), ['error']); assert.deepEqual(w.counts(), []);
  w.title(1, 'owner-a', { at: T0 - 1000, cause: 'trade' });
  w.title(1, 'owner-b', { at: T0 - 500, cause: 'claim', realm: 'live' });
  const back = await w.get(1);
  assert.equal(back.status, 200);
  assert.deepEqual(back.body.records.titles, [{ cause: 'first', effectiveAt: '2026-12-24T03:00:00.000Z' }, { cause: 'trade', effectiveAt: '2026-12-25T02:59:59.000Z' }]);
  assert.ok(!JSON.stringify(back.body).includes('secret-trade'));
});

void test('1 人 1 日 10 回まで。Agent を替えても同時に押しても 11 回目は断る。ほかの人は止めず、次の日にまた受け取れる', async t => {
  const w = await world(t);
  const replies = await Promise.all(Array.from({ length: 13 }, (_, n) => w.get(1 + n % 2)));
  assert.equal(replies.filter(r => r.status === 200).length, 10);
  const over = replies.filter(r => r.status !== 200);
  assert.ok(over.every(r => r.status === 429 && !('records' in r.body)));
  assert.equal((await w.call(`id=${id(1)}`)).status, 200, '詳細を開くのは止めない');
  assert.equal((await w.get(3, { owner: 'owner-b' })).status, 200);
  w.advance(DAY);
  assert.equal((await w.get(1)).status, 200);
  assert.ok(!JSON.stringify(w.f.sql.prepare('SELECT * FROM rockstar_account_rate_limits').all()).includes('owner-a'), '回数表に人の番号を書かない');
});

void test('設定が閉じている間は動かず、2 つの台帳も回数表も読まない。詳細にも印を出さない', async t => {
  for (const settings of [{}, { EVE_BUILD_RESULTS: '' }, { EVE_BUILD_RESULTS: 'off' }, { EVE_BUILD_RESULTS: 'true' }, { NOAH_AKIRA: 'on' }]) {
    const w = await world(t, settings); w.f.queries.length = 0;
    const reply = await w.get(1);
    assert.equal(reply.status, 404); assert.deepEqual(Object.keys(reply.body), ['error']);
    assert.equal('records' in (await w.call(`id=${id(1)}`)).body, false);
    assert.ok(w.f.queries.every(q => !/noah_akira_titles|eve_build_results|rate_limits/u.test(q)));
    t.mock.restoreAll();
  }
  const w = await world(t);
  assert.equal((await w.call(`id=${id(1)}`)).body.records, true);
});

void test('回数を確かめられない時は、記録を渡さない', async t => {
  const w = await world(t); w.f.sql.exec('DROP TABLE rockstar_account_rate_limits');
  const reply = await w.get(1);
  assert.equal(reply.status, 503); assert.deepEqual(Object.keys(reply.body), ['error']);
});

void test('画面: 口が開いている時だけ押す所が 1 つ出る。押すと JSON を 1 つ受け取り、断られた時は理由を出す', async t => {
  const scope = await ownerScopeFor('owner-a'), LABEL = 'この Agent の名義と成績を受け取る（JSON）';
  const none = { default: () => null }, records = { schema: 'eve-agent-records/1', titles: [], results: [] };
  const blobs = []; t.mock.method(URL, 'createObjectURL', blob => { blobs.push(blob); return 'blob:test'; }); t.mock.method(URL, 'revokeObjectURL', () => {});
  const mount = async (open, reply, locale = 'ja') => {
    const links = [];
    const ui = screen({ locale, document: { createElement: () => { const link = { click() { links.push({ href: link.href, download: link.download }); } }; return link; } },
      modules: { '@/lib/noah-cloud-contract': cloud, '@/lib/owner-intent': intent, '@/lib/noah-engineering': engineering, './noah-ready-detail': none, './noah-app-icon': none,
        './noah-art-motion': { NoahPinMotion: () => null }, './noah-appearance': { useNoahAppearance: () => 'dark' }, './noah-adult': { NoahAdultGate: () => null, useNoahAdultAllowed: () => false },
        './noah-agent-feedback': none, './noah-character-line': none, './noah-detail-pending': none, './noah-cloud-agent': none },
      fetch: ({ url }) => url.includes('records=1') ? reply : { body: { ownerScope: scope, agent: { id: id(1), ...design('A の表') }, ...(open ? { records: true } : {}) } } });
    const page = ui.mount('components/noah-personal-agents.tsx', { id: id(1) }); await page.flush();
    return { ui, page, links, asked: () => ui.calls.filter(call => call.url.includes('records=1')) };
  };
  const closed = await mount(false);
  assert.equal(closed.page.find('button', LABEL).length, 0);

  const ok = await mount(true, { body: { ownerScope: scope, records } });
  assert.equal(ok.page.find('button', LABEL).length, 1); assert.equal(ok.asked().length, 0, '押すまで受け取らない');
  await ok.page.press(ok.page.find('button', LABEL)[0]); await ok.page.flush();
  assert.equal(ok.asked().length, 1); assert.equal(ok.asked()[0].method, 'GET'); assert.equal(ok.asked()[0].headers[OWNER_SCOPE_HEADER], scope);
  assert.deepEqual(ok.links, [{ href: 'blob:test', download: `agent-records-${id(1)}.json` }]);
  assert.deepEqual(JSON.parse(await blobs[0].text()), records);

  const full = '今日の受け取りの回数に達しました。日本時間の 9 時を過ぎたら、また受け取れます。';
  const refused = await mount(true, { status: 429, body: { error: full } }, 'en');
  await refused.page.press(refused.page.find('button', NOAH_ENGINEERING_EVE_MESSAGES[LABEL][0])[0]); await refused.page.flush();
  assert.match(refused.page.text(), /reached today's download limit/); assert.equal(refused.links.length, 0);

  const other = await mount(true, { body: { ownerScope: await ownerScopeFor('owner-b'), records } });
  await other.page.press(other.page.find('button', LABEL)[0]); await other.page.flush();
  assert.equal(other.links.length, 0, '別の人の返事は保存しない'); assert.equal(blobs.length, 1);

  const css = readFileSync(new URL('../components/noah-project-detail.module.css', import.meta.url), 'utf8');
  assert.match(css, /\.page button\{[^}]*min-height:44px/u);
});
