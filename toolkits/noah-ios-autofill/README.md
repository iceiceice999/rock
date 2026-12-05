# Noah 自動入力 for iPhone

iOS 18以降のSafariと、iOSの自動入力に対応するアプリで、ガチャの相棒が保存した氏名・住所・メール・電話番号を使えます。

## ビルド

リポジトリのルートで依存関係を用意します。Xcode 16.4でビルドを確認しています。

```sh
node toolkits/noah-ios-autofill/build-web.mjs
xcodegen generate --spec toolkits/noah-ios-autofill/project.yml
open toolkits/noah-ios-autofill/NoahAutoFill.xcodeproj
```

署名してインストールする場合は、アプリ本体と2つの拡張で同じApple Developer Teamを選びます。Apple Developer側には、各ターゲットのbundle IDと共有のApp Groupを登録します。本体とNoahTextAutoFillにはAutoFill Credential Provider capabilityが必要です。チーム設定と署名はXcodeで行います。

## iPhoneで使う

1. 設定の「アプリ → Safari → 機能拡張」でNoahをオンにします。Safariで [相棒の画面](https://avoado.si/aries?from=companion) を開き、ガチャで迎えた相棒に使いたい項目を保存します。
2. Safariのページメニューから「Noah 自動入力」を開き、中央のロゴを押してつなぎます。もう一度押すと、このiPhoneの連携を解除します。
3. Safariで別のHTTPSサイトの登録欄を開き、ページメニューの「Noahで入れる」を選びます。
4. 他のアプリで使うときは、「一般 → 自動入力とパスワード」でNoahを有効にします。対応する入力欄で「自動入力」を開き、Noahから入力する項目を選びます。

Safariでは入力先を表示し、フォームの対応する空欄に入力します。複数のフォームがある場合は入力対象の欄を選んでから開きます。他のアプリでは本人が選んだ一項目をiOSが現在の欄に挿入します。内容を確認して送信してください。

連携は7日間有効です。端末の連携解除や、Noahでの再利用停止で入力を止められます。再利用の停止後に再開した場合は、iPhoneでつなぎ直します。

- [Safari Web Extensions](https://developer.apple.com/documentation/safariservices/safari-web-extensions)
- [iOS自動入力のテキスト選択](https://developer.apple.com/documentation/authenticationservices/ascredentialproviderviewcontroller/prepareinterfaceforuserchoosingtexttoinsert())
