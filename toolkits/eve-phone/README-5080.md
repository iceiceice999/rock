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

## 2026-12-30 の結果（設計の直しと、抜き出し）

本人の RTX 5080 で、`one-paste.ps1`（`EVE_TASK=more`、`da92db66`）を最後まで動かした。採点は、公開の土台 Q4_K_M に部品を足した形。

| 試験 | 前 | 後 |
|---|---|---|
| 設計 前と同じ手書き 24 問（線は 22） | 20 | 22（英 11/12、中 11/12。内訳は Codex の報告） |
| 設計 新しい手書き 36 問 | 30 | 33（日本語は 9→11/12、英語は 11→10/12） |
| 抜き出し 手書き 24 問（全部の欄と行が合った数） | 2 | 13 |
| 抜き出し 手書き 24 問の行 | 13/39 | 31/39 |
| 抜き出し 先生が書いた、学習に出していない文章 | 33/159 | 118/159 |
| 抜き出し そのうち、学習に出していない種類 | 24/99 | 72/99 |

- 「前」は、設計は前の部品、抜き出しは学習なしの土台に例を 2 つ見せた点。
- 抜き出しは 900 歩まで進め、検証の損失が一番小さい 500 歩（0.0874）を使った。その後は 0.0975〜0.1063 で、良くならなかった。次に良くするには、歩数ではなく、お手本の数と質を増やす。
- 途中で 1 歩 26〜30 秒まで遅くなった。GPU のメモリからあふれていた。上限を決めて小分けにした後は、約 0.6 秒。
- 部品は `Eve-parts-2` の `eve-design-lora-v2.gguf` と `eve-extract-lora.gguf`。大きさと SHA-256 は、隣の `.sha256` を正とする。まだ Claude の側では受け取っていない。

## 2026-12-31　抜き出した値の根拠

抜き出しでは、同じ行に「南館は10時。北館は11時。」のように独立した時刻があれば別々に照合する。単独の「南館は10時。」の直後に「訂正です。開始は11時。」と明示した場合は、原文の両方を根拠として残し、古い時刻を除く。この処理が解釈するのは、単純な日本語の時刻・売価と、開始時刻の訂正の形式に限る。自由文の全ての訂正や意味の正しさを保証するものではない。
