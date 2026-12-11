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

## 実装の指示（2026-12-11。実装する人が、この票と設計だけで進められるように書いた）

読む人は、これまでの会話を見ていない前提である。全体の引き継ぎは [docs/noah/deep-bridge-handover-20261211.md](../../docs/noah/deep-bridge-handover-20261211.md)（6 章の B と、7・8 章）。

### 最初に読む物（この順で）

1. `AGENTS.md` と `CLAUDE.md`（特に AGENTS の 9 章「画面を作る時」）。
2. 設計 [docs/services/noah-clip-menu.md](../../docs/services/noah-clip-menu.md) と、この票の上の節（式・画面・守る事・確かめ）。
3. 同じ日に、同じ作りで作った頁（見本にする）: `app/noah/deep/page.tsx`・`components/noah-deep-bridge.tsx`・`components/noah-deep-bridge.module.css`・`components/noah-unified.module.css`・`components/noah-locale.tsx`（`NoahText` と、`useNoahLocale` の `t()`）。
4. 式と試験の書き方の見本: `lib/noah-deep-terms.ts`・`tests/noah-deep-terms.test.mjs`・`lib/noah-handoff.ts`。
5. `design/references/README.md`（今ある値と、共通の部品を使う。新しい色・書体を足さない）。
6. `services/sky-web/main-page-policy.mjs`（`MAIN_PAGE_PATHS`）と `lib/noah-share-metadata.ts`（`/noah/deep` をどう足してあるかを見て、同じ形で足す）。

### 作る・変えるファイル（これ以外は、変えない）

- 新しく作る: `lib/noah-clip-menu.ts`・`tests/noah-clip-menu.test.mjs`・`app/noah/clips/page.tsx`・`components/noah-clip-menu.tsx`・`components/noah-clip-menu.module.css`。
- 足すだけ: `lib/noah-share-metadata.ts`（path の型に `'/noah/clips'`）、`services/sky-web/main-page-policy.mjs`（`MAIN_PAGE_PATHS` に `'/noah/clips'`）、`data/repo-areas.json`（noah の話題に `{ "id": "clips", "name": "今日の分（保存した動画を、今日やる分に組む）", "words": ["clip", "clips"], "design": ["docs/services/noah-clip-menu.md"] }`）。
- 取り直す: `data/web-security-response-current.json`（下の「確かめ」の 4）。
- 記録: `CHANGELOG.md` の先頭、`docs/products/noah.md` の「新しい記録」、`codex/tasks/00-index.md` の 262 の行、`docs/services/noah-clip-menu.md` の最後に足す「## 4. 実装で確かめた事」、`docs/noah/deep-bridge-mechanisms-20261211.md` の 5 章の表の最後の行（「今日の 15 分」を「作った物」の欄へ移す）。
- `scripts/noah-prod-check.mjs` は、頁の一覧を `app/noah` から自動で集めるので、変えなくてよい。頁の一覧と合わせている試験が落ちた時だけ、`/noah/deep` の時と同じ形で足す（今ある確かめの意図を、弱めない）。

### 決まり（必ず守る）

1. 式（`lib/noah-clip-menu.ts`）は、この票の「式」の節のとおり。通信・保存・時計を、自分で持たない（`day` と保存先は、呼ぶ側が渡す）。`node --experimental-strip-types` で、そのまま読める書き方にする（`enum`・`namespace`・引数の `private` を使わない。読み込みは `./x.ts` と拡張子を書く）。
2. **動画・音声を保存しない。** 外へ取りに行くのは、YouTube の題名を読む口（`https://www.youtube.com/oembed?url=…&format=json`）だけで、本人が「足す」を押した時だけ。`fetch` は `credentials: 'omit'`・`referrerPolicy: 'no-referrer'`・`redirect: 'error'`、8 秒で打ち切る。返った `title` と `author_name` だけを、文字として使う（`html`・`thumbnail_url` は使わない）。
3. **外のスクリプトを、頁に入れない。** 再生は `<iframe>` だけ。`referrerPolicy="strict-origin-when-cross-origin"`・`allow="autoplay; encrypted-media; picture-in-picture"`・`title`（動画の題）を付ける。`loading="lazy"` は付けない。枠の上に物を重ねない。枠の URL は `noahClipEmbedUrl` が作った物だけ。
4. **保存は `localStorage` の `noah-clips-v1` だけ**（読む時・書く時は `try/catch`。形が違う物は捨てる）。Noah の API（`/api/…`）を、この画面から呼ばない。動画の URL を、`/noah/clips` の URL（`?` や `#` の後ろ）に載せない。`console` に出さない。
5. 相手から来た文（題・作った人の名前）は、文字としてだけ出す。`dangerouslySetInnerHTML` を使わない。「リンクで開く」の動画のリンクは、本人が貼った `https:` の URL だけ（`target="_blank" rel="noopener noreferrer"`）。
6. **時間は、Noah の側で数える。** 1 本ごとに、決めた長さ（秒）の時計を進め、0 になったら次へ進む。「止める」で時計が止まり、「続ける」で進む。「次へ」「もう一度」。頁が見えなくなった時（`visibilitychange`）は、時計を止める。動きを減らす設定の時は、動きを止める。
7. 画面の文は、この票の「画面」の節の文を、そのまま使う（`NoahText` か `t()` を通す。訳は足さない。最初は日本語だけ）。票に無い短い文（ボタンの名前など）は、やさしい日本語で決めて、PR に全部書く。
8. 押す所は、縦横 44 px 以上。390 px と 1280 px で、横にはみ出さない。様子が変わる所は `aria-live="polite"`。見た目は `components/noah-unified.module.css` の組を使い、足りない物だけを自分の `.module.css` に書く。色は `var(--noah-theme-…)`。**「保存した動画 N 本 → 今日の M 分（K 本）」と、今の番号（2 / 5）と、残りの時間が、一目で分かる事**が大事である。
9. 身元の情報（メールアドレスや、作り物の名前）を、外へ送る通信に付けない。本物の口へたずねるのは、全部で 3 回まで（くり返す確かめは、`page.route` で偽の応答を返す）。
10. 依存を足さない。`toolkits/`・`archive/`・`docs/evidence/` を触らない。試験を消さない・ゆるめない。
11. コードの中の説明は、日本語で、今あるファイルと同じ調子で書く。

### 確かめ（全部やって、結果を PR に書く）

1. 式の試験と、型・書き方。

```sh
node --experimental-strip-types --test tests/noah-clip-menu.test.mjs tests/main-page-policy.test.mjs
NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit -p tsconfig.json
npx oxlint lib/noah-clip-menu.ts tests/noah-clip-menu.test.mjs app/noah/clips components/noah-clip-menu.tsx
npm run map:sync && npm run map:check
```

2. 実際のブラウザーで開く（390 × 844 と 1280 × 900）。サーバーは `npm run dev -- --port 3220`（立つまで 1 分ほど。終わったら、自分が立てたサーバーを、プロセスの番号で止める）。Playwright は `/opt/npm-tools/node_modules/playwright`、`chromium.launch({ proxy: { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' } })`。頁を開く時は `waitUntil: 'domcontentloaded'` の後、欄が出るのを待つ（`networkidle` は、終わらない）。台本と画面の写真は、Git の外に置く。
   1. `/noah/clips` が開く。横のはみ出しが 0。見えている押す所で、44 px より小さい物が 0。画面の誤り（コンソールの error）が、この頁の物は 0。
   2. YouTube の URL を 3 本足す（`watch?v=`・`youtu.be/`・`shorts/`）。`t=90` が「始め 1:30」になる。YouTube でない `https:` の URL は「リンクで開く」になる。`http:` や `javascript:` は断る。
   3. 棚を選び、今日の分（5 分）を組むと、順番表が出る。合計が 5 分を超えない。頁を読み込み直しても、一覧が残る。同じ日は、同じ順。
   4. 「始める」で、枠が出る。枠の `src` の host と `start`・`end` が、順番表と合う。枠に `referrerpolicy="strict-origin-when-cross-origin"` がある。
   5. 時計: 使う所を 0:00〜0:06 にして、6 秒で次へ進む事を確かめる。「止める」「続ける」「次へ」「もう一度」。最後に「今日の分、おわり」。
   6. 通信の一覧に、`/api/` への通信で、動画の URL を含む物が無い。頁の URL に、動画の URL が無い。頁の一番上の画面に、外のスクリプトの読み込みが無い。
   7. 画面の写真を、390 と 1280 で、開いた直後・動画を足した後・再生中、の 6 枚以上残し、**自分で見て**、崩れ・重なり・読みにくい所を直す。
3. 本番用に組み立てた物で、頁が開く事（公開する頁の一覧に足し忘れると、本番で 404 になる）。手順は、引き継ぎ書の 7 章の表の 1 行目と同じ（`npm run build` → 手元の本番用サーバー）。`curl -s -o /dev/null -w "%{http_code}" http://127.0.0.1:8787/noah/clips` が 200。
4. 3 のサーバーが立っている間に、画面の応答の実測の記録を取り直す: `node scripts/check-web-security-response.mjs http://127.0.0.1:8787 --record-local-production`。その後 `node scripts/check-release-readiness.mjs` が、誤り無く終わる。
5. `npm run lint:product` と、全部の試験と、`npm run verify`（止まる所と、残りの回し方は、引き継ぎ書の 6 章の A-3 と同じ）。

### 先に決めておいた判断

| 起きた事 | する事 |
| --- | --- |
| 本物の YouTube の枠が、作業場のブラウザーで流れない（画面の無いブラウザーは、動画を流せない事がある。中継が止める事もある） | 枠の `src`・属性・時計の動きまでを確かめる。「流れるかは、この作業場では確かめられなかった」と、設計の 4 章と PR に書く。ノエルが自分の端末で確かめる事の一覧に入れる |
| 実際のブラウザーで「エラー 153」が出る | 枠に `referrerpolicy` の属性が付いているかを確かめる。付いていても出る時は、枠の host を `www.youtube.com` に替えて試す。替えた時は、`noahClipEmbedUrl` と試験と、設計の文を合わせる |
| `end` を付けても、動画が止まらない | 時計は Noah の側で数えているので、時間が来たら、枠の `src` を次の動画に替える。それで足りる。設計の 4 章に書く |
| スマホで、2 本目から自動で流れない | 枠の下に「流れない時は、枠の中の再生を押してください。」を出す。確かめられない時は、「確かめていない」と書く |
| 題名を読む口が、失敗する・遅い | 誤りとして大きく出さない。本人が題を書く欄を出す（初めの値は、動画の番号） |
| 同じ動画（同じ番号・同じ使う所）を、2 回足した | 足さずに「もう入っています。」を出す |
| 200 本を超えて足そうとした | 足さずに「200 本までです。使わない動画を外してください。」を出す |
| 棚の名前を足す | 最初の版に入れる。20 字まで・12 個まで。同じ名前は足さない |
| 「済んだ日」の記録（`done`） | 今日の分を最後まで流した時に、日付（端末の時刻帯の `YYYY-MM-DD`）と棚を入れる。90 日より古い物は、読む時に捨てる。日付は `lib/noah-deep-cite.ts` の `noahDeepDay(Date.now())` を使ってよい |
| 説明の文から、章が 3 行以上取れない | 「章が見つかりませんでした。始めと終わりを、自分で入れてください。」を出す |
| インスタ・TikTok・X の URL | 「リンクで開く」として持つ（設計の 2 章） |
| ノエルが「今日の分は作らない」と言った | そこで止める。作りかけは、PR を下書きのまま残し、どこまで作ったかを PR に書く |

### ブランチと PR

- PR #258（奥の入口）が、まだマージされていない時: `claude/noah-deep-bridge-20261211` から `claude/noah-clip-menu-20261211` を切る。PR の base は `claude/noah-deep-bridge-20261211`。#258 がマージされたら、base を `main` に変える。
- もうマージされている時: 最新の main から切る。PR の base は `main`。
- マージは、ノエルが「マージして」と言った時だけ。

### 終わったと言える条件

上の「確かめ」の 1〜5 が、全部「通った」か、「できなかった（理由）」で埋まっている。`/noah/clips` が、手元の本番用サーバーで 200。記録（`CHANGELOG.md`・`docs/products/noah.md`・作業票の一覧・設計の 4 章）が書いてある。PR の本文に、作った物・確かめた結果・確かめていない事・ノエルが自分の端末で確かめる事が書いてある。
