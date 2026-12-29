# トークン（ニューロン・計算枠）の年表

<!-- 手で直さない。`npm run timeline:sync` が data/spec-timeline.json から書き直します。 -->

[年表の入口](README.md)　点 32

## 2026-12

● 2026-12-25　**クラウドへ回した計算は、本人のニューロンから 1 回だけ引く**　— 審議の読み。会社の仕事の分は会社が持つ。設定 EVE\_REVENUE\_NEURONS は閉。先に Worker の配備が要る。　〔コードあり: `lib/noah-compute-neurons.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L90)　（主な分野: みんなの計算・端末の LLM）<br>
│<br>
● 2026-12-25　**友だちの紹介のお礼は、中で使えるニューロンだけ**　— 直接紹介した 1 人分だけ。現金は無い。お礼の量は候補。設定は既定で閉。本番の表は未適用。　〔コードあり: `lib/noah-referral.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L111)<br>
│<br>
◐ 2026-12-13 18:54　**ニューロンの有料の仕組み（月 100,000・超えた分は後払い）**　— 「詳細に有料枠まで仕組みと点数計算みたいなの考えて、一般的なサイトと同じくらいの平均価格になるように」。実費 + 5.5%。　〔設計書だけ: `docs/noah/pass-cabin-ark-20261213.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L298)<br>
│<br>
● 2026-12-13　**Cabin の売り買いの細かい決まり（残りだけで買う・見た値段・10%/5% の切り捨て）**　— 掲載をやめても席は残す。値段の線に % や色を付けない。2 つの口座の件は専門家に聞く。作業票 285。PR #351。　〔コードあり: `lib/noah-cabin.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L261)　（主な分野: マーケットプレイス（売り買い・評価額・予測））<br>
│<br>
◐ 2026-12-13　**失敗と見えた仕事には、円を請求しない**　— 使ったと返したは先に決まった方が勝つ。実費は会社が持つ。作業票 283。PR #343（main 未入り）。　〔設計書だけ: `docs/structure/07-decisions-from-minutes.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L260)<br>
│<br>
● 2026-12-11 04:31　**掲載料が効く幅は「実費は最安他社の1.1倍まで」**　— 本人が任せ、Claude が決めた。お金を賭ける市場は求められたが作らないと答えた。　〔コードあり: `lib/eve-model-shelf.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L337)<br>
│<br>
● 2026-12-11 03:41　**工程1件の値段は請求を変えない影の計算30日から**　— 学習用の問いは公開データから始める。 設定は閉。中身（測った数字・契約・記録）は 0。　〔コードあり: `lib/eve-step-price.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L356)<br>
│<br>
● 2026-12-06　**Sequential Thinkingは1件100トークン以下にする**　— 公式2.2.0の操作へ入力項目を直接渡し、結果と計上値をWorkに保存。　〔コードあり: `lib/noah-thinking-direct.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1426)<br>
│<br>
● 2026-12-06　**右上メニューに日次無料クラウドの残りを neuron 丸で表示**　— UIは選んだ共通の言語に従う。　〔コードあり: `lib/sky-free-cloud-sandbox.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L378)<br>
│<br>
○ 2026-12-05　**クラウドAgentで依頼前にトークン消費の目安を確認できる**　— 短い依頼の記録と本人の記録を区別し、結果に入力・出力の計上値も出す。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L1424)<br>
│<br>
● 2026-12-05　**共通ヘッダーのメニュー・利用枠の円・プロフィールを一つにまとめる**　— 円の中央にプロフィール写真（初期は相棒）。言語は同じメニューで選ぶ。spec-129。　〔コードあり: `components/noah-allowance-overview.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1422)<br>

## 2026-11

● 2026-11-29　**プロフィールアイコンの縁をモデル使用ごとに伸ばす**　— 残量を見られるようにする。　〔コードあり: `components/noah-allowance-overview.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L584)<br>
│<br>
● 2026-11-29　**利用状況とクラウドの成果・明細を一画面にまとめ、直近7日の記録を種別ごとに確認**　— タイムラインから開ける。　〔コードあり: `components/noah-allowance-overview.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1416)<br>
│<br>
● 2026-11-29　**プロフィール上部に無料クラウド枠の残量と次のリセット時刻**　— ヘッダーのメーターは下端に隙間を空ける。　〔コードあり: `components/noah-allowance-overview.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L582)<br>
│<br>
● 2026-11-24　**無料クラウドは Workers AI の無料割当（1日10,000 neuron**　— 全体8,000・本人2,400・1件1,200。Workers Paid はまだ申し込まない。　〔コードあり: `components/noah-cloud-agent.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L732)<br>
│<br>
◐ 2026-11-22　**Noahは今日無料で出す。有料は本人の分から差し引く**　— 有料候補は、つなげる数6→50・Noahクラウド実行・定期便の上乗せ。登録なし。　〔設計書だけ: `docs/structure/05-business.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L755)<br>
│<br>
● 2026-11-20 23:35　**無料でも5〜6個つなげる。課金でもっとつなげる**　— 仕様書110の8章：無料6枚・有料50枚。値段と月額候補への包含は未定。　〔コードあり: `docs/contracts/noah-shelf-v1.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L874)<br>

## 2026-10

◌ 2026-10-10　**プロは80万円、毎月3万トークンをクラウドで使える**　— 有効期限つきで毎月消える。「通信会社に代わる存在に」。ローカルLLMは弊社ベース、他も使える環境。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1070)<br>
│<br>
◌ 2026-10-10　**月額は確実に取る（800円）、足りない分はデータで回収**　— スマホをリモコン兼計算資源に。カメラ以外に体温・心拍・呼吸・まばたき等を調べる。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1071)<br>
│<br>
◌ 2026-10-07　**従量課金：手数料でなく重量課金、契約期間ロック**　— 開発者も手数料を取られない。3週間など契約期間を決めて請求、期間中は解約不可。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1056)<br>

## 2026-09

◌ 2026-09-22　**8.88なし・月額なし、データだけ回収**　— 強制ツール：最大7個のうち5個は自分で決め2個は確定（Wii Fitが体重を取るように）。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1036)<br>
│<br>
◌ 2026-09-22　**データは特化モデル等に加工して売る**　— 「うちはこういうデータが欲しい」に反応して組み上げる。単体は売りにくい。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1042)<br>
│<br>
◌ 2026-09-22　**トークンシェア：余った分を貸し借り**　— 太陽光の余剰のように、今日は他人の分を使い別の日に貸す。GPU版（41万円）も一案。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1046)<br>
│<br>
◌ 2026-09-15　**8.88に固執せず、無料配布して稼ぎから天引き**　— サブスクはかっこよくない。ツールを無料で渡し、ユーザーの収益から一定額を自動で天引き。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1010)<br>
│<br>
◌ 2026-09-15　**8.88は商品にせず、回収・マーケの仕組み**　— ハードは8.88の仕組みの拡張版として別商品で出す。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1023)<br>
│<br>
◌ 2026-09-15　**3万人限定ベータ版を配り8.88ドル徴収**　— 将来7〜8万円で売る商品を「3万人限定のレアなベータ版」として配り、即時収益にする。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1011)<br>
│<br>
◌ 2026-09-14　**1,000台で3,000万円、販売員報酬後1,500万円程度**　— 利益率は高い。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L994)<br>
│<br>
◌ 2026-09-14　**OSは1台3万円、端末込み6万円程度**　— 市場は6〜7万、11〜12万、10台160万の例。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L992)<br>
│<br>
◌ 2026-09-14　**自動化ツールのサブスクは8.88（約200円）**　— 世界中から回収するシステム。Telegramを経由せずアプリ内ボットにする。ノエルのiPhoneアプリ案はかいやが否定、先にOS売りたい。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1002)<br>
│<br>
◌ 2026-09-12　**共通の自動化機能とベース設計だけで8ドル**　— OSを入れて起動するだけで共通機能が使える。OSごとの差は宣伝の切り口で作る。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L971)<br>
│<br>
◌ 2026-09-12　**OSを入れるだけで1台約4万円の売上の可能性**　— 利用者に審査をつける案は未決定。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L972)<br>
│<br>
◌ 2026-09-04　**8ドル取ってよい（元が取れる）**　— 「別に8ドルとっていいっしょ、元取れるから」。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L955)<br>
● 2026-12-25　**クラウドへ回した計算は、本人のニューロンから 1 回だけ引く**　— 審議の読み。会社の仕事の分は会社が持つ。設定 EVE\_REVENUE\_NEURONS は閉。先に Worker の配備が要る。　〔コードあり: `lib/noah-compute-neurons.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L91)　（主な分野: みんなの計算・端末の LLM）<br>
● 2026-12-25　**友だちの紹介のお礼は、中で使えるニューロンだけ**　— 直接紹介した 1 人分だけ。現金は無い。お礼の量は候補。設定は既定で閉。本番の表は未適用。　〔コードあり: `lib/noah-referral.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L112)<br>
◐ 2026-12-13 18:54　**ニューロンの有料の仕組み（月 100,000・超えた分は後払い）**　— 「詳細に有料枠まで仕組みと点数計算みたいなの考えて、一般的なサイトと同じくらいの平均価格になるように」。実費 + 5.5%。　〔設計書だけ: `docs/noah/pass-cabin-ark-20261213.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L299)<br>
● 2026-12-13　**Cabin の売り買いの細かい決まり（残りだけで買う・見た値段・10%/5% の切り捨て）**　— 掲載をやめても席は残す。値段の線に % や色を付けない。2 つの口座の件は専門家に聞く。作業票 285。PR #351。　〔コードあり: `lib/noah-cabin.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L262)　（主な分野: マーケットプレイス（売り買い・評価額・予測））<br>
◐ 2026-12-13　**失敗と見えた仕事には、円を請求しない**　— 使ったと返したは先に決まった方が勝つ。実費は会社が持つ。作業票 283。PR #343（main 未入り）。　〔設計書だけ: `docs/structure/07-decisions-from-minutes.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L261)<br>
● 2026-12-11 04:31　**掲載料が効く幅は「実費は最安他社の1.1倍まで」**　— 本人が任せ、Claude が決めた。お金を賭ける市場は求められたが作らないと答えた。　〔コードあり: `lib/eve-model-shelf.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L338)<br>
● 2026-12-11 03:41　**工程1件の値段は請求を変えない影の計算30日から**　— 学習用の問いは公開データから始める。 設定は閉。中身（測った数字・契約・記録）は 0。　〔コードあり: `lib/eve-step-price.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L357)<br>
● 2026-12-06　**Sequential Thinkingは1件100トークン以下にする**　— 公式2.2.0の操作へ入力項目を直接渡し、結果と計上値をWorkに保存。　〔コードあり: `lib/noah-thinking-direct.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1427)<br>
● 2026-12-06　**右上メニューに日次無料クラウドの残りを neuron 丸で表示**　— UIは選んだ共通の言語に従う。　〔コードあり: `lib/sky-free-cloud-sandbox.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L379)<br>
○ 2026-12-05　**クラウドAgentで依頼前にトークン消費の目安を確認できる**　— 短い依頼の記録と本人の記録を区別し、結果に入力・出力の計上値も出す。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L1425)<br>
● 2026-12-05　**共通ヘッダーのメニュー・利用枠の円・プロフィールを一つにまとめる**　— 円の中央にプロフィール写真（初期は相棒）。言語は同じメニューで選ぶ。spec-129。　〔コードあり: `components/noah-allowance-overview.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1423)<br>
● 2026-11-29　**プロフィールアイコンの縁をモデル使用ごとに伸ばす**　— 残量を見られるようにする。　〔コードあり: `components/noah-allowance-overview.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L585)<br>
● 2026-11-29　**利用状況とクラウドの成果・明細を一画面にまとめ、直近7日の記録を種別ごとに確認**　— タイムラインから開ける。　〔コードあり: `components/noah-allowance-overview.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1417)<br>
● 2026-11-29　**プロフィール上部に無料クラウド枠の残量と次のリセット時刻**　— ヘッダーのメーターは下端に隙間を空ける。　〔コードあり: `components/noah-allowance-overview.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L583)<br>
● 2026-11-24　**無料クラウドは Workers AI の無料割当（1日10,000 neuron**　— 全体8,000・本人2,400・1件1,200。Workers Paid はまだ申し込まない。　〔コードあり: `components/noah-cloud-agent.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L733)<br>
◐ 2026-11-22　**Noahは今日無料で出す。有料は本人の分から差し引く**　— 有料候補は、つなげる数6→50・Noahクラウド実行・定期便の上乗せ。登録なし。　〔設計書だけ: `docs/structure/05-business.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L756)<br>
● 2026-11-20 23:35　**無料でも5〜6個つなげる。課金でもっとつなげる**　— 仕様書110の8章：無料6枚・有料50枚。値段と月額候補への包含は未定。　〔コードあり: `docs/contracts/noah-shelf-v1.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L875)<br>
◌ 2026-10-10　**プロは80万円、毎月3万トークンをクラウドで使える**　— 有効期限つきで毎月消える。「通信会社に代わる存在に」。ローカルLLMは弊社ベース、他も使える環境。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1071)<br>
◌ 2026-10-10　**月額は確実に取る（800円）、足りない分はデータで回収**　— スマホをリモコン兼計算資源に。カメラ以外に体温・心拍・呼吸・まばたき等を調べる。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1072)<br>
◌ 2026-10-07　**従量課金：手数料でなく重量課金、契約期間ロック**　— 開発者も手数料を取られない。3週間など契約期間を決めて請求、期間中は解約不可。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1057)<br>
◌ 2026-09-22　**8.88なし・月額なし、データだけ回収**　— 強制ツール：最大7個のうち5個は自分で決め2個は確定（Wii Fitが体重を取るように）。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1037)<br>
◌ 2026-09-22　**データは特化モデル等に加工して売る**　— 「うちはこういうデータが欲しい」に反応して組み上げる。単体は売りにくい。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1043)<br>
◌ 2026-09-22　**トークンシェア：余った分を貸し借り**　— 太陽光の余剰のように、今日は他人の分を使い別の日に貸す。GPU版（41万円）も一案。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1047)<br>
◌ 2026-09-15　**8.88に固執せず、無料配布して稼ぎから天引き**　— サブスクはかっこよくない。ツールを無料で渡し、ユーザーの収益から一定額を自動で天引き。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1011)<br>
◌ 2026-09-15　**8.88は商品にせず、回収・マーケの仕組み**　— ハードは8.88の仕組みの拡張版として別商品で出す。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1024)<br>
◌ 2026-09-15　**3万人限定ベータ版を配り8.88ドル徴収**　— 将来7〜8万円で売る商品を「3万人限定のレアなベータ版」として配り、即時収益にする。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1012)<br>
◌ 2026-09-14　**1,000台で3,000万円、販売員報酬後1,500万円程度**　— 利益率は高い。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L995)<br>
◌ 2026-09-14　**OSは1台3万円、端末込み6万円程度**　— 市場は6〜7万、11〜12万、10台160万の例。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L993)<br>
◌ 2026-09-14　**自動化ツールのサブスクは8.88（約200円）**　— 世界中から回収するシステム。Telegramを経由せずアプリ内ボットにする。ノエルのiPhoneアプリ案はかいやが否定、先にOS売りたい。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1003)<br>
◌ 2026-09-12　**共通の自動化機能とベース設計だけで8ドル**　— OSを入れて起動するだけで共通機能が使える。OSごとの差は宣伝の切り口で作る。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L972)<br>
◌ 2026-09-12　**OSを入れるだけで1台約4万円の売上の可能性**　— 利用者に審査をつける案は未決定。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L973)<br>
◌ 2026-09-04　**8ドル取ってよい（元が取れる）**　— 「別に8ドルとっていいっしょ、元取れるから」。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L956)<br>
