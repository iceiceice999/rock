# 235 — SNS の拡張のつなぎ役（Slack・LINE・メール）

設計は [docs/services/noah-sns-extension.md](../../docs/services/noah-sns-extension.md) の 4 章。本体と、つなぎ役の型は [task 231](231-noah-sns-first-step.md)。**task 231 が main に入った後に始める。** 本人の決定は 2026-12-11 03:30（仕事の「返事が来たら反応」は「全部」）。設計書と食い違ったら設計書が勝つ。

## 目的

外の会社の審査を待たずに始められる 3 つ（Slack・LINE・メール）を、task 231 の型のつなぎ役として足す。足すのは、つなぎ役のファイルと、つなぐ口と、画面の札の中身だけである。本体（`lib/noah-sns-core.ts`・`lib/noah-sns-engine.ts`）の決まりは変えない。本体に足りない物があった時は、3 つのつなぎ役に共通の形で足し、今ある試験が通る事を確かめる。

この票の中では、本物の Slack・LINE・メールへ 1 件も送らない。全部を偽の応答で確かめる。

## 始める前に

1. `AGENTS.md`・`CLAUDE.md`・task 231 の「形」の節を読む。
2. 下の「公式の頁で確かめる事」を、作る日に読み直す（WebFetch）。「未確認」は必ず読み、結果を作業記録に書く。公式と違っていたら、公式に合わせる。
3. 新しい表は作らない（task 231 の 3 つの表を使う）。どうしても要る時は、移行の番号は `0075`。

## 公式の頁で確かめる事

### Slack

- 知らせ: 3 秒以内に 2xx を返す。返さないと失敗になり、3 回まで送り直される（すぐ、1 分後、5 分後）。送り直しには `x-slack-retry-num` と `x-slack-retry-reason` が付く。1 時間に、1 つのワークスペース・1 つのアプリで 3 万件まで。<https://docs.slack.dev/apis/events-api.md>（2026-12-11 に Claude が読んだ）
- 「token の欄ではなく、署名で確かめる」（同じ頁）。
- **未確認**: 署名の作り方（ヘッダーの名前、時刻の扱い）。<https://docs.slack.dev/authentication/verifying-requests-from-slack/> Claude の記憶では、`X-Slack-Request-Timestamp` と `X-Slack-Signature`（`v0=` ＋ `v0:<時刻>:<生の本文>` を署名用の秘密で HMAC-SHA256 にした 16 進）で、時刻が 5 分より古い物は断る。
- **未確認**: 口の確かめ（`type: "url_verification"` と `challenge`）の返し方。インストールの流れ（OAuth v2）と、要る権限。DM（`message.im`）・チャンネル（`message.channels`）・@（`app_mention`）の知らせ。送る口（`chat.postMessage`、`thread_ts`）。**本人の名前で返す**ための権限（利用者のトークンの `chat:write`）と、本人あてのメッセージの知らせを受ける設定。
- **未確認**: 一覧（Marketplace）に載せずに、他のワークスペースへ配れるか。配れる数の上限。

### LINE

- 知らせの署名: ヘッダー `x-line-signature`。生の本文を、チャネルの秘密で HMAC-SHA256 にして Base64 にした値。本文を直す前に確かめる。本文の `destination` は、受けた公式アカウントを表す。<https://developers.line.biz/en/docs/messaging-api/verify-webhook-signature/>（2026-12-11 に Claude が読んだ）
- 料金: 応答メッセージは通数に数えない。プッシュは数える。無料の枠は月 200 通。<https://developers.line.biz/ja/docs/messaging-api/pricing/>
- **未確認**: 応答の口（`POST https://api.line.me/v2/bot/message/reply`、`replyToken`、`messages`）。応答用のトークンが使える時間。文の上限。知らせの形（`events[].type`・`message.text`・`source.userId`・`webhookEventId`・送り直しの印）。チャネルのトークンの種類と期限。<https://developers.line.biz/en/reference/messaging-api/>

### メール

- Gmail の権限: `gmail.send` は「Sensitive」。`gmail.readonly`・`gmail.modify`・`gmail.compose`・`gmail.metadata` は「Restricted」。<https://developers.google.com/workspace/gmail/api/auth/scopes>（2026-12-11 に Claude が読んだ）。Restricted は、毎年の安全の審査が要る。だから、読む権限は使わない。
- Cloudflare のメールの受け取り: Worker の `email(message, env, ctx)`。`message.from`・`message.to`（封筒の差出人と宛先）、`message.headers`、`message.raw`（1 回だけ読める）、`message.rawSize`。Cloudflare が SPF・DKIM・DMARC を確かめ、先頭に `Authentication-Results` を足す。読む時は、生のメールの最初の `Authentication-Results` だけを読み、`authserv-id` が `mx.cloudflare.net` である事を確かめる（`headers.get()` で読まない）。<https://developers.cloudflare.com/email-service/api/route-emails/email-handler/>（2026-12-11 に Claude が読んだ）
- **未確認**: avoado.si の Worker（`web-worker.ts`）に `email` の受け口を足せるか（公開の仕組み「Sites」が許すか）。受け取り用のドメインの MX を Cloudflare に向ける手順。Gmail で送る口（`users.messages.send`、`raw`、`threadId`、`In-Reply-To`・`References`）。審査の前に使える人数（試験中のアプリの上限）。

## 手順（この順で。1 つ終えるごとにコミット）

### 1. Slack（`lib/noah-sns-slack.ts`）

- 環境変数: `NOAH_SLACK_CLIENT_ID`・`NOAH_SLACK_CLIENT_SECRET`・`NOAH_SLACK_SIGNING_SECRET`。無ければ `ready` は `setup-required`。
- きっかけ: `dm`（本人あての DM）、`mention`（@ で呼ばれた）、`message`（選んだチャンネルのメッセージ）。する事: `dm`（同じ会話に、スレッドで返す）。
- `accountId` は `<ワークスペースの ID>:<本人の ID>`。`eventKey` は `slack:<種類>:<event_id>`。`targetRef` は `<チャンネルの ID>:<スレッドの時刻>`。
- 自分が書いたメッセージ、ボットが書いたメッセージ（`bot_id` がある）、直した・消した知らせ（`subtype` がある）は捨てる。
- 口の確かめ（`url_verification`）は、署名を確かめた後に `challenge` を返す。
- 送り直し（`x-slack-retry-num` がある）は、同じ `event_id` なので、本体の重複の確かめで 1 回になる。**3 秒以内に 200 を返す**（処理は `waitUntil`）。
- 文の上限は、公式の値を表に入れる。リンクは入れてよい（`replyAllowsLinks` は真）。
- 仕事の場なので、`disclose`（「（自動の返事です）」）の初めの値は真のまま。画面の札に「ワークスペースの管理者の許可が要る事があります」と出す。

### 2. LINE（`lib/noah-sns-line.ts`）

- 審査は無い。**利用者が、自分の LINE 公式アカウントのチャネルの秘密とトークンを、Noah に入れる。** 鍵は、task 231 の暗号で保存する。画面に出すのは、入れた日と、末尾 4 字だけ。
- つなぐ画面（札を押した中）に、手順を 5 行で出す: LINE Developers でチャネルを開く → チャネルの秘密をコピー → トークンを出す → Noah に貼る → Noah が出す住所（`https://avoado.si/api/noah/sns/line/webhook`）を、Webhook の住所に入れて「利用」をオンにする。入れた後、「つながったか確かめる」（LINE の、ボットの情報を返す口を 1 回呼ぶ）。
- 知らせの口は 1 つ。本文の `destination` でアカウントを引き、そのアカウントの秘密で署名を確かめる。`destination` が無い・知らない・署名が合わない時は 401 で、何も保存しない。
- きっかけ: `dm`（公式アカウントへのメッセージ）。する事: `dm`（応答メッセージ）。**プッシュは使わない**（通数に数えるため）。
- 応答用のトークンは、短い時間しか使えない。だから LINE の出来事は、`waitUntil` の中ですぐ処理する。使える時間を過ぎた出来事は `skipped`（`window`）。応答用のトークンは、`pending_cipher` の中にだけ置く。
- LINE の「応答メッセージ」（LINE の管理画面の自動の返事）がオンのままだと、返事が 2 通になる。手順の文に「LINE の管理画面の『応答メッセージ』をオフにしてください」と書く。

### 3. メール（`lib/noah-sns-mail.ts`、`lib/noah-sns-mail-inbound.ts`）

- 受ける道: 利用者が、自分のメール（Gmail など）で、決めた相手・条件のメールを **Noah の受け取り用アドレスへ転送する設定**をする。Noah は、利用者のメールの箱を読まない。
- 受け取り用アドレス: `in+<32 字の乱数>@<受け取り用のドメイン>`。乱数は、アカウントごと。「作り直す」で変えられる（前の物は、すぐ使えなくなる）。ドメインは環境変数 `NOAH_MAIL_INBOUND_DOMAIN`。無ければ `ready` は `setup-required`。
- 返す道: 利用者の Gmail から、利用者の名前で返す（`gmail.send` だけ）。環境変数 `NOAH_GOOGLE_CLIENT_ID`・`NOAH_GOOGLE_CLIENT_SECRET`。Gmail をつないでいない時、する事は `inbox` と `notify` だけを選べる。
- `handleNoahInboundMail(raw: Uint8Array, envelope: { from, to }, deps)`（純粋に近い関数。試験は、見本のメールの文字列で行う）:
  1. 宛先の乱数からアカウントを引く。無ければ捨てる。大きさは 1MB まで（超えたら捨てる）。
  2. 生のメールの最初の `Authentication-Results` を読む。`authserv-id` が `mx.cloudflare.net` で、`dmarc=pass` の時だけ、「送り主が本物」と見る。それ以外は、**自動の返事をしない**（`inbox`・`notify` だけ。理由は `unverified-sender`）。
  3. 次のメールには、自動の返事をしない（メールの輪と、一斉メールを防ぐ）: `Auto-Submitted` が `no` 以外。`Precedence` が `bulk`・`list`・`junk`。`List-Id`・`List-Unsubscribe` がある。差出人が `noreply`・`no-reply`・`donotreply`・`mailer-daemon`・`postmaster`・`bounce` を含む。差出人が、利用者自身のアドレス。`X-Noah-Auto` がある（Noah が送った物）。
  4. 出来事にする。`kind: 'mail'`、`eventKey: 'mail:mail:<Message-ID の SHA-256>'`、`actorId` は差出人のアドレス（小文字）、`actorName` は差出人の名前、`text` は件名と、本文の先頭 2,000 字（HTML だけの時は、タグを取った文）、`targetRef` は `Message-ID`。添付は読まない・保存しない。
- `send`: Gmail の送る口で、`To` は差出人、`Subject` は `Re: <元の件名>`、`In-Reply-To` と `References` は元の `Message-ID`、`Auto-Submitted: auto-replied`、`X-Noah-Auto: 1`。本文は文だけ（HTML にしない）。
- `canSend`: 受けてから 24 時間以内。`perActorHours` の初めの値は、メールでは 24（同じ相手に、1 日 1 回まで）。
- Worker の `email` の受け口（`web-worker.ts`）: `handleNoahInboundMail` を呼ぶだけの薄い物を足す。**足せない時（公開の仕組みが許さない時）は、ここで止まり、作業記録に書く。** 純粋な関数と試験までは仕上げる。
- つなぐ画面に、Gmail の転送の設定の手順を出す（転送先のアドレスを足す → Gmail が送る確認のメールを、Noah が受けて、確認のリンクを画面に出す → フィルターで「転送する」を選ぶ）。確認のメールは、Google の決まった差出人（公式の頁で確かめる）からの物だけを、確認として扱う。リンクは、Noah が開かない。本人が押す。

### 4. 画面

task 231 の画面の、3 つの札を「準備中」から本物にする。型（task 231 の手順 7 の 2）に、3 つを足す。

- LINE: よくある質問に返す
- メール: 決めた相手のメールに、まず受け取りの返事をする
- Slack: 休みの間、DM に「戻る日」を返す

文言は `lib/noah-i18n-sns.ts` に足す。

### 5. 試験（`tests/noah-sns-slack.test.mjs`・`tests/noah-sns-line.test.mjs`・`tests/noah-sns-mail.test.mjs`）

- Slack: 署名が違う・時刻が古いと 401。`url_verification` が `challenge` を返す。送り直しで反応が 1 回。自分・ボット・直した知らせを捨てる。
- LINE: 署名が違う・`destination` を知らないと 401。別のアカウントの秘密では通らない。応答用のトークンが、処理の後にどこにも残らない。プッシュの口を呼ぶ通信が 0 回。
- メール: 知らない宛先を捨てる。`dmarc=pass` でない物に自動の返事をしない。`authserv-id` が違う `Authentication-Results`（差出人が自分で足した偽物）を信じない。輪を防ぐ 6 つの条件のそれぞれで、自動の返事 0 件。Noah が送った返事が、もう一度届いても返さない。同じ `Message-ID` が 2 回届いても 1 回。添付を保存しない。送るメールに `Auto-Submitted` と `X-Noah-Auto` がある。本文の中の命令に従わない。
- 3 つとも: task 231 の守り（`authorizeNoahSnsSend`・`snsOutputGuard`）を通らない送信が 0 件。鍵が、ログ・返り値・画面に出ない。
- task 231 の試験が全部通る。

### 6. 本人向けの準備の手順書（`docs/noah/sns-setup.md` を新しく作る）

本人がする事を、相手ごとに、押す所の名前まで書く: Slack のアプリを作る（権限の一覧、知らせの住所、署名用の秘密を本番の秘密に入れる）。Google の同意の画面を作る（`gmail.send`、試験中の利用者に本人を足す、審査に出す時の説明文の下書き）。メールの受け取り用のドメインの MX を Cloudflare に向ける。LINE は、利用者がする事だけなので、画面の手順と同じ文を写す。`docs/README.md` に 1 行足す。

### 7. 画面を確かめる・記録

task 231 の手順 9・10 と同じ（390 px・1280 px、明るい・暗い、はみ出し 0、44 px、コンソールのエラー 0。`CHANGELOG.md`、`codex/tasks/00-index.md` の 235 の行、`docs/products/` の Noah、地図）。

## 触ってよい所・触らない所

- 触ってよい: 上に書いた新しいファイル、`noahSnsAdapters()` の一覧、`lib/noah-sns-server.ts` の設定、`components/noah-sns.tsx` の札と型、`lib/noah-i18n-sns.ts`、`web-worker.ts`（`email` の受け口を足すだけ）、試験（足すだけ）、記録。
- 触らない: `lib/noah-sns-core.ts` の守りを弱くする変更、`lib/noah-send-authorization.ts`、課金と Wallet、`archive/`、`docs/evidence/`。

## 止まる条件（ここで止めて、作業記録に書いて本人に渡す）

- Slack のアプリ作り、Google の同意の画面、DNS（MX）の変更、本番の秘密に鍵を入れる事、審査の申請。本人がする。
- 本番 D1 への移行。本番への公開。本物の Slack・LINE・メールへの送信。
- 送り主が本物かを確かめる方法が無い時（その時、メールは `inbox` と `notify` だけにする）。
- Slack で、本人の名前で返す公式の方法が無い時（その時は、ボットの名前で返す形にし、画面にそう書く）。

## 終わりの確かめ方

`npm run typecheck`、`npm run lint:product`、`node --experimental-strip-types --test tests/noah-sns-*.test.mjs`、`npm test` が通る。
