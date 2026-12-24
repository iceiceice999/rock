# 324 — 掲載中の詳細の一番上に、見本 d「成果」を足す（今月の着金・ボタン 1 つ・いまの 1 行）

- 作る人: Codex。設計: Claude Fable（2026-12-22）。
- 設計の正本: [2026-12-22 の音声メモの設計書](../../docs/noah/memo-20261222-design.md) の 4 章。先に 4 章を全部読む。土台は [2026-12-14 の設計書](../../docs/noah/memo-20261214-design.md) の 3.3 と作業票 297。
- 音声メモの言葉:「エージェントつないでどういう成果が得られるんかとか、なんか曖昧」「ボタン押して70万入るシステムが欲しい」「ページ、もう1ページ1ページエージェントいっていい」。
- 設定: 無し。`?top=d` を付けた時だけ出る。既定の見本（`NOAH_DETAIL_TOP_DEFAULT = 'a'`）は変えない。migration: 無し。

## 1. 何を作るか（1 段落）

掲載中の Agent の詳細の「一番上の箱」に、4 つ目の見本 d を足す。d は数字が主役。上から、① 本人の今月の照合済みの着金、② 今ある主な操作のボタン 1 つ、③ Agent がいましている事の 1 行、④ つないだ人とコメントの数、だけを置く。金額は `GET /api/noah/rewards?observedMonth=` が返した本当の数だけを出す。試算・目標の数字は出さない。a・b・c の出方は 1 バイトも変えない。

## 2. 先に読む物（この順）

1. この 1 枚と、設計書の 4 章。
2. `lib/noah-detail-top.ts`（全部。約 130 行）と `components/noah-detail-top.tsx`（全部。115 行）と `components/noah-detail-top.module.css`。
3. `components/noah-ready-detail.tsx`。大きいので `node scripts/map.mjs outline components/noah-ready-detail.tsx` で行を見て、`noahDetailTopSample`（219 行の前後 60 行）と `<NoahDetailTop` を呼ぶ所だけ読む。
4. `lib/noah-rewards-observed.ts`（全部。54 行）と `lib/noah-rewards-api.ts` の 30〜45 行（`observedMonth` の分岐。サインインしていない時は 401）。
5. `lib/eve-fund-revenue.ts` と `lib/noah-revenue-operation.ts` のうち、仕事の記録（`work_jobs.payload` の `noahRevenue`）の形を決めている型。outline で探す。
6. `lib/noah-standing-api.ts` の GET の返す形（74〜80 行と 250〜260 行の前後）と、`components/noah-standing-inbox.tsx` が最新の知らせをどう読むか。
7. 今ある試験 `tests/noah-detail-top.test.mjs`・`tests/noah-detail-top-ui.test.mjs`・`tests/noah-rewards-observed.test.mjs`（書き方をそろえる手本）。
8. `design/references/README.md`（`AGENTS.md` §9）。

## 3. する事（この順番で）

### 3.1 先に確かめる（コードを書く前）

1. `npm run amc:owners -- plan components/noah-detail-top.tsx lib/noah-detail-top.ts components/noah-ready-detail.tsx` を実行し、担当と検収の人員を確かめる。
2. **この Agent だけの金額にできるかを確かめる。** 手順 2-5 で読んだ型の中に、仕事を頼んだ Agent を指す項目（公開 Agent の番号、`tool_id`、組み合わせの番号など）が、`noahRevenue` か仕事の記録の決まった場所にあるかを見る。
   - **ある時:** `observedNoahRewards` に、最後の引数として `filter?: { agentId: string }` を足す。SQL の `WHERE` に、その項目が `agentId` と等しい条件を足す（`json_extract` の道は、型に書いてある通り。推測で道を作らない）。`filter` が無い時の SQL と結果は、今と 1 バイトも変えない。`/api/noah/rewards` に `agent=` の引数を足し、`observedMonth` と一緒の時だけ使う。長さは 128 文字まで、使える字は今ある Agent の番号の検査と同じ関数を使う。
   - **無い時:** `observedNoahRewards` と API は変えない。d の見出しを「今月の着金（あなたの全部の Agent）」にする。
   - どちらだったか、見た型の名前とファイルと行を、この作業票の一番下に「確かめた結果」として書き足す。

### 3.2 通信しない式（`lib/noah-detail-top.ts`）

3. `NoahDetailTopSample` に `'d'` を足す。`NOAH_DETAIL_TOP_SAMPLES` に `'d'` を足す。`NOAH_DETAIL_TOP_DEFAULT` は `'a'` のまま。ファイルの頭の注に「d『成果』（数字が主役）。作業票 324。設計: docs/noah/memo-20261222-design.md の 4 章」を 1 行足す。
4. 型を足す。

   ```ts
   /** 見本 d の金額の箱。金額は照合済みの着金だけ（設計書 4.3）。 */
   export type NoahDetailOutcome =
     | { kind: 'signed-out' }
     | { kind: 'paid'; paidYen: number; partial: boolean; matched: number | null; pending: number | null; costYen: number | null; netYen: number | null }
     | { kind: 'none'; pending: number | null }
     | { kind: 'over-limit' }
     | { kind: 'unknown' };
   ```

5. 関数 `noahDetailOutcome(input: { status: number | null; observation: unknown }): NoahDetailOutcome` を足す。決まりは設計書 4.3 の表の通り。
   - `status === 401` → `signed-out`。
   - `status` が 200 でない、または `observation` の形が合わない → `unknown`。形の検査は、`kind === 'owner-observations'`、`state` が 4 つの値のどれか、数の項目が「安全な整数で 0 以上」か null、を全部見る。負の数・小数・文字は `unknown`。
   - `state === 'over-limit'` → `over-limit`。
   - `state === 'unobserved'`、または `paidYen === null` → `none`。
   - `state` が `observed` か `partial` で `paidYen` が数 → `paid`。`partial` は `state === 'partial'`。`paidYen` が 0 でも `paid`（照合して 0 だった事実）。
   - `costYen` と `netYen` は、両方が数の時だけ両方を入れる。片方でも null なら両方 null。`netYen` は負の数もありうるので、`netYen` だけは「安全な整数」（負もよい）で検査する。
6. 関数 `noahDetailDoing(input: { standing?: { text: string; at: number } | null; pending?: number | null; now: number }): { text: string; at: number | null } | { pending: number } | null` を足す。
   - `standing` があり、`text` を空白を詰めて切りそろえた後が空でない → `{ text: noahClip(text, 60), at }`。
   - それが無く、`pending` が 1 以上の安全な整数 → `{ pending }`。
   - どちらも無い → null。
   - `at` が `now` より後の時は、`at` を null にする（時計のずれで「これから」と出さない）。
7. `noahDetailTopSample` は変えない。d は材料が無くても d のまま出す（金額が出ない状態も、表の通りに出すため）。

### 3.3 画面（`components/noah-detail-top.tsx` と `.module.css`）

8. `NoahDetailTopProps` に 3 つ足す。全部、省いてよい項目にする（a・b・c を呼ぶ今の所を変えないため）。

   ```ts
   /** d の金額の箱。無い時は unknown と同じ出方。 */
   outcome?: NoahDetailOutcome;
   /** d の「いま」の 1 行。 */
   doing?: { text: string; at: number | null } | { pending: number } | null;
   /** d の金額の見出しを、この Agent だけにできた時は true。 */
   outcomeScoped?: boolean;
   /** ほかの人の実績。今回は必ず null（設計書 4.3 の 6）。 */
   peers?: { owners: number; medianPaidYen: number } | null;
   ```

9. `sample === 'd'` の分岐を足す。並びは設計書 4.2 の絵の通り。`data-noah-detail-top="d"` を付ける。
   - 頭: `icon` と `Who`（今ある部品）。
   - 金額の箱 `data-noah-outcome="<kind>"`:
     - `paid`: 見出し（`outcomeScoped` が true なら「今月の着金」、違えば「今月の着金（あなたの全部の Agent）」）。金額は `new Intl.NumberFormat(locale, { style: 'currency', currency: 'JPY', maximumFractionDigits: 0 })`。小さい行は「照合済み {matched} 件・進めている仕事 {pending} 件」。null の方は、その部分ごと出さない。`partial` の時は「照合の途中です」を足す。`costYen` と `netYen` が数の時は「費用 {cost}・差し引き {net}」を 1 行。
     - `none`: 「まだ着金はありません」。`pending` が 1 以上の時だけ「進めている仕事 {pending} 件」。
     - `signed-out`: 金額を出さない。`line` があれば a と同じ 1 文を出す。その下に「つなぐと、ここに今月の着金が出ます」。
     - `over-limit`: 「件数が多いため、ここでは合計を出せません」。
     - `unknown`（と `outcome` が無い時）: 金額の箱ごと出さない。
   - ボタン: `<div className={styles.action}>{action}</div>` と `actionNote`（今ある出し方のまま）。
   - 「いま」の行 `data-noah-doing`: `doing` が `{ text, at }` の時は「いま: {text}」と、`at` がある時は `Intl.RelativeTimeFormat` で「（10 分前）」。`{ pending }` の時は「いま: 仕事を {pending} 件進めています」。null の時は行を出さない。
   - 数の行: 今ある `Counts`。
   - `peers` は、null でない時だけ出す場所を作らず、今回は読まない（型だけ置く）。出す文は作らない。
10. 文字は全部 `t('…')` を通す。日本語が元。ほかの言語の訳は、今ある訳の表（`lib/noah-i18n-*.ts`。a・b・c の文が入っているファイルを `rg -n "つないだ人" lib/noah-i18n*.ts` で探す）に、同じ鍵で足す。訳が無い言語は、今ある決まり（日本語に戻る）に任せる。
11. CSS は、今ある値（色・余白・字の大きさの変数）だけを使う。新しい色を作らない。金額は箱の中で一番大きい字にする（a の名前の字より大きく。今ある大きい見出し用の変数を使う）。数え上げる動きは付けない。`prefers-reduced-motion` で変わる物は無い。

### 3.4 呼ぶ側（`components/noah-ready-detail.tsx`）

12. `topSample === 'd'` の時だけ、次の 2 つを読む。a・b・c の時は読まない（通信を増やさない）。
    - `fetch('/api/noah/rewards?observedMonth=' + 今月（JST の YYYY-MM。今ある `teikibinMonth` と同じ決まり。画面の側に同じ関数が無ければ `lib/noah-teikibin.ts` の通信しない関数を使う）, { cache: 'no-store' })`。3.1 で「ある時」だった場合は `&agent=` を足す。結果を `noahDetailOutcome({ status, observation })` に渡す。通信が失敗した時は `{ status: null, observation: null }`。
    - `fetch('/api/noah/standing', { cache: 'no-store' })`。`{ open: false }` の時と、この Agent に当たる行が無い時は、`standing` を null にする。この Agent に当たる行の見つけ方は、`components/noah-standing-inbox.tsx` と同じ項目を使う（同じ項目が無い時は、`standing` を使わず `pending` だけで出す。推測で結び付けない）。
13. どちらも、頁から離れた時に `AbortController` で止める（今ある `fetch` の書き方にそろえる）。
14. `?top=d` と `?view=market` が両方ある時は、今の決まり通り `view=market` が勝つ（市場のページ）。この順を変えない。

### 3.5 試験

15. `tests/noah-detail-top.test.mjs` に足す（今ある試験は消さない・変えない）。
    - `noahDetailTopParam('d') === 'd'`。`'e'`・`'D'`・`''`・`null` は null。
    - `noahDetailOutcome` の 9 件以上: 401、500、形が壊れた物、`observed` で 12300、`observed` で 0、`partial`、`unobserved`、`paidYen: null`、`over-limit`、負の `paidYen`（`unknown`）、`costYen` だけ null（両方 null になる）、`netYen` が負（そのまま入る）。
    - `noahDetailDoing` の 5 件以上: standing あり、standing の text が空白だけ、pending 3、両方無し、`at` が未来。
16. `tests/noah-detail-top-ui.test.mjs` に足す。
    - d の 5 つの `kind` それぞれで、`data-noah-outcome` の値と、金額の有無が設計書 4.3 の表の通り。
    - d のどの状態でも、描いた HTML に `70万`・`50万`・`200万`・`30万`・`700,000`・`500,000`・`2,000,000`・`300,000` が 0 件（`paidYen` をその値にした時を除く。試験では別の値を使う）。
    - `peers` を渡さない時、「ほかの人」「平均」の文字が 0 件。
    - a・b・c の出方が、d を足す前の HTML と同じ（今ある試験がそのまま通る事で確かめる）。
17. 3.1 で「ある時」だった場合だけ、`tests/noah-rewards-observed.test.mjs` に足す: `filter` なしの結果が前と同じ。`filter` ありで、ほかの Agent の仕事が合計に入らない。`agent=` に長すぎる値・使えない字 → 400。

## 4. 画面で確かめる（`AGENTS.md` §9・`CLAUDE.md` §4）

1. 手元で起動し、掲載中の Agent の詳細を `?top=d` 付きで開く。幅 390 px と 1280 px。
2. サインインしていない時・している時の両方。している時は、試験用の持ち主で `unobserved` の出方を見る。着金のある出方は、試験用のデータで見る（本番のお金は動かさない）。
3. 横にあふれない。押せる物が 44 px 以上。`?top=a`・`b`・`c` の見た目が変わっていない。
4. 画面の写真を 4 枚（d の 390・1280、サインインの有無）PR に付ける。本人は実物を見て選ぶので、見られる URL も PR 本文に書く。

## 5. してはいけない事

- 試算・見積もり・目標の金額を、この箱に出さない。`lib/noah-rewards-estimate.ts` を d から呼ばない。
- 会社の取り分を引いた金額を作らない・出さない（設計書 6.4。未確認）。
- 2 つ目の接続の道を作らない。ボタンの字を変えない（13 章の問い 4）。
- `NOAH_DETAIL_TOP_DEFAULT` を変えない。
- ほかの人の金額を出さない。`peers` に値を入れる所を作らない。
- 本番の D1・Worker の設定に触らない。migration を足さない。
- 今ある試験を消さない・書き換えない。

## 6. 検証

```sh
node --experimental-strip-types --test tests/noah-detail-top.test.mjs tests/noah-detail-top-ui.test.mjs tests/noah-rewards-observed.test.mjs
npm run typecheck
npm run lint:product
npm run verify
```

`npm run verify` で、この変更の前から落ちている試験（例: 電池で動く Mac での `tests/noah-compute-pool-runner.test.mjs`）があれば、単独で動かして前からの失敗である事を確かめ、名前と理由を PR 本文に書く。この PR が新しく落とした試験は 0 にする。

## 7. 記録（`AGENTS.md` §3・§5）

- 作業票 323 が足した年表の点（a。見本 d）の状態を「コードあり」に直し、`npm run timeline:sync`。
- `docs/products/noah.md` の「新しい記録」の節の先頭に、日付付きで 2〜3 行（何が見られるか・どう開くか・既定は a のまま）。
- `CHANGELOG.md` の先頭に 1 行。`codex/tasks/00-index.md` の 324 の行に ✅ と PR 番号。
- 枝は `codex/noah-detail-outcome`。author は `noellesugar99`。PR を開き、自動検査が通ったら merge。公開ソースが変わるので、`AGENTS.md` §8 の通り、main の後に Sites へ保存・公開し、`npm run noah:prod:check -- https://avoado.si --out=<Git の外の dir>` の結果を PR に書く。

## 8. 終わったと言える条件

設計書 4.4 の 7 つの条件が全部、試験か画面の確かめで示せている。3.1 の「確かめた結果」がこの作業票に書き足してある。PR が main に入り、本番で `?top=d` が開ける。

## 確かめた結果

- `NoahRevenueOperation.target.familyKey`（`lib/noah-revenue-operation.ts:12`）は、`bindRevenueExecution` が接続で確認済みの系列を仕事に保存する項目（同 :155–173）。掲載中の詳細の `id` は `lib/noah-intake-store.ts:43` の系列 ID。観測月の指定と一緒に `agent` がある場合、`$.noahRevenue.target.familyKey` で絞る。収益台帳の組み合わせ ID は使わない。
- 128 字以内の系列 ID はこの Agent の着金。照会に使えない形式の ID では、本人の全 Agent の合計と明示する。
- `/api/noah/standing` の `agentId` は本人のクラウド Agent ID（`lib/noah-standing-api.ts:82–93,255–257`、`lib/noah-cloud-contract.ts:103`）。掲載中の系列 ID との対応が無いため、その通知は詳細に表示せず、着金観測の進行中の仕事件数を使う。
- 3.4 の standing GET は d の時だけ実行し、同じ AbortController で止める。系列との対応が確認できないため本文を処理せず、pending のみを使う。
- 旧作業票 297 の試験（tests/noah-detail-top.test.mjs:13–17）は、見本が a・b・c のみで d が無効であることを期待する。324 の d を有効にする条件と両立させるため、この値の列挙と d を無効とする期待だけを更新した。a・b・c、既定値、未知の値、市場優先の既存の検査は保全した。
