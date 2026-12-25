# Agent のカードの見本（2026-12-25）

[Agent のカードと紹介リンクの設計書](../../agent-card-and-referral-20261225.md)の見本です。絵は全部、実在の Agent 4 つの、2026-12-25 の本番の数で描きました。描く道具は、本番のカードと同じ satori 0.16.0 と @resvg/resvg-wasm 2.4.0 です。

**絵の中の「困りごとの 1 行」と、矢印の札（入れる物・返る物）は、この設計のために Claude が書いた見本の文です。本番には、まだありません。** 根拠にした元の文は `reference/data.mjs` の `source` に書いてあります。`-today` と `-plain` が付く絵は、本番に今ある文だけで描いた物です。

## 絵

| ファイル | 中身 |
| --- | --- |
| `board-1-types.png` | 同じ Agent（FitCard）で、型 A〜D を並べた物 |
| `board-2-agents.png` | 型 B を 4 つの Agent で。今の本番のカード。紹介リンクの時の「PR」の印 |
| `board-3-places.png` | X のタイムラインでの重なりの再現図（X の画面の写しではない）と、インスタ用の縦の絵 2 つ（案） |
| `board-4-words.png` | 書いた言葉がある時（①）、今ある「困りごと」で描く時（②）、どちらも無い時（③） |
| `board-5-type-a.png` | 型 A を 4 つの Agent で（色は Agent の顔から決まる） |
| `card-<型>-<Agent>.png` | 1 枚ずつの絵（1200×630）。`-pr` は紹介リンクの時、`-today` は段 ②、`-plain` は段 ③ |
| `insta-45-fitcard.png`・`insta-916-fitcard.png` | インスタのフィード（1080×1350）とストーリーズ（1080×1920）の案 |
| `xsim-b-358.png` | 型 B に、X のタイトルの重なりを再現した図（幅 358px） |
| `before-fitcard.png` | 今の本番のカード（2026-12-25 に `https://avoado.si/api/noah/share-image?id=mcp-registry%3Aai.fitcard%2Ffitcard&v=2` から取った物） |

絵のファイルは、容量を小さくするために、色を 256 にまとめてあります。

## 描き直す時（`reference/`）

`reference/` は、見本を描いた時のコードです。**製品のコードではありません。** [作業票 400](../../../../codex/tasks/400-noah-agent-card.md) で `lib/` へ移す時の手本です。リポジトリの本物の関数（顔 `lib/noah-species.ts`・色 `lib/noah-pin-diagram.ts`・分野の名前 `lib/noah-pins.ts`）を、そのまま読みます。

要る物は 3 つです。

1. `npm ci`（satori と @resvg/resvg-wasm が入る）。
2. BudouX（日本語を文節で折る道具。Apache-2.0）。`npm i --no-save budoux@0.6.4`。入っていない時は、字の間で折るので、見本と折れる所が変わります。
3. 太い字のフォント（Noto Sans JP の太さ 900）。作業票 400 が `public/fonts/noah-noto-sans-jp-black.ttf` を足すまでは、下の命令で作って、場所を `NOAH_CARD_BLACK_FONT` で渡します。無い時は、細い字だけで描きます。

```sh
# 太い字のフォントを作る（Google Fonts の Noto Sans JP の可変フォントから、太さ 900 を取り出す。SIL Open Font License 1.1）
pip install fonttools
curl -L -o /tmp/NotoSansJP-wght.ttf 'https://github.com/google/fonts/raw/main/ofl/notosansjp/NotoSansJP%5Bwght%5D.ttf'
fonttools varLib.instancer /tmp/NotoSansJP-wght.ttf wght=900 -o /tmp/noah-noto-sans-jp-black.ttf

# 描く（出力は、今いるフォルダの card-out/。場所は CARD_OUT で変えられる）
export NOAH_CARD_BLACK_FONT=/tmp/noah-noto-sans-jp-black.ttf
R=docs/noah/assets/agent-card-20261225/reference
node --experimental-strip-types $R/render.mjs all all            # 型 a〜d × Agent 4 つ（見本の文がある時）
node --experimental-strip-types $R/render.mjs b fitcard pr        # 紹介リンクの時（PR の印）
node --experimental-strip-types $R/today.mjs fitcard idphoto      # 段 ②（今ある「困りごと」で描く）
node --experimental-strip-types $R/fallback.mjs lifescenario      # 段 ③（説明の最初の 1 文で描く）
node --experimental-strip-types $R/insta.mjs fitcard              # インスタ用の縦の絵
node $R/xsim.cjs card-out/xsim-b-358.png card-out/card-b-fitcard.png "FitCard：ネットで買うシャツ、どのサイズか迷う" 358   # X の重なりの再現図（Playwright が要る）
```

| ファイル | 中身 |
| --- | --- |
| `lib.mjs` | 要素を作る・字の幅を測る・文節で折る（`wrap`・`fit`）・顔を描く（`character`・`faceTile`）・成果までの工程を作る（`pathOf`）・描く（`render`） |
| `types.mjs` | 型 A〜D の絵（`typeA`〜`typeD`）と、事実の札（`facts`）・1 行に収める（`oneLine`） |
| `data.mjs`・`data/*.json` | 4 つの Agent の、本番の入口（`/api/noah/intake`）の答えの写し（使う欄だけ）と、見本の文 |
| `render.mjs`・`today.mjs`・`fallback.mjs`・`insta.mjs`・`xsim.cjs` | 上の命令の入口 |

2026-12-25 に、この置き場所から動く事を確かめました（Node 22。フォント 2 つで、2 枚目からは 1 枚 0.2〜0.5 秒）。
