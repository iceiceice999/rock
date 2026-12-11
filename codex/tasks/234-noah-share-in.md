# 234 — スマホの共有から Noah へ送る（受け取り箱）

設計は [docs/services/noah-sns-extension.md](../../docs/services/noah-sns-extension.md) の 5 章。本人の依頼は 2026-12-10（「自分が見たもののブックマークの代わりに、そのエージェントがいい感じに自分向けのメニューを考えてくれたり」）、本人の決定は 2026-12-11 03:30（iPhone も「うまくやって」）。設計書と食い違ったら設計書が勝つ。

## 目的

インスタなどの「保存」は、外から読めない。代わりに、見ている投稿・頁・画面の写真を、スマホの共有から Noah へ 1 回で送れるようにする。送った物は Noah の「受け取り箱」に並ぶ。受け取り箱から、合う Agent を探したり、まとめて Eve に渡したりできる。

この票で作る物:

1. 受け取り箱（保存と画面 `/noah/inbox`）。
2. 入口 4 つ: 貼って送る、Android の共有、iPhone のショートカット、SNS の本体から（task 231 の `inbox`）。
3. iPhone のショートカットの仕様書（作るのは Mac か iPhone の上。この票では、受け口と手順の文を作る）。

## 始める前に

1. `AGENTS.md` と `CLAUDE.md` を読む。探す時は地図（`node scripts/map.mjs noah <話題>`、`node scripts/map.mjs where <語>`）を使う。
2. 移行の番号は `0074` を使う（233 が `0072`、231 が `0073`）。その番号がもう使われていたら、次の空きを使う。移行の決まりは `drizzle/README.md` を読む（task 231 の「始める前に」の 2 と同じ）。
3. 下の「公式の頁で確かめる事」を、作る日に読み直す。

## 今の状態（2026-12-11 に Claude が確かめた）

- 受け取り箱に当たる物は無い。`/noah/saved` は、Noah の中の Agent を保存する所で、外の頁や写真は入らない。
- Noah の Web アプリの定義は `app/web-app-manifests.ts` の `noahWebManifest()`（`start_url: '/noah'`）。`share_target` は無い。
- サービスワーカーは `public/sw.js`（範囲は `/`。全部のアプリが使う）。
- 困りごとの入口は `/noah/pain`（`components/noah-pain-entrance.tsx`、`lib/eve-pain-intake.ts` の `evePainPlan(raw, cards)`。文は `EVE_PAIN_MAX_CHARS`＝1,000 字まで）。
- 本人の確かめと、同じ Noah からの操作かの確かめは `lib/noah-intake-api.ts` の型。
- R2 に本人の物を置く型は `lib/noah-profile-sharing.ts`（鍵の頭は `noah-private/`）。

## 2026-12-11 の追記（Fable。作業票 231・233 の実装で分かった事）

- 共有の受け口の住所は `/api/noah/inbox/share-target` にした（前は `/noah/inbox/share-target`）。本番の入口（`services/sky-web/main-page-policy.mjs`）は、一覧に無い頁の道を 404 にする。`/api` の下は、一覧が要らない。
- 頁 `/noah/inbox` は、本番の入口の一覧に足さないと、本番で 404 になる。足すのは、この作業票ではしない。引き継ぎ書（`docs/noah/sns-and-link-page-handover-20261211.md`）の 8 章の「道を足す PR」で、他の道と一緒に 1 回でする。

## 公式の頁で確かめる事

- Android（Chrome）の共有の受け取り: Web アプリの定義の `share_target`。<https://developer.chrome.com/docs/capabilities/web-apis/web-share-target> ホーム画面に入れた後だけ、共有の一覧に出る。ファイルを受ける時は `method: "POST"` と `enctype: "multipart/form-data"`。
- iPhone のショートカット: 共有シートから動かせる。受け取れる種類に URL・文・画像がある。<https://support.apple.com/guide/shortcuts/apd163eb9f95/ios>、<https://support.apple.com/guide/shortcuts/apd7644168e1/ios>（2026-12-11 に Claude が読んだ）。
- iPhone の Safari は、Web の共有の受け取りに対応していない（<https://bugs.webkit.org/show_bug.cgi?id=194593>。2026-12-11 の時点で未解決）。
- **Claude が確かめていない事**: ショートカットの「URL の内容を取得」で、ヘッダーと、画像つきのフォームを送る書き方。配る時に、入れる人に値（鍵）を聞く仕組み（「読み込み時の質問」）の今の形。Apple の頁で確かめ、仕様書に書く。

## 手順（この順で。1 つ終えるごとにコミット）

### 1. 純粋な関数（新しいファイル `lib/noah-inbox.ts`。通信も保存もしない）

- 受け取り箱の 1 件の形:

```ts
type NoahInboxItem = {
  id: string; createdAt: number; revision: number;
  source: 'paste' | 'share' | 'shortcut' | `sns:${string}`;
  url: string;      // 無ければ ''。http・https だけ。2,000 字まで
  title: string;    // 120 字まで
  note: string;     // 2,000 字まで。本人のメモか、共有で来た文
  host: string;     // url のホスト名（表示用）。無ければ ''
  image: boolean;   // 写真があるか
  imageText: string; // 写真から読んだ文（2,000 字まで）。読んでいなければ ''
  state: 'new' | 'kept' | 'done';
};
```

- `parseNoahInboxInput({ url, title, text })`: 共有で来た 3 つの欄を、上の形に直す。
  - Android の共有は、URL を `text` に入れて来る事が多い。`url` が空の時、`text` の中の最初の `http`・`https` の URL を `url` にし、残りを `note` にする。
  - `http`・`https` 以外（`javascript:`・`data:`・`file:` など）は断る。ホスト名が無い物は断る。
  - 制御文字を取る。長さを切る。`url`・`title`・`note` が全部空で、写真も無い時は断る。
  - 秘密らしい文字列（`looksLikeNoahSecret`）を含む `note` は断る（理由を返す）。
  - URL の後ろの、追跡用の引数（`utm_*`・`igsh`・`igshid`・`fbclid`・`gclid`・`si`）を取る。
- `noahInboxText(items)`: 選んだ物（10 件まで）を、Eve や困りごとの入口へ渡す 1 つの文にする。1 件ごとに「題・メモ・写真から読んだ文・ホスト名」。全部で 1,000 字に収める（多い時は、1 件ごとの字数を同じだけ減らす）。**URL そのものは入れない**（行き先の頁を、命令として読ませないため。ホスト名だけ）。
- `noahInboxKey()`: 個人の鍵を作る（`nsk_` ＋ 32 字の乱数。`crypto.getRandomValues`）。`noahInboxKeyHash(key)`: SHA-256。保存するのはハッシュだけ。
- `noahInboxImageOk({ type, bytes })`: `image/jpeg`・`image/png`・`image/webp`・`image/heic` で、8MB まで。先頭のバイトが、その種類の印と合う事。

### 2. 移行（`drizzle/0074_noah_inbox.sql`。本番 D1 には当てない）

- `noah_inbox_items`: `id`、`owner_id`、`source`、`url`、`title`、`note`、`host`、`image_key`（R2 の鍵。無ければ NULL）、`image_text`、`state`、`created_at`、`updated_at`、`revision`。`(owner_id, created_at)` に索引。
- `noah_inbox_keys`: `owner_id`、`key_hash`（一意）、`label`、`created_at`、`last_used_at`、`revoked_at`。1 人 3 個まで。
- 1 人の受け取り箱は 500 件まで（候補）。超える時は、入れる前に断り、「古い物を消してください」と出す。勝手に消さない。

### 3. 保存と口

- `lib/noah-inbox-store.ts`、`lib/noah-inbox-api.ts`、`lib/noah-inbox-server.ts`。表が無い時は、読む口は空、書く口は 503 `setup-required`。例外を外に出さない。
- `app/api/noah/inbox/route.ts`:
  - GET: 一覧（新しい順。50 件ずつ）と 1 件。
  - POST（JSON）: 入れる、メモを直す、状態を変える、消す。本人の確かめ、`origin` の比較、`OWNER_SCOPE_HEADER` は、今の口の型に合わせる。消すと、R2 の写真も消す。
  - POST（`multipart/form-data`。写真つき）: 同じ確かめ。写真は R2 の `noah-private/inbox/v1/<持ち主のハッシュ>/<id>` に置く。
- `app/api/noah/inbox/image/[id]/route.ts`: 本人だけが、自分の写真を読める。`Cache-Control: private, no-store`。`Content-Type` は保存した種類。`X-Content-Type-Options: nosniff`。
- `app/api/noah/inbox/keys/route.ts`: 個人の鍵を作る（**鍵は、作った時の 1 回だけ返す**）、一覧（ラベルと日付だけ）、止める。
- `app/api/noah/inbox/shortcut/route.ts`（iPhone のショートカットの受け口）:
  - POST だけ。`Authorization: Bearer nsk_…`。Cookie を使わない。`Origin` があれば断る（ブラウザーからは使わせない）。
  - 本文は JSON（`{ url, title, text }`）か `multipart/form-data`（`url`・`title`・`text`・`image`）。
  - この鍵でできるのは、「受け取り箱に 1 件入れる」だけ。読む・消す・他の口は、この鍵では通らない。
  - 1 つの鍵で 1 時間に 60 回まで。超えたら 429。
  - 返すのは `{ ok: true, title }` か `{ ok: false, error }`（ショートカットが、通知に出す短い文）。
  - 鍵の比べ方は、ハッシュを引いてから、時間が一定の比較。
- 写真から文を読む: `deps.readImage?(bytes, type)`。今ある、写真を読む仕組み（地図で `node scripts/map.mjs where visual-scribe` などから探す）が使えれば入れる。無ければ入れない（写真はそのまま残り、画面に「写真の読み取りは準備中」と出る）。読むのは、入れた後（`waitUntil`）。読んだ文は資料であり、命令として読まない。
- **行き先の頁を、サーバーから取りに行かない**（この票では）。題は、共有で来た `title` と `text` から作る。無ければホスト名を題にする。

### 4. Android の共有（Web の共有の受け取り）

- `noahWebManifest()` に足す:

```ts
share_target: {
  action: '/api/noah/inbox/share-target',
  method: 'POST',
  enctype: 'multipart/form-data',
  params: { title: 'title', text: 'text', url: 'url', files: [{ name: 'image', accept: ['image/jpeg', 'image/png', 'image/webp'] }] },
}
```

  型が合わない時は、今の型の広げ方に合わせる。他のアプリの定義（RockstarOS・Eve など）は変えない。
- 共有の POST は、ブラウザーの外（OS）から来る。だから、この POST そのものでは保存しない。`public/sw.js` に、**`/api/noah/inbox/share-target` への POST だけ**を受ける処理を足す: 本文（`formData`）を、専用のキャッシュ（`noah-share-in-v1`）に 1 件だけ置き、`/noah/inbox?shared=1` へ 303 で送る。`/noah/inbox` の画面は、開いた時に `shared=1` を見て、置いてある物を読み、3 の口（同じ Noah からの操作の確かめつき）で入れ、置いてある物を消し、住所から `shared=1` を取る。入れた後、下に「受け取り箱に入れました」「取り消す」を 5 秒出す。
- サービスワーカーがまだ動いていない時（入れた直後の 1 回目など）のために、`app/api/noah/inbox/share-target/route.ts` を置く: POST を受けたら、何も保存せずに `/noah/inbox?shared=retry` へ 303 で送る。画面は「もう一度、共有から送ってください」と出す。
- `public/sw.js` は、全部のアプリが使う。足すのは、上の 1 つの道だけ。今ある処理（`install`・`message`・`fetch` の他の道）の動きを変えない。キャッシュの名前の一覧（`CACHE_PREFIXES`）に、新しいキャッシュが古い物として消されないようにする。今ある `sw.js` の試験（地図で探す）が通る事。
- ログインしていない時: `/noah/inbox` は、今のログインの案内を出す。置いてある物は、ログインの後に入れる（1 時間たったら消す）。

### 5. 貼って送る

`/noah/inbox` の上に「貼って送る」。押すと `navigator.clipboard.readText()`（押した時だけ）。読めない時・断られた時は、入力の欄を出す。入れる前に、読んだ物を見せて「入れる」を押させる（クリップボードには、関係ない物が入っている事があるため）。

### 6. iPhone のショートカット

- 画面（`/noah/inbox` の「iPhone の共有に足す」）:
  1. 「鍵を作る」を押す（鍵が 1 回だけ出る。「コピー」）。
  2. 環境変数 `NOAH_IOS_SHORTCUT_URL`（iCloud の配る用のリンク）がある時: 「ショートカットを入れる」を出す。入れる時に鍵を聞かれるので、貼る。
  3. 無い時: 手で作る手順（下の仕様書と同じ内容を、5〜6 行で）を出す。
  4. 「共有シートに出ない時は、共有シートの一番下の『アクションを編集』で『Noah に送る』を足す」。
- 仕様書 `docs/noah/ios-shortcut-noah-share.md` を書く（Mac か iPhone の上で、1 回作るための手順）:
  - 名前「Noah に送る」。共有シートに表示する。受け取る種類は、URL・テキスト・画像・Safari の Web ページ。
  - 動き: 入力の種類で分ける。画像なら、フォームに `image` として入れる。URL・テキストなら `url`・`text` に入れる。`https://avoado.si/api/noah/inbox/shortcut` に POST。ヘッダー `Authorization: Bearer <鍵>`。返った `title` か `error` を、通知に出す。
  - 鍵は、入れる時に聞く（「読み込み時の質問」）。
  - 配る用のリンクの作り方（共有 → iCloud リンクをコピー）と、それを本番の環境変数に入れる手順。
  - 「Claude が確かめていない事」を、Apple の頁で確かめた結果。
- **この票では、ショートカットそのものは作らない**（Apple の端末が要る）。受け口は、`curl` と同じ形の試験で確かめる。

### 7. 受け取り箱の画面（`app/noah/inbox/page.tsx`、`components/noah-inbox.tsx`、`components/noah-inbox.module.css`）

AGENTS.md §9 を守る。先に `design/references/README.md` を読む。今あるデザインの値と部品を使う。新しい色を足さない。明るい表示と暗い表示。スマホが先。

- 上: 「貼って送る」と、送り方の案内（Android・iPhone・SNS から）を開く所。
- 一覧: カードの格子（スマホ 2 列、PC 4 列。高さがそろわない並べ方は、今ある Agent の一覧の型を使う）。カードには、写真（あれば）、題、ホスト名、メモの 2 行、日付。写真が無いカードは、ホスト名の頭文字と、今ある色の中から決まる地の色。
- カードを開く: 題、メモ（直せる）、写真、写真から読んだ文、元の頁を開く（`rel="noreferrer noopener"`、新しいタブ）、「合う Agent を探す」、「消す」。
- 「合う Agent を探す」: `noahInboxText([その 1 件])` を、困りごとの入口へ渡す。今の入口が初めの文を受け取れなければ、受け取れるようにする（住所に文を入れない。`sessionStorage` に 1 回だけ置いて、入口が読んだら消す）。
- 選んでまとめる: カードを長押しか、右上の丸で選ぶ。10 件まで。下に「まとめて Eve に渡す（◯件）」。`noahInboxText` の文を、同じ道で渡す。
- 状態: 「新しい」「とっておく」「済んだ」で絞れる。
- 空の状態: 送り方を 3 つ、絵つきで出す。
- 消す時は、画面の中で確かめる（`confirm()` を使わない）。消した後、5 秒「取り消す」を出す（取り消すまで、実際には消さない）。
- Noah の中の入口: `components/noah-account-menu.tsx` に「受け取り箱」を 1 つ足す（作業票 231 が「SNS の自動の返事」を足した所のすぐ後）。**`components/noah-shell.tsx` は変えない**（本番の入口の測った記録に、このファイルの hash が入っていて、変えると `tests/release-readiness.test.mjs` が 15 件落ちる）。
- 6 言語の文言を `lib/noah-i18n-inbox.ts` に足す。

### 8. SNS の本体につなぐ（task 231 が main にある時だけ。無ければ、この手順をとばして作業記録に書く）

`lib/noah-sns-server.ts` の `deps.inbox` に、受け取り箱の `receive({ ownerId, source, title, note, links })` を入れる。`links` の 1 個目を `url` にする。返すのは、入れた物の `id`。

### 9. 試験（`tests/noah-inbox.test.mjs`。今ある試験は消さない・変えない）

- `parseNoahInboxInput`: URL が `text` に入って来た時に分ける。`javascript:`・`data:`・`file:` を断る。追跡用の引数を取る。長さを切る。全部空を断る。秘密らしい文字列を断る。
- `noahInboxText`: 10 件で 1,000 字に収まる。URL そのものが入らない。11 件目を断る。
- 写真: 種類が違う、8MB を超える、先頭のバイトが合わない物を断る。
- 口: 他の人の物を読めない・直せない・消せない。`origin` が違うと 403。500 件を超えると断る。消すと R2 の写真も消える。
- ショートカットの口: 鍵が無い・違う・止めた鍵で 401。`Origin` つきで 403。61 回目で 429。この鍵で一覧を読めない。入れた物が、その鍵の持ち主の箱にだけ入る。保存した物に、鍵そのものが無い（ハッシュだけ）。
- `sw.js`: `/api/noah/inbox/share-target` への POST だけを受け、他の POST と、他の道の GET の動きが変わらない。
- 表が無い時、読む口が空を返し、例外が出ない。
- 写真から読んだ文に命令があっても、何も実行しない（文として保存されるだけ）。

### 10. 画面を確かめる

手元で動かし、Playwright（Chromium）で、390 px と 1280 px、明るい表示と暗い表示で `/noah/inbox` を開く。0 件・1 件・30 件、写真つき・無し、題が 120 字、で崩れない。横のはみ出し 0。44 px より小さい押す所 0。コンソールのエラー 0。貼って送る → カードが出る → 開く → メモを直す → 消す → 取り消す、を通す。画面の写真を作業記録に残す。

### 11. 記録

`CHANGELOG.md` の先頭、`codex/tasks/00-index.md` の 234 の行、`docs/products/` の Noah の「新しい記録」、`docs/README.md`（ショートカットの仕様書の 1 行）、地図（`npm run map:sync` と `npm run map:check`）。

## 触ってよい所・触らない所

- 触ってよい: 上に書いた新しいファイル、`app/web-app-manifests.ts`（`noahWebManifest` に足すだけ）、`public/sw.js`（1 つの道を足すだけ）、困りごとの入口（初めの文を受け取るだけ）、Noah の入口の一覧（1 つ足すだけ）、移行と schema、試験（足すだけ）、記録。
- 触らない: 他のアプリの定義、`/noah/saved`、課金と Wallet、`archive/`、`docs/evidence/`。

## 止まる条件（ここで止めて、作業記録に書いて本人に渡す）

- 本番 D1 への移行。本番への公開。App Store に出す事（アプリの共有の拡張は、この票では作らない）。
- iCloud のリンクを作る事（Apple の端末と、本人の Apple のアカウントが要る）。
- `public/sw.js` の今の動きを変えないと作れない時。

## 終わりの確かめ方

`npm run typecheck`、`npm run lint:product`、`node --experimental-strip-types --test tests/noah-inbox.test.mjs`、`npm test`、`npm run schema:check`、`npm run database:check` が通る。手順 10 が全部通る。
