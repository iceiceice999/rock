# 起業向けの支援枠の申込の下書き（2026-12-11）

作成: 2026-12-11（Claude Fable 5.2）。申し込む順番は 2026-12-11 の本人の決定（R-company-credits-01）。申込の作業は Opus がします。設計は [モデルの棚の設計書 6.2](model-shelf-design-20261211.md)。

**今の状態（2026-12-25）: まだ送っていません。** 申込の欄に書く会社の事実が、まだ確かめられていません（1 章）。事実と違う事を書いて送ると、枠を取り消されるだけでなく、うその申込になります。1 章がそろったら、2〜4 章の文に入れます。本人が、その申込を送ってよいと言ったら、Cloudflare → AWS → Azure の順に、1 社ずつ送ります。許可は申込ごとに要ります（R-company-credits-04）。2026-12-11 の答えは順番の決定で、それぞれの申込を送る許可には使いません。

送る時の決まり:

- 申込は、1 つのサービスに 1 回だけ。始める前に 5 章の表を読みます。「作業中」「送った」「送れたか不明」の会社には、始めません。
- 始める時に、5 章の表の状態を「作業中」にして、main に入れてから進めます。2 人が同時に同じ会社へ申し込まないためです。
- 条件に合わない会社（例: AWS の有料の段のアカウントが無い、Azure を前に使った）には送りません。5 章の表に「条件に合わない」と理由を書き、次の会社へ進みます。
- 申し込む会社は 1 社だけ〔A1: 会社の名前。1 章が決まってから書く〕。
- アカウントを作る時のパスワードと確認コードは、本人か、本人のパスワード管理の道具が入れます。Claude（Opus も）は入れません。支払いの方法の登録も、本人が行います。
- 利用規約への同意は、本人が行います。送る前に、その規約の名前と日付を本人に見せます。
- 送れたかが分からない時は、もう 1 回送りません。状態を「送れたか不明」にして、相手の画面かメールで確かめます。
- 1 社が断っても、次の会社へ進みます。
- 送った後は、この文書の 5 章に、許可の日・送った日・受付の番号の有無・結果を残します。受付の番号そのものは書きません。

## 1. 申込に要る事実（公開のリポジトリには「そろった／まだ」だけを書く）

答えは、このリポジトリに書きません。住所・メール・個人の名前・LinkedIn・アカウントの有無は、本人の手元のファイル（Git の外）に置きます。「まだ」が 1 つでもある会社の申込は、送りません。

「分かっている事」は、公開の記録にある事だけです。登記で確かめるまで、申込の欄には入れません。

| # | 欄 | 要る会社 | 分かっている事（未確認） | 状態 |
| --- | --- | --- | --- | --- |
| A1 | 会社の正式な名前（登記どおりの綴り） | 3 社 | 記録では avocado LLC。2026-12-13 の答えでは、会社名は avokado。どちらが登記の綴りかは、登記の書類で確かめる | まだ |
| A2 | 設立した日と州（日付まで） | 3 社 | 前のこの文書は「2026年8月」と書いた。決定の記録（[07](../structure/07-decisions-from-minutes.md) の 2026-10-07 の行）は 2026-09-27、ニューヨーク州。2 つは合わない。登記の書類で確かめる | まだ |
| A3 | 会社の住所 | 3 社 | ここに書かない | まだ |
| A4 | 申込に書く Web サイト | 3 社 | 案: avoado.si（公開中） | まだ |
| A5 | 申込に使う、会社のドメインのメール | Cloudflare・AWS（Azure は個人の Microsoft アカウント） | ここに書かない | まだ |
| A6 | 申込に出す人と、その LinkedIn | AWS・Cloudflare（会社の LinkedIn・X・GitHub のどれか） | ここに書かない | まだ |
| A7 | 資金の出どころ | 3 社 | 記録なし。案: 自己資金だけ | まだ |
| A8 | 3 社のアカウントと、過去に受けた枠の有無 | 3 社 | ここに書かない | まだ |

## 1b. 公式のページで確かめ直した条件（2026-12-25）

この章の外の情報は、2026-12-25 に 1 回見た物です。送る前に、公式のページでもう一度確かめます。12/11 に見た内容と違う所は「変わった所」に書きました。

| 会社 | ページに書いてある額（取れるかは、審査で決まる） | おもな条件 | 期限 | 変わった所 |
| --- | --- | --- | --- | --- |
| Cloudflare | 10,000 ドル（R2 は 2,500 ドルまで） | 設立から 10 年以内。初めての申込。公開中のサイト。サイトと一致する会社のメール。LinkedIn・X・GitHub のどれかで活動 | 1 年か、使い切るまで。延長なし | 12/11 に見た告知の記事は 5,000 ドル・5 年以内。**今の申込のページは 10,000 ドル・10 年以内。Workers AI は、2026-12-01 から枠の対象外** |
| AWS | 最初は 1,000 ドル。一部は 5,000 ドルまで | 設立から 10 年以内。有料の段の AWS アカウント。初めての申込か、前より多い額の申込。仕事用のメールで作る Builder ID | ページに書いていない（枠を受け取る時に示される） | 無し |
| Azure | 1,000 ドル。事業の確認の後に 4,000 ドル（**2026-12-26 に読んだ別の頁は、200 ドルと 4,800 ドル**。下の行） | これまで Azure のアカウントが無い会社。個人の Microsoft アカウントで登録 | 1,000 ドルは 90 日、4,000 ドルは 180 日 | 額が合わない頁がある（下の行） |

- **Cloudflare の枠は、今の Noah の無料クラウドの費用（Workers AI）には使えません。** Workers・D1・R2 などの費用に使えます。順番（Cloudflare が最初）は本人の決定なので、変えません。
- Azure の額は、頁によって違います。2026-12-26 に読んだ [Program FAQs](https://learn.microsoft.com/en-us/startups/microsoft-for-startups/program-faqs) は「you can start with $200 of initial startup credits for 90 days, then an additional $4,800 for 180 days after business verification」と書いています。合計は同じ 5,000 ドルですが、最初の額が違います。送る前に、申込の画面で確かめます。
- Cloudflare の条件の一覧には「12 か月以内に資金を受けた」もあります。同じページの一番下の段は「自己資金でよい。最低の調達額なし」と書いています。自己資金の会社にこの条件が当てはまるかは、ページだけでは分かりません。

## 1c. 枠が切れた時（使い始める前に確かめる）

2026-12-26 に、3 社の公式の頁を開いて読み直しました。引用は頁の原文です。送る前に、もう一度確かめます。

**3 社とも、枠が切れた後、自動では止まりません。登録した支払いの方法への、有料の請求に替わります。3 社とも、支払いの方法の登録が要ります（AWS と Azure の頁は「credit card」、Cloudflare の頁は「payment method」）。**起業向けの枠について「切れたら止まる」と書いた頁は、ありませんでした。止まると書いてあるのは AWS の無料の段だけで、その段は Activate の枠を受け取れません。だから、`stopsAtEnd` を `true` にできる会社は、今はありません。

| 会社 | 切れた後 | カードの登録 | 頁の原文（2026-12-26 に読んだ） |
| --- | --- | --- | --- |
| Cloudflare | 自動で有料になる（前払いの契約を結んだ時を除く）。R2 と PlanetScale の上限を超えた分も、自動で請求される | 要る | 「Upon expiration of credits, Cloudflare will bill your payment method on file unless you enter into a contract for prepaid services.」（[Cloudflare for Startups](https://www.cloudflare.com/startups/) の規約の段） |
| AWS | 自動で有料になる。アカウントは閉じない。枠の対象外のサービスは、初めから請求される | 要る | 「Your AWS account will be billed for all fees and charges for use of any Eligible Services in excess of the amount of available Promotional Credit.」（[枠の決まり](https://aws.amazon.com/awscredits/)。[Activate の規約](https://aws.amazon.com/activate/terms/) は、Activate の枠がこの決まりに従うと書いている） |
| Azure | 自動で従量の請求（pay-as-you-go）に替わる。動いている物は止まらない | 要る | 「When you use all your credits, your sponsorship subscriptions automatically switch to pay-as-you-go billing so you don't lose service.」（[Program FAQs](https://learn.microsoft.com/en-us/startups/microsoft-for-startups/program-faqs)） |

頁ごとの細かい所:

- **Cloudflare**: 同じ規約の段に「You will be required to create a Cloudflare account and upload a valid payment method on file.」とあります。Workers AI・AI Gateway・ドメインの登録は、枠の対象外で、初めから請求されます。期間が終わった時、有料の段へ移していない Enterprise のドメインは、無料の段へ戻ります。従量の機能（Workers・D1・R2 など）が同じように戻るかは、頁に書いていません。
- **AWS**: [アカウントの段の説明](https://docs.aws.amazon.com/awsaccountbilling/latest/aboutv2/free-tier-plans.html)の比べる表は、有料の段を「Account doesn't close when credits are depleted」「Pay for charges that exceed the credit balance」と書いています。無料の段は、枠が切れるとアカウントが閉じますが、[FAQ](https://aws.amazon.com/startups/faq) によると、無料の段は Activate の枠を受け取れません。カードについては、枠の決まりに「You will be required to provide a valid credit card to activate an AWS account and redeem your promotional credit code.」とあります。AWS は、枠の 75%・100% を使った時と、期限の 60 日前・30 日前に、メールで知らせます（FAQ）。
- **Azure**: カードについては、同じ頁に「You need a credit card for identity verification, usage of services not covered by startup credits, and seamless transition to pay-as-you-go once credits expire.」とあります。期間の中に次の条件を満たさない時も、同じです（「the sponsorship ends and the subscription converts to pay-as-you-go」）。

**止め方は、3 社とも未確認のままです。**枠が切れる時に自動で止める設定（使う額の上限など）を、枠の頁は示していません。Azure の[枠の使い方](https://learn.microsoft.com/en-us/startups/build/getting-started/use-startup-credits)の頁には、予算の知らせ（Azure budgets）の作り方があります。これは知らせるだけで、止めるとは書いていません。Cloudflare は、期間が終わる前に、メールで 3 回知らせます。頁から言えるのは、切れる前に自分で使うのをやめない限り、請求が出るという事です（Claude の読み）。使い始める前に、各社の請求の画面で、止め方と知らせの設定を確かめます。確かめるまで、その会社で新しい計算を始めません。

枠が取れたら、運営の画面（利用状況の「Noah全体」）に、会社・残り・期限を出します。サーバーの設定 `NOAH_COMPANY_CREDITS` に、各社の請求の画面で見た数を書きます（形は `.env.example`）。残りが 2 割（候補）を切った時と、期限の 14 日前（候補）から、その画面に知らせが出ます。数は自動では変わりません。止まる事を確かめた会社だけ、`stopsAtEnd` を `true` にします。

## 2. Cloudflare for Startups（最初に送る）

狙う段: 10,000 ドル。資金の出どころ（A7）が「まだ」なので、この段の条件に当てはまるかは未確認です（1b 章）。

送る日に、下の文の「How we use Cloudflare today」が本番の事実と合うかを確かめます。合わない文は消します。

申込の文（英語。事実の欄は〔 〕）:

> **Company**: 〔A1: 会社の名前。1 章が決まってから書く〕 — founded 〔A2: 日付と州。1 章が決まってから書く〕.
>
> **What we build**: Noah and Eve. Noah is a marketplace where people connect ready-made AI agents to their own devices and get finished work back. Eve is the builder: it takes a plain-language design and builds the agent.
>
> **How we use Cloudflare today**: Noah's cloud agents are built on Cloudflare Workers and D1, with Workers AI for inference (`@cf/openai/gpt-oss-20b` and `gpt-oss-120b`). We understand that Workers AI is not covered by the program credits and is billed separately.
>
> **What the credits are for**: (1) Workers and D1 for the agent registry and usage ledger; (2) R2 storage for agent results, within the program's R2 limit.
>
> **Stage**: 〔A7: 資金の出どころ。1 章が決まってから書く〕. Public site: 〔A4: サイト。1 章が決まってから書く〕. Source: https://github.com/iceiceice999/rock

## 3. AWS Activate（2 番目）

狙う段: Founders（最初は 1,000 ドル）。自己資金の会社が直接申し込む段なので、資金の出どころ（A7）が決まってから、当てはまるかを確かめます。条件に「有料の段の AWS アカウント」があります。

申込の文（英語）:

> **Company**: 〔A1: 会社の名前。1 章が決まってから書く〕, founded 〔A2: 日付と州。1 章が決まってから書く〕. Funding: 〔A7: 資金の出どころ。1 章が決まってから書く〕.
>
> **Product**: Noah (AI agent marketplace) and Eve (agent builder). Website: 〔A4: サイト。1 章が決まってから書く〕.
>
> **Planned AWS use**: GPU instances for training small task-specific adapters (LoRA) on a shared base model — one adapter per task step (extraction, classification, formatting). In our measurement, one adapter trains in about one minute on a single modern GPU, so the workload is many short jobs rather than long ones. We also plan to use S3 for adapter and evaluation artifacts.
>
> **Why now**: we need to train and evaluate the first three adapters and their evaluation sets.

## 4. Microsoft（Azure）のスタートアップ向けクレジット（3 番目）

狙う段: 1,000 ドル（90 日）と、事業の確認の後の 4,000 ドル（180 日）。条件に「これまで Azure のアカウントが無い」があります（A8）。

申込の文（英語）:

> **Company**: 〔A1: 会社の名前。1 章が決まってから書く〕, founded 〔A2: 日付と州。1 章が決まってから書く〕. Website: 〔A4: サイト。1 章が決まってから書く〕.
>
> **Product**: Noah (AI agent marketplace) and Eve (agent builder).
>
> **Planned Azure use**: evaluation runs that compare hosted models against our own small adapters on the same fixed test cases, so we can show users which model passed which task.

## 5. 送った記録

状態の言葉は、`まだ`・`作業中`・`送った`・`送れたか不明`・`条件に合わない` の 5 つだけです。許可の日は、本人がその申込を送ってよいと言った日です。許可の日が無い申込は、送りません。

| サービス | 状態 | 許可の日 | 送った日 | 受付の番号の有無 | 結果（送っていない時は、その理由） |
| --- | --- | --- | --- | --- | --- |
| Cloudflare | まだ | — | — | — | 1 章の事実が「まだ」。この申込を送る許可も、まだ |
| AWS | まだ | — | — | — | 1 章の事実が「まだ」。この申込を送る許可も、まだ |
| Azure | まだ | — | — | — | 1 章の事実が「まだ」。この申込を送る許可も、まだ |

## 6. 出典

2026-12-26 に確かめた公開ページ（枠が切れた時）:

- [Cloudflare for Startups（規約の段）](https://www.cloudflare.com/startups/)
- [AWS の枠の決まり](https://aws.amazon.com/awscredits/)・[Activate の規約](https://aws.amazon.com/activate/terms/)・[AWS のアカウントの段の説明](https://docs.aws.amazon.com/awsaccountbilling/latest/aboutv2/free-tier-plans.html)・[AWS Startups の FAQ](https://aws.amazon.com/startups/faq)
- [Microsoft for Startups の Program FAQs](https://learn.microsoft.com/en-us/startups/microsoft-for-startups/program-faqs)・[枠の使い方](https://learn.microsoft.com/en-us/startups/build/getting-started/use-startup-credits)

2026-12-25 に確かめた公開ページ:

- [Cloudflare for Startups（申込の条件）](https://www.cloudflare.com/startups/)
- [AWS Activate Credits](https://aws.amazon.com/startups/credits)・[AWS Activate の規約](https://aws.amazon.com/activate/terms/)
- [Microsoft for Startups の変更](https://learn.microsoft.com/en-us/startups/changes-microsoft-for-startups)

2026-12-11 に確かめた公開ページ:

- [Cloudflare のスタートアッププログラム](https://blog.cloudflare.com/expanding-cloudflares-startup-program)
- [AWS Activate Credits](https://aws.amazon.com/startups/credits)
- [Microsoft for Startups の変更](https://learn.microsoft.com/en-us/startups/changes-microsoft-for-startups)
