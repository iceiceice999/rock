// 本物の SQLite と暗号、偽の時刻・モデルだけ。送信・公開はしない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { standingFixture, OWNER, OTHER, AGENT, DAY, MIN } from './fixtures/noah/standing.mjs';
import { createNoahStandingEngine } from '../lib/noah-standing-engine.ts';
import { NOAH_STANDING_LIMITS as L } from '../lib/noah-standing-contract.ts';
import { eveEarnOpen } from '../lib/eve-earn-api.ts';
import { createEveEarnEngine, eveEarnCombination, eveEarnAnswer } from '../lib/eve-earn-engine.ts';
import { createEveEarnStore } from '../lib/eve-earn-store.ts';
import { eveCombinationFile, EVE_VERIFIED, EVE_DEMAND_FILE } from '../lib/eve-combination-catalog.ts';
import { noahPlanBlueprints } from '../lib/noah-business.ts';
import { eveNewRun, eveAdvanceRun, eveReadySteps } from '../lib/eve-combination-run.ts';
import { eveReadResults } from '../lib/eve-part-results.ts';
import { eveCompareOffers } from '../lib/eve-part-offers.ts';
import { eveBuildLp } from '../lib/eve-part-lp.ts';
import { eveCheckAd } from '../lib/eve-part-adcheck.ts';
import { evePrepareBundle } from '../lib/eve-part-host.ts';
import { evePrepareBlogPost } from '../lib/eve-part-blog.ts';
import { EVE_ARTICLE_LABEL, EVE_AFFILIATE_PLACEHOLDER } from '../lib/eve-part-shared.ts';

const NOW = Date.parse('2026-12-27T03:00:00Z');
const identity = { ownerId: OWNER, agentId: AGENT };
const a8 = eveCombinationFile('affiliate:ai-agent-cloud:blog:a8');
const migration = '0148_noah_standing_blueprint_runs.sql';
const csv = '日付,クリック,発生,承認,承認報酬\n2026-12-26,40,2,1,1200\n';
const args = { テーマ: 'AIエージェントのクラウド', 需要の台帳: EVE_DEMAND_FILE };
const output = {
  'eve-part:terms-reader': { requirements: [{}, {}, {}] },
  'eve-part:keyword-research': { topic: args.テーマ, keywords: ['料金', '使い方', 'サーバー', '始め方', 'セキュリティ'] },
  'eve-part:article-writer': [EVE_ARTICLE_LABEL, '# 題', '本文です。'.repeat(325), '[公式](' + EVE_AFFILIATE_PLACEHOLDER + ')'].join('\n\n'),
  'eve-part:eyecatch-image': { mime: 'image/png', bytes: 10, sha256: 'ab'.repeat(32), width: 1200, height: 630, alt: '題', base64: 'iVBORw0KGgo=' },
};
const real = {
  'eve-part:offer-compare': (input) => eveCompareOffers(input, { now: () => NOW }),
  'eve-part:lp-builder': eveBuildLp, 'eve-part:ad-check': eveCheckAd, 'eve-part:results-csv': eveReadResults,
  'eve-part:static-bundle': evePrepareBundle, 'eve-part:blog-package': evePrepareBlogPost,
};
const versionOf = async (ref) => a8.steps.find((s) => s.agent?.ref === ref)?.agent.version ?? null;
async function setup(t, options = {}) {
  const f = standingFixture(t, { now: NOW });
  f.sql.exec(readFileSync(new URL('../drizzle/0142_noah_standing_purpose.sql', import.meta.url), 'utf8'));
  f.sql.exec(readFileSync(new URL('../drizzle/' + migration, import.meta.url), 'utf8'));
  await f.entrust();
  f.sql.exec("UPDATE noah_standing_agents SET purpose = 'earn'");
  const store = createEveEarnStore(f.db), calls = [], notices = [];
  const parts = { versionOf, call: async (agent, input) => {
    calls.push(agent.ref);
    if (options.fail) throw Error('private-error');
    return { output: real[agent.ref] ? await real[agent.ref](input) : output[agent.ref] };
  }, ...options.parts };
  const deps = { store, now: f.time, cipher: f.cipher, parts, uuid: f.uuid, open: async () => true,
    live: async (who) => who.ownerId === OWNER && who.agentId === AGENT && f.agentRow().state === 'on' && !options.revoked };
  const engine = createEveEarnEngine(deps);
  const tick = (e = engine) => e.advance(identity, f.time() + L.tickMs, async (at) => notices.push(at));
  const row = async () => (await store.list(OWNER, AGENT))[0];
  const data = async () => engine.read(await row());
  return { f, calls, notices, engine, tick, row, data, deps, store };
}

void test('415.1 閉じた設定では DB も本人確認も呼ばない', async () => {
  let reads = 0;
  const trap = () => { reads++; throw Error('unexpected'); };
  const e = createEveEarnEngine({ store: new Proxy({}, { get: trap }), parts: {}, cipher: {}, now: () => NOW,
    open: (owner) => eveEarnOpen(undefined, owner, trap), live: trap });
  assert.equal(await e.start(identity, a8, args), false);
  assert.equal(await e.advance(identity, NOW + 1, trap), false);
  assert.equal(await e.submit(identity, 'run', 'step', {}), false);
  assert.equal(reads, 0);
});

void test('415.2,3,8,9,10 既存の紹介を 1 工程ずつ、本人の返答・公開一式・成果・判断まで進める', async (t) => {
  const h = await setup(t);
  assert.equal(await h.engine.start(identity, a8, args), true);
  assert.equal(await h.engine.start(identity, a8, args), false);
  const answers = { apply: { affiliateUrl: 'https://px.a8.net/test' }, 'lp-host': { url: 'https://blog.example/lp' },
    'publish:blog': { url: 'https://blog.example/post' }, 'export:asp-a8': { csv } };
  const log = [];
  for (let turn = 0; turn < 40; turn++) {
    const { run } = await h.data();
    const pending = Object.values(run.steps).find((s) => s.state === 'owner');
    if (pending) {
      if (['lp-host', 'publish:blog'].includes(pending.id)) assert.equal(pending.prepared.status, 'prepared');
      assert.equal(await h.engine.submit({ ...identity, ownerId: OTHER }, run.runId, pending.id, { note: '済んだ' }), false);
      assert.equal(await h.engine.submit(identity, run.runId, pending.id, answers[pending.id] ?? { note: '済んだ' }), true);
      log.push(pending.id);
    } else if ((await h.row()).state === 'finished') break;
    else {
      const count = h.calls.length;
      assert.equal(await h.tick(), true, JSON.stringify(Object.keys(run.steps)));
      assert.ok(h.calls.length - count <= 1);
      assert.notEqual((await h.row()).state, 'stopped', h.calls.at(-1));
    }
    h.f.advance(MIN);
  }
  const { run } = await h.data();
  assert.equal((await h.row()).state, 'finished');
  assert.equal(run.steps.track.output.approvedYen, 1200);
  assert.equal(run.steps.decide.output.判断, '続ける');
  assert.equal(run.costYen, 0);
  assert.equal(new Set(h.calls).size, h.calls.length);
  assert.equal(log.length, 7);
  assert.equal(h.notices.length, log.length);
  assert.equal(await h.tick(), false);
  assert.doesNotMatch(JSON.stringify([await h.row(), h.notices]), /px\.a8|blog\.example|承認報酬|済んだ/u);
});

void test('415.3,6,8 同時の合図、再開、再利用停止、運転停止、期限切れ', async (t) => {
  const options = {};
  const h = await setup(t, options);
  await h.engine.start(identity, a8, args);
  await Promise.all([h.tick(), h.tick()]);
  assert.deepEqual(h.calls, ['eve-part:terms-reader']);
  await h.tick(createEveEarnEngine(h.deps));
  assert.equal(h.calls.length, 1, '人の番はモデルを起こさない');
  const before = await h.row();
  options.revoked = true;
  assert.equal(await h.tick(), false);
  options.revoked = false;
  assert.equal(await h.engine.advance(identity, h.f.time(), () => { throw Error('unexpected invocation'); }), false);
  h.f.sql.exec("UPDATE noah_standing_agents SET state = 'paused'");
  assert.equal(await h.tick(), false);
  assert.deepEqual(await h.row(), before);
});

void test('415.3 送信直後の中断と部品の失敗は呼び直さない', async (t) => {
  for (const fail of [true, false]) {
    const h = await setup(t, { fail });
    await h.engine.start(identity, a8, args);
    if (fail) await h.tick();
    else {
      const crash = createEveEarnEngine({ ...h.deps, store: { ...h.store, save: async () => { throw Error('crash'); } } });
      await assert.rejects(h.tick(crash), /crash/u);
      assert.ok((await h.row()).inFlight);
      h.f.advance(L.leaseStuckMs + 1);
      await h.tick();
    }
    assert.equal((await h.row()).state, 'stopped');
    assert.equal(await h.tick(), false);
    assert.equal(h.calls.length, 1);
    assert.doesNotMatch(JSON.stringify(await h.data()), /private-error/u);
  }
});

void test('415.8 未検証・版違い・費用が必要な部品は準備中', async (t) => {
  for (const version of [null, 'wrong-version', 'paid']) {
    const h = await setup(t, { parts: { versionOf: version === 'paid' ? versionOf : async () => version } });
    await h.engine.start(identity, { ...a8, steps: a8.steps.map((s) => s.agent ? { ...s, costYen: version === 'paid' ? 1 : 0 } : s) }, args);
    await h.tick();
    assert.equal((await h.row()).state, 'preparing');
    assert.equal(h.calls.length, 0);
  }
});

void test('415.9 返す形は 4 つだけ。本人情報や余分な列を受け取らない', () => {
  const signup = a8.steps.find((s) => s.id === 'signup:asp-a8');
  for (const value of [{ password: 'test' }, { apiKey: 'test' }, { note: '口座1234567' }, { note: '済んだ', extra: 1 }])
    assert.throws(() => eveEarnAnswer(signup, value));
  assert.throws(() => eveEarnAnswer(a8.steps.find((s) => s.id === 'export:asp-a8'), { csv: csv.replace('クリック', '口座番号') }));
  assert.throws(() => eveEarnAnswer(a8.steps.find((s) => s.id === 'publish:blog'), { url: 'https://a:b@example.com' }));
});

void test('415.11 最初の 58 通りを変換。金融は開始せず、他は本人待ちまたは準備中まで', async () => {
  const plans = noahPlanBlueprints(EVE_VERIFIED).filter((p) => !p.gaps.length);
  assert.equal(plans.length, 58);
  const parts = { versionOf, call: async (ref) => ({ output: output[ref.ref] }) };
  for (const p of plans) {
    const c = await eveEarnCombination(p, parts);
    assert.equal(c.blueprint, p.id);
    const run = eveNewRun(c, 'test-run', args, NOW);
    if (p.finance || p.hold) {
      assert.equal(await createEveEarnEngine({ open: () => { throw Error('unexpected invocation'); } }).start(identity, c, args), false);
      continue;
    }
    const first = eveReadySteps(c, run)[0];
    assert.ok(first);
    const next = await eveAdvanceRun(c, run, { ...parts, now: () => NOW, onlyStep: first.id });
    assert.equal(next.steps[first.id].state, 'done', p.id);
    const owner = eveReadySteps(c, next).find((s) => s.kind !== 'auto');
    if (owner) {
      const waiting = await eveAdvanceRun(c, next, { ...parts, now: () => NOW, onlyStep: owner.id });
      assert.equal(waiting.steps[owner.id].state, 'owner');
    } else {
      const pending = eveReadySteps(c, next)[0];
      const waiting = await eveAdvanceRun(c, next, { ...parts, versionOf: async () => '', now: () => NOW, onlyStep: pending.id });
      assert.equal(waiting.steps[pending.id].state, 'waiting');
    }
  }
});

void test('415.1,6 既存の予定・開始からだけ進める。再利用の停止を通らず、同じ日の知らせはまとめる', async (t) => {
  const h = await setup(t);
  const { f } = h;
  const wake = [], pushed = [];
  let stop = null;
  const engine = createNoahStandingEngine({
    store: f.store, cipher: f.cipher, now: f.time, uuid: f.uuid, spreadMs: 0, log() {},
    agents: { get: async (o, id) => f.agents.get(o + ':' + id) },
    runtime: { inspect: async () => f.rt.inspect, start: () => { throw Error('unexpected invocation'); }, poll: () => { throw Error('unexpected invocation'); } },
    closedRuns: async () => true, preflight: async () => stop,
    notify: async (_o, source) => pushed.push(source),
    earnEngine: {
      open: async () => true,
      advance: async (agent, until, notify) => {
        wake.push(agent.agentId);
        assert.ok(until <= f.time() + L.tickMs);
        await notify(f.time());
        return true;
      },
    },
  });
  for (const key of ['earn:first', 'earn:second']) {
    await f.message(OWNER, AGENT, '試験', key);
    await engine.tick();
  }
  assert.deepEqual(wake, [AGENT, AGENT]);
  assert.equal(f.count('noah_standing_messages', "kind = 'report'"), 1);
  assert.ok(pushed.length <= 1);
  assert.equal(f.agentRow().running_run_id, null);
  f.advance(MIN + 1);
  await engine.tick();
  assert.equal(wake.length, 3);
  stop = 'authorize';
  f.advance(DAY);
  await engine.tick();
  assert.equal(wake.length, 3);
  assert.equal(f.agentRow().state, 'attention');
});

void test('415.3 本人待ちを保存した直後に知らせが失敗しても、次の合図で同じ日付の分を 1 回届ける', async (t) => {
  const h = await setup(t);
  await h.engine.start(identity, a8, args);
  await h.tick();
  const at = h.f.time();
  await assert.rejects(h.engine.advance(identity, at + L.tickMs, async () => { throw Error('notice'); }), /notice/u);
  assert.ok(await h.store.pendingNotice(OWNER, AGENT));
  h.f.advance(DAY);
  await h.tick();
  assert.deepEqual(h.notices, [at]);
  assert.equal(await h.store.pendingNotice(OWNER, AGENT), null);
  assert.equal(h.calls.filter((ref) => ref === 'eve-part:terms-reader').length, 1);
});

void test('415.2 選んだ設計図から A8 のつなぎ目を組み、表示の検査を通してから公開一式を作る', async (t) => {
  const h = await setup(t);
  const plan = noahPlanBlueprints(EVE_VERIFIED).find((p) => p.id === 'affiliate:ai-tools:blog');
  const combo = await eveEarnCombination(plan, h.deps.parts);
  assert.ok(combo.steps.find((s) => s.id === 'lp-host').after.includes('disclose'));
  assert.equal(await h.engine.start(identity, combo, args), true);
  for (let n = 0; n < 44; n++) {
    const { run } = await h.data();
    if (run.steps.decide?.state === 'done') break;
    const pending = Object.values(run.steps).find((s) => s.state === 'owner');
    if (pending) {
      const given = pending.id === 'apply' ? { affiliateUrl: 'https://px.a8.net/test' }
        : pending.id.startsWith('export:') ? { csv }
        : pending.id === 'lp-host' || pending.id === 'publish:blog' ? { url: 'https://example.com/published' } : { note: '済んだ' };
      assert.equal(await h.engine.submit(identity, run.runId, pending.id, given), true);
    } else {
      assert.equal(await h.tick(), true);
      assert.notEqual((await h.row()).state, 'stopped', h.calls.at(-1));
    }
    h.f.advance(MIN);
  }
  const data = await h.data();
  assert.equal(data.run.steps.decide.output.判断, '続ける');
  assert.equal(data.run.steps.track.output.approvedYen, 1200);
  assert.doesNotMatch(JSON.stringify(data), /expectedPriceYen|expectedYen/u);
});

void test('415.6 リースの途中で停止・再開しても古い運転の版では呼出し印も完了も書けない', async (t) => {
  const h = await setup(t);
  const store = createEveEarnStore(h.f.db, h.f.agentRow().revision);
  assert.ok(await createEveEarnEngine({ ...h.deps, store }).start(identity, a8, args));
  const held = await store.claim(await h.row(), NOW, NOW + MIN);
  assert.ok(held);
  h.f.sql.exec("UPDATE noah_standing_agents SET state = 'paused', revision = revision + 1");
  assert.equal(await store.mark(held, 'research', NOW), false);
  h.f.sql.exec("UPDATE noah_standing_agents SET state = 'on', revision = revision + 1");
  assert.equal(await store.save(held, { state: 'finished', event: 'finished', stepId: null, reason: 'complete',
    payloadCipher: held.payloadCipher, now: NOW, nextAt: NOW }), false);
  assert.equal((await h.row()).state, 'running');
});

void test('415.3 切替の合図も専用の経路を通り、進めない時は待ちに戻して 1 回だけ終える', async (t) => {
  const { f } = await setup(t);
  let attempts = 0, starts = 0;
  const engine = createNoahStandingEngine({
    store: f.store, cipher: f.cipher, now: f.time, uuid: f.uuid, spreadMs: 0, log() {},
    agents: { get: async (o, id) => f.agents.get(o + ':' + id) },
    runtime: { inspect: async () => f.rt.inspect, start: () => { starts++; throw Error('unexpected invocation'); } },
    closedRuns: async () => true, preflight: async () => null,
    earnEngine: { open: async () => true, advance: async () => ++attempts === 2 },
  });
  await f.message(OWNER, AGENT, '試験', 'earn-switch:abc');
  const event = () => f.sql.prepare("SELECT * FROM noah_standing_events WHERE event_key = 'earn-switch:abc'").get();
  await engine.tick();
  assert.equal(attempts, 1);
  assert.equal(event().status, 'pending');
  assert.equal(event().not_before, f.time() + L.startRetryMs);
  assert.equal(f.agentRow().running_run_id, null);
  assert.equal(f.agentRow().run_count, 0);
  await engine.tick();
  assert.equal(attempts, 1);
  f.advance(L.startRetryMs);
  await engine.tick();
  assert.equal(event().status, 'done');
  assert.equal(f.agentRow().run_count, 1);
  await engine.tick();
  assert.equal(attempts, 2);
  assert.equal(starts, 0);
});

void test('415.3,6 直前の印を入れた間に閉じた時は未送信の印だけを外し、再開で 1 回進む', async (t) => {
  for (const mode of ['closed', 'paused', 'revoked', 'expired', 'unreadable']) {
    const h = await setup(t);
    assert.ok(await h.engine.start(identity, a8, args));
    let marked = false;
    const guarded = createEveEarnEngine({
      ...h.deps,
      open: async () => !marked || mode !== 'closed',
      live: async (who) => {
        if (marked && mode === 'unreadable') throw Error('unavailable');
        return (!marked || mode !== 'revoked') && h.deps.live(who);
      },
      store: { ...h.store, mark: async (...params) => {
        marked = await h.store.mark(...params);
        if (mode === 'paused') h.f.sql.exec("UPDATE noah_standing_agents SET state = 'paused', revision = revision + 1");
        if (mode === 'expired') h.f.advance(L.tickMs + 1);
        return marked;
      } },
    });
    assert.equal(await h.tick(guarded), false, mode);
    assert.equal(marked, true, mode);
    assert.deepEqual(h.calls, [], mode);
    if (mode === 'paused') h.f.sql.exec("UPDATE noah_standing_agents SET state = 'on', revision = revision + 1");
    const row = await h.row();
    assert.equal(row.inFlight, null, mode);
    assert.equal(row.leaseUntil, null, mode);
    assert.equal(row.state, 'running', mode);
    assert.ok(await h.tick(), mode);
    assert.deepEqual(h.calls, ['eve-part:terms-reader'], mode);
  }
});

void test('415.3 古い未送信の後片付けは同じ工程の新しい印を外せない', async (t) => {
  const h = await setup(t);
  await h.engine.start(identity, a8, args);
  const first = await h.store.claim(await h.row(), NOW, NOW + MIN);
  assert.ok(await h.store.mark(first, 'research', NOW));
  assert.equal(await h.store.releaseUnsent(first, 'other', NOW), false);
  assert.ok(await h.store.releaseUnsent(first, 'research', NOW));
  const second = await h.store.claim(await h.row(), NOW, NOW + MIN);
  assert.ok(await h.store.mark(second, 'research', NOW));
  assert.equal(await h.store.releaseUnsent(first, 'research', NOW), false);
  assert.equal((await h.row()).inFlight, 'research');
});
