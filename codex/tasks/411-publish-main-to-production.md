# 411 — 最新の main を本番（avoado.si）へ公開する（Cloudflare の認証を使わない形）

- 作る人: Codex（Mac）。設計: Claude Fable（2026-12-27）。前の準備・見張り・検収: Claude Opus（クラウド）。
- 本人の決定（2026-12-27 05:25 と 05:34。文字で届いた物）: 本番へ公開してよい。本番の DB の定義と台帳を読まずに、この作業票の確かめ方で進めてよい。設定は開けない。
- 先に読む物: この 1 枚だけ。分からない所が出た時だけ、`AGENTS.md` §6・§8 と、[作業票 380](380-publish-all-and-earn-button-live.md) の「確かめた結果」。
- この作業票は、作業票 380 の束 A のやり直し。380 の束 A の手順 2〜4 は、この作業票の §2 と §3 に置き換える。380 の束 B と束 C は、この作業票ではしない。
- 書いてある順番どおりに進める。迷ったら、自分で別の道を作らずに、§5 の形で書いて止まる。
- 参照: `docs/release-20261227.md`（公開の手順書）。公開で変わる事は 4 章、戻し方は 6 章、公開の後の確かめは 7 章。食い違う時は、この作業票が勝つ。
- 手順書の先頭と 7 章に書いてある「411 が公開する commit」と「411 の見込みは 33 本」は、古い値。手順書は、この作業票の前の版を見て書かれた。正しい値は、この作業票の §0 と §2（S0 と、0096 から後ろの 36 本）。止まらずに、この作業票の値で進める。

## 0. 先に結論（前は保留した公開を、今回は進めてよい理由）

作業票 380 で、Codex は「本番の DB の定義と移行台帳を読めないので、公開を保留する」と決めた。その時の手順には合っていた。今回は、本人が確かめ方を変える事を決めた。Claude が、main の中身と履歴で、次の 5 つを確かめた。

1. **今の公開版 v433 の元は、main `afc2f300b94`（tree `95422ae71c1f66ccbf095d5a2213a81c9cc903d3`）。** その `drizzle/meta/_journal.json` は 73 行で、最後は `0095_noah_hand_dispatches`（並びの値 `4102444800065`）。だから、main の記録の上では、本番に当たっているのは 0095 まで。
2. **この公開で当たる見込みは、0096 から後ろの 36 本。どれも、足すだけ。** 新しい表 57 個、今ある表に足す列 14 個（どれも、空でよい列か、初めの値つきの列）、索引、新しい表にだけ付く trigger 34 個。作る文（`CREATE`）は、全部 `IF NOT EXISTS` 付き。消す文（`DROP`）、名前を変える文（`RENAME`）、データを書き換える文（`UPDATE`・`DELETE`・`INSERT`）は 0 個。前からある表に付く trigger は 0 個。列が足される表は 6 つ: `noah_compute_pool_jobs`・`noah_trust_settings`・`noah_trust_requests`・`noah_character_items`・`noah_standing_agents`・`noah_standing_messages`。
3. **main の記録どおりなら、飛ばされる file も、2 回当たる file も無い。** 当てる仕組みは、台帳（`__drizzle_migrations`）の一番大きい並びの値より後ろの物だけを、順番の記録（`drizzle/meta/_journal.json`）の順に当てる。file の名前や中身は見ない。順番の記録は、v433 の元から S0 まで、後ろに足されただけ。途中の行は 1 行も変わっていない。記録と違うかもしれない所は、下の「分かっていない事」に書いた。
4. **途中で失敗しても、今の版は動き続ける見込み。** Sites の標準公開は、Worker を替える前に migration を当てる（380 の A-5 に Codex が書いた順番）。足すだけなので、古い版は、表や列が増えても、今までどおり動く。
5. **試しの DB で、先に流した。** 4 通りとも、36 本が失敗 0 で当たった。消えた物 0、定義が変わった前からの物は上の 2 の 6 つの表の中だけ、もう一度流した時に当たる物 0。
   - (1) 記録どおりの形（0095 まで当たっている）から、記録の順で。増えた物は、表 57・索引 82・trigger 34。
   - (2) 0095 が飛ばされ、`eve_build_events` が先に在る形から、記録の順で。終わりに、`noah_hand_devices` と `noah_hand_dispatches` は無いまま。
   - (3) 0095 まで当たり、`eve_build_events` も先に在る形から、記録の順で。
   - (4) (1) と同じ形から、file 名の順で。
   - 土台は、リポジトリの `scripts/sky-monthly-sandbox-db.mjs` と同じ作り方の、使い捨ての SQLite。**本番の写しではなく、行も入っていない。**

当たる順番（見込み。`_journal.json` の順。番号の順ではない）: 0096〜0102、0121、0103〜0118、0120、0122〜0126、0142、0143、0144、0140、0141、0145（0119 は無い）

**分かっていない事（1 つ）。** 本番の台帳を読めないので、0095 が本番に当たっているかを確かめられない。

- 表 `eve_build_events`（今の 0097 が作る表）は、v433 の時に、もう本番の一覧にあった（380 の A-2）。しかし、v433 の元の main には、この表を作る file が無い。
- main ではない枝の commit `d70712fd9` では、`0096_eve_build_events` が、main の 0095 と同じ並びの値 `4102444800065` を使う。中身は、今の 0097 と同じ。この形の物が前に本番に当たった見込みがある。その時は、main の 0095 が飛ばされ、0095 の 2 つの表（`noah_hand_devices`・`noah_hand_dispatches`）が、本番に無いままかもしれない。

この公開への影響は、次の 3 つ。

- (a) 公開が落ちる原因には、ならない見込み。0097 の作る文は `IF NOT EXISTS` だけで、0096 から後ろの SQL は、0095 の 2 つの表に触らない。上の 5 の (2) で、失敗 0。
- (b) 0095 の 2 つの表を使うのは、閉じている設定（`NOAH_HANDS`・`NOAH_DOVE`）の道だけ。この作業票では直さない。手で SQL を流さない。直す時は、同じ表を作る新しい番号の migration を、別の PR で足す。
- (c) 列を足す 6 本（0098・0103・0110・0115・0116・0142）が、`duplicate column name` か `no such table` で落ちた時は、本番の姿が main の記録と違う証拠。手順 14 のとおりに止まる。その先は、本番の台帳を読む事が要る（本人に頼むのは Claude）。

**「0098 を 2 回流すと `duplicate column name: speed` で落ちる」事について。** これは `ALTER TABLE … ADD COLUMN` の性質で、0103・0110・0115・0116・0142 も同じ。当てる仕組みは、台帳より後ろの物を 1 回だけ当てる。main の記録どおりなら、2 回は流れない。**0098 を外さない。`drizzle/` と `drizzle-main/` の file を、足したり、外したり、直したりしない。**

**0096（書類の箱の表）について。** この公開で当たる。表ができても、設定 `NOAH_IDENTITY_SEAL` は開かない。この作業票では、設定に触らない。

**`AGENTS.md` §6 の 4 つの条件について。** 4 つの条件は、「許可を待たずに当てる時」の条件。今回は、本人がその場で許可した。それでも、次のように守る。① S0（§2）は、main の検査が成功した commit。② 上の 5 の試しで、2 回目の公開では何も当たらず、定義が変わらない事を見た。③ 本番の定義は読めないので、file の中身（上の 2）と試しの DB（上の 5）で代える。本番の表の一覧は、取れる範囲で、前と後を控える（§3 の 7 と 16）。④ 記録は §3 の 20 のとおりに残す。

## 1. 守る線

1. 設定を、1 つも開けない・変えない・足さない（`NOAH_*`・`EVE_*`・`SKY_*`、ほか全部）。鍵と秘密の値を、作らない・入れない・読まない・書かない。
   - **例外は 1 つだけ。** Sites の道具が、ソースの同期のために、その場で自動で発行する一時の Git の認証（`auth_mode: "http_extra_header"` の時のトークン）は、その同期のためだけに使ってよい。値を、チャット・ログ・ファイル・commit・PR に書かない。同期の後に、git の設定などに残さない。本人の個人のトークンや、どこかに保存してある鍵（Keychain・`.env`・GitHub の個人のトークン・Cloudflare のトークンなど）が要る時は、使わずに、何が要るかを §5 の形で書いて止まる。（2026-12-27 15:35 JST に足した。手順 10 で止まった理由が、この認証だったため。）
2. SQL を手で流さない。migration は、Sites のいつもの公開が当てる分だけ。`drizzle-pending/`（0119）は入れない。
3. 公開する物は、§2 の S0 そのまま。手元の変更・ほかの枝・まだ main に入っていない PR を混ぜない。PR #357 を入れない。
4. Cloudflare へのログイン（`wrangler login`）を試さない。本人に頼まない。別の Worker（`services/noah-automation-wake`・`services/sky-billing`・operator-dock）を配備しない。
5. 外への申込・契約・問い合わせ・送信をしない。実資金と決済の鍵に触らない。
6. main へ直接 push しない。force push をしない。PR を閉じない。枝を消さない。
7. ほかのスレッドが使っている作業場所で、`git stash`・`git reset`・`git checkout` をしない。公開用の場所が要る時は、別の worktree を作る（§3 の 2）。
8. 本人は今、Mac で別の作業をしている。窓を前に出す操作は、どうしても要る時だけにする。画面の確かめは、窓を出さない `noah:prod:check` で行う。

## 2. 公開する物（クラウドの Claude が先に確かめて、書き込んだ値）

| 項目 | 値 |
| --- | --- |
| 公開する commit（この作業票では S0 と呼ぶ） | `0d917ea9dccb60a20d50bcea36220531390a0abc` |
| S0 の tree | `3a742e8d22a431283b04746ef0da438b24b14b63` |
| S0 の検査 | main への push の検査「Rock star verification」が成功（run 52032788107。同じ commit の、ほかの 4 つの検査も成功） |
| S0 の `drizzle/` と `drizzle-main/` | 同じ tree（`f1a2596c0d13c942015847fe8319a31cf2064806`） |
| S0 の 0096 から後ろの file | 36 本（`0096_noah_identity_seals.sql`〜`0145_noah_teikibin_send_claims.sql`）。消す文・書き換える文 0、初めの値の無い `NOT NULL` の列 0、前からある表に付く trigger 0 |
| 公開の前の本番の測り | 2026-12-27 06:49〜07:03 JST。94 画面を、390 px と 1280 px・本人の有無の 4 つの組で測った。4 つの組とも、はみ出し 0・44 px より小さい押す所 1（`/noah/benefits` の「Noah」のリンク。56×20）・押しても何も起きない所 0・画面の誤り 0。ほかに、見つからない画面（404）1（同じ `/noah/benefits`）。**この 2 つは「前からある」。** 道具の終わりの値も、この 2 つのために 1 になる。API の probe は、500 番台 0。最初のカードまで 4.22 秒（中央値。クラウドから測った値で、道具の目安 2.5 秒より遅い）。`/api/health` は `ok`。**注意: この測りの後に、main で、はみ出しの測り方が直った**（PR #473。前の道具は、スマホの幅で、はみ出しを 0 と読む事があった）。S0 の道具で、390 px のはみ出しが新しく出た時は、「測り方が変わったため、前からあるかもしれない」と書く。「新しい」と決めない |
| 決済（外から見た結果） | 閉じている。名前なしの `GET /api/noah/akira` は `{"open":false,"signedIn":false}`。お金の種類（試験か本物か）は、外からは見えない |

S0 は、2026-12-27 15:05 JST に、その時の main の先頭へ決め直した（Codex へ渡す直前。main は 09:39 JST から変わっていない）。migration は、前の候補（PR #464 までの main）と同じ（`drizzle-main` の tree が同じ）。だから、file の中身の確かめと、試しの DB の結果は、そのまま当てはまる。前の候補との違いは、PR #471（画面の大きさと色をそろえる）と、記録の PR #475・#476。

**S0 を決めた後に main が進んでも、追いかけない。** 進んだ分は、次の公開に回す。`AGENTS.md` §8 の「最新 main と照合する」は、この作業票では「S0 と照合する」と読む。理由: 追いかけると、公開が終わらない。

## 3. 手順（番号の順に。飛ばさない）

### 準備

1. `git fetch origin`。
2. 公開に使う作業場所を、S0 にする。いつも公開に使っている場所に、まだ commit していない変更がある時や、ほかのスレッドが使っている時は、そこを動かさずに、別の worktree を作る: `git worktree add ../rock-publish-411 0d917ea9dccb60a20d50bcea36220531390a0abc`。
3. その場所で、次の 4 つを確かめる。1 つでも違えば、§5 の形で書いて止まる。
   - `git rev-parse HEAD` が `0d917ea9dccb60a20d50bcea36220531390a0abc`。
   - `git rev-parse 'HEAD^{tree}'` が `3a742e8d22a431283b04746ef0da438b24b14b63`。
   - `git status --porcelain` が空。
   - `git rev-parse HEAD:drizzle` と `git rev-parse HEAD:drizzle-main` が同じ値。
4. 次の 2 行を実行する。どちらも、**何も出ない事**が合格。1 行でも出たら、その行を写して、§5 の形で書いて止まる（自分で「問題ない」と決めない）。

   ```bash
   (cd drizzle-main && ls *.sql | awk 'substr($0,1,4) >= "0096"' | xargs grep -Ein '^\s*(drop |update |delete from |insert |replace into )|alter table .* (drop|rename)|writable_schema')
   (cd drizzle-main && ls *.sql | awk 'substr($0,1,4) >= "0096"' | xargs grep -Ei 'add column' | grep -Ei 'not null' | grep -Evi 'default')
   ```

### 公開の前に控える

5. 今の公開版の番号を控える（v433 のはず。違う時は、その番号を書いて、続ける）。
6. 前の版へ戻す方法があるかを、Sites の道具で確かめる。**実行はしない。**「できる／できない」と、その手順を書く。できなくても、続ける。
7. Sites の DB の表の一覧を控える（名前だけ）。50 件より多く取れる方法（次のページ・絞り込み・名前で 1 つ調べる）があれば、それで全部取る。取れた数と、取り方を書く。
8. 決済の設定を読む。Sites の設定の一覧で、`NOAH_AKIRA`・`SKY_PAYMENTS_MODE`・`NOAH_AKIRA_LIVE` の 3 つの値を見る（見るのは、この 3 つの値だけ。鍵は見ない）。
   - `NOAH_AKIRA` が `on`、`SKY_PAYMENTS_MODE` が `live`、`NOAH_AKIRA_LIVE` が `approved` の 3 つが**全部そろっている時だけ**、公開せずに、§5 の形で書いて止まる。理由: 新しい版は、本物のお金の決済では、集金と送金を止める（PR #435 の「設定に関わらず変わる事」）。止めてよいかは、本人が決める。
   - 1 つでも違う時は、続ける。
   - 値を読めない時は、「読めなかった」と書いて、続ける。理由: 変化は「止まる」方向だけで、お金が間違って動く事は無い。§2 の表に、外から見た結果がある。
9. `curl -s https://avoado.si/api/health` が `{"status":"ok"}` を返す事を確かめる。

### 保存と公開

10. S0 を Sites に保存する。v431〜v433 の時と同じ、いつもの手順で行う。`file:vendor/braces` の依存で止まる時は、PR #357 を入れずに、417 版・419 版の時のやり方で進める（380 の A-6 と同じ）。梱包のしかたは、手順書の 3.1 の 3〜5 と同じ。梱包した物の SQL の数が、S0 の `drizzle-main/*.sql` の数（109）と同じである事を見る。S0 は GitHub の検査が成功しているので、手元の `npm run verify` は省いてよい。
11. 保存した Sites のソースの tree を、`3a742e8d22a431283b04746ef0da438b24b14b63` と照合する。違う時は、公開せずに、§5 の形で書いて止まる。
12. 公開する（Sites のいつもの公開）。出力を全部残す。特に、当てた migration の名前の行と、新しい版の番号と、時刻。
13. **公開が終わったら（成功でも失敗でも）、すぐに、§3 の 20 の枝へ 1 回 push する。** 書く事は 3 行でよい: 成功か失敗か・版の番号（前 → 後）・時刻。長い確かめは、その後に行う。クラウドの Claude が、この push を見て、外から本番を測り始める。
14. 公開が migration の所で失敗した時は、次のとおりにする。
    - やり直さない。file を直さない。SQL を手で流さない。
    - 失敗した file の名前と、エラーの文を、そのまま写す。
    - 本番の版の番号と、`/api/health` の結果を確かめる。
    - §5 の形で書いて止まる。

### 公開の後に確かめる

15. `curl -s https://avoado.si/api/health` が `{"status":"ok"}` になるまで、30 秒おきに、最長 3 分、確かめる。
16. 表の一覧を、手順 7 と同じ取り方で、もう一度控える。手順 7 と比べて、次を書く。
    - 消えた名前が 0 個である事。
    - 新しい名前。
    - 次の表があるか（一覧に出る範囲で。名前で 1 つ調べられる時は、全部）: `noah_hand_devices`・`noah_hand_dispatches`（0095）、`noah_identity_seals`・`noah_identity_handovers`（0096）、`noah_teikibin_send_claims`・`noah_teikibin_send_claim_ends`（順番の最後の file 0145）、`noah_hand_after_items`・`noah_hand_payments`（0141）、`noah_teikibin_sent_marks`・`noah_teikibin_sent_returns`（0144）、`esim_cancellations`（0113）、`eve_build_results`（0109）、`eve_need_builds`（0111）、`noah_teikibin_entry_origins`・`noah_first_earning_receipts`（0102）
    - 0095 の 2 つが無い時と、見えない時は、「`NOAH_HANDS` と `NOAH_DOVE` は、確かめられるまで開けない」と書く。
    - 一覧に出ない表は、「一覧に出ないので、見えなかった」と書く。**見えなかった事を、失敗として扱わない。**
17. 版の番号が新しくなった事と、公開中のソースの tree が `3a742e8d22a431283b04746ef0da438b24b14b63` である事を確かめる。
18. 読むだけの確かめ: `npm run noah:prod:check -- https://avoado.si --out=<Git の外の dir>`。はみ出し・44 px より小さい押す所・押しても何も起きない所・画面の誤りを数える。0 でない物は、§2 の「公開の前の本番の測り」と比べて、「前からある」と「新しい」に分けて書く。
19. 書き込みのある確かめ（`AGENTS.md` §8。接続と依頼の流れが変わったため）: `npm run noah:prod:check -- https://avoado.si --write --out=<Git の外の dir>`。作った物が最後に消えた事を、出力で確かめる。Agent が「検査の結果待ち」（Hugging Face の検査の結果が無い）で使えない事だけが理由の失敗は、前から分かっている事（PR #458・#462）。公開の失敗として数えない。そう書く。
19a. 閉じている物が、閉じたままである事を見る（手順書の 7 章の 6）。印（Cookie）の無い `curl` で、`/noah/benefits` と `/api/noah/pain-ledger?view=open` は 404、`/api/noah/standing` と `/api/noah/hands` は `open: false`。 公開の前（2026-12-27 08:41 JST）は、`/api/noah/pain-ledger?view=open` だけが、前の版の動きで 200 の `{"rows":[]}`。ほかの 3 つは、もう上のとおり。

**前の版へ戻す条件（この 2 つだけ）。** 手順 15 で、3 分たっても `ok` にならない。または、`https://avoado.si/` か `https://avoado.si/noah` が、3 分たっても 500 番台を返す。この時だけ、手順 6 で確かめた方法で、手順 5 の版へ戻す。戻した後に、手順 15 をもう一度行い、§5 の形で書いて止まる。ほかの誤り（はみ出しなど）では戻さない。記録して、次の直しに回す。DB に足された表と列は、そのままでよい（古い版は使わない）。

### 記録

20. 記録は、枝 `claude/publish-main-411-20261227` に足して push する。この枝には、この作業票が入っている。PR は Claude が開いている（PR #472）。**新しい PR を作らない。公開する物は S0 で、この枝ではない。この枝は、記録を書くためだけに使う。** push の前に `git pull --no-rebase origin claude/publish-main-411-20261227`。author は `noellesugar99`。書く物は次の 4 つ。
    - この作業票の一番下の「確かめた結果」に、手順の番号ごとの結果。
    - `CHANGELOG.md` の先頭（`## 2026-12-27` のすぐ下）に 1 行: 何を・S0 の SHA・公開版の番号（前 → 後）・公開した時刻（JST）・当てた migration の名前（Sites の出力に出た時。出ない時は「名前は出力に出ない」と、手順 16 で見えた表の名前）・手順 18 と 19 の結果。
    - `docs/products/noah.md` の「新しい記録」の先頭に、日付付きで 2〜4 行。
    - `codex/tasks/00-index.md` の 411 の行に ✅。
    - README は直さない（札が変わらないため）。人の名前・本人の言葉の引用・秘密の値を書かない。
21. 公開が終わった後に、main が S0 より進んでいても、もう一度は公開しない。次の公開は、次の作業票で行う。

## 4. この作業票でしない事

設定を開ける事。別の Worker の配備。作業票 380 の束 B と束 C。Hugging Face の検査の件。`drizzle-pending/0119` を当てる事。本番の DB を直接読む・書く事。README の書き換え。

## 5. 止まる時の書き方

止まる時は、枝 `claude/publish-main-411-20261227` の、この作業票の「確かめた結果」に、次の 5 つを書いて push する。その後は、何もしない。

1. 止まった手順の番号。
2. 出力やエラーの文（そのまま。鍵や秘密の値は消す）。
3. 本番の今の版の番号。
4. `/api/health` の結果。
5. 本番に、もう変わった物があるか（「何も変えていない」「Sites に保存だけした」「公開した」のどれか）。

Sites の道具が、設定の変更・鍵の入力・料金や契約への同意・Cloudflare のログインを求めてきた時も、応じずに、この形で書いて止まる。ただし、§1 の 1 の例外（Sites が自動で発行する、ソースの同期のための一時の認証）は、止まらずに使ってよい。

## 6. 合格

- 公開中のソースの tree が `3a742e8d22a431283b04746ef0da438b24b14b63`。
- 公開が、migration の失敗なしで終わった。
- `/api/health` が `ok`。
- 手順 18 に「新しい」誤りが無い。ある時は、1 つずつ書いてある。
- 手順 20 の記録が、枝に入っている。

## 確かめた結果

### 前回の停止時点

1. **停止した手順は 10（Sites に保存する前）。** S0 を別の worktree でビルドし、配布物の照合は `PASS`（2,867 ファイル、SQL 109 本、Worker 優先の設定を維持）。S0 の commit・tree、両 migration ディレクトリの tree、手順 4 の 2 つの SQL 検査は合格。
2. **Sites の応答は `auth_mode: "http_extra_header"`。** この方式では Sites のソースを同期する道具に Git 認証トークンの入力が必要なため、§1・§5 に従って停止した。トークンは入力・使用・記録していない。
3. **本番の版は v433。** 戻す方法は、保存済みの v433 を指定して Sites の `deploy_site_version` を呼ぶこと。今回は実行していない。
4. **`GET /api/health` の結果は `{"status":"ok"}`。**
5. **本番は何も変えていない。** 手元の梱包まで。Sites への保存・公開と D1 migration の適用は未実施。

手順 7 では Sites の `read_database_overview` で `DB` の表名を 50 件取得した。この道具にページ指定・名前指定はなく、50 件より先は見えなかった。手順 8 では、指定の 3 項目のうち `SKY_PAYMENTS_MODE` は `live`、`NOAH_AKIRA` と `NOAH_AKIRA_LIVE` は値を読めなかった。

### 再開後の公開速報

- 結果 成功
- 版 v433 → v434
- 時刻 2026-12-27 15:43:41 JST

### 再開後の確かめ

- **10・11**。Sites 標準の同期でソース `f5a0fa6367f03f2bdda7cec11db3819f1c0e19b9` を保存。同期には Sites が自動発行した一時認証だけを使い、Git の設定には保持していない。最初の梱包は展開時の 256 MiB 上限を超えた。tar の拡張属性と小数部つき時刻を除いて再梱包し、2,867 ファイル・SQL 109 本の照合に合格。保存版の tree は S0 と同じ `3a742e8d22a431283b04746ef0da438b24b14b63`。
- **12〜14**。2026-12-27 15:43:37 JST、v433 から v434 への公開が Sites で `succeeded`。migration の失敗は報告されなかった。個別の migration 名は Sites の出力に出なかった。速報は `6efa0199b`。
- **15**。`/api/health` は最初の測定で HTTP 200、`{"status":"ok"}`。トップと `/noah` も HTTP 200。
- **16**。公開前後とも Sites の `DB` の一覧は 50 件。公開後の一覧で `esim_cancellations`、`eve_build_events`、`eve_build_results` の 3 件が新たに表示された。以前の一覧の末尾にあった `eve_device_presence`、`eve_fund_forecasts`、`eve_learning_batches` は公開後の 50 件の一覧に出ず、表の存否は確認できない。一覧からの脱落を表の削除としては数えない。全件を取得できないため、表の消失 0 件は照合できなかった。
  - 指定表のうち一覧で確認できた表は `esim_cancellations`（0113）、`eve_build_results`（0109）。
  - 一覧に出ないので見えなかった表は `noah_hand_devices`、`noah_hand_dispatches`、`noah_identity_seals`、`noah_identity_handovers`、`noah_teikibin_send_claims`、`noah_teikibin_send_claim_ends`、`noah_hand_after_items`、`noah_hand_payments`、`noah_teikibin_sent_marks`、`noah_teikibin_sent_returns`、`eve_need_builds`、`noah_teikibin_entry_origins`、`noah_first_earning_receipts`。
  - 0095 の 2 表を確かめられるまで `NOAH_HANDS` と `NOAH_DOVE` は開けない。
- **17**。[avoado.si](https://avoado.si) の公開版は v434。公開成功の配備が指すソースの tree は S0 と一致。
- **18**。`npm run noah:prod:check -- https://avoado.si --out=/private/tmp/rock-411-qa/read` は終了 1。94 画面を 390 px・1280 px、未ログイン・ブラウザ利用者の 4 条件で測定。全条件ではみ出し 0、反応しない操作 0、画面エラー 0、文言の指摘 0。既知の `/noah/benefits` の 404 と、同じ画面の「Noah」リンク（56 × 18 px、公開前は 56 × 20 px）が各条件 1 件。新たに該当した画面・操作は 0 件。API 448 応答で 5xx・タイムアウト 0。最初のカードは中央値 2.65 秒（目安 2.5 秒）。Mac・Linux のメニュー差は 0 件。
- **19**。`npm run noah:prod:check -- https://avoado.si --write --out=/private/tmp/rock-411-qa/write` は既知の 404 と小さいリンクで終了 1。接続・依頼・結果取得を含む受入 16 項目と、スマホ幅の接続・道具の表示・解除・再読み込みの一周が合格。試験用の接続は `disconnected`。試験用の非公開ボード削除とプロフィール項目の消去も HTTP 200。画面と API の再測定は手順 18 と同じ結果（最初のカードの中央値は 2.93 秒）。
- **19a**。Cookie なしで `/noah/benefits` と `/api/noah/pain-ledger?view=open` は 404、`/api/noah/standing` と `/api/noah/hands` は HTTP 200 で `open: false`。4 件とも期待どおり。
- **20・21**。公開記録は PR #472 の同じ枝に追記。公開対象は S0 の 1 版。
