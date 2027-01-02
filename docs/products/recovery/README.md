# Eve・Noah・Rock の成果物と調査

[保存のタイミングと復元手順](policy.md)

[失っても戻せる（非公開の置き場・鍵の控え・戻す練習の設計書）](design-20270101.md)（2027-01-01 作成、2027-01-02 仕上げ。設計だけで、まだ無い。作業票 479。この設計では、切り替えの後の暗号の控えを、本人の非公開のリポジトリに置く。今は、まだ下の形のままである）

[製品別の記録](../README.md) · [Eve](../eve.md) · [Noah](../noah.md) · [開発と検証](../development.md)

2026年12月29日から2027年1月1日までの復元用索引。基準は [main の取得版](https://github.com/iceiceice999/rock/tree/e4e6024a17d7b3a905fd85554e015fa959f27b90)。まず製品ごとの記録で現在の使い方と未確認事項を読み、該当日の変更から差分と以前の版を開く。

## 作業を再開する

- [2027-01-02 · Eveの音声から作成と指示変更](2027-01-02.md)

- ゲーム制作は [Eve の配信先別ビルド](../eve.md) と [制作画面の追加](https://github.com/iceiceice999/rock/pull/601) を照合する。生成、ブラウザ試験、接続PCでの試験、配信を別々に確認する。
- Support Studio は [設計](../../structure/04-eve-noa-amc-sky.md#eve-support-studio) と [実装と試験](https://github.com/iceiceice999/rock/pull/605) を読む。公開環境の確認は別に行う。
- Noah の検索と Eve の設計に使う調査は [採用した130件の反映](https://github.com/iceiceice999/rock/pull/598) と下の調査資料から辿る。
- [未統合の作業を確認する](pending.md)。後続の変更と取り消しは [変更履歴](../../../CHANGELOG.md) と [決定録](../../structure/07-decisions-from-minutes.md) で確認する。

## 日別の変更（日本時間）

- [2027-01-01 · 9件](2027-01-01.md)
- [2026-12-31 · 88件](2026-12-31.md)
- [2026-12-30 · 40件](2026-12-30.md)
- [2026-12-29 · 339件](2026-12-29.md)

## ファイルを開く

期間中の非マージコミットで変更され、取得版に残るファイル。削除や変更前の内容は日別の差分を参照。会話全文、端末だけの成果物、外部サービスの現状はこの一覧からは確認できない。

- [調査と判断 · 1–250](files-1.md)
- [調査と判断 · 251–500](files-2.md)
- [調査と判断 · 501–750](files-3.md)
- [調査と判断 · 751–1000](files-4.md)
- [調査と判断 · 1001–1126](files-5.md)
- [実装 · 1–250](files-6.md)
- [実装 · 251–438](files-7.md)
- [資料と生成物 · 1–199](files-8.md)
- [検証 · 1–175](files-9.md)

## 以前の Eve の成果物を辿る

- [組み合わせ](../../../data/eve-combinations/) → [検証記録](../../../data/eve-verifications/) → [実行記録](../../../data/eve-runs/)
- 例として [記事](../../../data/eve-runs/a8-20261125/article.md)、[見出し画像](../../../data/eve-runs/a8-20261125/eyecatch.png)、[紹介ページの原型](../../../data/eve-runs/a8-20261125/lp-template.html) を同じ回の記録から開ける。
- [学習済みモデル関連の復元索引](../../../toolkits/eve-model/recovered-20261229/approved-originals/artifact-index.json) で原本の名前・サイズ・照合値を確認する。ソース保存だけでは実機での動作を証明できない。

## 復元用の詳細版

[会話の暗号化ファイル](conversation.fernet) は 1月1日に取得できた質問、回答、訂正と経過を会話別の Markdown にまとめたもの。初回は Codex 15件、ChatGPT 4件。進行中の会話は取得時点まで。個人情報や認証関連の省略、添付・別端末・未取得の会話があるため全文の網羅性は保証しない。

### 復元方法

手元の Python 3 に cryptography を用意し、このフォルダで次を実行する。鍵は別保管。鍵を紛失すると GitHub からは再発行できない。ファイルの中身を照合するだけなら RESTORE=yes を外す。

```sh
RESTORE=yes python3 restore.py /path/to/key conversation.fernet
```

出力先の restored/conversation/README.md から開く。復元した平文を Git に追加しない。過去の版は該当コミットから同じ方法で取り出せる。

## 成果物を復元する

Sites のソースには1ファイル32 MiBまで保存できる。超える場合は暗号化したまま先頭24 MiBを元の名前に、残りを同じ名前に `.part2` を足したファイルに保存する。どちらも32 MiB以内に収める。基本分を単独で取る場合は [前半](deliverables.fernet) と [後半](deliverables.fernet.part2) を同じ場所に置く。コマンドには前半だけを渡す。`restore.py` が結合してから従来と同じ方法で検証する。過去の分割していない版にも同じコマンドを使える。

[基本分](deliverables.fernet) に97ファイル、追加分に37ファイルを収録した。追加分は [1](supplement-1.fernet) · [2](supplement-2.fernet) · [3](supplement-3.fernet) · [4](supplement-4.fernet) · [5](supplement-5.fernet) · [6](supplement-6.fernet)。各ファイルをダウンロードして同じディレクトリに置き、空の作業場所で一度だけ実行する。

```sh
RESTORE=yes python3 restore.py /path/to/key *.fernet
```

基本分の manifest.json は初回選別時の表。追加分の inventory.json で上書きされた収録先と SHA-256 を確認する。大容量の外部資料集4本は照合値と原本の場所のみ。非公開情報を含む資料や見つからなかったファイルも未収録。受領したデータやプログラムは内容を確認してから使用する。

会話はゲーム制作画面の参照先を調べた記録を追加し、Codex 16件・ChatGPT 4件。終了を確認したモデル評価は最終回答を含む。作業中の記録は後続の保存で更新する。

## 2027年1月1日　制作画面とゲームの取得版

[復元用ファイル](studio-20270101-0849.fernet)には、[Support Studio](https://github.com/iceiceice999/rock/pull/607) と [7種類のゲーム制作](https://github.com/iceiceice999/rock/pull/614) の画面、見本、実行用ファイルを合わせて6件収録。展開先の inventory.json で個別ファイルの SHA-256 を確認する。各配信先の試験条件は[当日の記録](2027-01-01.md)を参照。取得時点のファイルと本番配信版の一致は未確認。

[同日の設計資料と添付図](design-20270101-0904.fernet)は設計段階の記録。実装・配信・実機検証は別途確認する。

## 2027年1月1日　09時11分の追記

[比較実験と会話の取得版](research-20270101-0911.fernet)に実験コード、検証資料、比較画面と会話の追加分を収録。展開後に README.md で採点と判定の区別を確認する。

[Support Studio の更新版](studio-20270101-0931.fernet)は2027年1月1日の完了回答に添付された版。以前の版も保持している。

[ゲーム制作の追加資料](game-20270101-0940.fernet)は取得版の復元用。展開後に inventory.json の照合値を確認する。

[調査資料の追記](research-20270101-0941.fernet)は取得版の復元用。展開後に inventory.json の照合値を確認する。

[7種類のゲームの更新版](game-20270101-0950.fernet)は取得版の復元用。展開後に inventory.json の照合値を確認する。

[7種類のゲームを試せるHTML](game-20270101-1000.fernet)は取得版の復元用。展開後に inventory.json の照合値を確認する。

[ゲーム7種類の更新版と確認資料](screens-20270101-1010.fernet)は取得版の復元用。展開後に inventory.json の照合値を確認する。

[試用画面の確認資料](screens-20270101-1013.fernet)は取得版の復元用。展開後に inventory.json の照合値を確認する。

[起動用ファイルと試験資料](game-20270101-1020.fernet)は取得版の復元用。展開後に inventory.json の照合値を確認する。

[調査と試用画面の途中版](research-20270101-1040.fernet)は取得版の復元用。展開後に inventory.json の照合値を確認する。

[調査資料の更新分](research-20270101-1050.fernet)は 1040 版に重ねて復元する。

[検収設計と試作の復元用ファイル](eve-jev-20270101-1530.fernet)を復元して確認する。

[Eveの11項目を再検証した記録](eve-validation-20270101-1540.fernet)を復元して確認する。

[潮待ちの試遊・研究資料](shiomachi-20270101-1550.fernet)と .fernet.part2 を同じフォルダに置いて復元する。

[追加回収したEveの資料と検収設計](eve-supplement-20270101-1555.fernet)を復元して確認する。

[潮待ちの広告と模擬決済資料](shiomachi-commerce-20270101-1618.fernet)と[Eveの検収資料](eve-verifier-20270101-1618.fernet)を追加。

[Eveの配布先別ゲームと検証資料](eve-platform-releases-20270101-1635.fernet)を復元して確認する。

[Eve検収の更新版と再現実験](eve-verifier-20270101-1638.fernet)を復元して確認する。

[Eveゲームの模擬障害からの復旧記録](eve-game-recovery-20270101-1645.fernet)と[Eve検収の補足実装](eve-verifier-tools-20270101-1645.fernet)を追加。

[潮待ち用に生成した音声の元データ](shiomachi-audio-source-20270101-1655.fernet)と[Eve検収の確認記録](eve-review-20270101-1655.fernet)を追加。

[Eveの検収・再現実験の更新](eve-verifier-20270101-1708.fernet)と[配布先別の復旧試験結果](eve-platform-results-20270101-1708.fernet)を追加。

[Eve検収の研究・設計・試作の更新](eve-verifier-20270101-1750.fernet)を復元して確認する。

[Eve検収の研究・設計・試作の更新](eve-verifier-20270101-1800.fernet)を復元して確認する。

[Eveの試遊版と配布先別の検証メモ](eve-live-trials-20270101-1810.fernet)を追加。

[Eveに絞った引き継ぎ資料](eve-only-handoff-20270101-1820.fernet)と[Eveの検収ラボ最終版](eve-verifier-final-20270101-1820.fernet)を追加。

[Eveの匿名比較試験用の画面](eve-anonymous-pilot-20270101-1830.fernet)と[EveのTelegram試遊デモ](eve-telegram-demo-20270101-1830.fernet)を追加。

[Eve匿名比較試験の手順と判断基準](eve-pilot-method-20270101-1840.fernet)を追加。

[Eveの画面確認](eve-ui-verification-20270101-1850.fernet)と[EveのTelegramソース](eve-telegram-source-20270101-1850.fernet)を追加。

[Eveの新しい11本の実装・調査・検証](eve-eleven-20270101-1900.fernet)を復元して確認する。

[Eve試遊版の配布ファイル](eve-platform-package-20270101-1910.fernet)と[11本の端末対応資料](eve-eleven-device-20270101-1910.fernet)を追加。

[Eveの11本の画面更新](eve-eleven-ui-20270101-1920.fernet)を復元して確認する。

[Eveの移植・Telegram・11本の更新](eve-port-and-integration-20270101-1930.fernet)を復元して確認する。

[Eveの11本の更新](eve-eleven-release-20270101-1940.fernet)と[Telegramの検証手順](eve-telegram-verification-20270101-1940.fernet)を追加。

[Eveの11本の更新](eve-eleven-release-20270101-1950.fernet)と[TelegramとEve検収の検証記録](eve-telegram-lab-20270101-1950.fernet)を追加。

[Eve移植のビルド更新](eve-port-builds-20270101-2000.fernet)を復元して確認する。

[Eveの機能監査と検収研究](eve-audit-study-20270101-2010.fernet)を追加。

[Eveの検収研究一式](eve-study-20270101-2020.fernet)を復元して確認する。

[Eveの研究報告と検証パッケージ](eve-paper-20270101-2030.fernet)を追加。

[Eveの移植と11本の対象内パッチ](eve-port-patch-20270101-2040.fernet)と[Eve検収の最終研究資料](eve-study-final-20270101-2040.fernet)を追加。

[EveとTelegramの検査記録](eve-validation-20270101-2100.fernet)を追加。

[Eve本番画面と移植の検証記録](eve-production-qa-20270101-2110.fernet)を復元して確認する。

[Eve v478の公開記録](eve-release-v478-20270101-2140.fernet)を復元して確認する。

[Eve v478の公開確認と配信データ照合](eve-v478-verification-20270101-2150.fernet)を復元して確認する。

[Eveの公開試験の検査記録](eve-public-check-20270101-2320.fernet)を追加。

[Eveの公開経路の検証記録](eve-public-check-20270101-2330.fernet)を復元して確認する。

[Eveの公開経路の対処と検査](eve-route-check-20270101-2340.fernet)を追加。

[Eveの公開経路の応答測定と再現資料](eve-public-security-20270102-0010.fernet)を追加。

[Eve公開試験の再現スクリプト](eve-release-procedure-20270102-0030.fernet)を復元して確認する。

[Eve公開試験の再現スクリプト](eve-release-procedure-20270102-0040.fernet)を復元して確認する。

[Eve v483の公開画面検査](eve-v483-check-20270102-0100.fernet)を追加。

[Eve v483の本番確認集計](eve-v483-smoke-20270102-0110.fernet)を復元して確認する。

[Eve v483の検査報告](eve-v483-summary-20270102-0130.fernet)を追加。

[Eveの公開準備手順](eve-ready-procedure-20270102-0140.fernet)を復元して確認する。

[Eveの入力欄の受け入れ検証](eve-input-ready-20270102-0150.fernet)を復元して確認する。

[Eve入力欄の受け入れ検査](eve-ready-acceptance-20270102-0205.fernet)と[Eveガードレール研究設計](eve-guardrails-design-20270102-0205.fernet)を追加。

[Eveガードレール研究設計](eve-guardrails-design-20270102-0210.fernet)を追加。

[Eveガードレール研究資料](eve-guardrails-research-20270102-0220.fernet)を追加。

[Eveの研究設計と公開手順の追加](eve-design-procedure-20270102-0230.fernet)を復元して確認する。

[Eveの公開評価資料と再計算](eve-benchmark-analysis-20270102-0240.fernet)を復元して確認する。

[Eveの判定方法と研究設計](eve-guardrails-decisions-20270102-0250.fernet)を追加。

[Eveガードレールの評価監査](eve-guardrails-audit-20270102-0300.fernet)を復元して確認する。

[Eveガードレールの比較と独立照合](eve-guardrails-verification-20270102-0310.fernet)を復元して確認する。

[Eveガードレールの再発確認と独立検証](eve-guardrails-recurrence-20270102-0320.fernet)を追加。

[Eveガードレールの主要検証と草稿](eve-guardrails-core-20270102-0330.fernet)を復元して確認する。

[Eveガードレールの訂正評価と追加草稿](eve-guardrails-feedback-20270102-0340.fernet)を復元して確認する。

[Eveガードレールの評価と学習設計](eve-guardrails-training-20270102-0350.fernet)を追加。

[Eveガードレールの試験順序と事例](eve-guardrails-order-20270102-0400.fernet)を復元して確認する。

[Noah公開画面の未ログイン確認](noah-signed-out-evidence-20270102-0405.fernet)を復元して確認する。

[Eveの独立採点と評価資料](eve-guardrails-review-20270102-0410.fernet)を復元して確認する。

[Noah公開画面の確認資料追加分](noah-signed-out-evidence-20270102-0410.fernet)を復元して確認する。

[Eveガードレールの対応比較と再採点](eve-guardrails-paired-20270102-0420.fernet)を追加。

[Noahの検証専用ブラウザーでの確認](noah-browser-synthetic-1280-20270102-0420.fernet)を復元して確認する。

[Noahの検証専用ブラウザーでの確認](noah-browser-synthetic-390-20270102-0420.fernet)を復元して確認する。

[Eveガードレールの厳密な採点と再現資料](eve-guardrails-strict-20270102-0430.fernet)を復元して確認する。

[Noah公開画面の検証結果と再試験](noah-validation-20270102-0430.fernet)を復元して確認する。

[Eveの報告書草稿と再現資料](eve-guardrails-report-20270102-0440.fernet)を復元して確認する。

[Noah公開画面の再試験](noah-validation-repeat-20270102-0440.fernet)を復元して確認する。

[Eveの作業ノート配布キットと研究資料](eve-note-kit-and-study-20270102-0445.fernet)を復元して確認する。

[Eve研究資料の検証](eve-study-validation-20270102-0450.fernet)を追加。

[Eveの研究PDFと再現試験](eve-study-reproduction-20270102-0500.fernet)を復元して確認する。

[Eveの出典と研究資料の確認](eve-study-source-audit-20270102-0510.fernet)を追加。

[Eveの比較監査と集計](eve-study-paired-audit-20270102-0520.fernet)を復元して確認する。

[Eveの検査役の評価と改訂PDF](eve-study-gate-audit-20270102-0530.fernet)を復元して確認する。

[Eveの確認手順と改訂PDF](eve-study-quorum-20270102-0540.fernet)を復元して確認する。

[Eveの改訂研究PDFと出典](eve-study-revised-20270102-1130.fernet)を追加。

[Eveの採点・確認用の追加資料](eve-study-qa-20270102-1135.fernet)を復元して確認する。

[Eveの再現資料と照合](eve-study-reproducibility-20270102-1140.fernet)を復元して確認する。

[Eveの対話設計と根拠](eve-study-dialogue-20270102-1150.fernet)を復元して確認する。

[Eveの対話での判断と出典](eve-dialogue-stance-20270102-1200.fernet)を追加。

[Eveの研究の成果物と完了記録](eve-research-delivery-20270102-1210.fernet)を復元して確認する。

[Eve実装とゲーム再調査の進捗](eve-implementation-and-game-research-20270102-1245.fernet)を復元して確認する。

[Eveの実装手順](eve-implementation-flow-20270102-1250.fernet)を追加。

[EveガードレールとTelegramの実装途中版](eve-implementation-checkpoint-20270102-1310.fernet)を復元して確認する。

[Eveのゲーム広告の再計算試作](eve-game-recalculation-20270102-1315.fernet)を復元して確認する。

[Eve実装の再実行と連携確認](eve-implementation-replay-20270102-1350.fernet)を追加。

[Eve実装・Telegram・ゲーム試算の途中版](eve-implementation-and-games-checkpoint-20270102-1400.fernet)を復元して確認する。

[Eve実装とゲーム試算の確認](eve-implementation-and-game-qa-20270102-1450.fernet)を追加。

[Eveの実装用パッチと検証資料](eve-implementation-delivery-20270102-1515.fernet)を復元して確認する。

[ゲーム試算とTelegramの照合記録](eve-games-and-telegram-reference-20270102-1518.fernet)を追加。

[Eve実装の監査と検証](eve-implementation-pr-audit-20270102-1532.fernet)を追加。

[ゲーム試算試験とTelegram公開記録](eve-game-qa-and-release-20270102-1535.fernet)を復元して確認する。

[Eve実装の検収とCI記録](eve-implementation-qa-20270102-1558.fernet)を復元して確認する。

[ゲーム試算とEve実装の検査資料](eve-game-and-guardrails-tests-20270102-1601.fernet)を復元して確認する。

[Eveの6配信先ゲームと実装資料](eve-six-games-and-implementation-20270102-1633.fernet)を復元して確認する。

[Eveの6配信先ゲームの成果物ページ](eve-six-games-index-20270102-1636.fernet)を復元して確認する。

[Eve Deskの配布物と検証記録](eve-desk-delivery-20270102-1749.fernet)を復元して確認する。

[Eveの収益化と事業調査の途中版](eve-income-research-20270102-1827.fernet)を復元して確認する。

[Eve収益化の調査と実装確認](eve-income-research-checkpoint-20270102-1850.fernet)を追加。

[Eve収益化の実装と検証資料](eve-income-qa-20270102-1907.fernet)を復元して確認する。

[Eve収益化の調査と検証](eve-income-validation-20270102-1933.fernet)を追加。

[Eveの媒体審査の実装とテスト](eve-media-review-checkpoint-20270102-1936.fernet)を復元して確認する。

[Eveの作品運用・分配設計と検証](eve-income-checkpoint-20270102-2030.fernet)を追加。

[Eveの作品運用・媒体検証の続き](eve-income-review-20270102-2110.fernet)を復元して確認する。

[Eveの調査資料と作品運用の更新](eve-income-and-media-sources-20270102-2121.fernet)を復元して確認する。

[Eve収益設計調査の完了記録](eve-income-promises-completion-20270102-2132.fernet)を追加。

[Eve収益設計の完成報告と付録](eve-income-promises-notion-20270102.fernet)を復元して確認する。

[Eve作品運用と媒体調査の更新](eve-creator-operations-20270102-2147.fernet)を復元して確認する。

[Eve作品運用の画面試験](eve-creator-ui-qa-20270102-2157.fernet)を復元して確認する。

[Eve作品運用の画面検証](eve-creator-browser-validation-20270102-2207.fernet)を復元して確認する。

[Eve公開画面と事前検証](eve-release-verification-20270102-2217.fernet)を復元して確認する。

[Eve公開版v494の未ログイン確認](eve-public-v494-checkpoint-20270102-2227.fernet)を復元して確認する。

[Eve v494の確認結果と画像照合一覧](eve-v494-check-manifest-20270102-2237.fernet)を復元して確認する。

[Eve v494の1280px検証用ブラウザー画面](eve-v494-page-1280-browser-20270102-2237.fernet)を復元して確認する。

[Eve v494の1280px未ログイン画面](eve-v494-page-1280-signed-out-20270102-2237.fernet)を復元して確認する。

[Eve v494の390px検証用ブラウザー画面](eve-v494-page-390-browser-20270102-2237.fernet)を復元して確認する。

[Eve v494の合成入力試験](eve-v494-synthetic-ui-20270102-2247.fernet)を復元して確認する。

[Eveの事業判断・原典・収支試算](eve-business-economics-20270102-2259.fernet)を復元して確認する。
