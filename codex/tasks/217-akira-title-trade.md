# 217 — アキラ決済: 名義の売り買い（名義の記録・2 人の確かめ・仮の名義の間の預かり・仲介の手数料・銀行振込）

進め方は [Codex への指示書](../../docs/noah/akira-payment-codex-playbook-20261205.md) の 9 章。止まる条件は 6 章。先に [task 211](211-akira-ledger-store.md)・[213](213-akira-stripe-collection.md)・[215](215-akira-money-screens.md)。弁護士の答え（質問表の Q35）の前でも、realm `'test'` で作れます。**既定は閉（`titleOpen` が偽）。** 手数料（代金の 3%・買い手・最低 5,000 円）と、銀行振込を出す額（50,000 円から）は、本人が 2026-12-06 に決めました（[決定の記録の 3.9・3.10](../../docs/noah/akira-payment-decisions-20261206.md#39-問-10-名義の仲介の手数料は-3買い手が払う最低-5000-円)）。

## 目的

Agent の「名義」（その Agent の作者の分を受け取る人）を、人から人へ、円で売り買いできるようにする。**代金は、買い手が売り手へ、銀行振込で直接払う。Noah は代金を預からない（R22）。** Noah がする事は 4 つだけです。

1. 名義の記録を持つ（誰が、いつから、その Agent の作者の分を受け取るか）。
2. 2 人の申し出と確かめを、順番に記録する。
3. 売り手が最初のお金を受け取ってから、終わるか取りやめるまでの間（仮の名義の間）、その Agent の作者の分を預かり口に入れる。
4. 仲介の手数料を、買い手に請求する（高い額は、銀行振込でも払える）。

## 今の状態（2026-12-05 に確かめた）

- 表の下書きは、もうあります（`docs/contracts/noah-akira-v1.sql` の `noah_akira_titles`・`noah_akira_trades`）。名義の記録は、足すだけ（変える・消すは、DB が断る）。1 つの Agent に、進行中の売り買いは 1 つ。
- 請求の行には `title_trade_id` の列があり、入金の動きを作る関数（`akiraPaidMoves`）は、この列がある行の作者の分を、`hold:title:<売り買いの番号>` へ書きます（[task 210](210-akira-ledger-core.md)）。
- 作者の分の行き先は、今は、行を足す側が渡す `creatorOwnerId` です（買い切りなら、注文の売り手）。名義の記録は、まだ読んでいません。
- 仲介の手数料の式（`akiraBrokerFee`）と、見本 B1〜B3 は、もうあります。
- 決済会社の銀行振込（`customer_balance`）は、[task 213](213-akira-stripe-collection.md) で「この作業票で足す」と決めてあります。
- Agent の管理の持ち主（公開・編集の権限）を、人から人へ移す仕組みは、今はありません。**この作業票でも作りません**（下の「やらない事」）。

## 先に読むファイル（この順）

1. [設計書](../../docs/noah/akira-payment-design.md) の 4.7・5.1（`hold:title`）・5.3（`title_done`・`title_cancel` の行）・5.5（名義の売り買いの移り方）・6.5・7 章の R22・R23・8 章（銀行振込の行と、「知っておく決まり」の銀行振込）・9 章（`titleOpen`・`brokerFeeBps`・`brokerFeeMinMinor`・`bankFromMinor`）。
2. [下書き「お金の 3 つの働き」](../../docs/noah/drafts/money-three-vessels-20261205.md) の 4 章。
3. `docs/contracts/noah-akira-v1.sql` の 8 と 9（名義の記録・名義の売り買い）。
4. [task 210](210-akira-ledger-core.md) の `akiraPaidMoves`・`akiraRefundMoves`・`akiraBrokerFee`、[task 211](211-akira-ledger-store.md) の `addLine`・`settleCollection`・`payByBalance`、[task 213](213-akira-stripe-collection.md) の「今すぐ払う」と、読み直した結果の表。
5. Stripe の資料（固定している版）: 「銀行振込（日本）」「Checkout で銀行振込を使う」「PaymentIntent の取り消し」。

## 触ってよい所・触らない所

- 触ってよい: `lib/noah-akira-title.ts`（新しく作る）、`lib/noah-akira-store.ts`・`lib/noah-akira-api.ts`・`lib/noah-akira-config.ts`・`lib/noah-akira-collect.ts`・`lib/noah-akira-stripe.ts`（足す）、`components/noah-akira-title.tsx`・`components/noah-akira-title.module.css`（新しく作る）、`components/noah-akira-money.tsx`・`components/noah-akira-operator.tsx`（箱を 1 つずつ足す）、`lib/noah-i18n*.ts`、`tests/noah-akira-title.test.mjs`（新しく作る）、`tests/noah-akira-ui.test.mjs`（足す）、記録の 3 つ。
- 触らない: Agent の公開・編集の仕組み（`lib/sky-commerce*.ts`・`components/noah-engineering*`・`components/noah-library*`）、計算枠の台帳、移行。

## 手順

1. 表の下書きを読む。`noah_akira_trades` には、列 `frozen_from`（止める前の状態。`state = 'frozen'` の時だけ値がある）と、列 `facts`（重要な事の紙の JSON。4,000 字まで）が、もうあります。`frozen` にできるのは、買い手がいる状態（`agreed` より後）だけです。
2. 設定に `titleOpen`（真か偽。既定は偽）を足す。偽の間、下の利用者の操作は全部 404。運営の `title.record` だけは、偽でも使える。
3. `lib/noah-akira-title.ts` に、名義の記録の関数を作る。
   - `titleOwner(agentRef)`: その Agent の名義の記録のうち、`effective_at` が一番新しい行の持ち主。行が無ければ `null`。
   - `titleFirst(agentRef, ownerId)`: 名義の記録が 1 つも無い時だけ、`cause = 'first'` の行を足す（`INSERT … SELECT … WHERE NOT EXISTS` の形。2 回呼んでも 1 行）。
   - `titleRecord({ agentRef, ownerId, cause, note, actor })`: 運営が足す行（`cause` は `'operator'` か `'claim'`。`note` は 10 字以上）。審査者だけ。
4. 行を足す所（`addLine`）を、名義の記録につなぐ。作者がいる行（`creatorOwnerId` と `agentRef` がある行）で、次の順に決める。
   1. `titleOwner(agentRef)` が `null` なら、`titleFirst(agentRef, creatorOwnerId)` を呼ぶ。作者の分の行き先は、渡された `creatorOwnerId`。
   2. `null` でなければ、作者の分の行き先は、**名義の記録の持ち主**（渡された値と違う時も、記録が勝つ）。
   3. その Agent に、仮の名義の間（下の手順 5 の表の「仮の名義」が「はい」の状態）の売り買いがあれば、行の `title_trade_id` に、その番号を入れる。
   - `titleOpen` が偽で、名義の記録が 1 つも無い時は、今までと同じ動き（渡された `creatorOwnerId`。記録は足さない）。閉の時に、動きを変えないためです。
5. 売り買いの状態と操作を作る。操作は、`POST /api/noah/akira` の `action`。1 つの状態で押せる操作は、表にある物だけ。ほかは 409「今の状態では、この操作はできません。」。

   | 今の状態 | 押す人 | 操作 | 次の状態 | 仮の名義 |
   | --- | --- | --- | --- | --- |
   | （無し） | 売り手 | `title.offer` | `offered` | いいえ |
   | `offered` | 買い手 | `title.agree` | `agreed` | いいえ |
   | `agreed`（手付が 1 円以上） | 買い手 | `title.deposit.sent` | `deposit_sent` | いいえ |
   | `deposit_sent` | 売り手 | `title.deposit.received` | `deposit_received` | はい |
   | `deposit_received`、または `agreed`（手付が 0 円） | 買い手 | `title.balance.sent` | `balance_sent` | 手付を受け取った後なら、はい |
   | `balance_sent` | 売り手 | `title.balance.received` | `balance_received` | はい |
   | `balance_received` | （手数料の入金で、自動） | — | `done` | — |
   | `offered`・`agreed`・`deposit_sent` | 売り手か買い手 | `title.cancel` | `cancelled` | — |
   | `agreed`・`deposit_sent`・`deposit_received`・`balance_sent`・`balance_received` | 売り手か買い手か運営 | `title.freeze` | `frozen`（止める前の状態を `frozen_from` に残す） | 止める前のまま |
   | `frozen` | 運営 | `title.resolve` | 止める前の状態、または `cancelled` | — |

   - 「仮の名義の間」は、売り手が、最初のお金を受け取ったと確かめた時から、終わるか取りやめるまで。状態で言うと、`deposit_received`・`balance_sent`（手付を受け取った後）・`balance_received`、と、そこから `frozen` になった物。
   - 売り手が受け取ったと確かめた後は、片方だけでは取りやめられない。もめた時は `title.freeze` で止め、運営が 2 人の話を聞いて `title.resolve` で決める。お金の返し方は、2 人の間の事です。Noah は代金を預かっていないので、返せません。
6. `title.offer` を作る。入力は `{ agentRef, priceMinor, depositMinor, terms }`。
   1. 押した人が、`titleOwner(agentRef)` と同じである事。違えば 403「この Agent の名義の持ち主ではありません。」。
   2. 手数料を、ここで固定する（R6）。`fee_minor = akiraBrokerFee(priceMinor, rules.brokerFeeBps, rules.brokerFeeMinMinor)`。
   3. 重要な事の紙を作る（`titleFacts(agentRef)`）。全部、帳簿の実数。月は、終わった月だけ。
      - 直近 12 か月の、月ごとの作者の分（`sale` の動きの合計 − `refund_sale` の合計）。
      - 入金になった行の数、返金した行の数、不審請求の数。
      - 今の名義の持ち主になった日。
      - 見込み・平均・利回りは、入れない（利回りの表示は、質問表の Q35 の答えの後に決める）。
   4. 紙を、決まった並びの JSON にして、SHA-256 の 16 進（64 字）を `facts_digest` に保存する。紙そのものは、列 `facts` に保存する。読む時は、作り直さずに、保存した物を返す（申し出の後に帳簿が進んでも、2 人が見る紙は変わらない）。4,000 字を超える時は、月ごとの行を新しい 12 か月に限る。
   5. 売り買いの番号は、推測できない物（今ある番号の作り方。例: `crypto.randomUUID()`）。売り手は、この番号の付いた URL を、買い手に自分で伝える。
7. `title.agree` を作る。入力は `{ trade, factsDigest, terms }`。
   - 押した人が、売り手でない事。`factsDigest` が、保存した値と同じである事（違えば 409「内容が変わりました。もう一度確かめてください。」）。`terms` が、売り買いの `terms_version` と同じである事。
   - 最初に同意した人が、買い手になる（`offered` の行だけを更新する書き方。2 人が同時に押しても、買い手は 1 人）。
8. 手数料の請求と、終わりを作る。
   1. `title.balance.received` の時、手数料が 1 円以上なら、行を足す（`addLine({ ownerId: 買い手, kind: 'broker_fee', amountMinor: fee_minor, reference: 'broker:' + 売り買いの番号, label: '名義の仲介の手数料', instant: true, detail: { tradeId } })`）。その行だけの明細（きっかけは `instant`）を作る。相殺は、本人が止めていなければ使う。番号を `fee_line_id` に保存する。
   2. 買い手は、「お金」の画面の「今すぐ払う」で払う（[task 213](213-akira-stripe-collection.md) の道）。
   3. `settleCollection`（成功）と `payByBalance` の最後で、その明細に `broker_fee` の行があれば、`tradeFinish(detail.tradeId)` を呼ぶ。
   4. `tradeFinish(tradeId)`: 状態が `balance_received` で、手数料の行が `paid`（または手数料が 0 円）の時だけ、次を書く。
      1. 名義の記録を足す（`cause = 'trade'`、持ち主は買い手、`trade_id`）。
      2. 預かり口（`hold:title:<番号>`）の残高が 1 円以上なら、取引 `title_done`（reference は `trade:<番号>`。動きは `title_release` `hold:title` → 買い手 : 残高の全部）。
      3. 売り買いを `done` にする。
      4. 途中で止まっても、もう一度呼べば続きを書く（記録・取引・状態のどれも、2 回書かれない）。
   5. 取りやめ（`title.cancel`、または `title.resolve` で `cancelled`）の時: 預かり口の残高が 1 円以上なら、取引 `title_cancel`（`title_release` `hold:title` → 売り手 : 残高の全部）。まだ払っていない手数料の明細は、取り消す（`voidStatement`）。もう払った手数料は、返金の操作（運営）で戻す。
9. 売り買いが終わった後に入金になる行を、正しい人へ書く。行に `title_trade_id` があり、その売り買いが、入金の時にもう `done` か `cancelled` の時は、預かり口を使わない。作者の分の行き先を、決まった人（`done` なら買い手、`cancelled` なら売り手）にして、`akiraPaidMoves` に渡す（`titleTradeId` は渡さない）。こうしないと、終わった売り買いの預かり口に、お金が残ります（J8）。
10. 預かっている行の返金を作る。`title_trade_id` がある行を返金する時、作者の分を戻す元の口は、入金の取引の `plan` に保存した行き先。その口が預かり口で、売り買いがもう終わっている時は、預かりを受け取った人の口から戻す。
11. 銀行振込を足す（手数料が高い時のため）。
    1. 「今すぐ払う」（`pay`）の答えに、払い方の一覧を足す。集金の額が `rules.bankFromMinor` 以上で、`bankFromMinor` が設定にある時だけ、`['card', 'bank']`。それ以外は `['card']`。
    2. `pay` に `method: 'bank'` が来た時: `startCollection(明細, { rail: 'stripe_bank', presence: 'on_session' })` → `akiraStripe().payCheckout` に、決済手段 `customer_balance`（`payment_method_types[0]=customer_balance`・`payment_method_options[customer_balance][funding_type]=bank_transfer`・`payment_method_options[customer_balance][bank_transfer][type]=jp_bank_transfer`）を付ける。形は、固定している版の資料で確かめる（指示書の R4）。
    3. 銀行振込は、入金が後から届く。読み直した結果の表（task 213 の手順 3）に、道が `stripe_bank` の時の行を足す: `requires_action`・`processing` は、**失敗にしない**。集金は `requested` のまま、待つ。`succeeded` は、カードと同じ。
    4. 待っている集金を、本人が取り消せるようにする。利用者の POST `pay.cancel`（入力は明細の番号）: 道が `stripe_bank` で `requested` の集金だけ。決済会社の PaymentIntent を取り消し（冪等キー `akira-cancel:<明細>:<回>`）、読み直して `canceled` を確かめてから、`settleCollection(canceled)`。
    5. 通知 `checkout.session.async_payment_succeeded`・`checkout.session.async_payment_failed` を、task 213 の通知の入口で受ける（番号で読み直して決める。同じ決まり）。
    6. 多く払った・少なく払った時の扱いは、決済会社の「顧客の残高」に残る（[設計書の 8 章](../../docs/noah/akira-payment-design.md#8-決済会社とのつなぎstripe)）。Noah の帳簿には、入金になった額だけを書く。運営の紙（[task 218](218-akira-go-live.md)）に、月に 1 回、顧客の残高を見る事を書く。
12. 入口に足す。
    - 利用者 GET `?trade=<番号>`: 売り手と買い手、そして、まだ買い手がいない `offered` の売り買いは、番号を知っている人のうち、本人が確かめられた人（入口の `requestUser` が本人を返す人）が読める。返す物は、Agent の名前、値段、手付、手数料、状態、重要な事の紙、次に押せる操作。**相手の本人の ID は返さない。**
    - 利用者 GET（引数なし）の答えに、`trades`（自分が売り手か買い手の、新しい 20 件）と、`titles`（自分が名義の持ち主の Agent）を足す。
    - 利用者 POST: 手順 5 の表の操作と、`pay.cancel`。
    - 運営 GET `?trades=1`（進行中の全部。頁に分ける）。運営 POST `title.record`・`title.freeze`・`title.resolve`。
13. 画面を作る（`components/noah-akira-title.tsx`。「お金」の画面の中に、箱「名義の売り買い」を 1 つ足す。`titleOpen` が偽の時は、箱を出さない）。
    - 一覧: 自分の売り買い（Agent の名前・値段・状態・次にする事）。
    - 売りに出す: 自分が名義の持ち主の Agent を選び、値段と手付を入れる。押す前に、手数料（買い手が払う額）と、重要な事の紙を見せる。
    - 1 件の画面（`/noah/manage/cloud?view=money&trade=<番号>`）: 上から、重要な事の紙 → 値段・手付・手数料 → 今の状態（順番の表の、どこにいるか）→ 次に押せる操作（1 つだけ）→ 「止めて、運営に相談する」。
    - 必ず出す文: 「代金は、買い手が売り手へ、銀行振込で直接払います。Noah は代金を預かりません。振込先は、2 人で確かめてください。」「Noah の画面に、口座の番号を入れないでください。」
    - **口座の番号を入れる所を、作らない**（R19）。
    - 運営の画面に、箱「名義の売り買い」を足す（進行中の一覧、止める、決める、名義の記録を足す）。
14. テスト `tests/noah-akira-title.test.mjs` を作る。設定は、試験の上書きで `titleOpen: true` だけを渡す。手数料の率（300）・最低額（5,000）・銀行振込を出す額（50,000）は、決めた値をそのまま使う。見る事:
    - **名義の記録。** 作者がいる行を初めて足すと、`first` の行が 1 つできる。2 回目は増えない。記録を UPDATE・DELETE すると、DB が断る。
    - **一周（見本 B1）。** 300 万円・手付 30 万円の申し出 → 同意 → 手付を送った → 受け取った → 残金を送った → 受け取った。手数料の行が 90,000 円でできる。入金の後、状態が `done`、名義の持ち主が買い手、`company` に 90,000（決済の実費を引く前）。
    - **仮の名義の間の預かり。** `deposit_received` の後に入金になった、その Agent の行（1,000 円。10%・実費は会社）の作者の分 900 円が、`hold:title:<番号>` に入る。売り手の残高は増えない。`done` で、900 円が買い手へ移る。預かり口の残りが 0。全部の合計が 0。
    - **取りやめ。** `agreed` で取りやめ → 預かりは無い。運営が `frozen` から `cancelled` に決めた時、預かった 900 円が売り手へ戻る。まだ払っていない手数料の明細が `void`。
    - **終わった後の入金。** 仮の名義の間に作った行が、`done` の後に入金になった時、作者の分が、預かり口ではなく買い手に入る。預かり口の残りは 0 のまま（J8）。
    - **預かった行の返金。** 預かり口にある間の返金は、預かり口から戻る。`done` の後の返金は、買い手の口から戻る。どちらも、全部の合計が 0。
    - **終わった後の売上。** `done` の後に足した行の作者の分は、買い手に入る（行を足す側が、古い作者を渡しても、名義の記録が勝つ）。
    - **代金を預からない。** 一周の後、帳簿の動きに、代金（3,000,000）と手付（300,000）の額の動きが 1 つも無い。帳簿に書かれたのは、手数料と、作者の分だけ。
    - **順番を守る。** 表に無い操作（例: `offered` で `title.balance.sent`）が 409。売り手の操作を買い手が押すと 403。関係の無い人が、同意の後の売り買いを読むと 404。
    - **同じ Agent に 2 つ目は作れない。** 進行中の売り買いがある Agent に、もう 1 つ申し出ると 409。
    - **紙が変わったら同意できない。** `factsDigest` が違う同意は 409。
    - **2 人が同時に同意。** 買い手は 1 人だけ。もう 1 人は 409。
    - **手数料が 0 円の設定。** 試験の上書きで `brokerFeeBps` と `brokerFeeMinMinor` を 0 にした時、`balance_received` で、すぐ `done` になる。行はできない。
    - **最低額。** 代金 100,000 円の申し出の手数料は 5,000 円（3% の 3,000 円より、最低額が大きい）。代金 300,000 円は 9,000 円。
    - **銀行振込。** 手数料 90,000 円の明細の `pay` の答えに、`['card', 'bank']`。49,999 円の明細は `['card']`。`method: 'bank'` で、偽の相手が `requires_action` を返す間、集金は `requested` のまま、明細は `collecting`。`succeeded` と実費（見本: 1.5% の 1,350 円）を返すと、入金になり、`psp:stripe` が −88,650。`pay.cancel` で `canceled`、明細は `past_due`。
    - **閉。** `titleOpen` が偽の時、利用者の操作が 404。名義の記録が無い Agent の行は、今までと同じ動き。箱が画面に出ない。
    - **相手の ID を返さない。** `?trade=` の答えに、相手の本人の ID が無い。
    - **口座の番号。** 画面の file に、口座の番号を入れる入力（`account`・`口座番号` の入力欄）が無い。
    - **監査。** 最後に、J1〜J11 が合格の値。
15. 画面を、390 px と 1280 px で開いて確かめる。検査を全部動かす。記録を直す。

## 受け入れ条件

- 手順 14 のテストが全部通る。前の作業票のテストと、今ある買い切りのテスト 3 本が、変わらず通る。
- 代金を受け取る・預かる・送る入口が、1 つも無い（R22）。口座の番号を受ける入口・入力が、1 つも無い（R19）。
- 計算枠で名義を買う入口が無い（R23）。
- `titleOpen` の既定が偽で、設定が無い時に、行を足す所の動きが、今までと同じ。
- realm `'live'` の売り買いを、試験の外で作っていない。

## やらない事

- **Agent の管理の持ち主（公開・編集の権限）を移す事。** この作業票で書き換えるのは、作者の分を受け取る人の記録だけです。公開・編集の権限を移す所は、今ある公開の仕組みを読んでから、別の作業票にします。報告の「次の事」に、読むべき file の名前を 1 行で書いてください。
- 代金のエスクロー、分割の支払い、名義を小口に分けて売る形。
- 売り物の一覧（マーケット）、値段の交渉、メッセージのやり取り。売り手は、URL を自分で伝えます。
- 利回り・見込みの表示。
- 計算枠の、作者と親への分け方（下書きの 2 章。みんなの計算の側の作業票）。
- 期限で自動に取りやめる仕組み（定期の呼び出し）。
