// Eye の段 2 を、千人が使っても壊れない形にする（W-noah-eye-2・R-noah-eye-06）。
// いちばん新しい変更が消えない事、公開中の数が分かる事、鍵の上限を同時の送信でも越えない事、普通の頁がサーバーの「30 秒」を使う事を確かめる。
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { d1 } from './fixtures/noah/sns.mjs';
import { createNoahEyeStore } from '../lib/noah-eye-store.ts';
import { createNoahEyeService } from '../lib/noah-eye-api.ts';
import { EYE_KEY_RATE, EYE_PUBLISHED_LIMIT } from '../lib/eye/publish.ts';
import * as flag from '../lib/eye/flag.ts';
import { EYE_FRESH_MS, EYE_KEY_HEADER, eyeFreshCache, markEyeFresh } from '../lib/eye/flag.ts';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from '../lib/owner-intent.ts';

const ORIGIN = 'https://noah.test', API = `${ORIGIN}/api/noah/eye`, OWNER = 'owner-1', NOW = Date.UTC(2026, 11, 25, 6), DAY = 86_400_000;
const read = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
const rename = (clientId, over = {}) => ({ clientId, type: 'rename', key: 'card:alpha', page: '*', kind: 'card', name: 'Alpha', src: 's', value: 'v-' + clientId, ...over });
const icon = (clientId, over = {}) => rename(clientId, { type: 'icon', value: 'cover:film', ...over });

function world(t, { icons = true } = {}) {
  const sql = new DatabaseSync(':memory:'); t.after(() => sql.close());
  sql.exec('PRAGMA foreign_keys = ON'); sql.exec(read('drizzle/0093_noah_eye.sql'));
  if (icons) sql.exec(read('drizzle/0103_noah_eye_icons.sql'));
  const { db } = d1(sql);
  let clock = NOW, n = 0, signedIn = null, keyN = 0;
  const service = createNoahEyeService({ open: true, store: createNoahEyeStore({ db }), now: () => clock,
    uuid: () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`, newKey: () => 'ek1.' + String(++keyN).padStart(43, 'k'),
    owner: async () => (signedIn ? { owner: signedIn, name: null } : null) });
  const call = async request => { const r = await service.handle(request); return { status: r.status, body: await r.json(), headers: r.headers }; };
  const get = (query, headers = {}) => call(new Request(`${API}?${query}`, { headers }));
  const post = async (body, key) => call(new Request(API, { method: 'POST', body: JSON.stringify(body), headers: { Origin: ORIGIN, 'Content-Type': 'application/json',
    ...(signedIn ? { [OWNER_SCOPE_HEADER]: await ownerScopeFor(signedIn) } : {}), ...(key ? { [EYE_KEY_HEADER]: key } : {}) } }));
  const publish = (ops, key) => post({ action: 'publish', ops }, key);
  const makeKey = async () => { signedIn = OWNER; const made = await post({ action: 'createKey', label: 'K', audience: 'guest', mode: 'publish' }); signedIn = null; return made.body; };
  const count = (table = 'noah_eye_ops') => Number(sql.prepare(`SELECT count(*) AS n FROM ${table}`).get().n);
  return { sql, get, post, publish, makeKey, count, signIn: o => { signedIn = o; }, tick: ms => { clock += ms; } };
}

void test('同じ部品を 401 回変えて公開しても、最後の変更が出る。返るのは部品と種類ごとに 1 件だけ', async t => {
  const w = world(t); w.signIn(OWNER);
  for (let i = 0; i < 401; i += 50) {
    assert.equal((await w.publish(Array.from({ length: Math.min(50, 401 - i) }, (_, j) => rename(`c${i + j}`)))).status, 200);
    if (i % 100) w.tick(1000); // 同じ時刻に 2 回送った分も、後の物が勝つ。
  }
  assert.equal(w.count(), 401);
  const { ops } = (await w.get('path=/noah')).body;
  assert.deepEqual(ops.map(op => op.value), ['v-c400']);
  // 最後の 1 件を取り消すと、その前の公開中の物が出る。
  const last = w.sql.prepare("SELECT id FROM noah_eye_ops WHERE client_id = 'c400'").get().id;
  assert.equal((await w.post({ action: 'withdraw', ids: [last] })).body.changed, 1);
  assert.deepEqual((await w.get('path=/noah')).body.ops.map(op => op.value), ['v-c399']);
});

void test('公開中の部品が上限を越えたら、新しい物を残す。運営者には公開中の数と上限が返り、ほかの人には返らない', async t => {
  const w = world(t); w.signIn(OWNER);
  const total = EYE_PUBLISHED_LIMIT + 5;
  for (let i = 0; i < total; i += 50) { await w.publish(Array.from({ length: Math.min(50, total - i) }, (_, j) => rename(`p${i + j}`, { key: `card:${i + j}` }))); w.tick(1000); }
  await w.publish([rename('other', { page: '/noah/help', key: '/noah/help|g:text|p|0|x', kind: 'text' })]);
  const { ops } = (await w.get('path=/noah')).body;
  assert.equal(ops.length, EYE_PUBLISHED_LIMIT);
  assert.equal(ops.at(-1).value, `v-p${total - 1}`, '後の操作が勝つので、新しい物が後ろ');
  assert.equal(ops[0].value, 'v-p5', '消えるのは、いちばん古い物');
  assert.deepEqual((await w.get('who=1')).body.live, { total: total + 1, fullest: total + 1, limit: EYE_PUBLISHED_LIMIT });
  w.signIn(null);
  assert.equal('live' in (await w.get('who=1')).body, false);
});

void test('401 体の詳細で 1 か所ずつ変えても、最初の Agent の変更が、その詳細に出る。ほかの Agent だけの行は入らない', async t => {
  const w = world(t); w.signIn(OWNER);
  const total = EYE_PUBLISHED_LIMIT + 1, all = '/noah/agents#*';
  const on = (page, id) => rename(id, { page, key: page + '|g:heading|h2|0|x', kind: 'heading' });
  const pages = async query => { const r = await w.get(query); assert.equal(r.status, 200); return r.body.ops.map(op => op.page); };
  for (const [base, tag] of [['/noah/ready/agent', 'r'], ['/noah', 'h']]) {
    for (let i = 0; i < total; i += 50) { assert.equal((await w.publish(Array.from({ length: Math.min(50, total - i) }, (_, j) => on(`${base}#pkg:${i + j}`, `${tag}${i + j}`)))).status, 200); w.tick(1000); }
    const ask = 'path=' + base + '&agent=';
    assert.deepEqual(await pages(ask + encodeURIComponent('pkg:0')), [`${base}#pkg:0`]);
    assert.deepEqual(await pages(ask + encodeURIComponent('pkg:400')), [`${base}#pkg:400`]);
    // 番号がまだ無い・形が合わない・知らない番号の時は、番号の付いた行を返さない。
    for (const agent of ['', '*', 'a|b', 'pkg:0#x', 'none']) assert.deepEqual(await pages(ask + encodeURIComponent(agent)), [], agent);
  }
  // 番号を渡さない時は、今までどおり。
  assert.equal((await pages('path=/noah/ready/agent')).length, EYE_PUBLISHED_LIMIT);
  assert.deepEqual(await pages('path=/noah'), []);
  // どの頁でも（*）の物と、全部の詳細の物は、番号があっても返る。ホームだけの物は、詳細には返らず、ホームには返る。
  await w.publish([rename('star'), on(all, 'every'), on('/noah', 'home')]);
  assert.deepEqual(await pages('path=/noah/ready/agent&agent=pkg%3A0'), ['/noah/ready/agent#pkg:0', '*', all]);
  assert.deepEqual(await pages('path=/noah&agent=pkg%3A0'), ['/noah#pkg:0', '*', all]);
  assert.deepEqual(await pages('path=/noah&agent='), ['*', '/noah']);
  assert.deepEqual(await pages('path=/noah/ready/agent&agent='), ['*', all]);
  assert.equal((await w.get('path=/noah&agent=pkg%3A0')).headers.get('cache-control'), 'public, max-age=30');
});

void test('普通の頁の門は、詳細の外枠の番号を送る。同じ住所のまま番号が出る・変わる・消える時だけ、読み直す', () => {
  const calls = [], effects = [], frames = [], seen = [];
  let ids = [], changed = null;
  const doc = { hidden: false, body: {}, querySelector: () => ({}), querySelectorAll: () => ids.map(id => ({ getAttribute: () => id })), addEventListener() {}, removeEventListener() {} };
  const modules = { react: { useRef: value => ({ current: value }), useEffect: run => { effects.push(run); } }, 'next/navigation': { usePathname: () => '/noah', useSearchParams: () => new URLSearchParams(), useRouter: () => ({}) }, '@/lib/eye/flag': flag };
  const code = ts.transpileModule(read('components/eye-gate.tsx'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
  const unit = { exports: {} };
  // oxlint-disable-next-line typescript/no-implied-eval -- 自分のコードを、偽の画面で動かす。
  new Function('require', 'exports', 'document', 'window', 'fetch', 'MutationObserver', 'requestAnimationFrame', 'cancelAnimationFrame', code)(id => modules[id], unit.exports, doc, {}, url => { calls.push(new URL(url, ORIGIN).searchParams.get('agent')); return new Promise(() => {}); },
    class { constructor(run) { changed = run; } observe(target, options) { seen.push(options); } disconnect() { changed = null; } }, run => frames.push(run), () => {});
  unit.exports.default();
  const stops = effects.map(run => run()).filter(Boolean);
  const turn = next => { ids = next; changed(); changed(); while (frames.length) frames.shift()(); };
  assert.deepEqual(calls, ['']);
  turn([]); turn(['market:package:a']); turn(['market:package:a']); turn(['b', 'b']); turn(['b', 'c']);
  assert.deepEqual(calls, ['', 'market:package:a', 'b', '']);
  assert.deepEqual(seen, [{ childList: true, subtree: true, attributes: true, attributeFilter: ['data-noah-agent-id'] }]);
  stops.forEach(stop => stop()); assert.equal(changed, null, '頁を離れたら、見るのをやめる');
  // Eye の本体も同じ番号で読み、番号が変わったら読み直す。
  const kit = read('lib/eye/kit.ts');
  assert.equal(kit.match(/remote\.published\(/g).length, 1);
  assert.match(kit, /remote\.published\(location\.pathname, agent\)/);
  assert.match(kit, /agentNow\(\) !== readAgent\) followPublished\(\)/);
});

void test('並べ替え・隠す・名前は種類が違うので、どれも残る。前に動かした順も変わらない', async t => {
  const w = world(t); w.signIn(OWNER);
  await w.publish([rename('a1', { type: 'move', value: 'front' }), rename('b1', { key: 'card:beta', type: 'move', value: 'front' }), rename('a2'), rename('a3', { type: 'hide', value: undefined })]);
  assert.deepEqual((await w.get('path=/noah')).body.ops.map(op => [op.key, op.type]), [['card:alpha', 'move'], ['card:beta', 'move'], ['card:alpha', 'rename'], ['card:alpha', 'hide']]);
});

void test('鍵の上限: 同時に 10 回送っても、10 分の上限を越えない。断った送信は 1 行も足さない', async t => {
  const w = world(t), made = await w.makeKey();
  const answers = await Promise.all(Array.from({ length: 10 }, (_, i) => w.publish(Array.from({ length: 12 }, (_, j) => rename(`x${i}-${j}`)), made.key)));
  assert.equal(answers.filter(a => a.status === 200).length, Math.floor(EYE_KEY_RATE.perWindow / 12));
  assert.ok(answers.every(a => a.status === 200 || a.status === 429));
  assert.equal(w.count() + w.count('noah_eye_icons'), 36);
  // 鍵の人のアイコンは、上限を見る前に 403（R-noah-eye-25）。1 行も入らない。
  assert.equal((await w.publish([icon('xi')], made.key)).status, 403); assert.equal(w.count('noah_eye_icons'), 0);
  // 残りの 4 件は入り、5 件目は入らない。
  assert.equal((await w.publish(Array.from({ length: 5 }, (_, j) => rename(`y${j}`)), made.key)).status, 429);
  assert.equal((await w.publish(Array.from({ length: 4 }, (_, j) => rename(`y${j}`)), made.key)).status, 200);
  assert.equal(w.count() + w.count('noah_eye_icons'), EYE_KEY_RATE.perWindow);
  // 答えが途中で切れて同じ物を送り直した時は、上限に着いていても、入った行が返る（増えない）。
  const again = await w.publish(Array.from({ length: 4 }, (_, j) => rename(`y${j}`)), made.key);
  assert.equal(again.status, 200); assert.equal(again.body.inserted, 0); assert.equal(again.body.rows.length, 4);
  // ほかの鍵の数には入らない。
  const other = await w.makeKey();
  assert.equal((await w.publish([rename('z')], other.key)).status, 200);
});

void test('鍵の上限: 1 日の上限も、足す文の中で守る', async t => {
  const w = world(t), made = await w.makeKey();
  let n = 0;
  for (let i = 0; i < Math.floor(EYE_KEY_RATE.perDay / 40); i++) { assert.equal((await w.publish(Array.from({ length: 40 }, () => rename(`d${n++}`)), made.key)).status, 200); w.tick(EYE_KEY_RATE.windowMs + 1); }
  const rest = EYE_KEY_RATE.perDay - n;
  const answers = await Promise.all(Array.from({ length: 10 }, (_, i) => w.publish(Array.from({ length: 4 }, (_, j) => rename(`e${i}-${j}`)), made.key)));
  assert.equal(answers.filter(a => a.status === 200).length, Math.floor(rest / 4));
  assert.equal(w.count(), n + Math.floor(rest / 4) * 4);
  assert.ok(w.count() <= EYE_KEY_RATE.perDay);
  w.tick(DAY);
  assert.equal((await w.publish([rename('next')], made.key)).status, 200);
});

void test('運営者には鍵の上限をかけない。1 回の送信は、送った順に並ぶ', async t => {
  const w = world(t); w.signIn(OWNER);
  const ops = Array.from({ length: 50 }, (_, i) => rename(`o${i}`, { key: `card:${i}` }));
  assert.equal((await w.publish(ops)).body.inserted, 50);
  assert.equal((await w.publish(ops)).body.inserted, 0);
  assert.deepEqual((await w.get('path=/noah')).body.ops.map(op => op.value), ops.map(op => op.value));
});

void test('普通の頁は、持っている答えを使う。公開した本人のブラウザだけ、すぐ後は新しく読む', () => {
  const gate = read('components/eye-gate.tsx');
  assert.match(gate, /credentials: 'omit', cache: eyeFreshCache\(\)/);
  assert.doesNotMatch(gate, /no-store/);
  const map = new Map(), store = { getItem: k => map.get(k) ?? null, setItem: (k, v) => map.set(k, v), removeItem: k => map.delete(k) };
  assert.equal(eyeFreshCache(1000, store), 'default');
  markEyeFresh(1000, store);
  assert.equal(eyeFreshCache(1000, store), 'reload');
  assert.equal(eyeFreshCache(999 + EYE_FRESH_MS, store), 'reload');
  assert.equal(eyeFreshCache(1000 + EYE_FRESH_MS, store), 'default');
  assert.equal(eyeFreshCache(999, store), 'default', '時計が戻った時は、普通に読む');
  assert.ok(EYE_FRESH_MS > 30_000);
  const broken = { getItem() { throw new Error('x'); }, setItem() { throw new Error('x'); } };
  markEyeFresh(1, broken); assert.equal(eyeFreshCache(1, broken), 'default');
  // 公開の答えの行を、読み直しの前に当てる。公開中の数と上限を、運営者の画面に出す。
  const kit = read('lib/eye/kit.ts');
  assert.ok(kit.indexOf('eyePublishedFrom({ ops: (Array.isArray(result.data.rows)') < kit.indexOf('store.removeIds(list.map(op => op.id));'));
  assert.match(kit, /role === 'owner' && live\) put\(box, el\('p', 'note', t\('liveCount'/);
});
