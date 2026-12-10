# 241 — 冷える道の最初の試し（規約を読む部品で、小さいモデル＋段の差分が届くかを測る）

元の提案は [docs/eve-cooling-proposal-20261210.md](../../docs/eve-cooling-proposal-20261210.md)（8 章）。2026-12-11 に本人が「全部最適なことをやって」と任せたので、Claude が「試しを先にして、設計に入れるかは結果を見て決める」と決めた。この票は、その試しを、Codex が順に動かせる手順にした物です。

## 目的

1 つだけを測る。**「分野」ではなく「1 つの段」のために作った差分を付けた小さいモデル（0.5B）が、今の部品のモデル（3B）と同じくらい、部品の確かめに通るか。**

- これは研究用の試しです。本番の Eve・Noah・みんなの計算には、何もつなぎません。
- 合格・不合格は書きません。測った数を、そのまま書きます（数が良くても悪くても）。
- 提案では「クラウドの大きいモデル」とも比べる案でした。クラウドの鍵とお金が要るので、この票では比べません。基準は 3B にします。

## 言葉

- **部品**: `lib/eve-part-terms.ts`（規約を読む部品）。LLM に 1 回だけ聞き、返事の中の引用が規約の文に文字どおり入っている項目だけを残す。3 項目に足りなければ失敗にする。
- **基準**: `Qwen/Qwen2.5-3B-Instruct`。
- **土台**: `Qwen/Qwen2.5-0.5B-Instruct`。
- **段の差分**: 土台に足す LoRA。基準が出して、部品の確かめに通った返事だけで学習する。

## 準備（全部の作業の前に 1 回）

1. `toolkits/eve-swarm/README.md` の「再現の手順」の 1〜4 行目（venv・torch・ライブラリ・`HF_HOME`）が済んでいる事。済んでいなければ実行する。Mac では `--index-url` を付けずに `pip install torch` でよい。
2. `cd toolkits/eve-swarm && ../../work/eve-swarm/venv/bin/python -m unittest test_swarm.py -v` が全部 OK。1 つでも落ちたら、ここで止めて報告する（テストを書き換えない）。
3. 新しいフォルダーを 2 つ作る。`toolkits/eve-cooling/`（Git に入れる。道具だけ）と `work/eve-cooling/`（Git に入れない。規約の文・返事・重み・結果）。`work/` が `.gitignore` に入っている事を `git check-ignore work/eve-cooling/x` で確かめる。
4. この票では、次の書き方を使う。`PY=work/eve-swarm/venv/bin/python`、`W=work/eve-cooling`、`T=toolkits/eve-cooling`。Node は `node --experimental-strip-types` で動かす（部品の TypeScript を、そのまま読むため）。

## 手順（この順で。1 つ終えるごとにコミット）

### 1. 規約の文を集める（`$T/collect.mjs`）

- 集めるのは、日本語のサービスの、公式の「利用規約」か「会員規約」の頁を 60 本。次の 6 種類から 10 本ずつ: アフィリエイトの ASP、ブログやサイトを作るサービス、EC とフリマ、クラウドソーシングとスキルの販売、SNS と動画の配信、決済とポイント。
- 1 本の条件: https である。ログインなしで開ける。`robots.txt` が `User-agent: *` に対してその頁を断っていない。部品と同じ読み方（`lib/eve-part-adcheck.ts` の `eveHtmlText`）で文にした時に、3,000 文字以上・60,000 文字以下で、「規約」の字を含む。
- 読み方: 1 頁に 1 回だけ。頁と頁の間を 2 秒あける。User-Agent は部品と同じ `NoahBot/1 (eve-part; +https://avoado.si/noah/help#bot)`。登録・申込・問い合わせ・ログインは、しない。
- 保存: 文は `$W/docs/<文の SHA-256>.txt`。一覧は `$T/corpus.json`（Git に入れる）。1 本につき `{ "url", "kind"（6 種類の名前）, "fetchedAt", "chars", "sha256" }`。**規約の文そのものは、Git に入れない。**
- 条件に合わない頁は飛ばし、同じ種類の別のサービスで埋める。60 本に届かない種類があれば、届いた数をそのまま書く（無理に埋めない）。

### 2. 段の入力を作る（`$T/chunks.mjs`）

- `lib/eve-part-terms.ts` から `eveTermsChunks`・`EVE_PART_TERMS_SYSTEM` を import する（`CHUNK` は 2,000）。
- 分け方（学習用と評価用）: 文の SHA-256 の最初の 1 文字が `0`〜`9` なら学習用、`a`〜`f` なら評価用。乱数は使わない。
- 1 本ごとに、部品と同じ決まりでかたまりを作る。文が 2,000 文字以下ならその文 1 つ、長ければ `eveTermsChunks(text)`。
- 学習用の文だけ、かたまりを足す。文を先頭から 1,500 文字ずつに切った物（最後の 500 文字に足りない切れ端は捨てる）を、追加のかたまりにする。評価用には足さない。
- 出力は `$W/chunks.jsonl`。1 行が 1 つのかたまり: `{ "doc": "<sha256>", "split": "train"|"eval", "source": "part"|"slice", "index": 数, "system": EVE_PART_TERMS_SYSTEM, "user": "規約の文:\n<かたまり>", "maxTokens": 文が 2,000 文字以下なら 1200、それ以外は 900 }`。
- 終わったら、学習用と評価用の、文の数とかたまりの数を表示する。

### 3. モデルに答えさせる（`$T/generate.py`）

- 引数: `--model`（既定は土台）、`--adapter`（差分のフォルダー。無くてもよい）、`--in $W/chunks.jsonl`、`--split`、`--source`（`part`・`slice`・`all`）、`--out`。
- 読み込み: Mac で `torch.backends.mps.is_available()` なら `mps` と `float16`。そうでなければ `cpu` と `bfloat16`。
- 作り方: チャットの型（`tokenizer.apply_chat_template`、`add_generation_prompt=True`）に system と user を入れる。`do_sample=False`（部品の「温度 0」と同じ）。`max_new_tokens` は行の `maxTokens`。
- 出力は 1 行 1 つ: `{ "doc", "split", "source", "index", "reply", "seconds", "newTokens" }`。途中から続けられるようにする（出力にもうある `doc`＋`source`＋`index` は飛ばす）。
- 単体テスト（モデルを読まない物）を `$T/test_cooling.py` に書く: 続きから始めた時に同じ行を 2 回書かない事。

実行する物は 3 つ。

```sh
$PY $T/generate.py --model Qwen/Qwen2.5-3B-Instruct --in $W/chunks.jsonl --split train --source all --out $W/replies/ref-train.jsonl
$PY $T/generate.py --model Qwen/Qwen2.5-3B-Instruct --in $W/chunks.jsonl --split eval --source part --out $W/replies/ref-eval.jsonl
$PY $T/generate.py --in $W/chunks.jsonl --split eval --source part --out $W/replies/base-eval.jsonl
```

### 4. 学習用の例を作る（`$T/make_train.mjs`）

- `$W/replies/ref-train.jsonl` を読み、1 行ごとに、部品の `eveGroundTerms(reply, 文の全体)` を呼ぶ（文の全体は `$W/docs/<doc>.txt`）。例外が出た行と、残った項目が 0 個の行は捨てる。
- 残った項目（`kind`・`item`・`quote`）だけを、JSON の配列の文字列にする（`JSON.stringify`）。これが、学習の答えになる。**基準の返事をそのまま使わない。確かめに通った項目だけを使う。**
- 出力は `$W/train.jsonl`: `{ "system", "user", "assistant" }`。使った行の数と、捨てた行の数を表示する。
- 使える例が 80 個より少ない時は、ここで止めて、数を報告する（学習に進まない）。

### 5. 段の差分を学習する（`$T/train_step.py`）

- `toolkits/eve-swarm/train_specialist.py` を写して作る。変える所は 3 つだけ。(1) 問いを `domains.py` から読む代わりに、`--train $W/train.jsonl` の `system`・`user`・`assistant` を読む。(2) `--max-len` の既定を 3072 にする（規約のかたまりが長いため）。長すぎる例は、切らずに飛ばして、飛ばした数を `card.json` に書く。(3) `card.json` の `domain` を `step:eve-part:terms-reader` にする。
- 他の決まりは、元のまま守る。土台の重みを変えない。損失は答えの部分だけで取る。出力先が空でなければ止まる。損失が有限でなければ止まる。`accepted` は `null` のまま。
- `toolkits/eve-swarm/train_specialist.py` は変えない。

```sh
$PY $T/train_step.py --train $W/train.jsonl --out $W/runs/terms-step --steps 600
$PY $T/generate.py --adapter $W/runs/terms-step/adapter --in $W/chunks.jsonl --split eval --source part --out $W/replies/step-eval.jsonl
```

`--steps` は、例の数の 3 倍か 600 の、小さい方にする。

### 6. 部品の確かめで採点する（`$T/grade.mjs`）

- 引数: `--replies`（上の 3 つの `*-eval.jsonl` のどれか）、`--out`。
- かたまりごと: `eveGroundTerms(reply, 文の全体)` を呼び、`jsonOk`（例外が出なかった）、`kept`（残った数）、`dropped` を出す。「かたまりの合格」は `kept >= 1`。
- 文ごと: 部品そのもの（`eveReadTerms({ terms: 文の全体 }, { llm: 保存した返事を順に返す偽の呼び出し役 })`）を呼ぶ。例外が出なければ「文の合格」。偽の呼び出し役は、その文の `source: "part"` の返事を、`index` の順に返す。
- まとめ: かたまりの合格の割合、文の合格の割合、それぞれの 95% の区間（Wilson の式）、1 かたまりの平均の秒、平均の新しいトークンの数。
- 出力は `$W/graded/<名前>.json`。
- 試験 `$T/grade.test.mjs`（`node --test`）: 引用が文に入っている返事で `kept` が増える事。引用を 1 文字変えた返事で `kept` が 0 の事。JSON でない返事で `jsonOk` が `false` の事。Wilson の区間が、0/10 と 10/10 と 5/10 で正しい事。

```sh
for n in ref base step; do node --experimental-strip-types $T/grade.mjs --replies $W/replies/$n-eval.jsonl --out $W/graded/$n.json; done
```

### 7. 結果を書く

`docs/eve-cooling-proposal-20261210.md` の末尾に「## 10. 最初の試しの結果（日付）」を足す。入れる物は次のとおり。

1. 集めた規約の数（種類ごと）、学習用と評価用の文の数とかたまりの数、学習に使えた例の数と捨てた数。
2. 表: 基準（3B）・土台（0.5B）・土台＋段の差分の 3 行。列は、かたまりの合格の割合と区間、文の合格の割合と区間、1 かたまりの平均の秒、差分の大きさ（MB）、学習にかかった時間。
3. 読み方を 1 段落。「土台＋段の差分」のかたまりの合格の割合が、基準 − 10 ポイント以内かどうかを、数で書く。**評価用の数が少ないので、区間が重なる時は「この数では言い切れない」と書く。**「届いた」「合格」とは書かない。
4. 気付いた事（例: 差分は JSON の形を覚えたが、引用を 1 文字変えてしまう、など）。返事の例を出す時は、規約の文を 80 文字までにする。

あわせて、`CHANGELOG.md` の先頭と、`codex/tasks/00-index.md` の 241 の行を書く。

## 触ってよい所・触らない所

- 触ってよい: `toolkits/eve-cooling/`（新しいフォルダー）、`docs/eve-cooling-proposal-20261210.md`（10 章を足すだけ）、記録の 2 つ。
- 触らない: `lib/`（部品は読むだけ。1 文字も変えない）、`toolkits/eve-swarm/`、本番の設定、`data/`。

## 止まる条件（ここで止めて、PR 本文に書いて本人に渡す）

- 規約の頁が、種類ごとに 5 本も集まらない。
- 使える学習の例が 80 個より少ない。
- Mac のメモリーが足りず、3B が読めない（その時は、`--model Qwen/Qwen2.5-1.5B-Instruct` を基準にしてよいかを本人に聞く。勝手に替えない）。
- 手順のどこかで、お金が要る事・外への送信・ログインが要る事が出てきた。

## 終わりの確かめ方

`$PY -m unittest $T/test_cooling.py -v` と `node --experimental-strip-types --test $T/grade.test.mjs` が通る。`$W/graded/` に 3 つの結果がある。提案の 10 章に、手順 7 の 4 つが書いてある。`git status` に、`work/` の中の物と、規約の文が出ていない。
