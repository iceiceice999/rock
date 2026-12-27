// 「稼ぎたい」は、続けて任せる Agent を 1 つ作って起こす（W-eve-earn-phrase-3）の、口と決まり。
// 置き場と本体を通す試験（1 人 1 つ・同時・千人・止まり方）は tests/noah-standing-engine.test.mjs の 50〜59。ここは、読む口の返事・動かす操作の門・目的の形・止まる所。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createEveEarnAgent, eveEarnAgentId, eveEarnGoal, eveEarnPreflight, EVE_EARN_DESIGN, EVE_EARN_SEND_ID } from '../lib/eve-earn-agent.ts';
import { createEveEarnAction, createEveEarnApi } from '../lib/eve-earn-api.ts';
import { eveEarnPlan, eveEarnStop, EVE_EARN_NEEDS, EVE_EARN_PICKS } from '../lib/eve-earn-plan.ts';
import { goalRequest, goalStanding } from '../lib/eve-goal-contract.ts';
import { NOAH_ACCOUNTS } from '../lib/noah-business.ts';
import { noahBrowserRequestAllowed } from '../lib/noah-browser-session.ts';
import { NOAH_BROWSER_DAILY, noahQuotaWindow } from '../lib/noah-browser-quota.ts';
import { noahTranslate } from '../lib/noah-i18n.ts';
import { emptyNoahProfile, PROFILE_CONSENT_VERSION } from '../lib/noah-profile-contract.ts';
import { createNoahStandingApi } from '../lib/noah-standing-api.ts';
import { NOAH_STANDING_LIMITS } from '../lib/noah-standing-contract.ts';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from '../lib/owner-intent.ts';
import { NOAH_CLOUD_PROFILES, NOAH_EVE_HERMES_PROJECT } from '../lib/noah-cloud-contract.ts';
import { personalAgents } from '../lib/noah-personal-agents.ts';
import { fixture } from './fixtures/noah/intake.mjs';
import { standingFixture, OWNER, OTHER, CONN, DIGEST } from './fixtures/noah/standing.mjs';
import { loadRouteFixture } from './helpers/load-route-fixture.mjs';

const NOW = Date.UTC(2026, 11, 25, 3);
const MONEY = /[0-9０-９][0-9０-９,，]*\s*(?:円|万)|[¥￥$€]|月収|年収|必ず|絶対|稼げます|儲か/u;
const SECRET = { skills: '記事作成', email: 'himitsu@example.test', phone: '09011112222', address: 'ひみつ町 1-2-3', bankName: 'ひみつ銀行', bankBranch: 'ひみつ支店', bankType: '普通', bankNumber: '7654321', bankHolder: 'ヒミツハナコ' };
const profile = (patch = {}) => ({ ...emptyNoahProfile(), fields: SECRET, reuseEnabled: true, consents: [{ version: PROFILE_CONSENT_VERSION, at: 1, action: 'save', fields: [], documents: [] }], ...patch });
/** 呼ばれた事だけを覚える、偽の「稼ぐ」の Agent。 */
function fakeAgent({ ready = true, result = 'started', broken = false } = {}) {
  const calls = [];
  return {
    calls,
    ready: async () => { if (ready === 'throw') throw Error('D1'); return ready; },
    start: async (owner, send, reopen) => { calls.push({ op: reopen ? 'resume' : 'start', owner, send }); return result; },
    switchTo: async (owner, send) => { calls.push({ op: 'switch', owner, send }); return 'switched'; },
    view: async (owner, ownerScope) => { if (broken) throw Error('D1'); return { run: null, earn: { ownerScope, state: 'none', reason: null, target: null, begun: false, stops: [] } }; },
  };
}
const deps = (patch = {}) => ({ setting: 'on', authenticate: async () => 'user-1', operator: async () => false, profile: async () => profile(), accounts: async () => [], now: () => NOW, ...patch });
const read = async (patch = {}, query = '') => { const response = await createEveEarnApi(deps(patch))(new Request(`https://avoado.si/api/eve/earn${query}`)); return { status: response.status, text: await response.text() }; };

await test('読む口: 設定が閉じている時・印の列が無い時・運転を読めない時・本人を確かめられない時は、今までの返事と 1 文字も変わらない', async () => {
  const before = await read();
  assert.equal(before.status, 200);
  assert.deepEqual(Object.keys(JSON.parse(before.text)), ['open', 'plan', 'run']);
  // 印の列が無い（migration を当てる前）・続けて任せる仕組みが閉じている・読めない。
  for (const agent of [null, undefined, fakeAgent({ ready: false }), fakeAgent({ ready: 'throw' }), fakeAgent({ broken: true })]) {
    assert.deepEqual(await read({ agent }), before);
    assert.deepEqual(await read({ agent }, '?pick=video'), await read({}, '?pick=video'));
  }
  // 設定が閉じている。「稼ぐ」の Agent を、読みにも行かない。
  for (const setting of [undefined, '', '  ', 'off', 'operator']) {
    const agent = fakeAgent();
    agent.ready = async () => { throw Error('読んではいけない'); };
    assert.deepEqual(await read({ setting, agent }), { status: 200, text: '{"open":false}' });
  }
  // 本人を確かめられない時は、運転の様子を付けない。
  const guest = { authenticate: async () => { throw Error('UNAUTHORIZED'); } };
  assert.deepEqual(await read({ ...guest, agent: fakeAgent() }), await read(guest));
  // つなげる時だけ、様子が付く。登録情報の中身は入らない。
  const open = await read({ agent: fakeAgent() });
  const body = JSON.parse(open.text);
  assert.deepEqual(Object.keys(body), ['open', 'plan', 'run', 'earn']);
  assert.deepEqual(body.earn, { ownerScope: await ownerScopeFor('user-1'), state: 'none', reason: null, target: null, begun: false, stops: [] });
  assert.deepEqual(body.plan, JSON.parse(before.text).plan);
  for (const secret of Object.values(SECRET).filter((value) => value !== '普通')) assert.equal(open.text.includes(secret), false, secret);
  // この口に POST は無い（今までと同じ）。ブラウザの本人が送れるのは、続けて任せる口だけ。
  const posted = await createEveEarnApi(deps({ agent: fakeAgent() }))(new Request('https://avoado.si/api/eve/earn', { method: 'POST', body: '{}' }));
  assert.equal(posted.status, 405);
  assert.equal(noahBrowserRequestAllowed(new Request('https://avoado.si/api/eve/earn', { method: 'POST' })), false);
  assert.equal(noahBrowserRequestAllowed(new Request('https://avoado.si/api/noah/standing', { method: 'POST' })), true);
  assert.match(readFileSync(new URL('../app/api/eve/earn/route.ts', import.meta.url), 'utf8'), /^import \{ eveEarnRequest \} from '@\/lib\/eve-earn-server';\n\nexport const GET = \(request: Request\) => eveEarnRequest\(request\);\n$/u);
});

await test('動かす操作: 開いていない人・つなげない時・形の合わない求めでは、何も呼ばずに null。本人の登録情報の中身は渡さない', async () => {
  const run = async (body, patch = {}, owner = 'user-1') => { const agent = patch.agent === undefined ? fakeAgent() : patch.agent; return { result: await createEveEarnAction(deps({ ...patch, agent }))(owner, body), agent }; };
  const good = { op: 'start', sendId: 'day:2026-12-25', timeZone: 'Asia/Tokyo' };
  for (const patch of [{ setting: '' }, { setting: undefined }, { setting: 'operator' }, { setting: 'owner-v1:someone-else' }, { agent: null }, { agent: fakeAgent({ ready: false }) }, { agent: fakeAgent({ ready: 'throw' }) }]) {
    const { result, agent } = await run(good, patch);
    assert.equal(result, null, JSON.stringify(patch.setting));
    assert.deepEqual(agent?.calls ?? [], []);
  }
  assert.equal((await run(good, {}, '')).result, null, '本人がいない時は、作らない・起こさない');
  for (const body of [{}, { ...good, op: 'enable' }, { ...good, op: undefined }, { ...good, sendId: undefined }, { ...good, sendId: '' }, { ...good, sendId: 'a b' }, { ...good, sendId: 'x'.repeat(81) }, { ...good, sendId: 5 },
    { ...good, pick: 'cooking' }, { ...good, timeZone: 9 }, { ...good, optionId: 'digital:ebook:note' }, { ...good, revision: 3 }, { ...good, op: 'resume', revision: 0 }, { ...good, op: 'resume', revision: '3' }, { ...good, op: 'switch' }, { ...good, op: 'switch', optionId: '' }, { ...good, op: 'switch', optionId: 'x'.repeat(121) }]) {
    const { result, agent } = await run(body);
    assert.equal(result, null, JSON.stringify(body));
    assert.deepEqual(agent.calls, []);
  }
  for (const id of ['day:2026-12-25', 'say:m0', 'say:00000000-0000-4000-8000-000000000001']) assert.ok(EVE_EARN_SEND_ID.test(id));
  // 運営の人だけに開けた時は、運営の人だけ。
  assert.equal((await run(good, { setting: 'operator', operator: async (owner) => owner === 'boss' }, 'boss')).result, 'started');
  // 通った求め: 本人・番号・「ある・無い」だけが渡る。
  const started = await run({ ...good, pick: 'video' });
  assert.equal(started.result, 'started');
  const [call] = started.agent.calls;
  assert.deepEqual([call.op, call.owner, call.send.sendId, call.send.timeZone], ['start', 'user-1', 'day:2026-12-25', 'Asia/Tokyo']);
  assert.deepEqual(call.send.facts, { reuse: 'ok', has: { email: true, phone: true, address: true, bank: true, identity: false }, roles: ['writing'], accounts: [] });
  assert.deepEqual(call.send.plan, eveEarnPlan(call.send.facts, 'video'));
  for (const secret of Object.values(SECRET).filter((value) => value !== '普通')) assert.equal(JSON.stringify(call.send).includes(secret), false, secret);
  assert.equal((await run({ ...good, op: 'resume' })).agent.calls[0].op, 'resume');
  assert.equal((await run({ ...good, op: 'resume', revision: 7 })).agent.calls[0].send.revision, 7);
  const swapped = await run({ ...good, op: 'switch', optionId: 'gig:writing:coconala' });
  assert.deepEqual([swapped.result, swapped.agent.calls[0].op, swapped.agent.calls[0].send.optionId], ['switched', 'switch', 'gig:writing:coconala']);
  // 登録情報の利用を止めた人: 止めた事（stopped）だけが渡る。「ある・無い」も渡さない。
  const halted = await run(good, { profile: async () => profile({ reuseEnabled: false }) });
  assert.deepEqual(halted.agent.calls[0].send.facts, { reuse: 'stopped', has: { email: false, phone: false, address: false, bank: false, identity: false }, roles: [], accounts: [] });
});

await test('続けて任せる口の操作 earn: 渡さない時・null の時は、知らない操作と同じ返事。本人は、口が確かめた物だけ。Agent の番号は受け取らない', async (t) => {
  const f = standingFixture(t);
  const ORIGIN = 'https://noah.test', url = `${ORIGIN}/api/noah/standing`;
  let owner = OWNER;
  const api = (earn) => createNoahStandingApi({
    open: true, store: f.store, engine: f.engine, cipher: f.cipher, now: f.time, uuid: f.uuid, authenticate: async () => owner,
    agents: { get: async () => null }, inspect: async () => ({ connectionId: CONN, connected: true, digest: DIGEST }), authorize: async () => {}, closedRuns: async () => false,
    ...(earn ? { earn } : {}),
  });
  const post = async (handler, body, headers = {}) => {
    const response = await handler(new Request(url, { method: 'POST', headers: { Origin: ORIGIN, 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: await ownerScopeFor(owner), ...headers }, body: JSON.stringify(body) }));
    return { status: response.status, body: await response.json() };
  };
  const body = { action: 'earn', op: 'start', sendId: 'day:2026-12-13', timeZone: 'Asia/Tokyo' };
  const unknown = await post(api(), { action: 'nope' });
  assert.deepEqual(unknown, { status: 400, body: { error: '操作を確認してください。' } });
  assert.deepEqual(await post(api(), body), unknown, '渡さない時（今まで）と同じ返事');
  assert.deepEqual(await post(api(async () => null), body), unknown, 'その人に閉じている時も同じ返事');
  const seen = [];
  const open = api(async (who, sent) => { seen.push({ who, sent }); return 'started'; });
  const done = await post(open, body);
  assert.equal(done.status, 200);
  assert.deepEqual(done.body.result, { earn: 'started' });
  assert.deepEqual(seen, [{ who: OWNER, sent: body }]);
  // Agent の番号・本人の番号を、求めから受け取らない（ほかの人の Agent に、出来事を入れられない）。
  for (const extra of [{ agentId: '11111111-1111-4111-8111-111111111111' }, { ownerId: OTHER }, { owner: OTHER }, { personalAgentId: 'x' }]) assert.equal((await post(open, { ...body, ...extra })).status, 400, JSON.stringify(extra));
  // 同じ Noah から・本人の印・JSON、の確かめは、ほかの操作と同じ。
  assert.equal((await post(open, body, { Origin: 'https://evil.test' })).status, 403);
  assert.equal((await post(open, body, { [OWNER_SCOPE_HEADER]: await ownerScopeFor(OTHER) })).status, 409);
  assert.equal((await post(open, body, { 'Content-Type': 'text/plain' })).status, 415);
  assert.equal(seen.length, 1);
  owner = OTHER;
  await post(open, body);
  assert.equal(seen[1].who, OTHER);
  // 開いていない時（NOAH_STANDING が閉）は、今までと同じ 404。
  const closed = createNoahStandingApi({ open: false, store: f.store, engine: null, cipher: null, agents: null, inspect: null, authorize: null, closedRuns: null, authenticate: async () => owner, earn: async () => 'started' });
  assert.equal((await post(closed, body)).status, 404);
});

await test('目的の形: どの稼ぎ方でも作れる。きっかけは new。金額・約束の文が無い。1 日の数は、今ある上限', () => {
  const roles = ['web', 'code', 'writing', 'slides', 'design', 'video', 'translation'];
  const seen = new Set();
  for (const accounts of [[], ['coconala'], NOAH_ACCOUNTS.map((account) => account.id)]) for (const bits of [0, 31, 15, 16, 3]) for (const role of [null, ...roles]) for (const pick of [null, ...EVE_EARN_PICKS.map((item) => item.id)]) {
    const has = Object.fromEntries(EVE_EARN_NEEDS.map((need, index) => [need, Boolean(bits & (1 << index))]));
    for (const option of eveEarnPlan({ reuse: 'ok', has, roles: role ? [role] : [], accounts }, pick).options) {
      const stops = eveEarnStop(option.id, accounts);
      // 受入 13: どの稼ぎ方にも、止まる所と理由がある。
      assert.ok(stops.length > 0, option.id);
      for (const stop of stops) assert.ok(['yours', 'gap', 'outside'].includes(stop.why) && stop.text, option.id);
      const goal = eveEarnGoal(option, stops, NOW), standing = goalStanding(goal, 'Asia/Tokyo');
      assert.deepEqual([goal.trigger.kind, goal.dailyRuns, goal.end.until, goal.end.runs], ['new', NOAH_STANDING_LIMITS.dailyRunsMax, null, null]);
      assert.deepEqual([standing.trigger, standing.everyMs, standing.untilAt], ['new', 86_400_000, null]);
      assert.ok(standing.firstAt >= NOW + NOAH_STANDING_LIMITS.firstAtMinMs && standing.firstAt <= NOW + NOAH_STANDING_LIMITS.firstAtMaxMs);
      assert.ok(standing.request.length <= NOAH_STANDING_LIMITS.requestChars);
      assert.equal(standing.request, goalRequest(goal));
      assert.ok(standing.request.includes(`「${option.what} × ${option.where}」`));
      assert.doesNotMatch(standing.request, MONEY);
      seen.add(option.id);
      // 止まる所の言葉は、全部 5 つの言葉に訳がある（日本語の字がある言葉だけを見る。売り場の名前の英字は、そのまま）。
      for (const stop of stops) for (const word of [stop.text, stop.place]) if (word && /[ぁ-んァ-ヶ一-龠]/u.test(word)) for (const locale of ['en', 'zh-CN', 'ko', 'es', 'ar']) assert.notEqual(noahTranslate(locale, word), word, `${locale}: ${word}`);
    }
  }
  assert.ok(seen.size >= 10, String(seen.size));
  // 知らない番号・替わった売り場の組では、止まる所を作り話にしない。
  assert.deepEqual(eveEarnStop('gig:nothing:nowhere', []), []);
  // 長い名前でも、形の決まり（1 行 400 字・全部で 2,000 字）に入る。文字の途中で切らない。
  const long = eveEarnGoal({ what: '🙂'.repeat(300), where: 'あ'.repeat(300), steps: Array.from({ length: 30 }, (_value, index) => `工程 ${index} ${'長い'.repeat(20)}`) }, [{ text: 'と'.repeat(500), why: 'gap' }], NOW);
  assert.ok(goalRequest(long).length <= NOAH_STANDING_LIMITS.requestChars);
  assert.doesNotMatch(goalRequest(long), /[\uD800-\uDBFF](?![\uDC00-\uDFFF])/u);
  // 設計の文と、画面に出ない言葉にも、金額・約束が無い。
  assert.doesNotMatch(JSON.stringify(EVE_EARN_DESIGN), MONEY);
});

await test('本人ごとの番号: 同じ人は同じ 1 つ。違う人は違う。自分用 Agent は、同じ番号で 1 回だけ作る', async () => {
  const ids = await Promise.all(['user-1', 'user-1', 'user-2', 'User-1'].map(eveEarnAgentId));
  assert.equal(ids[0], ids[1]);
  assert.equal(new Set(ids).size, 3);
  for (const id of ids) assert.match(id, /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/u);
  // 保存の上限で作れない時は full。印の行は作らない。
  let enabled = 0;
  const agent = createEveEarnAgent({
    store: { purposeReady: async () => true, earnAgent: async () => null, countEntrusted: async () => 0, seat: async () => true, ownerSchedule: async () => null, enableEarnAgent: async () => { enabled += 1; return 'enabled'; } },
    engine: {}, cipher: {}, now: () => NOW, uuid: () => 'x',
    records: { get: async () => null, create: async () => null },
    inspect: async () => { throw Error('読んではいけない'); }, connect: async () => {}, authorize: async () => {},
  });
  const facts = { reuse: 'ok', has: Object.fromEntries(EVE_EARN_NEEDS.map((need) => [need, false])), roles: [], accounts: [] };
  assert.equal(await agent.start('user-1', { sendId: 'say:1', timeZone: 'Mars/Base', facts, plan: eveEarnPlan(facts) }, false), 'full');
  assert.equal(enabled, 0);
});

// ---------------- 本物のつなぎを通す（lib/noah-standing-server.ts と lib/eve-earn-server.ts。クラウドの RPC・登録情報の置き場・cloudflare:workers だけ偽物） ----------------
const lib = (name) => import(new URL(`../lib/${name}.ts`, import.meta.url).href);
async function wired(t, { setting = 'on', purpose = true, button = false } = {}) {
  const f = fixture(t);
  for (const name of ['0083_noah_standing', '0115_noah_standing_turns', '0116_noah_standing_digest']) f.sql.exec(readFileSync(new URL(`../drizzle/${name}.sql`, import.meta.url), 'utf8'));
  if (purpose) for (const statement of readFileSync(new URL('../drizzle/0142_noah_standing_purpose.sql', import.meta.url), 'utf8').split('--> statement-breakpoint')) f.sql.exec(statement);
  const distribution = NOAH_CLOUD_PROFILES.hermes.sha256, version = NOAH_CLOUD_PROFILES.hermes.version;
  const entry = { cloudProfile: 'hermes', card: { id: NOAH_EVE_HERMES_PROJECT, feedbackId: NOAH_EVE_HERMES_PROJECT, href: 'https://github.com/NousResearch/hermes-agent', name: 'Hermes', sources: [] }, families: [] };
  // クラウドの偽物。つなぐと「用意中」になり、2 回聞かれた後に「接続済み」になる（本物と同じ順。用意には、少し時間がかかる）。
  const rpc = [], connections = new Map(), jobs = new Map();
  const cloud = {
    db: f.db, now: () => Date.now(), receiptKey: 'k'.repeat(40), freeRuntime: true, profiles: undefined, directory: async () => [entry], authorize: async () => {},
    runtime: async (input) => {
      rpc.push(input);
      const connection = connections.get(input.project) ?? null;
      if (input.action === 'status') {
        if (connection?.state === 'preparing' && (connection.waits -= 1) <= 0) connection.state = 'connected';
        return Response.json({ connection: connection && { id: connection.id, state: connection.state } });
      }
      if (input.action === 'connect') { if (!connection) connections.set(input.project, { id: input.id, state: 'preparing', waits: 2 }); return Response.json({ connection: { id: connections.get(input.project).id, state: connections.get(input.project).state } }, { status: 202 }); }
      if (input.action === 'start') { jobs.set(input.jobId, { id: input.jobId, purpose: input.purpose, model: input.model, profile: input.profile, version, distribution, mode: 'run', state: 'running', calls: 0 }); return Response.json(jobs.get(input.jobId)); }
      if (input.action === 'job') return jobs.has(input.jobId) ? Response.json(jobs.get(input.jobId)) : Response.json({ error: 'not_found' }, { status: 404 });
      return Response.json({ error: 'invalid_action' }, { status: 400 });
    },
  };
  const world = { owner: 'owner-a', person: profile() };
  // owner-a と owner-b は、運営の人（閉じても続く。人数の上限の外）。
  const env = { NOAH_STANDING: 'on', NOAH_STANDING_KEY: 'ef'.repeat(32), EVE_EARN_PHRASE: setting, NOAH_REVIEWER_USER_IDS: 'owner-a,owner-b' };
  const requestUser = async () => world.owner;
  const standingDeps = new Map();
  for (const name of ['noah-agent-upload', 'noah-cloud-api', 'noah-cloud-contract', 'noah-first-earning', 'noah-personal-agents', 'noah-plan', 'noah-registration-after', 'noah-reviewer', 'noah-sns-accounts', 'noah-standing-api', 'noah-standing-contract', 'noah-standing-engine', 'noah-standing-store', 'owner-intent']) standingDeps.set(`./${name}`, await lib(name));
  standingDeps.set('cloudflare:workers', { env });
  standingDeps.set('./fund-store', { requestUser, database: () => f.db });
  standingDeps.set('./noah-cloud-server', { noahCloudDependencies: () => cloud });
  standingDeps.set('./noah-push-server', { noahPushService: () => ({ notifyOwner: async () => false }) });
  standingDeps.set('./noah-hands-server', { noahHandsRunner: () => undefined });
  standingDeps.set('./noah-daily-digest-server', { noahDigestedSince: () => async () => false }); // 1 日のまとめ: 送っていない時と同じ。
  standingDeps.set('./noah-plan-server', { noahPlanSource: () => async () => null });
  const standing = loadRouteFixture(new URL('../lib/noah-standing-server.ts', import.meta.url), standingDeps);
  const earnDeps = new Map([
    ['cloudflare:workers', { env }], ['./eve-earn-agent', await lib('eve-earn-agent')], ['./eve-earn-api', await lib('eve-earn-api')], ['./noah-agent-upload', await lib('noah-agent-upload')], ['./noah-browser-quota', await lib('noah-browser-quota')],
    ['./noah-personal-agents', await lib('noah-personal-agents')], ['./fund-store', { requestUser, database: () => f.db }], ['./noah-create-server', { noahCreateRunForEarn: async () => null }],
    ['./noah-operator', { noahIsOperator: async () => false }], ['./noah-profile-server', { noahProfileStore: () => ({ load: async () => { if (world.broken) throw Error('R2'); return { profile: world.person }; } }) }],
    ['./noah-sns-store', { createNoahSnsStore: () => ({ listAccounts: async () => [] }) }], ['./noah-standing-server', standing],
  ]);
  if (button) {
    for (const name of ['0147_eve_earn_consents', '0148_noah_standing_blueprint_runs']) {
      f.sql.exec(readFileSync(new URL(`../drizzle/${name}.sql`, import.meta.url), 'utf8'));
    }
    env.EVE_EARN_BUTTON = await ownerScopeFor(world.owner);
    env.EVE_EARN_ENGINE = 'operator';
    for (const name of ['eve-earn-engine', 'eve-earn-store', 'eve-earn-button-flow', 'eve-earn-button', 'eve-earn-parts', 'eve-earn-selection', 'eve-earn-public-read', 'noah-standing-contract']) {
      earnDeps.set(`./${name}`, await lib(name));
    }
    earnDeps.set('./noah-operator', { noahIsOperator: async (who) => who === 'owner-a' });
    earnDeps.set('./noah-registration-runtime-server', { noahRegistrationRuntime: () => ({ providers: [] }) });
    earnDeps.set('./eve-earn-mandate-server', { eveButtonMandate: () => ({ open: async () => true, agree: () => assert.fail('非 gig の委任状') }) });
  }
  const earn = loadRouteFixture(new URL('../lib/eve-earn-server.ts', import.meta.url), earnDeps);
  // 続けて任せるつなぎは、「稼ぎたい」のつなぎを、要る時にだけ読み込む。
  standingDeps.set('./eve-earn-server', earn);
  const post = async (body) => {
    const response = await standing.noahStandingService().handle(new Request('https://avoado.si/api/noah/standing', { method: 'POST', headers: { Origin: 'https://avoado.si', 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: await ownerScopeFor(world.owner) }, body: JSON.stringify(body) }));
    return { status: response.status, body: await response.json() };
  };
  const get = async () => { const response = await earn.eveEarnRequest(new Request('https://avoado.si/api/eve/earn')); return { status: response.status, text: await response.text() }; };
  const earnRows = (owner = world.owner) => f.sql.prepare("SELECT * FROM noah_standing_agents WHERE owner_id = ? AND purpose = 'earn'").all(owner);
  return { f, world, env, rpc, jobs, standing, earn, post, get, earnRows };
}
const START = { action: 'earn', op: 'start', sendId: 'say:m1', timeZone: 'Asia/Tokyo' };

await test('本物のつなぎ: 送ると、自分用 Agent を 1 つ作り、クラウドへつなぎ、「稼ぐ」の印で続けて任せ、実行が 1 つ始まる。外へ送る手は無い', async (t) => {
  const w = await wired(t);
  const before = JSON.parse((await w.get()).text);
  assert.deepEqual(before.earn, { ownerScope: await ownerScopeFor('owner-a'), state: 'none', reason: null, target: null, begun: false, stops: [] });
  // 1 回目: 動かす場所を用意している。印の行は、まだ作らない。
  const first = await w.post(START);
  assert.deepEqual([first.status, first.body.result], [200, { earn: 'connecting' }]);
  assert.equal(w.earnRows().length, 0);
  const id = await eveEarnAgentId('owner-a');
  const record = await personalAgents(w.f.db).get('owner-a', id);
  assert.deepEqual(record.noahAutomation.value, EVE_EARN_DESIGN);
  assert.equal(record.title, EVE_EARN_DESIGN.name);
  // 2 回目（同じ番号）: 接続ができたので、作って起こす。
  const second = await w.post(START);
  assert.deepEqual([second.status, second.body.result], [200, { earn: 'started' }]);
  assert.equal(w.earnRows().length, 1);
  assert.deepEqual([w.earnRows()[0].agent_id, w.earnRows()[0].state, w.earnRows()[0].daily_runs], [id, 'on', NOAH_STANDING_LIMITS.dailyRunsMax]);
  assert.equal(w.rpc.filter((call) => call.action === 'connect').length, 1, 'つなぐ求めは 1 回');
  const starts = w.rpc.filter((call) => call.action === 'start');
  assert.equal(starts.length, 1, '運転が 1 つ始まる');
  assert.equal(starts[0].personalAgentId, id);
  assert.match(starts[0].prompt, /The only permission is to return text\./u);
  assert.ok(starts[0].prompt.includes(`「${before.plan.options[0].what} × ${before.plan.options[0].where}」`));
  assert.ok(starts[0].prompt.includes('稼ぎたい'));
  for (const secret of Object.values(SECRET).filter((value) => value !== '普通')) assert.equal(starts[0].prompt.includes(secret), false, secret);
  // 続けて任せる口の様子にも、同じ 1 つが出る（別の運転は無い）。
  assert.deepEqual(second.body.agents.map((agent) => [agent.agentId, agent.name, agent.state, agent.running]), [[id, '稼ぐ Agent', 'on', true]]);
  // 読む口: 本当に動いている記録がある時だけ、running と「始めた」が出る。
  const seen = JSON.parse((await w.get()).text);
  assert.deepEqual([seen.run.state, seen.earn.state, seen.earn.target, seen.earn.begun], ['running', 'on', before.plan.options[0].id, true]);
  assert.ok(seen.earn.stops.length > 0);
  // 3 回・同時に 2 回送っても、同じ 1 つ。出来事は 1 行。
  assert.deepEqual((await Promise.all([w.post(START), w.post(START), w.post(START)])).map((reply) => reply.body.result.earn), ['same', 'same', 'same'], '同じ番号は、もう受け取っている');
  assert.equal(w.earnRows().length, 1);
  assert.equal(Number(w.f.sql.prepare('SELECT count(*) AS n FROM noah_standing_events').get().n), 1);
  assert.equal(w.rpc.filter((call) => call.action === 'start').length, 1);
  assert.equal((await personalAgents(w.f.db).list('owner-a')).length, 1);
  // ほかの本人は、自分の 1 つ。中身は別。
  w.world.owner = 'owner-b';
  await w.post(START);
  assert.equal((await w.post(START)).body.result.earn, 'started');
  assert.equal(w.earnRows('owner-b').length, 1);
  assert.notEqual(w.earnRows('owner-b')[0].agent_id, id);
  assert.equal(w.earnRows('owner-a').length, 1);
});

await test('本物のつなぎ: 登録情報の利用を止めた人の「稼ぐ」の Agent は、端末を閉じている間の合図でも始まらない', async (t) => {
  const w = await wired(t);
  await w.post(START); await w.post(START);
  const id = await eveEarnAgentId('owner-a');
  // 1 回目の実行が終わり（失敗で終わった事にする）、次の出来事が待っている。
  const [job] = [...w.jobs.values()];
  w.jobs.set(job.id, { ...job, state: 'failed', error: 'x' });
  await w.standing.noahStandingService().tick();
  assert.equal(w.earnRows()[0].running_run_id, null);
  w.world.person = profile({ reuseEnabled: false });
  assert.equal((await w.standing.noahStandingService().enqueue({ ownerId: 'owner-a', agentId: id, source: 'owner_message', eventKey: 'now:again', payload: { at: Date.now() } })).accepted, true);
  await w.standing.noahStandingService().tick();
  assert.deepEqual([w.earnRows()[0].state, w.earnRows()[0].reason], ['attention', 'authorize']);
  assert.equal(w.rpc.filter((call) => call.action === 'start').length, 1, '止めた後に始まった実行 0');
  // 送っても、起こさない。
  assert.equal((await w.post({ ...START, sendId: 'say:m2' })).body.result.earn, 'consent');
  assert.equal(w.earnRows()[0].state, 'attention');
});

await test('本物のつなぎ: 設定が閉じている時・印の列が無い時は、読む口の返事が今までと同じで、送っても何も起きない', async (t) => {
  const plain = async (w) => { const { status, text } = await w.get(); return { status, keys: Object.keys(JSON.parse(text)) }; };
  // 印の列が無い（migration を当てる前）。
  const bare = await wired(t, { purpose: false });
  assert.deepEqual(await plain(bare), { status: 200, keys: ['open', 'plan', 'run'] });
  assert.deepEqual(await bare.post(START), { status: 400, body: { error: '操作を確認してください。' } });
  assert.deepEqual(await bare.post({ action: 'nope' }), { status: 400, body: { error: '操作を確認してください。' } });
  assert.equal(Number(bare.f.sql.prepare('SELECT count(*) AS n FROM noah_standing_agents').get().n), 0);
  assert.equal((await personalAgents(bare.f.db).list('owner-a')).length, 0, '自分用 Agent も作らない');
  assert.equal(bare.rpc.length, 0, 'クラウドへも行かない');
  // 設定 EVE_EARN_PHRASE が閉じている・その人に開いていない。
  for (const setting of ['', 'operator', 'owner-v1:someone-else']) {
    const closed = await wired(t, { setting });
    assert.deepEqual(await closed.get(), { status: 200, text: '{"open":false}' });
    assert.deepEqual(await closed.post(START), { status: 400, body: { error: '操作を確認してください。' } });
    assert.equal(Number(closed.f.sql.prepare('SELECT count(*) AS n FROM noah_standing_agents').get().n), 0);
    assert.equal(closed.rpc.length, 0);
  }
});


/** 「稼ぐ」の Agent の 1 回目が終わり、次の出来事が待っている所。 */
async function waiting(t) {
  const w = await wired(t), service = () => w.standing.noahStandingService();
  await w.post(START); await w.post(START);
  const [job] = [...w.jobs.values()];
  w.jobs.set(job.id, { ...job, state: 'failed', error: 'x' });
  await service().tick();
  const id = await eveEarnAgentId('owner-a');
  assert.equal((await service().enqueue({ ownerId: 'owner-a', agentId: id, source: 'owner_message', eventKey: 'now:again', payload: { at: Date.now() } })).accepted, true);
  const event = () => ({ ...w.f.sql.prepare("SELECT status, attempts, not_before FROM noah_standing_events WHERE event_key = 'now:again'").get() });
  return { ...w, tick: () => service().tick(), event, starts: () => w.rpc.filter((call) => call.action === 'start').length };
}
await test('本物のつなぎ: 始める前の確かめが読めない時は、今回は始めない。失敗にも、確かめの要る物にも数えず、読めたら続く', async (t) => {
  const w = await waiting(t), streak = w.earnRows()[0].fail_streak;
  w.world.broken = true;
  for (let i = 0; i < 5; i += 1) assert.equal((await w.tick()).started, 0);
  assert.ok(w.event().not_before > Date.now(), '待ちの列の先頭に居続けない（ほかの Agent の番を使わない）');
  assert.equal(w.starts(), 1, '読めない間に始まった実行 0');
  assert.deepEqual([w.earnRows()[0].state, w.earnRows()[0].fail_streak, w.event().status, w.event().attempts], ['on', streak, 'pending', 0]);
  assert.equal(Number(w.f.sql.prepare("SELECT count(*) AS n FROM noah_standing_messages WHERE code LIKE 'attention%'").get().n), 0);
  w.world.broken = false;
  w.f.sql.exec('UPDATE noah_standing_events SET not_before = 0');
  await w.tick();
  assert.equal(w.starts(), 2, '待たせた後の合図で、やり直す');
});

await test('登録情報の再利用を確かめられないという答えも、確認が取れるまで待つ', async () => {
  const preflight = eveEarnPreflight({ reuse: async owner => ({ known: 'ok', revoked: 'stopped', unresolved: 'unknown' })[owner] });
  assert.deepEqual(await Promise.all(['known', 'revoked', 'unresolved'].map(ownerId => preflight({ ownerId }))), [null, 'authorize', 'later']);
});

await test('本物のつなぎ: 「稼ぐ」の印が読めない時は、決まった番号の Agent だけを始めない。ほかの Agent は、今のまま始まる', async (t) => {
  const w = await waiting(t), other = '44444444-4444-4444-8444-444444444444';
  // 同じ人の、ふつうの Agent（自分の依頼）を 1 つ足す。
  const records = personalAgents(w.f.db);
  await records.create('owner-a', records.record(other, EVE_EARN_DESIGN, 'ふつうの Agent'), 32);
  const connect = await w.standing.noahStandingService().parts.runtime.connect('owner-a', other, other);
  assert.ok(connect.status < 300);
  let seen; for (let i = 0; i < 4; i += 1) seen = await w.standing.noahStandingService().parts.runtime.inspect('owner-a', other);
  assert.equal(seen.connected, true);
  await w.standing.noahStandingService().parts.store.enableAgent({ ownerId: 'owner-a', agentId: other, connectionId: seen.connectionId, profileDigest: seen.digest, agentRevision: 1, timeZone: 'UTC', dailyRuns: 4, now: Date.now() });
  await w.standing.noahStandingService().enqueue({ ownerId: 'owner-a', agentId: other, source: 'owner_message', eventKey: 'now:other', payload: { at: Date.now() } });
  const prepare = w.f.db.prepare.bind(w.f.db);
  w.f.db.prepare = (query) => { if (query.includes("purpose = 'earn' OR")) throw Error('D1 timeout'); return prepare(query); };
  await w.tick(); await w.tick();
  w.f.db.prepare = prepare;
  assert.equal(w.event().status, 'pending', '「稼ぐ」の Agent は、始めない');
  assert.equal(w.earnRows()[0].state, 'on');
  assert.equal(w.f.sql.prepare("SELECT status FROM noah_standing_events WHERE event_key = 'now:other'").get().status, 'claimed', 'ほかの Agent は、始まる');
  assert.equal(w.starts(), 2);
});

await test('本物のつなぎ: 設定 EVE_EARN_PHRASE を後から閉じると、もうある「稼ぐ」の Agent の新しい回も始まらない。開けると続く', async (t) => {
  const w = await waiting(t);
  for (const setting of ['', 'operator', undefined]) {
    w.env.EVE_EARN_PHRASE = setting;
    w.f.sql.exec('UPDATE noah_standing_events SET not_before = 0');
    assert.equal((await w.tick()).started, 0);
    assert.deepEqual([w.starts(), w.earnRows()[0].state, w.event().status], [1, 'on', 'pending']);
    assert.ok(w.event().not_before > Date.now(), '待ちの列の先頭に居続けない（ほかの Agent の番を使わない）');
  }
  w.env.EVE_EARN_PHRASE = 'on';
  w.f.sql.exec('UPDATE noah_standing_events SET not_before = 0');
  await w.tick();
  assert.equal(w.starts(), 2);
});

await test('全部の停止をした人は、登録情報が空でも止まる。自分用 Agent の行も作らない', async (t) => {
  const w = await wired(t);
  w.world.person = { ...emptyNoahProfile(), paused: true };
  assert.equal(JSON.parse((await w.get()).text).plan.state, 'stopped');
  assert.equal((await w.post(START)).body.result.earn, 'consent');
  assert.equal((await personalAgents(w.f.db).list('owner-a')).length, 0);
  assert.equal(w.rpc.filter((call) => call.action === 'connect').length, 0);
});

await test('ブラウザーだけの本人は、全員で 1 日の上限を通る。越えたら、Agent の行も接続も作らない。サインインした本人は数えない', async (t) => {
  const w = await wired(t);
  w.f.sql.exec('CREATE TABLE IF NOT EXISTS rockstar_account_rate_limits (request_key TEXT NOT NULL, window INTEGER NOT NULL, attempts INTEGER NOT NULL, PRIMARY KEY (request_key, window))');
  const used = () => w.f.sql.prepare("SELECT attempts FROM rockstar_account_rate_limits WHERE request_key = 'noah-quota:agents'").get()?.attempts ?? 0;
  await w.post(START);
  assert.equal(used(), 0);
  w.world.owner = 'noah-browser:one';
  await w.post(START); await w.post(START);
  assert.equal(used(), 1, '同じ人の送り直しは、数えない');
  w.f.sql.prepare('UPDATE rockstar_account_rate_limits SET attempts = ? WHERE window = ?').run(NOAH_BROWSER_DAILY.agents, noahQuotaWindow(Date.now()));
  w.world.owner = 'noah-browser:two';
  const connects = w.rpc.length, refused = await w.post(START);
  assert.equal(refused.status, 429);
  assert.match(refused.body.error, /上限/u);
  assert.deepEqual([(await personalAgents(w.f.db).list('noah-browser:two')).length, w.rpc.length], [0, connects]);
});

await test('ボタンの入口から本物の運転まで通る。別人・古い画面・旧操作・設定を閉じた後は進めない', async (t) => {
  const w = await wired(t, { button: true });
  const sheet = async () => (await w.earn.eveEarnRequest(new Request('https://avoado.si/api/eve/earn?action=sheet'))).json();
  const setup = await sheet();
  assert.equal(setup.state, 'setup');
  assert.equal(setup.sheet.mandate, null);
  assert.equal(setup.sheet.plans.length, 3);
  assert.equal(JSON.parse((await w.get()).text).buttonAvailable, true);
  const start = { ...START, op: 'button-start', sheetVersion: setup.sheet.version, agreed: true };
  w.world.owner = 'owner-b';
  assert.deepEqual(await sheet(), { open: false });
  assert.equal((await w.post(start)).status, 400);
  w.world.owner = 'owner-a';
  assert.equal((await w.post({ ...start, agentId: 'other' })).status, 400);
  assert.equal((await w.post({ ...start, agreed: false })).body.result.earn, 'agree');
  assert.equal((await w.post(start)).body.result.earn, 'connecting');
  assert.equal((await w.post(start)).body.result.earn, 'started');
  const live = await sheet();
  assert.equal(live.state, 'running');
  assert.equal(live.active.length, 3);
  for (const value of Object.values(SECRET)) assert.ok(!JSON.stringify(live).includes(value));
  assert.equal(w.jobs.size, 0);
  assert.equal((await w.post(START)).body.result.earn, 'paused');
  const stop = { action: 'earn', op: 'button-stop', revision: live.revision, sendId: 'stop1' };
  assert.equal((await w.post(stop)).body.result.earn, 'stopped');
  const paused = await sheet();
  assert.equal(paused.state, 'stopped');
  assert.deepEqual(paused.turns, []);
  assert.equal((await w.post({ ...stop, op: 'button-resume', sendId: 'again' })).body.result.earn, 'changed');
  assert.equal((await w.post({ ...stop, op: 'button-resume', revision: paused.revision, sendId: 'again' })).body.result.earn, 'resumed');
  const service = w.standing.noahStandingService().parts;
  const row = await service.store.earnAgent(w.world.owner);
  assert.equal(await w.earn.eveEarnPreflightFor(row, false, service), null);
  w.env.EVE_EARN_ENGINE = '';
  assert.equal(await w.earn.eveEarnPreflightFor(row, false, service), 'closed');
  assert.equal((await w.post(start)).status, 400);
  assert.equal(w.jobs.size, 0);
});

await test('委任の紙は売り場の全行・委任状の文と版・上限表を使い、登録の値や不足は版に入らない', async () => {
  const { EVE_GIG_DESTINATIONS, EVE_GIG_PROMISE } = await lib('eve-earn-mandate');
  const { buttonPromise } = await lib('eve-earn-button-flow');
  const { NOAH_MANDATE_TEXT, NOAH_MANDATE_TEXT_VERSION, NOAH_VENUES } = await lib('noah-hands');
  for (const venue of Object.values(NOAH_VENUES)) assert.ok(EVE_GIG_PROMISE.includes(venue.label));
  assert.deepEqual(EVE_GIG_DESTINATIONS, ['coconala-requests']);
  assert.ok(EVE_GIG_PROMISE.includes(NOAH_MANDATE_TEXT));
  assert.ok(EVE_GIG_PROMISE.includes(NOAH_MANDATE_TEXT_VERSION));
  const paper = await buttonPromise(true);
  assert.equal(paper.sheet.version, (await buttonPromise(true, ['依頼'], ['氏名'])).sheet.version);
  assert.notEqual(paper.sheet.version, (await buttonPromise(false)).sheet.version);
  assert.equal((await buttonPromise(false)).sheet.mandate, null);
});

await test('実際の手の入口と範囲の表で委任・照合・停止。手の実行や応募はない', async (t) => {
  const { handsFixture, AGENT } = await import('./fixtures/noah/hands.mjs');
  const { createNoahHandsApi } = await lib('noah-hands-api');
  const { createNoahHandTerms } = await lib('noah-hand-terms');
  const { noahHandRule } = await lib('noah-hands-rule');
  const { EVE_GIG_DESIGN } = await lib('eve-earn-mandate');
  const { eveButtonMandate } = await lib('eve-earn-mandate-server');
  const f = handsFixture(t);
  for (const name of ['0095_noah_hand_dispatches', '0140_noah_hand_applications']) {
    f.sql.exec(readFileSync(new URL(`../drizzle/${name}.sql`, import.meta.url), 'utf8'));
  }
  const handle = createNoahHandsApi({
    open: true, authenticate: async () => OWNER, store: f.handsStore, now: f.time, uuid: f.uuid,
    isOperator: async () => false, destinations: () => [],
    agents: { get: async (o, id) => o === OWNER && id === AGENT ? { plan: EVE_GIG_DESIGN } : null },
    rule: (hand, id) => noahHandRule(hand, id, '2026-12-14'), terms: createNoahHandTerms({ db: f.db }),
  });
  const params = {
    hands: async (owner, request) => {
      assert.equal(owner, OWNER);
      const res = await handle(request);
      assert.equal(res.status, 200);
      return res;
    },
    handsOpen: async () => true, doveOpen: async () => true, connected: () => true,
    registration: async () => ({ attached: true, missing: [] }), now: f.time,
  };
  const auth = eveButtonMandate(params);
  assert.equal(await auth.agree(OWNER, AGENT), true);
  const first = await auth.status(OWNER, AGENT);
  assert.equal(first.active, true);
  assert.ok(first.until > f.time());
  assert.equal(await eveButtonMandate(params).agree(OWNER, AGENT), true);
  assert.equal(f.count('noah_mandates'), 1);
  assert.deepEqual((await f.handsStore.mandates(OWNER))[0].acks, []);
  assert.equal(await auth.revoke(OWNER, AGENT), true);
  assert.equal((await auth.status(OWNER, AGENT)).active, false);
  assert.equal(f.count('noah_hand_calls'), 0);
});
