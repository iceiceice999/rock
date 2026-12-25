// 公開の表の入口（GET /api/noah/pain-ledger?view=open）と、同意の取り消し（W-noah-data-commons-2・3）。D1 の代わりにメモリの SQLite を使う。通信しない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createNoahOpenPainCache, createNoahPainLedgerApi, noahOpenDataEnabled, noahPainPerson } from '../lib/noah-pain-ledger.ts';
import { NOAH_OPEN_DATA_LIMITS, NOAH_OPEN_DATA_TERMS, noahDataUses } from '../lib/noah-open-data.ts';
import { noahPartCapability } from '../lib/noah-part-cards.ts';
import { ownerScopeFor, OWNER_SCOPE_HEADER } from '../lib/owner-intent.ts';
import { painDatabase } from './fixtures/noah/pain-db.mjs';

const origin = 'https://avoado.si';
const START = Date.parse('2026-12-25T12:34:56+09:00');
const DAY = Date.parse('2026-12-25T00:00:00+09:00');
// 今あるカードから、型と道を取る（カードに無い物は表に出ないため）。
const place = [...new Map(JSON.parse(readFileSync(new URL('../data/noah-part-cards.json', import.meta.url), 'utf8')).cards
  .map((card) => [noahPartCapability(card)?.produces, `${card.server}#${card.tool}`]).filter(([want]) => want))].map(([want, routeKey]) => ({ want, routeKey }))[0];

function setup(t, options = {}) {
  const base = painDatabase(t);
  const clock = { now: START };
  const api = createNoahPainLedgerApi({
    authenticate: async (request) => { const owner = request.headers.get('x-test-owner'); if (!owner) throw Error('UNAUTHORIZED'); return owner; },
    bucket: null, db: base.db, minPeople: 3, openData: true, now: () => clock.now, ...options,
  });
  const post = async (owner, body, headers = {}) => api(new Request(`${origin}/api/noah/pain-ledger`, {
    method: 'POST', body: JSON.stringify(body),
    headers: { origin, 'content-type': 'application/json', 'x-test-owner': owner, [OWNER_SCOPE_HEADER]: await ownerScopeFor(owner), ...headers },
  }));
  const record = (owner, over = {}) => post(owner, { ...place, accepted: true, expectedMinor: 0, openConsent: true, ...over });
  const open = (query = '') => api(new Request(`${origin}/api/noah/pain-ledger?view=open${query}`));
  const nextTable = () => { clock.now += NOAH_OPEN_DATA_LIMITS.cacheMs; };
  return { ...base, clock, api, post, record, open, nextTable };
}

void test('設定 NOAH_OPEN_DATA は既定で閉。閉じている間は 404 で、DB も引かない', async (t) => {
  for (const value of [undefined, '', 'off', 'true', '1', 'ON']) assert.equal(noahOpenDataEnabled({ NOAH_OPEN_DATA: value }), false, String(value));
  assert.equal(noahOpenDataEnabled({ NOAH_OPEN_DATA: 'on' }), true);
  for (const openData of [undefined, false]) {
    const f = setup(t, { openData });
    assert.equal((await f.open()).status, 404);
    assert.equal(f.queries.length, 0);
  }
  const nowhere = createNoahPainLedgerApi({ authenticate: async () => 'x', bucket: null });
  assert.equal((await nowhere(new Request(`${origin}/api/noah/pain-ledger?view=open`))).status, 404);
  const route = readFileSync(new URL('../app/api/noah/pain-ledger/route.ts', import.meta.url), 'utf8');
  assert.match(route, /minPeople: NOAH_OPEN_DATA_LIMITS\.minPeople, openData: noahOpenDataEnabled\(config\)/u, '本番の入口が、下限と切り替えを渡している');
});

void test('2 人の行は出ない。同意の無い人は数えない。3 人目が同意して初めて出る', async (t) => {
  const f = setup(t);
  await f.record('owner-1');
  await f.record('owner-2', { accepted: false });
  await f.record('owner-3', { openConsent: false });
  await f.post('owner-4', { ...place, accepted: true, expectedMinor: 0 });
  assert.deepEqual(await (await f.open()).json(), { rows: [], period: { from: null, to: null }, terms: NOAH_OPEN_DATA_TERMS, generatedAt: START });
  await f.record('owner-5');
  f.nextTable();
  assert.deepEqual(await (await f.open()).json(), {
    rows: [{ want: place.want, people: 3, routes: [{ routeKey: place.routeKey, people: 3, accepted: 2, rejected: 1 }] }],
    period: { from: DAY, to: DAY }, terms: NOAH_OPEN_DATA_TERMS, generatedAt: START + NOAH_OPEN_DATA_LIMITS.cacheMs,
  });
});

void test('応答に、本人の id・人の印・メールの形の文字列が 0 件', async (t) => {
  const f = setup(t);
  const owners = ['owner-1@example.com', 'owner-2@example.com', 'owner-3@example.com'];
  for (const owner of owners) {
    await f.record(owner);
    await f.record(owner, { routeKey: 'call-me@example.com' });
  }
  const text = await (await f.open()).text();
  assert.equal(JSON.parse(text).rows.length, 1);
  assert.doesNotMatch(text, /[^\s"@]+@[^\s"@]+\.[a-z]+/iu);
  assert.doesNotMatch(text, /[a-f0-9]{64}/u);
  for (const owner of owners) assert.ok(!text.includes(await noahPainPerson(owner)));
});

void test('同意の取り消し: その人の全部の行から消え、次の集計に入らない。2 回押しても同じ。記録は残る', async (t) => {
  const f = setup(t);
  for (const owner of ['owner-1', 'owner-2', 'owner-3', 'owner-4']) await f.record(owner);
  await f.record('owner-1', { routeKey: 'another-route' });
  assert.equal((await (await f.open()).json()).rows[0].people, 4);
  const body = { action: 'withdraw-open-consent' };
  for (let i = 0; i < 2; i++) {
    const response = await f.post('owner-1', body);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { withdrawn: true });
  }
  assert.equal(f.count(), 5);
  assert.equal(f.sql.prepare('SELECT count(*) AS n FROM noah_pain_records WHERE open_consent_version IS NOT NULL').get().n, 3, 'ほかの人の同意は変えない');
  f.nextTable();
  assert.equal((await (await f.open()).json()).rows[0].people, 3);
  await f.post('owner-2', body);
  f.nextTable();
  assert.deepEqual((await (await f.open()).json()).rows, []);
});

void test('取り消しの確かめは、記録と同じ: 別の Origin・JSON でない・サインインなし・アカウント違い・余計な項目', async (t) => {
  const f = setup(t);
  await f.record('owner-1');
  const body = { action: 'withdraw-open-consent' };
  assert.equal((await f.post('owner-1', body, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await f.post('owner-1', body, { 'content-type': 'text/plain' })).status, 415);
  assert.equal((await f.post('owner-1', body, { 'x-test-owner': '' })).status, 401);
  assert.equal((await f.post('owner-1', body, { [OWNER_SCOPE_HEADER]: 'other' })).status, 409);
  assert.equal((await f.post('owner-1', { ...body, person: 'x' })).status, 400);
  assert.equal((await f.post('owner-1', { action: 'other' })).status, 400);
  assert.equal(f.sql.prepare('SELECT count(*) AS n FROM noah_pain_records WHERE open_consent_version IS NOT NULL').get().n, 1);
});

void test('10 分の間は、何回見ても DB を引くのは 1 回（リクエストごとに入口を作り直しても）', async (t) => {
  const openCache = createNoahOpenPainCache();
  const f = setup(t, { openCache });
  for (const owner of ['owner-1', 'owner-2', 'owner-3']) await f.record(owner);
  f.queries.length = 0;
  for (let i = 0; i < 20; i++) {
    const api = createNoahPainLedgerApi({ authenticate: async () => 'x', bucket: null, db: f.db, openData: true, openCache, now: () => f.clock.now });
    assert.equal((await (await api(new Request(`${origin}/api/noah/pain-ledger?view=open`))).json()).rows.length, 1);
    f.clock.now += 29_000;
  }
  assert.equal(f.queries.length, 1);
  f.nextTable();
  await f.open();
  assert.equal(f.queries.length, 2);
});

void test('集計に失敗した時: 前の表とその日時に stale を付ける。前の表も無ければ 503', async (t) => {
  const f = setup(t);
  for (const owner of ['owner-1', 'owner-2', 'owner-3']) await f.record(owner);
  f.hooks.fail = () => true;
  assert.equal((await f.open()).status, 503);
  f.hooks.fail = undefined;
  // 前の表が無い時も、失敗のすぐ後は DB を引かずに 503。待ちが明けたら作る。
  f.queries.length = 0;
  assert.equal((await f.open()).status, 503);
  f.clock.now += 9_999;
  assert.equal((await f.open()).status, 503);
  assert.equal(f.queries.length, 0, '失敗のすぐ後の 2 回目は、DB を引かない');
  f.clock.now += 1;
  const good = await (await f.open()).json();
  f.hooks.fail = () => true;
  f.nextTable();
  assert.deepEqual(await (await f.open()).json(), { ...good, stale: true });
  f.queries.length = 0;
  assert.equal((await (await f.open()).json()).stale, true);
  assert.equal(f.queries.length, 0, '失敗のすぐ後に、続けて引かない');
  f.hooks.fail = undefined;
  f.clock.now += 10_000;
  const fresh = await (await f.open()).json();
  assert.equal(fresh.stale, undefined);
  assert.equal(fresh.generatedAt, f.clock.now);
});

void test('1 回に 500 行まで。続きの印で、重なりも抜けもなく残りが取れる。印の形が違えば 400', async (t) => {
  // 今のカードの型は 500 に満たないので、作り終えた表（人数の多い順、同じ人数なら型の順）を置き場所に入れて確かめる。
  const rows = Array.from({ length: 600 }, (_, i) => ({ want: `out-${String(i % 200).padStart(3, '0')}-${Math.floor(i / 200)}`, people: 5 - Math.floor(i / 200), routes: [] }));
  const openCache = createNoahOpenPainCache();
  openCache.table = { rows, period: { from: DAY, to: DAY }, generatedAt: START };
  const f = setup(t, { openCache });
  const first = await (await f.open()).json();
  assert.equal(first.rows.length, 500);
  const second = await (await f.open(`&cursor=${encodeURIComponent(first.next)}`)).json();
  assert.equal(second.rows.length, 100);
  assert.equal(second.next, undefined);
  assert.deepEqual([...first.rows, ...second.rows], rows);
  for (const cursor of ['', 'x', '3~BAD', '-1~out-a']) assert.equal((await f.open(`&cursor=${encodeURIComponent(cursor)}`)).status, 400, cursor);
});

void test('uses=1 の時だけ、1 枚目に「こう使えます」の文が全部入る。文に人の印は無く、10 分の間は作り直さない', async (t) => {
  const f = setup(t);
  const owners = ['owner-1@example.com', 'owner-2@example.com', 'owner-3@example.com'];
  for (const owner of owners) await f.record(owner);
  f.queries.length = 0;
  assert.equal('uses' in await (await f.open()).json(), false, '保存する表の形は変えない');
  const text = await (await f.open('&uses=1')).text();
  const { rows, uses } = JSON.parse(text);
  assert.deepEqual(uses, noahDataUses(rows, undefined, Infinity));
  assert.deepEqual(uses.map(({ kind, want, routeKeys }) => ({ kind, want, routeKeys })), [{ kind: 'solved', want: place.want, routeKeys: [place.routeKey] }]);
  assert.doesNotMatch(text, /[^\s"@]+@[^\s"@]+\.[a-z]+/iu);
  assert.doesNotMatch(text, /[a-f0-9]{64}/u);
  for (const owner of owners) assert.ok(!text.includes(await noahPainPerson(owner)));
  assert.equal(f.queries.length, 1);
  assert.equal('uses' in await (await f.open(`&uses=1&cursor=${encodeURIComponent('9~out-a')}`)).json(), false, '続きには入れない');
});

void test('uses は、画面に出す 3 つで切らずに、全部を返す。集計が止まった時も、前の文を返す', async (t) => {
  const openCache = createNoahOpenPainCache();
  const f = setup(t, { openCache });
  const places = [...new Map(JSON.parse(readFileSync(new URL('../data/noah-part-cards.json', import.meta.url), 'utf8')).cards
    .map((card) => [noahPartCapability(card)?.produces, `${card.server}#${card.tool}`]).filter(([want]) => want))].slice(0, 5);
  for (const [want, routeKey] of places) for (const owner of ['owner-1', 'owner-2', 'owner-3']) await f.record(owner, { want, routeKey, accepted: false });
  const first = await (await f.open('&uses=1')).json();
  assert.equal(first.uses.length, 5);
  assert.equal(openCache.table.uses.length, 5, '文は、集計と一緒に置く');
  f.hooks.fail = () => true;
  f.nextTable();
  assert.deepEqual(await (await f.open('&uses=1')).json(), { ...first, stale: true });
});

void test('同時に 50 回見ても、DB を引くのは 1 回。失敗した時も 1 回で、全員が 503', async (t) => {
  const f = setup(t);
  for (const owner of ['owner-1', 'owner-2', 'owner-3']) await f.record(owner);
  const crowd = () => Promise.all(Array.from({ length: 50 }, () => f.open()));
  f.queries.length = 0;
  f.hooks.fail = () => true;
  assert.deepEqual([...new Set((await crowd()).map((response) => response.status))], [503]);
  assert.equal(f.queries.length, 1);
  f.hooks.fail = undefined;
  f.clock.now += 10_000;
  f.queries.length = 0;
  const bodies = await Promise.all((await crowd()).map((response) => response.json()));
  assert.equal(f.queries.length, 1);
  for (const body of bodies) assert.deepEqual(body, bodies[0]);
  assert.equal(bodies[0].rows[0].people, 3);
});

void test('作っている人が途中で消えても、待つ人は打ち切られて 503 になり、待ちが明けたら次の人が作り直す', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const f = setup(t, { openCache: { table: null, retryAt: START + 10_000, making: new Promise(() => {}) } });
  const waiting = f.open();
  await new Promise((resolve) => setImmediate(resolve));
  t.mock.timers.tick(10_000);
  assert.equal((await waiting).status, 503);
  assert.equal(f.queries.length, 0);
  f.clock.now += 10_000;
  assert.equal((await f.open()).status, 200);
});

void test('昨日は同意あり・消えた、今日は同意なし・消えなかった: 公開の表の人数に入らない。もう一度同意すれば入る', async (t) => {
  const f = setup(t);
  for (const owner of ['owner-1', 'owner-2', 'owner-3', 'owner-4']) await f.record(owner);
  f.clock.now += 86_400_000;
  await f.record('owner-4', { accepted: false, openConsent: false });
  assert.deepEqual((await (await f.open()).json()).rows[0].routes, [{ routeKey: place.routeKey, people: 3, accepted: 3, rejected: 0 }]);
  await f.record('owner-3', { openConsent: undefined });
  f.nextTable();
  assert.deepEqual((await (await f.open()).json()).rows, [], '同意が残るのは 2 人なので、行ごと消える');
  f.clock.now += 86_400_000;
  await f.record('owner-4', { accepted: false });
  const back = await (await f.open()).json();
  assert.deepEqual(back.rows[0].routes, [{ routeKey: place.routeKey, people: 3, accepted: 2, rejected: 1 }]);
  assert.deepEqual(back.period, { from: DAY, to: DAY + 2 * 86_400_000 });
});
