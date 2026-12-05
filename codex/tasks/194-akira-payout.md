# 194 — アキラ決済: 払い出し（預かり・月 1 回・最低額・送金・運営の振込の記録）

進め方は [Codex への指示書](../../docs/noah/akira-payment-codex-playbook-20261205.md) の 9 章。止まる条件は 6 章。先に [task 191](191-akira-ledger-store.md)。[task 193](193-akira-stripe-collection.md) の `lib/noah-akira-stripe.ts` があれば、そこへ足します。無ければ、この作業票で同じ file を作ります。決済会社のテスト環境が無い時は、偽の相手で最後まで作ります（指示書の R9）。

## 目的

作者の受け取り残高を、月に 1 回、銀行口座へ払い出せるようにする。払う前に預かり口へ移し、同じお金を 2 回使わせない。払い方は 2 つ（決済会社の受取先への送金・運営の銀行振込の記録）。**既定は閉（`payoutOpen` が偽）。realm は `'test'` だけで作ります。**

## 今の状態（2026-12-05 に確かめた）

- 作者の受取先（Stripe の Connect のアカウント）の登録は、もうあります。`lib/sky-commerce.ts` の `onboard()` と、`lib/sky-stripe.ts` の `createAccount`（Accounts v2）・`createAccountLink`・`retrieveAccount`。保存先は `sky_commerce_sellers`（`user_id`・`mode`・`account_id`）。準備ができたかは、`lib/sky-commerce.ts` の `ready(account)`。
- 作者への送金（1 つの請求書の後に、作者ごとに送る）の例は、`lib/sky-linux-billing.ts` の 271 行の辺り（米ドルの道）。
- 運営が振り込んで結果を記録する例は、定期便（[spec-124 の 7.3](../../docs/noah/spec-124-teikibin-ledger.md)。CSV → 振込 → `paid`）。口座の番号は、台帳に持ちません。
- 払い出しの実費は、決済会社が月末にまとめて請求します（[Stripe Connect の料金](https://stripe.com/jp/connect/pricing)）。

## 先に読むファイル（この順）

1. [設計書](../../docs/noah/akira-payment-design.md) の 2.2・4.4・5.3（払い出しの 3 行）・5.5・6.4・7 章の R16〜R19・8 章（「払い出し」の行と、「知っておく決まり」の最後の 2 つ）・12 章の J8〜J10・J12。
2. `docs/contracts/noah-akira-v1.sql` の `noah_akira_payouts`。
3. `lib/sky-commerce.ts` の `ready`・`sellerReady`・`onboard`。`lib/sky-commerce-store.ts` の `seller`。
4. `lib/sky-linux-billing.ts` の、送金の所（`/v1/transfers` を呼ぶ関数と、その後の読み直し）。
5. `lib/noah-teikibin-api.ts` の、`export`・`paid`・`hold` の操作。
6. Stripe の資料（固定している版）: 「Transfer の作成」「Transfer の取り消し（reversal）」。

## 触ってよい所・触らない所

- 触ってよい: `lib/noah-akira-payout.ts`（新しく作る）、`lib/noah-akira-stripe.ts`（送金の関数を足す）、`lib/noah-akira-store.ts`・`lib/noah-akira-api.ts`（足す）、`tests/noah-akira-payout.test.mjs`（新しく作る）、`docs/noah/akira-stripe-test-sheet.md`（払い出しの手順を足す。無ければ作る）、記録の 3 つ。
- 触らない: `lib/sky-commerce*.ts`、`lib/sky-stripe.ts`、`lib/sky-linux-*.ts`、`lib/noah-teikibin*.ts`、移行。

## 手順

1. 払い出しの道を決める関数 `payoutRail(person, seller)` を作る。上から順に見る。

   | # | 条件 | 道 |
   | --- | --- | --- |
   | 1 | `sky_commerce_sellers` に、その人の行があり（`mode` は、realm が `'test'` なら `'test'`、`'live'` なら `'live'`）、`account_id` があり、決済会社で準備ができている（`ready`） | `stripe_connect` |
   | 2 | 人の設定の `manual_payout` が 1 | `bank_manual` |
   | 3 | それ以外 | 無し（理由 `destination_required`。払わずに繰り越す） |

   `manual_payout` を 1 にできるのは、運営の POST `payout.manual`（審査者だけ）。
2. 下書き `payoutPreview(month)` を作る（読むだけ）。
   1. `month` は、終わった月だけ（今の月と先の月は 409「月が終わってから締めてください。」）。
   2. 残高が正の人を、口の名前の順に読む（1 頁 200 人）。
   3. 人ごとに、`balanceNowMinor`（今の残高）と `balanceAtCutoffMinor`（`month` の次の月の 1 日 0 時より前に書き終わった取引だけの残高）を読み、`akiraPayoutPlan` に渡す。最低額は、`rules.payoutMinMinor` と、本人の `payout_min_minor` の大きい方。
   4. 返す物は、人ごとに `{ ownerRef, action, amountMinor, costShareMinor, netMinor, rail, reason }` と、全部の件数と総額。`ownerRef` は、本人の印の先頭 12 文字（本人の ID を、そのまま出さない）。
3. 実行 `payoutRun(month, { actor })` を作る。
   1. `rules.payoutOpen` が偽なら 409「払い出しは、まだ開いていません。」。
   2. `audit()` の J1・J2・J3 が合格でなければ 409「帳簿の確かめが合いません。払い出しを止めました。」。
   3. 下書きと同じ計算をして、`action` が `'pay'` で、道がある人ごとに、1 回の batch で、払い出しの行（`pending`・`attempt` 1）と、預かりの取引（`payout_hold`。reference は `payout:<番号>:1`）を書く。預かりの動きは、「今の残高が額以上」の時だけ入る書き方にする。入らなかった人は、飛ばす。
   4. 同じ人・同じ月の行がもうある時は、足さない（一意の決まり。R16）。もう一度呼んでも、増えない。
4. 送金 `payoutSend(payoutId, { actor })` を作る（道が `stripe_connect` の時）。
   1. 行が `pending` である事。`requested` にする。
   2. `akiraStripe().transfer({ payoutId, attempt, amountMinor: net_minor, destination })` を呼ぶ。呼ぶ物は `POST /v1/transfers`（`amount`・`currency=jpy`・`destination`・`transfer_group`・`metadata[akira_payout]`・`metadata[akira_realm]`）。`transfer_group` と冪等キーは、どちらも `akira-payout:<番号>:<回>`。`source_transaction` は付けない。
   3. 答えの番号（`tr_`）・額・通貨・宛先・`livemode` を確かめる。合えば、`provider_ref` を保存し、行を `paid` にし、完了の取引（`payout_paid`）を書く。
   4. 通信の失敗・時間切れの時は、行を `unknown` にする。**送り直さない**（R18）。`payoutCheck(payoutId)` が、決済会社を読み直して決める（`akiraStripe().findTransfer`。`GET /v1/transfers` に `transfer_group=akira-payout:<番号>:<回>` と `limit=2`）。
      - 1 件あり、額・通貨・宛先が同じ: `provider_ref` を保存し、`paid` にして、完了の取引を書く。
      - 0 件で、送金を頼んでから 10 分より後: 送金は届いていない。`payoutFail` と同じに、預かりを戻す（やり直しは、回を 1 増やした新しい番号になる）。
      - 0 件で、10 分以内: `unknown` のまま、待つ。
      - 2 件以上、または、額・宛先が違う: 何も書かない。`unknown` のままにして、運営の一覧に「確認が必要」と出す。
      - 10 分は、通信の待ち時間の決まりです。お金の数字ではありません（監査の J11 と同じ長さ）。
      - `payoutCheck` は、運営の POST `payout.check` と、`payoutSend` の最初（行が `unknown` の時）から呼ぶ。
   5. 決済会社が、残高の不足などで断った時（HTTP 400 番台）は、`payoutFail` を呼ぶ。
5. 運営の振込の記録 `payoutPaid(payoutId, { ref, actor })` を作る（道が `bank_manual` の時）。`pending` の行だけ。`ref`（運営が入れる振込の番号。3〜120 字）は、全部の行で一意。完了の取引の `payout_out` の行き先は `bank:manual`。
6. 失敗とやり直しを作る。
   - `payoutFail(payoutId, { reason, actor })`: `requested`・`unknown`・`pending` の行を `failed` にし、預かりを戻す取引（`payout_failed`。reference は `payout:<番号>:<回>`）を書く。
   - `payoutRetry(payoutId, { actor })`: `failed` の行の `attempt` を 1 増やし、もう一度、預かりの取引を書き、`pending` にする。残高が足りない時は、何も書かずに 409。
   - `payoutHold(payoutId)`・`payoutUnhold(payoutId)`: `pending` ⇄ `held`。`held` の間は、送金も記録もできない。
7. 入口を足す（[設計書の 10 章](../../docs/noah/akira-payment-design.md#10-入口api)）。
   - 利用者 GET（引数なし）の答えに `payouts`（自分の払い出しの、新しい 12 件。状態・額・分担・届く額）を足す。利用者 POST `settings` の `payoutMinMinor` を通す。
   - 運営 GET `?payouts=<月>`（頁に分ける）・`?export=<月>`（道が `bank_manual` の、`pending` の行の CSV。列は、本人の印の先頭 12 文字・定期便の受け取り番号（あれば）・届く額）。
   - 運営 POST `payout.preview`・`payout.run`・`payout.send`・`payout.check`・`payout.paid`・`payout.fail`・`payout.retry`・`payout.hold`・`payout.unhold`・`payout.manual`・`payout.fee`。
   - `payout.fee` は、決済会社が月末に請求した払い出しの実費を書く（`adjust` の取引。動きは `payout_fee` `company` → `psp:stripe`。reference は `connect-fee:<月>`。理由を必ず書く）。
8. 突き合わせを作る（J12）。運営 POST `reconcile`（入力は月）は、その月に成功した集金・返金・払い出しを、`provider_ref` で決済会社から読み直し、額・実費・状態を帳簿と比べる。1 回に 200 件まで。返す物は `{ checked, mismatched: [{ kind, ref, field }] }`。読むだけで、何も書かない。[task 193](193-akira-stripe-collection.md) が終わっていない時は、払い出しだけを比べる。
9. 試験用の道を作る。realm が `'test'` で、道が `akira_test` の払い出しは、`payoutSend` が、通信をせずに `paid` にする（テストと、画面の確かめのため）。`'live'` では、DB が断る。
10. テスト `tests/noah-akira-payout.test.mjs` を作る。見る事:
    - **見本 O1〜O5。** 設定を、最低 3,000・定額 450・率 25 にして、5 つの場面の下書きが、見本と同じ。
    - **預かり。** `payoutRun` の後、その人の残高が額だけ減り、`hold:payout` が同じだけ増える。その間に相殺で使える額は、残った分だけ。
    - **送金。** 偽の相手で成功 → `paid`。`psp:stripe` が届く額だけ動く。分担が `company` に入る。預かり口の残りが 0。全部の合計が 0。
    - **1 回だけ。** `payoutRun` を 2 回、`payoutSend` を 2 回呼んでも、行は 1 つ、送金の依頼は 1 回、取引は 1 つずつ。
    - **分からない時。** 送金を時間切れにする → `unknown`。読み直しで、偽の相手に送金が 1 件ある時は `paid`。0 件で 10 分より後なら、`failed` になり、預かりが戻る。0 件で 10 分以内は `unknown` のまま。どの場合も、偽の相手が受けた「送金を作る」呼び出しは 1 回（送り直していない）。
    - **失敗とやり直し。** 断られた → `failed`、預かりが戻り、残高が元どおり。`payoutRetry` → `attempt` が 2、reference が `payout:<番号>:2`、もう一度預かる。
    - **負の残高。** 残高が負の人は、下書きで `carry`、実行で行ができない（J9）。
    - **締めの後の受け取りは払わない。** 締めた月の後に入った分は、その月の払い出しに入らない。
    - **道が無い人。** 受取先も `manual_payout` も無い人は、`destination_required` で繰り越す。
    - **運営の振込。** `payoutPaid` で `paid`、`bank:manual` が動く。同じ `ref` を 2 人に使うと 409。
    - **閉。** `payoutOpen` が偽の時、`payoutRun` が 409 で、何も書かない。審査者でない人の操作が 404。
    - **帳簿が合わない時。** わざと壊した DB で、`payoutRun` が 409。
    - **突き合わせ。** 偽の相手の答えの額を 1 件だけ変えると、`mismatched` が 1 件。
    - **監査。** 全部のテストの最後で、J1〜J11 が合格の値。
11. 本人へ渡す紙に、払い出しの手順を足す（受取先の登録 → 残高を作る → 下書き → 実行 → 送金 → 決済会社の画面で送金を見る）。会社の Stripe の残高が足りないと送金が失敗する事と、残高を自動で銀行へ出す設定の見方を書く。
12. 検査を全部動かす。記録を直す。

## 受け入れ条件

- 手順 10 のテストが全部通る。前の作業票のテストと、今ある買い切りのテスト 3 本が、変わらず通る。
- 口座の番号を、どこにも持っていない。CSV にも出していない。
- `payoutOpen` の既定が偽で、設定が無い時に、払い出しの行が 1 つもできない。
- 送金の冪等キーが `akira-payout:<番号>:<回>` で、同じ払い出しの同じ回を、2 回送る道が無い。

## やらない事

- 自動で払い出す仕組み（定期の呼び出し）。月の払い出しは、運営が実行する。
- 海外の受取先への送金、円以外の通貨。
- すぐ届く払い出し（Instant Payouts）。
- 受取先の登録の画面の作り直し（今ある `/noah/sell` の登録を使う）。
