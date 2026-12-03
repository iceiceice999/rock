// 負の台帳の保存と入口（task 153 の 6。lib/noah-pain-ledger.ts）。R2 の代わりに、手元の Map を使う。通信しない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { NOAH_PAIN_LEDGER_KEY, NOAH_PAIN_LEDGER_LIMITS, createNoahPainLedgerApi, noahPainAppend, noahPainInput, noahPainPerson } from '../lib/noah-pain-ledger.ts';
import { ownerScopeFor, OWNER_SCOPE_HEADER } from '../lib/owner-intent.ts';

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
