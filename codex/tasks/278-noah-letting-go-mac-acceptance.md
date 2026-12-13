# 278 「手放す物を見分ける」を本人の Mac で確かめる（Mac の Codex へ）

2026-12-13 作成（Claude、作業票 277 の I-5）。この票は、本人の Mac の Codex が、上から順に 1 行ずつ行う。**直すのは Claude。** この票では、何も直さない。違った時は、出た文をそのまま貼って止まる。

## 0. 先に知っておく事

- 対象は `toolkits/noah-letting-go/`（版 1.1）。設計は [277 の票](277-noah-letting-go-complete.md) と [設計の 1 枚](../../docs/services/noah-letting-go.md)。
- Linux では、試験・画面（390 px と 1280 px）・偽の AI での一周が通っている。**Mac の物は 1 つも確かめていない。** この票は、Mac だけの所を確かめる。
- やってはいけない事: ファイルを消す・動かす操作（この票の見分けは読むだけ）。`~/Downloads` 以外のフォルダを見る事。force push。main へ直接 push。外部サービスへの申込。AGENTS.md §6 の事。
- 結果は、この票の最後の「記録」の節に、日付と一緒に書き足して、PR にする（枝は `codex/noah-letting-go-mac-278`）。CHANGELOG.md の先頭にも 1 行。

## 1. 手順

### (a) PR #329 が main に入っている事を確かめる

1. 動かす: `gh api repos/iceiceice999/rock/pulls/329 --jq '.merged'`
   - 期待: `true`
   - `false` の時: **ここで止める。** 本人に「PR #329 がまだ main に入っていません。入れてよいか確かめてください」と知らせる。先へ進まない。
2. 動かす: `cd ~/rock && git fetch origin main && git switch main && git pull --ff-only origin main`
   - 期待: エラーが無い。`git log --oneline -1` に main の最新が出る。
   - 失敗した時: 出た文を貼って止める。
3. 動かす: `ls toolkits/noah-letting-go/start.mjs toolkits/noah-letting-go/doctor.mjs toolkits/noah-letting-go/samples/sample.pdf`
   - 期待: 3 つとも出る。
   - 出ない時: 出た文を貼って止める。

### (b) この Mac でできる事を調べる

1. 動かす: `node --version`
   - 期待: `v20` 以上（`v22.13` 以上が望ましい。Sky MCP 接続がそれを求める）。
   - 20 より古い時: 本人に「Node.js を https://nodejs.org から入れ直してください」と知らせて止める。
2. 動かす: `node toolkits/noah-letting-go/letting-go.mjs doctor`
   - 期待: 14 行の表が出る。Mac では「使わない」の行が 0 行になる（Linux では 2 行あった）。
   - **出た表を、全部そのまま「記録」に貼る。**
3. 次の行が「できない」の時は、行の名前と詳しい文を「記録」の「落ちた行」に書く（直さない）:
   - 「文字の読み取り（pdf）」（PDFKit）
   - 「中身の絵（pdf）」「中身の絵（png）」「中身の絵（docx）」（Quick Look `qlmanage` と `sips`）
   - 「Spotlight の事実」（`mdls`）
   - Ollama とモデルの行は、(c) の後にもう一度見るので、ここでは書かなくてよい。

### (c) Ollama と、この Mac に合う判定の AI を入れる

1. 動かす: `curl -s http://127.0.0.1:11434/api/version`
   - 期待: `{"version":"…"}` が出る。
   - 何も出ない時: `ls /Applications/Ollama.app` を動かす。
     - ある時: `open -a Ollama` を動かし、20 秒待って、もう一度 1 を動かす。
     - 無い時: **本人に**「判定の AI を動かす Ollama を https://ollama.com/download から入れてください」と頼み、入った後で 1 からやり直す。Codex が自分で入れない。
2. doctor の「選ばれるモデル」の行を見る。「この PC には gemma4:<名前>（約 N GB）が合います」と出ていたら、その名前で動かす: `ollama pull gemma4:<名前>`
   - 期待: 最後に `success` が出る。数 GB を落とすので、時間がかかる。
   - 失敗した時: 出た文を貼って止める。
3. 動かす: `curl -s http://127.0.0.1:11434/api/show -d '{"model":"gemma4:<名前>"}' | python3 -c 'import json,sys; print(json.load(sys.stdin).get("capabilities"))'`
   - 期待: `vision` が入っている（画像を読める）。`thinking` があってもよい（Agent は切って使う）。
   - **出た配列を「記録」に貼る。** `vision` が無い時は「落ちた行」に書く。
4. もう一度 `node toolkits/noah-letting-go/letting-go.mjs doctor` を動かし、**表を全部「記録」に貼る。**
   - 期待: 「Ollama」「入っているモデル」「選ばれるモデル」「AI への短い 1 問」が「できる」。「AI への短い 1 問」の秒数も貼る。

### (d) 評価の組で判定の AI を測る

1. 動かす: `node toolkits/noah-letting-go/letting-go.mjs bench`
   - 40 件を 1 件ずつ聞くので、数分〜数十分かかる。途中の 1 行ずつの出力（例: `circle-tennis: let-go（6.2 秒）`）は流れてよい。
   - 最後に出る数（モデル・手放すの誤り・迷うの割合・期待との一致・1 件の平均・判定・違った行）を、**全部「記録」に貼る。**
   - 合格の線（候補）: 手放すの誤り 0 件、迷う 35% 以下、一致 80% 以上。合格でなくても直さない。そのまま貼る。
2. メモリーが 16 GB 以上の Mac で、時間があれば、1 つ下の段でも測る: `node toolkits/noah-letting-go/letting-go.mjs bench --model gemma4:e4b`（入っていなければ `ollama pull gemma4:e4b` してから）。結果を貼る。
3. 決定モデル（d3）の測定は**今はしない。**

### (e) ~/Downloads を 50 件だけ、読むだけで見分ける

1. 動かす: `node toolkits/noah-letting-go/letting-go.mjs look ~/Downloads --max 50`
   - これは読むだけ。ファイルは 1 つも動かない。`move` は**動かさない。**
   - 期待: 「判定の番号」と、手放す・迷う・残す・守る・未判定の件数、1 件ずつの理由が出る。
   - **件数の 5 行と、かかった時間（だいたいでよい）を「記録」に貼る。** 1 件ずつの名前と理由は、本人のファイルの名前なので**貼らない。**
2. 本人に、手放すの中で「これは手放さない」と思う物があったかを聞き、その件数だけを貼る（名前は貼らない）。

### (f) 画面と起動を確かめる（本人と一緒に）

1. 動かす: `open "toolkits/noah-letting-go/Noah 手放す物を見分ける.command"`
   - 期待: ターミナルが開き、`1/6` から `6/6` までの行が出て、ブラウザで `https://avoado.si/noah/tools/noah-letting-go` が開く。（avoado.si がまだ版 1.1 でない時は、`NOAH_ORIGIN=http://127.0.0.1:3459 node toolkits/noah-letting-go/start.mjs` と `npm run dev` で手元の画面を使う。）
   - 出た 6 行を貼る。
2. 本人に、ページで次を 1 回ずつしてもらい、できたか（はい・いいえ）だけを書く:
   - 「このPCを接続」→ 一番上に「ファイルの中身は、この PC の外へ出ません。判定の AI: gemma4:…（この PC の中）」が出る。
   - 「この PC でできる事」を開くと、(c)-4 と同じ表が出る。
   - `~/Downloads` だけを選んで「見分ける」→ 1 分以内に最初の結果が出て、件数が増えていく。「止める」で止まる。
   - 結果の行に、PDF や写真の小さい絵が出る（Quick Look）。「Finder で見る」で、Finder がそのファイルを選んだ状態で開く。
   - 迷うの行で「まだ決めない」を押すと、その行が「まだ決めない」の枠へ移る。**「残す」「手放す」と「移す」は押さない**（この票では動かさない）。
   - 「部屋の物を写真で見る」→「カメラで撮る」で、選ぶ画面の右クリックの「iPhone から読み込む」→「写真を撮る」が出るか（連係カメラ）。出たら、身の回りの物を 1 枚撮り、「これは〜ですね」と問いが出るか。
3. 終わったら、ターミナルで Ctrl+C を押す。期待: 接続と Agent が止まる。Ollama は動いたまま（`curl -s http://127.0.0.1:11434/api/version` が答える）。

### (g) 公開（条件がそろった時だけ）

1. CHANGELOG.md の 2026-12-13 の記録にある `file:vendor/braces` の件（Sites の依存の検査に通らない）が直っているかを見る。
   - 直っていない時: **公開しない。** 「記録」に「公開は braces の件のため未実施」と書いて終わる。
2. 直っている時だけ、AGENTS.md §8 の手順で Sites に保存・公開し、`npm run noah:prod:check -- https://avoado.si --out=<Git の外のフォルダ>` を動かし、結果を「記録」に書く。

## 2. Mac で確かめる事の一覧（277 で未確認の物）

| 事 | どこ | この票の手順 |
| --- | --- | --- |
| Quick Look の絵（`qlmanage -t -s 1024 -o <dir> <file>` が `<dir>/<名前>.png` を作る） | `extract.mjs` の `pageImage` | (b)・(f) |
| `sips` で JPEG にする（`-s format jpeg -s formatOptions 70 -Z 1024 <png> --out <jpg>`） | 同上、`things.mjs` の `makeThumb` | (b)・(f) |
| PDFKit の文字・Vision の文字認識 | `extract.mjs` | (b) |
| Spotlight の事実（`mdls`） | `scan.mjs` | (b) |
| Ollama の本物の Gemma 4 の `capabilities`（`vision`・`thinking`）と、`think: false`・`format`（JSON schema）・`images` の扱い | `model.mjs` | (c)・(d) |
| 評価の組の本物の数と、1 件の秒 | `bench.mjs` | (d) |
| `.command` の PATH（Homebrew の node）・`open -a Ollama`・`ollama pull` の流れ・接続を配布パックから起こす | `start.mjs` | (f) |
| `open -R <file>`（Finder で選んで開く） | `decide.mjs` の `reveal` | (f) |
| 連係カメラ（ファイルの選ぶ画面から iPhone で撮る） | `components/noah-letting-go-things.tsx` | (f) |
| Ollama のクラウドのモデルを使わない（`/api/tags` の 1 件にある `remote_host`・`remote_model` という欄の名前は Ollama の文書から読んだ物で、実物では未確認）。確かめ方: `ollama list` に `cloud` で終わる名前がある時だけ、`curl -s http://127.0.0.1:11434/api/tags` のその 1 件に `remote_host` があるかを見て、画面の「判定の AI」の一覧にその名前が出ない事を見る。無ければ「該当なし」と書く。**確かめのためにクラウドのモデルを入れない** | `model.mjs` の `ollamaStatus`・`modelInfo` | (b)・(f) |
| 雲の上だけのファイル（iCloud・Google ドライブ）を開かない | `scan.mjs` の `isCloudOnly` | (e) で件数が出れば足りる |

## 3. 記録（ここへ日付と一緒に書き足す）

（まだ無い）
