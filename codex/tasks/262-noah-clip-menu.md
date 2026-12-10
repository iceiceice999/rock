# 262 — 今日の分（保存した動画を、今日やる分に組んで、続けて再生する）

設計は [docs/services/noah-clip-menu.md](../../docs/services/noah-clip-menu.md)。元は 2026-12-10 の音声メモ。この票は、設計を順に作る手順である。設計と食い違ったら、設計が勝つ。**数は候補である（変えるのは本人）。**

## 目的

本人が貼った動画の URL を、棚に分け、今日やる分（初めは 15 分）に組み、公式の再生の枠で、続けて流す。動画は保存しない。サーバーには、何も送らない。

## 確かめた事（2026-12-11）

| 事 | 確かめ方 |
| --- | --- |
| YouTube の題名を読む公開の口 `https://www.youtube.com/oembed?url=<動画の URL>&format=json` は、鍵なしで、ブラウザーの頁から直接呼べる（応答の `access-control-allow-origin` が、呼んだ頁の origin を返す）。返る物は `title`・`author_name`・`thumbnail_url`・`html`。長さは返らない | 実際の応答 |
| YouTube の埋め込みの枠は、頁が送り元（Referer）を送らないと「エラー 153」になる。公式は `strict-origin-when-cross-origin` を勧めている | [Simon Willison 2025-12-01](https://simonwillison.net/2025/Dec/1/youtube-embed-153-error/)（公式の文書の引用つき） |
| このサイトは `Referrer-Policy: no-referrer` を全部の頁に付けている（`data/web-security-policy.json`）。枠の属性 `referrerpolicy` で、その枠だけ送り元を送れる。oEmbed が返す `html` にも、同じ属性が付いている | リポジトリと、実際の応答 |
| このサイトの Content-Security-Policy は、枠の行き先を絞っていない（`frame-ancestors`・`form-action`・`base-uri`・`object-src` だけ） | `data/web-security-policy.json` |
| インスタの「保存」を、外から読む口は無い | [docs/services/noah-sns-extension.md](../../docs/services/noah-sns-extension.md) 0 章 |

**確かめていない事**（作る時に、実際のブラウザーで確かめて、違っていたら設計に書く）: `www.youtube-nocookie.com` の枠でも同じに動くか。`start` と `end` を両方付けた時に、`end` で止まるか。スマホで、2 本目からの自動の再生が始まるか（始まらない時は「次へ」を押してもらう）。

## 作る物

| 物 | ファイル |
| --- | --- |
| 式（URL を読む・説明の章を読む・今日の分に組む） | `lib/noah-clip-menu.ts` |
| 画面 | `app/noah/clips/page.tsx`・`components/noah-clip-menu.tsx`・`components/noah-clip-menu.module.css` |
| 試験 | `tests/noah-clip-menu.test.mjs` |

## 式（`lib/noah-clip-menu.ts`。通信も保存も時計もしない）

- `noahClipParse(url)`: `https:` の URL だけ。YouTube（`www.youtube.com/watch?v=`・`youtu.be/`・`www.youtube.com/shorts/`・`www.youtube.com/embed/`・`m.youtube.com`）は `{ provider: 'youtube', videoId, startSec }`（`t=90`・`t=1m30s`・`start=90` を読む。動画の番号は、英数字と `-` `_` の 11 字）。ほかは `{ provider: 'link' }`。読めない物は `null`。
- `noahClipChapters(text)`: 本人が貼った説明の文から、`0:00 題`・`1:23:45 題` の形の行を読み、`{ label, startSec }[]`（時刻の順。3 行以上ある時だけ。100 行まで）。次の章の始めが、前の章の終わりになる。
- `noahClipShelfGuess(title)`: 題に出た言葉から、棚の候補を 1 つ返す（運動: 筋トレ・ストレッチ・ヨガ・腹筋・スクワット・workout など / 料理: レシピ・作り方・料理 など / 学ぶ: 講座・解説・入門 など）。当たらなければ `null`。決めるのは本人。
- `noahClipSeconds(clip, perClipSec = 180)`: 使う長さ。`endSec` があれば `endSec - startSec`。無ければ `perClipSec`。5 秒より短い物は 0。
- `noahClipMenu(clips, { minutes, day, shelf, perClipSec })`: 今日の順番表。
  1. 棚が合い、使う長さが 0 でない動画だけ。
  2. 並べる順は、`day`（`YYYY-MM-DD`）と動画の id から作った印（FNV-1a、32 bit）の小さい順。同じ日は同じ順、日が変わると順が変わる。
  3. 前の日の順番表の 1 本目と、今日の 1 本目が同じで、動画が 2 本以上ある時は、今日の 1 本目を最後へ回す。
  4. 上から、合計が `minutes × 60` を超えない間、足す。次の 1 本が入り切らない時は、残りが 30 秒以上なら、その動画を残りの長さに切って足す。
  5. 返す形: `{ steps: [{ clipId, title, provider, videoId, url, startSec, endSec, seconds }], totalSec, used, available }`。
- `noahClipEmbedUrl(step)`: `https://www.youtube-nocookie.com/embed/<videoId>?start=<s>&end=<e>&autoplay=1&playsinline=1&rel=0`。`videoId` の形が違えば `null`。
- `noahClipStore`: 保存の形（`noah-clips-v1`。`{ version: 1, clips, shelves, minutes, done }`）を読む・書く式。形が違う物は捨てる。動画は 200 本まで。

## 画面（`/noah/clips`）

1. 題「保存した動画を、今日の分に組む」。説明「動画の URL を貼ると、棚に分けて、今日やる分だけを、続けて流します。動画は保存しません。この端末の中だけで動きます。」
2. 足す: URL の欄と「足す」。YouTube は、題名を読む口で題を入れる（読めなければ、本人が書く）。棚を選ぶ。使う所（始め・終わり。分:秒）は、空でもよい。「説明を貼って、章から選ぶ」を押すと、章の一覧が出て、足す章を選べる。
3. 棚ごとの一覧。動画ごとに、題・使う所・「外す」。
4. 今日の分: 棚と長さを選ぶ。「保存した動画 N 本 → 今日の M 分（K 本）」と、順番表を出す。「始める」。
5. 再生: 今の番号（2 / 5）・題・残りの時間・全体の残り。枠の下に「止める」「次へ」「もう一度」。時間が来たら、次へ進む。最後に「今日の分、おわり」と、済んだ印。
6. 再生の枠: `<iframe>` に `referrerPolicy="strict-origin-when-cross-origin"`、`allow="autoplay; encrypted-media; picture-in-picture"`、`title`（動画の題）。大きさは、幅いっぱい・16:9・高さ 200 px 以上。上に物を重ねない。「リンクで開く」の動画は、枠の代わりに「開く」のリンクと、時間だけを出す。

`services/sky-web/main-page-policy.mjs` の `MAIN_PAGE_PATHS` に `'/noah/clips'` を足す。`lib/noah-share-metadata.ts` の path の型に足す。

## 守る事

- 動画・音声を、端末にもサーバーにも保存しない。取りに行くのは、題名を読む口だけ（本人が「足す」を押した時）。
- 外のスクリプトを、頁に入れない（YouTube の操作用のスクリプトも入れない）。
- 保存は `localStorage` の `noah-clips-v1` だけ。Noah の API を呼ばない。
- 相手から来た文（題・作った人の名前）は、文字としてだけ出す。oEmbed の `html` は使わない。

## 確かめ

1. `node --experimental-strip-types --test tests/noah-clip-menu.test.mjs` が通る（URL の全部の形、章の読み取り、同じ日は同じ順・日が変わると順が変わる、前の日と同じ 1 本目を避ける、合計が長さを超えない、最後の 1 本を切る、棚の違う動画が入らない、保存の形が違う物を捨てる）。
2. `npm run typecheck`・`npm run lint:product`・`npm test`・`npm run verify`。
3. 実際のブラウザーで、390 px と 1280 px。YouTube の動画を 3 本足し、今日の分を組み、1 本目が決めた所から始まり、時間が来て 2 本目へ進む事を確かめる。「エラー 153」が出ない事を確かめる。上の「確かめていない事」の 3 つの結果を、設計に書く。

## 後の段（この票では作らない）

- 拡張の「この動画を、今日の分に足す」（[task 260](260-noah-deep-bridge.md) の渡しに、種類 `clip` を足す）。
- インスタの DM で送った投稿から足す（[task 231](231-noah-sns-first-step.md) の後）。
- 作った順番表を、人に渡す。料理用などへの作り変えを、Eve の相談へ渡す。
