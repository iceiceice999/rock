# 192 — Android の参加アプリの直し（止まったままにならない・電池の設定を守る・JDK だけの試験）

進め方は [Codex への指示書](../../docs/noah/compute-pool-codex-playbook-20261205.md) の 9 章。もとの作業票は [172](172-compute-pool-android.md)。見つけた経緯は [検証の記録](../../docs/noah/compute-pool-verification-20261205.md) の 6 章。検証は [続きの設計書](../../docs/noah/compute-pool-next-20261206.md) の 4 章の型で、Codex が自分でする。

## 目的

夜の間に、誰も見ていなくても、共有が止まったままにならないようにする。数のファイルの電池の設定を守る。画面の無い部分に、JDK だけで動く試験を付ける。

## 今の状態（2026-12-06 に、コードを読んで確かめた）

`toolkits/noah-shared-android/src/si/avoado/noah/participant/SharingService.java`:

- `onRenderProcessGone`（計算する画面の WebView が OS に止められた時）は、WebView を壊して、「計算画面が停止しました。アプリから開き直してください。」と出す。**自分では開き直さない。** 朝まで止まったままになる。
- `SharingRules.permits` は、`phone.onBattery.enabled` を見ていない。数のファイルで偽にしても、電池の残りが 50% 以上なら共有する。`sharing-build-rules.mjs` も、この値を書き出していない。
- `onStartCommand` は `START_NOT_STICKY` を返す。OS がサービスを止めた時、始め直されない。
- 再起動の後に始め直す受け口（`BOOT_COMPLETED`）は、無い。
- 条件の判定（`SharingRules.permits`）に、試験が無い。`toolkits/noah-shared-android/test/` は、実機の試験（`Smoke.java`）だけ。

## 先に読むファイル（この順）

1. `SharingService.java`・`SharingRules.java`・`SharingActivity.java`・`SharingTile.java`（全部）。
2. `toolkits/noah-shared-android/sharing-build-rules.mjs` と `build.sh`（数の書き出し方）。
3. `public/noah-shared-compute/sharing-rules.json`。
4. [iPhone の設計書](../../docs/noah/compute-pool-iphone-app-20261205.md) の 3 章の「自分で戻る」。
5. `docs/noah/compute-pool-android-results.md`（実機で確かめた事と、残り）。

## 触ってよい所・触らない所

- 触ってよい: `toolkits/noah-shared-android/`（この中だけ）、`docs/noah/compute-pool-android-results.md`（実機の紙に項目を足す）、`codex/tasks/172-compute-pool-android.md`（できた事を 1 行足す）、記録の 3 つ。
- 触らない: 埋め込みページ、サーバー、数のファイルの数。

## 手順

1. **計算する画面を、自分で開き直す。** `onRenderProcessGone` で WebView を壊した後、スイッチがオンなら、30 秒後に `openWorker()` を呼ぶ。開き直しが 3 回続けて失敗したら（開いてから 60 秒以内にまた止められたら「失敗」と数える）、10 分あける。その後は、また 30 秒から数える。数（30 秒・3 回・10 分・60 秒）は候補。`SharingRules` に定数で置き、「候補」と書く。スイッチがオフの時・サービスが終わる時は、予約した開き直しを取り消す。通知の文は「計算画面を開き直しています。」にする。
2. **電池の設定を守る。** `sharing-build-rules.mjs` に `ON_BATTERY_ENABLED`（真偽）の書き出しを足す。真偽でない時は、今の数と同じく、ビルドを止める。`SharingRules.permits` は、つないでいない時、`ON_BATTERY_ENABLED` が偽なら偽を返す。
3. **OS に止められた後に、始め直す。** `onStartCommand` の返す値を、スイッチがオンの時は `START_STICKY` にする（オフ・止める合図の時は、今のまま）。`intent` が無い呼び出し（OS の始め直し）で、今の処理が通る事を、コードを読んで確かめる。Android 12 以降で、裏からの前面サービスの開始が断られた時（例外）は、落とさずに、通知を出せる時だけ「アプリを開くと、共有を続けます。」を出す。
4. **再起動の後。** `BOOT_COMPLETED` の受け口を足す。スイッチがオンなら、サービスを始める。断られた時（例外）は、手順 3 と同じ扱いにする。manifest に、権限 `RECEIVE_BOOT_COMPLETED` と受け口を足す。
5. **JDK だけで動く試験。** `SharingRules` は Android の型を使っていない。`toolkits/noah-shared-android/test-host/SharingRulesTest.java` を作り、`java` だけで動かす（`main` の中で、期待と違えば例外を投げる形でよい）。`SharingRuleValues` は、`node sharing-build-rules.mjs <数のファイル>` の出力を、試験の前に書き出して使う。見る事:
   - つないでいる時は、電池の残りに関係なく許す（省電力・熱い・従量制の時は断る）。
   - つないでいない時、残り 50 で始められ、49 で始められない。共有中は 40 で続き、39 で止まる。
   - `ON_BATTERY_ENABLED` が偽の数のファイルでは、つないでいない時に、いつも断る。
   - 同時に動かす数は、つないでいる時 2、電池の時 1。
   - 手順 1 の数え方（3 回続けて失敗 → 10 分）を、時刻を渡す形の関数にして、ここで確かめる。
   動かし方を README に書く（コマンドをそのまま）。`build.sh` の中からは呼ばない（SDK の無い所でも、試験だけ動かせるようにする）。
6. **実機の紙に足す。** `docs/noah/compute-pool-android-results.md` に、次の項目を、動作・期待する見え方・結果を書く欄、の形で足す。結果の欄は空のまま。
   - 共有中に、計算する画面を止める（`adb shell am kill` や、設定の「WebView を強制停止」）。30 秒ほどで、共有が戻る。
   - 再起動の後、スイッチがオンなら、画面を消して 3 分で共有が始まる。始まらない機種は、その事を書く。
   - 機内モードを 2 分入れて、戻す。1〜2 分で、共有が戻る。
7. 検証する（続きの設計書の 4 章）。`build.sh` は、SDK がある所で、ふつうの版と `--play` の版。無い所では「SDK 待ち」。記録を直す。

## 受け入れ条件

Codex が確かめる物:

- 手順 5 の試験が全部通る（JDK がある所で）。出力を報告に書く。
- `sharing-build-rules.mjs` が、`phone.onBattery.enabled` が真偽でない数のファイルで、ビルドを止める。
- `build.sh` が、2 つの版で通る（SDK がある所で）。

本人が実機で確かめる物（紙に書く。Codex は「実機待ち」と報告する）:

- 手順 6 の 3 つ。

## 止まって報告する時

- 前面サービスの始め直し（手順 3・4）が、OS の決まりで、どの形でも断られると分かった時。分かった根拠（公式の文書の文）と、代わりの案を 2 つ書く。

## やらない事

- スイッチがオフの人へのおさそいの通知、朝のまとめ（[task 172](172-compute-pool-android.md) の手順 11・12。この作業票の後）。
- 数のファイルの数を変える事。
- Play への公開、署名。
