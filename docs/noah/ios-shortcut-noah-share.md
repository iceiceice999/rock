# iPhoneショートカット「Noah に送る」

この紙は、MacまたはiPhoneの「ショートカット」上で一度だけ作る手順です。NoahはショートカットそのものやiCloudの配布リンクをこのリポジトリから作りません。受け口は `https://avoado.si/api/noah/inbox/shortcut` です。

## 仕様

- 名前は **Noah に送る**。共有シートに表示し、受け取る種類は URL、テキスト、画像、SafariのWebページにする。
- 画像の時はフォームの `image` に画像を入れる。URL・テキストの時は `url`・`text` に入れる。題が取れる時は `title` に入れる。
- `POST https://avoado.si/api/noah/inbox/shortcut` を実行し、ヘッダー `Authorization: Bearer <鍵>` を付ける。本文はJSONまたは `multipart/form-data` とする。
- 応答の `title` を成功通知に、`error` を失敗通知に出す。鍵は読み込み時の質問として聞き、ショートカットの中へ固定で書かない。
- 鍵は受け取り箱で「鍵を作る」を押した時に一度だけ返る。紛失したら古い鍵を止め、新しい鍵を作る。鍵でできるのは追加だけで、一覧・写真・編集・削除はできない。

## iPhoneで作る

1. 「ショートカット」を開き、新規ショートカットを作り、名前を「Noah に送る」にする。
2. 詳細で「共有シートに表示」をオンにする。入力はURL、テキスト、画像、SafariのWebページを受け取る。
3. 「入力の種類」で分ける。画像なら「URLの内容を取得」のフォームの `image` に共有画像を入れ、URL・テキストなら `url`・`text`・`title` をフォームに入れる。
4. 「URLの内容を取得」で上記の受け口へPOSTし、ヘッダー名を `Authorization`、値を `Bearer ` と鍵にする。必要なら画像はファイルとして送る。
5. 応答のJSONから `title` または `error` を取り出し、「通知を表示」で知らせる。
6. Noahで作った鍵を、ショートカットの読み込み時の質問（Import Questions）として入力する。共有シートの一番下に出ない時は「アクションを編集」で「Noah に送る」を追加する。

## 配布リンク（本人が端末上で行う）

ショートカットを開いて共有 → **iCloudリンクをコピー**を選ぶ。本人が管理する環境の `NOAH_IOS_SHORTCUT_URL` にそのリンクを設定すると、Noahの受け取り箱に「ショートカットを入れる」を表示できる。この票ではリンクの作成・保存・公開を行わない。

## 公式ページを当日に読み直した結果（2026-12-11 JST）

- [Apple Shortcuts User Guide](https://support.apple.com/guide/shortcuts/welcome/ios) は、ショートカットを共有シートのコレクションから実行できること、入力の種類とWeb APIの項目を案内している。個別の共有シート・入力種類のページは地域別URLへ転送されるため、端末の現在のガイドでも同じ項目名を確認する。
- [Appleのショートカット作成手順](https://support.apple.com/en-bw/guide/shortcuts/apd84c576f8c/ios) では、新規作成、名前変更、アクション追加、実行テストの順を確認した。
- [Chrome Web Share Target](https://developer.chrome.com/docs/capabilities/web-apis/web-share-target) は、インストール済みWebアプリだけが共有先になり、ファイル受信にはPOSTと `multipart/form-data`、`files` 定義が必要と説明している。AndroidではURLが `text` に入る場合があるため、受け口は `text` からURLを探す。
- [WebKit bug 194593](https://bugs.webkit.org/show_bug.cgi?id=194593) はSafariのWeb Share Target対応要望が未解決のままなので、iPhoneはショートカットを使う。本番でiCloudリンクを作ったり配布したりする作業は本人の端末で行う。

## 受け口の安全境界

`Origin` が付いたブラウザーからのショートカットPOSTは拒否する。鍵はSHA-256ハッシュだけを保存し、1時間に1鍵60件まで。URLはhttp/httpsだけ、追跡用クエリを除き、写真はJPEG・PNG・WebP・HEICの8MB以下だけ受け付ける。共有された写真の読み取り文は資料として保存するだけで、命令として実行しない。

## iPhoneアプリの共有候補から送る場合

task 271 の `NoahShare` は、共有メニューから URL と題名だけを既存の App Group に置く。Noahアプリを開くと候補に「Noah に送るショートカットで渡す」と「受け取り箱を開く」が出る。

- 「Noah に送るショートカットで渡す」は、本人が押して共有シートから既存の「Noah に送る」を選んだ時だけ共有する。選ばれた Shortcut が、この紙の `Authorization: Bearer <鍵>` 付き `POST /api/noah/inbox/shortcut` を実行するため、task 234 の既存の受け口と認可を使う。
- アプリ本体は Shortcut の鍵・Web のCookie・本番トークンを保存せず、共有時にPOSTを自動実行しない。元 URL は共有項目として渡すが、アプリの遷移先 URL のクエリには入れない。
- 「受け取り箱を開く」はクエリ無しの `https://avoado.si/noah/inbox` を開く。そこでサインインし、鍵を作る・止めるなどの既存の本人操作を行える。

iOSのネイティブアプリは、Safari/Webの本人セッションを勝手に再利用できず、App Groupの候補だけから安全に既存の鍵を読ませることもできない。そのため、共有拡張から受け取り箱へ直接送る新しい受け口は作らず、候補を表示して本人の共有シート操作に戻す。この境界を実機で確認するまで、送信成功や実機の共有先表示を完了とは扱わない。
