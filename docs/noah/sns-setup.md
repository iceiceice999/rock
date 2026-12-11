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
## Instagram・Threads・X・YouTube・TikTok の準備

本人向けの手順です。登録・申請・鍵の発行・入金はアカウント管理者が行います。秘密の値はサイトの環境設定に入れます。審査用の動画にはサンプルの文章とテストアカウントを使います。

### Instagram と Threads

1. [Meta App Dashboard](https://developers.facebook.com/apps/) の **Create App** で Instagram API with Instagram Login と Threads API の用途を構成し、**Business Settings → Security Center** から会社の情報を確認します。
2. **App Settings → Basic** にプライバシーとデータ削除の URL を置きます。Instagram Login・Threads の設定で、リダイレクト先をそれぞれ `https://avoado.si/api/noah/sns/instagram/callback` と `https://avoado.si/api/noah/sns/threads/callback` にします。
3. **Webhooks** の **Callback URL** に同じ各パスの末尾を `webhook` に換えた URL を設定します。Instagram はコメントとメッセージ、Threads は replies と mentions を選び、テスト用の通知が届くことを管理画面で確認します。
4. **App Review → Permissions and Features → Request Advanced Access** で、Instagram は OAuth 画面が求める基本・コメント管理・メッセージ管理、Threads は基本・投稿・返信の読み取りと管理・メンション管理を選びます。説明文の下書きは「接続した本人が承認したルールに従い、本人の投稿への返信、メンション、Instagram の受信 DM への応答を行います。各アカウントの停止と切断を用意しています」です。
5. 録画は `/noah/sns` → SNS の札 → 同意する権限 → 鍵を写さず接続済み画面 → 条件付きの返信を下書き → プレビュー → ルール承認 → テストアカウントから該当条件を 1 回送る → 結果と停止・切断、の順です。Threads は返信の入れ物と公開の結果、Instagram はコメントと受信 DM を別々に示します。
6. 環境の `NOAH_IG_APP_ID`、`NOAH_IG_APP_SECRET`、`NOAH_IG_VERIFY_TOKEN` および `NOAH_THREADS_APP_ID`、`NOAH_THREADS_APP_SECRET`、`NOAH_THREADS_VERIFY_TOKEN` を封入します。Threads は承認・配信を確認してから `NOAH_THREADS_REVIEWED=1`。Instagram の `NOAH_IG_REVIEWED=1` も承認後に設定します。

[Instagram Login](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/business-login) · [Threads Webhooks](https://developers.facebook.com/documentation/threads/webhooks) · [Threads API](https://www.postman.com/meta/threads/documentation/dht3nzz/threads-api)

Instagram の長期トークンは、有効期限まで 7 日以内に入ると自動で更新します。期限切れになった時は、本人が SNS の画面から Instagram をつなぎ直します。

### X

1. [Developer Console](https://console.x.com/) の **Apps → User authentication settings** で OAuth 2.0 の Web App を構成し、Callback URL に `https://avoado.si/api/noah/sns/x/callback` を登録します。既存の X 検索接続では返信・DM の権限が不足するため、SNS 専用の明示同意で権限を取得します。
2. **Webhooks** で `https://avoado.si/api/noah/sns/x/webhook` を登録し、CRC と配送を確認します。購読は接続本人の投稿への返信・メンション・受信 DM です。XChat の暗号化されたイベントには応答しません。切断後は該当アカウントの X Activity subscriptions もコンソールで確認します。
3. **Billing / Usage** で利用枠と単価を確認します。配送通知にも料金がかかります。Noah 側の試用上限は UTC 日ごとに全体 500 件、本人 20 件の送信です。送信を試みる前に単位を確保します。
4. `NOAH_X_SNS_CLIENT_ID`、`NOAH_X_SNS_CLIENT_SECRET`、`NOAH_X_SNS_WEBHOOK_ID` を設定し、用途の承認を得てから `NOAH_X_SNS_REVIEWED=1`。AI が文を書く機能は X から書面で承認を得た後に `NOAH_X_SNS_AI_APPROVED=1`。投稿本文には「◯◯と返信すると△△を送ります」と案内します。
5. 自分のテストアカウントで、本人への返信・メンション・受信 DM、1 回の返事、停止してからの送信なしを確かめます。

[X 自動化規則](https://help.x.com/en/rules-and-policies/x-automation) · [Webhooks](https://docs.x.com/x-api/webhooks/introduction) · [料金](https://docs.x.com/x-api/getting-started/pricing)

### YouTube

1. [Google Cloud Console](https://console.cloud.google.com/) の **APIs & Services → Library** で YouTube Data API v3 を有効にします。**Google Auth platform → Branding / Audience / Data Access** で同意画面、対象者、`https://www.googleapis.com/auth/youtube.force-ssl` を設定します。Google による実際の権限区分は審査用コンソールで確認します。
2. **Clients → Create client → Web application → Authorized redirect URIs** に `https://avoado.si/api/noah/sns/youtube/callback`。メールと Google Cloud アプリを共用する時も、YouTube の権限は別の同意画面で取得します。
3. 運用時は **Verification Center** から必要な検証を提出し、上限を増やす場合は **YouTube API Services Audit and Quota Extension Form** を使います。標準枠で運用する場合、Noah の限度は米国太平洋時間の日ごとに読み取り 2,000 単位、返信 8,000 単位かつ 1 チャンネル 10 件です。
4. `NOAH_YOUTUBE_CLIENT_ID` と `NOAH_YOUTUBE_CLIENT_SECRET` を設定します。共用時は `NOAH_GOOGLE_CLIENT_ID` と `NOAH_GOOGLE_CLIENT_SECRET` が使えます。承認、正しいチャンネルの本人確認とテスト動画での試験を済ませてから `NOAH_YOUTUBE_REVIEWED=1` を設定します。

[Google OAuth](https://developers.google.com/identity/protocols/oauth2/web-server) · [YouTube コメント](https://developers.google.com/youtube/v3/guides/implementation/comments) · [監査と枠申請](https://developers.google.com/youtube/v3/guides/quota_and_compliance_audits)

### TikTok

[TikTok for Business API](https://business-api.tiktok.com/portal/docs) から **TikTok Accounts API Access Application Form** を開き、アプリ、事業アカウント、運用国、Organic API で必要な公開コメント操作を確認します。日本での適用可否と対象アカウントが書面で得られた時点で準備中の状態を再判定できます。公式の Comment-to-Message の対象登録国に、日本は含まれていません。

[Organic API](https://business-api.tiktok.com/gateway/docs/index?doc_id=1760232109619202) · [Business Messaging](https://business-api.tiktok.com/portal/docs/send-a-message-to-a-conversation/v1.3)
