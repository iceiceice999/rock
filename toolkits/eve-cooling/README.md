# eve-cooling — 「冷える道」の最初の試しの道具（研究用）

[作業票 241](../../codex/tasks/241-eve-cooling-first-test.md) の手順の道具です。規約を読む部品（`lib/eve-part-terms.ts`）の 1 つの段で、小さいモデル（0.5B）＋段の差分が、今の部品のモデル（3B）に届くかを、部品自身の確かめで測ります。結果は [提案の 10 章](../../docs/eve-cooling-proposal-20261210.md) に書きます。

**本番の Eve・Noah・みんなの計算には、つながりません。** `lib/`・`app/` からこの道具を使う事はありません（`tests/eve-cooling-toolkit.test.mjs` が確かめます）。この道具は、同じ確かめで測るために、部品の関数を読むだけです。

使ってよい入力は、公開の規約の文だけです。本人やほかの人の仕事の結果は使いません。規約の文・返事・重み・結果は、Git に入らない `work/eve-cooling/` に置きます。

## 中身（使う順）

| ファイル | 役目 |
| --- | --- |
| `candidates.json` | 読みに行く頁の候補。種類ごとに上から順に、10 本そろうまで読む |
| `collect.mjs` | 規約の頁を集める。`robots.txt` が断る頁は読まない。もう一覧にある頁は読み直さない |
| `corpus.json` | 集めた頁の一覧（URL・種類・日時・文字数・SHA-256。規約の文は入れない） |
| `chunks.mjs` | 部品と同じ決まりで、かたまりに分ける。学習用と評価用は SHA-256 で分ける |
| `generate.py` | 手元のモデルに 1 回ずつ答えさせる。途中から続けられる |
| `make_train.mjs` | 基準（3B）の返事のうち、部品の確かめに通った項目だけを学習用の例にする。80 個より少なければ止まる |
| `train_step.py` | 段の差分（LoRA）を学習する。`accepted` は `null` のまま |
| `grade.mjs` | 保存した返事を、部品の確かめで採点する。モデルは呼ばない |

動かすコマンドは作業票に書いてあります。Python の準備は [eve-swarm の再現の手順](../eve-swarm/README.md) と同じです。proxy を通る環境では、`collect.mjs` の前に `NODE_USE_ENV_PROXY=1` を付けます。

`grade.mjs` は、評価用の返事が 1 つでも足りないと止まります。途中までを数える時だけ `--partial yes` を付けます。結果の `complete` が `false` の数は、全体の数として読みません。

`make_train.mjs` も、学習用の返事が 1 つでも足りないと止まり、`--partial yes` を付けた時だけ進みます。

`collect.mjs` は、1 頁取れるごとに `corpus.json` を書きます。今ある記録は変えません（文が手元に無い頁は、文だけを取り直し、中身が記録と違えば使いません）。転送先が https でない頁と、転送先の `robots.txt` が断る頁は飛ばします。

## 試験

```sh
node --experimental-strip-types --test tests/eve-cooling-toolkit.test.mjs
cd toolkits/eve-cooling && python -m unittest test_cooling.py -v
```
