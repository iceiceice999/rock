# 作業票 272 の進捗と検証記録

[作業票 272](../../codex/tasks/272-codex-all-remaining-20261211.md) §4 に沿った進捗。着手時に取得した `origin/main` は [`3005d43f52a940ee298def77b87aa28de94463ab`](https://github.com/iceiceice999/rock/commit/3005d43f52a940ee298def77b87aa28de94463ab)。

関連する記録は [avokado プロジェクト](https://app.notion.com/p/3f8237ac1870809793bdc6eab424c87d)、[参照元と設計正本](https://app.notion.com/p/402237ac187081a99408c008cbd143e1)、[関連する Noah の本番作業](https://app.notion.com/p/41f237ac187081e098cac7b8a17e24f7)、[12 月 11 日の日報](https://app.notion.com/p/432237ac187081c197ace6db1863f626)。作業票 272 に対応する単独の Notion ページは見つからなかった。

## 各行の状態

| 行 | 作業 | 状態 | PR・main のコミット | 試験・次の作業 |
| --- | --- | --- | --- | --- |
| A | 本番 D1 適用ルール | 済み（ほかの会話） | [#267](https://github.com/iceiceice999/rock/pull/267) · `92318fdc7` | main の履歴と `AGENTS.md` §6 を照合。PR の試験結果を確認中 |
| B | リポジトリ整理 | 一部 | [#293](https://github.com/iceiceice999/rock/pull/293) | 作業 1 の文書と Git 手順の PR を提出。Bot 名は作業票 272 §5 に合わせて変更しない。作業 2 の Agent 詳細は別 PR で確認 |
| C | Noah 改善 1 | 済み（ほかの会話） | [#288](https://github.com/iceiceice999/rock/pull/288) · `565f7cc77` | main の履歴を照合。PR の試験結果を確認中 |
| D | Noah 改善 2 | 済み（ほかの会話） | [#290](https://github.com/iceiceice999/rock/pull/290) · `0ea35e2ad` | 作業中に main に反映済み。手順 §3.2 に従って既存 PR を保全 |
| E | Noah 改善 3 | 作業中 | — | D が main に入ったため着手。作業票 252 と検索用データ、公式の説明を照合 |
| F | SNS 本体 | 済み（ほかの会話） | [#289](https://github.com/iceiceice999/rock/pull/289) · `de6f86140` | 作業中に main へ反映済み。採番は `0076_noah_sns.sql` |
| G | 受け取り箱 | 一部 | [#296](https://github.com/iceiceice999/rock/pull/296) | 作業票 234 のチェックポイントを提出。最新 main との統合、0077 と検証を確認する |
| H | Slack・LINE・メール | 待機 | — | 作業票 235 |
| I | X・Threads・YouTube・TikTok | 待機 | — | 作業票 236 |
| J | Instagram トークン更新 | 待機 | — | SNS 履歴 §4 の 2 |
| K | Agent 市場と関係者の照合 | 待機 | — | 作業票 272 §6.1 と市場引き継ぎの手順 8・9 |
| L | 今日の分 | 待機 | — | 作業票 262 |
| M | 奥の入口の小修正 | 一部 | [#297](https://github.com/iceiceice999/rock/pull/297) · `86c37aaa4` | 申請不要の 6 件を実装。最新 main 取り込み後の対象 92 件が成功。Chrome の 390 px・1280 px で開閉と操作領域を確認。ローカル全体試験は集計前に終了し、PR の自動検査を待つ |
| N | 作業の 1 コマ | 一部 | [`d81ab22bf`](https://github.com/iceiceice999/rock/commit/d81ab22bf) | 完成・進行中のコマを実装しブランチへ push。対象 25 件成功、型・対象 lint・地図を確認。Chrome の 390 px・1280 px で横はみ出し・見切れ 0、完了時 1 列・2 列。動きを減らす設定の実機確認と全体検査が残る |
| O | Chrome 上の呼び出し | 待機 | — | 作業票 270 |
| P | iPhone 上の呼び出し | 待機 | — | 作業票 271 |
| Q | 探して無い時に作る | 一部 | [`cd930b056`](https://github.com/iceiceice999/rock/commit/cd930b056) | 作業票 273 と一覧の行を作成し、ブランチに push。地図の検査は終了コード 0。次に検索の実装と試験 |
| R | 負の読み取りとつなぎ | 待機 | [#250](https://github.com/iceiceice999/rock/pull/250) · `75dc829f7`（計算の部品） | 作業票 176 の §1–8 と 177 のつなぎを照合し、残りを実装 |
| S | X のいいね係 | 待機 | — | 作業票 230 |
| T | Eve の専門家の群れ | 準備確認 | — | 作業票 240。正本指定の 0.5B と 1.5B はキャッシュになく、重みだけで約 4.1 GB。Mac の空き容量を確保できる環境で実測する |
| U | 冷える道の最初の試し | 準備確認 | — | 作業票 241。比較に指定の 3B はキャッシュになく、重みだけで約 6.2 GB。小さい別モデルへは置き換えず、同じ基準で実測できる環境を確保する |
| U2 | Eve と端末の接続 | 待機 | — | 作業票 194 |
| V | 履歴の台帳 | 一部 | [#295](https://github.com/iceiceice999/rock/pull/295) · `a52c2bf3f`（ほかの会話） | 履歴の台帳 §8 へ初期マージの記録を追加済み。残りは各行の状態と合わせて更新 |
| Z | 本番適用・公開・受入 | 待機 | — | 作業票 272 §9 の順で実施 |

## 共通の基準

- 実装の反映は、専用ブランチ、PR、検査、マージの順。既存の共有チェックアウトは元のブランチのまま使用。
- 着手時の最新 migration は `0075_noah_link_page_stats.sql`。#289 のマージで `0076_noah_sns.sql` が入った。次の番号は各 PR の直前に最新 main を再確認して割り当てる。
- 上表の待機行は試験未実施。併走中のブランチと PR は、作業票 272 §3.2 の更新時刻を確認してから扱う。
- 着手時の main `3005d43f5` のローカル `npm run verify` は、型検査と lint を通過した後にテストで停止。7,332 件中 7,292 成功、34 失敗、6 スキップ。引き継ぎの一覧に無かった配布パックの子試験 2 件は、macOS の Python 3.13 以上が必要な試験で発生した。Homebrew の Python 3.14 を先に選ぶ PATH で配布パックを回し直し、6 件すべてが成功した。
- Mac の空きは事前確認時点で 3.1 GiB。T・U の重みのサイズは Hugging Face CLI の `--dry-run` で測った。学習やモデル変換に必要な領域は別途必要。
- Mac の空きは作業中に 138 MiB まで減り、CSS ファイルの編集が一度失敗した。この作業で作った Vite キャッシュを片付け、空き約 1 GiB の状態で当該ファイルを更新し、表示を再検証した。

## 本番の記録

今回の本番 D1 適用、Sites 公開、`noah:prod:check` はいずれも未実施。

## 本人側に残る確認

- 外部サービスへの申込・契約・審査と公開用のアカウント設定。対象と手順の対応は [作業票 272 §7](../../codex/tasks/272-codex-all-remaining-20261211.md#7-本人に渡す物codex-がしない事報告の文書の最後にこの形で並べる)。
- Stripe の試験用の鍵、Stripe 実環境の一周、`NOAH_AKIRA`。専門家への照会は [法律・税務の質問](../noah/legal-questions.md) の Q35・Q47・Q48・Q51〜Q56。
- 初めて使う人での受入と Instagram アプリ内の表示確認。
