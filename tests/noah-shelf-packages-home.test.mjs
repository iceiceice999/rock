// ホームの最初の列（パッケージ）と、パッケージの中の画面（task 126 の 3.2）の試験。
// 世界は、台帳・合成の接続先 2 つ・本番と同じ migration の表（tests/fixtures/noah/connect-world.mjs）。棚の作りは tests/noah-shelf-store.test.mjs と同じ。
// 確かめる事: 工程をつなぐカードは、運営が確かめても、切り替え NOAH_SHELF_CHAINS が閉の間は棚に出ず、開くと出る（行き先はパッケージの中）。
// カードの工程（役割の順・Agent・送る物・押す所）が応答に入り、接続先の host は入らない。ホームは、棚が誰にでも開いている時だけ、単発の一覧の上に列を出す。
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseNoahFlags } from '../lib/noah-flags.ts';
import { noahToolSha256 } from '../lib/noah-form.ts';
import { createNoahShelfApi } from '../lib/noah-shelf-api.ts';
import { parseNoahShelfFlags } from '../lib/noah-shelf.ts';
import { noahPackageType } from '../lib/noah-shelf-assembly.ts';
import * as shelfView from '../lib/noah-shelf-view.ts';
import * as ownerIntent from '../lib/owner-intent.ts';
import { mcpServer, tool } from './fixtures/noah/mcp-server.mjs';
import { world, familyId, hostOf, uuid, OPEN, ORIGIN } from './fixtures/noah/connect-world.mjs';
import { screen } from './fixtures/noah/screen.mjs';

const REVIEWER = 'reviewer-a';
const SHELF_OPEN = { ...OPEN, NOAH_SHELF_PUBLIC: 'true' };
const CHAINS_OPEN = { ...SHELF_OPEN, NOAH_SHELF_CHAINS: 'true' };
const lookup = tool('lookup', true, { description: 'Searches the web.', inputSchema: { type: 'object', required: ['query'], properties: { query: { type: 'string', maxLength: 200 } } } });
const readPage = tool('read_page', true, { description: 'Reads one page as Markdown.', inputSchema: { type: 'object', required: ['url'], properties: { url: { type: 'string', maxLength: 2000 } } } });
const shaOf = (definition) => noahToolSha256({ name: definition.name, description: definition.description ?? '', inputSchema: definition.inputSchema, readOnly: definition.annotations?.readOnlyHint === true });
const TYPE = noahPackageType('pkg:eve-shirabe-gakushu');
/** Eve が組む型（調べ学習）と同じ文と札で、Agent 1 の lookup → Agent 2 の read_page をつなぐカード。 */
const chained = () => ({
  schema: 'noah-package/1', id: TYPE.id, shelf: TYPE.shelf, topic: TYPE.topic, title: TYPE.title, promise: TYPE.promise, give: TYPE.give, get: TYPE.get,
  have: ['topic'], want: 'cited-text',
  steps: [
    { ref: { kind: 'family', familyId: familyId(1), tool: 'lookup' }, consumes: ['topic'], produces: 'cited-report', ownerMinutes: 1 },
    { ref: { kind: 'family', familyId: familyId(2), tool: 'read_page' }, consumes: ['cited-report'], produces: 'cited-text', ownerMinutes: 0 },
  ],
  checks: TYPE.checks.map((check) => ({ ...check })), position: TYPE.position, status: 'draft', revision: 1,
});
/** 相手のサーバーの道具 1 つのカード（Agent 1 の lookup）。 */
const single = () => ({
  schema: 'noah-package/1', id: 'pkg:web-lookup', shelf: 'earn', topic: 'research', title: 'Web で調べる', promise: '調べたい事を入れると、出典つきの結果が返ります。',
  give: '調べたい事', get: '出典つきの結果', have: ['topic'], want: 'cited-report',
  steps: [{ ref: { kind: 'family', familyId: familyId(1), tool: 'lookup' }, consumes: ['topic'], produces: 'cited-report', ownerMinutes: 1 }],
  checks: [{ id: 'has-url', text: '結果に https の URL がある', judge: 'rule' }], position: 10, status: 'draft', revision: 1,
});

function shelfApi(w, user, env = SHELF_OPEN, extra = {}) {
  const handler = createNoahShelfApi({
    db: w.f.db, now: w.f.time, reviewers: [REVIEWER], flags: parseNoahFlags(env), shelfFlags: parseNoahShelfFlags(env), ...extra,
    authenticate: async () => { if (!user) throw Error('UNAUTHORIZED'); return user; },
  });
  const send = async (method, path, body) => {
    const headers = method === 'GET' ? {} : { Origin: ORIGIN, 'Content-Type': 'application/json', 'X-Rock-Owner-Scope': user ? await ownerIntent.ownerScopeFor(user) : '' };
    const response = await handler(new Request(ORIGIN + path, { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }), headers }));
    return { status: response.status, body: await response.json() };
  };
  return { get: (query = '') => send('GET', `/api/noah/shelf${query}`), post: (body) => send('POST', '/api/noah/shelf', body) };
}
const cardsOf = async (api, shelf) => (await api.get()).body.shelves.find((row) => row.id === shelf).cards;

/** 審査者が Agent 1（検索）と Agent 2（頁を読む。読み取りだけでない道具も持つ）へつなぎ、それぞれ 1 回動かして成果が返った世界。カードを置いて確かめる。 */
async function shelved(t) {
  const one = mcpServer({ tools: [lookup], call: () => ({ content: [{ type: 'text', text: 'Title: A\nURL: https://example.org/a\n' }] }) });
  const two = mcpServer({ tools: [readPage, tool('save_note', false)], call: () => ({ content: [{ type: 'text', text: '# A\nbody' }] }) });
  const w = await world(t, { [hostOf(1)]: one, [hostOf(2)]: two }, { reviewers: [REVIEWER], env: SHELF_OPEN });
  const waiting = [];
  const reviewer = w.as(REVIEWER, { waitUntil: (work) => { waiting.push(work); } });
  for (const [n, definition, input] of [[1, lookup, { query: '保育園 申し込み' }], [2, readPage, { url: 'https://example.org/a' }]]) {
    assert.equal((await reviewer.connect(familyId(n), uuid(n))).body.state, 'connected');
    const reply = await reviewer.ask({ id: uuid(100 + n), connectionId: uuid(n), form: { tool: definition.name, toolSha256: await shaOf(definition), input }, screen: 'narrow' });
    assert.equal(reply.status, 202, JSON.stringify(reply.body));
    await Promise.all(waiting.splice(0));
    assert.equal(w.asked('id=?', uuid(100 + n))[0].state, 'succeeded');
    w.f.advance(61_000);
  }
  const operator = shelfApi(w, REVIEWER);
  for (const pkg of [chained(), single()]) {
    assert.equal((await operator.post({ action: 'put', package: pkg, revision: null })).status, 200, pkg.id);
    assert.equal((await operator.post({ action: 'verify', id: pkg.id, revision: 1 })).status, 200, pkg.id);
  }
  return w;
}

void test('つなぐカード: 確かめても、切り替え NOAH_SHELF_CHAINS が閉の間は棚に出ず、開くと、パッケージの中を行き先にして出る', async (t) => {
  const w = await shelved(t);
  // 閉の間: 運営の画面は「工程をつなぐカードは、まだ出せません」。棚には、1 工程のカードだけ。
  const closed = (await shelfApi(w, REVIEWER).get('?state=1')).body.cards.find((row) => row.id === TYPE.id);
  assert.deepEqual([closed.status, closed.listed, closed.reasonText], ['verified', false, '工程をつなぐカードは、まだ出せません']);
  assert.deepEqual(await cardsOf(shelfApi(w, null), 'learn'), []);
  assert.deepEqual((await cardsOf(shelfApi(w, null), 'earn')).map((card) => card.id), ['pkg:web-lookup']);
  // 開くと: 棚に出て、運営の画面も「棚に出ています」。押した先は、パッケージの中。
  const anyone = shelfApi(w, null, CHAINS_OPEN);
  const [card] = await cardsOf(anyone, 'learn');
  assert.deepEqual([card.id, card.title, card.position, card.target], [TYPE.id, TYPE.title, 1, '/noah/ready/agent?id=pkg%3Aeve-shirabe-gakushu&pos=1']);
  assert.deepEqual(card.runs, ['provider']);
  assert.equal((await shelfApi(w, REVIEWER, CHAINS_OPEN).get('?state=1')).body.cards.find((row) => row.id === TYPE.id).listed, true);
  // 工程は役割の順。役割の名前と、前の工程の成果の取り出し方は、Eve の型の枠から。2 つ目の Agent は読み取りだけでない道具を持つので、最初の 1 回は確かめて押す。
  assert.deepEqual(card.steps, [
    { role: '調べる', kind: 'agent', agent: { id: familyId(1), name: 'Agent 1' }, tool: 'lookup', sends: { from: 'person' }, consumes: ['topic'], produces: 'cited-report', press: 'start' },
    { role: '読む', kind: 'agent', agent: { id: familyId(2), name: 'Agent 2' }, tool: 'read_page', sends: { from: 'previous', material: 'cited-report', pick: 'url' }, consumes: ['cited-report'], produces: 'cited-text', press: 'confirm' },
  ]);
  // 応答に、本人の ID・依頼の中身・接続先の host は無い。
  const body = JSON.stringify((await anyone.get()).body);
  for (const secret of [REVIEWER, '保育園 申し込み', hostOf(1), hostOf(2)]) assert.ok(!body.includes(secret), secret);
});

void test('1 工程のカードの工程: 役割の名前は無く、本人が入れて始める。行き先は、今まで通り、その道具の入力欄', async (t) => {
  const w = await shelved(t);
  const [card] = await cardsOf(shelfApi(w, null), 'earn');
  assert.equal(card.target, `/noah/ready/agent?id=${encodeURIComponent(familyId(1))}&tool=lookup&from=pkg%3Aweb-lookup&pos=1`);
  assert.deepEqual(card.steps, [{ role: null, kind: 'agent', agent: { id: familyId(1), name: 'Agent 1' }, tool: 'lookup', sends: { from: 'person' }, consumes: ['topic'], produces: 'cited-report', press: 'start' }]);
});

void test('パッケージの中（?id=）: 棚が見える人に、工程と渡す物・受け取る物を返す。札の図は、審査者か NOAH_EXPLAIN_PUBLIC の時だけ', async (t) => {
  const w = await shelved(t);
  const guest = await shelfApi(w, null, CHAINS_OPEN).get(`?id=${encodeURIComponent(TYPE.id)}`);
  assert.equal(guest.status, 200);
  assert.deepEqual([guest.body.title, guest.body.give, guest.body.get, guest.body.shelf, guest.body.steps.map((step) => step.role), 'explanation' in guest.body],
    [TYPE.title, TYPE.give, TYPE.get, 'learn', ['調べる', '読む'], false]);
  assert.ok(!JSON.stringify(guest.body).includes(hostOf(2)));
  assert.ok((await shelfApi(w, null, CHAINS_OPEN, { explainPublic: true }).get(`?id=${encodeURIComponent(TYPE.id)}`)).body.explanation.steps.length > 0);
  assert.ok((await shelfApi(w, REVIEWER, CHAINS_OPEN).get(`?id=${encodeURIComponent(TYPE.id)}`)).body.explanation.steps.length > 0);
  // 棚に出ていないカード（つなぐ切り替えが閉）・棚が閉じている時は、見つからない。
  assert.equal((await shelfApi(w, null).get(`?id=${encodeURIComponent(TYPE.id)}`)).status, 404);
  assert.equal((await shelfApi(w, null, OPEN).get(`?id=${encodeURIComponent('pkg:web-lookup')}`)).status, 404);
});

// --- 画面 ---

const card = (change = {}) => ({
  id: 'pkg:web-lookup', shelf: 'earn', topic: 'research', topicLabel: '調査', title: 'Web で調べる', promise: '調べたい事を入れると、出典つきの結果が返ります。', give: '調べたい事', get: '出典つきの結果',
  priceHint: null, advice: false, runs: ['provider'], ownerSteps: 0, ownerMinutes: 1, position: 1, why: 'operator', numbers: null,
  target: '/noah/ready/agent?id=mcp-registry%3Atest.provider%2Fagent-1&tool=lookup&from=pkg%3Aweb-lookup&pos=1',
  steps: [{ role: null, kind: 'agent', agent: { id: familyId(1), name: 'Agent 1' }, tool: 'lookup', sends: { from: 'person' }, consumes: ['topic'], produces: 'cited-report', press: 'start' }],
  ...change,
});
const chainCard = card({
  id: TYPE.id, shelf: 'learn', topic: 'study', topicLabel: '勉強', title: TYPE.title, promise: TYPE.promise, give: TYPE.give, get: TYPE.get, target: '/noah/ready/agent?id=pkg%3Aeve-shirabe-gakushu&pos=1',
  steps: [
    { role: '調べる', kind: 'agent', agent: { id: familyId(1), name: 'Agent 1' }, tool: 'lookup', sends: { from: 'person' }, consumes: ['topic'], produces: 'cited-report', press: 'start' },
    { role: '読む', kind: 'agent', agent: { id: familyId(2), name: 'Bureau' }, tool: 'read_page', sends: { from: 'previous', material: 'cited-report', pick: 'url' }, consumes: ['cited-report'], produces: 'cited-text', press: null },
  ],
});
const shelves = (earn, learn, life = []) => ({ shelves: [{ id: 'earn', name: '稼ぐ・仕事を省く', cards: earn }, { id: 'learn', name: '教育', cards: learn }, { id: 'life', name: '暮らし', cards: life }] });
const MODULES = { '@/lib/noah-shelf-view': shelfView };
const rowScreen = (reply) => screen({ modules: MODULES, fetch: async () => (typeof reply === 'function' ? reply() : reply) });

void test('ホームの列: 棚の段の順に 1 列で並べ、カードに棚・名前・何をするか・中の Agent（役割の順）・押す所 1 つ', async () => {
  const ui = rowScreen({ body: shelves([card()], [chainCard]) });
  const row = ui.mount('components/noah-package-row.tsx');
  await row.flush();
  assert.deepEqual(ui.calls.map((call) => call.url), ['/api/noah/shelf']);
  const text = row.text();
  assert.ok(text.startsWith('パッケージ1 つの仕事を、最後までやる組合せです。'), text);
  const articles = row.find('article');
  assert.equal(articles.length, 2);
  const first = row.text(articles[0]), second = row.text(articles[1]);
  for (const part of ['稼ぐ・仕事を省く', 'Web で調べる', '調べたい事を入れると、出典つきの結果が返ります。', 'Agent 1', '始める']) assert.ok(first.includes(part), part);
  for (const part of ['教育', '2 つの工程をつなぐ', TYPE.title, '調べる', 'Agent 1', '→', '読む', 'Bureau', '中を見る']) assert.ok(second.includes(part), part);
  const agents = row.text(row.nodes(articles[1]).find((node) => node.type === 'ol'));
  // アイコンは Agent の名前の最初の字（A・B）。役割の順に、アイコン・役割・名前が並ぶ（題に同じ語があるので、中の Agent の並びだけで見る）。
  assert.equal(agents, 'A調べるAgent 1→B読むBureau');
  // 押す所: 仕事の名前はパッケージの中。1 工程のカードの「始める」は道具の入力欄、つなぐカードの「中を見る」はパッケージの中。
  const links = (article) => row.nodes(article).filter((node) => node.type === 'a').map((node) => [row.text(node), node.props.href]);
  assert.deepEqual(links(articles[0]), [['Web で調べる', '/noah/ready/agent?id=pkg%3Aweb-lookup&pos=1'], ['始める', card().target]]);
  assert.deepEqual(links(articles[1]), [[TYPE.title, '/noah/ready/agent?id=pkg%3Aeve-shirabe-gakushu&pos=1'], ['中を見る', '/noah/ready/agent?id=pkg%3Aeve-shirabe-gakushu&pos=1']]);
  // 中の Agent は、読み上げで「中の Agent（役割の順）」の並びになる。
  assert.deepEqual(row.find('ol').map((node) => node.props['aria-label']), ['中の Agent（役割の順）', '中の Agent（役割の順）']);
});

void test('ホームの列: 読んでいる間は高さを取り、閉じている・読めない・載る物が無い時は、何も出さない', async () => {
  let release;
  const pending = new Promise((done) => { release = done; });
  const ui = rowScreen(async () => { await pending; return { body: shelves([card()], []) }; });
  const row = ui.mount('components/noah-package-row.tsx');
  assert.equal(row.find('section')[0]?.props['aria-busy'], 'true', '読んでいる間');
  release();
  await row.flush();
  assert.equal(row.find('article').length, 1);
  for (const reply of [{ status: 404, body: { error: '見つかりません。' } }, { status: 503, body: {} }, { body: shelves([], []) }, { body: {} }]) {
    const empty = rowScreen(reply).mount('components/noah-package-row.tsx');
    await empty.flush();
    assert.equal(empty.text(), '', JSON.stringify(reply));
  }
});

void test('パッケージの中の画面: 役割ごとの Agent と順番・各 Agent へ送る物・あなたが押す所。1 工程なら「始める」で道具の入力欄', async () => {
  const view = (detail) => {
    const ui = screen({ modules: MODULES, fetch: async () => detail });
    return { ui, page: ui.mount('components/noah-package-page.tsx', { id: detail.body?.id ?? 'pkg:none' }) };
  };
  const chainDetail = { body: { id: TYPE.id, title: TYPE.title, summary: TYPE.promise, give: TYPE.give, get: TYPE.get, shelf: 'learn', familyId: familyId(1), tool: 'lookup', steps: chainCard.steps } };
  const { ui, page } = view(chainDetail);
  await page.flush();
  assert.deepEqual(ui.calls.map((call) => call.url), [`/api/noah/shelf?id=${encodeURIComponent(TYPE.id)}`]);
  const text = page.text();
  for (const part of ['教育', '2 つの工程をつなぐ', TYPE.title, TYPE.promise, `渡す物${TYPE.give}`, `受け取る物${TYPE.get}`, '役割ごとの Agent と順番',
    '1 番目調べる', 'Agent 1lookup', `Agent へ送る物あなたが入れる物（${TYPE.give}）`, 'あなたが押す所あなたが入れて、「始める」を押す',
    '2 番目読む', 'Bureauread_page', 'Agent へ送る物前の工程の「出典つきレポート」の、最初の URL', 'あなたが押す所なし（自動で進む）',
    'Agent へ送るのは、ここに書いた物だけです。あなたの名前やアカウントは送りません。']) assert.ok(text.includes(part), part);
  assert.ok(text.indexOf('1 番目') < text.indexOf('2 番目'));
  // つなぐカードを続けて動かす「始める」は、task 126 の 3.3。ここでは出さない。
  assert.equal(page.find('a').filter((node) => page.text(node) === '始める').length, 0);
  // 1 工程のカード: 「始める」で、その道具の入力欄（カードから来た印 from 付き）。
  const one = view({ body: { id: 'pkg:web-lookup', title: 'Web で調べる', summary: '調べたい事を入れると…', give: '調べたい事', get: '出典つきの結果', shelf: 'earn', familyId: familyId(1), tool: 'lookup', steps: card().steps } });
  await one.page.flush();
  assert.deepEqual(one.page.find('a').filter((node) => one.page.text(node) === '始める').map((node) => node.props.href),
    [`/noah/ready/agent?id=${encodeURIComponent(familyId(1))}&tool=lookup&from=pkg%3Aweb-lookup`]);
  const missing = view({ status: 404, body: { error: 'カードが見つかりません。' } });
  await missing.page.flush();
  assert.ok(missing.page.text().includes('見つかりません。'));
});

void test('ホーム: 棚が誰にでも開いている時だけ、単発の一覧の上に列を出す。探している・絞っている・本人用の画面では出さない', () => {
  const modules = (open) => ({
    // 列は NoahPinHome へ渡し、置き場所は NoahPinHome が決める（2026-12-05 の main 04a80edb の取り込みから。下の 2 つの試験）。
    // ここでは、渡すかどうかだけを見る（渡された一覧の上の列を、一覧の前に描く台）。
    './noah-pin-home': { default: (props) => ({ type: 'main', props: { children: [props.packages ?? null, 'PIN HOME'] }, key: null }) },
    './noah-companion-tutorial': { default: () => null },
    './noah-shelf-open': { useNoahShelfOpen: () => open },
    // 列は、読み込みを後にする部品（next/dynamic）。ここでは、置かれた場所だけを見る。
    'next/dynamic': { default: () => () => ({ type: 'section', props: { children: 'PACKAGE ROW' }, key: null }) },
  });
  const home = (open, options = {}) => screen({ modules: modules(open), ...options }).mount('components/noah-home.tsx', { mode: options.mode ?? 'public' }).text();
  assert.equal(home(true), 'PACKAGE ROWPIN HOME', '列は単発の一覧の上');
  assert.equal(home(false), 'PIN HOME', '閉じている間は出さない（棚を読みに行かない）');
  assert.equal(home(true, { search: '?q=保育園' }), 'PIN HOME', '探している間は出さない');
  assert.equal(home(true, { search: '?collectionSource=discovered' }), 'PIN HOME', '「新しく見つかった」などで絞っている間は出さない');
  assert.equal(home(true, { mode: 'local' }), 'PIN HOME', '本人用の画面では出さない');
});

// 2026-12-05 main の取り込み（1 回目）: スマホのホームは 1 画面に 1 枚の並び（components/noah-deck.tsx。画面に固定）で、1 枚目は願いの入口（task 171）。
// 一覧の上に置いた列は、並びの下に隠れるので、スマホでは並びの 2 枚目にした（単発の Agent より上）。
// 2026-12-05 main の取り込み（2 回目。04a80edb、本人の「スマホのホームを縦長のカードの 2 列の格子に戻す」）: スマホのホームの既定は 2 列の格子になり、
// 1 枚ずつの並びは「1枚ずつ見る」（または「なにが ほしい？」）を選んだ時だけになった。今どちらで見せているかを知っているのは NoahPinHome だけなので、
// NoahHome は、一覧の上に置く列と、並びの 1 枚にする列の両方を渡し、置き場所は NoahPinHome が決める（スマホでも PC でも、渡す物は同じ）。
void test('ホーム: 列は NoahPinHome へ渡す（一覧の上に置く列と、1 枚ずつの並びの 1 枚の両方）。公開のホームの格子の印（mobileHome）もそのまま', () => {
  const seen = [];
  const modules = {
    './noah-pin-home': { default: (props) => { seen.push(props); return { type: 'main', props: { children: [props.packages ?? null, 'PIN HOME', props.packagesPage ?? null] }, key: null }; } },
    './noah-companion-tutorial': { default: () => null },
    './noah-shelf-open': { useNoahShelfOpen: () => true },
    'next/dynamic': { default: () => (props) => ({ type: 'section', props: { children: props?.deck ? 'PACKAGE ROW (DECK)' : 'PACKAGE ROW' }, key: null }) },
  };
  const home = (phone, options = {}) => screen({ modules, matchMedia: () => ({ matches: phone }), ...options }).mount('components/noah-home.tsx', { mode: 'public' }).text();
  for (const phone of [false, true]) assert.equal(home(phone), 'PACKAGE ROWPIN HOMEPACKAGE ROW (DECK)', phone ? 'スマホ' : 'PC');
  assert.ok(seen.length > 0 && seen.every((props) => props.mobileHome === true), '公開のホームは、本人の格子の印を付けたまま');
  assert.equal(home(true, { search: '?q=保育園' }), 'PIN HOME', '探している間は、どちらも渡さない');
});

// 置き場所（NoahPinHome）。2026-12-05 の 3 回目の取り込み（本人の 5a84e126「写真と動画をヘッダー直下に置き、一覧の絞り込みと初回ガチャはヘッダーから開く」）から:
// スマホの表紙の格子（公開のホームの既定）では、表紙をヘッダーの直下に置いたまま、表紙の最初のまとまりの後に、格子の 2 列分の 1 段として入れる。
// 格子は高さで段を取るので、2 列の高さがそろう所だけ: 最初の 4 枚が横長の動画で、5 枚目も横長の動画（2 列分で出す）なら 5 枚目の後、
// 5 枚目がそうでなければ 4 枚目の後。そろう所が無い時は、格子には入れない（表紙の上にも置かない）。
// PC は、2026-12-25 の決まり（docs/precedents/rulings/noah-home.md の R-noah-home-10）で、一覧の上から、一覧の中の「動く表紙の段の後」へ移した
// （一覧より上に置くのは、1 文・成果・案内のカードの 3 つだけ）。動く表紙が無い時は、先頭の 6 枚（候補）の後。それより前は「PC は一覧の上（相棒の案内の次）」だった。
// 1 枚ずつの並びでは、願いの入口（1 枚目）の次の 1 枚で、単発の Agent より上。並びの中で絞ると外す。
// 並びは、公開のホームで「1枚ずつ見る」を選んだ時と同じ並べ方を、ここでは格子の印（mobileHome）を付けずに開いて見る
// （「1枚ずつ見る」は window.scrollTo を呼ぶが、試験の台の window には無い。押した後の画面は、ブラウザーの写真で確かめる）。
void test('ホームの列の置き場所: スマホの表紙の格子は表紙の最初のまとまりの後、PC は動く表紙の段の後（一覧の上には置かない）、1 枚ずつの並びは願いの入口の次の 1 枚。並びの中で絞ると外す', async () => {
  // 横長（16:9）の動画。本番のホームの動画と同じ大きさ（576×324）。
  const wide = { url: 'https://media.test/a.mp4', poster: 'https://media.test/a.jpg', width: 576, height: 324, seconds: 6, source: 'other', sourceId: 'a', sourceUrl: 'https://media.test/a', ai: false };
  const agent = (n, video = false) => ({ id: `agent-${n}`, name: `Agent ${n}`, topic: 'work', shape: 0, summary: 'Agent purpose', host: null, external: true, provider: 'Example', savedIn: [],
    ...(video ? { homeVideo: true, pinVideo: wide } : {}) });
  const packages = { type: 'section', props: { 'data-noah-package-row': '', children: 'PACKAGE ROW' }, key: null };
  const packagesPage = { type: 'section', props: { 'data-noah-package-row': '', children: 'PACKAGE PAGE' }, key: null };
  const view = async (phone, list, props = {}) => {
    const fetch = async ({ url }) => (url === '/api/noah/combinations' ? { body: [] }
      : url === '/api/noah/profile/companion' ? { body: { ownerScope: null, available: false, companion: null } }
        : { body: { items: list, total: list.length, nextCursor: null, ownerScope: null } });
    const ui = screen({ matchMedia: () => ({ matches: phone }), IntersectionObserver: class { observe() {} disconnect() {} }, fetch });
    const home = ui.mount('components/noah-pin-home.tsx', { showFirstJobs: true, packages, packagesPage, ...props });
    await home.flush();
    return { ui, home, text: home.text() };
  };
  const at = (text, word) => text.indexOf(word);
  const slot = (home) => home.find('li').filter((node) => node.props['data-noah-package-slot'] === '');

  // スマホの表紙の格子: 横長の動画 5 枚の後（5 枚目は 2 列分）。表紙が先で、パッケージは格子の 2 列分の 1 段、その後に残りの Agent。
  const five = await view(true, [1, 2, 3, 4, 5].map((n) => agent(n, true)).concat(agent(6)), { mobileHome: true });
  assert.ok(at(five.text, 'Agent 1') >= 0 && at(five.text, 'Agent 5') < at(five.text, 'PACKAGE ROW') && at(five.text, 'PACKAGE ROW') < at(five.text, 'Agent 6'),
    `表紙 5 枚 → パッケージ → 残り: ${five.text.slice(0, 160)}`);
  assert.equal(slot(five.home).length, 1);
  assert.equal(slot(five.home)[0].props.style.gridColumn, '1 / -1', '格子の 2 列分');
  assert.ok(!five.text.includes('PACKAGE PAGE'));
  assert.ok(five.home.find('section').some((node) => node.props['data-noah-mobile-home'] === ''), '本人の表紙の格子のまま');
  // 横長の動画が 4 枚だけ（5 枚目は動画でない）: 4 枚目の後。
  const four = await view(true, [1, 2, 3, 4].map((n) => agent(n, true)).concat(agent(5), agent(6)), { mobileHome: true });
  assert.ok(at(four.text, 'Agent 4') < at(four.text, 'PACKAGE ROW') && at(four.text, 'PACKAGE ROW') < at(four.text, 'Agent 5'), `表紙 4 枚 → パッケージ: ${four.text.slice(0, 160)}`);
  // 2 列の高さがそろう所が無い（動画が無い）時: 格子にも、表紙の上にも置かない。
  const none = await view(true, [agent(1), agent(2), agent(3)], { mobileHome: true });
  assert.ok(!none.text.includes('PACKAGE ROW') && !none.text.includes('PACKAGE PAGE'), none.text.slice(0, 160));

  // 旧ホームの PC 表示: 列は、動く表紙の段の後（格子の全部の列を使う 1 段）。一覧の上には置かない（R-noah-home-10）。
  const pc = await view(false, [1, 2, 3, 4, 5].map((n) => agent(n, true)).concat(agent(6)), { mobileHome: true });
  assert.ok(at(pc.text, 'Agent 1') >= 0 && at(pc.text, 'Agent 5') < at(pc.text, 'PACKAGE ROW') && at(pc.text, 'PACKAGE ROW') < at(pc.text, 'Agent 6'), pc.text.slice(0, 160));
  assert.equal(pc.text.split('PACKAGE ROW').length, 2, '列は 1 回だけ');
  assert.equal(slot(pc.home).length, 1);
  assert.equal(slot(pc.home)[0].props.style.gridColumn, '1 / -1', '格子の全部の列');
  assert.ok(!pc.text.includes('PACKAGE PAGE'));

  // 正規の Discover ホーム: PC は、動く表紙が無い時、先頭のカード（6 枚まで。候補）の後。一覧の上には置かない。スマホでは列を重ねない。
  const discoverPc = await view(false, [agent(1), agent(2)], { mobileHome: true, view: 'discover' });
  assert.ok(at(discoverPc.text, 'Agent 1') >= 0 && at(discoverPc.text, 'Agent 2') < at(discoverPc.text, 'PACKAGE ROW'), discoverPc.text.slice(0, 160));
  assert.equal(discoverPc.text.split('PACKAGE ROW').length, 2, '列は 1 回だけ');
  assert.equal(slot(discoverPc.home).length, 1);
  const discoverMany = await view(false, [1, 2, 3, 4, 5, 6, 7, 8].map((n) => agent(n)), { mobileHome: true, view: 'discover' });
  assert.ok(at(discoverMany.text, 'Agent 6') < at(discoverMany.text, 'PACKAGE ROW') && at(discoverMany.text, 'PACKAGE ROW') < at(discoverMany.text, 'Agent 7'), discoverMany.text.slice(0, 200));
  const discoverPhone = await view(true, [agent(1), agent(2)], { mobileHome: true, view: 'discover' });
  assert.ok(!discoverPhone.text.includes('PACKAGE ROW') && !discoverPhone.text.includes('PACKAGE PAGE'), discoverPhone.text.slice(0, 160));

  // 1 枚ずつの並び: 願いの入口 → パッケージ → 単発の Agent。一覧の上にも格子にも置かない。並びの中で絞った時は出さない。
  const deck = await view(true, [agent(1)]);
  const wish = at(deck.text, 'なにが ほしい？'), row = at(deck.text, 'PACKAGE PAGE'), first = at(deck.text, 'Agent 1');
  assert.ok(wish >= 0 && row > wish && first > row, `願いの入口 → パッケージ → 単発の Agent の順: ${JSON.stringify([wish, row, first])}`);
  assert.ok(!deck.text.includes('PACKAGE ROW'), '画面に固定の並びの下に隠れる、一覧の上には置かない');
  await deck.home.click('稼ぎたい');
  assert.ok(!deck.home.text().includes('PACKAGE PAGE'), '並びの中で絞った時は出さない');
  // 読むだけの通信しかしない。例外は、ホームを開いた事を数える通信（POST /api/noah/home-signal。人を見分けない数だけ。docs/noah/spec-250-first-look.md の 5 章）。
  for (const { ui } of [five, four, none, pc, discoverPc, discoverPhone, deck]) assert.ok(ui.calls.every((call) => call.method === 'GET' || call.url === '/api/noah/home-signal'));
});

void test('ホームの列（スマホの並びの 1 枚）: 真ん中に置く印を付け、読めない・載る物が無い時は、並びから外すよう知らせる', async () => {
  const full = rowScreen({ body: shelves([card()], []) }).mount('components/noah-package-row.tsx', { deck: true, onEmpty: () => assert.fail('載る物がある時は知らせない') });
  await full.flush();
  assert.equal(full.find('article').length, 1);
  assert.equal(full.find('section')[0].props.className, 'row deckRow');
  for (const reply of [{ status: 503, body: {} }, { body: shelves([], []) }]) {
    let told = 0;
    const empty = rowScreen(reply).mount('components/noah-package-row.tsx', { deck: true, onEmpty: () => { told += 1; } });
    await empty.flush();
    assert.equal(empty.text(), '', JSON.stringify(reply));
    assert.ok(told >= 1, JSON.stringify(reply));
  }
});
