# エンジンの振り分けの設計書 — 1 つの作りを工程に分け、工程ごとに一番合うエンジンを当てる（2026-12-19）

書いた人: Fable（頭脳役）。実装は Codex / Opus。これは判定の材料で、合格は Jev が決める。

一部は PR #389 の `lib/eve-crew.ts` で実装済み。残りは節約額の会計と記録の置き場です。

## この設計書が足すもの（先に読む所）

本人の言葉（2026-12-18〜19、音声）: 「1 つのエージェントを作る工程を分けて、工程ごとに別のエンジンに任せたい。リサーチは一般のモデルで十分、実装は Codex、横断の検索は Claude、のように。詰まるのはいつも特定の 1 工程なので、そこだけ切り出して別のエンジンに渡せば、全体が止まらない。訴求は『全部のエンジンを使い分けて、トークンを一番少なくする』。」

今ある土台（この 4 つを 1 本に束ねる。新しく作り直さない）:

- 工程ごとにモデルを選ぶ「モデルの棚」 — `lib/eve-model-shelf.ts`、設計 `docs/noah/model-shelf-design-20261211.md` の 2 章。
- ビルドの工程別のモデル選び（extract / classify / synthesize / plan × cloud / device） — `lib/eve-build-model-select.ts`。
- 1 つの問いを工程に分けて専門家を当てる道 — `docs/eve-swarm-design.md` の 0 章の結論「成り立たせる道は 2 つ。(2) 1 つの問いを Eve が工程に分け、工程ごとに専門家を当てる」。
- 依頼を工程に分けて Codex で順に回す土台 — `docs/amc-goal-orchestrator.md`（workspace-write の Codex worker ＋ 別 process の read-only reviewer、再計画、本人の最終受入）。
- 工程別にモデルを選び、入出力トークンを作業・検収ごとに記録し、計測を再利用する仕組み — `codex/tasks/309-amc-cloud.md`（2026-12-18 に main 反映）。この設計書の 5 章（節約の会計）は、これを作り直さず、この記録の上に載せる。

この設計書が新しく決めるのは、次の 4 つだけです（309 に無い所です）。

1. 工程に付ける札（工程カルテ）。必要な賢さの下限・向く置き場・典型のトークン量・止まりやすさ・代替の順。
2. エンジンの置き場を、棚の候補に足す（cloud / 自分の端末 / みんなの計算 / オフライン / Codex ローカル / 検索の強い Claude）。選ぶ順は棚の 4 段をそのまま使う。
3. 詰まった時の扱い。止まった理由で分け、同じ賢さ以上の別のエンジンへ回す。中身を断られた工程は、無検閲へ自動で回さず、止めて出す。
4. 節約の会計。各工程で選んだエンジンと、全部を一番強い 1 本に投げた場合を比べ、減ったトークンと実費を出す。これが訴求の数字になる。

## 守る線（動かさない）

本人の案に「セーフティに引っかかる工程だけ、無検閲モデルに回して通す」があります。ここは設計の芯にしません。理由は 2 つです。

- カタログに既にある決まりと矛盾します。`lib/noah-model-catalog.mjs`: 無検閲モデル（`qwen3-instruct-no-think/1`、`unfiltered: true`）は「`isNoahUnfilteredModelName` で自動選択は飛ばす」。使うのは、本人が明示で選び、同意（`NOAH_UNFILTERED_CONSENT`）を見せた時だけ。ルーターは「model に route を選ばせない／柵を切る道を作らない」（`lib/decision/router.ts`、`lib/eve-model-shelf.ts` の 2.4）。
- 本人の別の目的と衝突します。2026-11-25「誰が何を調べているかを Jev で即座に検知して、事件になる前に気づける仕組みを作りたい」。中身の拒否を、見えない迂回路で通す設計を入れると、この検知がそもそも効かなくなります。

なので、このルーターは**無検閲モデルを自動では選びません**。無検閲は従来どおり、明示選択と同意の時だけ使える 1 つの置き場として残します。詰まりの大半は、無検閲が要る工程ではなく、下の 4 章の分類でほどけます（止まった理由が中身の拒否なのか、時間切れ・道具不足・混雑なのかを先に分ける）。

## 1. 言葉（既存に合わせる）

- 工程（こうてい）: 1 つの作りを分けた、最小の仕事の単位。例: 調べる・集める・分類する・取り出す・下書き・実装・検証・整える。
- エンジン: 工程を実行する手段。この設計書では置き場と結びつける。
- 置き場: cloud / device（自分の端末）/ pool（みんなの計算、compute-pool）/ offline / codex-local / claude-search。
- カルテ: 工程に付ける札。下の 2 章。
- 棚: 既存の `chooseShelfModel`（`lib/eve-model-shelf.ts`）。

## 2. 工程カルテ（step profile）

型（このまま Codex に渡せる形）:

```ts
export type StepKind =
  | 'research'   // 調べる
  | 'harvest'    // 集める（索引に出ない供給の取り込み。既存 noah-harvest のゲートを通す）
  | 'classify'   // 分類する
  | 'extract'    // 取り出す
  | 'draft'      // 下書き
  | 'implement'  // 実装（コード）
  | 'review'     // 検証（read-only、別 process）
  | 'format';    // 整える

export type Place =
  | 'cloud' | 'device' | 'pool' | 'offline' | 'codex-local' | 'claude-search';

export type StepProfile = {
  kind: StepKind;
  minSmarts: 1 | 2 | 3;   // 必要な賢さの下限。1=軽い, 2=ふつう, 3=強い推論
  fitPlaces: Place[];     // 向く置き場（左ほど優先）
  typicalTokens: number;  // 典型の入出力トークン（節約会計の基準）
  stallRisk: 0 | 1 | 2;   // 止まりやすさ。0=低, 1=中, 2=高
  fallback: Place[];      // 詰まった時に回す置き場の順
};
```

既定のカルテ（`data/eve/step-profiles.json` に置く）:

| kind | minSmarts | fitPlaces（左が優先） | typicalTokens | stallRisk | fallback |
| --- | --- | --- | --- | --- | --- |
| research | 2 | claude-search, cloud | 6000 | 1 | cloud |
| harvest | 1 | codex-local, device | 3000 | 2 | cloud |
| classify | 1 | device, pool | 1200 | 0 | cloud |
| extract | 1 | device, pool | 2000 | 0 | cloud |
| draft | 2 | cloud, device | 4000 | 1 | cloud |
| implement | 3 | codex-local, cloud | 12000 | 2 | cloud |
| review | 2 | codex-local | 6000 | 1 | cloud |
| format | 1 | device, offline | 1500 | 0 | cloud |

検査する関数は純粋・決め打ち（時刻も乱数も読まない）:

```ts
export function validateStepProfile(value: unknown): StepProfile {
  // 不正な kind / place / minSmarts / 範囲外の数値を弾く。fitPlaces と fallback は空でない。
  // 詳細は実装で。例外は日本語のメッセージ。
}
```

## 3. エンジンの割り当て（棚の 4 段をそのまま使う）

入力は、分解済みのパイプライン（amc が作る工程の並び）と、各工程のカルテと、その時の棚の候補です。各工程について、次の順で決めます。

1. カルテの `fitPlaces` の順に置き場を見る。その置き場で動く候補だけに絞る（device / offline は byte 上限で絞る。`eve-build-model-select` の端末プロファイルを使う）。
2. 残った候補に、棚の選ぶ順（`chooseShelfModel`、`model-shelf-design` の 2.2 の 4 段: 例題通過 → 品質の幅 → 実費上限 → 掲載段 / 実費 / 速さ / modelRef）をそのまま当てる。
3. `minSmarts` の下限を満たす候補が無ければ、次の `fitPlaces` の置き場へ降りる。全部の置き場で無ければ `held: no-engine` にして出す。勝手に一番強いエンジンへ上げない（上げると節約の訴求が崩れる）。
4. 無検閲モデルは候補から外す（`isNoahUnfilteredModelName`）。本人が明示で選んだ工程だけ、同意を見せてから候補に入れる。

決め打ち: 同じ入力なら必ず同じ割り当て。model に route を選ばせない。

```ts
export function assignEngine(
  profile: StepProfile,
  candidatesByPlace: Record<Place, ShelfCandidate[]>,
  deviceProfile: RockstarDeviceProfile,
): { place: Place; model: string } | { held: 'no-engine' } {
  // fitPlaces を順に。各置き場で byte / minSmarts を満たす候補へ chooseShelfModel。
  // 先頭が決まればそれ。全滅なら held。無検閲は入力の candidatesByPlace の時点で外しておく。
}
```

## 4. 詰まりの扱い（正直版）

止まった理由を 4 つ＋不明に分けます。

```ts
export type StallCause = 'timeout' | 'tool-missing' | 'rate-limit' | 'content-refusal' | 'unknown';
```

- `timeout` / `rate-limit`: 同じ賢さ以上の別の置き場（カルテの `fallback`）へ 1 回だけ回す。同じ呼び出しの再試行は承認不要（本人設定 53）。
- `tool-missing`: 足りない道具を Eve が付けてから、同じエンジンで再試行する（「つなげるのは Eve」）。道具が無ければ `held: tool-needed`。
- `content-refusal`: **無検閲へ自動で回さない。** `held: content-review` にして、どの工程がどの入力で断られたかを管理者画面（`noah-admin-view`）に出す。正当な作業なのに過剰に止まっているだけなら、プロンプト・道具・工程の切り方を直して、同じ合法な経路で通す（ここは Fable が設計し、Codex が直す）。本当に作ってはいけない物なら、その工程は設計から外す。
- `unknown`: 予約と intent を残して止める。自動再送しない（amc と同じ）。

```ts
export function decideFallback(cause: StallCause, profile: StepProfile):
  | { action: 'retry-other-place'; place: Place }
  | { action: 'add-tool' }
  | { action: 'hold'; holdKind: 'content-review' | 'tool-needed' | 'no-engine' }
  | { action: 'stop' } {
  // content-refusal は必ず hold:content-review を返す。無検閲を返す枝は無い。
}
```

> **残り（2026-12-25。まだ決まっていない。コードは変えていない）:** `app/api/eve/route-plan/route.ts` は、計画を返すだけで、モデルを呼ばない。その答えを、実際に呼ぶ所へつなぐ前に、次の 2 つが要る。
> - 一番小さい守り（案）: 工程を割り当てる前に、次の 2 つをする。`assignEngine` は変えない。
>   1. サーバーが確かめた許可（本人の契約の接続があり、その回に許した）が無ければ、`codex-local` と `claude-search` の候補を空にする。
>   2. 利用者が送った `chosen`・`consented`・`permitted` は捨てる。
> - `decideFallback`（案）: 呼ぶ所へつなぐ時は、[lib/eve-handoff.ts](../../lib/eve-handoff.ts) の `silenceOf` を正本にする。429 は `stop`、つながらない（ECONNREFUSED など）と空の返事は 1 回だけ続ける。今は、429 が別の置き場へ回り、ECONNREFUSED は止まる。今ある試験の期待と [作業票 370](../../codex/tasks/370-eve-engine-router.md) も変わるので、別の票にする。

## 5. 節約の会計（訴求の数字）

> **2026-12-25 の注:** 会計は 2 つあり、使う所が違う。
> - 画面に出す物は、Web の Eve の [lib/eve-design-usage.ts](../../lib/eve-design-usage.ts)（W-eve-engine-router-6）。記録は、工程ごとの「使ったモデル・入れた字の数・出た字の数」。量は、字の数にモデルごとの単価を掛けた目安（ニューロン）。比べる相手は「全部の工程を、一番大きいモデルでやった時の見込み」で、画面には必ず「見込み」と書く。説明は [Web 版の役割表](../services/eve-language.md#crew-web-usage)。
> - 下の `StepCost`・`tallySavings`（円の実費）は、[lib/eve-engine-router.ts](../../lib/eve-engine-router.ts) にある。実測の円の記録（作業・検収ごとのトークンの記録。作業票 309）にだけ使い、画面には出さない。
> - 残り: `tallySavings` も、入れた量・出た量・単価表がある時は `lib/eve-design-usage.ts` の式を呼ぶ形にする。

工程別の入出力トークンの記録は、既に `codex/tasks/309-amc-cloud.md`（2026-12-18 反映）が持っています。作り直しません。この章は、その記録を読んで「全部を一番強い 1 本（基準モデル）に投げた場合」と比べ、減った分を出す純粋関数だけを足します。

各工程で「選んだエンジンの実費・トークン」と「全部を一番強い 1 本（基準モデル）に投げた場合」を比べます。

```ts
export type StepCost = { stepId: string; place: Place; model: string; tokens: number; milliYen: number };
export type SavingReport = {
  rows: StepCost[];
  baselineMilliYen: number;   // 全部を基準モデルに投げた時
  actualMilliYen: number;     // 実際に選んだエンジンの合計
  savedMilliYen: number;
  savedTokens: number;
};

export function tallySavings(rows: StepCost[], baselineModel: string): SavingReport {
  // baseline は各工程の typicalTokens（or 実測）× 基準モデルの単価。actual は rows の合計。純粋。
}
```

利用状況・クラウドの画面では、「みんなの計算」の枠とは別の枠に「振り分けで節約した分」を出します（本人 2026-12-05 の画面方針に合わせ、枠を分ける）。

## 6. 単体で先に出す形（訴求の入口）

本人「最初は、最も適したエンジンを作業内容に合わせて使う所を攻めたい。トークン消費をどれだけ抑えるかを訴求したい」。

振り分け単体を、既存 `app/api/llm/select/route.ts` を土台にした薄いラッパーとして先に出せます。入力は工程の並び（または 1 つの依頼を amc で分けた結果）。出力は各工程の割り当てと `SavingReport`。Noah 本体のマーケット機能と切り離して、単体で動きます。無検閲・みんなの計算・オフラインは付けず、cloud / device / codex-local / claude-search だけで出せます。

## 7. 後の段（ここは未決。本人に確認が要る）

- Qwen を端末にダウンロードせずに使う: クラウド側に置いて借りる案（`@cf/...` のように）と、近くの端末から借りる案（compute-pool / すれ違い）。どちらを先にするか未決。
- すれ違い配布: 端末どうしがすれ違った時に、相手が持つ専門家の差分（LoRA、数十 MB）を受け取る。eve-swarm の「差分の付け替え（ミリ秒、数十 MB）」と相性が良い。範囲（本当にすれ違う／広げて遠くでも可）は未決。
- オフライン常駐: device / offline の置き場で、ネットが無くてもエージェントが動き続ける。台数制限・電池の扱いは未決。compute-pool-* を土台にする。

## 8. 試験の一覧（Codex が書く。頭脳の工程ではない）

- `validateStepProfile`: 不正なカルテを弾く。
- `assignEngine`: 同じ入力で同じ割り当て。候補の並びを変えても同じ。無検閲は明示選択の時だけ入る。minSmarts 未満しか無ければ held。
- `classifyStall` / `decideFallback`: content-refusal で無検閲を返さない。timeout で別の置き場へ 1 回。
- `tallySavings`: 基準との差が正しい。選んだ合計が actual と一致する。

## 9. Codex への手順（番号の順に）

1. `data/eve/step-profiles.json` に 2 章の既定カルテを置く。
2. `lib/eve-engine-router.ts` に、`StepProfile` / `Place` / `validateStepProfile` / `assignEngine` / `classifyStall` / `decideFallback` / `tallySavings` を実装する。純粋関数、io 無し、時刻も乱数も読まない。既存の `chooseShelfModel`・`orderEveBuildCandidates`・`isNoahUnfilteredModelName` を使う。`tallySavings` は task 309 が記録したトークンを読んで比べるだけにし、トークンの記録自体は作らない。
3. 薄いラッパー `app/api/eve/route-plan/route.ts`（6 章）を作る。既存 `/api/llm/select` の認証・権限をそのまま使う。
4. 8 章の試験を書いて、`npm run verify`。`data/` を触るので `npm run verify:design` も回す。
5. 画面の「節約した分」の枠は、別 task にする。
