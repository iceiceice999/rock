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
### 本物のアカウントでの確かめの記録

本物のアカウントでの確かめは、まだ 1 件も行っていない。下の表は、本人が 1 つずつ確かめて書き込む欄である。順は Slack → LINE → メール → Instagram → Threads → X → YouTube。確かめる前の SNS は「準備中」か「試行」と扱い、使えるとは書かない。画面の札は `lib/noah-sns-tiktok.ts` の `noahSnsStage` が出す。4 つの欄が全部「合格」になった SNS だけを、`NOAH_SNS_CONFIRMED` に足す。

書き方: 各欄は「未実施」「合格 YYYY-MM-DD」「不合格 YYYY-MM-DD」のどれかにする。「記録の場所」には、結果を書いた PR か作業記録の場所を書く。アカウント名・相手の名前・メールアドレス・受けた文は書かない（このリポジトリは公開）。

<!-- 記録の欄: 始まり -->

| 順 | SNS | 受ける | 1 回返す | 2 回来ても 1 回 | 止めた後は 0 回 | 記録の場所 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Slack | 未実施 | 未実施 | 未実施 | 未実施 | — |
| 2 | LINE | 未実施 | 未実施 | 未実施 | 未実施 | — |
| 3 | メール | 未実施 | 未実施 | 未実施 | 未実施 | — |
| 4 | Instagram | 未実施 | 未実施 | 未実施 | 未実施 | — |
| 5 | Threads | 未実施 | 未実施 | 未実施 | 未実施 | — |
| 6 | X | 未実施 | 未実施 | 未実施 | 未実施 | — |
| 7 | YouTube | 未実施 | 未実施 | 未実施 | 未実施 | — |

<!-- 記録の欄: 終わり -->

### 確かめる前にそろえる物

1. SNS の表が、確かめる環境の DB にある（`0076_noah_sns.sql` と `0079_noah_sns_provider_controls.sql`。受け取り箱も使うなら `0077_noah_inbox.sql`）。無い時は、`/noah/sns` の上に「準備中」と出る。
2. `NOAH_SNS_TOKEN_KEY` と、その SNS の鍵が入っている。鍵を入れるのは本人。
3. 時刻の合図（`/api/noah/automation/tick`）が動いている。Instagram と YouTube のコメントの読み取りは、この合図で動く。
4. つなぐアカウントとは別に、相手の役のアカウントを 2 つ用意する。自分が送った物には返さない作りなので、1 つのアカウントだけでは確かめられない。Slack では、アプリを入れた本人の文にも返さない。
5. Threads・X・YouTube は、`NOAH_THREADS_REVIEWED`・`NOAH_X_SNS_REVIEWED`・`NOAH_YOUTUBE_REVIEWED` が `1` になるまで、つなぐ事もできない。審査の前に試す時は、本番ではない環境でだけ `1` にするかどうかを、本人が決める。

### 全部の SNS に共通の手順

「決めた文」の形で確かめる。モデルが書く形は、AI の結び付けが無い環境では選べない。決めた文の自動の返事は、その環境でも動く。

| 項目 | 押す事・する事 | 見る事 |
| --- | --- | --- |
| 準備 | `/noah/sns` の「つなぐ」で、その SNS の札の「つなぐ」を押す。型を 1 つ選び、「きっかけ」でアカウントを選び、「同じ人へ、次に送るまで（時間）」を 1 にする。「下書きを保存する」→ 中身を読む →「このルールで自動に送る」を 1 回押す | 札が「つながっている」、ルールが「動いている」になる |
| 受ける | 相手 A から、ルールの言葉に合う文を 1 通送る | 画面を読み直すと、「記録」に 1 行増える。相手の文の本文は出ない |
| 1 回返す | 何も押さずに待つ | 相手 A に、決めた文が 1 通だけ届く。記録は「送った」。1 通ごとの確認の画面は出ない |
| 2 回来ても 1 回 | SNS ごとの手順（下）で、同じ知らせがもう一度届く形を作る | 相手 A に届いた返事は 1 通のまま。記録の行も 1 つのまま |
| 止めた後は 0 回 | ルールの「止める」を押し、相手 B から送る。次に「また動かす」→「全部を止める」を押し、相手 B からもう一度送る | 相手 B への返事が 0 通。記録は、1 つ目が「当たるルールなし」、2 つ目が「飛ばした · 送信を止めていた」 |

止めた後の確かめに、相手 A を使わない。同じ人への間隔で飛ばした物（記録に「同じ人への間隔」と出る）と、止めたので飛ばした物を、区別できなくなるため。終わったら、「外す」を押して、確かめに使ったアカウントを切る。外したアカウントをつなぎ直すと、送信は動く状態に戻る。ただし、外した時にルールは全部止まり、予約投稿は下書きに戻る。だから、ルールをもう一度動かすか、「予約する」をもう一度押すまで、何も出ない。外さずに「全部を止める」だけを押した時は、「全部をまた動かす」を押すまで止まったままになる。

### SNS ごとの手順

| SNS | 使う型と、相手がする事 | 同じ知らせが 2 回届く形の作り方 |
| --- | --- | --- |
| Slack | 「Slack の DM に戻る日を返す」。アプリを入れた本人とは別のメンバーが、アプリに DM を 1 通送る | Slack が 3 秒以内に受け取りの返事をもらえなかった時に送り直す。手では起こせない |
| LINE | 「LINE のよくある質問に返す」。別の LINE から、公式アカウントへ「営業時間は？」と送る | LINE の送り直しを待つ形なので、手では起こせない。返事は、受けてから 50 秒を過ぎると送らない |
| メール | 先に「Gmail の送信をつなぐ」で同意する。「メールに、まず受け取りの返事をする」。別のアドレスから、転送の条件に合うメールを 1 通送る | 同じ `Message-ID` のメールが 2 回届く形。普通の再送では番号が変わるので、手では起こせない |
| Instagram | 「よくある質問に返す」。別のアカウントが、投稿に「営業時間は？」とコメントする | 知らせと、5 分ごとの読み取りの両方で、同じコメントが来る。コメントの後、10 分待つ。審査の前で知らせが届かない間は、この形にならない |
| Threads | 型の一覧には無いので、「やりたい事を一言で」に「Threads で営業時間を聞かれたら返して」と打ち、「型を探す」→「下書きを開く」を押す。別のアカウントが、自分の投稿へ「営業時間は？」と返信する | Meta の送り直しを待つ形なので、手では起こせない |
| X | 「「詳しく」と返信した人にリンクを返す」。別のアカウントが、自分の投稿へ「詳しく」と返信する | 自分の投稿への返信に自分への @ が入ると、返信とメンションの 2 つの知らせが来る。普通の返信で起きる見込み（本物では未確認） |
| YouTube | 「動画のコメントの質問に返す」。別のチャンネルが、動画に「教えて」とコメントする。返事まで 15 分ほどかかる | 15 分ごとの読み取りを、2 回分（30 分）待つ |

手では起こせない SNS は、相手の会社が送り直した記録が取れるまで「未実施」のままにする。下の機械の試験の合格を、この表の「合格」に書き換えない。

### 機械の試験で見ている事

`tests/noah-sns-engine.test.mjs` は、7 つの SNS の本物のつなぎ役を本体に入れ、偽の通信で次を確かめる。同じ知らせが 2 回来ても返事は 1 回。次の人にも確認なしで返す。ルールを止めた後・全部を止めた後・外した後は 0 回。守りに外れた文は 0 件。`tests/noah-sns-api.test.mjs` は、AI の結び付けが無い時に「モデルが書く」形を断り、「決めた文」は保存できる事を確かめる。これは、SNS の会社の実際の動きを確かめた物ではない。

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

## 申請の束

会社ごとに、申請に要る 5 つの項目をそろえた。中身は、今のコードが実際にする事だけから書いた。申請を出すのは本人である。

外の会社の今の公式の文書は、まだ確かめていない。権限の名前・審査の要る範囲・録画の決まりは変わる事があるので、各項目の「公式の文書で確かめた日」が未実施の間は、そのまま提出しない。

### 状態の表

本人が出した記録（受付の画面・会社からの返事）がある時だけ、「申請した日」「通った日」を YYYY-MM-DD で書き、「記録の場所」を付ける。記録が無い時は「未申請」のままにする。コードができた事、鍵が入った事、`*_REVIEWED` を `1` にした事は、記録にならない。

<!-- 記録の欄: 始まり -->

| 会社 | 対象 | 申請した日 | 通った日 | 記録の場所 |
| --- | --- | --- | --- | --- |
| Meta | Instagram | 未申請 | 未申請 | — |
| Meta | Threads | 未申請 | 未申請 | — |
| X | X | 未申請 | 未申請 | — |
| Google | YouTube | 未申請 | 未申請 | — |
| Google | Gmail（送信だけ） | 未申請 | 未申請 | — |
| LINE | LINE | 未申請 | 未申請 | — |
| Slack | Slack | 未申請 | 未申請 | — |
| TikTok | TikTok | 未申請 | 未申請 | — |

<!-- 記録の欄: 終わり -->

### 提出の前に足りない物

- 審査に出せる、SNS 用のプライバシーの頁の URL が無い。データの削除の URL も無い。新しい頁を足さず、今ある規約の頁の中に置くかどうかを、先に決める。
- Threads・X・YouTube は、`*_REVIEWED` が `1` になるまでつなげない。審査の前の録画は、このままでは撮れない。
- 記録を消す操作が無い（次の「データの消し方（共通）」）。

### プライバシーの説明（共通）

下は、審査の説明文とプライバシーの頁の元になる事実である。会社ごとの違いは、それぞれの束に書く。

| 物 | 置き方 | いつ消えるか |
| --- | --- | --- |
| アカウントの鍵（トークン） | `NOAH_SNS_TOKEN_KEY` から利用者ごとに作った鍵で、AES-GCM の暗号にして置く。画面と記録に出さない | 「外す」を押した時 |
| アカウントの番号・表示の名前・同意した権限 | そのまま置く | 自動では消えない。外した後も残る |
| 受けた出来事（相手の番号・名前・文・時刻など） | 処理の前だけ、暗号にして置く | 処理が終わった時。処理されなかった物は、24 時間を過ぎた後の時刻の合図で消える |
| 記録（種類・相手の番号・時刻・結果・送った文・会社が返した番号） | そのまま置く。受けた文は入らない。送った文に `{name}` を使うと、相手の名前が入る。メールでは、相手の番号が送り主のメールアドレスになる | 自動では消えない |
| ルール（条件と、決めた文） | そのまま置く | 本人がルールを消した時 |
| 受け取り箱に入れた物 | 「受け取り箱に入れる」のルールを動かした時だけ。共有された投稿の説明か、受けた文の先頭 120 字が、題として残る | 本人が受け取り箱で消した時 |
| 予約投稿の文 | `NOAH_SNS_POSTS` を開けた環境だけ（既定は閉） | 自動では消えない |

受けた文をモデルに渡すのは、「モデルが書く」形のルールの時だけである。渡す物は、文の先頭 500 字・相手の名前・出来事の種類で、渡す先は Cloudflare Workers AI。「決めた文」の形では渡さない。

### データの消し方（共通）

ある物:

- `/noah/sns` の札の「外す」。鍵を消し、そのアカウントのルールを全部止め、承認を消す。口は `POST /api/noah/sns/accounts` の `disconnect`。
- ルールの一覧の消すボタン。止めた後か下書きのルールを消す。口は `POST /api/noah/sns/rules/<id>` の `delete`。
- 受け取り箱の物を消す操作。

まだ無い物:

- 記録（送った文・相手の番号）を、本人が消す操作と、期限で消す仕組み。
- 外した後に残る、アカウントの番号と表示の名前を消す操作。
- 会社の側の許可を取り消す通信。「外す」は Noah の中の鍵を消すだけなので、会社の側の許可は、本人がその会社の設定の画面で取り消す。
- 会社から「この人のデータを消して」という知らせを受ける口。
- 消す依頼を受ける窓口の案内。

「全部のデータを消せる」とは、上の「まだ無い物」ができるまで書かない。

### 申請の束: Meta（Instagram・Threads）

#### 権限ごとの使い道

公式の文書で確かめた日: 未実施（確かめた日を書く欄）

| 権限 | 使い道 | 使う所 |
| --- | --- | --- |
| `instagram_business_basic` | つないだアカウントの番号と名前を読む。自分の投稿の新しい 5 件の番号を読む | `lib/noah-sns-instagram.ts` の `finishConnect`・`poll` |
| `instagram_business_manage_comments` | 自分の投稿へのコメントを受け、決めた条件に合う時に返す | 同じファイルの `parseWebhook`・`poll`・`send`（返事） |
| `instagram_business_manage_messages` | 届いた DM に返す。コメントした人に DM を送る | 同じファイルの `parseWebhook`・`send`（DM） |
| `threads_basic` | つないだアカウントの番号と名前を読む | `lib/noah-sns-threads.ts` の `finishConnect` |
| `threads_content_publish` | 返信を公開する。予約投稿は準備中 | 同じファイルの `send`・`post` |
| `threads_read_replies` | 自分の投稿への返信を受ける | 同じファイルの `parseWebhook` |
| `threads_manage_replies` | 自分の投稿への返信に返す | 同じファイルの `send` |
| `threads_manage_mentions` | 自分への @ を受けて返す | 同じファイルの `parseWebhook`・`send` |

Instagram の @ は受けない。Instagram への投稿の権限は求めない。

#### 録画の台本

公式の文書で確かめた日: 未実施（確かめた日を書く欄）

Instagram:

1. `/noah/sns` を開き、Instagram の札と「公式の口だけでつなぎます」の説明を見せる。
2. 「つなぐ」を押し、Instagram の同意の画面で、求める 3 つの権限を見せて許可する。
3. 戻った画面で「つながっている」を見せる。
4. 型「よくある質問に返す」を押し、言葉と返事の文を見せる。「試す」で、何も送らずに結果を見せる。
5. 「下書きを保存する」→ 中身の一覧 →「このルールで自動に送る」を 1 回押す。「1 通ごとの確認はありません」の文も映す。
6. 別の試し用アカウントから、投稿にコメントする。返事が 1 つ付く所を映す（`manage_comments`）。
7. 型「コメントの言葉に、リンクを DM で送る」で、コメントした人に DM が届く所を映す。型「DM に、まず受け取りの返事をする」で、届いた DM への返事を映す（`manage_messages`）。
8. 「記録」に、受けた文が出ない事を見せる。「全部を止める」と「外す」を押して終わる。

Threads: 同じ順で、2 の同意の画面では 5 つの権限を見せ、6 では自分の投稿への返信と、自分への @ の 2 つを分けて映す。4 の型は、「やりたい事を一言で」に「Threads で営業時間を聞かれたら返して」と打って開く。@ に返す所は、その下書きの「何が来た時」で「@ で呼ばれた」を選んで見せる。

#### プライバシーの説明

公式の文書で確かめた日: 未実施（確かめた日を書く欄）

共通の説明に加えて、次を書く。Instagram からは、コメントと DM の文・相手の番号と名前・投稿の番号を受ける。DM で共有された投稿は、種類・番号・説明だけを受け、画像や動画の場所は取り込まない。Threads からは、返信と @ の文・相手の名前・投稿の番号を受ける。

#### データの消し方

公式の文書で確かめた日: 未実施（確かめた日を書く欄）

共通の「外す」とルールを消す操作がある。Meta からの削除の依頼を受ける口と、許可の取り消しの知らせを受ける口は、まだ無い。上の手順 2 で入れるデータ削除の URL も、まだ無い。

#### 試し用の手順

公式の文書で確かめた日: 未実施（確かめた日を書く欄）

1. 本人が入れる欄: 試し用の Noah のアカウント（　　）、試し用の Instagram のプロアカウント（　　）、相手の役のアカウント（　　）。合言葉は、この文書に書かず、会社の審査の欄にだけ入れる。
2. 試し用の Noah のアカウントでサインインし、`/noah/sns` を開く。
3. 録画の台本の 2〜8 を、同じ順で行う。
4. 返事が来ない時に見る所: 「記録」の理由、ルールが「動いている」か、同じ相手へ 24 時間以内に送っていないか（はじめの値）。

### 申請の束: X

#### 権限ごとの使い道

公式の文書で確かめた日: 未実施（確かめた日を書く欄）

| 権限 | 使い道 | 使う所 |
| --- | --- | --- |
| `tweet.read` | 自分の投稿への返信と、自分への @ を受ける | `lib/noah-sns-x.ts` の `parseXActivity`・`afterConnect` |
| `tweet.write` | 返事を 1 つ返す。予約投稿は準備中 | 同じファイルの `send`・`post` |
| `users.read` | つないだアカウントの番号と名前を読む | 同じファイルの `xFinishConnect` |
| `dm.read` | 自分に届いた DM を受ける | 同じファイルの `parseXActivity` |
| `dm.write` | 届いた DM に返す | 同じファイルの `send` |
| `offline.access` | つなぎ直さずに、鍵を更新する | 同じファイルの `refreshXGrant` |

言葉で探しただけの相手へは返さない。返すのは、自分の投稿への返信・自分への @・自分に届いた DM だけで、返信と @ には言葉の条件が必ず要る。1 回のやり取りに返事は 1 つ。

#### 録画の台本

公式の文書で確かめた日: 未実施（確かめた日を書く欄）

1. `/noah/sns` の X の札で「つなぐ」を押し、X の同意の画面で 6 つの権限を見せて許可する。
2. 型「「詳しく」と返信した人にリンクを返す」を押す。言葉の条件と、返事の最後に付く「止める時は「停止」と返信してください。」を見せる。
3. 「試す」→「下書きを保存する」→「このルールで自動に送る」。
4. 投稿に「詳しくと返信するとリンクを送ります」と書いてある事を見せる。
5. 別の試し用アカウントから「詳しく」と返信し、返事が 1 つだけ付く所を映す。
6. 同じ相手が「停止」と返信した後、もう返事が来ない所を映す。
7. DM に返すルールでも、届いた DM に 1 つ返す所を映す。
8. 「全部を止める」と「外す」を押して終わる。

#### プライバシーの説明

公式の文書で確かめた日: 未実施（確かめた日を書く欄）

共通の説明に加えて、次を書く。X からは、返信・@・暗号でない DM の文・相手の番号・投稿の番号・時刻を受ける。暗号にされた XChat は受けない。「停止」と送った相手は、番号をそのまま残さず、鍵つきの計算で作った印だけを置く。この印に期限は無い。1 日の送信の数も数える。

#### データの消し方

公式の文書で確かめた日: 未実施（確かめた日を書く欄）

共通の「外す」とルールを消す操作がある。X の側の購読（返信・@・DM の知らせ）を取り消す通信は、まだ無い。外した後は、本人が X のコンソールで購読を確認する。「停止」の印を消す操作も、まだ無い。

#### 試し用の手順

公式の文書で確かめた日: 未実施（確かめた日を書く欄）

1. 本人が入れる欄: 試し用の Noah のアカウント（　　）、試し用の X のアカウント（　　）、相手の役のアカウント（　　）。合言葉は、この文書に書かない。
2. 録画の台本の 1〜8 を、同じ順で行う。
3. 送信には、本人 1 日 20 件・全体 1 日 500 件の上限がある。料金がかかるので、回数を決めてから試す。
4. AI が文を書く形は、`NOAH_X_SNS_AI_APPROVED` が無い環境では選べない。審査では「決めた文」で見せる。

### 申請の束: Google（YouTube・Gmail）

#### 権限ごとの使い道

公式の文書で確かめた日: 未実施（確かめた日を書く欄）

| 権限 | 使い道 | 使う所 |
| --- | --- | --- |
| `https://www.googleapis.com/auth/youtube.force-ssl` | つないだチャンネルの番号と名前を読む。自分の動画のコメントを 15 分ごとに読み、決めた条件に合う時に返す | `lib/noah-sns-youtube.ts` の `finishConnect`・`poll`・`send` |
| `https://www.googleapis.com/auth/gmail.send` | 転送されたメールへの返事を、本人の Gmail から送る | `lib/noah-sns-mail.ts` の `send` |

YouTube と Gmail は、別の同意の画面で取る。Gmail を読む権限は求めない。読む権限が付いて返ってきた時は、つなぐのを断る。動画の投稿・変更・削除の操作は、コードに無い。

#### 録画の台本

公式の文書で確かめた日: 未実施（確かめた日を書く欄）

YouTube:

1. `/noah/sns` の YouTube の札で「つなぐ」を押し、Google の同意の画面で権限を見せて許可する。
2. 型「動画のコメントの質問に返す」を押し、「試す」→「下書きを保存する」→「このルールで自動に送る」。
3. 別のチャンネルから、動画に「教えて」とコメントする。15 分ほど後に、返事が 1 つ付く所を映す（待つ間は切ってよいが、切った事を字で出す）。
4. 「全部を止める」と「外す」を押して終わる。

Gmail:

1. `/noah/sns` のメールの札で「つなぐ」を押し、返信元のアドレスを入れて「受け取り先を作る」を押す。
2. Gmail の転送の設定で、選んだ条件のメールだけを受け取り先へ送る所を映す。受け取り先の住所は隠す。
3. 「Gmail の送信をつなぐ」を押し、同意の画面で、送信だけの権限を見せて許可する。
4. 型「メールに、まず受け取りの返事をする」を押し、保存して「このルールで自動に送る」を押す。
5. 別のアドレスからメールを送り、同じやり取りの中に返事が 1 通届く所を映す。
6. 「外す」を押して終わる。

#### プライバシーの説明

公式の文書で確かめた日: 未実施（確かめた日を書く欄）

共通の説明に加えて、次を書く。YouTube からは、自分の動画のコメントの文・書いた人のチャンネルの番号と名前・動画の番号・時刻を受ける。Gmail の受信箱は読まない。メールは、本人が転送した物だけを Cloudflare の受け口で受ける。件名と本文の先頭 2,000 字だけを処理に使い、添付は保存しない。返信元のアドレスは、鍵と一緒に暗号にして置く。記録には、送り主のメールアドレスが残る。Google から得たデータを、広告に使う処理と、モデルを育てる処理は、SNS のコードに無い。

#### データの消し方

公式の文書で確かめた日: 未実施（確かめた日を書く欄）

共通の「外す」とルールを消す操作がある。メールを外すと、受け取り先の住所はすぐに無効になる。Google の側の許可を取り消す通信は、まだ無い。本人が Google アカウントの設定で取り消す。Gmail の転送の設定も、本人が消す。

#### 試し用の手順

公式の文書で確かめた日: 未実施（確かめた日を書く欄）

1. 本人が入れる欄: 試し用の Noah のアカウント（　　）、試し用の YouTube のチャンネルと動画（　　）、試し用の Gmail（　　）、相手の役のアカウント（　　）。合言葉は、この文書に書かない。
2. YouTube は台本の 1〜4、Gmail は台本の 1〜6 を行う。
3. YouTube の返事は、1 チャンネル 1 日 10 件まで。コメントから 24 時間を過ぎると返さない。
4. メールの返事が来ない時は、「記録」の理由を見る。送り主を確かめられないメール（DMARC が合格でない）・一斉のメール・自動のメールには返さない。

### 申請の束: LINE

#### 権限ごとの使い道

公式の文書で確かめた日: 未実施（確かめた日を書く欄）

LINE には、同意の画面で選ぶ権限が無い。利用者が、自分の公式アカウントの 2 つの鍵を入れる。

| 鍵 | 使い道 | 使う所 |
| --- | --- | --- |
| チャネルの秘密 | 届いた知らせが LINE からの物かを確かめる | `lib/noah-sns-line.ts` の `verifySignature` |
| チャネルアクセストークン | つなぐ時にボットの情報を 1 回読む。届いたメッセージに返す | 同じファイルの `manualConnect`・`send` |

返事は、届いたメッセージへの返信だけを使う。こちらから先に送る口は呼ばない。この使い方で、LINE に申請が要るかどうかは、まだ確かめていない。

#### 録画の台本

公式の文書で確かめた日: 未実施（確かめた日を書く欄）

申請に録画が要るかは、まだ確かめていない。要る時は、次の順で撮る。

1. `/noah/sns` の LINE の札で「つなぐ」を押す。「チャネルの秘密」「チャネルアクセストークン」の欄を見せる。値は映さない。
2. 「つながったか確かめる」を押し、「つながっている」を見せる。
3. 型「LINE のよくある質問に返す」を押し、保存して「このルールで自動に送る」を押す。
4. 別の LINE から「営業時間は？」と送り、返事が 1 通届く所を映す。
5. 「全部を止める」と「外す」を押して終わる。

#### プライバシーの説明

公式の文書で確かめた日: 未実施（確かめた日を書く欄）

共通の説明に加えて、次を書く。LINE からは、文字のメッセージ・相手の番号・時刻と、返信に 1 回だけ使える札を受ける。返信の札は、処理の前の暗号の中だけに置く。画像・スタンプ・音声は受けない。2 つの鍵は、アカウントの鍵として暗号にして置く。

#### データの消し方

公式の文書で確かめた日: 未実施（確かめた日を書く欄）

共通の「外す」とルールを消す操作がある。外すと、Noah の中の 2 つの鍵が消える。LINE の側の鍵の取り消しと、Webhook の住所を消す操作は、本人が LINE Developers で行う。

#### 試し用の手順

公式の文書で確かめた日: 未実施（確かめた日を書く欄）

1. 本人が入れる欄: 試し用の Noah のアカウント（　　）、試し用の公式アカウント（　　）、相手の役の LINE（　　）。鍵は、この文書に書かない。
2. LINE Developers の Webhook の住所と、応答メッセージをオフにした事を、上の「LINE」の手順 4・5 で確かめる。
3. 録画の台本の 1〜5 を行う。
4. 返事は、受けてから 50 秒を過ぎると送らない。その時の記録は「返せる時間の外」になる。

### 申請の束: Slack

#### 権限ごとの使い道

公式の文書で確かめた日: 未実施（確かめた日を書く欄）

| 権限 | 使い道 | 使う所 |
| --- | --- | --- |
| `chat:write` | 届いた文と同じスレッドに、アプリの名前で返す | `lib/noah-sns-slack.ts` の `send` |
| `app_mentions:read` | アプリが @ で呼ばれた時に受ける | 同じファイルの `parseWebhook` |
| `im:history` | アプリへの DM を受ける | 同じファイルの `parseWebhook` |
| `channels:history` | 本人が選んだ公開のチャンネルの文を受ける | 同じファイルの `parseWebhook` と、ルールの「決めた投稿だけ」 |
| `groups:history` | 本人が選んだ非公開のチャンネルの文を受ける | 同じ |

チャンネルの文に返すルールは、チャンネルの番号を選ばないと作れない。過去の文を読みに行く通信は無い。アプリに入れる Redirect URL は `https://avoado.si/api/noah/sns/slack/callback`、環境の名前は `NOAH_SLACK_CLIENT_ID`・`NOAH_SLACK_CLIENT_SECRET`・`NOAH_SLACK_SIGNING_SECRET`。

ほかのワークスペースへ配る時に、審査が要るかどうかは、まだ確かめていない。

#### 録画の台本

公式の文書で確かめた日: 未実施（確かめた日を書く欄）

1. `/noah/sns` の Slack の札で「つなぐ」を押し、Slack の同意の画面で 5 つの権限を見せて許可する。
2. 型「Slack の DM に戻る日を返す」を押す。文を、自分の戻る日に直す。
3. 「試す」→「下書きを保存する」→「このルールで自動に送る」。
4. アプリを入れた人とは別のメンバーから、アプリに DM を送る。同じスレッドに、アプリの名前で返事が 1 つ付く所を映す。
5. 選んだチャンネルのルールと、@ のルールを、1 つずつ別に動かして映す。2 つを同時に動かしても、同じ文への返事は 1 通だけになる。どちらのルールが返したかを見分けられるように、別に動かす。
6. 「全部を止める」と「外す」を押して終わる。

#### プライバシーの説明

公式の文書で確かめた日: 未実施（確かめた日を書く欄）

共通の説明に加えて、次を書く。Slack からは、DM・@・アプリが入っているチャンネルの文・送った人の番号と名前・チャンネルの番号・時刻を受ける。選んでいないチャンネルの文も、アプリに届いた時は暗号にして置き、ルールに当たらない事を確かめた後に消す。送った人の番号と時刻は、記録に残る。ワークスペースの番号と名前、ボットの番号も置く。ファイルの中身は読まない。

#### データの消し方

公式の文書で確かめた日: 未実施（確かめた日を書く欄）

共通の「外す」とルールを消す操作がある。Slack の側のアプリは、外しても残る。本人か管理者が、Slack の管理画面でアプリを取り除く。アプリが取り除かれた知らせを受ける処理は、まだ無い。

#### 試し用の手順

公式の文書で確かめた日: 未実施（確かめた日を書く欄）

1. 本人が入れる欄: 試し用の Noah のアカウント（　　）、試し用のワークスペース（　　）、アプリを入れる人（　　）、相手の役のメンバー（　　）。合言葉は、この文書に書かない。
2. 管理者の許可が要るワークスペースでは、先に許可を取る。
3. 録画の台本の 1〜6 を行う。
4. 返事が来ない時に見る所: アプリを入れた本人が送っていないか、アプリがそのチャンネルに入っているか、「記録」の理由。

### 申請の束: TikTok

#### 権限ごとの使い道

公式の文書で確かめた日: 未実施（確かめた日を書く欄）

求める権限は、まだ無い。`lib/noah-sns-tiktok.ts` は、受ける事も返す事もできない「準備中」の形で、TikTok への通信を 1 つも持たない。使える口・権限の名前・日本のアカウントが対象かどうかが分かった後に、この項目を書き直す。

#### 録画の台本

公式の文書で確かめた日: 未実施（確かめた日を書く欄）

返事が動く画面は、まだ無い。`/noah/sns` の TikTok の札は「準備中」である。動く物ができる前に、できるように見える録画を作らない。

#### プライバシーの説明

公式の文書で確かめた日: 未実施（確かめた日を書く欄）

今は、TikTok から何も受け取らず、何も保存しない。つなぐ口も知らせの口も 503 を返す。実装した時に、受ける物・置く物・消える時を、共通の表と同じ形で書く。

#### データの消し方

公式の文書で確かめた日: 未実施（確かめた日を書く欄）

TikTok から得たデータが無いので、消す物も無い。実装した時は、共通の「外す」が TikTok でも動く事と、TikTok の側の許可の取り消し方を書く。

#### 試し用の手順

公式の文書で確かめた日: 未実施（確かめた日を書く欄）

審査の人が試せる物は、まだ無い。本人が先に確かめる欄: 事業アカウントの用意（　　）、運用する国（　　）、使いたい口の利用の可否を会社に確かめた日（　　）。
