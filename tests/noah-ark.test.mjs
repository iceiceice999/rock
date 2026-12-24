// こどもの Ark と年輪（作業票 286）。年の数え方・年輪・人数・登録と消す・定期便の締めへのつなぎを確かめる。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  NOAH_ARK_LIMITS,
  noahArkAge,
  noahArkBirthMonth,
  noahArkCounted,
  noahArkHeadcount,
  noahArkIsMinor,
  noahArkLabel,
  noahArkRingsDue,
} from '../lib/noah-ark.ts';
import { createNoahArkApi } from '../lib/noah-ark-api.ts';
import { teikibinClose } from '../lib/noah-teikibin.ts';
import { ownerScopeFor, OWNER_SCOPE_HEADER } from '../lib/owner-intent.ts';
import { TEIKIBIN_MIGRATIONS, teikibinFixture } from './fixtures/noah/teikibin.mjs';

const ARK_MIGRATIONS = [...TEIKIBIN_MIGRATIONS, '0084_noah_ark_children.sql'];
/** 日本時間のその日の 12:00。 */
const jst = (year, month, day) => Date.UTC(year, month - 1, day, 3);
const DAY = 24 * 60 * 60 * 1000;
const child = (values) => ({ id: 'c', birthMonth: '2015-04', registeredAt: jst(2026, 9, 1), state: 'active', ...values });

void test('age counts up in the birth month, and a child stops being a minor in the eighteenth birth month', () => {
  assert.equal(noahArkAge('2020-05', '2026-04'), 5);
  assert.equal(noahArkAge('2020-05', '2026-05'), 6);
  assert.equal(noahArkAge('2008-12', jst(2026, 11, 30)), 17);
  assert.equal(noahArkIsMinor('2008-12', '2026-11'), true);
  assert.equal(noahArkIsMinor('2008-12', '2026-12'), false);
  // 月の境目は日本時間（12 月 1 日 0 時 JST は、UTC では 11 月 30 日 15 時）。
  assert.equal(noahArkIsMinor('2008-12', Date.UTC(2026, 10, 30, 15)), false);
  assert.equal(noahArkIsMinor('2008-12', Date.UTC(2026, 10, 30, 14, 59)), true);
});

void test('rings: one a month from the registered month, never twice, and they stop before the eighteenth birth month', () => {
  assert.deepEqual(noahArkRingsDue(jst(2026, 10, 15), '2010-01', jst(2026, 12, 5)), ['2026-10', '2026-11', '2026-12']);
  assert.deepEqual(noahArkRingsDue(jst(2026, 12, 5), '2010-01', jst(2026, 12, 31)), ['2026-12']);
  // 2008-12 生まれは 2026-12 に卒業。年輪は 2026-11 まで。
  assert.deepEqual(noahArkRingsDue(jst(2026, 9, 20), '2008-12', jst(2027, 3, 1)), ['2026-09', '2026-10', '2026-11']);
  const due = noahArkRingsDue(jst(2026, 1, 1), '2026-01', jst(2043, 12, 31));
  assert.equal(due.length, 18 * 12);
  assert.equal(new Set(due).size, due.length);
});

void test('headcount: the parent alone, two children, graduated or new children are not counted, and at most six children', () => {
  assert.equal(noahArkHeadcount([], '2026-11'), 1);
  assert.equal(noahArkHeadcount([child({ id: 'a' }), child({ id: 'b' })], '2026-11'), 3);
  // 登録から締めの月の終わり（2026-12-01 0 時 JST）まで 30 日より短い子は、その締めでは数えない。次の月からは数える。
  const late = child({ registeredAt: Date.UTC(2026, 9, 31, 15) + 1 });
  assert.equal(noahArkCounted(late, '2026-11'), false);
  assert.equal(noahArkCounted(late, '2026-12'), true);
  assert.equal(noahArkCounted(child({ registeredAt: Date.UTC(2026, 9, 31, 15) }), '2026-11'), true);
  // 18 歳の誕生月の締めからは数えない。消した子も数えない。
  assert.equal(noahArkCounted(child({ birthMonth: '2008-11' }), '2026-10'), true);
  assert.equal(noahArkCounted(child({ birthMonth: '2008-11' }), '2026-11'), false);
  assert.equal(noahArkCounted(child({ state: 'removed', birthMonth: null }), '2026-11'), false);
  const many = Array.from({ length: 9 }, (_, index) => child({ id: `c${index}` }));
  assert.equal(noahArkHeadcount(many, '2026-11'), 1 + NOAH_ARK_LIMITS.children);
});

void test('input: a label of 1-20 characters without control characters, and a birth month that is neither future nor eighteen years ago', () => {
  const now = jst(2026, 12, 5);
  assert.equal(noahArkLabel('  ちいさな星  '), 'ちいさな星');
  assert.equal(noahArkLabel('あ'.repeat(20)), 'あ'.repeat(20));
  assert.throws(() => noahArkLabel('あ'.repeat(21)), /1〜20 字/);
  assert.throws(() => noahArkLabel('   '), /1〜20 字/);
  assert.throws(() => noahArkLabel('a\nb'), /1〜20 字/);
  assert.throws(() => noahArkLabel(42), /1〜20 字/);
  assert.equal(noahArkBirthMonth('2026-12', now), '2026-12');
  assert.equal(noahArkBirthMonth('2009-01', now), '2009-01');
  assert.throws(() => noahArkBirthMonth('2027-01', now), /生まれた年と月/);
  assert.throws(() => noahArkBirthMonth('2008-12', now), /18 歳/);
  assert.throws(() => noahArkBirthMonth('2026-13', now), /生まれた年と月/);
  assert.throws(() => noahArkBirthMonth('2026-1', now), /生まれた年と月/);
});

/** Ark の入口を、定期便の試験の台と同じ DB で動かす。esim は eSIM の利用権がある人。 */
function arkApi(f, { esim = new Set(['parent-a', 'parent-b']), open = true } = {}) {
  const api = createNoahArkApi({
    db: open ? f.db : null,
    now: () => f.deps.now(),
    open,
    authenticate: async (request) => {
      const user = request.headers.get('x-test-user');
      if (!user) throw Error('UNAUTHORIZED');
      return user;
    },
    hasEsim: async (owner) => esim.has(owner),
  });
  return async function call(who, method, body, headers = {}) {
    const base = { origin: 'https://noah.test', 'content-type': 'application/json' };
    if (who) {
      base['x-test-user'] = who;
      base[OWNER_SCOPE_HEADER] = await ownerScopeFor(who);
    }
    const init = { method, headers: { ...base, ...headers } };
    if (method !== 'GET' && body !== undefined) init.body = JSON.stringify(body);
    const response = await api(new Request('https://noah.test/api/noah/ark', init));
    return { status: response.status, body: await response.json() };
  };
}
let requests = 0;
const requestId = () => `00000000-0000-4000-8000-${String(++requests).padStart(12, '0')}`;
const add = (call, who, label, birthMonth, id = requestId()) => call(who, 'POST', { action: 'child.add', label, birthMonth, requestId: id });

void test('closed switch: GET says only open false, POST is 404, and the database is not touched', async (t) => {
  const f = teikibinFixture(t, { migrations: ARK_MIGRATIONS });
  const call = arkApi(f, { open: false });
  assert.deepEqual(await call('parent-a', 'GET'), { status: 200, body: { open: false } });
  assert.equal((await add(call, 'parent-a', 'ほし', '2020-01')).status, 404);
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_ark_children').get().n, 0);
});

void test('a parent with eSIM registers children, rings are added once a month when the screen opens, and a seventh child is refused', async (t) => {
  const f = teikibinFixture(t, { migrations: ARK_MIGRATIONS, now: jst(2026, 9, 10) });
  const call = arkApi(f);
  assert.equal((await add(call, 'no-esim', 'ほし', '2020-01')).status, 403);
  assert.equal((await call(null, 'GET')).body.signedIn, false);
  assert.equal((await call('parent-a', 'POST', { action: 'child.add', label: 'ほし', birthMonth: '2020-01', requestId: requestId() }, { origin: 'https://evil.test' })).status, 403);
  assert.equal((await call('parent-a', 'POST', { action: 'child.add', label: 'ほし', birthMonth: '2020-01', requestId: requestId() }, { [OWNER_SCOPE_HEADER]: 'owner-v1:x' })).status, 409);
  assert.equal((await add(call, 'parent-a', 'ほし', '2027-01')).status, 400);

  const same = requestId();
  const first = await add(call, 'parent-a', 'ほし', '2020-01', same);
  assert.equal(first.status, 200);
  assert.equal(first.body.added, true);
  // 同じ登録の送り直しは、2 人目にならない。
  const again = await add(call, 'parent-a', 'ほし', '2020-01', same);
  assert.equal(again.body.added, false);
  assert.equal(again.body.children.length, 1);
  await add(call, 'parent-a', 'つき', '2023-06');
  let view = (await call('parent-a', 'GET')).body;
  assert.equal(view.ark, 1);
  assert.deepEqual(view.children.map((item) => [item.label, item.rings, item.age]), [['ほし', 1, 6], ['つき', 1, 3]]);
  // 開くのを何回しても、同じ月の年輪は 1 つ。
  await call('parent-a', 'GET');
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_ark_rings').get().n, 2);
  // 3 か月開かなくても、開いた時に足りない月をまとめて足す。
  f.advance(90 * DAY);
  view = (await call('parent-a', 'GET')).body;
  assert.deepEqual(view.children.map((item) => item.rings), [4, 4]);

  // 6 人まで。同時に 2 つ来ても、7 人目は入らない。
  await add(call, 'parent-a', 'そら', '2021-01');
  await add(call, 'parent-a', 'うみ', '2021-02');
  await add(call, 'parent-a', 'もり', '2021-03');
  const [x, y] = await Promise.all([add(call, 'parent-a', 'かぜ', '2021-04'), add(call, 'parent-a', 'あめ', '2021-05')]);
  assert.deepEqual([x.status, y.status].sort((a, b) => a - b), [200, 409]);
  assert.match((x.status === 409 ? x : y).body.error, /6 人まで/);
  view = (await call('parent-a', 'GET')).body;
  assert.equal(view.children.length, 6);
  assert.equal(view.canRegister, false);
  // ほかの親の数には、入らない。
  assert.equal((await add(call, 'parent-b', 'ほし', '2020-01')).status, 200);
});

void test('removing erases the label and birth month, keeps only the ring count, and re-registering does not carry rings over', async (t) => {
  const f = teikibinFixture(t, { migrations: ARK_MIGRATIONS, now: jst(2026, 9, 10) });
  const call = arkApi(f);
  const { body } = await add(call, 'parent-a', 'ほし', '2020-01');
  const id = body.children[0].id;
  f.advance(62 * DAY);
  assert.equal((await call('parent-a', 'GET')).body.children[0].rings, 3);
  // ほかの人は、消せない。
  assert.equal((await call('parent-b', 'POST', { action: 'child.remove', childId: id })).body.removed, false);
  const removed = await call('parent-a', 'POST', { action: 'child.remove', childId: id });
  assert.equal(removed.body.removed, true);
  assert.deepEqual(removed.body.children, []);
  const row = f.sql.prepare('SELECT * FROM noah_ark_children WHERE id=?').get(id);
  assert.deepEqual([row.parent_owner_id, row.label, row.birth_month, row.state], [null, null, null, 'removed']);
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_ark_rings WHERE child_id=?').get(id).n, 3);
  // 2 回目は、何も変えない。
  assert.equal((await call('parent-a', 'POST', { action: 'child.remove', childId: id })).body.removed, false);
  // 入れ直しても、年輪は新しく 1 から。
  const back = await add(call, 'parent-a', 'ほし', '2020-01');
  assert.notEqual(back.body.children[0].id, id);
  assert.equal(back.body.children[0].rings, 1);
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_ark_rings').get().n, 4);
});

void test('graduation: in the eighteenth birth month the child graduates, rings stop, and the ring count stays', async (t) => {
  const f = teikibinFixture(t, { migrations: ARK_MIGRATIONS, now: jst(2026, 9, 10) });
  const call = arkApi(f);
  await add(call, 'parent-a', 'ほし', '2008-12');
  f.advance(100 * DAY); // 2026-12-19
  const view = (await call('parent-a', 'GET')).body;
  assert.deepEqual(view.children.map((item) => [item.graduated, item.rings, item.age]), [[true, 3, 18]]);
  f.advance(60 * DAY);
  assert.equal((await call('parent-a', 'GET')).body.children[0].rings, 3);
  // 卒業した子は、6 人の数に入らない。
  assert.equal(view.canRegister, true);
});

void test('regular delivery with the switch closed: children in the table change nothing, and the digest equals a ledger without the Ark tables', async (t) => {
  async function run(options, withChildren) {
    const f = teikibinFixture(t, { ...options, now: jst(2026, 9, 10) });
    await f.member('parent-a');
    await f.member('parent-b', '0001-parent-b-7654321');
    if (withChildren) {
      const call = arkApi(f);
      await add(call, 'parent-a', 'ほし', '2020-01');
      await add(call, 'parent-a', 'つき', '2021-01');
    }
    f.advance(86 * DAY); // 2026-12-05
    await f.operator({ action: 'entry', month: '2026-11', kind: 'income', amount: 40_000, source: 'coconala', reference: 'order-1' });
    const preview = await f.call('operator-1', 'GET', '?preview=2026-11&form=cash&reserve=0&dividend=10000');
    const closed = await f.close('2026-11', { dividend: 10_000 });
    const lines = f.sql.prepare('SELECT dividend_minor FROM noah_teikibin_lines WHERE month=? ORDER BY person_id').all('2026-11').map((row) => row.dividend_minor);
    const month = f.sql.prepare('SELECT people, settlement FROM noah_teikibin_months WHERE month=?').get('2026-11');
    return { preview: preview.body, closed: closed.status, lines, month };
  }
  const plain = await run({}, false);
  const off = await run({ migrations: ARK_MIGRATIONS }, true);
  assert.equal(plain.closed, 200);
  assert.equal(off.preview.digest, plain.preview.digest);
  assert.equal(off.preview.arkChildren, undefined);
  assert.deepEqual(off.lines, [20_000, 20_000]);
  assert.deepEqual(off.lines, plain.lines);
  assert.equal(off.month.settlement, plain.month.settlement);
  assert.equal(off.month.people, 2);
});

void test('regular delivery with the switch open: each counted child is one share, the children\'s share goes to the parent, and the totals match the pool', async (t) => {
  const f = teikibinFixture(t, { migrations: ARK_MIGRATIONS, arkChildren: true, now: jst(2026, 9, 10) });
  const call = arkApi(f);
  await f.member('parent-a');
  await f.member('parent-b', '0001-parent-b-7654321');
  await add(call, 'parent-a', 'ほし', '2020-01');
  await add(call, 'parent-a', 'つき', '2021-01');
  // 2026-11-20 に登録した子は、11 月の締めでは数えない（月の終わりまで 30 日より短い）。
  f.advance(71 * DAY);
  await add(call, 'parent-a', 'そら', '2024-01');
  // 登録していない親（eSIM が無い）の子は、居ない。
  f.advance(15 * DAY); // 2026-12-05
  await f.operator({ action: 'entry', month: '2026-11', kind: 'income', amount: 40_003, source: 'coconala', reference: 'order-1' });
  const preview = await f.call('operator-1', 'GET', '?preview=2026-11&form=cash&reserve=0&dividend=10000');
  assert.equal(preview.body.arkChildren, 2);
  assert.equal(preview.body.people, 2);
  assert.equal((await f.close('2026-11', { dividend: 10_000 })).status, 200);
  const rows = f.sql.prepare('SELECT p.owner_id, l.dividend_minor, l.cash_minor FROM noah_teikibin_lines l JOIN noah_teikibin_people p ON p.id=l.person_id WHERE l.month=? ORDER BY p.owner_id').all('2026-11');
  // 40,003 を 4 人分で: 10,000 ずつ。端数 3 円は、だれにも寄せず、次の月へ回す（2026-12-25、R-noah-distribution-01）。親 a は 3 人分。
  assert.equal(rows.reduce((sum, row) => sum + row.dividend_minor, 0), 40_000);
  assert.equal(rows.reduce((sum, row) => sum + row.cash_minor, 0), 40_000);
  const a = rows.find((row) => row.owner_id === 'parent-a');
  const b = rows.find((row) => row.owner_id === 'parent-b');
  assert.ok(a.dividend_minor === 30_000, String(a.dividend_minor));
  assert.ok(b.dividend_minor === 10_000, String(b.dividend_minor));
  const month = f.sql.prepare('SELECT people, settlement FROM noah_teikibin_months WHERE month=?').get('2026-11');
  assert.equal(month.people, 2);
  const settlement = JSON.parse(month.settlement);
  // 親の分と、こども ○ 人の分を、分けて残す。
  assert.equal(settlement.ark.length, 1);
  const [, children, arkMinor] = settlement.ark[0];
  assert.equal(children, 2);
  assert.ok(arkMinor >= 20_000 && arkMinor <= 20_002);
  assert.equal(settlement.settlement.dividendPoolMinor, 40_003);
  assert.equal(settlement.settlement.carryOutMinor, 3);
  // 同じ締めを 2 回送っても、1 回だけ効く。
  assert.equal((await f.close('2026-11', { dividend: 10_000 })).status, 409);
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_teikibin_lines WHERE month=?').get('2026-11').n, 2);
});

void test('close math refuses more than six children per parent and ignores children of people who do not receive', () => {
  const base = { month: '2026-11', form: 'cash', reserveBps: 0, dividendBps: 10_000, planPriceMinor: null, contributions: [], sums: { income: 700, refund: 0, platform_fee: 0, direct_cost: 0, creator_share: 0 } };
  const P1 = '00000000-0000-4000-8000-0000000000a1';
  assert.throws(() => teikibinClose({ ...base, people: [{ id: P1, planOptIn: false }], arkChildren: [{ personId: P1, count: 7 }] }), /こどもの数/);
  const result = teikibinClose({ ...base, people: [{ id: P1, planOptIn: false }], arkChildren: [{ personId: P1, count: 6 }, { personId: 'someone-else', count: 3 }] });
  assert.deepEqual(result.lines.map((line) => [line.dividendMinor, line.arkChildren, line.arkMinor]), [[700, 6, 600]]);
  // 切り替えが閉の時（arkChildren が無い）は、行に Ark の項目が付かない。
  const off = teikibinClose({ ...base, people: [{ id: P1, planOptIn: false }] });
  assert.deepEqual(Object.keys(off.lines[0]).includes('arkChildren'), false);
});

void test('the Ark code never writes the label to a log', () => {
  for (const file of ['lib/noah-ark.ts', 'lib/noah-ark-store.ts', 'lib/noah-ark-api.ts', 'lib/noah-ark-server.ts']) {
    assert.doesNotMatch(readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'), /console\./, file);
  }
});
