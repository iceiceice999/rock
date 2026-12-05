# 174 — Mac の参加アプリ（メニューバーのスイッチ・電源につないでいる間は、蓋を閉じても眠らない）

進め方は [Codex への指示書](../../docs/noah/compute-pool-codex-playbook-20261205.md) の 9 章。止まる条件は 6 章。設計は [第 2 段の設計書](../../docs/noah/compute-pool-always-on-20261205.md) の 7.2・7.8。先に [task 187](187-compute-sharing-embed-and-rules.md)（埋め込みページ）を終えます。

## 目的

Mac で、ターミナルを使わずに、みんなの計算に参加するアプリを作る。メニューバーのスイッチで許可する。電源につないでいて、3 分さわっていない時に計算する。電源につないでいる間は、蓋を閉じても眠らせない。電源を抜いたら、すぐ元に戻す。

## 本人の言葉（2026-12-05）

- 15:00「みんながパソコンあけっぱにしなくても計算しげんにする」
- 16:46「iphone以外で端末閉じててもmacのように眠らせないことができたらそれ一択で」
- 17:38 Mac のアプリを自社のサイトで配るか →「うんアプリ作るよ」。同意は「規約に含める」。

## 今の状態（2026-12-05 に確かめた）

- Mac は、ターミナルで `node pool-runner.mjs --device <端末ID>` を手で動かして参加します（最長 24 時間。電池・熱は `pmset -g batt`・`pmset -g therm` で見る）。ログイン時の起動も、眠りを防ぐ仕組みも、ありません。
- macOS は、蓋を閉じた時の眠りを、ふつうの「眠らない宣言」では止められません。止めるには、管理者の権限で `pmset` の `disablesleep` を変えます（設計書 7.2・17 章の出典）。
- Mac 版の Noah の配り方が、すでにあります（`npm run noah:mac:package`、`scripts/package-noah-mac.mjs`、`/noah/mac`）。

## 作りの決定（Codex は、このとおりに作る）

| 事 | 決定 | 理由 |
| --- | --- | --- |
| 計算する場所 | アプリの中のブラウザー（`WKWebView`）で、埋め込みページを開く。端末の種類は `browser` | iPhone・Android と同じ 1 つの作りにする。Node を同梱して署名する手間が無い。計算は WebKit の隔離の中で動く |
| 窓が見えない時の速さ | `WKPreferences.inactiveSchedulingPolicy = .none`（macOS 14 以降）と、`ProcessInfo.beginActivity` | 見えないページは、OS が遅くするため |
| 「さわらない」の合図 | 最後の入力からの秒（`CGEventSource.secondsSinceLastEventType`）が 180 以上 | 本人が使っている間は、譲る |
| 電池の時 | 計算しない（`sharing-rules.json` の `computer.onBattery.enabled` が偽） | 蓋を閉じた計算を、電池でしないため |
| 眠りを止める助手 | 管理者の権限で動く小さいプログラム。受ける命令は「眠りを止める・戻す」の 1 つだけ | 権限の大きい部分を、小さくする |
| 助手の入れ方 | `SMAppService` の daemon。本人が、システム設定で 1 回許す | 規約に含めても、OS の許可の窓は省けない |
| 配り方 | 公証したアプリを、自社のサイトで配る | 管理者の権限の助手は、Mac App Store に出せない |

## 先に読むファイル（この順）

1. [第 2 段の設計書](../../docs/noah/compute-pool-always-on-20261205.md) の 7.1・7.2・7.8・17 章。
2. [iPhone の設計書](../../docs/noah/compute-pool-iphone-app-20261205.md) の 3 章（状態の表）・11 章（鍵の名前）。
3. [task 187](187-compute-sharing-embed-and-rules.md) と、`sharing-rules.json` の `computer`。
4. `public/noah-shared-compute/pool-runner.mjs` の 118〜210 行（電源・熱・回線の見方）。
5. `scripts/package-noah-mac.mjs` と `app/noah/mac/` のページ（今ある Mac 版の配り方。**読むだけ**。合わせられるかを、報告に 3 行で書く）。
6. `toolkits/noah-ios-autofill/project.yml`（XcodeGen の書き方）。

## 触ってよい所・触らない所

- 触ってよい: `toolkits/noah-compute-mac/`（新しく作る。この中だけ）、`docs/noah/compute-pool-mac-results.md`（新しく作る）、記録の 3 つ、`data/repository-map.json`（検査が求める時だけ）。
- 触らない: `pool-runner.mjs`（ターミナルの参加は、今のまま残す）。今ある Mac 版の配り方。サーバーのコード。

## 手順

1. **土台。** `toolkits/noah-compute-mac/project.yml`（XcodeGen。macOS 14.0 以降）。的は 3 つ。アプリ `NoahComputeMac`（メニューバーだけ。Dock に出さない）、助手 `NoahSleepHelper`（コマンドの形のプログラム）、テスト。ビルドが通る所まで作る。Xcode が無い所では「Mac 待ち」と報告する。
2. **画面の無い部分。** `SharingState`（iPhone の設計書 3 章の表を、Mac 用に直した物。違いは 3 つ。「アプリが前にある間の指」→「最後の入力からの秒」。「休み」の状態は無い。電池の時は、いつも待ち）。`SharingRules`（`computer` を読む。丸めは task 187 の表）。`HelperWatchdog`（下の手順 5 の、合図が途絶えた時の判定）。テストで、表の全部の行を確かめる。
3. **メニューバー。** スイッチ「計算共有」。今の状態（待ちの理由・共有中）。今日の合格の数・今月ためた計算枠（埋め込みページの状態から）。「Noah を開く」（サインインの窓）。「ログイン時に開く」（チェック。既定はオフ。`SMAppService.mainApp`）。「アンインストール」。
4. **計算。** 見えない窓の `WKWebView` で、埋め込みページ（`?app=mac&v=<版>`）を開く。`start`・`stop`・状態の受け取りは、[task 173](173-compute-pool-iphone.md) の手順 5 と同じ。同時に動かす数は、芯の数 × `workersFraction`（0.5）を切り捨て、1〜4 に丸める。共有中だけ、アイドルスリープを防ぐ宣言（`IOPMAssertionCreateWithName`、種類 `PreventUserIdleSystemSleep`）を持つ。`stop` の時に、必ず外す。
5. **助手（蓋を閉じても眠らせない）。**
   1. 助手は、XPC の口を 1 つ持つ。メソッドは `setSleepBlocked(_ blocked: Bool)` と `heartbeat()` の 2 つだけ。
   2. `setSleepBlocked(true)` で `/usr/bin/pmset -a disablesleep 1`。`false` で `0`。ほかの引数・ほかのコマンドは、動かさない。
   3. **助手は、起動した時に、必ず `disablesleep 0` にする。**
   4. **助手は、`heartbeat()` が 30 秒（`helperHeartbeatSeconds`）来なければ、自分で `disablesleep 0` にする。**
   5. 助手は、つないできた相手が、同じチームの、このアプリである事を、署名で確かめる。違う相手の命令は、受けない。
   6. アプリの側の決まり: 眠りを止めてよいのは、スイッチがオン・電源につないでいる・熱くない、の 3 つがそろっている間だけ。1 つでも欠けたら、すぐ `setSleepBlocked(false)`。共有中でなくても、3 つがそろっていれば止めてよい（蓋を閉じた後に、仕事が来るため）。
   7. 電源の変化は、IOKit の知らせ（`IOPSNotificationCreateRunLoopSource`）で受ける。数秒おきに見に行く作りにしない。
6. **条件。** 電源（IOKit の電源の情報）、熱（`ProcessInfo.thermalState`。`.serious` 以上で止め、眠りも戻す）、回線（`NWPathMonitor` の `isExpensive`・`isConstrained`）、最後の入力からの秒。**蓋は、条件にしない。**
7. **蓋を閉じた時の知らせ。** 眠りを止めている間に画面が消えたら、通知を 1 回出す（「電源につないでいる間、計算共有を続けます」。設定で切れる）。
8. **はじめの画面。** 何をするアプリか（3 行）。規約へのリンク（`/noah/terms/compute-sharing`）。「電源につないでいる間は、蓋を閉じても眠りません。電源を抜くと、元に戻ります。かばんに入れる時は、電源を抜いてください。」の 1 文。「はじめる」。**同意のチェックは作らない。** 「はじめる」の後に、助手の許可（OS の窓）へ進む。本人が助手を許さなかった時は、蓋を開けている間だけ参加する形で動く（助手なしでも、アプリは使える）。
9. **最低の版。** 埋め込みページが `updateRequired` を返したら、メニューに「新しい版を入れてください」を出し、計算しない。入れ先の URL は、定数 1 つに置く（今は空。空の時は、文だけ出す）。
10. **アンインストール。** メニューの「アンインストール」は、順に、`stop` → `setSleepBlocked(false)` → 助手の登録を外す → ログイン時の起動を外す → 「アプリをゴミ箱へ入れてください」と出す。
11. **本人へ渡す紙。** `docs/noah/compute-pool-mac-results.md`。(a) 入れ方（Xcode で開く → チームを選ぶ → 動かす。助手は、Developer ID の署名が無いと入らない事があるので、その時の試し方: ターミナルで `sudo pmset -a disablesleep 1` と `0` を手で打つ）。(b) 下の「本人が実機で確かめる物」の表（動作・期待する見え方・結果を書く欄）。(c) 配る時の手順（Developer ID の証明書 → 署名 → 公証 → サイトに置く。本人の手が要る所に印）。(d) 測る事（1 時間の合格の数、電源アダプターの所の消費電力、熱の状態）。**結果の欄は空のままにする。**
12. 検査を動かす（リポジトリの検査と、`xcodebuild test`）。記録を直す。

## 受け入れ条件

Codex が確かめる物:

- 手順 2 のテストが全部通る。助手の見張りのテスト: 合図が 30 秒途絶えたら「戻す」になる。起動した時は、いつも「戻す」から始まる。
- 助手のコードに、`pmset -a disablesleep 0` と `1` のほかに、動かすコマンドが無い（コードを読んで、報告に行を書く）。
- ビルドが通る（Xcode がある所で）。

本人が実機で確かめる物（紙に書く。Codex は「実機待ち」と報告する）:

- メニューバーのオンから、3 分さわらないと共有が始まり、見本ロット 2 件が合格する。さわると、5 秒以内に新しい割当を受けなくなる。
- 電源につないで蓋を閉じた後も、次のロットが合格する。
- 電源を抜くと、計算が止まり、眠れる状態に戻る（`pmset -g | grep -i sleep` で `SleepDisabled 0`）。抜いてから戻るまでの秒を、3 回書く。
- アプリを強制終了してから 60 秒以内に、眠れる状態に戻る。再起動の後も、戻った状態から始まる。
- 熱い時（`pmset -g therm` に速度の制限が出た時）に、止まって、眠れる状態に戻る。
- 「ログイン時に開く」を選んだ時だけ、ログインの後に動く。
- アンインストールの後、助手と設定が残らない（`pmset -g` と、システム設定のログイン項目で見る）。
- 2 回目からは、登録し直さず、同じ端末と記録で続く。

## 止まって報告する時

- 見えない窓の `WKWebView` では計算が進まない、と文書かコードから分かった時。代わりの案（Node を同梱する形）で要る物を書く。
- 助手の入れ方（`SMAppService` の daemon）が、署名の無い開発の版では試せない時。コードは最後まで書き、紙の (a) の試し方で進める（止まらなくてよい）。

## やらない事

- 証明書を作る事、公証する事、サイトに置く事（AGENTS §6。本人の手）。
- 電池で、蓋を閉じた計算をする事。
- 助手に、ほかの仕事（更新・計算・通信）をさせる事。
- `pool-runner.mjs` を消す事・変える事。
- Mac App Store に出す形にする事。
