# みんなの計算・端末の LLMの年表

<!-- 手で直さない。`npm run timeline:sync` が data/spec-timeline.json から書き直します。 -->

[年表の入口](README.md)　点 36

## 2027-01

◐ 2027-01-01 18:55　**設計の足りない所の地図と、12 本の設計書**　— 入口の 1 枚。根は 3 つ（手間を測る物差し、最後の 1 歩、覚える物）。12 本は提案で、採否と数字は本人が決める。作業票 470〜482　〔設計書だけ: `docs/services/eve-design-gaps-20270101.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L2)　（主な分野: Eve の仕様）<br>

## 2026-12

● 2026-12-29　**Eve の追加学習を止め、公開モデルを端末内で先に測る**　— 英語・中国語の公開モデルを Eve 本体に組み込み、ホストの候補選択から AMC の文章工程、Jev の検査まで接続する。デスクトップの実ブラウザで設計・生成を実行したが、中国語の条件漏れと同じモデルの誤った合格を観測。モデルの意味の評価が肯定でも要確認とする。iPhone 13 mini を先に実機検証し、iPhone 8 は軽量化の目標。追加学習は停止中。本番・実機合格は未確認。　〔コードあり（途中）: `components/eve-local-workbench.tsx, tests/eve-on-device-integration.test.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L44)　（主な分野: Eve の仕様）<br>
│<br>
● 2026-12-25　**ほかの人の端末に計算を頼む芯**　— 閉じた芯と偽の相手の試験だけ。設定 EVE\_PEER\_COMPUTE は閉。先に端末の LLM の測定が要る。　〔コードあり（設定で閉じている）: `lib/eve-peer-compute.ts`〕　[出どころ](../../CHANGELOG.md#L202)<br>
│<br>
● 2026-12-25　**鍵や本人の書類を使う工程は、ほかの人の端末へ出さない**　— 審議の読み。鍵らしい文字を含む依頼を断る。検査だけでは 0 件を約束できない。　〔コードあり（途中）: `lib/noah-compute-pool-secrets.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L128)<br>
│<br>
● 2026-12-25　**クラウドへ回した計算は、本人のニューロンから 1 回だけ引く**　— 審議の読み。会社の仕事の分は会社が持つ。設定 EVE\_REVENUE\_NEURONS は閉。先に Worker の配備が要る。　〔コードあり（設定で閉じている）: `lib/noah-compute-neurons.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L129)<br>
│<br>
● 2026-12-25　**端末のモデルの取り込みを、続きから再開・照合する**　— 一部。本物のモデルと実機では未測定。本番にはつないでいない。　〔コードあり: `lib/noah-model-fetch.mjs`〕　[出どころ](../../CHANGELOG.md#L202)　（主な分野: Eve の仕様）<br>
│<br>
● 2026-12-22　**Eveで制作と学習を分担し、モデルの条件を比較する**　— 端末内で設計、読み上げ、事前確認を行う。miiの距離計とeSIMは保存済みの記録で試験する。　〔コードあり: `lib/eve-workshop.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L226)　（主な分野: Eve の仕様）<br>
│<br>
○ 2026-12-19　**電力は将来の調達を考え、先に需要を減らす**　— 推論先の振り分けと端末内計算を優先する。電力事業への着手は未決。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L187)<br>
│<br>
● 2026-12-19　**Eve の作成工程ごとに推論先を選ぶ**　— 調査・実装・軽い処理を分け、個人データを扱う工程は端末内に置く。 工程ごとの振り分けはある。個人データの工程を必ず端末に置く決まりは、この file では確かめられない。　〔コードあり（途中）: `lib/eve-engine-router.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L183)　（主な分野: Eve の仕様）<br>
│<br>
● 2026-12-18　**高齢の方にも渡せる端末内の計算体験**　— 買い物メモと募集の比較を各自の端末で実行。eSIM経由の参加、計算枠、受取を確認した収益を区別する。 一部: 中身は LLM を使わない体験。LLM の試しは、測る頁まで（2026-12-25）。　〔コードあり: `toolkits/noah-compute-trial/tasks.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L245)<br>
│<br>
◐ 2026-12-18　**家電に合わせて電力を抑える計算を Agent がする案**　— 案としては考えの段。家の中の計算だけコードがある（NOAH\_HOME\_POWER は既定で閉）。 送る側は保留。　〔設計書だけ: `docs/services/noah-home-power.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L157)　（主な分野: そのほか）<br>
│<br>
● 2026-12-14 03:56　**鍵を使う工程は、人の端末へ出さない**　— 預かった鍵で眠っているスマホが働く形は作らない。鍵を使う工程は本人の端末と会社の実行環境だけ（設計した人の判断。本人の確かめ待ち）。自分の端末の輪は作業票 303。 みんなの計算は、鍵らしい文字を含む依頼を断る。検査だけでは 0 件を約束できない。　〔コードあり（途中）: `lib/noah-compute-pool-secrets.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L282)<br>
│<br>
● 2026-12-14 03:56　**速い便: 払う人は並列で速くなる**　— つなげる数は無限のまま。追加の払いは速さに付ける。幅 5・30、上乗せ 50%・100% は候補。切り替え NOAH\_COMPUTE\_EXPRESS（設計書 9 章、作業票 300）。 PR #366 で main にある。設定は既定で閉。　〔コードあり（設定で閉じている）: `lib/noah-compute-pool-store.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L281)<br>
│<br>
● 2026-12-14　**収益Agentの計算を共通管理画面から運用する**　— 収益Agentにみんなの計算を使い、運営者はEyeからクラウドの動作を確認して操作する。　〔コードあり: `lib/eve-revenue-pool.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L270)<br>
│<br>
○ 2026-12-06　**「仕事・配給」の入口を計算資源共有に移す**　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L417)<br>
│<br>
◐ 2026-12-05 21:02　**iPhone アプリは計算共有のオン・オフだけに使う**　— 参加アプリに値段・買う・払うを置かない。Apple のアプリ内課金は設計に入れない。　〔設計書だけ: `docs/noah/compute-pool-iphone-app-20261205.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L423)<br>
│<br>
● 2026-12-05 17:38　**みんなの計算の方針（計算枠だけ・規約に含める・参加アプリ配布）**　— もらえる物は計算枠だけ。Mac自社配布、AndroidはAPKとPlay。0067の本番D1適用は許可。　〔コードあり: `components/noah-compute-pool.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L453)<br>
│<br>
◐ 2026-12-05 16:46　**みんなの計算の第2段（会社の仕事を端末へ流す）**　— スイッチでオン・オフ。提供分だけ計算枠がたまる。iPhone以外は閉じても眠らせない。　〔設計書だけ: `docs/noah/compute-pool-always-on-20261205.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L462)<br>
│<br>
● 2026-12-05　**みんなの計算の参加をOSの切り替えでオン・オフ**　— iPhoneはコントロールセンター等、Macはメニューバー、Androidはクイック設定。オンはロック解除を要する。　〔コードあり: `components/noah-compute-pool.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L486)<br>
│<br>
● 2026-12-05　**計算共有の同意案内は参加の直前だけ（task 186）**　— ボタンを「同意して参加する」とし、押した時に同意が成立する文にする。　〔コードあり: `components/noah-compute-pool.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L428)<br>
│<br>
● 2026-12-04 03:46　**参加型計算を「みんなの計算」として作り直す**　— 計算枠で数える。余りはおすそわけとタンクで回す。2台の一致で検収。既定は閉。　〔コードあり: `lib/noah-work-share-server.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L526)<br>
│<br>
● 2026-12-04　**小さい無検閲 LLM を PC の Noah に入れた**　— Qwen3-4B-Instruct-2507 の拒否を消した物。名前で選び注意に同意した時だけ。Pixel は候補なしで入れず。　〔コードあり: `lib/noah-model-catalog.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L540)<br>

## 2026-11

◐ 2026-11-28　**Eveは仕事の仕組みをAgentの版にまとめ、Noahが受付〜引渡しを管理**　— 合意した別端末には適合する工程だけ委ねる。提供者の作業料と還元は証憑で判定。　〔設計書だけ: `docs/noah/shared-compute-business.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1425)<br>
│<br>
◐ 2026-11-28　**参加型計算の主計算は各利用者の端末。専用eSIMは本人専用クラウドへの入口**　— クラウドは本人・権限・配分・停止・検収・記録を担う。端末不足時は待つ。　〔設計書だけ: `docs/structure/03-esim.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1429)<br>
│<br>
● 2026-11-27　**参加型計算を実装へ。依頼者の仕事を別利用者の端末で実行し検収して返す**　— 月額契約を持つ依頼者が明示的に選んだ仕事が対象。　〔コードあり: `components/noah-shared-compute.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1420)<br>
│<br>
● 2026-11-27　**余剰計算をNoahクラウドと組み合わせ他の人の仕事に使い還元**　— 端末提供者へ還元する。単価・支払時期・開始日は未決。　〔コードあり: `components/noah-shared-compute.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L643)<br>
│<br>
● 2026-11-27　**同意した端末の計算を他の利用者にも使う参加型計算を月額で提供**　— 金額・還元・開始日は未確定。参加同意と課金契約を分離。noah-shared-compute.md。　〔コードあり: `components/noah-shared-compute.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1416)<br>
│<br>
○ 2026-11-27　**Eve組み合わせのAgentも同意した別端末へ渡す。初回は本人限定・無料**　— 対象のD1移行0062〜0064を承認。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L1422)<br>
│<br>
◌ 2026-11-15　**提案：スマホの計算の対価は1台月数百円規模**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L953)<br>
│<br>
◌ 2026-11-02　**Scaleway は採らず、OS の無料Cloud経路を使う**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L901)<br>
│<br>
◌ 2026-11-02　**Eve用Macクラウドの設計と、Noahから実モデルへ接続**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L903)<br>

## 2026-09

◌ 2026-09-22　**専用端末：高GPUミニ型、寝ている間のスマホも使う**　— GPU次第で稼ぎの上限が上がる。ノエル案：使っていない時間のスマホを使う。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1079)<br>
│<br>
◌ 2026-09-15　**一般ユーザー向けにはアプリ／OSとして包装する**　— iPhoneにローカルLLMを入れさせるのではなく、抵抗なく使える形にする。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1058)<br>
│<br>
◌ 2026-09-15　**ローカルLLMをOSに入れ、選んだ6〜7ツールを操作**　— 通信がなくても一部機能が動く。「OSの中に最初からLLMが入り、選択したツールだけが確実に動く」。候補Qwen。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1057)<br>
│<br>
◌ 2026-09-14　**ローカルAIを搭載し4GB程度の軽量OSSを探す**　— 企業価値1億5,000万円以上を狙う。画面操作までAIにさせられるか調べる。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1040)<br>
│<br>
◌ 2026-09-08　**自社LLMを必ず入れ、コアを高速で回す**　— 「自社LLM最強だから絶対いれろ」「コアを高速で回す」。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1005)<br>
