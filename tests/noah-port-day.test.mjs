// 寄港日の計算と知らせ（docs/noah/pass-cabin-ark-20261213.md の 5.1。決まり R-noah-port-day-02）。
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import {
  createNoahPortDay as createPortDay, NOAH_PORT_DAY_FIRST, NOAH_PORT_DAY_LAST, noahPortDayLatestOpen, noahPortDayOfDigest,
} from '../lib/noah-port-day.ts';
import {
  createNoahPortDayNotifier, NOAH_PORT_DAY_NOTIFY_BATCH, NOAH_PORT_DAY_NOTIFY_BUDGET_MS, NOAH_PORT_DAY_NOTIFY_GAP_MS, noahPortDaySource,
} from '../lib/noah-port-day-notify.ts';
import { createNoahPush } from '../lib/noah-push.ts';
import { noahFullMoonAfter } from '../lib/noah-moon-period.ts';
import { automationStore } from '../lib/noah-automation-store.ts';
import { akiraFixture } from './fixtures/noah/akira.mjs';
import { PORT_DAY_SEED, PORT_DAY_SQL } from './fixtures/noah/port-day.mjs';

const HOUR = 3_600_000;
/** 控えの表だけの DB。table が偽なら、表が無い（migration の前の）DB。 */
function portDb(table = true) {
  const sql = new DatabaseSync(':memory:');
  if (table) sql.exec(PORT_DAY_SQL);
  const wrap = (query, args = []) => ({
    bind: (...values) => wrap(query, values),
    async first() { return sql.prepare(query).get(...args) ?? null; },
    async run() { return { meta: { changes: Number(sql.prepare(query).run(...args).changes) } }; },
  });
  return { sql, prepare: (query) => wrap(query) };
}
const createNoahPortDay = (seed, db = portDb()) => createPortDay({ seed, db });
const DAY = 24 * HOUR;
const monthName = (year, index) => new Date(Date.UTC(year, index, 1)).toISOString().slice(0, 7);
/** その月（UTC）の寄港日の、日の数。 */
const dayIn = async (port, year, index) => {
  const day = await port.next(Date.UTC(year, index, 1));
  assert.equal(new Date(day.opensAt).toISOString().slice(0, 7), monthName(year, index));
  return new Date(day.opensAt).getUTCDate();
};
const yearOf = (seed, from = 0) => Promise.all(Array.from({ length: 12 }, (_, i) => dayIn(createNoahPortDay(seed), 2027, from + i)));

void test('同じ種と月なら、いつ・どの口で計算しても同じ日。決まった式（HMAC-SHA-256）の通り', async () => {
  assert.deepEqual(await yearOf(PORT_DAY_SEED), await yearOf(PORT_DAY_SEED));
  for (let i = 0; i < 24; i++) {
    const month = monthName(2027, i);
    const digest = createHmac('sha256', PORT_DAY_SEED).update(`noah-port-day|${month}`).digest();
    // この種の 24 か月には、使わない端の値（先頭の 4 バイトが 4,294,967,292 以上）が無い。
    assert.ok(digest.readUInt32BE(0) < 4_294_967_292);
    assert.equal(await dayIn(createNoahPortDay(PORT_DAY_SEED), 2027, i), 5 + (digest.readUInt32BE(0) % 21), month);
  }
});

void test('種が違えば、1 年の日の並びが変わる', async () => {
  const years = new Set();
  for (let i = 0; i < 50; i++) years.add((await yearOf(`${PORT_DAY_SEED}-${i}`)).join());
  assert.equal(years.size, 50);
});

void test('12 か月続けて、同じ日・決まった差・満月の日、のどれでもない', async () => {
  for (let i = 0; i < 20; i++) {
    const seed = `${PORT_DAY_SEED}-${i}`;
    const days = await yearOf(seed);
    assert.ok(new Set(days).size >= 5, days.join());
    assert.ok(new Set(days.slice(1).map((day, n) => (day - days[n] + 21) % 21)).size >= 5, days.join());
    const moons = days.filter((day, n) => new Date(noahFullMoonAfter(Date.UTC(2027, n, 1))).getUTCDate() === day);
    assert.ok(moons.length <= 5, `満月と同じ日が ${moons.length} 回`);
  }
});

void test('日は 5 日から 25 日まで。どの日も、かたよりなく出る', async () => {
  const counts = new Map();
  const port = createNoahPortDay(PORT_DAY_SEED);
  const total = 21 * 200;
  for (let i = 0; i < total; i++) {
    const day = await port.next(Date.UTC(2000, i, 1));
    const date = new Date(day.opensAt).getUTCDate();
    counts.set(date, (counts.get(date) ?? 0) + 1);
  }
  assert.deepEqual([...counts.keys()].sort((a, b) => a - b), Array.from({ length: 21 }, (_, i) => NOAH_PORT_DAY_FIRST + i));
  assert.equal(NOAH_PORT_DAY_FIRST + 20, NOAH_PORT_DAY_LAST);
  // カイ二乗（自由度 20）。0.1% の境目は 45.3。種は決まっているので、結果は毎回同じ。
  const chi = [...counts.values()].reduce((sum, n) => sum + (n - 200) ** 2 / 200, 0);
  assert.ok(chi < 45.3, `chi ${chi}`);
  // 割り切れない端の値は使わず、次の 4 バイトを見る。全部が端の値でも、範囲の中の日になる。
  const digest = new Uint8Array(32).fill(255);
  digest.set([0, 0, 0, 3], 4);
  assert.equal(noahPortDayOfDigest(digest), 8);
  const edge = noahPortDayOfDigest(new Uint8Array(32).fill(255));
  assert.ok(edge >= 5 && edge <= 25);
});

void test('種が無い・短い・文字の種類が 8 未満の環境では、寄港日が来ない（満月や固定の日に戻らない）', async () => {
  for (const seed of [undefined, null, '', 'abcdefghijklmnopqrstuvwxyz01234', 'abcdefghijklmnopqrstuvwxyz01234\n', 'a'.repeat(64), 'abcdefg'.repeat(10), 12345678901234567890123456789012n]) {
    const port = createNoahPortDay(seed);
    assert.equal(port.seeded, false);
    assert.equal(await port.next(Date.UTC(2027, 0, 1)), null);
    assert.equal(await port.forMonth('2026-12', Date.UTC(2027, 0, 1)), null);
    for (let day = 0; day < 62; day++) {
      const at = Date.UTC(2027, 0, 1 + day);
      assert.equal(await port.isOpen(at), false);
      assert.deepEqual(await port.notice(at), { announced: false });
      assert.equal((await port.closedReason(at, '')).status, 503);
    }
  }
  assert.equal(createNoahPortDay('0123456789abcdef'.repeat(4)).seeded, true);
});

void test('寄港日の境目（UTC の 0 時から 48 時間）', async () => {
  const port = createNoahPortDay(PORT_DAY_SEED);
  const day = await port.next(Date.parse('2026-12-20T00:00Z'));
  assert.equal(new Date(day.opensAt).toISOString(), '2026-12-24T00:00:00.000Z');
  assert.equal(new Date(day.closesAt).toISOString(), '2026-12-26T00:00:00.000Z');
  await port.notice(day.opensAt - 72 * HOUR); // 毎分の合図が、72 時間前に知らせた。
  assert.equal(await port.isOpen(day.opensAt - 1), false);
  assert.equal(await port.isOpen(day.opensAt), true);
  assert.equal(await port.isOpen(day.closesAt - 1), true);
  assert.equal(await port.isOpen(day.closesAt), false);
  assert.deepEqual(await port.next(day.opensAt + HOUR), day);
  // 日本時間の月の変わり目（UTC では前の月の 15 時）でも、月は UTC で数える。年もまたぐ。
  for (const at of ['2026-12-31T14:59:59.999Z', '2026-12-31T15:00:00Z', '2026-12-31T23:59:59.999Z', '2027-01-01T00:00:00Z']) {
    assert.equal(new Date((await port.next(Date.parse(at))).opensAt).toISOString(), '2027-01-22T00:00:00.000Z', at);
  }
  await assert.rejects(port.next(Number.NaN), RangeError);
});

void test('月を締めた後の最初の寄港日と、いちばん遅い時の開く時刻', async () => {
  const port = createNoahPortDay(PORT_DAY_SEED);
  assert.equal(new Date((await port.forMonth('2026-11', Date.UTC(2026, 11, 1))).opensAt).toISOString().slice(0, 10), '2026-12-24');
  assert.equal(new Date((await port.forMonth('2026-12', Date.UTC(2026, 11, 1))).opensAt).toISOString().slice(0, 10), '2027-01-22');
  await assert.rejects(port.forMonth('2026-13', 0), RangeError);
  assert.equal(new Date(noahPortDayLatestOpen('2026-12')).toISOString(), '2027-01-25T00:00:00.000Z');
});

void test('72 時間前の 1 ミリ秒前までは、日を返さない。72 時間前から返す。閉じた後は、また返さない', async () => {
  const port = createNoahPortDay(PORT_DAY_SEED);
  const { opensAt, closesAt } = await port.forMonth('2026-12', Date.UTC(2027, 0, 1));
  const hidden = { announced: false }, shown = { announced: true, opensAt, closesAt };
  for (const [at, expected] of [
    [Date.UTC(2027, 0, 1), hidden], [opensAt - 72 * HOUR - 1, hidden], [opensAt - 72 * HOUR, shown], [opensAt, shown], [closesAt - 1, shown], [closesAt, hidden],
  ]) assert.deepEqual(await port.notice(at), expected, new Date(at).toISOString());
  assert.deepEqual(await createNoahPortDay(PORT_DAY_SEED).noticeForMonth('2026-12', opensAt - 72 * HOUR - 1), hidden);
  assert.deepEqual(await port.noticeForMonth('2026-12', closesAt), shown, '過ぎた月の日は、もう知られている');
  assert.doesNotMatch((await createNoahPortDay(PORT_DAY_SEED).closedReason(opensAt - 72 * HOUR - 1, '')).message, /2027/u);
  assert.match((await port.closedReason(opensAt - 72 * HOUR, '')).message, /2027-01-22/u);
});

// ---------------------------------------------------------------------------
// 知らせた月の日の控え（noah_port_days）
// ---------------------------------------------------------------------------
void test('控えの表は、何も入っていない DB に 2 回流しても同じ。drizzle と drizzle-main は同じ', () => {
  const { sql } = portDb();
  const schema = () => sql.prepare("SELECT type, name, sql FROM sqlite_master ORDER BY name").all().map((row) => ({ ...row }));
  const first = schema();
  sql.exec(PORT_DAY_SQL);
  assert.deepEqual(schema(), first);
  assert.equal(readFileSync(new URL('../drizzle-main/0101_noah_port_days.sql', import.meta.url), 'utf8'), PORT_DAY_SQL);
});

void test('知らせる前は行が無い。知らせた時に 1 行残り、同時に何回見ても、種を替えても、その月の日は同じ', async () => {
  const db = portDb();
  const rows = () => db.sql.prepare('SELECT month, day FROM noah_port_days').all().map((row) => ({ ...row }));
  const opensAt = Date.UTC(2027, 0, 22), old = createNoahPortDay(PORT_DAY_SEED, db);
  await old.notice(opensAt - 72 * HOUR - 1);
  await old.closedReason(opensAt - 72 * HOUR - 1, '');
  assert.deepEqual(rows(), [], '知らせる前に、表から日が読めない');
  const seeds = Array.from({ length: 20 }, (_, i) => `${PORT_DAY_SEED}-other-${i}`);
  const seen = await Promise.all([old, ...seeds.map(() => old)].map((port) => port.notice(opensAt - 72 * HOUR)));
  assert.equal(new Set(seen.map((day) => day.opensAt)).size, 1);
  assert.deepEqual(rows(), [{ month: '2027-01', day: 22 }]);
  for (const seed of seeds) {
    const port = createNoahPortDay(seed, db);
    assert.deepEqual(await port.notice(opensAt - 48 * HOUR), { announced: true, opensAt, closesAt: opensAt + 48 * HOUR });
    assert.equal(await port.isOpen(opensAt), true);
    assert.equal((await port.forMonth('2026-12', opensAt)).opensAt, opensAt);
  }
  assert.equal(rows().length, 1);
});

void test('月のどの日に種を替えても、寄港日はその月に 1 回（48 時間）。0 回・2 回の月ができない', async () => {
  // 6 時間ごとの合図が判定する。前の種が 1 月 22 日。替えた種は、5 日・10 日・22 日・25 日。
  const day = async (seed) => new Date((await createNoahPortDay(seed).next(Date.UTC(2027, 0, 1))).opensAt).getUTCDate();
  const found = new Map();
  for (let i = 0; found.size < 4; i++) {
    const seed = `${PORT_DAY_SEED}-swap-${i}`, on = await day(seed);
    if ([5, 10, 22, 25].includes(on) && !found.has(on)) found.set(on, seed);
  }
  for (const [on, seed] of found) for (const swap of [1, 3, 6, 9, 12, 18, 19, 20, 21, 22, 23, 24, 28]) {
    const db = portDb();
    const before = createNoahPortDay(PORT_DAY_SEED, db), after = createNoahPortDay(seed, db);
    let hours = 0, starts = 0, was = false, first = null, told = null;
    for (let at = Date.UTC(2027, 0, 1); at < Date.UTC(2027, 1, 1); at += 6 * HOUR) {
      const port = at < Date.UTC(2027, 0, swap) ? before : after;
      const notice = await port.notice(at);
      if (notice.announced && at < notice.opensAt) told ??= at;
      const open = await port.isOpen(at);
      if (open) { hours += 6; if (!was) { starts++; first = at; } }
      was = open;
    }
    assert.deepEqual([starts, hours], [1, 48], `${swap} 日に、${on} 日の種へ`);
    assert.ok(told !== null && first - told >= 72 * HOUR, `${swap} 日に、${on} 日の種へ: 知らせは 72 時間より短くならない`);
  }
}, { timeout: 120_000 });

void test('3,780 通りの替え方で、知らせが 72 時間より短い月・寄港日が 0 回や 2 回の月が、1 つも無い', async () => {
  let rows = new Map();
  const db = { prepare: () => ({ bind: (month, day) => ({ first: async () => (rows.has(month) ? { day: rows.get(month) } : null), run: async () => { if (!rows.has(month)) rows.set(month, day); } }) }) };
  const ports = Array.from({ length: 10 }, (_, i) => createPortDay({ seed: `swap-seed-abcdefgh-0123456789-xyz-${i}`, db }));
  const count = { all: 0, zero: 0, two: 0, short: 0 };
  for (const [year, month] of [[2027, 0], [2027, 1], [2027, 3]]) for (const before of ports) for (const after of ports) {
    if (before === after) continue;
    for (let swap = 2; swap <= 28; swap += 2) {
      rows = new Map();
      const start = Date.UTC(year, month, 1), end = Date.UTC(year, month + 1, 1);
      let opened = 0, was = false, told = null;
      for (let at = start; at < end; at += 8 * HOUR) {
        const notice = await (at < start + (swap - 1) * DAY ? before : after).notice(at);
        if (notice.announced) told ??= at;
        const open = notice.announced && notice.opensAt <= at;
        if (open && !was) { opened++; if (at - told < 72 * HOUR) count.short++; }
        was = open;
      }
      count.all++;
      if (opened === 0) count.zero++;
      if (opened > 1) count.two++;
    }
  }
  assert.deepEqual(count, { all: 3_780, zero: 0, two: 0, short: 0 });
}, { timeout: 120_000 });

void test('月の途中や月末に初めて読んだ時も、必ず行を残す。72 時間の知らせが月に入らなければ「この月は無し」で、次の月に 1 回', async () => {
  const seedOn = async (day) => { for (let i = 0; ; i++) { const seed = `late-seed-abcdefgh-0123456789-xyz-${i}`; if (new Date((await createNoahPortDay(seed).forMonth('2027-01', 0)).opensAt).getUTCDate() === day) return seed; } };
  const seed = await seedOn(25);
  for (const [at, kept] of [
    [Date.UTC(2027, 1, 22, 0, 0, 30), 25], // 毎分の合図の遅れ（30 秒）では、日を動かさない。
    [Date.UTC(2027, 1, 22, 6), 26], [Date.UTC(2027, 1, 23), 26], [Date.UTC(2027, 1, 23, 1), 27], [Date.UTC(2027, 1, 24, 1), 1], [Date.UTC(2027, 1, 25, 3), 1], [Date.UTC(2027, 1, 26, 6), 1], [Date.UTC(2027, 1, 28, 23), 1],
  ]) {
    const db = portDb(), port = createNoahPortDay(seed, db);
    assert.equal(await port.isOpen(at), false, new Date(at).toISOString());
    assert.deepEqual({ ...db.sql.prepare("SELECT month, day FROM noah_port_days").get() }, { month: '2027-02', day: kept }, new Date(at).toISOString());
    if (kept === 1) {
      assert.deepEqual(await port.notice(at), { announced: false });
      assert.deepEqual(await port.noticeForMonth('2027-01', at), { announced: false }, '「無し」の印の日を、外へ出さない');
      // 種を替えても、その月には開かない。次の月に 1 回。
      const other = createNoahPortDay(await seedOn(10), db);
      let open = 0;
      for (let hour = at; hour < Date.UTC(2027, 3, 1); hour += HOUR) if (await other.isOpen(hour)) { open++; assert.ok(hour >= Date.UTC(2027, 2, 1)); }
      assert.equal(open, 48);
    }
  }
});

void test('表がまだ無い時は、種があっても閉じる（503）。表が読めないほかの失敗は、開けずに例外にする', async () => {
  const port = createNoahPortDay(PORT_DAY_SEED, portDb(false));
  const opensAt = Date.UTC(2027, 0, 22);
  for (const at of [Date.UTC(2027, 0, 1), opensAt - 72 * HOUR, opensAt, opensAt + 48 * HOUR]) {
    assert.deepEqual(await port.notice(at), { announced: false });
    assert.equal(await port.isOpen(at), false);
    const closed = await port.closedReason(at, '');
    assert.equal(closed.status, 503);
    assert.match(closed.message, /準備中/u);
  }
  const broken = createNoahPortDay(PORT_DAY_SEED, { prepare: () => ({ bind: () => ({ first: async () => { throw Error('D1_ERROR: network'); } }) }) });
  await assert.rejects(broken.isOpen(opensAt), /network/u);
});

// ---------------------------------------------------------------------------
// 知らせ（72 時間前と 24 時間前）
// ---------------------------------------------------------------------------
function notifyFixture(t, options = {}) {
  const f = akiraFixture(t);
  f.sql.exec('CREATE TABLE work_jobs(id TEXT PRIMARY KEY,user_id TEXT,payload TEXT,revision INTEGER,updated_at TEXT)');
  const now = f.deps.now;
  const notices = automationStore(f.db, 'notice', now);
  const sent = [];
  // 本物（lib/noah-push.ts の send）と同じ形の記録を残す、偽の口。
  const notify = options.notify ?? (async (owner, source) => {
    if (options.fails?.(owner)) throw Error('push failed');
    options.spend?.();
    sent.push(`${owner} ${source}`);
    await notices.create(owner, notices.record(`${owner}|${source}`, { source, devices: {}, done: true }, '通知の送信記録'), 1000);
    return 'done';
  });
  const push = automationStore(f.db, 'push', now);
  const device = (owner, state = 'enabled') => push.create(owner, push.record(`device-${owner}`, { slot: 's', state, since: 0 }, '画面外通知'), 5);
  const notifier = createNoahPortDayNotifier({ db: f.db, now, realm: 'test', portDay: createNoahPortDay(PORT_DAY_SEED, f.db), notify, ...(options.clock ? { clock: options.clock } : {}) });
  return { f, sent, device, push, tick: () => notifier.tick(), goto: (at) => f.advance(at - now()) };
}

void test('知らせの印は、72 時間前から 24 時間前までと、24 時間前から閉じるまでの 2 つ', async () => {
  const port = createNoahPortDay(PORT_DAY_SEED);
  const opens = Date.UTC(2026, 11, 24);
  for (const [at, source] of [
    [opens - 72 * HOUR - 1, null], [opens - 72 * HOUR, 'port-day:2026-12:72'], [opens - 24 * HOUR - 1, 'port-day:2026-12:72'],
    [opens - 24 * HOUR, 'port-day:2026-12:24'], [opens - 1, 'port-day:2026-12:24'], [opens + 48 * HOUR - 1, 'port-day:2026-12:24'], [opens + 48 * HOUR, null],
  ]) assert.equal(await noahPortDaySource(port, at), source);
  assert.equal(await noahPortDaySource(createNoahPortDay(null), opens - HOUR), null);
});

void test('1,000 人に、72 時間前と 24 時間前に 1 回ずつ。お金に関わりの無い人・端末を止めた人には送らない', async (t) => {
  const { f, sent, device, tick, goto } = notifyFixture(t);
  for (let i = 0; i < 1_000; i++) {
    await device(`user-${i}`);
    f.method(`user-${i}`);
  }
  await device('stranger');
  await device('stopped', 'disabled');
  f.method('stopped');
  // 受け取り残高だけがある人も、お金に関わる人。
  await device('maker');
  await f.store.post({ kind: 'credit', reference: 'c-1', actor: 'test', totalMinor: 100, moves: [{ seq: 1, kind: 'credit', from: 'company', to: 'person:maker', amountMinor: 100, lineId: null }] });
  const opens = Date.UTC(2026, 11, 24);
  goto(opens - 72 * HOUR - 1);
  assert.deepEqual(await tick(), { notified: 0 });
  for (const [hours, name] of [[72, 'port-day:2026-12:72'], [24, 'port-day:2026-12:24']]) {
    sent.length = 0;
    goto(opens - hours * HOUR);
    for (let minute = 0; minute < 25; minute++) assert.ok((await tick()).notified <= NOAH_PORT_DAY_NOTIFY_BATCH);
    assert.equal(sent.length, 1_001);
    assert.equal(new Set(sent).size, 1_001);
    assert.ok(sent.every((line) => line.endsWith(name)));
    assert.equal(sent.some((line) => /^(stranger|stopped) /u.test(line)), false);
  }
  goto(opens + HOUR);
  assert.deepEqual(await tick(), { notified: 0 }, '全員に届いた後は、寄港日の間も鳴らさない');
  goto(opens + 48 * HOUR);
  assert.deepEqual(await tick(), { notified: 0 });
});

void test('いつも失敗する人が 60 人いても、ほかの人に届く。知らせの口が閉じている時は、何もしない', async (t) => {
  const { f, sent, device, tick, goto } = notifyFixture(t, { fails: (owner) => owner.startsWith('a-bad') });
  for (let i = 0; i < 60; i++) { await device(`a-bad-${i}`); f.method(`a-bad-${i}`); }
  for (let i = 0; i < 40; i++) { await device(`good-${i}`); f.method(`good-${i}`); }
  goto(Date.UTC(2026, 11, 24) - 72 * HOUR);
  for (let minute = 0; minute < 200 && sent.length < 40; minute++) await tick();
  assert.equal(new Set(sent).size, 40);
  assert.equal(sent.length, 40);
  let asked = 0;
  const closed = notifyFixture(t, { notify: async () => { asked++; return 'closed'; } });
  for (const owner of ['x', 'y']) { await closed.device(owner); closed.f.method(owner); }
  closed.goto(Date.UTC(2026, 11, 24) - HOUR);
  assert.deepEqual(await closed.tick(), { notified: 0 });
  assert.equal(asked, 1);
});

void test('1 回の合図は 20 秒まで。残りは次の合図で送り、だれも 2 回受け取らない', async (t) => {
  let at = 0;
  const { f, sent, device, tick, goto } = notifyFixture(t, { clock: () => at, spend: () => { at += 3_000; } });
  for (let i = 0; i < 20; i++) { await device(`u-${i}`); f.method(`u-${i}`); }
  goto(Date.UTC(2026, 11, 24) - 72 * HOUR);
  const first = await tick();
  assert.equal(first.notified, 7);
  assert.ok(at <= NOAH_PORT_DAY_NOTIFY_BUDGET_MS + 3_000);
  await tick();
  await tick();
  assert.equal(sent.length, 20);
  assert.equal(new Set(sent).size, 20);
});

/** 本物の知らせの口（lib/noah-push.ts）と、送り先の偽物。reply は、番号（返事）か 'timeout'。 */
async function realPush(t, people, reply) {
  const { f, push: devices, goto } = notifyFixture(t);
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const hits = new Map();
  const push = createNoahPush({
    db: f.db, now: f.deps.now, enabled: true, authenticate: async () => '',
    config: { publicKey: 'A'.repeat(87), privateKey: await crypto.subtle.exportKey('jwk', pair.privateKey), subject: 'mailto:a@b.c' },
    secrets: { available: true, load: async (owner) => ({ account: { state: 'ready', credential: `https://web.push.apple.com/${owner}` } }) },
    fetcher: async (url) => {
      hits.set(url, (hits.get(url) ?? 0) + 1);
      await new Promise((resolve) => setTimeout(resolve, 1));
      const answer = reply(hits.get(url), url);
      if (answer === 'timeout') throw new DOMException('timed out', 'TimeoutError');
      return new Response(null, { status: answer });
    },
  });
  for (let i = 0; i < people; i++) {
    await devices.create(`u${i}`, devices.record(`d${i}`, { slot: 's', state: 'enabled', since: 0 }, '画面外通知'), 5);
    f.method(`u${i}`);
  }
  const notifier = createNoahPortDayNotifier({
    db: f.db, now: f.deps.now, realm: 'test', portDay: createNoahPortDay(PORT_DAY_SEED, f.db), notify: (owner, source, retry) => push.notifyWithRetry(owner, source, retry),
  });
  goto(Date.UTC(2026, 11, 24) - 24 * HOUR);
  return { f, hits, push, tick: () => notifier.tick(), counts: () => [...new Set(hits.values())].sort((a, b) => a - b) };
}

void test('知らせの処理が 3 つ重なっても、40 人に 1 通ずつ', async (t) => {
  const { hits, tick, counts } = await realPush(t, 40, () => 201);
  await Promise.all([tick(), tick(), tick()]);
  for (let i = 0; i < 3; i++) await tick();
  assert.equal(hits.size, 40);
  assert.deepEqual(counts(), [1]);
});

void test('断られた時（500・503・429）だけ、間を空けて 3 回まで。届いたらそこで終わり。時間切れは送り直さない', async (t) => {
  for (const [name, reply, expected] of [
    ['ずっと 500', () => 500, 3], ['ずっと 429', () => 429, 3], ['2 回目に届く', (n) => (n === 1 ? 503 : 201), 2], ['時間切れ', () => 'timeout', 1], ['403', () => 403, 1],
  ]) {
    const { f, tick, counts } = await realPush(t, 5, reply);
    for (let i = 0; i < 4; i++) await tick();
    assert.deepEqual(counts(), [1], `${String(name)}: 間を空ける前は 1 回だけ`);
    for (let i = 0; i < 6; i++) { f.advance(NOAH_PORT_DAY_NOTIFY_GAP_MS); await tick(); }
    assert.deepEqual(counts(), [expected], name);
    const open = f.sql.prepare("SELECT COUNT(*) AS n FROM work_jobs WHERE json_extract(payload,'$.noahAutomation.kind')='notice' AND COALESCE(json_extract(payload,'$.noahAutomation.value.done'),0)=0").get().n;
    assert.equal(open, 0, `${String(name)}: 済みになる`);
  }
  // 寄港日が終わったら、断られていても、もう送らない。
  const { f, hits, tick } = await realPush(t, 1, () => 500);
  await tick();
  f.advance(73 * HOUR);
  await tick();
  assert.deepEqual([...hits.values()], [1]);
});

void test('後払いの上限の知らせは、2 回頼んでも 1 回。古い記録の片付けの後でも、同じ印は鳴らさない', async (t) => {
  const { f, hits, push } = await realPush(t, 1, () => 201);
  await push.notifyOwner('u0', 'akira-cap:test:3000:0');
  f.advance(9 * DAY);
  await push.tick();
  await push.notifyOwner('u0', 'akira-cap:test:3000:0');
  assert.deepEqual([...hits.values()], [1]);
  await push.notifyOwner('u0', 'akira-cap:test:3000:1');
  assert.deepEqual([...hits.values()], [2], '払った後に、もう一度届いた時は、次の 1 回');
});

void test('組み立て: 種は環境の値から読み、公開の部品には渡らない。毎分の合図から知らせる', () => {
  const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
  assert.match(read('.env.example'), /^NOAH_PORT_DAY_SEED=$/mu);
  for (const file of ['lib/noah-akira-server.ts', 'lib/noah-teikibin-server.ts', 'lib/noah-forecast-prize-server.ts']) assert.match(read(file), /portDaySeed: config\.NOAH_PORT_DAY_SEED/u, file);
  const tick = read('app/api/noah/automation/tick/route.ts');
  assert.ok(tick.indexOf('noahPortDayNotices().tick()') > tick.indexOf('await tickRevenue()'), '知らせは、ほかの仕事の後');
  assert.match(read('app/noah/activity/page.tsx'), /portDayNews=\{await noahPortDayNewsOpen\(/u);
  assert.match(read('app/api/noah/automation/tick/route.ts'), /async \(\) => \{ await noahPortDayNotices\(\)\.tick\(\); \}\)\.catch\(\(\) => null\);/u);
});

void test('the read-only check never decides or writes the day: no row means closed, a kept row opens only its 48 hours, and the text never tells the date', async () => {
  const db = portDb();
  const rows = () => db.sql.prepare('SELECT month, day FROM noah_port_days').all().map((row) => ({ ...row }));
  const port = createPortDay({ seed: PORT_DAY_SEED, db });
  const start = Date.UTC(2027, 2, 1);
  const seeded = await port.next(start);
  for (let at = start; at < Date.UTC(2027, 3, 1); at += 6 * HOUR) {
    assert.equal(await port.keptToday(at), null);
    const closed = await port.keptClosedReason(at, '外です。');
    assert.equal(closed.status, 409);
    assert.doesNotMatch(closed.message, /2027/u);
  }
  assert.deepEqual(rows(), [], '確かめだけでは、日を決めて書かない');
  // 知らせの側が日を残した後は、その日の 48 時間だけ開く。
  await port.notice(seeded.opensAt - 72 * HOUR);
  assert.deepEqual(rows(), [{ month: '2027-03', day: new Date(seeded.opensAt).getUTCDate() }]);
  for (const [at, open] of [[seeded.opensAt - 1, false], [seeded.opensAt, true], [seeded.closesAt - 1, true], [seeded.closesAt, false]]) {
    assert.equal((await port.keptToday(at)) !== null, open);
    assert.equal((await port.keptClosedReason(at, '')) === null, open);
  }
  assert.doesNotMatch((await port.keptClosedReason(seeded.opensAt - 1, '')).message, /2027/u);
  // 「この月は無し」の行（day = 1）は、1 日でも開かない。
  db.sql.prepare('INSERT INTO noah_port_days (month, day, announced_at) VALUES (?, 1, 1)').run('2027-04');
  assert.equal(await port.keptToday(Date.UTC(2027, 3, 1, 1)), null);
  // 種が無い・弱い・表が無い時は 503（closedReason と同じ文）。
  for (const [seed, table] of [[undefined, true], ['a'.repeat(40), true], [PORT_DAY_SEED, false]]) {
    const other = createPortDay({ seed, db: portDb(table) });
    assert.equal(await other.keptToday(seeded.opensAt), null);
    assert.deepEqual(await other.keptClosedReason(seeded.opensAt, ''), await other.closedReason(seeded.opensAt, ''));
    assert.equal((await other.keptClosedReason(seeded.opensAt, '')).status, 503);
  }
});
