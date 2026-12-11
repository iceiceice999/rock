# 引き継ぎ書 — モデルの棚を Eve につなぐ作業（2026-12-11。Claude Fable → Opus）

作成: 2026-12-11 05:40 ごろ（日本時間）。書いた人: Claude（Fable 5.2）。読む人: 続きをする Opus と、本人（ノエル）。

**この 1 枚を読めば、続きができます。** 読む人は、元の会話を一度も見ていない前提で書いています。本人の指示は、2026-12-11 04:50 の「Fable の頭脳が要る部分だけを今のうちに終わらせ、残りは Opus が一人で迷わず最後までできるように、引き継ぎ書と設計書にする」です。

## 0. 最初に読む 3 つの事

1. **何の作業か。** Eve（Agent を作る AI）が、Agent につなげる LLM を「モデルの棚」から選べるようにする作業です。設計は終わり、実装も 7 つのコミットで終わっています。設定は全部が既定で閉で、今の動きは変わりません。
2. **残っている事。** 別の会話の PR #268 と、中身の一部と作業票の番号がぶつかりました。重なる所を外して 1 つにまとめ、検証し、記録を書き、PR を出して main へマージする事が残っています。手順は 5 章に、順番どおりに書いてあります。
3. **判断は、もう済んでいます。** どちらに寄せるか・何を外すか・迷った時にどうするかは、4 章と 6 章に答えを書きました。5 章の手順は、判断なしで進められます。

## 1. 目的と、本人が言った事・決めた事

### 1.1 この会話の目的

本人は 2026-12-11 04:02 に、前の会話の書き起こしを添えて、こう言いました。

> 設計書作ってopusに実装させてpush merge

添えられた書き起こしの中身は、次の 3 つです（2 人の会話の音声メモと、それへの Claude の答え）。

| # | 話 | 中身 |
| --- | --- | --- |
| 1 | Eve の儲け所 | Eve は、Agent をビルドする時に一番合う LLM を使う設計。分野ごとの小さい LLM を自社でたくさん作り、最後は「自分の会社の LLM を使っているのと同じ」にしたい。他社の LLM には、ホットペッパーの広告のように、お金を多く払うと優先的に当たる枠を売る（30万・50万・100万）。「検証ページ」「ランキング」「検証数 10」のような見せ方。自社の LLM を使ってもらうとデータがたまる |
| 2 | Higgsfield の GPU | RTX PRO 6000 は 1 時間 98 クレジット（答え済み） |
| 3 | 無料の枠 | アカウントを何個も作って無料の枠を回し続ける案は、Claude が断った。代わりに、会社として起業向けの支援枠へ申し込む道を答えた |

### 1.2 本人が決めた事（理由つき。出典はリポジトリの中）

| いつ | 本人の言葉 | 意味 | 出典 |
| --- | --- | --- | --- |
| 12-11 03:06 | 「うん」 | 掲載料は月 30万・50万・100万円の 3 段 | [モデルの棚の設計書](model-shelf-design-20261211.md) 0.1 |
| 12-11 03:41 | 「うん」 | お金を払った提供元を、Eve の自動の選択でも優先する | 同 0.1b |
| 12-11 03:41 | 「だめ」 | Eve の出し方の文（「最も適した LLM をつなげてビルドする」）は変えない | 同 0.1b |
| 12-11 03:41 | 「だめ」 | 利用者に「広告枠の優先を使わない」の切り替えを出さない | 同 0.1b |
| 12-11 03:41 | 「うん」 | 値段は、請求を変えない影の計算 30 日から始める | 同 0.1b |
| 12-11 03:41 | 「実装は全部opusで、実装push mergeまで全部やって」 | この件の実装は Opus。push とマージまで行う | 同 0.1b |
| 12-11 04:02 | 「設計書作ってopusに実装させてpush merge」 | この会話への指示（1.1） | この会話 |
| 12-11 04:31 | 「任せる」（別の会話） | 掲載の段を見る時の実費の幅。Claude が 10% に決めた | PR #268 の本文 |
| 12-11 04:50 | 「Fable の枠を節約したい」 | Fable は頭脳が要る部分だけ。実装・試験・push・PR・マージは Opus。引き継ぎ書を書く | この会話 |

本人の、いつもの決まり（この作業に関わる物）:

- コミットの作者は `noellesugar99 <noellesugar99@users.noreply.github.com>`。コミットする人（committer）は Claude のままでよい。
- 分からない点は、遠慮せず全部聞く。ただし、長い作業は、許可を待って止まらない。答えが要らない部分は先に進める。
- 手を抜いて曖昧にしない。試験を消さない。
- 最後に「わかった事・やった事・次の事」を短くまとめる。やさしい言葉で、省略しない文で書く。

## 2. ここまでにやった事・分かった事・だめだった事

### 2.1 やった事

| 順 | やった事 | 残っている物 |
| --- | --- | --- |
| 1 | リポジトリを読み、同じ音声メモの設計書（[モデルの棚の設計書](model-shelf-design-20261211.md)）と作業票 245・246・224 が、別の会話で先にできている事を確かめた | — |
| 2 | 「まだ誰も手を付けていない続き」を、この会話の持ち分に決めた。式（task 245）を、Eve の実際の流れにつなぐ段 | — |
| 3 | 設計書 [モデルの棚をつなぐ設計書](model-shelf-wiring-20261211.md) を書いた | コミット `c4fdbe3d` と、この引き継ぎ書と同じコミット |
| 4 | 作業票 `codex/tasks/247-eve-shelf-wiring.md` を書いた（番号は 248 に付け替える。5 章の手順 9） | 同上 |
| 5 | 抽出の例題の組（10 問）を、Fable が書いた | `data/eve-shelf-exams/extract-v1.json` |
| 6 | Opus（下請けの担当）が、作業票のとおりに実装した。7 つのコミット。新しい試験 69 本が全部通った | 3 章の表 |
| 7 | Fable が、判断が要る所を見直した（選ぶ所のつなぎ込み、広告枠の表示、Opus が書いた例題の組 3 つ） | 直す所は 1 つ（5 章の手順 7） |
| 8 | 別の会話の PR #268 とのぶつかりを見つけ、合わせ方を決めた | 4 章 |

### 2.2 分かった事（設計の元になった事実）

- **Eve が LLM を決める所は 2 つある。** 「ビルド用の LLM」（設計案から実行手順を 1 回書く。20B か 120B を、設計案の言葉で選ぶ）と、「つなげる LLM」（依頼のたびに成果を作る。新しい Agent は、いつも 20B）。棚をつなぐ先は、後の方です。根拠は `lib/noah-cloud-api.ts` の `runtimeModel: personal.noahAutomation.value.model ?? NOAH_CLOUD_MODEL`。
- **クラウドの実行器は、20B と 120B の両方を、今も受け付ける。** だから、Agent に実行モデルを保存するだけで足り、実行器（`services/noah-cloud-agents/`）は変えなくて済みます。
- **自分用 Agent の依頼には、検収がまだ無い。** 実行器が文を返したら「返った」になるだけです。このため、値段・掲載の段・学習の入口は、検収の仕組みができるまで動きません（設計書 5.3）。
- **棚の中身は、月に 1 回しか変わらない決まり。** 値段は月の 1 日に 1 回、掲載の契約は月の 1 日から 1 か月。だから、月ごとに 1 ファイルに固定できます。
- **20B と 120B は、まだ 1 回も例題で測っていない。** 棚の台帳の例題の結果は、全部が空です。設定を開けても、今のまま動きます。

### 2.3 試して、だめだった事と、その理由

| 試した事 | 結果 | 理由と、代わりの方法 |
| --- | --- | --- |
| `gh pr list` で PR を調べる | 403 | この環境は GitHub の GraphQL を使えない。`gh api repos/iceiceice999/rock/pulls?...`（REST）を使う |
| 全体の `npx tsc --noEmit`・`npm run lint:product` | OS に止められる（exit 137） | この環境のメモリーは 8GB。足した・変えた file だけに絞って回す（5 章の手順 11） |
| 20B・120B を例題で測る | していない | Cloudflare の鍵が要る。Claude は鍵を入力しない。無料の割当も使う。本人の許可が要る（8 章の問 2） |
| 影の計算を、仕事の記録（JSON）に残す形 | 実装したが、取りやめる | PR #268 が、同じ事を別の表で作った（4 章の決め 1） |
| 画面の試験 `tests/noah-personal-agent-ui.test.mjs` | この変更で 1 本落ちる | 試験の台が、決まった一覧の file しか読み込めない。台に 2 行足せば通る（5 章の手順 8。足してよいと決めた） |

前から不安定な試験（この作業のせいではない。Opus が main でも落ちる事を確かめた）:

- `tests/eve-chat-ui.test.mjs` の「build home opens with the wish composer and examples, then returns to the conversation layout」（main でも 3 回のうち 2 回落ちる）
- 「saving to a board shows the mark before the reply and puts it back when the save fails」
- 「the shell moves without reloading, mounts the navigation feel once, and the market detail closes by going back」

## 3. 今の状態（2026-12-11 05:40）

| 物 | 状態 |
| --- | --- |
| リポジトリ | GitHub `iceiceice999/rock`。この会話の作業場所は `/home/claude/rock`（クラウドの作業場所。新しい会話からは見えない） |
| main の先頭 | `84f49f8d`（PR #266 の後）。PR #261（落ちていた試験 33 件の直し）・#262・#264・#265・#266 が入っている |
| 作業ブランチ | `claude/eve-shelf-wiring-20261211`。リモートに push 済み（この引き継ぎ書のコミットまで） |
| この作業の PR | **まだ無い**（5 章の手順 13 で作る） |
| 動いている作業 | 無い。実装した Opus は、報告を出して終わった |
| 待っている物 | PR #268 が main に入る事。本人の答え（8 章） |

作業ブランチのコミット（古い順）:

| コミット | 中身 |
| --- | --- |
| `c4fdbe3d` | 設計書・作業票・抽出の例題の組（Fable） |
| `6a635ae9` | 棚の台帳の読み取り `lib/eve-shelf-ledger.ts` と試験 |
| `abba20dd` | 例題の組の読み取り・採点 `lib/eve-shelf-exam.ts`、例題の組 3 つ（分類・統合・計画） |
| `3729bd3a` | 月の締め `lib/eve-shelf-month.ts`、影の計算の純関数 `lib/eve-shelf-shadow.ts`（後で消す） |
| `d7e7e0cd` | 道具 `scripts/eve-shelf.mjs`、最初の棚の台帳 `data/eve-model-shelf/2026-12.json`、`lib/eve-shelf-current.ts` |
| `87e2c7a8` | 選ぶ所 `lib/eve-shelf-select.ts`・`lib/eve-shelf-server.ts`、`lib/noah-personal-agents.ts` へのつなぎ込み、Agent の詳細の表示、訳 |
| `f974c936` | 影の計算を仕事の記録につなぐ（**取り消す。5 章の手順 2**） |
| `c12900a3` | サービスの 1 枚に節を足す、地図に話題を足す（地図の分は、main に合わせて外す） |
| （この後） | 設計書の直し・作業票への追記・この引き継ぎ書（Fable） |

ほかの会話の、関わる PR:

| PR | 中身 | この作業との関係 |
| --- | --- | --- |
| #268（開いている） | 掲載の段の実費の幅（基準の 1.1 倍）、移行 0072（表 `eve_model_shelf`・`eve_step_prices`・`eve_step_shadow`）、影の計算の記録、審査者の口 `GET /api/noah/step-shadow`。作業票は `codex/tasks/247-eve-model-shelf-stage2.md` | **番号（247）と、影の計算の記録がぶつかる。** 4 章の決めで、こちらが寄せる |
| #267（開いている） | 本番の D1 への移行のうち、足すだけの物は、その都度の許可が要らない決まりに直す | 直接は関わらない。この作業は、移行を足さない |
| #257・#258・#250 | Agent の市場、奥の入口、負の周期表 | 同じ file は触らない。追記型の文書（CHANGELOG など）だけ重なる |

## 4. Fable が決めた事（判断の答え）

PR #268 とのぶつかりについて、次のとおりに決めました。理由も書きます。5 章の手順は、この決めをそのまま実行する物です。

| 決め | 中身 | 理由 |
| --- | --- | --- |
| 1 | **影の計算の記録は、PR #268 の物を使う。** こちらの「仕事の記録の JSON に残す形」（コミット `f974c936` と `lib/eve-shelf-shadow.ts`）は、取りやめる | 同じ事を 2 つ作らない。PR #268 は、仕事の記録を変えずに別の表へ書くので、より安全。審査者の口もある。元の設計書を書いた会話が、本人とやり取りしながら作った物 |
| 2 | **棚の台帳の正本は、月ごとのファイル。** PR #268 の表 `eve_model_shelf`・`eve_step_prices` は、本番の D1 の中の写しとして使う。Eve が選ぶ時に読むのは、ファイルだけ | お金で順が変わる所は、PR で確かめてから入り、Git に履歴が残る形がよい。同じ月・同じ設計案で、いつでも同じ LLM が選ばれる。PR #268 の表は、今は空で、埋める仕事も書く画面も無い |
| 3 | **上乗せの率と、円への直し方は、PR #268 の定数と関数を使う**（`lib/eve-step-shadow.ts` の `EVE_STEP_SHADOW_MARKUP_BPS`・`eveCloudCostMilliYen`）。棚の台帳のファイルから、`markupBps` と `yenPerUsd` を外す。値段の行には、その月に使った率を写す | 同じ数を 2 か所に持つと、片方だけ変えた時に食い違う |
| 4 | **月の締めは、PR #268 の表 `eve_step_shadow` から書き出した行を読む** | 影の計算の正本が、その表になったため |
| 5 | **棚の 30 日の数は、検収の結果がある件だけで数える。** 検収の結果が無い件は、試行にも実費にも入れない | 品質（通った件 ÷ 試行）と、検収済み 1 件あたりの実費（実費 ÷ 通った件）は、分子と分母が同じ集まりでないと狂う。検収を一部の件だけに行う形にしても、狂わない |
| 6 | **この作業の作業票の番号は、248 に付け替える** | PR #268 が先に 247 を使って PR を出した。main と開いている PR で、248 は空いている |
| 7 | **地図（`data/repo-areas.json`）は、main の今の定義に合わせる。** こちらが足した話題 `shelf` は外す | main の PR #266 が、話題 `model` に `shelf`・`step` の語を足した。同じ file が、2 つの話題に分かれないようにする |
| 8 | **画面の試験の台 `tests/fixtures/noah/screen.mjs` に、2 行を足してよい** | 試験の期待は変えない。台が読み込める file の一覧に、新しい file を 1 つ登録するだけ。足さないと、今ある試験が、試験の中身と関係なく落ちる |
| 9 | **分類の例題の 1 問を直す**（`classify-v1.json` の `d2-3`） | 入力に「使いやすいです」と「要望があって」の両方があり、札が「満足」とも「要望」とも読める。正解が 1 つに決まらない問いは、物差しにならない |
| 10 | **「例題に通った」は、10 問の全部に通った事**のままにする | Opus は「厳しすぎるかもしれない」と書いた。今の Mac での比べ方（全例の条件を満たした候補）と同じ決まりで、最初の測定の結果を見るまでは変えない。測った後に、通るモデルが 1 つも無い工程が多ければ、その時に見直す |
| 11 | **この PR は、PR #268 が main に入った後にマージする** | こちらのコードが、PR #268 の file（`lib/eve-step-shadow.ts`）を読むため |

## 5. 残りの作業（順番どおりに）

全部のコマンドは、リポジトリのルートで動かします。コミットは、毎回 `--author="noellesugar99 <noellesugar99@users.noreply.github.com>"` を付けます。コミットの題は日本語で、`Eve: …（task 248）` の形にします。本文の最後の 2 行（`Co-Authored-By:` と `Claude-Session:`）は、あなたの会話の決まりに従います。

### 手順 1. 作業場所を確かめる

```sh
cd /home/claude/rock && pwd && git status -sb | head -3 && git log --oneline -10
```

- 終わったと確かめる方法: ブランチが `claude/eve-shelf-wiring-20261211`。作業ツリーに変更が無い。先頭のコミットの題が、この引き継ぎ書を足した物。
- `/home/claude/rock` が無い時（新しい会話）: リポジトリ `iceiceice999/rock` を、書き込みの権限つきで作業場所に足して clone し、`git fetch origin claude/eve-shelf-wiring-20261211 && git checkout claude/eve-shelf-wiring-20261211`、その後に `npm ci`（数分）。
- 最初に `AGENTS.md`（120 行）と `CLAUDE.md` を読みます。このリポジトリの作業規則です。全体を検索しません。この引き継ぎ書が示した file だけを開きます。

### 手順 2. PR #268 と重なるコミットを取り消す

```sh
git revert --no-commit f974c936
git commit --author="noellesugar99 <noellesugar99@users.noreply.github.com>" -m "Eve: 影の計算を仕事の記録につなぐ変更を取り消す（task 248。PR #268 の表を使うため）"
```

- 触る file（取り消しで元に戻る物）: `lib/noah-cloud-api.ts`・`lib/noah-remote-work.ts`・`lib/noah-cloud-server.ts`・`lib/noah-intake-server.ts`・`app/api/noah/cloud-agents/result/route.ts`・`tests/eve-shelf-wiring.test.mjs`（W6〜W10 の分）。
- 終わったと確かめる方法: `rg -n "shelfShadow|stepPriceShadow" lib/noah-cloud-api.ts lib/noah-remote-work.ts lib/noah-cloud-server.ts lib/noah-intake-server.ts app/api/noah/cloud-agents/result/route.ts` が、何も出さない。`git diff c4fdbe3d HEAD -- lib/noah-cloud-api.ts lib/noah-remote-work.ts` が、何も出さない。

### 手順 3. main と PR #268 を取り込む

```sh
git fetch --depth=80 origin main
gh api repos/iceiceice999/rock/pulls/268 --jq '"state=\(.state) merged=\(.merged)"'
```

- `merged=true` の時: `git merge --no-commit origin/main`。
- `state=open` の時: main を取り込んだ後に、PR #268 のブランチも取り込む。
  ```sh
  git fetch --depth=80 origin '+refs/heads/claude/eve-model-shelf-stage2-20261211:refs/remotes/origin/claude/eve-model-shelf-stage2-20261211'
  git merge --no-commit origin/claude/eve-model-shelf-stage2-20261211
  ```
- `state=closed` で `merged=false` の時: 6 章の「PR #268 が閉じられた時」を読む。
- 「関係の無い履歴」と言われて取り込めない時は、`--depth=300` で取り直します。
- ぶつかる file と、直し方:
  - `data/repo-areas.json`・`docs/structure/09-repo-layout.md`: main の側にする（`git checkout origin/main -- data/repo-areas.json docs/structure/09-repo-layout.md`）。決め 7。
  - `docs/services/eve-model-shelf.md`: 両方を残す。PR #268 の文を先に、こちらの節「第 2 段 — 棚をつなぐ」を後に置く。こちらの節の直しは、手順 10。
  - `CHANGELOG.md`・`codex/tasks/00-index.md`・`docs/structure/07-decisions-from-minutes.md`: このブランチは、まだ触っていない。ぶつからないはず。ぶつかった時は、両側の行を残す（AGENTS.md §8）。
- コミット: `git commit --author="noellesugar99 <noellesugar99@users.noreply.github.com>" -m "最新の main（<先頭の番号>）と PR #268 を取り込む"`。
- 終わったと確かめる方法: `ls lib/eve-step-shadow.ts drizzle/0072_eve_model_shelf.sql` が、2 つとも出す。`git status --short` が空。`npm run map:sync && npm run map:check` が通る。

### 手順 4. 重なる物の残りを外す

1. `lib/eve-shelf-server.ts`: `shelfShadow` を消す（返す物の型・中身・`eveShelfShadow`・`EveShelfShadow`・`NoahCloudUsage` の import、先頭の注釈の `EVE_STEP_PRICE_SHADOW` の行）。残すのは `choose` だけ。
2. `git rm lib/eve-shelf-shadow.ts tests/eve-shelf-shadow.test.mjs`。
3. `lib/eve-shelf-month.ts`: `ShelfJobSample` の import をやめ、同じ file に次の型と関数を置く。
   ```ts
   /** 月の締めが数える 1 件。PR #268 の表 eve_step_shadow の 1 行から作る。 */
   export type ShelfMonthSample = { stepRef: string; modelRef: string; bucket: StepBucket | null; costMilliYen: number; accepted: boolean | null; finishedOn: string };
   /** 表 eve_step_shadow から書き出した 1 行を読む。step_ref・model_ref・cost_milli_yen のどれかが無い行と、形の合わない行は null（投げない）。 */
   export function shelfMonthSample(row: unknown): ShelfMonthSample | null;
   ```
   読む列は `step_ref`・`model_ref`・`bucket`・`cost_milli_yen`・`accepted`（1 は true、0 は false、null は null）・`created_at`（ミリ秒。`shelfDateJst` で日付にする）。
4. `scripts/eve-shelf.mjs`:
   - 命令 `shadow` を消す（審査者の口 `GET /api/noah/step-shadow` が、同じ表を出すため）。
   - `close` の `--jobs <file>` を `--shadow-rows <file>` に変える。file は、行の配列か、`wrangler d1 execute --json` の形（`[{ "results": [行…] }]`）の、どちらでも読めるようにする。読めなかった行の数を、標準エラーに 1 行で出す。
   - `exam` の実費: 20B と 120B の時は、問いごとの `noahCloudNeurons(入力, 出力, モデル)` を足し、`eveCloudCostMilliYen({ inputTokens, outputTokens, neurons })`（`lib/eve-step-shadow.ts`）で円の 1,000 分の 1 にする。引数 `--yen-per-usd` を消す。ほかのモデルは、`--input-usd-per-million` と `--output-usd-per-million` がある時だけ、`NOAH_CLOUD_YEN_PER_USD`（`lib/noah-cloud-contract.ts`）で円に直す。
5. `tests/eve-shelf-cli.test.mjs`: C6 から `shadow` の分を外し、`close --shadow-rows` に合わせる。この file は、この作業で足した試験なので、直してよい。
- 終わったと確かめる方法: `rg -n "eve-shelf-shadow|shelfShadow|ShelfJobSample|yen-per-usd" lib scripts tests app components` が、何も出さない。

### 手順 5. 棚の台帳の形を直す（決め 3）

1. `lib/eve-shelf-ledger.ts`:
   - 型 `ShelfLedger` と `readShelfLedger` から、`markupBps` と `yenPerUsd` を外す。一番外の鍵は、`schema`・`month`・`steps`・`rows`・`sponsors`・`prices` の 6 つちょうど。
   - 型 `ShelfLedgerPrice` に `markupBps: number` を足す（0〜10000 の整数。値段の行の鍵は 8 つちょうど）。
   - `shelfCandidates` の時間の決まりを、`row.medianMs30d >= 1 ? row.medianMs30d : exam ? exam.medianMs : 0` に変える（今は `row.attempts30d >= 1` で分けている）。
2. `data/eve-model-shelf/2026-12.json`: `markupBps` と `yenPerUsd` の 2 行を消す。
3. `tests/eve-shelf-ledger.test.mjs`・`tests/eve-shelf-month.test.mjs`・`tests/eve-shelf-select.test.mjs`・`tests/eve-shelf-files.test.mjs`・`tests/eve-shelf-wiring.test.mjs` の、見本の台帳を同じ形に直す。L7 の期待は「30 日の時間が 1 以上ならその値、0 なら例題の値」。
- 終わったと確かめる方法: `rg -n "yenPerUsd" lib scripts tests data` が何も出さない。`rg -n "markupBps" lib data tests` は、値段の行の所だけを出す。

### 手順 6. 月の締めを直す（決め 4・5）

`lib/eve-shelf-month.ts` の `closeShelfMonth`:

1. 入力の `samples` の型を `ShelfMonthSample[]` にする。
2. 行の 30 日の数は、**`accepted !== null` の件だけ**で数える。`attempts30d` はその件数、`accepted30d` は `accepted === true` の件数、`costMilliYen30d` はその件の `costMilliYen` の合計。`medianMs30d` は 0 にする（表に、時間の列が無い）。
3. 値段: `stepBaseline` に渡すのも、`accepted !== null` の件だけ。上乗せの率は `EVE_STEP_SHADOW_MARKUP_BPS`（`lib/eve-step-shadow.ts`）を読み、`stepPrice(baseline, 率)` に渡し、値段の行の `markupBps` に写す。
4. `tests/eve-shelf-month.test.mjs`: M3 の期待を「検収が `null` の件は、試行にも、通った件にも、実費にも数えない」に変える。M5・M6 の見本は、`accepted` が `true` か `false` の件で作る。
- 終わったと確かめる方法: `node --experimental-strip-types --test tests/eve-shelf-month.test.mjs` が全部通る。

### 手順 7. 分類の例題の 1 問を直す（決め 9）

`data/eve-shelf-exams/classify-v1.json` の、`id` が `d2-3` の問いの `input` を、次の文に替えます。`includes`（`要望`）と `excludes` は変えません。

```
ひとつ要望があります。色の種類を、もう少し増やしてほしいです。
```

その後に、台帳の hash を直します。

```sh
node --experimental-strip-types scripts/eve-shelf.mjs digest --set classify-v1
```

出た 64 文字を、`data/eve-model-shelf/2026-12.json` の `steps` の、`stepRef` が `classify` の行の `examSetSha256` に入れます。

- 終わったと確かめる方法: `node --experimental-strip-types scripts/eve-shelf.mjs check` が 0 で終わる。
- ほかの例題（抽出・統合・計画と、分類の残り 9 問）は、Fable が 1 問ずつ読んで確かめました。直しません。

### 手順 8. 画面の試験の台に、2 行を足す（決め 8）

`tests/fixtures/noah/screen.mjs`:

```js
import * as eveShelfSelect from '../../../lib/eve-shelf-select.ts';   // 5 行目の evePersonalBuild の import の下
      if (id === '@/lib/eve-shelf-select') return eveShelfSelect;      // '@/lib/eve-personal-build' の行の下
```

- 終わったと確かめる方法: `node --experimental-strip-types --test tests/noah-personal-agent-ui.test.mjs` が全部通る。
- PR の本文に「試験の台に足した 2 行と、その理由」を書きます（手順 13 の型に入っています）。

### 手順 9. 作業票の番号を 248 に付け替える（決め 6）

```sh
git ls-tree --name-only origin/main codex/tasks/ | rg "/(24[7-9]|25[0-9])-"     # 248 が空いている事を確かめる
git mv codex/tasks/247-eve-shelf-wiring.md codex/tasks/248-eve-shelf-wiring.md
```

次の file の中の「task 247」を「task 248」に、「247-eve-shelf-wiring」を「248-eve-shelf-wiring」に替えます。**この一覧の外は替えません。** PR #268 の file（`lib/eve-step-shadow*.ts`・`lib/eve-step-price.ts`・`lib/eve-model-shelf.ts`・`drizzle*/0072_*`・`codex/tasks/247-eve-model-shelf-stage2.md` など）の「task 247」は、PR #268 の作業票を指しているので、そのままにします。

- `lib/eve-shelf-ledger.ts`・`lib/eve-shelf-exam.ts`・`lib/eve-shelf-month.ts`・`lib/eve-shelf-current.ts`・`lib/eve-shelf-select.ts`・`lib/eve-shelf-server.ts`
- `scripts/eve-shelf.mjs`、`tests/eve-shelf-*.test.mjs`
- `lib/noah-personal-agents.ts`・`components/noah-personal-agents.tsx`・`lib/noah-i18n-engineering-eve.ts`（この作業で足した行だけ）
- `docs/noah/model-shelf-wiring-20261211.md`・`docs/noah/handover-model-shelf-wiring-20261211.md`・`codex/tasks/248-eve-shelf-wiring.md`・`docs/services/eve-model-shelf.md`（こちらの節だけ）

- 248 が使われていた時: main と、開いている PR（`gh api "repos/iceiceice999/rock/pulls?state=open&per_page=50" --jq '.[].number'` で番号を出し、それぞれの `files` を見る）で使われていない、一番小さい番号にします。
- 終わったと確かめる方法: `rg -n "task 247|247-eve-shelf-wiring" lib/eve-shelf-*.ts scripts/eve-shelf.mjs tests/eve-shelf-*.test.mjs docs/noah/model-shelf-wiring-20261211.md` が、何も出さない。
- すでに push したコミットの題に「task 247」が残ります。直しません（push した履歴は書き換えない）。PR の本文に 1 行書きます。

### 手順 10. サービスの 1 枚を直す

`docs/services/eve-model-shelf.md` の、こちらの節「第 2 段 — 棚をつなぐ」を、今の作りに合わせます。

- 影の計算を仕事の記録に残す、という文を消す。「影の計算の記録は、task 247（PR #268）の表を使う」と 1 行書く。
- 設定は `EVE_SHELF_SELECT`（新しい。既定は閉）だけを、この節の物として書く。
- 命令の一覧から `shadow` を消す。`close` の入力を「表 `eve_step_shadow` から書き出した行」と書く。
- 試験のコマンドを、`node --experimental-strip-types --test tests/eve-shelf-*.test.mjs` と `node --experimental-strip-types scripts/eve-shelf.mjs check` にする。

### 手順 11. 検証

```sh
node --experimental-strip-types --test tests/eve-shelf-*.test.mjs
node --experimental-strip-types --test tests/eve-step-price.test.mjs tests/eve-model-shelf.test.mjs tests/eve-step-shadow.test.mjs tests/noah-cloud-api.test.mjs tests/noah-cloud-work.test.mjs tests/noah-cloud-usage.test.mjs tests/noah-personal-agent-ui.test.mjs
node --experimental-strip-types scripts/eve-shelf.mjs check
npm run map:sync && npm run map:check
npm run repository:check && npm run design:check
```

- 型: リポジトリの `tsconfig.json` を継いだ一時の tsconfig を、リポジトリの外に作り、この作業で足した・変えた `.ts`・`.tsx` と、ルートの `noah-sequential-thinking.d.ts` を対象にして `npx tsc --noEmit -p <一時の tsconfig>`。指摘 0。全体の `npx tsc --noEmit` は回さない（2.3）。
- lint: 足した・変えた file だけに `npx oxlint <file…>`。指摘 0。
- 訳の試験: `rg -l "noah-i18n" tests` で出た file を回す。落ちる数が、main と同じである事。
- `git diff --stat origin/main...HEAD` を見て、次の一覧の外を変えていない事。
  - 足す物: `lib/eve-shelf-{ledger,exam,month,current,select,server}.ts`、`scripts/eve-shelf.mjs`、`data/eve-model-shelf/2026-12.json`、`data/eve-shelf-exams/*.json`、`tests/eve-shelf-{ledger,exam,files,cli,month,select,ui,wiring}.test.mjs`、`docs/noah/model-shelf-wiring-20261211.md`、`docs/noah/handover-model-shelf-wiring-20261211.md`、`codex/tasks/248-eve-shelf-wiring.md`
  - 変える物: `lib/noah-personal-agents.ts`、`app/api/noah/personal-agents/route.ts`、`components/noah-personal-agents.tsx`、`lib/noah-i18n-engineering-eve.ts`、`tests/fixtures/noah/screen.mjs`、`docs/services/eve-model-shelf.md`、手順 12 の記録の file
  - PR #268 がまだ main に無い時は、PR #268 の file も差分に出ます。それは、こちらの変更ではありません。
- 終わったと確かめる方法: 上のコマンドが全部通る。`tests/eve-shelf-*.test.mjs` の失敗が 0。ほかの試験で落ちた物が、2.3 の「前から不安定な試験」だけである事。
- 一区切りごとにコミットし、`git -c push.negotiate=true push origin HEAD:refs/heads/claude/eve-shelf-wiring-20261211` で push します。

### 手順 12. 記録を書く

PR の番号が要るので、**先に手順 13 で PR を下書きで作り**、番号を入れてから、この記録をコミットします。`#NNN` を、その番号に替えます。

1. `CHANGELOG.md`: 先頭 15 行を読み、`## 2026-12-11` のすぐ下に 1 行足す。
   ```
   - モデルの棚を、Eve の流れにつないだ（task 248。本人の指示 04:02「設計書作ってopusに実装させてpush merge」。設計は Claude、実装は Opus）。**設定は全部が既定で閉で、今の動きは変わっていない。** 足した物: 棚の台帳（月ごとに 1 ファイル `data/eve-model-shelf/2026-12.json`。例題の結果・掲載の契約・値段を、PR で確かめてから入れる。task 247 の表は、その写しとして使う）、例題の組 4 つ（抽出・分類・統合・計画。各 10 問）と測る道具（`scripts/eve-shelf.mjs`。どの会社の LLM も同じ 10 問で測れる）、Eve が新しい Agent の「つなげる LLM」を棚から選ぶ所（新しい設定 `EVE_SHELF_SELECT`）と、選んだ理由の表示（広告枠で順が変わった時は、必ず「広告枠」と出る。6 言語）、月の締め（task 247 の影の計算の記録を読んで、次の月の台帳を作る）。**まだ 1 つも測っていないので、台帳の例題の結果は全部が空で、設定を開けても今のまま動く。** 自分用 Agent の成果には検収の記録がまだ無く、値段・掲載の段・学習の入口は、検収の仕組みができるまで動かない。設計書 `docs/noah/model-shelf-wiring-20261211.md`、引き継ぎ書 `docs/noah/handover-model-shelf-wiring-20261211.md`、PR #NNN。
   ```
2. `codex/tasks/00-index.md`: `rg -n "^\| 24[5-7] " codex/tasks/00-index.md` で行を探し、247 の行（無ければ 246 の行）の下に 1 行足す。
   ```
   | 248 | [248-eve-shelf-wiring.md](248-eve-shelf-wiring.md) | モデルの棚をつなぐ: 棚の台帳（月ごとに 1 ファイル）・例題の組と測る道具・Eve が「つなげる LLM」を棚から選ぶ所と選んだ理由の表示・月の締め（設定は全部が既定で閉。影の計算の記録は task 247 の物を使う） | ✅ PR #NNN |
   ```
3. `docs/structure/07-decisions-from-minutes.md`: 先頭 5 行を読み、見出しのすぐ下に 1 行足す。
   ```
   - 2026-12-11 本人指示（04:02）。「設計書作ってopusに実装させてpush merge」（Eve の儲け所の音声メモの会話を添えて）。同じ音声メモの設計書（[モデルの棚の設計書](../noah/model-shelf-design-20261211.md)）と作業票 245・246・224 は、別の会話で先にでき、実装が進んでいた。この指示のもとで Claude が決めた事（本人が後から変えてよい）: ① この会話は、式を Eve の実際の流れにつなぐ段を受け持つ。設計は [モデルの棚をつなぐ設計書](../noah/model-shelf-wiring-20261211.md)、実装は [task 248](../../codex/tasks/248-eve-shelf-wiring.md)（Opus）。② 棚の台帳の正本は、月ごとに 1 ファイル（値段も掲載の契約も、月の 1 日にしか変わらない決まりのため）。task 247 の表は、その写しとして使う。③ 棚がつなぐ先は、Agent が依頼のたびに使う「つなげる LLM」（今は、新しい Agent が必ず GPT-OSS 20B）。ビルド用の LLM は変えない（task 194 の持ち場）。④ 新しい設定 `EVE_SHELF_SELECT`（既定は閉）。⑤ 「例題に通った」は、10 問の全部に通った事。⑥ 掲載の契約は、入金の記録の番号が無いと効かない。⑦ 影の計算の記録は、task 247 の表を使い、同じ物を 2 つ作らない。⑧ 棚の 30 日の数は、検収の結果がある件だけで数える。実行器が「返った」だけの件を、検収に通ったと数えない。**自分用 Agent の成果には検収の記録がまだ無いので、値段・掲載の段・学習の入口は、検収の仕組みができるまで動かない**（本人に聞く事は、設計書 9.2）。本人指示（04:50）: Fable は頭脳が要る部分だけを行い、残りは引き継ぎ書（[handover-model-shelf-wiring-20261211.md](../noah/handover-model-shelf-wiring-20261211.md)）にして Opus に渡す。
   ```
4. `docs/noah/README.md`: 先頭の説明の行のすぐ下（一番上の項目の上）に、2 つの段落を足す。
   ```
   [モデルの棚をつなぐ設計書（2026-12-11）](model-shelf-wiring-20261211.md)は、モデルの棚の式を、Eve の実際の流れにつなぐ段の設計。棚の台帳（月ごとに 1 ファイル）、例題の組（工程ごとに 10 問）と測る道具、Eve が「つなげる LLM」を棚から選ぶ所と選んだ理由の表示、月の締め。設定は全部が既定で閉。実装は task 248。

   [引き継ぎ書 — モデルの棚を Eve につなぐ作業（2026-12-11）](handover-model-shelf-wiring-20261211.md)は、上の作業の、ここまでの経過・決めた事・残りの手順・本人に聞く事・次の段の案。
   ```
5. `docs/products/eve.md`: 「新しい記録（上が新しい）」の、説明の行のすぐ下に 1 行足す。
   ```
   - 2026-12-11 モデルの棚を、Eve の流れにつないだ（設定は全部が既定で閉。画面と動きはまだ変わっていない）。開けると、新しく作る Agent の「つなげる LLM」を、例題に通った物の中から棚が選び、Agent の詳細に選んだ理由を 1 行で出す。まだ 1 つも測っていないので、開けても今のまま動く。設計は[モデルの棚をつなぐ設計書](../noah/model-shelf-wiring-20261211.md)（task 248・PR #NNN）。
   ```
- 終わったと確かめる方法: `npm run repository:check` が通る。5 つの file に、`#NNN` の字が残っていない。

### 手順 13. push して、PR を作る

```sh
git -c push.negotiate=true push origin HEAD:refs/heads/claude/eve-shelf-wiring-20261211
gh api repos/iceiceice999/rock/pulls -f title='Eve: モデルの棚を、つなげる LLM の選択につなぐ（棚の台帳・例題の測定・選んだ理由の表示・月の締め。task 248）' -f head='claude/eve-shelf-wiring-20261211' -f base='main' -F draft=true -f body="$(cat <本文の file>)"
```

PR の本文は、次の型で書きます（数字は、実際に回した結果だけを書く）。本文の最後の行は、あなたの会話の決まり（`🤖 Generated with [Claude Code]…` と、会話の URL）に従います。

```
## わかった事・やった事・次の事
**わかった事。** （2.2 の 5 つを、3〜4 文で）
**やった事。** （足した物を箇条書きで。設定は全部が既定で閉、と太字で）
**次の事。** ① 本人が 8 章の問いに答える。② 最初の測定。③ 自分用 Agent の成果の検収。

## 設定が閉じている間、何も変わらない事の確かめ
（試験 W1・W4 の名前と結果）

## PR #268（task 247）との関係
影の計算の記録は PR #268 の物を使う。こちらの「仕事の記録に残す形」は取りやめた。棚の台帳の正本は月ごとのファイルで、PR #268 の表は写し。作業票の番号は 248 に付け替えた（push 済みのコミットの題には「task 247」が残っている）。

## 今ある試験の台に足した 2 行（何を・なぜ）
`tests/fixtures/noah/screen.mjs` に、`@/lib/eve-shelf-select` を読み込める file として登録した。試験の期待は変えていない。Agent の詳細の部品が、この file を読むようになったため。

## 検証
（コマンドと、通った数・落ちた数の表。前から不安定な試験の名前）

## 変えていない物
請求・計算枠・クラウドの実行器・ビルド用の LLM の選び方・移行・Eve の出し方の文。本番には何も当てていない。外へは何も送っていない。
```

- 終わったと確かめる方法: PR の番号が返る。その番号で、手順 12 の記録を書いてコミットし、もう一度 push する。

### 手順 14. 検査を待ち、条件がそろったらマージする

```sh
SHA=$(git rev-parse HEAD); gh api "repos/iceiceice999/rock/commits/$SHA/check-runs" --jq '.check_runs[] | "\(.name): \(.status) \(.conclusion)"'
```

マージしてよい条件（全部を満たす事）:

1. PR #268 が、main に入っている（決め 11）。入った後に、もう一度 `git fetch origin main && git merge origin/main` で取り込み、手順 11 の試験を回し直して push する。
2. 検査が全部 `success`。
3. `verify` だけが落ちた時は、落ちた試験の名前を読む。2.3 の「前から不安定な試験」だけなら、検査を 1 回だけやり直す。それでも同じ試験だけが落ち、main の一番新しい `verify` でも同じ試験が落ちている時は、PR の本文にその事を書いて、マージしてよい。それ以外の試験が落ちた時は、原因を調べて直す（試験の期待は変えない）。
4. `SPIDER / secrets` が落ちた時は、`tests/eve-shelf-cli.test.mjs` の見せかけの鍵（`'sk-shelf-test-'` で始まる文字列）を疑う。鍵の形に見えない文字列（例: `'shelf-test-value-'`）に替える。

マージのしかた:

```sh
gh api -X POST repos/iceiceice999/rock/pulls/<番号>/ccr/ready_for_review
gh api -X PUT repos/iceiceice999/rock/pulls/<番号>/merge -f merge_method=merge
```

- 終わったと確かめる方法: `gh api repos/iceiceice999/rock/pulls/<番号> --jq .merged` が `true`。
- PR #268 が、作業の間に main に入らなかった時: PR を下書きのまま残し、本文の先頭に「PR #268 の後にマージする」と書いて、本人に知らせます。待って止まり続けません。

### 手順 15. マージの後

1. 本人に、「わかった事・やった事・次の事」と、8 章の問いを、短く伝える。
2. 本番への公開（Sites）は、この作業ではしません（7 章）。
3. 次の段（9 章）は、本人の答えが出た物から、作業票を書いて進めます。答えが無い物は、進めません。

## 6. 迷いそうな所の答え（〜の場合は、〜する）

| 場合 | する事 |
| --- | --- |
| PR #268 が閉じられた（マージされずに） | 手順 2 の取り消しを、もう一度取り消す（`git revert <手順 2 のコミット>`）。手順 4・5 と、手順 6 の 3（上乗せの率を PR #268 から読む所）は、やらない。影の計算は、こちらの「仕事の記録に残す形」のままにする。番号は 247 のまま（手順 9 をやらない）。手順 6 の 2（検収の結果がある件だけで数える）・7・8・10〜15 はやる。設計書の先頭の追記と 5 章を、元の形（コミット `c4fdbe3d` の版）に合わせて書き直す |
| PR #268 の中身が変わって、`EVE_STEP_SHADOW_MARKUP_BPS` や `eveCloudCostMilliYen` の名前が違う | 今の PR #268 の名前に合わせる。考え方は同じ（上乗せの率と円への直し方は、PR #268 の 1 か所から読む） |
| main に task 194（Codex。Eve をどんな端末にもつなげる）が入り、`lib/noah-personal-agents.ts` がぶつかった | 両方を残す。task 194 は、ビルド用の LLM の選び方（`evePersonalBuildModel` の中）を変える。こちらは、保存する時（`store.create` の行）に、実行モデルと記録を足すだけ。2 つは、別の物を決めている |
| 手順 8 の 2 行を足しても、画面の試験が通らない | 試験の期待は変えない。エラーの文を読み、台が読み込めない file がほかに無いかを見る（`lib/eve-shelf-select.ts` が import している file は、`eve-model-shelf`・`eve-chat`・`noah-cloud-contract`・`eve-shelf-ledger`）。それでも通らなければ、PR の本文に書いて、本人に知らせる |
| 手順 11 で、今ある試験が新しく落ちた | 原因を調べる。こちらの変更が原因なら、こちらのコードを直す。試験の期待は変えない。PR #268 か main が原因なら、その事を PR の本文に書く |
| `git push` が 403・503 で失敗する | 同じ命令を、数分おいてやり直す。続く時は、コミットを残して本人に知らせる（push できないまま、作業場所を捨てない） |
| 例題を、もっと直したくなった | 直さない。物差しは、最初の測定の結果を見てから直す（決め 10）。直す時は、必ず `digest` で hash を出し直し、台帳の `examSetSha256` を替える |
| 本人が、設定を開けてほしいと言った | Claude は開けない。開けるのは本人（AGENTS.md §6）。その前に、最初の測定（9.2）が要る、と伝える。測っていない間は、開けても何も変わらない |
| 本人が、本番への公開を頼んだ | この作業では、公開しない。公開の手順（AGENTS.md §8）は、本人が Codex に頼む物。未承認の移行（0072）が main にある間は、公開できない決まりがある事も伝える |
| 使える量や文脈が、残り少なくなった | 一区切りでコミットして push する。PR の本文に、終わった手順の番号と、次の手順の番号を書く |

## 7. やってはいけない事と、落とし穴

- **本番に触らない。** 本番への公開（Sites）、本番の D1 への移行の適用とデータの書き込み、本物のお金、外の会社への申込や問い合わせは、しません（AGENTS.md §6）。
- **鍵を入力しない。** Cloudflare などの鍵やトークンを、Claude が入力しません。`scripts/eve-shelf.mjs exam` を、試験の中の `127.0.0.1` の見せかけの口以外へ向けて動かしません（最初の測定は、本人の許可の後に、本人の Mac の Codex が行う。9.2）。
- **push した履歴を書き換えない。** force push は禁止です。main へ直接 push しません。必ず PR にします。
- **今ある試験の期待を変えない・消さない。** 例外は、手順 8 の 2 行だけです。この作業で足した試験（`tests/eve-shelf-*.test.mjs`）は、直してよい物です。
- **PR #268 の file を、番号の付け替えで書き換えない**（手順 9）。
- **クラウドの実行器（`services/noah-cloud-agents/`）を変えない。** 別に配る物です。
- **ビルド用の LLM の選び方（`lib/eve-personal-build.ts`・`lib/eve-agent-engineering.ts`）を変えない。** task 194 の持ち場です。
- **測っていない数字を作らない。** 棚の台帳の `exam` は、測定の記録からだけ入れます。
- **実行器が「返った」だけの件を、「検収に通った」と数えない。**
- **広告枠の 1 行を消さない。** `sponsored` が true の記録を見せる時は、「広告枠」の語を含む文を必ず出します。文の元は `lib/eve-shelf-select.ts` の 1 か所だけです。
- **追記型の文書（CHANGELOG・作業票の一覧・決定の表）は、取り込む時に両側を残す。** ほかの会話も、同じ時に書いています。
- **秘密の検査。** 文書や試験に、鍵の形に見える文字列を書くと、検査（SPIDER / secrets）が落ちます。前に、引き継ぎ書に試験用の文字を写して落ちた事があります。
- **一時の file は、リポジトリの外に作る。** 最後に消します。

## 8. 本人（ノエル）に聞く事

答えが無くても、5 章の作業は最後まで進められます。答えが要るのは、9 章の次の段です。

| # | 問い | Claude のおすすめ |
| --- | --- | --- |
| 1（一番大事） | 自分用 Agent の成果の「検収」を、何で決めますか。(a) 決まった検査だけ。(b) Noah のクラウドのモデルで、成果を設計の合格条件に照らす確かめを 1 回足す。(c) 本人が「これでよい」を押した件 | (a) と (b) を合わせる。(c) は、学習の入口の材料にする。作りの案は 9.1 |
| 2 | 最初の測定をしてよいですか。20B と 120B に、4 つの工程の例題（各 10 問）を解かせます。Cloudflare を 80 回呼び、無料の割当（1 日 10,000 neuron）のうち、約 2,400 を使う見込みです。この割当は、Noah の無料クラウドと同じ物です | する。測らないと、棚は何も選べない。動かすのは、本人の Mac の Codex（鍵が要るため） |
| 3 | クラウドの候補を、20B と 120B のほかにも増やしますか | 最初の測定の結果を見てから決める |
| 4 | 比較のページ（音声メモの「検証ページ」）を、最初の測定の後に公開してよいですか。場所は Noah の中（`/noah/models`）を考えています | 公開する。測った数字を、そのまま出す |
| 5 | 掲載枠を売り始める前に、非公開の例題の組を別に持つ形でよいですか（今の例題は、公開のリポジトリにあるので、買った提供元が 10 問に合わせて作り込めるため） | よい。売り始める前に作る |
| 6（急がない） | 上乗せの率は、0%（PR #268）と 30%（[確定要望の一覧](../product-baseline.md) の従量の率）の、どちらにしますか | 値段を実際に切り替える前に決めれば足りる。影の計算の比べた結果は、率で変わらない |

## 9. 次の段の案（本人の答えの後に、作業票にする）

ここは、Fable が今のうちに考えた案です。決定ではありません。本人の答え（8 章）が出た物から、作業票に起こします。

### 9.1 自分用 Agent の成果の検収（問 1 の答えが「(a) と (b)」の時）

| 事柄 | 案 | 理由 |
| --- | --- | --- |
| いつ | クラウドの実行が「返った」後。成果は、先に利用者へ返す。検収は、後から付く | 利用者を待たせない |
| 段 1（決まった検査） | 文が空でない。道具を呼んだ形が無い。「送信しました」「予約しました」のように、外への操作をしたと書いていない（決まった言い回しの一覧）。落ちたら「通らなかった」にして、段 2 は呼ばない | お金が掛からない |
| 段 2（モデルの確かめ） | 審査役のモデルに、設計（入力・返すもの・合格条件・実行手順）と、今回の入力と、成果を渡す。4 つの問いに、はい・いいえで答えさせる（JSON だけ）。返すものの形と項目がそろっているか。入力に無い事実・数字・日付を作っていないか。外への操作をしたと書いていないか。設計の合格条件に合うか。4 つとも「はい」の時だけ「通った」 | 例題と同じ物差し（落とさない・作らない）を、本番の成果に当てる |
| 分からない時 | JSON が読めない・呼び出しが失敗した時は、「記録なし」にする。「通らなかった」にしない | 分からない物を、勝手にどちらかに決めない |
| 審査役 | いつも 120B。作った時のやり取りは渡さず、別の呼び出しで見る。審査役そのものにも例題を作る（良い成果と悪い成果の見本 20 件に、正しく通す・通さないを付けられるか。18 件以上で使ってよい） | 作った側が、自分で合格を出さない（AGENTS.md §7）。審査役の質も、測ってから使う |
| 評価の版 | 審査役の文・モデル・審査役の例題の組をまとめた hash。学習の入口（task 246）の `evaluationVersion` に渡す | 後から、どの決まりで検収したかを確かめられる |
| 費用 | 審査の neuron は、利用者の 1 日の枠から引かない。会社の枠（新しい設定。候補: 1 日 1,000 neuron）から引く。枠を使い切った日は、検収をしない（記録なし） | 検収のせいで、利用者が頼める件数が減らない |
| 全部の件か、一部か | 影の計算の間は、5 件に 1 件（仕事の番号の hash で決める。同じ仕事は、何回計算しても同じ答え）。請求を工程 1 件の値段に切り替えた工程は、全部の件 | 影の計算の間は、割合が分かれば足りる。請求に使う時は、1 件ごとに要る |
| 記録 | PR #268 の表 `eve_step_shadow` の `accepted` に写す（1・0・NULL）。評価の版は、足すだけの移行で列を足す | 月の締めと、PR #268 の影の計算が、同じ列を読む |
| PR #268 との合わせ | PR #268 は、今「窓の中に、検収の結果が無い件が 1 件でもあると、値段を出さない」。一部の件だけ検収する時は、「検収の結果がある件だけで数える」に直す（月の締めと同じ数え方。決め 5） | 一部だけ検収する形と、今の決まりは、両立しない |
| 要る物 | クラウドの実行器に、新しい目的（審査）を足す。実行器は別に配る物なので、配るのは本人か Codex | 今の実行器は、成果を作る目的しか持たない |
| 見せ方 | 影の計算の間は、利用者に出さない | 請求が変わらない間は、見せる理由が無い |

問 1 の答えが違う時:

- 「(a) だけ」の時: 段 1 だけを作る。ただし、段 1 だけの結果は、値段と掲載の段の元には使わない（中身を見ていないため）。本人に、その事を伝える。
- 「(b) だけ」の時: 段 1 を省く。ほかは同じ。
- 「(c)」の時: 「これでよい」のボタンを作り、学習の入口の条件 C3 の材料にする。値段の元には使わない（押さなければ払わなくて済む形になるため）。本人に、その事を伝える。

### 9.2 最初の測定（問 2 の答えが「してよい」の時）

本人の Mac の Codex に渡す、頭を使わない作業です。作業票にする時は、次の手順をそのまま書きます。

1. 本人が、Mac の環境変数に Cloudflare の鍵（Workers AI を読める物）を入れる。名前は `CLOUDFLARE_API_TOKEN`。Claude は入力しない。
2. 4 つの例題の組 × 2 つのモデルで、8 回測る。
   ```sh
   node --experimental-strip-types scripts/eve-shelf.mjs exam --set extract-v1 --model @cf/openai/gpt-oss-20b --place cloud \
     --base-url https://api.cloudflare.com/client/v4/accounts/<アカウントの番号>/ai/v1 --api-key-env CLOUDFLARE_API_TOKEN --allow-remote \
     --out data/eve-shelf-exams/records/2026-12-extract-v1-gpt-oss-20b.json
   ```
3. 8 つの記録を、台帳へ写す（`apply --month 2026-12 --record …`）。`check` が 0 で終わる事を確かめる。
4. 記録と台帳を PR にする。通らなかった記録も、全部入れる（良い結果だけを選ばない）。

確かめておく事（Fable は、確かめていない）:

- 上の `--base-url`（Cloudflare の、OpenAI と同じ形の口）が、この 2 つのモデルで使えるか。Cloudflare の文書で確かめる。使えない時は、実行器と同じ呼び方に合わせる小さい変換を `exam` に足す（別の PR）。
- 使う量の見込みは、約 2,400 neuron です（20B が 1 問およそ 19、120B がおよそ 40。各 40 問）。入力 600 トークン・出力 300 トークンで数えた見積もりで、測った数ではありません。

測った後に見る事: 通るモデルが 1 つも無い工程が 2 つ以上ある時は、決め 10（10 問の全部）を見直します。

### 9.3 比較のページ（問 4 の答えが「公開してよい」の時）

- 場所: `/noah/models`。新しい設定（既定は閉）が閉じている間は、404。
- 中身の元: その月の棚の台帳（`lib/eve-shelf-current.ts`）だけ。画面で数字を作らない。
- 並べる物: 工程ごとに、モデル・提供元・例題の結果（10 問のうち何問）・速さ・例題の実費。検収の記録がある時だけ、通過率と、検収済み 1 件あたりの実費。並びは、Eve が選ぶ順と同じ。
- 広告: 掲載の契約が有効な提供元の行には、「広告」の札を付ける。ページの上に「掲載料で順が変わるのは、例題に通り、品質と費用が同じ幅の中だけ」と書く（元の設計書 2.4）。
- 例題: 工程ごとに、見本の設計の名前と、何を測るか（落とさない・作らない・決まり文句）を出す。
- 画面を作る時は、AGENTS.md §9（デザインの参照を見る、今ある部品を使う、390px と 1280px で確かめる）と、6 つの言語の訳を守る。

### 9.4 クラウドの候補を増やす（問 3 の答えが「増やす」の時）

- 変える所: クラウドの実行器が許すモデルの一覧、モデルごとの neuron の料金表（`lib/noah-cloud-contract.ts` の `noahCloudNeurons` は、今 2 つの料金しか持たない）、型 `NoahPersonalModel`。
- 足すモデルは、先に 9.2 と同じ手順で測り、例題に通った物だけを、棚の台帳の行に足す。
- 実行器は別に配る物なので、Noah と実行器の入れ替えの順を決める（実行器を先に配る。Noah が新しいモデルを保存するのは、その後）。

### 9.5 ファイルから、本番の D1 の表へ写す道具

値段の行が初めてできた月に作ります。写し方は、設計書 2.8 の表のとおりです。本番の D1 に書くので、動かすのは本人の許可の後です。

## 10. この引き継ぎ書で使う言葉

| 言葉 | 意味 |
| --- | --- |
| Eve | Agent（仕事をする AI）を、相談しながら組み立てる AI。Noah は、Agent を使う・並べる場 |
| モデルの棚 | Eve が、工程ごとに LLM を選ぶ場所。自社の物と他社の物が、同じ例題で並ぶ |
| 工程 | 仕事の中の 1 つの作業。今は、抽出・分類・統合・計画の 4 つ |
| 20B・120B | Noah のクラウドが今使っている 2 つの LLM（`@cf/openai/gpt-oss-20b`・`@cf/openai/gpt-oss-120b`） |
| ビルド用の LLM | 設計案から、Agent の実行手順を 1 回だけ書く LLM |
| つなげる LLM | できた Agent が、依頼のたびに成果を作る時に使う LLM |
| 棚の台帳 | その月の棚の中身を、1 つのファイルに固定した物（`data/eve-model-shelf/YYYY-MM.json`） |
| 例題の組 | 1 つの工程について、見本の設計 2 つと、入力 10 件と、答えの確かめ方をまとめたファイル |
| 測定の記録 | 1 つのモデルに、1 つの例題の組を解かせた結果のファイル |
| 掲載の契約 | 他社が、月 30万・50万・100万円を払って、棚で先に選ばれる枠 |
| 検収 | 成果を、合格条件と照らし合わせる事。決めるのは Jev（合格を判定する役） |
| 影の計算 | 請求を変えずに、「工程 1 件の値段だったらいくらか」を裏で計算して残す事 |
| 実行器 | Noah のクラウドで、実際に LLM を呼ぶ部分（`services/noah-cloud-agents/`）。別に配る |
| neuron | Cloudflare の、LLM を使った量の単位 |
