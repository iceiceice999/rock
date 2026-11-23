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
- 検証済み: `PATH=/opt/homebrew/opt/openssl@3/bin:$PATH npm run verify` 終了0（主テスト4,591成功・4 skip）。Noah関連577/577、起動引数19/19、guest lifecycle 6試験も成功。最終の入力検査修正後は関連12試験・typecheck・lintを再確認。
- 検証中: 実VMでのGUI入力・画面取得・停止。host前面・clipboardの非干渉観測は未受入。
- PR未作成。対応範囲の拡大と全Agent対応・実機受入を混同しない。
