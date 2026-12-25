# 381 — 調べ物で読む場所を、本人が選べるようにする（同じ運営者の 4 つ）

作成: 2026-12-25（Fable）。実装する人: Opus（この作業票と同じ PR）。先に要る物: [作業票 380](380-eve-send-guards-and-rewrite.md)（同じ PR。先に入っている事）。設計: [設計して渡す Eve](../../docs/noah/eve-design-and-handoff-20261225.md) の 5.5。

## なぜ

本人の答え（2026-12-25 17:25）。問 4「調べ物で読める場所を増やしますか。今は日本語版ウィキペディアだけです」に、「考えて」。

考えた結果（Fable。設計書の 5.5）。

- 場所を足す条件は 5 つ。公式の口がある（画面を読み取らない）。鍵・登録・契約が要らない。運営者の決まりが、プログラムからの読み取りを許している。出どころの URL を付けて短く引ける。外へ出るのは、引く言葉だけ。
- 場所を足すと、引く言葉を知る相手が増える。だから、**同じ運営者（ウィキメディア財団）の場所から足す。** 読み方（`api.php`）が今と同じなので、コードは 1 つで済む。
- 既定は、今のまま（日本語版ウィキペディアだけ）。足すのは、本人が決まりのファイルに書いた時だけ。
- 運営者が増える場所（法令・論文・補助金）は、口の形が違い、決まりの確かめも要る。別の作業票（[385](385-eve-search-places-second.md)）にする。

確かめた事（2026-12-25、クラウドの作業場から、今の User-Agent で 1 回ずつ）: `ja.wikibooks.org` と `ja.wiktionary.org` は、今と同じ読み方で、本文（`extract`）と URL が返った。`ja.wikipedia.org` と `en.wikipedia.org` は、429（API への依頼が多すぎる、の文）が返った。作業場の出口の番地が、ほかの利用と一緒に数えられているためと見ている。本人の Mac では、まだ確かめていない。**429 は、本人の Mac でも起きうる。読めない場所は飛ばして、ほかの場所で続ける作りにする。**

だれの何が楽になるか: 本人は、決まりのファイルに 1 行足すだけで、調べ物の担当が、英語版の百科事典と教科書も読める。日本語の項目が薄い技術の話で、調べ物が止まらなくなる。

## 守る事（全部の変更に当てはまる）

1. 今ある試験を消さない。この PR より前からある試験は、書き換えない。この PR で足した試験ファイルは、決まりが増える所（読み取った決まりの行の数、節の名前の一覧）だけ直してよい。弱めない。
2. 決まりのファイルに新しい節が無い時は、今の動きを 1 つも変えない。モデルへの問いの文・形の指定・読む先・ページの選び方・計画の文（`scope`）は、今と同じ。
3. 読む先は、コードの表にある 4 つのホストだけ。決まりのファイルからホストを読まない。`redirect: 'error'`。ページの URL が、そのホストで始まる物だけを使う（今と同じ確かめ）。
4. 外へ出るのは、引く言葉だけ（今と同じ）。User-Agent は今のまま。
5. 読む場所は、計画に書いて、本人が採用の前に見られるようにする。保存した計画の場所と、動かす時の場所が違えば、今の誤り（`計画の工程とモデルの版が一致しません。`）。
6. 試験は、通信をしない（偽の `transport`）。
7. npm の依存を足さない。`app/`・`components/`・`lib/eve-crew.ts` を変えない。

## 0. 先に、380 の見直しの 1 点を直す（[作業票 380](380-eve-send-guards-and-rewrite.md) の 11 章の 4）

- `lib/eve-handoff.ts` の `handoffStep`: 続けるモデルが無い時の誤りを `Object.assign(Error('続けるモデルがありません。'), { stalled: cause })` にする（文は変えない）。
- `scripts/eve-crew.mjs` の `crewChat`: 誤りに `held` か `stalled` があれば、その理由で `onHeld` を呼んでから、同じ誤りを投げ直す。
- `tests/eve-handoff-ready.test.mjs` に足す: 続けるモデルの無い `codex` の席で、Codex が時間切れ → `続けるモデルがありません。` で止まり、同じ `rest` の次の工程は、Codex を呼ばずに `resting` になる（その先で、続けるモデルが無いので、同じ文で止まる）。`handoffStep` の誤りに `stalled` が付く。
- 今ある試験の、この誤りの文の比べ方は変えない（文は同じ）。

## 1. `lib/eve-search-places.ts`（新しく作る。表だけ）

```ts
// 調べ物の手が読める場所。ここに無いホストは、読まない。
export const SEARCH_PLACES = [
  { host: 'ja.wikipedia.org', name: '日本語版ウィキペディア', lang: 'ja' },
  { host: 'en.wikipedia.org', name: '英語版ウィキペディア', lang: 'en' },
  { host: 'ja.wikibooks.org', name: '日本語版ウィキブックス', lang: 'ja' },
  { host: 'ja.wiktionary.org', name: '日本語版ウィクショナリー', lang: 'ja' },
] as const;
export type SearchHost = (typeof SEARCH_PLACES)[number]['host'];
/** 何も決めていない時に読む場所。 */
export const DEFAULT_SEARCH_HOSTS: readonly SearchHost[] = Object.freeze(['ja.wikipedia.org']);
/** 表にあるホストだけで、重なりが無く、1 つ以上で、表の順に並んでいるか。 */
export function validSearchHosts(value: unknown): value is SearchHost[]
```

`scripts/eve-crew.mjs` の `SEARCH_HOST` は、今の名前と値のまま残す（`DEFAULT_SEARCH_HOSTS[0]` と同じ値）。

## 2. `lib/eve-rules.ts`（`## 調べ物で読む場所` の節）

```markdown
## 調べ物で読む場所
- 日本語版ウィキペディア: 読む
- 英語版ウィキペディア: 読む
- 日本語版ウィキブックス: 読まない
- 日本語版ウィクショナリー: 読まない
```

- 節の名前の一覧に `調べ物で読む場所` を足す。
- 名前は、表の `name` の 4 つ。知らない名前: `N 行目: 読む場所は 日本語版ウィキペディア / 英語版ウィキペディア / 日本語版ウィキブックス / 日本語版ウィクショナリー から選んでください。`
- 値は `読む` か `読まない`。違えば `N 行目: 値は「読む」か「読まない」です。`
- 書いていない場所: 日本語版ウィキペディアは `読む`、ほかは `読まない`。
- 節があって、読む場所が 1 つも無くなる時は、ファイルの最後で `「## 調べ物で読む場所」で、読む場所が 1 つもありません。` を投げる。
- 型: `EveRules.places: SearchHost[] | null`。節が無ければ `null`（既定）。節があれば、読む場所のホストを、表の順で。凍らせる。
- `describeEveRules`: `断られた時: …` の行の前に、1 行足す。`調べ物で読む場所: ` + 読む場所の `name` を `・` でつないだ物（`null` の時は `日本語版ウィキペディア`）。380 の後は 9 行なので、10 行になる。

## 3. `scripts/eve-crew.mjs`（`lookUp`）

```js
export async function lookUp(ask, child, inputs, signal, transport = fetch, hosts = DEFAULT_SEARCH_HOSTS, pause = ms => new Promise(done => setTimeout(done, ms)))
```

### 3.1 場所が既定（`['ja.wikipedia.org']`）の時

今と同じ。モデルへの問い・形の指定・読み方・ページの選び方・誤りを、1 つも変えない。足すのは、2 回目より後の読み取りの前に `await pause(100)` を入れる事だけ（運営者の作法。「1 本の接続で、少し間をあける」）。

### 3.2 場所が既定と違う時

1. 引く言葉。英語の場所（`lang: 'en'`）が 1 つでもある時だけ、モデルへの問いに英語の見出し語を足す。
   - システムの文の最後に足す: `englishには、同じ題材を英語の百科事典で引く見出し語を、大事な順に1〜3個入れる。各語は英語の短い名詞句1つ。`
   - 例の答えを `{"queries":["QRコード","文字コード"],"english":["QR code","Character encoding"]}` にする。
   - 形の指定に `english`（1〜3 個、各 1〜60 文字の文字列の配列）を足し、`required` にする。
   - 英語の場所が無い時は、問いも形も、今と同じ。
   - `english` は、今の `queries` と同じやり方で整える（文字列だけ・前後の空白を取る・60 文字まで・3 個まで）。
2. 場所ごとに、今の読み方（見出しを引く → 無ければ全文検索で、題に言葉が入る物だけ）で、ページの並びを作る。日本語の場所は `queries`、英語の場所は `english` を使う。英語の場所では、`query.split('の')[0]` の言い換えをしない（見出しそのものだけを引く）。URL の確かめは、その場所のホストで行う。
3. 場所は、渡された順に、1 つずつ読む（同時に読まない）。読み取りの間に `await pause(100)`。
4. 読めない場所（`response.ok` でない・つながらない・JSON でない）は、その場所だけを飛ばして、次の場所へ進む。本人が止めた時（`signal` が止まった時）は、止める。
5. まとめ方。場所ごとの並びから、1 つずつ順に取る（1 周目に各場所の 1 番目、2 周目に各場所の 2 番目…）。同じ URL は 1 回だけ。全部で 3 ページまで。1 ページは今と同じ 3,000 文字まで。
6. 1 ページも無い時: 読めた場所が 1 つでもあれば、今の `資料なし`（`nothingFound`）。全部の場所が読めなかった時は、今の `検索先の応答なし`。

## 4. `scripts/eve-team-amc.mjs`（計画に、読む場所を書く）

- `pinTeam(request, options)`: 調べ物の担当（`engine.work === 'search'` になる行）で、`options.places` があり、既定（`['ja.wikipedia.org']`）と違う時だけ、その行に `places: [...options.places]` を足す。既定と同じ時と、無い時は、欄を足さない（今の計画と同じ形のまま）。
- `teamContract(request)`: 行に `places` がある時、`engine.work === 'search'` で、`validSearchHosts(engine.places)` が真で、既定と同じでない事。違えば、今の誤り（`計画の工程とモデルの版が一致しません。`）。
- `scope`: `'検索の言葉を ' + (engine.places ?? [SEARCH_HOST]).join('・') + ' に送る。'`。`places` が無い時は、今の文と 1 字も変わらない。
- 実行: `look(crewed, child, inputs, signal, undefined, engine.places)`（`places` が無ければ `undefined` を渡し、`lookUp` の既定が使われる）。

## 5. `scripts/eve-amc.mjs`（決まりを渡す）

決まりのファイルを 1 回だけ読んで、役割表と読む場所を返す関数を足す。今ある `standingCrew(load, warn)` は、名前と動きを変えない（中でこの関数を使ってよい）。

```js
export function standingRules(load = loadEveRules, warn = console.error) → { crew: Crew | undefined, places: SearchHost[] | null }
```

- `goal` と `init` と `rewrite`: `draft(directory, request, { places })`。`--crew` を付けた時も、決まりのファイルの `places` を使う（`null` なら渡さない）。
- 決まりのファイルを読めない時の警告が、1 回の命令で 2 回出ないようにする。
- `rewrite`（380）で作る新しい計画の場所は、その時の決まりのファイルの場所（前の計画の場所ではない）。

## 6. 試験

### 6.1 `tests/eve-rules.test.mjs`（足す。行の数だけ直す）

読める形（4 行全部・1 行だけ・英語版だけ `読む` で日本語版を `読まない`）。読めない形（知らない名前・値が違う・同じ名前 2 回・全部 `読まない`）。節が無い時 `places` は `null`。`describeEveRules` が 10 行で、9 行目が上の文。見本（`examples/eve-agent-engineering/EVE.md`）は、既定と同じまま。

### 6.2 `tests/eve-search-places.test.mjs`（新しく作る）

1. `validSearchHosts`: 通る物（1 つ・4 つ）。通らない物（空・重なり・表に無いホスト・順が逆・文字列・`null`）。
2. 既定の時の `lookUp`（偽の `transport`・偽の `ask`）: 問いの文と形の指定が、今の物と同じ（この試験の中に、今の文字列を書き写して比べる）。読む先が `https://ja.wikipedia.org/w/api.php` だけ。`pause` が、2 回目より後の読み取りの前に 100 で呼ばれる。
3. 日本語版と英語版の 2 つ: 問いに `english` がある。日本語版は `queries`、英語版は `english` で引く。ページが、日本語 1 番目 → 英語 1 番目 → 日本語 2 番目の順で 3 つ。英語版のページの URL が `https://en.wikipedia.org/` で始まる。
4. 日本語の場所だけ 2 つ（ウィキペディアとウィキブックス）: 問いに `english` が無い。
5. 片方が 429: 飛ばして、もう片方のページだけで続く。両方が 429: `検索先の応答なし`。片方が 429 で、もう片方に資料が無い: `資料なし`（`nothingFound`）。
6. 別のホストの URL を返すページは、使わない。**どの場所の組でも、読む先のホストが、表の 4 つのどれかである事。**
7. 本人が止めた時（`signal`）は、次の場所へ進まずに止まる。
8. 計画: `places` が既定と違う時だけ、調べ物の行に `places` があり、`scope` に `ja.wikipedia.org・en.wikipedia.org` がある。既定の時の `scope` は、今の文と同じ。`engines` の `places` を書き換える（表に無いホスト・重なり・既定と同じ・調べ物でない行に足す）→ `計画の工程とモデルの版が一致しません。`
9. 実行: 偽の `look` に、6 つ目の引数として場所が届く。既定の計画では `undefined`。

## 7. 検証（この順に動かし、結果を報告に書く）

1. `node --experimental-strip-types --test tests/eve-search-places.test.mjs tests/eve-rules.test.mjs tests/eve-crew.test.mjs tests/eve-rewrite.test.mjs tests/eve-handoff-ready.test.mjs tests/eve-language-team.test.mjs`（全部合格）。
2. `node --experimental-strip-types --test --test-concurrency=2 tests/eve-*.test.mjs`。新しく落ちる試験が 0。前から落ちているのは `eve-revenue-orders` の 1 件だけ。
3. `NODE_OPTIONS=--max-old-space-size=6144 npm run typecheck`、`npm run lint:product`。どちらもエラー 0。
4. `git status` で、変えたファイルが、この作業票に書いた物だけである事。

## 8. やらない事

- 運営者が増える場所（e-Gov 法令・arXiv・OpenAlex・jGrants）を足す事（[作業票 385](385-eve-search-places-second.md)）。
- 鍵・登録・契約の要る口を使う事。画面の読み取り。
- Web 版の Eve の調べ物（`lib/eve-part-research.ts`）を変える事。
- 文書（`docs/`・`CHANGELOG.md`・`codex/tasks/`・`examples/`・`data/`）を書く事。コミットと push。Fable が行う。

## 9. 報告に書く事

変えたファイルの一覧。7 章の 1〜3 の結果（件数）。作業票と違う作りにした所と、その理由。分からなかった所。

## 10. 見直しで変えた事（2026-12-25、Fable。Opus の実装を読んだ後）

1. `lib/eve-search-places.ts` に、既定と同じ場所かを見る `usualSearchHosts(hosts)` を足した（3 か所で使う）。
2. `lookUp` は、モデルに聞く前と、読む前に、場所の並びを表と照らす。合わない時は `計画の工程とモデルの版が一致しません。`
3. `teamContract` は、調べ物をしない行（役割表の無い計画・模擬回答・引き継ぐ担当・組込みの処理）の `places` も断る。
4. `--model` と `--replay` の計画は、調べ物をしないので、決まりのファイルを読まない。`--crew` を付けた `goal`・`init` と、`rewrite` は、読む（読めない時の警告は、1 回の命令で 1 回だけ）。「決まりのファイルの役割表を使います。」は、その役割表を本当に使う時だけ出す。
5. 途中で読めなくなった場所は、それまでに読めたページを残し、その先は読まない。1 ページも返さなかった場所と、引く言葉の無かった場所（英語の見出し語をモデルが出さなかった時）は、「読めた場所」に数えない。
6. 節があっても、読む場所が既定と同じなら、計画は、節が無い時と同じ形になる。
7. 分かっている残り: 本物のサイトは、試験では呼んでいない。本人の Mac から英語版を読めるか、小さいモデルが良い英語の見出し語を出せるかは、まだ確かめていない（[作業票 379](379-eve-ready-check-on-mac.md) の後に、目標 1 つで見る）。既定の 1 か所だけの時に 429 が返ると、今までどおり、その調べ物の担当は止まる。
