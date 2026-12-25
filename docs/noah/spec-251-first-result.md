# 仕様書 251 — 段 2「最初の成果まで」

2026-12-11。元は [Noah 改善案](improvement-proposal-20261211.md) の段 2。作業票は [codex/tasks/251-noah-first-result.md](../../codex/tasks/251-noah-first-result.md)。段 1 は [仕様書 250](spec-250-first-look.md)。

設計は Claude（Fable）、実装は別の担当（Opus）です。実装する人は、自分の章と、0 章・6 章だけを読めば作れます。

## 0. この段で変える事と、変えない事

### 変える事（改善案の番号）

| 番号 | 変える事 | 章 | 担当 |
| --- | --- | --- | --- |
| B1 | その場で答える小さな Agent 12 個を、一覧と検索に、カードとして出す | 1 章 | E |
| B2 | ホームの先頭の 30 枚を、手で選んだ列にする | 1 章 | E |
| B6 | 動画の表紙は、すぐ試せる Agent に付け、日本語の短い題を重ねる | 1 章 | E |
| D6（カード） | Noah の中で頼めない Agent のカードに「紹介」の札を付ける | 1 章 | E |
| A2 | 「保存先を準備しています…」で画面を止めない | 2 章 | F |
| A3 | 待つ間は、回るロゴではなく、カードの形を出す | 2 章 | F |
| D1 | 道具の名前と説明を、使う人に向けた言葉で出す | 3 章・4 章 | G（画面）・H（言葉を書く） |
| D2 | 「頼むとこう返る」の見本を 1 つ出す | 3 章 | G |
| D3 | 同じ道具の一覧は、1 回だけ出す | 3 章 | G |
| D4 | 表紙に、ぼかした文字を出さない | 3 章 | G |
| D5 | 使い方の 3 段は、番号にする | 3 章 | G |
| D6（詳細） | Noah の中で頼めない Agent は、名前のすぐ下にそう書く | 3 章 | G |

### 変えない事

- ホームの形（ヘッダーのすぐ下から表紙が並ぶ形）と、詳細の骨組み（表紙、名前と主操作、詳細、口コミ）。
- 本番の D1。**migration を 1 つも足さない。**
- API の path・D1 の table・enum・環境変数の名前。本人の確認（`lib/noah-browser-session.ts`、`lib/request-auth.ts`）の中身。
- 提供者が書いた道具の説明の原文（今と同じく、下の「操作の流れと道具」にそのまま残す）。

### 担当の順番と、持ち場

E と F は、同じファイル（`components/noah-pin-home.tsx`、`lib/noah-agent-directory-api.ts`）をさわるので、**E が終わってから F** が始めます。G と H は、E・F と同時に進められます。

| 担当 | 持ち場（さわってよいファイル） |
| --- | --- |
| E（一覧の先頭） | `lib/noah-home-front.ts`（新規）、`lib/noah-wish-cast-directory.ts`（新規）、`lib/noah-agent-directory.ts`、`lib/noah-agent-directory-api.ts`、`lib/noah-agent-directory-server.ts`、`lib/noah-agent-cards.ts`、`lib/noah-assigned-pin-videos.ts`、`components/noah-pin-home.tsx`、`components/noah-pin-grid.tsx`、`components/noah-agent-pin.tsx` とその CSS、`components/noah-swipe-card.tsx`、`components/noah-art-motion.tsx`、`lib/noah-i18n-home-front.ts`、新しい試験、E が直す必要のある今の試験。`data/noah-home-front.json` は Claude が書く（E は読むだけ。形が合わない時は報告する） |
| F（保存先で止めない） | `components/noah-browser-access.tsx`、`components/noah-browser-ready.tsx`、`lib/noah-browser-start.ts`、`lib/noah-open-pages.ts`（新規）、`components/noah-loading.tsx` とその CSS、`components/noah-shell.tsx`、`components/use-noah-usage-meter.ts`、`components/noah-account-menu*.tsx`、`components/noah-trial-entry.tsx`、`components/noah-pin-home.tsx`、`components/noah-pin-grid.tsx`、`lib/noah-agent-directory-api.ts`、`scripts/noah-prod-check.mjs` とその部品、`lib/noah-i18n-open-first.ts`、2 章の調べで直す必要が出た部品、新しい試験、F が直す必要のある今の試験 |
| G（詳細を人の言葉に） | `components/noah-detail-plain.tsx` とその CSS、`lib/noah-detail-plain.ts`、`components/noah-ready-detail.tsx`、`components/noah-detail-template.tsx`、`components/noah-detail-overview.module.css`、`components/noah-agent-explanation.tsx`、`components/noah-discovery-detail.tsx`、`components/noah-guided-detail.tsx`、`components/noah-usage-guide.tsx`、`lib/noah-steps.ts`、`lib/noah-explanation-source.ts`、`lib/noah-tool-plain-ja.ts`（新規）、`lib/noah-tool-plain-rules.ts`（新規）、`lib/noah-detail-example.ts`（新規）、`lib/noah-i18n-detail-plain.ts`、新しい試験、G が直す必要のある今の試験 |
| H（道具の言葉を書く。8 人） | 渡された 1 つの出力ファイルだけ（4 章） |

誰もさわらない物（Claude が書く）: `CHANGELOG.md`、`docs/structure/07-decisions-from-minutes.md`、`codex/tasks/00-index.md`、`docs/products/noah.md`、`docs/noah/README.md`、`lib/noah-i18n.ts` の import と並びの行、`data/noah-home-front.json`、`data/noah-tool-plain-ja.json`、この仕様書と作業票。

### 決めた事（2026-12-11 の本人指示で、改善案のおすすめを採った。変えるのは本人）

1. 先頭の 30 枚は、Claude が条件に合う物から下書きを作り、`data/noah-home-front.json` に置く。本人が見て直す。
2. 動画の表紙は、すぐ試せる Agent に付け替える。付け替える相手の下書きは Claude が作り、本人が見て直す。
3. 道具の「使う人に向けた言葉」は、Claude（Opus）が、提供者の説明と入力の定義だけを読んで書く。決まった規則の確かめに通った物だけを出す。画面には「説明は Noah が書き直しました」と出し、提供者の原文を下に残す。

## 1. 一覧の先頭（B1・B2・B6・D6 のカード。担当 E）

### 1.1 一覧の API に、言葉を渡す

`GET /api/noah/discover` に、省ける引数 `lang` を足す。値は `lib/noah-i18n.ts` の `NOAH_LOCALES`（`ja`・`en`・`zh-CN`・`ko`・`es`・`ar`）のどれか。それ以外の値は 400。無い時は「言葉の指定なし」として、今と同じ動き。

- `fingerprint` の配列に `lang` を足す（言葉を変えた時に、続きの頁がずれないように）。
- ホームと検索（`components/noah-pin-home.tsx`）は、`useNoahLocale()` の `locale` を `lang` として、いつも付けて呼ぶ（`key` に入れる。続きの頁を読む時も同じ `lang`）。

### 1.2 小さな Agent 12 個を、一覧の中の物にする（B1）

新しいファイル `lib/noah-wish-cast-directory.ts`（通信も保存もしない）。`lib/noah-wish-cast.ts` の `NOAH_WISH_CAST` と `lib/noah-wish-instant.ts` の `NOAH_INSTANT_IDS` から、`DirectoryEntry` を 12 個作る関数 `noahWishCastDirectory(): DirectoryEntry[]` を書く。

- `card`: `id` は `noah-wish:<id>`（例 `noah-wish:menu`）。`name` は `cast.name`。`provider` は `'Noah'`。`summary` と `summaryJa` は `cast.does`。`host` は `null`。`users` は 0。`oneTap` は `true`。`topic` は `cast.shelf`（`life`・`work`・`learn`。`lib/noah-pins.ts` の分野の id と同じ事を、型で確かめる）。`shape` は `noahPinShape(id)`。`savedIn` は `[]`。`href` は `/noah?helper=<id>`。`external` は `false`。
- `families` は `[]`。`observedAt` は 0。
- `DirectoryEntry` に、省ける欄を 2 つ足す: `instant?: NoahInstantId`（小さな Agent の印）と、`searchWords?: string`（検索だけに使う言葉。画面には出さない）。`NoahAgentCard` に、省ける欄 `instant?: string` を足す（画面が、小さな Agent のカードを見分けるため）。
- `searchWords`（漢字と言い換え。1 つの文字列に、空白で区切って入れる）:

| id | 検索の言葉 |
| --- | --- |
| pick | 決める 選ぶ 迷う どっち くじ ルーレット 抽選 二択 |
| list | やること やる事 todo タスク 予定 リスト 一覧 段取り 整理 |
| split | 割り勘 割勘 わりかん ワリカン 精算 計算 飲み会 会計 |
| days | あと何日 日数 カウントダウン 記念日 誕生日 締め切り 何日 |
| menu | 献立 こんだて レシピ 料理 買い物 夕飯 晩ごはん 自炊 メニュー |
| snack | 食べたい おやつ ごはん 外食 ランチ 何食べる 小腹 |
| letter | 手紙 メール 文章 お礼 お断り お詫び 返信 文面 挨拶 |
| breath | 深呼吸 呼吸 落ち着く リラックス 緊張 不安 瞑想 休憩 |
| pack | 持ち物 旅行 準備 荷物 チェックリスト 出張 キャンプ 忘れ物 |
| cards | 単語 英単語 暗記 英語 勉強 覚える 単語帳 フラッシュカード 英会話 テスト 学習 |
| clean | 掃除 そうじ 片付け 家事 大掃除 整理整頓 |
| timer | タイマー 時間 計る ストップウォッチ カップ麺 ポモドーロ 集中 |

一覧の API（`lib/noah-agent-directory-api.ts`）で、`lang === 'ja'` の時だけ、`visible` の前に 12 個を足す（小さな Agent の画面 `/noah?helper=` は、日本語の時だけ開くため。`components/noah-pin-home.tsx` の `wishHome`）。

検索と絞り込み（`lib/noah-agent-directory.ts` の `selectNoahDirectory`）:

- 言葉を当てる文に、`entry.searchWords` を足す。
- `source === 'noah'`（接続できる）の時、`entry.instant` がある物は残す（すぐ使えるため）。`source === 'discovered'` と、提供元で絞った時は、今の式のまま（出ない）。
- 検索している時（`q` が空でない時）、当たった小さな Agent を、結果のいちばん前に置く（`NOAH_INSTANT_IDS` の順）。`order` が `new` の時も同じ。
- 検索していない時、`order === 'hot'` で、分野か「接続できる」で絞っている時: 小さな Agent を、いちばん前に置く。絞っていない時（ホームの既定）は、1.3 の決まりで置く。`order === 'new'`（出た順）の時は、前に出さない（今の並びのまま、後ろに来る）。
- `rankNoahDirectory`（`lib/noah-directory-ranking.ts`。持ち場の外）は直さない。小さな Agent は、並べた後で、API の中で前に動かす。

カードの見た目と動き:

- 押すと `/noah?helper=<id>` を開く（頁を読み直さない移動）。今のカードのリンクの作り方（`noahCardHref(card, params) ?? noahReadyDetailHref(card.id)`）を読み、`card.instant` がある時は `card.href` を使うようにする。
- 表紙は、その小さな Agent の顔を使う（`components/noah-wish-home.tsx` の `NoahHelperPage` が出している絵と同じ部品。`lib/noah-wish-cast.ts` の顔）。カードの大きさに合わない時は、今の文字の表紙（名前と説明）のままにし、報告に書く。
- カードの下の行に「登録なし・その場で答えます」と出す。
- 保存のボタンと「表示しない」は、小さな Agent のカードには出さない（保存する先の系列が無いため）。
- スマホの「1 枚ずつ見る」（`ordered`・`deckPages`）: 小さな Agent のカードは、`NoahSwipeCard` ではなく、今ある `helperPage(id)` の頁にする。一覧に小さな Agent が入っている時は、今の「2 枚ごとに小さな Agent を 1 枚入れる」処理はしない（同じ物が 2 回出ないように）。
- `/noah?helper=<id>` の画面から戻る道は、今のまま。

### 1.3 先頭の 30 枚（B2）

動く表紙の部分は、2026-12-13 の決定で置き換え（R-noah-home-01。すぐ下の枠の中が今の決まり）。

> **2026-12-13 の本人決定で、この節と 1.4 の「動画を前に」の決まりを置き換えた。** 本人の言葉（21:49）:「gifの動画がついてるものをメインの一番上に集めて、百個ぐらいあると思うけど」。
> 今の決まり: ホームの既定の一覧（`order === 'hot'`、`source`・`topic`・`q` が無い、`homeVideos=1`）では、**動く表紙のカードを、全部、一番上に集める**。
> - 動く表紙 = 作者の表紙（`marketplace.cover`）が動画（`video/*`）か GIF（`image/gif`）。または、作者の表紙が無くて、ピンの動画（`pinVideo`。本人が配った動画か、キャラクターの動画）がある。式は `lib/noah-pin-video.ts` の `noahHasMovingCover`（カードの絵 `NoahPinMotion` と同じ見方）。
> - どの言葉でも（**日本語も**）、登録の有無を問わない。`oneTap` と、割り当ての表の `home: false` では、もう絞らない（`home` の値は表に残す）。
> - 並べ方は、安定した 2 組の分け方。動く組の中も、ほかの組の中も、今の並び（日本語は下の先頭の列 `noahHomeFrontOrder`、ほかはおすすめの順）のまま。審査者の購入テストは、その後で、今のとおり 1 枚目に置く。
> - 前に出したカードには `homeVideo: true` の印を付ける（スマホで 1 枚ずつ見る時の並びも、動くカードから始めるため）。カードの見た目は、印では変わらない。
> - 下の「`lang === 'ja'` の時は、『動画を前に』の処理で前に出すのをやめる」「`oneTap === true` で…`home: false` と書いていないカードだけ」は、2026-12-13 から使わない（記録のために残す）。日本語のスマホの格子では、先頭の 4 枚が横長の動画なら縦長にそろえ、5 枚目の横長の動画は 2 列分で出す（英語のホームと同じ CSS の決まり）。

`data/noah-home-front.json`（Claude が書く）の形:

```json
{
  "schema": "noah-home-front/1",
  "decidedAt": "2026-12-11",
  "note": "ホームの先頭に置く列。本人が見て直す。",
  "front": [
    { "id": "noah-wish:menu", "name": "こんだて", "why": "登録なしで、その場で答える" },
    { "id": "project-…", "name": "…", "why": "…" }
  ]
}
```

新しいファイル `lib/noah-home-front.ts`（通信も保存もしない）:

- `NOAH_HOME_FRONT: readonly string[]` — `front` の `id` を、順に並べた物。JSON を import する（`lib/noah-tool-summary-ja.ts` と同じ読み方）。同じ `id` が 2 回あれば、2 回目を捨てる。
- `noahHomeFrontOrder<T>(entries: readonly T[], id: (entry: T) => string, instant: (entry: T) => boolean): T[]` — 次の順に並べ直す。(1) `NOAH_HOME_FRONT` にある物を、その順で。(2) `front` に無い小さな Agent。(3) 残りを、元の順で。一覧に無い `id`（取り下げられた物、本人が非表示にした物）は、飛ばす。

使う所（`lib/noah-agent-directory-api.ts`）: **`lang === 'ja'` で、ホームの既定の一覧**（`order === 'hot'`、`source`・`topic`・`q` が無い）の時だけ、`ranked` を `noahHomeFrontOrder` で並べ直す。`id` は `card.feedbackId ?? card.id`。

- 並べ直すのは、今の「動画を前に」「購入テストを前に」の処理の**後**。審査者の購入テスト（段 1）は、その後で、今のとおり 1 枚目に置く。
- `lang === 'ja'` の時は、「動画を前に」の処理（`homeVideos`）で前に出すのをやめる（先頭は `front` が決めるため）。**カードに `homeVideo` の印も付けない。** 理由: スマホの格子は、`homeVideo` のカードが一覧の先頭に続けて並ぶ前提で、何枚目を縦長にそろえ、何枚目を 2 列分で出すかを、CSS の nth-child で決めている（`components/noah-agent-pin.module.css`）。先頭が小さな Agent になると、この前提が崩れる。動画は、ふつうのカードの大きさで、表紙として動く。CSS を読み、`homeVideo` が無い時に、動画の表紙がふつうのカードの形で出る事を確かめる。出ない時は直す。
- `lang` が `ja` 以外の時と、`lang` が無い時は、今の並びのまま。ただし、「動画を前に」出すのは、`oneTap === true` で、動画の表に `home: false` と書いていないカードだけにする（1.4）。

### 1.4 動画の表紙（B6）

動く表紙の部分は、2026-12-13 の決定で置き換え（R-noah-home-01。1.3 の枠の中が今の決まり）。

> 2026-12-13 から、ホームで前に出すかどうかは 1.3 の冒頭の決まり（動く表紙は全部、一番上）で決める。下の `home: false` は「ホームで前に出さない」の意味では使わない。

- `lib/noah-assigned-pin-videos.ts` の割り当ての表を、Claude が渡す新しい表（作業票の「動画の付け替え」。この仕様書を渡す時に、ファイル `/tmp/claude-0/s/526911486087/scratchpad/stage2/video-reassign.json` で渡す）のとおりに直す。形は `[{ "asset": "…", "from": "project-…", "to": "project-…", "titleJa": "…", "home": true | false }]`。`asset`・`sourceId`・`publicationId` は変えず、`projectId` だけを `to` に替える。元の行の上のコメント（`// fr-02 · @slatesvideo/mcp-server`）は、新しい相手の名前に直す。
- 表の 1 行に、日本語の短い題 `titleJa`（省ける）と、`home`（省ける。`false` の時は、ホームで前に出さない・2 列分にしない）を持てるようにする（`AssignedCover` の形に足す）。`noahAssignedPinVideos` が返す物と、カードの `pinVideo` に、`titleJa` を載せる（`NoahPinVideo` の型は `lib/noah-pin-video.ts`。持ち場の外なので、型を足す必要がある時は、`NoahAgentCard` に `pinVideoTitleJa?: string` を足す形にする）。
- カード（`components/noah-agent-pin.tsx`・`noah-art-motion.tsx`）: 動画の表紙の上に、`titleJa` を重ねて出す（日本語の表示の時だけ）。場所は、今、Agent の名前を重ねている所の上。字の大きさ・色・影は、今の名前の重ね方と同じ値を使う。`titleJa` が無い時は、今のまま。
- ファイルが無い（Claude がまだ渡していない）時は、1.4 の表の直しだけを残し、形（`titleJa`・`home`）と画面は先に作る。報告に書く。

### 1.5 「紹介」の札（D6 のカード）

Noah の中では頼めない Agent（外で見つかっただけの物）のカードに、「紹介」の札を付ける。

- 一覧の API で、カードに `introduced: true` を付ける条件: `entry.families.length === 0` かつ `entry.firstParty` が無い かつ `entry.cloudProfile` が無い かつ `entry.instant` が無い かつ `card.marketplace` が無い。`NoahAgentCard` に、省ける欄 `introduced?: true` を足す。
- 先に、詳細の画面が「登録に必要な情報が不足しています」を出す条件（`components/noah-discovery-detail.tsx` と、その元の API）を読む。上の条件と食い違う時（カードは「紹介」なのに詳細では頼める、またはその逆）は、詳細の条件に合わせ、報告に書く。
- カードの札は、今ある札の部品と色（広告の札 `notice: 'noah-ad'` の出し方）に合わせる。言葉は「紹介」。`title` に「Noah の中では、まだ頼めません。配布元で使えます。」。

### 1.6 試験

- `tests/noah-wish-cast-directory.test.mjs`（新規）: 12 個できる。`id`・`href`・`topic` が正しい。
- `tests/noah-directory-home-front.test.mjs`（新規。段 1 の `tests/noah-directory-home-first.test.mjs` と同じ偽物の作り方）:
  1. `lang=ja` のホームの既定: 先頭が `front` の順。`front` に無い小さな Agent が、その次。
  2. `lang=ja`・`q=献立`: 1 枚目が「こんだて」。`q=割り勘` →「わりかん」。`q=英単語` →「たんごカード」。`q=掃除` →「そうじ」。
  3. `lang=en`: 小さな Agent が 1 つも無い。並びは、`lang` が無い時と同じ。
  4. `lang=ja`・`source=noah`: 小さな Agent が前にある。`source=discovered`: 無い。
  5. `lang=xx` は 400。
  6. 続きの頁: `lang=ja` で 1 頁目を読み、その `nextCursor` で 2 頁目を読める。同じ `nextCursor` を `lang=en` で使うと 409。
  7. `introduced`: 系列の無いカードに付き、系列のあるカード・小さな Agent・パッケージには付かない。
  8. 動画: `lang` が無い時、`oneTap` ではない動画付きのカードは、前に出ない。（2026-12-13 に置き換え: `oneTap` ではないカードも `home: false` のカードも、日本語でも、前に出る。9〜11 を足した: 言葉と登録の有無を問わず動く組が先頭で 2 組の中は今の順、ホームの既定でない一覧は変わらない、続きの頁に重なりも抜けも無い。）
- 今ある試験のうち、E が直したファイルを読む物が通る。

## 2. 保存先で止めない・カードの形（A2・A3。担当 F）

### 今

`components/noah-browser-access.tsx` は、保存先を作る通信（`startNoahBrowser()`。`POST /api/noah/session`）が終わるまで、`/noah/account` と、Agent の詳細の 2 画面（`/noah/discover/agent`・`/noah/ready/agent`）以外の全部の頁で、子を描かず「保存先を準備しています…」だけを出します。サーバーが返す HTML にも、本文がありません。

### 直した後の動き

1. **読むだけの頁は、子をすぐ描く。** 保存先を作る通信は、裏で同時に進める。
2. **本人が要る読み込みは、保存先ができてから始める。** 本人が要らない読み込み（一覧）は、すぐ始める。
3. **本人が要る操作（保存・表示しない・接続・依頼・王冠・コメント）を、保存先ができる前に押した時は、できるのを待ってから送る。**

### 2.1 すぐ描く頁を決める式（新規 `lib/noah-open-pages.ts`。通信しない）

`noahOpensBeforeSession(pathname: string, search: URLSearchParams): boolean`

`true` を返す頁:

- `/noah`。ただし、`package`・`model`・`pack`・`revenueAgent` のどれかが付いている時と、`tab=tools` の時は `false`（買う・組み合わせる画面は、今のとおり待つ）。
- `/noah/learn`、`/noah/pain`、`/noah/deep`、`/noah/help`、`/noah/terms`。
- `/noah/guides/` で始まる頁、`/noah/blog` と `/noah/blog/` で始まる頁。
- `/noah/discover/agent`、`/noah/ready/agent`（今も、すぐ描いている 2 つ）。

それ以外は `false`（今のとおり待つ）。短い URL から本来の頁を引く今の式（`services/sky-web/noah-page-routes.mjs` の `noahShortPageDestination`。殻が使っている）がある。門でも、同じ式を通した後の頁の名前で判定する。

試験（`tests/noah-open-pages.test.mjs`）: 上の頁が `true`、`/noah/manage/cloud`・`/noah/saved`・`/noah/engineering`・`/noah/profile`・`/noah/account`・`/noah?package=x`・`/noah?tab=tools` が `false`。

### 2.2 門（`components/noah-browser-access.tsx`）

- 今の `publicDetail` を、`noahOpensBeforeSession(...)` の結果（`open`）に置き換える。`open` の時の動きは、今の `publicDetail` の時と同じ（子を描く。失敗した時は、子の上に「保存先を開けませんでした。もう一度お試しください。」と「再試行」を出す。圏外の時の遊びと帯は、今のまま）。
- `NoahBrowserReady` の値（`ready`）は、今のまま（保存先ができたら `true`）。
- `lib/noah-browser-start.ts` に、「保存先ができるのを待つ」ための約束を 1 つ足す: `noahBrowserStarted(): Promise<void>` と、門が呼ぶ `markNoahBrowserStarted()`（`ready` になった時）。`noahBrowserStarted()` は、もうできていれば、すぐ終わる。`/noah/account` のように門が待たない頁では、呼ばれた時に終わらないままにならないよう、門が「待たない頁」と分かった時にも `markNoahBrowserStarted()` を呼ぶ。15 秒たっても終わらない時は、エラーにする（`NOAH_ACCESS_UNAVAILABLE`）。再試行で成功したら、次の呼び出しは終わる。
- サーバー側で描く時（`ready` は `false`）も、`open` の頁では子が描かれる。**子の部品が、サーバー側で `window`・`document`・`localStorage`・`navigator` を読んで落ちない事を、2.6 の手順で確かめる。**

### 2.3 すぐ描く頁の、読み込みの調べ（いちばん大事な所）

2.1 の頁を 1 つずつ開いた時に、最初に走る `fetch('/api/noah/…')` を、全部書き出す（殻 `components/noah-shell.tsx`、メニュー、検索欄、頁の中身の部品）。1 つずつ、次のどちらかに分ける。入口のコード（`app/api/noah/<名前>/route.ts` と、その先の `lib/`）を読んで、本人の確認（`deps.authenticate`・`requestUser`）が無い時にどう返すかで決める。

| 分け方 | 条件 | する事 |
| --- | --- | --- |
| すぐ呼んでよい | 本人が無くても 200 を返し、返る物が本人によらない。または、本人が無い時は「登録なしの人の物」を返し、後で本人ができても困らない | そのまま |
| 保存先を待つ | 本人が無いと 401 や「サインインが要る」を返す。または、本人の物（残りの枠、プロフィール、保存、試行の印）を返す | `useNoahBrowserReady()` が `true` になってから呼ぶ（`enabled` の条件に足す。待つ間は、今の「読み込み中」の見た目） |

分かっている物（読んで確かめる）:

- `/api/noah/discover`: すぐ呼んでよい（本人が無い時は、登録なしの一覧を返す）。→ 2.4。
- `/api/noah/usage/allowances`（`useNoahAllowances`）: 保存先を待つ。`components/noah-shell.tsx` の `useNoahAllowances(…)` の条件に、`ready` を足す。
- `/api/noah/combinations`、`/api/noah/session` の GET、プロフィールの外観、`NoahTrialEntry`（`/api/noah/trial`）、トラのごほうび（`useTigerRewardSync`）: 読んで決める。

調べた結果は、表にして報告に書く（頁・呼ぶ物・分け方・理由）。

### 2.4 ホームの一覧（`components/noah-pin-home.tsx`、`lib/noah-agent-directory-api.ts`）

保存先ができる前に、登録なしで一覧を読むと、返る `ownerScope` は `null` です。その後で保存先ができると、次の 2 つが起きます。直します。

**(1) 続きの頁がずれる。** 一覧の続きを読む印（`nextCursor`）には、「誰の一覧か」を入れた指紋が付いています。登録なしで読んだ 1 頁目の印で、保存先ができた後に 2 頁目を読むと、指紋が合わず、409（一覧が更新されました）になります。

- 直し方（API）: 指紋が合わない時に、もう 1 つの指紋を計算する。**今の本人の一覧と同じ並びを、登録なしの人として数えた指紋**（今の `fingerprint` の配列の `owner` を `null` にした物）。渡された指紋がこれと同じなら、合った物として続ける。理由: 並び（カードの id の列）が同じなら、見ていないカードを飛ばす事が無いため（指紋の目的は「変わった並びや本人で、見ていないカードを黙って飛ばさない」）。
- 直し方（画面）: `more()` の中の「`ownerScope` が変わったら、一覧を最初から読み直す」を、「前の `ownerScope` が `null` ではなく、かつ変わった時だけ読み直す」にする。前が `null` の時は、新しい `ownerScope` を受け取って続ける。

**(2) 保存と「表示しない」に要る `ownerScope` が無い。**

- 直し方（API）: `GET /api/noah/discover?scope=1` を足す。本人の確認だけをして、`{ ownerScope: string | null }` を返す（一覧は読まない。`Cache-Control: no-store, private`）。
- 直し方（画面）: `ready` が `true` になった時、今の頁の `ownerScope` が `null` なら、`?scope=1` を 1 回呼び、返った `ownerScope` を今の状態に入れる（カードは読み直さない）。
- `NoahPinGrid` に渡す `signedIn` と `ownerScope` は、今のとおり状態から渡す。**保存先ができる前（`ready` が `false`）に保存や「表示しない」を押した時**は、`await noahBrowserStarted()` の後で、`ownerScope` が入るのを待ってから送る（`noah-pin-grid.tsx` の保存の所と、`noah-pin-home.tsx` の `hide`）。待つ間、ボタンは押した印を出す（今の「返事の前に印を出す」動きに合わせる）。失敗した時は、今の失敗の出し方。

一覧を読む通信そのものは、今のとおり、部品が出た時にすぐ始める（保存先を待たない）。

### 2.5 カードの形の読み込み表示（A3。`components/noah-loading.tsx`）

- `variant="cards"` の時、回るロゴではなく、灰色のカードの枠を出す。枚数は 8。並べ方は、ホームの格子と同じ（`components/noah-agent-pin.tsx` の格子の class を使う。スマホ幅で 2 列、PC 幅で今の列数）。1 枚の形は、今のカードと同じ縦横比（表紙の 3:4 と、下の 2 行）。
- 色は、テーマの変数（`components/noah-service-shell.module.css` の、盛り上がった面の色）を使う。ゆっくり明るさが変わる動きを付けてよい。`prefers-reduced-motion: reduce` の時は、動かさない。
- 読み上げ用の文（`srOnly`）と `aria-live` は、今のまま。
- `variant="page"`・`'default'`・`'connection'` は、今のまま。
- ホーム（`noah-pin-home.tsx` の `{!mobile && !current && <NoahLoading … variant="cards"/>}`）で、枠が格子の場所に出て、カードが来た時に上下に大きくずれない事を、2.6 で確かめる。

### 2.6 確かめ方（開発サーバー。F だけが起こしてよい）

起こし方と止め方は、6 章。手元の D1 は空なので、一覧の API は 503 を返す。それで足りる確かめ:

1. `curl -s http://localhost:<番号>/noah` の HTML に、「保存先を準備しています…」が**無く**、殻（ヘッダー）と、カードの形の枠がある。
2. `/noah/pain`・`/noah/help`・`/noah/learn`・`/noah/guides/how-to-use-noah`・`/noah/blog` の HTML に、頁の本文（見出しの文）がある。
3. `/noah/manage/cloud` の HTML は、今のとおり「保存先を準備しています…」。
4. Playwright（`require('playwright')`。入っている。`chromium.launch()` は引数なしで動く）で `/noah` を 390px と 1280px で開き、コンソールに、hydration の誤り（`Hydration failed`・`did not match`・`Minified React error #418/#423/#425`）と、落ちた例外が無い事を確かめる。一覧の API は、`page.route('**/api/noah/discover**', …)` で、見本の 20 枚（`/tmp/claude-0/s/526911486087/scratchpad/stage2/discover-page0.json`。Claude が本番から読んで置く。無い時は、試験の偽物の形で 3 枚作る）を返す。`/api/noah/session` は、500 ミリ秒おくらせて、手元の本物へ通す。
5. 同じ仕掛けで、次を確かめる: カードが、保存先の返事より**前**に出る。保存先の返事の後に、`?scope=1` が 1 回呼ばれる。`/api/noah/usage/allowances` が、保存先の返事の**後**に呼ばれる。
6. 確かめた script は、リポジトリに置かない（`/tmp/claude-0/s/526911486087/scratchpad/stage2/` に置く）。

### 2.7 本番の検査に足す（`scripts/noah-prod-check.mjs`）

改善案 A の「確かめ方」: 「最初のカードが見えるまでの時間」を測る。`/noah` を、登録なしの新しいブラウザで、スマホ幅で 3 回開き、最初のカード（格子の中の、Agent へのリンク）が見えるまでの時間の中央値を記録する。**2.5 秒を超えたら、画面の誤りではなく「遅い」として別に数える**（本番の速さは、測る場所で変わるため、検査全体を落とさない）。結果に、3 回の秒数を残す。

### 2.8 試験

- `tests/noah-open-pages.test.mjs`（2.1）。
- `tests/noah-directory-owner-adopt.test.mjs`（新規）: 登録なしで 1 頁目 → その印で、保存先ができた本人として 2 頁目が読める（並びが同じ時）。並びが違う時（本人が 1 枚を非表示にしている時）は 409。`?scope=1` が、登録なしで `{ ownerScope: null }`、本人で文字列を返し、一覧を読まない（偽物の `directory` が呼ばれない）。
- `tests/noah-browser-start.test.mjs`（今ある物があれば、そこに足す）: `noahBrowserStarted()` が、`markNoahBrowserStarted()` の後で終わる。
- 門とホームを文字として読む今の試験（`rg -l "noah-browser-access|保存先を準備" tests/*.mjs | cut -c1-200`）が通る。期待が「全部の頁で待つ」になっている試験は、新しい決まり（読むだけの頁は待たない）に直し、報告に書く。

## 3. 詳細を人の言葉に（D1〜D6 の画面。担当 G）

最初に、今の詳細を読む: `components/noah-ready-detail.tsx`（接続できる Agent）、`components/noah-discovery-detail.tsx`（外で見つかった Agent）、`components/noah-detail-template.tsx`（骨組み）、`components/noah-detail-plain.tsx`（こんな事を頼めます・使い方・安全のために）、`components/noah-agent-explanation.tsx`（この Agent でできる事・操作の流れと道具）、`lib/noah-explanation-source.ts`（説明の元を読む所）、`lib/noah-steps.ts`（工程の形）。今ある試験 `tests/noah-detail-plain.test.mjs`・`tests/noah-detail-guide.test.mjs`・`tests/noah-ready-ui.test.mjs` も読む（一部は、この作業の前から落ちている。6 章）。

### 3.1 道具の、使う人に向けた言葉（D1）

言葉は、担当 H が書き、Claude が 1 つのファイル `data/noah-tool-plain-ja.json` にまとめます。G は、読む所と出す所を作ります。**G が始める時、このファイルは、形だけで中身が空（`"series": {}`）です。** 中身が空でも動く作りにします。

ファイルの形:

```json
{
  "schema": "noah-tool-plain-ja/1",
  "source": "…",
  "series": {
    "<系列の id>": {
      "<道具の名前>": [
        {
          "summary": "<提供者の説明の最初の 1 文。data/noah-tool-summary-ja.json の summary と 1 字も違わない>",
          "name": "フォントを探す",
          "line": "雰囲気や使い道を言うと、無料で使えるフォントを出します。",
          "inputs": { "query": "探したい雰囲気（例: やさしい手書き風）" }
        }
      ]
    }
  }
}
```

読む所（新規 `lib/noah-tool-plain-ja.ts`。`lib/noah-tool-summary-ja.ts` と同じ作り。サーバーだけで読む）:

- `noahBundledToolPlainJa(seriesId, tool, summary): { name: string; line: string; inputs: Record<string, string> } | null` — `summary` が 1 字でも違えば `null`（提供者が説明を変えたら、古い言葉を出さない）。
- `noahWithToolPlainJa(explanation, seriesId)` — 道具の工程（`id` が `tool:` で始まる）に、`labelJa`（道具の名前）・`plainJa`（1 行）・`inputsJa`（入れる物の名前 → 人の言葉）を足す。`lib/noah-steps.ts` の `NoahStep` に、この 3 つの省ける欄を足す。
- `lib/noah-explanation-source.ts` で、`noahWithToolNotesJa` を呼んでいる所の次に、`noahWithToolPlainJa` を呼ぶ。

規則の確かめ（新規 `lib/noah-tool-plain-rules.ts`。通信しない。担当 H の出力を Claude が確かめる時と、試験の両方で使う）: `noahToolPlainProblem(entry, tool: { inputs: { field: string; required: boolean }[] }): string | null`。次のどれかに当たれば、理由の文を返す。

1. `name` が空、または 20 字を超える。ひらがな・カタカナ・漢字を 1 字も含まない。
2. `line` が空、または 70 字を超える。「。」で終わらない。
3. `line` か `name` に、AI に向けた言い方がある: 「いつも使」「必ず使」「記憶から」「前に必ず」「呼び出し」「あなたは」「アシスタント」「LLM」「このツール」「ツールを使」「エージェントは」。
4. `line` に、お金や成果の約束がある: 「必ず」「絶対」「保証」「稼げ」「儲か」。
5. `inputs` の鍵に、道具の定義に無い欄の名前がある。必須の欄（`required: true`）の言葉が 1 つでも無い。言葉が 30 字を超える。
6. `name`・`line`・`inputs` の言葉に、欄の名前そのまま（`query`・`limit` など、道具の定義の欄の名前と同じ英字の語）が入っている（例の中の値は除く。`（例: …）` の中は調べない）。

出す所（`lib/noah-detail-plain.ts`・`components/noah-detail-plain.tsx`）:

- `NoahPlainUse` に、`nameJa?`・`plainJa?`・`needsJa?` を足す（工程の `labelJa`・`plainJa`・`inputsJa` から）。
- 日本語の表示（`locale === 'ja'`）で、`nameJa` と `plainJa` がある道具: 見出しに `nameJa`、文に `plainJa`、「要る情報」に `needsJa` を出す（必須の物は名前を並べ、任意の物は数だけ。今の `noahPlainNeedsLine` の決まり）。元の道具の名前（`search fonts`）は、見出しの `title` 属性に入れる。
- `nameJa` が無い道具: 今のまま（`noahPlainToolName` と、`textJa` か `text`）。ただし、「要る情報」の欄の名前は、段 1 で作った `lib/noah-pain-words.ts` の `noahPlainInputLabel(name, 'ja')` を通す（`query` →「探したい言葉」）。
- 1 つでも `plainJa` を出した時、今の「説明は自動翻訳です。…」の代わりに、「説明は Noah が書き直しました。提供者が書いた元の文は、下の「操作の流れと道具」にあります。」と出す。
- 日本語以外の表示は、今のまま。

### 3.2 「頼むとこう返る」の見本（D2）

運営が本番で 1 回ずつ動かして確かめた入力の表が、あります（`data/noah-tool-probe-inputs.json`。55 件。`id`・`tool`・`input`・`expect`・`basis`）。動いて成果が返った道具の表も、あります（`data/noah-part-cards.json`。`server`・`tool`・`ranAt`・`description`・`pain`・`evidence`）。**返った成果の全文は、どこにも残していません**（`docs/noah/acceptance-146-agents-20261204.md` の 9 章）。ですから、出せるのは次の形です。

新規 `lib/noah-detail-example.ts`（通信しない。サーバーだけで 2 つの JSON を読む）: `noahDetailExample(seriesId: string, tool: string): { input: Record<string, unknown>; inputText: string; expect: string; ranAt: string | null; evidence: string | null } | null`

- 入力の表に、その系列（`id`）と道具（`tool`）の行がある時だけ返す。`inputText` は、入力を人が読める 1 行にした物（欄が 1 つなら、その値。複数なら「欄の人の言葉: 値」を「、」でつなぐ。欄の言葉は `noahPlainInputLabel`）。`ranAt` と `evidence` は、動いた道具の表に同じ系列と道具の行があれば、そこから。
- 作った例は返さない。表に無い道具は `null`。

画面（`components/noah-detail-plain.tsx` の「こんな事を頼めます」の、その道具の所）:

- 見出し「頼むとこう返る」。
- 「入れた物: {inputText}」。
- 「返った物: 成果に「{expect}」がありました。」。`evidence` がある時は、その文も出す。
- 「運営が {ranAt} に本番で 1 回動かして確かめた例です。」（`ranAt` が無い時は「運営が本番で 1 回動かして確かめた例です。」）
- ボタン「この例で試す」。押すと、その道具を選び、入力欄に同じ値を入れる。入力欄を持っているのは `components/noah-ready-detail.tsx`（道具を選んで入力する所）。値を入れる口が無ければ、`noah-ready-detail.tsx` に、選ぶ道具と初めの値を受け取る状態を足す。**押しただけでは送らない**（本人が「頼む」を押した時だけ送る）。つながっていない時は、ボタンを出さず、「接続すると、この例で試せます。」と出す。
- 説明の元（`lib/noah-explanation-source.ts`）が、工程に見本を載せる（`NoahStep` に省ける欄 `example?` を足す）。

### 3.3 同じ一覧は 1 回だけ（D3）

今、同じ道具の一覧が、「こんな用途に使えます」（`components/noah-usage-guide.tsx`）・「こんな事を頼めます」（`noah-detail-plain.tsx`）・「この Agent でできる事」（`noah-agent-explanation.tsx`）の 3 か所に出る詳細があります。

- 3 つが、どの条件で、どの詳細に出るかを、先に読む（`noah-ready-detail.tsx`・`noah-detail-template.tsx`）。
- 直した後: 人の言葉の一覧（「こんな事を頼めます」）を、上に 1 回だけ出す。「こんな用途に使えます」が、同じ道具を同じ文で並べているだけの時は、出さない（中身が違う時 ― 用途の例を別に持っている Agent ― は、残す）。
- 「この Agent でできる事」（工程の図と、道具の定義）は、「操作の流れと道具」の中（`<details>`）にまとめ、見出しを「開発者向けの定義」にする。**最初は閉じておく**（今は、最初から開いている。`components/noah-detail-template.tsx` の 42 行目あたりのコメントに理由がある: 「開かないと、この Agent でできる事と使い方の…」。上に人の言葉の一覧がある時だけ閉じる。道具の工程が無く、上に一覧が出ない Agent では、今のとおり開いておく）。
- 「ほかに N 個（下の「操作の流れと道具」）」のリンクは、押すと、その `<details>` を開いてから動く。
- 「渡す物 → 返る物」の箱（`ioSummary`）は、今のまま。

### 3.4 表紙に、ぼかした文字を出さない（D4）

今、詳細のいちばん上の表紙は、下をぼかして背景につなぎます。動画の表紙のための形で、文字の表紙（名前と説明を描いた絵）に掛けると、読めない帯になります。

- 表紙の種類を見分ける所を読む（`components/noah-art-motion.tsx` の順: 作者の表紙 → ピンの動画 → 図解 → 文字の場面）。
- 動画も図解も作者の表紙も無い Agent（文字の場面になる Agent）: 詳細の上の大きな表紙を出さない。代わりに、名前と主操作のすぐ下に、「渡す物 → 返る物」の箱が来るようにする（今ある箱を、上へ動かすだけ。新しい箱は作らない）。箱が無い Agent（`ioSummary: false` や、材料が読めない Agent）は、表紙なしで、名前から始める。
- 動画・図解・作者の表紙がある Agent: 今のまま。
- CSS は `components/noah-detail-overview.module.css` と、詳細の骨組みの CSS。ほかの画面が同じ class を使っていないかを、`rg` で確かめてから直す。

### 3.5 使い方の 3 段は、番号にする（D5）

`components/noah-detail-plain.tsx` の「使い方」の `<ol>`: 札「入力」「操作」「出力」を、「1」「2」「3」にする（`<span className={styles.flowLabel}>` の中身）。読み上げは `<ol>` の番号と重なるので、札の `<span>` に `aria-hidden="true"` を付ける。ほかの画面（`components/noah-guided-detail.tsx`、`components/coconala-team-workspace.tsx`）が同じ 3 段を別に持っている時は、`noah-guided-detail.tsx` だけ同じ直しをする（`coconala-team-workspace.tsx` は持ち場の外。報告に書く）。「入力」「操作」「出力」の鍵を、ほかで使っていなければ、辞書から消してよい（辞書の今ある行は持ち場の外なので、消さずに報告に書く）。

### 3.6 Noah の中で頼めない Agent は、最初にそう書く（D6）

外で見つかった Agent の詳細（`components/noah-discovery-detail.tsx`）は、下の方に「登録に必要な情報が不足しています」と出します。

- この文を出している条件を読む。その条件の時、**名前のすぐ下**に、「Noah の中では、まだ頼めません。配布元で使えます。」と出す。下の方の今の文は、理由の説明として残す（消さない）。
- 主操作を 2 つにする: 「配布元を開く」（今ある、配布元へのリンク。新しい窓で開く今の形）と、「Eve で似た物を作る」（Eve の「作る」の相談 `engineeringEveHref('create', 'ja')` を開く。Agent の名前や説明を URL に載せない）。今の主操作が別にある時（例: 「取り込みを頼む」）は、それを消さずに、2 つの後ろに置く。
- 配布元の URL が無い Agent は、「配布元を開く」を出さない。

### 3.7 試験

- `tests/noah-tool-plain-ja.test.mjs`（新規）: 読む式（`summary` が違えば `null`）。規則の確かめの 6 つの決まりを、通る例と通らない例で。`data/noah-tool-plain-ja.json` の全部の行が、規則を通る（中身が空の間は、0 行で通る）。全部の行の `summary` が、`data/noah-tool-summary-ja.json` の同じ系列・同じ道具の `summary` のどれかと同じ。
- `tests/noah-detail-example.test.mjs`（新規）: 表にある道具で見本が返る。表に無い道具は `null`。`inputText` の作り方。
- `tests/noah-detail-plain-ja.test.mjs`（新規。今ある `tests/noah-detail-plain.test.mjs` と同じ作り方）: `nameJa` がある道具は、見出しが `nameJa`。無い道具は、今のまま。札が 1・2・3。「開発者向けの定義」が閉じている。
- 外で見つかった Agent の詳細: 名前のすぐ下に「Noah の中では、まだ頼めません。」がある。
- 今ある試験のうち、G が直したファイルを読む物の、落ちる数が増えない（`tests/noah-detail-plain.test.mjs` の 1 つと `tests/noah-ready-ui.test.mjs` の 2 つ、`tests/noah-project-detail-ja.test.mjs` の 1 つは、この作業の前から落ちている。落ちている理由が、G の直す所と同じ部品にあって、直せば通る時は、直してよい。その時は報告に書く）。

## 4. 道具の言葉を書く（D1 の中身。担当 H。8 人）

H は、コードを書きません。渡された入力ファイル（1 人 220 個の道具）を読み、1 つの出力ファイルを書きます。

### 入力（`/tmp/claude-0/s/526911486087/scratchpad/stage2/plain/in-<番号>.jsonl`。1 行に道具 1 つ）

```json
{ "series": "mcp-registry:…", "seriesName": "OnlyFonts", "tool": "search_fonts", "summary": "<提供者の説明の最初の 1 文（英語が多い）>", "ja": "<今ある日本語の訳>", "inputs": [ { "field": "query", "required": true }, { "field": "limit", "required": false } ] }
```

`inputs` には、必須の欄の全部と、任意の欄の最初の 5 つまでが入っている。

### 出力（`/tmp/claude-0/s/526911486087/scratchpad/stage2/plain/out-<番号>.jsonl`。1 行に道具 1 つ）

入力と同じ順・同じ数の行。1 行の形:

```json
{ "series": "…", "tool": "search_fonts", "summary": "<入力の summary を 1 字も変えずに写す>", "name": "フォントを探す", "line": "雰囲気や使い道を言うと、無料で使えるフォントを出します。", "inputs": { "query": "探したい雰囲気（例: やさしい手書き風）" } }
```

書けない道具（説明が短すぎて何をするか分からない、説明と入力が食い違う）は、`"skip": "<理由>"` を付け、`name`・`line`・`inputs` を書かない。**分からない事を、想像で埋めない。**

### 書き方の決まり

- 読むのは、`summary`・`ja`・`inputs` と、系列の名前だけ。**そこに書いていない事を、足さない。** 「無料」「速い」「正確」のような言葉は、説明に書いてある時だけ使う。
- 相手は、開発者ではない日本の人（中学生が読める言葉）。
- `name`（道具の名前）: 20 字まで。「〜を探す」「〜を調べる」「〜を作る」「〜を比べる」「〜の一覧を見る」のように、何をするかで終える。サービスの名前（OnlyFonts など）は入れない（上に出ているため）。固有の名前（GitHub、Steam など）は、そのまま書いてよい。
- `line`（1 行）: 70 字まで。「〜を入れると、〜を出します。」「〜を言うと、〜が分かります。」の形。入れる物と、返る物の両方を書く。入れる物が無い道具は、「〜の一覧を出します。」のように、返る物だけ。「。」で終える。
- `inputs`: 必須の欄（`required: true`）は、全部に言葉を付ける。任意の欄は、大事な物を 2 つまで。言葉は 30 字まで。欄の名前（`query`・`limit`）をそのまま使わない。例を付けられる時は「（例: …）」を付ける（例は、説明から読める、害の無い物）。
- 使わない言い方: AI に向けた言い方（「いつも使います」「必ず使ってください」「記憶から答える前に」「このツール」「呼び出す」「あなたは」「アシスタント」「LLM」「エージェントは」）。約束の言葉（「必ず」「絶対」「保証」「稼げる」「儲かる」）。
- 医療・法律・お金の道具は、言い切らない（「〜の目安を出します」「〜の情報を調べます」）。
- 成人向け・暴力の道具は、説明のとおりに、淡々と書く。

### 見本（3 つ）

| 入力（summary の要点） | name | line | inputs |
| --- | --- | --- | --- |
| Search fonts by mood, use case… Always call this before naming fonts from memory. / `query`（必須）・`limit`（任意） | フォントを探す | 雰囲気や使い道を言うと、合うフォントを出します。 | `query`: 探したい雰囲気（例: やさしい手書き風） |
| Look up a player's Mizan record: bans across every list… / `query`（必須） | プレイヤーの記録を調べる | プレイヤーの名前や ID を入れると、BAN の記録を出します。 | `query`: プレイヤーの名前か ID |
| List the ban lists Mizan reads, largest first… / 入力なし | BAN リストの一覧を見る | 読んでいる BAN リストを、大きい順に出します。 | （なし。`{}`） |

### 終わったら

出力ファイルを書いた後、自分で数える: 入力の数、書いた数、`skip` の数。報告に、その 3 つと、迷った道具を 5 つまで書く。

## 5. 段 2 の合格の条件

1. 手元の確かめ（2.6）で、カードが、保存先の返事より前に出る。サーバーが返す `/noah` の HTML に「保存先を準備しています…」が無い。
2. 日本語の表示で、ホームの 1〜6 枚目が小さな Agent、30 枚目までが `data/noah-home-front.json` の列。
3. 「献立」で「こんだて」が 1 枚目に出る。
4. 詳細で、道具の一覧が 1 回だけ出て、札が 1・2・3 で、文字の表紙がぼかされていない。
5. 改善案の数の条件（最初のカードが 2.5 秒以内。初めての 5 人のうち 4 人が 3 分以内に成果）は、公開の後に測る。人に試してもらう条件は、本人が行う。

## 6. 作る人への共通の決まり

[仕様書 250 の 7 章](spec-250-first-look.md) と同じです。違う所だけ書きます。

- 開発サーバーを起こしてよいのは、担当 F だけ。`cd <自分のフォルダ> && (npx vinext dev --port 3331 > /tmp/claude-0/s/526911486087/scratchpad/dev-f.log 2>&1 &)`。ログに「Local: http://localhost:3331/」が出たら使える（1〜2 分）。`localhost` を使う（`127.0.0.1` ではつながらない）。メモリーを 3GB 使うので、確かめが済んだら、すぐ `pkill -f "vinext dev --port 3331"` で止める。
- 型の検査は、最後に 1 回だけ、順番待ちを付けて流す: `flock /tmp/claude-0/s/526911486087/scratchpad/tsc.lock npm run typecheck`。
- 新しい言葉の辞書は、E が `lib/noah-i18n-home-front.ts`、F が `lib/noah-i18n-open-first.ts`、G が `lib/noah-i18n-detail-plain.ts`（どれも、何も無い形で置いてあり、登録も済んでいる）。
- 変える前から落ちている試験は、仕様書 250 の 7 章の一覧と同じ。
