// 「稼ぎたい」は、続けて任せる Agent を 1 つ作って起こす（W-eve-earn-phrase-3）の、口と決まり。
// 置き場と本体を通す試験（1 人 1 つ・同時・千人・止まり方）は tests/noah-standing-engine.test.mjs の 37〜46。ここは、読む口の返事・動かす操作の門・目的の形・止まる所。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createEveEarnAgent, eveEarnAgentId, eveEarnGoal, EVE_EARN_DESIGN, EVE_EARN_SEND_ID } from '../lib/eve-earn-agent.ts';
import { createEveEarnAction, createEveEarnApi } from '../lib/eve-earn-api.ts';
import { eveEarnPlan, eveEarnStop, EVE_EARN_NEEDS, EVE_EARN_PICKS } from '../lib/eve-earn-plan.ts';
import { goalRequest, goalStanding } from '../lib/eve-goal-contract.ts';
import { NOAH_ACCOUNTS } from '../lib/noah-business.ts';
import { noahBrowserRequestAllowed } from '../lib/noah-browser-session.ts';
import { noahTranslate } from '../lib/noah-i18n.ts';
import { emptyNoahProfile, PROFILE_CONSENT_VERSION } from '../lib/noah-profile-contract.ts';
import { createNoahStandingApi } from '../lib/noah-standing-api.ts';
import { NOAH_STANDING_LIMITS } from '../lib/noah-standing-contract.ts';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from '../lib/owner-intent.ts';
import { standingFixture, OWNER, OTHER, CONN, DIGEST } from './fixtures/noah/standing.mjs';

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
    { ...good, pick: 'cooking' }, { ...good, timeZone: 9 }, { ...good, optionId: 'digital:ebook:note' }, { ...good, op: 'switch' }, { ...good, op: 'switch', optionId: '' }, { ...good, op: 'switch', optionId: 'x'.repeat(121) }]) {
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
    store: { purposeReady: async () => true, earnAgent: async () => null, countEntrusted: async () => 0, ownerSchedule: async () => null, enableEarnAgent: async () => { enabled += 1; return 'enabled'; } },
    engine: {}, cipher: {}, now: () => NOW, uuid: () => 'x',
    records: { get: async () => null, create: async () => null },
    inspect: async () => { throw Error('読んではいけない'); }, connect: async () => {}, authorize: async () => {},
  });
  const facts = { reuse: 'ok', has: Object.fromEntries(EVE_EARN_NEEDS.map((need) => [need, false])), roles: [], accounts: [] };
  assert.equal(await agent.start('user-1', { sendId: 'say:1', timeZone: 'Mars/Base', facts, plan: eveEarnPlan(facts) }, false), 'full');
  assert.equal(enabled, 0);
});
