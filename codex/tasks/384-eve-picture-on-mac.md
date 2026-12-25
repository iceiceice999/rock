# 384 — 本物の Mac に絵の口を立てて、絵の仕事を一周させる

作成: 2026-12-25（Fable）。実装する人: Codex（本人の Mac の上で）。先に要る物: [作業票 382](382-eve-picture-work.md)（main に入っている事）。設計: [設計して渡す Eve](../../docs/noah/eve-design-and-handoff-20261225.md) の 5.4。

「絵の口」は、この Mac の中（`127.0.0.1`）で、絵のモデルが待っている入口の事です。Eve は、そこへ指示文を送り、PNG を受け取ります。

## なぜ

本人の答え（2026-12-25 17:25）。問 1「絵を作るモデルはどれですか」に、「調べてたして」。Eve の側（指示文を書く・口へ送る・絵を確かめて保存する）は、382 で作り、偽物の口で試験した。本物のモデルでは、まだ 1 枚も作っていない。確かめていないのは次の 5 つ。

1. 道具（stable-diffusion.cpp の `sd-server`）が、この Mac でビルドできて、`POST /v1/images/generations` に答えるか。
2. 候補のモデルが、この Mac のメモリで動くか。1 枚に何秒かかるか。
3. 返ってくる絵が PNG で、頼んだ大きさか。
4. ネットを切っても動くか。
5. 設計の席（端末の Qwen）が、絵の要る目標で、絵の担当を置けるか。

## 調べて分かっている事（2026-12-25。Fable と調査役が読んだ。動かしてはいない）

| 物 | 分かっている事 | 出どころ |
| --- | --- | --- |
| FLUX.2 [klein] 4B（第 1 候補） | Black Forest Labs。2026-01-15 公開。重みは Apache 2.0（4B だけ。9B は商用不可）。4 ステップ。目安は約 8GB | <https://github.com/black-forest-labs/flux2> |
| Z-Image-Turbo（第 2 候補） | Alibaba（Tongyi-MAI）。2025-11-26 公開。6B。8 ステップ。目安は 16GB の内。リポジトリの LICENSE は Apache 2.0。**重みのライセンスの行は、公式のモデルのページで、まだ読めていない** | <https://github.com/Tongyi-MAI/Z-Image> |
| Janus-Pro（DeepSeek） | 絵の大きさが 384×384。この票では使わない | <https://github.com/deepseek-ai/Janus> |
| Ollama | 2026-08-04 の版（0.32.6）で、絵を作る機能を外した。今の版でも戻っていない。この票では使わない | <https://github.com/ollama/ollama/releases/tag/v0.32.6> |
| `sd-server`（stable-diffusion.cpp） | MIT。作り方は `cmake -S . -B build` → `cmake --build build --config Release`。出来る物は `bin/sd-server`。聞く所は `--listen-ip`（既定 `127.0.0.1`）と `--listen-port`（既定 1234）。Z-Image-Turbo の起動の例は `--diffusion-model …/z_image_turbo_bf16.safetensors --vae …/ae.sft --llm …/qwen_3_4b.safetensors --offload-to-cpu --cfg-scale 1.0`。モデルごとの説明は `docs/models/README.md` | <https://github.com/leejet/stable-diffusion.cpp/blob/master/examples/server/README.md> |
| 口の形 | `POST /v1/images/generations`。受け取る欄は `prompt`（必須）・`n`・`size`（`幅x高さ`）・`output_format`（`png`・`jpeg`・`webp`）・`output_compression`。返す物は `{ created, output_format, data: [{ b64_json }] }`。モデルが載っていない時は 503 と `{"error":"No model is loaded","code":"model_not_loaded"}`。`GET /v1/models` もある | <https://github.com/leejet/stable-diffusion.cpp/blob/master/examples/server/api.md> |
| Mac での目安（人の報告。公式ではない） | 16GB の M3 で、klein 4B は約 8GB・70〜83 秒、Z-Image-Turbo は約 11GB・約 224 秒（どちらも 1024×1024、4 ビットに縮めた版） | 設計書の 12 章 |
| 今ある絵の道 | mii の試作には、Mac の中の Stable Diffusion 1.5 で絵を作る道がある（512×320。`systems/rock-star-os/targets/avocado-mini/noah-lite/render.py`）。Eve の役割表とは、つながっていない | [設計 30 章](../../docs/mii/design/30-cardputer.md) |

Eve は、1 枚を 280 秒まで待つ（382 の決まり）。それより遅い組み合わせは、小さい大きさ（`768x768`・`512x512`）で試す。

## 本人がする事

1. この票を Codex に渡す。渡した事が、「道具と重みを、この Mac に取ってよい」の合図になる（重みは、候補 1 つで約 5〜15GB。置き場は `~/eve-local-seats/`）。
2. Mac を起こしておく。電源につなぐ。

## 守る事

- 道具・重み・起動の命令は、リポジトリの外（`~/eve-local-seats/`）に置く。Git に入れない。
- 口は `127.0.0.1` だけで聞く。`0.0.0.0` にしない。
- `sudo` を使わない。Mac 全体へ入れない（Homebrew で `cmake` を足すのは、よい。足した物を記録に書く）。
- 重みは、作った所（Black Forest Labs・Tongyi-MAI）と、道具の説明が名指しする置き場からだけ取る。取る前に、公式のモデルのページでライセンスの文を読み、その 1 文を記録に書く。ライセンスに同意の操作（ログインして押す所）が要る時は、**押さずに止まり**、本人に渡す。
- 試す指示文は、この票に書いた物だけ。人の顔・実在の人物・性的な内容を試さない。
- 新しい常駐（LaunchAgent など）を足さない。確かめが終わったら、口を止める。
- 違った所は、直さずに、結果に書く（Eve のコードを直すのは、設計を確かめてから）。

## 手順（番号の順に）

### 0. 先に確かめる（外れたら、その先を小さくする）

1. `sysctl -n hw.memsize` を読む。値を記録に書く。17,179,869,184（16 GiB）より小さい時は、手順 4 の大きさを `512x512` にし、手順 8（第 2 候補）をしない。
2. `df -g ~ | tail -1` で、空きを読む。30GB より少ない時は、止まって本人に渡す。
3. `xcode-select -p` と `cmake --version`。`cmake` が無ければ、Homebrew で入れる（`brew install cmake`）。Homebrew が無ければ、止まって本人に渡す。
4. `main` を取り込み、`node scripts/eve-amc.mjs rules` が動く事（382 が入っている印: 出力に `絵:` の行がある）。
5. この Mac に、絵のモデルの重みが、もう無いかを見る（同じ物を取り直さないため）。次の 2 つを実行し、出た名前を記録に書く。何も出なくてよい。

```sh
mdfind -name klein 2>/dev/null | head -20
for d in ~/ComfyUI* ~/.diffusionbee ~/weights ~/models; do [ -d "$d" ] && find "$d" -maxdepth 6 \( -iname '*klein*' -o -iname '*z*image*turbo*' \) 2>/dev/null; done | head -40
```

   FLUX.2 [klein] **4B** の重みが見つかり、手順 2 の 1 で読む説明が言うファイルの種類と合う時は、手順 2 の 3 で取り直さず、そのファイルを使う（動かさない。コピーしない。起動の旗で、その場所を指す）。手順 2 の 2（ライセンスの文）と 4（大きさと SHA-256）は、同じように行う。SHA-256 が配布元の値と合わない時・9B の重みだった時・ファイルの種類が合わない時は、使わずに、手順 2 のとおりに取る。見つけたフォルダの中の物を、動かしたり、消したり、書き換えたりしない。

### 1. 道具を作る

```sh
mkdir -p ~/eve-local-seats && cd ~/eve-local-seats
git clone --recursive https://github.com/leejet/stable-diffusion.cpp sd.cpp
cd sd.cpp && git rev-parse HEAD        # 記録に書く
```

`docs/build.md` を読み、Apple の GPU（Metal）を使う作り方の旗を確かめてから、作る（旗の名前は、読んだ物を使う。画面つきの版は要らないので、`SD_SERVER_BUILD_FRONTEND` は付けない）。出来た `sd-server` の場所を記録に書く。`./build/bin/sd-server --help` で、`--listen-ip`・`--listen-port`・モデルを渡す旗の名前を確かめる。

### 2. 第 1 候補の重みを取る（FLUX.2 [klein] 4B）

1. `docs/models/README.md` から、FLUX.2 klein の説明を開く。要るファイル（絵のモデル・VAE・文字を読むモデル）と、起動の旗を、そのまま記録に書く。
2. 公式のモデルのページ（Black Forest Labs の Hugging Face）で、4B の重みのライセンスが Apache 2.0 である事を読み、その 1 文を記録に書く。**9B は取らない**（商用不可）。
3. 説明が名指しする置き場から取る。置く所は `~/eve-local-seats/models/`。メモリが 24GB より小さい時は、説明が挙げる「縮めた版」（4 ビット・8 ビット）があれば、そちらを先に試す。
4. 取ったファイルごとに、大きさと SHA-256（`shasum -a 256`）を記録に書く。配布元のページの値と同じである事。

### 3. 口を立てる

```sh
cd ~/eve-local-seats/sd.cpp
./build/bin/sd-server --listen-ip 127.0.0.1 --listen-port 8129 <手順 2 で控えた旗とファイル>
```

別の窓で確かめる。

```sh
curl -s -m 5 http://127.0.0.1:8129/v1/models | head -c 300; echo
lsof -nP -iTCP:8129 -sTCP:LISTEN        # 127.0.0.1 だけで聞いている事
```

### 4. 手で 1 枚作る（Eve を通さない）

```sh
cd "$(mktemp -d)"
/usr/bin/time -p curl -s -m 280 http://127.0.0.1:8129/v1/images/generations \
  -H 'content-type: application/json' \
  -d '{"model":"flux2-klein-4b","prompt":"A ceramic bowl of bright green matcha tea on a wooden table, soft morning light, top-down view, photo","n":1,"size":"1024x1024","output_format":"png"}' \
  > reply.json
node -e "const r=JSON.parse(require('fs').readFileSync('reply.json','utf8'));const b=Buffer.from(r.data[0].b64_json,'base64');require('fs').writeFileSync('one.png',b);console.log(Object.keys(r), r.data.length, b.length, b.subarray(0,8).toString('hex'), b.readUInt32BE(16), b.readUInt32BE(20))"
open one.png
```

記録に書く物: かかった秒数。返事の欄の名前。バイト数。頭の 8 バイト（`89504e470d0a1a0a` のはず）。幅と高さ。口のプロセスのメモリの一番大きい値（`ps -o rss= -p <番号>` を、作っている間に数回読む）。`model` の欄を付けて断られた時は、その返事を記録に書き、欄を外して、もう 1 回試す（その時は、Eve が送る形と合わないので、結果に大きく書く）。

280 秒を超える時は、`size` を `768x768`、それでも超えるなら `512x512` にして測る。

### 5. 決まりのファイルに書く

`~/Library/Application Support/Noah/EVE.md` に、次の節を足す（ファイルが無ければ、`examples/eve-agent-engineering/EVE.md` を写してから足す。`chmod 600`）。大きさは、手順 4 で 280 秒の内に収まった一番大きい物。

```markdown
## 絵
- 絵の口: 8129
- 絵のモデル: flux2-klein-4b
- 大きさ: 1024x1024
```

`node scripts/eve-amc.mjs rules` の `絵:` の行が、書いた物になっている事。終了値が 0 である事。

### 6. Eve で一周させる

```sh
job="$(mktemp -d)/job"
node scripts/eve-amc.mjs goal "$job" "抹茶の入れ方を3行で説明し、説明に付ける絵を1枚作る。" --crew qwen
node scripts/eve-amc.mjs status "$job" | grep -c '"work": "image"\|絵の'   # 絵の担当が置かれたか
node scripts/eve-amc.mjs approve "$job" 0 synthetic-test
node scripts/eve-amc.mjs run "$job"
node scripts/eve-amc.mjs status "$job" | grep '"picture"'
ls -la "$job"/*-picture.png && open "$job"/*-picture.png
```

見る事: 計画に絵の担当がいる（いない時は、目標の文を「…絵を1枚作る。絵の担当を置く。」に替えて 1 回だけやり直し、設計の席が絵の担当を置けなかった事を、結果に書く）。採用の前の計画の文（`status` の担当の `scope` か、`plan`）に、`この端末の絵のモデル flux2-klein-4b（127.0.0.1:8129）` がある。動かした後、PNG があり、`status` に `picture` がある。絵が、指示文の中身と合っているか（目で見て、合う・合わないを書く）。かかった時間。

### 7. ネットを切って、もう 1 回

Wi-Fi を切る（切ってよいかは、本人に聞いてから。聞けない時は、この手順を飛ばして、そう書く）。手順 6 を、新しいフォルダで、もう 1 回。調べ物の担当がいない目標なので、最後まで進む事。終わったら Wi-Fi を戻す。

### 8. 第 2 候補（Z-Image-Turbo）。メモリが 16 GiB 以上の時だけ

1. 公式のモデルのページ（Tongyi-MAI の Hugging Face）で、重みのライセンスの文を読み、記録に書く。Apache 2.0 でない時（例: 「Tongyi Qianwen License」）は、**取らずに**、その文を結果に書いて、この手順を終える。
2. Apache 2.0 の時: 手順 2〜4 を、Z-Image-Turbo でもう 1 回（口は同じ 8129。第 1 候補の口を止めてから）。起動の例は、上の表の物。秒数とメモリを、第 1 候補と並べて書く。

### 9. 片付けと記録

1. 口を止める。確かめに使ったフォルダ（`mktemp -d` の下）は、そのままでよい。
2. この票の「結果」に書く: 手順 0〜8 の数字。道具のコミット。重みのファイルの名前・大きさ・SHA-256・ライセンスの 1 文。違った所。おすすめ（どのモデルを、どの大きさで、常の物にするか）。
3. 口を、本人が要る時に立てる手順を、`~/eve-local-seats/README.md` に 5 行で書く（リポジトリの外）。
4. `docs/services/eve-rules.md` の「確かめた事と、まだの事」に 1 行。`docs/products/eve.md` の「新しい記録」に 1 行。`CHANGELOG.md` の先頭。`codex/tasks/00-index.md`。年表の点（`2026-12-25` の「絵の仕事」の点の状態）。PR。

## 止まる条件（ここで止めて、結果に書いて本人に渡す）

- 手順 0 の空きが足りない。Homebrew が無い。
- 道具が作れない（誤りの最後の 20 行を、結果に書く）。
- 重みのページで、ログインや同意の操作が要る。
- 手順 4 で、`512x512` でも 280 秒を超える。
- 口が、`data[0].b64_json` の PNG を返さない（返事の欄の名前を、結果に書く）。

## 合格の条件（Jev が判定できる形）

- 手順 4 で、PNG の印と、頼んだ幅・高さが出る。
- 手順 6 で、PNG が 1 枚でき、`status` が誤りを出さない（絵のファイルと控えが合っている）。
- 口が聞いている番地が `127.0.0.1` だけ。
- 人の顔・実在の人物・性的な内容の指示文を試した数 0。
- リポジトリに入った重みと道具 0。

## 結果

（実装した人が、ここに書く。）
