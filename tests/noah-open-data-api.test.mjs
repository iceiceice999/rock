// 公開の表の入口（GET /api/noah/pain-ledger?view=open）と、同意の取り消し（W-noah-data-commons-2・3）。D1 の代わりにメモリの SQLite を使う。通信しない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NOAH_PAIN_MINE_ROWS, createNoahOpenPainCache, createNoahPainLedgerApi, noahOpenDataEnabled, noahPainPerson } from '../lib/noah-pain-ledger.ts';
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
  // 画面と同じく、最後の返事で受け取った epoch を次の送信に付ける。over.epoch で、古い画面からの送信を作れる。
  const epochs = new Map();
  const record = async (owner, over = {}) => {
    const response = await post(owner, { ...place, accepted: true, expectedMinor: 0, openConsent: true, epoch: epochs.get(owner) ?? 0, ...over });
    if (response.ok) epochs.set(owner, (await response.clone().json()).epoch);
    return response;
  };
  const open = (query = '') => api(new Request(`${origin}/api/noah/pain-ledger?view=open${query}`));
  const nextTable = () => { clock.now += NOAH_OPEN_DATA_LIMITS.cacheMs; };
  // 表を作るための読み取り（重い方）と、同意の版の読み取り（軽い方）の数。
  const made = () => base.queries.filter((query) => query.includes('FROM noah_pain_records AS record')).length;
  const versions = () => base.queries.filter((query) => query.includes('sum(epoch)')).length;
  const people = async () => (await (await open()).json()).rows[0]?.people ?? 0;
  return { ...base, clock, api, post, record, open, nextTable, made, versions, people };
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

void test('W-3 (e)(f) 同意の取り消し: 10 分の間でも、次の読み取りから消える。2 回押しても同じ。記録は残る', async (t) => {
  const f = setup(t);
  for (const owner of ['owner-1', 'owner-2', 'owner-3', 'owner-4']) await f.record(owner);
  await f.record('owner-1', { routeKey: 'another-route' });
  assert.equal((await (await f.open()).json()).rows[0].people, 4);
  const body = { action: 'withdraw-open-consent' };
  for (let i = 0; i < 2; i++) {
    const response = await f.post('owner-1', body);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { withdrawn: true, epoch: i + 1 });
  }
  assert.equal(f.count(), 5);
  assert.equal(f.sql.prepare('SELECT count(*) AS n FROM noah_pain_records WHERE open_consent_version IS NOT NULL').get().n, 3, 'ほかの人の同意は変えない');
  // 時計は進めていない。置いた結果（4 人）は出ない。
  assert.equal(await f.people(), 3);
  await f.post('owner-2', body);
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

void test('同意の版が同じなら、10 分の間は、何回見ても集計は 1 回（リクエストごとに入口を作り直しても）。版は毎回引く', async (t) => {
  const openCache = createNoahOpenPainCache();
  const f = setup(t, { openCache });
  for (const owner of ['owner-1', 'owner-2', 'owner-3']) await f.record(owner);
  f.queries.length = 0;
  for (let i = 0; i < 20; i++) {
    const api = createNoahPainLedgerApi({ authenticate: async () => 'x', bucket: null, db: f.db, openData: true, openCache, now: () => f.clock.now });
    assert.equal((await (await api(new Request(`${origin}/api/noah/pain-ledger?view=open`))).json()).rows.length, 1);
    f.clock.now += 29_000;
  }
  assert.equal(f.made(), 1);
  assert.equal(f.versions(), 20);
  assert.equal(f.queries.length, 21);
  f.nextTable();
  await f.open();
  assert.equal(f.made(), 2);
});

const tableOnly = (query) => query.includes('FROM noah_pain_records AS record');

void test('集計に失敗した時: 同意の版が同じなら、前の表とその日時に stale を付ける。前の表も無ければ 503', async (t) => {
  const f = setup(t);
  for (const owner of ['owner-1', 'owner-2', 'owner-3']) await f.record(owner);
  f.hooks.fail = tableOnly;
  const failed = await f.open();
  assert.equal(failed.status, 503);
  assert.deepEqual(await failed.json(), { error: '今は表を出せません。' });
  f.hooks.fail = undefined;
  // 前の表が無い時も、失敗のすぐ後は集計を引かずに 503。待ちが明けたら作る。
  f.queries.length = 0;
  assert.equal((await f.open()).status, 503);
  f.clock.now += 9_999;
  assert.equal((await f.open()).status, 503);
  assert.equal(f.made(), 0, '失敗のすぐ後の 2 回目は、集計を引かない');
  f.clock.now += 1;
  const good = await (await f.open()).json();
  f.hooks.fail = tableOnly;
  f.nextTable();
  assert.deepEqual(await (await f.open()).json(), { ...good, stale: true });
  f.queries.length = 0;
  assert.equal((await (await f.open()).json()).stale, true);
  assert.equal(f.made(), 0, '失敗のすぐ後に、続けて引かない');
  f.hooks.fail = undefined;
  f.clock.now += 10_000;
  const fresh = await (await f.open()).json();
  assert.equal(fresh.stale, undefined);
  assert.equal(fresh.generatedAt, f.clock.now);
});

void test('同意の版が違う時に集計が失敗したら、前の表を出さずに 503。失敗の後の待ちの間も出さない', async (t) => {
  const f = setup(t);
  for (const owner of ['owner-1', 'owner-2', 'owner-3', 'owner-4']) await f.record(owner);
  assert.equal(await f.people(), 4);
  f.hooks.fail = tableOnly;
  f.nextTable();
  assert.equal((await (await f.open()).json()).stale, true, '版が同じ間は、前の表');
  await f.post('owner-1', { action: 'withdraw-open-consent' });
  for (const wait of [0, 1, 10_000]) {
    f.clock.now += wait;
    const response = await f.open();
    assert.equal(response.status, 503, `${wait}`);
    assert.deepEqual(await response.json(), { error: '今は表を出せません。' });
  }
  f.hooks.fail = undefined;
  f.clock.now += 10_000;
  assert.equal(await f.people(), 3);
});

void test('同意の版を読めない時は、10 分の間でも前の表を出さずに 503。読めたら、すぐに元へ戻る', async (t) => {
  const f = setup(t);
  for (const owner of ['owner-1', 'owner-2', 'owner-3']) await f.record(owner);
  const good = await (await f.open()).json();
  f.hooks.fail = (query) => query.includes('sum(epoch)');
  const response = await f.open();
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: '今は表を出せません。' });
  f.hooks.fail = undefined;
  assert.deepEqual(await (await f.open()).json(), good);
});

void test('表を作っている間に取り消された時: 後から見た人は、その 1 回を分け合わず、置いた結果も使わない', async (t) => {
  const f = setup(t);
  for (const owner of ['owner-1', 'owner-2', 'owner-3', 'owner-4']) await f.record(owner);
  // 1 人目の集計だけ、記録を読んだ後の返事を止める。
  let release, held = false;
  const gate = new Promise((resolve) => { release = resolve; });
  const db = { ...f.db, prepare(query) {
    const statement = f.db.prepare(query);
    if (!tableOnly(query) || held) return statement;
    held = true;
    return { ...statement, async all() { const result = await statement.all(); await gate; return result; } };
  } };
  const api = createNoahPainLedgerApi({ authenticate: async () => 'x', bucket: null, db, openData: true, now: () => f.clock.now });
  const see = () => api(new Request(`${origin}/api/noah/pain-ledger?view=open`));
  const first = see();
  await new Promise((resolve) => setImmediate(resolve));
  assert.ok(held);
  await f.post('owner-1', { action: 'withdraw-open-consent' });
  assert.equal((await (await see()).json()).rows[0].people, 3);
  release();
  await first;
  f.queries.length = 0;
  assert.equal((await (await see()).json()).rows[0].people, 3, '遅れて終わった古い表が、新しい表を上書きしない');
  assert.equal(f.made(), 0);
});

void test('1 回に 500 行まで。続きの印で、重なりも抜けもなく残りが取れる。印の形が違えば 400', async (t) => {
  // 今のカードの型は 500 に満たないので、作り終えた表（人数の多い順、同じ人数なら型の順）を置き場所に入れて確かめる。
  const rows = Array.from({ length: 600 }, (_, i) => ({ want: `out-${String(i % 200).padStart(3, '0')}-${Math.floor(i / 200)}`, people: 5 - Math.floor(i / 200), routes: [] }));
  const openCache = createNoahOpenPainCache();
  openCache.made = { consent: 0, table: { rows, uses: [], period: { from: DAY, to: DAY }, generatedAt: START } };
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
  assert.equal(f.made(), 1);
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
  assert.equal(openCache.made.table.uses.length, 5, '文は、集計と一緒に置く');
  f.hooks.fail = tableOnly;
  f.nextTable();
  assert.deepEqual(await (await f.open('&uses=1')).json(), { ...first, stale: true });
});

void test('同時に 50 回見ても、集計は 1 回。失敗した時も 1 回で、全員が 503', async (t) => {
  const f = setup(t);
  for (const owner of ['owner-1', 'owner-2', 'owner-3']) await f.record(owner);
  const crowd = () => Promise.all(Array.from({ length: 50 }, () => f.open()));
  f.queries.length = 0;
  f.hooks.fail = tableOnly;
  assert.deepEqual([...new Set((await crowd()).map((response) => response.status))], [503]);
  assert.equal(f.made(), 1);
  f.hooks.fail = undefined;
  f.clock.now += 10_000;
  f.queries.length = 0;
  const bodies = await Promise.all((await crowd()).map((response) => response.json()));
  assert.equal(f.made(), 1);
  for (const body of bodies) assert.deepEqual(body, bodies[0]);
  assert.equal(bodies[0].rows[0].people, 3);
});

void test('作っている人が途中で消えても、待つ人は打ち切られて 503 になり、待ちが明けたら次の人が作り直す', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const f = setup(t, { openCache: { made: null, attempt: { consent: 0, retryAt: START + 10_000, making: new Promise(() => {}) } } });
  const waiting = f.open();
  await new Promise((resolve) => setImmediate(resolve));
  t.mock.timers.tick(10_000);
  assert.equal((await waiting).status, 503);
  assert.equal(f.made(), 0);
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
  assert.deepEqual((await (await f.open()).json()).rows, [], '同意が残るのは 2 人なので、行ごと消える');
  f.clock.now += 86_400_000;
  await f.record('owner-4', { accepted: false });
  const back = await (await f.open()).json();
  assert.deepEqual(back.rows[0].routes, [{ routeKey: place.routeKey, people: 3, accepted: 2, rejected: 1 }]);
  assert.deepEqual(back.period, { from: DAY, to: DAY + 2 * 86_400_000 });
});

// ---- 同意は最後の送信の印に従う（W-noah-data-commons-2・R-noah-data-commons-13） ----
const consents = (f) => f.sql.prepare('SELECT count(*) AS n FROM noah_pain_records WHERE open_consent_version IS NOT NULL').get().n;
const epochRow = async (f, owner) => ({ ...f.sql.prepare('SELECT epoch, erase_epoch FROM noah_pain_consent_epochs WHERE person = ?').get(await noahPainPerson(owner)) });
const mineReply = (f, owner, query = '') => f.api(new Request(`${origin}/api/noah/pain-ledger?view=mine${query}`, { headers: { 'x-test-owner': owner } }));
const mineOf = async (f, owner, query) => (await mineReply(f, owner, query)).json();
const TODAY = '2026-12-25';

void test('W-2 (a) 印あり → 印なしで押すと、同意が残らない。10 分の間でも、次の読み取りから外れる', async (t) => {
  const f = setup(t);
  for (const owner of ['owner-1', 'owner-2', 'owner-3']) await f.record(owner);
  assert.equal(await f.people(), 3);
  assert.equal((await (await f.record('owner-3', { openConsent: undefined })).json()).epoch, 1);
  assert.equal(consents(f), 2);
  assert.equal(await f.people(), 0);
  // 外れる同意がもう無い時は、数を増やさない。
  assert.equal((await (await f.record('owner-3', { openConsent: false })).json()).epoch, 1);
  assert.deepEqual(await epochRow(f, 'owner-3'), { epoch: 1, erase_epoch: 0 });
  await f.record('owner-3');
  f.nextTable(); // 足す側は、今までどおり次の集計（10 分）から。
  assert.equal(await f.people(), 3, '新しい epoch で同意し直せば戻る');
});

void test('W-2 (b) 取り消した後に、前の送信をもう 1 度送っても、記録はするが同意に戻らない', async (t) => {
  const f = setup(t);
  for (const owner of ['owner-1', 'owner-2', 'owner-3']) await f.record(owner);
  await f.post('owner-1', { action: 'withdraw-open-consent' });
  const again = await f.record('owner-1', { epoch: 0, accepted: false });
  assert.equal(again.status, 200);
  assert.equal((await again.json()).epoch, 1);
  assert.deepEqual((await mineOf(f, 'owner-1')).records, [{ ...place, day: TODAY, accepted: false, open: false }]);
  // epoch の無い前の画面からの送信も 0 と読む。
  await f.record('owner-1', { epoch: undefined });
  assert.equal(consents(f), 2);
  assert.equal(await f.people(), 0);
  // まだ来ていない大きい epoch でも、同意は残らない。
  for (const epoch of [2, 3, Number.MAX_SAFE_INTEGER]) await f.record('owner-1', { epoch });
  assert.equal(consents(f), 2);
  assert.equal((await f.record('owner-1', { epoch: 1 })).status, 200);
  assert.equal(consents(f), 3);
  // 同意がある時に、次の番号を先回りして送っても、同意なしで上書きされる。
  await f.record('owner-1', { epoch: 2 });
  assert.equal(consents(f), 2);
  assert.equal(await f.people(), 0);
  assert.equal((await f.record('owner-1', { epoch: -1 })).status, 400);
  assert.equal((await f.record('owner-1', { epoch: 1.5 })).status, 400);
});

void test('同意し直した後に、前の画面の送信が遅れて届いた時も、同意は外れ、置いた結果も使わない', async (t) => {
  const f = setup(t);
  for (const owner of ['owner-1', 'owner-2', 'owner-3']) await f.record(owner);
  await f.post('owner-1', { action: 'withdraw-open-consent' });
  await f.record('owner-1', { epoch: 1 });
  assert.equal(await f.people(), 3);
  await f.record('owner-1', { epoch: 0 });
  assert.equal(await f.people(), 0);
});

void test('W-2 (c) 消した記録が、前の送信のやり直しで戻らない（409）。2 回押しても同じ。新しい epoch なら記録できる', async (t) => {
  const f = setup(t);
  for (const owner of ['owner-1', 'owner-2', 'owner-3']) await f.record(owner);
  assert.equal(await f.people(), 3);
  const body = { action: 'delete-record', ...place, day: TODAY };
  for (const epoch of [1, 2]) {
    const response = await f.post('owner-1', body);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { deleted: true, epoch });
    assert.equal(f.count(), 2);
  }
  assert.deepEqual(await epochRow(f, 'owner-1'), { epoch: 2, erase_epoch: 2 });
  assert.equal(await f.people(), 0, '次の読み取りから外れる');
  for (const over of [{ epoch: 0 }, { epoch: 1 }, { epoch: undefined }, { epoch: 1, openConsent: undefined }]) {
    const response = await f.record('owner-1', over), answer = await response.json();
    assert.equal(response.status, 409);
    assert.match(answer.error, /画面を開き直してください/u);
    assert.deepEqual([answer.stale, answer.epoch], [true, 2]);
  }
  assert.equal(f.count(), 2);
  assert.equal((await f.record('owner-1', { epoch: 2 })).status, 200);
  assert.equal(f.count(), 3);
  assert.equal(consents(f), 3);
});

void test('取り消しと消去を見分ける: 消去の後に取り消した人の、間の送信は、記録はして同意なし', async (t) => {
  const f = setup(t);
  await f.record('owner-1');
  await f.post('owner-1', { action: 'delete-record', ...place, day: TODAY });
  await f.post('owner-1', { action: 'withdraw-open-consent' });
  assert.deepEqual(await epochRow(f, 'owner-1'), { epoch: 2, erase_epoch: 1 });
  assert.equal((await f.record('owner-1', { epoch: 0 })).status, 409);
  assert.equal((await f.record('owner-1', { epoch: 1 })).status, 200);
  assert.deepEqual([f.count(), consents(f)], [1, 0]);
});

void test('W-2 (d) ほかの人の記録は消せない。同じ人の、ほかの日・ほかの道も残る。消去の確かめは記録と同じ', async (t) => {
  const f = setup(t);
  await f.record('owner-1');
  await f.record('owner-2');
  await f.record('owner-1', { routeKey: 'another-route' });
  f.clock.now += 86_400_000;
  await f.record('owner-1');
  const body = { action: 'delete-record', ...place, day: TODAY };
  assert.equal((await f.post('owner-3', body)).status, 200, '行が無い人が押しても成功で、何も消えない');
  assert.equal(f.count(), 4);
  for (const [over, headers, status] of [[{ person: await noahPainPerson('owner-2') }, {}, 400], [{ day: '2026-12-5' }, {}, 400], [{ day: undefined }, {}, 400], [{ want: 'BAD' }, {}, 400], [{ routeKey: 'x' }, {}, 400],
    [{}, { origin: 'https://evil.example' }, 403], [{}, { 'x-test-owner': '' }, 401], [{}, { [OWNER_SCOPE_HEADER]: 'other' }, 409]])
    assert.equal((await f.post('owner-1', { ...body, ...over }, headers)).status, status, JSON.stringify([over, headers]));
  assert.equal(f.count(), 4);
  await f.post('owner-1', body);
  const left = f.sql.prepare('SELECT person, route_key AS routeKey, day FROM noah_pain_records ORDER BY day, route_key').all().map((row) => ({ ...row }));
  const one = await noahPainPerson('owner-1'), two = await noahPainPerson('owner-2');
  const expected = [{ person: two, routeKey: place.routeKey, day: TODAY }, { person: one, routeKey: 'another-route', day: TODAY }, { person: one, routeKey: place.routeKey, day: '2026-12-26' }];
  const key = (row) => JSON.stringify(row);
  assert.deepEqual(new Set(left.map(key)), new Set(expected.map(key)));
});

void test('後の日の印なしの答えを消しても、前の日の同意は戻らない', async (t) => {
  const f = setup(t);
  for (const owner of ['owner-1', 'owner-2', 'owner-3']) await f.record(owner);
  f.clock.now += 86_400_000;
  await f.record('owner-1', { openConsent: false });
  await f.post('owner-1', { action: 'delete-record', ...place, day: '2026-12-26' });
  assert.equal(await f.people(), 0);
  assert.deepEqual((await mineOf(f, 'owner-1')).records.map((row) => [row.day, row.open]), [[TODAY, false]]);
});

void test('記録・取り消し・消去は、どれも batch の 1 回。途中で失敗したら、1 つも変わらない', async (t) => {
  const f = setup(t);
  for (const owner of ['owner-1', 'owner-2', 'owner-3']) await f.record(owner);
  const bodies = [{ ...place, accepted: false, expectedMinor: 0 }, { action: 'withdraw-open-consent' }, { action: 'delete-record', ...place, day: TODAY }];
  const state = () => JSON.stringify([f.sql.prepare('SELECT * FROM noah_pain_records ORDER BY person').all(), f.sql.prepare('SELECT * FROM noah_pain_consent_epochs').all()]);
  const before = state();
  for (const body of bodies) {
    // 最後の文（数の読み取り）で落とす。前の文は、もう流れている。
    f.hooks.fail = (query) => query.startsWith('SELECT coalesce((SELECT epoch');
    assert.equal((await f.post('owner-1', body)).status, 503);
    assert.equal(state(), before);
  }
  f.hooks.fail = undefined;
  for (const body of bodies) {
    f.batches.length = 0;
    f.queries.length = 0;
    assert.equal((await f.post('owner-1', body)).status, 200);
    assert.equal(f.batches.length, 1);
    const writes = f.queries.filter((query) => /^\s*(?:INSERT|UPDATE|DELETE)/u.test(query));
    assert.ok(writes.length >= 2);
    assert.ok(writes.every((query) => f.batches[0].includes(query)), 'batch の外で書いていない');
  }
});

void test('同時に押されても崩れない: 記録・取り消し・消去が混ざっても、前の epoch の同意は残らない', async (t) => {
  const f = setup(t);
  await f.record('owner-1');
  const marked = { ...place, accepted: true, expectedMinor: 0, openConsent: true, epoch: 0 };
  await Promise.all(Array.from({ length: 30 }, (_, i) => f.post('owner-1', i % 3 ? marked : { action: 'withdraw-open-consent' })));
  assert.equal(consents(f), 0);
  assert.equal((await epochRow(f, 'owner-1')).epoch, 10);
  await Promise.all(Array.from({ length: 30 }, (_, i) => f.post('owner-1', i % 3 ? { ...marked, epoch: 10 } : { action: 'delete-record', ...place, day: TODAY })));
  assert.equal(f.count(), 0);
});

void test('view=mine: 本人の記録だけを新しい順に返す。ほかの人の記録と人の印は 0 件。設定が閉でも使える。サインインが無ければ 401', async (t) => {
  const f = setup(t);
  await f.record('owner-1');
  await f.record('owner-2', { routeKey: 'secret-route' });
  f.clock.now += 1000;
  await f.record('owner-1', { routeKey: 'another-route', accepted: false, openConsent: false });
  assert.deepEqual(await mineOf(f, 'owner-1'), { epoch: 0, records: [
    { want: place.want, routeKey: 'another-route', day: TODAY, accepted: false, open: false },
    { ...place, day: TODAY, accepted: true, open: true },
  ] });
  assert.deepEqual(await mineOf(f, 'owner-3'), { epoch: 0, records: [] });
  const url = `${origin}/api/noah/pain-ledger?view=mine`;
  assert.equal((await f.api(new Request(url))).status, 401);
  const closed = createNoahPainLedgerApi({ authenticate: async () => 'owner-1', bucket: null, db: f.db, openData: false, requireConsent: true, minPeople: 3, knownOnly: true, now: () => f.clock.now });
  const response = await closed(new Request(url));
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const text = await response.text();
  assert.equal(JSON.parse(text).records.length, 2);
  assert.doesNotMatch(text, /[a-f0-9]{64}|secret-route/u);
});

const many = async (f, owner, times, prefix = 'route') => {
  const insert = f.sql.prepare("INSERT INTO noah_pain_records VALUES (?, 'out-many', ?, '2026-12-24', 1, 'owner-accept', 0, ?, NULL)");
  const person = await noahPainPerson(owner);
  for (const [i, at] of times.entries()) insert.run(person, `${prefix}-${i}`, at);
};

void test('view=mine の続き: 1 回に新しい 200 件（候補）まで。205 件を 2 回で全部読め、ほかの人の行は混ざらない', async (t) => {
  const f = setup(t);
  const times = Array.from({ length: 205 }, (_, i) => i);
  await many(f, 'owner-9', times);
  await many(f, 'owner-8', times, 'secret');
  const first = await mineOf(f, 'owner-9');
  assert.equal(first.records.length, NOAH_PAIN_MINE_ROWS);
  assert.deepEqual([first.more, first.next], [true, 5]);
  const second = await mineOf(f, 'owner-9', `&before=${first.next}`);
  assert.deepEqual(Object.keys(second), ['epoch', 'records'], '続きが無ければ、印も無い');
  assert.deepEqual([...first.records, ...second.records].map((row) => row.routeKey), times.map((i) => `route-${204 - i}`));
  // ちょうど 200 件なら、続きは無い。
  await many(f, 'owner-7', times.slice(0, 200));
  assert.equal('more' in await mineOf(f, 'owner-7'), false);
  assert.deepEqual((await mineOf(f, 'owner-9', '&before=0')).records, []);
  for (const before of ['', '-1', '1.5', 'x', '1e3', ' 5', '9007199254740992']) assert.equal((await mineReply(f, 'owner-9', `&before=${encodeURIComponent(before)}`)).status, 400, before);
  assert.equal((await mineReply(f, '', '&before=5')).status, 401);
});

void test('view=mine の続き: 同じ時刻の記録がページの境にあっても、抜けも重なりもない', async (t) => {
  const f = setup(t);
  await many(f, 'owner-9', Array.from({ length: 205 }, (_, i) => (i < 10 ? 0 : i)));
  const first = await mineOf(f, 'owner-9'), second = await mineOf(f, 'owner-9', `&before=${first.next}`);
  assert.deepEqual([first.records.length, second.records.length], [195, 10]);
  assert.equal(new Set([...first.records, ...second.records].map((row) => row.routeKey)).size, 205);
});

void test('R2 だけの時と、表がまだ無い時: 取り消しは成功（外す同意が無い）。消去と自分の記録は、したと言わずに 503', async (t) => {
  const puts = [];
  const bucket = { async get() { return null; }, async put(...args) { puts.push(args); return {}; } };
  for (const f of [setup(t, { db: null, bucket }), (() => { const missing = painDatabase(t, { table: false }); return setup(t, { db: missing.db, bucket }); })()]) {
    assert.deepEqual(await (await f.post('owner-1', { action: 'withdraw-open-consent' })).json(), { withdrawn: true, epoch: 0 });
    for (const [response, error] of [[await f.post('owner-1', { action: 'delete-record', ...place, day: TODAY }), 'まだ消せません。少し待ってから、もう一度押してください。'], [await mineReply(f, 'owner-1'), '自分の記録は、まだ読めません。']]) {
      assert.equal(response.status, 503);
      assert.deepEqual(await response.json(), { error });
    }
  }
  assert.equal(puts.length, 0);
});
