# お金（決済・払い出し・定期便）の年表

<!-- 手で直さない。`npm run timeline:sync` が data/spec-timeline.json から書き直します。 -->

[年表の入口](README.md)　点 55

## 2026-12

○ 2026-12-19　**会社でまとめて仕事を取る形は完全になし。本人の名義で取る。法人は母数が増えてから（4,000〜5,000 人は個人）**　— 2026-12-04 の「一旦会社で受けてから分配」案に代わる。Claude の疑問（未確認）：すでにある、会社が回す Agent の収益（定期便の元）との関係。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L11)　（主な分野: 稼ぐ仕組み）<br>
│<br>
○ 2026-12-19　**登録エージェントを繋ぎっぱなしにして、毎月固定 800 円。外すと全 Agent が止まる＝生活必需品**　— 「登録情報のエージェントだけずっとくっつけとってくれる。毎月絶対固定で 800 円入る」。Claude の仮計算は 5,000 人で月 400 万円（eSIM の卸原価を引く前）。「外すと止まる」は罰のように見せず、仕様の自然な結果として見せる。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L10)　（主な分野: eSIM・料金・本人確認）<br>
│<br>
○ 2026-12-19　**手数料は自動取得で稼いだ分にだけ X%。名目は計算・ソフトの利用料（紹介料にしない）。ほかは 0%**　— Claude の既定案。率 X と本人の確認は未了。出ていくお金（計算・入出金・返金やアカウント停止への対応・サポート）も設計に入れる。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L12)<br>
│<br>
● 2026-12-18　**個人と会社を分けた事業への再投資**　— Mac で着金と費用を照合し、名義ごとの留保と上限を守って事業への再投資案を作る。支出は行わない。　〔コードあり: `scripts/eve-reinvestment.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L22)<br>
│<br>
● 2026-12-13 18:54　**寄港日: お金の出し入れは月に 1 回、満月の日だけ**　— 「月１だけ現金で入金したり出金できる日があって毎月その日にちが変わる」。小さい応援もこの日にまとめる。　〔コードあり: `lib/noah-port-day.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L118)<br>
│<br>
● 2026-12-13 18:54　**こどもも最初から Ark に入れる（18 歳までは年輪を記録）**　— 「子供」。親の eSIM に登録。こどもの分の定期便は今、家に届く。お金は預からない。　〔コードあり: `lib/noah-ark.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L128)<br>
│<br>
● 2026-12-13 18:54　**決済の実費は、取り分 0% の売上なら受け取る側が持つ**　— 「説明した上で私を待たずに好きに実装して」。3,000 円なら 2,892 円が届く。　〔コードあり: `lib/noah-akira-config.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L120)<br>
│<br>
● 2026-12-13 15:26　**応援は額が自由。作った人へ、会社の取り分0%、寄港日にまとめて請求**　— 「それ以上は自分の思った金額を出せる」。お礼はニューロン。応援の合計で使える範囲を広げる門は作業票285。　〔コードあり: `lib/noah-support-store.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L86)<br>
│<br>
◐ 2026-12-11 18:17　**代金は会社が預かり月1回払い出す。Stripeは使わず、最初の国は米国**　— 日をずらして払い出す。決済の会社は未定。応援のお礼はトークン。　〔設計書だけ: `docs/noah/agent-market-go-live-20261211.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L150)<br>
│<br>
● 2026-12-11 17:59　**利用者が作ったAgentの使用・買い切りでの会社の取り分は0%**　— 「ゼロでいい。こっちは」。作者の分 20%・売り買いの率 10% を上書き。会社が回す Agent は今のまま。　〔コードあり: `lib/noah-akira-config.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L150)<br>
│<br>
● 2026-12-06 00:12　**後払いの上限は初期3,000円・最大30,000円。期限14日**　— やり直しは3日後と7日後。　〔コードあり: `docs/contracts/noah-akira-v1.rules.json`〕　[出どころ](../structure/07-decisions-from-minutes.md#L193)<br>
│<br>
● 2026-12-06 00:12　**払い出しの最低額3,000円。買い切りは明細にまとめない**　— 実費は受け取る人が持ち、Noah の手数料は0円。相殺は最初からオン。　〔コードあり: `docs/contracts/noah-akira-v1.rules.json`〕　[出どころ](../structure/07-decisions-from-minutes.md#L193)<br>
│<br>
◐ 2026-12-06 00:12　**払い出し・取り込み・名義売買・本物のお金の設定は閉のまま**　— 開けるのは本人。売買率0%への切替は問1で待ち。　〔設計書だけ: `docs/noah/akira-payment-decisions-20261206.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L193)<br>
│<br>
◐ 2026-12-06 00:12　**払い出しは Stripe 送金か銀行振込。定期便の現金は残高に入れる**　— 銀行振込は50,000円から。今は国内だけ。受ける名義は当面ノエル個人。　〔設計書だけ: `docs/noah/akira-payment-decisions-20261206.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L193)<br>
│<br>
● 2026-12-05 21:02　**決済システムの設計書を作る（数字は全部候補）**　— 設計書は akira-payment-design.md。売り買いの率変更・本物のお金・本番D1は本人の許可の後。　〔コードあり: `lib/sky-akira-demo.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L203)<br>
│<br>
● 2026-12-05　**avoado.si で300円Agentのテスト購入を試せる**　— 公開試験は専用の文字整形Agentのみ。実残高や銀行口座に接続しない。　〔コードあり: `lib/sky-akira-demo.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L236)<br>
│<br>
◐ 2026-12-05　**アキラ決済テストはNöah自身のアカウントで購入・接続**　— 購入時のログインはパスキーまたはユーザーIDとパスワード。購入したAgentへ戻る。　〔設計書だけ: `docs/services/noah-agent-purchase.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L235)<br>
│<br>
● 2026-12-05　**公開Agent・Toolの買い切り決済の表示名は「アキラ決済」**　— 300円のテストAgentでホーム掲載から購入・接続まで確かめ、不足を報告する（task 78）。　〔コードあり: `components/noah-akira-money.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L238)<br>
│<br>
● 2026-12-05　**300円Agentの購入はStripeに代えて自社のアキラ決済**　— Apple Payも選択肢。テスト台帳で受取先登録・仮売上・確定か取消を通す。　〔コードあり: `lib/sky-akira-demo.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L237)<br>
│<br>
● 2026-12-04　**300人の試行は経路のカードの道具で成功した人だけ数える**　— 300人の到達は運営が確定。定期便の本人分と有料の差し引きは確定した次の月の締めから。　〔コードあり: `lib/noah-trial.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L298)<br>
│<br>
● 2026-12-04　**定期便の台帳は条件がそろった時だけ開き、有料の差し引きは同意した人から**　— 同意した金額・月・文面の版・時刻を残す。値段を変えたら同意し直すまで引かない。送り直しは断る。　〔コードあり: `lib/noah-teikibin-server.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L272)<br>

## 2026-11

◐ 2026-11-28　**#124・#125をmainへ。eSIM月800円は両案を残す**　— 還元からの控除とカード別払い。依頼者の採否・見本帳・切替検収を採用。開発・模擬検証と本番請求を区別。　〔設計書だけ: `docs/noah/shared-compute-business.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L409)<br>
│<br>
◐ 2026-11-28　**定期便とeSIM月800円の支払方法を300人の同じ原資で比較**　— 月1箱に必要な利益と受注件数を逆算。支払方法と平均額は試算。　〔設計書だけ: `docs/noah/shared-compute-business.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1219)<br>
│<br>
● 2026-11-28　**個人Agent案件を月締めし、黒字の90%を本人、10%を共同還元する案**　— 会社運営Agentの分配に個人拠出を加える。給付額・期間は検討値（受取対象300人の試算）。　〔コードあり: `components/noah-reward-preview.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1215)<br>
│<br>
◐ 2026-11-27　**作者の分は「入金−費用」の20%**　— 売る時の手数料は10%のまま。予備の率は5%。　〔設計書だけ: `docs/noah/spec-110-shelf.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L429)<br>
│<br>
◐ 2026-11-27　**予算は参加型計算の記録から。定期便は中身おまかせ**　— 6の差し引きはeSIMに置換。初回体験を超える人はeSIM登録が要り月800円。　〔設計書だけ: `docs/noah/spec-124-teikibin-ledger.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L427)<br>
│<br>
● 2026-11-27　**定期便は中身おまかせ・今は生活必需品・基本は物**　— 渡すのは基本は物。残る事は予算の配り方（等分に計算の寄与を足すか）と「月30万」の意味。　〔コードあり: `db/schema.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1001)<br>
│<br>
● 2026-11-27　**定期便の物は受取人が払わない。従量は予算から引く**　— 初回の体験を超えて使う人は eSIM 月 800 円。800 円を予算から引くかカードかは未決。　〔コードあり: `components/noah-storefront.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1002)<br>
│<br>
● 2026-11-25　**余剰の 75% を配り、会社に残るのは 25%**　— 会社の利益を月 8 億にするには余剰が月 32 億要る。11-27 も未回答。　〔コードあり: `components/noah-teikibin-operator.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1004)<br>
│<br>
◐ 2026-11-25　**定期便は予算内で買い物。受け取る人は払わない**　— 中身は食材・生活必需品。厚い紙や万年筆は伝統工芸品の案。回答待ち。　〔設計書だけ: `docs/noah/spec-124-teikibin-ledger.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L479)<br>
│<br>
◐ 2026-11-24 13:54　**組み合わせの作者の分は「入金 − 費用」の 20%**　— 使った人の「入金 − 費用」の 20%。Noah の Agent の作者と同じ割合。　〔設計書だけ: `docs/services/eve-si.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L499)<br>
│<br>
◐ 2026-11-24 02:20　**試行の間は無料。300人後に定期便と差し引き開始**　— 本人の分は余剰の75%、作者の分は売上の20%、有料は600円（本人の分から差し引く）。　〔設計書だけ: `docs/noah/trial-300.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L533)<br>
│<br>
● 2026-11-24　**収益Agentの成果承認・入金・費用と作者20%を確認できる**　— 案件の承認と入金を分け、案件と利用者を照合した記録から表示。　〔コードあり: `components/noah-work-revenue-receipt.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L496)<br>
│<br>
◐ 2026-11-24　**お金の元は外部の入金と作者の収入の両方**　— 組み合わせを回した外部の入金と、Noahで使ってもらった作者の収入の両方。　〔設計書だけ: `docs/services/eve-si.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L518)<br>
│<br>
◐ 2026-11-22　**配給の台帳（入金・費用・寄与・月の締め）は task 124**　— 切り替えは閉のまま。開ける前の事は仕様の12章。受け取る人の確認は税理士・弁護士に。　〔設計書だけ: `docs/noah/spec-124-teikibin-ledger.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L573)<br>
│<br>
✕ 2026-11-22　**配給用農産物の仕入れは運営予算で行う**　— Noahは生産者の公開窓口を探し買取の相談文を用意するまで。連絡・発注は運営本人。　〔置き換え済み: `line 920`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1057)<br>
│<br>
○ 2026-11-22　**農家検索を廃止し、仕入れは運営のDockで扱う**　— 利用者は指定された物資の内容を確認して受け取る。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L1058)<br>
│<br>
● 2026-11-22　**配給制にする。画面の呼び名は「定期便」**　— Agentの利益の本人の分を、ゆくゆく物で渡す。最初は現金。割合は未定。1人1回線はゆくゆくeSIM。　〔コードあり: `db/schema.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L573)<br>
│<br>
○ 2026-11-22　**配給の受取人が専用回線で配送先を登録する**　— 運営Dockは入荷済み在庫を割り当て、発送先・負担額・通知・受取時刻を照合。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L1060)<br>
│<br>
◐ 2026-11-20　**提案：有料Agentは仮売上→接続の確認→確定**　— 手数料10%と従量30%は変えない。Stripe sandbox が先。　〔設計書だけ: `docs/services/noah-agent-purchase.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L707)<br>
│<br>
◌ 2026-11-18　**参加者はまず100人。配当の比例は後で決める**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L723)<br>
│<br>
◌ 2026-11-15　**会社として仕事を取り、お金を会社で管理して分配**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L729)<br>
│<br>
◌ 2026-11-15　**提案：参加者への支払いは作業料と配当の2層**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L730)<br>

## 2026-10

◌ 2026-10-16　**Sky 600円（押して決済し無制限期間に）**　— Sky以外の機能紹介、40のやつ（CM）の後の製品紹介。10-10「スカイも公開（無料）」と矛盾。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L906)<br>
│<br>
◌ 2026-10-10　**配るのは無料、OSもSkyも公開、ハードは有料**　— 国籍問わず誰でもベーシックインカムが受け取れる制度。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L887)<br>
│<br>
◌ 2026-10-10　**配給：現金8万＋物品21万、ハードは配らない**　— エージェントの利益（月20万強）を配給制にし、物品は自社製品。インフルエンサー・スポーツ選手には配るかも。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L899)<br>
│<br>
◌ 2026-10-10　**エージェントのコード公開は求めない・決済自社で0%**　— Stripe手数料を避ける。作る人：使う人＝9：1。設計を組める人を募集。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L893)<br>
│<br>
◌ 2026-10-10　**システム内通貨はいつでも円に換金（ATM）**　— 経済圏を作りすぎない。ATMの出金手数料だけ高く。ゲーム通貨も換金できるように。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L895)<br>
│<br>
◌ 2026-10-10　**ビットコインATMはまずアメリカに置く**　— 実績を作って日本でも置く。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L896)<br>

## 2026-09

◌ 2026-09-22　**3万人限定配布、ココナラ仕事を取って分配**　— ココナラの仕事を取り「みんなのAI（スマホのローカルGPU）」に振り、成果物を提供し、お金はうちのアカウントに入り分配する。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L856)<br>
│<br>
◌ 2026-09-08　**Stripe・Binance・BTC・メタマスクを1つの管理画面に**　— 「全部まとめた管理画面つくる」。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L780)<br>
│<br>
◌ 2026-09-08　**店舗ごとにATMを置き、引き出し手数料を得る**　— 自動化で得たお金をATMで引き出せる。クリプト限定でない。手数料は30円など安く。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L785)<br>
│<br>
◌ 2026-09-03　**決済：Stripeのグラフで見る管理画面**　— 経費・給料も管理。「財布一緒で、かいやさんがお金出してるから半々」。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L768)<br>

## 2026-08

◌ 2026-08-31　**資金集め：トレンドサイトを無料で作る**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L758)<br>
│<br>
◌ 2026-08-27　**資金集め：ボタンを押したら600円**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L748)<br>
