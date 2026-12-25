# 分担の試運転（2026-12-25）

人が見ていないチャット（定期実行）が、枝を push できるかと、準備と検査の時間を確かめた記録。機能は作っていない。

| 手順 | 結果 | 秒 | 一言 |
| --- | --- | --- | --- |
| 1 環境 | できた | 0 | 開始 13:17:31 JST。nproc 2、メモリ 8023MB（空き 7433MB、swap なし）、node v22.24.0 |
| 2 add_repo と clone | できなかった | - | 道具 `mcp__claude-code-remote__add_repo` は、ToolSearch で 2 回探しても見つからなかった（"No matching deferred tools found"）。チャットの開始時に `/home/claude/rock` へ clone 済み（浅い clone、.git は 365MB）だったので、そこを使った。clone の秒は測れない。代わりに `git fetch origin main` は 0.4 秒 |
| 3 枝を作る | できた | 0 | `origin/main`（c227efe7）から `claude/w-pilot-20261225` を作った |
| 4 1 回目の push | できた | 2 | `git push -u origin claude/w-pilot-20261225` が通った（1.8 秒）。add_repo が無くても、開始時の clone から push できる |
| 5 npm ci と生成 | できた | 27 | `npm ci --ignore-scripts` は 27 秒で終わりの値 0。`node scripts/generate-private-modules.mjs` は 1 秒未満で終わりの値 0（出力 "private content: unlocked"） |
| 6 tsc | できなかった（エラーあり） | 70 | 終わりの値 2、エラー 5 件。5 件とも `components/noah-locale.tsx` の TS2307（`@/lib/generated/noah-locale-{en,zh-CN,ko,es,ar}.json` が無い）。`lib/generated/` には `private-content.ts` だけがあった。この JSON を作る手順は、この試運転の手順に入っていない |
| 7 年表の試験 | できた | 1 | 13 件のうち合格 13、不合格 0 |
| 8 lint:product | できなかった | 157 / 41 | 1 回目（157 秒）: メモリ不足で tsgolint が SIGKILL された（"Error running tsgolint"）。やり直し（41 秒）: 最後まで動き、終わりの値 1。エラー 5 件は手順 6 と同じ TS2307、警告 0 件 |
| 9 opus のサブエージェント | できた | 2 | モデル opus を指定して 1 つ起動し、「OK」が返った |
| 10 モデルと道具 | できた | 0 | 設定されているモデルは `claude-fable-5-2`（実際に応答するモデルは変わる事がある）。名前に `conversation_search` を含む道具: 見えない。Google Drive の道具: 見える（`mcp__Google_Drive__*`）。`mcp__claude-code-remote__send_later`: 見える |
| 11 2 回目の push | （この commit。結果はチャットの報告に書く） | - | 開始からここまで約 357 秒 |

全体: 完了 13:23 JST
