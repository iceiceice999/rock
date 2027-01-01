# 471 — 理念の物差し（手間の通帳と、「できた」と言う段）

本人が使った時間と手数を、聞かずに、端末の中だけで測り、「できた」を証拠の段の名前で言う。

作成: 2027-01-01（Claude）。2027-01-02 仕上げ。実装する人: Codex。状態: **未着手。設計は仕上げ済み。コードは無い。**

設計の正本: [理念の物差し — 本人の手間の通帳と、「できた」と言う段](../../docs/services/eve-effort-ledger-20270101.md)。下の「○ 章」は、この設計書の章の番号である。短い版は[04 の書式の 1 枚](../../docs/services/eve-effort-ledger.md)。入口は[穴の地図](../../docs/services/eve-design-gaps-20270101.md)の 1 番。

**設定は閉じたまま作る。開けるのは本人。** 数字は全部「候補」で、変えるのは本人。この票と設計書が食い違う時は、設計書が正である。

## 1. 何を作るか

作る物は 3 つである。1 つ目は、本人が使った時間と手数を、聞かずに、端末の中だけで測る通帳。2 つ目は、製品全体で見る 2 つの数（一度で済んだ割合、手間 1 分あたりの採用数）と、0 でなければならない 5 つの数。3 つ目は、「できた」を証拠の段の名前で言う決まり。

減らす手間は、6 種（伝える・待つ・確かめる・直す・探す・手続き）の全部を測る物差しである。この通帳が本人に足す手間は、0 でなければならない（通帳のために押す所・書く所を作らない）。

## 2. 先に読む物

この順で読む。

1. ルートの `AGENTS.md`。
2. 設計書の冒頭（04 の書式の 10 項目）と 0 章（今の状態）。
3. 2 章（手間の通帳）。とくに 2.1（数える出来事）、2.3（データの形と関数の決まり）、2.3.1（仕事 1 件の決め方と、出来事を書く所）、2.3.2（ファイルと関数と、書く順番）。
4. 9 章（作る順と決めた事）と 8 章（試験 E1〜E31）。
5. 7 章（設定と戻し方）と 10 章（画面の文）。
6. 順 4 の前に 2.6（本人に見える所）。順 5 の前に 3 章（証拠の段）と 3.1。順 6 の前に 2.5。順 7 の前に 11 章。

## 3. 先に要る物

- 順 1 と順 5 は、ほかを待たない。順 2〜4 と順 6 の前後は、下の「やる事」の終わりの条件に書いた。
- 順 7 は、順 2 の後で、[作業票 472（検算）](472-jev-recompute.md)の順 5 と、[作業票 473（保存した手順）](473-eve-saved-steps.md)の順 3 が main に入った後に作る。
- [穴の地図](../../docs/services/eve-design-gaps-20270101.md)の 5 章の「土台」の順は、検算 → 保存した手順 → 手間の通帳である。

## 4. やる事（この順。番号は設計書の 9 章の「順」と同じ）

**1 つずつ main に入れる。設定は閉じたまま入れる。** どの PR でも、最後に `npm run typecheck` と `npm run verify` を通す。下の「変えるファイル」「通す試験」「確かめの命令」「終わりの条件」は、設計書の 9 章の表の字を、そのまま写した。

### 順 1 — 計算と保存

- 変えるファイル: 新しい `lib/eve-effort.ts`・`lib/eve-effort-store.ts`・`tests/eve-effort.test.mjs`
- 足す型と関数: `EffortKind`・`EffortFault`・`EffortEvent`・`EffortMeta`・`EffortSummary`・`EffortWeek`（この票の「5. 守る名前と形」の型のとおり）。`effortSummary(events, meta)`・`effortWeekly(summaries, now)`・`measuredMinutes(summaries, workKind)`・`effortCut(kind, seconds)`・`effortNote(summary, previous)`・`EFFORT_LIMITS`・`eveEffortStore(factory)`。
- 通す試験: E1〜E10・E12・E19〜E24（`tests/eve-effort.test.mjs`）
- 確かめの命令: `node --experimental-strip-types --test tests/eve-effort.test.mjs`、`npm run typecheck`
- 終わりの条件: 通信 0。ほかを待たない

### 順 2 — 書く役と設定。打つ相談・端末の中の仕上げ・抜き出し・試運転・1 回押しと、手続きの 3 つにつなぐ

- 変えるファイル: 新しい `components/eve-effort.tsx`・`lib/eve-effort-server.ts`・`tests/eve-effort-ui.test.mjs`。変える: `app/noah/layout.tsx`、`components/noah-engineering-eve.tsx`、`components/eve-studio.tsx`、`components/eve-browser-work.tsx`、`components/eve-in-browser.tsx`、`components/eve-pc.tsx`、`components/eve-telegram-link.tsx`、`tests/fixtures/noah/screen.mjs`、`.env.example`
- 足す型と関数: `EveEffortProvider`、`useEveEffort()`、`EffortWriter`（型のとおり。`screens()` も型に入れる）、`eveEffortConfigFor(request)` → `{ open }`。`app/noah/layout.tsx` は、`EveOneTapRoot` の中で `eveEffortConfigFor` も読み、`EveEffortProvider` を内側に置く。部品は、表の操作の所で、書く役を 1 行ずつ呼ぶ。今の動き・文・並びは変えない。つなぐ仕事は `talk`・`agent-trial`・`agent-build`・`local-file`・`extract`。つなぐ手続きは、端末用のモデルの受け取り（`EveInBrowserSwitch`）・PC の接続コード（`PcDialog`）・Telegram の確認番号（`EveTelegramLink`）の 3 つ。
- 通す試験: E11・E18・E26〜E28（`tests/eve-effort-ui.test.mjs`）
- 確かめの命令: `node --experimental-strip-types --test tests/eve-effort-ui.test.mjs`、`npm run typecheck`、`npm run lint:product`、`npm run noah:design:check`、`npm test`
- 終わりの条件: 順 1 の後。設定が閉の時、画面の HTML が前と 1 字も変わらない

### 順 3 — 声・ゲーム・漫画と動画・Noah の依頼・探すと、手続きの残り 2 つにつなぐ

- 変えるファイル: 新しい `tests/eve-effort-voice.test.mjs`。変える: `lib/eve-live-voice.ts`、`components/eve-effort.tsx`（画面の数）、`components/eve-voice-conversation.tsx`、`components/eve-voice-jobs.tsx`、`components/eve-game.tsx`、`components/eve-game-builder.tsx`、`components/eve-story-editor.tsx`、`components/noah-task-detail.tsx`、`components/noah-result-content.tsx`、`tests/eve-effort-ui.test.mjs`、`tests/fixtures/noah/screen.mjs`（一覧に足す物がある時）
- 足す型と関数: `EveLiveVoiceOptions` に、あっても無くてもよい `onSpoken?(seconds: number | null)` を足す。`onText` のすぐ前に 1 回呼ぶ。渡さない時は、今のまま動く。秒の数え方は 2.1.1。`EveEffortProvider` は、`usePathname` の変わった回数を数え、`screens()` で返す。手続きの残りは、音声の部品の受け取り（［約1.1 GBを取得して開始］）と、ゲームのビルドの接続コード（`components/eve-game-builder.tsx`）の 2 つ。探すは、開いた画面の数と、ボイスモードの「進捗は？」の 2 つ。
- 通す試験: E13〜E17・E30（声の E13〜E17 は `tests/eve-effort-voice.test.mjs`、E30 は `tests/eve-effort-ui.test.mjs`）
- 確かめの命令: `node --experimental-strip-types --test tests/eve-effort-voice.test.mjs tests/eve-effort-ui.test.mjs`、`npm run typecheck`、`npm run lint:product`、`npm run noah:design:check`、`npm test`
- 終わりの条件: 順 2 の後

### 順 4 — 結果の下の 1 行と、週の 1 行（2.6）

- 変えるファイル: 新しい `lib/noah-i18n-eve-effort.ts`。変える: `components/eve-effort.tsx`、`lib/noah-i18n.ts`、`components/eve-browser-work.tsx`、`components/eve-studio.tsx`、`components/eve-in-browser.tsx`、`components/eve-game.tsx`、`components/noah-task-detail.tsx`、`components/noah-engineering-eve.tsx`、`tests/eve-effort-ui.test.mjs`、`tests/fixtures/noah/screen.mjs`（一覧に足す物がある時）
- 足す型と関数: `EveEffortNote`（結果の下の 1 行）、`EveEffortWeek`（週の 1 行）、`NOAH_EVE_EFFORT_MESSAGES`、`EFFORT_NOTE`。置き場所は、この票の「出してよい時と、置き場所」の表のとおり。
- 通す試験: E29（`tests/eve-effort-ui.test.mjs`）
- 確かめの命令: `node --experimental-strip-types --test tests/eve-effort-ui.test.mjs`、`npm run typecheck`、`npm run lint:product`、`npm run noah:design:check`、`npm test`
- 終わりの条件: 順 3 の後。390px と 1280px で、はみ出し 0・44px より小さい押す所 0

### 順 5 — [できているかの表](../../docs/products/eve.md)に、足りない行と、3.1 の表を足す

- 変えるファイル: `docs/products/eve.md`
- 足す型と関数: 型と関数は無い。[できているかの表](../../docs/products/eve.md)に、足りない行と、設計書の 3.1 の表（6 つの問い）を足す。足りない行は、端末の中の Eve・11 本の Agent・ボイスモード・Telegram・Support Studio・ゲーム・漫画と動画・PC の接続である。本番の設定を見ていない欄は「見ていない」と書く。
- 通す試験: 無し（文書だけ）
- 確かめの命令: `npm run map:check`
- 終わりの条件: ほかを待たない

### 順 6 — 選ぶ式へ、実測を渡す（2.5）

- 変えるファイル: `lib/eve-pain-intake.ts`、`components/noah-pain-entrance.tsx`、`tests/eve-pain-intake.test.mjs`（足すだけ）、`tests/fixtures/noah/screen.mjs`（一覧に足す物がある時）
- 足す型と関数: `EvePainScope` に、あっても無くてもよい `measured?: Record<string, number>`（カードの鍵 → 分）を足す。あるカードだけ、`noahPartCapability` が返す `ownerMinutes` を、その値に替える。渡さない時は、今と同じ答えになる。通帳の `workKind` が `tool:<道具の名前>` の仕事を、同じ名前の道具（`tool`）のカードに当てる。同じ名前の道具を持つカードが 2 枚以上ある時は、当てない。渡すのは、画面の側（`components/noah-pain-entrance.tsx`）だけである。答えの行（`plan.verdictLine`）の文は変えず、そのすぐ後に「（見込み）」か「（あなたの 5 件の実測）」を、別の要素で付ける。
- 通す試験: E31 と、今ある `tests/eve-pain-intake.test.mjs`・`tests/eve-pain-match-precision.test.mjs`・`tests/eve-pain-advice-ui.test.mjs` の全部（`tests/eve-pain-intake.test.mjs` に足す）
- 確かめの命令: `node --experimental-strip-types --test tests/eve-pain-intake.test.mjs tests/eve-pain-match-precision.test.mjs tests/eve-pain-advice-ui.test.mjs`、`npm run typecheck`、`npm run lint:product`、`npm run noah:design:check`、`npm test`
- 終わりの条件: 順 4 の後（「（見込み）」などの文を、順 4 の辞書に入れるため）

### 順 7 — 検算と、保存した手順の画面につなぐ

- 変えるファイル: `components/eve-table-work.tsx`、`components/eve-saved-steps.tsx`、`tests/eve-effort-ui.test.mjs`
- 足す型と関数: 新しい型は無い。2.3.1 の表の `saved-steps`・`recompute` の行のとおりに、出来事を書く。仕事の番号は、表を置いた時か、送信を押した時に作る乱数である。条件を変えて計算し直しても同じ番号を使う（`TableResult.id` は使わない）。
- 通す試験: E25（`tests/eve-effort-ui.test.mjs`）
- 確かめの命令: `node --experimental-strip-types --test tests/eve-effort-ui.test.mjs`、`npm run typecheck`、`npm run lint:product`、`npm run noah:design:check`、`npm test`
- 終わりの条件: 順 2 の後で、[検算](../../docs/services/jev-recompute-20270101.md)の順 5 と[保存した手順](../../docs/services/eve-saved-steps-20270101.md)の順 3 が main に入った後

## 5. 守る名前と形

### 12 本で同じにした決まり

- 設定は、閉じたまま main に入れる。開けるのは本人。
- migration は、足すだけ。番号は設計書で決めない。PR を出す時の、main の次の番号を付ける。`drizzle/` と `drizzle-main/` の両方に、同じ中身で置く。
- 型 `KeptLine`（依頼の何文目かと、その文の原文）と関数 `phoneSentences` は、`lib/eve-phone.ts` に 1 つだけ置く。先に入る PR が足し、後の PR は足さずに使う（無ければ、その PR で足す）。
- [質問の表](../../docs/noah/legal-questions.md)に足す問いは、番号を決めない。足す時の、最後の次の番号を付ける。
- 新しいページは作らない。今ある画面の、使う場所に足す。
- 試験の番号の記号は、設計書ごとに 1 字（この票は E）。作る順は「順 1、順 2…」と呼ぶ。試験は、全部、作る順のどれかに入っている。
- 画面の文は、その画面が今使っている辞書に置く。この票は、設計書の 10 章の置き場所に置く。

この票に migration は無い。サーバーの表は 1 つも増えない。

### 型

下の型は、設計書の 2.3 と 2.3.2 の写しである。1 字も変えない。

```ts
type EffortKind = 'tell' | 'wait' | 'check' | 'fix' | 'search' | 'procedure' | 'chosen'
type EffortFault = 're-ask' | 're-send' | 'false-done' | 'sent-away'

type EffortEvent = {
  id: string             // 乱数
  owner: string          // 本人の印（ownerScopeFor の owner-v1:…）。ブラウザだけの利用者は 'browser'
  jobId: string          // 仕事の番号（2.3.1）
  at: number             // 時刻（ms）
  kind: EffortKind
  seconds: number | null // 上限で切った後の秒。測れなかった時は null（0 と書かない）
  count: number          // 回数（量は amount に書く）
  via?: 'type' | 'voice' | 'press'   // 伝える・直すの時だけ。打った・話した・押しただけ
  amount?: { chars?: number; spoken?: number; files?: number; screens?: number }   // 打った字・話して確定した字・渡したファイル・開いた画面の数
  step?: string          // 工程の番号。無ければ仕事全体
  fault?: EffortFault    // Eve の側の失敗の時だけ。kind は、送り直しが 'tell'、ほかは 'check'。seconds と count は 0（手間の合計を変えない）
}

// 出来事からは分からない事。書く役が、仕事ごとに 1 つ持ち、変わるたびに直して effortSummary に渡す
type EffortMeta = {
  owner: string
  jobId: string
  workKind: string
  entry: EffortSummary['entry']
  rated: boolean
  asked: number            // Eve が問いを出した回数
  startedAt: number        // 最初の「伝える」の時刻（打ち始め・話し始め・押した時）
  shownAt: number | null   // 結果が初めて見えた時刻。まだなら null
  endedAt: number | null   // 採用・不採用・放置が決まった時刻。まだなら null
  decision: 'adopted' | 'rejected' | 'abandoned' | null   // 最後に決まった事
  stage: string
}

type EffortSummary = {
  owner: string
  jobId: string
  workKind: string       // 仕事の種類（2.3.1 の表の語）
  entry: 'saved' | 'direct' | 'one-question' | 'samples' | 'design'   // 5 章の入口
  rated: boolean         // 採用の押す所がある仕事か。偽の仕事は、割合の分母に入れない
  startedAt: number      // 最初の「伝える」の時刻
  shownAt: number | null // 結果が初めて見えた時刻。まだなら null。放置を見分けるのに使う
  endedAt: number | null // 採用・不採用・放置が決まった時刻。まだなら null
  unwantedSeconds: number                 // chosen を除いた合計（null は足さない）
  chosenSeconds: number
  byKind: Record<EffortKind, { seconds: number; count: number }>
  unmeasured: EffortKind[]                // 秒が null の出来事があった種類。画面で「測っていない所があります」と出す
  faults: Record<EffortFault, number>
  asked: number          // Eve が聞いた回数
  elapsedSeconds: number | null // 頼んでから（startedAt）、結果が見えるまで（shownAt）。まだなら null
  outcome: 'adopted' | 'adopted-after-fix' | 'rejected' | 'abandoned' | 'open'
  firstTry: boolean      // 一度で済んだか。決まりは、下の effortSummary の 1 つだけ
  stage: string          // 3 章の段の数字（'0'〜'8'）。仕事 1 件では、本番の画面で採用した時が '6'
}

type EffortWeek = {
  owner: string
  week: string                     // その週の月曜の日付（端末の日付。YYYY-MM-DD）
  finished: number                 // rated で、終わった仕事の数（分母）
  firstTry: number                 // 一度で済んだ仕事の数（分子）
  adopted: number                  // 採用した成果の数（直して採用を含む）
  unwantedSeconds: number
  faults: Record<EffortFault, number>
  firstTryRate: number | null      // finished が 0 の時は null
  adoptedPerMinute: number | null  // unwantedSeconds が 0 の時は null
}
```

```ts
type Via = 'type' | 'voice' | 'press'
type EffortWriter = {
  open: boolean                                                        // 設定が開いているか
  begin(jobId: string, start: { workKind: string; entry: EffortSummary['entry']; rated: boolean }): void   // 同じ番号で 2 回呼んでも 1 つ
  typing(): void                                                       // 欄が空から 1 字になった時
  sent(jobId: string, x: { via: Via; chars?: number; spoken?: number; seconds?: number | null; files?: number }): void   // tell。打った時の秒は typing から計る。無ければ 0 秒
  fixed(jobId: string, x?: { via?: Via; chars?: number; spoken?: number; seconds?: number | null }): void   // fix。押しただけなら 0 秒・1 回
  busy(jobId: string, on: boolean): void                               // wait の計り
  shown(jobId: string): void                                           // 内容か結果か問いが見えた。check の計りを始める
  answered(jobId: string): void                                        // 問い・確かめに答えた。check を 1 つ書く
  result(jobId: string): void                                          // 結果が見えた。shownAt を書き、check の計りを始める
  asked(jobId: string, question?: string): void                        // Eve が問いを出した。asked に 1。文は、画面の中で前の問いと比べるだけ。同じなら re-ask
  adopted(jobId: string): void                                         // 採用。check を閉じる
  rejected(jobId: string): void                                        // 不採用。check を閉じ、false-done を書く
  search(jobId: string, x: { screens?: number; seconds?: number | null }): void
  procedure(name: string, on: boolean, jobId?: string): void           // 番号が無ければ procedure:<端末の日付>。name は窓の名前で、通帳には書かない
  fault(jobId: string, name: EffortFault): void
  chosen(jobId: string, on: boolean): void
  entry(jobId: string, entry: EffortSummary['entry']): void            // 始め方が後で分かった時に直す
  screens(): number                                                    // 数えた画面の数（1 以上）を返し、数え直す
}
```

### 関数とファイル（2.3.2）

| ファイル | 新しく作る／変える | 関数（引数 → 返す物） |
| --- | --- | --- |
| `lib/eve-effort.ts` | 新しく作る（純粋。時計も保存も持たない） | `effortSummary(events, meta)` → `EffortSummary`。`effortWeekly(summaries, now)` → `EffortWeek`。`measuredMinutes(summaries, workKind)` → `{ minutes, jobs }` か `null`。`effortCut(kind, seconds)` → 上限で切った秒。`effortNote(summary, previous)` → 2.6 の 1 行の材料か `null` |
| `lib/eve-effort-store.ts` | 新しく作る（端末の中） | `eveEffortStore(factory)` → `{ add(event), summary(row), recent(owner, days), week(owner, week), sweep(owner, now), exportAll(owner), clear(owner) }`。手本は `eveLocalStore`（`lib/eve-chat-local.ts`）。どの書き込みも、失敗したら黙って終わる（投げない） |
| `components/eve-effort.tsx` | 新しく作る | `EveEffortProvider`（手本は `components/eve-one-tap.tsx`）。`useEveEffort()` → 書く役（下の型 `EffortWriter`）。設定が閉の時は、何もしない役を返す。`EveEffortNote`（結果の下の 1 行）と `EveEffortWeek`（週の 1 行） |
| `lib/eve-effort-server.ts` | 新しく作る | `eveEffortConfigFor(request)` → `{ open }`。手本は `eveOneTapConfigFor`（`lib/eve-one-tap-server.ts`） |
| `app/noah/layout.tsx` | 変える | `EveOneTapRoot` の中で `eveEffortConfigFor` も読み、`EveEffortProvider` を内側に置く |
| 2.3.1 の表（仕事・手続き・探す）の部品 | 変える | 表の操作の所で、書く役を 1 行ずつ呼ぶ。今の動き・文・並びは変えない |
| `lib/eve-live-voice.ts` | 変える | `EveLiveVoiceOptions` に `onSpoken?` |
| `tests/fixtures/noah/screen.mjs` | 変える | 新しい `@/lib/…` を一覧に足すだけ。足さないと、今ある画面の試験が落ちる。今ある試験は変えない |

### 関数の決まり（2.3）

**`effortSummary(events, meta)` の決まり。**

- `meta` と同じ `owner`・`jobId` の出来事だけを使う。同じ `id` の出来事は 1 回だけ数える。
- `byKind` は、種類ごとの `seconds`（`null` は足さない）と `count` の合計。`faults` は、`fault` がある出来事の数。
- `outcome`: `decision` が `adopted` で `fix` の回数が 0 なら `adopted`、1 以上なら `adopted-after-fix`。`rejected`・`abandoned` はそのまま。`null` なら `open`。
- `firstTry`: `outcome` が `adopted` で、`asked` が 0、`fix` の回数が 0、`faults` の 4 つが全部 0 の時だけ真。
- ほかの欄は、`meta` の値を写す。

**`effortWeekly(summaries, now)`** は、`now` が入る週（月曜から）に `startedAt` がある行を足す。`finished` は、`rated` が真で、`outcome` が `open` でない行の数。`unwantedSeconds` と `faults` は、`rated` が偽の行も、`open` の行も足す。

**`measuredMinutes(summaries, workKind)`** は、採用した行（直して採用を含む）で、`unmeasured` が空の物だけを使う。5 件より少なければ `null`。

- `amount` は、分を測れない時に、量を残すための欄である。数だけを書き、中身は書かない。
- 残す期間は 90 日（候補）。それより古い `events` と `summaries` は、週の合計を `weeks` に書いた後に消す。消すのは、画面を開いた時に 1 日 1 回。
- `abandoned`（放置）は、結果が見えてから（`shownAt`）7 日（候補）何も押されなかった仕事。`sweep` が、画面を開いた時に付ける。`rated` が偽の仕事には付けない。
- 数は、全部 1 か所に置く: `EFFORT_LIMITS = { tellMax: 120, checkMax: 300, procedureMax: 300, keepDays: 90, abandonDays: 7, measuredMin: 5 }`（`lib/eve-effort.ts`）。

### 保存先

置き場所は、ブラウザの IndexedDB の新しい DB `eve-effort-v1`（版 1）。**文の中身、ファイルの名前、相手の名前は書かない。** Cookie・`localStorage`・サーバーには書かない。

| store | 鍵 | 索引 | 中身 |
| --- | --- | --- | --- |
| `events` | `id` | `job`（`owner`・`jobId`・`at`） | 出来事 1 つに 1 行（`EffortEvent`） |
| `summaries` | `owner`・`jobId` | `started`（`owner`・`startedAt`） | 仕事 1 件に 1 行（`EffortSummary`） |
| `weeks` | `owner`・`week` | 無し | 週の合計（`EffortWeek`）。90 日より古い分は、ここにだけ残る |

### 仕事の種類と、出来事を書く所（2.3.1）

**仕事の番号は、依頼ごとに 1 つ。最後まで変えない。** 今ある番号は、途中で替わる物（`EveBrowserWork` の `preview.id` は、1 つ除くたびに `newId` で替わる）と、動き出すまで無い物（`trialText` の `onJob`、会話の `EveLocalMessage.id`）がある。だから、下の表で「乱数」と書いた仕事は、通帳のための乱数（`crypto.randomUUID()`）を、書いてある時に作る。今ある番号へは、結ばない。

| 仕事の種類（`workKind`） | 部品 | 仕事の番号（`jobId`） | 始まり（伝える） | 動いている（待つ） | 確かめる | 採用・直し | `rated` |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `talk`（ふつうの相談） | `components/noah-engineering-eve.tsx` | `submitDraft` で作る乱数 | `submitDraft`。中で `send`（クラウド）・`sendInside`（端末の中）・`PcDialog` から `sendToPc`（PC）に分かれる | `busy` の間 | クラウドの確かめ（`confirmation` が真になってから `confirmSend`・`editAgain` まで）、PC の確かめ（`PcDialog` が開いてから `submit` まで） | 採用の押す所が無い | 偽 |
| `agent-trial`（Agent の試運転） | `components/eve-studio.tsx` の `EveTrial` | `run` の始めに作る乱数。比べる時（2 つのモデル）も 1 つ。直しを頼んだ後の `run` は、同じ番号のまま | ［接続して…］の `run` | `pending` の間 | 結果の文が出てから | 採用＝［結果を確認して採用］。直し＝［Eveに修正を依頼…］ | 真 |
| `agent-build`（1 回押しで作る） | `components/noah-engineering-eve.tsx` の `runTap`・`tapTurn` | `tapWork` の会話の番号 | 札で来た時は押しただけ。質問に答えた時は `tell` | `tap.state` が `running` の間 | `tap.state` が `ask`・`confirm` の間（問いは `asked` に 1） | 採用＝`markPassed` が通った時。作り直し（`remakes`）は Eve がするので、本人の `fix` に入れない | 真 |
| `local-file`（端末の中で仕上げる） | `components/eve-browser-work.tsx` の `EveBrowserWork` | `prepare` を押した時に作る乱数。`clear`（［編集に戻る］［依頼に戻る］）を押すまで同じ | ファイルと資料の入力から、［担当と作業を確認する］の `prepare` まで | `busy` の間（`prepare`・`execute`） | 「実行する内容」が出てから［この端末で実行する］まで。`Results` が出てから次の操作まで | 採用＝`Results` の［保存する］の最初の 1 回。直し＝`revise`（除く・戻す・［変更を反映する］） | 真 |
| `extract`（文章から抜き出す） | `components/eve-in-browser.tsx` の `EveExtractionPanel` | 開いた時に作る乱数 | 原文の最初の 1 字から `run` まで | `busy` の間 | 結果の表が出てから | 採用＝［CSVを書き出す］。直し＝欄を変えて、もう一度 `run` | 真 |
| `voice-talk`（声の相談） | `components/eve-voice-conversation.tsx` の `EveVoiceConversation` | `receive` で作る乱数（1 回の発言に 1 つ） | `receive`（話した時と、下の欄に打った時） | `busy` か `inFlight` の間 | 読み上げ（`onSpeaking` が真の間）。PC の確かめ（`pcReview` が出てから `confirmPc`・［編集に戻る］まで）。クラウドの確かめ（`confirmation`） | 採用の押す所が無い | 偽 |
| `voice-agent`（声で Agent に任せる） | `components/eve-voice-jobs.tsx` の `VoiceWorkReview`・`useVoiceJobs` | `VoiceJob.id` | 「エージェントに、…」の発言。2 件に分けた時は、1 件目にだけ書く（二重に数えない） | `voiceJobActive` の間 | `VoiceWorkReview` が出てから［…件開始］まで。［結果を見る］を開いてから | 採用の押す所が無い | 偽 |
| `game`（ゲーム） | `components/eve-game.tsx` の `EveGameStudio` | 制作の画面を開いた時の乱数 | 案の最初の 1 字から `build` まで | `working` の間 | 試しに遊ぶ時間は `chosen`（2.2） | 採用＝設定 `EVE_GAME_HEART` が閉の時は `download` を、開の時は『見せたい』を押した事を `adopted` とする。［この工程から再開］は Eve の側の失敗の後なので、`procedure` に 1 回 | 真 |
| `story`（漫画・動画） | `components/eve-story-editor.tsx` の `EveStoryEditor` | 開いた時の乱数 | 無し（編集そのものが `chosen`） | `busy` の間 | 無し | 採用＝`output` | 真 |
| `noah-ask`・`tool:<道具の名前>`（Noah の依頼） | `components/noah-task-detail.tsx`・`components/noah-result-content.tsx` | 依頼の `id` | 依頼を出す欄の送信 | 詳細の画面が前にあり、`finishedAt` が空の間 | `NoahResultContent` が出てから | 採用＝［保存］・［写す］・［共有］の最初の 1 回 | 真 |
| `saved-steps`・`recompute` | [保存した手順](../../docs/services/eve-saved-steps-20270101.md)・[検算](../../docs/services/jev-recompute-20270101.md)が作る画面（`components/eve-table-work.tsx`） | 表を置いた時か、送信を押した時に作る乱数。条件を変えて計算し直しても同じ（`TableResult.id` は替わるので使わない） | 表を置く（選んだファイルの数）、依頼の文 | 無し（すぐ出る） | 結果が出てから | 採用＝［これでよい。次も同じやり方で］・［これでよい］・［今回だけ］・［このまま受け取る］。直し＝［今回は条件を変える］と［違う所がある］の後の計算し直し、［3 行目を直す］。不採用＝［違う所がある］（その後に採用すれば、採用に替わる） | 真 |
| `unsettled`（結果が分からない操作に答える） | [続きから頼める](../../docs/services/work-continue-20270101.md)の一覧 | その操作の記録の番号 | 無し | 無し | 答えを押した 1 回（`check`） | 無し | 偽 |
| `notice`（気づきの差し出し） | [勝手に気づく](../../docs/services/eve-quiet-notice-20270101.md)の画面 | 候補の番号 | 無し | 無し | ［下書きを見る］［ページを開く］を押した 1 回ずつ（`check`）。候補が見えるまでに開いた画面の数は `search` | 無し | 偽 |
| `memory-keep`（預ける）・`memory-restore`（戻す） | [みんなのメモリ（仮称）](../../docs/services/noah-shared-memory-20270101.md)の画面 | 画面を開いた時に作る乱数 | 無し | 無し | 預ける時間は `procedure`、戻す時間は `search` | 無し | 偽 |
| `procedure`（どの仕事にも入らない手続き） | 下の「手続き」の窓 | `procedure:<端末の日付>` | 無し | 無し | 窓が出てから閉じるまで（`procedure`） | 無し | 偽 |

終わりの 4 行は、それぞれの設計書の画面が main に入った時に、そちらの PR でつなぐ。中身・相手・題は書かない。

**手続き**は、どの種類でも、次の所で書く。進んでいる仕事があれば、その番号に、無ければ `procedure:<端末の日付>` に付ける。

| 手続き | 書く所（部品） | 始まりと終わり | 作る順 |
| --- | --- | --- | ---: |
| 端末用のモデルの受け取り | `components/eve-in-browser.tsx` の `EveInBrowserSwitch`（`inside.toggle()` と `inside.retry` を押した時） | 押した 1 回だけ（0 秒）。受け取りを待つ秒は、画面が前にある間だけ `wait` | 2 |
| PC の接続コード | `components/eve-pc.tsx` の `PcDialog` | 接続コードの欄が出てから、つながるか、窓を閉じるまで | 2 |
| Telegram の確認番号 | `components/eve-telegram-link.tsx` の `EveTelegramLink` | 6 桁の欄が出てから、確認が済むか、欄が消えるまで | 2 |
| 音声の部品の受け取り | `components/eve-voice-conversation.tsx` の［約1.1 GBを取得して開始］ | 押した 1 回だけ（0 秒）。待つ秒は `wait` | 3 |
| ゲームのビルドの接続コード | `components/eve-game-builder.tsx` の「PCの接続コード」の欄 | 欄が出てから、つながるか、欄が消えるまで | 3 |

**探す**は、`search` を次の 2 つで書く。どちらも、作る順の 3 である。

- **開いた画面の数。** `EveEffortProvider`（`components/eve-effort.tsx`）が、`usePathname` の変わった回数を数える。`/noah/activity` を開いた時に 1 から数え直す。`components/noah-task-detail.tsx` の `NoahTaskDetail` が、終わった依頼の `NoahResultContent` を初めて出した時に、`search(id, { screens: screens() })` を 1 回呼ぶ。知らせや通知から詳細を直に開いた時は 1。同じ依頼を開き直した時は書かない。
- **「進捗は？」。** `components/eve-voice-conversation.tsx` で、`voiceCommand` が `status` を返した時。1 回と、話した秒。

**測っていない物**（0 と書かない）:

- 11 本の Agent（`components/eve-eleven.tsx`）。中は別の枠（iframe）で、外から操作を読めない。開いていた秒も、手間と言えないので書かない。
- Telegram の相談。本人の端末の画面の外である。
- ログインの画面、ブラウザが出す許可の窓（マイク・ファイル・知らせ）、本人確認、支払いの認証。Noah の画面の外で開くので、始まりと終わりが見えない。
- 続けて任せるの質問と、困りごとの入口（`components/noah-pain-entrance.tsx`）の問い。どの仕事の問いかを、今のコードでは結べない。
- 通信が切れた画面（`EveOffline`）での仕事。Noah の外枠の外で動き、通帳の設定を読めない。
- 自分の発言の中身が、聞き返しの答えか、新しい頼みか（ふつうの会話の中）。

### Eve の側の失敗の符号（2.1）

| 失敗（`fault`） | 数える時 | 見分け方（コードだけ。モデルを呼ばない） |
| --- | --- | --- |
| 聞き直し（`re-ask`） | Eve が、同じ仕事で同じ問いを 2 度出した。または、確かめ済みの事実にある事を聞いた | 押す所のある問い（1 回押しの流れの質問と、検算・保存した手順の 1 問）の文を、NFKC でそろえて比べる。ふつうの会話の中の問い、続けて任せるの質問、困りごとの入口の問いは「測っていない」 |
| 送り直し（`re-send`） | 本人が、同じ内容の依頼をもう一度送った（前の依頼が消えた・止まった・届かなかった）。話したのに、受け取られなかった | 前の回が返事なしで終わり、同じ文（そろえた後）が送られた時。ボイスモードの「発言は送信していません」の時 |
| うその完了（`false-done`） | 「できた」と出した後に、検収が不合格になった。または、本人が不採用にした | [検算](../../docs/services/jev-recompute-20270101.md)か Jev の判定が、表示の後に不合格に変わった時。［違う所がある］を押した時 |
| 探させた（`sent-away`） | Eve が「自分で調べてください」「自分で開いてください」と返した（本人にしかできない手続きは除く） | Eve の返事の中の決まった言い方（「ご自身で」「ご自分で」「自分で」の後に「調べ」「検索」「探し」「開い」）。文は画面の中で見るだけで、通帳には回数だけを書く |

### 書く順番と、境目の動き（2.3.2）

1. 本人が打ち始めた時に `typing()`。欄が空から 1 字になった時だけ、始まりの時刻を覚える。欄を空にしたら忘れる。見本の札や声で入った文では呼ばない。
2. 送った時に `begin` と `sent`。同じ仕事で、出た物を変えた時は、`sent` ではなく `fixed` を呼ぶ。ふつうの相談では、次の発言は新しい仕事である（直しと見分けられないため。だから `rated` を偽にする）。
3. 画面が隠れた時（`visibilitychange`）は、`wait`・`check` の計りを止め、その時までの分を、同じ行に書き直す。戻ったら続ける。`pagehide` の時も、計りかけを書いて終わる。ただし、ブラウザは、閉じる途中の保存を待たない事がある。その時は、最後に書けた所までの秒が残る（本人の手間が、少なく出る側のずれ）。だから、隠れた時に先に書いておく。
4. `summaries` の行は、その仕事の最初の出来事を書いた時に `outcome: 'open'` で書く（送る事が無い手続きや差し出しも、行がある）。その後は、結果が見えた時・直した時・採用・不採用・画面が隠れた時・`pagehide` の時に、`effortSummary` を計算し直して、同じ行を書き直す。**採用の押す所が無い仕事も、受け取ってから押していない仕事も、行がある。** だから、相談の秒が週の合計に入り（E19）、放置を見分けられる（E10）。画面を開いた時の `sweep` が、`rated` が真で `open` のまま `shownAt` から 7 日たった行を `abandoned` に直す。
5. 保存が開けない時（プライベートの窓など）は、その画面では何も書かず、何も出さない。仕事は今のまま進む。
6. 同じ仕事を 2 つのタブで開いた時は、前に出ている方だけが書く（隠れた画面は計らない）。同じ採用を 2 回押しても、`adopted` は 1 回。
7. 本人が替わった時（`ownerScope` が変わった時）は、前の人の行を読まない。

### 設定（7 章）

| 設定 | 既定 | だれが開けるか | 開けた時に変わる事 |
| --- | --- | --- | --- |
| `EVE_EFFORT_LEDGER` | 閉。閉の間は、DB も作らず、何も書かず、何も出さない | 本人。値は `readNoahSetting`（`lib/noah-setting-scope.ts`）の形（`on`・`operator`・`owner-v1:…`） | 開いた人の端末の中に、通帳が付く。結果の下の 1 行と、週の 1 行が出る |
| `EVE_EFFORT_SHARE` | 閉。**この設計では、送る道のコードを作らない**（名前だけ決める） | 本人 | 閉じている間、送る物は 0。開ける時は、週の合計（`EffortWeek` から `owner` を除いた数だけ）を送る道を、別の作業票で作ってから |

- 通帳は端末の中だけ。本人が、［書き出す］（JSON 1 つ）・［消す］を選べる。消したら戻らないので、［消す］の前に 1 回だけ確かめる。
- 外の会社の計測の道具は使わない。この考えの出どころは、2027-01-01 の配り方の案（C334.051）で、今の決まりではない。
- **戻し方**: `EVE_EFFORT_LEDGER` を閉じると、画面も動きも、前と同じに戻る。端末に残った行は、次に開けた時まで読まれない。サーバーの表は 1 つも増えないので、戻す migration は無い。
- **守る事**: 計りは、今の操作を 1 つも増やさない・遅くしない（書き込みは、操作の後に、待たずに行う）。

### 画面の文のキー（10 章）

置き場所は、新しい `lib/noah-i18n-eve-effort.ts`（`NOAH_EVE_EFFORT_MESSAGES`）。キーは日本語の文そのもので、`lib/noah-i18n.ts` から読む（今ある `lib/noah-i18n-eve-voice.ts` と同じ形）。英語・中国語・韓国語・スペイン語・アラビア語は、実装の時に、同じキーで足す。

| キー（日本語） | 出す所 |
| --- | --- |
| 「この仕事で、あなたが使った時間は約 {now} でした（前の同じ仕事は約 {before}）。」 | 結果の下の 1 行 |
| 「くわしく」 | 1 行の押す所 |
| 「伝える」「待つ」「確かめる」「直す」「探す」「手続き」 | 開いた中 |
| 「{name} {seconds} 秒（{count} 回）」「聞き返し {count} 回」「直し {count} 回」 | 開いた中 |
| 「測っていない所があります（{names}）。0 秒という意味ではありません。」 | 開いた中 |
| 「次に同じ資料が来たら、頼まなくても出せます。」 | 開いた中。保存した手順を覚えた仕事だけ |
| 「同じ事を 2 回聞きました。次からは聞きません。」「同じ事を 2 回聞きました。次からは聞きません（{fact}と覚えました）。」 | `re-ask` の時。後の文は、下の条件の時だけ |
| 「送った文が届かず、もう一度送ってもらいました。」 | `re-send` の時 |
| 「「できた」と出した後に、合わない所が見つかりました。直してから、もう一度出します。」 | `false-done` の時 |
| 「調べる所を、あなたに戻してしまいました。続きは Eve が調べます。」 | `sent-away` の時 |
| 「今週: 頼んだ {finished} 件。一度で済んだ {first} 件。あなたが使った時間は {minutes} 分。」 | 週の 1 行 |
| 「今週: まだ、終わった仕事がありません。」 | 分母が 0 の週 |
| 「この記録は、この端末の中だけにあります。」「書き出す」「消す」「この端末の、時間の記録を全部消しますか？ 戻せません。」 | 週の 1 行の下 |
| 「（見込み）」「（あなたの {count} 件の実測）」 | 2.5 |
| 「書き出せませんでした。もう一度押してください。」 | ［書き出す］に失敗した時 |

`re-ask` の時に「何と覚えたか」（2.6 の見本の「金曜の 17 時」）を出すのは、[保存した手順](../../docs/services/eve-saved-steps-20270101.md)か仕事の記録に、その事実がある時だけである。通帳には、その中身を書かない。

通帳の失敗は、本人に見せる符号を持たない。読めない・書けない時は、黙って何も出さない。書き出しに失敗した時だけ「書き出せませんでした。もう一度押してください。」と出す。

### 出してよい時と、置き場所（2.6）

ふだんは出さない。手間が前より減った時と、Eve の側に失敗があった時だけ、仕事の結果の下に小さい 1 行を出す。「減った」は、同じ `workKind` の、前に採用した仕事より、10 秒以上かつ 2 割以上（候補。`effortNote` の中の定数 `EFFORT_NOTE`）短い時である。

| 出す物 | 置き場所 |
| --- | --- |
| 結果の下の 1 行（`EveEffortNote`） | `EveBrowserWork` の `Results` の下、`EveTrial` の採用した結果の下、`EveExtractionPanel` の結果の下、`EveGameStudio` の書き出しの下、`NoahTaskDetail` の `NoahResultContent` の下。声の画面・相談の返事の下・編集の画面（漫画と動画）には出さない（話と、楽しむ時間のじゃまをしない） |
| 週の 1 行（`EveEffortWeek`） | Eve の相談の画面の折りたたみ「履歴と設定」（`components/noah-engineering-eve.tsx` の `utilities`）の中、`{toolbar}{agentLinks}` のすぐ後。本人が開いた時だけ見える。同じ所に［書き出す］と［消す］を置く |

### 数え方の決まり（2.4）

| 数 | 決め方 |
| --- | --- |
| **一度で済んだ割合** | 分子＝`firstTry` が真の仕事。決まりは 2.3 の `effortSummary` の 1 つだけである（直さずに採用され、Eve が出した問いが 0、直しが 0、Eve の側の失敗 4 種が全部 0）。分母＝終わった仕事（不採用と放置を含む）のうち、`rated` が真の物。分母が 0 の週は出さない（「まだ無い」） |
| **手間 1 分あたりの採用数** | 分子＝採用した成果の数（直して採用を含む）。分母＝やりたくない手間の分（`unwantedSeconds` の合計 ÷ 60。`rated` が偽の相談の分も入れる） |

**0 でなければならない 5 つ**（週ごとに出す）: うその完了／本人の許しの無い外部の操作／同じ事の聞き直し／「自分で探して」と返した数／消えた依頼（送り直し）。

「本人の許しの無い外部の操作」は、通帳からは数えない。手の記録（`noah_hand_calls`）と、送信箱の記録（`lib/noah-outbox.ts`）から数える。数え方: 手の記録で `state` が `skipped` でない行のうち、`mandate_id` が空の行か、その委任状が `created_at` の時に止まっていた行の数。送信箱で、`approve` の記録が無いのに送った行の数。担当の AI が、週の点検で数える（端末には出さない）。ほかの 4 つは、通帳の `fault` から数える。

## 6. 決めた事

設計書の 9 章の表の番号と同じである。2027-01-02、本人の一任で、Claude が決めた。本人は、いつでも変えられる。

1. 週の合計は、運営へ送らない。端末の中だけ。
2. 「できた」は段 6 から。担当の AI の報告にも当てる。`AGENTS.md` §5 の 1 文は、もう足してある（2027-01-02）。この票では `AGENTS.md` を触らない。
3. 結果の下の 1 行は、毎回は出さない。手間が減った時と、Eve の側に失敗があった時だけ。
4. 声で頼んだ時の「伝える」の秒は、話していた秒だけ。字の数は `amount.spoken`。
5. 採用の押す所が無い仕事（ふつうの相談・声）は、割合の分母に入れない。手間の秒には入れる。
6. 測るために、［採用］の押す所を相談の返事に足さない。
7. 11 本の Agent と Telegram は測らない。「測っていない」と書く。
8. 受け取る前に内容を変えた分も、「直す」に入れる。
9. ゲームの採用は、設定 `EVE_GAME_HEART` が閉の時は `download`、開の時は『見せたい』。
10. ログイン・許可の窓・本人確認・支払いの認証は測らない。「測っていない」と書く。

本人にしかできない事は、この票には無い。

## 7. やらない事

- 文の中身を通帳に入れない。外の計測の道具を入れない。
- 数で本人を急かす表示（赤、順位、連続日数）を作らない。
- 今ある 4 つの段の意味を変えない。
- 通帳のための問い・押す所・許可の窓を作らない。
- 通帳の数で、Agent や人に順位を付けない。
- `EVE_EFFORT_SHARE` の送る道を作らない。
- 今の操作を 1 つも増やさない・遅くしない（書き込みは、操作の後に、待たずに行う）。
- 今ある試験を変えない。消さない。

## 8. 終わりの条件

- 試験 E1〜E31 の全部が、期待どおりになる（期待の値は、設計書の 8 章の表）。
- 試験のファイルの分け方は、次の表のとおり。1 つの試験は、1 つのファイルと、1 つの順にだけ入る。

| ファイル | 試験 | 作る順 |
| --- | --- | ---: |
| `tests/eve-effort.test.mjs`（計算と保存。出来事を直に渡す） | E1〜E10・E12・E19〜E24 | 1 |
| `tests/eve-effort-ui.test.mjs`（画面のつなぎ） | E11・E18・E26〜E28 | 2 |
| `tests/eve-effort-voice.test.mjs`（声） | E13〜E17 | 3 |
| `tests/eve-effort-ui.test.mjs` | E30 | 3 |
| `tests/eve-effort-ui.test.mjs` | E29 | 4 |
| `tests/eve-pain-intake.test.mjs`（今ある試験に足す） | E31 | 6 |
| `tests/eve-effort-ui.test.mjs` | E25 | 7 |

- 今ある `tests/eve-voice-conversation.test.mjs`・`tests/eve-browser-work.test.mjs`・`tests/eve-chat-ui*.test.mjs` は変えずに全部通る。
- `npm run typecheck`・`npm run verify`・`npm run noah:design:check`・`npm run map:check` が通る。
- 390 px と 1280 px で、はみ出し 0・44px より小さい押す所 0。
- 設定 `EVE_EFFORT_LEDGER` と `EVE_EFFORT_SHARE` が閉じている。閉の時、画面の HTML が前と 1 字も変わらない。
- 冒頭の「Jevの合格条件」の 0 が、全部守られている: 通帳に入った文の中身の数 0。本人の操作なしに端末の外へ出た通帳の数 0。「自分でやりたい分」を手間に足した数 0。測っていない物を 0 と表示した数 0。段 6 より下の製品や機能を「できた」「完了」と表示・報告した数 0。合格 0 件の仕事を「費用 0」と表示した数 0。
- この票の終わりは、コードが main にある、まで。本番で本人が見た時に「できた」と言う。

## 9. 記録

- `CHANGELOG.md` の先頭に、`## YYYY-MM-DD` の下へ 1 行。
- `codex/tasks/00-index.md` の 471 の行に、✅ と PR の番号。
- `docs/products/eve.md` の「新しい記録」の節の先頭に、日付付きで 1 行。
- 実装で中身が変わった時は、[04 の書式の 1 枚](../../docs/services/eve-effort-ledger.md)も、同じ PR で直す。
- 決定が動いた時は、`docs/structure/07-decisions-from-minutes.md` に 1 行を足し、`node scripts/spec-timeline.mjs add` で点を足して `npm run timeline:sync`。
- 画面や流れを変える PR は、本文に「本人の手間の前と後」を書く。本番の 390 px で、頼んでから受け取るまでの、押す回数・入力の数・待つ秒を数える（設計書の 2.7）。
- 証拠のない「完了」「公開」は書かない。「できた」「使える」は、証拠の段の名前で書く。
