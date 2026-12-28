// 300 人の試行の続き（2026-12-04。codex の指示書 160 の 4.3、監査 2026-11-26 の「300 人試用の合否に影響する集計」）:
// 成果を経路に結んだカードと、試行に入った後の成功に結び付けて数える（既定案）・経路ごとの、また使った人・300 人の到達の確定と数え直し・
// 定期便の本人の分と有料の差し引きを、確定した次の月から始める・本人の任意の売上の報告と、定期便の受領番号つきの入金を混ぜない。
// 表は本番と同じ migration（tests/fixtures/noah/intake.mjs。0068 を含む）。棚のカードは、審査者が実際に動かして確かめた物（tests/noah-trial.test.mjs と同じ道）。
// 試行の参加者の接続と依頼は、数える問い合わせが読む行だけを、表に直に書く（tests/noah-trial.test.mjs と同じ。つなぐ・頼むの作りは別の試験が見る）。
// 仕様: docs/noah/trial-300.md の 11 章。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { noahToolSha256 } from '../lib/noah-form.ts';
import { parseNoahFlags } from '../lib/noah-flags.ts';
import { createNoahShelfApi } from '../lib/noah-shelf-api.ts';
import { parseNoahShelfFlags } from '../lib/noah-shelf.ts';
import { createNoahTeikibinApi } from '../lib/noah-teikibin-api.ts';
import { createNoahTrialApi } from '../lib/noah-trial-api.ts';
import { createNoahTrialStore, noahTrialStartMonth } from '../lib/noah-trial.ts';
import { NOAH_TRIAL_REACH_PEOPLE, NOAH_TRIAL_REACH_TEXT, noahTrialNextMonth, noahTrialPayoutProblem, noahTrialStartMonthOf } from '../lib/noah-trial-reach.ts';
import * as ownerIntent from '../lib/owner-intent.ts';
import * as askView from '../lib/noah-ask-view.ts';
import * as botNotice from '../lib/noah-bot-notice.ts';
import * as formLib from '../lib/noah-form.ts';
import * as readyView from '../lib/noah-ready-view.ts';
import * as surface from '../lib/noah-surface.ts';
import { mcpServer, tool } from './fixtures/noah/mcp-server.mjs';
import { world, familyId, hostOf, uuid, OPEN, ORIGIN } from './fixtures/noah/connect-world.mjs';
import { screen } from './fixtures/noah/screen.mjs';
import { TEIKIBIN_MIGRATIONS } from './fixtures/noah/teikibin.mjs';

const REVIEWER = 'reviewer-a';
const TRIAL_OPEN = { ...OPEN, NOAH_SHELF_PUBLIC: 'true', NOAH_TRIAL_OPEN: 'true' };
const DAY = 86_400_000, H = 'a'.repeat(64);
// 定期便の試験だけの鍵（32 文字以上の決まりを満たす、意味の無い値）。
const KEY = 'teikibin-'.repeat(5);
const lookup = () => tool('lookup', true, { description: 'Looks up a player.', inputSchema: { type: 'object', required: ['query'], properties: { query: { type: 'string', maxLength: 200 } } } });
const shaOf = (d) => noahToolSha256({ name: d.name, description: d.description ?? '', inputSchema: d.inputSchema, readOnly: d.annotations?.readOnlyHint === true });
const card = (change = {}) => ({
  schema: 'noah-package/1', id: 'pkg:player-lookup', shelf: 'earn', topic: 'research', title: '選手を調べる', promise: '選手の名前を渡すと、記録の要点が返ります。',
  give: '選手の名前', get: '記録の要点', have: ['topic'], want: 'summary',
  steps: [{ ref: { kind: 'family', familyId: familyId(1), tool: 'lookup' }, consumes: ['topic'], produces: 'summary', ownerMinutes: 1 }],
  checks: [{ id: 'has-answer', text: '答えが返っている', judge: 'rule' }], position: 10, status: 'draft', revision: 1, ...change,
});
const STATS_CARD = {
  id: 'pkg:player-stats', title: '選手の数を調べる', promise: '選手の名前を渡すと、数の表が返ります。', get: '数の表', position: 20,
  steps: [{ ref: { kind: 'family', familyId: familyId(1), tool: 'stats' }, consumes: ['topic'], produces: 'summary', ownerMinutes: 1 }],
};

/** 入口を、その人として呼ぶ（user が null なら未サインイン）。tests/noah-trial.test.mjs と同じ。 */
function api(w, user, env = TRIAL_OPEN, create = createNoahTrialApi, path = '/api/noah/trial') {
  const handler = create({
    db: w.f.db, now: w.f.time, reviewers: [REVIEWER], flags: parseNoahFlags(env), shelfFlags: parseNoahShelfFlags(env),
    authenticate: async () => { if (!user) throw Error('UNAUTHORIZED'); return user; },
  });
  const send = async (method, query, body, headers = {}) => {
    const base = method === 'GET' ? {} : { Origin: ORIGIN, 'Content-Type': 'application/json', 'X-Rock-Owner-Scope': user ? await ownerIntent.ownerScopeFor(user) : '' };
    const response = await handler(new Request(ORIGIN + path + query, { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }), headers: { ...base, ...headers } }));
    return { status: response.status, body: await response.json() };
  };
  return { get: (query = '') => send('GET', query), post: (body, headers) => send('POST', '', body, headers) };
}

/**
 * 審査者が Agent 1 の lookup と stats を動かし、「稼ぐ・仕事を省く」の棚にカードを 2 枚載せた世界（選手を調べる＝lookup、選手の数を調べる＝stats）。
 * 下書きのままのカード（pkg:draft-lookup）も 1 枚置く。
 */
async function shelved(t) {
  const definitions = [lookup(), tool('stats')];
  const w = await world(t, { [hostOf(1)]: mcpServer({ tools: definitions }) }, { reviewers: [REVIEWER], env: TRIAL_OPEN });
  const waiting = [], reviewer = w.as(REVIEWER, { waitUntil: (work) => { waiting.push(work); } });
  await reviewer.connect(familyId(1), uuid(1));
  await reviewer.ask({ id: uuid(100), connectionId: uuid(1), form: { tool: 'lookup', toolSha256: await shaOf(definitions[0]), input: { query: 'x' } }, screen: 'narrow' });
  await reviewer.ask({ id: uuid(101), connectionId: uuid(1), form: { tool: 'stats', toolSha256: await shaOf(definitions[1]), input: {} }, screen: 'narrow' });
  await Promise.all(waiting.splice(0));
  const shelf = api(w, REVIEWER, TRIAL_OPEN, createNoahShelfApi, '/api/noah/shelf');
  for (const pkg of [card(), card(STATS_CARD)]) {
    assert.equal((await shelf.post({ action: 'put', package: pkg, revision: null })).status, 200);
    assert.equal((await shelf.post({ action: 'verify', id: pkg.id, revision: 1 })).body.listed, true, pkg.id);
  }
  assert.equal((await shelf.post({ action: 'put', package: card({ id: 'pkg:draft-lookup', title: '下書きのカード', position: 30 }), revision: null })).status, 200);
  return w;
}

let serial = 5000;
/** 参加者の接続の行（at: 書いた時刻。connected: つながったか。family: どの Agent か）。 */
function connection(w, owner, { connected = true, family = familyId(1), at = w.f.time() } = {}) {
  const id = uuid(++serial);
  w.f.sql.prepare(`INSERT INTO noah_connections(id,owner_id,family_key,agent_id,digest,request_sha256,connect_json,connect_sha256,plan_sha256,place,state,consent_json,price_json,cost_taps,cost_typed,revision,created_at,updated_at,connected_at)
    VALUES(?,?,?,?,?,?,'{}',?,?,'provider',?,'{}','{"model":"free"}',0,0,1,?,?,?)`).run(id, owner, family, family, H, H, H, H, connected ? 'connected' : 'failed', at, at, connected ? at + 100 : null);
  return id;
}
/** 依頼の行（at: 頼んだ時刻。終わった依頼は at + 1000 に終わる）。 */
function ask(w, owner, connectionId, at, { state = 'succeeded', tool: name = 'lookup' } = {}) {
  const done = ['succeeded', 'failed', 'stopped', 'limit', 'unknown'].includes(state);
  w.f.sql.prepare(`INSERT INTO noah_asks(id,owner_id,connection_id,work_id,request_sha256,mode,host,tool,tool_sha256,state,revision,created_at,updated_at,finished_at)
    VALUES(?,?,?,?,?,'form',?,?,?,?,1,?,?,?)`).run(uuid(++serial), owner, connectionId, `work-${serial}`, H, hostOf(1), name, H, state, at, at, done ? at + 1000 : null);
}
const enter = async (w, owner, via) => assert.equal((await api(w, owner).post({ action: 'enter', via })).body.entered, true, owner);
const state = async (w) => (await api(w, REVIEWER).get('?state=1')).body;
/** 経路で n 人が入り、つなぎ、試行に入った後に、経路のカードの道具（lookup）で成果が返る。返すのは、人ごとの接続。 */
async function reached(w, via, prefix, n) {
  const out = {};
  for (let i = 1; i <= n; i++) {
    const owner = `${prefix}-${i}`;
    await enter(w, owner, via);
    out[owner] = connection(w, owner);
    ask(w, owner, out[owner], w.f.time() + 1000);
  }
  return out;
}

/**
 * 定期便の台帳の入口（lib/noah-teikibin-server.ts と同じく、試行の開始の月を渡す）。表は本番と同じ migration（0055 と 0071）を、同じ DB に流す。
 * 台帳は、要る表が全部ある時だけ開く（spec-124 の R15）ので、0071（有料の同意・訂正）も流す。
 */
function ledger(w) {
  for (const name of TEIKIBIN_MIGRATIONS) {
    w.f.sql.exec(readFileSync(new URL(`../drizzle/${name}`, import.meta.url), 'utf8').replaceAll('--> statement-breakpoint', ''));
  }
  const handler = createNoahTeikibinApi({
    db: w.f.db, now: w.f.time, reviewers: [REVIEWER], flags: { open: true, key: KEY, warnings: [] },
    authenticate: async (request) => { const user = request.headers.get('x-test-user'); if (!user) throw Error('UNAUTHORIZED'); return user; },
    trialStartMonth: () => noahTrialStartMonth(w.f.db),
  });
  const call = async (who, method, query = '', body) => {
    const headers = { origin: ORIGIN, 'content-type': 'application/json', 'x-test-user': who, 'X-Rock-Owner-Scope': await ownerIntent.ownerScopeFor(who) };
    const response = await handler(new Request(`${ORIGIN}/api/noah/teikibin${query}`, { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }));
    return { status: response.status, body: await response.json() };
  };
  const operator = (body) => call(REVIEWER, 'POST', '', body);
  const preview = (month, { dividend = 0, price = null } = {}) =>
    call(REVIEWER, 'GET', `?${new URLSearchParams({ preview: month, form: 'cash', reserve: '0', dividend: String(dividend), ...(price === null ? {} : { price: String(price) }) })}`);
  /** 下書きを見て、その digest で締める（運営の画面と同じ順）。 */
  const close = async (month, params = {}) => {
    const draft = await preview(month, params);
    if (draft.status !== 200) return draft;
    return operator({ action: 'close', month, form: 'cash', reserveBps: 0, dividendBps: params.dividend ?? 0, planPrice: params.price ?? null, digest: draft.body.digest });
  };
  /** 受け取る人を 1 人（申し込み → 運営が確かめる）。 */
  const member = async (owner) => {
    const code = (await call(owner, 'POST', '', { action: 'join' })).body.person.code;
    assert.equal((await operator({ action: 'verify', code, method: 'bank_account', identity: `0001-${owner}-1234567` })).status, 200);
  };
  return { call, operator, preview, close, member };
}

void test('既定案: someone who never succeeded on the route card but succeeded on another card is not counted; a success before entering is not counted; a route without a card counts any card after entering', async (t) => {
  const w = await shelved(t), operator = api(w, REVIEWER);
  assert.equal((await operator.post({ action: 'channel', via: 'video-1', label: '動画 1（選手を調べる）', wave: 3, packageId: 'pkg:player-lookup' })).status, 200);
  assert.equal((await operator.post({ action: 'channel', via: 'salon-1', label: 'サロン', wave: 1 })).status, 200);
  const at = w.f.time(), before = at - DAY, early = {};
  // 試行の前から、カードの道具で成功していた人（a3・a4 と、サロンの s2）。
  for (const owner of ['a3', 'a4', 's2']) { early[owner] = connection(w, owner, { at: before }); ask(w, owner, early[owner], before); }
  for (const owner of ['a1', 'a2', 'a3', 'a4', 'a5', 'a6']) await enter(w, owner, 'video-1');
  for (const owner of ['s1', 's2']) await enter(w, owner, 'salon-1');
  ask(w, 'a1', connection(w, 'a1'), at + 1000);                                                // 経路のカードの道具で成功（数える）
  const a2 = connection(w, 'a2');
  ask(w, 'a2', a2, at + 1000, { tool: 'stats' });                                                 // 別のカード（選手の数を調べる）の道具でだけ成功（数えない）
  ask(w, 'a4', early.a4, at + 1000);                                                              // 試行の前にも、入った後にも成功（入った後を数える）
  ask(w, 'a5', connection(w, 'a5', { family: familyId(2) }), at + 1000, { tool: 'other' });      // 別の Agent でだけ成功（数えない。接続も、このカードの系列ではない）
  connection(w, 'a6', { connected: false });                                                      // つながらなかった
  ask(w, 's1', connection(w, 's1'), at + 1000, { tool: 'stats' });                                // カードを決めない経路は、どのカードの成功も数える

  let s = await state(w);
  // 段 3 まで（8 人）: 押した a1〜a4・a6・s1・s2、つながった a1〜a4・s1・s2、成果 a1・a4・s1。a2（別のカードだけ）・a3 と s2（試行の前だけ）は数えない。
  assert.deepEqual(s.waves[2].counts, { pressed: 7, connected: 6, firstResult: 3, returned: 0 });
  assert.deepEqual(s.waves[0].counts, { pressed: 2, connected: 2, firstResult: 1, returned: 0 }, '段 1 はサロンの 2 人だけ');
  assert.deepEqual(s.funnel, [{ via: 'video-1', entered: 6, connected: 4, firstResult: 2 }]);
  assert.deepEqual(s.channels.map((row) => [row.via, row.packageId ?? null]), [['salon-1', null], ['video-1', 'pkg:player-lookup']]);
  assert.deepEqual(Object.keys(s.channels[0]).sort(), ['closedAt', 'createdAt', 'label', 'via', 'wave'], 'カードを決めない経路の行の形は、今までと同じ');
  // a2 が、後で経路のカードの道具でも成功すると、そこから数える（別のカードの成功は、最後まで数えない）。
  ask(w, 'a2', a2, at + 2 * DAY);
  s = await state(w);
  assert.deepEqual([s.waves[2].counts.firstResult, s.funnel[0].firstResult], [4, 3]);
  // 応答に、本人の ID は無い。
  assert.doesNotMatch(JSON.stringify(s), /"(?:a|s)[1-6]"/);
});

void test('経路ごとの、また使った人: the same definition as the totals (asked again on a later UTC day with the same counting), shown for routes of five or more', async (t) => {
  const w = await shelved(t), operator = api(w, REVIEWER);
  await operator.post({ action: 'channel', via: 'video-2', label: '動画 2', wave: 2, packageId: 'pkg:player-lookup' });
  await operator.post({ action: 'channel', via: 'talk-1', label: '実演会', wave: 2 });
  await operator.post({ action: 'channel', via: 'friend', label: '紹介', wave: 2 });
  const at = w.f.time(), v = {}, k = {};
  for (const owner of ['r1', 'r2', 'r3', 'r4', 'r5', 'r6']) { await enter(w, owner, 'video-2'); v[owner] = connection(w, owner); }
  for (const owner of ['r1', 'r2', 'r3', 'r4', 'r5']) ask(w, owner, v[owner], at + 1000);       // 5 人が成果まで
  ask(w, 'r1', v.r1, at + DAY + 1000);                                    // 次の日に、カードへもう 1 回（また使った）
  ask(w, 'r2', v.r2, at + 2000);                                          // 同じ日の 2 回目（数えない）
  ask(w, 'r3', v.r3, at + DAY + 1000, { tool: 'stats' });                 // 次の日に、別のカードへ（数えない）
  ask(w, 'r4', v.r4, at + 2 * DAY, { state: 'failed' });                  // 2 日後に、カードへもう 1 回（成果でなくても、また使った。今の定義と同じ）
  ask(w, 'r6', v.r6, at + DAY + 1000, { state: 'failed' });               // 成果の無い人の 2 回目（数えない）
  for (const owner of ['k1', 'k2', 'k3', 'k4', 'k5']) { await enter(w, owner, 'talk-1'); k[owner] = connection(w, owner); ask(w, owner, k[owner], at + 1000); }
  ask(w, 'k1', k.k1, at + DAY + 1000, { tool: 'stats' });                 // カードを決めない経路は、別のカードへ頼んでも、また使った
  for (const owner of ['f1', 'f2']) { await enter(w, owner, 'friend'); const c = connection(w, owner); ask(w, owner, c, at + 1000); ask(w, owner, c, at + DAY + 1000); }

  const s = await state(w);
  // 5 人未満の経路（friend の 2 人）は、また使った人も出さない（経路ごとの数と同じ経路が並ぶ）。
  assert.deepEqual(s.reuse, [{ via: 'talk-1', firstResult: 5, returned: 1 }, { via: 'video-2', firstResult: 5, returned: 2 }]);
  assert.deepEqual(s.funnel.map((row) => row.via), s.reuse.map((row) => row.via));
  // 段 2 の、また使った人は、全部の経路の合計（talk-1 の 1・video-2 の 2・friend の 2）。
  assert.deepEqual(s.waves[1].counts, { pressed: 13, connected: 13, firstResult: 12, returned: 5 });
  assert.deepEqual(s.waves[1].text, ['人数が足りません（成果まで行った人 12 / 100）']);
});

void test('300 人の到達: confirmed only at 300 by a reviewer; who, when, the counts and the start month are kept; a recount needs a reason and keeps or withdraws the month', async (t) => {
  const w = await shelved(t), operator = api(w, REVIEWER), scope = await ownerIntent.ownerScopeFor(REVIEWER);
  await operator.post({ action: 'channel', via: 'video-3', label: '動画 3', wave: 3, packageId: 'pkg:player-lookup' });
  const at = w.f.time();
  const conn = await reached(w, 'video-3', 'p', NOAH_TRIAL_REACH_PEOPLE - 1);
  await enter(w, 'p-300', 'video-3');
  conn['p-300'] = connection(w, 'p-300');
  let s = await state(w);
  assert.deepEqual([s.reach.people, s.reach.counted, s.reach.canConfirm, s.reach.canRecount, s.reach.startMonth, s.reach.decisions], [300, 299, false, false, null, []]);
  assert.deepEqual(await operator.post({ action: 'reach' }), { status: 409, body: { error: 'まだ 300 人に届いていません（成果まで行った人 299 / 300）。' } });
  // 300 人目が、別のカードでだけ成功しても、届かない（既定案）。経路のカードで成功すると届く。
  ask(w, 'p-300', conn['p-300'], at + 1000, { tool: 'stats' });
  assert.equal((await operator.post({ action: 'reach' })).status, 409);
  ask(w, 'p-300', conn['p-300'], at + 2000);
  // 審査者でない人は確定できない。項目が違う時も断る。
  assert.equal((await api(w, 'p-1').post({ action: 'reach' })).status, 403);
  assert.equal((await operator.post({ action: 'reach', note: '余計な項目' })).status, 400);

  const confirmed = await operator.post({ action: 'reach' });
  assert.equal(confirmed.status, 200);
  // 確定した人（審査者の本人の印）・時刻・その時の 4 つの数・開始の月（2026-11-20 19:00 JST に確定 → 2026-12 から）。
  assert.deepEqual(confirmed.body.decision, { seq: 1, kind: 'confirm', counts: { pressed: 300, connected: 300, firstResult: 300, returned: 0 }, startMonth: '2026-12', previousStartMonth: null, reason: null, decidedBy: scope, decidedAt: at });
  assert.deepEqual({ ...w.f.sql.prepare('SELECT seq,kind,first_result,start_month,decided_by,decided_at FROM noah_trial_reach').get() }, { seq: 1, kind: 'confirm', first_result: 300, start_month: '2026-12', decided_by: scope, decided_at: at });
  assert.doesNotMatch(JSON.stringify(w.f.sql.prepare('SELECT * FROM noah_trial_reach').all()), /reviewer-a/, '表には生の ID を残さない');
  assert.equal(await noahTrialStartMonth(w.f.db), '2026-12');
  assert.equal((await operator.post({ action: 'reach' })).status, 409, '2 回目の確定は断る');
  s = await state(w);
  assert.deepEqual([s.reach.startMonth, s.reach.canConfirm, s.reach.canRecount, s.reach.needsReason, s.reach.decisions.length], ['2026-12', false, true, true, 1]);

  // 数え直しには理由が要る。300 人のままなら、開始の月はそのまま。
  assert.equal((await operator.post({ action: 'recount' })).status, 400);
  assert.equal((await operator.post({ action: 'recount', reason: '  ' })).status, 400);
  assert.equal((await operator.post({ action: 'recount', reason: 'x'.repeat(201) })).status, 400);
  w.f.advance(DAY);
  const kept = await operator.post({ action: 'recount', reason: '週の確かめ' });
  assert.deepEqual([kept.status, kept.body.decision.seq, kept.body.decision.kind, kept.body.decision.previousStartMonth, kept.body.decision.startMonth, kept.body.decision.decidedAt],
    [200, 2, 'recount', '2026-12', '2026-12', at + DAY]);
  // 2 人の成果が試験の利用だったので、表から除いた。数え直すと 298 人で、開始の月を取り消す（前の月と理由が残る）。
  w.f.sql.prepare("DELETE FROM noah_asks WHERE owner_id IN ('p-1','p-2')").run();
  const withdrawn = await operator.post({ action: 'recount', reason: '試験の利用 2 件を除いた' });
  assert.deepEqual([withdrawn.body.decision.counts.firstResult, withdrawn.body.decision.previousStartMonth, withdrawn.body.decision.startMonth], [298, '2026-12', null]);
  assert.equal(await noahTrialStartMonth(w.f.db), null);
  s = await state(w);
  assert.deepEqual([s.reach.counted, s.reach.startMonth, s.reach.canConfirm, s.reach.canRecount], [298, null, false, false]);
  assert.equal((await operator.post({ action: 'recount', reason: 'もう一度' })).status, 409, '取り消した後は、数え直しではなく確定し直す');
  // 次の月に 2 人が本当に成果まで行った。確定し直すには理由が要り、開始の月は、確定し直した日の次の月になる。
  w.f.advance(15 * DAY);
  for (const owner of ['p-1', 'p-2']) ask(w, owner, conn[owner], w.f.time());
  assert.equal((await operator.post({ action: 'reach' })).status, 400);
  const again = await operator.post({ action: 'reach', reason: '2 人が成果まで行き、300 人に戻った' });
  assert.deepEqual([again.status, again.body.decision.seq, again.body.decision.previousStartMonth, again.body.decision.startMonth], [200, 4, null, '2027-01']);
  s = await state(w);
  assert.deepEqual(s.reach.decisions.map((item) => [item.seq, item.kind, item.previousStartMonth, item.startMonth, item.reason]), [
    [4, 'confirm', null, '2027-01', '2 人が成果まで行き、300 人に戻った'],
    [3, 'recount', '2026-12', null, '試験の利用 2 件を除いた'],
    [2, 'recount', '2026-12', '2026-12', '週の確かめ'],
    [1, 'confirm', null, '2026-12', null],
  ]);
});

void test('the tables: a decision row keeps the state machine (confirm, recount, reason, scope), and a route card must point to a route and a card', async (t) => {
  const w = await shelved(t), scope = await ownerIntent.ownerScopeFor(REVIEWER);
  const insert = (row) => () => w.f.sql.prepare(`INSERT INTO noah_trial_reach(${Object.keys(row).join(',')}) VALUES(${Object.keys(row).map(() => '?').join(',')})`).run(...Object.values(row));
  const first = { seq: 1, kind: 'confirm', pressed: 300, connected: 300, first_result: 300, returned: 0, start_month: '2026-12', previous_start_month: null, reason: null, decided_by: scope, decided_at: 1 };
  const later = { seq: 2, kind: 'recount', pressed: 300, connected: 300, first_result: 299, returned: 0, start_month: null, previous_start_month: '2026-12', reason: '数え直した', decided_by: scope, decided_at: 2 };
  for (const change of [{ kind: 'recount' }, { start_month: null }, { previous_start_month: '2026-11' }, { start_month: '2026-13' }, { start_month: '2026-1' }, { decided_by: REVIEWER }, { decided_by: `owner-v1:${'g'.repeat(64)}` }, { seq: 0 }, { connected: 301 }]) {
    assert.throws(insert({ ...first, ...change }), /constraint failed/, JSON.stringify(change));
  }
  insert(first)();
  for (const change of [{ reason: null }, { reason: '' }, { start_month: '2027-01' }, { previous_start_month: null }, { kind: 'confirm' }, { seq: 1 }, { returned: 300 }, { first_result: 301 }]) {
    assert.throws(insert({ ...later, ...change }), /constraint failed/, JSON.stringify(change));
  }
  insert(later)();
  insert({ ...later, seq: 3, kind: 'confirm', start_month: '2027-01', previous_start_month: null, reason: '戻った' })();
  assert.deepEqual(w.f.sql.prepare('SELECT seq,kind,start_month FROM noah_trial_reach ORDER BY seq').all().map((row) => ({ ...row })), [
    { seq: 1, kind: 'confirm', start_month: '2026-12' }, { seq: 2, kind: 'recount', start_month: null }, { seq: 3, kind: 'confirm', start_month: '2027-01' },
  ]);
  await api(w, REVIEWER).post({ action: 'channel', via: 'salon-1', label: 'サロン', wave: 1 });
  const bind = (via, pkg) => () => w.f.sql.prepare('INSERT INTO noah_trial_channel_packages(via,package_id) VALUES(?,?)').run(via, pkg);
  assert.throws(bind('nope', 'pkg:player-lookup'), /FOREIGN KEY constraint failed/);
  assert.throws(bind('salon-1', 'pkg:missing'), /FOREIGN KEY constraint failed/);
  bind('salon-1', 'pkg:player-lookup')();
  assert.throws(bind('salon-1', 'pkg:player-stats'), /UNIQUE constraint failed|PRIMARY KEY/);
});

void test('a route card: only a verified card with a step on the provider server; the tag and the card are written together and never changed', async (t) => {
  const w = await shelved(t), operator = api(w, REVIEWER);
  const add = (body) => operator.post({ action: 'channel', via: 'video-1', label: '動画 1', wave: 3, ...body });
  for (const packageId of ['pkg:missing', 'pkg:draft-lookup', 'PKG:x', 7, null]) assert.equal((await add({ packageId })).status, 400, String(packageId));
  assert.equal(w.f.sql.prepare('SELECT COUNT(*) n FROM noah_trial_channels').get().n, 0, '断った時は、札も書かない');
  assert.equal((await api(w, 'owner-z').post({ action: 'channel', via: 'mine', label: '自分', wave: 1, packageId: 'pkg:player-lookup' })).status, 403);
  assert.equal((await add({ packageId: 'pkg:player-lookup', extra: 1 })).status, 400);
  const added = await add({ packageId: 'pkg:player-lookup' });
  assert.deepEqual([added.status, added.body.via, added.body.packageId], [200, 'video-1', 'pkg:player-lookup']);
  // 同じ札は、別のカードでも足せない（結んだカードは、後から変えない）。
  assert.equal((await add({ packageId: 'pkg:player-stats' })).status, 409);
  assert.deepEqual(w.f.sql.prepare('SELECT via,package_id FROM noah_trial_channel_packages').all().map((row) => ({ ...row })), [{ via: 'video-1', package_id: 'pkg:player-lookup' }]);
  // 運営の画面の選ぶ欄: 確かめたカードだけ（下書きは出ない）。名前つき。
  const s = await state(w);
  assert.deepEqual(s.cards, [{ id: 'pkg:player-lookup', title: '選手を調べる' }, { id: 'pkg:player-stats', title: '選手の数を調べる' }]);
});

void test('定期便: the dividend share and the paid plan wait for the confirmed reach and start the month after it; zero-rate closes work during the trial; a withdrawal stops them again', async (t) => {
  const w = await shelved(t), operator = api(w, REVIEWER), book = ledger(w);
  await book.member('m-1');
  await operator.post({ action: 'channel', via: 'video-3', label: '動画 3', wave: 3, packageId: 'pkg:player-lookup' });
  // 2026-11-20（日本時間）。締められるのは 2026-10 まで。入金は受領番号つき。
  assert.equal((await book.operator({ action: 'entry', month: '2026-10', kind: 'income', origin: 'product_price', companyRevenue: true, amount: 10_000, source: 'noah', reference: 'noah:order-10' })).status, 200);
  let draft = await book.preview('2026-10', { dividend: 7500 });
  assert.ok(draft.body.problems.includes(NOAH_TRIAL_REACH_TEXT.notConfirmed), JSON.stringify(draft.body.problems));
  assert.deepEqual(await book.close('2026-10', { dividend: 7500 }), { status: 409, body: { error: NOAH_TRIAL_REACH_TEXT.notConfirmed } });
  assert.deepEqual((await book.close('2026-10', { price: 600 })).body, { error: NOAH_TRIAL_REACH_TEXT.notConfirmed }, '有料の差し引きも、確定の後');
  draft = await book.preview('2026-10');
  assert.deepEqual(draft.body.problems, [], '率 0・差し引きなしの締めは、試行の間もできる');
  const zero = await book.close('2026-10');
  assert.deepEqual([zero.status, zero.body.month.dividendBps, zero.body.month.planPriceMinor], [200, 0, null]);

  // 300 人に届き、2026-11-20 に確定した → 2026-12 の締めから。
  await reached(w, 'video-3', 'p', NOAH_TRIAL_REACH_PEOPLE);
  assert.equal((await operator.post({ action: 'reach' })).body.decision.startMonth, '2026-12');
  w.f.advance(46 * DAY);   // 2027-01-05。2026-11 と 2026-12 を締められる。
  for (const month of ['2026-11', '2026-12', '2027-01']) {
    assert.equal((await book.operator({ action: 'entry', month, kind: 'income', origin: 'product_price', companyRevenue: true, amount: 10_000, source: 'noah', reference: `noah:order-${month}` })).status, 200);
  }
  const early = NOAH_TRIAL_REACH_TEXT.beforeStart('2026-11', '2026-12');
  assert.ok((await book.preview('2026-11', { dividend: 7500 })).body.problems.includes(early));
  assert.deepEqual(await book.close('2026-11', { dividend: 7500 }), { status: 409, body: { error: early } });
  assert.equal((await book.close('2026-11')).status, 200);
  const started = await book.close('2026-12', { dividend: 7500, price: 600 });
  assert.deepEqual([started.status, started.body.month.dividendBps, started.body.month.planPriceMinor], [200, 7500, 600]);

  // 数え直して 300 人を下回ったら、次に確定するまで、また率 0 だけ。
  w.f.sql.prepare("DELETE FROM noah_asks WHERE owner_id IN ('p-1','p-2')").run();
  assert.equal((await operator.post({ action: 'recount', reason: '試験の利用 2 件を除いた' })).body.decision.startMonth, null);
  w.f.advance(31 * DAY);   // 2027-02-05
  assert.deepEqual(await book.close('2027-01', { dividend: 7500 }), { status: 409, body: { error: NOAH_TRIAL_REACH_TEXT.notConfirmed } });
  assert.equal((await book.close('2027-01')).status, 200);
});

void test('混ぜない: the optional sales reports stay aggregation-only; the ledger counts only entries with receipt numbers; neither changes the other', async (t) => {
  const w = await shelved(t), operator = api(w, REVIEWER), book = ledger(w);
  await operator.post({ action: 'channel', via: 'video-1', label: '動画 1', wave: 3, packageId: 'pkg:player-lookup' });
  await reached(w, 'video-1', 'q', 5);
  for (let i = 1; i <= 5; i++) {
    const sent = await api(w, `q-${i}`).post({ action: 'report', packageId: 'pkg:player-lookup', listed: true, sold: 3, netYen: 900_000, minutes: 60 });
    assert.equal(sent.status, 200);
  }
  const before = await state(w);
  // 報告は、カードごとの合計に出る（集計）。成果の数と到達には入らない。
  assert.deepEqual([before.earn[0].packageId, before.earn[0].netYen, before.earn[0].orders], ['pkg:player-lookup', 4_500_000, 15]);
  assert.deepEqual([before.waves[2].counts, before.reach.counted, before.reach.canConfirm], [{ pressed: 5, connected: 5, firstResult: 5, returned: 0 }, 5, false]);
  // 定期便の入金は、台帳の記録（受領番号つき）だけ。報告の手取り（450 万円）は入らず、到達の確定の代わりにもならない。
  assert.equal((await book.operator({ action: 'entry', month: '2026-10', kind: 'income', origin: 'product_price', companyRevenue: true, amount: 10_000, source: 'noah', reference: 'noah:order-1' })).status, 200);
  const draft = await book.preview('2026-10', { dividend: 7500 });
  assert.equal(draft.body.sums.income, 10_000);
  assert.ok(draft.body.problems.includes(NOAH_TRIAL_REACH_TEXT.notConfirmed));
  // 受領番号の無い入金は書けない。同じ番号で違う額も書けない（台帳の決まり）。
  assert.equal((await book.operator({ action: 'entry', month: '2026-10', kind: 'income', origin: 'product_price', companyRevenue: true, amount: 5_000, source: 'noah', reference: '' })).status, 400);
  assert.equal((await book.operator({ action: 'entry', month: '2026-10', kind: 'income', origin: 'product_price', companyRevenue: true, amount: 5_000, source: 'noah', reference: 'noah:order-1' })).status, 409);
  // 台帳の入金は、試行の数を変えない。
  const after = await state(w);
  assert.deepEqual([after.waves, after.funnel, after.reuse, after.reach.counted], [before.waves, before.funnel, before.reuse, before.reach.counted]);
});

void test('the start month: the month after the confirmation in Japan time; December rolls over; the payout check', () => {
  assert.equal(NOAH_TRIAL_REACH_PEOPLE, 300);
  assert.deepEqual(['2026-11', '2026-12', '2027-01'].map(noahTrialNextMonth), ['2026-12', '2027-01', '2027-02']);
  assert.throws(() => noahTrialNextMonth('2026-13'), RangeError);
  assert.equal(noahTrialStartMonthOf(Date.UTC(2026, 10, 30, 14, 59)), '2026-12', '11-30 23:59（日本時間）に確定');
  assert.equal(noahTrialStartMonthOf(Date.UTC(2026, 10, 30, 15, 0)), '2027-01', '12-01 00:00（日本時間）に確定');
  const zero = { dividendBps: 0, planPriceMinor: null }, share = { dividendBps: 7500, planPriceMinor: null }, plan = { dividendBps: 0, planPriceMinor: 600 };
  assert.equal(noahTrialPayoutProblem('2026-11', null, zero), null);
  assert.equal(noahTrialPayoutProblem('2026-11', null, share), NOAH_TRIAL_REACH_TEXT.notConfirmed);
  assert.equal(noahTrialPayoutProblem('2026-11', null, plan), NOAH_TRIAL_REACH_TEXT.notConfirmed);
  assert.equal(noahTrialPayoutProblem('2026-11', '2026-12', share), NOAH_TRIAL_REACH_TEXT.beforeStart('2026-11', '2026-12'));
  assert.equal(noahTrialPayoutProblem('2026-12', '2026-12', share), null);
  assert.equal(noahTrialPayoutProblem('2027-03', '2026-12', plan), null);
});

void test('the contract: the store runs trial_totals, trial_funnel, trial_reuse and trial_earn as written in docs/contracts/noah-shelf-queries-v1.sql, and never reads the connection and ask tables end to end', async (t) => {
  const w = await shelved(t);
  const contract = readFileSync(new URL('../docs/contracts/noah-shelf-queries-v1.sql', import.meta.url), 'utf8');
  const named = Object.fromEntries(contract.split('--> statement-breakpoint').map((part) => [/-- name: (\S+)/u.exec(part)?.[1],
    part.split('\n').filter((line) => line.trim() && !line.trimStart().startsWith('--')).join('\n').trim().replace(/;$/u, '')]).filter(([name]) => name));
  const flat = (sql) => sql.replace(/\s+/gu, ' ').trim();
  w.f.queries.length = 0;
  await createNoahTrialStore({ db: w.f.db, now: w.f.time }).state();
  const ran = new Set(w.f.queries.map(flat));
  for (const name of ['trial_totals', 'trial_funnel', 'trial_reuse', 'trial_earn']) assert.ok(ran.has(flat(named[name].replaceAll(':wave', '?'))), name);
  for (const query of w.f.queries) assert.doesNotMatch(query, /FROM noah_(connections|asks)\s+(?:[a-z]\s+)?(?:GROUP|ORDER|$)/u, query);
});

const MODULES = { '@/lib/owner-intent': ownerIntent, '@/lib/noah-ready-view': readyView, '@/lib/noah-ask-view': askView, '@/lib/noah-bot-notice': botNotice, '@/lib/noah-form': formLib, '@/lib/noah-surface': surface, 'next/image': { default: 'img' }, 'next/navigation': { usePathname: () => '/noah/ready' } };

void test('the screen: choose a card for a route, read the reuse per route and the note on reports, confirm the reach at 300 and read who confirmed when', async (t) => {
  const w = await shelved(t), scope = await ownerIntent.ownerScopeFor(REVIEWER);
  await api(w, REVIEWER).post({ action: 'channel', via: 'video-1', label: '動画 1', wave: 3, packageId: 'pkg:player-lookup' });
  const conn = await reached(w, 'video-1', 'p', NOAH_TRIAL_REACH_PEOPLE);
  ask(w, 'p-1', conn['p-1'], w.f.time() + DAY + 1000);
  const operator = screen({ fetch: w.browser({ user: REVIEWER }, { env: TRIAL_OPEN, reviewers: [REVIEWER] }), modules: MODULES, now: w.f.time() });
  const review = operator.mount('components/noah-trial-review.tsx', { ownerScope: scope });
  await review.flush();
  let text = review.text();
  for (const part of [
    'video-1：入った人 300 ／ つながった人 300 ／ 成果まで行った人 300 ／ また使った人 1',
    'video-1（動画 1・段 3・カード 選手を調べる）',
    '本人が任意で入れた数で、確かめていません。集計だけに使い、300 人の到達と、定期便の入金の判定には使いません',
    '300 人の到達（定期便を始める月）', '成果まで行った人（段 3 までの累計）：300 / 300', 'まだ確定していません。',
  ]) assert.ok(text.includes(part), part);
  assert.equal(review.find('button', '300 人の到達を確定する').length, 1);
  assert.equal(review.find('input').length, 2, '最初の確定には、理由の欄を出さない');
  // カードを選んで、経路を足す。
  const [viaInput, labelInput] = review.find('input');
  await review.change(viaInput, 'talk-2');
  await review.change(labelInput, '実演会 2');
  const [, cardSelect] = review.find('select');
  assert.deepEqual(review.nodes(cardSelect).filter((node) => node.type === 'option').map((node) => node.props.value), ['', 'pkg:player-lookup', 'pkg:player-stats']);
  await review.change(cardSelect, 'pkg:player-stats');
  await review.submit(review.find('form')[0]);
  assert.ok(review.text().includes('talk-2（実演会 2・段 1・カード 選手の数を調べる）'));
  // 確定する。確定した人（あなた）と時刻（日本時間）と開始の月が出る。
  await review.submit(review.find('form')[1]);
  assert.deepEqual(operator.calls.filter((call) => call.method === 'POST').map((call) => call.body), [
    { action: 'channel', via: 'talk-2', label: '実演会 2', wave: 1, packageId: 'pkg:player-stats' }, { action: 'reach' },
  ]);
  text = review.text();
  for (const part of [
    '確定しています。定期便の本人の分と有料の差し引きは、2026-12 の締めからです。',
    '1. 確定：2026/11/20 19:00・あなた。成果まで行った人 300（「接続」を押した人 300 ／ つながった人 300 ／ また使った人 1）。開始の月：2026-12 から',
  ]) assert.ok(text.includes(part), part);
  // 数え直すには、理由が要る（書くまで押せない）。
  const [recount] = review.find('button', '数え直す');
  assert.equal(recount.props.disabled, true);
  await review.change(review.find('input')[2], '週の確かめ');
  assert.equal(review.find('button', '数え直す')[0].props.disabled, false);
  await review.submit(review.find('form')[1]);
  assert.deepEqual(operator.calls.filter((call) => call.method === 'POST').at(-1).body, { action: 'recount', reason: '週の確かめ' });
  assert.ok(review.text().includes('2. 数え直し：2026/11/20 19:00・あなた。'));
  assert.ok(review.text().includes('開始の月：2026-12 のまま。理由：週の確かめ'));
});

void test('the card page (?id=pkg:…) keeps the route tag like the agent detail page, so a link straight to the route card enters the trial', async () => {
  const require = createRequire(import.meta.url);
  const source = ts.transpileModule(readFileSync(new URL('../app/noah/ready/agent/page.tsx', import.meta.url), 'utf8'), {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const Entry = () => null, Explanation = () => null, Detail = () => null, Opened = () => null;
  const stubs = {
    '@/components/noah-trial-entry': { default: Entry }, '@/components/noah-agent-explanation': { NoahPackageExplanation: Explanation },
    '@/components/noah-ready-detail': { default: Detail }, '@/components/noah-shelf-opened': { default: Opened },
    '@/lib/noah-agent-share': { noahAgentShareMetadata: () => ({}) }, '@/lib/noah-agent-share-server': { publicNoahShareAgent: async () => null },
    '@/lib/noah-pins': { noahPinTopic: () => null },
    '@/lib/noah-agent-card': { noahAgentCardParam: () => null, noahAgentCardTags: () => null }, '@/lib/noah-agent-card-server': { noahAgentCardOf: () => null, noahAgentCardOpen: () => false },
    '@/lib/noah-structured-data': { noahJsonLdScript: () => '', noahSoftwareJsonLd: () => null },
    '@/app/api/noah/intake/route': { GET: async () => new Response('{}', { status: 404 }) },
  };
  const exports = {};
  runInNewContext(source, { exports, require: (name) => stubs[name] ?? require(name) });
  const flat = (node, out = []) => {
    if (Array.isArray(node)) node.forEach((child) => flat(child, out));
    else if (node && typeof node === 'object') { out.push(node); flat(node.props?.children, out); }
    return out;
  };
  const cardPage = flat(await exports.default({ searchParams: Promise.resolve({ id: 'pkg:player-lookup', via: 'video-1' }) }));
  assert.deepEqual(cardPage.filter((node) => node.type === Entry).map((node) => node.props.via), ['video-1']);
  assert.deepEqual(cardPage.filter((node) => node.type === Explanation).map((node) => node.props.id), ['pkg:player-lookup']);
  const agentPage = flat(await exports.default({ searchParams: Promise.resolve({ id: familyId(1), from: 'pkg:player-lookup', via: 'video-1' }) }));
  assert.deepEqual(agentPage.filter((node) => node.type === Entry).map((node) => node.props.via), ['video-1']);
  assert.deepEqual(agentPage.filter((node) => node.type === Detail).map((node) => node.props.from), ['pkg:player-lookup']);
});
