# Noah 自動入力 for Android

Android 11以降の標準自動入力に対応するアプリやブラウザで、相棒が保存した氏名・メール・電話番号・住所を入力できます。

## 接続と入力

1. Noah 自動入力アプリ内のNoahでガチャから相棒を迎え、登録情報を保存します。登録情報の再利用をオンにします。ログインしていないブラウザに保存した情報は、そのブラウザ専用です。
2. 「相棒と接続」を選び、「Androidの自動入力設定を開く」からNoahを選びます。使用するブラウザで自動入力サービスの設定が必要な場合は、Android側のサービスを使う設定を選びます。
3. 対応する空欄を選び、Noahの候補を押します。表示された入力先と項目を確認し、「入力する」を選ぶと1項目入ります。
4. 端末からの利用を止めるには「相棒との接続を解除」を選びます。Noahで再利用を停止した場合も、入力時の確認で止まります。

ブラウザがHTTPSの入力先をAndroidに提供するフォームが対象です。Androidの自動入力を使うため、端末に入力先と項目が表示されます。保存データは入力の承認後にNoahから取得します。接続の有効期限は7日で、接続鍵はAndroid Keystoreの鍵で暗号化して保存します。

## ビルド

Android SDK 35、Build Tools 35.0.0、JDK 17以降を使います。

```sh
bash toolkits/noah-android-autofill/build.sh /absolute/path/noah-autofill-unsigned.apk
```

実機にインストールするには、アプリ用の開発証明書でAPKへ署名します。ビルドコマンドの末尾に `--fixture` を付けると、別パッケージの未送信のネイティブ試験フォームをビルドできます。

- [Androidの自動入力サービス](https://developer.android.com/identity/autofill/autofill-services)
