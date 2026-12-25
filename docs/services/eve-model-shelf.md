# Eve のモデルの棚と、工程 1 件の値段（eve-model-shelf）

状態（2026-12-11）　計算と、影の計算の記録まで。値段の計算 `lib/eve-step-price.ts`、選ぶ順 `lib/eve-model-shelf.ts`、設定の読み方 `lib/eve-shelf-flags.ts` は通信も保存もしない（task 245）。影の計算の記録 `lib/eve-step-shadow.ts` は、`EVE_STEP_PRICE_SHADOW` が開いていて表がある時だけ、クラウドの 1 件の実行の後に表 `eve_step_shadow` へ 1 行を足す（task 247）。今の請求・今の仕事の記録・今のモデルの選び方は変えない。設定 `EVE_STEP_PRICE`・`EVE_STEP_PRICE_SHADOW`・`EVE_SHELF_SPONSOR` は全部が既定で閉。表は移行 `drizzle/0073_eve_model_shelf.sql`（棚の台帳 `eve_model_shelf`・月ごとの値段 `eve_step_prices`・影の記録 `eve_step_shadow`）。**本番の D1 にはまだ当てていない。** 当てる前は、影の記録は「準備中」として何も読まず・書かない。設計は [モデルの棚の設計書](../noah/model-shelf-design-20261211.md) の 1 章・2 章・8 章、作業票は [task 245](../../codex/tasks/245-eve-step-price-shelf.md) と [task 247](../../codex/tasks/247-eve-model-shelf-stage2.md)。

**今の状態（2026-12-25）**　設定 `EVE_SHELF_SELECT`・`EVE_SHELF_SPONSOR`・`EVE_STEP_PRICE_SHADOW`・`EVE_STEP_PRICE` は、4 つとも閉です。棚の行は、どれも例題を測っていません。掲載の契約は 0 件です。影の計算の記録は 0 件です。これは、コードの既定と、リポジトリの台帳 `data/eve-model-shelf/2026-12.json` を見て書きました。本番の設定と本番の DB は見ていません。影の計算の記録の 0 件は、設定が閉じていれば記録が増えない作りから書いた数で、本番の表を数えた数ではありません。

**2026-12-25 に足した物**　仕事の記録の `eveStep`（工程と合格条件の写し）と `jev`（検収の結果）は、設定に関わらず、自分用 Agent のクラウドの仕事に付きます。請求と API の返事は変わりません。リポジトリの `2026-12.json` に測った結果を入れる時は、「全部 null」を固定している試験（`tests/eve-shelf-files.test.mjs` の F5 と `tests/eve-shelf-cli.test.mjs` の C5）も、同じ PR で直します。　クラウドの仕事の記録に、工程の種類と Jev の検収の結果（合格・不合格・未検収）が付くようになりました（`lib/eve-work-acceptance.ts`。W-eve-model-shelf-1）。「形を整える」（`reformat`）の例題 10 問と、棚の 2 行を足しました（W-eve-model-shelf-2）。審査者の口の返事に、30 日の後に見る表 `report` を足しました（W-eve-model-shelf-3）。Noah の LLM のタブのメニューに、例題での検証の結果の一覧を足しました（`lib/eve-shelf-results.ts`。W-eve-model-shelf-6）。設定は、どれも開けていません。

- 本人が言う一言: 掲載料は「月 30万・50万・100万円の 3 段」で、自動の選択でも優先する（2026-12-11「うん」）。「広告枠の優先を使わない」切り替えは作らない（同 03:41「だめ」）。値段は請求を変えない影の計算から始める（同「うん」）。
- Goal（Eveが作る）: 目的＝工程ごとに、例題に通った LLM の中から、品質の幅と実費の上限の柵の中で 1 つを選び、利用者には成果 1 件の値段を出す / 入力＝工程の名前と入力の大きさ、棚の台帳の行（例題の結果・直近 30 日の検収の件数・試行の数・実費・速さ・掲載の段）、前の月の値段、今の上乗せの率 / 期待成果＝選んだモデル・選んだ理由の 1 行（掲載の段で順が変わった時は「広告枠」の語を入れる）・工程 1 件の値段（出せない時は理由） / 予算上限＝依頼者の計算枠の残り（今のまま） / 要る権限＝今の EveLlm の呼び出しと同じ。新しい権限は無い。
- Eveがつなぐもの: `lib/eve-step-price.ts`（段・基準の実費・値段・月の幅・自社の値段・残る額・影の計算）、`lib/eve-model-shelf.ts`（`chooseShelfModel`）、`lib/eve-shelf-flags.ts`（`parseEveShelfFlags`）、`lib/eve-step-shadow.ts`（影の計算の 1 行・表の読み書き・実行の後に呼ぶ口 `eveStepShadowRecorder`）、`lib/eve-step-shadow-api.ts`（審査者だけが読む `GET /api/noah/step-shadow`）、棚の台帳 `eve_model_shelf`、月ごとの値段 `eve_step_prices`、影の記録 `eve_step_shadow`（どれも移行 0073）。新規Agent: 無し。
- AMCの工程:
  1. 候補を集める（担当: Eve）— 工程の棚の台帳から、例題に通った物だけを候補にする。例題の合否は Jev の結果の写しで、Eve は決めない。
  2. 柵で絞る（担当: Eve）— 品質（検収の通過率、記録が 20 件に足りない物は例題の成績）が一番高い物から 2 ポイントの幅の中だけを残す。次に、検収済み 1 件あたりの実費が基準のモデル以下の物だけを残す。掲載の段を見る時だけ、この上限を基準 × 1.1 の切り捨てまで広げる（2026-12-11、Claude が任されて決めた 10%。候補）。利用者の値段は変わらず、基準を超えた分は会社が持つ（`sponsoredStepMargin` で、会社に残る額が減る事を計算できる）。基準が出せない時は、この段を飛ばし、掲載の段も見ない。この 2 つの柵と 10% の幅は、引数にも設定にも切る道・変える道が無い。
  3. 並べて選ぶ（担当: Eve）— `EVE_SHELF_SPONSOR` が開いていて、実費の柵が立った時だけ、掲載の段の大きい順を最初の鍵にする。次に実費、速さ、名前の順。自社の専門家は「掲載なし」の段に置く。
  4. 値段を出す（担当: Eve）— 基準の実費 × (1 + 上乗せ) を 0.1 円へ切り上げ、前の月の ±20% に収める。自社の専門家は 3 割引き。利用者がモデルを名前で指定した時・入力が 32,000 トークンを超えた時・記録が 20 件に足りない時は、今の実費への上乗せのまま。`EVE_STEP_PRICE_SHADOW` の間は請求を変えず、影の計算だけを残す。工程の名前は、Eve が自分の Agent の設計に書いた `workload` だけを使い、無い実行は `no-step`。検収の結果が無い記録が 1 件でもある間は `no-acceptance` で値段を出さない（2026-12-25 から、クラウドの実行の記録に Jev の検収の結果が付く。Jev が読めない形の合格条件は「未検収」のままで、その工程・段は値段が出ない）。影の記録の失敗で仕事を止めず、警告に 1 行残す。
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
- 出力先: スマホ／PC の Eve の画面（工程の下に、選んだモデルと理由の 1 行、依頼の前に段と値段）。利用者向けの画面は、Noah の LLM のタブのメニューの「例題での検証」だけ（2026-12-25。合格の数・測った日・広告枠の札。値段は出さない）。審査者だけが読む `GET /api/noah/step-shadow?days=30` は作った（工程・段ごとに、今の請求の合計と、工程 1 件の値段だった時の合計を並べる。値段を出せなかった実行は理由ごとの件数。2026-12-25 から、直近 30 日の `report` も返す: 工程・段ごとの値段の幅、検収済み 1 件あたりの実費、自社の実費 ÷ 他社の実費）。ファイルへの出力は無い。

## 試験

- `node --experimental-strip-types --test tests/eve-step-price.test.mjs tests/eve-model-shelf.test.mjs tests/eve-step-shadow.test.mjs`
- 移行: `tests/eve-step-shadow.test.mjs` が SQLite に `drizzle/0073_eve_model_shelf.sql` を 2 回流し、`sqlite_master` が変わらない事を確かめる。`npm run schema:check`・`npm run database:check`。

## 注

- 4 つ目の合格条件（「広告枠の優先を使わない」を選んだ人）は、設計書 8.2 をそのまま写した。その切り替えは作らない（本人「だめ」）ので、この件数は作りの上で 0 になる。
- 数字（割引 0.7、品質の幅 2 ポイント、掲載の段の実費の幅 10%、±20%、20 件、段 S/M/L、0.1 円の単位、影の計算の上乗せ 0）は候補。`EVE_STEP_PRICE_RULES`（影の計算の上乗せは `EVE_STEP_SHADOW_MARKUP_BPS`）にあり、変えるのは本人（AGENTS.md §3）。

## 第 2 段 — 棚をつなぐ（2026-12-11、task 249）

設計は [モデルの棚をつなぐ設計書](../noah/model-shelf-wiring-20261211.md)、作業票は [task 249](../../codex/tasks/249-eve-shelf-wiring.md)。この節の物として新しく足した設定は `EVE_SHELF_SELECT`（既定は閉）だけです。棚がつなぐ先は、Agent が依頼のたびに使う「つなげる LLM」（実行モデル）です。ビルド用の LLM は変えません。設定は全部が既定で閉で、閉じている間は、今の動きと今の記録が 1 バイトも変わりません。

- 棚の台帳: 月ごとに 1 ファイル `data/eve-model-shelf/YYYY-MM.json`（読み取り `lib/eve-shelf-ledger.ts`、今使う物 `lib/eve-shelf-current.ts`）。本番の D1 の表は使いません。最初の `2026-12.json` は 5 工程 × 2 モデル（GPT-OSS 20B・120B）で、`exam` は全部 `null`（まだ測っていないため）。この台帳では、設定を開けても、どの工程も「例題に通ったモデルがありません」になり、今の動きのままです。
- 例題: `data/eve-shelf-exams/`（`extract-v1`・`classify-v1`・`synthesize-v1`・`plan-v1`・`reformat-v1`。読み取りと採点は `lib/eve-shelf-exam.ts`）。1 工程 10 問。本番と同じ文（実行器の決まった文と `personalWorkPrompt`）で問い、10 問の全部に通った時だけ「例題に通った」とします。
- 道具: `node --experimental-strip-types scripts/eve-shelf.mjs <check|digest|exam|apply|close>`。`exam` は、自分の端末以外へは `--allow-remote` を付けた時だけ、`https:` でだけ送ります。鍵は環境変数の名前（`--api-key-env`）で受け取り、出力にも記録にも出しません。
- 選ぶ所: `EVE_SHELF_SELECT`（新しい設定、既定は閉）が開いている時だけ、新しく作る自分用 Agent のつなげる LLM を棚から選び（`lib/eve-shelf-select.ts`）、選んだ理由の記録（`eve-shelf-choice/1`）を Agent に残して、Agent の詳細に出します。掲載の段で順が変わった記録には、6 つの言語の全部で「広告枠」の語を含む文を出します。本人がビルド用の LLM を名前で選んだ時は、棚を使いません。
- 影の計算: 影の計算の記録は、task 247（PR #268）の表 `eve_step_shadow` を使います。この節では同じ物を作りません（仕事の記録に残す形は取りやめた。経過は [履歴](../history/20261211-model-shelf.md)）。
- 月の締め: `scripts/eve-shelf.mjs close`（`lib/eve-shelf-month.ts`）が、前の月の台帳と測定の記録と、表 `eve_step_shadow` から書き出した行（`--shadow-rows <file>`。`wrangler d1 execute --json` の形も読めます）から、次の月の台帳を作ります。行の 30 日の数は、検収の結果がある件だけで数えます。
- 正直な所: 実行器が「返った」だけの件を、検収に通ったと数えません。2026-12-25 から、クラウドの仕事の記録に Jev の検収の結果が付きます。ただし、設定は閉で、棚の行は測っておらず、記録は 0 件なので、掲載の段も工程 1 件の値段も、今は効きません。

試験（第 2 段）: `node --experimental-strip-types --test tests/eve-shelf-*.test.mjs`、`node --experimental-strip-types scripts/eve-shelf.mjs check`。

## 掲載の申し込みを、運営が台帳に入れる手順（2026-12-25）

LLM の提供元から掲載の申し込みが来た時に、運営がする事を書きます。申し込みの画面と API はありません。運営が、棚の台帳 `data/eve-model-shelf/<月>.json` の `sponsors` に、手で 1 件ずつ足します。根拠は 2026-12-25 の審議の記録（eve-model-shelf）の R-eve-model-shelf-02 と、[棚をつなぐ設計書](../noah/model-shelf-wiring-20261211.md) の 2.4 です。

**今は、台帳に入れられる契約がありません。** 掲載料を請求する仕組みがまだ無いためです。請求は、決済の会社が決まってから作ります。それまでは、申し込みが来ても、下の順番の 3（入金の確かめ）より先へ進めません。

### 順番

1. 運営が申し込みを受け、本人に知らせます。提供元への返事と契約は、本人がします（`AGENTS.md` §6）。運営も Claude も、提供元へ契約の文や申込を送りません。
2. 本人が、下の「掲載の条件」を提供元に伝え、契約を結びます。契約の前に、台帳に入れません。
3. 本人が、前払いの入金を確かめ、入金の記録の番号を運営に渡します。入金を確かめる前に、台帳に入れません。仮の番号も書きません。
4. 運営が、`scripts/eve-shelf.mjs` の `close` で次の月の台帳を作り、`lib/eve-shelf-current.ts` の読み込みの一覧に 1 行足します。提供元のモデルの行が無ければ、その台帳の `rows` に足します。モデルは、運営が `exam` で測り、`apply` で結果を写します。提供元が測った数字は使いません。行の `exam` の欄を手で書きません。通らなかった測定の記録も残します。
5. 運営が、同じ台帳の `sponsors` に契約を 1 件足します。契約は月の 1 日に始まるので、その月が始まる前に済ませます。間に合わない契約は、その次の月の 1 日から始めます。
6. 運営が、下の「入れた後に流す検査」を流し、PR にします。入金の記録の番号と検査の結果を、PR の本文に書きます。
7. 台帳に入れても、設定 `EVE_SHELF_SELECT` と `EVE_SHELF_SPONSOR` が閉じている間は、選ぶ順は変わりません。設定を開けるのは本人です。

### 台帳に入れる 1 件の形

次の例の提供元の名前と番号は、架空の物です。

```json
{ "providerRef": "example-provider", "tier": 30, "startsOn": "2027-02-01", "endsOn": "2027-03-01", "receiptRef": "EXAMPLE-0001" }
```

| 鍵 | 書く物 |
| --- | --- |
| `providerRef` | 提供元の名前。小文字の英数字とハイフンで、64 文字まで。同じ台帳の `rows` に、`ownerKind` が `provider` で、同じ `providerRef` の行が要ります。自社（`avokado`）と利用者の行には付けられません。 |
| `tier` | 掲載の段。30・50・100 のどれか。月 30 万円・50 万円・100 万円の 3 段を表す数です（本人の決定、2026-12-11）。引用符で囲みません。 |
| `startsOn` | 始まる日。月の 1 日（`YYYY-MM-01`）だけ。この日から効きます。 |
| `endsOn` | 終わる日。月の 1 日だけ。この日の前の日まで効きます。1 か月の契約なら、次の月の 1 日を書きます。 |
| `receiptRef` | 入金の記録の番号。1〜120 文字。 |

5 つの鍵が全部要ります。ほかの鍵は足せません。同じ提供元の契約は、期間を重ねられません。1 つでも合わないと、その月の台帳は丸ごと読めなくなり、Eve は 1 つ前に使える月の台帳か、棚を使わない今の動きに戻ります。

このリポジトリは公開です。台帳に書いた提供元の名前・段・期間・番号は、だれでも読めます。その事を、契約の前に提供元へ伝えます。`receiptRef` には、人の名前・口座の番号・メールアドレスを書きません。

### 入れた後に流す検査

```sh
node --experimental-strip-types scripts/eve-shelf.mjs check
node --experimental-strip-types --test tests/eve-shelf-ledger.test.mjs tests/eve-shelf-files.test.mjs tests/eve-shelf-month.test.mjs tests/eve-model-shelf.test.mjs tests/eve-shelf-select.test.mjs tests/eve-shelf-sponsor-terms.test.mjs
```

`check` が見るのは、台帳の形です。次の 2 つは `check` では分からないので、人が確かめます。

- `receiptRef` の番号の入金が、本当にあった事。`check` は、空でない事だけを見ます。
- 行の `exam` が、本当に測った結果である事。`check` は、`exam` の元になった測定の記録があるかを見ません。

### 掲載の条件

本人が、契約の前に提供元へ伝える条件です。

- **例題に通らないモデルは、お金を払っても棚に出ません。** 台帳に行と契約があっても、Eve は選びません。「通った」は、今の例題の全部の問いに通った事です。測っていないモデル、1 問でも落ちたモデル、古い例題で測ったモデルは、通っていない物として扱います。
- 優先が効くのは、品質と費用が同じ幅の中だけです。品質は、一番高い物から 2 ポイントの中です。費用は、検収に通った 1 件あたりの実費が、基準のモデルの 1.1 倍までです（どちらの数も候補）。
- 検収に通った記録が 20 件以上ある他社のモデルが、幅の中に 1 つも無い間は、優先は効きません。
- 優先して順が変わった時は、選んだ理由の 1 行に「広告枠の提供元を優先しました」と書きます。この行を消す契約は結びません。
- Eve の出し方の文は変えません。利用者に「広告枠の優先を使わない」の切り替えは出しません（どちらも本人の決定、2026-12-11）。
- Eve がつなげるのは、今のクラウドの実行器が動かせるモデルだけです。ほかのモデルは、例題に通っても選ばれません。
- 選ばれる回数や売上を約束しません。

今の例題は、公開のリポジトリにあります。提供元が、問いに合わせてモデルを作り込めます。設計書の 8.1 は、掲載枠を売り始める前に、公開しない例題の組を用意する案を書いています。この組はまだありません。

### 月の締めの後

次の月の台帳を作った後は、前の月の台帳を書き換えません。始まった月の `sponsors` も書き換えません。直す事がある時は、次の月の台帳で直し、理由を PR の本文に書きます。`close` は、もうある月のファイルに上書きしません。しかし、人の手や `apply` での書き換えを止める検査はありません。PR を見る人が、前の月のファイルに差分が無い事を確かめます。

### 条件を守っている試験

- 例題に通らないモデルを選ばない: `tests/eve-model-shelf.test.mjs` の「a model that failed the exam is never chosen, even at tier 100」。台帳の契約から選ぶ所までを通した試験は、`tests/eve-shelf-sponsor-terms.test.mjs`。
- 幅の外の物を選ばない: `tests/eve-model-shelf.test.mjs` の「a model more than 200 bps below the best quality is never chosen, even at tier 100」と「a model whose cost is above the reference is never chosen, even at tier 100」。
- 優先した時に理由を書く: `tests/eve-shelf-select.test.mjs` の S6 と S8、`tests/eve-shelf-ui.test.mjs` の U2 と U3。
- 契約の形を確かめる: `tests/eve-shelf-ledger.test.mjs` の L1 と L4、`tests/eve-shelf-sponsor-terms.test.mjs`。
