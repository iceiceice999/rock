# 316　Eveの提出直後の中断とNoahへの引き渡し

2026-12-21　[端末内で再開する手順](../../docs/services/eve-language.md#成果を保存した直後にプロセスが終了した場合) · [設計](../../docs/structure/04-eve-noa-amc-sky.md#eve-local-agents)

## 対象

Eveの実行担当が端末内で提出記録を保存し、AMCが進捗を更新する前に異常終了すると、提出が済んでいても `handoff` で止まっていた。既存の照合と承認の範囲で復旧する。検査担当の中断、未確認の操作、旧形式で必要な項目がない場合は再実行しない。ロック回収には既存の停止確認が必要。Webの画面・API、外部接続、モデル選択、課金、本人の受入は変更しない。

## 検証

- `node --test --test-concurrency=2 tests/eve-language*.test.mjs tests/amc-goal-cycle*.test.mjs tests/noah-company-timeline.test.mjs` は69件合格。修正前は強制終了後の再開2例が失敗。別プロセスを終了させてロックを回収し、停止・再開、差し戻し、試行枠、同じフォルダの重複指定を確認した。
- 3担当の例で各担当1回、検査を含めて6回。Noahの読込処理で依頼1件、機械検査済み1件、本人受入0件。表の例では誤った一括回答を再度の生成なしに検査へ渡し、残りの枠で修正した。
- 独立検収で試行回数の不一致と過大な要約の扱いを指摘され、回帰試験に加えた。不整合・欠落・検査中の中断では確認待ちを維持し、成果を確定しない。試験は端末内で行い、公開サービスでの稼働や実機の電源断は未確認。
- 実装は `2fa83d0fd10`。独立再検収で呼出し回数・試行合計の不整合と過大な要約の3例がすべて `handoff` になった。画面部品の試験環境で模擬回答4件の読込、1件への絞り込み、閉じた後の消去を確認。実績の計上と読込以降の通信は0件。確認時の公開版では `/noah?tab=companies#timeline` と `/noah?tab=activity#noah-activity` に通常のAgent一覧が表示され、記録読込の入口は確認できなかった。
- 最新の「活動記録」を含む `c6df82329b5` に統合して、上記に `tests/noah-directory-home-front.test.mjs` と `tests/noah-home-front-ui.test.mjs` を追加。94件中93件成功、10秒制限に達したAMCのデモ1件は単独で成功。独立検収の指摘2件は修正後に再検収済み。
- `9bc30f729dc` を取り込み、`node --test --test-concurrency=1 tests/eve-language*.test.mjs tests/noah-company-timeline.test.mjs tests/amc-goal-cycle*.test.mjs tests/noah-directory-home-front.test.mjs tests/noah-home-front-ui.test.mjs` で94件が一括で合格。地図・年表と差分の検査に合格。先行作業票315を保持し、今回は316に採番。
- 統合前の `npm run verify` はOpenSSL 3とlockfileの依存を使い、型検査とlintに合格。全体試験8,239件のうち8,230件成功、6件スキップ、3件失敗。Pixelの保存・読込試験2件は個別に再試験して成功。`tests/noah-compute-pool-runner.test.mjs` のHTTP試験だけは実行環境で電池駆動と判定され、3プロセスとも参加を拒否した。電源判定や試験は変更していない。AC接続時に `node --test tests/noah-compute-pool-runner.test.mjs` で再確認する。
- 全体試験以降の検査は分割して実行。パッケージ検査、付属ツール、Webビルドと配布ファイル637参照、後続の運用検査に合格。`npm run test:api` は初回タイムアウト後の再実行で仕事API 1,918項目・CSV 385項目に合格。統合後に全体チェーンを通しての再実行はしていない。
