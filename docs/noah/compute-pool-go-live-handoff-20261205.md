# みんなの計算の本番開始前に確かめること

[作業票 185](../../codex/tasks/185-compute-pool-go-live.md) の引き継ぎ。ノエルの 2026-12-05 17:38 の許可は 0067 の適用。公開は本番台帳と許可の照合を終えてから進める。

## 公開前の検証

`1d1b0b9ba` の `npm run verify` は `npm test` で失敗が出たため打ち切った（2,158 件合格、11 件失敗、583 件中断）。AMC のファイル取得テストの 6 件は子プロセスのタイムアウトで、`node --test tests/amc-workspace-snapshot.test.mjs` で再実行した 9 件は合格した。MCP の 5 件は `tests/mcp-connector.test.mjs` と `tests/mcp.test.mjs` にある。公開の前に `npm run verify` の再検証が必要。

## 本番台帳を読む

2026-12-06 に公開第391版を再確認した。Sitesの `DB` 一覧は50表で省略0、移行台帳と任意SQLの読み取り口はなかった。Wranglerは未認証。本番の未適用移行は未確認のため、公開・D1変更は保留した。188の審査者用の移行履歴と表・索引の読取は[作業枝の検証](https://github.com/iceiceice999/rock/actions/runs/47544802395)とローカルD1で確認した。新しい口を本番で使えることはまだ確認していない。

同日の最新main `b186783bd` を取り込んだ候補 `cb339dce7` は対象125件が合格し、全体検査でmainにもある33件が失敗した。候補からだけ発生した失敗は0件。公開前には、適用される移行と配備する版の全体検査を両方確かめる。[候補のCI](https://github.com/iceiceice999/rock/actions/runs/47544887068) · [mainのCI](https://github.com/iceiceice999/rock/actions/runs/47544507265)

2026-12-05 の確認対象は GitHub の `main` `1d1b0b9ba` と Sites の公開第 346 版。Sites のコネクターと設定画面で本番 `DB` のテーブル一覧を確認した。`eve_fund_forecasts` は表示され、`__drizzle_migrations` と SQL 入力欄は表示されなかった。Cloudflare の画面はサインインが必要で、Mac の Wrangler からも本番 D1 への読み取り認証を確立できなかった。

1. [avoado.si](https://avoado.si) に接続された本番 D1 を特定し、読み取り権限を持つ SQL コンソールまたは認証済み CLI を使う。
2. 次の読み取り文を実行する。

   ```sql
   SELECT hash, created_at FROM __drizzle_migrations ORDER BY created_at DESC LIMIT 3;
   ```

3. 結果の `hash` と `created_at` を作業記録に控える。先頭が最新行。SQL コンソールが無い場合やエラーが出た場合は、表示された理由を控える。鍵・トークン・アカウント ID は記録しない。
4. 最新の `drizzle-main/meta/_journal.json` と照合する。`created_at` より後の移行を列挙し、0067 以外が同時に当たる場合は、その移行を 1 本ずつ確認してから再開する。確認時点の journal は 0067、0068、0070、0071、0069 の順。0069 は仕事の分担と貢献の記録を追加する。`eve_fund_forecasts` の表示から分かるのは表の存在までで、移行の適用済み一覧は台帳で確かめる。

## 本番開始を再開する

1. 移行が必要な場合は [公開の判定の記録 5 章](launch-record.md#5-migration-が途中で失敗した時の戻し方監査の-9-番) に従い復旧点を控える。
2. 最新 `main` と Sites に保存するソースの tree が一致することを確かめる。
3. 許可された移行だけが当たる版を公開し、0067 の台帳行と、8 表・13 索引を照合する。0067 が適用済みの場合も台帳行を確認する。
4. `NOAH_COMPUTE_POOL=on` と運営 2 アカウントの `NOAH_COMPUTE_POOL_OWNER_SCOPES` を使った試行を、ノエルに確認する。開始枠と月の基本枠はノエルが値を指定した場合に設定する。
5. 承認の後、[作業票 185 の手順 9](../../codex/tasks/185-compute-pool-go-live.md#手順) の一周と本番チェックを実行する。

## 受付を止める

1. `NOAH_COMPUTE_POOL=drain` に切り替える。新しい依頼・端末登録・配布が止まる。
2. 開いている依頼が終わり、未合格分の枠が定期の片付けで戻ったことを確認する。
3. `NOAH_COMPUTE_POOL` を外す。「準備中」が表示され、API の受付が止まる。戻らない枠や監査のずれがあれば、`on` に戻す前に[設計書 11.3](compute-pool-design.md#113-止める時)に従って確認する。
