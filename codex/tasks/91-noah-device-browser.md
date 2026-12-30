# 91 専用VMのブラウザと仮想画面（Eve Agent連携）

設計: docs/noah-agent-market-design.md §4.2・§6、docs/services/noah-screenless.md。先に 75・84。費用が増えるので、月の上限の中で始める。

## やること

1. 面が `browser` の Agent に、専用の端末の中のブラウザ（画面なし）を渡す。本人のブラウザの profile・cookie は使わない。
2. 面が `screen` の Agent に、専用の端末の中の仮想の画面を渡す。本人の画面は渡さない。
3. のぞく。ターミナル・ブラウザ・画面を、本人が見るだけの窓で開ける。既定は閉じている。代わりに操作する機能は入れない。
4. ログインが要るサイト。雲の端末には本人のログインを入れない。相手の許可（OAuth・API）で足りない物は「準備が必要」と表示し、家の端末ができてから扱う。
5. 接続計画。面に合う置き場所だけを残す。費用の見込み（ブラウザ 4 分で約 $0.01）を接続の 1 行に出す。
6. Eve の個人 Agent と Noah Standing から、同じ Agent の仕事番号で専用 Linux runtime を起動・照会・停止できるようにする。1 job ごとに仮想画面・ブラウザ・一時プロファイルを分け、完了後に破棄する。
7. 外向き通信は、本人が job の範囲として確認した公開 host だけを egress proxy で許可する。redirect と subresource も同じ検査を通す。API/OAuth は登録済みコネクタ経由に限定し、ユーザーのブラウザ cookie・session・個人アカウント画面は渡さない。
8. Noah Hands の「停止するまで自動で任せる」は、その Agent の既存の手と上限だけに使う。委任の revoke、Noah Standing の stop、VM job cancel は同じ job を止め、実行中の revoke 後に新しい外部操作を受け付けない。

## 変えないもの

- 面が `own-device` の Agent は受けない。
- 外向きの通信は接続要件の `egress` だけ。鍵を隔離環境へ入れない。
- Agent・owner・job の scope をサーバー側で照合する。VM へクライアント指定の URL・host・実行パッケージ・認証 cookie を渡さない。

## 合格条件

- browser-use を使う試験用の Agent が、専用の端末（雲）の中で Web ページを読み、成果を返す。本人の端末では何も開かない。
- Eve で作った個人 Agent の Noah Standing job が同じ専用 runtime を使い、公開の許可 host を読める。未許可 host、許可 host からの未許可 redirect/subresource、owner/Agent/job の不一致は拒否される。
- ユーザーのブラウザ profile・cookie・入力の読み取り 0。OAuth/API の資格情報はコネクタからの短期権限だけで、browser guest に永続保存しない。
- revoke/stop 後の新しい操作 0。実行中 guest と egress grant の停止が確認できない時は結果を `unknown` とし、自動再送しない。
- のぞく窓を閉じたままでも完了する。開いても、入力は Agent へ届かない。
- 84 の検査が通る。tests/noah-device-browser.test.mjs、`npm run typecheck`。

## 現状（2026-12-29）

`desktop_runner.py` は guest 内に Xvfb/Openbox を作るが、既存の一般実行器は `--network none`。`noah-managed-desktop` は固定パッケージを実行する eSIM 専用経路で、Noah Standing の自分用 Agent とは未接続。この task の browser/screen 経路と egress proxy は未実装。task 421 の解除まで有効な委任状だけでは仮想画面が起動しない。
