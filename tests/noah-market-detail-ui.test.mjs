// 掲載中の Agent の詳細を、予測市場の詳細の並びで出す画面（task 276。設計: docs/noah/spec-276-detail-as-prediction-market.md の 5.5・7.1）。
// 画面の部品を、ブラウザなしで動かす（tests/fixtures/noah/screen.mjs）。390 px・1280 px の寸法は、ブラウザで測る（PR 本文の表）。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';
import { NOAH_MESSAGES } from '../lib/noah-i18n.ts';
import { OWNER_SCOPE_HEADER } from '../lib/owner-intent.ts';
import { pointMarketQuote } from '../lib/noah-point-market.ts';
import { screen } from './fixtures/noah/screen.mjs';
import { MARKET_MODULES, marketDetail, serializeTree } from './fixtures/noah/market-detail.mjs';

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const DETAIL = 'components/noah-ready-detail.tsx';
const NOW = Date.UTC(2026, 10, 21, 3);
const openMarket = (extra = {}) => ({ month: '2027-01', closesAt: Date.UTC(2026, 11, 31, 15), resolvesAt: Date.UTC(2027, 0, 31, 15), outcome: null, open: true,
  yes: 10, no: 0, revision: 1, heldYes: 0, heldNo: 0, threshold: 20, opensAt: Date.UTC(2026, 10, 1), orders: 1, volumeMilli: 5_000,
  history: [{ t: Date.UTC(2026, 10, 1), p: 0.5 }, { t: Date.UTC(2026, 10, 20), p: 0.52 }, { t: NOW, p: 0.52 }], holders: { yes: [10], no: [] },
  activity: [{ side: 'yes', quantity: 10, costMilli: 5_000, placedAt: Date.UTC(2026, 10, 20) }], ...extra });
const reply = (extra = {}) => ({ ownerScope: null, canTrade: false, availableMilli: null, markets: [openMarket()], related: [], ...extra });

// 作業票 297: 掲載中の Agent の詳細は、既定で「一番上の箱」の並びになった。作業票 276 の並びは「市場のページ」（?view=market）に残る。
// ここの試験は、その市場のページを、売り買いの第 2 段階（NOAH_MARKET_PHASE=2 → 詳細の返事の marketPhase: 2）で開いて、前と同じ中身を確かめる。
// view は、掲載していない Agent では効かない（前と同じ並び。2 番目の試験が確かめる）。
function mount(detail, market, options = {}) {
  const { view = 'market', phase = 2, ...rest } = options;
  const shown = detail.listed && phase ? { ...detail, marketPhase: phase } : detail;
  return mountDetail(shown, market, { ...rest, props: { view } });
}
function mountDetail(detail, market, options = {}) {
  const { props = {}, ...rest } = options;
  const ui = screen({ modules: MARKET_MODULES, now: NOW, ...rest, fetch: async (request) => {
    if (request.url.startsWith('/api/noah/intake?')) return { body: detail };
    if (request.url.startsWith('/api/noah/point-market')) return typeof market === 'function' ? market(request) : { body: market };
    return { status: 404, body: { error: '見つかりません。' } };
  } });
  const page = ui.mount(DETAIL, { id: detail.id, initialDetail: detail, ...props });
  return { ui, page };
}
const dialogOf = (page) => page.find('dialog')[0];
/** 下からの板の中のボタン（文か aria-label）を押す。 */
const pressIn = (page, label) => page.press(page.nodes(dialogOf(page)).find((node) => node.type === 'button' && (page.text(node) === label || node.props['aria-label'] === label)));
const sections = (page) => page.nodes().map((node) => node.props['data-noah-market-section']).filter(Boolean);

void test('276: a listed Agent shows the market sections in the order of the design, with the Noah sections below and the connect bar last', async () => {
  const { page } = mount(marketDetail(true), reply());
  await page.flush();
  assert.deepEqual(sections(page), ['title', 'months', 'chart', 'rows', 'rules', 'social', 'connect']);
  const text = page.text();
  // 題名（h1）は 1 つ。市場の部分 → 今の Noah の節（札・使い方・掲載情報）→ 接続の帯の順。
  assert.deepEqual(page.find('h1').map((node) => page.text(node)), ['Market Agent']);
  const order = ['2027-01 に 20 人以上', 'ルール', 'トップホルダー', 'eSIMでの接続が必要', '安全のために', '接続'];
  const at = order.map((word) => text.lastIndexOf(word));
  assert.ok(at.every((index, n) => index >= 0 && (n === 0 || index > at[n - 1])), JSON.stringify(at));
  // 行: 確率・値段のボタン 2 つ。値段は、今 1 口買う時のポイント。
  assert.equal(page.find('button', '購入 はい').length, 1);
  assert.match(text, new RegExp(`購入 はい ${(pointMarketQuote(10, 0, 'yes', 1) / 1000).toFixed(3).replace(/\.?0+$/u, '')} pt`, 'u'));
  // 説明は「市場コンテキスト」に 1 回だけ（「詳細」の節は出さない）。
  assert.equal(text.split('Looks up train timetables and returns the next departures.').length - 1, 1);
  assert.equal(page.find('section').filter((node) => node.props['aria-label'] === '詳細').length, 0);
  // 前の折りたたみ（無料ポイントの予測市場）は無い。
  assert.doesNotMatch(text, /無料ポイントの予測市場/u);
});

void test('276: an Agent that is not listed keeps the detail exactly as before and never reads the market', async () => {
  const before = read('tests/fixtures/noah/unlisted-detail-276.html').trimEnd();
  const { ui, page } = mount(marketDetail(false), reply());
  await page.flush();
  assert.equal(serializeTree([page.nodes()[0]]), before);
  assert.equal(ui.calls.some((call) => call.url.startsWith('/api/noah/point-market')), false);
  assert.equal(sections(page).length, 0);
});

void test('276: without a market the chart says so and the trade button cannot be pressed', async () => {
  const { page } = mount(marketDetail(true), reply({ markets: [] }));
  await page.flush();
  assert.match(page.text(), /まだ市場がありません/u);
  // 狭い幅: 帯の「取引」で、下から板が出る。中の主なボタンは押せない。
  await page.click('取引');
  const dialog = dialogOf(page);
  assert.ok(dialog);
  assert.equal(dialog.props.open, true);
  assert.equal(dialog.props['aria-modal'], 'true');
  const inside = page.nodes(dialog).filter((node) => node.type === 'button' && page.text(node) === 'まだ市場がありません');
  assert.equal(inside.length, 1);
  assert.equal(inside[0].props.disabled, true);
  assert.match(page.text(dialog), /このAgentで売買できる市場はまだありません。/u);
  await pressIn(page, '閉じる');
  assert.equal(page.find('dialog').length, 0);
});

void test('276: signed out, the eSIM sentence shows and the trade button stays off', async () => {
  const { page } = mount(marketDetail(true), reply());
  await page.flush();
  await page.click('購入 はい');
  const dialog = dialogOf(page);
  assert.match(page.text(dialog), /参加には利用権を確認できるeSIM接続が必要です。/u);
  const trade = page.nodes(dialog).find((node) => node.type === 'button' && page.text(node) === '取引');
  assert.equal(trade.props.disabled, true);
});

void test('276: when the reply to an order is lost, the button checks the same order with the same ID', async () => {
  let posts = 0;
  const signed = reply({ ownerScope: 'scope-a', canTrade: true, availableMilli: 1_000_000 });
  const { ui, page } = mount(marketDetail(true), (request) => {
    if (request.method !== 'POST') return { body: signed };
    posts += 1;
    return posts === 1 ? { status: 503, body: { error: 'unavailable' } } : { body: { recorded: true } };
  });
  await page.flush();
  await page.click('購入 はい');
  await page.click('+5');
  await pressIn(page, '取引');
  const first = ui.calls.filter((call) => call.method === 'POST');
  assert.equal(first.length, 1);
  assert.deepEqual(first[0].body, { id: first[0].body.id, month: '2027-01', side: 'yes', quantity: 5, revision: 1, costMilli: pointMarketQuote(10, 0, 'yes', 5) });
  assert.equal(first[0].headers[OWNER_SCOPE_HEADER], 'scope-a');
  assert.match(page.text(), /接続を確認できませんでした。/u);
  // 行のボタンも、口数の欄も、送り直しの間は変えられない。
  assert.equal(page.find('button', '購入 はい')[0].props.disabled, true);
  await pressIn(page, '同じ注文の結果を確認');
  const both = ui.calls.filter((call) => call.method === 'POST');
  assert.equal(both.length, 2);
  assert.deepEqual(both[1].body, first[0].body);
  assert.match(page.text(), /注文を記録しました。/u);
  assert.equal(page.find('button', '同じ注文の結果を確認').length, 0);
});

void test('276: the related markets link to other Agents, and the holders and activity never name anybody', async () => {
  const { page } = mount(marketDetail(true), reply({ related: [{ agentRef: 'io.other/agent', name: 'Other Agent', yes: 30, no: 0 }] }));
  await page.flush();
  const link = page.find('a').find((node) => page.text(node).includes('Other Agent'));
  assert.equal(link.props.href, '/noah/ready/agent?id=io.other%2Fagent');
  assert.match(page.text(), /1 位10 口/u);
  assert.match(page.text(), /買い · はい · 10 口 · 5 pt/u);
});

void test('276: no screen, comment or style name carries the reference company name, and every literal text is translated', () => {
  const files = ['components/noah-market-detail.tsx', 'components/noah-market-ticket.tsx', 'components/noah-market-chart.tsx', 'components/noah-market-detail.module.css',
    'lib/noah-market-view.ts', 'lib/noah-i18n-market-detail.ts', 'components/noah-detail-template.tsx', 'components/noah-ready-detail.tsx'];
  // 名前は文字を分けて書く（この試験のファイル自身にも、名前をそのまま書かない）。
  const name = new RegExp(['poly', 'market'].join(''), 'iu');
  for (const file of files) assert.doesNotMatch(read(file), name, file);
  for (const file of files.filter((path) => path.endsWith('.tsx'))) {
    const source = ts.createSourceFile(file, read(file), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const visit = (node) => {
      if (ts.isCallExpression(node) && node.expression.getText(source) === 't' && ts.isStringLiteral(node.arguments[0])) assert.ok(NOAH_MESSAGES[node.arguments[0].text], `${file}: ${node.arguments[0].text}`);
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  // 動きは、動きを減らす設定の時に止める。
  assert.match(read('components/noah-market-detail.module.css'), /@media \(prefers-reduced-motion: reduce\)/u);
});

void test('market actions reserve 44px on the control, including unavailable trades', () => {
  const css = read('components/noah-market-detail.module.css');
  assert.match(css, /\.root \.hit \{[^}]*min-width: 44px[^}]*min-height: 44px/u);
  assert.match(css, /\.root \.trade \{[^}]*min-height: 44px/u);
  assert.doesNotMatch(css, /\.root \.(?:actionTab|quickButton|tab|range|chip|more) \{[^}]*min-(?:height|width): (?:0 |[1-3]\dpx)/u);
});
