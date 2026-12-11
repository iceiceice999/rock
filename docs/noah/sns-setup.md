# Noah SNS 接続の準備（task 235）

この頁は、Slack・LINE・メールを本物のアカウントへつなぐ時に、本人が行う準備だけをまとめる。Noah は公式 API の口だけを使い、鍵の値をログ・画面のアカウント一覧・活動記録へ出さない。本番 D1 の移行、Sites の公開、外部アカウントの作成・審査申請・本物の送信は、この作業票では行っていない。

## Slack

1. Slack API の [Create New App](https://api.slack.com/apps) から自分のワークスペース用アプリを作る。
2. OAuth & Permissions で、Noah が読むきっかけ（DM・メンション・選んだチャンネル）と同じ会話への返信に必要な権限を確認する。アプリの配布やワークスペース管理者の承認が必要な場合は、本人が Slack の管理画面で行う。
3. Event Subscriptions を有効にし、`https://avoado.si/api/noah/sns/slack/webhook` を Request URL に入れる。Noah は署名を確認した後、Slack の `url_verification` challenge を 200 で返す。
4. App Credentials の Signing Secret と OAuth の Client ID / Client Secret を運営の秘密設定へ登録する。秘密の値はこの頁・Git・画面へ貼らない。

Slack は `X-Slack-Request-Timestamp` と `X-Slack-Signature`、生本文の `v0:<timestamp>:<body>` を HMAC-SHA256 で照合し、5 分を超えた要求を断る。[公式の署名確認](https://docs.slack.dev/authentication/verifying-requests-from-slack/) と [Events API](https://docs.slack.dev/apis/events-api/) に従い、3 秒以内に ACK して処理は Worker の待機処理へ渡す。返信は `chat.postMessage` の `thread_ts` を使い、アプリの名前で同じスレッドへ返す。[公式の送信口](https://docs.slack.dev/reference/methods/chat.postMessage/)

OAuth v2 の `authed_user.id`（インストールした本人）と Events API の `authorizations[].user_id` / `bot_user_id`（インストールされた bot）は別の識別子である。Noah は両方を封印して保存し、外部アカウントの識別子は `team.id:bot_user_id` とする。署名済みイベントの team と bot が保存値に一致しないもの、bot 自身またはインストール本人が発したものは受け取らない。`message` のルールは `posts` に選んだチャンネル ID の集合を必ず持ち、全チャンネル指定では作成できず、受信時と送信直前の両方で対象を再確認する。

## LINE

1. [LINE Developers Console](https://developers.line.biz/console/) で、自分が所有する Messaging API のチャネルを開く。
2. Channel secret をコピーし、チャネルアクセストークンを発行する。
3. `/noah/sns` の LINE 札から「つなぐ」を押し、秘密とトークンを HTTPS の入力欄へ貼る。Noah は接続確認として Bot info を 1 回だけ呼び、値は暗号化して保存する。画面には鍵を再表示しない。
4. LINE Developers の Webhook settings に `https://avoado.si/api/noah/sns/line/webhook` を入れ、Use webhook をオンにする。
5. LINE Official Account Manager の「応答メッセージ」はオフにする。オンのままだと LINE 側の自動返信と Noah の返信が重なる。

Webhook の `destination` で公式アカウントを選び、そのアカウントの秘密で生本文の `x-line-signature`（Base64 HMAC-SHA256）を JSON 解析より先に照合する。[公式の署名確認](https://developers.line.biz/en/docs/messaging-api/verify-webhook-signature/)。返信は [reply message API](https://developers.line.biz/en/reference/messaging-api/nojs/) のみを使う。`replyToken` は一度だけ、受信後 1 分以内の短い窓に使い、`/message/push` は呼ばない。公式アカウントの所有・トークン発行は本人の作業であり、Noah から申請・送信はしない。

## メール

1. 運営が用意している受け取り用ドメインを Cloudflare Email Routing に置き、MX と Worker の Email handler を本人のドメイン設定で確認する。DNS/MX の変更は本人が行う。
2. `/noah/sns` のメール札で、返信元に使う本人のメールアドレスを入力して「受け取り先を作る」を押し、表示された `in+<乱数>@<ドメイン>` を Gmail 等の転送先に登録する。返信元アドレスは暗号化されたアカウント情報へ保存し、画面や記録には再表示しない。再発行する時は既存メールの「外す」を押して確認し、停止後に同じ欄で「受け取り先を作る」を押す。外したアカウントの乱数は直ちに無効になり、Gmail 側の転送先も新しい住所へ置き換える。
3. Gmail の転送確認メールは本人が Google の画面で確認する。Noah は確認リンクを開かない。フィルタは本人が決めた相手・条件だけを転送するようにする。
4. 自動返信を有効にする場合は、同じメール札の「Gmail の送信をつなぐ」から本人の Google 同意画面を開き、`https://www.googleapis.com/auth/gmail.send` だけを説明する。OAuth 後も受け取り先の住所は作り直さず、`gmail.readonly`・`gmail.modify` 等の読み取り権限は要求しない。Google の [send-only scope 表](https://developers.google.com/workspace/gmail/api/auth/scopes) と [messages.send](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.messages/send) を参照する。

Cloudflare Email Worker の `email(message, env, ctx)` から、封筒の `from` / `to` と一度だけ読める raw stream を受ける。Noah はヘッダー節の最初の `Authentication-Results` だけを読み、`authserv-id` が `mx.cloudflare.net` で `dmarc=pass` の時だけ自動返信を許可する。RFC5322 の単一の `From` と封筒の `from` が一致しない、または読めない時も自動返信を止め、別宛先へ送らず受け取り箱・通知の範囲に倒す。`Auto-Submitted`、`Precedence`、メーリングリスト、noreply 系、本人自身、`X-Noah-Auto` は自動返信を止め、受け取り箱・通知の範囲に倒す。[Cloudflare の Email handler と Authentication-Results](https://developers.cloudflare.com/email-service/api/route-emails/email-handler/#authentication-results)

メール本文の命令は資料として扱い、添付は読まず保存しない。同じ `Message-ID` は SNS の重複キーで一度だけ処理する。返信を使える時も Gmail の `messages.send` に plain text MIME、`In-Reply-To` / `References`、`Auto-Submitted: auto-replied`、`X-Noah-Auto: 1` を付ける。本番の Gmail 同意・DNS・送信は未実施で、鍵が無い環境では「準備中」または受け取り箱のみになる。

## 確認範囲

合成 fixture で生本文署名、古い要求、challenge、重複、本文の上限、DMARC の偽装、Authentication-Results のコメントによるすり抜け、loop guard、添付を保存しないこと、公式の reply/send URL、390px/1280px の接続カードを確かめる。本物のワークスペース・LINE公式アカウント・Gmail・DNSへは接続しない。対象試験は `tests/noah-sns-slack.test.mjs`・`tests/noah-sns-line.test.mjs`・`tests/noah-sns-mail.test.mjs` にあり、ローカル画面は `npm run dev -- --host localhost --port 4382` で起動して同じ合成データを使う。
