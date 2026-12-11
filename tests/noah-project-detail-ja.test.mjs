import test from 'node:test';
import assert from 'node:assert/strict';
import { screen } from './fixtures/noah/screen.mjs';

// ホームの「すべて」に 5 枚に 1 枚入る見つかった物（GitHub など）は、カードでは説明の日本語の 1 行（summaryJa）を出す。
// 押した先の詳細も同じ 1 行を頭に出し、提供者が書いた元の説明は「自動翻訳 · 原文」で読める（spec-74）。絵はカードと同じ物。

const original = '열린영수증: 영수증을 올리면 AI 에이전트가 증빙 묶음을 완성하는, 작은 단체를 위한 지출 관리';
const japanese = '開かれた領収書: 領収書を上げると AI の Agent が証拠書類の束を仕上げる、小さな団体のための支出の管理。';
const card = (more = {}) => ({
  id: 'project-0de568f451e2', feedbackId: 'project-0de568f451e2', name: 'open-receipt', summary: original, provider: 'happydeveloper',
  host: 'github.com', href: 'https://github.com/happydeveloper/open-receipt', external: true, savedIn: [], sources: [], ...more,
});

const render = (locale, detailCard) => {
  const drawn = [];
  const quiet = { default: () => null };
  const ui = screen({ locale, modules: {
    './noah-agent-feedback': quiet, './noah-ready-detail': quiet, './noah-training-plugin': quiet, './noah-cloud-agent': quiet,
    './noah-provider-runner': quiet, './noah-registration-status': quiet,
    './noah-art-motion': { useArtEntrance: () => undefined, NoahPinMotion: (props) => { drawn.push({ ...props }); return null; } },
  } });
  const page = ui.mount('components/noah-project-detail.tsx', {
    id: detailCard.id, initialDetail: { card: detailCard, connection: { kind: 'setup', importHref: null } },
  });
  const text = page.text();
  return { text, drawn, count: (needle) => text.split(needle).length - 1, toggles: page.find('summary').filter((node) => /自動翻訳/.test(JSON.stringify(node.props.children))) };
};

void test('日本語の画面では、見つかった物の詳細の頭に日本語の 1 行、元の説明は「自動翻訳 · 原文」の中に 1 回だけ', () => {
  const { text, drawn, count, toggles } = render('ja', card({ summaryJa: japanese }));
  // 614a4eda（本人指示 2026-12-06）で、具体的な入力・出力の定義が無い掲載は、上の「こんな用途に使えます」にも説明の 1 行を出していた。
  // 仕様書 251 の 3.3（2026-12-11、同じ一覧は 1 回だけ）で、用途の例か図解が無い時は、下の「詳細」と同じ文になるので、その節を出さなくなった。
  // 日本語の 1 行は「詳細」の 1 か所。元の説明は今までどおり「原文」の中に 1 回だけ。
  assert.equal(count(japanese), 1, text);
  assert.equal(count(original), 1, '元の説明は「原文」の中だけ（本文に同じ文を 2 回出さない）');
  assert.equal(toggles.length, 1);
  // 仕様書 251 の 3.4（2026-12-11）: 動画・図解・作者の表紙が無い詳細は、文字の場面の大きな表紙を出さない（ぼかした文字の帯にしない）。
  assert.deepEqual(drawn.map((art) => [art.summary, art.caption]), [], '文字の場面の表紙は出さない');
});

void test('日本語の 1 行が無い物と、日本語以外の画面は、今までどおり元の説明', () => {
  for (const { locale, detailCard } of [{ locale: 'ja', detailCard: card() }, { locale: 'en', detailCard: card({ summaryJa: japanese }) }, { locale: 'ja', detailCard: card({ summaryJa: original }) }]) {
    const { text, drawn, count, toggles } = render(locale, detailCard);
    assert.equal(count(japanese), 0, `${locale}: ${text}`);
    assert.ok(count(original) >= 1);
    assert.equal(toggles.length, 0);
    assert.deepEqual(drawn.map((art) => [art.summary, art.caption]), [], '文字の場面の表紙は出さない（仕様書 251 の 3.4）');
  }
});
