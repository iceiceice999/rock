// ホームの「仕事を作る」（W-noah-job-create-4、R-noah-job-create-03）。サーバーの口と画面。本物のインスタへは 1 件も送らない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { screen } from './fixtures/noah/screen.mjs';
import { createNoahCreateApi, noahCreateInstagramNeed } from '../lib/noah-create-api.ts';
import { createNoahCreateEngine, parseNoahCreateFlag } from '../lib/noah-create.ts';
import { noahInfluencerKind } from '../lib/noah-create-influencer.ts';
import { NOAH_CREATE_IG_PUBLISH_SCOPE } from '../lib/noah-create-instagram.ts';
import { NOAH_CREATE_FIRST_BLUEPRINT, noahCreateKindFor } from '../lib/noah-create-kinds.ts';
import { createNoahCreateStore } from '../lib/noah-create-store.ts';
import { NOAH_CREATE_MESSAGES } from '../lib/noah-i18n-create.ts';
import { noahTranslate } from '../lib/noah-i18n.ts';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from '../lib/owner-intent.ts';

const source = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const ORIGIN = 'https://noah.test', URL_ = `${ORIGIN}/api/noah/create`, OWNER = 'owner-1';

function db(migrate = true) {
  const sql = new DatabaseSync(':memory:');
  if (migrate) sql.exec(source('drizzle/0103_noah_create.sql'));
  const statement = (query, args = []) => ({
    bind: (...next) => statement(query, next), first: async () => sql.prepare(query).get(...args) ?? null,
    all: async () => ({ results: sql.prepare(query).all(...args) }), run: async () => ({ meta: { changes: Number(sql.prepare(query).run(...args).changes) } }),
  });
  return { sql, prepare: (query) => statement(query), batch: async (list) => { const out = []; for (const item of list) out.push(await item.run()); return out; } };
}
function world(over = {}) {
  const w = { owner: OWNER, link: 'linked', registration: [], need: 'connect', engines: 0, outside: 0, db: db(over.migrate), ...over.state };
  const outside = async () => { w.outside += 1; throw new Error('must not be called'); };
  const kind = noahInfluencerKind({ link: async () => w.link, plan: outside, material: outside, publish: outside, read: outside, ...over.ports });
  w.api = createNoahCreateApi({
    open: true, blueprintId: NOAH_CREATE_FIRST_BLUEPRINT, canPlan: false, instagramNeed: async () => w.need,
    authenticate: async () => { if (!w.owner) throw new Error('UNAUTHORIZED'); return w.owner; },
    engine: () => { w.engines += 1; return createNoahCreateEngine({ open: true, store: createNoahCreateStore(w.db), kindFor: noahCreateKindFor([kind]), registrationMissing: async () => w.registration, notify: outside, authorize: outside }); },
    ...over.deps,
  });
  w.get = async () => { const response = await w.api(new Request(URL_)); return { status: response.status, body: await response.json() }; };
  w.post = async (body = { action: 'start' }, headers = {}) => {
    const response = await w.api(new Request(URL_, { method: 'POST', headers: { origin: ORIGIN, 'content-type': 'application/json', [OWNER_SCOPE_HEADER]: await ownerScopeFor(w.owner || OWNER), ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) }));
    return { status: response.status, body: await response.json() };
  };
  w.runs = () => Number(w.db.sql.prepare('SELECT count(*) AS n FROM noah_create_runs').get().n);
  return w;
}
/** 画面の部品を、本物の口につなぐ。 */
function start(w, props = { ready: true }, locale = 'ja') {
  const ui = screen({ locale, fetch: ({ method, headers, body }) => (method === 'POST' ? w.post(body, headers) : w.get()) });
  return { ui, page: ui.mount('components/noah-create-start.tsx', props) };
}
const links = (page) => page.find('a').map((node) => node.props.href);

void test('受入 4: そろっていれば、1 回押すだけで始まる。計画の口が無い間は「準備中」と正直に出し、何も作らない・送らない', async () => {
  const w = world(), { page, ui } = start(w);
  await page.flush();
  assert.equal(page.find('button', '仕事を作る').length, 1);
  await page.click('仕事を作る');
  await page.flush();
  assert.equal(w.runs(), 1);
  assert.equal(ui.calls.filter((call) => call.method === 'POST').length, 1);
  assert.match(page.text(), /受け付けました。計画を作る仕組みは準備中で、まだ何も作っていません/);
  assert.doesNotMatch(page.text(), /できました|出しました|完了/);
  assert.equal(page.find('button', '仕事を作る').length, 0, '動いている間は、もう一度押させない');
  assert.equal(w.outside, 0);
  const again = start(w).page;
  await again.flush();
  assert.match(again.text(), /準備中/, '開き直しても、今の様子が出る');
  const canPlan = start(world({ deps: { canPlan: true } })).page;
  await canPlan.flush();
  await canPlan.click('仕事を作る');
  await canPlan.flush();
  assert.match(canPlan.text(), /30 日の投稿の計画を作っています/);
});

void test('受入 4: 足りない物だけを聞き、今ある画面へ案内する。足りない間は、仕事を作らない', async () => {
  for (const [state, texts, hrefs] of [
    [{ link: 'missing', need: 'connect' }, [/先に、インスタをつないでください/], ['/noah/sns']],
    [{ link: 'expired', need: 'reconnect' }, [/つなぎ直してください/], ['/noah/sns']],
    [{ link: 'missing', need: 'resume' }, [/自動の送信が止まっています/], ['/noah/sns']],
    [{ link: 'missing', need: 'preparing' }, [/投稿を出す連携は準備中です/], []],
    [{ registration: ['a', 'b'] }, [/登録の項目が足りません/], ['/noah/registration']],
    [{ link: 'missing', registration: ['a'] }, [/インスタをつないで/, /登録の項目/], ['/noah/sns', '/noah/registration']],
  ]) {
    const w = world({ state }), { page } = start(w);
    await page.flush();
    assert.deepEqual(links(page), [], '押す前は、何も聞かない');
    await page.click('仕事を作る');
    await page.flush();
    for (const text of texts) assert.match(page.text(), text);
    assert.deepEqual(links(page), hrefs);
    assert.equal(w.runs(), 0);
    w.link = 'linked'; w.registration = [];
    await page.click('仕事を作る');
    await page.flush();
    assert.equal(w.runs(), 1, 'そろったら、同じボタンで始まる');
  }
  for (const href of ['sns', 'registration']) assert.ok(existsSync(new URL(`../app/noah/${href}/page.tsx`, import.meta.url)));
});

void test('インスタの足りない理由: 投稿を出す許可を求められない間は、つなぐように言わない', () => {
  const now = 1000, good = { provider: 'instagram', status: 'active', sending: 'on', scopes: [NOAH_CREATE_IG_PUBLISH_SCOPE], tokenExpiresAt: null };
  const need = (accounts, canPublish = true) => noahCreateInstagramNeed({ canPublish, now, accounts });
  assert.equal(need([good], false), 'preparing');
  assert.equal(need([]), 'connect');
  assert.equal(need([{ ...good, provider: 'x' }, { ...good, status: 'revoked' }]), 'connect');
  assert.equal(need([{ ...good, sending: 'off' }]), 'resume');
  for (const bad of [{ scopes: [] }, { status: 'error' }, { tokenExpiresAt: now }]) assert.equal(need([{ ...good, ...bad }]), 'reconnect');
});

void test('2 回押しても、同時に押しても、仕事は 1 つ', async () => {
  const w = world();
  const replies = await Promise.all([w.post(), w.post(), w.post()]);
  assert.deepEqual(replies.map((reply) => [reply.status, reply.body.stage]), Array(3).fill([200, 'planning']));
  await w.post();
  assert.equal(w.runs(), 1);
});

void test('切り替えが閉じている時は、出ない・始まらない。本人も保存先も読まない。既定は閉じている', async () => {
  assert.equal(parseNoahCreateFlag({}), false);
  let asked = 0;
  const w = world({ deps: { open: false, authenticate: async () => { asked += 1; return OWNER; } } }), { page } = start(w);
  await page.flush();
  assert.equal(page.text(), '');
  assert.equal(page.nodes().length, 0);
  assert.deepEqual(await w.get(), { status: 200, body: { open: false } });
  assert.equal((await w.post()).status, 404);
  assert.deepEqual([asked, w.engines, w.runs()], [0, 0, 0]);
  const waiting = start(world(), { ready: false });
  await waiting.page.flush();
  assert.equal(waiting.ui.calls.length, 0, '本人の印が決まるまで読まない');
});

void test('本人でない人・別の画面からの操作・印の無い設計図・違う形を断る', async () => {
  for (const owner of [null, 'noah-browser:seat']) {
    const w = world({ state: { owner } });
    assert.equal((await w.post()).status, 401);
    const { status, body } = await w.get();
    assert.deepEqual([status, body.ownerScope, body.stage, w.engines], [200, null, null, 0]);
    const { page } = start(w);
    await page.flush();
    assert.equal(page.find('button').length, 0);
    assert.equal(links(page).length, 1);
    assert.match(links(page)[0], /^\/noah\/esim\?returnTo=/, '押すと、今あるサインインの画面へ行く');
  }
  const w = world();
  for (const [body, headers, status] of [
    [{ action: 'start' }, { origin: 'https://evil.test' }, 403],
    [{ action: 'start' }, { 'sec-fetch-site': 'cross-site' }, 403],
    [{ action: 'start' }, { [OWNER_SCOPE_HEADER]: await ownerScopeFor('owner-2') }, 409],
    [{ action: 'start' }, { 'content-type': 'text/plain' }, 415],
    [{ action: 'start', blueprintId: 'no-mark' }, {}, 404],
    [{ action: 'pause' }, {}, 400], [{ action: 'stop' }, { origin: 'https://evil.test' }, 403], [{ action: 'stop' }, { [OWNER_SCOPE_HEADER]: await ownerScopeFor('owner-2') }, 409], [{ action: 'start', ownerId: 'owner-2' }, {}, 400], ['[]', {}, 400], ['{', {}, 400],
  ]) assert.equal((await w.post(body, headers)).status, status, JSON.stringify([body, headers]));
  assert.equal((await w.api(new Request(URL_, { method: 'DELETE' }))).status, 405);
  assert.equal(w.runs(), 0);
  await w.post();
  w.owner = 'owner-2';
  assert.equal((await w.get()).body.stage, null, '別の人の仕事は見えない');
});

void test('「止める」を 1 回押すと、仕事も予約の全部も止まり、止まった事が 1 行で出る。もう一度始めると、新しい仕事になる', async () => {
  const w = world(), { page } = start(w);
  await page.flush();
  assert.equal(page.find('button', '止める').length, 0, '始める前は出さない');
  await page.click('仕事を作る');
  await page.flush();
  const { id } = w.db.sql.prepare('SELECT id FROM noah_create_runs').get();
  const add = w.db.sql.prepare("INSERT INTO noah_create_posts (owner_id, post_id, run_id, cycle, state, publish_at, next_attempt_at, external_id) VALUES (?, ?, ?, 1, ?, 1, 1, ?)");
  add.run(OWNER, 'a', id, 'scheduled', null); add.run(OWNER, 'b', id, 'scheduled', null); add.run(OWNER, 'c', id, 'published', 'ext');
  await page.click('止める');
  await page.flush();
  assert.match(page.text(), /止まっています。もう一度押すと、新しく始めます/);
  assert.equal(page.find('button', '止める').length, 0);
  assert.equal((await w.get()).body.stage, 'stopped');
  assert.deepEqual(w.db.sql.prepare('SELECT state FROM noah_create_posts ORDER BY post_id').all().map((row) => row.state), ['stopped', 'stopped', 'published']);
  assert.equal((await w.post({ action: 'stop' })).body.stage, 'stopped', '2 回止めても同じ');
  await page.click('仕事を作る');
  await page.flush();
  assert.equal(w.runs(), 2);
});

void test('別の本人・サインインしていない人は止められない。切り替えが閉じていても、本人は止められる（始める事はできない）', async () => {
  const w = world();
  await w.post();
  w.owner = 'owner-2';
  const other = await w.post({ action: 'stop' });
  assert.deepEqual([other.status, other.body.stage, other.body.repliesRunning], [200, null, undefined]);
  w.owner = null;
  assert.equal((await w.post({ action: 'stop' })).status, 401);
  w.owner = OWNER;
  assert.equal((await w.get()).body.stage, 'planning');
  const closed = world({ state: { db: w.db }, deps: { open: false } });
  assert.equal((await closed.post()).status, 404);
  const stopped = await closed.post({ action: 'stop' });
  assert.deepEqual([stopped.status, stopped.body.stage, stopped.body.open], [200, 'stopped', false]);
  assert.equal((await w.get()).body.stage, 'stopped');
});

void test('返事を止められない時は、もう 1 回呼び、それでもだめなら、止まったと言わずに「止める」を残す', async () => {
  let fails = 1, calls = 0;
  const w = world({ ports: { replies: { prepare: async () => {}, stop: async () => { calls += 1; if (fails-- > 0) throw new Error('down'); } } } });
  await w.post();
  assert.equal((await w.post({ action: 'stop' })).body.repliesRunning, undefined);
  assert.equal(calls, 2);
  await w.post();
  fails = 2;
  const { page } = start(w);
  await page.flush();
  await page.click('止める');
  await page.flush();
  assert.match(page.text(), /返事はまだ止まっていません/);
  assert.equal(page.find('button', '仕事を作る').length, 0);
  await page.click('止める');
  await page.flush();
  assert.match(page.text(), /止まっています/);
  assert.equal(page.find('button', '仕事を作る').length, 1);
});

void test('表がまだ無い時は、始まったと言わない。連携が切れて止まった時は、つなぎ直しを案内し、押すと続きから動く', async () => {
  const none = world({ migrate: false }), before = start(none).page;
  await before.flush();
  await before.click('仕事を作る');
  await before.flush();
  assert.match(before.text(), /「仕事を作る」は準備中です/);
  assert.equal(before.find('button').length, 1);
  const w = world();
  await w.post();
  w.db.sql.exec("UPDATE noah_create_runs SET state = 'paused', stage = 'needs-owner'");
  const { page } = start(w);
  await page.flush();
  assert.match(page.text(), /連携が切れて、止まっています/);
  assert.equal(page.find('button', '止める').length, 1);
  assert.deepEqual(links(page), ['/noah/sns']);
  await page.click('仕事を作る');
  await page.flush();
  assert.equal(w.runs(), 1);
  assert.match(page.text(), /準備中/);
  w.db.sql.exec("UPDATE noah_create_runs SET state = 'stopped', stage = 'stopped'");
  const stopped = start(w).page;
  await stopped.flush();
  assert.match(stopped.text(), /止まっています。もう一度押すと、新しく始めます/);
  assert.equal(stopped.find('button', '仕事を作る').length, 1);
});

void test('受入 5: 画面の文に金額が無い。全部の文に 5 つの言葉の訳がある', () => {
  const component = source('components/noah-create-start.tsx').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gmu, '');
  const shown = [...component.matchAll(/'([^'\n]*[\u3040-\u30ff\u4e00-\u9fff][^'\n]*)'/gu)].map((match) => match[1]);
  assert.ok(shown.length > 20);
  for (const text of shown) assert.ok(NOAH_CREATE_MESSAGES[text], text);
  for (const [text, translations] of Object.entries(NOAH_CREATE_MESSAGES)) {
    assert.equal(translations.length, 5, text);
    for (const value of [text, ...translations]) {
      assert.ok(value.trim());
      assert.doesNotMatch(value, /円|万|¥|￥|\$|€|稼|入金|無制限|解約/u);
    }
    assert.notEqual(noahTranslate('en', text), text);
  }
});

void test('受入 4: 新しいページを足していない。ホームの、成果のタイムラインの上に 1 つだけ。押す所は 44px', () => {
  const pages = readdirSync(new URL('../app/', import.meta.url), { recursive: true }).filter((file) => /(?:^|\/)page\.tsx$/u.test(file));
  assert.ok(!pages.includes('noah/create/page.tsx'));
  for (const file of pages) assert.doesNotMatch(source(`app/${file}`), /noah-create/u, file);
  const home = source('components/noah-pin-home.tsx');
  assert.equal(home.match(/<NoahCreateStart/gu).length, 1);
  assert.ok(home.indexOf('<NoahCreateStart') < home.indexOf('<NoahResultTimeline'));
  const css = source('components/noah-create-start.module.css');
  assert.match(css, /\.create button, \.go \{[^}]*min-height: 44px/u);
  assert.match(css, /\.create output a \{[^}]*min-height: 44px/u);
  assert.match(css, /flex-wrap: wrap/u);
});
