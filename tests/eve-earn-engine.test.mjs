// 本物の SQLite と暗号、偽の時刻・モデルだけ。送信・公開はしない。
import test from 'node:test';
import { original } from './fixtures/noah/eve-verified.mjs';
import assert from 'node:assert/strict';
import { ownerScopeFor } from '../lib/owner-intent.ts';
import { createHash } from 'node:crypto';
import { readNoahArchive } from '../lib/noah-source-archive.ts';
import { readFileSync } from 'node:fs';
import { standingFixture, OWNER, OTHER, AGENT, DAY, MIN } from './fixtures/noah/standing.mjs';
import { createNoahStandingEngine } from '../lib/noah-standing-engine.ts';
import { NOAH_STANDING_LIMITS as L } from '../lib/noah-standing-contract.ts';
import { createEveEarnApi, eveEarnOpen } from '../lib/eve-earn-api.ts';
import { createEveButtonFlow, buttonPromise, eveButtonConsents } from '../lib/eve-earn-button-flow.ts';
import { createEveEarnEngine, eveEarnCombination, eveEarnAnswer, eveEarnPublication, eveEarnReusableApproval } from '../lib/eve-earn-engine.ts';
import { PROFILE_CONSENT_VERSION } from '../lib/noah-profile-contract.ts';
import { eveEarnConnections, eveEarnChoices, eveEarnOwned, eveEarnActive, eveEarnRegistration } from '../lib/eve-earn-selection.ts';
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
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jDsQAAAAASUVORK5CYII=', 'base64');
const output = {
  'eve-part:terms-reader': { requirements: [{}, {}, {}] },
  'eve-part:keyword-research': { topic: args.テーマ, keywords: ['料金', '使い方', 'サーバー', '始め方', 'セキュリティ'] },
  'eve-part:article-writer': [EVE_ARTICLE_LABEL, '# 題', '本文です。'.repeat(325), '[公式](' + EVE_AFFILIATE_PLACEHOLDER + ')'].join('\n\n'),
  'eve-part:eyecatch-image': { mime: 'image/png', bytes: png.length, sha256: createHash('sha256').update(png).digest('hex'), width: 1200, height: 630, alt: '題', base64: png.toString('base64') },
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
      if (['lp-host', 'publish:blog'].includes(pending.id)) {
        assert.equal(pending.prepared.status, 'prepared');
        const item = { row: await h.row(), ...await h.data() };
        const zip = await eveEarnPublication(item, pending.id);
        assert.ok(zip, pending.id);
        const files = new Map(readNoahArchive(zip).map(file => [file.name, Buffer.from(file.bytes)]));
        const links = [...files.get('index.html').toString().matchAll(/\bhref="([^"]*)"/gu)].map(([, href]) => href);
        assert.ok(links.length > 0);
        assert.deepEqual([...new Set(links)], ['https://px.a8.net/test']);
        assert.match(files.get('index.html').toString(), /PR/u);
        assert.deepEqual(files.get('eyecatch.png'), png);
        assert.ok(files.has('README.txt'));
        if (pending.id === 'publish:blog') assert.match(files.get('post.xml').toString(), /<wp:status>draft<\/wp:status>/u);
        assert.equal(await eveEarnPublication({ ...item, approvalRevoked: true }, pending.id), null);
        if (pending.id === 'publish:blog') {
          h.f.sql.exec(readFileSync(new URL('../drizzle/0147_eve_earn_consents.sql', import.meta.url), 'utf8'));
          const paper = await buttonPromise(false);
          await eveButtonConsents(h.f.db).agree(OWNER, paper.sheet.version, paper.text, h.f.time());
          let owner = OWNER, state = 'on', reuse = 'ok', open = true, revoked = false;
          const row = { button: true, agentId: AGENT, revision: 3, own: false, get state() { return state; } };
          let readyReads = 0, historyReads = 0;
          const agent = { ready: async () => { readyReads++; return true; }, buttonStatus: async () => ({ version: paper.sheet.version }) };
          const flow = createEveButtonFlow({ db: h.f.db, store: { purposeReady: async () => true,
            earnAgent: async who => who === OWNER ? row : null }, agent,
            open: async () => open, mandate: { open: async () => false }, facts: async () => ({ reuse, accounts: [] }),
            history: async () => { historyReads++; return [{ ...item, approvalRevoked: revoked || undefined }]; }, now: h.f.time });
          const api = createEveEarnApi({ setting: 'on', buttonSetting: await ownerScopeFor(OWNER), agent, button: flow, operator: async who => who === OWNER,
            authenticate: async () => { if (!owner) throw Error('UNAUTHORIZED'); return owner; }, agentAllows: async () => open });
          const get = revision => api(new Request('https://example.test/api/eve/earn?action=publication&revision=' + revision + '&runId=' + item.row.id + '&stepId=' + pending.id));
          const res = await get(3);
          assert.equal(res.status, 200);
          assert.equal(res.headers.get('cache-control'), 'private, no-store');
          assert.match(res.headers.get('content-disposition'), /attachment/u);
          assert.deepEqual(readNoahArchive(new Uint8Array(await res.arrayBuffer())).map(f => f.name), [...files.keys()]);
          assert.equal((await get(2)).status, 404);
          const beforeClosed = [readyReads, historyReads];
          owner = OTHER; assert.equal((await get(3)).status, 404);
          assert.deepEqual([readyReads, historyReads], beforeClosed);
          owner = null; assert.equal((await get(3)).status, 404);
          owner = OWNER; state = 'paused'; assert.equal((await get(3)).status, 404);
          state = 'on'; reuse = 'stopped'; assert.equal((await get(3)).status, 404);
          reuse = 'ok'; revoked = true; assert.equal((await get(3)).status, 404);
          revoked = false; open = false; const beforeEngineClosed = [readyReads, historyReads];
          assert.equal((await get(3)).status, 404);
          assert.deepEqual([readyReads, historyReads], beforeEngineClosed);
        }
      }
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
  const previous = { row: await h.row(), ...await h.data() };
  assert.ok(await h.engine.start(identity, a8, args));
  const nextRow = () => h.store.list(OWNER, AGENT).then(rows => rows.at(-1));
  const nextData = async () => ({ row: await nextRow(), ...await h.engine.read(await nextRow()) });
  const apply = a8.steps.find(s => s.id === 'apply');
  for (let n = 0; n < 30; n++) {
    const next = await nextData();
    if (next.run.steps.apply?.state === 'done') break;
    const pending = Object.values(next.run.steps).find(s => s.state === 'owner');
    if (pending) {
      assert.notEqual(pending.id, 'apply', '同じ案件を再申請しない');
      await h.engine.submit(identity, next.row.id, pending.id, { note: '済んだ' });
    } else assert.ok(await h.tick());
    h.f.advance(MIN);
  }
  const next = await nextData();
  assert.equal(next.run.steps.apply.state, 'done');
  assert.equal(next.run.steps.apply.approvalFrom, previous.row.id);
  assert.equal(next.run.steps.apply.output.affiliateUrl, 'https://px.a8.net/test');
  assert.equal(next.run.owner.some(o => o.step === 'apply'), false);
  const different = structuredClone(next);
  different.run.steps.offers.output.chosen = 'different-offer';
  different.run.steps.offers.output.offers.push({ id: 'different-offer' });
  assert.equal(eveEarnReusableApproval(apply, different, [previous]), undefined);
  assert.equal(eveEarnReusableApproval(apply, next, [{ ...previous, approvalRevoked: true }]), undefined);
  assert.equal(await h.engine.revokeApproval({ ...identity, ownerId: OTHER }, next.row.id, next.row.revision), false);
  assert.ok(await h.engine.revokeApproval(identity, next.row.id, next.row.revision));
  assert.equal((await nextData()).approvalRevoked, true);
  assert.equal((await nextRow()).state, 'stopped');
  assert.equal(await h.engine.revokeApproval(identity, next.row.id, next.row.revision), false);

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
  const plans = noahPlanBlueprints(original).filter((p) => !p.gaps.length);
  assert.equal(plans.length, 58);
  const current = new Set(noahPlanBlueprints(EVE_VERIFIED).filter((p) => !p.gaps.length).map((p) => p.id));
  assert.ok(plans.every((p) => current.has(p.id)));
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


async function selection(t, connected = []) {
  const h = await setup(t, { parts: { call: async ({ ref }) => {
    h.calls.push(ref);
    if (!output[ref]) throw Error('unexpected part');
    return { output: output[ref] };
  } } });
  const engine = createEveEarnEngine({ ...h.deps, accounts: async () => connected });
  const all = async () => Promise.all((await h.store.list(OWNER, AGENT)).map(async (row) => ({ row, ...await engine.read(row) })));
  const tick = async () => {
    const count = h.calls.length;
    const result = await h.tick(engine);
    assert.ok(h.calls.length - count <= 1);
    h.f.advance(MIN);
    return result;
  };
  return { ...h, engine, all, tick };
}

void test('415.4 既存の式の上位 3 つ。金融・後回し・部品不足・停止済みの回を飛ばす', async (t) => {
  for (const connected of [[], ['hosting', 'asp-a8']]) {
    const owned = new Set(connected);
    const wanted = noahPlanBlueprints(EVE_VERIFIED, owned).filter((p) => !p.finance && !p.hold && !p.gaps.length);
    assert.deepEqual(eveEarnChoices(owned).map((p) => p.id), wanted.slice(0, 3).map((p) => p.id));
    const rows = wanted.slice(0, 2).map((p, n) => ({ blueprintId: p.id, state: n ? 'owner' : 'stopped' }));
    assert.deepEqual(eveEarnChoices(owned, rows).map((p) => p.id), wanted.slice(2, 4).map((p) => p.id));
    const h = await selection(t, connected);
    await h.tick();
    const history = await h.all();
    assert.equal(history.length, 3);
    assert.deepEqual(history.map((r) => r.row.blueprintId).sort(), wanted.slice(0, 3).map((p) => p.id).sort());
    if (connected.length) for (const { combination } of history) {
      assert.ok(!combination.steps.some((s) => s.id.startsWith('signup:') || s.id.startsWith('rules:')));
    }
  }
});
void test('415.4,5 1 つが登録待ちでも別の回が進み、同じ登録は現在・後続の回で共有する', async (t) => {
  const h = await selection(t);
  const pending = (history) => history.filter((r) => r.run.steps['signup:hosting']?.state === 'owner');
  let history = [];
  for (let n = 0; n < 10 && !pending(history).length; n++) {
    await h.tick();
    history = await h.all();
  }
  const [first] = pending(history);
  assert.ok(first);
  const done = (items) => items.filter((r) => r.row.id !== first.row.id)
    .flatMap((r) => Object.values(r.run.steps)).filter((s) => s.state === 'done').length;
  const count = done(history);
  for (let n = 0; n < 5; n++) await h.tick();
  history = await h.all();
  assert.equal(pending(history).length, 1);
  assert.ok(done(history) > count);
  const sharedWait = (items) => items.filter(r => r.row.id !== first.row.id && r.row.state === 'preparing'
    && eveReadySteps(r.combination, r.run).some(s => s.id === 'signup:hosting'));
  for (let n = 0; n < 18 && !sharedWait(history).length; n++) { await h.tick(); history = await h.all(); }
  const waiting = sharedWait(history);
  assert.ok(waiting.length > 0);
  assert.ok(waiting.every(r => r.row.nextAt > h.f.time()));
  assert.ok(await h.engine.submit(identity, first.row.id, 'signup:hosting', { note: '済んだ' }));
  const awakened = await h.all();
  for (const other of waiting) assert.equal(awakened.find(r => r.row.id === other.row.id).row.nextAt, h.f.time());
  for (let n = 0; n < 9; n++) {
    h.f.advance(DAY);
    await h.tick();
    history = await h.all();
    assert.equal(pending(history).length, 0);
    if (history.every((r) => r.run.steps['signup:hosting']?.state === 'done')) break;
  }
  assert.ok(history.every((r) => r.run.steps['signup:hosting']?.state === 'done'));
  assert.equal(history.flatMap((r) => r.run.owner.filter((v) => v.step === 'signup:hosting')).length, 1);
  const owned = eveEarnOwned([], history);
  assert.deepEqual([...owned], ['hosting']);
  assert.ok(eveEarnChoices(owned).every((p) => p.steps.every((s) => s.id !== 'signup:hosting')));
});
void test('415.1,6 閉じた人・再利用の停止中は接続先を読まず候補も作らない', async (t) => {
  const h = await selection(t);
  for (const gate of ['open', 'live']) {
    const engine = createEveEarnEngine({ ...h.deps, [gate]: async () => false, accounts: () => assert.fail() });
    assert.equal(await engine.advance(identity, NOW + MIN, () => assert.fail()), false);
  }
  const unreadable = createEveEarnEngine({ ...h.deps, accounts: async () => { throw Error('offline'); } });
  assert.equal(await unreadable.advance(identity, NOW + MIN, () => assert.fail()), false);
  assert.deepEqual(await h.all(), []);
  assert.deepEqual(h.calls, []);
});

void test('415.7 実際の公開 10 件と 14 日で停止。理由を残し同じ合図では次の 1 回の用意だけをする', async (t) => {
  const h = await selection(t);
  const plans = noahPlanBlueprints(EVE_VERIFIED).filter((p) => !p.finance && !p.hold && !p.gaps.length);
  const combo = await eveEarnCombination(plans[0], h.deps.parts);
  for (let i = 0; i < 10; i++) {
    assert.ok(await h.engine.start(identity, combo, args));
    const row = (await h.store.list(OWNER, AGENT)).find(eveEarnActive);
    const held = await h.store.claim(row, h.f.time(), h.f.time() + MIN);
    const data = await h.engine.read(held);
    const at = new Date(h.f.time()).toISOString();
    const out = { url: 'https://example.org/test/' + i, publishedBy: 'owner' };
    const csvText = '日付,クリック,発生,承認,承認報酬\n' + at.slice(0, 10) + ',1,0,0,0\n';
    const results = eveReadResults({ csv: csvText });
    for (const step of combo.steps) {
      if (i === 9 && ['decide', 'payout'].includes(step.id)) continue;
      const output = step.id === 'publish:blog' ? out : step.id === 'track' ? results
        : step.id === 'export:asp-a8' ? { csv: csvText } : {};
      data.run.steps[step.id] = { id: step.id, at, state: 'done', output, costYen: 0, ms: 0, reason: '試験' };
    }
    data.run.owner.push({ step: 'publish:blog', at, sha256: 'a'.repeat(64) });
    const aad = ['eve-earn-run/1', row.agentId, row.id, row.blueprintId, row.combinationVersion].join('\0');
    assert.ok(await h.store.save(held, {
      state: i < 9 ? 'finished' : 'running', event: i < 9 ? 'finished' : 'advanced', reason: 'measured',
      stepId: 'track', now: h.f.time(), nextAt: h.f.time(), payloadCipher: await h.f.cipher.seal(OWNER, aad, data),
    }));
    h.f.advance(DAY);
  }
  h.f.advance(4 * DAY);
  assert.ok(await h.tick());
  const history = await h.all();
  const stopped = history.filter((h) => h.row.state === 'stopped');
  assert.equal(stopped.length, 1);
  assert.equal(stopped[0].row.blueprintId, plans[0].id);
  assert.equal(stopped[0].run.steps.decide.output.判断, '止める');
  assert.equal(stopped[0].ledger.outputs, 10);
  assert.equal(stopped[0].ledger.approvedYen, 0);
  assert.equal(stopped[0].ledger.allowanceYen, 0);
  const event = h.f.sql.prepare("SELECT reason FROM noah_standing_blueprint_events WHERE event = 'stopped'").get();
  assert.ok(event.reason.length && !event.reason.includes('\n'));
  assert.deepEqual(history.filter((h) => eveEarnActive(h.row)).map((h) => h.row.blueprintId).sort(),
    plans.slice(1, 4).map((p) => p.id).sort());
  assert.equal(h.calls.length, 0);
  await h.tick();
  assert.equal((await h.all()).filter((h) => h.row.blueprintId === plans[0].id).length, 10);
});

void test('415.5 同じ ASP の同じ掲載媒体の登録だけを共有し、別媒体と個別の提携申請は共有しない', async (t) => {
  const h = await selection(t, ['hosting', 'asp-a8']);
  await h.tick();
  const id = 'media:asp-a8';
  const waiting = (all) => all.filter((h) => h.run.steps[id]?.state === 'owner');
  const [first] = waiting(await h.all());
  assert.ok(first);
  await h.tick();
  await h.tick();
  assert.equal(waiting(await h.all()).length, 1);
  assert.ok(await h.engine.submit(identity, first.row.id, id, { note: '済んだ' }));
  const [done] = (await h.all()).filter((h) => h.row.id === first.row.id);
  const media = done.combination.steps.find((s) => s.id === id);
  const apply = done.combination.steps.find((s) => s.id === 'apply');
  const other = { ...first.row, blueprintId: 'affiliate:ai-tools:other-channel', id: 'other' };
  assert.equal(eveEarnRegistration(media, other, [done], new Set()), 'ask');
  assert.equal(eveEarnRegistration(apply, first.row, [done], new Set()), 'other');
  for (let n = 0; n < 8; n++) {
    h.f.advance(DAY);
    await h.tick();
    const all = await h.all();
    assert.equal(waiting(all).length, 0);
    if (all.every((r) => r.run.steps[id]?.state === 'done')) break;
  }
  const all = await h.all();
  assert.equal(all.filter((r) => r.run.steps[id]?.state === 'done').length, 3);
  assert.equal(all.flatMap((r) => r.run.owner.filter((o) => o.step === id)).length, 1);
});

void test('415.5 SNS に接続していない本人でも、以前に返した hosting と A8 の完了印を次の選択に使う', async (t) => {
  const h = await selection(t);
  const combo = await eveEarnCombination(eveEarnChoices(new Set())[0], h.deps.parts);
  assert.ok(await h.engine.start(identity, combo, args));
  // 本人がすでに持っている口も、登録の工程で本人が済んだと確かめてから使う。
  const single = createEveEarnEngine(h.deps);
  for (const id of ['signup:hosting', 'signup:asp-a8']) {
    for (let i = 0; i < 6; i++) {
      const [current] = await h.all();
      if (current.run.steps[id]?.state === 'owner') break;
      await single.advance(identity, h.f.time() + MIN, async () => {});
    }
    const [current] = await h.all();
    assert.ok(await single.submit(identity, current.row.id, id, { note: '済んだ' }));
  }
  const [old] = await h.all();
  const held = await h.store.claim(old.row, h.f.time(), h.f.time() + MIN);
  assert.ok(await h.store.save(held, { state: 'stopped', event: 'stopped', reason: 'test', stepId: null,
    nextAt: h.f.time(), now: h.f.time(), payloadCipher: old.row.payloadCipher }));
  // サーバーと同じく接続先一覧には A8 も hosting もない。新しいエンジンで本人の保存済み履歴を読む。
  const fresh = createEveEarnEngine({ ...h.deps, accounts: async () => [] });
  await fresh.advance(identity, h.f.time() + MIN, async () => {});
  const active = (await h.all()).filter((r) => eveEarnActive(r.row));
  assert.equal(active.length, 3);
  for (const { combination } of active) {
    assert.ok(!combination.steps.some((s) => ['signup:hosting', 'signup:asp-a8'].includes(s.id)));
    assert.ok(combination.steps.some((s) => s.id === 'media:asp-a8'));
    assert.ok(combination.steps.some((s) => s.id === 'apply'));
  }
});

void test('415.5 他の本人や登録中の口は数えない。SNS 以外も既存の登録の状態が ready の時だけ使う', async () => {
  const profile = { reuseEnabled: true, paused: false, consents: [{ version: PROFILE_CONSENT_VERSION, action: 'save' }] };
  const sns = async (owner) => {
    assert.equal(owner, OWNER);
    return [{ provider: 'x', status: 'active' }, { provider: 'youtube', status: 'expired' }];
  };
  const registration = (owner) => {
    assert.equal(owner, OWNER);
    return {
      providers: ['asp-a8', 'hosting', 'asp-other'].map((id) => ({ id, requiresAccount: true })),
      accountStates: async (_request, providers) => {
        assert.deepEqual(providers.map((p) => p.id), ['asp-a8', 'hosting']);
        return { 'asp-a8': 'ready', hosting: 'pending', 'asp-other': 'ready' };
      },
    };
  };
  const ids = await eveEarnConnections(OWNER, profile, sns, registration);
  assert.deepEqual(ids, ['x', 'asp-a8']);
  const choice = eveEarnChoices(new Set(ids))[0];
  assert.ok(!choice.steps.some((s) => s.id === 'signup:asp-a8'));
  for (const disabled of [null, { ...profile, paused: true }, { ...profile, reuseEnabled: false }, { ...profile, consents: [] }]) {
    assert.deepEqual(await eveEarnConnections(OWNER, disabled, () => assert.fail('sns'), () => assert.fail('registration')), []);
  }
});

void test('415.6,10 gig は委任状がなければ作らず、失効した回も工程を進めない', async (t) => {
  const { engine, tick, row, calls, deps } = await setup(t);
  const gig = { ...a8, blueprint: 'gig:writing:coconala' };
  assert.equal(await engine.start(identity, gig, args), false);
  assert.equal(await row(), undefined);
  let active = true;
  const granted = createEveEarnEngine({ ...deps, gigAllowed: async (who) => active && who.ownerId === OWNER && who.agentId === AGENT });
  assert.equal(await granted.start(identity, gig, args), true);
  active = false;
  const before = await row();
  assert.equal(await tick(granted), false);
  assert.deepEqual(await row(), before);
  assert.deepEqual(calls, []);
});

void test('本人の番は公開できる本文だけを返す。古い回に混ざったメール・URL・CSV・見込みも除く', async () => {
  const { eveEarnMaterial } = await import('../lib/eve-earn-engine.ts');
  const { eveButtonProgress } = await import('../lib/eve-earn-button-flow.ts');
  const sample = (prepared) => eveButtonProgress([{
    row: { state: 'owner', blueprintId: 'affiliate:test:blog', id: 'test' },
    run: { steps: { publish: { state: 'owner', prepared } } },
    combination: { title: '試験', steps: [{ id: 'publish', kind: 'auto', label: '公開', reason: '本人の確認', capability: 'publish.blog' }] },
  }]).turns[0];
  for (const extra of [
    { html: '<a href="https://private.example/?email=sample@example.test">公開</a>' },
    { html: '<p>sample@example.test</p>' }, { text: '連絡 sample%2540example.test' },
    { text: 'https://private.example/path' }, { text: '電話 090-1111-2222' }, { text: '口座番号 7654321' },
    { instructions: [csv] }, { text: '見込み額は10000円' }, { text: '<img src=x>' },
  ]) {
    const value = { status: 'prepared', ...extra };
    const visible = JSON.stringify(sample(value));
    assert.doesNotMatch(visible, /private|sample|1111|7654321|10000|クリック|<img/u);
    if (!extra.html?.includes('href')) assert.equal(eveEarnMaterial(value), undefined);
  }
  assert.equal(sample({ status: 'prepared', html: '<p>試験の本文</p>' }).material, '試験の本文');
});

void test('NOAH_STANDING が本人に閉じている時は EVE_EARN_ENGINE が開いていても部品・回・知らせを動かさない', async (t) => {
  const h = await setup(t);
  await h.engine.start(identity, a8, args);
  const before = await h.store.list(OWNER, AGENT);
  const { f } = h;
  const engine = createNoahStandingEngine({
    store: f.store, cipher: f.cipher, now: f.time, uuid: f.uuid, spreadMs: 0, log() {},
    allows: async owner => { assert.equal(owner, OWNER); return false; },
    agents: { get: () => assert.fail('agent') },
    runtime: { inspect: () => assert.fail('inspect'), start: () => assert.fail('start'), poll: () => assert.fail('poll') },
    closedRuns: async () => true, preflight: () => assert.fail('preflight'),
    notify: () => assert.fail('notify'),
    earnEngine: { open: async () => true, advance: () => assert.fail('earn step') },
  });
  await f.message(OWNER, AGENT, '試験', 'earn:closed-standing');
  await engine.tick();
  assert.deepEqual(await h.store.list(OWNER, AGENT), before);
  assert.deepEqual(h.calls, []);
  assert.deepEqual(h.notices, []);
});
