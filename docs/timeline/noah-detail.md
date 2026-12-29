# Agent の詳細（ディテール）の年表

<!-- 手で直さない。`npm run timeline:sync` が data/spec-timeline.json から書き直します。 -->

[年表の入口](README.md)　点 68

## 2026-12

● 2026-12-29　**avoado.si 4 ページの公開を終了する**　— 旧URLは410にし、計算共有規約本文は /noah/terms#compute-sharing に残す。設定導線は /noah/preferences に集約し、Proのアカウント取り込み先を閉じる。　〔コードあり〕　[出どころ](../structure/07-decisions-from-minutes.md#L2)<br>
│<br>
● 2026-12-27　**年表はコードの有無と利用条件を分ける**　— 設定、途中の作業、既定画面を区別する。利用欄が無い点は使えるか未確認。開発環境の年表生成で検査。　〔コードあり（使える）: `scripts/spec-timeline.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L30)　（主な分野: 進め方・リポジトリの決まり）<br>
│<br>
◐ 2026-12-25 18:19　**カードの困りごとの 1 行（言葉の 3 段）**　— 書いた言葉 → 今ある困りごとの文 → 説明の最初の 1 文。書いた言葉は規則の確かめと本人の見方を通す。作業票 401。　〔設計書だけ: `docs/noah/agent-card-and-referral-20261225.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L56)<br>
│<br>
◐ 2026-12-25 18:19　**Agent ごとのカード（SNS に貼ると出る絵）**　— 困りごとの 1 行・動き方の図・名前・成果までの棒・「接続」の印。型 4 つの見本から本人が選ぶ。設定は閉。作業票 400。　〔設計書だけ: `docs/noah/agent-card-and-referral-20261225.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L55)<br>
│<br>
● 2026-12-25　**作業のコマの終わりに、題と件数と 5 秒の動きを無料で見せる**　— 100 円の案は置き換え済み。人に送る絵には、成果の文字を入れない。実際の画面では未確認。　〔コードあり: `components/noah-work-panels.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L67)<br>
│<br>
● 2026-12-25　**作業のコマ: 始めた 1 コマ・動きの保存・ホームの終わりの 1 枚**　— 端末の中だけで作る。画面の外の通知に絵を付ける事は保留。実機は未確認。　〔コードあり: `lib/noah-panel-export.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L68)<br>
│<br>
● 2026-12-25　**ホームで成果を受け取る**　— Agentをつなぐ前に返る物と受取先を確認し、ホームから受け取った仕事を開く。　〔コードあり: `components/noah-result-timeline.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L169)　（主な分野: Noah の棚・検索・集める仕組み）<br>
│<br>
● 2026-12-22　**Agent詳細の見本 d「成果」**　— 本人の照合済みの着金を表示する。既定は a。作業票 324。　〔コードあり: `components/noah-detail-top.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L176)<br>
│<br>
● 2026-12-14 03:56　**掲載中の詳細は片手間に。一番上は見本 3 つから選ぶ**　— チャートと売り買いを主役にせず、小さくして下へ置く。一番上は新しい見本 A・B・C を作って本人が選ぶ。出す数は、つないだ人の数とコメント。作業票 276 の画面は ?view=market の市場のページとして残す（設計書 3 章、作業票 297）。　〔コードあり: `components/noah-detail-top.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L237)<br>
│<br>
● 2026-12-13　**掲載中のAgent詳細を予測市場の詳細ページの並びにする**　— 「フロントのエージェントディティールを…の仕様と全く同じにしたい」。掲載していないAgentの詳細は変えない。task 276・PR #323。 12月14日以降、掲載中の詳細で ?view=market を選んだ時にこの並びを使う。　〔コードあり（既定の画面ではない）: `components/noah-market-detail.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L320)<br>
│<br>
● 2026-12-11 04:44　**「こんな用途に使えます」と同じ説明を「詳細」でくり返さない**　— 掲載の説明をそのまま出す時、同じ文を本文に2回出さない。原文を開く所は残す。　〔コードあり: `components/noah-ready-detail.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L349)<br>
│<br>
● 2026-12-11　**データは使い方まで計算して、やさしく教える**　— 生の表より先に「こう使えます」の文を出し、詳細から Eve の開発へ進めるようにする。設定 NOAH\_OPEN\_DATA は閉。　〔コードあり: `lib/noah-open-data.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L80)<br>
│<br>
● 2026-12-06　**プロフィールの仕事場で、Agent が円卓を囲む**　— 各席の状態と仕事の詳細を見られる（task 150）。　〔コードあり: `components/noah-agent-office.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L368)<br>
│<br>
● 2026-12-06　**本人用プロフィールで Agent を机とキャラで表示**　— 実行記録に応じて作業中の動きを出す。　〔コードあり: `components/noah-agent-office.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L372)<br>
│<br>
● 2026-12-06　**プロフィールにSNS・外部リンクを編集できる**　— 追加・編集・削除・並べ替え。公開プロフィールでは保存順に表示する（task 150）。　〔コードあり: `components/noah-profile-portfolio.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L380)<br>
│<br>
● 2026-12-06　**LTX Motion Studio の詳細ページを組み替える**　— 動画を一番上に保ち画質を上げる。名前・操作の下に図解・説明・口コミ・掲載情報。　〔コードあり: `lib/noah-assigned-pin-videos.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L382)<br>
│<br>
◐ 2026-12-06　**Agent 詳細を LTX Motion Studio の構成に揃える**　— 用途図解は各Agentの掲載情報から。最上部は既存の映像。　〔設計書だけ: `docs/structure/04-eve-noa-amc-sky.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L370)<br>
│<br>
● 2026-12-05　**プロフィールに自分が作成したAgentを載せる**　— Instagramのプロフィールカードを参考に作品を並べる。　〔コードあり: `components/noah-profile.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L473)<br>
│<br>
● 2026-12-05　**Agent詳細の関連一覧を外し、表紙動画は無音ループ**　— 割り当てた表紙動画は再生操作を表示せず、無音で自動ループする。　〔コードあり: `components/noah-storefront.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L391)<br>
│<br>
● 2026-12-05　**Noahのプロフィールを添付のポートフォリオ構成に**　— 大見出しに人物を重ね、作成したAgentの下に「利用状況・クラウド」の4つのタブを入れる。　〔コードあり: `components/noah-profile-portfolio.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L448)<br>
│<br>
○ 2026-12-05　**プロフィールから「登録情報」と「操作の設定」を外す**　— 保存済み情報と委任の管理は「端末・接続」に置く。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L475)<br>
│<br>
○ 2026-12-05　**プロフィールの作品欄にキャラクターGIFを表示**　— 素材が揃わない作品は名前と説明で載せる。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L466)<br>
│<br>
◐ 2026-12-05　**Agent詳細を公開Agent詳細と同じ構成に揃える**　— 表紙、名前と主操作、詳細と使い方。Eveで作った本人用Agentも同じ。　〔設計書だけ: `docs/structure/04-eve-noa-amc-sky.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L430)<br>
│<br>
○ 2026-12-05　**プロフィールを囲む枠と作品間の罫線を外す**　— 添付に合わせる。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L471)<br>
│<br>
● 2026-12-05　**新規Agent追加時に動くGIFを自動生成する**　— Depth Anything V2 Small の320×180・5秒往復GIFを測り、約10秒なら自動生成。　〔コードあり: `lib/noah-depth-gif.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L395)<br>
│<br>
● 2026-12-05　**すべてのAgent詳細をAetherWave詳細と共通の構成にする**　— Eveはビルド用LLMを用途に合わせ自動選択する。　〔コードあり: `lib/noah-assigned-pin-videos.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L432)<br>
│<br>
● 2026-12-05　**大きなPORTFOLIOの文字に人物を重ね、作品名は表紙の上**　— 制作と利用状況を作品の下の2列に置く。　〔コードあり: `components/noah-profile-portfolio.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L468)<br>
│<br>
● 2026-12-05　**プロフィールは大きな見出し・本人画像・Agentの棚の順。URLで公開カード**　— Linktreeのように、URLを開くと公開プロフィールカードを見られる。　〔コードあり: `components/noah-profile-share.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L472)<br>
│<br>
○ 2026-12-05　**プロフィールから四角いヒーロー背景とサイン案内の囲みを外す**　— 各段を余白で区切る。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L467)<br>
│<br>
○ 2026-12-05　**プロフィールでは検索欄を出さない**　— 本人用と外部向けのプロフィールで、ヘッダーの検索欄とスマホの検索ボタンを表示しない。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L441)<br>
│<br>
● 2026-12-04　**詳細の「接続」はその場で。スマホの検索は一覧**　— 公開終了の /noah/account へ送らない。暗い表示では Noah の色の組にそろえる。　〔コードあり: `components/noah-profile.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L519)<br>
│<br>
● 2026-12-03　**右上の三点メニューから管理先を開く**　— 仕事・成果、Agent・ストア、利用状況・クラウド、端末・接続の管理先を開けるようにする。　〔コードあり: `components/noah-management-page.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L534)<br>
│<br>
● 2026-12-03　**「Agent管理」に仕事・成果とストアをまとめる**　— 自分のAgent・設計・実行・保存・ストアを同じ画面で切り替える。　〔コードあり: `components/noah-management-page.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L528)<br>
│<br>
● 2026-12-03　**三点メニューから分類ごとに1つの管理画面を開く**　— 項目の内容はその画面で切り替える。プロフィールの管理一覧は外す。　〔コードあり: `components/noah-management-page.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L532)<br>

## 2026-11

◐ 2026-11-30　**ココナラ詳細は用途・依頼例・使い方の順**　— 利用を選んでから共通の操作欄を開く。　〔設計書だけ: `docs/noah/spec-115-pin-grid.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L568)<br>
│<br>
● 2026-11-30　**Agent詳細を共通デザインに揃える**　— タイムラインTool、購入済み配布版、受け取り済みの限定共有も対象。　〔コードあり: `components/noah-ready-detail.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L572)<br>
│<br>
● 2026-11-30　**収益Agent等のモーダルを廃止し共通詳細へ**　— Toolの入力欄とサインイン案内もNoahの表示に揃える。　〔コードあり: `components/noah-ready-detail.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L570)<br>
│<br>
● 2026-11-30　**タイムラインの各種はEnzo’sと同じ詳細構成**　— Tool・Agent・収益業務・モデル・配布Packageをカードからページで開く。　〔コードあり: `lib/noah-detail-starter.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L566)<br>
│<br>
◐ 2026-11-30　**Eve公開版は共通カードで載せ、Enzo’s形式で開く**　— これを今後のAgent掲載テンプレートとする。　〔設計書だけ: `docs/noah/spec-115-pin-grid.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L564)<br>
│<br>
◐ 2026-11-29　**ココナラ詳細はAgent詳細の枠に案件管理を置く**　— 既存の案件管理と応募前チェックを同じ枠に置く。　〔設計書だけ: `docs/noah/spec-115-pin-grid.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L574)<br>
│<br>
● 2026-11-28 04:34　**Agent詳細は説明なしで分かる並びにする**　— 名前と接続→押すと何が起きるか→札→頼める事→使い方→安全→技術情報。Flathub等を参考。　〔コードあり: `components/noah-ready-detail.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L598)<br>
│<br>
● 2026-11-28 03:04　**「操作の流れと道具」は最初から開いておく**　— 開かないと使い方の流れが出ないのは嫌だ。　〔コードあり: `components/noah-ready-detail.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L600)<br>
│<br>
● 2026-11-26　**Agent詳細はアイコンの右に接続を置く**　— 初見で用途が伝わり初回の依頼まで進める。詳しい工程・道具は展開して読む。　〔コードあり: `components/noah-ready-detail.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L616)<br>
│<br>
○ 2026-11-26　**研修Agent詳細の映像を発光する大型スクリーンの質感にする**　— 下端のぼかしとテーマ色のグラデーションで本文背景につなぐ。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L1339)<br>
│<br>
○ 2026-11-26　**映像の高さを30svh固定にせず、余った表示領域を全てスクリーンへ**　— 使い方を展開すると映像が縮み、最低200pxを超える内容は通常スクロール。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L1341)<br>
│<br>
✕ 2026-11-26　**詳細の初期一画面に名前・インストール・詳細・口コミ概要を収める**　— トップを約30svhに。使い方と利用設定は操作時に展開。　〔置き換え済み: `line 1022`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1335)<br>
│<br>
○ 2026-11-26　**研修Agentは「追加して使う」形式。動画は無音で自動ループ、黒が初期値**　— 追加操作で本人用Agent保存APIへ固定MCP定義を保存。追加だけでは実行しない。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L1337)<br>
│<br>
○ 2026-11-26　**研修Agent詳細: 全面スクリーン→名前と右にインストール→詳細→口コミ**　— インストールは既存の利用設定を開き、実行は本人操作のまま。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L1333)<br>
│<br>
● 2026-11-26　**Agent詳細の共通雛形: 全面スクリーン→名前と主操作→詳細→口コミ**　— 接続対応・収集・紹介・本人用の詳細に共通化。研修動画を別Agentへ流用しない。　〔コードあり: `components/noah-agent-detail.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1347)<br>
│<br>
● 2026-11-26　**詳細はカードの表示情報を先に出し、接続条件は背景で確認**　— トップの帯と境界線を撤去。登録できない候補は不足定義を報告し通信失敗と区別。　〔コードあり: `components/noah-agent-detail.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1356)<br>
│<br>
◐ 2026-11-24 04:33　**札なしの詳細でも握手済みの道具を同じ段に並べる**　— 入力は項目名と型、出力定義なしは「未確認」。線で結ぶのは札で確認できる時だけ。　〔設計書だけ: `docs/noah/spec-127-label-pipeline.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L712)<br>
│<br>
◐ 2026-11-24 04:08　**接続条件と依頼手順の説明の段を先に公開**　— 0060と札は後。390pxの実データを自動200件と目視20件で確認。不具合はSites v227へ戻す。　〔設計書だけ: `docs/noah/spec-127-agent-explain.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L713)<br>
│<br>
◐ 2026-11-24 03:25　**握手成功106件から20件を点検して札の原因を直す**　— 札が付かない原因を数えて直す。結果は task 128 に記録。　〔設計書だけ: `docs/noah/spec-127-agent-explain.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L715)<br>
│<br>
◐ 2026-11-24 01:00　**Graph Engineering を説明画面と札付けに使う**　— 工程の札と、根拠のある資料の受け渡しを見せる。元の巡回台帳が無ければ公式MCP台帳から作り直す。　〔設計書だけ: `docs/noah/spec-127-agent-explain.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L716)<br>
│<br>
◐ 2026-11-24　**Noah は Claude v2 を適用する**　— 段の見出し、提供者の説明の冒頭1文、受け取る項目を表示。ハッシュ・道具数の一致が表示条件。全181系列と20系列の目視後に公開。　〔設計書だけ: `docs/noah/spec-127-label-pipeline.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L682)<br>
│<br>
✕ 2026-11-24　**ストア隣に「シアター」を置く案（取り下げ）**　— Agentごとに困り事・働き方・成果を短い予告編のように見せる案。のちにタブは外された。　〔置き換え済み〕　[出どころ](../structure/07-decisions-from-minutes.md#L710)<br>
│<br>
● 2026-11-24　**CallMCP詳細で用途・見本・利用条件を接続前に示す**　— 掲載データと提供元の資料はそれぞれ出典を表示する。　〔コードあり: `lib/noah-detail-guide.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L718)<br>
│<br>
◐ 2026-11-24　**「法人のsi導入準備」は詳細で予告編を再生**　— Agent詳細の中で予告編を再生できるようにする。　〔設計書だけ: `docs/noah/spec-115-pin-grid.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L708)<br>
│<br>
◐ 2026-11-22 23:15　**接続ボタン直下に「渡す物→返る物」と待ち順を説明**　— 札は握手した道具の版ごとに確認。無作為200系列で95%以上の一致が公開条件。task 128。　〔設計書だけ: `docs/noah/spec-127-agent-explain.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L738)<br>
│<br>
● 2026-11-22　**収集Agentは配布元へ移動せずNoah内で詳細・接続・利用**　— 確認済み接続は既存の接続/Workへ、公開Spaceは隔離された利用画面へ。　〔コードあり: `components/noah-agent-detail.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1252)<br>
│<br>
● 2026-11-22　**Noah ③案：大小カード、能力と成果の詳細、必要項目だけの登録**　— 登録情報・受取口座・本人確認書類は本人専用の暗号化保存から必要な接続先へ再利用。任せる範囲をサーバーで強制。　〔コードあり: `components/noah-ready-detail.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L807)<br>
│<br>
○ 2026-11-22　**成果はJSON原文でなく要点・カード・画像プレビューで届ける**　— 画像実体を本人のWorkに保持。OSの保存完了を確認できないWebでは「ギャラリー保存済み」と出さない。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L797)<br>
│<br>
● 2026-11-22　**Agent詳細を個別URLで共有でき、個別OG画像を生成**　— 共有URLは公開Agent IDのみ。本人の接続・成果・紹介経路は含めない。　〔コードあり: `lib/noah-agent-share.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1258)<br>
│<br>
● 2026-11-22　**詳細の接続を名前・説明・料金・送信先の直後へ移す**　— 接続後は操作選択へ直結。操作番号を用途名へ変更。　〔コードあり: `components/noah-agent-detail.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1257)<br>
│<br>
● 2026-11-22　**設計図の工程は待つ相手が終われば同時に進める**　— \`after\` を持たせ、待ち順の表 NOAH\_STEP\_WAITS を置く。図は審査者用の説明画面。公開のピンにしない。　〔コードあり: `lib/noah-business.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L775)<br>
│<br>
◐ 2026-11-21　**スマホで頼んだ成果は JSON保存・運営への提供にまだ載せない**　— /noah/data の「接続したAgentの成果」は読むだけ。　〔設計書だけ: `docs/noah/spec-87-tool-agent.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L879)<br>
│<br>
● 2026-11-21　**スマホでつなぐ Agent のカードと詳細に利用人数を出す**　— 接続して頼み成果が出た人（1人1回）。王冠とコメントはまだ。Mac の Agent とは混ぜない。　〔コードあり: `lib/noah-intake-store.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L880)<br>
│<br>
● 2026-11-21　**登録数は利用した人数、王冠は1人1票**　— 実行完了を確認した利用者数を重複なしで集計。公開コメント・返信・削除を追加。　〔コードあり: `db/schema.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1220)<br>
● 2026-12-27　**年表はコードの有無と利用条件を分ける**　— 設定、途中の作業、既定画面を区別する。利用欄が無い点は使えるか未確認。開発環境の年表生成で検査。　〔コードあり（使える）: `scripts/spec-timeline.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L31)　（主な分野: 進め方・リポジトリの決まり）<br>
◐ 2026-12-25 18:19　**カードの困りごとの 1 行（言葉の 3 段）**　— 書いた言葉 → 今ある困りごとの文 → 説明の最初の 1 文。書いた言葉は規則の確かめと本人の見方を通す。作業票 401。　〔設計書だけ: `docs/noah/agent-card-and-referral-20261225.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L57)<br>
◐ 2026-12-25 18:19　**Agent ごとのカード（SNS に貼ると出る絵）**　— 困りごとの 1 行・動き方の図・名前・成果までの棒・「接続」の印。型 4 つの見本から本人が選ぶ。設定は閉。作業票 400。　〔設計書だけ: `docs/noah/agent-card-and-referral-20261225.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L56)<br>
● 2026-12-25　**作業のコマの終わりに、題と件数と 5 秒の動きを無料で見せる**　— 100 円の案は置き換え済み。人に送る絵には、成果の文字を入れない。実際の画面では未確認。　〔コードあり: `components/noah-work-panels.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L68)<br>
● 2026-12-25　**作業のコマ: 始めた 1 コマ・動きの保存・ホームの終わりの 1 枚**　— 端末の中だけで作る。画面の外の通知に絵を付ける事は保留。実機は未確認。　〔コードあり: `lib/noah-panel-export.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L69)<br>
● 2026-12-25　**ホームで成果を受け取る**　— Agentをつなぐ前に返る物と受取先を確認し、ホームから受け取った仕事を開く。　〔コードあり: `components/noah-result-timeline.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L170)　（主な分野: Noah の棚・検索・集める仕組み）<br>
● 2026-12-22　**Agent詳細の見本 d「成果」**　— 本人の照合済みの着金を表示する。既定は a。作業票 324。　〔コードあり: `components/noah-detail-top.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L177)<br>
● 2026-12-14 03:56　**掲載中の詳細は片手間に。一番上は見本 3 つから選ぶ**　— チャートと売り買いを主役にせず、小さくして下へ置く。一番上は新しい見本 A・B・C を作って本人が選ぶ。出す数は、つないだ人の数とコメント。作業票 276 の画面は ?view=market の市場のページとして残す（設計書 3 章、作業票 297）。　〔コードあり: `components/noah-detail-top.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L238)<br>
● 2026-12-13　**掲載中のAgent詳細を予測市場の詳細ページの並びにする**　— 「フロントのエージェントディティールを…の仕様と全く同じにしたい」。掲載していないAgentの詳細は変えない。task 276・PR #323。 12月14日以降、掲載中の詳細で ?view=market を選んだ時にこの並びを使う。　〔コードあり（既定の画面ではない）: `components/noah-market-detail.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L321)<br>
● 2026-12-11 04:44　**「こんな用途に使えます」と同じ説明を「詳細」でくり返さない**　— 掲載の説明をそのまま出す時、同じ文を本文に2回出さない。原文を開く所は残す。　〔コードあり: `components/noah-ready-detail.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L350)<br>
● 2026-12-11　**データは使い方まで計算して、やさしく教える**　— 生の表より先に「こう使えます」の文を出し、詳細から Eve の開発へ進めるようにする。設定 NOAH\_OPEN\_DATA は閉。　〔コードあり: `lib/noah-open-data.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L81)<br>
● 2026-12-06　**プロフィールの仕事場で、Agent が円卓を囲む**　— 各席の状態と仕事の詳細を見られる（task 150）。　〔コードあり: `components/noah-agent-office.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L369)<br>
● 2026-12-06　**本人用プロフィールで Agent を机とキャラで表示**　— 実行記録に応じて作業中の動きを出す。　〔コードあり: `components/noah-agent-office.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L373)<br>
● 2026-12-06　**プロフィールにSNS・外部リンクを編集できる**　— 追加・編集・削除・並べ替え。公開プロフィールでは保存順に表示する（task 150）。　〔コードあり: `components/noah-profile-portfolio.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L381)<br>
● 2026-12-06　**LTX Motion Studio の詳細ページを組み替える**　— 動画を一番上に保ち画質を上げる。名前・操作の下に図解・説明・口コミ・掲載情報。　〔コードあり: `lib/noah-assigned-pin-videos.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L383)<br>
◐ 2026-12-06　**Agent 詳細を LTX Motion Studio の構成に揃える**　— 用途図解は各Agentの掲載情報から。最上部は既存の映像。　〔設計書だけ: `docs/structure/04-eve-noa-amc-sky.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L371)<br>
● 2026-12-05　**プロフィールに自分が作成したAgentを載せる**　— Instagramのプロフィールカードを参考に作品を並べる。　〔コードあり: `components/noah-profile.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L474)<br>
● 2026-12-05　**Agent詳細の関連一覧を外し、表紙動画は無音ループ**　— 割り当てた表紙動画は再生操作を表示せず、無音で自動ループする。　〔コードあり: `components/noah-storefront.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L392)<br>
● 2026-12-05　**Noahのプロフィールを添付のポートフォリオ構成に**　— 大見出しに人物を重ね、作成したAgentの下に「利用状況・クラウド」の4つのタブを入れる。　〔コードあり: `components/noah-profile-portfolio.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L449)<br>
○ 2026-12-05　**プロフィールから「登録情報」と「操作の設定」を外す**　— 保存済み情報と委任の管理は「端末・接続」に置く。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L476)<br>
○ 2026-12-05　**プロフィールの作品欄にキャラクターGIFを表示**　— 素材が揃わない作品は名前と説明で載せる。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L467)<br>
◐ 2026-12-05　**Agent詳細を公開Agent詳細と同じ構成に揃える**　— 表紙、名前と主操作、詳細と使い方。Eveで作った本人用Agentも同じ。　〔設計書だけ: `docs/structure/04-eve-noa-amc-sky.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L431)<br>
○ 2026-12-05　**プロフィールを囲む枠と作品間の罫線を外す**　— 添付に合わせる。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L472)<br>
● 2026-12-05　**新規Agent追加時に動くGIFを自動生成する**　— Depth Anything V2 Small の320×180・5秒往復GIFを測り、約10秒なら自動生成。　〔コードあり: `lib/noah-depth-gif.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L396)<br>
● 2026-12-05　**すべてのAgent詳細をAetherWave詳細と共通の構成にする**　— Eveはビルド用LLMを用途に合わせ自動選択する。　〔コードあり: `lib/noah-assigned-pin-videos.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L433)<br>
● 2026-12-05　**大きなPORTFOLIOの文字に人物を重ね、作品名は表紙の上**　— 制作と利用状況を作品の下の2列に置く。　〔コードあり: `components/noah-profile-portfolio.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L469)<br>
● 2026-12-05　**プロフィールは大きな見出し・本人画像・Agentの棚の順。URLで公開カード**　— Linktreeのように、URLを開くと公開プロフィールカードを見られる。　〔コードあり: `components/noah-profile-share.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L473)<br>
○ 2026-12-05　**プロフィールから四角いヒーロー背景とサイン案内の囲みを外す**　— 各段を余白で区切る。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L468)<br>
○ 2026-12-05　**プロフィールでは検索欄を出さない**　— 本人用と外部向けのプロフィールで、ヘッダーの検索欄とスマホの検索ボタンを表示しない。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L442)<br>
● 2026-12-04　**詳細の「接続」はその場で。スマホの検索は一覧**　— 公開終了の /noah/account へ送らない。暗い表示では Noah の色の組にそろえる。　〔コードあり: `components/noah-profile.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L520)<br>
● 2026-12-03　**右上の三点メニューから管理先を開く**　— 仕事・成果、Agent・ストア、利用状況・クラウド、端末・接続の管理先を開けるようにする。　〔コードあり: `components/noah-management-page.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L535)<br>
● 2026-12-03　**「Agent管理」に仕事・成果とストアをまとめる**　— 自分のAgent・設計・実行・保存・ストアを同じ画面で切り替える。　〔コードあり: `components/noah-management-page.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L529)<br>
● 2026-12-03　**三点メニューから分類ごとに1つの管理画面を開く**　— 項目の内容はその画面で切り替える。プロフィールの管理一覧は外す。　〔コードあり: `components/noah-management-page.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L533)<br>
◐ 2026-11-30　**ココナラ詳細は用途・依頼例・使い方の順**　— 利用を選んでから共通の操作欄を開く。　〔設計書だけ: `docs/noah/spec-115-pin-grid.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L569)<br>
● 2026-11-30　**Agent詳細を共通デザインに揃える**　— タイムラインTool、購入済み配布版、受け取り済みの限定共有も対象。　〔コードあり: `components/noah-ready-detail.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L573)<br>
● 2026-11-30　**収益Agent等のモーダルを廃止し共通詳細へ**　— Toolの入力欄とサインイン案内もNoahの表示に揃える。　〔コードあり: `components/noah-ready-detail.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L571)<br>
● 2026-11-30　**タイムラインの各種はEnzo’sと同じ詳細構成**　— Tool・Agent・収益業務・モデル・配布Packageをカードからページで開く。　〔コードあり: `lib/noah-detail-starter.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L567)<br>
◐ 2026-11-30　**Eve公開版は共通カードで載せ、Enzo’s形式で開く**　— これを今後のAgent掲載テンプレートとする。　〔設計書だけ: `docs/noah/spec-115-pin-grid.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L565)<br>
◐ 2026-11-29　**ココナラ詳細はAgent詳細の枠に案件管理を置く**　— 既存の案件管理と応募前チェックを同じ枠に置く。　〔設計書だけ: `docs/noah/spec-115-pin-grid.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L575)<br>
● 2026-11-28 04:34　**Agent詳細は説明なしで分かる並びにする**　— 名前と接続→押すと何が起きるか→札→頼める事→使い方→安全→技術情報。Flathub等を参考。　〔コードあり: `components/noah-ready-detail.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L599)<br>
● 2026-11-28 03:04　**「操作の流れと道具」は最初から開いておく**　— 開かないと使い方の流れが出ないのは嫌だ。　〔コードあり: `components/noah-ready-detail.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L601)<br>
● 2026-11-26　**Agent詳細はアイコンの右に接続を置く**　— 初見で用途が伝わり初回の依頼まで進める。詳しい工程・道具は展開して読む。　〔コードあり: `components/noah-ready-detail.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L617)<br>
○ 2026-11-26　**研修Agent詳細の映像を発光する大型スクリーンの質感にする**　— 下端のぼかしとテーマ色のグラデーションで本文背景につなぐ。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L1340)<br>
○ 2026-11-26　**映像の高さを30svh固定にせず、余った表示領域を全てスクリーンへ**　— 使い方を展開すると映像が縮み、最低200pxを超える内容は通常スクロール。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L1342)<br>
✕ 2026-11-26　**詳細の初期一画面に名前・インストール・詳細・口コミ概要を収める**　— トップを約30svhに。使い方と利用設定は操作時に展開。　〔置き換え済み: `line 1022`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1336)<br>
○ 2026-11-26　**研修Agentは「追加して使う」形式。動画は無音で自動ループ、黒が初期値**　— 追加操作で本人用Agent保存APIへ固定MCP定義を保存。追加だけでは実行しない。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L1338)<br>
○ 2026-11-26　**研修Agent詳細: 全面スクリーン→名前と右にインストール→詳細→口コミ**　— インストールは既存の利用設定を開き、実行は本人操作のまま。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L1334)<br>
● 2026-11-26　**Agent詳細の共通雛形: 全面スクリーン→名前と主操作→詳細→口コミ**　— 接続対応・収集・紹介・本人用の詳細に共通化。研修動画を別Agentへ流用しない。　〔コードあり: `components/noah-agent-detail.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1348)<br>
● 2026-11-26　**詳細はカードの表示情報を先に出し、接続条件は背景で確認**　— トップの帯と境界線を撤去。登録できない候補は不足定義を報告し通信失敗と区別。　〔コードあり: `components/noah-agent-detail.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1357)<br>
◐ 2026-11-24 04:33　**札なしの詳細でも握手済みの道具を同じ段に並べる**　— 入力は項目名と型、出力定義なしは「未確認」。線で結ぶのは札で確認できる時だけ。　〔設計書だけ: `docs/noah/spec-127-label-pipeline.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L713)<br>
◐ 2026-11-24 04:08　**接続条件と依頼手順の説明の段を先に公開**　— 0060と札は後。390pxの実データを自動200件と目視20件で確認。不具合はSites v227へ戻す。　〔設計書だけ: `docs/noah/spec-127-agent-explain.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L714)<br>
◐ 2026-11-24 03:25　**握手成功106件から20件を点検して札の原因を直す**　— 札が付かない原因を数えて直す。結果は task 128 に記録。　〔設計書だけ: `docs/noah/spec-127-agent-explain.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L716)<br>
◐ 2026-11-24 01:00　**Graph Engineering を説明画面と札付けに使う**　— 工程の札と、根拠のある資料の受け渡しを見せる。元の巡回台帳が無ければ公式MCP台帳から作り直す。　〔設計書だけ: `docs/noah/spec-127-agent-explain.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L717)<br>
◐ 2026-11-24　**Noah は Claude v2 を適用する**　— 段の見出し、提供者の説明の冒頭1文、受け取る項目を表示。ハッシュ・道具数の一致が表示条件。全181系列と20系列の目視後に公開。　〔設計書だけ: `docs/noah/spec-127-label-pipeline.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L683)<br>
✕ 2026-11-24　**ストア隣に「シアター」を置く案（取り下げ）**　— Agentごとに困り事・働き方・成果を短い予告編のように見せる案。のちにタブは外された。　〔置き換え済み〕　[出どころ](../structure/07-decisions-from-minutes.md#L711)<br>
● 2026-11-24　**CallMCP詳細で用途・見本・利用条件を接続前に示す**　— 掲載データと提供元の資料はそれぞれ出典を表示する。　〔コードあり: `lib/noah-detail-guide.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L719)<br>
◐ 2026-11-24　**「法人のsi導入準備」は詳細で予告編を再生**　— Agent詳細の中で予告編を再生できるようにする。　〔設計書だけ: `docs/noah/spec-115-pin-grid.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L709)<br>
◐ 2026-11-22 23:15　**接続ボタン直下に「渡す物→返る物」と待ち順を説明**　— 札は握手した道具の版ごとに確認。無作為200系列で95%以上の一致が公開条件。task 128。　〔設計書だけ: `docs/noah/spec-127-agent-explain.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L739)<br>
● 2026-11-22　**収集Agentは配布元へ移動せずNoah内で詳細・接続・利用**　— 確認済み接続は既存の接続/Workへ、公開Spaceは隔離された利用画面へ。　〔コードあり: `components/noah-agent-detail.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1253)<br>
● 2026-11-22　**Noah ③案：大小カード、能力と成果の詳細、必要項目だけの登録**　— 登録情報・受取口座・本人確認書類は本人専用の暗号化保存から必要な接続先へ再利用。任せる範囲をサーバーで強制。　〔コードあり: `components/noah-ready-detail.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L808)<br>
○ 2026-11-22　**成果はJSON原文でなく要点・カード・画像プレビューで届ける**　— 画像実体を本人のWorkに保持。OSの保存完了を確認できないWebでは「ギャラリー保存済み」と出さない。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L798)<br>
● 2026-11-22　**Agent詳細を個別URLで共有でき、個別OG画像を生成**　— 共有URLは公開Agent IDのみ。本人の接続・成果・紹介経路は含めない。　〔コードあり: `lib/noah-agent-share.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1259)<br>
● 2026-11-22　**詳細の接続を名前・説明・料金・送信先の直後へ移す**　— 接続後は操作選択へ直結。操作番号を用途名へ変更。　〔コードあり: `components/noah-agent-detail.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1258)<br>
● 2026-11-22　**設計図の工程は待つ相手が終われば同時に進める**　— \`after\` を持たせ、待ち順の表 NOAH\_STEP\_WAITS を置く。図は審査者用の説明画面。公開のピンにしない。　〔コードあり: `lib/noah-business.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L776)<br>
◐ 2026-11-21　**スマホで頼んだ成果は JSON保存・運営への提供にまだ載せない**　— /noah/data の「接続したAgentの成果」は読むだけ。　〔設計書だけ: `docs/noah/spec-87-tool-agent.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L880)<br>
● 2026-11-21　**スマホでつなぐ Agent のカードと詳細に利用人数を出す**　— 接続して頼み成果が出た人（1人1回）。王冠とコメントはまだ。Mac の Agent とは混ぜない。　〔コードあり: `lib/noah-intake-store.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L881)<br>
● 2026-11-21　**登録数は利用した人数、王冠は1人1票**　— 実行完了を確認した利用者数を重複なしで集計。公開コメント・返信・削除を追加。　〔コードあり: `db/schema.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1221)<br>
