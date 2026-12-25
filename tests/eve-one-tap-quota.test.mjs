// 1 回押しで作る時の、本人ごとの上限（lib/eve-one-tap-quota.ts と、自分用 Agent の入口）。本物の表（drizzle 0028）を使う。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createNoahPersonalAgentsApi, PERSONAL_AGENT_CAP, PERSONAL_AGENT_FULL, personalAgents, personalWorkPrompt } from '../lib/noah-personal-agents.ts';
import { EVE_NEED_DAILY_BUILDS, EVE_NEED_PERSONAL_PER_DAY } from '../lib/eve-need-birth.ts';
import { EVE_ONE_TAP_BUSY, EVE_ONE_TAP_CROWDED, EVE_ONE_TAP_FULL, EVE_ONE_TAP_LEASE_SECONDS, EVE_ONE_TAP_SAME } from '../lib/eve-one-tap-quota.ts';
import { evePersonalBuildModel } from '../lib/eve-personal-build.ts';
import { ownerScopeFor } from '../lib/owner-intent.ts';
import { eveOneTapTrialInput } from '../lib/eve-one-tap.ts';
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
  return { f, builds, save, value: async n => (await personalAgents(f.db).get('owner-a', id(n))).noahAutomation.value, advance: ms => { time += ms; }, rows: () => f.sql.prepare('SELECT * FROM rockstar_account_rate_limits').all() };
}
void test('同じ設計の番号が 2 回来たら、今ある Agent を返す（2 つ作らず、数えない）', async t => {
  const w = world(t);
  const first = await w.save(1), second = await w.save(1);
  assert.equal(first.status, 200); assert.deepEqual(second, first);
  assert.equal(w.builds.length, 1); assert.deepEqual(w.rows().map(r => r.attempts), [1, 1]);
});
void test('1 日に自動で作れるのは、lib/eve-need-birth.ts の数まで。ほかの人と、自分で押して作る分は止めない。次の日にまた作れる', async t => {
  const w = world(t);
  for (let n = 1; n <= EVE_NEED_PERSONAL_PER_DAY; n++) assert.equal((await w.save(n)).status, 200);
  assert.deepEqual(await w.save(90), { status: 429, body: { error: EVE_ONE_TAP_FULL } });
  assert.equal(w.builds.length, EVE_NEED_PERSONAL_PER_DAY);
  assert.equal((await w.save(1)).status, 200, '今ある物は開ける');
  assert.equal((await w.save(91, { oneTap: undefined })).status, 200);
  assert.equal((await w.save(92, { owner: 'owner-b' })).status, 200);
  w.advance(86_400_000);
  assert.equal((await w.save(90)).status, 200);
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
void test('みんなで 1 日に作れる数も、同じ所の数で止める。止めた分は、その人の数に入れない', async t => {
  const w = world(t);
  for (let n = 1; n <= EVE_NEED_DAILY_BUILDS; n++) assert.equal((await w.save(n, { owner: 'owner-' + n })).status, 200);
  const before = w.rows().length;
  assert.deepEqual(await w.save(99, { owner: 'late' }), { status: 429, body: { error: EVE_ONE_TAP_CROWDED } });
  assert.equal(w.builds.length, EVE_NEED_DAILY_BUILDS); assert.equal(w.rows().length, before);
});
void test('同じ Agent を同時に 2 回押した時は、作っている途中だと言う。作るのは 1 回', async t => {
  let release; const gate = new Promise(resolve => { release = resolve; });
  const w = world(t, { build: async input => { await gate; return Response.json({ id: input.id, model: evePersonalBuildModel(input.plan), instructions: '期限を並べる。' }); } });
  const first = w.save(1); while (!w.builds.length) await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(await w.save(1), { status: 409, body: { error: EVE_ONE_TAP_SAME } });
  assert.deepEqual(await w.save(2), { status: 409, body: { error: EVE_ONE_TAP_BUSY } });
  release(); assert.equal((await first).status, 200); assert.equal(w.builds.length, 1);
});
void test('日の境目（日本時間 9 時）をまたいでも、同時に作れるのは 1 つ', async t => {
  let release; const gate = new Promise(resolve => { release = resolve; });
  const w = world(t, { build: async input => { if (input.id === id(1)) await gate; return Response.json({ id: input.id, model: evePersonalBuildModel(input.plan), instructions: '期限を並べる。' }); } });
  w.advance(21 * 3_600_000 - 1000);
  const slow = w.save(1); while (!w.builds.length) await new Promise(resolve => setImmediate(resolve));
  w.advance(2000);
  assert.deepEqual(await w.save(2), { status: 409, body: { error: EVE_ONE_TAP_BUSY } });
  release(); assert.equal((await slow).status, 200); assert.equal((await w.save(2)).status, 200);
});
void test('保存できる数が満ちた人には、外のモデルを呼ばずに断る', async t => {
  const w = world(t);
  for (let n = 1; n <= PERSONAL_AGENT_CAP; n++) assert.equal((await w.save(n, { oneTap: undefined })).status, 200);
  assert.deepEqual(await w.save(90), { status: 409, body: { error: PERSONAL_AGENT_FULL } });
  assert.equal(w.builds.length, PERSONAL_AGENT_CAP); assert.deepEqual(w.rows(), []);
  assert.equal((await w.save(1)).status, 200, '今ある物は開ける');
});
void test('通っていない物に印が付き、本人の仕事の記録にある結果が合格した時だけ、サーバーが印を替える', async t => {
  const w = world(t), job = n => id(700 + n);
  const work = (n, text, { agent = id(1), state = 'returned', owner = 'owner-a', prompt = eveOneTapTrialInput(plan) } = {}) => w.f.sql.prepare('INSERT INTO work_jobs(id,user_id,payload,revision,updated_at) VALUES(?,?,?,1,?)')
    .run(job(n), owner, JSON.stringify({ id: job(n), title: 't', revision: 1, noahRemote: { state, prompt, result: { text }, cloud: { personalAgentId: agent } } }), '2026-12-25');
  assert.equal((await w.save(1)).body.agent.trial, 'untested');
  assert.doesNotMatch(personalWorkPrompt(await w.value(1), '入力'), /untested/u, 'モデルへ渡す文には入れない');
  work(1, '申し訳ありませんが、作れません。'); work(2, '期限', { agent: id(2) }); work(3, '期限', { state: 'failed' }); work(4, '期限', { owner: 'owner-b' }); work(5, '期限は明日');
  // 設計案の入力例でない文で動かした回（本人が別の文で使った回）の結果では、替えない。
  work(6, '期限', { prompt: '次の語だけを書いてください。期限' }); work(7, '期限', { prompt: null });
  for (const n of [1, 2, 3, 4, 6, 7, 9]) assert.equal((await w.save(1, { trialJobId: job(n) })).status, 409, String(n));
  assert.equal((await w.value(1)).trial, 'untested');
  assert.equal((await w.save(1, { trialJobId: job(5) })).body.agent.trial, 'passed');
  assert.equal((await w.save(1)).body.agent.trial, 'passed', '後から戻らない');
  assert.equal((await w.save(3, { trialJobId: job(5) })).status, 404, '印を付ける求めでは、新しく作らない');
  assert.equal('trial' in (await w.save(4, { oneTap: undefined })).body.agent, false);
  assert.equal((await w.save(1, { oneTap: undefined, trialJobId: job(5) })).status, 400);
});
