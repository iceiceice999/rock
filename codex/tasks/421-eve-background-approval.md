# 421 Eve の Agent を隔離VMで継続実行し、委任を解除まで有効にする

2026-12-29 本人指示。Eve で作った Agent がユーザーの PC・スマホ・ブラウザを操作せず、Agent 専用の仮想環境で画面操作を含む仕事を続ける。本人が選んだ委任範囲は、一度の承認で解除まで有効にする。外部アクセスは公開ページと、本人が許可した API/OAuth のみ。

## 方針

- 予定と出来事による継続実行は既存の Noah Standing を使う。Eve の PC 接続（Codex CLI・Claude Code・Ollama・LM Studio）や本人の画面・ブラウザ profile・cookie を実行環境に渡さない。
- browser/screen の Agent は、Agent ごと・実行ごとの隔離 Linux VM に仮想画面と専用ブラウザを持つ。Eve の Agent 保存・Noah Standing から VM への実行経路を接続する。外向き通信は本人が確認した公開 host の許可リストを通し、OAuth/API は登録済みコネクタを使う。ユーザーのログイン済みブラウザ状態や個人アカウント画面は取り込まない。
- 本人は Noah Hands の Agent ごとの委任状で、手・相手・本人情報の段・回数・仕事の種類・金額の上限を読んで同意する。「停止するまで自動で任せる」を選んだ場合、同意済みの範囲を revoke まで有効にする。
- 既存の上限、危険な手の門、停止、手の記録、本人の明示的な確認が必要な条件は維持する。Agent の設計 digest、委任状や注意文の版、外部アクセス許可 host が変わったら、動作を止めて再同意を求める。
- 委任状の停止まで有効という設定だけでは Agent は起動しない。本人が Noah Standing で継続実行を始める必要がある。ブラウザを閉じた後も続くかは `closedRuns` による利用資格と設定に従う。

## 実装

- `HandMandate` に永続委任の印を加え、期限欄に SQLite 整数として扱える `Number.MAX_SAFE_INTEGER` を保存する。DB migration は不要。読み戻し時に期限欄から永続委任を判別する。
- `mandate.agree` に任意の boolean `permanent` を追加。既存クライアントの有限期限の動作を保ち、永続委任は期限延長の候補から除外する。
- Noah Hands の委任フォームに「停止するまで自動で任せる」と説明、同意、解除後まで有効の状態表示を追加する。
- API の本人認証・所有者 scope・手・相手・段・回数・範囲・版の検査と revoke を再利用する。
- 既存の VM 実装を調査した。`scripts/noah-agent-runtime/desktop_runner.py` はコンテナ内に Xvfb/Openbox を起動し、`noah-desktop/1` のパッケージを実行する。一方、`scripts/noah-isolated-runtime.mjs` は `--network none` で起動し、`services/noah-managed-desktop` は固定パッケージの eSIM 経路で、Eve の個人 Agent / Noah Standing から呼ばれていない。
- このため、永続委任のコードは加えたが、Eve の Agent を隔離 VM で動かす実行配線は未実装。次の実装境界は、Standing から専用 Linux runtime への認証済み service binding、実行単位の仮想ブラウザ、host 許可リストを強制する egress proxy、停止/revoke の中断伝播。バインドや配備が無い状態で画面 Agent を「対応済み」と表示しない。

## 受入条件

1. `permanent: true` の同意後、同じ Agent・設計・条件の下で委任状が有効になり、画面に停止まで有効と表示される。
2. `mandate.revoke` 後は既存の gate が手を止める。期限付き委任状の表示と期限は従来どおり。
3. Agent の設計や同意文の版が変わった時は、永続委任でも止まり、再同意が必要。
4. Noah Standing の起動・`closedRuns`・利用枠は既存のまま。Eve のタブやユーザーのデスクトップ操作を占有しない。browser/screen の job は Agent 専用 VM の X display で実行し、本人の画面・cookie・入力を読まない。
5. `tests/noah-hands-api.test.mjs`、`tests/noah-hands-ui.test.mjs`、`tests/noah-hands.test.mjs` と `tests/noah-standing-api.test.mjs`、`tests/noah-standing-engine.test.mjs` で確認する。

## 状態

2026-12-29: Noah Hands の解除まで有効な委任状と画面はローカル実装。試験・型検査・本番確認は未実施。Eve/Noah Standing から専用 VM への画面 Agent 実行経路は未実装で、作業票 91 の実行基盤を個人 Agent へ接続する必要がある。公開・配備していない。
