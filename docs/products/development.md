# 開発と検証 — くわしい記録

[READMEへ戻る](../../README.md#development) · [製品ごとの詳細の一覧](README.md)

開発の始め方、検証のコマンド、作業フォルダの説明を置く場所です。READMEには、入口の説明と画像だけを置きます。

## 新しい記録（上が新しい）

- 2027-01-01 [成果物と調査の索引](recovery/README.md)と[会話を跨ぐ記録手順](recovery/policy.md)を追加。

- 2026-12-26　発言、訂正、反対根拠を端末で突合する[審議の手順](../services/statement-precedents.md)を追加。原文の無い記録は全文照合済みに数えない。（作業票 406。本番未検証）

新しい記録は、この見出しのすぐ下に `- YYYY-MM-DD 内容（task 番号・PR）` の形で足します。

- 2026-12-11 作業の最初に、リポジトリの地図を使うようにした。`node scripts/map.mjs` で役割の一覧、`node scripts/map.mjs noah teikibin` のように役割と話題を渡すと、そのファイルだけが行数と 1 行の説明つきで出る。大きいファイルは `node scripts/map.mjs outline <file>` で行範囲を見て、その範囲だけ読む。場所が分からない時は `node scripts/map.mjs where <語>`。仕組みは [09-repo-layout.md](../structure/09-repo-layout.md)（[PR #256](https://github.com/iceiceice999/rock/pull/256)、task 09）。

## 2026-12-08 にREADMEから移した記録

以下は、2026年12月8日までREADMEにあった文章です。文は変えずに、リンクの行き先だけをこのページの場所に合わせて直しています。

<!-- moved-from-readme:start -->

<a name="development"></a>

### 開発と検証

#### この作業フォルダで始める

本人Macの作業先は`/Users/kaiya/Documents/ChatGPT/avokdo`に統合しています。VS Codeでは[avokado.code-workspace](../../avokado.code-workspace)を開きます。取得済み最新mainを土台にローカル作業を保持しており、mainへの取り込み・公開とは区別します。元の`avokado-main`と旧作業の復元先は[配置表](../structure/09-repo-layout.md#5-本人macの作業先を一本化2026-11-26)を参照してください。

複数の作業フォルダを使うときは、最初に `git status -sb` で現在のブランチと未コミットの変更を確認します。開発とPRは `iceiceice999/rock` に集約します。共通の作業方針は[GitHubのmainのREADME](https://github.com/iceiceice999/rock/blob/main/README.md)で確認できます。

リポジトリのルートで依存を入れて開発サーバーを起動し、ターミナルに表示されたURLの `/noah` または `/os/eve` を開きます。Node.js・npmと依存の指定は[package.json](../../package.json)と[package-lock.json](../../package-lock.json)にあります。

```sh
npm ci
npm run dev
```

本番と同じ公開カタログで `/noah` を見比べるときは、ローカルの `.env.local` に `NOAH_PREVIEW_PUBLIC_CATALOG=1` を設定します。ホームの公開一覧と詳細は匿名で取得し、プロフィールなど本人用のデータはローカルで読み込みます。

#### 変更した内容を検証する

`project:update` は進捗文書を同期します。`verify` は型、lint、テスト、設計、ビルド、ローカルAPIを検査します。本人の秘密情報は環境変数かGit外の保存先に置きます。

```sh
npm run project:update
npm run verify
```

macOSでHomebrewのOpenSSL 3を使う場合は `PATH=/opt/homebrew/opt/openssl@3/bin:$PATH npm run verify` で実行できます。DBやproviderの設定は対象機能の手順に従います。

| 作業 | 入口 |
| --- | --- |
| 製品要件・現在の名称 | [product-baseline](../product-baseline.md) / [名称正本](../structure/06-naming.md) |
| 現在の作業と設計 | [Codex task一覧](../../codex/tasks/00-index.md) / [文書地図](../README.md) |
| 分野別の実装・検証 | [workstreams](../workstreams/README.md) / [責任分界](../workstreams/00-responsibility-boundaries.md) |
| DBのschema・適用状態 | [database status](../database-status.md) |
| 製品全体・Tool詳細 | [design portal](../rockstaros-design-portal.md) / [Tool詳細](../sky-tools-complete-design.md) |

更新日: 2026-11-26。現在の受入範囲と次の作業は[進捗](../../project.md)、全タスクは[全タスクの進捗](../../project.md#全taskの作業進捗)を参照してください。

共有用のWord 3冊は公開第244版時点の記録です。以降の画面変更は[現行の画面設計](../structure/04-eve-noa-amc-sky.md)と[公開版の開発状況](../../README.md#status)から確認できます。[事業計画書・製品仕様書・システム設計書をダウンロード](../README.md#共有word-3冊)

個々の変更とPRは[変更履歴](../../CHANGELOG.md)にあります。コードに残る `sky`・`zema` は互換性のための識別子です。公開サービス名はEveとNoahです。

ページの途中から別の項目に移るときは、GitHubのファイル上部にある「Outline」から各章や操作の見出しを選べます。[GitHubの目次の使い方](https://docs.github.com/ja/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/about-readmes#auto-generated-table-of-contents-for-markdown-files)

<!-- moved-from-readme:end -->
