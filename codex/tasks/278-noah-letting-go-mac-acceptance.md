# 278 「手放す物を見分ける」を本人の Mac で確かめる（Mac の Codex へ）

2026-12-13 作成（Claude、作業票 277 の I-5）。この票は、本人の Mac の Codex が、上から順に 1 行ずつ行う。**直すのは Claude。** この票では、何も直さない。違った時は、出た文をそのまま貼って止まる。

## 0. 先に知っておく事

- 対象は `toolkits/noah-letting-go/`（版 1.1）。設計は [277 の票](277-noah-letting-go-complete.md) と [設計の 1 枚](../../docs/services/noah-letting-go.md)。
- Linux では、試験・画面（390 px と 1280 px）・偽の AI での一周が通っている。**Mac の物は 1 つも確かめていない。** この票は、Mac だけの所を確かめる。
- やってはいけない事: ファイルを消す・動かす操作（この票の見分けは読むだけ）。`~/Downloads` 以外のフォルダを見る事。force push。main へ直接 push。外部サービスへの申込。AGENTS.md §6 の事。
- **本人のファイルの中を、Codex は見ない**（277 K-3）。次の事を守る:
  - Codex は、本人のファイルの名前・中身・見分けた結果の文（理由・決め手・問い）を読まない。記録に書くのは件数と秒数だけ。
  - `letting-go.mjs look` は、いつも `--counts` を付けて動かす（件数だけが出る）。`--json` は使わない。
  - 見分けの記録の置き場所（`~/.noah-letting-go`。環境変数 `NOAH_LETTING_GO_HOME` がある時はその場所。`toolkits/noah-letting-go/state.mjs` の `stateDirectory()`）を、`cat`・`ls -R`・`find` などで開かない。
  - 結果の画面を、画面の写真や DOM の読み取りで見ない。画面で確かめるのは本人で、Codex は本人の「はい・いいえ」と件数だけを書く。
  - 本人に、ファイルの名前を聞かない。聞くのは件数だけ。
- 結果は、この票の最後の「記録」の節に、日付と一緒に書き足して、PR にする（枝は `codex/noah-letting-go-mac-278`。`<WORK>` の中で `git switch -c codex/noah-letting-go-mac-278` してから書き、commit・push する。`<REPO>` の本人の作業中の枝では書かない）。CHANGELOG.md の先頭にも 1 行。
  - push: `git push -u origin codex/noah-letting-go-mac-278`
  - PR: `gh pr create --base <BASE> --head codex/noah-letting-go-mac-278 --title "278 手放す物を見分ける: Mac での確かめの記録" --body-file <本文のファイル>`
  - `<BASE>` は、`gh api repos/iceiceice999/rock/pulls/329 --jq '.merged'` が `false` の時は `claude/noah-letting-go-20261213`、`true` の時は `main`。
- **PR #329 が main に入っていなくても、(a)〜(f) は PR の枝で確かめられる。(g) の公開だけは main に入った後。**
- 以下では、リポジトリのある場所を `<REPO>`、確かめに使う作業フォルダを `<WORK>` と書く。(a) で決まる。

## 1. 手順

### (a) 確かめる版を用意する（main か、PR の枝か）

1. リポジトリの場所を探す。次の順に見て、最初に当たった所を `<REPO>` とする。
   1. 今いるフォルダ。動かす: `git rev-parse --show-toplevel 2>/dev/null && git remote get-url origin 2>/dev/null`
      - 2 行出て、2 行目（origin）に `iceiceice999/rock` が入っている時: 1 行目のフォルダが `<REPO>`。
   2. よくある場所。動かす: `for d in ~/rock ~/github/rock ~/projects/rock ~/src/rock ~/Documents/rock ~/Desktop/rock ~/Developer/rock; do [ -d "$d/.git" ] && echo "$d $(git -C "$d" remote get-url origin 2>/dev/null)"; done`
      - origin に `iceiceice999/rock` が入っている最初の行のフォルダが `<REPO>`。（2026-12-13 の時点で、この Mac には `~/rock`・`~/github/rock`・`~/projects/rock`・`~/src/rock` は無い。）
   3. それでも無い時: Codex 自身のプロジェクトの一覧や、最近のスレッドから rock の場所を探し、そのフォルダで `git -C <そのフォルダ> remote get-url origin` に `iceiceice999/rock` が入っている事を確かめる。
   4. それでも分からない時だけ、本人に「rock のリポジトリはどこにありますか」と聞き、答えの場所を `<REPO>` とする。
   - `<REPO>` が Codex の worktree（`~/.codex` や `~/.codex-work` の下）だった時も、確かめは 4 の「別の作業フォルダ `~/rock-letting-go-278`」で行う。
2. 動かす: `gh api repos/iceiceice999/rock/pulls/329 --jq '.merged'`
   - `true` の時は 3 へ。`false` の時は 4 へ。どちらでも止まらない。
3. **main に入っている時。** `<WORK>` は `<REPO>` そのもの。
   1. 動かす: `cd <REPO> && git status --short`
      - 何か出た時（本人の作業中の変更がある）: **その変更に触らない。** 4 の手順（別の作業フォルダ）で確かめる。
      - 何も出ない時: 次へ。
   2. 動かす: `git fetch origin main && git switch main && git pull --ff-only origin main`
      - 期待: エラーが無い。失敗した時: 出た文を貼って止める。
4. **main に入っていない時（または 3-1 で変更があった時）。** 本人の `<REPO>` の作業中の物に触らないよう、別の作業フォルダ（worktree）を使う。`<WORK>` は `~/rock-letting-go-278`。
   - `<REPO>` の中の未保存の変更を、`git stash`・`git reset`・`git checkout` で**動かさない。**
   1. 動かす: `ls -d ~/rock-letting-go-278 2>/dev/null`
   2. 何も出ない時（まだ無い）: `cd <REPO> && git fetch origin claude/noah-letting-go-20261213 && git worktree add ~/rock-letting-go-278 FETCH_HEAD`
      - 期待: `Preparing worktree (detached HEAD …)` の行が出る。失敗した時: 出た文を貼って止める。
   3. もうある時: `cd ~/rock-letting-go-278 && git fetch origin claude/noah-letting-go-20261213 && git checkout --detach FETCH_HEAD`
   4. 以後の手順は、全部 `~/rock-letting-go-278` の中で動かす（コマンドの `cd <WORK>` は `cd ~/rock-letting-go-278`）。
5. 動かす: `cd <WORK> && git rev-parse HEAD`。出た SHA と、「main」か「PR の枝」かを「記録」に書く。
6. 動かす: `ls toolkits/noah-letting-go/start.mjs toolkits/noah-letting-go/doctor.mjs toolkits/noah-letting-go/samples/sample.pdf`
   - 期待: 3 つとも出る。出ない時: 出た文を貼って止める。
7. 依存を入れる。動かす: `cd <WORK> && npm ci`
   - 期待: 最後に `added … packages` が出る（数分かかる）。worktree では必ず要る。`<REPO>` で main を使う時も、`node_modules` が無ければ要る。
   - 失敗した時: 出た文の最後の 30 行を貼って止める。

### (b) この Mac でできる事を調べる

(b) から (e) までのコマンドは、全部 `cd <WORK>` してから動かす（`node toolkits/…` は `<WORK>` の中から見た場所）。

1. 動かす: `node --version`
   - 期待: `v20` 以上（`v22.13` 以上が望ましい。Sky MCP 接続がそれを求める）。
   - 20 より古い時: 本人に「Node.js を https://nodejs.org から入れ直してください」と知らせて止める。
2. 動かす: `cd <WORK> && node toolkits/noah-letting-go/letting-go.mjs doctor`
   - 期待: 14 行の表が出る。Ollama にクラウドで動く AI（名前の終わりが `cloud` の物）がある時だけ、「クラウドの AI」の行が 1 つ増えて 15 行になる。Mac では「使わない」の行が 0 行になる（Linux では 2 行あった）。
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
2. 先に、空いている場所を確かめる。動かす: `df -g ~ | tail -1`
   - 4 列目（空き。GB）が 20 以上なら次へ。20 より少ない時: `ollama pull` を**しない。** 「記録」に空きの数を書いて止める。
   doctor の「選ばれるモデル」の行を見る。「この PC には gemma4:<名前>（約 N GB）が合います」と出ていたら、その名前で動かす: `ollama pull gemma4:<名前>`
   - 期待: 最後に `success` が出る。数 GB を落とすので、時間がかかる。
   - 失敗した時: 出た文を貼って止める。
3. 動かす: `curl -s http://127.0.0.1:11434/api/show -d '{"model":"gemma4:<名前>"}' | python3 -c 'import json,sys; print(json.load(sys.stdin).get("capabilities"))'`
   - 期待: `vision` が入っている（画像を読める）。`thinking` があってもよい（Agent は切って使う）。
   - **出た配列を「記録」に貼る。** `vision` が無い時は「落ちた行」に書く。
4. もう一度 `node toolkits/noah-letting-go/letting-go.mjs doctor` を動かし、**表を全部「記録」に貼る。**
   - 期待: 「Ollama」「入っているモデル」「選ばれるモデル」「AI への短い 1 問」が「できる」。「AI への短い 1 問」の秒数も貼る。
   - Agent は、Ollama の `/api/show` が 200 で答えたモデルだけを使う（277 K-1）。「AI への短い 1 問」が「選んだ AI（…）は、この PC の Ollama に入っていません」の時は (c)-2 の pull が済んでいない。「Ollama が、… について答えませんでした」の時は Ollama が止まっているか答えない。どちらも出た文を「落ちた行」に書く。

### (d) 評価の組で判定の AI を測る

1. 動かす: `node toolkits/noah-letting-go/letting-go.mjs bench`
   - 40 件を 1 件ずつ聞くので、数分〜数十分かかる。途中の 1 行ずつの出力（例: `circle-tennis: let-go（6.2 秒）`）は流れてよい。
   - 最後に出る数（モデル・手放すの誤り・迷うの割合・期待との一致・1 件の平均・判定・違った行）を、**全部「記録」に貼る。**
   - 合格の線（候補）: 手放すの誤り 0 件、迷う 35% 以下、一致 80% 以上。合格でなくても直さない。そのまま貼る。
2. メモリーが 16 GB 以上の Mac で、時間があれば、1 つ下の段でも測る: `node toolkits/noah-letting-go/letting-go.mjs bench --model gemma4:e4b`（入っていなければ `ollama pull gemma4:e4b` してから）。結果を貼る。
3. 決定モデル（d3）の測定は**今はしない。**

### (e) ~/Downloads を 50 件だけ、読むだけで見分ける

1. 動かす: `node toolkits/noah-letting-go/letting-go.mjs look ~/Downloads --max 50 --counts`
   - これは読むだけ。ファイルは 1 つも動かない。`move` は**動かさない。** `--counts` を外さない（外すと、本人のファイルの名前と理由が出る）。
   - 期待（数は例）:
     ```
     判定の番号: abcdefghijklmnopabcdefgh（50 件。モデル: ollama:gemma4:e4b）
       手放す: 12
       迷う: 9
       残す: 25
       守る: 3
       未判定: 1
     まとまり（中を見ない物）: 2
     雲の上だけにある物: 0
     かかった時間: 184.3 秒
     ```
   - **出た行を、全部そのまま「記録」に貼る**（名前は出ないので、全部貼ってよい）。
   - 「本人が手放さないと思う物の件数」は、ここでは聞かない。(f) の C で、本人が画面を見ながら答える。

### (f) 画面と起動を確かめる（本人と一緒に）

**C（画面でしてもらう事）は、本人が Mac の前にいる時だけ行う。** 本人に 1 回だけ「今、画面を一緒に確かめられますか」と聞く。答えが無い時は、「記録」の C を「本人待ち」と書き、D（片付け）と記録の PR へ進む。A か B の起動（6 行が出るところまで）は、本人がいなくても進めてよい。

まず、どの画面で確かめるかを決める。

1. 動かす: `curl -s https://avoado.si/toolkits/sky-mcp-connector.zip -o /tmp/pack-278.zip && unzip -l /tmp/pack-278.zip | grep -c 'noah-letting-go/start.mjs'`
   - `1` の時: 本番の avoado.si はもう版 1.1。**A**（本番の画面）で確かめる。
   - `0` の時（まだ公開されていない。PR の枝で確かめる時は、たいていこちら）: **B**（手元の画面）で確かめる。

**A. 本番の画面で確かめる**

1. 動かす: `open "<WORK>/toolkits/noah-letting-go/Noah 手放す物を見分ける.command"`
   - 期待: ターミナルが開き、`1/6` から `6/6` までの行が出て、ブラウザで `https://avoado.si/noah/tools/noah-letting-go` が開く。
   - 出た 6 行を「記録」に貼る。
2. 下の「C. 画面でしてもらう事」へ。

**B. 手元の画面で確かめる**（2026-12-13 に Claude が Linux で、この順のまま動かし、「このPCを接続」が通る所まで確かめた）

Sky MCP 接続は、手元の画面として `http://127.0.0.1:3000`・`http://localhost:3000`・`http://127.0.0.1:3001`・`http://localhost:3001` だけを許す（`toolkits/sky-mcp-connector/server.mjs` の `ORIGINS`。変える設定や環境変数は無い）。だから手元の画面は、必ず **3000 番** で起こす。

1. ターミナルの窓を 1 つ開き（窓 1）、手元のサイトの準備をする。動かす: `cd <WORK> && npm run predev`
   - 期待: エラーが無い。失敗した時: 出た文の最後の 30 行を貼って止める。
2. 窓 1 で、手元のデータベース（このフォルダの `.wrangler/` の中だけ。本番ではない）に表を作る。動かす: `npx wrangler d1 execute DB --local --config wrangler.local.jsonc --file drizzle/0021_sites_schema_convergence.sql`
   - 期待: 最後に `"success": true` を含む JSON が出る。2 回目以降も同じでよい（何度流しても同じ表になる文）。
   - これをしないと、「このPCを接続」で「PC接続の保存を確認できません。再接続してください。」と出る（手元のデータベースが空のため）。
   - `npx wrangler d1 migrations apply …` は使わない（空のデータベースには途中で `no such table: agent_delegations` で止まる。`drizzle/README.md` のとおり、空からの組み立て用ではない）。
   - 失敗した時: 出た文を貼って止める。
3. 窓 1 で、手元のサイトを 3000 番で起こす。動かす: `npx vinext dev --port 3000 --host 127.0.0.1`
   - 期待: しばらくして `Local:   http://localhost:3000/` が出る。この窓は開いたままにする。
   - `Sites local sign-in: …@sites.test` の行が出る。手元のサイトは、試しの人として自分でサインインする。**本物のアカウントでサインインしない。パスワードを入れない。**
4. もう 1 つ窓を開き（窓 2）、Agent を手元のサイト向けに起こす。動かす: `cd <WORK> && NOAH_ORIGIN=http://127.0.0.1:3000 node toolkits/noah-letting-go/start.mjs`
   - 期待: `1/6` から `6/6` までの行が出て、ブラウザで `http://127.0.0.1:3000/noah/tools/noah-letting-go` が開く（開かない時は、その URL を Safari か Chrome で開く）。最初の表示は、組み立てに 1〜3 分かかる事がある。
   - 出た 6 行を「記録」に貼る。
5. ページで「PCにつないで見分ける」を押し、出てきた「このPCを接続」を押す。
   - 期待: 一番上に「ファイルの中身は、この PC の外へ出ません。判定の AI: gemma4:…（この PC の中）」が出て、「1. 今のわたし」の見出しが出る。
   - 「PC接続の保存を確認できません」と出た時: 2 をやり直してから、ページを開き直す。
   - 「選んだ AI（…）は、この PC の Ollama に入っていません」や「Ollama が動いていないか、答えません」と出た時（277 K-1。Ollama の `/api/show` が 200 で答えないモデルには、ファイルを送らない）: (c) の 1〜2 をやり直してから、ページを開き直す。
   - ほかの文が出た時: 出た文を貼って止める。
6. 「C. 画面でしてもらう事」へ。

**C. 画面でしてもらう事**

本人に、ページで次を 1 回ずつしてもらい、できたか（はい・いいえ）だけを書く:

- 「この PC でできる事」を開くと、(c)-4 と同じ表が出る。
- 「判定の AI」の一覧に、名前の終わりが `cloud` の AI が出ない。
- `~/Downloads` だけを選んで「見分ける」→ 1 分以内に最初の結果が出て、件数が増えていく。「止める」で止まる。
- 結果の行に、PDF や写真の小さい絵が出る（Quick Look）。「Finder で見る」で、Finder がそのファイルを選んだ状態で開く。
- 手放すの中に、本人が「これは手放さない」と思う物が何件あったか。**件数だけ**を書く（名前は聞かない。書かない）。
- 迷うの行で「まだ決めない」を押すと、その行が「まだ決めない」の枠へ移る。**「残す」「手放す」と「移す」は押さない**（この票では動かさない）。
- 「部屋の物を写真で見る」→「カメラで撮る」で、選ぶ画面の右クリックの「iPhone から読み込む」→「写真を撮る」が出るか（連係カメラ）。出たら、身の回りの物を 1 枚撮り、「これは〜ですね」と問いが出るか。

**D. 片付け**

1. 窓 2（Agent）で Ctrl+C を押す。期待: 接続と Agent が止まる。Ollama は動いたまま（`curl -s http://127.0.0.1:11434/api/version` が答える）。
2. B で確かめた時は、窓 1（手元のサイト）でも Ctrl+C を押す。
3. worktree（`~/rock-letting-go-278`）は消さずに残す（次の確かめで使う。消すかは本人が決める）。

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
| Ollama のクラウドのモデルを使わない（`/api/tags` の 1 件にある `remote_host`・`remote_model` という欄の名前は、Ollama の Go の API の文書（`ListModelResponse`・`ShowResponse`）と docs.ollama.com/api/tags で確かめた。この Mac の実物では未確認）。確かめ方: `ollama list` に `cloud` で終わる名前がある時だけ、`curl -s http://127.0.0.1:11434/api/tags` のその 1 件に `remote_host` があるかを見て、画面の「判定の AI」の一覧にその名前が出ない事を見る。無ければ「該当なし」と書く。**確かめのためにクラウドのモデルを入れない** | `model.mjs` の `ollamaStatus`・`modelInfo` | (b)・(f) |
| 雲の上だけのファイル（iCloud・Google ドライブ）を開かない | `scan.mjs` の `isCloudOnly` | (e) で件数が出れば足りる |

## 3. 記録（ここへ日付と一緒に書き足す）

### 2026-12-14（JST）

- (a)-1: Mac 上で `origin` が `iceiceice999/rock` のフォルダを確認。
- (a)-2: `.merged` は `false`。対象は PR #329 の枝 `claude/noah-letting-go-20261213`。GitHub 上の対象 SHA は `cf56974199174ee436493957a9ec9da066d5eff3`。(a)-5 の作業フォルダでの SHA 確認は未実施。
- (a)-4-1: `~/rock-letting-go-278` は存在しなかった。
- **落ちた行 (a)-4-2:** `git fetch` が終了コード 128 で失敗し、`git worktree add` まで進まなかった。Mac のデータボリュームの空きは直後の確認で 287,804 KiB（約 281 MiB）。エラー中の一時ファイル名は伏せた。

  ```text
  fatal: Unable to create temporary file '[伏せ字]': No space left on device
  fatal: fetch-pack: invalid index-pack output
  ```

  手順前の票取得時にも `git fetch` が失敗した。票は GitHub API から読んだ。

  ```text
  fatal: write error: No space left on device
  fatal: fetch-pack: invalid index-pack output
  ```

- **未実施:** (a)-5〜(a)-7、(b)〜(e)、(f) の A/B・C。作業フォルダを作れなかったため (a)-4-2 で停止。(f) の D で止めるプロセスは起動していない。Ollama のモデル確認と本人に画面を確認してもらう段階には進んでいない。
- **本人待ち:** なし。
- **公開:** (g) は PR #329 が main に入っていないため未実施。
- 作業フォルダを作れなかったため、記録のコミットと枝の作成には GitHub API を使った。
