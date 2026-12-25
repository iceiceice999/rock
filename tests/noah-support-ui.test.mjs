// 応援の小さい板（components/noah-support-line.tsx）。決済の実費の上乗せ（W-noah-fees-5）を、押す前に見せる事と、番号の持ち方を確かめる。
import assert from 'node:assert/strict';
import test from 'node:test';

import { screen } from './fixtures/noah/screen.mjs';

const AGENT = 'tool-a';
const SUMMARY = {
  agentRef: AGENT, totalMinor: 0, people: 0, mineMinor: 0, mine: [], canSupport: true, reason: null, maxMinor: 100_000, feeBps: 360, ownerScope: 'owner-v1:test',
};
const DONE = { status: 200, body: { summary: { ...SUMMARY, totalMinor: 500, people: 1, mineMinor: 500, mine: [{ id: 's-1', amountMinor: 500, state: 'pending', surcharge: true, feeMinor: 19 }] } } };

function panel(replies = [], options = {}) {
  const tab = screen({ ...options, fetch: async (request) => (request.method === 'GET' ? { body: options.summary ?? SUMMARY } : replies.shift() ?? { status: 503, body: {} }) });
  const open = async () => {
    const page = tab.mount('components/noah-support-line.tsx', { agentRef: AGENT });
    await page.flush();
    await page.click('応援する');
    return page;
  };
  const posts = () => tab.calls.filter(call => call.method === 'POST');
  return { tab, open, posts };
}
const toggle = async (page, checked) => {
  const [box] = page.find('input').filter(node => node.props.type === 'checkbox');
  box.props.onChange({ target: { checked } });
  page.render();
  await page.flush();
};

void test('before pressing, the panel shows support + fee = total with the surcharge on by default; off shows what the maker receives', async () => {
  const { open } = panel();
  const page = await open();
  // 既定は「入り」。最初の額（100 円）で、3 つの額が出ている。
  const [box] = page.find('input').filter(node => node.props.type === 'checkbox');
  assert.equal(box.props.checked, true);
  assert.match(page.text(), /応援 [￥¥]100 ＋ 決済の実費 [￥¥]4 ＝ 合計 [￥¥]104/u);
  assert.match(page.text(), /作った人が受け取る額 [￥¥]100/u);
  assert.match(page.text(), /この合計より多くは請求しません/u);
  assert.match(page.text(), /受け取り残高だけで払えた時は、決済の実費を足しません/u);
  await page.click('500');
  assert.match(page.text(), /応援 [￥¥]500 ＋ 決済の実費 [￥¥]19 ＝ 合計 [￥¥]519/u);
  assert.match(page.text(), /作った人が受け取る額 [￥¥]500/u);
  // 切ると、作った人が受け取る額（実費の計算を引いた額）が出る。
  await toggle(page, false);
  assert.doesNotMatch(page.text(), /＝ 合計/u);
  assert.match(page.text(), /合計 [￥¥]500（決済の実費 [￥¥]18 は、作った人の受け取りから引きます）/u);
  assert.match(page.text(), /作った人が受け取る額 [￥¥]482/u);
  assert.match(page.text(), /会社の取り分 0 円。決済の会社の実費は、作った人の受け取りから引きます/u);
  await toggle(page, true);
  assert.match(page.text(), /＝ 合計 [￥¥]519/u);
  // 金額の約束の言葉は無い。
  assert.doesNotMatch(page.text(), /必ず|保証|もうか|儲/u);
});

void test('the press sends the shown total, and keeps one number until the result is known', async () => {
  const { tab, open, posts } = panel([{ status: 503, body: { error: 'x' } }, DONE, { status: 409, body: { error: '後払いの月の上限を超えます。' } }, DONE]);
  let page = await open();
  await page.click('500');
  const send = async () => page.submit(page.find('form')[0]);
  // 1 回目は、サーバーの都合で答えが無い（結果が分からない）。押し直しても、同じ番号。
  await send();
  assert.equal(tab.storage.has(`noah-support-pending:${AGENT}`), true);
  await send();
  assert.equal(posts().length, 2);
  assert.deepEqual(posts()[0].body, { action: 'support.create', request: posts()[0].body.request, agentRef: AGENT, amount: 500, surcharge: true, total: 519 });
  assert.equal(posts()[1].body.request, posts()[0].body.request);
  // 通った後は、番号を手放す。一覧に、上乗せの額が出る。
  assert.equal(tab.storage.has(`noah-support-pending:${AGENT}`), false);
  assert.match(page.text(), /＋ 決済の実費 [￥¥]19/u);
  // 次の応援は、新しい番号。断られた（結果が分かった）後も、新しい番号。
  await page.click('応援する');
  await send();
  await send();
  assert.equal(posts().length, 4);
  assert.notEqual(posts()[2].body.request, posts()[0].body.request);
  assert.notEqual(posts()[3].body.request, posts()[2].body.request);

  // 結果が分からないまま読み込み直しても、同じ内容には同じ番号。内容を変えたら、新しい番号。
  const again = panel([{ status: 503, body: {} }, { status: 503, body: {} }, { status: 503, body: {} }]);
  page = await again.open();
  await page.submit(page.find('form')[0]);
  page = await again.open();
  await page.submit(page.find('form')[0]);
  assert.equal(again.posts()[1].body.request, again.posts()[0].body.request);
  await toggle(page, false);
  await page.submit(page.find('form')[0]);
  assert.notEqual(again.posts()[2].body.request, again.posts()[0].body.request);
  assert.deepEqual([again.posts()[2].body.surcharge, again.posts()[2].body.total], [false, 100]);
});

void test('a held number is dropped once its support is in the list; a cancelled answer is not shown as supported', async () => {
  // 1 回目は答えが無い（サーバーでは通っていた）。読み込み直すと、一覧にその番号がある。
  const summary = { ...SUMMARY, mine: [] };
  const { tab, open, posts } = panel([{ status: 503, body: {} }, DONE], { summary });
  let page = await open();
  await page.submit(page.find('form')[0]);
  const key = `noah-support-pending:${AGENT}`;
  assert.equal(tab.storage.has(key), true);
  page = await open();
  assert.equal(tab.storage.has(key), true, '一覧に無い間は、持ち続ける');
  summary.mine = [{ id: posts()[0].body.request, amountMinor: 100, state: 'pending', surcharge: true, feeMinor: 4 }];
  page = await open();
  assert.equal(tab.storage.has(key), false);
  await page.submit(page.find('form')[0]);
  assert.notEqual(posts()[1].body.request, posts()[0].body.request);

  // 答えの応援が、取り消し済み。「応援しました」と出さない。
  const cancelled = panel([{ status: 200, body: { support: { id: 's-1', amountMinor: 100, state: 'cancelled' }, duplicate: true, summary: SUMMARY } }]);
  page = await cancelled.open();
  await page.submit(page.find('form')[0]);
  assert.doesNotMatch(page.text(), /応援しました/u);
  assert.match(page.text(), /この応援は、取り消してあります/u);
});

void test('a refunded support is not shown as supported: the refusal drops the number, and a refunded answer shows the same text', async () => {
  const error = 'この応援は、返金してあります。もう一度応援する時は、新しく押してください。';
  for (const reply of [{ status: 409, body: { error } }, { status: 200, body: { support: { id: 's-1', amountMinor: 100, state: 'charged', refunded: true }, duplicate: true, summary: SUMMARY } }]) {
    const { tab, open, posts } = panel([reply, DONE]);
    const page = await open();
    await page.submit(page.find('form')[0]);
    assert.doesNotMatch(page.text(), /応援しました/u);
    assert.match(page.text(), /この応援は、返金してあります/u);
    assert.equal(tab.storage.has(`noah-support-pending:${AGENT}`), false);
    // もう一度押すと、新しい番号。
    await page.submit(page.find('form')[0]);
    assert.notEqual(posts()[1].body.request, posts()[0].body.request);
    assert.match(page.text(), /応援しました/u);
  }
});

void test('a refusal and the fee line name are shown in the language of the viewer', async () => {
  const error = '合計の額が変わりました。画面を更新して、もう一度確かめてください。';
  const tab = screen({ locale: 'en', fetch: async (request) => (request.method === 'GET' ? { body: SUMMARY } : { status: 409, body: { error } }) });
  const page = tab.mount('components/noah-support-line.tsx', { agentRef: AGENT });
  await page.flush();
  await page.click('Support');
  await page.submit(page.find('form')[0]);
  assert.match(page.text(), /The total has changed/u);
  assert.doesNotMatch(page.text(), /合計の額/u);
});

void test('with no fee rate from the entrance, the panel offers no surcharge and keeps the old line', async () => {
  for (const summary of [{ ...SUMMARY, feeBps: 0 }, (({ feeBps: _rate, ...rest }) => rest)(SUMMARY)]) {
    const { open, posts } = panel([DONE], { summary });
    const page = await open();
    assert.equal(page.find('input').filter(node => node.props.type === 'checkbox').length, 0);
    assert.doesNotMatch(page.text(), /合計|作った人が受け取る額/u);
    assert.match(page.text(), /会社の取り分 0 円。決済の会社の実費は、作った人の受け取りから引きます/u);
    await page.submit(page.find('form')[0]);
    assert.deepEqual([posts()[0].body.surcharge, posts()[0].body.total], [false, 100]);
  }
});

void test('closed entrance: the panel draws nothing', async () => {
  const tab = screen({ fetch: async () => ({ status: 404, body: { error: '見つかりません。' } }) });
  const page = tab.mount('components/noah-support-line.tsx', { agentRef: AGENT });
  await page.flush();
  assert.equal(page.text(), '');
});
