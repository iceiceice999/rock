// 右上の残りの円と、利用状況の画面の「残りの枠」（docs/noah/spec-129-usage-ring.md）。出る文・押した時の行き先・読む物を確かめる。
import assert from 'node:assert/strict';
import test from 'node:test';
import * as view from '../components/noah-allowance-view.ts';
import { NOAH_USAGE_MESSAGES } from '../lib/noah-i18n-usage.ts';
import { NOAH_MESSAGES, noahTranslate } from '../lib/noah-i18n.ts';
import { screen } from './fixtures/noah/screen.mjs';

const now = Date.UTC(2026, 11, 4, 3, 20);
const nextDay = Date.UTC(2026, 11, 5);
const nextMonth = Date.UTC(2027, 0, 1);
const ja = (source, values) => noahTranslate('ja', source, values);
const en = (source, values) => noahTranslate('en', source, values);
const cloud = (used, extra = {}) => ({ kind: 'cloud-day', used, limit: 2400, canStart: used + 1200 <= 2400, resetsAt: nextDay, reserve: 1200, ...extra });
const agents = (used, limit = 6) => ({ kind: 'agents', used, limit, canStart: used < limit, resetsAt: null, plan: 'free' });
const compute = (used) => ({ kind: 'compute-month', used, limit: 3_600_000, canStart: true, resetsAt: nextMonth });
const spend = (used) => ({ kind: 'spend-month', used, limit: 3400, canStart: used < 3400, resetsAt: nextMonth });

void test('every new usage label has all five translations', () => {
  for (const [source, translations] of Object.entries(NOAH_USAGE_MESSAGES)) {
    assert.equal(translations.length, 5, source);
    assert.deepEqual(NOAH_MESSAGES[source], translations, source);
  }
  for (const { short, title, about } of Object.values(view.NOAH_ALLOWANCE_TEXT)) {
    for (const source of [short, title, about]) assert.ok(NOAH_USAGE_MESSAGES[source], source);
  }
  assert.ok(NOAH_USAGE_MESSAGES['いまつないでいるAgentの数です。同じパッケージの中の接続は、まとめて1個と数えます。']);
});

void test('task 279: an unlimited agents allowance (limit: null) is accepted, never starves, shows no ring arc, and says so in every language', async () => {
  const unlimited = { kind: 'agents', used: 120, limit: null, canStart: true, resetsAt: null, plan: 'paid' };
  const read = view.readNoahAllowances({ checkedAt: now, partial: false, allowances: [unlimited, { ...cloud(0), limit: null }] });
  assert.deepEqual(read.allowances, [unlimited], 'null is only valid for the agents allowance');
  assert.equal(read.partial, true);
  assert.equal(view.noahAllowanceLeft(unlimited), 1);
  assert.equal(view.noahAllowanceUnlimited(unlimited), true);
  assert.equal(view.noahAllowanceUnlimited(agents(1)), false);
  assert.equal(view.noahAllowanceTone(unlimited), 'ok');
  assert.equal(view.noahAllowanceFigure(unlimited, 'ja'), '∞');
  const when = { now, timeZone: 'Asia/Tokyo' };
  assert.equal(view.noahAllowanceSummary(unlimited, ja, 'ja', when), 'つなげるAgent · 無限');
  assert.equal(view.noahAllowanceSummary(unlimited, en, 'en', when), 'Agent slots · Unlimited');
  assert.equal(view.noahAllowanceAmount(unlimited, ja, 'ja'), '120 個をつないでいます（上限なし）');
  assert.equal(view.noahAllowanceAmount(unlimited, en, 'en'), '120 connected (no limit)');
  assert.match(view.noahAllowanceAbout(unlimited, ja, 'ja'), /上限がありません/);
  assert.equal(view.noahAllowanceNote(unlimited, ja), null);
  assert.equal(view.noahPrimaryAllowance([unlimited]), unlimited);
  assert.equal(view.noahPrimaryAllowance([unlimited, cloud(600)]).kind, 'cloud-day');
  for (const source of ['無限', '{used} 個をつないでいます（上限なし）', 'いまつないでいるAgentの数です。eSIMの人は、つなげる数に上限がありません。同じパッケージの中の接続は、まとめて1個と数えます。']) {
    assert.equal(NOAH_USAGE_MESSAGES[source].length, 5, source);
    assert.deepEqual(NOAH_MESSAGES[source], NOAH_USAGE_MESSAGES[source], source);
  }
});

void test('the API answer is checked item by item; broken or repeated items are dropped and marked partial', () => {
  assert.equal(view.readNoahAllowances(null), null);
  assert.equal(view.readNoahAllowances({ allowances: 'x', checkedAt: now }), null);
  assert.equal(view.readNoahAllowances({ allowances: [], checkedAt: -1 }), null);
  const read = view.readNoahAllowances({ checkedAt: now, partial: false, allowances: [
    cloud(600), { ...agents(2), limit: 0 }, { kind: 'mystery', used: 1, limit: 2, canStart: true, resetsAt: null }, cloud(900), agents(2),
  ] });
  assert.deepEqual(read.allowances.map((item) => [item.kind, item.used]), [['cloud-day', 600], ['agents', 2]]);
  assert.equal(read.partial, true);
  assert.equal(view.readNoahAllowances({ checkedAt: now, partial: false, allowances: [agents(1)] }).partial, false);
});

void test('the ring shows the compute allowance that runs out first, and a blocked one before any percentage', () => {
  assert.equal(view.noahPrimaryAllowance([]), null);
  assert.equal(view.noahPrimaryAllowance([cloud(600), agents(5)]).kind, 'cloud-day');
  assert.equal(view.noahPrimaryAllowance([agents(5)]).kind, 'agents');
  assert.equal(view.noahPrimaryAllowance([cloud(600), compute(3_000_000)]).kind, 'compute-month');
  assert.equal(view.noahPrimaryAllowance([cloud(1300), compute(100)]).kind, 'cloud-day');
  // 含まれる計算を使い切った後は、従量が減らしていく上限額を出す。
  assert.equal(view.noahPrimaryAllowance([compute(3_600_000), spend(400)]).kind, 'spend-month');
  assert.equal(view.noahPrimaryAllowance([compute(3_600_000)]).kind, 'compute-month');
});

void test('tones are ok, low at one fifth left, and out when nothing new can start', () => {
  assert.equal(view.noahAllowanceTone(agents(4, 5)), 'low');
  assert.equal(view.noahAllowanceTone(agents(3, 5)), 'ok');
  assert.equal(view.noahAllowanceTone(agents(5, 5)), 'out');
  assert.equal(view.noahAllowanceTone(cloud(1200)), 'ok');
  assert.equal(view.noahAllowanceTone(cloud(1201)), 'out');
  assert.equal(view.noahAllowanceTone(compute(3_600_000)), 'low');
  assert.equal(view.noahAllowancePercent(0.999, 'ja'), '99%');
  assert.equal(view.noahAllowancePercent(1, 'ja'), '100%');
  assert.equal(view.noahAllowancePercent(0.004, 'ja'), '<1%');
  assert.equal(view.noahAllowancePercent(0, 'ja'), '0%');
});

void test('summaries say what is left, why nothing can start, and when it comes back', () => {
  const when = { now, timeZone: 'Asia/Tokyo' };
  assert.equal(view.noahAllowanceSummary(cloud(600), ja, 'ja', when), '今日のクラウド · 残り 75%');
  assert.equal(view.noahAllowanceSummary(cloud(600), en, 'en', when), 'Cloud today · 75% left');
  assert.equal(view.noahAllowanceSummary(cloud(1300), ja, 'ja', when), '今日のクラウド · 新しい依頼は 9:00 から');
  assert.equal(view.noahAllowanceSummary(agents(6), ja, 'ja', when), 'つなげるAgent · 空きがありません');
  assert.equal(view.noahAllowanceSummary(agents(4), ja, 'ja', when), 'つなげるAgent · 残り 2 個');
  assert.equal(view.noahAllowanceSummary(spend(3400), ja, 'ja', when), '今月の上限額 · 今月の上限に達しました');
  assert.match(view.noahAllowanceReset(cloud(600), ja, 'ja', when), /^9:00 に戻ります（.*時間後）$/);
  assert.match(view.noahAllowanceReset(compute(10), ja, 'ja', when), /1月1日.*9:00 に戻ります（.*日後）/);
  assert.equal(view.noahAllowanceReset(agents(1), ja, 'ja', when), '切ると空きができます');
  assert.equal(view.noahAllowanceAmount(cloud(600), ja, 'ja'), '600 / 2,400 neuron');
  assert.equal(view.noahAllowanceAmount(agents(4), ja, 'ja'), '6 個のうち 4 個をつないでいます');
  assert.equal(view.noahAllowanceAmount(spend(1000), en, 'en'), '$10.00 / $34.00 (excluding the base fee)');
  assert.match(view.noahAllowanceAmount(compute(1_800_000), ja, 'ja'), /^CPU 30\s?分 \/ 60\s?分$/);
  assert.equal(view.noahAllowanceAbout(cloud(0), ja, 'ja'), 'Noahのクラウドで動かした依頼の量です。1件を始める時に、1日の枠の 50% を取り置きます。');
  assert.equal(view.noahAllowanceNote(cloud(600), ja), null);
  assert.match(view.noahAllowanceNote(cloud(1300), ja), /次のリセットまで始められません/);
  assert.match(view.noahAllowanceNote(compute(3_600_000), ja), /今の計算は従量で、今月の上限額から引かれます/);
  assert.equal(view.noahAllowanceNote(agents(6), ja), '新しいAgentは、どれかを切るまでつなげません。');
  // 料金ごとの数が開いている時だけ、パッケージの中の接続を 1 個と数えると書く。
  assert.equal(view.noahAllowanceAbout(agents(1), ja, 'ja'), 'いまつないでいるAgentの数です。同じパッケージの中の接続は、まとめて1個と数えます。');
  assert.equal(view.noahAllowanceAbout({ ...agents(1), plan: undefined }, ja, 'ja'), 'いまつないでいるAgentの数です。');
  assert.deepEqual(view.noahCloudDayMeter([agents(1), cloud(600)]), { used: 600, limit: 2400, resetsAt: nextDay });
  assert.equal(view.noahCloudDayMeter([agents(1)]), null);
});

const ready = (allowances, extra = {}) => ({ status: 'ready', allowances, checkedAt: now, partial: false, ...extra });
const withSurface = (surface, options = {}) => screen({ ...options, modules: { ...options.modules, '@/components/noah-surface-context': { useNoahSurface: () => surface } } });

const accountMenu = (ui) => ui.mount('components/noah-account-menu.tsx#NoahAccountMenu', {
  profileHref: '/aries', pathname: '/noah', children: null,
});

void test('the neuron bar replaces the duplicate cloud row and shows the daily balance', async () => {
  const ui = withSurface({ allowances: ready([cloud(600), agents(5)]) }, {
    fetch: ({ url }) => {
      assert.equal(url, '/api/noah/profile?view=appearance');
      return { body: { displayName: 'Noah User', characterId: 'sora' } };
    },
  });
  const menu = accountMenu(ui);
  await menu.flush();
  const [trigger] = menu.find('button');
  const [popover] = menu.find('div').filter(node => node.props.popover === 'auto');
  assert.equal(trigger.props.popoverTarget, popover.props.id);
  assert.equal(trigger.props.title, '今日のクラウド · 残り 75%');
  assert.equal(menu.find('select')[0].props['aria-label'], '言語');
  // 本人のメニューの別の段に、SNS の自動の返事（/noah/sns。task 231、PR #289）と受け取り箱（/noah/inbox。task 234）の入口を足す。既存の順序は保つ。
  assert.deepEqual(menu.find('a').map(link => link.props.href), ['/aries', '/noah/manage/cloud?view=usage#noah-allowances', '/noah/esim', '/noah/shared-compute#pool-title', '/noah/sns', '/noah/inbox']);
  assert.match(menu.text(), /Noah User/);
  const dots = menu.find('li').filter(item => item.props['data-neuron-dot'] === true);
  assert.equal(dots.length, 33);
  assert.equal(dots.filter(item => item.props['data-state'] === 'expiring').length, 25);
  assert.match(menu.text(), /1,800 \/ 2,400 neuron/);
  assert.doesNotMatch(menu.text(), /今日のクラウド · 残り/);
  assert.ok(menu.find('img').every(img => img.props.src === '/brand/companions/sora.png'));
  const [fill] = menu.find('circle').filter(node => node.props.pathLength === '100');
  assert.equal(fill.props.strokeDasharray, '75 100');
});

void test('a blocked ring reports when requests return and the account menu remains available without allowance data', () => {
  const blocked = accountMenu(withSurface({ allowances: ready([cloud(1300)]) }));
  assert.equal(blocked.find('svg')[0].props['data-tone'], 'out');
  assert.match(blocked.find('button')[0].props.title, /新しい依頼は .+ から/);
  for (const allowances of [{ status: 'loading' }, { status: 'signin' }, { status: 'error' }, ready([]), null, undefined]) {
    const menu = accountMenu(withSurface({ allowances }));
    assert.equal(menu.find('svg').filter(node => node.props['data-tone']).length, 0);
    assert.equal(menu.find('button').length, 1);
    assert.equal(menu.find('a').length, 6, 'SNS（task 231）と受け取り箱（task 234）の入口を含む');
  }
  assert.equal(accountMenu(withSurface(null)).find('button').length, 1);
});

void test('the remaining-allowance section shows one card per allowance with what to do next', async () => {
  let reloaded = 0;
  const ui = withSurface({ allowances: ready([cloud(1300), compute(3_600_000), spend(400), agents(6)]), reloadAllowances: () => { reloaded++; } });
  const page = ui.mount('components/noah-allowance-overview.tsx');
  const [section] = page.find('section');
  assert.equal(section.props.id, 'noah-allowances');
  const cards = page.find('li');
  assert.deepEqual(cards.map((card) => card.props['data-tone']), ['out', 'low', 'ok', 'out']);
  assert.deepEqual(cards.map((card) => card.props['data-primary'] ?? false), [true, false, false, false]);
  const text = page.text();
  for (const expected of ['今日の無料クラウド', '新しい依頼は', '1,300 / 2,400 neuron', '今月の計算（専用クラウド）', '含まれる分を使い切りました', '今月の上限額（専用クラウド）', 'つなげるAgent', '新しいAgentは、どれかを切るまでつなげません。', '6 個のうち 6 個をつないでいます', '料金: 無料', '上の円に表示中']) {
    assert.ok(text.includes(expected), expected);
  }
  const hrefs = page.find('a').map((link) => link.props.href);
  assert.ok(hrefs.includes('/noah/preferences?view=network'));
  assert.ok(hrefs.includes('/noah/linux#monthly-statement'));
  await page.click('残りを読み直す');
  assert.equal(reloaded, 1);
  assert.equal(ui.calls.length, 0);
});

void test('the section explains sign-in, errors, empty and partial states without inventing numbers', async () => {
  const signin = withSurface({ allowances: { status: 'signin' } }).mount('components/noah-allowance-overview.tsx');
  // 2026-12-05: the sign-in entrance was replaced by the Noah eSIM entitlement (docs/structure/07).
  assert.match(signin.text(), /利用できるeSIMで接続すると、残りの枠を確認できます。/);
  assert.ok(signin.find('a').some((link) => link.props.href.startsWith('/noah/esim?') && decodeURIComponent(link.props.href).includes('/noah/manage/cloud?view=usage#noah-allowances')));
  let retried = 0;
  const failed = withSurface({ allowances: { status: 'error' }, reloadAllowances: () => { retried++; } }).mount('components/noah-allowance-overview.tsx');
  assert.ok(failed.find('div').some((node) => node.props.role === 'alert'));
  await failed.click('もう一度読み込む');
  assert.equal(retried, 1);
  const empty = withSurface({ allowances: ready([]) }).mount('components/noah-allowance-overview.tsx');
  assert.match(empty.text(), /まだ表示できる枠はありません。/);
  assert.equal(empty.find('li').length, 0);
  const partial = withSurface({ allowances: ready([agents(1)], { partial: true }) }).mount('components/noah-allowance-overview.tsx');
  assert.match(partial.text(), /一部の枠を確かめられませんでした。/);
});

void test('outside the shell the section reads the allowances itself, once, while the page is visible', async () => {
  const ui = withSurface(null, {
    document: { visibilityState: 'visible', hidden: false },
    fetch: async ({ url }) => (url === '/api/noah/usage/allowances' ? { body: { checkedAt: now, partial: false, allowances: [agents(2)] } } : { status: 404, body: {} }),
  });
  const page = ui.mount('components/noah-allowance-overview.tsx');
  await page.flush();
  assert.deepEqual(ui.calls.map((call) => [call.method, call.url]), [['GET', '/api/noah/usage/allowances']]);
  assert.match(page.text(), /残り 4 個/);
  const hidden = withSurface(null, { document: { visibilityState: 'hidden', hidden: true }, fetch: async () => ({ body: {} }) });
  hidden.mount('components/noah-allowance-overview.tsx');
  assert.equal(hidden.calls.length, 0);
  const signin = withSurface(null, { document: { visibilityState: 'visible', hidden: false }, fetch: async () => ({ status: 401, body: { error: 'x' } }) });
  const page2 = signin.mount('components/noah-allowance-overview.tsx');
  await page2.flush();
  assert.match(page2.text(), /eSIMで接続すると/);
});

void test('a saved profile photo takes precedence over the companion in the account menu', async () => {
  const photo = 'data:image/jpeg;base64,fixture';
  const menu = accountMenu(withSurface(null, {
    locale: 'en',
    fetch: () => ({ body: { avatar: photo, characterId: 'mugi' } }),
  }));
  await menu.flush();
  assert.ok(menu.find('img').every(img => img.props.src === photo));
  assert.equal(menu.find('select')[0].props['aria-label'], 'Language');
  assert.match(menu.text(), /Profile/);
});
