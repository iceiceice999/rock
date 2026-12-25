# Nöah for iPhone

iOS 18以降のSafariと、iOSの自動入力に対応するアプリで、ガチャの相棒が保存した氏名・住所・メール・電話番号を使えます。

## ビルド

リポジトリのルートで依存関係を用意します。Xcode 16.4でビルドを確認しています。

```sh
node toolkits/noah-ios-autofill/build-web.mjs
xcodegen generate --spec toolkits/noah-ios-autofill/project.yml
open toolkits/noah-ios-autofill/NoahAutoFill.xcodeproj
```

署名してインストールする場合は、アプリ本体と4つの拡張（Safari・Text AutoFill・Control・共有）で同じApple Developer Teamを選びます。Apple Developer側には、各ターゲットのbundle IDと共有のApp Groupを登録します。本体とNoahTextAutoFillにはAutoFill Credential Provider capabilityが必要です。チーム設定と署名はXcodeで行います。

Control・Live Activity・共有メニューを含む時は、`build-web.mjs` がSafari用ファイルと、端末内の `evePainPlan` を呼ぶ `.generated/LocalPainPlan.js` を作ってから `xcodegen generate` を実行します。署名なしのmacOS環境では、XcodeGen生成とSimulator向けビルドまでを確認し、マイク・Control・共有メニューの実機動作は本人の端末で確かめます。

## iPhoneで使う

1. 設定の「アプリ → Safari → 機能拡張」でNöahをオンにします。Safariで [相棒の画面](https://avoado.si/aries?from=companion) を開き、ガチャで迎えた相棒に使いたい項目を保存します。
2. Safariのページメニューから「Nöah」を開き、中央のロゴを押してつなぎます。もう一度押すと、このiPhoneの連携を解除します。
3. Safariで別のHTTPSサイトの登録欄を開き、ページメニューの「Noahで入れる」を選びます。
4. 他のアプリで使うときは、「一般 → 自動入力とパスワード」でNöahを有効にします。対応する入力欄で「自動入力」を開き、Noahから入力する項目を選びます。

Controlセンター・ロック画面・アクションボタンのControlは、押下・離上をアプリへ別々に渡せないため、Noahのアプリを開く入口だけです。アプリ内の「押している間だけ話す」を押している間だけマイクを使い、離す・画面を離れる・音声割込みで停止します。文字起こしは端末内対応の時だけ行い、録音と文字は保存しません。Live Activityは録音中に表示し、終了時に閉じます。

マイク・音声認識の許可がない時や端末内認識に対応しない時は、同じ「押して話す」節の文字入力欄で困りごとを入力し、「文字で整理する」を本人が押します。これは `evePainPlan` を端末内で呼ぶ経路で、通信・保存・LLMを使いません。許可待ちが離上後に返ってきても、古い押下が次の押下の状態を壊さないようにしています。

共有メニューからは、URL・題名・文と、本人が選んだ画像1枚（JPEG・PNG・WebP・HEIC、8MB以下）を受けます。動画・ファイル・ページ本文は受けません。受けた物はApp Groupに1件ずつ置きます。

受け取り箱へ直接入れるには、[受け取り箱](https://avoado.si/noah/inbox)で「鍵を作る」を押し、その鍵を本人がアプリの「共有から受け取り箱へ」に入れます。この鍵でできるのは、受け取り箱に入れる事だけです。鍵を入れた後は、共有メニューでNöahを選ぶと、拡張が `/api/noah/inbox/shortcut` へ送ります。

- 送る前に端末へ残し、入った事を確かめてから端末の物を消します。
- 電波が無い時は端末に残し、アプリを開いた時に同じ番号（`Idempotency-Key`）で送り直します。サーバでは1件になります。
- 受け取り箱が断った物（大きすぎる画像など）は、理由を出し、自動では送り直しません。
- 鍵を替えた時・消した時は、残っている物を自動では送りません。本人が「受け取り箱に入れる」を押した時だけ送ります。送っている途中で鍵を替えても同じです。待っている物には、どの鍵で送る物かを見分ける指紋（SHA-256の先頭。鍵には戻せない）だけを付け、今の鍵と違う物は自動では送りません。

鍵を入れない間は、今までどおり端末に残すだけで、通信しません。リンクは「Noah に送るショートカットで渡す」から送れます。アプリはWebのCookieを使わず、URLをクエリに載せません。

共有の決まりだけは、macOSで次の試験を流せます。

```sh
cd toolkits/noah-ios-autofill
swiftc Native/ShareShared/*.swift tests/share-item/main.swift -o "$TMPDIR/noah-share-item" && "$TMPDIR/noah-share-item"
```

画像・文・直接送る処理は2026-12-25に書いた物で、XcodeのビルドとiPhoneの実機では、まだ確かめていません。

Safariでは入力先を表示し、フォームの対応する空欄に入力します。複数のフォームがある場合は入力対象の欄を選んでから開きます。他のアプリでは本人が選んだ一項目をiOSが現在の欄に挿入します。内容を確認して送信してください。

連携は7日間有効です。端末の連携解除や、Noahでの再利用停止で入力を止められます。再利用の停止後に再開した場合は、iPhoneでつなぎ直します。

- [Safari Web Extensions](https://developer.apple.com/documentation/safariservices/safari-web-extensions)
- [iOS自動入力のテキスト選択](https://developer.apple.com/documentation/authenticationservices/ascredentialproviderviewcontroller/prepareinterfaceforuserchoosingtexttoinsert())
