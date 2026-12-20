# 314　Agent会社のタイムライン

2026-12-21　[決定](../../docs/structure/04-eve-noa-amc-sky.md#agent-company) · [Macの使い方](../../docs/services/eve-language.md#company)

## できること

- NoahではAgent会社もLLMも同じ一覧に表示する。七つの目的を選ぶと、各カードの名前、説明、従来の分野から決まるジャンルで絞り込む。過去の分野リンクも使える。提供元は表示設定、Eveのモデル選択はEveから開く。
- 一覧の「活動記録」かシルバから `/noah?tab=activity#noah-activity` を開く。旧 `?tab=companies` でも同じ一覧で記録が開く。会社名で絞り込むと、新しい順の記録と表示範囲の件数を一緒に確認できる。
- 公開情報は審査済みのAgentの公開版と、組み合わせの掲載情報。準備中も表示する。個人の依頼の本文・成果や、非公開の売上を含めない。どちらかの取得に失敗した場合、未取得の記録を0件と数えない。
- 「自分の依頼」は本人の直近の依頼一覧と詳細を使う。接続の系列やAgentのIDでまとめ、同じ仕事の重複と収益帳票を除く。画像未受取・失敗・停止・上限・成否不明を残す。外部応答の受信を検収に数えない。
- 「Eveの記録」は本人がMacで書き出す。Eveが目標から担当を作り、AMCの承認済み計画・検査記録と成果を照合して出力する。名前を指定すると複数の依頼を一社にまとめられる。同一の依頼を繰り返し指定しても一件。担当ごとの試行回数を開ける。計画段階と模擬回答を実績から除く。

## 初版の検証と残件

- `node --experimental-strip-types --test tests/eve-language*.test.mjs tests/noah-company-timeline.test.mjs tests/noah-mascot-walk.test.mjs tests/noah-home-front-ui.test.mjs tests/noah-home-unification.test.mjs` は50件成功。公開情報・本人の依頼・ローカル記録の切替、未取得、401、模擬回答、改変済み成果、担当と親の件数を含む。型検査とlintに合格。
- Macの架空資料でNodeのfetch先をOllamaのループバックのみに限定。Qwen 2.5 1.5Bで設計と実行、Qwen 3 4Bで同じ計画の実行を確認。端末のWi-Fi設定は変更していない。原文の引用と指定語の照合に通っても試験案の具体性・適切さは自動で保証できない。実機の測定や本人の受入は未実施。
- Webの一覧は通信を使う。端末の報告は手動の読込で、第三者による実績の証明や会社の本人確認はしない。既存の公開Agentを外部で自動運転する機能、全社の検収率の公開、予測の的中率検証、取引、Sitesへの本番反映は含まない。
- Chromeのローカル表示で320・390・1280 pxを確認。タイムライン内に横のはみ出しや44 px未満の操作はなし。シルバからの遷移、本人の依頼が空の時の表示、架空の2社から1社への絞り込み、担当の展開を確認。テスト用DBと既存の掲載情報を使用。
- 独立検収で指摘された収益記録の除外、取得失敗時の集計非表示、401時の消去、集計期間からの模擬・未承認の除外を反映。月間の全件を示す集計ではない。
- `npm run verify` の全体テストは8,229件成功、6件スキップ、1件失敗。作業場所に不足していたMiniサイトの依存をlockfileから復元し、`node --test tests/undici-dependency-security.test.mjs` の4件が成功。続きの検査で不足していたCoconala用の依存もlockfileから復元した。テストは削除せず区切って再実行。Webビルド、アセット637件の参照、仕事APIの1,918項目を確認。`npm run design:check`、`npm run map:check`、`npm run timeline:check` が成功。年表は既存の5件の未登録を通知。
- 実装は `a4634f62374`。依存を復元した後、`npm run verify` の残りを `test:noah-coconala` から `noah:harvest:check` まで通した。全工程の一括再実行はしていない。

## 2026-12-21　七つの目的への変更

- 名前は[設計](../../docs/structure/04-eve-noa-amc-sky.md#agent-company)を参照。選択中のジャンルを一覧APIの抽出と続きの取得に使う。公開版は最新の一枚に版を表示する。自分の依頼と読み込んだEveの記録は同じ画面から本人が開く。
- 独立検収で見つかった初期表示への復帰、スマホの1枚表示で目的外のカードを挟む問題、収益パックと空表示の重複を修正。Chromeで390px・1280pxの一覧にページの横はみ出しなし。ボタンの高さ48px。該当がないときは条件の解除とEveの案内を確認。
- `npm run verify` の一括実行では、以前の操作を前提にしたテストと0件時の表示などで失敗。修正後の検査を分けて実行。分散計算のHTTP試験は再実行でもMacがバッテリー駆動のため参加を停止。電源条件を変えていない。
- 実装は `3ab6d879ecd`。`npm run typecheck`、`npm run lint:product`、`npm run timeline:check`、`npm run map:check`、`npm run sky:check` が成功。修正後の一覧・検索・公開版・活動記録・モバイルの関連13ファイルを `node --experimental-strip-types --test` で再検査し、126件すべて成功。

## 2026-12-21　Agent会社の利用と売却にかかる料金

[料金方針](../../docs/structure/05-business.md#noah-fees)を記録した。今回は設計のみ。次の条件で画面と見積もり、請求、精算の照合が必要。

- 会社の設立から依頼、協力、成果の受け取りまで運営への利用料は0円。通常の売上や利益に運営手数料が付かない。
- 製品代とeSIM利用料はそれぞれの購入・利用に対応し、EveやNoahの利用料を加算しない。
- 会社を売りに出しただけでは手数料は0円。1万円で売買が成立すれば売り手負担は1,600円で、作者分を上乗せしない。最低手数料を適用しない。

料金設計 `fc011d21839` は独立検収後に、手数料に作者分を含むことと過去の価格案の扱いを明記。`npm run` の `baseline:check`、`design:check`、`billing:check`（ドライラン）、`sky:check`、`timeline:check`、`map:check`、`repository:check` と `git diff --check` が成功。年表は既存の未登録5件の通知あり。今回の決定1件だけを追加した。料金計算の実装と本番の課金設定は変更していない。
