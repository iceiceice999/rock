# 295 — Eve の精度の表と、「会社は、まず Eve で作る」決まり

- 作る人: Opus。見張る人: Sonnet。設計: Claude Fable（2026-12-14）。
- 設計の正本: [Dove と登録エージェント](../../docs/noah/dove-and-registration-20261214.md) の 8 章。
- 本人の言葉（2026-12-14 03:52 の音声メモ）:「エージェントを作るプラットフォームを持ってるんでしょ？使えるような精度じゃないとみんな使ってくれない。確かに。じゃあイブもどんどん使った方がいいね。そうしよう。」
- 設定: `EVE_BUILD_RECORD`（`on` で開く）。**閉じたまま PR を出す。** 閉じている間は、表に 1 行も書かない。画面にも出さない。

## 1. 何を作るか（1 段落）

Eve で自分用 Agent を作った時の出来事（始めた・出来た・失敗した・最初の成果が出た）を、中身なしで記録する。週ごとに 4 つの数（一発で通った割合・最初の成果までの時間・7 日後も使われている割合・作れなかった数と理由）を出す。運営は、「Eve で作れなかった物」（Eve の穴）を 1 行で記録できる。会社が Noah に載せる Agent は、まず Eve で作る、という決まりを文書に書く。

## 2. 先に読む物

1. `lib/noah-personal-agents.ts`（`createNoahPersonalAgentsApi`・`buildInCloud`・`personalWorks`）。`lib/eve-personal-build.ts`・`lib/eve-build-example.ts`・`lib/eve-build-model-select.ts`。
2. クラウドの側の `eve-build`（`node scripts/map.mjs eve build --code` と `rg -n "eve-build" lib services scripts` で探す）。例題に通ったモデルを選ぶ所と、422（通ったモデルが無い）を返す所。
3. 自分用 Agent の仕事が終わる所（`rg -n "personal-text" lib` で探す）。
4. `docs/services/agent-engineering-rules.md`（大きい。`node scripts/map.mjs outline` で、決まりの一覧の節だけ読む）。`docs/services/eve-agent-build.md`。
5. 運営だけが見る今ある画面（審査の画面 `/noah/review/…` か Eye）。`node scripts/map.mjs noah launch --code` で探し、表を 1 つ足しても自然な所を選ぶ。

## 3. する事（この順）

### 3.1 表（migration は `0091_eve_build_events.sql`。番号は、始める時と PR の直前に確かめる）

`eve_build_events`（足すだけ）: `id`、`owner_digest`（本人の digest。名前やメールは入れない）、`design_id`、`kind`、`model`（無い時は NULL）、`reason`（無い時は NULL）、`hands`（設計が持つ手の数。作業票 293 の前は 0）、`note`（運営の 1 行。`gap` の時だけ。200 文字まで）、`at`。`(design_id, kind)` は、`started`・`built`・`first_result` について 1 行だけ（2 回目は入らない）。

`kind` と `reason`:

| kind | いつ | reason |
| --- | --- | --- |
| `started` | ビルドを始めた時（新しい設計の時だけ。保存済みの設計を開き直した時は書かない） | — |
| `built` | ビルドが出来て、保存できた時 | `measured`（例題で選んだ）・`named`（本人が選んだモデル）・`device`（端末のビルド）・`mcp` |
| `failed` | ビルドが失敗した時 | `busy`（409）・`no_model`（422。例題に通るモデルが無い）・`quota`（429）・`bad_result`（502）・`unavailable`（503）・`save`（保存できない） |
| `first_result` | その Agent の最初の仕事が、成果つきで終わった時 | — |
| `gap` | 運営が「Eve で作れなかった」と記録した時 | `no_hand`（外に手を出せない）・`no_tool`（道具が無い）・`example_fail`（例題に通らない）・`too_long`（設計が上限を超える）・`other` |

### 3.2 記録する関数（`lib/eve-build-record.ts`）

- `eveBuildRecord(db, event)`: 設定が閉じていれば何もしない。**投げない。待たせない。** 記録に失敗しても、ビルドと仕事は今のまま進む（試験で確かめる）。
- 設計の文・入力・成果・本人の名前・メールは、引数に取らない（型で受けられないようにする）。
- 掛ける所: `createNoahPersonalAgentsApi` の、新しい設計のビルドの前後と失敗の枝。自分用 Agent の仕事が成果つきで終わる所（その Agent の最初の 1 回だけ）。

### 3.3 週の数（純粋な関数 `eveBuildWeekly(events, works, weekStartUtc)`）

1. 一発で通った割合 = その週に `started` の設計のうち、`failed` を 1 回も挟まずに `built`（`measured`）になった物の割合。
2. 最初の成果までの時間 = `started` から `first_result` までの、まん中の値（分）。`first_result` が無い物は数えず、その数を別に出す。
3. 7 日後も使われている割合 = `built` から 7 日たった設計のうち、7 日目より後に仕事が 1 回以上ある物の割合（記録からではなく、今ある仕事の記録を読んで数える）。
4. 作れなかった数 = `failed`（最後まで `built` にならなかった設計）と `gap` の数。理由の上位 3 つ。

分母が 0 の時は、割合を出さずに「まだ無い」。

### 3.4 入口と画面

- 運営だけの入口（今ある運営の確かめ方に合わせる）: `GET`（最近 8 週の数）・`POST gap`（`reason` と `note`）。`note` に、メール・電話番号・URL のような物があったら拒む。
- 2 章の 5 で選んだ運営の画面に、表を 1 つ（8 週 × 4 つの数）と、「Eve の穴を記録する」（理由を選ぶ・1 行）。新しいページは作らない。設定が閉じている時は、何も出さない。

### 3.5 決まりを文書に書く

- `docs/services/agent-engineering-rules.md` に、日付の節「会社は、まず Eve で作る（2026-12-14）」: ① 会社が Noah に載せる Agent は、まず Eve の画面か入口で作る。② Eve で作れなかった時は、足りなかった物を `gap` として記録してから、手で作る。③ 毎週、4 つの数を見る。④ Claude と Codex も従う。
- `CLAUDE.md` の 5 章の最後に 1 行:「Noah に載せる Agent を作る時は、まず Eve で作る。作れなかった時は、Eve の穴を記録する（`docs/services/agent-engineering-rules.md`）。」`AGENTS.md` は 120 行までなので、今の行数を数えて、入るなら 3 章に同じ 1 行。入らないなら足さない。
- `docs/services/eve-build-record.md`（04 §3 の書式）。`data/repo-areas.json`、`map:sync`・`map:check`。

## 4. 合格条件

| 見る事 | 数 |
| --- | --- |
| 設定が閉じている時に書いた行・出した HTML | 0 |
| 記録が失敗した時に、失敗したビルド・仕事 | 0 |
| 表に入った、設計の文・入力・成果・名前・メール | 0 |
| 同じ設計の `started`・`built`・`first_result` の 2 行目 | 0 |
| 保存済みの設計を開き直した時に足された行 | 0 |
| 分母が 0 の時に出した割合 | 0 |
| 運営ではない人が読めた・書けた回数 | 0 |
| 今ある試験の期待の変更 | 0（変えた時は、行と理由を PR 本文に） |

## 5. 守る事

- ビルドの選び方・モデルの棚・例題の決まりを変えない。数えるだけ。
- 利用者の画面を変えない。
- 作業票 293 は、別の人が同時に作っている。`hands` の数は、設計に `hands` という配列があればその長さ、無ければ 0、と読むだけにする（`lib/noah-hands.ts` を import しない）。
