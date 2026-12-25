# 端末の LLM を測る道具（作業票 182）

同じ問いを、いくつかの機械の同じモデルに聞きます。そして、答えの一致（E1）、偽の答えを見つけられるか（E2）、速さと電力（E3）を数えます。結果は [結果の文書](../../docs/noah/compute-pool-llm-lot-results.md) に書きます。

この道具は、みんなの計算に仕事を足しません。モデルをダウンロードしません。呼び先は、手元の `127.0.0.1` だけです。本物の llama.cpp では、まだ動かしていません。最初の 1 回は、返事の形が合うかも確かめてください。

## ファイル

| ファイル | 中身 |
| --- | --- |
| `questions.jsonl` | 問い 200 本。言い換え 100 本（答えは 200 トークンまで）、採点 50 本と抜き出し 50 本（50 トークンまで）。材料は、棚で公開している道具の説明だけ |
| `build-questions.mjs` | 問いを作る。測り始めた後は、作り直さない |
| `bench.mjs` | E1〜E3 の計算と、表 |
| `llama.mjs` | モデルのハッシュの照合と、llama.cpp の呼び出し |
| `cli.mjs` | 下のコマンド |
| `results/` | 測った記録を置く所。まだ無い |

## 用意する物

- `qwen2.5:1.5b`（スマホとパソコン）と `qwen3:4b`（パソコン）。Ollama で入れた物の、manifest のファイルと、重みのファイルの 2 つを使います。`lib/noah-model-catalog.mjs` の `digest` は manifest のハッシュで、重みのハッシュは manifest の中にあります。どちらかが合わなければ、道具は止まります。
- 版を固定した llama.cpp。全部の機械で同じ版を使います。

重みのファイルは、Git に入れません。

## 動かし方

CPU だけで測る時は `-ngl 0` を付けます。GPU で測る時は、全部の層を GPU に載せます。

```
llama-server -m <重み> --host 127.0.0.1 --port 8080 -np 1 -ngl 0 --jinja
```

別の画面で、リポジトリの一番上から動かします。

```
D=toolkits/noah-llm-lot-bench; mkdir -p $D/results

# 1. 答えを出す（機械ごと。同じ機械は 2 回）
node $D/cli.mjs run --model qwen2.5:1.5b --manifest <manifest> --gguf <重み> \
  --machine "<機種の名前>" --group linux-cpu --compute cpu --out $D/results/linux-1.jsonl

# 2. 偽の答えを出す（別のモデル、別の量子化）
node $D/cli.mjs run --role fake-other-quant --model <名前> --gguf <重み> --gguf-sha256 <配布元の値> \
  --machine "<機種の名前>" --group linux-cpu --compute cpu --out $D/results/fake-quant.jsonl

# 3. 検算する。--reference は、検算する機械が自分で出した答え
node $D/cli.mjs recheck --model qwen2.5:1.5b --manifest <manifest> --gguf <重み> \
  --reference $D/results/linux-1.jsonl --claims $D/results/mac-1.jsonl --out $D/results/check-mac.jsonl
#    偽の答えの記録も、同じ形で --claims に渡す。途中を差し替えた偽の答えは --claims swapped

# 4. 結果の文書の表を作り直す
node $D/cli.mjs table --write
```

- `--group` は `linux-cpu`・`mac-cpu`・`mac-gpu`・`android` のどれかです。
- `--role` の偽の答えは `fake-other-model` と `fake-other-quant` です。
- `--machine` には機種の名前だけを書きます。記録は公開されるので、人の名前や端末の番号を書きません。
- Android の実機では、端末の中の llama.cpp を `adb forward tcp:8080 tcp:8080` でつなぎます。重みのファイルは、照合のために、パソコンの同じ場所にも要ります。道具は llama.cpp が言うファイルの場所と比べるので、端末とパソコンで場所が違うと止まります。この照合の直し方は、実機で測る時に決めます。
- 電力は、電力計で測った時だけ、`--power-wh <全体の Wh> --meter "<電力計の名前>"` を付けます。

## 数え方

- **E1**: トークンの番号の列と終わり方が、全部同じ問いの割合です。
- **E2**: 検算する機械が、答えの各位置で「1 位の語との差」を見ます。通す幅は、番号が偶数の問いで、本物なのに不一致だった例の一番大きい差です。正しい答えが落ちた割合は、番号が奇数の問いで数えます。幅を決めた例と、確かめる例を分けるためです。
- **E3**: 1 秒のトークン数と、1 ロットの秒です。問いを読む時間も入ります。
- 1 位から 20 位まで（候補）を見ます。20 位に入らない語があれば、その答えは落ちます。
- 作り物の答えは、結果の表に入れられません。

## 試験

```
node --experimental-strip-types --test tests/noah-compute-llm-measure.test.mjs
```
