# みんなの計算の本番開始前に確かめること

[作業票 185](../../codex/tasks/185-compute-pool-go-live.md) の引き継ぎ。ノエルの 2026-12-05 17:38 の許可は 0067 の適用。公開は本番台帳と許可の照合を終えてから進める。

## 本番台帳を読む

1. [avoado.si](https://avoado.si) の Sites プロジェクトに接続された本番 D1 の、読み取り権限がある SQL コンソールを開く。Sites のデータ一覧では `__drizzle_migrations` を参照できなかった。
2. 次の読み取り文を SQL 欄に貼り付けて実行する。

   ```sql
   SELECT hash, created_at FROM __drizzle_migrations ORDER BY created_at DESC LIMIT 3;
   ```

3. 結果の `hash` と `created_at` の列をそのままチャットに貼る。先頭が最新行。SQL コンソールが無い場合やエラーが出た場合は、表示された理由を控える。鍵・トークン・アカウント ID は貼らない。
4. Codex が最新の `drizzle-main/meta/_journal.json` と照合する。`created_at` より後の移行を列挙し、0067 以外が同時に当たる場合は、その移行を 1 本ずつ確認してから再開する。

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
