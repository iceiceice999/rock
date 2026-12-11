# 作業票 272 の進捗と検証記録

[作業票 272](../../codex/tasks/272-codex-all-remaining-20261211.md) §4 に沿った進捗。着手時に取得した `origin/main` は [`3005d43f52a940ee298def77b87aa28de94463ab`](https://github.com/iceiceice999/rock/commit/3005d43f52a940ee298def77b87aa28de94463ab)。

関連する記録は [avokado プロジェクト](https://app.notion.com/p/3f8237ac1870809793bdc6eab424c87d)、[参照元と設計正本](https://app.notion.com/p/402237ac187081a99408c008cbd143e1)、[関連する Noah の本番作業](https://app.notion.com/p/41f237ac187081e098cac7b8a17e24f7)、[12 月 11 日の日報](https://app.notion.com/p/432237ac187081c197ace6db1863f626)、[12 月 12 日の日報](https://app.notion.com/p/433237ac18708123b54bd80e52e8c8d6)。作業票 272 に対応する単独の Notion ページは見つからなかった。

## 各行の状態

| 行 | 作業 | 状態 | PR・main のコミット | 試験・次の作業 |
| --- | --- | --- | --- | --- |
| A | 本番 D1 適用ルール | 済み（ほかの会話） | [#267](https://github.com/iceiceice999/rock/pull/267) · `92318fdc7a5d31441478e630359bd11604e75259` | main の履歴と `AGENTS.md` §6 を照合。GitHub `verify` `48745019604` は成功、CodeQL は neutral |
| B | リポジトリ整理 | 済み | [#293](https://github.com/iceiceice999/rock/pull/293) · `7ec67fbcb44684aab35f79f9a8ec86d94ead1e39`、[#298](https://github.com/iceiceice999/rock/pull/298) · `765be66d4d6fdeb4706706a07d7b8f8f3f40a872` | 文書と PR 運用、用途例とピンの表示を反映。#293 は地図の試験 11 件、#298 は対象 33 件、型・lint、390 px・1280 px を確認。両 PR とも `verify`、CodeQL、SPIDER が成功。条件付きの時間切れ修正は対象外だった |
| C | Noah 改善 1 | 済み（ほかの会話） | [#288](https://github.com/iceiceice999/rock/pull/288) · `565f7cc77f029efc15e95a1a3025a66bff0cc941` | main の履歴を照合。GitHub `verify` `48743998772` と CodeQL は成功 |
| D | Noah 改善 2 | 済み（ほかの会話） | [#290](https://github.com/iceiceice999/rock/pull/290) · `0ea35e2ad56cb6f7345dde5e09e46494d0bb42cf` | 作業中に main に反映済み。GitHub `verify` `48749205681` と CodeQL は成功。現在の main で変更対象 151 件成功 |
| E | Noah 改善 3 | 済み | [#301](https://github.com/iceiceice999/rock/pull/301) · `aa2732fac3a3644f8cbf1668c144cd9056010623` | 検索、構造化データ、読み込みの遅延、匿名キャッシュ分離を実装。CodeQL の指摘を受け助詞判定を固定語の走査に変更。検索時の推薦の試験を仕様 252 §1.4 に合わせ、非検索時の推薦の確認を保持。対象 58 件と最終 `verify`、CodeQL、SPIDER が成功。Chrome 390 px・1280 px で合成データの初頁・完全一致・0 件・近似、横はみ出しと 44 px 未満の操作部品 0 を確認。[B 統合後の本番ビルド](https://github.com/iceiceice999/rock/actions/runs/48778591148)で計測した 9 経路・27 入力の記録をそのまま採用 |
| F | SNS 本体 | 済み（ほかの会話） | [#289](https://github.com/iceiceice999/rock/pull/289) · `de6f86140cd76da75caea357d7f3303fa1ef4826` | 作業中に main へ反映済み。採番は `0076_noah_sns.sql`。GitHub `verify` `48746584347` と CodeQL は成功。現在の main で対象 54 件成功 |
| G | 受け取り箱 | 済み | [#296](https://github.com/iceiceice999/rock/pull/296) · `21d3728028eea5cbfbea2ed556e86e1de217e854` | 0077、共有、回数制限、鍵失効、本番入口、写真削除の版チェックと再試行を実装。受け取り箱 12 件、入口 8 件、SNS 22 件、メニュー 11 件、型・lint・schema・DB、最終 `verify`、CodeQL、SPIDER が成功。390 px・1280 px の明暗表示、貼付・編集・取消、Playwright で写真を選択して保存後に表示、合成 multipart API を確認。E 統合後の[本番ビルドの応答 9 経路](https://github.com/iceiceice999/rock/actions/runs/48783204122)の記録をそのまま採用。0077 の両系列を空 SQLite に 2 回適用し、6 定義が一致。実機 PWA は未確認 |
| H | Slack・LINE・メール | 済み | [#308](https://github.com/iceiceice999/rock/pull/308) · `10cc5cdfb10381a3039f96b787d5151d763b6b75` | Slack の bot OAuth と署名済み配送の識別子・明示したチャンネル、LINE の短命な応答トークン、Cloudflare の署名元・転送メールの条件と Gmail 送信同意を接続。初回 lint の未待機テストと CodeQL の HTML 本文抽出、390 px の接続札の幅を修正。H 対象 71 件、390 px・1280 px の明暗、[verify](https://github.com/iceiceice999/rock/actions/runs/48833349482)、CodeQL、SPIDER が成功。受信ドメインの設定、実サービスの確認、Gmail 転送確認の差出人の確定は残る |
| I | X・Threads・YouTube・TikTok | 済み | [#314](https://github.com/iceiceice999/rock/pull/314) · `e4fbc3c0d17cd96eb6a1c36e14dca40da249388e` | X の返信同意・停止・従量枠、Threads の署名・公開、YouTube の読取と返信枠、0079 の 2 表。TikTok は公式の資格を確認するまで準備中。初回 lint と、0078 の位置を使っていた収束試験の期待を修正し、収束 5 件、SNS・DB 関連 97 件、Chrome 390 px・1280 px の明暗、[verify](https://github.com/iceiceice999/rock/actions/runs/48833892030)、CodeQL、SPIDER が成功 |
| J | Instagram トークン更新 | 済み | [#315](https://github.com/iceiceice999/rock/pull/315) · `3f90a34429d5d1f35f429827dac32a1de2e7deac` | 有効期限の 7 日前から暗号化済みトークンを更新。切断と再接続が並行した時は新しい状態を優先。期限切れでは再接続を表示。対象 5 件、関連 102 件、[verify](https://github.com/iceiceice999/rock/actions/runs/48834003051)、CodeQL・SPIDER が成功。I 反映後の main と検査済みソースの tree が一致 |
| K | Agent 市場と関係者の照合 | 済み | [#305](https://github.com/iceiceice999/rock/pull/305) · `799bf9f52b37c9f373b865c645079e43eafd53a0`（source head `ac9d750643c67b37f859a08b7e7b267aa1d6f02f` を通常 merge） | 本人と決済会社の用途限定の印を、市場と direct/invite の `title.agree` で状態変更直前に確認し、支払い方法・現在の印・利用行の作成時 snapshot を同一 DB 処理で更新。0078 は両系列を空 SQLite に 2 回ずつ適用し、既存定義を保持して新しい明示定義 3 件が一致。物理端末を本人の境界をまたいで証明する既存の権威は確認できず、`credential_sha256` は owner ごとの登録・認証値で UNIQUE でも物理端末鍵ではないため、端末の印は未知として扱う。対象試験は focused 81 pass、migration 5 pass、payout 8 pass、migration union 14 pass、database-status 2 pass。初回の全体検査で出た2件は、0072-only 契約と 0072+0078 replay の比較を分け、閉じた payout 試験に `payoutOpen:false` を明示する形で修正。GitHub の verify `48798963793`、SPIDER secrets `48798963921`、CodeQL `48798963714`、repair/web measurement `48798963682` は全て成功。|
| L | 今日の分 | 済み | [#302](https://github.com/iceiceice999/rock/pull/302) · `7aee373a81b2d7ca949ba451ff43250f41127518` | 動画、章、順番、保存、画面とタイマーを実装。対象 14 件、型・対象 lint・地図、Chrome の 390 px・1280 px、再訪時の保存、埋込表示とタイマーを確認。G 統合後の [本番ビルド応答計測](https://github.com/iceiceice999/rock/actions/runs/48789085547) を採用。ブラウザーの保存名に対する検出を確認し、ファイルと値を限定して対処。先頭 `1c50772b` で全体検証・CodeQL・SPIDER が成功。YouTube 実配信の終了イベントと自動再生は未確認 |
| M | 奥の入口の小修正 | 済み | [#297](https://github.com/iceiceice999/rock/pull/297) · `bf4d1e90ab5e7b83aa820e2776c90ffa53e584ac` | 申請不要の 6 件を実装。対象 92 件と Chrome の 390 px・1280 px を確認。#300 取り込み後の先頭 `eb3bdc7a` で GitHub の `verify`、CodeQL、SPIDER が成功 |
| N | 作業の 1 コマ | 済み | [#299](https://github.com/iceiceice999/rock/pull/299) · `77f2e2f6299d7588df7d7e56ead0a875a763b59d` | 対象 34 件、型・対象 lint・地図を確認。Chrome の 390 px・1280 px で横はみ出し・見切れ 0、完了時 1 列・2 列。#297 取り込み後の先頭 `8b11d6e0` で GitHub の `verify`、CodeQL、SPIDER が成功。マージ後に Chrome の同じ幅で、動きを減らす設定のエミュレーションで完了の動きが止まることを確認。OS の設定変更と画像添付は未実施 |
| O | Chrome 上の呼び出し | 済み | [#304](https://github.com/iceiceice999/rock/pull/304) · `f5629afe1473f7053d70d1a2db6291168b6ad0f0`（source head `9af8dc03aa44bb3490937f1f649fde0de33be72b` を通常 merge） | MV3 拡張を実装。Chrome 159 の一時プロファイルで実際の拡張ボタンと Side Panel context、4 状態、共有前の scripting 実行と DOM 変更 0、指定の題名・リンク・見出しだけの取得、入力・暗証欄・画像・長文本文・URL query/fragment の混入 0、タブ移動時の拒否、Noah ホストでの通信 0 を確認。権限は `activeTab`・`scripting`・`sidePanel`・`storage` の4件のみ、320/390/400/480/1280 pxで横はみ出し・44 px未満・外部通信 0。旧 head `cd75a72db` の verify `48797415339` は O 未変更の `tests/noah-continuous-work.test.mjs:924` が `device-0` 固定を仮定して 409 と 200 の競争になった1件のみ失敗。試験の削除・変更はなく、対象だけのローカル再試験は36/36。旧 head の再実行は最終 head の自動検査で置き換えられ、verify `48802111276`、SPIDER secrets `48802111229`、CodeQL `48802111163`、repair `48802114781`、release signing `48802111474` は全て成功。ヘッドレスで Side Panel ページを直接操作できず同じページを別タブで確認したため、本人の Chrome、Chrome 114/115、Side Panel の直接操作は未確認 |
| P | iPhone 上の呼び出し | 済み | [#303](https://github.com/iceiceice999/rock/pull/303) · `a991716f8fbb15d3e62a781425f43cdb0333c764`（source head `753086d25021ba574760a3ad80b7759cb97e5a1e` を通常 merge） | Control、アプリ内の押して話す操作、Live Activity、Share Extension と、本人の共有シート操作から既存の受け取り箱ショートカットへの引き継ぎを実装。離した後の非同期結果を次の押下に渡さない。Swift の状態・共有の試験、XcodeGen、署名なしのシミュレーター用アプリのビルドが成功。GitHub の全体 verify `48805080007` は node:test 7,501 件中 7,493 成功・0 失敗・8 skip、Swift 状態/共有の 2 系統、CodeQL、SPIDER（secrets `48805079950`、JS/Python `48805079951`、repair/web measurement `48805079981`）は成功。Mac ローカル verify は環境差と共有 checkout の絶対パス比較で停止したが、最終 exact GitHub 検査は全成功。K/O 統合後の差分に iOS native ファイルは無く、追加 Xcode build は空き容量の制約から行わず、前回の exact build が対象ソースを覆うことを確認。実機、署名、マイク許可画面、ロック中・解除後・他アプリ上の Control、Live Activity の実機表示、Safari 共有、音声割込み、Shortcut の subject/title 実機取得、APNs、App Store/TestFlight、外部通信は未確認・未実施 |
| Q | 探して無い時に作る | 一部 | [#306](https://github.com/iceiceice999/rock/pull/306) · `099561858daf3646e57920e2d6ff182bf6bc6fd4` | 検索・SNS・受け取り箱からの困りごと・Chrome を端末内の判定につないだ。対象36件、390/1280 px の独立 Chrome 検査、対象44px・はみ出し0・クリック前の対象書き込みと外部通信0を確認。画面試験の読み込みと受け取り箱の仕様書リンクを修正し、最終 head `eada8843` の [verify](https://github.com/iceiceice999/rock/actions/runs/48816451459)、CodeQL、SPIDER は全て成功。Jev の独立した型例題の証跡と本人の実行契約の接続が残るため、即時利用・接続からの自動開始は保留 |
| R | 負の読み取りとつなぎ | 一部 | [#312](https://github.com/iceiceice999/rock/pull/312) · main merge `2c296117118b5e48a77cdcaf06a0aa7152794dac` · source head `42b6a470861fb1c47b317c1958c4ab648c4f3787` · [#250](https://github.com/iceiceice999/rock/pull/250)（計算の部品） | 15 入口、保存、worker、5×19 表、owner scope request を実装。対象試験 66/66、verify `48847154466`、CodeQL、SPIDER secrets/CodeQL/repair/web measurement、public fixtures は全て成功。ただし schedule→Eve build→Jev→offer、実モデル Worker 計測、R2 cell intake は未接続 |
| S | X のいいね係 | 一部 | [#313](https://github.com/iceiceice999/rock/pull/313) · main merge `13852eb07e8783108cd01a51c09795073cd6b1b0` · source head `6412fb734b35a7ff0b245999629fdc610d9b5348` | 公式通知の署名、`like.read` の明示再同意、重複上限、本人の既存下書きへの review-required 引継ぎを実装。0080 は両系列を空 SQLite に再適用。focused S は 36/36、Chrome 390/1280、verify `48849664812` と CodeQL/SPIDER は全て成功。ただし実 X 購読、本来の backfill 信頼時刻（source に無い）、L1 ingest、無料 Work acceptance、モデル runner は未接続。X の月額や通知単価は断定しない。仕様は [task 230](../../codex/tasks/230-noah-x-likes.md) と [noah-x-likes](../services/noah-x-likes.md) |
| T | Eve の専門家の群れ | しなかった | — | 作業票 240。Mac の空き容量が足りない。指定の 0.5B と 1.5B の重みに約 4.1 GB が必要。実測は空き容量確保後に行う |
| U | 冷える道の最初の試し | しなかった | — | 作業票 241。Mac の空き容量が足りない。指定の 3B の重みに約 6.2 GB が必要。実測は空き容量確保後に行う |
| U2 | Eve と端末の接続 | 済み | [#307](https://github.com/iceiceice999/rock/pull/307) · main merge `5a9ee639489de4521002e53c12e02375564bee81` · source head `9e1bcb5e15d7840e0c6cac00995ca6146ca0317e` | 作業票194の A〜D、focused 30、verify `48848193730` と CodeQL/SPIDER/public fixtures は成功。署名付き実機受入と dispatch UI は §D.15 外なので試験対象外。本番 D1・実機・署名・dispatch は未実施 |
| V | 履歴の台帳 | 済み | [#318](https://github.com/iceiceice999/rock/pull/318) | 履歴台帳と本報告を #318 に記録。Q/R/S/Z は一部、T/U は容量保留 |
| Z | 本番適用・公開・受入 | 一部 | [#316](https://github.com/iceiceice999/rock/pull/316) · main merge `89e97e77c9167992d090028f653b4585e9ff45c1` | PR verify `48852182996`、CodeQL/SPIDER、route unit、canonical redirect、入出力試験、公式 HTTP measurement `48851689002` は成功。最新 main の全体ゲートは V の現在更新に記録。D1、Sites 保存/公開、`noah:prod:check`、本番受入は未実施 |

## V の現在更新（2026-12-12）

最新追記：R #312 は source head `42b6a470861fb1c47b317c1958c4ab648c4f3787` を main merge `2c296117118b5e48a77cdcaf06a0aa7152794dac` として反映済み。対象 66/66、verify `48847154466`、CodeQL、SPIDER、public fixtures は全て成功し、Eve build・Jev 合否・scheduler・R2 cell-part intake・typed receipt bridge は未接続の境界として残る。

P #303 と Q #306 は main に反映済みだが、P は実機・署名・Apple の受入が未確認、Q は Jev の独立した型例題と本人の実行契約が未接続であり、実運用の完了とは記録しない。

R2/provider の受入境界は、認証済み owner scope と person hash の request 記録までである。既存 verified `ownerId` を再特定する台帳、検証済み R2 cell-part intake、Noah scheduler hook、provider の実受入、Jev の合否・receipt への typed bridge は確認できていない。個人の本文・端末印・provider の生値をログや報告へ出さず、build・import・外部送信・合成 pass も行っていない。

S #313 と U2 #307 は main に反映済み。S は一部で、公式 X 購読の実受入と L1/Work/model runner の接続が残る。U2 は task 194 の実装範囲を満たすが、署名実機と dispatch UI は §D.15 外である。Z #316 は main merge `89e97e77c9167992d090028f653b4585e9ff45c1`、source `b270c47eb942e4415a610e9d8eda44c68935df53`、tree `100b513bf53339e8dd6e18ea8aba85229f69501d` として反映済みだが、D1・Sites・prod acceptance は未実施。公式 measurement `48851689002` は公開前検査の証拠である。

Z の §9.1 は Q/R/S の一部残件で未成立。§6(3) の production migration ledger と既存定義を閲覧できず、D1・Sites 保存/公開・`noah:prod:check` は未実施。公開前検査と入口 source の確認は一部にとどまり、#316 の merge は本番公開・受入を意味しない。Z 検証対象 main `89e97e77c9167992d090028f653b4585e9ff45c1` の verify `48855037392` は node:test 7,593 件中 7,585 成功・0 失敗・8 skip、CodeQL `48855037543`、SPIDER secrets `48855037344`、repair/measurement `48855037487` はすべて成功した。

その後、別担当の #317 が main `0f0d531717440891c032df6a2e2f5e16711d6011` に入り、この報告枝へ通常 merge した。#317 と 0081 は本報告の 0072〜0080 migration replay、本番適用、公開記録の対象外である。

独立検収として Z 検証対象 main `89e97e77c9167992d090028f653b4585e9ff45c1`（migration tree は replay 済みの `5a9ee639489de4521002e53c12e02375564bee81` と不変）の source/SQLite を確認した。候補時点の 0072〜0077、0078、0079 の重複 checkpoint はこの canonical replay にまとめる。正確な順番は `0072_noah_akira_market` → `0073_eve_model_shelf` → `0074_eve_learning_gate` → `0075_noah_link_page_stats` → `0076_noah_sns` → `0077_noah_inbox` → `0078_noah_market_related_marks` → `0079_noah_sns_provider_controls` → `0080_noah_x_likes`。両系列を各 2 回適用し、9 migration の blob SHA、既存定義、再適用結果が完全一致した。追加定義数は `55・6・4・1・11・6・3・2・5`、両 journal は 0079 idx59 → 0080 idx60（`when` `4102444800053`）。source status は 6 境界合計 319 表（うち Web D1 242 表）、Web migrations 61、latest 0080、6 境界の production readback 0。本番 D1 へ適用した証拠ではない。

以下の段落はマージ前の初回 checkpoint であり、R の現在状態は上の追記を正本とする。

初回 checkpoint では A〜Q の main/PR/試験、R の最新 main 取り込み、S/U2 の未完了、T/U の容量保留、Z の公開 v393 preflight を記録した。その時点の R は対象 66/66、前 head の verify `48842043261` 成功、文書追記後の verify `48847154466` 実行中だった。報告枝の main 反映前という当時の状態は履歴として残し、現在状態は上の最新追記と行表を参照する。

## 共通の基準

- 実装の反映は、専用ブランチ、PR、検査、マージの順。既存の共有チェックアウトは元のブランチのまま使用。
- 着手時の最新 migration は `0075_noah_link_page_stats.sql`。#289 のマージで `0076_noah_sns.sql` が入った。次の番号は各 PR の直前に最新 main を再確認して割り当てる。
- 担当が併走していたブランチは、作業票 272 §3.2 に沿って最終更新時刻を確認してから扱った。
- 着手時の main `3005d43f5` のローカル `npm run verify` は、型検査と lint を通過した後にテストで停止。7,332 件中 7,292 成功、34 失敗、6 スキップ。引き継ぎの一覧に無かった配布パックの子試験 2 件は、macOS の Python 3.13 以上が必要な試験で発生した。Homebrew の Python 3.14 を先に選ぶ PATH で配布パックを回し直し、6 件すべてが成功した。
- Mac の空きは事前確認時点で 3.1 GiB。T・U の重みのサイズは Hugging Face CLI の `--dry-run` で測った。学習やモデル変換に必要な領域は別途必要。
- Mac の空きは作業中に 138 MiB まで減り、CSS ファイルの編集が一度失敗した。この作業で作った Vite キャッシュを片付け、空き約 1 GiB の状態で当該ファイルを更新し、表示を再検証した。
- [#297 の当初 SPIDER 検査](https://github.com/iceiceice999/rock/actions/runs/48753341951/job/149874388558) の 94 件は、3 本の Akira 試験にあった。メタデータにある 25 コミットはいずれも当時の main `a52c2bf3fe45a656542b2034329fe43cce0e122c` の祖先だった。既知の試験用検出に限定した [#300](https://github.com/iceiceice999/rock/pull/300) は通常の検査を通過して main に反映された。マージコミットは `cc88d8221adf2b90237b538c554739f27dd514fc`。
- [E の当初 SPIDER](https://github.com/iceiceice999/rock/actions/runs/48758266428) と [G の当初 SPIDER](https://github.com/iceiceice999/rock/actions/runs/48756672834) の検出を、#297 と同じ設定のメタデータで照合した。コミット、ファイル、行、規則の 94 件が完全一致し、対象 25 コミットは現在の main にも含まれる。E・G による追加は 0 件。

初回の U2 の verify で、Akira の並行承認試験が公開の役名を競合相手の合成 ID と誤認した。[#310](https://github.com/iceiceice999/rock/pull/310) で両者を分け、どちらが勝っても公開応答にアカウント ID が出ないことを確かめた。対象 21 件と CI の全検査が通過し、`069f34dd7793fd52d5b4994ef66932d10101ecb1` にマージした。固定版 Gitleaks で差分の追加検出は 0 件だった。

## 反映の順序

1. #300 を通常の検査後に反映。次に #297、#299 を順に反映する。SPIDER は main の祖先にある既知の試験用検出だけを既存と扱い、各 PR で新規増加がない根拠を明記する。
2. B の #293、#298 を仕上げて反映し、E の #301、G の #296 を順に反映する。E・G は対象ビルドを起動し、本番モードの応答を実測したファイルを用いる。G は E が入った main と組み合わせて再測定する。
3. L・K・O・P・Q を仕上げて反映し、次に H・I・J・R・S・U2 を進める。T・U は容量が足りる環境で後日実測する。モデルの変更は行っていない。
4. V の履歴を更新し、全行の受入後に作業票 §9 の D1、Sites、`noah:prod:check` を実施する。報告書はその結果を含めて PR で main に入れる。

## 作り方の判断

- P は「押している間だけ録音」を優先する。Apple の Control ボタンは `AppIntent` を実行し、指を離したことをアプリへ通知する公開 API は確認できなかった。Control から `OpenIntent` でアプリを開き、アプリ内の押下・離す操作で録音する方針。離す、画面離脱、音声割込みで停止する処理を実装した。実機での受入が残る。[ControlWidgetButton](https://developer.apple.com/documentation/widgetkit/controlwidgetbutton)・[AudioRecordingIntent](https://developer.apple.com/documentation/appintents/audiorecordingintent)・[OpenIntent](https://developer.apple.com/documentation/appintents/openintent)
- K は、同じ本人・決済会社の検証済み payment mark を純粋比較に使い、ledger 行にはその時点の印を不変に snapshot する方針にした。既存の `noah_runner_devices.credential_sha256` は owner ごとの接続認証値で、`rockstar_a2a_broker_devices` / `esim_device_gateway_keys` にも本人の境界をまたぐ物理端末の権威を確認できなかったため、「同じ端末」とは記録せず未知とした。合成 `deviceIds` の純粋比較試験は残した。

## 本番の記録

作業票 272 §9 の本番 D1 適用、main の Sites 保存・公開、`noah:prod:check` は未実施。Sites の認証済みのソースの開き直しで、公開中の v393 のコミット `52ca9b1c5bf533e5cf78f080f3e255bb7e72733a` を取得した。GitHub main の祖先 [`264695ffc5baaf47990a65baaace03ab5762356f`](https://github.com/iceiceice999/rock/commit/264695ffc5baaf47990a65baaace03ab5762356f) と tree `00d4ff7f5ae8f10b31b11c111b942914bc994e7a` が一致した。公開版のソースの `drizzle-main` の最後は `0071_noah_teikibin_consents.sql`。本番 D1 の適用台帳と現在の表定義は別に確認する。

読み取りの事前確認では、Sites は `https://avoado.si` の owner で接続でき、DB overview のテーブル一覧を 50 件取得し omission=0 だった。ただしこの overview は SQL 定義・migration journal/台帳の網羅的な証拠ではない。Sites の接続で SQL 定義と移行台帳を読む手段は未確認。Mac の `wrangler whoami` に認証済みセッションはなく、認証済み Wrangler は使っていない。匿名の v393 読み取り preflight は `/noah` が 200、`/noah/inbox`・`/noah/clips`・`/noah/sns`・`/noah/engineering/table` が 404 だった（公開後の受入ではなく、読み取りだけの確認）。手順 Z では、適用前後の定義を照合できる実行経路を確認する。

過去の個別 checkpoint（0072〜0077、0078、0079）は、当時の担当・追加定義数を示す履歴として必要な範囲だけ残し、現在の判定は上記の 0072〜0080 canonical replay を使う。

## 本人に渡す物（作業票 272 §7）

- Meta、X の開発者登録と利用料、Google の同意画面、Slack、TikTok、メール受信ドメインと DNS の申込・設定は [SNS 接続の手順](../noah/sns-setup.md)。Chrome ウェブストアは [作業票 270](../../codex/tasks/270-noah-in-place-chrome.md)、Apple Developer・署名・App Store は [作業票 271](../../codex/tasks/271-noah-in-place-iphone.md)。
- 国会図書館サーチ・CiNii・J-STAGE・e-Stat の申請は [作業票 261](../../codex/tasks/261-noah-deep-bridge-next.md)、Stripe Identity は [Agent 市場の設計](../noah/agent-market.md)。
- Stripe の試験用の鍵、Stripe 実環境の一周、`NOAH_AKIRA`。専門家への照会は [法律・税務の質問](../noah/legal-questions.md) の Q35・Q47・Q48・Q51〜Q56。
- 初めての 5 人のうち 4 人が 3 分以内に成果を得るかの受入と、Instagram アプリ内の表示確認。
- 今回は試験を削除していない。本番 D1 migration、Sites 保存・公開、`noah:prod:check`、実課金、外部送信は行っていない。未適用の migration と、範囲外なので止めた本番操作は [作業票 272](../../codex/tasks/272-codex-all-remaining-20261211.md) §7–§9 と本報告の「本番の記録」に残している。
