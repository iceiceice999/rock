# 318　月70万円の目標とCardputer ADVの案件準備

2026-12-21　[案件別の運転](../../docs/structure/04-eve-noa-amc-sky.md#monthly-orders) ・ [接続・検収・着金](275-eve-agent-builder.md#revenue-run) ・ [本体の操作と停止](../../systems/rock-star-os/targets/avocado-mini/noah-lite/README.md#local-work)

## 読み方

目標はMacとマイコンで一つ。日本時間の当月に照合した銀行着金から確定直接費を引く。未接続時の実額・残額は null。接続後も対象台帳以外の残高は含めない。見積もり、応募、仮払い、下書きの件数は着金に足さない。

- 商品名とコピーを10点で8万円とする仮説では手数料22%、修正の予備10%、作業・確認費1,160円/点、受注対応と営業3,000円/件を引く。残り39,800円/件で18件。受注率10%を仮定すると提案180件、営業と確認78時間。税・固定費は別。明示された点数を超える提案は作らない。実需・受注率・月内着金は未検証。
- 開発・業務自動化は個別見積用に分ける。最新100件の公開番号と表示予算・応募人数・参照先・取得時刻を記録する。担当が範囲・費用・利用条件と最新の受付状態を確認する。文章の見積もりや自動応募には入れない。
- Macが起きている間の公開検索は既存の LaunchAgent `si.avokado.eve-order-search` 1本。前の作業場所から依存のfflateがなくなり停止していた。旧設定を退避し、本人専用の実行用コピーと `--cardputer` に切替。6時間ごとから1時間ごとに変更した。ログイン時にも実行する。自動応募・支払は無効。クラウド常駐は行わない。

## 確認と再開

Macの `~/Library/Application Support/Noah/avokado-orders` 内の monthly.txt、last-run.json と必要に応じ development.json を読む。STOP を置けば次回から停止。取り除くと次の定期検索で再開する。本体は別にSで停止する。時刻を確認し、前回の記録を今回分と混同しない。

```sh
node scripts/eve-revenue-run.mjs --status
launchctl print "gui/$(id -u)/si.avokado.eve-order-search"
# 検証後の再配置時のみ。表示された新しいディレクトリに実行用コピーを作る。
node scripts/eve-revenue-package.mjs "$HOME/Library/Application Support/Noah/avokado-orders"
```

Node 26とlockfileの依存が必要。実行用コピーは起動時の依存、登録確認とUSBの処理を収録。独立プロセスで読込を検査する。専用接続や実取引の初期化にはソース側の手順を使う。旧plistは更新時に退避。設定を戻す場合は同じジョブを停止し、戻す実行先の依存と引数を確認してから再登録する。

本体の仕事画面でJを押すと試算が切り替わる。USBは待機中の登録済み端末へ、今回の新規候補から最大1件の分類と数値だけを送る。再照会は `node scripts/eve-revenue-cardputer.mjs <公開募集番号>`。配信失敗でMacの台帳を失わない。本体の停止時、接続中の別アプリ、締切当日、金額・応募人数が不明なときは転送を見送る。開発の表示はRAM上で1件限り。自動的な再送はしない。

## 検証記録

- 12月21日05時54分 JSTの更新後、定期検索の初回終了は0。公開一覧40件から新規提案0件、開発の見積候補0件。受注、送信、納品は0件。本人専用Chromeの終了済みプロセスの古いロックを退避。読取専用の接続確認でログインが必要。取引用の署名元も未登録。本人確認・口座状態・着金額は不明。秘密鍵を準備端末へ渡さない。
- 登録済みCardputer ADVの全8MiBを本人用フォルダに退避し、再読出しとの一致を確認。区画表と旧アプリを照合し、許可されたアプリ領域だけを更新。全域読戻しで書込セクター外は元の退避と一致。アプリのSHA-256は `7bbf41a964971d7aa046081a5b6d3c702e192fd9adcb6a5e10efc592cb8cebb0`。再起動で元の下書きを確認。WORK PLANは10、8、1点の試算がMacと一致。公開中の開発案件をUSBへ渡し、応募過多でSKIP。実機の画面目視・電池運転・Wi-Fi単独取得は未確認。登録先Wi-Fiの検出は0件。
- `node --test tests/eve-revenue-*.test.mjs tests/eve-reinvestment.test.mjs` 69件、noah-liteで `python3 -B tests/work_report_test.py` 3件、`c++ -std=c++17 -Itests tests/work.cpp -lz -o /tmp/eve-work && /tmp/eve-work`、`pio run -e esp32s3` が成功。独立検収の指摘を受け、商品点数の範囲と人数不明、AI禁止表現、開発の誤判定、USBでの重複と低予算の判定を修正。
- `npm run verify` は初回に追加試験のlintを修正。再試行で型・lint・設計に合格、全体8,289件中8,282件合格、6件省略、既存の計算端末のHTTP試験1件が失敗。単独の `node --test tests/noah-compute-pool-runner.test.mjs` でも電池駆動と判定して3台が参加を拒否。電源条件は変更していない。後から追加したCSV候補と履歴の検査は関連試験を再実行した。
- 全体試験以降の17コマンドを分割して実行し、パッケージ、課金の模擬試験、Webビルド、配布物、ローカルAPI、運用検査がすべて成功。本番Webの変更・公開はなし。
