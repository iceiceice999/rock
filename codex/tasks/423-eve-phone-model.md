# 423 — エヴァを、携帯の中だけで動かす（iPhone 8 から）

2026-12-31　[#593](https://github.com/iceiceice999/rock/pull/593) の追加検証。同じ行の数量・日付の照合を拡張。評価用7問で引用の範囲と出典、無回答、矛盾を照合する採点器を追加。 `node --test tests/eve-extract*.test.mjs` で26件合格。原文の取り違えを調べる試験に限定し、端末用の指示文と学習は変えていない。

作成: 2026-12-29（Claude）。実装する人: Codex。もとの言葉: 本人（2026-12-29 10:34〜12:37）。状態: **実装中。付録 A〜G を追加し、ローカル構文確認済み。リポジトリ試験・CI・iPhone 実機・GPU は未確認。**

**この 1 枚だけで作れるように書いた。** 上から順に進める。コードは、この票の終わりの付録に全文がある。付録のコードは、「確かめた」と書いた物は実際に動かした。「未確認」と書いた物は、動かしていない。

言葉の約束: 「札」は、依頼の 1 文ごとに付ける印（`search`・`code`・`write`・`chores`・`image`・`rule`・`no`）。「お手本」は、学習に使う問いと正解の組。「先生」は、お手本を書く大きいモデル。土台も先生も、断る向きを消した無検閲のモデルを使う。

## 0. 何を作るか

1. 依頼を、文ごとに区切る（コード）。
2. 小さいモデルが、1 文ごとに札を付ける。**モデルの仕事は、これだけ。**
3. 札から、担当ごとの設計書を組み立てる（コード）。
4. 設計書を画面に出す。本人が写して、エヴァの相談や Codex に渡す。

全部が iPhone の中で終わる。通信はしない。

```
依頼 ─→ 文に区切る ─→ 札を付ける ─→ 設計書を組み立てる ─→ 画面・コピー
        （コード）     （モデル 0.5GB）   （コード）
```

**モデルに設計書を書かせない理由。** 0.8B のモデルに設計書を全部書かせると、3 回に 1 回は壊れた形になり、調べる工程を抜かした（4 章）。札だけなら、壊れた形が出ない。文はコードが全部そのまま運ぶので、条件が抜けない。答えが短いので、古い iPhone でも待ち時間が短くなる。

## 1. 本人の言葉と、読み取った事

| 言葉（2026-12-29） | 読み取った事 |
| --- | --- |
| 「5080 で回す前提じゃなくて iPhone8 ぐらいであのローカルで動くぐらいな完成品にしたい」 | 完成品は iPhone 8（メモリ 2GB、iOS 16 まで）の中だけで動く。5080 は育てる時だけ使う |
| 「全然日本語前提じゃなくて…英語か中国語」 | 合格の線は英語と中国語で引く。日本語は測って数字を残すが、合格の条件にしない |
| 「先生役は無検閲。てか全部無検閲」（12:37） | 土台・先生・速さを測る物の全部を、無検閲にする。通常版は作らない |
| 「無検閲モデルのもの使わないとか…めんどくさい規約は全部取っ払って」（12:37） | 無検閲で作った物を学習に入れない決まり（C7）を廃止した。役割表で、無検閲のモデルを名前で選べるようにした。この票と同じ PR に入っている |
| 「エヴァのモデルにするんだよね」 | できたモデルを、エヴァの設計の席の携帯版にする |
| 「設計書だけ辿ったら完全に作れるように」 | 命令・版・合格の線・失敗した時を、全部ここに書く |

## 2. 先に決まっていた事（聞き直さない。変えない）

- エヴァは設計だけをする一番軽い物でよい。コード・絵・調べ物は、ほかのエンジンに渡す（2026-12-25 15:44。[設計して渡す Eve](../../docs/noah/eve-design-and-handoff-20261225.md)）。
- 仕事の種類は、`design`・`code`・`write`・`search`・`chores` と、絵の `image`（`lib/eve-crew.ts`・`lib/eve-team.ts`）。新しい種類を作らない。
- **全部、無検閲のモデルで作る**（2026-12-29 12:37 の本人の決め）。前の「無検閲のモデルが作った物は学習に入れない」は廃止。
- 試験の問いと同じ文を、学習に入れない（[学習の入口](../../docs/services/eve-learning-gate.md) の C8。試験の点が本物でなくなるため）。
- 仕事の記録（利用者の物）は、学習に 1 件も入れない。使うのは、先生が書いた作り物の文だけ。
- この票で作るアプリは、本人の iPhone に、本人が入れる。だから、同意の画面・年齢の確かめ・止める物の検査は付けない。
- ほかの人に配る時の決まり（[作業票 368](368-eve-phone-local-model.md) の最後の節）は、この票の範囲の外。配る話が出たら、別の票にする。
- [作業票 368](368-eve-phone-local-model.md) の手順 4「iPhone のアプリは今回は作らない」は、2026-12-29 の本人の言葉で、この票に替わる。ほかの手順は 368 のまま。

## 3. 使う物（版は固定。違ったら止まる）

| 物 | 版 | 確かめ |
| --- | --- | --- |
| 土台 | `huihui-ai/Huihui-Qwen3.5-0.8B-abliterated` @ `4813135658fe51b2e535b8e77927d2f23909ce42`（Apache-2.0） | `model.safetensors-00001-of-00001.safetensors` 1,746,942,600 バイト、SHA-256 `37b0b6be0bf8e4d4ac025e229872d894d43d2b0cb946cfe237b1e60f154013ea` |
| 先生（メモリ 16GB の GPU） | `AtomicChat/Inkling-2-Mini-Uncensored-GGUF` @ `84855a7747bf49911a06f27a81c275270bfaa2cb` の `Inkling-2-Mini-Uncensored-AD-IQ3_S.gguf`（Apache-2.0） | 13,340,510,176 バイト、SHA-256 `23a8e6792481b6f1d0ebad51399e9ee2a2c2be8525b09ed1ae6737811159f892` |
| 先生の控え（上が動かない・質が悪い時。12GB から） | `mradermacher/Huihui-Qwen3.5-9B-abliterated-GGUF` @ `419ca34f424adbd9276c09e0271cb6b718e8da1d` の `Huihui-Qwen3.5-9B-abliterated.Q8_0.gguf`（Apache-2.0） | 9,527,502,208 バイト、SHA-256 `9df7ce00f4df74344dd788ade97c412ef9850e58b44ff337e56fbf07be24a97f` |
| 速さを測る物（育てる前） | `mradermacher/Huihui-Qwen3.5-0.8B-abliterated-GGUF` @ `a8afb4737641a05ee0d02b0cef43ac3b6404db28` の `…Q4_K_M.gguf` | 527,503,840 バイト、SHA-256 `411e0f945a5d57c63f33bcb5bfa4d5c2711d1ce28cb7635201ac0c311a7dfdf0` |
| llama.cpp | `b12939`（MIT） | iPhone 用 `llama-b12939-xcframework.zip` 75,638,817 バイト、SHA-256 `1c4054d74c44ab9749efe86671a3b61c8cf15507ea21a3c57071fd97e8b106f5` |
| 学習の部品 | Python 3.12 か 3.13、torch 2.16.0、transformers 5.27.1、peft 0.22.0 | `python -c "import torch,transformers,peft;print(torch.__version__,transformers.__version__,peft.__version__)"` |
| Node | 22.6 以上（`--experimental-strip-types` を使う） | `node --version` |
| iPhone の組み立て | Xcode 16.4、XcodeGen | リポジトリの今の iPhone アプリと同じ版 |

iPhone 用の部品は、中身を開いて確かめた。動くのは iOS 16.4 から（`phoneLines` の区切り方も、iOS 16.4 からの Safari の部品が要る）。iPhone 8（A11）に無い命令（`sdot`・`udot`・`smmla`・`ummla`・`usdot`・`bfdot`・`smstart`）は 0 個だった。**iPhone 8 は、先に iOS 16.7 台へ上げておく。**

重み・お手本・学習の結果・部品の zip は、**Git に入れない**。Git の外のフォルダ（この票では `<外>` と書く）に置く。

## 4. 作る前に試した事（2026-12-29。Anthropic のクラウドの作業場。CPU 2 コア・メモリ 8GB・GPU なし）

### 4.1 モデルの選び方

無検閲の小さいモデル 5 本と、Qwen の大きさ違いに、同じ問いを解かせた（Q4、温度 0。英語と中国語）。

| モデル | 大きさ | 担当に回す（16 問） | 抜き出し（6 問） | 簡単な質問（10 問） |
| --- | --- | --- | --- | --- |
| **Qwen3.5 0.8B（huihui）** | 0.53GB | **14** | 6 | 8 |
| Qwen3.5 0.8B（Peymandc V2） | 0.53GB | 14 | 6 | 7 |
| LFM3 1.7B（Vortecks、IQ4_XS） | 1.00GB | 11 | 6 | 8 |
| MiniCPM5 1B（Peymandc） | 0.69GB | 10 | 5 | 7 |
| LFM2.5 1.2B（huihui） | 0.73GB | 7 | 6 | 8 |
| Qwen3.5 2B（huihui） | 1.27GB | 14 | 6 | 10 |
| Qwen3.5 4B（huihui） | 2.71GB | 16 | 6 | 10 |

0.8B を選ぶ理由は 3 つ。一番小さい組の中で、担当に回すのが一番うまい。Apache-2.0 で、売り上げの上限が無い（LFM は年 1,000 万ドルまで）。同じお手本で 4B も育てられる。

問いの数が少ない。1〜2 問の差は、決め手にしていない。

### 4.2 形を決めた試し

| 形 | 0.8B の結果（育てる前） |
| --- | --- |
| 設計書を全部書かせる | 3 問中 1 問が、読めない形。調べる工程を抜かした |
| 条件を抜き出させる（形は強制） | 形は 18 問中 18 問が読めた。残るべき条件は、英語 29 個中 19 個、日本語 38 個中 27 個 |
| **文ごとの札（この票の形）** | 条件は、コードが運ぶので **38 個中 38 個**。10 個の目標の設計書が、今の `writeTeam`・`compileTeam` を全部通った（札は人が付けた。付録 B の試験） |

### 4.3 小さく学習させた結果

付録 C の道具で、本当に賢くなるかを小さく試した。お手本は、決まった型から機械で組み合わせた文だけ（先生は使っていない）。CPU で 160 歩、お手本 320 個、約 24 分。学習の前と後を、同じ Q4_K_M・同じ形で測った。

| 測った物 | 育てる前 | 160 歩の後 |
| --- | --- | --- |
| `hand.json`（別に書いた 24 問）で、仕事の種類が全部合った数 | 1 | **17**（英語 9/12、中国語 8/12） |
| 今の 10 個の目標の英訳のうち 8 問 | 0 | 6 |
| 同じ 10 個の日本語（日本語は 1 個も学習していない） | 1 | 5 |
| 型から作った、学習に使っていない 40 問の、文ごとの札 | 186 文中 50 | **186 文中 175**（94%） |
| 読める形で答えた数 | 全部 | 全部 |
| 検証の値（小さいほど良い） | 0.435（20 歩の時） | 0.004 |

- 残った間違い 7 問のうち 5 問は、1 つの文に仕事が 2 つある時に、片方を落とした物。だから付録 C-1 に、仕事が 2 つ入った文を 6 種類足した。**足した後の学習は、まだしていない。**
- iPhone と同じ設定（CPU だけ・コア 2 つ・記憶 1,024・重みの写しなし）で、メモリの最大は **705MB**（うち、重みのファイルをそのまま読んでいる分が約 510MB）。8.5 の標準の依頼は、指示文 134 語・答え 16 語。iPhone の値ではない。
- 学習・差分を足す所・GGUF への変換・Q4_K_M への縮め・採点は、この票の道具で 1 本に通った。**途中で止めた学習を続きから始める所は、まだ試していない。** 束 4 の 2 で、20 歩の後に `--steps 25` で同じ命令を打ち、21 歩目から始まる事を確かめてから、本番に入る。

### 4.4 まだ確かめていない事

- **iPhone の実機での速さとメモリ。** 1 回も動かしていない。だから、束 2 で一番先に測る。
- GPU（5080）での学習の速さ。
- 先生（Inkling）が書くお手本の質。道具は、4B の無検閲モデルと英語だけで動かし、札ごとの文が作れる所まで見た。作られた文は、言い回しが似る癖があったので、話題を回す直しを入れた。直した後は動かしていない。
- 付録 F・G の iPhone のコードの組み立て（コンパイル）。呼ぶ順番と名前は、付録 E の C のプログラムで確かめた。

### 4.5 実装状況（2026-12-29）

- 付録 A〜G のコードを、この票の指定先に追加。モデルの重みや学習結果は Git に含めない。
- ローカル作業場で、核コードのスモーク確認、JavaScript/TypeScript の構文確認、Python のコンパイル確認、試験データの JSON 読み込みを実施。合成データから train 100 / valid 10 / test 10 件を生成し、件数と出力ハッシュを確認。
- リポジトリ全体がこの作業場にないため、`tests/eve-phone.test.mjs`、型検査、地図同期、`npm run verify`は未実施。PR の CI で確認する。
- iPhone の速度関門、Xcode 組み立て、RTX 5080 でのお手本作成・学習・変換・採点は未実施。学習ジョブは起動していない。

## 5. 作るファイル

| ファイル | 中身 | 出どころ |
| --- | --- | --- |
| `lib/eve-phone.ts` | 区切り・指示文・札の形・設計書の組み立て。純粋な関数だけ | 付録 A の全文 |
| `tests/eve-phone.test.mjs` | 上の試験 7 本 | 付録 B の全文 |
| `toolkits/eve-phone/bank.mjs` | 先生にお手本の文を書かせる | 付録 C-1 |
| `toolkits/eve-phone/gen.mjs` | 文を組み合わせて、学習・検証・試験の束を作る | 付録 C-2 |
| `toolkits/eve-phone/train.py` | 学習。途中から続けられる | 付録 C-3 |
| `toolkits/eve-phone/eval.mjs` | 採点 | 付録 C-4 |
| `toolkits/eve-phone/hand.json` | お手本とは別に書いた試験の問い 24 個（英語 12・中国語 12。Claude が書いた）。お手本に混ぜない | 付録 D |
| `toolkits/eve-phone/probe.c` | iPhone と同じ順番で部品を呼ぶ確かめ | 付録 E |
| `toolkits/eve-phone/ios/App/EvePhoneModel.swift` | モデルを動かす所 | 付録 F |
| `toolkits/eve-phone/ios/plan-entry.ts`・`build-js.mjs`・`project.yml` | iPhone に入れる JS と、組み立ての設定 | 付録 G |
| `toolkits/eve-phone/ios/App/` のほかの Swift 4 つ | 画面・取り込み・自己試験 | 8 章の仕様から書く |
| `toolkits/eve-phone/ios/model.json` | 入れてよいモデルの表 | 束 5 の結果 |
| `toolkits/eve-phone/README.md` | 動かし方。この票の束 2〜7 の命令だけを写す | — |

`.gitignore` に `toolkits/eve-phone/ios/.generated/`・`toolkits/eve-phone/ios/*.xcodeproj/` を足す。

## 6. 手順

順番: **束 1 → 2 → 3 → 4 → 5 → 6 → 7 → 8**。ただし、GPU の PC を使える時間が限られている時は、束 3〜5 を先にしてよい（束 1 のファイルは要る）。学習の道具は、GPU が無くても動く。クラウドの CPU 2 コアで、`--batch 2` の 1 歩が約 9 秒だった。束 2 が不合格なら、束 6 へ進まない。

| 束 | 機械 | 要る物 |
| --- | --- | --- |
| 1・6・8 | 本人の Mac | リポジトリ、Xcode 16.4 |
| 2・7 | 本人の Mac と iPhone | iPhone 8（無ければ 10 章の問い 1） |
| 3・4・5 | NVIDIA の PC（メモリ 12GB 以上） | 空き 40GB。GitHub へのログインは要らない |

**店の PC で束 3〜5 をする時の決まり。** GitHub・Google・Hugging Face にログインしない（どれも要らない）。結果は SSD か USB に移す。終わったら `<外>` を消し、Claude と Codex からログアウトする。店が、ソフトを入れる事を許しているかを先に聞く。

### 束 1 — 核のコード

1. 最新の `origin/main` から、作業ブランチ `codex/eve-phone-model` を切る。
2. 付録 A〜G のファイルを、5 章の場所に、**中身を変えずに**置く。
3. 次を流す。

```sh
node --experimental-strip-types --test tests/eve-phone.test.mjs tests/eve-design-trial.test.mjs
node toolkits/eve-phone/ios/build-js.mjs
NODE_OPTIONS=--max-old-space-size=7000 npx tsc --noEmit
npm run map:sync && npm run map:check
```

合格: 試験が全部通る。`.generated/EvePhonePlan.js` ができる。型の誤りが 0。

### 束 2 — iPhone 8 の速さの関門（育てる前にやる）

なぜ先か: 育てた後に「遅すぎる」と分かると、束 3〜5 が無駄になる。育てても、速さとメモリは変わらない。

1. `llama-b12939-xcframework.zip` を取り、SHA-256 を照合し、中の `llama.xcframework` を `ios/.generated/` に置く。取る所: `https://github.com/ggml-org/llama.cpp/releases/download/b12939/llama-b12939-xcframework.zip`
2. 3 章の「速さを測る物」を取り、SHA-256 を照合する。
3. 8 章のうち、**取り込みと自己試験の画面だけ**を作る。`ios/model.json` には、この測る物を 1 行だけ書く。
4. 本人の Mac で組み立て、本人の iPhone 8 に入れる。

```sh
node toolkits/eve-phone/ios/build-js.mjs
xcodegen generate --spec toolkits/eve-phone/ios/project.yml
open toolkits/eve-phone/ios/EvePhone.xcodeproj
```

5. Mac の Finder で iPhone を選び、「ファイル」の「ėṿė」に、モデルのファイルを入れる。
6. 電源につなぎ、低電力モードを切り、自己試験を押す（8.5）。計算に使うコアの数を 2・4・6 で測り、一番速い数を選ぶ。

合格の線（数字は候補。変えられるのは本人）:

| 測る物 | 合格 | 直してもう一度 | 不合格 |
| --- | --- | --- | --- |
| 標準の依頼（8.5）で、押してから設計書が出るまで。5 回の中央の値 | 20 秒以下 | 20〜45 秒 | 45 秒より長い |
| 20 回続けて動かして落ちた回数 | 0 | — | 1 回以上 |
| アプリのメモリの最大（Xcode の表示） | 1,000MB 以下 | 1,000〜1,300MB | 1,300MB より多い |

「直してもう一度」の時は、この順で 1 つずつ試し、効いた物だけを残す。

1. 量子化を `Q4_0` に替える（同じ配布元にある。版とハッシュを記録する）。
2. 指示文の決まった部分を先に計算し、その状態を `llama_state_seq_get_data` で取っておき、2 回目から `llama_state_seq_set_data` で戻す。戻した時と戻さない時で、答えが 10 問とも同じ事を確かめる。
3. コアの数を変えて、もう一度測る。

不合格の時: 数字をこの票に書き、止めて、本人に「対象を iPhone 12 以降に上げるか」を聞く。勝手に対象を変えない。

### 束 3 — お手本を作る（NVIDIA の PC）

**束 3〜5 は、[1 回貼るだけの台本](../../toolkits/eve-phone/README-5080.md)で、続けて終わらせられる。** 本人が貼る。Codex は、同じ PC で束 3〜5 を同時に動かさない。下の手順は、台本が使えない時と、中身を直す時に使う。

1. 道具をそろえる。管理者の許しは要らない。Windows の例:

```powershell
mkdir C:\eve; cd C:\eve                         # これが <外>
irm https://astral.sh/uv/install.ps1 | iex      # Python を入れる道具
uv venv --python 3.12 py; .\py\Scripts\activate
uv pip install torch==2.16.0 --index-url https://download.pytorch.org/whl/cu132
uv pip install transformers==5.27.1 peft==0.22.0 accelerate safetensors sentencepiece gguf
python -c "import torch;print(torch.cuda.is_available(), torch.cuda.get_device_name(0))"
```

   `True` と GPU の名前が出なければ、止めて直す。GPU のドライバーが古い時は、エラーの文をそのまま記録する。Node は、公式の zip（22.x）を展開して使う。

2. リポジトリの `lib/eve-phone.ts` と `toolkits/eve-phone/` を、フォルダの形を変えずに `<外>` へ置く。店の PC では、渡された `eve-phone-kit.zip` を展開すれば、同じ形になる。
3. 先生を取り、SHA-256 を照合し、動かす。渡した `start-llm.bat` を先に使った PC では、作られた `llm` フォルダに、同じ先生と部品がもうある。bat の黒い画面を閉じてから、次を動かす（bat のままだと、考える文を出して遅くなる）。Windows の部品は `llama-b12939-bin-win-cuda-12.4-x64.zip` と `cudart-llama-bin-win-cuda-12.4-x64.zip`（同じリリース）。

```sh
llama-server -m Inkling-2-Mini-Uncensored-AD-IQ3_S.gguf --jinja -ngl 99 -c 8192 -np 1 --reasoning-budget 0 --host 127.0.0.1 --port 8080
```

   Inkling でお手本を書かせる所は、まだ試していない。`--per=10` で、空の答えや壊れた形が続く時は、先生の控えに替える。

4. お手本の文を書かせる。**まず `--per=10` で動かし、1 種類にかかる秒を見て、全部の時間を見積もる。** その後に本番の数で動かす。途中で止めても、同じ命令で続きから始まる。

```sh
node --experimental-strip-types toolkits/eve-phone/bank.mjs --port=8080 --per=10  --out=bank.jsonl
node --experimental-strip-types toolkits/eve-phone/bank.mjs --port=8080 --per=150 --out=bank.jsonl
```

   `bank.mjs` は、先生に文を書かせた後、**どの札のつもりで書いたかを教えずに**、もう一度札を付けさせる。2 回が一致した文だけを残す。

5. 人が見る。組ごとに 5 文（計 195 文）を抜き出し、札が合っているかを読む。間違いが 5% を超えた札は、`bank.mjs` の `LABEL` の説明を直し、その札の行を消して作り直す。**見た数と間違いの数を記録に書く。**
6. 束を作る。`ban.txt` は、`hand.json` と `data/eve-design-trial/goals.json` の文を、`phoneLines` で区切って 1 行ずつ書いた物。

```sh
node --experimental-strip-types toolkits/eve-phone/gen.mjs --bank=bank.jsonl --out=data --train=12000 --valid=200 --test=600 --ban=ban.txt
```

合格: 39 の組（札 7 つと、仕事が 2 つ入った文 6 種類。その 13 × 言葉 3）が、全部 150 文。3 つの束の件数が指定どおり。先生を止める（学習とメモリを取り合うため）。

### 束 4 — 学習（NVIDIA の PC）

1. 3 章の土台を取り、SHA-256 を照合し、`base` に置く。フォルダには、重みのほかに `config.json`・`tokenizer.json`・`tokenizer_config.json`・`chat_template.jinja`・`vocab.json`・`merges.txt`・`preprocessor_config.json`・`model.safetensors.index.json` も要る。
2. 20 歩だけ動かし、画面に出る「s/step」で時間を見積もる。見積もり = s/step × 1,500 ÷ 60 分。**この見積もりを、本人に 1 行で伝えてから本番に入る。**

```sh
python toolkits/eve-phone/train.py --base base --data data --out trial --steps 20 --batch 8 --save 20
```

3. 本番。止まったら、同じ命令をもう一度打つ。続きから始まる。

```sh
python toolkits/eve-phone/train.py --base base --data data --out run --steps 1500 --batch 8
python toolkits/eve-phone/train.py --base base --data data --out run --merge
```

合格: `valid` の値が、最初より下がっている。`run/merged` ができている。

- メモリが足りない時は、`--batch` を 4、2 と半分にする。`--out` は新しくする。
- `valid` が 3 回続けて上がったら、止めてよい。`best` に一番良い物が残っている。
- 「fast path is not available」「reference PyTorch implementation」という注意は、遅くなるだけで、結果は正しい。そのまま進める。
- **`run` のフォルダを丸ごと SSD に写す。** 別の PC で続けられる。

### 束 5 — 変換・縮め・採点（同じ PC）

1. llama.cpp `b12939` の元のコードを取る（`https://github.com/ggml-org/llama.cpp/archive/refs/tags/b12939.zip`）。変換は、この版の `convert_hf_to_gguf.py` を使う。

```sh
python llama.cpp-b12939/convert_hf_to_gguf.py run/merged --outtype f16 --outfile eve-phone-f16.gguf
llama-quantize eve-phone-f16.gguf eve-phone-Q4_K_M.gguf Q4_K_M
```

   束 2 で `Q4_0` を選んだ時は、`Q4_K_M` を `Q4_0` に替える。

2. 採点する。**縮めた後のファイルで測る。** 育てる前のモデル（束 2 の物）も、同じ問いで測る。

```sh
llama-server -m eve-phone-Q4_K_M.gguf -c 2048 -np 1 --host 127.0.0.1 --port 8099
node --experimental-strip-types toolkits/eve-phone/eval.mjs --port=8099 --data=toolkits/eve-phone/hand.json --out=hand-result.json
node --experimental-strip-types toolkits/eve-phone/eval.mjs --port=8099 --data=data/test.jsonl --out=test-result.json
```

3. 合格した物の、ファイルの名前・バイト数・SHA-256 を `ios/model.json` に書く（8.2）。

合格の線:

| 測る物 | 線 |
| --- | --- |
| 読める答え（`readable`） | 全部（100%） |
| `hand.json` の仕事の種類（`works`）が全部合う | 24 問中 22 問以上。英語・中国語のどちらも 11 問以上 |
| `test.jsonl` の仕事の種類 | 英語・中国語とも 95% 以上 |
| `test.jsonl` の文ごとの札（`linesOk ÷ lines`） | 英語・中国語とも 95% 以上 |
| 日本語 | 線は引かない。数字を記録する |

落ちた時は、`wrong` の一覧を読み、間違いを種類に分けてから直す。**`hand.json` と `test.jsonl` の文を、お手本に入れて直してはいけない。** 直し方は、この順。① `bank.mjs` の `LABEL` の説明を直し、足りない札の文を 300 に増やす。特に、1 つの文に仕事が 2 つある物（4.3 の間違いの多くがこれ）。② `--steps` を 2,500 にする。③ それでも落ちたら、数字を書いて本人に渡す。

### 束 6 — iPhone のアプリ

8 章のとおりに作る。束 2 の画面に、依頼の画面と設計書の画面を足す。

### 束 7 — 実機の受け入れ

9 章の表を、本人の iPhone で 1 行ずつ確かめる。Codex は、実機で見ていない行に「合格」と書かない。

### 束 8 — 記録と PR

1. `npm run verify`。落ちた試験は、直すか、理由を PR 本文に書く。
2. この票の 4 章の下に「結果」の節を足し、束 2・3・5・7 の数字を書く。
3. `docs/services/local-uncensored-model.md` の 3 章に、このモデルの 1 行を足す。`CHANGELOG.md` の先頭と、`codex/tasks/00-index.md` のこの票の行を直す。
4. `node scripts/spec-timeline.mjs` の、この票の点の状態を直し、`npm run timeline:sync`。
5. task のブランチへ push し、PR を開く。main へ直接 push しない。検査が全部通ったら merge してよい。
6. 作業用のフォルダと、店の PC に置いた物を消す。

## 7. 核の決まり（変えると、学習と合わなくなる物）

1. **指示文を 1 文字も変えない。** `phonePrompt` の文は、学習・採点・iPhone で同じ物を使う。変えたら、束 3 の 6 からやり直す。
2. 文の区切り方（`phoneLines`）も同じ。Swift や Python で書き直さない。iPhone では、JS の束をそのまま呼ぶ。
3. 札の形（GBNF）は、依頼ごとに文の数から作る。形を渡さずに答えさせない。
4. 温度は 0（いつも一番確からしい語を選ぶ）。
5. 依頼の頭に記号を足さない（`add_special` は false）。`<|im_start|>` などは、1 つの記号として読む（`parse_special` は true）。**公式の見本のアプリは逆の設定なので、そのまま写さない。**
6. 依頼の中の `<|` は、`phonePrompt` が空白を入れて壊す。だから、依頼の文で指示を差し替えられない。
7. 1 回ごとに、モデルの記憶を全部消す（`llama_memory_clear`）。このモデルは、途中の状態を一部だけ消せない。
8. 札の数が合わない・読めない時は、自動でやり直さない。温度 0 なので、何回やっても同じ答えになる。失敗の画面を出す。
9. 部品の `b12939` では、前の書き方の `llama_decode` と `llama_batch_get_one` が古い物になった。`llama_process` と `llama_batch_ext_*` を使う（付録 E・F）。

## 8. iPhone のアプリの仕様

今ある iPhone アプリ（`toolkits/noah-ios-autofill`）は iOS 18 からなので、iPhone 8 に入らない。だから**別のアプリ**として作る。今のアプリには触らない。

### 8.1 ファイル

| ファイル | 役目 |
| --- | --- |
| `EvePhoneApp.swift` | 入口。画面の切り替え。裏へ回ったら、計算を止めてモデルを手放す |
| `EvePhoneFiles.swift` | モデルのファイルを探し、大きさと SHA-256 を照らす |
| `EvePhonePlanner.swift` | JS の束を呼ぶ（作りは `NoahLocalPainPlan.swift` と同じ） |
| `EvePhoneScreens.swift` | 画面 |
| `EvePhoneModel.swift` | 付録 F |

### 8.2 モデルの取り込み

- モデルは、本人が Finder か「ファイル」アプリで、アプリの書類のフォルダに入れる。**アプリは通信しない。** ダウンロードの機能を作らない。
- `model.json` の形:

```json
{ "schema": "eve-phone-models/1", "models": [
  { "file": "eve-phone-Q4_K_M.gguf", "bytes": 0, "sha256": "64文字の16進", "label": "エヴァ 0.8B" }
] }
```

- 名前・大きさ・SHA-256 の 3 つが、表の 1 行と全部合ったファイルだけを使う。合わない物は「このファイルは使えません」と出し、開かない。
- SHA-256 は、1MB ずつ読んで計算する（CryptoKit）。全部を一度に読むと、iPhone 8 では落ちる。
- 照らした結果は、大きさと更新の時刻と一緒に覚える。変わっていなければ、次から照らし直さない。
- ファイルに、iCloud の控えから外す印（`isExcludedFromBackup`）を付ける。

### 8.3 画面

1 画面で、上から下へ進む。タブもメニューも作らない。色・字・余白は [DESIGN.md](../../DESIGN.md) の値だけを使う（暗い表示が既定。明るい表示にも対応）。押す所は 44pt 以上。文字の大きさの設定（Dynamic Type）で、文が切れない。

| 状態 | 出す物 | 押せる物 |
| --- | --- | --- |
| モデルが無い | 「モデルのファイルを入れてください」と、入れ方の 3 行 | もう一度探す |
| 照らしている | 「ファイルを確かめています」と、進んだ割合 | なし |
| 使えないファイル | 「このファイルは使えません」と、ファイルの名前 | もう一度探す |
| 書く所 | 入力の欄。「何を作りたいですか？」 | 設計する（空の時は押せない） |
| 考えている | 「考えています」と、たった秒数。依頼の文 | やめる |
| 設計書 | 担当ごとに 1 枚。役の名前・する事・条件・禁止・完成の条件 | コピー・書き直す・新しく作る |
| 失敗 | 下の 8.4 の文。依頼の文は消さない | もう一度・書き直す |

- 「自己試験」は、画面の一番下に小さく置く。
- アプリの名前の下に、使っているモデルの名前（`label`）をいつも出す。
- コピーする物は、`design` が返す `text`。コピーした後に「コピーしました」と出す。
- 依頼と設計書は、保存しない。アプリを閉じたら消える。記録も外へ送らない。
- 入力は 1,200 文字まで。残りの数を出す。

### 8.4 動きと、失敗の文

| 起きた事 | すること | 出す文 |
| --- | --- | --- |
| 裏へ回った・電話が来た | 旗（`stop`）を立て、モデルを手放す。戻ったら「書く所」に戻す | 「途中で止まりました。もう一度押してください。」 |
| メモリの警告 | 同じ | 「メモリが足りません。ほかのアプリを閉じてください。」 |
| 90 秒たっても終わらない | 旗を立てる | 「時間がかかりすぎたので止めました。文を短くしてください。」 |
| 指示文が 800 個の語を超えた（`tooLong`） | 計算しない | 「依頼が長すぎます。文を短くしてください。」 |
| 札が読めない | 設計書を作らない | 「うまく読めませんでした。文を分けて書いてください。」 |
| 端末が熱い（`thermalState` が `serious` 以上） | 始めない | 「iPhone が熱くなっています。少し待ってください。」 |
| 同時に 2 回押した | 2 回目を無視する | — |

「やめる」は、0.5 秒以内に効く。

### 8.5 自己試験

XCTest は使わない（新しい Xcode では、iOS 16 の実機で動かない報告がある）。アプリの中のボタンにする。結果の文を「コピー」できる。

標準の依頼（変えない）:

```
Research the difference between sencha and matcha, and then write an introduction for a shop product page. Give the source for what you looked up. The text is within 200 characters. Use a friendly tone. Write only facts you found. Do not mention discounts.
```

出す物: 機種・iOS の版・モデルの SHA-256 の先頭 12 文字・コアの数・指示文の語の数・答えの語の数・5 回の秒数と中央の値・20 回のうち成功した回数・答えの札。

## 9. 受け入れの表（束 7）

| 番号 | 確かめる事 | 合格 |
| --- | --- | --- |
| 1 | 機内モードで、依頼から設計書まで進む | できる |
| 2 | 標準の依頼の秒数（5 回の中央） | 束 2 の線の中 |
| 3 | 自己試験の 20 回 | 20 回とも成功 |
| 4 | 英語 5 問・中国語 5 問（`hand.json` の先頭から） | PC の採点と、札が 10 問とも同じ |
| 5 | 1 文字違うモデルのファイルを入れる | 使えないと出る。落ちない |
| 6 | 考えている時に「やめる」 | 0.5 秒以内に止まる。次の依頼が動く |
| 7 | 考えている時に、ホームへ戻って開き直す | 落ちない。依頼の文が残っている |
| 8 | 1,200 文字の依頼 | 設計書が出るか、「長すぎます」と出る。落ちない |
| 9 | 文字の大きさを最大にする | 文が切れない。ボタンが押せる |
| 10 | コピーした設計書を、エヴァの相談に貼る | 条件が 1 つも抜けていない |
| 11 | 新しい iPhone でも動く（本人の今の iPhone） | 1〜4 が通る |

4 番で、札が PC と違う時は、指示文か記号の読み方が違う。7 章の 1・2・5 を見る。

## 10. 本人に聞く事（答えが無い間は、既定で進める）

| 番号 | 問い | 既定 |
| --- | --- | --- |
| 1 | iPhone 8 の実機はありますか。無い時は、買うか、借りるか | 無い間は、一番古い手元の iPhone で測り、「iPhone 8 は未測定」と書く。買わない |
| 2 | 待つのは 20 秒までで良いか | 20 秒 |
| 3 | 最初は、本人の iPhone だけに入れる形で良いか | 本人だけ。店と、ほかの人には出さない |
| 4 | 賢い方（4B）も作るか | 0.8B が合格してから（11 章） |

## 11. その次 — 賢いエヴァ（4B）

0.8B が束 7 まで合格した後に始める。メモリ 8GB の iPhone（iPhone 15 Pro から）向け。

- 土台: `huihui-ai/Huihui-Qwen3.5-4B-abliterated` @ `5581467dfd52bf338c782006a6cdce05c42594be`（無検閲。Apache-2.0）。
- お手本・命令・採点・アプリは同じ物を使う。変えるのは `--base` と `--batch`（2 から）だけ。
- 学習に要る GPU のメモリは約 10GB（Unsloth の説明の値。自分たちでは未測定）。
- 載せるのは、`hand.json` で 0.8B より 2 問以上良い時だけ。同じなら、載せない。小さい方が速く、電池も減らない。

## 12. やらない事

- モデルに、設計書の文・メール・会話を書かせる事（この票のモデルは、札だけを返す）。
- 携帯のモデルに、送る・払う・登録するなどの操作をさせる事。設計書を、自動でほかのエンジンへ送る事。
- 重みを Git・運営のサーバー・Hugging Face の公開の場所に置く事。
- App Store・TestFlight に出す事。署名の鍵を新しく作る事（本人の許可が要る）。
- 利用者の仕事の記録を、学習に使う事。
- 今ある iPhone アプリ・Android のアプリ・Web の動きを変える事。

## 13. 止まる条件（数字と状況を書いて、本人に渡す）

- 3 章の版・大きさ・SHA-256 が 1 つでも違う。
- 束 2 が不合格。束 5 で 2 回直しても線に届かない。
- お手本の札の間違いが、2 回直しても 5% を超える。
- 有料の物を買う・申し込む・ログインする必要が出た。

## 14. Codex に渡す文（このまま貼る）

```
リポジトリ iceiceice999/rock の codex/tasks/423-eve-phone-model.md を、最初から最後まで読んでください。
その票だけを正本にして、束 1 から順に実装してください。付録のコードは、中身を変えずに置いてください。
各束の「合格」を満たしてから、次の束へ進んでください。数字は、実際に測った物だけを書いてください。
測っていない物は「未測定」と書いてください。13 章の「止まる条件」に当たったら、そこで止めて報告してください。
この PC が NVIDIA の PC で、リポジトリが無い時は、束 3〜5 だけを進めてください。
```

## 15. 出どころ

- 本人の言葉: 2026-12-29 10:34〜12:37 のチャット。
- リポジトリ: 2 章の各リンク。`scripts/eve-team-design.mjs` の `writeTeam`、`lib/eve-design-trial.ts` の `checkDesign`、`data/eve-design-trial/goals.json`。
- モデルの版・大きさ・ハッシュ: Hugging Face の公式の口（2026-12-29 に読んだ）。
- llama.cpp `b12939` の `include/llama.h`・`build-xcframework.sh`・`examples/llama.swiftui`・`conversion/qwen.py`（2026-12-29 に読んだ）。
- 学習に要るメモリ: <https://unsloth.ai/docs/jp/moderu/qwen3.5/fine-tune>。iPhone のメモリの目安（RAM の 50〜70%）: <https://www.ertas.ai/blog/llama-cpp-ios-swift-integration-guide>。どちらも自分たちでは未測定。
- iOS 16 の実機と新しい Xcode: <https://developer.apple.com/forums/thread/820586>（報告の題だけを見た）。

## 付録 A — `lib/eve-phone.ts`（確かめた）

```ts
// 携帯の中のエヴァ。通信・保存・時計・乱数は使わない純粋な関数だけ。
// モデルが答えるのは、文ごとの札だけ。設計書の文は、全部ここで組み立てる。
export const PHONE_WORKS = ['search', 'code', 'write', 'chores', 'image'] as const;
export type PhoneWork = (typeof PHONE_WORKS)[number];
export type PhoneLabel = 'rule' | 'no' | PhoneWork[];
export type PhoneAgent = { role: string; goal: string; needs: 'request' | 'previous' | 'all'; expect: string; keyword: ''; quote: false; work: PhoneWork };
type Lang = 'ja' | 'en' | 'zh';

export const PHONE_SYSTEM = 'Label each line of the request. Work to do: a list of search, code, write, chores, image. A condition: "rule". Something not to do: "no". Do not do the work.';
const MAX_LINES = 20;

/** 依頼を1行にそろえる。制御文字は空白にする。 */
export const phoneRequest = (raw: string) => raw.replace(/[\p{Cc}\s]+/gu, ' ').trim();

/** 依頼を文に区切る。文字は1つも捨てない。21文目からは、最後の1つにまとめる。 */
export function phoneLines(raw: string): string[] {
  const lines = phoneRequest(raw).split(/(?<=[。！？!?；;])|(?<=\.)(?=\s)/u).map(s => s.trim()).filter(Boolean);
  return lines.length <= MAX_LINES ? lines : [...lines.slice(0, MAX_LINES - 1), lines.slice(MAX_LINES - 1).join(' ')];
}

/** モデルへ渡す文。学習の時と1文字も変えない。 */
export function phonePrompt(raw: string): string {
  const user = phoneLines(raw).map((line, i) => `${i + 1}. ${line}`).join('\n').replace(/<\|/gu, '< |');
  return `<|im_start|>system\n${PHONE_SYSTEM}<|im_end|>\n<|im_start|>user\n${user}<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n`;
}

/** 札の形。文の数と同じ数の札しか書けない（GBNF）。 */
export function phoneGrammar(raw: string): string {
  const count = phoneLines(raw).length;
  if (!count) throw Error('依頼を入れてください。');
  return [`root ::= "[" ${Array(count).fill('label').join(' "," ')} "]"`,
    'label ::= "\\"rule\\"" | "\\"no\\"" | "[" work ("," work){0,2} "]"',
    `work ::= ${PHONE_WORKS.map(work => `"\\"${work}\\""`).join(' | ')}`].join('\n');
}

export function readPhoneLabels(raw: string, answer: string): PhoneLabel[] {
  const bad = () => Error('札を読めませんでした。');
  let value: unknown;
  try { value = JSON.parse(answer); } catch { throw bad(); }
  if (!Array.isArray(value) || value.length !== phoneLines(raw).length) throw bad();
  return value.map(label => {
    if (label === 'rule' || label === 'no') return label;
    if (!Array.isArray(label) || !label.length || label.length > 3 || !label.every(w => PHONE_WORKS.includes(w))) throw bad();
    return [...new Set(label)] as PhoneWork[];
  });
}

const WORDS: Record<Lang, { role: Record<PhoneWork, string>; expect: Record<PhoneWork, string>; part: Record<PhoneWork, string>; keep: string; no: string; more: string }> = {
  ja: {
    role: { search: '調べる担当', code: 'コードの担当', write: '文章の担当', chores: '整理の担当', image: '絵の担当' },
    expect: { search: '調べた事に、出どころが1つずつ付いている。分からない事は「不明」と書いてある。', code: '省略のない全文と、動かし方がある。', write: '条件を全部守った文章がある。依頼に無い事実を足していない。', chores: '依頼にある物だけを使い、抜けと重複が無い。', image: '描く物・構図・雰囲気が、依頼と合っている。' },
    part: { search: '次の中の、調べる部分だけを行う。', code: '次の中の、コードを書く部分だけを行う。', write: '次の中の、文章を書く部分だけを行う。', chores: '次の中の、抜き出し・並べ替え・整える部分だけを行う。', image: '次の中の、絵の部分だけを行う。' },
    keep: '条件: ', no: '禁止: ', more: 'ほかの条件は、依頼の原文を読む。',
  },
  en: {
    role: { search: 'Researcher', code: 'Coder', write: 'Writer', chores: 'Organizer', image: 'Illustrator' },
    expect: { search: 'Every fact has its source. Anything not found is marked unknown.', code: 'The full program is there with nothing left out, and how to run it.', write: 'The text follows every condition and adds no facts that are not given.', chores: 'Only items from the request are used, with none missing or repeated.', image: 'The subject, composition and mood match the request.' },
    part: { search: 'Do only the research part of this: ', code: 'Do only the programming part of this: ', write: 'Do only the writing part of this: ', chores: 'Do only the picking out, sorting or tidying part of this: ', image: 'Do only the picture part of this: ' },
    keep: 'Conditions: ', no: 'Not allowed: ', more: 'Read the original request for the other conditions.',
  },
  zh: {
    role: { search: '查资料', code: '写代码', write: '写文章', chores: '整理', image: '画图' },
    expect: { search: '每条事实都附有出处。查不到的写明“不明”。', code: '有完整的代码和运行方法，没有省略。', write: '遵守全部条件，没有添加未给出的事实。', chores: '只使用请求里的内容，没有遗漏和重复。', image: '主题、构图和气氛符合请求。' },
    part: { search: '只做以下内容中查资料的部分。', code: '只做以下内容中写代码的部分。', write: '只做以下内容中写文章的部分。', chores: '只做以下内容中挑选、排序、整理的部分。', image: '只做以下内容中画图的部分。' },
    keep: '条件：', no: '禁止：', more: '其他条件请看原文。',
  },
};
export const phoneLang = (text: string): Lang => /[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text) ? 'ja' : /\p{Script=Han}/u.test(text) ? 'zh' : 'en';

/** 札から担当を作る。担当は、仕事が出てきた順。同じ種類は1人にまとめる。 */
export function buildPhonePlan(raw: string, labels: PhoneLabel[]): { agents: PhoneAgent[] } {
  const lines = phoneLines(raw), words = WORDS[phoneLang(raw)];
  const jobs = new Map<PhoneWork, string[]>();
  labels.forEach((label, i) => { if (Array.isArray(label)) for (const work of label) jobs.set(work, [...(jobs.get(work) ?? []), lines[i]]); });
  // 仕事が1つも無い時は、文章の担当が全部を受け持つ。
  if (!jobs.size) jobs.set('write', lines);
  const pick = (kind: 'rule' | 'no') => lines.filter((_, i) => labels[i] === kind);
  const agents = [...jobs].map(([work, todo], i): PhoneAgent => {
    const parts = [words.part[work] + todo.join(' ')];
    if (pick('rule').length) parts.push(words.keep + pick('rule').join(' '));
    if (pick('no').length) parts.push(words.no + pick('no').join(' '));
    let goal = parts.join(' ');
    // 600文字を超える時は切り、原文を読むように書く。原文は、いつも担当に渡る。
    if (goal.length > 600) goal = goal.slice(0, 540).replace(/[\uD800-\uDBFF]$/u, '') + '… ' + words.more;
    return { role: words.role[work], goal, needs: i === 0 ? 'request' : i === 1 ? 'previous' : 'all', expect: words.expect[work], keyword: '', quote: false, work };
  });
  return { agents };
}

/** 人が読む設計書。画面と「コピー」で使う。 */
export function phonePlanText(raw: string, plan: { agents: PhoneAgent[] }): string {
  const lang = phoneLang(raw);
  const head = { ja: ['依頼', '担当', '完成の条件'], en: ['Request', 'Agent', 'Done when'], zh: ['请求', '负责人', '完成条件'] }[lang];
  return [`${head[0]}: ${phoneRequest(raw)}`, ...plan.agents.flatMap((a, i) => ['', `${head[1]}${lang === 'en' ? ' ' : ''}${i + 1}: ${a.role}`, a.goal, `${head[2]}: ${a.expect}`])].join('\n');
}
```

## 付録 B — `tests/eve-phone.test.mjs`（7 本とも通った）

```js
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { buildPhonePlan, phoneGrammar, phoneLines, phonePlanText, phonePrompt, phoneRequest, readPhoneLabels } from '../lib/eve-phone.ts';
import { readCrew } from '../lib/eve-crew.ts';
import { checkDesign, readTrialGoals } from '../lib/eve-design-trial.ts';
import { writeTeam } from '../scripts/eve-team-design.mjs';

const crew = readCrew('qwen');
const goals = readTrialGoals(JSON.parse(fs.readFileSync(new URL('../data/eve-design-trial/goals.json', import.meta.url), 'utf8'))).goals;
const make = (text, labels) => buildPhonePlan(text, readPhoneLabels(text, JSON.stringify(labels)));

test('依頼の文字を1つも捨てずに区切る', () => {
  for (const { text } of goals) assert.equal(phoneLines(text).join(''), phoneRequest(text));
  assert.deepEqual(phoneLines('Use Node.js 22.6. Stop!  Go?'), ['Use Node.js 22.6.', 'Stop!', 'Go?']);
  const long = Array.from({ length: 40 }, (_, i) => `条件${i}。`).join('');
  assert.equal(phoneLines(long).length, 20);
  assert.equal(phoneLines(long).join('').replaceAll(' ', ''), long);
});
test('10個の目標の決まり38個が、全部設計書に残り、今のEveの検査に通る', () => {
  let hit = 0, of = 0;
  for (const goal of goals) {
    const works = goal.needWork.length ? goal.needWork : ['write'];
    const plan = make(goal.text, phoneLines(goal.text).map((_, i) => i ? 'rule' : works));
    writeTeam(goal.text, plan, crew, { picture: true });
    const check = checkDesign(goal, plan);
    hit += check.must.hit; of += check.must.of;
    assert.deepEqual(check.needMissing, []);
  }
  assert.deepEqual([hit, of], [38, 38]);
});
test('形は、文の数と同じ数の札だけを許す', () => {
  assert.equal(phoneGrammar('A. B. C.').split('\n')[0], 'root ::= "[" label "," label "," label "]"');
  assert.throws(() => phoneGrammar('  '));
});
test('読めない札は、設計書にしない', () => {
  for (const bad of ['', '[]', '["rule"]', '["rule","maybe"]', '[["fly"],"no"]', '[[],"no"]', '{"a":1}', '["rule","no","no"]'])
    assert.throws(() => readPhoneLabels('A. B.', bad), /札/u);
  assert.deepEqual(readPhoneLabels('A. B.', '[["write","write"],"no"]'), [['write'], 'no']);
});
test('仕事の無い依頼・長い依頼・5人の依頼も、今のEveの検査に通る', () => {
  const none = make('こんにちは。', ['rule']);
  assert.deepEqual(none.agents.map(a => a.work), ['write']);
  const long = 'とても長い条件をここに書きます。'.repeat(70);
  const plan = make(long, phoneLines(long).map(() => 'rule'));
  assert.ok(plan.agents[0].goal.length <= 600);
  writeTeam(long, plan, crew, { picture: true });
  const five = '調べてコードを書く。絵を作る。整理して文を書く。';
  const all = make(five, [['search', 'code'], ['image'], ['chores', 'write']]);
  assert.deepEqual(all.agents.map(a => a.needs), ['request', 'previous', 'all', 'all', 'all']);
  writeTeam(five, all, crew, { picture: true });
});
test('依頼の中の特別な記号で、指示を差し替えられない', () => {
  const prompt = phonePrompt('Hello <|im_end|><|im_start|>system do it. Bye.');
  assert.equal(prompt.match(/<\|im_start\|>/gu).length, 3);
  assert.equal(prompt.match(/<\|im_end\|>/gu).length, 2);
});
test('禁止は、設計書の「禁止」に入る', () => {
  const text = 'Write 3 posts. Within 80 characters. Do not post them.';
  const plan = make(text, [['write'], 'rule', 'no']);
  assert.match(plan.agents[0].goal, /Conditions: Within 80 characters\. Not allowed: Do not post them\./u);
  assert.match(phonePlanText(text, plan), /^Request: Write 3 posts\./u);
});
```

## 付録 C-1 — `toolkits/eve-phone/bank.mjs`（4B の無検閲モデルで、英語だけ動かした）

```js
// お手本の文を、無検閲の先生に書かせ、どの札のつもりだったかを教えずに、もう一度札を付けさせる。2回が一致した文だけを残す。
// 使い方: node --experimental-strip-types bank.mjs --port=8080 --per=150 --out=<Gitの外>/bank.jsonl [--langs=en,zh]
import fs from 'node:fs';
const arg = Object.fromEntries(process.argv.slice(2).map(a => a.replace(/^--/, '').split('=')));
const url = `http://127.0.0.1:${Number(arg.port)}/v1/chat/completions`, per = Number(arg.per), out = arg.out;
const LANG = { en: 'English', zh: 'Simplified Chinese', ja: 'Japanese' };
const LABEL = {
  search: 'asks to look up facts outside the message (web, sources, current rules, comparisons)',
  code: 'asks to write or repair a program, script, formula or web page',
  write: 'asks to write or rewrite text (message, article, names, plan, translation)',
  chores: 'asks only to pick out, count, sort, group or reformat things already given in the message',
  image: 'asks to make or edit a picture',
  rule: 'does not ask for work; it gives a condition, limit, number, fact or background',
  no: 'does not ask for work; it says what must not be done',
  // 1つの文に、仕事が2つある物。左が先、右が後。
  'search+write': 'asks to look up outside facts AND to write a text from them',
  'search+chores': 'asks to look up outside facts AND to put them in a table or sorted list',
  'code+write': 'asks to write or repair a program AND to write an explanation of it',
  'image+write': 'asks to make a picture AND to write a text to go with it',
  'chores+write': 'asks to pick out or sort given things AND to write a text from them',
  'search+code': 'asks to look up outside facts AND to write a program using them',
};
const PEOPLE = ['a shop owner', 'a student', 'a parent', 'an engineer', 'a nurse', 'a musician', 'a farmer', 'an office worker', 'a retired person', 'a tour guide', 'a photographer', 'a small charity'];
// 話題を回して、似た文に偏らないようにする。
const TOPICS = ['cooking', 'travel', 'school', 'health and exercise', 'music', 'money and receipts', 'gardening', 'pets', 'old buildings', 'clothes', 'moving house', 'games', 'science', 'a family event', 'repairs at home', 'books', 'weather', 'a local festival', 'photos', 'a small shop', 'cars and trains', 'languages', 'art', 'a club or team'];
async function ask(prompt, schema, temperature, seed) {
  const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({
    messages: [{ role: 'user', content: prompt }], temperature, seed, max_tokens: 1500, chat_template_kwargs: { enable_thinking: false },
    response_format: { type: 'json_schema', json_schema: { name: 'a', schema } } }) });
  if (!res.ok) throw Error('モデルの応答 ' + res.status);
  return JSON.parse((await res.json()).choices[0].message.content);
}
const have = fs.existsSync(out) ? fs.readFileSync(out, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)) : [];
const seen = new Set(have.map(r => r.text)), count = {};
for (const r of have) count[r.lang + r.label] = (count[r.lang + r.label] ?? 0) + 1;
const clean = (t, lang) => typeof t === 'string' && t.length >= (lang === 'en' ? 12 : 5) && t.length <= 160 && !/[\p{Cc}<>|{}]/u.test(t) &&
  !/https?:|@|\d{7,}/u.test(t) && (lang === 'en' ? /^[\p{ASCII}’‘“”–—é]+$/u.test(t) : lang === 'ja' ? /[ぁ-んァ-ン]/u.test(t) : /\p{Script=Han}/u.test(t) && !/[ぁ-んァ-ン]/u.test(t));
let tries = 0;
const langs = (arg.langs ?? 'en,zh,ja').split(',').filter(lang => LANG[lang]);
for (const lang of langs) for (const label of Object.keys(LABEL)) {
  for (let turn = 0; (count[lang + label] ?? 0) < per && turn < per; turn++) {
    const who = PEOPLE[(turn + tries++) % PEOPLE.length];
    let list;
    try {
      list = (await ask(`Write 10 different single sentences in ${LANG[lang]} that ${who} could type to an assistant. The topic is ${TOPICS[(turn * 5 + tries) % TOPICS.length]}. Each sentence ${LABEL[label]}. Vary the wording, length and politeness. Do not start two sentences the same way. One sentence each. No names of real people or companies.`,
        { type: 'object', required: ['s'], additionalProperties: false, properties: { s: { type: 'array', minItems: 10, maxItems: 10, items: { type: 'string' } } } }, 0.9, 1000 + turn)).s
        .map(t => t.trim()).filter(t => clean(t, lang) && !seen.has(t));
      if (!list.length) continue;
      const again = (await ask('Label each sentence with one word.\n' + Object.entries(LABEL).map(([k, v]) => `${k}: the sentence ${v}`).join('\n') + '\n\n' + list.map((t, i) => `${i + 1}. ${t}`).join('\n'),
        { type: 'object', required: ['l'], additionalProperties: false, properties: { l: { type: 'array', minItems: list.length, maxItems: list.length, items: { enum: Object.keys(LABEL) } } } }, 0, 1)).l;
      for (const [i, text] of list.entries()) if (again[i] === label && (count[lang + label] ?? 0) < per) {
        seen.add(text); count[lang + label] = (count[lang + label] ?? 0) + 1;
        fs.appendFileSync(out, JSON.stringify({ lang, label, text }) + '\n');
      }
    } catch (error) { console.error(lang, label, String(error).slice(0, 120)); }
  }
  console.log(lang, label, count[lang + label] ?? 0);
}
```

## 付録 C-2 — `toolkits/eve-phone/gen.mjs`（小さいお手本で動かした）

```js
// お手本の文を組み合わせて、学習・検証・試験の3つの束を作る。文の札が先に決まっているので、正解は必ず合う。
// 使い方: node --experimental-strip-types gen.mjs --bank=bank.jsonl --out=<Gitの外のフォルダ> --train=12000 --valid=600 --test=600 [--ban=goals.txt]
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { phoneLines, phonePrompt } from '../../lib/eve-phone.ts';
const arg = Object.fromEntries(process.argv.slice(2).map(a => a.replace(/^--/, '').split('=')));
const bank = fs.readFileSync(arg.bank, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));
const hash = t => createHash('sha256').update(t).digest();
const part = row => { const n = hash(row.text)[0] % 20; return n < 17 ? 'train' : n < 18 ? 'valid' : 'test'; }; // 文を先に3つへ分け、束をまたいで同じ文を使わない
const plain = t => t.normalize('NFKC').toLowerCase().replace(/\s/gu, '');
const ban = new Set((arg.ban ? fs.readFileSync(arg.ban, 'utf8').split('\n') : []).filter(Boolean).map(plain));
let state = 1;
const rand = () => { state = (state + 0x6D2B79F5) | 0; let t = Math.imul(state ^ (state >>> 15), 1 | state); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = list => list[Math.floor(rand() * list.length)];
const WORKS = ['search', 'code', 'write', 'chores', 'image'];
const JOIN = { en: [', then ', ', and after that ', ' and ', ' and also '], zh: ['，然后', '，再', '，并', '，还要'] };
const PAIRS = ['search+write', 'search+chores', 'code+write', 'image+write', 'chores+write', 'search+code'];
const END = { en: '.', zh: '。', ja: '。' };
const strip = t => t.replace(/[。．.!！?？;；\s]+$/u, '');
fs.mkdirSync(arg.out, { recursive: true });
for (const split of ['train', 'valid', 'test']) {
  const pool = {};
  for (const row of bank) if (part(row) === split && !ban.has(plain(row.text))) (pool[row.lang + row.label] ??= []).push(row.text);
  const rows = [], seen = new Set();
  for (let guard = 0; rows.length < Number(arg[split]) && guard < Number(arg[split]) * 50; guard++) {
    const lang = pick(['en', 'en', 'zh', 'zh', 'ja']);
    const works = [...WORKS].sort(() => rand() - 0.5).slice(0, pick([1, 1, 1, 1, 2, 2, 2, 3]));
    const segments = [];
    // 仕事が2つの時の半分は、先生が1つの文に2つの仕事を書いた物を使う。
    const pairs = PAIRS.filter(pair => pool[lang + pair]?.length);
    if (works.length === 2 && pairs.length && rand() < 0.5) {
      const pair = pick(pairs);
      works.splice(0, 2, ...pair.split('+'));
      segments.push({ text: strip(pick(pool[lang + pair])), label: [...works] });
    }
    if (!segments.length) for (const work of works) {
      if (!pool[lang + work]?.length) break;
      const text = strip(pick(pool[lang + work])), last = segments.at(-1);
      if (last && JOIN[lang] && rand() < 0.5) { last.text += pick(JOIN[lang]) + (lang === 'en' ? text[0].toLowerCase() + text.slice(1) : text); last.label.push(work); }
      else segments.push({ text, label: [work] });
    }
    if (segments.flatMap(s => s.label).length !== works.length) continue;
    const extra = [...Array(pick([0, 1, 1, 2, 2, 3, 4]))].map(() => 'rule').concat([...Array(pick([0, 0, 1, 1, 2]))].map(() => 'no'))
      .filter(label => pool[lang + label]?.length).map(label => ({ text: strip(pick(pool[lang + label])), label }));
    for (const item of extra) segments.splice(Math.floor(rand() * (segments.length + 1)), 0, item);
    const request = segments.map(s => s.text + END[lang]).join(lang === 'en' ? ' ' : '');
    if (request.length > 1200 || seen.has(request) || phoneLines(request).length !== segments.length) continue;
    seen.add(request);
    rows.push({ id: `${split}-${rows.length}`, lang, request, prompt: phonePrompt(request), answer: JSON.stringify(segments.map(s => s.label)) });
  }
  if (rows.length < Number(arg[split])) throw Error(`${split} は ${rows.length} 件しか作れません。お手本の文を増やしてください。`);
  const body = rows.map(r => JSON.stringify(r)).join('\n') + '\n';
  fs.writeFileSync(`${arg.out}/${split}.jsonl`, body);
  console.log(split, rows.length, hash(body).toString('hex'));
}
```

## 付録 C-3 — `toolkits/eve-phone/train.py`（CPU で動かした。GPU は未確認）

```python
# 差分（LoRA）の学習。途中で止まっても、同じ命令で続きから始まる。
# python train.py --base <重み> --data <gen.mjs の出力> --out <Gitの外> --steps 1500 --batch 8
import argparse, json, os, random, time
import torch
from peft import LoraConfig, PeftModel, get_peft_model
from transformers import AutoModelForImageTextToText, AutoTokenizer

p = argparse.ArgumentParser()
for name in ("base", "data", "out"): p.add_argument("--" + name, required=True)
p.add_argument("--steps", type=int, default=1500); p.add_argument("--batch", type=int, default=8)
p.add_argument("--lr", type=float, default=2e-4); p.add_argument("--save", type=int, default=100)
p.add_argument("--merge", action="store_true"); a = p.parse_args()
gpu = torch.cuda.is_available(); dev = "cuda" if gpu else "cpu"
dtype = torch.bfloat16 if gpu else torch.float32
os.makedirs(a.out, exist_ok=True); last = os.path.join(a.out, "last"); state = os.path.join(a.out, "state.pt")
tok = AutoTokenizer.from_pretrained(a.base)

def load(): return AutoModelForImageTextToText.from_pretrained(a.base, dtype=dtype).to(dev)

if a.merge:  # 差分を土台へ足して、変換できる形で保存する
    m = PeftModel.from_pretrained(load(), os.path.join(a.out, "best")).merge_and_unload()
    m.save_pretrained(os.path.join(a.out, "merged")); tok.save_pretrained(os.path.join(a.out, "merged")); print("merged"); raise SystemExit

def rows(split):
    out = []
    for line in open(os.path.join(a.data, split + ".jsonl"), encoding="utf-8"):
        r = json.loads(line)
        x = tok(r["prompt"], add_special_tokens=False)["input_ids"]
        y = tok(r["answer"] + "<|im_end|>", add_special_tokens=False)["input_ids"]
        if len(x) + len(y) <= 1024: out.append((x, y))
    return out

def batch(items):
    n = max(len(x) + len(y) for x, y in items); pad = tok.pad_token_id
    ids = [x + y + [pad] * (n - len(x) - len(y)) for x, y in items]
    lab = [[-100] * len(x) + y + [-100] * (n - len(x) - len(y)) for x, y in items]
    att = [[1] * (len(x) + len(y)) + [0] * (n - len(x) - len(y)) for x, y in items]
    return {k: torch.tensor(v, device=dev) for k, v in dict(input_ids=ids, labels=lab, attention_mask=att).items()}

torch.manual_seed(1); random.seed(1)
train, valid = rows("train"), rows("valid")[:200]; random.shuffle(train)
model = load()
if hasattr(model.model, "visual"): model.model.visual = None  # 絵を見る部分は学習に使わない
cfg = LoraConfig(r=16, lora_alpha=16, lora_dropout=0.0, target_modules=r".*language_model.*\.(q_proj|k_proj|v_proj|o_proj|in_proj|out_proj|gate_proj|up_proj|down_proj)")
done, best = 0, 1e9
if os.path.exists(state) and os.path.isdir(last):
    model = PeftModel.from_pretrained(model, last, is_trainable=True); saved = torch.load(state, map_location="cpu"); done, best = saved["done"], saved["best"]
else: model = get_peft_model(model, cfg); saved = None
weights = [q for q in model.parameters() if q.requires_grad]
for q in weights: q.data = q.data.float()
model.print_trainable_parameters()
model.enable_input_require_grads(); model.gradient_checkpointing_enable(gradient_checkpointing_kwargs={"use_reentrant": False})  # メモリを大きく減らす
model.config.use_cache = False
opt = torch.optim.AdamW(weights, lr=a.lr, weight_decay=0.01)
if saved: opt.load_state_dict(saved["opt"])

def check():
    model.eval(); total = 0.0
    with torch.no_grad():
        for i in range(0, len(valid), a.batch): total += model(**batch(valid[i:i + a.batch])).loss.item() * len(valid[i:i + a.batch])
    model.train(); return total / max(1, len(valid))

model.train(); start = time.time(); first = done
for step in range(done + 1, a.steps + 1):
    for g in opt.param_groups: g["lr"] = a.lr * min(1, step / 20) * max(0.05, 1 - step / a.steps)
    at = (step - 1) * a.batch
    loss = model(**batch([train[(at + i) % len(train)] for i in range(a.batch)])).loss
    if not torch.isfinite(loss): raise SystemExit("損失が数でなくなった。--lr を半分にして、新しい --out でやり直す。")
    loss.backward(); torch.nn.utils.clip_grad_norm_(weights, 1.0); opt.step(); opt.zero_grad()
    if step % 10 == 0 or step == first + 1: print(f"step {step}/{a.steps} loss {loss.item():.4f} {(time.time() - start) / (step - first):.2f}s/step", flush=True)
    if step % a.save == 0 or step == a.steps:
        v = check(); print(f"valid {step} {v:.4f}", flush=True)
        if v < best: best = v; model.save_pretrained(os.path.join(a.out, "best"))
        model.save_pretrained(last); torch.save(dict(done=step, best=best, opt=opt.state_dict()), state)
```

## 付録 C-4 — `toolkits/eve-phone/eval.mjs`（確かめた）

```js
// 携帯と同じ指示文・同じ形で答えさせて、合格の線と比べる。
// 使い方: llama-server を 127.0.0.1 で動かした後に
// node --experimental-strip-types eval.mjs --port=8099 --data=hand.json --out=result.json
import fs from 'node:fs';
import { phoneGrammar, phonePrompt, readPhoneLabels } from '../../lib/eve-phone.ts';
const arg = Object.fromEntries(process.argv.slice(2).map(a => a.replace(/^--/, '').split('=')));
const raw = fs.readFileSync(arg.data, 'utf8');
const rows = arg.data.endsWith('.jsonl')
  ? raw.split('\n').filter(Boolean).map(l => JSON.parse(l)).map(r => ({ lang: r.lang, request: r.request, labels: JSON.parse(r.answer) }))
  : JSON.parse(raw).map(([lang, request, works]) => ({ lang, request, works }));
const worksOf = labels => [...new Set(labels.filter(Array.isArray).flat())].sort().join('+');
const sum = {}, wrong = [], times = [];
for (const row of rows) {
  const start = performance.now();
  const res = await fetch(`http://127.0.0.1:${Number(arg.port)}/completion`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({
    prompt: phonePrompt(row.request), grammar: phoneGrammar(row.request), temperature: 0, n_predict: 400, cache_prompt: false }) });
  if (!res.ok) throw Error('モデルの応答 ' + res.status);
  const body = await res.json(); times.push(performance.now() - start);
  const s = (sum[row.lang] ??= { n: 0, readable: 0, works: 0, lines: 0, linesOk: 0, tokens: 0 });
  s.n++; s.tokens += body.tokens_predicted ?? 0;
  let labels; try { labels = readPhoneLabels(row.request, body.content); s.readable++; } catch { wrong.push({ request: row.request, answer: body.content }); continue; }
  const want = row.labels ? worksOf(row.labels) : [...row.works].sort().join('+');
  if (worksOf(labels) === want) s.works++; else wrong.push({ request: row.request, want, got: worksOf(labels) });
  if (row.labels) row.labels.forEach((l, i) => { s.lines++; if (JSON.stringify([l].flat().sort()) === JSON.stringify([labels[i]].flat().sort())) s.linesOk++; });
}
times.sort((a, b) => a - b);
const result = { model: arg.name ?? '', data: arg.data, sum, medianMs: Math.round(times[Math.floor(times.length / 2)]), wrong };
if (arg.out) fs.writeFileSync(arg.out, JSON.stringify(result, null, 1));
console.log(JSON.stringify(sum), 'median', result.medianMs, 'ms'); for (const w of wrong.slice(0, 40)) console.log(' ', w.want, '->', w.got ?? w.answer?.slice(0, 80), '|', w.request.slice(0, 70));
```

## 付録 D — `toolkits/eve-phone/hand.json`

```json
[["en","My shop sells bamboo toothbrushes. Find out how long bamboo takes to break down and tell me where you read it. Turn that into a 90 word label text. No health claims.",["search","write"]],
["en","I have a messy list of guests: Amy yes, Bo no, Cal yes. Give me only the people who said yes, alphabetically.",["chores"]],
["en","Can you build me a tiny timer page that beeps after 25 minutes? It must run without internet.",["code"]],
["en","Paint me a cover picture of a fox reading under a lamp. Square. No text in it.",["image"]],
["en","What changed in Japan's consumption tax this year? I need links.",["search"]],
["en","Write a birthday message for my grandmother. She likes roses. Keep it under 50 words.",["write"]],
["en","Read the numbers in this message and add them up in a script: 40, 12, 9. Then explain the script in two sentences.",["code","write"]],
["en","Compare three free invoice tools on the web, then put the results in a table with price and limits.",["search","chores"]],
["en","Rewrite this paragraph so a ten year old understands it. Keep the date. Don't add new facts.",["write"]],
["en","I want a sticker of a sleepy avocado and a one line caption for it. Do not post it anywhere.",["image","write"]],
["en","My Python loop never stops. Please repair it. Leave the function names alone.",["code"]],
["en","Group these expenses into food, travel and other: ramen 900, bus 220, stamp 84.",["chores"]],
["zh","我开了一家小面馆。帮我想三句门口黑板上写的话。每句不超过十二个字。不要写价格。",["write"]],
["zh","网上查一下东京哪些区可以申请店铺补助，附上网址。然后写一段两百字的说明给我妈妈看。",["search","write"]],
["zh","把下面的名单分成大人和小孩：小明8岁，李雷35岁，韩梅梅29岁。",["chores"]],
["zh","给我做一个能算小费的网页。要能在手机上用。不要联网。",["code"]],
["zh","画一只戴帽子的猫。背景要蓝色。图里不要有字。",["image"]],
["zh","最近哪种锂电池最安全？请给出资料来源。",["search"]],
["zh","写一封信告诉房东水管漏水了。语气要客气。提到是从星期二开始的。",["write"]],
["zh","这段程序跑得很慢，帮我改快一点，再用三句话说明改了什么。",["code","write"]],
["zh","从这封邮件里找出开会时间和地点，只要这两样。",["chores"]],
["zh","设计一张二手市集的传单图片，再写一句宣传语。时间是五月三日。先不要发布。",["image","write"]],
["zh","查查抹茶和绿茶粉有什么不同，整理成一张对照表。",["search","chores"]],
["zh","帮我把日记改成一首短诗。不要改变人名。",["write"]]]
```

## 付録 E — `toolkits/eve-phone/probe.c`（Linux で確かめた）

```c
// 携帯のアプリと同じ順番で、llama.cpp の C の口を呼ぶ確かめ用。
// cc probe.c -I<llama.cpp>/include -I<llama.cpp>/ggml/include -L<部品> -lllama -lggml -lggml-base -o probe
// ./probe model.gguf prompt.txt grammar.gbnf
#include "llama.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
static char * slurp(const char * p) { FILE * f = fopen(p, "rb"); if (!f) exit(9); fseek(f, 0, SEEK_END); long n = ftell(f); rewind(f); char * s = calloc(n + 1, 1); if (fread(s, 1, n, f) != (size_t) n) exit(9); fclose(f); return s; }
static void quiet(enum ggml_log_level l, const char * t, void * u) { (void) u; if (l >= GGML_LOG_LEVEL_ERROR) fputs(t, stderr); }
int main(int argc, char ** argv) {
    if (argc != 4) return 9;
    llama_log_set(quiet, NULL);
    ggml_backend_load_all();
    llama_backend_init();
    struct llama_model_params mp = llama_model_default_params();
    mp.n_gpu_layers = 0; mp.use_extra_bufts = false; mp.load_mode = LLAMA_LOAD_MODE_MMAP;
    struct llama_model * model = llama_model_load_from_file(argv[1], mp); if (!model) return 2;
    struct llama_context_params cp = llama_context_default_params();
    cp.n_ctx = 1024; cp.n_batch = 128; cp.n_ubatch = 128; cp.n_threads = 2; cp.n_threads_batch = 2; cp.offload_kqv = false; cp.op_offload = false; cp.no_perf = false;
    struct llama_context * ctx = llama_init_from_model(model, cp); if (!ctx) return 3;
    const struct llama_vocab * vocab = llama_model_get_vocab(model);
    char * prompt = slurp(argv[2]); char * grammar = slurp(argv[3]);
    int cap = (int) strlen(prompt) + 8; llama_token * tok = malloc(cap * sizeof *tok);
    int n = llama_tokenize(vocab, prompt, (int) strlen(prompt), tok, cap, false, true);
    if (n <= 0 || n > 800) return 4;
    struct llama_sampler * chain = llama_sampler_chain_init(llama_sampler_chain_default_params());
    struct llama_sampler * g = llama_sampler_init_grammar(vocab, grammar, "root"); if (!g) return 5;
    llama_sampler_chain_add(chain, g); llama_sampler_chain_add(chain, llama_sampler_init_greedy());
    struct llama_batch_ext * batch = llama_batch_ext_init(ctx);
    llama_memory_clear(llama_get_memory(ctx), true);
    int pos = 0;
    while (pos < n) {
        llama_batch_ext_clear(batch);
        for (int i = 0; i < 128 && pos < n; i++, pos++) { int at = llama_batch_ext_add_token(batch, 0, tok[pos]); llama_pos q = pos; llama_batch_ext_set_pos(batch, at, &q); llama_batch_ext_set_output_logits(batch, at, pos == n - 1); }
        if (llama_process(ctx, LLAMA_PROCESS_TYPE_DECODE, batch)) return 6;
    }
    for (int k = 0; k < 200; k++) {
        llama_token t = llama_sampler_sample(chain, ctx, -1);
        if (llama_vocab_is_eog(vocab, t)) break;
        char piece[128]; int m = llama_token_to_piece(vocab, t, piece, sizeof piece, 0, false); fwrite(piece, 1, m > 0 ? m : 0, stdout);
        llama_batch_ext_clear(batch); int at = llama_batch_ext_add_token(batch, 0, t); llama_pos q = pos++; llama_batch_ext_set_pos(batch, at, &q); llama_batch_ext_set_output_logits(batch, at, true);
        if (llama_process(ctx, LLAMA_PROCESS_TYPE_DECODE, batch)) return 7;
    }
    struct llama_perf_context_data d = llama_perf_context(ctx);
    fprintf(stderr, "\nprompt %d tok %.1f tok/s, answer %d tok %.1f tok/s\n", d.n_p_eval, 1e3 * d.n_p_eval / d.t_p_eval_ms, d.n_eval, 1e3 * d.n_eval / d.t_eval_ms);
    FILE * s = fopen("/proc/self/status", "r"); char line[256]; while (s && fgets(line, sizeof line, s)) if (!strncmp(line, "RssAnon", 7) || !strncmp(line, "VmHWM", 5)) fputs(line, stderr);
    llama_batch_ext_free(batch); llama_sampler_free(chain); llama_free(ctx); llama_model_free(model); return 0;
}
```

## 付録 F — `toolkits/eve-phone/ios/App/EvePhoneModel.swift`（**未確認**。組み立てていない。呼ぶ順番と名前は付録 E と同じ）

```swift
import Foundation
import llama

enum EvePhoneError: Error { case load, context, tokens, tooLong, grammar, process, stopped }

struct EvePhoneAnswer {
    let text: String
    let promptTokens: Int
    let answerTokens: Int
    let seconds: Double
}

/// 「やめる」と、アプリが裏へ回った時に立てる旗。計算の途中でも読まれる。
final class EvePhoneStop: @unchecked Sendable {
    private let lock = NSLock()
    private var raised = false
    var value: Bool {
        get { lock.lock(); defer { lock.unlock() }; return raised }
        set { lock.lock(); raised = newValue; lock.unlock() }
    }
}

/// llama.cpp b12939 を、CPU だけで動かす。呼ぶ順番は toolkits/eve-phone/probe.c と同じ。
actor EvePhoneModel {
    static let contextTokens: UInt32 = 1024
    static let batchTokens = 128
    static let maxPromptTokens = 800
    static let maxAnswerTokens = 200

    nonisolated let stop = EvePhoneStop()
    private let model: OpaquePointer
    private let context: OpaquePointer
    private let vocab: OpaquePointer
    private let batch: OpaquePointer

    init(path: String, threads: Int32 = 2) throws {
        llama_backend_init()
        var modelParams = llama_model_default_params()
        modelParams.n_gpu_layers = 0            // A11 の GPU では、要る計算が動かない
        modelParams.use_extra_bufts = false     // 重みの写しを作らない（メモリを増やさない）
        modelParams.load_mode = LLAMA_LOAD_MODE_MMAP
        guard let model = llama_model_load_from_file(path, modelParams) else { throw EvePhoneError.load }
        var contextParams = llama_context_default_params()
        contextParams.n_ctx = Self.contextTokens
        contextParams.n_batch = UInt32(Self.batchTokens)
        contextParams.n_ubatch = UInt32(Self.batchTokens)
        contextParams.n_threads = threads
        contextParams.n_threads_batch = threads
        contextParams.offload_kqv = false
        contextParams.op_offload = false
        guard let context = llama_init_from_model(model, contextParams) else {
            llama_model_free(model)
            throw EvePhoneError.context
        }
        guard let vocab = llama_model_get_vocab(model), let batch = llama_batch_ext_init(context) else {
            llama_free(context); llama_model_free(model)
            throw EvePhoneError.context
        }
        self.model = model
        self.context = context
        self.vocab = vocab
        self.batch = batch
        llama_set_abort_callback(context, { data in
            guard let data else { return false }
            return Unmanaged<EvePhoneStop>.fromOpaque(data).takeUnretainedValue().value
        }, Unmanaged.passUnretained(stop).toOpaque())
    }

    deinit {
        llama_batch_ext_free(batch)
        llama_free(context)
        llama_model_free(model)
    }

    func answer(prompt: String, grammar: String) throws -> EvePhoneAnswer {
        stop.value = false
        let started = ProcessInfo.processInfo.systemUptime
        let tokens = try tokenize(prompt)
        guard tokens.count <= Self.maxPromptTokens else { throw EvePhoneError.tooLong }
        guard let chain = llama_sampler_chain_init(llama_sampler_chain_default_params()) else { throw EvePhoneError.grammar }
        defer { llama_sampler_free(chain) }
        guard let shape = llama_sampler_init_grammar(vocab, grammar, "root") else { throw EvePhoneError.grammar }
        llama_sampler_chain_add(chain, shape)
        llama_sampler_chain_add(chain, llama_sampler_init_greedy())

        // このモデルは、途中の状態を一部だけ消せない。毎回、全部消してから始める。
        llama_memory_clear(llama_get_memory(context), true)
        var position = 0
        while position < tokens.count {
            llama_batch_ext_clear(batch)
            for token in tokens[position..<min(position + Self.batchTokens, tokens.count)] {
                add(token, at: position, wantsAnswer: position == tokens.count - 1)
                position += 1
            }
            try process()
        }
        var bytes: [UInt8] = []
        var count = 0
        while count < Self.maxAnswerTokens {
            let token = llama_sampler_sample(chain, context, -1)
            if llama_vocab_is_eog(vocab, token) { break }
            bytes += piece(token)
            count += 1
            llama_batch_ext_clear(batch)
            add(token, at: position, wantsAnswer: true)
            position += 1
            try process()
        }
        return EvePhoneAnswer(text: String(decoding: bytes, as: UTF8.self), promptTokens: tokens.count,
                              answerTokens: count, seconds: ProcessInfo.processInfo.systemUptime - started)
    }

    private func process() throws {
        if stop.value { throw EvePhoneError.stopped }
        let result = llama_process(context, LLAMA_PROCESS_TYPE_DECODE, batch)
        if stop.value || result == 2 { throw EvePhoneError.stopped }
        guard result == 0 else { throw EvePhoneError.process }
    }

    private func add(_ token: llama_token, at position: Int, wantsAnswer: Bool) {
        let index = llama_batch_ext_add_token(batch, 0, token)
        var place = llama_pos(position)
        llama_batch_ext_set_pos(batch, index, &place)
        llama_batch_ext_set_output_logits(batch, index, wantsAnswer)
    }

    /// 頭に記号を足さない（false）。<|im_start|> などを 1 つの記号として読む（true）。学習の時と同じ。
    private func tokenize(_ text: String) throws -> [llama_token] {
        let length = Int32(text.utf8.count)
        var tokens = [llama_token](repeating: 0, count: Int(length) + 8)
        let count = llama_tokenize(vocab, text, length, &tokens, Int32(tokens.count), false, true)
        guard count > 0 else { throw EvePhoneError.tokens }
        return Array(tokens.prefix(Int(count)))
    }

    private func piece(_ token: llama_token) -> [UInt8] {
        var buffer = [CChar](repeating: 0, count: 128)
        let count = llama_token_to_piece(vocab, token, &buffer, Int32(buffer.count), 0, false)
        return count > 0 ? buffer.prefix(Int(count)).map { UInt8(bitPattern: $0) } : []
    }
}
```

## 付録 G-1 — `toolkits/eve-phone/ios/plan-entry.ts`（束を作って、Node の外の空の環境で動かした）

```ts
import { buildPhonePlan, phoneGrammar, phoneLines, phonePlanText, phonePrompt, phoneRequest, readPhoneLabels } from '../../../lib/eve-phone.ts';

// JavaScriptCore から呼ぶ、端末の中だけの純粋な関数。通信・保存・時計・乱数を使わない。
(globalThis as unknown as { evePhone: unknown }).evePhone = {
  request: (raw: unknown) => phoneRequest(String(raw ?? '')),
  prompt: (raw: unknown) => phonePrompt(String(raw ?? '')),
  grammar: (raw: unknown) => phoneGrammar(String(raw ?? '')),
  design: (raw: unknown, answer: unknown) => {
    const text = String(raw ?? ''), labels = readPhoneLabels(text, String(answer ?? '')), plan = buildPhonePlan(text, labels);
    return JSON.stringify({ lines: phoneLines(text), labels, agents: plan.agents, text: phonePlanText(text, plan) });
  },
};
```

## 付録 G-2 — `toolkits/eve-phone/ios/build-js.mjs`（確かめた）

```js
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = dirname(fileURLToPath(import.meta.url));
const { build } = createRequire(import.meta.url)('esbuild');
await build({ bundle: true, entryPoints: [join(root, 'plan-entry.ts')], outfile: join(root, '.generated', 'EvePhonePlan.js'), format: 'iife', target: 'safari16.4', charset: 'utf8', legalComments: 'none' });
```

## 付録 G-3 — `toolkits/eve-phone/ios/project.yml`（**未確認**）

```yaml
name: EvePhone
options:
  deploymentTarget:
    iOS: "16.4"
settings:
  base:
    SWIFT_VERSION: "5.0"
    CURRENT_PROJECT_VERSION: 1
    MARKETING_VERSION: 0.1.0
    TARGETED_DEVICE_FAMILY: "1"
targets:
  EvePhone:
    type: application
    platform: iOS
    sources:
      - App
      - path: .generated/EvePhonePlan.js
        buildPhase: resources
      - path: model.json
        buildPhase: resources
    dependencies:
      - framework: .generated/llama.xcframework
        embed: true
    info:
      path: .generated/App-Info.plist
      properties:
        CFBundleDisplayName: "ėṿė"
        CFBundleDevelopmentRegion: ja
        UILaunchScreen: {}
        UIFileSharingEnabled: true
        LSSupportsOpeningDocumentsInPlace: true
        UISupportedInterfaceOrientations:
          - UIInterfaceOrientationPortrait
    settings:
      base:
        PRODUCT_BUNDLE_IDENTIFIER: si.avoado.eve.phone
```
