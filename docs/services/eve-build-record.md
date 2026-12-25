# Eve — 精度の記録（4 つの数と、Eve の穴）

- 本人が言う一言: 「エージェントを作るプラットフォームを持ってるんでしょ？使えるような精度じゃないとみんな使ってくれない。確かに。じゃあイブもどんどん使った方がいいね。そうしよう。」（2026-12-14 03:52 の音声メモ）
- 設計の正本: [Dove と登録エージェント](../noah/dove-and-registration-20261214.md) の 8 章。作業票: `codex/tasks/295-eve-build-record.md`。決まりは [エージェントエンジニアリングのルール](agent-engineering-rules.md) の 17 章「会社は、まず Eve で作る」。
- Goal（Eveが作る）: 目的＝Eve で自分用 Agent を作った時の出来事を、中身なしで数え、Eve の精度を毎週 4 つの数で出す / 入力＝ビルドの始まり・出来た・失敗・最初の成果の出来事、運営が書く「Eve の穴」 / 期待成果＝最近 8 週 × 4 つの数の表 / 予算上限＝表に 1 出来事 1 行。読むのは最近 8 週だけ / 要る権限＝運営（審査者）だけが読み書きする
- Eveがつなぐもの: `lib/noah-personal-agents.ts` の `createNoahPersonalAgentsApi`（新しい設計のビルドの前後と失敗）、`lib/noah-cloud-api.ts` の、仕事が終わった時に 1 回だけ呼ぶ口（最初の成果）、表 `eve_build_events`（`drizzle/0097_eve_build_events.sql`）、運営の口 `/api/eve/build-record`、運営の画面 `/noah/review/stats/internal`
- AMCの工程:
  1. 始めた（担当: Eve）— 合格条件: 新しい設計のビルドの前に 1 行（`started`）。保存済みの設計を開き直した時は書かない。
  2. 出来た・失敗した（担当: Eve）— 合格条件: 保存できたら `built`（理由 `measured`・`named`・`device`・`mcp`）。失敗したら `failed`（理由 `busy`・`no_model`・`quota`・`bad_result`・`unavailable`・`save`）。
  3. 最初の成果（担当: Work）— 合格条件: その Agent の仕事が、成果つきで初めて終わった時に 1 行（`first_result`）。記録を始める前に作った Agent には書かない。
  4. 穴（担当: 運営）— 合格条件: 理由（`no_hand`・`no_tool`・`example_fail`・`too_long`・`other`）と 1 行（200 文字まで。メール・電話番号・URL は拒む）。
  5. 数える（担当: Jev）— 合格条件: `eveBuildWeekly`（純粋な関数）が同じ入力で同じ数を返す。分母が 0 の割合は出さない（「まだ無い」）。
- Jevの合格条件: 設定が閉じている時に書いた行・出した HTML 0。記録が失敗した時に失敗したビルド・仕事 0。表に入った設計の文・入力・成果・名前・メール 0。同じ設計の `started`・`built`・`first_result` の 2 行目 0。保存済みの設計を開き直した時に足された行 0。分母が 0 の時に出した割合 0。運営ではない人が読めた・書けた回数 0。
- 出力先: 運営の画面（`/noah/review/stats/internal`）の「Eve の精度（最近 8 週）」の表と「Eve の穴を記録する」。`GET /api/eve/build-record`（JSON）。
- Wallet: 何も変えない。お金は動かない。
- hardware profile 依存: なし（Web）。
- 失敗時: 記録は投げない。表が無い（移行の前）・D1 が止まった・遅い時も、ビルドと仕事は今のまま進む。応答は待たない（Workers の `waitUntil`）。運営の口は、表が無い時に「準備中」を返す。
- 記録: 1 行に、本人の digest（ID の SHA-256。名前・メールではない）・設計の ID・種類・モデルの名前（モデルの名前の形の時だけ）・理由の印・手の数（設計の `hands` の長さ。作業票 293 の前は 0）・運営の 1 行（`gap` だけ）・時刻。

## 4 つの数の決め方

週は月曜 0 時（UTC）から 7 日。新しい週が先。

| 数 | 分子 | 分母 |
| --- | --- | --- |
| 一発で通った割合 | `failed` を挟まずに `built`（`measured`）になった設計 | その週に `started` の設計。本人がモデルを選んだ・端末・MCP で出来た設計は、Eve が選んだビルドではないので入れない |
| 最初の成果までの時間 | `started` から `first_result` までの分の、まん中の値 | その週に `started` で、`first_result` がある設計。無い設計の数は別に出す |
| 7 日後も使われている割合 | 出来てから 7 日目より後に、仕事（`work_jobs`）が 1 回以上ある設計 | その週に `built` で、今が出来てから 7 日以上後の設計 |
| 作れなかった数 | その週に最後の `failed` があり、一度も `built` にならなかった設計 ＋ その週の `gap` | — （理由の上位 3 つを並べる） |

## 設定

- `EVE_BUILD_RECORD`: `on` で開く。それ以外は閉。閉の間は、書く口が無く、運営の口は 404、画面には何も出さない。開けるのは本人（AGENTS.md §6）。
- 開ける前に、移行 `0097_eve_build_events` を本番 D1 に当てる（足すだけ。AGENTS.md §6 の手順）。
- `EVE_BUILD_RESULTS`: 成績の台帳（表 `eve_build_results`）と名義の台帳（`noah_akira_titles`）をつなぐ設定。`on` で開く。それ以外は閉。自分用 Agent の仕事が成果つきで終わり、Jev が機械で判定できた最初の 1 回だけ、成績 1 行と名義 1 行を同じ `agent_ref` で足す。開ける前に、移行 `0109_eve_build_results` を当てる。
  - **開ける前の注意（R-company-role-08）**: `EVE_BUILD_RESULTS` を開けると、名義の台帳（`noah_akira_titles`）に行が足される。この表は、後から直す事も消す事もできない。開ける前に、`NOAH_AKIRA` の今の値を確かめ、試しの環境で 1 回流した結果を本人が見る。

## 守る事

- ビルドの選び方・モデルの棚・例題の決まりは変えない。数えるだけ。
- 利用者の画面は変えない。
