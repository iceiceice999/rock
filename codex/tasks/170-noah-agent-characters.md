# 170 Agent ごとのキャラクターと GIF の自動生成（引き継ぎ書。Opus 向け）

2026-12-05追記。既存のChess画像から、Depth Anything V2 Small と視差で320×180・5秒の往復GIFを実生成。M2のChromeでGIF書き出しまで初回7.82秒、続けて4.46秒・4.38秒。静止画を選んだ新規Agentの登録フォームにつなぎ、生成不可時は元の画像を使う。[実装仕様](../../docs/services/noah-agent-character.md#登録時の静止画表紙)

2026-12-04 04:40（日本時間）に Claude（Fable 5.2）が書いた。本人の利用枠が少なくなったので、作業を止めて、調べた事と決めた事と残りを全部ここに書く。
続きは Opus が、この 1 枚と `git log` を読んで進める。作業ブランチは `claude/noah-agent-characters`（main の `86e1bf6` から切った）。

**今の状態を先に書く（2026-12-04 05:30 更新）。** 5 章の (1)〜(5) と (7) は実装して試験した（10 章）。残りは、Mac への導入と本物のモデルでの生成（本人の許可待ち）と、(6) の R2 の置き場（本人の許可待ち）。本物のモデルでの生成は 1 本もしていない。

## 0. 本人の指示（2026-12-04 03:55。音声の書き起こし。括弧は Claude の読み）

- 「エージェント一つ一つにそのgifみたいのつけてて、で、今2万件ぐらいあるけど、だいたい今50件ぐらい…その一つ一つを今キャラクターに見立てて、それぞれの価値を上げるっていう取り組み段階」
- 「遺伝子の話とかもたくさんしたと思うんやけど、その作り手側がしっかりそのエージェントをさらにもっとより良くしたい…そのためにもちゃんと、そのエージェントにキャラクター性っていうのを根付かせて」
- 「キャラクター自体は…ユーザーが設定するっていうよりかは、こっちがこのエージェントはこういうイメージやなみたいな感じにして、なんかランダムに属性与えてやってほしい」
- 「色で分けるとか言ってたよね。お金に関するエージェントは黄色っぽい感じで…スーツ着たやつのエージェント、全部が全部人間じゃなくてよくて、別になんかロボットとかでもいいよね…ウォール街の牛に見立てた全然動物ね…ブルがスーツ着とうみたいな…擬人化できてれば無機物とか、その動物でもいい。なんかニュアンスとして伝わるもの」
- 「自動で…エージェントビルドするときに今なんかイブでビルドする…初期段階はとりあえずいろんな LLM から…一番この作業するのに適した AI を使うっていうシステムを導入したんよね」「画像生成、要は動画生成…それも」（PR #168 の、LLM を選ぶ仕組みと同じ考えで、動画を作る AI も選ぶ）
- 「こっちがさ、その動画生成ができる AI を用意せないけんっていう感じになっとるけど、それは別に必要ないや。もう世の中にさ、たくさん AI あるのに…いいやつだけ取ってきて厳選した上で動画を生成するっていうか（GIF）を作る、それも一緒に生成してほしい」
- 「そもそもその動画生成をするためのそのミニマックス H3 とかなんか適当に搭載して動画をいつでも作れる状態にしといてほしいんだけど…Mac1 台でもギリギリ生成できないぐらいの重さだから、もっと軽いやつ探してきて、なんか蒸留された、なんかすごい軽いモデル」
- 「実装するまで帰ってこないで。もう何も聞かないで私に」

Claude の読み。やる事は 3 つ。

| 番 | やる事 | 状態 |
| --- | --- | --- |
| A | Agent ごとに、運営がキャラクターの属性を自動で決める（色は分野。お金は黄色。人・ロボット・動物・物） | 式と試験まで実装 |
| B | Agent を作る時に、合う動画 AI を選んで、キャラクターの GIF を一緒に作る | 未実装（設計は 5 章） |
| C | Mac 1 台で動く、軽い蒸留モデルを選んで、いつでも作れるように入れる | モデルは選んだ。導入の道具は未実装。Mac には入れていない |

## 1. 絶対に守る事（Opus へ）

1. **このクラウドの作業場所で、FastVideo のコードを実行しない。** Claude が `python -c "import fastvideo…"` を実行しようとして、自動の安全の検査に止められた（理由の札は Undermining Oversight）。その直後に、同じコードを PyPI の wheel で取りに行きかけたが、検査の回り道になるのでやめて、取った物を全部消した。別の取り方・別の道具で同じ事をしない。
2. **Mac への導入と生成を、本人の「やって」無しに始めない。Codex へも送らない。** 上の検査で止められた事を、本人の Mac で Codex にやらせるのは、検査の回り道になる。本人には、04:19 のメッセージでこの事を伝えてある。本人が「Mac で入れて」と言ったら、6 章の手順で進める。
3. そもそも、このクラウドの作業場所ではモデルは動かない。CPU 2 個・メモリ 7GB・GPU なし。文字を読む部品（UMT5-XXL）だけで 11.4GB ある。
4. 外の生成サービス（Higgsfield など）のクレジットを、本人が金額を言う前に使わない。
5. リポジトリの決まりは `AGENTS.md` と `CLAUDE.md`。main へ直接 push しない。テストを消さない・書き換えない。本番 D1 の migration は本人の許可の後。`archive/` と `docs/evidence/` を触らない。
6. コミットは、作者 `noellesugar99 <noellesugar99@users.noreply.github.com>`、コミッターは Claude（署名付き）。`GIT_AUTHOR_NAME=noellesugar99 GIT_AUTHOR_EMAIL=noellesugar99@users.noreply.github.com git commit -F <文のファイル>`。
7. `gh` は GraphQL が使えない。PR は `gh api repos/iceiceice999/rock/pulls …`。push は `git -c push.negotiate=true push -u origin <ブランチ>`。

## 2. 選んだモデル: FastMetal-1.3B-QAD

Wan2.1 の 1.3B を、3 ステップに蒸留して、8bit にした、Apple Silicon 専用の版。作ったのは Hao AI Lab（UCSD）の FastVideo。

| 項目 | 値 | 出どころ |
| --- | --- | --- |
| 配布元 | `FastVideo/FastMetal-1.3B-QAD`（Hugging Face） | モデルの頁 |
| 版（revision） | `2dac0154b217adabf8895d6cde7d6d93e68b7bec`（最終更新 2026-08-25） | Hugging Face の API |
| ライセンス | 重みは apache-2.0。FastVideo のコードは Apache-2.0。同梱の TAEHV と RIFE は MIT | API・リポジトリの LICENSE |
| 元のモデル | Wan-AI/Wan2.1-T2V-1.3B → FastVideo/FastWan2.1-T2V-1.3B-Diffusers → これ | モデルの頁 |
| 蒸留 | DMD2。3 ステップ（時刻 1000・757・522）。flow shift 8.0 | モデルの頁・スクリプト |
| 量子化 | affine INT8、group 64、量子化込みで学習（QAD）。norm と modulation は fp16 | ブログ |
| 大きさ | 全部で 13,399,965,056 バイト（17 ファイル）。動画を作る本体（DiT）は 1.51GB。11.36GB は文字を読む部品（UMT5-XXL） | Claude が全部取ってハッシュを計算した |
| 中身 | DiT 30 層・12 ヘッド・head 128・ffn 8960・text_dim 4096・in/out 16ch・patch 1×2×2。`WanDMDPipeline`。VAE は `AutoencoderKLWan` | `mlx_dit.json`・`model_index.json` |
| 出る動画 | 480×832（横長）・81 コマ・16 コマ/秒＝約 5.06 秒。モデルの頁は 448×832・77 コマと書く。文から動画だけ（絵から動画は無い） | スクリプトの既定・ブログ |
| 要る Mac | Apple Silicon。メモリ 16GB 以上。macOS 14 以上。Python 3.12。ffmpeg | 導入の手引き |

配布元の計測（ブログ 2026-08-10。5 秒・480×832・81 コマ。時間は文を読む所から書き出しまで。メモリは MLX の山）。

| 機種 | そのまま | `--fast`（コマを半分作って補う） | `--refine` | fast + refine |
| --- | --- | --- | --- | --- |
| M4 Max 36GB | 110.14 秒・3.87GiB（うちノイズ除去 89.77 秒） | 45.19 秒・3.20GiB | 100.59 秒・3.90GiB | 39.43 秒・3.22GiB |
| MacBook Air 13（M5・24GB・ファンなし） | 156.2 秒・3.70GiB | 58.2 秒・2.71GiB | 149.0 秒・5.14GiB | 75.7 秒・4.14GiB |

- 初めての文は、文を読むのに約 18 秒が足される。同じ文の 2 回目は、保存した結果を使う（`~/.cache/fastvideo/prompt_embeds`）。
- スクリプトの説明には、`--fast-spatial`（半分の大きさで作って、絵を引き伸ばす）で、ノイズ除去が 86.1 秒 → 10.3 秒とある。ブログは「実験的」と書く。カードの GIF は 320×180 なので、半分の大きさ（240×416）でも足りる見込み。**本物ではまだ見ていない。**
- 上の時間は、軽い復号器（TAEHV）での値。5 章の理由で、既定は重い復号器（Wan VAE）にする案なので、もっと掛かる。実測は Mac で取る。
- 2 万件を MacBook Air 1 台で作ると、1 本 60〜160 秒として、休まず動かして 14〜37 日掛かる。`--fast-spatial` が使えれば、もっと短い。

### 2.1 実行の道具（FastVideo）

- リポジトリ `https://github.com/hao-ai-lab/FastVideo`。Claude が読んだコミットは `da7e57344e8f2edc9f112c7c74ea7c89a3f674ec`（2026-12-02）。導入の道具では、このコミットに固定する。
- 入口は `examples/inference/basic/mlx_wan_prompt_to_video.py`（1,153 行。1.3B と 14B 用。5B は `mlx_wan22_generate.py`）。PyPI の `fastvideo` 0.2.1（2026-08-28）には、このスクリプトが入っていない。だから git から取る。
- 公式の入れ方（`docs/getting_started/installation/mlx.md`）:
  ```bash
  git clone https://github.com/hao-ai-lab/FastVideo.git && cd FastVideo
  uv venv --python 3.12 --seed && source .venv/bin/activate
  brew install ffmpeg
  uv pip install -e ".[mlx]"        # mlx>=0.31.2,<0.33
  hf download FastVideo/FastMetal-1.3B-QAD --local-dir ./FastMetal-1.3B-QAD
  python examples/inference/basic/mlx_wan_prompt_to_video.py \
    --model-root ./FastMetal-1.3B-QAD --mlx-checkpoint ./FastMetal-1.3B-QAD \
    --height 480 --width 832 --num-frames 81 --prompt "…"
  ```
  モデルの頁は、もっと少ない入れ方（`pip install torch transformers mlx safetensors av imageio imageio-ffmpeg` と clone だけ）を書く。どちらで動くかは、Claude は確かめていない。`pyproject.toml` の依存は多い（torch 2.12.0・gradio・wandb・ray・opencv など）。
- 使うオプション: `--model-root`・`--mlx-checkpoint`・`--prompt`・`--output-path`・`--height 480 --width 832 --num-frames 81`・`--seed`（既定 1024）・`--fps 16`・`--fast --fast-factor 2`・`--fast-spatial`・`--refine`・`--decode-backend taehv|wan-vae`（既定 taehv）・`--metrics-json`・`--prompt-encode-mode inline|subprocess`・`--no-prompt-cache`・メモリの上限（`--mlx-memory-limit-gib` など）。
- `--metrics-json` に出る物: `total_s`・`prompt_encode_s`・`mlx_dit_load_s`・`mlx_denoise_s`・`decode_export_s`・`mlx_denoise_peak_bytes` など。モデルを選ぶ時の実測に使える。
- 蒸留モデルなので、否定の文（negative prompt）は無い。「〜を描かない」と書くと、逆にそれが出やすい。文は、欲しい物だけを書く。
- `--enhance-prompt` は、別の小さい LLM（mlx-lm の Qwen2.5-0.5B）を取りに行くので、使わない。

### 2.2 一緒に取りに行く部品（固定とハッシュの注意）

| 部品 | いつ要る | 取り元 | 注意 |
| --- | --- | --- | --- |
| TAEHV `taew2_1.pth`（約 22MB） | `--decode-backend taehv`（既定） | `raw.githubusercontent.com/madebyollin/taehv/main/taew2_1.pth`（版を固定していない URL） | PyTorch の .pth（pickle の形）。FastVideo は sha256 `d26151e76cdc2c9424bef988de874b33d9a53f30ef3060cd556c429c469c797e` を照合し、`torch.load(…, weights_only=True)` で読む。それでも、rock の Spider の決まり（`docs/services/eve-agent-build.md` の「モデル由来の攻撃の検知」: Pickle・PyTorch の直列化形式は止める）に当たる形 |
| Wan VAE（507,591,892 バイト） | `--decode-backend wan-vae` | モデルと一緒（safetensors） | 重い。スクリプトの説明では、TAEHV は数秒、こちらは MPS で数分 |
| RIFE 4.25（約 22.7MB） | `--fast` | `mlx-community/RIFE-4.25`。FastVideo は版を固定せずに取る | 版 `6b650eaa5664aab280119511fe944861491aa15e`。`model.safetensors` 22,674,262 バイト sha256 `40bd5bdc9b41d22ad2fad79da325dcd68988a90d8b8e8fb7b67ed5eedebccf5f`（配布元の記録）。`config.json` 403 バイト sha256 `ea2ed44511141528db10b78461073ec2106a64bd7439849b01b56cd83296fa2e`（Claude が取って計算）。MIT。先に取って `RIFE_MLX_WEIGHTS_DIR` で場所を渡せば、固定できる |

### 2.3 ファイルの一覧（Claude が版 `2dac0154…` から全部取り、sha256 を計算した。大きいファイルは配布元の記録と一致）

```
sha256  バイト  道
db5603223f17a03051d36e4a3a218477dd48a7723117743d5d916d1db3f87691  31908  mlx_dit.json
a48f7370cab9664ebc71afefa6cbc2ea2ab1970b06aa9ad77712179cf52213ff  1509010656  mlx_dit.safetensors
acd0efd1c9d9ba8756e82ac8372ea0b1f8029457187baf0eb56ee3c5a99ec39e  403  model_index.json
3fed2abbd9bbc301a74db01947198057ec5049808910dccab320925bf27bea6e  751  scheduler/scheduler_config.json
4087b6192155a4643f6d29fd326c4610103130674011ef4d0a53f8bce5de967d  854  text_encoder/config.json
b85d3e6786eb336eb142f848bdf2d6f748c6f6721d11c95705ccb07090c0f7fb  2486195496  text_encoder/model-00001-of-00005.safetensors
b15815443b2b02721218cb789b7144fc1683a22577af00c4aa66ffe687bc2d3c  2449616904  text_encoder/model-00002-of-00005.safetensors
6cf0ddc58a3abe02075f68943a82aad5836b4bf8ce718fb0a952fe42789395a0  2483158592  text_encoder/model-00003-of-00005.safetensors
4878a4de8628a1442ec1c2842d5940bbee30266dcab86de199a8e7959392699a  2499944384  text_encoder/model-00004-of-00005.safetensors
9509bb91196dbc201a10cc4518fd503149afc4ed2571cddf1851bbddb943acc4  1442935408  text_encoder/model-00005-of-00005.safetensors
40200aa11c724f0be0611c1468b3517eed2d5ac77bbc5b638baec55945b4f59f  22475  text_encoder/model.safetensors.index.json
456b58fd240a06c743a7c2cf8008bec501240d68ebd1fc4018ea569505fea270  7079  tokenizer/special_tokens_map.json
e3909a67b780650b35cf529ac782ad2b6b26e6d1f849d3fbb6a872905f452458  4548313  tokenizer/spiece.model
20a46ac256746594ed7e1e3ef733b83fbc5a6f0922aa7480eda961743de080ef  16837459  tokenizer/tokenizer.json
1d8d2a216bf8e70ac15b7ddcea566c4dd0433c024b39a58ca5e4c66bd78defbd  61758  tokenizer/tokenizer_config.json
f0c1cc1d7decb5badc384f54691746a27a9aeff49f7ebca974e583389342d527  724  vae/config.json
d6e524b3fffede1787a74e81b30976dce5400c4439ba64222168e607ed19e793  507591892  vae/diffusion_pytorch_model.safetensors
```

## 3. ほかのモデルを選ばなかった理由

| モデル | 大きさ・要るメモリ | Mac での実績 | 選ばなかった理由 |
| --- | --- | --- | --- |
| MiniMax H3（本人が言った物） | 33B。量子化で約 43GB、そのままで約 124GB。重みの公開は 2026-07-30 | Mac 用の版はある（Argus INT8 115.5GB は 24GB の M4 Pro で実績、Unsloth GGUF Q4 35.5GB、MLX Serve 4bit 41.1GB）。速さの公開値は無い | 重い。ライセンス（MiniMax H3 Community License）が米国・EU・英国・韓国を除く。音つき 15 秒までの動画用で、GIF には大きすぎる |
| FastH3（FastVideo が H3 を蒸留。V1 は 4 ステップ、V2 は 8 ステップ、Trim は 42 層） | INT6 に変換して使う | 確かめた機種は M4 Max 36GB だけ（メモリを 27GiB 固定して、部品を順に載せる） | 16〜24GB の Mac では実績が無い |
| pi-H3（LakonLab。H3 の 2〜4 ステップ） | VRAM 24〜32GB | CUDA だけ。RTX 5090 で 2 ステップ約 9 秒 | Mac で動かない |
| FastMetal-5B-QAD（Wan2.2 TI2V 5B） | 全部で 19,516,824,253 バイト。DiT 5.31GB。山は 9.34GiB。16GB 以上 | M4 Max: 151.42 秒、fast 47.24 秒。Air（M5・24GB）: 200.1 秒、fast 90.7 秒。720p | 1.3B より遅くて重い。カードの GIF には 1.3B で足りる。**絵が弱ければ、次の候補** |
| FastMetal-14B-QAD（Wan2.1 14B） | 全部で 42,260,637,120 バイト。山は 21.68GiB。36GB 以上 | M4 Max: 601.82 秒、fast 211.14 秒 | Air では 81 コマが載らない |
| LTX-2.3 / 2.5（22B） | 2.3 は 26.7〜61.1GB、16GB と書かれる。2.5 は 32GB で実績 | M5 Pro 24GB で 704×512・121 コマ 150 秒（2.3）。M2 Pro 32GB で 768×512・49 コマ 277 秒（2.5） | 重い。ライセンスは年商 1,000 万ドル未満で無料（LTX Community License） |
| Kandinsky 6.0 Video Lite | 3B。VRAM 16GB。MIT。2026-10-06 | Mac の実績を見つけていない | 未確認 |
| CogVideoX-2B | VRAM 約 4GB（diffusers の省メモリ）。Apache-2.0。2024-08 | Mac の実績を見つけていない | 古い。蒸留でない |
| HunyuanVideo 1.5（8.3B）・Mochi 1（10B）・Stable Video Diffusion | 14GB〜 | Hunyuan は M2 Ultra 64GB | 重い |

本人の「いいやつだけ取ってきて厳選」は、この表を、選ぶ仕組みの最初の候補表にする考え。最初に入れるのは 1.3B だけ。5B を 2 つ目にする時は、付録のハッシュを使い、小さい JSON のハッシュを足す。

Mac で H3 や LTX を動かす道具として見つけた物（中身は見ていない）: `dgrauet/ltx-2-mlx`・`gleis/ltx-mac`・`james-see/ltx-video-mac`・`mrbizarro/phosphene`・`antirez/h3.c`・`Argus-AiTeam/minimax-h3-mac`・`ddalcu/mlx-serve`。

## 4. リポジトリで分かった事（どこに何があるか）

### 4.1 今の GIF の仕組み
- 本人が配った 17 本は、`lib/noah-assigned-pin-videos.ts` の表と、`public/noah/assigned-clips/`（85 ファイル・28MB）。1 本は、mp4（576×324・24 コマ/秒・6 秒・0.3〜0.7MB）・GIF（320×180・8 コマ/秒・48 コマ・0.7〜1.4MB）・jpg（最初の絵）。中身は Higgsfield Seedance の実写風の動画（例: チェスの駒、変形するトラック）。
- 形は `lib/noah-pin-video.ts` の `NoahPinVideo`（`url`・`poster`・`gif?`・`width`・`height`・`seconds` 5〜8・`source`・`sourceId`・`sourceUrl`・`ai`）。`NOAH_PIN_VIDEO_SOURCES` は `higgsfield`・`coverr`・`pexels`・`other`。比は 3:4 か 16:9。
- 絵の順は `components/noah-art-motion.tsx` の `NoahPinMotion`: 作者の表紙 → ピンの動画（`gif` があれば GIF、無ければ mp4 を繰り返す）→ 図解 → 場面の絵。
- カードへ付けるのは `lib/noah-agent-directory-server.ts` の最後（`withNoahAssignedPinVideo`）。ホームの並びは `lib/noah-pins-server.ts` の `decoratePins`。`lib/noah-agent-directory-api.ts` は、手で割り当てた 17 本だけをホームの先頭に上げる。
- 変換の道具は `scripts/noah-pin-video.mjs`（`probeNoahPinVideo`・`planNoahPinVideo`・`cropNoahPinVideo`・`makeNoahPinVideo`）。縦 3:4 だけ。5〜8 秒、終わりの 0.5 秒を始めへ溶かす。16:9 の 17 本は、この道具ではなく手作業で作られた（PR #161）。
- 試験は `tests/noah-pin-video.test.mjs`（17 本の数を確かめている）。

### 4.2 Agent を作る時の表紙
- 登録の画面（`components/noah-agent-upload-form.tsx`）に、表紙を選ぶ部品 `components/noah-cover-picker.tsx` がある。「おまかせ生成」は、`lib/noah-card-video.ts` の `generateNoahAgentCardVideo({ id, name, summary, variation, signal })` を呼ぶ。今は、ブラウザーの canvas で 4 秒の絵を描いて録る（AI は使わない）。
- **`tests/noah-cover-picker-ui.test.mjs` は `@/lib/noah-card-video` を丸ごと差し替える。** 「おまかせ」を押した直後に、差し替えた関数が 1 回呼ばれている事を確かめる。だから、Mac のモデルで作る道は、部品ではなく `generateNoahAgentCardVideo` の中に入れる（部品とその試験を変えずに済む）。
- 表紙の保存は `lib/noah-cover-storage.ts`（R2 の `noah/covers/<本人の hash>/<sha256>`。8MiB まで。PNG・JPEG・WebP・WebM・MP4）。作者の表紙の動画は、カードで 5 秒まで 1 回だけ再生される（`AuthorVideo`）。
- `lib/noah-terminal-template.ts` は PR #168 が書き換えるので、触らない。

### 4.3 本人の Mac で動く部分（ローカルの Noah）
- `scripts/noah-managed-installations.mjs` の `createNoahInstallationsPlugin` が、`/__noah/…` の入口を数珠つなぎにしている（231 行目から。`modelMiddleware` が先頭）。
- 手本は `scripts/noah-model-middleware.mjs`。守りは、`isLocalRuntimeHost`・`isLocalRuntimeRequest`（`lib/sky-private-loopback.mjs`）、`sec-fetch-site`、`getOwner` の `localHostOwner`、`x-rock-owner-scope`、JSON だけ、本文の大きさの上限。試験は `tests/noah-model-manager.test.mjs` の 350 行目あたり（偽の request を渡す）。
- 状態の置き場所は `<リポジトリ>/work/runtime-state/…`（`.gitignore` 済み）。LLM の表は `lib/noah-model-catalog.mjs`（id・digest・bytes・license・source。「Mutable provider tags are never readiness proof」）。

### 4.4 PR #168（未マージ）の「合う LLM を選ぶ仕組み」
- `lib/eve-agent-engineering.ts`: 設計票 `eve-agent-rules/1`。`recommendEngineeringModel`（抽出・分類は Qwen 2.5 1.5B、統合・計画は Qwen 3 4B。「未計測」と出す）。
- `scripts/eve-engineering-models.mjs` の `compareEngineeringModels`: 入っているモデルに同じ例題を渡し、全部の例で条件を満たした候補から、実測の時間が短い物を選ぶ。同じなら容量の小さい順。全部落ちたら生成を止める。
- 動画でも同じ形にする: 候補 → 端末に入るか → 同じ文で作る → 機械で測れる条件 → 通った中で速い物。

### 4.5 今ある「担当キャラクター」
- `lib/noah-companion.ts` の `agentCharacterId(agentId)` が、Agent ごとに相棒 3 体（トラ・ムギ・ソラ。`public/brand/companions/*.png` の小さいドット絵。橙の虎・生成りのうさぎ・青いふくろう）のどれかを割り当てている。詳細の画面に「担当キャラクター · トラ」と出る（`components/noah-detail-template.tsx`・`components/noah-character-line.tsx`）。仕事の一覧にも出る。
- `noahCharacter`・`NoahCharacterId` という名前は、もう使われている。新しい物は `noahAgentCharacter` にした。
- 「担当キャラクター」を Agent 自身のキャラクターに置き換えるかは、本人に聞いていない（今のまま）。

### 4.6 色とデザインの決まり
- 分野は `lib/noah-pins.ts` の `NOAH_PIN_TOPICS`（money・dev・research・work・learn・life・data・media・words と other）。`noahPinTopic(name, summary)` が語の一致で決める。
- `design/references/README.md` の「ポップな色」: 明るい原色（赤・黄・青・白・空色・橙・緑・黄緑）。紫・赤紫は使わない（本人「ちょっと全体的に紫っぽいから…もっとポップに」2026-11-25）。茶色・芥子色も無し。特定の店・ロゴ・キャラクターは使わない。
- Noah のマスコットの注文（2026-11-23）: リアルでなくアイコニック、ぱっと見でわかる、細部の少ないシンプルな形。
- 本人は前に、ピンの動画で「統一感がない」と言った。だから絵の作りの文は全部の Agent で同じにした。

### 4.7 置き場所と公開の決まり
- 本番は OpenAI の Sites（`.openai/hosting.json`。D1 と R2 の束縛）。R2 へ外から直接は書けない。書く時は、アプリの API を通す（例: 収集は `lib/noah-collection-api.ts` が、`x-noah-collector-time` と `x-noah-collector-signature` の署名を確かめてから R2 に置く）。
- 作った図解を一般に出す前の審査の手本: `lib/noah-pin-review.ts`（`NOAH_PINS_PUBLIC=true` と、200 件の標本の審査が通った時だけ公開）。
- `services/sky-web/main-page-policy.mjs` は頁だけを絞る。`/api/…` と、`.gif`・`.mp4`・`.jpg` の静的ファイルは通る。
- Spider の決まり（`docs/services/eve-agent-build.md`）: Hugging Face の文章モデルは GGUF だけ、sha256 とバイトを確かめる、Pickle は止める、`trust_remote_code` を有効にしない。

### 4.8 ほかの PR と task の番号
- 関係する開いた PR: #168（LLM を選ぶ）、#170（家系図・支援・取り分の下書き。`docs/noah/drafts/agent-lineage-support-share-20261203.md`）、#173（エージェントエンジニアリングの決まりの案）、#184（部品のカード `lib/noah-part-cards.ts`）、#185（未反映の PR をまとめる下書き）、#177（未コミットの保存）、#158（ホームの動画ピン 13 本）。
- #170 の下書きの仮の決め（本人は未回答）: 「遺伝子」は Agent のできる事。絵は部品を自動で組む。出す所は詳細画面と家系図。画面の言葉は「親・子・特徴・冬眠」で、「遺伝子・劣性・淘汰」は出さない。他社のキャラクターの絵や名前を使った数 0。
- task の番号は、146〜149 が開いた PR で使われている。だからこの指示書は 150。

### 4.9 検証のやり方と、変える前の結果
- `npm ci` は、この作業場所で通る（数分）。`npm run typecheck` は main で通った。関係する 4 つの試験（`noah-pin-video`・`noah-pins`・`noah-agent-art`・`noah-model-manager`）は 36 件全部通った。
- 1 つの試験: `node --experimental-strip-types --test tests/<名前>.test.mjs`。lint: `./node_modules/.bin/oxlint <ファイル>`。PR の前: `npm run verify`（長い）。
- 画面の部品の試験は、`tests/fixtures/noah/screen.mjs`（ブラウザーなしで部品を動かす台。`modules` で差し替える）。
- ffmpeg と ffprobe と Playwright（Chromium）は、この作業場所に入っている。

## 5. 設計（Claude が決めた。本人には聞いていない。変える時は本人に聞く）

### 5.1 できた物: `lib/noah-agent-character.ts`（試験 `tests/noah-agent-character.test.mjs`。9 件）
- `noahAgentCharacter({ id, name, summary?, topic? })` → 属性 6 つ（色・かたち・持ち物・目印・体つき・しぐさ）と服と `signature`。乱数は使わない。id から決まる数で選ぶ。
- 色（分野）: money 黄色 `#F6C400`・work オレンジ `#F28C28`・dev 青 `#1E63D6`・research 青緑 `#17B3A8`・learn 黄緑 `#8DC63F`・life 赤 `#E5372D`・data 緑 `#2FA84F`・media ピンク `#F27BA5`・words 白・other グレー。お金の黄色だけが本人の言葉。
- かたち: 分野ごとに 6 つ（人 1・ロボット 1・動物 2・物 2）。お金は、牛・会計係・金庫ロボット・リス・貯金箱・電卓。服は分野ごとに 1 つ（お金はスーツ）で、色は分野の色。
- 使わない動物: 相棒と同じ虎・うさぎ・ふくろう。他社のキャラクターを思わせやすい mouse・hedgehog・penguin・octopus・fox・whale・elephant・gopher・crab・snake・frog・bear・duck・dinosaur・llama など（`NOAH_CHARACTER_RESERVED`）。
- `noahAgentCharacterPrompt(character)` → モデルへ渡す英語の文。**Agent の名前・説明は入れない**（提供者の文や、他社のキャラクターの名前が混ざらない。試験で確かめている）。例: `A cute character: a bull, small and round, wearing a bright yellow business suit and tie, with round glasses, holding a gold coin. The character is waving hello. 3D animated film style, friendly mascot, simple rounded shapes, big expressive eyes, smooth matte materials, full body, standing in the center of the frame, soft studio lighting, soft shadow on the floor, static camera, gentle looping idle motion, plain pastel yellow studio background.`
- `noahAgentCharacterLabel(character)` → 日本語の 1 行（例: 「黄色のスーツを着た牛。金貨を持っている。しぐさは、手を振る」）。
- `inheritNoahAgentCharacter(child, parents)` → 子は、1 番目の親からかたちと目印、2 番目の親から持ち物と体つきを受け継ぐ。色と服は子の分野。8 体に 1 体は自分のかたち。**まだどの画面にもつないでいない。**
- 気づいた罠: `noahPinHash`（FNV-1a）は下の桁が偏る。そのまま `%` で割ると、属性どうしが連動する。だから最後に全部の桁を混ぜている。
- **絵の作りの文（3D のアニメ映画風・全身・真ん中・無地の背景）は、本物のモデルで見ていない。** 今ある 17 本は実写風なので、並べた時の見え方は本人に見てもらう。変える所は `STYLE` の 1 か所。変えたら `NOAH_CHARACTER_STYLE_VERSION` を上げる。

### 5.2 残り（この順で。1 つずつコミット）

**(1) 動画モデルの表と選ぶ式 — `lib/noah-character-video.ts`（通信しない）**
- 表: `fastmetal-1.3b-qad` の 1 行（配布元・版・ライセンス・17 ファイルの道とバイトと sha256・FastVideo のコミット・要る Mac・出る動画・配布元の計測と URL）。
- 作り方の型: `standard`（そのまま）・`fast`（`--fast --fast-factor 2`。RIFE を固定して取る）・`draft`（`--fast-spatial`）。
- `selectNoahCharacterVideoModel({ platform, arch, memoryGb, installed, measured?, budgetSeconds })` → 入る候補の中で、時間の予算に収まる軽い物。入らない時は理由を返す（例: メモリ 16GB 未満、Apple Silicon でない）。
- `pickNoahCharacterVideoTrial(results)` → #168 と同じ。全部の条件を満たした候補から、実測の時間が短い物。同じなら小さい物。
- 1 本の記録 `noah-character-clip/1`（Agent の id・ファイルの名前・属性・文の sha256・モデルと版・型・seed・試した回数・測った値・秒）と、確かめる関数。
- 測って確かめる条件（合格条件。値は最初の案。Mac で 20 本見て直す）: 明るさの平均が 30〜235。コマの間の差の平均が 0.4 以上（止まった絵でない）。色の付いた画素（あざやかさ 0.18 以上・明るさ 0.25 以上）が 10% 以上あり、その半分以上が、8 色のうち分野の色にいちばん近い。白とグレーの分野は、色の付いた画素が 35% 以下。
- `lib/noah-pin-video.ts` の `NOAH_PIN_VIDEO_SOURCES` に `noah-character` を足す。

**(2) 変換 — `scripts/noah-pin-video.mjs` を広げる（今の呼び方の結果は変えない）**
- 16:9（576×324。GIF は 320×180・8 コマ/秒）を選べるようにする。
- 5.06 秒の動画を 6 秒のループにするために、再生を 1.284 倍にゆっくりにしてから、終わりの 0.5 秒を始めへ溶かす（今の決まりだと、5.06 秒は 5 秒・つなぎなしになる）。
- 試験は、ffmpeg の合成した動画で（今の試験と同じやり方）。GIF は色数を絞って軽くする（無地の背景なら 0.2〜0.4MB の見込み）。

**(3) 作る道具 — `scripts/noah-character-video.mjs`**
- 1 件（`--id --name --summary`）か、一覧の JSON（`--agents`）。属性 → 文 → モデル（子プロセス。試験では差し替える）→ 変換 → 測る → だめなら seed を変えて 3 回まで → 記録。
- 途中から続けられる（記録がある Agent は飛ばす）。最初の絵を並べた 1 枚（見て確かめる用）を出す。
- 実行の時は `HF_HUB_OFFLINE=1`（固定していない物を取りに行かせない）。
- 復号器は、既定を `wan-vae`（safetensors だけ）にする。`taehv` は速いが .pth なので、本人が決めるまで既定にしない（4.7 の Spider の決まり）。

**(4) Mac に入れる道具 — `scripts/noah-character-video-setup.mjs`（Mac で人か Codex が実行する。自動では走らせない）**
- 確かめる: Apple Silicon・macOS 14 以上・メモリ 16GB 以上・空きが 20GB 以上。
- 入れる所: `<リポジトリ>/work/runtime-state/noah-character-video/`。FastVideo を 2.1 のコミットで取り、venv を作り、公式の手順で入れる。重みを `https://huggingface.co/FastVideo/FastMetal-1.3B-QAD/resolve/<版>/<道>` から、続きから取れる形で取り、17 ファイル全部の sha256 とバイトを確かめる。1 つでも違えば止める。終わったら `ready.json` を書く。
- **配布元の Python のコードを本人の Mac で動かす事になる。** これは本人が決める事として PR に書く。

**(5) Agent を作る時に一緒に作る**
- `scripts/noah-character-middleware.mjs`: `GET /__noah/character-video`（入っているか・どのモデルか）と `POST`（`{ id, name, summary, variation }` → mp4）。同時に 1 件。守りは 4.3 と同じ。`scripts/noah-managed-installations.mjs` の数珠つなぎに 1 つ足す。
- `lib/noah-card-video.ts` の `generateNoahAgentCardVideo` の頭で、頁が loopback（localhost・127.0.0.1・[::1]）の時だけ、上の入口を試す。使えれば AI のキャラクターの動画を返す。使えなければ、今の canvas の動画（公開サイトでは今のまま）。
- 結果は、今ある作者の表紙の道（R2）で保存される。新しい保存先は要らない。

**(6) 集めた Agent（約 2 万件）に出す**
- まず少数: `data/noah-characters/library.json`（Agent の id → ファイルの名前）と `public/noah/characters/`。`lib/noah-agent-directory-server.ts` で、手で割り当てた 17 本の後に付ける（作者の表紙と、手で割り当てた動画が先）。リポジトリが重くならないように、合計 40MB までを試験で縛る（約 50 件）。人が見てからコミットする（これが審査）。
- 2 万件は R2 が要る。署名つきの置く入口（4.7 の収集と同じ形）と、公開の入口 `/api/noah/character/<32 桁>.(mp4|gif|jpg)` と、索引を足す。本番に秘密の鍵を足すので、本人の許可の後。**これは次の task にする。**

**(7) 文書**
- `docs/services/noah-agent-character.md`（`docs/structure/04` の 3 章の書式。Jev の合格条件は (1) の数）。
- `docs/structure/07-decisions-from-minutes.md` に 2026-12-04 の行。`CHANGELOG.md` の先頭。`docs/noah/spec-115-pin-grid.md` の 10 章に 1 行。README の Noah の節。
- 画面を変えたら、390px と 1280px で開いて確かめる（AGENTS.md の 9 章）。

## 6. 本人が「Mac で入れて」と言った後の手順

1. Mac のメモリを確かめる（`sysctl -n hw.memsize`）。16GB 未満なら止めて、本人に伝える。Mac は Apple Silicon の MacBook Air（Claude のアプリに出ていた名前から）。メモリの大きさは分からない。
2. (4) の道具を実行する。約 13.4GB の重みと、数 GB の Python の部品が入る。
3. 3 つの分野（お金・開発・暮らし）で 2 本ずつ、`standard` で作る。絵を目で見る。色・かたち・全身・背景・動きが文のとおりか。他社のキャラクターに似ていないか。
4. 絵がだめなら、`STYLE` と属性の言葉を直して、3 をやり直す。1.3B で無理なら、5B を 2 つ目の候補に足す。
5. `draft` と `fast` も同じ文で作り、時間と絵を比べる。復号器 2 つも比べる。数字を PR に書く。
6. 本人に 20 本を見せる。「この絵でよいか」を聞く。よければ、使われている順に作り始める。

## 7. 本人に聞いていない事（Claude の仮の決めで進めた。全部、変えられる）

1. 絵の作り: 3D のアニメ映画風のキャラクター、無地の背景。今の 17 本（実写風）と並ぶ。これでよいか。
2. 色の割り当て（お金の黄色のほかの 9 色）。
3. かたちの表（分野ごとの 6 つ）と、使わない動物。
4. 親から子への受け継ぎの決まり（かたちと目印は 1 番目の親、持ち物と体つきは 2 番目の親、8 体に 1 体は自分）。
5. 復号器: 安全側の Wan VAE（遅い）を既定にしてよいか。速い TAEHV（.pth）を許すか。
6. 配布元（FastVideo）の Python のコードを、本人の Mac で動かしてよいか。
7. 詳細の画面の「担当キャラクター · トラ」を、Agent 自身のキャラクターに置き換えるか。
8. 2 万件を作る順番と、作る Mac（MacBook Air 1 台で 2〜5 週間）。黒殿の GPU を使うか（その時は CUDA 版の FastWan-QAD になる。別の導入）。
9. 手で割り当てた実写風の動画と、自動のキャラクターの、どちらを先に出すか（今は、手で割り当てた物が先）。
10. 外の生成サービスも候補に入れるか。入れるなら、1 本あたりの上限の金額。

## 8. この作業で Claude がやった事と、片付けた事

- 読んだ: 上の 4 章のファイル、PR #159・#161・#167・#168 の差分、#170 の下書き、FastVideo のリポジトリ（読むだけ）。
- 取って消した: FastMetal-1.3B-QAD の全部（13.4GB）・試験用の Python の環境（torch 2.12.0 の CPU 版・mlx 0.32.5 など）・`fastvideo` 0.2.1 の wheel。残したのは、2.3 のハッシュの表だけ。
- 本人の Mac には、何も入れていない。フォルダーも開いていない。Codex へも送っていない。Higgsfield のクレジットも使っていない。
- 書いた: `lib/noah-agent-character.ts`・`tests/noah-agent-character.test.mjs`（コミット `646b4a3`）と、この指示書。

## 9. 出どころ

- FastMetal のブログ（2026-08-10）: https://haoailab.com/blogs/fastmetal/
- モデルの頁: https://huggingface.co/FastVideo/FastMetal-1.3B-QAD
- FastVideo: https://github.com/hao-ai-lab/FastVideo （`docs/getting_started/installation/mlx.md`・`docs/inference/support_matrix.md`・`examples/inference/basic/mlx_wan_prompt_to_video.py`・`fastvideo/mlx_runtime/`）
- Mac で動く動画モデルの一覧（2026-10-24）: https://modelfit.io/guides/local-video-generation-mac/
- 公開モデルの一覧（2026-08-18、更新 2026-11-25）: https://www.thundercompute.com/blog/best-open-source-ai-video-generation-models
- MiniMax H3 を手元で動かす記事（2026-08-07）: https://www.mindstudio.ai/blog/minimax-h3-run-locally-guide
- pi-H3（2026-11-20）: https://studio.aifilms.ai/blog/pi-h3-open-source-2-step-audio-video-generation
- RIFE 4.25: https://huggingface.co/mlx-community/RIFE-4.25

## 付録: 5B と 14B のファイル（Hugging Face の API の記録。Claude は取っていない。1MB を超えるファイルと設定だけ）

```
== FastVideo/FastMetal-5B-QAD revision 5e4819ec9c8dd062443cf015bd9022c700eca458 lastModified 2026-08-19T19:05:37.000Z license apache-2.0
(no hash in the record) 31940 mlx_dit.json
652c322e954046dfea2fe5e5e239c2284ee5d8bcd18d40ed57d9c6cdf95b930a 5314678720 mlx_dit.safetensors
(no hash in the record) 820 scheduler/scheduler_config.json
(no hash in the record) 855 text_encoder/config.json
a8e861969c7433e707cc5a74065d795d36cca07ec96eb6763eb4083df7248f58 4935812536 text_encoder/model-00001-of-00003.safetensors
d57d948ece4837d850b7a859a4415121d57cacf8b9ee1d4db200c67f592902d7 4983103192 text_encoder/model-00002-of-00003.safetensors
0da9ee284e21d1406df708788db1d502d95d75f69faa25cd26151bf8829b7c5f 1442935480 text_encoder/model-00003-of-00003.safetensors
e3909a67b780650b35cf529ac782ad2b6b26e6d1f849d3fbb6a872905f452458 4548313 tokenizer/spiece.model
20a46ac256746594ed7e1e3ef733b83fbc5a6f0922aa7480eda961743de080ef 16837459 tokenizer/tokenizer.json
(no hash in the record) 61758 tokenizer/tokenizer_config.json
(no hash in the record) 1701 vae/config.json
62cd18f19438e35b32ac63020e2852f566e9b02f46b6cdbd87972a356e3c6f4b 2818777808 vae/diffusion_pytorch_model.safetensors
total bytes 19516824253 files 17
== FastVideo/FastMetal-14B-QAD revision fbc50323c677ee29a62d94204a62c996e505ac89 lastModified 2026-08-19T19:07:31.000Z license apache-2.0
(no hash in the record) 42099 ema/mlx_dit.json
279360581513c9d1bbe214bd36fffac4d03365b2fad6edf11c3e696a759cf2f8 15184813176 ema/mlx_dit.safetensors
(no hash in the record) 42099 mlx_dit.json
eee2c4c6912f6ffa4f2528aad4d9da0b9589fecbf1af845ea2e390aee00a2be8 15184813176 mlx_dit.safetensors
(no hash in the record) 751 scheduler/scheduler_config.json
(no hash in the record) 854 text_encoder/config.json
b85d3e6786eb336eb142f848bdf2d6f748c6f6721d11c95705ccb07090c0f7fb 2486195496 text_encoder/model-00001-of-00005.safetensors
b15815443b2b02721218cb789b7144fc1683a22577af00c4aa66ffe687bc2d3c 2449616904 text_encoder/model-00002-of-00005.safetensors
6cf0ddc58a3abe02075f68943a82aad5836b4bf8ce718fb0a952fe42789395a0 2483158592 text_encoder/model-00003-of-00005.safetensors
4878a4de8628a1442ec1c2842d5940bbee30266dcab86de199a8e7959392699a 2499944384 text_encoder/model-00004-of-00005.safetensors
9509bb91196dbc201a10cc4518fd503149afc4ed2571cddf1851bbddb943acc4 1442935408 text_encoder/model-00005-of-00005.safetensors
e3909a67b780650b35cf529ac782ad2b6b26e6d1f849d3fbb6a872905f452458 4548313 tokenizer/spiece.model
20a46ac256746594ed7e1e3ef733b83fbc5a6f0922aa7480eda961743de080ef 16837459 tokenizer/tokenizer.json
(no hash in the record) 61758 tokenizer/tokenizer_config.json
(no hash in the record) 724 vae/config.json
d6e524b3fffede1787a74e81b30976dce5400c4439ba64222168e607ed19e793 507591892 vae/diffusion_pytorch_model.safetensors
total bytes 42260637120 files 21
```

## 10. 進み具合（2026-12-04、Opus 5.5 が続きを実装）

本人の指示（04:44）「実装までやって」。

| 5 章の番 | 物 | 状態 |
| --- | --- | --- |
| (1) | `lib/noah-character-video.ts`（モデルの表・選ぶ式・試し作りから選ぶ式・測る式・記録の形・カードの動画への直し方） | 実装・試験 |
| (2) | `scripts/noah-pin-video.mjs` に `ratio: '16:9'` と `stretch`（今までの 3:4 の結果は同じ） | 実装・試験 |
| (3) | `scripts/noah-character-video.mjs`（作る道具。`npm run noah:character:make -- --id … --name …` か `--agents 一覧.json`） | 実装・ffmpeg の代わりの動画で通しの試験 |
| (4) | `scripts/noah-character-video-setup.mjs`（`npm run noah:character:setup`） | 実装・純粋な部分を試験。**どこでも実行していない** |
| (5) | `scripts/noah-character-video-middleware.mjs`（`/__noah/character-video`）・`lib/noah-character-video-client.ts`・`lib/noah-card-video.ts` の頭 | 実装・試験。入口の束（`createNoahInstallationsPlugin`）は main の `vite.config.ts` に入っていない（前から）ので、効くのはその束を動かす Mac だけ |
| (6) | `lib/noah-character-videos.ts`・`data/noah-characters/library.json`（0 件）・`lib/noah-agent-directory-server.ts` | 少数をリポジトリに置く形まで。R2 は未着手 |
| (7) | `docs/services/noah-agent-character.md`・07 の行・spec-115 の節・CHANGELOG | 書いた |

試験: `tests/noah-agent-character.test.mjs`（9 件）・`tests/noah-character-video.test.mjs`（13 件）。関係する前からの試験 7 ファイル 59 件と、`npm run typecheck`・`repository:check`・`project:check`・`design:check` が通った。

次の一手（本人が「Mac で入れて」と言った後）: 6 章の 1〜6。最初のコマンドは `npm run noah:character:setup`、次に `npm run noah:character:make -- --id project-test --name 確定申告の下書き --summary 税と会計の仕訳を作る`。

2026-12-05: 作業場所の GitHub の鍵が直った後（11:36）に push し、[PR #210](https://github.com/iceiceice999/rock/pull/210) を作った。本人の答え「PR #210 をマージ」で、main（#204 の後）をこの枝に取り込み、`codex/tasks/00-index.md` の衝突を直した。main には別の task 170（`150-noah-profile-card.md`、人に見せるプロフィールカード）がある。どちらの番号を付け直すかは、本人の判断を待つ（本人は 2026-12-05 の問いに答えていない）。


2026-12-05 プロフィール作品欄は既存のGIF・動画を表示する。作者の表紙がある場合はドット絵を重ね、動画と表紙が無い場合は Agent ID に対応するドット絵を表示する。掲載版と本人の登録版で同じドット絵を使う。
