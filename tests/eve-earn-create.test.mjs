import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { standingFixture, OWNER, AGENT, DAY } from './fixtures/noah/standing.mjs';
import { createEveEarnStore } from '../lib/eve-earn-store.ts';
import { createEveEarnEngine, eveEarnCombination } from '../lib/eve-earn-engine.ts';
import { createEveEarnParts, EVE_EARN_VERIFIED_PARTS } from '../lib/eve-earn-parts.ts';
import { EVE_DEMAND_FILE, EVE_VERIFIED } from '../lib/eve-combination-catalog.ts';
import { noahPlanBlueprints } from '../lib/noah-business.ts';
import { eveMakeEyecatch } from '../lib/eve-part-image.ts';
import { eveNodeRasterizer } from '../lib/eve-part-image-node.ts';
import { NOAH_CREATE_FIRST_BLUEPRINT as id } from '../lib/noah-create-kinds.ts';
import { NOAH_CREATE_INFLUENCER, NOAH_CREATE_AD_LABEL, NOAH_CREATE_AI_LABEL } from '../lib/noah-create-influencer.ts';
import { NOAH_CREATE_DAILY_POST_LIMIT } from '../lib/noah-create-check.ts';
import { eveCreates, eveCreateDayCount, eveCreatePlanForRun, eveCreateBrief, eveCreateOwnerPost } from '../lib/eve-earn-create.ts';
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
  const engine = createEveEarnEngine({ store, parts, now: f.time, cipher: f.cipher, uuid: f.uuid, open: async () => true, live: async () => true });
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
  const ready = await eveCreateOwnerPost(c, saved, createPlan, 0);
  assert.equal(ready.text, post.prepared.text);
  assert.equal(ready.publish, 'owner-required');
  assert.equal(ready.officialRules, 'unconfirmed');
  await assert.rejects(() => eveCreateOwnerPost(c, saved, createPlan, NOAH_CREATE_DAILY_POST_LIMIT));
  await assert.rejects(() => eveCreateOwnerPost(c, saved, { ...createPlan, profile: {} }, 0));
  for (const corrupt of [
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
    const engine = createEveEarnEngine({ store, parts, now: f.time, cipher: f.cipher, uuid: f.uuid,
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
