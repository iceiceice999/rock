// アカウントを作らずに、ブラウザだけで使っている人が、1 回押しで作る流れの新しい口 2 つを使えるか（W-eve-search-to-build-12・3）。
// 本人の確かめは、作り物にしない。本物の Cookie と、本物の許可の表（lib/noah-browser-session.ts）を通す。
// 記録 docs/precedents/rulings/eve-search-to-build.md の 8 章の 3・14 を確かめる。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { createNoahBrowserSessions, noahBrowserRequestAllowed } from '../lib/noah-browser-session.ts';
import { createEveTrialRetryApi, eveRetrialJobId } from '../lib/eve-trial-retry.ts';
import { createNoahMakeCandidatesApi } from '../lib/noah-make-candidates-api.ts';
import { NOAH_MAKE_ADOPT_PATH, NOAH_MAKE_READY_MIN_TYPES, NOAH_MAKE_TYPES_PATH } from '../lib/noah-make-candidates.ts';
import { EVE_RETRIAL_PATH } from '../lib/eve-trial-retry-run.ts';
import { personalAgents } from '../lib/noah-personal-agents.ts';
import { ownerScopeFor } from '../lib/owner-intent.ts';
import { fixture } from './fixtures/noah/intake.mjs';

const origin = 'https://avoado.si', id = '00000000-0000-4000-8000-000000000001';
const plan = { name: '期限一覧', summary: '請求書の期限をまとめる', input: 'メモ', outcome: '一覧', acceptance: '「期限」を含む。10行以内', steps: [{ role: '並べる', output: '一覧', agentId: null }] };
const table = /CREATE TABLE IF NOT EXISTS `rockstar_account_rate_limits` \([^;]+\);/.exec(readFileSync(new URL('../drizzle/0028_rockstar_accounts.sql', import.meta.url), 'utf8'))[0];
const sessions = createNoahBrowserSessions({ active: 'a', keys: { a: randomBytes(32).toString('hex') } });
const browser = async () => {
  const cookie = (await sessions.issue(new Request(origin + '/api/noah/session', { method: 'POST' }))).split(';')[0];
  const owner = await sessions.authenticate(new Request(origin + '/api/noah/personal-agents', { headers: { Cookie: cookie } }));
  return { cookie, owner, scope: await ownerScopeFor(owner) };
};
const press = (who, headers = {}) => new Request(origin + EVE_RETRIAL_PATH, { method: 'POST', headers: { Cookie: who.cookie, Origin: origin, 'Content-Type': 'application/json', 'X-Rock-Owner-Scope': who.scope, ...headers }, body: JSON.stringify({ id, confirm: true }) });

void test('受入 14: ブラウザだけの人も、自分の Agent を「もう一度試す」で始められる。ほかのブラウザ・ほかのサイト・Cookie の無い人は使えない', async t => {
  const f = fixture(t); f.sql.exec(table);
  const me = await browser(), other = await browser(), store = personalAgents(f.db);
  assert.match(me.owner, /^noah-browser:/u); assert.notEqual(me.owner, other.owner);
  await store.create(me.owner, store.record(id, { ...plan, trial: 'untested' }, plan.name), 32);
  const api = createEveTrialRetryApi({ db: f.db, open: true, authenticate: sessions.authenticate });
  const mine = await api(press(me)), body = await mine.json();
  assert.deepEqual([mine.status, body.state, body.jobId, body.ownerScope], [200, 'start', await eveRetrialJobId(me.owner, id, 0), me.scope]);
  assert.equal((await api(press(other))).status, 404, 'ほかのブラウザの人の Agent は、見つからない');
  assert.equal((await api(press(me, { 'X-Rock-Owner-Scope': other.scope }))).status, 409);
  assert.equal((await api(press({ ...me, cookie: '' }))).status, 401);
  assert.notEqual((await api(press(me, { Origin: 'https://evil.example' }))).status, 200);
  assert.equal((await store.get(me.owner, id)).noahAutomation.value.trial, 'untested');
});

void test('受入 3: ブラウザだけの人も、確かめた型の一覧を読める。Cookie の無い人は読めない', async () => {
  const me = await browser();
  const rows = Array.from({ length: NOAH_MAKE_READY_MIN_TYPES }, (_, n) => ({ id: 'type-' + n, name: '型 ' + n, keys: ['請求書'], href: '/noah/engineering?type=type-' + n, connections: [], jev: 'type-example-passed', partsUsable: true }));
  const api = createNoahMakeCandidatesApi({ open: true, cloud: true, authenticate: sessions.authenticate, shelf: async () => rows });
  const reply = await api(new Request(origin + NOAH_MAKE_TYPES_PATH, { headers: { Cookie: me.cookie } })), body = await reply.json();
  assert.deepEqual([reply.status, body.types.length, body.ownerScope], [200, NOAH_MAKE_READY_MIN_TYPES, me.scope]);
  assert.equal((await api(new Request(origin + NOAH_MAKE_TYPES_PATH))).status, 401);
});

void test('開けるのは、要る操作だけ（試す口は POST だけ・一覧は GET だけ・似た住所は閉じたまま）', () => {
  const allowed = (path, method) => noahBrowserRequestAllowed(new Request(origin + path, { method }));
  assert.equal(allowed(EVE_RETRIAL_PATH, 'POST'), true); assert.equal(allowed(NOAH_MAKE_TYPES_PATH, 'GET'), true);
  assert.equal(allowed(NOAH_MAKE_ADOPT_PATH, 'POST'), true);
  for (const method of ['GET', 'PUT', 'DELETE', 'PATCH']) {
    assert.equal(allowed(EVE_RETRIAL_PATH, method), false, method);
    assert.equal(allowed(NOAH_MAKE_ADOPT_PATH, method), false, method);
  }
  for (const method of ['POST', 'PUT', 'DELETE', 'PATCH']) assert.equal(allowed(NOAH_MAKE_TYPES_PATH, method), false, method);
  for (const path of [EVE_RETRIAL_PATH + '/x', NOAH_MAKE_TYPES_PATH + '/x', NOAH_MAKE_ADOPT_PATH + '/x', '/api/noah/personal-agents/publish']) for (const method of ['GET', 'POST']) assert.equal(allowed(path, method), false, path);
});
