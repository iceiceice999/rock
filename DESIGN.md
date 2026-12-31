---
name: Noah と Eve
description: 頼むと、Agent が仕事をして、成果が届く場所。黒い地に、ポップな絵と、オレンジ 1 色。
colors:
  brand: "#f47b20"
  action: "#a14206"
  on-action: "#ffffff"
  dark-ground: "#080808"
  dark-panel: "#171719"
  dark-raised: "#242427"
  dark-line: "#3b3b41"
  dark-text: "#f4f4f5"
  dark-muted: "#b6b6c0"
  dark-link: "#ffb779"
  dark-danger: "#ffb4ab"
  dark-success: "#9cdbb1"
  dark-warning: "#f4d18b"
  light-ground: "#ffffff"
  light-raised: "#f2f2f7"
  light-line: "#e8e5ee"
  light-text: "#202024"
  light-muted: "#62626a"
  light-link: "#a14206"
  light-danger: "#b42318"
  light-success: "#176d51"
  light-warning: "#80520c"
typography:
  caption: { fontSize: "11px", fontWeight: 400, lineHeight: 1.4 }
  note: { fontSize: "13px", fontWeight: 400, lineHeight: 1.6 }
  sub: { fontSize: "15px", fontWeight: 400, lineHeight: 1.6 }
  body: { fontSize: "17px", fontWeight: 600, lineHeight: 1.5 }
  title: { fontSize: "22px", fontWeight: 600, lineHeight: 1.35 }
  heading: { fontSize: "28px", fontWeight: 700, lineHeight: 1.3 }
  large: { fontSize: "34px", fontWeight: 700, lineHeight: 1.2 }
rounded:
  hairline: "2px"
  bar: "3px"
  tail: "4px"
  control: "8px"
  card: "12px"
  sheet: "20px"
  pill: "999px"
spacing:
  "1": "4px"
  "2": "8px"
  "3": "12px"
  "4": "16px"
  "5": "24px"
  "6": "32px"
  "7": "48px"
  "8": "64px"
components:
  button-primary: { backgroundColor: "{colors.action}", textColor: "{colors.on-action}", rounded: "{rounded.card}", padding: "12px 16px", height: "44px" }
  card: { backgroundColor: "{colors.dark-panel}", textColor: "{colors.dark-text}", rounded: "{rounded.sheet}", padding: "16px" }
---

# Design System: Noah と Eve

この 1 枚が、Noah と Eve の画面の見た目の決まり（2026-12-27）。画面を作る前に読む。数字の元は [data/noah-design-scale.json](data/noah-design-scale.json) で、`npm run noah:design:check` が全部の画面の CSS を調べる。ここに無い大きさを書くと、検査が止める。`npm run noah:design:fix` が、いちばん近い段へ直す。

決まりがぶつかった時は、上の物が勝つ。

1. 本人（ノエル）が決めた事（[決定の記録](docs/structure/07-decisions-from-minutes.md)、[参照ライブラリ](design/references/README.md)）
2. この 1 枚
3. Apple の Human Interface Guidelines（主軸。ほかの会社の規格は混ぜない）
4. 外の道具の決まり（どれを使い、どれを使わないかは [道具の記録](docs/noah/design-tools-20261227.md)）

## Overview

主役は、Agent の絵と、届いた成果。画面の枠は静かにして、絵だけがポップに見えるようにする。暗い表示が初期設定で、明るい表示も選べる。どちらでも同じ組の色を使う。

- 1 画面に、強い色の押す所は 1 つ。
- 説明の前に、絵と結果を置く。
- 飾りの英語ラベル・光る影・グラデーションの字を足さない。

## Colors

色は 1 つの仲間だけ。操作と印はオレンジ（2026-11-23 の本人決定）。紫と黄緑を操作の色に使わない。分野の色・ピンの図解・キャラクターの色は絵の一部なので、この決まりの外。

Support Studio だけは、候補の変化を知らせる文言の背後に低い不透明度の静かな多色の光を置き、右上のオレンジの花に細い多色の外周を添えてよい。暗い表示と明るい表示の両方で使い、オレンジの花・操作のオレンジ・残量の円は変えない。これは状態表現だけで、点滅、赤、数字のバッジ、常時動く背景、既読後の理由のない再点灯は禁止し、動きを減らす設定では静的な色差だけを残す。

画面には、色の番号ではなく、次の名前を書く。明るい・暗いの両方の値が `components/noah-service-shell.module.css` にある。

| 名前 | 使う所 |
| --- | --- |
| `--noah-theme-text` / `--noah-theme-muted` | 字 / 補足の字 |
| `--noah-theme-panel` / `--noah-theme-raised` / `--noah-theme-line` | 面 / 一段明るい面 / 細い線 |
| `--noah-theme-link` | リンク、選んでいる印、オレンジの字 |
| `--noah-action` と `--noah-on-action` | 主の押す所の面と、その上の字 |
| `--noah-soft` と `--noah-ink` | 小さい札の面と、その上の字 |
| `--noah-theme-danger` / `-success` / `-warning` | 誤り / できた / 注意 |

- 固定の色を、字だけ・面だけに書かない。片方だけ表示の切り替えについて行き、白い地に白い字になる。
- 名前は上の表の物だけを使う。無い名前（`--os-surface`、`--noah-theme-bg` など）は、予備の色が出てしまう。検査が止める。
- 字と地の明るさの差は 4.5 以上（22px 以上の太い字は 3 以上）。`npm run noah:contrast:check -- <URL>` が、全部の画面を両方の表示で測る。

## Typography

書体は端末の物（`-apple-system`、日本語は Hiragino）。大きさは Apple の文字の段から選んだ 7 つだけ。

| 段 | 大きさ | Apple の名前 | 使う所 |
| --- | --- | --- | --- |
| caption | 11 | Caption 2 | いちばん小さい字。これより小さくしない |
| note | 13 | Footnote | 補足、印、日付 |
| sub | 15 | Subheadline | 説明の文、ボタン |
| body | 17 | Body・Headline | 本文、カードの題、入力欄 |
| title | 22 | Title 2 | 節の見出し |
| heading | 28 | Title 1 | 画面の見出し（スマホ） |
| large | 34 | Large Title | 画面の見出し（PC） |

- 頁に 1 つの大見出しと、金額だけは、34 より大きくしてよい（8 の倍数）。
- 高齢の人が使う大きい表示（詐欺から守る画面の「仕事の画面」）だけは、本文とボタンの字を 18px にする。
- 太さは 400・500・600・700 の 4 つ。
- 小さいラベルの字の間を広げない（0.05em まで）。見出しの上に、飾りの小さいラベルを置かない。「運営だけ」「版の番号」のような事実は置いてよい。
- 見出しは文節で折り返す。文は、最後の行に 1〜2 字だけ残さない（殻が決めている）。

## Layout

余白は 8 段だけ。4・8・12・16・24・32・48・64。

| 段 | 使う所 |
| --- | --- |
| 4 | 字と印の間 |
| 8 | 同じまとまりの中 |
| 12 | 押す所の中、短い一覧の行の間 |
| 16 | カードの中、スマホの画面の左右 |
| 24 | PC の画面の左右、まとまりの間 |
| 32 | 節の中の大きい区切り |
| 48 | 節と節の間 |
| 64 | 頁の大きい区切り |

- 関係の近い物は近く、違う話は遠く。同じ余白を並べ続けない。
- 68px より大きい余白（固定のバーを避ける下の余白など）と、重なる部品をよける片側の余白は、8 の倍数。
- 押す所は 44px 以上。横にはみ出さない。スマホ 390px と PC 1280px の両方で見る。

## Elevation & Depth

影を使わない。奥行きは、面の明るさの 3 段（地・面・一段明るい面）と、細い線で出す。浮いているメニューとダイアログだけ、薄い影を 1 つ付けてよい。色の付いた影（光）は使わない。

## Shapes

角は 4 段だけ。8（入力欄・小さい印）、12（ボタン・カード）、20（大きいカード・下から出る面・ダイアログ）、999（丸い札）。0 と、円の 50% は使ってよい。吹き出しだけ、4px のとがった角を 1 つ持ってよい。

角の丸い箱の片側だけに、太い線を付けない。全部の辺を同じ細い線にして、色で伝える。色だけで伝えず、文も置く。

## Components

- **主のボタン** オレンジの面（`--noah-action`）に白い字、高さ 44px 以上、角 12px。押すと少し縮む（`components/noah-interaction.module.css`）。
- **副のボタン** 面の色のまま、細い線 1 本。
- **カード** 面と細い線。角 20px、中は 16px。カードの中にカードを入れない。
- **頼んだ仕事の 1 行** `components/noah-run-line.tsx`。印・今の状態・時間を 1 行で見せる。動いている間は時計が進み、終わったら、かかった時間で止まる。
- **素材** 方舟の名前がついた所（Ark・Cabin）と、まだ空のボードの表紙には、甲板の板（`public/noah/ark-planks.webp`）を敷く。写真ではなく、木の育ち方を計算して作った絵。ほかの所には敷かない。

動きは、何かを伝える時だけ付ける。押した手ごたえは 100〜160ms、面の出入りは 300ms まで。出る時は速く始まってゆっくり止まる。`transform` と `opacity` だけを動かす。「ぽよん」はピンの図解とキャラクターだけ（2026-11-24 の本人決定）。端末が「動きを減らす」の時は、動かさずに結果だけを見せる。

## Do's and Don'ts

- **Do** 今ある部品と、この表の名前を使う。無い物が要る時は、先にこの 1 枚を直す。
- **Do** 作った後、`npm run noah:design:check` と、前後の写真で確かめる。
- **Don't** 「かっこよく」「プレミアムに」だけで画面を頼まない。段と名前で頼む。
- **Don't** 昭和の画面・漫画のコマ・ピンの図解・映画の場面・トラのゲーム・Apple と Google のボタンに、この段を当てない。例外と理由は `data/noah-design-scale.json` の `exceptions` にある。
