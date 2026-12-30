# 219 — アキラ決済: 買い切りを、相殺と決済会社のテスト環境で通す

進め方は [Codex への指示書](../../docs/noah/akira-payment-codex-playbook-20261205.md) の 9 章。止まる条件は 6 章。先に [task 212](212-akira-instant-purchase.md)・[213](213-akira-stripe-collection.md)・[215](215-akira-money-screens.md)。決済会社のテスト環境（`sk_test_` の鍵）が無い時は、偽の相手で最後まで作り、「テスト環境待ち」と書きます（指示書の R9）。

## 目的

Agent の買い切りで、次の 2 つをできるようにする。

1. **相殺。** 買う人に受け取り残高があり、相殺を止めていない時は、先に残高から払う。
2. **残りを、カードで集金する。** 残りの額を、決済会社（Stripe）のテスト環境で仮売上にし、Agent へつながったら確定、つながらなければ取り消す。

買い切りの決まり（仮売上 → 接続 → 確定か取消。R12）は、変えません。変わるのは、アキラ決済の道（`local` が真の分岐）の「仮売上」と「確定」の中身です。今は、作り物の決済会社（`akira_test`）で、お金の動きを見本の数で書いています（[task 212](212-akira-instant-purchase.md)）。この作業票で、設定 `instantRail` が `'stripe_card'` の時だけ、上の 2 つに切り替えます。**既定は `'akira_test'`（今と同じ）。realm は `'test'` だけ。**

## 今の状態（2026-12-05 に確かめた）

- アキラ決済の買い切りは `lib/sky-commerce.ts` の `local` の分岐。`checkout()` が `akira.authorize(order)`（注文に `akira-payment:<注文>` の印を付ける）、`sync()` が `akira.settle(order, connectOrder)`（接続 → 確定か取消。30 分を過ぎると期限切れ）を呼びます（`lib/sky-akira-payments.ts`）。
- アキラ決済の道が動くのは、今は 2 か所だけです。手元の開発の場所（`readAkiraSandbox`。`SKY_PAYMENTS_PROVIDER=akira`・`SKY_PAYMENTS_MODE=test`・origin が localhost）と、決まった 1 つの Agent だけのデモ（`handleSkyCommerce` の `hosted`）。**この条件は、変えません。**
- 注文の状態を変える `recordAkira` は、接続の結果の記録（`akira-connect:<注文>`）がある時だけ、確定・取消を書きます。だから、`connectOrder` を 2 回呼んでも、結果は同じです。
- Stripe の道（`local` が偽）には、もう「接続してから確定」があります（`createCheckout` の `connectBeforeCapture`、`capturePaymentIntent`、`cancelPaymentIntent`）。この道は、作者の受取先へ、その場で分ける形（destination charge）です。**この道は、触りません。**
- 買う画面（`components/sky-commerce.tsx` の `checkout()`）は、答えに `url` があれば、決済会社の画面へ移ります（行き先は `checkout.stripe.com` だけを通す）。`authorized` があれば、その場で接続へ進みます。

## 先に読むファイル（この順）

1. [設計書](../../docs/noah/akira-payment-design.md) の 4.1・4.3・4.5・5.3（明細の 3 行と、返金の行）・6.2・7 章の R9・R10・R12・R14・R18・8 章（「その場の支払い」の行）・9 章（`instantRail`）・12 章の J16。
2. `lib/sky-commerce.ts` の `checkout`・`sync`・`reconcile`・`refund`・`handleSkyCommerce`。`lib/sky-akira-payments.ts`（全部）。`lib/sky-commerce-store.ts` の `recordAkira`。
3. `lib/sky-stripe.ts` の `createCheckout`（仮売上の付け方）・`capturePaymentIntent`・`cancelPaymentIntent`（形の手本。呼ばない）。
4. [task 212](212-akira-instant-purchase.md) の `lib/noah-akira-purchase.ts`、[task 213](213-akira-stripe-collection.md) の `lib/noah-akira-stripe.ts`・`lib/noah-akira-collect.ts`。
5. `components/sky-commerce.tsx` の 150〜190 行（`checkout()` と、買う前の箱）。
6. Stripe の資料（固定している版）: 「Checkout で、後から確定する（`capture_method=manual`）」「PaymentIntent の確定（capture）と取り消し」「Checkout の期限切れ（expire）」。

## 触ってよい所・触らない所

- 触ってよい: `lib/noah-akira-purchase.ts`（足す）、`lib/noah-akira-stripe.ts`（手順 2 の 3 つの関数を足す）、`lib/noah-akira-store.ts`・`lib/noah-akira-api.ts`・`lib/noah-akira-config.ts`・`lib/noah-akira-collect.ts`（足す）、`lib/sky-commerce.ts`（手順 4 の 3 か所だけ）、`lib/sky-akira-payments.ts`（`HOLD_MS` に `export` を付ける 1 語だけ）、`components/sky-commerce.tsx`（手順 7 の 1 行）、`tests/noah-akira-instant.test.mjs`（新しく作る）、`docs/noah/akira-stripe-test-sheet.md`（買い切りの手順を足す）、記録の 3 つ。
- 触らない: `readAkiraSandbox` の条件、`handleSkyCommerce` の `hosted` の条件、Stripe の道（`local` が偽の分岐）、`lib/sky-stripe.ts`、`lib/sky-commerce-store.ts`、今あるテストの期待値。

## 手順

1. 設定 `instantRail` は、もう決めた値の file にあります（`'akira_test'`）。値は変えません。この作業票の道は、試験の上書きで `'stripe_card'` にした時だけ動きます。デモ（`hosted`。設定に `packageKey` がある時）では、設定が何でも `'akira_test'` として動かす。
2. `lib/noah-akira-stripe.ts` に、3 つの関数を足す。形は、固定している版の資料で確かめる（指示書の R4）。

   | 関数 | 呼ぶ物 | 冪等キー |
   | --- | --- | --- |
   | `capture(paymentRef, { statementId, attempt, amountMinor })` | `POST /v1/payment_intents/<id>/capture` に `amount_to_capture` | `akira-capture:<明細>:<回>` |
   | `cancel(paymentRef, { statementId, attempt })` | `POST /v1/payment_intents/<id>/cancel` | `akira-cancel:<明細>:<回>` |
   | `expireCheckout(sessionId, { statementId, attempt })` | `POST /v1/checkout/sessions/<id>/expire` | `akira-expire:<明細>:<回>` |

   - `payCheckout` に、引数 `hold: true` を足す。真の時だけ `payment_intent_data[capture_method]=manual` を付ける。
   - Checkout の `metadata` に、`order_id` を入れない（今ある買い切りの通知の入口が、アキラ決済の Checkout を自分の注文と読まないため）。
3. `lib/noah-akira-purchase.ts` の、[task 212](212-akira-instant-purchase.md) で作った `noahAkiraPurchaseHook` の答えに、`instant` を足す。`rules.instantRail` が `'stripe_card'` で、`akiraStripe` が作れる時（テストの鍵がある時）だけ値がある。それ以外は `null`（task 212 の動きのまま）。中身は 3 つの関数です。
   1. `instant.start(order)` — 買うボタンを押した時。
      1. 行を足す（`purchasePaid` と同じ中身。`reference` は `'order:' + order.id`。`instant: true`）。会社の分が、注文の `commissionMinor` と同じ事を確かめる（task 212 の手順 1 の 2）。
      2. その行だけの明細を作る（`formStatement({ cause: 'instant', lineIds })`）。**ここで相殺を使う。** 相殺の額と集金の額は `akiraPlanStatement` が決める。相殺が 1 円以上なら、預かりの取引が、同じ batch で書かれる。
      3. 集金の額が 0 円（残高だけで払う）: `{ url: null }` を返す。
      4. 集金の額が 50 円以上: `startCollection(明細, { rail: 'stripe_card', presence: 'on_session' })` → `payCheckout({ …, hold: true })` → `session_ref` を保存 → `{ url }` を返す。戻りの URL は、購入履歴の画面（注文の番号つき）。
      5. 同じ注文でもう一度呼ばれた時: 今の明細と集金を読む。カードの画面がまだ開いていれば、同じ URL を返す。閉じていれば（期限切れ）、集金を `canceled` にして、次の回の集金を作る。行と明細は、作り直さない。
   2. `instant.sync(order, { akira, connectOrder })` — 購入履歴の読み直し（`sync`）の時。下の表を、上から順に見る。

      | # | 注文 | 帳簿 | する事 |
      | --- | --- | --- | --- |
      | 1 | `pending`、作ってから 30 分以内 | 集金が `requested`（カードの画面が、まだ終わっていない） | 決済会社を読み直す。仮売上（`requires_capture`。確定できる額が、集金の額と同じ。通貨・realm・明細の番号が同じ）になっていれば、集金を `authorized` にして、2 へ。なっていなければ、注文をそのまま返す（接続は、呼ばない） |
      | 2 | `pending`、30 分以内 | 集金が `authorized`、または、集金が要らない（相殺だけ） | `akira.authorize(order)`（まだなら）→ `akira.settle(order, 接続と確定)`。「接続と確定」は、下の手順 3 の 3 |
      | 3 | `pending`、30 分を過ぎた | 何でも | `akira.authorize(order)`（まだなら）→ `akira.settle(order, …)`。`settle` が、接続を呼ばずに期限切れにする。続けて 4 か 5 を見る |
      | 4 | `expired`・`failed` | 明細が `paid` でない | 片付ける。決済会社を読み直す。カードの画面が開いていれば閉じる（`expireCheckout`）。仮売上があれば取り消す（`cancel`）。読み直して、取り消しを確かめる → `settleCollection(canceled)` → `voidStatement`（預かった残高が戻る）→ 行を `void` にする。**読み直して、もう確定（`succeeded`）になっていた時は、取り消さずに、入金を書いてから 5 へ** |
      | 5 | `expired`・`failed`・`refunded` | 行が `paid` | 行を返金する（[task 213](213-akira-stripe-collection.md) の手順 8 と同じ関数。カードの分は決済会社で返金し、残高の分は残高へ戻す） |
      | 6 | `paid` | 行が `paid` | 何もしない |
      | 7 | `paid` | 行が `paid` でない（確定の途中で止まった） | 確定の続きを書く（`capture` は同じ冪等キーなので、2 回呼んでも 1 回。読み直し → `settleCollection(succeeded)`） |

      - 30 分は、`lib/sky-akira-payments.ts` の `HOLD_MS` を読む（`export` を付ける）。数字を、もう 1 つ書かない。
   3. 「接続と確定」（`akira.settle` に渡す関数）:
      1. `connectOrder(order)` を呼ぶ。
      2. 答えが `'connected'`: 集金が要る時は `capture` → `readPayment` で読み直す → `succeeded` で、額・通貨・realm・明細の番号が同じで、実費がある事を確かめる → `settleCollection(succeeded, 実費)`。集金が要らない時は `payByBalance`。**帳簿に入金を書き終わってから**、`'connected'` を返す。
      3. 確定の結果が分からない・実費がまだ読めない時は、`SkyPaymentError('支払いの確認を待っています。少し待ってから、購入履歴を開いてください。', 503)` を投げる。注文は `pending` のまま残り、次の読み直しで、同じ所から続く（R18。`capture` は同じ鍵。`connectOrder` は、記録した結果を返す）。
      4. 答えが `'declined'`: `cancel`（仮売上がある時）→ 読み直して確かめる → `settleCollection(canceled)` → `voidStatement` → 行を `void`。それから `'declined'` を返す。
      5. それ以外の答えは、そのまま返す（`settle` が 503 にする。今と同じ）。
4. `lib/sky-commerce.ts` の 3 か所を直す（`local` の分岐の中だけ）。
   - `checkout()` の `if (local) {` の最初に足す。

     ```ts
     if (ledger?.instant) {
       const started = await ledger.instant.start(order);
       if (started.url) return { url: started.url, orderId: order.id };   // カードの画面へ。戻った後は、購入履歴の読み直しが続きを進める
     }
     ```
     `started.url` が `null`（残高だけで払う・もう仮売上がある）の時は、今ある `akira.authorize(order)` の行へ進む。
   - `sync()` の `if (local) {` を、`if (local && ledger?.instant) return ledger.instant.sync(order, { akira, connectOrder });` を先に見る形にする。その下は、task 212 のまま。
   - `refund()` の `local` の所は、task 212 のまま（`akira.refund` の後に `ledger.refunded`）。`ledger.refunded` の中身（`purchaseRefunded`）を、手順 5 に合わせる。
5. 返金を、カードの分に対応させる。`purchaseRefunded` は、行にカードで払った分がある時、[task 213](213-akira-stripe-collection.md) の手順 8 の関数（決済会社で返金 → 読み直し → 帳簿に `refund`）を呼ぶ。決済会社の返金の結果が分からない時は、帳簿に書かない。注文は、もう `refunded` になっているので、次の読み直し（手順 3 の 2 の表の 5）と、運営の `collect.due` が、続きを書く。
6. 片付けを、運営の `collect.due` に足す（[task 213](213-akira-stripe-collection.md) の手順 5 の最後）。きっかけが `instant` で、進行中（`open`・`collecting`）のまま、作ってから `HOLD_MS` の 2 倍を過ぎた明細を、1 回に 100 件まで読み、その注文に `instant.sync` と同じ表を当てる。買う人が、カードの画面を閉じて戻らなかった時に、預かった残高を戻すためです。
7. 買う前の箱に、払い方の内訳を出す（[task 215](215-akira-money-screens.md) の手順 5 の「払い方」の行）。
   - 入口に、読むだけの `GET /api/noah/akira?quote=<額>` を足す。返す物は `{ offsetMinor, collectMinor }`（`akiraPlanStatement` に、今の残高と、相殺の設定を入れた答え）。何も書かない。
   - 箱の「払い方」の行: `instantRail` が `'stripe_card'` の時は「残高から ○ 円・カードから ○ 円」。その下に、短く「実際の内訳は、買うボタンを押した時の残高で決まります。」。`'akira_test'` の時は、今のまま（「テスト取引（お金は動きません）」）。
   - `components/sky-commerce.tsx` の `checkout()` は、答えに `url` がある時、今ある Stripe の道と同じ移り方をする（もう、そうなっているかを読んで確かめる。なっていれば、変えない）。
8. 監査の `J16` を広げる。数える物は、「確定した注文に、入金になった行が無い数」と「返金した注文の行が、返金になっていない数」の合計。合格の値は 0。
9. テスト `tests/noah-akira-instant.test.mjs` を作る。決済会社は、偽の `fetch`。値段は 300 円（10%・実費は会社。見本 P3 の行）。実費は、偽の相手が返す数。見る事:

   | 場面 | 残高 | 相殺 | カード | 実費（偽） | 確定の後の残高 |
   | --- | --- | --- | --- | --- | --- |
   | a | 0 | 0 | 300 | 11 | 作者 270・`company` 19・`psp:stripe` −289・買った人 0 |
   | b | 100 | 100 | 200 | 7 | 作者 270・`company` 23・`psp:stripe` −193・買った人 0 |
   | c | 280 | 250 | 50 | 2 | 作者 270・`company` 28・`psp:stripe` −48・買った人 30 |
   | d | 500 | 300 | 0 | — | 作者 270・`company` 30・`psp:stripe` 0・買った人 200 |

   - **4 つの場面。** 表のとおりになる。どの場面も、全部の口の合計が 0、預かり口の残りが 0。場面 d は、決済会社を 1 回も呼ばない。
   - **順番。** 帳簿の入金が書き終わる前に、注文が `paid` にならない（確定の通信を失敗させると、注文は `pending` のまま。作者の残高は増えない）。
   - **つながらない。** 接続が `declined` の時、仮売上が取り消され、明細が `void`、行が `void`、預かった残高が戻る（場面 b なら、買った人の残高が 100 に戻る）。注文は `failed`。決済会社の確定（capture）は 0 回。
   - **カードの画面を閉じた。** 仮売上が無いまま読み直しても、接続を呼ばない。30 分を過ぎると注文が `expired`、片付けで、カードの画面が閉じられ、預かりが戻る。`collect.due` の片付けでも、同じ結果。
   - **確定の直後に期限が来た。** 確定と入金が書かれた後で、注文が `expired` になった時（時刻を進めて作る）、行が返金される。カードの分は、決済会社へ返金を 1 回頼む。買った人の残高が、元に戻る。
   - **途中で止まる。** 確定の後、帳簿の batch を失敗させる。注文は `pending`。もう一度読み直すと、確定の通信は同じ鍵（偽の相手が受けた確定は 1 回と数える）、帳簿に入金が入り、注文が `paid`。
   - **実費が後から来る。** 読み直した実費が `null` の間、503 で、注文は `pending`。次の読み直しで `paid`。
   - **2 回押す。** `checkout` を 3 回呼んでも、行・明細は 1 つ。開いているカードの画面の URL は、同じ物。
   - **食い違い。** 仮売上の額・通貨・`livemode`・明細の番号が違う答えでは、接続を呼ばない。何も書かない。
   - **返金。** 場面 b の返金: 決済会社へ 200 円の返金を 1 回。買った人の残高が 100。作者 0。`company` −7。`psp:stripe` 7。全部の合計が 0。決済会社の返金が分からない時は、帳簿に書かず、次の読み直しで続きが入る。`J16` が、続きの前は 1、後は 0。
   - **今ある通知の入口。** アキラ決済の Checkout の通知を、今ある買い切りの通知の入口（`commerce.webhook`）に入れても、注文が変わらない。
   - **既定は今のまま。** `instantRail` が無い時・`'akira_test'` の時・デモの時、`ledger.instant` が `null` で、task 212 のテストが、そのまま通る。
   - **Stripe の道は変わらない。** `local` が偽の時、`ledger.instant` が呼ばれない。
   - **監査。** 最後に、J1〜J11 と J16 が合格の値。
10. 本人へ渡す紙（`docs/noah/akira-stripe-test-sheet.md`）に、買い切りの手順を足す（テストのカードで買う → 残高がある時の内訳を見る → つながらない Agent で取り消しを見る → 返金）。
11. テスト環境の鍵が作業場所にある時は、紙のとおりに、自分で一周する。無い時は「テスト環境待ち」と書く。
12. 画面を、390 px と 1280 px で開いて確かめる。検査を全部動かす。記録を直す。

## 受け入れ条件

- 手順 9 のテストが全部通る。task 210〜215 のテストと、今ある買い切りのテスト 3 本が、変わらず通る。
- `git diff origin/main -- lib/sky-stripe.ts lib/sky-commerce-store.ts lib/sky-marketplace-policy.ts` が空。`lib/sky-akira-payments.ts` の差分が、`export` の 1 語だけ。
- 帳簿に入金を書く前に、注文を `paid` にする道が無い。注文が `paid` でないのに、カードの確定だけが残る道が無い（残った時は、返金で戻る）。
- `instantRail` の既定が `'akira_test'`。設定が無い時、買い切りの動きが、task 212 の後と同じ。
- `readAkiraSandbox` と `hosted` の条件を、変えていない（アキラ決済の道を、本番の場所で開けていない）。

## やらない事

- アキラ決済の買い切りを、本番の場所で開ける事。開けるには、`readAkiraSandbox` の条件・売り手の名義・法律の確かめが要ります。[task 218](218-akira-go-live.md) の紙に入れ、本人の許可の後に、別の作業票にします。
- 買い切りを、月の明細にまとめる事（本人が 2026-12-06 に「しない」と決めた。[設計書の 16 章](../../docs/noah/akira-payment-design.md#16-本人が決めた事とまだ待っている事) の問 2）。
- 一部だけの返金。PayPay・コンビニ払い。
- Stripe の道（destination charge）を、帳簿の道へ移す事。

## 作業記録（2026-12-29）

手順 1〜9 と 12 を作った。`lib/noah-akira-instant.ts`（新しい）に、買い切りの始め・読み直し・返金・片付けを置いた。設定 `instantRail` の既定は `akira_test` のままで、開けない限り、今までの買い切りと同じ動き。**テスト環境待ち**（手順 11。この作業場所に `sk_test_` の鍵が無い）。

この票と違う形にした所:

- 手順 9 の表の残高は、昔の率（会社 10%・実費は会社）の数。2026-12-11 の決定（会社 0%・実費は受け取る側）で計算し直した。300 円の時の作者は、場面 a 289・b 293・c 298・d 300。
- 取り消しの関数は、今ある `cancelPayment`・`expireCheckout` を使った。足したのは、確定（`capturePayment`）と、`payCheckout` の `hold`。
- 決済会社の型（`lib/noah-akira-provider.ts`）に、確定できる額と、まだ開いている画面の URL を足した。
- 監査の `J16` に、「期限切れ・失敗の注文なのに、行が入金のまま」の数も足した。

気になる所（本人が決める事）: 確定した直後に期限が切れて返金になった時、決済会社が返さない実費（例: 7 円）は、今の返金の決まりのとおり、作者が持つ。作者のせいではないので、会社が持つ形に変える事もできる。
