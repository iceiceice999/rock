# OpenCodeに貼る再開プロンプト — Eve 構成選定とGit進捗更新

このファイル全文を1つの指示として扱ってください。出力は日本語。

## 今回の再開地点

- 目的：Eveの学習成果の採用、ローカル推論、工程別の担当割当、検収後の次の設計をつなぐ構成を選ぶ。
- 確認済み：前のOpenCodeセッションでは元のプロンプトの120行目までを読み、自動要約が一度完了した。全案の比較結果と採用案は確認できていない。
- 未解決：A〜Oの再採点、採用案の最終ツリー、ファイルごとの接続、進捗のGitHub反映。
- 次の作業：下記の共通仕様と各案を順に読み、最新mainの実コードと照合する。前回の読み込み内容を参照できない場合はA〜Oを読み直してよい。B案90点とA案89点は参考値として扱う。
- 今回の範囲：構成選定と進捗記録まで。選定した案のコード実装は、別途依頼された場合に着手する。
- 完了時：既存の進捗を残して作業票または設計ルールブックを更新し、対象差分をコミット・pushする。GitHubのブランチ先端とPRを確認し、残件と次の作業を報告する。

---

# OpenCode用プロンプト — Eveの構成選定・実装・Git更新

このファイル一つをRockを開いたOpenCodeに渡してください。出力は日本語。最新のGitHub mainと作業ツリーを確認し、AGENTS.md、Eveの設計ルールブック、関連作業票を読む。以前のローカル差分と今回の作業を区別する。

依頼が選定なら、本文の全15案を最新コードに照らして再採点し、上位3案、第一候補と理由、判断が変わる条件を出す。採用案のツリーはファイル単位で「既存を使う」「変更」「新規」を区別し、呼び出し元、渡すデータ、保存先も記す。実装まで指示された場合は、選んだ案一つを既存のRockの通常入口からつなぐ。compaction設定は、その作業も指示された場合に末尾の手順を使う。

## 作業進捗をGitHubに反映する

1. 開始時に最新mainと作業ブランチ、未コミット差分、同じ作業の進捗記録を確認する。今回の作業はRockの規則に従い作業ブランチでまとめる。
2. 作業の区切りと終了時に、Rockの既存作業票または設計ルールブックに進捗を追記する。以前からの記録を残し、今回完了したこと、対象ファイル、確認したコマンドと結果、未完了の項目、次のコマンドを記す。選定だけの依頼では、比較結果と選定理由を設計の進捗として記録する。実施できなかった検証は未実施と書く。
3. Gitに反映する対象は、今回変更したコード、設定例、設計・進捗文書。差分に既存の別作業、認証情報、会話全文、学習の重み、長い実行ログが紛れ込んでいないか確認する。コードを変えた場合はRockの規則に沿って確認し、結果を進捗に残す。
4. 対象ファイルを明示してステージし、まとまりごとにコミットする。作業ブランチをpushし、GitHub側のブランチ先端がローカルのコミットと一致することを確認する。同じ作業のPRがあれば更新し、なければRockのルールに従って作成する。mainへの反映はリポジトリのルールと依頼範囲に沿い、検査とマージ状態を確認する。
5. 終了報告には、進捗を記録したファイル、ブランチ、コミット、PR、確認結果、残件を書く。認証や検査で止まった場合も、できたところまでの記録を保全し、ローカル保存・push済み・main反映済みを区別する。

## 出力・ログ・作業の再開

- PowerShell の出力は取得時点で絞る。大量の結果が出る場合は、まず件数と必要な項目の先頭5件だけ確認する。詳しく調べるときは、対象を絞って追加取得する。
- 長いログはファイルに残し、会話には保存先、重要なエラー、判断に必要な結果だけを書く。同じログや説明を繰り返さない。
- 調査が長引いたら、作業の区切りで「目的」「確認済みの事実」「未解決点」「次に実行すること」を合計8行以内にまとめる。再開に必要なパスやコマンドは正確に残す。
- 要約用のモデルを選べる場合は、RTX 5080 で動作しているローカルモデルを使う。思考モードを切り替えられる場合は、要約時はオフにする。


## 共通仕様

## 利用者が通る一周

1. 既存の4B学習差分を候補として登録する。親モデルの正確な版、形式、トークナイザー、差分のハッシュ、教材の由来、評価記録を結ぶ。現在の9B GGUFは接続確認用として独立登録できる。
2. 固定した日本語評価で親と追加学習版を比較する。出力の形式、元の指示の保持、依存順、所要時間、VRAMを記録する。人が採用すると実行先が変わり、以前の版へ戻せる。
3. Eveに目標を渡し、担当・依存順・成果・合格条件を設計する。各工程でローカル、Codex、Claudeの候補を決め、利用準備と送信許可を確かめてから計画に固定する。
4. 採用した計画をAMCに渡す。依存する担当には検証済み成果を渡す。結果の記録と最終検収を結び、不足条件を次の仕事の下書きへ渡す。次の下書きも同じ承認入口から実行できる。

## 境界とデータ

| 境界 | 最低限のデータ | 既存の接続点 |
|---|---|---|
| 学習成果 → 候補 | モデルID、親の版と形式、差分・tokenizer識別、教材由来、成果への参照 | toolkits/eve-model、data/eve-shelf-own-training.json、lib/eve-shelf-own.ts |
| 評価・採用 → 実行先 | 評価版、結果、承認記録、現在と直前のモデルID | lib/eve-shelf-select.ts、lib/eve-engine-router.ts。学習実験から推論の既定を直接上書きする処理は分ける |
| 実行先 → 推論 | モデルID、通信方式、入力、生成上限、期限。戻りは本文と検証済みの版 | lib/eve-part-llm.ts の契約と llama.cpp /v1/chat/completions の間で変換。Ollamaの経路も維持 |
| 設計 → モデル割当 | 工程ID、種類、依存、入出力、選んだモデルと理由、外部送信の可否 | scripts/eve-team-design.mjs、lib/eve-crew.ts、scripts/eve-team-amc.mjs、scripts/eve-operation.mjs |
| 検収 → 次の設計 | 目標IDと改訂、工程ID、検収IDと改訂、未達条件、成果参照 | scripts/amc-goal-cycle.mjs、scripts/eve-next-work.mjs、scripts/eve-amc.mjs |

契約の型名は候補間で共通化してよいが、既存の型を先に確認する。承認時に版と工程を固定。実行結果を確認できない時は元の実行IDで照合し、再送可能と判明するまで保留する。同じ目標・工程・検収版の組み合わせから次の下書きを二重作成しない。承認は推論先の選択と別の記録として残す。Webで工程別に実行する場合は、表示だけでなく各工程の実行記録を確認する。

## 3案に共通の受入例

対象例「会議メモから担当と期限を抜き出し、その表をもとに確認文を書く。期限が不明なら未確定とし、送信はしない」。

| 操作 | 期待する観測結果 |
|---|---|
| 同じ親で4B差分を評価する | 親と差分の版、評価問題の版、結果が別々に残る |
| 4B差分を9Bへ割り当てる | 親の不一致を検出し、割当が確定しない |
| 評価済み版を採用し、元の版へ戻す | 各推論結果から実際に使った版を確認できる |
| localhostのGGUFで一件生成する | Eveから呼んで、日本語本文とモデル識別が返る。空応答・期限切れを成功にしない |
| 依頼を設計する | 抽出→執筆の依存がある。不明な期限と送信禁止が完成条件に残る |
| 外部モデルを未許可／許可にして同じ工程を試す | 未許可では送信0件、許可済みの工程でのみ指定モデルが呼ばれる。実モデルの通信確認は模擬応答の試験と記録を分ける |
| 保存直後に中断し、再起動する | 完了した工程を読み直し、同じ送信を二度行わない |
| 抽出の「期限」だけを差し戻す | 不足に対応する次の設計下書きが一件作られ、無関係な工程と旧版の検収は保全される |
| 同じ検収結果を二回読み込む | 次の下書きは一件。本人が停止済みの場合は次の実行が始まらない |
| Webで二工程を別モデルに割り当てる | 実行ログで各担当の呼び出し先を個別確認できる。Webを今回の対象外にした案では残件として表示 |

## Eve 構成案の選定表

現状は RTX 5080のWindows PC一台、Rockの既存CLIとAMCを利用、学習済み4Bの採用と9Bの推論接続を別に扱う前提。点数はソースを照合した私の暫定評価で、実機の成績は含めていません。

| 案 | 互換性 /30 | Windows復旧 /25 | 追跡 /20 | 拡張 /15 | 移行の軽さ /10 | 合計 |
|---|---:|---:|---:|---:|---:|---:|
| A 既存のRockに足す | 29 | 23 | 17 | 11 | 9 | 89 |
| B Rock内のEve連携モジュール | 27 | 22 | 19 | 14 | 8 | 90 |
| C Windows向けローカルサービス | 23 | 17 | 19 | 14 | 5 | 78 |
| D AMC中心 | 26 | 21 | 18 | 11 | 7 | 83 |
| E モデルの棚中心 | 24 | 20 | 19 | 12 | 7 | 82 |
| F Windows用キット | 20 | 23 | 16 | 10 | 7 | 76 |
| G ワークスペース内の独立パッケージ | 22 | 19 | 18 | 15 | 5 | 79 |
| H 通信方式ごとのアダプター | 26 | 22 | 17 | 13 | 7 | 85 |
| I 成果をファイルで受け渡す | 25 | 22 | 20 | 11 | 6 | 84 |
| J 待ち行列中心 | 21 | 17 | 19 | 14 | 5 | 76 |
| K 評価・採用と日常実行を分ける | 25 | 22 | 19 | 12 | 7 | 85 |
| L WebとCLIで入口を共用 | 22 | 17 | 17 | 14 | 5 | 75 |
| M ローカルDBで照合 | 22 | 19 | 20 | 11 | 5 | 77 |
| N 設定でモデルの役割を切り替える | 25 | 21 | 17 | 13 | 7 | 83 |
| O 試験用の独立ツールキット | 23 | 23 | 17 | 9 | 8 | 80 |

## 現時点で最も合う案

**B案。Rock内のEve連携モジュール（90点）。** 学習成果の採用、推論接続、工程ごとの担当、検収後の次の設計を同じ場所から追えます。棚とAMCを既存のまま呼ぶ前提なので、三つの実行状態を新しく管理する必要がありません。

- **A案（89点）** は最初の差分が小さく、役割別に呼び出し元が既存ファイルにはっきりある場合はこちらが合います。互換性とすぐ戻せることをさらに重く見ると順位が逆転し得ます。
- **H案（85点）** は、モデル接続先が先に増えて推論方式の違いが主な課題になる場合に合います。
- **K案（85点）** は、学習する時間・環境と日常のEveを分ける必要が強い場合に合います。
- 別プロセスで再起動できることが必須ならC、WebとCLIを同時に出すことが必須ならLを再採点します。

OpenCodeには点数をそのまま採用させず、最新コードと 下記の受入例 を根拠に採点させます。通常の入口から一周できるか、権限・モデル版・検収・再開の扱いが各案で具体的に説明できるかを確認し、満たさない案は点数に関係なく選定から外します。

## ディレクトリ構成案 A〜O

### 既存配置を使う

最初は既存のCLIで一周する。AMCと棚の所有者を維持し、小さな接続用ファイルを足す。

```text
lib/eve-model-release.ts       新規  棚が読む採用版と取り消しの記録
lib/eve-llama-http.ts           新規  EveLlm契約とllama.cpp APIの変換
lib/eve-crew.ts                 変更  工程別の接続先の型と役割表
scripts/eve-crew.mjs            変更  許可済みClaudeとllama.cppの呼び出し
scripts/eve-next-design.mjs     新規  検収版から未承認の下書きを一度だけ生成
scripts/eve-amc.mjs             変更  選んだ経路の入口を既存CLIへ追加
scripts/amc-goal-cycle.mjs      再利用  実行・検収・停止・再開
toolkits/eve-model/             再利用  学習、固定評価、差分出力
```

eve-next-design.mjsが次の候補を受け、eve-team-design.mjsで下書きを作る。承認後はeve-amc.mjsから既存のAMCを呼ぶ。評価結果はeve-model-release.tsを経由して割当へ届く。

修正が複数ディレクトリにまたがる。入口と参照される設定を追いやすくする必要がある。

### Eve連携を一か所にまとめる

共通の接続処理をRock内のEveモジュールにまとめる。アプリとCLIは公開入口を呼ぶ。

```text
lib/eve-integration/index.ts           新規  CLIとWeb向けの入口
lib/eve-integration/contracts.ts       新規  既存型のうち境界に必要な項目を接続
lib/eve-integration/model/releases.ts  新規  評価と採用を既存の棚へ結ぶ
lib/eve-integration/model/llama.ts     新規  ローカル推論の通信変換
lib/eve-integration/crew/dispatch.ts   新規  工程別接続への委譲
lib/eve-integration/work/advance.ts    新規  検収の読み込みと下書き生成
scripts/eve-amc.mjs                    変更  公開入口の呼び出し
scripts/amc-goal-cycle.mjs             再利用  状態保存と進行
toolkits/eve-model/                    再利用  学習と評価
```

index.tsから既存の棚、teamAdapters、AMCへ委譲する。CLIで一周確認できたら、Web側も同じ公開入口を使用できるか確認する。

棚データやAMCの状態を独自に複製すると参照版がずれる。正本への委譲を保つ。

### プロセスを分ける

既存のllama-server、Rock、採用記録を扱うローカルサービスを個別に更新する。

```text
toolkits/eve-local-service/model-release.mjs  新規  評価記録と採用版のローカル入口
toolkits/eve-local-service/inference.mjs      新規  固定した版へllama.cppで接続
toolkits/eve-local-service/serve.mjs          新規  localhostの状態・推論・採用入口
toolkits/eve-local-service/Start-Eve.cmd      新規  既存サーバー確認と起動状態の表示
lib/eve-local-service-client.ts               新規  Rockからの接続、期限とモデル版の照合
scripts/eve-team-amc.mjs                     変更  固定済み実行先への接続
scripts/eve-next-design.mjs                   新規  検収から次の下書きを作る
scripts/amc-goal-cycle.mjs                   再利用  実行状態の正本
toolkits/eve-model/                          再利用  学習と評価
```

学習や評価の終了後に採用記録をサービスへ渡す。仕事と成果の永続化はAMC側に置く。サービスを途中で再起動しても採用版は個別に復元でき、実行の状態はAMCから確認する。

Windowsで起動順やプロセス監視が増える。中断時にネットワーク応答だけで合否を決めると再送が起きる。

### D AMC中心

次の仕事から再実行までをAMCの進行拡張にする構成です。

```text
scripts/amc/eve/candidate-release.mjs
scripts/amc/eve/dispatch.mjs
scripts/amc/eve/review-to-draft.mjs
```

| 新規ファイル案 | 接続する責任 |
|---|---|
| `scripts/amc/eve/candidate-release.mjs` | 棚・評価から使える版をAMCへ渡す |
| `scripts/amc/eve/dispatch.mjs` | 既存推論を呼ぶ担当アダプターをつなぐ |
| `scripts/amc/eve/review-to-draft.mjs` | 検収記録を次の未承認下書きへ渡す |

既存の `toolkits/eve-model/` を学習と評価の入口に使い、`lib/eve-shelf-own.ts` と `scripts/amc-goal-cycle.mjs` が扱う記録を参照します。停止と再開を一か所で追える。AMCの一般機能にEve固有の推論事情を持ち込まない設計が要る。

### E モデルの棚中心

採用・切替・復帰を棚に集約する構成です。

```text
lib/eve-shelf-release.ts
lib/eve-shelf-runtime.ts
scripts/eve-shelf-dispatch.mjs
scripts/eve-next-design.mjs
```

| 新規ファイル案 | 接続する責任 |
|---|---|
| `lib/eve-shelf-release.ts` | 評価を採用版と復帰先へ結ぶ |
| `lib/eve-shelf-runtime.ts` | 採用記録を推論接続の選択へ渡す |
| `scripts/eve-shelf-dispatch.mjs` | 工程を既存AMCへ引き渡す |
| `scripts/eve-next-design.mjs` | 検収結果から次の未承認下書きを作る |

既存の `toolkits/eve-model/` を学習と評価の入口に使い、`lib/eve-shelf-own.ts` と `scripts/amc-goal-cycle.mjs` が扱う記録を参照します。学習成果を採用するまでの根拠が明確。仕事の状態は棚と分けてAMCへ渡す。

### F Windows用キット

起動・GPU確認・ローカル評価をRTXキットから扱う構成です。

```text
toolkits/eve-rtx/Start-Eve.cmd
toolkits/eve-rtx/publish-release.mjs
toolkits/eve-rtx/local-infer.mjs
toolkits/eve-rtx/run-amc.mjs
```

| 新規ファイル案 | 接続する責任 |
|---|---|
| `toolkits/eve-rtx/Start-Eve.cmd` | CUDAと稼働中の推論先を確認して通常入口を開く |
| `toolkits/eve-rtx/publish-release.mjs` | 評価済み候補を棚へ登録する |
| `toolkits/eve-rtx/local-infer.mjs` | ローカル推論をEveの共通契約へ合わせる |
| `toolkits/eve-rtx/run-amc.mjs` | 同梱の接続でAMCを呼び、検収を次の下書きへ渡す |

既存の `toolkits/eve-model/` を学習と評価の入口に使い、`lib/eve-shelf-own.ts` と `scripts/amc-goal-cycle.mjs` が扱う記録を参照します。このPCでの配布と再現が容易。MacやWebへの接続は共通ライブラリに委譲する。

### G ワークスペース内の独立パッケージ

型と制御を再利用可能なパッケージにする構成です。

```text
packages/eve-model-catalog/src/releases.ts
packages/eve-runtime/src/infer.ts
packages/eve-runtime/src/dispatch.ts
packages/eve-workflow/src/advance.ts
```

| 新規ファイル案 | 接続する責任 |
|---|---|
| `packages/eve-model-catalog/src/releases.ts` | 学習成果と評価から採用済み版を引く |
| `packages/eve-runtime/src/infer.ts` | 既存ローカル推論の応答を共通の型に変換する |
| `packages/eve-runtime/src/dispatch.ts` | 工程で許可されたモデルへ割り当てる |
| `packages/eve-workflow/src/advance.ts` | 検収から次の未承認下書きを作る |

既存の `toolkits/eve-model/` を学習と評価の入口に使い、`lib/eve-shelf-own.ts` と `scripts/amc-goal-cycle.mjs` が扱う記録を参照します。複数の入口で使いやすい。ビルド、依存、公開範囲の管理が増える。

### H 通信方式ごとのアダプター

Ollama・llama.cpp・Codex・Claudeを共通の生成契約で包む構成です。

```text
lib/eve-providers/llama.ts
lib/eve-providers/ollama.ts
lib/eve-providers/cli.ts
lib/eve-providers/release-resolver.ts
scripts/eve-next-design.mjs
```

| 新規ファイル案 | 接続する責任 |
|---|---|
| `lib/eve-providers/llama.ts` | llama.cppの生成APIを呼ぶ |
| `lib/eve-providers/ollama.ts` | Ollamaの生成APIを呼ぶ |
| `lib/eve-providers/cli.ts` | 許可済みのCodexとClaudeを呼ぶ |
| `lib/eve-providers/release-resolver.ts` | 評価済みモデルの版を固定し、採用記録を引く |
| `scripts/eve-next-design.mjs` | 検収から次の未承認下書きを作る |

既存の `toolkits/eve-model/` を学習と評価の入口に使い、`lib/eve-shelf-own.ts` と `scripts/amc-goal-cycle.mjs` が扱う記録を参照します。推論先の違いを閉じ込める。採用記録やAMCの仕事状態は既存側で管理する。

### I 成果をファイルで受け渡す

評価・採用・検収を版付き成果として受け渡す構成です。

```text
lib/eve-artifacts/release-manifest.ts
lib/eve-artifacts/review-manifest.ts
scripts/eve-artifacts/run-approved.mjs
scripts/eve-artifacts/import-review.mjs
```

| 新規ファイル案 | 接続する責任 |
|---|---|
| `lib/eve-artifacts/release-manifest.ts` | 学習成果の版・親・評価を受け渡す |
| `lib/eve-artifacts/review-manifest.ts` | 検収IDと未達条件の形式を定義する |
| `scripts/eve-artifacts/run-approved.mjs` | 採用記録が付いた工程をAMCへ渡す |
| `scripts/eve-artifacts/import-review.mjs` | 同じ検収版を照合し、未承認下書きを作る |

既存の `toolkits/eve-model/` を学習と評価の入口に使い、`lib/eve-shelf-own.ts` と `scripts/amc-goal-cycle.mjs` が扱う記録を参照します。GPUを使う時間を分けやすい。古い成果や途中書き込みを取り込まない照合が必要。

### J 待ち行列中心

検収結果を待ち行列で受け、次の下書きを起こす構成です。

```text
lib/eve-queue/model-released.ts
lib/eve-queue/stage-dispatch.ts
lib/eve-queue/review-accepted.ts
scripts/eve-queue-worker.mjs
```

| 新規ファイル案 | 接続する責任 |
|---|---|
| `lib/eve-queue/model-released.ts` | 採用済みモデルのイベントを記録する |
| `lib/eve-queue/stage-dispatch.ts` | 固定した担当の実行を既存AMCへ委ねる |
| `lib/eve-queue/review-accepted.ts` | 検収版から次の下書きを一度だけ作る |
| `scripts/eve-queue-worker.mjs` | 未処理イベントを取得し、処理済み記録で重複を除く |

既存の `toolkits/eve-model/` を学習と評価の入口に使い、`lib/eve-shelf-own.ts` と `scripts/amc-goal-cycle.mjs` が扱う記録を参照します。中断しても仕事を追える。AMCと待ち行列の所有を明確にし、重複を吸収する設計が必要。

### K 評価・採用と日常実行を分ける

学習と評価をキットに置き、日常のEveは採用済み成果を読む構成です。

```text
toolkits/eve-model/release/export.py
lib/eve-serving/read-approved.ts
lib/eve-serving/llama.ts
scripts/eve-serving/amc-loop.mjs
```

| 新規ファイル案 | 接続する責任 |
|---|---|
| `toolkits/eve-model/release/export.py` | 評価と学習成果の版をまとめて書き出す |
| `lib/eve-serving/read-approved.ts` | 採用済みの版を既存の棚から読む |
| `lib/eve-serving/llama.ts` | 固定した版でllama.cppを呼ぶ |
| `scripts/eve-serving/amc-loop.mjs` | 担当割当からAMCと検収後の次の下書きをつなぐ |

既存の `toolkits/eve-model/` を学習と評価の入口に使い、`lib/eve-shelf-own.ts` と `scripts/amc-goal-cycle.mjs` が扱う記録を参照します。学習中に既存の推論版が変わらない。採用境界は明確だがチーム割当には既存側の変更も要る。

### L WebとCLIで入口を共用

WebとCLIが同じ設計・実行契約を呼ぶ構成です。

```text
lib/eve-workflow/model-resolver.ts
lib/eve-workflow/run-stage.ts
lib/eve-workflow/after-review.ts
app/api/noah/eve-workflow/route.ts
scripts/eve-workflow.mjs
```

| 新規ファイル案 | 接続する責任 |
|---|---|
| `lib/eve-workflow/model-resolver.ts` | 選択できるモデルと評価済み版を引く |
| `lib/eve-workflow/run-stage.ts` | 工程を既存AMCと実行先へ渡す |
| `lib/eve-workflow/after-review.ts` | 検収から次の未承認下書きを作る |
| `app/api/noah/eve-workflow/route.ts` | Webの認証と権限確認を通して共通処理を呼ぶ |
| `scripts/eve-workflow.mjs` | ローカルCLIから同じ共通処理を呼ぶ |

既存の `toolkits/eve-model/` を学習と評価の入口に使い、`lib/eve-shelf-own.ts` と `scripts/amc-goal-cycle.mjs` が扱う記録を参照します。Webの一括実行の課題に向く。WebからWindowsのlocalhostへ直接接続できないため既存の端末接続経路を確認する。

### M ローカルDBで照合

候補・評価・検収の参照をSQLiteで照会する構成です。

```text
lib/eve-ledger/schema.sql
lib/eve-ledger/releases.ts
lib/eve-ledger/review-intake.ts
scripts/eve-ledger-run.mjs
```

| 新規ファイル案 | 接続する責任 |
|---|---|
| `lib/eve-ledger/schema.sql` | 候補・評価・採用・検収への参照を定義する |
| `lib/eve-ledger/releases.ts` | 採用履歴と旧版を照会する |
| `lib/eve-ledger/review-intake.ts` | 検収版の重複を除き、未承認下書きへ渡す |
| `scripts/eve-ledger-run.mjs` | 台帳参照からAMCの通常入口を呼ぶ |

既存の `toolkits/eve-model/` を学習と評価の入口に使い、`lib/eve-shelf-own.ts` と `scripts/amc-goal-cycle.mjs` が扱う記録を参照します。履歴の照会と重複防止に向く。AMCと棚の正本を複製する場合は不整合の負担が増える。

### N 設定でモデルの役割を切り替える

工程の種類と接続先を設定で結ぶ構成です。

```text
data/eve-workflow/provider-map.json
lib/eve-workflow/config.ts
lib/eve-workflow/pin-release.ts
scripts/eve-configured-run.mjs
scripts/eve-next-design.mjs
```

| 新規ファイル案 | 接続する責任 |
|---|---|
| `data/eve-workflow/provider-map.json` | 工程から利用候補を引く設定 |
| `lib/eve-workflow/config.ts` | 設定と既存役割表を照合する |
| `lib/eve-workflow/pin-release.ts` | 採用済みのモデル版と権限を計画に固定する |
| `scripts/eve-configured-run.mjs` | 固定済みの計画をAMCで処理する |
| `scripts/eve-next-design.mjs` | 検収から次の未承認下書きを作る |

既存の `toolkits/eve-model/` を学習と評価の入口に使い、`lib/eve-shelf-own.ts` と `scripts/amc-goal-cycle.mjs` が扱う記録を参照します。役割の入替を確認しやすい。設定の差し替えを実行途中の計画に反映しない処理が必要。

### O 試験用の独立ツールキット

既存コードを呼ぶ検証用CLIを先に揃える構成です。

```text
toolkits/eve-integration-pilot/eval-to-release.mjs
toolkits/eve-integration-pilot/local-infer.mjs
toolkits/eve-integration-pilot/run-team.mjs
toolkits/eve-integration-pilot/advance.mjs
```

| 新規ファイル案 | 接続する責任 |
|---|---|
| `toolkits/eve-integration-pilot/eval-to-release.mjs` | 評価記録から試験用の採用候補を作る |
| `toolkits/eve-integration-pilot/local-infer.mjs` | Eveの呼び出し形式でローカル推論を確認する |
| `toolkits/eve-integration-pilot/run-team.mjs` | 固定済みの役割表と既存AMCを使う |
| `toolkits/eve-integration-pilot/advance.mjs` | 検収結果から次の未承認下書きを作る |

既存の `toolkits/eve-model/` を学習と評価の入口に使い、`lib/eve-shelf-own.ts` と `scripts/amc-goal-cycle.mjs` が扱う記録を参照します。既存のRTX環境で段階的に確かめられる。製品の通常入口への組み込みは追加作業。

## OpenCode の compaction 設定・動作確認用プロンプト

設定を依頼するときは、以下のコードブロックの中だけをコピーしてください。

```text
OpenCode の自動 compaction（会話履歴の要約）が、RTX 5080 で動いているローカルモデルを使うように設定してください。以前「Compaction summary reached the output token limit」で作業が止まったので、要約先の設定と、履歴が膨らみすぎる原因の両方を確認してください。出力は日本語にしてください。

【設定と動作確認】
1. OpenCode のバージョン、有効な設定ファイル、稼働中のローカル推論サーバー、OpenCode から参照できる実際のモデル ID を確認してください。モデル名やポートは推測で書かないでください。
2. 既存の設定に compaction 用のモデル指定を追加し、自動 compaction を有効にしてください。V2 では agents.compaction.model、V1 では agent.compaction.model を使ってください。実際に使用しているバージョンの設定スキーマで対応を確認してください。通常の作業モデルと、ほかの既存設定は維持してください。起動時に設定ファイルが再生成される場合は、設定が再起動後にも残ることを確認してください。
3. 短いテストセッションで手動 compaction を実行し、要約が完了したこと、ローカルサーバーが指定モデルでリクエストを処理したこと、RTX 5080 が使われたことを、サーバーログや GPU の稼働状況で確認してください。Ollama なら実行中の ollama ps も使ってください。本番の会話履歴で試すのは、ローカルへの接続を確認してからにしてください。
4. 出力上限で再び止まった場合は、要約リクエストの出力上限、サーバーが実際に使っているコンテキスト長、思考トークンの消費を確認してください。要約用モデルで思考を無効にできるなら、対応する設定を使ってください。設定上のトークン上限は、サーバーが実際に対応する範囲で調整してください。

【普段の作業で履歴を膨らませない】
- PowerShell では、件数・必要な列・先頭5件を先に取得してください。続けて調べるときは対象を絞ってください。大量のログはファイルに保存し、会話には保存先と判断に必要なエラーや結果だけを載せてください。
- 同じログの再掲や、同じコマンドの繰り返しを避けてください。再実行が必要なときは、絞り込み条件や確認対象を変えてください。
- 長い作業の区切りでは、「目的・確認済みの事実・未解決点・次のコマンド」を合計8行以内にまとめてください。再開に必要なパスとコマンドは正確に残してください。
- この作業ルールを今後のセッションでも使えるように、対象プロジェクトの AGENTS.md に追記してください。既存の指示があれば保持してください。

最後に、変更したファイル、compaction に指定したモデル ID、要約完了と GPU 使用を確認できた根拠を報告してください。履歴が膨らんだ原因は、確認できたログの例とともに報告してください。確認できなかった項目は、その理由も書いてください。
```

