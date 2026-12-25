// 会社が受け取るお金の決まり（審議の記録 noah-fees の R-noah-fees-01〜04。W-noah-fees-1・3・4・7）。
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

import { akiraFixture } from './fixtures/noah/akira.mjs';
import {
  OPERATOR_REVENUE_KINDS, SUPPORT_TAKE_BPS, TITLE_SALE_FEE_BPS, TITLE_SALE_FEE_MIN_MINOR, TITLE_SALE_FEE_PAYER, USAGE_TAKE_BPS,
} from '../lib/noah-fee-policy.ts';
import { AKIRA_DECIDED, AKIRA_MAX_AMOUNT_MINOR, akiraRulesForTest, parseAkiraRules } from '../lib/noah-akira-config.ts';
import {
  AKIRA_LINE_KINDS, AKIRA_LINE_REVENUE, akiraBrokerFeeTiered, akiraLineageSplit, akiraTestFee,
} from '../lib/noah-akira.ts';
import { AKIRA_LINEAGE_OWNERS_MAX, AKIRA_TITLE_TERMS, akiraTitlePrice } from '../lib/noah-akira-title.ts';

const MONTH = '2026-12';
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const CLOSED = /2026-12-21 の決定で使わない/u;

void test('the policy holds the decided numbers, and the Akira rules read them', () => {
  assert.deepEqual([...OPERATOR_REVENUE_KINDS], ['product_price', 'esim_fee', 'title_sale_fee']);
  assert.deepEqual([TITLE_SALE_FEE_BPS, TITLE_SALE_FEE_PAYER, TITLE_SALE_FEE_MIN_MINOR, USAGE_TAKE_BPS, SUPPORT_TAKE_BPS], [1_600, 'seller', 0, 0, 0]);
  assert.equal(AKIRA_DECIDED.takeBps, USAGE_TAKE_BPS);
  assert.equal(AKIRA_DECIDED.brokerFeeBps, TITLE_SALE_FEE_BPS);
  assert.deepEqual(AKIRA_DECIDED.brokerFeeTiers, [{ upToMinor: null, bps: TITLE_SALE_FEE_BPS }]);
  assert.equal(AKIRA_DECIDED.brokerFeePayer, TITLE_SALE_FEE_PAYER);
  assert.equal(AKIRA_DECIDED.brokerFeeMinMinor, TITLE_SALE_FEE_MIN_MINOR);
  // 数字を 2 か所に書かない。
  const config = read('lib/noah-akira-config.ts');
  assert.doesNotMatch(config, /\b1_?600\b/u);
  assert.match(config, /takeBps: USAGE_TAKE_BPS,/u);
});

const PRODUCT = 'company-agent';
const facts = { agent: async (ref) => ({ companyRun: ref === PRODUCT, maker: null }), laterBy: async () => [] };
const count = (f) => f.sql.prepare('SELECT COUNT(*) AS n FROM noah_akira_lines').get().n;
async function open(t) {
  const f = akiraFixture(t, { agentFacts: facts });
  f.method('payer');
  await f.post('payer', { action: 'settings', capMinor: 5_000 });
  const line = (kind, extra = {}) => f.operator({ action: 'line.add', ownerId: 'payer', kind, amount: 100, reference: `kind-${kind}`, label: kind, month: MONTH, instant: true, ...extra });
  return { f, line };
}
const refused = (answer, note) => { assert.equal(answer.status, 409, note); assert.match(answer.body.error, CLOSED, note); };

void test('every line the operator can add that pays the company has one of the three revenue kinds', async (t) => {
  const { f, line } = await open(t);
  const extra = { purchase: { agentRef: `${PRODUCT}@1.0.0` }, plan: { reference: `plan:esim:payer:${MONTH}`, detail: { terms: 't-1', agreedAt: 1 } } };
  const accepted = [];
  for (const kind of AKIRA_LINE_KINDS) {
    const answer = await line(kind, extra[kind]);
    if (answer.status === 200) accepted.push(answer.body.line.revenueKind);
    else if (kind === 'broker_fee') { assert.equal(answer.status, 409); assert.match(answer.body.error, /名義の売り買いからだけ/u); }
    else { refused(answer, kind); assert.equal(AKIRA_LINE_REVENUE[kind], null); }
  }
  assert.deepEqual(new Set(accepted), new Set(['product_price', 'esim_fee']));
  assert.equal(count(f), 2);
  // 仲介の手数料の名前を借りて、ほかの請求を通せない。
  assert.equal((await line('broker_fee', { label: 'クラウドを使った分 12/1' })).status, 409);
  assert.equal(count(f), 2);
  // 3 つ目の名目は、本物の売り買いからだけ書かれる。
  await f.store.addLine({ ownerId: 'fan', kind: 'purchase', amountMinor: 1_000, reference: 'first', label: '買い切り', month: MONTH, creatorOwnerId: 'seller', agentRef: 'noah.agent-x', instant: true });
  const { trade } = (await f.post('seller', { action: 'title.offer', agentRef: 'noah.agent-x', priceMinor: 1_000, depositMinor: 0, terms: AKIRA_TITLE_TERMS })).body;
  assert.equal((await f.post('buyer', { action: 'title.agree', trade: trade.id, factsDigest: trade.factsDigest, terms: trade.terms })).status, 200);
  const fee = f.sql.prepare("SELECT kind, amount_minor FROM noah_akira_lines WHERE reference=?").get(`broker:${trade.id}`);
  assert.equal(fee.amount_minor, 160);
  assert.deepEqual(new Set([...accepted, AKIRA_LINE_REVENUE[fee.kind]]), new Set(OPERATOR_REVENUE_KINDS));
});

void test('only non-eSIM plans and cloud_usage are closed, also for the operator, and nothing is written', async (t) => {
  const { f, line } = await open(t);
  const plan = (planKey) => f.operator({ action: 'plan.accrue', ownerId: 'payer', planKey, month: MONTH, amount: 800, label: '月額', consent: { terms: 't-1', agreedAt: 1 } });
  for (const key of ['noah-pro', 'esimx', 'ESIM', null]) refused(await plan(key), String(key));
  refused(await f.operator({ action: 'usage.add', ownerId: 'payer', kind: 'cloud_usage', day: '2026-12-01', used: 10, label: '使った分' }));
  refused(await line('cloud_usage'));
  // 月額は line.add でも、plan.accrue と同じ鍵の確かめを通る。
  for (const reference of ['pro-1', `plan:noah-pro:payer:${MONTH}`]) refused(await line('plan', { reference, label: 'Noah Pro monthly' }), reference);
  assert.equal((await line('plan', { reference: `plan:esim:someone:${MONTH}` })).status, 400);
  // 作者のいない行は、代金の全部が会社に入る。
  for (const creatorOwnerId of [undefined, null, '', ' ']) refused(await line('agent_usage', { creatorOwnerId }), String(creatorOwnerId));
  assert.equal(count(f), 0);
  assert.equal((await f.post('payer', { action: 'usage.add' })).status, 404, '運営でない人には、入口も見せない');
  // eSIM の月額は残る。2 つの入口から足しても 1 行。
  assert.equal((await plan('esim')).body.ok, true);
  assert.equal((await plan('esim')).body.duplicate, true);
  assert.equal((await line('plan', { reference: `plan:esim:payer:${MONTH}`, amount: 800, label: '月額', instant: false, detail: { planKey: 'esim', terms: 't-1', agreedAt: 1 } })).body.duplicate, true);
  assert.equal(count(f), 1);
});

void test('a closed charge cannot be renamed to a purchase without a creator', async (t) => {
  const { f, line } = await open(t);
  refused(await line('purchase', { label: 'クラウドを使った分 12/1' }), '見直しで見つかった抜け道');
  refused(await line('purchase', { label: '商品' }), '何の製品か分からない');
  refused(await line('purchase', { label: '商品', agentRef: 'user-agent' }), '会社の製品ではない');
  refused(await line('purchase', { label: 'クラウドを使った分 12/1', agentRef: 'user-agent' }), '名前を変えても、番号で断る');
  assert.equal(count(f), 0);
  assert.equal((await line('purchase', { label: '月額家計簿Agent 買い切り', agentRef: PRODUCT })).status, 200, '会社の本物の製品は、名前の言葉で断らない');
  const bare = akiraFixture(t);
  refused(await bare.operator({ action: 'line.add', ownerId: 'payer', kind: 'purchase', amount: 100, reference: 'own-1', label: '商品', month: MONTH, agentRef: PRODUCT, instant: true }), '確かめる口が無い時は断る');
  assert.equal((await line('purchase', { label: '商品', reference: 'buy-1', agentRef: 'user-agent', creatorOwnerId: 'maker' })).status, 200, '作った人のいる買い切りは今までどおり');
});

void test('agent_usage goes from the entry to the maker as before: 482 of 500, 0 for the company, one line for two sends', async (t) => {
  for (const send of [
    (f) => f.operator({ action: 'line.add', ownerId: 'payer', kind: 'agent_usage', amount: 500, reference: 'use-1', label: '使った分', month: MONTH, creatorOwnerId: 'maker', agentRef: 'tool-a' }),
    (f) => f.operator({ action: 'usage.add', ownerId: 'payer', kind: 'agent_usage', day: '2026-12-01', used: 500, label: '使った分', creatorOwnerId: 'maker', agentRef: 'tool-a' }),
  ]) {
    const { f } = await open(t);
    assert.equal((await send(f)).status, 200);
    assert.equal((await send(f)).body.duplicate, true);
    assert.equal(count(f), 1);
    const formed = await f.store.formStatement({ ownerId: 'payer', cause: 'threshold' });
    assert.equal((await f.operator({ action: 'collect', statement: formed.statement.id, rail: 'akira_test' })).status, 200);
    assert.equal(f.balances()['person:maker'], 482);
    assert.equal(f.balances().company, 0);
    assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM noah_akira_moves WHERE kind='market_take'").get().n, 0);
  }
});

void test('settling usage, a one-time sale and a support books 0 for the operator; its own product, eSIM and title fee are booked', async (t) => {
  const f = akiraFixture(t);
  f.method('payer');
  await f.store.saveSettings('payer', { capMinor: 5_000 });
  const add = async (kind, reference, extra = {}) => {
    const added = await f.store.addLine({ ownerId: 'payer', kind, amountMinor: 999, reference, label: reference, month: MONTH, instant: true, ...extra });
    assert.equal(added.ok, true, reference);
    const formed = await f.store.formStatement({ ownerId: 'payer', cause: 'instant', lineIds: [added.line.id], offset: false });
    await f.store.simulateCollection(formed.statement.id);
    // 決済の実費の分担（psp_share）は、決済の会社へ渡す実費。会社の売上ではないので、別に見る。
    const booked = f.sql.prepare("SELECT COALESCE(SUM(amount_minor), 0) AS n FROM noah_akira_moves WHERE line_id=? AND to_account='company' AND kind<>'psp_share'").get(added.line.id).n;
    const share = f.sql.prepare("SELECT COALESCE(SUM(amount_minor), 0) AS n FROM noah_akira_moves WHERE line_id=? AND kind='psp_share'").get(added.line.id).n;
    return { booked, share };
  };
  const maker = { creatorOwnerId: 'maker', agentRef: 'tool-a' };
  for (const [kind, reference, extra] of [
    ['agent_usage', 'use', maker], ['purchase', 'buy', maker], ['purchase', 'support', { ...maker, detail: { support: true } }],
  ]) {
    const { booked, share } = await add(kind, reference, extra);
    assert.equal(booked, 0, reference);
    assert.equal(share, akiraTestFee(999, AKIRA_DECIDED.testFeeBps), reference);
  }
  for (const kind of ['purchase', 'plan', 'broker_fee']) assert.equal((await add(kind, `own-${kind}`)).booked, 999, kind);
});

void test('title sale: seller + operator + creators equals the price exactly, the buyer pays the price, and the remainder stays with the operator', () => {
  const families = [
    [],
    [[{ ownerId: 'a', weight: 1 }]],
    [[{ ownerId: 'a', weight: 0.5 }, { ownerId: 'b', weight: 0.5 }], [{ ownerId: 'c', weight: 0.3 }], [{ ownerId: 'a', weight: 1 }]],
    [[{ ownerId: 'a', weight: 1 / 3 }, { ownerId: 'b', weight: 1 / 3 }, { ownerId: 'c', weight: 1 / 3 }]],
  ];
  // 16% の 1 円未満は売り手に残る。16% の中の分け方の端数は会社の分へ。
  for (const price of [1, 7, 999, 1_000, AKIRA_MAX_AMOUNT_MINOR]) {
    const fee = akiraBrokerFeeTiered(price, AKIRA_DECIDED.brokerFeeTiers, AKIRA_DECIDED.brokerFeeMinMinor);
    assert.equal(BigInt(fee), BigInt(price) * BigInt(TITLE_SALE_FEE_BPS) / 10_000n);
    for (const generations of families) {
      const split = akiraLineageSplit({ feeMinor: fee, shareBps: AKIRA_DECIDED.brokerLineageShareBps, generations, maxOwners: AKIRA_LINEAGE_OWNERS_MAX });
      const creators = split.owners.reduce((sum, row) => sum + row.minor, 0);
      // タンク（作者がいない代・端数）は、会社の口に残る。
      const operator = split.companyMinor + split.tankMinor;
      const seller = price - fee;
      for (const part of [creators, operator, seller]) assert.ok(Number.isSafeInteger(part) && part >= 0);
      assert.equal(seller + operator + creators, price, `${price}`);
      assert.ok(operator >= Math.ceil(fee / 2), '内訳の端数は会社の分');
    }
  }
  assert.equal(AKIRA_DECIDED.brokerFeePayer, 'seller', '買い手の支払いは代金だけ');
});

void test('title sale through the entry: buyer pays the price, seller gets it minus 16%, and a price over 99,999,999 is 409 with no row', async (t) => {
  const f = akiraFixture(t, { market: JSON.stringify({ marketOpen: true }) });
  await f.store.addLine({ ownerId: 'fan', kind: 'purchase', amountMinor: 1_000, reference: 'first', label: '買い切り', month: MONTH, creatorOwnerId: 'seller', agentRef: 'noah.agent-x', instant: true });
  const quote = (price) => f.call('seller', 'GET', `?titleQuote=noah.agent-x&price=${price}&deposit=0`);
  for (const [price, fee] of [[1, 0], [999, 159], [AKIRA_MAX_AMOUNT_MINOR, 15_999_999]]) {
    const { status, body } = await quote(price);
    assert.equal(status, 200, JSON.stringify(body));
    assert.deepEqual([body.quote.feeMinor, body.quote.facts.buyerPaysMinor, body.quote.facts.sellerGetsMinor], [fee, price, price - fee]);
  }
  const rows = () => ['noah_akira_lines', 'noah_akira_trades', 'noah_akira_listings', 'noah_akira_wants'].map(name => f.sql.prepare(`SELECT COUNT(*) AS n FROM ${name}`).get().n);
  const before = rows();
  for (const price of [AKIRA_MAX_AMOUNT_MINOR + 1, 10 ** 12]) {
    assert.equal((await quote(price)).status, 409);
    assert.equal((await f.post('seller', { action: 'title.offer', agentRef: 'noah.agent-x', priceMinor: price, depositMinor: 0, terms: AKIRA_TITLE_TERMS })).status, 409);
    assert.throws(() => akiraTitlePrice(price), (error) => error.status === 409);
  }
  for (const bad of [0, -1, 1.5, '1', NaN]) assert.throws(() => akiraTitlePrice(bad), (error) => error.status === 400);
  assert.deepEqual(rows(), before);
});

void test('the settings cannot change the decided rates; the test-only door is not used by the running code', () => {
  for (const override of [{ takeBps: 1_000 }, { brokerFeeBps: 300 }, { brokerFeeBps: 0 }, { brokerFeeTiers: [{ upToMinor: null, bps: 300 }] },
    { brokerFeeTiers: [{ upToMinor: 100, bps: 1_600 }, { upToMinor: null, bps: 1_600 }] }, { brokerFeePayer: 'buyer' }, { brokerFeeMinMinor: 5_000 }]) {
    const rules = parseAkiraRules(JSON.stringify(override));
    assert.equal(rules.invalid, true, JSON.stringify(override));
    assert.equal(akiraRulesForTest(override).invalid, false);
  }
  assert.equal(parseAkiraRules(JSON.stringify({ takeBps: 0, brokerFeeBps: 1_600, brokerFeePayer: 'seller', brokerFeeMinMinor: 0, payoutOpen: false })).invalid, false);
  for (const folder of ['lib', 'app', 'components']) for (const entry of readdirSync(new URL(`../${folder}/`, import.meta.url), { recursive: true })) {
    const file = String(entry);
    if (/\.tsx?$/u.test(file) && file !== 'noah-akira-config.ts') assert.doesNotMatch(read(`${folder}/${file}`), /akiraRulesForTest/u, file);
  }
});

void test('the Noah settlement does not read the Sky tool rate, and the split inside the 16% is written as a candidate', () => {
  for (const file of ['config', 'lines', 'store', 'api', 'title', 'purchase', 'payout', 'collect', 'server'].map(name => `lib/noah-akira-${name}.ts`)
    .concat('lib/noah-akira.ts', 'lib/noah-support.ts', 'lib/noah-support-store.ts', 'lib/noah-title-care.ts')) {
    assert.doesNotMatch(read(file), /from '\.\/sky-marketplace-policy|marketplaceCommissionMinor|SKY_MARKETPLACE_COMMISSION/u, file);
  }
  for (const file of ['lib/noah-akira-config.ts', 'docs/structure/05-business.md']) assert.match(read(file), /16% の中で作者へ渡す割合.*候補。第 2 段階を開ける前に本人が決める/u, file);
});

void test('the care box: no charge is promised, and while care is closed it shows no money text', async () => {
  const { screen } = await import('./fixtures/noah/screen.mjs');
  for (const careOpen of [false, true]) {
    const care = { agentRef: 'tool-a', mode: careOpen ? 'eve' : 'self', capMinor: 3_000, capMaxMinor: 30_000, usedMinor: 0, careOpen, reconnect: false, log: [] };
    const page = screen({ fetch: async () => ({ body: care }) }).mount('components/noah-title-care.tsx', { titles: ['tool-a'], ownerScope: 'owner-v1:test' });
    await page.flush();
    assert.match(page.text(), /手入れの仕方/u);
    assert.equal(page.text().includes('今は、お金はかかりません'), careOpen);
    assert.doesNotMatch(page.text(), /月の上限（円/u);
    assert.equal(page.find('input').filter((node) => node.props.type !== 'radio').length, 0);
    assert.doesNotMatch(page.text(), /使った分だけ/u);
  }
});

// ---- W-noah-fees-2: Tool だけの率（Sky の 10%）と、利用者の Agent の 0% を、まぜない ----

void test('fees-2: the Tool rate has a Tool name, the Noah settlement reads neither name, and no product code reads the old name', async () => {
  const policy = await import('../lib/sky-marketplace-policy.ts');
  assert.deepEqual([policy.SKY_TOOL_COMMISSION_BPS, policy.SKY_TOOL_COMMISSION_RATE, policy.SKY_TOOL_COMMISSION_LABEL], [1_000, 0.1, '10%']);
  assert.deepEqual([policy.skyToolCommissionMinor(10_000), policy.skyToolProviderNetMinor(10_000), policy.skyToolCommissionMinor(9), policy.skyToolCommissionMinor(0)], [1_000, 9_000, 0, 0]);
  for (const bad of [-1, 1.5, Number.NaN, Number.MAX_SAFE_INTEGER + 1]) assert.throws(() => policy.skyToolCommissionMinor(bad), /INVALID_GROSS_MINOR/u);
  // 前の名前で残るのは、別の担当の試験が読む 1 つだけ。
  assert.deepEqual(Object.keys(policy).filter((name) => !/^(?:SKY_TOOL_|skyTool)/u.test(name)), ['SKY_MARKETPLACE_COMMISSION_BPS']);
  // Noah の精算（アキラ決済・応援・名義の手入れ）は、Sky の Tool の率も、Package の種類の見分けも読まない。
  const settlement = readdirSync(new URL('../lib/', import.meta.url)).map(String)
    .filter((file) => /^noah-(?:akira|support|title-care|teikibin)[\w-]*\.ts$/u.test(file) || file === 'noah-fee-policy.ts');
  assert.ok(settlement.includes('noah-akira-store.ts') && settlement.includes('noah-support-store.ts') && settlement.length > 10);
  for (const file of settlement)
    assert.doesNotMatch(read(`lib/${file}`), /sky-marketplace-policy|sky-package-kind|SKY_TOOL_COMMISSION|skyTool(?:Commission|ProviderNet)Minor|marketplaceCommissionMinor|SKY_MARKETPLACE_COMMISSION/u, file);
  // 製品のコードは、前の名前を読まない。
  for (const folder of ['lib', 'app', 'components', 'services']) for (const entry of readdirSync(new URL(`../${folder}/`, import.meta.url), { recursive: true })) {
    const file = String(entry);
    if (!/\.(?:tsx?|mjs)$/u.test(file) || file.includes('node_modules') || file === 'sky-marketplace-policy.ts') continue;
    assert.doesNotMatch(read(`${folder}/${file}`), /marketplaceCommissionMinor|marketplaceProviderNetMinor|SKY_MARKETPLACE_COMMISSION/u, `${folder}/${file}`);
  }
});

void test('fees-2: the rate by kind comes from the two policies, and the screen text states the three decided numbers without reading as 0% for everything', async () => {
  const { skyPackageTake, skyPackageTakeBps } = await import('../lib/sky-package-kind.ts');
  const { SKY_TOOL_COMMISSION_BPS } = await import('../lib/sky-marketplace-policy.ts');
  const { NOAH_FEE_RULE_TEXT, NOAH_LEDGER_FEE_BADGE, NOAH_SALE_KIND_TEXT, NOAH_STRIPE_TOOL_ONLY_TEXT } = await import('../lib/noah-fee-text.ts');
  const { NOAH_HELP_MESSAGES } = await import('../lib/noah-i18n-help.ts');
  assert.deepEqual([skyPackageTakeBps('agent'), skyPackageTakeBps('tool')], [USAGE_TAKE_BPS, SKY_TOOL_COMMISSION_BPS]);
  assert.deepEqual(skyPackageTake({ kind: 'agent', basis: 'noah_public_record' }), { kind: 'agent', basis: 'noah_public_record', bps: 0 });
  const percent = (bps) => `${String(bps / 100)}%`;
  // 0% は、自分で作った Agent が使われた時・買い切りで売れた時だけ。丸ごと売る時は 16%。Tool は 10%。決済の実費は別。
  assert.match(NOAH_FEE_RULE_TEXT, new RegExp(`自分で作ったAgentが使われた時・買い切りで売れた時、会社の手数料は${percent(USAGE_TAKE_BPS)}です（決済の会社の実費は別です）`, 'u'));
  assert.match(NOAH_FEE_RULE_TEXT, new RegExp(`Agentを丸ごと売る時は、代金の${percent(TITLE_SALE_FEE_BPS)}です`, 'u'));
  assert.match(NOAH_FEE_RULE_TEXT, new RegExp(`AgentでないToolは${percent(SKY_TOOL_COMMISSION_BPS)}です`, 'u'));
  for (const text of [NOAH_FEE_RULE_TEXT, NOAH_STRIPE_TOOL_ONLY_TEXT]) {
    const translations = NOAH_HELP_MESSAGES[text];
    assert.equal(translations.length, 5);
    for (const line of translations) assert.ok(line.trim().length > 20);
  }
  // テスト台帳の札は、0% が何の率かを、どの言葉でも言う。種類の文は、6 つの言葉がそろい、Tool の文だけが 10% を言う。
  for (const line of [NOAH_LEDGER_FEE_BADGE, ...NOAH_HELP_MESSAGES[NOAH_LEDGER_FEE_BADGE]]) assert.match(line, /(?=.*Agent)(?=.*0\s?%)/u);
  for (const side of Object.values(NOAH_SALE_KIND_TEXT)) for (const [kind, text] of Object.entries(side)) {
    assert.equal(NOAH_HELP_MESSAGES[text].length, 5);
    for (const line of [text, ...NOAH_HELP_MESSAGES[text]]) {
      assert.equal(/10\s?%/u.test(line), kind === 'tool', line);
      assert.doesNotMatch(line, /(?<!\d)0\s?%/u);
    }
  }
  // Agent と分類された物の文: 登録すれば売れる、とは読ませない。今できる事（無料か応援・分類とタグの見直し）を言う。
  const { NOAH_AGENT_LABEL_LINUX_USER_TEXT, NOAH_AGENT_LABEL_SELLER_TEXT } = await import('../lib/noah-fee-text.ts');
  assert.ok(NOAH_SALE_KIND_TEXT.seller.unknown.endsWith(NOAH_AGENT_LABEL_SELLER_TEXT));
  assert.doesNotMatch(NOAH_SALE_KIND_TEXT.seller.unknown, /先に、?(?:Agent|Noah)/u);
  // 専用 Linux の画面が、断りの文を出す時に通す所（skyError）を通しても、訳が引ける。
  const { skyError } = await import('../lib/sky-presentation.ts');
  assert.equal(skyError(NOAH_AGENT_LABEL_LINUX_USER_TEXT).message, NOAH_AGENT_LABEL_LINUX_USER_TEXT);
  // 送金の、次の寄港日を待つ文と、専用 Linux の使う人の文にも、6 つの言葉がある。
  const waiting = /'(前の送金の頼みの結果を、[^']+)'/u.exec(read('lib/sky-linux-billing.ts'))?.[1] ?? '';
  for (const text of [NOAH_AGENT_LABEL_LINUX_USER_TEXT, waiting]) {
    assert.equal(NOAH_HELP_MESSAGES[text]?.length, 5, text);
    for (const line of NOAH_HELP_MESSAGES[text]) assert.ok(line.trim().length > 10, line);
  }
  assert.doesNotMatch(read('components/sky-commerce.tsx'), /feeBadge\}>\{sandbox \? '手数料 0%'/u);
  // 5 つの言葉の訳にも、3 つの数字が全部ある。
  for (const line of NOAH_HELP_MESSAGES[NOAH_FEE_RULE_TEXT]) for (const number of ['0', '16', '10']) assert.match(line, new RegExp(`(?<!\\d)${number}\\s?%`, 'u'), line);
  // 画面は、この文を使う。「何を売っても 0%」「すべて 0%」と読める文は無い。
  const screens = ['components/sky-commerce.tsx', 'components/sky-marketplace.tsx', 'components/sky-service-help.tsx'];
  for (const file of screens) assert.match(read(file), /NOAH_FEE_RULE_TEXT/u, file);
  assert.match(read('components/sky-commerce.tsx'), /!sandbox && <p><NoahText text=\{NOAH_STRIPE_TOOL_ONLY_TEXT\} \/><\/p>/u);
  const everything = /(?:何を売っても|なにを売っても|すべて|全部|どれでも|いつでも)[^。]{0,12}(?:手数料)?[^。]{0,6}0\s?[%％]|手数料は(?:すべて|全部|いつでも)?(?:かかりません|無料です|ありません)/u;
  for (const file of screens) assert.doesNotMatch(read(file), everything, file);
  for (const text of [NOAH_FEE_RULE_TEXT, NOAH_STRIPE_TOOL_ONLY_TEXT]) assert.doesNotMatch(text, everything);
});
