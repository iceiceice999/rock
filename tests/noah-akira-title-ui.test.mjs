// 名義の売り買いの画面と、銀行振込の押す所（task 217 の手順 11・13、task 221 の 3.4 の 8）。
// 画面の file を文字として読む確かめと、試験の台で部品を動かす確かめ。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { NOAH_MESSAGES } from '../lib/noah-i18n.ts';
import { screen } from './fixtures/noah/screen.mjs';
import * as ownerIntent from '../lib/owner-intent.ts';

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const title = read('components/noah-akira-title.tsx');
const operator = read('components/noah-akira-operator.tsx');
const modules = { '@/lib/owner-intent': ownerIntent, 'next/link': { default: (props) => props.children }, 'lucide-react': { Wallet: () => null } };

void test('the title screen has no place to type a bank account number, and shows no returns, valuations or forecasts', () => {
  for (const text of [title, operator]) {
    assert.equal(/name=["']account|口座番号/u.test(text), false, '口座の番号を入れる欄が無い');
    for (const word of ['利回り', '評価額', '見込み', '予想', '平均', '目標', '元を取る']) assert.equal(text.includes(word), false, word);
  }
  // 入力欄は、値段・手付・Agent の選択・同意の印だけ。
  assert.equal([...title.matchAll(/<input /gu)].length, 4);
  assert.match(title, /代金は、買い手が売り手へ、銀行振込で直接払います。Noah は代金を預かりません。振込先は、2 人で確かめてください。/u);
  assert.match(title, /Noah の画面に、口座の番号を入れないでください。/u);
});

void test('every Japanese text on the title screen is translated, and no rate or minimum is written into the file', () => {
  const texts = [...title.matchAll(/'([^'\n]*[ぁ-んァ-ン一-龥][^'\n]*)'/gu)].map((m) => m[1]);
  assert.ok(texts.length > 30);
  for (const text of texts) assert.ok(NOAH_MESSAGES[text], `訳が無い: ${text}`);
  for (const number of ['16', '1600', '5,000', '5000', '50,000', '3%']) {
    for (const text of texts) assert.equal(text.includes(number), false, `${text} に ${number}`);
  }
  assert.equal(/>[^<{]*[ぁ-んァ-ン一-龥][^<{]*</u.test(title.replace(/\/\*\*[\s\S]*?\*\//gu, '').replace(/\/\/.*$/gmu, '')), false, 'JSX に日本語を直接書いていない');
});

const LIMITS = {
  capDefaultMinor: 3000, capMaxMinor: 30000, thresholdMinor: 1000, minChargeMinor: 50, graceDays: 14, payoutMinMinor: 3000,
  payerTerms: 'akira-payer-1', payoutTerms: 'akira-payout-1', payoutStripeMonthlyMinor: 200, payoutStripePerPayoutMinor: 250,
  payoutStripeBps: 25, payoutBankFeeMinor: 0, bankFromMinor: 50000, brokerFeeBps: 1600, brokerFeeMinMinor: 5000,
  brokerFeeTiers: [{ upToMinor: null, bps: 1600 }], brokerFeePayer: 'seller',
};
const ME = { balanceMinor: 0, offset: true, capMinor: 0, usageThisMonthMinor: 0, unpaidMinor: 0, method: null, restricted: false, payoutMinMinor: null, payoutAgreed: false, payoutQuote: null };
const STATEMENT = (id, collectMinor, state, waiting = null) => ({ id, cause: 'instant', month: null, lineCount: 1, totalMinor: collectMinor, offsetMinor: 0, collectMinor, state, dueAt: Date.UTC(2026, 11, 19), createdAt: Date.UTC(2026, 11, 11), waiting });
const FEE_ID = '00000000-0000-4000-8000-000000000090';
const SMALL_ID = '00000000-0000-4000-8000-000000000049';
const WAIT_ID = '00000000-0000-4000-8000-000000000060';
const TRADE_ID = '00000000-0000-4000-8000-0000000000aa';
const FACTS = { agentRef: 'tool-a', months: [{ month: '2026-11', creatorShareMinor: 120000 }], paidLines: 40, refundedLines: 1, disputes: 0, ownerSince: Date.UTC(2026, 0, 5), feeMinor: 480000, feePayer: 'seller', sellerGetsMinor: 2520000, buyerPaysMinor: 3000000 };
const OPEN = (extra = {}) => ({
  open: true, realm: 'test', merchant: null, payoutOpen: false, limits: LIMITS, ownerScope: 'scope-a', me: ME, openLines: [], payouts: [],
  statements: [STATEMENT(FEE_ID, 90000, 'open'), STATEMENT(SMALL_ID, 49999, 'open'), STATEMENT(WAIT_ID, 60000, 'collecting', 'bank')],
  titleOpen: true, trades: [{ id: TRADE_ID, agentRef: 'tool-a', priceMinor: 3000000, state: 'deposit_received', role: 'seller', next: null }], titles: ['tool-a'],
  ...extra,
});

void test('bank transfer is offered from the amount in limits, and a waiting transfer can be cancelled', async () => {
  const ui = screen({ modules, fetch: async (request) => (request.method === 'POST' ? { body: { result: { statement: { id: WAIT_ID, state: 'past_due' } } } } : { body: OPEN() }) });
  const page = ui.mount('components/noah-akira-money.tsx', {});
  await page.flush();
  assert.equal(page.find('button', '銀行振込で払う').length, 1, '49,999 円の明細には、銀行振込を出さない');
  await page.click('銀行振込で払う');
  assert.deepEqual(ui.calls.find((call) => call.method === 'POST').body, { action: 'pay', statement: FEE_ID, method: 'bank' });
  assert.match(page.text(), /振込を待っています。/u);
  await page.click('振込をやめる');
  assert.deepEqual(ui.calls.filter((call) => call.method === 'POST').pop().body, { action: 'pay.cancel', statement: WAIT_ID });
  assert.equal(ui.calls.filter((call) => call.method === 'GET' && call.url === '/api/noah/akira').length, 2, '取り消した後に、画面の数を読み直す');
});

void test('closed: no title box when titleOpen is false', async () => {
  const ui = screen({ modules, fetch: async () => ({ body: OPEN({ titleOpen: false, trades: undefined, titles: undefined }) }) });
  const page = ui.mount('components/noah-akira-money.tsx', {});
  await page.flush();
  assert.doesNotMatch(page.text(), /名義の売り買い|売りに出す/u);
});

void test('offer: the fee rule comes from limits, the fee and facts come from the quote, and offering needs consent', async () => {
  const quote = { agentRef: 'tool-a', priceMinor: 3000000, depositMinor: 600000, feeMinor: 480000, feePayer: 'seller', facts: FACTS, terms: 'akira-title-1' };
  const ui = screen({ modules, fetch: async (request) => {
    if (request.url.includes('titleQuote=')) return { body: { quote } };
    if (request.method === 'POST') return { body: { trade: { id: TRADE_ID } } };
    return { body: OPEN() };
  } });
  const page = ui.mount('components/noah-akira-money.tsx', {});
  await page.flush();
  const text = page.text();
  assert.match(text, /代金は、買い手が売り手へ、銀行振込で直接払います。/u);
  assert.match(text, /Noah の画面に、口座の番号を入れないでください。/u);
  assert.match(text, /仲介の手数料（売り手が払います）: 代金の 16%。最低 [￥¥]5,000。/u);
  assert.match(text, /手数料は、買い手が残金を送る前に、払います。/u);
  assert.match(text, /手付は、手数料より多い額をおすすめします。/u);
  assert.match(text, /手付を受け取りました/u);
  const [price, deposit] = page.nodes().filter((node) => node.type === 'input' && node.props.inputMode === 'numeric').slice(0, 2);
  await page.change(price, '3000000');
  await page.change(deposit, '600000');
  await page.click('手数料と重要な事の紙を確かめる');
  assert.ok(ui.calls.some((call) => call.url === '/api/noah/akira?titleQuote=tool-a&price=3000000&deposit=600000'));
  assert.match(page.text(), /この売り買いでは [￥¥]480,000。/u);
  assert.match(page.text(), /手数料: [￥¥]480,000（売り手が払う）。売り手の手取り: [￥¥]2,520,000。/u);
  assert.throws(() => { const [button] = page.find('button', '売りに出す').filter((node) => page.text(node) === '売りに出す'); if (button.props.disabled) throw Error('disabled'); });
  const [consent] = page.find('label', '重要な事の紙と、上の条件を読みました');
  const box = [consent.props.children].flat().find((child) => child?.type === 'input');
  box.props.onChange({ target: { checked: true } });
  page.render();
  await page.flush();
  const [offer] = page.find('button', '売りに出す').filter((node) => page.text(node) === '売りに出す');
  await page.press(offer);
  assert.deepEqual(ui.calls.filter((call) => call.method === 'POST').pop().body, { action: 'title.offer', agentRef: 'tool-a', priceMinor: 3000000, depositMinor: 600000, terms: 'akira-title-1' });
  assert.ok(ui.visits.some((href) => href.endsWith(`&trade=${TRADE_ID}`)));
});

const TRADE = (extra = {}) => ({
  id: TRADE_ID, agentRef: 'tool-a', priceMinor: 3000000, depositMinor: 600000, feeMinor: 480000, feePayer: 'seller', state: 'deposit_received', frozenFrom: null,
  role: 'buyer', facts: FACTS, factsDigest: 'digest', terms: 'akira-title-1', feeState: 'billed', feeStatementId: null, next: null, ...extra,
});

void test('one trade: buyer is told to wait for the fee, then may send the rest; seller is asked to pay the fee', async () => {
  let current = TRADE();
  const ui = screen({ modules, search: `?view=money&trade=${TRADE_ID}`, fetch: async (request) => {
    if (request.url.startsWith('/api/noah/akira?trade=')) return { body: current };
    if (request.method === 'POST') return { body: { trade: { ...current, state: 'balance_sent', next: null } } };
    return { body: OPEN() };
  } });
  const page = ui.mount('components/noah-akira-money.tsx', {});
  await page.flush();
  assert.match(page.text(), /売り手が Noah の手数料を払うまで、残金を送らないでください。/u);
  assert.doesNotMatch(page.text(), /残金を送りました$/u);
  assert.equal(page.find('button', '止めて、運営に相談する').length, 1);

  current = TRADE({ state: 'fee_paid', next: 'title.balance.sent' });
  const paid = screen({ modules, search: `?view=money&trade=${TRADE_ID}`, fetch: async (request) => {
    if (request.url.startsWith('/api/noah/akira?trade=')) return { body: current };
    if (request.method === 'POST') return { body: { trade: { ...current, state: 'balance_sent', next: null } } };
    return { body: OPEN() };
  } });
  const after = paid.mount('components/noah-akira-money.tsx', {});
  await after.flush();
  assert.match(after.text(), /売り手が、Noah の手数料を払いました。残金を送れます。/u);
  await after.click('残金を送りました');
  assert.deepEqual(paid.calls.filter((call) => call.method === 'POST').pop().body, { action: 'title.balance.sent', trade: TRADE_ID });

  current = TRADE({ role: 'seller', feeStatementId: FEE_ID });
  const seller = screen({ modules, search: `?view=money&trade=${TRADE_ID}`, fetch: async (request) => (request.url.startsWith('/api/noah/akira?trade=') ? { body: current } : { body: OPEN() }) });
  const own = seller.mount('components/noah-akira-money.tsx', {});
  await own.flush();
  assert.match(own.text(), /手数料 [￥¥]480,000 を、払ってください。/u);
  assert.equal(own.find('a', '今すぐ払う').length, 1);
});

void test('offer: with no minimum fee (0), the fee rule does not show a minimum, in Japanese and English', async () => {
  const body = OPEN({ limits: { ...LIMITS, brokerFeeMinMinor: 0 } });
  const ui = screen({ modules, fetch: async () => ({ body }) });
  const page = ui.mount('components/noah-akira-money.tsx', {});
  await page.flush();
  assert.match(page.text(), /仲介の手数料（売り手が払います）: 代金の 16%。/u);
  assert.doesNotMatch(page.text(), /最低 [￥¥]0/u);
  assert.doesNotMatch(page.text(), /仲介の手数料[^。]*。[^。]*最低/u);
  const english = screen({ modules, locale: 'en', fetch: async () => ({ body }) });
  const en = english.mount('components/noah-akira-money.tsx', {});
  await en.flush();
  assert.match(en.text(), /Brokerage fee \(paid by the seller\): /u);
  assert.match(en.text(), /Brokerage fee \(paid by the seller\): 16% of the price\.The fee/u, "the minimum sentence is not shown");
});
