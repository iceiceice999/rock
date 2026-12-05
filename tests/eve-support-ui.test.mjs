import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync, readFileSync } from 'node:fs';
import { mainPageStatus } from '../services/sky-web/main-page-policy.mjs';
import { screen } from './fixtures/noah/screen.mjs';
import { novemberWorks } from './fixtures/noah/eve-fund.mjs';
import { supportSetup } from './fixtures/noah/eve-support.mjs';

// 運営の画面「エージェントエンジニアの支援の候補（記録の段）」（components/noah-support-review.tsx）を、本物の API（lib/eve-support-api.ts）につないで動かす。
// ブラウザだけを台で置き換える。金額は作り話。

/** 画面の fetch を、本物の API へ渡す（画面が読むのは /api/noah/support だけ）。 */
function connect(s, user) {
  return async (req) => {
    assert.equal(req.url, '/api/noah/support');
    return s.support(user, req.method);
  };
}

async function recorded(t) {
  const s = supportSetup(t);
  await novemberWorks(s);
  s.setTime('2026-11-28T03:00:00Z');
  const a = await s.call('owner-a'), b = await s.call('owner-b', { provider: true }), c = await s.call('owner-c');
  await s.call('owner-e'); // 証憑がまだ 1 枚も届いていない仕事（照合待ち）。
  await s.receive(a, 'paid', 8_000);
  await s.receive(a, 'cost', 1_000); // 8,000 − 1,000 − 作者 1,400 = 5,600
  await s.receive(b, 'paid', 3_000);
  await s.receive(b, 'cost', 500); // 3,000 − 500 − 作者 500 = 2,000
  await s.receive(c, 'paid', 4_000); // 最終の費用がまだ（照合待ち）
  s.setTime('2026-12-02T03:00:00Z');
  return s;
}

void test('the screen lists the engineers in the default order with maintenance, inheritance and earnings per unit, and offers no money controls', async (t) => {
  const s = await recorded(t);
  const page = screen({ fetch: connect(s, 'reviewer-1'), now: s.f.time() }).mount('components/noah-support-review.tsx');
  await page.flush();
  assert.deepEqual(page.find('h2').map((node) => page.text(node)), ['作者ごとの支援の候補', 'Agent ごとの利用量と、計算量あたりの稼ぎ']);
  assert.deepEqual(page.find('h3').map((node) => page.text(node)), ['1.noellesugar99', 'AI エージェントのクラウドの紹介 × 登録済みのブログ（金融以外・A8.net）',
    'AI の道具の紹介 × 自分のブログ（金融以外）', 'AI の道具の紹介 × 登録済みのブログ（金融以外・レントラックス）']);
  const text = page.text();
  for (const expected of [
    '運営だけ・記録の段（お金は動かさない）',
    '作り替えた回数 → ほかの作者の Agent に受け継がれた数 → 受け継がれた Agent の数 → 受け継がれて動いた回 → 組み合わせの数 → 作者の名前の順。計算量あたりの稼ぎは並べ方に使いません。',
    '仕事（検収の単位）・道具の呼び出し・モデルの呼び出し・入力のトークン（1,000 あたり）・出力のトークン（1,000 あたり）・neuron（1,000 あたり）。違う単位は足しません。',
    // 作者のカード: 保守と改善・受け継がれた数・計算量あたりの稼ぎ。
    '作り替え 1 回', '版 4（組み合わせ 3）・差し替えた部品 2', '最後に使われた日 2026/11/28',
    '1 Agent', 'うち ほかの作者の Agent 0・受け継がれて動いた回 0（4 世代まで）',
    'Eve が作者の組み合わせ（0 件）',
    '記録の無い単位: モデルの呼び出し・入力のトークン・出力のトークン・neuron（0 ではありません。',
    'この版の仕事の記録はまだありません。',
  ]) assert.ok(text.includes(expected), expected);
  // 事実の枠（項目名 → 大きな値 → 中身）ごとに確かめる。金額は大きな値、何あたりかは項目名。
  const facts = page.find('div').filter((node) => node.props.className === 'fact').map((node) => page.text(node));
  const fact = (start) => facts.filter((entry) => entry.startsWith(start));
  // 作者のカード: 仕事 1 件あたりの稼ぎと、ほかの単位の 1 行。
  assert.deepEqual(fact('仕事 1 件あたりの稼ぎ（この作者の Agent の全部）'), ['仕事 1 件あたりの稼ぎ（この作者の Agent の全部）2,700 円'
    + '使った量 8 件（記録のある仕事 8 件）・組にした仕事 5 件の純収益 13,500 円 ÷ 5 件・稼ぎが照合待ちの 3 件は入れていません（暫定）'
    + '道具の呼び出し 1 回あたり 3,800 円（組にした仕事 2 件・照合待ち 2 件は入れていない・記録の無い 3 件も入れていない）']);
  // Agent のカード: 利用量の記録と、単位ごとの計算量あたりの稼ぎ。
  assert.deepEqual(fact('利用量の記録（仕事）8 件'), ['利用量の記録（仕事）8 件稼ぎが照合済み 5 件・照合待ち 3 件（うち確かめられない 0 件）・実行中 0 件・受付 2026/11/20〜2026/11/28']);
  assert.deepEqual(fact('道具の呼び出し 1 回あたりの稼ぎ'), ['道具の呼び出し 1 回あたりの稼ぎ3,800 円'
    + '使った量 4 回（記録のある仕事 4 件）・組にした仕事 2 件の純収益 7,600 円 ÷ 2 回・稼ぎが照合待ちの 2 件は入れていません（暫定）・この単位の記録が無い照合済みの 3 件も入れていません']);
  assert.deepEqual(fact('仕事 1 件あたりの稼ぎ').filter((entry) => !entry.includes('作者')).map((entry) => /^仕事 1 件あたりの稼ぎ(算定不能|[\d,.]+ 円)/u.exec(entry)?.[1]),
    ['算定不能', '2,700 円', '算定不能'], 'A8, the first combination, Rentracks (no Works = unobserved, not zero)');
  // 読むだけの画面: ボタン・入力欄・送る form は無い。開け閉めできるのは「組み合わせごとの記録」だけ。
  for (const type of ['button', 'input', 'form', 'select', 'textarea']) assert.equal(page.find(type).length, 0, type);
  assert.deepEqual(page.find('summary').map((node) => page.text(node)), ['組み合わせごとの記録']);
  assert.ok(!/支援する|振り込む|入金する|払い出す/.test(text), 'no wording that offers to move money');
  // 組み合わせごとの行（作者のカードの中の、小さい行）。
  const lines = page.find('li').filter((node) => node.props.className === 'line').map((node) => page.text(node));
  assert.equal(lines.length, 3);
  assert.ok(lines.some((line) => line.includes('affiliate:ai-tools:blog:rentracks・版 1・2') && line.includes('作り替え 1 回（差し替えた部品 2')));
  assert.ok(lines.some((line) => line.includes('affiliate:ai-tools:blog・版 1') && line.includes('受け継がれた Agent 1（子 1）')));
});

void test('non-reviewers see only the sign-in note; an empty D1 says unobserved, not zero; too many Works withhold the numbers', async (t) => {
  const s = supportSetup(t);
  const denied = screen({ fetch: connect(s, 'owner-a') }).mount('components/noah-support-review.tsx');
  await denied.flush();
  assert.match(denied.text(), /審査担当のアカウントで開いてください/);
  assert.deepEqual([denied.find('h2').length, denied.find('h3').length, denied.find('summary').length], [0, 0, 0]);
  assert.ok(!denied.text().includes('noellesugar99'));

  const empty = screen({ fetch: connect(s, 'reviewer-1'), now: s.f.time() }).mount('components/noah-support-review.tsx');
  await empty.flush();
  const text = empty.text();
  for (const expected of ['算定不能', '記録がありません（0 円ではありません）。', 'この版の仕事の記録はまだありません。', '最後に使われた日 2026/11/25']) assert.ok(text.includes(expected), expected);
  assert.ok(!/0 円あたり|NaN|Infinity/.test(text));

  const insert = s.f.sql.prepare('INSERT INTO work_jobs (id,user_id,payload,revision,updated_at) VALUES (?,?,?,0,?)');
  const at = new Date(s.f.time()).toISOString();
  const blank = JSON.stringify({ templateId: 'noah-revenue-operation', createdAt: at, noahRevenue: { schema: 'noah-work-revenue/1', combinationId: 'affiliate:ai-tools:blog', version: 1, receipts: [] } });
  for (let i = 0; i < 2_001; i++) insert.run('w' + i, 'owner-' + (i % 7), blank, at);
  const over = screen({ fetch: connect(s, 'reviewer-1'), now: s.f.time() }).mount('components/noah-support-review.tsx');
  await over.flush();
  assert.match(over.text(), /収益の仕事が上限（2,000 件・証憑 20,000 件）を超えたので、稼ぎと最後に使われた日は出しません/);
  assert.match(over.text(), /数え切れません/);
  assert.match(over.text(), /最後に使われた日 記録なし/);
  assert.deepEqual(over.find('h2').map((node) => over.text(node)), ['作者ごとの支援の候補'], 'no per-Agent partial totals');
});

void test('the page sits under the reviewer layout, which answers 404 to everyone else, and the review index links to it', () => {
  assert.ok(existsSync(new URL('../app/noah/review/support/page.tsx', import.meta.url)));
  assert.match(readFileSync(new URL('../app/noah/review/layout.tsx', import.meta.url), 'utf8'), /if \(!allowed\) notFound\(\);/);
  assert.match(readFileSync(new URL('../app/api/noah/support/route.ts', import.meta.url), 'utf8'), /export const GET = .*createEveSupportApi\(eveFundDependencies\(\)\)/);
  assert.doesNotMatch(readFileSync(new URL('../app/api/noah/support/route.ts', import.meta.url), 'utf8'), /export const (POST|PUT|PATCH|DELETE)/);
  assert.match(readFileSync(new URL('../components/noah-review.tsx', import.meta.url), 'utf8'), /\{scope && <p><Link href="\/noah\/review\/support">/);
  // 入口のリンクと公開の道の一覧は、main の取り込みで何度もぶつかった。道が公開の一覧に残っている事も確かめる（4.11 の画面の試験と同じ）。
  assert.equal(mainPageStatus('/noah/review/support'), 200);
});
