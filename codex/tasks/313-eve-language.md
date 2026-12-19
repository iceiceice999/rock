# 313　AgentエンジニアリングのためのEve言語

2026-12-19。[言語の仕様と再現手順](../../docs/services/eve-language.md)。本人は目標を伝える。Eve がAgentと分担を設計し、AMCが担当ごとの成果を照合して次に渡す。

## Eve 2

- 言語本体は `24bea53ded5`。スキームを定義して目標別に子Agentを作り、確認した成果を受け渡す。自動設計・工程別モデル選択・AMC接続は `53bbb6ebf15`。入力は端末内のテキスト。Web画面の変更や常駐プロセスの導入はない。
- [架空のマイコン例](../../examples/eve-agent-engineering/team.eve)は端末内Qwen 2.5で目標から生成した。AMCの模擬試験で未確認の測定結果を拒否し、担当別の試行数は1・2・1・1。独立検証で差し戻し後を含む5地点から再開できた。機械検査は引用・必須語・入力全文の保持など。文章の正しさや現物の性能は本人の確認に残る。
- 端末内のQwen 2.5を明示指定した例は本人確認待ちまで到達。Qwen 3の文章生成は試験で出力上限に達した。比較台帳に測定値がないときは設計・提案に小型版を優先する。Huihuiは準備済みの同意がないため模擬試験のみ。取得や同意の変更は行っていない。
- `node --experimental-strip-types --test tests/eve-language*.test.mjs` は配布物でも28件合格。型検査、lint、map、timeline、design、missionの各検査に合格。年表には今回の対象外の既存5行に未登録の通知がある。
- `node --experimental-strip-types --test tests/eve-*.test.mjs tests/amc-goal-*.test.mjs tests/amc-backward-plan.test.mjs` は948件合格後、選択順変更後の再実行時に端末時刻が大幅に進み、946件が合格、ブラウザ関連2件が時間切れ。
- 初版での `npm run verify` はテスト8206件合格、6件スキップ、1件失敗。電池動作時に参加を拒否する既存の `tests/noah-compute-pool-runner.test.mjs` が原因。後続のビルド、APIなどの検査は別に実行して合格。全体検査の完全合格は未確認。

## Eve 1

- [宿題係](../../examples/eve-agent-engineering/meeting.eve)は、作業と人の対応が入れ替わった例を拒否する。失敗した一括係を再試行せず、試行枠4のうち残り3で担当係と日程係を選ぶ。
- 必須の矛盾は試行前に停止。任意の矛盾は資料の行番号と null を返す。登録・公開・外部送信・課金・Jevの合格は行わない。
- 試験は `node --experimental-strip-types --test tests/eve-language.test.mjs`。関連する設計と年表は `npm run design:check`、`npm run map:check`、`npm run timeline:check`。
