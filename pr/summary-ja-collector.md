掲載中の系列の説明の日本語の 1 行（`summary_ja`）を、収集機が書くようにする。毎日増える系列の訳を、人が同梱の写しへ足す追い付きをやめるため。既定は止めてあり、リポジトリ変数 `NOAH_SUMMARY_JA_GENERATE` を `true` にした時に始まる。

## わかった事

- 掲載は 11-28 の 212 系列から 12-04 の 536 系列へ、1 日に約 50 系列ずつ増えた。新しい系列の説明は英語のまま出る。PR #131・#186 で同梱の写し（`data/noah-summary-ja.json`）に訳を足したが、この追い付きは毎日要る。
- 取り込みの表には、日本語の 1 行の列（`noah_intake_candidates.summary_ja`、200 字まで。0044 から）があり、詳細は先にそれを使う作り（`lib/noah-intake-api.ts`）。ただ、書く物が無く、本番では全部 NULL。spec-85 の 9 章に「作るモデルと費用は決めていない」とあった。
- 収集機は、図解ピンをすでに OpenAI（GPT-5.4 mini の固定版・`NOAH_PIN_OPENAI_API_KEY`・月の見積もりの上限付き）で書いている。書いた物は、書き出しと取り込み（`noahIntakeImport`）で本番の D1 に入る。
- 取り込みは、候補の行を「見た時刻（`seen_at`）が本番より新しい時」だけ書き換える。全件の巡回は 7 日に 1 回で、増分の巡回では `seen_at` が進まない系列がある。このままだと、日本語の 1 行だけを書き足した行は、本番で捨てられ、送った印だけが残る。
- 図解ピンの元の文（`sourceOf`）は `summary_ja` を含む。訳を書き足すと、全部の図解が古い扱いになり、作り直すまで書き出しから外れる。
- ホームのカード（`lib/noah-agent-directory.ts`）は、同梱の写しだけを見ていた。

## やった事

- `scripts/noah-collector-summary-ja.mjs`（新しい）: 1 巡ごとに、掲載中の代表の候補の説明に、日本語の 1 行を書く。
  - 書かない物: 同梱の写しが今の説明に合う系列（取り込みの 1 日の上限を使わない）・もとから日本語（かな）の説明・空の説明・鍵のような文字を含む説明（モデルに送らない）。
  - モデルには名前と説明だけを送る（道具は送らない）。例は同梱の写しの 4 件。
  - 答えの確かめ: JSON の `{"ja"}` か `{"skip":"unclear"}` だけ・日本語・90 字まで・1 行・元の文に無い数を使わない（1・2 と、英語で書かれた 20 までの数は使える）・URL・記号・鍵のような文字が無い。違えば理由を添えて 1 回だけ聞き直し、それでも違えば書かない（説明が変わるまで聞き直さない）。
  - 上限: 1 巡 20 件・40 秒、1 日に書き換える系列 120（取り込みの 1 日 400 系列を新しい掲載に残す）、月の見積もり 10 米ドル（図解ピンと同じ控えめな見積もり。再試行も含めて予約）。
  - 説明が変わった系列の前の訳は、その回で消す。変数が無効でも消す（モデルは呼ばない）。
  - 手元の表 `_noah_summary_ja`（説明の sha256 と訳）・`_noah_summary_ja_budget`・`_noah_summary_ja_days`。チェックポイントに入る。
- `scripts/noah-agent-collector.mjs`: 図解ピンの後、書き出しの前に、この段を走らせる。変数が有効で鍵が無ければ `needs_credentials`。
- `scripts/noah-cloud-collector.mjs`: `NOAH_SUMMARY_JA_GENERATE=true` の時だけ、図解ピンと同じ鍵で訳の書き手を作る。鍵が無い時は人が見る失敗にする。実行の要約に、書いた数・消した数・上限で残った数を出す。
- `.github/workflows/noah-agent-collection.yml`: 変数を渡す。sparse-checkout に `data/noah-summary-ja.json`・`data/noah-project-summary-ja.json` を足した（`lib/noah-summary-ja.ts` が読む。無いと収集機が 12-04 04:06 と同じ形で止まる。`tests/noah-collector-sparse-checkout.test.mjs` が見つける事を確かめた）。
- `lib/noah-intake-import.ts`: 台帳の記録が同じで、日本語の 1 行だけが変わった行は、見た時刻が本番より古くなければ書き換える。同じファイルを入れ直しても、書き込みは増えない。
- `scripts/noah-collector-pins.mjs`: 図解ピンの元の文から `summary_ja` を外した。今まで書かれた事が無いので、今の図解の元の文の hash は変わらない（作り直しも、書き出しから外れる事も無い）。
- `lib/noah-agent-directory.ts`: ホームのカードも、詳細と同じく取り込みの 1 行を先に、無ければ同梱の写しを使う。
- docs: `docs/services/noah-agent-collection.md`（新しい節）、spec-85 の 9 章、task 128 の 9.9、00-index の 128 の行、07、CHANGELOG（印 `FINALSJA`）。

## 確かめた事

- 新しい `tests/noah-collector-summary-ja.test.mjs` 6 件: 答えの確かめ・写しと日本語の説明と掲載から外れた系列には書かない・1 日の上限・1 回だけ聞く・説明が変わると変数が無効でも消す・聞き直しは 1 回・月の上限・モデルが落ちた回は書かない・鍵のような説明は送らない・要求の形（道具なし・名前と説明だけ・`store: false`）・鍵が無い時の知らせと実行の要約・本物の収集機の表で書いた 1 行が書き出しに乗り、図解は作り直さず、本番の形の表へ取り込むとホームのカードに出る。
- 関係する試験 232 件（`noah-intake-*`・`noah-collector*`・`noah-cloud-collector`・`noah-agent-collector`・`noah-summary-ja`・`noah-agent-directory`・`noah-pin*`・`noah-collection*`・`migration-union`・`noah-tool-*` ほか）が通る。typecheck・lint:product が通る。
- 全部の試験（main 7dcbc6a8 と、その上の #194・#195 と同じ中身の上で）: 6,037 件・通る 5,998・落ちる 35・飛ばす 4。落ちる物は、前から落ちている 34 の名前（`dependency-security` の `braces` の 1 件は、手元の作業の場所で `node_modules` を共有している事による）で、新しく落ちる物は無い。前から落ちていた Eve のブラウザ試験 2 件は #191 の後なので通る。
- private・project・repository・design・baseline・noah:screenless・version・metadata・database・schema の check が通る。gitleaks: 秘密の値は無い。
- #195 の PR の先頭（acffba4c0）の上に載せ直した後も、関係する試験 74 件が通る。

## 次の事

- 配備の後、本人がリポジトリ変数 `NOAH_SUMMARY_JA_GENERATE` を `true` にする（https://github.com/iceiceice999/rock/settings/variables/actions。お金が動くので本人）。取り込みの変更が本番に出てから有効にする。
- 有効にした後の確かめ（Claude）: 収集機の実行の要約の数、本番の詳細とホームの日本語の数。
- 道具の一覧の写しは、まだ毎日の追い付きが要る。道具の定義を D1 に残すには本番 D1 の migration が要る（本人の判断）。

🤖 Generated with [Claude Code](https://claude.com/claude-code)

https://claude.ai/code/session_01JzDjJ2sHXBQS8oDJ7NBhAu
