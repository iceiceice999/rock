import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import {
  NOAH_HOME_SIGNAL_KINDS, NOAH_HOME_SIGNAL_LIMITS, NOAH_HOME_SIGNAL_STORAGE, applyNoahHomeSignal, createNoahHomeSignalClient,
  emptyNoahHomeSignalDay, noahHomeSignalDate, noahHomeSignalKey, noahHomeSignalRates, noahSearchTopic, parseNoahHomeSignal, readNoahHomeSignalDay,
} from '../lib/noah-home-signals.ts';
import { createNoahHomeSignalApi, noahHomeSignalsReport, recordNoahHomeSignal } from '../lib/noah-home-signals-server.ts';
import { NOAH_PIN_TOPIC_LABELS } from '../lib/noah-pins.ts';
import { NOAH_HOME_SIGNALS_MESSAGES } from '../lib/noah-i18n-home-signals.ts';

// ホームの数を 2 つ数える（docs/noah/spec-250-first-look.md の 5 章）。

const NOW = Date.UTC(2026, 11, 11, 3, 0); // 日本時間 2026-12-11 12:00

/** R2 の偽物。etag は書くたびに変わる。onlyIf が合わなければ null。get と put の間に、ほかの呼び出しが割り込めるように 1 拍待つ。 */
function fakeBucket() {
  const objects = new Map();
  let version = 0, puts = 0;
  const tick = () => new Promise(resolve => setImmediate(resolve));
  return {
    objects,
    get puts() { return puts; },
    async get(key) {
      await tick();
      const object = objects.get(key);
      return object ? { etag: object.etag, text: async () => object.value } : null;
    },
    async put(key, value, options) {
      await tick();
      puts++;
      const current = objects.get(key), onlyIf = options?.onlyIf ?? {};
      if (onlyIf.etagDoesNotMatch === '*' && current) return null;
      if (onlyIf.etagMatches !== undefined && current?.etag !== onlyIf.etagMatches) return null;
      const etag = `e${++version}`;
      objects.set(key, { etag, value });
      return { etag };
    },
  };
}
const post = (body, headers = { 'Sec-Fetch-Site': 'same-origin' }) => new Request('https://avoado.si/api/noah/home-signal', {
  method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body),
});

void test('parseNoahHomeSignal accepts the four kinds and rejects anything else', () => {
  assert.deepEqual([...NOAH_HOME_SIGNAL_KINDS], ['home_open', 'home_card', 'search', 'search_zero']);
  assert.deepEqual(parseNoahHomeSignal({ kind: 'home_open' }), { kind: 'home_open' });
  assert.deepEqual(parseNoahHomeSignal({ kind: 'home_card' }), { kind: 'home_card' });
  assert.deepEqual(parseNoahHomeSignal({ kind: 'search' }), { kind: 'search' });
  assert.deepEqual(parseNoahHomeSignal({ kind: 'search_zero', topic: 'life' }), { kind: 'search_zero', topic: 'life' });
  assert.deepEqual(parseNoahHomeSignal({ kind: 'search_zero', topic: 'other' }), { kind: 'search_zero', topic: 'other' });
  for (const bad of [
    null, [], 'home_open', {}, { kind: 'open' }, { kind: 'home_open', extra: 1 }, { kind: 'home_open', query: '献立' },
    { kind: 'search_zero', topic: 'cooking' }, { kind: 'search_zero' }, { kind: 'search_zero', topic: 'life', query: '献立' },
    { kind: 'search', topic: 'life' }, { kind: 'home_card', topic: 'life' }, { kind: 'search_zero', topic: '__proto__' },
  ]) assert.equal(parseNoahHomeSignal(bad), null, JSON.stringify(bad));
});

void test('applyNoahHomeSignal adds one to the right numbers and leaves the old day alone', () => {
  const day = emptyNoahHomeSignalDay('2026-12-11');
  const frozen = structuredClone(day);
  assert.deepEqual(Object.keys(day.zeroTopics), Object.keys(NOAH_PIN_TOPIC_LABELS));
  const open = applyNoahHomeSignal(day, { kind: 'home_open' });
  assert.deepEqual({ ...open, zeroTopics: undefined }, { ...frozen, homeOpen: 1, zeroTopics: undefined });
  assert.equal(applyNoahHomeSignal(day, { kind: 'home_card' }).homeCard, 1);
  const search = applyNoahHomeSignal(day, { kind: 'search' });
  assert.equal(search.search, 1); assert.equal(search.searchZero, 0);
  const zero = applyNoahHomeSignal(day, { kind: 'search_zero', topic: 'life' });
  assert.equal(zero.search, 1); assert.equal(zero.searchZero, 1); assert.equal(zero.zeroTopics.life, 1);
  assert.equal(Object.values(zero.zeroTopics).reduce((a, b) => a + b, 0), 1);
  assert.deepEqual(day, frozen);
  // 壊れた保存物は 0 から。知らない分野と負の数は捨てる。
  const read = readNoahHomeSignalDay(JSON.stringify({ homeOpen: 3, homeCard: -1, search: 'x', zeroTopics: { life: 2, unknown: 9 } }), '2026-12-11');
  assert.equal(read.homeOpen, 3); assert.equal(read.homeCard, 0); assert.equal(read.search, 0); assert.equal(read.zeroTopics.life, 2);
  assert.ok(!('unknown' in read.zeroTopics));
  assert.deepEqual(readNoahHomeSignalDay('{broken', '2026-12-11'), emptyNoahHomeSignalDay('2026-12-11'));
});

void test('noahHomeSignalDate changes the date at midnight in Japan', () => {
  assert.equal(noahHomeSignalDate(Date.UTC(2026, 11, 10, 14, 59, 59)), '2026-12-10'); // 日本時間 23:59:59
  assert.equal(noahHomeSignalDate(Date.UTC(2026, 11, 10, 15, 0, 0)), '2026-12-11'); // 日本時間 00:00
  assert.equal(noahHomeSignalDate(Date.UTC(2026, 11, 31, 15, 0, 0)), '2027-01-01');
  assert.equal(noahHomeSignalKey('2026-12-11'), 'noah/home-signals/v1/2026-12-11.json');
});

void test('noahHomeSignalRates gives null when there is nothing to divide by', () => {
  const empty = noahHomeSignalRates([emptyNoahHomeSignalDay('2026-12-10')]);
  assert.equal(empty.days[0].cardRate, null); assert.equal(empty.days[0].zeroRate, null);
  assert.equal(empty.total.cardRate, null); assert.equal(empty.total.zeroRate, null);
  assert.equal(noahHomeSignalRates([]).total.cardRate, null);
  const a = { ...emptyNoahHomeSignalDay('2026-12-10'), homeOpen: 4, homeCard: 1, search: 2, searchZero: 1 };
  a.zeroTopics = { ...a.zeroTopics, life: 1 };
  const b = { ...emptyNoahHomeSignalDay('2026-12-11'), homeOpen: 4, homeCard: 3 };
  const report = noahHomeSignalRates([a, b]);
  assert.deepEqual(report.days.map(day => day.date), ['2026-12-11', '2026-12-10']);
  assert.equal(report.days[0].cardRate, 0.75); assert.equal(report.days[0].zeroRate, null);
  assert.equal(report.days[1].zeroRate, 0.5);
  assert.equal(report.total.homeOpen, 8); assert.equal(report.total.cardRate, 0.5); assert.equal(report.total.zeroRate, 0.5);
  assert.equal(report.total.zeroTopics.life, 1);
});

void test('the API counts concurrent signals, refuses other sites and needs no bucket', async () => {
  const bucket = fakeBucket();
  const api = createNoahHomeSignalApi({ bucket, now: () => NOW });
  const [one, two] = await Promise.all([api(post({ kind: 'home_open' })), api(post({ kind: 'home_open' }))]);
  assert.equal(one.status, 204); assert.equal(two.status, 204);
  assert.equal(one.headers.get('cache-control'), 'no-store');
  assert.equal(await one.text(), '');
  const key = noahHomeSignalKey('2026-12-11');
  assert.equal(JSON.parse(bucket.objects.get(key).value).homeOpen, 2);
  assert.equal(bucket.puts, 1, '同じ日の数をまとめて書く');

  // 残した物は、数と分野だけ（決まった鍵だけ）。
  await api(post({ kind: 'search_zero', topic: 'life' }, { Origin: 'https://avoado.si' }));
  const saved = JSON.parse(bucket.objects.get(key).value);
  assert.deepEqual(Object.keys(saved).sort(), ['date', 'homeCard', 'homeOpen', 'search', 'searchZero', 'version', 'zeroTopics']);
  assert.equal(saved.version, 1); assert.equal(saved.date, '2026-12-11'); assert.equal(saved.zeroTopics.life, 1); assert.equal(saved.searchZero, 1);

  const before = bucket.puts;
  assert.equal((await api(post({ kind: 'home_open' }, { 'Sec-Fetch-Site': 'cross-site' }))).status, 403);
  assert.equal((await api(post({ kind: 'home_open' }, { 'Sec-Fetch-Site': 'same-site' }))).status, 403);
  assert.equal((await api(post({ kind: 'home_open' }, { Origin: 'https://evil.example' }))).status, 403);
  assert.equal((await api(post({ kind: 'home_open' }, {}))).status, 403);
  assert.equal((await api(post({ kind: 'home_open', query: '献立' }))).status, 400);
  assert.equal((await api(post('not json'))).status, 400);
  assert.equal((await api(post(JSON.stringify({ kind: 'home_open', pad: 'x'.repeat(300) })))).status, 413);
  assert.equal((await api(new Request('https://avoado.si/api/noah/home-signal'))).status, 405);
  assert.equal(bucket.puts, before, '断った呼び出しは書かない');

  const none = await createNoahHomeSignalApi({ now: () => NOW })(post({ kind: 'home_card' }));
  assert.equal(none.status, 204);

  // waitUntil があれば、書き込みは返事の後に回す。
  const later = [];
  const deferred = fakeBucket();
  const res = await createNoahHomeSignalApi({ bucket: deferred, now: () => NOW, waitUntil: promise => later.push(promise) })(post({ kind: 'home_card' }));
  assert.equal(res.status, 204); assert.equal(later.length, 1);
  await Promise.all(later);
  assert.equal(JSON.parse(deferred.objects.get(key).value).homeCard, 1);
});

void test('1000 simultaneous signals share one daily write, with other days and buckets separate', async () => {
  const first = fakeBucket(), second = fakeBucket(), yesterday = NOW - 86_400_000;
  const batch = Array.from({ length: 1000 }, (_, index) =>
    recordNoahHomeSignal(first, { kind: 'search_zero', topic: index % 2 ? 'life' : 'other' }, NOW));
  const results = await Promise.all([...batch,
    recordNoahHomeSignal(first, { kind: 'home_open' }, yesterday),
    recordNoahHomeSignal(second, { kind: 'home_card' }, NOW),
  ]);
  assert.ok(results.every(Boolean));
  assert.deepEqual([first.puts, second.puts], [2, 1]);
  const report = await noahHomeSignalsReport(first, NOW, 2);
  assert.deepEqual(report.days.map(({ homeOpen, homeCard, search, searchZero, zeroTopics }) =>
    [homeOpen, homeCard, search, searchZero, zeroTopics.life, zeroTopics.other]), [[0, 0, 1000, 1000, 500, 500], [1, 0, 0, 0, 0, 0]]);
  assert.equal((await noahHomeSignalsReport(second, NOW, 1)).total.homeCard, 1);
});

void test('a batch reports all unrecorded signals after three conflicts, or an unconfirmed write without a retry', async t => {
  const bucket = fakeBucket();
  const warn = t.mock.method(console, 'warn', () => {});
  let puts = 0;
  const always = { get: key => bucket.get(key), put: async () => { puts++; return null; } };
  assert.deepEqual(await Promise.all(Array.from({ length: 20 }, () => recordNoahHomeSignal(always, { kind: 'home_open' }, NOW))), Array(20).fill(false));
  assert.equal(puts, 3);
  assert.deepEqual(warn.mock.calls[0].arguments, ['noah_home_signals_unrecorded', { date: noahHomeSignalDate(NOW), events: 20 }]);
  const unconfirmed = { ...always, put: async () => { puts++; throw Error('response lost'); } };
  assert.equal(await recordNoahHomeSignal(unconfirmed, { kind: 'home_open' }, NOW), false);
  assert.equal(puts, 4);
  assert.deepEqual(warn.mock.calls[1].arguments, ['noah_home_signals_unconfirmed', { date: noahHomeSignalDate(NOW), events: 1 }]);
  assert.equal(await recordNoahHomeSignal(bucket, { kind: 'search' }, NOW), true);
});

void test('the reviewer report reads the last 14 days in Japan time', async () => {
  const bucket = fakeBucket();
  await recordNoahHomeSignal(bucket, { kind: 'home_open' }, NOW);
  await recordNoahHomeSignal(bucket, { kind: 'home_card' }, NOW);
  await recordNoahHomeSignal(bucket, { kind: 'search_zero', topic: 'life' }, NOW - 13 * 86_400_000);
  await recordNoahHomeSignal(bucket, { kind: 'search_zero', topic: 'life' }, NOW - 14 * 86_400_000); // 15 日前は入れない
  const report = await noahHomeSignalsReport(bucket, NOW);
  assert.equal(report.days.length, 14);
  assert.equal(report.days[0].date, '2026-12-11'); assert.equal(report.days.at(-1).date, '2026-11-28');
  assert.equal(report.days[0].cardRate, 1);
  assert.equal(report.total.searchZero, 1); assert.equal(report.total.zeroTopics.life, 1);
  assert.equal(await noahHomeSignalsReport(undefined, NOW), null);
  assert.equal(await noahHomeSignalsReport({ get: async () => { throw new Error('R2 down'); } }, NOW), null);
});

/** 偽物の時計と sessionStorage と送り先で、ブラウザ側の決まりを動かす。 */
function fakeBrowser() {
  const store = new Map(), sent = [], timers = new Map();
  let id = 0;
  const client = createNoahHomeSignalClient({
    storage: () => ({ getItem: key => store.has(key) ? store.get(key) : null, setItem: (key, value) => store.set(key, String(value)) }),
    send: body => sent.push(body),
    digest: async text => createHash('sha256').update(text).digest('hex'),
    setTimer: (run, ms) => { timers.set(++id, { run, ms }); return id; },
    clearTimer: timer => timers.delete(timer),
  });
  /** 待っている物を全部 2 秒たたせる。 */
  const elapse = async () => {
    const due = [...timers.values()]; timers.clear();
    for (const timer of due) { assert.equal(timer.ms, 2_000); timer.run(); }
    await new Promise(resolve => setImmediate(resolve));
  };
  return { client, store, sent, timers, elapse };
}

void test('the browser never sends the words that were typed', async () => {
  const { client, store, sent, timers, elapse } = fakeBrowser();
  client.searchSettled('  献立  ', 0);
  assert.equal(sent.length, 0, '2 秒待つまで送らない');
  await elapse();
  assert.equal(sent.length, 1);
  assert.deepEqual(JSON.parse(sent[0]), { kind: 'search_zero', topic: noahSearchTopic('献立') });
  assert.match(sent[0], /^\{"kind":"search_zero","topic":"[a-z]+"\}$/);
  assert.ok(Object.hasOwn(NOAH_PIN_TOPIC_LABELS, JSON.parse(sent[0]).topic));
  for (const value of [...store.values(), ...sent]) assert.ok(!value.includes('献立'), `言葉が残っています: ${value}`);
  const marks = JSON.parse(store.get(NOAH_HOME_SIGNAL_STORAGE.searches));
  assert.deepEqual(marks, [createHash('sha256').update('献立').digest('hex').slice(0, 12)]);

  // 同じ言葉は 1 回だけ。空は数えない。
  client.searchSettled('献立', 0); await elapse();
  client.searchSettled('   ', 0);
  assert.equal(timers.size, 0);
  assert.equal(sent.length, 1);

  // 打っている途中の言葉は捨てる（最後の言葉だけ）。
  client.searchSettled('か', 3); client.searchSettled('かい', 2); client.searchSettled('会計', 5);
  assert.equal(timers.size, 1);
  await elapse();
  assert.deepEqual(sent.slice(1).map(body => JSON.parse(body)), [{ kind: 'search' }]);
});

void test('home open and card tap are sent once per tab, and a tab sends at most 30', async () => {
  const { client, store, sent, elapse } = fakeBrowser();
  client.homeOpen(); client.homeOpen(); client.homeCard(); client.homeCard();
  assert.deepEqual(sent.map(body => JSON.parse(body)), [{ kind: 'home_open' }, { kind: 'home_card' }]);
  assert.equal(store.get(NOAH_HOME_SIGNAL_STORAGE.open), '1'); assert.equal(store.get(NOAH_HOME_SIGNAL_STORAGE.card), '1');
  for (let index = 0; index < 60; index++) { client.searchSettled(`word ${index}`, 1); await elapse(); }
  assert.equal(sent.length, NOAH_HOME_SIGNAL_LIMITS.sendsPerTab);
  assert.ok(JSON.parse(store.get(NOAH_HOME_SIGNAL_STORAGE.searches)).length <= NOAH_HOME_SIGNAL_LIMITS.searches);

  // 50 個を超えたら、古い方から捨てる。
  const many = fakeBrowser();
  many.store.set(NOAH_HOME_SIGNAL_STORAGE.sent, '-1000');
  for (let index = 0; index < 55; index++) { many.client.searchSettled(`q${index}`, 1); await many.elapse(); }
  assert.equal(JSON.parse(many.store.get(NOAH_HOME_SIGNAL_STORAGE.searches)).length, 50);
});

void test('without sessionStorage nothing is sent', async () => {
  const sent = [];
  const client = createNoahHomeSignalClient({
    storage: () => { throw new Error('SecurityError'); }, send: body => sent.push(body),
    digest: async () => 'x', setTimer: run => { run(); return 1; }, clearTimer: () => undefined,
  });
  client.homeOpen(); client.homeCard(); client.searchSettled('献立', 0);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(sent.length, 0);
  const none = createNoahHomeSignalClient({ storage: () => null, send: body => sent.push(body), digest: async () => 'x', setTimer: run => { run(); return 1; }, clearTimer: () => undefined });
  none.homeOpen(); none.searchSettled('x', 0);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(sent.length, 0);
});

void test('the component, the route and the reviewer page are wired as the spec says', () => {
  const component = readFileSync(new URL('../components/noah-home-signals.tsx', import.meta.url), 'utf8');
  assert.match(component, /export function NoahHomeSignals\(\): null/);
  assert.match(component, /export function noahSearchSettled\(query: string, total: number\): void/);
  assert.match(component, /sendBeacon/);
  assert.match(component, /type: 'application\/json'/);
  assert.match(component, /keepalive: true, credentials: 'omit'/);
  assert.match(component, /addEventListener\('click', onClick, true\)/);
  assert.match(component, /removeEventListener\('click', onClick, true\)/);
  assert.match(component, /closest\('#noah-collection'\)/);
  const route = readFileSync(new URL('../app/api/noah/home-signal/route.ts', import.meta.url), 'utf8');
  assert.match(route, /createNoahHomeSignalApi\(\{ bucket, now: Date\.now, waitUntil \}\)/);
  assert.doesNotMatch(route, /requestUser|authenticate|get\('cookie'\)|cf-connecting-ip/i);
  const server = readFileSync(new URL('../lib/noah-home-signals-server.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(server, /from 'cloudflare:workers'|get\('cookie'\)|cf-connecting-ip|x-forwarded-for/i);
  // 審査者だけの集計にだけ出す（公開の集計には入れない）。
  const stats = readFileSync(new URL('../lib/noah-stats-server.ts', import.meta.url), 'utf8');
  assert.match(stats, /intake, homeSignals \}/);
  assert.doesNotMatch(stats.slice(stats.indexOf('noahPublicStatsServer'), stats.indexOf('noahStatsServer(now')), /homeSignals/);
  const report = readFileSync(new URL('../components/noah-stats-report.tsx', import.meta.url), 'utf8');
  assert.match(report, /report\.homeSignals && <NoahHomeSignalsSection/);
  // 新しい言葉には、5 つの訳がある。
  const section = report.slice(report.indexOf('function NoahHomeSignalsSection'), report.indexOf('function NoahStatsOverview'));
  const texts = [...section.matchAll(/NoahText text=\{'([^']+)'\}/g)].map(match => match[1]);
  assert.ok(texts.length >= 10);
  for (const text of texts.filter(text => text !== '件数' && text !== '検索')) {
    assert.ok(Object.hasOwn(NOAH_HOME_SIGNALS_MESSAGES, text), `訳がありません: ${text}`);
  }
  for (const [ja, row] of Object.entries(NOAH_HOME_SIGNALS_MESSAGES)) {
    assert.equal(row.length, 5, ja);
    const holes = [...ja.matchAll(/\{(\w+)\}/g)].map(match => match[1]).sort();
    for (const text of row) assert.deepEqual([...text.matchAll(/\{(\w+)\}/g)].map(match => match[1]).sort(), holes, `${ja} → ${text}`);
  }
});
