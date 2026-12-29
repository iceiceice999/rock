# eSIM・料金・本人確認の年表

<!-- 手で直さない。`npm run timeline:sync` が data/spec-timeline.json から書き直します。 -->

[年表の入口](README.md)　点 41

## 2026-12

● 2026-12-25　**自社の端末は Agent だけを動かし、通信は行き先の表にある物だけ**　— 行き先の表は仮の決め。今のファームのインターネットへの通信は、この表を通る（Bluetooth は表の外）。端末が配る Wi-Fi は試験の中だけ。実機は未確認。　〔コードあり（途中）: `systems/rock-star-os/targets/avocado-mini/noah-lite/src/destinations.h`〕　[出どころ](../structure/07-decisions-from-minutes.md#L84)<br>
│<br>
◐ 2026-12-25　**eSIM の力は、クラウドへのつなぎに置く**　— 回線は借りる。回線の量を売り物にしない。設計書だけ。　〔設計書だけ: `docs/structure/03-esim.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L83)<br>
│<br>
● 2026-12-25　**eSIM の解約は 1 つの画面で終える**　— コードはある。設定 ESIM\_CANCELLATION\_ENABLED は閉。本番の表は未適用。基本月額をやめる道が、まだ無い。　〔コードあり（途中）: `lib/esim-cancellation.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L81)<br>
│<br>
◐ 2026-12-25　**eSIM の利用開始が、そのまま会員登録になる**　— 設計書だけ。今は、購入の前のサインインが 1 回残る。eSIM が無い人は、登録なしで無料の Noah を使える。　〔設計書だけ: `docs/structure/03-esim.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L85)<br>
│<br>
◐ 2026-12-25　**現物の鍵は 1 組だけ試作し、本人が見て選ぶ**　— 設計書だけ。購入・印刷・発送はしていない。　〔設計書だけ: `docs/esim/key-invitation.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L82)<br>
│<br>
◐ 2026-12-25　**公的な機関への協力の手順**　— 設計書だけ。6 つの手順のうち決まっているのは 1 つ。決まるまで、提供の手続きを始めない。　〔設計書だけ: `docs/structure/03-esim.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L100)　（主な分野: 安全・法律・規約）<br>
│<br>
● 2026-12-22　**SORACOM実回線1本でEndorseを確かめる**　— SIMの証明、回線の停止と再開、生の番号を残さない事を確認する。ログを限定する確認用の道具と手順を準備。実回線の合否は未確認。作業票 327。　〔コードあり: `codex/tasks/327-esim-endorse-live.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L180)<br>
│<br>
◌ 2026-12-22　**eSIMの解約を妨げるために不便にする案**　— 案は採用しない。無料版でも機能を使えるという既存の本人決定に従う。　〔未確認: `docs/noah/memo-20261222-design.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L184)<br>
│<br>
● 2026-12-22　**Eveで制作と学習を分担し、モデルの条件を比較する**　— 端末内で設計、読み上げ、事前確認を行う。miiの距離計とeSIMは保存済みの記録で試験する。　〔コードあり: `lib/eve-workshop.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L187)　（主な分野: Eve の仕様）<br>
│<br>
● 2026-12-19　**仕事を探す前に本人の登録情報と不足を整理する**　— 利用できる方法と足りない条件を表示し、本人が選ぶ。　〔コードあり（設定で閉じている）: `lib/eve-earn-plan.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L146)　（主な分野: 稼ぐ仕組み）<br>
│<br>
○ 2026-12-19　**登録 Agent と回線の継続利用を検討した**　— 月800円は当時の案。料金の現行判断は2026-12-21の日常利用無料の決定を参照。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L145)<br>
│<br>
● 2026-12-14 03:52　**登録エージェントが、パスポートまで預かる（投函口の箱）**　— ブラウザの中で封。開けるのは登録を実行する役だけ。だれにも表示しない。マイナンバーは預からない。作業票 292。 設定は閉。公開鍵は空。 2026-12-25: 画像は預からず、番号などの文字だけにした。本人の端末の署名 1 つで 1 回だけ開ける。本番の表は未適用。　〔コードあり: `lib/noah-identity-seal.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L248)<br>
│<br>
◐ 2026-12-14　**eSIM の利用開始で会員登録も済ませる**　— Eye の運転で別の登録やパスワードを求めない。設計は 2026-12-25-esim-75a165 と同じ。　〔設計書だけ: `docs/structure/03-esim.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L226)<br>
│<br>
● 2026-12-13 18:54　**無料は「お金を稼ぐ体感を得るまで」。どの稼ぎ方でも数える**　— 「ココナラとかなら報酬一件目まで、だけどココナラ以外二何万通りも稼ぎ方はあるはず」　〔コードあり（設定で閉じている）: `lib/noah-first-earning.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L296)<br>
│<br>
◐ 2026-12-13 18:54　**目標は月 40 万円（eSIM 800 円・2,000 回線）**　— 「40万円、八百円が2000人」。1 回線に約 213 円が残る計算。　〔設計書だけ: `docs/noah/pass-cabin-ark-20261213.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L292)<br>
│<br>
◐ 2026-12-05　**Noahのログイン・新規登録を廃止し eSIM 利用権で本人確認**　— 発行済みのNoah用eSIM利用権を使う。計算共有もこの利用権を使う。模擬回線は試験環境で扱う。　〔設計書だけ: `docs/structure/03-esim.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L401)<br>
│<br>
● 2026-12-05　**デスクトップChromeの拡張メニューに「Nöah」自動入力を追加**　— 会社ロゴと「Nöah」の名前で。　〔コードあり: `scripts/test-noah-autofill-extension.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L428)<br>
│<br>
◐ 2026-12-05　**300円アキラ決済テストは eSIM 利用権で管理する**　— 専用ログインページは廃止。eSIMクラウド鍵の範囲はテスト注文・購入履歴・Agent接続に限る。　〔設計書だけ: `docs/services/noah-agent-purchase.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L415)<br>
│<br>
◐ 2026-12-05　**ガチャ後の呼び名画面で登録情報の再利用を案内**　— Safariの連絡先自動入力で氏名などを入力できる。外部サイトやアプリでも入力を手伝う。　〔設計書だけ: `docs/services/noah-autofill-everywhere.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L469)<br>
│<br>
◐ 2026-12-04　**登録の自動入力は「Appleで続ける」「Googleで続ける」で名前とメールだけ**　— ログインには使わない。鍵が無い時はボタンを出さず手入力で登録できる。　〔設計書だけ: `docs/services/noah-registration-agent.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L464)<br>

## 2026-11

◐ 2026-11-28　**初回無料後のeSIM月800円は控除と別払いの両案**　— 比較・希望の選択と実請求を区別。不足時の自動課金は始めない。　〔設計書だけ: `docs/noah/spec-124-teikibin-ledger.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L592)<br>
│<br>
◐ 2026-11-27　**招待・1ボタン自動入力・広め方・Eveの役・安全**　— 招待案はtrial-300に置く。個人情報は1ボタンで自動入力。無検閲モデルは未回答。　〔設計書だけ: `docs/noah/trial-300.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L609)<br>
│<br>
● 2026-11-27　**初回の体験で全員が 1 ボタン自動入力で登録する**　— 広め方は「これしたらお金稼げる」を優先。広告の書き方の法律確認は残る。　〔コードあり: `components/noah-profile.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1184)<br>
│<br>
● 2026-11-26　**/noah/account は「パスキーで新しく始める」と「ログイン」を並べる**　— eSIM連携が準備中の間。完了後は returnTo の元Agentへ戻る。　〔コードあり: `components/noah-browser-access.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1369)<br>
│<br>
◐ 2026-11-26　**先払いなしの収益利用とeSIM→本人専用クラウドを接続**　— 初期費用の負担者・予算・停止・配分・平均の条件を記す。確定ではない。　〔設計書だけ: `docs/services/noah-own-device.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L641)<br>
│<br>
◐ 2026-11-26　**eSIM申込時の登録情報を他のAgentでも再利用して再入力を減らす**　— Apple/Googleの認証情報は配布しない。回線契約と任意の再利用同意を分離。　〔設計書だけ: `docs/structure/03-esim.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1368)<br>
│<br>
◐ 2026-11-26　**専用eSIMから本人専用クラウドへの設計を画面とGitに明示**　— 入口は「準備中」「接続状況を確認」。認証・料金条件は変更しない。task135。　〔設計書だけ: `docs/services/noah-own-device.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L629)<br>
│<br>
◐ 2026-11-25　**個人情報はシームレス登録。招待で広げる案**　— 連絡先から取り込む。銀行アプリの自動収集は採らない。Muse・Clubhouse型の招待。　〔設計書だけ: `docs/noah/trial-300.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L661)<br>
│<br>
◐ 2026-11-23　**標準導入は専用eSIMを追加して管理クラウドに接続**　— 外部Agentは実行先・送信データ・権限・料金を確認して選ぶ。Wi-Fiからの公開試用も継続。　〔設計書だけ: `docs/structure/03-esim.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L733)<br>
│<br>
◐ 2026-11-22　**スマホには、クラウドへの鍵となるeSIMを配る**　— 一般のAgentは実行先・権限・上限を選ぶ。配給は住所登録後に運営Dockが指定。　〔設計書だけ: `docs/structure/03-esim.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L761)<br>
│<br>
◐ 2026-11-22　**eSIMで確認済みの本人にNoah専用の会員登録を重ねない**　— 検証済みのeSIM利用権と同じ所有者を引き継ぐ。自己申告で本人確認を代替しない。　〔設計書だけ: `docs/noah/first-use-architecture.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L791)<br>
│<br>
◐ 2026-11-21 22:54　**規定で進める：K1〜K10 と eSIM の問い 11〜15 を既定で確定**　— 自社クラウドは借り物でもよい、クラウド月上限 $30、スマホの型は S。eSIM と カードだけを同じ値段で出して離脱率を比べる。　〔設計書だけ: `docs/compute-placement.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L822)<br>
│<br>
◐ 2026-11-21 22:31　**eSIM はスマホと自社端末の両方に出す。2本目の型 S が既定**　— 利益は月額、従量は実費+30%。eSIM は URL 1つ→PWA、App Store アプリは作らない。　〔設計書だけ: `docs/structure/03-esim.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L824)<br>
│<br>
◐ 2026-11-21　**eSIM・SIM は mii の Hub・専用端末・車向けの回線と鍵にする**　— 利益は月額から。iPhone の入口は URL 1つ（PWA）。新規サーバーは 0 台、電気代超過で黒殿へ移す。　〔設計書だけ: `docs/structure/03-esim.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L826)<br>

## 2026-10

◌ 2026-10-16　**eSIMは固い契約のため、決済はリンク型を検討**　— アプリでも支払いは止まるが口座凍結まではない。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1094)<br>
│<br>
◌ 2026-10-10　**eSIMを選ぶ理由は契約の重さと請求の強さ**　— アプリは消されるが回線は続く。「解約を難しくします」。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1072)<br>
│<br>
◌ 2026-10-10　**鍵だけ渡す案は料金が取れる形が必要（未解決）**　— 料金が取れるものである必要がある。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1083)<br>
│<br>
◌ 2026-10-07　**eSIM購入者にクラウドAI・RockstarOSの利用権を付ける**　— eSIM購入者にクラウドAI・RockstarOSの利用権を付ける。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1051)<br>
│<br>
◌ 2026-10-07　**eSIMの良さ：契約が重く解約されにくい**　— 携帯代の意識線なので500円が急に引き落とされても違和感がなく、払えないと口座が止まる。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1057)<br>
│<br>
◌ 2026-10-07　**最初から課金する：eSIMは800円ぐらい**　— 1000円でも取る。iCloud増量と同じ見せ方で、その人のクラウド枠を開ける。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1063)<br>
│<br>
◌ 2026-10-07　**eSIM解約をロックし、3週間のエージェント契約を継ぎ足す**　— 「eSIMの中にOSが入っとって、その中にエージェントのソフトが入っとる」。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1058)<br>
● 2026-12-25　**自社の端末は Agent だけを動かし、通信は行き先の表にある物だけ**　— 行き先の表は仮の決め。今のファームのインターネットへの通信は、この表を通る（Bluetooth は表の外）。端末が配る Wi-Fi は試験の中だけ。実機は未確認。　〔コードあり（途中）: `systems/rock-star-os/targets/avocado-mini/noah-lite/src/destinations.h`〕　[出どころ](../structure/07-decisions-from-minutes.md#L85)<br>
◐ 2026-12-25　**eSIM の力は、クラウドへのつなぎに置く**　— 回線は借りる。回線の量を売り物にしない。設計書だけ。　〔設計書だけ: `docs/structure/03-esim.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L84)<br>
● 2026-12-25　**eSIM の解約は 1 つの画面で終える**　— コードはある。設定 ESIM\_CANCELLATION\_ENABLED は閉。本番の表は未適用。基本月額をやめる道が、まだ無い。　〔コードあり（途中）: `lib/esim-cancellation.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L82)<br>
◐ 2026-12-25　**eSIM の利用開始が、そのまま会員登録になる**　— 設計書だけ。今は、購入の前のサインインが 1 回残る。eSIM が無い人は、登録なしで無料の Noah を使える。　〔設計書だけ: `docs/structure/03-esim.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L86)<br>
◐ 2026-12-25　**現物の鍵は 1 組だけ試作し、本人が見て選ぶ**　— 設計書だけ。購入・印刷・発送はしていない。　〔設計書だけ: `docs/esim/key-invitation.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L83)<br>
◐ 2026-12-25　**公的な機関への協力の手順**　— 設計書だけ。6 つの手順のうち決まっているのは 1 つ。決まるまで、提供の手続きを始めない。　〔設計書だけ: `docs/structure/03-esim.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L101)　（主な分野: 安全・法律・規約）<br>
● 2026-12-22　**SORACOM実回線1本でEndorseを確かめる**　— SIMの証明、回線の停止と再開、生の番号を残さない事を確認する。ログを限定する確認用の道具と手順を準備。実回線の合否は未確認。作業票 327。　〔コードあり: `codex/tasks/327-esim-endorse-live.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L181)<br>
◌ 2026-12-22　**eSIMの解約を妨げるために不便にする案**　— 案は採用しない。無料版でも機能を使えるという既存の本人決定に従う。　〔未確認: `docs/noah/memo-20261222-design.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L185)<br>
● 2026-12-22　**Eveで制作と学習を分担し、モデルの条件を比較する**　— 端末内で設計、読み上げ、事前確認を行う。miiの距離計とeSIMは保存済みの記録で試験する。　〔コードあり: `lib/eve-workshop.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L188)　（主な分野: Eve の仕様）<br>
● 2026-12-19　**仕事を探す前に本人の登録情報と不足を整理する**　— 利用できる方法と足りない条件を表示し、本人が選ぶ。　〔コードあり（設定で閉じている）: `lib/eve-earn-plan.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L147)　（主な分野: 稼ぐ仕組み）<br>
○ 2026-12-19　**登録 Agent と回線の継続利用を検討した**　— 月800円は当時の案。料金の現行判断は2026-12-21の日常利用無料の決定を参照。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L146)<br>
● 2026-12-14 03:52　**登録エージェントが、パスポートまで預かる（投函口の箱）**　— ブラウザの中で封。開けるのは登録を実行する役だけ。だれにも表示しない。マイナンバーは預からない。作業票 292。 設定は閉。公開鍵は空。 2026-12-25: 画像は預からず、番号などの文字だけにした。本人の端末の署名 1 つで 1 回だけ開ける。本番の表は未適用。　〔コードあり: `lib/noah-identity-seal.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L249)<br>
◐ 2026-12-14　**eSIM の利用開始で会員登録も済ませる**　— Eye の運転で別の登録やパスワードを求めない。設計は 2026-12-25-esim-75a165 と同じ。　〔設計書だけ: `docs/structure/03-esim.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L227)<br>
● 2026-12-13 18:54　**無料は「お金を稼ぐ体感を得るまで」。どの稼ぎ方でも数える**　— 「ココナラとかなら報酬一件目まで、だけどココナラ以外二何万通りも稼ぎ方はあるはず」　〔コードあり（設定で閉じている）: `lib/noah-first-earning.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L297)<br>
◐ 2026-12-13 18:54　**目標は月 40 万円（eSIM 800 円・2,000 回線）**　— 「40万円、八百円が2000人」。1 回線に約 213 円が残る計算。　〔設計書だけ: `docs/noah/pass-cabin-ark-20261213.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L293)<br>
◐ 2026-12-05　**Noahのログイン・新規登録を廃止し eSIM 利用権で本人確認**　— 発行済みのNoah用eSIM利用権を使う。計算共有もこの利用権を使う。模擬回線は試験環境で扱う。　〔設計書だけ: `docs/structure/03-esim.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L402)<br>
● 2026-12-05　**デスクトップChromeの拡張メニューに「Nöah」自動入力を追加**　— 会社ロゴと「Nöah」の名前で。　〔コードあり: `scripts/test-noah-autofill-extension.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L429)<br>
◐ 2026-12-05　**300円アキラ決済テストは eSIM 利用権で管理する**　— 専用ログインページは廃止。eSIMクラウド鍵の範囲はテスト注文・購入履歴・Agent接続に限る。　〔設計書だけ: `docs/services/noah-agent-purchase.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L416)<br>
◐ 2026-12-05　**ガチャ後の呼び名画面で登録情報の再利用を案内**　— Safariの連絡先自動入力で氏名などを入力できる。外部サイトやアプリでも入力を手伝う。　〔設計書だけ: `docs/services/noah-autofill-everywhere.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L470)<br>
◐ 2026-12-04　**登録の自動入力は「Appleで続ける」「Googleで続ける」で名前とメールだけ**　— ログインには使わない。鍵が無い時はボタンを出さず手入力で登録できる。　〔設計書だけ: `docs/services/noah-registration-agent.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L465)<br>
◐ 2026-11-28　**初回無料後のeSIM月800円は控除と別払いの両案**　— 比較・希望の選択と実請求を区別。不足時の自動課金は始めない。　〔設計書だけ: `docs/noah/spec-124-teikibin-ledger.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L593)<br>
◐ 2026-11-27　**招待・1ボタン自動入力・広め方・Eveの役・安全**　— 招待案はtrial-300に置く。個人情報は1ボタンで自動入力。無検閲モデルは未回答。　〔設計書だけ: `docs/noah/trial-300.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L610)<br>
● 2026-11-27　**初回の体験で全員が 1 ボタン自動入力で登録する**　— 広め方は「これしたらお金稼げる」を優先。広告の書き方の法律確認は残る。　〔コードあり: `components/noah-profile.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1185)<br>
● 2026-11-26　**/noah/account は「パスキーで新しく始める」と「ログイン」を並べる**　— eSIM連携が準備中の間。完了後は returnTo の元Agentへ戻る。　〔コードあり: `components/noah-browser-access.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1370)<br>
◐ 2026-11-26　**先払いなしの収益利用とeSIM→本人専用クラウドを接続**　— 初期費用の負担者・予算・停止・配分・平均の条件を記す。確定ではない。　〔設計書だけ: `docs/services/noah-own-device.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L642)<br>
◐ 2026-11-26　**eSIM申込時の登録情報を他のAgentでも再利用して再入力を減らす**　— Apple/Googleの認証情報は配布しない。回線契約と任意の再利用同意を分離。　〔設計書だけ: `docs/structure/03-esim.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1369)<br>
◐ 2026-11-26　**専用eSIMから本人専用クラウドへの設計を画面とGitに明示**　— 入口は「準備中」「接続状況を確認」。認証・料金条件は変更しない。task135。　〔設計書だけ: `docs/services/noah-own-device.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L630)<br>
◐ 2026-11-25　**個人情報はシームレス登録。招待で広げる案**　— 連絡先から取り込む。銀行アプリの自動収集は採らない。Muse・Clubhouse型の招待。　〔設計書だけ: `docs/noah/trial-300.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L662)<br>
◐ 2026-11-23　**標準導入は専用eSIMを追加して管理クラウドに接続**　— 外部Agentは実行先・送信データ・権限・料金を確認して選ぶ。Wi-Fiからの公開試用も継続。　〔設計書だけ: `docs/structure/03-esim.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L734)<br>
◐ 2026-11-22　**スマホには、クラウドへの鍵となるeSIMを配る**　— 一般のAgentは実行先・権限・上限を選ぶ。配給は住所登録後に運営Dockが指定。　〔設計書だけ: `docs/structure/03-esim.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L762)<br>
◐ 2026-11-22　**eSIMで確認済みの本人にNoah専用の会員登録を重ねない**　— 検証済みのeSIM利用権と同じ所有者を引き継ぐ。自己申告で本人確認を代替しない。　〔設計書だけ: `docs/noah/first-use-architecture.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L792)<br>
◐ 2026-11-21 22:54　**規定で進める：K1〜K10 と eSIM の問い 11〜15 を既定で確定**　— 自社クラウドは借り物でもよい、クラウド月上限 $30、スマホの型は S。eSIM と カードだけを同じ値段で出して離脱率を比べる。　〔設計書だけ: `docs/compute-placement.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L823)<br>
◐ 2026-11-21 22:31　**eSIM はスマホと自社端末の両方に出す。2本目の型 S が既定**　— 利益は月額、従量は実費+30%。eSIM は URL 1つ→PWA、App Store アプリは作らない。　〔設計書だけ: `docs/structure/03-esim.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L825)<br>
◐ 2026-11-21　**eSIM・SIM は mii の Hub・専用端末・車向けの回線と鍵にする**　— 利益は月額から。iPhone の入口は URL 1つ（PWA）。新規サーバーは 0 台、電気代超過で黒殿へ移す。　〔設計書だけ: `docs/structure/03-esim.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L827)<br>
◌ 2026-10-16　**eSIMは固い契約のため、決済はリンク型を検討**　— アプリでも支払いは止まるが口座凍結まではない。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1095)<br>
◌ 2026-10-10　**eSIMを選ぶ理由は契約の重さと請求の強さ**　— アプリは消されるが回線は続く。「解約を難しくします」。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1073)<br>
◌ 2026-10-10　**鍵だけ渡す案は料金が取れる形が必要（未解決）**　— 料金が取れるものである必要がある。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1084)<br>
◌ 2026-10-07　**eSIM購入者にクラウドAI・RockstarOSの利用権を付ける**　— eSIM購入者にクラウドAI・RockstarOSの利用権を付ける。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1052)<br>
◌ 2026-10-07　**eSIMの良さ：契約が重く解約されにくい**　— 携帯代の意識線なので500円が急に引き落とされても違和感がなく、払えないと口座が止まる。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1058)<br>
◌ 2026-10-07　**最初から課金する：eSIMは800円ぐらい**　— 1000円でも取る。iCloud増量と同じ見せ方で、その人のクラウド枠を開ける。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1064)<br>
◌ 2026-10-07　**eSIM解約をロックし、3週間のエージェント契約を継ぎ足す**　— 「eSIMの中にOSが入っとって、その中にエージェントのソフトが入っとる」。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1059)<br>
