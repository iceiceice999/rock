# 233 — リンクのページ（SNS のプロフィールに貼る 1 枚）

設計は [docs/services/noah-link-page.md](../../docs/services/noah-link-page.md)。本人の依頼は 2026-12-11。この票は、設計書の決まりを、順に作れる手順にした物です。設計書と食い違ったら設計書が勝ちます。

## 目的

利用者が、インスタなどのプロフィールに `avoado.si/u/<名前>` を貼れるようにする。押した人には、スマホ向けの 1 列のページで、その人の Agent とリンクが出る。外の会社の審査も鍵も要らないので、この票だけで使える状態にする。

## 始める前に

1. `AGENTS.md` と `CLAUDE.md` を読む。探す時は地図（`node scripts/map.mjs noah community`、`node scripts/map.mjs where <語>`）を使う。
2. 移行の番号は `0072` を使う（231 が `0073`、234 が `0074`）。その番号がもう使われていたら、次の空きを使い、作業記録に書く。移行の決まりは `drizzle/README.md` と `drizzle/meta/_journal.json` を読む（`when` は、今ある一番大きい値より大きくする。`drizzle-main/` にも同じ物を置く。今ある一番新しい移行がしている事を、同じ組のファイルでする）。`npm run schema:check` と `npm run database:check` を通す。

## 今の状態（2026-12-11 に Claude が確かめた）

- 共有プロフィールは、もうある。保存は `lib/noah-profile-sharing.ts`（R2。`noah-private/profile-share/v1/<持ち主のハッシュ>` と `noah-private/profile-link/v1/<slug>`。slug は UUID）。読む所は `lib/noah-profile-sharing-server.ts` の `readNoahPublicProfile(slug)`。頁は `app/noah/u/[slug]/page.tsx`。口は `app/api/noah/profile/share/route.ts`。
- 画面の部品は `components/noah-profile-portfolio.tsx`（`NoahPublicProfile`・`NoahProfileHero`・`NoahProfileAgentGrid`・`NoahProfileLinks`）。共有の設定の部品は `components/noah-profile-share.tsx`。CSS は `components/noah-profile.module.css`。
- 外のリンクの決まりは `lib/noah-profile-links.ts`（12 個まで、`http`・`https` だけ）。
- 掲載中の Agent の一覧は `lib/noah-profile-agent-view.ts` の `profilePublishedAgents`（`ProfileAgent`: `id`・`name`・`summary`・`href`・`cover`）。
- 管理の画面は `app/noah/manage/[group]/page.tsx`（`group` が `cloud`、`view=profile`）。
- 今の頁は `robots: { index: false, follow: false }`。
- 試験は `tests/noah-profile-sharing.test.mjs`・`tests/noah-profile.test.mjs` など。

## 手順（この順で。1 つ終えるごとにコミット）

### 1. 純粋な関数（新しいファイル `lib/noah-link-page.ts`。通信も保存もしない）

- `NOAH_LINK_HANDLE_RESERVED`: 使えない名前の一覧（設計書 3 章の物に、`app/` の直下のフォルダーの名前を全部足す）。
- `parseNoahLinkHandle(input)`: 前後の空白を取り、小文字にし、`^[a-z][a-z0-9_]{2,29}$` に合い、使えない名前でなければ、その文字列を返す。合わなければ `{ error: 'short' | 'long' | 'chars' | 'first' | 'reserved' }`。
- `noahLinkPageSettings(value)`: 保存した設定を確かめて返す。形は `{ bio: string（80 字まで。制御文字は断る）, order: 'agents-first' | 'links-first', pinned: string[]（他の人の Agent の packageKey。12 個まで。重複は断る）, indexable: boolean }`。形が違う物は `null`。
- `noahLinkPageItems({ own, pinned, links, order })`: ページに出す順の一覧を返す。Agent は、自分の物が先、足した物が後、合わせて 12 個まで。同じ `id` は 1 回だけ。
- `noahLinkService(url)`: リンクの行き先の会社を返す（`instagram`・`x`・`youtube`・`tiktok`・`threads`・`line`・`note`・`shop`・`other`）。ホスト名で決める（`instagram.com`、`x.com` と `twitter.com`、`youtube.com` と `youtu.be`、`tiktok.com`、`threads.net` と `threads.com`、`line.me` と `lin.ee`、`note.com`。`shop` は `base.shop`・`thebase.in`・`stores.jp`・`booth.pm`・`myshopify.com` で終わる物）。`www.` と `m.` は取ってから比べる。
- `noahLinkVia(href, handle)`: Noah の中の住所（`/` で始まる）にだけ、`via=<名前>` を足す。もう `via` がある時は置き換える。外の住所には何もしない。
- `isLikelyBot(userAgent)`: `bot`・`crawler`・`spider`・`preview`・`facebookexternalhit`・`slackbot`・`twitterbot`・`line-poker` を含むか、空なら `true`（大文字と小文字を区別しない）。

### 2. 名前の保存（`lib/noah-profile-sharing.ts` を広げる）

- R2 の鍵を 2 つ足す。`noah-private/profile-handle/v1/<名前>`（中身は `{ ownerHash, slug, releasedAt: null | 数 }`）と、今の共有の記録（`ProfileShare`）の中の `handle`・`page`（手順 1 の設定）。
- `claimHandle(owner, revision, handle)`: 今の `update` と同じ「条件つきの保存」で取る。もうだれかの物なら 409。自分の前の名前がある時は、その記録の `releasedAt` に今の時刻を入れる（消さない）。`releasedAt` から 30 日たっていない名前は、だれも取れない（元の持ち主も取れない。なりすましを防ぐため、決まりを 1 つにする）。
- `readPublicByHandle(handle)`: 名前から、今の `readPublic` と同じ物を返す。`releasedAt` が入っている名前は `null`。共有を止めている（`card` が `null`）時も `null`。
- `updatePage(owner, revision, page)`: 設定を保存する。
- 今の UUID の住所（`/noah/u/<slug>`）と、今の関数の動きは変えない。今の試験が、そのまま通る事。

### 3. 読む所と口

- `lib/noah-profile-sharing-server.ts` に `readNoahLinkPage(handle)` を足す。返すのは `{ displayName, avatar, handle, bio, order, indexable, agents, links }`。`agents` は、自分の掲載中の Agent と、足した Agent（`pinned` の packageKey を、今の掲載の一覧から引く。掲載が止まった物・消えた物は出さない）。
- `app/api/noah/profile/share/route.ts` の今の口を広げ、`handle` の空きの確かめ（GET `?handle=`）、名前を取る、設定を保存する、を足す。Origin と本人の確かめは、今の型のまま。
- 空きの確かめは、1 人 1 分に 30 回まで（名前を総当たりで調べられないようにする）。今ある回数の制限の型があれば、それを使う。

### 4. 頁（`app/u/[handle]/page.tsx`。新しい道）

- `readNoahLinkPage` が `null` なら `notFound()`。
- `generateMetadata`: 題は「<名前> — Noah」、説明はひとこと。`indexable` が `false` の時は `robots: { index: false, follow: false }`。
- 部品は `components/noah-link-page.tsx` と `components/noah-link-page.module.css` を新しく作る。今の作品集の部品は変えない。
- 形（スマホが先。幅は最大 560 px、中央に置く）:
  1. 写真（丸。無い時は今の影絵）、名前、ひとこと。
  2. Agent の行（1 つ 1 行。左に絵 56 px、名前、1 行の説明、右に「使う」）。行の全体が押せる。高さは 72 px 以上。絵は、今の `NoahPinMotion` と `profileAgentCharacterVideo` を使う。
  3. リンクの行（1 つ 1 行。左に印、名前、右に外へ出る矢印）。高さは 56 px 以上。`rel="ugc nofollow noreferrer"`。
  4. 下の帯「Noah で自分のページを作る」（`/noah` へ）。
- 色・角・影は、今のデザインの値（`app/os-design-tokens.css` の `--os-` の変数）を使う。暗い表示にも合わせる。新しい色を足さない。
- `design/references/README.md` を読み、AGENTS.md §9 を守る。
- Agent の行の `href` は `noahLinkVia(agent.href, handle)`。
- インスタのアプリの中のブラウザーで開かれる。ログインを求めない。Cookie を置かない。最初の表示に、外のスクリプトを足さない。

### 5. 数える

- 移行 `drizzle/0072_noah_link_page_stats.sql`: 表 `noah_link_page_stats`（`owner_hash`・`day`（`YYYY-MM-DD`、日本時間）・`item`（`view`、`agent:<id>`、`link:<順番>`）・`count`）。主キーは `(owner_hash, day, item)`。本番 D1 には当てない（AGENTS.md §6）。
- 口 `app/api/noah/link-page/hit/route.ts`（POST。本文は `{ handle, item }`）: `isLikelyBot` なら何もしない。`item` が、そのページに今ある物でなければ何もしない。`INSERT … ON CONFLICT … count = count + 1`。IP・Cookie・User-Agent・Referer を保存しない。返すのは 204 だけ。
- 頁からは、開いた時に 1 回（`view`）と、押した時（`navigator.sendBeacon`。使えない時は `fetch` の `keepalive`）。
- 表がまだ無い時（本番で移行を当てる前）: 口は 204 を返して何もしない。管理の画面の数は「準備中」と出す。**頁は必ず開ける事。** 表が無い事で、例外を外に出さない。
- 1 つの住所（`handle`）につき、1 分に 600 回を超えた分は数えない（数を水増しされないようにする）。

### 6. 編集する所（`components/noah-profile-share.tsx` の下に、新しい部品 `components/noah-link-page-editor.tsx`）

設計書 4 章の 6 つ。

- 名前の欄は、打つのを止めて 400 ミリ秒たったら空きを確かめ、「使えます」「使われています」「使えない名前です」「3 字以上です」を、欄の下に出す（`aria-live="polite"`）。
- 「住所をコピー」は、`navigator.clipboard.writeText`。失敗した時は、住所を選んだ状態の欄を出す。
- 「インスタのプロフィールに貼る手順」は 3 行（プロフィールを編集 → リンク → 外部リンクを追加）。
- 他の人の Agent を足す所は、Agent の詳細の頁に「自分のページに載せる」を足す（掲載中の Agent だけ。共有を始めていない人には、先に共有の設定へ案内する）。外すのは、編集の一覧から。
- 数は、今日・7 日・30 日。開いた数と、物ごとの押された数。
- 6 言語の文言は、新しいファイル `lib/noah-i18n-link-page.ts` に、今の i18n の型で足す。

### 7. 試験

`tests/noah-link-page.test.mjs` を新しく作る。今ある試験は消さない・変えない。

- 名前: 大文字が小文字になる。2 字・31 字・数字で始まる・`-` を含む・使えない名前が、それぞれの理由で断られる。
- 取る: 2 人が同じ名前を同時に取ろうとして、1 人だけが取れる（偽の R2 で、今の共有の試験と同じ型）。名前を変えた後、前の名前を 30 日の間だれも取れない。31 日目に取れる。前の名前の住所が `null`。
- 共有を止めると、名前の住所が `null`。もう一度始めると、同じ名前で開ける。
- 設定: ひとことが 81 字・制御文字入りで断られる。足した Agent が 13 個で断られる。
- 一覧: 自分の物が先。同じ `id` は 1 回。掲載が止まった物は出ない。12 個で切る。
- `noahLinkService`: 8 つの会社と `other`。`www.`・`m.` つき。似た名前の別のホスト（`instagram.com.example.org`）が `other`。
- `noahLinkVia`: Noah の中の住所だけに付く。外の住所は変わらない。`//evil.example` のような住所に付かない。もう `via` がある時は置き換わる。
- 数える口: 機械の User-Agent で増えない。そのページに無い `item` で増えない。表が無い時に 204 で、例外が出ない。保存した行に、`owner_hash`・`day`・`item`・`count` 以外の欄が無い。
- 頁: 非公開の Agent・下書き・メールアドレスが、頁の HTML に無い（目印の文字列で確かめる）。`indexable` が `false` の時に `noindex` がある。

### 8. 画面を確かめる

手元で動かし（`npm run dev`）、Playwright（Chromium）で、390 px と 1280 px、明るい表示と暗い表示で開く。確かめる事: 横のはみ出し 0。44 px より小さい押す所 0。Agent が 0 個・1 個・12 個、リンクが 0 個・12 個、ひとことが空・80 字、名前が 30 字、の全部で崩れない。キーボードだけで、上から順に全部に届く。コンソールのエラー 0。画面の写真を、PR 本文か作業記録に残す。

### 9. 記録

`CHANGELOG.md` の先頭、`codex/tasks/00-index.md` の 233 の行、`docs/products/` の Noah の「新しい記録」、地図（`npm run map:sync` と `npm run map:check`）。設計書の 1 章の Jev の合格条件を、試験で測った数にして PR 本文に書く。

## 触ってよい所・触らない所

- 触ってよい: 上に書いた新しいファイル、`lib/noah-profile-sharing.ts`・`lib/noah-profile-sharing-api.ts`・`lib/noah-profile-sharing-server.ts`（足すだけ）、`app/api/noah/profile/share/route.ts`、管理の画面（節を足すだけ）、Agent の詳細の頁（ボタンを 1 つ足すだけ）、i18n の文言、移行、試験（足すだけ）、記録。
- 触らない: 今の `/noah/u/[slug]` の頁と作品集の形、`lib/noah-profile-links.ts` の決まり、課金と Wallet、Agent の掲載の決まり、`archive/`、`docs/evidence/`。

## 止まる条件（ここで止めて、PR 本文に書いて本人に渡す）

- 本番 D1 への移行。本番への公開（Sites）。
- 今の共有の記録の形を、戻せない形で変える必要が出た時。
- 紹介した人へのお金の分け方を作る必要が出た時（この票では、`via` を付けるだけ。お金は動かさない）。

## 終わりの確かめ方

`npm run typecheck`、`npm run lint:product`、`node --experimental-strip-types --test tests/noah-link-page.test.mjs`、今ある `tests/noah-profile*.test.mjs`、`npm test`、`npm run schema:check`、`npm run database:check` が通る。手順 8 の確かめが全部通る。
