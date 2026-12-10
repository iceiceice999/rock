# 236 — SNS の拡張のつなぎ役（X・Threads・YouTube・TikTok）

設計は [docs/services/noah-sns-extension.md](../../docs/services/noah-sns-extension.md) の 4 章。本体と、つなぎ役の型は [task 231](231-noah-sns-first-step.md)。**task 231 が main に入った後に始める。** 本人の決定は 2026-12-11 03:30（対象の SNS は「全部やっといて懇切丁寧にね」）。設計書と食い違ったら設計書が勝つ。

## 目的

外の会社の審査・鍵・お金が要る 4 つ（X・Threads・YouTube・TikTok）を、task 231 の型のつなぎ役として足す。鍵が無い環境では、札は「準備中」と出て、何を待っているかを出す。鍵が入れば、設定だけで動く所まで作る。

この票の中では、本物の SNS へ 1 件も送らない。全部を偽の応答で確かめる。

## 始める前に

1. `AGENTS.md`・`CLAUDE.md`・task 231 の「形」の節を読む。
2. 下の「公式の頁で確かめる事」を、作る日に読み直す（WebFetch）。「未確認」は必ず読み、結果を作業記録に書く。**公式の決まりが、この票の形を許さない時は、許される形だけを作る**（止まる条件）。
3. 新しい表は作らない。どうしても要る時は、移行の番号は `0076`。

## 公式の頁で確かめる事

### X

- 自動化の決まり（<https://help.x.com/en/rules-and-policies/x-automation>。2026-12-11 に Claude が読んだ）:
  - 自動の返信と @ は、相手が、連絡を「求めたか、その意思をはっきり示した」時だけ（"have requested or have clearly indicated an intent"）。
  - 「言葉の検索だけをもとに、自動の返信を送る事はできない」（"sending automated replies to posts based on keyword searches alone is not permitted"）。
  - 「1 回のやり取りに、自動の返信か @ は 1 つだけ」（"you only send one automated reply or mention per user interaction"）。
  - 自動の DM は、相手が求めたか意思を示した時だけ。止める方法を、はっきり簡単に示す（"provide a clear and easy way for such users to opt-out"）。
  - 自動の「いいね」はできない。
- 知らせの種類（X Activity API）: 返信 `post.reply.create`、@ `post.mention.create`、DM `dm.received`・`chat.received`。購読は 1,500 まで（self-serve）。<https://docs.x.com/x-api/activity/introduction.md>（2026-12-11 に Claude が読んだ）
- **未確認**: 知らせの口の確かめ（CRC の返し方）と署名のヘッダー。返信を書く口（`POST /2/tweets` の `reply.in_reply_to_tweet_id`）。DM を送る口。料金（従量）の今の単価。開発者の決まり（<https://docs.x.com/developer-terms/policy.md>）の、自動化と AI が書いた文についての節。

### Threads

- 知らせ: 返信（`replies`）、@（`mentions`）。届くには、審査（App Review）と Advanced Access と会社の確認が要る。<https://developers.facebook.com/documentation/threads/webhooks>（2026-12-11 に Claude が読んだ）
- 投稿の書き方: `POST https://graph.threads.net/v1.0/me/threads`（`media_type`・`text`）で入れ物を作り、`POST /<利用者の ID>/threads_publish`（`creation_id`）で出す。<https://developers.facebook.com/documentation/threads/reply-management>（2026-12-11 に Claude が読んだ）
- **未確認**: 返信として出す引数（Claude の記憶では `reply_to_id`）。要る権限の名前。返信の 1 日の上限。文の上限。知らせの署名（インスタと同じ `X-Hub-Signature-256` か）。

### YouTube

- 枠: 1 日 1 万単位。コメントの一覧（`commentThreads.list`）は 1 単位。コメントへの返信（`comments.insert`）は 50 単位。<https://developers.google.com/youtube/v3/determine_quota_cost>（2026-12-11 に Claude が読んだ）。だから、全部の利用者を合わせて、返信は 1 日に約 190 件まで。
- コメントの知らせは無い。読みに行く。
- **未確認**: 返信に要る権限（Claude の記憶では `youtube.force-ssl`）と、その権限の区分（Sensitive か）。チャンネルの全部の動画の新しいコメントを 1 回で読む引数（Claude の記憶では `allThreadsRelatedToChannelId`）。枠を増やす申請の手順。

### TikTok

- 2026-12-11 に Claude が読んだのは、TikTok の自動化を売る会社の記事だけである（<https://instantdm.com/blog/tiktok-comment-to-dm>）。その記事では、コメントした人への DM は公式の口が無く、コメントへの公開の返事は、承認されたパートナーだけ、とある。
- **未確認（全部）**: TikTok の開発者の公式の頁（<https://developers.tiktok.com/>）で、コメントを読む口・返す口・メッセージの口があるか、だれが使えるか、日本で使えるか。

## 手順（この順で。1 つ終えるごとにコミット）

### 1. 従量のつなぎ役のための、お金の確かめ（本体に足す）

task 231 の `authorizeNoahSnsSend` は、従量（`pricing: 'metered'`）のつなぎ役では 422 を投げる。ここに、Wallet の確かめを足す。

- 本体に `deps.budget.check({ ownerId, provider, action })` を足す。返すのは `{ ok: true }` か `{ ok: false, reason }`。`authorizeNoahSnsSend` に、引数 `budget`（この結果）を足す。従量のつなぎ役では、`budget.ok` が真の時だけ通す。`budget` が無い時は 422 のまま。無料のつなぎ役の動きは変えない。
- 試行の間は、運営が払う。枠は定数（候補）: X は、全体で 1 日 500 件、1 人 1 日 20 件。枠を超えたら `skipped`（`budget`）。新しい課金型は作らない。利用者からお金を取る形は、この票では作らない（止まる条件）。
- 今ある Wallet・予算の確かめ（地図で `node scripts/map.mjs wallet` から探す）に、同じ役目の関数があれば、それを使う。

### 2. X（`lib/noah-sns-x.ts`）

- つなぐのは、今ある X のアカウントの仕組み（`lib/sky-x-account.ts`）を使えるなら使う（中身は変えない。足りない権限がある時は、作業記録に書く）。環境変数が無ければ `ready` は `setup-required`。
- きっかけ: `reply`（自分の投稿への返信）、`mention`（@ で呼ばれた）、`dm`。する事: `reply`、`dm`。
- **X の決まりを、仕組みで守る**:
  - `reply`・`mention` のルールは、言葉（`keywords`）が 1 個以上ある物だけを承認できる（空の一覧＝全部に返す、は X では作れない）。
  - 対象は、自分の投稿への返信と、自分への @ だけ。X の中を言葉で探して返す形は、作らない。
  - 1 つの出来事に、返信は 1 つだけ（`reply+dm` は、X では選べない）。
  - 承認の画面に、「投稿の中に『◯◯ と返信すると、△△ を送ります』と書いてください（X の決まりで、相手が求めた時だけ、自動で返せます）」と出す。
  - `dm` は、相手から DM が来た時の返事だけ。初めの 1 通の最後に「止める時は『停止』と送ってください」を付ける。`停止`・`stop`・`unsubscribe` が来た相手は、そのアカウントの「送らない一覧」に入れ、もう送らない（一覧は、相手の ID のハッシュで持つ。task 231 の表に欄が要れば、移行 `0076`）。
  - 「いいね」をする口は、作らない。
- 文の上限と字の数え方は、公式の値を表に入れる（Claude の記憶では、280 までで、全角の字は 2 と数える。公式の頁で確かめる）。

### 3. Threads（`lib/noah-sns-threads.ts`）

- 環境変数 `NOAH_THREADS_APP_ID`・`NOAH_THREADS_APP_SECRET`・`NOAH_THREADS_VERIFY_TOKEN`。無ければ `setup-required`。`NOAH_THREADS_REVIEWED` が `1` でなければ、札に「審査の前。知らせが届きません」と出す。
- きっかけ: `reply`、`mention`。する事: `reply`（入れ物を作る → 出す、の 2 回の呼び出し。1 回目が成功して 2 回目が失敗した時は、`failed` にして、もう一度は出さない）。
- 知らせの確かめと署名は、インスタと同じ形なら、`lib/noah-sns-instagram.ts` の関数を共通の所（`lib/noah-sns-meta.ts`）に出して使う。出した後、インスタの試験が通る事。

### 4. YouTube（`lib/noah-sns-youtube.ts`）

- つなぐのは Google の同意（task 235 のメールと同じアプリを使えるなら使う。権限は別に求める）。
- きっかけ: `comment`（`poll`。間隔は 15 分）。する事: `reply`。
- **枠を守る**: 全体の 1 日の単位の数え方を持つ（`noah_sns_accounts` とは別に、日ごとの 1 行。表が要れば移行 `0076`）。読むのに使う分を全体の 2 割まで、残りを返信に使う。1 つのアカウントは、1 日に返信 10 件まで（候補）。枠が尽きたら `skipped`（`quota`）で、次の日に持ち越さない。画面の札に「YouTube の決まりで、返せる数に上限があります（今は 1 日 10 件）」と出す。
- 読む時は、前に読んだ時刻より新しいコメントだけを出来事にする。自分のコメントは捨てる。

### 5. TikTok（`lib/noah-sns-tiktok.ts`）

- まず、公式の頁で確かめる。結果で分ける。
  - 公式の口が、審査を通ったアプリに開いている時: 他の 3 つと同じ形で作る。
  - 承認されたパートナーだけ・日本で使えない・口が無い時: **つなぎ役は、札だけにする**（`ready` は、いつも `{ ok: false, reason: 'review-pending' }`。`capabilities` は空）。札を押すと、「TikTok は、公式の口が、承認された会社にだけ開いています。申請の後に使えます」と出す。確かめた結果を、設計書の 4 章の TikTok の行に書く（確かめた日と、読んだ頁）。
- どちらの時も、公式の口を通さずに画面を操作する形は、作らない。

### 6. 画面

task 231 の画面の、4 つの札を本物にする。X と YouTube の札・ルールを作る画面に、上の決まり（X: 言葉が要る・1 つだけ。YouTube: 1 日の上限）を、その欄のすぐ下に 1 行で出す。型に 2 つ足す。

- X: 「◯◯」と返信した人に、リンクを返す
- YouTube: コメントの質問に返す

文言は `lib/noah-i18n-sns.ts` に足す。

### 7. 試験（`tests/noah-sns-x.test.mjs`・`tests/noah-sns-threads.test.mjs`・`tests/noah-sns-youtube.test.mjs`・`tests/noah-sns-tiktok.test.mjs`）

- X: 言葉が空の `reply` のルールを承認できない。`reply+dm` を選べない。「停止」の後、その相手への送信 0 件。枠（全体・1 人）の次の 1 件が `skipped`。`budget` の結果が無い・偽の時に `authorizeNoahSnsSend` が投げる。「いいね」の口を呼ぶ通信が 0 回。字の数え方（公式の上限ちょうどの文が通り、1 字多い文が外れる）。
- Threads: 署名が違うと 401。入れ物だけ成功した時に、もう一度出さない。
- YouTube: 枠が尽きた後の送信 0 件。1 つのアカウントの 11 件目が `skipped`。前に読んだコメントを、もう一度出来事にしない。読む単位と返す単位の数え方が、公式の値と合う。
- TikTok: 札だけの時、つなぐ口・知らせの口が 503 を返し、保存 0 件。
- 4 つとも: task 231 の守りを通らない送信が 0 件。鍵が、ログ・返り値・画面に出ない。
- task 231・235 の試験が全部通る。

### 8. 本人向けの準備の手順書（`docs/noah/sns-setup.md` に節を足す。無ければ作る）

Meta（インスタと Threads）のアプリ作り・会社の確認・審査に出す説明文の下書き・録画の台本（どの画面を、どの順で映すか）。X の開発者の鍵とお金。Google（YouTube）の同意の画面と、枠の申請。TikTok の申請（確かめた結果による）。押す所の名前まで書く。

### 9. 画面を確かめる・記録

task 231 の手順 9・10 と同じ。`codex/tasks/00-index.md` の 236 の行。設計書の 4 章の「未確認」を、確かめた結果で直す（確かめた日と頁を書く）。

## 触ってよい所・触らない所

- 触ってよい: 上に書いた新しいファイル、`noahSnsAdapters()` の一覧、`lib/noah-sns-core.ts`（手順 1 の、お金の確かめを足すだけ）、`lib/noah-sns-server.ts`、`components/noah-sns.tsx` の札と型、`lib/noah-i18n-sns.ts`、試験（足すだけ）、設計書の 4 章、記録。
- 触らない: 守りを弱くする変更、`lib/noah-send-authorization.ts`、`lib/sky-x-account.ts` の中身、課金の型、`archive/`、`docs/evidence/`。

## 止まる条件（ここで止めて、作業記録に書いて本人に渡す）

- 開発者の鍵を作る事、お金を入れる事、審査・パートナーの申請、枠の申請。本人がする。
- 利用者からお金を取る形（従量の利用料を、利用者に払ってもらう）が要る時。
- 公式の決まりが、この票の形を許さない時（許される形だけを作り、違いを書く）。
- 本番 D1 への移行。本番への公開。本物の SNS への送信。

## 終わりの確かめ方

`npm run typecheck`、`npm run lint:product`、`node --experimental-strip-types --test tests/noah-sns-*.test.mjs`、`npm test` が通る。
