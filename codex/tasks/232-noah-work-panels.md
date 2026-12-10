# 232 — 作業の 1 コマ（仕事の進み具合を、漫画のコマで見せる）

設計は [docs/services/noah-work-panels.md](../../docs/services/noah-work-panels.md)。元は 2026-12-10 の音声メモ、決めた事は 2026-12-11（設計書の 4 章）。この票は、設計書の決まりを、Codex が順に作れる手順にした物です。設計書と食い違ったら設計書が勝ちます。

## 目的

組み合わせの仕事（パッケージの実行）の画面に、漫画のコマを足す。工程が 1 つ進むたびに 1 コマ増え、終わると全部のコマが 1 ページに並ぶ。今ある文字の進み具合は、消さない。

この票では、お金・通信・保存・モデルの呼び出しを、1 つも足しません。

## 見本（作る前に、3 つともブラウザで開いて見る）

- `design/references/components/noah-work-panel-progress.html`（途中。スマホの幅）
- `design/references/components/noah-work-panel-episode.html`（終わった後の 1 話）
- `design/references/components/noah-work-panel-characters.html`（キャラクターの土台 4 つ。SVG の `<symbol>` を、そのまま写して使う）

見本と、この票で作る物の違いは 3 つだけです。

1. 見本の吹き出しの文（「投稿を 7 本、読んだ！」など）は使わない。設計書の 2 章の表の文を使う。
2. 見本の腕・紙・札の絵は描かない。土台のキャラクター・吹き出し・擬音・札・背景だけを描く。
3. 見本の「5 秒のアニメーション（100 円）」のボタンは出さない。

## 今の状態（2026-12-11 に Claude が確かめた）

- 組み合わせの仕事の画面は `components/noah-package-run.tsx`。進み具合を出す所は、その中の関数 `RunPanel`（200 行目あたり）。`<output className={styles.runState} …>` の次に `<ol className={styles.steps}>` がある。
- 画面が持っている記録の形は、同じファイルの `NoahPackageRunView`（36 行目あたり）と `RunStep`（29 行目あたり）。使う欄は、`run.state`（running・waiting・succeeded・failed・stopped）、`run.current`、`run.steps[]` の `index`・`kind`（agent・person）・`role`・`state`（pending・running・waiting・succeeded・failed）・`agent`（`id` と `name`。無い時は `null`）。
- 役割の一覧は `lib/noah-need-concepts.ts` の `NOAH_CARD_ROLES`（gather・compare・explain・make・remind・act）。
- キャラクターの属性は `lib/noah-agent-character.ts` の `noahAgentCharacter({ id, name })`。返り値の `motif.kind`（human・robot・animal・object）と `color.hex` を使う。
- 文言は、`components/noah-package-run.tsx` の `T` と `useNoahLocale()` の `t` の型で出している。

## 手順（この順で。1 つ終えるごとにコミット）

### 1. 純粋な関数を書く（新しいファイル `lib/noah-work-panels.ts`。通信も保存もしない）

- `NOAH_PANEL_SCENES`: 設計書 2 章の表の 9 つ。各場面に `id`・`label`（札）・`bubble`（吹き出し）・`sfx`（擬音）を、日本語と英語で持たせる。日本語は表のとおり。英語は、札と吹き出しだけを短く訳し、擬音は空にする。残りの 4 言語は、今の i18n の型に合わせて足す（擬音は空）。
- `noahPanelScene(step, run)`: 次の順で 1 つ決める。
  1. `step.kind === 'person'` なら `owner`。
  2. `step.state === 'waiting'` で、`step.wait?.reason` が `confirm`・`input`・`connect` のどれかなら `owner`。
  3. `step.role` が `NOAH_CARD_ROLES` にあれば、その名前。
  4. それ以外は `make`。
- `noahWorkPanels(run)`: 次の形を返す。同じ `run` からは、いつも同じ結果を返す（時刻・乱数を使わない）。
  - `total`: `run.steps.length + 1`。
  - `panels`: 工程ごとに `{ index, scene, state, agent }`。`state` は、`step.state` が `succeeded` なら `done`、`run.current === step.index` で仕事が終わっていなければ `now`、`failed` なら `stopped`、それ以外は `next`。`agent` は `step.agent`（無ければ `null`）。
  - `final`: 仕事が `succeeded` なら `{ scene: 'done' }`、`failed` か `stopped` なら `{ scene: 'stopped' }`、それ以外は `null`。`agent` は、最後の `kind === 'agent'` の工程の `agent`。
  - `currentIndex`: 今のコマの番号（1 から）。終わっていれば `total`。
- `noahPanelLook(agent)`: `agent` があれば `noahAgentCharacter({ id: agent.id, name: agent.name })` を呼び、`{ base: motif.kind, hex: color.hex }` を返す。`agent` が `null` の時と、例外の時は `{ base: 'object', hex: '#9AA3AE' }`。
- この関数たちは、`step.output`・`step.attempts`・`step.label`・`run.title`・`run.error` を**読まない**。型でも受け取らない形にする（引数の型を、使う欄だけの型にする）。

### 2. 部品を書く（新しいファイル `components/noah-work-panels.tsx` と `components/noah-work-panels.module.css`）

- 見本の HTML の形と値（線の太さ 4、色 `#141414`・`#FFFFFF`・`#FFD84D`、点の網の背景、吹き出しの形、札の位置）を、CSS の module に写す。見本はインラインの style で書いてあるが、部品は module の class で書く。色は、今のデザインの値（`app/os-design-tokens.css` の `--os-` の変数）に同じ色があれば、そちらを使う。
- キャラクターは、見本の `<symbol>`（`panel-base-object`・`panel-base-robot`・`panel-base-animal`・`panel-base-human`・`panel-face`）を 1 回だけ置き、`<use>` で使う。色は `style={{ '--c': hex }}` で渡す。
- 背景は 3 つ（点の網・分野の色の薄い面・白）を、コマの番号を 3 で割った余りで順に使う。分野の色の薄い面は `color-mix(in srgb, var(--c) 14%, #FFFFFF)`。
- 仕事が終わっていない時: 今のコマを大きく 1 つ。その下に「n / 全 m コマ」の帯（済みは黒、今は分野の色、まだの分は枠だけ）。その下に、済んだコマを小さく並べる（スマホは 2 列）。
- 仕事が終わった時: 全部のコマを並べる（スマホは 1 列、PC は 2 列。最後のコマは 2 列分の幅）。最後のコマは集中線の背景（見本の `repeating-conic-gradient`）と、キャラクターが小さくはずむ動き（見本の `@keyframes hop`）。`prefers-reduced-motion: reduce` の時は動かさない。
- キャラクターの絵には `role="img"` と `aria-label`（「<札>の場面のキャラクター」）を付ける。吹き出しと擬音は、普通の文字として読める要素にする。擬音が空の言語では、擬音の要素を出さない。
- コマの中に、`run.title`・工程の名前・成果・エラーの文を出さない。

### 3. 画面に足す（`components/noah-package-run.tsx`）

`RunPanel` の中の `<output className={styles.runState} …>` と `<ol className={styles.steps}>` の間に、`<NoahWorkPanels run={run} />` を 1 行足す。他の行は変えない。今の `<ol>`（文字の進み具合）と、その下の操作は、そのまま残す。

### 4. 試験（`tests/noah-work-panels.test.mjs`）

少なくとも次を入れる。今ある試験は消さない・変えない。

- 役割 6 つが、それぞれの場面になる。役割が `null`・知らない文字の時は `make`。
- 本人の工程は `owner`。`waiting` で理由が `confirm` の時も `owner`。理由が `busy` の時は、役割の場面のまま。
- `total` が「工程の数 ＋ 1」。3 工程で 2 つ目が動いている時、`state` が `done`・`now`・`next`、`currentIndex` が 2、`final` が `null`。
- 仕事が `succeeded` の時、`final.scene` が `done`。`failed` と `stopped` の時は `stopped`。
- 同じ `run` で 2 回呼ぶと、同じ結果（`deepStrictEqual`）。
- `run.title`・`step.output.excerpt`・`step.label`・`run.error` に入れた目印の文字列（例: `SECRET-TEXT-123`）が、`noahWorkPanels` の返り値を JSON にした文字列の中に無い。
- `noahPanelLook(null)` が `{ base: 'object', hex: '#9AA3AE' }`。同じ `agent` で 2 回呼ぶと、同じ結果。
- 9 つの場面の全部に、日本語と英語の札と吹き出しがある。

### 5. 画面を確かめる

手元で画面を開き、組み合わせの仕事を 1 つ動かして（今ある試験用の仕事でよい）、390 px と 1280 px で見る。はみ出しと、44 px より小さい押す所が 0。見本の 2 枚と並べて、線の太さ・吹き出し・札の位置が合っている事。OS の「視差効果を減らす」をオンにして、最後のコマが動かない事。

### 6. 記録

`CHANGELOG.md` の先頭、`codex/tasks/00-index.md` の 232 の行、`docs/products/` の Noah の「新しい記録」。設計書の 1 章の Jev の合格条件を、試験で測った数にして PR 本文に書く。画面の写真（390 px と 1280 px）を PR に付ける。

## 触ってよい所・触らない所

- 触ってよい: 上に書いた新しいファイル 3 つ、`components/noah-package-run.tsx`（import と 1 行だけ）、i18n の文言、試験（足すだけ）、記録。
- 触らない: `lib/noah-package-run.ts`、`lib/noah-agent-character.ts`、Agent のカードの表紙と GIF の作り、課金と Wallet、D1 の移行（この票では表を作らない）、`design/references/` の見本。

## 止まる条件（ここで止めて、PR 本文に書いて本人に渡す）

- 見本の `<symbol>` が、今の画面の作り（React の部品）でそのまま使えない時。直し方を 2 つ書いて、本人に渡す。
- `RunPanel` の形が、この票の「今の状態」と違っていた時（違いを書いて、同じ意味の場所に足す）。

## 終わりの確かめ方

`npm run typecheck`、`npm run lint:product`、`node --test tests/noah-work-panels.test.mjs`、`npm test` が通る。手順 5 の確かめが全部通る。
