# 194 — Eve の専門家の群れ（eve-swarm）の次の段: 似た分野の振り分け・端末での 4bit・Eve へのつなぎ込み（閉じたまま）

2026-12-09。設計と最初の測定は Claude（Opus）。この文書は Codex への指示書です。設計は [eve-swarm-design.md](../../docs/eve-swarm-design.md)、書式どおりの1枚は [services/eve-swarm.md](../../docs/services/eve-swarm.md)、道具は [toolkits/eve-swarm/](../../toolkits/eve-swarm/README.md)。

## 0. この task で出来上がる物

最初の測定（設計書 6〜7 章）で、次の事が分かりました。

- 日本語の常識と医療は、差分（LoRA）を付けると正答率が上がった。数学は上がらなかった（下がった）。
- 振り分けは 100% だったが、3つの分野は言語も形も違うので、当たり前に分けられる組だった。
- 測ったのはクラウドの CPU だけで、スマホ・Mac の 4bit では測っていない。

この task では、次の 4 つを作り、測ります。**本番の Eve・Noah・みんなの計算の動きは変えません。** つなぎ込み（作業 D）は、切り替え `EVE_SWARM` が `1` の時だけ動き、既定は閉じたままです。

| 作業 | 中身 | 完了の確かめ方 |
| --- | --- | --- |
| A | 似た分野どうしで振り分けを測る | `work/eve-swarm/routing-hard.json` があり、組ごとの正答率が入っている。設計書 6 章に表が 1 つ増えている |
| B | 数学の差分の扱いを決める材料を測る（学習を長くした版と比べる） | `work/eve-swarm/runs/math-long/card.json` と `eval/math-long.jsonl` があり、設計書 7 章に結果の 1 段落 |
| C | Mac で 4bit（GGUF）の土台＋差分を動かし、メモリー・速さ・付け替えの時間を測る | `work/eve-swarm/speed-gguf.json` があり、設計書 6 章に表の行が増えている |
| D | `scripts/eve-swarm-llm.py`（手元専用の HTTP）と、`EVE_SWARM=1` の時だけ使う呼び出し役 | 単体テストが通る。`EVE_SWARM` を付けない時、今の動きと 1 文字も変わらない |

作業する場所は `/home/claude/rock`（Mac の Codex では、リポジトリを置いた場所）です。最初に `pwd` と `git status -sb` で確かめます。新しいブランチ `codex/eve-swarm-next-YYYYMMDD` を `origin/main` から切ります。main へ直接 push しません。

## 1. 決まっている事（変えない）

| 事柄 | 決まり | 出典 |
| --- | --- | --- |
| 目的 | 「各々の分野にあったllmが大量にあれば軽くても総量でなんとかなるでしょeveのシステムで」 | 本人、2026-12-09 |
| 合格を決める人 | Jev。Eve（と Codex）は、自分が作った差分を合格にしない。`card.json` の `accepted` は `null` のまま | AGENTS.md §7 |
| 合格の条件 | [services/eve-swarm.md](../../docs/services/eve-swarm.md) の「Jevの合格条件」。数字を変えない | この task では変えない |
| 無検閲のモデル | 群れに載せない。学習データにも同じ方針 | [任された判断 5章](../../docs/noah/decisions-delegated-20261204.md) |
| 土台 | `Qwen/Qwen2.5-0.5B-Instruct`。差分は土台のハッシュに縛る | 設計書 5 章 |
| 比べる大きい1体 | `Qwen/Qwen2.5-1.5B-Instruct`（同じ家族で、比べやすい） | 設計書 3 章 |
| 重み・データ・結果 | Git に入れない。`work/eve-swarm/` に置く（Git 除外） | toolkits/eve-swarm/README.md |

## 2. 触ってよい物・いけない物

触ってよい物:

- `toolkits/eve-swarm/` の中（ファイルを足す・直す）。
- `scripts/eve-swarm-llm.py`（新しく作る）。
- `lib/eve-part-llm.ts`（作業 D で、新しい関数を **足すだけ**。今ある `eveLocalLlm` と `EveLlm` の型は変えない）。
- `tests/eve-swarm-llm.test.mjs`（新しく作る）。
- `docs/eve-swarm-design.md` の 6〜8 章（表の行と段落を足す。今ある数字は消さない）。
- `docs/services/eve-swarm.md` の「状態」の行。
- `CHANGELOG.md` の先頭、`codex/tasks/00-index.md` の 194 の行。

触ってはいけない物:

- `archive/`、`docs/evidence/`。
- `lib/noah-model-catalog.mjs`（土台の行を足すのは、本人が群れを本番に出すと決めた後）。
- みんなの計算の仕事の種類（`public/noah-shared-compute/pool-programs.mjs`）。LLM の仕事は task 182 の結論が出るまで足さない。
- 本番 D1、Stripe、公開サイト（avoado.si）の配備。

## 3. 準備（全部の作業の前に 1 回）

1. 設計書 [eve-swarm-design.md](../../docs/eve-swarm-design.md) を全部読む。特に 2.3（効かない所）、6 章（数字）、7 章（わかった事）。
2. `toolkits/eve-swarm/README.md` の「再現の手順」の 1〜4 行目（venv・torch・ライブラリ・`HF_HOME`）を実行する。Mac では `--index-url` を付けずに `pip install torch` でよい。
3. `cd toolkits/eve-swarm && ../../work/eve-swarm/venv/bin/python -m unittest test_swarm.py -v` を実行し、全部 OK を確かめる。1 つでも落ちたら、ここで止めて報告する（テストを書き換えない）。
4. `work/eve-swarm/runs/` に 3 つの差分（`math`・`ja_common`・`medical`）が無い時は、README の手順の 5 行目で作る（1 つ 15〜30 分。CPU 2 コアで約 30 分だった）。

## 4. 作業 A: 似た分野どうしの振り分け

### なぜ

最初の測定の振り分け 100% は、言語（日本語／英語）と形（文章／選択式）が分野ごとに違ったので、当たり前でした。本当に「大量の専門家」にすると、似た分野（例: 内科と薬学）が並びます。そこで振り分けが崩れるかを測ります。

### 使うデータ

MMLU（`cais/mmlu`、MIT ライセンス）の次の 6 科目です。3 つの組にします。

| 組 | 科目 A | 科目 B |
| --- | --- | --- |
| 医療どうし | `clinical_knowledge` | `college_medicine` |
| 生物と医療 | `high_school_biology` | `anatomy` |
| 遠い組（比べる基準） | `high_school_us_history` | `college_medicine` |

### 手順

1. `toolkits/eve-swarm/routing_hard.py` を新しく作る。中身は次のとおり。
   - 引数 `--out`（JSON の出力先）。
   - 各科目について、`cais/mmlu` の `test` split を読む。`question` の文だけを使う（選択肢は使わない。今の `router.py` と同じ条件にするため）。
   - 決まった乱数（`random.Random(20261209)`）で並べ替え、各科目の 70% を学習、30% を評価に分ける。
   - 組ごとに、今の `router.py` と **同じ作り**（`TfidfVectorizer(analyzer="char_wb", ngram_range=(1, 3), min_df=2, sublinear_tf=True, max_features=50000)` ＋ `LogisticRegression(max_iter=2000, C=4.0)`。2026-12-09 の `router.py` の 31〜32 行目と同じ）で 2 択の振り分け役を学習し、評価の正答率を出す。書く前に `router.py` を開き、値が変わっていたら `router.py` の値に合わせる。
   - 出力の形: `{"schema": "eve-swarm-routing-hard/1", "pairs": [{"a": "...", "b": "...", "n_train": 数, "n_eval": 数, "accuracy": 小数4桁}]}`。
2. `toolkits/eve-swarm/test_swarm.py` に、`routing_hard.py` の分け方（同じ乱数で 2 回分けると同じ結果になる事、学習と評価が重ならない事）のテストを **足す**。今あるテストは変えない。
3. 実行: `$PY routing_hard.py --out $W/routing-hard.json`。
4. 設計書 6 章の末尾に「6.x 似た分野どうしの振り分け」の表（組・学習の数・評価の数・正答率）を足す。
5. 判断を書く: 正答率が 98% を下回った組は、services/eve-swarm.md の合格条件どおり「1つの分野にまとめる」対象です。設計書 7 章に、どの組が下回ったかを 1 段落で書く。**数字が良くても悪くても、測った数字をそのまま書く。**

## 5. 作業 B: 数学の差分

### なぜ

最初の測定では、数学の差分を付けると、土台より正答率が下がりました（設計書 6 章の表）。学習の損失もほとんど下がりませんでした（0.584 → 0.579）。考えられる理由は 2 つです。(1) 学習が短すぎた（100 回の更新）。(2) 考える力は土台の大きさで決まり、差分では伸びない（設計書 2.3）。どちらかを測って分けます。

### 手順

1. `$PY train_specialist.py --domain math --out $W/runs/math-long --steps 1600` を実行する（今の 4 倍。CPU 2 コアで約 2 時間）。出力先が空でないと止まるのは正しい動きです。消さずに、別の名前にする。
2. `$PY evaluate.py --adapter $W/runs/math-long/adapter --domains math --out $W/eval/math-long.jsonl` を実行する。
3. 次の 3 つの数学の正答率を並べる: 土台（`eval/base05.jsonl` の math）、今の差分（`eval/swarm.jsonl` の math）、長い差分（`eval/math-long.jsonl`）。
4. 設計書 7 章に 1 段落を足す。長い差分が「土台 ＋ 3 ポイント」以上なら「学習が短かった」、そうでなければ「数学は大きい1体へ回す」と書く。**どちらの場合も、`swarm_report.py` の `jev_check` の数学の行が合格の条件を満たすかどうかは、Jev の判断のための材料として書くだけ。合格とは書かない。**

## 6. 作業 C: Mac で 4bit の土台＋差分を測る

### なぜ

本人の最初の問いは「ローカル LLM はなぜ重いか」でした。答えの本命は、端末で 4bit の土台を動かし、差分だけを付け替える形です。クラウドの CPU（bf16）で測った数字だけでは、端末で本当に軽いかは言えません。

### 手順（Mac で行う。Apple Silicon を想定）

1. llama.cpp を取得してビルドする: `git clone https://github.com/ggml-org/llama.cpp work/eve-swarm/llama.cpp && cmake -S work/eve-swarm/llama.cpp -B work/eve-swarm/llama.cpp/build && cmake --build work/eve-swarm/llama.cpp/build -j --config Release`。取得した版（`git -C work/eve-swarm/llama.cpp rev-parse HEAD`）を記録する。
2. 土台を GGUF にする: `$PY work/eve-swarm/llama.cpp/convert_hf_to_gguf.py <HF_HOME の中の Qwen2.5-0.5B-Instruct の snapshot のフォルダ> --outtype f16 --outfile $W/gguf/base-f16.gguf`。続けて `work/eve-swarm/llama.cpp/build/bin/llama-quantize $W/gguf/base-f16.gguf $W/gguf/base-q4_k_m.gguf Q4_K_M`。
3. 3 つの差分を GGUF にする: 各分野で `$PY work/eve-swarm/llama.cpp/convert_lora_to_gguf.py $W/runs/<分野>/adapter --base <手順 2 と同じ snapshot のフォルダ> --outtype f16 --outfile $W/gguf/lora-<分野>.gguf`。
4. 測る: `toolkits/eve-swarm/bench_gguf.py` を新しく作る。中身は次のとおり。
   - `llama-server` を `-m base-q4_k_m.gguf --lora lora-math.gguf --lora lora-ja_common.gguf --lora lora-medical.gguf --lora-init-without-apply --port 8799 --host 127.0.0.1 -t <コア数> -c 2048` で起動する（`--lora-init-without-apply` が無い版なら、`llama-server --help` で同じ働きの引数を探して記録する。見つからなければ、ここで止めて報告する）。
   - 起動後のプロセスのメモリー（`ps -o rss= -p <pid>`）を記録する。
   - 差分の付け替えは `POST /lora-adapters`（本文 `[{"id": 0, "scale": 1.0}, {"id": 1, "scale": 0.0}, {"id": 2, "scale": 0.0}]` の形）で行い、5 回ずつの平均の時間を測る。
   - 速さは `POST /completion`（`{"prompt": bench_speed.py の PROMPT をチャットの形にした文, "n_predict": 96, "temperature": 0}`）で、返事の `timings.predicted_per_second` を 3 回測った中央値。差分なし（全部 scale 0）と、差分 1 つの両方。
   - 同じ測り方で、`Qwen2.5-1.5B-Instruct` の Q4_K_M（手順 2 と同じ作り方）も測る。
   - 出力 `$W/speed-gguf.json`: `{"schema": "eve-swarm-speed-gguf/1", "machine": "<sysctl -n machdep.cpu.brand_string>", "memory_gb": <sysctl -n hw.memsize ÷ 2^30>, "llama_cpp": "<版>", "results": [...], "lora_gguf_bytes": {...}}`。
   - 終わったら `llama-server` を必ず止める（`try/finally` で `terminate()` と `wait()`）。
5. 4bit の土台＋差分で、評価の問いの正答率が bf16 と大きく違わないかを、選択式の 2 分野で各 50 問だけ確かめる（`/completion` に `n_predict: 1` と `n_probs: 5` で、記号の確率を読む）。差が 5 ポイントを超えたら、設計書 7 章にその事実を書く。
6. 設計書 6 章の重さの表に「Mac・Q4_K_M」の行を足す。

## 7. 作業 D: Eve へのつなぎ込み（閉じたまま）

### なぜ

Eve の部品は、`EveLlm`（温度 0 で 1 回だけ呼ぶ）を通して LLM を使います。群れを同じ形の HTTP にすれば、部品を 1 つも変えずに、切り替えだけで群れを試せます。

### 手順

0. 土台のハッシュを card に入れる。今の `card.json` には土台の **名前**（`"base": "Qwen/Qwen2.5-0.5B-Instruct"`）しかなく、ハッシュがありません。
   - `toolkits/eve-swarm/domains.py` に `base_sha256(model_id) -> str` を足す。`huggingface_hub.snapshot_download(model_id, local_files_only=True)` のフォルダの `model.safetensors` を 1MB ずつ読んで SHA-256 を作る（`scripts/eve-local-llm.py` の読み方と同じ）。
   - `train_specialist.py` の card を作る所に `"base_sha256": base_sha256(args.base)` を足す（土台の引数は `--base`。2026-12-09 に確かめた）。
   - 今ある 3 つの card には、`toolkits/eve-swarm/add_base_hash.py`（新しく作る）で `base_sha256` の欄だけを足す。ほかの欄は変えない。`base_sha256` が既にある card は変えずに飛ばす。
1. `scripts/eve-swarm-llm.py` を新しく作る。`scripts/eve-local-llm.py` を全部読んでから、同じ約束で書く。
   - 127.0.0.1 だけで待つ（既定のポート 8788）。`POST /chat` の本文と返事の形は `eve-local-llm.py` と同じ。返事に足すのは `"route"`（分野）、`"routeConfidence"`、`"adapterSha256"`（先頭 16 文字）、`"escalated"`（真偽）だけ。
   - 起動の引数: `--runs`（差分のフォルダ）、`--router`（router.pkl）、`--fallback`（大きい1体の URL。既定 `http://127.0.0.1:8787`）、`--threshold`（既定は設計書 6 章で一番よかった閾値。その数字を設計書から写し、どこから写したかをコメントに書く）。
   - 流れ: `user` の文で振り分け → 振り分けの自信が 0.9 未満、または分野の差分が無い、または `card.json` の `base_sha256` が今の土台と違う時は、そのまま `--fallback` に同じ本文を送り、その返事に `"escalated": true` を付けて返す。それ以外は差分を付けて、温度 0 で答える。答えの自信（1 トークンあたりの平均確率）が閾値より低ければ、`--fallback` に回す。
   - `card.json` の `accepted` が `true` でない差分は、`--allow-unaccepted` を付けた時だけ使う（試験用）。付けていない時は、全部 `--fallback` に回す。今はどの差分も `null` なので、既定では全部 `--fallback` に回るのが正しい動きです。
2. `lib/eve-part-llm.ts` に、次の関数を **足す**（今の関数は変えない）。
   - `export function eveSwarmLlm(origin = 'http://127.0.0.1:8788', fetcher: typeof fetch = fetch): EveLlm` — `eveLocalLlm` と同じ検査（127.0.0.1 だけ）。返す `model` は `swarm:<route>:<adapterSha256>` または、回した時は `fallback:<元の model>`。
   - `export function eveLlmFromEnv(env = process.env): EveLlm` — `env.EVE_SWARM === '1'` の時だけ `eveSwarmLlm()`、それ以外は `eveLocalLlm()`。
3. 今 `eveLocalLlm()` を直接呼んでいる所は、**変えない**。つなぎ替えは、本人が群れを使うと決めた後の別の task です。
4. `tests/eve-swarm-llm.test.mjs` を新しく作る。`fetcher` に偽物を渡して、次を確かめる。
   - `eveLlmFromEnv({})` は今の `eveLocalLlm` と同じ URL（`:8787/chat`）を呼ぶ。
   - `eveLlmFromEnv({ EVE_SWARM: '1' })` は `:8788/chat` を呼ぶ。
   - `eveSwarmLlm('http://example.com')` は例外を投げる。
   - 返事の `escalated: true` の時、`model` が `fallback:` で始まる。
   既存のテストの書き方（`tests/eve-combination-parts.test.mjs` の先頭の import と、`node --test` での動かし方）に合わせる。
5. `scripts/eve-swarm-llm.py` の手元の確かめ: `eve-local-llm.py` を 8787 で、`eve-swarm-llm.py --allow-unaccepted` を 8788 で立て、`curl -s localhost:8788/chat -d '{"messages":[{"role":"user","content":"日本の首都はどこですか？"}],"maxTokens":20,"temperature":0}'` の返事に `route` があるのを確かめる。結果を PR 本文に貼る。

## 8. 検証

1. `cd toolkits/eve-swarm && ../../work/eve-swarm/venv/bin/python -m unittest test_swarm.py -v`（全部 OK）。
2. `$PY swarm_report.py --eval-dir $W/eval --runs $W/runs --out $W/report.json` が止まらずに終わる。
3. リポジトリの直下で `npm run verify`。落ちた時は、この task の変更で落ちたかを、変更前の main と比べて確かめる。この task で落ちたなら直す。前から落ちていたなら、どのテストが・なぜかを PR 本文に書く。テストを消さない。
4. `git diff --stat` を見て、2 章の「触ってよい物」の外を変えていない事を確かめる。

## 9. 止まる条件（ここで止めて、ノエルに報告する）

- 学習・評価の途中で、損失が有限でない（`train_specialist.py` が止まる）。
- `card.json` の `base_sha256` が、今の土台と違う。
- llama.cpp に、差分を後から付け替える方法が見つからない（作業 C の 4）。
- 2 章の「触ってはいけない物」を変えないと進めない。
- 本番の Eve・Noah の動きが変わる事が分かった。

## 10. 記録

- `CHANGELOG.md` の先頭の `## YYYY-MM-DD` の下に 1 行（何を・どこを・PR #）。
- `codex/tasks/00-index.md` の 194 の行に ✅ と PR #。
- PR 本文: やった作業（A〜D）、各作業の数字、検証のコマンドと結果、9 章で止まった所があればその理由。**「合格」「本番で使える」とは書かない**（合格は Jev が決める）。
