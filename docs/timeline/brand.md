# 見た目・ブランド・入口の年表

<!-- 手で直さない。`npm run timeline:sync` が data/spec-timeline.json から書き直します。 -->

[年表の入口](README.md)　点 94

## 2026-12

● 2026-12-29 09:06　**avoado.si の総称は Eve**　— エヴァを開くと相談画面を表示する。Noah は Agent 一覧の副画面として残す。　〔コードあり（使える）: `app/web-app-manifests.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L5)<br>
│<br>
● 2026-12-29 03:45　**Eve をメインにし、Noah をサブとして残す**　— 相談中も Noah の一覧を開け、一覧の Eve から相談へ戻れる。全員に Eve を最初に表示する（EVE\_HOME=on）。　〔コードあり（使える）: `components/noah-shell.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L10)<br>
│<br>
● 2026-12-29 03:19　**最初の画面は Eve のチャット。Agent のタイムラインは下の小さな棚**　— 全員に Eve を表示する。棚の上に「届いた物」を置く。　〔コードあり（使える）: `components/eve-home-shelf.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L11)<br>
│<br>
● 2026-12-27 05:30　**Noah と Eve の余白・字・角を、1 つの段にそろえる**　— 余白 8 段・字 7 段・角 4 段・太さ 4 つ。主軸は Apple の規格 1 つ。ぽよんとポップな図解は残す。段に無い値は検査が止める。　〔コードあり: `scripts/noah-design-scale.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L21)<br>
│<br>
● 2026-12-27 05:30　**デザインの道具 11 個を、1 枚の決まりにまとめて使う**　— 検査は impeccable、仕事の 1 行は affectUI、方舟の板は Matsynth。編集のたびに自動で動く設定は入れない。　〔コードあり: `docs/noah/design-tools-20261227.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L22)<br>
│<br>
◐ 2026-12-25 18:19　**「今のうち」は Pass の番号で言う（おまけは足さない）**　— 日付つきの枚数で言う。2026-12-13 の決定のまま。Claude の案で、本人の確認待ち。　〔設計書だけ: `docs/noah/agent-card-and-referral-20261225.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L61)<br>
│<br>
◐ 2026-12-25 18:19　**インスタ用の縦の絵（第 2 段）**　— リンクのカードが出ないので、4:5 と 9:16 の絵を保存できるようにする。作業票 404。　〔設計書だけ: `docs/noah/agent-card-and-referral-20261225.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L62)<br>
│<br>
◐ 2026-12-25　**小さい端末の売る時の名前は「マイコン」（仮）**　— 部屋の Tower と Hub は mii のまま。商標は未調査。　〔設計書だけ: `docs/structure/06-naming.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L112)　（主な分野: mii・RockstarOS）<br>
│<br>
◐ 2026-12-15　**Eve の作成画面を三つの案で比較する**　— 計器・遺伝子・一点集中の見本 3 つを 1 枚に並べ、本人が 1 つ選ぶ。選ぶまで、製品の型・トラ・見出しは変えない。　〔設計書だけ: `codex/tasks/371-eve-create-screen.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L151)　（主な分野: Eve の仕様）<br>
│<br>
◐ 2026-12-15　**avokado の入口で会社の目的を伝える**　— 短い見出しと画像で問いと取り組みを示し、最初の利用先へつなぐ。　〔設計書だけ: `design/avokado-entrance/README.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L150)<br>
│<br>
● 2026-12-14 15:05　**Eye は自分の住所（/eye/…）の中だけ。普通の頁には出さない**　— 普通の住所には保存した物があっても Eye を出さず、前の印は消す。/eye/&lt;住所&gt; がその頁の Eye。Eye の中で進んだ先も /eye/… のまま、アカウント無しで全部変えられる。　〔コードあり: `lib/eye/flag.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L222)　（主な分野: 進め方・リポジトリの決まり）<br>
│<br>
● 2026-12-14 14:32　**鍵を渡した人も、Eye の変更を公開できる**　— 運営者が作る鍵（期限・取り消し・すぐ公開か承認のあと）。文字と並びの変更だけ。どの鍵の変更かを残し、鍵ごとに全部戻せる。　〔コードあり: `lib/noah-eye-store.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L225)　（主な分野: 進め方・リポジトリの決まり）<br>
│<br>
● 2026-12-14 14:23　**Eye の変更を、運営者が本番へ公開する**　— 運営者が「公開する」を押すと全員の画面に出る。アカウントの無い人の変更はほかの人を変えない。設定 NOAH\_EYE\_PUBLISH（既定は閉）。　〔コードあり: `lib/noah-eye-api.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L224)　（主な分野: 進め方・リポジトリの決まり）<br>
│<br>
● 2026-12-14 14:23　**Eye で、押せばほかの頁へ進み、どの頁も変えられる**　— 選んだ部分をもう一度押すと（間が空いても）開くか押す。バーの 1 行目に開く・押す。帯の「ページ」でほかの頁へ。扉は 1 タブで 1 回。短い文字も選べる。　〔コードあり: `lib/eye/kit.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L223)　（主な分野: 進め方・リポジトリの決まり）<br>
│<br>
● 2026-12-13 23:54　**共通の管理者画面 Eye を本物の頁の上で avoado.si/eye に**　— 写しではなく本物の Noah の頁の上で動かす。入口 /eye。詳細やほかの頁へ Eye のまま進める。変えた物はこのブラウザの中だけ（段 2 の保存は別）。　〔コードあり: `docs/services/noah-eye.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L263)　（主な分野: 進め方・リポジトリの決まり）<br>
│<br>
● 2026-12-13 18:54　**名前: Pass・Cabin・Ark・寄港日**　— 「自由にブランドイメージに沿って考えてつけちゃって」。方舟に乗る券・船室・船・港でそろえた。　〔コードあり: `lib/noah-pass.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L294)<br>
│<br>
● 2026-12-13 18:54　**無料の画面は昭和のパソコン、eSIM の画面は 2027**　— 「無料版は昭和のパソコンのめっちゃ使いづらい画面と、有料版は2027年最新のサイトって感じ」。機能は消さない。　〔コードあり: `lib/noah-era.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L296)<br>
│<br>
◐ 2026-12-12　**機能は使われる既存ページの中に置く（部屋に家具）**　— Noah／Eve のフロントは機能を既存ページの中に置き、詳しさはページ内の子画面で開く。基準は画面構成の正本に置く。　〔設計書だけ: `docs/structure/04-eve-noa-amc-sky.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L330)<br>
│<br>
○ 2026-12-11 03:41　**外への言い方：Eve はビルドする道具、Noah は名義と取引の場**　— 本人「うん」。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L356)<br>
│<br>
● 2026-12-11 03:32　**戻るリンクを統一。人数・王冠・コメント数は5人未満で隠す**　— Noah内は「ホームへ戻る」、外は「Noahへ戻る」。　〔コードあり: `components/noah-inbox.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L359)<br>
│<br>
● 2026-12-08　**README を初見・投資家向けの入口に作り直す（task 193）**　— Noah・Eve・みんなの計算・mii を同格に。「公開中／試行中／設計中」の札。　〔コードあり: `README.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L366)<br>
│<br>
○ 2026-12-08　**入口ページは商品ページを参考に組み立てる**　— 大きい画像と短い説明を使い、見本を順に差し替える。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L153)<br>
│<br>
◐ 2026-12-08　**入口のページを Apple の製品ページのような形で作る**　— 要素は 1 個ずつ本人が変える。内容だけ avokado にして、デザインは手本と同じ。会話だけに残っていた決定。下書きと、部品を 1 個ずつ替える道具がある（作業票 390）。手本との照合と、出す事は、まだ。　〔設計書だけ: `design/avokado-entrance/README.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L318)<br>
│<br>
◐ 2026-12-06　**共通アカウントメニューからコンテストを外し Eve の末尾へ**　— 「コンテストに参加しませんか？」を Eve ページの最後に置く。　〔設計書だけ: `docs/structure/04-eve-noa-amc-sky.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L377)<br>
│<br>
○ 2026-12-05　**avoado.siの公開ソースは検証後にSitesへ反映**　— プロフィールの作品欄は既存のキャラクター素材を使い、未割当のAgentもIDからドット絵を表示。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L461)<br>
│<br>
● 2026-12-05　**Noahの共通ヘッダーを「Nöah」「学ぶ」に統一**　— Eveの相談を除く全画面。ホームの街角アンケートの表示と投票受付を終了。　〔コードあり: `components/noah-shell.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L398)<br>
│<br>
● 2026-12-05　**Noahの「端末・接続」の6項目を「操作の設定」にまとめる**　〔コードあり: `app/noah/preferences/page.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L424)<br>
│<br>
◐ 2026-12-05　**公開ページのアカウントメニューの項目と順序を揃える**　— ホーム・プロフィールを含む。　〔設計書だけ: `docs/structure/04-eve-noa-amc-sky.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L408)<br>
│<br>
◐ 2026-12-04　**監査の残りの判断を決めた（暗い表示・呼び名ほか）**　— 暗い表示のまま帯も黒・/noah の呼び名は「ホーム」・先頭の動画17本はそのまま・スマホの検索結果は一覧・WebPを先に出す。　〔設計書だけ: `docs/noah/audit-20261204.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L503)<br>

## 2026-11

● 2026-11-29　**指定15 URLはavoado.siで公開終了**　〔コードあり: `scripts/check-noah-domain.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1412)<br>
│<br>
◐ 2026-11-29　**読み込みは花形ロゴが反時計回りにオレンジ**　— 文字は読み上げ用に残す。　〔設計書だけ: `docs/services/noah-standalone-launch.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L576)<br>
│<br>
● 2026-11-29　**プロフィール上部で表示名と画像を編集する**　— 外部登録の情報や再利用の同意は個別に管理する。　〔コードあり: `components/noah-profile.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1419)<br>
│<br>
● 2026-11-29　**プロフィールは表示名と本人用の入口を先に表示し、外部登録情報と権限は折りたたむ**　〔コードあり: `components/noah-profile.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1418)<br>
│<br>
● 2026-11-29　**仕事の状況・送信履歴・保存の入口をプロフィールに置く**　— 使い方・制限は操作の設定から開く。　〔コードあり: `components/noah-profile.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1415)<br>
│<br>
◐ 2026-11-29　**Noahのヘッダーは三点ボタンにまとめる**　〔設計書だけ: `docs/noah/spec-129-usage-ring.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L586)<br>
│<br>
● 2026-11-29　**10画面への入口をNoahプロフィールにまとめる**　〔コードあり: `components/noah-profile.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1411)<br>
│<br>
● 2026-11-27　**登録情報(/aries)上部の「← タイムライン」を撤去**　— 見出しから表示。一覧への移動は共通ヘッダーのロゴを使う。　〔コードあり: `components/noah-profile.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1371)<br>
│<br>
● 2026-11-26 22:26　**タイガーはオフライン時だけ表示。オンライン読込は専用の小さな表示**　— 一覧内をゲームで置き換えない。dotsy詳細の重さは重複取得を整理して改善。　〔コードあり: `scripts/noah-offline-entry.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1360)<br>
│<br>
● 2026-11-26　**avoado.siの公開画面を必要なページだけに整理**　— 別企画・旧OS・テスト画面は公開しない。旧URLは条件を保って転送。task139。　〔コードあり: `scripts/check-noah-page-routes.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L645)<br>
│<br>
● 2026-11-26　**黒・白の表示モードを全Noah画面に反映する**　— 公開詳細・本人用詳細・利用条件・入力欄・口コミにも。写真・動画・図解の色は保持。2026-12-27 に、明るい・暗いの両方の色を全部定義し、読めない字を 431 か所から 0 にした（サインインなしの画面）。同じ日に、サインインした画面の 43 か所も 0 にした。　〔コードあり: `components/noah-service-shell.module.css`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1345)<br>
│<br>
● 2026-11-26　**既存画面12か所に星座名の短いURL**　— 人型アイコンから開く登録情報は \`/aries\`。　〔コードあり: `scripts/test-noah-profile-autofill-browser.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L627)<br>
│<br>
✕ 2026-11-26　**読み込み画面は既存のタイガーだけに統一**　— ロゴ・進捗バー・カード骨組みの別演出を撤去。行内待機は状態文のみ。　〔置き換え済み: `line 1041`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1358)<br>
│<br>
● 2026-11-26　**Noahの戻るボタンを外し、Nöahロゴから一覧へ戻る**　— Agent詳細のヘッダーと表紙の境界をなくし、表紙の上にロゴ・検索・メニューを重ねる。　〔コードあり: `scripts/build-noah-offline.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1354)<br>
│<br>
◐ 2026-11-26　**左側アイコン列を撤去し全項目を「…メニュー」へ（3回目）**　— 左ナビと常設下タブを再導入しない。　〔設計書だけ: `docs/structure/04-eve-noa-amc-sky.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L614)<br>
│<br>
◐ 2026-11-26　**左側アイコン列を撤去し全項目を「…メニュー」へ（再掲）**　— 295行と同じ内容。左ナビと常設下タブを再導入しない。　〔設計書だけ: `docs/structure/04-eve-noa-amc-sky.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L614)<br>
│<br>
◐ 2026-11-26　**左側アイコン列を撤去し全項目を「…メニュー」へ**　— Agentエンジニアリングもホームを含む共通メニューへ。左ナビと下タブは入れない。　〔設計書だけ: `docs/structure/04-eve-noa-amc-sky.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L614)<br>
│<br>
◐ 2026-11-26　**盾／スライダーの重複メニューを外し人型アイコンへ統一**　— ココナラ専用メニューを外す。権限設定は保持。　〔設計書だけ: `docs/structure/04-eve-noa-amc-sky.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L635)<br>
│<br>
◐ 2026-11-26　**公開ストアのヘッダー表記を Nöah にする**　〔設計書だけ: `docs/noah/store-public-shell-20261205.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L649)<br>
│<br>
● 2026-11-26　**黒白切替を /noah/preferences の「表示モード」へ移す**　— 映像上の太陽・月ボタンは撤去。既存の端末保存値を引き継ぐ。　〔コードあり: `scripts/test-noah-tap-feedback-browser.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1343)<br>
│<br>
◐ 2026-11-24　**Noah の旧ロゴを透過の現行ロゴに更新**　— favicon・Appleアイコン・公開Webの名前もNoah／Eveにそろえる。　〔設計書だけ: `docs/services/noah-standalone-launch.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L683)<br>
│<br>
◐ 2026-11-24　**avoado.si の公開サービスは Noah と Eve だけ**　— Mac接続・本人確認・戻り先にも RockstarOS／Rockstar ID を公開名として出さない。　〔設計書だけ: `docs/services/noah-standalone-launch.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L687)<br>
│<br>
● 2026-11-24　**ストア特集と作者画面に黄金比（約1.618対1）**　— 特集・注目欄、Eveの作者画面の主列と操作列。狭い幅では一列で読める。　〔コードあり: `components/noah-engineering-columns.module.css`〕　[出どころ](../structure/07-decisions-from-minutes.md#L695)<br>
│<br>
● 2026-11-23　**Noahのブランドカラーはオレンジ。下部は「マイAgent」に集約**　— App Store のように特集・一覧・詳細で選ぶ。「Agent」「実行中」「保存」を「マイAgent」に。　〔コードあり: `components/noah-store-entry.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L728)<br>
│<br>
● 2026-11-22　**NoahのURL共有にOpen GraphとXの大型画像カードを設定**　— / と /noah の初期HTMLに画像・タイトル・説明を出し、画像を未認証で配信。　〔コードあり: `lib/noah-share-metadata.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1246)<br>
│<br>
○ 2026-11-22　**Noahのブラウザタブは透過版の正式花形ロゴ**　— 元画像を保持したSVGで薄い白背景も除く。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L795)<br>
│<br>
● 2026-11-22　**ローディングは花形ロゴだけ。タップと成功に振動**　— タップは短い振動と押し込み、成功は二連の振動。振動無効と動きを減らす設定に対応。ゲーム・おすすめは足さない。　〔コードあり: `components/noah-navigation-feel.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L808)<br>
│<br>
● 2026-11-22　**接続中は花形ロゴの待機画面、成功時だけポコ音と振動**　— 失敗・再表示では成功音を鳴らさない。音と振動は端末別に解除できる。　〔コードあり: `lib/noah-haptics.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1255)<br>
│<br>
● 2026-11-22　**ロード画面を静かなスケルトンと小さなロゴに変更**　— 大きく揺れるロゴと光彩背景を廃止。動きを減らす設定を保持。　〔コードあり: `components/noah-sns.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1250)<br>
│<br>
● 2026-11-22　**通常タップにも短い音・振動・押し込みの反応**　— 連打・無効操作では重ねない。「MCP公式台帳」ラベルはカードから外し詳細へ。　〔コードあり: `lib/noah-haptics.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1265)<br>
│<br>
○ 2026-11-22　**ホームから法人向け導入準備と組合せガイドの告知枠を撤去**　— Agentを探して使う共通一覧へ統一。案内ページ・データは維持。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L1248)<br>
│<br>
● 2026-11-22　**本人採用の12画面にNoahを統一（4タブ・6言語・RTL）**　— 常設4タブ（タイムライン・Agent・実行中・成果）、委任設定、花形ロゴloading、短い振動。　〔コードあり: `scripts/build-noah-locale-tables.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1234)<br>
│<br>
○ 2026-11-21　**Noahの説明文を削減し、詳細は項目別に開く**　— Mac接続は3ステップとコマンドのコピー操作に整理。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L1232)<br>
│<br>
● 2026-11-21　**OS なしで avoado.si/noah の独立サービスにする**　— OS runtime・コミュニティーOSを起動しない。タイムライン→Agent探索→実行中→成果が主導線。Mac/OS導入を条件にしない。　〔コードあり: `components/noah-navigation-feel.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L818)<br>
│<br>
● 2026-11-21　**Noahのマークは会社のロゴ（avokado花形ロゴ）**　— 独自のn.マークを廃止し public/company-mark.png を使う。白・チャコール＋紫の操作色。　〔コードあり: `scripts/build-company-brand.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1216)<br>
│<br>
◐ 2026-11-20　**メニューは白地・細い区切り線のコンパクトな一覧**　— 大きな角丸カード・紫の面を減らす。紫は現在地と主要操作だけ。　〔設計書だけ: `docs/noah/store-public-shell-20261205.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1210)<br>
│<br>
✕ 2026-11-20　**「xと同じフロント」: 左ナビ・中央タイムライン・右検索の3カラム**　— 白地と紫のアクセント、下線タブ、区切り線の投稿、モバイル下部ナビ。　〔置き換え済み: `line 916`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1202)<br>
│<br>
● 2026-11-20　**「機能一覧いらない」: 機能一覧ページと入口を廃止**　— 旧 /noah/features はタイムラインへ戻す。　〔コードあり: `scripts/check-noah-page-routes.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1214)<br>
│<br>
● 2026-11-20　**機能一覧の「追加機能とヘルプ」を廃止しヘルプ導線も外す**　— 保存内容・共通機能の実装は削除しない。　〔コードあり: `scripts/check-noah-page-routes.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1212)<br>
│<br>
◐ 2026-11-20　**下部5項目を「メニュー」1ボタンにまとめる**　— 現在地を併記し、開くと5項目をアイコン・短い説明付きで選べる。　〔設計書だけ: `docs/noah/store-public-shell-20261205.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1204)<br>
│<br>
◐ 2026-11-20　**Noah単体は共通基盤を使い専用のトップ・メニューで完結**　— 紫を基調とする。リポジトリ・配備先の分離や本番切り替えは今回しない。　〔設計書だけ: `docs/services/noah-standalone-launch.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1196)<br>
│<br>
◐ 2026-11-19　**「Sky」などの名前は廃止。README に反映し古い情報を整理**　— 会話だけに残っていた決定。2026-12-13 に記録へ足した。　〔設計書だけ: `docs/structure/06-naming.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L318)<br>
│<br>
◌ 2026-11-18　**avoado.si の Noah は準備までで公開しない**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L842)<br>
│<br>
◌ 2026-11-18　**avoado.si/noah に公開カタログ・検索・詳細を追加**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L844)<br>
│<br>
◌ 2026-11-18　**Noah 統一：ニュース・投稿・Agent検索を同じ Noah に**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L840)<br>
│<br>
◌ 2026-11-18　**統合タイムラインを avoado.si に公開してよい**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L836)<br>
│<br>
◌ 2026-11-18　**公開版の配信ヘッダーを直し、PR #319 を main へ**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L834)<br>
│<br>
◌ 2026-11-18　**Noah と Eve の上段切替を同じ「Noah / Eve」に統一**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L830)<br>
│<br>
◌ 2026-11-18　**旧 Noah・Sky の公開画面を現行 Noah の共通シェルへ統合**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L832)<br>
│<br>
◌ 2026-11-18　**ニュース・投稿・Agent紹介を一本の混合タイムラインにする**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L838)<br>
│<br>
◌ 2026-11-02　**公開入口は Eve と Noah の2つ。Jennifer は復活しない**　— Noah から Eve へ往復できる導線を保つ。内部名とAPI/D1識別子は互換維持。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1188)<br>

## 2026-10

◌ 2026-10-28　**CM：柱・儀式モチーフを動画ごとに隠し考察させる**　— フリーメイソンの儀式を少しずつ隠す。インスタも要素を隠す。参考：1984年CM。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1107)<br>
│<br>
◌ 2026-10-27　**ミニでなくミー（MII）にしたい（商標懸念）**　— ドメインはそのまま。壁に映ったアボカドを柄に。カーテンは赤。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1100)<br>
│<br>
◌ 2026-10-27　**CM：Eyes Wide Shutオマージュ30秒、サイトで自動再生**　— 赤カーテン中央にアボカドロゴ→プロビデンスの目。今できる機能（音声・バイブコーディング）を説明。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1101)<br>
│<br>
◌ 2026-10-27　**書類上は「アボカドとミニだけ出す」**　— RockstarOSは増える。表記を統一（Apple→iPhone→Siriのように階層）。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1106)<br>
│<br>
◌ 2026-10-07　**ドメインavocadomini.siを取得**　— サイトはまだ。いらんページが多すぎる。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1062)<br>

## 2026-09

◌ 2026-09-12　**CM最後の10秒でOSの中身を説明、黒画面演出**　— 40秒なら最初の5秒を変えるだけで量産できる（7割は5秒で離脱）。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L978)<br>
│<br>
◌ 2026-09-12　**動画・Webサイトは全部英語（海外市場向け）**　— 日本国内向けではなく海外市場向け。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L977)<br>
│<br>
◌ 2026-09-12　**CMは1本完成後、1本20ドル程度で量産へ**　— 今作るのは「ナポレオン」動画の最後に載せる約40秒の単体動画。オレンジアイコンのアカウントの人物で作る。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L976)<br>
│<br>
◌ 2026-09-12　**アカウント名「Noah」はノエルの英語圏の別名**　— コロナ抗体症界隈の偽名。docs 04のNoa（道具をつなぐ役）とは別物。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L988)<br>
│<br>
◌ 2026-09-12　**ロゴは「目だけ」のフクロウ（プロビデンスの目）**　— 黄金比で作るリポを使う。動物は未決。陰謀論向けOSならキングギドラ。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L985)<br>
│<br>
◌ 2026-09-03　**オンサロ課金「アボカド Pro」とavocadomini.ai**　— オンサロ課金、「アボカド🥑 Pro」、avocadomini.ai。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L950)<br>
│<br>
◌ 2026-09-02　**最低限必要：ボタン・動画・3つのドメイン**　— 機能が使えるボタン、動画、avocadopro.ai / avocadomini.ai / avocadomax.ai。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L944)<br>

## 2026-08

◌ 2026-08-31　**広告はカッコよく。12本×10秒動画**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L938)<br>
│<br>
◌ 2026-08-30　**LifeManagerを違う名前に変えて限定路線**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L933)<br>
● 2026-12-29 09:06　**avoado.si の総称は Eve**　— エヴァを開くと相談画面を表示する。Noah は Agent 一覧の副画面として残す。　〔コードあり（使える）: `app/web-app-manifests.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L6)<br>
● 2026-12-29 03:45　**Eve をメインにし、Noah をサブとして残す**　— 相談中も Noah の一覧を開け、一覧の Eve から相談へ戻れる。全員に Eve を最初に表示する（EVE\_HOME=on）。　〔コードあり（使える）: `components/noah-shell.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L11)<br>
● 2026-12-29 03:19　**最初の画面は Eve のチャット。Agent のタイムラインは下の小さな棚**　— 全員に Eve を表示する。棚の上に「届いた物」を置く。　〔コードあり（使える）: `components/eve-home-shelf.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L12)<br>
● 2026-12-27 05:30　**Noah と Eve の余白・字・角を、1 つの段にそろえる**　— 余白 8 段・字 7 段・角 4 段・太さ 4 つ。主軸は Apple の規格 1 つ。ぽよんとポップな図解は残す。段に無い値は検査が止める。　〔コードあり: `scripts/noah-design-scale.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L22)<br>
● 2026-12-27 05:30　**デザインの道具 11 個を、1 枚の決まりにまとめて使う**　— 検査は impeccable、仕事の 1 行は affectUI、方舟の板は Matsynth。編集のたびに自動で動く設定は入れない。　〔コードあり: `docs/noah/design-tools-20261227.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L23)<br>
◐ 2026-12-25 18:19　**「今のうち」は Pass の番号で言う（おまけは足さない）**　— 日付つきの枚数で言う。2026-12-13 の決定のまま。Claude の案で、本人の確認待ち。　〔設計書だけ: `docs/noah/agent-card-and-referral-20261225.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L62)<br>
◐ 2026-12-25 18:19　**インスタ用の縦の絵（第 2 段）**　— リンクのカードが出ないので、4:5 と 9:16 の絵を保存できるようにする。作業票 404。　〔設計書だけ: `docs/noah/agent-card-and-referral-20261225.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L63)<br>
◐ 2026-12-25　**小さい端末の売る時の名前は「マイコン」（仮）**　— 部屋の Tower と Hub は mii のまま。商標は未調査。　〔設計書だけ: `docs/structure/06-naming.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L113)　（主な分野: mii・RockstarOS）<br>
◐ 2026-12-15　**Eve の作成画面を三つの案で比較する**　— 計器・遺伝子・一点集中の見本 3 つを 1 枚に並べ、本人が 1 つ選ぶ。選ぶまで、製品の型・トラ・見出しは変えない。　〔設計書だけ: `codex/tasks/371-eve-create-screen.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L152)　（主な分野: Eve の仕様）<br>
◐ 2026-12-15　**avokado の入口で会社の目的を伝える**　— 短い見出しと画像で問いと取り組みを示し、最初の利用先へつなぐ。　〔設計書だけ: `design/avokado-entrance/README.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L151)<br>
● 2026-12-14 15:05　**Eye は自分の住所（/eye/…）の中だけ。普通の頁には出さない**　— 普通の住所には保存した物があっても Eye を出さず、前の印は消す。/eye/&lt;住所&gt; がその頁の Eye。Eye の中で進んだ先も /eye/… のまま、アカウント無しで全部変えられる。　〔コードあり: `lib/eye/flag.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L223)　（主な分野: 進め方・リポジトリの決まり）<br>
● 2026-12-14 14:32　**鍵を渡した人も、Eye の変更を公開できる**　— 運営者が作る鍵（期限・取り消し・すぐ公開か承認のあと）。文字と並びの変更だけ。どの鍵の変更かを残し、鍵ごとに全部戻せる。　〔コードあり: `lib/noah-eye-store.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L226)　（主な分野: 進め方・リポジトリの決まり）<br>
● 2026-12-14 14:23　**Eye の変更を、運営者が本番へ公開する**　— 運営者が「公開する」を押すと全員の画面に出る。アカウントの無い人の変更はほかの人を変えない。設定 NOAH\_EYE\_PUBLISH（既定は閉）。　〔コードあり: `lib/noah-eye-api.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L225)　（主な分野: 進め方・リポジトリの決まり）<br>
● 2026-12-14 14:23　**Eye で、押せばほかの頁へ進み、どの頁も変えられる**　— 選んだ部分をもう一度押すと（間が空いても）開くか押す。バーの 1 行目に開く・押す。帯の「ページ」でほかの頁へ。扉は 1 タブで 1 回。短い文字も選べる。　〔コードあり: `lib/eye/kit.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L224)　（主な分野: 進め方・リポジトリの決まり）<br>
● 2026-12-13 23:54　**共通の管理者画面 Eye を本物の頁の上で avoado.si/eye に**　— 写しではなく本物の Noah の頁の上で動かす。入口 /eye。詳細やほかの頁へ Eye のまま進める。変えた物はこのブラウザの中だけ（段 2 の保存は別）。　〔コードあり: `docs/services/noah-eye.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L264)　（主な分野: 進め方・リポジトリの決まり）<br>
● 2026-12-13 18:54　**名前: Pass・Cabin・Ark・寄港日**　— 「自由にブランドイメージに沿って考えてつけちゃって」。方舟に乗る券・船室・船・港でそろえた。　〔コードあり: `lib/noah-pass.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L295)<br>
● 2026-12-13 18:54　**無料の画面は昭和のパソコン、eSIM の画面は 2027**　— 「無料版は昭和のパソコンのめっちゃ使いづらい画面と、有料版は2027年最新のサイトって感じ」。機能は消さない。　〔コードあり: `lib/noah-era.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L297)<br>
◐ 2026-12-12　**機能は使われる既存ページの中に置く（部屋に家具）**　— Noah／Eve のフロントは機能を既存ページの中に置き、詳しさはページ内の子画面で開く。基準は画面構成の正本に置く。　〔設計書だけ: `docs/structure/04-eve-noa-amc-sky.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L331)<br>
○ 2026-12-11 03:41　**外への言い方：Eve はビルドする道具、Noah は名義と取引の場**　— 本人「うん」。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L357)<br>
● 2026-12-11 03:32　**戻るリンクを統一。人数・王冠・コメント数は5人未満で隠す**　— Noah内は「ホームへ戻る」、外は「Noahへ戻る」。　〔コードあり: `components/noah-inbox.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L360)<br>
● 2026-12-08　**README を初見・投資家向けの入口に作り直す（task 193）**　— Noah・Eve・みんなの計算・mii を同格に。「公開中／試行中／設計中」の札。　〔コードあり: `README.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L367)<br>
○ 2026-12-08　**入口ページは商品ページを参考に組み立てる**　— 大きい画像と短い説明を使い、見本を順に差し替える。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L154)<br>
◐ 2026-12-08　**入口のページを Apple の製品ページのような形で作る**　— 要素は 1 個ずつ本人が変える。内容だけ avokado にして、デザインは手本と同じ。会話だけに残っていた決定。下書きと、部品を 1 個ずつ替える道具がある（作業票 390）。手本との照合と、出す事は、まだ。　〔設計書だけ: `design/avokado-entrance/README.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L319)<br>
◐ 2026-12-06　**共通アカウントメニューからコンテストを外し Eve の末尾へ**　— 「コンテストに参加しませんか？」を Eve ページの最後に置く。　〔設計書だけ: `docs/structure/04-eve-noa-amc-sky.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L378)<br>
○ 2026-12-05　**avoado.siの公開ソースは検証後にSitesへ反映**　— プロフィールの作品欄は既存のキャラクター素材を使い、未割当のAgentもIDからドット絵を表示。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L462)<br>
● 2026-12-05　**Noahの共通ヘッダーを「Nöah」「学ぶ」に統一**　— Eveの相談を除く全画面。ホームの街角アンケートの表示と投票受付を終了。　〔コードあり: `components/noah-shell.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L399)<br>
● 2026-12-05　**Noahの「端末・接続」の6項目を「操作の設定」にまとめる**　〔コードあり: `app/noah/preferences/page.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L425)<br>
◐ 2026-12-05　**公開ページのアカウントメニューの項目と順序を揃える**　— ホーム・プロフィールを含む。　〔設計書だけ: `docs/structure/04-eve-noa-amc-sky.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L409)<br>
◐ 2026-12-04　**監査の残りの判断を決めた（暗い表示・呼び名ほか）**　— 暗い表示のまま帯も黒・/noah の呼び名は「ホーム」・先頭の動画17本はそのまま・スマホの検索結果は一覧・WebPを先に出す。　〔設計書だけ: `docs/noah/audit-20261204.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L504)<br>
● 2026-11-29　**指定15 URLはavoado.siで公開終了**　〔コードあり: `scripts/check-noah-domain.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1413)<br>
◐ 2026-11-29　**読み込みは花形ロゴが反時計回りにオレンジ**　— 文字は読み上げ用に残す。　〔設計書だけ: `docs/services/noah-standalone-launch.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L577)<br>
● 2026-11-29　**プロフィール上部で表示名と画像を編集する**　— 外部登録の情報や再利用の同意は個別に管理する。　〔コードあり: `components/noah-profile.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1420)<br>
● 2026-11-29　**プロフィールは表示名と本人用の入口を先に表示し、外部登録情報と権限は折りたたむ**　〔コードあり: `components/noah-profile.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1419)<br>
● 2026-11-29　**仕事の状況・送信履歴・保存の入口をプロフィールに置く**　— 使い方・制限は操作の設定から開く。　〔コードあり: `components/noah-profile.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1416)<br>
◐ 2026-11-29　**Noahのヘッダーは三点ボタンにまとめる**　〔設計書だけ: `docs/noah/spec-129-usage-ring.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L587)<br>
● 2026-11-29　**10画面への入口をNoahプロフィールにまとめる**　〔コードあり: `components/noah-profile.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1412)<br>
● 2026-11-27　**登録情報(/aries)上部の「← タイムライン」を撤去**　— 見出しから表示。一覧への移動は共通ヘッダーのロゴを使う。　〔コードあり: `components/noah-profile.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1372)<br>
● 2026-11-26 22:26　**タイガーはオフライン時だけ表示。オンライン読込は専用の小さな表示**　— 一覧内をゲームで置き換えない。dotsy詳細の重さは重複取得を整理して改善。　〔コードあり: `scripts/noah-offline-entry.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1361)<br>
● 2026-11-26　**avoado.siの公開画面を必要なページだけに整理**　— 別企画・旧OS・テスト画面は公開しない。旧URLは条件を保って転送。task139。　〔コードあり: `scripts/check-noah-page-routes.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L646)<br>
● 2026-11-26　**黒・白の表示モードを全Noah画面に反映する**　— 公開詳細・本人用詳細・利用条件・入力欄・口コミにも。写真・動画・図解の色は保持。2026-12-27 に、明るい・暗いの両方の色を全部定義し、読めない字を 431 か所から 0 にした（サインインなしの画面）。同じ日に、サインインした画面の 43 か所も 0 にした。　〔コードあり: `components/noah-service-shell.module.css`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1346)<br>
● 2026-11-26　**既存画面12か所に星座名の短いURL**　— 人型アイコンから開く登録情報は \`/aries\`。　〔コードあり: `scripts/test-noah-profile-autofill-browser.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L628)<br>
✕ 2026-11-26　**読み込み画面は既存のタイガーだけに統一**　— ロゴ・進捗バー・カード骨組みの別演出を撤去。行内待機は状態文のみ。　〔置き換え済み: `line 1041`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1359)<br>
● 2026-11-26　**Noahの戻るボタンを外し、Nöahロゴから一覧へ戻る**　— Agent詳細のヘッダーと表紙の境界をなくし、表紙の上にロゴ・検索・メニューを重ねる。　〔コードあり: `scripts/build-noah-offline.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1355)<br>
◐ 2026-11-26　**左側アイコン列を撤去し全項目を「…メニュー」へ（3回目）**　— 左ナビと常設下タブを再導入しない。　〔設計書だけ: `docs/structure/04-eve-noa-amc-sky.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L615)<br>
◐ 2026-11-26　**左側アイコン列を撤去し全項目を「…メニュー」へ（再掲）**　— 295行と同じ内容。左ナビと常設下タブを再導入しない。　〔設計書だけ: `docs/structure/04-eve-noa-amc-sky.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L615)<br>
◐ 2026-11-26　**左側アイコン列を撤去し全項目を「…メニュー」へ**　— Agentエンジニアリングもホームを含む共通メニューへ。左ナビと下タブは入れない。　〔設計書だけ: `docs/structure/04-eve-noa-amc-sky.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L615)<br>
◐ 2026-11-26　**盾／スライダーの重複メニューを外し人型アイコンへ統一**　— ココナラ専用メニューを外す。権限設定は保持。　〔設計書だけ: `docs/structure/04-eve-noa-amc-sky.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L636)<br>
◐ 2026-11-26　**公開ストアのヘッダー表記を Nöah にする**　〔設計書だけ: `docs/noah/store-public-shell-20261205.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L650)<br>
● 2026-11-26　**黒白切替を /noah/preferences の「表示モード」へ移す**　— 映像上の太陽・月ボタンは撤去。既存の端末保存値を引き継ぐ。　〔コードあり: `scripts/test-noah-tap-feedback-browser.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1344)<br>
◐ 2026-11-24　**Noah の旧ロゴを透過の現行ロゴに更新**　— favicon・Appleアイコン・公開Webの名前もNoah／Eveにそろえる。　〔設計書だけ: `docs/services/noah-standalone-launch.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L684)<br>
◐ 2026-11-24　**avoado.si の公開サービスは Noah と Eve だけ**　— Mac接続・本人確認・戻り先にも RockstarOS／Rockstar ID を公開名として出さない。　〔設計書だけ: `docs/services/noah-standalone-launch.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L688)<br>
● 2026-11-24　**ストア特集と作者画面に黄金比（約1.618対1）**　— 特集・注目欄、Eveの作者画面の主列と操作列。狭い幅では一列で読める。　〔コードあり: `components/noah-engineering-columns.module.css`〕　[出どころ](../structure/07-decisions-from-minutes.md#L696)<br>
● 2026-11-23　**Noahのブランドカラーはオレンジ。下部は「マイAgent」に集約**　— App Store のように特集・一覧・詳細で選ぶ。「Agent」「実行中」「保存」を「マイAgent」に。　〔コードあり: `components/noah-store-entry.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L729)<br>
● 2026-11-22　**NoahのURL共有にOpen GraphとXの大型画像カードを設定**　— / と /noah の初期HTMLに画像・タイトル・説明を出し、画像を未認証で配信。　〔コードあり: `lib/noah-share-metadata.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1247)<br>
○ 2026-11-22　**Noahのブラウザタブは透過版の正式花形ロゴ**　— 元画像を保持したSVGで薄い白背景も除く。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L796)<br>
● 2026-11-22　**ローディングは花形ロゴだけ。タップと成功に振動**　— タップは短い振動と押し込み、成功は二連の振動。振動無効と動きを減らす設定に対応。ゲーム・おすすめは足さない。　〔コードあり: `components/noah-navigation-feel.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L809)<br>
● 2026-11-22　**接続中は花形ロゴの待機画面、成功時だけポコ音と振動**　— 失敗・再表示では成功音を鳴らさない。音と振動は端末別に解除できる。　〔コードあり: `lib/noah-haptics.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1256)<br>
● 2026-11-22　**ロード画面を静かなスケルトンと小さなロゴに変更**　— 大きく揺れるロゴと光彩背景を廃止。動きを減らす設定を保持。　〔コードあり: `components/noah-sns.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1251)<br>
● 2026-11-22　**通常タップにも短い音・振動・押し込みの反応**　— 連打・無効操作では重ねない。「MCP公式台帳」ラベルはカードから外し詳細へ。　〔コードあり: `lib/noah-haptics.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1266)<br>
○ 2026-11-22　**ホームから法人向け導入準備と組合せガイドの告知枠を撤去**　— Agentを探して使う共通一覧へ統一。案内ページ・データは維持。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L1249)<br>
● 2026-11-22　**本人採用の12画面にNoahを統一（4タブ・6言語・RTL）**　— 常設4タブ（タイムライン・Agent・実行中・成果）、委任設定、花形ロゴloading、短い振動。　〔コードあり: `scripts/build-noah-locale-tables.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1235)<br>
○ 2026-11-21　**Noahの説明文を削減し、詳細は項目別に開く**　— Mac接続は3ステップとコマンドのコピー操作に整理。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L1233)<br>
● 2026-11-21　**OS なしで avoado.si/noah の独立サービスにする**　— OS runtime・コミュニティーOSを起動しない。タイムライン→Agent探索→実行中→成果が主導線。Mac/OS導入を条件にしない。　〔コードあり: `components/noah-navigation-feel.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L819)<br>
● 2026-11-21　**Noahのマークは会社のロゴ（avokado花形ロゴ）**　— 独自のn.マークを廃止し public/company-mark.png を使う。白・チャコール＋紫の操作色。　〔コードあり: `scripts/build-company-brand.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1217)<br>
◐ 2026-11-20　**メニューは白地・細い区切り線のコンパクトな一覧**　— 大きな角丸カード・紫の面を減らす。紫は現在地と主要操作だけ。　〔設計書だけ: `docs/noah/store-public-shell-20261205.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1211)<br>
✕ 2026-11-20　**「xと同じフロント」: 左ナビ・中央タイムライン・右検索の3カラム**　— 白地と紫のアクセント、下線タブ、区切り線の投稿、モバイル下部ナビ。　〔置き換え済み: `line 916`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1203)<br>
● 2026-11-20　**「機能一覧いらない」: 機能一覧ページと入口を廃止**　— 旧 /noah/features はタイムラインへ戻す。　〔コードあり: `scripts/check-noah-page-routes.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1215)<br>
● 2026-11-20　**機能一覧の「追加機能とヘルプ」を廃止しヘルプ導線も外す**　— 保存内容・共通機能の実装は削除しない。　〔コードあり: `scripts/check-noah-page-routes.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1213)<br>
◐ 2026-11-20　**下部5項目を「メニュー」1ボタンにまとめる**　— 現在地を併記し、開くと5項目をアイコン・短い説明付きで選べる。　〔設計書だけ: `docs/noah/store-public-shell-20261205.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1205)<br>
◐ 2026-11-20　**Noah単体は共通基盤を使い専用のトップ・メニューで完結**　— 紫を基調とする。リポジトリ・配備先の分離や本番切り替えは今回しない。　〔設計書だけ: `docs/services/noah-standalone-launch.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1197)<br>
◐ 2026-11-19　**「Sky」などの名前は廃止。README に反映し古い情報を整理**　— 会話だけに残っていた決定。2026-12-13 に記録へ足した。　〔設計書だけ: `docs/structure/06-naming.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L319)<br>
◌ 2026-11-18　**avoado.si の Noah は準備までで公開しない**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L843)<br>
◌ 2026-11-18　**avoado.si/noah に公開カタログ・検索・詳細を追加**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L845)<br>
◌ 2026-11-18　**Noah 統一：ニュース・投稿・Agent検索を同じ Noah に**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L841)<br>
◌ 2026-11-18　**統合タイムラインを avoado.si に公開してよい**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L837)<br>
◌ 2026-11-18　**公開版の配信ヘッダーを直し、PR #319 を main へ**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L835)<br>
◌ 2026-11-18　**Noah と Eve の上段切替を同じ「Noah / Eve」に統一**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L831)<br>
◌ 2026-11-18　**旧 Noah・Sky の公開画面を現行 Noah の共通シェルへ統合**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L833)<br>
◌ 2026-11-18　**ニュース・投稿・Agent紹介を一本の混合タイムラインにする**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L839)<br>
◌ 2026-11-02　**公開入口は Eve と Noah の2つ。Jennifer は復活しない**　— Noah から Eve へ往復できる導線を保つ。内部名とAPI/D1識別子は互換維持。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1189)<br>
◌ 2026-10-28　**CM：柱・儀式モチーフを動画ごとに隠し考察させる**　— フリーメイソンの儀式を少しずつ隠す。インスタも要素を隠す。参考：1984年CM。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1108)<br>
◌ 2026-10-27　**ミニでなくミー（MII）にしたい（商標懸念）**　— ドメインはそのまま。壁に映ったアボカドを柄に。カーテンは赤。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1101)<br>
◌ 2026-10-27　**CM：Eyes Wide Shutオマージュ30秒、サイトで自動再生**　— 赤カーテン中央にアボカドロゴ→プロビデンスの目。今できる機能（音声・バイブコーディング）を説明。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1102)<br>
◌ 2026-10-27　**書類上は「アボカドとミニだけ出す」**　— RockstarOSは増える。表記を統一（Apple→iPhone→Siriのように階層）。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1107)<br>
◌ 2026-10-07　**ドメインavocadomini.siを取得**　— サイトはまだ。いらんページが多すぎる。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1063)<br>
◌ 2026-09-12　**CM最後の10秒でOSの中身を説明、黒画面演出**　— 40秒なら最初の5秒を変えるだけで量産できる（7割は5秒で離脱）。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L979)<br>
◌ 2026-09-12　**動画・Webサイトは全部英語（海外市場向け）**　— 日本国内向けではなく海外市場向け。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L978)<br>
◌ 2026-09-12　**CMは1本完成後、1本20ドル程度で量産へ**　— 今作るのは「ナポレオン」動画の最後に載せる約40秒の単体動画。オレンジアイコンのアカウントの人物で作る。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L977)<br>
◌ 2026-09-12　**アカウント名「Noah」はノエルの英語圏の別名**　— コロナ抗体症界隈の偽名。docs 04のNoa（道具をつなぐ役）とは別物。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L989)<br>
◌ 2026-09-12　**ロゴは「目だけ」のフクロウ（プロビデンスの目）**　— 黄金比で作るリポを使う。動物は未決。陰謀論向けOSならキングギドラ。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L986)<br>
◌ 2026-09-03　**オンサロ課金「アボカド Pro」とavocadomini.ai**　— オンサロ課金、「アボカド🥑 Pro」、avocadomini.ai。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L951)<br>
◌ 2026-09-02　**最低限必要：ボタン・動画・3つのドメイン**　— 機能が使えるボタン、動画、avocadopro.ai / avocadomini.ai / avocadomax.ai。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L945)<br>
◌ 2026-08-31　**広告はカッコよく。12本×10秒動画**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L939)<br>
◌ 2026-08-30　**LifeManagerを違う名前に変えて限定路線**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L934)<br>
