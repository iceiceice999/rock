// ホームの「仕事を作る」（W-noah-job-create-4、R-noah-job-create-03）。サーバーの口と画面。本物のインスタへは 1 件も送らない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { screen } from './fixtures/noah/screen.mjs';
import { eveEarnFacts, createEveEarnApi } from '../lib/eve-earn-api.ts';
import { createNoahCreateApi, noahCreateEarnRun, noahCreateInstagramNeed, noahCreateLatestReason, noahCreateTrust } from '../lib/noah-create-api.ts';
import { createNoahCreateEngine, parseNoahCreateFlag } from '../lib/noah-create.ts';
import { noahInfluencerKind } from '../lib/noah-create-influencer.ts';
import { NOAH_CREATE_IG_PUBLISH_SCOPE } from '../lib/noah-create-instagram.ts';
import { NOAH_CREATE_OFFICIAL_RULES, noahCreateOfficialGate } from '../lib/noah-create-official-rules.ts';
import { NOAH_CREATE_FIRST_BLUEPRINT, noahCreateBlueprints, noahCreateKindFor } from '../lib/noah-create-kinds.ts';
import { createNoahCreateStore } from '../lib/noah-create-store.ts';
import { NOAH_CREATE_MESSAGES } from '../lib/noah-i18n-create.ts';
import { noahManagementHref } from '../lib/noah-management-routes.ts';
import { noahTranslate } from '../lib/noah-i18n.ts';
import { OWNER_SCOPE_HEADER, ownerScopeFor } from '../lib/owner-intent.ts';

const source = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const ORIGIN = 'https://noah.test', URL_ = `${ORIGIN}/api/noah/create`, OWNER = 'owner-1';

function db(migrate = true) {
  const sql = new DatabaseSync(':memory:');
  if (migrate) sql.exec(source('drizzle-pending/0119_noah_create.sql'));
  const statement = (query, args = []) => ({
    bind: (...next) => statement(query, next), first: async () => sql.prepare(query).get(...args) ?? null,
    all: async () => ({ results: sql.prepare(query).all(...args) }), run: async () => ({ meta: { changes: Number(sql.prepare(query).run(...args).changes) } }),
  });
  return { sql, prepare: (query) => statement(query), batch: async (list) => { const out = []; for (const item of list) out.push(await item.run()); return out; } };
}
function world(over = {}) {
  const w = { owner: OWNER, link: 'linked', registration: [], steps: { identity: true, login: true, affiliateConsent: true }, official: 'auto', need: 'connect', engines: 0, outside: 0, db: db(over.migrate), ...over.state };
  const outside = async () => { w.outside += 1; throw new Error('must not be called'); };
  const kind = noahInfluencerKind({ link: async () => w.link, plan: outside, material: outside, publish: outside, read: outside, ...over.ports });
  w.api = createNoahCreateApi({
    open: true, blueprintId: NOAH_CREATE_FIRST_BLUEPRINT, canPlan: false, instagramNeed: async () => w.need,
    authenticate: async () => { if (!w.owner) throw new Error('UNAUTHORIZED'); return w.owner; },
    engine: () => { w.engines += 1; return createNoahCreateEngine({ open: true, store: createNoahCreateStore(w.db), kindFor: noahCreateKindFor([kind]), registrationMissing: async () => w.registration, ownerSteps: async () => w.steps, official: () => w.official, trust: async () => 'trust', notify: outside, authorize: outside }); },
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
const SCOPE = await ownerScopeFor(OWNER);
/** 画面の部品を、本物の口と、本物の成果のタイムラインにつなぐ（noah-pin-home.tsx と同じ組み方）。asks は、成果の一覧。 */
function start(w, { ready = true, ownerScope = SCOPE, asks = [], askStatus = 200, width = 390 } = {}, locale = 'ja') {
  const ui = screen({ locale, width, fetch: ({ url, method, headers, body }) => {
    if (url === '/api/noah/ask') return { status: askStatus, body: { asks, ownerScope } };
    if (url.startsWith('/api/noah/ask/')) return { body: { ...asks.find((job) => url.endsWith(`/${job.id}`)), ownerScope, result: { text: '成果の中身' } } };
    assert.equal(url, '/api/noah/create');
    return method === 'POST' ? w.post(body, headers) : w.get();
  } });
  const Timeline = ui.load('components/noah-result-timeline.tsx').default;
  const children = (create) => ({ type: Timeline, props: { ownerScope, create }, key: null });
  return { ui, page: ui.mount('components/noah-create-start.tsx', { ready, children }) };
}
const PROFILE = noahManagementHref('connections', 'profile-data');
const RECEIVED = '/noah?tab=activity#noah-activity', GUIDE = /Agent に頼んだ仕事の成果が、ここに届きます/;
const job = { id: 'job-1', finishedAt: 1000, tool: 'lookup', mode: 'cloud', host: 'example.test', state: 'succeeded', stopRequested: false };
const panel = (page) => page.nodes().find((node) => node.props['data-noah-create-panel'] !== undefined);
const links = (page) => (panel(page) ? page.find('a').map((node) => node.props.href).filter((href) => href !== RECEIVED) : []);
const row = (page) => page.nodes().find((node) => (node.type === 'header' || node.props['data-noah-results'] === 'line') && String(node.props.className).includes('withCreate'));
const inside = (node, found) => { const walk = (value) => (Array.isArray(value) ? value.some(walk) : Boolean(value && typeof value === 'object') && (value === found || walk(value.props?.children))); return walk(node?.props.children); };
const createCalls = (ui) => ui.calls.filter((call) => call.url === '/api/noah/create');

void test('受入 4: そろっていれば、1 回押すだけで始まる。計画の口が無い間は「準備中」と正直に出し、何も作らない・送らない', async () => {
  const w = world(), { page, ui } = start(w);
  await page.flush();
  assert.match(page.text(), GUIDE, '押す前は、今の工程を言わない');
  assert.equal(page.find('button', '仕事を作る').length, 1);
  await page.click('仕事を作る');
  await page.flush();
  assert.equal(w.runs(), 1);
  assert.equal(ui.calls.filter((call) => call.method === 'POST').length, 1);
  assert.match(page.text(), /まだ何も作っていません。準備中です/);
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
    [{ steps: { identity: false, login: true, affiliateConsent: true } }, [/本人確認の書類/], [PROFILE]],
    [{ steps: { identity: true, login: false, affiliateConsent: true } }, [/サービスへのログインが/], ['/noah/registration']],
    [{ steps: { identity: true, login: true, affiliateConsent: false } }, [/紹介の申込への同意が/], ['/noah/registration']],
    [{ registration: ['a', 'b'] }, [/登録の項目が足りません/], ['/noah/registration']],
    [{ link: 'missing', registration: ['a'], steps: { identity: false, login: true, affiliateConsent: true } }, [/本人確認の書類/, /インスタをつないで/, /登録の項目/], [PROFILE, '/noah/sns', '/noah/registration']],
  ]) {
    const w = world({ state }), { page } = start(w);
    await page.flush();
    assert.deepEqual(links(page), [], '押す前は、何も聞かない');
    await page.click('仕事を作る');
    await page.flush();
    for (const text of texts) assert.match(page.text(), text);
    assert.equal(panel(page).props.children[0].props.children[1].length, texts.length, '足りない物だけを、1 つずつ');
    assert.deepEqual(links(page), hrefs);
    assert.match(page.text(), GUIDE, '始まっていないので、今の工程を言わない');
    assert.equal(w.runs(), 0);
    w.link = 'linked'; w.registration = []; w.steps = { identity: true, login: true, affiliateConsent: true };
    await page.click('仕事を作る');
    await page.flush();
    assert.equal(w.runs(), 1, 'そろったら、同じボタンで始まる');
  }
  const w = world({ state: { steps: { identity: true, login: false, affiliateConsent: false } }, deps: { registrationPreparing: ['login', 'affiliate-consent'] } }), { page } = start(w);
  await page.flush();
  await page.click('仕事を作る');
  await page.flush();
  assert.match(page.text(), /ログインを確かめる仕組みは準備中です.*同意を受け取る仕組みは準備中です/s);
  assert.deepEqual(links(page), [], '確かめる口が無い物は、行き止まりの画面へ案内しない');
  await page.press(page.find('button').find((node) => node.props['aria-label'] === '閉じる'));
  assert.equal(panel(page), undefined);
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
  const main = screen({ fetch: () => ({ body: { asks: [], ownerScope: SCOPE } }) }).mount('components/noah-result-timeline.tsx', { ownerScope: SCOPE });
  await main.flush();
  const shape = (view) => view.nodes().map((node) => [node.type, node.props.className, node.props['data-noah-results']]);
  assert.deepEqual([shape(page), page.text()], [shape(main), main.text()], '成果のタイムラインだけの時と、同じ姿');
  assert.equal(row(page), undefined);
  assert.deepEqual(await w.get(), { status: 200, body: { open: false } });
  assert.equal((await w.post()).status, 404);
  assert.deepEqual([asked, w.engines, w.runs()], [0, 0, 0]);
  const waiting = start(world(), { ready: false });
  await waiting.page.flush();
  assert.equal(createCalls(waiting.ui).length, 0, '本人の印が決まるまで読まない');
});

void test('本人でない人・別の画面からの操作・印の無い設計図・違う形を断る', async () => {
  for (const owner of [null, 'noah-browser:seat']) {
    const w = world({ state: { owner } });
    assert.equal((await w.post()).status, 401);
    const { status, body } = await w.get();
    assert.deepEqual([status, body.ownerScope, body.stage, w.engines], [200, null, null, 0]);
    const { page } = start(w, { ownerScope: null });
    await page.flush();
    assert.equal(page.find('button').length, 0);
    assert.match(page.find('a', '仕事を作る')[0].props.href, /^\/noah\/esim\?returnTo=/, '押すと、今あるサインインの画面へ行く');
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

void test('「止める」を 1 回押すと、仕事も予約の全部も止まり、今の工程の 1 行が消える。もう一度始めると、新しい仕事になる', async () => {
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
  assert.match(page.text(), GUIDE, '止まった後は、動いているような 1 行を出さない');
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
  assert.doesNotMatch(page.text(), /返事はまだ止まっていません/);
  assert.equal(page.find('button', '仕事を作る').length, 1);
});

void test('表がまだ無い時は、始まったと言わない。連携が切れて止まった時は、動いていると言わず、押すとつなぎ直しだけを聞く。戻った後に押すと続きから動く', async () => {
  const none = world({ migrate: false }), before = start(none).page;
  await before.flush();
  await before.click('仕事を作る');
  await before.flush();
  assert.match(before.text(), /「仕事を作る」は準備中です/);
  assert.equal(before.find('button', '仕事を作る').length, 1);
  assert.match(before.text(), GUIDE);
  const w = world();
  await w.post();
  w.db.sql.exec("UPDATE noah_create_runs SET state = 'paused', stage = 'needs-owner'");
  const { page } = start(w);
  await page.flush();
  assert.match(page.text(), GUIDE, '止まっている間は、今の工程を言わない');
  assert.equal(page.find('button', '止める').length, 1);
  w.link = 'expired'; w.need = 'reconnect';
  await page.click('仕事を作る');
  await page.flush();
  assert.match(page.text(), /つなぎ直してください/);
  assert.deepEqual(links(page), ['/noah/sns']);
  w.link = 'linked';
  await page.click('仕事を作る');
  await page.flush();
  assert.equal(w.runs(), 1);
  assert.match(page.text(), /準備中/);
  w.db.sql.exec("UPDATE noah_create_runs SET state = 'stopped', stage = 'stopped'");
  const stopped = start(w).page;
  await stopped.flush();
  assert.match(stopped.text(), GUIDE);
  assert.equal(stopped.find('button', '仕事を作る').length, 1);
});

void test('受入 5: 画面の文に金額が無い。全部の文に 5 つの言葉の訳がある', () => {
  const component = source('components/noah-create-start.tsx').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gmu, '');
  const shown = [...component.matchAll(/'([^'\n]*[\u3040-\u30ff\u4e00-\u9fff][^'\n]*)'/gu)].map((match) => match[1]);
  assert.ok(shown.length > 20);
  for (const text of shown) assert.ok(NOAH_CREATE_MESSAGES[text] || noahTranslate('en', text) !== text, text);
  for (const [text, translations] of Object.entries(NOAH_CREATE_MESSAGES)) {
    assert.equal(translations.length, 5, text);
    for (const value of [text, ...translations]) {
      assert.ok(value.trim());
      assert.doesNotMatch(value, /円|万|¥|￥|\$|€|稼|入金|無制限|解約/u);
    }
    assert.notEqual(noahTranslate('en', text), text);
  }
});

void test('受入 4: 新しいページを足していない。ホームの、成果のタイムラインの中に 1 つだけ。押す所は 44px', () => {
  const pages = readdirSync(new URL('../app/', import.meta.url), { recursive: true }).filter((file) => /(?:^|\/)page\.tsx$/u.test(file));
  assert.ok(!pages.includes('noah/create/page.tsx'));
  for (const file of pages) assert.doesNotMatch(source("app/" + String(file)), /noah-create/u, file);
  const home = source('components/noah-pin-home.tsx');
  assert.equal(home.match(/<NoahCreateStart/gu).length, 1);
  assert.match(home, /<NoahCreateStart [^\n]*>\n\s*\{create => <NoahResultTimeline [\s\S]*?create=\{create\} \/>\}\n\s*<\/NoahCreateStart>/u, '自分の行を作らず、タイムラインの中へ渡すだけ');
  const css = source('components/noah-create-start.module.css');
  assert.match(css, /\.create button \{[^}]*min-height: 44px/u);
  assert.match(css, /\.create \.start\.start \{[^}]*min-height: 44px/u);
  assert.match(css, /\.panel\.panel p a \{[^}]*min-height: 44px/u);
  assert.match(css, /\.panel \{ position: absolute/u, '押した後に聞く物は、重ねて出す（下の表紙を動かさない）');
  assert.match(source('components/noah-result-timeline.module.css'), /\.withCreate \{[^}]*flex-wrap: nowrap/u);
});

void test('受入 4: ボタンは、成果が有る人は見出しの行の中、無い人・未サインインの人は 1 行の案内の中。行は増えない', async () => {
  for (const [options, type] of [[{}, 'section'], [{ asks: [job] }, 'header'], [{ ownerScope: null }, 'section']]) {
    const w = world({ state: { owner: options.ownerScope === null ? null : OWNER } }), { page } = start(w, options);
    await page.flush();
    const button = page.find(options.ownerScope === null ? 'a' : 'button', '仕事を作る');
    assert.equal(button.length, 1);
    assert.equal(row(page).type, type);
    assert.ok(inside(row(page), button[0]));
    assert.equal(page.nodes().filter((node) => ['section', 'header'].includes(node.type)).length, type === 'header' ? 2 : 1, '新しい所を作らない');
  }
  // 動いている間の 1 行は、見出し・案内の文の所に入る。
  for (const asks of [[], [job]]) {
    const w = world({ deps: { canPlan: true } }), { page } = start(w, { asks });
    await page.flush();
    await page.click('仕事を作る');
    await page.flush();
    const line = page.find(asks.length ? 'small' : 'output', '30 日の投稿の計画を作っています');
    assert.equal(line.length, 1);
    assert.ok(inside(row(page), line[0]));
    assert.equal(panel(page), undefined);
  }
  // 接続が切れた時は、前の人の様子も、押す所も出さない。
  const w = world();
  await w.post();
  const { page } = start(w, { askStatus: 401 });
  await page.flush();
  assert.equal(page.find('button', '止める').length, 0);
  assert.doesNotMatch(page.text(), /準備中/);
});

void test('公式の決まりの門で止まっている時は、本人がする工程だと 1 行で言う。仕事が無い時・計画の間は言わない', async () => {
  for (const [official, text] of [['owner', /投稿は、あなたがする工程です/], ['never', /自動の投稿はできません/]]) {
    // 禁じられた種類は始まらないので、始めた後に決まりが変わった形で確かめる。
    const w = world({ deps: { canPlan: true } });
    assert.equal((await w.get()).body.held, undefined);
    await w.post();
    w.official = official;
    const planning = start(w).page;
    await planning.flush();
    assert.match(planning.text(), /計画を作っています/);
    w.db.sql.exec("UPDATE noah_create_runs SET stage = 'needs-owner'");
    assert.equal((await w.get()).body.held, official);
    const { page } = start(w);
    await page.flush();
    assert.match(page.text(), text);
    await page.click('止める');
    await page.flush();
    assert.doesNotMatch(page.text(), text);
  }
  // 今は、公式の頁を 1 つも読めていない。自動の投稿も返事も動かない。
  for (const topic of ['auto-post', 'auto-reply']) assert.equal(noahCreateOfficialGate(NOAH_CREATE_OFFICIAL_RULES.instagram, topic), 'owner');
});

void test('W-noah-job-create-3: 検査に落ちて出さなかった投稿の、一番新しい理由が 1 行で出る。本人に何かをするようには言わない', async () => {
  const w = world({ deps: { canPlan: true } });
  await w.post();
  const { id } = w.db.sql.prepare('SELECT id FROM noah_create_runs').get();
  w.db.sql.exec("UPDATE noah_create_runs SET stage = 'scheduled'");
  assert.equal((await w.get()).body.reason, undefined, '理由が無ければ、付けない');
  const add = w.db.sql.prepare('INSERT INTO noah_create_posts (owner_id, post_id, run_id, cycle, state, publish_at, next_attempt_at, reasons_json) VALUES (?, ?, ?, 1, ?, ?, 1, ?)');
  add.run(OWNER, 'a', id, 'skipped', 1, '["late"]'); add.run(OWNER, 'b', id, 'skipped', 3, '["ad-label","abuse"]'); add.run(OWNER, 'c', id, 'needs-owner', 2, '["denied:secret"]');
  for (const asks of [[], [job]]) {
    const { page } = start(w, { asks });
    await page.flush();
    const line = page.find(asks.length ? 'small' : 'output', '広告の表示が合わないので、1 件見送りました');
    assert.equal(line.length, 1);
    assert.ok(inside(row(page), line[0]), '今ある行の中に出す');
    assert.equal(panel(page), undefined, '閉じる操作を求めない');
  }
  const { page } = start(w, {}, 'en');
  await page.flush();
  assert.match(page.text(), /Ad label did not match/);
  w.db.sql.exec("UPDATE noah_create_posts SET publish_at = 9 WHERE post_id = 'c'");
  const { body } = await w.get();
  assert.equal(body.reason, 'denied');
  assert.doesNotMatch(JSON.stringify(body), /secret/, '断った側の言葉は、画面へ渡さない');
  assert.equal((await w.post({ action: 'stop' })).body.reason, undefined);
});

void test('出さなかった理由の種類: 知らない理由は other。出た投稿・止めた予約の理由は見ない', () => {
  const kind = (reason, state = 'skipped') => noahCreateLatestReason([{ state, publishAt: 1, reasons: [reason] }]);
  for (const reason of ['ai-label', 'ad-label', 'likeness', 'rate-limit', 'personal-info', 'abuse', 'promise', 'late', 'result-unknown']) assert.equal(kind(reason), reason);
  for (const [reason, expected] of [['official:never', 'official-never'], ['official:owner', 'official'], ['trust:tell', 'trust-tell'], ['trust:ask', 'trust'], ['denied:x', 'denied'], ['rejected:x', 'rejected'], ['new-check', 'other']]) assert.equal(kind(reason), expected);
  for (const state of ['published', 'stopped', 'scheduled']) assert.equal(kind('late', state), undefined);
  assert.equal(noahCreateLatestReason([]), undefined);
});

/** 芯の答えだけを替えた口。 */
const engineWith = (over) => ({ deps: { engine: () => ({
  view: async () => ({ runId: null, stage: 'waiting-owner', waitingFor: null, posts: [], replies: [], held: [], metrics: [], income: null, ...over.view }),
  start: async () => over.start, stop: async () => ({ stopped: false, repliesStopped: true }),
}) } });

void test('W-noah-job-create-7: 収入が切れて終わった理由を 1 行で出す。本人が止めた時は出さない', async () => {
  for (const [stopReason, text] of [['income-none', /収入の無い日が続いた/], ['account-stopped', /アカウントが止められた/], ['contract-ended', /紹介の契約が終わった/], ['owner', GUIDE], [undefined, GUIDE]]) {
    const w = world(engineWith({ view: { runId: 'r', stage: 'stopped', stopReason } })), { page } = start(w);
    await page.flush();
    assert.match(page.text(), text);
    assert.equal(page.find('button', '仕事を作る').length, 1);
  }
});

void test('アカウントを止められた人・知らない理由で始められない人に、「準備中」と言わない', async () => {
  for (const [reason, code, text] of [['account-stopped', 'account-stopped', /アカウントが止められているので、ここでは始められません/], ['some-new-reason', 'unavailable', /今は始められません/]]) {
    const w = world(engineWith({ start: { ok: false, reason } }));
    const { status, body } = await w.post();
    assert.deepEqual([status, body.reason], [409, code]);
    for (const locale of ['en', 'zh-CN', 'ko', 'es', 'ar']) assert.notEqual(noahTranslate(locale, body.error), body.error, locale);
    const { page } = start(w);
    await page.flush();
    await page.click('仕事を作る');
    await page.flush();
    assert.match(page.text(), text);
    assert.doesNotMatch(page.text(), /準備中/);
  }
  const real = world();
  await real.post();
  real.db.sql.exec("UPDATE noah_create_runs SET state = 'stopped', stage = 'stopped', stop_reason = 'account-stopped'");
  assert.deepEqual([(await real.post()).status, real.runs()], [409, 1], '本物の芯でも、同じ答え');
});

void test('1 人の運転は 1 つ:「稼ぎたい」の側にも、同じ記録が見える。進んでいない物を、動いていると言わせない', async () => {
  assert.equal(noahCreateBlueprints().length, 1, '種類が増えたら、1 人に 1 つの守りを、種類をまたいで作る');
  const w = world(), store = createNoahCreateStore(w.db);
  const latest = async (owner = OWNER) => noahCreateEarnRun(await store.latestRun(owner, NOAH_CREATE_FIRST_BLUEPRINT));
  const earn = async (setting) => (await createEveEarnApi({ setting, authenticate: async () => OWNER, operator: async () => false, profile: async () => null, accounts: async () => [], run: latest, now: () => 1 })(new Request('https://noah.test/api/eve/earn'))).json();
  assert.equal((await earn('on')).run, null);
  await w.post(); await w.post();
  assert.equal(w.runs(), 1);
  assert.deepEqual((await earn('on')).run, { state: 'running', updatedAt: 0 });
  assert.deepEqual(await earn(undefined), { open: false }, '閉じている時の動きは変わらない');
  assert.equal(await latest('owner-2'), null);
  assert.equal(noahCreateEarnRun({ state: 'active', plannedAt: 5, readAt: 9 }).updatedAt, 9);
  await w.post({ action: 'stop' });
  assert.equal((await earn('on')).run.state, 'stopped');
  const server = source('lib/eve-earn-server.ts');
  assert.match(server, /run: noahCreateRunForEarn/u);
  assert.match(source('lib/noah-create-server.ts'), /noahCreateRunForEarn[\s\S]{0,120}if \(!parseNoahCreateFlag\([^\n]*\) return null;/u, 'NOAH_CREATE が閉じている時は、読まない');
});

void test('任せ方は、段を読むだけ。閉じている時・読めない時は、たずねる', async () => {
  const level = (value) => async () => value;
  assert.equal(await noahCreateTrust('publish', { open: false, level: level('trust') }), 'ask');
  assert.equal(await noahCreateTrust('publish', { open: true, level: async () => { throw new Error('down'); } }), 'ask');
  assert.equal(await noahCreateTrust('publish', { open: true, level: level(null) }), 'tell');
  assert.equal(await noahCreateTrust('publish', { open: true, level: level('trust') }), 'trust');
  assert.equal(await noahCreateTrust('send', { open: true, level: level('ask') }), 'ask');
  assert.doesNotMatch(source('lib/noah-create-server.ts'), /noahTrustService|\.request\(/u);
  // 本人確認は、使ってよい書類が有る時だけ済みと見る。
  assert.equal(eveEarnFacts(null, [], 1).has.identity, false);
});
