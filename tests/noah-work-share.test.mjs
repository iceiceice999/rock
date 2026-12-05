// 仕事を取ってくる Agent と、仕事を人と端末に分けて回し、1 件ごとの貢献を台帳に残す一周（指示書 160 の 4.10。docs/services/noah-work-share.md）。
// 模擬の案件 1 件（保存した公開頁の HTML と lane runner の JSON）で、受付 → 分ける → 人と端末で処理 → 検収 → 納品 → 貢献の記録、を通す。
// 端末の計算は、今あるみんなの計算の入口（/api/noah/shared-compute/pool。tests/fixtures/noah/compute-pool.mjs）に送り、
// 端末は配布している参加プログラム（public/noah-shared-compute/eve-agents.mjs）で計算する。検収と計算枠の精算は、みんなの計算が行う。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { requestUser } from '../lib/request-auth.ts';
import { ownerScopeFor, OWNER_SCOPE_HEADER } from '../lib/owner-intent.ts';
import { parseCsv, expectedRows, serializeCsv } from '../lib/csv-table.ts';
import { createNoahWorkShareApi, createWorkSharePool, readPostingInput } from '../lib/noah-work-share-api.ts';
import {
  capacityFit, draftWork, pickPostingsToRead, readSplitPermission, splitCsvForDevices, workJobRequestId, WORK_DEVICE_OFFERS,
} from '../lib/noah-work-share.ts';
import { WORK_SHARE_CONSENT, workMemberCode } from '../lib/noah-work-share-view.ts';
import {
  postingFromCoconalaPage, postingFromCoconalaText, readCoconalaBoard, readCoconalaPublicPage, readCoconalaRequest,
} from '../lib/noah-coconala-pages.ts';
import { postingFromLaneDetail } from '../lib/sky-gig-desk.ts';
import { NOAH_COMPANY_BASIS } from '../lib/noah-business.ts';
import { runEveAgents } from '../public/noah-shared-compute/eve-agents.mjs';
import { poolApp } from './fixtures/noah/compute-pool.mjs';

const origin = 'https://noah.test';
const fixtureFile = (name) => readFileSync(new URL(`./fixtures/noah/work-share/${name}`, import.meta.url), 'utf8');
const BOARD = fixtureFile('coconala-board.html');
const CSV_PAGE = fixtureFile('coconala-request-csv.html');
const NOAI_PAGE = fixtureFile('coconala-request-noai.html');
const LANE = JSON.parse(fixtureFile('lane-request.json'));
const CSV_URL = 'https://coconala.com/requests/9000001';
const QUESTIONS = [
  { question: '整えたCSVの列の並びは、元のCSVと同じですか', options: ['はい', 'いいえ', 'わからない'], pass: 'はい' },
  { question: '同じ公衆トイレの行が、2つ残っていませんか（残っていなければ「はい」）', options: ['はい', 'いいえ', 'わからない'], pass: 'はい' },
  { question: '文字化けしている行はありませんか（無ければ「はい」）', options: ['はい', 'いいえ', 'わからない'], pass: 'はい' },
];
/** 試験用の根拠（本物の規約の文ではない）。本物は lib/noah-business.ts の NOAH_COMPANY_BASIS に、task 156 で確かめてから足す。 */
const TEST_BASIS = { 'account:coconala': { text: '（試験用の根拠。本物の規約の文ではない）', source: 'tests/noah-work-share.test.mjs' } };

/** 架空の自治体の公開データ（公衆トイレの一覧）。前後の空白・端を整えると同じになる行・塊をまたぐ重複・数式に見える名前を入れる。 */
function openDataCsv(rows = 190) {
  const lines = ['施設番号,名前,所在地,開いている時間,多目的'];
  const row = (i, pad = '') => [`T${String(i).padStart(4, '0')}`, `${pad}第${i}公園トイレ${pad}`, `東京都架空区公園町${i}-1`, i % 3 ? '24時間' : '7:00〜22:00', i % 2 ? 'あり' : 'なし'].join(',');
  for (let i = 1; i <= rows; i++) {
    lines.push(row(i, i % 7 === 0 ? '  ' : ''));
    if (i % 30 === 0) lines.push(row(i, ' '));
  }
  lines.push(row(5, ' ')); // 最後の塊で、最初の塊の行と同じになる重複
  lines.push('T9999,-公園トイレ（仮）,"東京都架空区公園町9,999",24時間,あり');
  return lines.join('\r\n') + '\r\n';
}

/** 参加プログラムと同じ整え方を、全体に 1 回で当てた結果（端末の結果をつなげた物と比べる、独立した答え）。 */
function cleanWhole(csv) {
  const table = parseCsv(csv.replace(/^﻿/u, ''));
  const spec = { renames: {}, order: [], trim: table.headers, dedupe: { keys: table.headers, mode: 'first' }, sort: [], outputEncoding: 'utf8', spreadsheetSafe: true };
  const { headers, rows } = expectedRows(table, spec);
  const safe = (cell) => (/^[=+@-]/u.test(cell.trimStart()) ? "'" + cell : cell);
  return serializeCsv({ headers: headers.map(safe), rows: rows.map((line) => line.map(safe)) });
}

async function setup(t, { open = true, readPage, basis = TEST_BASIS, closed = false } = {}) {
  // みんなの計算（0062・0067）の上に、仕事・配給の表（0069）を足す。
  const app = poolApp(t, { canaryReward: 0 }, { closed });
  const sql = readFileSync(new URL('../drizzle/0069_noah_work_share.sql', import.meta.url), 'utf8');
  assert.equal(sql, readFileSync(new URL('../drizzle-main/0069_noah_work_share.sql', import.meta.url), 'utf8'));
  app.f.sql.exec(sql);
  app.f.sql.exec(sql); // 手元で同じ migration をもう一度当てても壊れない。
  const authenticate = (request) => requestUser(request, { allowEsimCloudIdentity: false, allowDeviceSession: false });
  const reads = [];
  const api = createNoahWorkShareApi({
    db: app.f.db, now: app.f.time, authenticate, reviewers: ['company'], open, company: { name: 'テストの窓口' },
    poolCohort: app.config?.cohort ?? null,
    compute: createWorkSharePool(app.api, { replication: app.config?.replication ?? 2 }),
    basis,
    readPage: readPage === undefined
      ? async (url) => {
        reads.push(url);
        if (url === 'https://coconala.com/requests') return BOARD;
        if (url === CSV_URL) return CSV_PAGE;
        if (url === 'https://coconala.com/requests/9000002') return NOAI_PAGE;
        throw new Error('読む予定の無い頁: ' + url);
      }
      : readPage,
  });
  const headers = async (who, extra = {}) => (who
    ? { 'oai-authenticated-user-id': who, origin, [OWNER_SCOPE_HEADER]: await ownerScopeFor(who), 'content-type': 'application/json', ...extra }
    : { 'content-type': 'application/json', ...extra });
  const call = async (who, body, query = '', extra = {}) => {
    const response = await api(new Request(`${origin}/api/noah/work-share${query}`, {
      method: body ? 'POST' : 'GET', headers: await headers(who, extra), ...(body ? { body: JSON.stringify(body) } : {}),
    }));
    const type = response.headers.get('content-type') ?? '';
    return { status: response.status, body: type.includes('json') ? await response.json() : await response.text(), headers: response.headers };
  };
  /** みんなの計算に端末を登録し、新しい端末が最初に受ける見本のロットを通す。 */
  const provider = async (who) => {
    const device = await app.join(who);
    await device.prove();
    return device;
  };
  /** 端末が、取れる仕事が無くなるまで、配布している参加プログラムで計算して返す（forge は結果を書き換える）。 */
  const work = async (device, { max = 4, forge = null } = {}) => {
    let done = 0;
    for (;;) {
      const { leases } = await device.claim(max, ['eve-agent-chain-v1']);
      if (!leases.length) return done;
      for (const lease of leases) {
        const honest = runEveAgents(lease.input);
        const finished = await device.finish(lease, forge ? forge(honest) : honest);
        assert.equal(finished.status, 200, JSON.stringify(finished.data));
        done++;
      }
    }
  };
  return { f: app.f, app, api, call, provider, work, scopeOf: ownerScopeFor, reads };
}

const join = (w, who, humanCapacity) => w.call(who, { action: 'join', humanCapacity, consentVersion: WORK_SHARE_CONSENT });
const accept = { ai: true, split: true, inputPublic: true };

void test('模擬の案件 1 件で、受付 → 分ける → 人と端末で処理 → 検収 → 納品 → 貢献の記録が通る（お金は動かさない）', async (t) => {
  const w = await setup(t);
  assert.deepEqual((await w.call(null)).body, { open: true, signedIn: false });

  // 仕事に参加する（人の確認 3 人）。端末の計算は、みんなの計算に端末を登録した 3 人が引き受ける。会社は計算枠を持つ（試験の付与）。
  for (const who of ['member-a', 'member-b', 'member-c']) assert.equal((await join(w, who, 5)).status, 200);
  assert.equal((await w.call('member-a', { action: 'join', humanCapacity: 5, consentVersion: 'old' })).status, 403);
  await w.app.grant('company', 1000);
  const deviceA = await w.provider('provider-a');
  const deviceB = await w.provider('provider-b');
  const deviceC = await w.provider('provider-c');

  // 営業の Agent: 公開の一覧を読み、受けられそうな募集だけを 1 件ずつ読み、条件を確かめて下書きを作る。応募と送信はしない。
  const searched = await w.call('company', { action: 'search', seen: [] });
  assert.equal(searched.status, 200, JSON.stringify(searched.body));
  assert.equal(searched.body.applyAllowed, false);
  assert.equal(searched.body.sendAllowed, false);
  assert.deepEqual(w.reads, ['https://coconala.com/requests', 'https://coconala.com/requests/9000002', CSV_URL]);
  const byId = Object.fromEntries(searched.body.results.map((item) => [item.requestId, item.draft]));
  assert.equal(byId['9000002'].decision, 'skip');
  assert.match(byId['9000002'].reasons.join(' '), /AI/);
  const draft = byId['9000001'];
  assert.equal(draft.decision, 'draft', JSON.stringify(draft.reasons));
  assert.equal(draft.offerId, 'csv-cleanup');
  assert.equal(draft.deviceSteps, true);
  assert.deepEqual([draft.conditions.budget.state, draft.conditions.budget.minYen, draft.conditions.budget.maxYen], ['ok', 5000, 10000]);
  assert.deepEqual([draft.conditions.deadline.state, draft.conditions.deadline.closesOn, draft.conditions.deadline.wishOn], ['ok', '2026-11-29', '2026-12-05']);
  assert.equal(draft.conditions.split.state, 'yes');
  assert.equal(draft.conditions.ai.state, 'allowed');
  assert.equal(draft.posting.clientRequiresNda, false, '募集者の欄の「機密保持契約(NDA)」の見出しを、募集の条件と読まない');
  assert.equal(draft.capacity.fits, true);
  assert.deepEqual([draft.capacity.computePeople, draft.capacity.computeFree], [3, 100], '今動いている端末の持ち主 3 人・計算枠 1000 で 1 つ 10 の塊が 100 個');
  assert.equal(draft.submission, 'owner');
  assert.equal(draft.applyAllowed, false);
  assert.equal(draft.sendAllowed, false);
  assert.match(draft.proposal.text, /テストの窓口です。/);
  assert.match(draft.proposal.text, /7,500円/);
  assert.ok(draft.proposal.text.length >= 200 && draft.proposal.text.length <= 3000);

  // 同じ募集を、コピーした文面と lane runner の JSON からも読める（条件は同じ）。
  const fromLane = await w.call('company', { action: 'draft', source: { kind: 'lane', detail: LANE } });
  assert.equal(fromLane.status, 200, JSON.stringify(fromLane.body));
  assert.deepEqual(fromLane.body.draft.conditions.budget, draft.conditions.budget);
  assert.equal(fromLane.body.draft.conditions.split.state, 'yes');

  // 受けた仕事を工程に分ける。人の確認は 3 問 × 3 人。端末の計算は、CSV を 4,096 バイト以内の塊にして、みんなの計算の 1 件の依頼にする。
  const csv = openDataCsv();
  const finder = await w.scopeOf('member-a');
  const accepted = await w.call('company', { action: 'accept', posting: draft.posting, orderRef: 'talk-0001', answers: accept, csv, questions: QUESTIONS, finder });
  assert.equal(accepted.status, 200, JSON.stringify(accepted.body));
  const { orderId } = accepted.body;
  const split = splitCsvForDevices(csv);
  const lots = split.chunks.length;
  assert.ok(lots >= 3, `塊は 3 個以上（${lots}）`);
  assert.equal(accepted.body.lots, lots);
  assert.equal(accepted.body.sent, lots);
  assert.deepEqual(accepted.body.errors, []);
  assert.equal(accepted.body.tasks, 9);
  assert.equal(await w.app.points('company'), 1000 - 10 * lots, '依頼の時に、塊の値段の合計を預けた');
  assert.equal(w.f.sql.prepare('SELECT count(*) AS n FROM noah_compute_pool_jobs WHERE canary = 0').get().n, 1, '1 回分の塊は、1 件の依頼');
  assert.equal((await w.call('company', { action: 'accept', posting: draft.posting, orderRef: 'talk-0001', answers: accept, csv, questions: QUESTIONS })).status, 409);
  const order = () => w.call('company').then((response) => response.body.operator.orders.find((item) => item.id === orderId));
  assert.equal((await order()).capacity.fits, true, '受注の前の空き容量の写しを残す');
  assert.ok((await order()).lots.every((lot) => lot.status === 'open'));

  // 端末の結果がそろう前は、人の確認の材料がそろっていないので、答えられない。
  const tasksOf = async (who) => (await w.call(who)).body.tasks;
  const firstTask = (await tasksOf('member-a'))[0];
  assert.equal(firstTask.state, 'preparing');
  assert.equal(firstTask.material, null);
  assert.equal((await w.call('member-a', { action: 'answer', taskId: firstTask.taskId, option: 'はい' })).status, 409);

  // 書き換えた結果: provider-c が 1 つの塊の結果に偽の行を足して返す。provider-a の正しい結果と食い違い、
  // みんなの計算がクラウドの参照計算で判定して、正しい方だけを採る。ほかの塊は provider-a と provider-b の 2 台が一致して通る。
  const [bad] = (await deviceC.claim(1, ['eve-agent-chain-v1'])).leases;
  const forged = runEveAgents(bad.input);
  assert.equal((await deviceC.finish(bad, { ...forged, text: forged.text + 'T0000,偽の行,どこか,24時間,あり\r\n' })).data.state, 'returned');
  assert.equal(await w.work(deviceA), lots);
  assert.equal(await w.work(deviceB), lots - 1, '参照計算で決まった塊は、もう配らない');
  const verified = (await order()).lots;
  assert.ok(verified.every((lot) => lot.verified), '全部の塊が検収を通った');
  assert.deepEqual(verified.map((lot) => lot.verifiedBy).sort(), [...Array(lots - 1).fill('quorum'), 'referee']);
  assert.deepEqual(verified.map((lot) => lot.devices.length).sort(), [1, ...Array(lots - 1).fill(2)]);

  // 人の確認: 3 人が 3 問に答える。2 問目は多数決で決まり、3 問目は割れる。
  const answer = async (who, index, option) => {
    const item = (await tasksOf(who)).find((value) => value.question === QUESTIONS[index].question);
    assert.equal(item.state, 'ready');
    assert.match(item.material.text, /施設番号,名前/);
    const response = await w.call(who, { action: 'answer', taskId: item.taskId, option });
    assert.equal(response.status, 200, JSON.stringify(response.body));
  };
  for (const who of ['member-a', 'member-b', 'member-c']) await answer(who, 0, 'はい');
  await answer('member-a', 1, 'はい');
  await answer('member-b', 1, 'はい');
  await answer('member-c', 1, 'いいえ');
  await answer('member-a', 2, 'はい');
  await answer('member-b', 2, 'いいえ');
  await answer('member-c', 2, 'わからない');
  const again = (await tasksOf('member-a')).find((value) => value.question === QUESTIONS[0].question);
  assert.equal(again.state, 'answered');
  assert.equal((await w.call('member-a', { action: 'answer', taskId: again.taskId, option: 'いいえ' })).status, 409, '答えは最初の 1 回だけ');
  assert.equal((await w.call('provider-a', { action: 'answer', taskId: again.taskId, option: 'はい' })).status, 404, '割り当てていない人は答えられない');

  // 検収: 割れた問いがある間は合格しない。会社の担当が決めると合格し、納品物の digest が決まる。
  let current = await order();
  const first = await w.call('company', { action: 'review', orderId, revision: current.revision });
  assert.equal(first.status, 200);
  assert.equal(first.body.review.passed, false);
  assert.match(first.body.review.reasons.join(' '), /割れた問い/);
  const splitTask = current.questions[2].taskId;
  assert.equal((await w.call('company', { action: 'decide', orderId, taskId: current.questions[1].taskId, option: 'はい' })).status, 409, '多数決で決まった問いは変えない');
  assert.equal((await w.call('company', { action: 'decide', orderId, taskId: splitTask, option: 'はい' })).status, 200);
  current = await order();
  const reviewed = await w.call('company', { action: 'review', orderId, revision: current.revision });
  assert.equal(reviewed.body.review.passed, true, JSON.stringify(reviewed.body.review));
  current = await order();
  assert.equal(current.state, 'reviewed');

  // 納品物は、全体を 1 回で整えた結果と同じ（塊をまたいだ重複も消え、数式に見える名前は ' 付き。書き換えた行は入らない）。
  const output = await w.call('company', null, `?output=${orderId}`);
  assert.equal(output.status, 200);
  assert.match(output.headers.get('content-type'), /text\/csv/);
  assert.equal(output.body, cleanWhole(csv));
  assert.match(output.body, /'-公園トイレ（仮）/);
  assert.doesNotMatch(output.body, /偽の行/);
  assert.equal((await w.call('member-a', null, `?output=${orderId}`)).status, 404, '参加者は納品物を取り出せない');
  const digest = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(output.body)))].map((b) => b.toString(16).padStart(2, '0')).join('');
  assert.equal(current.outputDigest, digest);

  // 納品（売り場で本人が正式に納品した後に記録する）。digest が違えば記録しない。
  assert.equal((await w.call('company', { action: 'deliver', orderId, revision: current.revision, outputDigest: '0'.repeat(64), delivered: true })).status, 409);
  assert.equal((await w.call('company', { action: 'deliver', orderId, revision: current.revision, outputDigest: digest, delivered: false })).status, 409);
  const delivered = await w.call('company', { action: 'deliver', orderId, revision: current.revision, outputDigest: digest, delivered: true });
  assert.equal(delivered.status, 200, JSON.stringify(delivered.body));
  assert.equal((await w.call('company', { action: 'deliver', orderId, revision: current.revision, outputDigest: digest, delivered: true })).status, 409, '二度目の納品は記録しない');

  // 貢献の台帳: 計算（結果が採用された端末ごと）・人の工程（多数側。割れた問いは全員）・紹介（見つけた人）・判断（受けた人・検収した人・割れた問いを決めた人）。
  const rows = w.f.sql.prepare('SELECT reference, kind, member_scope, device_id, units, unit_rate_minor FROM noah_work_contributions WHERE order_id = ? ORDER BY kind, member_scope, reference').all(orderId);
  const count = (kind, who) => rows.filter((row) => row.kind === kind && (!who || row.member_scope === who)).reduce((sum, row) => sum + row.units, 0);
  const [a, b, c, pa, pb, pc, company] = await Promise.all(['member-a', 'member-b', 'member-c', 'provider-a', 'provider-b', 'provider-c', 'company'].map((who) => w.scopeOf(who)));
  assert.equal(count('compute'), 2 * lots - 1, '2 台が一致した塊は 2 単位、参照計算で決めた塊は採った 1 台だけ');
  assert.deepEqual([count('compute', pa), count('compute', pb), count('compute', pc)], [lots, lots - 1, 0], '書き換えた結果を返した端末は数えない');
  const runs = w.f.sql.prepare('SELECT id, device_id, owner_scope, status FROM noah_compute_pool_runs').all();
  for (const row of rows.filter((item) => item.kind === 'compute')) {
    const run = runs.find((item) => typeof item.id === 'string' && `compute:${item.id}` === row.reference);
    assert.ok(run && run.status === 'accepted' && run.device_id === row.device_id && run.owner_scope === row.member_scope, row.reference);
  }
  assert.ok(runs.some((run) => run.owner_scope === pc && run.status === 'rejected'), '書き換えた結果は、みんなの計算が退けた');
  assert.deepEqual([count('human', a), count('human', b), count('human', c)], [3, 3, 2]);
  assert.deepEqual([count('referral'), count('referral', a)], [1, 1]);
  assert.deepEqual([count('judgment'), count('judgment', company)], [3, 3]);
  assert.ok(rows.every((row) => row.unit_rate_minor === null), '単価は未定のまま（配給の決め事の後）');
  assert.ok(rows.filter((row) => row.kind !== 'compute').every((row) => row.device_id === null));
  assert.equal(w.f.sql.prepare('SELECT count(*) AS n FROM noah_work_lots WHERE order_id = ? AND source IS NOT NULL').get(orderId).n, 0, '依頼者の資料の塊は、納品の後に残さない');
  assert.equal(w.f.sql.prepare('SELECT count(*) AS n FROM noah_compute_pool_lots WHERE input_json IS NOT NULL').get().n, 0, 'みんなの計算の側にも入力を残さない');

  // 計算枠は、みんなの計算の台帳で精算される（ここでは作り直さない）。正しく返した端末だけが受け取り、台帳の式は成り立つ。
  assert.deepEqual(
    [await w.app.points('provider-a'), await w.app.points('provider-b'), await w.app.points('provider-c'), await w.app.points('company')],
    [10 + 5 * (lots - 1), 5 * (lots - 1), 0, 1000 - 10 * lots],
  );
  const audit = await w.app.store.ledger.audit();
  assert.equal(audit.balanced, true, JSON.stringify(audit));
  assert.deepEqual(w.app.errors, []);

  // 参加者の画面: 自分の貢献だけ。額は出さない。
  const mine = await w.call('member-a');
  assert.deepEqual(mine.body.totals, { compute: 0, human: 3, referral: 1, judgment: 0 });
  assert.equal(mine.body.operator, undefined);
  assert.equal(JSON.stringify(mine.body).includes(await w.scopeOf('member-b')), false, 'ほかの参加者の印を見せない');
  assert.equal((await w.call('provider-a')).body.totals.compute, lots);
  assert.equal((await w.call('provider-a')).body.devices, 1, 'みんなの計算に登録した端末の数');
  assert.equal((await w.call('provider-c')).body.totals.compute, 0);
  const companyView = (await w.call('company')).body.operator;
  const doneOrder = companyView.orders.find((item) => item.id === orderId);
  assert.equal(doneOrder.state, 'delivered');
  assert.equal(doneOrder.ledger.length, rows.length);
  assert.ok(doneOrder.ledger.every((line) => /^[a-f0-9]{6}$/.test(line.member) && line.rate === null));
  assert.equal(doneOrder.totals.compute, 2 * lots - 1);
  assert.deepEqual(companyView.basis, { channel: 'coconala', ...TEST_BASIS['account:coconala'] });
  assert.equal(workMemberCode(a), a.slice(9, 15));
});

void test('受注の前の空き容量が足りない仕事は、下書きを作らず保留にし、受けもしない', async (t) => {
  const w = await setup(t);
  for (const who of ['member-a', 'member-b']) await join(w, who, 5);
  await w.app.grant('company', 30);
  await w.provider('provider-a');
  await w.provider('company'); // 依頼する人の端末は、自分の依頼を取らないので、引き受ける人に数えない。
  const page = postingFromCoconalaPage(readCoconalaRequest(CSV_PAGE, CSV_URL));
  const held = await w.call('company', { action: 'draft', source: { kind: 'page', html: CSV_PAGE, url: CSV_URL } });
  assert.equal(held.status, 200);
  assert.equal(held.body.draft.decision, 'hold');
  assert.equal(held.body.draft.proposal, null);
  assert.match(held.body.draft.reasons.join(' '), /人の確認が 3 件分足りない/);
  assert.match(held.body.draft.reasons.join(' '), /計算を引き受けている人が足りない（今 1 人。1 つの塊に持ち主の違う端末が 2 台要る）/);
  const body = { action: 'accept', posting: page, orderRef: 'talk-0002', answers: accept, csv: openDataCsv(), questions: QUESTIONS };
  const refused = await w.call('company', body);
  assert.equal(refused.status, 409);
  assert.match(refused.body.error, /空き容量/);
  // 3 人目が参加すると人は足りるが、計算を引き受けている人が 1 人だけ。
  await join(w, 'member-c', 5);
  const fewDevices = await w.call('company', body);
  assert.equal(fewDevices.status, 409);
  assert.match(fewDevices.body.error, /計算を引き受けている人が足りない/);
  // 2 人目が端末を出すと人数は足りるが、運営の計算枠（30）が塊の値段の合計に足りない。
  await w.provider('provider-b');
  const noPoints = await w.call('company', body);
  assert.equal(noPoints.status, 409);
  assert.match(noPoints.body.error, /計算枠が足りない（必要 \d+、残り 30）/);
  assert.equal(w.f.sql.prepare('SELECT count(*) AS n FROM noah_work_orders').get().n, 0);
  assert.equal(w.f.sql.prepare('SELECT count(*) AS n FROM noah_compute_pool_jobs WHERE canary = 0').get().n, 0, '受けない仕事は、端末へも送らない');
  assert.equal(await w.app.points('company'), 30);
});

void test('分けてよいと答えていない・個人情報を含む仕事・根拠の無い売り場は、人と端末に回さない。取消しは送った計算を止め、取引番号を空ける', async (t) => {
  const w = await setup(t);
  for (const who of ['member-a', 'member-b', 'member-c']) await join(w, who, 5);
  await w.app.grant('company', 1000);
  await w.provider('provider-a');
  await w.provider('provider-b');
  const posting = postingFromCoconalaPage(readCoconalaRequest(CSV_PAGE, CSV_URL));
  const base = { action: 'accept', posting, orderRef: 'talk-0003', csv: openDataCsv(40), questions: QUESTIONS };
  for (const answers of [{ ai: true, split: false, inputPublic: true }, { ai: true, split: true, inputPublic: false }, { ai: false, split: true, inputPublic: true }]) {
    const refused = await w.call('company', { ...base, answers });
    assert.equal(refused.status, 409, JSON.stringify(answers));
  }
  const personal = { ...posting, body: posting.body + '\n顧客リストを含みます。' };
  assert.equal(readSplitPermission(personal).state, 'no');
  const refused = await w.call('company', { ...base, posting: personal, answers: accept });
  assert.equal(refused.status, 409);
  assert.match(refused.body.error, /会社の中だけ/);

  // 会社で受けてよい根拠（task 156）が無い売り場の仕事は、受けて参加者に分けない。下書きまでは作れる。
  assert.equal(NOAH_COMPANY_BASIS['account:coconala'], undefined, 'ココナラの規約の文は、まだ確かめていない');
  const noBasis = await setup(t, { basis: NOAH_COMPANY_BASIS });
  assert.equal((await noBasis.call('company', { action: 'draft', source: { kind: 'page', html: CSV_PAGE, url: CSV_URL } })).status, 200);
  const withoutBasis = await noBasis.call('company', { ...base, answers: accept });
  assert.equal(withoutBasis.status, 409);
  assert.match(withoutBasis.body.error, /根拠/);
  assert.equal((await noBasis.call('company')).body.operator.basis.text, null);

  // 受けた後に取り消すと、まだ待っている計算の依頼を止め、預けた計算枠は戻る。採用した単位が無ければ台帳は空のまま。同じ取引番号で受け直せる。
  const accepted = await w.call('company', { ...base, answers: accept });
  assert.equal(accepted.status, 200, JSON.stringify(accepted.body));
  const { orderId } = accepted.body;
  const order = (await w.call('company')).body.operator.orders.find((item) => item.id === orderId);
  assert.equal(await w.app.points('company'), 1000 - 10 * order.lots.length);
  const cancelled = await w.call('company', { action: 'cancel', orderId, revision: order.revision, reason: '依頼者の都合で取りやめ' });
  assert.equal(cancelled.status, 200, JSON.stringify(cancelled.body));
  assert.equal(cancelled.body.recorded, 0);
  assert.deepEqual(w.f.sql.prepare('SELECT status FROM noah_compute_pool_jobs WHERE canary = 0').all().map((row) => row.status), ['cancelled']);
  assert.equal(await w.app.points('company'), 1000, '終わっていない塊の分は返る');
  assert.equal(w.f.sql.prepare('SELECT count(*) AS n FROM noah_work_contributions').get().n, 0);
  assert.equal(w.f.sql.prepare('SELECT count(*) AS n FROM noah_work_lots WHERE source IS NOT NULL').get().n, 0);
  const tasks = (await w.call('member-a')).body.tasks;
  assert.ok(tasks.every((task) => task.state === 'closed'));
  assert.equal((await w.call('company', { ...base, answers: accept })).status, 200, '取り消した取引番号は受け直せる');
});

void test('期限までに通らなかった塊は、次の回の依頼番号で送り直す（同じ塊を二重に数えない・通らなかった回の計算枠は返る）', async (t) => {
  const w = await setup(t);
  for (const who of ['member-a', 'member-b', 'member-c']) await join(w, who, 5);
  await w.app.grant('company', 1000);
  const deviceA = await w.provider('provider-a');
  const deviceB = await w.provider('provider-b');
  const posting = postingFromCoconalaPage(readCoconalaRequest(CSV_PAGE, CSV_URL));
  const accepted = await w.call('company', { action: 'accept', posting, orderRef: 'talk-0004', answers: accept, csv: openDataCsv(40), questions: QUESTIONS });
  assert.equal(accepted.status, 200, JSON.stringify(accepted.body));
  const { orderId } = accepted.body;
  const lots = accepted.body.lots;
  w.f.advance(31 * 60_000); // みんなの計算の依頼の期限（30 分）を過ぎる。
  let order = (await w.call('company')).body.operator.orders.find((item) => item.id === orderId);
  assert.ok(order.lots.every((lot) => lot.status === 'failed' && lot.attempt === 1));
  assert.equal(await w.app.points('company'), 1000, '期限が切れた回の計算枠は返る');
  const resent = await w.call('company', { action: 'resend', orderId });
  assert.equal(resent.status, 200, JSON.stringify(resent.body));
  assert.equal(resent.body.sent, lots);
  order = (await w.call('company')).body.operator.orders.find((item) => item.id === orderId);
  assert.ok(order.lots.every((lot) => lot.status === 'open' && lot.attempt === 2));
  assert.equal(await w.work(deviceA), lots);
  assert.equal(await w.work(deviceB), lots);
  order = (await w.call('company')).body.operator.orders.find((item) => item.id === orderId);
  assert.ok(order.lots.every((lot) => lot.verified && lot.verifiedBy === 'quorum'));
  assert.equal((await w.call('company', { action: 'resend', orderId })).body.sent, 0, '検証を通った塊は送り直さない');
  assert.equal(await w.app.points('company'), 1000 - 10 * lots, '通った回の分だけ払う');
  assert.deepEqual(w.f.sql.prepare('SELECT status FROM noah_compute_pool_jobs WHERE canary = 0 ORDER BY created_at, rowid').all().map((row) => row.status), ['expired', 'done']);
  const ids = await Promise.all([1, 2].map((attempt) => workJobRequestId(orderId, attempt)));
  assert.notEqual(ids[0], ids[1]);
  assert.match(ids[1], /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.equal(await workJobRequestId(orderId, 2), ids[1]);
});

void test('入口の決まり: 閉の間は参加者を受けず、運営の操作は審査者だけ。書き込みは同じ Origin・本人の印・JSON・大きさの上限', async (t) => {
  const w = await setup(t, { open: false });
  assert.deepEqual((await w.call('member-a')).body, { open: false, signedIn: true, ownerScope: await w.scopeOf('member-a') });
  assert.equal((await join(w, 'member-a', 5)).status, 404);
  const preview = await w.call('company');
  assert.equal(preview.body.reviewerPreview, true);
  assert.equal(preview.body.reviewer, true);
  assert.equal((await join(w, 'company', 5)).status, 200, '審査者は閉の間も試せる');
  for (const action of ['search', 'draft', 'accept', 'resend', 'review', 'decide', 'deliver', 'cancel'])
    assert.equal((await w.call('member-a', { action })).status, 404, action);
  assert.equal((await w.call('company', { action: 'join', humanCapacity: 5, consentVersion: WORK_SHARE_CONSENT }, '', { origin: 'https://evil.test' })).status, 403);
  assert.equal((await w.call('company', { action: 'join', humanCapacity: 5, consentVersion: WORK_SHARE_CONSENT }, '', { [OWNER_SCOPE_HEADER]: await w.scopeOf('other') })).status, 409);
  assert.equal((await w.call('company', { action: 'join', humanCapacity: 51, consentVersion: WORK_SHARE_CONSENT })).status, 400);
  assert.equal((await w.call('company', { action: 'join', humanCapacity: 1, consentVersion: WORK_SHARE_CONSENT, extra: 1 })).status, 400);
  assert.equal((await w.call('company', { action: 'join', humanCapacity: 1, computeCapacity: 5, consentVersion: WORK_SHARE_CONSENT })).status, 400,
    '端末の計算の件数は受けない（みんなの計算に端末を登録する）');
  const open = await setup(t);
  const big = await open.call('member-a', { action: 'answer', taskId: 'x'.repeat(5000), option: 'はい' });
  assert.equal(big.status, 413, '参加者の送信は 4 KiB まで');
  const noRead = await setup(t, { readPage: null });
  const off = await noRead.call('company', { action: 'search' });
  assert.equal(off.status, 409);
  assert.match(off.body.error, /NOAH_WORK_SHARE_PUBLIC_READ/);
  // みんなの計算が閉じている間は、受けて分けない（運営の画面は、閉じている事を出す）。
  const closed = await setup(t, { closed: true });
  for (const who of ['member-a', 'member-b', 'member-c']) await join(closed, who, 5);
  const view = (await closed.call('company')).body.operator;
  assert.deepEqual([view.pool.open, view.capacity.computeFree], [false, 0]);
  const posting = postingFromCoconalaPage(readCoconalaRequest(CSV_PAGE, CSV_URL));
  const refused = await closed.call('company', { action: 'accept', posting, orderRef: 'talk-0005', answers: accept, csv: openDataCsv(40), questions: QUESTIONS });
  assert.equal(refused.status, 409);
  assert.match(refused.body.error, /NOAH_COMPUTE_POOL/);
});

void test('公開頁の読み方: 一覧のカード・1 件の頁・コピーした文面。台本の中身と募集者の欄は読まない', async () => {
  const cards = readCoconalaBoard(BOARD);
  assert.deepEqual(cards.map((card) => [card.requestId, card.open]), [['9000001', true], ['9000002', true], ['9000003', false], ['9000004', true]]);
  assert.equal(cards[0].budgetText, '5,000 円 〜 10,000 円');
  assert.equal(cards[0].applicants, 3);
  assert.deepEqual(pickPostingsToRead(cards, []).map((card) => card.requestId), ['9000002', '9000001'], '売れる型の語に多く当たる順。受付終了と型に当たらない物は読まない');
  assert.deepEqual(pickPostingsToRead(cards, ['9000002']).map((card) => card.requestId), ['9000001']);
  assert.equal(pickPostingsToRead(cards, [])[0].url, 'https://coconala.com/requests/9000002', '読む順に並べても、カードの URL を落とさない');
  const page = readCoconalaRequest(CSV_PAGE, CSV_URL);
  assert.equal(page.title, '公開データ（公衆トイレの一覧）のCSVの重複削除と整形');
  assert.equal(page.category, 'データ整理・クリーニング');
  assert.equal(page.budgetText, '5,000 円 〜 10,000 円');
  assert.equal(page.closesText, '2026年11月29日');
  assert.equal(page.orderRate, 60);
  assert.equal(page.open, true);
  assert.match(page.brief, /&などの記号/);
  assert.doesNotMatch(page.brief, /機密保持/);
  const posting = postingFromCoconalaPage(page);
  assert.deepEqual([posting.budgetMinYen, posting.budgetMaxYen, posting.closesOn, posting.deliveryOn, posting.applicants, posting.clientRequiresNda], [5000, 10000, '2026-11-29', '2026-12-05', 3, false]);
  // コピーした文面に募集者の欄（認証状況の NDA）が含まれても、そこから下は読まない。
  const copied = ['タイトル: 公開データ（公衆トイレの一覧）のCSVの重複削除と整形', '予算', '5,000 円 〜 10,000 円', '締切日 2026年11月29日', '募集内容', page.brief, '募集者情報', '認証状況', '機密保持契約(NDA)'].join('\n');
  const pasted = postingFromCoconalaText({ text: copied, url: CSV_URL });
  assert.equal(pasted.clientRequiresNda, false);
  assert.equal(pasted.budgetMaxYen, 10000);
  assert.throws(() => readCoconalaRequest(CSV_PAGE, 'https://example.com/requests/1'), /ココナラ/);
  const lane = postingFromLaneDetail(LANE);
  assert.equal(readSplitPermission(lane).state, 'yes');
  assert.deepEqual(readPostingInput(posting), posting);
  assert.throws(() => readPostingInput({ ...posting, url: 'https://evil.test/requests/9000001' }), /読み直して/);
  // 公開頁を読む口は、決まった URL だけを、リダイレクトを追わずに読む。
  let seen;
  const html = await readCoconalaPublicPage(CSV_URL, async (url, init) => { seen = { url, init }; return new Response(CSV_PAGE, { headers: { 'content-type': 'text/html; charset=utf-8' } }); });
  assert.equal(html, CSV_PAGE);
  assert.deepEqual([seen.init.method, seen.init.redirect, seen.init.headers['User-Agent']], ['GET', 'manual', 'Noah-ReadOnly/1.0']);
  await assert.rejects(readCoconalaPublicPage('https://coconala.com/mypage'), /一覧か、1 件の頁/);
  await assert.rejects(readCoconalaPublicPage(CSV_URL, async () => new Response('', { status: 302, headers: { location: 'https://coconala.com/login' } })), /読めませんでした/);
});

void test('分け方と下書きの決まり: 塊は 4,096 バイト以内・重複は塊をまたいでも 1 つ・下書きは送らない・計算の空きはみんなの計算で決まる', () => {
  const split = splitCsvForDevices(openDataCsv());
  for (const chunk of split.chunks) assert.ok(new TextEncoder().encode(chunk.source).length <= 4096);
  assert.equal(split.chunks.reduce((sum, chunk) => sum + chunk.rows, 0), split.keptRows);
  assert.equal(split.removedDuplicates, 7, '端を整えると同じ行 6 つと、最後の塊の重複 1 つ');
  assert.throws(() => splitCsvForDevices('a,b\n' + 'x'.repeat(5000) + ',1\n'), /1行が長すぎる/);
  assert.throws(() => splitCsvForDevices('a,a\n1,2\n'), /同じ列名/);
  assert.throws(() => splitCsvForDevices('見出しだけ\n'), /データの行/);
  assert.ok(WORK_DEVICE_OFFERS['csv-cleanup']);
  const posting = postingFromCoconalaPage(readCoconalaRequest(CSV_PAGE, CSV_URL));
  const members = ['a', 'b', 'c'].map((letter) => ({ scope: 'owner-v1:' + letter.repeat(64), humanFree: 3 }));
  const pool = { open: true, points: 50, lotCost: 10, providers: 2, replication: 2 };
  const capacity = { members, pool, operator: null };
  const unconfirmed = { ...posting, body: posting.body.replace('公開データなので、複数人で分担しての作業も可です。', '') };
  const draft = draftWork({ posting: unconfirmed, today: '2026-11-20', company: { name: '窓口' }, capacity });
  assert.equal(draft.decision, 'draft');
  assert.equal(draft.conditions.split.state, 'unconfirmed');
  assert.match(draft.proposal.text, /分けて処理してよいか/);
  assert.equal(draft.sendAllowed, false);
  assert.equal(draft.applyAllowed, false);
  const fit = capacityFit({ humanItems: 3, quorum: 3, lots: 6 }, capacity);
  assert.deepEqual([fit.fits, fit.shortHuman, fit.shortCompute, fit.needPoints, fit.computeFree], [false, 0, 1, 60, 5]);
  assert.match(fit.reasons.join(' '), /計算枠が足りない（必要 60、残り 50）/);
  const few = capacityFit({ humanItems: 3, quorum: 3, lots: 2 }, { ...capacity, pool: { ...pool, providers: 1 } });
  assert.equal(few.shortCompute, 2, '1 つの塊に、持ち主の違う端末が 2 台要る');
  assert.match(few.reasons.join(' '), /計算を引き受けている人が足りない/);
  assert.match(capacityFit({ humanItems: 0, quorum: 3, lots: 1 }, { ...capacity, pool: { ...pool, open: false } }).reasons.join(' '), /受け付けていない/);
  assert.equal(capacityFit({ humanItems: 3, quorum: 3, lots: 0 }, { ...capacity, pool: { ...pool, open: false } }).fits, true, '端末の工程が無い仕事は、みんなの計算を使わない');
  assert.throws(() => capacityFit({ humanItems: 1, quorum: 3, lots: 1 }, { ...capacity, pool: { ...pool, lotCost: 0 } }), /みんなの計算の様子/);
  for (const [text, state] of [['複数人での作業は不可です。', 'no'], ['再委託可。', 'yes'], ['チームで使う可愛いスライド', 'unconfirmed'], ['外注さんを募集しています', 'unconfirmed']])
    assert.equal(readSplitPermission({ ...posting, body: text }).state, state, text);
});
