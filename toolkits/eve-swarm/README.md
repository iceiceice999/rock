# eve-swarm — 分野ごとの小さな専門家を作り、Eve が振り分けて答える試作

設計と測定結果は [docs/eve-swarm-design.md](../../docs/eve-swarm-design.md)、書式どおりの1枚は [docs/services/eve-swarm.md](../../docs/services/eve-swarm.md)。

これは研究用の試作です。本番の Eve・Noah・みんなの計算にはつないでいません。重み・差分・評価の結果は Git に入れず、Git 除外の `work/eve-swarm/` に置きます。

## 中身

| ファイル | 役目 |
| --- | --- |
| `domains.py` | 3分野（数学・日本語の常識・医療）の問いを、決まった乱数で学習用と評価用に分けて取り出す。採点の決まり |
| `train_specialist.py` | 共有の土台（Qwen2.5-0.5B-Instruct）に、1分野の差分（LoRA）を学習する。`card.json` に記録を残す |
| `router.py` | 振り分け役。LLM を使わない文字の分類器 |
| `evaluate.py` | 1体、または群れ（振り分け → 差分の付け替え）で、評価用の問いを採点する。1問1行の JSON |
| `swarm_report.py` | 結果を組み合わせ、群れ・土台・大きい1体と、段階的な引き上げ、差分どうしの干渉、Jev の合格条件に当てた結果（判定の材料）を出す |
| `bench_speed.py` | メモリー・文章を作る速さ・差分の付け替えの時間を測る |
| `test_swarm.py` | モデルを読まずに動く単体テスト |

## 再現の手順

Python 3.12 以上。CPU だけで動きます（7GB のメモリー、2コアで確かめた）。

```sh
python3 -m venv work/eve-swarm/venv
work/eve-swarm/venv/bin/pip install --index-url https://download.pytorch.org/whl/cpu torch
work/eve-swarm/venv/bin/pip install transformers peft datasets accelerate scikit-learn
export HF_HOME=$PWD/work/eve-swarm/hf
cd toolkits/eve-swarm
PY=../../work/eve-swarm/venv/bin/python W=../../work/eve-swarm
$PY -m unittest test_swarm.py -v
for d in medical ja_common math; do $PY train_specialist.py --domain $d --out $W/runs/$d --steps 400; done
$PY router.py --out $W/router.pkl
$PY evaluate.py --swarm $W/runs --router $W/router.pkl --out $W/eval/swarm.jsonl
$PY evaluate.py --out $W/eval/base05.jsonl
$PY evaluate.py --model Qwen/Qwen2.5-1.5B-Instruct --out $W/eval/general15.jsonl
for a in math ja_common medical; do $PY evaluate.py --adapter $W/runs/$a/adapter --domains ja_common,medical --out $W/eval/cross_$a.jsonl; done
$PY bench_speed.py --runs $W/runs --out $W/speed.json
$PY swarm_report.py --eval-dir $W/eval --runs $W/runs --out $W/report.json
```

最初の実行だけ、モデルとデータを Hugging Face から取り込みます（どれも公開の利用条件: Qwen2.5 は Apache-2.0、GSM8K は MIT、JCommonsenseQA は CC BY-SA 4.0、MedMCQA は Apache-2.0）。

## 守っている事

- 学習の出力先が空でなければ止まる（上書きしない）。損失が有限でなければ止まる。
- 評価は途中から続けられる（同じ問いを2回数えない）。2コアの機械では全部で約3時間かかる（大きい1体の数学が一番長い）。
- `card.json` の `accepted` は `null` のまま。合格は Jev が評価の結果で決める（Eve は自分で合格にしない）。
- 1.5B は普通の精度（fp32）だと 7GB の機械からあふれるので、評価は全部 bf16 で揃えた。
