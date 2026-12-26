# 起業向けの支援枠の申込の下書き（2026-12-11）

作成: 2026-12-11（Claude Fable 5.2）。申し込む順番は 2026-12-11 の本人の決定（R-company-credits-01）。申込の作業は Opus がします。設計は [モデルの棚の設計書 6.2](model-shelf-design-20261211.md)。

**今の状態（2026-12-26）: まだ送っていません。** 申込の欄に書く会社の事実が、まだ確かめられていません（1 章）。事実と違う事を書いて送ると、枠を取り消されるだけでなく、うその申込になります。1 章がそろったら、2〜4 章の文に入れます。本人が、その申込を送ってよいと言ったら、Cloudflare → AWS → Azure の順に、1 社ずつ送ります。許可は申込ごとに要ります（R-company-credits-04）。2026-12-11 の答えは順番の決定で、それぞれの申込を送る許可には使いません。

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
| Azure | 1,000 ドル。事業の確認の後に 4,000 ドル | これまで Azure のアカウントが無い会社。個人の Microsoft アカウントで登録 | 1,000 ドルは 90 日、4,000 ドルは 180 日 | 無し |

- **Cloudflare の枠は、今の Noah の無料クラウドの費用（Workers AI）には使えません。** Workers・D1・R2 などの費用に使えます。順番（Cloudflare が最初）は本人の決定なので、変えません。
- Cloudflare の条件の一覧には「12 か月以内に資金を受けた」もあります。同じページの一番下の段は「自己資金でよい。最低の調達額なし」と書いています。自己資金の会社にこの条件が当てはまるかは、ページだけでは分かりません。

## 1c. 枠が切れた時（使い始める前に確かめる）

2026-12-26 に、3 社の公式の頁を読み直した。読む道具は、頁を保存した写しを返す。写しの日付を書いた。引用は、頁の英語の原文のまま。「（文の途中まで）」は、長い文の頭だけを写した印。別の担当が、同じ頁を開き直して、引用がある事を確かめた。送る前に、公式の頁でもう一度確かめる。

**3 社とも、枠が切れると、自動では止まらず、有料の請求に替わる。3 社とも、支払いの方法（カード）の登録が要る。**「枠が切れた時に、有料へ替わらない」会社は、無かった。だから、どの会社も `stopsAtEnd` を `true` にしない。

| 会社 | 切れた後 | カードの登録 | 頁と引用（読んだ日 2026-12-26） |
| --- | --- | --- | --- |
| Cloudflare | 登録した支払いの方法に請求する。前払いの契約を結んだ時だけ別 | 要る | [Startup Program](https://www.cloudflare.com/startups/)（2026-12-25 の写し）。"Upon expiration of credits, Cloudflare will bill your payment method on file unless you enter into a contract for prepai"（文の途中まで）。"You will be required to create a Cloudflare account and upload a valid payment method on file." |
| AWS | 枠を超えた分は、AWS のアカウントに請求する。期限を過ぎた枠は使えない | 有料の段のアカウントが要る（1b 章） | [AWS Promotional Credit Terms](https://aws.amazon.com/awscredits/)（2026-12-25 の写し。頁の日付は "Last Updated: September 24, 2026"）。"Your AWS account will be billed for all fees and charges for use of any Eligible Services in excess"（文の途中まで） |
| Azure | 契約が、自動で従量の請求に替わる。動いている物は止まらない | 要る | [Activate Azure Credits](https://learn.microsoft.com/en-us/microsoft-for-startups/benefits/azure)（2026-12-24 の写し。頁の日付は 2026-11-05）。"Credits eventually run out, and the subscription transitions to pay-as-you-go so applications can keep running." "You need a credit card for identity verification, services not covered by credits, and automatic transition to"（文の途中まで） |

- Cloudflare は、枠の中でも、R2 などの上限を超えた分を自動で請求する。Workers AI と Registrar は、初めから請求になる（同じ頁の要約。引用ではない）。
- AWS の申込の質問の頁（<https://aws.amazon.com/activate/faq>）は、別の場所へ移っていて、読む道具では開けなかった。枠の期限と、切れる前の知らせは、未確認。
- Azure の頁は、予算の知らせについて、知らせるだけと書いている（"Azure budgets notify you when actual or forecasted spend crosses thresholds."）。予算で止まるとは書いていない。2026-12-25 に「新しい枠で同じかは未確認」と書いた点は、この頁で「替わる」と確かめた。
- **止め方は、3 社とも未確認のまま。**読んだ頁には、枠が切れた時に自動で止める設定は書いていなかった。使い始める前に、各社の請求の画面で、上限・知らせ・止める手順を確かめる。確かめるまで、その会社で新しい計算を始めない。期限の前に、動いている物を自分で止めるのが、今わかっている、ただ 1 つの確かな止め方。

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

2026-12-26 に確かめた公開ページ（1c 章）:

- [Cloudflare の Startup Program](https://www.cloudflare.com/startups/)
- [AWS Promotional Credit Terms](https://aws.amazon.com/awscredits/)
- [Microsoft for Startups: Activate Azure Credits](https://learn.microsoft.com/en-us/microsoft-for-startups/benefits/azure)

2026-12-25 に確かめた公開ページ:

- [Cloudflare for Startups（申込の条件）](https://www.cloudflare.com/startups/)
- [AWS Activate Credits](https://aws.amazon.com/startups/credits)・[AWS Activate の規約](https://aws.amazon.com/activate/terms/)
- [Microsoft for Startups の変更](https://learn.microsoft.com/en-us/startups/changes-microsoft-for-startups)

2026-12-11 に確かめた公開ページ:

- [Cloudflare のスタートアッププログラム](https://blog.cloudflare.com/expanding-cloudflares-startup-program)
- [AWS Activate Credits](https://aws.amazon.com/startups/credits)
- [Microsoft for Startups の変更](https://learn.microsoft.com/en-us/startups/changes-microsoft-for-startups)
