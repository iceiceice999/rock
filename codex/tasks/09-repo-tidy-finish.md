# 09 続き — リポジトリ整理の仕上げ（Opus への引き継ぎ書と設計書）

> 書いた日時: 2026-12-11 05:00 ごろ（日本時間）。書いた人: Claude（Fable 5.2）。読む人: Opus。
> **読む人は、元のチャットの会話を一度も見ていない前提で書いてある。** この 1 枚と `AGENTS.md`・`CLAUDE.md` を読めば、最後まで進められる。
> 判断はこの文書の中で済ませてある。迷ったら 7 章「判断が要りそうな所の答え」を見る。そこに無い事で、戻せない事・本番に出る事は、進めずに 9 章の質問に足す。

## 0. 最初に読む所（まとめ）

- **リポジトリ**: GitHub `iceiceice999/rock`。持ち主はノエル（本人）。約 8,400 ファイル。
- **元の依頼**: Claude と Codex が、毎回リポジトリ全体を検索してトークンを大量に使うのをやめたい。目次を見て、部分へ飛び、細部を直す形にしたい。
- **もう終わった事**: 目次の仕組み（`node scripts/map.mjs`。`AGENTS.md` §1 が「地図」と呼ぶ物）を作り、PR 4 本（#256・#259・#261・#266）を main に入れた。main の自動検査（`npm run verify`）は成功している。
- **残っている事**: 小さい作業が 3 つと、最後の報告（6 章）。作業 1 は文書の仕上げ。作業 2 は Noah の Agent の詳細の画面で、同じ説明の文が 2 回出るのを 1 回にする。作業 3 は、ある条件の時だけ行う。
- **今の枝**: `claude/repo-tidy-finish-20261211`（この文書が入っている。PR はまだ無い）。
- **main に入れてよいか**: 6 章の最初の「main に入れる時の決まり」を必ず読む。

## 1. このチャットの目的と、ノエルが言った事・決めた事

ノエルの言葉は、そのまま写してある（時刻は 2026-12-11 の日本時間）。

1. **02:36（元の依頼）**: 「https://github.com/iceiceice999/rock のリポジトリ整理をしてほしい claudeとcodexでそれを読み込ませて作業してるけどエージェントだけをいじったり、サービスの仕組みを考えたり、部分ごとに編集する時に全体サーチをかけて膨大にトークンを毎回燃やすの勿体無いからトークンを無駄にしないような仕組みにして、最初に目次みたいなの観てそこから部分に飛んでそのさらに細部を編集するみたいな形にしたりすればいいのかな？あなたの自由に考えて書き換えちゃって」
   - 理由: 部分だけを直す時にも全体を検索していて、トークンがもったいない。
2. **03:34**: 「うん全部実装push mergeして　他にやったほうがいいことあったら全部自由に懇切丁寧に完璧にやって」
   - これで、PR を main に入れる事と、ほかの良い手直しも行う事が、このチャットの作業として頼まれた。
3. **04:44**: 「全部任せるから最後までやって 実行はopusで」
   - Claude が聞いた 4 つの質問（push の決まり、Noah の詳細で同じ文が 2 回出る事、「正本5ファイル」の意味、task 08 をやるか）への返事。判断を Claude に任せた。実行は Opus にさせる、という指示でもある。
4. **04:48**: 「Fable の頭脳が要る部分だけを、今のうちに終わらせてください。…頭脳が要らない作業は、もう Fable でしないでください。…残りの作業は、Opus が一人で迷わず最後までできるように、懇切丁寧な『引き継ぎ書』と『設計書』にしてください。」
   - 理由: Fable の利用枠を節約したい。だから、この文書がある。

ノエルの、いつもの決まり（この作業にも当てはまる）:

- コミットの作者（author）は `noellesugar99 <noellesugar99@users.noreply.github.com>`。コミットした人（committer）は Claude のままでよい。
- 返事は、やさしい日本語で、省略しない完全な文で書く。作業中に自分で作った言葉や略語は使わない。最後に「わかった事・やった事・次の事」を短く書く。
- 長い作業は、止まらずに最後まで進める。あいまいな点は、遠慮せずに聞く（質問は何個でもよい）。
- 試験を消さない。試験に合わせた実装にしない。
- 例外（2026-12-05）: 「ほかの会話の main の変更で main だけで落ちる試験が出たら、Claude がその変更の意図に合わせて試験の期待を直してよい。何をなぜ直したかを PR 本文に書く。試験を消す時だけ聞く」
- 一時ファイルは、最後に片付ける。

## 2. ここまでにやった事と、わかった事

### 2.1 わかった事（トークンが大量に使われていた原因）

1. 1 行が巨大なデータのファイルが、検索に当たっていた。例: `data/noah-research-index.json` は 1 行で 11MB。`rg "shelf"` の出力が 24.4MB あった。
2. 目次が粗かった。Noah だけで 2,000 ファイルを超えるのに、案内は「`lib/noah-*`」までだった。
3. 大きい文書を丸ごと読んでいた（決定の記録 311KB、CHANGELOG 292KB、`codex/tasks/00-index.md` 87KB）。
4. 担当 Agent の定義 93 本が「正本5ファイルを読む」と指示していた（合計で約 1.7MB を読ませる古い一覧だった）。

### 2.2 作った物（「地図」）

- 道具: `scripts/map.mjs`（追加の部品が要らない Node の道具）。定義: `data/repo-areas.json`（手で直すのはこの 1 つだけ）。
- 使い方: `node scripts/map.mjs`（役割の一覧）、`node scripts/map.mjs <役割>`、`node scripts/map.mjs <役割> <話題>`、`node scripts/map.mjs outline <ファイル>`（大きいファイルの見出しと行の範囲）、`node scripts/map.mjs where <語>`（どこにあるかを探す）。
- 守り: `node scripts/map.mjs check`（`npm run verify` に入っている）。定義と実物がずれると失敗する。`node scripts/map.mjs sync` は、`AGENTS.md` の役割の表、`docs/structure/09-repo-layout.md` の表、`.ignore` を定義から作り直す。
- 仕組みの説明は `docs/structure/09-repo-layout.md`。読み方の決まりは `AGENTS.md` §1。**この作業でも、探す時は地図を使い、リポジトリ全体を検索しない。**

### 2.3 main に入れた PR（4 本）

| PR | 内容 | main のコミット |
| --- | --- | --- |
| #256 | 地図の道具と定義を作った。`AGENTS.md` §1、`CLAUDE.md` §6、`docs/structure/09-repo-layout.md` を地図の読み方に書き替えた。`.ignore` を定義から作る形にした。 | `f74af942` |
| #259 | 担当 Agent の定義 93 本（`.cursor/agents/*.md` 42、`.codex/agents/*.toml` 51）の「読む物」を、地図の読み方に替えた（task 09）。`.gitattributes` に `merge=union` を足した（`CHANGELOG.md`・`docs/structure/07-decisions-from-minutes.md`・`codex/tasks/00-index.md`）。 | `0326dd2c` |
| #261 | main で 2026-12-06 から落ちていた試験 33 件を直した。試験 11 ファイルの期待を、画面の変更の意図に合わせた。製品のコードは変えていない。試験は消していない。 | `a37e1ce3` |
| #266 | 新しく入ったファイル 8 つが正しい話題に出るように、定義に語を足した。`AGENTS.md` §8 に `merge=union` の説明を 1 文足した。 | `84f49f8d` |

測った結果（今の main）: 「shelf」の全体検索の出力は 24.4MB → 0.24MB。「Eve」は 63.6MB → 1.5MB。「wallet」は 33.6MB → 1.0MB。最初に見る目次は 2.0KB。

### 2.4 やらないと決めた事（理由つき）

- `lib/`・`components/`・`tests/` のファイルを、フォルダへ実際に動かす事。import と、パスを固定している検査と、開いている PR・並行の枝（約 214 本）を壊す。地図で同じ節約ができる。
- `CHANGELOG.md`・決定の記録・`00-index.md` を分割する事。書く所だけ読む決まり（`AGENTS.md` §1）で足りる。
- Claude Code の許可の設定を、Claude が自分で広げる事。

## 3. 試してだめだった事と、その理由（落とし穴）

1. **rebase の後ろに、コミットと push を `;` でつなげた。** rebase が衝突で止まったのに、後ろのコマンドが動いて、衝突の印が入ったコミットができた（push はされなかった。`git rebase --abort` で戻した）。→ **main を取り込む時は rebase を使わず `git merge origin/main` を使う。1 つのコマンドが成功したのを見てから、次を実行する。**
2. **GitHub の画面の「衝突あり」は、`merge=union` を見ない。** 手元の `git merge origin/main` では、`CHANGELOG.md`・`docs/structure/07-decisions-from-minutes.md`・`codex/tasks/00-index.md` は自動で両側が残る。GitHub の上では衝突に見えるので、手元で main を取り込んで push する。
3. **PR に衝突がある間は、GitHub は自動検査を始めない。** 先に衝突を無くす。
4. **`gh pr …`（GraphQL）は、この作業場では使えなかった。** REST を使う（6 章の「よく使うコマンド」）。
5. **手元の clone が浅い（shallow）時、新しい枝の追跡の設定が無い**と、「push していないコミットがある」と作業場の検査が言う。枝を作ったら `git config --add remote.origin.fetch "+refs/heads/<枝>:refs/remotes/origin/<枝>"` を実行してから `git fetch origin`。マージの後、GitHub は枝を自動で消すので、その設定も `git config --unset remote.origin.fetch "refs/heads/<枝>:"` で消す（消さないと、次の `git fetch` が失敗する）。
6. **`data/repo-areas.json` は、ほかのチャットも直す。** 衝突したら、main の側を土台にして（`git checkout --theirs data/repo-areas.json`。merge の時の theirs は main）、こちらの差分だけを足し直す。その後 `node scripts/map.mjs sync` と `node scripts/map.mjs check`。
7. **手元だけで落ちる検査がある。** `npm run fashion:package:check` は、手元では「ZIP が source と一致しません」で落ちる（圧縮の道具の版の違い。中身は同じ）。GitHub の自動検査では通る。リポジトリの問題ではない。
8. **`npm ci` の前は、一部の検査が動かない**（部品が無いため）。製品のコードを触る作業 2 の前に `npm ci` を実行する。
9. **`npm run format`（oxfmt）を実行しない。** リポジトリ全体を書き替えてしまう。新しいファイルは、隣のファイルの書き方に手で合わせる。
10. **ブラウザの試験 1 本が、まれに時間切れで落ちる。** `tests/eve-smith-mii-browser.test.mjs`。1 回落ちて、やり直すと通った。扱い方は作業 3。
11. **安全の仕組みが止めた事が 2 つある。回り道をしない。**
    - ノエルが「push mergeして」と言う前に、PR を main に入れようとした時。
    - 「Claude が自分で PR を main に入れてよい」という決まりを `CLAUDE.md` に書こうとした時。**この種の決まりを `CLAUDE.md`・`AGENTS.md` に書かない。**
12. **待つ時に、前面の `sleep` は使えない作業場がある。** その時は、検査の結果を見に行く繰り返しを、裏で動かす（6 章の「よく使うコマンド」）。

## 4. 今の状態（2026-12-11 05:00 ごろ）

- **main**: `84f49f8d`（PR #266 を入れた所）。`a37e1ce3` の自動検査は全部成功した（`verify`、SPIDER の検査、CodeQL）。`84f49f8d` は、検査が全部成功した PR #266 の先頭（`142cb50e`）と中身（tree）が同じ。`84f49f8d` 自身の検査の結果は、まだ見ていない。
- **main は、20〜30 分ごとに進む。** 同じリポジトリで、ほかのチャットが 10 個ほど同時に作業している。**今日は、ほかのチャットも引き継ぎ書と作業票を書いている。**
- **このチャットの開いている PR**: 無い。
- **このチャットの枝**: `claude/repo-tidy-finish-20261211` だけ。入っているのは、この文書、`codex/tasks/00-index.md` の 1 行、`docs/structure/07-decisions-from-minutes.md` の 1 行。
- **動いている作業・待っている物**: 無い。
- **作業場**: 元のチャットの作業場では、clone は `/home/claude/rock` にあり、`npm ci` は済んでいる。新しいチャットで続ける時は、`iceiceice999/rock` を clone して、作業 2 の前に `npm ci` を実行する。
- **一時ファイル**: 無い（全部消した）。

## 5. Fable が決めた事（判断と理由）

04:44 にノエルが「全部任せるから最後までやって」と言ったので、Claude（Fable）が決めた。ノエルは後から変えてよい。同じ内容を `docs/structure/07-decisions-from-minutes.md` の先頭に 1 行で書いてある。

| # | 決めた事 | 理由 |
| --- | --- | --- |
| 1 | **Noah の Agent の詳細で、同じ説明の文を 2 回出さない。** 「こんな用途に使えます」の節が掲載の説明をそのまま出す時は、「詳細」の節は同じ説明をくり返さない。原文（自動翻訳の元の文）を開く所は「詳細」に残す。 | 設計の正本 `docs/structure/04-eve-noa-amc-sky.md` の 2026-12-06 の行が「用途図解は公開例、入力・出力定義、承認済みのピンを優先し、具体的な定義が無い掲載では提供元の説明を使う。」と決めている。だから、説明を消す側は「詳細」。試験 `tests/noah-project-detail-ja.test.mjs` も「本文に同じ文を 2 回出さない」と書いている。PR #261 では、落ちた試験の期待を 1 回 → 2 回に合わせただけだったので、製品のほうを直して、期待を 1 回に戻す。 |
| 2 | **`docs/workstreams/10-git-ci-operations.md` の「正本5ファイル」を、今の検査が見る正本の名前に書き替える。** | 「5 ファイル」がどれかを書いた所が、今のリポジトリに無い（2026-10-29 の旧 `AGENTS.md` の「最初に読む」一覧は 8 つで、5 つではない）。数に頼らない文にする。 |
| 3 | **task 08（`lib/sky-*.ts` 104 本を `lib/sky/` へ動かす）は、やらない。** | 目的（Sky を直す時に全部を読まない）は、地図（`node scripts/map.mjs sky <話題>`）で達成した。動かすと、import・パスを固定した検査・並行の枝が壊れる。 |
| 4 | **task 07 の残り（Bot の改名、AMC の 3 本の 1 本化）は、保留にする。** | 改名の表は 2026-11-02 の物で、今の名前の正本（`docs/structure/06-naming.md`、`AGENTS.md` §2）と合わない所がある。例: 表は `zema-bot → eve-bot` だが、今は「Work/Job/Receipt（旧Zema）」。Bot の名前は、ノエルが毎日使う依頼の窓口の名前なので、ノエルに聞く（9 章の質問 2）。1 本化は、各 Agent が自分の定義しか読まないので読む量が減らない。動いている定義を壊す危険のほうが大きい。 |
| 5 | **push の決まり（PR にするか、main へ直接反映するか）は、Claude は決めない。決まりの文も変えない。** | 担当 Agent が、本人の確認なしに main へ入れてよい範囲の話だから、本人が決める事。安全の仕組みも、Claude が自分でこの種の決まりを書く事を止めた（3 章の 11）。9 章の質問 1 に、選べる形で書いてある。 |
| 6 | **時間切れの試験（`tests/eve-smith-mii-browser.test.mjs`）は、今は変えない。** | 落ちたのは 1 回だけ。もう 1 回起きた時の手順は作業 3。 |

## 6. 残りの作業（番号の順に進める）

### main に入れる時の決まり（先に読む）

- **PR を main に入れる（マージする）のは、ノエルがその会話で頼んでいる時だけ。**
  - 元のチャットを Opus に切り替えて続ける場合: ノエルは 03:34 に「全部実装push mergeして」、04:44 に「全部任せるから最後までやって」と言っている。自動検査が全部成功した PR は、main に入れてよい（作業 2 だけは、下の条件も要る）。
  - 新しいチャットで続ける場合: そのチャットのノエルの文に「main に入れて」の頼みが無い時は、PR を作り、自動検査が成功した所で止めて、PR の番号を報告する。この文書は Claude が書いた物なので、この文書だけを根拠に main に入れない。
- **main へ直接 push しない。** 枝 → PR → 自動検査 → マージの順。force push は禁止。
- **入れる前に確かめる事**: PR の自動検査が全部成功している事（`verify`、SPIDER の検査、CodeQL）。`mergeable_state` が `clean` である事。

### よく使うコマンド

```bash
# 最新の main を取り込む（rebase は使わない）
git fetch origin main && git merge origin/main

# コミット（作者はノエル。最後の行は、その会話で案内された形に従う。案内が無ければ付けない）
GIT_COMMITTER_NAME="Claude" GIT_COMMITTER_EMAIL="noreply@anthropic.com" \
  git commit --author="noellesugar99 <noellesugar99@users.noreply.github.com>" -m "<何をしたか>"

# PR を作る（本文はファイルに書いて渡す）
gh api repos/iceiceice999/rock/pulls -f title="<題>" -f head="<枝>" -f base="main" -F body=@<本文のファイル> --jq '.number'

# 自動検査の結果を見る
gh api "repos/iceiceice999/rock/commits/<コミット>/check-runs?per_page=50" --jq '.check_runs[] | "\(.name)\t\(.status)\t\(.conclusion)\t\(.id)"'

# PR が入れられる状態かを見る
gh api repos/iceiceice999/rock/pulls/<番号> --jq '"mergeable=\(.mergeable) state=\(.mergeable_state) head=\(.head.sha)"'

# 落ちた検査を 1 回やり直す
gh api -X POST repos/iceiceice999/rock/actions/jobs/<検査の id>/rerun

# main に入れる（上の決まりを満たした時だけ）
gh api -X PUT repos/iceiceice999/rock/pulls/<番号>/merge -f merge_method=merge -f sha=<PR の先頭のコミット>
```

検査が終わるのを待つ時は、30 秒ごとに「自動検査の結果を見る」を繰り返すコマンドを、裏で動かす（`verify` は 10〜15 分かかる）。

---

### 作業 1 — 文書の仕上げ（PR 1 本。製品のコードは触らない）

**枝**: `claude/repo-tidy-finish-20261211`（もうある。この文書が入っている）。最初に `git fetch origin && git checkout claude/repo-tidy-finish-20261211 && git merge origin/main`。

**手順 1-1. `docs/workstreams/10-git-ci-operations.md` の 1 行を書き替える。**

- 探す: `rg -n "正本5ファイル" docs/workstreams/10-git-ci-operations.md`（「次に進める順番」の 2 番。2026-12-11 の時点で 337 行目）。
- 先に確かめる: `jq -r .scripts.verify package.json | tr '&' '\n' | rg "project:check|mission:check|baseline:check"` が 3 行出る事（Fable が 2026-12-11 に確かめた時は 3 行出た）。
- 古い行: `2. 正本5ファイルのversion、task状態、nextActionを同じ変更単位で一致させる。`
- 新しい行（そのまま写す）:

```text
2. 進み具合を持つ正本（`data/project-status.json`・`data/mission-control.json`・`data/product-baseline.json` と、そこから作る文書）のversion、task状態、nextActionを同じ変更単位で一致させる。一致しているかは `npm run project:check`・`npm run mission:check`・`npm run baseline:check` で確かめる（3 つとも `npm run verify` に入っている）。（2026-12-11: 元の文は「正本5ファイル」。どの 5 つかを書いた所が今は無いので、今の検査が見る正本の名前に書き替えた。）
```

- 終わった事の確かめ方: `rg -c "正本5ファイル" docs/workstreams/10-git-ci-operations.md` が `1`（新しい行の中の説明だけ）。

**手順 1-2. task 08 を「やらない」にする。**

- `codex/tasks/08-sky-lib-foldering.md` の 3 行目（`> 2026-12-11: **この task は、実行する前に本人に確かめる。**` で始まる段落）の先頭の文だけを、次に替える。段落の残りは変えない。
  - 古い: `> 2026-12-11: **この task は、実行する前に本人に確かめる。**`
  - 新しい: `> 2026-12-11: **この task は、やらないと決めた。**（本人が 04:44 に「全部任せるから最後までやって」と言ったので、Claude が決めた。本人が後から変えてよい。）`
- `codex/tasks/00-index.md` の 08 の行（`rg -n "^\| 08 " codex/tasks/00-index.md`）の最後の列を、次に替える。
  - 新しい: `やらない（2026-12-11: 目的は、ファイルを動かさずに地図で達成した。[PR #256](https://github.com/iceiceice999/rock/pull/256)。本人が 04:44 に任せたので、Claude が決めた。本人が後から変えてよい）`
- 終わった事の確かめ方: `rg -n "^\| 08 " codex/tasks/00-index.md` の行に「やらない」がある。

**手順 1-3. task 07 に、保留の理由を書く。**

- `codex/tasks/07-codex-bots-slim.md` の 3 行目（`> 2026-12-11:` で始まる行）のすぐ下に、空行を 1 つ入れて、次の 1 行を足す。

```text
> 2026-12-11（追記）: 残りの 1（改名）と 3（AMC の 1 本化）は、**保留**。改名の表は 2026-11-02 の物で、今の名前の正本（`docs/structure/06-naming.md`、`AGENTS.md` §2）と合わない所がある（例: 表は `zema-bot → eve-bot` だが、今は「Work/Job/Receipt（旧Zema）」）。Bot の名前は本人が使う依頼の窓口の名前なので、本人に聞いてから直す（質問は [09 続き](09-repo-tidy-finish.md) の 9 章）。1 本化は、各 Agent が自分の定義しか読まないので読む量が減らず、動いている定義を壊す危険があるので、やらない。
```

- `codex/tasks/00-index.md` の 07 の行の最後の列を、次に替える。
  - 新しい: `一部（読む範囲を限る指示だけ、task 09 で実装。改名は本人に聞いてから。AMC の 1 本化はやらない。理由は 07 の作業票の 2026-12-11 の追記）`

**手順 1-4. `docs/structure/07-decisions-from-minutes.md` を確かめる（もう書いてある）。**

- `sed -n '3p' docs/structure/07-decisions-from-minutes.md | cut -c1-60` が `- 2026-12-11 本人指示（04:44）。` で始まれば、何もしない。main を取り込んだ後に、ほかのチャットの行が上に入っていてもよい（`rg -n "本人指示（04:44）" docs/structure/07-decisions-from-minutes.md` で 1 行あればよい）。

**手順 1-5. `CHANGELOG.md` の先頭に 1 行足す。**

- `## 2026-12-11` のすぐ下（日付が変わっていたら、新しい日付の見出し `## YYYY-MM-DD` を先頭に作る）に、次の 1 行を足す。PR の番号は、手順 1-7 で PR を作ってから入れる。

```text
- リポジトリ整理の残りを決めて、記録した（本人の指示 04:44「全部任せるから最後までやって」）。`docs/workstreams/10-git-ci-operations.md` の「正本5ファイル」を、今の検査が見る正本の名前に書き替えた。task 08（`lib/sky-*.ts` のフォルダ分け）はやらない。task 07 の残りは保留（改名は本人に聞いてから）。push の決まりは本人が決める。引き継ぎ書と設計書は `codex/tasks/09-repo-tidy-finish.md`。製品のコードは変えていない。確かめた事: `node scripts/map.mjs check` が通る。PR #<番号>。
```

**手順 1-6. 確かめる。**

| コマンド | 合格 |
| --- | --- |
| `node scripts/map.mjs check` | 最後の行が `repo map: 役割 22、…役割なし 0（0.0%）` で、終了コードが 0 |
| `node --experimental-strip-types --test tests/repo-map.test.mjs` | `# pass 11`、`# fail 0` |
| `git diff origin/main --stat` | 変わったのは、`CHANGELOG.md`、`codex/tasks/00-index.md`、`codex/tasks/07-codex-bots-slim.md`、`codex/tasks/08-sky-lib-foldering.md`、`codex/tasks/09-repo-tidy-finish.md`、`docs/structure/07-decisions-from-minutes.md`、`docs/workstreams/10-git-ci-operations.md` の 7 つだけ |

**手順 1-7. コミット、push、PR、検査、マージ。**

1. コミットして `git push origin claude/repo-tidy-finish-20261211`。
2. PR を作る。題: `リポジトリ整理の仕上げ: 残りの判断を記録し、引き継ぎ書を置く`。本文には、何をしたか、手順 1-6 の表の結果、残っている事（作業 2・質問の一覧）を書く。
3. PR の番号を `CHANGELOG.md` の行に入れて、もう 1 回コミットして push する。
4. 自動検査が終わるのを待つ。全部成功で、「main に入れる時の決まり」を満たす時は、main に入れる。
5. 入れた後、この文書の 10 章「結果」に、PR の番号と main のコミットを書く（作業 2 の PR に入れてよい）。

---

### 作業 2 — Noah の Agent の詳細で、同じ説明の文を 1 回だけにする（設計書。PR 1 本）

#### 2.1 今の動き（直す前）

Agent の詳細の画面は、`components/noah-detail-template.tsx`（113 行）が形を決めている。上から、表紙、名前と操作、「こんな用途に使えます」の節、「詳細」の節、使い方、口コミ・評価、掲載情報の順（本人指示 2026-12-06）。

- 「こんな用途に使えます」の節は `components/noah-usage-guide.tsx`（56 行）。出す物は、次の順で 1 つ。
  1. 例（`usageCases`）のうち、題があり、説明・入力・出力のどれかがある物（2 つまで）。
  2. それが無ければ、承認済みのピン（`pin`）の図。
  3. それも無ければ、Agent の名前と、**掲載の説明（`summary`）**。
- 「詳細」の節（`noah-detail-template.tsx` の 92〜100 行）は、担当キャラクターの行、分類、ピンの「渡す物 → 受け取る物」、**掲載の説明（`summary`）**、原文を開く所（「自動翻訳 · 原文」）を出す。

だから、例もピンも無い掲載（GitHub などで見つかった物の多く）では、同じ説明の文が、上下に並んだ 2 つの節に出る。

#### 2.2 直した後の動き（決めた事）

- 「こんな用途に使えます」の節が掲載の説明をそのまま出す時（上の 3）は、「詳細」の節は、掲載の説明の段落を出さない。
- 「詳細」の節の、担当キャラクターの行、分類、原文を開く所は、今までどおり出す。
- それ以外の時（例がある、ピンがある、`guide` で節を差し替えている、`previewOnly`、説明が空）は、今までと同じ。
- 「こんな用途に使えます」の節の見た目は変えない。CSS は変えない。

| 場合 | 「こんな用途に使えます」が出す物 | 「詳細」の説明の段落 |
| --- | --- | --- |
| 例がある | 例 | 出す（今と同じ） |
| 例が無く、ピンがある | ピンの図 | 出す（今と同じ） |
| 例もピンも無く、説明がある | 名前と説明 | **出さない（ここだけ変わる）** |
| 例もピンも無く、説明が空 | 名前と「（説明はありません）」 | 出さない（今と同じ。説明が空だから） |
| `guide` を渡している（LTX Motion Studio） | 渡された節 | 出す（今と同じ） |
| `previewOnly`（読み込み中の仮の画面） | 節が無い | 出す（今と同じ） |

#### 2.3 変えるファイルと、書く中身

**枝**: 作業 1 が main に入った後に、`git fetch origin && git checkout -B claude/noah-detail-summary-once-20261211 origin/main`。作業 1 が main に入っていない時は、同じコマンドで作ってよい（2 つの作業は、同じファイルを触らない。ただし `CHANGELOG.md` などは両方が触るので、取り込む時は `git merge origin/main`）。最初に `npm ci`（`node_modules` が無い時）。

**(a) 新しいファイル `lib/noah-detail-guide.ts`**（画面を持たない計算。名前に `detail` を入れたのは、地図で Noah の「詳細」の話題に出るようにするため）。

```ts
/**
 * Agent の詳細の「こんな用途に使えます」の節（components/noah-usage-guide.tsx）が、何を出すかを決める計算。画面を持たない。
 * 設計: docs/structure/04-eve-noa-amc-sky.md の 2026-12-06 と 2026-12-11 の行。作業票: codex/tasks/09-repo-tidy-finish.md の作業 2。
 * 節が出す物は、例（公開例・入力と出力の定義）→ 承認済みのピン → 掲載の説明、の順で 1 つ。
 */
export type NoahGuideCase = { title: string; description?: string; input?: string; output?: string };

const filled = (text: string | undefined) => (text ?? '').trim() !== '';

/** 節に出す例。題があり、説明・入力・出力のどれかがある物だけ。先頭から 2 つまで。 */
export function noahGuideExamples<T extends NoahGuideCase>(cases: readonly T[] = []): T[] {
  return cases.filter((example) => filled(example.title) && (filled(example.description) || filled(example.input) || filled(example.output))).slice(0, 2);
}

/**
 * 節が、掲載の説明（summary）をそのまま出す時だけ true。例もピンも無く、説明が空でない時。
 * true の時、詳細の雛形（components/noah-detail-template.tsx）は「詳細」で同じ説明をくり返さない（同じ文を本文に 2 回出さない）。
 */
export function noahGuideShowsSummary(input: { cases?: readonly NoahGuideCase[] | undefined; hasPin: boolean; summary?: string | undefined }): boolean {
  return noahGuideExamples(input.cases).length === 0 && !input.hasPin && filled(input.summary);
}
```

**(b) `components/noah-usage-guide.tsx`**: 例を選ぶ式を、上の関数に替える（動きは同じ）。

- import を 1 行足す: `import { noahGuideExamples } from '@/lib/noah-detail-guide';`
- 36 行目 `const examples = cases.filter(example => …).slice(0, 2);` を、`const examples = noahGuideExamples(cases);` に替える。
- ほかは変えない。`NoahUsageCase` の型も、そのまま残す。

**(c) `components/noah-detail-template.tsx`**: 3 か所。

- import を 1 行足す（`@/lib/noah-pins` の import の下）: `import { noahGuideShowsSummary } from '@/lib/noah-detail-guide';`
- `const film = …` の行（71 行目）のすぐ下に、次の 2 行を足す。

```tsx
  // 「こんな用途に使えます」の節が掲載の説明をそのまま出す時は、「詳細」で同じ説明をくり返さない（2026-12-11）。原文を開く所は「詳細」に残す（spec-74）。
  const summaryInGuide = (guide === undefined || guide === null) && !previewOnly && noahGuideShowsSummary({ cases: usageCases, hasPin: Boolean(pin), summary });
```

- 96 行目の先頭の条件を替える: `{summary && <p className={…}` → `{summary && !summaryInGuide && <p className={…}`。その下の「自動翻訳 · 原文」の行（97〜99 行目）は変えない。
- `(guide === undefined || guide === null)` は、91 行目の `guide ?? (…)` と同じ意味にするための形。`== null` と書かない（lint が止める事がある）。

**(d) 新しい試験 `tests/noah-detail-guide.test.mjs`**（import の書き方は、`tests/eve-step-price.test.mjs` の先頭をまねる）。

```js
// Agent の詳細の「こんな用途に使えます」の節が何を出すかの計算（lib/noah-detail-guide.ts）。
// 設計: docs/structure/04-eve-noa-amc-sky.md の 2026-12-06 と 2026-12-11 の行。作業票: codex/tasks/09-repo-tidy-finish.md の作業 2。
import test from 'node:test';
import assert from 'node:assert/strict';
import { noahGuideExamples, noahGuideShowsSummary } from '../lib/noah-detail-guide.ts';

void test('例は、題があり、説明・入力・出力のどれかがある物だけ。先頭から 2 つまで', () => {
  const cases = [
    { title: '題だけ' },
    { title: '  ', input: '題が空' },
    { title: '一', description: '説明' },
    { title: '二', input: '入力' },
    { title: '三', output: '出力' },
  ];
  assert.deepEqual(noahGuideExamples(cases).map((example) => example.title), ['一', '二']);
  assert.deepEqual(noahGuideExamples(), []);
  assert.deepEqual(noahGuideExamples([{ title: '空白だけ', description: '  ', input: '', output: ' ' }]), []);
});

void test('例もピンも無く、説明がある時だけ、節が掲載の説明を出す', () => {
  assert.equal(noahGuideShowsSummary({ hasPin: false, summary: '説明' }), true);
  assert.equal(noahGuideShowsSummary({ cases: [], hasPin: false, summary: '説明' }), true);
  assert.equal(noahGuideShowsSummary({ cases: [{ title: '題だけ' }], hasPin: false, summary: '説明' }), true, '出せない例は、無いのと同じ');
});

void test('例がある時・ピンがある時・説明が空の時は、節は掲載の説明を出さない（「詳細」が出す）', () => {
  assert.equal(noahGuideShowsSummary({ cases: [{ title: '題', input: '入力' }], hasPin: false, summary: '説明' }), false);
  assert.equal(noahGuideShowsSummary({ hasPin: true, summary: '説明' }), false);
  for (const summary of [undefined, '', '   ']) assert.equal(noahGuideShowsSummary({ hasPin: false, summary }), false);
});
```

**(e) `tests/noah-project-detail-ja.test.mjs`**: 32〜34 行目の 3 行を、次の 3 行に替える（PR #261 で 2 回に合わせた期待を、元の 1 回に戻す）。ほかの行は変えない。

```js
  // 具体的な入力・出力の定義が無い掲載は、上の「こんな用途に使えます」に説明の 1 行を出す（614a4eda。本人指示 2026-12-06）。
  // その時、「詳細」は同じ文をくり返さない（2026-12-11。lib/noah-detail-guide.ts）。日本語の 1 行は 1 回。元の説明は「原文」の中に 1 回。
  assert.equal(count(japanese), 1, text);
```

**(f) 記録。**

- `docs/structure/07-decisions-from-minutes.md`: 新しい行は要らない（04:44 の行の ① に書いてある）。
- `docs/structure/04-eve-noa-amc-sky.md`: `2026-12-06 Noahの共通Agent詳細は、` で始まる行（3 行目）の**すぐ上**に、次の 1 行と空行を足す（先頭 5 行だけ読んで、並び方を合わせる）。

```text
2026-12-11 Noahの共通Agent詳細で、用途図解が提供元の説明をそのまま使う掲載（公開例・入力と出力の定義・承認済みのピンが無い掲載）では、「詳細」は同じ説明をくり返さない。原文（自動翻訳の元の文）を開く所は「詳細」に残す。計算は `lib/noah-detail-guide.ts`。
```

- `docs/products/<製品>.md` の「新しい記録」の節の先頭に、日付付きで 1 行（どのファイルかは `docs/products/README.md` の表で Noah を探す。書き方は、その節の今の先頭の行に合わせる）。書く中身: 「Agent の詳細で、同じ説明の文が『こんな用途に使えます』と『詳細』の 2 か所に出ていたのを、1 か所にした。本番への公開は、まだ（いつもの公開の手順で出る）。」
- `CHANGELOG.md` の先頭に 1 行（何を・どこを・PR 番号・確かめた事）。
- この文書の 10 章「結果」。

#### 2.4 確かめる事（順番どおり）

| # | コマンド | 合格 |
| --- | --- | --- |
| 1 | `node --experimental-strip-types --test tests/noah-detail-guide.test.mjs tests/noah-project-detail-ja.test.mjs` | `# fail 0` |
| 2 | `rg -l "noah-detail-template\|noah-usage-guide\|noah-project-detail\|noah-ready-detail\|noah-guided-detail\|noah-public-detail\|noah-community-agent-detail\|noah-personal-agents\|noah-external-tool-detail\|noah-invites\|noah-detail-pending\|coconala-team-workspace\|noah-detail-plain\|noah-common-detail" tests \| xargs node --experimental-strip-types --test --test-concurrency=2` | `# fail 0` |
| 3 | `npm run typecheck` | エラー 0 |
| 4 | `npx oxlint lib/noah-detail-guide.ts components/noah-usage-guide.tsx components/noah-detail-template.tsx tests/noah-detail-guide.test.mjs tests/noah-project-detail-ja.test.mjs` | 指摘 0 |
| 5 | `node scripts/map.mjs where noah-detail-guide` | 2 つの新しいファイルが `noah detail` に出る |
| 6 | `node scripts/map.mjs check` | 終了コード 0 |
| 7 | 画面を自分の目で見る（下の 2.5） | 2.5 の「見る点」を全部満たす |
| 8 | PR の自動検査 | 全部成功 |

#### 2.5 画面を自分の目で見る（`AGENTS.md` §9、`CLAUDE.md` §4）

- 先に `design/references/README.md` を読む（画面を変える時の決まり）。今回は、段落を 1 つ出さなくするだけで、新しい部品も CSS も足さない。
- 手元で画面を開く方法は、`tests/eve-smith-mii-browser.test.mjs` と `scripts/start-local-web.mjs` が手本になる（自動検査の中で、手元の画面を Chromium で開いている）。開発用は `npm run dev`。Chromium と Playwright は、作業場に入っている物を使う（`playwright install` を実行しない）。
- 開く画面: 例もピンも無い掲載の詳細（GitHub などで見つかった物。`components/noah-project-detail.tsx` が出す）。どの URL かは、`rg -n "NoahProjectDetail" app -g '*.tsx'` で頁を探す。
- 幅 390px と 1280px の 2 つで、直す前（main）と直した後（枝）の画像を撮って、見比べる。
- 見る点:
  1. 説明の文が、「こんな用途に使えます」の節に 1 回だけ出ている。「詳細」の節には出ていない。
  2. 「詳細」の節が崩れていない（見出し、担当キャラクターの行、日本語の画面では「自動翻訳 · 原文」が、重ならずに並んでいる）。
  3. 横にはみ出していない。押す所が 44px より小さくなっていない。
  4. 例がある掲載か、ピンがある掲載を 1 つ開いて、「詳細」に説明が今までどおり出ている。
- 結果（見た URL、幅、見る点ごとの結果）を PR 本文に書く。撮った画像は、最後に消す（リポジトリに入れない）。

#### 2.6 main に入れる条件（作業 2 だけの追加の条件）

- 2.4 の 1〜8 が全部合格で、「main に入れる時の決まり」を満たす時だけ、main に入れる。
- **画面を自分の目で見られなかった時は、main に入れない。** PR は開いたままにして、PR 本文の先頭に「画面を見て確かめていない。main に入れない」と書き、9 章の質問 4 をノエルに聞く。
- main に入れた後、**本番（avoado.si）への公開は、しない。** 公開は、いつもの手順（`AGENTS.md` §8。ノエルの Mac の Codex の定期実行が、Sites へ保存・公開して、本番を確かめる）が行う。PR 本文と最後の報告に「本番への公開と本番の確認は、まだ」と書く。

---

### 作業 3 — 時間切れの試験（条件つき。条件に当たらなければ、何もしない）

対象は `tests/eve-smith-mii-browser.test.mjs`（題: `isolated browser: Eve, Smith, real Connector and local preview authority`）。待つ所は、1 つの手順につき 100 ミリ秒 × 120 回（12 秒）。2026-12-11 に、PR #261 の自動検査で 1 回だけ時間切れで落ち、やり直すと通った。

- **`verify` が、この試験の時間切れだけで落ちた場合**: 「落ちた検査を 1 回やり直す」を実行する。通ったら、PR 本文に「この試験が 1 回時間切れで落ち、やり直して通った」と書いて先へ進む。試験は変えない。
- **この引き継ぎの作業の間に、やり直しても落ちた場合、または別の PR でもう 1 回落ちた場合**: 原因を調べる。落ちた検査のログで、どの待つ所で時間切れになったかを見て、その待つ所の関数を読む。
  - 待っていたのが「最初の頁の準備（サーバーの起動、最初の読み込み）」の場合: 待つ回数の上限だけを 120 → 300 に上げる（確かめる中身は 1 文字も変えない）。別の PR にして、PR 本文に、ログの該当の行と理由を書く。
  - それ以外の場合（画面の中の動きを待っていた、毎回同じ所で落ちる、など）: 試験を変えない。わかった事（ログの行、落ちた回数、疑う原因）を新しい作業票に書き、9 章の質問に足す。
- **ほかの試験が落ちた場合**: 7 章の答えを見る。

---

### 作業 4 — 最後の報告と片付け

1. 一時ファイル（PR 本文の下書き、撮った画像、ログ）を消す。手元の枝の追跡の設定も消す（3 章の 5）。
2. この文書の 10 章「結果」を埋める。`codex/tasks/00-index.md` の「09 続き」の行の最後の列を、`✅ PR #<番号>・#<番号>`（main に入れなかった物があれば、その PR の番号と理由）に替える。これは、最後の PR の中で行う。
3. ノエルに、やさしい日本語で報告する。形: 最初の 2〜3 文に大事な点。その後に「わかった事・やった事・次の事」。変えたファイルの一覧。確かめたコマンドと結果。9 章の質問（まだ答えが無い物）。

## 7. 判断が要りそうな所の答え（「〜の場合は〜する」）

| こういう場合 | こうする |
| --- | --- |
| main を取り込んだら `CHANGELOG.md`・`docs/structure/07-decisions-from-minutes.md`・`codex/tasks/00-index.md` が衝突した | 手元の `git merge origin/main` では、自動で両側が残るはず。残らなかった時は、両側の行を全部残す。入れた行が先頭の近くにある事だけ、目で確かめる。 |
| `data/repo-areas.json` が衝突した | main の側を土台にして、こちらの差分だけを足し直す（3 章の 6）。作業 1・2 は、このファイルを触らない予定。 |
| `components/noah-detail-template.tsx` か `components/noah-usage-guide.tsx` が、main と衝突した（今日、ほかのチャットが Noah の画面を作っている） | main の側を土台にして、作業 2 の 2.3 の (b)(c) の変更だけを足し直す。足す場所の行番号が変わっていたら、同じ意味の行を探す（`guide ??` の行、`styles.templateSummary` の行）。その後、2.4 を最初からやり直す。 |
| 作業 2 で、試験の土台（読み込む部品の一覧を手で書いている試験）が `@/lib/noah-detail-guide` を知らなくて落ちた | その一覧に、本物の `lib/noah-detail-guide.ts` を足す（同じ試験の中の、ほかの `@/lib/…` の足し方をまねる）。確かめる中身は変えない。足した試験の名前を PR 本文に書く。 |
| 作業 2 で、ソースの文字列を照らす試験（例: `tests/noah-common-detail-experience.test.mjs`）が、変えた行の古い形を期待して落ちた | 期待を、新しい行の形に合わせる（消さない）。何を、なぜ直したかを PR 本文に書く。 |
| 作業 2 で、ほかの試験が「例もピンも無い掲載の『詳細』に説明が出る事」を期待して落ちた | 5 章の 1 の決定と合わないので、期待を「説明は、画面に 1 回」に合わせる。PR 本文に書く。**それ以外の理由で落ちた試験は、期待を変えずに原因を調べる。** 作業 2 の変更が原因なら、実装を直す。 |
| main だけで落ちる試験が、ほかのチャットの変更で新しく出た | ノエルの 2026-12-05 の例外（1 章）に従う。その変更の意図（コミットの文、設計の行）を確かめて、試験の期待を意図に合わせる。別の PR にして、何をなぜ直したかを書く。試験を消す必要がある時だけ、ノエルに聞く。 |
| `npm run typecheck` や oxlint が、触っていないファイルで落ちた | main でも同じか確かめる（`git stash` は使わず、`git worktree add` で main を別の所に出して比べる）。main でも落ちるなら、PR 本文に「main でも同じ」と書いて進む。作業 2 の変更が原因なら直す。 |
| 自動検査の `verify` が落ちた | ログで、落ちた試験の名前を見る。時間切れの試験だけなら作業 3。それ以外は、原因を調べて直す。直せない時は、main に入れずに、わかった事を PR 本文と報告に書く。 |
| PR に、ノエルやほかの人のコメントが付いた | その指示に従う。この文書と食い違う時は、ノエルの新しい言葉が勝つ。 |
| 作業 2 の画面を、手元でどうしても開けない（45 分試してもだめ） | 2.6 のとおり、main に入れない。試した事と、だめだった理由を PR 本文に書く。 |
| 手順に無い直しを思い付いた（例: ピンのある掲載でも同じ内容が 2 か所に出る） | 直さない。9 章の質問に足す（質問 3 は、もう書いてある）。頼まれていない機能を足さない（`CLAUDE.md` §5）。 |
| この文書の行番号が、今のファイルと合わない | 行番号ではなく、書いてある文字（古い行の文）で探す。見つからない時は、そのファイルがほかのチャットで変わっている。`git log -3 -- <ファイル>` で変更を見て、同じ意味の所に当てはめる。意味が変わっていたら、進めずに報告する。 |
| 自分が使っているモデルの利用枠が残り少ない | 新しい作業を始めない。今の状態（枝、PR、どの手順まで終わったか）を、この文書の 10 章に書いて、コミットして push する。 |

## 8. やってはいけない事と、落とし穴

- **本番に触らない。** avoado.si への公開（Sites への保存・公開）、本番のデータベース（D1）への migration、本番の Stripe の鍵、実際のお金の移動は、しない（`AGENTS.md` §6）。
- **戻せない操作をしない。** force push、公開した git の履歴の書き替え、ファイルの削除（この文書が指示した一時ファイルを除く）。
- **`archive/` と `docs/evidence/` の中身を変えない。** 読むのはよい。
- **Private Pixel、Pro、robo data bank、MATOU、Princeton に関係するファイルを触らない**（`AGENTS.md` §6）。
- **数字（月額など）を変えない**（`AGENTS.md` §3）。
- **試験を消さない。試験だけ通す実装にしない。**
- **`CLAUDE.md`・`AGENTS.md`・`.cursor/rules/` に、Claude や担当 Agent ができる事を広げる決まりを書かない。** push の決まりは、ノエルが答えるまで変えない（質問 1）。Claude Code の許可の設定も広げない。
- **リポジトリ全体を検索しない。** 地図（`node scripts/map.mjs`）で場所を決めて、そこだけ `rg` する。`CHANGELOG.md` は先頭 15 行、`docs/structure/07-decisions-from-minutes.md` は先頭 5 行だけ読む。`codex/tasks/00-index.md` は `rg -n` で行を探す。
- **`progress.txt`・`tests.json`・`init.sh` を作らない**（このリポジトリの決まり。記録は PR 本文と `CHANGELOG.md` の先頭）。
- **`README.md` に、検証の記録を書かない**（`AGENTS.md` §5）。
- **ほかのチャットとぶつかる所**: `CHANGELOG.md`・`docs/structure/07-decisions-from-minutes.md`・`codex/tasks/00-index.md`（自動で両側が残る）、`data/repo-areas.json`、Noah の画面の部品（`components/noah-*`）。作業票の番号もぶつかりやすいので、この文書は新しい番号を取らず、「09 続き」にした。新しい作業票が要る時は、`ls codex/tasks | rg "^[0-9]{3}-" | sort -n | tail -3` と、開いている PR の題を見て、空いている番号を使う。
- **`.codex/agents/*-bot.toml`（10 本）は、`node scripts/project-bots.mjs --write` が作る。** 手で直さない。今回の作業では触らない。

## 9. ノエルに聞く質問（まだ答えが無い物）

1. **push の決まりを、どちらにそろえますか。** 今、決まりが食い違っています。
   - `CLAUDE.md` §0: 「main へ直接 push しない（ブランチを切って PR にする）」
   - `AGENTS.md` §8: 「作業のまとまりごとに対象差分を検証・コミットして `git push origin HEAD:refs/heads/main` で反映する」
   - `.cursor/rules/task-git-workflow.mdc`: main へ直接 push する。
   - `.cursor/rules/agent-control-plane.mdc`: 「Repository-writing work stays branch/PR-only. Never push directly to `main`, merge, deploy production」
   - 選ぶ形 A（PR にそろえる）: 全部を「枝 → PR → 自動検査が成功 → main に入れる」にする。直す所は `AGENTS.md` §8 の 2 つ目の項目と `task-git-workflow.mdc` の 5 つ目の項目。「だれが main に入れてよいか」も、ノエルの言葉で 1 文ください。
   - 選ぶ形 B（直接反映にそろえる）: `CLAUDE.md` §0 の「main へ直接 push しない（ブランチを切って PR にする）」と、`agent-control-plane.mdc` の該当の文を直す。
   - Fable のおすすめは A。理由: main の自動検査は、2026-12-06 から 12-11 まで落ちたままで、だれも気づかなかった。PR の検査が成功してから入れる形なら、落ちる変更は main に入る前に止まる。GitHub の設定で「`verify` が成功しないと main に入れられない」にする事もできる（ノエルだけが設定できる）。
2. **Bot の名前を、今の名前に合わせて変えますか。変えるなら、どの名前にしますか。** 今の Bot は 10 個: `sky`・`zema`・`wallet`・`rockstaros`・`game`・`security`・`avocado-mini`・`avokado-pro`・`rocketstar`・`operations`（正本は `data/amc/project-bots.json`）。2026-11-02 の作業票の案は、`zema-bot → eve-bot`、`avocado-mini-bot → mii-bot`、`security-bot → spider-bot`、`rocketstar-bot` は保存場所へ移す、でした。今の名前では、Zema は「Work/Job/Receipt」です。`avokado-pro-bot` は触りません。
3. **ピンのある掲載でも、同じ内容が 2 か所に出ます。1 か所にしますか。** 「渡す物 → 受け取る物」が、「こんな用途に使えます」の図と、「詳細」の節の両方に出ます（`components/noah-detail-template.tsx` の 95 行目と、`components/noah-usage-guide.tsx` の 49 行目）。作業 2 では、ここは変えません。
4. **（作業 2 の画面を、手元で見られなかった時だけ）** 同じ説明を 1 回にする変更を、画面を見ないまま main に入れてよいですか。それとも、ノエルの Mac の Codex に、プレビューで確かめさせますか。
5. **（任意。ノエルが自分でする事）** Claude Code の許可の設定に、`node scripts/map.mjs` を「聞かずに実行してよい」として足すと、地図を使うたびの確認が無くなります。Claude は、自分では足しません。

## 10. 結果（Opus が書く）

- 作業 1: PR #293（最終作業 head `9d4fa5c8536d522949353e5015594447cfa64207`、main の merge commit `7ec67fbcb44684aab35f79f9a8ec86d94ead1e39`）。task 07 の現行 bot 名保持・歴史的な改名候補表の保存、task 08 をやらない決定、正本説明と PR-only Git workflow を記録。`git diff --check`、`node scripts/map.mjs check`、`node --experimental-strip-types --test tests/repo-map.test.mjs`（11 pass）、verify、SPIDER、CodeQL を確認した。製品コードと本番は変更していない。
- 作業 2: PR #298（follow-up code head `4bfaaffa1e082f3114ad5d0005244529d60cecbe`、最新mainを取り込んだ通常mergeを含む）。既存 CallMCP ガイドを保全して `noahGuideExamples` / `noahGuideShowsSummary` を追加し、掲載説明とピンを用途節に 1 回だけ表示。用途例がある時のピン交換を詳細に残し、ピンだけの時は用途節に 1 回だけ出す回帰試験を追加した。focused の詳細テスト 33 pass、typecheck、oxlint、`git diff --check` を確認。ローカルの一時表示頁を main と枝で 390px・1280px 比較し、重複なし、崩れなし、はみ出しなし、44px 未満の押す所なしを確認した。本番への公開と本番の確認は、まだ。このPRの通常merge前に最終CIを確認する。
- 作業 3: 条件に当たらず、何もしなかった。親 task の full verify で `isolated browser: Eve, Smith, real Connector and local preview authority` は通過しており、時間切れの修正条件を満たさなかった。作業 09 の広いテスト列は一時 Chrome clone の増加で停止したが、対象試験を変更していない。
- 2026-12-11 作業票 272 の続きで PR #298 を main の `765be66d4d6fdeb4706706a07d7b8f8f3f40a872` に反映した。最終の verify、CodeQL、SPIDER は合格。質問の適用結果は [作業票 272 §5](272-codex-all-remaining-20261211.md#5-本人に聞く予定だった問いの答えこのとおりに進める) と [実装記録](../../docs/history/20261211-codex-all-remaining-report.md) にある。
