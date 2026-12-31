# Eve / OpenCode 再開記録 — 2026-12-30

Windows の共有作業ツリーと OpenCode の保存状態を照合した。ここにある差分は途中の実験の保管用。製品コードへの適用やマージは行っていない。元の作業ツリーの基準は `b1c1c55479f30cded6916912fe84598d99218802`。

| 作業 | GitHub にある成果と再開位置 |
| --- | --- |
| 01 拒否された工程の扱い | [既存の中断記録](../../../../docs/evidence/eve-opencode-stop-20261229/README.md) と [PR #573](https://github.com/iceiceice999/rock/pull/573)。最後に観測した編集は 12/29 14:18 UTC、その後中断。拒否、通信失敗、未送信の区別と、独立工程を続けて依存工程を保留する挙動が受入条件。`refusal-verify-experiment.patch` は短い verify と full verify に分けた実験。通常の検査を減らす変更なので、受入の根拠にしない。`eve-engine-router-edge.test.mjs.snapshot` は関連するローカルの分類用テスト草稿。帰属と実行結果は未確認。再開時は classifyStall の分類と、分類後のワークフロー継続を別々に確認する。 |
| 03 端末内モデルで Agent を実行 | [PR #571](https://github.com/iceiceice999/rock/pull/571) に PowerShell 上でテストがチェックポイントを無期限に待つ問題の修正。最新の OpenCode 編集イベントは 12/29 15:34 UTC。`on-device-mcp-experiment.patch` は共有ツリーに残っていた追加の MCP ページ送り診断。カーソル処理の変更とデバッグ出力を含む。出力がリクエストや接続結果を記録し得るため、共有環境に適用しない。この差分や #571 は端末内モデルによる Agent 実行の証明ではない。再開時は #571 の差分と診断差分を見比べ、元の受入で必要な端末、モデルID、生成したAgent、実行ID、出力を記録する。 |
| 精読と応用 | [PR #573](https://github.com/iceiceice999/rock/pull/573) の既存記録と、下記の Eve-865 の正本を使う。最後の shell は 12/29 14:57 UTC にエラー、その後中断。旧セッションは中断位置の確認に使う。続きは新規セッションまたは下記の PowerShell から再開する。B0001-p020 と p025 は公開サンプルの指定箇所に限り、用途案とレビューがローカルに保存済み。書籍全体の精読、モデル学習、製品への実装は未確認。Windows の学習開始判定は [PR #574](https://github.com/iceiceice999/rock/pull/574) の fail-fast 修正があり、対象 head の verify は前回確認時に失敗。 |
| 02 比較評価 | 追加で照合した会話は 12/29 13:33 UTC の shell 呼び出しを最後に実測の証拠なし。`item02-comparison-prep.md` に比較手順を保存。B/C/D のモデルIDと比較対象となる実行面が決まってから始める。 |

## PowerShell

- 精読用の正本は `%USERPROFILE%\Documents\ChatGPT\eve\Eve-865\resume.md`。まず `source-audit/progress.json`、`source-audit/books/B0001.json`、`deep-reading/verified-sources.json`、`deep-reading/units/B0001-p020/review.json` と `B0001-p025/review.json` を照合する。
- `Start-EveReading.ps1.snapshot` は現在の実ファイルの控え。#573 の版に対し、最後に `Test-EveProgress.mjs` と `Summarize-EveProgress.mjs` を実行するよう追加した。両スクリプトは既存のGitHub保存と一致。起動スクリプトを復元する場合は Eve-865 のルートに元の名前で置き、同じディレクトリの依存スクリプトと資料台帳を使う。
- 起動前確認では、PowerShell で `& "$env:USERPROFILE\Documents\ChatGPT\eve\Eve-865\Start-EveReading.ps1" -CheckOnly` を実行する。再開する際は `-CheckOnly` を外す。台帳の再調査だけなら `-AuditOnly`。工程別ログは `deep-reading/launcher` に出る。Windows PowerShell 5 では `&&` と `||` の代わりに単独コマンドと終了コード確認を使う。
- 現時点の集計は `source-audit-progress.json`。全865件のリンクを確認、3冊の公開サンプル4箇所を判読、全巻確認0件。読み取り権限待ちの場合は対象とコマンドを確認し、その要求だけを処理する。
- `powershell-state-read-diagnostics.patch` は Windows で POSIX の `O_NOFOLLOW` / `O_NONBLOCK` が使えない場合を調べた途中の差分。ファイルパスを出力する診断を含み、対応済みの実装として扱わない。ブラウザ試験の不要な import の削除は main に同内容があり、変換用 `data/scripts/convert-eve.ps1` は既存の中断記録に同一内容がある。
- OpenCode の圧縮設定、Windows launcher の正確な変更と保存先は [PR #572](https://github.com/iceiceice999/rock/pull/572)。PowerShell の `[555;60…` は、対象会話の保存状態と PowerShell 履歴からは発生元を特定できていない。28894 の認証済み PTY 一覧も確認時は空だった。次回は該当タブの時刻と起動コマンドを確認し、表示が残るなら短い再現例を記録する。

## 保存内容の扱い

`.patch` は元の基準コミットに対する診断差分。確認は別の worktree で `git apply --check <patch>` を使う。実装の再開では現在の main と既存 PR を基準にし、診断差分の必要な箇所だけ取り出す。認証情報、生の追加会話、保護された書籍本文、帰属を確認できない別作業はここに追加していない。保存時点で新規の製品試験は実行していない。
