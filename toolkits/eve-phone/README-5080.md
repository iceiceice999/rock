# Eve Phone 0.8B training on the Windows RTX 5080

## いちばん簡単な使い方 — 1 回貼るだけ（2026-12-29 本人の依頼）

`one-paste.ps1` は、準備・お手本作り・学習・変換・採点・持ち帰るフォルダまでを、質問なしで進める。Codex の確認も、途中の承認も要らない。PowerShell に次の 1 行を貼る。`<SHA>` は、`one-paste.ps1` が入ったコミットの 40 文字。

```powershell
irm https://raw.githubusercontent.com/iceiceice999/rock/<SHA>/toolkits/eve-phone/one-paste.ps1 | iex
```

- 途中で切れたら、同じ 1 行をもう一度貼る。終わった所は飛ばして、続きから進む。
- 時間の上限は、お手本作り 25 分、学習 40 分。最初の 20 歩で速さを測り、上限に収まる歩数にする（300〜1,500 歩）。
- 195 行を人が読む確認は、台本には無い。代わりに、先生に札を隠してもう一度付けさせ、一致した文だけを使う。最後に、初めて見る 24 問で採点する。
- できた物は、デスクトップの `Eve-0.8B` に入る。USB の SSD があれば、そこにも写す。`eve-adapter-small.zip`（約 13MB）と土台があれば、本体を作り直せる。
- `one-paste.ps1` の `$rev` は、道具（`train.py` など）を取るコミット。道具を直したら、先にそれをコミットし、`$rev` を新しい SHA に替えてから、もう一度コミットする。
- 確かめた事: 2026-12-29 に、クラウドの Linux の PowerShell 7.5 で、最初から最後まで流した。GPU・先生・学習は代わりの物を使い、文の組み合わせ・土台への足し込み・変換・縮め・採点は本物を使った。途中の失敗を 2 回わざと入れ、続きから進む事も見た。**Windows と RTX 5080 では、まだ動かしていない。**

- 2026-12-29 15:18 の本人の写真: Windows と RTX 5080 で、準備からお手本作りの始めまで進んだ。先生の Inkling は、お手本が 0 文だったので、`Huihui-Qwen3.5-9B-abliterated` に替えた。学習から先は、まだ見ていない。
- 2026-12-29 15:42 の本人の記録: 9B の先生で、お手本 3,250 文と学習の束（12,000・200・600）が 15 分でできた。学習は、最初の `model.train()` で止まった（GPU の時だけ使う `kernels` の部品が、オフラインで取れない）。使わない設定に直した。直した物は、CPU で bfloat16 にして、学習・再開・足し込み・変換まで確かめた。5080 では未確認。
- 2026-12-29 16:16 の結果（本人の RTX 5080、最後まで通った）: 1,500 歩、約 25 分。valid の最小は 950 歩目の 0.0544。`hand.json` は 20/24（合格の線は 22）。`test.jsonl` の文は 2,321/2,387（97.2%）。本人の PC の `eve-phone-Q4_K_M.gguf` の SHA-256 は `f34fd64d350e38482cffd4cad4a27b2df7d3327c5969ea6c27c9dee6b646b3a4`。
- `eve-adapter-small.zip` から、クラウドの CPU で本体を作り直せた。SHA-256 は変わるが、`hand.json` は同じ 20/24。
- 外した 4 問の形: リンクを頼まれると `code` を足す（英・中 1 問ずつ）。計算をプログラムで頼まれると、`chores` も付ける。「この邮件から取り出す」を `search` にする。直す時は、この形の文を先生に別に書かせて足す。`hand.json` の問いそのものは学習に入れない。
- 途中の成果は、C 以外のドライブの `Eve-backup` へ写る。別の PC では、そのフォルダか `Eve-backup.zip`（デスクトップかダウンロード）があれば、お手本作りを飛ばして始まる。

`start-420-5080-ssd.ps1` と、下の手順は、前の作り（質問と承認が入る物）。

This workflow implements task 420's 0.8B LoRA run. The Windows workstation is the only training target. Cloud Linux and CPU are rejected by the runner. The 4B/136-example pilot is a separate project and is not used here.

## What the runner does

- Checks that it is on local `C:` and detects an RTX 5080 through both `nvidia-smi` and PyTorch CUDA.
- Checks the pinned 0.8B base weight's exact byte count and SHA-256.
- Refuses to start if an NVIDIA compute process is already using the GPU. It never stops other processes.
- Requires 12,000 training rows, 200 validation rows, and 600 test rows.
- Runs a 20-step pilot on a fresh run and prints the task-420 estimate before continuing to 1,500 steps.
- Saves resumable checkpoints outside Git. Re-running resumes the same run; a run lock and a trainer lock reject duplicate starts.
- Refuses CPU fallback. It merges the best validation checkpoint only after training completes.

Runtime files are stored under the checkout's parent directory in `eve-phone-runs/` by default. No model weights, data, checkpoints, or logs are committed.

## Prepare the local Windows machine

From the task-420 checkout on `C:` run:

```powershell
toolkits\eve-phone\PREPARE-5080.cmd
```

This creates an external Python 3.12 environment, installs task 420's pinned training stack, downloads the pinned 0.8B base, and verifies its SHA-256. It does not start training. The machine needs a working NVIDIA driver and enough free disk space for the model, environment, generated data, and checkpoints.

## Prepare synthetic data

The teacher must be available at `127.0.0.1:8080` while `bank.mjs` runs, then must be stopped before training. Teacher and trainer share the 16 GB GPU. Do not put user work records in the bank.

```powershell
$Runs = (Resolve-Path ..).Path + '\eve-phone-runs'
node --experimental-strip-types toolkits\eve-phone\bank.mjs --port=8080 --per=10 --out="$Runs\bank-pilot.jsonl"
node --experimental-strip-types toolkits\eve-phone\bank.mjs --port=8080 --per=150 --out="$Runs\bank.jsonl"
node --experimental-strip-types toolkits\eve-phone\review-bank.mjs --bank="$Runs\bank.jsonl" --out="$Runs\bank-review.jsonl"
```

Read all 195 sampled sentences in `bank-review.jsonl` and check that each has the stated label. If a label is wrong in more than 5% of its five samples, correct the label description and regenerate that label before continuing. The sample is a quality gate; the script does not mark it as reviewed for you.

Then create the three fixed data splits. `ban.txt` must contain the individual lines from `hand.json` and `data/eve-design-trial/goals.json`, split with the same `phoneLines` function.

```powershell
node --experimental-strip-types toolkits\eve-phone\gen.mjs --bank="$Runs\bank.jsonl" --out="$Runs\data" --train=12000 --valid=200 --test=600 --ban="$Runs\ban.txt"
```

Stop the teacher. Training does not begin unless all three split files exist with the exact row counts.

## Start or resume training

```powershell
toolkits\eve-phone\RUN-0.8B.cmd
```

The first run performs the 20-step pilot, reports its 1,500-step time estimate, then starts the main run. If Windows interrupts the run, call the same command again. Do not delete the external output folder: it contains the checkpoint and data fingerprint. A changed base or dataset is rejected and needs a new output folder.

If CUDA reports an out-of-memory error, keep the run folder and log. Follow task 420's recovery instruction: use batch 4 or 2 with a new output folder; do not silently continue on CPU. Inspect `training.log` and the merged model before evaluating the quantized model on `hand.json` and `test.jsonl` as task 420 specifies.

## What has not been verified here

This Linux work environment does not expose the Windows workstation, its RTX 5080, the local teacher server, or the workstation's existing processes. It cannot run this training job. No GPU job or model download was started from this environment. The actual 5080 run and final held-out evaluation remain pending on the Windows machine.

## 2026-12-31　設計の正解の読み方

仕事の種類しか付いていない手書きの問題では、仕事の集合を比べる。各文の正解が付いたJSONLでは、同じ文に並んだ仕事の順番、条件、禁止を区別する。過去の仕事の集合の集計と、全ての文が合った依頼の数を混ぜない。

集計の `works / worksTotal` は仕事の種類、`strict / strictTotal` はラベル付き依頼の完全一致、`strictLines / strictLinesTotal` は文の一致を表す。回答が空、または決めた形で読めない場合も、ラベル付きの問題を後者二つの分母から除かない。通信エラー時は途中の結果を最終成績にしない。

## 自作の依頼を使った学習前の比較（2026-12-31、#592）

ここだけは GPU、ネット接続、既存の学習データを使わない。Node でリポジトリのルートから実行する。出力先には Git の外の、新しいディレクトリを指定する。書き出したファイルを 5080 の自動処理に混ぜない。

```sh
node --experimental-strip-types toolkits/eve-phone/prepare-reviewed.mjs original.jsonl held-out.json /tmp/eve-local-trial
node toolkits/eve-phone/rank-probe.mjs /tmp/eve-local-trial
node --experimental-strip-types --test tests/eve-phone-reviewed.test.mjs
```

- `original.jsonl` は1行1件。作者が根拠と札を確認した自作の合成例に限る。`reviewed` は入力者の申告であり、本人同意や第三者の検収を証明しない。書籍の本文・利用履歴・外部サイトのスクレイピング結果を入れない。
- 共通の欄は `id`、`origin: "original_synthetic"`、`reviewed: true`、`why`、`family`、`lang`（ja / zh / en）、`request`、`split`（train / valid）、`task`。同じ出所の翻訳・言い換え・逆方向の対に同じ family を指定し、単位ごとに分ける。例は [試験](../../tests/eve-phone-reviewed.test.mjs) を参照。
- `task: "phone"` に文順の `labels` を付ける。正解の形は本体の readPhoneLabels で検査し、本体の phonePrompt で `phone/{train,valid}.jsonl` を作る。train.py の prompt と answer に対応する。言語モデルのトークン数上限の検査は学習器側。数式やプログラムの生成能力を学習する形式ではない。
- `task: "rank"` は `action` と `candidates: [{text,verdict}]` を付ける。propose のとき match と mismatch だけを [FlagEmbedding](https://github.com/FlagOpen/FlagEmbedding/blob/897baa67c0ffddbfccf4e6776ff55310d67809d4/scripts/hn_mine.py#L148-L200) で使われる query / pos / neg 形式にする。正解が複数なら全て残す。unknown と unavailable を誤候補にしない。ask と no_fit は台帳だけに残す。検索順位やクリックから正解を自動決定しない。
- `held-out.json` は試験の入力文を並べた空でない JSON 配列。組み込みの hand.json、設計試験 goals.json と合わせて除外する。正規化・数字置換後の全文と各文、題材、候補の使い回しを調べる。別の言葉で同じ意味になる例の発見には出所の確認も必要。manifest.json に件数、各入力の照合値、分割、除外理由、出力の照合値を残す。
- rank-probe は文字と2文字の組を使い、正例と誤候補の点差を学ぶ小さな実験。検証例では最高の正例と最高の誤候補を比較し、同点は別に数える。依頼を空にした成績と、同じ候補で依頼を反転した両方に正解できた組数も見る。モデルは保存しない。権限、実行、聞き返しの判定は担当しない。
- eval.mjs の CLI は読み込んだ依頼を指定ポートの手元のモデルへ送る。全問の形式と長さを送信前に確認し、127.0.0.1 からのリダイレクトは拒否する。出力に誤答の本文を含むため、評価専用の例を使う。
