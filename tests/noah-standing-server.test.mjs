// 続けて任せる Agent の組み立て（作業票 290・仕様書 3 章・6.4・6.5・9.3）。
// lib/noah-standing-server.ts を、cloudflare:workers・D1・通知を偽物に替えて読み込む。本物のクラウドへは送らない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadRouteFixture } from './helpers/load-route-fixture.mjs';
import { fixture } from './fixtures/noah/intake.mjs';
import { NOAH_CLOUD_PROFILES, NOAH_EVE_HERMES_PROJECT, noahCloudDigest } from '../lib/noah-cloud-contract.ts';
import { personalAgents, personalStandingPrompt } from '../lib/noah-personal-agents.ts';
import { noahBrowserRequestAllowed } from '../lib/noah-browser-session.ts';
import { ownerScopeFor } from '../lib/owner-intent.ts';
import { NOAH_STANDING_LABEL } from '../lib/noah-standing-contract.ts';

const lib = (name) => import(new URL(`../lib/${name}.ts`, import.meta.url).href);
const REAL = ['noah-agent-upload', 'noah-cloud-api', 'noah-cloud-contract', 'noah-first-earning', 'noah-personal-agents', 'noah-plan', 'noah-registration-after', 'noah-reviewer', 'noah-sns-accounts',
  'noah-standing-api', 'noah-standing-contract', 'noah-standing-engine', 'noah-standing-store', 'owner-intent'];
async function load({ env = {}, cloud = null, push = null, plan = null, planSource = null, touched = { n: 0 } } = {}) {
  const deps = new Map();
  for (const name of REAL) deps.set(`./${name}`, await lib(name));
  deps.set('cloudflare:workers', { env });
  deps.set('./fund-store', { requestUser: async () => 'owner-a', database: () => { touched.n += 1; throw new Error('D1'); } });
  deps.set('./noah-cloud-server', { noahCloudDependencies: () => { touched.n += 1; if (!cloud) throw new Error('no cloud'); return cloud; } });
  deps.set('./noah-push-server', { noahPushService: () => push ?? { notifyOwner: async () => false } });
  // 手（作業票 293）: NOAH_HANDS が閉じている時と同じく、本体には何も渡さない。
  deps.set('./noah-hands-server', { noahHandsRunner: () => undefined });
  // 1 日のまとめ: 送っていない時と同じ。
  deps.set('./noah-daily-digest-server', { noahDigestedSince: () => async () => false });
  // 有料の読み方（lib/noah-plan-server.ts の noahPlanSource）の偽物。plan が無い時は「読めない」（null を返す読み方）にする。
  deps.set('./noah-plan-server', { noahPlanSource: planSource ?? (() => plan ?? (async () => null)) });
  return loadRouteFixture(new URL('../lib/noah-standing-server.ts', import.meta.url), deps);
}

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const AGENT = '11111111-1111-4111-8111-111111111111', CONN = '33333333-3333-4333-8333-333333333333';
const distribution = NOAH_CLOUD_PROFILES.hermes.sha256, version = NOAH_CLOUD_PROFILES.hermes.version;
const entry = { cloudProfile: 'hermes', card: { id: NOAH_EVE_HERMES_PROJECT, feedbackId: NOAH_EVE_HERMES_PROJECT, href: 'https://github.com/NousResearch/hermes-agent', name: 'Hermes', sources: [] }, families: [] };
const plan = { name: '献立係', summary: '献立を考える', input: '材料', outcome: '献立', acceptance: '3品', steps: [{ role: '考える', output: '献立' }] };

/** 本物の createNoahCloudApi に渡す土台（クラウドの RPC だけ偽物）。 */
async function cloudWorld(t) {
  const f = fixture(t);
  const rpc = [], records = new Map();
  let startReply = null, connected = true;
  const base = {
    db: f.db, now: f.time, receiptKey: 'k'.repeat(40), freeRuntime: true, profiles: undefined,
    directory: async () => [entry], authorize: async () => {},
    runtime: async (input) => {
      rpc.push(input);
      if (input.action === 'status') return Response.json({ connection: connected ? { id: CONN, state: 'connected' } : null });
      if (input.action === 'start') {
        if (startReply) return Response.json(startReply.body, { status: startReply.status });
        records.set(input.jobId, { id: input.jobId, purpose: input.purpose, model: input.model, profile: input.profile, version, distribution, mode: 'run', state: 'running', calls: 0 });
        return Response.json(records.get(input.jobId));
      }
      if (input.action === 'job') return records.has(input.jobId) ? Response.json(records.get(input.jobId)) : Response.json({ error: 'not_found' }, { status: 404 });
      return Response.json({ error: 'invalid_action' }, { status: 400 });
    },
  };
  const store = personalAgents(f.db);
  await store.create('owner-a', store.record(AGENT, plan, plan.name), 32);
  return { f, base, rpc, records, reply: (status, body) => { startReply = { status, body }; }, disconnect: () => { connected = false; } };
}

void test('start の返事の読み方（仕様書 6.4 の表）。文は、今のクラウドの入口と実行器が返している物', async () => {
  const { standingStartOutcome: read } = await load();
  // 見分けに使う文が、今のコードに本当にある事を確かめる（文が変わったら、この試験が落ちる）。
  const sources = ['lib/noah-cloud-api.ts', 'lib/noah-first-earning.ts', 'services/noah-cloud-agents/worker.mjs'].map((p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')).join('\n');
  const texts = {
    busy: 'クラウドの利用枠が埋まっています。時間をおいて再試行してください。',
    allQuota: '今日の無料のクラウドの枠を使い切りました。', ownerQuota: '今日のあなたの無料のクラウドの枠を使い切りました。',
    trialDone: '初回利用を完了しました。', trialFree: '無料AI枠の上限です。', trialStop: 'この案件は停止中です。',
    trialReuse: 'この実行枠は再利用できません。', trialLate: 'この実行枠の受付期限を過ぎました。',
    reconnect: 'もう一度接続してください。', version: 'Agentの配布版が更新されました。画面を読み直してください。',
    wait: '前の依頼が終わるか、停止するまで待ってください。', missing: '自分のAgentが見つかりません。',
  };
  for (const [key, text] of Object.entries(texts)) assert.ok(sources.includes(text.replace(/。$/u, '')), key);
  const cases = [
    [202, { job: { state: 'running' } }, { kind: 'admitted', state: 'running' }],
    [202, { job: { state: 'returned', result: { text: '成果' } } }, { kind: 'admitted', state: 'returned', text: '成果' }],
    [200, { job: { state: 'failed', error: 'x' } }, { kind: 'admitted', state: 'failed', error: 'x' }],
    [202, {}, { kind: 'uncertain' }],
    // 同時に動かせる数がいっぱい（失敗ではない）と、ほかの 429 を分ける。
    [429, { error: texts.busy }, { kind: 'not-started', why: 'full' }],
    [429, { error: 'x' }, { kind: 'not-started', why: 'busy' }],
    // みんなの分の枠と、本人の枠を分ける（W-noah-standing-3）。
    [429, { error: texts.allQuota + '明日の9時に戻ります。' }, { kind: 'not-started', why: 'quota-all' }],
    [429, { error: texts.ownerQuota + '明日の9時に戻ります。' }, { kind: 'not-started', why: 'quota' }],
    [429, { error: texts.trialDone + '着金と次のプラン' }, { kind: 'attention', why: 'trial' }],
    [429, { error: texts.trialFree }, { kind: 'attention', why: 'trial' }],
    [429, { error: texts.trialStop }, { kind: 'attention', why: 'trial' }],
    [409, { error: texts.trialReuse }, { kind: 'attention', why: 'trial' }],
    [409, { error: texts.trialLate, trialNotStarted: true }, { kind: 'attention', why: 'trial' }],
    [409, { error: 'この操作は毎回の確認が必要です。', confirmationRequired: true }, { kind: 'attention', why: 'authorize' }],
    [403, { error: 'この操作は「任せない」に設定されています。' }, { kind: 'attention', why: 'authorize' }],
    [403, { error: 'このAgentは無料クラウドの対応準備中です。' }, { kind: 'attention', why: 'authorize' }],
    [409, { error: texts.reconnect }, { kind: 'attention', why: 'connection' }],
    [409, { error: texts.version }, { kind: 'attention', why: 'version' }],
    [409, { error: texts.wait }, { kind: 'not-started', why: 'busy' }],
    [404, { error: texts.missing }, { kind: 'attention', why: 'agent-missing' }],
    [400, { error: '依頼と接続を確認してください。' }, { kind: 'not-started', why: 'other' }],
    [409, { error: '同じ依頼IDの内容は変更できません。' }, { kind: 'uncertain' }],
    [404, { error: 'このAgentのクラウド実行は現在利用できません。' }, { kind: 'uncertain' }],
    [500, { error: 'x' }, { kind: 'uncertain' }],
    [502, null, { kind: 'uncertain' }],
    [503, { error: 'クラウドに接続できません。' }, { kind: 'uncertain' }],
  ];
  for (const [status, body, expected] of cases) assert.deepEqual({ ...read(status, body) }, expected, JSON.stringify([status, body]));
});

void test('クラウドの入口をサーバーの中から呼ぶ: body の prompt は決まった文だけ。記憶・出来事の文は仕事の記録に残らない', async (t) => {
  const w = await cloudWorld(t);
  const { standingCloudRuntime } = await load();
  const runtime = standingCloudRuntime(w.base);
  const inspected = await runtime.inspect('owner-a', AGENT);
  assert.deepEqual({ ...inspected }, { connectionId: CONN, connected: true, digest: await noahCloudDigest(JSON.stringify(NOAH_CLOUD_PROFILES.hermes)) });
  const context = JSON.stringify({ request: '秘密の依頼', wokenBy: [{ source: 'owner_message', text: '秘密の出来事' }], progress: [{ name: 'p', text: '秘密の記憶' }] });
  const runId = id(10);
  const outcome = await runtime.start('owner-a', { agentId: AGENT, runId, connectionId: CONN, label: NOAH_STANDING_LABEL, prompt: (saved) => personalStandingPrompt(saved, context) });
  assert.deepEqual({ ...outcome }, { kind: 'admitted', state: 'running' });
  const sent = w.rpc.find((r) => r.action === 'start');
  assert.equal(sent.prompt, personalStandingPrompt(plan, context), '実行器には、続けて任せた回の文が渡る');
  assert.equal(sent.personalAgentId, AGENT);
  assert.equal(sent.jobId, runId);
  const payload = w.f.sql.prepare('SELECT payload FROM work_jobs WHERE id = ?').get(runId).payload;
  const stored = JSON.parse(payload);
  assert.equal(stored.noahRemote.prompt, NOAH_STANDING_LABEL);
  assert.equal(stored.noahRemote.cloud.standing, true);
  for (const secret of ['秘密の依頼', '秘密の出来事', '秘密の記憶']) assert.ok(!payload.includes(secret), secret);
  // poll: GET（jobId 付き）と同じ道。無い仕事は null。
  assert.deepEqual({ ...await runtime.poll('owner-a', { agentId: AGENT, runId }) }, { state: 'running' });
  assert.equal(await runtime.poll('owner-a', { agentId: AGENT, runId: id(11) }), null);
  // 断られた時: 確かに始めていない物だけを not-started にする。
  w.reply(429, { error: '今日のあなたの無料のクラウドの枠を使い切りました。明日の9時に戻ります。' });
  assert.deepEqual({ ...await runtime.start('owner-a', { agentId: AGENT, runId: id(12), connectionId: CONN, label: NOAH_STANDING_LABEL, prompt: (saved) => personalStandingPrompt(saved, '{}') }) }, { kind: 'not-started', why: 'quota' });
  w.reply(409, { error: 'もう一度接続してください。' });
  assert.deepEqual({ ...await runtime.start('owner-a', { agentId: AGENT, runId: id(13), connectionId: CONN, label: NOAH_STANDING_LABEL, prompt: () => 'x' }) }, { kind: 'attention', why: 'connection' });
  // 本人の自分用 Agent でなければ agent-missing。
  assert.deepEqual({ ...await runtime.start('owner-b', { agentId: AGENT, runId: id(14), connectionId: CONN, label: NOAH_STANDING_LABEL, prompt: () => 'x' }) }, { kind: 'attention', why: 'agent-missing' });
  // 投げられた（時間切れなど）時は uncertain。
  const thrown = standingCloudRuntime({ ...w.base, runtime: async (input) => { if (input.action === 'start') throw new Error('timeout'); return w.base.runtime(input); } });
  assert.deepEqual({ ...await thrown.start('owner-a', { agentId: AGENT, runId: id(15), connectionId: CONN, label: NOAH_STANDING_LABEL, prompt: () => 'x' }) }, { kind: 'uncertain' });
  w.disconnect();
  assert.equal((await runtime.inspect('owner-a', AGENT)).connected, false);
});

void test('設定が閉じている時: GET は { open: false }、POST は 404、合図は { disabled: true }。D1 に触らない', async (t) => {
  const w = await cloudWorld(t);
  for (const env of [{}, { NOAH_STANDING: 'off', NOAH_STANDING_KEY: 'ef'.repeat(32) }, { NOAH_STANDING: 'on', NOAH_STANDING_KEY: 'short' }, { NOAH_STANDING: 'on' }]) {
    const touched = { n: 0 };
    const { noahStandingService } = await load({ env, cloud: w.base, touched });
    const service = noahStandingService();
    assert.deepEqual(await (await service.handle(new Request('https://avoado.si/api/noah/standing'))).json(), { open: false });
    assert.equal((await service.handle(new Request('https://avoado.si/api/noah/standing', { method: 'POST', body: '{}' }))).status, 404);
    assert.deepEqual({ ...await service.tick() }, { disabled: true });
    assert.deepEqual({ ...await service.enqueue({}) }, { accepted: false });
    assert.equal(touched.n, 0, JSON.stringify(env));
  }
  // 無料クラウドが使えない時も閉じている。
  const { noahStandingService } = await load({ env: { NOAH_STANDING: 'on', NOAH_STANDING_KEY: 'ef'.repeat(32) }, cloud: { ...w.base, freeRuntime: false } });
  assert.deepEqual({ ...await noahStandingService().tick() }, { disabled: true });
  // 組み立ての途中で投げても、例外を外に出さない。
  const broken = await load({ env: { NOAH_STANDING: 'on', NOAH_STANDING_KEY: 'ef'.repeat(32) }, cloud: null });
  assert.deepEqual({ ...await broken.noahStandingService().tick() }, { disabled: true });
});

void test('開いている時: 本人の入口と合図がつながる', async (t) => {
  const w = await cloudWorld(t);
  w.f.sql.exec(readFileSync(new URL('../drizzle/0083_noah_standing.sql', import.meta.url), 'utf8'));
  w.f.sql.exec(readFileSync(new URL('../drizzle/0115_noah_standing_turns.sql', import.meta.url), 'utf8'));
  w.f.sql.exec(readFileSync(new URL('../drizzle/0116_noah_standing_digest.sql', import.meta.url), 'utf8'));
  const { noahStandingService } = await load({ env: { NOAH_STANDING: 'on', NOAH_STANDING_KEY: 'ef'.repeat(32) }, cloud: w.base });
  const service = noahStandingService();
  const got = await (await service.handle(new Request('https://avoado.si/api/noah/standing'))).json();
  assert.equal(got.open, true);
  assert.equal(got.ownerScope, await ownerScopeFor('owner-a'));
  assert.deepEqual(got.agents, []);
  const tick = await service.tick();
  assert.deepEqual({ ...tick }, { timers: 0, started: 0, settled: 0, pushed: 0 });
});

void test('閉じても続く人: 運営（NOAH_REVIEWER_USER_IDS・NOAH_REVIEWER_OWNER_SCOPES）か有料。契約を読めない時は、偽にせず例外を通す', async () => {
  const scope = await ownerScopeFor('owner-p');
  const check = async (env, plan, owner) => (await load({ plan })).standingClosedRuns(env)(owner);
  assert.equal(await check({ NOAH_REVIEWER_USER_IDS: 'owner-r' }, null, 'owner-r'), true);
  assert.equal(await check({ NOAH_REVIEWER_OWNER_SCOPES: scope }, null, 'owner-p'), true);
  assert.equal(await check({}, null, 'owner-a'), false);
  assert.equal(await check({}, async () => true, 'owner-a'), true);
  assert.equal(await check({}, async () => false, 'owner-a'), false);
  assert.equal(await check({}, async () => null, 'owner-a'), false);
  // 「違う」と「分からない」を分ける。受けた側（エンジン）が、closed_ok を変えずに、その回は始めない（tests/noah-standing-engine.test.mjs の 48）。
  await assert.rejects(check({}, async () => { throw new Error('x'); }, 'owner-a'), /x/);
  assert.equal(await check({ NOAH_REVIEWER_USER_IDS: 'owner-r' }, async () => { throw new Error('x'); }, 'owner-r'), true);
  // 読み方を作る所の例外も同じ。本番の読み方には、受け取った config をそのまま渡す。
  const broken = (await load({ planSource: () => { throw new Error('env'); } })).standingClosedRuns({});
  await assert.rejects(broken('owner-a'), /env/);
  const seen = [];
  const config = { NOAH_TEIKIBIN: 'on' };
  assert.equal(await (await load({ planSource: (c) => { seen.push(c); return async (owner) => owner === 'owner-e'; } })).standingClosedRuns(config)('owner-e'), true);
  assert.deepEqual(seen, [config]);
});

void test('入口・合図・ブラウザの許す path・環境変数の例（仕様書 6.5）', () => {
  const route = readFileSync(new URL('../app/api/noah/standing/route.ts', import.meta.url), 'utf8');
  assert.match(route, /export const GET = \(request: Request\) => noahStandingService\(\)\.handle\(request\);/);
  assert.match(route, /export const POST = \(request: Request\) => noahStandingService\(\)\.handle\(request\);/);
  const tick = readFileSync(new URL('../app/api/noah/automation/tick/route.ts', import.meta.url), 'utf8');
  assert.match(tick, /const standing = await Promise\.resolve\(\)\.then\(\(\) => noahStandingService\(\)\.tick\(\)\)\.catch\(\(\) => null\);/);
  assert.match(tick, /\{ schedules, notifications, sns, xLikes, standing \}/);
  for (const line of [// 予定と通知の段も、落ちたら受け止める（W-noah-standing-4）。
    "const schedules = await Promise.resolve().then(() => noahScheduleService().tick()).catch(failed('schedules'));", "const notifications = await Promise.resolve().then(() => noahPushService().tick()).catch(failed('notifications'));",
    'const sns = await Promise.resolve().then(() => noahSnsService().tick()).catch(() => null);',
    'const xLikes = await Promise.resolve().then(() => noahXLikesService().tick()).catch(() => null);']) assert.ok(tick.includes(line), line);
  for (const method of ['GET', 'POST']) assert.equal(noahBrowserRequestAllowed(new Request('https://avoado.si/api/noah/standing', { method })), true, method);
  assert.equal(noahBrowserRequestAllowed(new Request('https://avoado.si/api/noah/standing', { method: 'DELETE' })), false);
  const example = readFileSync(new URL('../.env.example', import.meta.url), 'utf8');
  assert.match(example, /^NOAH_STANDING=$/m);
  assert.match(example, /^NOAH_STANDING_KEY=$/m);
  const server = readFileSync(new URL('../lib/noah-standing-server.ts', import.meta.url), 'utf8');
  assert.deepEqual([...new Set(server.match(/config\.NOAH_[A-Z_]+/g))].sort(), ['config.NOAH_REVIEWER_OWNER_SCOPES', 'config.NOAH_REVIEWER_USER_IDS', 'config.NOAH_STANDING', 'config.NOAH_STANDING_KEY']);
});
