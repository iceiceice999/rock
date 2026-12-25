// 掲載中の Agent の詳細の、並び・一番下のつなぐボタン・質の言葉（W-noah-detail-9・W-noah-detail-10。決まり R-noah-detail-08・09・11・13）。
// - 節の順は R-09 のとおり。一番下に、一番上の箱と同じ接続のボタンがある。どちらを押しても 2 つの表示は同じで、同時に押しても、つなぐ操作は 1 回分。
// - 「相場とニュース」を開いた中身は、チャートとニュース 3 行までと、リンク 1 つ。
// - 数の隣の質の言葉は、Noah が確かめた記録（握手の表の段）だけ。記録が無い Agent では 0。点数は作らない。
// 画面の部品を、ブラウザなしで動かす（tests/fixtures/noah/screen.mjs）。見え方（幅・押す所の大きさ）は、ブラウザで確かめる。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { NOAH_GLANCE_COMMENT_MAX, NOAH_GLANCE_NEWS_MAX } from '../lib/noah-detail-top.ts';
import { NOAH_LOCALES, noahTranslate } from '../lib/noah-i18n.ts';
import { screen } from './fixtures/noah/screen.mjs';
import { MARKET_MODULES, marketDetail } from './fixtures/noah/market-detail.mjs';

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const DETAIL = 'components/noah-ready-detail.tsx';
const NOW = Date.UTC(2026, 11, 25, 3);
const OWNER = `owner-v1:${'a'.repeat(64)}`;
const SAMPLES = ['a', 'b', 'c', 'd'];
const FEEDBACK = `project-${'a'.repeat(64)}`;
const PIN = { title: 'Market Agent', give: '駅の名前', get: '次の電車', scene: 'sort' };
const CONNECTED = { id: 'conn-1', state: 'connected', revision: 1, placeLabel: '相手のサーバー' };
const trade = (n) => ({ side: n % 2 ? 'yes' : 'no', quantity: n + 1, costMilli: 1000, placedAt: Date.UTC(2026, 11, 20, n) });
const market = (activity = [trade(1)]) => ({ ownerScope: null, canTrade: false, availableMilli: null, related: [], markets: [{ month: '2027-01', closesAt: Date.UTC(2026, 11, 31, 15), resolvesAt: Date.UTC(2027, 0, 31, 15),
  outcome: null, open: true, yes: 10, no: 0, revision: 1, heldYes: 0, heldNo: 0, threshold: 20, opensAt: Date.UTC(2026, 11, 1), orders: 1, volumeMilli: 5000,
  history: [{ t: Date.UTC(2026, 11, 1), p: 0.5 }, { t: Date.UTC(2026, 11, 20), p: 0.52 }], holders: { yes: [10], no: [] }, activity }] });
const feedback = (content = '時刻表がすぐ出て、乗り換えが楽になりました。') => ({ agentName: 'Market Agent', summary: { agentId: FEEDBACK, ownerScope: null, users: 3, crowns: 0, comments: 4, crowned: false, revision: 1 },
  comments: [{ id: 'c1', content, author: 'ミナ', createdAt: Date.UTC(2026, 11, 24, 12), parentId: null, parentAuthor: null, parentContent: null, mine: false, deleted: false }], cursor: null, authenticated: false, canComment: false });

/** 詳細を開く。connect は、つなぐ要求（POST /api/noah/connect）への返事（関数なら、その場で作る）。 */
function open(detail, { props = {}, locale, connect = { body: CONNECTED }, marketReply = market(), feedbackReply = feedback(), storage, extra = () => null } = {}) {
  // 頼む所の中身（道具の一覧）と仕事の一覧は、ここでは見ない（別の試験が見る）。置き場所だけを見るので、中身は空にする。
  const ui = screen({ modules: { ...MARKET_MODULES, './noah-ask': { default: () => null }, './noah-work-list': { default: () => null } }, now: NOW, locale, storage, fetch: async (request) => {
    const { url, method } = request;
    const other = extra(request);
    if (other) return other;
    if (url.startsWith('/api/noah/intake?')) return { body: detail };
    if (url.startsWith('/api/noah/point-market')) return { body: marketReply };
    if (url.startsWith('/api/noah/discover/project?')) return { body: { card: { feedbackId: FEEDBACK } } };
    if (url.startsWith('/api/noah/feedback?')) return feedbackReply ? { body: feedbackReply } : { status: 503, body: { error: 'x' } };
    if (url.startsWith('/api/noah/connect-plan?')) return { body: { planSha256: 'b'.repeat(64) } };
    if (url === '/api/noah/connect' && method === 'POST') return typeof connect === 'function' ? connect(request) : connect;
    return { status: 404, body: { error: '見つかりません。' } };
  } });
  const page = ui.mount(DETAIL, { id: detail.id, initialDetail: detail, ...props });
  return { ui, page };
}
const listed = (extra = {}) => marketDetail(true, { ownerScope: OWNER, pin: PIN, ...extra });
const topBox = (page) => page.nodes().find((node) => node.props['data-noah-detail-top']);
const endBox = (page) => page.nodes().find((node) => node.props['data-noah-detail-end'] !== undefined);
const hasClass = (node, name) => String(node.props.className ?? '').split(' ').includes(name);
const actionOf = (page, box) => page.nodes(box).find((node) => hasClass(node, 'action'));
/** その箱の操作の所に出ている、押す所（字と、押せるか）と、文（理由・知らせ・Pass の行）。上と下で、同じになる。 */
function shown(page, box) {
  const action = actionOf(page, box);
  // 全画面の「接続しています…」は、1 つ目のボタンだけが出す（頁に 1 つ）。その中身は、比べる物に入れない。
  const waiting = page.nodes(action).filter((node) => node.props['data-noah-connection-loading']).flatMap((node) => page.nodes(node));
  const inside = page.nodes(action).filter((node) => !waiting.includes(node));
  // つなぐ前の字は、場所で違う（一番上は「接続」。見本 c は「開ける」。一番下は「つなぐ」）。押した時の動きは同じなので、比べる時は 1 つの印にそろえる。
  const word = (text) => (IDLE_WORDS.includes(text) ? IDLE : text);
  return { controls: inside.filter((node) => node.type === 'button' || node.type === 'a').map((node) => `${word(page.text(node))}${node.props.disabled ? '（押せない）' : ''}`),
    texts: inside.filter((node) => ['p', 'output', 'legend'].includes(node.type)).map((node) => page.text(node)) };
}
const IDLE = '〈つなぐ前のボタン〉', IDLE_WORDS = ['接続', '開ける', 'つなぐ', 'Connect', 'Open', 'اتصال', 'ربط', 'افتح'];
/** つなぐ前の字。一番上は見本で決まる。一番下は、いつも「つなぐ」。 */
const topLabel = (top) => (top === 'c' ? '開ける' : '接続'), END_LABEL = 'つなぐ';
const same = (page, label) => assert.deepEqual(shown(page, endBox(page)), shown(page, topBox(page)), label);
/** つなぐ・やり直す・切る・読み直すの要求（計画の読み取りを含む）。 */
const sent = (ui, from = 0) => ui.calls.slice(from).map((call) => [call.method, call.url.split('?')[0]])
  .filter(([, path]) => path === '/api/noah/connect-plan' || /^\/api\/noah\/connect(?:\/[^/]+)?$/u.test(path)).map(([method, path]) => `${method} ${path}`);
const connectButton = (page, box, label) => page.nodes(actionOf(page, box)).find((node) => node.type === 'button' && page.text(node) === (label ?? (box === endBox(page) ? END_LABEL : '接続')));
const settle = () => new Promise((resolve) => setImmediate(resolve));

// ── 並び（R-noah-detail-09） ─────────────────────────────────────────────

void test('R-09: the listed detail runs top box, usage, description, request, flow and tools (with the data button), comments, market and news, listing information, connect button', async () => {
  const detail = listed({ connection: { id: 'conn-1', state: 'connected', revision: 1, error: null }, dataExport: true,
    explanation: { consumes: [], produces: [], steps: [{ id: 'tool:0', kind: 'auto', after: [], label: 'lookup', flow: { inputs: ['station'], outputs: ['departures（一覧）'] } }] } });
  for (const top of [undefined, ...SAMPLES]) {
    const { page } = open(detail, { props: top ? { top } : {} });
    await page.flush();
    const nodes = page.nodes();
    const find = (name, match) => { const node = nodes.find(match); assert.ok(node, `${top}: ${name}`); return [name, nodes.indexOf(node)]; };
    const order = [
      find('一番上の箱', (node) => node.props['data-noah-detail-top']),
      find('何がどこに届くか', (node) => node.props['data-noah-delivery'] !== undefined),
      find('使い方', (node) => node.type === 'h2' && page.text(node) === 'こんな用途に使えます'),
      find('説明', (node) => node.type === 'section' && node.props['aria-label'] === '詳細'),
      find('頼む所', (node) => node.props.id === 'noah-agent-request'),
      find('操作の流れと道具', (node) => node.type === 'details' && node.props.id === 'noah-detail-more'),
      find('データを取るボタン', (node) => node.props['data-noah-detail-export'] !== undefined),
      find('口コミ', (node) => node.props.id === 'noah-detail-feedback'),
      find('相場とニュース', (node) => node.props['data-noah-market-glance'] !== undefined),
      find('掲載の情報', (node) => node.type === 'h2' && page.text(node) === '安全のために'),
      find('つなぐボタン', (node) => node.props['data-noah-detail-end'] !== undefined),
    ];
    assert.deepEqual(order.map(([name]) => name), [...order].sort((a, b) => a[1] - b[1]).map(([name]) => name), String(top));
    // 何がどこに届くかは、一番上の箱の中。担当のキャラクターの行は、説明の節の中。つなぐボタンは、頁の最後の節。
    const box = topBox(page), inBox = new Set(page.nodes(box));
    assert.ok(inBox.has(nodes[order[1][1]]), String(top));
    assert.equal(nodes.indexOf(endBox(page)) + page.nodes(endBox(page)).length, nodes.length, `${top}: 一番下`);
    assert.equal(page.text(nodes[order[5][1]]).startsWith('操作の流れと道具'), true);
  }
});

void test('R-09/R-05: only the listed default detail has the bottom connect button; the market page and unlisted Agents keep their own layout', async () => {
  for (const [detail, props] of [[listed(), { view: 'market' }], [marketDetail(false, { ownerScope: OWNER }), {}], [marketDetail(false, { ownerScope: OWNER }), { top: 'd' }]]) {
    const { page } = open(detail, { props });
    await page.flush();
    assert.equal(endBox(page), undefined, JSON.stringify(props));
  }
});

// ── 一番下のつなぐボタン（R-noah-detail-08） ───────────────────────────────

void test('R-08: every sample has the same connect button at the bottom; pressing either one sends one operation and both show the same', async () => {
  for (const top of SAMPLES) for (const place of ['bottom', 'top']) {
    const { ui, page } = open(listed(), { props: { top } });
    await page.flush();
    const name = `${top}: ${place}`;
    assert.equal(endBox(page).props['data-noah-detail-end'], 'open', name);
    assert.equal(page.text(page.nodes(endBox(page)).find((node) => node.type === 'h2')), 'この Agent をつなぎますか', name);
    same(page, `${name}: before`);
    assert.deepEqual(shown(page, endBox(page)).controls, [IDLE], name);
    // 一番下の字は「つなぐ」。一番上の字（「接続」。見本 c は「開ける」）は、今までどおり頁に 1 つ。
    assert.ok(connectButton(page, endBox(page), END_LABEL), name);
    assert.equal(page.find('button').filter((node) => page.text(node) === topLabel(top)).length, 1, name);
    assert.equal(page.find('button', '接続').length, top === 'c' ? 0 : 1, name);
    const before = ui.calls.length;
    await page.press(place === 'bottom' ? connectButton(page, endBox(page), END_LABEL) : connectButton(page, topBox(page), topLabel(top)));
    await page.flush();
    assert.deepEqual(sent(ui, before), ['GET /api/noah/connect-plan', 'POST /api/noah/connect'], name);
    // どちらを押しても、2 つとも「つながっている」の表示になる。
    assert.equal(endBox(page).props['data-noah-detail-end'], 'connected', name);
    assert.equal(page.text(page.nodes(endBox(page)).find((node) => node.type === 'h2')), 'つながっています', name);
    same(page, `${name}: after`);
    assert.deepEqual(shown(page, endBox(page)).controls, [top === 'c' ? '頼む' : '依頼する'], name);
    // 何がどこに届くかの箱は、頁に 1 つのまま（一番上の箱の中）。
    assert.equal(page.nodes().filter((node) => node.props['data-noah-delivery'] !== undefined).length, 1, name);
  }
});

void test('R-08: pressing both buttons at the same moment sends one operation, and while it is on the way both are held and one waiting screen is shown', async () => {
  for (const top of SAMPLES) {
    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    const { ui, page } = open(listed(), { props: { top }, connect: async () => { await gate; return { body: CONNECTED }; } });
    await page.flush();
    const first = connectButton(page, topBox(page), topLabel(top)), second = connectButton(page, endBox(page), END_LABEL);
    assert.ok(first && second, top);
    // 描き直しをはさまずに、2 つを続けて押す（同じ瞬間）。
    first.props.onClick({ preventDefault() {} });
    second.props.onClick({ preventDefault() {} });
    page.render();
    for (let turn = 0; turn < 20; turn++) await settle();
    page.render();
    assert.deepEqual(sent(ui), ['GET /api/noah/connect-plan', 'POST /api/noah/connect'], top);
    // 進んでいる間: 2 つとも同じ字で、押せない。全画面の「接続しています…」は 1 つだけ。
    same(page, `${top}: on the way`);
    assert.deepEqual(shown(page, endBox(page)).controls, ['準備しています…（押せない）'], top);
    assert.equal(page.nodes().filter((node) => node.props['data-noah-connection-loading']).length, 1, top);
    // 進んでいる間に、もう一度どちらを押しても、増えない。
    for (const box of [topBox(page), endBox(page)]) page.nodes(actionOf(page, box)).find((node) => node.type === 'button').props.onClick?.({ preventDefault() {} });
    release();
    await page.flush();
    assert.equal(ui.calls.filter((call) => call.method === 'POST' && call.url === '/api/noah/connect').length, 1, top);
    assert.equal(ui.calls.filter((call) => call.url.startsWith('/api/noah/connect-plan')).length, 1, top);
    same(page, `${top}: done`);
    assert.equal(endBox(page).props['data-noah-detail-end'], 'connected', top);
  }
});

void test('R-08: a refusal, a failed connection and a retry show the same reason and the same button at the top and at the bottom', async () => {
  // 断られた時（応答が 200 でない）: 理由は 2 か所に同じ文で出る。読み上げる知らせ（alert）は 1 つだけ。
  const refused = open(listed(), { connect: { status: 503, body: { error: '相手のサーバーが応答しません。時間をおいて試してください。' } } });
  await refused.page.flush();
  await refused.page.press(connectButton(refused.page, endBox(refused.page)));
  await refused.page.flush();
  same(refused.page, 'refused');
  assert.deepEqual(shown(refused.page, endBox(refused.page)), { controls: [IDLE], texts: ['相手のサーバーが応答しません。時間をおいて試してください。'] });
  assert.equal(refused.page.nodes().filter((node) => node.props.role === 'alert').length, 1);
  assert.equal(endBox(refused.page).props['data-noah-detail-end'], 'open');
  // つなぐ途中で止まった接続: 2 つとも「もう一度」。上で押し直すと、やり直しの要求は 1 回で、2 つとも「依頼する」になる。
  const failing = open(listed(), { connect: { body: { id: 'conn-1', state: 'failed', revision: 1, error: '相手のサーバーが応答しません。' } },
    extra: ({ url, method }) => url === '/api/noah/connect/conn-1' && method === 'POST' ? { body: { ...CONNECTED, revision: 2 } } : null });
  await failing.page.flush();
  await failing.page.press(connectButton(failing.page, endBox(failing.page)));
  await failing.page.flush();
  same(failing.page, 'failed');
  assert.deepEqual(shown(failing.page, endBox(failing.page)).controls, ['もう一度']);
  assert.match(shown(failing.page, topBox(failing.page)).texts.join(' '), /相手のサーバーが応答しません。/u);
  const before = failing.ui.calls.length;
  await failing.page.press(connectButton(failing.page, topBox(failing.page), 'もう一度'));
  await failing.page.flush();
  assert.deepEqual(sent(failing.ui, before), ['POST /api/noah/connect/conn-1']);
  same(failing.page, 'retried');
  assert.deepEqual(shown(failing.page, endBox(failing.page)).controls, ['依頼する']);
  // 通信できなかった時: 理由は 2 か所に同じ文で出る。もう片方のボタンで押し直せる。
  let offline = true;
  const flaky = open(listed(), { connect: () => { if (offline) throw Error('offline'); return { body: CONNECTED }; } });
  await flaky.page.flush();
  await flaky.page.press(connectButton(flaky.page, topBox(flaky.page)));
  await flaky.page.flush();
  same(flaky.page, 'offline');
  assert.deepEqual(shown(flaky.page, endBox(flaky.page)), { controls: [IDLE], texts: ['通信できませんでした。もう一度試してください。'] });
  offline = false;
  await flaky.page.press(connectButton(flaky.page, endBox(flaky.page)));
  await flaky.page.flush();
  same(flaky.page, 'recovered');
  assert.equal(endBox(flaky.page).props['data-noah-detail-end'], 'connected');
});

void test('R-08: when the reply never arrives, pressing the other button sends the same operation again', async () => {
  for (const [from, to] of [['top', 'bottom'], ['bottom', 'top']]) {
    let tries = 0;
    const { ui, page } = open(listed(), { connect: async () => { if (++tries === 1) throw new TypeError('offline'); return { body: CONNECTED }; } });
    await page.flush();
    const press = async (place) => {
      const box = place === 'top' ? topBox(page) : endBox(page);
      await page.press(connectButton(page, box, place === 'top' ? '接続' : END_LABEL));
      await page.flush();
    };
    await press(from);
    assert.equal(endBox(page).props['data-noah-detail-end'], 'open', from);
    same(page, `${from}: no reply`);
    await press(to);
    const ids = ui.calls.filter((call) => call.method === 'POST' && call.url === '/api/noah/connect').map((call) => (typeof call.body === 'string' ? JSON.parse(call.body) : call.body).id);
    assert.equal(ids.length, 2, from);
    assert.ok(ids[0], from);
    assert.equal(ids[1], ids[0], from);
    assert.equal(endBox(page).props['data-noah-detail-end'], 'connected', from);
  }
});

void test('R-08: after cutting the connection both buttons offer to connect again; the page keeps one ask link and the bottom button does the same thing', async () => {
  const { ui, page } = open(listed({ connection: { id: 'conn-1', state: 'connected', revision: 1, error: null } }), {
    extra: ({ url, method }) => url === '/api/noah/connect/conn-1' && method === 'POST' ? { body: { id: 'conn-1', state: 'disconnected', revision: 2 } } : null });
  await page.flush();
  assert.equal(endBox(page).props['data-noah-detail-end'], 'connected');
  same(page, 'connected');
  // 「依頼する」のリンクは、頁に 1 つ（一番上の箱）。一番下は、同じ動きのボタン。
  assert.equal(page.find('a', '依頼する').length, 1);
  assert.equal(page.nodes(actionOf(page, topBox(page))).filter((node) => node.type === 'a' && page.text(node) === '依頼する').length, 1);
  const ask = page.nodes(actionOf(page, endBox(page))).find((node) => node.type === 'button' && page.text(node) === '依頼する');
  assert.ok(ask && !ask.props.disabled);
  ask.props.onClick({ preventDefault() {} });
  assert.ok(ui.calls.every((call) => call.method === 'GET'), '「依頼する」は、頼む所へ動くだけ（何も送らない）');
  await page.click('切る');
  assert.equal(endBox(page).props['data-noah-detail-end'], 'open');
  same(page, 'cut');
  assert.deepEqual(shown(page, endBox(page)).controls, [IDLE]);
  assert.equal(page.find('button').filter((node) => page.text(node) === '接続').length, 1);
  assert.ok(connectButton(page, endBox(page), END_LABEL));
});

void test('R-08: with a first-request example each button asks in its own place before connecting, the example still uses the top one, and one operation is sent', async () => {
  const detail = listed({ id: 'mcp-registry:ai.enzos/enzos', host: 'enzos.ai', pin: undefined });
  const { ui, page } = open(detail);
  await page.flush();
  const forms = page.find('form').filter((node) => node.props.id);
  assert.equal(new Set(forms.map((node) => node.props.id)).size, 2, '2 つのボタンの form は、別の ID');
  const inTop = new Set(page.nodes(topBox(page))), inEnd = new Set(page.nodes(endBox(page)));
  const [topForm] = forms.filter((node) => inTop.has(node)), [endForm] = forms.filter((node) => inEnd.has(node));
  assert.ok(topForm && endForm);
  // 「この例を使う」は、今までどおり一番上のボタンを押した事になる。
  assert.equal(page.find('button', 'この例を使う')[0].props.form, topForm.props.id);
  // 一番下で押すと、確かめは一番下に出る（画面の上へ飛ばない）。
  endForm.props.onSubmit({ preventDefault() {}, nativeEvent: { submitter: { getAttribute: () => null } } });
  page.render();
  const confirmations = page.nodes().filter((node) => node.props['data-noah-connect-confirmation'] !== undefined);
  assert.equal(confirmations.length, 1);
  assert.ok(inEnd.has(confirmations[0]) || page.nodes(endBox(page)).includes(confirmations[0]));
  assert.match(page.text(confirmations[0]), /接続を確認.*送信先: enzos\.ai/u);
  assert.equal(sent(ui).length, 0, '確かめるまで、何も送らない');
  await page.press(page.nodes(confirmations[0]).find((node) => node.type === 'button' && page.text(node) === '接続'));
  await page.flush();
  assert.deepEqual(sent(ui), ['GET /api/noah/connect-plan', 'POST /api/noah/connect']);
  assert.equal(endBox(page).props['data-noah-detail-end'], 'connected');
  same(page, 'connected');
});

void test('R-08: the two buttons share one confirmation box; it closes when the operation starts and when the Agent is connected, and it does not come back after cutting', async () => {
  const detail = listed({ id: 'mcp-registry:ai.enzos/enzos', host: 'enzos.ai', pin: undefined });
  const confirmations = (page) => page.nodes().filter((node) => node.props['data-noah-connect-confirmation'] !== undefined);
  const inside = (page, box) => confirmations(page).every((node) => page.nodes(box).includes(node));
  const submit = (page, box) => { page.nodes(box).find((node) => node.type === 'form').props.onSubmit({ preventDefault() {}, nativeEvent: { submitter: { getAttribute: () => null, focus() {} } } }); page.render(); };
  for (const last of ['top', 'bottom']) {
    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    const { ui, page } = open(detail, { connect: async () => { await gate; return { body: CONNECTED }; },
      extra: ({ url, method }) => url === '/api/noah/connect/conn-1' && method === 'POST' ? { body: { id: 'conn-1', state: 'disconnected', revision: 2 } } : null });
    await page.flush();
    const boxOf = (place) => (place === 'top' ? topBox(page) : endBox(page));
    // 上と下の両方で押しても、箱は、後に押した方に 1 つだけ。
    submit(page, boxOf(last === 'top' ? 'bottom' : 'top'));
    submit(page, boxOf(last));
    assert.equal(confirmations(page).length, 1, last);
    assert.ok(inside(page, boxOf(last)), last);
    assert.equal(sent(ui).length, 0, last);
    // 確かめて、つなぐ操作が始まった時に、もう無い。
    page.nodes(confirmations(page)[0]).find((node) => node.type === 'button' && page.text(node) === '接続').props.onClick({ preventDefault() {} });
    page.render();
    assert.equal(confirmations(page).length, 0, `${last}: started`);
    release();
    await page.flush();
    assert.equal(endBox(page).props['data-noah-detail-end'], 'connected', last);
    assert.equal(confirmations(page).length, 0, `${last}: connected`);
    // 知らせが消えた後も、「切る」の後も、押していない箱は出ない。押せば、また開く。
    await page.tick(3100);
    await page.click('切る');
    assert.equal(endBox(page).props['data-noah-detail-end'], 'open', last);
    assert.equal(confirmations(page).length, 0, `${last}: cut`);
    assert.equal(ui.calls.filter((call) => call.method === 'POST' && call.url === '/api/noah/connect').length, 1, last);
    submit(page, boxOf(last));
    assert.equal(confirmations(page).length, 1, `${last}: again`);
  }
});

void test('R-08: coming back from sign-in continues once, and a connection another request is preparing is re-read by one button only', async () => {
  // サインインから戻った時の続きは、1 つ目のボタンだけが行う（同じ操作 ID で 1 回）。
  const handoff = { agentId: 'io.example/market-agent', id: '00000000-0000-4000-8000-0000000000aa', at: NOW };
  const back = open(listed(), { storage: { 'noah-connect-handoff': JSON.stringify(handoff) } });
  await back.page.flush();
  const posts = back.ui.calls.filter((call) => call.method === 'POST' && call.url === '/api/noah/connect');
  assert.equal(posts.length, 1);
  assert.equal(posts[0].body.id, handoff.id);
  same(back.page, 'resumed');
  // 別の要求が進めている途中の接続: 2 つとも「準備しています…」。読み直すのは 1.5 秒に 1 回（2 回にならない）。
  let reads = 0;
  const pending = open(listed({ connection: { id: 'conn-1', state: 'probing', revision: 1, error: null } }), {
    extra: ({ url, method }) => { if (url !== '/api/noah/connect/conn-1' || method !== 'GET') return null; reads++; return { body: reads < 2 ? { id: 'conn-1', state: 'probing', revision: 1 } : { ...CONNECTED, revision: 2 } }; } });
  await pending.page.flush();
  same(pending.page, 'preparing');
  assert.deepEqual(shown(pending.page, endBox(pending.page)).controls, ['準備しています…（押せない）']);
  assert.equal(pending.page.nodes().filter((node) => node.props['data-noah-connection-loading']).length, 1);
  await pending.page.tick(1500);
  assert.equal(reads, 1);
  await pending.page.tick(1500);
  assert.equal(reads, 2);
  same(pending.page, 'connected by the other request');
  assert.equal(endBox(pending.page).props['data-noah-detail-end'], 'connected');
  await pending.page.tick(6000);
  assert.equal(reads, 2, 'つながった後は、読み直さない');
});

void test('R-08: an Agent that cannot be used inside Noah gets the same other entrances at the bottom as at the top', async () => {
  const button = (text) => ({ type: 'button', props: { children: text }, key: null });
  const ui = screen({ now: NOW, fetch: async () => ({ status: 404, body: {} }) });
  const base = { id: 'io.example/market-agent', name: 'Market Agent', summary: 'A summary', action: button('接続'), endAction: button('接続'),
    top: { sample: 'a', line: null, demo: null, uses: [], holders: null, connected: false, version: null } };
  const page = ui.mount('components/noah-detail-template.tsx', { ...base, unavailable: { sourceHref: 'https://example.com/source', eveHref: '/noah/engineering?step=make' } });
  await page.flush();
  const entrances = (box) => page.nodes(actionOf(page, box)).filter((node) => node.type === 'a' || node.type === 'button').map((node) => [page.text(node), node.props.href ?? null]);
  assert.deepEqual(entrances(endBox(page)), [['配布元を開く', 'https://example.com/source'], ['Eve で似た物を作る', '/noah/engineering?step=make'], ['接続', null]]);
  assert.deepEqual(entrances(endBox(page)), entrances(topBox(page)));
  // 渡さない時は、一番下の節を出さない。今までの並び（掲載していない Agent など）にも出ない。
  const without = ui.mount('components/noah-detail-template.tsx', { ...base, endAction: undefined });
  await without.flush();
  assert.equal(endBox(without), undefined);
  const classic = ui.mount('components/noah-detail-template.tsx', { ...base, top: undefined });
  await classic.flush();
  assert.equal(endBox(classic), undefined);
});

void test('R-08: the words of the bottom button exist in all six languages, and the two buttons are the same part with one shared state', () => {
  for (const text of ['この Agent をつなぎますか', 'つながっています', 'つなぐ', '応答を確認済み', 'Noah から動かした記録あり', 'Noah が確かめた事'])
    assert.equal(new Set(NOAH_LOCALES.map((locale) => noahTranslate(locale, text))).size, NOAH_LOCALES.length, text);
  const detail = read(DETAIL), button = read('components/noah-connect-button.tsx');
  // 2 つとも NoahConnectButton で、同じ材料（connectProps）と同じ分け合う状態（connectShare）を受け取る。2 つ目の接続の道は無い。
  assert.equal(detail.split('<NoahConnectButton {...connectProps}').length - 1, 2);
  assert.equal(detail.split('<NoahConnectButton').length - 1, 2);
  assert.match(detail, /share: connectShare/u);
  assert.equal(detail.split('useNoahConnectShare()').length - 1, 1);
  // 錠は、押した時にその場で立てる（描き直しを待たない）。
  assert.match(button, /if \(inFlight\.current \|\| lockRef\.current\) return;\s*\n\s*inFlight\.current = true; lockRef\.current = true;/u);
});

void test('R-08: English and Arabic show the bottom button without Japanese', async () => {
  for (const locale of ['en', 'ar']) {
    const { page } = open(listed({ pin: undefined }), { locale });
    await page.flush();
    assert.doesNotMatch(page.text(endBox(page)), /[\u3040-\u30ff\u4e00-\u9fff]/u, locale);
    same(page, locale);
  }
});

// ── 相場とニュース（R-noah-detail-11） ─────────────────────────────────────

void test('R-11: opened, the market and news block holds a small chart, at most three news lines and one link — nothing else', async () => {
  const { page } = open(listed(), { marketReply: market(Array.from({ length: 12 }, (_, n) => trade(n))), feedbackReply: feedback('あ'.repeat(200)) });
  await page.flush();
  const glance = page.nodes().find((node) => node.props['data-noah-market-glance'] !== undefined);
  assert.equal(glance.type, 'details');
  assert.notEqual(glance.props.open, true, '閉じた 1 行で始まる');
  const inside = page.nodes(glance);
  const lines = inside.filter((node) => node.type === 'li');
  assert.equal(NOAH_GLANCE_NEWS_MAX, 3);
  assert.equal(lines.length, 3, '材料が 13 個あっても、ニュースは 3 行まで');
  // 1 行は短い（コメントは先頭 40 字まで）。チャートは 160 px まで。押す所は「市場のページを開く」だけ（買う・売るは無い）。
  for (const line of lines) assert.ok([...page.text(line)].length <= NOAH_GLANCE_COMMENT_MAX + 24, page.text(line));
  const charts = inside.filter((node) => node.type === 'svg' && node.props.height > 40);
  assert.equal(charts.length, 1);
  assert.ok(charts[0].props.height <= 160);
  assert.deepEqual(inside.filter((node) => node.type === 'a' || node.type === 'button').map((node) => page.text(node)), ['市場のページを開く']);
  // 開いた中身は、チャート・ニュースの並び・リンクの 3 つだけ（1 つの画面に収まる量: 160 + 3 行 + 44 px のリンク）。
  const body = inside.find((node) => hasClass(node, 'body'));
  assert.deepEqual(Array.from(body.props.children).filter(Boolean).map((node) => node.type), ['div', 'ul', 'a']);
  // コメントが長くても、切って 1 行にする。
  const comment = lines.map((line) => page.text(line)).find((text) => text.includes('コメント'));
  assert.ok(comment && comment.includes(`${'あ'.repeat(NOAH_GLANCE_COMMENT_MAX)}…`) && !comment.includes('あ'.repeat(NOAH_GLANCE_COMMENT_MAX + 1)));
});

// ── 質の言葉（R-noah-detail-13） ───────────────────────────────────────────

const quality = (page) => page.nodes(topBox(page)).filter((node) => node.props['data-noah-quality']).map((node) => page.text(node));
const withLevel = (level, extra = {}) => { const detail = listed(extra); detail.connect = { ...detail.connect, level, ...(extra.badge ? { badge: extra.badge } : {}) }; return detail; };

void test('R-13: next to the counts, every sample shows only what Noah has checked — the handshake, and that it has been run from Noah — in words', async () => {
  for (const top of SAMPLES) {
    const ran = open(withLevel(2), { props: { top } });
    await ran.page.flush();
    assert.deepEqual(quality(ran.page), ['応答を確認済み', 'Noah から動かした記録あり'], top);
    // 数の行のすぐ隣（同じ並びの中）。数の行そのものは、今までどおり。
    const box = topBox(ran.page), inside = ran.page.nodes(box);
    const list = inside.find((node) => node.props['data-noah-detail-quality'] !== undefined), counts = inside.find((node) => node.props['data-noah-detail-counts'] !== undefined);
    const group = inside.find((node) => hasClass(node, 'signals'));
    assert.ok(group && ran.page.nodes(group).includes(list) && ran.page.nodes(group).includes(counts), top);
    assert.equal(list.props['aria-label'], 'Noah が確かめた事');
    assert.equal(ran.page.text(counts), top === 'c' ? 'コメント 4' : 'つないだ人 3コメント 4', top);
    // 人気の数は 2 つまで（R-02）。質の言葉は、数ではない。
    assert.ok(inside.filter((node) => node.props['data-noah-count']).length <= 2, top);
    const shook = open(withLevel(1), { props: { top } });
    await shook.page.flush();
    assert.deepEqual(quality(shook.page), ['応答を確認済み'], top);
  }
});

void test('R-13: an Agent with no record of a check shows no quality word at all, and no Agent ever gets a score', async () => {
  // 記録が無い（0・無い・数でない・知らない段）。今はつなげない物。どれも 0。
  const none = [withLevel(0), withLevel(undefined), withLevel(null), withLevel('2'), withLevel(3), withLevel(1.5), withLevel(2, { badge: 'blocked' }), withLevel(1, { badge: 'blocked' })];
  for (const top of SAMPLES) for (const detail of none) {
    const { page } = open(detail, { props: { top } });
    await page.flush();
    const box = topBox(page), label = `${top}: ${JSON.stringify(detail.connect)}`;
    assert.deepEqual(quality(page), [], label);
    assert.equal(page.nodes(box).filter((node) => node.props['data-noah-detail-quality'] !== undefined || hasClass(node, 'signals')).length, 0, label);
  }
  // 掲載していない Agent には、一番上の箱も、質の言葉も無い。
  const unlisted = open(marketDetail(false, { ownerScope: OWNER }));
  await unlisted.page.flush();
  assert.equal(unlisted.page.nodes().filter((node) => node.props['data-noah-quality']).length, 0);
  // 点数・星・割合は、どの Agent にも出さない。言葉は、6 つの言語にある。
  for (const locale of NOAH_LOCALES) for (const level of [1, 2]) {
    const { page } = open(withLevel(level), { locale });
    await page.flush();
    const words = quality(page);
    assert.equal(words.length, level, locale);
    for (const word of words) assert.doesNotMatch(word, /[0-9０-９]|点|★|☆|％|%|\/\s*5|score|rating/iu, `${locale}: ${word}`);
    if (locale !== 'ja' && locale !== 'zh-CN') for (const word of words) assert.doesNotMatch(word, /[\u3040-\u30ff\u4e00-\u9fff]/u, `${locale}: ${word}`);
  }
  // 質の言葉の元は、握手の表の段だけ（利用の数・コメント・説明からは作らない）。
  const source = read(DETAIL);
  assert.match(source, /quality: noahDetailQuality\(\{ level: detail\.connect\.level, badge: detail\.connect\.badge \}\)/u);
});
