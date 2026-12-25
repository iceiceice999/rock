// 負の台帳の保存と入口（task 153 の 6。lib/noah-pain-ledger.ts）。R2 の代わりに、手元の Map を使う。通信しない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { NOAH_PAIN_LEDGER_KEY, NOAH_PAIN_LEDGER_LIMITS, createNoahPainLedgerApi, noahPainAppend, noahPainInput, noahPainPerson } from '../lib/noah-pain-ledger.ts';
import { NOAH_PAIN_DAILY_ROUTES, copyNoahPainLedgerToDatabase, noahPainDay } from '../lib/noah-pain-ledger.ts';
import { PAIN_SQL, painDatabase } from './fixtures/noah/pain-db.mjs';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { ownerScopeFor, OWNER_SCOPE_HEADER } from '../lib/owner-intent.ts';
import { evePainAdviceFrom } from '../lib/eve-pain-advice.ts';
import { noahPartCapability } from '../lib/noah-part-cards.ts';

// 今あるカードから取った、型と道（knownOnly で通る物）。
const known = JSON.parse(readFileSync(new URL('../data/noah-part-cards.json', import.meta.url), 'utf8')).cards
  .filter((card) => noahPartCapability(card)).map((card) => ({ want: noahPartCapability(card).produces, routeKey: `${card.server}#${card.tool}` }))[0];

function memoryBucket() {
  const store = new Map();
  let version = 0;
  return {
    store,
    async get(key) { const row = store.get(key); return row ? { etag: row.etag, text: async () => row.value } : null; },
    async put(key, value, { onlyIf }) {
      const row = store.get(key);
      if ('etagMatches' in onlyIf && row?.etag !== onlyIf.etagMatches) return null;
      if ('etagDoesNotMatch' in onlyIf && onlyIf.etagDoesNotMatch === '*' && row) return null;
      store.set(key, { value, etag: `v${++version}` });
      return { etag: `v${version}` };
    },
  };
}

const origin = 'https://avoado.si';
async function post(api, owner, body, headers = {}) {
  return api(new Request(`${origin}/api/noah/pain-ledger`, {
    method: 'POST',
    headers: { origin, 'content-type': 'application/json', [OWNER_SCOPE_HEADER]: await ownerScopeFor(owner), ...headers },
    body: JSON.stringify(body),
  }));
}
const record = (overrides = {}) => ({ want: 'out-swiss-register', routeKey: 'mcp-registry:ai.bumit/verify-business#search_companies', accepted: true, expectedMinor: 0, ...overrides });

void test('記録して読む: 人の id も、人の印も、応答に出ない（人数だけ）', async () => {
  const bucket = memoryBucket();
  let clock = 1_800_000_000_000;
  const api = createNoahPainLedgerApi({ authenticate: async (request) => request.headers.get('x-test-owner'), bucket, now: () => clock });
  const owners = ['owner-alpha-0001', 'owner-beta-0002'];
  for (const owner of owners) {
    clock += 1000;
    const response = await post(api, owner, record(), { 'x-test-owner': owner });
    assert.equal(response.status, 200, await response.clone().text());
  }
  const read = await api(new Request(`${origin}/api/noah/pain-ledger`));
  assert.equal(read.status, 200);
  const text = await read.text();
  const body = JSON.parse(text);
  assert.equal(body.rows.length, 1);
  assert.equal(body.rows[0].want, 'out-swiss-register');
  assert.equal(body.rows[0].people, 2);
  assert.equal(body.rows[0].routes[0].accepted, 2);
  for (const owner of owners) {
    assert.ok(!text.includes(owner), '本人の id が応答に出た');
    assert.ok(!text.includes(await noahPainPerson(owner)), '人の印が応答に出た');
  }
  // 保存した物には、本人の id は無い（hash だけ）。
  const stored = bucket.store.get(NOAH_PAIN_LEDGER_KEY).value;
  for (const owner of owners) assert.ok(!stored.includes(owner));
});

void test('作る前に引く: 通った道があれば reuse、無ければ build', async () => {
  const bucket = memoryBucket();
  const api = createNoahPainLedgerApi({ authenticate: async () => 'owner-gamma-0003', bucket, now: () => 1 });
  let lookup = await (await api(new Request(`${origin}/api/noah/pain-ledger?want=out-swiss-register`))).json();
  assert.equal(lookup.action, 'build');
  await post(api, 'owner-gamma-0003', record());
  lookup = await (await api(new Request(`${origin}/api/noah/pain-ledger?want=out-swiss-register`))).json();
  assert.equal(lookup.action, 'reuse');
  assert.equal(lookup.route.key, record().routeKey);
  assert.equal((await api(new Request(`${origin}/api/noah/pain-ledger?want=Bad Want`))).status, 400);
});

void test('書き込みの検査: 別の Origin・JSON でない・サインインしていない・アカウントが変わった・項目が違う', async () => {
  const bucket = memoryBucket();
  const api = createNoahPainLedgerApi({ authenticate: async (request) => { const owner = request.headers.get('x-test-owner'); if (!owner) throw new Error('UNAUTHORIZED'); return owner; }, bucket });
  const owner = 'owner-delta-0004';
  assert.equal((await post(api, owner, record(), { origin: 'https://evil.example', 'x-test-owner': owner })).status, 403);
  assert.equal((await post(api, owner, record(), { 'content-type': 'text/plain', 'x-test-owner': owner })).status, 415);
  assert.equal((await post(api, owner, record())).status, 401);
  assert.equal((await post(api, owner, record(), { [OWNER_SCOPE_HEADER]: 'other', 'x-test-owner': owner })).status, 409);
  assert.equal((await post(api, owner, { ...record(), person: 'someone' }, { 'x-test-owner': owner })).status, 400);
  assert.equal((await post(api, owner, record({ expectedMinor: -1 }), { 'x-test-owner': owner })).status, 400);
  assert.equal(bucket.store.size, 0, '検査で落ちた物は、書いていない');
  assert.equal((await api(new Request(`${origin}/api/noah/pain-ledger`, { method: 'DELETE' }))).status, 405);
  const closed = createNoahPainLedgerApi({ authenticate: async () => owner, bucket: null });
  assert.equal((await closed(new Request(`${origin}/api/noah/pain-ledger`))).status, 503);
});

void test('同じ人が同じ道を 1 日に何度押しても、最後の 1 件だけ。全体は上限まで', () => {
  const base = { want: 'out-a', routeKey: 'route-a', evidence: 'owner-accept', expectedMinor: 0, person: 'p1' };
  let records = noahPainAppend([], { ...base, accepted: true, at: 1000 });
  records = noahPainAppend(records, { ...base, accepted: false, at: 2000 });
  assert.equal(records.length, 1);
  assert.equal(records[0].accepted, false);
  records = noahPainAppend(records, { ...base, accepted: true, at: 2000 + NOAH_PAIN_LEDGER_LIMITS.sameRouteMs + 1 });
  assert.equal(records.length, 2, '1 日を過ぎたら、別の記録');
  let many = [];
  for (let i = 0; i < NOAH_PAIN_LEDGER_LIMITS.records + 10; i++) many = noahPainAppend(many, { ...base, person: `p${i}`, accepted: true, at: i });
  assert.equal(many.length, NOAH_PAIN_LEDGER_LIMITS.records);
  assert.equal(many.at(-1).at, 10, '古い物から落ちる');
});

void test('本文の形: 4 つの項目だけ。証拠の種類は本人の採否に決まる（本文で変えられない）', () => {
  assert.deepEqual(noahPainInput(record()), record());
  assert.throws(() => noahPainInput({ ...record(), evidence: 'external-record' }), /項目/);
  assert.throws(() => noahPainInput({ ...record(), want: 'BAD' }), /成果の型/);
  assert.throws(() => noahPainInput({ ...record(), routeKey: 'x' }), /道の鍵/);
  assert.throws(() => noahPainInput({ ...record(), accepted: 'yes' }), /true \/ false/);
  assert.throws(() => noahPainInput([]), /入力形式/);
});

// ---- D1 の表 noah_pain_records（W-noah-data-commons-1・2・5） ----
const testOwner = async (request) => request.headers.get('x-test-owner');
const send = (api, owner, body) => post(api, owner, body, { 'x-test-owner': owner });

void test('表の migration: 足すだけ。2 回流しても定義が同じ。drizzle と drizzle-main が同じ', () => {
  const sql = new DatabaseSync(':memory:');
  const run = () => { for (const statement of PAIN_SQL.split('--> statement-breakpoint')) sql.exec(statement); };
  const shape = () => JSON.stringify(sql.prepare("SELECT type, name, sql FROM sqlite_master ORDER BY name").all());
  try {
    run();
    const before = shape();
    run();
    assert.equal(shape(), before);
    assert.match(before, /noah_pain_records_open/u);
    assert.match(before, /noah_pain_consent_epochs/u);
  } finally { sql.close(); }
  assert.equal(readFileSync(new URL('../drizzle-main/0103_noah_pain_records.sql', import.meta.url), 'utf8'), PAIN_SQL);
  assert.doesNotMatch(PAIN_SQL, /\b(?:DROP|DELETE|UPDATE|ALTER)\b/u);
});

void test('100 人が同時に記録して 100 行。1 件も落ちない', async (t) => {
  const { db, count } = painDatabase(t);
  const api = createNoahPainLedgerApi({ authenticate: testOwner, bucket: memoryBucket(), db, now: () => 1_800_000_000_000 });
  const responses = await Promise.all(Array.from({ length: 100 }, (_, i) => send(api, `owner-many-${i}`, record())));
  assert.deepEqual([...new Set(responses.map((response) => response.status))], [200]);
  assert.equal(count(), 100);
  const body = await (await api(new Request(`${origin}/api/noah/pain-ledger`))).json();
  assert.equal(body.rows[0].people, 100);
});

void test('同じ人が同じ日に 2 回送って 1 行、最後の答えが残る。日本時間の次の日は別の行', async (t) => {
  const { db, sql, count } = painDatabase(t);
  const bucket = memoryBucket();
  let clock = Date.parse('2026-12-25T23:50:00+09:00');
  const api = createNoahPainLedgerApi({ authenticate: testOwner, bucket, db, openData: true, now: () => clock });
  await send(api, 'owner-twice', record({ openConsent: true }));
  assert.ok(sql.prepare('SELECT open_consent_version AS v FROM noah_pain_records').get().v, '1 回目は、同意ありで残る');
  clock += 60_000;
  await send(api, 'owner-twice', record({ accepted: false }));
  assert.equal(count(), 1);
  const row = { ...sql.prepare('SELECT * FROM noah_pain_records').get() };
  assert.equal(row.accepted, 0);
  assert.equal(row.day, '2026-12-25');
  assert.equal(row.at, clock);
  assert.equal(row.open_consent_version, null, '最後の答えに同意が無ければ、同意なし');
  assert.equal(row.person, await noahPainPerson('owner-twice'));
  clock += 10 * 60_000;
  assert.equal(noahPainDay(clock), '2026-12-26');
  await send(api, 'owner-twice', record());
  assert.equal(count(), 2);
  assert.equal(bucket.store.size, 0, 'D1 がある時は、R2 に書かない');
});

void test('R2 の古い記録を写す: 2 回流しても行が増えない。新しい答えを消さない。R2 の物は残る', async (t) => {
  const { db, sql, count } = painDatabase(t);
  const bucket = memoryBucket();
  let clock = 1_800_000_000_000;
  const old = createNoahPainLedgerApi({ authenticate: testOwner, bucket, now: () => clock });
  for (let i = 0; i < 60; i++) { clock += 1000; await send(old, `owner-old-${i}`, record({ openConsent: true })); }
  const file = JSON.parse(bucket.store.get(NOAH_PAIN_LEDGER_KEY).value);
  assert.ok(file.records.every((row) => !('openConsent' in row)), 'R2 には同意を残さない');
  file.records.push({ ...file.records[0], person: 'not-a-hash' });
  bucket.store.get(NOAH_PAIN_LEDGER_KEY).value = JSON.stringify(file);
  const saved = bucket.store.get(NOAH_PAIN_LEDGER_KEY).value;
  // 写す前に、同じ人が D1 へ新しい答えを入れていた。
  clock += 1000;
  await send(createNoahPainLedgerApi({ authenticate: testOwner, bucket, db, now: () => clock }), 'owner-old-0', record({ accepted: false }));
  assert.deepEqual(await copyNoahPainLedgerToDatabase(bucket, db), { read: 61, added: 59, skipped: 1 });
  assert.equal(count(), 60);
  assert.deepEqual(await copyNoahPainLedgerToDatabase(bucket, db), { read: 61, added: 0, skipped: 1 });
  assert.equal(count(), 60);
  assert.equal(sql.prepare('SELECT count(*) AS n FROM noah_pain_records WHERE open_consent_version IS NOT NULL').get().n, 0);
  assert.equal(sql.prepare('SELECT accepted FROM noah_pain_records WHERE person = ?').get(await noahPainPerson('owner-old-0')).accepted, 0);
  assert.equal(bucket.store.get(NOAH_PAIN_LEDGER_KEY).value, saved);
});

void test('1 人 1 日 50 道まで。同時に送っても超えない。答え直しと、次の日と、ほかの人は通る', async (t) => {
  const { db, count } = painDatabase(t);
  let clock = Date.parse('2026-12-25T12:00:00+09:00');
  const api = createNoahPainLedgerApi({ authenticate: testOwner, bucket: null, db, now: () => clock });
  const responses = await Promise.all(Array.from({ length: NOAH_PAIN_DAILY_ROUTES + 5 }, (_, i) => send(api, 'owner-busy', record({ routeKey: `route-${i}` }))));
  assert.equal(responses.filter((response) => response.status === 200).length, 50);
  const over = responses.filter((response) => response.status === 429);
  assert.equal(over.length, 5);
  assert.match((await over[0].json()).error, /明日また押せます/u);
  assert.equal(count(), 50);
  assert.equal((await send(api, 'owner-busy', record({ routeKey: 'route-0', accepted: false }))).status, 200, '同じ道の答え直し');
  assert.equal((await send(api, 'owner-other', record())).status, 200);
  clock += 86_400_000;
  assert.equal((await send(api, 'owner-busy', record({ routeKey: 'route-new' }))).status, 200);
});

void test('表をまだ足していない間は、今までどおり R2 を使う。ほかの失敗では R2 に逃げず 503', async (t) => {
  const missing = painDatabase(t, { table: false });
  const bucket = memoryBucket();
  const api = createNoahPainLedgerApi({ authenticate: testOwner, bucket, db: missing.db });
  assert.equal((await send(api, 'owner-early', record())).status, 200);
  assert.equal(bucket.store.size, 1);
  assert.equal((await (await api(new Request(`${origin}/api/noah/pain-ledger`))).json()).rows.length, 1);
  const broken = painDatabase(t);
  broken.hooks.fail = () => true;
  const other = memoryBucket();
  assert.equal((await send(createNoahPainLedgerApi({ authenticate: testOwner, bucket: other, db: broken.db }), 'owner-early', record())).status, 503);
  assert.equal(other.store.size, 0);
});

void test('minPeople: 3 人に満たない道は、GET・POST・want のどれにも出ない。reuse は、その道の人数を返す', async (t) => {
  const { db } = painDatabase(t);
  const api = createNoahPainLedgerApi({ authenticate: testOwner, bucket: null, db, minPeople: 3 });
  const lookup = async () => (await api(new Request(`${origin}/api/noah/pain-ledger?want=out-swiss-register`))).json();
  for (const owner of ['a', 'b']) assert.deepEqual((await (await send(api, `owner-${owner}`, record())).json()).rows, []);
  assert.deepEqual(await lookup(), { want: 'out-swiss-register', action: 'build', row: null });
  const third = await (await send(api, 'owner-c', record({ accepted: false }))).json();
  assert.equal(third.rows[0].people, 3);
  await send(api, 'owner-d', record({ routeKey: 'someone@example.com' }));
  const text = await (await api(new Request(`${origin}/api/noah/pain-ledger`))).text();
  assert.ok(!text.includes('someone@example.com'), '1 人だけの道は出ない');
  assert.equal(JSON.parse(text).rows[0].people, 3, '出ない道の人は、人数にも入れない');
  const found = await lookup();
  assert.equal(found.action, 'reuse');
  assert.equal(found.people, 3);
  assert.equal(found.route.key, record().routeKey);
});

void test('openConsent は、あってもよい項目。true / false だけ', () => {
  assert.deepEqual(noahPainInput(record({ openConsent: true })), record({ openConsent: true }));
  assert.deepEqual(noahPainInput(record({ openConsent: false })), record({ openConsent: false }));
  assert.throws(() => noahPainInput(record({ openConsent: 'yes' })), /公開への同意/);
});

// ---- 検収の直し（2026-12-25） ----
void test('solvedPeople: 同じ人が別の日に 3 回「消えた」、ほかの 2 人が「消えなかった」なら 1。Eve の知らせも 1 人', async (t) => {
  let clock = Date.parse('2026-12-20T12:00:00+09:00');
  for (const store of [{ bucket: null, db: painDatabase(t).db }, { bucket: memoryBucket() }]) {
    const api = createNoahPainLedgerApi({ authenticate: testOwner, ...store, minPeople: 3, knownOnly: true, now: () => clock });
    const lookup = async () => (await api(new Request(`${origin}/api/noah/pain-ledger?want=${known.want}`))).json();
    for (let day = 0; day < 3; day++) { clock += 86_400_000 + 1; await send(api, 'owner-again', record(known)); }
    assert.equal((await lookup()).action, 'build', '1 人では、3 回押しても出ない');
    for (const owner of ['owner-no-1', 'owner-no-2']) await send(api, owner, record({ ...known, accepted: false }));
    const found = await lookup();
    assert.equal(found.route.accepted, 3, '記録の件数は 3');
    assert.equal(found.people, 3);
    assert.equal(found.solvedPeople, 1);
    assert.deepEqual(evePainAdviceFrom(known.want, found), { show: true, people: 1, routeKey: known.routeKey });
    // その 1 人が、次の日に「消えなかった」と答え直したら 0 で、知らせは出ない。
    clock += 86_400_000 + 1;
    await send(api, 'owner-again', record({ ...known, accepted: false }));
    const after = await lookup();
    assert.equal(after.solvedPeople, 0);
    assert.deepEqual(evePainAdviceFrom(known.want, after), { show: false });
  }
});

void test('knownOnly: カードに無い型と道は、3 人が送っても、GET・?want=・POST のどれにも出ない', async (t) => {
  for (const store of [{ bucket: null, db: painDatabase(t).db }, { bucket: memoryBucket() }]) {
    const api = createNoahPainLedgerApi({ authenticate: testOwner, ...store, minPeople: 3, knownOnly: true });
    const bad = [{ ...known, routeKey: 'someone@example.com#x' }, { ...known, routeKey: `${known.routeKey}?someone@example.com` }, { want: 'out-call-someone', routeKey: known.routeKey }];
    const texts = [];
    for (const owner of ['a', 'b', 'c']) for (const place of bad) {
      const response = await send(api, `owner-${owner}`, record(place));
      assert.equal(response.status, 200);
      texts.push(await response.text());
    }
    texts.push(await (await api(new Request(`${origin}/api/noah/pain-ledger`))).text());
    for (const text of texts) assert.deepEqual(JSON.parse(text).rows, []);
    for (const { want } of bad) assert.deepEqual(await (await api(new Request(`${origin}/api/noah/pain-ledger?want=${want}`))).json(), { want, action: 'build', row: null });
    // カードにある物は、今までどおり出る。混ざっても、カードに無い物は出ない。
    for (const owner of ['a', 'b', 'c']) texts.push(await (await send(api, `owner-${owner}`, record(known))).text());
    assert.deepEqual(JSON.parse(texts.at(-1)).rows.map((row) => [row.want, row.people, row.routes.map((route) => route.key)]), [[known.want, 3, [known.routeKey]]]);
    texts.push(await (await api(new Request(`${origin}/api/noah/pain-ledger?want=${known.want}`))).text());
    assert.equal(JSON.parse(texts.at(-1)).action, 'reuse');
    for (const text of texts) assert.doesNotMatch(text, /someone/u);
  }
  const route = readFileSync(new URL('../app/api/noah/pain-ledger/route.ts', import.meta.url), 'utf8');
  assert.match(route, /knownOnly: true/u, '本番の入口が渡している');
});

void test('公開の設定が閉じている間は、同意が送られて来ても NULL で残す。記録は通る', async (t) => {
  const { db, sql } = painDatabase(t);
  const saved = () => sql.prepare('SELECT open_consent_version AS v FROM noah_pain_records').all().map((row) => row.v);
  for (const openData of [undefined, false]) {
    const api = createNoahPainLedgerApi({ authenticate: testOwner, bucket: null, db, openData });
    assert.equal((await send(api, 'owner-closed', record({ openConsent: true }))).status, 200);
    assert.deepEqual(saved(), [null]);
  }
  await send(createNoahPainLedgerApi({ authenticate: testOwner, bucket: null, db, openData: true }), 'owner-open', record({ openConsent: true }));
  assert.equal(saved().filter(Boolean).length, 1, '開いている時は残る');
});

// ---- 公開に同意した記録だけを返す（W-noah-data-commons-13） ----
/** 本番の入口と同じ条件の入口と、4 つの読み方。epoch は、画面と同じく最後の返事の物を付ける。 */
function guarded(t, store = {}) {
  const base = painDatabase(t);
  const clock = { now: 1_800_000_000_000 };
  const api = createNoahPainLedgerApi({ authenticate: testOwner, bucket: null, db: base.db, minPeople: 3, knownOnly: true, requireConsent: true, openData: true, now: () => clock.now, ...store });
  const epochs = new Map();
  const say = async (owner, over = {}) => {
    const response = await send(api, owner, record({ ...known, epoch: epochs.get(owner) ?? 0, ...over }));
    assert.equal(response.status, 200);
    const body = await response.json();
    epochs.set(owner, body.epoch);
    return body;
  };
  const get = async (query = '', headers = {}) => (await api(new Request(`${origin}/api/noah/pain-ledger${query}`, { headers }))).json();
  return { ...base, clock, api, say, get };
}
const nothing = { want: known.want, action: 'build', row: null };

void test('W-13 (a) 同意の無い記録が 5 人分ある時、GET・?want=・POST・?view=open の全部で 0 件。サインインしていても同じ。記録は残る', async (t) => {
  const f = guarded(t);
  for (let i = 0; i < 5; i++) assert.deepEqual(await f.say(`owner-${i}`), { recorded: true, rows: [], epoch: 0 });
  for (const headers of [{}, { 'x-test-owner': 'owner-0' }]) {
    assert.deepEqual(await f.get('', headers), { rows: [] });
    assert.deepEqual(await f.get(`?want=${known.want}`, headers), nothing);
    assert.deepEqual((await f.get('?view=open', headers)).rows, []);
  }
  assert.equal(f.count(), 5);
});

void test('W-13 (b)(c) 同意した人が 2 人・していない人が 3 人でも 0 件。3 人目の同意で出て、数えるのは同意した人だけ。取り消した直後に 0 件', async (t) => {
  const f = guarded(t);
  for (const owner of ['owner-no-1', 'owner-no-2', 'owner-no-3']) await f.say(owner);
  await f.say('owner-yes-1', { openConsent: true });
  assert.deepEqual((await f.say('owner-yes-2', { openConsent: true, accepted: false })).rows, []);
  assert.deepEqual([(await f.get()).rows, await f.get(`?want=${known.want}`), (await f.get('?view=open')).rows], [[], nothing, []]);
  f.clock.now += 600_000;
  assert.equal((await f.say('owner-yes-3', { openConsent: true })).rows[0].people, 3);
  assert.equal((await f.get()).rows[0].people, 3);
  const found = await f.get(`?want=${known.want}`);
  assert.deepEqual([found.action, found.people, found.solvedPeople], ['reuse', 3, 2], '同意していない 3 人は、どの人数にも入らない');
  assert.equal((await f.get('?view=open')).rows[0].people, 3);
  // 公開の設定を閉じても、条件は変わらない。
  const closed = createNoahPainLedgerApi({ authenticate: testOwner, bucket: null, db: f.db, minPeople: 3, knownOnly: true, requireConsent: true, now: () => f.clock.now });
  assert.equal((await (await closed(new Request(`${origin}/api/noah/pain-ledger`))).json()).rows[0].people, 3);
  await send(f.api, 'owner-yes-1', { action: 'withdraw-open-consent' });
  assert.deepEqual([(await f.get()).rows, await f.get(`?want=${known.want}`), (await f.get('?view=open')).rows], [[], nothing, []]);
  assert.deepEqual((await f.say('owner-no-1')).rows, []);
  assert.equal(f.count(), 6);
});

void test('W-13 同意を読めない時は 0 件: R2 だけ・表が無い・読みの失敗。前の置き場所の記録を代わりに出さない', async (t) => {
  for (const make of [() => ({ db: null }), () => ({ db: painDatabase(t, { table: false }).db })]) {
    const bucket = memoryBucket(), f = guarded(t, { bucket, ...make() });
    for (let i = 0; i < 5; i++) assert.deepEqual(await f.say(`owner-${i}`, { openConsent: true }), { recorded: true, rows: [], epoch: 0 });
    assert.deepEqual([await f.get(), await f.get(`?want=${known.want}`)], [{ rows: [] }, nothing]);
    assert.equal(JSON.parse(bucket.store.get(NOAH_PAIN_LEDGER_KEY).value).records.length, 5, '記録は、今までどおり残る');
  }
  const f = guarded(t, { bucket: memoryBucket() });
  for (let i = 0; i < 3; i++) await f.say(`owner-${i}`, { openConsent: true });
  assert.equal((await f.get()).rows.length, 1);
  f.hooks.fail = (query) => query.includes('FROM noah_pain_records AS record');
  assert.deepEqual([await f.get(), await f.get(`?want=${known.want}`), (await f.say('owner-3', { openConsent: true })).rows], [{ rows: [] }, nothing, []]);
  assert.equal(f.count(), 4);
});

void test('同意で絞った応答には、だれの期待総額も出ない（GET・?want=・POST の rows・?view=open）。絞らない入口は今までどおり', async (t) => {
  const f = guarded(t), texts = [], amounts = [7777, 9000, 12000];
  const ask = async (api, query) => (await api(new Request(`${origin}/api/noah/pain-ledger${query}`))).text();
  for (const [i, expectedMinor] of amounts.entries()) texts.push(JSON.stringify(await f.say(`owner-${i}`, { openConsent: true, expectedMinor })));
  assert.equal(JSON.parse(texts.at(-1)).rows[0].people, 3, 'POST の rows に行がある');
  for (const query of ['', `?want=${known.want}`, '?view=open', '?view=open&uses=1']) texts.push(await ask(f.api, query));
  assert.equal(JSON.parse(texts[3]).rows[0].routes[0].expectedMinor, 0, '応答の形は変えない');
  assert.equal(JSON.parse(texts[4]).route.expectedMinor, 0);
  assert.equal(JSON.parse(texts[5]).rows.length, 1);
  for (const text of texts) for (const amount of amounts) assert.ok(!text.includes(String(amount)), `${amount}: ${text}`);
  const plain = createNoahPainLedgerApi({ authenticate: testOwner, bucket: null, db: f.db });
  assert.equal(JSON.parse(await ask(plain, '')).rows[0].routes[0].expectedMinor, 7777);
});

void test('W-13 (d) 本番の入口が requireConsent を真で渡している', () => {
  const route = readFileSync(new URL('../app/api/noah/pain-ledger/route.ts', import.meta.url), 'utf8');
  assert.match(route, /^\s+minPeople: NOAH_OPEN_DATA_LIMITS\.minPeople, .*\brequireConsent: true\b/mu);
});

void test('R2 からの写しをもう 1 度流しても、本人が消した記録は戻らない', async (t) => {
  const f = guarded(t), bucket = memoryBucket();
  const old = createNoahPainLedgerApi({ authenticate: testOwner, bucket, now: () => f.clock.now });
  for (const owner of ['owner-1', 'owner-2']) await send(old, owner, record(known));
  assert.equal((await copyNoahPainLedgerToDatabase(bucket, f.db)).added, 2);
  await send(f.api, 'owner-1', { action: 'delete-record', ...known, day: noahPainDay(f.clock.now) });
  assert.deepEqual(await copyNoahPainLedgerToDatabase(bucket, f.db), { read: 2, added: 0, skipped: 0 });
  assert.equal(f.count(), 1);
});

void test('本文の epoch は、0 以上の安全な整数だけ', () => {
  assert.deepEqual(noahPainInput(record({ epoch: 3 })), record({ epoch: 3 }));
  for (const epoch of [-1, 0.5, '1', null, 2 ** 53]) assert.throws(() => noahPainInput(record({ epoch })), /epoch/u);
});
