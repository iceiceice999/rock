# 183 — Windows の参加アプリ（通知領域のスイッチ・電源につないでいる間は、蓋を閉じても眠らない）

進め方は [Codex への指示書](../../docs/noah/compute-pool-codex-playbook-20261205.md) の 9 章。止まる条件は 6 章。設計は [第 2 段の設計書](../../docs/noah/compute-pool-always-on-20261205.md) の 7.3・7.8。**[task 174](174-compute-pool-mac.md)（Mac）の後に作り、同じ作りを写します。** この作業票には、Mac と違う所だけを書きます。

## 目的

Windows で、みんなの計算に参加するアプリを作る。通知領域のスイッチで許可する。電源につないでいて、3 分さわっていない時に計算する。電源につないでいる間は、蓋を閉じても眠らせない。

## 本人の言葉（2026-12-05 16:46）

「バッググラウンドでできるようにして欲しいどの端末も」「iphone以外で端末閉じててもmacのように眠らせないことができたらそれ一択で」。同意は「規約に含める」（17:38）。


## 2026-12-05 夜に変わった前提（この作業票を始める前に読む）

- **本人の確認は、Noah 用 eSIM の利用権で行います**（[07](../../docs/structure/07-decisions-from-minutes.md) の 2026-12-05「Noahの利用者向けログイン・新規登録の入口を廃止」）。ログインと新規登録の画面は、ありません。この作業票の「サインイン」は、全部「Noah 用 eSIM の接続の確認（アプリの中の Noah の画面の、回線の案内）」と読み替えます。埋め込みページは、確認できない時に `signedOut` を返します。
- **同意は、「同意して参加する」を押した時に成り立ちます**（[task 186](186-compute-sharing-terms.md)。[規約](../../docs/noah/terms-compute-sharing.md) の 2 の 1）。アプリのはじめの画面のボタンは「同意して参加する」にし、すぐ上に 1 文「参加すると、計算共有の規約に沿って、この端末の計算を貸します。いつでも止められます。」と、規約へのリンクを置きます。チェックの欄は作りません。
- **埋め込みページは、自分で戻ります**（[iPhone の設計書 3 章](../../docs/noah/compute-pool-iphone-app-20261205.md) の「自分で戻る」）。殻は、`error`・`closed`・`rest`・`signedOut` を受けたら待ち、`idle` を受けたら、条件がそろっていれば `start` を送り直します。`start` を何度も送りません。

## 今の状態（2026-12-05 に確かめた）

Windows には、参加の方法がブラウザーしかありません（画面を開いて、見えている間だけ）。

## Mac と違う所

| 事 | Mac（task 174） | Windows（この作業票） |
| --- | --- | --- |
| 作る言葉と形 | Swift。メニューバー | C#（.NET 8）。通知領域のアイコン |
| アプリの中のブラウザー | `WKWebView` | WebView2。埋め込みページ（`?app=windows&v=<版>`）。端末の種類は `browser` |
| さわらない時間 | `CGEventSource` | `GetLastInputInfo` |
| 計算中に眠らせない | IOKit の宣言 | `SetThreadExecutionState(ES_CONTINUOUS \| ES_SYSTEM_REQUIRED)`。止める時は `ES_CONTINUOUS` だけで呼び直す |
| 蓋を閉じても眠らせない | 助手が `pmset -a disablesleep` | 助手が、**電源につないだ時の**「蓋を閉じた時の動作」を 0（何もしない）にする: `powercfg -setacvalueindex SCHEME_CURRENT SUB_BUTTONS LIDACTION 0` の後に `powercfg -SetActive SCHEME_CURRENT`。**電池の時の値（`-setdcvalueindex`）は、さわらない** |
| 元に戻す | `disablesleep 0` | 変える前の値を読んで保存し（`powercfg -q SCHEME_CURRENT SUB_BUTTONS LIDACTION`）、その値に戻す |
| 電源の変化 | IOKit の知らせ | `SystemEvents.PowerModeChanged` と `GetSystemPowerStatus` |
| 熱 | `ProcessInfo.thermalState` | 決まった取り方が無い（未確認）。取れない機種では、続けて動いた時間の上限（候補: 4 時間で 30 分休む）で守る。数は `sharing-rules.json` に足さず、コードに「候補」と書いて、報告に入れる |
| 助手の入れ方 | `SMAppService` | 入れる時に 1 回、管理者の許可（UAC）。助手は Windows のサービス |

**電池の時の値をさわらないので、電源を抜いて蓋を閉じると、今までどおり眠ります。** これが、かばんの中で熱くなる事故の守りです。

## 先に読むファイル（この順）

1. [task 174](174-compute-pool-mac.md)（全部）と、そこで作った `toolkits/noah-compute-mac/` の `SharingState`・`SharingRules`・`HelperWatchdog` とテスト。
2. [第 2 段の設計書](../../docs/noah/compute-pool-always-on-20261205.md) の 7.3・7.8・17 章（`LIDACTION` の出典、新しい待機の方式の注意）。
3. [task 187](187-compute-sharing-embed-and-rules.md)。

## 触ってよい所・触らない所

- 触ってよい: `toolkits/noah-compute-windows/`（新しく作る。この中だけ）、`docs/noah/compute-pool-windows-results.md`（新しく作る）、記録の 3 つ、`data/repository-map.json`（検査が求める時だけ）。
- 触らない: サーバーのコード。Mac のアプリ。

## 手順

1. `toolkits/noah-compute-windows/` に、.NET 8 の解を作る。的は 3 つ。アプリ（通知領域）、助手（サービス）、テスト。
2. 画面の無い部分（状態の移り方・数の丸め・助手の見張り）を、Mac と同じ表・同じテストの中身で書く。テストは `dotnet test` で動く。**.NET の SDK が入っている所なら、Windows でなくても、このテストは動かせます。動かして、結果を報告に書きます。**
3. 通知領域のアイコンとメニュー。中身は、Mac の手順 3 と同じ（スイッチ・状態・数・Noah を開く・ログイン時に開く・アンインストール）。
4. WebView2 で埋め込みページを開く。`start`・`stop` は `ExecuteScriptAsync`。状態は、ページが出す `noah-pool-embed` の出来事を、最初に入れる短いスクリプトで `window.chrome.webview.postMessage` へ渡して受ける（埋め込みページの側は変えない）。受けた JSON は、形を確かめてから使う。
5. 助手（サービス）。受ける命令は「蓋の動作を 0 にする・元に戻す」と「合図」の 2 つだけ。起動した時は、必ず元に戻す。合図が 30 秒来なければ、自分で元に戻す。保存した元の値が無い時は、何もしない（勝手な値を書かない）。命令を受ける口は、同じ機械の中の、このアプリからだけ使えるようにする。
6. 条件と、眠りを止めてよい時の決まりは、Mac の手順 5 の 6・手順 6 と同じ。
7. 新しい待機の方式（Modern Standby）の機種で、蓋を閉じた後も通信と計算が続くかは、実機でしか分かりません。`powercfg /a` の読み方と確かめ方を、紙に書く。続かない機種では、「蓋を開けたまま」を案内する文を出せるようにする（本人が設定で選ぶ）。
8. はじめの画面・最低の版・アンインストールは、Mac の手順 8〜10 と同じ（アンインストールでは、蓋の動作を元の値に戻してから、サービスを外す）。
9. 本人へ渡す紙 `docs/noah/compute-pool-windows-results.md`。入れ方、下の実機の表、配る時の手順（署名の証明書は本人）、測る事。**結果の欄は空のままにする。**
10. 検査を動かす。記録を直す。

## 受け入れ条件

Codex が確かめる物:

- 手順 2 のテストが全部通る（.NET の SDK がある所で）。SDK が無い時は「SDK 待ち」と報告する。
- 助手のコードに、`powercfg` の上の 3 つの形のほかに、動かすコマンドが無い。`-setdcvalueindex` が、コードのどこにも無い。

本人が実機で確かめる物（紙に書く。Codex は「実機待ち」と報告する）:

- オンから、3 分さわらないと共有が始まり、見本ロット 2 件が合格する。
- 電源につないで蓋を閉じた後も、次のロットが合格する（続かない機種は、その事と `powercfg /a` の出力を書く）。
- 電源を抜いて蓋を閉じると、今までどおり眠る。電源を抜いてから計算が止まるまでの秒を、3 回書く。
- オフとアンインストールの後、蓋の動作の値が、入れる前と同じ。
- アプリを強制終了した後、眠らない宣言が残っていない（`powercfg /requests`）。60 秒以内に、蓋の動作が元に戻る。
- 2 回目からは、登録し直さず、同じ端末と記録で続く。

## やらない事

- 電池の時の設定を変える事。
- 署名の証明書を作る事、配る事（AGENTS §6）。
- 電源の設定の、蓋の動作のほかの項目を変える事。
