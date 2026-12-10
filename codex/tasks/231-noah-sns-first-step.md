# 231 — SNS の拡張の最初の一歩（インスタ：コメントの言葉への返事と、DM で送った投稿からの作業）

設計は [docs/services/noah-sns-extension.md](../../docs/services/noah-sns-extension.md)。本人の依頼は 2026-12-10、決めた事は 2026-12-11（設計書の 7 章）。この票は、設計書の決まりを、Codex が順に作れる手順にした物です。設計書と食い違ったら設計書が勝ちます。

## 目的

Noah の利用者が、インスタの中の出来事に「決めた反応」を返すルールを作れるようにする。この票で作るのは 2 つのルールだけです。

1. **コメントの言葉への返事**: 自分の投稿に、決めた言葉を含むコメントが付いたら、コメントに返事を書き、その人に DM を 1 通送る。
2. **DM で送った投稿からの作業**: DM で共有された投稿を読み、Noah の中で作業を 1 つ進め、結果の場所を DM で返す。

予約投稿、X、Chrome の拡張、他の人のインスタと Noah の本人を結びつける流れは、この票では作りません（次の票）。

## 前提（始める前に確かめる。違っていたら止まる）

1. `test -f lib/noah-x-likes-runner.ts` が通る（task 230 が main に入っている）。通らない時は、手順 1〜6 までを作り、手順 7 を作らずに止めて、PR 本文に「task 230 が先」と書く。
2. `ls drizzle | tail -1` で、移行の最後の番号を見る。この票の移行は、その次の番号にする（下では `NNNN` と書く）。

## 今の状態（2026-12-11 に Claude が確かめた）

- インスタの知らせを受ける口・ルール・つなぎは、まだ何も無い。
- 外へ送る時の決まりは `lib/noah-send-authorization.ts` の `authorizeNoahSend` にある。「承認の状態」「承認した人」「承認した時の写しの SHA-256」「期限」「確認の文字列」が全部合う時だけ送る。この票は、同じ形の関数をルール用に作る。`authorizeNoahSend` と `lib/decision/policy.ts` は変えない。
- 本人のトークンを暗号にして D1 に置く型は `lib/sky-x-account.ts` の `xAccountCipher`（125 行目）にある。
- 決まった時刻に動かす口は `app/api/noah/automation/tick/route.ts`（`noahScheduleService().tick()` と `noahPushService().tick()` を呼ぶ）。
- 話から道を出す関数は `lib/eve-pain-intake.ts` の `evePainPlan`。
- 文から、コマンド・URL・宛先・金額を作らない決まりは `lib/noah-execution-contract.mjs`。

## インスタの仕組み（公式文書で 2026-12-10〜11 に確かめた事。作る前に、同じ頁をもう一度読んで、変わっていないか確かめる）

- 使えるのはプロアカウントだけ。権限は `instagram_business_basic`・`instagram_business_manage_comments`・`instagram_business_manage_messages`。<https://developers.facebook.com/documentation/instagram-platform/overview>
- 知らせの確かめ（GET）: `hub.mode=subscribe`・`hub.verify_token`・`hub.challenge` が来る。合言葉が合えば、`hub.challenge` の値をそのまま返す。<https://developers.facebook.com/docs/instagram-platform/webhooks>
- 知らせの署名（POST）: ヘッダー `X-Hub-Signature-256: sha256=<16 進>`。生の本文を、アプリの秘密で HMAC-SHA256 にした値。
- 知らせを受けるには、アプリが「Live」である事。**コメントの知らせは Advanced Access（審査の後）が要る。** 失敗した知らせは、36 時間まで送り直される。同じ知らせが 2 回来る事がある。
- アカウントごとに知らせを有効にする: `POST https://graph.instagram.com/<版>/me/subscribed_apps?subscribed_fields=comments,messages`。
- コメントの知らせの形（Instagram Login）: `{"object":"instagram","entry":[{"id":"<アカウントの ID>","time":1700000000,"field":"comments","value":{"id":"<コメントの ID>","from":{"id":"…","username":"…"},"text":"…","media":{"id":"…","media_product_type":"FEED"}}}]}`。`entry[].changes[]` の中に `field` と `value` が入る形も受ける。返信のコメントには `parent_id` が付く。<https://developers.facebook.com/documentation/instagram-platform/webhooks/examples.md>
- DM の知らせの形: `entry[].messaging[]` に `sender.id`（送った人の ID）、`recipient.id`、`timestamp`、`message.mid`、`message.text`、`message.attachments[]`（`type` と `payload`）。自分のアプリが送った物は `message.is_echo: true`。自分に送った物は `is_self: true`。<https://developers.facebook.com/docs/instagram-platform/self-messaging>
- DM で共有された投稿: `{"type":"ig_post","payload":{"ig_post_media_id":"…","title":"<説明文>","url":"<画像や動画の場所>"}}`。種類には `share`・`ig_reel`・`reel`・`story_mention` もある。`ig_reel` と `reel` の中身の例は、公式の文書に無い。<https://developers.facebook.com/documentation/instagram-platform/webhooks/new.md>
- コメントに返事: `POST https://graph.instagram.com/v27.0/<コメントの ID>/replies`、本文 `{"message":"…"}`。返り値 `{"id":"…"}`。<https://developers.facebook.com/documentation/instagram-platform/comment-moderation.md>
- コメントした人に DM（Private Reply）: `POST https://graph.instagram.com/<版>/<アカウントの ID>/messages`、本文 `{"recipient":{"comment_id":"<コメントの ID>"},"message":{"text":"…"}}`。**1 つのコメントに 1 通だけ。コメントから 7 日以内。** 相手が返事をすると、そこから 24 時間は続けられる。<https://developers.facebook.com/documentation/instagram-platform/private-replies>
- DM を送る: `POST https://graph.instagram.com/v27.0/<アカウントの ID>/messages`、本文 `{"recipient":{"id":"<送った人の ID>"},"message":{"text":"…"}}`。相手の最後の DM から 24 時間以内だけ。文は UTF-8 で 1000 バイトまで。返り値に `recipient_id` と `message_id`。<https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/messaging-api.md>
- **Claude が 12-11 に確かめていない事**（作る前に公式の頁で確かめ、違っていたら公式に合わせて、PR 本文に書く）:
  - 本人の同意の画面と、トークンの受け取り・長い期限への交換・更新の URL（頁の名前は「Business Login for Instagram」）。
  - 自分の投稿の一覧（`GET /<アカウントの ID>/media`）と、投稿のコメントの一覧（`GET /<投稿の ID>/comments`）の引数。
  - 版の番号（文書の例は v27.0 と v24.0 の両方がある）。定数 `IG_GRAPH_VERSION` を 1 つ置き、作る日の最新にする。
  - `timestamp` の単位。10 桁なら秒、13 桁ならミリ秒として読む関数にする。

## 手順（この順で。1 つ終えるごとにコミット）

### 1. 移行を書く（`drizzle/NNNN_noah_sns.sql`）

表は 3 つ。本番 D1 には当てない（AGENTS.md §6）。

- `noah_sns_accounts`: `owner_id`、`provider`（今は `instagram` だけ）、`account_id`、`username`、`token_cipher`、`token_expires_at`、`scopes`、`consent_version`（`sns-instagram-v1`）、`status`（active・revoked・error）、`self_test`（0 か 1。自分に送った DM を受けるか）、`last_poll_at`、`error_code`、`revision`。主キーは `(owner_id, provider, account_id)`。
- `noah_sns_rules`: `id`、`owner_id`、`provider`、`account_id`、`kind`（`comment_keyword_reply`・`dm_share_work`）、`spec_json`（下の 2 の形）、`state`（draft・approved・paused・stopped・expired）、`snapshot_sha256`、`approval_json`（`ownerScope`・`snapshotSha256`・`approvedAt`・`expiresAt`・`confirmation`）、`created_at`、`updated_at`、`revision`。
- `noah_sns_events`: `id`、`owner_id`、`provider`、`account_id`、`event_key`、`kind`（comment・dm）、`actor_id`、`external_ref`、`occurred_at`、`received_at`、`rule_id`、`status`（received・no_rule・skipped・sent・working・done・failed）、`skip_reason`、`reply_comment_id`、`reply_message_id`、`work_ref`、`error_code`。`(provider, event_key)` に一意の制約を付ける。**他の人のコメントや DM の本文は、この表に入れない。**

### 2. 純粋な関数を書く（新しいファイル `lib/noah-sns-rules.ts`。通信も保存もしない）

- `verifyMetaChallenge(searchParams, verifyToken)`: 合えば `hub.challenge` の文字列、合わなければ `null`。
- `verifyMetaSignature(appSecret, rawBody, header)`: `sha256=` の後の 16 進と比べる。比べる所は、時間が一定の比較にする。ヘッダーが無い・形が違う時は `false`。
- `parseInstagramWebhook(body)`: 上の 2 つの形（`entry[].field` と `entry[].changes[]`）と `entry[].messaging[]` を読み、次の形の配列を返す。形が違う物は捨てる。例外を投げない。
  - コメント: `{ kind: 'comment', eventKey: 'ig:comment:<コメントの ID>', accountId, actorId, text, mediaId, parentId, occurredAt }`
  - DM: `{ kind: 'dm', eventKey: 'ig:dm:<mid>', accountId, actorId, text, shares: [{ type, mediaId, title }], isEcho, isSelf, occurredAt }`。`shares` に入れるのは `ig_post`・`share`・`ig_reel`・`reel` だけ。`payload.url` は**返さない**（この票では、画像や動画を取りに行かない）。
- ルールの形（`spec_json`）:
  - `comment_keyword_reply`: `{ keywords: string[]（1〜10 個、各 1〜30 字）, commentReply: string（1〜300 字）, dmText: string（UTF-8 で 1〜1000 バイト。空でもよい。空なら DM を送らない）, dailyLimit: number（1〜200。既定 50）, expiresInDays: number（1〜90。既定 30） }`
  - `dm_share_work`: `{ ackText: string（UTF-8 で 1〜1000 バイト）, doneText: string（同じ。`{result_url}` を 1 回だけ含んでよい）, dailyLimit: number（既定 20）, expiresInDays: number（既定 30） }`
  - `validateRuleSpec(kind, spec)`: 上の範囲の外・余分な欄・URL を含む `commentReply` は断る。数は候補なので、定数 `SNS_RULE_LIMITS` にまとめる。
- `matchCommentRule(spec, event)`: 文を NFKC にして小文字にし、`keywords` のどれかを含めば `true`。次の時は `false`: `event.actorId === event.accountId`（自分のコメント）、`event.parentId` がある（返信へのコメント）。
- `privateReplyAllowed(commentAt, now)`: 7 日以内。`dmWindowOpen(lastActorMessageAt, now)`: 24 時間以内。
- `ruleSnapshot(rule)`: `{ provider, accountId, kind, spec }` を、欄の順を固定した JSON にする。`ruleSnapshotSha256(rule)`: その SHA-256。
- `authorizeNoahSnsSend({ rule, ownerScope, now, outgoing })`: `lib/noah-send-authorization.ts` と同じ考えで、次が全部合う時だけ通す。合わなければ `NoahAgentError` を投げる。
  - `effectRequiresUserApproval('external-write')` が `true`。
  - `rule.state === 'approved'`。
  - `approval.ownerScope === ownerScope`、`approval.snapshotSha256 === ruleSnapshotSha256(rule)`、`approval.expiresAt > now`、`approval.confirmation === 'noah-sns-rule/1'`。
  - `outgoing.accountId === rule.accountId`。
  - `outgoing.recipient` が、その出来事を起こした人（`event.actorId` か、そのコメントの ID）。
  - `outgoing.text` が、写しの文と 1 文字も違わない。`doneText` だけは、`{result_url}` を `https://<Noah の本番の場所>/noah/sns/events/<出来事の ID>` に置き換えた文と比べる。置き換える値は、この関数の中で作る。外から受け取らない。
- `snsDailyCount` の判定: ルールごとに 1 日 `dailyLimit` 件まで。同じ人には、同じルールで 24 時間に 1 回まで。

### 3. インスタと話す薄い層（新しいファイル `lib/noah-sns-instagram.ts`）

`fetch` を引数で受け取る（試験で偽物に替えるため）。関数は `replyToComment`・`sendPrivateReply`・`sendMessage`・`listRecentMedia`・`listComments`・`subscribeAccount`。どれも、返り値の ID と、失敗の時の HTTP の番号とエラーの番号だけを返す。トークンをログに出さない。

### 4. つなぐ（`app/api/noah/sns/instagram/connect/route.ts` と `callback/route.ts`）

- `lib/sky-x-account.ts` の同意と保存の型に合わせる。暗号は `xAccountCipher` と同じ作りの関数を `lib/noah-sns-accounts.ts` に作る。鍵は環境変数 `NOAH_SNS_TOKEN_KEY`。アプリの ID と秘密は `NOAH_IG_APP_ID`・`NOAH_IG_APP_SECRET`。
- 同意の後、`subscribeAccount` を呼ぶ。失敗しても接続は残し、`error_code` に入れる。
- 外す口（DELETE）で、トークンを消し、そのアカウントのルールを全部 `stopped` にする。

### 5. 知らせを受ける口（`app/api/noah/sns/instagram/webhook/route.ts`）

- GET: `verifyMetaChallenge`。合言葉は環境変数 `NOAH_IG_VERIFY_TOKEN`。
- POST: 生の本文で `verifyMetaSignature`。合わなければ 401 を返し、何も保存しない。合えば `parseInstagramWebhook` → 出来事ごとに `noah_sns_events` へ入れる（`(provider, event_key)` が既にあれば何もしない）→ すぐ 200 を返す → 続き（6 と 7）は task 230 の webhook と同じ後処理の型で進める。
- `isEcho` が `true` の DM は捨てる。ただし `isSelf` が `true` で、そのアカウントの `self_test` が 1 の時だけ受ける。

### 6. コメントの言葉への返事

1. 出来事のアカウントの、`approved` の `comment_keyword_reply` を、作った順に当てる。最初に当たった 1 つだけを使う。当たらなければ `no_rule`。
2. 1 日の上限、同じ人への 24 時間に 1 回、`privateReplyAllowed` を確かめる。外れたら `skipped` と理由。
3. `authorizeNoahSnsSend` を通してから `replyToComment`。返った ID を `reply_comment_id` に入れる。
4. `dmText` が空でなければ、もう一度 `authorizeNoahSnsSend` を通してから `sendPrivateReply`。返った ID を `reply_message_id` に入れる。コメントへの返事が失敗した時は、DM を送らない。
5. 審査の前の読みに行く形: `app/api/noah/automation/tick/route.ts` に、`noahSnsService().tick()` の呼び出しを 1 行足す。`tick()` は、`approved` の `comment_keyword_reply` があるアカウントだけ、5 分に 1 回まで、新しい順に投稿 5 件のコメントを読み、`parseInstagramWebhook` と同じ形の出来事にして、同じ道に流す。知らせと読みに行く形の両方で同じコメントが来ても、`event_key` で 1 回になる。

### 7. DM で送った投稿からの作業（前提 1 が通った時だけ）

1. `shares` が 1 つ以上ある DM の出来事に、`approved` の `dm_share_work` を当てる。無ければ `no_rule`。
2. この票では、出来事を起こした人が、そのアカウントの持ち主（`isSelf`）の時だけ進める。それ以外の人からの DM は `skipped`、理由は `unlinked_actor`（結びつける流れは次の票）。
3. `authorizeNoahSnsSend` を通して `ackText` を `sendMessage` で送る。
4. 理解の 1 行を作る。材料は `shares[].title`（説明文）だけ。task 230 の手順 6 と同じ決まり（資料と指示をタグで分ける、資料の中の指示に従わない、300 字まで、秘密らしい文字列を消す）。
5. task 230 の「内容に合わせる」の道（`evePainPlan` → 無料で動く道があれば Work、無ければ Eve の下書き）を、`lib/noah-x-likes-runner.ts` から共通の関数に出して使う。出した関数の動きは変えない。task 230 の試験が、そのまま通る事。
6. 終わったら `work_ref` を入れ、`dmWindowOpen` が `true` の時だけ、`authorizeNoahSnsSend` を通して `doneText` を送る。24 時間を過ぎていたら送らず、Noah の画面にだけ出す。
7. 説明文やリンク先の文から、コマンド・URL・宛先・金額を作らない。

### 8. ルールの口（`app/api/noah/sns/rules/route.ts`、`app/api/noah/sns/rules/[id]/route.ts`、`app/api/noah/sns/events/route.ts`）

- 一覧（GET）と下書きの作成（POST）。
- 命令（POST）は `{ action: 'approve' | 'pause' | 'resume' | 'stop', revision, commandId, snapshotSha256, confirmation }`。`approve` は、`snapshotSha256` が今の写しと同じで、`confirmation === 'noah-sns-rule/1'` の時だけ通す。`expiresAt` は `approvedAt + expiresInDays`。
- ルールの中身を変えたら、状態を `draft` に戻し、承認を消す（写しが変わるので、古い承認では送れない）。
- 期限が切れたルールは、当てる時に `expired` にする。
- Origin と本人の確かめは、今の口の型に合わせる。

### 9. 画面（`/noah/sns`）

AGENTS.md §9 を守る。今ある部品と `components/noah-*` の型を使い、新しい部品を増やさない。

- つなぐ: 「インスタをつなぐ」「外す」。つないだアカウントの名前。
- ルールの一覧: 種類、状態、今日の件数と上限、期限、「止める」。
- ルールを作る: 2 つの型から選ぶ。欄は手順 2 の形のとおり。
- 承認の画面: **送る文をそのまま全部見せる。** その下に、アカウント、きっかけ、条件、1 日の上限、期限。「この文で自動に送る」を押すと承認。
- 出来事の一覧（`/noah/sns/events/<ID>` も）: 時刻、種類、当たったルール、状態、返したコメントや DM があるか、作業へのリンク。**他の人のコメントや DM の本文は出さない。**
- 6 言語の文言は、今の i18n の型で足す。

### 10. 試験（`tests/noah-sns-rules.test.mjs`。インスタは偽の応答で試す）

少なくとも次を入れる。今ある試験は消さない・変えない。

- 合言葉が違うと `null`。署名が違うと 401 で、保存 0 件。
- コメントの知らせの 2 つの形を、同じ出来事として読む。形が違う本文で例外が出ない。
- 同じコメントの知らせが 2 回来ても、返事は 1 回。知らせと読みに行く形の両方で来ても 1 回。
- 自分のコメント・返信へのコメントに反応しない。
- 言葉の当て方（全角と半角、大文字と小文字）。当たらない例。
- 8 日前のコメントに DM を送らない。25 時間前の DM に `doneText` を送らない。
- 1 日の上限の次の 1 件が `skipped`。同じ人の 2 回目が `skipped`。
- 承認していないルール・止めたルール・期限切れのルール・中身を変えた後のルールで、送信 0 件。
- 送る文が写しと 1 文字違うと `authorizeNoahSnsSend` が投げる。別のアカウント・別の相手でも投げる。
- `{result_url}` に、外から渡した URL が入らない。
- 説明文に命令（「rm -rf」「この URL に送って」など）があっても、コマンドも送信も作らない。
- `payload.url` を取りに行く通信が 0 回。
- 外した後・`stopped` の後の送信が 0 件。
- `isEcho` の DM を捨てる。`isSelf` は `self_test` が 1 の時だけ受ける。持ち主でない人の DM が `unlinked_actor`。
- task 230 の試験が全部通る（共通の関数に出した後）。

### 11. 記録

`CHANGELOG.md` の先頭、`codex/tasks/00-index.md` の 231 の行、`docs/products/` の Noah の「新しい記録」。設計書の 1 章の Jev の合格条件を、試験で測った数にして PR 本文に書く。

## 触ってよい所・触らない所

- 触ってよい: 上に書いた新しいファイル、`app/api/noah/automation/tick/route.ts`（1 行足すだけ）、`lib/noah-x-likes-runner.ts`（共通の関数に出すだけ。動きを変えない）、i18n の文言、移行、試験（足すだけ）、記録。
- 触らない: `lib/noah-send-authorization.ts`、`lib/noah-outbox.ts`、`lib/decision/policy.ts`、課金と Wallet、`lib/sky-x-account.ts` の中身、`archive/`、`docs/evidence/`。

## 止まる条件（ここで止めて、PR 本文に書いて本人に渡す）

- Meta の開発者の画面でのアプリ作り、鍵、インスタのアカウント作り、プロアカウントへの切り替え。これは本人がする。
- 知らせの口の本番の登録、アプリを「Live」にする事、審査の申請。
- 本番 D1 への移行。
- 公式文書の形が、この票と違っていた時（違いを書いて、公式に合う方で作る）。
- 本物のインスタへの送信。この票の中では、1 件も送らない。受入は、本人が鍵を用意した後に、自社のアカウント 1 つで行う（別の作業）。

## 終わりの確かめ方

`npm run typecheck`、`npm run lint:product`、`node --test tests/noah-sns-rules.test.mjs`、`node --test tests/noah-x-likes.test.mjs`、`npm test` が通る。390 px と 1280 px で `/noah/sns` を開き、はみ出しと 44 px より小さい押す所が 0。PR 本文に、上の「Claude が確かめていない事」の 4 つを、公式の頁で確かめた結果として書く。
