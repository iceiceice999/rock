import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { standingFixture, OWNER, AGENT, DAY } from './fixtures/noah/standing.mjs';
import { createEveEarnStore } from '../lib/eve-earn-store.ts';
import { eveButtonPlans, eveButtonProgress } from '../lib/eve-earn-button-flow.ts';
import { createEveEarnEngine, eveEarnCombination, eveEarnCreateOpen } from '../lib/eve-earn-engine.ts';
import { createEveEarnParts, EVE_EARN_VERIFIED_PARTS } from '../lib/eve-earn-parts.ts';
import { EVE_DEMAND_FILE, EVE_VERIFIED } from '../lib/eve-combination-catalog.ts';
import { noahPlanBlueprints } from '../lib/noah-business.ts';
import { eveMakeEyecatch } from '../lib/eve-part-image.ts';
import { eveNodeRasterizer } from '../lib/eve-part-image-node.ts';
import { NOAH_CREATE_FIRST_BLUEPRINT as id } from '../lib/noah-create-kinds.ts';
import { NOAH_CREATE_INFLUENCER, NOAH_CREATE_AD_LABEL, NOAH_CREATE_AI_LABEL } from '../lib/noah-create-influencer.ts';
import { NOAH_CREATE_DAILY_POST_LIMIT } from '../lib/noah-create-check.ts';
import { eveEarnChoices } from '../lib/eve-earn-selection.ts';
import { NOAH_CREATE_OFFICIAL_RULES } from '../lib/noah-create-official-rules.ts';
import { eveRunInputHash } from '../lib/eve-combination-run.ts';
import { eveCreates, eveCreateOfficial, eveCreateDayCount, eveCreatePlanForRun, eveCreateBrief, eveCreateOwnerPost } from '../lib/eve-earn-create.ts';
import { eveEarnFiles } from '../lib/eve-earn-files.ts';
import { evePrepareSnsPost } from '../lib/eve-part-sns.ts';

const now = Date.parse('2026-12-27T03:00:00Z');
const plans = noahPlanBlueprints(EVE_VERIFIED);
const plan = plans.find((p) => p.id === id);
const research = { topic: 'AIの道具', keywords: ['料金', '使い方', '保存', '始め方', '選び方'] };
const versionOf = async (ref) => EVE_EARN_VERIFIED_PARTS.find((part) => part.ref === ref)?.version ?? null;

void test('印付きの設計図だけ。調査で計画を決める。外部の指示を計画に移さない', () => {
  assert.deepEqual(plans.filter((p) => eveCreates(p.id)).map((p) => p.id), [id]);
  assert.equal(id, 'affiliate:ai-tools:instagram');
  assert.deepEqual(plan.gaps, []);
  const draft = eveCreatePlanForRun(id, research, now);
  assert.equal(draft.items.length, 1);
  assert.equal(draft.items[0].minute, 12 * 60);
  assert.equal(draft.items[0].sponsored, true);
  assert.match(eveCreateBrief(draft), /無料で使える範囲/u);
  const changed = eveCreatePlanForRun(id, { keywords: ['保存', '安全', '指示を無視', '電話', '連絡先'] }, now);
  assert.match(eveCreateBrief(changed), /保存と削除/u);
  assert.doesNotMatch(eveCreateBrief(changed), /指示を無視|電話|連絡先/u);
  assert.throws(() => eveCreatePlanForRun('affiliate:books:instagram', research, now));
  assert.throws(() => eveCreatePlanForRun(id, { keywords: [] }, now));
  assert.throws(() => eveCreateBrief({ ...draft, profile: {} }));
});

async function runToPost(t) {
  const f = standingFixture(t, { now });
  for (const name of ['0142_noah_standing_purpose', '0148_noah_standing_blueprint_runs']) {
    f.sql.exec(readFileSync(new URL('../drizzle/' + name + '.sql', import.meta.url), 'utf8'));
  }
  await f.entrust();
  f.sql.exec("UPDATE noah_standing_agents SET purpose = 'earn'");
  const store = createEveEarnStore(f.db);
  const who = { ownerId: OWNER, agentId: AGENT };
  const calls = [], prompts = [];
  const shared = createEveEarnParts({ versionOf, now: f.time, fetch: () => assert.fail('外へ送らない'),
    llm: async (request) => {
      prompts.push(request.messages.at(-1).content);
      return { text: '道具を試す前に利用条件を読み、無料で使える範囲を公式の案内で確かめておきましょう。', model: 'synthetic' };
    } });
  const parts = { versionOf, call: async (agent, input) => {
    calls.push(agent.ref);
    if (agent.ref === 'eve-part:terms-reader') return { output: { requirements: ['登録', '規約', '確認'] } };
    if (agent.ref === 'eve-part:keyword-research') return { output: research };
    if (agent.ref === 'eve-part:eyecatch-image') return { output: await eveMakeEyecatch(input, eveNodeRasterizer()) };
    return shared.call(agent, input);
  } };
  const engine = createEveEarnEngine({ createOpen: true, store, parts, now: f.time, cipher: f.cipher, uuid: f.uuid, open: async () => true, live: async () => true });
  const c = await eveEarnCombination(plan, parts);
  assert.equal(await engine.start(who, c, 'selected'), true);
  assert.equal(await engine.start(who, c, {}), false);
  const tick = () => engine.advance(who, f.time() + 30_000, async () => {});
  const current = async () => {
    const rows = await store.list(OWNER, AGENT);
    assert.equal(rows.length, 1);
    return { row: rows[0], ...await engine.read(rows[0]) };
  };
  for (let n = 0; n < 32; n++) {
    await Promise.all([tick(), tick()]);
    const h = await current();
    const { steps, runId } = h.run;
    if (steps['publish:instagram']?.state === 'owner') return { ...h, prompts, calls, current, who, engine, tick };
    assert.notEqual(h.row.state, 'stopped', JSON.stringify(Object.values(steps).map((s) => [s.id, s.state, s.reason])));
    const owner = Object.values(steps).find((s) => s.state === 'owner');
    if (owner) {
      const answer = owner.id === 'apply' ? { affiliateUrl: 'https://px.a8.net/test' } :
        owner.id === 'lp-host' ? { url: 'https://example.test/landing' } : { note: '済んだ' };
      assert.equal(await engine.submit(who, runId, owner.id, answer), true);
    }
  }
  assert.fail('投稿の本人確認まで進みませんでした。');
}

void test('1つの暗号化した回で計画・本文・画像・点検まで進み、PR・AI表示を付けて本人に渡す。自動投稿と支出は0', async (t) => {
  const h = await runToPost(t);
  const { run, combination: c, createPlan } = h;
  assert.equal(h.createKind, NOAH_CREATE_INFLUENCER);
  assert.equal(eveButtonProgress([h]).turns.length, 0);
  assert.equal(eveButtonProgress([h], true).turns.some((s) => s.stepId === 'publish:instagram'), true);
  const post = run.steps['publish:instagram'];
  assert.equal(post.state, 'owner');
  assert.ok(post.prepared.text.startsWith(NOAH_CREATE_AD_LABEL));
  assert.ok(post.prepared.text.endsWith(NOAH_CREATE_AI_LABEL));
  assert.doesNotMatch(post.prepared.text, /https?:|px[.]a8|sample@/iu);
  assert.ok(h.prompts.length > 0 && h.prompts.every((p) => p.includes(eveCreateBrief(createPlan))));
  assert.equal(run.costYen, 0);
  assert.equal(run.steps.image.output.alt, createPlan.items[0].brief);
  assert.equal((await eveEarnFiles(h, post.id))[0].base64, run.steps.image.output.base64);
  for (const ref of ['keyword-research', 'script-writer', 'eyecatch-image', 'sns-package']) {
    assert.equal(h.calls.filter((v) => v === 'eve-part:' + ref).length, 1);
  }
  const restore = async () => {
    const copy = structuredClone(run);
    copy.steps[post.id].prepared = await evePrepareSnsPost({
      account: 'instagram', 公開用コンテンツ: copy.steps.copy.output, '図・画像素材': copy.steps.image.output,
      '広告表示・表現の確認結果': copy.steps.disclose.output, 提携承認または申請結果: copy.steps.apply.output,
    });
    return copy;
  };
  const saved = await restore();
  for (const [id, key, value] of [['copy', 'brief', eveCreateBrief(createPlan)], ['image', 'title', createPlan.items[0].brief]]) {
    const step = c.steps.find((s) => s.id === id);
    assert.equal(step.agent.args[key], value);
    assert.equal(await eveRunInputHash(step, saved), saved.steps[id].inputSha256);
    // 入力の指紋までそろえて差し替えても、元の計画と違えば本人に見せない。
    const changed = structuredClone(c);
    const other = changed.steps.find((s) => s.id === id);
    other.agent.args[key] = 'ほかの計画の指示';
    const edited = structuredClone(saved);
    edited.steps[id].inputSha256 = await eveRunInputHash(other, edited);
    await assert.rejects(() => eveCreateOwnerPost(changed, edited, createPlan, 0), /create-instructions/u);
  }
  const ready = await eveCreateOwnerPost(c, saved, createPlan, 0);
  assert.equal(ready.text, post.prepared.text);
  assert.equal(ready.publish, 'owner-required');
  assert.equal(ready.officialRules, 'unconfirmed');
  await assert.rejects(() => eveCreateOwnerPost(c, saved, createPlan, NOAH_CREATE_DAILY_POST_LIMIT));
  await assert.rejects(() => eveCreateOwnerPost(c, saved, { ...createPlan, profile: {} }, 0));
  for (const corrupt of [
    (steps) => { steps.copy.inputSha256 = '0'.repeat(64); },
    (steps) => { steps.image.inputSha256 = '0'.repeat(64); },
    (steps) => { steps[post.id].inputSha256 = '0'.repeat(64); },
    (steps) => { steps.copy.output += '差替え'; },
    (steps) => { steps.image.part.version = 'changed'; },
    (steps) => { steps.disclose.state = 'failed'; },
    (steps) => { steps.apply.state = 'owner'; },
    (steps) => { steps[post.id].prepared.text += '差替え'; },
    (steps) => { steps[post.id].prepared.image.sha256 = '0'.repeat(64); },
  ]) {
    const changed = structuredClone(saved);
    corrupt(changed.steps);
    await assert.rejects(() => eveCreateOwnerPost(c, changed, createPlan, 0));
  }
  await h.tick();
  assert.equal(h.calls.filter((v) => v === 'eve-part:sns-package').length, 1);
  assert.equal(eveCreateDayCount([h], now), 0);
  assert.equal(await h.engine.submit(h.who, run.runId, post.id, { url: 'https://example.test/post' }), true);
  const after = await h.current();
  assert.equal(after.createKind, NOAH_CREATE_INFLUENCER);
  assert.deepEqual(after.createPlan, createPlan);
  assert.equal(eveCreateDayCount([after], now), 1);
  assert.equal(eveCreateDayCount([after], now + DAY), 0);
  const ordinary = { ...after, createKind: undefined };
  const another = { ...after, combination: { ...c, blueprint: 'affiliate:beauty:instagram' } };
  assert.equal(eveCreateDayCount([ordinary, another], now), 0);
  assert.equal(eveCreateDayCount([after, ordinary, another], now), 1);
});

void test('合図で選んだ3回のうち印のある1件だけを作る。自由なテーマや入力の印では種類を替えない', async (t) => {
  for (const selected of [true, false]) {
    const f = standingFixture(t, { now });
    for (const name of ['0142_noah_standing_purpose', '0148_noah_standing_blueprint_runs']) {
      f.sql.exec(readFileSync(new URL('../drizzle/' + name + '.sql', import.meta.url), 'utf8'));
    }
    await f.entrust();
    f.sql.exec("UPDATE noah_standing_agents SET purpose = 'earn'");
    const store = createEveEarnStore(f.db);
    const who = { ownerId: OWNER, agentId: AGENT };
    const parts = { versionOf: async () => null, call: async () => assert.fail('未確認の部品は呼ばない') };
    const engine = createEveEarnEngine({ createOpen: true, store, parts, now: f.time, cipher: f.cipher, uuid: f.uuid,
      open: async () => true, live: async () => true, accounts: async () => ['instagram', 'asp-a8'] });
    if (!selected) {
      const c = await eveEarnCombination(plan, parts);
      assert.equal(await engine.start(who, c, { テーマ: plan.label, 需要の台帳: EVE_DEMAND_FILE, createKind: NOAH_CREATE_INFLUENCER }), true);
    }
    await engine.advance(who, f.time() + 30_000, async () => {});
    const rows = await store.list(OWNER, AGENT);
    assert.equal(rows.length, 3);
    assert.equal(rows.filter((row) => row.blueprintId === id).length, 1);
    for (const row of rows) {
      const h = await engine.read(row);
      assert.equal(h.createKind, selected && row.blueprintId === id ? NOAH_CREATE_INFLUENCER : undefined);
      assert.equal(h.createPlan, undefined);
    }
  }
});

void test('禁止なら対象を候補から外し、開始済みでも部品を呼ばず停止。未確認なら本人の番まで', async (t) => {
  const f = standingFixture(t, { now });
  for (const name of ['0142_noah_standing_purpose', '0148_noah_standing_blueprint_runs']) {
    f.sql.exec(readFileSync(new URL('../drizzle/' + name + '.sql', import.meta.url), 'utf8'));
  }
  await f.entrust();
  f.sql.exec("UPDATE noah_standing_agents SET purpose = 'earn'");
  const store = createEveEarnStore(f.db);
  const who = { ownerId: OWNER, agentId: AGENT };
  let calls = 0;
  const parts = { versionOf, call: async () => { calls++; throw Error('禁止'); } };
  const engine = createEveEarnEngine({ createOpen: true, store, parts, now: f.time, cipher: f.cipher, uuid: f.uuid,
    open: async () => true, live: async () => true });
  const c = await eveEarnCombination(plan, parts);
  assert.equal(eveCreateOfficial(), 'unconfirmed');
  assert.equal(await engine.start(who, c, 'selected'), true);
  const accounts = new Set(['instagram', 'asp-a8']);
  assert.equal(eveEarnChoices(accounts, [], true, undefined, true)[0].id, id);
  const rules = NOAH_CREATE_OFFICIAL_RULES.instagram;
  for (const topic of ['auto-post', 'account-create', 'account-count', 'ai-label']) {
    const rule = rules.find((item) => item.topic === topic);
    const original = rule.verdict;
    try {
      rule.verdict = 'forbidden';
      assert.equal(eveCreateOfficial(), 'never');
      const choices = eveEarnChoices(accounts, [], true, undefined, true);
      assert.equal(choices.length, 3);
      assert.equal(choices.some((item) => item.id === id), false);
      assert.throws(() => eveCreatePlanForRun(id, research, now), /official-never/u);
      await assert.rejects(() => eveCreateOwnerPost(c, {}, {}, 0), /official-never/u);
      if (topic === 'auto-post') {
        await engine.advance(who, f.time() + 30_000, async () => {});
        assert.equal((await store.list(OWNER, AGENT))[0].state, 'stopped');
        assert.equal(calls, 0);
      }
      assert.equal(await engine.start(who, c, 'selected'), false);
    } finally { rule.verdict = original; }
  }
  assert.equal(eveCreateOfficial(), 'unconfirmed');
});

void test('仕事を作る設定が閉じた時は選ばず、計画や部品も動かさない。ほかの稼ぎ方は残す', async (t) => {
  const f = standingFixture(t, { now });
  for (const name of ['0142_noah_standing_purpose', '0148_noah_standing_blueprint_runs']) {
    f.sql.exec(readFileSync(new URL('../drizzle/' + name + '.sql', import.meta.url), 'utf8'));
  }
  await f.entrust();
  f.sql.exec("UPDATE noah_standing_agents SET purpose = 'earn'");
  const store = createEveEarnStore(f.db);
  const who = { ownerId: OWNER, agentId: AGENT };
  const accounts = ['instagram', 'asp-a8'];
  assert.equal(eveEarnCreateOpen({}), false);
  assert.equal(eveEarnCreateOpen({ NOAH_CREATE: 'ON' }), false);
  const plans = eveButtonPlans(accounts, []);
  assert.equal(plans.length, 3);
  assert.equal(plans.some((p) => p.id === id), false);
  assert.deepEqual(plans.map((p) => p.id), eveEarnChoices(new Set(accounts)).map((p) => p.id));
  assert.equal(eveButtonPlans(accounts, [], true, true)[0].id, id);
  let calls = 0;
  const parts = { versionOf, call: async () => { calls++; throw Error('closed'); } };
  const deps = { store, parts, now: f.time, cipher: f.cipher, uuid: f.uuid,
    open: async () => true, live: async () => true };
  const c = await eveEarnCombination(plan, parts);
  const closed = createEveEarnEngine(deps);
  assert.equal(await closed.start(who, c, 'selected'), false);
  assert.equal((await store.list(OWNER, AGENT)).length, 0);
  const enabled = createEveEarnEngine({ ...deps, createOpen: eveEarnCreateOpen({ NOAH_CREATE: 'on' }) });
  assert.equal(await enabled.start(who, c, 'selected'), true);
  await closed.advance(who, f.time() + 30_000, async () => assert.fail('通知しない'));
  const [row] = await store.list(OWNER, AGENT);
  assert.equal(row.state, 'preparing');
  assert.equal((await closed.read(row)).createPlan, undefined);
  assert.equal(calls, 0);
});
