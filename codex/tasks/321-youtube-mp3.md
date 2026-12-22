# 321 ChromeでYouTubeの動画下にMP3ボタンを表示

2026-12-22 本人依頼。Mac側の補助プログラムを登録し、Chromeへの追加は本人が行う。[導入と削除の手順](../../toolkits/youtube-mp3/README.md)を参照。

## 実装と確認

- 実装 `5443b79bf17`。通常の動画ページの共有ボタン横で、128 kbps または 320 kbps と保存方法を選ぶ。Mac上で変換し、同名のファイルは残す。対象は保存許可のある音声。ストア配布や販売は行っていない。
- `toolkits/youtube-mp3/` で `python3 -B -m unittest discover -s tests -v` が5件成功。動画ID・音質・呼び出し元を制限し、不正な入力と中断時には成果を残さない。
- `node tests/browser.cjs` をPlaywright 1.65.0とChrome for Testingで実行。390pxと1280px、明暗、再描画、動画ページ間の移動を確認。自作の440 Hz動画から128 kbpsの手動終了と、取得できない場合の320 kbpsの先頭からの録音・自動終了を確認。手動終了は操作タイミングで長さが変わる。先頭からの録音は6秒の素材に対して6.06秒。いずれもffprobeでMP3音声1本を確認した。
- Macで登録した補助プログラムを一時保存先で起動し、2秒の自作音声を320 kbpsに変換。同じ環境のyt-dlpとFFmpegでメタデータをテスト用に置き換え、ローカル配信の3秒の音声を全体取得して128 kbpsに変換した。
- 実際のYouTubeの公開テスト動画でボタンとメニューの位置を390pxと1280pxで確認。ログイン確認が出たため、YouTubeからの直接取得・再生録音の成功は未確認。Cookieは渡していない。本人のChromeへの読み込みも未実施。
- `npm run map:check`、`npm run sky:check`、`npm run design:check` 成功。`verify:design` は未定義のため、既存の `design:check` を実行した。
- 全体の `npm run verify` はOpenSSL 3を使い、型検査・lintを通過。8,355件のうち成功8,347、スキップ6、依存関係の参照先で失敗2。作業ツリー内にlockfileと一致する依存パッケージをそろえ、`node --test tests/dependency-security.test.mjs tests/undici-dependency-security.test.mjs` で両件を含む13件成功。全体の連続成功は未確認。
