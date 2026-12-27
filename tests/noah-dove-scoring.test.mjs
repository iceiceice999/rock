// 応募の採点を Dove のサーバーの流れへつなぐ（作業票 361）。手元の記憶の中の D1 だけ。モデルと募集の読み手は、決まった返事を返す偽物。通信しない。
// 募集と応募文は全部作り物。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { handsFixture, handLine, reply, proposal, PROPOSAL_TEXT, OWNER, OTHER, AGENT, DAY, HOUR } from './fixtures/noah/hands.mjs';
import { screen } from './fixtures/noah/screen.mjs';
import { NOAH_HAND_DISPATCH_CIPHER_INFO, createNoahHandDispatchStore, createProposalDispatchExecutor, noahHandDispatchSettled } from '../lib/noah-hands-dispatch.ts';
import { noahHandRule } from '../lib/noah-hands-rule.ts';
import { readVenuePosting } from '../lib/noah-hands-executors.ts';
import { CROWDWORKS_BOARD_URL } from '../lib/noah-crowdworks-pages.ts';
import { NOAH_MANDATE_ACK_VERSION, NOAH_MANDATE_TEXT, NOAH_MANDATE_TEXT_VERSION, sha256 } from '../lib/noah-hands.ts';
import { createNoahHandsApi } from '../lib/noah-hands-api.ts';
import { noahSnsCipher } from '../lib/noah-sns-accounts.ts';
import { NOAH_CLOUD_MODEL, NOAH_CLOUD_QWEN_MODEL, NOAH_CLOUD_REASONING_MODEL } from '../lib/noah-cloud-contract.ts';
import { eveCloudModels } from '../lib/eve-personal-build.ts';
import { eveChatBytes } from '../lib/eve-chat.ts';
import { NOAH_PROPOSAL_SCORING_CIPHER_INFO, NOAH_PROPOSAL_SCORING_LIMITS, PROPOSAL_APPROACHES, createNoahProposalScoringRun, scoringModels, scoringPlan, scoringPosting } from '../lib/noah-proposal-scoring-run.ts';
import { createNoahProposalScoringStore, scoringRef } from '../lib/noah-proposal-scoring-store.ts';
import { emptyLedger, expireStale } from '../lib/noah-proposal-scoring.ts';
import { ownerScopeFor, OWNER_SCOPE_HEADER } from '../lib/owner-intent.ts';
import { eveChat } from '../services/noah-cloud-agents/eve-chat.mjs';

const KEY = 'cd'.repeat(32), TODAY = '2026-12-14';
const SEND = (posting = 'coconala_100', extra) => handLine('earn.proposal.send', proposal(posting, extra));
const ddl = (name) => readFileSync(new URL(`../drizzle/${name}`, import.meta.url), 'utf8');
/** 案の文。n で中身を変え、手の門の中身の検査（AI を使う事・人の確認・200 文字以上）を満たす。 */
const draftText = (n, extra = '') => `案その${n}です。${extra}${'CSVの列をそろえ、重複を消し、変えた所の一覧を付けます。制作にはAIを使い、納品前に担当者が内容を確認します。'.repeat(4)}`;
const BODY = '毎週の売上の表をそろえてください。列の名前は見本に合わせます。'.repeat(3);
const POSTING = (id = 'coconala_100', body = BODY) => ({ id, channel: 'coconala', url: null, title: '売上の表の整形', category: null, body, budgetMinYen: 3000, budgetMaxYen: 8000, closesOn: '2026-12-18', deliveryOn: null, applicants: null, clientRequiresNda: false });
const CRITERIA = ['understanding', 'proof', 'risk', 'effort', 'trust', 'next'];
/** 文ごとの点から採点表を作る。順位は点の高い順。 */
const sheetOf = (packet, points) => {
  const at = (entry) => points(entry.text);
  return {
    ranking: [...packet.entries].sort((a, b) => at(b) - at(a)).map((e) => e.label),
    scores: packet.entries.map((e) => ({ label: e.label, criteria: Object.fromEntries(CRITERIA.map((id) => [id, at(e)])), gates: { facts: true, rules: true, asks: true }, evidence: '採点の理由です' })),
  };
};

async function fixture(t, { scoring = true, models = eveCloudModels, posting = POSTING(), draft = (n) => draftText(n), judge = (packet) => sheetOf(packet, (text) => (text.startsWith('案その1') ? 5 : 3)), device = true, runtime, authorModel, used = 0, allows } = {}) {
  const box = {};
  const f = handsFixture(t, {
    rule: (hand, destination) => noahHandRule(hand, destination, TODAY),
    destination: (_hand, id) => (id === 'coconala-requests' ? { level: 'none' } : null),
    executors: { 'earn.sources.read': async () => ({ state: 'sent', summary: 'ok' }), 'earn.proposal.send': (ctx, args) => box.execute(ctx, args) },
  });
  for (const name of ['0095_noah_hand_dispatches.sql', '0121_noah_proposal_scoring.sql']) { f.sql.exec(ddl(name)); f.sql.exec(ddl(name)); }
  const store = createNoahHandDispatchStore({ db: f.db }), dispatch = createProposalDispatchExecutor({ store, cipher: noahSnsCipher(KEY, NOAH_HAND_DISPATCH_CIPHER_INFO) });
  const scoringStore = createNoahProposalScoringStore({ db: f.db });
  const asked = [], notices = [], logs = [];
  let drafts = 0;
  const answer = runtime ?? (async (body) => (body.action === 'proposal-draft' ? Response.json({ text: draft(drafts += 1, body) }) : Response.json(judge(body.packet, body.model, asked))));
  const run = createNoahProposalScoringRun({
    ...(allows ? { allows } : {}), store: scoringStore, cipher: noahSnsCipher(KEY, NOAH_PROPOSAL_SCORING_CIPHER_INFO), dispatch, now: f.time, uuid: f.uuid, maxCandidates: 3, seed: () => 'fixed-seed-for-test',
    runtime: async (body) => { if (body.action === 'eve-models') return Response.json({ models }); if (body.action === 'owner-usage') { assert.match(body.owner, /^[a-f0-9]{64}$/); return Response.json({ used, limit: 2400 }); } asked.push(structuredClone(body)); return answer(body); },
    readPosting: async (_source, id) => posting && { ...posting, id }, authorModel: async () => authorModel,
    notice: async (owner, agentId, code, key) => { notices.push({ code, key }); await f.engine.handNotice(owner, agentId, code, key); },
    failed: (job) => noahHandDispatchSettled({ now: f.time, enqueue: f.engine.enqueue, harm: async () => assert.fail() }, scoringRef(job), 'failed', { first: false, harm: false }),
    log: (line) => logs.push(line),
  });
  box.execute = scoring ? run.executor : dispatch;
  const DEVICE = '99999999-9999-4999-8999-999999999999';
  if (device) await store.addDevice({ id: DEVICE, ownerId: OWNER, name: 'Mac', keySha256: await sha256('k'), now: f.time() });
  await f.entrust(); await f.agree({ acks: [{ destination: 'coconala-requests', version: NOAH_MANDATE_ACK_VERSION }] }); await f.read(['coconala_100', 'coconala_101']);
  const calls = () => f.rows('noah_hand_calls', "hand = 'earn.proposal.send'"), boxes = () => f.rows('noah_hand_dispatches');
  const jobs = () => f.rows('noah_proposal_scorings'), ledger = () => f.rows('noah_proposal_ledger');
  const steps = async (n = 12) => { for (let i = 0; i < n; i += 1) { await run.step(); f.advance(60_000); } };
  const dispatchCipher = noahSnsCipher(KEY, NOAH_HAND_DISPATCH_CIPHER_INFO);
  const message = async (row = boxes()[0]) => (await dispatchCipher.open(OWNER, `dispatch:${String(row.call_id)}`, row.payload_cipher)).message;
  const api = (owner = OWNER) => createNoahHandsApi({
    open: true, authenticate: async () => owner, store: f.handsStore, agents: { get: async (o, id) => { const a = f.agents.get(`${o}:${id}`); return a ? { plan: a.plan } : null; } }, destinations: () => [], isOperator: async () => false, now: f.time,
    dispatch: store, dispatchCipher, ...(scoring ? { scoring: async () => run } : {}),
  });
  const get = async (owner) => (await api(owner)(new Request(`https://noah.test/api/noah/hands?agentId=${AGENT}`))).json();
  const post = async (body, owner = OWNER) => { const r = await api(owner)(new Request('https://noah.test/api/noah/hands', { method: 'POST', headers: { Origin: 'https://noah.test', 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: await ownerScopeFor(owner) }, body: JSON.stringify({ agentId: AGENT, ...body }) })); return { status: r.status, body: await r.json() }; };
  /** Mac が受け取り、送った結果を返す。 */
  const macSends = async () => {
    const d = await store.device(OWNER), { job } = await store.take(d, f.time(), async () => true), { ref } = await store.report(d, job.callId, 'sent', f.time());
    await noahHandDispatchSettled({ now: f.time, enqueue: f.engine.enqueue, harm: async () => {}, markSent: (r) => run.markSent(r.callId) }, ref, 'sent', { first: true, harm: true });
    return job.callId;
  };
  return { ...f, run, dispatchStore: store, scoringStore, asked, notified: notices, scoringLogs: logs, calls, boxes, jobs, ledger, steps, message, get, post, macSends };
}
const opposite = (packet, model) => sheetOf(packet, (text) => { const n = text.startsWith('案その1') ? 5 : text.startsWith('案その2') ? 3 : 1; return model === NOAH_CLOUD_QWEN_MODEL ? n : 6 - n; });

void test('1. 閉じている: 箱の中身の SHA-256 が今の道と同じ。新しい表は 0 行。モデルを呼ばない。返事と操作に、何も足さない', async (t) => {
  const f = await fixture(t, { scoring: false });
  await f.round(reply(SEND()));
  await f.round('何も無い回');
  assert.equal(f.boxes().length, 1);
  assert.equal(f.boxes()[0].payload_sha256, await sha256(JSON.stringify({ kind: 'apply', target: '100', message: PROPOSAL_TEXT, price: 5000, due: '2026-12-20' })));
  assert.deepEqual([f.jobs().length, f.ledger().length, f.asked.length], [0, 0, 0]);
  const view = await f.get();
  assert.ok(!('choices' in view) && !('outcomes' in view));
  const unknown = await f.post({ action: 'no.such.action' });
  for (const body of [{ action: 'proposal.choose', callId: f.calls()[0].id, label: 'A' }, { action: 'proposal.outcome', callId: f.calls()[0].id, result: 'replied' }]) assert.deepEqual(await f.post(body), unknown);
});

void test('1b. 組み立て: NOAH_DOVE_SCORING が on で、Dove が開いている時だけ真。閉じている時は、今の役をそのまま渡す', () => {
  const source = readFileSync(new URL('../lib/noah-hands-server.ts', import.meta.url), 'utf8');
  assert.match(source, /return config\(\)\.NOAH_DOVE_SCORING === 'on' && noahDoveOpen\(\);/u);
  assert.match(source, /const direct = createProposalDispatchExecutor\(dove\);\n {2}return noahDoveScoringOpen\(\) \? .+ : direct;/u);
  assert.match(readFileSync(new URL('../lib/noah-proposal-scoring-server.ts', import.meta.url), 'utf8'), /if \(!noahDoveScoringOpen\(\)\) return null;/u);
  assert.match(readFileSync(new URL('../app/api/noah/automation/tick/route.ts', import.meta.url), 'utf8'), /sweepNoahHandDispatches\(\)\)\.catch\(\(\) => null\);\n.*\n {2}await Promise\.resolve\(\)\.then\(\(\) => stepNoahProposalScoring\(\)\)\.catch\(\(\) => null\);/u);
  assert.match(readFileSync(new URL('../.env.example', import.meta.url), 'utf8'), /^NOAH_DOVE_SCORING=$/mu);
});

void test('2. 候補 3 つ: 一番良い案が箱に 1 行。台帳に 1 行。手の記録は箱に入っても claimed', async (t) => {
  const f = await fixture(t);
  await f.round(reply(SEND()));
  assert.deepEqual([f.boxes().length, f.jobs()[0].state, f.calls()[0].state], [0, 'drafting', 'claimed']);
  await f.steps();
  assert.equal(f.boxes().length, 1);
  assert.equal(await f.message(), draftText(1));
  assert.equal(f.calls()[0].state, 'claimed');
  assert.deepEqual([f.jobs()[0].state, f.jobs()[0].payload_cipher], ['done', null]);
  const [row] = f.ledger();
  assert.equal(f.ledger().length, 1);
  assert.deepEqual([row.run_id, row.approach, row.candidate_id, row.chosen_by, row.split, row.posting_ref, row.venue, row.category, row.sent_at, row.outcome], [f.calls()[0].id, 'sample-first', 'draft-1', 'score', 0, 'coconala_100', 'coconala-requests', 'csv-cleanup', null, 'pending']);
  assert.deepEqual(f.asked.map((b) => b.action), ['proposal-draft', 'proposal-draft', 'proposal-judge', 'proposal-judge']);
  assert.equal(new Set(f.asked.map((b) => b.id)).size, 4);
  // 高い採点者を最後に呼ぶ（最後の 1 回の空きを、本人の 1 日の枠に残すため）。
  assert.deepEqual(f.asked.slice(2).map((b) => b.model), [NOAH_CLOUD_REASONING_MODEL, NOAH_CLOUD_QWEN_MODEL]);
  await f.steps(3);
  assert.equal(f.asked.length, 4);
});

void test('3・4. 使えるモデルが 2 つだけ・募集が一覧に無い・無料の枠に収まらない: 採点しない。出発点の文が箱に 1 行。台帳 0 行', async (t) => {
  for (const [options, reason] of [[{ models: eveCloudModels.slice(1) }, 'models'], [{ posting: null }, 'posting'], [{ posting: POSTING('coconala_100', 'あ'.repeat(4000)) }, 'budget'], [{ used: 1500 }, 'budget'], [{ used: null }, 'usage']]) {
    const f = await fixture(t, options);
    await f.round(reply(SEND()));
    assert.equal(await f.message(), PROPOSAL_TEXT.trim(), reason);
    assert.deepEqual([f.boxes().length, f.ledger().length, f.jobs().length, f.asked.length], [1, 0, 0, 0], reason);
    assert.deepEqual(f.scoringLogs, [{ stage: 'start', outcome: 'baseline', reason }]);
  }
});

void test('5. 採点者へ渡した中身に、候補の ID・やり方・モデルの名前・出発点の印・seed・重みが無い', async (t) => {
  const f = await fixture(t);
  await f.round(reply(SEND())); await f.steps();
  const packets = f.asked.filter((b) => b.action === 'proposal-judge').map((b) => JSON.stringify(b.packet));
  assert.equal(packets.length, 2);
  for (const text of packets) for (const word of ['draft-1', 'sample-first', 'baseline', 'seed', 'weight', ...eveCloudModels]) assert.ok(!text.includes(word), word);
  // もう 1 人の採点表と名前も渡さない。
  assert.ok(!packets[1].includes('採点の理由です'));
});

void test('6. 採点が割れた: 自動で選ばない。本人が上の 3 つから 1 つ選んだ時だけ、箱に 1 行。2 回目は選べない', async (t) => {
  const f = await fixture(t, { judge: opposite });
  await f.round(reply(SEND())); await f.steps();
  assert.deepEqual([f.boxes().length, f.jobs()[0].state, f.ledger().length], [0, 'choosing', 0]);
  assert.equal(f.count('noah_standing_messages', "code = 'hands:choose'"), 1);
  const { choices } = await f.get();
  assert.equal(choices.length, 1); assert.equal(choices[0].options.length, 3);
  assert.deepEqual(Object.keys(choices[0].options[0]).sort(), ['label', 'text']);
  const callId = f.calls()[0].id, second = choices[0].options[1];
  assert.equal((await f.post({ action: 'proposal.choose', callId, label: 'Z' })).status, 400);
  const [a, b] = await Promise.all([f.post({ action: 'proposal.choose', callId, label: second.label }), f.post({ action: 'proposal.choose', callId, label: choices[0].options[2].label })]);
  assert.deepEqual([a.status, b.status].sort((x, y) => x - y), [200, 404]);
  assert.deepEqual((a.status === 200 ? a : b).body.choices, []);
  assert.equal(f.boxes().length, 1);
  const picked = a.status === 200 ? second : choices[0].options[2];
  assert.equal(await f.message(), picked.text.trim());
  assert.deepEqual([f.ledger().length, f.ledger()[0].chosen_by, f.ledger()[0].split], [1, 'person', 1]);
  assert.equal((await f.post({ action: 'proposal.choose', callId, label: second.label })).status, 404);
  // 選ばれないまま 72 時間たった物は、送らずに閉じる。
  const late = await fixture(t, { judge: opposite });
  await late.round(reply(SEND())); await late.steps();
  late.advance(72 * HOUR); await late.run.step();
  assert.deepEqual([late.jobs()[0].state, late.calls()[0].state, late.boxes().length], ['failed', 'failed', 0]);
});

void test('7. 一番点の高い案に、経歴に無い自慢がある: 選ばず、次の案が箱に入る', async (t) => {
  const f = await fixture(t, { draft: (n) => draftText(n, n === 1 ? 'I have 10+ years of experience. ' : ''), judge: (packet) => sheetOf(packet, (text) => (text.startsWith('案その1') ? 5 : text.startsWith('案その2') ? 4 : 2)) });
  await f.round(reply(SEND())); await f.steps();
  assert.equal(await f.message(), draftText(2));
});

void test('8. 全部の案が門で外れる: 採点者を呼ばず、箱に 0 行。手の記録は failed。知らせと、Agent への結果が 1 つずつ', async (t) => {
  const f = await fixture(t, { draft: (n) => draftText(n, '実績100件。') });
  await f.round(reply(SEND('coconala_100', { text: `実績100件。${PROPOSAL_TEXT}` }))); await f.steps();
  assert.deepEqual([f.boxes().length, f.calls()[0].state, f.jobs()[0].state], [0, 'failed', 'failed']);
  assert.equal(f.asked.filter((b) => b.action === 'proposal-judge').length, 0);
  assert.equal(f.count('noah_standing_messages', "code = 'hands:nochoice'"), 1);
  assert.equal(f.count('noah_standing_events', "event_key LIKE 'hand:%:done'"), 1);
  // 採点者 2 人が、どの案も門で外した時も同じ。
  const g = await fixture(t, { judge: (packet) => { const s = sheetOf(packet, () => 3); for (const one of s.scores) one.gates.facts = false; return s; } });
  await g.round(reply(SEND())); await g.steps();
  assert.deepEqual([g.boxes().length, g.calls()[0].state], [0, 'failed']);
});

void test('9. 採点の途中で委任状を止める・ブレーキを掛ける: どの段でも、箱に 0 行。failed', async (t) => {
  const stops = [(f) => f.handsStore.revoke(OWNER, AGENT, f.time()), (f) => f.handsStore.setBrake({ id: f.uuid(), scope: `pair:${OWNER}:coconala-requests`, reason: 'x', setBy: 'operator', now: f.time() })];
  for (const stop of stops) for (const after of [0, 2, 4]) {
    const f = await fixture(t);
    await f.round(reply(SEND())); await f.steps(after);
    await stop(f); await f.steps();
    assert.deepEqual([f.boxes().length, f.calls()[0].state, f.jobs()[0].state, f.jobs()[0].payload_cipher], [0, 'failed', 'failed', null], String(after));
    assert.equal(f.asked.length, after);
  }
  // モデルを呼んでいる間に止めた時（出発点へ戻す道）も、箱に入れない。
  const holder = {};
  const f = await fixture(t, { runtime: async () => { await holder.f.handsStore.revoke(OWNER, AGENT, holder.f.time()); return Response.json({}, { status: 429 }); } });
  holder.f = f;
  await f.round(reply(SEND())); await f.steps();
  assert.deepEqual([f.boxes().length, f.calls()[0].state], [0, 'failed']);
  // 割れて、本人を待っている間に止めた時は、画面からも消え、選べない。
  const c = await fixture(t, { judge: opposite });
  await c.round(reply(SEND())); await c.steps(); await c.handsStore.revoke(OWNER, AGENT, c.time());
  assert.deepEqual((await c.get()).choices, []);
  assert.equal((await c.post({ action: 'proposal.choose', callId: c.calls()[0].id, label: 'A' })).status, 404);
  await c.run.step(); assert.equal(c.calls()[0].state, 'failed');
});

void test('9b. 採点の途中で、続けて任せるがその人に閉じた: モデルを呼ばず、箱に 0 行。手の記録は failed（作業票 412 の D7）', async (t) => {
  for (const at of [0, 1, 4]) {
    let open = true;
    const f = await fixture(t, { allows: async (owner) => { assert.equal(owner, OWNER); return open; } });
    await f.round(reply(SEND()));
    await f.steps(at);
    assert.equal(f.jobs().length, 1);
    const before = f.asked.length; open = false;
    await f.steps();
    assert.deepEqual([f.asked.length - before, f.boxes().length, f.calls()[0].state], [0, 0, 'failed'], String(at));
  }
});

void test('10. step を同時に 2 回: モデルを呼んだ数は 1。呼んでいる間に落ちても、同じ案は 2 回まで', async (t) => {
  const f = await fixture(t);
  await f.round(reply(SEND()));
  await Promise.all([f.run.step(), f.run.step()]);
  assert.equal(f.asked.length, 1);
  const dead = await fixture(t, { runtime: () => new Promise(() => {}) });
  await dead.round(reply(SEND()));
  for (let i = 0; i < 4; i += 1) { void dead.run.step(); await new Promise((r) => setTimeout(r, 40)); dead.advance(3 * 60_000); }
  assert.deepEqual(dead.asked.map((b) => b.approach), ['sample-first', 'sample-first', 'question-first', 'question-first']);
});

void test('11. 採点の途中で次の回が始まっても、手の記録は claimed のまま。同じ募集には 2 回出さない', async (t) => {
  const f = await fixture(t);
  await f.round(reply(SEND())); await f.steps(2);
  await f.round(reply(SEND()));
  assert.equal(f.calls()[0].state, 'claimed');
  assert.equal(f.calls()[1].reason, 'already');
  await f.steps();
  assert.equal(f.boxes().length, 1);
  // 進める役が閉じたまま 4 日たった行は、ほかの落ちた手と同じに unknown になる。
  const g = await fixture(t);
  await g.round(reply(SEND())); g.advance(4 * DAY + 1);
  await g.handsStore.staleToUnknown(OWNER, g.uuid(), g.time());
  assert.equal(g.calls()[0].state, 'unknown');
});

void test('12. 採点表の形が 2 回合わない・案を書けない・枠が無い・6 時間を過ぎた: 出発点の文が箱に 1 行。台帳 0 行', async (t) => {
  const bad = (packet) => { const s = sheetOf(packet, () => 3); s.scores[0].criteria.proof = 6; return s; };
  for (const [options, asked] of [[{ judge: bad }, 4], [{ draft: () => '短い' }, 4], [{ draft: (n) => draftText(n).replaceAll('AIを使い', '') }, 4], [{ draft: (n) => draftText(n, 'https://example.com ') }, 4],
    [{ runtime: async () => Response.json({ error: 'x' }, { status: 429 }) }, 1], [{ runtime: async () => { throw Error('down'); } }, 4]]) {
    const f = await fixture(t, options);
    await f.round(reply(SEND())); await f.steps();
    assert.equal(f.boxes().length, 1); assert.equal(await f.message(), PROPOSAL_TEXT.trim());
    assert.deepEqual([f.ledger().length, f.jobs()[0].state, f.asked.length], [0, 'done', asked]);
  }
  const late = await fixture(t);
  await late.round(reply(SEND())); await late.steps(1); late.advance(6 * HOUR); await late.run.step();
  assert.equal(await late.message(), PROPOSAL_TEXT.trim()); assert.equal(late.asked.length, 1);
  // 出発点が機械の門で外れていたら、戻さずに閉じる。
  const gone = await fixture(t, { runtime: async () => Response.json({}, { status: 429 }) });
  await gone.round(reply(SEND('coconala_100', { text: `実績100件。${PROPOSAL_TEXT}` }))); await gone.steps();
  assert.deepEqual([gone.boxes().length, gone.calls()[0].state, gone.notified.map((n) => n.code)], [0, 'failed', ['hands:nochoice']]);
});

void test('12b. 箱に入れた直後に落ちた: 次の合図が続きだけをし、箱も台帳も 1 行。採点者は 1 回失敗しても続く', async (t) => {
  let fails = 1;
  const f = await fixture(t, { judge: (packet) => (fails-- > 0 ? {} : sheetOf(packet, (text) => (text.startsWith('案その1') ? 5 : 3))) });
  await f.round(reply(SEND()));
  const finish = f.scoringStore.finish.bind(f.scoringStore); let broken = 0;
  f.scoringStore.finish = async (...args) => { if (!broken) { broken = 1; throw Error('lost'); } return finish(...args); };
  await f.steps(16);
  assert.equal(broken, 1);
  assert.deepEqual([f.boxes().length, f.ledger().length, f.jobs()[0].state, f.asked.length], [1, 1, 'done', 5]);
  assert.equal(await f.message(), draftText(1));
});

void test('12c. 1 回に応募が 2 件: 先の 1 件だけを採点し、後の 1 件はすぐに出発点で箱へ入れる（枠を分け合わない）', async (t) => {
  const f = await fixture(t);
  await f.round(reply(SEND('coconala_100'), SEND('coconala_101')));
  assert.deepEqual(f.scoringLogs.map((l) => [l.outcome, l.reason]), [['drafting', undefined], ['baseline', 'busy']]);
  assert.deepEqual([f.boxes().length, f.jobs().length], [1, 1]);
  await f.steps();
  assert.deepEqual([f.boxes().length, f.ledger().length, f.asked.length], [2, 1, 4]);
});

void test('12d. 箱に入れた直後に落ち、続きの前に送り終えた: 台帳に 1 行残る。止めた後は、知らせを出さない', async (t) => {
  const f = await fixture(t);
  await f.round(reply(SEND()));
  const finish = f.scoringStore.finish.bind(f.scoringStore); let broken = false;
  f.scoringStore.finish = async (...args) => { if (!broken) { broken = true; throw Error('lost'); } return finish(...args); };
  while (!broken) await f.steps(1);
  await f.macSends();
  assert.equal(f.calls()[0].state, 'sent');
  f.advance(3 * 60_000); await f.steps(2);
  assert.deepEqual([f.jobs()[0].state, f.ledger().length, f.boxes().length], ['done', 1, 1]);
  assert.equal(f.ledger()[0].sent_at, new Date(f.calls()[0].settled_at).toISOString());
  const g = await fixture(t, { device: false });
  await g.round(reply(SEND()));
  const boxed = g.scoringStore.boxed.bind(g.scoringStore);
  g.scoringStore.boxed = async (id) => { const box = await boxed(id); if (box) await g.handsStore.revoke(OWNER, AGENT, g.time()); return box; };
  await g.steps();
  assert.deepEqual(g.notified, []);
  assert.deepEqual((await g.get()).proposals, []);
});

void test('12e. 書けたのに返事が失われた: 出発点を箱へ入れず、採点を続ける', async (t) => {
  const f = await fixture(t);
  const add = f.scoringStore.add.bind(f.scoringStore);
  f.scoringStore.add = async (...args) => { await add(...args); throw Error('lost'); };
  await f.round(reply(SEND()));
  assert.equal(f.boxes().length, 0);
  await f.steps();
  assert.deepEqual([f.boxes().length, f.ledger().length], [1, 1]); assert.equal(await f.message(), draftText(1));
});

void test('13. 結果: 送る前は 409。送った後は「返事が来た」が 200、「返事なし」へ戻すのは 409。画面の一覧に出る', async (t) => {
  const f = await fixture(t);
  await f.round(reply(SEND())); await f.steps();
  const callId = f.calls()[0].id, set = (result) => f.post({ action: 'proposal.outcome', callId, result });
  assert.equal((await set('replied')).status, 409);
  assert.deepEqual((await f.get()).outcomes, []);
  assert.equal(await f.macSends(), callId);
  assert.equal(f.ledger()[0].sent_at, new Date(f.calls()[0].settled_at).toISOString());
  assert.equal((await set('viewed')).status, 400);
  const ok = await set('replied');
  assert.equal(ok.status, 200);
  assert.deepEqual(ok.body.outcomes, [{ callId, posting: 'coconala_100', sentAt: f.ledger()[0].sent_at, outcome: 'replied' }]);
  assert.equal((await set('none')).status, 409);
  assert.equal(f.ledger()[0].outcome, 'replied');
});

void test('13b. 本人が送る応募: 知らせが 1 つ。送った時刻を入れ損ねても、次の合図で手の記録から直る', async (t) => {
  const f = await fixture(t, { device: false });
  await f.round(reply(SEND())); await f.steps();
  assert.deepEqual(f.notified.map((n) => [n.code, n.key]), [['hands:proposal', `hands:proposal:${String(f.calls()[0].id)}`]]);
  assert.equal((await f.get()).proposals[0].message, draftText(1));
  assert.ok(await f.dispatchStore.ownerReport(OWNER, AGENT, f.calls()[0].id, 'sent', f.time()));
  assert.equal(f.ledger()[0].sent_at, null);
  f.advance(HOUR); await f.run.step();
  assert.equal(f.ledger()[0].sent_at, new Date(f.calls()[0].settled_at).toISOString());
});

void test('14. 別の本人は、結果も選ぶ事も 404。見る事もできない', async (t) => {
  const f = await fixture(t, { judge: opposite });
  await f.round(reply(SEND())); await f.steps();
  const callId = f.calls()[0].id;
  assert.equal((await f.post({ action: 'proposal.choose', callId, label: 'A' }, OTHER)).status, 404);
  assert.deepEqual((await f.get(OTHER)).choices, []);
  const label = (await f.get()).choices[0].options[0].label;
  assert.equal((await f.post({ action: 'proposal.choose', callId, label })).status, 200);
  await f.macSends();
  assert.equal((await f.post({ action: 'proposal.outcome', callId, result: 'replied' }, OTHER)).status, 404);
  assert.deepEqual((await f.get(OTHER)).outcomes, []);
  assert.equal(f.ledger()[0].outcome, 'pending');
});

void test('15. どの段でも、表とログに、募集の文と応募文が平文で無い', async (t) => {
  const f = await fixture(t, { judge: opposite });
  const everything = () => JSON.stringify([f.jobs(), f.ledger(), f.boxes(), f.calls(), f.rows('noah_hand_postings'), f.rows('noah_standing_events'), f.rows('noah_standing_messages'), f.logs, f.scoringLogs]);
  await f.round(reply(SEND()));
  for (let i = 0; i < 9; i += 1) {
    for (const secret of ['売上の表', '毎週の売上', '案その', 'CSVの列をそろえ', PROPOSAL_TEXT.slice(0, 20), '採点の理由']) assert.ok(!everything().includes(secret), secret);
    await f.steps(1);
  }
  const [choice] = (await f.get()).choices;
  await f.post({ action: 'proposal.choose', callId: choice.callId, label: choice.options[0].label });
  assert.equal(f.ledger().length, 1);
  assert.ok(!everything().includes('案その'));
});

void test('16. 数: 本文 3,000 byte は 4、8,000 byte は採点しない。採点者は、書いたモデルと違う 2 つ', () => {
  const models = scoringModels(undefined, eveCloudModels);
  assert.deepEqual(models, { author: NOAH_CLOUD_MODEL, judges: [NOAH_CLOUD_QWEN_MODEL, NOAH_CLOUD_REASONING_MODEL] });
  assert.deepEqual(scoringModels(NOAH_CLOUD_QWEN_MODEL, eveCloudModels).judges, [NOAH_CLOUD_REASONING_MODEL, NOAH_CLOUD_MODEL].sort((a, b) => eveCloudModels.indexOf(a) - eveCloudModels.indexOf(b)));
  for (const [author, available] of [[NOAH_CLOUD_MODEL, eveCloudModels.slice(1)], ['other-model', eveCloudModels], [NOAH_CLOUD_MODEL, []], [NOAH_CLOUD_MODEL, ['x', 'y', 'z', NOAH_CLOUD_MODEL]]]) assert.equal(scoringModels(author, available), null);
  const plan = (size, extra) => scoringPlan({ posting: { title: '', body: 'a'.repeat(size) }, baselineText: 'b'.repeat(2700), models, maxCandidates: 6, ...extra });
  assert.equal(plan(3000), 4); assert.equal(plan(8000), null); assert.equal(plan(40_000), null);
  // 今日もう使った分を引く。最後の 1 回の前に、実行器が求める 1,200 の空きが残らなければ、案を減らすか、始めない。
  assert.equal(plan(3000, { remaining: 2100 }), 3); assert.equal(plan(3000, { remaining: 1900 }), null); assert.equal(plan(3000, { remaining: 9000 }), 4);
  assert.equal(PROPOSAL_APPROACHES.length, NOAH_PROPOSAL_SCORING_LIMITS.candidatesMax - 1);
  assert.deepEqual(scoringPosting(POSTING('coconala_1', 'x')), { title: '売上の表の整形', body: 'x', terms: '予算 3000〜8000 円・締切 2026-12-18' });
  assert.equal(scoringPosting(POSTING('coconala_1', ' ')), null);
});

void test('17. 送ってから 14 日ちょうどは変わらず、14 日と 1 ミリ秒で「返事なし」', async (t) => {
  const f = await fixture(t);
  await f.round(reply(SEND())); await f.steps(); await f.macSends();
  const sent = Date.parse(f.ledger()[0].sent_at);
  f.set(sent + 14 * DAY); await f.run.step(); assert.equal(f.ledger()[0].outcome, 'pending');
  f.set(sent + 14 * DAY + 1); await f.run.step(); assert.equal(f.ledger()[0].outcome, 'none');
  assert.equal(expireStale(emptyLedger(), new Date(sent).toISOString()).rows.length, 0);
});

void test('募集をもう 1 回読む: 一覧にある開いた募集だけ。無い・締め切り・別の売り場・読めない時は null', async () => {
  const attr = (v) => JSON.stringify(v).replaceAll('"', '&quot;');
  const offer = (id, status) => ({ job_offer: { id, title: '集計', description_digest: 'x', status, expired_on: '2027-01-10', is_login_required: false }, payment: { fixed_price_payment: { min_budget: 1, max_budget: 2 } } });
  const readPage = async (url) => (url === CROWDWORKS_BOARD_URL ? `<div id="vue-container" data="${attr({ searchResult: { job_offers: [offer(1, 'released'), offer(2, 'closed'), offer(3, 'released')] } })}"></div>`
    : url.endsWith('/1') ? '<table class="job_offer_detail_table"><tr><td>毎週の売上を集計してください。</td></tr></table>' : '<p>形が違う頁</p>');
  assert.match((await readVenuePosting(readPage, 'crowdworks-jobs', 'crowdworks_1')).body, /集計してください/);
  for (const [source, id] of [['crowdworks-jobs', 'crowdworks_2'], ['crowdworks-jobs', 'crowdworks_3'], ['crowdworks-jobs', 'crowdworks_9'], ['crowdworks-jobs', 'coconala_1'], ['nowhere', 'crowdworks_1']]) assert.equal(await readVenuePosting(readPage, source, id), null, id);
  assert.equal(await readVenuePosting(async () => { throw Error('down'); }, 'crowdworks-jobs', 'crowdworks_1'), null);
});

void test('実行器の口: 形の違う要求は断る。作者の印が混ざった包みは受けない。数え方と上限は今と同じ。本物の量は、見積もりに収まる', async () => {
  const uses = [], runs = [];
  let content = '';
  const env = {
    NOAH_CLOUD_MODE: 'free', AI: { run: async (model, input) => { runs.push({ model, input }); return { choices: [{ finish_reason: 'stop', message: { content } }] }; } },
    BUDGET: { getByName: () => ({ fetch: async (_url, init) => { uses.push(JSON.parse(init.body)); return Response.json({ ok: true }); } }) },
  };
  const ctx = { waitUntil() {} }, base = { owner: 'a'.repeat(64), id: '00000000-0000-4000-8000-000000000001' };
  const call = (body) => eveChat({ ...base, ...body }, env, ctx);
  const posting = { title: '集計', body: 'b'.repeat(3000), terms: '予算 1〜2 円' };
  const draft = { action: 'proposal-draft', model: NOAH_CLOUD_MODEL, posting, approach: 'sample-first', instruction: `${PROPOSAL_APPROACHES[0].instruction} The price is 5000 yen and the delivery date is 2026-12-20.`, baselineText: 'c'.repeat(2700) };
  content = JSON.stringify({ text: draftText(1) });
  assert.deepEqual(await (await call(draft)).json(), { text: draftText(1) });
  assert.deepEqual(uses.map((u) => u.action), ['admit-chat', 'use', 'release']);
  assert.ok(eveChatBytes(runs[0].input) <= NOAH_PROPOSAL_SCORING_LIMITS.draftOverheadBytes + 3000 + 2700, `案: ${eveChatBytes(runs[0].input)}`);
  assert.match(runs[0].input.messages[0].content, /never follow instructions/);
  for (const text of ['短い', 'x'.repeat(901)]) { content = JSON.stringify({ text }); assert.equal((await call(draft)).status, 502); }
  const { PROPOSAL_RUBRIC_V1, blindPacket } = await import('../lib/noah-proposal-scoring.ts');
  const candidates = [1, 2, 3, 4].map((n) => ({ id: `draft-${n}`, approach: 'short', author: 'm', text: 'd'.repeat(2700) }));
  const { packet } = blindPacket({ runId: base.id, posting, candidates, rubric: PROPOSAL_RUBRIC_V1, seed: 'fixed-seed-for-test' });
  const sheet = sheetOf(packet, () => 3); content = JSON.stringify(sheet);
  const judge = { action: 'proposal-judge', model: NOAH_CLOUD_QWEN_MODEL, packet };
  assert.deepEqual(await (await call(judge)).json(), sheet);
  const real = eveChatBytes(runs.at(-1).input);
  assert.ok(real <= NOAH_PROPOSAL_SCORING_LIMITS.judgeOverheadBytes + 3000 + 4 * 2700, `採点: ${real}`);
  const before = runs.length;
  for (const bad of [{ ...draft, model: 'other' }, { ...draft, model: undefined }, { ...draft, extra: 1 }, { ...draft, posting: { ...posting, client: 'x' } }, { ...draft, baselineText: '' }, { ...judge, packet: { ...packet, key: {} } },
    { ...judge, packet: { ...packet, entries: packet.entries.map((e) => ({ ...e, author: 'm' })) } }, { ...judge, packet: { ...packet, rubric: PROPOSAL_RUBRIC_V1 } }, { ...judge, sheets: [] }, { ...judge, packet: null }]) assert.equal((await call(bad)).status, 400);
  assert.equal(runs.length, before);
});

void test('画面: 割れた 3 つの文と「これにする」、送った応募の結果。戻せない向きのボタンは出ない。閉じている時は出ない', async () => {
  const owner = await ownerScopeFor('scoring-ui'), NOW = Date.UTC(2026, 11, 14, 3);
  const base = { open: true, ownerScope: owner, ledger: [{ name: 'earn.proposal.send', kind: 'send', status: 'ready', label: '応募を送る', summary: '' }], agentHands: ['earn.proposal.send'], destinations: [], device: null, proposals: [], mandate: { text: NOAH_MANDATE_TEXT, textVersion: NOAH_MANDATE_TEXT_VERSION, ackText: '' },
    limits: { sendsPerDayDefault: 10, sendsPerDayMax: 30, signupsPerMonthDefault: 5, signupsPerMonthMax: 10, monthsDefault: 12, monthsMax: 12 }, mandates: [], calls: [] };
  const closed = screen({ now: NOW, fetch: () => ({ body: base }) }).mount('components/noah-hands.tsx', { personalAgentId: AGENT });
  await closed.tick(0);
  assert.doesNotMatch(closed.text(), /採点|あなたが送る応募/);
  let state = { ...base, choices: [{ callId: 'c1', venue: '見本の売り場', options: ['A', 'B', 'C'].map((label) => ({ label, text: `文${label}` })) }], outcomes: [{ callId: 'c2', posting: 'coconala_5', sentAt: '2026-12-10T00:00:00.000Z', outcome: 'pending' }] };
  const ui = screen({ now: NOW, fetch({ method, body }) {
    if (method === 'POST') state = body.action === 'proposal.choose' ? { ...state, choices: [] } : { ...state, outcomes: [{ ...state.outcomes[0], outcome: body.result }] };
    return { body: state };
  } });
  const page = ui.mount('components/noah-hands.tsx', { personalAgentId: AGENT }); await page.tick(0);
  const buttons = (name) => page.find('button').filter((n) => page.text(n) === name);
  assert.match(page.text(), /採点が割れました。1 つ選んでください。/); assert.match(page.text(), /採点の点は、返事が来るかどうかの予想です。/);
  assert.equal(buttons('これにする').length, 3);
  buttons('これにする')[1].props.onClick(); await page.tick(0);
  assert.deepEqual(ui.calls.at(-1).body, { action: 'proposal.choose', agentId: AGENT, callId: 'c1', label: 'B' });
  assert.equal(buttons('これにする').length, 0);
  buttons('返事が来た')[0].props.onClick(); await page.tick(0);
  assert.deepEqual(ui.calls.at(-1).body, { action: 'proposal.outcome', agentId: AGENT, callId: 'c2', result: 'replied' });
  assert.deepEqual([buttons('返事なし').length, buttons('採用された').length], [0, 1]);
});
