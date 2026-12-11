# 200 Noah — 合成獣の姿を、画面につなぐ（カード・家系図・Agent の詳細）

作成: 2026-12-05（Claude Fable 5.2）。本人の指示（2026-12-05 18:20 と 19:05）の、画面の部分です。式と検査は、もうあります（[PR #238](https://github.com/iceiceice999/rock/pull/238)）。この task は、それを画面につなぎます。

設計の正本は [`docs/noah/agent-genome.md`](../../docs/noah/agent-genome.md) です。先に全部読んでください。この task は、設計書に書いた事をくり返しません。画面につなぐ時に要る事だけを書きます。

> **2026-12-06 の追記。始める前に、必ず読む。** 本人の指示（00:07）で、絵の方向が変わりました。「そういうダサい感じじゃなくてこの牛みたいにしたい」。図形の絵（`noahCreatureSvg`）は、本人の望む絵ではありません。画面には、絵のセット（イラスト）で出します（設計書の 4.12・[task 204](204-noah-creature-art-sets.md)）。
>
> - **絵のセットが決まる前に、図形の絵を、本番の画面に出しません。** 始める前に、本人に「絵のセットは決まりましたか」と確かめます。
> - 3.3〜3.5（絵の部品・カードの顔・家系図の顔）は、絵のセットに合わせて読み替えます。1 代目は、セットの絵。合体した姿は、描いた絵。描いた絵が無ければ、設計図。出す絵を決める式は `noahArtPicture(phenotype, made, shows)`（`lib/noah-creature-art.ts`）です。試作の出し方は、合体ラボ（`design/noah-creatures/lab/app.js` の `art`）にあります。
> - 3.1（分野を足す）・3.2（生まれを決める関数）・3.6（言葉）は、そのまま使えます。
> - 番号について。この指示書は、前は 190 でした。main が 190〜192 を別の指示書に使ったので、193 に付け直しました（191 → 194、192 → 195、193 → 196）。2026-12-10 に main へ入れる時、main が 193（README）と 194（Eve をどんな端末にも）を使っていたので、この枝の 5 枚をもう一度付け直しました（193 → 200、194 → 201、195 → 202、196 → 203、197 → 204）。弁護士と税理士への質問も、main の 7 章（アキラ決済）が Q33〜Q46 を使っていたので、Q33〜Q36 を Q47〜Q50 に付け直しました。

## 0. 本人の言葉（変えない前提）

- 「ドット絵がすぎるから写真のこれぐらいの粒度にして」（18:20。今つながっている点の絵の顔は、やめる）
- 「ジャンル12種類にして十二支にして」（18:20）
- 「進化過程を矢印で見せて１０代目みたいにする…自分で進化をさせた、新種を発明できたという達成感」（19:05）
- 「親が 3 つ以上の時: 姿に出すのは 2 つってのは面白くないしgit遍歴のかしかになってない」（19:05）
- 「現金に直結するシステムだから、間違えて合体の時に要素が消えたりすると困る」（19:05）

## 1. 今の状態（2026-12-05 に、コードを読んで確かめた事）

### 1.1 もうある式（PR #238 の枝 `claude/noah-lineage-species`）

| ファイル | 役目 | 画面が使う関数 |
| --- | --- | --- |
| `lib/noah-genome.ts` | 記録（働く単位・親の hash・血の割合） | `noahGenomeBook`・`noahGenomeVerify`・`noahFractionText` |
| `lib/noah-creature-dex.ts` | 12 の科・107 の種・12 の部位の名前 | `NOAH_FAMILY_VIEW`・`NOAH_SLOT_LABELS`・`noahCreatureSpecies`・`NOAH_DEX_FIRST` |
| `lib/noah-creature.ts` | 姿（12 の部位が、どの先祖の、どの種か） | `noahPhenotype`・`noahPhenotypeParts`・`noahEvolutionLine`・`noahAncestry` |
| `lib/noah-creature-svg.ts` | 絵（SVG の文字列） | `noahCreatureSvg(phenotype, { gear, background, resting, label })` |
| `lib/noah-genome-lineage.ts` | 今ある親子の表から、記録を作る | `noahGenomesFromLineage(table, { births })`・`noahAgentGenome(id, birth)`・`noahAgentLine(id)` |
| `lib/noah-agent-worth.ts` | 成長・珍しさ・評価額（この task では使わない。[task 202](202-noah-agent-growth.md)・[task 203](203-noah-agent-valuation.md)） | — |

検査は 4 ファイル・36 件です。`node --experimental-strip-types --test tests/noah-genome.test.mjs tests/noah-creature.test.mjs tests/noah-agent-worth.test.mjs tests/noah-genome-lineage.test.mjs`

測った数（2026-12-05）: 親のいない個体の絵は、1 枚 0.2 ミリ秒・1.7〜7.9 KB（真ん中は 4.6 KB）。合体した個体（飾りつき）は、1 枚 0.7 ミリ秒・5.6〜12.9 KB（真ん中は 8.9 KB）。記録・姿・絵の 4 ファイルをブラウザ用にまとめると、57.6 KB（gzip で 21.1 KB）。

### 1.2 今つながっている点の絵の顔（同じ枝。本番には出ていない）

本人が 18:20 に「ドット絵がすぎる」と言った顔です。この task で、全部を合成獣に置き換えます。

| 場所 | ファイル | 今の呼び方 |
| --- | --- | --- |
| 「1枚ずつ見る」の札の、小さな顔 | `components/noah-character.tsx` の `NoahCardPersona` | `noahSpeciesCharacterOf(card.id, card.topic ?? noahPinTopic(...))` |
| 願いの結果の棚の顔 | `components/noah-wish-home.tsx`（263 行目あたり） | 同じ |
| 家系図（親・この Agent・子・孫・種族の見方） | `components/noah-agent-lineage.tsx` | `cast`（`lib/noah-lineage-cast.ts` の `noahLineageCast`） |
| Agent の詳細の返事 | `lib/noah-intake-api.ts`（`lineageCast`）・`lib/noah-intake-server.ts`・`lib/eve-agent-lineage-catalog.ts`（`eveCatalogLineageCast`） | `detail.lineageCast` |
| 組み合わせの詳細 | `app/noah/engineering/combinations/[id]/page.tsx` | `eveCatalogLineageCast(lineage)` |
| 点の絵の種族そのもの | `lib/noah-species.ts`・`lib/noah-lineage-cast.ts`・`lib/noah-character.ts` に足した頭と体の形・`components/noah-character.tsx` の `character.colors`・`lib/noah-i18n-lineage.ts` の種族の言葉・`tests/noah-species.test.mjs`・`tests/fixtures/noah/screen.mjs` | — |

変えない顔: Noah の小さな Agent、Eve、扉、点のトラ（マスコット）。これらは Agent ではありません。`lib/noah-character.ts` の元の式は、main と同じに戻します。

### 1.3 分野は、今 11（10 ＋「いろいろ」）

`lib/noah-pins.ts` の `NOAH_PIN_TOPICS` は、money・dev・research・work・learn・life・data・media・words・assist の 10 個です。当たらない物は other です。図鑑（`NOAH_FAMILY_VIEW`）は、12 個目の `health`（健康・食・運動。亥）を持っています。今は、health になる Agent は 1 体もいません。

### 1.4 個体の名前の決まり（大事）

- 一覧の Agent の、個体の名前（版を除く）は `p:` ＋ 一覧の id です（`noahAgentLine(id)`）。組み合わせの工程が、その Agent を部品として使う時の名前と同じです（`lib/noah-intake-server.ts` に「部品の ref ＝ 一覧の id」と書いてあります）。
- 組み合わせの、個体の名前は id です。版ごとの名前は「id@版」です。
- **同じ個体は、どこに出ても同じ絵にします。** 絵は、個体の名前・生まれ（生まれた日・分野・種（たね））・親で決まります。生まれが 1 つでも違うと、違う絵になります。だから、生まれを決める所は、1 か所だけにします（下の 3.2）。

## 2. 始める前に

1. `AGENTS.md` と `CLAUDE.md` を読む。
2. 枝は、PR #238 の枝（`claude/noah-lineage-species`）の続きです。点の絵の顔を main に入れないためです。`git fetch origin` して、`origin/main` を取り込んでから始めます。main へ直接 push しません。
3. `npx tsc --noEmit` と、上の検査 4 ファイルと、`tests/noah-species.test.mjs` が通る事を、先に確かめます。
4. `design/references/README.md` と、関係する参照を見ます（AGENTS.md §9）。白い面・ポップな原色・紫と赤紫は使わない、が今の決まりです。
5. 本人が絵の方向を変えた時（設計書の 14 章の 1）は、この task を止めて、本人の言葉を [07](../../docs/structure/07-decisions-from-minutes.md) に 1 行足してから、やり直します。

## 3. やる事（この順）

### 3.1 分野に「健康・食・運動」を足す

1. `lib/noah-pins.ts` の `NOAH_PIN_TOPICS` に `{ id: 'health', label: '健康・食・運動', words: [...], weak: [...] }` を足します。置く場所は、life（暮らし）の前です（同じ点数の時は上の分野が勝つので、健康の言葉を暮らしより先に当てるためです）。
2. 言葉は、今の life の言葉を読んでから決めます。健康・食・運動の言葉（例: health, fitness, workout, diet, nutrition, recipe, meal, calorie, sleep, meditation, yoga, running, sports, 健康, 運動, 筋トレ, 食事, レシピ, 栄養, ダイエット, 睡眠, スポーツ）が life に入っていたら、health へ移します。医療の研究（論文・臨床）は、research のままにします。
3. `CATEGORY_TOPICS` の `'健康管理': 'life'` を `'health'` に変えます。
4. `NoahPinTopic` を鍵にした表（`Record<NoahPinTopic, …>`）は、型の誤りとして全部出ます。出た所に health を足します。色は `NOAH_FAMILY_VIEW.i.color`（`#B07A4A`）と同じ系統にします。
5. 分野が変わった Agent を数えます。今ある検査（`tests/noah-pin-topics.test.mjs`・`tests/noah-pins.test.mjs`・`tests/noah-agent-character.test.mjs`）の期待値が変わった時は、検査を消さずに、期待値を直します。直した理由（どの Agent が、どの分野から health へ移ったか）を、PR 本文に並べます。
6. 画面の「探す」や絞り込みに分野の一覧が出ている所は、health が 1 つ増えます。390 px で折り返しを確かめます。

### 3.2 生まれを決める関数を、1 つだけ作る

`lib/noah-agent-birth.ts`（新しいファイル。通信も保存もしない関数）を作ります。

```ts
import { NOAH_DEX_FIRST } from './noah-creature-dex.ts';
import type { NoahBirth } from './noah-genome-lineage.ts';

/** 一覧の Agent の生まれ。台帳（task 201）ができるまでの決め方。台帳ができたら、台帳の行を先に使う。 */
export function noahAgentBirth(agent: { id: string; topic: string }, ledger?: NoahBirth | null): NoahBirth {
  return ledger ?? { born: NOAH_DEX_FIRST, topic: agent.topic, seed: '', maker: `agent:${agent.id}` };
}
```

- カードも、家系図も、Agent の詳細も、**必ずこの関数を通します。** 別の所で `noahPinTopic` を呼んで分野を決め直しません（今の `lib/noah-intake-server.ts` の `lineageCast` は、名前と説明から分野を決め直しています。カードは `card.topic` です。2 つが違うと、同じ Agent が違う絵になります）。
- 分野は、カードが持っている `card.topic` を使います。Agent の詳細では、カードと同じ分野を返す所（`store.detail` の返事か、同じ決め方の関数）を読んで、同じ値を使います。同じ値が取れない時は、止まって本人に聞きます（6 章）。
- [task 201](201-noah-genome-ledger.md)（台帳）が入るまで、図鑑に種を足しません。分野の言葉も、この task の 3.1 の後は変えません。どちらも、前からいる個体の絵が変わるためです。

### 3.3 絵の部品を作る

`components/noah-creature.tsx`（新しいファイル）。

- 受け取る物: `svg`（`noahCreatureSvg` の返す文字列）、`size`（`'mini' | 'row' | 'page'`。今の `NoahCharacterTile` と同じ 3 つ）、`label`（読み上げの文。無ければ飾り）、`delay`、`resting`。
- 描き方: `<img src={'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)} alt={label ?? ''} width height loading="lazy" decoding="async" />`。**`dangerouslySetInnerHTML` は使いません。** 画像として描けば、絵の中の id がページの中でぶつからず、絵の中の文字が HTML として動く事もありません。
- 大きさは、今の札（`components/noah-character.module.css` の `data-size`）と同じにします。札の地は、絵が自分で描きます（分野の色のうすい面。角の丸い四角）。部品の側で、地をもう 1 回描きません。
- 動きは、札ごとゆっくり浮く動きだけにします（今の `float` と同じ値）。`prefers-reduced-motion: reduce` の時は、動かしません。
- サーバーの部品（`'use client'` の無いファイル）からも使えるようにします（文字列を受け取るだけなので、できます）。

### 3.4 カードの顔を置き換える（2 か所）

- `NoahCardPersona`（`components/noah-character.tsx`）と、願いの結果の棚（`components/noah-wish-home.tsx`）。
- 一覧の Agent は、親のいない 1 代目です。クライアントで描きます。`noahAgentGenome(card.id, noahAgentBirth(card))` → `noahGenomeBook([genome]).lookup` → `noahPhenotype` → `noahCreatureSvg`。同じ id は、`useMemo` か小さな表で 1 回だけ計算します。
- 式の 4 ファイルは、1 つの入口（例: `lib/noah-creature-client.ts`）から読み、一覧のページでだけ読み込みます。増えた大きさを測って、PR 本文に書きます（目安は 1.1 の 21 KB）。
- 性格の言葉と事実（`noahTemperOf`。接続している人数など）は、今のまま横に出します。顔だけを替えます。
- 棚から下がっている Agent（今の `resting`）は、`noahCreatureSvg` の `resting: true` で灰色にします。

### 3.5 家系図の顔を置き換える

1. `lib/noah-lineage-cast.ts` を、合成獣の版に作り替えます（ファイル名は `lib/noah-creature-cast.ts`。型の名前は `noah-creature-cast/1`）。サーバーで作ります。
2. 作り方: `noahGenomesFromLineage(eveCatalogLineage(), { births })`。`births` は、個体の名前を受け取って、3.2 の関数の答えを返します（一覧の Agent は `noahAgentLine(id)`、組み合わせは id。分からない個体は `undefined` を返す。その時は、式が今までどおりに決めます）。
3. 頁に出る点（親・この Agent・子・孫・循環で止めた点）ごとに、次を返します。

| 項目 | 中身 | 作る関数 |
| --- | --- | --- |
| `svg` | 絵 | `noahCreatureSvg(phenotype)` |
| `name` | 種の名前（例: ウサシ） | `phenotype.name` |
| `animals` | 姿に出ている動物と、部位の数（多い順） | `phenotype.species` のうち `seats > 0` |
| `generation`・`updates` | 何代目・更新の数 | `phenotype.generation`・`phenotype.updates` |

4. この Agent（頁の主役）には、次も返します。

| 項目 | 中身 | 作る関数 |
| --- | --- | --- |
| `evolution` | 進化の道すじ（1 代目 → … → 今）。点ごとに、絵・題・何代目・変わった部位の名前 | `noahEvolutionLine` と、各点の `noahPhenotype(...).changed` |
| `parts` | 12 の部位ごとに、部位の名前・動物・どの先祖から来たか・土台から変わったか | `noahPhenotypeParts` |
| `ancestry` | 血すじの内訳（動物ごと・科ごと・先祖の Agent ごと・単位を作った人ごと・組み合わせた人） | `noahAncestry`。分数は `noahFractionText` で文字にする（BigInt は JSON にできないので、そのまま返さない） |
| `record` | 働いている単位の数、眠っている単位（名前と、元の持ち主）、検査の結果 | 記録の `active`・`dormant` と `noahGenomeVerify` |

5. 版の古い頁（`view.self.version` が一番新しい版でない時）は、その版の記録で作ります（`genomes.combination(id, version)`）。
6. `components/noah-agent-lineage.tsx` を直します。
   - 点ごとの顔: 3.3 の部品と、「{種の名前}・{n} 代目」。
   - この Agent: 大きな絵（`row`）。その下に、進化の道すじを横に並べ、間に矢印（→）を置きます。390 px では折り返します（横にはみ出しません）。点の下に「変わった所: 耳・しっぽ・背中」のように、変わった部位を書きます。1 代目には「はじまり」と書きます。
   - 「どの部位が、どの先祖から」の表（閉じた `<details>`。12 行）。
   - 「血すじ」（閉じた `<details>`）。動物ごとの割合を、分数と % で出します。合計が 1 である事を、1 行で書きます。組み合わせた人は、「血には入りません」と添えて、別の列に出します。
   - 「記録」（閉じた `<details>`）。働いている単位の数、眠っている単位の名前と元の持ち主、「記録の検査: 通っています」。検査に通らない時は、絵を出さずに「記録に合わない所があります。運営が確かめます。」と出します（中身の細かい文は出しません）。
   - 「種族の見方」は「姿の見方」に作り替えます。12 の科（十二支の字・仲間の名前・分野）と、「合体するたびに、血が変わった分の部位だけが入れ替わります。土台の顔は残ります。」の説明。
   - `cast` が無い時は、今までどおり文だけの家系図にします（この逃げ道は残します）。
7. `app/noah/engineering/combinations/[id]/page.tsx` と、`lib/noah-intake-api.ts`・`lib/noah-intake-server.ts`・`lib/eve-agent-lineage-catalog.ts`・`components/noah-ready-detail.tsx` の受け渡しを、新しい束に替えます。返事の鍵は `lineageCast` のままにし、中の `schema` で見分けます。作れなかった時に、詳細と家系図を今までどおり返す事（今の `try { … } catch { null }`）は、そのまま守ります。

### 3.6 言葉

- 画面の言葉は、`lib/noah-i18n-lineage.ts` に、日本語の元の文 → 英語・中国語（簡体）・韓国語・スペイン語・アラビア語で足します（今の書式のまま）。
- **画面に「遺伝子」「劣性」「淘汰」を出しません**（[task 149](149-noah-lineage-tree.md) の決まり）。使う言葉は「記録」「血すじ」「眠っている単位」「部位」「進化の道すじ」「何代目」「更新」です。6 言語の全部で、検査が確かめます（今の `tests/noah-species.test.mjs` の同じ検査を、新しい辞書に向けます）。
- 動物の名前（107）は、現実の動物の、その言語でのふつうの名前を付けます（例: ウサギ → Rabbit・兔子・토끼・Conejo・أرنب）。迷う名前は、PR 本文に並べます。他社のキャラクターの名前は使いません。
- つないだ名前（リュウサギなど）は、日本語の画面だけに出します。ほかの言語では「{顔の動物} × {次の動物}」と出します（3 つ目は、今の式と同じく、血が 2 割より濃い時だけ）。
- 部位の名前（12）・科の名前（12）・色あい（5）・印（6）も、6 言語にします。
- 種の名前は、Agent の名前（作者が付けた題）とは別の物です。Agent の名前の横に、小さく出します。Agent の名前を、種の名前で置き換えません。

### 3.7 古い式を片付ける

- `lib/noah-species.ts` の `noahCapabilityTopic` は、`lib/noah-genome-lineage.ts` が使っています。先に、`lib/noah-agent-birth.ts` へ移します（中身は変えません）。
- その後で、点の絵の種族を消します: `lib/noah-species.ts`・`lib/noah-lineage-cast.ts`・`lib/noah-character.ts` に足した種族用の頭と体・`components/noah-character.tsx` の `character.colors`・`components/noah-character.module.css` に足した 2 行・`lib/noah-i18n-lineage.ts` の種族の言葉。`git diff origin/main...HEAD -- <ファイル>` で、この枝が足した行を確かめてから消します。
- `tests/noah-species.test.mjs`（10 件）は、点の絵の種族の検査です。同じ事を確かめる検査を、合成獣の版として `tests/noah-creature-cast.test.mjs` に書いてから、古い方を消します。**どの検査を、どの検査に替えたかを、PR 本文に表で書きます。** 確かめる事を減らしません（3.8 の表）。
- [`docs/noah/agent-species.md`](../../docs/noah/agent-species.md) の先頭に「画面は、合成獣に置き換えた（task 200）」と 1 行足します。本文は、記録として残します。

### 3.8 検査（`tests/noah-creature-cast.test.mjs`）

| 確かめる事 | 元の検査（`tests/noah-species.test.mjs`）にあったか |
| --- | --- |
| 同じ表・同じ頁からは、いつも同じ束（絵の文字列まで同じ） | あった |
| 一覧の Agent は、カードの絵と、家系図の中の絵が、1 字も違わない | 無かった（新しい） |
| 親のいない Agent は、生まれつきの 1 種だけの姿で、1 代目 | あった |
| 組み合わせは、親が全部、血すじの内訳に出る。合計は 1 | 無かった（新しい） |
| 版を上げても、部品が同じなら、絵は変わらない。更新の数だけが増える | あった |
| 進化の道すじは、1 代目から今まで。となりどうしの絵は違う | 無かった（新しい） |
| 循環した記録でも、止まって返す | あった |
| 記録に無い親の線は、足さない | あった |
| 画面の言葉に「遺伝子」「劣性」「淘汰」が無い（6 言語） | あった |
| Agent の詳細の返事に束が入る。作れない時も、詳細と家系図は返る | あった |
| 絵の文字列に `<script`・`on…=`・外の URL が無い | 無かった（新しい） |

## 4. 完了条件

- 1.2 の表の全部の場所が、合成獣の絵になっている。点の絵の種族の式と言葉が、残っていない（`lib/noah-species.ts` と `lib/noah-lineage-cast.ts` が無い）。
- 同じ Agent が、カード・Agent の詳細・ほかの Agent の家系図のどこでも、同じ絵で出る（検査）。
- Agent の詳細と、組み合わせの詳細に、進化の道すじ（矢印つき）・部位の表・血すじ・記録が出る。
- 手元の本番用ビルドで、次の頁を 390 px と 1280 px で開き、横のはみ出し 0・44 px より小さい押す所 0・画面の誤り 0: 願いのホーム、「1枚ずつ見る」、Agent の詳細（家系図あり・なし）、組み合わせの詳細 3 つと古い版 1 つ。日本語・英語・アラビア語（右から左）・ホワイトモード・動きを減らす設定。写真を PR に付けます。
- `npm run verify` が通る。この環境で元から落ちている検査は、名前と理由を PR 本文に書きます（消しません）。
- `CHANGELOG.md` の先頭・`codex/tasks/00-index.md` の 200 の行・`README.md` の家系図の段落（151 行目あたり）を、同じ commit で直す。

## 5. やらない事

- 本番（avoado.si）への公開。台帳（[task 201](201-noah-genome-ledger.md)）が入る前に出すと、後で絵が変わる個体が出ます。**公開は、201 の後です。**
- 飾り・レベル・能力値（[task 202](202-noah-agent-growth.md)）。珍しさの順位と「初めて」の印（201 の、今いる個体の表が要ります）。評価額と売買（[task 203](203-noah-agent-valuation.md)）。この task の絵は、飾りなしで出します。
- 図鑑に種を足す事。式の数（割合・節目・上乗せ）を変える事（AGENTS.md §3。変えるのは本人）。
- 絵を画像モデルで作る事（お金がかかります。本人が決めてから）。
- 他社のキャラクターの絵・名前・名前の付け方をまねる事。
- 本番 D1 への migration（この task は、表を足しません）。
- 利用者が自分で合体させる画面（組み合わせを保存する所が、まだありません。設計書の 13 章）。

## 6. 止まって、本人に聞く事

- Agent の詳細で、カードと同じ分野が取れない時。
- 3.1 で、分野が変わる Agent が、全体の 1 割より多い時（言葉の選び方を、本人に見せてから進めます）。
- 動物の名前で、その言語で失礼・下品な意味になる物を見つけた時。
- 絵が、特定の他社のキャラクターに似て見える種を見つけた時（その種の番号と、写真を付けます）。

## 7. 報告の型

最後に「わかった事・やった事・次の事」を書きます。数（置き換えた場所の数、検査の件数、増えた大きさ、分野が変わった Agent の数）と、写真の場所と、確かめていない事を書きます。証拠の無い「完了」「公開」は書きません。
