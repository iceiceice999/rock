// 紹介リンク（作業票 402。設計は docs/noah/agent-card-and-referral-20261225.md の 7 章と 12.3）。既定は閉。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { compileFunction } from 'node:vm';
import ts from 'typescript';
import { NOAH_REFERRAL_LINK_MESSAGES } from '../lib/noah-i18n-referral-link.ts';
import { NOAH_MESSAGES } from '../lib/noah-i18n.ts';
import { noahAgentShareMetadata, noahAgentShareUrl } from '../lib/noah-agent-share.ts';
import * as referral from '../lib/noah-referral.ts';
import * as link from '../lib/noah-referral-link.ts';
import { noahReferralCommentMax, noahReferralLinkUrl, noahReferralShareText, noahReferralXUrl } from '../lib/noah-referral-share.ts';
import { readPoolConfig } from '../lib/noah-compute-pool-config.ts';
import { createIntakeApi } from '../lib/noah-intake-api.ts';
import * as ownerIntent from '../lib/owner-intent.ts';
import { screen } from './fixtures/noah/screen.mjs';

const { OWNER_SCOPE_HEADER, ownerScopeFor } = ownerIntent;
const { createNoahReferralLink, noahReferralCookie, noahReferralLinkAllowed, readNoahReferralCookie, readNoahReferralParam } = link;
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const sqlOf = (name) => read(`drizzle/${name}`).replaceAll('--> statement-breakpoint', '');
const NOW = Date.UTC(2026, 11, 10, 3), DAY = 86_400_000, AGENT = 'example/agent';
const ORIGIN = 'https://noah.test', URL_API = `${ORIGIN}/api/noah/referral`;

function world(t) {
  const sql = new DatabaseSync(':memory:'); t.after(() => sql.close());
  sql.exec('PRAGMA foreign_keys=OFF');
  for (const name of ['0104_noah_referrals.sql', '0107_noah_link_page_uses.sql', '0151_noah_referral_link.sql']) sql.exec(sqlOf(name));
  // 判定に使う列だけの、小さい表。
  sql.exec(`CREATE TABLE noah_asks(id TEXT PRIMARY KEY, owner_id TEXT, connection_id TEXT, state TEXT);
    CREATE TABLE noah_connections(id TEXT PRIMARY KEY, owner_id TEXT, family_key TEXT, agent_id TEXT, state TEXT);
    CREATE TABLE sky_tool_packages(tool_id TEXT, manifest_sha256 TEXT);`);
  const wrap = (query, args = []) => ({ bind: (...values) => wrap(query, values), first: async () => sql.prepare(query).get(...args) ?? null, all: async () => ({ results: sql.prepare(query).all(...args) }),
    run: async () => ({ meta: { changes: Number(sql.prepare(query).run(...args).changes) } }) });
  const db = { prepare: (query) => wrap(query), async batch(list) { sql.exec('BEGIN'); try { const out = []; for (const s of list) out.push(await s.run()); sql.exec('COMMIT'); return out; } catch (e) { sql.exec('ROLLBACK'); throw e; } } };
  let clock = NOW;
  const store = referral.createNoahReferralStore(db, { awardStatements: () => [] }), links = createNoahReferralLink(db, () => clock);
  const api = (open = true) => referral.createNoahReferralApi({ store, link: open ? links : null, clock: () => clock, authenticate: async (request) => { const who = request.headers.get('test-owner'); if (!who) throw Error('UNAUTHORIZED'); return who; } });
  const call = async (who, body, { cookie, query = '', open } = {}) => {
    const headers = { ...(who ? { 'test-owner': who } : {}), ...(cookie ? { cookie } : {}), ...(body ? { origin: ORIGIN, 'content-type': 'application/json', [OWNER_SCOPE_HEADER]: await ownerScopeFor(who) } : {}) };
    const response = await api(open)(new Request(URL_API + query, { method: body ? 'POST' : 'GET', headers, ...(body ? { body: JSON.stringify(body) } : {}) }));
    return { status: response.status, cookie: response.headers.get('set-cookie'), body: await response.json() };
  };
  const arrivalApi = link.createNoahReferralArrivalApi({ link: links, viewer: async (r) => r.headers.get('test-owner'), allowed: async (id) => id !== 'money/agent' });
  const arrive = async (body, { cookie, who, country, agent = 'Mozilla/5.0 (iPhone) Safari', origin = ORIGIN } = {}) => {
    const response = await arrivalApi(new Request(`${URL_API}/arrival`, { method: 'POST', headers: { origin, 'content-type': 'application/json', 'user-agent': agent, ...(cookie ? { cookie } : {}), ...(who ? { 'test-owner': who } : {}), ...(country ? { 'cf-ipcountry': country } : {}) }, body: JSON.stringify({ agentId: AGENT, ...body }) }));
    return { status: response.status, cookie: response.headers.get('set-cookie'), body: await response.json() };
  };
  const stats = () => sql.prepare('SELECT code,agent_id AS agent,kind,count FROM noah_referral_link_stats ORDER BY code,kind,agent_id').all().map((row) => [row.code, row.agent, row.kind, row.count]);
  return { sql, db, store, links, call, arrive, stats, go: (ms) => { clock += ms; } };
}
const held = (set) => set.split(';')[0];
const withCookie = (cookie) => new Request(ORIGIN, { headers: { cookie } });

void test('着いた時: 形の違う番号・2 つ付いた番号・知らない番号・止めた番号・出さない Agent は、黙って捨てる', async (t) => {
  const f = world(t), code = await f.store.issue('alice', NOW);
  for (const value of ['abc', [code, code], null, 7, 'ZZZZZZZZZZ']) assert.deepEqual(await f.arrive({ r: value }), { status: 200, cookie: null, body: { shown: false } }, String(value));
  assert.deepEqual((await f.arrive({ r: code, agentId: 'money/agent' })).body, { shown: false });
  await f.links.setStopped(code, true);
  assert.deepEqual(await f.arrive({ r: code }), { status: 200, cookie: null, body: { shown: false } });
  assert.deepEqual(f.stats(), []);
  await f.links.setStopped(code, false);
  const good = await f.arrive({ r: code });
  assert.equal(good.body.shown, true);
  assert.match(good.cookie, new RegExp(`^noah_ref=${code}\\.20261210; Max-Age=2592000; Path=/; HttpOnly; Secure; SameSite=Lax$`, 'u'));
  assert.equal((await f.arrive({ r: code }, { origin: 'https://other.test' })).status, 403);
  assert.equal(readNoahReferralParam([code, code]), null);
});

void test('Cookie: 30 日ちょうどまで。形の違う物・先の日付は捨てる。EU・英国・スイスでは付けない', async (t) => {
  const cookie = held(noahReferralCookie('0123456789', NOW)), at = (days) => readNoahReferralCookie(`a=1; ${cookie}; b=2`, NOW + days * DAY);
  assert.deepEqual(at(0), { code: '0123456789', day: '2026-12-10' });
  assert.ok(at(30));
  assert.equal(at(31), null);
  assert.equal(at(-1), null);
  for (const bad of ['noah_ref=', 'noah_ref=x', 'noah_ref=ILOILOILOI.20261210', 'noah_ref=0123456789.20269999', 'my_noah_ref=0123456789.20261210', null]) assert.equal(readNoahReferralCookie(bad, NOW), null, String(bad));
  const f = world(t), code = await f.store.issue('alice', NOW);
  for (const country of ['DE', 'fr', 'GB', 'CH', 'NO']) assert.deepEqual(await f.arrive({ r: code }, { country }), { status: 200, cookie: null, body: { shown: true } }, country);
  for (const country of ['JP', 'US', undefined]) assert.ok((await f.arrive({ r: code }, { country })).cookie, String(country));
});

void test('数える: bot・持ち主・同じ日の 2 回目は数えない。後から来た番号が勝つ。公式の印は、人の番号を上書きしない', async (t) => {
  const f = world(t), code = await f.store.issue('alice', NOW), other = await f.store.issue('carol', NOW);
  await f.arrive({ r: code }, { agent: 'Twitterbot/1.0' });
  assert.deepEqual(await f.arrive({ r: code }, { who: 'alice' }), { status: 200, cookie: null, body: { shown: true } });
  assert.deepEqual(f.stats(), []);
  const mine = held((await f.arrive({ r: code })).cookie);
  await f.arrive({ r: code }, { cookie: mine });
  assert.deepEqual(f.stats(), [[code, AGENT, 'opened', 1]]);
  assert.ok(held((await f.arrive({ r: other }, { cookie: mine })).cookie).includes(other));
  assert.deepEqual(await f.arrive({ src: 'x' }, { cookie: mine }), { status: 200, cookie: null, body: { shown: false } });
  const official = await f.arrive({ src: 'x' });
  assert.equal(official.body.shown, false);
  assert.match(official.cookie, /^noah_ref=x\.20261210;/u);
  assert.ok(f.stats().some((row) => row[0] === 'x' && row[2] === 'opened' && row[3] === 1));
  f.go(DAY);
  await f.arrive({ r: code }, { cookie: mine });
  assert.equal((await f.links.view('alice', code, new Request(URL_API))).counts.month.opened, 2);
  assert.equal((await f.links.view('alice', code, new Request(URL_API))).counts.today.opened, 1);
});

void test('つないだ・使われた: 1 人 1 回。前にもつないだ人・持ち主・止めた番号は数えない。表に人の ID が無い', async (t) => {
  const f = world(t), code = await f.store.issue('alice', NOW), request = withCookie(held(noahReferralCookie(code, NOW)));
  const connect = (id, owner, state = 'connected') => f.sql.prepare('INSERT INTO noah_connections VALUES(?,?,?,?,?)').run(id, owner, AGENT, AGENT, state);
  connect('c1', 'bob');
  assert.equal(await f.links.first('bob', 'connected', 'c1'), AGENT);
  assert.equal(await f.links.first('mallory', 'connected', 'c1'), null, '人の接続は読めない');
  assert.equal(await f.links.count(request, { owner: 'bob', agentId: AGENT, kind: 'connected' }), true);
  assert.equal(await f.links.count(request, { owner: 'bob', agentId: AGENT, kind: 'connected' }), false);
  connect('c2', 'bob');
  assert.equal(await f.links.first('bob', 'connected', 'c2'), null, '2 回目の接続は、初めてではない');
  connect('c3', 'dave', 'probing');
  assert.equal(await f.links.first('dave', 'connected', 'c3'), null, 'つながっていない');
  f.sql.prepare("INSERT INTO noah_asks VALUES('a1','bob','c1','queued')").run();
  assert.equal(await f.links.first('bob', 'used', 'a1'), AGENT);
  assert.equal(await f.links.count(request, { owner: 'bob', agentId: AGENT, kind: 'used' }), true);
  f.sql.prepare("INSERT INTO noah_asks VALUES('a2','bob','c2','queued')").run();
  assert.equal(await f.links.first('bob', 'used', 'a2'), null);
  assert.equal(await f.links.count(request, { owner: 'alice', agentId: AGENT, kind: 'used' }), false, '番号の持ち主');
  assert.equal(await f.links.count(new Request(ORIGIN), { owner: 'erin', agentId: AGENT, kind: 'used' }), false, '印が無い');
  f.sql.prepare("INSERT INTO sky_tool_packages VALUES('noah.tool','m1')").run();
  assert.equal(await f.links.released({ manifestSha256: 'm1' }), 'noah.tool');
  await f.links.setStopped(code, true);
  assert.equal(await f.links.count(request, { owner: 'erin', agentId: AGENT, kind: 'used' }), false);
  assert.deepEqual(f.stats(), [[code, AGENT, 'connected', 1], [code, AGENT, 'used', 1]]);
  // 数える表の列に人の ID が無く、指紋の行には番号が無い。結んだ記録も増えない。
  assert.deepEqual(f.sql.prepare('PRAGMA table_info(noah_referral_link_stats)').all().map((c) => c.name), ['code', 'day', 'agent_id', 'kind', 'count']);
  const dump = JSON.stringify([f.sql.prepare('SELECT * FROM noah_referral_link_stats').all(), f.sql.prepare('SELECT * FROM noah_link_page_uses').all()]);
  assert.doesNotMatch(dump, /bob|alice/u);
  assert.doesNotMatch(JSON.stringify(f.sql.prepare('SELECT * FROM noah_link_page_uses').all()), new RegExp(code, 'u'));
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_referral_links').get().n, 0);
});

void test('登録: 押した時だけ結ぶ。自分の番号・仕事を終えた人・止めた番号には、箱が出ない。押したら番号を消す', async (t) => {
  const f = world(t), code = await f.store.issue('alice', NOW), cookie = held(noahReferralCookie(code, NOW));
  assert.equal((await f.call('bob', null, { cookie })).body.link.pending, code);
  assert.equal((await f.call('bob', null, { query: `?r=${code}` })).body.link.pending, code, 'Cookie を付けない国');
  assert.equal((await f.call('alice', null, { cookie })).body.link.pending, null);
  assert.equal((await f.call('bob', null, { cookie: held(noahReferralCookie('x', NOW)) })).body.link.pending, null);
  f.sql.prepare("INSERT INTO noah_asks VALUES('w','worker','c','succeeded')").run();
  assert.equal((await f.call('worker', null, { cookie })).body.link.pending, null);
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM noah_referral_links').get().n, 0, '見ただけでは結ばない');
  const no = await f.call('bob', { action: 'dismiss' }, { cookie });
  assert.match(no.cookie, /^noah_ref=; Max-Age=0;/u);
  assert.equal(no.body.link.pending, null);
  await f.links.setStopped(code, true);
  assert.equal((await f.call('bob', null, { cookie })).body.link.pending, null);
  const refused = await f.call('bob', { action: 'claim', code }, { cookie });
  assert.deepEqual([refused.status, /Max-Age=0/u.test(refused.cookie)], [409, true]);
  await f.links.setStopped(code, false);
  const yes = await f.call('bob', { action: 'claim', code }, { cookie });
  assert.deepEqual([yes.status, yes.body.linked, yes.body.link.pending, /Max-Age=0/u.test(yes.cookie)], [200, true, null, true]);
  assert.equal(f.sql.prepare("SELECT referrer_id AS who FROM noah_referral_links WHERE referred_id='bob'").get().who, 'alice');
});

void test('同意: 決まりの紙に同意した時に、番号ができる。閉じている時は、今までの紹介の動きが変わらない', async (t) => {
  const f = world(t);
  assert.deepEqual((await f.call('bob')).body.link, { consented: false, stopped: false, counts: { today: { opened: 0, connected: 0, used: 0 }, week: { opened: 0, connected: 0, used: 0 }, month: { opened: 0, connected: 0, used: 0 } }, pending: null });
  const agreed = await f.call('bob', { action: 'consent' });
  assert.equal(agreed.body.link.consented, true);
  assert.match(agreed.body.code, /^[0-9A-Z]{10}$/u);
  const closed = await f.call('bob', null, { open: false, cookie: 'noah_ref=0123456789.20261210' });
  assert.deepEqual([closed.status, 'link' in closed.body, closed.cookie], [200, false, null]);
  for (const action of ['consent', 'dismiss']) assert.equal((await f.call('bob', { action }, { open: false })).status, 400, action);
  const code = await f.store.issue('alice', NOW);
  assert.equal((await f.call('bob', { action: 'claim', code }, { open: false })).cookie, null);
});

void test('止める入口: 運営だけ。ほかの人には、ある事も見せない', async (t) => {
  const f = world(t), code = await f.store.issue('alice', NOW);
  const send = async (who, body, open = true) => link.createNoahReferralStopApi({ link: open ? f.links : null, operator: async () => who === 'boss' })(
    new Request(`${URL_API}/stop`, body ? { method: 'POST', headers: { origin: ORIGIN, 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}));
  for (const [who, open] of [['bob', true], ['boss', false]]) for (const body of [null, { code, stop: true }]) assert.equal((await send(who, body, open)).status, 404);
  assert.deepEqual(await (await send('boss', { code: code.toLowerCase(), stop: true })).json(), { code, stopped: true });
  assert.deepEqual(await (await send('boss', { code, stop: false })).json(), { code, stopped: false });
  assert.equal((await send('boss', { code: 'ZZZZZZZZZZ', stop: true })).status, 404);
  assert.equal((await send('boss', { code, stop: 'yes' })).status, 400);
});

void test('設定: 両方が on で、計算枠も開いている時だけ開く。閉じている時は D1 を読まない', async () => {
  const untouched = () => { throw Error('must not run'); };
  const code = ts.transpileModule(read('lib/noah-referral-server.ts'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
  const server = (env) => { const out = {}; compileFunction(code, ['exports', 'require'])(out, (id) => ({ 'cloudflare:workers': { env }, './fund-store': { database: untouched, requestUser: untouched },
    './noah-compute-pool-config': { readPoolConfig }, './noah-compute-points': { createPointsLedger: untouched }, './noah-referral': referral, './noah-referral-link': link })[id] ?? assert.fail(id)); return out; };
  const on = { NOAH_REFERRAL: 'on', NOAH_COMPUTE_POOL: 'on', NOAH_REFERRAL_LINK: 'on' };
  for (const env of [{}, { ...on, NOAH_REFERRAL_LINK: '' }, { ...on, NOAH_REFERRAL_LINK: 'off' }, { ...on, NOAH_REFERRAL: 'off' }, { ...on, NOAH_COMPUTE_POOL: '' }]) {
    assert.equal(server(env).noahReferralLinkOpen(env), false, JSON.stringify(env));
    assert.equal(server(env).noahReferralLinkStore(), null);
  }
  assert.equal(server(on).noahReferralLinkOpen(on), true);
  const closed = link.createNoahReferralArrivalApi({ link: null, viewer: untouched, allowed: untouched });
  assert.equal((await closed(new Request(`${URL_API}/arrival`, { method: 'POST', body: '{}' }))).status, 404);
});

void test('出さない分野: お金の分野・語の表・出さない ID。返事の印は、カードが作れて、設定が開いている時だけ', () => {
  const agent = { id: 'a/b', topic: 'work', name: 'Meeting notes', summary: 'Turns a call into notes.' };
  assert.equal(noahReferralLinkAllowed(agent), true);
  assert.equal(noahReferralLinkAllowed({ ...agent, topic: 'money' }), false);
  assert.equal(noahReferralLinkAllowed(agent, ['a/b']), false);
  for (const summary of ['投資の情報を集める', '薬の飲み合わせを見る', 'Compare health supplements', 'Crypto wallet helper', 'Find dating profiles', '選挙の公約を比べる']) assert.equal(noahReferralLinkAllowed({ ...agent, summary }), false, summary);
  assert.equal(noahReferralLinkAllowed({ ...agent, summaryJa: '保険を選ぶ' }), false);
  // 似た綴りの、関係ない語は止めない。
  assert.equal(noahReferralLinkAllowed({ ...agent, summary: 'Updating candidates and a Stockholm calendar.' }), true);
  assert.equal(typeof createIntakeApi, 'function');
  assert.match(read('lib/noah-intake-api.ts'), /shareCard \? \{ \.\.\.reply, shareCard, \.\.\.\(deps\.referralLink\?\.\(/u);
  assert.match(read('lib/noah-intake-server.ts'), /noahReferralLinkOpen\(config\) \? \{ referralLink:/u);
});

const CARD = { title: '会議メモ：聞き返すのがつらい', image: { id: AGENT, h: 'abc' } };
void test('共有: 選ばない住所に r が無い。選んだ時は、文の先頭が PR（英語は #ad）で、絵に pr=1 が付く', () => {
  const code = '0123456789', url = noahReferralLinkUrl(AGENT, code);
  assert.equal(new URL(noahAgentShareUrl(AGENT)).searchParams.has('r'), false);
  assert.deepEqual([new URL(url).searchParams.get('id'), new URL(url).searchParams.get('r')], [AGENT, code]);
  for (const [locale, mark] of [['ja', 'PR'], ['ko', 'PR'], ['en', '#ad']]) for (const comment of ['', '  便利だった ', 'あ'.repeat(300)]) {
    const text = new URL(noahReferralXUrl({ name: 'x', card: CARD }, url, comment, locale)).searchParams.get('text');
    assert.equal(text.split('\n')[0], mark);
    assert.ok(text.endsWith(CARD.title));
    // X の数え方（住所は 23、日本語は 2）で 280 を超えない。
    assert.ok(Array.from(text).reduce((n, ch) => n + (ch.codePointAt(0) < 0x1100 ? 1 : 2), 24) <= 280);
  }
  assert.ok(noahReferralCommentMax(CARD, 'ja') > 0);
  assert.equal(noahReferralShareText({ comment: '', title: 'T', locale: 'ja' }), 'PR\nT');
  const agent = { id: AGENT, name: '会議メモ', summary: '説明', provider: 'p' }, tags = { ...CARD, description: 'd', alt: 'a' };
  const plain = noahAgentShareMetadata(agent, tags), marked = noahAgentShareMetadata(agent, tags, true);
  assert.equal(new URL(plain.openGraph.images[0].url).searchParams.has('pr'), false);
  assert.equal(new URL(marked.openGraph.images[0].url).searchParams.get('pr'), '1');
  assert.deepEqual([marked.alternates, marked.openGraph.url], [plain.alternates, plain.openGraph.url]);
  assert.doesNotMatch(marked.openGraph.url, /[?&](?:r|src)=/u);
});

const SCOPE = `owner-v1:${'a'.repeat(64)}`, zero = { opened: 0, connected: 0, used: 0 };
const view = (more = {}, linkMore = {}) => ({ open: true, ownerScope: SCOPE, terms: referral.NOAH_REFERRAL_TERMS, code: null, linked: false, waiting: 0, rewarded: 0, ...more,
  link: { consented: false, stopped: false, counts: { today: zero, week: zero, month: zero }, pending: null, ...linkMore } });
const modules = { '@/lib/owner-intent': ownerIntent };

void test('画面・来た人: 紹介リンクだと分かる 1 行と、登録の箱。押すまで登録を送らない。公式の印では、どちらも出ない', async () => {
  const mount = async (props, replies) => {
    const ui = screen({ modules, fetch: (request) => request.url.endsWith('/arrival') ? { body: { shown: replies.shown } } : { body: request.method === 'POST' ? view({ linked: true }) : replies.view } });
    const page = ui.mount('components/noah-referral-arrival.tsx', { agentId: AGENT, code: null, official: false, ownerScope: SCOPE, ...props });
    await page.flush();
    return { ui, page };
  };
  const { ui, page } = await mount({ code: '0123456789' }, { shown: true, view: view({}, { pending: '0123456789' }) });
  assert.match(page.text(), /このリンクは、紹介リンクです。/u);
  assert.match(page.text(), /紹介の番号 0123456789 を登録しますか。/u);
  assert.deepEqual(ui.calls.filter((call) => call.method === 'POST').map((call) => call.url), ['/api/noah/referral/arrival']);
  await page.click('登録する'); await page.flush();
  assert.deepEqual(ui.calls.at(-1).body, { action: 'claim', code: '0123456789' });
  assert.match(page.text(), /紹介の番号を登録しました。/u);
  assert.doesNotMatch(page.text(), /登録しますか/u);
  const no = await mount({ code: '0123456789' }, { shown: true, view: view({}, { pending: '0123456789' }) });
  await no.page.click('しない'); await no.page.flush();
  assert.deepEqual(no.ui.calls.at(-1).body, { action: 'dismiss' });
  const official = await mount({ official: true }, { shown: false, view: view({}, { pending: '0123456789' }) });
  assert.equal(official.page.text(), '');
  assert.deepEqual(official.ui.calls.map((call) => call.body), [{ agentId: AGENT, src: 'x' }]);
  const guest = await mount({ code: '0123456789', ownerScope: null }, { shown: true });
  assert.equal(guest.ui.calls.length, 1, 'サインインしていない人には、紹介の入口を読ませない');
  assert.equal((await mount({}, { view: view() })).page.text(), '');
});

void test('画面・知らせる人: 切った状態で始まる。初めては決まりの紙。同意した後に番号を渡す。閉・止めた番号では出ない', async () => {
  const mount = async (reply, code = null) => {
    const got = [], ui = screen({ modules, fetch: (request) => ({ body: request.method === 'POST' ? view({ code: '0123456789' }, { consented: true }) : reply }) });
    const page = ui.mount('components/noah-referral-share.tsx', { code, onChange: (value) => got.push(value) });
    await page.flush();
    return { ui, page, got };
  };
  const { ui, page, got } = await mount(view());
  const box = page.find('input')[0];
  assert.equal(box.props.checked, false);
  box.props.onChange(); await page.flush();
  assert.match(page.text(), /先頭の「PR」を消さないでください/u);
  assert.deepEqual(got, []);
  await page.click('同意して作る'); await page.flush();
  assert.deepEqual(ui.calls.at(-1).body, { action: 'consent' });
  assert.deepEqual(got, ['0123456789']);
  const again = await mount(view({ code: '0123456789' }, { consented: true }));
  assert.deepEqual(again.got, [], '自動では入らない');
  again.page.find('input')[0].props.onChange();
  assert.deepEqual(again.got, ['0123456789']);
  for (const reply of [{ open: false }, { ...view(), link: undefined }, view({ code: '0123456789' }, { stopped: true }), { error: 'x' }]) assert.equal((await mount(reply)).page.text(), '');
});

void test('言葉: 6 言語。お礼の量・もうかる言葉を書かない。migration は 2 回流しても同じで、2 つの置き場所が同じ', () => {
  const source = ['components/noah-referral-arrival.tsx', 'components/noah-referral-share.tsx'].map(read).join('\n');
  const code = source.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gmu, '');
  for (const [, text] of code.matchAll(/'([^'\n]*[ぁ-んァ-ヶ一-龠][^'\n]*)'/gu)) assert.ok(NOAH_MESSAGES[text], `訳が無い: ${text}`);
  for (const [ja, others] of Object.entries(NOAH_REFERRAL_LINK_MESSAGES)) {
    assert.ok(others.length === 5 && others.every(Boolean), ja);
    assert.doesNotMatch(ja, /稼|もうか|儲|円|もらえ|\{points\}/u);
  }
  assert.doesNotMatch(code, /稼|もらえ|points|document\.cookie|localStorage|sessionStorage/u);
  assert.equal(read('drizzle/0151_noah_referral_link.sql'), read('drizzle-main/0151_noah_referral_link.sql'));
  const sql = new DatabaseSync(':memory:'), schema = () => JSON.stringify(sql.prepare('SELECT type,name,sql FROM sqlite_master ORDER BY name').all());
  sql.exec(sqlOf('0151_noah_referral_link.sql')); const first = schema(); sql.exec(sqlOf('0151_noah_referral_link.sql'));
  assert.equal(schema(), first); sql.close();
});

void test('共有の子画面: 印が無い Agent では、紹介の入口を読まない。入れると、住所・文・絵の 3 つがそろって変わり、切ると戻る', async () => {
  const mount = async (referralLink) => {
    const ui = screen({ modules, document: { body: {}, visibilityState: 'visible' }, fetch: () => ({ body: view({ code: '0123456789' }, { consented: true }) }) });
    const page = ui.mount('components/noah-agent-share.tsx', { id: AGENT, name: '会議メモ', summary: '説明', card: CARD, referral: referralLink });
    await page.click('共有'); await page.flush();
    return { ui, page };
  };
  const plain = await mount(undefined);
  assert.equal(plain.ui.calls.length, 0);
  assert.doesNotMatch(plain.page.text(), /紹介リンクにする/u);
  const { page } = await mount(true);
  const x = () => page.find('a', 'Xで共有')[0].props.href;
  assert.doesNotMatch(decodeURIComponent(x()), /[?&]r=/u);
  page.find('input')[0].props.onChange(); await page.flush();
  const shared = new URL(x());
  assert.match(shared.searchParams.get('url'), /&r=0123456789$/u);
  assert.match(shared.searchParams.get('text'), /^PR\n/u);
  assert.match(page.find('a', '画像を保存')[0].props.href, /pr=1/u);
  assert.match(page.text(), /PRXの文の先頭に、必ず付きます。/u);
  page.find('input')[0].props.onChange(); await page.flush();
  assert.doesNotMatch(decodeURIComponent(x()), /[?&]r=/u);
});
