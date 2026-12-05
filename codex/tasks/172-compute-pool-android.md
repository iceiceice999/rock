# 172 — Android の参加アプリ（タイル・画面を消して 3 分で自動開始・裏で動く）

進め方は [Codex への指示書](../../docs/noah/compute-pool-codex-playbook-20261205.md) の 9 章。止まる条件は 6 章。先に [task 187](187-compute-sharing-embed-and-rules.md)（埋め込みページ）を終えます。状態の表と通知の決まりは、[iPhone の設計書](../../docs/noah/compute-pool-iphone-app-20261205.md) の 3 章・7 章と同じ物を使います。違う所だけを、この作業票に書きます。

## 目的

今ある Android のアプリ（`toolkits/noah-shared-android/`）を、みんなの計算の今の手順に対応させる。クイック設定のタイルで許可し、画面を消して 3 分たったら、アプリを開かずに、電池でも計算を始める。

## 本人の言葉（2026-12-05）

- 16:46「バッググラウンドでできるようにして欲しいどの端末も」
- 17:38「コントロールセンターでオンにしていたら充電してなくても3分携帯を触らない時間があったら自動的にアプリが開いて共有がはじまる感じにして」
- 17:38 Android は APK と Play →「どっちもやる」。同意は「規約に含める」。

**Android では、本人の言葉どおりに作れます。** アプリを前に出す必要もありません。画面を消したまま、裏で計算します。

## iPhone と違う所

| 事 | iPhone | Android（この作業票） |
| --- | --- | --- |
| 「3 分さわらない」の合図 | アプリが前にある間の、指の動き | **画面が消えてから 180 秒**（`ACTION_SCREEN_OFF`。どの画面にいても効く） |
| 計算する場所 | 前に出したアプリ | 前面サービス（種類 `specialUse`）。画面は消えたまま |
| ロック | 共有中はロックされない | いつもどおりロックされる |
| 画面をつけた時 | — | すぐに新しい割当を止め、持っている割当を返す（本人に譲る） |
| 状態「休み」（アプリが前に無い） | ある | 無い。サービスが動いていれば、前でも裏でも同じ |
| おさそいの通知 | スイッチがオンでも出す | スイッチが**オフ**の時だけ（オンなら、自動で始まるので要らない） |
| スイッチ | コントロールセンター | クイック設定のタイル「計算共有」 |

数（180 秒、電池 50% で始め 40% で止める、電池では 30 分・同時に 1 つ、充電中は同時に 2 つ）は、`sharing-rules.json` の `phone` を使います。

## 今の状態（2026-12-05 に確かめた）

- アプリは Java。Gradle は使わず、`build.sh`（JDK 17、Android SDK Platform 35、Build Tools 35.0.0）で作ります。`minSdkVersion` 30、`targetSdkVersion` 35、版は 0.3。
- 今のクラス: `ParticipantActivity`・`ParticipantSession`・`DeviceConditions`・`EveAgentClient`・`EveAgentService`・`InferenceService`。前の参加の手順（4 秒の割当）のままで、今のサーバーの手順（ロット・2 台一致・見本ロット）では参加できません。
- 画面を開いている間だけ動きます。前面サービス・タイル・通知は、ありません。

## 先に読むファイル（この順）

1. [iPhone の設計書](../../docs/noah/compute-pool-iphone-app-20261205.md) の 3・6・7・11・12 章。
2. [第 2 段の設計書](../../docs/noah/compute-pool-always-on-20261205.md) の 7.5（Android）・7.8（共通の安全）。
3. [task 187](187-compute-sharing-embed-and-rules.md) と、`public/noah-shared-compute/sharing-rules.json`。
4. `toolkits/noah-shared-android/README.md`・`build.sh`・`AndroidManifest.xml`（全部）。
5. `toolkits/noah-shared-android/src/si/avoado/noah/participant/` の 6 つのクラス（全部）。
6. `toolkits/noah-shared-android/test/` の `Smoke.java`。

## 触ってよい所・触らない所

- 触ってよい: `toolkits/noah-shared-android/`（この中だけ）、`docs/noah/compute-pool-android-results.md`（新しく作る）、記録の 3 つ。
- 触らない: サーバーのコード。埋め込みページ。署名の鍵（作らない・置かない）。

## 手順

1. **始める前に。** `bash toolkits/noah-shared-android/build.sh <出力>.apk` が、今のままで通る事を確かめる。SDK が無い所では、ファイルを全部書き、ビルドは「SDK 待ち」と報告する。
2. **画面の無い部分を、Android の型を使わない Java で作る。** 3 つのクラス。`SharingState`（状態の移り方。iPhone の設計書 3 章の表から「休み」を除き、「アプリが前にある間の指」を「画面が消えてからの秒」に置き換えた物）。`SharingRules`（`sharing-rules.json` の読み込みと丸め。task 187 の限界の表と同じ）。`InvitePolicy`（通知を出す・出さない）。JDK だけで動くテスト（`toolkits/noah-shared-android/test-host/`。`java` で動かす）を書き、表の全部の行を確かめる。動かし方を README に書く。
3. **値の置き場。** `SharedPreferences`。鍵の名前は、iPhone の設計書 11 章の表と同じにする（`sharing.enabled` など。`screen.savedBrightness` は要らない）。
4. **前面サービス `SharingService`。** 種類は `specialUse`。manifest に、権限 `FOREGROUND_SERVICE`・`FOREGROUND_SERVICE_SPECIAL_USE`・`POST_NOTIFICATIONS`・`WAKE_LOCK` と、用途の説明（`android.app.PROPERTY_SPECIAL_USE_FGS_SUBTYPE`。文は「利用者が許可した時に、端末の空いている計算を共有する」）を書く。スイッチがオンの間、動き続ける。消えない通知（音なし。ロック画面に出す）に、今の状態（待ち・共有中・今日の合格の数）と「オフにする」を出す。
5. **埋め込みページを、サービスの中で開く。** 画面に付けない `WebView` を、メインのスレッドで作り、`https://avoado.si/noah/shared-compute/embed?app=android&v=<版>` を開く。`start`・`stop` は `evaluateJavascript` で呼ぶ（`kind: 'android'`）。状態は `addJavascriptInterface`（名前 `NoahPoolAndroid`、メソッド `postMessage(String)`）で受ける。受けた JSON は、形を確かめてから使う。`WebView` は、アプリのメインのプロセスに置く（サインインの画面と、保存場所を共有するため）。開く先のホストは、定数 1 つに置く。許す移動先は、そのホストだけ（ほかのホストへの移動は止める）。
6. **3 分の数えと、始める・止める。** サービスが `ACTION_SCREEN_OFF`・`ACTION_SCREEN_ON`・`ACTION_USER_PRESENT` を受ける。画面が消えたら、180 秒を数える。数えている間と、共有中だけ、眠らない鍵（`PARTIAL_WAKE_LOCK`）を持つ。180 秒たって条件がそろっていれば `start`。画面がついたら、すぐ `stop` して、鍵を放す。共有中は、Wi-Fi を保つ鍵（`WifiLock`）も持つ。**仕事が無い時・条件が欠けた時・オフの時は、鍵を必ず放す。**
7. **条件。** `DeviceConditions` を広げる。電池（つないでいるか・残り）、省電力モード（`PowerManager.isPowerSaveMode`）、熱（`PowerManager.getCurrentThermalStatus`。`THERMAL_STATUS_SEVERE` 以上で止める）、回線（`NET_CAPABILITY_NOT_METERED`）。
8. **タイル。** `TileService`「計算共有」。押すと、値を変える。オンの時はサービスを始める。裏から始められない時（Android 12 以降の制限で例外が出た時）は、アプリの画面を開いてから始める。オフの時は、`stop` を呼び、サービスを止める。
9. **画面。** 入口を、新しい `SharingActivity` にする。タブは 2 つ。「Noah」（`/noah`。サインインもここ）と「計算共有」（スイッチ・状態・今日の合格の数・今月ためた計算枠・設定）。はじめの画面は、iPhone の設計書 8 章と同じ（同意のチェックは作らない。「はじめる」でスイッチがオン。その後に、通知の許可を 1 回頼む）。古いクラス（前の参加の手順）は、**消さない**。入口から外すだけにする。
10. **電池の最適化。** 画面を消した後に OS に止められにくくするため、設定の画面に「電池の最適化から外す」の案内を置く。自社のサイトの APK では、OS の窓（`ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`）を出す。Play の版では、この権限を使わず、OS の設定の画面（`ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS`）を開くだけにする。`build.sh` に、切り替えの引数（`--play`）を足す。
11. **おさそいの通知。** スイッチがオフの時だけ。充電中で、端末を使っていない時に動く仕事（`JobScheduler`。`setRequiresCharging(true)`・`setRequiresDeviceIdle(true)`）で、`InvitePolicy` を通った時に出す。文は、iPhone の設計書 12 章の「オフの時」。押す所は「オンにする」「今日は出さない」。
12. **朝のまとめ。** 夜の間（前の日の 22:00 から）に共有した時だけ、朝に 1 回、合格の数と共有した時間を通知する（設定で切れる。既定はオン）。実数だけ。
13. **再起動の後。** スイッチがオンなら、サービスを始め直す（`BOOT_COMPLETED`）。始められない機種があるかは、実機で確かめる（紙に書く）。始められない時は、次にタイルかアプリにさわった時に始める。
14. **後始末。** アプリを消すと、サービスと鍵は消える（残る設定は無い）。「この端末の登録を消す」は、`/noah/shared-compute` の端末の一覧を開く。
15. **版。** `versionCode` を 4、`versionName` を `0.4.0`（3 つの数の形）にする。
16. **本人へ渡す紙。** `docs/noah/compute-pool-android-results.md`。(a) 入れ方（APK の作り方・署名・入れ方。署名の鍵は本人が用意する）。(b) 下の「本人が実機で確かめる物」を、1 つずつ、動作・期待する見え方・結果を書く欄、の表にする。(c) 8 時間の測定の仕方（充電したまま画面を消して置く。合格の数・OS に止められた回数・電池の温度の最高）。(d) Play の申告の下書き（前面サービスの用途の説明、データの安全性、電池の最適化を使わない事）。**結果の欄は空のままにする。**
17. 検査を動かす（リポジトリの検査、手順 2 のテスト、`build.sh`）。記録を直す。

## 受け入れ条件

Codex が確かめる物:

- 手順 2 のテストが全部通る。
- `build.sh` が、ふつうの版と `--play` の版の両方で通る（SDK がある所で）。
- manifest に、手順 4 の権限と用途の説明がある。`--play` の版に `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS` が無い。

本人が実機で確かめる物（紙に書く。Codex は「実機待ち」と報告する）:

- タイルをオンにして画面を消し、3 分たつと、アプリを開かずに共有が始まる。充電していなくても（残り 50% 以上で）始まる。見本ロット 2 件が合格する。
- 画面をつけると、5 秒以内に新しい割当を受けなくなる。
- 省電力モード・電池 40% 未満・熱い時・従量制の回線の時に、始まらない（各 1 回）。
- タイルをオフにすると、5 秒以内に止まり、消えない通知が消える。
- 充電したまま画面を消して 8 時間置く。合格の数と、OS に止められた回数を書く。
- Mac の参加プログラム 1 台と、この Android 1 台で、別のアカウントの依頼（画面の CSV の例）が 2 台一致で合格する。
- 2 回目からは、登録し直さず、同じ端末と記録で続く。
- 再起動の後、スイッチがオンなら、また始まる（始まらない機種は、その事を書く）。

## 止まって報告する時

- 画面に付けない `WebView` では、作りの上で計算を進められないと分かった時（実機が無くても、文書とコードから分かる範囲で）。代わりの案（見えない小さい窓に付ける、など）を 2 つ書く。
- 埋め込みページの側を直す必要が出た時。

## やらない事

- Play への公開、署名の鍵の作成（AGENTS §6）。
- 前面サービスの種類を、時間の上限がある物（`dataSync` など）にする事。
- 充電中だけに限る事（本人の言葉は「充電してなくても」）。
- 古いクラスを消す事（サーバーで前の手順が使えない事を確かめた時は、報告の「次の事」に書く）。
- 「一晩で〇〇たまる」と、画面や説明に書く事。

## 2026-12-05 Pixelで消灯後に新しい仕事を投入

Pixel 10（Android 17）のVanadiumで模擬eSIMを開通。ADBで画面を待機表示（`DOZE`、ロック中）にした後、ローカルのNoah計算プールへCSV整理を1件だけ投入した。未給電・電池残量9%で、投入192秒後までPixelからの割当要求0、完了報告0、検収済み0。依頼は待機中だった。試験中にブラウザの参加ループが開始した記録もなく、この観測だけから消灯とバッテリー条件の影響を分けることはできない。

別途、現行ブラウザの参加判定で、通信と給電を条件適合にしても、表示中は参加可、非表示は参加不可になることを確認した。現行Androidアプリには計算プールの消灯後自動開始がまだないため、この試験はtask 172のネイティブアプリ受入を満たさない。実回線の発行は行わず、仮想環境と一時転送は試験後に停止した。

## Androidアプリでの受入（2026-12-05）

0.4.0の試験用APKでPixel 10が消灯3分後に新規依頼を受け取り、計算結果を返却した。アプリから既存のNoahの依頼・成果画面を開ける。詳細は[Pixel実機試験](../../docs/noah/compute-pool-android-results.md)。この受入は給電中の消灯試験を対象とする。朝の通知、再起動復帰、長時間・無給電・各停止条件の実機試験は残件。
