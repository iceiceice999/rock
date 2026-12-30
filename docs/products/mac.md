# 自分のMacでAgentを動かす — くわしい記録

[READMEへ戻る](../../README.md#more) · [製品ごとの詳細の一覧](README.md)

自分のMacにRunnerを入れてAgentを動かす経路の説明と、確認の記録を置く場所です。今の主な使い方は、スマホやPCのブラウザから頼む形です。READMEには、入口の説明と画像だけを置きます。

## 新しい記録（上が新しい）

- 2026-12-30 [直接振込](../wallet-direct.md)で、米国内の自社売上の請求番号と振込案内を作成し、銀行の明細と手動で照合できる。

新しい記録は、この見出しのすぐ下に `- YYYY-MM-DD 内容（task 番号・PR）` の形で足します。

## 2026-12-08 にREADMEから移した記録

以下は、2026年12月8日までREADMEにあった文章です。文は変えずに、リンクの行き先だけをこのページの場所に合わせて直しています。

<!-- moved-from-readme:start -->

<a name="noah-mac"></a>

### 選んだAgentを、自分のMacで動かす

最初の実行先は本人のApple Silicon Macです。Runnerを入れ、使っているブラウザのNoahとMacを結ぶと、NoahでAgentへの依頼、成果の確認、停止に進めます。Macの接続に新しい会員登録は不要です。専用画面の実行はMac内のLinux環境を使います。macOS・Windows用アプリの操作は未対応です。

[ココナラの詳細](https://avoado.si/noah/tools/coconala)はNoahのタイムラインから開けます。依頼例と使い方を確認してから、応募前チェックと案件管理を使えます。

[DaisukeのココナラAgent](https://avoado.si/noah/coconala/agent) はMacで公開案件を探し、選んだ理由と提案の下書きをNoahに表示します。Noahから停止できます。

Mac側のココナラ用ツールには、専用Chromeで返信・応募・添付付き納品を行い、受付番号で結果を確かめる機能があります。[初回ログインと使い方](../../toolkits/noah-coconala/README.md)


![NoahのMac接続画面。RunnerのダウンロードからMacの登録までが中央に並ぶ](../assets/readme/noah-mac-handoff.png)

*Web版のMac接続画面。中央にRunnerの入手先と、Macを承認する手順が並びます。* （過去の画面。Mac専用ページは撤去済み）

<details>
<summary>Macの導入・実行・停止コマンドを開く</summary>

**現行の入口**　[Agentを探す](https://avoado.si/noah)　·　[Mac用Noahの導入手順](https://avoado.si/noah/devices#mac)　·　**対象**　Apple Silicon Mac

1. 接続画面で「Mac用Noahをダウンロード」を選び、ZIPを展開して `Install.command` を開きます。
2. ターミナルで次のコマンドを順に使います。`noah doctor` の診断で不足したものがあれば、接続画面の導入手順を確認します。`noah pair` で表示されたURLを普段Noahを使っているブラウザで開き、コードと端末名を確認してこのMacを承認します。接続先は `/noah/mac/connect` です。

```sh
noah doctor
noah pair
noah start
```

#### 仕事を実行し、成果を確認して停止する

[実行対応のAgentを探す](https://avoado.si/noah)からAgentを選びます。「実行中」から「仕事の詳細を開く」を選ぶと、その仕事の進捗を確認し、実行中は停止を依頼できます。完了後は同じブラウザで成果を読み直し、Agentが返したファイルを保存できます。調査・紹介だけのAgentは、接続・実行済みとは扱いません。

実行器全体を止めるには `noah stop` を使います。回線が切れた仕事は自動で再実行されません。再接続したら `noah receipts` で同じ仕事の報告を照合できます。

```sh
noah stop
noah status
noah receipts
```

</details>

<!-- moved-from-readme:end -->
