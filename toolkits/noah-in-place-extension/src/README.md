# Noah を現在のタブで開く

1. リポジトリのルートで `npm run noah:inplace:build -- /絶対パス/noah-in-place` を実行する。
2. Chrome の `chrome://extensions` でデベロッパーモードをオンにし、「パッケージ化されていない拡張機能を読み込む」から生成先を選ぶ。
3. 通常の Web ページを開き、ツールバーの Noah を押す。サイドパネルで文字を入力するか、押している間だけ話し、「道を探す」を押す。
4. 内容を渡したい場合に限り「この画面を渡す」を押す。題名、クエリと断片を除いたリンク、読める見出しが出る。タブを切り替えると共有を止める。
5. 別の仕事を始める時は、使うタブでツールバーの Noah を押し直す。「頼む」は Noah のページを開く。
6. Google などの検索結果で Noah を押すと、検索の言葉が入力欄に入る。`NOAH_IN_PLACE_ONE_TAP=true` で組み立てた版では、「この Agent を作る」を押すと、言葉ごと Eve に渡り、Noah の側で打つ・貼る事はない。

## Chrome の対応範囲

Chrome 116 以上で、本人の拡張ボタン操作時に `activeTab` を得て `sidePanel.open()` でパネルを開く。Chrome 114・115 では自動でパネルを開き、文字入力から道を探せる。Chromium の自動開閉ではタブへの権限が付与されないため、この版で画面共有の操作は表示しない。[Chrome Side Panel API](https://developer.chrome.com/docs/extensions/reference/api/sidePanel) · [Chromium の操作処理](https://chromium.googlesource.com/chromium/src.git/+/main/chrome/browser/extensions/extension_action_runner.cc)

## 読む範囲と保存

権限は `activeTab`、`scripting`、`sidePanel`、`storage` の 4 つ。画面を渡した時に限り、選んだタブの題名・リンク・見出しを端末内で読み、確認した先頭の見出しを枠で示す。入力内容、本文、画像は読まない。Noah 自身のホストとブラウザー内のページでは画面を渡せない。保存するのは直近の処理時刻、道具名、渡した種類と件数。話した文や画面の内容は保存しない。「この Agent を作る」を押した時だけ、その言葉を `chrome.storage.session`（ブラウザーを閉じると消える）に置く。Noah の画面が札の番号で 1 回読むと消え、5 分（候補）を過ぎると渡さない。URL には札の番号だけを載せる。`externally_connectable` は `https://avoado.si/*` だけで、ほかのサイトの求めには答えない。Noah の側は、設定 `NOAH_IN_PLACE_EXTENSION_ID` の拡張にだけ聞き、`EVE_MAKE_ONE_TAP` が閉じている間は聞かない。`NOAH_IN_PLACE_ONE_TAP` を付けずに組み立てた版（既定）は、前と同じ「作る」で Eve のページを開くだけで、札を作らない。`true` の版は、Noah の側の設定を開けた後にだけ使う。拡張を Chrome のストアへ出すのは、本人の許可が要る。音声は端末内で処理できる場合だけ使う。[Chrome activeTab](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab)

## 試験

`NOAH_PLAYWRIGHT_PACKAGE` に Playwright の絶対パス、必要なら `NOAH_CHROME_PATH` に Chrome の絶対パス、`NOAH_TEST_OUTPUT` に Git 外の出力フォルダを指定し、`npm run noah:inplace:test` を実行する。DevTools の拡張機能テスト用 API がある Chrome と、試験ごとに作成する隔離プロファイルを使う。[DevTools Extensions](https://chromedevtools.github.io/devtools-protocol/tot/Extensions/)
