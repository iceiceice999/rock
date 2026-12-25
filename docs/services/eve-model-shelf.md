# Eve のモデルの棚と、工程 1 件の値段（eve-model-shelf）

状態（2026-12-11）　計算と、影の計算の記録まで。値段の計算 `lib/eve-step-price.ts`、選ぶ順 `lib/eve-model-shelf.ts`、設定の読み方 `lib/eve-shelf-flags.ts` は通信も保存もしない（task 245）。影の計算の記録 `lib/eve-step-shadow.ts` は、`EVE_STEP_PRICE_SHADOW` が開いていて表がある時だけ、クラウドの 1 件の実行の後に表 `eve_step_shadow` へ 1 行を足す（task 247）。今の請求・今の仕事の記録・今のモデルの選び方は変えない。設定 `EVE_STEP_PRICE`・`EVE_STEP_PRICE_SHADOW`・`EVE_SHELF_SPONSOR` は全部が既定で閉。表は移行 `drizzle/0073_eve_model_shelf.sql`（棚の台帳 `eve_model_shelf`・月ごとの値段 `eve_step_prices`・影の記録 `eve_step_shadow`）。**本番の D1 にはまだ当てていない。** 当てる前は、影の記録は「準備中」として何も読まず・書かない。設計は [モデルの棚の設計書](../noah/model-shelf-design-20261211.md) の 1 章・2 章・8 章、作業票は [task 245](../../codex/tasks/245-eve-step-price-shelf.md) と [task 247](../../codex/tasks/247-eve-model-shelf-stage2.md)。

- 本人が言う一言: 掲載料は「月 30万・50万・100万円の 3 段」で、自動の選択でも優先する（2026-12-11「うん」）。「広告枠の優先を使わない」切り替えは作らない（同 03:41「だめ」）。値段は請求を変えない影の計算から始める（同「うん」）。
- Goal（Eveが作る）: 目的＝工程ごとに、例題に通った LLM の中から、品質の幅と実費の上限の柵の中で 1 つを選び、利用者には成果 1 件の値段を出す / 入力＝工程の名前と入力の大きさ、棚の台帳の行（例題の結果・直近 30 日の検収の件数・試行の数・実費・速さ・掲載の段）、前の月の値段、今の上乗せの率 / 期待成果＝選んだモデル・選んだ理由の 1 行（掲載の段で順が変わった時は「広告枠」の語を入れる）・工程 1 件の値段（出せない時は理由） / 予算上限＝依頼者の計算枠の残り（今のまま） / 要る権限＝今の EveLlm の呼び出しと同じ。新しい権限は無い。
- Eveがつなぐもの: `lib/eve-step-price.ts`（段・基準の実費・値段・月の幅・自社の値段・残る額・影の計算）、`lib/eve-model-shelf.ts`（`chooseShelfModel`）、`lib/eve-shelf-flags.ts`（`parseEveShelfFlags`）、`lib/eve-step-shadow.ts`（影の計算の 1 行・表の読み書き・実行の後に呼ぶ口 `eveStepShadowRecorder`）、`lib/eve-step-shadow-api.ts`（審査者だけが読む `GET /api/noah/step-shadow`）、棚の台帳 `eve_model_shelf`、月ごとの値段 `eve_step_prices`、影の記録 `eve_step_shadow`（どれも移行 0072）。新規Agent: 無し。
- AMCの工程:
  1. 候補を集める（担当: Eve）— 工程の棚の台帳から、例題に通った物だけを候補にする。例題の合否は Jev の結果の写しで、Eve は決めない。
  2. 柵で絞る（担当: Eve）— 品質（検収の通過率、記録が 20 件に足りない物は例題の成績）が一番高い物から 2 ポイントの幅の中だけを残す。次に、検収済み 1 件あたりの実費が基準のモデル以下の物だけを残す。掲載の段を見る時だけ、この上限を基準 × 1.1 の切り捨てまで広げる（2026-12-11、Claude が任されて決めた 10%。候補）。利用者の値段は変わらず、基準を超えた分は会社が持つ（`sponsoredStepMargin` で、会社に残る額が減る事を計算できる）。基準が出せない時は、この段を飛ばし、掲載の段も見ない。この 2 つの柵と 10% の幅は、引数にも設定にも切る道・変える道が無い。
  3. 並べて選ぶ（担当: Eve）— `EVE_SHELF_SPONSOR` が開いていて、実費の柵が立った時だけ、掲載の段の大きい順を最初の鍵にする。次に実費、速さ、名前の順。自社の専門家は「掲載なし」の段に置く。
  4. 値段を出す（担当: Eve）— 基準の実費 × (1 + 上乗せ) を 0.1 円へ切り上げ、前の月の ±20% に収める。自社の専門家は 3 割引き。利用者がモデルを名前で指定した時・入力が 32,000 トークンを超えた時・記録が 20 件に足りない時は、今の実費への上乗せのまま。`EVE_STEP_PRICE_SHADOW` の間は請求を変えず、影の計算だけを残す。工程の名前は、Eve が自分の Agent の設計に書いた `workload` だけを使い、無い実行は `no-step`。検収の結果が無い記録が 1 件でもある間は `no-acceptance` で値段を出さない（今は全部がこれ。クラウドの実行に Jev の検収がまだ結び付いていないため）。影の記録の失敗で仕事を止めず、警告に 1 行残す。
  5. 検収（担当: Jev）— 成果を合格条件と照らす。通らなかった件は請求しない。検収の件数は棚の台帳へ戻る。
- Jevの合格条件:
  - 例題に通っていないモデルが、工程に当たった件数 0。
  - 品質の幅の外、または実費が基準の 1.1 倍（掲載の段を見る時の上限。2.2 の 3 段目）を超えるモデルが、掲載の段で選ばれた件数 0。
  - 掲載の段で順が変わったのに、選んだ理由に「広告枠」の文が無い件数 0。
  - 「広告枠の優先を使わない」を選んだ人に、掲載の段が効いた件数 0。
  - 検収に通らなかった件の請求 0。
  - 利用者に見せた値段と、台帳の値段の不一致 0。
  - 月の途中での値段の変更 0。前の月からの変化が ±20% を超えた工程 0。
  - 自社の専門家の検収の通過率が、基準のモデルより 2 ポイントを超えて低い月 0（超えたら、棚から下ろす）。
- 出力先: スマホ／PC の Eve の画面（工程の下に、選んだモデルと理由の 1 行、依頼の前に段と値段）。利用者向けの画面と API は、まだ作らない。審査者だけが読む `GET /api/noah/step-shadow?days=30` は作った（工程・段ごとに、今の請求の合計と、工程 1 件の値段だった時の合計を並べる。値段を出せなかった実行は理由ごとの件数）。ファイルへの出力は無い。

## 試験

- `node --experimental-strip-types --test tests/eve-step-price.test.mjs tests/eve-model-shelf.test.mjs tests/eve-step-shadow.test.mjs`
- 移行: `tests/eve-step-shadow.test.mjs` が SQLite に `drizzle/0073_eve_model_shelf.sql` を 2 回流し、`sqlite_master` が変わらない事を確かめる。`npm run schema:check`・`npm run database:check`。

## 注

- 4 つ目の合格条件（「広告枠の優先を使わない」を選んだ人）は、設計書 8.2 をそのまま写した。その切り替えは作らない（本人「だめ」）ので、この件数は作りの上で 0 になる。
- 数字（割引 0.7、品質の幅 2 ポイント、掲載の段の実費の幅 10%、±20%、20 件、段 S/M/L、0.1 円の単位、影の計算の上乗せ 0）は候補。`EVE_STEP_PRICE_RULES`（影の計算の上乗せは `EVE_STEP_SHADOW_MARKUP_BPS`）にあり、変えるのは本人（AGENTS.md §3）。

## 第 2 段 — 棚をつなぐ（2026-12-11、task 249）

設計は [モデルの棚をつなぐ設計書](../noah/model-shelf-wiring-20261211.md)、作業票は [task 249](../../codex/tasks/249-eve-shelf-wiring.md)。この節の物として新しく足した設定は `EVE_SHELF_SELECT`（既定は閉）だけです。棚がつなぐ先は、Agent が依頼のたびに使う「つなげる LLM」（実行モデル）です。ビルド用の LLM は変えません。設定は全部が既定で閉で、閉じている間は、今の動きと今の記録が 1 バイトも変わりません。

- 棚の台帳: 月ごとに 1 ファイル `data/eve-model-shelf/YYYY-MM.json`（読み取り `lib/eve-shelf-ledger.ts`、今使う物 `lib/eve-shelf-current.ts`）。本番の D1 の表は使いません。最初の `2026-12.json` は 4 工程 × 2 モデル（GPT-OSS 20B・120B）で、`exam` は全部 `null`（まだ測っていないため）。この台帳では、設定を開けても、どの工程も「例題に通ったモデルがありません」になり、今の動きのままです。
- 例題: `data/eve-shelf-exams/`（`extract-v1`・`classify-v1`・`synthesize-v1`・`plan-v1`。読み取りと採点は `lib/eve-shelf-exam.ts`）。1 工程 10 問。本番と同じ文（実行器の決まった文と `personalWorkPrompt`）で問い、10 問の全部に通った時だけ「例題に通った」とします。
- 道具: `node --experimental-strip-types scripts/eve-shelf.mjs <check|digest|exam|apply|close>`。`exam` は、自分の端末以外へは `--allow-remote` を付けた時だけ、`https:` でだけ送ります。鍵は環境変数の名前（`--api-key-env`）で受け取り、出力にも記録にも出しません。
- 選ぶ所: `EVE_SHELF_SELECT`（新しい設定、既定は閉）が開いている時だけ、新しく作る自分用 Agent のつなげる LLM を棚から選び（`lib/eve-shelf-select.ts`）、選んだ理由の記録（`eve-shelf-choice/1`）を Agent に残して、Agent の詳細に出します。掲載の段で順が変わった記録には、6 つの言語の全部で「広告枠」の語を含む文を出します。本人がビルド用の LLM を名前で選んだ時は、棚を使いません。設定が開いている間は、Eve の設計の画面も、実行モデルを言い切らずに「作る時に決まります」と出し、掲載の段の設定も開いていれば、掲載枠の優先があり得る事を知らせます（`lib/eve-shelf-notice.ts`）。
- 残り（`EVE_SHELF_SPONSOR` を開ける前に必ず）: 設計の画面の「掲載枠」と、作った Agent の画面の「広告枠」の言葉をそろえます。台帳の契約が 0 件の間は、開けません（起きない優先を「あります」と知らせてしまうため）。
- 影の計算: 影の計算の記録は、task 247（PR #268）の表 `eve_step_shadow` を使います。この節では同じ物を作りません（仕事の記録に残す形は取りやめた。経過は [履歴](../history/20261211-model-shelf.md)）。
- 月の締め: `scripts/eve-shelf.mjs close`（`lib/eve-shelf-month.ts`）が、前の月の台帳と測定の記録と、表 `eve_step_shadow` から書き出した行（`--shadow-rows <file>`。`wrangler d1 execute --json` の形も読めます）から、次の月の台帳を作ります。行の 30 日の数は、検収の結果がある件だけで数えます。
- 正直な所: 自分用 Agent の成果には、まだ検収がありません。実行器が「返った」だけの件を、検収に通ったと数えません（検収の結果は今は全部「記録なし」）。そのため、掲載の段も工程 1 件の値段も、今は効きません。

試験（第 2 段）: `node --experimental-strip-types --test tests/eve-shelf-*.test.mjs`、`node --experimental-strip-types scripts/eve-shelf.mjs check`。
