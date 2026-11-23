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

## 2026-11-23 システム設計とのローカル再照合

- 基準: PR #29の `33e08dff28b034d5377d4599073048fdfc8ef54a` と「avokadoシステム設計 2026-11-23」第8節。Daisukeの本人Mac下書き・並行保存の実測は別経路。専用仮想画面の受入は既存Colima/Linux/Pythonの合成GUIだけであり、一般提供・任意Agentの受入へ合算しない。
- 既存根拠: 登録画面はLinux内のPython、macOS/Windows専用アプリと外部サイトの未対応を表示。guest起動器はXvfb/window managerの準備を待ち、不成立ならentrypointを開始しない。接続失敗時は実行器を返さず、hostへの代替起動経路はない。
- 最小追補: 登録画面を通らない配布・招待経路でも接続状態に「ローカルLinux/Pythonの試作」「macOS・Windows専用アプリ、外部サイトは未対応」を表示。準備失敗時は依頼の未開始、本人画面で代替実行しないこと、元の作業を続けられることを案内する。
- 回帰: 準備失敗を注入し、失敗状態・execution非開示・実行拒否・準備の自動再試行なしを確認。別の接続済み作業は実行可能で、失敗した接続の切断後も停止されない。接続済み/失敗時双方に対応範囲が表示される。
- 今回のローカル検証: `node --experimental-strip-types --test tests/noah-desktop.test.mjs tests/noah-screenless.test.mjs tests/noah-launch-close.test.mjs tests/noah-terminal.test.mjs` 19/19、`python3 -B tests/noah-desktop-guest.py` 7/7、`npm run noah:screenless:check` 19/19。`node_modules/.bin/oxlint scripts/noah-terminal-installations.mjs tests/noah-desktop.test.mjs` 終了0。
- 追補は別作業先のローカル変更。PR #29の更新・draft解除・push・外部操作・本番反映なし。今回の全体verify・実VM再測定・ブラウザ実表示・連続したhost非干渉観測は未実施。元作業継続の新規証拠は接続管理の合成回帰であり、Daisukeの並行保存や実Mac連続観測とは区別する。
