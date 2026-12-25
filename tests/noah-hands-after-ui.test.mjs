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
  for (const text of [...used, ...labels, ...ledger, ...notices, '待っている返信・納品が見つかりません。', '返信・納品・着金を読み書きできませんでした。']) {
    for (const locale of ['en', 'zh-CN', 'ko', 'es', 'ar']) assert.notEqual(noahTranslate(locale, text), text, `${locale}: ${text}`);
  }
});
