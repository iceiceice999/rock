// 定期便の「送った」の印と、戻ってきた振込（W-noah-distribution-5）、人数の上限の知らせ（W-noah-distribution-4）。
// この道具は、お金を送らない。送るのは運営（人）で、道具は、送る人の表を出し、印を受けるだけ。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createNoahTeikibinApi } from '../lib/noah-teikibin-api.ts';
import {
  TEIKIBIN_LIMITS,
  TEIKIBIN_PEOPLE_NOTICE_BPS,
  TEIKIBIN_RETURN_REF_RULE,
  TEIKIBIN_SENT_TABLES,
  TEIKIBIN_TABLES,
  TEIKIBIN_TRANSFER_REF_RULE,
  teikibinPeopleNotice,
  teikibinTransferRef,
} from '../lib/noah-teikibin.ts';
import { parseAkiraRules } from '../lib/noah-akira-config.ts';
import { createNoahAkiraLines } from '../lib/noah-akira-lines.ts';
import { createNoahAkiraStore } from '../lib/noah-akira-store.ts';
import * as ownerIntent from '../lib/owner-intent.ts';
import { AKIRA_SQL } from './fixtures/noah/akira.mjs';
import { screen } from './fixtures/noah/screen.mjs';
import { REVIEWER, TEIKIBIN_MIGRATIONS, teikibinFixture } from './fixtures/noah/teikibin.mjs';
import { SENT_PORT_DAY as PORT_DAY, TEIKIBIN_LEGACY_MIGRATIONS, sentClosedReplies } from './fixtures/noah/teikibin-sent-closed.mjs';

const { ownerScopeFor, OWNER_SCOPE_HEADER } = ownerIntent;
const HOUR = 3_600_000;
/** DB の ORDER BY と同じ、小さい順。 */
const ascending = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const MONTH = '2026-11';
const OPERATOR_2 = 'operator-2';
const DO_NOT_RESEND = 'もう振り込んだ時は、送り直さないでください。';
const SENT_BY_OTHER = '別の振込の番号で、もう印があります。あなたも振り込んだ時は、2 重の振込です。運営の中で確かめてください。';
const IN_BALANCE = '受け取り残高へ、もう入れてあります。あなたも振り込んだ時は、2 重です。運営の中で確かめてください。';
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

/** 試験の、戻ってきた入金の番号（銀行の明細の番号）。送った番号ごとに 1 つ。 */
const backOf = (payoutRef) => `back-${String(payoutRef).replaceAll(/[^A-Za-z0-9]/gu, '')}`;

/** names の人を確かめ、1 人 2,000 円の月（2026-11）を締めて、寄港日の中へ進める。運営は 2 人（REVIEWER と OPERATOR_2）。 */
async function ledger(t, names = ['alice', 'bob', 'carol'], options = {}) {
  const f = teikibinFixture(t, options);
  const codes = {};
  for (const name of names) codes[name] = await f.member(name);
  await f.operator({ action: 'entry', month: MONTH, kind: 'income', amount: 2000 * names.length, source: 'noah', reference: 'n-11' });
  assert.equal((await f.close(MONTH, { dividend: 10_000 })).status, 200);
  f.goto(PORT_DAY);
  const api = createNoahTeikibinApi({
    ...f.deps,
    authenticate: async (request) => {
      const user = request.headers.get('x-test-user');
      if (!user) throw Error('UNAUTHORIZED');
      return user;
    },
    reviewers: [REVIEWER, OPERATOR_2],
    flags: f.flags,
  });
  /** 入口を呼ぶ（2 人目の運営も通る入口）。 */
  async function ask(who, body, query = '', headers = {}) {
    const base = who ? { 'x-test-user': who } : {};
    const init = { headers: base };
    if (body) {
      Object.assign(base, { origin: 'https://noah.test', 'content-type': 'application/json', [OWNER_SCOPE_HEADER]: await ownerScopeFor(who), ...headers });
      Object.assign(init, { method: 'POST', body: JSON.stringify(body) });
    }
    const response = await api(new Request(`https://noah.test/api/noah/teikibin${String(query)}`, init));
    return { status: response.status, body: await response.json() };
  }
  const paid = (name, payoutRef, who = REVIEWER) => ask(who, { action: 'paid', month: MONTH, code: codes[name], payoutRef });
  const returned = (name, payoutRef, who = REVIEWER, returnRef = backOf(payoutRef)) => ask(who, { action: 'returned', month: MONTH, code: codes[name], payoutRef, returnRef });
  const table = async (after = '') => (await ask(REVIEWER, null, `?send=${MONTH}${after ? `&after=${after}` : ''}`)).body;
  const marks = () => f.sql.prepare(
    `SELECT p.code, k.attempt, k.amount_minor AS amount, k.transfer_ref AS ref, k.marked_by AS marker, k.marked_at AS at, r.returned_by AS returner, r.returned_at AS back, r.return_ref AS returnRef
       FROM noah_teikibin_sent_marks k JOIN noah_teikibin_people p ON p.id=k.person_id LEFT JOIN noah_teikibin_sent_returns r ON r.mark_id=k.id
      ORDER BY p.code, k.attempt`,
  ).all().map((row) => ({ ...row }));
  const state = (name) => ({ ...f.sql.prepare('SELECT l.payout_state AS state, l.payout_ref AS ref FROM noah_teikibin_lines l JOIN noah_teikibin_people p ON p.id=l.person_id WHERE p.code=? AND l.month=?').get(codes[name], MONTH) });
  const sorted = Object.values(codes).sort(ascending);
  return { f, codes, sorted, ask, paid, returned, table, marks, state };
}

/** 受け取り残高への取り込み（アキラ決済）を、同じ DB につないだ台。 */
async function creditLedger(t, names = ['alice', 'bob']) {
  const l = await ledger(t, names);
  l.f.sql.exec(AKIRA_SQL.replaceAll('--> statement-breakpoint', ''));
  const store = createNoahAkiraStore({ db: l.f.db, now: l.f.deps.now, rules: parseAkiraRules(JSON.stringify({ creditOpen: true })), realm: 'test' });
  const lines = createNoahAkiraLines(store, { db: l.f.db, now: l.f.deps.now, teikibin: { planDeductionFor: l.f.store.planDeductionFor, markPaid: l.f.store.markPaid } });
  const balances = () => Object.fromEntries(l.f.sql.prepare("SELECT m.to_account AS account, SUM(m.amount_minor) AS cash FROM noah_akira_moves m JOIN noah_akira_entries e ON e.id=m.entry_id WHERE e.state='posted' GROUP BY m.to_account").all().map((row) => [row.account, row.cash]));
  return { ...l, lines, balances };
}

// ---------------------------------------------------------------------------
// 今ある口の返事は、設定が閉じている時も、印の表が無い時も、1 文字も変わらない
// ---------------------------------------------------------------------------

void test('closed setting or missing sent tables: every existing reply is byte-for-byte the one main gives', async (t) => {
  const expected = JSON.parse(read('tests/fixtures/noah/teikibin-sent-closed.json'));
  const same = (replies, wanted, label) => {
    assert.equal(replies.length, wanted.length, label);
    for (const [index, reply] of replies.entries()) assert.deepEqual(reply, wanted[index], `${label} ${String(reply.step)}`);
  };
  // 今の本番: 設定は閉・寄港日の種も表も無い・印の表（0144）も無い。
  const closed = await sentClosedReplies(t, { open: false, migrations: TEIKIBIN_LEGACY_MIGRATIONS });
  same(closed, expected.closed, 'closed, no sent tables');
  // 設定を開けても、印の表が無い間は、今までどおり（前の決まりの番号も、そのまま通る）。
  same(await sentClosedReplies(t, { open: true, migrations: TEIKIBIN_LEGACY_MIGRATIONS }), expected.open, 'open, no sent tables');
  // 印の表を当てた後: 設定が閉じている間は、main と同じ。
  same(await sentClosedReplies(t, { open: false, migrations: TEIKIBIN_MIGRATIONS, odd: false }), expected.closedPlain, 'closed, sent tables');
  // 設定を開けた後に変わるのは、印を断る 3 つの文だけ（もう振り込んだ時にどうするかを足す。W-noah-distribution-5）。ほかは main と同じ。
  const guided = {
    'paid-other-number': ['この行は、振込待ちではありません。', SENT_BY_OTHER],
    'paid-used-number': ['この振込の番号は、もう使われています。', `この振込の番号は、もう使われています。${DO_NOT_RESEND}`],
    'paid-held': ['この行は、振込待ちではありません。', `この行は、振込待ちではありません。${DO_NOT_RESEND}`],
  };
  const openPlain = expected.openPlain.map((reply) => {
    if (!guided[reply.step]) return reply;
    assert.equal(reply.body, JSON.stringify({ error: guided[reply.step][0] }), reply.step);
    return { ...reply, body: JSON.stringify({ error: guided[reply.step][1] }) };
  });
  same(await sentClosedReplies(t, { open: true, migrations: TEIKIBIN_MIGRATIONS, odd: false }), openPlain, 'open, sent tables');
  // 空どうしを比べていない: 振込済みの返事と、中身のある表がある。
  assert.match(closed.find((reply) => reply.step === 'paid').body, /"payoutState":"paid","payoutRef":"gmo-0001"/u);
  assert.ok(closed.find((reply) => reply.step === 'export').body.trim().split(/\r?\n/u).length >= 4);
  // 利用者に開ける条件の表に、印の表を足していない（migration を当てる前の本番で、運営の画面の返事が変わらない）。
  for (const name of TEIKIBIN_SENT_TABLES) assert.equal(TEIKIBIN_TABLES.includes(name), false, name);
});

// ---------------------------------------------------------------------------
// 印は、同じ人・同じ月に 1 つだけ
// ---------------------------------------------------------------------------

void test('a sent mark is written once with its transfer number; the marked person leaves the send table; the same request twice changes nothing', async (t) => {
  const { f, codes, sorted, paid, table, marks, state } = await ledger(t);
  const before = await table();
  assert.deepEqual(before.rows, sorted.map((code) => ({ code, cashMinor: 2000 })));
  assert.deepEqual([before.decidedMinor, before.sent, before.left, before.held, before.returnedCount], [6000, { count: 0, cashMinor: 0 }, { count: 3, cashMinor: 6000 }, { count: 0, cashMinor: 0 }, 0]);
  assert.deepEqual(before.portDay, { open: true, message: '' });
  const first = await paid('alice', 'gmo-0001');
  assert.equal(first.status, 200);
  assert.deepEqual([first.body.line.payoutState, first.body.line.payoutRef, first.body.line.paidAt], ['paid', 'gmo-0001', PORT_DAY]);
  assert.deepEqual(marks(), [{ code: codes.alice, attempt: 1, amount: 2000, ref: 'gmo-0001', marker: REVIEWER, at: PORT_DAY, returner: null, back: null, returnRef: null }]);
  // 同じ操作をもう一度: 同じ答えで、印は増えない。
  f.advance(HOUR);
  assert.deepEqual((await paid('alice', 'gmo-0001')).body, first.body);
  // 同じ人に、違う番号の印は付かない。同じ番号を、別の人には使えない。
  assert.equal((await paid('alice', 'gmo-0002')).status, 409);
  const reused = await paid('bob', 'gmo-0001');
  assert.equal(reused.status, 409);
  assert.match(reused.body.error, /もう使われています/u);
  assert.equal(marks().length, 1);
  assert.deepEqual(state('bob'), { state: 'pending', ref: null });
  // 印のある人は、送る人の表から消える。合計も動く。
  const after = await table();
  assert.deepEqual(after.rows.map((row) => row.code), sorted.filter((code) => code !== codes.alice));
  assert.deepEqual([after.sent, after.left], [{ count: 1, cashMinor: 2000 }, { count: 2, cashMinor: 4000 }]);
  // 印に持つのは、振込の番号・時刻・運営の番号・その時の額だけ（口座の番号・本人の確かめの情報の列は無い）。
  const columns = (name) => f.sql.prepare(`PRAGMA table_info(${String(name)})`).all().map((column) => column.name);
  assert.deepEqual(columns('noah_teikibin_sent_marks'), ['id', 'month', 'person_id', 'attempt', 'amount_minor', 'transfer_ref', 'marked_by', 'marked_at']);
  assert.deepEqual(columns('noah_teikibin_sent_returns'), ['mark_id', 'returned_by', 'returned_at', 'return_ref']);
});

void test('two operators marking at the same moment leave one mark: by different numbers one wins, by the same number both get the same answer', async (t) => {
  const { f, codes, paid, marks, state } = await ledger(t, ['alice', 'bob', 'carol', 'dave']);
  const [a, b] = await Promise.all([paid('alice', 'gmo-a1', REVIEWER), paid('alice', 'gmo-a2', OPERATOR_2)]);
  assert.deepEqual([a.status, b.status].sort(ascending), [200, 409]);
  const winner = a.status === 200 ? 'gmo-a1' : 'gmo-a2';
  assert.deepEqual(marks().map((mark) => [mark.code, mark.attempt, mark.ref]), [[codes.alice, 1, winner]]);
  assert.deepEqual(state('alice'), { state: 'paid', ref: winner });
  // 同じ番号を 2 人が同時に: 印は 1 つで、2 人とも同じ行を受け取る。
  const [c, d] = await Promise.all([paid('bob', 'gmo-b1', REVIEWER), paid('bob', 'gmo-b1', OPERATOR_2)]);
  assert.deepEqual([c.status, d.status], [200, 200]);
  assert.deepEqual(c.body, d.body);
  assert.equal(marks().filter((mark) => mark.code === codes.bob).length, 1);
  // 同じ番号を、違う人へ同時に: 片方だけ。
  const [e, g] = await Promise.all([paid('carol', 'gmo-c1', REVIEWER), paid('dave', 'gmo-c1', OPERATOR_2)]);
  assert.deepEqual([e.status, g.status].sort(ascending), [200, 409]);
  assert.equal(marks().length, 3);
  assert.equal(marks().filter((mark) => mark.ref === 'gmo-c1').length, 1);
  // DB の一意の鍵そのもの: 同じ人・同じ月・同じ回の印は、入口を通さずに書いても 2 つ入らない。印と戻った記録は、変えられず、消せない。
  const person = f.sql.prepare('SELECT id FROM noah_teikibin_people WHERE code=?').get(codes.alice).id;
  const insert = f.sql.prepare("INSERT INTO noah_teikibin_sent_marks(id, month, person_id, attempt, amount_minor, transfer_ref, marked_by, marked_at) VALUES (?, ?, ?, 1, 2000, ?, 'op', 1)");
  assert.throws(() => insert.run('dup-1', MONTH, person, 'gmo-direct'), /UNIQUE/u);
  assert.throws(() => f.sql.prepare("INSERT INTO noah_teikibin_sent_marks(id, month, person_id, attempt, amount_minor, transfer_ref, marked_by, marked_at) VALUES ('dup-2', ?, ?, 2, 2000, ?, 'op', 1)").run(MONTH, person, winner), /UNIQUE/u);
  assert.throws(() => f.sql.prepare("INSERT INTO noah_teikibin_sent_marks(id, month, person_id, attempt, amount_minor, transfer_ref, marked_by, marked_at) VALUES ('dup-3', '2026-10', ?, 1, 2000, 'gmo-none', 'op', 1)").run(person), /FOREIGN KEY/u);
  assert.throws(() => f.sql.prepare("UPDATE noah_teikibin_sent_marks SET transfer_ref='changed'").run(), /kept as written/u);
  assert.throws(() => f.sql.prepare('DELETE FROM noah_teikibin_sent_marks').run(), /is kept/u);
  assert.equal(marks().length, 3);
});

void test('stopping half way loses nothing: only people without a mark stay on the table and in the CSV, and the rest can be sent later', async (t) => {
  const names = ['alice', 'bob', 'carol', 'dave', 'erin'];
  const { f, codes, sorted, paid, table } = await ledger(t, names);
  assert.equal((await paid('alice', 'run1-0001')).status, 200);
  assert.equal((await paid('carol', 'run1-0002')).status, 200);
  // ここで止まった（運営が画面を閉じた）。別の入口・別の保存の口から、同じ DB を読み直す。
  const left = sorted.filter((code) => code !== codes.alice && code !== codes.carol);
  const resumedApi = createNoahTeikibinApi({ ...f.deps, authenticate: async () => REVIEWER, reviewers: [REVIEWER], flags: f.flags });
  const resumed = await (await resumedApi(new Request(`https://noah.test/api/noah/teikibin?send=${MONTH}`))).json();
  assert.deepEqual(resumed.rows.map((row) => row.code), left);
  assert.deepEqual([resumed.sent, resumed.left], [{ count: 2, cashMinor: 4000 }, { count: 3, cashMinor: 6000 }]);
  const csv = await f.call(REVIEWER, 'GET', `?export=${MONTH}`);
  assert.equal(csv.body, `月,受け取り番号,金額（円）\r\n${left.map((code) => `${MONTH},${code},2000`).join('\r\n')}\r\n`);
  for (const [index, name] of ['bob', 'dave', 'erin'].entries()) assert.equal((await paid(name, `run2-000${index}`)).status, 200);
  const done = await table();
  assert.deepEqual([done.rows, done.left, done.sent, done.decidedMinor], [[], { count: 0, cashMinor: 0 }, { count: 5, cashMinor: 10_000 }, 10_000]);
});

// ---------------------------------------------------------------------------
// 戻ってきた振込
// ---------------------------------------------------------------------------

void test('a returned transfer goes back to not sent; the first mark and the return record stay; sending again is a new mark with a new number', async (t) => {
  const { f, codes, sorted, paid, returned, table, marks, state } = await ledger(t);
  assert.equal((await paid('alice', 'gmo-0001')).status, 200);
  // 番号が違えば戻さない（別の人の行を、まちがって戻さない）。印の無い人は戻せない。
  const wrong = await returned('alice', 'gmo-9999');
  assert.equal(wrong.status, 409);
  assert.match(wrong.body.error, /印の番号と違います/u);
  assert.equal((await returned('bob', 'gmo-0001')).status, 409);
  assert.deepEqual(state('alice'), { state: 'paid', ref: 'gmo-0001' });
  f.advance(3 * 24 * HOUR); // 戻ってきたのは 3 日後（寄港日の外）。済んだ事の記録なので、書ける。
  const back = await returned('alice', 'gmo-0001', OPERATOR_2);
  assert.equal(back.status, 200);
  assert.deepEqual([back.body.line.payoutState, back.body.line.payoutRef, back.body.line.paidAt], ['pending', null, null]);
  // 元の印は、そのまま残る。戻った記録が 1 行足される。
  assert.deepEqual(marks(), [{ code: codes.alice, attempt: 1, amount: 2000, ref: 'gmo-0001', marker: REVIEWER, at: PORT_DAY, returner: OPERATOR_2, back: PORT_DAY + 3 * 24 * HOUR, returnRef: 'back-gmo0001' }]);
  // 同じ戻しを、もう一度・同時に送っても、戻った記録は 1 行。
  const [again, twice] = await Promise.all([returned('alice', 'gmo-0001'), returned('alice', 'gmo-0001', OPERATOR_2)]);
  assert.deepEqual([again.status, twice.status], [200, 200]);
  assert.deepEqual([back.body.changed, again.body.changed, twice.body.changed], [true, false, false]);
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_teikibin_sent_returns').get().n, 1);
  assert.throws(() => f.sql.prepare('DELETE FROM noah_teikibin_sent_returns').run(), /is kept/u);
  assert.throws(() => f.sql.prepare('UPDATE noah_teikibin_sent_returns SET returned_at=1').run(), /kept as written/u);
  // 本人の画面でも、振込待ちに戻る。振込の番号は、本人には出ない。
  const mine = await f.call('alice', 'GET');
  assert.deepEqual(mine.body.months.map((month) => [month.payoutState, month.paidAt, month.payoutVia]), [['pending', null, null]]);
  assert.doesNotMatch(JSON.stringify(mine.body), /gmo-0001/u);
  // 寄港日の外では、送る人の表に人の行は出ない。戻った記録は、いつでも読める。
  const outside = await table();
  assert.equal(outside.portDay.open, false);
  assert.deepEqual(outside.rows, []);
  assert.deepEqual(outside.returned, [{ code: codes.alice, payoutRef: 'gmo-0001', returnRef: 'back-gmo0001', amountMinor: 2000, attempt: 1, markedAt: PORT_DAY, returnedAt: PORT_DAY + 3 * 24 * HOUR }]);
  assert.deepEqual([outside.returnedCount, outside.sent, outside.left], [1, { count: 0, cashMinor: 0 }, { count: 3, cashMinor: 6000 }]);
  // 次の寄港日（2027-01-22）: 表に戻っている。送り直しは、運営がもう一度する。戻った番号は、もう使えない。
  f.goto(Date.UTC(2027, 0, 22));
  assert.deepEqual((await table()).rows.map((row) => row.code), sorted);
  const same = await paid('alice', 'gmo-0001');
  assert.equal(same.status, 409);
  assert.match(same.body.error, /もう使われています/u);
  assert.equal((await paid('alice', 'gmo-0101')).status, 200);
  assert.deepEqual(marks().map((mark) => [mark.attempt, mark.ref, mark.back === null]), [[1, 'gmo-0001', false], [2, 'gmo-0101', true]]);
  assert.deepEqual(state('alice'), { state: 'paid', ref: 'gmo-0101' });
  // 古い戻しの送り直しは、今の印を動かさない。
  assert.equal((await returned('alice', 'gmo-0001')).body.line.payoutRef, 'gmo-0101');
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_teikibin_sent_returns').get().n, 1);
});

void test('two operators returning the same transfer at the same moment write one record, and a late return never undoes the mark of the second sending', async (t) => {
  const { f, codes, paid, returned, table, marks, state } = await ledger(t);
  assert.equal((await paid('alice', 'gmo-0001')).status, 200);
  // まだ戻していない印を、2 人が同時に戻す: 2 人とも通り、戻った記録は 1 行。
  const [a, b] = await Promise.all([returned('alice', 'gmo-0001'), returned('alice', 'gmo-0001', OPERATOR_2)]);
  assert.deepEqual([a.status, b.status], [200, 200]);
  assert.deepEqual([a.body.line.payoutState, b.body.line.payoutState], ['pending', 'pending']);
  assert.equal([a, b].filter((reply) => reply.body.changed).length, 1); // 戻したのは、どちらか 1 人だけ。
  assert.equal(marks().length, 1);
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_teikibin_sent_returns').get().n, 1);
  // 戻しが行を読んだ後・書く前に、別の運営が「戻す → 新しい番号で送り直す」を終えた: 遅れた戻しは、新しい印を動かさない。
  assert.equal((await paid('bob', 'gmo-0002')).status, 200);
  const batch = f.db.batch.bind(f.db);
  let slip = async () => {
    assert.equal((await returned('bob', 'gmo-0002', OPERATOR_2)).status, 200);
    assert.equal((await paid('bob', 'gmo-0003', OPERATOR_2)).status, 200);
  };
  f.db.batch = async (statements) => {
    const run = slip;
    slip = null;
    await run?.();
    return batch(statements);
  };
  const late = await returned('bob', 'gmo-0002');
  assert.deepEqual([late.status, late.body.line.payoutState, late.body.line.payoutRef, late.body.changed], [200, 'paid', 'gmo-0003', false]);
  assert.deepEqual(state('bob'), { state: 'paid', ref: 'gmo-0003' });
  assert.deepEqual(marks().filter((mark) => mark.code === codes.bob).map((mark) => [mark.attempt, mark.ref, mark.back === null]), [[1, 'gmo-0002', false], [2, 'gmo-0003', true]]);
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_teikibin_sent_returns').get().n, 2);
  // 送った合計は、戻っていない印の額と合う（alice は送れていない・bob は 1 回分だけ）。
  const now = await table();
  assert.deepEqual([now.sent, now.left], [{ count: 1, cashMinor: 2000 }, { count: 2, cashMinor: 4000 }]);
  assert.equal(marks().filter((mark) => mark.back === null).reduce((sum, mark) => sum + mark.amount, 0), 2000);
});

void test('a return needs the number of the incoming bank entry: required, plain, used once, and never just the sent number copied from the screen', async (t) => {
  const { f, codes, paid, returned, marks, state, ask } = await ledger(t);
  for (const [name, ref] of [['alice', 'gmo-0001'], ['bob', 'gmo-0002']]) assert.equal((await paid(name, ref)).status, 200);
  const unchanged = () => {
    assert.deepEqual([state('alice'), state('bob')], [{ state: 'paid', ref: 'gmo-0001' }, { state: 'paid', ref: 'gmo-0002' }]);
    assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_teikibin_sent_returns').get().n, 0);
  };
  // 欄が無い求めと、形の合わない値は 400（文字の決まりは、振込の番号と同じ）。
  assert.equal((await ask(REVIEWER, { action: 'returned', month: MONTH, code: codes.alice, payoutRef: 'gmo-0001' })).status, 400);
  for (const value of ['', 'ab', 'a'.repeat(65), '山田太郎', 'みずほ 普通 1234567', 'a b c', null, 1234567, ['abc']]) {
    const refused = await returned('alice', 'gmo-0001', REVIEWER, value);
    assert.deepEqual([refused.status, refused.body.error], [400, TEIKIBIN_RETURN_REF_RULE], String(value));
  }
  // 画面に出ている、送った時の番号を写しただけの物（全角でも）は、銀行の戻りを見た事にならない。
  for (const value of ['gmo-0001', 'ｇｍｏ－０００１']) {
    const copied = await returned('alice', 'gmo-0001', REVIEWER, value);
    assert.equal(copied.status, 400);
    assert.match(copied.body.error, /銀行の明細にある、戻りの入金の番号/u);
  }
  unchanged();
  // 1 つの入金で、2 人を同時に戻す: 片方だけ。もう片方の人は、送った印のまま。
  const both = await Promise.all([returned('alice', 'gmo-0001', REVIEWER, 'in-7'), returned('bob', 'gmo-0002', OPERATOR_2, 'in-7')]);
  assert.deepEqual(both.map((reply) => reply.status).sort(ascending), [200, 409]);
  assert.match(both.find((reply) => reply.status === 409).body.error, /入金の番号は、もう使われています/u);
  assert.deepEqual(marks().filter((mark) => mark.returnRef).map((mark) => mark.returnRef), ['in-7']);
  const [winner, sent] = both[0].status === 200 ? ['alice', 'gmo-0001'] : ['bob', 'gmo-0002'];
  assert.deepEqual([state(winner).state, state(winner === 'alice' ? 'bob' : 'alice').state], ['pending', 'paid']);
  // もう戻した印を、別の入金の番号で戻そうとしても、記録は変わらない。
  const other = await returned(winner, sent, OPERATOR_2, 'in-8');
  assert.equal(other.status, 409);
  assert.match(other.body.error, /別の入金の番号で、もう戻してあります/u);
  // 送り直した後の印を、前の入金の番号で戻せない。
  assert.equal((await paid(winner, 'gmo-0011')).status, 200);
  assert.equal((await returned(winner, 'gmo-0011', REVIEWER, 'in-7')).status, 409);
  assert.deepEqual(state(winner), { state: 'paid', ref: 'gmo-0011' });
  // DB の守りそのもの: 番号の無い戻し・短い番号・同じ番号は、入口を通さなくても入らない。
  const stray = (ref) => f.sql.prepare("INSERT INTO noah_teikibin_sent_returns(mark_id, returned_by, returned_at, return_ref) SELECT id, 'op', 1, ? FROM noah_teikibin_sent_marks WHERE transfer_ref='gmo-0011'").run(ref);
  assert.throws(() => stray(null), /NOT NULL/u);
  assert.throws(() => stray('ab'), /CHECK/u);
  assert.throws(() => stray('in-7'), /UNIQUE/u);
});

void test('every refusal of a mark tells an operator who already sent the money not to send again, and a second transfer is named as one', async (t) => {
  const { f, codes, paid, marks } = await ledger(t, ['alice', 'bob', 'carol', 'dave']);
  const refused = async (name, ref, text, who = REVIEWER) => {
    const reply = await paid(name, ref, who);
    assert.deepEqual([reply.status, reply.body.error], [409, text], `${String(name)} ${String(ref)}`);
  };
  assert.equal((await paid('alice', 'gmo-0001')).status, 200);
  // 1) 振込待ちでない: 別の番号の印がある人（2 人の運営が、別々に振り込んだ）は、2 重の振込だと言う。保留の人は、送り直さないと言う。
  await refused('alice', 'gmo-0002', SENT_BY_OTHER, OPERATOR_2);
  assert.equal((await f.operator({ action: 'hold', month: MONTH, code: codes.dave })).status, 200);
  await refused('dave', 'gmo-0004', `この行は、振込待ちではありません。${DO_NOT_RESEND}`);
  // 2) 番号の重なり（印の番号・戻った印の番号）。
  await refused('bob', 'gmo-0001', `この振込の番号は、もう使われています。${DO_NOT_RESEND}`);
  // 読んだ後・書く前に、別の運営の印が入った時も、同じ文。
  const batch = f.db.batch.bind(f.db);
  let slip = () => paid('bob', 'gmo-b2', OPERATOR_2);
  f.db.batch = async (statements) => {
    const run = slip;
    slip = null;
    await run?.();
    return batch(statements);
  };
  await refused('bob', 'gmo-b1', SENT_BY_OTHER);
  assert.deepEqual(marks().map((mark) => mark.ref).sort(ascending), ['gmo-0001', 'gmo-b2']);
  // 3) 上限。 4) 印がもうある（どちらも、台帳が食い違った時の守り）。
  f.sql.prepare('UPDATE noah_teikibin_months SET pool_minor = pool_minor - 2001 WHERE month=?').run(MONTH);
  await refused('carol', 'gmo-0003', `この印を付けると、この月の締めで配ると決まった額を超えます。印は付けていません。台帳を確かめてください。${DO_NOT_RESEND}`);
  f.sql.prepare("INSERT INTO noah_teikibin_sent_marks(id, month, person_id, attempt, amount_minor, transfer_ref, marked_by, marked_at) SELECT 'stray', ?, id, 1, 2000, 'stray-1', 'op', 1 FROM noah_teikibin_people WHERE code=?").run(MONTH, codes.carol);
  await refused('carol', 'gmo-0003', `この人には、この月の「送った」の印が、もうあります。印は付けていません。台帳を確かめてください。${DO_NOT_RESEND}`);
});

void test('a bank mark for a person already credited to the balance says so, and every other refusal keeps its own text', async (t) => {
  const refused = async (l, name, ref, text) => {
    const reply = await l.paid(name, ref);
    assert.deepEqual([reply.status, reply.body.error], [409, text], `${String(name)} ${String(ref)}`);
  };
  // 本物の取り込みで、alice を受け取り残高へ入れた後に、銀行の印を付けようとした。
  const l = await creditLedger(t, ['alice', 'bob', 'carol', 'dave']);
  const viaBalance = (name) => l.f.store.markPaid('akira-actor', MONTH, l.codes[name], `akira:${MONTH}:${String(l.codes[name])}`);
  assert.equal((await l.paid('bob', 'gmo-0002')).status, 200);
  assert.equal((await l.f.operator({ action: 'hold', month: MONTH, code: l.codes.carol })).status, 200);
  assert.equal((await l.f.operator({ action: 'hold', month: MONTH, code: l.codes.dave })).status, 200);
  await l.lines.creditTeikibin(MONTH, REVIEWER);
  assert.equal(l.balances()['person:alice'], 2000);
  await refused(l, 'alice', 'gmo-0001', IN_BALANCE);
  // 別の運営の銀行の印がある人・保留の人の文は、変わらない。
  await refused(l, 'bob', 'gmo-0003', SENT_BY_OTHER);
  await refused(l, 'carol', 'gmo-0004', `この行は、振込待ちではありません。${DO_NOT_RESEND}`);
  // 印の表が入る前に、銀行の番号で振込済みにした行（印の行が無い。番号は akira に似ているだけ）も、変わらない。
  l.f.sql.prepare("UPDATE noah_teikibin_lines SET payout_state='paid', payout_ref='akira-0009', paid_by='op', paid_at=1 WHERE month=? AND person_id=(SELECT id FROM noah_teikibin_people WHERE code=?)").run(MONTH, l.codes.carol);
  await refused(l, 'carol', 'gmo-0004', SENT_BY_OTHER);
  // 読んだ後・書く前に、残高へ入った時も、同じ文。
  assert.equal((await l.f.operator({ action: 'release', month: MONTH, code: l.codes.dave })).status, 200);
  const batch = l.f.db.batch.bind(l.f.db);
  let slip = () => viaBalance('dave');
  l.f.db.batch = async (statements) => {
    const run = slip;
    slip = null;
    await run?.();
    return batch(statements);
  };
  await refused(l, 'dave', 'gmo-0005', IN_BALANCE);
  assert.deepEqual(l.marks().map((mark) => mark.ref).sort(ascending), [`akira:${MONTH}:${String(l.codes.alice)}`, `akira:${MONTH}:${String(l.codes.dave)}`, 'gmo-0002'].sort(ascending));
  // 設定が閉じている間と、印の表が無い間は、前の文のまま。
  l.f.flags.open = false;
  await refused(l, 'alice', 'gmo-0001', 'この行は、振込待ちではありません。');
  const legacy = await ledger(t, ['alice'], { migrations: TEIKIBIN_LEGACY_MIGRATIONS });
  await legacy.f.store.markPaid('akira-actor', MONTH, legacy.codes.alice, `akira:${MONTH}:${String(legacy.codes.alice)}`);
  await refused(legacy, 'alice', 'gmo-0001', 'この行は、振込待ちではありません。');
});

void test('a line credited to the balance cannot be returned here, and a held line still cannot be marked', async (t) => {
  const { f, codes, paid, returned, marks } = await ledger(t);
  // 受け取り残高へ入れる道（アキラ決済）は、保存の口を直接呼ぶ。これも、同じ印の表に残る。
  const akira = `akira:${MONTH}:${String(codes.alice)}`;
  await f.store.markPaid('akira-actor', MONTH, codes.alice, akira);
  assert.deepEqual(marks().map((mark) => [mark.ref, mark.marker, mark.amount]), [[akira, 'akira-actor', 2000]]);
  const refused = await returned('alice', akira);
  assert.equal(refused.status, 409);
  assert.match(refused.body.error, /受け取り残高へ入れた行/u);
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_teikibin_sent_returns').get().n, 0);
  assert.equal((await f.operator({ action: 'hold', month: MONTH, code: codes.bob })).status, 200);
  assert.equal((await paid('bob', 'gmo-0002')).status, 409);
  assert.equal(marks().length, 1);
});

// ---------------------------------------------------------------------------
// 1 か月に送る額の合計の上限
// ---------------------------------------------------------------------------

void test('the decided cash of a month is exactly the sum of its lines, for cash and goods months with fees, a paid plan and a carried remainder', async (t) => {
  const f = teikibinFixture(t);
  const codes = [];
  for (const name of ['alice', 'bob', 'carol']) codes.push(await f.member(name));
  await f.post('alice', { action: 'plan', optIn: true });
  const check = async (month) => {
    f.goto(PORT_DAY);
    const table = (await f.call(REVIEWER, 'GET', `?send=${month}`)).body;
    const lines = f.sql.prepare('SELECT SUM(cash_minor) AS cash, COUNT(*) AS n FROM noah_teikibin_lines WHERE month=?').get(month);
    assert.equal(table.decidedMinor, lines.cash, month);
    assert.equal(table.left.cashMinor + table.sent.cashMinor + table.held.cashMinor, lines.cash, month);
    return table.decidedMinor;
  };
  // 10 月: 現金。割り切れない（端数は次の月へ）・作業料あり。
  await f.operator({ action: 'entry', month: '2026-10', kind: 'income', amount: 10_001, source: 'noah', reference: 'n-10' });
  await f.operator({ action: 'contribution', month: '2026-10', code: codes[1], kind: 'judgment', units: 3, rate: 111, reference: 'review-10' });
  assert.equal((await f.close('2026-10', { dividend: 10_000 })).status, 200);
  assert.equal(await check('2026-10'), 333 + 3222 * 3); // 作業料 333 + 等分 3,222 × 3（端数 2 は次の月へ）
  // 11 月: 現金。有料の差し引き（1 人）・前の月の端数を足す。
  await f.operator({ action: 'entry', month: '2026-11', kind: 'income', amount: 9001, source: 'noah', reference: 'n-11' });
  assert.equal((await f.close('2026-11', { dividend: 10_000, price: 3000 })).status, 200);
  const november = await check('2026-11');
  assert.equal(november, f.sql.prepare("SELECT SUM(dividend_minor) - SUM(deduction_minor) AS n FROM noah_teikibin_lines WHERE month='2026-11'").get().n);
  assert.ok(f.sql.prepare("SELECT SUM(deduction_minor) AS n FROM noah_teikibin_lines WHERE month='2026-11'").get().n > 0);
});

void test('goods months decide only the work fee as cash', async (t) => {
  const f = teikibinFixture(t);
  const alice = await f.member('alice');
  await f.member('bob');
  await f.operator({ action: 'entry', month: '2026-11', kind: 'income', amount: 9000, source: 'noah', reference: 'n-11' });
  await f.operator({ action: 'contribution', month: '2026-11', code: alice, kind: 'compute', units: 2, rate: 250, reference: 'work-11' });
  assert.equal((await f.close('2026-11', { dividend: 10_000, form: 'goods' })).status, 200);
  f.goto(PORT_DAY);
  const table = (await f.call(REVIEWER, 'GET', '?send=2026-11')).body;
  assert.equal(table.decidedMinor, 500);
  assert.deepEqual(table.rows, [{ code: alice, cashMinor: 500 }]);
  assert.equal(f.sql.prepare("SELECT SUM(cash_minor) AS n FROM noah_teikibin_lines WHERE month='2026-11'").get().n, 500);
});

void test('marks never add up to more than the month decided, even when another mark slips in between the read and the write', async (t) => {
  const { f, codes, paid, marks, state } = await ledger(t);
  const personOf = (name) => f.sql.prepare('SELECT id FROM noah_teikibin_people WHERE code=?').get(codes[name]).id;
  const stray = f.sql.prepare("INSERT INTO noah_teikibin_sent_marks(id, month, person_id, attempt, amount_minor, transfer_ref, marked_by, marked_at) VALUES (?, ?, ?, 1, ?, ?, 'other-writer', 1)");
  // 入口を通さない書き込みが、読んだ後・書く前に入る（別の運営の印が、間に割り込んだのと同じ形）。
  const batch = f.db.batch.bind(f.db);
  let slip = () => stray.run('stray-1', MONTH, personOf('bob'), 4001, 'stray-0001');
  f.db.batch = async (statements) => {
    slip?.();
    slip = null;
    return batch(statements);
  };
  const refused = await paid('alice', 'gmo-0001');
  assert.equal(refused.status, 409);
  assert.match(refused.body.error, /配ると決まった額を超えます。印は付けていません/u);
  assert.deepEqual(state('alice'), { state: 'pending', ref: null });
  assert.deepEqual(marks().map((mark) => mark.ref), ['stray-0001']);
  // 印があるのに振込待ちのままの人には、もう 1 つの印を付けない。
  const twice = await paid('bob', 'gmo-0002');
  assert.equal(twice.status, 409);
  assert.match(twice.body.error, /印が、もうあります/u);
  assert.deepEqual(marks().map((mark) => mark.ref), ['stray-0001']);
});

void test('the cap is the amount the close decided: a mark that would pass it is refused and written nowhere', async (t) => {
  const { f, paid, marks, state, table } = await ledger(t);
  // 締めで決まった額が 5,999 円だった事にする（人ごとの行の合計 6,000 円より 1 円少ない。台帳が食い違った時の守り）。
  f.sql.prepare('UPDATE noah_teikibin_months SET pool_minor = pool_minor - 1 WHERE month=?').run(MONTH);
  assert.equal((await table()).decidedMinor, 5999);
  assert.equal((await paid('alice', 'gmo-0001')).status, 200);
  assert.equal((await paid('bob', 'gmo-0002')).status, 200);
  const over = await paid('carol', 'gmo-0003');
  assert.equal(over.status, 409);
  assert.match(over.body.error, /配ると決まった額を超えます/u);
  assert.deepEqual(state('carol'), { state: 'pending', ref: null });
  assert.equal(marks().reduce((sum, mark) => sum + mark.amount, 0), 4000);
  // 印の表が入る前に振込済みにした行（印の行が無い）も、合計に数える。
  const legacy = await ledger(t);
  legacy.f.sql.prepare("UPDATE noah_teikibin_lines SET payout_state='paid', payout_ref='old-' || person_id, paid_by='op', paid_at=1 WHERE month=? AND person_id IN (SELECT id FROM noah_teikibin_people WHERE code IN (?, ?))").run(MONTH, legacy.codes.alice, legacy.codes.bob);
  legacy.f.sql.prepare('UPDATE noah_teikibin_months SET pool_minor = pool_minor - 1 WHERE month=?').run(MONTH);
  assert.equal((await legacy.paid('carol', 'gmo-0003')).status, 409);
  assert.equal(legacy.marks().length, 0);
});

// ---------------------------------------------------------------------------
// 寄港日
// ---------------------------------------------------------------------------

void test('the send table shows people on a port day only; outside it says so without the date until 72 hours before; marks stay writable', async (t) => {
  const { f, codes, sorted, table, paid } = await ledger(t);
  for (const [at, open, text] of [
    [PORT_DAY - 72 * HOUR - 1, false, /^送る人の表は、寄港日に出します。次の寄港日は、開く 72 時間前に知らせます。$/u],
    [PORT_DAY - 72 * HOUR, false, /^送る人の表は、寄港日に出します。次の寄港日: 2026-12-24（UTC）から 48 時間$/u],
    [PORT_DAY - 1, false, /次の寄港日: 2026-12-24（UTC）/u],
    [PORT_DAY, true, /^$/u],
    [PORT_DAY + 48 * HOUR - 1, true, /^$/u],
    [PORT_DAY + 48 * HOUR, false, /開く 72 時間前に知らせます。$/u],
  ]) {
    f.goto(at);
    const reply = await table();
    assert.equal(reply.portDay.open, open, new Date(at).toISOString());
    assert.match(reply.portDay.message, text);
    assert.deepEqual(reply.rows.map((row) => row.code), open ? sorted : [], new Date(at).toISOString());
    // 寄港日の外では、人の番号も、次の頁の印も返さない（合計だけ）。
    if (!open) assert.equal(reply.next, null);
    if (!open) assert.doesNotMatch(JSON.stringify(reply), new RegExp(sorted.join('|'), 'u'));
    assert.deepEqual(reply.left, { count: 3, cashMinor: 6000 });
  }
  // 寄港日に振り込んだ記録は、寄港日の後でも書ける（お金は、もう出ている）。月は、締めた月のまま。
  assert.equal((await paid('alice', 'gmo-0001')).status, 200);
  // 運営でない人・サインインしていない人には、表が無い。締めていない月は 404。
  assert.equal((await f.call('alice', 'GET', `?send=${MONTH}`)).status, 404);
  assert.equal((await f.call(null, 'GET', `?send=${MONTH}`)).status, 404);
  assert.equal((await f.call(REVIEWER, 'GET', '?send=2026-12')).status, 404);
  assert.equal((await f.call(REVIEWER, 'GET', '?send=2026-13')).status, 400);
  assert.equal((await f.call(REVIEWER, 'GET', `?send=${MONTH}&after=bad`)).status, 400);
  assert.equal(codes.alice.length, 9);
  // 種が無い・寄港日の表がまだ無い環境では、設定が閉じていても、人の行は出ない。
  for (const options of [{ portDaySeed: null }, { portDayTable: false }, { portDaySeed: null, portDayTable: false }]) {
    const closed = await ledger(t, ['alice', 'bob'], options);
    const shut = createNoahTeikibinApi({ ...closed.f.deps, authenticate: async () => REVIEWER, reviewers: [REVIEWER], flags: { ...closed.f.flags, open: false } });
    for (const reply of [await closed.table(), await (await shut(new Request(`https://noah.test/api/noah/teikibin?send=${MONTH}`))).json()]) {
      assert.equal(reply.portDay.open, false);
      assert.match(reply.portDay.message, /お金を出す操作は閉じています。$/u);
      assert.deepEqual([reply.rows, reply.left], [[], { count: 2, cashMinor: 4000 }]);
    }
  }
});

void test('marks made at the UTC and Japan month boundaries keep their closed month and exact time; nothing shifts by a day', async (t) => {
  const names = ['alice', 'bob', 'carol', 'dave'];
  const { f, paid, returned, marks } = await ledger(t, names);
  const moments = [
    Date.UTC(2026, 11, 31, 14, 59, 59, 999), // 日本時間で 12 月 31 日の最後の 1 ms
    Date.UTC(2026, 11, 31, 15), // 日本時間で 1 月 1 日の 0 時
    Date.UTC(2026, 11, 31, 23, 59, 59, 999), // UTC で 12 月の最後の 1 ms
    Date.UTC(2027, 0, 1), // UTC で 1 月 1 日の 0 時
  ];
  for (const [index, at] of moments.entries()) {
    f.goto(at);
    const reply = await paid(names[index], `edge-000${index}`);
    assert.equal(reply.status, 200, new Date(at).toISOString());
    assert.deepEqual([reply.body.line.month, reply.body.line.paidAt], [MONTH, at]);
  }
  f.sql.prepare('SELECT month, marked_at FROM noah_teikibin_sent_marks ORDER BY marked_at').all().forEach((row, index) => assert.deepEqual([row.month, row.marked_at], [MONTH, moments[index]]));
  f.goto(Date.UTC(2027, 0, 31, 15) - 1);
  assert.equal((await returned('alice', 'edge-0000')).status, 200);
  assert.deepEqual(marks().filter((mark) => mark.back !== null).map((mark) => [mark.ref, mark.back]), [['edge-0000', Date.UTC(2027, 0, 31, 15) - 1]]);
  // 先の月・形の違う月には、印を付けられない。
  for (const month of ['2027-02', '2026-1', '2026-11-01']) assert.equal((await f.operator({ action: 'paid', month, code: 'AAAA-2222', payoutRef: 'edge-9999' })).status, 400, month);
});

// ---------------------------------------------------------------------------
// 印の表が無い時（migration を当てる前）と、当てた後の、前からある行
// ---------------------------------------------------------------------------

void test('before the migration nothing new is stored and a return is refused; after it, an old paid line is returned by copying its mark first', async (t) => {
  const { f, codes, paid, returned, table, marks, state } = await ledger(t, ['alice', 'bob', 'carol'], { migrations: TEIKIBIN_LEGACY_MIGRATIONS });
  const before = await table();
  assert.equal(before.ready, false);
  assert.match(before.notReady, /0144_noah_teikibin_sent\.sql/u);
  assert.deepEqual([before.returned, before.returnedCount, before.rows.length, before.decidedMinor], [[], 0, 3, 6000]);
  // 前の決まりの番号（空白・かな）も、今までどおり通る。戻しは、表を当てるまで断る。
  assert.equal((await paid('alice', '12 月の振込 その 1')).status, 200);
  const refused = await returned('alice', '12 月の振込 その 1');
  assert.equal(refused.status, 409);
  assert.match(refused.body.error, /0144_noah_teikibin_sent\.sql/u);
  assert.deepEqual(state('alice'), { state: 'paid', ref: '12 月の振込 その 1' });
  // migration を当てる（足すだけ。2 回流しても同じ）。
  const ddl = read('drizzle/0144_noah_teikibin_sent.sql').replaceAll('--> statement-breakpoint', '');
  const schema = () => JSON.stringify(f.sql.prepare("SELECT type, name, tbl_name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type, name").all());
  const untouched = () => JSON.stringify(f.sql.prepare("SELECT name, sql FROM sqlite_master WHERE tbl_name NOT LIKE 'noah_teikibin_sent_%' AND name NOT LIKE 'sqlite_%' ORDER BY name").all());
  const tablesBefore = untouched();
  f.sql.exec(ddl);
  const once = schema();
  f.sql.exec(ddl);
  assert.equal(schema(), once, '2 回流しても、定義が変わらない');
  assert.equal(untouched(), tablesBefore, 'ほかの表の定義は変わらない');
  assert.equal(read('drizzle/0144_noah_teikibin_sent.sql'), read('drizzle-main/0144_noah_teikibin_sent.sql'));
  assert.doesNotMatch(ddl, /\b(?:DROP|ALTER|DELETE FROM|UPDATE [a-z_]+ SET)\b/u);
  assert.equal((await table()).ready, true);
  // 前の番号での送り直しは、今の行をそのまま返す。新しい印には、新しい決まり（英数字と記号だけ）。
  assert.equal((await paid('alice', '12 月の振込 その 1')).body.line.payoutRef, '12 月の振込 その 1');
  const strict = await paid('bob', '12 月の振込 その 2');
  assert.equal(strict.status, 400);
  assert.equal(strict.body.error, TEIKIBIN_TRANSFER_REF_RULE);
  assert.equal(marks().length, 0);
  // 前からある振込済みの行を戻す: 行の中身（番号・運営・時刻・額）から印を写してから、戻った記録を足す。
  f.advance(HOUR);
  const back = await returned('alice', '12 月の振込 その 1');
  assert.equal(back.status, 200);
  assert.equal(back.body.line.payoutState, 'pending');
  assert.deepEqual(marks(), [{ code: codes.alice, attempt: 1, amount: 2000, ref: '12 月の振込 その 1', marker: REVIEWER, at: PORT_DAY, returner: REVIEWER, back: PORT_DAY + HOUR, returnRef: 'back-121' }]);
  assert.equal((await paid('alice', 'gmo-0002')).status, 200);
  assert.deepEqual(marks().map((mark) => [mark.attempt, mark.ref]), [[1, '12 月の振込 その 1'], [2, 'gmo-0002']]);
});

// ---------------------------------------------------------------------------
// 振込の番号・口の守り・お金を送らない事
// ---------------------------------------------------------------------------

void test('the transfer number is short and plain: letters, digits and a few signs only, never in a URL or a log', async (t) => {
  for (const [value, wanted] of [['gmo-0001', 'gmo-0001'], [' A1.b_2:c#3/4-5 ', 'A1.b_2:c#3/4-5'], ['ｇｍｏ－００１', 'gmo-001'], ['abc', 'abc'], ['a'.repeat(64), 'a'.repeat(64)]]) {
    assert.equal(teikibinTransferRef(value), wanted);
  }
  for (const value of ['ab', 'a'.repeat(65), '-abc', 'gmo 0001', '山田太郎', 'みずほ 普通 1234567', 'a\nb1', 'gmo,0001', 'gmo"1', '', null, 1234567, undefined, ['abc']]) {
    assert.throws(() => teikibinTransferRef(value), new RegExp(TEIKIBIN_TRANSFER_REF_RULE, 'u'), String(value));
  }
  const { f, codes, paid, returned, marks, ask } = await ledger(t);
  const logged = [];
  const originals = {};
  for (const level of ['log', 'info', 'warn', 'error', 'debug']) {
    originals[level] = console[level];
    console[level] = (...args) => logged.push(args.map(String).join(' '));
  }
  t.after(() => Object.assign(console, originals));
  for (const value of ['ab', 'a'.repeat(65), 'みずほ 普通 1234567', '0001 山田']) {
    const reply = await paid('alice', value);
    assert.equal(reply.status, 400, value);
    assert.equal(reply.body.error, TEIKIBIN_TRANSFER_REF_RULE);
  }
  assert.equal((await paid('alice', 'akira:2026-11:x')).status, 400);
  assert.equal((await paid('alice', 'Ｂ２３－４５６')).body.line.payoutRef, 'B23-456');
  assert.equal((await returned('alice', 'B23-456')).status, 200);
  Object.assign(console, originals);
  assert.deepEqual(logged, [], '印と戻しは、何もログに書かない');
  assert.deepEqual(marks().map((mark) => mark.ref), ['B23-456']);
  // 番号は POST の本文だけ。URL の項目で送った印は、受けない（操作にならない）。
  const viaUrl = await ask(REVIEWER, null, `?send=${MONTH}&paid=${String(codes.bob)}&payoutRef=url-0001`);
  assert.equal(viaUrl.status, 200);
  assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM noah_teikibin_sent_marks WHERE transfer_ref='url-0001'").get().n, 0);
  // 項目が多い・少ない操作は受けない。
  assert.equal((await ask(REVIEWER, { action: 'returned', month: MONTH, code: codes.alice })).status, 400);
  assert.equal((await ask(REVIEWER, { action: 'returned', month: MONTH, code: codes.alice, payoutRef: 'B23-456', returnRef: 'back-B23456', reason: '口座が違う' })).status, 400);
  assert.equal((await ask(REVIEWER, { action: 'paid', month: MONTH, code: codes.alice, payoutRef: 'gmo-1', amount: 1 })).status, 400);
});

void test('a full-width akira number is refused on every path, so a person paid by bank is never credited to the balance as well', async (t) => {
  // 保存する時に半角へそろう形の全部（全角の英字・全角のコロン・前後の空白）。
  const forms = (code) => [`akira:${MONTH}:${code}`, `ａｋｉｒａ：${MONTH}:${code}`, `akira：${MONTH}:${code}`, `　ａkira:${MONTH}:${code} `];
  // 印の表がある時（新しい決まりの道）と、無い時（前の決まりの道）。
  for (const options of [{}, { migrations: TEIKIBIN_LEGACY_MIGRATIONS }]) {
    const l = await ledger(t, ['alice', 'bob'], options);
    for (const value of forms(l.codes.alice)) {
      const refused = await l.paid('alice', value);
      assert.deepEqual([refused.status, refused.body.error], [400, 'この番号は使えません。'], value);
    }
    assert.deepEqual(l.state('alice'), { state: 'pending', ref: null });
  }
  // 残高へ入れた行に、同じ番号を運営が送っても、その行は返さない（前の決まりの送り直しの道）。
  const l = await ledger(t, ['alice', 'bob']);
  const long = `akira:${MONTH}:${'a'.repeat(60)}`; // 新しい決まりの 64 文字を超え、前の決まり（120 文字まで）には入る番号
  l.f.sql.prepare("UPDATE noah_teikibin_lines SET payout_state='paid', payout_ref=?, paid_by='op', paid_at=1 WHERE month=? AND person_id=(SELECT id FROM noah_teikibin_people WHERE code=?)").run(long, MONTH, l.codes.alice);
  for (const value of [long, long.replace('akira:', 'ａｋｉｒａ：')]) assert.equal((await l.paid('alice', value)).status, 400);
  // 取り込みまで通す: 全角の番号で印を付けようとして断られ、ふつうの番号で印を付けた人は、残高に入らない。
  const credit = await creditLedger(t);
  assert.equal((await credit.paid('alice', forms(credit.codes.alice)[1])).status, 400);
  assert.equal((await credit.paid('alice', 'bank-0001')).status, 200);
  await credit.lines.creditTeikibin(MONTH, REVIEWER);
  assert.equal(credit.balances()['person:alice'] ?? 0, 0);
});

void test('an AKIRA: number in any letter case is refused on every path, and a bank number that only resembles it is accepted', async (t) => {
  const forms = (code) => [`AKIRA:${MONTH}:${code}`, `Akira:${MONTH}:${code}`, `aKiRa:${MONTH}:${code}`, `ＡＫＩＲＡ：${MONTH}:${code}`, ` AKIRA：${MONTH}:${code}　`, 'AKIRA:0001'];
  const alike = ['akira-0001', 'AKIRA0001', 'akira.0001', 'takira:0001', 'BANK:AKIRA:0001', 'ak:ira:0001'];
  const names = ['alice', ...alike.map((_, index) => `p${String(index)}`)];
  // 印の表がある時（新しい決まりの道）と、無い時（前の決まりの道）。
  for (const options of [{}, { migrations: TEIKIBIN_LEGACY_MIGRATIONS }]) {
    const l = await ledger(t, names, options);
    for (const value of forms(l.codes.alice)) {
      const refused = await l.paid('alice', value);
      assert.deepEqual([refused.status, refused.body.error], [400, 'この番号は使えません。'], value);
    }
    assert.deepEqual(l.state('alice'), { state: 'pending', ref: null });
    // 似ているだけの番号は通り、打ったままの大文字・小文字で残る。
    for (const [index, value] of alike.entries()) {
      assert.equal((await l.paid(`p${String(index)}`, value)).status, 200, value);
      assert.deepEqual(l.state(`p${String(index)}`), { state: 'paid', ref: value });
    }
  }
});

void test('returning a transfer needs an operator, the same origin, the owner scope and JSON, like every other write', async (t) => {
  const { codes, paid, ask, state } = await ledger(t);
  assert.equal((await paid('alice', 'gmo-0001')).status, 200);
  const body = { action: 'returned', month: MONTH, code: codes.alice, payoutRef: 'gmo-0001', returnRef: 'back-0001' };
  assert.equal((await ask('alice', body)).status, 404);
  assert.equal((await ask(REVIEWER, body, '', { origin: 'https://evil.test' })).status, 403);
  assert.equal((await ask(REVIEWER, body, '', { [OWNER_SCOPE_HEADER]: `owner-v1:${'0'.repeat(64)}` })).status, 409);
  assert.equal((await ask(REVIEWER, body, '', { 'content-type': 'text/plain' })).status, 415);
  assert.equal((await ask('alice', { action: 'paid', month: MONTH, code: codes.bob, payoutRef: 'gmo-0002' })).status, 404);
  assert.equal((await ask(REVIEWER, { action: 'paid', month: MONTH, code: codes.bob, payoutRef: 'gmo-0002' }, '', { origin: 'https://evil.test' })).status, 403);
  assert.deepEqual(state('alice'), { state: 'paid', ref: 'gmo-0001' });
  assert.deepEqual(state('bob'), { state: 'pending', ref: null });
  assert.equal((await ask(OPERATOR_2, body)).status, 200);
});

void test('this tool sends no money: the ledger code has no way out to a bank or a payment company', () => {
  for (const file of ['lib/noah-teikibin.ts', 'lib/noah-teikibin-store.ts', 'lib/noah-teikibin-api.ts', 'lib/noah-teikibin-server.ts']) {
    const source = read(file);
    assert.doesNotMatch(source, /\bfetch\s*\(|XMLHttpRequest|WebSocket|stripe|\bzengin\b|console\./iu, file);
  }
  // 運営の画面が話す相手は、定期便の入口だけ。
  for (const file of ['components/noah-teikibin-operator.tsx', 'components/noah-teikibin-send.tsx']) {
    assert.deepEqual([...new Set([...read(file).matchAll(/fetch\(\s*[`'"]([^`'"?$]*)/gu)].map((match) => match[1]))], ['/api/noah/teikibin'], file);
  }
});

// ---------------------------------------------------------------------------
// 運営の画面（本物の入口につないで動かす）
// ---------------------------------------------------------------------------

/** 運営の画面を開く。画面の通信は、台の本物の入口へ、そのまま渡す（broken が真の間は、送る人の表だけが読めない）。 */
async function operatorScreen(l, broken = () => false) {
  const ui = screen({
    modules: { '@/lib/owner-intent': ownerIntent },
    fetch: async ({ url, method, body }) => {
      if (broken() && url.includes('?send=')) return { status: 500, body: { error: '読めない' } };
      return l.ask(REVIEWER, method === 'POST' ? body : null, url.slice('/api/noah/teikibin'.length));
    },
  });
  const page = ui.mount('components/noah-teikibin-operator.tsx', {});
  await page.flush();
  const forms = () => page.find('form').filter((node) => (node.props['aria-label'] ?? '').endsWith('に「送った」の印を付ける'));
  const submit = async (label, values) => {
    const [form] = page.find('form').filter((node) => node.props['aria-label'] === label);
    assert.ok(form, label);
    form.props.onSubmit({ preventDefault() {}, currentTarget: { values, reset() {} } });
    await page.flush();
  };
  const waiting = () => forms().map((node) => node.props['aria-label'].slice(0, 9));
  return { ui, page, submit, waiting };
}

void test('operator screen: on a port day each mark removes its person, a mark another operator made first shows up, and a returned transfer comes back', async (t) => {
  const l = await ledger(t);
  const { ui, page, submit, waiting } = await operatorScreen(l);
  const label = (name) => `${String(l.codes[name])} に「送った」の印を付ける`;
  assert.deepEqual(waiting(), l.sorted);
  assert.match(page.text(), /お金は、運営が自分で送ります。この画面からは送られません。/u);
  assert.match(page.text(), /この月に配ると決まった額6,000 円送った・残高へ入れた0 人・0 円まだ送っていない3 人・6,000 円/u);
  assert.doesNotMatch(page.text(), /寄港日に出す/u);
  await submit(label('alice'), { ref: ' gmo-0001 ' });
  assert.deepEqual(ui.calls.find((call) => call.method === 'POST').body, { action: 'paid', month: MONTH, code: l.codes.alice, payoutRef: 'gmo-0001' });
  assert.deepEqual(waiting(), l.sorted.filter((code) => code !== l.codes.alice));
  assert.match(page.text(), /送った・残高へ入れた1 人・2,000 円まだ送っていない2 人・4,000 円/u);
  // 別の運営が先に bob へ印を付けた後に、この画面から bob へ付ける: 断られ、表は読み直されて、bob は消える。
  assert.equal((await l.paid('bob', 'gmo-0002', OPERATOR_2)).status, 200);
  await submit(label('bob'), { ref: 'gmo-0003' });
  assert.ok(page.text().includes(SENT_BY_OTHER));
  assert.deepEqual(waiting(), [l.codes.carol]);
  assert.equal(l.marks().length, 2);
  // 戻ってきた振込: 番号が違えば戻らない。合えば、表に戻り、記録が残る。
  const back = '戻ってきた振込を「送れていない」に戻す';
  // 入金の番号の一意は、月と人をまたぐ。明細の番号がくり返す銀行の時の打ち方を、欄の上に出す。
  assert.match(page.text(), /戻ってきた入金の番号は、全部の月・全部の人で 1 回しか使えません。/u);
  assert.match(page.text(), /入金の日と行の番号を合わせた形/u);
  await submit(back, { code: l.codes.alice, ref: 'gmo-0002', back: 'back-0001' });
  assert.match(page.text(), /印の番号と違います/u);
  assert.deepEqual(waiting(), [l.codes.carol]);
  await submit(back, { code: l.codes.alice, ref: 'gmo-0001', back: ' back-0001 ' });
  assert.deepEqual(ui.calls.findLast((call) => call.method === 'POST').body, { action: 'returned', month: MONTH, code: l.codes.alice, payoutRef: 'gmo-0001', returnRef: 'back-0001' });
  assert.match(page.text(), /戻ってきた入金の番号/u);
  assert.match(page.text(), /back-0001/u);
  assert.deepEqual(waiting(), l.sorted.filter((code) => code !== l.codes.bob));
  assert.match(page.text(), /1 件を表示（全 1 件・日本時間）/u);
  assert.match(page.text(), /保存しました。/u);
  // 送り直した後に、古い番号で「戻す」をもう一度: 何も変わらないので、「保存しました」と出さず、事実を出す。
  await submit(label('alice'), { ref: 'gmo-0011' });
  await submit(back, { code: l.codes.alice, ref: 'gmo-0001', back: 'back-0001' });
  assert.match(page.text(), /この番号の印は、もう戻してあります。変わりませんでした。/u);
  assert.doesNotMatch(page.text(), /保存しました。/u);
  assert.deepEqual(l.state('alice'), { state: 'paid', ref: 'gmo-0011' });
  // 振込の番号は、画面のどの通信でも URL に入らない。
  for (const call of ui.calls) assert.doesNotMatch(call.url, /gmo-|back-/u);
});

void test('operator screen: outside a port day it says 寄港日に出す and offers no send row; an unreadable table shows no stale people', async (t) => {
  const l = await ledger(t);
  l.f.goto(PORT_DAY - 73 * HOUR);
  const outside = await operatorScreen(l);
  assert.deepEqual(outside.waiting(), []);
  assert.match(outside.page.text(), /寄港日に出す　送る人の表は、寄港日に出します。/u);
  assert.match(outside.page.text(), /まだ送っていない3 人・6,000 円/u);
  assert.doesNotMatch(outside.page.text(), /送る人は、もういません/u);
  // 途中から読めなくなったら、古い表を残さない（もう送った人を、送る人として見せない）。
  l.f.goto(PORT_DAY);
  let broken = false;
  const inside = await operatorScreen(l, () => broken);
  assert.equal(inside.waiting().length, 3);
  broken = true;
  await inside.submit(`${String(l.codes.alice)} に「送った」の印を付ける`, { ref: 'gmo-0001' });
  assert.deepEqual(inside.waiting(), []);
  assert.match(inside.page.text(), /送る人の表を読み込めませんでした。/u);
  assert.equal(l.marks().length, 1);
  // 押す所と入力欄は 44px。
  assert.match(read('components/noah-teikibin-operator.module.css'), /\.send input,\n\.send button \{\n {2}min-height: 44px;/u);
});

void test('operator screen: outside a port day the older per-person table says nothing new is sent, and its button only records what was sent on a port day', async (t) => {
  const l = await ledger(t);
  const OUTSIDE = '今は寄港日の外です。新しく送りません。';
  const RECORD = '寄港日に送った分の印を付ける';
  const buttons = (page) => page.find('button').filter((node) => node.props.value === 'paid').map((node) => node.props.children);
  // 寄港日の中: 前からの言葉のまま。
  const inside = await operatorScreen(l);
  assert.deepEqual(buttons(inside.page), Array(3).fill('振込済みにする'));
  assert.doesNotMatch(inside.page.text(), new RegExp(OUTSIDE, 'u'));
  // 画面を開いている間に寄港日が終わった: 次の操作で読み直した時に変わる。
  l.f.goto(PORT_DAY + 48 * HOUR);
  await inside.submit(`${String(l.codes.alice)} に「送った」の印を付ける`, { ref: 'gmo-0001' });
  assert.deepEqual(buttons(inside.page), Array(2).fill(RECORD));
  // 寄港日の外で開いた時: 1 行の知らせが「人ごとの結果」の表の上に出て、押す所の名前が変わる。番号の欄と額は残り、記録は書ける。
  const outside = await operatorScreen(l);
  assert.match(outside.page.text(), new RegExp(`人ごとの結果${OUTSIDE}番号`, 'u'));
  assert.deepEqual(buttons(outside.page), Array(2).fill(RECORD));
  assert.equal(outside.page.find('input').filter((node) => node.props.name === 'ref' && node.props['aria-label'] === '振込の番号・割当の ID').length, 2);
  assert.equal((await l.paid('bob', 'gmo-0002')).status, 200);
});

void test('operator screen: when the port day ends between two pages, the people read before it are not offered any more', async (t) => {
  const l = await ledger(t);
  // 1 頁目に「続き」がある形にする（本物の入口の答えに、続きの印だけを足す）。
  const paged = { ...l, ask: async (who, body, query = '') => {
    const reply = await l.ask(who, body, query);
    return query === `?send=${MONTH}` ? { ...reply, body: { ...reply.body, next: l.sorted[2] } } : reply;
  } };
  const { page, waiting } = await operatorScreen(paged);
  assert.deepEqual(waiting(), l.sorted);
  l.f.goto(PORT_DAY + 48 * HOUR); // ここで寄港日が終わった。
  const more = () => page.find('button').filter((node) => node.props.children === '送る人の続きを読む');
  more()[0].props.onClick();
  await page.flush();
  assert.deepEqual(waiting(), []);
  assert.equal(more().length, 0);
  assert.match(page.text(), /寄港日に出す　送る人の表は、寄港日に出します。/u);
});

// ---------------------------------------------------------------------------
// 千人
// ---------------------------------------------------------------------------

void test('a thousand people: the table pages through everyone once, every mark lands once, and the marks add up to the decided cash', async (t) => {
  const f = teikibinFixture(t);
  const insert = f.sql.prepare("INSERT INTO noah_teikibin_people(id, owner_id, code, identity_key, method, verified_by, verified_at, created_at) VALUES (?, ?, ?, ?, 'bank_account', 'op', 1, 1)");
  const letters = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  for (let i = 0; i < 1000; i++) {
    const n = String(i).padStart(4, '0');
    insert.run(`00000000-0000-4000-8000-00000000${n}`, `owner-${n}`, `SEND-${letters[Math.floor(i / 961) % 31]}${letters[Math.floor(i / 31) % 31]}${letters[i % 31]}Z`, n.padStart(64, '0'));
  }
  await f.operator({ action: 'entry', month: MONTH, kind: 'income', amount: 1_000_999, source: 'noah', reference: 'n-11' });
  assert.equal((await f.close(MONTH, { dividend: 10_000 })).status, 200);
  f.goto(PORT_DAY);
  const pages = [];
  let after = '';
  do {
    const page = (await f.call(REVIEWER, 'GET', `?send=${MONTH}${after ? `&after=${after}` : ''}`)).body;
    pages.push(page.rows);
    after = page.next ?? '';
  } while (after);
  assert.deepEqual(pages.map((rows) => rows.length), [500, 500]);
  const everyone = pages.flat();
  assert.equal(new Set(everyone.map((row) => row.code)).size, 1000);
  for (const [index, row] of everyone.entries()) {
    const reply = await f.operator({ action: 'paid', month: MONTH, code: row.code, payoutRef: `bulk-${String(index).padStart(4, '0')}` });
    if (reply.status !== 200) assert.fail(`${String(row.code)} ${JSON.stringify(reply.body)}`);
  }
  const done = (await f.call(REVIEWER, 'GET', `?send=${MONTH}`)).body;
  assert.deepEqual([done.rows, done.next, done.left, done.sent, done.decidedMinor], [[], null, { count: 0, cashMinor: 0 }, { count: 1000, cashMinor: 1_000_000 }, 1_000_000]);
  const totals = f.sql.prepare('SELECT COUNT(*) AS n, COUNT(DISTINCT person_id) AS people, SUM(amount_minor) AS cash FROM noah_teikibin_sent_marks').get();
  assert.deepEqual([totals.n, totals.people, totals.cash], [1000, 1000, 1_000_000]);
});

// ---------------------------------------------------------------------------
// 人数の上限の知らせ（W-noah-distribution-4）
// ---------------------------------------------------------------------------

void test('the operator is told when verified people reach 80% of the monthly limit; the limit itself and the way people are counted do not change', async (t) => {
  assert.equal(TEIKIBIN_LIMITS.people, 5000);
  assert.equal(TEIKIBIN_PEOPLE_NOTICE_BPS, 8000);
  for (const count of [0, 1, 3999, -1, 3999.5, Number.NaN]) assert.equal(teikibinPeopleNotice(count), null, String(count));
  assert.match(teikibinPeopleNotice(4000), /^確かめた人が 4000 人で、1 か月の上限（5000 人）の 8 割（4000 人）に届いています。/u);
  assert.match(teikibinPeopleNotice(5000), /8 割（4000 人）に届いています/u);
  assert.match(teikibinPeopleNotice(5001), /^確かめた人が 5001 人で、1 か月の上限（5000 人）を超えています。このままでは、月を締められません。/u);
  const f = teikibinFixture(t, { open: false });
  const insert = f.sql.prepare("INSERT INTO noah_teikibin_people(id, owner_id, code, identity_key, method, verified_by, verified_at, revoked_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)");
  const letters = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const add = (i, kind) => {
    const n = String(i).padStart(5, '0');
    const code = `${letters[Math.floor(i / 29_791) % 31]}${letters[Math.floor(i / 961) % 31]}${letters[Math.floor(i / 31) % 31]}${letters[i % 31]}-NNNN`;
    // 数えるのは、確かめが済んで、止めていない人だけ（今のコードの数え方）。
    if (kind === 'waiting') insert.run(`w-${n}`, `owner-w${n}`, code, null, null, null, null, null);
    else insert.run(`v-${n}`, `owner-v${n}`, code, n.padStart(64, '0'), 'bank_account', 'op', 1, kind === 'revoked' ? 2 : null);
  };
  for (let i = 0; i < 3999; i++) add(i, 'verified');
  for (let i = 3999; i < 4100; i++) add(i, i % 2 ? 'waiting' : 'revoked');
  const state = async () => (await f.call(REVIEWER, 'GET', '?state=1')).body;
  const quiet = await state();
  assert.deepEqual([quiet.people.verified, quiet.warnings], [3999, []]);
  add(4100, 'verified');
  const told = await state();
  assert.equal(told.people.verified, 4000);
  assert.deepEqual(told.warnings, [teikibinPeopleNotice(4000)]);
  // 知らせは運営の画面だけ。利用者の返事には出ない。
  assert.deepEqual((await f.call('nobody', 'GET')).body, { open: false, signedIn: true, ownerScope: (await f.call('nobody', 'GET')).body.ownerScope });
  // 運営の画面は、今ある警告の行に出す。
  assert.match(read('components/noah-teikibin-operator.tsx'), /overview\.warnings\.map\(\(warning\) => <p key=\{warning\} className=\{styles\.warn\}>\{warning\}<\/p>\)/u);
});
