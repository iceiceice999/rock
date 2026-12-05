# 172 — みんなの計算に、Androidアプリで参加する

2026-12-04 に入れた[みんなの計算](../../docs/noah/compute-pool-design.md)の新しい手順（ロットの配布・2台一致の検収・見本ロット・計算枠）に、既存のAndroidアプリ（`toolkits/noah-shared-android/`）を対応させる。
決定: [07](../../docs/structure/07-decisions-from-minutes.md) の 2026-12-04「みんなの計算」。仕様は [docs/services/noah-compute-pool.md](../../docs/services/noah-compute-pool.md)。

## 今の状態

アプリは前の参加型計算の手順（4 秒の割当、話題分類と Eve の工程、毎回クラウドが計算し直す検収）のまま動く。新しい手順では、Android の Chrome で `/noah/shared-compute` を開いて参加できる（画面を開いている間だけ）。アプリからは参加できない。

## やる事（1 つずつ、できた・できないを書く）

1. 端末の登録を、新しい API（`POST /api/noah/shared-compute/pool` の `enroll`、`kind: "android"`）で行う。トークンはアプリの安全な保存場所（Android Keystore で暗号化）に置き、画面とログに出さない。
2. 作業ループは `public/noah-shared-compute/pool-loop.mjs` と同じ決まりにする（サーバーの時計で期限を直す、合わない版の仕事は返す、`quarantinedUntil`・`closing` で止まる、3 回続けて実行できなければ止まる）。
3. 2 つの固定プログラム（`eve-agents.mjs`・`pool-programs.mjs`）を、SHA-256 を確かめてから WebView の中の Worker で動かす。1 ロットごとに Worker を作り直し、時間の上限で止める。
4. 参加の条件: 充電中、使い放題の回線（従量制でない Wi-Fi）、温度が高くない。WorkManager の条件と、前面サービスの 24 時間 6 時間の上限（Android 15 以降の `dataSync` など）を守り、上限が近づいたら止める。
5. 画面: 参加中・合格の数・休みの期限・「参加をやめる」。やめたら登録を止める（`revoke`）。

## 受け入れ条件

- 本人の Android 実機 1 台と、Mac の参加プログラム 1 台で、別のアカウントの依頼（Eve 10 ロット・署名づくり 2 ロット）を 2 台一致で全部合格させる。
- 電池で動かした時・従量制の回線の時・前面サービスの上限の時に、新しい割当を受けない（各 3 回）。
- 偽の結果を返すように作った版を入れると、見本ロットか食い違いで不合格になり、休みに入る。
- 結果を `docs/noah/` に 1 本で置く。機種、Android の版、日時、消費電力と通信量の目安を書く。

## その後に本人が決める事（この task では決めない）

- アプリを Play に出すか（AGENTS.md §6。本人の明示の許可が要る）。
- 寝ている間（充電中・Wi-Fi）の参加を、既定で入れるか。
