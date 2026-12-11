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

共有メニューからはURLと題名だけを受けます。画像・動画・ファイル・ページ本文は受けず、受け取ったページはApp Groupに置き、Noahアプリを開いた時に確認します。共有拡張からアプリを直接開けない時は、拡張内の案内を閉じてNoahを本人が開きます。

共有から受けたページには「Noah に送るショートカットで渡す」と「受け取り箱を開く」を表示します。前者は本人が共有シートで既存の「Noah に送る」を選んだ時だけ動き、Shortcutが `https://avoado.si/api/noah/inbox/shortcut` へ鍵つきで送ります。アプリ本体はWebのCookie・Shortcutの鍵を保存せず、POSTも自動実行せず、URLをクエリに載せません。後者はクエリ無しの `/noah/inbox` を開きます。iOSのネイティブアプリからWebの本人セッションを安全に再利用できないため、共有拡張→App Group→本人の共有シート操作→task 234の既存受け口、という明示的な境界にしています。

Safariでは入力先を表示し、フォームの対応する空欄に入力します。複数のフォームがある場合は入力対象の欄を選んでから開きます。他のアプリでは本人が選んだ一項目をiOSが現在の欄に挿入します。内容を確認して送信してください。

連携は7日間有効です。端末の連携解除や、Noahでの再利用停止で入力を止められます。再利用の停止後に再開した場合は、iPhoneでつなぎ直します。

- [Safari Web Extensions](https://developer.apple.com/documentation/safariservices/safari-web-extensions)
- [iOS自動入力のテキスト選択](https://developer.apple.com/documentation/authenticationservices/ascredentialproviderviewcontroller/prepareinterfaceforuserchoosingtexttoinsert())
