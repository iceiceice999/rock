# 213 — アキラ決済: 決済会社の集金（支払い方法の登録・後払い・今すぐ払う・通知・未払い）

進め方は [Codex への指示書](../../docs/noah/akira-payment-codex-playbook-20261205.md) の 9 章。止まる条件は 6 章。先に [task 211](211-akira-ledger-store.md)。決済会社のテスト環境（`sk_test_` の鍵）が無い時は、偽の相手で最後まで作り、「テスト環境待ち」と書きます（指示書の R9）。

## 目的

月の明細と、しきい値の明細を、決済会社（Stripe）で集金できるようにする。利用者は、支払い方法（カード）を 1 回登録する。明細ができたら、登録したカードへ請求する。カードが通らない時は、利用者が画面で「今すぐ払う」を押して払う。入金は、決済会社の記録を読み直して確かめる。

**realm は `'test'` だけで作ります。** 使う鍵は `sk_test_`（か `rk_test_`）だけです。

## 今の状態（2026-12-05 に確かめた）

- 通信の部品は `shared/stripe.mjs`（`stripeRequest`・`verifyStripeSignature`）。`stripeRequest` は、失敗の時に、決済会社の答えの本文を返しません（`STRIPE_HTTP_ERROR` と HTTP の番号だけ）。だから、失敗の理由は、番号で読み直して知ります。
- 買い切りの Stripe の道は `lib/sky-stripe.ts`。API の版は `SKY_STRIPE_API_VERSION`。行き先の URL を確かめる `validateStripeRedirect` の考え方（決済会社の画面の URL は、決まった host だけを通す）を、同じにします。
- 設定は、今ある `SKY_PAYMENTS_MODE`・`SKY_STRIPE_SECRET_KEY`・`SKY_PAYMENT_ORIGIN` を使います。通知の署名の鍵だけ、新しい `NOAH_AKIRA_STRIPE_WEBHOOK_SECRET` です。
- 本番では、通知の入口に、決済会社が名前なしで届ける必要があります（今ある注意: [sky-network-economy.md](../../docs/sky-network-economy.md) の「Stripe署名Webhookの匿名到達も配備先で確認する」）。この確かめは、本人の紙（[task 218](218-akira-go-live.md)）に入れます。

## 先に読むファイル（この順）

1. [設計書](../../docs/noah/akira-payment-design.md) の 4.2・4.6・5.3（不審請求の 3 行）・8 章（全部）・13 章。
2. `shared/stripe.mjs`（全部）。
3. `lib/sky-stripe.ts` の `readSkyStripeConfig`・`validateStripeRedirect`・`validateIdempotencyKey`・`createCheckout`・`retrievePaymentIntent`。
4. `lib/sky-commerce.ts` の `sync()` と `webhook()`（戻りの URL を信じず、読み直して決める書き方）。
5. `lib/sky-linux-billing.ts` の 1〜120 行（`stripeRequest` の使い方と、答えの確かめ方）。
6. Stripe の資料（固定している版）: 「支払い方法を保存して後で請求する」「Checkout の setup モード」「PaymentIntent の作成と確定」「Refund」「不審請求の通知」。**形が設計書の 8 章と違う時は、資料に合わせ、違いを報告に書く**（指示書の R4）。
7. [task 211](211-akira-ledger-store.md) で作った store と入口。

## 触ってよい所・触らない所

- 触ってよい: `lib/noah-akira-stripe.ts`（新しく作る。決済会社との通信だけ）、`lib/noah-akira-collect.ts`（新しく作る。集金の進め方）、`lib/noah-akira-store.ts`・`lib/noah-akira-api.ts`・`lib/noah-akira-server.ts`（足す）、`lib/noah-akira.ts`（不審請求の動きの関数を足す）、`app/api/noah/akira/webhook/route.ts`（新しく作る）、`tests/noah-akira-stripe.test.mjs`・`tests/noah-akira-collect.test.mjs`（新しく作る）、`docs/noah/akira-stripe-test-sheet.md`（新しく作る。本人へ渡す紙）、記録の 3 つ。
- 触らない: `shared/stripe.mjs`、`lib/sky-stripe.ts`、`lib/sky-commerce*.ts`、移行。

## 手順

1. `lib/noah-akira-stripe.ts` に `akiraStripe(config, fetcher)` を作る。全部の呼び出しに、`Stripe-Version` と、下の冪等キーを付ける。答えは、番号の形（`cus_`・`cs_`・`pi_`・`pm_`・`re_`）、`livemode`、額、通貨（`jpy`）を確かめてから返す。確かめに落ちたら、`SkyPaymentError('決済サービスとの通信に失敗しました。時間をおいてもう一度お試しください。', 502)`。

   | 関数 | 呼ぶ物 | 冪等キー |
   | --- | --- | --- |
   | `ensureCustomer(ownerScope)` | `POST /v1/customers`。`metadata[akira_owner]` に、本人の印（`ownerScopeFor` の答え）だけを入れる。名前・メール・本人の ID を送らない | `akira-customer:<realm>:<本人の印>` |
   | `setupCheckout({ customer, returnTo })` | `POST /v1/checkout/sessions`。`mode=setup`・`customer`・`currency=jpy`・`payment_method_types[0]=card`・`locale=ja`・`metadata[akira_purpose]=method`。戻りの URL は `SKY_PAYMENT_ORIGIN` の下だけ | `akira-setup:<realm>:<本人の印>:<回>` |
   | `readSetup(sessionId)` | `GET /v1/checkout/sessions/<id>` に `expand[0]=setup_intent.payment_method`。返す物は `{ complete, customer, methodRef, label }`。`label` は「ブランド 末尾 4 桁」（例: `Visa 4242`）。カードの番号・有効期限は返さない | — |
   | `createPayment({ statementId, attempt, amountMinor, customer, methodRef })` | `POST /v1/payment_intents`。`amount`・`currency=jpy`・`customer`・`payment_method`・`confirm=false`・`metadata[akira_statement]`・`metadata[akira_realm]`・`metadata[akira_attempt]` | `akira-collect:<明細>:<回>` |
   | `confirmOffSession(paymentRef)` | `POST /v1/payment_intents/<id>/confirm` に `off_session=true` | `akira-confirm:<明細>:<回>` |
   | `payCheckout({ statementId, attempt, amountMinor, customer, label, save })` | `POST /v1/checkout/sessions`。`mode=payment`・`customer`・`line_items[0]`（`price_data` の `currency=jpy`・`unit_amount`・`product_data[name]`）・`payment_intent_data[metadata]`（上と同じ 3 つ）・`client_reference_id`・`locale=ja`。`save` が真の時だけ `payment_intent_data[setup_future_usage]=off_session` | `akira-checkout:<明細>:<回>` |
   | `readPayment(paymentRef)` | `GET /v1/payment_intents/<id>` に `expand[0]=latest_charge.balance_transaction`。返す物は `{ status, amountMinor, receivedMinor, currency, livemode, statementId, attempt, feeMinor, refundedMinor, disputed, failure }`。`feeMinor` は `balance_transaction.fee`。まだ無い時は `null` | — |
   | `readCheckout(sessionId)` | `GET /v1/checkout/sessions/<id>` に `expand[0]=payment_intent`。返す物は `{ status, paymentRef, statementId }` | — |
   | `refund({ lineId, paymentRef, amountMinor })` | `POST /v1/refunds` に `payment_intent`・`amount` | `akira-refund:<行>` |

2. 支払い方法の登録を作る（`lib/noah-akira-collect.ts` と入口）。
   1. 利用者の POST `method.start`: 入力に、同意の印 `agreed: true` と、文の版 `terms`（`rules.payerTerms` と同じ値）と、月の上限 `capMinor`（0〜`rules.capMaxMinor` の整数。無い・範囲の外は 400）が要る。月の上限は、利用者が自分で決める物です（[決定の記録の 3.4](../../docs/noah/akira-payment-decisions-20261206.md#34-問-5-月の上限最初に見せる値は-3000-円一番上は-30000-円)）。`capMinor` は、この時に `saveSettings` で保存する。違えば 409「同意の文が新しくなりました。画面を更新して、もう一度確かめてください。」。`ensureCustomer` → `setupCheckout` → URL を返す。`payer_ref` を保存する。
   2. 利用者が戻った後の GET（引数なし）で、進行中の登録があれば `readSetup` で読み直す。`complete` で、`customer` が保存した `payer_ref` と同じ時だけ、`method_ref`・`method_label`・`payer_terms`・`payer_agreed_at` を保存する。戻りの URL の値では、保存しない。
   3. 利用者の POST `method.remove`: まだ入金になっていない額（`open`・`billed` の行）がある時は 409「まだ払っていない利用があります。支払いの後に、もう一度お試しください。」。無ければ、`method_ref`・`method_label`・`payer_terms`・`payer_agreed_at` を消す。
3. 後払いの集金を作る。`collectStatement(statementId)`:
   1. 明細が `open` か `past_due` で、`collect_minor` が 50 以上で、その人に `method_ref` がある事を確かめる。無ければ、明細を `past_due` にして、`{ needs: 'pay_now' }` を返す。
   2. `startCollection(明細, { rail: 'stripe_card', presence: 'off_session' })`。
   3. `createPayment` → 答えの番号を、集金の `provider_ref` に保存する。**確定の前に、必ず保存する。**
   4. `confirmOffSession`。成功・失敗・時間切れのどれでも、次に `readPayment` で読み直す。
   5. 読み直した結果で決める（下の表）。

   | 読み直した結果 | する事 |
   | --- | --- |
   | `status` が `succeeded`、額と通貨と realm と明細の番号が同じ、`feeMinor` がある | `settleCollection(succeeded, feeMinor)` |
   | `succeeded` だが `feeMinor` がまだ無い | 集金を `unknown` にする。後で読み直す（R14） |
   | `requires_payment_method`・`requires_action`・`canceled` | `settleCollection(failed, failure)`。`failure` は、決めた印だけ（`authentication_required`・`card_declined`・`expired_card`・`other`）。決済会社の文を保存しない |
   | `processing`・読めない・通信の失敗 | 集金を `unknown` にする。送り直さない（R18） |
   | 額・通貨・realm・明細の番号のどれかが違う | 何も書かない。集金を `unknown` にして、`console.error('[noah-akira] payment_mismatch')`（番号と額を出さない）。運営の一覧に出す |

4. 「今すぐ払う」を作る。利用者の POST `pay`:
   1. 自分の明細で、`open` か `past_due` で、進行中の集金が無い事を確かめる。進行中の集金（`requested`・`unknown`）がある時は、先に読み直す。
   2. `startCollection(明細, { rail: 'stripe_card', presence: 'on_session' })` → `payCheckout` → `session_ref` を保存 → URL を返す。
   3. 戻った後の GET `?statement=<番号>` で、進行中の集金があれば、`readCheckout` → `readPayment` で読み直し、手順 3 の表で決める。Checkout が `expired` の時は `settleCollection(canceled)`。
5. 期限と、やり直しを作る。運営の POST `collect.due`（審査者だけ）は、1 回に 100 件まで、次の順に進める。定期の呼び出し（cron）は、この作業票では足さない。
   1. `unknown` の集金を、読み直す。
   2. `open` で、集金が 50 以上の明細を、`collectStatement` に渡す。
   3. `past_due` の明細のうち、最初の失敗から `rules.retryDays` の日数がたち、まだその回をやり直していない物を、`collectStatement` に渡す。
   4. `past_due` で、`due_at` を過ぎた明細の人に、`restricted_at` と `restricted_reason = 'past_due'` を付ける。
   5. 入金になった人の `restricted_at` は、`settleCollection(succeeded)` の中で消す（`restricted_reason` が `'past_due'` の時だけ）。
6. 通知の入口 `POST /api/noah/akira/webhook` を作る。
   1. 本文をそのまま読み（256 KiB まで）、`verifyStripeSignature(raw, 署名, NOAH_AKIRA_STRIPE_WEBHOOK_SECRET)`。落ちたら 400。
   2. `livemode` が realm と違う通知は、何もせずに `{ received: true }`。
   3. 通知の中身を信じずに、番号で読み直す。同じ通知が 2 回来ても、結果が変わらないようにする。守り方は、集金と取引の一意の決まり（同じ明細の成功は 1 つ。同じ reference の取引は 1 つ）。通知の番号を保存する表は、足さない。
   4. 通知の種類ごと: `checkout.session.*` と `payment_intent.*` は、`metadata[akira_statement]` から明細を読み、手順 3 の表で決める。`metadata` に `akira_statement` が無い通知は、何もしない（ほかの道の通知のため）。`charge.refunded` は、手順 8。`charge.dispute.*` は、手順 9。
   5. 答えは、いつも `{ received: true }`（署名の失敗を除く）。
7. 明細を作った後に、すぐ集金を始める道を足す。`addLine` がしきい値の明細を返した時と、`closeMonth` が明細を作った時は、集金を始めない（[task 211](211-akira-ledger-store.md) のまま）。集金は `collect.due` が始める。理由: 行を足す道（利用の最中）で、決済会社の通信を待たせないため。
8. 返金を作る。運営の POST `refund`（審査者だけ。入力は行の番号と理由）:
   1. 行が `paid` である事。入金の取引の `plan` から、その行の分け方と、カードで払った分（`cardPartMinor`）を読む。
   2. カードで払った分が 1 以上なら、決済会社の `refund`（額は `cardPartMinor`）。答えを読み直し、成功を確かめる。結果が分からない時は、何も書かずに 409「返金の結果を確かめています。」。
   3. 返金の取引（`akiraRefundMoves`）を書き、行を `refunded` にする。
9. 不審請求を作る（[設計書の 4.6・5.3](../../docs/noah/akira-payment-design.md#46-不審請求チャージバック)）。
   1. `lib/noah-akira.ts` に `akiraDisputeOpenMoves`・`akiraDisputeWonMoves`・`akiraDisputeLostMoves` を足す。
   2. `charge.dispute.created`: 明細を読み、`dispute_open` の取引を書く。手数料の額は、決済会社の記録（不審請求の `balance_transactions` の `fee` の合計）から読む。読めない時は、手数料の動きを入れずに書き、運営の一覧に「手数料の額が未確認」と出す。
   3. `charge.dispute.closed`: 読み直した `status` が `won` なら `dispute_won`、`lost` なら `dispute_lost` の取引を書き、その明細の行を `refunded` にし、その人に `restricted_at`（`restricted_reason = 'dispute_lost'`）を付ける。
   4. 預かっている間、その作者の払い出しが、預かった分だけ減る事（残高が減っているので、自然にそうなる）を、テストで確かめる。
10. テストを作る。決済会社は、テストの中の偽の `fetch`（番号ごとに、決めた答えを返す）にする。見る事:
    - **登録。** `method.start` が、同意の印と版が無いと 409。`capMinor` が無い・30,001 以上だと 400。保存した月の上限が、次の GET で返る。`readSetup` が `complete` の時だけ保存する。`customer` が違う答えでは保存しない。保存した物に、カードの番号が無い。
    - **後払いの成功。** 見本 P4 の明細（1,493 円。実費 54）で、`collectStatement` の後、残高が [task 211](211-akira-ledger-store.md) の一周と同じ。`psp:stripe` が −1,439。
    - **確定の前に番号を保存。** `confirmOffSession` を時間切れにしても、集金に `provider_ref` があり、状態は `unknown`。`collect.due` で読み直すと、入金になる。請求は 1 回だけ（偽の相手が、`createPayment` を 1 回しか受けていない）。
    - **カードが通らない。** `requires_payment_method` の答えで、明細が `past_due`、行は `billed`、残高は変わらない。`pay` で払うと、入金になる。
    - **やり直しと期限。** 決めた値（`retryDays` は `[3, 7]`、`graceDays` は 14。設定を渡さなくても、この値で動く）で、最初の失敗の 3 日後・7 日後に 1 回ずつやり直す。8 日後にもう一度 `collect.due` を呼んでも、3 回目は無い。明細を作ってから 14 日（`due_at`）を過ぎると `restricted_at` が付く。入金で消える。止められている間、新しい行が `payment_required` で足せない。
    - **実費が後から来る。** `feeMinor` が `null` の間は、明細が入金にならない。次の読み直しで入る。
    - **食い違い。** 額・通貨・`livemode`・明細の番号が違う答えでは、何も書かない。
    - **通知。** 署名が違うと 400。同じ通知を 3 回送っても、取引は 1 つ。`akira_statement` の無い通知は、何もしない。通知の本文の額が偽でも、読み直した額で決まる。
    - **戻りの URL。** 戻りの URL に `paid=1` のような値を付けても、読み直しの結果でしか入金にならない。
    - **返金。** 見本 P5 の明細の、作者 A の行（500 円。カードで払った分 299）を返金すると、決済会社へ 299 円の返金を 1 回頼み、払った人の残高が 201 増え、作者 A の残高が 500 減る（489 から −11）。全部の合計が 0。
    - **不審請求。** 来た時、作者と会社の分が預かり口に移り、`psp:stripe` が集金の額と手数料の分だけ動く。勝ちで戻る。負けで、行が `refunded`、払った人が止まる。どちらの後も、預かり口の残りが 0。全部の合計が 0。
    - **鍵。** `sk_live_` の鍵では、`akiraStripe` が作れない（設定のエラー）。ログに、鍵・番号・額・決済会社の文が出ていない。
11. 本人へ渡す紙 `docs/noah/akira-stripe-test-sheet.md` を書く。決済会社のテスト環境で確かめる手順（鍵を入れる所、通知の送り先を足す所、テストのカードで登録 → 後払い → カードが通らない時 → 今すぐ払う → 返金、の順）。1 手順に 1 つの動作。期待する見え方と、うまくいかない時に見る所を書く。鍵の値は書かない。
12. テスト環境の鍵が作業場所にある時は、手順 11 の紙のとおりに、自分で一周する。結果を報告に書く。無い時は「テスト環境待ち」と書く。
13. 検査を全部動かす。記録を直す。

## 受け入れ条件

- 手順 10 のテストが全部通る。task 210〜212 のテストと、今ある買い切りのテスト 3 本が、変わらず通る。
- 決済会社へ送る所の全部に、冪等キーがある。請求・返金を、同じ出来事で 2 回送る道が無い。
- カードの番号・有効期限・名前・メールを、Noah の DB とログに持っていない。
- `shared/stripe.mjs` と `lib/sky-stripe.ts` を変えていない。`npm run -s shared:check` が通る。

## やらない事

- 払い出し（[task 214](214-akira-payout.md)）。買い切りを決済会社で集金する事（[task 219](219-akira-instant-stripe.md)）。
- Stripe の Billing・Invoicing・Off-Session Payments API（preview）・PayPay を使う事。
- 銀行振込（`customer_balance`）。名義の仲介の手数料で要るので、[task 217](217-akira-title-trade.md) で足す。
- 定期の呼び出しを足す事。足したい時は、報告の「本人に聞く事」に書く。
- 一部だけの返金。
