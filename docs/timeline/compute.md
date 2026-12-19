# みんなの計算・端末の LLMの年表

<!-- 手で直さない。`npm run timeline:sync` が data/spec-timeline.json から書き直します。 -->

[年表の入口](README.md)　点 28

## 2026-12

○ 2026-12-19　**会社が大きくなっても自分の判断で動けるよう、電気は「投資」でなく「電気屋になる」。最初の一手は需要を減らす事**　— Claude の調べ：家電ごとに使う時間を賢くする VPP（分散した蓄電池・EV などを束ねて需給を合わせる仕組み）は、みんなの計算と同じ形。小売電力は規制が重いので、既存のスマート機器の上に乗る最適化から。設計書・実装は無し。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L13)<br>
│<br>
○ 2026-12-19　**Eve の作成を工程に分け、工程ごとに最適な LLM へ振り分ける。訴求は「トークンの消費を最小化」**　— 調べ物は Claude、実装は Codex、軽い処理は Qwen やみんなの計算、個人のデータは各自の端末の Eve。設計書は PR #382（main 未反映）。未決は 3 つ（Qwen を端末へダウンロードさせない方法、すれ違い配布とオフライン常駐を今入れるか、振り分け単体を先に出すか）。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L7)　（主な分野: Eve の仕様）<br>
│<br>
● 2026-12-18　**高齢の方にも渡せる端末内の計算体験**　— 買い物メモと募集の比較を各自の端末で実行。eSIM経由の参加、計算枠、受取を確認した収益を区別する。　〔コードあり: `toolkits/noah-compute-trial/tasks.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L23)<br>
│<br>
◐ 2026-12-14 03:56　**鍵を使う工程は、人の端末へ出さない**　— 預かった鍵で眠っているスマホが働く形は作らない。鍵を使う工程は本人の端末と会社の実行環境だけ（設計した人の判断。本人の確かめ待ち）。自分の端末の輪は作業票 303（設計書 9.2）。　〔設計書だけ: `docs/noah/memo-20261214-design.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L63)<br>
│<br>
◐ 2026-12-14 03:56　**速い便: 払う人は並列で速くなる**　— つなげる数は無限のまま。追加の払いは速さに付ける。幅 5・30、上乗せ 50%・100% は候補。切り替え NOAH\_COMPUTE\_EXPRESS（設計書 9 章、作業票 300）。　〔設計書だけ: `docs/noah/memo-20261214-design.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L62)<br>
│<br>
● 2026-12-14　**収益Agentの計算を共通管理画面から運用する**　— 収益Agentにみんなの計算を使い、運営者はEyeからクラウドの動作を確認して操作する。　〔コードあり: `lib/eve-revenue-pool.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L51)<br>
│<br>
○ 2026-12-06　**「仕事・配給」の入口を計算資源共有に移す**　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L197)<br>
│<br>
◐ 2026-12-05 21:02　**iPhone アプリは計算共有のオン・オフだけに使う**　— 参加アプリに値段・買う・払うを置かない。Apple のアプリ内課金は設計に入れない。　〔設計書だけ: `docs/noah/compute-pool-iphone-app-20261205.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L203)<br>
│<br>
● 2026-12-05 17:38　**みんなの計算の方針（計算枠だけ・規約に含める・参加アプリ配布）**　— もらえる物は計算枠だけ。Mac自社配布、AndroidはAPKとPlay。0067の本番D1適用は許可。　〔コードあり: `components/noah-compute-pool.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L233)<br>
│<br>
◐ 2026-12-05 16:46　**みんなの計算の第2段（会社の仕事を端末へ流す）**　— スイッチでオン・オフ。提供分だけ計算枠がたまる。iPhone以外は閉じても眠らせない。　〔設計書だけ: `docs/noah/compute-pool-always-on-20261205.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L242)<br>
│<br>
● 2026-12-05　**みんなの計算の参加をOSの切り替えでオン・オフ**　— iPhoneはコントロールセンター等、Macはメニューバー、Androidはクイック設定。オンはロック解除を要する。　〔コードあり: `components/noah-compute-pool.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L266)<br>
│<br>
● 2026-12-05　**計算共有の同意案内は参加の直前だけ（task 186）**　— ボタンを「同意して参加する」とし、押した時に同意が成立する文にする。　〔コードあり: `components/noah-compute-pool.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L208)<br>
│<br>
● 2026-12-04 03:46　**参加型計算を「みんなの計算」として作り直す**　— 計算枠で数える。余りはおすそわけとタンクで回す。2台の一致で検収。既定は閉。　〔コードあり: `lib/noah-work-share-server.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L306)<br>
│<br>
● 2026-12-04　**小さい無検閲 LLM を PC の Noah に入れた**　— Qwen3-4B-Instruct-2507 の拒否を消した物。名前で選び注意に同意した時だけ。Pixel は候補なしで入れず。　〔コードあり: `lib/noah-model-catalog.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L320)<br>

## 2026-11

◐ 2026-11-28　**Eveは仕事の仕組みをAgentの版にまとめ、Noahが受付〜引渡しを管理**　— 合意した別端末には適合する工程だけ委ねる。提供者の作業料と還元は証憑で判定。　〔設計書だけ: `docs/noah/shared-compute-business.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1203)<br>
│<br>
◐ 2026-11-28　**参加型計算の主計算は各利用者の端末。専用eSIMは本人専用クラウドへの入口**　— クラウドは本人・権限・配分・停止・検収・記録を担う。端末不足時は待つ。　〔設計書だけ: `docs/structure/03-esim.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1207)<br>
│<br>
● 2026-11-27　**参加型計算を実装へ。依頼者の仕事を別利用者の端末で実行し検収して返す**　— 月額契約を持つ依頼者が明示的に選んだ仕事が対象。　〔コードあり: `components/noah-shared-compute.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1198)<br>
│<br>
● 2026-11-27　**余剰計算をNoahクラウドと組み合わせ他の人の仕事に使い還元**　— 端末提供者へ還元する。単価・支払時期・開始日は未決。　〔コードあり: `components/noah-shared-compute.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L421)<br>
│<br>
● 2026-11-27　**同意した端末の計算を他の利用者にも使う参加型計算を月額で提供**　— 金額・還元・開始日は未確定。参加同意と課金契約を分離。noah-shared-compute.md。　〔コードあり: `components/noah-shared-compute.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1194)<br>
│<br>
○ 2026-11-27　**Eve組み合わせのAgentも同意した別端末へ渡す。初回は本人限定・無料**　— 対象のD1移行0062〜0064を承認。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L1200)<br>
│<br>
◌ 2026-11-15　**提案：スマホの計算の対価は1台月数百円規模**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L731)<br>
│<br>
◌ 2026-11-02　**Scaleway は採らず、OS の無料Cloud経路を使う**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L679)<br>
│<br>
◌ 2026-11-02　**Eve用Macクラウドの設計と、Noahから実モデルへ接続**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L681)<br>

## 2026-09

◌ 2026-09-22　**専用端末：高GPUミニ型、寝ている間のスマホも使う**　— GPU次第で稼ぎの上限が上がる。ノエル案：使っていない時間のスマホを使う。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L857)<br>
│<br>
◌ 2026-09-15　**一般ユーザー向けにはアプリ／OSとして包装する**　— iPhoneにローカルLLMを入れさせるのではなく、抵抗なく使える形にする。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L836)<br>
│<br>
◌ 2026-09-15　**ローカルLLMをOSに入れ、選んだ6〜7ツールを操作**　— 通信がなくても一部機能が動く。「OSの中に最初からLLMが入り、選択したツールだけが確実に動く」。候補Qwen。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L835)<br>
│<br>
◌ 2026-09-14　**ローカルAIを搭載し4GB程度の軽量OSSを探す**　— 企業価値1億5,000万円以上を狙う。画面操作までAIにさせられるか調べる。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L818)<br>
│<br>
◌ 2026-09-08　**自社LLMを必ず入れ、コアを高速で回す**　— 「自社LLM最強だから絶対いれろ」「コアを高速で回す」。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L783)<br>
