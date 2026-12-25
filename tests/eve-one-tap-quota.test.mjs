// 1 回押しで作る時の、本人ごとの上限（lib/eve-one-tap-quota.ts と、自分用 Agent の入口）。本物の表（drizzle 0028）を使う。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createNoahPersonalAgentsApi } from '../lib/noah-personal-agents.ts';
import { EVE_ONE_TAP_BUSY, EVE_ONE_TAP_FULL, EVE_ONE_TAP_LEASE_SECONDS } from '../lib/eve-one-tap-quota.ts';
import { evePersonalBuildModel } from '../lib/eve-personal-build.ts';
import { ownerScopeFor } from '../lib/owner-intent.ts';
import { fixture } from './fixtures/noah/intake.mjs';

const origin = 'https://noah.test', id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const plan = { name: '秘密の計画', summary: '秘密の検索の言葉', input: 'メモ', outcome: '一覧', acceptance: '「期限」を含む', steps: [{ role: '並べる', output: '一覧', agentId: null }] };
const table = /CREATE TABLE IF NOT EXISTS `rockstar_account_rate_limits` \([^;]+\);/.exec(readFileSync(new URL('../drizzle/0028_rockstar_accounts.sql', import.meta.url), 'utf8'))[0];

function world(t, { oneTapOpen = true, build } = {}) {
  const f = fixture(t); f.sql.exec(table);
  const builds = []; let time = Date.UTC(2026, 11, 25, 3);
  const save = async (n, { owner = 'owner-a', ...fields } = {}) => {
    const api = createNoahPersonalAgentsApi({ db: f.db, oneTapOpen, now: () => time, authenticate: async () => owner, authorizeBuild: async () => {},
      runtime: async input => { builds.push(input); return build ? build(input) : Response.json({ id: input.id, model: evePersonalBuildModel(input.plan), instructions: '期限を並べる。' }); } });
    const response = await api(new Request(origin + '/api/noah/personal-agents', { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json', 'X-Rock-Owner-Scope': await ownerScopeFor(owner) }, body: JSON.stringify({ id: id(n), plan, confirm: true, oneTap: true, ...fields }) }));
    return { status: response.status, body: await response.json() };
  };
  return { f, builds, save, advance: ms => { time += ms; }, rows: () => f.sql.prepare('SELECT * FROM rockstar_account_rate_limits').all() };
}
void test('同じ設計の番号が 2 回来たら、今ある Agent を返す（2 つ作らず、数えない）', async t => {
  const w = world(t);
  const first = await w.save(1), second = await w.save(1);
  assert.equal(first.status, 200); assert.deepEqual(second, first);
  assert.equal(w.builds.length, 1); assert.deepEqual(w.rows().map(r => r.attempts), [1]);
});
void test('1 日に自動で作れるのは 5 つまで。ほかの人と、自分で押して作る分は止めない。次の日にまた作れる', async t => {
  const w = world(t);
  for (let n = 1; n <= 5; n++) assert.equal((await w.save(n)).status, 200);
  assert.deepEqual(await w.save(6), { status: 429, body: { error: EVE_ONE_TAP_FULL } });
  assert.equal(w.builds.length, 5);
  assert.equal((await w.save(1)).status, 200, '今ある物は開ける');
  assert.equal((await w.save(7, { oneTap: undefined })).status, 200);
  assert.equal((await w.save(8, { owner: 'owner-b' })).status, 200);
  w.advance(86_400_000);
  assert.equal((await w.save(6)).status, 200);
});
void test('1 人が同時に作れるのは 1 つ。止まった番の鍵は、期限の後に開く', async t => {
  let release; const gate = new Promise(resolve => { release = resolve; });
  const w = world(t, { build: async input => { if (input.id === id(1)) await gate; return Response.json({ id: input.id, model: evePersonalBuildModel(input.plan), instructions: '期限を並べる。' }); } });
  const slow = w.save(1);
  while (!w.builds.length) await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(await w.save(2), { status: 409, body: { error: EVE_ONE_TAP_BUSY } });
  assert.equal((await w.save(3, { owner: 'owner-b' })).status, 200);
  w.advance((EVE_ONE_TAP_LEASE_SECONDS + 1) * 1000);
  assert.equal((await w.save(2)).status, 200);
  release(); assert.equal((await slow).status, 200);
});
void test('作れなかった分は数えない。クラウドの枠の 429 はそのまま返す', async t => {
  const w = world(t, { build: () => Response.json({}, { status: 429 }) });
  for (let n = 1; n <= 7; n++) { const r = await w.save(n); assert.equal(r.status, 429); assert.notEqual(r.body.error, EVE_ONE_TAP_FULL); }
  assert.deepEqual(w.rows(), []);
});
void test('設定が閉じている時は oneTap を受け付けず、今の作り方は表に触らない', async t => {
  const w = world(t, { oneTapOpen: false });
  assert.equal((await w.save(1)).status, 400);
  assert.equal((await w.save(1, { oneTap: undefined })).status, 200);
  assert.deepEqual(w.rows(), []);
});
void test('上限の表にも、サーバーの記録（ログ）にも、言葉を書かない', async t => {
  const logged = [];
  for (const name of ['log', 'info', 'warn', 'error', 'debug']) t.mock.method(console, name, (...args) => logged.push(args));
  const w = world(t, { build: () => { throw Error('秘密の検索の言葉'); } });
  assert.equal((await w.save(1)).status, 503);
  const ok = world(t); await ok.save(1);
  assert.deepEqual(logged, []);
  assert.doesNotMatch(JSON.stringify([w.rows(), ok.rows()]), /秘密|owner-a/u);
});
