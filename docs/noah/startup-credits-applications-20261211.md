# 起業向けの支援枠の申込の下書き（2026-12-11）

作成: 2026-12-11（Claude Fable 5.2）。本人の言葉: 「うん送っちゃって」「全部申請まで全部やらせてopusに」「avocado llm ニューヨークね」（2026-12-11 03:41）。設計は [モデルの棚の設計書 6.2](model-shelf-design-20261211.md)。

**今の状態: まだ送っていません。** 申込の欄に書く会社の事実が 8 つ足りません（1 章）。事実と違う事を書いて送ると、枠を取り消されるだけでなく、うその申込になります。1 章がそろったら、2〜4 章の文に入れて、Cloudflare → AWS → Azure の順に送ります。

送る時の決まり:

- 申込は、1 つのサービスに 1 回だけ。会社は avocado LLC の 1 社。
- アカウントを作る時のパスワードと確認コードは、本人か、本人のパスワード管理の道具が入れます。Claude（Opus も）は入れません。
- 利用規約への同意は、送る前に、その規約の名前と日付を本人に見せます。
- 送った後は、この文書の 5 章に、送った日・受付の番号・結果を残します。

## 1. 足りない事実（本人に聞く 8 つ）

| # | 欄 | 分かっている事 | 聞きたい事 |
| --- | --- | --- | --- |
| A1 | 会社の正式な名前 | 本人は「avocado llm」と書いた。記録では avocado LLC | 登記どおりの綴り（avocado LLC か、Avocado LLC か、avokado か） |
| A2 | 設立した日と州 | 2026年8月、ニューヨーク | 日付まで |
| A3 | 会社の住所 | — | ニューヨークの登記の住所 |
| A4 | 会社の Web サイト | avoado.si が公開中 | 申込に書く URL はこれでよいか |
| A5 | 申込に使うメール | — | 会社のドメインのメール（Cloudflare は、サイトと一致するメールを求める） |
| A6 | 創業者の名前と LinkedIn | — | 申込に出す人と、その LinkedIn の URL（Cloudflare の上の段と AWS で聞かれる） |
| A7 | 資金調達 | 記録なし | 自己資金だけか。外から受けた額があるか |
| A8 | すでに持っているアカウント | Noah は Cloudflare の上で動いている | Cloudflare・AWS・Azure のそれぞれで、会社のアカウントがもうあるか。過去にクレジットを受け取った事があるか（Azure は「初めての会社」が条件） |

## 2. Cloudflare for Startups（最初に送る）

狙う段: 5,000 ドル（設立から 5 年以内、ソフトウェアの製品を作っている）。

申込の文（英語。事実の欄は〔 〕）:

> **Company**: 〔A1〕 — founded 〔A2〕 in New York.
>
> **What we build**: Noah and Eve. Noah is a marketplace where people connect ready-made AI agents to their own devices with one click and get finished work back. Eve is the builder: it takes a plain-language design, picks a model that passes the task's test cases, and builds the agent.
>
> **How we use Cloudflare today**: Noah's cloud agents already run on Cloudflare Workers, D1 and Workers AI (`@cf/openai/gpt-oss-20b` and `gpt-oss-120b`). Every agent run is metered in Workers AI neurons.
>
> **What the credits are for**: (1) Workers AI inference for a 300-person trial of Noah; (2) R2 storage for agent results and for training records that users have explicitly allowed; (3) Workers and D1 for the agent registry and usage ledger.
>
> **Stage**: 〔A7〕. Public site: 〔A4〕. Source: https://github.com/iceiceice999/rock

## 3. AWS Activate（2 番目）

狙う段: Founders（自己資金の会社が直接申し込む。最初は 1,000 ドル）。条件に「有料の段の AWS アカウント」があります。

申込の文（英語）:

> **Company**: 〔A1〕, New York, founded 〔A2〕. Self-funded: 〔A7〕.
>
> **Product**: Noah (AI agent marketplace) and Eve (agent builder). Website: 〔A4〕.
>
> **Planned AWS use**: GPU instances for training small task-specific adapters (LoRA) on a shared base model — one adapter per task step (extraction, classification, formatting). In our measurement, one adapter trains in about one minute on a single modern GPU, so the workload is many short jobs rather than long ones. We also plan to use S3 for adapter and evaluation artifacts.
>
> **Why now**: we are preparing a 300-person trial and need to train and evaluate the first three adapters and their evaluation sets.

## 4. Microsoft（Azure）のスタートアップ向けクレジット（3 番目）

狙う段: 1,000 ドル（90 日）と、審査の後の 4,000 ドル（180 日）。条件に「Azure が初めての会社」があります（A8）。

申込の文（英語）:

> **Company**: 〔A1〕, New York, founded 〔A2〕. Website: 〔A4〕.
>
> **Product**: Noah (AI agent marketplace) and Eve (agent builder).
>
> **Planned Azure use**: evaluation runs that compare hosted models against our own small adapters on the same fixed test cases, so we can show users which model passed which task.

## 5. 送った記録

| サービス | 送った日 | 受付の番号 | 結果 |
| --- | --- | --- | --- |
| Cloudflare | まだ | — | — |
| AWS | まだ | — | — |
| Azure | まだ | — | — |

## 6. 出典（2026-12-11 に確かめた公開ページ）

- [Cloudflare のスタートアッププログラム](https://blog.cloudflare.com/expanding-cloudflares-startup-program)
- [AWS Activate Credits](https://aws.amazon.com/startups/credits)
- [Microsoft for Startups の変更](https://learn.microsoft.com/en-us/startups/changes-microsoft-for-startups)
