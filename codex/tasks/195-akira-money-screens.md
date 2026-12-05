# 195 — アキラ決済: 「お金」の画面・買う前の確かめ・運営の画面

進め方は [Codex への指示書](../../docs/noah/akira-payment-codex-playbook-20261205.md) の 9 章。止まる条件は 6 章。先に [task 192](192-akira-instant-purchase.md)・[193](193-akira-stripe-collection.md)・[194](194-akira-payout.md)。決済会社のテスト環境は要りません（画面は、入口の答えを出すだけです）。

## 目的

利用者が、自分のお金を 1 枚で見られるようにする（受け取り残高・まだ払っていない利用・明細・支払い方法・月の上限・相殺・払い出し）。買う前に、売り手・払う額・払う時・返金の決まりを確かめられるようにする。運営が、監査・集金・返金・払い出し・直しを、画面からできるようにする。

**設定が無い時（`NOAH_AKIRA` が `on` でない時）は、今の画面と 1 つも変わらない事。** 新しい押す所は、入口が `open: true` を返した時だけ出します。

## 今の状態（2026-12-05 に確かめた）

- 管理の画面は `app/noah/manage/[group]/page.tsx`。本人だけの項目は `lib/noah-management-routes.ts` の `noahOwnerManagementItems`（6 つ）と、一覧に無い 2 つ（`'profile'`・`'revenue'`）。`'revenue'` は、つながっている人にだけ、`components/noah-revenue-pack.tsx` の `NoahRevenuePackMenuItem` がタブを出します。**「お金」は、この `'revenue'` と同じ形で足します。**
- 定期便の利用者の画面は `components/noah-teikibin.tsx`（`/noah/teikibin`）。運営の画面は `components/noah-teikibin-operator.tsx`（`/noah/review/teikibin`。日本語だけ）。運営の画面の入口の一覧は `components/noah-review.tsx`。
- 買う前の箱は `components/sky-commerce.tsx` の 181〜189 行（`aria-label="アキラ決済の購入条件"`）。今は、値段・「買い切り」・テスト取引の印・条件のリンク・返金条件・確定の時の説明・買うボタンが出ています。
- 公開の場所（avoado.si）で開ける画面は、`services/sky-web/main-page-policy.mjs` の一覧にある物だけです。無い画面は 404 になります（`tests/noah-menu-served.test.mjs` の注釈）。`/noah/manage/cloud` と `/noah/review/teikibin` は、もう一覧にあります。
- 参加アプリの中で開くページは `components/noah-compute-pool-embed.tsx`。参加アプリは `toolkits/noah-shared-android` と、これから増える `toolkits/noah-compute-*`。今は、どちらにも、買う・払うの言葉とリンクがありません。

## 先に読むファイル（この順）

1. [設計書](../../docs/noah/akira-payment-design.md) の 10 章・11 章・7 章の R26・R28・R29・R33・R34・12 章の J13〜J15。[決定の記録](../../docs/noah/akira-payment-decisions-20261206.md) の 3.2〜3.5（画面に出す文が、書いてあります）。
2. `design/references/README.md` と、`components/` の参照の画像のうち、一覧・箱・タブの物（AGENTS.md §9）。
3. `app/noah/manage/[group]/page.tsx`（全部）。`lib/noah-management-routes.ts`（全部）。`components/noah-management-page.tsx`（全部）。
4. `components/noah-revenue-pack.tsx` の `NoahRevenuePackMenuItem`（16〜41 行）。
5. `components/noah-teikibin.tsx`（全部。入口の呼び方、`OWNER_SCOPE_HEADER`、閉の時の見え方、`t()` の使い方）。
6. `components/noah-teikibin-operator.tsx`（全部。下書き → 実行の 2 段、頁の「続きを読む」、送った後に入力を消す所）。`components/noah-review.tsx`（運営の入口の一覧）。
7. `components/sky-commerce.tsx` の 120〜190 行（買う前の箱と `checkout()`）。
8. `services/sky-web/main-page-policy.mjs` の、`'/noah/review/teikibin'` がある行の前後。
9. `tests/noah-teikibin.test.mjs` の中の、画面の file を読んで確かめている試験（`readFileSync` で探す）。同じ書き方を使う。

## 触ってよい所・触らない所

- 触ってよい: `components/noah-akira-money.tsx`・`components/noah-akira-money.module.css`・`components/noah-akira-operator.tsx`・`components/noah-akira-operator.module.css`・`app/noah/review/akira/page.tsx`（新しく作る）、`lib/noah-management-routes.ts`（手順 2 の 2 行）、`app/noah/manage/[group]/page.tsx`（手順 2 の `case` 1 つと import 1 行）、`components/noah-management-page.tsx`（手順 2 の 1 行）、`components/noah-review.tsx`（リンク 1 つ）、`components/sky-commerce.tsx`（手順 5 の箱だけ）、`services/sky-web/main-page-policy.mjs`（`'/noah/review/akira'` を 1 つ足す）、`lib/noah-akira-api.ts`（手順 1 の答えを足す）、`lib/noah-i18n*.ts`（画面の文）、`tests/noah-akira-ui.test.mjs`（新しく作る）、記録の 3 つ。
- 触らない: `noahOwnerManagementItems` の 6 つの並び、`components/noah-compute-pool*.tsx`、`toolkits/`、定期便の画面、今あるテストの期待値。

## 手順

1. 入口の答えに、画面が要る物を足す（`lib/noah-akira-api.ts`）。利用者 GET（引数なし）の答えに、次を足す。全部、実数か設定の値です。見込みは足しません（R29）。
   - `merchant`: `NOAH_AKIRA_MERCHANT` の値。無ければ `null`。
   - `limits`: `{ capDefaultMinor, capMaxMinor, thresholdMinor, minChargeMinor, graceDays, payoutMinMinor, payerTerms, payoutTerms, payoutStripeMonthlyMinor, payoutStripePerPayoutMinor, payoutStripeBps, payoutBankFeeMinor, brokerFeeBps, brokerFeeMinMinor }`（決めた値。画面の文に入れる数は、ここから読む。画面の file に、数字を書かない）。
   - `me.unpaidMinor`: まだ入金になっていない額（`unpaid()` の答え）。
   - `me.usageThisMonthMinor`: 今の月の、使った分の合計（`usageOf()` の答え。月の上限と比べる数）。
   - `me.payoutMinMinor`: その利用者が決めた最低額（無ければ `null`）。
   - `me.payoutAgreed`・`me.payoutQuote`: [task 194](194-akira-payout.md) の手順 4 が返す物（払い出しの実費への同意があるか。今の残高を払い出した時の、額・実費・届く額）。
   - `payoutOpen`: 払い出しが開いているか。
2. 管理の中に「お金」を足す。
   1. `lib/noah-management-routes.ts`: 型 `NoahOwnerManagementView` の最後に `| 'money'` を足す。`noahOwnerManagementView` の最初の行を `if (view === 'profile' || view === 'revenue' || view === 'money') return view;` にする。**`noahOwnerManagementItems` には足さない**（足すと、閉の時もタブが出て、今と見え方が変わるため）。
   2. `app/noah/manage/[group]/page.tsx` の `managementPanel` に `case 'money': return <NoahAkiraMoney />;` を足す。
   3. `components/noah-akira-money.tsx` に、タブの部品 `NoahAkiraMoneyMenuItem` を作る。`NoahRevenuePackMenuItem` と同じ引数（`href`・`current`・`editingAgent`・`activeRef`）。最初に 1 回だけ `GET /api/noah/akira` を呼び、答えの `open` が `true` の時だけ、タブ「お金」を描く。それ以外（閉・失敗・読み込み中）は `null` を返す。
   4. `components/noah-management-page.tsx` の `NoahRevenuePackMenuItem` の行の下に、`{owner && <NoahAkiraMoneyMenuItem href={noahManagementHref('cloud', 'money')} current={view === 'money'} editingAgent={editingAgent} activeRef={view === 'money' ? revealTab : undefined} />}` を足す。
   5. URL は `/noah/manage/cloud?view=money`。本人でない時は、今ある `NoahManagementSignIn` が出る（`ownerView` の仕組みが、そのまま働く）。
3. 利用者の画面 `NoahAkiraMoney` を作る。読むのは `GET /api/noah/akira`。書くのは `POST /api/noah/akira`（`OWNER_SCOPE_HEADER` に、答えの `ownerScope` を付ける。定期便の画面と同じ）。上から、次の順に置く。

   | # | 箱 | 出す物 | 押す所 |
   | --- | --- | --- | --- |
   | 1 | 受け取り残高 | `me.balanceMinor` を大きく。負の時は、見出しを「お戻しいただく額」にして、正の数で出す。realm が `test` の時は「テスト取引（お金は動きません）」の印 | — |
   | 2 | 今月の利用 | 月の上限（`me.capMinor`）と、今月の使った分（`me.usageThisMonthMinor`）を並べて「今月の上限 ○ 円のうち ○ 円」。その下に、まだ払っていない額（`me.unpaidMinor`）と、`openLines` の新しい 20 件（名前・額・日） | — |
   | 3 | 支払いが要る明細 | `statements` のうち、`open`・`past_due` で、集金の額が 50 円以上の物。合計・相殺の額・カードで払う額・期限 | 「今すぐ払う」（`pay`）。答えに URL があれば、そこへ移る |
   | 4 | 明細の記録 | `statements` の全部（月かきっかけ・合計・相殺・カード・状態）。1 枚を開くと `?statement=<番号>` を読み、行と分け前レシートを出す | 開く |
   | 5 | 支払い方法と月の上限 | `me.method` の短い名前（例: Visa 4242）。無ければ「まだ登録していません」。登録の前に、月の上限を入れる欄（0〜`limits.capMaxMinor` の整数。最初に入っている値は `limits.capDefaultMinor`）と、同意の文を出す | 「登録する」（月の上限を入れ、同意にチェックした後だけ押せる。`method.start` に `agreed: true`・`terms: limits.payerTerms`・`capMinor` を送る）。「外す」（`method.remove`） |
   | 6 | 設定 | 月の上限（0〜`limits.capMaxMinor`。0 にすると、後払いを使わない）。「受け取り残高を、自分の支払いに先に使う」（最初はオン）。払い出しの最低額（`limits.payoutMinMinor` 以上） | 「保存」（`settings`） |
   | 7 | 払い出し | 条件の文（下の「払い出しの文」）。`me.payoutQuote` がある時は「今の残高 ○ 円を払い出すと、実費は ○ 円、届く額は ○ 円です。」。`payouts` の記録（月・額・分担・戻した額・届く額・状態）。`payoutOpen` が偽の時は「払い出しは、まだ始まっていません。」 | `me.payoutAgreed` が偽の時だけ「この条件で、払い出しを受け取る」（`payout.agree` に `agreed: true`・`terms: limits.payoutTerms`）。同意の後は「同意を取り消す」（`payout.disagree`） |
   | 8 | 売上（自分が作者の時だけ） | `?sales=<月>` の行（Agent の名前・売れた額・Noah の分・決済の実費・受け取る額）。買った人の名前は出さない | 月を選ぶ |

   - 状態の言葉は、表にして 1 か所に置く。明細: `open`「支払い待ち」・`collecting`「確認中」・`paid`「支払い済み」・`past_due`「支払いが必要」・`void`「取り消し」。払い出し: `pending`「振込待ち」・`requested`「送金中」・`paid`「振込済み」・`failed`「やり直し待ち」・`held`「保留」・`unknown`「確認中」。
   - 同意の文（支払い方法の登録）は、次の 5 つを必ず含める。数は、`limits` から入れる。文の正式な形は、本人が決める（[task 198](198-akira-go-live.md) の紙）。この作業票では、この 5 つを短い文で書き、文の版は `limits.payerTerms` を使う。
     1. 何に使うか: 「Noah の利用料を、後払いで請求します。」
     2. いつ請求するか: 「まだ払っていない額が 1,000 円に届いた時と、月の終わりに、登録したカードへ請求します。」（1,000 は `limits.thresholdMinor`）
     3. 月の上限: 「この月に使った分の合計が、あなたが決めた月の上限を超える時は、有料の実行を始めません。上限を 0 円にすると、後払いを使いません。」
     4. 払えなかった時: 「カードで払えなかった時は、お知らせします。明細ができてから 14 日を過ぎると、新しい有料の利用を止めます。データと、支払いと、問い合わせは使えます。」（14 は `limits.graceDays`）
     5. やめ方: 「支払い方法は、いつでも外せます。」
   - 払い出しの文（7 の箱。[決定の記録の 3.2](../../docs/noah/akira-payment-decisions-20261206.md#32-問-3-払い出しの実費は受け取る人が持つ最低額は-3000-円) と同じ。数は `limits` から入れる）:
     1. 「払い出しで、Noah が取る手数料は 0 円です。」
     2. 「決済会社の送金の実費は、受け取る額から引きます。払い出しのあった月に 200 円、払い出し 1 回に 250 円、送る額の 0.25% です。」（200 は `limits.payoutStripeMonthlyMinor`、250 は `limits.payoutStripePerPayoutMinor`、0.25% は `limits.payoutStripeBps` を 100 で割った数）
     3. 「実費が、引いた額より少なかった時は、差を受け取り残高に戻します。」
     4. 「払い出すのは、受け取り残高が 3,000 円以上の月です。少ない月は、次の月へ繰り越します。」（3,000 は、その人の最低額。無ければ `limits.payoutMinMinor`）
     5. 銀行振込の人（`me.payoutQuote.rail` が `bank_manual`）で、`limits.payoutBankFeeMinor` が 0 の時は、2 の代わりに「今は、振込手数料を Noah が持ちます。」
   - 同意していない人には、4 の下に「この条件に同意するまで、払い出しは繰り越します。受け取り残高は、消えません。」を出す。
   - `me.restricted` が真の時は、一番上に「支払いが確認できるまで、新しい有料の利用を止めています。データと、支払いと、問い合わせは使えます。」と、3 の箱への移動を出す。
   - 入口が `{ open: false }` の時は、「準備中です。」だけを出す（額も、押す所も出さない）。
   - 額は、今ある `commerceAmount` と同じ見え方（円の整数。小数なし）。
4. 分け前レシートの見え方を、3 か所でそろえる（購入履歴・明細の中・売上）。[task 192](192-akira-instant-purchase.md) で作った見え方を、1 つの部品（`components/noah-akira-money.tsx` の `AkiraReceipt`）にして、3 か所から使う。
5. 買う前の箱（`components/sky-commerce.tsx` の 181〜189 行）に、最後の確かめを足す。**入口が `open: true` の時だけ**、今の値段の下に、次の 5 行を出す。閉の時は、今のまま。

   | 行 | 出す物 |
   | --- | --- |
   | 売り手 | `merchant`。realm が `test` で `merchant` が無い時は「テスト取引」 |
   | 払う額 | 今の値段（買う人が払う総額）。「税込」の字は、足さない（質問表の Q42 の答えの後に決める） |
   | 払う時 | 「Agent へつながった時に確定します。つながらない時は、取り消します。」 |
   | 払い方 | realm が `test` の時は「テスト取引（お金は動きません）」。残高とカードの内訳は、[task 199](199-akira-instant-stripe.md) で足す |
   | 返金 | 今ある `offer.refundPolicy` |

   realm が `live` で、`merchant` が無い時は、買うボタンを出さずに「準備中です。」を出す（[設計書の 9 章](../../docs/noah/akira-payment-design.md#9-設定と数字) の `NOAH_AKIRA_MERCHANT`）。この道は、試験でだけ通す。
6. 運営の画面 `components/noah-akira-operator.tsx` と `app/noah/review/akira/page.tsx` を作る。日本語だけ。上から、次の順に置く。危ない操作（締め・取り消し・返金・払い出しの実行・送金・直し）は、定期便の運営の画面と同じ「下書きを見る → 実行」の 2 段にする。`window.confirm` と `alert` は使わない。

   | # | 箱 | 読む物 | 押す所 |
   | --- | --- | --- | --- |
   | 1 | 監査 | `?audit=1`。J1〜J18 を 1 行ずつ（数・合格の値・合否）。`null` は「未測定」 | 読み直す |
   | 2 | 月の締め | 月を選ぶ。`?statements=<月>` | 「この月を締める」（`close`）。続きがある時は、もう一度押せる |
   | 3 | 集金 | `collecting`・`past_due` の明細と、`unknown` の集金 | 「期限の分を進める」（`collect.due`）。明細ごとに「取り消す」（`statement.void`。理由が要る） |
   | 4 | 返金 | 行の番号と理由（10 字以上）を入れる | 「返金する」（`refund`） |
   | 5 | 払い出し | 月を選ぶ。`payout.preview` の下書き（人数・総額・人ごとの額と道） | 「実行」（`payout.run`）。行ごとに「送金」（`payout.send`）・「結果を確かめる」（`payout.check`。`unknown` の行だけ）・「振込済みを記録」（`payout.paid`。振込の番号と、銀行に払った振込手数料の実額を入れる。送った後、入力を消す）・「失敗にする」・「やり直す」・「保留」・「保留を外す」。「振込の一覧（CSV）」（`?export=<月>`）。「決済会社の払い出しの実費を書く」（`payout.fee`。月・決済会社が請求した実額・理由を入れる。分担の合計の方が多い時は、差を戻す。戻した件数と額を出す） |
   | 6 | 突き合わせ | 月を選ぶ | 「決済会社の記録と比べる」（`reconcile`）。合わない物を一覧に出す |
   | 7 | 帳簿 | 口の名前を入れると、動きを新しい順に出す（`?ledger=<口>`。頁に分ける） | 続きを読む |
   | 8 | 直し | 出す口・入れる口・額・番号・理由（10 字以上） | 「直しを書く」（`adjust`） |

   - `components/noah-review.tsx` に、定期便のリンクと同じ形で、「アキラ決済の帳簿」（`/noah/review/akira`）のリンクを 1 つ足す。
   - `services/sky-web/main-page-policy.mjs` の、`'/noah/review/teikibin'` がある配列に `'/noah/review/akira'` を足す。
   - 審査者でない人が開いた時は、入口が 404 を返すので、「見つかりません。」だけを出す。
7. 参加アプリに、何も足していない事を確かめる試験を作る（J14）。`tests/noah-akira-ui.test.mjs` で、`components/noah-compute-pool-embed.tsx` と、`toolkits/noah-shared-android` と `toolkits/noah-compute-*`（ある物だけ）の下の全部の file の文字を読み、次の文字が 1 つも無い事を見る: `/api/noah/akira`・`view=money`・`/noah/review/akira`・`/api/sky/commerce`・`アキラ決済`・`今すぐ払う`。
8. 画面の試験を足す（同じ file）。画面の file を文字として読み、次を見る。
   - `NoahAkiraMoneyMenuItem` が、`open` が真でない時に `null` を返す書き方である。
   - `noahOwnerManagementItems` が 6 つのまま。
   - `mainPageStatus('/noah/review/akira')` が 200。`mainPageStatus('/noah/manage/cloud')` が 200。
   - 利用者の画面と買う前の箱に、次の言葉が無い: 「見込み」「予想」「平均」「目標」「解約しにくい」「無制限」。
   - 利用者の画面の文が、全部 `t(` を通っている（日本語の文字列を、`t(` の外に直接書いていない。定期便の試験に同じ確かめがあれば、同じ書き方を使う）。
   - 運営の画面に `window.confirm`・`alert(` が無い。
   - 利用者の画面の文に、決めた数を直接書いていない。確かめ方: 画面の file の、`t(` に渡している文の中に、「3,000」「30,000」「1,000 円」「200 円」「250 円」「0.25」「14 日」の文字が無い事。数は、入口の `limits` から読み、文に差し込む。差し込み方は、定期便の画面（`components/noah-teikibin.tsx`）が、額を文に入れている書き方と同じにする。
   - 払い出しの箱に、「Noah が取る手数料は 0 円」の文がある。「払い出しの手数料」を、Noah の料金として書いた文が無い。
   - 「登録する」の押す所が、月の上限の欄と、同意のチェックの両方が入るまで、押せない書き方である。
9. 画面を、自分で開いて確かめる（AGENTS.md §9）。`NOAH_AKIRA=on` を、手元の開発の設定にだけ入れる。390 px と 1280 px の幅で、次を見る。結果を、報告に書く。
   - 「お金」: 8 つの箱が、はみ出さずに並ぶ。押す所の高さが 44 px 以上。額が、折り返さずに読める。月の上限の欄に、最初に 3,000 が入っている。払い出しの箱に、今の残高での実費と届く額が出る。
   - 買う前の箱: 5 行が、買うボタンの上に出る。
   - 閉（`NOAH_AKIRA` を外す）: タブ「お金」が無い。買う前の箱が、今と同じ。`/noah/manage/cloud?view=money` を直接開くと「準備中です。」。
   - 運営: 監査の表が読める。危ない操作が 2 段になっている。
10. 検査を全部動かす。記録を直す。公開ソースを変えたので、AGENTS.md §8 の公開と本番の確かめまで行う（本番は閉なので、見え方が変わらない事を見る）。

## 受け入れ条件

- 手順 7・8 の試験が全部通る。今ある `tests/noah-menu-served.test.mjs`・`tests/noah-first-job-ui.test.mjs`・`tests/esim-purchase-recovery.test.mjs` と、買い切りのテスト 3 本が、変わらず通る。
- 閉の時、管理のタブ・買う前の箱・購入履歴の見え方が、今と同じ。
- 画面に出す額が、全部、入口の答えの実数である（画面の中で、足し算・掛け算で新しい額を作っていない。合計は、入口が返した物を出す）。
- 390 px と 1280 px の確かめの結果を、報告に書いた。

## やらない事

- 明細・払い出しの知らせ（メール・通知）。今ある知らせの仕組みがあるかを調べて、報告の「次の事」に 1 行で書く（指示書の B5）。
- 領収書・請求書の PDF、税の表示（質問表の Q42 の答えの後）。
- 参加アプリ・埋め込みページへの追加。
- 定期の呼び出し。
