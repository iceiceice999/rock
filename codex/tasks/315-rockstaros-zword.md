# 315　RockstarOSの自社ビルドをSpiderとEveで比較する

開発者が自分のMacで明示的に選んだ二つのビルドを対象にする。成果はローカルのJSON一件。原本の変更、解析対象の実行、外部送信、課金、配布、実機操作は行わない。

## 準備

Apple Silicon、Node.js 26、Python 3.12で確認。[Zword 0.2.3](https://github.com/sai2fast/zword/releases/tag/v0.2.3) の aarch64-apple-darwin アーカイブを [公式手順](https://github.com/sai2fast/zword/blob/v0.2.3/docs/install.md) に従い、タグ・コミットとGitHubのビルド証明、SHA256SUMSを照合する。CLI本体、LICENSE、THIRD-PARTY-NOTICES.txt を本人の ~/.local/opt/rock-zword-0.2.3/ に置く。実行ごとにCLIのSHA-256を固定値と照合する。MCPやGUIの設定は不要。rootfsの読取りには専用のPython環境で ext4==1.4.1 が必要。今回のMacでは reader に用意した。

## 比較

信頼済みのビルド環境で行う。旧版と候補版についてそれぞれ、ビルド記録（freeze-manifest.json の files_sha256 など）で別途確認した入力のSHA-256を指定する。出力には未作成の専用ディレクトリを使う。出力の build.json のハッシュは信頼した端末側で保持する。本人が指定したハッシュの一致は第三者の署名を証明しない。

```sh
reader="$HOME/.local/opt/rock-zword-0.2.3/reader/bin/python"
exporter=systems/rock-star-os/os/tools/zword_export.py
old_id=$("$reader" "$exporter" rootfs "$OLD/rootfs.ext4" "$OLD_SHA256" "$OUT/before")
new_id=$("$reader" "$exporter" rootfs "$NEW/rootfs.ext4" "$NEW_SHA256" "$OUT/after")
npm run --silent rockstar:zword -- --local "$OUT/before" "$old_id" "$OUT/after" "$new_id"
```

- rootfs は /usr/sbin/rockd だけ。standalone は単体のARM64 Linux ELF。apk は標準の classes.dex から連続した8ファイルまで。解析部分は各版合計16 MiBまで。種類の混在は禁止。
- CLIは入力を本人所有の専用領域にコピーし、ネットワーク禁止のmacOSサンドボックス内でZwordを起動する。CLIの解析用一時領域は終了時に消す。本人が準備した出力ディレクトリと標準出力は手元で管理する。外部から受領した未信頼のイメージを展開する用途には使わない。
- 終了値0は同一バイト列かつ解析範囲の確認が済んだ比較。3は変更候補、部分解析、曖昧な対応、DEX限定などの要確認。2は対象不一致・未検査・実行環境の不備。作業記録は独立検収まで未完了に保つ。Eveの照合が一致しても、Jevの検収、配布許可、実機合格は付かない。
- Androidはクラス数とメソッドの解析状況を集計する。署名・権限・実行時の動作、JNIの解決、ネイティブライブラリの比較は対象外。保存処理の候補はシンボルが両版で確認できる場合に限って再試験の参考にする。

## 確認方法

`node --test tests/spider-zword.test.mjs` で対象の取り違え、範囲、ページング、報告の境界を確認する。実解析は上記の比較コマンドで行う。ローカル開発用の手動操作のみで、共有MCPとオンラインのAgent実行には登録しない。自動実行に広げる際には本人の権限とBrokerの対象制限、有料時のWalletの予約、Jevの検査を接続する。

## 2026-12-21　Macでの実測

公式CLIの配布元、タグ v0.2.3、ソース 41a9c7fbc4d738779546a662b7bb1fbc5971f9d8 を GitHub attestation で照合。アーカイブのSHA-256は 35e066e48392691e37fd559c0105c55ca55f538e843b29b0a954d6e73d4b47ea。CLI本体はホスト処理に固定した。実行時のログには対象ファイルの内容を出さない。

| 入力 | 結果 |
| --- | --- |
| 過去の開発用rootfs.ext4 2件 | イメージのハッシュは別。取り出したrockd各17,968バイトは一致。60組に対応候補、未解析範囲あり |
| 現行rockd.cと試験用に保存カウンターの文字バッファだけを32から48にしたもの | ARM64 musl、シンボルあり。137組中1組に変更候補。保存処理の再試験を提示 |
| 同じソースの組を最適化し、シンボルを除いたもの | 109組中1組に変更候補、対応が曖昧なグループ1件。機能名は推定せず |
| Android Shell の1クラスと2クラスを使った試験用コンテナ | 旧2メソッドと新7メソッドの解析が完了。配布用APKの検証は未実施 |

単体ビルドは Zig 0.14.1 の cc、aarch64-linux-musl、-O2、-fstack-protector-strong で作成。シンボルありでは -fno-inline、もう一組は -s。変更はGit外のコピーに限った。AndroidはJDK 17で CapabilitySnapshotFreshness をコンパイルし、候補に UsageCurrencyFormatter を追加した。D8 8.9.35（min API 35）の classes.dex とマニフェストを収めたZIPで読み込みを検証した。インストール可能なAPKではない。

4件とも終了値3。Spiderの観測をWorkに記録し、Eveの組込み照合で要確認になった。試験結果はZwordの出力から再計算した。OS起動、既存のrocktest実行、Jevの独立検収、Android端末、配布は未確認。

<a id="remaining"></a>
### 残りの確かめ（1 つずつ別に記録する）

比較が一致しても、下の行は進まない。比較は手動のままにし、オンラインの自動実行につながない。

| 残り | 状態 | 終わったと言える証拠 |
| --- | --- | --- |
| OS 起動 | 未確認 | 比べた版のイメージを仮想機で起動した記録と、イメージのハッシュ |
| `rocktest` の実行 | 未確認 | 同じ版で実行した `rocktest` の結果と終了値 |
| Jev の独立検収 | 未確認 | 作った担当と別の検収の記録 |
| Android 端末 | 未確認 | 本人の許可の後に、実機で行った記録。仮想機の結果では埋めない |

## このMacでの再利用と検証記録

導入したコマンドは ~/.local/bin/rockstar-zword-export と ~/.local/bin/rockstar-zword。上の例で Python と exporter の呼出し部分を rockstar-zword-export に、npm run --silent rockstar:zword -- の部分を rockstar-zword に置き換えれば、リポジトリ外から呼べる。比較コマンドは scripts/rockstar-zword.mjs をNode.js 26向けにesbuildでまとめたもの。ソース更新後は再作成が必要。設置後、試験用の単体2版でSpiderの全項目がリポジトリからの実行と一致した。

- 最新main c6df82329b5 と統合後、`node --test --test-concurrency=1 tests/spider-*.test.mjs tests/eve-language.test.mjs tests/workflow.test.mjs` は新規21件を含め117件成功。対象外のファイル参照、ページの欠落・重複、部分解析、証拠の取り違え、停止後の記録、未検査を含む。
- 対象の型検査（tsconfig.jsonを継承し、lib/spider-workflow.ts と lib/eve-language-run.ts から依存を検査）、変更スクリプト・テスト・Spiderのoxlint、`npm run repository:check` と `npm run design:check` が成功。verify:design というスクリプトは未定義。
- `npm run verify` は全工程未完了。OpenSSL 3.6.3 と Python 3.12、localhostを利用できる環境で再実行し、署名の回帰試験とSkyのローカル検査を通過。全体型検査でMacの空き領域が359 MiBに低下したため停止。余裕のある環境で全体を再実行する。
