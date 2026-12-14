# 291 — Eye（共通の管理者画面を、本物の avoado.si の上で。入口は /eye）

2026-12-14 追補（以下の旧仕様より優先） d962ed54cf8。/eye は管理メニュー、/eye/operations は運転、/eye/preview は編集専用。通常のNoahにはEyeGateを置かない。node --experimental-strip-types --test tests/noah-eye.test.mjs tests/eve-revenue-*.test.mjs で30件合格。ローカルで390pxと1280pxのプレビュー利用後に通常画面の分離を確認。運転の実績は本番で別途確認する。

作成: 2026-12-14（Claude）。設計の正本は [docs/services/noah-eye.md](../../docs/services/noah-eye.md)。

本人の指示（2026-12-13 23:54）:「これ本番最新に反映されないわ、あとディティールにも他のpageにも飛べないからそこの問題を解決してほしいんだけど、あと本番ドメインにavoado.si/eyeで本番反映して」。前の指示（21:49〜21:54）:「管理者画面は全て共通のものにして」「avokadoもprincetonもオンさろも」。

## 1. 作る物（段 1。この作業票の範囲）

1. 入口 `/eye`。中身は Noah のホームそのもの（`next.config.ts` の書き換えと、`services/sky-web/noah-page-routes.mjs` の `NOAH_EYE_PAGE`。星座の短い住所 `NOAH_SHORT_PAGES` には入れない）。
2. 門 `components/eye-gate.tsx`。`app/noah/layout.tsx` が殻の外のすぐ隣に置く。何も描かない。印（localStorage `noah.eye.on`）が無い時は、印を 1 回読むだけ。Eye の時だけ `import('@/lib/eye/start')`。
3. 本体 `lib/eye/`: 入口の決め方（`flag.ts`）、操作の並びと当てる仕組み（`ops.ts`）、言葉の頼みの読み方（`ask.ts`）、部品の表（`noah-parts.ts`。ホーム・詳細・頭の帯・汎用）、画面（`kit.ts`・`kit-css.ts`・`page-css.ts`）、扉（`door.ts`）、言葉（`strings.ts`・`audiences.ts`）、入口（`start.ts`。表紙はサイトの描く仕組みで描き直す）。
4. 試験 `tests/noah-eye.test.mjs` と、ブラウザでの受入 `scripts/noah-eye-check.mjs`（`npm run noah:eye:check`）。

作らない物（段 2。本人の別の決定）: サーバーへの保存、書き込む API、表、鍵、アカウント、承認。

## 2. 新しい頁が要る理由（AGENTS.md §9、04 の画面構成の正本）

- 利用者の目的: 開発者 2 人・サロンの人・招いた人が、1 つの短い住所から管理者画面に入る。メールやサロンの投稿にそのまま貼る。
- 既存の頁の子画面で足りない理由: 本人が住所 `avoado.si/eye` を指定した（23:54）。ただし中身は新しい頁ではなく、ホーム `/noah` そのもの。入った後は、今ある頁の上に帯とバーが重なるだけで、頁は増えない。

## 3. 終わったと言える時

- `node --experimental-strip-types --test tests/noah-eye.test.mjs` が全部通る。
- `scripts/noah-eye-check.mjs` が 1280 px と 390 px で全部 PASS（docs/services/noah-eye.md の Jev の合格条件）。
- `npm run verify` で、main に比べて新しく落ちた試験が 0。
- 本番への公開は、本人が決める（AGENTS.md §8 の Sites の手順。この作業票では公開しない）。
