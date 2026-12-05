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
4. ロゴで「困りごとから選ぶ」とAgent一覧がある `/noah` を開く。各画面の共通ヘッダーは「Nöah」「学ぶ」に揃え、「学ぶ」でガイドと特集を開く。1280pxで縦長カードを6列に並べる。390pxで探す／検索／保存済みの下部ボタンを60px四方、間隔8pxにする。右上とスマホ下部の検索は同じ欄を開く。
5. 既存の言語、ダーク／ライト設定、プロフィール画像、利用枠リング、ARIES、短縮URL、ローカル専用画面と他ホストの境界を維持する。
6. `node --test tests/noah-public-editorial-routes.test.mjs tests/main-page-policy.test.mjs tests/noah-route-unification.test.mjs tests/noah-menu-served.test.mjs` が成功する。
7. `node scripts/noah-store-flow-check.mjs <preview-origin>` でホームのAgent一覧、学ぶ、本人メニューからCommunity選択→詳細→作者／MD→戻る、Blog、Eveの末尾からContests一覧・企画詳細、4ガイドを読み取り専用で確認できる。

## 現在の記録

- 実装土台: `f39f22ef76c3b3e8ab6933da3fdc21ed03614624`
- 対象24試験: 成功
- ホーム、ガイド、Communityの選択と詳細、Blog記事、Contests企画の公開導線をPlaywrightで検証する。モバイル390pxとPC1280pxの結果、公開版とGitの照合は[日報](https://www.notion.so/42c237ac1870810c9226c4c73aee06d5)に記録する。
- 本番D1 migration: 追加なし
