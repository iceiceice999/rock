# 173 — iPhone の参加アプリ（スイッチ・3 分の自動開始・おさそいの通知・測定）

進め方は [Codex への指示書](../../docs/noah/compute-pool-codex-playbook-20261205.md) の 9 章。止まる条件は 6 章。**設計は [iPhone の参加アプリの設計書](../../docs/noah/compute-pool-iphone-app-20261205.md) が正本です。** この作業票は、その設計書を作る順に並べた物です。先に [task 187](187-compute-sharing-embed-and-rules.md)（埋め込みページ）を終えます。

## 目的

iPhone で、みんなの計算に参加するアプリを作る。コントロールセンターのスイッチで許可し、アプリが前にある間に 3 分さわらなければ電池でも共有を始め、充電中にはロック画面へおさそいの通知を出す。ロックした後の時間は、測ってから約束する。

## 本人の言葉（2026-12-05）

- 15:15「コントロールセンターで計算共有オンオフできるようにして欲しい」
- 17:38「コントロールセンターでオンにしていたら充電してなくても3分携帯を触らない時間があったら自動的にアプリが開いて共有がはじまる感じにして。あと充電中は携帯を閉じているときにロック画面に通知が出て、『せっかくならこの計算資源をニューロン（トークン）に変換しましょう』みたいにして」
- 17:38 iPhone は測定を先に →「うん」。同意は「規約に含める」。


## 2026-12-05 夜に変わった前提（この作業票を始める前に読む）

- **本人の確認は、Noah 用 eSIM の利用権で行います**（[07](../../docs/structure/07-decisions-from-minutes.md) の 2026-12-05「Noahの利用者向けログイン・新規登録の入口を廃止」）。ログインと新規登録の画面は、ありません。この作業票の「サインイン」は、全部「Noah 用 eSIM の接続の確認（アプリの中の Noah の画面の、回線の案内）」と読み替えます。埋め込みページは、確認できない時に `signedOut` を返します。
- **同意は、「同意して参加する」を押した時に成り立ちます**（[task 186](186-compute-sharing-terms.md)。[規約](../../docs/noah/terms-compute-sharing.md) の 2 の 1）。アプリのはじめの画面のボタンは「同意して参加する」にし、すぐ上に 1 文「参加すると、計算共有の規約に沿って、この端末の計算を貸します。いつでも止められます。」と、規約へのリンクを置きます。チェックの欄は作りません。
- **埋め込みページは、自分で戻ります**（[iPhone の設計書 3 章](../../docs/noah/compute-pool-iphone-app-20261205.md) の「自分で戻る」）。殻は、`error`・`closed`・`rest`・`signedOut` を受けたら待ち、`idle` を受けたら、条件がそろっていれば `start` を送り直します。`start` を何度も送りません。

## 先に知っておく事（設計書 2 章）

- **iPhone のアプリは、自分で前に出られません。** 「ロック中やホーム画面で 3 分たったら自動で開く」は、作れません。作ろうとしません。
- 3 分の自動開始は、アプリが前にある間だけ効きます。前に無い時は、スイッチ・通知・オートメーションのどれか 1 回の動作で開きます。
- 音を流して裏で動かす方法は、使いません（審査基準 2.5.4）。

## 今の状態（2026-12-05 に確かめた）

- iPhone の参加アプリは、ありません。`toolkits/noah-ios-autofill/` は、登録欄の自動入力の別のアプリです（XcodeGen の `project.yml`。作り方の手本にする。**中身は変えない**）。
- iPhone は、Safari で `/noah/shared-compute` を開き、画面が見えていて、充電中と申告した時だけ参加できます。

## 先に読むファイル（この順）

1. [iPhone の設計書](../../docs/noah/compute-pool-iphone-app-20261205.md)（全部）。
2. [task 187](187-compute-sharing-embed-and-rules.md) と、そこで作った `lib/noah-compute-pool-embed.ts`・`public/noah-shared-compute/sharing-rules.json`。
3. `toolkits/noah-ios-autofill/project.yml` と `README.md`（XcodeGen の書き方、App Group の書き方）。
4. `toolkits/noah-ios-autofill/Native/App/NoahAutoFillApp.swift`（アプリの入口の書き方）。
5. `design/references/README.md`（色と字の値）。

## 触ってよい所・触らない所

- 触ってよい: `toolkits/noah-compute-ios/`（新しく作る。この中だけ）、`docs/noah/compute-pool-iphone-results.md`（新しく作る。測定の記録と、本人へ渡す紙）、記録の 3 つ、`data/repository-map.json`（新しいフォルダーを足す時。`npm run -s repository:check` が求める時だけ）。
- 触らない: `toolkits/noah-ios-autofill/`。サーバーのコード。埋め込みページ（直したい時は、報告に書く）。

## 作る物（フォルダーの形）

```
toolkits/noah-compute-ios/
  project.yml                 XcodeGen。iOS 18.0 以降
  README.md                   作り方・入れ方・確かめ方
  Shared/
    SharingStore.swift        App Group の値の読み書き（設計書 11 章の鍵。名前を変えない）
    SharingRules.swift        sharing-rules.json の読み込みと、限界の中への丸め
    SharingState.swift        状態（設計書 3 章の 4 つ）と、移り方の表
    Intents.swift             App Intent（スイッチ・共有を始める・充電の合図）
    Strings.swift             文言（設計書 12 章。全部ここ）
  App/
    NoahComputeApp.swift      入口。タブ 3 つ
    Conditions.swift          電池・低電力モード・熱・回線の見張り
    IdleWatcher.swift         さわらない時間の数え
    EmbedView.swift           WKWebView（埋め込みページ）と、start・stop・状態の受け取り
    SharingScreen.swift       共有中の画面。明るさの保存と戻し
    Invites.swift             おさそいの通知（N1〜N4）
    BackgroundWork.swift      BGProcessingTask・BGAppRefreshTask・BGContinuedProcessingTask
    Onboarding.swift          はじめの画面
    Settings.swift            設定
  Controls/
    SharingControl.swift      ControlWidgetToggle「計算共有」と、ボタン「共有を始める」
  Tests/
    SharingStateTests.swift   移り方の表のテスト
    SharingRulesTests.swift   数の丸めのテスト
    InvitePolicyTests.swift   通知を出す・出さないの決まりのテスト
```

- アプリの ID は `si.avoado.noah.compute`。コントロールの拡張は `si.avoado.noah.compute.controls`。App Group は `group.si.avoado.noah.compute`。
- 開発チームの ID は、`project.yml` に書かない（本人が Xcode で選ぶ）。
- 通知のサーバー（APNs）と、関連ドメインは、使わない。

## 手順

1. **土台。** `project.yml` を書く。`xcodegen generate --spec toolkits/noah-compute-ios/project.yml` が通り、シミュレーター向けのビルド（`xcodebuild -scheme NoahCompute -destination 'generic/platform=iOS Simulator' build`）が通る所まで作る。Xcode が無い所では、ファイルを全部書き、ビルドは「Mac 待ち」と報告する。
2. **状態と決まり（画面の無い部分）。** `SharingState.swift` に、設計書 3 章の「状態の移り方」の表を、そのまま関数にする（入力: 今の状態・起きた事・条件 → 出力: 次の状態・する事）。`SharingRules.swift` は、task 187 の表と同じ限界で丸める。`Tests/` の 3 本を書き、表の全部の行と、通知の決まり（設計書 7 章の表）の全部の行を 1 つずつ確かめる。
3. **値の置き場。** `SharingStore.swift`。鍵は設計書 11 章の表のとおり。
4. **スイッチ。** `ControlWidgetToggle`。値を書く・時刻を書く・アプリへ合図を送る、の 3 つ。アプリは、合図と、共有中の 2 秒ごとの読み直しの両方で、オフに気づく。ボタン「共有を始める」（アプリを開いて、すぐ始める）も作る。**トグルのオンでアプリを開けるかは、実機で確かめます（V1）。開ける場合と、開けない場合の両方で、使えるように作ります。**
5. **埋め込みページ。** `EmbedView.swift`。`WKWebView` で `https://avoado.si/noah/shared-compute/embed?app=ios&v=<アプリの版>` を開く。`start`・`stop` は `evaluateJavaScript("window.noahPoolEmbed.start({workers: N, kind: 'browser'})")` の形で呼ぶ。状態は、`WKScriptMessageHandler`（名前 `noahPool`）で受ける。受けた JSON は、形を確かめてから使う（形が違う物は捨てる）。タブ 1 の Noah とは、別の `WKWebView` にする。開く先のホストは、定数 1 つに置く（試す時に、手元の Worker へ向けられるように）。
6. **条件。** `Conditions.swift`。設計書 6 章の表のとおり。条件が変わるたびに、状態の関数に渡す。
7. **3 分の数え。** `IdleWatcher.swift`。設計書 5 章の 1〜6 のとおり。自動ロックを止めるのは、スイッチがオンで、条件がそろっている間だけ。
8. **共有中の画面。** `SharingScreen.swift`。設計書 8 章のとおり。**明るさを戻す 4 つの場面を、全部作る。** 始まる時の注意の文を 5 秒出す。
9. **通知。** `Invites.swift`。設計書 7 章のとおり。N1（離れた直後）・N3（充電の合図の App Intent）・N4（決めた時刻）・N2（裏の時間）。出す・出さないの判定は、1 つの関数にまとめ、手順 2 のテストで確かめる。通知の許可は、はじめの画面の「はじめる」の後に 1 回だけ頼む。
10. **はじめの画面と設定。** 設計書 8 章のとおり。規約へのリンクは `/noah/terms/compute-sharing`（[task 186](186-compute-sharing-terms.md)）。**同意のチェックは、作らない**（指示書の D6）。「はじめる」を押すと、スイッチがオンになる。
11. **本人の確認。** タブ 1 の Noah の画面（回線の案内）で、Noah 用 eSIM の利用権を確かめる。ログインと新規登録の画面は作らない。埋め込みページが `signedOut` を返した時は、タブ 1 へ移す。確認の印（クッキー）が、アプリを閉じた後も残る事を、実機の紙（V6）に入れる。
12. **測定の仕組み（M1〜M3）。** `BackgroundWork.swift`。設計書 10 章のとおり。記録は `measure.log` に 1 行ずつ足す（時刻・仕組みの名前・起きた事・秒・合格の数）。設定の画面に「測定の記録を書き出す」を置く（共有シートで、本人が自分に送れる）。iOS 26 が無い時は、M2 を出さない。
13. **後始末。** 設定の「この端末の登録を消す」は、埋め込みページの外の、今ある画面（`/noah/shared-compute` の端末の一覧の「提供を停止」）を開く。アプリを消した時に残る物が無い事（眠らない設定を持たない事）を README に書く。
14. **本人へ渡す紙。** `docs/noah/compute-pool-iphone-results.md` を作る。中身は 3 つ。(a) 入れ方（Xcode で開く → チームを選ぶ → 実機に入れる）。(b) 設計書 13 章の V1〜V6 を、1 つずつ、押す所・期待する見え方・結果を書く欄、の形にした表。(c) M1〜M3 の測り方と、結果を書く欄。**結果の欄は空のままにする。Codex が埋めない。**
15. **ストアの申告の下書き。** 同じ文書の最後に、プライバシーの表示（集める物: 端末の種類、電源・熱・回線の状態、仕事の時刻、合否）と、審査への説明（何を計算するか、止め方、熱と電池の守り）の下書きを書く。出すかは、本人が決める。
16. 検査を動かす（リポジトリの検査と、`xcodebuild test`）。記録を直す。

## 受け入れ条件

Codex が確かめる物:

- 手順 2 のテストが全部通る（移り方の表の全部の行、数の丸め、通知の決まりの全部の行）。
- シミュレーター向けのビルドが通る（Xcode がある所で）。
- `toolkits/noah-ios-autofill/` に差分が無い。
- 鍵の名前が、設計書 11 章の表と一致する。文言が、設計書 12 章の表と一致する。

本人が実機で確かめる物（紙に書く。Codex は「実機待ち」と報告する）:

- コントロールセンターのスイッチで、オン・オフができる。ロック中にオフにできる。
- アプリを開いたまま 3 分さわらないと、電池でも（残り 50% 以上で）共有が始まり、見本ロット 2 件が合格する。
- 低電力モード・電池 40% 未満・熱い時・Wi-Fi でない時に、共有が始まらない（各 1 回）。
- 共有中にホームへ出ると、5 秒以内に新しい割当を受けなくなる。明るさが元に戻る。
- 充電中にアプリを離れて 60 秒たつと、ロック画面に通知が出る。押すと、アプリが開いて共有が始まる。「今日は出さない」で、次の日まで出ない。
- 2 回目からは、登録し直さず、同じ端末と記録で続く。
- M1〜M3 の結果が、紙の欄に書いてある。

## 止まって報告する時

- 埋め込みページの形（task 187）では足りず、ページの側を直す必要が出た時。
- App Group・コントロール・通知のどれかが、有料の登録が無いと動かないと分かった時（V4）。作れる所まで作り、本人の登録を待つ。

## やらない事

- アプリが自分で前に出る仕組みを探す事・作る事。
- 音・位置・通話の裏の動作を、計算のために使う事。
- 「寝ている間に参加できる」「一晩で〇〇たまる」と、画面や説明に書く事（測るまで）。
- App Store・TestFlight・代替のストアへ出す事。署名の鍵を作る事（AGENTS §6）。
- 文言と数を、設計書と違う物にする事。変えたい時は、報告に書く。
