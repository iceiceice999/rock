# Noah 軽量版（ESP32-S3・USB 測定試作）

1件の内蔵温度 ADC 測定を登録する。USBのフレーム更新が1.5秒止まると約1秒ごとに計8回測る。接続中は測定を待つ。USBのサスペンドでも同じ条件になる。値はチップ内の未校正の生コード。室温や摂氏には換算しない。

[実機の障害記録と再試験手順](troubleshooting.md)を参照。実機の再起動後に待機と測定結果の復元を確認。電池運転と元のNoahへの同期は未確認。画面の見方は下のCardputer ADVの節を参照。

## Cardputer ADV のローカル集中タイマー

ホームで T を押すと25分集中・5分休憩を交互に繰り返す。T で一時停止と再開、Del で終了。電源がある間、USB・Wi-Fi・Macを必要としない。途中の時刻はRAMだけに持つ。電源断・再起動で終了する。タイマー中は新規クラウド結果の自動取得を休止する。すでに開始した取得とUSB経由の操作は継続できる。センサーの保存済み仕事とは別。音声認識と任意のコード生成には従来通りMacが必要。

区切りでホーム画面が切り替わり短く鳴る。録音中や承認中は通知音を鳴らさない。ホームでの USB コマンド `EVE LOCALTEST` は待機中のみ5秒1回試行する。`LOCAL DONE` に続く値は集中完了回数・音の受付・振動出力の受付で、物理的に鳴ったことや振動を検出するものではない。

### オプションの振動通知

本体に内蔵振動モーターはない。[Unit Vibrator U059](https://docs.m5stack.com/en/unit/Unit_Vibrator) 専用。 [Cardputer ADV](https://docs.m5stack.com/en/core/Cardputer-Adv) のGrove黄線 G2 がDINになる。5Vで50%駆動時の公称消費電流は約424mA。起動時を含む給電能力は未確認。給電仕様の照合までは接続しない。別のGrove機器がある場合には有効化しない。

起動時は無効。ホームで V を2秒長押しすると切替。有効時に試験パルスを1回、以後はタイマーの区切りと登録確認の表示時に各1回だけ出力する。RMTで10kHz、50%、180ms。もう一度 V を2秒長押しすると無効。モーター有無の自動検出はない。実振動は未検証。

ホスト試験は `clang++ -std=c++17 tests/local_focus.cpp -o /tmp/mii-focus-test && /tmp/mii-focus-test`。ビルドは `pio run`。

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

## Noahの入力確認と日本語の読み上げ

Macで動く eve.py がUSBを共有する。端末は登録先のホスト名と項目だけを表示して短く鳴る。Enterを短く押して離すと、その欄への今回の入力のみ許可。Bで却下。押しっぱなしで画面が変わった場合と、1.5秒以上の長押しでは許可しない。45秒、接続切れ、識別子の不一致では許可しない。進行中の録音・画像生成と同時には確認を始めない。サイトへの送信・書類添付・契約・本人確認の代行は含まない。

1. リポジトリのルートから `node toolkits/noah-autofill-extension/build.mjs "$HOME/Documents/Eve-Cardputer/Noah-Registration"` を実行。出力先には既存の個人ファイルを置かない。
2. このディレクトリからEveの専用仮想環境で `python install_approval.py "$HOME/Documents/Eve-Cardputer/Noah-Registration"`。Chromeのユーザー用Native Messagingホストを登録する。フォルダを移動すると拡張IDが変わる。
3. Chromeの拡張機能画面でデベロッパーモードをオンにし、「パッケージ化されていない拡張機能を読み込む」で上記フォルダを選ぶ。既存の同種の自動入力との二重動作に注意。拡張の登録Agentに同意し、設定で「端末確認」をオン、Macとの接続を許可し、「ほかに確認する項目」で追加項目を選ぶ。設定後は対象ページを再読み込み。重要情報はChromeのセッション内だけに保持する。
4. 既存の登録Agentとページ自動入力がオンのとき、外部HTTPSフォームで対応する入力欄を検出する。銀行・旅券・本人確認に該当する登録欄と選択項目は端末で確認。サイトは入力された値を送信前でも読める。値のない項目、未知の欄、パスワードや認証番号、書類アップロードは自動で処理しない。Noah自身の画面とクラウドAgentの直接実行は対象外。対応外のホスト・切断時は入力せず、ページを再読み込みして再試行する。
5. eve.py の待機中に `python demo_approval.py` で架空の2件を確認できる。実データの送信は行わない。

音声用に ~/Documents/Eve-Cardputer/.voice にPython 3.12の仮想環境を作り、misaki[ja]==0.9.4、unidic-lite==1.0.8、onnxruntime、numpy、scipyを入れ、`python install_voice.py` でKokoroの日本語音声を準備する。標準は試聴版③の男性声。日本語の抑揚を保ち、声質はKumo 45%とFenrir 55%を混合し、2.45 kHz付近を2.8 dB強める。旧版からの更新時も同じインストールコマンドで両方の声を取得する。画像は描画応答後、コードは保存後、回答・翻訳は冒頭を読み上げる。Delで再生を止める。音声合成に失敗したときはMac標準音声を使う。登録確認では値を音声処理へ渡さない。回答の機微情報の検出は語句による簡易判定のため、周囲に人がいる場所で秘密の依頼をしない。

確認履歴はMacに自動で蓄積する。`python history.py` で直近80行を表示できる。期限切れとBの却下は別々に記録する。[設計と判定方法](../../../../../docs/mii/design/30-cardputer.md)を参照。

ビープ音の後にEnterを短く押して離し、次の確認音で英字Bを押す。デモは時間切れや想定外の判断で止まる。履歴のKEY_ENTERとKEY_Bはデモでの押下検出。最終判断はALLOWまたはDENYと、同じIDのHOST_ALLOWまたはHOST_BLOCKで確認する。

## 起動後に公開試験の成果を受け取る

USBを使うEveを止める。Cardputer ADV上のアプリで、センサー仕事用の専用領域とは別に0x41e000 から8 KiBの mii_cloud を使う。設定は暗号化されないため試験用の2.4 GHz回線を推奨する。Wi-Fi名は設定中のターミナルにだけ表示する。認証情報をGitや診断ログに残さない。

1. このディレクトリで `python inbox.py --serial <USBシリアル> wifi` を実行し、手元の端末でSSIDを入力し、パスワードは非表示で入力。MII CONFIGUREDを確認。候補から選ぶ場合は wifi を choose に変更する。USBで明示的に検索した時だけ本体から周囲のWi-Fi名を取得し、一時画面で選択する。保存後は state で受信結果を確認する。
2. `gh workflow run mii-offline.yml --ref main` で公開サンプル1件を開始し、返された実行番号を `python inbox.py --serial <USBシリアル> run <実行番号>` で設定する。MII STATE 1 と番号を確認。実行番号が出なければActionsで確認し、重複起動しない。
3. USBを抜き本体をOFFにする。実行終了後に本体をONにし、在庫と仕事UUID先頭8桁を照合。`state` で同じ番号と応答を確認できる。Wi-Fi再設定も同じ番号を維持する。`clear` でWi-Fiと試験結果の設定を削除する。過去の結果はGitHubの保持期間を過ぎると再取得できない。
4. 認可済みの非公開環境のみ、ルートで `node scripts/mii-offline-trial.mjs --share-public-sample <UUIDv4>` がMII_ESIM_TOKENを使って固定の公開CSVを本番に1件送る。計算枠を使う。秘密はコマンド行や端末へ入れない。出力は作業場所のmii-result.json。非公開モードでは公開受領票を自動作成しない。

旧版から移す場合はパーティション表の更新を伴う。実機ID・退避・既存7項目と新規範囲の全バイトが未使用であることを確認した基板に限る。既に設定がある場合は mii_cloud を再初期化しない。2区画を交互に使い、書き込み後にマッピング経由で照合する。古い設定を残したくない場合は再設定の前に clear を使う。

Wi-Fiがない場合はMacでGitHub CLIに接続した後、`python receive_usb.py --serial <USBシリアル> <実行番号>` で公開試験の受領票と本体の実行番号を照合し、画像をUSB転送できる。これはMacによる中継であり、Wi-Fi単独受信の検証には含めない。表示中はDelで待機画面に戻る。

設定保存後は本体の受信状態を確認する。NO_AP は設定したWi-Fiを検出できない状態。2.4 GHzのアクセスポイントを有効にして名前を確認し、再起動か次の再試行を待つ。[その他のエラーと実機記録](troubleshooting.md)も参照。

## 声で海辺の集中タイマーを作る

MacでEveを起動し、マイコンで「青い海の集中タイマーを作って」と録音して、認識文をEnterで確定する。MacのChromeで初版が開き、本体に仕事IDの先頭8桁・版・設定時間の静止画が出る。Enterで戻り、次の依頼を同じ手順で確定する。「ダークモードを追加して残り時間を円形で表示して」「15分に変更して」に対応。初期値は25分、時間指定は数字で1〜180分。作成し直すと新しいIDになる。

Macのローカル専用。Noahのworkspaceで条件と生成ファイルを照合し、~/Documents/Eve-Cardputer/Noah-Focus/ の仕事ID・版ごとに認識文を含むjob.json、index.html、preview.pngを保存する。再接続後の編集は最後のタイマーが対象。以前のHTMLのハッシュが一致しない場合は中断する。自動で開くのは同梱テンプレートから生成したタイマーだけ。一般のモデル生成HTML、Noah本番や登録Agentの実行、タイマーの本体内実行は対象外。

検証は node --experimental-strip-types tests/focus.mjs と python tests/voice.py。初版と第2版の開始・停止・再開・終了・リセットを390pxと1280pxのChromiumで確認。音声の実機確認は本体で両版のIDと表示を照合する。
