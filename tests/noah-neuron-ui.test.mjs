// ニューロンのカード（作業票 283 の 2.5）。設定 NOAH_NEURON_PAID が開いている時だけ API が neurons を付け、メニューに 3 つの数を出す。
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import * as view from '../components/noah-allowance-view.ts';
import { NOAH_NEURON_MENU_MESSAGES } from '../lib/noah-i18n-neuron-menu.ts';
import { NOAH_MESSAGES } from '../lib/noah-i18n.ts';
import { NOAH_NEURON_CAP_HREF } from '../lib/noah-neuron-meter.ts';
import { createNoahAllowancesApi } from '../lib/noah-allowance.ts';
import { screen } from './fixtures/noah/screen.mjs';

const now = Date.UTC(2026, 11, 4, 3, 20);
const nextDay = Date.UTC(2026, 11, 5);
const cloud = (used) => ({ kind: 'cloud-day', used, limit: 2400, canStart: used + 1200 <= 2400, resetsAt: nextDay, reserve: 1200 });
const expiry = Date.UTC(2027, 2, 31, 3);
const esim = { plan: 'esim', month: { left: 68_200, included: 100_000 }, stored: { total: 1240, earliestExpiresAt: expiry }, postpay: { usedMinor: 0, capMinor: 3000 } };
const ready = (allowances, extra = {}) => ({ status: 'ready', allowances, checkedAt: now, partial: false, ...extra });
const menuWith = (surface) => screen({ modules: { '@/components/noah-surface-context': { useNoahSurface: () => surface } } })
  .mount('components/noah-account-menu.tsx#NoahAccountMenu', { profileHref: '/aries', pathname: '/noah', children: null });

void test('新しい文は 6 つの言葉で、辞書に入っている', () => {
  for (const source of ['ニューロン', '今月の分', 'たまっている分', '今月の後払い', '今日の無料の分', '続けるには、月の上限を決めてください', '{used} 円 / 上限 {cap} 円', '{total}（一番早い期限: {date}）']) {
    assert.equal(NOAH_NEURON_MENU_MESSAGES[source]?.length, 5, source);
    assert.deepEqual(NOAH_MESSAGES[source], NOAH_NEURON_MENU_MESSAGES[source], source);
  }
});

void test('上限の画面へのリンクは、メニューと受付で同じ', () => {
  const source = readFileSync(new URL('../components/noah-account-menu.tsx', import.meta.url), 'utf8');
  assert.ok(source.includes(`const NEURON_CAP_HREF = '${NOAH_NEURON_CAP_HREF}';`));
});

void test('応答の形: neurons は形が正しい時だけ読む。無い時は今の形のまま', () => {
  const base = { checkedAt: now, partial: false, allowances: [cloud(0)] };
  assert.equal('neurons' in view.readNoahAllowances(base), false);
  assert.deepEqual(view.readNoahAllowances({ ...base, neurons: esim }).neurons, esim);
  assert.equal('neurons' in view.readNoahAllowances({ ...base, neurons: { ...esim, plan: 'gold' } }), false);
  assert.equal('neurons' in view.readNoahAllowances({ ...base, neurons: { ...esim, stored: { total: -1, earliestExpiresAt: null } } }), false);
});

void test('残りの枠の入口: 読み元が無い時は neurons を付けない。ある時だけ付ける', async () => {
  const request = new Request('https://avoado.si/api/noah/usage/allowances');
  const deps = { authenticate: async () => 'u1', now: () => now, cloudReserve: 1200 };
  const closed = await (await createNoahAllowancesApi(deps)(request)).json();
  assert.deepEqual(closed, { allowances: [], checkedAt: now, partial: false });
  const open = await (await createNoahAllowancesApi({ ...deps, neurons: async () => esim })(request)).json();
  assert.deepEqual(open.neurons, esim);
});

void test('eSIM の人: 今月の分・たまっている分・今月の後払い。丸は今月の分が緑、たまっている分がオレンジ', async () => {
  const menu = menuWith({ allowances: ready([cloud(600)], { neurons: esim }) });
  await menu.flush();
  const text = menu.text();
  assert.match(text, /ニューロン/);
  assert.match(text, /今月の分68,200 \/ 100,000/);
  assert.match(text, /たまっている分1,240（一番早い期限: 3月31日）/);
  assert.match(text, /今月の後払い0 円 \/ 上限 3,000 円/);
  assert.match(text, /今月の分 = 緑/);
  const dots = menu.find('li').filter(item => item.props['data-neuron-dot'] === true);
  assert.equal(dots.filter(item => item.props['data-state'] === 'month').length, 23);
  assert.equal(dots.filter(item => item.props['data-state'] === 'expiring').length, 1);
});

void test('上限 0 の人には、上限の画面へのリンクを出す', async () => {
  const menu = menuWith({ allowances: ready([], { neurons: { ...esim, postpay: { usedMinor: 0, capMinor: 0 } } }) });
  await menu.flush();
  const link = menu.find('a').find(node => node.props.href === NOAH_NEURON_CAP_HREF);
  assert.ok(link);
  assert.match(menu.text(), /続けるには、月の上限を決めてください/);
});

void test('無料の人: 今日の無料の分と、たまっている分', async () => {
  const menu = menuWith({ allowances: ready([cloud(600)], { neurons: { plan: 'free', month: null, stored: { total: 0, earliestExpiresAt: null }, postpay: null } }) });
  await menu.flush();
  const text = menu.text();
  assert.match(text, /今日の無料の分1,800 \/ 2,400 ニューロン/);
  assert.match(text, /たまっている分0/);
  assert.doesNotMatch(text, /今月の後払い/);
});

void test('設定が閉じている時（neurons が無い）、カードに新しい文は 1 つも出ない', async () => {
  const menu = menuWith({ allowances: ready([cloud(600)]) });
  await menu.flush();
  const text = menu.text();
  // 呼び名の「ニューロン」は、2026-12-25 から、閉じている時の画面でも使う。新しい文だけを見る。
  for (const word of ['今月の分', 'たまっている分', '今月の後払い']) assert.doesNotMatch(text, new RegExp(word));
  assert.equal(menu.find('dl').length, 0);
});
