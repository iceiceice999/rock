# Eve メモ　iPhoneで声をかけて録音

首元のDJIマイクから日本語の合図を聞き取る、iOS 17以降の単独アプリです。標準のAVAudioSessionとAppleの端末内音声認識を使います。サーバー、APIキー、DJIのアカウントは使いません。

## iPhoneに入れる

1. 配布したフォルダ内の `EveVoice.xcodeproj` をXcodeで開きます。Gitから取得した場合はこのディレクトリで `xcodegen generate` を実行してから開きます。
2. 左側のEveVoiceプロジェクトで、TARGETSのEveVoiceから「Signing & Capabilities」を開き、自分のTeamを選びます。識別子の重複時はBundle Identifierを自分用の値に変更します。
3. iPhoneをMacに接続して信頼します。要求されたらiPhoneの開発者モードを有効にします。Xcodeの実行先にそのiPhoneを選び、⌘Rで起動します。対応するiOS SDKを持つXcodeが必要です。

## 首元で使う

1. 送信機と対応する受信機をペアリングし、受信機をiPhoneへ接続します。DJIの機種に合ったUSB-CまたはLightningアダプタを使います。Bluetooth直結はiOSの入力候補として表示される機種でのみ試せます。[DJIの機種比較](https://www.dji.com/products/comparison-mic)
2. 「マイクを選んで待機」を押し、マイクと音声認識を許可します。「外部マイク」から受信機を選びます。製品名の代わりにUSB Audioなどの名称が表示される場合があります。マイク名と音量表示を確認します。内蔵マイクを使う場合も選択が必要です。
3. 「イブ、メモ開始」と言います。録音中の表示か振動を確認してから本文を話します。「イブ、メモ終了」で保存し、次の開始を待ちます。「イブ、録音開始」「イブ、録音終了」も使えます。音声には終了の言葉が入る場合があります。振動は端末の設定に依存します。
4. 「待機を終了」でマイクを解放します。録音中は「保存してマイクをオフ」も使えます。日付を押すと再生、文字起こしの表示、共有ができます。音声はモノラルAACのm4a、文字は認識できた場合にUTF-8のtxtで保存します。

## 動作と制限

- 合図を待つ間はマイクを使います。待機中の会話はファイルに書きません。ロック中の継続用にバックグラウンド音声を有効にしています。機種、iOS、認識モデルによって挙動が変わるので、初回は画面を見ながら短い録音を試してください。マイク使用中は電池を消費します。
- [日本語を端末内で認識](https://developer.apple.com/documentation/speech/sfspeechrecognitionrequest/requiresondevicerecognition)できない場合は待機を開始しません。音声認識は誤作動や聞き逃しがあり得ます。手動ボタンも使えます。文字起こしは途中の修正や認識更新で抜けることがあります。
- iOSで選んだ入力が別の入力に変わった場合や、通話などで中断した場合は録音中の分を閉じ、待機を終了します。受信機を挿したまま送信機だけがオフになる状態をアプリから区別できない場合があります。送信機のリンク表示も確認してください。
- 録音はアプリ内に保管し、バックアップの対象から外します。アプリ削除で消えるため、必要な音声は共有メニューで書き出してください。MacやCodexへの自動送信はありません。会話は相手の了解を得て録音してください。

## 開発時の確認

Xcode 16.4、XcodeGen 2.46.0、iOS 18.5のiPhone 16eシミュレータを基準とします。

```sh
xcodegen generate
xcodebuild -project EveVoice.xcodeproj -scheme EveVoice -destination 'platform=iOS Simulator,name=iPhone 16e' -parallel-testing-enabled NO test
xcodebuild -project EveVoice.xcodeproj -scheme EveVoice -configuration Release -destination 'generic/platform=iOS' CODE_SIGNING_ALLOWED=NO build
```

実機では、iPhoneを離してDJIのミュート前後を再生し、音の変化を確かめます。続けて2件の録音、1分を超える録音、画面ロック、受信機の抜去、通話割り込み、機内モード、再起動後の再生と共有を確認します。シミュレータでの音声ファイルの読み書きと、実機での合図認識は別の試験です。
