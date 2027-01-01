import assert from 'node:assert/strict';
import test from 'node:test';
import { screen } from './fixtures/noah/screen.mjs';

const show = '売上と入金の CSV を照らす';
const hide = '照合を閉じて読み込んだ明細を消す';

async function setup(locale = 'ja', field = 'result') {
  const turn = { runId: 'run-1', stepId: 'step-1', label: '試した結果を選ぶ', why: '検収と入金を分けます。', where: '手元', field };
  const button = { open: true, state: 'running', revision: 3, sheet: {}, active: [], turns: [turn] };
  const view = { open: true, plan: { state: 'ready', options: [], ask: [], gains: [], needSkill: false }, run: null, earn: { ownerScope: 'owner-scope' }, buttonAvailable: true };
  const posts = [];
  const ui = screen({ locale, fetch: async ({ method, url, body }) => {
    if (method === 'GET' && url === '/api/eve/earn?action=sheet') return { body: structuredClone(button) };
    if (method === 'GET' && url.startsWith('/api/eve/earn')) return { body: view };
    assert.equal(method + ' ' + url, 'POST /api/noah/standing');
    posts.push(body);
    return { body: { result: { earn: 'submitted' } } };
  } });
  const page = ui.mount('components/eve-earn-plan.tsx', { view, onPick() {}, sendId: 'ui-test' });
  await page.flush();
  return { page, ui, posts };
}

void test('同額でも入金は本人が選ぶ。CSV は送らず、照合を閉じると明細が消える', async () => {
  const { page, ui, posts } = await setup();
  const before = ui.calls.length;
  assert.equal(page.find('input').length, 0);
  assert.match(page.text(), /本人の申告.*承認.*Wallet/u);
  await page.click(show);
  assert.match(page.text(), /候補.*振込名義.*取引番号/u);
  assert.equal(page.find('input').length, 2);
  const records = [
    '振込日,サービス名,振込額,振込番号\n2026/12/20,専用の見本店,5000,N1',
    '日付,内容,入金金額\n2026/12/21,別の名義,5000',
  ];
  for (const [index, csv] of records.entries()) {
    const file = { name: 'private.csv', arrayBuffer: async () => new TextEncoder().encode(csv).buffer };
    page.find('input')[index].props.onChange({ target: { files: [file] } });
    await page.flush();
  }
  assert.match(page.text(), /専用の見本店.*N1.*5,000.*別の名義/u);
  assert.equal(page.find('button', '返す')[0].props.disabled, true);
  await page.click(hide);
  assert.equal(page.find('input').length, 0);
  await page.click(show);
  assert.doesNotMatch(page.text(), /専用の見本店|5,000|別の名義/u);
  await page.click(hide);
  assert.equal(ui.calls.length, before);
  await page.change(page.find('select')[0], 'accepted');
  await page.click('返す');
  assert.equal(posts.length, 1);
  assert.deepEqual(posts[0].answer, { result: 'accepted' });
  assert.doesNotMatch(JSON.stringify(posts), /専用の見本店|private\.csv|別の名義/u);
});

void test('日本語の結果欄以外では照合を開かない', async () => {
  for (const [locale, field] of [['en', 'result'], ['ja', 'csv']]) {
    const { page } = await setup(locale, field);
    assert.equal(page.find('button', show).length, 0);
    assert.equal(page.find('input').length, 0);
  }
});
