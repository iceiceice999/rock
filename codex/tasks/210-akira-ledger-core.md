# 210 — アキラ決済: 帳簿の中核（通信も保存もしない計算）

進め方は [Codex への指示書](../../docs/noah/akira-payment-codex-playbook-20261205.md) の 9 章。止まる条件は 6 章。どこでも進められます。最初の作業票です。

## 目的

お金の計算（分け方・相殺・払い出し・手数料）と、設定の読み方を、通信も保存もしない関数として作る。[計算の見本](../../docs/contracts/noah-akira-v1.vectors.json) の 28 個と、同じ答えを出す。本人が決めた数字（[決めた値の file](../../docs/contracts/noah-akira-v1.rules.json)）を、コードの 1 か所に写す。

## 今の状態（2026-12-05 に確かめた）

- 帳簿のコードは、まだありません。`lib/noah-akira*.ts` は無い。
- 同じ型の手本は、定期便の計算 `lib/noah-teikibin.ts`（通信も保存もしない部分）と、その試験 `tests/noah-teikibin.test.mjs`。
- 売り買いの率は `lib/sky-marketplace-policy.ts` の `SKY_MARKETPLACE_COMMISSION_BPS`（1000）。**この file は変えません。** 率を 0 に切り替える時は、まだ決まっていません（[決定の記録の 4.1](../../docs/noah/akira-payment-decisions-20261206.md#41-問-1-売り買いの率をいつ-0-に切り替えるか)）。
- 本人が 2026-12-06 に決めた数字は、`docs/contracts/noah-akira-v1.rules.json` の `rules` にあります。鍵は 25 個です。

## 先に読むファイル（この順）

1. [設計書](../../docs/noah/akira-payment-design.md) の 3 章（言葉）・5.1〜5.3（口・動き・出来事）・6 章（式）・7 章（規則）・9 章（設定）。
2. [決定の記録](../../docs/noah/akira-payment-decisions-20261206.md) の 1 章・2 章・6 章。`docs/contracts/noah-akira-v1.rules.json`（全部）。
3. `docs/contracts/noah-akira-v1.vectors.json`（全部）。
4. `docs/contracts/noah-akira-v1.sql` の、`kind` の CHECK の並び（行・取引・動き）。
5. `lib/noah-teikibin.ts` の 1〜120 行（file の作り、月の扱い、入力の検査の書き方）。
6. `lib/sky-marketplace-policy.ts`（全部）。
7. `lib/noah-agent-upload.ts` の `NoahAgentError`（エラーの型）。

## 触ってよい所・触らない所

- 触ってよい: `lib/noah-akira.ts`（新しく作る）、`lib/noah-akira-config.ts`（新しく作る）、`tests/noah-akira.test.mjs`（新しく作る）、記録の 3 つ（`CHANGELOG.md`・`codex/tasks/00-index.md`・`docs/noah/README.md`）。
- 触らない: `lib/sky-*.ts`、`lib/noah-teikibin*.ts`、`docs/contracts/noah-akira-v1.*`（R6・R12 の時を除く）、移行。

## 手順

1. `lib/noah-akira-config.ts` を作る。数字を書いてよい file は、ここだけです。
   - `AKIRA_DECIDED`: 本人が決めた値。`docs/contracts/noah-akira-v1.rules.json` の `rules` と、同じ鍵（25 個）・同じ値を書く。鍵ごとに、注釈で、決めた日と問いの番号を書く（`rules.json` の `sources` を写す）。`takeBps` だけは、数字を書かずに `SKY_MARKETPLACE_COMMISSION_BPS` を import して使う。
   - `AKIRA_CLOSED`: 設定が壊れている時に返す、全部を閉じる側の値。`AKIRA_DECIDED` と同じ鍵で、次の所だけが違う。

     | 鍵 | `AKIRA_CLOSED` の値 | 意味 |
     | --- | --- | --- |
     | `capDefaultMinor`・`capMaxMinor` | 0 | 後払いの「使った分」を使えない |
     | `retryDays` | `[]` | やり直さない |
     | `payoutOpen`・`creditOpen`・`titleOpen` | `false` | 開けない |
     | `payoutMinMinor` | 99,999,999 | 払い出さない |
     | `brokerFeeBps`・`brokerFeeMinMinor` | 0 | — |
     | `bankFromMinor` | `null` | 銀行振込を出さない |
     | `instantRail` | `'akira_test'` | お金が動かない道 |

     ほかの鍵（`takeBps`・`pspBearer`・`thresholdMinor`・`minChargeMinor`・`offsetDefault`・`graceDays`・`payoutBearer`・`payoutStripeMonthlyMinor`・`payoutStripePerPayoutMinor`・`payoutStripeBps`・`payoutBankFeeMinor`・`payoutTerms`・`testFeeBps`・`payerTerms`）は、`AKIRA_DECIDED` と同じ値。
   - `parseAkiraRules(value: unknown): AkiraRules` — 設定 `NOAH_AKIRA_RULES`（JSON の文字列）を読む。
     1. 無い（`undefined`・`null`・空の文字）時は、`AKIRA_DECIDED` をそのまま返す（`invalid: false`）。
     2. ある時は、JSON として読み、`AKIRA_DECIDED` の上に、書いてある鍵だけを重ねる。
     3. JSON が壊れている・物（object）でない・知らない鍵がある・範囲の外の値がある時は、**`AKIRA_CLOSED` を返し、`invalid: true` を付ける**（黙って半分だけ使わない）。
     4. 範囲: `takeBps` は 0〜10000 の整数。`pspBearer` は `'company'` か `'creator'`。額は 0〜99,999,999 の整数。`retryDays` は 1〜60 の整数の、小さい順の並び（5 個まで）。`graceDays` は 1〜60。`payoutBearer` は `'payee'` か `'company'`。`payoutStripeBps` は 0〜10000。`minChargeMinor` は 50 より小さくできない。`capDefaultMinor` は `capMaxMinor` 以下。`bankFromMinor` は、50 以上の整数か `null`。`instantRail` は `'akira_test'` か `'stripe_card'`。`offsetDefault`・`payoutOpen`・`creditOpen`・`titleOpen` は、真か偽だけ。`payoutTerms`・`payerTerms` は、1〜80 字。
   - `parseAkiraFlags(env: Record<string, string | undefined>)` — `{ open, realm, merchant }` を返す。`open` は `NOAH_AKIRA === 'on'`。`realm` は、`SKY_PAYMENTS_MODE === 'live'` かつ `NOAH_AKIRA_LIVE === 'approved'` の時だけ `'live'`、ほかは `'test'`。`merchant` は `NOAH_AKIRA_MERCHANT`（前後の空白を取って 1〜80 字。無ければ `null`）。
   - 環境変数を読むのは、後で作る `lib/noah-akira-server.ts` だけ。この file は、渡された値を読むだけにする。
2. `lib/noah-akira.ts` を作る。型と、決まった並びを書く。
   - `AKIRA_REALMS`・`AKIRA_LINE_KINDS`・`AKIRA_ENTRY_KINDS`・`AKIRA_MOVE_KINDS`・`AKIRA_STATEMENT_CAUSES`・`AKIRA_RAILS`: 下書きの SQL の CHECK と、同じ値・同じ順（`as const`）。
   - `akiraAccounts`: 口の名前を作る関数の組。`person(ownerId)`・`company`・`psp(rail)`・`holdStatement(id)`・`holdPayout(id)`・`holdDispute(statementId)`・`holdTitle(tradeId)`。`psp('akira_test')` は `'psp:akira_test'`、`psp('stripe_card')` と `psp('stripe_bank')` と `psp('stripe_connect')` は `'psp:stripe'`、`psp('bank_manual')` は `'bank:manual'`。
   - 入力の検査: `akiraAmount(value)`（1〜99,999,999 の整数。ほかは `NoahAgentError('金額を確かめてください。', 400)`）、`akiraMonth(value)`（`YYYY-MM`）、`akiraReference(value)`（3〜200 字）、`akiraLabel(value)`（1〜120 字）。
   - `akiraMonthOf(ms)`: 日本時間の暦の月（`YYYY-MM`）。`akiraMonthStart(month)`: その月の 1 日 0 時（日本時間）のミリ秒。
3. 式を作る。[設計書の 6 章](../../docs/noah/akira-payment-design.md#6-式) の書き方のとおりに作る。返す形は、見本の `expect` と同じにする。
   - `akiraAllocate(total, weights)` — 6.1。BigInt で計算する。`total` が負・整数でない、`weights` に負がある、`total` が 1 以上で `weights` の合計が 0 の時は `RangeError`。
   - `akiraPlanStatement(input)` — 6.2。
   - `akiraSplit(input)` — 6.3。`offsetMinor + collectMinor` が行の額の合計と違う時、`feeMinor` が 0 より小さいか `collectMinor` より大きい時は `RangeError`。返す物は `{ totalMinor, offsetMinor, collectMinor, feeMinor, rows, creatorsMinor, takeMinor, feeShareMinor, companyNetMinor }`。`rows` の 1 つは `{ id, amountMinor, cardPartMinor, feePartMinor, takeMinor, feeShareMinor, creatorNetMinor }`。
   - `akiraPayoutPlan(input)` — 6.4。率の分は、**切り捨てる**（`Math.floor`）。切り上げない（分担が、外の実費を超えないため。見本 O6）。
   - `akiraBrokerFee(priceMinor, bps, minMinor)` — 6.5。
   - `akiraCanCharge(input)` — 6.6 の表を、上から順に見る。入力は `{ open, restricted, kind, capMinor, usageThisMonthMinor, unpaidMinor, amountMinor, hasMethod, balanceMinor, offsetAllowed }`。3 行目と 4 行目は、`kind` が `'cloud_usage'` か `'agent_usage'` の時だけ見る。返す物は `{ ok: true }` か `{ ok: false, reason }`。
   - `akiraTestFee(collectMinor, bps)` — 試験用の決済会社の、見本の実費。`Math.round(collectMinor * bps / 10000)`。**この関数だけ、四捨五入を使ってよい。** 名前に `Test` を入れ、`live` の道から呼ばない。
4. 動きを作る関数を書く。[設計書の 5.3](../../docs/noah/akira-payment-design.md#53-出来事ごとの動き) の表の、上から順に、動きの並びを返す。0 円の動きは入れない。`seq` は 1 から。
   - `akiraHoldMoves({ realm, payer, statementId, offsetMinor })`
   - `akiraPaidMoves({ realm, payer, rail, statementId, lines, split })` — `lines` の 1 つは `{ id, kind, creatorOwnerId, titleTradeId }`。作者の分の行き先は、`titleTradeId` があれば `hold:title:<その番号>`、無ければ `person:<creatorOwnerId>`。
   - `akiraVoidMoves({ realm, payer, statementId, offsetMinor })`
   - `akiraRefundMoves({ realm, payer, rail, line, row })` — `row` は、入金の時の分け方の 1 行（`akiraSplit` の `rows` の 1 つ）。
   - `akiraPayoutHoldMoves`・`akiraPayoutPaidMoves`・`akiraPayoutFailedMoves`
   - 返す物は `{ moves, totalMinor }`。`totalMinor` は、動きの額の合計。動きの 1 つは `{ seq, kind, from, to, amountMinor, lineId }`。
5. 分け前レシートを作る関数 `akiraReceipt({ view, line, row, statement })` を書く。`view` は `'payer'` か `'creator'`。返す物は、画面に出す行の並び `{ key, amountMinor }[]`（文は返さない。文は画面が `t()` で出す）。
   - `'payer'`: `paid`（行の額）、`fromBalance`（残高から払った分 = 行の額 − `cardPartMinor`）、`fromCard`（`cardPartMinor`）、`toCreator`（`creatorNetMinor`）、`toCompany`（`takeMinor`）、`toPsp`（`feePartMinor`）。0 円の行も返す（画面が、出すかを決める）。
   - `'creator'`: `sold`（行の額）、`company`（`takeMinor`）、`pspShare`（`feeShareMinor`）、`receive`（`creatorNetMinor`）。買った人の ID は返さない。
6. テスト `tests/noah-akira.test.mjs` を作る。
   - 見本の 28 個を全部読み、下の表の呼び方で呼び、`deepEqual` で比べる。

     | `fn` | 呼び方 |
     | --- | --- |
     | `akiraAllocate` | `akiraAllocate(input.total, input.weights)` |
     | `akiraPlanStatement` | `akiraPlanStatement(input)` |
     | `akiraSplit` | `akiraSplit(input)` |
     | `akiraPayoutPlan` | `akiraPayoutPlan(input)` |
     | `akiraBrokerFee` | `akiraBrokerFee(input.priceMinor, input.bps, input.minMinor)` |

   - 決まった種（seed）の乱数で、2,000 通りを作り、次を確かめる（`Math.random` を使わない。同じ入力で同じ結果にする）。
     - `akiraAllocate`: 答えの合計が `total`。どの値も 0 以上。どの値も「元の分」か「元の分＋1」。
     - `akiraPlanStatement`: 繰り越しでない時、`offsetMinor + collectMinor` が合計と同じ。`collectMinor` は 0 か、`minChargeMinor` 以上。`offsetMinor` は、0 以上で、使える残高以下。
     - `akiraSplit`: 行ごとに `takeMinor + feeShareMinor + creatorNetMinor` が行の額と同じ。`cardPartMinor` の合計が `collectMinor`。`feePartMinor` の合計が `feeMinor`。どの値も 0 以上。
     - `akiraPaidMoves`: 口ごとに「入った額 − 出た額」を足すと、全部の合計が 0。払う人の口の増減が 0。`psp` の口の増減が `−(collectMinor − feeMinor)`。`company` の増減が `companyNetMinor`。
     - `akiraRefundMoves`: 入金の動きと返金の動きを合わせると、作者の口の増減が `−feeShareMinor`、払った人の口の増減が「残高で払った分」になる。
   - 並びの確かめ: `AKIRA_LINE_KINDS`・`AKIRA_ENTRY_KINDS`・`AKIRA_MOVE_KINDS` が、`docs/contracts/noah-akira-v1.sql` の CHECK の中の値と、同じ集まりである事（SQL の file を読んで比べる）。
   - 決めた値の確かめ: `docs/contracts/noah-akira-v1.rules.json` を読み、`AKIRA_DECIDED` が、その `rules` と `deepEqual` で同じである事（鍵の数も 25 で同じ）。`takeBps` が `SKY_MARKETPLACE_COMMISSION_BPS` と同じである事。**この試験が落ちた時は、コードの方を `rules.json` に合わせる。`rules.json` を、自分で書き換えない。**
   - 設定の確かめ: 何も渡さない時、`AKIRA_DECIDED` と同じ（`capDefaultMinor` が 3000、`graceDays` が 14、`retryDays` が `[3, 7]`、`payoutMinMinor` が 3000、`brokerFeeBps` が 300、`bankFromMinor` が 50000）。その時も、`payoutOpen`・`creditOpen`・`titleOpen` は `false`、`instantRail` は `'akira_test'`。`{"payoutOpen":true}` を渡すと、`payoutOpen` だけが変わる。壊れた JSON・知らない鍵・範囲の外では、`AKIRA_CLOSED` と同じになり、`invalid: true`（`capMaxMinor` が 0、`payoutOpen` が `false`）。`parseAkiraFlags({})` が `{ open: false, realm: 'test', merchant: null }`。`SKY_PAYMENTS_MODE=live` だけでは `realm` が `'test'` のまま。
   - `akiraCanCharge`: 6.6 の表の 6 行を、1 行ずつ。月額（`kind: 'plan'`）は、月の上限が 0 でも、上限を超えていても、3 行目と 4 行目で止まらない事。入金になった分も、月の上限に数える事（`usageThisMonthMinor` が上限と同じ時、1 円でも `cap_exceeded`）。
   - `akiraMonthOf`: 月の境（日本時間の月末 23:59:59 と、次の月の 0:00:00）で、定期便の `teikibinMonthOf` と同じ答えになる事。
7. 検査を全部動かす。記録を直す。

## 受け入れ条件

- 見本の 28 個が、全部同じ答えになる。
- `AKIRA_DECIDED` が、`docs/contracts/noah-akira-v1.rules.json` の `rules` と同じ。
- 手順 6 の確かめが全部通る。今ある買い切りのテスト 3 本が、変わらず通る。
- `lib/noah-akira.ts` と `lib/noah-akira-config.ts` が、通信（`fetch`）・DB・環境変数・今の時刻（`Date.now`）を使っていない。
- コードの中に、率・額・日数の数字が、`AKIRA_DECIDED` と `AKIRA_CLOSED` の外に無い（50 円の最小の額は `minChargeMinor` から読む）。
- `git diff origin/main -- docs/contracts/noah-akira-v1.rules.json lib/sky-marketplace-policy.ts` が空。

## やらない事

- 保存（D1）と入口（次の [task 211](211-akira-ledger-store.md)）。
- 見本の file と、決めた値の file を書き換える事（指示書の R6・G3）。
- 売り買いの率を変える事（[task 220](220-akira-rate-switch.md)。本人の一言の後だけ）。
- 不審請求・名義の動きを作る関数（[task 213](213-akira-stripe-collection.md)・[task 217](217-akira-title-trade.md) で足す）。
