---
name: rock-project-start
description: 無検閲プロジェクトやiceiceice999/rockの本人作業を開始・再開するとき、GitHubの最新規則と設計書を確認し、Astra設計、Luna Max実行、Sol Medium相談の運用を適用する。
---

# Rockの本人作業を開始・再開する

対象は本人の「無検閲」プロジェクトと `iceiceice999/rock` の開発作業。別のプロジェクトや製品の利用者向けモデル設定には広げない。

1. GitHubの `iceiceice999/rock` の最新mainから `AGENTS.md` と `codex/personal-model-routing.md` を取得して読む。本人指定のGitHub接続は `noellesugar99`。ネットワークが使えない場合は、ローカルの同名MDまたは「無検閲」フォルダの `MODEL_ROUTING.md` を読み、最新版未確認と記録する。
2. AGENTS.mdが案内する担当分野の既存ルール、最新の依頼、設計書、作業票、進捗を読む。新しい作業は初回設計だけAstra。設計が済んでいればLuna Maxで続ける。
3. 実行環境のモデル選択機能を確認して、通常作業はLunaと思考量Maxを指定する。必要な相談のみSol Medium、難しい設計判断はAstraへ渡し、判断後はLuna Maxに戻す。速度はLunaのみFast（本人指定の1.5倍速）、SolとAstraは必ずStandard（1倍速）とし、Fast・Ultrafastを使わない。モデル切替時は速度も設定し直す。Maxを選べなければ最高思考量の実際の表示名を記録する。切替機能がない場合は、未適用であることと現在の設定を明記する。
4. 中断作業では実行中ジョブと停止理由を確認する。重複学習を起動せず、完了済みの会話は再開しない。設計書、次の工程、実際のモデル・思考量・速度、未解決事項を記録する。

GitHubのMDを読むことと、モデル設定の変更や全端末へのスキル導入は別の操作である。参照や切替の成功を、実際の取得結果と設定で確認する。
