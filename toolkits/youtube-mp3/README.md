# MP3 ボタン for YouTube

Mac版Chromeの通常の動画ページで、共有ボタンの近くに「MP3」が表示されます。保存が許可されている音声にお使いください。[YouTubeの利用規約](https://www.youtube.com/static?template=terms&hl=ja&gl=JP)も確認してください。

## 最初の設定

1. Macで `install.command` を一度実行します。補助プログラムの登録済みなら、この手順は不要です。
2. Chrome 140以降で `chrome://extensions/` を開き、右上の「デベロッパー モード」をオンにします。
3. 「パッケージ化されていない拡張機能を読み込む」で、この中の **extension** フォルダを選びます。このフォルダは移動せずに残してください。
4. 開いていたYouTubeの動画ページを再読み込みします。対象は `www.youtube.com/watch?v=…` です。Shortsや埋め込みプレーヤーには表示されません。

別のMacでセットアップする場合は、Python 3.10以降、libmp3lame対応のFFmpeg、Node.js 22以降またはDeno 2以降が必要です。Homebrewがある場合は不足しているものだけをインストールしてください。例として `brew install python@3.14 ffmpeg node` でそろいます。セットアップ時に専用のPython環境へyt-dlpと依存パッケージを取得します。

## 保存方法

動画下の「MP3」を押し、128 kbpsか320 kbpsを選びます。既定は128 kbpsで、1分あたり約1 MBです。320 kbpsにしても元の音声以上の音質にはなりません。

- **動画全体を保存** は、選んだ1本を先頭から取得して変換します。ログイン確認などで取得できないときは、その旨を表示します。
- **最初から録音** は、直接取得に失敗したときに表示されます。ブラウザで再生できる動画を先頭に戻して録音します。
- **ここから録音** は、動画を再生しながら押します。最後まで再生すると自動で保存します。「録音を終了して保存」で途中までの音声を残せます。

録音には実際の再生時間がかかります。標準速度で再生し、保存が終わるまでページを開いたままにしてください。マイクや他のタブの音は使いません。広告中や保護された動画は録音できません。途中で広告に切り替わると録音が中断する場合があります。入力の上限は512 MBです。

「ダウンロード」フォルダに `動画タイトル.mp3` ができます。同じ名前があるときは番号が付きます。macOSがダウンロードフォルダへのアクセスを求める場合があります。

## 接続と削除

拡張はYouTube内でのページ移動に対応するため `https://www.youtube.com/*` だけで動きます。操作した動画のIDと題名、音質、保存方法、録音時の音声を[ChromeのNative Messaging](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging)経由でこのMacに渡します。動画全体の取得には[yt-dlp](https://github.com/yt-dlp/yt-dlp)を使います。Cookieを読み取ったり、音声を変換サイトへ送ったりしません。Webサーバーは常駐しません。

削除するにはChromeの拡張機能一覧からこの拡張を削除し、Finderの「移動」→「フォルダへ移動」で次の2項目だけをゴミ箱に移します。

- `~/Library/Application Support/Google/Chrome/NativeMessagingHosts/si.avoado.youtube_mp3.json`
- `~/Library/Application Support/Avokado MP3`

## 開発用の確認

このフォルダで `python3 -B -m unittest discover -s tests -v` を実行します。Chromeの通し試験にはPlaywrightと同梱のChromiumを用意し、`node tests/browser.cjs` を実行します。テスト用のChromeプロファイルと自作の440 Hzの音源を使い、Webへの接続をローカルで置き換えます。
