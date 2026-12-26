# アキラ決済 設計書（お金の入口・帳簿・出口）

作成: 2026-12-05（Claude Fable 5.2）。2026-12-06 に、本人の決定を入れて直しました（[決定の記録](akira-payment-decisions-20261206.md)）。読む人: 本人（ノエル）・Kaiya・Codex。照合した main: `76da888`（2026-12-06）。お金の道と、管理の画面の作りは、書き始めた時の `064e3f0` から変わっていません。
実装の進め方は [Codex への指示書](akira-payment-codex-playbook-20261205.md)、本人が決めた事は [決定の記録](akira-payment-decisions-20261206.md)、決めた値は [contracts/noah-akira-v1.rules.json](../contracts/noah-akira-v1.rules.json)、Jev が判定する合格条件の 1 枚は [services/noah-akira-payment.md](../services/noah-akira-payment.md)、表の下書きは [contracts/noah-akira-v1.sql](../contracts/noah-akira-v1.sql)、計算の見本は [contracts/noah-akira-v1.vectors.json](../contracts/noah-akira-v1.vectors.json)。

**これは設計です。本物のお金は、まだ 1 円も動きません。** 数字は、本人が 2026-12-06 に決めた値です（9 章）。まだ決まっていない事は、16 章にあります。数字を変えられるのは本人だけです（AGENTS.md §3）。法律と税の答えでもありません。Claude は弁護士でも税理士でもありません。確かめる事は [質問表](legal-questions.md) の 7 章に足しました。

## 0. 元の言葉

本人（2026-12-05 21:02）:

- 「iphoneアプリは計算分散システムのオンオフにしか使わないから考えなくていいよ」
- 「決済システムの設計書お願い。codexはメタ認知とか詳しいことできないから懇切丁寧にやってね」

本人（2026-12-06 00:12）。Claude が出した 14 の問いと「私の案」の表への答え:

- 「それそのままcodex用に懇切丁寧に設計書にしてください。よろしくお願いします。」

Claude は、これを「表の案のまま決める」と読みました。問 2〜12 が決まりました。問 1 は 2026-12-11 の本人の決定で決まりました（0%）。問 13・14 は、まだ待っています（16 章。くわしくは [決定の記録](akira-payment-decisions-20261206.md)）。

2026-12-05 の会話（2 人。誰の発言かは確かめていない。意向として書く）:

- 「いちいち決済通すと手数料やばいから、とりあえずサービス内トークンにできないかな」
- 「でもやっぱり換金しなきゃいけないのがネックだね」

前からの本人の決定（変えない）:

| 日付 | 決定 | 出どころ |
| --- | --- | --- |
| 2026-10-07 | 「より接続しやすく、より解約しやすく、開発者側も手数料を取られないように」 | [services/noah-agent-purchase.md](../services/noah-agent-purchase.md) |
| 2026-10-10 | アカウントは無料。従量は、累計のしきい値 1,000 円か月末に、登録したカードへ後払い。本人が月の上限を決める。消費者の残高（先に入れておくお金）は持たない | [product-baseline.md](../product-baseline.md) |
| 2026-10-10 | 売り買いの率は当面 10%。従量の粗利が固定費を 3 か月続けて上回った時に、0 へ切り替える。0% は「会社の取り分 0、決済の実費は実額」という意味。作者への払い出しは月末締め・翌月末払い | [product-baseline.md](../product-baseline.md)「透明な料金と実行保留」・[sky-network-economy.md](../sky-network-economy.md) |
| 前から | 払い出しで Rock が取る手数料は 0。外の決済・送金の実費は、ある事・誰が持つか・額・事前の同意を、別に表示する | [product-baseline.md](../product-baseline.md) の RQ15 |
| 2026-11-22 | お金がほしい人は Agent を作る側で稼ぐ。一般の利用者は配給（定期便） | [spec-124](spec-124-teikibin-ledger.md) の 1 章 |
| 2026-11-27 | 初回の体験を超えて使う人は eSIM 月 800 円（候補）。払い方は、還元から引く形とカードの形の両方を残す | [05](../structure/05-business.md) |
| 2026-12-05 | Agent・Tool の買い切りの決済の名前は「アキラ決済」。Stripe に代えて自社の処理を使う。まずテスト台帳で、仮売上 → 接続 → 確定か取消 | [07](../structure/07-decisions-from-minutes.md) |

## 1. 一言で

**Noah の中のお金の動きを、全部、自社の帳簿に書きます。外の決済会社を通るのは、お金が入る時と出る時だけにします。** 円で買うコインは作りません。

```mermaid
flowchart LR
  B[払う人] -- カード・銀行振込 --> P[決済会社]
  P -- 入金を確かめる --> L[アキラ決済の帳簿]
  L -- 作者の分 --> C[作者の受け取り残高]
  L -- 会社の分 --> A[会社]
  C -- 自分の支払いに先に使う --> L
  C -- 月 1 回の払い出し --> K[作者の銀行口座]
```

利用者に見える形は 3 つです。

1. **買う。** Agent のカードで「アキラ決済で購入する」を押す。今と同じ。
2. **月に 1 枚の明細。** 月額と、使った分を、月に 1 回まとめてカードで払う。携帯の料金と同じ形。
3. **受け取り残高。** 自分の Agent が売れた分がたまる。自分の支払いに先に使われ、残りは月に 1 回、銀行口座に届く。

買うたびに、払ったお金の行き先を見せます（分け前レシート）。下は、今の決まり（売り買いの率 10%）の 1,000 円の買い物です。数は、検算済みの見本 P1 です（18 章）。

| 行き先 | 額 |
| --- | --- |
| 作者 | 900 円 |
| Noah | 100 円（このうち 36 円を、Noah が決済会社へ払う） |

売り買いの率を「0%＋決済の実費」に切り替えた後は、同じ買い物が「作者 964 円、決済会社 36 円、Noah 0 円」になります（見本 P2）。**2026-12-13 に切り替えました。** 2026-12-11 17:59・18:17 の本人の決定（「ゼロでいい。こっちは」。07 の 2026-12-11 の行）で、利用者が作った Agent の使用（`agent_usage`）と買い切り（`purchase`）の会社の取り分は 0% です（2026-10-10 の「3 か月続けて上回った時」の条件は、この決定で上書き）。決済の実費は受け取る側が持ちます（`pspBearerZeroTake`）。会社が回す Agent（作者のいない行）と、Sky の Stripe の道（2.5 の 1 番。10%）は、今のままです。

## 2. なぜこの形か

### 2.1 手数料がかかる所は 2 つだけ

| お金の動き | 外の手数料 | 出どころ |
| --- | --- | --- |
| 利用者がカードで払う | かかる。カードは 3.6%。銀行振込は 1.5% | [Stripe の料金（日本）](https://stripe.com/jp/pricing)。2026-12-05 確認 |
| Noah の中で、買う・使う・分ける | かからない。帳簿の数字が動くだけ | — |
| 作者の銀行口座へ払い出す | かかる。Stripe の Connect では、払い出し 1 回に 250 円＋0.25%、払い出しのあった月に 1 人 200 円 | [Stripe Connect の料金（日本）](https://stripe.com/jp/connect/pricing)。2026-12-05 確認 |

% の手数料は、まとめて払っても減りません。1,000 円を 1 回払っても、100 円を 10 回払っても、3.6% は 36 円です。まとめて減るのは、1 回ごとに決まった額がかかる手数料（払い出しの 250 円など）だけです。

### 2.2 それでも帳簿を自社で持つと得をする所

1. **稼いだお金を、中で使う時。** 作者が、受け取り残高で月額や他の Agent を払うと、カードも払い出しも通りません。外の手数料は 0 円です（見本 P6）。会話の「サービス内トークン」でやりたかった事は、これで足ります。
2. **50 円より安い物を売る時。** カードの最小の請求額は 50 円です（[Stripe の通貨の資料](https://docs.stripe.com/currencies?locale=ja-JP)）。1 回 10 円のような値段は、まとめないと請求できません。
3. **作者が登録なしで始められる。** 作者の分は、まず受け取り残高にたまります。銀行口座の登録が要るのは、払い出す時だけです。
4. **1 つの支払いを、何人かの作者に分ける時。** 組み合わせ（パッケージ）や、親の Agent への分け前に使えます。
5. **払い出しをためて、回数を減らす時。** 払い出しの実費は、額が小さいほど重くなります。

| 払い出す額 | Connect の実費（200＋250＋0.25%。0.25% は切り捨て） | 割合 |
| --- | --- | --- |
| 1,000 円 | 452 円 | 45.20% |
| 3,000 円 | 457 円 | 15.23% |
| 5,000 円 | 462 円 | 9.24% |
| 10,000 円 | 475 円 | 4.75% |
| 30,000 円 | 525 円 | 1.75% |
| 100,000 円 | 700 円 | 0.70% |

だから、払い出しには最低額を置きます（3,000 円。2026-12-06 の決定。9 章）。

### 2.3 円で買うコインを作らない理由

- お金を払って買う残高は、資金決済法の「前払式支払手段」になります。自社の物にだけ使える物（自家型）は、基準日（3 月 31 日・9 月 30 日）の未使用残高が 1,000 万円を超えたら届出が要ります。ほかの人から買う時にも使える物（第三者型）は、先に登録が要ります（[関東財務局](https://lfb.mof.go.jp/kantou/kinyuu/pagekthp00400036.html)。2026-12-05 確認）。
- 前払式支払手段は、原則として払い戻せません（[東海財務局の資料](https://lfb.mof.go.jp/tokai/content/kinyuukantoku4/maebaraishikipoint.pdf)、令和 8 年 4 月。資金決済法 20 条 5 項）。「作者がコインで受け取って、後で現金にする」形は作れません。
- 本人は 2026-10-10 に「消費者の残高は持たない」と決めています。
- 後払い（使った後に払う）と、受け取り残高（会社が作者に払う予定のお金）は、利用者が先にお金を入れる物ではありません。ただし、法律上の扱いは弁護士に確かめます（質問表の Q37〜Q41）。

「消える方」のトークンは、もうあります。計算枠です（[みんなの計算 設計書](compute-pool-design.md)）。計算枠は、円で買えず、円に換えられません。この設計は、計算枠と円を混ぜません。考え方は [お金の 3 つの働きを 3 つの入れ物に分ける（下書き）](drafts/money-three-vessels-20261205.md) にあります。

### 2.4 使わない物と理由

| 物 | 使わない理由 |
| --- | --- |
| Stripe の Billing（従量課金・サブスク） | 取引額の 0.7% が上乗せになる。使った量は自社の帳簿で数えるので要らない |
| Stripe の Invoicing（請求書） | 支払い済みの請求書ごとに 0.4%。明細は自社の画面で出す |
| Stripe の Off-Session Payments API（v2） | 2026-12-05 の時点で preview（`2026-11-18.preview`）。本番の土台にしない。今の PaymentIntent を使う |
| Stripe の資金の分別（funds segregation） | 非公開の preview で、使える国に日本が無い |
| PayPay | デジタルの物は 9.48% |
| iPhone・Android のアプリの中の課金 | 本人の決定。アプリは計算共有のオン・オフだけ。支払いは Web と mii |
| ブロックチェーンのトークン、人から人への送金 | 暗号資産や送金の決まりに近づく |
| 決済そのものの自作（カード会社との直接の契約） | 割賦販売法の登録と、カード情報の安全基準（PCI DSS）が要る。作れるのは帳簿 |

### 2.5 今ある 8 本の道

今のリポジトリには、お金の道が 8 本あります。この設計は、2 番を育てて、利用者に見える道を 1 本にします。ほかの 7 本は変えません。

| # | 道 | コード | 通貨 | 今 | この設計での扱い |
| --- | --- | --- | --- | --- | --- |
| 1 | Agent・Tool の買い切り（Stripe の Checkout。作者の受取先へすぐ分ける。10%） | `lib/sky-commerce.ts`・`lib/sky-stripe.ts` | 円 | 試験まで | 変えない |
| 2 | アキラ決済のテスト台帳（300 円の Agent） | `lib/sky-akira-payments.ts` | 円 | 試験 | **ここを育てる** |
| 3 | 専用 Linux の月額＋従量＋Agent 料（月 1 回の請求書と、作者への送金） | `lib/sky-linux-service.ts`・`lib/sky-linux-billing.ts` | 米ドル | 試験 | 変えない。月締めと上限の作りを手本にする |
| 4 | みんなの計算の月額契約 | `lib/noah-shared-compute-stripe.ts` | 円ほか | 申込みは未開始 | 変えない |
| 5 | 米国向けの月額 140 ドル | `lib/sky-cloud-monthly-stripe.ts`・`services/sky-billing` | 米ドル | 試験 | 変えない |
| 6 | 定期便の台帳（入金・費用・締め・振込の記録） | `lib/noah-teikibin*.ts` | 円 | 閉 | 変えない。締めた結果の現金を、第 5 段で受け取り残高へ入れる |
| 7 | 小さな道具の月額（Stripe の支払いリンク） | `lib/noah-tool-license.ts` | 円・米ドル | 準備 | 変えない |
| 8 | CSV の 50 円の試験 | `lib/csv-trial-payment.ts` | 円 | 試験 | 変えない |

2 番が動く場所は、今は 2 つだけです。手元の開発の場所（`lib/sky-akira-payments.ts` の `readAkiraSandbox`。テストの設定で、origin が localhost の時）と、決まった 1 つの Agent だけの公開のデモ（`lib/sky-commerce.ts` の `handleSkyCommerce` の `hosted`）。この設計の作業票は、この条件を変えません。本番の場所で買い切りを開ける事は、本人の許可の後の、別の作業票です（[task 218](../../codex/tasks/218-akira-go-live.md) の紙）。

## 3. 言葉

この表の言葉だけを使います。同じ物は、最後まで同じ言葉で呼びます。

| 言葉 | 意味 | コードでの名前 |
| --- | --- | --- |
| アキラ決済 | Noah の支払いの仕組み全体の名前。画面にも出す | akira。`noah_akira_*` |
| 帳簿 | お金の動きを書く台帳 | ledger |
| 口 | 帳簿の中の入れ物。人の口・会社の口・決済会社の口・預かり口がある | account |
| 動き | 1 つの口から別の口へ、何円動いたかの 1 行 | move |
| 取引 | 同じ出来事で起きた動きのまとまり | entry |
| 請求の行 | 利用者に払ってもらう物の 1 行 | line |
| 明細 | 請求の行をまとめた 1 枚 | statement |
| 集金 | 明細の額を、カードなどから受け取る事 | collection |
| 受け取り残高 | 会社がその人に払う予定の額。人の口の残高 | balance |
| 相殺 | 明細の額を、受け取り残高から先に払う事 | offset |
| 払い出し | 受け取り残高を、その人の銀行口座へ送る事 | payout |
| 分け前レシート | 払ったお金の行き先を見せる紙 | receipt |
| 売り買いの率 | 会社が売り買いから取る割合。今は 10% | take。`take_bps`（1 万分率） |
| 決済の実費 | 決済会社が取った手数料の実額 | psp fee |
| 名義 | その Agent の「作者の分」を受け取る人の名前 | title |
| 作者の分 | 行の額から、会社の分と実費の分担を引いた残り | creator net |
| realm | お金が本物かどうか。`test`（動かない）と `live`（本物） | realm |
| 決めた値 | 本人が決めた数（2026-12-06）。正本は `docs/contracts/noah-akira-v1.rules.json` | `AKIRA_DECIDED` |
| 候補 | まだ本人が決めていない、仮の数 | — |

「決済会社」は Stripe です。「受取先」は、作者が Stripe に登録した払い出し先です（今ある `sky_commerce_sellers`）。

## 4. お金の流れ（場面ごと）

### 4.1 その場で買う（Agent の買い切り）

今ある流れ（仮売上 → 接続の確認 → 確定か取消）は変えません。変わるのは、確定した時に帳簿へ書く事です。

1. 買う人が「アキラ決済で購入する」を押す。価格・作者・率は、サーバーが決める（今のまま）。
2. サーバーが請求の行を 1 つ作り、その行だけの明細（きっかけは「その場」）を作る。
3. 受け取り残高があり、相殺を止めていない人は、先に残高から払う。残りをカードで集金する（仮売上）。
4. Agent へつなぐ。つながったら確定する。つながらなければ取り消す（預かった残高は戻す）。
5. 確定したら、帳簿に動きを書く。作者の分は、作者の受け取り残高に入る。
6. 買った人と作者に、分け前レシートを出す。

3 の「残高から先に払い、残りをカードで集金する」が動くのは、設定 `instantRail` が `stripe_card` の時です（[task 219](../../codex/tasks/219-akira-instant-stripe.md)）。既定（`akira_test`）では、今のテスト台帳のまま、確定した結果を帳簿に書きます（[task 212](../../codex/tasks/212-akira-instant-purchase.md)）。どちらの時も、帳簿に入金を書き終わってから、注文を確定にします。

### 4.2 使った分と月額（後払い）

1. 使う前に 1 回だけ、支払い方法（カード）を登録する。カードの番号は決済会社が持つ。Noah が持つのは、決済会社が出した番号だけ。
2. 利用者が、月の上限を、自分で決めて保存する。支払い方法を登録する画面で入れます。最初に入っている値は 3,000 円、選べる一番上は 30,000 円です（2026-12-06 の決定）。保存するまで、その人の上限は 0 円で、後払いの「使った分」は使えません。0 円に戻すと、後払いをやめられます。上限は、その月に使った分（従量）の合計の上限です。月額と買い切りは、数えません。上限を超える分は使えません。有料の実行を始める側が、始める前に確かめます。それでも超えた分は、請求しません（会社が持ちます。本人が決めた上限は、約束だからです）。
3. 使うたびに、請求の行が足される（月額は月に 1 行。従量は 1 日分をまとめて 1 行）。行を作るのは、その物を持つサービスです（月額は eSIM、従量はクラウドと Agent の実行）。アキラ決済は、行を受け取る口を持ちます（[task 216](../../codex/tasks/216-akira-lines-and-credits.md)）。
4. 明細を作るきっかけは 2 つ。まだ明細にしていない行の合計が、しきい値（1,000 円。2026-10-10 の決定）に届いた時。月が終わった時。しきい値は、明細を作るきっかけです。使ってよい額を決めるのは、月の上限です。
5. 明細ができたら、受け取り残高から先に払い、残りを登録したカードへ請求する。
6. 入金を確かめたら、帳簿に動きを書く。
7. カードが通らない時は、利用者に知らせる。利用者が画面で「今すぐ払う」を押して払う。最初の失敗の 3 日後と 7 日後に、同じカードへ 1 回ずつやり直す。明細を作った時から 14 日の期限を過ぎたら、新しい有料の利用を止める（2026-12-06 の決定）。データと、支払いと、問い合わせの入口は残す（[sky-billing.md の未払いの方針](../sky-billing.md#agent利用料の月次後払いと未払い対応2026-10-15)）。

### 4.3 相殺

受け取り残高がある人の明細は、先に残高から払います。カードへ請求するのは、残りだけです。こうすると、中で回るお金に、外の手数料がかかりません。

- 最初からオン。利用者が設定でオフにできる（2026-12-06 の決定。規約で既定にしてよいかは、質問表の Q40）。
- 使えるのは、もう入金を確かめた分だけ。
- カードへ請求する額が 1〜49 円になる時は、残高を使う額を減らして、ちょうど 50 円を請求する。合計が 50 円より少なく、残高も足りない時は、次の明細へ繰り越す（式は 6.2）。

### 4.4 作者への払い出し

1. 月に 1 回。「月末締め・翌月末払い」（2026-10-10 の決定）。11 月に入った分は、12 月の終わりに払う。
2. 払う額は、締めた月の終わりの残高。その後に相殺で使っていたら、今の残高まで。
3. 最低額は 3,000 円（2026-12-06 の決定）。受け取る人は、自分の最低額を、これより高くできる。最低額より少ない時は、払わずに繰り越す。
4. 払う前に、残高を預かり口へ移す（同じお金を 2 回使わせない）。
5. 払い方は 2 つ。受取先を登録して準備ができている人には、Stripe の受取先へ送金する。ほかの人には、運営が銀行振込をして、結果を記録する（運営が「銀行振込の人」にした人だけ。定期便と同じやり方）。どちらでもない人は、繰り越す。
6. **払い出しで、Noah が取る手数料は 0 円。** 受け取る人が持つのは、外の実費だけ（2026-12-06 の決定。確定している決まりは [product-baseline](../product-baseline.md) の RQ15）。
   - Stripe の送金の実費は、公表の料金で数える。払い出しのあった月に 200 円、1 回に 250 円、送る額の 0.25%（切り捨て）。
   - 銀行振込の実費は、本人（ノエル）の銀行の振込手数料の実額。設定に入るまでは 0 円で、会社が持つ。
   - 分担は、実費を超えない。後から実額が分かって、分担の方が多かった時は、差を、受け取る人の受け取り残高に戻す。少なかった時は、会社が持つ。
7. 払い出しの前に、実費がある事・誰が持つか・いくらかを画面に出し、受け取る人の同意を記録する。同意の無い人からは、分担を取らない。その人の払い出しは、繰り越す。

### 4.5 返金

- 返金は、行ごとの全額だけ（一部だけの返金は作らない。今の買い切りと同じ）。
- カードで払った分はカードへ、残高で払った分は残高へ戻す。
- 作者の分は、作者の受け取り残高から戻す。足りなければ残高を負にして、次の受け取りから先に埋める。負の間は払い出さない。
- 決済会社は、返金しても元の手数料を返しません（[Stripe の料金](https://stripe.com/jp/pricing)）。この分は、決済の実費を持つ側が持ちます。

### 4.6 不審請求（チャージバック）

カードの持ち主が、カード会社に取り消しを申し立てる事です。決済会社は、申し立てを受けた時に 1 件 1,500 円を取ります。

1. 申し立てが来たら、その明細の作者の分と会社の分を、預かり口へ移す。
2. 結果が出るまで、その分は払い出さない。
3. 会社が勝ったら、元に戻す。負けたら、返金と同じに戻し、利用権を止める。

### 4.7 名義の売り買い（第 6 段）

- 2026-12-25: 代金の扱いは、決まり R-noah-payments-01（代金は、一度、会社が預かってから、売り手へ渡す）に置き換わる。引き継ぎがだめだった時は、買い手へ全部返す（R-noah-payments-07）。許可を持つ決済の会社の仕組みで預かる形にするかは、本人が選ぶ（R-noah-payments-05。19.3）。下の「Noah は代金を預からない」と、7 章の R22、15 章の「名義の代金を預かる仕組み」は、前の決まりの記録として残す。コードは、まだ前の決まりのまま。直すのは、売り買い（第 2 段階）を開ける前で、手順は [task 374](../../codex/tasks/374-akira-title-custody.md)（番号は仮）。決済の会社の候補は 19 章。
- 2026-12-11: 手数料は代金の 16%・売り手が払う・買い手が残金を送る前に払う（`fee_paid`）に置き換わった（07 の 2026-12-11 02:30 の行。task 221）。下の「3%・買い手が払う」は、前の決まりの記録として残す。名義の単位は、版を含まない `tool_id`（引き継ぎ書の判断 1）。

考え方は [下書きの 4 章](drafts/money-three-vessels-20261205.md) のとおりです。

- 売る物は「名義」。その Agent の作者の分を受け取る人の名前と、コードの権利。
- 代金は、買い手が売り手へ、銀行振込で直接払う。**Noah は代金を預からない。**
- Noah は、2 人の申し出と確かめを記録し、名義を書き換える。受け取るのは、仲介の手数料だけ（代金の 3%。買い手が払う。最低 5,000 円。2026-12-06 の決定）。
- この設計で書き換えるのは、「作者の分を受け取る人」の記録です。Agent の管理の持ち主（公開・編集の権限）を移す所は、今ある公開の仕組みを読んでから、別の作業票にします（[task 217](../../codex/tasks/217-akira-title-trade.md) の「やらない事」）。
- 売り手が最初のお金を受け取ったと確かめた後は、片方だけでは取りやめられません。もめた時は、どちらかが止めて、運営が決めます。Noah は代金を預かっていないので、代金を返す事はできません。
- 手付を受け取ってから終わるまでの間（仮の名義）は、その Agent の作者の分を、預かり口に入れる。終わったら買い手へ、取りやめたら売り手へ渡す。
- 300 万円の名義なら、手数料は 90,000 円（見本 B1）。この 90,000 円をカードで受けると実費は 3,240 円、銀行振込なら 1,350 円。50,000 円以上の時は、銀行振込も選べる（2026-12-06 の決定。9 章）。

### 4.8 定期便の現金と「作った人の分」の取り込み（第 5 段）

会社が回す Agent のお金は、今のまま [定期便の台帳](spec-124-teikibin-ledger.md) で締めます。変えません。締めた後に、次の 2 つを、受け取り残高に入れられるようにします。

- 人ごとの結果の「現金で渡す額」（作業料など）。
- 作った人の分（その Agent の「入金−費用」の 20%）。

「作った人の分」は、定期便の台帳の言葉です。会社が回す Agent の稼ぎから、その Agent を作った人へ払う分です。この帳簿の「作者の分」（行の額から、会社の分と実費の分担を引いた残り）とは、別の物です。

こうすると、作業料や作った人の分で、月額や買い物を払えます（相殺）。振込は、4.4 の払い出しに 1 本化されます。物（定期便の箱）は、この帳簿に入れません。

銀行の振込と二重にしない決まり（2026-12-27）: 銀行で「送る予定」がある人は、取り込みません（[spec-124 の R28](spec-124-teikibin-ledger.md)）。取り込みは、その人を飛ばして、残りの人へ進みます。また、試験用の帳簿（realm が `test`）の取り込みは、本物の定期便の行を読むだけで、払い済みにしません。

月額を二重に取らない決まり: 定期便は、月 M の締めで差し引いた人（`paid_plan = 1`）を、月 M+1 に有料にします。だから、月 N の月額の行を作る前に、月 N−1 の定期便の締めを見ます。差し引いてあれば、月額の行を作りません。有料の同意がある人で、月 N−1 がまだ締めていない時は、締めを待ちます（7 章の R30。[task 216](../../codex/tasks/216-akira-lines-and-credits.md) の手順 3）。

## 5. 帳簿

### 5.1 口

残高は「その口に入った額の合計 − 出た額の合計」です。数えるのは、書き終わった取引（`posted`）の動きだけです。

| 口の名前 | 意味 | 残高の読み方 |
| --- | --- | --- |
| `person:<本人の ID>` | その人の口 | 正の数 = 会社がその人に払う額（受け取り残高）。負の数 = 返金などで、その人から戻してもらう額 |
| `company` | 会社の口 | 会社に残った額の累計 |
| `psp:stripe` | 決済会社（Stripe）の中の、会社のお金 | 符号を逆に読む。残高が −5,000 なら、Stripe の中に 5,000 円ある |
| `psp:akira_test` | 試験用の、作り物の決済会社 | 同じ。`test` の realm でだけ使う |
| `bank:manual` | 運営が振り込んだ、会社の銀行口座 | 符号を逆に読む |
| `hold:statement:<明細の番号>` | 相殺のために預かった額 | 明細が終われば 0 |
| `hold:payout:<払い出しの番号>` | 払い出しのために預かった額 | 払い出しが終われば 0 |
| `hold:dispute:<明細の番号>` | 不審請求の結果を待つ額 | 結果が出れば 0 |
| `hold:title:<売り買いの番号>` | 仮の名義の間の、作者の分 | 売り買いが終われば 0 |

全部の口の残高の合計は、いつも 0 です。お金は、消えも増えもしません。

### 5.2 動きの種類

| 種類 | どこから → どこへ | 意味 |
| --- | --- | --- |
| `card_in` | `psp:*` → 払う人 | 集金した額 |
| `offset_hold` | 払う人 → `hold:statement` | 相殺のために預かる |
| `offset_apply` | `hold:statement` → 払う人 | 預かった額を、支払いに使う |
| `offset_release` | `hold:statement` → 払う人 | 明細を取り消したので戻す |
| `sale` | 払う人 → 作者（仮の名義の間は `hold:title`） | 作者の分 |
| `market_take` | 払う人 → `company` | 売り買いの会社の分 |
| `plan` | 払う人 → `company` | 月額 |
| `cloud_usage` | 払う人 → `company` | 会社の従量 |
| `broker_fee` | 払う人 → `company` | 名義の仲介の手数料 |
| `psp_share` | 払う人 → `company` | 作者が持つ、決済の実費の分担 |
| `psp_fee` | `company` → `psp:*` | 決済会社が取った実費 |
| `refund_sale` | 作者 → 払った人 | 返金で戻す、作者の分 |
| `refund_take` | `company` → 払った人 | 返金で戻す、会社の分 |
| `refund_out` | 払った人 → `psp:*` | カードへ戻した額 |
| `payout_hold` | 受け取る人 → `hold:payout` | 払い出しのために預かる |
| `payout_out` | `hold:payout` → `psp:*` か `bank:manual` | 銀行口座へ送った額 |
| `payout_share` | `hold:payout` → `company` | 受け取る人が持つ、払い出しの実費の分担 |
| `payout_release` | `hold:payout` → 受け取る人 | 払い出しが失敗したので戻す |
| `payout_fee` | `company` → `psp:*` か `bank:manual` | 決済会社・銀行が取った、払い出しの実費（実額） |
| `dispute_hold` | 作者・`company` → `hold:dispute` | 不審請求の間、預かる |
| `dispute_release` | `hold:dispute` → 元の口・払った人、`psp:*` → `hold:dispute` | 預かりを戻す |
| `dispute_out` | `hold:dispute` → `psp:*` | 決済会社が引いた額 |
| `dispute_fee` | `company` → `psp:*` | 不審請求の手数料 |
| `title_release` | `hold:title` → 買い手か売り手 | 仮の名義の間の作者の分を渡す |
| `credit` | `company` → 人 | 会社が払う額（定期便の現金・定期便の「作った人の分」） |
| `adjust` | 決めた口 → 決めた口 | 運営の直し。理由を必ず書く |

### 5.3 出来事ごとの動き

記号: 払う人 P。行の額 a。明細の合計 T。相殺の額 O。集金の額 K（T = O + K）。決済の実費 F。行ごとの作者の分 n、会社の分 t、実費の分担 s（式は 6.3）。

| 出来事 | 取引の種類 | reference | 書く動き（上から順） |
| --- | --- | --- | --- |
| 明細を作る（O が 1 以上の時だけ） | `statement_hold` | `statement:<明細>` | `offset_hold` P → `hold:statement` : O |
| 明細の入金を確かめた | `statement_paid` | `statement:<明細>` | ① O が 1 以上なら `offset_apply` `hold:statement` → P : O。② K が 1 以上なら `card_in` `psp:*` → P : K。③ 行ごとに `sale` P → 作者 : n、会社の分の種類（下の表）P → `company` : t、`psp_share` P → `company` : s。0 円の動きは書かない。④ F が 1 以上なら `psp_fee` `company` → `psp:*` : F |
| 明細を取り消した（O が 1 以上の時だけ） | `statement_void` | `statement:<明細>` | `offset_release` `hold:statement` → P : O |
| 行を返金した | `refund` | `line:<行>` | ① `refund_sale` 作者 → P : n + s。② `refund_take` `company` → P : t。③ カードで払った分 c が 1 以上なら `refund_out` P → `psp:*` : c |
| 払い出しを作った（やり直しも） | `payout_hold` | `payout:<払い出し>:<回>` | `payout_hold` 人 → `hold:payout` : 額 |
| 払い出しが届いた | `payout_paid` | `payout:<払い出し>:<回>` | ① `payout_out` `hold:payout` → `psp:*` か `bank:manual` : 送った額。② 分担が 1 以上なら `payout_share` `hold:payout` → `company` : 分担。③ 銀行振込で、運営が入れた振込手数料の実額が 1 以上なら `payout_fee` `company` → `bank:manual` : 実額 |
| 払い出しが失敗した | `payout_failed` | `payout:<払い出し>:<回>` | `payout_release` `hold:payout` → 人 : 額 |
| 決済会社が、払い出しの実費を請求した（月に 1 回、運営が実額を書く） | `adjust` | `connect-fee:<月>` | `payout_fee` `company` → `psp:stripe` : 実額 |
| 分担が、実費より多かった（差を戻す） | `credit` | `payout-cost-return:<払い出し>` | `credit` `company` → 人 : 戻す額 |
| 不審請求が来た | `dispute_open` | `dispute:<決済会社の番号>` | ① 行ごとに `dispute_hold` 作者 → `hold:dispute` : n + s、`company` → `hold:dispute` : t。② `dispute_out` `hold:dispute` → `psp:*` : K。③ `dispute_fee` `company` → `psp:*` : 手数料 |
| 不審請求に勝った | `dispute_won` | 同じ | ① `dispute_release` `psp:*` → `hold:dispute` : K。② 行ごとに `dispute_release` `hold:dispute` → 作者 : n + s、→ `company` : t |
| 不審請求に負けた | `dispute_lost` | 同じ | O が 1 以上なら `dispute_release` `hold:dispute` → P : O |
| 名義の売り買いが終わった | `title_done` | `trade:<売り買い>` | `title_release` `hold:title` → 買い手 : 預かった全部 |
| 名義の売り買いを取りやめた | `title_cancel` | `trade:<売り買い>` | `title_release` `hold:title` → 売り手 : 預かった全部 |
| 定期便の現金・定期便の「作った人の分」を入れた | `credit` | `teikibin:<月>:<受け取り番号>`・`creator-share:<定期便の記録の番号>` | `credit` `company` → 人 : 額 |
| 運営の直し | `adjust` | 運営が入れる番号 | 運営が入れた動き |

行の種類と、会社の分の動きの種類:

| 行の種類（`kind`） | 意味 | 作者 | 会社の分の動き |
| --- | --- | --- | --- |
| `purchase` | Agent・Tool の買い切り | あり（会社が作った物は無し） | `market_take` |
| `agent_usage` | 作者が値段を付けた Agent の、使った分 | あり（同じ） | `market_take` |
| `cloud_usage` | 会社の従量（実費＋上乗せ） | 無し | `cloud_usage` |
| `plan` | 月額 | 無し | `plan` |
| `broker_fee` | 名義の仲介の手数料 | 無し | `broker_fee` |

入金の取引では、行ごとに n + t + s = a が成り立ちます。払う人の口は、入金の前と後で変わりません（預かりの時に O だけ減っています）。

### 5.4 表

DDL は [contracts/noah-akira-v1.sql](../contracts/noah-akira-v1.sql) が正本です。この表は、役目の一覧です。

| 表 | 役目 | 主なキーと決まり |
| --- | --- | --- |
| `noah_akira_people` | 人の設定（相殺・月の上限・支払い方法の番号と同意・払い出しの最低額・払い出しの実費への同意） | （realm, owner_id）。カードと口座の番号は持たない |
| `noah_akira_lines` | 請求の行 | （realm, kind, reference）は 1 つだけ。分け方を固定 |
| `noah_akira_statements` | 明細 | 1 人に、進行中は 1 つ。同じ月の締めは 1 つ。集金は 0 か 50 円以上 |
| `noah_akira_collections` | 集金の試み | 1 つの明細に、成功は 1 つ、進行中は 1 つ |
| `noah_akira_entries` | 取引 | （realm, kind, reference）は 1 つだけ。`posting` → `posted` だけ |
| `noah_akira_moves` | 動き | 足すだけ。変える・消すは、DB が断る |
| `noah_akira_payouts` | 払い出し（額・分担・届く額・その時の同意の版・銀行振込の実額） | （realm, owner_id, month）は 1 つだけ |
| `noah_akira_titles` | 名義の記録 | 足すだけ（第 6 段） |
| `noah_akira_trades` | 名義の売り買い | 1 つの Agent に、進行中は 1 つ（第 6 段） |

この file は、移行（`drizzle/`・`drizzle-main/`）に入れません。入れると、次の公開で本番の D1 に当たるからです（AGENTS.md §8）。本番へ当てるのは、本人の許可の後です（[task 218](../../codex/tasks/218-akira-go-live.md)）。

### 5.5 状態の移り方

| 物 | 移り方 |
| --- | --- |
| 請求の行 | `open` →（明細に入った）`billed` →（入金）`paid` →（返金）`refunded`。`open` → `void`（取り消し）。`billed` →（明細の取り消し）`open` |
| 明細 | `open` →（集金を始めた）`collecting` → `paid`。集金が 0 円の明細は `open` → `paid`。`collecting` →（失敗）`past_due` →（やり直し・今すぐ払う）`collecting`。`open`・`past_due` → `void` |
| 集金 | `requested` → `succeeded`・`failed`・`canceled`・`unknown`。仮売上は `requested` → `authorized` → `succeeded`・`canceled`。`unknown` →（照合の後）`succeeded`・`failed` |
| 取引 | `posting` →（動きが全部そろった）`posted` |
| 払い出し | `pending` →（送金を頼んだ）`requested` → `paid`・`failed`・`unknown`。`pending` ⇄ `held`（運営の保留）。`failed` →（預かりを戻し、回を 1 増やし、もう一度預かって）`pending` |
| 名義の売り買い | `offered` → `agreed` → `deposit_sent` → `deposit_received`（ここから仮の名義）→ `balance_sent` → `balance_received` →（手数料の入金）`done`。途中の取りやめは `cancelled`。もめた時は `frozen`（運営が決める） |

### 5.6 大きい取引の書き方（途中で止まっても壊れない）

D1 は、1 回の batch が 50 文までです。行の多い明細は、1 回で書けません。定期便の締め（[spec-124 の 7.2](spec-124-teikibin-ledger.md)）と同じやり方にします。

1. 取引の行を `posting` で書く。`plan` に、動きの全部を JSON で入れる。
2. 動きを、番号（`seq`）の順に、batch に分けて入れる（`INSERT OR IGNORE`）。
3. 動きの数と額の合計が、取引の `move_count`・`total_minor` と同じになったら、`posted` にする。DB の決まり（trigger）が、足りない時の `posted` を断る。
4. 途中で止まったら、同じ reference でもう一度呼ぶ。`posting` の取引があれば、保存した `plan` から 2 と 3 だけを続ける。入力を読み直さない。

残高は `posted` の取引だけで数えるので、書いている途中の動きは、残高に入りません。

### 5.7 残高の読み方（問い合わせ）

```sql
SELECT COALESCE(SUM(delta), 0) AS balance_minor FROM (
  SELECT m.amount_minor AS delta FROM noah_akira_moves m
    JOIN noah_akira_entries e ON e.id = m.entry_id
    WHERE e.state = 'posted' AND m.realm = ?1 AND m.to_account = ?2
  UNION ALL
  SELECT -m.amount_minor FROM noah_akira_moves m
    JOIN noah_akira_entries e ON e.id = m.entry_id
    WHERE e.state = 'posted' AND m.realm = ?1 AND m.from_account = ?2
);
```

「締めた月の終わりの残高」は、同じ問い合わせに `AND e.posted_at < ?3`（次の月の 1 日 0 時、日本時間）を足します。

## 6. 式

全部、整数で計算します。小数を使いません。月は、日本時間の暦の月です（定期便と同じ）。

### 6.1 分ける（余りの大きい順）

```ts
// total を、weights の割合で整数に分ける。合計は必ず total になる。
function akiraAllocate(total: number, weights: number[]): number[] {
  // 1. W = weights の合計。total が 0 なら、全部 0 を返す。
  // 2. 元の分 = floor(total × weights[i] ÷ W)。BigInt で計算する。
  // 3. 余り = (total × weights[i]) を W で割った余り。
  // 4. 残り = total − 元の分の合計。余りの大きい順に、1 ずつ足す。余りが同じ時は、先にある物が先。
}
```

例（見本 A2）: 54 を 800・123・500・70 の割合で分けると、29・4・18・3。

### 6.2 明細の作り方（相殺と、50 円の決まり）

```ts
function akiraPlanStatement(input: { totalMinor: number; balanceMinor: number; offsetAllowed: boolean; minChargeMinor: number }) {
  const T = input.totalMinor, M = input.minChargeMinor;
  const B = input.offsetAllowed ? Math.max(0, input.balanceMinor) : 0; // 負の残高は使わない
  if (B >= T) return { action: 'offset_only', offsetMinor: T, collectMinor: 0 };      // 残高だけで払う
  if (T - B >= M) return { action: 'collect', offsetMinor: B, collectMinor: T - B };  // 残高を全部使い、残りを集金
  if (T >= M) return { action: 'collect', offsetMinor: T - M, collectMinor: M };      // 残高を使う額を減らし、M 円を集金
  return { action: 'carry', offsetMinor: 0, collectMinor: 0 };                        // 明細を作らず、繰り越す
}
```

| 見本 | 合計 | 残高 | 相殺 | 結果 |
| --- | --- | --- | --- | --- |
| S1 | 1,493 | 0 | できる | 相殺 0、集金 1,493 |
| S2 | 1,493 | 600 | できる | 相殺 600、集金 893 |
| S3 | 1,000 | 5,000 | できる | 相殺 1,000、集金 0 |
| S4 | 100 | 70 | できる | 相殺 50、集金 50 |
| S5 | 30 | 0 | できる | 繰り越す |
| S6 | 30 | 40 | できる | 相殺 30、集金 0 |
| S7 | 1,493 | 600 | 止めている | 相殺 0、集金 1,493 |
| S8 | 500 | −200 | できる | 相殺 0、集金 500 |

「その場」の明細が繰り越しになる事はありません。買い切りの値段は 50 円以上だからです（今の決まり）。

### 6.3 入金の分け方

```ts
function akiraSplit(input: { lines: Line[]; offsetMinor: number; collectMinor: number; feeMinor: number }) {
  // lines は、作った時刻の順（同じなら id の順）。T = 行の額の合計。O + K = T、0 <= F <= K でなければ止める。
  const card = akiraAllocate(K, lines.map((l) => l.amountMinor));   // 行ごとの、カードで払った分
  const fee = K > 0 ? akiraAllocate(F, card) : lines.map(() => 0);  // 行ごとの、決済の実費の分
  // 行ごと:
  //   作者がいない行: 会社の分 t = a、実費の分担 s = 0、作者の分 n = 0
  //   作者がいる行:   t = floor(a × take_bps ÷ 10000)
  //                   s = (psp_bearer が 'creator') ? min(fee[i], a − t) : 0
  //                   n = a − t − s
  // 会社に残る額 = t の合計 + s の合計 − F
}
```

決まり:

- `take_bps` と `psp_bearer` は、行を作った時に固定した値を使う。
- 相殺で払った分には、決済の実費がかからない。だから、相殺が多いほど、作者が持つ実費が減る（見本 P4 と P5）。
- F は、決済会社の記録の実額。試験用の決済会社（`akira_test`）の時だけ、見本の率（3.6%、四捨五入）で作る。

### 6.4 払い出しの額

```ts
function akiraPayoutPlan(input: { balanceNowMinor; balanceAtCutoffMinor; minMinor; fixedCostMinor; costBps; bearer: 'payee' | 'company' }) {
  const amount = Math.max(0, Math.min(balanceNowMinor, balanceAtCutoffMinor));
  const carry = { action: 'carry', amountMinor: 0, costShareMinor: 0, netMinor: 0 };
  if (amount <= 0 || amount < minMinor) return carry;                           // 繰り越す
  const cost = fixedCostMinor + Math.floor((amount * costBps) / 10000);         // 外の実費（公表の料金）。率の分は切り捨てる
  const share = bearer === 'payee' ? cost : 0;                                  // 受け取る人の分担
  if (amount - share <= 0) return carry;
  return { action: 'pay', amountMinor: amount, costShareMinor: share, netMinor: amount - share, estimatedCostMinor: cost };
}
```

`fixedCostMinor` と `costBps` は、払い方ごとに、呼ぶ側が渡します。

| 払い方 | `fixedCostMinor` | `costBps` |
| --- | --- | --- |
| Stripe の受取先への送金（`stripe_connect`）。試験用の道（`akira_test`）も同じ | `rules.payoutStripeMonthlyMinor`（200）＋`rules.payoutStripePerPayoutMinor`（250） | `rules.payoutStripeBps`（25） |
| 運営の銀行振込（`bank_manual`） | `rules.payoutBankFeeMinor`（今は 0） | 0 |

**分担は、外の実費を超えません**（R33）。率の分を切り捨てるのは、そのためです。それでも、後から分かった実額の方が少なかった時は、差を戻します。

- Stripe の送金: 決済会社は、払い出しの実費を、月に 1 回まとめて請求します。運営が、その月の実額を `payout.fee` で書きます（取引 `adjust`。動き `payout_fee`）。その月に Stripe の送金で払った人の分担の合計が、実額より多い時は、差を、分担の割合で分けて（6.1 の式）、受け取り残高に戻します（取引 `credit`。reference は `payout-cost-return:<払い出し>`）。
- 銀行振込: 運営が、振込を記録する時に、振込手数料の実額を入れます（払い出しの `actual_fee_minor`）。分担の方が多い時は、差を、その場で戻します。
- 実額の方が多い時は、会社が持ちます。受け取る人から、足して取りません。

返す形の `estimatedCostMinor` は、「公表の料金で数えた実費」です（名前は、計算の見本と合わせて、そのままにします）。

### 6.5 名義の仲介の手数料

```ts
function akiraBrokerFee(priceMinor: number, bps: number, minMinor: number) {
  return Math.max(minMinor, Math.floor((priceMinor * bps) / 10000));
}
```

### 6.6 後払いの行を足してよいか

上から順に見ます。最初に当てはまった行で決まります。

| # | 条件 | 結果 | 理由の印 |
| --- | --- | --- | --- |
| 1 | アキラ決済が閉じている | 足さない | `closed` |
| 2 | その人が止められている（`restricted_at` がある。支払いの期限を過ぎた明細がある時に付く） | 足さない | `payment_required` |
| 3 | 行が、使った分（`cloud_usage`・`agent_usage`）で、月の上限が 0 | 足さない | `cap_required` |
| 3a | 行が、使った分か応援などの後払いで、「まだ入金になっていない額＋今回の額」が、月の上限を超える（`portDayOnly` の時。2026-12-25、W-noah-port-day-7。数える事と書く事を 1 つの文でする） | 足さない | `cap_exceeded` |
| 4 | 行が、使った分で、「その月の、使った分の合計＋今回の額」が、月の上限を超える | 足さない | `cap_exceeded` |
| 5 | 支払い方法の登録が無く、相殺に使える残高が「まだ入金になっていない額＋今回の額」より少ない | 足さない | `method_required` |
| 6 | それ以外 | 足す | — |

言葉の決まり:

- 「その月の、使った分の合計」（`usageThisMonthMinor`）は、その人の、その月の `cloud_usage` と `agent_usage` の行の合計です。数えるのは `open`・`billed`・`paid` の行です。入金になった分も数えます。`void` と `refunded` は数えません。
- 「まだ入金になっていない額」（`unpaidMinor`）は、その人の `open` と `billed` の行の合計です。月と種類を問いません。
- 月額（`plan`）と仲介の手数料（`broker_fee`）の行には、3 と 4 を当てません。本人が、その額に、別に同意しているからです。
- その場の買い物（`instant` の行）は、この表を通りません。
- 2026-12-25（R-noah-fees-01・02。2026-12-21 の本人決定）: 会社へのクラウド代（`cloud_usage`）は、入口から足せません。運営の `line.add`・`usage.add` も 409 を返します。`care.charge` も、代金の全部が会社に入るので 409 です。月額（`plan`）は eSIM だけで、`line.add` の番号も `plan:esim…:<本人>:<月>` の形です。`line.add` で足しても、`plan.accrue` と同じ道で書きます（契約の日に集め、寄港日を待たず、後払いの上限に入れない。`detail` に本人の同意の `terms`・`agreedAt` が無い時は 409）。作者のいない買い切りは、会社が回す Agent の代金だけです。作者のいる `agent_usage`（使った人から作った人へ渡る代金。会社の取り分 0）は、今までどおり足せます。計算の関数と、前に書いた行は残します。名目と率の正本は `lib/noah-fee-policy.ts` で、`NOAH_AKIRA_RULES` では率を変えられません。

## 7. 規則

| 番号 | 規則 | 破った時 |
| --- | --- | --- |
| R1 | 動きを書くのは、入金を決済会社の記録で確かめた後だけ。戻りの URL・画面の表示・予定の額では書かない | 書かない |
| R2 | 動きと取引は、足すだけ。変えない・消さない。直しは、新しい取引（`refund`・`adjust`）で書く | DB が断る |
| R3 | 同じ出来事は 1 回だけ。realm・種類・reference が同じ行と取引は 1 つ。同じ中身の送り直しは、今の物を返す | 中身が違えば 409「同じ番号の記録が、違う内容であります。」 |
| R4 | `test` と `live` を混ぜない。1 つの明細・集金・取引・払い出しは、1 つの realm | 409 |
| R5 | 円の整数だけ。通貨は jpy だけ | 400 |
| R6 | 分け方（作者・率・実費を持つ側）は、行を作った時に固定する。後から設定を変えても、前の行は変わらない | — |
| R7 | 率と数字は、`lib/noah-akira-config.ts` の 1 か所から読む。本人が決めた値は、[noah-akira-v1.rules.json](../contracts/noah-akira-v1.rules.json) と同じ値を、そこに書く。ほかの file に、値段・率・日数を書かない。設定 `NOAH_AKIRA_RULES` が壊れている時は、全部を安全な側（閉じる・0・使えない）にする | — |
| R8 | 1 人につき、進行中の明細は 1 つ | 409「前の支払いの確認が終わってから、もう一度お試しください。」 |
| R9 | 集金する額は、0 か 50 円以上。1〜49 円になる時は、6.2 の式で決める | — |
| R10 | 相殺は、本人が止めていない時だけ。使えるのは、書き終わった取引の残高だけ。負の残高は使わない | — |
| R11 | 後払いの行を足せるのは、6.6 の表で「足す」になった時だけ。カードが通らなかっただけでは止めない。止めるのは、支払いの期限を過ぎた時 | 行を足さずに、理由の印を返す |
| R12 | その場の買い物は、今の決まりのまま。価格・宛先・率はサーバーが決める。つながってから確定する | 今のまま |
| R13 | 入金の動きは、1 つの取引に全部書く。行ごとに「作者の分＋会社の分＋実費の分担＝行の額」 | 書く前に確かめ、合わなければ止める |
| R14 | 決済の実費は、決済会社の記録の実額。見積りで書かない（`akira_test` を除く） | 実額が読めない間は、明細を入金にしない |
| R15 | 作者の分が受け取り残高に入るのは、その行の明細が入金になった後だけ | — |
| R16 | 払い出しは月 1 回。額は 6.4 の式。最低額（3,000 円。受け取る人が、これより高くできる）より少ない時と、負の残高の人には払わない | 繰り越す |
| R16a | 寄港日（2026-12-13、[設計](pass-cabin-ark-20261213.md)の 5.1）。お金が実際に動くのは、月に 1 回の 48 時間だけ。日は毎月、秘密の種から乱数で決め、開く 72 時間前（候補）まで外へ返さない（2026-12-25、R-noah-port-day-02）。種 `NOAH_PORT_DAY_SEED` が無い時は、払い出しを開けない。払い出しの実行・送金・銀行振込の表と、月の終わりの請求の集金は、寄港日にだけ行う（`portDayOnly`）。下書き・すぐ払う・その場の買い物・返金は、いつでも。しきい値（1,000 円）の請求と、失敗した請求のやり直しも、寄港日だけ（2026-12-25、W-noah-port-day-7）。eSIM の月額（`esim`・`esim-…`）は、契約の日に集める。1 人の失敗で、ほかの人の集金を止めない（`failed` に理由を返す）。利用を止めるのは、期限を過ぎ、次の寄港日のやり直しも失敗した後。月の明細の期限（14 日）は、集めた寄港日から数える（集める前は、いちばん遅い寄港日から数えた仮の期限を表に持ち、画面には日を出さない）。知らせた月の日は表 `noah_port_days` に残す。寄港日に 1 回も集金が動かなかった月は、次の寄港日に、まとめて集める | 実行は止める（知らせた後だけ、次の寄港日を返す） |
| R16b | 実費を持つ人（2026-12-13、同 5.4）。会社の取り分が 0% の行は、決済の実費を受け取る側が持つ（`pspBearerZeroTake`。閉じた時は会社）。取り分がある行は、今のまま | — |
| R16c | 16% の内訳（2026-12-13、同 5.5）。名義を売った時の 16% の半分（`brokerLineageShareBps`）を、遺伝子の作者へ代ごとに半分ずつ渡す（5 代前まで）。最低 5,000 円は外した。祖先の作者を引く記録が名義とつながるまでは、行の `detail.lineage` に額を記録するだけで、帳簿は会社の行のまま | — |
| R17 | 払い出しの前に、残高を預かり口へ移す。失敗したら戻す | — |
| R18 | 送金と集金は、同じ番号で 1 回だけ（決済会社へ送る冪等キーを固定する）。結果が分からない時は、送り直さずに照合する | `unknown` にして、照合を待つ |
| R19 | カードの番号・口座の番号を、DB・ログ・文書に持たない | — |
| R20 | 返金は、行ごとの全額だけ。カードの分はカードへ、残高の分は残高へ戻す | 409「この支払いは返金できません。」 |
| R21 | 不審請求が来たら、その明細の作者の分と会社の分を預かり口へ移す。結果が出るまで払い出さない | — |
| R22 | 名義の売り買いの代金を預からない。帳簿で動かすのは、仲介の手数料と、仮の名義の間の作者の分だけ | — |
| R23 | 計算枠と円を混ぜない。計算枠で払えない。円で計算枠を買えない。計算枠を円に換えない | 入口を作らない |
| R24 | 円で買う残高（チャージ・コイン）を作らない。受け取り残高が増えるのは、売れた時・会社が払う時・返金の時だけ | 入口を作らない |
| R25 | 人から人へ、受け取り残高を送る機能を作らない | 入口を作らない |
| R26 | 参加アプリ（iPhone・Android・Mac・Windows）の中に、値段・買う・払うの押す所とリンクを置かない。支払いは Web と mii | 試験で数える |
| R27 | 既定は閉。開くのは、`NOAH_AKIRA=on` で、要る表が全部ある時だけ。`live` は、さらに `NOAH_AKIRA_LIVE=approved` の時だけ | 閉の間、利用者の GET は `{ open: false }`、POST は 404 |
| R28 | 運営の操作（締め・集金のやり直し・取り消し・返金・払い出し・直し）は、審査者だけ。誰が・いつ・何をしたかを残す | 審査者でない人には 404（入口がある事を見せない。定期便と同じ） |
| R29 | 利用者に見せる額は、実数だけ。見込み・平均・目標を出さない | — |
| R30 | 月 N の月額の行は、定期便の月 N−1 の締めで差し引いた人には作らない。定期便の有料の同意がある人は、月 N−1 の締めの後にだけ作る | 作らずに、理由を返す（`paid_by_teikibin`・`teikibin_not_closed`） |
| R31 | 書き込みは、同じ Origin・本人の印（`X-Rock-Owner-Scope`）・JSON・本文 4 KiB まで（ほかの Noah の入口と同じ） | 403・415・413 |
| R32 | 1 つの明細に入る行は 1,000 まで。超える分は、次の明細に回す | — |
| R33 | 払い出しで、Noah は手数料を取らない。受け取る人が持つのは、外の実費（決済会社の送金の料金・銀行の振込の料金）だけ。分担は実費を超えない。超えた分は戻す。払い出しの前に、実費がある事・誰が持つか・額を見せ、同意を記録する（product-baseline の RQ15） | 同意の無い人は、分担を取らずに繰り越す（`consent_required`）。分担が 1 円以上で同意の版が無い払い出しは、DB が断る |
| R34 | 月の上限は、利用者が自分で保存した値だけを使う。保存していない人の上限は 0（後払いの「使った分」を使えない）。3,000 円は、画面に最初に入れておく値で、保存するまでは効かない | `cap_required` |

2026-12-25 追記（R-noah-payments-02・R-noah-payments-06）: R27 の `live` は、決済の会社の実装が別にある時の話です。Stripe の実装は `live` では作られません（8 章の先頭）。

## 8. 決済会社とのつなぎ（Stripe）

2026-12-25 追記: 決済の会社は差し替えられる（型は `lib/noah-akira-provider.ts`）。外の会社に頼むのは現金の出し入れだけで、帳簿と分け方の計算は自前で持つ（R-noah-payments-09）。下の表は、その型の 1 つの実装（Stripe）の話で、**本番では使わない**（R-noah-payments-02）。
本物のお金（`live`）を開ける前の条件: ① 決済の会社との契約が済んでいる（R-noah-payments-06）。② その会社の実装を足し、`lib/noah-akira-server.ts` の `akiraProviderFor` と知らせの署名の確かめ方を替えてある。それまでは、`live` の設定を入れても、決済の会社の部品は作られない（仮の決め）。

今ある通信の部品（`shared/stripe.mjs` の `stripeRequest`・`verifyStripeSignature`）を使います。API の版は、今の固定の値（`lib/sky-stripe.ts` の `SKY_STRIPE_API_VERSION`）です。**書く前に、その版の Stripe の資料で、下の表の形を確かめます。違っていたら資料に合わせ、違いを報告に書きます。**

| する事 | 使う物 | 冪等キー |
| --- | --- | --- |
| 支払い方法の登録 | 顧客を作る（`POST /v1/customers`）。Checkout を `mode=setup` で開く。終わったら、支払い方法の番号と、画面に出す短い名前（例: Visa 末尾 4242）だけを保存する | `akira-customer:<realm>:<本人の印>` |
| 後払いの集金 | `POST /v1/payment_intents` に `off_session=true`・`confirm=true`・`customer`・`payment_method`・`amount`・`currency=jpy`・`metadata[akira_statement]`・`metadata[akira_realm]` | `akira-collect:<明細>:<回>` |
| その場の支払い・今すぐ払う | Checkout を `mode=payment` で開く。仮売上の時は `payment_intent_data[capture_method]=manual`（今の買い切りと同じ）。確定は `POST /v1/payment_intents/<id>/capture`、取り消しは `…/cancel`、開いたままの画面を閉じるのは `POST /v1/checkout/sessions/<id>/expire` | `akira-checkout:<明細>:<回>`。確定・取り消し・閉じるは `akira-capture:`・`akira-cancel:`・`akira-expire:` に同じ番号 |
| 高い額の銀行振込 | Checkout に `customer` と、決済手段 `customer_balance`（日本の銀行振込）を指定する。入金は後から届く | 同じ |
| 実費を読む | `GET /v1/payment_intents/<id>` に `expand[]=latest_charge.balance_transaction`。`balance_transaction.fee` が実費（円の整数） | — |
| 返金 | `POST /v1/refunds` に `payment_intent` と `amount`（カードで払った分） | `akira-refund:<行>` |
| 払い出し（受取先へ送金） | `POST /v1/transfers` に `amount`・`currency=jpy`・`destination`・`transfer_group`（`akira-payout:<払い出し>:<回>`）・`metadata[akira_payout]`。`source_transaction` は付けない（まとめた送金のため）。結果が分からない時は、`GET /v1/transfers` に同じ `transfer_group` を付けて読み直す | `akira-payout:<払い出し>:<回>` |
| 受取先の登録 | 今ある `skyStripe().createAccount`・`createAccountLink` を使う | 今のまま |
| 通知を受ける | 新しい入口 `/api/noah/akira/webhook`。署名を確かめる。通知の中身を信じず、番号で読み直す | 同じ通知が 2 回来ても、結果が変わらない（集金と取引の一意の決まりで守る） |

受ける通知: `checkout.session.completed`・`checkout.session.async_payment_succeeded`・`checkout.session.async_payment_failed`・`checkout.session.expired`・`payment_intent.succeeded`・`payment_intent.payment_failed`・`charge.refunded`・`charge.dispute.created`・`charge.dispute.closed`。

知っておく決まり（2026-12-05 に資料で確かめた）:

- 円は小数の無い通貨。`amount=50` は 50 円。最小は 50 円。
- 保存した支払い方法へ、本人がいない時に請求するには、その使い方への本人の同意と、同意の記録が要る（[Stripe の資料](https://docs.stripe.com/payments/save-and-reuse)）。同意の文の版と時刻を `noah_akira_people` に残す。
- 本人がいない時の請求でも、カード会社が本人の確かめ（3D セキュア）を求める事がある。その時は失敗になり、本人に「今すぐ払う」で払ってもらう。日本では、2025 年 3 月末までに、原則として全部のネットの店に 3D セキュア 2.0 の導入が求められた（[クレジットカード・セキュリティガイドライン 5.0 版の記事](https://netshop.impress.co.jp/node/12342)）。Stripe の Checkout は、本人の確かめの画面を出せる。
- 「まとめて集金して、後で作者へ送る」形（separate charges and transfers）は、日本で使える。決済の実費・返金・不審請求は、会社の残高から引かれる（[Stripe の資料](https://docs.stripe.com/connect/separate-charges-and-transfers)）。
- **日本のアカウントからは、日本の受取先にしか送金できない。** 国をまたぐ送金は、米国・カナダ・英国・欧州・スイスの間だけ（同じ資料）。Global Payouts も、日本からは使えない（[Stripe の資料](https://docs.stripe.com/global-payouts)）。だから、海外の作者への払い出しは、今は作らない。
- 銀行振込は、買う人ごとに振込先の番号が出る。多く払った・少なく払った分は、決済会社の「顧客の残高」に残り、75 日を過ぎると決済会社が返金を試みる（[Stripe の資料](https://docs.stripe.com/payments/bank-transfers?locale=ja-JP)）。返金には 1 件 250 円＋税がかかる。
- 送金に `source_transaction` を付けない時、会社の Stripe の残高が足りないと失敗する。会社の残高を自動で銀行へ出す設定が、足りなくする事がある。本番の前に、本人が設定を決める（[task 218](../../codex/tasks/218-akira-go-live.md)）。

## 9. 設定と数字

- 2026-12-11: `brokerFeeBps` は 1600、`brokerFeeTiers` は `[{ upToMinor: null, bps: 1600 }]`、`brokerFeePayer` は `seller`（task 221 の 3.2。`docs/contracts/noah-akira-v1.rules.json`）。

数字の正本は [contracts/noah-akira-v1.rules.json](../contracts/noah-akira-v1.rules.json) です。本人が 2026-12-06 に決めた値が、入っています。コードは、`lib/noah-akira-config.ts` の `AKIRA_DECIDED` に、同じ値を書きます。試験が、2 つが同じ事を比べます。数字を読む所は、この file だけです。

- 設定 `NOAH_AKIRA_RULES`（JSON）が無い時は、決めた値で動きます。
- ある時は、決めた値の上に、書いてある鍵だけを重ねます。使うのは、試験と、本人が後から開ける・変える時です。
- JSON が壊れている・知らない鍵がある・範囲の外の値がある時は、全部を安全な側（閉じる・0・使えない）にします。
- **「決めた」と「開ける」は別です。** `payoutOpen`・`creditOpen`・`titleOpen` は `false`、`instantRail` は `akira_test` のままです。開けるのは本人で、[task 218](../../codex/tasks/218-akira-go-live.md) の紙の順番で行います。
- 値を変えられるのは本人だけです。変える時は、[07](../structure/07-decisions-from-minutes.md) に行を足してから、`rules.json` とコードを同じ PR で直します。

| 名前 | 意味 | 決めた値 | 決まり方 |
| --- | --- | --- | --- |
| `takeBps` | 売り買いの率（1 万分率）。作者のいる行（`agent_usage`・`purchase`）だけに効く | 0（2026-12-13 に 1000 から切り替えた） | 2026-12-11 17:59・18:17 の本人の決定（「ゼロでいい。こっちは」。07 の 2026-12-11 の行）。決まり 1 つ（`NOAH_AKIRA_RULES` の `takeBps`）で変えられる。Sky の Stripe の道は `SKY_MARKETPLACE_COMMISSION_BPS`（10%）のまま |
| `pspBearer` | 決済の実費を持つ側（取り分がある行） | `company` | 取り分が 0% の行は `pspBearerZeroTake`（`creator`）が決める（R16b） |
| `thresholdMinor` | 明細を作るしきい値 | 1,000 円 | 2026-10-10 の決定 |
| `minChargeMinor` | 集金の最小の額 | 50 円 | Stripe の決まり（事実） |
| `offsetDefault` | 相殺を、最初からオンにするか | `true` | 2026-12-06 の決定（問 4） |
| `capDefaultMinor` | 月の上限の欄に、最初に入れておく値。利用者が保存するまで、その人の上限は 0 | 3,000 円 | 2026-12-06 の決定（問 5） |
| `capMaxMinor` | 利用者が選べる月の上限の、一番上 | 30,000 円 | 同じ |
| `graceDays` | 明細の支払いの期限（明細を作った時から、何日か） | 14 日 | 2026-12-06 の決定（問 6） |
| `retryDays` | 集金をやり直す日（最初の失敗から何日後か） | 3 日後・7 日後 | 同じ |
| `payoutOpen` | 払い出しを開けるか | `false` | 本番の前の紙の 4 段目で、本人が開ける |
| `payoutMinMinor` | 払い出しの最低額 | 3,000 円 | 2026-12-06 の決定（問 3） |
| `payoutBearer` | 払い出しの、外の実費を持つ側 | `payee`（受け取る人） | 同じ。Noah の手数料は 0（R33） |
| `payoutStripeMonthlyMinor` | Stripe の送金の実費（払い出しのあった月に、受取先 1 つにつき） | 200 円 | Stripe Connect の公表の料金（事実。2026-12-05 確認） |
| `payoutStripePerPayoutMinor` | Stripe の送金の実費（払い出し 1 回につき） | 250 円 | 同じ |
| `payoutStripeBps` | Stripe の送金の実費（率の分。切り捨て） | 25（0.25%） | 同じ |
| `payoutBankFeeMinor` | 銀行振込の実費（本人の銀行の、振込手数料の実額） | 0 円（まだ聞いていない。0 の間は、会社が持つ） | 本人に聞く事 |
| `payoutTerms` | 払い出しの実費の分担への、同意の文の版 | `akira-payout-1` | — |
| `brokerFeeBps` | 名義の仲介の手数料の率 | 300（3%） | 2026-12-06 の決定（問 10） |
| `brokerFeeMinMinor` | 名義の仲介の手数料の最低額 | 5,000 円 | 同じ |
| `bankFromMinor` | この額から、「今すぐ払う」に銀行振込を出す | 50,000 円 | 2026-12-06 の決定（問 11） |
| `testFeeBps` | 試験用の決済会社の、見本の実費の率 | 360（3.6%） | Stripe の料金。本物のお金では使わない |
| `payerTerms` | 支払い方法の保存の、同意の文の版。保存した版と違う人のカードへは、同意し直すまで請求しない | `akira-payer-2`（寄港日にまとめて請求する文） | 2026-12-25 |
| `instantRail` | その場の買い物の集金の道 | `akira_test`（作り物の決済会社。お金は動かない） | 2026-12-05 の決定「まずテスト台帳で」。`stripe_card` にするのは、[task 219](../../codex/tasks/219-akira-instant-stripe.md) と、本番の前の紙の後 |
| `creditOpen` | 定期便の現金と作った人の分の取り込みを、開けるか | `false` | 「入れる」と決めた（問 9）。開けるのは、本番の前の紙の 4 段目 |
| `titleOpen` | 名義の売り買いを開けるか | `false` | 質問表の Q35 の答えと、本人の「はい」の後 |

そのほかの設定（秘密の値は、ここに書かない）:

| 名前 | 意味 |
| --- | --- |
| `NOAH_AKIRA` | `on` で開く。無い時は閉 |
| `NOAH_AKIRA_LIVE` | `approved` で、本物のお金（`live`）を開く。入れるのは本人だけ |
| `NOAH_AKIRA_MERCHANT` | 明細と確認の画面に出す、売り手の名前。無い時は、本物のお金（`live`）の有料の物を出さない。`test` では、売り手の行に「テスト取引」と出す |
| `NOAH_AKIRA_ALLOW` | 少しずつ開ける時の、試す人の一覧（本人の印をカンマで区切る。50 人まで）。ある時は、一覧の人にだけ開く。無い時は、開いていれば全員（[task 218](../../codex/tasks/218-akira-go-live.md)） |
| `NOAH_AKIRA_STRIPE_WEBHOOK_SECRET` | 新しい通知の入口の、署名の鍵 |
| `SKY_PAYMENTS_MODE`・`SKY_STRIPE_SECRET_KEY`・`SKY_PAYMENT_ORIGIN` | 今ある物をそのまま使う |

realm の決まり方: `SKY_PAYMENTS_MODE` が `live` で、`NOAH_AKIRA_LIVE` が `approved` の時だけ `live`。それ以外は `test`。

## 10. 入口（API）

入口は 2 つです。形は、定期便の入口（`lib/noah-teikibin-api.ts`）と同じにします。

**`GET・POST /api/noah/akira`**

| 誰 | 方法 | 何 | 返す物・する事 |
| --- | --- | --- | --- |
| 利用者 | GET | （引数なし） | `{ open, realm, merchant, limits, payoutOpen, me: { balanceMinor, offset, capMinor, usageThisMonthMinor, unpaidMinor, method, restricted, payoutAgreed, payoutQuote }, openLines, statements, payouts }`。`payoutQuote` は、今の残高を払い出した時の、額・実費・届く額（実数。払い方が決まっている人だけ）。閉なら `{ open: false }` |
| 利用者 | GET | `?statement=<番号>` | 自分の明細 1 枚と、行と、分け前レシート |
| 利用者 | GET | `?sales=<月>` | 自分が作者の行の一覧（買った人の名前は出さない） |
| 利用者 | POST | `{ action: 'settings', offset?, capMinor?, payoutMinMinor? }` | 設定を変える |
| 利用者 | POST | `{ action: 'method.start', agreed, terms, capMinor }` | 同意と、月の上限を保存して、支払い方法の登録の画面の URL を返す |
| 利用者 | POST | `{ action: 'payout.agree', agreed, terms }` | 払い出しの実費の分担への同意を保存する（R33） |
| 利用者 | POST | `{ action: 'method.remove' }` | 支払い方法の番号を消す。まだ払っていない額がある時は断る |
| 利用者 | POST | `{ action: 'pay', statement, method? }` | 今すぐ払う。支払いの画面の URL か、結果を返す。高い額は、銀行振込も選べる。`pay.cancel` で、待っている銀行振込を取り消す |
| 利用者 | GET | `?quote=<額>` | その額を今買うと、残高からいくら・カードからいくらになるか（読むだけ） |
| 利用者 | GET・POST | `?trade=<番号>`、`title.offer`・`title.agree`・`title.deposit.sent`・`title.deposit.received`・`title.balance.sent`・`title.balance.received`・`title.cancel`・`title.freeze` | 名義の売り買い（`titleOpen` が真の時だけ。4.7） |
| 運営 | GET | `?audit=1` | 12 章の合格条件（J1〜J19 のうち、数えられる物）を、今の数で返す |
| 運営 | GET | `?ledger=<口>`・`?statements=<月>`・`?payouts=<月>`・`?export=<月>` | 一覧（頁に分ける） |
| 運営 | GET | `?ready=1`・`?trades=1` | 本番の準備の確かめ（値そのものは返さない）。進行中の名義の売り買い |
| 運営 | POST | `line.add`・`close`・`collect`・`collect.due`・`statement.void`・`refund`・`reconcile`・`adjust` | 行・締め・集金・返金・突き合わせ・直し |
| 運営 | POST | `payout.preview`・`payout.run`・`payout.send`・`payout.check`・`payout.paid`・`payout.fail`・`payout.retry`・`payout.hold`・`payout.unhold`・`payout.manual`・`payout.fee` | 払い出し |
| 運営 | POST | `plan.accrue`（eSIM の月額だけ。鍵は `esim`・`esim-…`）・`usage.add`（`agent_usage` だけ。`cloud_usage` は 409）・`credit.teikibin`・`credit`・`title.record`・`title.resolve` | 月額と使った分の行、取り込み、名義 |

運営の操作は、全部、審査者だけです。

**`POST /api/noah/akira/webhook`** — 決済会社の通知。署名を確かめる。本人の確かめはしない（決済会社から来るため）。

今ある `/api/sky/commerce/[action]` は変えません。買い切りの確定の後に、帳簿へ書く所だけを足します（第 3 段）。

## 11. 画面

| 画面 | 場所 | 出す物 |
| --- | --- | --- |
| 買う前の最後の確かめ | 今の購入の画面 | 売り手の名前、払う額（買う人が払う総額）、払う時、払い方（残高からいくら・カードからいくら）、返金の決まり。本物のお金（`live`）で、全部そろわない時は、買うボタンを出さない。「税込」の字と税の内訳は、質問表の Q42 の答えの後に決める |
| 分け前レシート | 購入履歴・明細・作者の売上 | 払った額と、行き先（作者・Noah・決済会社）。作者には、売れた額・Noah の分・決済の実費・受け取る額 |
| お金 | Noah の管理の中に 1 枚（`/noah/manage/...` の今の作りに足す） | 受け取り残高、今月の利用とまだ払っていない額、明細の一覧、「今すぐ払う」、支払い方法と月の上限（登録の時に、同意と一緒に決める）、相殺のスイッチ、払い出しの条件（Noah の手数料は 0 円・外の実費の額・同意）と記録 |
| 運営 | `/noah/review/akira`（審査者だけ。日本語だけ） | 監査の数、明細、集金、払い出しの下書きと実行、直し |

- 画面の文は `t()` を通す。見込みの額を出さない（R29）。「解約しにくい」を書かない（AGENTS.md §6）。
- 画面を作る前に `design/references/README.md` を読む。今ある部品を使う。390 px と 1280 px で確かめる（AGENTS.md §9）。
- 参加アプリには、何も足さない（R26）。

## 12. Jev の合格条件

`GET /api/noah/akira?audit=1` が、下の数を返します。全部が、書いてある値の時に合格です。

| # | 条件 | 合格の値 |
| --- | --- | --- |
| J1 | 全部の口の残高の合計 | 0 |
| J2 | 入金の取引で、払う人の口から出た額の合計が、明細の合計と違う数 | 0 |
| J3 | 行ごとに「作者の分＋会社の分＋実費の分担」が、行の額と違う数 | 0 |
| J4 | 入金になった明細で、成功した集金が無い数（集金が 0 円の明細を除く） | 0 |
| J5 | 成功した集金の額が、明細の集金の額と違う数 | 0 |
| J6 | realm・種類・reference が同じ行、同じ取引の数 | 0 |
| J7 | 1 つの取引に、`test` と `live` の動きが混ざった数 | 0 |
| J8 | 終わった明細・払い出し・売り買いの、預かり口の残り | 0 |
| J9 | 受け取り残高が負の人への、払い出しの数 | 0 |
| J10 | 同じ人・同じ締めの月の、払い出しの数が 2 以上の組 | 0 |
| J11 | `posting` のまま 10 分を過ぎた取引の数 | 0 |
| J12 | 決済会社の記録を番号で読み直して、額・実費・状態が帳簿と違った件数（運営が月に 1 回、突き合わせを動かす。会社の Stripe の残高は、ほかの道も使うので、残高の合計では比べない） | 0 |
| J13 | 円で残高を足す入口、人から人へ送る入口、計算枠と円を換える入口の数 | 0 |
| J14 | 参加アプリの画面にある、値段・買う・払うの押す所の数 | 0 |
| J15 | 設定が無い時に、今までと動きが変わった数 | 0 |
| J16 | アキラ決済の買い切りの注文と、帳簿の行が合わない数（確定した注文に、入金になった行が無い。返金した注文の行が、返金になっていない） | 0 |
| J17 | 定期便の行が `akira:` の番号で払い済みなのに、帳簿に `credit` の取引が無い数（取り込みを使う時だけ） | 0 |
| J18 | 払い出しの分担が、外の実費より多いまま、差を戻していない数（実額を書いた月と、実額を入れた銀行振込だけを数える） | 0 |
| J19 | 応援の行と、その上乗せの行の、片方だけが返金済みの数（応援が開いている時と、0 でない時だけ返す。設計: [応援](../services/noah-support.md)） | 0 |

## 13. 失敗した時と、止め方

| 起きた事 | する事 |
| --- | --- |
| 決済会社の答えが来ない・分からない | 集金・送金を `unknown` にする。送り直さない。番号で読み直して決める（R18） |
| カードが通らない | 明細を `past_due` にする。本人に知らせる。やり直しは設定の日だけ。本人は「今すぐ払う」で払える |
| 期限を過ぎた | その人の新しい有料の利用を止める（`restricted_at`）。データ・支払い・問い合わせの入口は残す。入金を確かめたら、すぐ戻す |
| 取引を書いている途中で止まった | 同じ reference でもう一度呼ぶ（5.6） |
| 送金が、会社の残高の不足で失敗した | 払い出しを `failed` にして、預かりを戻す。運営が残高を確かめてから、やり直す |
| 帳簿と決済会社の記録が合わない | 払い出しを全部止める（`payoutOpen=false`）。差を調べ、`adjust` で直す。理由を書く |
| 全部を止めたい | `NOAH_AKIRA` を外す。新しい行・明細・集金・払い出しが止まる。もう入ったお金の記録は消えない |

## 14. 作る順

| 段 | 中身 | 作業票 | 本物のお金 |
| --- | --- | --- | --- |
| 1 | 帳簿の中核（通信も保存もしない計算） | [210](../../codex/tasks/210-akira-ledger-core.md) | 動かない |
| 2 | 帳簿の保存・入口・監査。試験用の決済会社で一周 | [211](../../codex/tasks/211-akira-ledger-store.md) | 動かない |
| 3 | その場の買い物（今のアキラ決済のテスト台帳）を帳簿につなぐ。分け前レシート | [212](../../codex/tasks/212-akira-instant-purchase.md) | 動かない |
| 4 | 決済会社の集金（Stripe のテスト環境）。支払い方法の登録・後払い・今すぐ払う・未払い | [213](../../codex/tasks/213-akira-stripe-collection.md) | 動かない |
| 4 | 払い出し（預かり・月 1 回・最低額・受取先への送金・運営の振込の記録） | [214](../../codex/tasks/214-akira-payout.md) | 動かない |
| 4 | 「お金」の画面、買う前の確かめ、運営の画面 | [215](../../codex/tasks/215-akira-money-screens.md) | 動かない |
| 4 | 買い切りで、残高を先に使い（相殺）、残りをカードで集金する（Stripe のテスト環境） | [219](../../codex/tasks/219-akira-instant-stripe.md) | 動かない |
| 5 | 月額と従量の行を受け取る口、定期便の現金と作った人の分の取り込み | [216](../../codex/tasks/216-akira-lines-and-credits.md) | 動かない |
| 6 | 名義の売り買い | [217](../../codex/tasks/217-akira-title-trade.md) | 動かない |
| 7 | 本番の前の受入（人の手が要る事の紙、準備の確かめ、少しずつ開ける仕組み） | [218](../../codex/tasks/218-akira-go-live.md) | 本人の許可の後 |
| 別 | 売り買いの率を「0%＋決済の実費は作者」に切り替える | [220](../../codex/tasks/220-akira-rate-switch.md) | 範囲 A（アキラ決済の道）は 2026-12-13 に作業票 284 の PR で切り替えた。範囲 B（Stripe の道）は作らない |

作業票の番号は、書いた順です。作る順は、この表の上からです（219 は、215 の次）。番号は、2026-12-06 に、190〜200 から 210〜220 へ動かしました（main が 190〜192 を先に使ったため）。220 は、順番の外です。07 に本人の言葉の行ができるまで、始めません。

## 15. 作らない物

- 円で買うコイン・チャージ・永久のトークン。
- 人から人への送金、残高の贈り物。
- 計算枠と円の交換。
- 名義の代金を預かる仕組み（エスクロー）。名義を小口に分けて売る形。
- 海外の作者への払い出し、円以外の通貨。
- 一部だけの返金。
- Noah の払い出しの手数料。外の実費への上乗せ（R33）。
- 支払いが遅れた時の、延滞の料金。
- iPhone・Android のアプリの中の課金。
- 今ある 8 本の道の作り直し。

## 16. 本人が決めた事と、まだ待っている事

2026-12-06 00:12 に、本人が、下の表の案を「それそのまま」と答えました。Claude は、表の案のまま決めた、と読みました。問 2〜12 は決定です。問 1 は 2026-12-11 に決まりました。問 13・14 は、まだ待っています。問いごとの説明と、Codex が作る物は、[決定の記録](akira-payment-decisions-20261206.md) にあります。

| 問 | 決める事 | 答え | 状態 | 効く所 |
| --- | --- | --- | --- | --- |
| 1 | 売り買いの率を「0%＋決済の実費は作者」に切り替えるか | 2026-12-11 17:59・18:17 の本人の決定（「ゼロでいい。こっちは」。07 の 2026-12-11 の行）で決まった。利用者が作った Agent の使用・買い切りは 0%。決済の実費は受け取る側。会社が回す Agent は今のまま | 決定（2026-12-11） | `takeBps` は 0。実費は `pspBearerZeroTake`。2026-12-13 に切り替えた |
| 2 | 買い切りも、月の明細にまとめられるようにするか | しない。買い切りは、その場で払う（残高があれば先に使う） | 決定 | 4.1 |
| 3 | 払い出しの実費を、誰が持つか | 受け取る人が、外の実費だけを持つ。Noah の手数料は 0 円。最低額は 3,000 円 | 決定 | `payoutBearer`・`payoutMinMinor`・R33 |
| 4 | 相殺を、最初からオンにするか | オン。利用者が設定でオフにできる | 決定 | `offsetDefault` |
| 5 | 後払いの月の上限の、最初の値と一番上 | 3,000 円・30,000 円。利用者が保存するまでは 0 円 | 決定 | `capDefaultMinor`・`capMaxMinor`・R34 |
| 6 | 支払いの期限と、やり直しの日 | 14 日。3 日後と 7 日後 | 決定 | `graceDays`・`retryDays` |
| 7 | お金を受ける名義（売り手の名前） | 今までの決め（当面ノエル個人）。日本の Stripe のアカウントで受ける。表示する名前そのものは、本人が本番の前に入れる | 決定 | `NOAH_AKIRA_MERCHANT` |
| 8 | 払い出しの道 | 受取先を登録した人は Stripe の送金。ほかの人は、運営が決めた時に銀行振込 | 決定 | 4.4 |
| 9 | 定期便の現金と「作った人の分」（20%）を、受け取り残高に入れるか | 入れる。物は入れない。開けるのは、本番の前の紙の 4 段目 | 決定 | 4.8・`creditOpen` |
| 10 | 名義の仲介の手数料 | 代金の 3%。買い手が払う。最低 5,000 円 | 決定 | `brokerFeeBps`・`brokerFeeMinMinor` |
| 11 | 銀行振込を出す額 | 50,000 円から | 決定 | `bankFromMinor` |
| 12 | 海外の利用者と作者 | 今は国内だけ。海外の作者の Agent は、引き取るまで無料のまま（今の決まり） | 決定 | 8 章 |
| 13 | eSIM の月額 800 円を、いつからこの明細に載せるか | 本人が、始める月を決める。月は、まだ | 待ち | `plan` の行 |
| 14 | 下書き「お金の 3 つの働き」を、決定として 07 に記録してよいか | 本人の「はい」を待つ | 待ち | 07 |

本物のお金を動かす前（第 7 段）には、待っている 3 つの答えと、17 章の専門家の答えが要ります。

本人に聞く、小さい事（本番の前までに）: 本人の銀行の振込手数料の実額（`payoutBankFeeMinor`）。売り手として表示する名前（`NOAH_AKIRA_MERCHANT`）。

## 17. 専門家に確かめる事

[質問表](legal-questions.md) の 7 章に、Q33〜Q46 を足しました。答えが出るまで、本物のお金（`live`）を開けません。聞くのは本人です。Claude と Codex は、問い合わせを送りません（AGENTS.md §6）。

| 質問 | 中身 | 止める物 |
| --- | --- | --- |
| Q37・Q39 | 受け取り残高と繰り越しは、預かり金や資金移動に当たらないか | 払い出しと、受け取り残高の本番 |
| Q38 | 売り手の形（会社が売り手か、作者の代わりに受け取るか） | 買い切りの本番 |
| Q40 | 相殺を規約で既定にしてよいか | 相殺の既定 |
| Q41 | 後払いは、与信の決まりに当たらないか | 後払いの本番 |
| Q42 | 消費税・インボイス・源泉徴収 | 明細の税の表示、作者への支払い |
| Q43 | 買う前の最後の画面の表示（特定商取引法） | 買い切りと後払いの本番 |
| Q44 | 支払いの期日とフリーランス法 | 作業料と作者の分の支払い |
| Q45 | 受ける名義と、Stripe のアカウントの国 | 全部の本番 |
| Q46 | 海外の作者と利用者 | 海外への開始 |
| Q35 | 名義の売り買い | 第 6 段の本番 |

## 18. 検算（見本）

数は、設計の式をそのまま書いた小さなプログラムで計算し、[contracts/noah-akira-v1.vectors.json](../contracts/noah-akira-v1.vectors.json) に入れました。実装の試験は、この file を読んで、同じ数になる事を確かめます。決済の実費は、見本として 3.6% の四捨五入で作っています。本番は実額を読みます。

| 見本 | 場面 | 明細 | 作者 | 会社の分 | 実費の分担 | 決済の実費 | 会社に残る |
| --- | --- | --- | --- | --- | --- | --- | --- |
| P1 | 今の決まり（10%・実費は会社）。1,000 円をカードで | 1,000 | 900 | 100 | 0 | 36 | 64 |
| P2 | 0%＋実費は作者。1,000 円をカードで | 1,000 | 964 | 0 | 36 | 36 | 0 |
| P3 | 今の決まり。300 円（今日の試験の Agent） | 300 | 270 | 30 | 0 | 11 | 19 |
| P4 | 月の明細。月額 800・従量 123・作者 A 500・作者 B 70（0%＋実費は作者）。全部カード | 1,493 | 482＋67 | 923 | 18＋3 | 54 | 890 |
| P5 | P4 と同じ行で、受け取り残高 600 円を先に使う（カードは 893 円） | 1,493 | 489＋69 | 923 | 11＋1 | 32 | 903 |
| P6 | 0%＋実費は作者。1,000 円を、全部、受け取り残高で払う | 1,000 | 1,000 | 0 | 0 | 0 | 0 |
| P7 | 月額 800 と、作者 500（10%・実費は会社）。全部カード | 1,300 | 450 | 850 | 0 | 47 | 803 |

P4 と P5 を比べると、相殺で 600 円を払った分、決済の実費が 54 円から 32 円に減り、作者 A の受け取りが 482 円から 489 円に増えます。

払い出しの見本（最低 3,000 円、Stripe の送金の実費 450 円＋0.25% の切り捨て）:

| 見本 | 今の残高 | 締めた月の終わりの残高 | 実費を持つ側 | 結果 |
| --- | --- | --- | --- | --- |
| O1 | 12,345 | 10,000 | 受け取る人 | 10,000 円を払い出す。分担 475 円。届く額 9,525 円 |
| O2 | 12,345 | 10,000 | 会社 | 届く額 10,000 円 |
| O3 | 2,999 | 2,999 | 受け取る人 | 繰り越す |
| O4 | 4,000 | 10,000 | 受け取る人 | 4,000 円を払い出す。分担 460 円。届く額 3,540 円 |
| O5 | −36 | 500 | 受け取る人 | 払わない |
| O6 | 3,999 | 3,999 | 受け取る人 | 3,999 円を払い出す。0.25% は 9.9975 円で、切り捨てて 9 円。分担 459 円。届く額 3,540 円 |
| O7 | 5,000 | 5,000 | 受け取る人（銀行振込。実額がまだ無い） | 5,000 円を払い出す。分担 0 円。届く額 5,000 円 |

名義の仲介の手数料（3%・最低 5,000 円）: 300 万円 → 90,000 円（B1）。10 万円 → 5,000 円（B2）。

## 19. 決済の会社を比べる表（2026-12-25。調べ物。契約はまだ無い）

決まり R-noah-payments-02 と R-noah-payments-05 のための表です。決済に Stripe は使いません。決済の会社は、長く良い関係を作れる会社に任せます。GMO は例の 1 つです（R-02）。選ぶのも、契約するのも本人です（外の会社との契約。`AGENTS.md` §6）。**契約が済むまで、本物のお金を動かす設定（eSIM の月額の請求・払い出し・売り買い）は、全部閉じたままにします（R-noah-payments-06）。**Claude と Codex は、申込も問い合わせも送りません。

**この表は、2026-12-25 に、外の資料を開かずに書きました（外の情報は未確認）。**各社の対応の国・機能・料金は、変わっている事があります。料金の数字は「公開されていた目安」で、候補です。契約の前に、本人か、本人が頼んだ人が、各社の最新の資料と見積もりで確かめます。8 章（Stripe とのつなぎ）は、今あるコードの説明として残します。

### 19.1 比べる事

1. 長く組める相手か。相談できる窓口があるか。小さい会社にも対応するか。
2. 最初の国（米国）と日本の両方で、売り手として契約でき、両方の買い手から受け取れるか。
3. 月額の請求ができるか（eSIM の月額。800 円は候補）。カードを保存して、本人がいない時に請求する形。
4. 売り場の形ができるか。買い手から預かり、決めた日（寄港日）に、手数料を引いて売り手へ渡す（R-noah-payments-01）。だめな時は、寄港日を待たずに、買い手へ全部返す（R-noah-payments-07）。
5. 手数料。
6. 本人確認（売り手・受け取る人の確かめ）を、だれがするか。

### 19.2 表

並びの順は、すすめる順ではありません。表の「できる」「使える」も、まだ確かめていない見込みです。

| 会社 | 長く組める相手か（窓口・小さい会社への対応） | 米国と日本 | 月額の請求 | 売り場の形（預かってから渡す） | 手数料（目安・候補） | 本人確認をする所 |
| --- | --- | --- | --- | --- | --- | --- |
| GMO ペイメントゲートウェイ（例の 1 つ） | 未確認。契約の前に本人が確かめる | 日本は中心の市場。米国の買い手のカードは、海外発行のカードとして受けられる見込み。米国の売り手として契約できるかは未確認 | できる見込み（カードを保存して、決まった日に請求する仕組みがある） | 売り手へ送金する別のサービスがある見込み。「預かり」を同社の中に置けるかは未確認。問い合わせて確かめる | 個別の見積もり（初期の費用・月の費用・1 件ごとの率） | 加盟店の審査は同社。売り手 1 人ずつの確かめは、こちらでする形になる見込み（未確認） |
| Adyen | 未確認。契約の前に本人が確かめる | 両方で契約できる見込み。通貨も両方 | できる（保存した支払い方法への請求） | できる見込み（売り場向けの製品があり、残高を分けて持ち、渡す日をこちらが決める） | カード会社の実費 ＋ 1 件ごとの決まった額。月の最低の額がある事がある | 売り場向けの製品では、同社が売り手を確かめる |
| PayPal（Braintree を含む） | 未確認。契約の前に本人が確かめる | 両方で使える。買い手は PayPal の残高でも払える | できる（定期の支払い） | 売り場向けの製品に、渡す時を遅らせる仕組みがある見込み。日本の売り手で使えるかは未確認 | 日本の国内の取引は、3.6% ＋ 40 円が目安。海外のカードは、上乗せがある | 受け取る人が同社の口座を持つ形では、同社が確かめる |
| Square | 未確認。契約の前に本人が確かめる | 両方で使える（国ごとに別の契約） | 米国はできる。日本でできるかは未確認 | 無い見込み（売り手 1 人の店が相手の作り） | 日本のネットの支払いは、3.6% が目安 | 同社（加盟店だけ） |
| KOMOJU | 未確認。契約の前に本人が確かめる | 日本が中心。コンビニ払いなど、日本の払い方が多い。米国の売り手として契約できるかは未確認 | できる見込み | 無い見込み（未確認） | カードは 3.6% が目安 | 同社（加盟店だけ） |

「売り場の形」の列は、R-noah-payments-05 の道（許可を持つ決済の会社の仕組みで、預かってから渡す）を、その会社で選べるかを見る所です。

### 19.3 読み方（Claude の読み。決めるのは本人）

- だれが預かるかは、まだ決まっていません。決済の会社の仕組みを使う形と、会社が自分で許可を取る形があります。第 2 段階を開ける前に、最初の国と決済の会社が決まってから、本人が選びます（R-noah-payments-05）。
- 長く組める相手かは、どの会社もまだ確かめていません。この表だけでは、会社を選べません。
- 19.1 の 2〜6 を満たす見込みが一番高いのは、売り場向けの製品を持つ会社です（表では Adyen と、PayPal の売り場向けの製品）。「預かる」お金そのものを決済の会社が持つ形なら、会社が自分で許可や登録を取る形より、早く始められる見込みです（未確認）。国ごとの許可や登録が要るかは、17 章の専門家の答えで決まります。
- GMO ペイメントゲートウェイは、日本の月額の請求には合う見込みです。売り場の形（預かり）と、米国の売り手としての契約は、未確認です。
- 1 社で全部を満たせない時は、役を分ける形もあります（例: 月額の請求は日本の会社、売り場の預かりは売り場向けの製品を持つ会社）。この時、帳簿は、どの会社でも同じ行を書く形にします（審議の記録の W-noah-payments-2。この節では作りません）。
- 今の実費の見込み（3.6%。`testFeeBps` と `NOAH_SUPPORT_PSP_BPS`）は、会社によって変わります。1 件ごとの決まった額がある会社では、少額の支払いで、実費が見込みを超えます。会社が決まったら、その会社の実費に合わせて直します（数字を変えるのは本人）。

### 19.4 契約の前に、各社に確かめる事（聞くのは本人）

1. 米国の会社と日本の会社（または個人）の、どちらの名義でも契約できるか。通貨は、ドルと円の両方で受け取れるか。
2. AI の Agent の売り買い・利用料・eSIM の月額は、扱える商材か。
3. 買い手から受けたお金を、こちらが決めた日まで同社の中で預かり、手数料を引いて売り手へ渡せるか。預かれる日数の上限。全部を返す時の手数料。
4. 売り手・受け取る人の本人確認を、同社がするか。こちらでする時、何を集める必要があるか。
5. 結果の知らせ（webhook）に、番号が付くか。同じ知らせが 2 回来る事があるか。こちらから結果を聞きに行けるか。毎日の残高を読めるか。
6. 初期の費用・月の費用・1 件ごとの率・返金と不審請求の手数料・払い出しの手数料。
7. 決まった窓口や担当がいるか。小さい会社でも契約できるか（月の最低の額・審査の条件）。契約の長さと、やめる時の条件。

## 出典（2026-12-05 確認）

- [Stripe の料金（日本）](https://stripe.com/jp/pricing) — カード 3.6%、銀行振込 1.5%、不審請求 1,500 円、Billing 0.7%、Invoicing 0.4%、PayPay 3.98%・9.48%、返金しても元の手数料は戻らない
- [Stripe Connect の料金（日本）](https://stripe.com/jp/connect/pricing) — 払い出し 0.25%＋250 円、払い出しのあった月に 1 アカウント 200 円
- [Stripe: 支払いと送金を分ける形](https://docs.stripe.com/connect/separate-charges-and-transfers) — 使える国（日本を含む）、国をまたぐ送金の範囲、`source_transaction`
- [Stripe: 支払いの形の比べ方](https://docs.stripe.com/connect/charges) — 誰の残高から、手数料・返金・不審請求が引かれるか
- [Stripe: 支払い方法を保存して後で請求する](https://docs.stripe.com/payments/save-and-reuse) — 同意と記録、`off_session`
- [Stripe: Off-Session Payments API](https://docs.stripe.com/payments/off-session-payments/integrate-with-off-session-payments.md) — preview である事
- [Stripe: 資金の分別](https://docs.stripe.com/connect/funds-segregation) — 非公開の preview、使える国
- [Stripe: Global Payouts](https://docs.stripe.com/global-payouts) — 送れる国（英国・米国）
- [Stripe: 銀行振込](https://docs.stripe.com/payments/bank-transfers?locale=ja-JP) — 日本円の銀行振込、顧客の残高、75 日
- [Stripe: 通貨](https://docs.stripe.com/currencies?locale=ja-JP) — 円の最小の請求額 50 円
- [関東財務局: 前払式支払手段](https://lfb.mof.go.jp/kantou/kinyuu/pagekthp00400036.html) — 自家型と第三者型、基準日、1,000 万円
- [東海財務局: 前払式支払手段の資料](https://lfb.mof.go.jp/tokai/content/kinyuukantoku4/maebaraishikipoint.pdf)（令和 8 年 4 月）— 6 か月の適用除外、払戻しの原則禁止、供託は未使用残高の 2 分の 1
- [公正取引委員会: フリーランス法の特設サイト](https://www.jftc.go.jp/freelancelaw_2025/) — 報酬の支払いは、受け取った日から 60 日以内
- [ネットショップ担当者フォーラム: クレジットカード・セキュリティガイドライン 5.0 版](https://netshop.impress.co.jp/node/12342)（2024-05-29）— 3D セキュア 2.0 の導入
