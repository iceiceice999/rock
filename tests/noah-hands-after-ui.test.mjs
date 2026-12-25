// 受注の後の手の画面（W-noah-job-fetch-3）。手本は tests/noah-hands-ui.test.mjs。
// 確かめる事: 閉じている時・出す物が無い時は何も出ない。出る着金は、照合が済んだ物だけ。本人が送る物の「送った」「送らない」の body。文は全部、辞書にある。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { screen } from './fixtures/noah/screen.mjs';
import * as intent from '../lib/owner-intent.ts';
import { NOAH_MANDATE_TEXT, NOAH_MANDATE_TEXT_VERSION } from '../lib/noah-hands.ts';
import { findWording } from '../scripts/check-noah-wording.mjs';

const owner = await intent.ownerScopeFor('hands-after-ui');
const agentId = 'b535ad77-8070-4019-9ed6-ba9ba224cd03';
const NOW = Date.UTC(2026, 11, 14, 3);
const view = (patch = {}) => ({ open: true, ownerScope: owner, items: [], payments: [], ...patch });
const PAYMENT = { id: 'p1', venue: 'ココナラの公開の募集', order: 'coconala_100', bankYen: 3900, postedOn: '2026-12-12', reconciledAt: NOW };
const ITEM = { callId: 'c1', kind: 'reply', venue: 'ココナラの公開の募集', url: 'https://coconala.com/requests/100', order: 'coconala_100', item: 'm1', why: 'rule_forbidden', group: 'rule', text: '返信の文です', expiresAt: NOW + 3_600_000 };

void test('閉じている時・読めない時・出す物が無い時: HTML に何も足さない', async () => {
  for (const reply of [{ body: { open: false } }, { status: 500, body: { error: 'x' } }, { body: view() }, { body: { open: true, ownerScope: owner } }]) {
    const ui = screen({ now: NOW, fetch: () => reply });
    const page = ui.mount('components/noah-hands-after.tsx', { personalAgentId: agentId });
    assert.equal(page.nodes().length, 0);
    await page.tick(0);
    assert.equal(page.nodes().length, 0);
    assert.ok(ui.calls.every((call) => call.method === 'GET' && call.url === `/api/noah/hands/after?agentId=${agentId}`));
  }
});

void test('照合が済んだ着金だけが出る。額は、口座に入った額。見込み・目標の言葉は無い', async () => {
  const page = screen({ now: NOW, fetch: () => ({ body: view({ payments: [PAYMENT] }) }) }).mount('components/noah-hands-after.tsx', { personalAgentId: agentId });
  await page.tick(0);
  assert.match(page.text(), /照合が済んだ着金/);
  assert.match(page.text(), /売り場の入金の記録と、口座の着金が合った物だけを出しています。/);
  assert.match(page.text(), /2026-12-12 に着金・3,900 円/);
  assert.doesNotMatch(page.text(), /見込み|試算|目標|予定|あなたが送る返信・納品/);
  assert.equal(page.find('button').length, 0);
});

void test('本人が送る物: 文・理由・売り場の頁が出る。「送った」「送らない」の body は決まった形', async () => {
  let state = view({ items: [ITEM, { ...ITEM, callId: 'c2', kind: 'delivery', group: 'ask', text: '納品の物です', url: null }] });
  const ui = screen({ now: NOW, fetch({ method, body, headers }) {
    if (method === 'GET') return { body: state };
    assert.equal(headers[intent.OWNER_SCOPE_HEADER], owner);
    state = view({ items: state.items.filter((item) => item.callId !== body.callId) });
    return { body: state };
  } });
  const page = ui.mount('components/noah-hands-after.tsx', { personalAgentId: agentId });
  await page.tick(0);
  assert.match(page.text(), /あなたが送る返信・納品/);
  assert.match(page.text(), /返信の文です/);
  assert.match(page.text(), /売り場の決まりで、自動では送りません。あなたが送ってください。/);
  assert.match(page.text(), /値段・納期・個人の情報に関わる話です。あなたが決めて、送ってください。/);
  assert.deepEqual(page.find('a').map((node) => node.props.href), ['https://coconala.com/requests/100']);
  const press = async (name, index = 0) => { page.find('button').filter((n) => page.text(n) === name)[index].props.onClick(); await page.tick(0); };
  await press('送った');
  assert.deepEqual(ui.calls.filter((c) => c.method === 'POST').at(-1).body, { action: 'item.report', agentId, callId: 'c1', result: 'sent' });
  assert.doesNotMatch(page.text(), /返信の文です/);
  await press('送らない');
  assert.deepEqual(ui.calls.filter((c) => c.method === 'POST').at(-1).body, { action: 'item.report', agentId, callId: 'c2', result: 'declined' });
  assert.equal(page.nodes().length, 0);
});

void test('どの受注の、どの文への返事かが 1 行で出る（同じ売り場の 2 件を、取り違えない）。理由は事実に合わせる: 決まりを読めていない売り場と、口が無い時は、決まりのせいにしない', async () => {
  const items = [
    ITEM, { ...ITEM, callId: 'c2', order: 'coconala_101', item: 'm7' }, { ...ITEM, callId: 'c3', kind: 'delivery', order: 'coconala_102', item: '2' },
    { ...ITEM, callId: 'c4', group: 'unread' }, { ...ITEM, callId: 'c5', group: 'desk' }, { ...ITEM, callId: 'c6', group: 'look' },
  ];
  const page = screen({ now: NOW, fetch: () => ({ body: view({ items }) }) }).mount('components/noah-hands-after.tsx', { personalAgentId: agentId });
  await page.tick(0);
  const rows = page.find('li').map((node) => page.text(node));
  assert.match(rows[0], /受注 coconala_100・相手の文 m1 への返事/u);
  assert.match(rows[1], /受注 coconala_101・相手の文 m7 への返事/u);
  assert.match(rows[2], /受注 coconala_102・2 版目の納品/u);
  assert.match(rows[3], /まだ確かめられていません/u);
  assert.match(rows[4], /自動で送る道が、まだありません/u);
  assert.match(rows[5], /受け取りの確認だけの返信ではない/u);
  for (const row of rows.slice(3)) assert.doesNotMatch(row, /売り場の決まりで、自動では送りません/u);
});

void test('相手の文を読めない時と、本人が要る条件（電話など）の時は、それぞれの理由が出る。値段・納期・個人の情報のせいにしない', async () => {
  const { NOAH_HANDS_AFTER_MESSAGES } = await import('../lib/noah-i18n-hands-after.ts');
  const { noahTranslate } = await import('../lib/noah-i18n.ts');
  const items = ['message_unread', 'ask_person', 'ask_price', 'ask_due', 'ask_personal', undefined, 'toString'].map((why, index) => ({ ...ITEM, callId: `c${String(index)}`, why, group: 'ask' }));
  const page = screen({ now: NOW, fetch: () => ({ body: view({ items }) }) }).mount('components/noah-hands-after.tsx', { personalAgentId: agentId });
  await page.tick(0);
  const rows = page.find('li').map((node) => page.text(node));
  const texts = [/相手の文を読めなかったので、自動では送りません。[^<]*あなたが送ってください。/u, /電話・面談・資格など、あなた本人が要る条件が入っています。/u];
  for (const [index, text] of texts.entries()) { assert.match(rows[index], text); assert.doesNotMatch(rows[index], /値段・納期・個人の情報/u); }
  for (const row of rows.slice(2)) assert.match(row, /値段・納期・個人の情報に関わる話です。/u);
  for (const text of texts) {
    const source = Object.keys(NOAH_HANDS_AFTER_MESSAGES).find((key) => text.test(key));
    const shown = ['en', 'zh-CN', 'ko', 'es', 'ar'].map((locale) => noahTranslate(locale, source));
    assert.equal(new Set([source, ...shown]).size, 6);
  }
});

void test('理由の分け方: 印が無い売り場・表の決まりが未確認の売り場は unread、口が無い時は desk、決まりを読んである売り場は rule', async () => {
  const { afterWhyGroup } = await import('../lib/noah-hands-after-api.ts');
  assert.deepEqual([['rule_unknown', 'crowdworks-jobs'], ['venue_manual', 'crowdworks-jobs'], ['venue_manual', 'coconala-requests'], ['rule_forbidden', 'coconala-requests'], ['no_desk', 'coconala-requests'], ['not_plain', 'coconala-requests'], ['ask_price', 'coconala-requests'], ['not_delivered', 'coconala-requests'], [null, 'x']]
    .map(([why, source]) => afterWhyGroup(why, source)), ['unread', 'unread', 'rule', 'rule', 'desk', 'look', 'ask', 'failed', 'rule']);
  // 6 つの言葉のどれも、「決まりが許していない」と言い切らない。
  const { NOAH_HANDS_AFTER_MESSAGES } = await import('../lib/noah-i18n-hands-after.ts');
  for (const text of NOAH_HANDS_AFTER_MESSAGES['売り場の決まりで、自動では送りません。あなたが送ってください。']) assert.doesNotMatch(text, /do not allow|no permiten|لا تسمح/u);
});

void test('手の記録: 待っている返信を「渡しました」と書かない。確かめている間は、本人が送るのを待っているとも書かない。送らなかった物は、失敗と書かない', async () => {
  const call = (id, state, extra) => ({ id, hand: 'earn.reply.send', destination: 'coconala-requests', target: id, decision: 'run', reason: null, state, createdAt: NOW, ...extra });
  const body = {
    open: true, ownerScope: owner, ledger: [{ name: 'earn.reply.send', kind: 'send', status: 'ready', label: '返信を送る', summary: '' }, { name: 'earn.delivery.submit', kind: 'send', status: 'ready', label: '納品する', summary: '' }], agentHands: ['earn.reply.send', 'earn.delivery.submit'],
    destinations: [], mandate: { text: NOAH_MANDATE_TEXT, textVersion: NOAH_MANDATE_TEXT_VERSION, ackText: '' }, acceptanceUnread: true,
    limits: { sendsPerDayDefault: 10, sendsPerDayMax: 30, signupsPerMonthDefault: 5, signupsPerMonthMax: 10, repliesPerDay: 30, deliveriesPerDay: 10, monthsDefault: 12, monthsMax: 12 }, mandates: [],
    calls: [call('a', 'claimed', { after: 'waiting_owner' }), call('b', 'claimed', { after: 'unknown' }), call('c', 'failed', { after: 'declined', reason: 'owner_declined' }), call('d', 'failed', { after: 'expired', reason: 'expired_unsent' }), call('e', 'sent', { after: 'sent' }), call('f', 'claimed', { hand: 'earn.sources.read' })],
  };
  const page = screen({ now: NOW, fetch: ({ url }) => ({ body: url.startsWith('/api/noah/hands/after') ? { open: false } : body }) }).mount('components/noah-hands.tsx', { personalAgentId: agentId });
  await page.tick(0);
  const rows = page.find('li').filter((node) => node.props['data-hand-state']).map((node) => page.text(node));
  for (const [index, text] of ['あなたが送るのを待っています', '売り場の記録で確かめています', '送らないと決めました', '「送った」の返事がないまま、期限が来ました', '渡しました', '動かしています'].entries()) assert.ok(rows[index].includes(text), `${String(index)}: ${rows[index]}`);
  for (const row of rows.slice(0, 4)) assert.doesNotMatch(row, /渡しました|失敗/u);
  // 同意の前に、合格の条件が使えない事と、返信・納品の上限が出る。
  assert.match(page.text(), /合格の条件は、機械で読めないか、語が 1 つだけです/u);
  assert.match(page.text(), /返信は 24 時間に 30 件まで、納品は 10 件まで/u);
  const { noahTranslate } = await import('../lib/noah-i18n.ts');
  for (const text of ['あなたが送るのを待っています', '売り場の記録で確かめています']) assert.notEqual(noahTranslate('en', text), 'Done');
});

void test('手の画面の中: 受注の後の手を持つ Agent の時だけ、この部品が入る（持たない Agent では、読みにも行かない）', async () => {
  const hands = (agentHands) => ({
    open: true, ownerScope: owner, ledger: agentHands.map((name) => ({ name, kind: 'send', status: 'ready', label: name, summary: '' })), agentHands,
    destinations: [{ id: 'coconala-requests', level: 'none', label: 'ココナラの公開の募集' }], mandate: { text: NOAH_MANDATE_TEXT, textVersion: NOAH_MANDATE_TEXT_VERSION, ackText: '' },
    limits: { sendsPerDayDefault: 10, sendsPerDayMax: 30, signupsPerMonthDefault: 5, signupsPerMonthMax: 10, monthsDefault: 12, monthsMax: 12 }, mandates: [], calls: [],
  });
  for (const [agentHands, expected] of [[['earn.sources.read', 'earn.proposal.send'], 0], [['earn.proposal.send', 'earn.payment.readback'], 1]]) {
    const ui = screen({ now: NOW, fetch: ({ url }) => ({ body: url.startsWith('/api/noah/hands/after') ? view({ payments: [PAYMENT] }) : hands(agentHands) }) });
    const page = ui.mount('components/noah-hands.tsx', { personalAgentId: agentId });
    await page.tick(0); await page.tick(0);
    assert.equal(ui.calls.filter((call) => call.url.startsWith('/api/noah/hands/after')).length, expected, agentHands.join());
    assert.equal(/照合が済んだ着金/.test(page.text()), expected === 1);
  }
});

void test('画面の文: 部品の文は全部、6 つの言葉の辞書にあり、{穴} がそろう。入金の約束の形は無い', async () => {
  const { NOAH_HANDS_AFTER_MESSAGES } = await import('../lib/noah-i18n-hands-after.ts');
  const { noahTranslate } = await import('../lib/noah-i18n.ts');
  const holes = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort((a, b) => a.localeCompare(b)).join(',');
  for (const [source, translations] of Object.entries(NOAH_HANDS_AFTER_MESSAGES)) {
    assert.equal(translations.length, 5, source);
    for (const [index, translation] of translations.entries()) {
      assert.equal(holes(translation), holes(source), source);
      assert.equal(noahTranslate(['en', 'zh-CN', 'ko', 'es', 'ar'][index], source), translation, source);
      assert.deepEqual(findWording(translation), [], translation);
    }
    assert.deepEqual(findWording(source), [], source);
  }
  const component = readFileSync(new URL('../components/noah-hands-after.tsx', import.meta.url), 'utf8');
  const used = [...component.matchAll(/\bt\('([^']+)'/g)].map((m) => m[1]);
  const labels = [...component.matchAll(/(?:: |\(|\? )'([^']+)'/g)].map((m) => m[1]).filter((s) => /[ぁ-んァ-ン一-龥]/u.test(s));
  assert.ok(used.length >= 8 && labels.length >= 6);
  const standing = readFileSync(new URL('../components/noah-standing.tsx', import.meta.url), 'utf8');
  const notices = ['hands:after', 'hands:sent', 'hands:acceptance'].map((code) => new RegExp(`case '${code}': return '([^']+)';`, 'u').exec(standing)?.[1]);
  assert.ok(notices.every(Boolean));
  // 手の台帳の、受注の後の 3 つの手の名前と説明（Eve の設計案の画面に出る）。
  const { NOAH_HAND_LEDGER } = await import('../lib/noah-hands.ts');
  const ledger = ['earn.payment.readback', 'earn.reply.send', 'earn.delivery.submit'].flatMap((hand) => [NOAH_HAND_LEDGER[hand].label, NOAH_HAND_LEDGER[hand].summary]);
  assert.ok(ledger.every((text) => !/予定|まだ使えません/u.test(text)));
  const lines = ['受注 {order}・相手の文 {item} への返事', '受注 {order}・{item} 版目の納品'];
  assert.ok(lines.every((text) => component.includes(text)));
  for (const text of [...used, ...labels, ...lines, ...ledger, ...notices, '待っている返信・納品が見つかりません。', '返信・納品・着金を読み書きできませんでした。']) {
    for (const locale of ['en', 'zh-CN', 'ko', 'es', 'ar']) assert.notEqual(noahTranslate(locale, text), text, `${locale}: ${text}`);
  }
});

void test('自動で答えなかった理由: 片付いていない返信がある・ほかにも答えていない文がある・添付がある。それぞれの文が、6 つの言葉で出る', async () => {
  const { NOAH_HANDS_AFTER_MESSAGES } = await import('../lib/noah-i18n-hands-after.ts');
  const { noahTranslate } = await import('../lib/noah-i18n.ts');
  const { afterWhyGroup } = await import('../lib/noah-hands-after-api.ts');
  const whys = ['reply_waiting', 'unanswered', 'attachment'];
  assert.deepEqual(whys.map((why) => afterWhyGroup(why, 'coconala-requests')), ['look', 'look', 'look']);
  const items = whys.map((why, index) => ({ ...ITEM, callId: `c${String(index)}`, why, group: 'look' }));
  const page = screen({ now: NOW, fetch: () => ({ body: view({ items }) }) }).mount('components/noah-hands-after.tsx', { personalAgentId: agentId });
  await page.tick(0);
  const rows = page.find('li').map((node) => page.text(node));
  for (const [index, text] of [/まだ片付いていない返信があります。/u, /ほかにもまだ答えずに残っています。/u, /相手の文に添付があります。/u].entries()) {
    assert.match(rows[index], text);
    assert.match(rows[index], /自動では送りません/u);
    const source = Object.keys(NOAH_HANDS_AFTER_MESSAGES).find((key) => text.test(key));
    assert.equal(new Set([source, ...['en', 'zh-CN', 'ko', 'es', 'ar'].map((locale) => noahTranslate(locale, source))]).size, 6);
  }
});

void test('止めている売り場の下書き: 「今、止めています」の理由つきで残る（文・「送った」「送らない」も）。止まっていない物には、その文を出さない。知らせの文も、6 つの言葉にある', async () => {
  const { NOAH_HANDS_AFTER_MESSAGES } = await import('../lib/noah-i18n-hands-after.ts');
  const { noahTranslate } = await import('../lib/noah-i18n.ts');
  const mount = async (patch) => { const page = screen({ now: NOW, fetch: () => ({ body: view(patch) }) }).mount('components/noah-hands-after.tsx', { personalAgentId: agentId }); await page.tick(0); return page; };
  const page = await mount({ items: [ITEM], stopped: [{ ...ITEM, callId: 'c9', order: 'coconala_109', text: '止まっている文です' }] });
  const rows = page.find('li').map((node) => page.text(node));
  assert.equal(rows.length, 2);
  assert.doesNotMatch(rows[0], /止めています/u);
  assert.match(rows[1], /この売り場は、今、止めています。Noah からは何も送りません。/u);
  for (const text of ['受注 coconala_109', '止まっている文です', '送った', '送らない']) assert.ok(rows[1].includes(text), text);
  // 止まっている物だけの時も、消えない。形の違う返事では、何も出さない。
  assert.equal((await mount({ stopped: [ITEM] })).find('li').length, 1);
  assert.equal((await mount({ stopped: 'x' })).nodes().length, 0);
  const standing = readFileSync(new URL('../components/noah-standing.tsx', import.meta.url), 'utf8');
  const unsure = /case 'hands:unsure': return '([^']+)';/u.exec(standing)?.[1];
  for (const source of [unsure, Object.keys(NOAH_HANDS_AFTER_MESSAGES).find((key) => key.startsWith('この売り場は、今、止めています'))]) {
    assert.equal(new Set([source, ...['en', 'zh-CN', 'ko', 'es', 'ar'].map((locale) => noahTranslate(locale, source))]).size, 6);
  }
});

void test('押す所の大きさ: 「売り場の頁を開く」のリンクとボタンは、高さも幅も 44 px 以上の決まりを持つ（後ろの決まりで、小さくもしない）', async () => {
  const css = readFileSync(new URL('../components/noah-standing.module.css', import.meta.url), 'utf8').replaceAll(/\/\*[\s\S]*?\*\//gu, '');
  const px = (body, name) => [...body.matchAll(new RegExp(`(?:^|;)\\s*${name}\\s*:\\s*([^;]+)`, 'gu'))].map((m) => Number(/^(\d+(?:\.\d+)?)px$/u.exec(m[1].trim())?.[1] ?? Number.NaN));
  /** その印に当たる決まりの、中身を全部（狭い画面の決まりの中の物も）。 */
  const rules = (selector) => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/gu)].filter((m) => m[1].split(',').some((s) => s.trim() === selector)).map((m) => m[2]);
  for (const selector of ['.actions a', '.panel button']) {
    const bodies = rules(selector).join(';');
    for (const name of ['min-height', 'min-width']) {
      const sizes = px(bodies, name);
      assert.ok(sizes.length >= 1 && sizes.every((size) => size >= 44), `${selector} ${name}: ${sizes.join()}`);
    }
    for (const name of ['max-height', 'height']) assert.ok(px(bodies, name).every((size) => size >= 44), `${selector} ${name}`);
  }
  // 行の中の文字（inline）のままでは、高さの決まりが効かない。
  assert.match(rules('.actions a').join(';'), /(?:^|;)\s*display\s*:\s*(?:inline-)?(?:flex|block)\b/u);
  // 画面のリンクは、その決まりが当たる場所（actions）の中だけにある。
  const page = screen({ now: NOW, fetch: () => ({ body: view({ items: [ITEM], stopped: [{ ...ITEM, callId: 'c2' }] }) }) }).mount('components/noah-hands-after.tsx', { personalAgentId: agentId });
  await page.tick(0);
  const links = (node) => (Array.isArray(node) ? node.flatMap(links) : node && typeof node === 'object' ? [...(node.type === 'a' ? [node] : []), ...links(node.props?.children)] : []);
  const inside = page.nodes().filter((node) => node.props?.className === 'actions').flatMap((node) => links(node.props.children));
  assert.deepEqual([page.find('a').length, inside.length], [2, 2]);
});
