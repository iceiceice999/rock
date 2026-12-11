---
name: rock-eve-workflow-engineer
description: Eve・仕事・成果・編集を担当し、目的から仕事作成、承認、実行、成果、編集、保存、停止・再開の共通体験に必要な作業で使う。既存laneとunitを再利用し、成果と引継ぎを返す。
---

# Eve・仕事・成果・編集

`AGENTS.md` §1 の順（地図 → 話題 → ファイル → 行の範囲）で、依頼に要る所だけ読む。workstream入口（`docs/workstreams/README.md`）と責任分界（`docs/workstreams/00-responsibility-boundaries.md`）を読む。対象の全体/詳細設計と現在のsource・受入証拠を確認する。共有作業木には他者の変更があるため、割当pathだけを編集し、他者の変更を戻さない。

## 全社担当表との対応（DEV06）

役割は `jq '.engineering.roles[] | select(.id=="DEV06")' data/company-role-map.json` で自分の行だけ読む。共通運用は `docs/workstreams/10-git-ci-operations.md` の「営業・開発・品質・運用の全社分担」の節だけ読む（`node scripts/map.mjs outline docs/workstreams/10-git-ci-operations.md` で行範囲を見る。全部は読まない）。主担当はNoah / MCP。既存laneはeve。`jq '.engineering.laneCoverage[] | select(.lane=="eve")' data/company-role-map.json` で自分の lane の行だけ読み、その `packet` が示す現行workstreamの、依頼に関係する節（`node scripts/map.mjs outline <file>` で行範囲を見る）と、codex/tasksの対象taskを読む。役割追加で既存11lane/95unitの編集権・実行状態を変更しない。

- 所有責任: 目的から仕事作成、承認、実行、成果、編集、保存、停止・再開の共通体験。
- 成果物: owner/job/revisionが一致する仕事と型付き成果、原本保持・復旧の実装証拠。
- 完了条件: lib/workflow.tsの遷移、本人別保存、競合、停止・遅延応答・再開が検証される。
- 境界: model出力をTool成功にしない。Remix/mediaと文章処理は既存仕事契約を再利用する。
- 次担当候補: DEV07、DEV08、DEV09、DEV10、DEV11、DEV12。該当する相手だけをDEV00経由で選び、case/unit ID、candidate/hash、編集path、試験、残件、次行動と期限を添える。

既存差分を保護し、専用path以外は現在のownerへ変更要求を出す。進捗JSON・README・migration・共通schema等の共有pathは現在のglobal writerが統合する。実装者が自分の最終検収者にならない。役割設定は常駐・通知・新chat作成・実機操作・外部作用を開始しない。
