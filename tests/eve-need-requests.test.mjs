import test from 'node:test';
import assert from 'node:assert/strict';
import { createEveNeedRequestsApi, createEveNeedRequestStore, EVE_NEED_REQUEST_KEY, eveNeedPerson, eveNeedRequestFile } from '../lib/eve-need-requests.ts';
import { ownerScopeFor, OWNER_SCOPE_HEADER } from '../lib/owner-intent.ts';

class Bucket {
  constructor() { this.textValue = null; this.etag = '0'; }
  async get() { return this.textValue === null ? null : { etag: this.etag, text: async () => this.textValue }; }
  async put(_key, value, options) {
    if (options.onlyIf.etagDoesNotMatch && this.textValue !== null) return null;
    if (options.onlyIf.etagMatches && options.onlyIf.etagMatches !== this.etag) return null;
    this.textValue = value; this.etag = String(Number(this.etag) + 1); return { ok: true };
  }
}

const req = async (bucket, method, body, owner = 'alice') => {
  const scope = await ownerScopeFor(owner);
  const options = { method, headers: { Origin: 'https://avoado.si', 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: scope } };
  if (body) options.body = JSON.stringify(body);
  return createEveNeedRequestsApi({ bucket, authenticate: async () => owner, now: () => Date.parse('2026-12-12T12:00:00Z') })(new Request('https://avoado.si/api/eve/need-requests', options));
};

void test('本人が押した頼みだけを受け、GETにpersonや本人の印を返さない', async () => {
  const bucket = new Bucket();
  const response = await req(bucket, 'POST', { signature: ['献立'], brief: '献立を決めたい', sensitive: false, missing: ['gather'] });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.recorded, true);
  assert.equal(JSON.stringify(body).includes(await eveNeedPerson('alice')), false);
  assert.equal(JSON.stringify(body).includes('person'), false);
  const second = await req(bucket, 'GET');
  const view = await second.json();
  assert.equal(view.requests.length, 1);
  assert.equal(Object.hasOwn(view.requests[0], 'person'), false);
});
void test('異常な項目とcross-siteは拒否する', async () => {
  const bucket = new Bucket();
  const bad = await req(bucket, 'POST', { signature: ['x'], brief: 'x', sensitive: false, text: 'raw' });
  assert.equal(bad.status, 400);
  const scope = await ownerScopeFor('alice');
  const cross = await createEveNeedRequestsApi({ bucket, authenticate: async () => 'alice' })(new Request('https://avoado.si/api/eve/need-requests', {
    method: 'POST', headers: { Origin: 'https://evil.example', 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: scope }, body: JSON.stringify({ signature: ['x'], brief: 'x', sensitive: false }),
  }));
  assert.equal(cross.status, 403);
});

// ---- 人ごとのファイル（docs/precedents/rulings/eve-need-resolution.md の 7 章「千人が使っても壊れない条件」）
const NOW = Date.parse('2026-12-12T12:00:00Z');
const ask = (brief, signature = ['献立']) => ({ signature, brief, sensitive: false });

/** 鍵ごとに置く R2 の偽物。etag は書くたびに変わり、onlyIf が合わなければ null。get と put の前に 1 拍待ち、ほかの呼び出しが割り込めるようにする。 */
class KeyedBucket {
  objects = new Map();
  sequence = 0;
  refused = 0;
  async get(key) {
    await new Promise(setImmediate);
    const found = this.objects.get(key);
    return found ? { etag: found.etag, text: async () => found.text } : null;
  }
  async put(key, text, { onlyIf }) {
    await new Promise(setImmediate);
    const old = this.objects.get(key);
    if ((onlyIf.etagDoesNotMatch === '*' && old) || (onlyIf.etagMatches !== undefined && old?.etag !== onlyIf.etagMatches)) { this.refused += 1; return null; }
    this.seed(key, text);
    return { ok: true };
  }
  seed(key, text) { this.objects.set(key, { text, etag: String(++this.sequence) }); }
  text(key) { return this.objects.get(key)?.text ?? null; }
}
const stored = (bucket, file) => JSON.parse(bucket.text(file)).requests;
const briefs = (requests) => requests.map((request) => request.brief).sort();

void test('頼みは人ごとのファイルに書く。古い v1.json は変えず、そこにある本人の頼みも一覧に出す', async () => {
  const bucket = new KeyedBucket(), alice = await eveNeedPerson('alice'), bob = await eveNeedPerson('bob');
  const both = { ...ask('両方にある頼み'), person: alice, at: NOW - 1_000 };
  const old = JSON.stringify({ schema: 'eve-need-requests/1', requests: [both, { ...ask('アリスの古い頼み'), person: alice, at: NOW - 86_400_000 }, { ...ask('ボブの古い頼み'), person: bob, at: NOW - 86_400_000 }] });
  bucket.seed(EVE_NEED_REQUEST_KEY, old);
  const etag = bucket.objects.get(EVE_NEED_REQUEST_KEY).etag;
  assert.equal((await req(bucket, 'POST', ask('アリスの新しい頼み'))).status, 200);
  assert.equal((await req(bucket, 'POST', ask('両方にある頼み'))).status, 200);
  assert.deepEqual(briefs((await (await req(bucket, 'GET')).json()).requests), ['アリスの古い頼み', 'アリスの新しい頼み', '両方にある頼み'].sort());
  assert.deepEqual(briefs(stored(bucket, eveNeedRequestFile(alice))), ['アリスの新しい頼み', '両方にある頼み'].sort());
  assert.equal(eveNeedRequestFile(alice), `eve/need-requests/v2/${alice}.json`);
  assert.deepEqual(bucket.objects.get(EVE_NEED_REQUEST_KEY), { text: old, etag });
  assert.deepEqual([...bucket.objects.keys()].sort((a, b) => a.localeCompare(b)), [EVE_NEED_REQUEST_KEY, eveNeedRequestFile(alice)].sort((a, b) => a.localeCompare(b)));
});

void test('千人が同時に頼んでも、消えた頼みは 0 件', async () => {
  const bucket = new KeyedBucket();
  const owners = Array.from({ length: 1_000 }, (_, index) => `person-${index}`);
  const responses = await Promise.all(owners.map((owner) => req(bucket, 'POST', ask(`${owner} の頼み`), owner)));
  assert.equal(responses.filter((response) => response.status !== 200).length, 0);
  assert.equal(bucket.objects.size, 1_000);
  const views = await Promise.all(owners.map(async (owner) => (await (await req(bucket, 'GET', null, owner)).json()).requests));
  assert.deepEqual(views.map(briefs), owners.map((owner) => [`${owner} の頼み`]));
});

void test('同じ人が同時に何回も頼んでも、同じ頼みは 1 つ、違う頼みは全部残る', async () => {
  const bucket = new KeyedBucket();
  const bodies = [...Array.from({ length: 10 }, () => ask('同じ頼み')), ...Array.from({ length: 12 }, (_, index) => ask(`違う頼み ${index}`))];
  const responses = await Promise.all(bodies.map((body) => req(bucket, 'POST', body)));
  assert.ok(bucket.refused > 0, 'ぶつかりが起きていない');
  assert.deepEqual(responses.map((response) => response.status), bodies.map(() => 200));
  const expected = ['同じ頼み', ...Array.from({ length: 12 }, (_, index) => `違う頼み ${index}`)].sort();
  assert.deepEqual(briefs((await (await req(bucket, 'GET')).json()).requests), expected);
  assert.deepEqual(briefs(stored(bucket, eveNeedRequestFile(await eveNeedPerson('alice')))), expected);
});

void test('時計が少し進んだ別の番が先に書いた頼みを、保存の時に消さない', async () => {
  const bucket = new KeyedBucket();
  await createEveNeedRequestStore(bucket, () => NOW + 5).record('alice', ask('先に書かれた頼み'));
  await createEveNeedRequestStore(bucket, () => NOW).record('alice', ask('後から書いた頼み'));
  assert.deepEqual(briefs(await createEveNeedRequestStore(bucket, () => NOW + 10).requestsFor('alice')), ['先に書かれた頼み', '後から書いた頼み'].sort());
});

void test('NFKC でそろえると長くなる文の頼みも、保存した後に読める', async () => {
  const bucket = new KeyedBucket();
  const response = await req(bucket, 'POST', ask('㌔'.repeat(200)));
  assert.equal(response.status, 200);
  assert.deepEqual(briefs((await response.json()).requests), ['キロ'.repeat(200)]);
});

void test('ぶつかり続けて保存できない時は、保存したと言わない', async () => {
  const bucket = new KeyedBucket();
  bucket.put = async () => null;
  const response = await req(bucket, 'POST', ask('保存できない頼み'));
  assert.equal(response.status, 409);
  assert.equal(Object.hasOwn(await response.json(), 'recorded'), false);
});

void test('ほかの人の頼みは見えず、返事に owner と person が無い', async () => {
  const bucket = new KeyedBucket(), alice = await eveNeedPerson('alice'), bob = await eveNeedPerson('bob');
  await req(bucket, 'POST', ask('アリスの頼み'), 'alice');
  await req(bucket, 'POST', ask('ボブの頼み'), 'bob');
  // 別の人の行が本人のファイルに混ざっていても、出さない。
  const file = JSON.parse(bucket.text(eveNeedRequestFile(alice)));
  bucket.seed(eveNeedRequestFile(alice), JSON.stringify({ ...file, requests: [...file.requests, { ...ask('混ざった頼み'), person: bob, at: NOW }] }));
  const text = await (await req(bucket, 'GET')).text(), body = JSON.parse(text);
  assert.deepEqual(briefs(body.requests), ['アリスの頼み']);
  for (const secret of [alice, bob, 'ボブの頼み', '混ざった頼み', '"person"', '"owner"', '"alice"']) assert.equal(text.includes(secret), false);
  const keyed = await createEveNeedRequestStore(bucket, () => NOW).keyed('alice');
  assert.deepEqual([...keyed.values()].map((request) => request.brief), ['アリスの頼み']);
});

void test('record が返す鍵で、keyed から同じ頼みを引ける', async () => {
  const bucket = new KeyedBucket(), store = createEveNeedRequestStore(bucket, () => NOW);
  const first = await store.record('alice', ask('献立を決めたい')), again = await store.record('alice', ask('献立を決めたい'));
  assert.equal(again.key, first.key);
  assert.deepEqual((await store.keyed('alice')).get(first.key), first.request);
});

void test('builder を渡さない時の返事の形は、今までと同じ', async () => {
  const bucket = new KeyedBucket();
  const post = await (await req(bucket, 'POST', ask('献立を決めたい'))).json(), get = await (await req(bucket, 'GET')).json();
  assert.deepEqual(Object.keys(post).sort(), ['ownerScope', 'recorded', 'requests']);
  assert.deepEqual(Object.keys(get).sort(), ['ownerScope', 'requests']);
  assert.deepEqual(Object.keys(get.requests[0]).sort(), ['at', 'brief', 'sensitive', 'signature']);
  const answer = await req(bucket, 'POST', { id: '00000000-0000-0000-0000-000000000000', action: 'accept' });
  assert.equal(answer.status, 400);
});

void test('届いた物だけを読む GET（builds=1）は、作る処理が閉じている時、R2 を 1 回も読まない。本人の確かめは先に通す', async () => {
  let reads = 0;
  const bucket = { get: async () => { reads += 1; return null; }, put: async () => null };
  const call = async (query, { owner = 'alice', scope, builder = null } = {}) => {
    const api = createEveNeedRequestsApi({ bucket, builder, now: () => NOW, authenticate: async () => { if (!owner) throw Error('no'); return owner; } });
    const response = await api(new Request(`https://avoado.si/api/eve/need-requests${query}`, { headers: { [OWNER_SCOPE_HEADER]: scope ?? await ownerScopeFor('alice') } }));
    return [response.status, await response.json()];
  };
  const ownerScope = await ownerScopeFor('alice');
  assert.deepEqual(await call('?builds=1'), [200, { ownerScope, builder: false }]);
  assert.equal((await call('?builds=1', { owner: null }))[0], 401);
  assert.equal((await call('?builds=1', { scope: 'other' }))[0], 409);
  assert.equal(reads, 0);
  // 印の無い GET と、作る処理が開いている時の形は、今までと同じ。
  assert.deepEqual(await call(''), [200, { requests: [], ownerScope }]);
  assert.equal(reads, 2);
  assert.deepEqual(await call('?builds=1', { builder: { views: async () => [] } }), [200, { requests: [], ownerScope, builder: true, builds: [] }]);
});

void test('列に入らなかった頼みの返事にだけ、tomorrow が付く', async () => {
  for (const queued of [true, false]) {
    const bucket = new KeyedBucket(), builder = { enqueue: async () => queued, views: async () => [] };
    const response = await createEveNeedRequestsApi({ bucket, builder, now: () => NOW, authenticate: async () => 'alice' })(new Request('https://avoado.si/api/eve/need-requests', {
      method: 'POST', headers: { Origin: 'https://avoado.si', 'Content-Type': 'application/json', [OWNER_SCOPE_HEADER]: await ownerScopeFor('alice') }, body: JSON.stringify(ask('献立を決めたい')),
    }));
    const body = await response.json();
    assert.deepEqual([response.status, body.recorded, body.builder, body.tomorrow], [200, true, true, queued ? undefined : true]);
  }
});
