// 125 件の追加設計図と、非金融 Instagram 代表の一周を実 SQLite で確認する。
// 外部 SNS・予約・実通信は呼ばず、本人の URL/CSV は合成値だけを使う。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { standingFixture, OWNER, AGENT, MIN } from './fixtures/noah/standing.mjs';
import { original, additions } from './fixtures/noah/eve-verified.mjs';
import { createEveEarnEngine, eveEarnCombination } from '../lib/eve-earn-engine.ts';
import { createEveEarnStore } from '../lib/eve-earn-store.ts';
import { eveCombinationFile, EVE_DEMAND_FILE } from '../lib/eve-combination-catalog.ts';
import { noahPlanBlueprints } from '../lib/noah-business.ts';
import { eveCompareOffers } from '../lib/eve-part-offers.ts';
import { eveBuildLp } from '../lib/eve-part-lp.ts';
import { eveCheckAd } from '../lib/eve-part-adcheck.ts';
import { evePrepareBundle } from '../lib/eve-part-host.ts';
import { eveReadResults } from '../lib/eve-part-results.ts';
import { eveWriteScript } from '../lib/eve-part-writer.ts';
import { evePrepareSnsPost } from '../lib/eve-part-sns.ts';

const NOW = Date.parse('2026-12-27T03:00:00Z');
const IDENTITY = { ownerId: OWNER, agentId: AGENT };
const MIGRATION = '0148_noah_standing_blueprint_runs.sql';
const SNS_REF = 'eve-part:sns-package';
const SCRIPT_REF = 'eve-part:script-writer';
const CSV = '日付,クリック,発生,承認,承認報酬\n2026-12-26,40,2,1,1200\n';
const THEME = 'AIエージェントのクラウド';
const SNS_PLACEHOLDER = '{{AFFILIATE_URL}}';
const AFFILIATE = { affiliateUrl: 'https://px.a8.net/svt/ejp?a8mat=SAMPLE' };
const ARGUMENTS = { テーマ: THEME, 需要の台帳: EVE_DEMAND_FILE };
const VERIFIED = { ...original, ...additions[0].parts };
const A8 = eveCombinationFile('affiliate:ai-agent-cloud:blog:a8');
const output = {
  'eve-part:terms-reader': { requirements: [{}, {}, {}] },
  'eve-part:keyword-research': { topic: THEME, keywords: ['料金', '使い方', 'サーバー', '始め方', 'セキュリティ'] },
  'eve-part:eyecatch-image': { mime: 'image/png', bytes: 10, sha256: 'ab'.repeat(32), width: 1200, height: 630, alt: '題', base64: 'iVBORw0KGgo=' },
};
const real = {
  'eve-part:offer-compare': (input) => eveCompareOffers(input, { now: () => NOW }),
  'eve-part:lp-builder': eveBuildLp,
  'eve-part:ad-check': eveCheckAd,
  'eve-part:results-csv': eveReadResults,
  'eve-part:static-bundle': evePrepareBundle,
};

const hashVersion = (n) => n.toString(16).padStart(2, '0').repeat(32);
const refs = [...new Set(Object.values(VERIFIED).flat())];
const mockVersions = new Map(refs.map((ref, index) => [ref, hashVersion(index + 1)]));
async function versionOf(ref) {
  return A8.steps.find((step) => step.agent?.ref === ref)?.agent.version ?? mockVersions.get(ref) ?? null;
}

function fakeLlmFactory(modelCalls) {
  return async (request) => {
    modelCalls.push(request);
    return {
      text: '公式の使い方や条件を自分で確かめてから、比べる所を整理して自分に合うか考えて選んでください。',
      model: 'synthetic-eve-llm',
    };
  };
}

async function setup(t) {
  const f = standingFixture(t, { now: NOW });
  f.sql.exec(readFileSync(new URL('../drizzle/0142_noah_standing_purpose.sql', import.meta.url), 'utf8'));
  f.sql.exec(readFileSync(new URL('../drizzle/' + MIGRATION, import.meta.url), 'utf8'));
  await f.entrust();
  f.sql.exec("UPDATE noah_standing_agents SET purpose = 'earn'");
  const store = createEveEarnStore(f.db);
  const calls = [], inputs = new Map(), outputs = new Map(), snsOutputs = [], modelCalls = [];
  const fakeLlm = fakeLlmFactory(modelCalls);
  const parts = {
    versionOf,
    call: async (agent, input) => {
      calls.push(agent.ref);
      inputs.set(agent.ref, [...(inputs.get(agent.ref) ?? []), input]);
      if (agent.ref === SCRIPT_REF) {
        assert.equal(typeof input.brief, 'string');
        assert.match(input.brief, /AIエージェントのクラウド/u);
        const result = (await eveWriteScript({ brief: input.brief }, fakeLlm)).text;
        outputs.set(agent.ref, result);
        return { output: result };
      }
      if (agent.ref === SNS_REF) {
        const result = await evePrepareSnsPost(input);
        snsOutputs.push(result);
        return { output: result };
      }
      const result = real[agent.ref] ? await real[agent.ref](input) : output[agent.ref];
      outputs.set(agent.ref, result);
      return { output: result };
    },
  };
  const deps = {
    store, now: f.time, cipher: f.cipher, parts, uuid: f.uuid,
    open: async () => true,
    live: async (who) => who.ownerId === OWNER && who.agentId === AGENT && f.agentRow().state === 'on',
  };
  const engine = createEveEarnEngine(deps);
  const row = async () => (await store.list(OWNER, AGENT))[0];
  const data = async () => engine.read(await row());
  const tick = () => engine.advance(IDENTITY, f.time() + MIN, async () => {});
  return { f, store, deps, engine, calls, inputs, outputs, snsOutputs, modelCalls, row, data, tick };
}

void test('415.4-1 publish.sns の追加で完成する設計図は 58→183、増分は 125 件', () => {
  const before = noahPlanBlueprints(original).filter((plan) => !plan.gaps.length);
  const after = noahPlanBlueprints(VERIFIED).filter((plan) => !plan.gaps.length);
  assert.equal(before.length, 58);
  assert.equal(after.length, 183);
  const beforeIds = new Set(before.map((plan) => plan.id));
  const added = after.filter((plan) => !beforeIds.has(plan.id));
  assert.equal(added.length, 125);
  assert.ok(added.every((plan) => plan.steps.some((step) => step.capability === 'publish.sns')));
});

void test('415.4-1 非金融 Instagram 設計図を開始から登録・広告点検・SNS準備・CSVまで通す', async (t) => {
  const h = await setup(t);
  const plan = noahPlanBlueprints(VERIFIED).find((candidate) => candidate.id === 'affiliate:ai-tools:instagram');
  assert.ok(plan && !plan.finance && !plan.hold && !plan.gaps.length);
  const combination = await eveEarnCombination(plan, h.deps.parts);
  const ids = combination.steps.map((step) => step.id);
  for (const id of ['rules:instagram', 'signup:instagram', 'rules:asp-a8', 'signup:asp-a8', 'media:asp-a8',
    'research', 'offers', 'apply', 'copy', 'image', 'lp', 'disclose', 'lp-host', 'publish:instagram',
    'export:results', 'track', 'decide', 'payout']) assert.ok(ids.includes(id), id);
  const disclose = combination.steps.find((step) => step.id === 'disclose');
  const host = combination.steps.find((step) => step.id === 'lp-host');
  assert.ok(disclose && host);
  assert.ok(host.after.includes('disclose'), 'LP は広告点検より前に公開準備へ進めない');
  const publish = combination.steps.find((step) => step.id === 'publish:instagram');
  assert.ok(publish?.after.includes('lp-host'));
  assert.ok(publish?.after.includes('disclose'));

  assert.equal(await h.engine.start(IDENTITY, combination, ARGUMENTS), true);
  const ownerTurns = [];
  const answers = {
    apply: { affiliateUrl: AFFILIATE.affiliateUrl },
    'lp-host': { url: 'https://example.test/instagram-lp' },
    'publish:instagram': { url: 'https://example.test/instagram-post' },
    'export:results': { csv: CSV },
  };
  let finished = false;
  for (let turn = 0; turn < 80; turn++) {
    const current = await h.data();
    const pending = Object.values(current.run.steps).find((step) => step.state === 'owner');
    if (pending) {
      ownerTurns.push(pending.id);
      if (pending.id === 'lp-host') assert.equal(current.run.steps.disclose.state, 'done');
      if (pending.id === 'publish:instagram') {
        assert.equal(current.run.steps.disclose.state, 'done');
        assert.equal(current.run.steps['lp-host'].state, 'done');
        assert.equal(pending.prepared.status, 'prepared');
        assert.equal(pending.prepared.text, h.outputs.get(SCRIPT_REF) + '\n（公開前にリンクを入れてください）');
        assert.doesNotMatch(JSON.stringify(pending.prepared), /expectedYen|expectedPriceYen|px\.a8\.net|instagram-post|SAMPLE/u);
      }
      const answer = answers[pending.id] ?? { note: '済んだ' };
      assert.equal(await h.engine.submit(IDENTITY, current.run.runId, pending.id, answer), true, pending.id);
    } else if ((await h.row()).state === 'finished') {
      finished = true;
      break;
    } else {
      assert.equal(await h.tick(), true, JSON.stringify(Object.keys(current.run.steps)));
      assert.notEqual((await h.row()).state, 'stopped', h.calls.at(-1));
    }
    h.f.advance(MIN);
  }
  assert.equal(finished, true);
  const final = await h.data();
  for (const id of ['rules:instagram', 'signup:instagram', 'rules:asp-a8', 'signup:asp-a8', 'media:asp-a8',
    'research', 'offers', 'apply', 'copy', 'image', 'lp', 'disclose', 'lp-host', 'publish:instagram',
    'export:results', 'track', 'decide', 'payout']) assert.equal(final.run.steps[id].state, 'done', id);
  assert.ok(ownerTurns.includes('apply'));
  assert.ok(ownerTurns.includes('lp-host'));
  assert.ok(ownerTurns.includes('publish:instagram'));
  assert.ok(ownerTurns.includes('export:results'));
  assert.equal(final.run.steps.track.output.approvedYen, 1200);
  assert.equal(final.run.steps.decide.output.判断, '続ける');
  assert.equal(final.run.costYen, 0);

  const snsInputs = h.inputs.get(SNS_REF) ?? [];
  assert.equal(snsInputs.length, 1);
  assert.equal(snsInputs[0].account, 'instagram');
  const writerText = h.outputs.get(SCRIPT_REF);
  assert.match(writerText, /^PR\n/u);
  assert.equal(snsInputs[0]['公開用コンテンツ'], writerText);
  assert.doesNotMatch(snsInputs[0]['公開用コンテンツ'], /\{\{AFFILIATE_URL\}\}/u);
  assert.equal(h.snsOutputs.length, 1);
  assert.equal(h.snsOutputs[0].bodyTemplate, `${writerText}\n${SNS_PLACEHOLDER}`);
  assert.deepEqual(snsInputs[0]['広告表示・表現の確認結果'].ok, true);
  assert.equal(snsInputs[0]['提携承認または申請結果'].affiliateUrl, AFFILIATE.affiliateUrl);
  assert.equal(final.run.steps.apply.output.affiliateUrl, AFFILIATE.affiliateUrl, '提携先は本人の暗号内の申込結果に保持する');
  assert.equal(h.modelCalls.length, 4, 'copy は本物の writer を偽 EveLlm で 4 部分呼ぶ');
  assert.equal(h.calls.filter((ref) => ref === SNS_REF).length, 1);
  assert.doesNotMatch(JSON.stringify(final.run.steps['publish:instagram'].prepared), /px\.a8\.net|SAMPLE/u);
});
