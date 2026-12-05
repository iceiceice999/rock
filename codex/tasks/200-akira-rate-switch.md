# 200 — アキラ決済: 売り買いの率を「0%＋決済の実費は作者」に切り替える（本人の一言の後だけ）

進め方は [Codex への指示書](../../docs/noah/akira-payment-codex-playbook-20261205.md) の 9 章。止まる条件は 6 章。先に [task 192](192-akira-instant-purchase.md)。

## 始める条件（ここを満たすまで、何も変えない）

**[07](../../docs/structure/07-decisions-from-minutes.md) に、次の 3 つが入った、本人の言葉つきの行がある事。**

1. 日付が 2026-12-06 より後（同じ日なら、00:12 より後）。
2. 「売り買いの率を、今すぐ 0 に切り替える」という中身。2026-10-10 の条件（従量の粗利が固定費を 3 か月続けて上回った時）を取り下げる事が、分かる事。
3. 切り替える範囲（下の A か B）。

行が無い時・中身が足りない時は、**始めません。** 指示書の 6 章の 9 に当たります。報告に「07 に行がありません。task 200 は始めていません」と書いて、次の作業票へ進みます。自分で 07 に行を足しません。

なぜ、こうしているか。確定している決まり（[product-baseline](../../docs/product-baseline.md)「透明な料金と実行保留」）は、こうです。

> SkyのTool売上手数料は当面10%。従量の粗利が固定費を3か月連続で上回った時に取り分0へ切り替える。0は決済実費まで0という意味ではない。

向き（目標は 0%。0% でも、決済の実費は実額）は、決まっています。決まっていないのは、切り替える時です。本人が「今すぐ」と言うまで、率は 10% のままです（[決定の記録の 4.1](../../docs/noah/akira-payment-decisions-20261206.md#41-問-1-売り買いの率をいつ-0-に切り替えるか)）。

## 範囲

| 範囲 | 切り替える道 | この作業票 |
| --- | --- | --- |
| A | アキラ決済の買い切りだけ（帳簿を通る道。[設計書の 2.5](../../docs/noah/akira-payment-design.md#25-今ある-8-本の道) の 2 番） | 下の手順で、最後まで作る |
| B | A に足して、今ある Stripe の買い切り（1 番）と、専用 Linux の Agent 料（3 番） | **A だけを作り、B の分は、止まって報告する**（下の「範囲 B の時」） |

07 の行に範囲が無い時は、止まって、本人に聞きます。自分で選びません。

## 目的

アキラ決済の買い切りで、会社の取り分を 0 円にする。決済会社の実費（実額）は、作者の受け取りから引く。買った人と作者に、分け前レシートで、行き先を見せる。

1,000 円の買い物なら、今は「作者 900 円、Noah 100 円（このうち 36 円を、Noah が決済会社へ払う）」です。切り替えた後は「作者 964 円、決済会社 36 円、Noah 0 円」になります（見本 P1 と P2）。

## 今の状態（2026-12-06 に確かめた）

- 率は、`lib/sky-marketplace-policy.ts` の `SKY_MARKETPLACE_COMMISSION_BPS = 1_000`。同じ file に、`SKY_MARKETPLACE_COMMISSION_LABEL = '10%'`・`marketplaceCommissionMinor`・`marketplaceProviderNetMinor`。
- この率を使っている所は 4 つ。
  1. `lib/sky-commerce.ts` の 292 行の辺り（注文を作る時の `commissionMinor`。Stripe の道と、アキラ決済の道の、両方が通る）。
  2. `lib/sky-stripe.ts` の 325 行の辺り（Stripe の道の、会社の取り分）。
  3. `lib/sky-linux-service.ts` の 563 行の辺り（専用 Linux の Agent 料）。
  4. `components/sky-commerce.tsx` の 322 行（売る人が値段を入れる画面の、受取分の計算）。
- 画面の文は 3 か所。`components/sky-commerce.tsx` の 371 行「あなたの受取分」「Noah手数料 10%」、372 行「決済処理の費用はNoahの手数料から負担します。」、235 行「受取分」。`components/sky-marketplace.tsx` の 511 行「売上が発生するToolのNoah手数料は10%。」。
- 試験は 2 本。`tests/sky-marketplace.test.mjs` の 152〜155 行（10,000 円 → 1,000 円と 9,000 円。画面の文「Noah手数料は10%」）。`tests/sky-commerce.test.mjs` の 262・267・288 行（Stripe の道の 1,000 円）と、889 行（アキラ決済の 300 円の注文の `commission_minor` が 30）。
- 確定している決まりの file は 3 つ。`docs/product-baseline.md` の 168 行と 356 行。`data/product-baseline.json` の `commercialPolicy`・`skyNetworkEconomy.tobSkySalesCommissionBps`・`skyMarketplacePayments.commissionBps`・`skyFee`（`currentBps`・`targetBps`・`zeroMeans`・`switchCondition`）。`scripts/check-product-baseline.mjs` の 1333 行の辺り（10% である事）と 1557 行の辺り（`skyFee.currentBps` が `commissionBps` と同じ事）。
- アキラ決済の帳簿は、率と、実費を持つ側を、行ごとに固定して計算します（`take_bps`・`psp_bearer`。[task 190](190-akira-ledger-core.md)・[task 191](191-akira-ledger-store.md)）。今の決めた値は `takeBps` が 1000（`SKY_MARKETPLACE_COMMISSION_BPS` を読む）、`pspBearer` が `'company'` です。

行の番号は、2026-12-06 の main の物です。始める時に、自分で開いて、同じ中身かを確かめます。違う時は、指示書の 5 章の R3 です。

## 先に読むファイル（この順）

1. 07 の、始める条件の行。
2. [決定の記録](../../docs/noah/akira-payment-decisions-20261206.md) の 4.1・6 章。
3. [設計書](../../docs/noah/akira-payment-design.md) の 4.1・4.5・6.3・7 章の R6・R12・18 章（見本 P1〜P3）。
4. `lib/sky-marketplace-policy.ts`（全部）。`lib/sky-commerce.ts` の `checkout`（注文を作る所）。`components/sky-commerce.tsx` の 225〜240 行と 316〜380 行。
5. `tests/sky-commerce.test.mjs` の、アキラ決済の試験（846〜915 行の辺り）。
6. [task 192](192-akira-instant-purchase.md)・[task 199](199-akira-instant-stripe.md) の、試験の数。

## 触ってよい所・触らない所（範囲 A）

- 触ってよい: `docs/contracts/noah-akira-v1.rules.json`（手順 2 の 2 つの鍵だけ）、`lib/noah-akira-config.ts`（同じ 2 つの鍵）、`lib/sky-commerce.ts`（手順 3 の 1 か所）、`components/sky-commerce.tsx`（手順 4・5 の文）、`lib/noah-i18n*.ts`、`tests/noah-akira*.test.mjs`（手順 6 の表の数）、`tests/sky-commerce.test.mjs`（889 行の 1 つの数だけ）、`docs/product-baseline.md`（手順 7 の 1 文を足すだけ）、`docs/structure/05-business.md`、`docs/services/noah-agent-purchase.md`、`docs/noah/akira-payment-design.md`（9 章・16 章の、問 1 の行）、`docs/noah/akira-payment-decisions-20261206.md`（1 章と 4.1）、記録の 3 つ。
- 触らない: `lib/sky-marketplace-policy.ts`（範囲 A では、値を変えない。ほかの道が、同じ値を使うため）、`lib/sky-stripe.ts`、`lib/sky-linux-service.ts`、`components/sky-marketplace.tsx`、`tests/sky-marketplace.test.mjs`、`data/product-baseline.json`、`scripts/check-product-baseline.mjs`、移行。

## 手順（範囲 A）

1. 07 の行を読み、報告の最初に、その行をそのまま写す。範囲が A か B かを書く。
2. 決めた値を直す。**2 つの file を、同じコミットで直す。**
   - `docs/contracts/noah-akira-v1.rules.json` の `rules.takeBps` を 0 に、`rules.pspBearer` を `"creator"` にする。`sources` の 2 つの鍵を、「07 の（日付）の行。アキラ決済の買い切りは、会社の取り分 0。決済の実費は作者」に直す。`decidedAt` は変えない。
   - `lib/noah-akira-config.ts` の `AKIRA_DECIDED.takeBps` を、`SKY_MARKETPLACE_COMMISSION_BPS` を読む形から、数字の 0 に変える（import を消す）。`pspBearer` を `'creator'` にする。`AKIRA_CLOSED` も、同じ 2 つの値にする。
   - `tests/noah-akira.test.mjs` の「`takeBps` が `SKY_MARKETPLACE_COMMISSION_BPS` と同じ」の確かめを、「`takeBps` が 0」に直す。これは、本人の決定で、決まりが変わったための直しです。報告に、直した行を書きます。
3. アキラ決済の注文の、会社の取り分を、帳簿と同じ決まりで作る。`lib/sky-commerce.ts` の、注文を作る所の `commissionMinor: marketplaceCommissionMinor(offer.amountMinor)` を、次の形にする。

   ```ts
   commissionMinor: local ? akiraCommissionMinor(offer.amountMinor, akiraRules) : marketplaceCommissionMinor(offer.amountMinor),
   ```

   - `akiraCommissionMinor(amountMinor, rules)` は、`lib/noah-akira.ts` に足す。中身は `Math.floor((amountMinor * rules.takeBps) / 10000)`（安全な整数の範囲を確かめる）。
   - `akiraRules` は、`handleSkyCommerce` で `parseAkiraRules(runtime.NOAH_AKIRA_RULES)` を読み、`skyCommerce(...)` に渡す（[task 192](192-akira-instant-purchase.md) で足した `ledger` の引数と、同じ渡し方）。帳簿が閉（`ledger` が `null`）の時も、同じ値を使う。
   - `local` が偽（Stripe の道）の時は、今のまま。1 文字も変えない。
   - もう作ってある注文の `commissionMinor` は、変えない（注文の額と取り分は、作った時に固定。[sky-commerce-design.md](../../docs/sky-commerce-design.md) の I03）。
4. 売る人が値段を入れる画面（`components/sky-commerce.tsx` の 371・372 行）を、アキラ決済の時だけ、次の文にする。アキラ決済かどうかは、今ある `sandbox` の判定（同じ画面で、受取先の登録に使っている物）を読む。Stripe の道の時は、今の文のまま。
   - 「あなたの受取分（決済の実費を引く前）」: 値段そのまま。
   - 「Noah手数料 0%」: 0 円。
   - 「決済会社の実費（実額）は、あなたの受取分から引きます。額は、売れた後の分け前レシートに出ます。」
   - 率や、実費の見込みの額を、書かない（[設計書の R29](../../docs/noah/akira-payment-design.md#7-規則)）。
5. 購入履歴の、売り手に見せる「受取分」（235 行）を直す。分け前レシート（[task 192](192-akira-instant-purchase.md) の `receipt`）がある注文は、レシートの `receive` を出す。無い注文（前の注文・Stripe の道）は、今のまま。
6. 試験の数を、新しい決まりに合わせる。**直してよい数は、この表の物だけです。** ほかの期待値は、変えません。値段は 300 円、試験用の決済会社の実費は見本（3.6% の四捨五入）です。

   | 試験 | 場面 | 今の数（10%・実費は会社） | 新しい数（0%・実費は作者） |
   | --- | --- | --- | --- |
   | `tests/sky-commerce.test.mjs` の 889 行 | アキラ決済の 300 円の注文の `commission_minor` | 30 | 0 |
   | task 192 | 確定の後（全部カード。実費 11） | 作者 270・`company` 19・`psp:akira_test` −289 | 作者 289・`company` 0・`psp:akira_test` −289 |
   | task 192 | 返金の後 | 作者 0・`company` −11・`psp:akira_test` 11 | 作者 −11・`company` 0・`psp:akira_test` 11 |
   | task 192 | 買った人のレシート | `toCreator` 270・`toCompany` 30・`toPsp` 11 | `toCreator` 289・`toCompany` 0・`toPsp` 11 |
   | task 192 | 作者のレシート | `sold` 300・`company` 30・`pspShare` 0・`receive` 270 | `sold` 300・`company` 0・`pspShare` 11・`receive` 289 |
   | task 199 の場面 a | 残高 0。カード 300・実費 11 | 作者 270・`company` 19・`psp:stripe` −289・買った人 0 | 作者 289・`company` 0・`psp:stripe` −289・買った人 0 |
   | task 199 の場面 b | 残高 100。相殺 100・カード 200・実費 7 | 作者 270・`company` 23・`psp:stripe` −193・買った人 0 | 作者 293・`company` 0・`psp:stripe` −193・買った人 0 |
   | task 199 の場面 c | 残高 280。相殺 250・カード 50・実費 2 | 作者 270・`company` 28・`psp:stripe` −48・買った人 30 | 作者 298・`company` 0・`psp:stripe` −48・買った人 30 |
   | task 199 の場面 d | 残高 500。相殺 300・カード 0 | 作者 270・`company` 30・`psp:stripe` 0・買った人 200 | 作者 300・`company` 0・`psp:stripe` 0・買った人 200 |
   | task 199 の場面 b の返金 | 決済会社へ 200 円の返金 | 作者 0・`company` −7・`psp:stripe` 7・買った人 100 | 作者 −7・`company` 0・`psp:stripe` 7・買った人 100 |

   - 返金の後、作者の残高が負になります。決済会社が、返金しても、元の手数料を返さないためです。決済の実費を持つ側（作者）が持ちます（[設計書の 4.5](../../docs/noah/akira-payment-design.md#45-返金)）。負の残高は、次の受け取りから先に埋まります。
   - まだ作っていない作業票の試験は、作る時に、新しい数で作ります。
   - 足す試験: 切り替えの前に作った行（`take_bps` が 1000）は、切り替えの後に入金になっても、作者 270・`company` 19 のまま（R6。分け方は、行を作った時に固定）。Stripe の道の注文の `commission_minor` は、1,000 円（10,000 円の時）のまま。
7. 文書を直す。
   - `docs/product-baseline.md` の 168 行の文の後ろに、1 文を足す。「（日付）の本人指示で、アキラ決済の買い切りは、この条件を待たずに取り分 0 にした。決済の実費は作者が持つ。ほかの道は 10% のまま。」。今ある文は、消さない。
   - `npm run baseline:check` を動かす。**落ちた時は、`data/product-baseline.json` と `scripts/check-product-baseline.mjs` を自分で直さずに、止まって報告する**（確かめの道具を直すのは、本人の判断が要るため）。
   - `docs/structure/05-business.md` の「アキラ決済の設計」の節、`docs/services/noah-agent-purchase.md` の「Wallet」の行、設計書の 9 章と 16 章の問 1 の行、決定の記録の 1 章と 4.1 を、「切り替えた。日付。範囲 A」に直す。
8. 画面を、390 px と 1280 px で開いて確かめる（売る人の値段の画面、購入履歴、分け前レシート）。検査を全部動かす。記録を直す。

## 範囲 B の時（A を作った後、止まって報告する）

今ある Stripe の買い切りは、買った人のお金を、作者の受取先へ、その場で分ける形（destination charge）です。この形では、決済会社の実費は、会社の取り分から引かれます。会社の取り分を 0 にすると、実費（3.6%）が、会社の持ち出しになります。「決済の実費は作者」にするには、作りを変える必要があります。専用 Linux の Agent 料も、同じ関数を使っていて、通貨が米ドルです。

だから、範囲 B の分は、作らずに、次の 3 つを報告に書いて、本人に選んでもらいます。

1. Stripe の買い切りを、アキラ決済の道へ移す（買い切りは、もともとアキラ決済に代える決定がある。2026-12-05）。Stripe の道の率は、移すまで 10% のまま。
2. Stripe の道のまま、会社の取り分を「実費の見込み」にする（実額ではなく、見込みになる。「実費は実額」の決まりと合わない）。
3. Stripe の道のまま、会社の取り分を 0 にして、実費は会社が持つ（「0 は決済実費まで 0 という意味ではない」の決まりと合わない）。

範囲 B で要る直し（選んだ後の作業票に書く物）: `lib/sky-marketplace-policy.ts` の値と `'10%'` の文字、`components/sky-marketplace.tsx` の 511 行の文、`tests/sky-marketplace.test.mjs` の 152〜155 行、`tests/sky-commerce.test.mjs` の 262・267・288 行、`data/product-baseline.json` の 3 つの数と `skyFee`、`scripts/check-product-baseline.mjs` の 2 つの確かめ、`docs/sky-commerce-design.md` の 21・29 行。

## 受け入れ条件（範囲 A）

- 07 に、始める条件の行がある。報告の最初に、その行が写してある。
- `docs/contracts/noah-akira-v1.rules.json` と `AKIRA_DECIDED` が同じ（`takeBps` は 0、`pspBearer` は `'creator'`）。
- 手順 6 の表の数になっている。表に無い期待値を、変えていない。
- `git diff origin/main -- lib/sky-marketplace-policy.ts lib/sky-stripe.ts lib/sky-linux-service.ts components/sky-marketplace.tsx tests/sky-marketplace.test.mjs data/product-baseline.json scripts/check-product-baseline.mjs` が空。
- Stripe の道の注文の取り分が、今と同じ。切り替えの前に作った行の分け方が、変わっていない。
- 全部の口の合計が 0（J1）。行ごとに「作者の分＋会社の分＋実費の分担」が行の額と同じ（J3）。

## やらない事

- 07 に行が無いまま、始める事。07 に、自分で行を足す事。
- 範囲 B の直し。
- 使った分（`agent_usage`）の率を、別の数にする事（買い切りと同じ `takeBps` を使う）。
- 率を、作者ごと・Agent ごとに変える仕組み。
- 前の注文・前の行の取り分を、さかのぼって直す事。
