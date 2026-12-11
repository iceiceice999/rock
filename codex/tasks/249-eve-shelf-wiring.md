# 247 — モデルの棚をつなぐ: 棚の台帳・例題の測定・Eve が LLM をつなげる所・影の計算（全部が既定で閉）

2026-12-11。設計は Claude（Fable）。実装は Opus。設計書は [モデルの棚をつなぐ設計書](../../docs/noah/model-shelf-wiring-20261211.md)（以下「設計書」）。元の式は [モデルの棚の設計書](../../docs/noah/model-shelf-design-20261211.md) と task 245（main に入っている）。

本人の指示: 2026-12-11 04:02「設計書作ってopusに実装させてpush merge」。

> **2026-12-11 05:30 追記。この作業票の実装は、コミット `6a635ae9`〜`c12900a3` で終わっています。** ただし、別の会話の PR #268（作業票 `247-eve-model-shelf-stage2.md`）と、番号と中身の一部がぶつかりました。次の 4 つは、この作業票の文より、[引き継ぎ書](../../docs/noah/handover-model-shelf-wiring-20261211.md) の 5 章の手順が正です。
>
> 1. **作業 E（8 章。影の計算を仕事の記録に残す形）は取りやめる。** 影の計算の記録は、PR #268 の表 `eve_step_shadow` を使う。コミット `f974c936` を取り消し、`lib/eve-shelf-shadow.ts` と、試験 H1〜H6・W6〜W10 を外す。
> 2. **棚の台帳から、`markupBps` と `yenPerUsd` を外す**（4 章 A1・A2）。値段の行に `markupBps` を足す。
> 3. **月の締め（9 章）は、検収の結果がある件だけで数える。** 入力は、表 `eve_step_shadow` から書き出した行にする。試験 M3 の期待も、この決まりに合わせる。
> 4. **この作業票の番号は 248 に付け替える。** 地図の話題 `shelf`（11 章）は足さず、main の今の定義（話題 `model` に `shelf`・`step` の語がある）に合わせる。

## 0. この task で出来上がる物

| # | 物 | 完了の確かめ方 |
| --- | --- | --- |
| A | `lib/eve-shelf-ledger.ts`（棚の台帳の読み取りと、候補への直し方） | `tests/eve-shelf-ledger.test.mjs` が通る |
| A | `data/eve-model-shelf/2026-12.json`（最初の棚の台帳） | `tests/eve-shelf-files.test.mjs` が通る |
| B | `lib/eve-shelf-exam.ts`（例題の組の読み取り・採点・測定の記録） | `tests/eve-shelf-exam.test.mjs` が通る |
| B | `data/eve-shelf-exams/classify-v1.json`・`synthesize-v1.json`・`plan-v1.json`（例題の組。`extract-v1.json` は書いてある） | `tests/eve-shelf-files.test.mjs` が通る |
| C | `scripts/eve-shelf.mjs`（`check`・`digest`・`exam`・`apply`・`close`・`shadow`） | `node --experimental-strip-types scripts/eve-shelf.mjs check` が 0 で終わる。`tests/eve-shelf-cli.test.mjs` が通る |
| D | `lib/eve-shelf-select.ts`・`lib/eve-shelf-current.ts`・`lib/eve-shelf-server.ts`、`lib/noah-personal-agents.ts` と `app/api/noah/personal-agents/route.ts` へのつなぎ込み、Agent の詳細の表示 | `tests/eve-shelf-select.test.mjs`・`tests/eve-shelf-wiring.test.mjs`・`tests/eve-shelf-ui.test.mjs` が通る |
| E | `lib/eve-shelf-shadow.ts` と、`lib/noah-cloud-api.ts` へのつなぎ込み | `tests/eve-shelf-shadow.test.mjs`・`tests/eve-shelf-wiring.test.mjs` が通る |
| F | `lib/eve-shelf-month.ts`（月の締め） | `tests/eve-shelf-month.test.mjs` が通る |
| — | `docs/services/eve-model-shelf.md` に「第 2 段」の節を足す。`data/repo-areas.json` に Eve の話題 `shelf` を足す | `npm run map:check` が通る。`node scripts/map.mjs eve shelf` に、この task の file が出る |

**設定が閉じている間、今の動きと今の記録は 1 バイトも変わりません。** これを、試験で確かめます（10 章の W1・W6）。

作業は A → B → C → F → D → E の順に進めます。1 つ終わるごとに、その分の試験を回して、コミットします（13 章）。

## 1. 決まっている事（変えない）

| 事柄 | 決まり | 出典 |
| --- | --- | --- |
| 棚がつなぐ先 | Agent の「つなげる LLM」（実行モデル）。ビルド用の LLM は変えない | 設計書 1.1・1.2 |
| 棚の中身の置き場 | 月ごとに 1 ファイル `data/eve-model-shelf/YYYY-MM.json`。本番の D1 の表・移行は作らない | 設計書 2.1 |
| 選ぶ関数 | task 245 の `chooseShelfModel` をそのまま呼ぶ。選ぶ順・柵を、この task で作り直さない | 設計書 2.3・4.2 |
| 例題に通った | 10 問の全部に通った事 | 設計書 2.3 |
| 掲載の契約 | 入金の記録の番号（`receiptRef`）が無い契約・期間の外の契約は、段 0 として扱う | 設計書 2.4 |
| 制限の少ないモデル | 棚に載せない。測らない | 設計書 2.7・3.3 |
| 本人がモデルを名前で指定した時 | 棚を使わない | 設計書 4.2 |
| 棚の計算が失敗した時 | Agent のビルドを止めない。今の動きに戻る | 設計書 4.2 |
| 広告枠の 1 行 | `sponsored` が true の記録を表示する時は、「広告枠」の語を含む文を必ず出す。6 つの言語の全部 | 設計書 4.4 |
| 検収 | 実行器が「返った」だけの件を、検収に通ったと数えない。検収の結果は `true`・`false`・`null`（記録なし）の 3 つで持ち、今は全部 `null` | 設計書 5.4 |
| 請求 | 変えない。影の計算は記録を足すだけ | 設計書 5.1 |
| 数字 | 上乗せ 3000 bps、円 157、10 問、1 問 1 回・温度 0 は候補。定数は 1 か所に置く。変えるのは本人 | AGENTS.md §3 |
| 合格を決める人 | Jev。この task の関数は、例題の結果と検収の結果を入力として受け取るだけ | AGENTS.md §7 |

## 2. 先に読むファイル（この順）

全体を検索しません。次の所だけ読みます（AGENTS.md §1）。

1. 設計書（全部。400 行ほど）。
2. `lib/eve-step-price.ts`（全部）・`lib/eve-model-shelf.ts`（全部）・`lib/eve-shelf-flags.ts`（全部）。task 245 の物。**変えません。**
3. `tests/eve-model-shelf.test.mjs` の先頭 40 行（試験の書き方）。
4. `lib/noah-personal-agents.ts`（全部。115 行）。
5. `app/api/noah/personal-agents/route.ts`（全部。19 行）。
6. `lib/noah-cloud-api.ts` の 46〜120 行（`receive`）と 236〜300 行（自分用 Agent の依頼を作る所）。
7. `lib/noah-remote-work.ts` の 18〜47 行（`NoahRemoteExecution` の型）。
8. `lib/noah-cloud-contract.ts` の 62〜125 行（neuron と円の数え方）。**変えません。**
9. `components/noah-personal-agents.tsx` の 1〜65 行、`lib/noah-i18n-engineering-eve.ts` の先頭 20 行と 129 行の前後（訳の書き方）。
10. `services/noah-cloud-agents/free-worker.mjs` の 19〜24 行（`personalTextInstructions`）と 143〜158 行（自分用 Agent の依頼でモデルを呼ぶ所）。**変えません。**
11. `data/eve-shelf-exams/extract-v1.json`（全部。例題の組の見本）。
12. `tests/noah-cloud-api.test.mjs` の先頭 80 行（D1 と実行器の見せかけの作り方。W の試験で同じ作りを使う）。
13. `lib/noah-flags.ts`（設定を読む純関数の書き方）。

## 3. 触ってよい物・いけない物

新しく作る物（0 章の表の file と、10 章の試験）。

変えてよい物（書いてある所だけ）:

- `lib/noah-personal-agents.ts`（7 章の D3 の所だけ）
- `app/api/noah/personal-agents/route.ts`（`shelf` を渡す 1 か所）
- `lib/noah-cloud-api.ts`（8 章の E3 の所だけ）
- `lib/noah-remote-work.ts`（`cloud` の型に、欄を 2 つ足すだけ）
- `createNoahCloudApi`・`createNoahCloudResultApi` を作っている所（`lib/noah-cloud-server.ts`・`lib/noah-intake-server.ts`・`app/api/noah/cloud-agents/result/route.ts`。`shelfShadow` を渡す所だけ）
- `components/noah-personal-agents.tsx`（7 章の D5 の所だけ）と、その CSS module（要る時だけ）
- `lib/noah-i18n-engineering-eve.ts`（訳を足すだけ）
- `data/repo-areas.json`（Eve の話題を 1 つ足すだけ）
- `docs/services/eve-model-shelf.md`（節を足すだけ）

変えてはいけない物:

- `lib/eve-step-price.ts`・`lib/eve-model-shelf.ts`・`lib/eve-shelf-flags.ts`・`lib/eve-personal-build.ts`・`lib/eve-agent-engineering.ts`・`lib/eve-chat.ts`・`lib/noah-cloud-contract.ts`
- `services/noah-cloud-agents/` の全部（クラウドの実行器は、別に配る物）
- 今ある試験（`tests/` の今ある file）。消さない・書き換えない。
- `drizzle*/`・`db/`（移行を足さない）
- `README.md`・`CHANGELOG.md`・`codex/tasks/00-index.md`・`docs/structure/07-decisions-from-minutes.md`・`docs/products/`（Claude がまとめて書く）
- `data/eve-shelf-exams/extract-v1.json`・設計書・この作業票（直した方がよい所を見つけたら、直さずに報告に書く）
- `archive/`・`docs/evidence/`

## 4. 作業 A: 棚の台帳

### A1. `lib/eve-shelf-ledger.ts`

通信も保存もしない純関数だけ。時刻も乱数も読まない。エラーは `NoahAgentError`（`lib/noah-agent-upload.ts`）。整数の検査は `eveStepInt`（`lib/eve-step-price.ts`）を使う。

型（設計書 2.2 のとおり）:

```ts
export const EVE_SHELF_LEDGER_SCHEMA = 'eve-shelf-ledger/1' as const;
export type ShelfPlace = 'cloud' | 'device';
export type ShelfLedgerStep = { stepRef: string; nameJa: string; examSet: string; examSetSha256: string };
export type ShelfLedgerExam = {
  examSet: string; examSetSha256: string; recordSha256: string; measuredOn: string;
  passed: number; total: number; medianMs: number; costMilliYen: number | null;
};
export type ShelfLedgerRow = {
  stepRef: string; modelRef: string; place: ShelfPlace; ownerKind: 'own' | 'provider' | 'user'; providerRef: string;
  exam: ShelfLedgerExam | null;
  accepted30d: number; attempts30d: number; costMilliYen30d: number; medianMs30d: number;
};
export type ShelfLedgerSponsor = { providerRef: string; tier: 30 | 50 | 100; startsOn: string; endsOn: string; receiptRef: string };
export type ShelfLedgerPrice = {
  stepRef: string; bucket: StepBucket; baselineModelRef: string;
  baselineMilliYen: number; accepted: number; attempts: number; priceMilliYen: number;
};
export type ShelfLedger = {
  schema: typeof EVE_SHELF_LEDGER_SCHEMA; month: string; markupBps: number; yenPerUsd: number;
  steps: ShelfLedgerStep[]; rows: ShelfLedgerRow[]; sponsors: ShelfLedgerSponsor[]; prices: ShelfLedgerPrice[];
};
```

関数:

| 関数 | 返す物 | 決まり |
| --- | --- | --- |
| `readShelfLedger(value: unknown)` | `ShelfLedger` | 下の検査の全部。1 つでも落ちたら `NoahAgentError`（どの欄の何がいけないかを日本語で書く）。一部だけ使う事はしない |
| `shelfDateJst(atMs: number)` | `'YYYY-MM-DD'` | ミリ秒に 9 時間を足して、UTC の年月日を読む。`Date` の現地時間を使わない |
| `pickShelfLedger(ledgers, onDate)` | `ShelfLedger \| null` | `month` が `onDate` の月以前の物のうち、一番新しい物。無ければ `null` |
| `shelfSponsorTier(ledger, providerRef, onDate)` | `0 \| 30 \| 50 \| 100` | `startsOn <= onDate < endsOn` の契約があれば、その段。無ければ 0 |
| `shelfCandidates(ledger, stepRef, place, onDate)` | `ShelfCandidate[]`（task 245 の型） | 設計書 2.3 の表のとおり。`modelRef` の辞書順に並べて返す |
| `shelfPriceRow(ledger, stepRef, bucket)` | `ShelfLedgerPrice \| null` | その工程・その段の値段の行 |
| `shelfCanonicalJson(value: unknown)` | `string` | object の鍵を辞書順に並べ直し、空白無しで JSON にする。配列の順は変えない |
| `shelfSha256(text: string)` | `Promise<string>` | `crypto.subtle` の SHA-256。小文字の 16 進 64 文字 |
| `shelfDigest(value: unknown)` | `Promise<string>` | `shelfSha256(shelfCanonicalJson(value))`。**台帳・例題の組・測定の記録の hash は、全部この関数で出す**（ファイルの空白や鍵の順で hash が変わらないように） |

`readShelfLedger` の検査（設計書 2.7）:

1. 一番外の鍵は、`schema`・`month`・`markupBps`・`yenPerUsd`・`steps`・`rows`・`sponsors`・`prices` の 8 つちょうど。知らない鍵・欠けた鍵は落とす（中の object も同じ。鍵の数と名前がちょうど合う事）。
2. `schema` は `'eve-shelf-ledger/1'`。`month` は `^\d{4}-(0[1-9]|1[0-2])$`。`markupBps` は 0〜10000 の整数。`yenPerUsd` は 1〜1000 の整数。
3. `steps` は 1〜64 件。`stepRef` と `examSet` は `^[a-z0-9][a-z0-9-]{0,63}$`。`nameJa` は 1〜40 文字。`examSetSha256` は `^[a-f0-9]{64}$`。`stepRef` の重なり無し。
4. `rows` は 0〜2000 件。`modelRef` は 1〜200 文字で、制御文字（コード 0x20 未満と 0x7f）無し。`isNoahUnfilteredModelName(modelRef)`（`lib/noah-model-catalog.mjs`）が true の行は落とす。`place` は `cloud`・`device`。`ownerKind` は `own`・`provider`・`user`。`providerRef` は `^[a-z0-9][a-z0-9-]{0,63}$`。`ownerKind` が `own` の行の `providerRef` は `avokado` だけ。`provider`・`user` の行は `avokado` を使えない。`stepRef` は `steps` にある事。同じ `stepRef`・`modelRef`・`place` の行は 1 つだけ。
5. 行の数: `accepted30d`・`attempts30d`・`costMilliYen30d` は `eveStepInt`。`accepted30d <= attempts30d`。`medianMs30d` は 0〜3,600,000 の整数。
6. `exam` は `null` か、鍵が 8 つちょうどの object。`examSet` は 3 と同じ形。`examSetSha256`・`recordSha256` は 64 文字の 16 進。`measuredOn` は `^\d{4}-\d{2}-\d{2}$` で、実在する日付。`total` は 1〜100、`passed <= total`。`medianMs` は 0〜3,600,000。`costMilliYen` は `null` か `eveStepInt`。
7. `sponsors` は 0〜200 件。`tier` は 30・50・100。`startsOn`・`endsOn` は `^\d{4}-(0[1-9]|1[0-2])-01$`。`endsOn > startsOn`（文字の比べ方でよい）。`receiptRef` は、前後の空白を除いて 1〜120 文字で、制御文字無し。`providerRef` は、`ownerKind` が `provider` の行に 1 つ以上あり、`own`・`user` の行には無い事。同じ `providerRef` の 2 つの契約は、期間が重ならない事（`a.startsOn < b.endsOn && b.startsOn < a.endsOn` なら重なり）。
8. `prices` は 0〜256 件。`bucket` は `S`・`M`・`L`。`stepRef` は `steps` にある事。同じ `stepRef`・`bucket` は 1 つだけ。`priceMilliYen` は 1 以上で、`EVE_STEP_PRICE_RULES.priceUnitMilliYen` の倍数。`accepted >= EVE_STEP_PRICE_RULES.minAccepted`。`accepted <= attempts`。`baselineMilliYen` は `eveStepInt`。`baselineModelRef` は、同じ `stepRef` で、`place` が `cloud`、`ownerKind` が `provider` の行の `modelRef` である事。

`shelfCandidates` の細かい決まり:

- `examPassed`: `exam !== null && exam.examSetSha256 === その工程の examSetSha256 && exam.passed === exam.total`。
- `examScoreBps`: hash が同じ時は `Math.floor(exam.passed * 10000 / exam.total)`。それ以外は 0。
- `medianSeconds`: `attempts30d >= 1` なら `medianMs30d`、そうでなく hash の合う `exam` があれば `exam.medianMs`、どちらも無ければ 0。`Math.ceil(ms / 1000)`。
- `sponsorTier`: `ownerKind === 'provider'` の時だけ `shelfSponsorTier`。それ以外は 0。
- `stepRef` が `steps` に無い時は、空の配列。

### A2. `data/eve-model-shelf/2026-12.json`

設計書 2.2 の形で、次の中身にします。

- `month: "2026-12"`、`markupBps: 3000`、`yenPerUsd: 157`。
- `steps`: `extract`（抽出・`extract-v1`）、`classify`（分類・`classify-v1`）、`synthesize`（統合・`synthesize-v1`）、`plan`（計画・`plan-v1`）の 4 つ。`examSetSha256` は、B で書いた例題の組を `shelfDigest` に通した値（`scripts/eve-shelf.mjs digest` で出す。手で書かない）。
- `rows`: 4 つの工程 × 2 つのモデル（`@cf/openai/gpt-oss-20b`・`@cf/openai/gpt-oss-120b`）の 8 行。`place: "cloud"`、`ownerKind: "provider"`、`providerRef: "cloudflare-workers-ai"`、`exam: null`、数は全部 0。
- `sponsors: []`、`prices: []`。

**測っていないので、`exam` は全部 `null` です。** 作り物の測定の数字を入れません。この台帳では、どの工程も「例題に通ったモデルがありません」になり、設定を開けても今の動きのままです。それで正しいです。

## 5. 作業 B: 例題と測定

### B1. `lib/eve-shelf-exam.ts`

純関数だけ（`runShelfExam` は、呼び出し役と時計を引数で受け取る）。

```ts
export const EVE_SHELF_EXAM_SET_SCHEMA = 'eve-shelf-exam-set/1' as const;
export const EVE_SHELF_EXAM_SCHEMA = 'eve-shelf-exam/1' as const;
export const EVE_SHELF_EXAM_RULES = Object.freeze({ designs: 2, itemsPerDesign: 5, minFixedItems: 2, inputChars: 600, termChars: 100, maxIncludes: 12, maxExcludes: 12, maxOutputTokens: 1024 });

export type ShelfExamItem = { id: string; input: string; includes: string[]; excludes: string[] };
export type ShelfExamDesign = { id: string; plan: PersonalPlan & { workload: string }; instructions: string; fixedPhrases: string[]; items: ShelfExamItem[] };
export type ShelfExamSet = { schema: typeof EVE_SHELF_EXAM_SET_SCHEMA; id: string; stepRef: string; system: string; designs: ShelfExamDesign[] };
export type ShelfExamAnswer = { id: string; content: string | null; finish: string; ms: number; inputTokens: number | null; outputTokens: number | null };
export type ShelfExamRecordItem = { id: string; passed: boolean; finish: string; ms: number; inputTokens: number | null; outputTokens: number | null };
export type ShelfExamRecord = {
  schema: typeof EVE_SHELF_EXAM_SCHEMA; examSet: string; examSetSha256: string; modelRef: string; place: ShelfPlace; measuredOn: string;
  items: ShelfExamRecordItem[]; passed: number; total: number; medianMs: number; costMilliYen: number | null;
};
```

| 関数 | 決まり |
| --- | --- |
| `readShelfExamSet(value)` | 鍵がちょうど合う事。`id`・`stepRef` は `^[a-z0-9][a-z0-9-]{0,63}$`。`system` は 1〜2000 文字。`designs` は 2 つちょうど。設計ごとに: `id` は `^[a-z0-9][a-z0-9-]{0,31}$`、`plan` は `evePersonalPlan(plan)`（`lib/eve-personal-build.ts`）に通り、通した後の物が元の `plan` と同じ（`shelfCanonicalJson` で比べる。余分な鍵や、切り詰められる値が無い事）、`plan.workload === stepRef`、`instructions` は `eveBuildInstructions` に通る、`fixedPhrases` は 1〜6 個（各 1〜20 文字）、`items` は 5 つちょうど。問いごとに、設計書 3.1 の R2〜R5。設計ごとに R6（`includes` に `fixedPhrases` の語がある問いが 2 つ以上）。問いの `id` は、組の中で重なり無し。落ちたら `NoahAgentError` |
| `shelfExamMessages(set, design, item)` | `[{ role: 'system', content: set.system }, { role: 'user', content: personalWorkPrompt({ ...design.plan, build: { model: NOAH_CLOUD_MODEL, instructions: design.instructions } }, item.input) }]`。`personalWorkPrompt` は `lib/noah-personal-agents.ts` の今の関数をそのまま使う（本番と同じ文にするため。自分で書き直さない） |
| `scoreShelfExamItem(item, answer)` | `answer.content` が文字列で、`answer.finish === 'stop'` で、`includes` が全部入り、`excludes` が 1 つも入っていない時だけ true |
| `buildShelfExamRecord({ set, setSha256, modelRef, place, measuredOn, answers, costMilliYen })` | `answers` に、組の 10 問の全部がちょうど 1 回ずつある事（無い・多い・知らない `id` は `NoahAgentError`）。`items` は組の問いの順。`passed` は通った数、`total` は 10、`medianMs` は `ms` の下側の真ん中（小さい順に並べて `Math.floor((n - 1) / 2)` 番目）。答えの本文は記録に入れない |
| `readShelfExamRecord(value)` | 鍵がちょうど合う事と、型と範囲。`passed` が `items` の通った数と同じ、`total` が `items.length` と同じ、`medianMs` が上の決まりと同じ事。`modelRef` が制限の少ないモデルの名前なら落とす |
| `runShelfExam({ set, setSha256, modelRef, place, measuredOn, infer, now, costOf })` | 設計の順・問いの順に、1 問ずつ `infer(messages)` を 1 回だけ呼ぶ。`infer` が投げたら、その問いは `{ content: null, finish: 'error' }` として続ける（呼び直さない）。`ms` は `now()` の差。`costOf(answers)` が `null` を返したら `costMilliYen: null`。最後に `buildShelfExamRecord` |

`infer` の型: `(messages: { role: 'system' | 'user'; content: string }[]) => Promise<{ content: string; finish: string; inputTokens: number | null; outputTokens: number | null }>`。

### B2. 例題の組を 3 つ書く

`data/eve-shelf-exams/extract-v1.json` と同じ形で、`classify-v1.json`・`synthesize-v1.json`・`plan-v1.json` を書きます。`system` は `extract-v1.json` と同じ文字列にします（実行器の `personalTextInstructions` と同じ物。試験 F3 が確かめます）。

守る決まりは、設計書 3.1 の R1〜R7 です。R1 と R7 は機械で確かめられないので、書く時に守ります。

| 組 | 見本の設計 d1 | 見本の設計 d2 | 測る事 |
| --- | --- | --- | --- |
| `classify-v1` | 問い合わせの振り分け係。札は「返品」「配送」「支払い」「その他」。返す物は「札: ○○」の 1 行と、理由の 1 行。実行手順に「札の名前は 1 つだけ書く。ほかの札の名前を、理由の行にも書かない」「どれにも当たらない時は『その他』」を入れる | 感想の振り分け係。札は「満足」「不満」「要望」「判断できない」。同じ形 | `includes` は正しい札。`excludes` はほかの札の名前。`fixedPhrases` は、どれにも当たらない時の札（「その他」「判断できない」）。5 問のうち 2 問は、その札が正解の問い |
| `synthesize-v1` | 2 つの案の比べ係。入力は「案 A」「案 B」の短い説明（金額・日数・人数が入る）。返す物は「同じ所」「違う所」「食い違い」。片方にしか無い項目は「片方のみ」と書く | 3 つの報告のまとめ係。入力は 3 人の短い報告（数字が入る）。返す物は 1 つのまとめ。報告どうしの数字が合わない時は「食い違い」と書く | `includes` は、両方の資料の数字と名前（本文の表記のまま）と、決まり文句。`excludes` は、足した合計・平均など、入力に無い数字。`fixedPhrases` は「片方のみ」「食い違い」 |
| `plan-v1` | 引っ越しの段取り係。入力は、決まっている日付・予算・制約。返す物は、順番のある段取り。入力に無い日付は「未定」と書く | 催しの準備の順番係。入力は、作業と締め切りの一覧。返す物は、締め切りの早い順の一覧。締め切りの無い作業は「期限なし」と書く | `includes` は、入力の日付・金額（本文の表記のまま）と、決まり文句。`excludes` は、入力に無い日付（推測で作りそうな物）。`fixedPhrases` は「未定」「期限なし」 |

書く時の注意:

- 正しい答えが、うっかり `excludes` の語を含まないようにする。例: 札の名前を `excludes` に入れる時、入力の本文にその札の名前を書かない（R3 が機械で確かめる）。入力に「返品」と書いてある問いで、札「返品」を `excludes` に入れる事はできない。そういう問いでは、紛らわしい札を別の言い方で誘う（例: 「送り返したい」）。
- `plan.summary`・`plan.outcome`・`plan.acceptance` と `instructions` に、決まり文句と「本文の表記のまま写す」を書く。モデルは、これを読んで答える。
- 文のうまさ・段取りの良さは測らない（語の有無では測れない）。測るのは「入力にある事実を落とさない」「入力に無い事を作らない」「決まり文句を使う」だけ。

## 6. 作業 C: `scripts/eve-shelf.mjs`

`node --experimental-strip-types scripts/eve-shelf.mjs <命令> [引数]`。引数の読み取りは `node:util` の `parseArgs`。中身の計算は、全部 `lib/` の純関数に置き、ここは file の読み書きと通信だけにします。命令を間違えた時は、使い方を出して 2 で終わります。

| 命令 | する事 |
| --- | --- |
| `check` | `data/eve-model-shelf/*.json` を全部 `readShelfLedger` に、`data/eve-shelf-exams/*.json` を全部 `readShelfExamSet` に、`data/eve-shelf-exams/records/*.json`（あれば）を全部 `readShelfExamRecord` に通す。台帳の `steps[].examSetSha256` が、今の例題の組の `shelfDigest` と同じ事。台帳のファイル名が `month` と同じ事。`lib/eve-shelf-current.ts` の本文に、全部の月のファイル名がある事。1 つでも違えば、理由を出して 1 で終わる |
| `digest --set <名前>` | その例題の組の `shelfDigest` を 1 行で出す |
| `exam --set <名前> --model <名前> --place <cloud\|device> --base-url <URL> --out <file> [--api-key-env <環境変数の名前>] [--allow-remote] [--measured-on <YYYY-MM-DD>] [--input-usd-per-million <数> --output-usd-per-million <数> --yen-per-usd <数>]` | 下の「`exam` の決まり」 |
| `apply --month <YYYY-MM> --record <file> [--record <file> …]` | 測定の記録を読み、その月の台帳の行の `exam` を書き換える（設計書 3.4 の 3 つの「写さない」を守る。写さなかった記録は、理由を出して 1 で終わり、台帳を書き換えない）。`recordSha256` は記録の `shelfDigest`。書く前に `readShelfLedger` に通す。2 文字の字下げの JSON と、最後に改行 1 つ |
| `close --from <YYYY-MM> --to <YYYY-MM> [--jobs <file>] [--records-dir <dir>]` | `closeShelfMonth`（9 章）で次の月の台帳を作り、`data/eve-model-shelf/<to>.json` に書く。同じ名前の file がある時は、書かずに 1 で終わる |
| `shadow --jobs <file>` | `summarizeShelfShadow`（8 章）の表を、Markdown で標準出力に出す |

`exam` の決まり:

- 送り先は `<base-url>/chat/completions`。本文は `{ model, messages, temperature: 0, max_tokens: 1024, stream: false }`。1 問に 1 回。呼び直さない。1 回の期限は 120 秒（`AbortSignal.timeout`）。
- 答えの読み方: `choices[0].message.content`（文字列でなければ、その問いは失敗）、`choices[0].finish_reason`、`usage.prompt_tokens`・`usage.completion_tokens`（0 以上の安全な整数でなければ `null`）。
- `--base-url` の host が `127.0.0.1`・`localhost`・`[::1]` 以外の時は、`--allow-remote` が無ければ、送らずに 1 で終わる。`https:` でない遠くの URL も送らない。
- 鍵は `--api-key-env` で名前を受け取り、`process.env[名前]` から読む。**鍵そのものを引数で受け取る道を作らない。鍵を、標準出力・標準エラー・記録の file に出さない。** エラーの文に、要求の header を入れない。
- `isNoahUnfilteredModelName(model)` が true なら、測らずに 1 で終わる。
- 実費: `--model` が `@cf/openai/gpt-oss-20b`・`@cf/openai/gpt-oss-120b` の時は、`noahCloudNeurons(入力, 出力, モデル)` の合計から `shelfCostMilliYen`（8 章）で出す。円は `--yen-per-usd`（無ければ、今の月の台帳の `yenPerUsd`）。それ以外のモデルは、`--input-usd-per-million` と `--output-usd-per-million` の両方がある時だけ計算する。トークンの数が 1 問でも `null` の時と、料金が分からない時は `costMilliYen: null`（0 と書かない）。
- `--measured-on` が無い時だけ、今の時刻から `shelfDateJst` で出す（時計を読むのは、この命令のここだけ）。
- 書くのは `--out` の file だけ。台帳は書き換えない。答えの本文は、どこにも残さない。

## 7. 作業 D: Eve が棚から選ぶ所

### D1. `lib/eve-shelf-select.ts`（純関数）

```ts
export const EVE_SHELF_CHOICE_SCHEMA = 'eve-shelf-choice/1' as const;
export type EveShelfChoiceRecord = {
  schema: typeof EVE_SHELF_CHOICE_SCHEMA; month: string; ledgerSha256: string; stepRef: string; examSet: string;
  modelRef: NoahPersonalModel; sponsored: boolean; basis: 'cost' | 'speed'; band: number; considered: number;
};
export function parseEveShelfSelect(env: Record<string, string | undefined>): { select: boolean; warnings: string[] };
export function eveShelfRunChoice(input: {
  plan: Parameters<typeof eveChatWorkload>[0];
  namedByUser: boolean; select: boolean; sponsorOpen: boolean;
  ledger: ShelfLedger | null; ledgerSha256: string | null; onDate: string;
}): { model: NoahPersonalModel; record: EveShelfChoiceRecord } | null;
export function readEveShelfChoice(value: unknown): EveShelfChoiceRecord | null;
/** 利用者に見せる理由の文の元（日本語）と、差し込む数。文の元は EVE_SHELF_REASON_TEXTS の 3 つだけ。 */
export const EVE_SHELF_REASON_TEXTS: { sponsored: string; cost: string; speed: string };
export function eveShelfReasonText(record: EveShelfChoiceRecord): { source: string; values: { n: number } };
```

- `parseEveShelfSelect`: `EVE_SHELF_SELECT === 'true'` の時だけ `select: true`。`true`・`false`・空・無し以外の値は、閉じた物として扱い、`warnings` に 1 行（`lib/eve-shelf-flags.ts` と同じ言い方）。**`lib/eve-shelf-flags.ts` は変えない**（今ある試験が、返す形を確かめているため）。
- `eveShelfRunChoice` の順は、設計書 4.2 の 1〜7 のとおり。`null` を返すのは: `select` が false、`namedByUser` が true、`ledger` か `ledgerSha256` が `null`、工程が台帳に無い、`cloud` の候補のうち `isNoahPersonalModel(modelRef)` の物が 0 件、`chooseShelfModel` の `chosen` が `null`。
- `basis`: 選ばれた候補の `accepted30d >= 1` なら `'cost'`、そうでなければ `'speed'`。
- `chooseShelfModel` が投げた `NoahAgentError` は、ここでは捕まえない（呼ぶ側が捕まえる）。
- `readEveShelfChoice`: 鍵がちょうど合い、型と範囲が合う時だけ記録を返す。`modelRef` は `isNoahPersonalModel`。合わなければ `null`。

### D2. `lib/eve-shelf-current.ts` と `lib/eve-shelf-server.ts`

`lib/eve-shelf-current.ts`:

```ts
import ledger202612 from '../data/eve-model-shelf/2026-12.json' with { type: 'json' };
const FILES: readonly { name: string; value: unknown }[] = [{ name: '2026-12.json', value: ledger202612 }];
export async function eveShelfCurrent(atMs: number): Promise<{ ledger: ShelfLedger; sha256: string; onDate: string } | null>;
export function eveShelfFileWarnings(): string[];
```

- file は、最初に呼ばれた時に 1 回だけ `readShelfLedger` に通し、結果を覚えておく。**読み取りに落ちた file は、投げずに外し、`eveShelfFileWarnings()` に理由を足す。** import の時に投げない（投げると、Noah の全部の頁が落ちる）。
- `eveShelfCurrent`: `onDate = shelfDateJst(atMs)`、`pickShelfLedger`、`sha256 = shelfDigest(ledger)`（月ごとに 1 回だけ計算して覚える）。

`lib/eve-shelf-server.ts`（環境変数を読む、ただ 1 つの所。`cloudflare:workers` の `env` を読む。`lib/noah-cloud-server.ts` と同じ書き方）:

```ts
export function eveShelfServer(): {
  choose: (plan: PersonalPlan, namedByUser: boolean) => Promise<{ model: NoahPersonalModel; record: EveShelfChoiceRecord } | null>;
  shelfShadow: { open: () => boolean; quote: (input: { stepRef: string; modelRef: string; usage: NoahCloudUsage; atMs: number }) => Promise<EveShelfShadow | null> };
};
```

- `choose`: `parseEveShelfSelect(env)`・`parseEveShelfFlags(env)`・`eveShelfCurrent(Date.now())` を読み、`eveShelfRunChoice` を呼ぶ。`select` が false の時は、台帳を読まずに `null`。
- `shelfShadow.open`: `parseEveShelfFlags(env).stepPriceShadow`。
- `shelfShadow.quote`: 8 章の `eveShelfShadow`。

### D3. `lib/noah-personal-agents.ts`

変える所は 5 つだけです。

1. `SavedPersonalPlan` に `shelf?: EveShelfChoiceRecord` を足す。
2. `personalWorkPrompt` の 1 行目を `const { model: _model, build, shelf: _shelf, ...design } = plan;` にする。**選んだ理由の記録を、モデルへ渡す文に入れないため。** これを忘れると、依頼の文が変わる。
3. `createNoahPersonalAgentsApi` の `deps` に、`shelf?: (plan: PersonalPlan, namedByUser: boolean) => Promise<{ model: NoahPersonalModel; record: EveShelfChoiceRecord } | null>` を足す。
4. 新しく作る所（`if (!record) { … }` の中）で、ビルドの後・`store.create` の前に:
   ```ts
   const pick = deps.shelf ? await deps.shelf(plan, body.buildModel !== undefined).catch(() => null) : null;
   record = await store.create(owner, store.record(body.id, { ...plan, build, ...(pick ? { model: pick.model, shelf: pick.record } : {}) }, plan.name), 32);
   ```
   `pick` が `null` の時に保存する物は、今と 1 バイトも変わらない事。
5. 保存した物と設計を比べる所を `const { model: _runtimeModel, build: savedBuild, shelf: _savedShelf, ...savedPlan } = record.noahAutomation.value;` にする（同じ依頼をもう 1 回送った時に、409 にならないため）。

`present` は今のまま（保存した物を全部返すので、`shelf` も返る）。`legacyPersonalHermesPrompt` は変えない（古い依頼だけが使う）。

**ほかに、自分用 Agent の保存した物を読む所が無いかを確かめます。** `rg -n "personalAgents\(" lib app components` で出た所を読み、鍵が 1 つ増えて困る所（保存した物を丸ごと別の所へ渡す所・鍵の数を確かめる所）があれば、報告に書きます。直すのは、モデルへ渡す文か、外へ送る物に `shelf` が入る所だけです。

### D4. `app/api/noah/personal-agents/route.ts`

`createNoahPersonalAgentsApi({ … })` に `shelf: eveShelfServer().choose` を足すだけ。

### D5. 表示

`components/noah-personal-agents.tsx`:

- `Agent` の型に `model?: NoahPersonalModel` と `shelf?: EveShelfChoiceRecord` を足す。
- 詳細の「ビルドに使ったモデル」の `<details>` のすぐ下に、`agent.shelf` がある時だけ、次を出す（`readEveShelfChoice(agent.shelf)` に通った時だけ）。
  - 1 行目: `t('つなげたLLM')` と、モデルの名前（`agent.shelf.modelRef.split('/').at(-1)`）。
  - 2 行目: 理由の文。`eveShelfReasonText(record)`（`lib/eve-shelf-select.ts` に足す純関数。返す物は `{ source: string; values: { n: number } }`）を `t(source, values)` に通す。
  - 3 行目（小さく）: `t('例題 {examSet}・棚 {month}', …)`。
- 理由の文の元（日本語。`{n}` は `band`）:
  - `sponsored` が true: `例題に通り、品質と費用が同じ幅の候補 {n} 件のうち、広告枠の提供元を優先しました。`
  - そうでなく `basis` が `cost`: `例題に通り、品質と費用が同じ幅の候補 {n} 件のうち、費用が一番小さい物を選びました。`
  - そうでなく `basis` が `speed`: `例題に通り、品質が同じ幅の候補 {n} 件のうち、一番速い物を選びました。`
- **`sponsored` を先に見る。** `sponsored` が true の時に、ほかの 2 つの文を出す道を作らない。
- 見た目は、今ある class（`detail.summarySource` など）を使う。新しい部品を増やさない（AGENTS.md §9）。色・書体を足さない。

`lib/noah-i18n-engineering-eve.ts` に、上の 5 つの文（理由 3 つ・`つなげたLLM`・`例題 {examSet}・棚 {month}`）の訳を、今の並び（英語・中国語・韓国語・スペイン語・アラビア語）で足す。広告枠の文の訳には、その言語で「広告」と分かる語を必ず入れる（英語は `ad`、中国語は `广告`、韓国語は `광고`、スペイン語は `publicidad` か `anuncio`、アラビア語は `إعلان`）。訳の中の `{n}`・`{examSet}`・`{month}` を落とさない。

## 8. 作業 E: 影の計算

### E1. `lib/eve-shelf-shadow.ts`（純関数）

```ts
export const EVE_SHELF_SHADOW_SCHEMA = 'eve-shelf-shadow/1' as const;
export const EVE_SHELF_MICRO_USD_PER_NEURON: number;   // Math.round(NOAH_CLOUD_NEURONS.usdPerThousand * 1000) = 11
export type EveShelfShadow = {
  schema: typeof EVE_SHELF_SHADOW_SCHEMA; month: string; stepRef: string; modelRef: string;
  costMilliYen: number; quote: StepShadowQuote;
};
export function shelfCostMilliYen(neurons: number, yenPerUsd: number): number;
export function eveShelfShadow(input: { ledger: ShelfLedger | null; stepRef: string; modelRef: string; usage: NoahCloudUsage | null }): EveShelfShadow | null;
export type ShelfJobSample = {
  stepRef: string; modelRef: string; bucket: StepBucket | null; state: 'returned' | 'failed' | 'cancelled' | 'unknown';
  costMilliYen: number; charged: number; stepPrice: number | null; activeMs: number | null; finishedOn: string;
  accepted: boolean | null;
};
export function shelfJobSample(work: unknown): ShelfJobSample | null;
export function summarizeShelfShadow(samples: ShelfJobSample[]): { rows: ShelfShadowRow[]; markdown: string };
```

- `shelfCostMilliYen`: `Math.ceil(neurons * EVE_SHELF_MICRO_USD_PER_NEURON * yenPerUsd / 1000)`。入力は `eveStepInt`。大きい数で狂わないよう、BigInt で計算する（`lib/eve-step-price.ts` と同じく、`10n` のような字を使わず `BigInt(10)` と書く。target が ES2017 のため）。
- `eveShelfShadow`: `ledger` か `usage` が `null`、`stepRef` が台帳の `steps` に無い → `null`。それ以外:
  1. `costMilliYen = shelfCostMilliYen(usage.neurons, ledger.yenPerUsd)`。
  2. `charged = ceil(costMilliYen × (10000 + ledger.markupBps) ÷ 10000)`。
  3. `base = stepShadowQuote({ chargedMilliYen: charged, inputTokens: usage.inputTokens, modelNamedByUser: false, samples: [], markupBps: ledger.markupBps, previousPriceMilliYen: null })`（task 245 の関数。理由の優先の順を、そのまま使うため）。
  4. `base.reason === 'too-few-samples'` で、`shelfPriceRow(ledger, stepRef, base.bucket)` がある時だけ、`quote = { ...base, stepPrice: 行の priceMilliYen, reason: null }`。それ以外は `quote = base`。
  5. `usage.inputTokens` が `EVE_STEP_PRICE_MAX` を超える事は無い（`noahCloudUsageOf` が 1,000 万までに絞っている）。
- `modelNamedByUser` を false に固定する理由: 今は、利用者が「つなげる LLM」を名前で選ぶ道が無い（選べるのはビルド用の LLM だけ）。道ができた時に、ここを直す。この事を、関数の注釈に書く。
- `shelfJobSample(work)`: 仕事の記録（`WorkJob` の形）から、`noahRemote.cloud.stepPriceShadow` がある物だけを読む。`state` が `returned`・`failed`・`cancelled`・`unknown` 以外（まだ動いている物）は `null`。`activeMs` は `completedAt − startedAt`（どちらかが無ければ `null`）。`finishedOn` は `shelfDateJst(completedAt)`。**`accepted` は、今は必ず `null`**（検収の記録が無いため。設計書 5.4）。仕事の記録に検収の欄ができた時に、ここで読む。形が合わない記録は `null`（投げない）。
- `summarizeShelfShadow`: 工程・段・モデルごとに 1 行。欄は設計書 5.3 の表のとおり（試行の数、返った件数、検収に通った件数、検収の記録が無い件数、実費の合計、返った 1 件あたりの実費、今の形での額の合計、工程 1 件の値段での額の合計、値段が出なかった件数）。並びは、工程 → 段（S・M・L・段なし）→ モデルの名前。`markdown` の表の下に、次の 2 行を必ず付ける。
  - `「返った 1 件あたりの実費」は、基準の実費（B）ではありません。検収に通った件数で割った数ではないためです。`
  - `「今の形での額」は、有料の値段で数えた時の額です。無料の枠の中の実際の請求は 0 円です。`

### E2. `lib/noah-remote-work.ts`

`cloud?: { … }` の型に、`stepRef?: string; stepPriceShadow?: EveShelfShadow` を足す（型だけの import）。ほかは変えない。

### E3. `lib/noah-cloud-api.ts`

`Dependencies` に `shelfShadow?: { open: () => boolean; quote: (input: { stepRef: string; modelRef: string; usage: NoahCloudUsage; atMs: number }) => Promise<EveShelfShadow | null> }` を足す。`createNoahCloudResultApi` の `deps` の `Pick` にも足す。

変える所は 2 つ。

1. **依頼を作る所**（`created.noahRemote = { …, cloud: { ...(personal ? { personalAgentId: …, runtimePurpose: NOAH_PERSONAL_TEXT_PURPOSE, runtimeModel: … } : {}), … } }` の行）。`personal` があり、`deps.shelfShadow?.open()` が true の時だけ、`cloud` に `stepRef: eveChatWorkload(personal.noahAutomation.value)` を足す。`open()` が投げた時は、足さない（依頼を止めない）。
2. **結果を受け取る所**（`receive` の中の、`usage` を `cloud` に足す所）。`receive` に、引数 `shelfShadow?: Dependencies['shelfShadow']` を足し、呼んでいる所の全部（`createNoahCloudApi` の中と `createNoahCloudResultApi` の中）から渡す。次の全部を満たす時だけ、`cloud` に `stepPriceShadow` を足す。
   - 今回の呼び出しで、仕事が終わった（`next !== work` で、`active(next)` が false）。
   - `cloud.runtimePurpose === NOAH_PERSONAL_TEXT_PURPOSE`。
   - `cloud.stepRef` が文字列で、`cloud.runtimeModel` が文字列。
   - `usage` が `null` でない。
   - `shelfShadow` があり、`await shelfShadow.quote({ stepRef, modelRef: cloud.runtimeModel, usage, atMs: now() })` が `null` でない。`quote` が投げた時は、足さない（結果の保存を止めない）。

`shelfShadow` が無い時・`open()` が false の時は、作る記録も、受け取った後の記録も、今と 1 バイトも変わらない事。`noahCloudWorkView`（利用者に返す形）は変えない。**影の計算は、利用者の画面に出さない。**

`createNoahCloudApi`・`createNoahCloudResultApi` を作っている所の全部に、`shelfShadow: eveShelfServer().shelfShadow` を渡す。1 か所でも渡し忘れると、その入口から来た結果だけ、影の計算が残らない。渡した所を、報告に全部書く。

## 9. 作業 F: 月の締め（`lib/eve-shelf-month.ts`）

純関数だけ。

```ts
export function closeShelfMonth(input: {
  previous: ShelfLedger; toMonth: string;
  examSets: { id: string; stepRef: string; sha256: string }[];
  records: { record: ShelfExamRecord; sha256: string }[];
  samples: ShelfJobSample[];
}): ShelfLedger;
```

設計書 6 章の 1〜6 のとおり。細かい決まり:

- `toMonth` は `previous.month` より後の月である事（そうでなければ `NoahAgentError`）。
- 30 日の窓: `toMonth` の 1 日（`YYYY-MM-01`）の 30 日前から、前の日まで。`finishedOn` がこの中の `samples` だけを数える。日付の足し引きは、UTC の日付で計算する。
- 行の数: その行の `stepRef`・`modelRef` に合い、行の `place` が `cloud` の物だけ数える（`device` の行は、前の月の数のまま）。`attempts30d` は件数、`accepted30d` は `accepted === true` の件数、`costMilliYen30d` は実費の合計、`medianMs30d` は `activeMs` が `null` でない物の下側の真ん中（1 件も無ければ 0）。
- `exam`: その行の `stepRef`・`modelRef`・`place` に合い、`examSetSha256` が今の例題の組の hash と同じ記録のうち、`measuredOn` が一番新しい物（同じ日なら、hash の辞書順で後の物）。`ShelfLedgerExam` へ写す。無ければ `null`。
- `prices`: 工程と段（S・M・L）ごとに、`shelfCandidates` で `examPassed` が true の、`place` が `cloud`・`ownerKind` が `provider` の行を集める。その行ごとに、その工程・その段・そのモデルの `samples` を `{ costMilliYen, accepted: accepted === true }` にして `stepBaseline` に通す。`null` でない物のうち、`baselineMilliYen` が一番小さい物（同じなら `modelRef` の辞書順）を基準にする。`stepPrice(baseline, markupBps)` を出し、前の月に同じ工程・段の値段があれば `stepPriceNextMonth(前の月の値段, 今回)` で幅に収める。基準が出せない工程・段には、行を作らない（前の月の値段も引き継がない）。
- `sponsors`: `endsOn > toMonth の 1 日` の契約だけを残す。
- 最後に `readShelfLedger` に通してから返す。

## 10. 試験

今ある試験と同じ書き方（`node:test`・`node:assert/strict`、`tests/*.test.mjs`）。名前の先頭に、下の番号を入れます。

`tests/eve-shelf-ledger.test.mjs`

- L1: 正しい台帳が読める。知らない鍵・欠けた鍵・型違いで `NoahAgentError`（一番外・`steps`・`rows`・`exam`・`sponsors`・`prices` のそれぞれで 1 つずつ）。
- L2: 工程の重なり、行の重なり、`steps` に無い工程の行、`accepted30d > attempts30d`、`exam.passed > exam.total` で落ちる。
- L3: 制限の少ないモデルの名前（`huihui-qwen3-4b-2507-abliterated:q4km-instruct-v1` と、`abliterated` を含む名前）の行で落ちる。
- L4: 掲載の契約 — 段が 40、日付が月の 1 日でない、終わりが始まり以前、`receiptRef` が空白だけ、相手が `own` の提供元、相手がどの行にも無い提供元、同じ提供元の期間の重なり、でそれぞれ落ちる。期間が続いている 2 つ（前の `endsOn` と次の `startsOn` が同じ日）は通る。
- L5: 値段 — 0.1 円の倍数でない、検収 19 件、基準のモデルが `own` の行、基準のモデルが別の工程の行、でそれぞれ落ちる。
- L6: `shelfCandidates` — `exam` が `null` → `examPassed: false`・`examScoreBps: 0`。hash が違う → 同じ。hash が同じで 9/10 → `examPassed: false`・`examScoreBps: 9000`。10/10 → `true`・`10000`。
- L7: `medianSeconds` — 試行が 1 件以上なら 30 日の値、0 件なら例題の値、どちらも無ければ 0。1,001 ミリ秒 → 2 秒。
- L8: 掲載の段 — 始まりの日は効く。終わりの日は効かない。`own`・`user` の行は、同じ `providerRef` の契約があっても 0（そもそも 7 の検査で落ちる組み合わせは、ここでは作らない）。
- L9: `shelfDateJst` — UTC 14:59 は同じ日、15:00 は次の日。月と年をまたぐ。
- L10: `pickShelfLedger` — 12 月と 1 月の台帳がある時、12 月 31 日は 12 月、1 月 1 日は 1 月、11 月 30 日は `null`、3 月 5 日は 1 月。
- L11: `shelfDigest` — 鍵の順と空白を変えても同じ値。配列の順を変えると違う値。
- L12: 全体 — 台帳から `shelfCandidates` を作って `chooseShelfModel` に渡し、(a) 2 つとも 10/10 で検収の記録が無い時、速い方が選ばれ、`sponsored: false`。(b) 契約が有効で `sponsorOpen: true` でも、検収の記録が無い時は `sponsored: false`（柵が立たないため）。(c) 検収の記録が両方 20 件以上で、実費が同じ幅にあり、契約が有効で `sponsorOpen: true` の時、契約のある提供元のモデルが選ばれ、`sponsored: true`。(d) 同じ台帳で、`receiptRef` のある契約の期間の外の日では `sponsored: false`。

`tests/eve-shelf-exam.test.mjs`

- X1: `extract-v1.json` が読める。
- X2: R2（`includes` に、入力にも `fixedPhrases` にも無い語）・R3（`excludes` に、入力にある語）・R4（`excludes` の語が `includes` の語を含む）・R5（入力 601 文字、語 101 文字、`includes` 0 個・13 個、`excludes` 13 個）・R6（決まり文句の問いが 1 つだけ）で、それぞれ落ちる。
- X3: 設計が 1 つ・3 つ、問いが 4 つ・6 つ、`plan.workload` が `stepRef` と違う、`instructions` が 901 文字、問いの `id` の重なり、で落ちる。
- X4: `shelfExamMessages` — 1 つ目が `system` で `set.system` と同じ。2 つ目が `user` で、`personalWorkPrompt` の今の答えと同じ文字列。文に `Built procedure:` と、実行手順の本文が入っている。
- X5: `scoreShelfExamItem` — 全部そろえば true。`includes` が 1 つ欠ける、`excludes` が 1 つ入る、`finish` が `length`、`content` が `null`、で false。
- X6: `runShelfExam` — 見せかけの `infer` で 10 問を 1 回ずつ呼ぶ（呼んだ回数が 10）。3 問目で投げても、残りを続け、その問いは `passed: false`・`finish: 'error'`。投げた問いを呼び直さない。
- X7: `buildShelfExamRecord` — 答えが 9 問分、同じ `id` が 2 回、知らない `id`、で `NoahAgentError`。`medianMs` は下側の真ん中（10 個なら 5 番目に小さい物）。記録の JSON に、答えの本文の文字列が入っていない。
- X8: `readShelfExamRecord` — `passed` が `items` と合わない、`total` が合わない、`medianMs` が合わない、制限の少ないモデルの名前、で落ちる。

`tests/eve-shelf-files.test.mjs`（リポジトリにある本物の file を確かめる）

- F1: `data/eve-model-shelf/*.json` が全部 `readShelfLedger` に通る。ファイル名が `month` と同じ。
- F2: `data/eve-shelf-exams/*.json` が全部 `readShelfExamSet` に通る。4 つの工程の全部に、組がある。
- F3: 全部の例題の組の `system` が、`services/noah-cloud-agents/free-worker.mjs` の `personalTextInstructions` と同じ（実行器の file を文字として読み、`const personalTextInstructions = [` から `].join('\n');` までの行の中身を取り出して、改行でつないで比べる。実行器の file は import しない）。
- F4: 台帳の `steps[].examSetSha256` が、今の例題の組の `shelfDigest` と同じ。
- F5: `2026-12.json` の全部の行の `exam` が `null`（測っていない数字が入っていない事）。`sponsors` と `prices` が空。
- F6: `lib/eve-shelf-current.ts` の本文に、`data/eve-model-shelf/` の全部のファイル名がある。
- F7: 全部の例題の組で、問いの入力に、`@`・`http`・10 桁以上続く数字が無い（R1 の、機械で見られる分。メール・URL・電話番号に見える物を入れない）。

`tests/eve-shelf-select.test.mjs`

- S1: `parseEveShelfSelect` — 無し・空・`false` は閉。`true` は開。`1`・`TRUE` は閉で、警告 1 つ。
- S2: `eveShelfRunChoice` が `null` を返す 6 つの場合（7 章 D1）を、1 つずつ。
- S3: 計画の設計案（`workload: 'plan'`）で、120B だけが 10/10 の台帳 → `model` が 120B、`record.stepRef` が `plan`、`basis: 'speed'`、`sponsored: false`。
- S4: 用途の無い設計案は、`eveChatWorkload` と同じ工程になる（「優先順位」を含む成果 → `plan`）。
- S5: 台帳に、クラウドの実行器が動かせないモデル（例: `@cf/meta/llama-x`）だけが 10/10 で載っている → `null`。そのモデルと 20B の両方が 10/10 → 20B が選ばれ、`considered` は 1。
- S6: `sponsored: true` になる台帳（L12 の (c)）で、`record.sponsored` が true。
- S7: 同じ入力で 2 回呼ぶと、同じ答え。
- S8: `eveShelfReasonText` — `sponsored: true` なら、`basis` が `cost` でも `speed` でも、文の元に「広告枠」が入る。`sponsored: false` の 2 つの文には「広告枠」が入らない。
- S9: `readEveShelfChoice` — 正しい記録は通る。鍵が 1 つ多い、`modelRef` がクラウドの 2 つ以外、`basis` が知らない値、で `null`。

`tests/eve-shelf-shadow.test.mjs`

- H1: `EVE_SHELF_MICRO_USD_PER_NEURON` は 11。`shelfCostMilliYen(1000, 157)` は 1727。`shelfCostMilliYen(1, 157)` は 2（切り上げ）。`shelfCostMilliYen(0, 157)` は 0。
- H2: `eveShelfShadow` — 台帳が `null`、`usage` が `null`、台帳に無い工程、で `null`。
- H3: 値段の行が無い台帳 → `quote.stepPrice: null`・`reason: 'too-few-samples'`・`bucket` は入力のトークン数の段。`charged` は `ceil(cost × 1.3)`。
- H4: 値段の行がある台帳（段 S に 1,600）→ 入力 1,500 トークンで `stepPrice: 1600`・`reason: null`。入力 5,000 トークン（段 M。行なし）→ `null`・`too-few-samples`。入力 40,000 トークン → `bucket: null`・`reason: 'too-large'`（値段の行があっても）。
- H5: `shelfJobSample` — 影の計算の無い仕事、まだ動いている仕事、形のおかしい記録、で `null`。終わった仕事は、`accepted` が `null`。
- H6: `summarizeShelfShadow` — 返った 3 件・失敗 1 件で、試行の数 4・返った件数 3・検収に通った件数 0・検収の記録が無い件数 4。実費の合計に、失敗した件の実費も入る。`markdown` に、8 章の 2 行が入っている。並びが、入力の並びを変えても同じ。

`tests/eve-shelf-month.test.mjs`

- M1: `toMonth` が前の月以前で `NoahAgentError`。
- M2: 窓 — `toMonth` が `2027-01` の時、`2026-12-02` から `2026-12-31` までを数え、`2026-12-01` と `2027-01-01` は数えない。
- M3: 検収が `null` の件は、試行に数え、検収に通った件に数えない。
- M4: `exam` — hash の違う記録は写さない。同じ行に 2 つある時、新しい日付の物を写す。
- M5: 値段 — 検収に通った件が 19 件の工程・段には、行ができない。20 件・落ちた 5 件（検収が false）で、基準の実費が `stepBaseline` と同じ、値段が `stepPrice` と同じ。前の月の値段が 1,000 で、今回の計算が 2,000 → 1,200。
- M6: 値段 — 2 つの他社のモデルの両方が出せる時、基準の実費が小さい方が `baselineModelRef`。
- M7: 契約 — `endsOn` が `toMonth` の 1 日の契約は消える。その後に終わる契約は残る。
- M8: 同じ入力で 2 回呼ぶと、`shelfDigest` が同じ。返した台帳が `readShelfLedger` に通る。

`tests/eve-shelf-cli.test.mjs`（`node:child_process` で `scripts/eve-shelf.mjs` を動かす。通信はしない）

- C1: `check` が 0 で終わる。
- C2: `digest --set extract-v1` が、64 文字の 16 進を 1 行で出す。
- C3: `exam` — `--base-url https://example.com/v1` で `--allow-remote` 無し → 1 で終わり、何も送らない（送り先に着く前に終わる事。期限を待たない）。`--model` が制限の少ないモデルの名前 → 1 で終わる。
- C4: `exam` — 試験の中で `node:http` の小さい見せかけの口（`127.0.0.1` の空いている port）を立て、決まった答えを返させる。記録の file ができ、`readShelfExamRecord` に通る。見せかけの口に届いた要求が 10 回で、どれも `temperature: 0`・`max_tokens: 1024`・`stream: false`。`--api-key-env` で渡した鍵の値が、記録の file にも標準出力・標準エラーにも出ていない。
- C5: `apply` — 一時の場所に写した台帳へ、C4 の記録を写す（本物の `data/` を書き換えないよう、台帳と例題の置き場を引数か環境変数で差し替えられるようにする。例: `--data-dir`）。hash の違う記録は、1 で終わり、台帳が変わらない。
- C6: `close`・`shadow` — 一時の場所で、小さい入力から file と表ができる。

`tests/eve-shelf-wiring.test.mjs`（`tests/noah-cloud-api.test.mjs` と同じ、見せかけの D1 と実行器を使う）

- W1: 自分用 Agent を作る — `deps.shelf` が無い時と、`deps.shelf` が `null` を返す時で、保存した物（`noahAutomation.value`）が同じ（`assert.deepEqual`、JSON の文字列も同じ）。
- W2: `deps.shelf` が 120B と記録を返す → 保存した物の `model` が 120B、`shelf` が記録。`GET` の答えの `agent.model` が 120B、`agent.shelf` が記録。
- W3: 本人がビルド用の LLM を名前で指定した（`buildModel`）→ `deps.shelf` の 2 つ目の引数が true。
- W4: `deps.shelf` が投げる → Agent は作られ、保存した物は W1 と同じ。
- W5: `shelf` のある Agent で、同じ依頼をもう 1 回送る → 409 にならず、同じ Agent が返る。`personalWorkPrompt` の答えに、`eve-shelf-choice` も `ledgerSha256` の値も入っていない。`shelf` の無い時の答えと、同じ文字列。
- W6: 自分用 Agent の依頼 — `deps.shelfShadow` が無い時と、`open()` が false の時で、作った仕事の記録と、結果を受け取った後の仕事の記録が同じ（JSON の文字列も同じ）。
- W7: `open()` が true → 作った仕事の記録の `cloud.stepRef` が、その Agent の工程。結果を受け取った後、`cloud.stepPriceShadow` が `quote` の答え。利用者に返す形（`job`）に、`stepRef` も `stepPriceShadow` も入っていない。
- W8: `open()` が true で、`quote` が投げる・`null` を返す → 結果は保存され、`stepPriceShadow` は無い。
- W9: 自分用 Agent でない依頼（ふつうのクラウドの Agent）には、`open()` が true でも `stepRef` が付かない。
- W10: 実行器からの知らせの入口（`createNoahCloudResultApi`）で受け取った時も、`stepPriceShadow` が付く。

`tests/eve-shelf-ui.test.mjs`

- U1: `lib/noah-i18n-engineering-eve.ts` に、5 つの文の訳が 5 つの言語の全部ある（空でない）。
- U2: 広告枠の文の訳に、その言語の「広告」の語が入っている（英語 `/\bad(s|vert\w*)?\b/i`、中国語 `广告`、韓国語 `광고`、スペイン語 `/publicidad|anunci/i`、アラビア語 `إعلان`）。訳に `{n}` が入っている。
- U3: `components/noah-personal-agents.tsx` の本文が、`eveShelfReasonText` と `readEveShelfChoice` を使っている。広告枠の文の日本語を、この file に直接書いていない（文は `lib/eve-shelf-select.ts` の 1 か所だけ）。

今ある試験で、関係する物（回して、落ちる数が増えていない事を確かめる）: `tests/eve-step-price.test.mjs`・`tests/eve-model-shelf.test.mjs`・`tests/noah-cloud-api.test.mjs`・`tests/noah-cloud-work.test.mjs`・`tests/noah-cloud-usage.test.mjs`・`tests/noah-personal-agent-ui.test.mjs`・`tests/eve-*.test.mjs`・訳の試験（`rg -l "noah-i18n" tests` で出る物）。

## 11. 検証

準備: `npm ci`（1 回。数分）。

この環境はメモリーが 8GB で、全体の `npx tsc --noEmit` と `npm run lint:product` は、OS に止められます（task 245 で起きた事）。次の形で回します。

1. `node --experimental-strip-types --test tests/eve-shelf-*.test.mjs`
2. 10 章の最後の「今ある試験で、関係する物」。**main（この task を始める前のコミット）でも同じ試験を回し、落ちる試験の名前を比べる。** この task で増えた失敗が 0 である事。main で前から落ちている試験は、そのまま報告に書く（直さない。別の PR #261 が直している）。
3. 型: リポジトリの `tsconfig.json` を継いだ一時の tsconfig（`/tmp` か、セッションの作業用の場所に作る。リポジトリに入れない）で、この task で足した・変えた `.ts`・`.tsx` だけを対象に `npx tsc --noEmit -p <一時の tsconfig>`。指摘 0。
4. lint: 足した・変えた file だけに `npx oxlint <file…>`。指摘 0。
5. `node --experimental-strip-types scripts/eve-shelf.mjs check` が 0。
6. `npm run map:sync` の後、`npm run map:check` が通る。`node scripts/map.mjs eve shelf` に、この task の file が出る。
7. `git diff --stat main...HEAD` を見て、3 章の「変えてよい物」の外を変えていない事。

`data/repo-areas.json` に足す話題（Eve の `topics` の、`model` より前に置く。上から順に当たるため）:

```json
{ "id": "shelf", "name": "モデルの棚（工程 1 件の値段・選ぶ順・棚の台帳・例題・影の計算・学習の入口）", "words": ["shelf", "step-price", "learning-gate"], "design": ["docs/noah/model-shelf-design-20261211.md", "docs/noah/model-shelf-wiring-20261211.md", "docs/services/eve-model-shelf.md"] }
```

今ある話題の書き方（鍵の名前）と違う時は、今ある書き方に合わせます。`lib/eve-model-shelf.ts` が、`model` ではなく `shelf` の話題に出る事を確かめます。

## 12. 止まる条件（ここで止めて、報告する）

- 設定が閉じている時に、保存した Agent か仕事の記録が、今と 1 バイトでも変わる作りにしか、できない時。
- 3 章の「変えてはいけない物」を変えないと、進められない時。
- 今ある試験が、この task の変更で落ち、試験を直さないと通らない時（試験は直さない。何が落ちたかを報告する）。
- 設計書と、今のコードが食い違っていて、どちらに合わせるかで動きが変わる時（小さい違いは、今のコードに合わせ、報告の「設計書と違う作りにした所」に書く）。

外へは、何も送りません。`exam` を、`127.0.0.1` の見せかけの口以外へ向けて動かしません。本番の URL・本番の D1・外の会社の口には、触りません。`git push` もしません（push と PR は Claude がやる）。

## 13. コミットと報告

- ブランチは `claude/eve-shelf-wiring-20261211`（もう切ってある。`git status` で確かめる）。作業 A・B・C・F・D・E のそれぞれが終わるごとに、その分の試験を回してから、1 つコミットする。
- コミットの作者は `noellesugar99 <noellesugar99@users.noreply.github.com>`（`git commit --author="noellesugar99 <noellesugar99@users.noreply.github.com>"`）。題は日本語で、`Eve: …（task 249）` の形。本文に、足した・変えた file を箇条書きで書く。本文の最後に、次の 2 行を付ける。
  ```
  Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_01JzDjJ685bdKYhHAHqcu8gm
  ```
- 一時の file（一時の tsconfig、試しの出力）は、リポジトリの外に作り、最後に消す。`git status` に、知らない file が残っていない事。

終わりの報告（最後の返事に書く）:

1. 作った file と、変えた file（変えた所を 1 行ずつ）。
2. 試験: 回したコマンド、通った数・落ちた数。main で前から落ちていた試験の名前。この task で増えた失敗の数。
3. 型と lint を、どの範囲で回したか。指摘の数。
4. `createNoahCloudApi`・`createNoahCloudResultApi` を作っている所の一覧と、`shelfShadow` を渡したか。
5. 自分用 Agent の保存した物を読む所の一覧と、`shelf` の鍵で困る所があったか（7 章 D3）。
6. 書いた 3 つの例題の組について、迷った問いと、その理由。
7. 設計書・作業票と違う作りにした所と、その理由。
8. 止まった所があれば、どこで・なぜ。
