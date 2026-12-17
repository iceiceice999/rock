# 305 ページとファイルの担当を AMC が取りまとめる

2026-12-18　[本人の決定](../../docs/structure/07-decisions-from-minutes.md)・[地図](../../docs/structure/09-repo-layout.md#amc-owners)

## 依頼の例

「AMC、Noah のプロフィールで Agent の実績を見やすくして。判断が必要なときは案と推奨理由を見せて」で開始できる。本人がファイルを探したり、担当者を指定したりする必要はない。

AMC は目的と合格条件を保ち、地図で対象を特定する。例えば次のように照会する。

```sh
npm run amc:owners -- plan /noah/profile components/noah-profile.tsx components/noah-profile.module.css
npm run amc:owners -- plan /noah/billing /api/noah/oauth README.md
```

- 1 件目では、プロフィールのページと表示部品を Web 担当、スタイルをデザイン担当が受け持つ。依存があれば順番に渡す。
- 2 件目では、料金担当と接続担当が分かれ、独立した権限検収を通す。README の変更は共用ファイル担当に集める。
- ファイルを追加するときは候補を地図で確かめ、Git に登録後に再照会する。未登録のパスや曖昧な URL の入力はエラーになる。

## 担当を引く仕組み

`npm run amc:owners` で担当別の件数が出る。一覧を手元に保存するには次のコマンドを使う。毎回 Git のインデックスから作るので一覧自体はコミットしない。

```sh
npm run --silent amc:owners -- pages > /tmp/amc-pages.tsv
npm run --silent amc:owners -- files > /tmp/amc-files.tsv
```

一覧はアプリの page、Astro、HTML の入口・テンプレートを区別する。API などの route は全ファイル一覧に含める。HTML の資料や試験用見本は一般ファイルに数える。公開中かどうかは判定しない。ルートグループは URL から外し、動的 URL では固定ページを優先する。別サイトの例は `avocado-mini:/guide`。パスに空白・括弧・角括弧がある場合は引用符で囲む。

担当は [地図](../../data/repo-areas.json) の役割を初期値にして、話題、[横断する専門領域](../../scripts/amc-owners.mjs) の順に絞る。会社と AMC の役割 ID および Codex の Agent 定義を照合する。同じ担当でもページとルートは個別の単位を持つ。他のファイルは役割・話題・担当でまとめ、指定したパスだけを渡す。

| 一覧の mode | AMC の扱い |
| --- | --- |
| assigned | 現在の作業票と編集権を照合し、担当候補を tasks にまとめる |
| shared | 共用ファイルは現在の編集担当に変更を依頼する |
| source-only | 生成物や大きなデータは原本と生成手順を担当に確認する |
| protected | Agent の設定など、通常の実行範囲外のパスを分離する |
| preserve | 履歴・証拠・保存原本を保全し、編集担当を付けない |
| excluded | AGENTS.md で対象外の領域に編集担当を付けない |

## AMC の進行と検収

1. [司令官](../../data/amc/agent-definitions.json) が目的、版、対象パス、依存、成果物、合格条件を固定する。割当結果は下書きで、権限や本人の承認を与えない。`handoffs` は通常の編集依頼から外す。
2. [現行の分担](../../docs/workstreams/10-git-ci-operations.md) と実行枠を照合する。統括・検収を含めて同時に最大 3。編集中のファイル、共用ファイル、依存のある作業は順に進める。専門 Agent を使えない場合は担当と編集範囲を AMC の実行担当に明示する。
3. 実装者が差分と試験結果を提出する。別担当が同じ版と合格条件で確認する。通常は DEV11、権限・課金・統合などは DEV10。失敗は該当担当に返す。本人には結果、未確認の事項、判断が必要な場合の選択肢と推奨理由を返す。
4. `npm run amc:owners -- check` は未分類、担当定義の不一致、ルートの重複、自己検収を検出する。`npm run repository:check` と `npm run verify` でも実行する。既存の AMC を呼び出して使う。[常時巡回の運用](307-amc-patrol.md)も同じ担当表を使う。

## 2026-12-18 の検収記録

- `node --experimental-strip-types --test --test-concurrency=2 tests/amc-*.test.mjs tests/repo-map.test.mjs tests/spec-timeline.test.mjs` は 356 件合格。うち担当割当は 8 件。掲載した 511 ルートを照会し、同じ元ファイルが返ることを確認した。
- 独立検収で指摘された Astro のトップ、移行ファイルと進捗台帳、鍵・決済・eSIM の検収先を修正して再検収した。AMC の読取確認ではプロフィール、料金、共用ファイルの例 6 件を 4 作業と 2 引継ぎに分けた。実装や公開を依頼する試験はしていない。
- `npm run repository:check`、`npm run design:check`、`npm run mission:check`、`npm run bot:check` と課金機能のドライランが通った。設計の検査名はこの版の package.json に合わせた。年表は今回の決定のみを収録した。
- `2603e7256fd` に最新 main の `0328b03c597` を統合した `4fedb241720` で `PATH=/opt/homebrew/opt/openssl@3/bin:$PATH TMPDIR=/private/tmp npm run verify` が最後まで通過。主テスト 8,057 件合格、失敗 0、スキップ 6。配布ファイルの参照は 634 件、欠落 0。仕事 API は 1,918 項目通過。途中版で失敗した PC 引用の後処理は単独・統合後の両方で再検査して通過した。
- 統合時の Git 管理 9,348 件のうち 7,733 件に担当と独立検収者を確認。個別担当 7,218、共用 319、設定保護 102、原本確認 94。残りは保全 1,552、対象外 63。ページ 193、Astro 14、HTML 22 のうち対象外 3 を除く 226 件に担当を付けた。最新の一覧はコマンドで引き直す。
- `git ls-remote origin refs/heads/main` で実装の反映先が `4fedb2417209bc431e218d13f10003049052356c` に一致した。
