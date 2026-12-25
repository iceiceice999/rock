// ニューロンが足りない時の見せ方（docs/precedents/rulings/noah-neuron.md の W-noah-neuron-5、R-noah-neuron-05）。
// 押すと手が出てボタンが跳ね返り、文と戻る時刻が出て、依頼は送られない。動きを減らす設定では動かさない。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import * as cloud from '../lib/noah-cloud-contract.ts';
import { screen } from './fixtures/noah/screen.mjs';

const component = 'components/noah-cloud-agent.tsx';
const projectId = cloud.NOAH_EVE_HERMES_PROJECT;
const now = Date.UTC(2026, 11, 25, 3), resetsAt = Date.UTC(2026, 11, 26);
const day = (used, patch = {}) => ({ kind: 'cloud-day', used, limit: 2400, canStart: used + 1200 <= 2400, resetsAt, reserve: 1200, ...patch });
const MESSAGE = '今日のあなたの無料のクラウドの枠を使い切りました。日本時間の朝 9 時に戻ります。';

function open({ allowances, start = () => ({ status: 202, body: { job: {} } }), profile = 'hermes', locale = 'ja', surface = true, clock = now, firstEarning, props = {} } = {}) {
  let reloads = 0;
  const ui = screen({
    locale, now: clock,
    modules: {
      '@/lib/noah-cloud-contract': cloud, './noah-ready-detail': { default: () => null }, './noah-workspace-panel': { default: () => null },
      '@/components/noah-surface-context': { useNoahSurface: () => surface ? { allowances: allowances === undefined ? null : { status: 'ready', allowances, checkedAt: clock, partial: false }, reloadAllowances: () => { reloads++; } } : null },
    },
    fetch: (request) => request.method === 'POST' ? start(request) : { body: { ownerScope: 'owner', connection: { id: 'c-1', state: 'connected' }, jobs: [], ...(firstEarning ? { firstEarning } : {}) } },
  });
  const page = ui.mount(component, { projectId, profile, providerFamilyId: null, ...props });
  const posts = () => ui.calls.filter((call) => call.method === 'POST' && call.url === '/api/noah/cloud-agents');
  const ask = async (text = '予定をまとめて') => {
    await page.change(page.find('textarea')[0], text);
    await page.submit(page.find('form')[0]);
  };
  const button = () => page.find('button').find((node) => node.props['aria-describedby'] || /依頼する|Send|受付中/u.test(page.text(node)));
  const hand = () => page.nodes().filter((node) => node.props['data-noah-neuron-hand'] !== undefined);
  const notice = () => page.nodes().filter((node) => node.props['data-noah-neurons-out'] !== undefined);
  return { ui, page, posts, ask, button, hand, notice, reloads: () => reloads };
}

void test('pressing with less than one request left shows the hand and the text with the return time, and sends nothing', async () => {
  const w = open({ allowances: [day(1300)] });
  await w.page.tick(0);
  assert.equal(w.hand().length + w.notice().length, 0, '押すまでは出さない');
  await w.page.change(w.page.find('textarea')[0], '予定');
  assert.ok(!w.button().props.disabled, '押せる（押すと跳ね返す）');
  await w.ask();
  assert.equal(w.posts().length, 0);
  assert.equal(w.hand().length, 1);
  assert.equal(w.hand()[0].props['aria-hidden'], 'true');
  const [notice] = w.notice();
  assert.equal(notice.props.role, 'alert');
  const text = w.page.text(notice);
  assert.ok(text.includes(MESSAGE), text);
  assert.match(text, /に戻ります（.+後）/u);
  assert.match(text, /戻る数 2,400 ニューロン/u);
  assert.match(text, /eSIM で月の枠が付きます（準備中）/u);
  assert.equal(w.button().props['aria-describedby'], notice.props.id, '読み上げる道具に、ボタンの説明としても伝わる');
  assert.equal(w.page.find('textarea')[0].props.value, '予定をまとめて', '入力は消えない');
});

void test('each press bounces again without sending; the confirm button cannot slip past either', async () => {
  const w = open({ allowances: [day(2400)] });
  await w.page.tick(0);
  const seen = [];
  for (let i = 0; i < 3; i++) { await w.ask(); seen.push(w.button().props['data-bounce']); }
  assert.deepEqual(seen, [2, 1, 2]);
  assert.equal(w.posts().length, 0);
  assert.equal(w.hand().length, 1);
  assert.ok(w.reloads() >= 3, '残りを読み直す（増えていれば、次は送れる）');
});

void test('enough neurons, an unknown balance and a passed reset time send as usual', async () => {
  for (const options of [{ allowances: [day(1200)] }, { allowances: undefined }, { allowances: [] }, { surface: false }, { allowances: [day(2400)], clock: resetsAt + 1 }]) {
    const w = open(options);
    await w.page.tick(0);
    await w.ask();
    assert.equal(w.posts().length, 1, JSON.stringify(options));
    assert.equal(w.hand().length, 0);
  }
});

void test('a refusal by the cloud for the same reason is shown the same way; other refusals are not', async () => {
  const refused = open({ allowances: [day(0)], start: () => ({ status: 429, body: { error: MESSAGE } }) });
  await refused.page.tick(0);
  await refused.ask();
  assert.equal(refused.posts().length, 1);
  assert.equal(refused.hand().length, 1);
  assert.ok(refused.page.text(refused.notice()[0]).includes(MESSAGE));
  assert.equal(refused.page.text().split(MESSAGE).length - 1, 1, '同じ文を 2 回出さない');
  const busy = open({ allowances: [day(0)], start: () => ({ status: 429, body: { error: 'クラウドの利用枠が埋まっています。時間をおいて再試行してください。' } }) });
  await busy.page.tick(0);
  await busy.ask();
  assert.equal(busy.hand().length, 0);
  assert.match(busy.page.text(), /利用枠が埋まっています/u);
});

void test('work that uses no model is not stopped, and the end of the trial does not lock the button', async () => {
  const thinking = open({ allowances: [day(2400)], profile: 'thinking' });
  await thinking.page.tick(0);
  await thinking.ask('材料をそろえる');
  assert.equal(thinking.posts().length, 1);
  const ended = open({ allowances: [day(0)], firstEarning: { availableMs: 0, usedMs: 9_000_000 } });
  await ended.page.tick(0);
  await ended.ask();
  assert.equal(ended.posts().length, 1, 'お試しが終わっても、無料の枠で頼める（R-noah-free-paid-01）');
});

void test('the bounce is about 0.4 s from one named constant and stops for people who reduce motion; English is translated', async () => {
  const source = readFileSync(new URL(`../${component}`, import.meta.url), 'utf8');
  assert.match(source, /export const NOAH_NEURON_BOUNCE_MS = 400;/u);
  assert.match(source, /'--noah-bounce': `\$\{NOAH_NEURON_BOUNCE_MS\}ms`/u);
  const css = readFileSync(new URL('../components/noah-cloud-agent.module.css', import.meta.url), 'utf8');
  const start = css.indexOf('@media(prefers-reduced-motion:no-preference){');
  const allowed = css.slice(start, css.indexOf('\n}', start));
  assert.equal(allowed.match(/animation:/gu).length, 3);
  assert.equal(css.match(/animation:/gu).length, 3, '動きは、減らす設定が無い時の中だけ');
  assert.doesNotMatch(css.replace(allowed, ''), /\.hand\{[^}]*display:none/u);
  const w = open({ allowances: [day(2400)], locale: 'en' });
  await w.page.tick(0);
  await w.ask();
  const text = w.page.text(w.notice()[0]);
  assert.match(text, /You have used your free cloud allowance/u);
  assert.doesNotMatch(text, /[\u3040-\u30ff\u4e00-\u9fff]/u);
});
