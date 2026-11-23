# 101 Noah共通の専用仮想画面

本人指示 2026-11-23。設計: `docs/services/noah-isolated-desktop.md`。task 84の起動検査を含み、task 91のローカル画面実行を先行する。cloud契約・外向き通信・課金・本番配備は対象外。

## 作業範囲

- 既存Colima VMとcontainer実行器を使い、Agent名に依存しない `noah-desktop/1` を登録・接続・Workへつなぐ。
- guest内にだけXvfb画面を起動する。準備失敗・停止・実行期限切れではcontainerを終了し、host操作へ切り替えない。
- 起動引数の検査をtask 84の参照実装から移し、CIと実行時の経路に接続する。
- 登録画面に実行環境の選択と対応範囲を表示する。画面の閲覧は実行条件にしない。
- schema/入力/結果/版/所有/停止の試験、guest GUIの実機検証コマンド、README・記録を整える。

## 合格条件と状態

- 実装済み: 共通契約、runtime、登録UI、起動検査、閉じた画面と独立したWork処理の回帰試験。
- 検証済み: `PATH=/opt/homebrew/opt/openssl@3/bin:$PATH npm run verify` 終了0（主テスト4,591成功・4 skip）。Noah関連577/577、起動引数19/19、guest lifecycle 7試験も成功。入力検査修正後に関連12試験・typecheck・lint、実測で見つけたwindow manager準備競合の修正後に関連18試験・lintを再確認。
- 実測成功: 同じMacの既存Colima VMで合成Tkウィンドウへのxdotool入力、scrot画面取得、non-root、host home/input device/daemon socket非共有、取消後のcontainer消滅を確認。実行imageは `sha256:5f9639825a748e0979ef835cef6abfbe8c2494418dbd7e82ee556b854984bc67`。
- hostの補助観測: 合成試験の前後で前面アプリPID・ポインタ位置・clipboard更新回数が一致。画面画像・入力内容・clipboard本文は取得していない。前後比較であり連続監視や全アプリ受入ではない。
- 再実行: `NOAH_TEST_ENGINE_HOME=<既存Noah専用Colimaの絶対パス> node --experimental-strip-types scripts/check-noah-desktop.mjs --live`。初回はimageを構築する。保存先を省略すると既存の既定保存先を使う。
- ✅ 初期実装・合成GUI実測: [PR #29](https://github.com/iceiceice999/rock/pull/29)。Mac/Windows専用アプリ・外部サイト・任意依存・viewer・別Mac受入・配布更新は未対応/未実施。全Agent対応や本番受入を意味しない。
