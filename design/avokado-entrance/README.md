# avokado の入口ページ（下書き）

読む人は、会員制の集まりの会員と事務局です。並びは、① 大きい 1 文、② 何がしたいか、③ なぜか、④ 製品の全部、⑤ 声をかけてもらう所。決まりは作業票 `codex/tasks/364-avokado-entrance.md` と、審議の記録の R-noah-entrance-01〜09 にあります。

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

```sh
node design/avokado-entrance/slot.mjs set 014 "ここに新しい文"
node design/avokado-entrance/slot.mjs set 192 "連絡する" --href "<行き先>"
node design/avokado-entrance/slot.mjs set 015 "assets/why.webp" --alt "絵の説明"
node design/avokado-entrance/slot.mjs undo
```

文を替えると、新しい文は字のまま入ります。元の文にあったリンクと太字は、付きません。行き先は `https://`・`mailto:`・`#` で始めます。

**連絡先は、公開のリポジトリに書きません。**部品 191・192 に連絡先を入れるのは、ページを出す直前の、手元の写しだけにします。入れた後の `index.html`・`slots.json`・`history.json` を commit しません。

替わるのは、言った番号の部品だけです。`slots.json` の違いは 1 行です。1 つ前の形は `history.json` に残り、`undo` で戻せます。画像は、このフォルダの `assets/` に置きます。外の道筋は使えません。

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
