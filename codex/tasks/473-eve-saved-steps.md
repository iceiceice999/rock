# 473 — 保存した手順

同じ仕事を、次は頼まれなくても、モデルを呼ばずに終える。

作成: 2027-01-01（Claude）。2027-01-02 仕上げ。実装する人: Codex。状態: **未着手。設計は仕上げ済み。コードは無い。**

設計の正本: [保存した手順 — 同じ仕事を、次は頼まれなくても、モデルを呼ばずに終える](../../docs/services/eve-saved-steps-20270101.md)。下の「○ 章」は、この設計書の章の番号である。短い版は[04 の書式の 1 枚](../../docs/services/eve-saved-steps.md)。入口は[穴の地図](../../docs/services/eve-design-gaps-20270101.md)の 3 番。

**設定は閉じたまま作る。開けるのは本人。** 数字は全部「候補」で、変えるのは本人。この票と設計書が食い違う時は、設計書が正である。

## 1. 何を作るか

一度うまくいった仕事の「条件・計算・出す形・確かめ方」を、端末に覚える。次に同じ形の表を置いたら、頼まなくても、モデルを呼ばずに答えを出し、もう一度確かめる。前回の答えは覚えない。

減らす手間は、6 種のうち「伝える」「待つ」「確かめる」である。

## 2. 先に読む物

この順で読む。

1. ルートの `AGENTS.md`。
2. 設計書の冒頭（04 の書式の 10 項目）、0 章（今の状態）、1 章（近い物との関係。正本は 1 つ）。
3. 2 章（保存する物。2.1〜2.6）と 4 章（新しい資料との照らし方。4.1〜4.6）。
4. 11 章（作る順と決めた事）、10 章（試験）、12 章（境界ごとの動き）、14 章（数字の一覧）。
5. 順 3 の前に 3 章（本人に見える流れと文の一覧）と 13 章（設定・守る事・戻し方）。
6. 順 4 の前に 5 章（形を変えても、禁止と条件を落とさない）。順 5 の前に 7 章（好みと決まりの記憶）。順 6 の前に 6 章（手順を Agent にする）。
7. 8 章（検収の結果を次に戻す）と、15 章（ほかの設計書との関係）。
8. [検算の設計書](../../docs/services/jev-recompute-20270101.md)の 3 章・4.4・5.4・8.3・14 章（型と関数を使う）。

## 3. 先に要る物

- [作業票 472（検算）](472-jev-recompute.md)の順 1〜5（検算の設計書の 13 章の 1〜5）が main に入っている事。
- `lib/work-change.ts` と、`lib/eve-phone.ts` の `KeptLine`・`PhoneKeep`・`phoneSentences` は、無ければ順 1 で足す。もうあれば使う。
- 記憶に触る変更なので、PR の前に、今ある継続と検収の試験を回し、結果を PR に付ける（設計書の 10 章の終わり）。

```
node --experimental-strip-types --test --test-concurrency=2 tests/{noah-package-run,jev-noah-package,noah-patrol,eve-language-parallel,eve-language-amc,eve-agent-engineering-order}.test.mjs
```

## 4. やる事（この順。番号は設計書の 11 章の「順」と同じ）

**1 つずつ main に入れる。どれも、設定を閉じたまま入れる。** PR の前に `npm run verify` を通す。 下の「変えるファイル」「通す試験」「確かめの命令」「終わりの条件」は、設計書の 11 章の表の字を、そのまま写した。

### 順 1 — 型・照らし方・再実行・版（ふつうの関数）

- 変えるファイル: 新しく作る: `lib/eve-saved-steps.ts`、`tests/eve-saved-steps.test.mjs`、`tests/fixtures/eve-saved-steps/`。`lib/work-change.ts` がまだ無ければ、[続きから頼める](../../docs/services/work-continue-20270101.md)の 2.2 と同じ名前・同じ型で、`applyChange` の `EDIT` だけを作る（あちらが後で残りを足す）。`lib/eve-phone.ts` に `KeptLine`・`PhoneKeep`・`phoneSentences` が無ければ、ここで足す（もうあれば使う）
- 足す型と関数: 下の 5 章の型（`SavedSteps`・`SavedColumn`・`SavedUses`・`RetiredSteps`・`StepsFile`・`StepsMatch`）と、`buildSteps`・`parseSavedSteps`・`matchSteps`・`pickSteps`・`viewThrough`・`stepsRule`・`withSentence`・`withoutSentence`・`keepSentence`・`dropSentence`・`compareRuns`・`afterRun`・`offerSentence`・`declineOffer`・`stepsName`・`nearValue`。照らす順は 4.5 の `matchSteps` の 6 手順と `pickSteps` の 7 手順のとおり。全部、通信・時計・乱数を使わない。時刻と番号は引数で受ける。試験の入力は、`tables.json` と `cases.json` の 2 つ。
- 通す試験: S1〜S12・S14・S18〜S23・S25〜S27・S30・S32（`tests/eve-saved-steps.test.mjs`）
- 確かめの命令: `node --experimental-strip-types --test tests/eve-saved-steps.test.mjs tests/eve-phone.test.mjs tests/eve-phone-plan.test.mjs`、`node --experimental-strip-types --test --test-concurrency=2 tests/{noah-package-run,jev-noah-package,noah-patrol,eve-language-parallel,eve-language-amc,eve-agent-engineering-order}.test.mjs`、`npm run typecheck`
- 終わりの条件: 通信・モデル・時計に頼らない。答えを入れる欄が無い

### 順 2 — 端末の中の保存と、書き出し・読み込み（2.5・2.6）

- 変えるファイル: 新しく作る: `lib/eve-saved-steps-store.ts`（2.5 の 3 つの store を、版 1 で全部作る。`prefs` を読み書きする関数は順 5）、`tests/eve-saved-steps-store.test.mjs`（IndexedDB は、試験の中で作る小さい代わりの物を渡す）
- 足す型と関数: DB `eve-saved-steps-v1`（版 1。store は `steps`・`prefs`・`marks` の 3 つを、版 1 で全部作る。`prefs` を読み書きする関数は順 5）。`listSteps`・`saveSteps`・`touchSteps`・`retireSteps`・`readMark`・`writeMark`。書き方は `toolkits/eve-local-noah/store.mjs` と同じ（1 つの transaction の中で、読んで、変えて、書く）。書き出しは `<手順の名前>.eve-steps.json`（中身は `StepsFile`。書き出す前に `uses.lastJobId` と `from.jobId` を空にする）。読み込みは 2.6 の ①〜⑤の順に見る。
- 通す試験: S13・S24・S31・S36・S38（`tests/eve-saved-steps-store.test.mjs`）
- 確かめの命令: `node --experimental-strip-types --test tests/eve-saved-steps-store.test.mjs tests/eve-saved-steps.test.mjs`、`node --experimental-strip-types --test --test-concurrency=2 tests/{noah-package-run,jev-noah-package,noah-patrol,eve-language-parallel,eve-language-amc,eve-agent-engineering-order}.test.mjs`、`npm run typecheck`
- 終わりの条件: 順 1 の後。書き出して、別の空の保存に読み込むと、同じ答え

### 順 3 — 画面（3 章）

- 変えるファイル: 新しく作る: `components/eve-saved-steps.tsx`・`components/eve-saved-steps.module.css`、`tests/eve-saved-steps-ui.test.mjs`。変える: `components/eve-table-work.tsx`、`lib/eve-table-work.ts`、`lib/noah-i18n-eve-table.ts`、`components/noah-engineering-eve.tsx`（一覧の置き場所）、`lib/eve-table-server.ts`（`savedSteps`）、`toolkits/eve-local-noah/site.mjs`・`site.d.mts`（`readTableJob`）、`tests/fixtures/noah/screen.mjs`（新しい `@/lib/…` を一覧に足すだけ。今ある試験は変えない）、`.env.example`
- 足す型と関数: `readTableJob(owner, lastJobId)`（`ownerSha256` が今の本人と同じ時だけ `{ table, rule, receipt }`。ほかは `null`）、`EveSavedStepsList`。
- 通す試験: S15・S17・S28・S34・S35・S39 と、3 章の見本が 390 px と 1280 px で出る事（`tests/eve-saved-steps-ui.test.mjs`）
- 確かめの命令: `node --experimental-strip-types --test tests/eve-saved-steps-ui.test.mjs tests/eve-table-work.test.mjs`、`npm run typecheck`、`npm run lint:product`、`npm run noah:design:check`、`npm test`、`npm run test:eve-local-noah`
- 終わりの条件: 順 2 の後。設定を閉じた画面が、検算だけの時と同じ
- 置き場所: Eve の相談の画面の入力欄のすぐ下（`components/eve-table-work.tsx`）。一覧だけ、折りたたみ「履歴と設定」の中（`components/noah-engineering-eve.tsx` の `utilities`）。相談の画面が開いた時に `listSteps(owner)` で読み、`useEveTableWork` の中に持つ。`need-table` と `not-found` の時は、クラウドへも端末のモデルへも送らない。

### 順 4 — 条件と禁止を、6 つの形に足す（5 章）

- 変えるファイル: 新しく作る: `lib/eve-request-keep.ts`、`tests/eve-request-keep.test.mjs`。変える: `lib/eve-phone.ts`（`phoneKeep`。もうあれば使う）、`lib/eve-chat.ts`、`lib/eve-personal-build.ts`、`scripts/eve-mac-plan.ts`、`lib/eve-goal-contract.ts`（中身は 5.1）
- 足す型と関数: `keep: { constraints: KeptLine[]; prohibitions: KeptLine[] }` を、どの形でも、あっても無くてもよい欄として足す。無い時の動きと試験は、変わらない。形から形へ変える関数は、`lib/eve-request-keep.ts` の `carryKeep(from, to)` の 1 つにまとめる。写す前と後で、行の数・番号・文字が全部同じかを調べ、違えば止める（`Error('KEEP_LOST')`）。
- 通す試験: S16 と、今ある `tests/eve-goal-contract.test.mjs`・`tests/eve-chat.test.mjs`・`tests/eve-phone.test.mjs`・`tests/eve-phone-plan.test.mjs` の全部（S16 は `tests/eve-request-keep.test.mjs`）
- 確かめの命令: `node --experimental-strip-types --test tests/eve-request-keep.test.mjs tests/eve-goal-contract.test.mjs tests/eve-chat.test.mjs tests/eve-phone.test.mjs tests/eve-phone-plan.test.mjs`、`node --experimental-strip-types --test --test-concurrency=2 tests/{noah-package-run,jev-noah-package,noah-patrol,eve-language-parallel,eve-language-amc,eve-agent-engineering-order}.test.mjs`、`npm run typecheck`
- 終わりの条件: 順 1 の後。今ある試験を 1 つも変えていない

| 形 | ファイルと関数 | 変える事 |
| --- | --- | --- |
| 携帯の設計書 | `lib/eve-phone.ts` の `phoneKeep(lines, labels)` | [端末の中の Eve](../../docs/services/eve-on-device-one-20270101.md)の 4 章が作る。ここでは使うだけ。先にこちらを作る時は、同じ名前と型で作る |
| Web の設計案 | `lib/eve-chat.ts` の `EveChatPlan` と `parseEveChatReply` | 同上（`keep?`）。`lib/eve-personal-build.ts` の `evePersonalPlan` も、`keep` をそのまま運ぶ |
| Mac の設計書（6 欄） | `scripts/eve-mac-plan.ts` の `Design`・`validDesign`・`exportDesign`・`handoff` | `Design` は 6 欄のまま。`validDesign` は、7 つ目の名前が `keep` の時だけ認める。`exportDesign` は `plan.keep` に写す。`handoff` は、終わりに「## 守る条件（原文）」「## してはいけない事（原文）」を足す |
| Eve 言語 | 新しい `lib/eve-request-keep.ts` の `keepToEveComments(keep)`・`keepFromEveSource(source)` | ソースの頭に、`# 条件 3: …`・`# 禁止 5: …` の注釈として入れる。`compileEve` は、注釈を読み飛ばすので、変えない |
| 目標の契約 | `lib/eve-goal-contract.ts` の `eveGoal`・`goalRequest` | `eveGoal` は、先に `keep` を取り出し、残りを今のまま調べる。`goalRequest` は、`keep` がある時だけ「守る条件」「してはいけない事」を足す。長さの上限は、足した後の文で調べる（超えたら断る。切らない） |
| 保存した手順 | `lib/eve-saved-steps.ts` | 2.1 の `keep` |

### 順 5 — 好みと決まりの記憶（7 章）

- 変えるファイル: 変える: `lib/eve-saved-steps.ts`（`readPref`）、`lib/eve-saved-steps-store.ts`（`prefs` の読み書き）、`components/eve-table-work.tsx`、`components/eve-saved-steps.tsx`（これからの決まりの一覧）、`components/eve-browser-work.tsx`、`tests/eve-saved-steps.test.mjs`、`tests/eve-saved-steps-ui.test.mjs`、`tests/fixtures/noah/screen.mjs`（一覧に足す物がある時）
- 足す型と関数: `EvePref`、`readPref(text)`、`prefs` の読み書き、「これからの決まり」の一覧。見つける言い方と、使う所の 2 つは 7.1 のとおり。クラウドへ送る相談には、足さない。
- 通す試験: S29・S33（S33 は `tests/eve-saved-steps.test.mjs`、S29 は `tests/eve-saved-steps-ui.test.mjs`）
- 確かめの命令: `node --experimental-strip-types --test tests/eve-saved-steps.test.mjs tests/eve-saved-steps-store.test.mjs tests/eve-saved-steps-ui.test.mjs`、`node --experimental-strip-types --test --test-concurrency=2 tests/{noah-package-run,jev-noah-package,noah-patrol,eve-language-parallel,eve-language-amc,eve-agent-engineering-order}.test.mjs`、`npm run typecheck`、`npm run lint:product`、`npm run noah:design:check`、`npm test`
- 終わりの条件: 順 3 の後。クラウドへ送る文が、前と 1 字も変わらない

### 順 6 — 手順を Agent にする道（6.1）

- 変えるファイル: 変える: `lib/eve-saved-steps.ts`（`stepsToRequest`）、`components/eve-saved-steps.tsx`、`components/eve-table-work.tsx`、`components/noah-engineering-eve.tsx`（設計の文を、今ある `suggest` で「Agentを作る」の入力欄へ入れる）、`tests/eve-saved-steps-ui.test.mjs`（中身は 6.1）
- 足す型と関数: `stepsToRequest(steps): string`（`lib/eve-saved-steps.ts`）。［Agent の設計を見る］は、この文を Eve の「Agentを作る」の入力欄に入れる（今ある `suggest`）。自動では送らない。文に資料の中身は入れない。案内は 1 回だけで、印 `agent-offer:<手順の番号>` を書く。手順の側からは、予定も許可も作らない。
- 通す試験: S37（`tests/eve-saved-steps-ui.test.mjs`）
- 確かめの命令: `node --experimental-strip-types --test tests/eve-saved-steps-ui.test.mjs`、`npm run typecheck`、`npm run lint:product`、`npm run noah:design:check`、`npm test`
- 終わりの条件: 順 3 の後。予定・許可を作った数 0

### 終わったら

- 地図を直す（`data/repo-areas.json` の `eve`、`npm run map:sync`・`npm run map:check`）。PR の前に `npm run verify`。

## 5. 守る名前と形

### 12 本で同じにした決まり

- 設定は、閉じたまま main に入れる。開けるのは本人。
- migration は、足すだけ。番号は設計書で決めない。PR を出す時の、main の次の番号を付ける。`drizzle/` と `drizzle-main/` の両方に、同じ中身で置く。
- 型 `KeptLine`（依頼の何文目かと、その文の原文）と関数 `phoneSentences` は、`lib/eve-phone.ts` に 1 つだけ置く。先に入る PR が足し、後の PR は足さずに使う（無ければ、その PR で足す）。
- [質問の表](../../docs/noah/legal-questions.md)に足す問いは、番号を決めない。足す時の、最後の次の番号を付ける。
- 新しいページは作らない。今ある画面の、使う場所に足す。
- 試験の番号の記号は、設計書ごとに 1 字（この票は S）。作る順は「順 1、順 2…」と呼ぶ。試験は、全部、作る順のどれかに入っている。
- 画面の文は、その画面が今使っている辞書に置く。この票は、`lib/noah-i18n-eve-table.ts`（設計書の 3.2）。

この票に migration は無い。新しい D1 の表は作らない。

### 型（2.1 と 2.4）

置き場所は `lib/eve-saved-steps.ts`。**答え・合格・許可・受領・送る同意・費用の承認を書く欄が無い。** 下の型は、設計書の写しである。1 字も変えない。

```ts
type SavedSteps = {
  schema: 'eve-saved-steps/1'
  id: string
  name: string                    // 本人の言葉から作る名前。40 字まで
  version: number                 // 条件・計算・出す形・確かめ方が変わるたびに 1 進む
  from: { jobId: string; at: number; requestSha256: string }   // どの仕事から生まれたか
  input: {
    kind: 'inline-table' | 'csv' | 'json-rows' | 'text-lines'
    columns: SavedColumn[]        // 列の名前と種類、同じ物として使う別名（2.4）
    fingerprint: string           // 列の名前と型から作る照合値。行の中身は入れない
  }
  rule: Omit<RecomputeRule, 'source'>   // 検算の条件の型（条件・計算・並べ方・出す形）。元の資料の欄は持たない
  keep: { constraints: KeptLine[]; prohibitions: KeptLine[] }   // 条件と禁止を、原文のまま
  ownerPart: string[]             // 本人が自分でやる部分（あれば）
  changes: { at: number; by: 'owner'; jobId: string; column: string; value: string; sentence: string; removedAt: number | null }[]   // 変えた記録（4.3）
  state: 'active' | 'paused' | 'retired'   // 使う・止めている・やめた
  scope: 'device' | 'account'     // いつも device（11.1 の 3-1）
  uses: SavedUses                 // 使った回数と、前回の仕事の番号（2.4）
}

type KeptLine = { line: number; text: string }   // 指示の文の何文目か（1 から）と、その文の原文。1 字も変えない
```

```ts
// 2.1 の型に足す欄
type SavedColumn = {
  name: string                              // 手順が使う名前（初めの表の名前）
  as: 'text' | 'number' | 'date'            // 検算の columnType が決めた種類
  alias?: string[]                          // 同じ物として使う、別の列の名前
  values?: { from: string; to: string }[]   // 同じ物として使う、別の値（from が新しい表の値、to が手順の値）
}
type SavedUses = {
  count: number                 // 使った回数
  passedInRow: number           // 続けて検算に通った回数
  changedInRow: number          // 続けて「今回は条件を変える」を押した回数
  lastAt: number | null
  lastJobId: string | null      // 前回の仕事の番号
  once: { sentence: string; inRow: number; askAfter: number | null } | null   // 続けて「今回だけ」に足した同じ文。askAfter は、次に聞いてよい時刻
}
type RetiredSteps = { schema: 'eve-saved-steps/1'; id: string; state: 'retired'; at: number }   // 消した後に残る物は、これだけ
type StepsFile = { schema: 'eve-steps-file/1'; exportedAt: number; steps: SavedSteps[] }        // 書き出しのファイル
```

### 保存の形（2.5）

| DB `eve-saved-steps-v1`（版 1） | 鍵 | 中身 |
| --- | --- | --- |
| store `steps` | `[owner, id]` | `{ owner, id, value: SavedSteps \| RetiredSteps }` |
| store `prefs` | `[owner, id]` | `{ owner, id, value: EvePref }`（7 章） |
| store `marks` | `[owner, name]` | `{ owner, name, at }`。最初の 1 回だけ出す文の印（`learned`・`agent-offer:<手順の番号>`） |

`owner` は、本人の印（相談の記録の `chat.owner`）の照合値（`hash(encode(owner))`）。会話の番号は入れない。3 つの store の全部に、`owner` の索引 `byOwner` を付ける。

| 関数 | 返す物と、決まり |
| --- | --- |
| `listSteps(owner)` | その本人の、消していない手順。形が合わない物は飛ばし、数を返す（画面は「読めない手順が 1 つあります」） |
| `saveSteps(owner, steps, expectedVersion)` | 今ある版が `expectedVersion` と違えば `steps_changed`。何も書かない。新しく覚える時の `expectedVersion` は `null` |
| `touchSteps(owner, id, { uses, state }, jobId)` | `uses` と、`state`（`active` か `paused`）だけを書く。版は進めない。同じ `jobId` では 1 回だけ（2 つの画面で数えすぎない） |
| `retireSteps(owner, id)` | `RetiredSteps` に置き替える |
| `readMark` / `writeMark` | 印 |

### 関数（4.5。`lib/eve-saved-steps.ts`）

| 関数 | 返す物 | 呼ぶ所 |
| --- | --- | --- |
| `buildSteps({ id, jobId, at, rule, table })` | `SavedSteps`（`active`。版 1） | ［これでよい。次も同じやり方で］を押した時（`EveTableWork`） |
| `parseSavedSteps(value)` | `SavedSteps` か `null` | 保存から読む時、ファイルを読む時 |
| `matchSteps(steps, table)` | 下の `StepsMatch` | 表を置いた時 |
| `pickSteps(list, tables: readonly SourceTable[], text)` | `{ kind: 'run', steps } \| { kind: 'ask', steps, match } \| { kind: 'choose', list } \| { kind: 'paused', steps } \| { kind: 'need-table', steps } \| { kind: 'not-found' } \| { kind: 'none' }` | `prepareTable` の前 |
| `viewThrough(steps, table)` | 別名を当てた `SourceTable`（列の名前と値を、手順の言葉に読み替えた写し） | 計算の直前 |
| `stepsRule(steps, table)` | `RecomputeRule`（手順の `rule` に、`viewThrough` の後の表から作った `SourceRef` を足した物）。検算にも、同じ表を渡し、`approved: true` を付ける | 計算の直前 |
| `withSentence(steps, sentence, table)` / `withoutSentence(...)` | `{ ok: true; rule } \| { ok: false; reason }` | 条件を変える時 |
| `keepSentence(steps, sentence, jobId, at)` / `dropSentence(...)` | 版を 1 進めた `SavedSteps` | ［次からもこの条件にする］［足した文を消す］ |
| `compareRuns(before, after)` | `{ from, before, after }[]`（計算ごとの数）と、行の増減 | 前回との違い |
| `afterRun(steps, { jobId, at, passed, changed, sentence })` | 新しい `uses` と `state` | 計算の後 |
| `offerSentence(uses, now)` | 1 文で差し出す文か `null`。`once.inRow` が `EVE_STEPS_OFFER_AFTER` 以上で、`askAfter` が `null` か `now` 以下の時だけ返す | 計算の後 |
| `declineOffer(uses, now)` | 新しい `uses`。`inRow` を 0、`askAfter` を `now` ＋ `EVE_STEPS_SNOOZE_DAYS` 日にする | ［いいえ］を押した時 |

```ts
type StepsMatch =
  | { kind: 'same'; unused: string[] }                                                  // 一致。unused は、使っていない新しい列
  | { kind: 'changed'; what: 'column'; column: string; choices: string[] }              // 列が無い。choices は、置き換えの候補
  | { kind: 'changed'; what: 'type'; column: string; before: string; after: string }    // 種類が変わった
  | { kind: 'changed'; what: 'value'; column: string; value: string; choices: string[] } // 値が無く、よく似た値がある
  | { kind: 'other' }                                                                   // 対象外
```

### 好みの型（7.1）

```ts
type EvePref = {
  id: string
  text: string                       // 本人の言葉のまま。120 字まで
  kind: 'default' | 'ban'            // 既定・禁止（「〜しないで」）
  workKind: 'table' | 'text' | 'all' // どの種類の仕事に効くか
  at: number                         // 言った日
  from: 'said' | 'agreed'            // 本人が言った／Eve の 1 文に「はい」と答えた
}
```

### 理由の符号（4.6）

検算の符号（[検算](../../docs/services/jev-recompute-20270101.md)の 5.4）は、そのまま使う。ここで足すのは、次だけである。

| 符号 | 意味 | 本人に見せる文 | 次の一手 |
| --- | --- | --- | --- |
| `steps_changed_shape` | 表の形が変わった | 表の形が、きのうと違います（3 章） | ［同じ物として使う］［いいえ。Eve に頼む］ |
| `steps_many` | 合う手順が 2 つ以上 | この表に合うやり方が 2 つあります。どれで出しますか？ | 名前を押す |
| `steps_paused` | 止めている手順が合う | 前に止めたやり方があります。使いますか？ | ［使う］［使わない］。［使う］で `active` に戻る |
| `steps_not_found` | 「もう一度」と言われたが、手順が無い | 前のやり方が、この端末に見つかりません。何を出すかを書いてください。 | 依頼の欄へ |
| `steps_need_table` | 「もう一度」と言われ、手順はあるが、表が無い | 営業の未処理の合計ですね。今日の表を置いてください。 | ［表のファイルを置く（CSV・JSON・文）］。置いたら、すぐ計算する |
| `steps_changed` | 別の画面で、手順が先に変わった | 覚えた手順が、別の画面で変わりました。今の手順で出し直します。 | 読み直して、1 回だけやり直す |
| `steps_full` | 50 個ある | 覚えた手順がいっぱいです。使っていない物を消してください。 | 一覧を開く |
| `steps_bad_file` | 読めないファイル | このファイルは、手順として読めません。 | 選び直す |
| `steps_not_saved` | 端末に書けない | この端末に覚えられませんでした。 | 成果はそのまま使える |

### 画面の文のキー（3.2）

[検算](../../docs/services/jev-recompute-20270101.md)の 8.2 と同じファイル `lib/noah-i18n-eve-table.ts` に足す。キーは日本語の文そのもの。ほかの 5 つの言葉は、同じキーで足す。「確かめました…」「モデルは使っていません。」「これでよい。次も同じやり方で」「これでよい」「今回だけ」「違う所がある」は、検算の側のキーをそのまま使う。足す文の型は、辞書で訳しても、指示の文に入れるのは、いつも日本語の型である。

| 使う所 | キー（日本語の文） |
| --- | --- |
| 覚えた | `このやり方を覚えました。次に同じ形の表を置いたら、頼まなくても出します。`／`覚えました` |
| 次の日 | `{name}（きのうと同じやり方）`／`{name}（前回と同じやり方）`／`きのうは {summary}。{changes}`／`前回（{date}）は {summary}。{changes}`／`{label}が {before} → {after} に変わりました。`／`前回と同じです。`／`新しい列「{column}」は使っていません。`／`今回は条件を変える` |
| 条件 | `入れる{column}:`／`足す文:「{sentence}」`／`{column}が{value}の行も入れる。`／`{column}が{value}の行は入れない。`／`{column}が {value} 以上の行だけを入れる。`（`以下`・`より大きい`・`より小さい`も 1 つずつ）／`{column}の高い順に並べる。`（`低い`・`新しい`・`古い`も 1 つずつ）／`{summary}になりました。`／`今回から入る行: {rows}`／`今回から外れる行: {rows}`／`今回だけに使いました。`／`次からもこの条件にする`／`足した文を消す`／`前回も{value}を入れました。次からは最初から入れますか？`／`はい。次から入れる`／`いいえ` |
| 形の違い | `表の形が、きのうと違います`／`表の形が、前回と違います`／`「{before}」の列が無く、「{after}」の列が増えています。同じ物として使いますか？`／`「{column}」に「{before}」が無く、「{after}」があります。同じ物として使いますか？`／`「{column}」が、{before}から{after}に変わっています。`／`同じ物として使う`／`「{value}」として使う`／`いいえ。Eve に頼む` |
| 選ぶ | `この表に合うやり方が {count} つあります。どれで出しますか？`／`前に止めたやり方があります。使いますか？`／`使う`／`使わない`／`{name}ですね。今日の表を置いてください。`／`前のやり方が、この端末に見つかりません。何を出すかを書いてください。`／`覚えた手順が、別の画面で変わりました。今の手順で出し直します。` |
| 一覧 | `覚えた手順`／`使った回数 {count}`／`最後に使った日 {date}`／`止める`／`もう一度使う`／`消す`／`書き出す`／`手順のファイルを読み込む`／`この手順を消しますか？ 消すと、戻せません。`／`覚えた手順は、まだありません。`／`覚えた手順がいっぱいです。使っていない物を消してください。`／`読めない手順が {count} つあります。`／`この端末に覚えられませんでした。`／`このファイルは、手順として読めません。` |
| Agent にする | `このやり方は、続けて 3 回合いました。決めた日に動く Agent にできます。`／`Agent の設計を見る`／`今はしない` |
| 好み | `これからの決まりとして覚えました:「{text}」`／`取り消す`／`これからの決まり` |

### 設定（13 章）

| 設定 | 既定 | 開け方 | 開けた時に変わる事 |
| --- | --- | --- | --- |
| `EVE_SAVED_STEPS` | 空（閉） | `on`・`operator`・`owner-v1:…`（[検算](../../docs/services/jev-recompute-20270101.md)の 15 章と同じ）。**`EVE_RECOMPUTE` が開いている人だけに効く。** 開けるのは本人 | ［これでよい。次も同じやり方で］［今回だけ］、表を置いただけの計算、一覧、好みの決まり、Agent の案内 |

読む所は `lib/eve-table-server.ts` の `eveTableOpenFor`。画面へは `EveTableOpenProvider` が渡す。

### 数字（14 章。全部、候補）

| 名前（定数） | 数 | 置く所 |
| --- | ---: | --- |
| `EVE_STEPS_MAX`（手順の数） | 50 | `lib/eve-saved-steps.ts` |
| `EVE_STEPS_NAME_CHARS` | 40 | 同上 |
| `EVE_STEPS_TEXT_CHARS`（指示の文の長さ） | 3,000 | 同上 |
| `EVE_STEPS_COLUMN_SHARE` | 0.5 | 同上 |
| `EVE_STEPS_VALUES`（1 つの列で押せる値） | 12 | `components/eve-table-work.tsx` |
| `EVE_STEPS_PAUSE_AFTER`（続けて条件を変えた回数） | 3 | `lib/eve-saved-steps.ts` |
| `EVE_STEPS_OFFER_AFTER` / `EVE_STEPS_SNOOZE_DAYS`（差し出し） | 2 回 / 30 日 | 同上 |
| 「型」と数える回数 | 3 | 今ある `EVE_CASE_PATTERN_PASSES`（`lib/eve-case.ts`）を使う。新しい数を作らない |
| `EVE_PREF_CHARS` / `EVE_PREF_MAX` | 120 / 10 | `lib/eve-saved-steps.ts` |
| `EVE_STEPS_FILE_BYTES` | 1 MiB | `lib/eve-saved-steps-store.ts` |

## 6. 決めた事

設計書の 11.1 の表の番号と同じである。2027-01-02、本人の一任で、Claude が決めた。本人は、いつでも変えられる。

- 3-1: 手順は、アカウントに保存しない。端末の中と、書き出しのファイルだけ（`scope` は、いつも `device`）。
- 3-2: 「このやり方を覚えました」の 1 行は、この端末で最初の 1 回だけ出す。
- 3-3: 何も言わずに表を置いた時は、すぐ計算してよい。端末の中で読むだけ。
- 3-4: 手順は、本人の全部の会話で使う。
- 3-5: 通信が切れた状態で開き直した画面では、手順を読まない。ファイルを選んだ時だけ使える。
- 3-6: 2 字どうしの 1 字違いは、似た値にしない。
- 3-7: 値が変わった時（「営業」→「営業部」）は、条件の文を変えず、読み替え（`values`）を足す。
- 3-8: 手順から Agent にするのは、設計の文を入力欄に入れる所まで。送るのは本人。
- 3-9: 好みの決まりを、クラウドの相談には足さない。
- 3-10: 「もう一度」と言われて表がまだ無い時は、手順の名前を言い、表を置いてもらう。送らない。
- 3-11: 別の会話の、前回の仕事を読んでよい。同じ端末の、同じ本人の、表の仕事だけ。

本人にしかできない事は、この票には無い。設定を開ける事だけが、本人の番である。

## 7. やらない事

- 前回の答え・合格・許可・受領を、次に持ち越さない。
- 「保存しますか？」と聞かない。
- 資料の行の中身を、手順に入れない（本人が指示の文に書いた語は、条件として入る）。
- 新しい D1 の表を作らない。
- 文章の仕事の手順は、今回は保存しない。
- Agent の中で、モデルを呼ばずに手順を動かす仕組みは、今回は作らない。
- 手順だけを根拠に、外へ送る・買う・公開する・予定を作る事をしない。
- 今ある試験を変えない。消さない。

## 8. 終わりの条件

- 試験 S1〜S39 の全部が、期待どおりになる（場面と期待の値は、設計書の 10 章の表）。
- 試験のファイルの分け方は、次の表のとおり。1 つの試験は、1 つのファイルと、1 つの順にだけ入る。

| ファイル（全部、新しく作る） | 試験 | 作る順 |
| --- | --- | ---: |
| `tests/eve-saved-steps.test.mjs`（ふつうの関数） | S1〜S12・S14・S18〜S23・S25〜S27・S30・S32 | 1 |
| `tests/eve-saved-steps-store.test.mjs`（保存） | S13・S24・S31・S36・S38 | 2 |
| `tests/eve-saved-steps-ui.test.mjs`（画面） | S15・S17・S28・S34・S35・S39 | 3 |
| `tests/eve-request-keep.test.mjs`（6 つの形） | S16 | 4 |
| `tests/eve-saved-steps.test.mjs` | S33 | 5 |
| `tests/eve-saved-steps-ui.test.mjs` | S29 | 5 |
| `tests/eve-saved-steps-ui.test.mjs` | S37 | 6 |

- 今ある継続と検収の試験（3 章の命令）と、今ある試験の全部が、変えずに通る。
- `npm run verify`・`npm run typecheck`・`npm run noah:design:check`・`npm run lint:product` が通る。
- 390 px と 1280 px で、3 章の見本が出る。押す所は 44 px 以上。
- 設定 `EVE_SAVED_STEPS` が閉じている。閉の時は、DB `eve-saved-steps-v1` を開いた数が 0 で、押す所は［これでよい］と［違う所がある］だけ（S28）。
- 冒頭の「Jevの合格条件」の 0 が、全部守られている: 前回の答え・合格・許可・受領を、今回の根拠に使った数 0。入力の形が変わったのに、黙って前の手順を当てた数 0。検算できる型の再実行で、モデルを呼んだ数 0。本人が消した手順を使った数 0。手順の中に、資料の行の中身を保存した数 0。形を変える時に、禁止と条件の行が減った数 0。外へ送る操作を、保存した手順だけを根拠に実行した数 0。
- この票の終わりは、コードが main にある、まで。本番で本人が見た時に「できた」と言う。

## 9. 記録

- `CHANGELOG.md` の先頭に、`## YYYY-MM-DD` の下へ 1 行。
- `codex/tasks/00-index.md` の 473 の行に、✅ と PR の番号。
- `docs/products/eve.md` の「新しい記録」の節の先頭に、日付付きで 1 行。
- 実装で中身が変わった時は、[04 の書式の 1 枚](../../docs/services/eve-saved-steps.md)も、同じ PR で直す。
- 決定が動いた時は、`docs/structure/07-decisions-from-minutes.md` に 1 行を足し、`node scripts/spec-timeline.mjs add` で点を足して `npm run timeline:sync`。
- 画面や流れを変える PR は、本文に「本人の手間の前と後」を書く（[理念の物差し](../../docs/services/eve-effort-ledger-20270101.md)の 2.7）。時間はまだ測っていないので、順 3 で、390 px の画面で測り、PR に書く。
- 証拠のない「完了」「公開」は書かない。「できた」「使える」は、証拠の段の名前で書く。
