# 185 — 本番で、みんなの計算を始める（0067 の点検・適用・運営 2 人の一周）

進め方は [Codex への指示書](../../docs/noah/compute-pool-codex-playbook-20261205.md) の 9 章。止まる条件は 6 章。**この作業票は、本人の Mac の Codex でだけ進める**（本番の公開と、本番の確かめが要るため）。

## 目的

本番の D1 に移行 0067 を当て、運営の 2 アカウントで一周して、みんなの計算が本番で動く事を確かめる。

## 本人の言葉（2026-12-05 17:38）

本番の D1 に 0067 を当ててよいか →「うん」。**許可は 0067 だけです。** 0068・0070・0071 は、ほかの担当が足した移行で、この言葉は、その許可ではありません。

## 今の状態（2026-12-05 に確かめた）

- 移行は `drizzle/` と `drizzle-main/` に 51 本ずつ。最後の 4 本は `0067_noah_compute_pool`・`0068_noah_trial_reach`・`0070_eve_fund_forecasts`・`0071_noah_teikibin_consents`（0069 は欠番）。
- 本番への当て方は、Sites の公開です。公開は、まだ当たっていない移行を**全部まとめて** 1 回で当てます（[launch-record.md の 5 章](../../docs/noah/launch-record.md)）。0067 だけを選んで当てる事は、できません。
- 本番に、どこまで当たっているかは、クラウドの作業場からは読めませんでした。手順 2 で読みます。

## 先に読むファイル（この順）

1. `AGENTS.md` の §6・§8。
2. `docs/noah/launch-record.md` の 1・2・5 章（記録の作り方、当てる前に読む物、失敗した時の戻し方）。
3. `docs/noah/compute-pool-design.md` の 8.1（設定）・11 章（開く順番、毎日見る数字、止める時）。
4. `drizzle-main/meta/_journal.json`（移行の名前と、`when` の値）。

## 触ってよい所・触らない所

- 触ってよい: `CHANGELOG.md`、`codex/tasks/00-index.md`、`docs/noah/` の記録（本番の値を書いた記録は、Git の外か PR の本文に置く。launch-record.md の 1 章）。
- 触らない: 移行の SQL、`lib/`、`app/`。この作業票では、コードを変えません。

## 手順

1. 最新の main を取る。`npm run verify` を動かす。落ちたら、ここで止まる（公開できる状態でないため）。
2. **本番の台帳を読む（読むだけ）。** 2026-12-06 に足した道: [task 188](188-compute-pool-watch.md) の口（`GET /api/noah/shared-compute/pool/ops`。審査者だけ）が公開された後は、その `migrations` と `tables` を読めば足りる（[続きの設計書](../../docs/noah/compute-pool-next-20261206.md) の 2.7）。Cloudflare の画面は要らない。下は、その口が無い時の読み方。 読む文は `SELECT hash, created_at FROM __drizzle_migrations ORDER BY created_at DESC LIMIT 3`。一番上の `created_at` を控える。Codex が本番の D1 を読めない時は、この文と、結果の貼り方を紙に書いて本人に渡し、止まる。
3. **まだ当たっていない移行の一覧を作る。** 手順 2 の `created_at` を入れて、次を動かす。

   ```bash
   node -e "const j=require('./drizzle-main/meta/_journal.json');const last=Number(process.argv[1]);for(const e of j.entries)if(e.when>last)console.log(e.tag)" <手順2のcreated_at>
   ```

4. 一覧の 1 本ずつに、印を付ける。
   - `0067_noah_compute_pool` → 許可あり（[07](../../docs/structure/07-decisions-from-minutes.md) の 2026-12-05 17:38）。
   - それ以外 → `07` と `docs/noah/launch-record.md` と PR の本文から、本人の許可の記録（日付と言葉）を探す。見つかったら、その場所を控える。見つからなければ「許可の記録なし」。
5. **「許可の記録なし」が 1 本でもあれば、公開しないで止まる。** 報告に、次の形で書く。「次の公開で、0067 と一緒に、次の移行が本番に当たります: （名前と、1 行の中身）。1 本ずつ、当ててよいかを教えてください。」中身は、各 SQL の先頭のコメントから写す。
6. 一覧が空で、0067 がもう当たっている時（ほかの担当の公開で当たった時）は、手順 8 へ進む。
7. 全部に許可がある時だけ、公開する。
   1. D1 の Time Travel の復旧点（bookmark）を読んで、記録に書く。
   2. AGENTS §8 の手順で公開する（main の tree と、Sites に保存したソースの tree を `git rev-parse 'HEAD^{tree}'` で照合する）。
   3. 台帳を読み直す。0067 の行がある事を確かめる。
   4. `SELECT type, name FROM sqlite_master WHERE name LIKE 'noah_compute_p%' ORDER BY type, name` を読む。表が 8 つ、索引が 13 ある事を確かめる（launch-record.md の 5 章の表）。数が合わない時は、同じ章の「失敗した時」の表に従う。D（Time Travel で戻す）は、本人の許可が要るので、止まる。
8. **本番の設定を、本人に確かめてから入れる。** 本人に、次の値で開いてよいかを聞く。「はい」の後に入れる。
   - `NOAH_COMPUTE_POOL=on`
   - `NOAH_COMPUTE_POOL_OWNER_SCOPES=`（運営の 2 人の本人 ID。値は本人に聞く。文書に書かない）
   - `NOAH_COMPUTE_POOL_STARTER_POINTS`・`NOAH_COMPUTE_POOL_MONTHLY_POINTS` は、本人が数を言った時だけ入れる。言わなければ、入れない（既定の 0）。
9. **一周する（開く順番の段 0）。** 運営の 2 アカウントで、次を順にする。1 つごとに、できた・できないを書く。
   1. アカウント A: `/noah/shared-compute` を開く。「準備中」でなく、参加の画面が出る。
   2. アカウント A: ブラウザーで参加する。見本ロット 2 件が合格する（端末の一覧の合格の数が増える）。
   3. アカウント B: Mac のターミナルで `node pool-runner.mjs --device <端末ID> --on-ac --cool --unmetered` で参加する（端末 ID とトークンの出し方は、参加の画面の案内どおり）。
   4. アカウント B: 画面の CSV の例を依頼する。A の端末と、もう 1 台（または判定の機械）で合格する。
   5. A の計算枠が増え、B の計算枠が減る。増えた数と減った数を控える。
   6. おすそわけ（B → A に 1 回）と、みんなのタンク（入れる・出す）を 1 回ずつ。
   7. `npm run noah:prod:check -- https://avoado.si --out=<Git の外の dir>` を動かす。
10. 記録する。`CHANGELOG.md` の先頭に 1 行（当たった移行の名前、公開した main の SHA、一周の結果）。`00-index.md` のこの行に ✅。

## 受け入れ条件

- 本番の台帳に、0067 の行がある。当たった移行の全部に、本人の許可の記録がある。
- 手順 9 の 1〜7 が、全部「できた」。できない物がある時は、その画面の文と時刻が報告にある。
- 設定を外す（`NOAH_COMPUTE_POOL` を消す）と「準備中」に戻る事を、手順書として書いてある（止め方。設計 11.3）。実際に外すかは、本人が決める。

台帳の監査（`audit()`）を本番で読む口は、まだありません。[task 188](188-compute-pool-watch.md) で作ります。188 の後に、監査のずれが 0 である事を、もう一度確かめます。

## やらない事

- 許可の記録の無い移行を、本番に当てる事。
- 試行の人の一覧を、運営の 2 人より広げる事（段 1 以降は、本人が決める）。
- 本番の D1 に、書く文（`INSERT`・`UPDATE`・`DELETE`・`ALTER`・`DROP`）を手で流す事。
