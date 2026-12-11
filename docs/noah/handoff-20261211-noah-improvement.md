# 引き継ぎ書 — Noah の改善（3 つの段）を、最後まで仕上げる

2026-12-11 04:50（日本時間）に書いた。05:20 に、段 2 の最後の担当（保存先で止めない）が終わった事と、その見直しの結果を書き足した。書いたのは Claude（Fable）。読むのは、この作業の会話を一度も見ていない Claude（Opus）。

この 1 枚と、ここから指す 3 本の設計書だけで、残りを最後まで進められるように書いてある。分からない時は、推測せずに、5 章の「先に決めてある判断」を見る。そこにも無ければ、7 章の質問に足して、ノエルさんに聞く。

## 0. いちばん短いまとめ

- **何をしているか**: Agent のストア「Noah」（`https://avoado.si/noah`）を、初めての人が使えるように直している。直す中身は、[Noah 改善案](improvement-proposal-20261211.md) の全部。3 つの段に分け、段ごとに PR を作って、`iceiceice999/rock` の main へ入れる。
- **役割の分け方**: 設計と判断は Fable が済ませた。実装・試験・PR・マージは、Opus がする。
- **今どこまで来たか**:

| 段 | 中身 | 設計書 | 実装 | main |
| --- | --- | --- | --- | --- |
| 1「見た瞬間を直す」 | 表紙の題名、購入テスト、0 件の画面、困りごとの見本、暗い背景、呼び名、使い方、ホームの数 | [仕様書 250](spec-250-first-look.md) | 全部できて、1 本の枝にまとめてある | まだ。**残りは、検査の記録の作り直し・main の取り込み・確かめ・PR・マージ** |
| 2「最初の成果まで」 | 小さな Agent と先頭の 30 枚、保存先で止めない、詳細を人の言葉に | [仕様書 251](spec-251-first-result.md) | 4 つの担当が、全部済んだ（05:20 に書き足した）。一覧の先頭と道具の言葉は、段 2 の枝に入っている。詳細（担当 G）と、保存先で止めない（担当 F）は、それぞれ別の枝に push してあり、**段 2 の枝へ、まだ取り込んでいない** | まだ |
| 3「探す・見つけてもらう」 | 点で並べる検索、サーバー側で描く、`/llms.txt`、軽くする | [仕様書 252](spec-252-find-and-be-found.md) | コードは未着手。検索の言葉のデータ（3,720 件分）は書いてある | まだ |

- **次にする事**: 4 章の手順を、上から順に。

## 1. 目的と、ノエルさんが言った事・決めた事

### 1.1 ノエルさんの言葉（日付順）

1. 2026-12-11 02:33「https://github.com/iceiceice999/rock を参考に https://avoado.si/noah を全力で改善案を考えて」。→ Claude が本番を登録なしの人の目で開いて調べ、改善案を書いた（[写し](improvement-proposal-20261211.md)。元の文書は `https://claude.ai/artifact/Rtz1Cftghu1jnpq9XT3BdY`）。
2. 2026-12-11 03:32「全部完全にやって実装 push mergeまで／懇切丁寧にやって／設計はここで、実装はopusで」。→ 改善案の全部を実装し、main へ入れる。設計は Fable、実装は Opus。
3. 2026-12-11 04:50「Fable の枠を節約したい」。Fable は、頭を使う所（設計の判断・原因の特定・見直し）だけを済ませ、残りを引き継ぎ書と設計書にして Opus に渡す。この文書が、その引き継ぎ書。

### 1.2 決めた事（改善案の最後の「決めてほしい事」10 個）

2 の「全部完全にやって」を、案に書いたおすすめを採る一任として受けた。`docs/structure/07-decisions-from-minutes.md` の先頭（2026-12-11 03:32 の行）に記録してある。**変えるのは本人。** Opus は変えない。

| # | 決めた事 | 理由 |
| --- | --- | --- |
| 1 | 「文字整形Agent（購入テスト）」は、審査者にだけ出す。URL で直接開く道は残す | 誰が開いても 1 枚目が試験用の商品だったため |
| 2 | 動画の表紙は、すぐ試せる Agent に付け替え、日本語の短い題を重ねる。付け替える相手の下書きは Claude が作り、本人が見て直す | 動画付きの先頭 5 枚が、Noah の中で頼めない物だったため |
| 3 | 初めての人に、一覧の 1 枚目で「使い方」の 4 行を 1 回だけ見せる（消せる） | 使い方の頁への道が、ほとんど無かったため |
| 4 | スマホの下の 3 つは「ホーム／検索／保存」 | 「探す／検索」が似ていたため |
| 5 | 先頭の 30 枚は、条件に合う物から Claude が下書きを作り、本人が見て直す | 実績がたまるまで、式に任せると名前の逆順になるため |
| 6 | 意味で探す時、入れた言葉をサーバーで計算してよい | 今の検索も、言葉をサーバーへ送っているため |
| 7 | 本番で、接続から成果までの一周を、登録なしのブラウザで、無料の Agent 2〜3 個に 1 回ずつ押して確かめてよい。登録・購入・eSIM は押さない | README の「次に確かめること」に答えるため |
| 8 | 図解の表紙のための本番 D1 の列（task 131）は、**本人が自分の言葉で「流して」と言うまで流さない** | `AGENTS.md` §6 |
| 9 | 「稼ぐ」は、1 本が入金の確認まで通ってから、ホームの前に出す | 今は、スマホだけの人が稼ぐ所まで行ける道が無いため |
| 10 | 0 件だった検索は、数として残す（言葉は残さない。分野と件数だけ） | 足りない物の一覧になるため |

Claude が足して決めた事（同じ行に記録済み）:

- 戻るリンクは、Noah の画面の中では「ホームへ戻る」。Noah の外の画面から戻る時は「Noahへ戻る」。
- 人数・王冠・コメントの数は、利用が 5 人より少ない間は出さない。
- **この作業では、本番 D1 の migration を 1 つも足さない。** 理由: `AGENTS.md` §8 に「未承認の本番D1 migrationを含む版は公開しない」とあり、足すと、直しの全部が本番に出せなくなる。

### 1.3 ノエルさんの、いつもの決まり（この作業に効く物）

- 作業が残っている間は、止まらない。聞いて待つより、決めて進め、後から直せる形にする。**戻せない操作**（削除・上書き・本番の D1・本番への書き込み）だけは、先に確かめる。
- 手を抜かない。あいまいにしない。
- コミットの作者は `noellesugar99 <noellesugar99@users.noreply.github.com>`（リポジトリの設定に入れてある。新しい場所で clone した時は `git config user.name noellesugar99` と `git config user.email noellesugar99@users.noreply.github.com`）。コミットの終わりの 2 行（`Co-Authored-By:` と `Claude-Session:`）は、その時の会話が指示する形に合わせる。
- 報告は日本語。やさしい言葉、短い文。始める前に 1 行、途中も数回ごとに 1 行、最後に「わかった事・やった事・次の事」。根拠の一文を引用する。
- 開いていないファイルを推測しない。頼まれていない機能を足さない。試験を消さない。試験だけ通る作りにしない。
- ノエルさんは、頭の中で完成形を思い描けない。**画面を直した時は、直した後の画面の写真を見せる**（言葉だけで説明しない）。

## 2. ここまでにやった事・わかった事・だめだった事

### 2.1 やった事

1. 本番（avoado.si）を、登録なしのスマホ幅と PC 幅で 25 画面開いて調べ、改善案を書いた（2026-12-11 未明）。
2. 3 つの段の設計書（仕様書 250・251・252）と作業票（`codex/tasks/250`・`251`・`252`）を書いた。
3. 段 1 を、Opus の担当 4 人に実装させ、1 本の枝にまとめた。まとめる時に、Fable が 5 か所を直した（3.2 の表）。
4. 段 2 の下ごしらえをした。
   - 本番の「接続できる」一覧 963 件を読み、先頭の 30 枚の下書きを選んだ（`data/noah-home-front.json`）。
   - 動画 17 本の最初の絵を見て、9 本を、すぐ試せる Agent へ付け替える表を作った（担当が `lib/noah-assigned-pin-videos.ts` に反映済み）。
   - 道具 1,760 個の「使う人に向けた言葉」を、Opus の 8 人に書かせ、規則の確かめに通して、`data/noah-tool-plain-ja.json` にまとめた（1,614 個。146 個は、説明から何をするか読めないので書かなかった）。
5. 段 3 の下ごしらえをした。本番の一覧 4,414 件を読み、Opus の 10 人に「日本の人が検索で入れそうな日本語の言葉」を書かせ、`data/noah-search-tags-ja.json` にまとめた（3,720 件。694 件は、説明から使い道が読めないので付けなかった）。

### 2.2 わかった事（設計を変えた理由になった物）

1. **main の検査（CI の `verify`）は、この作業の前から赤い。** main `f74af942` の時、試験 6,817 個のうち 33 個が落ちていた。だから合格の線は「緑」ではなく、**「main で通る試験が、こちらの枝で落ちない」**。その後、main に PR #261（言葉の試験の直し）が入ったので、落ちる数は変わっているはず。比べる時は、その時の main で数え直す（4.1 の手順 4）。
2. **意味の近さのモデル（ruri-v3-30m）は、今の仕組みでは動かす場所が無い。** サーバー（Cloudflare Workers）は 37MB のモデルを動かす形になっていない。端末で動かすには、44MB を配る置き場が要る。だから段 3 は、全部の Agent に日本語の検索の言葉を前もって付け、当たり方に点を付けて並べる形にした（仕様書 252 の 0 章）。書いた言葉で、改善案の付録の 30 語を手元で試すと、0 件の語は 5 語から 0 語になった。
3. **一覧の中身が、初めての日本の人に合っていない。** 「接続できる」963 件のうち、「すぐつながる・日本語の説明がある・本番で動いた・国を問わない」を全部満たす物は 152 件で、その大半は開発者向け。先頭の 30 枚のうち、暮らしと学びの物は 10 枚ほどしか選べなかった。
4. **一覧のうち 694 件は、説明に使い道が書かれていない。** 「公開元の資料に実行入口と複数段階の作業…を確認」のような、どの Agent にも同じ文だけ。検索の言葉を足しても、これらは当たらない。
5. **一覧に、ゲームのチート・MOD の束（数十件）と、成人向けの物が載っている。** 検索の言葉は、説明のとおりの淡々とした言葉だけにした。載せるかどうかは、7 章の質問。
6. **有名なサービス（Notion・Zoom・Sentry・Fireflies など）の説明が、カテゴリ 1 語だけ**（「Software DevelopmentのリモートMCP」）。担当は、決まりどおり、説明に無い使い道を足していない。だから「議事録」で Fireflies は当たらない。7 章の質問。
7. **困りごとの見本に使える、日本の人向けの道具が少ない。** 20 個ほどの文を試して、見本にできたのは 3 つ（服のサイズ、子どもの社会性と感情の学び、証明写真）。「届いたSMSが詐欺かどうか分からない」は、合う道具がスペイン語の物だけなので、今は「まだ合う道具がありません」（Eve への相談）になる。
8. **`npm run verify` に入っている公開前の検査（`release:check`）は、決まったファイルの指紋を見ている。** `app/layout.tsx`・`components/noah-shell.tsx`・`app/noah/page.tsx` などを変えたら、`data/web-security-response-current.json` を作り直す必要がある（4.2 の手順 2）。段 1 で 2 つ、段 3 で 1 つ変わる。
9. **画面の試験の台（`tests/fixtures/noah/screen.mjs`）は、`@/lib/…` の部品を 1 つずつ対応させている。** 画面の部品が新しい lib を読んだら、台にも足す。足さないと「画面の試験の台に、… がありません」で、ホームを描く試験が全部落ちる。

### 2.3 試してだめだった事と、その理由

| 試した事 | だめだった理由 | 代わりにする事 |
| --- | --- | --- |
| この作業場所で `npm run verify` を丸ごと流す | 途中の `sky:a2a:workflow:test` が、wrangler の「proxy を使います」という知らせを JSON として読んで落ちる（作業場所の事情。コードのせいではない） | 中の検査を 1 つずつ流す: `npm run typecheck`・`lint:product`・`map:check`・`npm test`・`npm run build`・`release:check`。全部は、PR の CI が流す |
| `npm run typecheck` を、そのまま流す | メモリーの上限（約 2GB）で止まる | `NODE_OPTIONS=--max-old-space-size=3584 npm run typecheck` |
| 重い物（型の検査・build・開発サーバー）を同時に動かす | 機械が 2 コア・8GB。開発サーバーだけで 3GB 使う | `flock /tmp/claude-0/s/526911486087/scratchpad/tsc.lock <命令>` で、1 つずつ |
| 開発サーバーに `http://127.0.0.1:<番号>` でつなぐ | つながらない | `http://localhost:<番号>` |
| 手元の開発サーバーで、一覧を出す | 手元の D1 は空で、`/api/noah/discover` は 503 | Playwright の `page.route` で、本番から読んだ見本に差し替える（付録 A） |
| `gh pr create`・`gh pr list` | この作業場所では GraphQL が使えない（403） | REST を使う: `gh api repos/iceiceice999/rock/pulls …`（付録 C）。`gh auth status` は「token が無効」と出るが、`gh api` は動く |
| push した枝の「追いかける印」 | clone が浅く、main しか追わない設定だった | `git config --add remote.origin.fetch '+refs/heads/claude/noah-*:refs/remotes/origin/claude/noah-*'` を足した。新しい枝を push した後は `git fetch origin <枝>:refs/remotes/origin/<枝>` |
| 本番の一覧を、続きの印で最後まで読む | 途中で一覧が更新されると、409（読み直してください）になる | 1 頁目を読み直して新しい印を取り、`<何件目>.<新しい印>` で続きから読む |
| 担当に「型の検査を、順番待ちだけ付けて流す」と頼む | 上のメモリーの上限で止まり、担当が自分で上限を上げて流し直した | 頼む時に、最初から `NODE_OPTIONS=--max-old-space-size=3584` を書く |

## 3. 今の状態

### 3.1 リポジトリと枝

- リポジトリ: `iceiceice999/rock`。main が正本。**main は、ほかの会話も動かしている**（この 1 時間で、PR #256〜#266 が入った）。作業を始める時と、push の前に、必ず最新の main を確かめる。
- 枝（全部 GitHub に push 済み）:

| 枝 | 中身 | 状態 |
| --- | --- | --- |
| `claude/noah-first-look-20261211` | 段 1 の全部と、この引き継ぎ書 | 実装とまとめは済み。PR は、まだ作っていない |
| `claude/noah-first-result-20261211` | 段 2。段 1 の枝を取り込んだ上に、設計書 251・先頭の 30 枚・道具の言葉のデータ・担当 E（一覧の先頭）が入っている | 担当 F・G の分が、まだ入っていない |
| `claude/noah-first-result-wp-g` | 段 2 の担当 G（詳細を人の言葉に）の変更だけ。段 2 の枝の、少し前の所から分かれている | 済み。**段 2 の枝へ、まだ取り込んでいない**（4.3 の手順 2） |
| `claude/noah-first-result-wp-f` | 段 2 の担当 F（保存先で止めない・待つ間はカードの形）の変更だけ。コミットは `7a8439fa`。段 2 の枝の、少し前の所（`89fb36ee`）から分かれている | 済み。**段 2 の枝へ、まだ取り込んでいない**（4.3 の手順 2） |
| `claude/noah-find-20261211` | 段 3。段 2 の枝の上に、設計書 252・作業票 252・つなぎ目の仮の部品・検索の言葉のデータが入っている | コードは未着手 |

- 枝どうしの関係: 段 1 → 段 2 → 段 3 の順に、前の枝を取り込んでいる。**PR は、段 1 から順に出して、順に main へ入れる。** 前の段が main に入った後、次の枝に main を取り込むと、PR に出る差分が、その段の分だけになる。
- 開いている PR（この作業の物は、まだ無い）。関係しそうな、ほかの会話の PR:
  - **#267「本番 D1 への migration: 足すだけの物は、その都度の許可が要らない」**（まだ入っていない）。これが main に入っても、**この作業では migration を足さない**（1.2 の決め）。図解の表紙（task 131）の扱いは、7 章の質問。
  - #257「Agent の市場: 今作れる所の実装」。Noah の詳細や一覧をさわっている可能性がある。main に入ったら、取り込む時にぶつかる所を、5 章の決まりで解く。

### 3.2 段 1 の枝で、Fable がまとめる時に直した所（もう入っている）

| 直した所 | 理由 |
| --- | --- |
| `components/noah-agent-pin.module.css` | 使い方のカードが 1 枚目に入ると、スマホの格子の「最初の 4 枚・5 枚目」の数え方が 1 つずれる。使い方のカードを数えない書き方にし、スマホでは 2 列分の 1 段にした |
| `app/layout.tsx` | `<html>` に `suppressHydrationWarning`。Noah の頁が、描く前に、選んだ表示（明るい・暗い）の印を `<html>` に付けるため |
| `tests/noah-home-signals.test.mjs` | lint の指摘（1 行） |
| `tests/fixtures/noah/screen.mjs` | 画面の試験の台に `@/lib/noah-home-signals` を足した（2.2 の 9） |
| `components/noah-howto-card.tsx` と、試験 2 本 | 使い方のカードの外側を `<article>` から `<section>` に（一覧の中の `<article>` を「Agent のカード」として数える試験と混ざるため）。ホームが「開いた事を数える通信」を出すようになった分、「通信は 2 つだけ」「GET だけ」という試験の期待に 1 つ足した |

### 3.3 この会話の作業場所にしか無い物（新しい会話には、無い）

この会話の作業場所（クラウドの 1 台）は、会話が終わると消える。**GitHub に push した物だけが残る。**

| 物 | 場所 | 新しい会話で要る時 |
| --- | --- | --- |
| 段 2 の担当 F が、開発サーバーで確かめた時の写真と script（変更そのものは、枝に push 済み） | `/tmp/claude-0/s/526911486087/scratchpad/stage2/f/`（`phone-skeleton.png`・`pc-skeleton.png`・`phone-retry.png`・`check.mjs`・`check-pages.mjs`・`check-retry.mjs`） | 要らない。取り込んだ後に、付録 A の script で、もう一度見る（4.3 の手順 3） |
| 本番から読んだ見本（一覧の 1 頁目・2 頁目・「献立」の 0 件・組み合わせの一覧） | `/tmp/claude-0/s/526911486087/scratchpad/stage1/*.json` | 付録 A の `curl` で、もう一度読む |
| 本番の一覧 4,414 件の写し | `/tmp/claude-0/s/526911486087/scratchpad/prod/noah-all.json` | 要らない（検索の言葉のデータは、枝に入っている） |
| 変える前の main の写し（試験を比べる用） | `/home/claude/wt/main` | `git worktree add --detach <場所> origin/main` で作り直す |

コードと文書は、全部 GitHub に push してある。**同じ会話のまま Opus に切り替えても、新しい会話の Opus に渡しても、失う物は無い。** 同じ会話で続けると、上の表の見本と、試験を比べる用の写しを、作り直さずに使える。それだけの違い。

### 3.4 動いている作業・待っている物

- **動いている作業は、無い。待っている物も、無い。**（2026-12-11 05:20）
- 担当 F（保存先で止めない）は終わった。Fable が報告を読み、変更をコミットして push した（枝 `claude/noah-first-result-wp-f`、`7a8439fa`）。Fable の見直しの結果と、取り込んだ後に入れる直しは、4.3 の手順 2 の 7〜10。
- 担当 G（詳細）も終わっている（4.3 の手順 2 の 4〜6）。

## 4. 残りの作業（上から順に）

### 4.1 始める前（毎回）

1. `pwd` で作業場所を確かめる。リポジトリは `/home/claude/rock`。無ければ（新しい会話）、その会話の決まりで `iceiceice999/rock` を push できる形で clone する（履歴は浅くてよい）。
2. `AGENTS.md` と `CLAUDE.md` を読む（読む順・検索の決まり。**`rg` の結果には、いつも `| cut -c1-240` を付ける。** 1 行が何万字もあるファイルがある）。
3. 最新の main を取る: `git fetch --depth=50 origin main`。`git log origin/main -5 --format='%h %an %s'` で、何が入ったかを見る。
4. **比べる元を作る**（「main で通る試験が、枝で落ちない」を確かめるため）:
   - main の写し: `git worktree add --detach /home/claude/wt/main origin/main`（もうある時は `git -C /home/claude/wt/main checkout --detach origin/main`）。`ln -s /home/claude/rock/node_modules /home/claude/wt/main/node_modules`。`(cd /home/claude/wt/main && node scripts/generate-private-modules.mjs)`。
   - 終わったと確かめる方法: `git -C /home/claude/wt/main log -1 --format=%h` が、`origin/main` と同じ。
5. `node_modules` が無い時だけ `npm ci --no-audit --no-fund`（22 秒ほど）。

### 4.2 段 1 を main へ入れる

枝: `claude/noah-first-look-20261211`。実装は済んでいる。残りは 8 つ。

1. **main を取り込む。** `git checkout claude/noah-first-look-20261211 && git merge origin/main`。ぶつかったら、5 章の「取り込む時の決まり」で解く。
   - 終わったと確かめる方法: `git status` にぶつかりが無い。`npm run map:check` が通る。
2. **公開前の検査の記録を作り直す。** 段 1 は `app/layout.tsx` と `components/noah-shell.tsx` を変えた。この 2 つは、`scripts/web-security-evidence.mjs` の `WEB_SECURITY_INPUTS`（指紋を見るファイルの一覧）に入っているので、`data/web-security-response-current.json` の指紋と合わなくなり、`tests/release-readiness.test.mjs` の 15 個と `npm run release:check` が落ちる。
   - 手順: (a) `NODE_OPTIONS=--max-old-space-size=3584 npm run build`。(b) 手元の本番の形のサーバーを起こす: `npm start`（`scripts/start-local-web.mjs`。wrangler が `http://127.0.0.1:8787` で待つ。番号が違う時は、出力を読んで合わせる）。裏で動かし、つながるまで待つ。(c) `node scripts/check-web-security-response.mjs http://127.0.0.1:8787 --record-local-production`。(d) サーバーを止める（自分が起こした物だけ）。(e) `git diff --stat data/web-security-response-current.json` で、このファイルだけが変わった事を見る。
   - 終わったと確かめる方法: `node --experimental-strip-types --test tests/release-readiness.test.mjs` の落ちる数が、main の写しで流した時と同じ。`npm run release:check` が、main の写しと同じ結果。
   - **`docs/evidence/` の中のファイルは、さわらない**（`scripts/record-web-security-evidence.mjs` は、そこへ書くので使わない）。
   - だめな時は、5 章の「検査の記録を作り直せない時」。
3. **検査を流す。** 1 つずつ。
   - `NODE_OPTIONS=--max-old-space-size=3584 npm run typecheck` → エラー 0。
   - `npm run lint:product` → 指摘 0。
   - `npm run map:check` → 通る。
   - `npm test > <記録> 2>&1`（10〜20 分）。同じ命令を、main の写しでも流す。落ちた試験の名前（行の頭が `not ok` の行）を、2 つの記録から取り出して比べる。
   - 終わったと確かめる方法: **枝で落ちて、main で通る試験が 0 個。** 1 個でもあれば、原因を調べて直す（試験を消さない。期待を直してよいのは、1.2 で決めた事で画面の言葉や並びが変わった所だけ。直した所は PR の本文に書く）。
   - この作業場所だけで落ちる試験がある（`mcp-connector`・`migration-aliases`・`undici-dependency-security` など。通信や git の事情）。main の写しでも同じように落ちるので、比べれば分かる。
4. **画面を確かめる。** 付録 A の script で、390px と 1280px。開発サーバーは `cd /home/claude/rock && (npx vinext dev --port 3311 > <記録> 2>&1 &)`、記録に「Local: http://localhost:3311/」が出たら使える。終わったら `pkill -f "vinext dev --port 3311"`。
   - 見る事: (a) 最初の HTML に `background:#080808` がある。(b) ホームのカードの表紙で、日本語の題名が「…」で切れていない（見本の 1 枚目「文字整形Agent（購入テスト）」が、折り返して全部読める。本番の見本は、登録なしの人の一覧なので、この 1 枚が入っている。直したコードでは、本番で審査者ではない人には出なくなる）。(c) スマホの下の 3 つが「ホーム／検索／保存」。(d) メニューに「使い方」がある。(e) 初めて開いた時、一覧の 1 枚目に「使い方」のカードが出て、× で消せ、開き直すと出ない。(f) `/noah?q=献立` で、「こんだて」のカードと、「この困りごとを Eve に伝えて、Agent を作る」のボタンが出る。(g) `/noah/pain` の見本が 3 つ出て、戻るリンクが「ホームへ戻る」。(h) 横にはみ出さない。コンソールに、赤い誤りが無い（手元の API が 401・503 を返す分は、数えない）。
   - **写真を、ノエルさんに見せる**（`SendUserFile`）。
   - 終わったと確かめる方法: (a)〜(h) を、1 つずつ「見た」と報告に書ける。
5. **記録を書く。** 付録 D の下書きを使う。`CHANGELOG.md` の先頭の `## 2026-12-11`（日付が変わっていたら、その日の見出しを先頭に足す）の下に 1 行。`codex/tasks/00-index.md` の 250 の行を「✅ PR #<番号>」に（番号は、PR を作った後で入れ直す）。`docs/products/noah.md` の「新しい記録」の先頭に、日付付きで。`README.md` は、さわらない。
6. **push して、PR を作る。** `git -c push.negotiate=true push origin claude/noah-first-look-20261211`。PR は付録 C の命令。本文は付録 D の型。
7. **CI を待って、結果を比べる。** `gh api repos/iceiceice999/rock/commits/<枝の先頭の SHA>/check-runs --jq '.check_runs[] | "\(.name) \(.status) \(.conclusion)"'`。`verify` は、main でも赤い。`verify` の記録（`gh api repos/iceiceice999/rock/actions/jobs/<id>/logs`）から落ちた試験の名前を取り、**main の最新の `verify` の記録**の名前と比べる。
   - 終わったと確かめる方法: PR だけで落ちる試験が 0 個。`verify` 以外の検査（CodeQL、SPIDER など）は、main と同じ結果。
8. **main へ入れる。** `gh api -X PUT repos/iceiceice999/rock/pulls/<番号>/merge -f merge_method=merge`。入れる直前に、もう一度 `git fetch origin main` をして、main が進んでいたら、取り込んで 3 をやり直す（`AGENTS.md` §8）。
   - 入れた後: `codex/tasks/00-index.md` と `CHANGELOG.md` の PR の番号が合っているかを見る。合っていなければ、次の段の枝で直す。
   - **本番への公開（Sites）は、しない。**（6 章）

### 4.3 段 2 を仕上げて main へ入れる

枝: `claude/noah-first-result-20261211`（作業場所は `/home/claude/wt/s2`）。設計は [仕様書 251](spec-251-first-result.md)。

1. **担当 F の変更は、もう枝にある。頼み直さない。** F は終わり、Fable が報告を読んで、コミットして push した（`origin/claude/noah-first-result-wp-f`、`7a8439fa`。24 ファイル）。新しい会話で始める時は、`git fetch origin 'refs/heads/claude/noah-first-*:refs/remotes/origin/claude/noah-first-*'` で、この枝を手元に持ってくる。手順 2 へ進む。
   - **万一、この枝が GitHub に無い時だけ**（`git ls-remote origin claude/noah-first-result-wp-f` が空）: 仕様書 251 の 2 章を、付録 B の型で、Opus の担当に頼み直す。作業用の写しは `git worktree add /home/claude/wt/f -b claude/noah-first-result-wp-f origin/claude/noah-first-result-20261211` で作り、`node_modules` をつなぐ。頼む文には、「前の担当 E から引き継いだ事」として、次を書く: (1) `components/noah-pin-home.tsx` の `key` は `lang` を含む（「学ぶ」の頁の時は含まない）。(2) `lib/noah-agent-directory-api.ts` の並べる順は、選ぶ → 小さな Agent を分ける → おすすめ順 → 小さな Agent を置く → 先頭の列（`ja` でホームの既定の時）→ 動画を前に（`ja` 以外の時）→ 購入テストを 1 枚目に（審査者の時）。`fingerprint` は、`lang` がある時だけ印に入る。足す「登録なしの人として数えた指紋」は、同じ式で、`owner` だけを `null` にした物。(3) 小さな Agent のカード（`card.instant`）には、保存と「表示しない」が無い。(4) 日本語のホームでは、カードに `homeVideo` の印が付かない。
2. **段 2 の枝に、順に取り込む。** 作業場所は `/home/claude/wt/s2`（無ければ `git worktree add /home/claude/wt/s2 claude/noah-first-result-20261211`）。
   1. 段 1 の枝: `git merge claude/noah-first-look-20261211`（段 1 の後の直しと、この引き継ぎ書が入る）。
   2. 担当 G: `git merge --no-ff origin/claude/noah-first-result-wp-g`。G が変えたのは、詳細の部品（`components/noah-detail-plain.tsx`・`noah-ready-detail.tsx`・`noah-detail-template.tsx`・`noah-agent-explanation.tsx`・`noah-guided-detail.tsx`・`noah-usage-guide.tsx`・`noah-discovery-detail.tsx` と CSS 2 つ）、lib（`noah-detail-plain.ts`・`noah-steps.ts`・`noah-explanation-source.ts`・新規 3 つ・辞書）、試験（新規 3 本と、期待を直した 4 本）。E の変更とは、ファイルが重ならない。
   3. 担当 F: `git merge --no-ff origin/claude/noah-first-result-wp-f`。F が変えたのは、門（`components/noah-browser-access.tsx`・`lib/noah-browser-start.ts`・新しい `lib/noah-open-pages.ts`）、殻（`components/noah-shell.tsx`・`noah-account-menu.tsx`・`noah-trial-entry.tsx`）、ホーム（`components/noah-pin-home.tsx`・`noah-pin-grid.tsx`）、一覧の API（`lib/noah-agent-directory-api.ts`）、待つ間の画面（`components/noah-loading.tsx` と CSS）、本人が要る読み込みを待たせた 3 つの部品（`components/noah-companion-tutorial.tsx`・`noah-store-guide.tsx`・`noah-agent-feedback.tsx`）、`scripts/noah-prod-check.mjs`、試験（新しい 4 本と、直した 4 本）、試験の台。**Fable が、作業フォルダを変えない試し方（`git merge-tree --write-tree`）で、1 → 2 → 3 の順に取り込んでみた。3 つとも、ぶつかる所は無かった（2026-12-11 05:20。段 2 の枝が `9ea49cf1` の時）。** F と G は、同じファイルを 1 つもさわっていない。F は、担当 E と同じファイル（`noah-pin-home.tsx`・`noah-pin-grid.tsx`・`noah-agent-directory-api.ts`）をさわっているが、E の変更の上で作ってある。後で main を取り込んで、ここがぶつかった時は、F の側を土台にして、main の側の差分だけを足す。
   4. **G の後に、まとめる人が入れる直し（Fable が決めた）**:
      - `components/noah-project-detail.tsx`: Noah の中で頼めない Agent の 1 行（「Noah の中では、まだ頼めません。配布元で使えます。」）と 2 つの操作を、画面につなぐ。G は骨組み（`unavailable` という引数）まで作ったが、実際に「登録に必要な情報が不足しています」を出しているこのファイルは、G の持ち場の外だった。`NoahGuidedDetail` に、`unavailable={!training && detail.connection.kind === 'setup' ? { sourceHref: card.external ? card.href : null, eveHref: engineeringEveHref('create', locale) } : undefined}` を渡す（`engineeringEveHref` は `@/lib/noah-engineering-eve`。変数の名前は、ファイルを読んで合わせる）。試験を 1 つ足す（頼めない Agent の詳細で、名前のすぐ下にこの 1 行があり、Eve へのリンクの URL に、Agent の名前が入っていない）。画面の試験の台が `@/lib/noah-engineering-eve` を知らなければ、台に足す。
      - `components/noah-detail-fallback.tsx`: 使い方の札「入力・操作・出力」を、G が直した `components/noah-detail-plain.tsx` と同じやり方で「1・2・3」にする（同じ画面の言葉を、2 通りにしない）。その後、「入力」「操作」「出力」の鍵を、ほかで使っていなければ、辞書から消す。使っていれば、残す。
      - `components/noah-discovery-detail.tsx` は、どこからも読まれていない部品だと分かった。**消さない**（消すのは、頼まれていない）。そのまま置く。
   5. G の報告で、Fable が「このままでよい」と決めた、設計書と違う所: 外側の「操作の流れと道具」は開いたまま（中に、仕事の一覧・「切る」・共有がある）で、その中の「この Agent でできる事」だけを「開発者向けの定義」としてたたむ。Eve へのリンクの言葉は、今の画面の言葉。「この例で試す」は、入れる欄が 1 つで、値が文字の見本だけに出す（55 件のうち 47 件）。「返った物」の語は、表の `expect`（正規表現）が、ただの語の並びの時だけ出す。
   6. 変える前から落ちていて、**直さない**試験: `tests/noah-back-navigation.test.mjs` の 2 つ、`tests/noah-ready-ui.test.mjs` の 2 つ（「保存」と「切る」の順）、`tests/noah-detail-plain.test.mjs` の 1 つ（「安全のために」の順）。`tests/eve-chat-ui.test.mjs` は、時々落ちる（1 つだけで 3 回流して、通る回があれば、時々落ちる物として PR の本文に書く）。main で数え直した時に、これらが main で通るようになっていたら（PR #261 などで直った）、こちらの枝でも通るように、原因を調べて直す。
   7. **F の報告で、Fable が「このままでよい」と決めた、設計書と違う所（4 つ）**:
      - 続きの頁が 409（一覧が更新された）で、本人が変わっていた時は、前の本人の印が無くても、自動で最初から読み直す。409 は、API が「登録なしの並びと同じなら続ける」をもう試して、並びが違うと分かった後だから、読み直すのが正しい。
      - 「表示しない」を押して、保存先を待った後も本人の印が無い時（登録なしのまま）は、今のとおり、空の印で送る。
      - Noah の門（`components/noah-browser-access.tsx`）の外で使われる所（`useNoahBrowserReady()` の既定値が `true` の所）では、保存先を待たない。門が無いと、待ちを解く人がいないため。
      - トラのごほうびの読み込み（`tiger-reward?device=`）を、保存先ができてからにした（設計書に無い直し）。本人が無い時に呼ぶと 204 が返り、端末の札を消してしまうため。正しい直し。
   8. **F の後に、まとめる人が入れる直し（Fable が決めた。3 つ）**:
      - **スマホで初めて開いた人の、画面のずれを無くす。** 今は、一覧が来ると、格子の先頭に「はじめての方へ」のカードが 2 列分で入り、本物のカードが、灰色の枠より約 360px 下にずれる。直し方: `components/noah-pin-home.tsx` で、使い方のカードを出す条件（今は `lead` を作る式の中の `showFirstJobs && !searchQuery && !source && !topic && howto.show`）を、1 つの変数にする。スマホの並び（`NoahDeck` の `end` の中）で、一覧を待っている間（`!current`）、この条件が真なら、灰色の枠（`<NoahLoading … variant="cards"/>`）の**前に**、同じ使い方のカードを、灰色の枠（`components/noah-loading.tsx`）と同じ格子の `<ul>`（class は `components/noah-agent-pin.module.css` の `grid`。属性は `data-agent-pin-grid="list"` と `data-mobile-home-grid=""`）で包んで出す。中身は、今の `lead` と同じ `<li data-noah-howto="">` のままにする。そうすると、同じ CSS の決まり（`.grid[data-mobile-home-grid] > li[data-noah-howto] { grid-column: 1 / -1; }`）が効いて、一覧が来た後と同じ高さになる。`noah-pin-home.tsx` は、今この CSS を読み込んでいないので、import を 1 行足す。PC では入れない（PC の使い方のカードは、格子の 1 ますで、上下にずれない）。
        - 終わったと確かめる方法: 付録 A の script を、スマホ幅（390px）・cookie なし（初めての人）で流し、「灰色の枠の 1 枚目の上端」と、一覧が来た後の「本物のカードの 1 枚目の上端」の差が 8px 以下。使い方のカードを閉じた人（cookie `noah_howto` がある）では、待つ間にも出ない。
        - **2 回試しても 8px 以下にならない時、または、変更が 40 行を超える時**は、元に戻して、PR の本文の「残った事」に「スマホで初めて開いた人だけ、一覧が来た時に 1 回、約 360px ずれる」と書く。段 2 を止めない。
      - **押した時の操作 2 つを、保存先ができてから送る。** (1) 困りごと（`/noah/pain`）の「消えた・消えなかった」の記録: `components/noah-pain-entrance.tsx` の `record`。(2) 詳細の頁の「接続の準備」: `components/noah-provider-runner.tsx` の `prepare`。どちらも、部品の先頭で `const browserReady = useNoahBrowserReady();`（`./noah-browser-ready`）を読み、関数の `try {` のすぐ内側の 1 行目に `if (!browserReady) await noahBrowserStarted();`（`@/lib/noah-browser-start`）を足す。**`if (!browserReady)` を必ず付ける。** 門の外では、待ちを解く人がいないので、付けないと 15 秒待って失敗する。同じ書き方の実例は、`components/noah-pin-home.tsx` の `scopeRequest` の行。15 秒たっても保存先ができない時は、今ある `catch` が、今ある失敗の文を出す（新しい文は足さない）。試験を 1 つずつ足す（保存先がまだの時に押すと、保存先ができるまで `fetch` が呼ばれず、できた後に 1 回呼ばれる）。試験の台が、この 2 つの部品に `@/lib/noah-browser-start` を渡していなければ、台に足す。
        - **1 つの部品で、変更が 15 行を超える時**（試験を除く）は、その部品は直さず、PR の本文の「残った事」に書く。どちらも、画面で何かを選んだ後に押す物で、ふつうは保存先のほうが先にできる。
      - **直さない物**: スマホの 1 枚ずつの並びのカード（`components/noah-swipe-card.tsx` の `NoahSwipeCard`）の `key` に、本人の印が入っている。印が後から入る時に、今見ている 1 枚が、1 回だけ作り直される。見た目は変わらないので、そのまま置く。
   9. **F が「変える前から落ちている」と報告した 8 つの試験の扱い**:
      - `tests/noah-back-navigation.test.mjs` の 2 つ、`tests/noah-ready-ui.test.mjs` の 2 つ: 手順 6 のとおり。直さない。
      - `tests/noah-first-job-ui.test.mjs` の 3 つ、`tests/noah-shelf-packages-home.test.mjs` の 1 つ: **F の枝は、段 1 のまとめの直し（コミット `a2f8d7df`。この 2 本の試験の期待に「ホームの数を数える通信」を足した）を含んでいない。段 2 の枝は、含んでいる。** 取り込んだ後の段 2 の枝では、通るはず。取り込んだ後に、この 2 本だけを流す（`node --experimental-strip-types --test --test-concurrency=2 tests/noah-first-job-ui.test.mjs tests/noah-shelf-packages-home.test.mjs`）。
        - 通った場合: 何もしない。
        - 落ちて、理由が「`/api/noah/discover?scope=1` という、数に入っていない通信が出た」の場合: 試験の期待を直さない。F の実装の誤りとして直す。この通信は、「頁を読み始めた時に、保存先がまだ無かった」時だけ出す決まり（仕様書 251 の 2.4）。この試験の画面は、最初から保存先がある。
        - 落ちて、理由が「日本語のホームで、動画が先頭に来ない」の場合: 担当 E が決めたとおりの動き（日本語のホームは、動画を前に出さず、先頭の 30 枚を出す）。試験の期待を、この動きに合わせて直し、PR の本文に書く。
        - それ以外の理由の場合: 原因を調べて、コードの側を直す。
   10. F が手元で見た見本の一覧（本番から読んだ `page0.json`）に「文字整形Agent（購入テスト）」が入っていた件: **誤りではない。** この見本は、段 1 を入れる前の本番から読んだ物。段 1 で、サーバー側が、審査者にだけ出すように直してある（`lib/noah-agent-directory-api.ts`）。本番に出た後に、登録なしで `https://avoado.si/api/noah/discover?source=&order=hot&cursor=0&lang=ja` を読み、「購入テスト」が無い事を確かめる（4.5 の手順 2）。
   - 終わったと確かめる方法: 仕様書 251 の 1.6・2.8・3.7 の試験が通る。`NODE_OPTIONS=--max-old-space-size=3584 npm run typecheck` がエラー 0。
3. 段 1 が main に入った後で、4.2 の 1〜8 と同じ事を、この枝でする。違う所:
   - 手順 2（検査の記録）: F が `components/noah-shell.tsx` をさわるので、作り直しが要る。
   - 手順 4（画面）で見る事: (a) サーバーが返す `/noah` の HTML に「保存先を準備しています…」が無く、ヘッダーと、カードの形の枠がある。(b) カードが、保存先の返事より前に出る。(c) 日本語のホームの 1〜6 枚目が、小さな Agent（こんだて・わりかん・たんごカード・やること・もちもの・きめる）。顔の表紙で、下に「登録なし・その場で答えます」。押すと `/noah?helper=<id>` が開く。(d) 7 枚目からが、`data/noah-home-front.json` の順。(e) 動画の表紙に、日本語の短い題が重なっている。(f) `/noah?q=献立` の 1 枚目が「こんだて」。(g) Agent の詳細（見本の一覧から、接続できる物を 1 つ、外で見つかった物を 1 つ）で、道具の一覧が 1 回だけ、使い方の札が 1・2・3、文字だけの表紙がぼかされていない、外で見つかった物は名前のすぐ下に「Noah の中では、まだ頼めません。」。(h) `/noah/manage/cloud` は、今のとおり「保存先を準備しています…」で待つ。
   - 付録 A の script は、段 2 では、一覧の見本を「日本語の時の並び」にできない（並べ直すのはサーバー側で、手元の D1 は空）。(c)(d) は、試験（`tests/noah-directory-home-front.test.mjs`）と、公開の後の本番で確かめる。script では、見本の JSON の先頭に、小さな Agent のカード（`{"id":"noah-wish:menu","name":"こんだて","summary":"献立と、買い物の一覧を作ります。","summaryJa":"献立と、買い物の一覧を作ります。","provider":"Noah","host":null,"users":0,"oneTap":true,"topic":"life","shape":0,"savedIn":[],"href":"/noah?helper=menu","external":false,"instant":"menu"}`）を手で足して、見た目だけを見る。
   - **ノエルさんに見せる写真**: 日本語のホームの先頭（スマホ幅と PC 幅）、小さな Agent のカード、動画の題、詳細の前と後。
4. **道具の言葉を、目で見直す。** `data/noah-tool-plain-ja.json` から無作為に 30 個取り、`data/noah-tool-summary-ja.json` の同じ道具の説明と並べて読む。説明に無い事を言っている行があれば、その行を消す（消すと、今の文のまま出る）。Fable が 14 個見た時は、全部、説明のとおりだった。

### 4.4 段 3 を作って main へ入れる

枝: `claude/noah-find-20261211`。設計は [仕様書 252](spec-252-find-and-be-found.md)。もう入っている物: 設計書、作業票、つなぎ目の仮の部品（`components/noah-search-near.tsx`・`lib/noah-structured-data.ts`・辞書 2 つ）、`data/noah-search-tags-ja.json`。

1. 段 2 が main に入った後で、この枝に main を取り込む。
2. **担当 J・L・M・N を、Opus に頼む**（付録 B の型。持ち場は仕様書 252 の 0 章の表）。4 人は同時に進められる。作業用の写しを 4 つ作る。開発サーバーは、同時に 1 人だけ（仕様書 252 の 7 章）。
   - 担当 T（検索の言葉を書く）は、もう済んでいる。頼まない。
3. 担当ごとに、報告を読み、見直して、取り込む（下の「見直しの点」）。N の報告にある「組み合わせの一覧の通信を後に回す」は、L の持ち場（`components/noah-pin-home.tsx`）なので、取り込んだ後で、まとめる人が入れる（仕様書 252 の 6.2）。
4. 4.2 の 1〜8 と同じ事を、この枝でする。違う所:
   - 手順 2（検査の記録）: L が `app/noah/page.tsx` を、N が `components/noah-shell.tsx` をさわるので、作り直しが要る。
   - 手順 4（画面）で見る事: (a) 検索欄を開くと、入れる前は「最近の検索」と、時間に合う例。入れている間は、小さな Agent と、検索の結果の上から 5 つ。(b) 近い物を出している時、一覧の上に帯が出る。(c) `/llms.txt` が開く。(d) Agent の詳細の HTML（`curl`）に、名前・説明・`application/ld+json` がある。(e) `/noah?pack=revenue` の題名が「収益業務パック — Noah」。(f) 日本語のまま `/noah` を開いた時、訳の文（例 `Browse Agents`）が入ったファイルを読み込まない。
5. **30 語を数える**（段 3 の合格の条件）。公開の後に、本番で、改善案の付録の 30 語（確定申告、英語、宿題、献立、家計簿、翻訳、要約、議事録、履歴書、旅行、レシピ、副業、稼ぐ、ブログ、動画編集、画像、勉強、健康、メール、天気、PDF、Excel、LINE、子ども、引っ越し、就活、英会話、ダイエット、写真、音楽）を、`https://avoado.si/api/noah/discover?q=<語>&source=&order=hot&cursor=0&lang=ja` で 1 回ずつ読む（読むだけ）。件数と 1 位の名前を表にする。合格は、0 件が 0 語、1 位が的外れな語が 3 語以下。的外れかどうかは、1 位の説明を読んで、入れた語と関係があるかで決める。結果は、PR か `docs/products/noah.md` の記録に書く。

### 4.5 全部が main に入った後

1. **本番に出たかを見る**（読むだけ）。`curl -s https://avoado.si/noah | grep -c 'background:#080808'` が 1 以上なら、段 1 が出ている。出ていなければ、まだ公開されていない。公開は、しない（6 章）。ノエルさんに「main には入った。本番には、まだ出ていない」と伝える。
2. **本番に出た後**: `npm run noah:prod:check -- https://avoado.si --out=/tmp/<場所>`（読むだけの検査。Git の外へ出す）。結果を、記録に書く。段 2 が出た後は、結果の `firstCard`（`/noah` を、登録なしのスマホ幅で 3 回開いて、最初のカードが見えるまでの秒数と、2.5 秒を超えたかの印）も、記録に書く。2.5 秒を超えていても、検査は落ちない。超えていた時は、その秒数をそのまま書き、「段 3 の『軽くする』で見直す」と添える。あわせて、登録なしで `curl -s 'https://avoado.si/api/noah/discover?source=&order=hot&cursor=0&lang=ja' | grep -c '購入テスト'` が 0 である事を見る（段 1 の直し）。接続から成果までの一周は、5 章の「本番の一周」。
3. **片付ける。** 作業用の写し（`git worktree remove`）、手元の一時ファイル。取り込み済みの `claude/noah-first-*-wp-*` の枝は、手元の物だけ消す（GitHub に push していない）。
4. **最後の報告**（1.3 の形）。7 章の質問を、もう一度並べる。

### 見直しの点（担当の報告と差分を読む時）

**どの担当でも**: 持ち場の外のファイルを変えていないか（`git status --short`）。`drizzle/`・`drizzle-main/` などに migration を足していないか。`docs/evidence/`・`archive/` をさわっていないか。試験を消していないか。今ある試験の期待を直した所が、決めた事に合っているか。新しい言葉が、5 言語の辞書に入っているか。

**担当 F（保存先で止めない）**。**Fable が報告を読んで、見直しを済ませた**（結果は 4.3 の手順 2 の 7〜10）。F の報告には、下の点の全部の答えがあった: 待たずに描く頁は `lib/noah-open-pages.ts` の式だけで決めている。読み込みの調べの表に、全部の頁がある。`?scope=1` は一覧を読まない。開発サーバーで、390px と 1280px の両方で、hydration の誤りは 0。保存先の返事を 3 秒おくらせても、カードは 2.3 秒（スマホ）・1.8 秒（PC）で出た。`/noah/manage/cloud`・`/noah/saved`・`/noah?package=x`・`/noah?tab=tools` は、今のとおり待つ。取り込んだ後に、まとめる人は、下の点を、4.3 の手順 3 の画面の確かめで、もう 1 回だけ見る（Noah の全部の頁を包む門の動きが変わるので、いちばん気を付ける所）。

- 門が、待たずに描く頁を、`lib/noah-open-pages.ts` の式だけで決めているか。`/noah/manage/…`・`/noah/saved`・`/noah/profile`・`/noah/engineering`・`/noah/account` が、今のとおりか。
- 報告の「読み込みの調べ」の表に、ホーム・学ぶ・困りごと・使い方・ガイド・Blog・規約・詳細 2 つの、全部の頁があるか。「すぐ呼んでよい」に分けた物が、本当に、本人が無くても 200 を返すか（入口のコードを 1 つ読んで確かめる）。
- 一覧の API: 指紋が合わない時に受けるのは、**並びが同じで、本人だけが「無し」から「あり」に変わった時だけ**か。本人が A から B に変わった時、並びが違う時は、今のとおり 409 か（試験にあるか）。
- `?scope=1` が、一覧を読まずに返すか。
- 圏外の時の遊び、失敗した時の「再試行」、`/noah/account` が、今のとおりか。
- 開発サーバーで、hydration の誤りが無い事を、390px と 1280px の両方で見たか。写真があるか。無ければ、まとめる人が付録 A の script で見る。

**担当 G（詳細）**: Fable が報告を読んで見直した（4.3 の手順 2 の 4〜6）。取り込んだ後に、画面で、「この例で試す」を押しただけでは送らない事と、提供者の原文が下に残っている事を、1 回見る。

**担当 J（探す）**: 検索していない時の並びが、変える前と同じか（後ろへ回す決まりを除く）。`tests/noah-search-terms.test.mjs` を 1 行も変えずに通しているか。英字の短い語が、語の途中に当たっていないか（「LINE」が「bellineai」に当たらない。5 章）。

**担当 L（サーバー側で描く）**: 登録なしの人の 1 頁目だけを使い回しているか。**保存先のある人の頁を、ほかの人に出していないか**（使い回す変数に、本人の頁が入らない事。試験にあるか）。待つ上限（1,200 ミリ秒）を超えた時に、今のとおり動くか。詳細の HTML に、本人の物（つながっているか、保存、王冠）が入っていないか。

**担当 M（見つけてもらう）**: `/llms.txt` に、数や、確かめていない事が書いていないか。サイトマップの日付が、元のある物だけか。

**担当 N（軽くする）**: `noahTranslate` の結果が、全部の鍵と言葉で、変える前と同じか（試験にあるか）。作った表のファイルを Git に入れるかどうかが、今ある `generate-private-modules` の扱いと同じか。

## 5. 先に決めてある判断（〜の場合は〜する）

**取り込む時の決まり（main とぶつかった時）**

- `CHANGELOG.md`・`docs/structure/07-decisions-from-minutes.md`・`codex/tasks/00-index.md`・`docs/noah/README.md`・`docs/products/noah.md` は、**両方を残す**（`AGENTS.md` §8）。日付の新しい物が上。同じ日なら、main の行を上に、こちらの行をその下に。
- `lib/noah-i18n.ts` の import と並びの行は、両方を残す。
- `tests/fixtures/noah/screen.mjs` は、両方の対応を残す。
- `data/web-security-response-current.json` がぶつかった時は、main の側を取り、4.2 の手順 2 で作り直す。
- コードがぶつかった時は、両方の変更の意図を読んで、両方が生きる形に手で合わせる。片方を丸ごと捨てない。意図が読めない時は、そのファイルを変えた main の PR の本文を読む（`gh api repos/iceiceice999/rock/pulls/<番号> --jq .body`）。それでも決められない時は、取り込みを止めて、ノエルさんに聞く。

**検査の記録を作り直せない時（4.2 の手順 2）**

- この作業場所で、手元の本番の形のサーバー（wrangler）が起きない時は、3 回まで原因を調べる（記録を読む。番号を変える。`npm run build` をやり直す）。
- それでもだめな時: PR は作るが、**main へ入れない**。PR の本文に「公開前の検査の記録（`data/web-security-response-current.json`）を作り直せていない。`release:check` と `tests/release-readiness.test.mjs` の 15 個が落ちる」と書く。ノエルさんに、「Mac で、この枝を開き、`npm run build` → `npm start` → 別の端末で `node scripts/check-web-security-response.mjs http://127.0.0.1:8787 --record-local-production` を流し、変わった `data/web-security-response-current.json` をこの枝にコミットしてほしい」と頼む（ノエルさんは、Mac の Codex に渡せる）。待つ間に、次の段の、待たなくてよい所を進める。

**試験が、枝だけで落ちる時**

- 画面の言葉や並びが、1.2 の決めで変わった事が原因の時: 試験の期待を、新しい決めに合わせて直す。PR の本文に、ファイル・前の期待・後の期待・理由を書く。
- 「画面の試験の台に、… がありません」の時: `tests/fixtures/noah/screen.mjs` に、その lib の対応を足す（通信も保存もしない lib なら、本物を渡す）。
- それ以外の時: コードを直す。試験は直さない。

**並びやカードで迷った時**

- `data/noah-home-front.json` の id が、一覧に無い時: 飛ばして並べる（コードは、もうそうなっている）。ファイルは直さない。公開の後、本番のホームの先頭 30 枚を読み、無かった id を、ノエルさんへの報告に書く。
- 動画の付け替えを、ノエルさんが「元に戻して」と言った時: `lib/noah-assigned-pin-videos.ts` の、その行の相手を、行の上のコメントの「元は …」の相手に戻す。
- 札の言葉は「紹介のみ」。「紹介」に戻さない（別の辞書に、人を紹介する意味の訳があり、英語で Referrals と出る）。
- スマホの下の「保存」の英語は、今の辞書の「Save」のまま（7 章の質問）。

**検索で迷った時**

- 英字だけの短い語（4 字以下。LINE、PDF、API など）は、語の途中に当てない。語の境目（前後が英字・数字ではない所）でだけ当てる。今ある `noahSearchMatcher` がどう当てているかを読み、そうなっていなければ、担当 J に、この決まりと試験（「LINE」が「bellineai」「sharpest-line」に当たらず、「LINE Bot」に当たる）を足してもらう。
- 有名なサービスに、名前から分かる検索の言葉を足す事は、**しない**（7 章の質問の答えが来るまで）。
- 検索の言葉のデータに、説明に無い事を言っている言葉を見つけた時: その言葉だけを消す。Fable が消した例: 「1c-odata-mcp」の「ロシア」、「Nibbu」の「メニュー表示」、「Toys Hub」の「アルバニア」。
- 「Uncensored」と書かれた画像のモデル 3 件（名前に MOSS-Image Uncensored、Qwen-Image … Uncensored）が、成人向けを隠す今の仕組み（`lib/noah-adult.ts` の `noahAdultCard`）に当たっているかを、段 3 の時に読んで確かめる。当たっていない時は、コードを変えず、7 章の質問 7 に足して報告する。

**本番の一周（1.2 の 7）**

- `npm run noah:prod:check -- https://avoado.si --out=<場所> --write` が、何を押すかを、先に `scripts/noah-prod-check.mjs` で読む。
- 押すのが「登録なしのブラウザで、無料の Agent への接続と依頼。作った物は最後に消す」の範囲に収まり、登録・購入・eSIM を押さない時だけ、1 回流す。流すのは、段 2 が本番に出た後。
- 範囲を超える時（登録が要る、お金が動く、消せない物が残る）は、流さない。7 章の質問 10 として、ノエルさんに聞く。

**ほかの会話とぶつかった時**

- main に、Noah のホーム・検索・詳細をさわる PR が入って、こちらの設計と食い違う時（例: ホームの形が変わった）: 新しい日付の本人の決めが勝つ（`AGENTS.md` §3）。`docs/structure/07-decisions-from-minutes.md` の先頭を読み、こちらの決め（2026-12-11 03:32）より新しい本人の言葉があれば、そちらに合わせる。Claude が決めた行どうしなら、ノエルさんに聞く。

## 6. やってはいけない事と落とし穴

1. **本番の D1 に migration を流さない。migration のファイルも足さない。** 数える物は R2 に置いてある（`lib/noah-home-signals-server.ts`）。
2. **本番（avoado.si）へ公開しない。**（Sites への保存・公開は、この作業の外。`AGENTS.md` §8 は「main への反映に続けて Sites へ保存・公開」と書いているが、この作業場所には、公開の道具も資格も無い。定期の作業が、最新の main を公開する事がある。だから、**main に入れた物は、本番に出る前提で確かめる**。）
3. **本番に書き込まない。** 読むだけ（`GET`）はよい。接続・依頼・保存・登録・購入・eSIM は押さない。例外は、5 章の「本番の一周」だけ。
4. **`docs/evidence/` と `archive/` を、さわらない。**
5. **force push をしない。公開済みの履歴を書き換えない。** 枝を作り直したい時は、新しい名前の枝を作る。
6. **本人の確認（`lib/noah-browser-session.ts`・`lib/request-auth.ts`）の中身を変えない。**
7. **数字（月額など）を変えない。「解約しにくい」「データ無制限」を画面に書かない。**
8. **Private Pixel、Pro、robo data bank、MATOU、Princeton の物は、さわらない。**
9. 落とし穴: **機械が小さい（2 コア・8GB）。** 型の検査・build・開発サーバー・全部の試験を、同時に 2 つ動かさない。担当に頼む時も、同じ決まりを書く。
10. 落とし穴: **担当は、コミットしない決まりで動いている。** 報告が届いたら、まとめる人が差分を読んでからコミットする。担当の写しで、動いている途中に `git stash` や `git checkout` をしない。
11. 落とし穴: **`rg` の結果を、切らずに出さない。** `app/globals.css` は、1 行が何万字もある。
12. 落とし穴: **main は、1 時間に何回も進む。** PR を作ってから入れるまでに進んだら、取り込んで、検査をやり直す。
13. 落とし穴: **言葉の辞書の鍵は、日本語の文そのもの。** 同じ文が、ほかの辞書に別の意味で入っている事がある（「紹介」）。新しい言葉を足す前に、`rg -n "'<その文>'" lib/noah-i18n*.ts | cut -c1-200` で探す。

## 7. ノエルさんに聞く事

答えを待たずに進められる物は、今の決めで進めてある。答えが来たら、直す。

1. **先頭の 30 枚**（`data/noah-home-front.json`）を見て、並べ替える・外す・足す物はあるか。7 枚目からの 24 枚は: Limpide tools（数学の問題）、amigurumi.ai（あみぐるみ）、Life Scenario（子どもへの声のかけ方）、Loafy（パン作り）、IDPhoto.ai（証明写真）、Dream Interpreter AI（夢）、KIKARET（日本の保育施設）、fluxink（手書きを文字・数式に）、Naelos.ai（星）、Atmy air quality（空気）、Mappit（ニュースを地図で）、FamilyLore（古い手紙）、Memegician（ミーム）、MakeViral（AI 動画）、OpenStays（旅の宿）、Keenable Web Search、file2markdown、supershopping、Apex AI Academy、Agenlify、kavel、e/acc（AI のニュース）、echoteka（音の仕上げ）、AlpiX（ピクセル）。
2. **動画の付け替え**は、これでよいか。付け替えた 9 本: 空を飛ぶ女性 → Dream Interpreter AI と OpenStays、台所 → Loafy、手芸の部屋 → amigurumi.ai、動物のアニメ → Memegician、音楽フェス → echoteka、火の魔法 → MakeViral、トラックのロボット → kavel、光る手 → fluxink。**人をつかむ場面と、なぐる場面の 2 本は、ホームで前に出さない**ようにした。相手が Noah の中で頼めない 6 本（チェス、サッカー、スケートボードなど）は、中身に合う動画なので付けたままにし、ホームでは前に出さない。
3. **困りごとの見本 3 つ**は、これでよいか。「ネットでシャツを買う時、サイズが合うか分からない。毎回15分くらい調べている。」「子どもの社会性と感情の学び（SEL）の力の意味を知りたい。調べるのに毎回10分かかる。」「パスポートの証明写真の大きさや決まりが分からない。調べるのに30分かかった。」。2 つ目は言葉が難しい。
4. 札の言葉は「**紹介のみ**」でよいか（Noah の中で頼めない Agent のカード）。
5. **図解の表紙（task 131）のための本番 D1 の列**を、流してよいか。開いている PR #267（足すだけの migration は、その都度の許可が要らない）との関係も含めて。
6. **本番への公開**は、誰が、いつするか。定期の公開に任せてよいか。
7. **載せる物の見直し**: 一覧にある、ゲームのチート・MOD の束（数十件）、成人向けの物、説明に使い道が書かれていない 694 件を、どうするか（隠す・後ろへ回す・そのまま）。
8. **有名なサービス**（Notion・Zoom・Sentry・Fireflies など。説明がカテゴリ 1 語だけ）に、名前から分かる検索の言葉を足してよいか。足すと「議事録」で Fireflies が当たる。説明に無い事を足す事になる。
9. スマホの下の「保存」の**英語の訳**を、「Save」から「Saved」に変えるか（「保存」という鍵は、ほかの画面でも動詞として使われている。変えるなら、下の帯だけ別の鍵にする）。
10. **本番の一周**の検査（`--write`）が、決めた範囲（登録・購入・eSIM を押さない）に収まらない時、どうするか。
11. 改善案の合格の条件のうち、**人に試してもらう物**（初めての 5 人のうち 4 人が 3 分以内に成果、詳細を 10 秒見て「何を入れると何が返るか」を言える）は、ノエルさんが行う。手伝える事（見せる画面の用意、記録の紙）があれば、言ってほしい。

## 付録 A. 画面を確かめる script

手元の開発サーバーにつなぎ、一覧の API を、本番から読んだ見本に差し替えて、画面の写真を撮る。リポジトリには置かない（一時の道具）。

見本を読む（読むだけ。置き場所は、Git の外）:

```bash
F=/tmp/noah-fixtures && mkdir -p $F
curl -s -m 60 'https://avoado.si/api/noah/discover?q=&source=&order=hot&cursor=0&firstJobs=1&homeVideos=1' -o $F/page0.json
c=$(python3 -c "import json;print(json.load(open('$F/page0.json'))['nextCursor'])")
curl -s -m 60 "https://avoado.si/api/noah/discover?q=&source=&order=hot&cursor=$c&homeVideos=1" -o $F/page1.json
curl -s -m 60 'https://avoado.si/api/noah/discover?q=%E7%8C%AE%E7%AB%8B&source=&order=hot&cursor=0' -o $F/q-kondate.json
curl -s -m 60 'https://avoado.si/api/noah/combinations' -o $F/combinations.json
```

script（`node check.mjs <番号> <写真の置き場所> <見本の置き場所>`）:

```js
import { createRequire } from 'node:module';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
const require = createRequire('/home/claude/rock/');
const { chromium } = require('playwright');   // 入っている。playwright install はしない
const [port, out, fixtures] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const base = `http://localhost:${port}`;       // 127.0.0.1 ではつながらない
const fx = (name) => readFileSync(`${fixtures}/${name}`, 'utf8');
const report = { html: {}, runs: [] };
const first = await fetch(`${base}/noah`).then((r) => r.text());
report.html.dark = first.includes('background:#080808');
report.html.gateText = first.includes('保存先を準備しています');
const browser = await chromium.launch();
for (const [label, width, height] of [['phone', 390, 844], ['pc', 1280, 900]]) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, locale: 'ja-JP' });
  const page = await context.newPage();
  const errors = [], calls = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
  page.on('pageerror', (e) => errors.push(`pageerror: ${String(e).slice(0, 300)}`));
  await page.route('**/api/noah/**', async (route) => {
    const url = new URL(route.request().url());
    calls.push(`${route.request().method()} ${url.pathname}${url.search.slice(0, 90)}`);
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body });
    if (url.pathname === '/api/noah/session') return json('{"connected":true,"created":false}');
    if (url.pathname === '/api/noah/combinations') return json(fx('combinations.json'));
    if (url.pathname === '/api/noah/home-signal') return route.fulfill({ status: 204, body: '' });
    if (url.pathname === '/api/noah/discover') {
      if (url.searchParams.get('scope') === '1') return json('{"ownerScope":null}');
      if (url.searchParams.get('q')) return json(fx('q-kondate.json'));
      if ((url.searchParams.get('cursor') ?? '0') === '0') return json(fx('page0.json'));
      return json(fx('page1.json'));
    }
    return route.continue();
  });
  const run = { label, errors, checks: {} };
  await page.goto(`${base}/noah`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#noah-collection li a', { timeout: 90000 }).catch(() => { run.checks.cards = 'カードが出ない'; });
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${out}/${label}-home.png` });
  run.checks.cardCount = await page.locator('#noah-collection li').count();
  run.checks.howto = await page.locator('[data-noah-howto]').count();
  run.checks.overflowX = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  run.checks.bottomNav = await page.locator('nav[aria-label="ホーム"] span').allInnerTexts().catch(() => []);
  run.checks.backLabels = await page.evaluate(() => [...document.querySelectorAll('a,button')].map((e) => (e.textContent || '').trim()).filter((t) => /戻る$/.test(t)));
  await page.goto(`${base}/noah?q=${encodeURIComponent('献立')}`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(6000);
  await page.screenshot({ path: `${out}/${label}-zero.png` });
  run.checks.zeroText = await page.locator('#noah-collection').innerText().then((t) => t.replace(/\s+/g, ' ').slice(0, 400)).catch(() => '');
  await page.goto(`${base}/noah/pain`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(5000);
  await page.screenshot({ path: `${out}/${label}-pain.png`, fullPage: true });
  run.calls = calls.slice(0, 40);
  report.runs.push(run);
  await context.close();
}
await browser.close();
writeFileSync(`${out}/report.json`, JSON.stringify(report, null, 1));
console.log(JSON.stringify(report, null, 1).slice(0, 6000));
```

- 写真は、自分でも開いて見る（表紙の題名が切れていないか、枠がずれていないか）。
- メニューの中（「使い方」）、使い方のカードを消す動き、詳細の頁は、この script に足して撮る。
- 段 1 の時点では、門が保存先を待つ。上の差し替え（`/api/noah/session` に、すぐ「つながった」と返す）で、門が開く。

## 付録 B. 担当（Opus）への頼み方の型

1 人に 1 つの持ち場。作業用の写しを 1 つずつ作る:

```bash
git -C /home/claude/rock worktree add /home/claude/wt/<名前> -b <段の枝の名前>-wp-<名前> <段の枝の名前>
ln -s /home/claude/rock/node_modules /home/claude/wt/<名前>/node_modules
(cd /home/claude/wt/<名前> && node scripts/generate-private-modules.mjs)
```

頼む文に、必ず書く事（段 1・段 2 で使った型）:

1. 役割（「段 N の担当 X（何をする人か）を、設計のとおりに実装する」）。
2. 作業場所（その写しのフォルダ。最初に `cd` と `pwd`。ほかのフォルダと `/home/claude/rock` 本体は、さわらない）。`npm ci` はしない。
3. 最初に読む物（`AGENTS.md`、設計書の 0 章・自分の章・共通の決まりの章、設計書が名前を挙げているファイル）。
4. やる事（設計書のどの節か。持ち場は 0 章の表の自分の行だけ。つなぎ目の仮の部品は、形を変えない）。
5. 守る事: migration を足さない。コミットしない。`rg` はパスを絞り、`| cut -c1-240`。試験は関係する物だけ（`node --experimental-strip-types --test tests/<名前>.test.mjs`）。`npm test` の全部と `npm run verify` は流さない。型の検査は最後に 1 回だけ `NODE_OPTIONS=--max-old-space-size=3584 flock /tmp/claude-0/s/526911486087/scratchpad/tsc.lock npm run typecheck`。開発サーバーは、許した担当だけ、同時に 1 人。変える前から落ちている試験は直さず、落ちる数が増えない事だけ確かめる（関係する試験を、変える前に 1 回流して控える）。試験を消さない。今ある試験の期待を直すのは、決めた事で動きが変わった所だけ。新しい言葉は `t('日本語の文')` と、自分の辞書に 5 言語。画面の部品が新しい lib を読む時は、`tests/fixtures/noah/screen.mjs` に対応を足す。
6. 最後の報告の形（変えたファイル、どう作ったかと設計書と違う所、試験の命令と結果、直した今の試験、できなかった事と持ち場の外で直してほしい所）。

## 付録 C. PR の作り方（REST）

```bash
gh api repos/iceiceice999/rock/pulls -f title='<題>' -f head='<枝>' -f base='main' -f body="$(cat <本文のファイル>)" --jq '.number,.html_url'
gh api repos/iceiceice999/rock/commits/<SHA>/check-runs --jq '.check_runs[] | "\(.name) \(.status) \(.conclusion)"'
gh api -X PUT repos/iceiceice999/rock/pulls/<番号>/merge -f merge_method=merge --jq '.merged,.sha'
```

PR の終わりの行は、その時の会話が指示する形に合わせる。

## 付録 D. 記録に書く文の下書き

**PR の本文の型**（段ごとに、中身を入れ替える）:

```
## 何を変えたか
（設計書の表の行を、やさしい文で 5〜10 行）

## なぜ
2026-12-11 に本番を登録なしの人の目で調べた結果（docs/noah/improvement-proposal-20261211.md）。本人の指示（03:32）「全部完全にやって実装 push mergeまで／設計はここで、実装はopusで」。決めた事は docs/structure/07 の同じ日の行。

## 確かめた事
- typecheck / lint:product / map:check / build: 結果
- 試験: 全部で N 個。落ちた物は M 個で、どれも main（<SHA>）でも落ちる物。枝だけで落ちる物は 0 個。
- 画面: 390px と 1280px で見た事（箇条書き）
- 公開前の検査の記録（data/web-security-response-current.json）を作り直した。理由: <変えた入力のファイル>

## 直した今の試験（決めた事で、画面の言葉や並びが変わったため）
- <ファイル>: 前の期待 → 後の期待（理由）

## していない事
- 本番の D1 は、さわっていない。migration は、足していない。
- 本番への公開は、していない。

## 残っている事・本人に聞く事
（docs/noah/handoff-20261211-noah-improvement.md の 7 章から、この段に関係する物）
```

**段 1 で直した今の試験**（PR の本文に書く）:

- `tests/noah-first-job-ui.test.mjs`: 収益業務パックのカードの位置（先頭 → 30 枚目より後ろ。続きが無い時は末尾）。利用が 1 人の時に「人が利用」が出ない。ホームの通信に `/api/noah/home-signal` が加わった（2 か所）。
- `tests/noah-shelf-packages-home.test.mjs`: 「GET だけ」に、`/api/noah/home-signal` の POST を足した。
- `tests/noah-help-tap.test.mjs`・`tests/noah-marketplace-unified.test.mjs`: 戻るリンクの言葉（「マーケットへ戻る」「タイムラインへ戻る」→「ホームへ戻る」）。
- `tests/noah-home-unification.test.mjs`: スマホの下の 3 つ（「探す／検索／保存済み」→「ホーム／検索／保存」）。メニューに「使い方」。
- `tests/noah-stats.test.mjs`: 差し替える部品の一覧に、ホームの数の lib を 1 行足した（期待は変えていない）。

**`CHANGELOG.md`（段 1）**:

```
- Noah の改善の段 1「見た瞬間を直す」を入れた（本人の指示 03:32「全部完全にやって実装 push mergeまで」。案は docs/noah/improvement-proposal-20261211.md、設計は docs/noah/spec-250-first-look.md）。表紙の日本語の題名を 3 行まで折り返す。「文字整形Agent（購入テスト）」は審査者にだけ出す。収益業務パックと FX のカードは最初の 30 枚より後ろ（準備中の物は出さない）。人数・王冠・コメントの数は 5 人から。検索が 0 件の時に、その場で答える小さな Agent・Eve・困りごとへ渡す。困りごとの見本を 3 つ替え、日本語の人には、ほかの国・ほかの言葉だけの道具を出さない。/noah の最初の HTML から暗い背景。戻るリンクを「ホームへ戻る」に、/noah/publish の旧名を Noah に、スマホの下を「ホーム／検索／保存」に、残りの枠を「今日の無料クラウド　残り N%」に、eSIM の題を「続けて使うための eSIM」に。「使い方」をメニューと、初めての人への 1 回だけのカードに。ホームの数（開いた人のうちカードを押した割合、検索のうち 0 件の割合）を、人を見分けない数だけ R2 に数える。本番の D1 はさわっていない（task 250、PR #<番号>）。
```

**`docs/products/noah.md` の「新しい記録」（段 1）**:

```
### 2026-12-11 — 初めての人の目で直す（段 1）

本番を、登録なしのスマホ幅と PC 幅で開いて調べた（docs/noah/improvement-proposal-20261211.md）。最初の画面で、題名が切れる・1 枚目が試験用の商品・検索が 0 件で行き止まり、の 3 つが目立った。段 1 で、この 3 つと、呼び名・暗い背景・「使い方」への道を直した。中身は CHANGELOG の同じ日の行。効果は、ホームの数（/noah/review/stats/internal の「ホームの数」）で見る。段 2（最初の成果まで）と段 3（探す・見つけてもらう）は、task 251・252。
```

**`codex/tasks/00-index.md`**: 250 の行の最後の欄を「✅ PR #<番号>」に。段 2・段 3 の時に、251・252 の行を足す（241 の行の下、250 の行の後）:

```
| 251 | [251-noah-first-result.md](251-noah-first-result.md) | Noah の改善 段 2「最初の成果まで」: その場で答える小さな Agent 12 個を一覧と検索に、日本語のホームの先頭を手で選んだ列に、動画の表紙の付け替え、保存先の用意で画面を止めない、詳細を人の言葉に（道具 1,614 個の言葉）（本番の D1 はさわらない） | ✅ PR #<番号> |
| 252 | [252-noah-find-and-be-found.md](252-noah-find-and-be-found.md) | Noah の改善 段 3「探す・見つけてもらう」: 検索を当たり方の点で並べる（検索の言葉 3,720 件）、近い物を出す、国と言葉で後ろへ回す、最初の 20 枚と詳細をサーバー側で描く、構造化データ、/llms.txt、サイトマップの日付、言葉のファイルを分ける（本番の D1 はさわらない） | ✅ PR #<番号> |
```

`docs/noah/README.md` の先頭の段落（改善案の行）に、段 2・段 3 の設計書へのリンクを足す。
