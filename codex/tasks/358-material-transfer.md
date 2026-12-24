# 358 未知の応答を測って仮想素子へ移行する

本人依頼は、未知の物質を自分で解析してそこへ乗り移れるものの試作。最初の実験として、[手順と仮定](../../toolkits/material-transfer/README.md)にある18個の仮想素子を使う。実物の物質への移行、装置の操作、Skyへの登録は行わない。

## 受入条件

- 応答式、候補の種類、採点用の光を探索処理に与えない。標準の候補にない応答と極性の混在も試す。
- 学習した17個の数値と記憶を移し、学習元が終了してから別プロセスで新しい入力に答える。重みの別保存と正解の送信はしない。
- 記憶だけを反転した対照で32個すべての判断が反転し、記憶消去後は一致する。記憶・重みをそれぞれ消した場合も測る。
- 信号が弱い、保持できない、雑音が大きい候補だけの時は移行しない。

## 2026-12-25 の検証記録

訓練と採点の乱数列の重複を独立検収で発見したため、試行と用途ごとに別の種を導出するように修正。以下は修正後の成績。独立検収でも同じ結果を得た。

| リポジトリ直下で実行 | 結果 |
| --- | --- |
| `node --test tests/material-transfer.test.mjs` | 7件合格 |
| `node toolkits/material-transfer/demo.mjs --seed 42 --runs 300` | 300件移行。9,600問中9,487問正解。記憶消去4,719問、重み消去4,788問 |
| `node toolkits/material-transfer/demo.mjs --seed 173 --runs 300` | 300件移行。9,600問中9,505問正解 |
| `node toolkits/material-transfer/demo.mjs --reject-only --runs 500` | 500件全て見送り。判定0回 |
| `node toolkits/material-transfer/demo.mjs --table toolkits/material-transfer/sample.json --runs 80` | 人工の応答表から幅4を選択。80件移行。2,560問中2,533問正解 |

次に確かめる対象は実測した応答の再現性、素子間の干渉、保持時間、読み出しによる変化。実験に使える物質や装置は指定されていない。

## リポジトリの検査

- `npm run repository:check`、`npm run map:check`、`npm run design:check`、`node_modules/.bin/oxlint tests/material-transfer.test.mjs toolkits/material-transfer/*.mjs` は合格。この版の設計検査名は `design:check`。
- OpenSSL 3 を PATH の先頭に置き、`TMPDIR=/private/tmp npm run verify` を実行。型・lint 合格後、ルートのテスト8,451件中8,444件合格、6件スキップ。専用の作業環境に Mini 用の依存がなく、`undici` の解決先を確認する1件が失敗した。
- `npm ci --prefix sites/avocado-mini --offline --ignore-scripts --no-audit --no-fund` でロック済みの依存を用意し、`node --test tests/undici-dependency-security.test.mjs` は4件とも合格。テストと依存定義は変更していない。`verify` の後半は `npm run fashion:package:check` から `npm run noah:harvest:check` まで順に実行しすべて合格。ビルド、資産参照640件、仕事API 1,918項目を含む。全工程を一括で再実行した結果ではない。
