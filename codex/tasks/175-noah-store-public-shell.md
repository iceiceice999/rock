# task 175 — Noah公開ストアの共通殻とルート

日付: 2026-12-05

## 目的

本人提供のNoahストア実装指示書のうち、公開文書のURL境界、PC共通ヘッダー、スマホの既存ナビ、言語・テーマ・本人メニューを一つの殻に統合する。Home／Community／Blog／Contestsと4ガイドを、`avoado.si` の正規URLで直接開けるようにする。

## 対象

- `components/noah-shell.tsx` と `components/noah-service-shell.module.css`
- `services/sky-web/main-page-policy.mjs`
- `tests/noah-public-editorial-routes.test.mjs`
- `scripts/noah-store-flow-check.mjs`
- この変更に対応する設計・README・CHANGELOG

Community、Blog、Contests、ガイド各ページの本文は別担当の所有範囲で、このtaskでは編集しない。

## 合格条件

1. `/noah/community` と明示された各一覧、`/noah/blog`、`/noah/blog/creatorstories`、`/noah/contests`、4ガイドが公開ホストの文書境界を通る。
2. Room、記事、企画の動的URLは安全なslug形だけをアプリへ渡す。ページ本体が公開レコードを解決し、未知・非公開・予約・取り下げは `notFound()` にする。
3. 旧 `/noah/guides/cowagent-mac` は410、未知のガイドと余分な階層は404のまま。
4. 1280pxではNoahロゴ、Home、Community、Blog、Contests、検索、本人メニューが一行に並ぶ。390pxでは主ナビを本人メニューへ収め、既存のHome／検索／保存済み下部ナビを壊さない。
5. 既存の言語、ダーク／ライト設定、プロフィール画像、利用枠リング、ARIES、短縮URL、ローカル専用画面と他ホストの境界を維持する。
6. `node --test tests/noah-public-editorial-routes.test.mjs tests/main-page-policy.test.mjs tests/noah-route-unification.test.mjs tests/noah-menu-served.test.mjs` が成功する。
7. `node scripts/noah-store-flow-check.mjs <preview-origin>` でHome→Community選択→詳細→作者／MD→戻る、Blog、Contests、4ガイドを読み取り専用で確認できる。

## 現在の記録

- 実装土台: `f39f22ef76c3b3e8ab6933da3fdc21ed03614624`
- 対象24試験: 成功
- 操作一周: この作業環境にはPlaywrightがなく未実施。外部Chromeから共有の`localhost:4365`も接続不能だったため、Playwrightがある親担当のプレビュー／本番受入へ引き継ぐ
- main反映、Sites保存・公開、本番390px／1280px受入: 親担当の検証待ち
- 本番D1 migration: 追加なし
