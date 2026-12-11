# 履歴の台帳（実装した物・やめた案・考えた道筋）

このフォルダは、一回実装した物や一回書いた設計を、後で案が変わっても「何を作り、なぜそう考え、なぜやめたか」が読めるように残す所である。本人の依頼（2026-12-11 13:03）「一回実装したものは履歴として見れるようにして、その後にその案がなくなっちゃったとしても、どういうふうに考えてるみたいな思考過程とともに分かるようにして、でそれぞれを Git に上げ直して」で作った。

設計の正本は、これまでどおり各設計書である。このフォルダは正本を置き換えない。正本に書いてある決定を、時間の順と「考えが変わった所」で読み直した物である。新しい決定は書かない。

## 1. 読み方

1. 下の 2 章の表で、知りたい流れの行を探す。
2. 「今どこにあるか」で、main に入っているか、枝にしか無いかが分かる。
3. 「履歴」の文書に、本人の言葉・一回実装した物・やめた案と理由・残っている事が、この順で書いてある。

## 2. 2026-12-10 13 時〜12-11 13 時の流れ（12-11 13 時、main `f9b53125` で数えた）

集計は 12-11 13 時の時点。表の「今どこにあるか」は 15:53 の本人の依頼と作業票 272 による反映を含む。反映の順、番号の付け替え、途中の修正は下の 8 章と [作業票 272 の実装記録](20261211-codex-all-remaining-report.md) にある。

この 24 時間に main へ入った commit は 128 個で、そのうち PR のマージは 27 本（#253〜#284 のうち。#251・#252 は #254 にまとめて入った）。main に入っていない枝は、Claude と Codex の物で 20 本あった。

| 流れ | 設計の正本 | 今どこにあるか | 履歴 |
| --- | --- | --- | --- |
| Agent の市場（エージェントM&A）とアキラ決済 | [agent-market.md](../noah/agent-market.md) | コードと 0072 は main（PR #255・#257・#271〜#283）。関係者の印と既定の開閉は #305（0078）、並行承認の試験の識別子は #310 | [20261211-agent-market.md](20261211-agent-market.md) |
| Eve のモデルの棚・工程 1 件の値段・学習の入口 | [model-shelf-design-20261211.md](../noah/model-shelf-design-20261211.md) | 計算の部品と次の段、棚の配線は main（PR #253・#262〜#264・#268・#270・#286） | [20261211-model-shelf.md](20261211-model-shelf.md) |
| SNS の拡張・リンクのページ | [noah-sns-extension.md](../services/noah-sns-extension.md)・[noah-link-page.md](../services/noah-link-page.md) | 設計と作業票 #260、リンクのページ #287、SNS 本体 #289、受け取り箱 #296 は main。Slack・LINE・メールは #308、審査対象 SNS は #314、Instagram の更新は #315、いいね係 #313 は main merge だが一部（実 X 購読・L1 ingest・Work/model runner の受入は未接続） | [20261211-sns-link-page.md](20261211-sns-link-page.md) |
| Noah の改善（初めての人の目で直す 3 つの段） | [improvement-proposal-20261211.md](../noah/improvement-proposal-20261211.md)、仕様書 250〜252 | 設計と 3 段の実装は main（PR #288・#290・#301） | [20261211-noah-improvement.md](20261211-noah-improvement.md) |
| 奥の入口・今日の分 | [noah-deep-bridge.md](../services/noah-deep-bridge.md)・[spec-260](../noah/spec-260-deep-bridge.md) | 奥の入口 #258、その小修正 #297、今日の分 #302 は main | [20261211-deep-bridge.md](20261211-deep-bridge.md) |
| 使っている画面の上で Agent にする、探して無い時に作る、負の周期表 | [noah-agent-in-place.md](../services/noah-agent-in-place.md)・[noah-make-on-miss.md](../services/noah-make-on-miss.md)・[spec-177](../noah/spec-177-pain-table-and-replay.md) | 設計と負の周期表の計算 #250、Chrome #304、iPhone #303、検索と各入口の案内 #306 は main。負の画面・保存・API・日次接続 #312 は main merge `2c2961171`（source head `42b6a4708`、targeted 66/66、全必須ゲート成功）。task 177 は既存 Eve 工程の子画面として 5×19 全体を置く理由を追記 | [20261211-design-gaps-and-pain-table.md](20261211-design-gaps-and-pain-table.md) |
| リポジトリの地図・作業の決まり | [09-repo-layout.md](../structure/09-repo-layout.md) | 地図は main（PR #256・#259・#261・#266）。本番 D1 の決まり #267 と、整理の仕上げ #293・#298 も反映済み | [20261211-repo-map-and-rules.md](20261211-repo-map-and-rules.md) |
| 冷える道・専門家の群れ・作業の 1 コマなどと、別の担当（かいやさん・Codex）の物 | 各設計書 | 設計と作業の 1 コマ #299 は main。冷える道と専門家の群れは指定の重みを取得できる空き容量を待つ。端末をまたぐ Eve #307 は main merge だが、task 194 の実装範囲までで、署名実機と dispatch UI は §D.15 外 | [20261211-design-only-and-others.md](20261211-design-only-and-others.md) |

## 3. 番号の重なり（枝を main に入れる前に、必ず読む）

別々の会話が同じ時に作ったので、同じ番号を何度も使っていた。当時の main の最後は `0071_noah_teikibin_consents.sql`。反映した番号と現在の状態は 8 章と実装記録に載せている。

### 3.1 migration

| 番号 | 使っている所 | 表 |
| --- | --- | --- |
| 0072 | PR #283（枝 `claude/akira-migrations`） | `0072_noah_akira_market.sql`（14 表） |
| 0072 | PR #268（枝 `claude/eve-model-shelf-stage2-20261211`） | `0072_eve_model_shelf.sql`（3 表） |
| 0072 | PR #270（枝 `claude/eve-learning-gate-stage2-20261211`） | `0072_eve_learning_gate.sql`（3 表） |
| 0072 | 枝 `claude/noah-link-page-20261211`（PR 無し） | `0072_noah_link_page_stats.sql` |
| 0073 | 枝 `claude/noah-sns-core-20261211`（PR 無し） | `0073_noah_sns.sql` |

journal の `when` も、4 本が同じ `4102444800045` を使っている。どの引き継ぎ書も「後から main に入れる側を、その時の次の空いた番号に付け替え、`when` を今ある一番大きい値より大きくする」と決めている。付け替える所は、migration のファイル（`drizzle/` と `drizzle-main/`）、2 つの `meta/_journal.json`、`db/schema.ts`、数を固定している試験（`tests/database-status.test.mjs`・`tests/migration-union.test.mjs`）、作り直す記録（`data/database-status.json`・`docs/database-status.md`。手で混ぜずに `npm run database:status` で作り直す）。

### 3.2 作業票

| 番号 | 使っている所 | 決まっている事 |
| --- | --- | --- |
| 247 | PR #268 の [247-eve-model-shelf-stage2.md](../../codex/tasks/247-eve-model-shelf-stage2.md)（今回 main に写した） | こちらが 247 のまま |
| 247 | 枝 `claude/eve-shelf-wiring-20261211` の `247-eve-shelf-wiring.md` | 引き継ぎ書は 248 に付け替える予定だったが、248 は PR #270 が使った。引き継ぎ書の手順 9 の決まり（使われていない一番小さい番号）で、**249**（12-11 13 時に全部の枝を調べて空いていた） |
| 248 | PR #270 の [248-eve-learning-gate-stage2.md](../../codex/tasks/248-eve-learning-gate-stage2.md)（今回 main に写した） | こちらが 248 のまま |

### 3.3 ファイルの名前

`docs/noah/handover-model-shelf-20261211.md` を、枝 `claude/model-shelf-handover-20261211`（今回 main に入れた）と、枝 `claude/eve-shelf-wiring-20261211`（未マージ）の両方が、違う中身で使っている。棚をつなぐ段の枝を取り込む時は、枝の方を別の名前（例: `handover-model-shelf-wiring-20261211.md`）に変えてから取り込む。

## 4. 今回 main に写した設計書（中身は枝と 1 バイトも違わない）

実装の枝を後で main に取り込む時に、同じ中身のファイルはぶつからない。写した後に枝の方が直されていたら、その時は枝の方を採る。

| 元の枝（先頭） | 写した物 |
| --- | --- |
| `claude/noah-find-20261211`（`0b89c297`） | [improvement-proposal-20261211.md](../noah/improvement-proposal-20261211.md)、[spec-250](../noah/spec-250-first-look.md)・[spec-251](../noah/spec-251-first-result.md)・[spec-252](../noah/spec-252-find-and-be-found.md)、[引き継ぎ書](../noah/handoff-20261211-noah-improvement.md)、作業票 250〜252 |
| `claude/noah-deep-bridge-20261211`（`a3bb6cd1`） | [deep-bridge-handover-20261211.md](../noah/deep-bridge-handover-20261211.md)、[deep-bridge-mechanisms-20261211.md](../noah/deep-bridge-mechanisms-20261211.md)、[spec-260](../noah/spec-260-deep-bridge.md)、[noah-deep-bridge.md](../services/noah-deep-bridge.md)、[noah-clip-menu.md](../services/noah-clip-menu.md)、作業票 260〜262 |
| `claude/eve-shelf-wiring-20261211`（`3cf34de0`） | [model-shelf-wiring-20261211.md](../noah/model-shelf-wiring-20261211.md) |
| `claude/eve-model-shelf-stage2-20261211`（`509adabf`） | 作業票 247 |
| `claude/eve-learning-gate-stage2-20261211`（`4829a47c`） | 作業票 248 |
| `claude/eve-pain-table-replay-20261210`（`93b6f637`） | [spec-177](../noah/spec-177-pain-table-and-replay.md)、作業票 177 |
| `claude/noah-sns-core-20261211`（`a17cbce9`） | [作業票 231 の作業記録](../noah/sns-work-report-231-20261211.md) と写真 6 枚 |
| `claude/noah-link-page-20261211`（`697e00a0`） | [作業票 233 の作業記録](../noah/link-page-work-report-233-20261211.md) と写真 5 枚 |

写した設計書の中のリンクは、同じ枝にしか無いコード（例: `lib/noah-deep-*.ts`）を指す事がある。その実装は、上の表の枝にある。

文書だけの枝 4 本（`claude/model-shelf-handover-20261211`・`claude/design-gaps-20261211`・`claude/noah-sns-handover-20261211`・`claude/repo-tidy-finish-20261211`）は、写さずに、merge で取り込んだ。だから、その枝の commit も main の履歴に残っている。

## 5. 未マージの枝は、消さない

実装の本体は、まだ枝にしか無い。PR がある枝（#250・#258・#267・#268・#270・#283）は GitHub に commit が残る。PR が無い枝（`claude/eve-shelf-wiring-20261211`・`claude/noah-link-page-20261211`・`claude/noah-sns-core-20261211`・`claude/noah-first-look-20261211`・`claude/noah-first-result-20261211`・`claude/noah-first-result-wp-f`・`claude/noah-first-result-wp-g`・`claude/noah-find-20261211`）は、消すと commit を見つけにくくなる。main に入るまで、消さない。

各枝の先頭に印（tag）を付けて残す事も試したが、この作業場からは GitHub へ tag を送れなかった（403）。だから、枝の名前と先頭の commit を、各履歴の文書に書いた。

## 6. この台帳の作業で、しなかった事

- 実装の枝・PR を main に入れていない（コードは 1 行も変えていない）。それぞれの引き継ぎ書に、入れる順と確かめ方がある。
- 本番 D1 の決まりの直し（PR #267）を入れていない（[地図と決まりの履歴](20261211-repo-map-and-rules.md) の 3.5）。
- ほかの会話の枝に push していない。今動いている会話の枝（`claude/favorite-character-agent-20261211`）は触っていない。
- 本番への公開・本番 D1・本物のお金には、触っていない。

## 7. 2026-12-11 直近1か月の未統合差分の照合

2026-11-11 から 12-11 まで。正本 `92318fdc7a5` に対して、ローカル357、正本223、旧リポジトリ117のブランチ参照を確認した。既存コミットと同じパッチや同内容のファイル、後続の変更、未マージの候補を確認した。作業ツリー140件のうち、実体のある50件の状態と、パスがなくなった90件の残存インデックスを照合した。後者にはステージ済み差分がなかった。インデックスに残らない未保存の内容は確認できない。ローカルの stash 16件も差分の対象パスを確認した。

- [相棒キャラクター](../noah/drafts/favorite-character-agent-20261211.md)と[データ共有・Agentの組み合わせ](../noah/drafts/agent-network-data-and-pairing-20261211.md)の設計メモを、元の枝と同じ内容で保存した。どちらも未決定の下書き。
- 旧リポジトリの依存更新 `b8e3a560563`、`2b43a25f07a`、`da736bd1785` を最新の lockfile に取り込んだ。npm レジストリの整合性ハッシュと照合し、対象の版を `npm ci` で解決した。
- Noah の改善段1は照合中に [PR #288](https://github.com/iceiceice999/rock/pull/288) で main に入った。SNS 本体 [#289](https://github.com/iceiceice999/rock/pull/289)、改善段2 [#290](https://github.com/iceiceice999/rock/pull/290)、指示書 [#291](https://github.com/iceiceice999/rock/pull/291) は確認時点で検査中または失敗が残る。照合中に作られた家系図の [PR #292](https://github.com/iceiceice999/rock/pull/292) はドラフト。
- [動画ピンの旧案 #158](https://github.com/iceiceice999/rock/pull/158) と [専用仮想画面の試作 #29](https://github.com/iceiceice999/rock/pull/29) はドラフト。旧動画ピンに対しては [PR #161](https://github.com/iceiceice999/rock/pull/161) の後続実装がある。

## 8. 12-11 15:53 以降に main へ入れた結果（本人の「やって」）

本人は 15:53 に「やって」と答えた（実装の枝を、引き継ぎ書の順で main に入れる事・PR #258・PR #267・PR #283 の試験の直しへの答え）。Claude（Opus）が、次の順に main へ入れた。どの PR も、入れる直前に最新の main を取り込み、試験を回し直した。CI の「SPIDER / secrets」は main でも落ちている（main の祖先の合成試験の値を拾う）ので、それだけが落ちている時は入れた。**本番の D1 には、どの migration も当てていない。本番への公開もしていない。**

| 順 | PR | 中身 | migration | main の commit |
| --- | --- | --- | --- | --- |
| 1 | #283 | アキラ決済・名義・売り場・予測リーグの表 | `0072_noah_akira_market.sql`（14 表） | `0b1ddba5` |
| 2 | #268 | Eve の棚の次の段（掲載の段の実費の幅・影の計算の記録） | `0073_eve_model_shelf.sql`（0072 から付け替え。3 表） | `25457e2a` |
| 3 | #270 | 学習の入口の第 2 段 | `0074_eve_learning_gate.sql`（0072 から付け替え。3 表） | `95f2e86f` |
| 4 | #286 | モデルの棚を Eve の流れにつなぐ（task 249） | 無し | `94f7b503` |
| 5 | #287 | リンクのページ（task 233） | `0075_noah_link_page_stats.sql`（0072 から付け替え。1 表） | `ef8ac108` |
| 6 | #258 | 奥の入口（task 260） | 無し | `b08796f5` |
| 7 | #250 | 負の周期表と、過去で試す（task 177） | 無し | `75dc829f` |
| 8 | #267 | 本番 D1 への migration の決まり（足すだけの物は、その都度の許可が要らない） | 無し | `92318fdc` |
| 9 | #288 | Noah の改善 段 1（task 250） | 無し | `565f7cc7` |
| 10 | #289 | SNS の拡張の本体（task 231） | `0076_noah_sns.sql`（0073 から付け替え。4 表） | `de6f8614` |
| 11 | #290 | Noah の改善 段 2（task 251） | 無し | `0ea35e2a` |

### 8.1 番号の重なりの解き方（3 章の答え）

- migration は、入れた順に 0072〜0076 にした。journal の `when` は 4102444800045〜49。`drizzle/` と `drizzle-main/` の両方に同じ行を足した。中身は 1 字も変えていない。
- 番号を付け替えた事で、表の数を数える試験（`tests/database-status.test.mjs`・`tests/migration-union.test.mjs`）の期待を、PR ごとに数え直した（試験は消していない）。`tests/noah-akira-migration.test.mjs` は「0072 が最後」と決め打ちしていたので、「後ろに来る migration は when が大きい」と確かめる形にした。
- 作業票の 247 の重なりは、棚をつなぐ段を **249** にした（248 は学習の入口が使っていた）。同じ名前だった引き継ぎ書は、`docs/noah/handover-model-shelf-wiring-20261211.md` に名前を変えた。
- 棚をつなぐ段の「影の計算を仕事の記録に残す形」（`lib/eve-shelf-shadow.ts`）は、PR #268 の表と同じ物を 2 つ作る事になるので取りやめた（コミット `f974c936` は取り消しのコミットとして履歴に残っている）。

### 8.2 入れる途中で直した事（別の会話の試験を含む）

- PR #283: 試験の期待（表の数・最新の migration の名前・sky の数）と、lint（`String(name)`）。
- PR #258: CodeQL が「タグを 1 回だけ消す」所を高い危険として止めたので、消える物が無くなるまで繰り返す形にした。拡張の試験（`scripts/test-noah-deep-extension.mjs`）は Mac の Chrome の場所を前提にしているので、Linux では回せなかった。
- PR #287: `services/sky-web/main-page-policy.mjs` を main の側に戻した（`/u/` の道を公開する一覧に足すのは、画面の応答を測り直す別の PR）。
- PR #289: 本人のメニューに SNS の入口が 1 つ増えた事に合わせて、`tests/noah-usage-ring-ui.test.mjs` の道の数を 4 → 5 に。モデルが使えない間は「モデルが書く」形を保存も動かしもしない直し（引き継ぎ書 8.2 の 23）を足した。
- PR #288・#290: 公開前の検査の記録（`data/web-security-response-current.json`）を、CI と同じく見本の表を入れた手元の本番の形のサーバーで測り直した（取り込むたびに 3 回）。段 2 は、取り込んだ後に入れる直し（頼めない Agent の 1 行・札の番号・スマホの初回のずれ 14.5px → 0px・保存先を待って送る 2 つ・道具の言葉の見直し）を入れた。画面の言葉や並びが仕様書 251 の決めで変わった試験 3 本の期待を直した。

### 8.3（当時の記録）まだ main に無い物

- Noah の改善 段 3（task 252、枝 `claude/noah-find-20261211`）。担当 J・L・M・N の実装は、まだ無い。
- 作業票 262（今日の分）の実装、261（申請の後の段）。
- SNS の次の段（インスタの鍵の更新、引き継ぎ書の 22）と、リンクのページの「道を足す PR」（引き継ぎ書 8.2 の 17-2〜4）。
- 本番 D1 への 0072〜0076 の適用。PR #267 の決まり（足すだけの物は、4 つの条件を満たせば、その都度の許可が要らない）で当てられるが、この作業ではしていない。

### 8.4 2026-12-12 現在の実績と残り

8.3 は、作業票 272 の初期反映（当時の main `f9b53125`）を記録した欄であり、現在の未反映一覧ではない。このVの検証対象 main は、J #315、docs-only #294、R #312、S #313、U2 #307 を経て、Z #316 の通常マージ `89e97e77c9167992d090028f653b4585e9ff45c1` に進んだ。その後、別担当の #317 が main `0f0d531717440891c032df6a2e2f5e16711d6011` に入り、この報告枝へ通常 merge したが、#317 と 0081 は本報告の 0072〜0080 migration replay、本番適用、公開記録の対象外である。

- #294 の docs-only main merge 後の実 main verify `48838336635` は node:test 7,558 件中 7,550 成功・0 失敗・8 skip。画面構成の説明追加を含む `a57577e3` の verify `48842686472`、SPIDER secrets `48842686333`、CodeQL `48842686468`、production measurement/repair `48842686456` も成功した。

- A #267 (`92318fdc7a5d31441478e630359bd11604e75259`)、C #288 (`565f7cc77f029efc15e95a1a3025a66bff0cc941`)、D #290 (`0ea35e2ad56cb6f7345dde5e09e46494d0bb42cf`)、F #289 (`de6f86140cd76da75caea357d7f3303fa1ef4826`) は main へ反映済み。A の `verify` `48745019604` は成功・CodeQL neutral、C/D/F の `verify`（`48743998772`、`48749205681`、`48746584347`）と CodeQL は成功した。
- E #301、G #296、L #302、M #297、N #299、O #304、P #303、Q #306 は表の記録どおり main に反映済み。Q は Jev の独立した型例題と本人の実行契約が未接続、P/O は実機や本人の Chrome の受入が未実施であり、完了へ昇格していない。I #314、J #315 も main に反映済みだが、TikTok 資格確認や外部 SNS の実アカウント操作はしていない。
- K #305 は main `799bf9f52b37c9f373b865c645079e43eafd53a0`。0078 はローカルの空 SQLite replay のみで、本番 D1 には未適用。`credential_sha256` は物理端末の本人境界をまたぐ権威ではないため、端末の同一性は未知としている。
- R #312 は一部。main merge `2c296117118b5e48a77cdcaf06a0aa7152794dac`、source head `42b6a470861fb1c47b317c1958c4ab648c4f3787`、targeted 66/66、verify `48847154466`、CodeQL/SPIDER/public fixtures 全成功。15 入口の opt-in、保存、worker、5×19 表、owner scope request までで、schedule→Eve build→Jev→offer、実モデル Worker 計測、R2 cell intake は未接続である。
- P #303 と Q #306 は main に反映済みだが、P は実機・署名・Apple の受入が未確認、Q は Jev の独立した型例題と本人の実行契約が未接続であり、実運用の完了とは記録しない。
- S #313 は一部。main merge `13852eb07e8783108cd01a51c09795073cd6b1b0`（source `6412fb734b35a7ff0b245999629fdc610d9b5348`、focused 36/36、verify `48849664812` と全 gates）。公式 X 購読、backfill の source 信頼時刻、L1 ingest、無料 Work acceptance、model runner は未接続で、X の月額・通知単価は断定しない。
- U2 #307 は済み。main merge `5a9ee639489de4521002e53c12e02375564bee81`（source `9e1bcb5e15d7840e0c6cac00995ca6146ca0317e`、focused 30、verify `48848193730` と全 gates）で task 194 A〜D の実装範囲を満たす。署名実機・dispatch UI は §D.15 外、本番 D1・実機・署名・dispatch は未実施。T/U は指定モデルの容量不足（約 4.1 GB / 6.2 GB）で実施しなかった。
- U2 後の actual main verify `48852291532` は node:test 7,593 件中 7,585 成功・0 失敗・8 skip。本体の全体検査結果として採用する。
- Z の §9.1 は Q/R/S の一部残件で未成立。§6(3) の production migration ledger と既存定義を閲覧できず、D1・Sites 保存/公開・`noah:prod:check` は未実施。公開 v393 の匿名 preflight と入口 source の確認は一部で、#316 の merge は本番公開・受入を意味しない。
- Z #316 は main merge `89e97e77c9167992d090028f653b4585e9ff45c1`、source `b270c47eb942e4415a610e9d8eda44c68935df53`、tree `100b513bf53339e8dd6e18ea8aba85229f69501d`。PR verify `48852182996`、CodeQL/SPIDER、route unit 8/8、canonical redirect、入出力試験、official measurement `48851689002`（9 route/8 header/27 release inputs＋11 subset、lock SHA一致）は成功した。最新 main verify `48855037392` は node:test 7,593 件中 7,585 成功・0 失敗・8 skip、CodeQL `48855037543`、SPIDER secrets `48855037344`、repair/measurement `48855037487` も成功した。D1・Sites・`noah:prod:check` は未実施。
- Z 検証対象 main `89e97e77c9167992d090028f653b4585e9ff45c1`（migration tree は replay 済みの `5a9ee639489de4521002e53c12e02375564bee81` と不変）の source/SQLite 独立検収では、候補時点の重複 checkpoint をまとめ、正確な順番を `0072_noah_akira_market` → `0073_eve_model_shelf` → `0074_eve_learning_gate` → `0075_noah_link_page_stats` → `0076_noah_sns` → `0077_noah_inbox` → `0078_noah_market_related_marks` → `0079_noah_sns_provider_controls` → `0080_noah_x_likes` と整理した。両系列を各 2 回適用し、9 migration の blob SHA・既存定義・再適用結果が完全一致した。追加定義数は `55・6・4・1・11・6・3・2・5`、journal は 0079 idx59 → 0080 idx60（`when` `4102444800053`）、source status は 6 境界合計 319 表（うち Web D1 242 表）、Web migrations 61、latest 0080、6 境界の production readback 0。本番 D1 適用ではない。
