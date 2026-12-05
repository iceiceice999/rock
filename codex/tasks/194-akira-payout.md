# 194 — アキラ決済: 払い出し（預かり・月 1 回・最低額 3,000 円・実費の表示と同意・送金・運営の振込の記録）

進め方は [Codex への指示書](../../docs/noah/akira-payment-codex-playbook-20261205.md) の 9 章。止まる条件は 6 章。先に [task 191](191-akira-ledger-store.md)。[task 193](193-akira-stripe-collection.md) の `lib/noah-akira-stripe.ts` があれば、そこへ足します。無ければ、この作業票で同じ file を作ります。決済会社のテスト環境が無い時は、偽の相手で最後まで作ります（指示書の R9）。

## 目的

作者の受け取り残高を、月に 1 回、銀行口座へ払い出せるようにする。払う前に預かり口へ移し、同じお金を 2 回使わせない。払い方は 2 つ（決済会社の受取先への送金・運営の銀行振込の記録）。**既定は閉（`payoutOpen` が偽）。realm は `'test'` だけで作ります。**

本人の決定（2026-12-06。[決定の記録の 3.2・3.7](../../docs/noah/akira-payment-decisions-20261206.md#32-問-3-払い出しの実費は受け取る人が持つ最低額は-3000-円)）を、このとおりに作ります。

1. 最低額は 3,000 円。受け取る人は、自分の最低額を、これより高くできる。
2. **払い出しで、Noah が取る手数料は 0 円。** 受け取る人が持つのは、外の実費だけ（決済会社の送金の料金・銀行の振込の料金）。
3. 分担は、外の実費を超えない。超えた分は、受け取る人へ戻す。足りない分は、会社が持つ。
4. 払い出しの前に、実費がある事・誰が持つか・いくらかを見せて、同意を記録する。同意の無い人からは、分担を取らず、繰り越す。
5. 受取先を登録した人には、Stripe の送金。ほかの人には、運営が決めた時に銀行振込。

2〜4 は、確定している決まり（[product-baseline](../../docs/product-baseline.md) の RQ15「RockのATM利用/払出手数料は0で、別名目や換算差で同じ費用を徴収しない。外部ATM/決済/送金実費は存在・負担者・金額・事前同意を別表示」）です。

## 今の状態（2026-12-06 に確かめた）

- 作者の受取先（Stripe の Connect のアカウント）の登録は、もうあります。`lib/sky-commerce.ts` の `onboard()` と、`lib/sky-stripe.ts` の `createAccount`（Accounts v2）・`createAccountLink`・`retrieveAccount`。保存先は `sky_commerce_sellers`（`user_id`・`mode`・`account_id`）。準備ができたかは、`lib/sky-commerce.ts` の `ready(account)`。
- 作者への送金（1 つの請求書の後に、作者ごとに送る）の例は、`lib/sky-linux-billing.ts` の 271 行の辺り（米ドルの道）。
- 運営が振り込んで結果を記録する例は、定期便（[spec-124 の 7.3](../../docs/noah/spec-124-teikibin-ledger.md)。CSV → 振込 → `paid`）。口座の番号は、台帳に持ちません。
- 決済会社は、払い出しの実費を、月に 1 回まとめて請求します。料金は、払い出しのあった月に 200 円、1 回に 250 円、送る額の 0.25% です（[Stripe Connect の料金](https://stripe.com/jp/connect/pricing)。2026-12-05 確認）。
- 表の下書きには、同意と実額の列が、もうあります。人の設定の `payout_terms`・`payout_agreed_at`。払い出しの `consent_terms`・`actual_fee_minor`。分担が 1 円以上で `consent_terms` が無い払い出しは、DB が断ります。

## 先に読むファイル（この順）

1. [決定の記録](../../docs/noah/akira-payment-decisions-20261206.md) の 3.2・3.7。
2. [設計書](../../docs/noah/akira-payment-design.md) の 2.2・4.4・5.3（払い出しの行と、その下の 2 行）・5.5・6.4・7 章の R16〜R19・R33・8 章（「払い出し」の行と、「知っておく決まり」の最後の 2 つ）・12 章の J8〜J10・J12・J18。
3. `docs/contracts/noah-akira-v1.sql` の `noah_akira_people`（`payout_*` の列）と `noah_akira_payouts`。
4. `lib/sky-commerce.ts` の `ready`・`sellerReady`・`onboard`。`lib/sky-commerce-store.ts` の `seller`。
5. `lib/sky-linux-billing.ts` の、送金の所（`/v1/transfers` を呼ぶ関数と、その後の読み直し）。
6. `lib/noah-teikibin-api.ts` の、`export`・`paid`・`hold` の操作。
7. Stripe の資料（固定している版）: 「Transfer の作成」「Transfer の一覧（`transfer_group` で絞る）」。

## 触ってよい所・触らない所

- 触ってよい: `lib/noah-akira-payout.ts`（新しく作る）、`lib/noah-akira-stripe.ts`（送金の関数を足す）、`lib/noah-akira-store.ts`・`lib/noah-akira-api.ts`（足す）、`tests/noah-akira-payout.test.mjs`（新しく作る）、`docs/noah/akira-stripe-test-sheet.md`（払い出しの手順を足す。無ければ作る）、記録の 3 つ。
- 触らない: `lib/sky-commerce*.ts`、`lib/sky-stripe.ts`、`lib/sky-linux-*.ts`、`lib/noah-teikibin*.ts`、`docs/contracts/noah-akira-v1.rules.json`、移行。

## 手順

1. 払い出しの道を決める関数 `payoutRail(person, seller)` を作る。上から順に見る。

   | # | 条件 | 道 |
   | --- | --- | --- |
   | 1 | `sky_commerce_sellers` に、その人の行があり（`mode` は、realm が `'test'` なら `'test'`、`'live'` なら `'live'`）、`account_id` があり、決済会社で準備ができている（`ready`） | `stripe_connect` |
   | 2 | 人の設定の `manual_payout` が 1 | `bank_manual` |
   | 3 | それ以外 | 無し（理由 `destination_required`。払わずに繰り越す） |

   `manual_payout` を 1 にできるのは、運営の POST `payout.manual`（審査者だけ）。
2. 外の実費の数え方を、1 つの関数にまとめる。`payoutCostInput(rail, rules)` は、`akiraPayoutPlan` に渡す 2 つの数を返す。数字は、`rules` から読む。この関数の中に、数字を書かない。

   | 道 | `fixedCostMinor` | `costBps` |
   | --- | --- | --- |
   | `stripe_connect`・`akira_test` | `rules.payoutStripeMonthlyMinor`（決めた値は 200）＋`rules.payoutStripePerPayoutMinor`（250） | `rules.payoutStripeBps`（25） |
   | `bank_manual` | `rules.payoutBankFeeMinor`（今は 0） | 0 |

   `bearer` は `rules.payoutBearer`（決めた値は `'payee'`）。
3. 同意を作る。利用者の POST `payout.agree`。入力は `{ agreed: true, terms }`。`terms` が `rules.payoutTerms` と違う時は 409「同意の文が新しくなりました。画面を更新して、もう一度確かめてください。」。合えば、人の設定に `payout_terms` と `payout_agreed_at`（今の時刻）を保存する。取り消しは `payout.disagree`（2 つの列を空にする。もう作った払い出しは、変えない）。
4. 見積りではなく、今の実数を返す `payoutQuote(ownerId)` を作る（読むだけ）。払い方が決まっている人（手順 1 で道がある人）について、今の残高を払い出した時の `{ rail, amountMinor, costShareMinor, netMinor, minMinor }` を返す。道が無い人は `null`。利用者 GET（引数なし）の `me.payoutQuote` と `me.payoutAgreed`（同意の版が、今の `rules.payoutTerms` と同じか）に入れる。画面は、この数を出して、同意をもらう（[task 195](195-akira-money-screens.md)）。
5. 下書き `payoutPreview(month)` を作る（読むだけ）。
   1. `month` は、終わった月だけ（今の月と先の月は 409「月が終わってから締めてください。」）。
   2. 残高が正の人を、口の名前の順に読む（1 頁 200 人）。
   3. 人ごとに、道を決める（手順 1）。`balanceNowMinor`（今の残高）と `balanceAtCutoffMinor`（`month` の次の月の 1 日 0 時より前に書き終わった取引だけの残高）を読み、手順 2 の数と一緒に `akiraPayoutPlan` に渡す。最低額は、`rules.payoutMinMinor`（決めた値は 3,000）と、その人の `payout_min_minor` の大きい方。
   4. 人ごとの結果を、次の表で決める。上から順に見る。

      | # | 条件 | 結果 |
      | --- | --- | --- |
      | 1 | 道が無い | 繰り越す（`destination_required`） |
      | 2 | `akiraPayoutPlan` が `carry` | 繰り越す（`below_minimum`。残高が負か 0 の時は `no_balance`） |
      | 3 | 分担が 1 円以上で、その人の `payout_terms` が `rules.payoutTerms` と違う（同意が無い・古い） | 繰り越す（`consent_required`） |
      | 4 | それ以外 | 払う |

   5. 返す物は、人ごとに `{ ownerRef, action, amountMinor, costShareMinor, netMinor, rail, reason }` と、全部の件数と総額。`ownerRef` は、本人の印の先頭 12 文字（本人の ID を、そのまま出さない）。
6. 実行 `payoutRun(month, { actor })` を作る。
   1. `rules.payoutOpen` が偽なら 409「払い出しは、まだ開いていません。」。
   2. `audit()` の J1・J2・J3 が合格でなければ 409「帳簿の確かめが合いません。払い出しを止めました。」。
   3. 下書きと同じ計算をして、結果が「払う」の人ごとに、1 回の batch で、払い出しの行（`pending`・`attempt` 1。分担が 1 円以上なら `consent_terms` に、その人の `payout_terms` を写す）と、預かりの取引（`payout_hold`。reference は `payout:<番号>:1`）を書く。預かりの動きは、「今の残高が額以上」の時だけ入る書き方にする。入らなかった人は、飛ばす。
   4. 同じ人・同じ月の行がもうある時は、足さない（一意の決まり。R16）。もう一度呼んでも、増えない。
7. 送金 `payoutSend(payoutId, { actor })` を作る（道が `stripe_connect` の時）。
   1. 行が `pending` である事。`requested` にする。行が `unknown` の時は、先に `payoutCheck` を呼ぶ。
   2. `akiraStripe().transfer({ payoutId, attempt, amountMinor: net_minor, destination })` を呼ぶ。呼ぶ物は `POST /v1/transfers`（`amount`・`currency=jpy`・`destination`・`transfer_group`・`metadata[akira_payout]`・`metadata[akira_realm]`）。`transfer_group` と冪等キーは、どちらも `akira-payout:<番号>:<回>`。`source_transaction` は付けない。
   3. 答えの番号（`tr_`）・額・通貨・宛先・`livemode` を確かめる。合えば、`provider_ref` を保存し、行を `paid` にし、完了の取引（`payout_paid`）を書く。完了の動きは、① `payout_out` `hold:payout` → `psp:stripe` : 届く額、② 分担が 1 円以上なら `payout_share` `hold:payout` → `company` : 分担。
   4. 通信の失敗・時間切れの時は、行を `unknown` にする。**送り直さない**（R18）。`payoutCheck(payoutId)` が、決済会社を読み直して決める（`akiraStripe().findTransfer`。`GET /v1/transfers` に `transfer_group=akira-payout:<番号>:<回>` と `limit=2`）。
      - 1 件あり、額・通貨・宛先が同じ: `provider_ref` を保存し、`paid` にして、完了の取引を書く。
      - 0 件で、送金を頼んでから 10 分より後: 送金は届いていない。`payoutFail` と同じに、預かりを戻す（やり直しは、回を 1 増やした新しい番号になる）。
      - 0 件で、10 分以内: `unknown` のまま、待つ。
      - 2 件以上、または、額・宛先が違う: 何も書かない。`unknown` のままにして、運営の一覧に「確認が必要」と出す。
      - 10 分は、通信の待ち時間の決まりです。お金の数字ではありません（監査の J11 と同じ長さ）。
      - `payoutCheck` は、運営の POST `payout.check` と、`payoutSend` の最初（行が `unknown` の時）から呼ぶ。
   5. 決済会社が、残高の不足などで断った時（HTTP 400 番台）は、`payoutFail` を呼ぶ。
8. 運営の振込の記録 `payoutPaid(payoutId, { ref, feeMinor, actor })` を作る（道が `bank_manual` の時）。
   1. `pending` の行だけ。`ref`（運営が入れる振込の番号。3〜120 字）は、全部の行で一意。`feeMinor` は、その振込で銀行に払った手数料の実額（0〜99,999 の整数。必ず入れる）。
   2. 行を `paid` にし、`actual_fee_minor` に `feeMinor` を保存し、完了の取引（`payout_paid`）を書く。動きは、① `payout_out` `hold:payout` → `bank:manual` : 届く額、② 分担が 1 円以上なら `payout_share` `hold:payout` → `company` : 分担、③ `feeMinor` が 1 円以上なら `payout_fee` `company` → `bank:manual` : `feeMinor`。
   3. **分担が実額より多い時は、差を、その場で戻す。** 取引 `credit`（reference は `payout-cost-return:<払い出しの番号>`。動きは `credit` `company` → 受け取る人 : `cost_share_minor − feeMinor`）。少ない時は、何もしない（会社が持つ）。
9. Stripe の送金の、実額の確かめを作る。運営の POST `payout.fee`（審査者だけ）。入力は `{ month, actualMinor, note }`。`actualMinor` は、決済会社が、その月の払い出しについて請求した実額（運営が、決済会社の請求から写す）。`note` は 10 字以上。
   1. 取引 `adjust`（reference は `connect-fee:<月>`。動きは `payout_fee` `company` → `psp:stripe` : `actualMinor`）を書く。同じ月に、同じ額でもう一度呼ばれたら、続きへ進む。違う額なら 409「この月の実額は、もう書いてあります。」。
   2. その月に `paid` になった、道が `stripe_connect` の払い出しの、分担の合計 S を読む。ここの「月」は、払い出しが `paid` になった日（`settled_at`）の、日本時間の月です。払い出しの `month` の列（締めた月）では、ありません。決済会社の請求が、送金した月ごとに来るためです。
   3. S が `actualMinor` より多い時、差 E = S − `actualMinor` を、分担の大きさで分ける（`akiraAllocate(E, 分担の並び)`。払い出しの番号の順）。0 円でない人ごとに、取引 `credit`（reference は `payout-cost-return:<払い出しの番号>`。動きは `credit` `company` → 受け取る人 : その人の分）を書く。
   4. S が `actualMinor` 以下の時は、戻さない（足りない分は、会社が持つ。受け取る人から、足して取らない）。
   5. 返す物は `{ sharesMinor: S, actualMinor, returnedMinor, returned: 件数 }`。途中で止まっても、もう一度呼べば、まだ書いていない人の分だけが入る（reference の一意の決まり）。
10. 失敗とやり直しを作る。
    - `payoutFail(payoutId, { reason, actor })`: `requested`・`unknown`・`pending` の行を `failed` にし、預かりを戻す取引（`payout_failed`。reference は `payout:<番号>:<回>`）を書く。
    - `payoutRetry(payoutId, { actor })`: `failed` の行の `attempt` を 1 増やし、もう一度、預かりの取引を書き、`pending` にする。残高が足りない時は、何も書かずに 409。額・分担・届く額は、最初に作った時のまま。
    - `payoutHold(payoutId)`・`payoutUnhold(payoutId)`: `pending` ⇄ `held`。`held` の間は、送金も記録もできない。
11. 入口を足す（[設計書の 10 章](../../docs/noah/akira-payment-design.md#10-入口api)）。
    - 利用者 GET（引数なし）の答えに `payouts`（自分の払い出しの、新しい 12 件。状態・額・分担・戻した額・届く額）と、`me.payoutQuote`・`me.payoutAgreed` を足す。利用者 POST `settings` の `payoutMinMinor`（`rules.payoutMinMinor` 以上。低い値は 400）を通す。利用者 POST `payout.agree`・`payout.disagree`。
    - 運営 GET `?payouts=<月>`（頁に分ける）・`?export=<月>`（道が `bank_manual` の、`pending` の行の CSV。列は、本人の印の先頭 12 文字・定期便の受け取り番号（あれば）・届く額）。
    - 運営 POST `payout.preview`・`payout.run`・`payout.send`・`payout.check`・`payout.paid`・`payout.fail`・`payout.retry`・`payout.hold`・`payout.unhold`・`payout.manual`・`payout.fee`。
12. 突き合わせを作る（J12）。運営 POST `reconcile`（入力は月）は、その月に成功した集金・返金・払い出しを、`provider_ref` で決済会社から読み直し、額・実費・状態を帳簿と比べる。1 回に 200 件まで。返す物は `{ checked, mismatched: [{ kind, ref, field }] }`。読むだけで、何も書かない。[task 193](193-akira-stripe-collection.md) が終わっていない時は、払い出しだけを比べる。
13. 監査に `J18` を足す。数える物は 2 つの合計。合格の値は 0。
    - 銀行振込: `actual_fee_minor` がある払い出しで、「分担 − 実額 − 戻した額」が 1 以上の数。
    - Stripe の送金: `connect-fee:<月>` の取引がある月で、「その月の分担の合計 − 実額 − 戻した額の合計」が 1 以上の月の数。
    - 「戻した額」は、reference が `payout-cost-return:<払い出しの番号>` の、書き終わった取引の額。
14. 試験用の道を作る。realm が `'test'` で、道が `akira_test` の払い出しは、`payoutSend` が、通信をせずに `paid` にする（テストと、画面の確かめのため）。`'live'` では、DB が断る。
15. テスト `tests/noah-akira-payout.test.mjs` を作る。設定は、渡さない（決めた値で動く）。`payoutOpen` だけ、試験の上書きで真にする。見る事:
    - **見本 O1〜O7。** 7 つの場面の下書きが、見本と同じ。3,000 円は払える（分担 457・届く額 2,543）。2,999 円は `below_minimum`。
    - **同意。** 同意の無い人は、分担が 1 円以上なら `consent_required` で繰り越し、払い出しの行ができない。`payout.agree` の後は、払える。`terms` が違う同意は 409。分担が 0 円の人（銀行振込で `payoutBankFeeMinor` が 0）は、同意が無くても払える。払い出しの行の `consent_terms` に、同意の版が入っている。
    - **預かり。** `payoutRun` の後、その人の残高が額だけ減り、`hold:payout` が同じだけ増える。その間に相殺で使える額は、残った分だけ。
    - **送金。** 偽の相手で成功 → `paid`。`psp:stripe` が届く額だけ動く。分担が `company` に入る。預かり口の残りが 0。全部の合計が 0。
    - **1 回だけ。** `payoutRun` を 2 回、`payoutSend` を 2 回呼んでも、行は 1 つ、送金の依頼は 1 回、取引は 1 つずつ。
    - **分からない時。** 送金を時間切れにする → `unknown`。読み直しで、偽の相手に送金が 1 件ある時は `paid`。0 件で 10 分より後なら、`failed` になり、預かりが戻る。0 件で 10 分以内は `unknown` のまま。どの場合も、偽の相手が受けた「送金を作る」呼び出しは 1 回（送り直していない）。
    - **失敗とやり直し。** 断られた → `failed`、預かりが戻り、残高が元どおり。`payoutRetry` → `attempt` が 2、reference が `payout:<番号>:2`、もう一度預かる。
    - **負の残高。** 残高が負の人は、下書きで繰り越し、実行で行ができない（J9）。
    - **締めの後の受け取りは払わない。** 締めた月の後に入った分は、その月の払い出しに入らない。
    - **道が無い人。** 受取先も `manual_payout` も無い人は、`destination_required` で繰り越す。残高は、変わらない。
    - **本人の最低額。** 自分の最低額を 10,000 円にした人の 5,000 円は、繰り越す。2,000 円に下げる保存は 400。
    - **運営の振込。** `payoutPaid` で `paid`、`bank:manual` が動く。同じ `ref` を 2 人に使うと 409。`feeMinor` が無いと 400。
    - **銀行振込で、実額が分担より少ない。** 試験の上書きで `payoutBankFeeMinor` を 330 にする。10,000 円の払い出しは、分担 330・届く額 9,670。運営が実額 220 で記録すると、110 円が受け取る人の残高に戻る。`company` に残るのは 0 円（分担 330 − 実額 220 − 戻した 110）。J18 が 0。実額 440 で記録すると、戻さず、受け取る人からも取らない。`company` は −110。
    - **Stripe の送金で、実額が分担より少ない。** 2 人に、分担 475 円と 460 円（合計 935 円）で払った月に、`payout.fee` で実額 900 円を書く。差 35 円が、18 円と 17 円に分かれて戻る（`akiraAllocate(35, [475, 460])`）。J18 が 0。もう一度同じ額で呼んでも、増えない。違う額で呼ぶと 409。実額が 1,000 円の月は、戻さない。
    - **Noah の手数料が無い。** どの場面でも、`company` に残る「分担 − 実額 − 戻した額」が、0 以下。
    - **閉。** `payoutOpen` が偽の時、`payoutRun` が 409 で、何も書かない。審査者でない人の操作が 404。
    - **帳簿が合わない時。** わざと壊した DB で、`payoutRun` が 409。
    - **突き合わせ。** 偽の相手の答えの額を 1 件だけ変えると、`mismatched` が 1 件。
    - **監査。** 全部のテストの最後で、J1〜J11 と J18 が合格の値。
16. 本人へ渡す紙に、払い出しの手順を足す（受取先の登録 → 残高を作る → 同意 → 下書き → 実行 → 送金 → 決済会社の画面で送金を見る → 月の終わりに、決済会社の請求の実額を書く）。会社の Stripe の残高が足りないと送金が失敗する事と、残高を自動で銀行へ出す設定の見方を書く。
17. 検査を全部動かす。記録を直す。

## 受け入れ条件

- 手順 15 のテストが全部通る。前の作業票のテストと、今ある買い切りのテスト 3 本が、変わらず通る。
- 口座の番号を、どこにも持っていない。CSV にも出していない。
- `payoutOpen` の既定が偽で、設定が無い時に、払い出しの行が 1 つもできない。
- 送金の冪等キーが `akira-payout:<番号>:<回>` で、同じ払い出しの同じ回を、2 回送る道が無い。
- Noah の払い出しの手数料が無い。分担が、外の実費を超えたまま残る道が無い（J18）。同意の無い人から、分担を取る道が無い（DB の CHECK と、手順 5 の表）。
- 率・額の数字が、`lib/noah-akira-payout.ts` の中に無い（全部 `rules` から読む）。

## 本人に聞く事（報告に、そのまま書く）

- 本人の銀行の、振込手数料の実額（1 回いくらか）。分かるまで、`payoutBankFeeMinor` は 0 で、銀行振込の実費は会社が持ちます。

## やらない事

- 自動で払い出す仕組み（定期の呼び出し）。月の払い出しは、運営が実行する。
- 海外の受取先への送金、円以外の通貨。
- すぐ届く払い出し（Instant Payouts）。
- 受取先の登録の画面の作り直し（今ある `/noah/sell` の登録を使う）。
- 払い出しの手数料という名前の、Noah の料金。外の実費への上乗せ。
- 決済会社の請求を、API から自動で読む事（最初は、運営が、請求から実額を写す）。
