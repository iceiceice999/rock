# 472 — 検算（Jev が元の資料から計算し直して、合格を出す）

表から選ぶ・数える・足す・並べる仕事で、Jev が元の資料から計算し直し、答えが合っているかを確かめる。モデルの意見は使わない。

作成: 2027-01-01（Claude）。2027-01-02 仕上げ。実装する人: Codex。状態: **未着手。設計は仕上げ済み。コードは無い。**

設計の正本: [検算 — Jev が元の資料から計算し直して、合格を出す](../../docs/services/jev-recompute-20270101.md)。下の「○ 章」は、この設計書の章の番号である。短い版は[04 の書式の 1 枚](../../docs/services/jev-recompute.md)。入口は[穴の地図](../../docs/services/eve-design-gaps-20270101.md)の 2 番。

**設定は閉じたまま作る。開けるのは本人。** 数字は全部「候補」で、変えるのは本人。この票と設計書が食い違う時は、設計書が正である。

## 1. 何を作るか

依頼の文から「条件の型」（答えを書く欄が無い、確かめ方だけの記録）を作る。Jev が、元の資料を自分で読み、条件の型のとおりに計算し直して、成果と比べる。Eve の相談の画面では、表の仕事を送る前にその場で計算し、確かめた証拠を結果の下に出す。

減らす手間は、6 種のうち「確かめる」と「直す」である。通信も、お金も、モデルの受け取りも要らない。

## 2. 先に読む物

この順で読む。

1. ルートの `AGENTS.md`。
2. 設計書の冒頭（04 の書式の 10 項目）、0 章（今の状態。とくに 0.1 の呼び出しの道）、1 章（考え方）、2 章（言葉）。
3. 3 章と 3.1（条件の型）、4 章（6 つの検査。4.1〜4.7）、5 章（検算の手順。5.1〜5.4）。
4. 13 章（作る順と決めた事）、14 章（ファイルと関数）、10 章（試験）、16 章（数字の一覧）。
5. 順 2・3 の前に 6 章（試みを全部残す）と 7 章（保留を 2 つに分ける）。
6. 順 5 の前に 8 章（本人に見える流れ。8.1〜8.4）、11 章と 11.1（保存の形）、15 章（設定と戻し方）。
7. ほかの設計書と合わせる所は 17 章。型の外の仕事は 9 章。

## 3. 先に要る物

- 無し。ほかの作業票を待たない。土台の 1 本目である。
- [12-29 の設計書](../../docs/services/eve-design-architecture-20261229.md)（ARCH）の作業の順では、D7（独立検収の記録）と D9（比較）の前に、順 1〜3 を入れる。

## 4. やる事（この順。番号は設計書の 13 章の「順」と同じ）

**1 つずつ main に入れる。どれも、設定 `EVE_RECOMPUTE` を閉じたまま入れる。** PR の前に `npm run verify` を通す。下の「変えるファイル」「通す試験」「確かめの命令」「終わりの条件」は、設計書の 13 章の表の字を、そのまま写した。

### 順 1 — 条件の型・検算・表の読み方（3・4・5 章と 4.1〜4.3）

- 変えるファイル: 新しく作る: `lib/jev-recompute.ts`（3・4・5 章）、`lib/eve-table-source.ts`（4.1〜4.3）、`tests/jev-recompute.test.mjs`、`tests/fixtures/jev-recompute/`（`phrases.json` のほかの 4 つ）
- 足す型と関数: `lib/jev-recompute.ts` に、3 章の型、5.3 の型と関数（`recomputeVerdict`・`recomputeView`・`readRecomputeRule`・`checkRecomputeRule`・`computeRecompute`・`renderRecompute`・`recomputeFeedback`・`numbersIn`・`readOutput`）、`RECOMPUTE_FILLERS`・`RECOMPUTE_NEGATIONS`・`RECOMPUTE_ORS`・`RECOMPUTE_VIEW_ROWS`。`lib/eve-table-source.ts` に、`half`・`readNumber`・`showNumber`・`readDate`・`columnType`・`splitRequest`・`readTables`。型はこの票の「5. 守る名前と形」。順 1 で作る試験の入力のファイルは、10.1 の 5 つのうち、`phrases.json` のほかの 4 つ（`sources.json`・`cases.json`・`values.json`・`split.json`）。`phrases.json` は順 4 で作る。順 1 で使う場面には、`want.rule` を必ず書く。
- 通す試験: V1〜V22・V25〜V28・V33・V34・V38〜V40・V44・V45・V49〜V51・V55。条件の型は、`want.rule` の物を手で渡す（`tests/jev-recompute.test.mjs`）
- 確かめの命令: `node --experimental-strip-types --test tests/jev-recompute.test.mjs`、`npm run typecheck`
- 終わりの条件: 通信・モデル・今の時刻に頼らない。誤った合格 0

### 順 2 — 試みを全部残し、採る成果を決める（6 章）

- 変えるファイル: 変える: `lib/eve-local-run.ts`、`lib/eve-local-saved.ts`、`lib/jev-local-acceptance.ts`（型に `waiting?` を足すだけ）。中身は 6.1 の終わりの表の「順 2」。試験を `tests/eve-local-run.test.mjs`・`tests/eve-browser-model.test.mjs` に足す
- 足す型と関数: `EveLocalTry`、`EveLocalStepState` の `tries` と `adopted`、`chooseTry`、`checkedCount` の規則の側、`restoreEveLocalWork`、`JevLocalVerdict` の `waiting?`（`lib/jev-local-acceptance.ts` に型だけ）。今ある `attempts` は、そのまま残す。`lib/eve-local-saved.ts` の保存の形にも `tries` を足す。足さないと、保存の時に落ちる。`restoreEveLocalWork` の読み方は 6.1 の終わりのとおり（`tries` は無くてもよい。`verdict: null`・`checked: 0` にして戻す。`adopted` は `null`）。6 章の番号は 1・2・5。
- 通す試験: V32・V52・V57 と、その 2 つのファイルの今ある試験の全部（V32・V57 は `tests/eve-local-run.test.mjs`、V52 は `tests/eve-browser-model.test.mjs`）
- 確かめの命令: `node --experimental-strip-types --test tests/eve-local-run.test.mjs tests/eve-browser-model.test.mjs tests/jev-local-acceptance.test.mjs`、`npm run typecheck`
- 終わりの条件: 今ある試験を 1 つも変えていない

### 順 3 — 今の判定へのつなぎ（5.1）

- 変えるファイル: 変える: `lib/jev-local-acceptance.ts`（5.1・7 章の `waitingOf`）、`lib/eve-local-run.ts`。中身は 6.1 の終わりの表の「順 3」。試験を `tests/eve-local-run.test.mjs`・`tests/jev-local-acceptance.test.mjs` に足す
- 足す型と関数: `EveLocalRunInput` の `recompute?`、`codeAnswer?`、`checkedCount` の検算の側、`waitingOf(reason)`、5.1 の全部（`recompute?`・`ignored?`・`basis`・`checks` の型も）。`JevLocalRequest` の、あっても無くてもよい `recompute?: { rule: RecomputeRule; table: SourceTable }` と `approved?: boolean`。`basis` の `'recompute'`。`checks` の `recompute?: 'pass' | 'fail' | 'unknown'`。`ignored?: 'acceptance_answer_slot'[]`。`codeAnswer` は、開き直した記録に戻さない。6 章の番号は 3・4・6・7・8。
- 通す試験: V23・V24・V29・V30・V31・V48・V53 と、その 2 つのファイルの今ある試験の全部（V23・V24・V31・V48・V53 は `tests/eve-local-run.test.mjs`、V29・V30 は `tests/jev-local-acceptance.test.mjs`）
- 確かめの命令: `node --experimental-strip-types --test tests/eve-local-run.test.mjs tests/eve-browser-model.test.mjs tests/jev-local-acceptance.test.mjs`、`npm run typecheck`
- 終わりの条件: 順 1・2 の後。`recompute` の欄が無い時の返す物が、1 字も変わらない
- 道の順（この欄がある仕事だけ。5.1）: 1（成果が空 → 不合格）→ 3（依頼の原文の規則が不合格 → 不合格）→ R（4 章の検査を全部通った時だけ検算。`pass` → 合格、`fail` → 不合格、`unknown` → 理由を残して下へ）→ 2'（合格条件の規則が不合格 → 不合格。ただし文の中の数が指示の文に無い時は、根拠にしない）→ 4（両方が規則で合格 → 合格）→ 9（保留。批評役は呼ばない）。**この欄が無い仕事は、道の順も理由の符号も、1 字も変えない。**

### 順 4 — コードだけで読む読み方（4.4・4.6）

- 変えるファイル: 新しく作る: `lib/eve-recompute-rule.ts`（4.4・4.6。`proposeRecomputeRule`・`knownFrom`・`ownerSentence`・`appendOwnerSentence`・`removeOwnerSentence`）、`tests/eve-recompute-rule.test.mjs`、`tests/fixtures/jev-recompute/phrases.json`
- 足す型と関数: `proposeRecomputeRule`・`appendOwnerSentence`・`removeOwnerSentence`・`knownFrom`・`ownerSentence(column, value, how)`・`OwnerHow`・`TABLE_ASK_CHOICES`。読み方は 4.4 の表の R1〜R22 を、上から順に読む。今は日本語だけを読む。
- 通す試験: V35〜V37・V41〜V43 と、`phrases.json` の全部。あわせて、`cases.json` の依頼の文を読んだ条件の型が、`want.rule` と同じ（`tests/eve-recompute-rule.test.mjs`）
- 確かめの命令: `node --experimental-strip-types --test tests/eve-recompute-rule.test.mjs tests/jev-recompute.test.mjs`、`npm run typecheck`
- 終わりの条件: 順 1 の後。4.5 の表の全部が、表だけで読める

### 順 5 — 画面と保存（8 章・11 章・15 章）

- 変えるファイル: 新しく作る: `lib/eve-table-work.ts`、`lib/eve-table-server.ts`、`components/eve-table-open.tsx`、`components/eve-table-work.tsx`・`components/eve-table-work.module.css`、`lib/noah-i18n-eve-table.ts`、`tests/eve-table-work.test.mjs`。変える: `components/noah-engineering-eve.tsx`、`components/eve-browser-work.tsx`、`components/eve-offline.tsx`、`components/eve-local-workbench.tsx`（検算の判定の表示も。5.1）、`toolkits/eve-local-noah/site.mjs`・`site.d.mts`、`app/noah/layout.tsx`、`lib/noah-i18n.ts`、`.env.example`、`tests/fixtures/noah/screen.mjs`（新しい `@/lib/…` を一覧に足すだけ。足さないと、今ある画面の試験が落ちる）
- 足す型と関数: `prepareTable`・`runTable`・`tableHeadline`、`saveTable`（中で `runOnce` を呼ぶ）、`eveTableOpenFor(request)` → `{ recompute, savedSteps }`、`EveTableOpenProvider`・`useEveTableOpen`、`useEveTableWork`（`take(text, source, files): boolean`）・`EveTableWork`・`showExamples`、`NOAH_EVE_TABLE_MESSAGES`。
- 通す試験: V46・V47・V54・V56・V58・V59 と、8 章の見本が 390 px と 1280 px で出る事（`tests/eve-table-work.test.mjs`）
- 確かめの命令: `node --experimental-strip-types --test tests/eve-table-work.test.mjs`、`npm run typecheck`、`npm run lint:product`、`npm run noah:design:check`、`npm test`、`npm run test:eve-local-noah`
- 終わりの条件: 順 3・4 の後。設定を閉じた画面が、今と同じ。押す所は 44 px 以上。はみ出し 0
- 置き場所とつなぎ方: Eve の相談の画面の入力欄の、すぐ下。`take` を呼ぶのは、`submitDraft` の中の `clearReview()` の行のすぐ後、`if (!inside.allowsCloud())` の前（8.4 の 1）。呼ぶ条件・送信の押す所・表を置いただけの時・長い表を貼った時は、8.4 の 2〜7 のとおり。表の仕事は、クラウドにも、端末のモデルにも送らない。試作の画面（`components/eve-local-workbench.tsx`）は、表示の `step.verdict.basis` の 2 分け（規則／モデル）に、検算を足す（8.3 の 7）。
- 作る時の決まり: ［これでよい。次も同じやり方で］を押した時に、手順の保存を呼ぶのは 3 番（[作業票 473](473-eve-saved-steps.md)）である。3 番がまだ無い間と、`EVE_SAVED_STEPS` が閉の間は、［これでよい］と［違う所がある］の 2 つだけを出す（8 章）。
- この順の後に、地図を直す（`data/repo-areas.json` の `jev` と `eve`、`npm run map:sync`・`npm run map:check`）。

### 順 6 — 採点の道具

- 変えるファイル: 新しく作る: `scripts/eve-recompute-score.mjs`（採点の道具。入れるのは `cases.json` の形、出すのは 合格・不合格・材料待ちの保留・判断待ちの保留・誤った合格の数）。変える: `tests/jev-recompute.test.mjs`
- 足す型と関数: 上の道具だけ。
- 通す試験: 採点の道具の試験 2 件（正しい成果と、わざと間違えた成果で、数が合う）
- 確かめの命令: `node --experimental-strip-types --test tests/jev-recompute.test.mjs`、`node --experimental-strip-types scripts/eve-recompute-score.mjs tests/fixtures/jev-recompute/cases.json`
- 終わりの条件: 順 1 の後。誤った合格 0。引き継ぎ資料の採点の課題 16 件は、本人の機械にある時だけ同じ形に直して足す。無ければ V の場面だけで終える

### 順 7 — 読めない時に、端末の中のモデルに語を写させる（4.7）

- 変えるファイル: 変える: `lib/eve-recompute-rule.ts`（4.7）、`lib/eve-table-work.ts`・`components/eve-table-work.tsx`（モデルの写しを呼ぶ所）、`tests/eve-recompute-rule.test.mjs`、`tests/fixtures/jev-recompute/phrases.json`
- 足す型と関数: `EveInBrowser.extract({ find: '行を選ぶ条件', fields: ['列の名前', '比べる語', '値'] }, 指示の文)` を 1 回だけ呼ぶ。R22 で字が残り、「この端末の中だけで使う」が `on` で、本人が［このまま Eve に頼む］を押した時だけ使う。返って来た語が、R8〜R12 の部品として組めて、6 つの検査を通った時だけ使う。モデルは、値の言い換えも、条件の追加もできない。
- 通す試験: `phrases.json` に新しく足す、読めない文 20 件で、モデルの写しから型ができた数と、誤った合格の数
- 確かめの命令: `node --experimental-strip-types --test tests/eve-recompute-rule.test.mjs tests/eve-table-work.test.mjs`、`npm run typecheck`
- 終わりの条件: 順 5 の後。誤った合格が 1 つでもあるか、読めるようになった文が 20 件中 3 件（候補）より少なければ、コードを入れずに、結果だけを作業票に書いて終える

## 5. 守る名前と形

### 12 本で同じにした決まり

- 設定は、閉じたまま main に入れる。開けるのは本人。
- migration は、足すだけ。番号は設計書で決めない。PR を出す時の、main の次の番号を付ける。`drizzle/` と `drizzle-main/` の両方に、同じ中身で置く。
- 型 `KeptLine`（依頼の何文目かと、その文の原文）と関数 `phoneSentences` は、`lib/eve-phone.ts` に 1 つだけ置く。先に入る PR が足し、後の PR は足さずに使う（無ければ、その PR で足す）。
- [質問の表](../../docs/noah/legal-questions.md)に足す問いは、番号を決めない。足す時の、最後の次の番号を付ける。
- 新しいページは作らない。今ある画面の、使う場所に足す。
- 試験の番号の記号は、設計書ごとに 1 字（この票は V）。作る順は「順 1、順 2…」と呼ぶ。試験は、全部、作る順のどれかに入っている。
- 画面の文は、その画面が今使っている辞書に置く。この票は、設計書の 8.2 の置き場所に置く。

この票に migration は無い。新しい DB も、D1 の表も作らない。

### 条件の型（3 章）

置き場所は `lib/jev-recompute.ts`。**答えを書く欄が無い。知らない欄が 1 つでもあれば止める。** 下の型は、設計書の写しである。1 字も変えない。

```ts
type Span = { start: number; end: number }   // 指示の文の中の位置。text.slice(start, end) で取り出せる（end は含まない）
type Quote = { text: string; span: Span }    // 指示の文からそのまま写した語。1 字も変えない

type SourceRef = {
  id: string
  kind: 'inline-table' | 'csv' | 'json-rows' | 'text-lines'
  sha256: string
  rows: number
  columns: string[]
}
type SourceTable = { ref: SourceRef; rows: string[][] }   // 検算に渡す、読み直した元の資料

// どの部品も words を持つ。words は、その部品を決めた指示の文の語（列の名前・比べ方・計算の語・否定の語）。
type Cond = { words: Quote[] } & (
  | { op: 'eq' | 'ne'; column: string; value: Quote }
  | { op: 'in' | 'not-in'; column: string; values: Quote[] }   // 同じ列の「A または B」は in
  | { op: 'contains' | 'not-contains'; column: string; value: Quote }
  | { op: 'ge' | 'gt' | 'le' | 'lt'; column: string; value: Quote; as: 'number' | 'date' })

type Pick = { words: Quote[] } & (
  | { op: 'all' }                                                          // 語が無い時は、これ。words は空
  | { op: 'latest'; by: string[]; order: string; as: 'number' | 'date' }   // キーごとに、いちばん新しい版だけ
  | { op: 'dedupe'; by: string[]; keep: 'first' | 'last' })

type Calc = { words: Quote[] } & (
  | { op: 'rows'; columns: string[] }
  | { op: 'count' }
  | { op: 'sum' | 'min' | 'max'; column: string }
  | { op: 'group'; by: string[]; calc: Calc[] })

type Order = { words: Quote[] } & (
  | { op: 'source-order' }                                                 // 語が無い時は、これ。words は空
  | { op: 'sort'; by: string; dir: 'asc' | 'desc'; as: 'number' | 'date' | 'text' })

type Shape =
  | { kind: 'json'; keys: { name: Quote; from: string }[]; array: boolean }
  | { kind: 'csv'; columns: Quote[]; header: boolean }
  | { kind: 'lines'; labels: Quote[] }
  | { kind: 'list'; column: string }

type RecomputeRule = {
  schema: 'jev-recompute/1'
  request: { text: string; sha256: string }   // 指示の文だけ。書き込まれた表の行は入れない（行は source の側）
  source: SourceRef
  pick: Pick
  where: Cond[]        // 全部を満たす行だけ。列をまたぐ「または」は書けない（書けない依頼は保留）
  calc: Calc[]
  order: Order
  shape: Shape
  shapeText: Quote     // 出す形を指定した文を、指示の文のまま写す欄
  uncovered: Span[]    // 条件にできなかった指示の文の部分
}
```

### 結果の型と関数（5.3）

```ts
type RecomputeReason =
  | 'recomputed'
  | 'count_mismatch' | 'sum_mismatch' | 'rows_mismatch' | 'order_mismatch' | 'shape_mismatch' | 'extra_key' | 'wrong_type'
  | 'rule_quote_mismatch' | 'rule_unknown_column' | 'rule_ambiguous_column' | 'rule_answer_slot' | 'rule_uncovered'
  | 'rule_unknown_field' | 'rule_negation_unbound' | 'rule_or_unsupported'
  | 'source_missing' | 'source_changed' | 'source_unreadable_row' | 'latest_tie' | 'unsupported_type' | 'recompute_self_mismatch'

type RecomputeReport = {
  verdict: 'pass' | 'fail' | 'unknown'
  reason: RecomputeReason
  row: number | null              // 読めない行の番号（1 から。列の名前の行は数えない）
  column: string | null           // 読めない列
  tied: number[]                  // 同点の行の番号
  span: Span | null               // 指示の文の、決められない所
  wrongRows: { extra: number[]; missing: number[] }   // 行を出す仕事で、余分な行・足りない行の番号（成果の中の番号／元の資料の番号）
  checked: number                 // 食い違いが無かった比べの数
  rows: { total: number; target: number; excluded: number; unreadable: number }   // 3 つの合計が total。最新や重なりの選び方で外れた行は excluded に数える
  ruleSha256: string              // 条件の型の照合値。source（元の資料の欄）を除いて取る。だから、資料が変わっても同じ
  sourceSha256: string            // 元の資料の照合値
}

// 本人に見せるための物。資料の中身が入るので、Receipt にも、作る役への返事にも入れない
type RecomputeView = {
  included: { row: number; cells: string[] }[]                       // 入れた行。多くて 3
  excluded: { row: number; cells: string[]; cond: number }[]         // 入れなかった行の例。多くて 3。cond は where の番号
  boundary: { row: number; column: string; why: 'spaces' | 'width' | 'equal' | 'part' }[]   // 境界の行。多くて 3
}
```

ほかの関数（全部 `lib/jev-recompute.ts`。ふつうの関数で、通信・モデル・時計・乱数を使わない）:

| 関数 | 返す物 |
| --- | --- |
| `readRecomputeRule(value: unknown): RecomputeRule \| null` | 知らない欄が 1 つでもあれば `null`（L5） |
| `checkRecomputeRule(rule, table, approved = false): { reason: RecomputeReason; span: Span \| null } \| null` | 4 章の 6 つの検査。通れば `null` |
| `computeRecompute(rule, table): Computed` | 1 本目の式。対象の行の番号、外れた理由、計算の値（型は 14 章）。読めない行がある時は、その行を除いた計算と `partial: true`。同点や型の外の時は理由 |
| `renderRecompute(rule, table, computed): string` | `shape` のとおりの成果の字。作る役がコードの時に使う |
| `recomputeFeedback(rule, report): string` | 作る役へ渡す文。6 章の 4 |
| `numbersIn(text: string): string[]` | 文の中の数と日付。L3 と 5.1 の 2' が使う |

### 実行の記録の型（6.1）

```ts
type EveLocalTry = {
  attempt: number                   // 何回目か（1 から）
  output: string
  verdict: JevLocalVerdict | null   // 開き直した記録では、いつも null（前の合格を、今の合格に使わない）
  checked: number
}
// EveLocalStepState に tries: EveLocalTry[] と adopted: number | null（採った試みの番号）を足す
// EveLocalRunInput に recompute?: { rule: RecomputeRule; table: SourceTable } を足す
// EveLocalRunState に codeAnswer?: { output: string; verdict: JevLocalVerdict; maker: 'code' } を足す（6 章の 8。無い時は、欄を作らない）

chooseTry(tries: readonly EveLocalTry[]): number        // 2 の決め方。並びの番号を返す
checkedCount(acceptance: string, input: string, output: string, verdict: JevLocalVerdict): number
```

**どちらの順で作るか**（13 章の順 2 と順 3。重ならず、落ちない）:

| | 順 2（条件の型が無くても要る物） | 順 3（`recompute` を受ける物） |
| --- | --- | --- |
| 6 章の番号 | 1・2・5 | 3・4・6・7・8 |
| この節の番号 | 3 のうち `tries` へ足す所、4 | 1・2、3 のうち `recomputeFeedback` を渡す所、5・6・7 |
| 型と関数 | `EveLocalTry`、`tries`、`adopted`、`chooseTry`、`checkedCount` の規則の側、`restoreEveLocalWork`、`JevLocalVerdict` の `waiting?`（`lib/jev-local-acceptance.ts` に型だけ） | `EveLocalRunInput.recompute?`、`codeAnswer?`、`checkedCount` の検算の側、5.1 の全部（`recompute?`・`ignored?`・`basis`・`checks` の型も）、`waitingOf` |

### ファイルと関数（14 章）

| ファイル | 新／変 | 関数と、返す物 | 呼ぶ所 |
| --- | --- | --- | --- |
| `lib/jev-recompute.ts` | 新 | 5.3 の全部 | `evaluateJevLocal`、`runTable`、`proposeRecomputeRule`（自分の案を `checkRecomputeRule` に通す） |
| `lib/eve-table-source.ts` | 新 | `half`、`readNumber`、`showNumber(value: bigint): string`（1,000,000 倍した整数を、桁区切りなしの字に戻す）、`readDate`、`columnType`、`splitRequest`、`readTables` | `lib/jev-recompute.ts`、`lib/eve-recompute-rule.ts`、`lib/eve-table-work.ts` |
| `lib/eve-recompute-rule.ts` | 新 | `proposeRecomputeRule`、`appendOwnerSentence`、`removeOwnerSentence`、`knownFrom`、`ownerSentence(column: string, value: string, how: OwnerHow): string`（4.4 の 4 つの文の型） | `prepareTable`、保存した手順 |
| `lib/eve-table-work.ts` | 新 | `prepareTable(input: TableInput): PreparedTable`、`runTable(prepared, options: RunTableOptions): Promise<TableResult>`、`tableHeadline(values: TableResult['values'], table: SourceTable, t): string`（8.1 の見出し。「1 件・合計 120 円」） | `EveTableWork`、`EveBrowserWork`、`EveOffline`、`EveLocalWorkbench` |
| `lib/jev-local-acceptance.ts` | 変 | `evaluateJevLocal` に 5.1 の道。`waitingOf(reason)`（7 章） | 今のまま |
| `lib/eve-local-run.ts`・`lib/eve-local-saved.ts` | 変 | 6.1 | 今のまま |
| `toolkits/eve-local-noah/site.mjs`・`site.d.mts` | 変 | `saveTable(id, fingerprint, value, signal, temporary)` を足す。中で `runOnce` を呼ぶ（`temporary` の時は `inspect` だけ） | `runTable` |
| `lib/eve-table-server.ts` | 新 | `eveTableOpenFor(request): Promise<{ recompute: boolean; savedSteps: boolean }>`。中で `noahSettingOpenFor` を使う。読めない時は閉じている | `app/noah/layout.tsx` の `EveOneTapRoot` |
| `components/eve-table-open.tsx` | 新 | `EveTableOpenProvider`、`useEveTableOpen`。渡されない所は閉じている（`components/eve-one-tap.tsx` と同じ形） | `EveOneTapRoot`、相談の画面 |
| `components/eve-table-work.tsx` | 新 | `useEveTableWork({ owner, scope, temporary })`（`take(text, source, files): boolean` を返す。`true` なら、送る道へ進まない。待たない関数である。ファイルの中身は、置いた時に 1 回だけ読んでおく）、`EveTableWork`（画面） | `submitDraft`、`EveBrowserWork` の `prepare`、`EveOffline` の `send` |

```ts
type TableFile = { name: string; bytes: Uint8Array }
type TableInput = { text: string; source?: string; files?: readonly TableFile[]; pick?: number }   // pick は、many_tables の問いで選んだ表（0 から）
type RawTable = { kind: 'inline-table' | 'json-rows'; columns: string[]; rows: string[][]; refused: PrepareReason | null }   // refused は、列の名前が無い時など
type PrepareReason = 'table_no_header' | 'table_ragged' | 'many_tables' | 'table_too_large' | 'file_not_text' | 'no_calc'
type OwnerHow = 'include' | 'exclude' | 'ge' | 'le' | 'gt' | 'lt' | 'high' | 'low' | 'new' | 'old'   // 終わりの 4 つは並べ方で、value を使わない
type CalcValue = { from: string; value: string | null }   // from は 3.1 の書き方。value は桁区切りなしの数。無い時は null
type Computed =
  | { ok: true; partial: boolean                              // 読めない行を除いた時は true
      rows: number[]                                          // 対象の行の番号（1 から）。並べた後の順
      excluded: { row: number; conds: number[] }[]            // 外れた行と、外した条件（where の番号）
      unreadable: { row: number; column: string }[]
      values: CalcValue[]                                     // 全体の計算
      groups: { keys: string[]; values: CalcValue[] }[] }     // 「〜ごとに」の時だけ
  | { ok: false; reason: RecomputeReason; row: number | null; column: string | null; tied: number[] }
type RunTableOptions = {
  owner: string; scope: string     // 本人の印と、保存の範囲（8.4 の 8）
  temporary: boolean; signal: AbortSignal; now: number
  approved?: boolean               // 保存した手順の時（4 章の L2）
  editedCells?: TableReceipt['editedCells']; droppedRows?: number[]
  stepsId?: string; stepsVersion?: number
}
type PreparedTable =
  | { kind: 'none' }                                                   // 表の仕事ではない。今の道へ
  | { kind: 'ready'; text: string; table: SourceTable; rule: RecomputeRule }
  | { kind: 'ask'; text: string; tables: SourceTable[]; reason: RecomputeReason | PrepareReason; span: Span | null
      choices: { label: string; replace: string }[] }
type TableResult = {
  id: string                       // 仕事の番号（newId）。temporary の時も作る
  output: string                   // 頼まれた形の成果
  values: CalcValue[]              // 見出しに使う計算の値
  partial: boolean                 // 読めない行を除いた計算。「確かめられていません」と出す
  maker: 'code' | 'model'
  verdict: JevLocalVerdict
  view: RecomputeView
  saved: boolean
}
// JevLocalVerdict に足す欄（どれも、あっても無くてもよい）
//   recompute?: RecomputeReport     waiting?: 'material' | 'owner'     ignored?: 'acceptance_answer_slot'[]
```

### 保存の形（11.1）

新しい DB も、D1 の表も作らない。**今ある IndexedDB `eve-noah-local-v1`（版 1、store `jobs`）に、`runOnce` で残す。** 鍵は `newId(scope)`、`fingerprint` は `hash(encode(JSON.stringify([指示の文, 条件の型, 元の資料の照合値])))`。

| `artifacts` の名前 | 中身 | 本人に見せる一覧（`output.files`） |
| --- | --- | --- |
| `answer.json`・`answer.csv`・`answer.txt` のどれか | 成果 | 入れる |
| `table.json` | 元の資料（`SourceTable`） | 入れない |
| `rule.json` | 指示の文と、条件の型 | 入れない |
| `receipt.json` | 下の Receipt | 入れない |

```ts
type TableReceipt = {
  schema: 'eve-table-receipt/1'
  at: number
  ownerSha256: string                              // 本人の印（chat.owner）の照合値。別の会話から前回の仕事を読む時に、同じ本人かを見る（保存した手順）
  ruleSha256: string
  sourceSha256: string
  verdict: 'pass' | 'fail' | 'unknown'
  reason: RecomputeReason
  checked: number
  tries: number
  maker: 'code' | 'model'
  editedCells: { row: number; column: string }[]   // 本人が直した欄（値は書かない）
  droppedRows: number[]                            // 同点で、本人が使わないと決めた行
  stepsId: string | null                           // 保存した手順で作った時の番号
  stepsVersion: number | null
}
```

`receipt.json` には、資料の中身・指示の文・答えを書かない。

### 理由の符号（5.4。全部）

| 符号 | 意味 | 本人に見せる文 | 次の一手 |
| --- | --- | --- | --- |
| `recomputed` | 検算で合った | 確かめました（元の資料 5 行から計算し直して、同じ答えです）。 | ［これでよい。次も同じやり方で］［今回だけ］［違う所がある］ |
| `count_mismatch` | 件数が違う | 件数が、元の資料と合いません。 | 作る役へ戻す。なお違えば、コードの答えを出す（6 章の 8） |
| `sum_mismatch` | 合計・最大・最小が違う | 合計が、元の資料と合いません。 | 同上 |
| `rows_mismatch` | 行の一覧が違う | 出した行が、元の資料と合いません。 | 同上 |
| `order_mismatch` | 並びの順が違う | 並べた順が、頼まれた順と違います。 | 同上 |
| `shape_mismatch` | 形か名前が違う | 出す形が、頼まれた形と違います。 | 同上 |
| `extra_key` | 頼まれていない名前がある | 頼まれていない項目が入っています。 | 同上 |
| `wrong_type` | 数の所が数でない | 数の所に、数でない物が入っています。 | 同上 |
| `rule_quote_mismatch` | 写した語が、依頼の文と違う | 依頼の読み取りが、依頼の文と合いませんでした。 | 読み直す（1 回）。だめなら［このまま Eve に頼む］ |
| `rule_unknown_column` | 列が資料に無い | 「○○」という列が、表にありません。 | 4.6 の 1 問 |
| `rule_ambiguous_column` | 列が 1 つに決まらない | 「○○」は、どの列ですか？ | 4.6 の 1 問 |
| `rule_answer_slot` | 条件に、依頼に無い数がある | 依頼に無い数が、条件に入っていました。使いません。 | 読み直す（1 回） |
| `rule_uncovered` | 条件にできない所がある | 「○○」の所を、条件にできませんでした。 | 4.6 の 1 問 |
| `rule_unknown_field` | 知らない欄がある | 条件の記録を読めませんでした。 | 読み直す（1 回） |
| `rule_negation_unbound` | 「除く」の相手が決まらない | 何を除くのかを、1 つに決められませんでした。 | ［依頼を直す］［このまま Eve に頼む］ |
| `rule_or_unsupported` | 列をまたぐ「または」 | 「または」でつながる条件は、まだ 1 回で計算できません。2 つの依頼に分けると、すぐ出せます。 | ［依頼を直す］［このまま Eve に頼む］ |
| `source_missing` | 資料が無い、行が 0 | 表に行がありません。 | 資料を置いてもらう |
| `source_changed` | 資料が途中で変わった | 表が途中で変わりました。今の表で計算し直します。 | 聞かずに、今の表で作り直す（1 回） |
| `source_unreadable_row` | 読めない行がある | 3 行目の金額が読めません（「12O」）。ここが数字なら、すぐ確かめます。 | ［3 行目を直す］［このまま受け取る］。除いた計算の出し方は 8 章 |
| `latest_tie` | いちばん新しい行が 2 つある | いちばん新しい行が 2 つあります（2 行目と 5 行目）。どちらを使いますか？ | 行を押して選ぶ。選ばなかった行を除いて計算する（資料は変えない） |
| `unsupported_type` | 型の外 | この言い方は、まだ計算で確かめられません。 | ［依頼を直す］［このまま Eve に頼む］ |
| `recompute_self_mismatch` | 2 本の式が食い違った | 確かめられませんでした。 | 道具の不具合として、番号と照合値だけを端末の記録に残す。本人の責任にしない |
| `acceptance_answer_slot` | Eve の合格条件の文に、依頼に無い数があった | 出さない | 記録だけ。その文で不合格にしない |
| `model_reviews_disagree` | モデルの意見だけが分かれた | 2 つの案で、モデルの意見が分かれました。見て決めてください。 | 2 つを並べる（6 章の 5） |

| 符号 | 本人に見せる文 | 次の一手 |
| --- | --- | --- |
| `table_no_header` | 表の 1 行目に、列の名前がありません。 | ［1 行目に名前を付ける］（列ごとに欄を出す） |
| `table_ragged` | 4 行目の列の数が、ほかの行と違います。 | ［依頼を直す］ |
| `many_tables` | 表が 2 つあります。どちらを使いますか？ | 4.6 の 1 問 |
| `table_too_large` | この表は大きすぎて、この端末では確かめられません（5,000 行まで）。 | ［このまま Eve に頼む］ |
| `file_not_text` | このファイルは、表として読めません。表計算の道具から、表を写して貼るか、CSV で保存してください。 | 選び直す |
| `no_calc` | この表で、何を出しますか？ | ［数える］［合計する］［行を出す］。ファイルを置いたのに、計算の語が無い時だけ。押した語の文を足す |

理由の符号から保留の種類を決めるのは、`waitingOf(reason)` の 1 つの関数である。`source_*`・`rule_*`・`latest_tie`・`unsupported_type` は「材料待ち」。確かめられる数は全部確かめて、文の言い回しなどが残る時は「本人の判断待ち」。`acceptance_answer_slot` と `recompute_self_mismatch` には `waiting` を付けない。

### 画面の文のキー（8.2）

新しいファイル `lib/noah-i18n-eve-table.ts` に `NOAH_EVE_TABLE_MESSAGES` を作り、`lib/noah-i18n.ts` の一覧に足す。**この辞書のキーは、日本語の文そのものである**（値は en・zh・ko・es・ar の順の 5 つ）。`{ }` は入れ替える所。同じ文が、ほかの辞書にもうある時は、足さずに、今ある物を使う。

| 使う所 | キー（日本語の文） |
| --- | --- |
| 見出し | `{count} 件`／`合計 {value}{unit}`／`最大 {value}{unit}`／`最小 {value}{unit}`／`{count} 行`／`円`／`なし` |
| 確かめた | `確かめました（元の資料 {rows} 行から計算し直して、同じ答えです）。`／`モデルは使っていません。` |
| 行 | `入れた行:`／`入れなかった行の例`／`{column}が「{value}」`／`{column}が{value}でない`／`{column}が{value}以上でない`（`以下`・`より大きい物`・`より小さい物`・`含む物`も同じ形で 1 つずつ） |
| 境界 | `読み方で変わる行: {row} 行目の{column}「{value}」（{why}）`／`後ろか前に空白があります。同じと見ました`／`全角と半角が違います。同じと見ました`／`ちょうど線の上です`／`一部が同じですが、別の物と見ました` |
| 押す所 | `これでよい。次も同じやり方で`／`これでよい`／`今回だけ`／`違う所がある`／`入れる行が足りない`／`余分な行が入っている`／`数は合っているが、形が違う`／`どこが違いますか？`／`依頼を直す`／`このまま Eve に頼む`／`このまま受け取る`／`{row} 行目を直す`／`「{value}」のまま`／`数える`／`合計する`／`行を出す`／`写す`／`保存する`／`停止する` |
| 保留 | `合計は出しましたが、確かめられませんでした`／`確かめられませんでした`／`数は確かめました（{summary}）。文の言い回しは、あなたが見て決めてください。`／`{row} 行目を除くと、{summary}です。確かめられていません。`／`条件に合う行は、ありませんでした。`／`計算しています…`／`この端末に残せませんでした。閉じる前に保存してください。` |
| 1 問 | `どの列の数を使いますか？`／`「{column}」に「{value}」がありません。どれですか？`／`{column}が{value}`／`{column}の合計`／`表の行も、いっしょに送ります。` |
| 表のファイル | `表のファイルを置く（CSV・JSON・文）`／`表: {name}（{rows} 行・{columns} 列）`／`外す`／`表は、この端末の中だけで読みます。`／`貼った表`／`表が長いので、ファイルで置いてください。` |
| 理由 | 5.4 の「本人に見せる文」の全部。「○○」は `{word}`、行は `{row}`、列は `{column}` にする |

### 設定と、端末に置く物（15 章・8.1）

| 名前 | 中身 |
| --- | --- |
| `EVE_RECOMPUTE` | 空（閉）が既定。`on`＝全員、`operator`＝運営の人だけ、`owner-v1:…`＝その印の本人だけ（`lib/noah-setting-scope.ts` の読み方）。開けるのは本人。開けると 8.3 の 2〜6 が動く |
| `eve-recompute-open`（`localStorage`） | 相談の画面を開いた時に、設定が開いていれば `1` を書き、閉じていれば消す。`EveOffline` がこれを見る。書けない時は、閉じている |
| `eve-recompute-known`（`localStorage`） | ［これでよい］を押した条件の型の照合値（`ruleSha256`）を、新しい 50 個まで残す。読めない・書けない時は、初めてとして扱う |

### 数字（16 章。全部、候補）

| 名前（定数） | 数 | 置く所 |
| --- | ---: | --- |
| `TABLE_MAX_ROWS` / `TABLE_MAX_COLUMNS` | 5,000 / 100 | `lib/eve-table-source.ts` |
| `TABLE_MAX_BYTES`（1 つのファイル） | 2 MiB | 同上 |
| `TABLE_TYPE_SHARE` | 0.5 | 同上 |
| `TABLE_NUMBER_DIGITS` / `TABLE_DECIMALS` | 15 / 6 | 同上 |
| `RECOMPUTE_VIEW_ROWS`（入れた行・入れなかった行・境界の行） | 3 | `lib/jev-recompute.ts` |
| `TABLE_ASK_CHOICES` | 6 | `lib/eve-recompute-rule.ts` |
| `TABLE_BUSY_MS` | 300 | `components/eve-table-work.tsx` |
| `TABLE_KNOWN_MAX`（見た事のある条件の型の数） | 50 | `components/eve-table-work.tsx` |
| 作り直しの回数 `maxAttempts` | 1 か 2（今のまま） | `lib/eve-local-run.ts` |
| 型ごとの新しい問題の数 | 12 | 10 章と[試験の台帳](../../docs/services/eve-training-ledger-20270101.md) |

## 6. 決めた事

設計書の 13.1 の表の番号と同じである。2027-01-02、本人の一任で、Claude が決めた。本人は、いつでも変えられる。

- 2-1: 「入れなかった行の例」は、初めての型の時と、境界の行がある時だけ開いて出す。2 回目からは畳む。
- 2-2: 検算できない仕事は「本人の判断待ち」と出し、確かめられた所だけに印を付ける。
- 2-3: 送る前に表の仕事かを見て、その場で計算する。クラウドにも端末のモデルにも送らない。
- 2-4: 読めない依頼は、押すだけの 1 問を出す。答えが無い時は、今の道へ進める。
- 2-5: 表に無い値は、かぎかっこがある時だけ条件と認める。無ければ聞く。
- 2-6: 形の指定が無い依頼は、計算は「名前と数」の行、行の一覧は元の列の CSV で出す。
- 2-7: 今ある端末の DB `eve-noah-local-v1` に残す。
- 2-8: 条件の型がある仕事の途中の工程でも、批評役を呼ばない（規則の道は残す）。
- 2-9: 長い表を入力欄に貼った時は、切らずに、置いた表にする。
- 2-10: 読めない行がある時は、その行を除いた計算を「確かめられていません」と付けて出す。手順は覚えない。
- 2-11: コードの答えは、別の欄 `codeAnswer` に置く。モデルの試みと混ぜない。

本人にしかできない事は、この票には無い。設定を開ける事だけが、本人の番である。

## 7. やらない事

- モデルの意見を、合格に読み替えない。
- 今ある 3 種の規則と、その試験を変えない。`EveAcceptRule` の種類を増やさない。
- 条件の型が無い仕事の、判定の道を変えない。
- 検算を `DecisionProvider` にしない。
- 本番の設定を、この票から変えない。
- 表のファイルの中身を、端末の外へ送らない。
- 平均・割合・上位 N 件・2 つの表の突き合わせ・期間の集計は、今回の型に入れない。読めない依頼として、今の道へ進む。
- Jev に権限を持たせない（`authority: 'advisory-only'` のまま）。検算の合格は、送る許し・お金の許し・本人の受け取りにならない。
- 今ある試験を変えない。消さない。

## 8. 終わりの条件

- 試験 V1〜V59 の全部が、期待どおりになる（場面と期待の値は、設計書の 10 章の表）。
- 試験のファイルの分け方は、次の表のとおり。1 つの試験は、1 つのファイルと、1 つの順にだけ入る。今あるファイルへは、足すだけで、今ある試験は変えない。

| ファイル | 試験 | 作る順 |
| --- | --- | ---: |
| `tests/jev-recompute.test.mjs`（新） | V1〜V22・V25〜V28・V33・V34・V38〜V40・V44・V45・V49〜V51・V55 | 1 |
| `tests/eve-local-run.test.mjs`（足す） | V32・V57 | 2 |
| `tests/eve-browser-model.test.mjs`（足す） | V52 | 2 |
| `tests/eve-local-run.test.mjs`（足す） | V23・V24・V31・V48・V53 | 3 |
| `tests/jev-local-acceptance.test.mjs`（足す） | V29・V30 | 3 |
| `tests/eve-recompute-rule.test.mjs`（新） | V35〜V37・V41〜V43 と、`phrases.json` の全部 | 4 |
| `tests/eve-table-work.test.mjs`（新） | V46・V47・V54・V56・V58・V59 | 5 |

- 今ある試験が、全部そのまま通る。
- `npm run verify` が通る。順 5 では `npm run noah:design:check`・`npm run lint:product`・`npm run test:eve-local-noah` も通る。
- 390 px と 1280 px で、8 章の見本が出る。押す所は 44 px 以上。はみ出し 0。
- 設定 `EVE_RECOMPUTE` が閉じている。閉の時は、`prepareTable` を呼んだ数が 0 で、送る道も画面も今と同じ（V47）。
- 冒頭の「Jevの合格条件」の 0 が、全部守られている: 答えが違うのに合格にした数 0。答えの数が入った条件の型で検算した数 0。指示の文に無い語を条件にした数 0。読めない行を黙って飛ばした数 0。検算で合格した試みを、後の試みで置き換えた数 0。モデルの意見だけで合格にした数 0。条件の型がある仕事で、モデルの意見だけで不合格にした数 0、作り直させた数 0。該当が 0 件の正しい結果を保留にした数 0。条件の型が無い仕事で、今の判定が変わった数 0。
- この票の終わりは、コードが main にある、まで。本番で本人が見た時に「できた」と言う。

## 9. 記録

- `CHANGELOG.md` の先頭に、`## YYYY-MM-DD` の下へ 1 行。
- `codex/tasks/00-index.md` の 472 の行に、✅ と PR の番号。
- `docs/products/eve.md` の「新しい記録」の節の先頭に、日付付きで 1 行。
- 実装で中身が変わった時は、[04 の書式の 1 枚](../../docs/services/jev-recompute.md)も、同じ PR で直す。
- 決定が動いた時は、`docs/structure/07-decisions-from-minutes.md` に 1 行を足し、`node scripts/spec-timeline.mjs add` で点を足して `npm run timeline:sync`。
- 画面や流れを変える PR は、本文に「本人の手間の前と後」を書く（[理念の物差し](../../docs/services/eve-effort-ledger-20270101.md)の 2.7）。
- 証拠のない「完了」「公開」は書かない。「できた」「使える」は、証拠の段の名前で書く。
