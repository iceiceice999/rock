# 311　個人と会社の事業再投資

[担当の仕様](../../docs/services/eve-reinvestment.md) ・ [会話で使う担当](../../.codex/agents/avokado-reinvestment.toml) ・ [案件と着金の確認](275-eve-agent-builder.md#revenue-run)

## 確認する

「今月いくら事業に回せる？」と依頼する。Mac では次のコマンドで同じ集計を確認できる。標準出力は日本語、`--json` は計算の内訳、`--save` は本人専用の報告書を更新する。外部通信・送金・売買・実発注は行わない。

```sh
node scripts/eve-reinvestment.mjs
node scripts/eve-reinvestment.mjs --json
node scripts/eve-reinvestment.mjs --save
```

基点は `~/Library/Application Support/Noah`。出力は `reinvestment/latest.txt` と `reinvestment/latest.json`。見直すときは作成時刻と月を確認する。報告書は毎回置き換える。同じ明細を再び利益に加えたり、前の提案を支出済み扱いしたりしない。`reinvestment/STOP` がある間は両方を停止表示にし、取り除けば次の集計から再開する。

## 着金を確認する

- 既存の `avokado-orders` は本人が明示した入金名義に従って一方にだけ割り当てる。もう一方は、別の正当な売主の案件台帳と照合記録の一式を `avokado-orders-own`（個人）または `avokado-orders-company`（会社）に置いた場合に同じ形式で読み取る。専用の２か所だけでも使える。既存の応募処理を重ねて起動しない。
- 受注経路の `own` は事業者の端末という意味。入金名義は別に確認する。初回は `--json` の `awaitingOwner` に台帳の種別と `scope` が出る。実際の売主、受取名義、署名元を確認した本人だけが、該当する台帳のフォルダに `reinvestment-owner.json` を置く。例は `{"owner":"own","scope":"照合した値"}`。会社は `company`。会社受注分を個人の原資にはできない。
- 各フォルダは所有者だけがアクセスできること。売主・区分・４者の公開鍵と端末が一致する案件台帳、売り場の検収と Wallet の入金の署名を照合する。署名元の設定や名義・口座の本人確認は[案件運転側](275-eve-agent-builder.md#revenue-run)で行う。権限・秘密鍵・銀行情報をこの担当には渡さない。
- 未接続なら金額不明。入金確定前の注文、仮払い、見積もり、目標額は含めない。同じ名義区分に複数の台帳があればその区分を保留。同じ売主または入金明細の重複は両方を保留する。端末の記録が最新かは利用前に確認する。
- 対象は日本時間の当月分。手数料控除後の着金から確定直接費を引き、赤字も含める。過去の月の利益は自動で繰り越さない。返金、他者の取り分、繰越損失、税や運転資金などは本人の金額が必要。残高の取得や税額の決定は行わない。

## 名義ごとの条件

`reinvestment/own.json` と `reinvestment/company.json` を分ける。権限は 600。条件が欠けていれば提案額は 0 円。次は**試験用の架空例**。実際に使う時は当月の報告の各名義の `scope` と `month` を用い、本人が確認した金額と候補だけを入れる。端末、名義、鍵または月が変われば更新する。

```json
{
  "owner": "own",
  "month": "2026-12",
  "scope": "mock",
  "adjustmentsYen": 500,
  "reserveYen": 1000,
  "monthLimitYen": 6000,
  "freeCashYen": 7000,
  "committed": [{"id":"taken","costYen":1000}],
  "candidates": [
    {"id":"large","costYen":4500,"benefitYen":8000,"basis":"30日間の作業外注費の削減見込み"},
    {"id":"tool","costYen":2500,"benefitYen":4500,"basis":"30日間の作業費の削減見込み"},
    {"id":"process","costYen":2500,"benefitYen":4600,"basis":"30日間の再作業費の削減見込み"}
  ]
}
```

1. `adjustmentsYen` は未控除の返金・損失・他者分、`reserveYen` は当月利益から残す額。決定済みの当月投資は候補から外し `committed` に一度だけ記載する。いずれも直接費等で控除済みの分は含めない。
2. 予算は「当月差引 − 調整 − 留保 − 決定済み」「月上限 − 決定済み」「それらを取り置いた後に実際に使える金額 `freeCashYen`」の最小値。負なら 0 円。条件や残高が変わったら再計算する。
3. 独立した使途を最大12件。効果の重複は除き、同時に必要な支出はまとめる。候補ごとに費用、今後30日間の追加粗利か削減見込み（今回の費用を引く前）、根拠を記す。個人情報は書かない。費用を引いた見込みが最大の組み合わせを選び、同額なら支出が少ない方を優先する。成果は未確定。実行と支払確認は別の手続き。
4. 例で着金 9,000 円、直接費 1,000 円なら予算 5,000 円。tool と process が提案され、残りは留保込み 1,500 円。増益見込み 4,100 円は残りに加えない。

## Mac での定期実行と停止

2026-12-18 にログイン中の利用者の LaunchAgent `si.avokado.eve-reinvestment` を登録。ログイン時と 21,600 秒ごとに端末内で `--save` を実行する。Mac がスリープ中やログアウト中は定刻の更新を保証しない。既存の募集検索は変更しない。設定ファイルは `~/Library/LaunchAgents/si.avokado.eve-reinvestment.plist`。実行ファイルは `reinvestment/runtime` に置いた `eve-reinvestment.mjs` と `eve-revenue-evidence.mjs`。両方ともリポジトリと SHA-256 が一致。以降の変更は両ファイルを合わせて検証し更新する。

```sh
# 前回の結果、起動回数、実行間隔を確認する
launchctl print "gui/$(id -u)/si.avokado.eve-reinvestment"
# 現ログイン中の定期実行を解除する
launchctl bootout "gui/$(id -u)/si.avokado.eve-reinvestment"
# 再登録する
launchctl bootstrap "gui/$(id -u)" "$HOME/Library/LaunchAgents/si.avokado.eve-reinvestment.plist"
```

## 検証記録

- 2026-12-18 の初回は終了コード 0。本人以外が読めない報告書を確認。個人・会社とも照合先が未接続で提案 0 円。口座残高と実着金は不明。取引先・銀行・証券への送信、発注、支出は 0 件。
- `node --test tests/eve-reinvestment.test.mjs tests/eve-revenue-orders.test.mjs` は独立再検収を含め 22 件合格。実際の受注経路から名義を決めず、応募処理の追加起動もしないことを確認。
- `node --test tests/eve-revenue-*.test.mjs tests/eve-reinvestment.test.mjs tests/eve-operation*.test.mjs toolkits/noah-coconala/test/background.test.mjs` はローカルの模擬接続を許可して 62 件合格。
- 最新の Noah 登録担当との統合後、上記の対象に `tests/eve-local-development.test.mjs` と `tests/noah-registration-local.test.mjs` を追加して 84 件合格。最新の署名照合コードを Mac に反映し、定期実行の再起動で終了コード 0 とファイル一致を確認。差引額と月上限を変えた 1,900 通りの予算検算も通過。
- `npm run verify` は分割再試行。OpenSSL 3 の指定、依存パッケージの参照先の修正、並行して入ったテストの修正を取り込み、型・lint・設計・リポジトリ・課金ドライラン・ビルドと配布物の検査を通過。API は単独再試験で仕事 1,918 項目、CSV 385 項目に合格。設計検査の現行コマンドは `npm run design:check`。
- 統合中に実行した `npm test` は 8,121 件中 8,107 件合格、6 件省略、4 件失敗、4 件中断。個別再試験で AMC デモ、mii の署名とブラウザ、Noah のブラウザ・移行復旧・資料の再取込、利用許可の 7 件合格。残る `tests/noah-compute-pool-runner.test.mjs:217` はランナーが電池駆動と判定して停止。外部電源を認識した状態で `node --test tests/noah-compute-pool-runner.test.mjs` を再確認する。電源の条件・試験の内容は変更していない。全体の一括合格は未確認。
