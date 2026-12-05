import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { mainPageStatus } from '../services/sky-web/main-page-policy.mjs';
import { screen } from './fixtures/noah/screen.mjs';
import { ownerScopeFor, OWNER_SCOPE_HEADER } from '../lib/owner-intent.ts';
import { agentId, DAY, fundSetup, novemberWorks, site } from './fixtures/noah/eve-fund.mjs';

// 運営の画面「Eve のファンド（PAPER）」（components/noah-fund-review.tsx）を、本物の API（lib/eve-fund-api.ts）につないで動かす。
// ブラウザだけを台で置き換える。金額は作り話。

/** 画面の fetch を、本物の API へ渡す（Origin はブラウザが付ける物を足す）。 */
function connect(s, user) {
  return async (req) => {
    s.as(user);
    const response = await s.fund(new Request(site + req.url, {
      method: req.method,
      headers: { ...req.headers, origin: site },
      ...(req.body === undefined ? {} : { body: JSON.stringify(req.body) }),
    }));
    return { status: response.status, body: await response.json() };
  };
}

const titles = ['AI エージェントのクラウドの紹介 × 登録済みのブログ（金融以外・A8.net）', 'AI の道具の紹介 × 自分のブログ（金融以外）', 'AI の道具の紹介 × 登録済みのブログ（金融以外・レントラックス）'];

void test('the screen shows the expectation, the actual and the PAPER book value, and offers no money controls', async (t) => {
  const s = fundSetup(t);
  await novemberWorks(s);
  s.setTime('2026-12-02T03:00:00Z');
  const ui = screen({ fetch: connect(s, 'reviewer-1'), now: s.f.time() });
  const page = ui.mount('components/noah-fund-review.tsx');
  await page.flush();
  assert.deepEqual(page.find('h3').map((node) => page.text(node)), titles);
  const text = page.text();
  for (const expected of ['見込み（1 人 1 か月あたり）', '1,967 円', '初月 1,967 円（3 人月）', '未確定 1 人月', '実績（2026-11、1 人あたり）',
    '直近 30 日の確定した純収益', '帳簿の値（PAPER）', '5,900 円', '持分・残高・払い戻せる額ではありません', '接続: まだ確かめていない',
    '算定不能', '既定の予測を記録（中央 5,900 円、幅 5,900 円〜5,900 円）', '本人の申告だけ（まだ照合していない）']) {
    assert.ok(text.includes(expected), expected);
  }
  // 設計の PAPER・NO_DEPOSITS: 入金・出金・払い戻し・参加・購入・賭けの操作と、口座の入力欄を出さない。入力は予測の 4 つだけ。
  const buttons = page.find('button').map((node) => page.text(node));
  assert.ok(buttons.every((label) => !/入金する|出金|払い戻|参加|申し込|購入|投資|賭け/.test(label)), buttons.join(' / '));
  assert.deepEqual([...new Set(page.find('input').map((node) => String(node.props.name)))].sort((a, b) => a.localeCompare(b)), ['note', 'p10', 'p50', 'p90']);
  assert.ok(!/口座番号|振込先/.test(text));
});

void test('a reviewer records forecasts from the screen and judges them after the settle days', async (t) => {
  const s = fundSetup(t);
  await novemberWorks(s);
  s.setTime('2026-12-02T03:00:00Z');
  const ui = screen({ fetch: connect(s, 'reviewer-1'), now: s.f.time() });
  const page = ui.mount('components/noah-fund-review.tsx');
  await page.flush();
  // 2 枚目のカード（この Agent）の form。全角の数字・円・桁の区切りも受ける。
  let reset = 0;
  page.find('form')[1].props.onSubmit({ preventDefault() {}, currentTarget: { values: { p10: '0', p50: '５，０００', p90: '20,000円', note: '年末' }, reset() { reset++; } } });
  page.render();
  await page.flush();
  const recorded = ui.calls.at(-1);
  assert.equal(recorded.method, 'POST');
  assert.equal(recorded.headers[OWNER_SCOPE_HEADER], await ownerScopeFor('reviewer-1'));
  assert.deepEqual(recorded.body, { action: 'forecast', agentId, version: 1, basis: 'person', p10Yen: 0, p50Yen: 5_000, p90Yen: 20_000, note: '年末' });
  assert.equal(reset, 1);
  assert.match(page.text(), /予測を記録しました。/);
  assert.match(page.text(), /10% 0 円・50% 5,000 円・90% 20,000 円/);
  await page.click('既定の予測を記録');
  assert.deepEqual(ui.calls.at(-1).body, { action: 'forecast', agentId, version: 1, basis: 'expectation' });
  assert.equal(page.find('li').length, 2);
  // 期間（12 月 3 日 0:00 から 30 日）の 7 日後。期間の中に確定した入金は無い。
  s.setTime(new Date(Date.parse('2026-12-02T15:00:00Z') + 37 * DAY).toISOString());
  const later = screen({ fetch: connect(s, 'reviewer-1'), now: s.f.time() }).mount('components/noah-fund-review.tsx');
  await later.flush();
  assert.equal((later.text().match(/答え合わせができます。/g) ?? []).length, 2);
  await later.click('期日を過ぎた予測 2 件の答え合わせをする');
  assert.match(later.text(), /答え合わせ 2 件・保留 0 件。/);
  assert.match(later.text(), /実績 0 円・当たり（10%〜90% の幅の中）・誤差 −5,000 円/);
  assert.match(later.text(), /実績 0 円・外れ（幅の外）・誤差 −5,900 円/);
  assert.equal(later.find('button', '答え合わせをする').length, 0);
});

// 運営の入口（components/noah-review.tsx）は、main の取り込みで何度もぶつかった。入口のリンクと、ページの公開の決まりが残っている事を確かめる。
void test('the review hub keeps its link to the fund screen, and the page policy serves the page', () => {
  const hub = readFileSync(new URL('../components/noah-review.tsx', import.meta.url), 'utf8');
  // 審査者の範囲がある時だけ出す（ほかの審査の画面の入口と同じ形）。
  assert.match(hub, /\{scope && <p><Link href="\/noah\/review\/fund">/);
  assert.ok(existsSync(new URL('../app/noah/review/fund/page.tsx', import.meta.url)));
  assert.equal(mainPageStatus('/noah/review/fund'), 200);
});

void test('non-reviewers see only the sign-in note, and a D1 without the forecast table says so', async (t) => {
  const s = fundSetup(t, { forecasts: false });
  const denied = screen({ fetch: connect(s, 'owner-a') }).mount('components/noah-fund-review.tsx');
  await denied.flush();
  assert.match(denied.text(), /審査担当のアカウントで開いてください/);
  assert.equal(denied.find('button').length, 0);
  const reviewer = screen({ fetch: connect(s, 'reviewer-1') }).mount('components/noah-fund-review.tsx');
  await reviewer.flush();
  assert.match(reviewer.text(), /予測の表がまだありません/);
  assert.match(reviewer.text(), /確定した人月がまだありません（0 円ではありません）/);
});
