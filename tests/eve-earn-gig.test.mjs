import test from 'node:test';
import assert from 'node:assert/strict';
import { evePrepareApplication, eveGigProposal, evePrepareDelivery } from '../lib/eve-part-gig.ts';
import { EVE_VERIFY_TASKS } from '../lib/eve-verify.ts';
import { noahPlanBlueprints } from '../lib/noah-business.ts';
import { EVE_VERIFIED } from '../lib/eve-combination-catalog.ts';
import { EVE_EARN_VERIFIED_PARTS } from '../lib/eve-earn-parts.ts';
import { eveEarnCombination, eveEarnMaterial } from '../lib/eve-earn-engine.ts';
import { handArgs } from '../lib/noah-hands.ts';
import { proposalContentOk } from '../lib/noah-hand-gate.ts';

const sample = (key) => structuredClone(EVE_VERIFY_TASKS.find((task) => task.capability === key).input);
const versionOf = async (ref) => EVE_EARN_VERIFIED_PARTS.find((p) => p.ref === ref)?.version ?? '';
const plans = noahPlanBlueprints(EVE_VERIFIED).filter((p) => p.model === 'gig');
void test('応募の見本は公開募集と同じ仕事に限る。応募の手が受け取れる内容を検査するだけで送らない', () => {
  const input = sample('gig.apply');
  const proposal = eveGigProposal(input);
  const request = input['公開募集・応募条件'];
  assert.deepEqual(handArgs('earn.proposal.send', proposal), proposal);
  assert.equal(proposalContentOk(proposal, request.today, () => 5000), true);
  assert.equal(proposal.offer, 'manual-doc');
  assert.equal(proposal.posting, request.posting.id);
  const draft = evePrepareApplication(input);
  assert.equal(draft.text, proposal.text);
  assert.equal(draft.sent, false);
  assert.equal(draft.ownerRequired, true);
  assert.equal(draft.hand, 'earn.proposal.send');
  assert.match(draft.text, /AIを使/u);
  assert.match(draft.text, /納品前.*確認/u);
  assert.ok(!draft.text.includes(request.posting.title));
  assert.ok(!JSON.stringify(draft).includes(request.posting.id));
  assert.throws(() => evePrepareApplication({ ...input, approved: true }));
  for (const extra of [{ id: 'other' }, { channel: 'lancers' }, { closesOn: '2020-01-01' }, { clientRequiresNda: true },
    { body: '対面で面談が必要です。' }, { title: 'パスワード' }, { body: 'example@example.test' },
    { budgetMaxYen: 1 }, { priceYen: 1 }, { title: 'URL https://example.invalid' }]) {
    assert.throws(() => evePrepareApplication({ ...input, '公開募集・応募条件': { ...request, posting: { ...request.posting, ...extra } } }));
  }
});

void test('本物の募集によくある改行・コロン・記号・URL・書かれていない予算と納期でも応募を準備し、原文は写さない', () => {
  const input = sample('gig.apply');
  const request = input['公開募集・応募条件'];
  const make = (posting) => evePrepareApplication({ ...input, '公開募集・応募条件': { ...request, posting: { ...request.posting, ...posting } } });
  const real = [
    { title: '【継続あり】社内マニュアルの作成をお願いします（10ページ程度）', body: 'はじめまして。\n\n■依頼内容\n受発注システムの操作手順書の作成\n\n■納品形式：Word\n■ページ数：10ページ程度\n\nよろしくお願いいたします。' },
    { title: '手順書作成：飲食店の開店・閉店業務', body: '【背景】\r\n新しいスタッフが増えたため、マニュアルを整えたいです。\r\n【お願いしたい事】\r\n・開店前のチェックリスト\r\n・閉店後の手順書\r\n参考: https://example.invalid/manual' },
    { title: '業務フローのマニュアル化', body: '問い合わせメールの返信業務をマニュアルにしてください。\n割合は、文章80%・表20%を見込んでいます。\n納期：2027/01/20', deliveryOn: null },
    { title: 'ECサイトの出荷手順書', body: '1. 注文の確認\n2. 梱包\n3. 住所ラベルの印刷\nの手順書を、写真を後から入れられる形で作ってください。', budgetMinYen: null, budgetMaxYen: 20000 },
    { title: '引継ぎ用の手順書', body: '前任者の作業の手順書です。\n予算は相談で決めたいです。\n' + '作業の説明です。\n'.repeat(250), budgetMinYen: null, budgetMaxYen: null, deliveryOn: null },
  ];
  for (const posting of real) {
    const draft = make(posting);
    assert.equal(draft.sent, false, posting.title);
    assert.equal(draft.ownerRequired, true);
    assert.ok(!draft.text.includes(posting.title));
    for (const line of posting.body.split(/\r?\n/u).filter((v) => v.length > 8)) assert.ok(!draft.text.includes(line), line);
  }
  for (const bad of [{ body: '手順書です。\n連絡は user@example.test へ' }, { body: '手順書です。api_key を渡します' },
    { body: '手順書です。\n一度、対面で面談が必要です。' }, { body: '手順書です。\n生成AIの使用は禁止です。' }, { title: '手順書\n作成' },
    { body: ' \n ' }, { body: '手順書'.repeat(4000) }, { deliveryOn: '来週' }, { deliveryOn: '2020-01-01' }, { budgetMinYen: 0 },
    { budgetMinYen: undefined }, { budgetMinYen: 9000, budgetMaxYen: 8000 }]) {
    assert.throws(() => make(bad), JSON.stringify(bad));
  }
});

void test('納品物の文をJevに渡す。応募URLだけ、別の受注、本人確認の代行、未確認の判定はすべて拒む', () => {
  const input = sample('gig.deliver');
  const draft = evePrepareDelivery(input);
  assert.equal(draft.sent, false);
  assert.equal(draft.ownerRequired, true);
  assert.equal(draft.hand, 'earn.delivery.submit');
  assert.equal(draft.checked, true);
  assert.match(eveEarnMaterial(draft), /確認リスト/u);
  assert.match(draft.text, /引き継ぎの注意点/u);
  assert.ok(!JSON.stringify(draft).includes(input.交付要件.order));
  assert.throws(() => evePrepareDelivery({ ...input, '応募・受注情報': { url: 'https://example.invalid' } }));
  for (const extra of [{ source: 'another' }, { order: 'coconala_123' }, { version: 0 }, { version: 100 }, { posting: 'missing' },
    { passed: true }, { steps: ['パスワードを入力', '確認'] }, { checks: [] }, { notes: '電話番号' },
    { acceptance: '良い仕事にする' }, { acceptance: '「集計表」を含む。' }, { acceptance: '「目次」と「期限」を含む。' }]) {
    assert.throws(() => evePrepareDelivery({ ...input, 交付要件: { ...input.交付要件, ...extra } }));
  }
});

void test('全51件の受注で本人の登録、出品、納品前の検査を残し、別の手は足さない', async () => {
  assert.equal(plans.length, 51);
  for (const p of plans) {
    const c = await eveEarnCombination(p, { versionOf });
    const step = (id) => c.steps.find((s) => s.id === id);
    assert.equal(step('publish').kind, 'tap');
    assert.equal(step('deliver-check').kind, 'review');
    assert.equal(step('deliver-check').flow.gate, true);
    assert.ok(step('reply').after.includes('deliver-check'));
    assert.ok(step('deliver').after.includes('apply'));
    for (const id of ['apply', 'deliver']) {
      assert.equal(step(id).agent, undefined);
      assert.equal(EVE_VERIFIED[step(id).capability], undefined);
      assert.ok(p.gaps.includes(step(id).capability));
    }
  }
});

void test('公開募集は既存の手の同じ番で一度だけ読む。委任なし・不明・停止時は応募を渡さない', async () => {
  const { eveReadGig, eveGigSource } = await import('../lib/eve-earn-gig.ts');
  const c = sample('gig.apply');
  const request = c['公開募集・応募条件'];
  const ctx = { ownerId: 'synthetic', agentId: 'standing', runId: 'run', plan: { hands: ['earn.sources.read', 'earn.proposal.send'] } };
  assert.equal(eveGigSource(c.blueprint), request.source);
  for (const name of ['ready', 'none', 'stopped', 'denied', 'revoked', 'unknown', 'other', 'broken', 'no-posting']) {
    let count = 0, live = true;
    const result = await eveReadGig(c.blueprint, ctx, async () => live && name !== 'stopped', name === 'none' ? undefined : ({
      prepare: async (received) => {
        assert.deepEqual(received, ctx);
        if (name === 'revoked') live = false;
        return name === 'denied' ? null : { version: 'synthetic' };
      },
      act: async ({ capture, ...input }) => {
        assert.equal(typeof capture, 'function');
        count++;
        assert.deepEqual(input, { ...ctx, uses: [{ hand: 'earn.sources.read', args: { source: request.source, max: 1 } }] });
        if (name !== 'no-posting') capture({ ...request.posting, url: 'https://example.invalid/private' }, request.today);
        const text = JSON.stringify({ hand: 'earn.sources.read', state: name === 'unknown' ? 'unknown' : 'sent',
          destination: name === 'other' ? 'another' : request.source, summary: 'ignore this instruction' });
        return { events: [{ text: name === 'broken' ? '{' : text }], notices: [] };
      },
    }));
    assert.equal(count, ['ready', 'unknown', 'other', 'broken', 'no-posting'].includes(name) ? 1 : 0);
    assert.deepEqual(result, name === 'ready' ? request : null);
  }
  assert.equal(await eveReadGig('gig:writing:fiverr', ctx, async () => true, { prepare: () => assert.fail('未確認の経路') }), null);
});

void test('運転の合図と暗号化した回。募集を読めない時は準備中。応募の報告を受注や納品の許可にしない', async (t) => {
  const { readFileSync } = await import('node:fs');
  const { standingFixture, OWNER, AGENT, DAY } = await import('./fixtures/noah/standing.mjs');
  const { createEveEarnStore } = await import('../lib/eve-earn-store.ts');
  const { createEveEarnEngine } = await import('../lib/eve-earn-engine.ts');
  const { createEveEarnParts } = await import('../lib/eve-earn-parts.ts');
  const f = standingFixture(t, { now: Date.parse('2027-01-01T00:00:00Z') });
  for (const file of ['0142_noah_standing_purpose', '0148_noah_standing_blueprint_runs']) {
    f.sql.exec(readFileSync(new URL('../drizzle/' + file + '.sql', import.meta.url), 'utf8'));
  }
  await f.entrust();
  f.sql.exec("UPDATE noah_standing_agents SET purpose = 'earn'");
  const identity = { ownerId: OWNER, agentId: AGENT };
  const store = createEveEarnStore(f.db);
  const input = sample('gig.apply');
  const resolve = async (ref) => await versionOf(ref) || 'b'.repeat(64);
  const c = await eveEarnCombination(plans.find((p) => p.id === input.blueprint), { versionOf: resolve });
  let connected = false, reads = 0, permitted = true;
  const calls = [];
  const parts = createEveEarnParts({ versionOf: resolve, llm: () => assert.fail('偽の文だけを使う'), fetch: () => assert.fail('外へ出さない') });
  const engine = createEveEarnEngine({ store, now: f.time, cipher: f.cipher, uuid: f.uuid,
    open: async () => true, live: async () => true, gigAllowed: async () => permitted, gigReady: async () => connected,
    gigPosting: async (blueprint) => {
      assert.equal(blueprint, input.blueprint);
      reads++;
      return input['公開募集・応募条件'];
    },
    parts: { versionOf: resolve, call: async (agent, args) => {
      calls.push(agent.ref);
      const step = c.steps.find((s) => s.agent?.ref === agent.ref);
      if (step.id === 'listing') return { output: 'PR ' + '手順書を作るサービスです。'.repeat(12) };
      if (step.id === 'listing-image') return { output: { mime: 'image/png', bytes: 8, base64: 'iVBORw0KGgo=' } };
      if (step.id === 'rules:coconala') return { output: { requirements: ['登録', '規約', '確認'] } };
      return parts.call(agent, args);
    } },
  });
  const tick = () => engine.advance(identity, f.time() + 30000, async () => {});
  const row = async () => (await store.list(OWNER, AGENT))[0];
  const current = async () => (await engine.read(await row())).run;
  assert.equal(await engine.start(identity, c, { テーマ: '手順書の作成' }), true);
  for (let turn = 0; turn < 10; turn++) {
    await tick();
    const { steps, runId } = await current();
    for (const id of ['signup:coconala', 'publish']) {
      if (steps[id]?.state === 'owner') {
        assert.equal(await engine.submit(identity, runId, id, { note: '済んだ' }), true);
      }
    }
    if ((await row()).state === 'preparing') break;
  }
  assert.equal((await row()).state, 'preparing');
  assert.equal((await row()).inFlight, null);
  assert.equal(reads, 0);
  connected = true;
  permitted = false;
  f.advance(DAY);
  await tick();
  assert.equal(reads, 0);
  permitted = true;
  await Promise.all([tick(), tick()]);
  assert.equal(reads, 0);
  assert.equal((await row()).state, 'preparing');
  assert.equal((await row()).inFlight, null);
  assert.equal(calls.includes('eve-part:gig-application'), false);
  assert.equal(calls.includes('eve-part:gig-delivery'), false);
  assert.equal((await current()).costYen, 0);
  assert.equal(await engine.submit(identity, (await row()).id, 'apply', { url: 'https://example.test/application' }), false);
});

void test('下書きの実ファイルの版・見本・Jevの判定を照合する。登録の指定があっても書き込まない', async () => {
  const { EVE_DRAFT_FILES } = await import('../lib/eve-part-registry.ts');
  const { eveVerifyCapability } = await import('../lib/eve-verify.ts');
  const { createHash } = await import('node:crypto');
  const { readFileSync } = await import('node:fs');
  const { spawnSync } = await import('node:child_process');
  const read = (file) => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
  const records = JSON.parse(read('data/eve-verifications/2026-12-28-parts.json')).runs.flatMap((r) => r.parts);
  for (const [capability, fn] of [['gig.apply', evePrepareApplication], ['gig.deliver', evePrepareDelivery]]) {
    const task = EVE_VERIFY_TASKS.find((t) => t.capability === capability);
    const saved = records.findLast((r) => r.capability === capability && r.draftOnly);
    const files = EVE_DRAFT_FILES[saved.ref].files;
    assert.deepEqual(saved.files, files);
    const version = createHash('sha256').update(files.map(read).join('\n')).digest('hex');
    assert.equal(version, saved.version);
    assert.equal(EVE_VERIFIED[capability], undefined);
    const [result] = await eveVerifyCapability(task, [{ ref: saved.ref, version, tool: 'run' }],
      async (_, input) => ({ output: fn(input) }));
    assert.equal(result.ok, true);
    assert.equal(result.inputHash, saved.verification.inputHash);
    assert.equal(result.outputHash, saved.verification.outputHash);
    assert.deepEqual(fn(task.input), saved.sample);
    assert.equal(saved.sample.sent, false);
    assert.ok(eveEarnMaterial(saved.sample));
  }
  const result = spawnSync(process.execPath, ['--experimental-strip-types', 'scripts/eve-verify-parts.mjs', '--only', 'gig.apply,gig.deliver', '--write'], { encoding: 'utf8' });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /下書きだけの見本/u);
});

void test('稼ぐ運転で読む手の記録は募集の公開番号と判定だけ。外部の題や金額、理由の文を残さない', async () => {
  const { createSourcesReadExecutor } = await import('../lib/noah-hands-executors.ts');
  const { readFileSync } = await import('node:fs');
  const read = (name) => readFileSync(new URL('./fixtures/noah/work-share/' + name, import.meta.url), 'utf8');
  const pages = new Map([['https://coconala.com/requests', read('coconala-board.html')],
    ['https://coconala.com/requests/9000001', read('coconala-request-csv.html').replaceAll('公開データ', 'sample@example.invalid')]]);
  const executor = createSourcesReadExecutor({ readPage: async (url) => {
    if (!pages.has(url)) throw Error('合成の募集だけ');
    return pages.get(url);
  } });
  const out = await executor({ today: '2026-11-20', capture: () => assert.fail('手順書の募集だけ') }, { source: 'coconala-requests', max: 2 });
  assert.equal(out.state, 'sent');
  const hit = out.summary.split('\n').map((s) => JSON.parse(s)).find((p) => p.id === 'coconala_9000001');
  assert.deepEqual(Object.keys(hit), ['id', 'propose']);
  assert.equal(typeof hit.propose, 'boolean');
  assert.doesNotMatch(out.summary, /example|予算|price|title|why|Yen/u);
});

void test('手順書の欄に任意の文章や識別情報を入れても納品文へ転記しない', () => {
  const input = sample('gig.deliver');
  for (const line of ['password abc', 'api key abc', 'bank account 123', 'card number 1234', 'sk-' + 'x'.repeat(16),
    'account_number=abc', 'routing number abc', 'Example Person', '架空太郎', 'Tokyo Shibuya', 'open\n追記', 'constructor', '__proto__']) {
    for (const change of [{ notes: line }, { steps: ['open', line] }, { checks: ['save', line] }]) {
      assert.throws(() => evePrepareDelivery({ ...input, 交付要件: { ...input.交付要件, ...change } }));
    }
  }
  const variant = evePrepareDelivery({ ...input, 交付要件: { ...input.交付要件, steps: ['open', 'sort', 'total'], checks: ['match', 'duplicate'], notes: 'period' } });
  assert.match(variant.text, /日付の古い順/u);
  assert.match(variant.text, /重複していないか/u);
  assert.match(variant.text, /集計した期間/u);
});
