# 引き継ぎ書: main に無かった設計を足す（この 1 週間の更新と、動いている会話の照らし合わせ。2026-12-11 05:20）

書いた人: Claude Fable 5.2。読む人: このチャットの会話を一度も見ていない Opus。
ノエル（本人）の指示（2026-12-11 04:48）で、判断が要る所は Fable が今のうちに決めて、この文書に書きました。残りの作業（索引に足す・検査・push・PR・マージ）は、全部 Opus がやります。**迷ったら、6 章「判断が要りそうな所と、その答え」を見てください。そこに無い事で、戻せない操作に当たる時だけ、ノエルに聞いてください。**

最初に読む物: リポジトリの `AGENTS.md` と `CLAUDE.md`（作業の決まり）。次に、この文書。設計の中身は、次の 2 つです。

- [使っている画面の上で、不便をその場でAgentにする](../services/noah-agent-in-place.md)
- [探して無い時に、その場で作る](../services/noah-make-on-miss.md)

## 1. このチャットの目的と、ノエルが言った事・決めた事

**目的。** この 1 週間（2026-12-04〜12-11）の `iceiceice999/rock` の更新と、今動いている Claude の会話を見て、main の設計書に無い設計を見つけ、設計書に足す事です。実装は、このチャットの目的に入っていません。

**ノエルが言った事（2 つだけです）。**

| 時刻（2026-12-11） | ノエルの言葉 | Fable の読み |
| --- | --- | --- |
| 04:43 | 「この１週間でやったhttps://github.com/iceiceice999/rock の更新、また今動いてる会話の中で足りない設計あったら設計書に足して」 | 会話や実装にあるのに、main の設計書に無い設計を探して、設計書に足す。足すのは文書で、コードは作らない |
| 04:48 | 「Fable の頭脳が要る部分だけを、今のうちに終わらせてください」「頭脳が要らない作業は、もう Fable でしないでください」「残りの作業は、Opus が一人で迷わず最後までできるように、懇切丁寧な『引き継ぎ書』と『設計書』にしてください」 | 設計の判断と設計書は Fable が書く。索引・検査・push・PR・マージは Opus に渡す。理由は、Fable の利用枠を節約するため |

**ノエルが決めた事。** 設計の中身については、このチャットでは何も決めていません。だから、Fable が新しく書いた設計は「設計の案（決定ではない）」で、決めた所には「既定」と書いてあります。変えられるのはノエルです。

**ノエルの、いつもの決まり（このチャットにも当てはまります）。**

- コミットの author は `noellesugar99 <noellesugar99@users.noreply.github.com>` にします。committer は Claude のままでかまいません。
- 長い作業の途中で、進めてよいかを聞いて止まりません。戻せない操作だけ、実行の前に確かめます。
- わからない点は、遠慮せずに質問します。ただし、答えを待つ間も、答えが要らない所は先に進めます。
- 報告は、やさしい言葉で、「わかった事・やった事・次の事」の形にします。

## 2. ここまでにやった事（Fable）

**調べた物。**

| 調べた物 | 量 | 結果 |
| --- | --- | --- |
| main の履歴（12-04 00:00〜12-11 04:40、日本時間） | マージ 78、直接のコミット 155（全部で約 1,100 コミット） | 話題ごとに読んだ |
| `CHANGELOG.md` の 12-04〜12-11 の節 | 先頭から 290 行 | 書いてあるファイルは、全部 main にある（無いのは、作るたびに出る `out/noah-fusion-lab/orders.json` だけ。これは Git に入れない物） |
| `docs/structure/07-decisions-from-minutes.md` の今週の決定 | 145 行 | リンク先は、全部 main にある |
| Claude の会話（12-04〜12-11） | 約 60 本の題と要約。2 本は中身も読んだ | 3 章の表 |
| GitHub の開いている PR | 6 本（#267・#258・#257・#250・#158・#29） | 3 章と 4 章 |
| GitHub の枝（Codex と dependabot の枝を除く、約 80 本） | main に無い設計書と作業票を、枝ごとに出した | 3 章と 4 章 |
| 今週、ノエルが話した事の記録（Claude の記憶にある、12-04〜12-11 の約 60 項目） | 言葉ごとに、設計書にあるかを確かめた | ほとんどが設計書か下書き（`docs/noah/drafts/`）にあった。無かった物は、3 章の 2 つ |

**書いた物（枝 `claude/design-gaps-20261211`）。**

| ファイル | 中身 |
| --- | --- |
| `docs/services/noah-agent-in-place.md` | 12-08 に書いて main に入らなかった設計を、戻した。末尾に「2026-12-11 に足した事」（近い設計 4 つとの受け持ちの分け方）を足した |
| `codex/tasks/270-noah-in-place-chrome.md`・`codex/tasks/271-noah-in-place-iphone.md` | 12-08 の作業票 2 枚を、戻した。番号だけ 194→270、195→271 に変えた |
| `docs/services/noah-make-on-miss.md` | 新しい設計書。12-10 の SNS の設計にあって、12-11 の書き直しで消えた流れを、Noah の全部の入口の設計として書き直した |
| `docs/noah/handover-design-gaps-20261211.md` | この文書 |

コード・試験・本番・設定は、何も変えていません。

## 3. わかった事

### 3.1 main に無かった設計は 3 つ

| # | 設計 | なぜ main に無かったか | どうしたか |
| --- | --- | --- | --- |
| 1 | 使っている画面の上で、不便をその場で Agent にする（PC の Chrome の拡張のサイドパネルと、iPhone のコントロールセンターからの入口。作業票 2 枚つき） | 2026-12-08 の会話「ツールごとの可視化」で書いた。その日は GitHub へ push できず、patch ファイルをノエルに渡した所で止まっていた。その後、だれも取り込んでいない | 会話の記録から本文を取り出して、戻した（2 章の表の 1〜3 行目）。Opus の残りは、索引に足す事と、PR とマージ |
| 2 | 探して無い時に、その場で作る（「この Agent を作る」を押したら、もう使える） | 12-10 の `docs/services/noah-sns-extension.md` の 4 章にあった。12-11 03:53 のコミット `eb620475d` で設計書を全部書き直した時に、その章が消えた。本人の言葉「このエージェントを作るっていうボタンを押したらすでに使える状態で…」も、設計書から消えていた | 新しい設計書にした（2 章の表の 4 行目）。Opus の残りは、同じく索引・PR・マージ |
| 3 | 負の周期表と、過去で試す（`docs/noah/spec-177-pain-table-and-replay.md` と作業票 177、計算のコードと試験 8 本） | [PR #250](https://github.com/iceiceice999/rock/pull/250) が、12-10 05:34 から開いたままになっている。その時の main は、もともと試験が 33 件落ちていて、PR の `verify` も失敗の印になった。作った会話は、そこで終わっている | 設計は PR の中に全部あるので、Fable は書き直していない。Opus が、5 章の手順 6 で main に入れる |

### 3.2 設計書に、もう載っていた物（足さなくてよい物）

今週の主な話は、次の場所にありました。Opus が、もう一度確かめる必要はありません。

| 話 | ある場所 |
| --- | --- |
| 12-03〜12-05 の音声メモ（支援の形、会社で受けてから配る、サービス内の通貨） | `docs/noah/drafts/` の 3 本（`agent-lineage-support-share-20261203.md`・`company-receives-then-shares-20261204.md`・`money-three-vessels-20261205.md`） |
| エージェントエンジニアリングのルール、声の会話 | `docs/services/agent-engineering-rules.md` |
| キャラクター・系統・評価額・名義の売り買い | `docs/noah/agent-genome.md`・`docs/noah/agent-market.md` |
| みんなの計算 | `docs/noah/compute-pool-*.md` |
| アキラ決済 | `docs/noah/akira-payment-*.md` |
| Eve がどんな端末にもつながる | `docs/services/eve-any-device.md` |
| 負の読み取り | `docs/services/noah-need-signals.md`・`docs/noah/spec-176-need-resolution.md` |
| いいね係、SNS の拡張、リンクのページ、作業の 1 コマ | `docs/services/noah-x-likes.md`・`noah-sns-extension.md`・`noah-link-page.md`・`noah-work-panels.md` |
| 専門家の群れ、冷える道、モデルの棚、会社の役割 | `docs/eve-swarm-design.md`・`docs/eve-cooling-proposal-20261210.md`・`docs/noah/model-shelf-design-20261211.md`・`docs/noah/drafts/eve-model-shelf-and-company-role-20261211.md` |

### 3.3 今動いている会話の設計（それぞれの枝にある。このチャットでは触らない）

2026-12-11 05:10 の時点です。「推定」は、枝の名前から読んだ物で、確かめていません。

| 会話の題 | 枝・PR | 設計書と作業票 |
| --- | --- | --- |
| Noah の仕組み分析と改良 | [PR #258](https://github.com/iceiceice999/rock/pull/258)（`claude/noah-deep-bridge-20261211`。下書き） | `docs/services/noah-deep-bridge.md`・`noah-clip-menu.md`、`docs/noah/deep-bridge-mechanisms-20261211.md`、作業票 260〜262 |
| GitHubリポジトリ参考のWebサイト改善案 | `claude/noah-first-look-20261211`・`claude/noah-first-result-20261211`・`claude/noah-find-20261211` | `docs/noah/improvement-proposal-20261211.md`、仕様書 250〜252、作業票 250〜252 |
| noahのM&Aシステムの状況 | [PR #257](https://github.com/iceiceice999/rock/pull/257)（`claude/noah-agent-market-impl`）、`claude/agent-market-handover-20261211` | `docs/noah/title-control-design.md`、引き継ぎ書 |
| Eve agentengineering設計の進捗 | `claude/noah-sns-handover-20261211`、`claude/noah-sns-core-20261211`・`claude/noah-link-page-20261211`（推定） | `docs/noah/sns-and-link-page-handover-20261211.md`。**`docs/services/noah-sns-extension.md` の 6 行目あたりに 1 行足している** |
| Blackwall・Googleの仕組み整理 | [PR #267](https://github.com/iceiceice999/rock/pull/267)、`claude/model-shelf-handover-20261211`、`claude/eve-model-shelf-stage2-20261211`・`claude/eve-learning-gate-stage2-20261211`（推定） | 引き継ぎ書、作業票 247・248 |
| 設計書作成・実装・マージ | `claude/eve-shelf-wiring-20261211` | `docs/noah/model-shelf-wiring-20261211.md`、作業票 247 |
| GitHubリポジトリ整理とトークン最適化 | `claude/repo-tidy-finish-20261211` | `codex/tasks/09-repo-tidy-finish.md` |

Princeton の出願の会話も動いていますが、`AGENTS.md` §6 のとおり、このリポジトリの整理の対象の外です。触りません。

### 3.4 試してだめだった事と、その理由

- **12-08 の patch ファイル（`noah-in-place-194-195.patch`）は、取れませんでした。** ほかの会話がノエルに渡したファイルは、このチャットから読めないためです。代わりに、その会話の記録にある、ファイルを書いた操作と直した操作を、順に当てて本文を作りました。12-08 の最後の小さい直し（2 行）も入っています。
- **`gh pr list` は使えません。** この作業場所では、GitHub の GraphQL が 403 になります。`gh api repos/iceiceice999/rock/...`（REST）を使います。`gh pr create` も同じ理由で使えません。
- **12-10 21:03 の音声の「Canva や Pinterest ぐらいの完成度」の原文は、見つけられませんでした。** Claude の記憶には言いかえがありますが、会話の検索では原文に当たりませんでした。だから、設計書には「原文を確かめられていない」と書き、ノエルへの問いにしました（8 章の問い 3）。

### 3.5 設計ではないが、気づいた事（8 章の問いに入れました）

- `CLAUDE.md` §0 は「main へ直接 push しない（ブランチを切って PR にする）」、`AGENTS.md` §8 は「`git push origin HEAD:refs/heads/main` で反映する」と書いていて、食い違っています。12-08 と 12-11 に、2 つの会話がノエルに聞きましたが、答えはまだありません。
- 作業票の番号が、今週だけで 6 回ぶつかっています（147→156→157、150→170、157→171、190〜199→210〜219、193→196、194 が 2 つ）。会話がたくさん同時に動くためです。

## 4. 今の状態

| 物 | 状態 |
| --- | --- |
| リポジトリ | GitHub `iceiceice999/rock`。Fable の作業場所は `/home/claude/rock`（新しいチャットには無いので、手順 0 で clone し直す） |
| 枝 | `claude/design-gaps-20261211`。main の `84f49f8dc`（PR #266 のマージ、12-11 04:40）から切った |
| コミット | 2 つ。1 つ目は `5180f9037`（設計書 2 本と作業票 2 枚）。2 つ目は、この引き継ぎ書と、設計書の小さい追記（番号は `git log --oneline origin/main..` で見る） |
| push | 済み（枝だけ）。PR は、まだ無い |
| 索引（`CHANGELOG.md`・07・`docs/README.md`・`codex/tasks/00-index.md`・地図） | まだ足していない（手順 3） |
| 動いている作業 | 無い。このチャットは、Opus や Codex に何も頼んでいない |
| 待っている物 | 無い。ノエルへの問い（8 章）は、答えを待たずに進められる |

## 5. 残りの作業（番号の順に進める）

### 手順 0. 準備

同じチャットで続ける時は、`/home/claude/rock` がそのまま使えます。新しいチャットの時は、次を実行します。

```bash
# リポジトリをこのチャットにつなぐ（push できる形で）。道具は mcp__claude-code-remote__add_repo（owner: iceiceice999, repo: rock, access: push）。
find . -maxdepth 1 -name '*:*'        # 何も出ない事を確かめてから clone する
git clone --depth 1 https://github.com/iceiceice999/rock /home/claude/rock    # 5〜10 分かかる事がある。途中で止めない
cd /home/claude/rock
git fetch --depth=200 origin main
git fetch --depth=50 origin claude/design-gaps-20261211:refs/remotes/origin/claude/design-gaps-20261211
git checkout -B claude/design-gaps-20261211 origin/claude/design-gaps-20261211
```

- 終わったと確かめる方法: `git log --oneline -3` に「main に無かった設計を足す」のコミットが出る。`ls docs/services/noah-make-on-miss.md docs/services/noah-agent-in-place.md` が 2 つとも出る。

### 手順 1. 最新の main を取り込む

```bash
cd /home/claude/rock
git fetch --depth=200 origin main
git merge origin/main      # この枝のファイルは全部新しいファイルなので、ぶつからないはず
```

- 終わったと確かめる方法: `git status` が「working tree clean」。`git log --oneline -1 origin/main` の番号が、`git merge-base HEAD origin/main` の結果と同じ。

### 手順 2. 作業票の番号 270・271 が空いているか確かめる

```bash
ls codex/tasks | grep -E '^(270|271)-'          # この枝の 2 枚だけが出れば、main では空いている
for n in 258 257 267; do gh api "repos/iceiceice999/rock/pulls/$n/files?per_page=100" --jq '.[].filename' | grep -E 'codex/tasks/27[01]-' ; done   # 何も出なければ、開いている PR でも空いている
git ls-remote --heads origin | awk '{print $2}' | sed 's#refs/heads/##' | grep 20261211    # 今日の枝の一覧。名前に 270・271 を使っていそうな枝があれば、中を見る
```

- 終わったと確かめる方法: 270・271 を使っているのが、この枝だけ。
- ぶつかっていた時は、6 章の表の 1 行目のとおりにします。

### 手順 3. 索引に足す

貼る文は、9 章に全部書いてあります。文を作り直さず、そのまま貼ってください。

| # | ファイル | する事 | 読む所 |
| --- | --- | --- | --- |
| a | `docs/structure/07-decisions-from-minutes.md` | 見出しのすぐ下（先頭）に、9.1 の 2 行を足す | 先頭 5 行だけ読む（311KB あるので、全部読まない） |
| b | `CHANGELOG.md` | `## 2026-12-11` のすぐ下に、9.2 の 1 行を足す。先頭が `## 2026-12-11` でない日（日付が変わった時）は、その日の見出しを先頭に作って、その下に足す | 先頭 15 行だけ読む |
| c | `docs/README.md` | 9.3 の 2 行を足す。場所は、`rg -n 'services/noah-sns-extension.md|services/eve-small-tools.md' docs/README.md` で出た行のすぐ下 | 出た行の前後だけ |
| d | `codex/tasks/00-index.md` | 表の最後に、9.4 の 2 行を足す。場所は `rg -n '^\| 2[0-9][0-9] \|' codex/tasks/00-index.md \| tail -3` で見る | その行の前後だけ（87KB あるので、全部読まない） |
| e | `docs/services/noah-sns-extension.md` | 2 章の最後（`## 3. 全自動の守り` の見出しのすぐ上）に、9.5 の 1 段落を足す | `rg -n '^## 3\. 全自動の守り' docs/services/noah-sns-extension.md` で場所を出す |
| f | `data/repo-areas.json` | Noah の話題 `home`（ホームと入口）に、新しい 4 つのファイルが出るようにする。`words` に `miss` と `place` を、`also` に `探して無い時` と `使っている画面の上` を足す。その後 `npm run map:sync` | `rg -n '"id": "home"' -A 12 data/repo-areas.json`。仕組みの説明は `docs/structure/09-repo-layout.md` |

- 終わったと確かめる方法:
  - `rg -n 'noah-agent-in-place|noah-make-on-miss' docs/README.md CHANGELOG.md docs/structure/07-decisions-from-minutes.md codex/tasks/00-index.md docs/services/noah-sns-extension.md` で、5 つのファイルの全部に行が出る。
  - `node scripts/map.mjs where noah-make-on-miss` と `node scripts/map.mjs where in-place` の結果が、`noah other` ではなく `noah home` になる。
  - `node scripts/map.mjs noah other` の件数が、足す前より減っているだけで、関係の無いファイルが `home` へ動いていない（動いた時は、6 章の表の 4 行目）。

### 手順 4. 検査

文書だけの変更なので、手元では軽い検査だけを回します。全部の試験（`npm run verify`）は、GitHub の自動検査の結果で確かめます。

```bash
npm run -s map:check
for s in private:check project:check repository:check baseline:check design:check; do npm run -s $s > /tmp/chk-$s.log 2>&1; echo "$s exit=$?"; done
# リンク切れ（新しい 5 つのファイルと、足した行）
python3 - <<'EOF'
import re,os
for p in ['docs/services/noah-make-on-miss.md','docs/services/noah-agent-in-place.md','docs/noah/handover-design-gaps-20261211.md','codex/tasks/270-noah-in-place-chrome.md','codex/tasks/271-noah-in-place-iphone.md']:
    s=re.sub(r'```.*?```','',open(p,encoding='utf-8').read(),flags=re.S)   # 9 章の「貼る文」は、ほかのファイルに貼る物なので、確かめから外す
    bad=[m.group(1) for m in re.finditer(r'\]\(([^)#\s]+)(#[^)]*)?\)',s) if not m.group(1).startswith('http') and not os.path.exists(os.path.normpath(os.path.join(os.path.dirname(p),m.group(1))))]
    print(p,'リンク切れ:',bad)
EOF
```

- 終わったと確かめる方法: 全部の検査が `exit=0`。リンク切れが、全部 `[]`。
- `npm` の検査が「依存パッケージが無い」で動かない時は、`npm ci` を 1 回だけ試します。それでも動かない時は、動かせなかった検査の名前を PR 本文に書いて、GitHub の自動検査に任せます（動かせなかった検査を「通った」と書かない）。

### 手順 5. commit・push・PR・マージ

```bash
git add -A
git commit --author="noellesugar99 <noellesugar99@users.noreply.github.com>" -m "main に無かった設計 2 つの索引を足す（CHANGELOG・07・docs/README・00-index・SNS の設計・地図）"
git fetch --depth=200 origin main && git merge origin/main     # push の直前に、もう一度取り込む（ほかの会話が数分おきに main を進めるため）
git -c push.negotiate=true push -u origin claude/design-gaps-20261211
gh api repos/iceiceice999/rock/pulls -f title='main に無かった設計を足す: 使っている画面の上で・探して無い時にその場で作る' -f head='claude/design-gaps-20261211' -f base='main' -F body=@/tmp/pr-body.md
```

- コミットの文の最後と、PR 本文の最後には、その時のチャットが決めている署名の行（`Co-Authored-By:` など）を付けます。
- PR 本文（`/tmp/pr-body.md`）に書く事: 何をしたか（3.1 の表）、変えたファイルの一覧、コードと本番は変えていない事、回した検査と結果、回せなかった検査、ノエルへの問い（8 章）、この引き継ぎ書へのリンク。
- 自動検査を待ちます。見方: `gh api repos/iceiceice999/rock/commits/<枝の先頭の番号>/check-runs --jq '.check_runs[] | "\(.name) \(.status) \(.conclusion)"'`。
- 全部が `success` になったら、マージします: `gh api -X PUT repos/iceiceice999/rock/pulls/<PR の番号>/merge -f merge_method=merge -f sha=<枝の先頭の番号>`。
- 終わったと確かめる方法: `gh api repos/iceiceice999/rock/pulls/<PR の番号> --jq .merged` が `true`。`git fetch origin main` の後、`git show origin/main:docs/services/noah-make-on-miss.md | head -1` が題を出す。
- 検査が落ちた時は、6 章の表の 5 行目。

### 手順 6. PR #250（負の周期表と、過去で試す）を main に入れる

この PR は、別の会話が 12-10 に作った物です。設計書と、通信も保存もしない計算だけで、画面にも本番にもつながっていません。main の同じファイルは、PR を作った後に変わっていません（12-11 05:00 に確かめました）。

```bash
git fetch --depth=200 origin main
git fetch --depth=60 origin claude/eve-pain-table-replay-20261210:refs/remotes/origin/claude/eve-pain-table-replay-20261210
git checkout -B claude/eve-pain-table-replay-20261210 origin/claude/eve-pain-table-replay-20261210
git merge origin/main        # CHANGELOG・07・00-index は、両側の行が自動で残る
ls codex/tasks | grep -E '^177-'      # 177 が、この PR の 1 枚だけである事
node --experimental-strip-types --test tests/eve-need-replay.test.mjs tests/noah-need-*.test.mjs tests/eve-need-birth.test.mjs     # PR 本文では 55 本が全部通っている
git -c push.negotiate=true push origin claude/eve-pain-table-replay-20261210
```

- 「merge が、共通の元が無いと言う」時は、`git fetch --depth=400 origin claude/eve-pain-table-replay-20261210` で深く取り直します。
- 取り込みの後、`CHANGELOG.md` の先頭の並びを目で確かめます（`## 2026-12-10` の下に、この PR の行がある事）。`docs/products/eve.md`・`docs/products/noah.md` がぶつかった時は、両側の行を残します。
- push の後、自動検査を待ちます。全部が `success` になったら、手順 5 と同じ命令でマージします。
- 終わったと確かめる方法: `gh api repos/iceiceice999/rock/pulls/250 --jq .merged` が `true`。`git show origin/main:docs/noah/spec-177-pain-table-and-replay.md | head -1` が題を出す。
- マージした後、`docs/services/noah-make-on-miss.md` の 5 章の「まだ main に無い」という 1 文を、「2026-12-11 に main に入った」に直します（小さい PR にするか、手順 7 と一緒にします）。
- 試験が落ちた時・検査が落ちた時は、6 章の表の 6 行目。

### 手順 7. ほかの会話の物が main に入った後の、小さい直し（急がない）

次の 3 つが main に入った後に、設計書の中の「まだ main に無い」と、PR へのリンクを、ファイルへのリンクに直します。入っていない間は、何もしません。

| 入った物 | 直す所 |
| --- | --- |
| PR #258（奥の入口） | `docs/services/noah-agent-in-place.md` の「2026-12-11 に足した事」の表の 1 行目と、その下の段落。PR へのリンクを、`noah-deep-bridge.md` と `../noah/deep-bridge-mechanisms-20261211.md` へのリンクに替える |
| 枝 `claude/noah-find-20261211`（仕様書 250・252） | `docs/services/noah-make-on-miss.md` の 4 章の表の 1 行目。「main にはまだ無い」を消し、仕様書へのリンクを足す |
| 作業票 231・234 の実装 | `docs/services/noah-make-on-miss.md` の 4 章の「まだ無い」を消す |

- 確かめ方: `git show origin/main:docs/services/noah-deep-bridge.md | head -1` などで、入ったかどうかを見ます。

### 手順 8. 最後の報告

ノエルに、「わかった事・やった事・次の事」の形で、短く報告します。入れる物: マージした PR の番号、PR #250 の結果、8 章の問い（答えがまだの物）。証拠のない「完了」は書きません。

## 6. 判断が要りそうな所と、その答え

| # | こうなった場合 | こうする |
| --- | --- | --- |
| 1 | 番号 270 か 271 が、main か開いている PR で使われていた | 空いている一番小さい 2 つの続き番号（280 より上から探す）に付け替える。直す所は 5 つ: 作業票のファイル名、作業票の 1 行目と本文の番号、`docs/services/noah-agent-in-place.md` の末尾の行とつなぎの表、`docs/services/noah-make-on-miss.md` の 8 章のリンク、9 章の貼る文。`rg -n '27[01]' docs/services/noah-agent-in-place.md docs/services/noah-make-on-miss.md codex/tasks/27*` で残りを確かめる |
| 2 | main の取り込みで、`CHANGELOG.md`・07・`codex/tasks/00-index.md` がぶつかった | この 3 つは `.gitattributes` の `merge=union` で、両側の行が自動で残る。ぶつかった印（`<<<<<<<`）が出たら、両側の行を全部残して印だけ消す。片側で丸ごと解決しない |
| 3 | `docs/services/noah-sns-extension.md` がぶつかった（SNS の会話が、同じファイルに行を足している） | 相手の行を全部残す。こちらの 1 段落（9.5）は、2 章の最後に置く。相手が 2 章を書き直していて、置く場所が無くなっていた時は、設計書の一番最後に「関連」という見出しを作って、そこに置く |
| 4 | 地図に `miss` や `place` を足したら、関係の無いファイルが `home` へ動いた | その語を消す。新しい 4 つのファイルは `noah other` のままにして、`also`（呼び名）だけ足す。`npm run map:check` が通れば、それでよい |
| 5 | この枝の PR で、自動検査が落ちた | 落ちた検査の記録を読む。(a) 文書の索引やリンクの検査なら、指された行を直して push し直す。(b) 試験（`verify`）が落ちた時は、同じ時刻の main でも同じ試験が落ちているかを見る。main でも落ちている物だけなら、PR 本文にそう書いてマージする。この枝で新しく落ちた試験がある時は、原因を直す（文書だけの枝なので、普通は無い）。試験を消したり書き換えたりしない |
| 6 | PR #250 で、main を取り込んだ後に、試験か自動検査が落ちた | PR #250 の試験（55 本）が落ちた時は、マージしない。落ちた試験の名前と記録を、PR #250 にコメントで残し、ノエルへの報告に書く。main でも落ちている別の試験だけなら、PR 本文にそう書き足してマージする |
| 7 | PR #250 の作業票の番号 177 が、main でほかの物に使われていた | 空いている番号に付け替える（直す所: 作業票のファイル名と 1 行目、`docs/noah/spec-177-…` の中の作業票へのリンク、`codex/tasks/00-index.md` の行、`CHANGELOG.md` の行）。仕様書のファイル名（spec-177）も、同じ番号に合わせる |
| 8 | ほかの会話が、同じ設計（`noah-agent-in-place.md` か、同じ中身の別の名前の設計書）を、先に main へ入れていた | 二重に入れない。先に入った方を正にして、こちらにしか無い所（つなぎの表、4 つの答え、「すぐ使える」の条件）だけを、先に入った設計書へ足す |
| 9 | ノエルが、8 章の問いに答えた | 答えを `docs/structure/07-decisions-from-minutes.md` の先頭に 1 行で足し、設計書の「既定」の表と「本人に聞く事」を直す。問い 1 で「押す前にクラウドの Eve へ送ってよい」と答えた時は、`docs/services/noah-make-on-miss.md` の 6 章の 1 つ目と 1 章の合格条件（押す前に外へ送った数 0）を直し、`docs/services/noah-wish.md` の合格条件「押すまで、言葉を外へ送らない」と食い違う事を、同じ PR に書く（願いの入口の決まりを変えるのは、ノエルの言葉があった時だけ） |
| 10 | ノエルが「実装も」と言った | `docs/services/noah-make-on-miss.md` の 8 章の順で、作業票を 1 枚ずつ書く。最初の 1 枚は、式（`lib/noah-make-on-miss.ts`）と試験だけにする（通信しない・入口を変えない・本番の D1 に何も足さない）。型は `codex/tasks/231-noah-sns-first-step.md` にならう（作る物の表、決まっている事、触ってよい所・触らない所、試験、止まる条件、終わりの確かめ方）。使っている画面の上での方は、作業票 270（PC の Chrome）が先 |
| 11 | 設計書の数字（3 秒、月 800 円 など）を変えたくなった | 変えない。数字は候補で、変えるのはノエルである（`AGENTS.md` §3） |
| 12 | 12-08 の本文（`noah-agent-in-place.md` の「2026-12-11 に足した事」より上、作業票 270・271 の本文）に、今の main と合わない所を見つけた | 本文は直さず、「2026-12-11 に足した事」の表の下に、合わない所と今の正しい名前を 1 行で足す。作業票の注に「今の main に合わせる」と書いてあるので、実装する人はそれに従う |
| 13 | リポジトリの検査が、この引き継ぎ書の 9 章の中のリンク（ほかのファイルに貼るための文）を「リンク切れ」と言った | 9 章の文は、貼り終わったら要らない。9.1〜9.5 の中身を消して、「2026-12-11 に貼り終わった」の 1 行に替える |

## 7. やってはいけない事と落とし穴

- **本番に触らない。** avoado.si への公開、本番の D1（データベース）への適用、本物のお金の移動、Stripe の本番の鍵、外の会社への申込や問い合わせは、このチャットの作業に入っていません。どれもしません。
- **戻せない操作をしない。** force push、公開済みの Git の履歴の書き換え、ファイルの削除や丸ごとの上書きは、しません。`archive/` と `docs/evidence/` の中は、読むだけです。
- **ほかの会話の枝に push しない。ほかの会話の PR をマージしない。** 3.3 の表の枝と PR は、それぞれの会話の持ち物です。例外は PR #250 だけです（作った会話が終わっていて、だれも持っていないため）。
- **main へ直接 push しない。** 枝 → PR → 自動検査 → マージの順にします（8 章の問い 9 に、ノエルの答えが出るまでの既定）。
- **全体を検索しない。** `grep -R`・`git grep`・`find`・`ls lib` で全体をなめません。`node scripts/map.mjs` が出した所だけ開きます。`CHANGELOG.md`・07・`00-index.md` は大きいので、足す所だけ読みます。
- **浅い clone で `--unshallow` をしない。** 深さを付けた fetch（`--depth=200` など）を使います。
- **ほかの会話が、数分おきに main を進めています。** push の直前に、必ずもう一度 main を取り込みます。取り込みで自分の作業が消えそうな時は、片側で解決せず、両側を残します。
- **作業票の番号は、ぶつかりやすいです。** 新しい番号を使う前に、main と、開いている PR と、今日の枝を見ます（手順 2）。
- **証拠のない「完了」を書かない。** 回していない検査を「通った」と書きません。
- **設計の案を、決定のように書かない。** 2 つの設計書の「既定」は、Claude が決めた物です。ノエルの決定として 07 に書きません（9.1 の文は、そのように書き分けてあります）。

## 8. ノエルに聞く質問の一覧

答えを待たずに、手順は全部進められます。括弧の中は、答えが無い間の既定です。

探して無い時に、その場で作る（`docs/services/noah-make-on-miss.md` 7 章）:

1. 「そのまま Eve へ転送」は、端末の中の Eve の式へ渡す読みでよいですか。クラウドの Eve へ送るのは、本人が押した後にします（はい）。
2. 最初に「無い」に当たった人への返しは、どれにしますか。(a) 自分で掲載した時に作者になるだけ、(b) 言い出した人の印を系統に残す、(c) 計算枠で返す（a）。
3. 12-10 21:03 の音声で、「UI はインスタそのものではなく、Canva や Pinterest ぐらいの完成度の別サービスにしたい」と話しましたか。原文を確かめられていません（合っていれば、画面の受入に、手本との見比べを入れます）。
4. mii の声で「作る」を押す形は、どうしますか（未定。声の中身は、押した事の代わりに使わない決まりです）。

使っている画面の上で（`docs/services/noah-agent-in-place.md` の「本人に聞く事」。12-08 から答えがまだの物）:

5. 声と画面は、押している間だけでよいですか（はい）。
6. 最初に出す端末は、PC の Chrome、次に iPhone でよいですか（はい）。
7. iPhone の画面共有を入れますか（入れない）。

このチャットの進め方:

8. PR #250（負の周期表と、過去で試す）を、検査が全部通ったら main に入れます。止めたい時は、言ってください（入れる）。
9. push の決まりは、どちらを正にしますか。`CLAUDE.md` §0 は「枝を切って PR」、`AGENTS.md` §8 は「main へ直接」です（Claude は、枝 → PR → マージ）。
10. 「探して無い時に、その場で作る」の実装も、進めますか（進めない。設計書までが、このチャットの頼まれた範囲のため）。

## 9. 付録: 索引に貼る文（そのまま貼る）

### 9.1 `docs/structure/07-decisions-from-minutes.md` の先頭に足す 2 行

```markdown
- 2026-12-11 本人依頼（04:43）。「この１週間でやった…rock の更新、また今動いてる会話の中で足りない設計あったら設計書に足して」。Claude が、今週の main の履歴・CHANGELOG・決定の行・約 60 本の会話・開いている PR と枝を照らし、main に無い設計を 3 つ見つけた。(1) 2026-12-08 の「使っている画面の上で、不便をその場で Agent にする」は、その日に push できず main に入っていなかったので、戻した（[設計](../services/noah-agent-in-place.md)、作業票 270・271。番号は 194・195 から付け替えた）。(2) 2026-12-10 の SNS の設計の 4 章にあった「検索しても無い → Eve に送る → 作る」は、12-11 の書き直しで消えていたので、全部の入口の設計として書き直した（[探して無い時に、その場で作る](../services/noah-make-on-miss.md)）。**設計の案で、決定ではない。** 既定（Claude）: 答えは 4 つ（すぐ使える・1 回つなげば使える・作るのに少し待つ・できない）。「すぐ使える」は、先に確かめてある型で組める時だけ。押す前に、本人の言葉を外へ送らない。SNS のルールは「作る」で下書きまで、「動かす」で動き始める。(3) 負の周期表（PR #250）は、開いたままだったので、main へ入れる手順にした。本人に聞く事は 10 個（[引き継ぎ書](../noah/handover-design-gaps-20261211.md) 8 章）。コード・本番は変えていない。

- 2026-12-08 本人指示（音声メモと会話。音声メモの話者は未確認。2026-12-11 に記録した）。Noah を、すでに使っている SNS やソフトの上に乗せ、「使いにくい」と思った所で、すぐ Agent にする。動いている事は、関係図ではなく、実際に使っている様子で見せる。「それぞれのツールに入ったとわかるように可視化させて」「できるようにして」。既定案（Claude、本人の確認待ち）: 声と画面は押している間だけ。最初は PC の Chrome、次に iPhone。iPhone は他のアプリの画面を読めないので、Controlセンターから押して話し、Live Activity で見せ、共有メニューでリンクを受ける。画面共有（ReplayKit）は入れない。正本は [services/noah-agent-in-place.md](../services/noah-agent-in-place.md)、task 270・271。
```

### 9.2 `CHANGELOG.md` の `## 2026-12-11` のすぐ下に足す 1 行

```markdown
- main に無かった設計を 2 つ足した（本人の依頼 04:43「足りない設計あったら設計書に足して」）。(1) `docs/services/noah-agent-in-place.md`: 2026-12-08 に書いて push できなかった「使っている画面の上で、不便をその場で Agent にする」を戻した（PC の Chrome のサイドパネルと iPhone の入口。作業票 270・271。番号は 194・195 から付け替えた）。12-10〜12-11 の設計（拡張の「これ不便」・探して無い時に作る・作業の 1 コマ・SNS の拡張）との受け持ちの分け方を、末尾に足した。(2) `docs/services/noah-make-on-miss.md`: 12-10 の SNS の設計にあり、12-11 の書き直しで消えた「検索しても無い → Eve → 作る」を、全部の入口の設計として書き直した（設計の案。答えは 4 つ。「すぐ使える」と出してよい条件 5 つ）。調べた事と残りの手順は `docs/noah/handover-design-gaps-20261211.md`。**実装は無い。コード・試験・本番は変えていない。** PR 番号は PR 本文。
```

### 9.3 `docs/README.md` に足す 2 行（行の頭の字下げは、すぐ上の行に合わせる）

```markdown
- [使っている画面の上で、不便をその場でAgentにする](services/noah-agent-in-place.md)（本人指示 12-08。12-11 に main へ入れた。PC の Chrome と iPhone でできる事の表、入った道具の見せ方、守る事、本人に聞く事、近い設計との受け持ちの分け方。task 270・271）。
- [探して無い時に、その場で作る](services/noah-make-on-miss.md)（本人依頼 12-10 21:03。設計の案で、実装は無い。答えは 4 つ、「すぐ使える」と出してよい条件、入口ごとの形、先に埋めておく仕組み、本人に聞く事 4 つ）。
```

### 9.4 `codex/tasks/00-index.md` の表の最後に足す 2 行

```markdown
| 270 | [270-noah-in-place-chrome.md](270-noah-in-place-chrome.md) | Noah を、使っているサイトの上に出す Chrome 拡張（押して話す・サイドパネルで入った道具を見せる・押した時だけそのタブを読む。12-08 に書いた物。番号は 194 から付け替えた） | 未着手 |
| 271 | [271-noah-in-place-iphone.md](271-noah-in-place-iphone.md) | Noah を、iPhone の上から呼ぶ（Controlセンターから押して話す・Live Activity で見せる・共有メニューでリンクを受ける。12-08 に書いた物。番号は 195 から付け替えた） | 未着手 |
```

表の行の間に空行を入れる書き方かどうかは、すぐ上の 3 行に合わせます。

### 9.5 `docs/services/noah-sns-extension.md` の 2 章の最後に足す 1 段落

```markdown
型に無い願いの扱い（本人の言葉「このエージェントを作るっていうボタンを押したらすでに使える状態でできているようなシームレスな感じにしたい」、2026-12-10）は、[探して無い時に、その場で作る](noah-make-on-miss.md) に書いた。12-10 の版の 4 章「検索しても無い → Eve に送る → 作る」を、Noah の全部の入口の設計に広げた物である。
```
