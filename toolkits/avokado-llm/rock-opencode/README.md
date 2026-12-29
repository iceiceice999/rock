# Rock のローカル開発を始める

RTX 5080 と NVIDIA ドライバーが入った Windows x64 PC で、[Rock-OpenCode-RTX5080.cmd](Rock-OpenCode-RTX5080.cmd) をダウンロードしてダブルクリックします。GitHub のファイル画面では右上の **Download raw file** を使います。PowerShell の手入力は不要です。

初回は `iceiceice999/rock` を `%USERPROFILE%\source\rock` に取得し、Node.js と npm 依存関係、OpenCode、CUDA 版 llama.cpp、Qwen3.5 9B Q8_0 を用意して OpenCode を開きます。モデルのダウンロードは約9.5 GBです。次回はデスクトップの **Rock OpenCode RTX 5080** から開けます。

学習などでRTX 5080を使用中の場合は、モデルを読み込めるだけの空きVRAMができるまで待ちます。

すでに `iceiceice999/rock` を別の場所に取得している場合は、その作業コピーの内側に `.cmd` を置いてダブルクリックします。次回もその作業コピーが開きます。スクリプトは既存の作業コピーを自動で更新しません。

## OpenCode に依頼する

- `Eve の相談画面の設計を確認して、入力欄を変更する案を出して。`
- `Noah のエージェント一覧でこの仕様を実装して、該当テストを実行して。`
- `avoado.si のサイト構成を調べて、関連する画面と設計書を整理して。`

OpenCode は [`AGENTS.md`](../../../AGENTS.md) を入口に、`node scripts/map.mjs eve`、`noah`、`sites` などで必要な設計書とコードを探せます。モデルの呼び出し先は `127.0.0.1` 上の llama.cpp です。コード変更は作業コピーに入り、PowerShell での実行は OpenCode 上で承認できます。

GitHub の閲覧と初回 clone は公開リポジトリから行えます。push や PR の作成には、共同作業者自身の GitHub アカウントと権限が必要です。開発サーバーや一部の検証で環境変数が必要な場合は、対象機能のリポジトリ内手順を参照してください。
