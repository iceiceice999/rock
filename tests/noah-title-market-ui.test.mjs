// 名義の売り場の画面（codex/tasks/222 の 3 章の表の 4 行目。設計は docs/noah/agent-market.md の 7.2・7.3）。
// 画面の file を文字として読む確かめと、試験の台で部品を動かす確かめ。390 px・1280 px で開く確かめは、ブラウザのある所で行う（この台は CSS を見ない）。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { NOAH_MESSAGES } from '../lib/noah-i18n.ts';
import { screen } from './fixtures/noah/screen.mjs';
import * as ownerIntent from '../lib/owner-intent.ts';

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const market = read('components/noah-title-market.tsx');
const css = read('components/noah-akira-money.module.css');
const modules = { '@/lib/owner-intent': ownerIntent, 'next/link': { default: (props) => props.children }, './noah-akira-title': { default: (props) => props.tradeId } };
const BOX = 'components/noah-title-market.tsx#NoahTitleBox';
const REF = 'noah.rich-agent';
const HANDOVER = { work: '毎週見直した。', keys: '無い。', weak: '英語に弱い。', reason: '' };

function boxScreen(reply) {
  const ui = screen({ modules, fetch: async (request) => (request.method === 'POST' ? { body: { box: reply, trade: { id: 'trade-1' } } } : typeof reply === 'number' ? { status: reply, body: { error: '見つかりません。' } } : { body: reply }) });
  return ui;
}

void test('the market screen has no account number field, and no returns, valuations or forecasts; every text is translated', () => {
  assert.equal(/name=["']account|口座番号/u.test(market), false);
  for (const word of ['利回り', '評価額', '見込み', '予想', '平均', '目標', '元を取る']) assert.equal(market.includes(word), false, word);
  assert.match(market, /代金は、買い手が売り手へ、銀行振込で直接払います。Noah は代金を預かりません。/u);
  assert.match(market, /ここに出ている数は、今までの記録です。これからの入金を、約束する物ではありません。/u);
  const texts = [...market.matchAll(/'([^'\n]*[ぁ-んァ-ン一-龥][^'\n]*)'/gu)].map((m) => m[1]);
  assert.ok(texts.length > 40);
  for (const text of texts) assert.ok(NOAH_MESSAGES[text], `訳が無い: ${text}`);
  // 押す所は 44px 以上（同じ CSS の primary・secondary・入力欄）。棒の並びは 12 本で、幅に合わせて縮む。
  assert.match(css, /\.primary, \.secondary \{ min-height: 44px;/u);
  assert.match(css, /\.bars \{[^}]*grid-template-columns: repeat\(12, minmax\(0, 1fr\)\)/u);
  // 一覧の画面は、検索に出さない。
  assert.match(read('app/noah/market/page.tsx'), /robots: \{ index: false, follow: false \}/u);
});

void test('closed: the box shows nothing and the list says the market is not open', async () => {
  const page = boxScreen(404).mount(BOX, { agentRef: REF, lazy: false });
  await page.flush();
  assert.equal(page.text(), '');
  // 詳細の画面に置く時（lazy）は、場所が見えるまで、入口を読まない。
  const lazy = boxScreen({ agentRef: REF, state: 'ask', mine: false, askMinor: 1, depositMinor: 0, ownerScope: null });
  const idle = lazy.mount(BOX, { agentRef: REF });
  await idle.flush();
  assert.equal(lazy.calls.length, 0);
  assert.equal(idle.text(), '');
  const list = boxScreen(404).mount('components/noah-title-market.tsx', {});
  await list.flush();
  assert.match(list.text(), /売り場は、まだ開いていません。/u);
});

void test('below: only the owner sees which conditions are missing, with the numbers that are short', async () => {
  const page = boxScreen({
    agentRef: REF, state: 'below', mine: true, ownerScope: 'scope-a', checks: [
      { key: 'inside', ok: true, text: '入金は、全部 Noah の帳簿を通っています。' },
      { key: 'months', ok: false, text: '記録が、あと 4 か月要ります（今 8 か月）。' },
      { key: 'buyers', ok: false, text: '買い手が、あと 3 人要ります（今 7 人）。' },
      { key: 'value', ok: false, text: '試算の評価額が、まだ届いていません。' },
    ],
  }).mount(BOX, { agentRef: REF, lazy: false });
  await page.flush();
  const text = page.text();
  assert.match(text, /記録が、あと 4 か月要ります（今 8 か月）。/u);
  assert.match(text, /買い手が、あと 3 人要ります（今 7 人）。/u);
  assert.match(text, /届いている条件: 1 \/ 4/u);
  assert.equal(page.find('button').length, 0);
});

void test('ready: the owner lists with a price, a deposit and the handover sheet', async () => {
  const first = { agentRef: REF, state: 'ready', mine: true, ownerScope: 'scope-a', checks: [], wants: [] };
  let served = false;
  const screenUi = screen({ modules, fetch: async (request) => {
    if (request.method === 'POST') return { body: { box: { agentRef: REF, state: 'ask', mine: true, askMinor: 4_000_000, depositMinor: 800_000, handover: HANDOVER, wants: [] } } };
    served = true;
    return { body: first };
  } });
  const page = screenUi.mount(BOX, { agentRef: REF, lazy: false });
  await page.flush();
  assert.ok(served);
  assert.match(page.text(), /売りに出せます。/u);
  const [price, deposit] = page.nodes().filter((node) => node.type === 'input' && node.props.inputMode === 'numeric');
  price.props.onChange({ target: { value: '4000000' } });
  page.render();
  deposit.props.onChange({ target: { value: '800000' } });
  page.render();
  const areas = page.nodes().filter((node) => node.type === 'textarea');
  assert.equal(areas.length, 4);
  for (const [index, value] of ['毎週見直した。', '無い。', '英語に弱い。', ''].entries()) {
    page.nodes().filter((node) => node.type === 'textarea')[index].props.onChange({ target: { value } });
    page.render();
  }
  await page.click('売りに出す');
  const sent = screenUi.calls.find((call) => call.method === 'POST');
  assert.deepEqual(sent.body, { action: 'title.list', agentRef: REF, mode: 'ask', askMinor: 4_000_000, depositMinor: 800_000, handover: HANDOVER });
  assert.equal(sent.headers[ownerIntent.OWNER_SCOPE_HEADER], 'scope-a');
  assert.match(page.text(), /言い値: [￥¥]4,000,000/u);
  assert.match(page.text(), /書いていません/u);
});

void test('ask, open and trading: the box changes with the state, and nobody sees who made an offer', async () => {
  const ask = boxScreen({ agentRef: REF, state: 'ask', mine: false, askMinor: 4_000_000, depositMinor: 800_000, handover: HANDOVER, myWant: null, ownerScope: 'scope-b' }).mount(BOX, { agentRef: REF, lazy: false });
  await ask.flush();
  assert.equal(ask.find('button', '買いたい').length, 1);
  assert.match(ask.text(), /代金は、買い手が売り手へ、銀行振込で直接払います。/u);
  const open = boxScreen({ agentRef: REF, state: 'open', mine: false, handover: null, myWant: null, ownerScope: 'scope-b' }).mount(BOX, { agentRef: REF, lazy: false });
  await open.flush();
  assert.match(open.text(), /この Agent の持ち主は、買いたい人からの申し出を受けています。/u);
  assert.equal(open.find('button', '買いたいと伝える').length, 1);
  const owner = boxScreen({ agentRef: REF, state: 'open', mine: true, handover: null, wants: [{ id: 'w1', priceMinor: 3_700_000, createdAt: Date.UTC(2026, 11, 1), expired: false }], ownerScope: 'scope-a' }).mount(BOX, { agentRef: REF, lazy: false });
  await owner.flush();
  assert.match(owner.text(), /届いた申し出/u);
  assert.equal(owner.find('button', '受ける').length, 1);
  assert.equal(owner.find('button', '断る').length, 1);
  const trading = boxScreen({ agentRef: REF, state: 'trading', mine: false, myWant: null, ownerScope: 'scope-b' }).mount(BOX, { agentRef: REF, lazy: false });
  await trading.flush();
  assert.match(trading.text(), /売り買いが進んでいます。/u);
  assert.equal(trading.find('button').length, 0);
});

void test('list: three sort orders, no operator picks, past records only', async () => {
  const cards = [{ agentRef: REF, name: '見本の Agent', topic: 'work', mode: 'ask', askMinor: 4_000_000, depositMinor: 0, listedAt: 1, months: [{ month: '2026-11', titleMinor: 150_000 }], tenureMonths: 12, buyersBand: 'up_to_10' }];
  const ui = screen({ modules, fetch: async () => ({ body: { sort: 'new', listings: cards } }) });
  const page = ui.mount('components/noah-title-market.tsx', {});
  await page.flush();
  const text = page.text();
  for (const label of ['新しい順', '続いた月数の長い順', '言い値の安い順']) assert.equal(page.find('button', label).length, 1, label);
  assert.match(text, /見本の Agent/u);
  assert.match(text, /買い手は 10 人まで/u);
  assert.doesNotMatch(text, /おすすめ/u);
  await page.click('言い値の安い順');
  assert.ok(ui.calls.some((call) => call.url === '/api/noah/akira?market=price'));
});

void test('the Agent detail opens the returned trade inside its own listing', async () => {
  const ui = boxScreen({ agentRef: REF, state: 'ask', mine: false, askMinor: 4_000_000, depositMinor: 800_000, ownerScope: 'scope-b' });
  const page = ui.mount(BOX, { agentRef: REF, lazy: false, inlineTrade: true });
  await page.flush();
  await page.click('買いたい');
  assert.match(page.text(), /trade-1/u);
  assert.deepEqual(ui.calls.find((call) => call.method === 'POST').body, { action: 'title.buy', agentRef: REF });
  await page.click('閉じる');
  assert.doesNotMatch(page.text(), /trade-1/u);
});
