# 241 — Eve のモデルの棚: 工程 1 件の値段と、選ぶ順（通信も保存もしない計算）

2026-12-11。設計は Claude（Fable）。実装は Opus。設計書は [モデルの棚の設計書](../../docs/noah/model-shelf-design-20261211.md) の 1 章（値段）・2 章（掲載枠）・8 章（設定と合格条件）。

## 0. この task で出来上がる物

| 物 | 完了の確かめ方 |
| --- | --- |
| `lib/eve-step-price.ts`（値段の計算） | `tests/eve-step-price.test.mjs` が通る |
| `lib/eve-model-shelf.ts`（選ぶ順） | `tests/eve-model-shelf.test.mjs` が通る |
| `lib/eve-shelf-flags.ts`（設定の読み方） | 同じ試験の中で、設定が無い時に全部が閉になる事を確かめる |
| `docs/contracts/eve-model-shelf-v1.sql`（表の下書き。移行には入れない） | SQLite で 2 回流しても、定義が変わらない |
| `docs/services/eve-model-shelf.md`（04 §3 の書式の 1 枚） | 「Jevの合格条件」に、設計書 8.2 の「値段と棚」の 8 行が入っている |

**今の動きは 1 文字も変えません。** 設定は全部が既定で閉です。新しい file を足すだけで、今ある file の動きを変えません（影の計算のつなぎ込みは 6 章の条件を満たす時だけ）。

## 1. 決まっている事（変えない）

| 事柄 | 決まり | 出典 |
| --- | --- | --- |
| 掲載料の段 | 月 30万・50万・100万円の 3 段 | 本人、2026-12-11「うん」 |
| 掲載料の効き方 | 自動の選択でも優先する。ただし 2 段目（品質の幅）と 3 段目（実費の上限）の柵の中だけ | 本人、2026-12-11「うん」／設計書 2.2 |
| 柵 | 2 段目と 3 段目は、設定で外せない作りにする（引数にも設定にも「柵を切る」を作らない） | 設計書 2.4 |
| 利用者の切り替え | 「広告枠の優先を使わない」は作らない | 本人、2026-12-11「だめ」 |
| 選んだ理由 | 掲載の段で順が変わった時は、理由の文に「広告枠」を入れる | 設計書 2.4 |
| 値段の始め方 | 請求を変えない影の計算から | 本人、2026-12-11「うん」 |
| 数字 | 割引 0.7、品質の幅 2 ポイント、±20%、20 件、段 S/M/L は候補。定数にして 1 か所に置く。変えるのは本人 | AGENTS.md §3 |
| 合格を決める人 | Jev。この task の関数は、例題に通ったか・検収に通ったかを入力として受け取るだけで、自分で決めない | AGENTS.md §7 |

## 2. 先に読むファイル（この順）

1. 設計書の 0.2（言葉）・1 章・2 章・8 章。
2. `lib/noah-teikibin.ts` の 1〜120 行と `tests/noah-teikibin.test.mjs` の先頭（通信も保存もしない計算の file の作り、入力の検査、試験の書き方）。
3. `lib/noah-flags.ts`（設定を読む純関数の書き方）。
4. `lib/noah-cloud-contract.ts` の 60〜130 行（neuron と円の数え方。**この file は変えません**）。
5. `lib/noah-agent-upload.ts` の `NoahAgentError`（エラーの型）。

## 3. `lib/eve-step-price.ts`

お金は全部、**円の 1,000 分の 1（整数）**で持ちます。名前は `milliYen`。小数の円を持ちません。割合は bps（1 万分の 1、整数）です。

定数（1 つの `EVE_STEP_PRICE_RULES` にまとめ、`Object.freeze`）:

- `minAccepted: 20`、`windowDays: 30`、`ownDiscountBps: 7000`、`monthlyChangeBps: 2000`、`priceUnitMilliYen: 100`（0.1 円）
- `buckets: [{ id: 'S', maxInputTokens: 2000 }, { id: 'M', maxInputTokens: 8000 }, { id: 'L', maxInputTokens: 32000 }]`

関数（全部、同じ入力なら同じ答え。時刻も乱数も読まない）:

| 関数 | 入力 | 返す物 | 決まり |
| --- | --- | --- | --- |
| `stepBucket(inputTokens)` | 0 以上の整数 | `'S' \| 'M' \| 'L' \| null` | 32,000 を超えたら `null`（工程 1 件の値段を使わない） |
| `stepBaseline(samples)` | `{ costMilliYen, accepted }[]`（1 試行 1 行。`accepted` は検収に通ったか） | `{ baselineMilliYen, accepted, attempts } \| null` | `baseline = 全部の試行の実費の合計 ÷ 通った件数` を切り上げ。通った件数が 20 未満なら `null` |
| `stepPrice(baselineMilliYen, markupBps)` | 整数 | `milliYen` | `baseline × (10000 + markupBps) ÷ 10000` を、`priceUnitMilliYen` の倍数へ切り上げ |
| `stepPriceNextMonth(previous, computed)` | 前の月の値段（無ければ `null`）と、今回の計算 | `milliYen` | 前の月があれば、前の月の ±20% の中に収める。収めた後も `priceUnitMilliYen` の倍数（上げる時は切り捨て、下げる時は切り上げで、幅の中に入れる） |
| `ownStepPrice(price)` | `milliYen` | `milliYen` | `price × 7000 ÷ 10000` を `priceUnitMilliYen` の倍数へ切り上げ。元の値段を超えない |
| `stepMargin(input)` | `{ price, baselineMilliYen, ownCostMilliYen, escalationBps, own: boolean }` | `milliYen`（負もある） | 基準のモデル: `price − baseline`。自社: `ownStepPrice(price) − ownCost − baseline × escalationBps ÷ 10000`（切り捨て） |
| `ownBreakEvenEscalationBps(input)` | `{ markupBps, ownCostMilliYen, baselineMilliYen }` | bps（0〜10000 に収める） | 設計書 1.2 の式 `d(1+m) − m − c_own÷B`。答えが負なら 0 |
| `stepShadowQuote(input)` | 今の請求の額と、上の計算に要る値 | `{ schema: 'eve-step-price-shadow/1', bucket, charged, stepPrice \| null, reason }` | `stepPrice` が出せない理由（`too-large`・`too-few-samples`・`model-named-by-user`）を `reason` に入れる。請求の額は変えない |

入力の検査: 整数でない・負・上限（1 兆）を超える値は `NoahAgentError` を投げる。配列は 10 万件まで。

## 4. `lib/eve-model-shelf.ts`

型:

```ts
export type ShelfCandidate = {
  modelRef: string;
  ownerKind: 'own' | 'provider' | 'user';
  examPassed: boolean;
  accepted30d: number;      // 検収に通った件数
  attempts30d: number;      // 全部の試行の数
  costMilliYen30d: number;  // 実費の合計
  examScoreBps: number;     // 例題の成績。記録が 20 件に足りない時に、品質の代わりに使う
  medianSeconds: number;
  sponsorTier: 0 | 30 | 50 | 100;
};
export type ShelfChoice =
  | { chosen: ShelfCandidate; sponsored: boolean; reasonJa: string; band: number; considered: number }
  | { chosen: null; reasonJa: string };
```

`chooseShelfModel(candidates, { sponsorOpen })` の順（設計書 2.2 の 4 段を、そのまま）:

1. `examPassed` が false の物を外す。0 件なら `{ chosen: null, reasonJa: '例題に通ったモデルがありません。' }`。
2. 品質（bps）を出す。`accepted30d ≥ 20` なら `accepted30d × 10000 ÷ attempts30d`、そうでなければ `examScoreBps`。一番高い品質から 200 bps の中の物だけを残す。
3. 基準の実費を出す。残った物のうち `ownerKind === 'provider'` で `accepted30d ≥ 20` の物の、検収済み 1 件あたりの実費（`costMilliYen30d ÷ accepted30d`、切り上げ）の一番小さい値。この値より実費が高い物を外す。基準が出せない時（他社の記録が足りない時）は、この段を飛ばし、**掲載の段を見ない**（柵が立たない時は、広告を効かせない）。
4. 並べる。`sponsorOpen` が true で、3 段目が立った時だけ、`sponsorTier` の大きい順を最初の鍵にする。次に実費の小さい順、次に `medianSeconds` の小さい順、最後に `modelRef` の辞書順（同じ入力で必ず同じ答えにするため）。`ownerKind === 'own'` の物は、`sponsorTier` を 0 として扱う（入力に別の値が入っていても）。

`sponsored` は、「掲載の段を鍵にしなかった時の先頭」と「した時の先頭」が違う時だけ true。true の時は `reasonJa` に「広告枠」の語を必ず入れる。文の形: 「例題に通り、品質と費用が同じ幅の候補 N 件のうち、広告枠の提供元を優先しました。」。false の時: 「例題に通り、品質と費用が同じ幅の候補 N 件のうち、費用が一番小さい物を選びました。」。

## 5. `lib/eve-shelf-flags.ts`

`lib/noah-flags.ts` と同じ形の純関数 `parseEveShelfFlags(env: Record<string, string | undefined>)`。返す物: `{ stepPriceSteps: string[]; stepPriceShadow: boolean; sponsor: boolean; warnings: string[] }`。

- `EVE_STEP_PRICE`: コンマで区切った工程の名前。空・無しは `[]`。名前は `^[a-z0-9][a-z0-9-]{0,63}$` だけを採り、合わない物は捨てて `warnings` に書く。
- `EVE_STEP_PRICE_SHADOW`・`EVE_SHELF_SPONSOR`: `'true'` の時だけ true。

## 6. 影の計算のつなぎ込み（条件を満たす時だけ）

次の 3 つを**全部**満たす場所が見つかった時だけ、つなぎます。1 つでも満たさなければ、つながずに、PR 本文に「どこを見て、なぜつながなかったか」を書いて終わります。

1. 1 件の実行の利用量（neuron）を、今すでに記録している場所である。
2. その記録が JSON の欄で、表の定義（D1 の列）を変えずに、`stepPriceShadow` という鍵を 1 つ足せる。
3. `EVE_STEP_PRICE_SHADOW` が閉の時、その記録が今と 1 バイトも変わらない事を、試験で確かめられる。

新しい移行（`drizzle*/` の SQL）は作りません。本番の D1 に何かを当てる作業はしません。

## 7. 試験（`tests/eve-step-price.test.mjs`・`tests/eve-model-shelf.test.mjs`）

値段:

- `stepBucket`: 0・2000・2001・8000・8001・32000・32001。
- `stepBaseline`: 通った 19 件 → `null`。通った 20 件・落ちた 5 件で、落ちた分の実費も合計に入る。割り切れない時は切り上げ。
- `stepPrice`: `markupBps` 2000、baseline 1000 → 1200。単位への切り上げ（1201 → 1300）。
- `stepPriceNextMonth`: 前の月 1000、計算 2000 → 1200。計算 100 → 800。前の月が `null` → 計算のまま。
- `ownStepPrice`: 1000 → 700。元の値段を超えない。
- `stepMargin`: 設計書 1.2 の数字の例（`m = 0.2`、`d = 0.7`、`c_own ÷ B = 0.1`、回し直し 30%）で、自社が `0.44B`、基準が `0.2B`。
- `ownBreakEvenEscalationBps`: 同じ例で 5400。
- 検査: 負・小数・上限を超える値で `NoahAgentError`。

棚:

- 例題に通っていない物は、掲載 100 でも選ばれない。
- 品質が 200 bps より低い物は、掲載 100 でも選ばれない。
- 実費が基準を超える物は、掲載 100 でも選ばれない。
- 柵の中に、掲載 0（一番安い）・30・100 がある時、`sponsorOpen: true` なら 100 が選ばれ、`sponsored: true`、`reasonJa` に「広告枠」。`sponsorOpen: false` なら一番安い物が選ばれ、`sponsored: false`。
- 掲載 100 の物が、もともと一番安い時は `sponsored: false`。
- `ownerKind: 'own'` で `sponsorTier: 100` が入っていても、0 として扱う。
- 他社の記録が全部 20 件に足りない時は、掲載の段を見ない。
- 候補の並びを入れ替えても、同じ物が選ばれる。
- 設定: 何も無い時、全部が閉。`EVE_STEP_PRICE=a,B!,c` → `['a','c']` と警告 1 つ。

## 8. やらない事

- `lib/noah-cloud-contract.ts`・`lib/eve-personal-build.ts`・`lib/eve-agent-engineering.ts`・料金と決済の file を変えない。
- 画面と API を作らない。Eve の出し方の文（README・公開ページ）を変えない。
- `CHANGELOG.md`・`codex/tasks/00-index.md`・`README.md`・`docs/structure/07-decisions-from-minutes.md` を変えない（まとめて Claude が書く）。
- main へ直接 push しない。ブランチ `claude/eve-step-price-shelf-20261211` を `origin/main` から切り、PR を出す。merge しない。

## 9. 終わりの報告（PR 本文と、最後の返事に書く）

作った file、試験の数と結果（コマンドと、通った数・落ちた数）、`npx tsc --noEmit` と `npm run lint:product` を回せたか（回せなかった時は理由）、6 章でつないだか・つながなかったか、設計書と違う作りにした所とその理由。
