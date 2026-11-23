# Noah — 本人の操作を占有しない専用仮想画面

- 本人が言う一言: 「agentを動かす時に画面がジャックされて他の作業が全くできなくなるという不便を解決したい」「何にしてもで、このシステムをnoahに組み込む」（2026-11-23）。
- Goal: Agent名に依存せず、画面操作を同じPC内の専用Linux VM・仕事ごとのcontainer内に閉じ込め、本人は元の画面を使い続ける。入力は所有者・固定版・依頼。出力は既存Workの成果・停止状態。
- Noaがつなぐもの: 既存Colima `noah-exec`、共通の `noah-desktop/1` 実行定義、専用Xvfb画面、既存の登録・配布・招待・実行器。Agentごとの専用adapterを増やさない。
- AMCの工程: 所有・版確認 → 固定image準備 → container内だけに仮想画面を起動 → 登録entrypointを実行 → 成果をWorkへ返す → containerと作業volumeを終了。画面表示のpollに実行を依存させない。
- Jevの合格条件: VMのhost mount 0、containerのhost network/bind mount/device/published port 0、ホストDISPLAY/ブラウザprofile/clipboard継承0、guest画面準備失敗時のentrypoint実行0、取消後の新規実行0。画面なしの既存13 recipeは変更しない。実機ではguest内の入力結果一致とhost前面・clipboard変化0を別に確認する。
- 出力先: 既存の登録画面・接続状態・実行中・成果データ。画面を奪うviewerを自動で開かない。
- Wallet: 既存の確認・上限を保持。新規課金・外部サービス契約なし。
- hardware profile依存: まず現行のMac/Colima/Linux。Windows/macOS専用AgentをLinuxで動くものとして扱わない。
- 失敗時: 仮想画面・依存・容量・実行環境の不足を接続失敗として示す。本人のデスクトップに切り替えるfallbackは設けない。
- 記録: 固定source/manifest/image、実行定義、既存Workの状態・成果。本人の画面・入力内容は収集しない。

## 共通契約と初期対応範囲

`noah-desktop/1` は `schema, language, entrypoint, model` の4項目。初期対応はPython、標準ライブラリと同梱コード、guest内のTk・xdotool・scrot。モデルとの通信は既存stdio経由。登録するcode・runtimeは既存のhashと所有確認に束縛する。

`noah-terminal/1` は従来通り変更しない。画面用もネットワークは `none`、外部アカウント・hostのcookieやファイルを渡さない。インターネットを使うブラウザAgent、任意依存の導入、macOS/Windows固有アプリ、閲覧専用viewerは後続の対応が必要。すべての既存Agentが変更なしで動くとは表示しない。

接続時に実imageでTkの起動probeを通す。実行時もXvfbとwindow managerの準備ができるまでentrypointを起動せず、いずれかが終了した場合はAgentを停止する。

仮想画面はcontainer内でのみ作る。`DISPLAY=:99` はguest起動器が内部で設定し、外側の起動引数からDISPLAYやsocketを渡すことは禁止する。画面の数値・サイズ・起動commandをアップロード定義から変更できない。

## 検証

- `npm run noah:screenless:check`
- `node --experimental-strip-types --test tests/noah-screenless.test.mjs tests/noah-desktop.test.mjs tests/noah-launch-close.test.mjs tests/noah-terminal.test.mjs`
- `node --experimental-strip-types scripts/check-noah-desktop.mjs --live` は専用VMで実際のGUI操作を確認する任意の実機検証。未実施を成功と記録しない。

この文書は実装契約。実行器のテスト結果と実機受入状況はtask 101へ記録する。
