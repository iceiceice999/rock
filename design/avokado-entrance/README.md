# avokado の入口ページ（下書き）

読む人は、HVMC の会員と事務局です。並びは、① 大きい 1 文、② 何がしたいか、③ なぜか、④ 製品の全部、⑤ 声をかけてもらう所。決まりは作業票 `codex/tasks/362-avokado-entrance.md` と、審議の記録の R-noah-entrance-01〜09 にあります。

今は下書きです。手本のページと本人の画面収録を、まだ見ていません。動きの表の最後の行が「まだ」で、仮の部品が 5 個あります。だから、完成とは呼びません。

## ファイル

| ファイル | 中身 |
| --- | --- |
| `index.html` | ページの本体。1 枚で動く。部品には番号（`data-slot`）が付いている |
| `slots.json` | 部品の表。部品 1 個に 1 行 |
| `motion.json` | 動きの表。1 行に 1 つ。「入れた」「まだ」が付く |
| `content-map.json` | README の項目と、入れた部品の番号の表 |
| `assets.json` | 素材の表。本人に頼む物には、貼れる指示の文がある |
| `release.json` | 見せる範囲。変えるのは本人 |
| `slot.mjs`・`check.mjs` | 部品を替える道具と、公開の前の検査 |

## 見る

`index.html` をブラウザで開きます。右下の「番号を出す」を押すと、部品の番号が出ます。

## 部品を 1 個替える

番号は、箱の番号（`S-01`〜`S-24`）に枝番を足した形です。例えば `S-14-3` は、箱 `S-14` の上から 3 個目の部品です。ページの中では `data-part` に書いてあります。

```sh
node design/avokado-entrance/slot.mjs set S-14                 # 箱の中の部品の一覧を見る（替えない）
node design/avokado-entrance/slot.mjs set S-14-3 "ここに新しい文"
node design/avokado-entrance/slot.mjs set S-05-5 "Noahを開く" --href "https://example.com/"
node design/avokado-entrance/slot.mjs set S-14-1 "img/new.webp" --alt "絵の説明"
node design/avokado-entrance/slot.mjs set S-04-15 "img/new.mp4" --still "img/new.webp" --alt "映像の説明"
node design/avokado-entrance/slot.mjs undo
```

- 替わるのは、言った番号の部品だけです。`slots.json` の違いは 1 行です。替えた部品は「替えた」が付き、「仮」が外れます。
- 箱の番号だけを言うと、部品が 1 個の箱ならそれを替えます。2 個以上の箱では、一覧を出して止まります。
- 文は、字のまま入ります。元の文にあったリンク・太字・改行の位置は、付きません。
- 文の中に別の部品がある時は、表に `{S-05-2}` のように出ます。ふつうに文だけを言えば、中の部品はそのまま残ります。文が 2 つに分かれている時（例: `月{S-17-11}円`）は、中の番号も書きます。`{印}` は、押す所の「+」です。
- 行き先は `https://` か `#` で始めます。画像と動画の道筋は `img/` の下だけです。動画は `.mp4` です。
- 1 つ前の形は `history.json` に残り、`undo` で 1 つずつ戻せます。
- 操作は同時に 1 つだけです。書いている途中で切れた時は、次の操作が残りを書き終えます。

**連絡先は、公開のリポジトリに書きません。**連絡先の部品（`S-20-11`）は、ここでは替えられません。`mailto:` とメールアドレスも断ります。ページを出す直前に、リポジトリの外の写しにだけ入れます。

```sh
node design/avokado-entrance/slot.mjs set S-20-11 "<連絡先>" --local <リポジトリの外の index.html>
```

ページと表が合っているかは、`rebuild --check` で確かめます。違う番号が出ます。ページを手で直した後は、`rebuild` で表を作り直します。

```sh
node design/avokado-entrance/slot.mjs rebuild --check
node design/avokado-entrance/slot.mjs rebuild
```

仮の部品の数は、`status` に出ます。ページでは、右下の「番号」を押した時にだけ出ます。

## 検査

```sh
node design/avokado-entrance/slot.mjs status
node --experimental-strip-types --test tests/avokado-entrance.test.mjs
```

`status` は、仮の部品・「まだ」の動き・まだ見ていない手本・外から読み込む物・載せない文を数えます。全部が 0 になるまで、ページは本人だけが見られる形のままにします。

## 1 枚で配れる形にする

```sh
node design/avokado-entrance/slot.mjs bundle <書き出す先.html>
```

画像を中へ入れた 1 枚を書き出します。映像のコマ（部品 004）を中へ入れる事は、まだできません。検査が通っていない間は、下書きの版しか作れません。出すのも、見せる範囲を変えるのも、本人です。
