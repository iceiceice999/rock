# 221 — アキラ決済: 名義の売り買いを「16%・売り手が払う・手数料が先」に直す（task 217 に当てる差分）

作成: 2026-12-11（Claude Fable 5.2）。設計の正本は [Agent の市場の設計書](../../docs/noah/agent-market.md) の 4 章です。**[task 217](217-akira-title-trade.md) を作る時に、この票を一緒に読みます。** 217 がまだ始まっていなければ、217 の手順に、この票の差分を当てた形で、1 回で作ります。217 がもう入っていれば、この票の差分だけを当てます。

進め方と、止まる条件は、[Codex への指示書](../../docs/noah/akira-payment-codex-playbook-20261205.md) のままです。**既定は閉（`titleOpen` が偽）のまま。** 開けません。

## 0. 何が変わったか（先に、これだけ読む）

| | 2026-12-06 の決まり（task 217 の文） | 今の決まり（この票） | 根拠 |
| --- | --- | --- | --- |
| 率 | 代金の 3% | 代金の 16% | 本人。2026-12-08 21:55「いや16%」、21:56「売買時」 |
| 払う人 | 買い手 | 売り手 | 本人。2026-12-09 00:44「売り手」 |
| 最低額 | 5,000 円 | 5,000 円（変えない） | 取り下げる言葉が無い |
| 手数料を払う時 | 売り手が残金を受け取った後 | 買い手が残金を送る前 | 設計書の 4.6（売り手が、代金を受け取った後に払わない事を、防ぐ） |
| 率の持ち方 | 数 1 つ（`brokerFeeBps`） | 段の表（今は、段が 1 つ） | 設計書の 4.5（後から、設定だけで段を足せる） |

決定の行は、[07](../../docs/structure/07-decisions-from-minutes.md) の 2026-12-11 の行にあります（この票と同じ PR で足しました）。**率の数を変える前に、07 のその行がある事を、自分の目で確かめてください。** 無ければ、止まって報告します。

## 1. 先に読むファイル（この順）

1. [Agent の市場の設計書](../../docs/noah/agent-market.md) の 4 章（特に 4.6 の表）と、10 章の数の表。
2. [task 217](217-akira-title-trade.md) の全部。
3. [アキラ決済の設計書](../../docs/noah/akira-payment-design.md) の 6.5・7 章の R6・R22・9 章。
4. `docs/contracts/noah-akira-v1.rules.json`、`lib/noah-akira-config.ts` の `AKIRA_DECIDED`、`lib/noah-akira.ts` の `akiraBrokerFee`、`docs/contracts/noah-akira-v1.sql` の 9（`noah_akira_trades`）。
5. 計算の見本 B1〜B3 がある所（task 210 の見本の file。名前は、`akiraBrokerFee` を呼んでいる試験から探す）。

## 2. 触ってよい所・触らない所

- 触ってよい: task 217 が挙げた file。`docs/contracts/noah-akira-v1.rules.json`・`docs/contracts/noah-akira-v1.sql`（下書きの表。**本番の D1 には、まだ当てていない事を確かめてから**）・`lib/noah-akira-config.ts`・`lib/noah-akira.ts`（手数料の式だけ）・見本の file・[アキラ決済の設計書](../../docs/noah/akira-payment-design.md) の 4.7・6.5・9 章・[決定の記録](../../docs/noah/akira-payment-decisions-20261206.md) の 3.9（「2026-12-11 に置き換わった」と 1 行足す。前の文は消さない）。
- 触らない: 売り買いの率（`takeBps`）・払い出し・相殺・月の上限の数。`lib/noah-agent-worth.ts`（評価額の式。もう入っています）。

## 3. 手順

### 3.1 手数料の式を、段の表にする

`lib/noah-akira.ts` に足します。`akiraBrokerFee` は、消さずに残します（前の見本が、そのまま通るように）。

```ts
/** 段の表。upToMinor は、その段が当てはまる代金の上の端（その額まで）。最後の段は null。bps は、その段の率（1 万分率）。 */
export type AkiraBrokerTier = { upToMinor: number | null; bps: number };

/** 名義の仲介の手数料（段つき）。段ごとに、その段に入る代金の分にだけ、その段の率を掛ける。各段で切り捨てて足す。最低額より少ない時は、最低額。 */
export function akiraBrokerFeeTiered(priceMinor: number, tiers: readonly AkiraBrokerTier[], minMinor: number): number
```

決まり:

- 段は、`upToMinor` の小さい順。最後の段だけ `null`。順番が違う・最後が `null` でない・`bps` が 0〜10000 の外・段が 0 個か 6 個より多い時は、設定の誤りです。設定の読み方の決まり（「JSON が壊れている…時は、全部を安全な側」）に合わせ、`titleOpen` を偽として扱います。
- 例（段が 1 つ: `[{ upToMinor: null, bps: 1600 }]`、最低 5,000）: 30,000 円 → 4,800 → **5,000 円**。300,000 円 → **48,000 円**。3,000,000 円 → **480,000 円**。
- 例（段が 3 つ: 1,000 万円まで 1600・1 億円まで 800・その上 300。**今は使わない。式の検査にだけ使う**）: 50,000,000 円 → 1,600,000 ＋ 3,200,000 ＝ **4,800,000 円**。100,000,000 円 → 1,600,000 ＋ 7,200,000 ＝ **8,800,000 円**。300,000,000 円 → 8,800,000 ＋ 6,000,000 ＝ **14,800,000 円**。
- 手数料が、表の上限（`fee_minor` の 99,999,999）を超える申し出は、409「この額の売り買いは、今は受けられません。」で断ります。

### 3.2 設定の数を直す

`rules.json` と `AKIRA_DECIDED` を、同じ PR で直します（2 つが同じ事を比べる試験が、もうあります）。

| 名前 | 前 | 今 |
| --- | --- | --- |
| `brokerFeeBps` | 300 | **消さない。** 1600 に直す（段の表が無い時の読み方を、残すため） |
| `brokerFeeTiers` | （無い） | `[{ "upToMinor": null, "bps": 1600 }]` |
| `brokerFeePayer` | （無い） | `"seller"`（`"seller"` か `"buyer"`。それ以外は、設定の誤り） |
| `brokerFeeMinMinor` | 5000 | 5000（変えない） |

- 手数料を出す所は、`brokerFeeTiers` があればそれを、無ければ `brokerFeeBps` の 1 段として、`akiraBrokerFeeTiered` で計算します。
- 設計書の 9 章の表と、決定の記録の 3.9 を、同じ PR で直します。3.9 は、前の文を残し、「2026-12-11: 16%・売り手に置き換わった。[07](../../docs/structure/07-decisions-from-minutes.md)」と足します。
- 見本 B1〜B3 は、前の数（3%・買い手）の見本として残し、名前に「（2026-12-06 の率）」と付けます。**消しません。期待の数も、変えません。** 新しい見本 B4〜B7 を足します。
  - B4: 3,000,000 円・手付 600,000 円・売り手が払う → 手数料 480,000 円。
  - B5: 30,000 円 → 5,000 円（最低）。
  - B6: 480,000 円を銀行振込で受ける（1.5%）→ 実費 7,200 円。`company` に入る額は、480,000（実費を引く前）。
  - B7: 480,000 円をカードで受ける（3.6%）→ 実費 17,280 円。
- B1〜B3 が、`AKIRA_DECIDED` の数を直に読んでいて、数を直すと落ちる時は、その見本が「決めた値」ではなく「見本に書いた率」を渡す形に直します。**期待の数は変えません。** 直した所と理由を、PR 本文に書きます。

### 3.3 表の下書きを直す（`docs/contracts/noah-akira-v1.sql` の 9）

まず、この表が本番の D1 に当たっていない事を確かめます（`drizzle/` に、`noah_akira_trades` を作る migration が無い事。あれば、止まって報告します。当たった表は、下書きを直すだけでは変わらないためです）。

- `state` の一覧に `'fee_paid'` を足す。`frozen_from` の一覧にも `'fee_paid'` を足す。
- 列を足す: `fee_payer TEXT NOT NULL CHECK (fee_payer IN ('seller', 'buyer'))`。申し出の時に、設定の `brokerFeePayer` を写して固定する（R6。後から設定を変えても、進行中の売り買いは変わらない）。

### 3.4 状態と操作を直す（task 217 の手順 5 の表を、次の表で置き換える）

`fee_payer` が `'seller'` の時の表です。`'buyer'` の時は、task 217 の表のまま動かします（前の動きを、壊さないため）。

| 今の状態 | 押す人 | 操作 | 次の状態 | 仮の名義 |
| --- | --- | --- | --- | --- |
| （無し） | 売り手 | `title.offer` | `offered` | いいえ |
| `offered` | 買い手 | `title.agree` | `agreed` | いいえ |
| `agreed`（手付が 1 円以上） | 買い手 | `title.deposit.sent` | `deposit_sent` | いいえ |
| `deposit_sent` | 売り手 | `title.deposit.received` | `deposit_received` | はい |
| `deposit_received`、または `agreed`（手付が 0 円） | （売り手の手数料の入金で、自動） | — | `fee_paid` | 手付を受け取った後なら、はい |
| `fee_paid` | 買い手 | `title.balance.sent` | `balance_sent` | 手付を受け取った後なら、はい |
| `balance_sent` | 売り手 | `title.balance.received` | `done`（すぐ終わる。手数料は、もう入っている） | — |
| `offered`・`agreed`・`deposit_sent` | 売り手か買い手 | `title.cancel` | `cancelled` | — |
| `agreed`・`deposit_sent`・`deposit_received`・`fee_paid`・`balance_sent` | 売り手か買い手か運営 | `title.freeze` | `frozen` | 止める前のまま |
| `frozen` | 運営 | `title.resolve` | 止める前の状態、または `cancelled` | — |

細かい決まり:

1. **手数料の行を作る時。** `fee_payer` が `'seller'` で、手数料が 1 円以上の時、次のどちらかで、行を足します（`addLine({ ownerId: 売り手, kind: 'broker_fee', amountMinor: fee_minor, reference: 'broker:' + 売り買いの番号, label: '名義の仲介の手数料', instant: true, detail: { tradeId } })`）。
   - 手付が 1 円以上: `title.deposit.received` の時。
   - 手付が 0 円: `title.agree` の時。
   - 同じ売り買いに、行を 2 回作らない（`reference` で 1 つ）。
2. **売り手の払い方。** 「お金」の画面の「今すぐ払う」（task 213 の道）。相殺は、本人が止めていなければ使う。50,000 円からは、銀行振込も出す（task 217 の手順 11 のまま）。
3. **入金になった時。** `settleCollection`（成功）と `payByBalance` の最後で、その明細に `broker_fee` の行があれば、`tradeFeePaid(detail.tradeId)` を呼ぶ。状態が `deposit_received`（または、手付 0 円の `agreed`）の時だけ、`fee_paid` にする。2 回呼んでも、1 回ぶんだけ動く。
4. **`fee_paid` より前は、`title.balance.sent` を 409 にする。** 文は「売り手が、まだ Noah の手数料を払っていません。払われるまで、残金を送らないでください。」。
5. **終わり。** `title.balance.received` の時、状態が `balance_sent` で、手数料の行が `paid`（または手数料が 0 円）なら、task 217 の `tradeFinish` と同じ事を、その場で書く（名義の記録を足す → 預かり口を買い手へ → `done`）。途中で止まっても、もう一度呼べば続きを書く。
6. **手数料が 0 円の設定。** 行は作らない。`deposit_received`（または、手付 0 円の `agreed`）から、すぐ `fee_paid` にする。
7. **取りやめた時の手数料。**
   - まだ払っていない明細は、取り消す（`voidStatement`）。
   - もう払った手数料は、`title.resolve` で `cancelled` に決める時に、運営が「返す・返さない」を選ぶ。入力に `refundFee: true | false` と、理由（10 字以上）を取る。`true` の時は、返金の操作（今ある運営の返金）で、**全額**を売り手に戻す。決済の実費は、会社が持つ。既定は `true`（設計書の 4.6 の仮の決め。本人が変える時は、07 に行が足される）。
   - `fee_paid` の後は、`title.cancel`（片方だけの取りやめ）を、押せない。止める時は `title.freeze`。
8. **画面の文を直す。**
   - 売りに出す画面: 「仲介の手数料（売り手が払います）: 代金の 16%。最低 5,000 円。この売り買いでは ○○ 円。」「手数料は、買い手が残金を送る前に、払います。」「手付は、手数料より多い額をおすすめします。」
   - 1 件の画面（買い手）: `fee_paid` になったら「売り手が、Noah の手数料を払いました。残金を送れます。」。それまでは「売り手が Noah の手数料を払うまで、残金を送らないでください。」
   - 1 件の画面（売り手）: 手数料の行ができたら「手数料 ○○ 円を、払ってください。」と、「今すぐ払う」への入口。
   - 率の数を、文に直に書かない。設定から読んで出す（段が複数ある時は、段を全部出す）。
9. **重要な事の紙に足す 1 行。** 「手数料: ○○ 円（売り手が払う）。売り手の手取り: ○○ 円。」（`noahDeal` を使う。`lib/noah-agent-worth.ts`）。利回りと、元を取る月数は、**出さない**（task 217 の決まりのまま）。

### 3.5 テスト（`tests/noah-akira-title.test.mjs` に足す。task 217 の手順 14 の一覧のうち、手数料と順番の所を、次で置き換える）

- **式。** 3.1 の例の数（段が 1 つの 3 例、段が 3 つの 3 例）。段の誤り（順番が違う・最後が `null` でない・7 個）は、設定の誤りになり、利用者の操作が 404。
- **一周（見本 B4）。** 300 万円・手付 60 万円。申し出 → 同意 → 手付を送った → 受け取った。**売り手に**、480,000 円の手数料の行ができる。買い手には、行ができない。売り手が払う → `fee_paid`。買い手が残金を送った → 売り手が受け取った → その場で `done`。名義の持ち主が買い手。`company` に 480,000（実費を引く前）。
- **手数料の前に、残金を送れない。** `deposit_received` で `title.balance.sent` を押すと 409。
- **手付が 0 円。** 同意の時に、売り手に行ができる。払うと `fee_paid`。
- **取りやめと、手数料の返し方。** `fee_paid` の後に、運営が `refundFee: true` で `cancelled` に決める → 売り手に 480,000 円が戻る。`company` の残りが、実費ぶんだけマイナス。`refundFee: false` → 戻らない。どちらも、全部の合計が 0。
- **`fee_paid` の後は、片方だけで取りやめられない。** `title.cancel` が 409。
- **固定。** 申し出の後に、設定の `brokerFeePayer` を `'buyer'` に変えても、その売り買いは、売り手が払う形のまま。
- **前の動き。** `brokerFeePayer: 'buyer'`・`brokerFeeTiers` 無し・`brokerFeeBps: 300` の上書きを渡すと、task 217 の一周（見本 B1。買い手に 90,000 円）が、そのまま通る。
- **最低額。** 代金 30,000 円の手数料は 5,000 円。
- **代金を預からない。** 一周の後、帳簿の動きに、代金（3,000,000）と手付（600,000）の額の動きが 1 つも無い。
- **監査。** 最後に、J1〜J11 が合格の値。

## 4. 受け入れ条件

- 3.5 のテストが全部通る。task 217 のテスト（この票で置き換えた所を除く）と、前の作業票のテストが、変わらず通る。
- B1〜B3 の期待の数が、変わっていない。B4〜B7 が通る。
- `rules.json` と `AKIRA_DECIDED` が同じ（今ある試験）。
- 代金を受け取る・預かる・送る入口が、1 つも無い（R22）。
- `titleOpen` の既定が偽のまま。realm `'live'` の売り買いを、試験の外で作っていない。
- 記録: `CHANGELOG.md` の先頭・`codex/tasks/00-index.md`・設計書の 4.7 と 9 章・決定の記録の 3.9。

## 5. 止まって、本人に聞く事

- `noah_akira_trades` が、もう本番の D1 に当たっていた時。
- 07 に、2026-12-11 の行が無い時。
- B1〜B3 の期待の数を、変えないと通せない時（変えずに、止まります）。

## 6. やらない事

- 段を 2 つ以上にする事（設計書の 4.5 は、Claude の案です。決めるのは本人です）。
- 売り場・「買いたい」・申し出・入札（[task 222](222-noah-title-market.md)）。運用の権限の付け替え（[task 223](223-noah-title-control-and-care.md)）。交換。
- 利回り・見込み・評価額を、売り買いの画面に出す事。
- `titleOpen` を真にする事。決済会社への申込・問い合わせ（AGENTS.md §6）。
