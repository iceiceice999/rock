// こどもの Ark を、18 歳になった本人へ渡す（作業票 417 の E9）。渡した記録が残り、親から見えなくなる事を確かめる。
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { noahArkCanHandOver } from '../lib/noah-ark.ts';
import { createNoahArkApi } from '../lib/noah-ark-api.ts';
import { ownerScopeFor, OWNER_SCOPE_HEADER } from '../lib/owner-intent.ts';
import { NOAH_ARK_MESSAGES } from '../lib/noah-i18n-ark.ts';
import { TEIKIBIN_MIGRATIONS, teikibinFixture } from './fixtures/noah/teikibin.mjs';
import { screen } from './fixtures/noah/screen.mjs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const MIGRATIONS = [...TEIKIBIN_MIGRATIONS, '0084_noah_ark_children.sql', '0149_noah_ark_handovers.sql'];
const jst = (year, month, day) => Date.UTC(year, month - 1, day, 3), DAY = 86_400_000;
let requests = 0;
/** 2008-12 生まれを 2026-09 に登録して、2027-01（18 歳の誕生月の次の月）まで進めた台。 */
async function grown(t, { migrations = MIGRATIONS } = {}) {
  const f = teikibinFixture(t, { migrations, now: jst(2026, 9, 10) });
  const api = createNoahArkApi({ db: f.db, now: () => f.deps.now(), open: true, hasEsim: async (owner) => owner.startsWith('parent'),
    authenticate: async (request) => { const user = request.headers.get('x-test-user'); if (!user) throw Error('UNAUTHORIZED'); return user; } });
  const call = async (who, body) => {
    const headers = { origin: 'https://noah.test', 'content-type': 'application/json', 'x-test-user': who, [OWNER_SCOPE_HEADER]: await ownerScopeFor(who) };
    const response = await api(new Request('https://noah.test/api/noah/ark', body ? { method: 'POST', headers, body: JSON.stringify(body) } : { headers }));
    return { status: response.status, body: await response.json() };
  };
  const add = async (label, birthMonth) => (await call('parent-a', { action: 'child.add', label, birthMonth, requestId: `00000000-0000-4000-8000-${String(++requests).padStart(12, '0')}` })).body.children.find((item) => item.label === label).id;
  const id = await add('ひみつの呼び名', '2008-12'), young = await add('ちいさい子', '2020-01');
  f.advance(120 * DAY); // 2027-01-08
  await call('parent-a');
  return { f, call, id, young, offer: async (who = 'parent-a', childId = id) => call(who, { action: 'child.handover', childId }), receive: async (who, code) => call(who, { action: 'handover.receive', code }),
    row: () => f.sql.prepare('SELECT * FROM noah_ark_handovers WHERE child_id=?').get(id) };
}

void test('migration: 2 回流しても定義が変わらず、2 つの置き場所が同じ。消す文が無い', () => {
  const ddl = read('../drizzle/0149_noah_ark_handovers.sql');
  assert.equal(read('../drizzle-main/0149_noah_ark_handovers.sql'), ddl);
  assert.doesNotMatch(ddl.replace(/^--.*$/gm, ''), /\b(DROP|DELETE|UPDATE|ALTER)\b/i);
  const sql = new DatabaseSync(':memory:'), shape = () => JSON.stringify(sql.prepare('SELECT name, sql FROM sqlite_master ORDER BY name').all());
  sql.exec(ddl); const first = shape(); sql.exec(ddl); assert.equal(shape(), first); sql.close();
});

void test('渡せるのは、18 歳の誕生月の次の月から', () => {
  assert.deepEqual(['2026-11', '2026-12', '2027-01'].map((month) => noahArkCanHandOver('2008-12', month)), [false, false, true]);
});

void test('渡す: 記録が残り、親の一覧から消え、受け取った人に年輪の数だけが見える', async (t) => {
  const w = await grown(t);
  const before = (await w.call('parent-a')).body.children.sort((a, b) => a.rings - b.rings);
  assert.deepEqual(before.map((item) => [item.label, item.canHandOver, item.rings]), [['ひみつの呼び名', true, 3], ['ちいさい子', false, 5]]);
  const { status, body } = await w.offer();
  assert.equal(status, 200);
  assert.match(body.handover.code, /^([0-9A-HJKMNP-TV-Z]{5}-){5}[0-9A-HJKMNP-TV-Z]$/);
  // 合言葉そのものは、どこにも残らない。もう 1 回開いても出ない。
  assert.doesNotMatch(JSON.stringify(w.row()), new RegExp(body.handover.code.replaceAll('-', '')));
  assert.equal((await w.call('parent-a')).body.handover, undefined);
  // 小文字・空白で打っても通る。eSIM は要らない。
  const got = await w.receive('grown-child', ` ${body.handover.code.toLowerCase().replaceAll('-', ' ')} `);
  assert.deepEqual([got.status, got.body.receivedRings, got.body.received.map((row) => row.rings)], [200, 3, [3]]);
  assert.deepEqual((await w.call('parent-a')).body.children.map((item) => item.label), ['ちいさい子']);
  assert.deepEqual((await w.call('grown-child')).body.received.map((row) => row.rings), [3]);
  assert.deepEqual((await w.call('parent-a')).body.received, []);
  // 呼び名・生まれた年月・親の印は、どの表にも残らない。
  const child = w.f.sql.prepare('SELECT * FROM noah_ark_children WHERE id=?').get(w.id), row = w.row();
  assert.deepEqual([child.parent_owner_id, child.label, child.birth_month, child.state], [null, null, null, 'removed']);
  assert.deepEqual([row.receiver_owner_id, row.rings, row.code_sha256, row.code_until], ['grown-child', 3, null, null]);
  assert.doesNotMatch(JSON.stringify([child, row]), /parent-a|ひみつ|2008-12/);
});

void test('1 つの合言葉は 1 回だけ。同時に 2 人が送っても、1 人だけ', async (t) => {
  const w = await grown(t), { code } = (await w.offer()).body.handover;
  const both = await Promise.all([w.receive('grown-child', code), w.receive('someone', code)]);
  assert.deepEqual(both.map((item) => item.status).sort((a, b) => a - b), [200, 409]);
  assert.equal((await w.receive('someone', code)).status, 409);
  assert.equal((await w.offer()).status, 409);
});

void test('受け取れない時は、どれも同じ答え: 期限切れ・作り直す前・ちがう合言葉・形の違い・親が自分で', async (t) => {
  const w = await grown(t), old = (await w.offer()).body.handover.code, { code } = (await w.offer()).body.handover;
  assert.notEqual(old, code);
  const refused = [await w.receive('grown-child', old), await w.receive('grown-child', '0'.repeat(26)), await w.receive('grown-child', 'abc'), await w.receive('grown-child', 42), await w.receive('parent-a', code)];
  assert.equal(new Set(refused.map((item) => `${item.status} ${item.body.error}`)).size, 1);
  assert.equal(refused[0].status, 409);
  w.f.advance(7 * DAY - 1);
  const late = await grown(t), lateCode = (await late.offer()).body.handover.code;
  late.f.advance(7 * DAY);
  assert.equal((await late.receive('grown-child', lateCode)).status, 409);
  // 期限のすぐ前なら通る。
  assert.equal((await w.receive('grown-child', code)).status, 200);
});

void test('渡せない: 18 歳前の子・ほかの人のこども・親が登録を消した後', async (t) => {
  const w = await grown(t);
  assert.equal((await w.offer('parent-a', w.young)).status, 409);
  assert.equal((await w.offer('parent-b')).status, 409);
  const { code } = (await w.offer()).body.handover;
  await w.call('parent-a', { action: 'child.remove', childId: w.id });
  assert.equal((await w.receive('grown-child', code)).status, 409);
});

void test('途中で止まったら、記録も登録も元のまま。もう 1 回送れば受け取れる', async (t) => {
  const w = await grown(t), { code } = (await w.offer()).body.handover;
  w.f.hooks.failBatch = (_batch, index) => index === 1;
  assert.equal((await w.receive('grown-child', code)).status, 503);
  assert.equal(w.row().received_at, null);
  assert.equal((await w.call('parent-a')).body.children.length, 2);
  w.f.hooks.failBatch = undefined;
  assert.equal((await w.receive('grown-child', code)).status, 200);
});

void test('渡す表がまだ無くても、こどもの一覧は読める', async (t) => {
  const w = await grown(t, { migrations: MIGRATIONS.slice(0, -1) });
  const view = await w.call('parent-a');
  assert.deepEqual([view.status, view.body.children.length, view.body.received], [200, 2, []]);
});

void test('画面: 渡せる子にだけ「本人へ渡す」。合言葉と、消える物の説明が出る。文は 6 言語', async () => {
  const base = { open: true, signedIn: true, ownerScope: 'owner-v1:x', ark: 1, canRegister: true, esim: true, limit: 6, received: [] };
  const kid = (id, canHandOver) => ({ id, label: `子${id}`, birthMonth: '2008-12', age: 18, rings: 3, graduated: canHandOver, canHandOver });
  const sent = [];
  const ui = screen({ fetch: async (request) => {
    if (request.method !== 'POST') return { body: { ...base, children: [kid('a', true), kid('b', false)] } };
    sent.push(request.body);
    return { body: { ...base, children: [kid('a', true)], handover: { childId: 'a', code: 'ABCDE-12345', until: jst(2027, 1, 15) } } };
  } });
  const view = ui.mount('components/noah-ark.tsx'); await view.flush();
  assert.equal(view.find('button', '本人へ渡す').length, 1);
  await view.click('本人へ渡す');
  assert.match(view.text(), /あなたの一覧から消えます/);
  await view.click('合言葉を作る');
  assert.deepEqual(sent, [{ action: 'child.handover', childId: 'a' }]);
  assert.match(view.text(), /ABCDE-12345/);
  // 受け取る欄は、押した時だけ出る。
  assert.equal(view.find('input').length, 0);
  await view.click('年輪を受け取る');
  assert.match(view.text(), /お金や物に替わる約束ではありません/);
  const slots = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort((a, b) => a.localeCompare(b));
  for (const [ja, others] of Object.entries(NOAH_ARK_MESSAGES)) for (const other of others) assert.deepEqual(slots(other), slots(ja), other);
});
