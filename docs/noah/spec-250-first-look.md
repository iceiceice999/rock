# 仕様書 250 — 段 1「見た瞬間を直す」

2026-12-11。元は [Noah 改善案](improvement-proposal-20261211.md) の段 1。作業票は [codex/tasks/250-noah-first-look.md](../../codex/tasks/250-noah-first-look.md)。

この文書は、設計を Claude（Fable）が書き、実装を別の担当（Opus）が行うための物です。実装する人は、自分の章と、0 章・7 章だけを読めば作れます。

## 0. この段で変える事と、変えない事

### 変える事（改善案の番号）

| 番号 | 変える事 | この文書の章 | 担当の区切り |
| --- | --- | --- | --- |
| B5 | 表紙の日本語の題名を、3 行まで折り返す | 1 章 | A |
| B4 | 「文字整形Agent（購入テスト）」を、審査者にだけ出す | 2 章 | A |
| B4・F3 | 収益業務パックと FX のカードを、最初の画面から外す | 2 章 | A |
| B7 | 人数・王冠・コメントの数は、5 人から出す | 2 章 | A |
| C2 | 検索が 0 件の画面から、小さな Agent・Eve・困りごとへ渡す | 3 章 | B |
| C4 | 「困りごとから選ぶ」の見本を替え、国と言葉を見て道を選ぶ | 3 章 | B |
| A1 | 最初から暗い背景にする | 4 章 | C |
| F1 | 呼び名をそろえる | 4 章 | C |
| F2 | 「使い方」をメニューに入れ、初めての人に 1 回だけカードで見せる | 4 章 | C |
| 数える物 | ホームの数を 2 つ数える | 5 章 | D |

### 変えない事

- ホームの形（ヘッダーのすぐ下から表紙が並ぶ形。2026-12-05 の本人の形）。
- 本番の D1。**この段では migration を 1 つも足さない。** 理由: `AGENTS.md` §8 に「未承認の本番D1 migrationを含む版は公開しない」とあり、migration を足すと、この段の直しが全部、本番に出なくなるため。
- API の path・D1 の table・enum・環境変数の名前。
- `docs/evidence/`・`archive/`。
- 月額などの数字。

### 決めた事（2026-12-11 03:32 の本人指示「全部完全にやって」で、改善案のおすすめを採った。変えるのは本人）

1. 「文字整形Agent（購入テスト）」は、審査者にだけ出す。一般の人の一覧と検索には出さない。URL（`/noah?package=…`）で直接開く道は残す。
2. 人数・王冠・コメントの数は、利用が 5 人より少ない間は出さない。
3. 初めての人に、一覧の 1 枚目で「使い方」の 4 行を 1 回だけ見せる。消せる。
4. スマホの下の 3 つは「ホーム／検索／保存」。
5. 0 件だった検索は、数として残す。言葉は残さない。分野と件数だけ残す。
6. 戻るリンクは、Noah の画面の中では「ホームへ戻る」の 1 つ。Noah の外の画面（アカウント、端末の承認、Eve、API が返す 1 枚の頁）から Noah へ戻るリンクは「Noahへ戻る」の 1 つ。理由: Noah の外の画面で「ホーム」と書くと、どこのホームか分からないため。

### 担当の区切りと、さわってよいファイル

4 人が同時に作ります。同じファイルを 2 人がさわらないように、持ち場を決めます。**自分の持ち場に無いファイルは、読むだけにします。** どうしても直す必要が出たら、直さずに、最後の報告に「直してほしい所」として書きます。

| 担当 | 持ち場（さわってよいファイル） |
| --- | --- |
| A（ホームの最初の画面） | `lib/noah-card-video-paint.ts`、`lib/noah-agent-directory-api.ts`、`components/noah-pin-home.tsx`、`components/noah-pin-grid.tsx`、`components/noah-agent-feedback.tsx`、`components/noah-agent-pin.tsx`、`components/noah-swipe-card.tsx`、`components/noah-pins.module.css`、`lib/noah-i18n-home-first.ts`、新しい試験、A が直す必要のある今の試験 |
| B（0 件の画面と困りごと） | `components/noah-search-empty.tsx`、`components/noah-search-empty.module.css`（新規）、`components/noah-pain-entrance.tsx`、`components/noah-pain-entrance.module.css`、`lib/eve-pain-intake.ts`、`lib/noah-need-concepts.ts`、`lib/noah-pain-words.ts`（新規）、`lib/noah-i18n-search-empty.ts`、新しい試験、B が直す必要のある今の試験 |
| C（暗い背景・呼び名・使い方） | `app/noah/layout.tsx`、`components/noah-shell.tsx`、`components/noah-account-menu*.tsx`、`components/noah-howto-card.tsx`、`components/noah-howto-card.module.css`（新規）、戻るリンクと旧名を直す各ファイル（4 章の表）、今ある辞書 `lib/noah-i18n*.ts` のうち直す言葉の行、`lib/noah-i18n-howto.ts`、`scripts/noah-prod-check.mjs` とその部品、新しい試験、C が直す必要のある今の試験 |
| D（数える） | `lib/noah-home-signals.ts`（新規）、`lib/noah-home-signals-server.ts`（新規）、`app/api/noah/home-signal/route.ts`（新規）、`components/noah-home-signals.tsx`、`lib/noah-stats.ts`、`lib/noah-stats-server.ts`、`components/noah-stats-report.tsx`、`components/noah-stats.module.css`、`lib/noah-i18n-home-signals.ts`、新しい試験、D が直す必要のある今の試験 |

次のファイルは、誰もさわりません（Claude が最後にまとめて書きます）: `CHANGELOG.md`、`docs/structure/07-decisions-from-minutes.md`、`codex/tasks/00-index.md`、`docs/products/noah.md`、`docs/noah/README.md`、`lib/noah-i18n.ts` の import と並びの行、この仕様書と作業票。

### 先に置いてある仮の部品（つなぎ目）

担当どうしが待たずに作れるように、つなぎ目になる部品を、何もしない形で先に置いてあります。形（名前と引数）は変えません。

| ファイル | 形 | 中身を作る人 | 呼ぶ人 |
| --- | --- | --- | --- |
| `components/noah-search-empty.tsx` | `export default function NoahSearchEmpty({ query, onClear }: { query: string; onClear?: () => void })` | B | A（`noah-pin-home.tsx`） |
| `components/noah-howto-card.tsx` | `export function useNoahHowtoCard(): { show: boolean; dismiss: () => void }` と `export default function NoahHowtoCard({ onClose }: { onClose: () => void })` | C | A |
| `components/noah-home-signals.tsx` | `export function NoahHomeSignals(): null` と `export function noahSearchSettled(query: string, total: number): void` | D | A |
| `lib/noah-i18n-home-first.ts` ほか 3 つ | `Record<string, readonly [string, string, string, string, string]>`（en・zh-CN・ko・es・ar の順） | それぞれの担当 | `lib/noah-i18n.ts`（登録済み） |

## 1. 表紙の題名を折り返す（B5。担当 A）

### 今

`lib/noah-card-video-paint.ts` の `signature()` は、題名を空白・スラッシュ・ピリオド・下線・ハイフンで区切って折り返します。日本語の題名には区切りが無いので、1 行になり、`text()` が幅で「…」にします。「文字整形Agent（購入テスト）」は「文字整形Ag…」になります。

### 直した後

- 日本語（ひらがな・カタカナ・漢字・全角の記号）を含む題名は、幅 284 に合わせて折り返す。区切りは `Intl.Segmenter('ja', { granularity: 'word' })`。助詞（ひらがなだけの語）と閉じかっこ・句読点は、前の語に付ける。開きかっこは、次の語に付ける。
- 字の大きさは 42 → 35 → 28 の順に試す。42 の時は 2 行まで、35 と 28 の時は 3 行まで。28 でも 3 行に入らない時だけ、3 行目を `text()` が「…」にする。
- 英字だけの題名は、今と同じ折り返し（1 文字も変えない）。
- 表紙の中の説明は、日本語を含む時、幅 270 で 2 行まで出す（下に余白がある時だけ）。
- `Intl.Segmenter` が無い環境では、今と同じ動き。

### 作り方

差分は、もう書いてあります。`git apply` で当てます（当たる事と、型の検査が通る事は確かめてあります）。

```
git apply /home/claude/noah-kaizen-assets/noah-cover-title-wrap.patch
```

当てた後に、`signature()` を読んで、上の「直した後」と合っている事を自分の目で確かめます。

### 試験（新しいファイル `tests/noah-card-video-paint.test.mjs`）

描く先（canvas の 2D の文脈）は、試験の中で偽物を作ります。`measureText(s).width` は、全角 1 字を「字の大きさ」、半角 1 字を「字の大きさ × 0.55」で返します。`fillText` に渡った文字と大きさを記録します。描く入口は、今ある export（`drawNoahCardVideoFrame` など。ファイルを読んで確かめる）を使います。`signature` の型の表紙になる `seed` を選ぶ必要があれば、ファイルの中の型の決め方を読んで、そうなる入力を選びます。試験のためだけの export は足しません。どうしても届かない時は、`titleUnits` と `wrapByWidth` の 2 つだけを export して試します。

確かめる事:

1. 7 文字「収益業務パック」: 1〜2 行で、全部の字が出る。「…」が無い。
2. 14 文字「文字整形Agent（購入テスト）」: 3 行以内で、全部の字が出る。行の頭が「）」や「を」にならない。
3. 25 文字（例「毎日の献立と買い物の一覧を自動で作ってくれる係」）: 3 行以内。字の大きさは 28。
4. 英字だけ「Pakki Packaging Brand Directory」: 直す前と同じ行の分け方（`['Pakki', 'Packaging', 'Brand', …]` の今の規則のまま）。
5. どの場合も、1 行の幅が 284 を超えない（偽物の `measureText` で測る）。

## 2. ホームの最初の画面（B4・B7・F3 の一部。担当 A）

### 2.1 「文字整形Agent（購入テスト）」は、審査者にだけ出す

今: `lib/noah-agent-directory-api.ts` で、`showHomeVideos` の時に `isAkiraDemo`（`card.marketplace?.key === AKIRA_DEMO_PACKAGE`）のカードを、誰に対しても 1 枚目に置いています。

直した後:

- 審査者（`reviewer === true`）ではない時、`visible` から `isAkiraDemo` のカードを外す。一覧・検索・分野で絞った一覧・`firstJobs` の全部で出なくなる。
- 審査者の時は、今のとおり（ホームの 1 枚目）。
- `total`・`fingerprint`・`nextCursor` は、外した後の一覧で数える。
- `/noah?package=<購入テストの key>` で直接開く道は、さわらない（`components/sky-marketplace.tsx` 側。持ち場の外）。

試験（新しいファイル `tests/noah-directory-home-first.test.mjs`）: `createNoahDirectoryApi` に、偽物の `directory`・`db`・`authenticate` を渡して呼びます。今ある試験 `tests/noah-agent-directory.test.mjs` の作り方を先に読み、同じ偽物の作り方に合わせます。

1. 登録なしの人: 購入テストが、一覧にも検索（`q=文字整形`）にも無い。
2. 審査者: 購入テストが 1 枚目にある。
3. 登録なしの人の `total` は、審査者の `total` より 1 少ない。

### 2.2 収益業務パックと FX のカードを、最初の画面から外す

今: `components/noah-pin-home.tsx` の `timelineEntries`（PC の格子）と `mobileFeatured`（スマホの 1 枚ずつ）が、収益業務パックと、`/api/noah/combinations` の全部のカードを、最初の画面に入れています。`ServiceCombination.state` は `'ready' | 'preparing'` です。

直した後:

- `state === 'preparing'` のカードは、ホームの一覧に出さない。`/noah?revenueAgent=<id>` で直接開く道は、今のまま。
- 収益業務パックのカードと、`state === 'ready'` のカードは、先頭から 30 枚より後ろに置く。
  - PC の格子: `NoahPinGrid` の `entriesAfter` を 30 にする。**読み込んだカードが 30 枚より少なく、続きがある間は、`entries` を渡さない**（20 枚しか無い時に末尾に出て、続きを読んだ時に位置が動くのを防ぐ）。続きが無い時（一覧が 30 枚より短い時）は、末尾に置く。
  - スマホの 1 枚ずつ（`ordered`）: `mobileFeatured` を、`remaining` の 30 枚目の後に入れる。`remaining` が 30 枚より少なく、続きがある間は、入れない。
- `prioritizeVideos` の時に `entriesAfter` を「動画の枚数」にしていた今の決まりは、無くなる（いつも 30）。パッケージの列（`packagesSlot`。task 126）の `insert.after <= entriesAfter` の条件は、30 でそのまま通る。

### 2.3 人数・王冠・コメントの数は、5 人から出す

決まり: **利用人数（`users`）が 5 より少ない Agent では、人数・王冠の数・コメントの数を、画面に出さない。** 押す所（王冠で評価する、コメントを見る）は残す。

- 新しい定数を 1 つ作る。今ある「これも使われています」の 5 人の決まりを、まず探す（`rg -n "これも使われています" components lib` で使っている所を見つけ、そこの 5 の定数を読む）。同じ定数を import して使う。持ち場の外のファイルにあって import できる形なら、そのまま import する。数字が直に書いてある時は、`lib/noah-pins.ts` は持ち場の外なので、`components/noah-agent-feedback.tsx` の中に `const NOAH_COUNTS_FROM = 5` と書き、コメントに元の場所を書く。
- `components/noah-agent-feedback.tsx` の、詳細の上の 3 つ（人が利用・王冠・コメント）:
  - 5 人より少ない時: 「N 人が利用」の項目を出さない。王冠とコメントは、絵と呼び名だけ出し、数を出さない。`aria-label` にも数を入れない。本人が王冠を付けている時の見た目（付いている・いない）は、今のまま出す。
  - 5 人以上の時: 今のまま。
  - まだ読み込んでいない時（`summary` が無い時）の「—」は、出さない（数の場所を空ける。高さは変えない）。
- カード（`components/noah-agent-pin.tsx`・`noah-pin-grid.tsx`・`noah-swipe-card.tsx`）に人数を出している所があれば、同じ決まりにする。出していなければ、何もしない。
- コメントの一覧そのもの（詳細の下）は、今のまま出す。

試験: `tests/noah-agent-feedback-counts.test.mjs`（新規）。今ある UI の試験（`tests/noah-unified-ui.test.mjs` など）の、部品を文字列にして読む作り方に合わせる。4 人の時に数が無い事、5 人の時に数がある事。

### 2.4 つなぎ込み（A が `noah-pin-home.tsx` と `noah-pin-grid.tsx` に入れる）

1. **0 件の画面**: 今の `{!mobile && current?.page?.items.length === 0 && <div className={styles.status}>…</div>}` を、`{!mobile && current?.page?.items.length === 0 && <NoahSearchEmpty query={searchQuery} onClear={searchQuery && onClearQuery ? onClearQuery : undefined} />}` に替える。0 件の時は、その下の `clear`（検索条件をクリア）のボタンを出さない（`NoahSearchEmpty` の中に同じボタンがあるため）。
2. **使い方のカード**: `const howto = useNoahHowtoCard();`。`NoahPinGrid` に、新しい引数 `lead?: ReactNode` を足す（カードの並びの、いちばん前に置く 1 つ。`key` 付き）。ホーム（`showFirstJobs && !searchQuery && !source && !topic`）で `howto.show` の時だけ、`lead={<li key="noah-howto" data-noah-howto=""><NoahHowtoCard onClose={howto.dismiss} /></li>}` を渡す。`<li>` に付ける class は、格子の中で 1 枚分の場所を取る今のカードと同じにする（`components/noah-agent-pin.tsx` の `<li>` を読んで合わせる）。
3. **数える部品**: ホーム（`showFirstJobs`）の時、`<NoahHomeSignals />` を 1 つ出す。検索の結果（`searchQuery` が空でない、`cursor=0` の頁）を受け取った時に、`noahSearchSettled(searchQuery, page.total)` を呼ぶ（`useEffect` で。同じ `key` で 1 回だけ）。

### 2.5 A の合格の条件

- 新しい試験が全部通る。
- `tests/` の中で、A が直したファイルを読んでいる今の試験が通る（`rg -l "noah-pin-home|noah-pin-grid|noah-agent-feedback|noah-agent-directory-api|noah-card-video-paint" tests/*.mjs` で探して流す）。
- `npx tsc --noEmit` が通る。`npx oxlint <変えたファイル>` に新しい指摘が無い。

## 3. 0 件の画面と、困りごとから選ぶ（C2・C4。担当 B）

### 3.1 0 件の画面（`components/noah-search-empty.tsx`）

今: 「この条件のAgentはまだありません。」「別の言葉で探すか、すぐ使えるAgentを見てください。」と、「すぐ使えるAgentを見る」のリンクだけです。

直した後の画面（上から順に）:

1. 見出し。`query` がある時「「{query}」に合う Agent は、まだありません。」。`query` が空の時（絞り込みだけで 0 件の時）「この条件のAgentはまだありません。」。
2. **その場で答える小さな Agent（0〜3 個）。** `query` を、願いの読み方（`lib/noah-wish.ts`。`/noah?wish=` の画面が使っている関数）に渡し、当たった小さな Agent（`lib/noah-wish-cast.ts` の 12 個）を、当たりの強い順に 3 つまで出す。1 つも当たらない時は、この段を出さない。カード 1 つの中身: 名前（例「こんだて」）、`does`（何をするか）、`example`（例）。押すと `/noah?helper=<id>` を開く。見出しは「すぐ答えられる小さな Agent」。
   - 願いの読み方が、小さな Agent の id を返す形になっていなければ、`components/noah-wish-result.tsx` が結果を作る所を読み、同じ関数を同じ引数で使う。新しい照合の式は作らない。
   - 「献立」で「こんだて」が、「割り勘」で「わりかん」が、「英語を勉強したい」で「たんごカード」が出る事を、試験で確かめる。出ない語があれば、`lib/noah-wish.ts` は持ち場の外なので直さず、報告に書く。
3. **Eve へ渡すボタン**（`query` がある時だけ）。「この困りごとを Eve に伝えて、Agent を作る」。押すと、Eve の「作る」の相談（`engineeringEveHref('create', 'ja')`。`components/noah-pain-entrance.tsx` の `EVE_CREATE_HREF` と同じ）を開き、入れた言葉を Eve の相談欄に渡す。
   - **言葉は URL に載せない**（`noah-pain-entrance.tsx` の決まり「URL には段と言語だけを載せ、困りごとの文は載せない」と同じ）。困りごとの画面が Eve へ文を渡している方法（ファイルを読んで確かめる。ブラウザの中の保存先を使っているはず）を、そのまま使う。渡す方法が無い時（Eve 側が受け取る口を持たない時）は、Eve を開くだけにして、報告に書く。
4. **困りごとから選ぶ、へのリンク**。「困りごとから選ぶ」。`/noah/pain` を開く。`query` がある時は、困りごとの入力欄に同じ言葉を入れた形で開く。渡し方は、`sessionStorage` の鍵 `noah-pain-draft-v1`（値は 400 字までの文。`NoahPainEntrance` が開いた時に 1 回読み、読んだら消す）。URL には載せない。
5. 今ある 2 つ: 「検索条件をクリア」（`onClear` がある時だけ）と、「すぐ使えるAgentを見る」（`/noah?collectionSource=noah`）。

見た目: 今ある値と部品を使う（`components/noah-pins.module.css` の `.status`・`.recovery`、`components/noah-unified.module.css`）。足りない分だけ `components/noah-search-empty.module.css` に書く。押す所は 44px 以上。スマホ幅（390px）で横にはみ出さない。色は、テーマの変数（`components/noah-service-shell.module.css` の `--os-*` など、今の部品が使っている変数）だけを使う。

言葉: 新しい言葉は、全部 `t('…')` を通し、`lib/noah-i18n-search-empty.ts` に 5 言語の訳を書く。小さな Agent の名前・`does`・`example` は日本語のままでよい（願いの入口と同じ決まり。「最初の相手は日本・日本語」）。ただし、小さな Agent の段は、`locale === 'ja'` の時だけ出す。

### 3.2 困りごとの見本を替える（`components/noah-pain-entrance.tsx` の `EXAMPLES`）

今の 3 つ（SMS の詐欺、スイスの登記、サワードウ）は、1 つ目がスペイン語の道具に着きます。

直した後: 3 つとも、**日本語で入れて、日本の人が使える道具に着く見本**にする。選び方:

1. `NoahPainEntrance` が受け取る `cards`（部品のカード。`app/noah/pain/page.tsx` がどこから読むかを確かめる）を、手元で読む小さな script を書く（script は置かない。試験にする）。
2. 候補の文を 10 個ほど用意する。教育と暮らしの物にする（例: 「英単語を覚えたいけれど、続かない」「子どもの宿題の丸つけに、毎日 20 分かかる」「レシートを見て家計簿に写すのに、毎週 30 分かかる」「献立を考えるのに、毎日 15 分かかる」「旅行の持ち物を、毎回わすれる」）。
3. それぞれを `evePainPlan` に通し、1 番目の道の道具が、下の 3.3 の決まりで「日本語の人に合う」物だけを残す。残った中から、分野が重ならない 3 つを選ぶ。
4. 「まだ合う道具がありません」になる文は、見本にしない（その流れは、Eve への相談につながるので、今のまま残す）。
5. `placeholder` の例も、1 つ目の見本に合わせる。

3 つ選べない時（部品のカードに、日本語の人に合う物が足りない時）は、選べた数だけにして、報告に「足りない」と書く。作り話の道具は書かない。

### 3.3 道を選ぶ時に、国と言葉を見る

今: `evePainPlan`（`lib/eve-pain-intake.ts`）は、国も言葉も見ません。日本語で「届いたSMSが詐欺かどうか分からない」と入れると、スペイン語の道具（AIM SHIELD）や、ケニア・ナイジェリアの銀行の道具が出ます。

直した後:

- 文から国を読む式は、`lib/noah-need-concepts.ts` の `noahRegions(raw)` を使う。カードの名前と説明から、そのカードの国を読む。
- `REGION_RULES` に、スウェーデン（`se`）・トルコ（`tr`）・スペイン（`es`）・メキシコ（`mx`）・ケニア（`ke`）・ナイジェリア（`ng`）を足す。今ある規則（19 の地域）と同じ書き方にする。`africa` の規則と重なる国（ケニア・ナイジェリア）は、今の `africa` の規則がどう書いてあるかを読んで、二重にならないように入れる（`africa` がもう 2 国を拾うなら、足さない）。
- 言葉を読む式を 1 つ足す（`lib/noah-need-concepts.ts` に `noahCardLanguages(raw: string): string[]`）。カードの名前・説明・道具の名前・入れる物の名前から、「その言葉だけに向けた道具」を拾う。拾う印: 「スペイン語」「Spanish」「español」「ポルトガル語」「Portuguese」「中国語だけ」などの語、または、道具の名前や入れる物の名前がスペイン語・ポルトガル語の語（`texto`・`mensaje`・`comprobar`・`consulta`・`buscar` など、決まった短い表）。表は小さく始め、試験で守る。日本語と英語は、拾っても外さない。
- `evePainPlan` に、省ける引数 `{ region?: string; language?: string }` を足す。`NoahPainEntrance` は、`locale === 'ja'` の時に `{ region: 'jp', language: 'ja' }` を渡す。
  - カードの国が 1 つ以上あり、その中に `region` が無い時: そのカードを候補から外す。国が読めないカード（国を問わない物）は残す。
  - カードの言葉が 1 つ以上あり、その中に `language` も英語も無い時: そのカードを候補から外す。
  - 外した結果、候補が 0 になった時は、今の「まだ合う道具がありません」（Eve への相談）になる。**外した物を戻さない。**
- 困りごとの文そのものに国の名前がある時（例「スイスの取引先が…」）は、その国の道具を外さない（`noahRegions(困りごとの文)` に入っている国は、`region` と同じ扱いにする）。
- task 176 の `lib/noah-need-route.ts` にある「地域で外す」式を先に読み、同じ決まり（何を外し、何を残すか）にする。式そのものを import して使えるなら、使う。

### 3.4 道の中の技術の言葉を、人の言葉にする

今: 道の説明に「入れる物: texto」「AIM SHIELD（comprobar_mensaje）」のように、道具の定義の名前がそのまま出ます。

直した後: 新しいファイル `lib/noah-pain-words.ts` に、純粋な関数を 2 つ書く（通信も保存もしない）。

- `noahPlainInputLabel(name: string, locale: 'ja' | 'en'): string` — 入れる物の名前を、人の言葉にする。表（小文字にして、`_` と `-` を空白にしてから引く）: `text`・`texto`・`message`・`mensaje`・`content`・`body` →「文」、`query`・`q`・`search`・`keyword`・`consulta` →「探したい言葉」、`url`・`link`・`website` →「頁の URL」、`name`・`nombre` →「名前」、`date`・`fecha` →「日付」、`amount`・`price`・`monto` →「金額」、`email` →「メールアドレス」、`phone`・`tel` →「電話番号」、`address` →「住所」、`city`・`location`・`place` →「場所」、`language`・`lang`・`locale` →「言葉」、`limit`・`count`・`max results` →「件数」、`file`・`image`・`photo` →「ファイル」、`id` →「番号」、`country` →「国」、`company`・`company name` →「会社の名前」。表に無い名前は、`_` と `-` を空白にして、そのまま返す。
- `noahPlainToolLabel(name: string): string` — 道具の名前を、読みやすくする（`comprobar_mensaje` → `comprobar mensaje`。`_`・`-`・`.` を空白にし、`camelCase` を空白で分ける）。訳はしない（間違った訳を出さないため）。

`NoahPainEntrance` の道の表示で、入れる物と道具の名前に、この 2 つを通す。元の名前は、`title` 属性に残す（開発者が確かめられるように）。

### 3.5 戻るリンク（B が 1 行だけ直す）

`components/noah-pain-entrance.tsx` の `Noahに戻る` を、`ホームへ戻る` にする（0 章の決めた事 6）。

### 3.6 試験（新規 `tests/noah-search-empty.test.mjs`・`tests/noah-pain-region.test.mjs`・`tests/noah-pain-words.test.mjs`）

1. 0 件の画面: 「献立」→ こんだて、「割り勘」→ わりかん、「英語を勉強したい」→ たんごカード。`query` が空の時は、小さな Agent の段と Eve のボタンが無い。Eve のリンクの URL に、入れた言葉が入っていない。
2. 国と言葉: 日本語の人（`{ region: 'jp', language: 'ja' }`）で「届いたSMSが詐欺かどうか分からない」を通すと、道の道具に、スペイン語の道具・ケニアとナイジェリアの道具が無い。引数を渡さない時は、今と同じ結果（今ある試験が通る）。
3. 見本の 3 つ（選べた数）: それぞれ `evePainPlan(文, cards, { region: 'jp', language: 'ja' })` が、「まだ合う道具がありません」にならず、1 番目の道の道具が外されていない。
4. 言葉の表: `texto` →「文」、`query` →「探したい言葉」、表に無い `foo_bar` →「foo bar」。
5. 今ある `tests/` のうち、`eve-pain`・`noah-pain`・`noah-need` を読んでいる試験が通る。

## 4. 暗い背景・呼び名・使い方（A1・F1・F2。担当 C）

### 4.1 最初から暗い背景にする（A1）

今: `app/layout.tsx` の `<body>` は、`app/globals.css` の `--background:#f6f7f8`（明るい灰色）で描かれます。Noah の暗い色（`components/noah-service-shell.module.css` の `.shell`、`#080808`）は、JavaScript が動いて殻が描かれてから付きます。開いた直後に、明るい灰色の画面が一瞬出ます。

直した後:

- `app/noah/layout.tsx`（サーバー側の部品）が、子の前に `<style>` を 1 つ出す。中身は `html,body{background:#080808;color-scheme:dark}` と、明るい表示を選んだ人のための `html[data-noah-appearance="light"],html[data-noah-appearance="light"] body{background:#ffffff;color-scheme:light}`。`<style>` は `href` と `precedence` を付けず、`dangerouslySetInnerHTML` で出す（そのままの場所に出て、子より先に読まれる）。
- 明るい表示を選んだ人: `components/noah-shell.tsx` が `appearance` をどこから読んでいるかを確かめる（46 行目あたりで `meta[name="theme-color"]` を書き換えている）。
  - ブラウザの保存先（`localStorage`）に持っているなら、`<style>` のすぐ後に、小さな `<script>` を 1 つ出す（`dangerouslySetInnerHTML`。中身は、鍵を読んで `document.documentElement.dataset.noahAppearance = 'light'` を付けるだけ。`try/catch` で囲む）。鍵の名前は、殻が使っている定数を import して埋め込む。
  - サーバーからしか読めない（`/api/noah/profile?view=appearance`）なら、殻が読んだ時に、同じ値を `localStorage` の鍵 `noah-appearance-v1` にも書くようにし、上の `<script>` はその鍵を読む。次に開いた時から、明るい表示の人に暗い画面が出なくなる。
- 殻が `data-theme` を切り替える今の仕組みは、変えない。殻が描かれた後は、`html` の `data-noah-appearance` も今の値に合わせる（明るい ↔ 暗いを切り替えた時に、`html` の背景も変わるように）。
- `/noah` の外の頁（`/`・`/rockstaros` など）の背景は、変えない。`app/noah/layout.tsx` の `<style>` は、Noah の頁を離れると外れる。外れない時（クライアントの移動で `<style>` が残る時）は、`data-noah-appearance` と同じやり方で、`html[data-noah-surface]` のような印を殻が付け外しして、印がある時だけ効く書き方にする。
- 「保存先を準備しています…」の頁（`components/noah-browser-access.tsx`。持ち場の外）は、この段ではさわらない。背景が暗くなる事だけ、目で確かめる。

確かめ方: 開発サーバー（7 章）で `/noah` を `curl` し、HTML の中に `background:#080808` の `<style>` がある事を確かめる。試験（新規 `tests/noah-first-paint.test.mjs`）は、`app/noah/layout.tsx` を文字として読み、`<style>` と色がある事を確かめる（今ある `tests/noah-unified-ui.test.mjs` の、ファイルを読む作り方に合わせる）。

### 4.2 呼び名をそろえる（F1）

**戻るリンク。** 決まり（0 章の 6）: Noah の画面の中は「ホームへ戻る」。Noah の外から Noah へ戻るのは「Noahへ戻る」。

| ファイル | 今 | 直した後 |
| --- | --- | --- |
| `components/sky-marketplace.tsx` | タイムラインへ戻る、Noahに戻る | ホームへ戻る |
| `components/sky-tool-workspace.tsx` | マーケットへ戻る（2 か所） | ホームへ戻る |
| `components/sky-service-help.tsx`・`sky-service-help.module.css` | マーケットへ戻る | ホームへ戻る（CSS は、コメントか `content` かを読んで、画面に出る方だけ直す） |
| `components/sky-publisher-form.tsx` | Noahへ戻る | ホームへ戻る |
| `components/noah-store-guide.tsx` | Noahへ戻る | ホームへ戻る |
| `components/noah-goal-health.tsx` | Noahに戻る | ホームへ戻る |
| `components/noah-first-earning.tsx` | Noahへ戻る | ホームへ戻る |
| `components/esim-catalog.tsx` | Noahへ戻る | ホームへ戻る |
| `app/noah/terms/terms-page.tsx` | Noahへ戻る | ホームへ戻る |
| `app/api/noah/cloud-work/[[...action]]/route.ts` | Noahに戻る | Noahへ戻る（API が返す 1 枚の頁。Noah の殻の外） |
| `components/rockstar-account.tsx`・`rockstar-device-authorization.tsx`・`lib/eve-noah-navigation.ts` | Noahへ戻る | そのまま |

- 直す前に、それぞれのリンクの行き先を読む。行き先が Noah のホーム（`/noah`・`/noah#timeline`）ではない時（例: 1 つ前の一覧へ戻る）は、行き先に合う言葉にする（「一覧へ戻る」など、今ある言葉を使う）。その時は、報告に書く。
- 上の表は、`components`・`app`・`lib` を `rg -n "(Noahに戻る|Noahへ戻る|マーケットへ戻る|タイムラインへ戻る|ホームへ戻る|ホームに戻る)"` で探した結果（2026-12-11）。直す前に、もう一度同じ検索を流し、表に無い所があれば同じ決まりで直す。
- `components/noah-pain-entrance.tsx` の 1 行は、担当 B が直す（C はさわらない）。
- 辞書（`lib/noah-i18n*.ts`）の鍵は、日本語の文そのもの。画面の文を変えたら、辞書の鍵も同じ文になっている事を確かめる（「ホームへ戻る」の鍵は、もうある）。使わなくなった鍵（「マーケットへ戻る」など）は、ほかで使っていない事を `rg` で確かめてから、辞書から消す。
- これらの言葉を読んでいる今の試験は、新しい言葉に合わせて直す（決めた事が変わったため）。直した試験の名前と行を、報告に書く。

**旧名。** `/noah/publish`（コードの公開）の頁に、「ADD SKY TO YOUR TOOL」「smis一覧」「smis Cloud」が出ています。`rg -n -i "ADD SKY TO YOUR TOOL|smis" components app` で場所を探す（`lib/noah-i18n*` の訳の行も含む）。`docs/structure/06-naming.md` を読み、今の名前に直す: 「ADD SKY TO YOUR TOOL」→「ADD NOAH TO YOUR TOOL」、「smis一覧」→「Agent一覧」、「smis Cloud」→「Noah Cloud」。`06-naming.md` に別の決まりが書いてあれば、そちらに合わせる。**API の path・D1 の table・enum・環境変数・ファイルの名前は変えない**（`AGENTS.md` §2）。画面に出る文字だけ直す。

**スマホの下の 3 つ**（`components/noah-shell.tsx` の `mobileHomeNav`）: 「ホーム／検索／保存」。

- 1 つ目: `view === 'discover'` の時の「探す」（Compass の絵）をやめ、いつも「ホーム」（Home の絵）。`aria-current="page"` は、ホームにいる時に付ける（今の `view === 'discover'` の枝の付け方を、両方の時に使う）。
- 3 つ目: 「保存済み」→「保存」。
- 「探す」「保存済み」の鍵をほかで使っていない時は、辞書から消す。使っている時は残す。

**メニューの残りの枠**（今「neuron　2,400 / 2,400 neuron」）: メニューの部品（`components/noah-account-menu*.tsx` か、`noah-shell.tsx` が `usageMeter` を渡している先）を読む。

- 大きく出す言葉を「今日の無料クラウド」と「残り N%」にする。`N` は、残り ÷ 上限 × 100 を、小数を切り捨てた数。
- 元の数（「2,400 / 2,400 neuron」）は、その下に小さく出す。
- **先に、この枠が本当に「1 日ごとの、無料の、クラウドの枠」かを確かめる。** 利用状況の頁（`components/noah-usage*.tsx`、辞書は `lib/noah-i18n-usage*.ts`）が、同じ枠を何と呼んでいるかを読む。利用状況の頁の呼び名と違う時は、利用状況の頁の呼び名に合わせる（事実と違う言葉を出さない）。合わせた言葉を、報告に書く。

**eSIM の頁の題**（今「RockstarOS利用用 SIM / eSIM」）: 「続けて使うための eSIM」にする。場所は `rg -n "利用用 SIM" components app lib` で探す。`<title>`（metadata）と、頁の中の見出しの両方。

### 4.3 「使い方」をメニューに入れる（F2）

`components/noah-shell.tsx` のメニュー（`<NoahAccountMenu>` の子）の、「操作の設定」のリンクの**すぐ上**に、「使い方」のリンクを足す。行き先は `/noah/help`。絵は `lucide-react` の `CircleHelp`（無ければ `HelpCircle`）、大きさ 19。`aria-current` は、`pathname === '/noah/help'` の時に `page`。`groupedMenu` の時も、そうでない時も出す。

### 4.4 「使い方」のカード（`components/noah-howto-card.tsx`）

> 2026-12-25 に足した（R-noah-home-04・05。W-noah-home-3・4）。
> - ホームには、使い方のカードとは別に、何をするサイトかの 1 文を出す（成果の所が無い表示〔検索・絞った時・道具の一覧など〕には出さない）。
> - 初めての人には、ホームの本物の部品を 1 つずつ囲む案内の 1 段目が、自動で 1 回だけ出る（`components/noah-home-guide.tsx`・`lib/noah-home-guide.ts`）。出した時点で印を残す（cookie `noah_guide`。cookie が使えない時は、そのタブの間の保存先）。閉じずに別の頁へ行って戻っても、もう自動では出さない。
> - 指す部品には `data-noah-guide` の印を付ける。段は、ジャンルの列（無ければ一覧の表示設定）→ 一番上の動く表紙のカード（無ければ最初のカード）→ 成果の所 → 歩く Eve（指す間は止まる）。1 段目は、開いてすぐ見えている物にする。部品が無い段は飛ばす。
> - 案内の箱は、指す部品のすぐ下（入らなければ上）に置き、指す部品を隠さない。見えている割合は `scripts/test-noah-home-guide-browser.mjs`（本物の Chromium）で測る。80% より小さければ落ちる。
> - カードの「場所を見る」を押すと、案内を開き直せる。
> - ほかの開き直す入口は、`/noah/help`（`/noah?guide=1`）と、一覧の表示設定の「場所を見る」。

> 2026-12-25 の午後に足した（R-noah-home-06・10・11・12。W-noah-home-5 の残り・8・9）。
> - 一覧より上に置くのは、何をするサイトかの 1 文・成果の所・案内のカードの 3 つだけ。願いの入口・相棒の案内・目的の欄・パッケージの列は、消さずに、一覧の中の「動く表紙の段の後」へ移した（`components/noah-pin-home.tsx` の `afterCovers`。中身が無い時は、段ごと隠す）。スマホの表紙の格子では、パッケージの列だけは、今までどおり 2 列の高さがそろう所（5 枚目の後など）に置き、ほかの物は動く表紙の段の後に置く。検索・ジャンル・並びの操作は、今の所のまま。
>   - その日の最初に開いた時だけ出る「今日のピース」の知らせ（`components/noah-daily-piece.tsx`。設定 `NOAH_CHARACTERS` が開いている時だけ）は、動かしていない。1 文よりさらに上に、1 段で出る。3 つの中に数えるか、動く表紙の後へ移すかは、本人が決める。
> - 並びに「ランキング」を足した（`order=rank`）。直近 30 日（候補）にサインインしてつないだ人の数が多い順で、同じ数は id の順。カードの題の下に、順位を字で出す（同じ数は同じ順位。つないだ人がいないカードには出さない）。検索・ジャンル・提供元で絞っている時は、並びはランキングの順のままで、順位の数字は出さない（全体の順位と読みまちがえないため）。人数・人の順位・値段の順は出さない。
> - 人数は、1 日に 4 回（候補）、その回の 1 つの要求だけが数えて、表（`drizzle/0143_noah_rank_counts.sql`）に置く（`lib/noah-directory-rank.ts`）。運営者（`NOAH_REVIEWER_USER_IDS`・`NOAH_REVIEWER_OWNER_SCOPES`）の接続は数えない。表が無い間は、順位なしで id の順。
> - 数えるのは、サインインしてつないだ人だけ。ブラウザだけの人（`noah-browser:`）は、Cookie を捨てるだけで何人でも作れるので数えない。アカウントをいくつも作る道は残る（登録の口の上限だけ）。自分の Agent に自分でつないだ時は、1 人に数える（軽いので、今は除かない）。ランキングの数は、サインインしてつないだ人だけ。詳細の「つないだ人」（ブラウザだけの人も入る）とは、数え方が違う。
> - シルバと Eve への文字の入口「シルバ: 銘柄情報」「Eve を開く」を、一覧の表示設定の中に置いた（昭和の画面でも 2027 の画面でも同じ。行き先は 2 体と同じ）。2 体が出ない時も、ここから同じ所へ行ける。
> - 昭和の画面で止めた動画には、表紙の 1 枚目の絵を出す（`components/noah-era-still.ts`。絵がまだ無い動画は、1 枚目が読めた所で止める）。

初めての人に、一覧の 1 枚目で、使い方の 4 行を 1 回だけ見せます。

- `useNoahHowtoCard()`:
  - 見たかどうかは、cookie `noah_howto` で持つ（`document.cookie`。`HttpOnly` ではない。`Path=/noah; Max-Age=31536000; SameSite=Lax`。`https` の時は `Secure`）。cookie にする理由: 段 3 で、一覧の最初の 20 枚をサーバー側で描く時に、サーバーが「この人に使い方のカードを出すか」を読めるようにするため。
  - 最初に描く時（サーバー側と、ブラウザで描き始めの 1 回目）は `show: false`。ブラウザで cookie を読んだ後、`noah_howto` が無ければ `show: true` にし、同時に `noah_howto=seen` を書く（次に開いた時は出ない）。同じ頁を見ている間は、出したままにする。
  - `dismiss()`: `show` を `false` にし、`noah_howto=closed` を書く。
  - cookie が書けない環境（設定で止めている人）では、`sessionStorage` の鍵 `noah-howto-v1` を見て、その開いている間に 1 回だけ出す。どちらも使えない時は、出さない。
- `NoahHowtoCard({ onClose })`: カードの中身。
  - 見出し「はじめての方へ」。
  - 4 行。**言葉は、`/noah/help` の「はじめての流れ」の 4 行と同じにする**（`app/noah/help/page.tsx` が出している部品を読んで、同じ `t('…')` の鍵を使う。新しい文を書かない）。番号 1〜4 を付ける。
  - リンク「使い方を見る」→ `/noah/help`。
  - 閉じるボタン（× の絵。`aria-label`「使い方を閉じる」）。押すと `onClose()`。
- 見た目: 格子の 1 枚分のカード。今あるカード（`components/noah-agent-pin.tsx` と、その CSS）と同じ角の丸み・枠・背景の変数を使う。絵は入れない（文字だけ）。押す所は 44px 以上。390px で、4 行が切れずに読める。
- 新しい言葉（「はじめての方へ」「使い方を見る」「使い方を閉じる」）は、`lib/noah-i18n-howto.ts` に 5 言語の訳を書く。

### 4.5 本番の検査に足す（`scripts/noah-prod-check.mjs`）

改善案 F の「確かめ方」のうち、この段の 2 つと、A1 の 1 つを足す。まず script を読み、今の検査の足し方（画面ごとの記録、`画面の誤り` の数え方）に合わせる。

1. **戻るリンクの言葉**: Noah の全部の画面で、文字が「…戻る」で終わるリンクとボタンを集める。「Noahに戻る」「マーケットへ戻る」「タイムラインへ戻る」が 1 つでもあれば、画面の誤りにする。
2. **旧名**: 画面に見える文字に「smis」「ADD SKY」があれば、画面の誤りにする（大文字と小文字を区別しない）。
3. **最初から暗い**: `/noah` を開き、最初の応答の HTML に `background:#080808` がある事を確かめる。無ければ、画面の誤りにする。

script の試験（`tests/noah-prod-check*.test.mjs` があれば）に、足した検査の試験を足す。本番（avoado.si）に向けて script を流すのは、C はしない（Claude が、公開の後に流す）。

### 4.6 C の合格の条件

- 新しい試験が全部通る。直した今の試験が通る。
- `rg -n "(Noahに戻る|マーケットへ戻る|タイムラインへ戻る)" components app lib` の結果が、辞書の訳の行も含めて 0 件。
- `rg -n -i "ADD SKY TO YOUR TOOL|smis一覧|smis Cloud" components app lib` が 0 件。
- 開発サーバーで `/noah` の HTML に `background:#080808` がある。
- `npx tsc --noEmit` が通る。`npx oxlint <変えたファイル>` に新しい指摘が無い。

## 5. ホームの数を 2 つ数える（担当 D）

### 数える物

1. ホームを開いた人のうち、カードを 1 枚でも押した人の割合。
2. 検索のうち、0 件で終わった割合。0 件だった検索の、分野ごとの件数。

どちらも、人を見分けない数だけを残します。入れた言葉は残しません。

### 置き場所（migration を足さない）

R2（`env.BUCKET`）に、1 日 1 つの JSON を置きます。

- 鍵: `noah/home-signals/v1/<日付>.json`。日付は日本時間の `YYYY-MM-DD`。
- 中身: `{ "version": 1, "date": "2026-12-11", "homeOpen": 0, "homeCard": 0, "search": 0, "searchZero": 0, "zeroTopics": { "life": 0, … } }`。`zeroTopics` の鍵は、`lib/noah-pins.ts` の `NOAH_PIN_TOPIC_LABELS` の鍵だけ。
- 書き方: 読む → 1 足す → 書く。書く時に `onlyIf: { etagMatches: 読んだ時の etag }`（無かった時は `onlyIf: { etagDoesNotMatch: '*' }`）を付け、ぶつかった時（`put` が `null` を返した時）は読み直して、3 回までやり直す。3 回ぶつかったら、その 1 回は数えない（画面には何も出さない）。
- `BUCKET` が無い環境では、何もせず 204 を返す。
- 先に、`lib/noah-trial.ts`（300 人の試行の数え方）と `lib/noah-stats-server.ts` を読む。今ある D1 の表に、**表の形を変えずに**この 4 つの数を足せる所があれば、R2 ではなく、そちらを使う（その時は、報告に理由を書く）。少しでも表の形を変える必要があれば、R2 にする。

### 入口（`POST /api/noah/home-signal`）

- 本文: `{ "kind": "home_open" | "home_card" | "search" | "search_zero", "topic"?: string }`。`topic` は `search_zero` の時だけ。それ以外の鍵・値は 400。本文は 200 バイトまで。
- 同じサイトからの呼び出しだけ受ける（`Sec-Fetch-Site` が `same-origin`、または `Origin` が自分の origin。どちらも無い時は 403）。今ある入口に、同じ確かめ方の関数があれば、それを使う（`rg -n "Sec-Fetch-Site" lib` で探す）。
- 本人の確認（cookie）は読まない。IP も残さない。
- 返事は 204（本文なし）。`Cache-Control: no-store`。
- 書き込みは、`waitUntil` があれば、返事の後に回す（`lib/noah-pins-server.ts` が `waitUntil` を渡している書き方を読んで合わせる）。

### 純粋な部分（`lib/noah-home-signals.ts`。通信も保存もしない）

- `NOAH_HOME_SIGNAL_KINDS`、`parseNoahHomeSignal(body: unknown)`（形の確かめ）、`applyNoahHomeSignal(day, signal)`（1 足した新しい `day` を返す）、`noahHomeSignalDate(now: number)`（日本時間の日付）、`noahHomeSignalRates(days)`（割合の計算。分母が 0 の時は `null`）。
- `noahSearchTopic(query: string)`: 入れた言葉から分野を決める。`lib/noah-pins.ts` の `noahPinTopic(query, '')` を使う。**言葉そのものは、どこにも送らない・残さない。** 分野の id だけを送る。

### ブラウザ側（`components/noah-home-signals.tsx`）

- `NoahHomeSignals()`: 何も描かない部品。
  - 出た時: `sessionStorage` の鍵 `noah-home-open-v1` が無ければ、`home_open` を送り、鍵を書く（タブを開いている間に 1 回）。
  - カードを押した時: `document` に `click` の聞き役を 1 つ付ける（capture）。押された物が `#noah-collection` の中の `a[href]`（Agent の詳細・小さな Agent・パッケージへのリンク）の時、鍵 `noah-home-card-v1` が無ければ、`home_card` を送り、鍵を書く。部品が外れる時に、聞き役を外す。
- `noahSearchSettled(query, total)`: 検索の結果が来た時に、担当 A の部品が呼ぶ。
  - `query` の前後の空白を取り、空なら何もしない。
  - 打っている途中の言葉を数えないために、**2 秒待つ**。待つ間に、別の `query` でもう一度呼ばれたら、前の分は捨てる。2 秒たったら、`total === 0` の時は `search_zero`（`topic` 付き）、そうでない時は `search` を送る。
  - 同じタブで、同じ `query` は 1 回だけ数える（`sessionStorage` に、言葉そのものではなく、言葉の SHA-256 の先頭 12 文字を入れた配列で覚える。50 個まで）。
  - 1 つのタブで送るのは、30 回まで。
- 送り方: `navigator.sendBeacon` があれば使う（`Blob` の `type` は `application/json`）。無ければ `fetch`（`keepalive: true`、`credentials: 'omit'`）。失敗しても、画面には何も出さない。
- `sessionStorage` が使えない環境では、何も送らない。

### 読む所（審査者だけ）

`/noah/review/stats/internal`（`components/noah-stats-report.tsx`、`lib/noah-stats-server.ts`）に、「ホームの数」の節を足す。直近 14 日の表（日付・ホームを開いた数・カードを押した数・割合・検索の数・0 件の数・割合）と、14 日分の「0 件だった検索の分野」の合計を出す。審査者だけが読める今の守り（`app/api/noah/stats/route.ts` と頁の守り）の内側に置く。公開の集計（`NoahPublicStats`）には出さない。言葉は `lib/noah-i18n-home-signals.ts` に訳を書く。

### 試験（新規 `tests/noah-home-signals.test.mjs`）

1. `parseNoahHomeSignal`: 正しい 4 種類を通す。知らない `kind`・余分な鍵・知らない `topic`・`search` に `topic` が付いた物は、通さない。
2. `applyNoahHomeSignal`: それぞれの `kind` で、決まった数だけが 1 増える。元の `day` は変わらない。
3. 入口: 偽物の `BUCKET`（`get`・`put` を持つ。`onlyIf` を見て、etag が違えば `null` を返す）で、2 つの書き込みがぶつかった時に、両方が数えられる。`Sec-Fetch-Site: cross-site` は 403。`BUCKET` が無い時は 204 で、何も書かない。
4. `noahHomeSignalDate`: 日本時間の 0 時の前後で、日付が正しく変わる。
5. `noahHomeSignalRates`: 分母が 0 の時は `null`。
6. ブラウザ側: 送る本文に、入れた言葉が入っていない（`noahSearchSettled('献立', 0)` を、偽物の時計と偽物の `sendBeacon` で流し、送った本文が `{"kind":"search_zero","topic":"…"}` の形だけである事）。

## 6. 段 1 の合格の条件（改善案の表のとおり）

1. スマホ幅で、最初の 30 枚の題名が全部読める（「…」で切れた日本語の題名が無い）。
2. 0 件の画面から、Eve へ行ける。
3. 困りごとの見本（選べた数）が、日本語の人に合う道具に着く。

1 と 2 は、手元の開発サーバーで、一覧の API を本番の読み取りに差し替えて確かめる（Claude が行う）。3 は、試験と、公開の後の本番の画面で確かめる。

## 7. 作る人への共通の決まり

- 最初に `pwd`。渡されたフォルダ（git の作業用の写し）の中だけで作る。`/home/claude/rock` 本体はさわらない。
- `node_modules` は、もうつないである。`npm ci`・`npm install` はしない。
- 読む順は、`AGENTS.md` §1 のとおり（`node scripts/map.mjs noah <話題>`、大きいファイルは `node scripts/map.mjs outline <file>`）。全体の検索はしない。`rg` は、パスを絞って使う。**`rg` の結果は、いつも `| cut -c1-240` を付ける**（1 行が何万字もある CSS があるため）。
- コミットはしない。変えたファイルは、そのまま置いておく（Claude が差分を読んでからコミットする）。
- 試験は、自分に関係する物だけを流す: `node --experimental-strip-types --test tests/<名前>.test.mjs`。`npm test` の全部（約 9 分）と `npm run verify` は流さない（機械が 2 コアで、ほかの担当と同時に動いているため）。最後に 1 回だけ `npx tsc --noEmit` を流す（数分かかる）。
- 変える前の main で、もう落ちている試験が 33 個ある（`tests/noah-back-navigation`・`noah-business`・`noah-detail-plain`・`noah-draft-storage-panel`・`noah-maintenance-ui`・`noah-operation-panel`・`noah-project-detail-ja`・`noah-ready-ui`・`noah-resale`・`noah-reviewer`・`rockstar-device-authorization-ui` の一部）。これらは、この作業の前から落ちている。直さない。自分の変更で、落ちる数が増えていない事だけ確かめる（変える前に 1 回流して数を控え、変えた後と比べる）。
- 試験を消さない。試験だけ通る作りにしない。今ある試験の期待を直すのは、この仕様書の「決めた事」で画面の言葉や並びが変わった所だけ。直した所は、全部、報告に書く。
- 画面に出す新しい言葉は、全部 `t('日本語の文')` を通し、自分の辞書のファイルに、en・zh-CN・ko・es・ar の順で 5 つの訳を書く。
- 色・角の丸み・余白は、今ある変数と部品を使う。新しい色を直に書かない（`#080808` と `#ffffff` の 2 つは、4.1 の `<style>` だけ）。
- 「解約しにくい」「データ無制限」を、画面に書かない。
- 開発サーバー: `npx vinext dev --port <渡された番号>`（起きるまで 1 分ほど。メモリーを 3GB 使うので、要る時だけ起こし、終わったら自分が起こした物だけを止める）。`curl http://localhost:<番号>/noah` で HTML を読める。手元の D1 は空なので、`/api/noah/discover` は 503 を返す。一覧の中身が要る確かめは、試験でする。
- 最後の報告（日本語。やさしい言葉で、短い文で）:
  1. 変えたファイルの一覧（新規・変更）。
  2. 仕様書のどの項目を、どう作ったか。仕様書と違う形にした所と、その理由。
  3. 流した試験の命令と、結果（通った数・落ちた数）。`tsc` の結果。
  4. 直した今の試験（ファイル・行・前の期待・後の期待）。
  5. できなかった事、確かめられなかった事、持ち場の外で直してほしい所。
