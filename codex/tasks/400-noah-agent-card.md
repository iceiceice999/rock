# 400 — Agent のカード（X に貼ると出る絵・タグ・共有の文）【発案】

作成: 2026-12-25（Fable の発案。型と数字は、本人の確認待ち）。実装する人: Codex。設計の正本: [Agent のカードと紹介リンク](../../docs/noah/agent-card-and-referral-20261225.md) の 5 章と 6 章。見本と、見本を描いたコード: [docs/noah/assets/agent-card-20261225/](../../docs/noah/assets/agent-card-20261225/README.md)。先に要る物: 無い。

**設定 `NOAH_AGENT_CARD` は、既定で閉じる。開けるのは本人。** 閉じている間は、今のカード・今のタグ・今の共有の文が、1 字も変わらない事。

## なぜ

2026-12-25 18:19 の録音の言葉:「共有したときに他の SNS でしっかりカードとして表示されるようにしてくれたら」「名前があって棒があって」「そのまんまこのカードを押したらこのエージェントがつなげますよみたいな、視覚的に分かるように」「題名だけ入れて…何々エージェントみたいな感じで入れるよりは、もうこういう風を解決しますみたいな、分かりやすくやった方がつなげやすい」（「風」は「負」＝困りごと、と読んだ）。

今のカードは、白地に名前と説明だけ（[今の本番の絵](../../docs/noah/assets/agent-card-20261225/before-fitcard.png)）。X へ渡す文は、名前だけ。

だれの何が楽になるか: リンクを見た人は、何の困りごとを無くす Agent かが、1 枚で分かる。貼る人は、説明を自分で書かなくてよい。

## 読む物（この順）

1. この票。
2. 設計の 1 章（絵を見る）・5 章・6 章・12.3。
3. 見本の README と、`reference/` の `lib.mjs`・`types.mjs`（絵の置き場所・字の大きさ・色は、このコードが正）。
4. 今のコード: `app/api/noah/share-image/route.tsx`（36 行）、`lib/noah-agent-share-card.tsx`（16 行）、`lib/noah-agent-share.ts`（50 行）、`lib/noah-agent-share-server.ts`（13 行）、`components/noah-agent-share.tsx`（`node scripts/map.mjs outline` で行を見てから）、`tests/noah-agent-share.test.mjs`。
5. 使う関数: `lib/noah-detail-top.ts` の `noahDetailTopParam`・`noahDetailHolders`・`noahClip`・`noahDetailLine`、`lib/noah-ready-view.ts` の `noahPriceText`・`noahConnectButtonView`、`lib/noah-species.ts` の `noahSpeciesCharacter`・`noahSpeciesCharacterOf`、`lib/noah-pin-diagram.ts` の `noahPinColors`、`lib/noah-pins.ts` の `noahPinTopic`・`NOAH_PIN_TOPIC_LABELS`。

## 作る物

| 物 | 場所 |
| --- | --- |
| 太い字のフォント | `public/fonts/noah-noto-sans-jp-black.ttf`（`public/fonts/README.md` に 1 行） |
| 文節で折る道具 | 依存 `budoux@0.6.4`（Apache-2.0） |
| 通信しない式 | `lib/noah-agent-card.ts`（新しい） |
| 絵の部品（型 a〜d） | `lib/noah-agent-card-view.tsx`（新しい） |
| サーバーの読み手と設定 | `lib/noah-agent-card-server.ts`（新しい。`NOAH_AGENT_CARD` を読むのは、ここだけ） |
| 書いた言葉の入れ物（空で作る） | `data/noah-card-lines.json`（中身は作業票 401） |
| 入口の直し | `app/api/noah/share-image/route.tsx` |
| タグの直し | `lib/noah-agent-share.ts` の `noahAgentShareMetadata` |
| 共有の子画面の直し | `components/noah-agent-share.tsx` |
| 試験 | `tests/noah-agent-card.test.mjs`（新しい） |

## 手順（この順で。1 つ終えるごとにコミット）

1. **始める前に確かめる。** 最新の main から枝を切る。`node --experimental-strip-types --test tests/noah-agent-share.test.mjs` が通る。見本の README の命令で、見本の絵が出る（出ない時は、止まる条件へ）。
2. **太い字と BudouX を足す。**
   - 太い字は、今の細い字と同じ作り方で作る: `fonttools varLib.instancer NotoSansJP[wght].ttf wght=900 -o public/fonts/noah-noto-sans-jp-black.ttf`（元は `https://github.com/google/fonts/tree/main/ofl/notosansjp`。5.76MB になる）。`public/fonts/README.md` の Noto Sans JP の段に、太さ 900 の 1 文を足す。
   - `npm i budoux@0.6.4`。`package.json` の `dependencies` に入る事を確かめる。
3. **通信しない式を作る（`lib/noah-agent-card.ts`）。** env・fetch・D1 を読まない。下の物を出す。
   - `NoahAgentCardType = 'a' | 'b' | 'c' | 'd'`、`NOAH_AGENT_CARD_TYPES`、`NOAH_AGENT_CARD_DEFAULT`（初めは `'b'`。本人が選んだら替える）、`noahAgentCardParam(value)`（知らない値は null。`noahDetailTopParam` と同じ形）。
   - `noahCardWords(source, { line, partCard })`: 設計 5.4 の 3 段。返す物は `{ tier: 1 | 2 | 3, pain, give, get }`。`give` が無い時は「依頼」、`get` が無い時は「成果」。③ の「最初の 1 文」は、「。」まで。44 字を超える時だけ、44 字で切って「…」（`noahClip`）。② の左の札は、道具の 1 行の「を入れると、」の前が 14 字までの時だけ使う。
   - `noahCardFacts(source)`: 設計 5.6 の表の順で、札の一覧を返す。つないだ人は 10 以上の時だけ（定数 `NOAH_AGENT_CARD_HOLDERS_MIN = 10`）。
   - `noahCardPath(steps)`: 設計 5.7 の 1〜3。手本は `reference/lib.mjs` の `pathOf`。
   - `noahCardWrap(text, max)`・`noahCardFit(text, { boxWidth, maxLines, sizes })`・`noahCardOneLine(text, boxWidth, sizes)`: 手本は `reference/lib.mjs` の `wrap`・`fit` と、`reference/types.mjs` の `oneLine`。字の幅の数え方（全角 1、英数は細い）も、手本のまま。
   - `noahCardTitle`・`noahCardDescription`・`noahCardAlt`: 設計 6.1 の表。
   - `noahCardHash(model)`: 絵に出る言葉と数を、決まった順でつないだ文字から作る、英数 8 字。同じ中身なら、同じ字。
4. **絵の部品を作る（`lib/noah-agent-card-view.tsx`）。** `reference/types.mjs` の `typeA`〜`typeD` を、JSX に移す。置き場所・字の大きさ・色・折り方は、手本のまま。変えてよいのは、書き方（要素を作る関数 → JSX）だけ。satori は、子が 2 つ以上ある `div` に `display: flex` を求める。顔は、設計 5.8 の決め方で描く。
5. **サーバーの読み手を作る（`lib/noah-agent-card-server.ts`）。**
   - `noahAgentCardOpen()`: `NOAH_AGENT_CARD === 'on'` の時だけ true。
   - `publicNoahAgentCard(id)`: `lib/noah-agent-share-server.ts` の `publicNoahShareAgent` と同じ入口（`createIntakeStore(noahIntakeDependencies()).detail(id, null, false)`。公開の一覧が開いていて、`listed` の物だけ）で、カードに要る欄を取り出す。部品のカードは `data/noah-part-cards.json` の `server === id` の 1 件。書いた言葉は `data/noah-card-lines.json`（この票では、`{ "schema": "noah-card-lines/1", "asOf": "2026-12-25", "note": "作業票 401 が入れる。", "lines": {} }` を置くだけ）。
   - 同梱の写しは、サーバーだけで読む（`lib/noah-tool-plain-ja.ts` と同じ）。
6. **入口を直す（`app/api/noah/share-image/route.tsx`）。** 設計 5.10 のとおり。
   - `kind` が付いた時は、今のまま（1 行も変えない）。
   - `card` が付いた時、または設定が開いている時は、新しい絵。それ以外は、今の絵。
   - フォントは 2 つ（400 と 900）を、同じ名前 `Noah JP` で渡す。今の `shareFont()` と同じ作り（1 回読んだら持つ。失敗したら捨てる）。
   - 新しい絵で例外が出た時は、今の絵（`NoahAgentShareCard`。細い字 1 つ）で描き直す。それも駄目な時だけ、今の 503。
   - `pr=1` は、絵に PR の印を付けるだけ（作業票 402 が使う。この票では、印を描く所まで作る）。
   - `shape` は、`og` だけ受ける（`45`・`916` は作業票 404。知らない値は `og`）。
7. **タグを直す（`lib/noah-agent-share.ts`）。** `noahAgentShareMetadata(agent, card?)` にする。`card` が無い時は、今と 1 字も変わらない事（今ある試験が、そのまま通る）。`card` がある時は、設計 6.1 の表。呼ぶ側（詳細のページ `app/noah/ready/agent/page.tsx` の `generateMetadata`）は、設定が開いている時と、ページの URL に `card=a|b|c|d` が付いた時だけ、`card` を渡す。URL に `card` が付いた時は、絵の URL にも同じ `card` を付ける（本人が、開ける前に、X の下書きで型を見比べるため）。`canonical` と `og:url` には、`card` を入れない。
8. **共有の子画面を直す（`components/noah-agent-share.tsx`）。** 設定が開いている時だけ、次の 2 つ。
   - ひとことの欄（任意。140 字まで。44px 以上の高さ。ラベルつき）。X へ渡す文は「<ひとこと>（あれば、改行）<題>」。題は、タグの題と同じ文字。
   - X へ渡す住所。**先に、X の公式の Web Intent の頁を開いて、今の形（`intent/tweet` か `intent/post` か、引数の名前）を確かめる。** 公式の形に合わせる。確かめた日と頁の住所を、PR 本文に書く。
9. **押した先を合わせる。** 設定が開いていて、段 ① か ② の見出しがある時、詳細の上の箱（`components/noah-detail-top.tsx`）の説明の 1 行目に、カードの見出しと同じ 1 行を出す。段 ① の `give`・`get` がある時は、`noahDetailLine` へ渡す材料（今の `pin`）に、同じ言葉を渡す。新しい部品・新しいページは作らない。390px と 1280px で、設計 6.3 の条件（最初の画面に見える）を確かめる。
10. **試験を書く（`tests/noah-agent-card.test.mjs`）。** 下の「試験」。
11. **重さを測る。** 本番と同じ場所（preview。無ければ `wrangler dev`）で、同じ Agent の絵を 20 回続けて取り、失敗の数と、1 枚の時間を PR 本文に書く。失敗が 1 回でもある時は、設計 5.11 の第 2 案（太い字を絞り、**別の書体の名前**で渡す）に替えて、もう 1 回測る。
12. **見本と見比べる。** 実装した入口で、FitCard・IDPhoto.ai・Life Scenario・Pakki の型 a〜d を取り、見本の絵と並べた画像を 1 枚作って、PR に付ける。段 ①（見本の文）は本番に無いので、比べるのは `card-b-fitcard-today.png`（段 ②）と `card-b-lifescenario-plain.png`（段 ③ の形）。置き場所・字の大きさ・折れる所が同じ事を、目で確かめる。
13. **記録。** `npm run verify`。`CHANGELOG.md` の先頭に 1 行。`codex/tasks/00-index.md` の 400 の行に ✅ と PR 番号。年表の点（題「Agent ごとのカード」）の状態を `code` に直して `npm run timeline:sync`。

## 変えない事・やらない事

- `kind` 付きの絵（プロフィール・パッケージなど。`lib/noah-social-preview.ts`）。
- 今ある試験を、消さない・書き換えない。
- 作った数・星・口コミの数を、絵にもタグにも出さない。取れなかった数は、札ごと出さない。
- お礼・特典・ニューロンの量を、絵・題・説明に書かない。
- GitHub のカードの形を写さない。
- 紹介の番号（`r`）は、この票では扱わない（作業票 402）。
- 画面の文に、入金の約束を書かない（`scripts/check-noah-wording.mjs` が止める）。

## 止まる条件（ここで止めて、作業記録に書いて本人に渡す）

- 見本の README の命令で、見本と同じ絵が出ない。
- BudouX が、本番の作り（vinext・Workers）で動かない。字の間で折る形では、出さない（見本と変わるため）。
- 設計 5.11 の第 2 案でも、preview で絵が落ちる（第 3 案の R2 は、作りが変わるので、本人に聞く）。
- 詳細の入口の答えの形が、設計 4 章と違う。
- 本番の D1 に触る事になった（この票は、D1 を変えない）。

## 試験

`node --experimental-strip-types --test tests/noah-agent-card.test.mjs tests/noah-agent-share.test.mjs`

- 3 段: ① がある時は ①。① が無く部品のカードの `pain` がある時は ②。どちらも無い時は ③。提供者の説明が変わった ① は使わない（作業票 401 の読み手ができるまでは、① は「無い」で試す）。
- ③ の切り方: 1 文で 44 字まで → そのまま。1 文で 45 字 →「…」。「。」が無い説明。
- 札: つないだ人 9 → 出ない、10 → 出る。道具 0 → 出ない。入力 2 つ →「入力 2 つでつながる」。有料 → 金額。
- 棒: 工程 0 個 → 棒なし。道具が 5 個 →「Agent が動く」は 1 つ。`after` が 2 本に分かれる時 → 長い方。
- 折り方: 2 行の時に、行の長さの差が小さくなる所で折る。名前が 60 字 →「…」で 1 行。
- 題・説明・alt: 題にサイトの名前が無い。題は 60 字まで。`canonical` と `og:url` に `card`・`r`・`src` が無い。
- 印: 同じ中身 → 同じ 8 字。見出しが 1 字違う → 違う 8 字。
- 設定が閉: 絵・タグ・共有の文が、今と同じ（今ある試験が、直さずに通る）。絵の URL かページの URL に `card=b` が付いた時だけ、新しい絵と新しいタグ。
- 絵: 型 a〜d × 段 ①②③ で、例外が出ない。名前 60 字・見出し上限・工程 0・道具 0 でも、例外が出ない。
- 禁じる字: 絵に渡す文字の全部に、「ニューロン」「お礼」「特典」「もらえ」「稼げ」が無い。

## 合格の条件

設計 12.3 の「カード」「タグ」「押した先」「全部」の行。加えて、`npm run verify` が通る。

## 本人が見る所（開ける前）

1. 本番で、`https://avoado.si/api/noah/share-image?id=<ID>&v=3&card=a`（`b`・`c`・`d`）を開いて、型を選ぶ（設計 13 章の問い 1）。
2. 実機の X（iPhone と Android の 1 台ずつ）で、下書きに `https://avoado.si/noah/ready/agent?id=<ID>&card=b` を貼り、見出し・図・「接続」の印が、題の重なりに隠れない事を見る（投稿はしなくてよい）。X は、同じ URL の絵をしばらく持ち続ける。絵を直した後に見直す時は、`card` の後ろに `&t=2` のような印を足して、別の URL にする。
3. LINE・Slack・Discord・iMessage に 1 回ずつ貼って、題と絵を見る。

## 実装の記録（2026-12-29）

- 済んだ: 手順 1〜7・10・12。型 b の絵は、見本（`card-b-fitcard-today.png`・`card-b-lifescenario-plain.png`・`card-b-fitcard-pr.png`）と並べて、置き場所・字の大きさ・折れる所が同じ事を目で確かめた。
- 手順 2 で変えた所: BudouX を依存に足すと、使わない jsdom など 34 個のパッケージが一緒に入る。式と日本語の辞書だけを `lib/noah-phrase.ts`・`vendor/budoux/` に写した。628 の文で、元の道具と折れる所が全部同じ。太い字は、同じ版（2.004）・同じ字数の物を `@expo-google-fonts/noto-sans-jp` から取った。
- 見本と違う所: 長い文・多い工程・工程が無い時に、字が枠から出ないようにした（型 A の 2 行目・型 C の見出しと 2 行目・型 D の「…」・棒の中の名前）。
- 手順 8・9 も済んだ（2026-12-29）。設定が開いている時だけ、詳細の入口の返事に `shareCard` が付く。共有の子画面に「ひとこと」の欄（題と住所を合わせて X の字数に収まる長さまで。最大 140 字）が出て、X へ渡す文が「ひとこと＋題」になる。詳細の一番上の箱では、名前のすぐ下に、カードと同じ困りごとの 1 行が出る（日本語の画面だけ。書いた言葉か、部品のカードの困りごとがある Agent だけ）。
- X へ渡す住所は `https://x.com/intent/tweet`（引数は `text`・`url`）。2026-12-29 に [X の公式の頁](https://docs.x.com/x-for-websites/post-button/guides/web-intent)で確かめた。閉じている間は、今までの住所のまま。
- 残り: 手順 11（本番と同じ場所で 20 回描いて重さを測る。**これが済むまで、設定を開けない**）・本人が見る所。
