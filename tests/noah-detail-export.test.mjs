// 詳細の「この Agent のデータを取りますか」（W-noah-detail-4・R-noah-detail-06。設計: docs/precedents/rulings/noah-detail.md の 7・8 章）。
// 前半: 本人の成果を読む口（GET /api/noah/ask?agent=…&results=saved）を、本番と同じ migration の表で確かめる。後半: 子画面と、渡すファイルの中身。通信はしない。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { collectNoahSavedResults, NOAH_DETAIL_EXPORT_MAX, NOAH_DETAIL_EXPORT_PAGE, NOAH_DETAIL_EXPORT_PER_MINUTE, noahDetailExport, noahDetailExportOpen, noahSavedResultCursor } from '../lib/noah-detail-export.ts';
import { noahToolSha256 } from '../lib/noah-form.ts';
import { NOAH_MESSAGES } from '../lib/noah-i18n.ts';
import { ownerScopeFor, OWNER_SCOPE_HEADER } from '../lib/owner-intent.ts';
import { mcpServer, tool } from './fixtures/noah/mcp-server.mjs';
import { world, familyId, hostOf, uuid } from './fixtures/noah/connect-world.mjs';
import { screen } from './fixtures/noah/screen.mjs';
import { MARKET_MODULES, marketDetail } from './fixtures/noah/market-detail.mjs';

const lookup = tool('lookup', true, { description: 'Looks up a player.', inputSchema: { type: 'object', required: ['query'], properties: { query: { type: 'string', maxLength: 200 } } } });
const LOOKUP_SHA = await noahToolSha256({ name: 'lookup', description: 'Looks up a player.', inputSchema: lookup.inputSchema, readOnly: true });
const path = (agent, before, extra = '') => `/api/noah/ask?${new URLSearchParams({ agent, results: 'saved', ...(before ? { before } : {}) })}${extra}`;

/** 2 人（owner-a・owner-b）が、Agent 1 につないで、それぞれ 1 回頼んである。owner-a は Agent 2 も使っている。 */
async function used(t, options = { detailExportOpen: true }) {
  const server = () => mcpServer({ tools: [lookup], call: (params) => ({ content: [{ type: 'text', text: `found ${params.arguments.query}` }] }) });
  const w = await world(t, { [hostOf(1)]: server(), [hostOf(2)]: server() }, options);
  const people = {};
  let n = 0;
  const ask = async (user, agent, query) => {
    const me = people[user] ??= w.as(user), connectionId = uuid(++n);
    assert.equal((await me.connect(familyId(agent), connectionId)).body.state, 'connected');
    const id = uuid(++n);
    assert.equal((await me.ask({ id, connectionId, form: { tool: 'lookup', toolSha256: LOOKUP_SHA, input: { query } } })).status, 202);
    w.f.advance(1000);
    return { id, connectionId, work: w.asked('id=?', id)[0].work_id };
  };
  const a = await ask('owner-a', 1, 'alpha'), a2 = await ask('owner-a', 2, 'second-agent'), b = await ask('owner-b', 1, 'bravo');
  /** 画面と同じに、本人の印を付けて読む。 */
  const saved = async (user, target, scopeOf = user) => {
    const me = people[user] ?? w.as(user);
    return me.send(me.askApi.collection, 'GET', target, undefined, scopeOf ? { [OWNER_SCOPE_HEADER]: await ownerScopeFor(scopeOf) } : {});
  };
  const counts = () => ['work_jobs', 'noah_asks', 'noah_connections'].map((table) => {
    const rows = w.f.sql.prepare(`SELECT * FROM ${table} ORDER BY id`).all();
    return [table, rows.length, JSON.stringify(rows)];
  });
  return { w, a, a2, b, saved, counts, people };
}

void test('R-noah-detail-06: the results entrance returns only this owner\'s results from this Agent, and nothing for another person\'s numbers', async (t) => {
  const { w, a, b, saved, people } = await used(t);
  const mine = await saved('owner-a', path(familyId(1)));
  assert.deepEqual([mine.status, mine.body.results.map((result) => [result.tool, result.text]), mine.body.next], [200, [['lookup', 'found alpha']], null]);
  assert.equal(mine.body.ownerScope, await ownerScopeFor('owner-a'));
  // 公開のキャッシュに入れない。
  assert.match(mine.headers.get('cache-control'), /no-store/u);
  assert.match(mine.headers.get('cache-control'), /private/u);
  // 依頼の文・送り先・持ち主・番号は、返事に入らない。
  assert.deepEqual(Object.keys(mine.body.results[0]).sort(), ['attachments', 'receivedAt', 'text', 'textTruncated', 'tool']);
  for (const secret of [hostOf(1), 'owner-a', 'bravo', 'second-agent', '"query"', a.connectionId, a.work]) assert.equal(JSON.stringify(mine.body).includes(secret), false, secret);
  assert.deepEqual((await saved('owner-b', path(familyId(1)))).body.results.map((result) => result.text), ['found bravo']);
  // 別の人の接続・依頼・仕事の番号を、Agent の番号や続きの印に入れても、1 件も増えない。
  for (const id of [b.id, b.connectionId, b.work]) assert.deepEqual((await saved('owner-a', path(id))).body.results, [], id);
  const after = await saved('owner-a', path(familyId(1), `999999999999999.${b.id}`));
  assert.deepEqual(after.body.results.map((result) => result.text), ['found alpha']);
  assert.deepEqual((await saved('owner-c', path(familyId(1)))).body.results, []);
  // 切った後も、自分の成果は残る。
  const row = w.rows('id=?', a.connectionId)[0];
  assert.equal((await people['owner-a'].act(a.connectionId, 'disconnect', row.revision)).status, 200);
  assert.equal((await saved('owner-a', path(familyId(1)))).body.results.length, 1);
});

void test('R-noah-detail-06: the entrance answers only when the owner mark matches, and refuses malformed requests', async (t) => {
  const { w, saved } = await used(t);
  for (const scope of ['owner-b', null]) {
    const refused = await saved('owner-a', path(familyId(1)), scope);
    assert.deepEqual([refused.status, 'results' in refused.body], [409, false]);
  }
  const guest = w.as(null);
  const out = await guest.send(guest.askApi.collection, 'GET', path(familyId(1)));
  assert.deepEqual([out.status, 'results' in out.body], [401, false]);
  for (const bad of ['/api/noah/ask?results=saved', '/api/noah/ask?agent=ab&results=saved', path(familyId(1), 'x'), path(familyId(1), "1.a' OR 1=1"), `/api/noah/ask?agent=${encodeURIComponent(familyId(1))}&results=all`, path(familyId(1), null, `&connection=${uuid(1)}`), path('x'.repeat(401))]) {
    const refused = await saved('owner-a', bad);
    assert.deepEqual([refused.status, 'results' in refused.body], [400, false], bad);
  }
  assert.deepEqual(noahSavedResultCursor('12.ab-3'), { at: 12, id: 'ab-3' });
});

void test('R-noah-detail-06: reading twice changes no record, and the result text is not logged', async (t) => {
  const { saved, counts } = await used(t);
  const before = counts(), logged = [];
  for (const level of ['log', 'info', 'warn', 'error', 'debug']) t.mock.method(console, level, (...args) => { logged.push(args.join(' ')); });
  const [one, two] = await Promise.all([saved('owner-a', path(familyId(1))), saved('owner-a', path(familyId(1)))]);
  const three = await saved('owner-a', path(familyId(1)));
  assert.deepEqual(one.body, two.body);
  assert.deepEqual(one.body, three.body);
  assert.deepEqual(counts(), before);
  assert.equal(logged.some((line) => line.includes('alpha')), false);
});

/** owner-a の 1 件を手本に、依頼と仕事の行を足す（同じ形・別の番号）。 */
function adder(w, a) {
  const insert = (table, row) => w.f.sql.prepare(`INSERT INTO ${table}(${Object.keys(row).join(',')}) VALUES(${Object.keys(row).map(() => '?').join(',')})`).run(...Object.values(row));
  const ask = w.f.sql.prepare('SELECT * FROM noah_asks WHERE id=?').get(a.id), job = w.f.sql.prepare('SELECT * FROM work_jobs WHERE id=?').get(a.work), payload = JSON.parse(job.payload);
  return (i, change = {}, text = `result ${i}`) => {
    const id = uuid(500_000 + i), work = uuid(900_000 + i), next = structuredClone(payload);
    next.id = work;
    next.noahRemote.result = { text, truncated: false, attachments: 0 };
    insert('work_jobs', { ...job, id: work, payload: JSON.stringify(next) });
    insert('noah_asks', { ...ask, id, work_id: work, ...change });
  };
}

void test('R-noah-detail-06: 201 results, some at the same time, come in small pages without a gap; the file holds the newest 200 and says there is more', async (t) => {
  const { w, a, saved } = await used(t);
  const at = w.asked('id=?', a.id)[0].finished_at, add = adder(w, a);
  // もとの 1 件と合わせて、ちょうど 200 件。
  for (let i = 0; i < NOAH_DETAIL_EXPORT_MAX - 1; i++) add(i, { finished_at: at + Math.floor(i / 3) * 1000 + 1000 });
  // 失敗した仕事は、成果ではない。
  add(900, { state: 'failed', error: 'x' });
  let reads = 0;
  const all = () => collectNoahSavedResults(async (before) => {
    reads++;
    const page = await saved('owner-a', path(familyId(1), before));
    assert.equal(page.status, 200);
    assert.ok(page.body.results.length <= NOAH_DETAIL_EXPORT_PAGE);
    return page.body;
  });
  const exact = await all();
  assert.deepEqual([exact.results.length, exact.more, reads], [200, false, 10]);
  add(NOAH_DETAIL_EXPORT_MAX - 1, { finished_at: at + 1_000_000 });
  const cut = await all();
  assert.deepEqual([cut.results.length, cut.more], [200, true]);
  assert.equal(new Set(cut.results.map((result) => result.text)).size, 200);
  assert.ok(cut.results.every((result, i) => i === 0 || cut.results[i - 1].receivedAt >= result.receivedAt));
  // 一番古い 1 件（found alpha）だけが、切れた。
  assert.equal(cut.results.some((result) => result.text === 'found alpha'), false);
  const file = noahDetailExport({ id: 'x', name: 'x', summary: '', originalSummary: null, provider: null, version: null, steps: [] }, cut, at);
  assert.deepEqual([file.results.count, file.results.limit, file.results.more, file.results.items.length], [200, 200, true, 200]);
});

void test('R-noah-detail-06: images and files are counted, never copied; an endless list of empty pages stops', async (t) => {
  const { w, a, saved } = await used(t);
  const row = JSON.parse(w.f.sql.prepare('SELECT payload FROM work_jobs WHERE id=?').get(a.work).payload);
  row.noahRemote.result = { text: '', truncated: true, attachments: 2, images: [{ data: 'SECRETIMAGE', mimeType: 'image/png' }], imageUrls: ['https://img.example/signed?token=SECRETTOKEN'] };
  w.f.sql.prepare('UPDATE work_jobs SET payload=? WHERE id=?').run(JSON.stringify(row), a.work);
  const { body } = await saved('owner-a', path(familyId(1)));
  assert.deepEqual([body.results[0].attachments, body.results[0].textTruncated], [2, true]);
  assert.doesNotMatch(JSON.stringify(body), /SECRET/u);
  let reads = 0;
  const endless = await collectNoahSavedResults(async () => { reads++; return { results: [], next: '1.a' }; });
  assert.ok(reads < 30);
  assert.deepEqual(endless, { results: [], more: true });
});

void test('R-noah-detail-06: with 2000 results of 20KB, one page opens at most 21 bodies, and the check opens none', async (t) => {
  const { w, a, saved, people } = await used(t), add = adder(w, a);
  w.f.sql.exec('BEGIN');
  for (let i = 0; i < 2000; i++) add(i, { finished_at: w.f.time() + i }, 'x'.repeat(20_000));
  w.f.sql.exec('COMMIT');
  // 本文の列を開いた行を数える（SQLite の json_extract を、数える物に替える）。
  const opened = new Set(), db = people['owner-a'].deps.db, prepare = db.prepare;
  w.f.sql.function('json_extract', { deterministic: false }, (payload, at) => { opened.add(JSON.parse(payload).id); const value = at.slice(2).split('.').reduce((node, key) => node?.[key], JSON.parse(payload)) ?? null; return typeof value === 'boolean' ? Number(value) : value; });
  const asked = [];
  db.prepare = (query) => { asked.push(query); return prepare.call(db, query); };
  t.after(() => { db.prepare = prepare; });
  const page = await saved('owner-a', path(familyId(1)));
  assert.equal(page.status, 200, JSON.stringify(page.body).slice(0, 200));
  assert.equal(page.body.results.length, NOAH_DETAIL_EXPORT_PAGE);
  assert.ok(opened.size > 0 && opened.size <= 21, String(opened.size));
  // 番号を選ぶ文は、本文の列に触らない。
  assert.deepEqual(asked.filter((query) => /noah_asks/u.test(query)).map((query) => /payload|work_jobs/u.test(query)), [false]);
  asked.length = 0;
  const check = await saved('owner-a', path(familyId(1)).replace('results=saved', 'results=check'));
  assert.deepEqual([check.status, Object.keys(check.body)], [200, ['ownerScope']]);
  assert.equal(asked.some((query) => /work_jobs|noah_asks/u.test(query)), false);
  assert.equal((await saved('owner-a', path(familyId(1)).replace('results=saved', 'results=check'), 'owner-b')).status, 409);
});

void test('R-noah-detail-06: one person can read 30 pages a minute; pressing at the same time does not go over, and others are not affected', async (t) => {
  const { w, saved } = await used(t);
  w.f.sql.exec(/CREATE TABLE IF NOT EXISTS `rockstar_account_rate_limits` \([^;]+\);/.exec(readFileSync(new URL('../drizzle/0028_rockstar_accounts.sql', import.meta.url), 'utf8'))[0]);
  const statuses = (await Promise.all(Array.from({ length: NOAH_DETAIL_EXPORT_PER_MINUTE + 5 }, () => saved('owner-a', path(familyId(1)))))).map((reply) => reply.status);
  assert.deepEqual([statuses.filter((status) => status === 200).length, statuses.filter((status) => status === 429).length], [NOAH_DETAIL_EXPORT_PER_MINUTE, 5]);
  assert.equal((await saved('owner-b', path(familyId(1)))).status, 200);
  // 回数の行は、1 人・1 分に 1 行だけ。本人の番号や成果は入らない。
  const rows = w.f.sql.prepare('SELECT * FROM rockstar_account_rate_limits').all();
  assert.equal(rows.length, 2);
  assert.doesNotMatch(JSON.stringify(rows), /owner-a|owner-b|alpha/u);
  w.f.advance(60_000);
  assert.equal((await saved('owner-a', path(familyId(1)))).status, 200);
});

void test('R-noah-detail-06: the setting is closed unless it is exactly "on"; closed, the entrance answers as if the option did not exist', async (t) => {
  assert.equal(noahDetailExportOpen('on'), true);
  for (const value of [undefined, null, '', 'ON', 'true', '1', ' on', 'off', true]) assert.equal(noahDetailExportOpen(value), false);
  assert.match(readFileSync(new URL('../lib/noah-intake-server.ts', import.meta.url), 'utf8'), /detailExportOpen: noahDetailExportOpen\(config\.NOAH_DETAIL_EXPORT\)/u);
  const closed = await used(t, {});
  const plain = await closed.people['owner-a'].asksOf(familyId(1));
  for (const results of ['saved', 'check', '', 'x']) {
    const reply = await closed.saved('owner-a', `/api/noah/ask?${new URLSearchParams({ agent: familyId(1), results })}`, null);
    assert.deepEqual([reply.status, reply.body], [200, plain.body]);
  }
  assert.equal(JSON.stringify(plain.body).includes('found alpha'), false);
  // 詳細の返事に印が付くのは、開いている時だけ。
  const detail = async (w) => (await w.browser({ user: 'owner-a' })({ url: `/api/noah/intake?id=${encodeURIComponent(familyId(1))}`, method: 'GET', headers: {} })).body;
  assert.equal('dataExport' in await detail(closed.w), false);
  assert.equal((await detail((await used(t)).w)).dataExport, true);
});

// ---- 子画面 ----
const SCOPE = `owner-v1:${'a'.repeat(64)}`;
const STEPS = [{ id: 'connect:0', kind: 'tap', after: [], label: '接続' }, ...['lookup', 'publish'].map((label) => ({ id: `tool:${label}`, kind: 'auto', after: [], label, note: `${label} note`, flow: { inputs: ['query（文字）'], outputs: ['answer（文字）'] } }))];
const result = (extra = {}) => ({ receivedAt: Date.UTC(2026, 11, 20), tool: 'lookup', text: 'found alpha', textTruncated: false, attachments: 0, ...extra });

function open({ detail = {}, locale, reply = () => ({ body: { results: [result()], next: null, ownerScope: SCOPE } }), props = {} } = {}) {
  const files = [], links = [];
  const document = { hidden: false, querySelector: () => null, querySelectorAll: () => [], createElement: (type) => { const link = { type, click() { links.push(link); } }; return link; } };
  const item = marketDetail(true, { ownerScope: SCOPE, dataExport: true, explanation: { consumes: [], produces: [], steps: STEPS }, lineage: undefined, ...detail });
  const ui = screen({ modules: MARKET_MODULES, document, locale, fetch: async (request) => {
    if (request.url.startsWith('/api/noah/intake?')) return { body: item };
    if (/results=(?:saved|check)/u.test(request.url)) return reply(request);
    return { status: 404 };
  } });
  const original = URL.createObjectURL.bind(URL);
  URL.createObjectURL = (blob) => { files.push(blob); return 'blob:test'; };
  const page = ui.mount('components/noah-ready-detail.tsx', { id: item.id, initialDetail: item, ...props });
  const reads = () => ui.calls.filter((call) => call.url.includes('results=saved'));
  return { ui, page, files, links, reads, restore: () => { URL.createObjectURL = original; } };
}

void test('R-noah-detail-06: the sheet shows the contents first and then hands over one JSON file; pressing twice only reads', async (t) => {
  const s = open(); t.after(s.restore);
  await s.page.flush();
  const nodes = s.page.nodes(), at = (match) => nodes.findIndex(match);
  // 下の方（「操作の流れと道具」のすぐ下、口コミより上）に 1 つ。押すまで、成果を読まない。
  assert.ok(at((node) => node.props['data-noah-detail-export'] !== undefined) > at((node) => node.props.id === 'noah-detail-more'));
  assert.ok(at((node) => node.props['data-noah-detail-export'] !== undefined) < at((node) => node.props.id === 'noah-detail-feedback'));
  assert.equal(nodes.filter((node) => node.props['data-noah-detail-export'] !== undefined).length, 1);
  assert.equal(s.reads().length, 0);
  await s.page.click('中身を見る'); await s.page.flush();
  const dialog = s.page.find('dialog').find((node) => node.props['aria-label'] === 'この Agent のデータを取りますか');
  assert.match(s.page.text(dialog), /Market Agent[\s\S]*io\.example[\s\S]*できる事 2 件[\s\S]*あなたが受け取った成果 1 件[\s\S]*found alpha/u);
  assert.equal(s.files.length, 0, 'nothing is saved before the button');
  assert.equal(s.reads()[0].headers[OWNER_SCOPE_HEADER], SCOPE);
  await s.page.click('ファイルを保存'); await s.page.flush();
  await s.page.click('ファイルを保存'); await s.page.flush();
  assert.equal(s.files.length, 2);
  // 保存の直前の確かめは、成果を読み直さない。
  assert.equal(s.reads().length, 1);
  assert.equal(s.ui.calls.filter((call) => call.url.includes('results=check')).length, 2);
  assert.match(s.links[0].download, /^noah-agent-[a-zA-Z0-9-]+\.json$/u);
  assert.ok(s.ui.calls.every((call) => call.method === 'GET'));
  const file = JSON.parse(await s.files[0].text());
  assert.deepEqual(Object.keys(file).sort(), ['agent', 'exportedAt', 'format', 'results']);
  assert.deepEqual(file.agent, { id: 'io.example/market-agent', name: 'Market Agent', summary: 'Looks up train timetables and returns the next departures.', provider: 'io.example', version: null,
    abilities: ['lookup', 'publish'].map((name) => ({ name, description: `${name} note`, inputs: ['query（文字）'], outputs: ['answer（文字）'] })) });
  assert.deepEqual(file.results, { count: 1, limit: 200, more: false, items: [{ receivedAt: '2026-12-20T00:00:00.000Z', tool: 'lookup', text: 'found alpha', textTruncated: false, attachments: 0 }] });
  assert.doesNotMatch(JSON.stringify(file), /agent\.example\.com|owner-v1/u);
});

void test('R-noah-detail-06: extra fields never reach the file', () => {
  const file = noahDetailExport({ id: 'x', name: 'n', summary: '訳', originalSummary: 'source', provider: 'p', version: 2, host: 'SECRET', connect: 'SECRET', steps: [{ id: 'tool:a', kind: 'auto', label: 'a', noteJa: '説明', reason: 'SECRET', account: 'SECRET' }] },
    { results: [{ ...result(), prompt: 'SECRET', host: 'SECRET', ownerId: 'SECRET' }], more: false }, 0);
  assert.doesNotMatch(JSON.stringify(file), /SECRET/u);
  assert.deepEqual([file.agent.originalSummary, file.agent.version, file.agent.abilities[0].descriptionJa, file.agent.abilities[0].description], ['source', 2, '説明', null]);
});

void test('R-noah-detail-06: when the results cannot be read or the owner changed, nothing is saved as if it were empty; reading again works', async (t) => {
  let mode = 'fail';
  const s = open({ reply: () => mode === 'fail' ? { status: 503 } : { body: { results: [result()], next: null, ownerScope: mode === 'other' ? `owner-v1:${'b'.repeat(64)}` : SCOPE } } }); t.after(s.restore);
  await s.page.flush();
  await s.page.click('中身を見る'); await s.page.flush();
  const save = () => s.page.find('button', 'ファイルを保存')[0];
  assert.match(s.page.text(), /成果を読み込めませんでした。/u);
  assert.equal(save().props.disabled, true);
  mode = 'ok';
  await s.page.click('読み直す'); await s.page.flush();
  assert.equal(save().props.disabled, false);
  // 保存を押す前に、別の人に替わっていた: 渡さず、画面からも消す。
  mode = 'other';
  await s.page.click('ファイルを保存'); await s.page.flush();
  assert.equal(s.files.length, 0);
  assert.doesNotMatch(s.page.text(), /found alpha/u);
  assert.equal(save().props.disabled, true);
});

void test('R-noah-detail-06: over the reading limit, the sheet says to wait and the button stays off for 60 seconds', async (t) => {
  let limited = true;
  const s = open({ reply: () => limited ? { status: 429, body: { error: 'x' } } : { body: { results: [result()], next: null, ownerScope: SCOPE } } }); t.after(s.restore);
  await s.page.flush();
  await s.page.click('中身を見る'); await s.page.flush();
  const retry = () => s.page.find('button', '読み直す')[0], save = () => s.page.find('button', 'ファイルを保存')[0];
  assert.match(s.page.text(), /1 分ほど待ってから、もう一度お試しください。/u);
  assert.doesNotMatch(s.page.text(), /成果を読み込めませんでした。/u);
  assert.deepEqual([retry().props.disabled, save().props.disabled], [true, true]);
  await s.page.tick(59_000);
  assert.equal(retry().props.disabled, true);
  assert.equal(s.reads().length, 1, 'the sheet does not read again by itself');
  await s.page.tick(1_000);
  assert.equal(retry().props.disabled, false);
  // 押し直しても、また上限なら、もう一度 60 秒待つ。
  await s.page.click('読み直す'); await s.page.flush();
  assert.equal(retry().props.disabled, true);
  await s.page.tick(60_000);
  limited = false;
  await s.page.click('読み直す'); await s.page.flush();
  assert.match(s.page.text(), /found alpha/u);
  assert.equal(save().props.disabled, false);
});

void test('R-noah-detail-06: without an owner the public information can still be saved; an unlisted Agent has no button; the market view has it too', async (t) => {
  const guest = open({ detail: { ownerScope: null } }); t.after(guest.restore);
  await guest.page.flush();
  await guest.page.click('中身を見る'); await guest.page.flush();
  assert.match(guest.page.text(), /まだ、受け取った成果はありません。/u);
  await guest.page.click('ファイルを保存'); await guest.page.flush();
  assert.equal(guest.reads().length, 0);
  assert.equal(JSON.parse(await guest.files[0].text()).results.count, 0);
  const unlisted = open({ detail: { listed: false } }), market = open({ props: { view: 'market' } }), closed = open({ detail: { dataExport: undefined } });
  for (const { page } of [unlisted, market, closed]) await page.flush();
  assert.equal(unlisted.page.find('button', '中身を見る').length, 0);
  // 設定が閉じている時（返事に印が無い時）は、節もボタンも無い。
  assert.equal(closed.page.find('button', '中身を見る').length, 0);
  assert.equal(closed.page.nodes().some((node) => node.props['data-noah-detail-export'] !== undefined), false);
  assert.doesNotMatch(closed.page.text(), /データを取りますか/u);
  assert.equal(market.page.find('button', '中身を見る').length, 1);
});

void test('R-noah-detail-06: the sheet uses no internal words, reads well for one result, and does not claim what the result text contains', async (t) => {
  for (const [locale, button, count, honest] of [['ja', '中身を見る', 'あなたが受け取った成果 1 件', '成果の文は、届いたままです。渡す前に確かめてください。'], ['en', 'See what is included', 'Results you received: 1', 'Result text is exactly as received. Check it before sharing.']]) {
    const s = open({ locale }); t.after(s.restore);
    await s.page.flush(); await s.page.click(button); await s.page.flush();
    const text = s.page.text(s.page.nodes().find((node) => node.props['data-noah-detail-export'] !== undefined));
    assert.ok(text.includes(count) && text.includes(honest), text);
    assert.doesNotMatch(text, /JSON|token|hash|1 results|秘密は入りません/iu);
  }
});

void test('R-noah-detail-06: the texts are in every language, the buttons are at least 44px, and long words wrap', () => {
  const source = readFileSync(new URL('../components/noah-detail-export.tsx', import.meta.url), 'utf8');
  const texts = [...source.matchAll(/\bt\('([^']+)'/gu)].map(([, text]) => text);
  assert.ok(texts.length > 10);
  for (const text of texts) assert.ok(NOAH_MESSAGES[text]?.every((value) => value?.trim()), text);
  const css = readFileSync(new URL('../components/noah-detail-export.module.css', import.meta.url), 'utf8');
  for (const [, px] of css.matchAll(/min-height: (\d+)px/gu)) assert.ok(Number(px) >= 44);
  assert.match(css, /\.body \{[^}]*overflow-wrap: anywhere/u);
});
