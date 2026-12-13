# 285 — Cabin（数に限りのある席。ニューロンで売り買い。現金に替えない）

作成: 2026-12-13（Claude Fable 5.2）。実装する人（Sonnet。見る役は Opus）への作業票です。

本人の指示（2026-12-13 18:54）:「証券に当たる理由じゃなくて証券に当たらないスキームを考えてよ、過去の企業の例とか見てさ」。15:26 のメモ:「１円しか投げてないけど、もう、急に1000万になったみたいな」「金額に応じて使えるなんか範囲みたいなのも決められるといい」。

読む順: この 1 枚 → [設計](../../docs/noah/pass-cabin-ark-20261213.md) の 6.2 と 7 章（全部。7.2 の「正直な所」も）→ [計算枠の台帳](../../docs/noah/compute-pool-design.md) の 4 章 → `lib/noah-compute-pool-store.ts`（`node scripts/map.mjs outline` で行の範囲を見てから）。

## 1. 決まり（設計のまとめ。ここを変えない）

| 物 | 決まり |
| --- | --- |
| Cabin とは | その Agent を、広い範囲で使える席。持っている間だけ、広い範囲 |
| 数 | Agent ごとに、作った人が決める。100〜10,000。後から増やせない（減らす＝売れ残りを消す事はできる） |
| 最初の売り | 作った人が、ニューロンの値段を決めて売る |
| 転売 | 持っている人が、ニューロンの値段を決めて売りに出す。買ってから 30 日は売りに出せない |
| 取り分 | 売れるたびに、代の 10% が作った人、5% が遺伝子の作者（代ごとに半分。作業票 278 の `akiraLineageShares` と同じ考え）。会社は 0。最初の売りでは、作った人の 10% は自分に戻るので、取らない |
| お金 | 全部ニューロン（計算枠の台帳）。円で買えない。円に替えられない |
| 分け前 | 無い。Agent の入金は、Cabin の持ち主に 1 円も行かない |
| 1 人が持てる数 | 1 つの Agent につき 1 つ（買い占めを止める） |
| 持てる人 | eSIM の人（1 回線で 1 人）。こどもの登録（作業票 286）の人は持てない |
| 最初の国 | 設定で開ける。国の区別は、この作業票では作らない（開けるのは本人） |

## 2. 作る物

### 2.1 表（足すだけの migration 1 本）

- `noah_cabin_series`: `family_key` TEXT 主キー・`creator_owner_id`・`supply` INTEGER（100〜10000）・`price_neurons` INTEGER（1 以上）・`perks` TEXT（JSON。2.3）・`state` TEXT（`open`・`closed`）・`created_at`。
- `noah_cabins`: `id` TEXT 主キー・`family_key`・`serial` INTEGER（1 から。その Agent の中の通し番号）・`owner_id`（売れる前は NULL）・`acquired_at`・UNIQUE（`family_key`, `serial`）・UNIQUE（`family_key`, `owner_id`）（1 人 1 つ。NULL は重なってよい）。
- `noah_cabin_listings`: `cabin_id` TEXT 主キー・`seller_owner_id`・`price_neurons` INTEGER（1 以上）・`listed_at`。
- `noah_cabin_trades`: `id` TEXT 主キー・`cabin_id`・`family_key`・`seller_owner_id`（最初の売りは作った人）・`buyer_owner_id`・`price_neurons`・`creator_neurons`・`lineage_neurons`・`first_sale` INTEGER（0 か 1）・`created_at`。更新と削除を止める trigger。
- `db/schema.ts`・journal・`data/database-status.json` も、今の足し方で直す。

### 2.2 売り買い（台帳）

- ニューロンの移動は、計算枠の台帳の今ある操作だけで行う（表の CHECK を変えない）。台帳の「依頼 → 預かり口 → 支払い」の形（`spend` → `pool:escrow` → `earn`）を読んで、同じ形を使う: 買い手が `spend`（参照 `cabin:<trade の id>`）、売り手・作った人・遺伝子の作者が `earn`（出どころ `earned`）。行き先が無い分（祖先がいない分・端数）は、タンク（`pool:tank`。`tank_in`）へ。
- 1 回の売り買いは、1 つの batch。最初の文が「その席がまだ売りに出ていて、買い手がその Agent の Cabin を持っていない」時だけ、取引の行を作る。後ろの文は、全部「その取引の行がある時だけ」動く。同時に 2 人が同じ席を買っても、1 人だけが買える。買い手の残りが足りない時は、何も変わらない。
- `audit()`（台帳の 3 つの式）が、売り買いの後も成り立つ事。
- 買ってから 30 日は、売りに出せない（`acquired_at` で見る）。
- 自分の席を自分で買えない。作った人が、自分の Agent の席を、最初の売りの値段で 1 つ持つ事はできる（自分に払うので、ニューロンは動かない。取引の行は書く）。

### 2.3 使える範囲

- `perks` は、作った人が決める 4 つの物差し: `{ "dailyRuns": 数 または null, "priority": true/false, "heavyModel": true/false, "commercial": true/false }`。
- 純関数 `noahAgentRange({ hasPass, hasCabin, supportMinor, perks })` → その人の範囲。Pass だけの人は、基本の範囲（今の動き）。
- 門は、Agent を動かす手前の 1 か所（今ある eSIM の利用権の確かめ・使った量の数え方と同じ所。`lib/noah-cloud-api.ts` の受付を読んで決める）。**今ある動きを、せまくしない。** Cabin を持つ人に足す物だけを作る（先に通す・1 日の回数を増やす）。`heavyModel` と `commercial` は、値を返す所までで、今は何も止めない（PR 本文に書く）。

### 2.4 入口と画面

- 入口 `app/api/noah/cabins/route.ts`: `GET`（その Agent の、数・売れた数・最初の値段・売りに出ている席の一覧（値段の安い順）・直近の取引 20 件・本人の席）。`POST` の `action`: `series.create`（作った人だけ）・`buy.first`・`list`・`unlist`・`buy`。
- 画面: Agent の詳細（掲載中の物は `components/noah-market-detail.tsx`、ほかは `components/noah-ready-detail.tsx`）に、Cabin の箱を 1 つ。「Cabin 37 / 500 室」「いちばん安い席 1,200 ニューロン」「あなたの席 No.12（売りに出す）」。作った人には「Cabin を作る」。値段の動き（直近の取引の線）は、今あるチャートの部品を使えるなら使う。
- **画面の文で、使わない言葉**: 「投資」「配当」「値上がり」「もうかる」「資産」「利回り」。使う言葉: 「席」「広い範囲で使える」「ゆずる」「売りに出す」。「現金には替えられません」「Agent の売上の分け前は付きません」を、買う前の板に必ず出す。
- 設定 `NOAH_CABINS`（`on` の時だけ開く。既定は閉）。閉じている時は、入口は 404、画面は何も出さない。
- 文は 6 つの言葉。押す所は 44px 以上。

## 3. 試験

- 数の上限（501 個目は買えない）。1 人 1 つ。30 日の決まり。自分の席を自分で買えない。
- 同時に 2 人が同じ席を買う（1 人だけ）。残りが足りない（何も変わらない）。
- 取り分: 転売で、売り手 85%・作った人 10%・遺伝子 5%（祖先がいない時はタンク）。合計が、いつも代と同じ。最初の売りで、作った人が 95%・遺伝子 5%。
- 台帳の `audit()` が通る。取引の記録を直せない（trigger）。
- 設定が閉じている時の動き。こどもの登録の人は買えない（作業票 286 が無い時は、口だけ作って、PR 本文に書く）。
- 画面の文に、使わない言葉が入っていない事（辞書を引く試験）。

## 4. する事

1. 頼まれた枝で作業する。`git fetch` して、migration の最後の番号を確かめる。
2. 2.1 → 2.2（一番むずかしい。先に、台帳の今の「依頼 → 支払い」の流れを PR 本文に 10 行で書き出す）→ 2.3 → 2.4。
3. `npm run schema:check`・`npm run database:check`。関係する試験。
4. `docs/services/noah-cabin.md` を §3 の書式で書く（合格条件: 合計が合う・1 人 1 つ・同時の買いで 1 人だけ・現金の道が無い、を真偽で）。
5. 記録（CHANGELOG・作業票の一覧・年表）。commit・push・PR。

## 5. 守る事

- 設定を開けない。本番の D1 に当てない。表の CHECK を変えない。
- 円で Cabin を買う道、Cabin やニューロンを円に替える道を、作らない。口も作らない。
- Agent の入金を、Cabin の持ち主に分ける仕組みを、作らない。
- 迷った所は、設計の考え方に近い方で進め、PR 本文の「自分で決めた事」に書く。

## 6. 終わったと言える条件

- 設定を開いた試験の場で、作る → 最初に買う → 30 日後に売りに出す → 別の人が買う、が 1 周し、ニューロンの合計が合う。
- 新しく落ちた試験が 0。消した試験が 0。
