// R-noah-eye-07・R-noah-eye-08 の項目ごとの記録（W-noah-eye-10）。今ある試験が見ていない所だけを確かめる。
// 項目と、今ある試験（tests/noah-eye.test.mjs・tests/noah-eye-publish.test.mjs）の対応は、試験の題に決まりの番号で書く。
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { d1 } from './fixtures/noah/sns.mjs';
import { createNoahEyeStore } from '../lib/noah-eye-store.ts';
import { createNoahEyeService } from '../lib/noah-eye-api.ts';
import { EYE_KEY_HEADER, eyeDecision, eyeNormalHref, readEyeState, writeEyeState } from '../lib/eye/flag.ts';
import { EYE_AUDIENCE_TEXT } from '../lib/eye/audiences.ts';
import { EyeOpsStore, planEyeOps } from '../lib/eye/ops.ts';
import { eyePublishedFrom } from '../lib/eye/publish.ts';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from '../lib/owner-intent.ts';

const ORIGIN = 'https://noah.test', API = `${ORIGIN}/api/noah/eye`, OWNER = 'owner-1', START = Date.UTC(2026, 11, 14, 6, 0, 0);
const DDL = readFileSync(new URL('../drizzle/0093_noah_eye.sql', import.meta.url), 'utf8');
const source = file => readFileSync(new URL(file, import.meta.url), 'utf8');

class FakeStorage {
  constructor() { this.map = new Map(); }
  getItem(key) { return this.map.has(key) ? this.map.get(key) : null; }
  setItem(key, value) { this.map.set(key, String(value)); }
  removeItem(key) { this.map.delete(key); }
}
const rename = (clientId, page, over = {}) => ({ clientId, type: 'rename', key: page + '|title|h1|0|' + clientId, page, kind: 'title', name: 'Before', src: 'app/noah/page.tsx', value: 'After ' + clientId, before: 'Before', ...over });

function world(t) {
  const sql = new DatabaseSync(':memory:'); t.after(() => sql.close());
  sql.exec('PRAGMA foreign_keys = ON'); sql.exec(DDL);
  let clock = START, n = 0, keyN = 0, signedIn = null;
  const service = createNoahEyeService({
    open: true, store: createNoahEyeStore({ db: d1(sql).db }), now: () => clock,
    uuid: () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`, newKey: () => 'ek1.' + String(++keyN).padStart(43, 'k'),
    owner: async () => (signedIn ? { owner: signedIn, name: 'Operator' } : null),
  });
  const call = async request => { const response = await service.handle(request); return { status: response.status, body: await response.json() }; };
  return {
    signIn: owner => { signedIn = owner; }, tick: ms => { clock += ms; },
    get: (query, key) => call(new Request(`${API}?${query}`, { headers: key ? { [EYE_KEY_HEADER]: key } : {} })),
    post: async (body, key) => call(new Request(API, { method: 'POST', body: JSON.stringify(body), headers: {
      Origin: ORIGIN, 'Content-Type': 'application/json', ...(signedIn ? { [OWNER_SCOPE_HEADER]: await ownerScopeFor(signedIn) } : {}), ...(key ? { [EYE_KEY_HEADER]: key } : {}) } })),
  };
}

void test('R-07 一覧と名札: 運営者には全部の頁の変更が 1 つの並びで届き、送った時刻と、運営者か鍵の名札が付く', async t => {
  const w = world(t);
  w.signIn(OWNER);
  const made = await w.post({ action: 'createKey', label: 'Kyoto', audience: 'guest', mode: 'publish' });
  assert.equal(made.status, 200);
  assert.equal((await w.post({ action: 'publish', ops: [rename('o1', '/noah')] })).status, 200);
  w.signIn(null); w.tick(60_000);
  assert.equal((await w.post({ action: 'publish', ops: [rename('k1', '/noah/help')] }, made.body.key)).status, 200);
  w.tick(60_000);
  assert.equal((await w.post({ action: 'publish', ops: [rename('k2', '*')] }, made.body.key)).status, 200);
  w.signIn(OWNER);
  const { rows } = (await w.get('who=1')).body;
  const seen = Object.fromEntries(rows.map(row => [row.clientId, [row.page, row.at, row.author, row.keyLabel]]));
  assert.deepEqual(seen, {
    o1: ['/noah', START, 'owner', null],
    k1: ['/noah/help', START + 60_000, 'key', 'Kyoto'],
    k2: ['*', START + 120_000, 'key', 'Kyoto'],
  });
});

void test('R-07 履歴: 取り下げた後も、運営者と鍵の人の一覧に行が残り、元の時刻と値のまま状態だけが変わる', async t => {
  const w = world(t);
  w.signIn(OWNER);
  const made = await w.post({ action: 'createKey', label: 'Kyoto', audience: 'guest', mode: 'publish' });
  w.signIn(null);
  const sent = await w.post({ action: 'publish', ops: [rename('k1', '/noah')] }, made.body.key);
  w.tick(5_000);
  assert.equal((await w.post({ action: 'withdraw', ids: [sent.body.rows[0].id] }, made.body.key)).body.changed, 1);
  assert.deepEqual((await w.get('path=/noah')).body.ops, [], '全員の画面からは消える');
  const mine = (await w.get('who=1', made.body.key)).body.rows;
  w.signIn(OWNER);
  // 鍵を取り消しても、履歴は残る。
  assert.equal((await w.post({ action: 'revokeKey', keyId: made.body.view.id })).body.changed, 1);
  const owners = (await w.get('who=1')).body.rows;
  for (const rows of [mine, owners]) {
    assert.deepEqual(rows.map(row => [row.clientId, row.state, row.at, row.decidedAt, row.value]), [['k1', 'withdrawn', START, START + 5_000, 'After k1']]);
  }
});

void test('R-07 この端末の一覧: 頁を分けずに 1 つに並び、足しても通信しない（公開していない人の編集は送らない）', t => {
  const before = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls += 1; throw new Error('network'); };
  t.after(() => { globalThis.fetch = before; });
  const storage = new FakeStorage(), store = new EyeOpsStore(storage, () => START);
  for (const page of ['/noah', '/noah/help', '*']) store.add({ type: 'hide', key: 'k:' + page, page, kind: 'card', name: 'A', src: 's' });
  assert.deepEqual(store.ops.map(op => op.page).sort(), ['*', '/noah', '/noah/help']);
  // 開き直しても、全部の頁の分が 1 つの並びで戻る。
  assert.equal(new EyeOpsStore(storage, () => START).ops.length, 3);
  assert.equal(calls, 0);
});

void test('R-07 新しい鍵の既定: 鍵を作る欄の、最初に選ばれている公開の仕方は「すぐ公開」', () => {
  // 欄は Eye の本体（DOM）の中で作るので、ここだけは元のコードの選択肢の並びを読む。select は最初の選択肢が既定になる。
  const kit = source('../lib/eye/kit.ts');
  const modes = [...kit.matchAll(/\[\s*'(publish|approval)'\s*,\s*'mode(?:Now|Wait)'\s*\]/g)].map(match => match[1]);
  assert.deepEqual(modes, ['publish', 'approval']);
  assert.doesNotMatch(kit, /how\.value\s*=\s*'approval'/);
});

void test('R-08 人に渡す入口: 何が保存されていても英語の guest で開き、案内の文に日本語が無い。運営者は ?for=avokado のメニュー', () => {
  for (const stored of [null, ...['avokado', 'salon', 'guest'].map(audience => ({ audience, since: 1 }))]) {
    for (const query of ['', 'for=guest', 'for=unknown'])
      assert.deepEqual(eyeDecision('/eye', new URLSearchParams(query), stored), { kind: 'enter', audience: 'guest' });
    // メニューの頁は、Eye の扉を出さない（app/eye/page.tsx がメニューを描く）。
    assert.deepEqual(eyeDecision('/eye', new URLSearchParams('for=avokado'), stored), { kind: 'none' });
  }
  assert.equal(EYE_AUDIENCE_TEXT.guest.lang, 'en');
  assert.doesNotMatch(JSON.stringify(EYE_AUDIENCE_TEXT.guest), /[ぁ-ヿ一-龥]/u);
});

void test('R-08 言語: /eye から入った人は、ホームも詳細も guest（英語）のまま。出た後の普通の住所では、固定しない', () => {
  const tab = new FakeStorage(), none = new URLSearchParams();
  writeEyeState('avokado', tab, 1);
  const entered = eyeDecision('/eye', none, readEyeState(tab));
  assert.equal(entered.kind, 'enter');
  writeEyeState(entered.audience, tab, 2);
  for (const path of ['/eye/preview', '/eye/noah/ready/agent', '/eye/noah/discover/agent', '/eye/noah/help'])
    assert.deepEqual(eyeDecision(path, none, readEyeState(tab)), { kind: 'enter', audience: 'guest' }, path);
  for (const path of ['/eye/preview', '/eye/noah/ready/agent'])
    assert.deepEqual(eyeDecision(eyeNormalHref(path), none, readEyeState(tab)), { kind: 'none' }, path);
  // 言語の固定は、この決め方の答え（guest か）だけで決まる。固定は保存した言語を書き換えないので、出れば元の言語に戻る。
  const route = source('../components/noah-route-locale.tsx');
  assert.match(route, /eyeDecision\(/);
  assert.match(route, /audience === 'guest'/);
  assert.doesNotMatch(route, /setItem/);
});

void test('R-07 読む口: 何も持たない人の答えに、送った時刻・名札・鍵の番号・作った人が無い。当てる順は、送った順のまま', async t => {
  const w = world(t);
  w.signIn(OWNER);
  const made = await w.post({ action: 'createKey', label: 'Kyoto', audience: 'guest', mode: 'publish' });
  // 同じ部品を、運営者と鍵の人が、時刻を変えて何回も変える。別の部品も間に入れる。
  const part = '/noah|title|h1|0|same', card = { key: 'card:a', page: '*', kind: 'card' };
  const sends = [['a', { key: part }], ['b', card], ['c', { key: part }], ['d', { key: '/noah|title|h1|0|other' }], ['e', card], ['f', { key: part }]];
  for (const [i, [id, over]] of sends.entries()) {
    w.signIn(i % 2 ? null : OWNER); w.tick(1_000);
    assert.equal((await w.post({ action: 'publish', ops: [rename(id, '/noah', over)] }, i % 2 ? made.body.key : undefined)).status, 200, id);
  }
  w.signIn(null);
  const { body } = await w.get('path=/noah');
  assert.deepEqual(body.ops.map(op => op.value), ['After d', 'After e', 'After f'], '部品ごとに最後の変更だけが、送った順に並ぶ');
  assert.ok(body.ops.every(op => op.at === 0));
  const text = JSON.stringify(body);
  for (const word of ['Kyoto', made.body.view.id, OWNER, 'keyLabel', 'keyId', 'author', 'decidedAt', 'clientId', 'created', String(START).slice(0, 7)]) assert.equal(text.includes(word), false, word);
  // ブラウザの側も、並びの順のまま当てる（時刻では並べ直さない）。
  assert.deepEqual(eyePublishedFrom(body).map(op => op.value), ['After d', 'After e', 'After f']);
  const again = { ...body, ops: ['1', '2', '3'].map((value, i) => ({ ...body.ops[0], id: `00000000-0000-4000-8000-99999999999${i}`, value })) };
  assert.equal(planEyeOps(eyePublishedFrom(again), '/noah').parts.get(body.ops[0].key).text, '3', '後ろの物が勝つ');
  // 運営者と鍵の人の一覧には、今までどおり時刻がある。
  assert.ok((await w.get('who=1', made.body.key)).body.rows.every(row => row.at > START));
});

void test('承認: 運営者の一覧（新しい 300 件）に無い番号は、黙って終わらず 404。1 行も変えない', async t => {
  const w = world(t);
  w.signIn(OWNER);
  const made = await w.post({ action: 'createKey', label: 'Kyoto', audience: 'guest', mode: 'approval' });
  w.signIn(null);
  const old = (await w.post({ action: 'publish', ops: [rename('old', '/noah')] }, made.body.key)).body.rows[0].id;
  w.signIn(OWNER); w.tick(1_000);
  for (let i = 0; i < 6; i++) assert.equal((await w.post({ action: 'publish', ops: Array.from({ length: 50 }, (_, n) => rename(`o${i}-${n}`, '/noah')) })).status, 200);
  w.signIn(null); w.tick(1_000);
  const fresh = (await w.post({ action: 'publish', ops: [rename('fresh', '/noah/help')] }, made.body.key)).body.rows[0].id;
  w.signIn(OWNER);
  const absent = '00000000-0000-4000-8000-aaaaaaaaaaaa';
  for (const ids of [[old], [absent], [fresh, old]]) assert.deepEqual(await w.post({ action: 'approve', ids }), { status: 404, body: { error: 'not-found' } });
  assert.deepEqual((await w.get('path=/noah/help')).body.ops, [], '一緒に送った行も、承認していない');
  assert.deepEqual((await w.post({ action: 'approve', ids: [fresh] })).body, { ok: true, changed: 1 });
  assert.deepEqual((await w.post({ action: 'approve', ids: [fresh] })).body, { ok: true, changed: 0 }, 'もう承認した行は、今までどおり 0');
});
