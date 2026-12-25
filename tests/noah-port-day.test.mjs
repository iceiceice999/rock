// 寄港日の計算と知らせ（docs/noah/pass-cabin-ark-20261213.md の 5.1。決まり R-noah-port-day-02）。
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  createNoahPortDay, NOAH_PORT_DAY_FIRST, NOAH_PORT_DAY_LAST, noahPortDayLatestOpen, noahPortDayOfDigest,
} from '../lib/noah-port-day.ts';
import { createNoahPortDayNotifier, NOAH_PORT_DAY_NOTIFY_BATCH, noahPortDaySource } from '../lib/noah-port-day-notify.ts';
import { noahFullMoonAfter } from '../lib/noah-moon-period.ts';
import { automationStore } from '../lib/noah-automation-store.ts';
import { akiraFixture } from './fixtures/noah/akira.mjs';
import { PORT_DAY_SEED } from './fixtures/noah/port-day.mjs';

const HOUR = 3_600_000;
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

void test('種が無い・短い環境では、寄港日が来ない（満月や固定の日に戻らない）', async () => {
  for (const seed of [undefined, null, '', 'x'.repeat(31), `${'x'.repeat(31)}\n`, 12345678901234567890123456789012n]) {
    const port = createNoahPortDay(seed);
    assert.equal(port.ready, false);
    assert.equal(await port.next(Date.UTC(2027, 0, 1)), null);
    assert.equal(await port.forMonth('2026-12'), null);
    for (let day = 0; day < 62; day++) {
      const at = Date.UTC(2027, 0, 1 + day);
      assert.equal(await port.isOpen(at), false);
      assert.deepEqual(await port.notice(at), { announced: false });
      assert.equal((await port.closedReason(at, '')).status, 503);
    }
  }
  assert.equal(createNoahPortDay('x'.repeat(32)).ready, true);
});

void test('寄港日の境目（UTC の 0 時から 48 時間）', async () => {
  const port = createNoahPortDay(PORT_DAY_SEED);
  const day = await port.next(Date.parse('2026-12-20T00:00Z'));
  assert.equal(new Date(day.opensAt).toISOString(), '2026-12-24T00:00:00.000Z');
  assert.equal(new Date(day.closesAt).toISOString(), '2026-12-26T00:00:00.000Z');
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
  assert.equal(new Date((await port.forMonth('2026-11')).opensAt).toISOString().slice(0, 10), '2026-12-24');
  assert.equal(new Date((await port.forMonth('2026-12')).opensAt).toISOString().slice(0, 10), '2027-01-22');
  await assert.rejects(port.forMonth('2026-13'), RangeError);
  assert.equal(new Date(noahPortDayLatestOpen('2026-12')).toISOString(), '2027-01-25T00:00:00.000Z');
});

void test('72 時間前の 1 ミリ秒前までは、日を返さない。72 時間前から返す。閉じた後は、また返さない', async () => {
  const port = createNoahPortDay(PORT_DAY_SEED);
  const { opensAt, closesAt } = await port.forMonth('2026-12');
  const hidden = { announced: false }, shown = { announced: true, opensAt, closesAt };
  for (const [at, expected] of [
    [Date.UTC(2027, 0, 1), hidden], [opensAt - 72 * HOUR - 1, hidden], [opensAt - 72 * HOUR, shown], [opensAt, shown], [closesAt - 1, shown], [closesAt, hidden],
  ]) assert.deepEqual(await port.notice(at), expected, new Date(at).toISOString());
  assert.deepEqual(await port.noticeForMonth('2026-12', opensAt - 72 * HOUR - 1), hidden);
  assert.deepEqual(await port.noticeForMonth('2026-12', closesAt), shown, '過ぎた月の日は、もう知られている');
  assert.doesNotMatch((await port.closedReason(opensAt - 72 * HOUR - 1, '')).message, /2027/u);
  assert.match((await port.closedReason(opensAt - 72 * HOUR, '')).message, /2027-01-22/u);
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
    sent.push(`${owner} ${source}`);
    await notices.create(owner, notices.record(`${owner}|${source}`, { source, devices: {}, done: true }, '通知の送信記録'), 1000);
    return true;
  });
  const push = automationStore(f.db, 'push', now);
  const device = (owner, state = 'enabled') => push.create(owner, push.record(`device-${owner}`, { slot: 's', state, since: 0 }, '画面外通知'), 5);
  const notifier = createNoahPortDayNotifier({ db: f.db, now, realm: 'test', portDay: createNoahPortDay(PORT_DAY_SEED), notify });
  return { f, sent, device, tick: () => notifier.tick(), goto: (at) => f.advance(at - now()) };
}

void test('知らせの印は、72 時間前から 24 時間前までと、24 時間前から開くまでの 2 つ', async () => {
  const port = createNoahPortDay(PORT_DAY_SEED);
  const opens = Date.UTC(2026, 11, 24);
  for (const [at, source] of [
    [opens - 72 * HOUR - 1, null], [opens - 72 * HOUR, 'port-day:2026-12:72'], [opens - 24 * HOUR - 1, 'port-day:2026-12:72'],
    [opens - 24 * HOUR, 'port-day:2026-12:24'], [opens - 1, 'port-day:2026-12:24'], [opens, null], [opens + 47 * HOUR, null],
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
  goto(opens);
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
  const closed = notifyFixture(t, { notify: async () => { asked++; return false; } });
  for (const owner of ['x', 'y']) { await closed.device(owner); closed.f.method(owner); }
  closed.goto(Date.UTC(2026, 11, 24) - HOUR);
  assert.deepEqual(await closed.tick(), { notified: 0 });
  assert.equal(asked, 1);
});

void test('組み立て: 種は環境の値から読み、公開の部品には渡らない。毎分の合図から知らせる', () => {
  const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
  assert.match(read('.env.example'), /^NOAH_PORT_DAY_SEED=$/mu);
  for (const file of ['lib/noah-akira-server.ts', 'lib/noah-teikibin-server.ts', 'lib/noah-forecast-prize-server.ts']) assert.match(read(file), /portDaySeed: config\.NOAH_PORT_DAY_SEED/u, file);
  assert.match(read('lib/noah-port-day-server.ts'), /if \(!flags\.open \|\| rules\.invalid \|\| !rules\.portDayOnly \|\| !portDay\.ready\)/u);
  assert.match(read('app/api/noah/automation/tick/route.ts'), /async \(\) => \{ await noahPortDayNotices\(\)\.tick\(\); \}\)\.catch\(\(\) => null\);/u);
  assert.equal(DAY, 86_400_000);
});
