// 確かめた型の一覧の口と、端末の中で言葉と合わせる式（W-eve-search-to-build-3。lib/noah-make-candidates*.ts）。
// 記録 docs/precedents/rulings/eve-search-to-build.md の 8 章の 3・5・8 を確かめる。
import test from 'node:test';
import assert from 'node:assert/strict';
import { NOAH_MAKE_MATCH_LONG_KEY_CHARS, NOAH_MAKE_MATCH_MIN_KEYS, NOAH_MAKE_READY_MIN_TYPES, NOAH_MAKE_TYPES_MAX, NOAH_MAKE_TYPES_PATH, NOAH_MAKE_TYPES_REUSE_MS, noahMakeEvidence, noahMakeTypeListRead, noahMakeTypeRead, noahMakeTypesServe } from '../lib/noah-make-candidates.ts';
import { createNoahMakeCandidatesApi, NOAH_MAKE_TYPES_NO_WORDS } from '../lib/noah-make-candidates-api.ts';
import { noahMakeSearchAnswer } from '../lib/noah-make-on-miss.ts';
import { noahMakeEntryAnswer } from '../lib/noah-make-entry.ts';
import { ownerScopeFor } from '../lib/owner-intent.ts';

const row = (n, change = {}) => ({ id: 'type-' + n, name: '型 ' + n, keys: ['請求書', '期限'], href: '/noah/engineering?type=type-' + n, connections: [], jev: 'type-example-passed', partsUsable: true, ...change });
const rows = (count, change) => Array.from({ length: count }, (_, n) => row(n + 1, change?.(n + 1)));
const list = (types, extra = {}) => ({ types: types.map(noahMakeTypeRead), connected: null, execution: 'cloud', ...extra });

function world({ open = true, shelf = async () => rows(NOAH_MAKE_READY_MIN_TYPES), connected, cloud = true, owner = 'owner-a' } = {}) {
  const seen = { auth: 0, shelf: 0 };
  const api = createNoahMakeCandidatesApi({ open, cloud, connected, authenticate: async () => { seen.auth += 1; if (!owner) throw Error('UNAUTHORIZED'); return owner; }, shelf: async () => { seen.shelf += 1; return shelf(); } });
  const get = async (path = NOAH_MAKE_TYPES_PATH, init = {}) => { const response = await api(new Request('https://noah.test' + path, init)); return { status: response.status, cache: response.headers.get('cache-control'), body: await response.json() }; };
  return { get, seen };
}

void test('数字は記録の候補のとおり（1 回に 200 件・5 分・型 20）', () => {
  assert.deepEqual([NOAH_MAKE_TYPES_MAX, NOAH_MAKE_TYPES_REUSE_MS, NOAH_MAKE_READY_MIN_TYPES], [200, 300_000, 20]);
});

void test('受入 8: 型が 20（候補）そろう前は、1 件も返さない。そろったら返す。1 回に 200 件まで', async () => {
  for (const count of [0, 1, NOAH_MAKE_READY_MIN_TYPES - 1]) assert.deepEqual((await world({ shelf: async () => rows(count) }).get()).body.types, [], String(count));
  const enough = await world().get();
  assert.equal(enough.status, 200); assert.equal(enough.body.types.length, NOAH_MAKE_READY_MIN_TYPES);
  assert.deepEqual(enough.body.types[0], { id: 'type-1', name: '型 1', keys: ['請求書', '期限'], href: '/noah/engineering?type=type-1', connections: [] });
  assert.equal(enough.body.ownerScope, await ownerScopeFor('owner-a')); assert.equal(enough.body.execution, 'cloud'); assert.equal(enough.body.connected, null);
  assert.equal(enough.cache, 'private, max-age=300', '5 分は、同じ答えを使い回す');
  assert.equal((await world({ shelf: async () => rows(NOAH_MAKE_TYPES_MAX + 50) }).get()).body.types.length, NOAH_MAKE_TYPES_MAX);
});

void test('Jev の例題に通っていない型・部品が欠けた型・形の違う行は、返さない。数えもしない', async () => {
  const bad = [row(901, { jev: 'verified' }), row(902, { jev: true }), row(903, { partsUsable: false }), row(904, { partsUsable: 'yes' }), row(905, { href: 'https://evil.example/' }), row(906, { href: '//evil.example' }), row(907, { href: '/noah/x?q=%E7%A7%98' }),
    row(908, { id: 'a b' }), row(909, { id: 'https://x' }), row(910, { name: '' }), row(911, { keys: [] }), row(912, { keys: ['あ'] }), row(913, { connections: [{ id: 'gmail' }] }), row(914, { name: 'x\u0000y' }), null, 'x', []];
  const served = noahMakeTypesServe([...bad, ...rows(NOAH_MAKE_READY_MIN_TYPES)]);
  assert.deepEqual(served.map(type => type.id), rows(NOAH_MAKE_READY_MIN_TYPES).map(type => type.id));
  // 通っていない行を足しても、20 に届いた事にならない。
  assert.deepEqual(noahMakeTypesServe([...rows(NOAH_MAKE_READY_MIN_TYPES - 1), ...bad]), []);
  // 同じ番号は 1 つ。知らない欄（本人の言葉など）は、落とす。
  const extra = noahMakeTypesServe([...rows(NOAH_MAKE_READY_MIN_TYPES, () => ({ words: '秘密の検索の言葉', owner: 'owner-a', example: '本人の入力' })), row(1)]);
  assert.equal(extra.length, NOAH_MAKE_READY_MIN_TYPES); assert.doesNotMatch(JSON.stringify(extra), /秘密|owner-a|本人の入力/u);
});

void test('接続を 9 件必要とする型は候補から外れ、先頭 8 件だけで使えるとは返さない', async () => {
  const query = '書類を分類する';
  const connections = Array.from({ length: 9 }, (_, i) => ({ id: 'service-' + i, name: '接続 ' + i }));
  const tooMany = row(99, { keys: [query], connections });
  assert.equal(noahMakeTypeRead(tooMany), null);
  assert.equal(noahMakeTypeListRead({ types: [tooMany] }), null);
  assert.deepEqual(noahMakeTypesServe([...rows(NOAH_MAKE_READY_MIN_TYPES - 1), tooMany]), []);
  const { body } = await world({ shelf: async () => [...rows(NOAH_MAKE_READY_MIN_TYPES), tooMany],
    connected: async () => connections.slice(0, 8).map(connection => connection.id) }).get();
  assert.equal(body.types.length, NOAH_MAKE_READY_MIN_TYPES);
  assert.equal(noahMakeSearchAnswer(query, noahMakeEvidence(query, body)).kind, 'wait');
  assert.equal(noahMakeTypeRead({ ...tooMany, connections: connections.slice(0, 8) })?.connections.length, 8);
});

void test('受入 5: 口は、検索の言葉を受け取らない（問いの付いた求めは 400）。読むだけ', async () => {
  const w = world();
  for (const path of ['?q=%E8%AB%8B%E6%B1%82%E6%9B%B8', '?words=x', '?']) {
    const reply = await w.get(NOAH_MAKE_TYPES_PATH + path);
    if (path === '?') { assert.equal(reply.status, 200, '空の問いは、問いが無いのと同じ'); continue; }
    assert.deepEqual([reply.status, reply.body], [400, { error: NOAH_MAKE_TYPES_NO_WORDS }], path);
  }
  for (const method of ['POST', 'PUT', 'DELETE']) assert.equal((await w.get(NOAH_MAKE_TYPES_PATH, { method })).status, 405, method);
});

void test('設定が閉じている時は、本人も棚も読まずに 404。棚が読めない時は 503。本人でない時は 401', async () => {
  const closed = world({ open: false });
  assert.deepEqual(await closed.get(), { status: 404, cache: 'private, no-store', body: { error: 'not_found' } });
  assert.deepEqual(closed.seen, { auth: 0, shelf: 0 });
  assert.equal((await world({ shelf: async () => { throw Error('棚が無い'); } }).get()).status, 503);
  const anonymous = world({ owner: null });
  assert.equal((await anonymous.get()).status, 401); assert.equal(anonymous.seen.shelf, 0);
});

void test('つないである物は、本人の分だけを返す。読めない時・型が無い時は null', async () => {
  const withGmail = rows(NOAH_MAKE_READY_MIN_TYPES, n => (n === 1 ? { connections: [{ id: 'gmail', name: 'Gmail' }] } : {}));
  const asked = [];
  const w = world({ shelf: async () => withGmail, connected: async owner => { asked.push(owner); return ['gmail', 'calendar']; } });
  assert.deepEqual((await w.get()).body.connected, ['gmail', 'calendar']); assert.deepEqual(asked, ['owner-a']);
  assert.equal((await world({ shelf: async () => withGmail, connected: async () => { throw Error('読めない'); } }).get()).body.connected, null);
  const none = []; await world({ shelf: async () => [], connected: async owner => { none.push(owner); return []; } }).get();
  assert.deepEqual(none, [], '型が無い時は、つないである物も読まない');
  assert.equal((await world({ cloud: false }).get()).body.execution, null);
});

void test('記録（ログ）に、何も書かない', async t => {
  const logged = [];
  for (const name of ['log', 'info', 'warn', 'error', 'debug']) t.mock.method(console, name, (...args) => logged.push(args));
  await world().get(); await world().get(NOAH_MAKE_TYPES_PATH + '?q=secret'); await world({ shelf: async () => { throw Error('秘密'); } }).get();
  assert.deepEqual(logged, []);
});

void test('受入 3: 端末の中で言葉と合わせる。合う型があれば「すぐ使える」が 3 つまで出る', () => {
  const types = [row(1, { keys: ['領収書'] }), row(2, { keys: ['請求', '期限'] }), row(3, { keys: ['請求書', '期限'] }), row(4, { keys: ['期限', '一覧'] }), row(5, { keys: ['請求書', '期限', '一覧'] }), row(6, { keys: ['請求書'] })];
  const evidence = noahMakeEvidence('請求書の期限を一覧にしたい', list(types));
  assert.deepEqual(evidence.candidates.map(c => c.id), ['type-5', 'type-3', 'type-2', 'type-4'], '合い方の強い順。同じ時は、一覧の順。語 1 つ（3 文字）だけの型は入らない');
  const answer = noahMakeSearchAnswer('請求書の期限を一覧にしたい', evidence);
  assert.equal(answer.kind, 'ready'); assert.deepEqual(answer.candidateIds, ['type-5', 'type-3', 'type-2']);
  assert.deepEqual(noahMakeEntryAnswer('請求書の期限を一覧にしたい', evidence), answer, '入口の薄い関数も、同じ候補を渡せる');
  assert.equal(evidence.types.get('type-5').name, '型 5');
  // 全角・大文字の違いは、合わせる前にそろえる。
  assert.equal(noahMakeSearchAnswer('ＰＤＦ を要約', noahMakeEvidence('ＰＤＦ を要約', list([row(1, { keys: ['pdf', '要約'] })]))).kind, 'ready');
});

void test('よくある短い語が 1 つ当たっただけでは、「すぐ使える」にしない（語 2 つ以上か、長い語 1 つ。数は候補）', () => {
  assert.deepEqual([NOAH_MAKE_MATCH_MIN_KEYS, NOAH_MAKE_MATCH_LONG_KEY_CHARS], [2, 5]);
  const types = list([row(1, { name: '請求書の期限一覧', keys: ['請求書', '期限', '一覧'] })]);
  const kind = (words, from = types) => noahMakeSearchAnswer(words, noahMakeEvidence(words, from)).kind;
  for (const words of ['犬の散歩の写真を一覧にしたい', '賞味期限が近い物で献立を考えたい', '猫の名前を考えたい', '請求書をまとめたい']) assert.equal(kind(words), 'wait', words);
  for (const words of ['請求書の期限を一覧にしたい', '期限を一覧にしたい', '請求書の期限を知りたい']) assert.equal(kind(words), 'ready', words);
  // 「PDF」「メール」「リスト」の 1 語だけでは、関係の無い型に当てない。
  const common = list([row(1, { name: 'PDF の要点', keys: ['pdf', '要約'] }), row(2, { name: '返信メールの下書き', keys: ['メール', '返信', '下書き'] }), row(3, { name: '買い物リスト', keys: ['買い物', 'リスト'] })]);
  for (const words of ['PDF を結合したい', 'メールアドレスを変えたい', 'リストラされた']) assert.equal(kind(words, common), 'wait', words);
  for (const words of ['PDF を要約したい', '長いメールに返信したい', '買い物のリストがほしい']) assert.equal(kind(words, common), 'ready', words);
  // 長い語の線は、ちょうど 5 文字（候補）から。4 文字では当てない。
  for (const [key, want] of [['チェック', 'wait'], ['アンケート', 'ready']]) assert.equal(kind(key + 'を手伝って', list([row(1, { keys: [key] })])), want, key);
  // 同じ語を 2 回書いた型でも、1 つと数える。
  assert.equal(kind('写真を消したい', list([row(1, { keys: ['写真', '写真'] })])), 'wait');
});

void test('合う型が無い時・一覧が無い時・今すぐ動かせる場所が無い時は、今の「待つ」のまま', () => {
  const query = '請求書の期限を一覧にしたい', wait = noahMakeSearchAnswer(query);
  assert.equal(wait.kind, 'wait');
  for (const given of [null, undefined, list([]), list([row(1, { keys: ['領収書'] })]), list([row(1)], { execution: null })]) {
    assert.deepEqual(noahMakeSearchAnswer(query, noahMakeEvidence(query, given)), wait);
    assert.deepEqual(noahMakeEntryAnswer(query, noahMakeEvidence(query, given)), wait);
  }
  assert.deepEqual(noahMakeEntryAnswer(query), wait, '候補を渡さない入口は、今までどおり');
  assert.equal(noahMakeEntryAnswer(''), null);
  // できない物は、型があっても「できない」。
  const insta = 'Instagram の保存済み投稿を一覧にする';
  assert.equal(noahMakeSearchAnswer(insta, noahMakeEvidence(insta, list([row(1, { keys: ['instagram', '保存'] })]))).kind, 'unavailable');
});

void test('つなぐ物が残っている型は、その名前と「つなげば使える」。つないである物が分からない時は、候補にしない', () => {
  const query = 'メールの期限を一覧にしたい', mail = row(1, { keys: ['メール', '期限'], connections: [{ id: 'gmail', name: 'Gmail' }, { id: 'calendar', name: 'カレンダー' }] });
  const unknown = noahMakeSearchAnswer(query, noahMakeEvidence(query, list([mail])));
  assert.equal(unknown.kind, 'wait', 'つないであるかが分からない時は、「つなげば使える」とも言わない');
  const some = noahMakeSearchAnswer(query, noahMakeEvidence(query, list([mail], { connected: ['gmail'] })));
  assert.deepEqual([some.kind, some.candidateId, some.connections], ['connect', 'type-1', ['calendar']]);
  const all = noahMakeSearchAnswer(query, noahMakeEvidence(query, list([mail], { connected: ['gmail', 'calendar'] })));
  assert.deepEqual([all.kind, all.candidateIds], ['ready', ['type-1']]);
});

void test('端末の側でも、形の違う一覧は受け取らない', () => {
  assert.equal(noahMakeTypeListRead(null), null); assert.equal(noahMakeTypeListRead({ types: 'x' }), null);
  assert.equal(noahMakeTypeListRead({ types: [{ id: 'a', name: 'n', keys: ['請求書'], href: 'javascript:alert(1)', connections: [] }] }), null);
  assert.equal(noahMakeTypeListRead({ types: [], connected: ['a b'] }), null);
  assert.equal(noahMakeTypeListRead({ types: Array.from({ length: NOAH_MAKE_TYPES_MAX + 1 }, (_, n) => row(n)) }), null);
  assert.deepEqual(noahMakeTypeListRead({ types: [row(1)], connected: ['gmail'], execution: 'cloud', ownerScope: 'x' }), { types: [noahMakeTypeRead(row(1))], connected: ['gmail'], execution: 'cloud' });
  assert.deepEqual(noahMakeTypeListRead({ types: [] }), { types: [], connected: null, execution: null });
});
