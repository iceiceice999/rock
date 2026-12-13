# Noah 軽量版（ESP32-S3・USB 測定試作）

1件の内蔵温度 ADC 測定を登録する。USBのフレーム更新が1.5秒止まると約1秒ごとに計8回測る。接続中は測定を待つ。USBのサスペンドでも同じ条件になる。値はチップ内の未校正の生コード。室温や摂氏には換算しない。

[実機の障害記録と再試験手順](troubleshooting.md)を参照。実機の再起動後に待機と測定結果の復元を確認。電池運転と元のNoahへの同期は未確認。画面の見方は下のCardputer ADVの節を参照。

## 準備

- 8 MB flash の ESP32-S3、内蔵 USB Serial/JTAG、USBを外しても動く電源が必要。対象の型番、flash容量と既存のパーティションを確認し、元のflash全体をデバイスごとに退避・照合してから書き込む。元のアプリは置き換わる。
- PlatformIO Core 6.2 と Python 3 + pyserial を使用。このディレクトリで `pio run` を実行する。今回の基板は既存のブートローダーとOTA情報を保持するため一括uploadを使わない。本人が許可した同一基板で旧表・空き領域を照合した初回のみ、esptool 4系の write_flash で `.pio/build/esp32s3/` の partitions.bin を 0x8000、firmware.bin を 0x10000 に書く。以後は同じ表ならアプリだけを更新する。
- Mac側で `python3 test.py` を実行すると、C++コンパイラ・Node.js 22.18以降・仮想端末で、接続待機、停止、失敗、再接続、Mac側のプロセス再開、WorkJobへの1回の記録を試す。HTTPの保存先は実際のWorkJob関数を使うメモリ上の試験用サーバー。

## 使い方

1. MacでローカルのNoahを起動。サインイン済みの開発用セッションのCookieヘッダーを環境変数 `NOAH_LOCAL_COOKIE` に設定する。値をファイルやログに残さない。
2. `python3 noah.py /dev/cu.usbmodemXXXX ~/noah-01.json --api-port 8787`。ポート番号はローカル環境に合わせる。新しいファイル名で1件作り、表示されたNoahのURLで確認する。`--api-port` を省くとMacのファイルだけで試せる。
3. 取り外し案内が出たら電源をONに保ってUSBを外す。15秒以上置いて同じポートへ戻す。ポート名が変わった場合はCtrl+Cで監視を終了し、新しいポート名・同じファイル・同じAPI設定で再実行する。
4. 結果はファイルの result.samples と、Noahの同じ仕事の計画欄で確認する。receivedAtはMacでの受取時刻。端末の最終結果はMacで保存と照合が終わるまで保持する。再試行は同じファイルを使う。次の仕事には新しいファイル名を使う。
5. 測定を止めるときは接続中に監視を終了し、同じコマンドに `--stop` を付ける。オフライン中の端末には停止は届かない。Noahの計画取消は別操作。取消・競合後は通常の書き戻しを拒否する。`--stop` で完了済みの結果をローカル回収して端末枠を解放できる。

状態は専用領域（noah、0x41c000、8 KiB、交互に書く2区画）の1件に保存する。測定結果の記録は既存の計画更新を使用し、仕事を自動で検収・完了させない。USB接続先は本人管理のMacを前提とする。端末の本人認証や汎用Agent実行は含まない。

## Cardputer ADV で Eve に声で依頼する

実機では通常版のアプリだけを更新する。同じ表を使い、Noahの交互保存領域を保持する。画面にはNoahの状態、測定件数、動くオレンジ色の帯を表示する。Mac ON は専用の接続プログラムから直近3.5秒以内に信号が来たことを表す。音声認識と生成はUSB接続先のMacで行う。

1. MacにPython 3.12と下記の依存、Node.js 22.18以降、whisper-cli、Ollamaと qwen2.5:1.5b、qwen3:4b を用意。多言語版 ggml-base.bin を ~/Documents/Eve-Cardputer/ に置く。試験時のSHA-256は 60ed5bc3dd14eea856493d334349b405782ddcaf0028d4b5df4088345fba2efe。
2. noah.py と同時にポートを開かない。python3 -m serial.tools.list_ports -v で対象基板のSERを確認し、このディレクトリで `python3 eve.py --serial '対象のSER'` を起動。Ctrl+Cで停止。USBを差し直すと同じSERを探す。
3. Mac ON でEnterを5秒押し続ける。録音中の表示で離し、短く日本語で話す。もう一度Enterで終了、最長約10秒。Delで取り消す。音声は一時ファイルで処理し、文字起こし後に削除する。
4. 画面の認識結果（48文字まで）を読み、Enterで生成またはDelで破棄。確認せず60秒経つと破棄する。生成中は待つ。保存先は ~/Documents/Eve-Cardputer/。画像はPNG、コードはHTML、翻訳と回答はTXT。生成物は自動実行しない。開く前に内容を確認する。
5. 同じ接続中にコード変更を依頼すると直前のHTMLを参照し、新しいファイルに保存する。再接続後は新規作成。コードは単一HTMLに対応。任意のリポジトリ編集、クラウド同期は含まない。

試験は `python3 test.py`（5秒境界、長押しの連発防止、タイマー周回、Noahの保存・再接続）と `python3 tests/voice.py`（模擬USB、確認と取消）。長押しや実際のマイク音質、表示の向きは本体で別途確認する。


## Macでの選択と画像表示

Apple Silicon Macの専用仮想環境で実行する。最初に `python -m pip install -r requirements-cardputer.txt` と `python install_image.py` を実行する。後者は [Stable Diffusion 1.5](https://huggingface.co/stable-diffusion-v1-5/stable-diffusion-v1-5) と [CLIP ViT-B/32](https://huggingface.co/openai/clip-vit-base-patch32) の固定版を合計約3.2 GiB取得し、重みのSHA-256を確認する。実行時の画像生成はローカルのみ。MacでOllamaを起動し、同じ環境で上記の eve.py を実行する。

- route.mjs で日本語の語句と直前のコードの有無を判定。翻訳や説明、アプリ作成の明示を画像の語句より優先する。対応する依頼は毎回Ollamaの一覧とEveのカタログでダイジェストを照合し、物理メモリの4分の1までのモデルを候補にする。無制限に任意のツールを実行しない。
- 画像用の英訳・翻訳は小さいモデル優先。HTMLは先のカウンター変更試験を踏まえ小さいモデル優先。一般回答は推論向け優先。出力の形式不備や接続失敗時は候補を順に試す。全依頼で最適なモデルを実測したわけではない。検索・動画・音楽などの専用ツールは未接続。
- 画像は認識結果を確認してEnterで実行する。「夕焼けの海の画像を生成して」のように被写体を伝える。512×320のPNGを検査し、240×135に中央トリミングして送る。転送は80バイトずつ受領を照合する。64,800バイトとCRC32の一致後に画面へ描き、描画完了応答を受けた時だけMacでSHOWNを記録する。EnterまたはDelで戻る。元画像はMacに残る。
- 試験は `node --experimental-strip-types tests/route.mjs`、`python tests/voice.py`、`python test.py`、`pio run`。実機では本体マイクの受信、EVE BUILD、選択結果、PNG、SHOWNと目視を別々に確認する。

### 画像の検査

旧版から更新したMacでも、専用環境で `python install_image.py` を再実行してCLIPを用意する。短い海の指示は画像用の具体的な描写に変換する。CLIPは表示範囲で被写体と縞・空白・ノイズの類似度を比べる。被写体が優位にならなければ乱数を変え、最大3回で打ち切る。内容や画質の完全な保証はできない。PNGに乱数、試行回数、スコア差を記録する。音声や依頼文はPNGに記録しない。

`python tests/image_check.py` で指示変換と空白の検査を実行する。旧版で崩れた画像と正常な海の画像がある場合は、同じコマンドの末尾に2つのPNGパスをこの順で渡す。
