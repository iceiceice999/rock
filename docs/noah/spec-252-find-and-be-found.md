# 仕様書 252 — 段 3「探す・見つけてもらう」

2026-12-11。元は [Noah 改善案](improvement-proposal-20261211.md) の段 3。作業票は [codex/tasks/252-noah-find-and-be-found.md](../../codex/tasks/252-noah-find-and-be-found.md)。段 1 は [仕様書 250](spec-250-first-look.md)、段 2 は [仕様書 251](spec-251-first-result.md)。

設計は Claude（Fable）、実装は別の担当（Opus）です。実装する人は、自分の章と、0 章・7 章だけを読めば作れます。

## 0. この段で変える事と、変えない事

### 変える事（改善案の番号）

| 番号 | 変える事 | 章 | 担当 |
| --- | --- | --- | --- |
| C1 | 検索を、言葉が全部当たる物だけではなく、近い順に返す。0 件にしない | 1 章 | J |
| C1 | 一覧の全部の Agent に、日本語の「検索の言葉」を付ける | 1 章・5 章 | J（読む所）・T（言葉を書く） |
| B3 | 日本語で開いた人には、ほかの国・ほかの言葉だけに向けた物を、後ろへ回す | 1 章 | J |
| C3 | 検索欄の下の候補を、入れた言葉に合わせる | 2 章 | J |
| A4・E1 | ホームの最初の 20 枚と、Agent の詳細の本文を、サーバー側で描いて HTML に入れる | 3 章 | L |
| E2 | 頁の種類を機械に伝える印（構造化データ）を足す | 3 章・4 章 | L（詳細）・M（Blog・使い方） |
| E3 | `?package=`・`?pack=`・`?revenueAgent=` で開く詳細に、固有の題名を付ける | 3 章 | L |
| E4 | `/llms.txt` を置く | 4 章 | M |
| E5 | サイトマップに、更新した日を入れる | 4 章 | M |
| F4 | 軽くする（言葉のファイルを分ける、急がない通信を後に回す、利用状況の頁のずれを無くす） | 6 章 | N |

### この段で作らない物と、その理由

- **端末やサーバーで動かす、意味の近さのモデル（ruri-v3-30m）による検索。** 改善案の C1 は、このモデルで一覧の全部を探す案でした。調べた結果、今の仕組みでは動かす場所がありません。サーバー（Cloudflare Workers）は、37MB のモデルを読み込んで動かす形になっていません。端末で動かすには、モデルと言葉の表（合わせて 44MB）を配る置き場が要り、検索欄を初めて使う時の読み込みが重くなります（`lib/noah-need-embed.ts` の冒頭。task 176 は「端末へは自社の置き場から配る」と決めているが、置き場はまだ無い）。
  代わりに、**一覧の全部の Agent に、人が検索で入れそうな日本語の言葉を、前もって書いて付けます**（5 章）。言葉を書くのは Claude（Opus）で、Agent の名前と説明だけを読んで書きます。検索の時は、モデルを動かさず、言葉の当たり方に点を付けて並べます。「献立」「議事録」のような日本語で、英語の説明しか無い Agent が当たるようになります。モデルを動かす場所ができた時は、1 章の点の式に、意味の近さの点を足せる形にしておきます。
- **図解の表紙の公開（task 131）。** 生成を流す事、本番の D1 に列を足す事、200 件の審査が要ります。本番の D1 は、本人が自分の言葉で「流して」と言うまで流しません（`AGENTS.md` §6）。
- 本番の D1 の migration。1 つも足しません。

### 担当と持ち場

J・L・M・N は、同時に進められます。T（10 人）は、コードを書かず、言葉だけを書きます。

| 担当 | 持ち場（さわってよいファイル） |
| --- | --- |
| J（探す・並び） | `lib/noah-search-score.ts`（新規）、`lib/noah-search-tags-ja.ts`（新規）、`lib/noah-agent-directory.ts`、`lib/noah-agent-directory-api.ts`、`lib/noah-agent-directory-server.ts`、`lib/noah-search-terms.ts`、`lib/noah-need-concepts.ts`、`components/noah-global-search.tsx` とその CSS、`components/noah-search-near.tsx`、`components/noah-search-empty.tsx`、`lib/noah-i18n-search-near.ts`、新しい試験、J が直す必要のある今の試験 |
| L（サーバー側で描く） | `app/noah/page.tsx`、`app/noah/ready/agent/page.tsx`、`app/noah/discover/agent/page.tsx`、`components/noah-home.tsx`、`components/noah-pin-home.tsx`、`components/noah-pin-grid.tsx`、`components/noah-howto-card.tsx`、`components/noah-ready-detail.tsx`、`components/noah-discovery-detail.tsx`、`lib/noah-home-first-page.ts`（新規）、`lib/noah-structured-data.ts`（新規）、`lib/noah-share-metadata.ts`、`lib/noah-agent-share.ts`、`lib/noah-i18n-server-first.ts`、新しい試験、L が直す必要のある今の試験 |
| M（見つけてもらう） | `app/llms.txt/route.ts`（新規）、サイトマップを作っているファイル（`app/noah/sitemap.ts`、`services/sky-web/main-page-policy.mjs`、Agent の詳細の URL を足している所）、Blog・使い方・ガイドの頁（`app/noah/blog/**`、`app/noah/help/page.tsx`、`app/noah/guides/**`、`components/noah-editorial.tsx`）、`scripts/noah-prod-check.mjs` とその部品、新しい試験、M が直す必要のある今の試験。構造化データを作る関数は、L の `lib/noah-structured-data.ts` に Claude が先に置いた形（何もしない関数）を呼ぶ。M が使う関数（`noahArticleJsonLd`・`noahHowToJsonLd`）の中身は、M が同じファイルに書く。L が使う関数（`noahSoftwareJsonLd`）は L が書く。同じファイルの違う関数なので、ぶつからない |
| N（軽くする） | `lib/noah-i18n-core.ts`（新規）、`lib/noah-i18n.ts`、`components/noah-locale.tsx`、言葉の表を作る script（新規 `scripts/build-noah-locale-tables.mjs`）と `package.json` の `predev`・`prebuild` の行、`components/noah-shell.tsx`、`components/use-noah-usage-meter.ts`、`components/noah-tiger-reward.tsx`、利用状況の頁の部品と CSS（`components/noah-usage*.tsx`）、`lib/noah-i18n.ts` を画面から直に読んでいる部品の import の行、新しい試験、N が直す必要のある今の試験 |
| T（検索の言葉を書く。10 人） | 済み（5 章）。もう頼まない |

誰もさわらない物（Claude が書く）: `CHANGELOG.md`、`docs/structure/07-decisions-from-minutes.md`、`codex/tasks/00-index.md`、`docs/products/noah.md`、`docs/noah/README.md`、`data/noah-search-tags-ja.json`、この仕様書と作業票。

### 先に置いてある仮の部品（つなぎ目）

| ファイル | 形 | 中身を作る人 | 呼ぶ人 |
| --- | --- | --- | --- |
| `components/noah-search-near.tsx` | `export default function NoahSearchNear({ query }: { query: string })`（「ぴったりの物は無く、近い物を出している」時に、カードの上に出す帯） | J | L（`noah-pin-home.tsx`） |
| `lib/noah-structured-data.ts` | `noahSoftwareJsonLd(...)`・`noahArticleJsonLd(...)`・`noahHowToJsonLd(...)`・`noahJsonLdScript(data)`（最後の 1 つは Claude が書いてある。`<` を逃がして、安全に `<script type="application/ld+json">` の中身にする） | L と M | L と M |
| 一覧の API の返事 | `near?: true`（1 章） | J | L |

## 1. 探す・並び（C1・B3。担当 J）

### 1.1 今

`lib/noah-agent-directory.ts` の `selectNoahDirectory` は、入れた言葉を語の組に分け（`lib/noah-search-terms.ts` の `noahSearchTerms`。日本語の語は、英語の語幹にも広げる）、**全部の組が当たる** Agent だけを残し、人気の順（`hot`）に並べます。当たり方の強さは見ません。そのため、次の事が起きます。

- 「英語を勉強したい」のように語が多いと、0 件になる。
- 「議事録」で、説明の中に 1 回だけ語が出る物（ポーランドの説教の書き起こし）が、1 位になる。
- 英語の説明しか無い Agent は、広げた語幹に当たらない日本語では、出ない。

### 1.2 検索の言葉（読む所）

`data/noah-search-tags-ja.json`（Claude が、担当 T の出力をまとめて置いた。**もう中身が入っている**: 一覧の 4,414 件のうち 3,720 件。残りの 694 件は、説明から使い道が読めなかったので、言葉が無い）:

```json
{ "schema": "noah-search-tags-ja/1", "source": "…", "agents": { "<id>": { "summary": "<その時の説明（英語の元の文）の SHA-256 の先頭 16 文字>", "tags": ["献立", "レシピ", "料理"] } } }
```

`<id>` は、カードの `feedbackId ?? id`。

新規 `lib/noah-search-tags-ja.ts`（サーバーだけで読む。`lib/noah-tool-summary-ja.ts` と同じ読み方）: `noahSearchTagsJa(id: string, summary: string): string | null` — その Agent の言葉を、空白でつないで返す。**説明が変わっていたら（指紋が違えば）`null`**（説明が変わった Agent に、古い言葉を当てない）。指紋の式は、`sha256Hex`（`lib/noah-connect-requirements.ts`）の先頭 16 文字。式が非同期なら、読み込みの時に 1 回だけ全部を計算して覚える形にするか、`node:crypto` を使わない同期の式（今あるハッシュの関数 `noahPinHash` では短すぎるので使わない）を選ぶ。**Workers で動く事**（`node:crypto` を直に import しない。今ある lib の書き方に合わせる）。

`lib/noah-agent-directory-server.ts` の `noahAgentDirectory` の最後（動画を付けている所）で、`entry.searchWords` に、この言葉を足す（段 2 で足した欄。小さな Agent の `searchWords` は、そのまま）。

### 1.3 点を付けて並べる（新規 `lib/noah-search-score.ts`。通信しない）

`noahSearchScore(groups, fields): { matched: number; score: number }`

- `groups` は `noahSearchTerms(query)` の結果（語の組の配列。空の組は数えない）。
- `fields` は、その Agent の文を 5 つに分けた物: `name`、`tags`（`searchWords`）、`summaryJa`、`summary`、`other`（提供元の名前と、用途の札）。全部、小文字にしておく。
- 組ごとに、当たった所のうち、いちばん重い所の点を足す: `name` 8、`tags` 6、`summaryJa` 4、`summary` 3、`other` 1。組が当たったかどうかは、今の `noahSearchMatcher` と同じ当て方（1 つの組の中の、どれかの語が入っている）。当て方の式が `noah-search-terms.ts` の中にあって外から使えない時は、組 1 つを当てる関数を、同じファイルから export して使う（当て方を 2 か所に書かない）。
- `matched` は、当たった組の数。`score` は、点の合計。
- 名前が、入れた言葉そのもの（前後の空白を取り、小文字にした物）と同じ時は、20 を足す。
- **英字と数字だけの短い語（4 字以下。LINE・PDF・API など）は、語の途中に当てない。** 前後が英字・数字ではない所（語の境目）でだけ当てる。理由: 「LINE」が「bellineai」「sharpest-line」に当たり、関係の無い物が 130 件出たため。今の `noahSearchMatcher` が、どう当てているかを先に読み、そうなっていなければ、この決まりを足す。日本語の語と、5 字以上の英字の語は、今の当て方のまま。

`selectNoahDirectory` を、次のように変える（検索している時だけ。検索していない時の動きは、変えない）。

1. 全部の Agent に点を付ける。
2. **全部の組が当たった物**を、点の高い順 → 今の並び（`order` が `hot` なら `hot`、`new` なら `createdAt`）→ `id` の順に並べる。
3. 2 が 1 つも無い時: **1 つ以上の組が当たった物**を、当たった組の数の多い順 → 点の高い順 → 今の並び、で並べる。この時、「近い物を出している」印を返す。上限は 60 件。
4. 2 も 3 も無い時: 空（0 件）。

返す形を変える必要がある（配列に加えて「近い物」の印）。`selectNoahDirectory` を呼んでいる所を、全部探して合わせる（`rg -n "selectNoahDirectory" lib app tests | cut -c1-200`）。呼ぶ側を変えたくない所のために、今の名前の関数は配列を返すままにし、新しい関数 `searchNoahDirectory(entries, source, query, order): { entries: DirectoryEntry[]; near: boolean }` を足して、一覧の API だけがそれを使う形でもよい。

一覧の API（`lib/noah-agent-directory-api.ts`）:

- 検索している時は、`rankNoahDirectory`（人気・新しさを混ぜる式）を通さない。**点の順を、そのまま使う**（今は、検索の結果も混ぜる式に通していて、当たりの強い物が後ろに回る事がある）。小さな Agent を前に置く決まり（段 2）は、そのまま。
- 「近い物」の時は、返事に `near: true` を足す。`fingerprint` は、今のとおり（並びの id の列）で足りる。
- 今ある、本人の興味の点（`noahDirectoryRecommendationScores`）は、検索している時は使わない。

### 1.4 文で入れた時（`lib/noah-search-terms.ts`）

「英語を勉強したい」「子どもの宿題を見てほしい」のような文を、語の組に分ける時に、意味の無い語を組にしない。

- まず、今の `noahSearchTerms` が、日本語の文をどう分けるかを読む（試験 `tests/noah-search-terms.test.mjs`）。
- 足す物: 助詞と、決まった言い回しを落とす（「を」「が」「に」「で」「と」「の」「は」「も」「へ」「から」「まで」、「したい」「してほしい」「がほしい」「を探して」「教えて」「ください」「について」「ための」「できる」「やり方」「方法」）。落とした後に語が 1 つも残らない時は、元の言葉を 1 つの語として使う。
- 分け方は、`Intl.Segmenter('ja', { granularity: 'word' })` が使える時は使い、使えない時は、今の分け方のまま。Workers と node の両方で `Intl.Segmenter` が使える事を、試験で確かめる（使えない環境では、今の動き）。
- 今ある試験の期待（語の広げ方）は、変えない。

### 1.5 国と言葉で、後ろへ回す（B3）

一覧の API で、**`lang === 'ja'` で、検索していない時**（`order === 'hot'`。ホームの既定、分野、接続できる）に、次の物を、並びの後ろへ回す（消さない。順番は、回した物どうしでは今のまま）。

- 名前と説明（`name`・`summary`・`summaryJa`）から読んだ国（`lib/noah-need-concepts.ts` の `noahRegions`）が 1 つ以上あり、その中に `jp` が無い物。
- 段 1 で作った `noahCardLanguages` が 1 つ以上の言葉を返し、その中に `ja` も `en` も無い物。

先頭の列（`data/noah-home-front.json`）と、小さな Agent は、回さない。検索している時は、回さない（探せば出る）。`lang` が `ja` 以外の時は、何もしない（その人の国が分からないため）。

国の決まり（`REGION_RULES`）に、足りない国を足す。段 1 で、スウェーデン・トルコ・スペイン・メキシコ・ケニア・ナイジェリアを足してある。本番の一覧の先頭 80 件で見つけた、まだ拾えていない物を足す: ポーランド（`pl` はある。「Polish」「ポーランド」「Catholic Sermons」のうち、国の名前の語だけ）、UAE（`ae` はある）、中国（`cn`: 「China」「Chinese」「中国」「mitbbs」は入れない。国の名前の語だけ）、フランス（`fr`）、オランダ（`nl`）、シンガポール（`sg`）、インドネシア（`id`）、タイ（`th`）、フィリピン（`ph`）、台湾（`tw`）、香港（`hk`）。**語の一部に当たる誤りに気を付ける**（「Thai」が「Thailand」以外に当たらない、「US」が「status」に当たらない。今ある規則の、語の境目の書き方に合わせる）。足した国ごとに、当たる例と当たらない例を、試験に 1 つずつ書く。

### 1.6 試験（新規 `tests/noah-search-score.test.mjs`・`tests/noah-directory-search.test.mjs`）

偽物の一覧で確かめる（今ある `tests/noah-agent-directory.test.mjs` と、段 1・2 の試験の作り方）。

1. 点: 名前に当たる物が、説明に当たる物より前。言葉（`tags`）に当たる物が、英語の説明に当たる物より前。
2. 「議事録」: 言葉に「議事録」がある Agent が、説明に 1 回だけ「transcript」がある Agent より前。
3. 「英語を勉強したい」: 0 件にならない。言葉に「英語」「勉強」がある物が 1 位。
4. 全部の組が当たる物が無い時: `near: true` が付き、当たった組の多い順。
5. 何も当たらない言葉（例「ぬるぽがっ」）: 0 件で、`near` は付かない。
6. 言葉の指紋: 説明が変わった Agent には、古い言葉が当たらない。
7. 後ろへ回す: `lang=ja` で、米国だけの物が、国を問わない物より後ろ。`lang=en` では、回さない。検索している時は、回さない。
8. 検索していない時の並びは、この変更の前と同じ（7 の「後ろへ回す」を除く）。
9. 今ある `tests/noah-search-terms.test.mjs` が、1 つも変えずに通る。
10. 「LINE」が、名前に「bellineai」「sharpest-line」を含む物に当たらず、「LINE Bot」「line」という名前の物に当たる。
11. `data/noah-search-tags-ja.json` の形: 全部の `tags` が 3〜8 個で、空白を含まない。`summary` が 16 字の 16 進の文字。

## 2. 検索欄の下の候補（C3。担当 J）

`components/noah-global-search.tsx`（373 行）を読む。今は、欄を開くと「あなたへのアイデア」と「Noahで人気」が、入れた言葉に関係なく同じ並びで出ます。

直した後:

- **入れる前**（欄が空）:
  - 「最近の検索」: 今ある、この端末の中の記録（`localHistory()`）を、新しい順に 5 つまで。記録が無い時は、この節を出さない。
  - 「こんな事を頼めます」: 今の時間に合う例を 4 つ。例を出す式は、願いの入口にある（`lib/noah-wish.ts` の `noahWishChips(now)`）。押すと、その言葉で検索する。日本語の表示の時だけ出す（例が日本語のため）。
  - 「Noahで人気」: **利用が 5 人以上の Agent だけ**を出す（段 1 の「5 人から」と同じ数。定数は、段 1 で `components/noah-agent-feedback.tsx` に置いた物を import する。import できない場所にある時は、同じ数を書き、コメントに元の場所を書く）。1 つも無い時は、この節を出さない。
  - 「あなたへのアイデア」は、出さない（中身が、入れた言葉にも本人にも関係が無かったため）。
- **入れている間**:
  - 1 つ目の節「すぐ答えられる小さな Agent」: 入れた言葉に当たる小さな Agent（`lib/noah-wish-cast.ts`。当て方は、段 1 の 0 件の画面と同じ関数）を 2 つまで。押すと `/noah?helper=<id>`。
  - 2 つ目の節: 今ある、打っている間の検索（`fetch('/api/noah/discover?…')`）の結果を、上から 5 つ。`lang` を付けて呼ぶ（段 2）。返事に `near: true` がある時は、節の見出しを「近い Agent」にする。
  - どちらも 0 の時: 「合う Agent は、まだありません。Enter で、ほかの探し方を出します。」と出す（Enter で、0 件の画面へ行く）。
- 打つたびに API を呼ぶ間隔（今ある待ち時間の定数 `NOAH_LIVE_SEARCH_DELAY`）は、変えない。
- キーボードの動き（上下で選ぶ、Enter で開く、Esc で閉じる）と、読み上げの印（`role`・`aria-*`）は、今の作りを保つ。節が増減しても、上下の移動が全部の候補を順に通る事を、試験で確かめる。

`components/noah-search-near.tsx`（「近い物を出している」時に、一覧の上に出す帯）: 「「{query}」にぴったりの Agent は、まだありません。近い物を出しています。」と、リンク 2 つ（「困りごとから選ぶ」「Eve に作ってもらう」。渡し方は、段 1 の `components/noah-search-empty.tsx` と同じ関数を使う。同じ事を 2 回書かず、`noah-search-empty.tsx` から、渡す所を小さな関数にして export する）。

試験: `tests/noah-global-search.test.mjs`（今ある物があれば足す。無ければ新規。今ある UI の試験の、部品を文字として読む作り方）。

## 3. サーバー側で描く（A4・E1・E2・E3。担当 L）

### 3.1 ホームの最初の 20 枚（A4）

今: `app/noah/page.tsx` は、中身を何も読まずに `<NoahHome>` を返します。カードは、ブラウザが `/api/noah/discover` を呼んでから出ます。段 2 で、保存先を待たずに描くようになったので、サーバーが返す HTML には、殻と、カードの形の枠が入っています。

直した後: サーバーが、最初の頁（20 枚）を読んで、`<NoahHome>` に渡す。HTML に、20 枚のカード（名前・説明・リンク）が入る。

新規 `lib/noah-home-first-page.ts`（サーバーだけ）:

- `noahHomeFirstPage(request: { cookie: string | null; url: string }): Promise<{ key: string; page: Page } | null>`
- 中で、一覧の API の関数（`createNoahDirectoryApi({...noahPinsDependencies(), directory: noahAgentDirectory})`。`app/api/noah/discover/route.ts` と同じ組み立て）を、**通信せずに直に呼ぶ**。渡す `Request` は、`/api/noah/discover?q=&source=&order=hot&cursor=0&firstJobs=1&homeVideos=1&lang=ja` に、来た人の `cookie` を付けた物。`key` は、`components/noah-pin-home.tsx` が同じ条件で作る `key` と、1 字も違わない事（`key` を作る式を、`noah-pin-home.tsx` から小さな関数にして export し、両方で使う）。
- **言葉は `ja` で読む。** サーバーは、その人が選んだ言葉を知らない（言葉は、ブラウザの保存先にある）。ブラウザ側で言葉が `ja` 以外に決まった時は、`key` が変わり、今のとおり読み直す。
- **登録なしの人（`cookie` に Noah の保存先の印が無い人）の頁は、60 秒、使い回す。** このファイルの中の変数に、読んだ時刻と結果を持つ。印の名前は、`lib/noah-browser-session.ts` の `hasCookie` が見ている名前を読む（その関数を使えるなら使う）。
- **保存先のある人の頁は、使い回さない。** その人の一覧を読む（非表示にしたカード・保存に合わせた並びのため）。
- **待つ上限は 1,200 ミリ秒。** 超えたら `null` を返す（`Promise.race`）。読めなかった時（503 など）も `null`。`null` の時、画面は今のとおり、ブラウザが API を呼ぶ。
- 返事が 200 でない時、`items` が配列でない時も `null`。

`app/noah/page.tsx`: `headers()`（`next/headers`）から `cookie` を読み、**一覧を出す時だけ**（`package`・`model`・`pack`・`revenueAgent`・`tab=tools`・`wish`・`helper`・`q`・`collectionSource`・`collectionTopic` が無い時）、`noahHomeFirstPage` を呼ぶ。結果を `<NoahHome initialPage={…}>` に渡す。

`components/noah-home.tsx` → `components/noah-pin-home.tsx`: 新しい引数 `initialPage?: { key: string; page: Page }`。

- `state` の最初の値を、`initialPage`（`key` が今の `key` と同じ時）にする。同じ時は、**最初の `fetch` をしない**（`useEffect` の中で、`state?.key === key && state.page` が最初から入っていて、`attempt === 0` の時は呼ばない）。
- 続きの頁（`more()`）、非表示、保存は、今のとおり動く。登録なしの頁から始まった時の `ownerScope` の受け取り（段 2 の `?scope=1`）も、そのまま働く。
- サーバーで描く時と、ブラウザで最初に描く時で、同じ HTML になる事。スマホかどうか（`phone`）は、サーバーでは分からず `false` で描く。**スマホの格子と PC の格子で、カードの並びの HTML が同じになっている事を確かめる**（違う所が、表示の設定のボタンの置き場所だけなら、よい。カードの `<li>` の数や順が違う時は、最初の描き方をそろえる）。
- 使い方のカード（段 1 の `components/noah-howto-card.tsx`）: サーバーが cookie `noah_howto` を読み、**無い時だけ** `initialHowto={true}` を渡す。`useNoahHowtoCard(initial?: boolean)` に引数を足し、`initial === true` の時は、最初から `show: true` で描く（サーバーとブラウザで同じ）。ブラウザで描いた後に `noah_howto=seen` を書く動きは、今のまま。`initial` が無い時（ほかの画面）は、今の動き。

確かめ方（6.5 と同じ仕掛け）: 手元の D1 は空なので、`noahHomeFirstPage` は `null` を返す。それで「`null` の時に今のとおり動く」事は確かめられる。**カードが HTML に入る事**は、試験で確かめる: `noahHomeFirstPage` の中の「API の関数を呼ぶ所」を、引数で差し替えられる形にし（`deps.api`）、偽物の API で、`key` と `page` が返る事、60 秒の使い回し、保存先のある人は使い回さない事、1,200 ミリ秒で `null` になる事を確かめる。`NoahPinHome` に `initialPage` を渡して `renderToString` した HTML に、カードの名前が入っている事を、今ある UI の試験の作り方（部品を node で描く台があれば、それを使う。無ければ、`react-dom/server` で描ける範囲の部品だけ）で確かめる。描けない時は、開発サーバーで、`noahHomeFirstPage` を一時的に見本の 20 枚（`/tmp/claude-0/s/526911486087/scratchpad/stage2/discover-page0.json`）を返す形に差し替えて `curl` し、確かめた後で差し替えを戻す（差し替えを残さない。報告に書く）。

### 3.2 Agent の詳細の本文（E1）

今: `app/noah/ready/agent/page.tsx` と `app/noah/discover/agent/page.tsx` は、題名と説明（`generateMetadata`）を作るために、サーバーで Agent を読んでいます（`publicNoahShareAgent`）。本文（`<NoahReadyDetail>`・`<NoahDiscoveryDetail>`）は、ブラウザが API を呼んでから描くので、HTML には入りません。

直した後: 2 つの頁で、ブラウザが最初に呼んでいる API（`components/noah-ready-detail.tsx`・`noah-discovery-detail.tsx` の中の最初の `fetch` を読む）と同じ中身を、サーバーが読んで、最初の値として渡す。

- 3.1 と同じやり方: API の関数を、通信せずに直に呼ぶ。待つ上限 1,200 ミリ秒。超えたら渡さない（今のとおり、ブラウザが呼ぶ）。
- **登録なしの人として読む**（cookie を付けない）。理由: 詳細の本文（名前・説明・道具の一覧・使い方）は、誰が開いても同じ。本人の物（つながっているか、保存しているか、王冠）は、今のとおり、ブラウザが後から読む。サーバーが返す HTML に、本人の物を入れない。
- 部品は、最初の値がある時、「読み込み中」を出さずに本文を描く。その後、今のとおりブラウザが API を呼び、本人の物を足す（本文は同じなので、画面は動かない）。
- 同じ Agent の読み込みを、題名（`generateMetadata`）と本文で 2 回しない（React の `cache` か、頁の中で 1 回読んで両方に渡す形）。
- HTML に入る物: Agent の名前、説明（日本語の 1 行があれば、それも）、提供元、道具の一覧（人の言葉の名前と 1 行。段 2）、使い方の 3 行、配布元の URL。

### 3.3 構造化データ（E2 の詳細の分）

`lib/noah-structured-data.ts` の `noahSoftwareJsonLd(agent)` を書く。Agent の詳細の 2 つの頁で、`<script type="application/ld+json">` を 1 つ出す（`noahJsonLdScript` を通す）。

```json
{ "@context": "https://schema.org", "@type": "SoftwareApplication", "name": "…", "description": "…", "applicationCategory": "…", "operatingSystem": "Web", "url": "https://avoado.si/noah/ready/agent?id=…", "provider": { "@type": "Organization", "name": "…" }, "offers": { "@type": "Offer", "price": "0", "priceCurrency": "JPY" } }
```

- `offers` は、**無料だと確かに分かる時だけ**出す（値段の欄がある Agent で、0 の時。値段が分からない時は、`offers` を出さない。分からない事を書かない）。
- `aggregateRating`（評価）は、出さない（利用が少なく、数が意味を持たないため。段 1 の「5 人から」と同じ考え）。
- `applicationCategory` は、分野の札（`NOAH_PIN_TOPIC_LABELS` の英語にした物。表を 1 つ書く: dev → DeveloperApplication、money → FinanceApplication、learn → EducationalApplication、life → LifestyleApplication、media → MultimediaApplication、work → BusinessApplication、そのほか → UtilitiesApplication）。
- 説明は 300 字まで。

### 3.4 `?package=`・`?pack=`・`?revenueAgent=` の題名（E3）

今: この 3 つで開く詳細は、`/noah` の頁なので、題名が「Noah — Agentストア」のままです。

`app/noah/page.tsx` の `metadata` を `generateMetadata({ searchParams })` にする。

- `pack=revenue`: 題名「収益業務パック — Noah」。説明は、今あるカードの説明の文（`components/noah-revenue-pack.tsx` の文を、定数にして両方で使う）。
- `revenueAgent=<id>`: `/api/noah/combinations` が返す一覧（サーバーの関数を直に呼ぶ）から、その `id` の `title` と `summary`。無い `id` は、今の題名。
- `package=<key>`: パッケージの登録（`skyToolPackageStore(database()).listRegistry(...)` か、1 つを読む関数。`components/sky-marketplace.tsx` が呼ぶ API の先を読む）から、名前と説明。読めない時は、今の題名。購入テスト（`AKIRA_DEMO_PACKAGE`）は、`robots: { index: false }` を付ける。
- どれも、`alternates.canonical` に、その URL（余分な引数を落とした形）を入れる。`noahShareMetadata` の今の形（共有の画像など）に合わせる。
- 待つ上限は 800 ミリ秒。超えたら、今の題名。

### 3.5 試験

`tests/noah-home-first-page.test.mjs`、`tests/noah-structured-data.test.mjs`（`</script>` を含む名前でも、HTML が壊れない。値段が分からない時に `offers` が無い）、`tests/noah-home-metadata.test.mjs`（3 つの題名。無い `id` は今の題名）。今ある `tests/noah-ready-ui.test.mjs`・`tests/noah-sitemap-agents.test.mjs` の、落ちる数が増えない。

## 4. 見つけてもらう（E2 の残り・E4・E5。担当 M）

### 4.1 `/llms.txt`（E4）

新規 `app/llms.txt/route.ts`（`GET`。`Content-Type: text/plain; charset=utf-8`、`Cache-Control: public, max-age=3600`）。サイトの根（`https://avoado.si/llms.txt`）で開く事を、開発サーバーで確かめる。根の頁の決まり（`services/sky-web/main-page-policy.mjs` や、中継の決まり）が、知らない path を 404 にしている時は、その表に `/llms.txt` を足す。

中身（Markdown の形。llmstxt.org の書き方: 1 行目に `# 名前`、次に `> 短い説明`、その後に節とリンク）。**書く事は、今の画面と文書で確かめられる事だけ**（`README.md` の Noah の節、`app/noah/help/page.tsx` の「はじめての流れ」）。数（Agent の数など）は、変わるので書かない。

```
# Noah

> Noah は、AI の Agent を見つけて、つないで、仕事を頼み、成果を受け取るストアです。avokado が運営しています。登録なしで、一覧と Agent の詳細を読めます。

## 読む所
- [Agent の一覧](https://avoado.si/noah): …
- [使い方](https://avoado.si/noah/help): 見つける・接続する・頼む・受け取るの 4 つの流れ
- [困りごとから選ぶ](https://avoado.si/noah/pain): …
- [学ぶ](https://avoado.si/noah/learn): …
- [ガイド](…): 今ある 4 本を、題名と 1 行で（`lib/noah-storefront.ts` の `NOAH_STORE_GUIDES` を読む）
- [ブログ](https://avoado.si/noah/blog)

## URL の形
- Agent の詳細（Noah の中で頼める物）: https://avoado.si/noah/ready/agent?id=<id>
- Agent の詳細（外で見つかった物の紹介）: https://avoado.si/noah/discover/agent?id=<id>
- 検索: https://avoado.si/noah?q=<言葉>
- サイトマップ: <今あるサイトマップの URL>

## 使う時の決まり
- 利用規約: https://avoado.si/noah/terms
- Agent の説明は、提供者が書いた物と、Noah が書き直した物があります。提供者の原文は、詳細の「操作の流れと道具」にあります。
```

英語の節（`## In English` の下に、同じ中身を短く）も付ける。URL は、定数 `NOAH_PUBLIC_ORIGIN` から作る。ガイドの一覧は、コードの定数から作る（手で写さない）。

試験 `tests/noah-llms-txt.test.mjs`: 200、`text/plain`、1 行目が `# Noah`、ガイドの数だけリンクがある、全部の URL が `NOAH_PUBLIC_ORIGIN` で始まる。

### 4.2 サイトマップの更新した日（E5）

本番のサイトマップには、980 の URL（うち Agent の詳細が 962）が載っています。まず、どのファイルが作っているかを探す（`app/noah/sitemap.ts` は、決まった頁の一覧だけ。Agent の詳細を足している所は、`tests/noah-sitemap-agents.test.mjs` が読んでいるファイル）。

- Agent の詳細の URL に、`lastModified` を足す。値は、その Agent を最後に確かめた時刻（`DirectoryEntry.observedAt`）。0 や未来の時刻の時は、付けない。
- 決まった頁（ホーム・使い方・ガイドなど）には、付けない（正しい日付の元が無いため。うその日付を書かない）。Blog の記事は、記事の日付（`lib/noah-editorial.ts` の記事の欄）がある時だけ付ける。
- 試験に、`lastModified` がある事・無い事の両方を足す。

### 4.3 Blog と使い方の構造化データ（E2 の残り）

- Blog の記事（`app/noah/blog/[slug]/page.tsx`）: `noahArticleJsonLd(article)` → `BlogPosting`（`headline`・`description`・`datePublished`・`author`・`url`・`inLanguage`）。記事の欄に無い物は、出さない。
- 使い方（`app/noah/help/page.tsx`）: `noahHowToJsonLd(steps)` → `HowTo`（`name`「Noah の使い方」、`step` に 4 行。文は、頁が出している文と同じ定数から作る）。
- どちらも、`noahJsonLdScript` を通して `<script type="application/ld+json">` を出す。

### 4.4 本文が HTML に入っている事の確かめ

段 2 で、ガイド・Blog・使い方は、保存先を待たずに描くようになりました。開発サーバーで、次の頁を `curl` し、HTML に本文（見出しと、最初の段落の文）が入っている事を確かめる: `/noah/help`、`/noah/guides/how-to-use-noah`、`/noah/guides/claude-mcp`、`/noah/guides/agent-gif`、`/noah/guides/eve-workshop`、`/noah/blog`、Blog の記事 1 本、`/noah/learn`、`/noah/pain`、`/noah/terms`。**入っていない頁があれば、その部品が、ブラウザでしか描かない作り（`dynamic(..., { ssr: false })`、`useEffect` の後でだけ中身を出す）になっている所を直す。** 直せない理由がある時（ブラウザの保存先が無いと描けない）は、報告に書く。

### 4.5 本番の検査に足す（`scripts/noah-prod-check.mjs`）

1. **JavaScript なしで読める**: Agent の詳細（接続できる物 1 つ、外で見つかった物 1 つ。一覧の API の最初の頁から選ぶ）と、`/noah/help` を、JavaScript を止めた頁（Playwright の `javaScriptEnabled: false`）で開き、名前と説明の文が見える事。見えなければ、画面の誤り。
2. **HTML に説明が入っている**: 同じ 2 つの詳細を `fetch` し、HTML の文字に、Agent の説明の最初の 20 字が入っている事。
3. **`/llms.txt` が 200**。
4. **初回の通信量**: `/noah` を新しいブラウザで開き、最初のカードが見えるまでに受け取った量の合計。0.6MB を超えたら、「重い」として別に数える（検査全体は落とさない）。
5. 構造化データ: 詳細の HTML に `application/ld+json` が 1 つあり、JSON として読める。

## 5. 検索の言葉を書く（C1 の中身。担当 T。10 人）

**この章の作業は、2026-12-11 に済んでいます**（10 人が書き、`data/noah-search-tags-ja.json` にまとめた）。一覧が増えた時に、同じ決まりで足せるように、決まりを残します。

T は、コードを書きません。渡された入力ファイル（1 人 約 440 個の Agent）を読み、1 つの出力ファイルを書きます。

- 入力（1 行に 1 つ）: `{"id":"project-…","name":"…","summary":"<英語の説明>","summaryJa":"<日本語の 1 行。無い時は null>","topic":"…"}`
- 出力（1 行に 1 つ。同じ順・同じ数）: `{"id":"…","tags":["献立","レシピ","料理","買い物"]}`
- `tags`: **日本の人が、この Agent を探す時に検索欄へ入れそうな日本語の言葉**を、4〜8 個。1 つの言葉は 2〜10 字。名詞か、短い言い方（「議事録」「家計簿」「英語 勉強」ではなく「英語」「勉強」を別々に）。
- 書く元は、`name`・`summary`・`summaryJa` だけ。**そこから読めない使い道を、足さない。** 米国の保険の Agent に「保険」は付けてよいが、「自動車保険の見積もり」のように、説明に無い事は付けない。
- その国・その言葉だけに向けた物には、国や言葉の名前を言葉に入れる（「アメリカ」「スペイン語」）。日本の人が、日本の物だと思って開かないようにするため。
- 開発者向けの道具には、開発者が入れる言葉を付ける（「API」「ドメイン」「DNS」「MCP」。英字のままでよい。英字は 2〜12 字）。
- 付けない言葉: 「AI」「Agent」「ツール」「便利」「無料」「おすすめ」のように、どの Agent にも当たる言葉。会社やサービスの名前（`name` に入っているため）。約束の言葉（「稼げる」「必ず」）。成人向けの Agent は、説明のとおりの、淡々とした言葉だけ。
- 何をする物か読めない Agent は、`"tags": []`。

## 6. 軽くする（F4。担当 N）

### 6.1 言葉のファイルを、言葉ごとに分ける

今: 画面の言葉は、`lib/noah-i18n.ts` の `NOAH_MESSAGES`（日本語の文を鍵に、en・zh-CN・ko・es・ar の 5 つの訳）にまとまっています。`components/noah-locale.tsx` が、これを丸ごと読むので、日本語だけを使う人も、5 言語の訳（まとめて 332KB）を、最初の画面で読み込みます。

直した後: **日本語の人は、訳を 1 つも読み込まない。ほかの言葉の人は、自分の言葉の訳だけを、後から読み込む。**

1. 新規 `lib/noah-i18n-core.ts`: 辞書を読まない部分を移す（`NOAH_LOCALES`・`NoahLocale`・`NOAH_LANGUAGE_NAMES`・`NOAH_LOCALE_KEY`・`resolveNoahLocale`、と、`noahTranslateWith(table, locale, source, values)` ― 今の `noahTranslate` の中身を、辞書を引数で受ける形にした物。数の入った文の決まり（`patterns`）と、`{name}` の差し込みも、ここ）。`table` の形は `Record<string, string>`（日本語の文 → その言葉の訳）。
2. `lib/noah-i18n.ts`: 今の export を、全部そのまま残す（試験とサーバーが使っている）。`noahTranslate(locale, source, values)` は、`NOAH_MESSAGES` から、その言葉の表を 1 回だけ作って覚え、`noahTranslateWith` を呼ぶ。**結果は、今と 1 字も変わらない事**（今ある試験が、そのまま通る）。
3. 新規 `scripts/build-noah-locale-tables.mjs`: `lib/noah-i18n.ts` を読み（`node --experimental-strip-types`）、言葉ごとの表を、5 つのファイルに書く: `lib/generated/noah-locale-en.json`・`-zh-CN.json`・`-ko.json`・`-es.json`・`-ar.json`（`{ "日本語の文": "訳", … }`。訳が無い鍵は入れない）。`package.json` の `predev` と `prebuild` に、この script を足す（今ある `node scripts/generate-private-modules.mjs` の後ろ）。`pretest` と `pretypecheck` にも足す（型の検査と試験が、作った物を読むため）。作った物は Git に入れない（`.gitignore` に `lib/generated/noah-locale-*.json` を足す。今ある `generate-private-modules` の作る物の扱いを読み、同じにする。Git に入れる決まりになっていれば、入れる）。
4. `components/noah-locale.tsx`: `@/lib/noah-i18n` ではなく、`@/lib/noah-i18n-core` を読む。言葉が `ja` 以外に決まった時に、`import('@/lib/generated/noah-locale-<言葉>.json')` で、その言葉の表だけを読む（言葉ごとに、別の `import()` を書く。バンドラーが、5 つを別のファイルに分けられるように）。読み終わるまでは、日本語のまま出す（今も、サーバーが返す HTML は日本語で、ブラウザで言葉が決まってから切り替わる。動きは同じ）。読めなかった時は、日本語のまま。
5. **画面の部品が、`@/lib/noah-i18n` を直に読んでいる所を、全部探す**（`rg -n "from '@/lib/noah-i18n'" components app | cut -c1-200`、`from '../lib/noah-i18n'` の形も）。`'use client'` の部品が `noahTranslate` や `NOAH_MESSAGES` を直に読んでいると、辞書が画面の束に残る。そういう所は、`useNoahLocale()` の `t` を使う形に直すか、`noah-i18n-core` から読める物（`NOAH_LOCALES` など）だけを読む形に直す。サーバーだけで動く物（`app/**/route.ts`、`generateMetadata`）は、そのままでよい。
6. 確かめ方: `npm run build` の後、出来上がった画面の束の中で、訳の文（例: `Browse Agents`）が入っているファイルを探し、最初の画面（`/noah`）が読むファイルに入っていない事を確かめる。束の置き場所は、`npm run build` の出力と、今ある検査 `scripts/check-web-bundle-inventory.mjs` を読む。**`npm run build` は重い（数分、メモリー数 GB）。流す前に、ほかの担当が開発サーバーや型の検査を動かしていない事を、順番待ちで守る: `flock /tmp/claude-0/s/526911486087/scratchpad/tsc.lock npm run build`。**

試験: `tests/noah-i18n-core.test.mjs`（新規）: 全部の鍵と全部の言葉で、`noahTranslate`（今の入口）と、作った表 + `noahTranslateWith` の結果が同じ。数の入った文（「道具 3 個」）と、差し込み（`{count}`）も同じ。

### 6.2 急がない通信を、カードの後に回す

`/noah` を開いた時、カードが出る前に走っている、急がない通信を、後に回す。段 2 で、本人が要る通信は「保存先ができてから」になっています。ここでは、さらに「最初のカードが出てから、またはブラウザが暇になってから」にします。

- 対象: 残りの枠（`useNoahAllowances`）、トラのごほうび（`useTigerRewardSync`）、組み合わせの一覧（`/api/noah/combinations`。段 1 で、最初の 30 枚より後ろにしか使わなくなった）。
- やり方: 小さな hook `useNoahIdle(): boolean` を作る（`requestIdleCallback`（無ければ `setTimeout` 1,500 ミリ秒）の後に `true`。最初に描く時は `false`）。上の 3 つの「始めてよい」条件に足す。組み合わせの一覧は、`components/noah-pin-home.tsx`（担当 L の持ち場）の中にあるので、N はさわらず、報告に「L に頼む」と書く（Claude が、最後にまとめる時に入れる）。
- 外観の設定は、端末の中の保存先を読むだけで、通信していない（`components/noah-appearance.tsx`）。何もしない。
- 右上の円（残りの枠）は、読み終わるまで、今の「読み込み中」の見た目。**場所の大きさは、最初から取っておく**（後から出て、ヘッダーが動かないように）。

### 6.3 利用状況の頁のずれ（CLS 0.44 → 0.1 以下）

`/noah/manage/cloud`（利用状況。`components/noah-usage*.tsx`）を、スマホ幅で開くと、読み込み中に、中身が大きく下へ動きます。

- 読み込み中に出す枠の高さを、読み込んだ後の中身の高さに合わせる（円の大きさ、表の行の数は、決まっている）。数が来る前は、同じ大きさの灰色の枠を出す。
- どの部品が、後から高さを足しているかを、まず調べる（開発サーバーを 390px で開き、Playwright で `layout-shift` の記録を取り、動いた要素を出す。手元では本人の数が読めないので、API を見本の返事に差し替える。返事の形は、入口のコードと今ある試験から作る）。
- 直した後、同じ測り方で、ずれの合計が 0.1 以下になる事を確かめる。数字を、報告に書く。

## 7. 作る人への共通の決まり

[仕様書 250 の 7 章](spec-250-first-look.md) と同じです。違う所だけ書きます。

- 開発サーバーを起こしてよいのは、L（番号 3341）・M（3342）・N（3343）。**同時に 1 人だけ**: `flock -w 3600 /tmp/claude-0/s/526911486087/scratchpad/dev.lock -c '<起こす → 確かめる → 止める、を 1 つにまとめた命令>'` の形で、起こしてから止めるまでを 1 つの命令にする（メモリーを 3GB 使うため）。J は起こさない。
- 型の検査は、`NODE_OPTIONS=--max-old-space-size=3584 flock /tmp/claude-0/s/526911486087/scratchpad/tsc.lock npm run typecheck`（メモリーの上限を上げないと、途中で止まる）。
- 新しい言葉の辞書は、J が `lib/noah-i18n-search-near.ts`、L が `lib/noah-i18n-server-first.ts`（どちらも、何も無い形で置いてあり、登録も済んでいる）。M と N は、新しい画面の言葉を足さないはず。足す時は、報告に書く。
- 変える前から落ちている試験は、仕様書 250 の 7 章の一覧と同じ。
