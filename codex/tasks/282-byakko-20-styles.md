# 282 — 白虎の絵を 20 の絵柄で作る。Eve の絵を 3 つ作る（Codex）

作成: 2026-12-13（Claude Fable 5.2）。Mac の Codex への作業票です。

本人の指示（2026-12-13 18:54）:「うん白虎、デザイン考えてからcodexで作って２０案バカかっこいいやつ色々絵柄」「あとeveのキャラ考えて」。

読む順: この 1 枚 → [白虎と Eve のキャラクター](../../docs/noah/byakko-and-eve-character-20261213.md)（全部読む。1.2 の「変えない 5 つの印」と、1.3 の 20 の絵柄の表、2.2 の Eve の案）。

## 1. 作る物

1. 白虎の絵 20 枚。設計書 1.3 の表の 1 番〜20 番を、1 枚ずつ。全部、違う絵柄にする。同じ型を 2 回使わない。
2. Eve の絵 3 枚。絵柄は「線画（白黒＋朱色の糸だけ色）」「ドット絵（32 × 32）」「平らな色のイラスト」。
3. 見比べる 1 ページ。23 枚を、番号と絵柄の名前を付けて並べた HTML。

## 2. 置き場所と名前

- 絵: `design/noah-mascot/byakko/NN-<英語の短い名前>.png`（例: `01-pixel.png`、`15-sukajan.png`）。コードで描く物（1・4・12・20 番）は `.svg` か `.txt` も一緒に置く。
- Eve: `design/noah-mascot/eve/01-line.png`・`02-pixel.png`・`03-flat.png`。
- 見比べるページ: `design/noah-mascot/index.html`。外の物を読み込まない。スマホの幅（390 px）で 2 列、PC（1280 px）で 5 列。
- `design/noah-mascot/README.md` に、絵ごとに「絵柄・作った道具・使った指示の文（全文）・作った日」を書く。

## 3. 絵の決まり（全部の絵で守る）

- 設計書 1.2 の 5 つの印を、全部入れる。体は白、しまは黒、額に横 3 本の「三」、目はオレンジ（`#f47b20`）、しっぽは波の形に巻く、耳は丸い、牙は出さない。
- 色は、白・黒・オレンジの 3 つを中心にする。10 番（レコードの絵）と 19 番（金と黒）だけは、絵柄に要る色を足してよい。
- 白虎は 1 体だけ。全身。正方形（1:1）。背景は、1 色か透明。
- 文字・ロゴ・透かし・サインを入れない。
- ほかの会社のキャラクター、生きている作家の名前を、指示の文に入れない。「〜風」は、時代や技法の名前で書く（例: 「江戸の木版画」「1980 年代のエアブラシ」）。
- 指示の文は英語で書く。型は次のとおり。`<絵柄の説明>, a white tiger mascot, full body, three horizontal black strokes on the forehead, round ears, orange eyes (#f47b20), black stripes, tail curled like a wave with the tip pointing up, closed mouth with a slight smile, no fangs, simple iconic silhouette, plain background, no text, no logo, square 1:1`。
- Eve の絵の指示の型: `<絵柄の説明>, a young adult woman in her twenties, platinum hair between gold and silver, shoulder length, wearing work coveralls, holding a loop of vermilion thread between both hands in a cat's cradle diamond shape, calm expression, simple iconic silhouette, colors limited to platinum, vermilion and black, plain background, no text, no logo, square 1:1`。こどもに見える絵は使わない。

## 4. 道具

- 1・4・12・20 番は、コードで描く。1 番は 24 × 24 の点の絵（今の点のトラ `lib/noah-character.ts` と同じ作り方で、配列で持つ）。4 番と 12 番は SVG。20 番は、半角と全角の文字だけで、横 40 字 × 縦 20 行以内。
- ほかの 16 枚と Eve の 2 枚は、絵を作る AI を使う。Mac で使える Higgsfield を使う。アカウントは、本人が 2026-12-11 に示した `deconstructivistshrimp1828`。アイデアを見る段階なので、一番低い画質・解像度にする。1 枚につき、作り直しは 3 回まで。
- Higgsfield が使えない時は、止めずに、コードで描ける 4 枚と見比べるページを先に仕上げ、残りは「道具が無くて作れなかった」と README と PR 本文に書く。

## 5. する事（この順）

1. 最新の `origin/main` から枝 `codex/noah-byakko-20-styles-20261213` を切る。
2. コードで描く 4 枚を作る。5 つの印が入っているか、1 枚ずつ目で確かめる。
3. 絵を作る AI で 16 枚と Eve の絵を作る。5 つの印が入っていない絵は、作り直す（3 回まで）。3 回で入らない時は、一番近い絵を置き、足りない印を README に書く。
4. 見比べるページと README を作る。390 px と 1280 px で開いて、はみ出しが無い事を確かめる。
5. `CHANGELOG.md` の先頭に 1 行。`codex/tasks/00-index.md` の 282 の行に ✅ と PR 番号。
6. PR を開く。自動検査が通ったら、merge で main に入れる。
7. 本人に、見比べるページの場所を知らせる。本人が 1 つ選んだら、作業票 288（トラを白虎に替える）に進む。

## 6. 守る事

- commit の author は `noellesugar99 <noellesugar99@users.noreply.github.com>`。
- 本番の画面のコード（`components/`・`lib/`・`app/`）は、この作業票では変えない。絵と、`design/noah-mascot/` の中だけ。
- 絵を、たまごやパズルの中身として登録するのは、作業票 281 の後の仕事。ここではしない。

## 7. 終わったと言える条件

- `design/noah-mascot/` に、白虎 20 枚（または、作れなかった理由つきの数）と Eve 3 枚と、見比べるページがある。
- 20 枚が全部、違う絵柄である。5 つの印の有無を、README の表に絵ごとに書いてある。
- PR が main に入っている。
