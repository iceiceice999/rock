// 定期便を銀行で送る前に置く「送る予定」（docs/noah/spec-124-teikibin-ledger.md の 4.10・7.3・R27〜R29）。
// 確かめる事: 銀行と受け取り残高の 2 重・2 人の運営の 2 重が起きない。予定の表が無い時と設定が閉じている時は、返事が 1 文字も変わらない。
// 試験用の帳簿の取り込みは、本物の定期便の行を変えない。この道具は、お金を送らない。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createNoahTeikibinApi } from '../lib/noah-teikibin-api.ts';
import { TEIKIBIN_CLAIM_TABLES, TEIKIBIN_CLAIMS_PER_RUN, TEIKIBIN_TABLES } from '../lib/noah-teikibin.ts';
import { parseAkiraRules } from '../lib/noah-akira-config.ts';
import { createNoahAkiraApi } from '../lib/noah-akira-api.ts';
import { createNoahAkiraLines } from '../lib/noah-akira-lines.ts';
import { createNoahAkiraPayout } from '../lib/noah-akira-payout.ts';
import { createNoahAkiraStore } from '../lib/noah-akira-store.ts';
import * as ownerIntent from '../lib/owner-intent.ts';
import { AKIRA_SQL } from './fixtures/noah/akira.mjs';
import { screen } from './fixtures/noah/screen.mjs';
import { REVIEWER, TEIKIBIN_MIGRATIONS, teikibinFixture } from './fixtures/noah/teikibin.mjs';
import { SENT_PORT_DAY as PORT_DAY, sentClosedReplies } from './fixtures/noah/teikibin-sent-closed.mjs';

const { ownerScopeFor, OWNER_SCOPE_HEADER } = ownerIntent;
const CLAIMS_SQL = '0145_noah_teikibin_send_claims.sql';
const MIGRATIONS = [...TEIKIBIN_MIGRATIONS, CLAIMS_SQL];
const MONTH = '2026-11', HOUR = 3_600_000, OTHER = 'operator-2';
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const ascending = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/** names の人を確かめ、1 人 2,000 円の月を締めて、寄港日の中へ進める。運営は 2 人。取り込み（本物と試験用の帳簿）も、同じ DB につなぐ。 */
async function ledger(t, names = ['alice', 'bob', 'carol'], { each = 2000, ...options } = {}) {
  const f = teikibinFixture(t, { migrations: MIGRATIONS, ...options });
  const codes = {};
  for (const name of names) codes[name] = await f.member(name);
  await f.operator({ action: 'entry', month: MONTH, kind: 'income', amount: each * names.length, source: 'noah', reference: 'n-11' });
  assert.equal((await f.close(MONTH, { dividend: 10_000 })).status, 200);
  f.goto(PORT_DAY);
  f.sql.exec(AKIRA_SQL.replaceAll('--> statement-breakpoint', ''));
  // D1 の batch は、ほかの操作が間に入らない 1 つのまとまり。同時の操作を試すので、ここでも、間を空けずに流す。
  f.db.batch = async (statements) => {
    f.sql.exec('BEGIN');
    try {
      const results = statements.map((statement, index) => {
        if (f.hooks.failBatch?.(0, index)) throw Error('Synthetic batch failure');
        return { meta: { changes: Number(f.sql.prepare(statement.query).run(...statement.args).changes) } };
      });
      f.sql.exec('COMMIT');
      return results;
    } catch (error) { f.sql.exec('ROLLBACK'); throw error; }
  };
  const apiFor = (flags) => createNoahTeikibinApi({
    ...f.deps,
    authenticate: async (request) => { const user = request.headers.get('x-test-user'); if (!user) throw Error('UNAUTHORIZED'); return user; },
    reviewers: [REVIEWER, OTHER], flags,
  });
  const main = apiFor(f.flags);
  async function ask(who, body, query = '', api = main) {
    const headers = { 'x-test-user': who }, init = { headers };
    if (body) {
      Object.assign(headers, { origin: 'https://noah.test', 'content-type': 'application/json', [OWNER_SCOPE_HEADER]: await ownerScopeFor(who) });
      Object.assign(init, { method: 'POST', body: JSON.stringify(body) });
    }
    const response = await api(new Request(`https://noah.test/api/noah/teikibin${String(query)}`, init));
    const text = await response.text();
    return { status: response.status, body: response.headers.get('content-type')?.includes('json') ? JSON.parse(text) : text };
  }
  const claim = (who, picked) => ask(who, { action: 'claim', month: MONTH, ...(picked ? { codes: picked.map((name) => codes[name]) } : {}) });
  const unclaim = (who, name) => ask(who, { action: 'unclaim', month: MONTH, code: codes[name] });
  const paid = (who, name, payoutRef) => ask(who, { action: 'paid', month: MONTH, code: codes[name], payoutRef });
  const table = async (who) => (await ask(who, null, `?send=${MONTH}`)).body;
  const csv = (who) => ask(who, null, `?export=${MONTH}`);
  const credit = (realm = 'live', port = {}) => createNoahAkiraLines(
    createNoahAkiraStore({ db: f.db, now: f.deps.now, rules: parseAkiraRules(JSON.stringify({ creditOpen: true })), realm }),
    { db: f.db, now: f.deps.now, teikibin: { planDeductionFor: f.store.planDeductionFor, markPaid: f.store.markPaid, claimedCodes: f.store.claimedCodes, ...port } },
  ).creditTeikibin(MONTH, REVIEWER);
  const balances = (realm = 'live') => Object.fromEntries(f.sql.prepare("SELECT m.to_account AS account, SUM(m.amount_minor) AS cash FROM noah_akira_moves m JOIN noah_akira_entries e ON e.id=m.entry_id WHERE e.state='posted' AND e.realm=? GROUP BY m.to_account").all(realm).map((row) => [row.account, row.cash]));
  const claims = () => f.sql.prepare(`SELECT p.owner_id AS name, c.attempt, c.claimed_by AS claimer, e.reason, e.ended_by AS ender FROM noah_teikibin_send_claims c JOIN noah_teikibin_people p ON p.id=c.person_id
      LEFT JOIN noah_teikibin_send_claim_ends e ON e.claim_id=c.id ORDER BY p.owner_id, c.attempt`).all().map((row) => ({ ...row }));
  const state = (name) => f.sql.prepare('SELECT payout_state AS state, payout_ref AS ref FROM noah_teikibin_lines l JOIN noah_teikibin_people p ON p.id=l.person_id WHERE p.code=?').get(codes[name]);
  const rowsOf = async (who) => (await table(who)).rows.map((row) => Object.keys(codes).find((name) => codes[name] === row.code)).sort(ascending);
  return { f, codes, ask, apiFor, claim, unclaim, paid, table, csv, credit, balances, claims, state, rowsOf };
}

// ---------------------------------------------------------------------------
// 前と変わらない事
// ---------------------------------------------------------------------------

void test('closed setting: with the claim tables in place, every existing reply is byte-for-byte the one main gives', async (t) => {
  const expected = JSON.parse(read('tests/fixtures/noah/teikibin-sent-closed.json'));
  const closed = await sentClosedReplies(t, { open: false, migrations: MIGRATIONS, odd: false });
  assert.equal(closed.length, expected.closedPlain.length);
  for (const [index, reply] of closed.entries()) assert.deepEqual(reply, expected.closedPlain[index], reply.step);
  for (const name of TEIKIBIN_CLAIM_TABLES) assert.equal(TEIKIBIN_TABLES.includes(name), false, `${name} は、利用者に開ける条件に入れない`);
});

void test('without the claim tables nothing changes: the table and the CSV list everyone, the credit takes everyone, and a claim is refused by name', async (t) => {
  const l = await ledger(t, ['alice', 'bob'], { migrations: TEIKIBIN_MIGRATIONS });
  const table = await l.table(REVIEWER);
  assert.equal('claims' in table, false);
  assert.equal(table.rows.length, 2);
  assert.equal((await l.csv(REVIEWER)).body.trim().split(/\r?\n/u).length, 3);
  for (const reply of [await l.claim(REVIEWER), await l.unclaim(REVIEWER, 'alice')]) {
    assert.equal(reply.status, 409);
    assert.match(reply.body.error, /0145_noah_teikibin_send_claims\.sql/u);
  }
  assert.equal((await l.ask(REVIEWER, { action: 'hold', month: MONTH, code: l.codes.alice })).status, 200);
  assert.deepEqual(await l.credit(), { month: MONTH, credited: 1 });
  assert.deepEqual(await l.f.store.claimedCodes(MONTH), []);
  assert.equal((await l.table(REVIEWER)).rows.length, 0);
});

void test('the migration only adds: running it twice keeps one definition, other tables stay, and rows can neither change nor go', async (t) => {
  const { f, codes, claim, unclaim } = await ledger(t, ['alice'], { migrations: TEIKIBIN_MIGRATIONS });
  const ddl = read(`drizzle/${CLAIMS_SQL}`);
  assert.equal(ddl, read(`drizzle-main/${CLAIMS_SQL}`));
  assert.doesNotMatch(ddl, /\b(?:DROP|ALTER|DELETE FROM|UPDATE [a-z_]+ SET)\b/u);
  const schema = (where = '1=1') => JSON.stringify(f.sql.prepare(`SELECT type, name, tbl_name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' AND ${where} ORDER BY type, name`).all());
  const others = "tbl_name NOT LIKE 'noah_teikibin_send_%'", before = schema(others), run = () => f.sql.exec(ddl.replaceAll('--> statement-breakpoint', ''));
  run(); const once = schema(); run();
  assert.equal(schema(), once);
  assert.equal(schema(others), before);
  assert.equal((await claim(REVIEWER)).body.claimed[0], codes.alice);
  await unclaim(REVIEWER, 'alice');
  for (const sql of ["UPDATE noah_teikibin_send_claims SET claimed_by='x'", 'DELETE FROM noah_teikibin_send_claims', "UPDATE noah_teikibin_send_claim_ends SET reason='marked'", 'DELETE FROM noah_teikibin_send_claim_ends']) {
    assert.throws(() => f.sql.exec(sql), /is kept/u, sql);
  }
});

// ---------------------------------------------------------------------------
// 予定を置く・表と CSV
// ---------------------------------------------------------------------------

void test('a claim shows a person to one operator only: the other sees who is taken, the CSV holds own people only, and refusals say why', async (t) => {
  const l = await ledger(t, ['alice', 'bob', 'carol', 'dave', 'erin']);
  const start = await l.table(REVIEWER);
  assert.deepEqual([start.rows, start.left.count, start.claims], [[], 5, { mine: 0, others: 0, free: 5, list: [] }]);
  const empty = await l.csv(REVIEWER);
  assert.equal(empty.status, 409);
  assert.match(empty.body.error, /先に「送る予定」を置いて/u);
  await l.ask(REVIEWER, { action: 'hold', month: MONTH, code: l.codes.dave });
  assert.equal((await l.paid(REVIEWER, 'erin', 'gmo-0005')).status, 200, '予定の無い印も、済んだ振込の記録なので受ける');
  assert.deepEqual((await l.claim(REVIEWER, ['alice'])).body, { claimed: [l.codes.alice], refused: [], message: '1 人を、あなたの送る予定にしました。' });
  const second = await l.claim(OTHER, ['alice', 'bob', 'dave', 'erin']);
  assert.deepEqual(second.body.claimed, [l.codes.bob]);
  assert.deepEqual(second.body.refused, [
    { code: l.codes.alice, reason: '別の運営が送っています。' }, { code: l.codes.dave, reason: '保留です。' }, { code: l.codes.erin, reason: '「送った」の印が、もうあります。' },
  ]);
  assert.deepEqual([await l.rowsOf(REVIEWER), await l.rowsOf(OTHER)], [['alice'], ['bob']]);
  const table = await l.table(REVIEWER);
  assert.deepEqual([table.claims.mine, table.claims.others, table.claims.free, table.left.count], [1, 1, 1, 3]);
  assert.deepEqual(Object.fromEntries(table.claims.list.map((row) => [row.code, row.mine])), { [l.codes.alice]: true, [l.codes.bob]: false });
  assert.doesNotMatch(JSON.stringify(table), /operator-/u, '運営の番号は出さない');
  assert.match((await l.csv(REVIEWER)).body, new RegExp(l.codes.alice, 'u'));
  assert.doesNotMatch((await l.csv(REVIEWER)).body, new RegExp(l.codes.bob, 'u'));
  // 同じ操作の送り直しは、同じ答え。予定は増えない。
  assert.deepEqual((await l.claim(REVIEWER, ['alice', 'alice'])).body.claimed, [l.codes.alice]);
  assert.equal(l.claims().length, 2);
  // だれの分かを選ばない時は、残りの人だけ。
  assert.deepEqual((await l.claim(OTHER)).body.claimed, [l.codes.carol]);
  assert.deepEqual((await l.claim(OTHER)).body, { claimed: [], refused: [], message: '新しく送る予定にした人は、いません。' });
});

void test('two operators claiming everyone at the same moment never share a person', async (t) => {
  const names = Array.from({ length: 12 }, (_, i) => `p${String(i).padStart(2, '0')}`), l = await ledger(t, names);
  const replies = await Promise.all([l.claim(REVIEWER, names.slice(0, 8)), l.claim(OTHER, names.slice(4)), l.claim(REVIEWER), l.claim(OTHER)]);
  for (const reply of replies) assert.equal(reply.status, 200);
  const live = l.claims();
  assert.equal(live.length, 12);
  assert.equal(new Set(live.map((row) => row.name)).size, 12);
  assert.equal((await l.rowsOf(REVIEWER)).length + (await l.rowsOf(OTHER)).length, 12);
});

void test('claims belong to a port day, a closed month and an operator; ending one is always possible', async (t) => {
  const l = await ledger(t, ['alice']);
  assert.equal((await l.ask('alice', { action: 'claim', month: MONTH })).status, 404);
  assert.equal((await l.ask('alice', { action: 'unclaim', month: MONTH, code: l.codes.alice })).status, 404);
  assert.equal((await l.ask(REVIEWER, { action: 'claim', month: '2026-10' })).status, 404);
  for (const codes of [[], 'x', Array(TEIKIBIN_CLAIMS_PER_RUN + 1).fill(l.codes.alice), ['bad']]) assert.equal((await l.ask(REVIEWER, { action: 'claim', month: MONTH, codes })).status, 400);
  assert.equal((await l.ask(REVIEWER, { action: 'claim', month: MONTH, extra: 1 })).status, 400);
  assert.equal(l.claims().length, 0);
  assert.equal((await l.claim(REVIEWER)).status, 200);
  l.f.goto(PORT_DAY + 49 * HOUR);
  const outside = await l.table(REVIEWER);
  assert.deepEqual([outside.rows, outside.claims.list.length], [[], 1], '寄港日の外でも、だれの予定が残っているかは見える。額は出さない');
  assert.doesNotMatch(JSON.stringify(outside.claims), /cash|amount|2000/iu);
  const other = await l.unclaim(OTHER, 'alice');
  assert.equal(other.status, 409);
  assert.match(other.body.error, /予定を置いた運営だけ/u);
  assert.equal((await l.unclaim(REVIEWER, 'alice')).body.ended, true);
  const refused = await l.claim(REVIEWER);
  assert.equal(refused.status, 409);
  assert.match(refused.body.error, /送る予定は、寄港日に置きます/u);
});

void test('closing the setting while claims are alive keeps the two-step table, so nobody sees another operator\'s people', async (t) => {
  const l = await ledger(t, ['alice', 'bob']), shut = l.apiFor({ ...l.f.flags, open: false });
  assert.equal((await l.ask(REVIEWER, null, `?send=${MONTH}`, shut)).body.rows.length, 2, '予定が 1 つも無い間は、前からの形');
  await l.claim(REVIEWER, ['alice']);
  assert.equal((await l.ask(OTHER, null, `?send=${MONTH}`, shut)).body.rows.length, 0);
  assert.equal((await l.ask(REVIEWER, null, `?send=${MONTH}`, shut)).body.rows.length, 1);
  assert.equal((await l.ask(OTHER, null, `?export=${MONTH}`, shut)).status, 409);
});

// ---------------------------------------------------------------------------
// 銀行と受け取り残高の 2 重
// ---------------------------------------------------------------------------

void test('after the bank transfer and before the mark, the credit skips the claimed person and goes on with the others', async (t) => {
  const l = await ledger(t), asked = [];
  const markPaid = (actor, month, code, ref) => { asked.push(code); return l.f.store.markPaid(actor, month, code, ref); };
  await l.claim(REVIEWER, ['alice']); // ここで、銀行で alice へ送った。印は、まだ付けていない。
  assert.deepEqual(await l.credit('live', { markPaid }), { month: MONTH, credited: 2, claimed: 1 });
  assert.equal(asked.includes(l.codes.alice), false, '予定がある人は、書く前に外す');
  assert.deepEqual([l.balances()['person:alice'], l.balances()['person:bob'], l.balances()['person:carol']], [undefined, 2000, 2000]);
  assert.equal((await l.paid(REVIEWER, 'alice', 'gmo-0001')).status, 200);
  assert.deepEqual(await l.credit(), { month: MONTH, credited: 0 });
  assert.equal(l.balances()['person:alice'], undefined);
  assert.deepEqual(l.claims(), [{ name: 'alice', attempt: 1, claimer: REVIEWER, reason: 'marked', ender: REVIEWER }]);
  // 残高へ入れた人には、予定を置けない。
  assert.deepEqual((await l.claim(REVIEWER, ['bob'])).body.refused, [{ code: l.codes.bob, reason: '受け取り残高へ、もう入れてあります。' }]);
});

void test('a claim placed between the read and the write of the credit still wins: the mark itself refuses, and the credit writes nothing for that person', async (t) => {
  const l = await ledger(t);
  // 取り込みが一覧を読んだ後・書く直前に、別の運営が予定を置く。
  const markPaid = async (actor, month, code, ref) => { if (code === l.codes.alice) assert.equal((await l.claim(OTHER, ['alice'])).status, 200); return l.f.store.markPaid(actor, month, code, ref); };
  assert.deepEqual(await l.credit('live', { markPaid }), { month: MONTH, credited: 2, claimed: 1 });
  assert.deepEqual([{ ...l.state('alice') }, l.balances()['person:alice']], [{ state: 'pending', ref: null }, undefined]);
  // 予定の一覧を渡さない古い口でも、2 重にはならない。
  assert.deepEqual(await l.credit('live', { claimedCodes: undefined }), { month: MONTH, credited: 0, claimed: 1 });
  // ほかの失敗は、飛ばさずに止める（黙って進まない）。
  const m = await ledger(t, ['alice']);
  await assert.rejects(m.credit('live', { markPaid: async () => { throw Error('D1'); } }), /D1/u);
});

void test('claiming and crediting at the same moment: each person goes one way only', async (t) => {
  const names = Array.from({ length: 10 }, (_, i) => `p${String(i)}`), l = await ledger(t, names);
  const [, credited] = await Promise.all([l.claim(REVIEWER, names.slice(0, 6)), l.credit(), l.claim(OTHER, names.slice(3))]);
  const inBank = new Set(l.claims().map((row) => row.name)), inBalance = new Set(Object.keys(l.balances()).filter((name) => name.startsWith('person:')).map((name) => name.slice(7)));
  assert.equal(credited.credited, inBalance.size);
  assert.deepEqual([...inBank].filter((name) => inBalance.has(name)), []);
  assert.equal(inBank.size + inBalance.size, 10);
});

void test('claimed and already credited people never block the rest of the month: the credit reaches everyone in later runs', async (t) => {
  const f = teikibinFixture(t, { migrations: MIGRATIONS }), letters = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const insert = f.sql.prepare("INSERT INTO noah_teikibin_people(id, owner_id, code, identity_key, method, verified_by, verified_at, created_at) VALUES (?, ?, ?, ?, 'bank_account', 'op', 1, 1)");
  for (let i = 0; i < 450; i += 1) insert.run(`id-${i}`, `user-${i}`, `AA${letters[Math.floor(i / 31 / 31)]}A-A${letters[Math.floor(i / 31) % 31]}${letters[i % 31]}A`, i.toString(16).padStart(64, '0'));
  await f.operator({ action: 'entry', month: MONTH, kind: 'income', amount: 450 * 100, source: 'noah', reference: 'n-11' });
  assert.equal((await f.close(MONTH, { dividend: 10_000 })).status, 200);
  f.goto(PORT_DAY); f.sql.exec(AKIRA_SQL.replaceAll('--> statement-breakpoint', ''));
  const run = async (action) => (await f.operator({ action, month: MONTH })).body.claimed.length;
  assert.deepEqual([await run('claim'), await run('claim')], [100, 100]);
  const lines = createNoahAkiraLines(createNoahAkiraStore({ db: f.db, now: f.deps.now, rules: parseAkiraRules(JSON.stringify({ creditOpen: true })), realm: 'live' }), { db: f.db, now: f.deps.now, teikibin: { planDeductionFor: f.store.planDeductionFor, markPaid: f.store.markPaid, claimedCodes: f.store.claimedCodes } });
  const credited = [];
  for (let i = 0; i < 4; i += 1) credited.push((await lines.creditTeikibin(MONTH, REVIEWER)).credited);
  assert.deepEqual(credited, [100, 100, 50, 0]);
  assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM noah_teikibin_lines WHERE payout_state='pending'").get().n, 200, '銀行で送る予定の人だけが残る');
});

// ---------------------------------------------------------------------------
// 終わり方・途中の失敗・戻ってきた振込
// ---------------------------------------------------------------------------

void test('a claim ends once: by its mark or by its operator, never both, and a half-written mark leaves the claim alive', async (t) => {
  const l = await ledger(t);
  await l.claim(REVIEWER);
  // 印の batch が途中で止まった: 印も行も予定も、元のまま。
  for (const at of [0, 1, 2]) {
    l.f.hooks.failBatch = (_batch, index) => index === at;
    assert.equal((await l.paid(REVIEWER, 'alice', 'gmo-0001')).status, 503);
    l.f.hooks.failBatch = null;
    assert.deepEqual([{ ...l.state('alice') }, l.claims()[0].reason, l.f.sql.prepare('SELECT COUNT(*) AS n FROM noah_teikibin_sent_marks').get().n], [{ state: 'pending', ref: null }, null, 0]);
  }
  // 印と取り消しが同時: 印は付き、終わりは 1 つ。
  const [mark, end] = await Promise.all([l.paid(REVIEWER, 'alice', 'gmo-0001'), l.unclaim(REVIEWER, 'alice')]);
  assert.deepEqual([mark.status, end.status, l.state('alice').state], [200, 200, 'paid']);
  assert.equal(l.claims().filter((row) => row.name === 'alice' && row.reason).length, 1);
  // 印の後の取り消しと、2 回目の取り消しは、何も変えない。
  const late = await l.unclaim(REVIEWER, 'alice');
  assert.deepEqual([late.body.ended, late.body.message], [false, 'この人は、もう振込済みです。予定は変えていません。']);
  const twice = await Promise.all([l.unclaim(REVIEWER, 'bob'), l.unclaim(REVIEWER, 'bob')]);
  assert.equal(twice.filter((reply) => reply.body.ended).length, 1);
  // 別の運営の予定の人への印も、済んだ振込の記録なので受ける。予定は終わり、置いた運営の表から消える。
  assert.equal((await l.paid(OTHER, 'carol', 'gmo-0003')).status, 200);
  assert.deepEqual([l.claims().find((row) => row.name === 'carol'), await l.rowsOf(REVIEWER)], [{ name: 'carol', attempt: 1, claimer: REVIEWER, reason: 'marked', ender: OTHER }, []]);
  assert.match((await l.paid(REVIEWER, 'carol', 'gmo-0009')).body.error, /2 重の振込です/u);
});

void test('a returned transfer can be claimed again: the second claim is a new row, and the balance is still kept out while it lives', async (t) => {
  const l = await ledger(t, ['alice']);
  await l.claim(REVIEWER); await l.paid(REVIEWER, 'alice', 'gmo-0001');
  const back = await l.ask(REVIEWER, { action: 'returned', month: MONTH, code: l.codes.alice, payoutRef: 'gmo-0001', returnRef: 'back-0001' });
  assert.equal(back.body.changed, true);
  assert.deepEqual((await l.table(REVIEWER)).claims, { mine: 0, others: 0, free: 1, list: [] }, '戻った人は、だれの予定でもない');
  await l.claim(OTHER);
  assert.deepEqual(await l.credit(), { month: MONTH, credited: 0, claimed: 1 });
  assert.equal((await l.paid(OTHER, 'alice', 'gmo-0002')).status, 200);
  assert.deepEqual(l.claims().map((row) => [row.attempt, row.claimer, row.reason]), [[1, REVIEWER, 'marked'], [2, OTHER, 'marked']]);
});

void test('a person being sent cannot be put on hold; ending the claim makes it possible again', async (t) => {
  const l = await ledger(t, ['alice']), hold = () => l.ask(REVIEWER, { action: 'hold', month: MONTH, code: l.codes.alice });
  await l.claim(REVIEWER);
  const refused = await hold();
  assert.equal(refused.status, 409);
  assert.match(refused.body.error, /送る予定がある人は、保留にできません/u);
  assert.equal((await l.paid(REVIEWER, 'alice', 'gmo-0001')).status, 200, '保留で止まらないので、印は付けられる');
  const m = await ledger(t, ['alice']);
  await m.claim(REVIEWER); await m.unclaim(REVIEWER, 'alice');
  assert.equal((await m.ask(REVIEWER, { action: 'hold', month: MONTH, code: m.codes.alice })).status, 200);
});

void test('random play: two operators, returns, crashes before the mark and credits in between never move the same money twice', async (t) => {
  let seed = 20261227; const random = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return (seed >>> 8) % n; };
  let sends = 0, credits = 0, returns = 0;
  for (let round = 0; round < 25; round += 1) {
    const names = ['a', 'b', 'c', 'd'], l = await ledger(t, names), bank = new Map(names.map((name) => [name, []]));
    let ref = 0;
    // 取り込みが 2 つ重なった時は、帳簿の守り（AKIRA_MOVE_ENTRY）が、後の 1 つを止める事がある（前からの動き）。残りは次の回が続ける。
    const credit = () => l.credit().then((result) => { credits += result.credited; }, (error) => { assert.match(String(error), /AKIRA_MOVE_ENTRY/u); });
    for (let step = 0; step < 60; step += 1) {
      const who = [REVIEWER, OTHER][random(2)], name = names[random(4)], sent = bank.get(name);
      const mine = sent.find((item) => item.who === who && !item.marked), todo = [];
      // 運営の決まり: 送るのは、自分の表に出ている人だけ。1 つの予定で 1 回。送った後は、予定を取り消さない。
      switch (random(7)) {
        case 0: todo.push(l.claim(who, [name])); break;
        case 1: todo.push(l.claim(who)); break;
        case 2: if (!mine && (await l.rowsOf(who)).includes(name)) { sent.push({ who, ref: `gmo-${String(round)}-${String(ref += 1)}`, marked: false, back: false }); sends += 1; } break;
        case 3: if (mine) { assert.equal((await l.paid(who, name, mine.ref)).status, 200, '送った人の印は、必ず付く'); mine.marked = true; } break;
        case 4: if (!mine) todo.push(l.unclaim(who, name)); break;
        case 5: if (random(12) === 0) todo.push(credit()); break;
        default: { const done = sent.find((item) => item.marked && !item.back); if (done) { const reply = await l.ask(who, { action: 'returned', month: MONTH, code: l.codes[name], payoutRef: done.ref, returnRef: `back-${done.ref}` }); assert.equal(reply.body.changed, true); done.back = true; returns += 1; } }
      }
      if (random(40) === 0) todo.push(credit(), l.claim(OTHER, [names[random(4)]]));
      await Promise.all(todo);
      const balances = l.balances();
      for (const person of names) {
        const out = bank.get(person).filter((item) => !item.back).length + (balances[`person:${person}`] ?? 0) / 2000;
        assert.ok(out <= 1, `${String(round)}-${String(step)} ${person}: ${String(out)} 回`);
      }
      const live = l.claims().filter((row) => !row.reason);
      assert.equal(new Set(live.map((row) => row.name)).size, live.length, '生きた予定は、1 人に 1 つ');
      for (const row of live) assert.equal(l.state(row.name).state, 'pending', '生きた予定がある人は、いつも振込待ち');
    }
  }
  assert.ok(sends > 20 && credits > 20 && returns > 3, `${String(sends)} ${String(credits)} ${String(returns)}: どの道も通っている`);
});

// ---------------------------------------------------------------------------
// 試験用の帳簿
// ---------------------------------------------------------------------------

void test('a credit into the test ledger reads the real lines but never changes them; the live ledger still pays everyone once', async (t) => {
  const l = await ledger(t), lines = () => JSON.stringify(l.f.sql.prepare('SELECT * FROM noah_teikibin_lines ORDER BY person_id').all()), before = lines();
  let marked = 0;
  assert.deepEqual(await l.credit('test', { markPaid: async () => { marked += 1; } }), { month: MONTH, credited: 3 });
  assert.deepEqual(await l.credit('test'), { month: MONTH, credited: 0 }, '同じ人を 2 回入れない');
  assert.equal(marked, 0);
  assert.equal(lines(), before, '本物の定期便の行は、1 文字も変わらない');
  assert.equal((await l.table(REVIEWER)).left.count, 3, '送る人の表から消えない');
  assert.deepEqual(l.balances('live'), {});
  assert.deepEqual(await l.credit('live'), { month: MONTH, credited: 3 });
  assert.equal(l.balances('live')['person:alice'], 2000);
  assert.equal(l.balances('test')['person:alice'], 2000);
  // 本物で払い済みになった行は、試験用の帳簿が入れ直さない。
  assert.deepEqual(await l.credit('test'), { month: MONTH, credited: 0 });
  // 本物が先に入れた月を、後から試験用で取り込んでも、払い済みの行には触らない。
  const m = await ledger(t);
  await m.claim(REVIEWER, ['carol']);
  assert.deepEqual(await m.credit('live'), { month: MONTH, credited: 2, claimed: 1 });
  assert.deepEqual(await m.credit('test'), { month: MONTH, credited: 1 });
  assert.deepEqual(Object.keys(m.balances('test')), ['person:carol']);
  assert.equal(m.state('carol').state, 'pending');
});

// ---------------------------------------------------------------------------
// 運営の画面（本物の入口につないで動かす）
// ---------------------------------------------------------------------------

void test('operator screen: claim first, then the rows appear; a refusal shows its reason; ending a claim removes the row', async (t) => {
  const l = await ledger(t, ['alice', 'bob']);
  await l.claim(OTHER, ['bob']);
  const ui = screen({ modules: { '@/lib/owner-intent': ownerIntent }, fetch: async ({ url, method, body }) => l.ask(REVIEWER, method === 'POST' ? body : null, url.slice('/api/noah/teikibin'.length)) });
  const page = ui.mount('components/noah-teikibin-operator.tsx', {});
  await page.flush();
  const rows = () => page.find('form').filter((node) => (node.props['aria-label'] ?? '').endsWith('に「送った」の印を付ける')).map((node) => node.props['aria-label'].slice(0, 9));
  const button = (label) => page.find('button').find((node) => node.props.children === label || node.props['aria-label'] === label);
  const press = async (label) => { button(label).props.onClick(); await page.flush(); };
  const pick = async (code) => { page.find('form').find((node) => node.props['aria-label'] === '選んだ人を、送る予定にする').props.onSubmit({ preventDefault() {}, currentTarget: { values: { code }, reset() {} } }); await page.flush(); };
  assert.deepEqual(rows(), []);
  assert.match(page.text(), /あなたの送る予定 0 人・別の運営が送っています 1 人・まだ予定の無い人 1 人/u);
  await pick(l.codes.bob);
  assert.ok(page.text().includes(`${l.codes.bob}: 別の運営が送っています。`));
  await press('次の 100 人までを、送る予定にする');
  assert.deepEqual(rows(), [l.codes.alice]);
  assert.match(page.text(), /1 人を、あなたの送る予定にしました。/u);
  await press(`${l.codes.alice} の送る予定を終わらせる`);
  assert.deepEqual(rows(), []);
  assert.match(page.text(), /送る予定を終わらせました。/u);
  assert.equal(button(`${l.codes.bob} の送る予定を終わらせる`), undefined, '別の運営の予定は、押せない');
  for (const call of ui.calls.filter((item) => item.method === 'POST')) assert.equal(call.url, '/api/noah/teikibin');
});

void test('a claim that refused the credit and ended right after is skipped, not reported as an amount error; a mark or a hold in between skips that person only', async (t) => {
  const l = await ledger(t, ['a', 'b', 'c', 'd']), real = { ...l.f.db }, order = Object.keys(l.codes).sort((x, y) => ascending(l.codes[x], l.codes[y]));
  const markPaid = async (actor, month, code, ref) => {
    if (code === l.codes[order[0]]) {
      await l.claim(OTHER, [order[0]]);
      // 印の batch が断られた直後に、予定が取り消される。
      l.f.db.batch = async (statements) => { const done = await real.batch(statements); Object.assign(l.f.db, real); await l.unclaim(OTHER, order[0]); return done; };
    }
    if (code === l.codes[order[1]]) assert.equal((await l.paid(OTHER, order[1], 'gmo-0001')).status, 200);
    if (code === l.codes[order[2]]) assert.equal((await l.ask(OTHER, { action: 'hold', month: MONTH, code })).status, 200);
    return l.f.store.markPaid(actor, month, code, ref);
  };
  assert.deepEqual(await l.credit('live', { markPaid }), { month: MONTH, credited: 1, claimed: 1, changed: 2 });
  assert.deepEqual(Object.keys(l.balances()), [`person:${order[3]}`]);
  assert.deepEqual(await l.credit(), { month: MONTH, credited: 1 }, '取り消された人は、次の回に入る。銀行の印と保留の人は入らない');
  // 額の余地が無い時は、今までどおり、止めて知らせる。
  const m = await ledger(t, ['a']);
  m.f.sql.exec("UPDATE noah_teikibin_months SET pool_minor=0");
  await assert.rejects(m.credit(), /配ると決まった額を超えます/u);
});

void test('the bank CSV of the test ledger says so in its name and on every row; the live one keeps its shape', async (t) => {
  for (const realm of ['test', 'live']) {
    const l = await ledger(t, ['alice', 'bob'], { each: 10_000 }), rules = parseAkiraRules(JSON.stringify({ creditOpen: true, payoutOpen: true }));
    await l.credit(realm);
    const store = createNoahAkiraStore({ db: l.f.db, now: l.f.deps.now, rules, realm, portDaySeed: l.f.deps.portDaySeed });
    const payout = createNoahAkiraPayout(store, { db: l.f.db, now: l.f.deps.now, stripe: null });
    for (const name of ['alice', 'bob']) { await payout.setManual(name, true); await store.agreePayout(name, 'akira-payout-1'); }
    l.f.goto(Date.UTC(2027, 0, 22, 3));
    await payout.payoutRun('2026-12', { actor: REVIEWER, after: '' });
    const api = createNoahAkiraApi({ ...l.f.deps, rules, flags: { open: true, realm, merchant: null }, stripe: null, authenticate: async () => REVIEWER, reviewers: [REVIEWER] });
    const response = await api(new Request('https://noah.test/api/noah/akira?export=2026-12')), text = await response.text(), rows = text.trim().split('\n');
    assert.equal(rows.length, 3, realm);
    if (realm === 'test') {
      assert.match(response.headers.get('content-disposition'), /TEST-ONLY/u);
      for (const row of rows.slice(1)) assert.match(row, /^TEST ONLY - DO NOT PAY（試験用。振り込まない）,/u);
      const shut = createNoahAkiraApi({ ...l.f.deps, rules, flags: { open: false, realm, merchant: null }, stripe: null, authenticate: async () => REVIEWER, reviewers: [REVIEWER] });
      assert.match((await shut(new Request('https://noah.test/api/noah/akira?export=2026-12'))).headers.get('content-disposition'), /TEST-ONLY/u, '設定が閉じていても、file の名前には出る');
      assert.equal((await l.claim(REVIEWER)).body.claimed.length, 2, '本物の定期便の行は、送る人の表に残っている');
      assert.doesNotMatch((await l.csv(REVIEWER)).body, /TEST ONLY/u);
    } else {
      assert.equal(response.headers.get('content-disposition'), null);
      assert.equal(rows[0], 'payout_id,owner_ref,net_minor');
      assert.doesNotMatch(text, /TEST|試験用/u);
      assert.equal((await l.claim(REVIEWER)).body.claimed.length, 0, '残高へ入れた人は、定期便の CSV に出ない');
    }
  }
});
