// アキラ決済の画面（task 215 の手順 7・8）。画面の file を文字として読む確かめと、試験の台で部品を動かす確かめ。
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import test from 'node:test';

import { mainPageStatus } from '../services/sky-web/main-page-policy.mjs';
import { noahOwnerManagementItems, noahOwnerManagementView } from '../lib/noah-management-routes.ts';
import { NOAH_MESSAGES } from '../lib/noah-i18n.ts';
import { screen } from './fixtures/noah/screen.mjs';
import * as ownerIntent from '../lib/owner-intent.ts';
import { AKIRA_LINE_KINDS } from '../lib/noah-akira.ts';
import { akiraFixture } from './fixtures/noah/akira.mjs';

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const money = read('components/noah-akira-money.tsx');
const portDayLine = read('components/noah-port-day-line.tsx');
const operator = read('components/noah-akira-operator.tsx');
const commerce = read('components/sky-commerce.tsx');

function walk(path) {
  const url = new URL(`../${path}`, import.meta.url);
  if (!existsSync(url)) return [];
  if (!statSync(url).isDirectory()) return [path];
  return readdirSync(url).filter((name) => !['node_modules', 'build', '.gradle'].includes(name)).flatMap((name) => walk(`${path}/${name}`));
}

void test('J14: participant apps and the embedded page carry no money words or links', () => {
  const toolkits = existsSync(new URL('../toolkits', import.meta.url)) ? readdirSync(new URL('../toolkits', import.meta.url)).filter((name) => name === 'noah-shared-android' || name.startsWith('noah-compute-')) : [];
  const files = ['components/noah-compute-pool-embed.tsx', ...toolkits.flatMap((name) => walk(`toolkits/${name}`))];
  for (const file of files) {
    let text;
    try { text = read(file); } catch { continue; }
    for (const word of ['/api/noah/akira', 'view=money', '/noah/review/akira', '/api/sky/commerce', 'アキラ決済', '今すぐ払う']) {
      assert.equal(text.includes(word), false, `${file} に ${word}`);
    }
  }
});

void test('the money tab appears only when the money service is open, and the owner menu keeps its six items', () => {
  assert.match(money, /if \(status\?\.open !== true\) return null;/u);
  assert.equal(noahOwnerManagementItems.length, 6);
  assert.equal(noahOwnerManagementView('money'), 'money');
  // 運営の画面を公開の一覧（services/sky-web/main-page-policy.mjs）に足すと、公開の安全の記録
  // （data/web-security-response-current.json）を、本番と同じ組み立てで取り直す必要がある。これは Mac 側の手順（docs/noah/agent-market-handover-20261211.md の 10 章）。
  assert.equal(existsSync(new URL('../app/noah/review/akira/page.tsx', import.meta.url)), true);
  assert.equal(mainPageStatus('/noah/manage/cloud'), 200);
});

void test('screens show no forecasts or forbidden phrases, operators never use confirm or alert', () => {
  for (const text of [money, commerce]) {
    for (const word of ['見込み', '予想', '平均', '目標', '解約しにくい', '無制限']) assert.equal(text.includes(word), false, word);
  }
  assert.equal(/window\.confirm|alert\(/u.test(operator), false);
});

void test('every user-facing Japanese text on the money screen goes through t(), with no fixed numbers', () => {
  // t( の外に、日本語の文字列を直接書いていない（表の値は、描く時に t( を通す）。
  const outside = money
    .replace(/\/\*\*[\s\S]*?\*\//gu, '').replace(/\/\/.*$/gmu, '')
    .replace(/t\(\s*'[^']*'/gu, '').replace(/t\(label\)|t\(STATEMENT_STATES\[[^\]]+\]\)|t\(PAYOUT_STATES\[[^\]]+\][^)]*\)/gu, '');
  const tables = [...money.matchAll(/'([^'\n]*[ぁ-んァ-ン一-龥][^'\n]*)'/gu)].map((m) => m[1]);
  for (const text of tables) assert.ok(NOAH_MESSAGES[text], `訳が無い: ${text}`);
  assert.equal(/>[^<{]*[ぁ-んァ-ン一-龥][^<{]*</u.test(outside), false, 'JSX に日本語を直接書いていない');
  for (const [text] of money.matchAll(/t\(\s*'([^']*)'/gu)) {
    for (const number of ['3,000', '30,000', '1,000 円', '200 円', '250 円', '0.25', '14 日']) assert.equal(text.includes(number), false, `${text} に ${number}`);
  }
  assert.match(money, /払い出しで、Noah が取る手数料は 0 円です。/u);
  assert.equal(/払い出しの手数料/u.test(money), false);
  assert.match(money, /disabled=\{busy \|\| !agreed \|\| !capValid\}/u);
});

const LIMITS = {
  capDefaultMinor: 3000, capMaxMinor: 30000, thresholdMinor: 1000, minChargeMinor: 50, graceDays: 14, payoutMinMinor: 3000,
  payerTerms: 'akira-payer-2', payoutTerms: 'akira-payout-1', payoutStripeMonthlyMinor: 200, payoutStripePerPayoutMinor: 250,
  payoutStripeBps: 25, payoutBankFeeMinor: 0, brokerFeeBps: 300, brokerFeeMinMinor: 5000,
};
const OPEN = {
  open: true, realm: 'test', merchant: null, payoutOpen: false, limits: LIMITS, ownerScope: 'scope-a',
  me: { balanceMinor: 1200, offset: true, capMinor: 0, usageThisMonthMinor: 0, unpaidMinor: 0, method: null, restricted: false, payoutMinMinor: null, payoutAgreed: false, payoutQuote: null },
  openLines: [], statements: [{ id: '00000000-0000-4000-8000-000000000001', cause: 'threshold', month: null, lineCount: 1, totalMinor: 1200, offsetMinor: 0, collectMinor: 1200, state: 'past_due', dueAt: Date.UTC(2026, 11, 19), createdAt: Date.UTC(2026, 11, 5) }],
  payouts: [],
};
const modules = { '@/lib/owner-intent': ownerIntent, 'next/link': { default: (props) => props.children }, 'lucide-react': { Wallet: () => null } };

void test('closed: the page says it is being prepared and shows no amounts or buttons', async () => {
  const ui = screen({ modules, fetch: async () => ({ body: { open: false } }) });
  const page = ui.mount('components/noah-akira-money.tsx', {});
  await page.flush();
  assert.match(page.text(), /準備中です。/u);
  assert.doesNotMatch(page.text(), /[￥¥]|今すぐ払う|登録する/u);
});

void test('open: balance, the due statement, the consent terms with numbers from limits, and register waits for consent', async () => {
  const ui = screen({ modules, fetch: async (request) => (request.method === 'POST' ? { body: { url: null, ...OPEN } } : { body: OPEN }) });
  const page = ui.mount('components/noah-akira-money.tsx', {});
  await page.flush();
  const text = page.text();
  assert.match(text, /受け取り残高[￥¥]1,200/u);
  assert.match(text, /テスト取引（お金は動きません）/u);
  assert.match(text, /まだ払っていない額が [￥¥]1,000 に届いた時/u);
  assert.match(text, /明細ができてから 14 日を過ぎると/u);
  assert.match(text, /払い出しのあった月に [￥¥]200、払い出し 1 回に [￥¥]250、送る額の 0\.25% です。/u);
  assert.match(text, /払い出しは、まだ始まっていません。/u);
  await page.click('今すぐ払う');
  await page.flush();
  const pay = ui.calls.find((call) => call.method === 'POST');
  assert.deepEqual(pay.body, { action: 'pay', statement: OPEN.statements[0].id });
  assert.equal(pay.headers[ownerIntent.OWNER_SCOPE_HEADER], 'scope-a');
  const english = screen({ modules, locale: 'en', fetch: async () => ({ body: OPEN }) });
  const en = english.mount('components/noah-akira-money.tsx', {});
  await en.flush();
  assert.match(en.text(), /Balance to receive/u);
  assert.match(en.text(), /Noah charges a 0 yen fee for payouts\./u);
});

void test('port day: one line with the next port day, and the creator receipt names a 0 yen company share and the payment company cost', async () => {
  const HOUR = 3_600_000, opensAt = Date.UTC(2026, 11, 24), closesAt = opensAt + 48 * HOUR;
  const open = { ...OPEN, portDayOnly: true, payoutOpen: true, portDay: { announced: false } };
  const ui = screen({ modules, fetch: async () => ({ body: open }) });
  const page = ui.mount('components/noah-akira-money.tsx', {});
  await page.flush();
  assert.match(page.text(), /次の寄港日は、近づいたら知らせます/u);
  assert.doesNotMatch(page.text(), /次の寄港日: |満月/u);
  // 知らせた後: 日と残り時間。開いた後は、終わるまでの時間。閉じた後の古い返事では、日を出さない。
  const known = { ...open, portDay: { announced: true, opensAt, closesAt } };
  for (const [at, text] of [
    [opensAt - 72 * HOUR, /次の寄港日: .+ から .+ まで · あと 72 時間で始まります/u], [opensAt - 1, /あと 1 時間で始まります/u],
    [opensAt, /あと 48 時間で終わります/u], [closesAt - 1, /あと 1 時間で終わります/u], [closesAt, /近づいたら知らせます/u],
  ]) {
    const shown = screen({ modules, now: at, fetch: async () => ({ body: known }) }).mount('components/noah-akira-money.tsx', {});
    await shown.flush();
    assert.match(shown.text(), text);
  }
  // 寄港日を待っている月の明細は、期限の日の代わりに「寄港日から 14 日」。
  const waiting = { ...open, statements: [{ ...OPEN.statements[0], cause: 'month', month: '2026-11', state: 'open', dueAt: null }] };
  const wait = screen({ modules, fetch: async () => ({ body: waiting }) }).mount('components/noah-akira-money.tsx', {});
  await wait.flush();
  assert.match(wait.text(), /期限は寄港日から 14 日/u);
  assert.doesNotMatch(wait.text(), /1970/u);
  const off = screen({ modules, fetch: async () => ({ body: { ...OPEN, portDayOnly: false } }) });
  const quiet = off.mount('components/noah-akira-money.tsx', {});
  await quiet.flush();
  assert.doesNotMatch(quiet.text(), /寄港日/u);
  const receipt = screen({ modules });
  const shown = receipt.mount('components/noah-akira-money.tsx#AkiraReceipt', {
    view: 'creator', receipt: [{ key: 'sold', amountMinor: 3_000 }, { key: 'company', amountMinor: 0 }, { key: 'pspShare', amountMinor: 108 }, { key: 'receive', amountMinor: 2_892 }],
  });
  assert.match(shown.text(), /会社の取り分 0 円・決済の会社の実費 [￥¥]108/u);
  assert.match(shown.text(), /受け取る額[￥¥]2,892/u);
  // 買った人の側: 会社の取り分 0 の時は「Noah へ 0 円のうち」と読める文を出さない（作業票 220 の確かめ。2026-12-14）。
  const payerZero = screen({ modules }).mount('components/noah-akira-money.tsx#AkiraReceipt', {
    view: 'payer', receipt: [{ key: 'paid', amountMinor: 300 }, { key: 'toCreator', amountMinor: 289 }, { key: 'toCompany', amountMinor: 0 }, { key: 'toPsp', amountMinor: 11 }],
  });
  assert.doesNotMatch(payerZero.text(), /このうち、Noah が決済会社へ払う額/u);
  assert.match(payerZero.text(), /会社の取り分 0 円・決済の会社の実費 [￥¥]11/u);
  const payerTen = screen({ modules }).mount('components/noah-akira-money.tsx#AkiraReceipt', {
    view: 'payer', receipt: [{ key: 'paid', amountMinor: 300 }, { key: 'toCreator', amountMinor: 270 }, { key: 'toCompany', amountMinor: 30 }, { key: 'toPsp', amountMinor: 11 }],
  });
  assert.match(payerTen.text(), /このうち、Noah が決済会社へ払う額[￥¥]11/u);
});

void test('R-noah-payments-08: every kind of sale with a 0% company share shows the maker one line with the payment company cost, also when that cost is 0 yen', async (t) => {
  const f = akiraFixture(t), MONTH = '2026-12', LINE = /会社の取り分 0 円・決済の会社の実費 [￥¥]([\d,]+)/gu;
  f.method('payer');
  await f.store.saveSettings('payer', { capMinor: LIMITS.capMaxMinor });
  // 種類の一覧と今の決まりから、作った人に渡る行を全部作る。取り分が 0% の種類を、ここに手で書かない（種類が増えたら、この試験にも入る）。
  for (const kind of AKIRA_LINE_KINDS) {
    for (const support of [false, true]) {
      for (const amountMinor of [1, 3_000]) {
        const label = `[${kind}${support ? '+support' : ''}:${amountMinor}]`;
        const line = { ownerId: 'payer', kind, amountMinor, reference: label, label, month: MONTH, creatorOwnerId: 'maker', detail: support ? { support: true } : {} };
        // 作った人を付けられない種類（会社の代金・月額・仲介の手数料）は、受け取る人の売上にならない。
        await f.store.addLine(line).then((added) => assert.equal(added.ok, true, label), (error) => assert.match(error.message, /作者は付けられません/u, label));
      }
    }
  }
  // しきい値に届くたびに明細が 1 枚ずつできるので、残りが無くなるまで払う。
  for (let formed; (formed = await f.store.formStatement({ ownerId: 'payer', cause: 'threshold' })).statement;) await f.store.simulateCollection(formed.statement.id);
  assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM noah_akira_lines WHERE state<>'paid'").get().n, 0);
  const sold = f.sql.prepare(`SELECT l.label, l.amount_minor AS amount,
    (SELECT COALESCE(SUM(m.amount_minor), 0) FROM noah_akira_moves m WHERE m.line_id=l.id AND m.kind='psp_share') AS cost
    FROM noah_akira_lines l WHERE l.take_bps=0 AND l.state='paid'`).all();
  for (const label of ['[purchase:1]', '[purchase+support:1]', '[agent_usage:1]']) assert.ok(sold.some((line) => line.label === label), label);

  const page = screen({ modules, fetch: async ({ url }) => f.call('maker', 'GET', new URL(url, 'https://noah.test').search) }).mount('components/noah-akira-money.tsx', {});
  await page.flush();
  const [month] = page.nodes().filter((node) => node.type === 'input' && node.props.type === 'month');
  await page.change(month, MONTH);
  await page.flush();
  for (const { label: raw, amount, cost } of sold) {
    const label = String(raw);
    // 応援の実費をだれが持つかは、取り分の作業（W-noah-fees-5）で変わりうるので、応援でない行だけで確かめる。
    if (!label.includes('+support')) assert.equal(cost > 0, amount > 1, `${label}: 1 円の売上の実費は 0 円`);
    const box = page.find('div', label).at(-1);
    assert.ok(box, `${label} が売上に無い`);
    const shown = [...page.text(box).matchAll(LINE)].map((match) => Number(match[1].replaceAll(',', '')));
    assert.deepEqual(shown, [cost], label);
  }
  // 会社が手数料を取る売上には、「会社の取り分 0 円」と出さない。
  const taken = screen({ modules }).mount('components/noah-akira-money.tsx#AkiraReceipt', {
    view: 'creator', receipt: [{ key: 'sold', amountMinor: 1_000 }, { key: 'company', amountMinor: 160 }, { key: 'pspShare', amountMinor: 0 }, { key: 'receive', amountMinor: 840 }],
  });
  assert.doesNotMatch(taken.text(), /会社の取り分 0 円/u);
});

void test('port day line: the time is shown in the viewer’s own zone, and the place a notice opens shows it only after the day is announced', async () => {
  for (const [text] of portDayLine.matchAll(/'([^'\n]*[ぁ-んァ-ン一-龥][^'\n]*)'/gu)) assert.ok(NOAH_MESSAGES[text.slice(1, -1)], `訳が無い: ${text}`);
  assert.doesNotMatch(portDayLine, /createNoahPortDay/u);
  for (const file of ['components/noah-akira-money.tsx', 'components/noah-support-line.tsx', 'components/noah-port-day-line.tsx']) assert.equal(read(file).includes('満月'), false, file);
  for (const [key, values] of Object.entries(NOAH_MESSAGES)) if (/寄港日/u.test(key)) assert.doesNotMatch([key, ...values].join(' '), /満月|full moon|满月|보름달|luna llena|البدر/iu, key);
  const opensAt = Date.UTC(2026, 11, 24), closesAt = opensAt + 48 * 3_600_000, now = opensAt - 24 * 3_600_000;
  const news = async (reply) => {
    const page = screen({ modules, now, fetch: async () => reply }).mount('components/noah-port-day-line.tsx#NoahPortDayNews', {});
    await page.flush();
    return page.text();
  };
  assert.match(await news({ body: { open: true, portDay: { announced: true, opensAt, closesAt } } }), /あと 24 時間で始まります/u);
  assert.equal(await news({ body: { open: true, portDay: { announced: false } } }), '');
  assert.equal(await news({ body: { open: true, portDay: { announced: false }, me: { capReached: true } } }), '上限に届きました。次の寄港日に請求します');
  assert.equal(await news({ body: { open: false } }), '');
  assert.equal(await news({ status: 503, body: {} }), '');
});

void test('port day line: the same moment reads as the right local day in Tokyo, UTC and Los Angeles', async () => {
  const opensAt = Date.UTC(2026, 11, 24), closesAt = opensAt + 48 * 3_600_000, before = process.env.TZ;
  const shown = async (zone, locale) => {
    process.env.TZ = zone;
    const page = screen({ modules, locale, now: opensAt - 3_600_000, fetch: async () => ({}) }).mount('components/noah-port-day-line.tsx', { portDay: { announced: true, opensAt, closesAt } });
    await page.flush();
    return page.text();
  };
  try {
    for (const [zone, from, to] of [
      ['Asia/Tokyo', '12月24日 9:00', '12月26日 9:00'], ['UTC', '12月24日 0:00', '12月26日 0:00'], ['America/Los_Angeles', '12月23日 16:00', '12月25日 16:00'],
    ]) assert.equal(await shown(zone, 'ja'), `次の寄港日: ${from} から ${to} まで · あと 1 時間で始まります`, zone);
    assert.match(await shown('America/Los_Angeles', 'en'), /December 23 at 4:00\sPM to December 25 at 4:00\sPM/u);
  } finally {
    if (before === undefined) delete process.env.TZ; else process.env.TZ = before;
  }
});

void test('port day rules on the money screen: billing on the port day, the cap notice, and the operator bank table shows a refusal in place', async () => {
  const open = { ...OPEN, portDayOnly: true, portDay: { announced: false }, me: { ...OPEN.me, capMinor: 3000, unpaidMinor: 3000, capReached: true } };
  const page = screen({ modules, fetch: async () => ({ body: open }) }).mount('components/noah-akira-money.tsx', {});
  await page.flush();
  assert.match(page.text(), /上限に届きました。次の寄港日に請求します/u);
  assert.match(page.text(), /月に 1 回の寄港日にまとめて、登録したカードへ請求します/u);
  assert.doesNotMatch(page.text(), /に届いた時と、月の終わりに/u);
  const desk = screen({ modules, fetch: async ({ url }) => (url.includes('export=')
    ? { status: 409, body: { error: '振込の表は、寄港日に出します。' } } : { body: { audit: {}, statements: [], ownerScope: 'scope-a' } }) });
  const ui = desk.mount('components/noah-akira-operator.tsx', {});
  await ui.flush();
  await ui.click('銀行振込の CSV');
  await ui.flush();
  assert.match(ui.text(), /振込の表は、寄港日に出します。/u);
  assert.deepEqual(desk.visits, []);
  assert.doesNotMatch(operator, /href=\{`\/api/u);
});

void test('the operator screen says when the ledger is a test one, and the credit draft tells what really happens there', async () => {
  for (const realm of ['test', 'live']) {
    const desk = screen({ modules, fetch: async () => ({ body: { audit: {}, realm, statements: [], ownerScope: 'scope-a' } }) });
    const ui = desk.mount('components/noah-akira-operator.tsx', {});
    await ui.flush();
    const [button] = ui.find('button').filter((node) => ui.text(node).startsWith('定期便の現金を取り込む'));
    button.props.onClick();
    await ui.flush();
    assert.equal(ui.text().includes('試験用の帳簿　ここの額は、本物のお金ではありません。'), realm === 'test', realm);
    assert.equal(ui.text().includes('本物の定期便の行は変えません。払い済みにもしません。'), realm === 'test', realm);
    assert.equal(ui.text().includes('先に定期便の行を払い済みにしてから、帳簿に書きます。'), realm === 'live', realm);
  }
});

void test('the bank table keeps the file name the ledger gave it, even before the screen knows which ledger it is', async () => {
  for (const [headers, realm, name] of [
    [{ 'Content-Disposition': 'attachment; filename="akira-bank-TEST-ONLY-2026-12.csv"' }, undefined, /^akira-bank-TEST-ONLY-2026-12\.csv$/u],
    [{}, 'live', /^akira-bank-\d{4}-\d{2}\.csv$/u],
  ]) {
    const saved = [];
    const desk = screen({ modules, document: { createElement: () => { const anchor = { click: () => saved.push(anchor.download) }; return anchor; } },
      fetch: async ({ url }) => (url.includes('export=') ? { headers, body: 'payout_id' } : { body: { audit: {}, realm, statements: [], ownerScope: 'scope-a' } }) });
    const ui = desk.mount('components/noah-akira-operator.tsx', {});
    await ui.flush();
    await ui.click('銀行振込の CSV');
    await ui.flush();
    assert.equal(saved.length, 1);
    assert.match(saved[0], name);
  }
});

void test('the operator refund draft says the paired support line goes back too, before anything is sent', async () => {
  const desk = screen({ modules, fetch: async () => ({ body: { audit: {}, statements: [], ownerScope: 'scope-a' } }) });
  const ui = desk.mount('components/noah-akira-operator.tsx', {});
  await ui.flush();
  const type = async (label, value) => {
    const [field] = ui.find('label', label);
    ui.nodes(field).find((node) => node.type === 'input').props.onChange({ target: { value } });
    await ui.flush();
  };
  await type('行の番号', 'line-1');
  await type('理由（10 字以上）', '本人の申し出のため返金する');
  await ui.click('返金する');
  await ui.flush();
  assert.match(ui.text(), /行 line-1 を全額返金します。/u);
  assert.match(ui.text(), /応援の行か、その決済の実費の行の時は、対の行も一緒に返します（決済の実費は会社が持ちます）。/u);
  assert.equal(desk.calls.filter((call) => call.method === 'POST').length, 0);
});

void test('changed terms: a registered person sees the new text once and can agree without registering the card again', async () => {
  let agreed = false;
  const view = () => ({ ...OPEN, portDayOnly: true, portDay: { announced: false }, me: { ...OPEN.me, method: { label: 'Visa 4242' }, payerAgreed: agreed } });
  const ui = screen({ modules, fetch: async (request) => { if (request.method === 'POST') agreed = true; return { body: view() }; } });
  const page = ui.mount('components/noah-akira-money.tsx', {});
  await page.flush();
  assert.match(page.text(), /同意の文が新しくなりました。同意するまで、このカードへは請求しません。/u);
  assert.match(page.text(), /月に 1 回の寄港日にまとめて/u);
  assert.equal(page.find('button', '同意する')[0].props.disabled, true, '印を付けるまで押せない');
  const box = page.find('label', '上の条件に同意します')[0];
  const input = page.nodes(box).find((node) => node.type === 'input');
  input.props.onChange({ target: { checked: true } });
  await page.flush();
  await page.click('同意する');
  await page.flush();
  assert.deepEqual(ui.calls.find((call) => call.method === 'POST').body, { action: 'method.agree', agreed: true, terms: 'akira-payer-2' });
  assert.doesNotMatch(page.text(), /同意の文が新しくなりました/u);
});

void test('the name of the support fee line is shown in the language of the viewer; other names stay as written', async () => {
  const view = { ...OPEN, openLines: [{ id: 'a', label: '応援（決済の実費）', amountMinor: 19, createdAt: 1 }, { id: 'b', label: 'お金', amountMinor: 5, createdAt: 1 }] };
  for (const [locale, name] of [['en', /Support \(processor fee\)/u], [undefined, /応援（決済の実費）/u]]) {
    const ui = screen({ modules, ...(locale ? { locale } : {}), fetch: async () => ({ body: view }) });
    const page = ui.mount('components/noah-akira-money.tsx', {});
    await page.flush();
    assert.match(page.text(), name);
    assert.ok(page.find('li').some(node => JSON.stringify(node).includes('お金')), '書いた人の付けた名前は、そのまま');
  }
});
