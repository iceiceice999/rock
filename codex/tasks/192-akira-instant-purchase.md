# 192 — アキラ決済: その場の買い物（今のテスト台帳）を帳簿につなぐ。分け前レシート

進め方は [Codex への指示書](../../docs/noah/akira-payment-codex-playbook-20261205.md) の 9 章。止まる条件は 6 章。先に [task 191](191-akira-ledger-store.md)。決済会社のテスト環境は要りません。

## 目的

今ある 300 円の Agent の買い切り（アキラ決済のテスト台帳）が確定した時に、帳簿へ動きを書く。返金した時に、戻す動きを書く。買った人と作者に、分け前レシートを返す。買い切りの流れそのもの（仮売上 → 接続 → 確定か取消）は、変えない。

## 今の状態（2026-12-05 に確かめた）

- 買い切りの流れは `lib/sky-commerce.ts`。テスト台帳の時（`local` が真）は、`sync()` が `akira.settle(order, connectOrder)` を呼び、つながったら注文を `paid` にする（`lib/sky-akira-payments.ts`・`lib/sky-commerce-store.ts` の `recordAkira`）。
- 返金は、`refund()` の中の `if (local) return purchaseView(await akira.refund(order), true);`。
- 注文には、額（`amountMinor`）と、会社の分（`commissionMinor`。`marketplaceCommissionMinor` の答え）が固定してある。300 円なら、30 円と 270 円。
- 作者の分が、誰にいくら入ったかを書く帳簿は、ありません。
- 注文の `mode` は `'akira_test'`。帳簿の realm は `'test'`（指示書の 2 章）。

## 先に読むファイル（この順）

1. [設計書](../../docs/noah/akira-payment-design.md) の 4.1・4.5・5.3（「明細の入金」「行を返金した」の行）・7 章の R12〜R15・R20。
2. `lib/sky-commerce.ts`（全部。特に `skyCommerce` の引数、`sync`、`purchaseView`、`refund`、`handleSkyCommerce`）。
3. `lib/sky-akira-payments.ts`（全部）。
4. `lib/sky-commerce-store.ts` の `recordAkira`・`order`・`orders`。
5. `tests/sky-commerce.test.mjs` の、アキラ決済の試験（`akira` で探す）。
6. `components/sky-commerce.tsx` の `SkyPurchases`（261 行の辺り）と `SkySeller`（399 行の辺り）。
7. [task 191](191-akira-ledger-store.md) で作った `lib/noah-akira-store.ts`。

## 触ってよい所・触らない所

- 触ってよい: `lib/noah-akira-purchase.ts`（新しく作る）、`lib/sky-commerce.ts`（下の手順 2・3・4 の行だけ）、`lib/noah-akira-store.ts`（手順 1 の関数を足す）、`components/sky-commerce.tsx`（手順 6 の表示だけ）、`lib/noah-i18n*.ts`（画面の文を足す時）、`tests/noah-akira-purchase.test.mjs`（新しく作る）、記録の 3 つ。
- 触らない: `lib/sky-akira-payments.ts`、`lib/sky-commerce-store.ts`、`lib/sky-stripe.ts`、`lib/sky-marketplace-policy.ts`、Stripe を使う道（`local` が偽の分岐）、今あるテストの期待値。

## 手順

1. `lib/noah-akira-store.ts` に、買い切りの 2 つの関数を足す。
   - `purchasePaid({ orderId, buyer, seller, amountMinor, commissionMinor, label, agentRef, month })`
     1. 行を足す（`addLine`。`kind: 'purchase'`、`reference: 'order:' + orderId`、`instant: true`、`creatorOwnerId: seller`）。
     2. **確かめる。** 行の `take_bps` で計算した会社の分（`floor(amountMinor × take_bps ÷ 10000)`）が、注文の `commissionMinor` と同じか。違う時は、行を `void` にして、`{ ok: false, reason: 'commission_mismatch' }` を返す（書かない）。
     3. その行だけの明細を作る（`formStatement({ cause: 'instant', lineIds: [行] })`）。**この作業票では、相殺を使わない**（相殺の額は 0。集金の額は、行の額）。相殺は [task 199](199-akira-instant-stripe.md) で入れる。
     4. `simulateCollection(明細, { outcome: 'succeeded' })` を呼ぶ（試験用の決済会社。実費は見本）。
     5. 同じ `orderId` でもう一度呼ばれたら、何も足さずに、今の結果を返す。途中で止まった物は、続きを書く。
   - `purchaseRefunded({ orderId, actor })`
     1. `reference` が `'order:' + orderId` の行を読む。無ければ `{ ok: false, reason: 'no_line' }`。
     2. 行が `paid` の時だけ、返金の取引（`akiraRefundMoves`）を書き、行を `refunded` にする。もう `refunded` なら、今の結果を返す。
     3. 分け方は、入金の取引の `plan` に保存した行（`row`）を使う。計算し直さない。
2. `lib/noah-akira-purchase.ts` を作る。`noahAkiraPurchaseHook(runtime, db)` は、アキラ決済が開いていて（`parseAkiraFlags(runtime).open`）、表がある時（`ready()`）だけ、`{ paid(order), refunded(order, actor), receipt(order, view) }` を返す。それ以外は `null` を返す。realm は `'test'` に固定する（この作業票の買い切りは、テスト台帳だけのため）。
   - `paid(order)` は、`order.mode === 'akira_test'` かつ `order.status === 'paid'` の時だけ `purchasePaid` を呼ぶ。月は `akiraMonthOf(order.updatedAt)`。`label` は `order.name`。`agentRef` は `order.packageKey`。
   - `paid` と `refunded` は、失敗しても例外を外に出さない。失敗の種類だけを `console.error('[noah-akira] purchase_post_failed', { reason })` に出す（注文の番号・本人の ID・額を出さない）。
3. `lib/sky-commerce.ts` の `skyCommerce(...)` に、最後の引数 `ledger?: ReturnType<typeof noahAkiraPurchaseHook>` を足す（省ける。今ある呼び出しは変えない）。
4. `skyCommerce` の中の 2 か所を直す。
   - `sync()` の `if (local) return akira.settle(order, connectOrder);` を、次の形にする。

     ```ts
     if (local) {
       const settled = await akira.settle(order, connectOrder);
       if (ledger) await ledger.paid(settled);   // 確定した注文だけを書く。失敗しても、注文の結果は変えない。
       return settled;
     }
     ```
   - `refund()` の `if (local) return purchaseView(await akira.refund(order), true);` を、返金の後に `if (ledger) await ledger.refunded(返金した注文, userId);` を呼ぶ形にする。
   - `purchaseView(order, seller)` の答えに、`receipt` を足す。`ledger` があり、注文が `paid` か `refunded` で、帳簿に行がある時だけ、`akiraReceipt` の行を入れる（買った人には `'payer'`、売り手には `'creator'`）。無ければ `null`。
5. `handleSkyCommerce` の、`skyCommerce(...)` を呼ぶ所に、`noahAkiraPurchaseHook(runtime, db)` を渡す。
6. 購入履歴（`SkyPurchases`）と、売上の一覧（`SkySeller` の売上）に、分け前レシートを出す。`receipt` が `null` の時は、何も出さない（今と同じ見え方）。
   - 買った人: 「払った額」と、行き先（作者・Noah・決済会社）。Noah の行の下に「このうち、Noah が決済会社へ払う額」を出すのは、決済の実費を会社が持つ時。
   - 作者: 「売れた額・Noah の分・決済の実費・受け取る額」。
   - テストの注文には、今ある「テスト取引」の表示を残す（[services/noah-agent-purchase.md](../../docs/services/noah-agent-purchase.md) の「表示する金額はテスト取引の内訳」）。
   - 文は `t()` を通す。390 px と 1280 px で確かめる。
7. 監査に 1 つ足す。`audit()` の答えに `J16`（[設計書の 12 章](../../docs/noah/akira-payment-design.md#12-jev-の合格条件)。`mode` が `'akira_test'` で `status` が `'paid'` の注文のうち、帳簿に行が無い数）を足す。`sky_commerce_orders` を読むだけ。合格の値は 0。表が無い時は `null`。返金の食い違い（返金した注文の行が、返金になっていない数）も、ここで一緒に数える。
8. テスト `tests/noah-akira-purchase.test.mjs` を作る。今ある買い切りの試験の台（`tests/sky-commerce.test.mjs` のアキラ決済の所）と同じ作りで、帳簿の表も流す。見る事:
   - **300 円（見本 P3）。** 購入 → 接続 → 確定の後、帳簿に、行 1・明細 1（`instant`）・集金 1（`akira_test`、実費 11）・入金の取引 1。作者の残高が 270、`company` が 19、`psp:akira_test` が −289、合計が 0。注文の `commissionMinor`（30）と、会社の分の動き（30）が同じ。
   - **つながらない時。** 接続が失敗して注文が取り消しになった時、帳簿に何も無い。
   - **2 回呼ぶ。** 購入履歴の再照合（`reconcile`）を 3 回呼んでも、行・明細・取引は 1 つずつ。
   - **返金。** 返金の後、作者の残高が 0、`company` が −11（決済の実費の分。会社が持つ）、買った人の残高が 0、`psp:akira_test` が 11、合計が 0。行が `refunded`。もう一度返金を呼んでも、変わらない。
   - **レシート。** 買った人の答えに `toCreator: 270`・`toCompany: 30`・`toPsp: 11`。作者の答えに `sold: 300`・`company: 30`・`pspShare: 0`・`receive: 270`。作者の答えに、買った人の ID が無い。
   - **閉。** `NOAH_AKIRA` が無い時、`noahAkiraPurchaseHook` が `null` で、買い切りの答えが今までと 1 文字も変わらない（`receipt` は `null`。今ある試験が、そのまま通る）。帳簿の表が無い時も同じ。
   - **帳簿が落ちても、買い物は通る。** 帳簿の batch を失敗させても、注文は `paid` になり、買った人は Agent を使える。その後の再照合で、帳簿が追いつく。`J16` が、追いつく前は 1、追いついた後は 0。
   - **Stripe の道は変わらない。** `local` が偽の時、`ledger` が呼ばれない。
9. 検査を全部動かす（今ある買い切りのテスト 3 本を、必ず含める）。記録を直す。

## 受け入れ条件

- 手順 8 のテストが全部通る。今ある買い切りのテスト 3 本の期待値を、1 つも変えていない。
- `git diff origin/main -- lib/sky-akira-payments.ts lib/sky-commerce-store.ts lib/sky-stripe.ts lib/sky-marketplace-policy.ts` が空。
- 買い切りの確定・取消・返金の判断は、今までどおり注文の側が持つ。帳簿は、決まった結果を書くだけ。
- 画面の確かめ（390 px・1280 px）の結果を、報告に書いた。

## やらない事

- 相殺で買う事、決済会社のテスト環境での買い切り（[task 199](199-akira-instant-stripe.md)）。
- 一部だけの返金。
- 売り買いの率を変える事（今の 10% のまま。設定で変えられる形は、もう [task 190](190-akira-ledger-core.md) で入っている）。
