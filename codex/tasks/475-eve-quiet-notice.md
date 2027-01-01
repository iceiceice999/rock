# 475 — 勝手に気づく

本人が探さなくても、合う募集と、埋めた下書きを、締切の前に静かに 1 つ差し出す。

作成: 2027-01-01（Claude。2027-01-02 仕上げ）。実装する人: Codex。もとの言葉: 本人（2027-01-01「自分から検索しなきゃいけないんだったら今と変わんないじゃん」「UI、UXが全て」、同日 18:55 の指示）。状態: **未着手。コードは無い（証拠の段 0。設計した）。**

設計の正本: [勝手に気づく](../../docs/services/eve-quiet-notice-20270101.md)。1 枚: [eve-quiet-notice.md](../../docs/services/eve-quiet-notice.md)。入口: [穴の地図](../../docs/services/eve-design-gaps-20270101.md)の 5 番。下の「○ 章」は、設計書の章の番号である。

**設定は閉じたまま作る。開けるのは本人。** 例外は、集める係の変数 `EVE_CHANCES_ACTIVE` だけで、順 3 が main に入った後に、Codex が開けてよい。数字は全部「候補」で、変えるのは本人。

## 0. 何を作るか

本人が作った物・している事・したい事を、端末の中の台帳に覚える。公開されている募集を、出どころと確かめ日の付いた台帳にためる。2 つを端末の中で照らし、合う物が見つかった時だけ、埋めた下書きと一緒に、静かに 1 つ差し出す。

減らす手間は、[手間の通帳](../../docs/services/eve-effort-ledger-20270101.md)の「探す」と「伝える」である。

## 1. 先に読む物（この順）

1. 設計書の冒頭（もとの言葉、先にある決まり、10 項目）と、0 章（今の状態。main `fa2cf9b63`）と、1 章（3 つの深さ）。
2. 10 章（作る順と、決めた事、設定）。
3. 順ごとの章。順 1: 2.2・4.1（既読）・7 章。順 2: 3.1。順 3: 3.2〜3.4。順 4: 2 章・4.1。順 5: 4.2・4.3・2.3・7 章。順 6: 5 章。順 7: 6 章。
4. 9 章（試験 N1〜N44）、11 章（文の一覧と理由の符号）、12 章（やらない事と戻し方）。
5. [04 の画面構成（Support Studio）](../../docs/structure/04-eve-noa-amc-sky.md#eve-support-studio)。画面を作る前に [DESIGN.md](../../DESIGN.md) と [参照ライブラリ](../../design/references/README.md)。

**触らない物:** `lib/eve-support-api.ts`・`lib/eve-support-candidates.ts`・`app/api/noah/support/`・`tests/eve-support-ui.test.mjs` は、「エージェントを作る人への支援」の運営の画面で、Support Studio とは別の物である。

## 2. 先に要る物

- 順 1〜3 は、ほかの設計書を待たない。**急ぐ。** 今の Support Studio で光れる制度は 2 つだけで、2027-02-12 04:00（日本時間）の後は 0 になる。順 3 まで、その前に入れる。
- [穴の地図](../../docs/services/eve-design-gaps-20270101.md)の 5 章の順では、5 番全体は[作業票 473（保存した手順）](473-eve-saved-steps.md)の後に置く。急ぐのは順 1〜3 なので、先に出してよい。
- 順 4 の「保存した手順の名前を読む」は、473 が main に入っていれば動き、無ければ読まないだけである。
- 順 4 の「Telegram の相談を読む」は、[PR #626](https://github.com/iceiceice999/rock/pull/626)（本人の端末で処理する `/local`。main に入っている）の道を使う。

## 3. やる事（設計書の 10.1 の作る順と同じ番号）

**1 つずつ main に入れる。** どの順も、PR の前に `npm run typecheck`・`npm run lint:product`・`npm run noah:design:check`・`npm run map:check` を通し、最後に `npm run verify` を通す。下の「試験」は `node --experimental-strip-types --test <ファイル>` で動かす。表に無い試験のファイルは新しく作る（IndexedDB の代わりは、`tests/eve-support-activity.test.mjs` の作り物と同じ形）。

### 順 1. 今の Support Studio の直し

- **する事:** やめた事とほかの人の話で光らない。制度ごとの確かめ日と版を持つ（この時は、期限の条件をまだ有効にしない）。既読を組で覚える。見送りは 30 日。初めて光る前の 1 行。
- **変えるファイル:** 新しい `lib/eve-own-read.ts`（型と `OWN_LIMITS` も）・`lib/eve-notice-limits.ts`・`lib/eve-support-text.ts`。変える `lib/noah-i18n-engineering-eve.ts`（★ 許しの 1 行）、`lib/eve-support-activity.ts`（`chatActivity` と `textFor` の前に `liveActivityText` を通す）、`lib/eve-support.ts`（`SupportIdea` に `version` と `checkedOn`）、`components/eve-support-studio.tsx`（`Preferences` に `seen`・`hiddenAt`・`told`）、`components/noah-shell.tsx`、`components/noah-surface-context.ts`、`components/noah-engineering-eve.tsx`。
- **足す型と関数:** 型 `OwnField`・`OwnStage`・`OwnItem`・`OwnSource`・`OwnAnswer`・`OwnSeen`（2.1）と、定数 `OWN_LIMITS`（`{ items: 300, seen: 1000, sameName: 0.6 }`）は `lib/eve-own-read.ts` に置く。定数 `NOTICE_LIMITS`（`{ perDay: 1, urgentHours: 72, declinedDays: 30, leadHours: 72, jitterHours: 48, ringHours: 48, lateRingHours: 24 }`）は `lib/eve-notice-limits.ts` に置く。`liveActivityText(turns)`（ほかの人の話の文と、やめた文を落とす。やめた文と分野が同じか名前が重なる、前の文も落とす）。読み方は 2.2 の表（`ownSentences`・`readWho`・`readStage`）。読むのは本人の発言だけで、`compact` に通す前の `message.content` を渡す。`NoahSurfaceContext` の `supportTell` と `pauseSupport()`。
- **決まり:** 今の 11 件（`rule: 'cue'`）の既読の鍵は `cue:<source>:<id>`。今の `read` に入っている番号は、初めて動く時に「もう見た」にする。`hidden` に前からある物は、本人が戻すまで出さない。保存は `eve.support.v1.<本人の印>` に `seen`・`hiddenAt`・`told` を足す。見送りは 30 日（`lib/eve-notice-limits.ts` の `NOTICE_LIMITS.declinedDays`。順 7 の `lib/eve-notice.ts` はそれを読んで、そのまま外へ出す。2 か所に別の数を置かない）。版が変われば別の物。Support Studio の文は `lib/eve-support-text.ts` に `[日本語, 英語]` で置き、文は、その文を使う順で足す。
- **初めて光る前の 1 行（7 章。画面の文は 11.1 の ★ で、`lib/noah-i18n-engineering-eve.ts` に足す）:** 合う候補が初めてできた時、光らせる前に、「履歴と設定」の上に 1 回だけ出す。本人が何も押さなければ、次にその画面を開いた時から光る。出した事は `told: <時刻>`。
- **通す試験:** N2・N3（手がかりの側）、N8・N9（`cue` の鍵で）、N14（見送り）、N19（`readEveSupport` の側）、N21、N22、N37、N43（`tests/eve-own-read.test.mjs`・`tests/eve-support-seen.test.mjs`・`tests/eve-support-studio.test.mjs`）。
- **確かめの命令:** `node --experimental-strip-types --test tests/eve-own-read.test.mjs tests/eve-support*.test.mjs` と、上の 4 つと `npm run verify`。390px・1280px を確かめる。
- **終わりの条件:** 設定なしで効く。今ある 3 本（`tests/eve-support.test.mjs`・`tests/eve-support-actions.test.mjs`・`tests/eve-support-activity.test.mjs`）が、そのまま通る。

### 順 2. 機会の台帳の形へ、今の 11 件を移す（3.1）

- **変えるファイル:** 新しい `lib/eve-chance.ts`・`data/eve-chances/curated.json`・`data/eve-chances/README.md`。`lib/eve-support.ts`、`data/repo-areas.json`（`npm run map:sync`）。
- **足す型と関数:** 型 `Chance`・`ChanceNeed`・`ChanceAsk`・`ChanceFormField`・`ChanceCatalog`（3.1 のとおり）。`parseChances(value)`。`chanceState(chance, now, collectedOn)` → `closed`（締切の時刻以後）・`upcoming`（始まりの前）・`unverified`（`reviewed` が偽。または `collectedOn` が `null` でなく、いちばん新しい `checkedOn` から締切がある機会は 14 日、常設は 180 日を超えた）・`open`。上から順。
- **決まり:** 画面の文と当て方は変えない。`datedSupportCalls`（締切・始まり・時差・公式の名前・URL）と確かめ日だけを `curated.json` から読む形にする。行は `rule: 'cue'`、`version: 1`。`SUPPORT_CHECKED_ON` は残し、行に `checkedOn` が無い時だけ使う。担当は 11 件の公式のページを 1 回ずつ開き、条件の文を `quote` に写し、`checkedOn` をその日にする。開けない・条件が変わったページの行は `reviewed: false`。出どころの URL は `https:` で、利用者名・合い言葉・番地（port）が無い事だけを見る。出どころの間で金額や条件が食い違う時は入れない。`benefit` なのに下書きの欄がある行は断る（5.2）。
- **通す試験:** N7、N23、N24（`tests/eve-chance.test.mjs`。N23 は今ある 3 本）。
- **確かめの命令:** `node --experimental-strip-types --test tests/eve-chance.test.mjs tests/eve-support*.test.mjs` と、上の 4 つと `npm run verify`。
- **終わりの条件:** 画面に出る物が、11 件とも前と同じ（確かめ日だけ、行ごとになる）。

### 順 3. 集める係と、在庫の見張り（3.2〜3.4）

- **先に確かめる事（3.3）:** 通信できる所で、3.3 の `curl` の命令を動かす。返事が 200 で `result` が並びでない時は、説明のページの `jgrants-api.yaml` で名前を合わせる。利用の条件（出典の文・回数・二次利用）は `jgrants-api.yaml` の頭と利用規約で読み、読んだ文・URL・日を `data/eve-chances/README.md` の「読む先の表」に写す。**読めない間は、この API を使わない。** `curated.json` だけで進める。個人の可否が分からない募集は `for.individual: unknown` の案のままにする。
- **変えるファイル:** 新しい `scripts/eve-chance-collect.mjs`・`.github/workflows/eve-chances.yml`・`lib/eve-chance-api.ts`・`app/api/eve/chances/route.ts`。`.env.example`（`EVE_CHANCES`）。
- **足す関数と動き:** `createEveChanceApi({ open, bucket, key, now })`。`GET` は閉なら 404、開なら R2 の `eve/chances/catalog.json` を `parseChances` に通して返す（`Cache-Control: public, max-age=3600`。無い・壊れている時は 404）。`POST` は、署名が違えば 401、1 MiB を超えれば 413、形が違えば 400、前より古い `collectedOn` なら 409、R2 の 1 つのキーだけを書く。ほかは 405。閉の間も `POST` は受ける。**`GET` に、本人の事は 1 つも付けない**（クエリも本人の確認も無い）。
- **集める係（3.2 の 1〜7）:** 毎日（cron `23 20 * * *`）、Actions の変数 `EVE_CHANCES_ACTIVE` が `true` の時だけ動く。`closed` でない行の `source[].url` を 1 つずつ読む（同じ所へは 5 秒空ける・1 日 1 回・20 秒で諦める・2 MiB まで・名乗りは `rockstaros-chances/1` で人の名前や宛先を入れない）。`quote` がそのまま入っていれば `checkedOn` を今日に。無ければ「直す行」、読めなければ「読めなかった行」。**機械は、条件・金額・締切を書き換えない。** 国の一覧の新しい募集は「案」に入れる（検索の言葉は分野ごとに 1 つの `CHANCE_KEYWORDS`、1 日 11 回まで）。`collectionSignature(鍵, 時刻, 本文, '/api/eve/chances')`（鍵は今ある `NOAH_COLLECTION_KEY`）で署名して `POST`。光らせてよい行が 10 件（`CHANCE_LIMITS.stockFloor`）を切ったら、issue「機会の台帳: 直す行と、足りない分野」を書き直す。issue に書くのは公開の事実だけ。
- **担当の週 1 回の手順（3.2 の後半の 1〜7）:** README に写す。「直す行」を公式のページで確かめ、条件が変われば `version` を 1 進める。「案」は公式のページを開いて `needs` と `ask` に分け、`reviewed: true` にして PR にする。
- **通す試験:** N6、N16（issue の側）、N25、N26、N27（入口の側）（`tests/eve-chance.test.mjs`・`tests/eve-chance-collect.test.mjs`・`tests/eve-chance-api.test.mjs`）。
- **確かめの命令:** `node --experimental-strip-types --test tests/eve-chance*.test.mjs` と、上の 4 つと `npm run verify`。
- **終わりの条件:** `EVE_CHANCES` は閉じたまま入れる。main に入った後、Codex が `EVE_CHANCES_ACTIVE` を開けてよい（10.2 の決め 17。公開のページを読んで確かめ日を書くだけの、運用の見張りである）。開けた後、2 日続けて `collectedOn` が進む。**そこで初めて、古さの条件が効く。**

### 順 4. 本人の台帳（2 章）と照らし方（4.1）

- **変えるファイル:** 新しい `lib/eve-own-ledger.ts`・`lib/eve-chance-match.ts`。変える `components/eve-support-studio.tsx`（台帳に書く・照らす・`GET /api/eve/chances` を読む）、`lib/eve-support-text.ts`、`lib/eve-support.ts`（`category` に `'work'`）、`lib/eve-telegram-device-client.ts`（受け取った発言を渡す口 `onMessages`）、`components/eve-telegram-device.tsx`（その口を `ownLedger.read` につなぐ）、`tests/fixtures/noah/screen.mjs`（口の一覧に足す物がある時）。
- **足す型と関数:** 型と `OWN_LIMITS` は順 1 で作った物を使う。`lib/eve-own-read.ts` に `readOwnFound`・`mergeOwnItem`（`ownNameKey`・2 字ずつの重なり `OWN_LIMITS.sameName` 0.6）・`ownUsable`・表 `OWN_FIELD_RULES`。`eveOwnLedger(factory = indexedDB)`（`read`・`items`・`answer`・`answers`・`see`・`seen`・`drop`・`confirm`・`clear`。書けない時は投げずに `null` を返し、その回だけメモリで照らす）。`matchChances(items, answers, chances, now, collectedOn)`・型 `ChanceMatch`・`chanceIdea(match, locale, now)`・`seenKey`・表 `PLACE_REGION`。
- **決まり（4.1 の 1〜6）:** `ownUsable` でない行と `closed` を外す。`needs` を表のとおりに見る。合わない条件が 1 つでもあれば `no`。`lit` は、`state` が `open`・`fit` か残りの問いが 2 つ以下（`CHANCE_LIMITS.litAsks`）・`why` が 1 つ以上・`for.individual` が `no` でない、の全部の時。並べ方は締切が近い→本人の残りの手間が少ない→上限の額が大きい（通貨が違う時は額で並べない）→番号。`seen` と `hiddenAt` は、台帳ができた後の初めての 1 回に IndexedDB へ写し、読み直して数が合った時だけ `seenMoved: true`（localStorage は消さない）。DB は `eve-own-ledger-v1`（版 1。store は `items`・`answers`・`seen`・`folders`・`meta`。上限は `OWN_LIMITS.items` 300・`seen` 1,000）。Telegram は、この端末が受け取った `job.messages` の本人の発言だけを読む（`/cloud` は読まない）。相談の読み直しは `meta` の最後の `revision` から、変わった物だけ。
- **通す試験:** N1、N2・N3（台帳の側）、N4、N5、N9（台帳の行で）、N10（答えの側）、N18、N19（`ownLedger.read` の側）、N28、N29、N30、N42（`tests/eve-own-read.test.mjs`・`tests/eve-own-ledger.test.mjs`・`tests/eve-chance-match.test.mjs`・`tests/eve-support-seen.test.mjs`・`tests/eve-support-studio.test.mjs`）。
- **確かめの命令:** `node --experimental-strip-types --test tests/eve-own*.test.mjs tests/eve-chance*.test.mjs tests/eve-support*.test.mjs` と、上の 4 つと `npm run verify`。
- **終わりの条件:** `EVE_CHANCES` が閉の間は、今の 11 件だけ。

### 順 5. 1 つ下の層の根拠の文と、1 回に 1 点の問い（4.2）。読む物ごとの切り替え・フォルダを覚える・覚えた事を消す（2.3・7 章）

- **変えるファイル:** `components/eve-support-studio.tsx`・`components/eve-support-studio.module.css`・`components/eve-support-print.tsx`・`lib/eve-support-text.ts`（順 1 で作った物）。
- **足す物:** 並びは 04 の今の並びを変えない。`Offer` の部品に問いの 1 行と［下書きを見る］、`details` の中に根拠の文と［これは違う］。順 4 で足した `category` の `'work'` の時は、`eve-support-print.tsx` は絵を出さない（一覧の印は `Files`）。問いは `asks[0]` の 1 つだけ。`no` になったら、静かに下げて次の候補か「見つかっていません」。今ある［明日また見る］［見送る］［元に戻す］［締切をカレンダーへ］はそのまま。`showDirectoryPicker` があるブラウザでは取っ手を `folders` に覚え、`queryPermission({ mode: 'read' })` が `granted` なら黙って読み、`prompt` なら［もう一度読む］を 1 つ出す。設定に、読む物ごとの切り替え 4 つと、［覚えた事を全部消す］（消すのは `ownLedger.clear`。押した後に 1 回だけ「作品の記録 ○件と、答えた事 ○件を消します」）。［読むのをやめる］の後は、新しく読まず、光らせず、予約を取り消す。覚えた行は消すと言うまで残す。
- **文の置き場所:** Support Studio の文は `lib/eve-support-text.ts` に `[日本語, 英語]`。★の文は `lib/noah-i18n-engineering-eve.ts`（日本語がキー）。
- **境界（4.3）:** 行 0 件は「今は新しい提案はありません」。機会 0 件は 3.4 の 1 行。同じ候補に 2 行合う時はシート 1 枚。2 つのタブは `visibilitychange` で読み直し、先の答えを採る。通信が無い時は同梱の行と前に読めた物で照らし、R2 を読めない事は出さない。
- **通す試験:** N10（画面）、N16（画面）、N27（画面）、N31（`tests/eve-support-studio.test.mjs` と、ブラウザでの確かめ）。
- **確かめの命令:** `node --experimental-strip-types --test tests/eve-support-studio.test.mjs` と、上の 4 つと `npm run verify`。390px・1280px を確かめる。
- **終わりの条件:** 390 px と 1280 px で見本と見比べた。

### 順 6. 下書き（5 章）

- **変えるファイル:** 新しい `lib/eve-chance-draft.ts`。変える `components/eve-support-studio.tsx`・`lib/eve-support-text.ts`。押した事を[手間の通帳](../../docs/services/eve-effort-ledger-20270101.md)へ渡すのは、1 番の部品 `components/eve-effort.tsx` が main にある時だけ（無ければ、渡さない）。
- **足す型と関数:** `DraftField`（`id`・`label`・`hint`・`value`・`quote`・`over`）。`chanceDraft(chance, item, answers)`・`chanceDraftText(chance, fields, ja)`・`chanceDays(chance, now)`（書類をそろえる日は締切の 7 日前 `DRAFT_LIMITS.documentsDays`、書き終える日は 3 日前 `DRAFT_LIMITS.writeDays`。過ぎた日は「今日」。常設には出さない）・`chanceInquiry(chance, item)`（`{name}` だけを埋める）。
- **決まり:** `from` の欄の値を言葉のまま写し、根拠の文を付ける。`from` の無い欄と値の無い欄は `null`（「ここは、あなたが書く所です」と `hint`）。**推測の文を入れない。** 字数を超えた値は切らず、`over`。今の 11 件の文は変えない。`benefit` の候補は下書きを作らず、窓口とメモだけ。端末の中の Eve の「型に流し込む」は、最初の版に入れない。［ページを開く］は新しいタブで `apply.url` を開くだけ。下書きを送らず、URL に本人の事を入れない。
- **通す試験:** N17、N32、N33（`tests/eve-chance-draft.test.mjs`）。
- **確かめの命令:** `node --experimental-strip-types --test tests/eve-chance-draft.test.mjs` と、上の 4 つと `npm run verify`。390px・1280px を確かめる。
- **終わりの条件:** 下書きに、根拠の無い文が 0。

### 順 7. 知らせの共通の決まり（6 章）

- **変えるファイル:** 新しい `lib/eve-notice.ts`・`lib/eve-notice-store.ts`・`lib/eve-notice-api.ts`・`lib/eve-notice-server.ts`・`app/api/eve/notice/route.ts`・`components/eve-notice-setting.tsx`・migration `<次の番号>_eve_notices.sql`（`drizzle/` と `drizzle-main/` の両方）と一緒に直す物。`app/api/noah/automation/tick/route.ts`、`lib/eve-need-builder.ts`（渡す `notify` を包むだけ）、`lib/eve-telegram-server.ts`（`notify`）、`public/sw.js`、`components/noah-engineering-eve.tsx`、`lib/noah-i18n-engineering-eve.ts`、`components/eve-support-studio.tsx`（枠を通して光らせる、道の差し出しの 1 行、予約・取り消し・光った日の 3 つを送る）、`lib/eve-own-ledger.ts`（`meta` の `salt` と `ring`）、`lib/eve-support-text.ts`、`.env.example`（`EVE_NOTICE`）、`tests/fixtures/noah/screen.mjs`（口の一覧に足す物がある時）。
- **一緒に直す物:** `drizzle/meta/_journal.json` と `drizzle-main/meta/_journal.json`（`when` は今の最後の値より大きく）、`db/schema.ts`、`data/database-status.json`、`tests/database-status.test.mjs` と `tests/migration-union.test.mjs` の一覧（今ある行は変えない）。SQL は 6.3 の全文を、そのまま置く。
- **足す型と関数:** `lib/eve-notice.ts` は、順 1 の `lib/eve-notice-limits.ts` の `NOTICE_LIMITS` を読んで、そのまま外へ出す。`NoticeSource`・`NoticeItem`・`NoticePast`・`NoticeDecision`・`noticeBudget(now, past, items, timeZone)`・`noticeBooking(input, now, jitterHours)`。`createEveNoticeApi`（`GET`・`route`・`book`・`cancel`・`shown`。表は 6.3）。`eveNoticeGate(owner, source, requestId, notify)`。`eveNoticeTick()`（1 回に 50 件 `NOTICE_TICK_BATCH`）。`eveTelegramServer()` の `notify(owner, text)`（つながっていて、`EVE_TELEGRAM` がその人に開いている時だけ、`telegramBot(token).send` を 1 回呼ぶ）。本人確認は `requestUser`、守りは今ある `/api/noah/push` と同じ（同じ所からの操作・`OWNER_SCOPE_HEADER`・JSON・2 KB まで）。
- **差し出しの決まり（6.2 の 1〜9 と、動きの順 1〜7）:** 全部で 1 日 1 件。夜 22 時から朝 7 時は朝へ回す（`standingQuiet`・`standingPushAfter`）。同じ物を 2 度出さない。断られたら 30 日出さない。締切まで 72 時間を切った物は、枠を使っていても 1 回だけ（夜の決まりは守る）。中身を書かない。理由を 1 行付ける。件数の印・赤い色・点滅は出さない。`items` には呼ぶ仕組みが自分の物だけ、`past` には全部の仕組みの物を入れる。通すのは Support Studio（`support`）と「Eve が作って届ける」（`need-build`）。あとから気を引く物を出す仕組みは、必ず `noticeBudget` を通す。
- **道と鳴らし方（6.3 の 1〜8）:** 花の光は開いている。プッシュと Telegram は閉じていて、本人が選ぶ。選ぶ所は Support Studio の外（「履歴と設定」の `EveTelegramLink` の隣の `eve-notice-setting.tsx`）。締切のある候補が初めて見つかった時に、1 回だけ道の差し出しの 1 行。予約は `{ action: 'book', key, ringAt, urgent, expiresAt }`（朝の知らせだけ `source: 'morning'`。`need-build` の `book` は 400、道が `none` は 409、`booked` は 20 件まで=429、`expiresAt` は `ringAt` の 48 時間後まで）。`ringAt`・`expiresAt` は 6.3 の表。ずらす数は `salt`・`'jitter'`・`seenKey` の SHA-256 の初めの 4 バイトを 48 で割った余りに 1 を足した数（0 は使わない）。本人がシートを開いた・見送った・ページを開いた・読むのをやめた時は `cancel`。花の光の日は `{ action: 'shown' }`。鳴らす前に `booked` → `sending` を 1 つの文で取る。結果が分からない時は `unknown` にし、**もう鳴らさない**。取り消した予約は `book` で戻せる（`cancelled` の行だけ）。終わった行は 90 日（`NOTICE_KEEP_DAYS`）で消す。道を「受け取らない」にしたら `booked` を全部 `cancelled`。
- **`eveNoticeGate` の動き（今ある知らせを消さない）:** `EVE_NOTICE` が閉の人は今のまま、すぐ鳴らし、D1 を読まない・書かない。開いて道が未選択なら、今と同じプッシュに枠と夜の決まりだけを足す（時間帯は `Asia/Tokyo`）。「この端末で」「Telegram で」は選んだ道に枠と夜の決まり。「受け取らない」は鳴らさない。
- **`public/sw.js`:** 予約の時に端末が `meta` へ `{ name: 'ring', kind, until }` を書く。`push` は、期限の内の `ring` があれば、題「Eve」と下の文と `data.path`（`support` は `/noah/engineering#eve-support`、`morning` は `/noah/engineering`）。`notificationclick` は、`data.path` が上の 2 つか `/noah/activity` の時だけ使い、ほかは `/noah/activity`。
- **通す試験:** N11〜N13、N14（知らせの側）、N15、N19（予約の側）、N20、N34〜N36、N38〜N41、N44（`tests/eve-notice.test.mjs`・`tests/eve-notice-api.test.mjs`・`tests/eve-notice-sw.test.mjs`・`tests/eve-support-seen.test.mjs`・`tests/eve-support-studio.test.mjs`。N36 は今ある `tests/eve-need-*.test.mjs` も）。
- **確かめの命令:** `node --experimental-strip-types --test tests/eve-notice*.test.mjs tests/eve-support*.test.mjs tests/eve-need-*.test.mjs`、`npm run schema:check`、`npm run database:check` と、上の 4 つと `npm run verify`。390px・1280px を確かめる。
- **終わりの条件:** `EVE_NOTICE` は閉じたまま入れる。migration は `AGENTS.md` §6 の「足す migration」の 4 つの条件で当てる。

**公開した後:** `npm run noah:prod:check -- https://avoado.si --out=<Git の外の dir>` で確かめる。ここまで済んだら「本番で最後まで通した」（段 5）、本人が見たら「できた」（段 6）と言う。

## 4. 守る名前と形

**12 本で同じにした決まり**（[地図](../../docs/services/eve-design-gaps-20270101.md)の 4 章）:

- 設定は、閉じたまま main に入れる。開けるのは本人。
- migration は、足すだけ。番号は設計書で決めない。PR を出す時の、main の次の番号を付ける。`drizzle/` と `drizzle-main/` の両方に、同じ中身で置く。
- 型 `KeptLine`（依頼の何文目かと、その文の原文）と、関数 `phoneSentences`（依頼を文に分ける）は、今ある `lib/eve-phone.ts` に 1 つだけ置く。先に入る PR が足し、後の PR は足さずに使う。
- [質問の表](../../docs/noah/legal-questions.md)に足す問いは、番号を決めない。足す時の、最後の次の番号を付ける。
- 新しいページは作らない。今ある画面の、使う場所に足す。
- 試験の番号の記号は、設計書ごとに 1 字（E・V・S・C・N・Y・P・T・R・F・M・H）。作る順は、どの設計書も「順 1、順 2…」と呼ぶ。試験は、全部、作る順のどれかに入っている。
- 画面の文は、その画面が今使っている辞書に置く（多くは `lib/noah-i18n-*.ts` で、キーは日本語の文そのもの）。置き場所は、各設計書の「文の一覧」に書いてある。

**サーバーと画面の守り（設計書の文のまま）:**

- サーバーに渡るのは、選んだ道・時間帯の名前・時刻・中身の分からない印だけ。送らないのは、募集の名前・番号・締切・分野・金額と、本人の言葉である。正直に書くと、時刻から、近い時期の募集の見当はつく事がある。
- **締切は送らない。** 公開の募集の締切と比べれば、どの募集かが分かるからである。
- 2027-01-01 の本人の決めで、Support Studio は、本人の決定・申請・支払い・状態の編集・外部接続を扱わない。この文書は、それを守る。
- **選ぶ所は、Support Studio の外に置く。** Support Studio は外部接続を扱わない、という本人の決めを守るためである。

**型と名前:**

- 「勝手に」の 3 つの深さ: 気づく・準備する・出す。Eve は 2 つ目まで。出すのは本人の 1 回。
- 本人の台帳: `OwnItem`（`kind`: `work`/`job`/`plan`、`who`: `owner`/`other`、`stage`: `thinking`/`making`/`done`/`shown`/`stopped`/`unknown`）・`OwnField`（`film`・`photo`・`music`・`exhibit`・`reading`・`app`・`game`・`writing`・`food`・`study`・`business`・`housing`）・`OwnSource`（`chat`/`file`/`telegram`/`made-in-eve`）・`OwnAnswer`・`OwnSeen`（`answer`: `none`/`opened`/`declined`/`opened-form`）。DB `eve-own-ledger-v1`。根拠の文が無い値は入れない。
- 機会の台帳: `Chance`（`rule`: `cue`/`needs`、`kind`: `grant`/`contest`/`open-call`/`benefit`/`advice`/`program`）。聞く点は `ask`（同じ事は、どの候補でも同じ `id`。問いは 30 字まで、答えは 2〜4 個）。下書きの欄は `form`。置き場所は `data/eve-chances/curated.json` と R2 の `eve/chances/catalog.json`。
- 知らせの表: `eve_notice_routes`（`route`: `none`/`push`/`telegram`）と `eve_notices`（`state`: `booked`/`sending`/`sent`/`failed`/`unknown`/`cancelled`/`expired`/`shown`。`local_day`。`shown` の `item_key` は `shown:` とその日の SHA-256）。索引 `eve_notices_item`・`eve_notices_due`・`eve_notices_day`。
- 今の保存の鍵 `eve.support.v1.<本人の印>`。定数 `SUPPORT_CHECKED_ON`。数は `OWN_LIMITS`（`lib/eve-own-read.ts`）・`CHANCE_LIMITS`（`freshDaysDated` 14・`freshDaysRolling` 180・`stockFloor` 10・`litAsks` 2）・`DRAFT_LIMITS`・`NOTICE_LIMITS`（`lib/eve-notice-limits.ts`）・`NOTICE_TICK_BATCH`・`NOTICE_KEEP_DAYS`。

**設定（10.2 の下。どれも既定は閉。書き方は今ある `readNoahSetting` と同じ: `on`・`operator`・`owner-v1:…`。開けるのは本人。`EVE_CHANCES_ACTIVE` だけは、値が `true` の変数で、Codex が開けてよい）:**

| 設定 | 開けた時 | 閉じると |
| --- | --- | --- |
| `EVE_CHANCES` | R2 の機会の台帳を配り、本人の台帳と照らす。配る口は本人を読まないので `on` だけが効く | 今の 11 件だけに戻る。端末の中の台帳は残る |
| `EVE_NOTICE` | 花の光に 1 日 1 件の枠と夜の決まり。画面の外の知らせを本人が選べる | 今の光り方に戻る。予約は鳴らない |
| `EVE_CHANCES_ACTIVE`（GitHub Actions の変数。値は `true`。順 3 が main に入った後に Codex が開けてよい） | 集める係が毎日動く | 止まる。台帳は残る |

画面は `GET /api/eve/chances` と `GET /api/eve/notice` の返事で開いているかを知る。404・誤り・通信切れは「閉」と読む。今ある画面の試験が知らない通信で落ちた時は、`tests/fixtures/noah/screen.mjs` にこの 2 つの口を「404」で足す。試験の期待は変えない。

**理由の符号と、本人に見せる文（11.2。そのまま使う）:**

| 符号 | 本人に見せる文 |
| --- | --- |
| `own-store` | 保存できないため、この画面だけに反映します。（今の文） |
| `own-read` | 履歴を読み取れませんでした。この端末での保存設定を確認してください。（今の文） |
| `folder-permission` | 選んだフォルダを、もう一度読むには、1 回押してください。（次の一手は［もう一度読む］） |
| `chances-closed`・`chances-broken` | 出さない |
| `chance-quote-missing`・`chance-unreadable`・`chance-terms-unread` | 出さない |
| `notice-closed`・`notice-unknown`・`notice-full` | 出さない |
| `notice-route-lost` | 知らせの道が外れています。受け取り方を選び直してください。 |
| `notice-conflict` | 設定が変わりました。読み直してください。 |

**画面の文（11.1）:** シート「下書きを作りました。{total} つの欄のうち {filled} つを、あなたの{name}の内容で埋めてあります。」「下書きを見る」「根拠を見る」「あなたの言葉から:」「募集のページから:（{date}に確認）」「これは違う」「要確認」。下書き「ここは、あなたが書く所です」「{max} 字まで。今は {now} 字です」「下書きをコピー」「ページを開く」「あなたにしかできない事が 1 つあります（約 {minutes} 分）」。なぜ今「締切まで {days} 日です」「新しい募集です」「条件が変わりました」。画面の外（`public/sw.js` と Telegram）「Eve が 1 つ見つけました。」「きのうの続きが、Eve にあります。」「Eve を開くと、見られます。」。0 件「いま、あなたに合う募集は見つかっていません（最後に調べた日: {date}）。」。設定「Eve で作った物」「選んだフォルダ」「この端末が受け取った Telegram の相談」「もう一度読む」「覚えた事を全部消す」「作品の記録 {items} 件と、答えた事 {answers} 件を消します」。道の差し出し「締切のある知らせを、画面を閉じている時にも受け取れます。」「受け取り方を選ぶ」「いいえ」。★許し「Eve は、この端末の中にある、あなたの相談の言葉を読んで、合う募集を探しています。外へは送りません。」「読むのをやめる」。★知らせの設定「Eve からの知らせ」「多くて 1 日 1 件。夜は鳴らしません。中身は書きません。」「受け取らない」「この端末で」「Telegram で」「先に、上の「Telegram とつなぐ」を押してください」「先に、知らせの設定でこの端末を足してください」。押す所は 44px 以上。余白・字・角・色は `DESIGN.md` の段だけ。

## 5. 決めた事（10.2 の表。2027-01-02、本人の一任で Claude が決めた。本人はいつでも変えられる）

| 番号 | 決め |
| ---: | --- |
| 1 | 初めから読むが、初めて光る前に 1 行で知らせ、その場で止められるようにする |
| 2 | 画面の外の知らせは既定で閉。締切のある候補が初めて見つかった時に、画面の中で 1 回だけ差し出す |
| 3 | 下書きは、本人が自分で出す申請まで。代わりに出さない。お金をもらって書類を作らない |
| 4 | 差し出しは 1 日 1 件 |
| 5 | 差し出した後の結果は記録しない。申し込んだかも聞かない |
| 6 | 画面を閉じている間の新しい募集は知らせない。次に開いた時に見つける |
| 7 | 外への知らせでサーバーに渡すのは、道・時間帯の名前・時刻・中身の分からない印だけ。締切は送らず、時刻を 1〜48 時間ずらす |
| 8 | 知らせの道を選ぶ所は、Support Studio の外 |
| 9 | 機械は「文がまだあるか」だけを見る。条件を読むのは担当で、週に 1 回 |
| 10 | Git に担当が確かめた行、R2 に毎日の確かめ日。本番の配備を待たない |
| 11 | 国の API の利用の条件が読めない間は使わない |
| 12 | 本人の台帳を作る時、最初はモデルを使わない |
| 13 | ほかの 4 つの仕組みは枠に入れない。気を引く物を出す時に入れる |
| 14 | 道を選んでいない人の「Eve が作って届ける」は、今と同じプッシュに、枠と夜の決まりだけ足す |
| 15 | 本人が頼んだ朝の知らせは、枠に数えない。夜の決まりは守る |
| 16 | 予約した時刻の 24 時間後までに鳴らせなければやめる。締切を越える予約はしない |
| 17 | 集める係の `EVE_CHANCES_ACTIVE` は、順 3 が main に入った後に Codex が開けてよい。利用者に見える `EVE_CHANCES` と `EVE_NOTICE` を開けるのは本人 |

**本人にしかできない事は、無い。** 利用者に見える `EVE_CHANCES` と `EVE_NOTICE` を開けるかは本人が決める。開けなくても、順 1 と 2 は効く。2027-02-12 より前に、順 3 までを入れる。

## 6. やらない事

- 本人の台帳を、端末の外へ出さない。
- 性別・年・住んでいる所・家計を、推測で書かない。家計と健康の情報は、画面の外へ出さず、運営へ送らず、知らせの文に入れない。
- 申請や問い合わせを、Eve が送らない。
- 確かめていない募集で、光らせない。
- 多色の光を、Support Studio のほかに使わない。
- Support Studio の中に、申請の進み具合・支払い・外部接続の欄を作らない。
- 「もらえます」「受け取れます」「必ず」を、画面に書かない。
- 足した 2 つの表を消さない（消すには本人の許可が要る。`AGENTS.md` §6）。本番の D1 への migration は、足すだけの物だけにする。
- 今ある `tests/eve-support*.test.mjs` と `tests/eve-need-*.test.mjs` を、書き換えない。テストを消して通さない。

## 7. 終わりの条件

- **試験:** N1〜N44 の全部が、期待どおりになる。順ごとの割り当ては、順 1（N2・N3・N8・N9・N14・N19・N21・N22・N37・N43）、順 2（N7・N23・N24）、順 3（N6・N16・N25・N26・N27）、順 4（N1・N2・N3・N4・N5・N9・N10・N18・N19・N28・N29・N30・N42）、順 5（N10・N16・N27・N31）、順 6（N17・N32・N33）、順 7（N11〜N13・N14・N15・N19・N20・N34〜N36・N38〜N41・N44）。何度も出る番号は、順ごとに受け持つ側が違う（順の中の（）に書いた）。
- **Jev の合格条件（冒頭の 10 項目）:** やめた事・ほかの人の話で光った数 0。確かめ日の期限（締切がある機会は 14 日、常設の機会は 180 日）を過ぎた候補で光った数 0。締切を過ぎた候補を出した数 0。根拠の文を持たずに光った数 0。1 回に 2 点以上を聞いた数 0。家計と健康の情報が、画面の外へ出た数 0。本人の台帳が端末の外へ出た数 0。1 日の枠を超えた差し出しの数 0（締切の例外を除く）。本人が一度答えた事を、もう一度聞いた数 0。本人の操作なしに、申請・問い合わせを送った数 0。
- `npm run verify` が通る。画面を変えた順（1・5・6・7）は、390px と 1280px で確かめる。
- 設定 `EVE_CHANCES`・`EVE_NOTICE` は閉じたまま。
- この票の終わりは「コードが main にある」まで（証拠の段の名前で書く。`AGENTS.md` §5）。

## 8. 記録（終わった時に足す物）

- `CHANGELOG.md` の先頭の、その日の見出しの下に 1 行（何を・どこを・PR #）。
- `codex/tasks/00-index.md` の 475 の行に ✅ と PR。
- `docs/products/eve.md`（相談と Support Studio）と、`/noah/preferences` の知らせの設定を変えた時は `docs/products/noah.md` の「新しい記録」の先頭に、日付つきで。
- 決定が動いた時は、`docs/structure/07-decisions-from-minutes.md` の 1 行と、年表の 1 点。
- 実装で中身が変わった時は、その PR で [1 枚](../../docs/services/eve-quiet-notice.md)も直す。
