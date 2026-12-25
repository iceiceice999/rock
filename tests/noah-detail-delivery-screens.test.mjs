// 「何がどこに届くか」を、詳細のほかの画面にも出す（W-noah-detail-7・W-noah-detail-11。決まり R-noah-detail-04）。
// - ほかの 3 つの詳細（見つかった物・自分で登録した Agent・配布版）は、紹介文を「届くものの例」と呼ばない。
// - つなぐボタンがある 3 つの画面（送っていくカード・モデルを選ぶ画面・Eve の試す画面）は、押す前に「届くもの」と「受け取る場所」を出す。
// 文は、どの画面も components/noah-detail-delivery.tsx の 1 つの式と 1 つの部品から読む。画面の部品を、ブラウザなしで動かす（tests/fixtures/noah/screen.mjs）。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import * as uploadContract from '../lib/noah-agent-upload.ts';
import * as trainingPlugin from '../lib/noah-training-plugin.ts';
import { NOAH_CLOUD_PROFILES } from '../lib/noah-cloud-contract.ts';
import { NOAH_LOCALES, noahTranslate } from '../lib/noah-i18n.ts';
import { noahDetailGuide } from '../lib/noah-detail-guide.ts';
import { screen } from './fixtures/noah/screen.mjs';
import { MARKET_MODULES, marketDetail } from './fixtures/noah/market-detail.mjs';

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const OWNER = `owner-v1:${'a'.repeat(64)}`;
const SUMMARY = 'Looks up train timetables and returns the next departures.';
const PIN = { title: '次の電車', give: '駅の名前', get: '次の電車の時刻', scene: 'sort' };
const quiet = { default: () => null };
const TEMPLATE_MODULES = { './noah-agent-feedback': quiet, './noah-art-motion': { useArtEntrance: () => undefined, NoahPinMotion: () => null } };

/** 画面の中の「届くもの」「受け取る場所」の箱。what・where は、その行の文（見出しと中身をつないだ文）。 */
function delivery(page) {
  const boxes = page.nodes().filter((node) => node.props['data-noah-delivery'] !== undefined);
  const [box] = boxes;
  const row = (key) => box && page.nodes(box).find((node) => node.props[key] !== undefined);
  return { count: boxes.length, box, what: box ? page.text(row('data-noah-delivery-what')) : null, where: box ? page.text(row('data-noah-delivery-where')) : null,
    kind: row('data-noah-delivery-what')?.props['data-noah-delivery-what'], destination: box?.props['data-noah-delivery'] };
}
/** 箱が、その押す所より前（上）にあるか。 */
const before = (page, box, target) => { const all = page.nodes(); return all.indexOf(box) >= 0 && all.indexOf(target) > all.indexOf(box); };

// ── ほかの 3 つの詳細（W-noah-detail-11） ───────────────────────────────────

const projectCard = (extra = {}) => ({ id: `project-${'c'.repeat(64)}`, feedbackId: `project-${'c'.repeat(64)}`, name: 'Train Agent', summary: SUMMARY, provider: 'maker',
  host: 'github.com', href: 'https://github.com/maker/train-agent', external: true, savedIn: [], sources: [], topic: 'work', ...extra });
function project(card, connection, locale) {
  const ui = screen({ locale, modules: { ...TEMPLATE_MODULES, './noah-ready-detail': quiet, './noah-training-plugin': quiet, './noah-cloud-agent': quiet,
    './noah-provider-runner': quiet, './noah-registration-status': quiet, './noah-project-shortcuts': { NoahProjectShortcut: () => null } } });
  return ui.mount('components/noah-project-detail.tsx', { id: card.id, initialDetail: { card, connection } });
}

void test('W-11: a found Agent with only an introduction says the example is not known yet; neither the introduction nor the cloud profile text is called an example', () => {
  const profile = NOAH_CLOUD_PROFILES.hermes.description;
  for (const connection of [{ kind: 'cloud', profile: 'hermes', providerFamilyId: null }, { kind: 'space', repository: 'maker/train-agent' }]) {
    const shown = delivery(project(projectCard(), connection));
    assert.equal(shown.count, 1, connection.kind);
    assert.equal(shown.what, '届くものまだ分からない', connection.kind);
    assert.equal(shown.kind, 'unknown');
    assert.equal(shown.destination, connection.kind === 'space' ? 'provider' : 'work');
    for (const text of [SUMMARY, profile]) assert.ok(!shown.what.includes(text), `${connection.kind}: ${text}`);
  }
  // 日本語の 1 行（紹介文の訳）も、例にしない。
  const translated = delivery(project(projectCard({ summaryJa: '駅を入れると、次の電車が分かります。' }), { kind: 'cloud', profile: 'hermes', providerFamilyId: null }));
  assert.equal(translated.what, '届くものまだ分からない');
});

void test('W-11: a found Agent with a reviewed pin shows what the pin says comes back, as an example', () => {
  const shown = delivery(project(projectCard({ pin: PIN }), { kind: 'cloud', profile: 'hermes', providerFamilyId: null }));
  assert.equal(shown.what, `届くものの例${PIN.get}`);
  assert.equal(shown.kind, 'example');
  assert.match(shown.where, /^受け取る場所この画面とホームの成果のタイムライン$/u);
  // つなぐ所が無い掲載（配布元で使う物）には、今までどおり箱を出さない。
  assert.equal(delivery(project(projectCard({ pin: PIN }), { kind: 'setup', importHref: null })).count, 0);
});

const manifest = (extra = {}) => ({ schema: 'noah-agent/1', id: 'my-agent', version: '1.0.0', name: '自分の Agent', summary: 'この Agent は、議事録をまとめます。', author: 'me', license: 'MIT',
  sourceUrl: null, adapter: 'mcp_http', endpointUrl: 'https://agent.example.com/mcp', permissions: [], priceNote: '無料', ...extra });
async function ownAgent(agentManifest) {
  const id = '00000000-0000-4000-8000-000000000050';
  const ui = screen({ modules: { ...TEMPLATE_MODULES, '@/lib/noah-agent-upload': uploadContract, '@/lib/noah-training-plugin': trainingPlugin, '@/lib/noah-local-connection': { NOAH_TEST_MANIFEST_SHA256: 'test-only' },
    './noah-agent-catalog': { adapterLabels: { mcp_http: 'MCP', web: 'Web', local_app: 'Mac', source: 'コード' } }, './noah-agent-upload-form': { permissionLabels: {} },
    './noah-local-connection': quiet, './noah-launch': quiet, './noah-engineering-mcp-trial': quiet, './noah-managed-installation': quiet, './noah-invites': { NoahInviteManager: () => null }, './noah-provider-runner': quiet },
    fetch: async ({ url }) => url === `/api/noah/agents/${id}` ? { body: { agent: { id, manifest: agentManifest, manifestSha256: 'd'.repeat(64), uploadState: 'ready', source: null, original: null, processing: null }, ownerScope: OWNER } } : { status: 404 } });
  const page = ui.mount('components/noah-agent-detail.tsx', { id });
  await page.flush();
  return page;
}

void test('W-11: an Agent the owner registered never shows its introduction as an example; the place is still shown', async () => {
  for (const [adapter, destination, where] of [['mcp_http', 'device', '実行先の画面'], ['web', 'provider', '提供元の利用画面'], ['local_app', 'mac', '実行したMacの中']]) {
    const agentManifest = manifest({ adapter });
    const page = await ownAgent(agentManifest);
    const shown = delivery(page);
    assert.equal(shown.count, 1, adapter);
    assert.equal(shown.what, '届くものまだ分からない', adapter);
    assert.equal(shown.destination, destination);
    assert.equal(shown.where, `受け取る場所${where}`, adapter);
    assert.ok(!page.text(shown.box).includes(agentManifest.summary), adapter);
    // 紹介文そのものは、今までどおり「詳細」に出る（消していない）。
    assert.ok(page.text().includes(agentManifest.summary), adapter);
  }
});

const releaseManifest = (io, extra = {}) => ({ id: 'tool.meeting', version: '1.2.0', name: '議事録の道具', summary: '会議の音声から、議事録を作ります。', developer: { id: 'dev', displayName: '作り手', supportUrl: null },
  source: { kind: 'upload', url: null, license: 'MIT' }, pricing: { model: 'free', note: '無料' }, ...(io === undefined ? {} : { io }), ...extra });
async function release(io, locale) {
  const digest = 'e'.repeat(64);
  const ui = screen({ locale, modules: { ...TEMPLATE_MODULES, './noah-release-downloads': quiet },
    fetch: async ({ url }) => url.startsWith('/api/noah/releases?') ? { body: { release: { id: 'release-1', packageKey: 'tool.meeting', manifestSha256: digest, manifest: releaseManifest(io) } } } : { status: 404 } });
  const page = ui.mount('components/noah-release-detail.tsx', { digest });
  await page.flush();
  return page;
}

void test('W-11: a purchased release shows only the fields its definition says it returns (required first, four at most), and never its introduction', async () => {
  const outputSchema = { type: 'object', required: ['minutes'], properties: { note: { type: 'string' }, minutes: { type: 'string' }, items: { type: 'array' }, count: { type: 'integer' }, ok: { type: 'boolean' }, extra: {} } };
  const page = await release({ inputSchema: { type: 'object', properties: { audio: { type: 'string' } } }, outputSchema });
  const shown = delivery(page);
  assert.equal(shown.count, 1);
  assert.equal(shown.kind, 'fields');
  assert.equal(shown.what, '返る項目minutes（文字） · note（文字・任意） · items（一覧・任意） · count（数・任意）');
  assert.equal(shown.where, '受け取る場所実行したMacの中');
  assert.ok(!page.text(shown.box).includes('会議の音声から'));
  // 入力の項目（audio）を、返る項目にしない。
  assert.ok(!shown.what.includes('audio'));
  const english = delivery(await release({ inputSchema: {}, outputSchema }, 'en'));
  assert.equal(english.what, 'Returned fieldsminutes (text) · note (text, optional) · items (list, optional) · count (number, optional)');
});

void test('W-11: a release whose definition declares no readable fields says it is not known yet (it never invents a field)', async () => {
  const empty = [
    { inputSchema: {}, outputSchema: { type: 'object', additionalProperties: true, properties: {} } },
    { inputSchema: {}, outputSchema: {} },
    { inputSchema: {}, outputSchema: { type: 'array', items: { type: 'string' } } },
    { inputSchema: {}, outputSchema: { properties: ['minutes'] } },
    { inputSchema: {}, outputSchema: null },
    { inputSchema: {} },
    undefined,
  ];
  for (const io of empty) {
    const shown = delivery(await release(io));
    assert.equal(shown.what, '届くものまだ分からない', JSON.stringify(io));
    assert.equal(shown.kind, 'unknown');
    assert.equal(shown.where, '受け取る場所実行したMacの中');
  }
});

/** 元の文から、`delivery={ … }` の中身（かっこの対が閉じる所まで）を全部取り出す。 */
function deliveryProps(source) {
  const found = [];
  for (let at = source.indexOf('delivery={'); at >= 0; at = source.indexOf('delivery={', at + 1)) {
    let depth = 0, end = at + 'delivery='.length;
    do { depth += source[end] === '{' ? 1 : source[end] === '}' ? -1 : 0; end++; } while (depth > 0 && end < source.length);
    found.push(source.slice(at, end));
  }
  return found;
}

void test('W-11: no detail passes an introduction or a description to the delivery line', () => {
  // 例に渡してよいのは、返る物だけ。紹介文（summary・lead）と説明（description・note）を、例に入れる書き方が戻らない事を、元の文で見張る。
  for (const file of ['components/noah-project-detail.tsx', 'components/noah-agent-detail.tsx', 'components/noah-release-detail.tsx', 'components/noah-ready-detail.tsx',
    'components/noah-external-tool-detail.tsx', 'components/noah-personal-agents.tsx']) {
    const props = deliveryProps(read(file));
    assert.ok(props.length > 0, file);
    for (const body of props) for (const [line] of body.matchAll(/example:[^\n]*/gu)) assert.doesNotMatch(line, /summary|description|\blead\b|\bnote\b/iu, `${file}: ${line}`);
  }
  // 1 つの式も、紹介文と道具の説明を読まない。
  const shared = read('components/noah-detail-delivery.tsx');
  const formula = shared.slice(shared.indexOf('export function noahAgentDelivery'), shared.indexOf('export default function NoahDetailDelivery'));
  assert.ok(formula.length > 200);
  assert.doesNotMatch(formula, /summary|\.note\b|plainJa|noteJa|description/u);
  // 部品は 1 つ（2 つ目を作らない）。つなぐボタンがある画面は、その部品と、同じ式を使う。
  assert.equal(shared.split('data-noah-delivery=').length - 1, 1);
  for (const file of ['components/noah-swipe-card.tsx', 'components/noah-timeline-models.tsx', 'components/noah-engineering-mcp-trial.tsx']) {
    assert.match(read(file), /<NoahDetailDelivery /u, `${file} は、詳細と同じ部品を使う`);
    assert.match(read(file), /noahAgentDelivery\(/u, `${file} は、詳細と同じ式から読む`);
  }
  assert.match(read('components/noah-ready-detail.tsx'), /noahAgentDelivery\(/u);
});

// ── つなぐボタンがある 3 つの画面（W-noah-detail-7） ─────────────────────────

const swipeCard = (extra = {}) => ({ id: 'io.example/market-agent', name: 'Market Agent', summary: SUMMARY, provider: 'io.example', host: 'agent.example.com', users: 3, oneTap: true,
  topic: 'work', shape: 0, savedIn: [], ...extra });
const PLAN = { agentId: 'io.example/market-agent', ownerScope: OWNER, badge: 'one_click', cost: { taps: 0, typed: 0 }, place: 'provider', price: { model: 'free' }, sendsTo: { host: 'agent.example.com' }, planSha256: 'b'.repeat(64) };
function swipe(card, { ownerScope = OWNER, locale, fill = false } = {}) {
  const ui = screen({ locale, modules: { ...MARKET_MODULES, './noah-agent-pin': { NoahAgentPinFace: () => null }, './noah-character': { NoahCardPersona: () => null } }, fetch: async ({ url, method }) => {
    if (url.startsWith('/api/noah/connect-plan?')) return { body: PLAN };
    if (url === '/api/noah/connect' && method === 'POST') return { body: { id: 'conn-1', state: 'connected', revision: 1, placeLabel: '相手のサーバー' } };
    return { status: 404, body: { error: '見つかりません。' } };
  } });
  const page = ui.mount('components/noah-swipe-card.tsx', { card, href: '/noah/ready/agent?id=io.example%2Fmarket-agent', ownerScope, onNext() {}, fill });
  return { ui, page };
}

void test('W-7: the swipe card shows what arrives and where, one line each, before the connect button; it reads nothing extra to do so', async () => {
  for (const fill of [false, true]) {
    const { ui, page } = swipe(swipeCard({ pin: PIN }), { fill });
    const shown = delivery(page);
    assert.equal(shown.count, 1);
    assert.equal(shown.what, `届くものの例${PIN.get}`);
    assert.equal(shown.where, '受け取る場所Noahホームの成果のタイムライン');
    const [connect] = page.find('button', '接続');
    assert.ok(connect && before(page, shown.box, connect), '押す前に読める');
    // 狭いカード: 1 行ずつ。押す所（リンク）は置かない。
    assert.match(String(shown.box.props.className), /deliveryCompact/u);
    assert.equal(page.nodes(shown.box).filter((node) => node.type === 'a' || node.type === 'button').length, 0);
    assert.equal(page.nodes(shown.box).filter((node) => node.type === 'dt').length, 2);
    // カード 1 枚につき、読みに行く通信を増やさない（千人が並びを送っても、読む回数は増えない）。
    assert.equal(ui.calls.length, 0);
    // つないだ後は、押す前の案内を出さない（「接続済み · 使う」だけ）。
    await page.press(connect);
    await page.flush();
    assert.equal(ui.calls.filter((call) => call.method === 'POST' && call.url === '/api/noah/connect').length, 1);
    assert.equal(delivery(page).count, 0);
    assert.equal(page.find('a', '接続済み · 使う').length, 1);
  }
});

void test('W-7: on the swipe card an introduction is never the example, an unconfirmed card says the place is not known yet, and a guided Agent reads the same example as its detail', () => {
  const plain = delivery(swipe(swipeCard({ summaryJa: '駅を入れると、次の電車が分かります。' })).page);
  assert.equal(plain.what, '届くものまだ分からない');
  assert.equal(plain.where, '受け取る場所Noahホームの成果のタイムライン');
  // Noah の中でつなげるかを、まだ確かめていないカード（外で見つかった物・売り場の物・サインインしていない人）。
  for (const card of [swipeCard({ host: null, external: true, sources: [] }), swipeCard({ external: true }), swipeCard({ marketplace: { kind: 'package', key: 'tool.meeting', label: '配布版' } })]) {
    const { page } = swipe({ ...card, pin: PIN });
    const shown = delivery(page);
    assert.equal(shown.what, `届くものの例${PIN.get}`);
    assert.equal(shown.where, '受け取る場所まだ分からない');
    assert.equal(shown.destination, 'unknown');
    const [confirm] = page.find('button', '接続を確認');
    assert.ok(confirm && before(page, shown.box, confirm));
  }
  // サインインしていない人にも、押す前に出す。
  const visitor = swipe(swipeCard({ pin: PIN }), { ownerScope: null });
  assert.equal(delivery(visitor.page).what, `届くものの例${PIN.get}`);
  assert.ok(before(visitor.page, delivery(visitor.page).box, visitor.page.find('button', '接続')[0]));
  // 用途の例を持つ Agent は、詳細と同じ返答の例。
  const guided = 'mcp-registry:ai.callmcp/server';
  const expected = noahDetailGuide(guided, 'ja').examples[0].output.trim().slice(0, 220);
  assert.equal(delivery(swipe(swipeCard({ id: guided, pin: PIN })).page).what, `届くものの例${expected}`);
});

void test('W-7: the narrow form never puts a link in the two lines, wherever the result arrives', () => {
  const info = { destination: 'work', example: PIN.get, connect: true };
  for (const here of [true, false]) {
    const narrow = screen().mount('components/noah-detail-delivery.tsx', { info, compact: true, here });
    assert.equal(narrow.nodes().filter((node) => node.type === 'a' || node.type === 'button').length, 0, String(here));
    assert.equal(narrow.find('dt').length, 2);
    assert.match(narrow.text(), here ? /受け取る場所この画面とホームの成果のタイムライン$/u : /受け取る場所Noahホームの成果のタイムライン$/u);
    // 広い形は、今までどおり、成果のタイムラインへのリンクを 1 つ置く。
    const wide = screen().mount('components/noah-detail-delivery.tsx', { info, here });
    assert.deepEqual(wide.find('a').map((node) => node.props.href), ['/noah#noah-results'], String(here));
  }
});

void test('W-7: English and Arabic swipe cards leave no Japanese in the two lines', () => {
  for (const locale of ['en', 'ar']) {
    const shown = delivery(swipe(swipeCard(), { locale }).page);
    assert.doesNotMatch(`${shown.what}${shown.where}`, /[\u3040-\u30ff\u4e00-\u9fff]/u, locale);
  }
  for (const text of ['届くもの', '届くものの例', '返る項目', '受け取る場所', 'まだ分からない', 'Noahホームの成果のタイムライン'])
    assert.equal(new Set(NOAH_LOCALES.map((locale) => noahTranslate(locale, text))).size, NOAH_LOCALES.length, text);
});

const VISIT_KEY = 'noah.eve.timeline-model';
const withTool = (flow) => ({ explanation: { consumes: [], produces: [], steps: [{ id: 'tool:0', kind: 'auto', after: [], label: 'lookup', note: 'Provider note about the tool.', ...(flow ? { flow } : {}) }] } });
async function models(detail, { fail = false } = {}) {
  const token = ['tok', '12345678'].join('-');
  // 訪問の期限は、本物の時計で見る（lib/eve-model-source.ts は台の時計を使わない）。
  const visit = { token, owner: OWNER, chat: 'chat-12345678', expires: Date.now() + 600_000, available: [{ id: 'model-a', label: 'Model A' }] };
  const ui = screen({ storage: { [VISIT_KEY]: JSON.stringify(visit) }, modules: MARKET_MODULES, fetch: async ({ url, method }) => {
    if (url === '/api/noah/connect' && method === 'GET') return { body: { ownerScope: OWNER, connections: [] } };
    if (url.startsWith('/api/noah/intake?')) return fail ? { status: 503, body: { error: 'x' } } : { body: detail };
    if (url.startsWith('/api/noah/connect-plan?')) return { body: { planSha256: 'b'.repeat(64) } };
    if (url === '/api/noah/connect' && method === 'POST') return { body: { id: 'conn-1', state: 'connected', revision: 1, placeLabel: '相手のサーバー' } };
    return { status: 404, body: { error: '見つかりません。' } };
  } });
  const page = ui.mount('components/noah-timeline-models.tsx', { token, card: swipeCard(), onClose() {} });
  await page.flush();
  return { ui, page };
}

void test('W-7: the model picker shows what arrives and where for the candidate before its connect button, from the same reply as the detail', async () => {
  const cases = [
    [marketDetail(true, { ownerScope: OWNER, pin: PIN }), `届くものの例${PIN.get}`, '受け取る場所Noahホームの成果のタイムライン'],
    [marketDetail(true, { ownerScope: OWNER, ...withTool({ inputs: ['station'], outputs: ['departures（一覧）'] }) }), '返る項目departures（一覧）', '受け取る場所Noahホームの成果のタイムライン'],
    [marketDetail(true, { ownerScope: OWNER, ...withTool() }), '届くものまだ分からない', '受け取る場所Noahホームの成果のタイムライン'],
    [{ ...marketDetail(true, { ownerScope: OWNER, pin: PIN }), connect: { ...marketDetail(true).connect, badge: 'blocked' } }, `届くものの例${PIN.get}`, '受け取る場所Noah の中では受け取れない'],
  ];
  for (const [detail, what, where] of cases) {
    const { page } = await models(detail);
    const shown = delivery(page);
    assert.equal(shown.count, 1, what);
    assert.equal(shown.what, what);
    assert.equal(shown.where, where);
    for (const text of [SUMMARY, 'Provider note']) assert.ok(!page.text(shown.box).includes(text), text);
    const [connect] = page.find('button', '接続');
    assert.ok(connect && before(page, shown.box, connect), '押す前に読める');
  }
});

void test('W-7: the model picker shows no connect button without the two lines, and no lines when there is nothing to connect', async () => {
  // 詳細が読めない時は、つなぐボタンも出ない（押す前に読めない状態を作らない）。
  const failed = await models(null, { fail: true });
  assert.equal(delivery(failed.page).count, 0);
  assert.equal(failed.page.find('button', '接続').length, 0);
  assert.match(failed.page.text(), /接続先を確認できません。別の候補を選んでください。/u);
  // もうつながっている候補は、「この接続を使う」だけ。
  const connected = await models(marketDetail(true, { ownerScope: OWNER, pin: PIN, connection: { id: 'conn-1', state: 'connected', revision: 1, error: null } }));
  assert.equal(delivery(connected.page).count, 0);
  assert.equal(connected.page.find('button', 'この接続を使う').length, 1);
  // 載せていない物は、つなげない。箱も出さない。
  const unlisted = await models(marketDetail(false, { ownerScope: OWNER, pin: PIN }));
  assert.equal(delivery(unlisted.page).count, 0);
  assert.equal(unlisted.page.find('button', '接続').length, 0);
});

const MATCH = { id: 'io.example/market-agent', name: 'Market Agent', connection: null };
async function trial(detailReply, { locale, match = MATCH } = {}) {
  const ui = screen({ locale, modules: { ...MARKET_MODULES, './noah-ask': quiet, './noah-work-list': quiet }, fetch: async ({ url, method }) => {
    if (url.startsWith('/api/noah/intake?engineeringAgent=')) return { body: { ownerScope: OWNER, match } };
    if (url.startsWith('/api/noah/intake?id=')) { if (detailReply instanceof Error) throw detailReply; return detailReply; }
    if (url.startsWith('/api/noah/connect-plan?')) return { body: { planSha256: 'b'.repeat(64) } };
    if (url === '/api/noah/connect' && method === 'POST') return { body: { id: 'conn-1', state: 'connected', revision: 1, placeLabel: '相手のサーバー' } };
    return { status: 404, body: { error: '見つかりません。' } };
  } });
  const page = ui.mount('components/noah-engineering-mcp-trial.tsx', { id: '00000000-0000-4000-8000-000000000050', ownerScope: OWNER });
  await page.flush();
  return { ui, page };
}

void test('W-7: the Eve trial screen shows what arrives and where before its connect button, read from the same reply as the detail', async () => {
  const cases = [
    [{ body: marketDetail(true, { ownerScope: OWNER, pin: PIN }) }, `届くものの例${PIN.get}`],
    [{ body: marketDetail(true, { ownerScope: OWNER, ...withTool({ inputs: [], outputs: ['result（文字）', 'count（数）'] }) }) }, '返る項目result（文字） · count（数）'],
    [{ body: marketDetail(true, { ownerScope: OWNER }) }, '届くものまだ分からない'],
  ];
  for (const [reply, what] of cases) {
    const { ui, page } = await trial(reply);
    const shown = delivery(page);
    assert.equal(shown.count, 1, what);
    assert.equal(shown.what, what);
    // 成果は、この画面の下の一覧と、ホームのタイムラインに届く。
    assert.equal(shown.where, '受け取る場所この画面とホームの成果のタイムライン');
    assert.ok(!page.text(shown.box).includes(SUMMARY));
    const [connect] = page.find('button', '接続');
    assert.ok(connect && before(page, shown.box, connect), '押す前に読める');
    // 読むのは、試す所の確かめ 1 回と、詳細の返事 1 回だけ（どちらも GET）。
    assert.deepEqual(ui.calls.map((call) => [call.method, call.url.split('=')[0]]), [['GET', '/api/noah/intake?engineeringAgent'], ['GET', '/api/noah/intake?id']]);
    await page.press(connect);
    await page.flush();
    assert.equal(ui.calls.filter((call) => call.method === 'POST' && call.url === '/api/noah/connect').length, 1);
    assert.equal(delivery(page).count, 0, 'つないだ後は、押す前の案内を出さない');
  }
});

void test('W-7: for someone already connected the trial screen does not read the detail, because it shows no lines before connecting', async () => {
  const connection = { id: 'conn-1', state: 'connected', revision: 1, error: null };
  const { ui, page } = await trial({ body: marketDetail(true, { ownerScope: OWNER, pin: PIN }) }, { match: { ...MATCH, connection } });
  assert.deepEqual(ui.calls.map((call) => [call.method, call.url.split('=')[0]]), [['GET', '/api/noah/intake?engineeringAgent']]);
  assert.equal(delivery(page).count, 0);
  assert.match(page.text(), /道具に入力して試す/u);
  assert.equal(page.find('button', '接続').length, 0);
  // つながっていない状態（準備中・失敗・切った後）では、今までどおり読んで、押す前に出す。
  for (const state of ['probing', 'failed', 'disconnected']) {
    const other = await trial({ body: marketDetail(true, { ownerScope: OWNER, pin: PIN }) }, { match: { ...MATCH, connection: { ...connection, state } } });
    assert.equal(other.ui.calls.filter((call) => call.url.startsWith('/api/noah/intake?id=')).length, 1, state);
    assert.equal(delivery(other.page).what, `届くものの例${PIN.get}`, state);
  }
});

void test('W-7: when the detail cannot be read, the trial screen says it is not known yet and connecting still works', async () => {
  for (const reply of [{ status: 503, body: { error: 'x' } }, { status: 404, body: { error: 'x' } }, { body: { id: 'another/agent', pin: PIN } }, { body: null }, new Error('offline')]) {
    const { ui, page } = await trial(reply);
    const shown = delivery(page);
    assert.equal(shown.count, 1);
    assert.equal(shown.what, '届くものまだ分からない');
    assert.equal(shown.where, '受け取る場所この画面とホームの成果のタイムライン');
    assert.doesNotMatch(page.text(), /確認できませんでした|確認し直す/u, '詳細が読めなくても、試す所は開く');
    const [connect] = page.find('button', '接続');
    assert.ok(connect && !connect.props.disabled && before(page, shown.box, connect));
    await page.press(connect);
    await page.flush();
    assert.equal(ui.calls.filter((call) => call.method === 'POST' && call.url === '/api/noah/connect').length, 1);
  }
  const english = await trial({ body: marketDetail(true, { ownerScope: OWNER }) }, { locale: 'en' });
  assert.doesNotMatch(`${delivery(english.page).what}${delivery(english.page).where}`, /[\u3040-\u30ff\u4e00-\u9fff]/u);
});
