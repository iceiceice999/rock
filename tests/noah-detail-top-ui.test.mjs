// 掲載中の Agent の詳細の「一番上の箱」・「相場とニュース」・売り買いの段階の画面（作業票 297。旧 292）。
// 設計: docs/noah/memo-20261214-design.md の 3.5・4.3。画面の部品を、ブラウザなしで動かす（tests/fixtures/noah/screen.mjs）。
// 390 px・1280 px の見え方（はみ出し・押す所の大きさ・接続のボタンが最初の 700 px に入るか）は、ブラウザで撮った画像で確かめる（PR 本文）。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';
import { NOAH_MESSAGES, NOAH_LOCALES, noahTranslate } from '../lib/noah-i18n.ts';
import { noahToolFieldText } from '../lib/noah-agent-explanation.ts';
import { screen } from './fixtures/noah/screen.mjs';
import { MARKET_MODULES, marketDetail, serializeTree } from './fixtures/noah/market-detail.mjs';

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const DETAIL = 'components/noah-ready-detail.tsx';
const NOW = Date.UTC(2026, 10, 21, 3);
const FEEDBACK = `project-${'a'.repeat(64)}`;
const openMarket = (extra = {}) => ({ month: '2027-01', closesAt: Date.UTC(2026, 11, 31, 15), resolvesAt: Date.UTC(2027, 0, 31, 15), outcome: null, open: true,
  yes: 10, no: 0, revision: 1, heldYes: 0, heldNo: 0, threshold: 20, opensAt: Date.UTC(2026, 10, 1), orders: 1, volumeMilli: 5_000,
  history: [{ t: Date.UTC(2026, 10, 1), p: 0.5 }, { t: Date.UTC(2026, 10, 20), p: 0.52 }], holders: { yes: [10], no: [] },
  activity: [{ side: 'yes', quantity: 10, costMilli: 5_000, placedAt: Date.UTC(2026, 10, 20) }], ...extra });
const reply = (extra = {}) => ({ ownerScope: null, canTrade: false, availableMilli: null, markets: [openMarket()], related: [], ...extra });
const feedbackPage = { agentName: 'Market Agent', summary: { agentId: FEEDBACK, ownerScope: null, users: 3, crowns: 0, comments: 4, crowned: false, revision: 1 },
  comments: [{ id: 'c1', content: '時刻表がすぐ出て、乗り換えが楽になりました。', author: 'ミナ', createdAt: Date.UTC(2026, 10, 20, 12), parentId: null, parentAuthor: null, parentContent: null, mine: false, deleted: false }],
  cursor: null, authenticated: false, canComment: false };

function mount(detail, { market = reply(), props = {}, locale, feedback = feedbackPage, modules = {}, rewards = { status: 404 } } = {}) {
  const ui = screen({ modules: { ...MARKET_MODULES, ...modules }, now: NOW, locale, fetch: async (request) => {
    const url = request.url;
    if (url.startsWith('/api/noah/rewards?')) return rewards;
    if (url.startsWith('/api/noah/intake?')) return { body: detail };
    if (url.startsWith('/api/noah/point-market')) return typeof market === 'function' ? market(request) : { body: market };
    if (url.startsWith('/api/noah/discover/project?')) return { body: { card: { feedbackId: FEEDBACK } } };
    if (url.startsWith('/api/noah/feedback?')) return feedback ? { body: feedback } : { status: 503, body: { error: 'x' } };
    if (url.startsWith('/api/noah/connect-plan?')) return { body: { planSha256: 'b'.repeat(64) } };
    if (url === '/api/noah/connect' && request.method === 'POST') return { body: { id: 'conn-1', state: 'connected', revision: 1, placeLabel: '相手のサーバー' } };
    return { status: 404, body: { error: '見つかりません。' } };
  } });
  const page = ui.mount(DETAIL, { id: detail.id, initialDetail: detail, ...props });
  return { ui, page };
}
const topBox = (page) => page.nodes().find((node) => node.props['data-noah-detail-top']);
const pinned = (extra = {}) => marketDetail(true, { pin: { title: 'Market Agent', give: '駅の名前', get: '次の電車', scene: 'sort' }, ...extra });

void test('297: the listed detail starts with the top box (sample a by default); nothing of the market is above it; the name is shown once', async () => {
  const { page } = mount(marketDetail(true));
  await page.flush();
  const box = topBox(page);
  assert.equal(box.props['data-noah-detail-top'], 'a');
  const nodes = page.nodes();
  const at = nodes.indexOf(box);
  // 箱より上に、チャート・売り買いのボタン・市場の節が無い。
  assert.equal(nodes.slice(0, at).filter((node) => node.props['data-noah-market-section'] || node.props['data-noah-market-glance'] || node.type === 'svg').length, 0);
  assert.equal(page.find('button', '購入 はい').length + page.find('button', '取引').length, 0);
  assert.equal(page.nodes().filter((node) => node.props['data-noah-market-section']).length, 0);
  assert.deepEqual(page.find('h1').map((node) => page.text(node)), ['Market Agent']);
  // 題名の行（identityRow）は出さない。
  assert.equal(page.nodes().filter((node) => node.props.className === 'identityRow').length, 0);
  // a の 1 文: ピンが無いので、説明の先頭。
  assert.match(page.text(box), /Looks up train timetables and returns the next departures\./u);
  // 接続のボタンは箱の中。
  assert.equal(page.nodes(box).filter((node) => node.type === 'button' && page.text(node) === '接続').length, 1);
});

void test('297: the order below the box is today\'s sections, then the comments, then the glance, then the listing information', async () => {
  const { page } = mount(marketDetail(true));
  await page.flush();
  const text = page.text();
  const order = ['Market Agent', 'eSIMでの接続が必要', '詳細', '使い方を読む', '口コミ・評価', '相場とニュース', '安全のために'];
  const at = order.map((word) => text.indexOf(word, word === '詳細' ? text.indexOf('eSIMでの接続が必要') : 0));
  assert.ok(at.every((index, n) => index >= 0 && (n === 0 || index > at[n - 1])), JSON.stringify(at));
});

void test('297: the counts are the Pass holders (else users) and the comment count the feedback entrance returned, and nothing when unknown', async () => {
  const withPass = mount(marketDetail(true, { pass: { number: null, holders: 1204 } }));
  await withPass.page.flush();
  const counts = withPass.page.nodes(topBox(withPass.page)).find((node) => node.props['data-noah-detail-counts'] !== undefined);
  assert.equal(withPass.page.text(counts), 'つないだ人 1,204コメント 4');
  // 利用の数だけ（Pass が無い）。0 人の時は出さない。口コミが読めない時は、コメントの数を出さない。
  const usersOnly = mount(marketDetail(true, { users: 0 }), { feedback: null });
  await usersOnly.page.flush();
  assert.equal(usersOnly.page.nodes(topBox(usersOnly.page)).filter((node) => node.props['data-noah-count']).length, 0);
  const fallback = mount(marketDetail(true, { users: 3 }), { feedback: null });
  await fallback.page.flush();
  assert.deepEqual(fallback.page.nodes(topBox(fallback.page)).filter((node) => node.props['data-noah-count']).map((node) => fallback.page.text(node)), ['つないだ人 3']);
});

void test('297: every sample connects through the same connect button and sends the same requests as the market page', async () => {
  const runs = [];
  for (const props of [{ view: 'market' }, { top: 'a' }, { top: 'b' }, { top: 'c' }]) {
    const { ui, page } = mount(pinned({ ownerScope: 'scope-a', marketPhase: 2 }), { props });
    await page.flush();
    const label = props.top === 'c' ? '開ける' : '接続';
    const [button] = page.find('button', label);
    assert.ok(button, JSON.stringify(props));
    const before = ui.calls.length;
    await page.press(button);
    await page.flush();
    const sent = ui.calls.slice(before).filter((call) => call.url.startsWith('/api/noah/connect-plan') || (call.method === 'POST' && call.url === '/api/noah/connect'));
    runs.push(sent.map((call) => [call.method, call.url.split('?')[0], call.method === 'POST' ? Object.keys(call.body).sort().join(',') + ':' + call.body.agentId : '']));
    if (props.top === 'c') assert.equal(page.find('a', '頼む').length, 1, 'c: after connecting, the round button asks');
    else assert.equal(page.find('a', '依頼する').length, 1);
  }
  assert.deepEqual(runs[0], [['GET', '/api/noah/connect-plan', ''], ['POST', '/api/noah/connect', 'agentId,id,planSha256:io.example/market-agent']]);
  for (const run of runs.slice(1)) assert.deepEqual(run, runs[0]);
});

void test('297: sample b plays three frames from the material, replays on press, and falls back to a without material', async () => {
  const { page } = mount(pinned(), { props: { top: 'b' } });
  await page.flush();
  const box = topBox(page);
  assert.equal(box.props['data-noah-detail-top'], 'b');
  const frames = page.nodes(box).filter((node) => node.props['data-frame']);
  assert.deepEqual(frames.map((node) => node.props['data-frame']), ['1', '2', '3']);
  assert.match(page.text(frames[0]), /渡す物駅の名前/u);
  assert.match(page.text(frames[2]), /返る物次の電車/u);
  const list = page.nodes(box).find((node) => node.type === 'ol');
  await page.click('もう一度見る');
  assert.notEqual(page.nodes(topBox(page)).find((node) => node.type === 'ol').props['data-run'], list.props['data-run']);
  const plain = mount(marketDetail(true), { props: { top: 'b' } });
  await plain.page.flush();
  assert.equal(topBox(plain.page).props['data-noah-detail-top'], 'a');
});

void test('297: sample c shows the box with up to three uses, the holders seal and one round button', async () => {
  const { page } = mount(pinned({ users: 7 }), { props: { top: 'c' } });
  await page.flush();
  const box = topBox(page);
  assert.equal(box.props['data-noah-detail-top'], 'c');
  assert.match(page.text(box), /つないだ人 7/u);
  assert.equal(page.nodes(box).filter((node) => node.type === 'button' && page.text(node) === '開ける').length, 1);
  assert.equal(page.find('button', '接続').length, 0);
});

void test('297: the glance is a closed line read once from the market entrance, with no buy or sell button, and links to the market page', async () => {
  const { ui, page } = mount(marketDetail(true));
  await page.flush();
  const glance = page.nodes().find((node) => node.props['data-noah-market-glance'] !== undefined);
  assert.ok(glance);
  assert.equal(glance.type, 'details');
  assert.notEqual(glance.props.open, true);
  assert.equal(ui.calls.filter((call) => call.url.startsWith('/api/noah/point-market')).length, 1);
  const text = page.text(glance);
  assert.match(text, /相場とニュース/u);
  assert.match(text, /2027-01 の見込み 52%/u);
  assert.match(text, /買い · はい · 10 口/u);
  assert.match(text, /コメント「時刻表がすぐ出て、乗り換えが楽になりました。」/u);
  assert.equal(page.nodes(glance).filter((node) => node.type === 'button').length, 0);
  assert.equal(page.nodes(glance).find((node) => node.type === 'a').props.href, '/noah/ready/agent?id=io.example%2Fmarket-agent&view=market');
  // チャートは 160 px まで。
  const chart = page.nodes(glance).find((node) => node.type === 'svg' && node.props.height > 40);
  assert.ok(chart.props.height <= 160);
});

void test('297: without a market and without news, the glance is not drawn at all', async () => {
  const { page } = mount(marketDetail(true), { market: reply({ markets: [] }), feedback: null });
  await page.flush();
  assert.equal(page.nodes().filter((node) => node.props['data-noah-market-glance'] !== undefined).length, 0);
  assert.doesNotMatch(page.text(), /相場とニュース/u);
});

void test('297: phase 1 hides the title, Cabin and league boxes on the detail and the buy UI on the market page; a holder can still let go', async () => {
  const signedIn = { ownerScope: 'scope-a', cabins: true };
  // 名義の箱と Cabin の箱は、見えた時に入口を読むので、ここでは目印に置き換えて、描いたかだけを見る。
  const boxes = { '@/components/noah-title-market': { NoahTitleBox: () => '[名義の箱]' }, '@/components/noah-cabin-box': { default: () => '[Cabinの箱]' } };
  for (const view of [undefined, 'market']) {
    const one = mount(marketDetail(true, signedIn), { modules: boxes, props: view ? { view } : {} });
    await one.page.flush();
    assert.doesNotMatch(one.page.text(), /\[名義の箱\]|\[Cabinの箱\]/u);
    assert.equal(one.page.find('summary', '予測リーグ').length, 0);
    assert.doesNotMatch(one.page.text(), /今月の順位/u);
  }
  // 第 2 段階なら、今までどおり描く。応援の行は、どちらの段階でも同じ（入口を読む）。
  const two = mount(marketDetail(true, { ...signedIn, marketPhase: 2 }), { modules: boxes });
  await two.page.flush();
  assert.match(two.page.text(), /\[名義の箱\][\s\S]*\[Cabinの箱\]/u);
  assert.equal(two.page.find('summary', '予測リーグ').length, 1);
  // 市場のページ（第 1 段階）: 買うボタンも「取引」も無い。1 行だけ。
  const market = mount(marketDetail(true, signedIn), { props: { view: 'market' }, market: reply({ ownerScope: 'scope-a', canTrade: true, availableMilli: 1_000_000 }) });
  await market.page.flush();
  assert.equal(market.page.find('button', '購入 はい').length + market.page.find('button', '取引').length + market.page.find('button', '手放す').length, 0);
  assert.match(market.page.text(), /売り買いは、次の段階で始まります。/u);
  // 口を持つ人は「手放す」だけ。押すと売却の形で、口数を入れて送れる（数は負）。
  const holder = mount(marketDetail(true, signedIn), { props: { view: 'market' }, market: (request) => request.method === 'POST' ? { body: { recorded: true } }
    : { body: reply({ ownerScope: 'scope-a', canTrade: true, availableMilli: 1_000_000, markets: [openMarket({ heldYes: 4 })] }) } });
  await holder.page.flush();
  assert.equal(holder.page.find('button', '購入 はい').length, 0);
  const releases = holder.page.find('button', '手放す');
  assert.ok(releases.length >= 1);
  await holder.page.press(releases[0]);
  const dialog = holder.page.find('dialog')[0];
  assert.match(holder.page.text(dialog), /持っている口は、今も手放せます。/u);
  assert.equal(holder.page.nodes(dialog).filter((node) => node.type === 'button' && ['購入', '売却'].includes(holder.page.text(node))).length, 0);
  await holder.page.press(holder.page.nodes(dialog).find((node) => node.type === 'button' && holder.page.text(node) === '+1'));
  await holder.page.press(holder.page.nodes(holder.page.find('dialog')[0]).find((node) => node.type === 'button' && holder.page.text(node) === '手放す'));
  const post = holder.ui.calls.find((call) => call.method === 'POST');
  assert.equal(post.body.quantity, -1);
  assert.equal(post.body.side, 'yes');
});

void test('297: an Agent that is not listed never gets the top box or the glance', async () => {
  for (const props of [{}, { top: 'c' }, { view: 'market' }]) {
    const { ui, page } = mount(marketDetail(false), { props });
    await page.flush();
    assert.equal(topBox(page), undefined);
    assert.equal(ui.calls.some((call) => call.url.startsWith('/api/noah/point-market')), false);
  }
});

void test('297: every literal text of the new parts is translated into all six languages and the parts respect reduced motion', () => {
  for (const file of ['components/noah-detail-top.tsx', 'components/noah-market-glance.tsx', 'components/noah-market-detail.tsx', 'components/noah-market-ticket.tsx', 'components/noah-ready-detail.tsx']) {
    const source = ts.createSourceFile(file, read(file), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const visit = (node) => {
      if (ts.isCallExpression(node) && node.expression.getText(source) === 't' && ts.isStringLiteral(node.arguments[0])) assert.ok(NOAH_MESSAGES[node.arguments[0].text], `${file}: ${node.arguments[0].text}`);
      if (ts.isJsxAttribute(node) && node.name.getText(source) === 'text' && node.initializer) {
        const value = ts.isStringLiteral(node.initializer) ? node.initializer : ts.isJsxExpression(node.initializer) && node.initializer.expression && ts.isStringLiteral(node.initializer.expression) ? node.initializer.expression : null;
        if (value) assert.ok(NOAH_MESSAGES[value.text], `${file}: ${value.text}`);
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  // 運営の統計の 1 行（components/noah-stats-report.tsx の物差しの節）の言葉。
  const stats = read('components/noah-stats-report.tsx');
  const block = stats.slice(stats.indexOf('const READINESS_NAMES'), stats.indexOf('export default function NoahStatsReport'));
  for (const [, text] of block.matchAll(/(?:text=\{|: )'([^']+)'/gu)) assert.ok(NOAH_MESSAGES[text], `stats: ${text}`);
  for (const text of ['開ける', '相場とニュース', '手放す', '売り買いは、次の段階で始まります。', 'つないだ人 {count}']) {
    const shown = NOAH_LOCALES.map((locale) => noahTranslate(locale, text, { count: 1 }));
    assert.equal(new Set(shown).size, shown.length, text);
  }
  for (const css of ['components/noah-detail-top.module.css', 'components/noah-market-glance.module.css']) assert.match(read(css), /@media \(prefers-reduced-motion: reduce\)/u, css);
});

void test('297: English and Arabic render the three samples without Japanese leftovers in the box', async () => {
  for (const locale of ['en', 'ar']) for (const top of ['a', 'b', 'c']) {
    const { page } = mount(pinned({ users: 5 }), { locale, props: { top } });
    await page.flush();
    const text = page.text(topBox(page));
    for (const word of ['つないだ人', '開ける', '渡す物', '返る物', '箱の中身', '提供:']) assert.ok(!text.includes(word), `${locale} ${top}: ${word}`);
  }
});


void test('324: listed detail shows the appropriate outcome without estimates or peer data', async () => {
  const observed = { kind: 'owner-observations', state: 'observed', paidYen: 12300, matchedWorkCount: 2, pendingWorkCount: 3, costYen: 1300, netYen: 11000 };
  const cases = [
    [{ status: 401 }, 'signed-out', /今月、照合済みの着金があれば、ここに出ます。/u, false],
    [{ body: observed }, 'paid', /¥12,300/u, true],
    [{ body: { ...observed, state: 'partial', paidYen: 0 } }, 'paid', /¥0[\s\S]*照合の途中です/u, true],
    [{ body: { ...observed, state: 'unobserved', paidYen: null } }, 'none', /まだ着金はありません/u, false],
    [{ body: { ...observed, state: 'over-limit' } }, 'over-limit', /合計を出せません/u, false],
    [{ status: 503 }, undefined, /Market Agent/u, false],
  ];
  for (const [rewards, kind, expected, hasYen] of cases) {
    const { page, ui } = mount(pinned(), { props: { top: 'd' }, rewards });
    await page.flush();
    const box = topBox(page);
    const html = serializeTree(box);
    assert.equal(box.props['data-noah-detail-top'], 'd');
    assert.equal(page.nodes(box).find(node => node.props['data-noah-outcome'])?.props['data-noah-outcome'], kind);
    assert.match(page.text(box), expected);
    assert.equal(html.includes('¥'), hasYen);
    assert.doesNotMatch(html, /70万|50万|200万|30万|700,000|500,000|2,000,000|300,000|ほかの人|平均/u);
    assert.ok(ui.calls.some(call => call.url === '/api/noah/rewards?observedMonth=2026-11&agent=io.example%2Fmarket-agent'));
    assert.equal(ui.calls.filter(call => call.url === '/api/noah/standing').length, 1);
  }
});

void test('324: rewards are requested only for a listed d and never for the market view', async () => {
  for (const [listed, props] of [[true, {}], [true, { top: 'a' }], [true, { top: 'b' }], [true, { top: 'c' }], [true, { top: 'd', view: 'market' }], [false, { top: 'd' }]]) {
    const { ui, page } = mount(marketDetail(listed), { props });
    await page.flush();
    assert.equal(ui.calls.some(call => call.url.startsWith('/api/noah/rewards?') || call.url === '/api/noah/standing'), false);
  }
});

// ここから W-noah-detail-1・2・5（設計: docs/precedents/rulings/noah-detail.md の 7・8 章）。
const SAMPLES = ['a', 'b', 'c', 'd'];
const SUMMARY = 'Looks up train timetables and returns the next departures.';
const withTool = (step = {}) => ({ explanation: { consumes: [], produces: [], steps: [{ id: 'tool:0', kind: 'auto', after: [], label: 'lookup', note: 'Provider note about the tool.', plainJa: '駅を入れると、時刻を出します。', noteJa: '道具の説明です。', ...step }] } });
const actionAt = (page, box) => page.nodes(box).findIndex((node) => String(node.props.className ?? '').split(' ').includes('action'));

void test('R-noah-detail-04: every sample shows what arrives and where, once and above the connect button — with an example, without one, and when it cannot be connected', async () => {
  const cases = [
    { name: 'pin', extra: { pin: { title: 'Market Agent', give: '駅の名前', get: '次の電車', scene: 'sort' } }, example: '次の電車', blocked: false },
    { name: 'declared outputs', extra: withTool({ flow: { inputs: ['station'], outputs: ['departures（一覧）'] } }), example: 'departures（一覧）', blocked: false },
    { name: 'only a tool description', extra: withTool(), example: null, blocked: false },
    { name: 'only a summary', extra: {}, example: null, blocked: false },
    { name: 'blocked with an example', extra: { pin: { title: 'Market Agent', give: '駅の名前', get: '次の電車', scene: 'sort' } }, example: '次の電車', blocked: true },
    { name: 'blocked without one', extra: withTool(), example: null, blocked: true },
  ];
  let current;
  // 台は 1 つを使い回す（組が多いため）。画面は、組ごとに新しく開く。
  const ui = screen({ modules: MARKET_MODULES, now: NOW, fetch: async ({ url }) => url.startsWith('/api/noah/intake?') ? { body: current } : url.startsWith('/api/noah/point-market') ? { body: reply() } : { status: 404 } });
  for (const top of SAMPLES) for (const { name, extra, example, blocked } of cases) {
    const detail = marketDetail(true, extra);
    if (blocked) detail.connect = { ...detail.connect, badge: 'blocked', taps: 0, need: null };
    current = detail;
    const page = ui.mount(DETAIL, { id: detail.id, initialDetail: detail, top });
    await page.flush();
    const label = `${top}: ${name}`, box = topBox(page), inside = page.nodes(box);
    // 頁の全部で 1 つだけ。箱の中にあり、つなぐボタンより上。
    assert.equal(page.nodes().filter((node) => node.props['data-noah-delivery']).length, 1, label);
    const what = inside.findIndex((node) => node.props['data-noah-delivery-what']), where = inside.findIndex((node) => node.props['data-noah-delivery-where']), action = actionAt(page, box);
    assert.ok(what >= 0 && where > what && action > where, label);
    const heading = name === 'declared outputs' ? '返る項目' : '届くものの例';
    assert.equal(page.text(inside[what]), example ? `${heading}${example}` : '届くものまだ分からない', label);
    assert.match(page.text(inside[where]), blocked ? /^受け取る場所Noah の中では受け取れない$/u : /受け取る場所.*成果のタイムライン/u, label);
    if (blocked) assert.doesNotMatch(page.text(box), /接続後に依頼を送ると/u, label);
    // 説明の文を「届くもの」「返る物」と呼ばない。
    const claimed = [inside[what], ...inside.filter((node) => node.props['data-frame'] === '3')].map((node) => page.text(node)).join(' ');
    for (const text of [SUMMARY, 'Provider note', '駅を入れると', '道具の説明']) assert.ok(!claimed.includes(text), `${label}: ${text}`);
  }
});

void test('R-noah-detail-04: a tool chosen from a card shows only what that tool declares; the texts exist in all six languages', async () => {
  const pin = { title: 'Market Agent', give: '駅の名前', get: '次の電車', scene: 'sort' };
  const { page } = mount(marketDetail(true, { ...withTool(), pin }), { props: { tool: 'lookup' } });
  await page.flush();
  assert.match(page.text(topBox(page)), /届くものまだ分からない/u);
  for (const text of ['届くもの', 'まだ分からない', 'Noah の中では受け取れない']) {
    assert.equal(new Set(NOAH_LOCALES.map((locale) => noahTranslate(locale, text))).size, NOAH_LOCALES.length, text);
  }
});

const OWNER = `owner-v1:${'a'.repeat(64)}`, OTHER = `owner-v1:${'b'.repeat(64)}`;
const message = (extra = {}) => ({ id: 'm1', agentId: 'io.example/market-agent', kind: 'report', code: null, title: '公開の募集を読んでいます', body: '秘密の本文', question: null, choices: [], answer: null, state: 'new', revision: 1, createdAt: NOW - 600_000, askExpiresAt: null, ...extra });
/** 見本 d を、続けて任せるの返事を差し替えて開く。 */
async function doing(standing, { rewards = {}, locale } = {}) {
  const detail = pinned({ ownerScope: OWNER });
  const ui = screen({ modules: MARKET_MODULES, now: NOW, locale, fetch: async ({ url }) => {
    if (url.startsWith('/api/noah/intake?')) return { body: detail };
    if (url === '/api/noah/standing') return standing;
    if (url.startsWith('/api/noah/rewards?')) return { body: { kind: 'owner-observations', state: 'observed', paidYen: 0, matchedWorkCount: 0, pendingWorkCount: 3, costYen: null, netYen: null }, ...rewards };
    return { status: 404 };
  } });
  const page = ui.mount(DETAIL, { id: detail.id, initialDetail: detail, top: 'd' });
  await page.flush();
  const lines = page.nodes().filter((node) => node.props['data-noah-doing'] !== undefined);
  return { ui, page, lines: lines.map((node) => page.text(node)) };
}
const view = (messages, extra = {}) => ({ body: { open: true, ownerScope: OWNER, agents: [{ agentId: 'io.example/market-agent', state: 'on' }], messages, ...extra } });

void test('R-noah-detail-03: sample d shows the newest standing notice of this owner and this Agent only, else just the count', async () => {
  const shown = await doing(view([message({ id: 'x', agentId: 'other', title: '別の Agent の知らせ', createdAt: NOW }), message(), message({ id: 'm0', title: '前の知らせ', createdAt: NOW - 9_000_000 })]));
  assert.deepEqual(shown.lines, ['いま: 公開の募集を読んでいます（10 分前）']);
  assert.doesNotMatch(shown.page.text(), /別の Agent の知らせ|前の知らせ|秘密の本文/u);
  assert.ok(shown.ui.calls.every((call) => call.method === 'GET'));
  const fallback = ['いま: 仕事を 3 件進めています'];
  assert.deepEqual((await doing(view([message()], { ownerScope: OTHER }))).lines, fallback, 'another owner');
  assert.deepEqual((await doing(view([message({ agentId: 'other' })]))).lines, fallback, 'another Agent');
  assert.deepEqual((await doing(view([]))).lines, fallback, 'no notice');
  assert.deepEqual((await doing(view([message()], { agents: [{ agentId: 'io.example/market-agent', state: 'paused' }] }))).lines, fallback, 'stopped');
  assert.deepEqual((await doing(view([message({ createdAt: NOW - 10_000 * 60_000 })]))).lines, fallback, 'too old');
  assert.deepEqual((await doing(view([message({ createdAt: NOW - 200 * 60_000 })]))).lines, ['いま: 公開の募集を読んでいます（3 時間前）']);
  assert.deepEqual((await doing({ body: { open: false } })).lines, fallback, 'closed');
  assert.deepEqual((await doing({ status: 503 })).lines, fallback, 'failure');
  // 決まった符号の知らせは、その言葉の文で出す。
  const english = await doing(view([message({ kind: 'notice', code: 'failures', title: '' })]), { locale: 'en' });
  assert.equal(english.lines.length, 1);
  assert.doesNotMatch(english.lines[0], /[ぁ-ん]/u);
});

void test('R-noah-detail-03: when the deposits cannot be read, there is no amount and the connect button still works; estimates in the reply never show', async () => {
  for (const rewards of [{ status: 503 }, { body: { kind: 'estimate', state: 'observed', paidYen: 700000 } }]) {
    const { page, ui } = mount(pinned({ ownerScope: OWNER }), { props: { top: 'd' }, rewards });
    await page.flush();
    assert.equal(page.nodes(topBox(page)).some((node) => node.props['data-noah-outcome']), false);
    assert.doesNotMatch(page.text(topBox(page)), /[¥￥]|700/u);
    const [button] = page.find('button', '接続');
    assert.ok(button && !button.props.disabled);
    await page.press(button); await page.flush();
    assert.equal(ui.calls.filter((call) => call.method === 'POST' && call.url === '/api/noah/connect').length, 1);
  }
  const extra = await doing(view([]), { rewards: { body: { kind: 'owner-observations', state: 'partial', paidYen: 1200, matchedWorkCount: 1, pendingWorkCount: 0, costYen: null, netYen: null, targetYen: 700000, estimatedYen: 500000 } } });
  assert.match(extra.page.text(topBox(extra.page)), /¥1,200/u);
  assert.doesNotMatch(serializeTree(topBox(extra.page)), /700,?000|500,?000|目標|見込み/u);
});

const TITLE_MARKET = /^(?:https?:\/\/[^/]+)?\/noah\/market(?:[/?#]|$)/u;
const marketLinks = (page) => page.nodes().flatMap((node) => ['href', 'action', 'returnHref'].map((key) => node.props[key])).filter((value) => typeof value === 'string' && TITLE_MARKET.test(value));

void test('R-noah-detail-01/05/07: in phase 1 the detail keeps the chart in the closed glance, offers no buying, and never links to /noah/market', async () => {
  assert.ok(TITLE_MARKET.test('/noah/market?x=1') && !TITLE_MARKET.test('/noah/marketplace'));
  for (const props of [{}, ...SAMPLES.map((top) => ({ top })), { view: 'market' }]) {
    const { page } = mount(pinned({ ownerScope: OWNER, marketPhase: 1, cabins: true }), { props });
    await page.flush();
    assert.deepEqual(marketLinks(page), [], JSON.stringify(props));
    for (const label of ['購入 はい', '購入 いいえ', '取引']) assert.equal(page.find('button', label).length, 0, label);
    if (props.view) continue;
    const glance = page.nodes().find((node) => node.props['data-noah-market-glance'] !== undefined), inside = new Set(page.nodes(glance));
    assert.equal(glance.type, 'details');
    assert.notEqual(glance.props.open, true);
    assert.equal(page.nodes().filter((node) => node.type === 'svg' && !inside.has(node)).length, 0);
  }
});

void test('R-noah-detail-05: the home never links to /noah/market, and the page itself stays', async () => {
  const items = [{ id: 'family-memory', feedbackId: FEEDBACK, name: 'Memory', topic: 'data', external: false, savedIn: [], shape: 1 }];
  for (const mode of ['public', undefined]) {
    const ui = screen({ modules: { './noah-timeline': { default: () => null }, './noah-ready-detail': { default: () => null } }, fetch: async ({ url }) => url === '/api/noah/combinations' ? { body: [] } : { body: { items, total: 1, nextCursor: null, ownerScope: null, firstJobs: [] } } });
    const page = ui.mount('components/noah-home.tsx', mode ? { mode } : {});
    await page.flush();
    assert.ok(page.find('a').length > 0, 'the home was drawn');
    assert.deepEqual(marketLinks(page), []);
  }
  // 台で描かない子（棚・一覧）と、メニューの元も含めて、案内の文字列が無い事を確かめる。第 2 段階で足す時は、段階を見る形にして、この一覧から外す。
  for (const file of ['components/noah-home.tsx', 'components/noah-storefront.tsx', 'components/noah-pin-grid.tsx', 'components/noah-timeline.tsx', 'components/noah-navigation.tsx', 'components/noah-ready-detail.tsx', 'components/noah-detail-template.tsx',
    'components/noah-detail-top.tsx', 'components/noah-market-glance.tsx', 'components/noah-market-detail.tsx', 'components/noah-pin-extras.tsx', 'lib/noah-navigation.ts', 'lib/noah-surface.ts', 'lib/noah-management-routes.ts']) {
    assert.doesNotMatch(read(file), /['"`]\/noah\/market(?:['"`?#/])/u, file);
  }
  assert.match(read('app/noah/market/page.tsx'), /NoahTitleMarket/u);
});

void test('R-noah-detail-04: declared fields are called fields, with the types in the language of the screen', async () => {
  const outputs = ['result（文字）', 'items（一覧・任意）', 'count（数）', 'note（任意）'];
  for (const [locale, expected] of [['ja', '返る項目result（文字） · items（一覧・任意） · count（数） · note（任意）'], ['en', 'Returned fieldsresult (text) · items (list, optional) · count (number) · note (optional)']]) {
    const { page } = mount(marketDetail(true, withTool({ flow: { inputs: [], outputs } })), { locale });
    await page.flush();
    assert.equal(page.text(page.nodes().find((node) => node.props['data-noah-delivery-what'] === 'fields')), expected);
  }
  for (const locale of NOAH_LOCALES.filter((value) => value !== 'ja')) for (const label of outputs) assert.doesNotMatch(noahToolFieldText(label, locale, (text) => noahTranslate(locale, text)), /[ぁ-んァ-ヶ]|文字|一覧|任意|数）/u, `${locale}: ${label}`);
  assert.equal(noahToolFieldText('x（custom）', 'en', (text) => text), 'x (custom)');
});

void test('R-noah-detail-04: a person already connected to an Agent that can no longer be connected keeps the place to receive and to ask', async () => {
  const connection = { id: 'conn-1', state: 'connected', revision: 1, error: null };
  for (const top of SAMPLES) for (const connected of [true, false]) {
    const detail = marketDetail(true, { ownerScope: OWNER, ...(connected ? { connection } : {}) });
    detail.connect = { ...detail.connect, badge: 'blocked' };
    const { page } = mount(detail, { props: { top } });
    await page.flush();
    const asks = page.find('a').some((node) => node.props.href === '#noah-agent-request'), none = page.text().includes('Noah の中では受け取れない');
    assert.deepEqual([asks, none], [connected, !connected], top);
  }
});

void test('共有のカード（作業票 400）: 設定が開いて届いた時だけ、カードと同じ困りごとの 1 行を、どの箱でも名前のすぐ下に 1 回出す。日本語以外では出さない', async () => {
  const shareCard = { title: 'Market Agent：毎回、同じ書類を探す', description: 'd', alt: 'a', image: { id: 'x', v: '3', h: '00000000' }, pain: '毎回、同じ書類を探す。', io: { give: '探す言葉', get: '書類の場所' } };
  const lines = async (extra, options = {}) => {
    const { page } = mount(marketDetail(true, extra), options);
    await page.flush();
    return { pains: page.nodes().filter((node) => node.props['data-noah-card-pain'] !== undefined).map((node) => page.text(node)), text: page.text() };
  };
  assert.deepEqual((await lines({})).pains, []);
  for (const top of ['a', 'b', 'c', 'd']) assert.deepEqual((await lines({ shareCard }, { props: { top } })).pains, ['毎回、同じ書類を探す。'], top);
  assert.deepEqual((await lines({ shareCard: { ...shareCard, pain: null, io: null } })).pains, []);
  assert.deepEqual((await lines({ shareCard }, { locale: 'en' })).pains, []);
});
