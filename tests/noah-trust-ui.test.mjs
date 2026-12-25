// 任せ方の画面（作業票 298・docs/services/noah-trust.md の「画面」）。ブラウザなしの画面の台（tests/fixtures/noah/screen.mjs）で確かめる。
// 確かめる事: 開いていない時は何も出ない。待ちの一覧と「許可する」「やめる」の body。8 行と 3 つの段。床より下は押せない。上限額の欄。6 つの言葉。
import test from 'node:test';
import assert from 'node:assert/strict';
import { screen } from './fixtures/noah/screen.mjs';
import * as intent from '../lib/owner-intent.ts';
import { NOAH_TRUST_CATEGORIES } from '../lib/noah-trust.ts';
import { NOAH_TRUST_MESSAGES } from '../lib/noah-i18n-trust.ts';

const owner = await intent.ownerScopeFor('trust-ui');
const NOW = Date.UTC(2026, 11, 14, 3);
const RID = 'a1f0a4b2-1111-4222-8333-444455556666';
const categories = (patch = {}) => NOAH_TRUST_CATEGORIES.map(r => ({ category: r.category, level: r.defaultLevel, defaultLevel: r.defaultLevel, floor: r.floor, trustNeedsCap: r.trustNeedsCap, capMinor: null, revision: 0, ...patch[r.category] }));
const waiting = [{ id: RID, category: 'identity', kind: 'ask', state: 'waiting', source: 'reward-scout', target: 'lancers.jp', items: ['identityDocument', 'name'], amountMinor: null, currency: null, createdAt: NOW - 60_000, expiresAt: NOW + 3_600_000, decidedAt: null, decidedVia: null, usedAt: null, revision: 1 }];
const view = (patch = {}) => ({ open: true, ownerScope: owner, categories: categories(), waiting: [], recent: [], ...patch });
const posts = calls => calls.filter(call => call.method === 'POST');
const button = (page, label, within) => page.nodes(within).filter(node => node.type === 'button').find(node => page.text(node) === label);
const rowOf = (page, category) => page.nodes().find(node => node.type === 'li' && node.props['data-trust-category'] === category);

void test('開いていない時・読めない時は、HTML に何も足さない', async () => {
  for (const reply of [{ body: { open: false } }, { status: 500, body: { error: 'x' } }, { status: 401, body: { error: 'x' } }]) {
    const ui = screen({ now: NOW, fetch: () => reply });
    const page = ui.mount('components/noah-trust-settings.tsx');
    assert.equal(page.nodes().length, 0, '読み込み中も、何も出さない');
    await page.tick(0);
    assert.equal(page.text(), '');
    assert.equal(page.nodes().length, 0);
    assert.ok(ui.calls.every(call => call.method === 'GET' && call.url === '/api/noah/trust'));
  }
});

void test('待ちの一覧: 種類・送り先・項目の種類・「許可する」「やめる」の body', async () => {
  const ui = screen({ now: NOW, fetch: ({ method }) => ({ body: method === 'POST' ? view() : view({ waiting }) }) });
  const page = ui.mount('components/noah-trust-settings.tsx');
  await page.tick(0);
  const text = page.text();
  assert.match(text, /任せ方/);
  assert.match(text, /許可を待っている事 1 件/);
  assert.match(text, /身分証・本人確認の書類を出す/);
  assert.match(text, /lancers\.jp/);
  assert.match(text, /項目: 本人確認の書類、氏名/);
  await page.press(button(page, '許可する'));
  await page.tick(0);
  const sent = posts(ui.calls);
  assert.equal(sent.length, 1);
  assert.deepEqual(sent[0].body, { action: 'decide', requestId: RID, answer: 'approve', via: 'screen', revision: 1 });
  assert.equal(sent[0].headers[intent.OWNER_SCOPE_HEADER], owner);
  assert.match(page.text(), /許可を待っている事 0 件/);

  const ui2 = screen({ now: NOW, fetch: ({ method }) => ({ body: method === 'POST' ? view() : view({ waiting }) }) });
  const page2 = ui2.mount('components/noah-trust-settings.tsx');
  await page2.tick(0);
  await page2.press(button(page2, 'やめる'));
  await page2.tick(0);
  assert.deepEqual(posts(ui2.calls)[0].body, { action: 'decide', requestId: RID, answer: 'deny', via: 'screen', revision: 1 });
});

void test('8 行と 3 つの段。床より下の段は押せず、理由が 1 行出る。押した段を送る', async () => {
  const ui = screen({ now: NOW, fetch: ({ method, body }) => ({ body: method === 'POST' ? view({ categories: categories({ send: { level: body.level, revision: 1 } }) }) : view() }) });
  const page = ui.mount('components/noah-trust-settings.tsx');
  await page.tick(0);
  const rows = page.nodes().filter(node => node.type === 'li' && node.props['data-trust-category']);
  assert.deepEqual(rows.map(node => node.props['data-trust-category']), ['money_out', 'payout_account', 'identity', 'personal', 'signup', 'send', 'publish', 'work']);
  for (const category of ['payout_account', 'identity']) {
    const row = rowOf(page, category);
    assert.equal(button(page, '任せる', row).props.disabled, true, category);
    assert.equal(button(page, '知らせる', row).props.disabled, false, category);
    assert.match(page.text(row), /この種類は「知らせる」より下げられません。/);
  }
  for (const category of ['personal', 'signup', 'send', 'publish', 'work', 'money_out'])
    assert.equal(button(page, '任せる', rowOf(page, category)).props.disabled, false, category);
  assert.equal(button(page, '知らせる', rowOf(page, 'identity')).props['aria-pressed'], true, '既定は知らせる（K7）');
  assert.equal(button(page, 'たずねる', rowOf(page, 'money_out')).props['aria-pressed'], true, '支払いだけは既定でたずねる');
  await page.press(button(page, 'たずねる', rowOf(page, 'send')));
  await page.tick(0);
  assert.deepEqual(posts(ui.calls)[0].body, { action: 'set', category: 'send', level: 'ask', revision: 0 });
  assert.equal(button(page, 'たずねる', rowOf(page, 'send')).props['aria-pressed'], true);
});

void test('お金を払う・送る: 上限額が無いと「任せる」は送らない。上限額と一緒に送る', async () => {
  const ui = screen({ now: NOW, fetch: ({ method, body }) => ({ body: method === 'POST' ? view({ categories: categories({ money_out: { level: 'trust', capMinor: body.capMinor, revision: 1 } }) }) : view() }) });
  const page = ui.mount('components/noah-trust-settings.tsx');
  await page.tick(0);
  const row = rowOf(page, 'money_out');
  assert.match(page.text(row), /任せても、知らせは必ず届きます。/);
  await page.press(button(page, '任せる', row));
  await page.tick(0);
  assert.equal(posts(ui.calls).length, 0);
  assert.match(page.text(), /任せる時は、1 回の上限額を決めてください。/);
  const input = page.nodes().find(node => node.type === 'input');
  await page.change(input, '5000');
  await page.press(button(page, '任せる', rowOf(page, 'money_out')));
  await page.tick(0);
  assert.deepEqual(posts(ui.calls)[0].body, { action: 'set', category: 'money_out', level: 'trust', capMinor: 5000, revision: 0 });
});

void test('6 つの言葉: 画面の文は全部、5 つの訳がある', async () => {
  for (const [source, values] of Object.entries(NOAH_TRUST_MESSAGES)) {
    assert.equal(values.length, 5, source);
    assert.ok(values.every(v => typeof v === 'string' && v.length > 0), source);
    for (const name of source.match(/\{[a-z]+\}/g) ?? []) assert.ok(values.every(v => v.includes(name)), `${source} ${name}`);
  }
  for (const rule of NOAH_TRUST_CATEGORIES) {
    assert.ok(Object.hasOwn(NOAH_TRUST_MESSAGES, rule.label), rule.label);
    assert.ok(Object.hasOwn(NOAH_TRUST_MESSAGES, rule.example), rule.example);
  }
  const ui = screen({ now: NOW, locale: 'en', fetch: () => ({ body: view({ waiting }) }) });
  const page = ui.mount('components/noah-trust-settings.tsx');
  await page.tick(0);
  assert.match(page.text(), /How much to leave to agents/);
  assert.match(page.text(), /1 waiting for your OK/);
  assert.doesNotMatch(page.text(), /たずねる|知らせる|任せる|許可する/);
  assert.match(page.text(), /Ask firstTell meJust do it/, '段の名前は、この辞書の訳（任せるを Allow にしない）');
  const ar = screen({ now: NOW, locale: 'ar', fetch: () => ({ body: view() }) }).mount('components/noah-trust-settings.tsx');
  await ar.tick(0);
  assert.doesNotMatch(ar.text(), /السماح/);
});
