# Agent の詳細（ディテール）の年表

<!-- 手で直さない。`npm run timeline:sync` が data/spec-timeline.json から書き直します。 -->

[年表の入口](README.md)　点 63

## 2026-12

● 2026-12-14　**Eveに自然文で指標作成と相関分析を頼む**　— Agent詳細から気象、為替、Wikipedia閲覧数を取得。比較対象・重み・時間差を表示する。　〔コードあり: `lib/eve-market-indicators.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L9)<br>
│<br>
● 2026-12-14　**公開Agentの詳細をamigurumi.aiの市場画面に統一**　— 掲載中・公開プロジェクト・Agentパッケージで市場の配置をそろえる。未開設時に価格は出さない。　〔コードあり: `components/noah-market-detail.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L7)<br>
│<br>
● 2026-12-14　**Eveが外部統計を選び、指数を公開・フォロー**　— Agent詳細で計算式を共有し、取得時に再計算する。　〔コードあり: `lib/eve-market-index.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L3)<br>
│<br>
● 2026-12-14　**価値観をEveに伝えて市場と個人指数を比較**　— 根拠と重み、欠測を本人に示し、価格や精算を変えない。　〔コードあり: `lib/eve-market-values.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L5)<br>
│<br>
● 2026-12-13　**Agent詳細で個人指標と相関を表示**　— 日別の市場データと自分の分野の数値を重ね、重みと時間差を選ぶ。　〔コードあり: `components/noah-market-analysis.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L11)<br>
│<br>
● 2026-12-13　**掲載中のAgent詳細を予測市場の詳細ページの並びにする**　— 「フロントのエージェントディティールを…の仕様と全く同じにしたい」。掲載していないAgentの詳細は変えない。task 276・PR #323。　〔コードあり: `components/noah-market-detail.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L69)<br>
│<br>
● 2026-12-11 04:44　**「こんな用途に使えます」と同じ説明を「詳細」でくり返さない**　— 掲載の説明をそのまま出す時、同じ文を本文に2回出さない。原文を開く所は残す。　〔コードあり: `components/noah-ready-detail.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L98)<br>
│<br>
● 2026-12-06　**プロフィールの仕事場で、Agent が円卓を囲む**　— 各席の状態と仕事の詳細を見られる（task 150）。　〔コードあり: `components/noah-agent-office.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L117)<br>
│<br>
● 2026-12-06　**本人用プロフィールで Agent を机とキャラで表示**　— 実行記録に応じて作業中の動きを出す。　〔コードあり: `components/noah-agent-office.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L121)<br>
│<br>
● 2026-12-06　**プロフィールにSNS・外部リンクを編集できる**　— 追加・編集・削除・並べ替え。公開プロフィールでは保存順に表示する（task 150）。　〔コードあり: `components/noah-profile-portfolio.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L129)<br>
│<br>
● 2026-12-06　**LTX Motion Studio の詳細ページを組み替える**　— 動画を一番上に保ち画質を上げる。名前・操作の下に図解・説明・口コミ・掲載情報。　〔コードあり: `lib/noah-assigned-pin-videos.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L131)<br>
│<br>
◐ 2026-12-06　**Agent 詳細を LTX Motion Studio の構成に揃える**　— 用途図解は各Agentの掲載情報から。最上部は既存の映像。　〔設計書だけ: `docs/structure/04-eve-noa-amc-sky.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L119)<br>
│<br>
● 2026-12-05　**プロフィールに自分が作成したAgentを載せる**　— Instagramのプロフィールカードを参考に作品を並べる。　〔コードあり: `components/noah-profile.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L222)<br>
│<br>
● 2026-12-05　**Agent詳細の関連一覧を外し、表紙動画は無音ループ**　— 割り当てた表紙動画は再生操作を表示せず、無音で自動ループする。　〔コードあり: `components/noah-storefront.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L140)<br>
│<br>
● 2026-12-05　**Noahのプロフィールを添付のポートフォリオ構成に**　— 大見出しに人物を重ね、作成したAgentの下に「利用状況・クラウド」の4つのタブを入れる。　〔コードあり: `components/noah-profile-portfolio.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L197)<br>
│<br>
○ 2026-12-05　**プロフィールから「登録情報」と「操作の設定」を外す**　— 保存済み情報と委任の管理は「端末・接続」に置く。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L224)<br>
│<br>
○ 2026-12-05　**プロフィールの作品欄にキャラクターGIFを表示**　— 素材が揃わない作品は名前と説明で載せる。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L215)<br>
│<br>
◐ 2026-12-05　**Agent詳細を公開Agent詳細と同じ構成に揃える**　— 表紙、名前と主操作、詳細と使い方。Eveで作った本人用Agentも同じ。　〔設計書だけ: `docs/structure/04-eve-noa-amc-sky.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L179)<br>
│<br>
○ 2026-12-05　**プロフィールを囲む枠と作品間の罫線を外す**　— 添付に合わせる。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L220)<br>
│<br>
● 2026-12-05　**新規Agent追加時に動くGIFを自動生成する**　— Depth Anything V2 Small の320×180・5秒往復GIFを測り、約10秒なら自動生成。　〔コードあり: `lib/noah-depth-gif.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L144)<br>
│<br>
● 2026-12-05　**すべてのAgent詳細をAetherWave詳細と共通の構成にする**　— Eveはビルド用LLMを用途に合わせ自動選択する。　〔コードあり: `lib/noah-assigned-pin-videos.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L181)<br>
│<br>
● 2026-12-05　**大きなPORTFOLIOの文字に人物を重ね、作品名は表紙の上**　— 制作と利用状況を作品の下の2列に置く。　〔コードあり: `components/noah-profile-portfolio.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L217)<br>
│<br>
● 2026-12-05　**プロフィールは大きな見出し・本人画像・Agentの棚の順。URLで公開カード**　— Linktreeのように、URLを開くと公開プロフィールカードを見られる。　〔コードあり: `components/noah-profile-share.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L221)<br>
│<br>
○ 2026-12-05　**プロフィールから四角いヒーロー背景とサイン案内の囲みを外す**　— 各段を余白で区切る。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L216)<br>
│<br>
○ 2026-12-05　**プロフィールでは検索欄を出さない**　— 本人用と外部向けのプロフィールで、ヘッダーの検索欄とスマホの検索ボタンを表示しない。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L190)<br>
│<br>
● 2026-12-04　**詳細の「接続」はその場で。スマホの検索は一覧**　— 公開終了の /noah/account へ送らない。暗い表示では Noah の色の組にそろえる。　〔コードあり: `components/noah-profile.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L268)<br>
│<br>
● 2026-12-03　**右上の三点メニューから管理先を開く**　— 仕事・成果、Agent・ストア、利用状況・クラウド、端末・接続の管理先を開けるようにする。　〔コードあり: `components/noah-management-page.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L283)<br>
│<br>
● 2026-12-03　**「Agent管理」に仕事・成果とストアをまとめる**　— 自分のAgent・設計・実行・保存・ストアを同じ画面で切り替える。　〔コードあり: `components/noah-management-page.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L277)<br>
│<br>
● 2026-12-03　**三点メニューから分類ごとに1つの管理画面を開く**　— 項目の内容はその画面で切り替える。プロフィールの管理一覧は外す。　〔コードあり: `components/noah-management-page.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L281)<br>

## 2026-11

◐ 2026-11-30　**ココナラ詳細は用途・依頼例・使い方の順**　— 利用を選んでから共通の操作欄を開く。　〔設計書だけ: `docs/noah/spec-115-pin-grid.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L317)<br>
│<br>
● 2026-11-30　**Agent詳細を共通デザインに揃える**　— タイムラインTool、購入済み配布版、受け取り済みの限定共有も対象。　〔コードあり: `components/noah-ready-detail.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L321)<br>
│<br>
● 2026-11-30　**収益Agent等のモーダルを廃止し共通詳細へ**　— Toolの入力欄とサインイン案内もNoahの表示に揃える。　〔コードあり: `components/noah-ready-detail.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L319)<br>
│<br>
● 2026-11-30　**タイムラインの各種はEnzo’sと同じ詳細構成**　— Tool・Agent・収益業務・モデル・配布Packageをカードからページで開く。　〔コードあり: `lib/noah-detail-starter.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L315)<br>
│<br>
◐ 2026-11-30　**Eve公開版は共通カードで載せ、Enzo’s形式で開く**　— これを今後のAgent掲載テンプレートとする。　〔設計書だけ: `docs/noah/spec-115-pin-grid.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L313)<br>
│<br>
◐ 2026-11-29　**ココナラ詳細はAgent詳細の枠に案件管理を置く**　— 既存の案件管理と応募前チェックを同じ枠に置く。　〔設計書だけ: `docs/noah/spec-115-pin-grid.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L323)<br>
│<br>
● 2026-11-28 04:34　**Agent詳細は説明なしで分かる並びにする**　— 名前と接続→押すと何が起きるか→札→頼める事→使い方→安全→技術情報。Flathub等を参考。　〔コードあり: `components/noah-ready-detail.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L347)<br>
│<br>
● 2026-11-28 03:04　**「操作の流れと道具」は最初から開いておく**　— 開かないと使い方の流れが出ないのは嫌だ。　〔コードあり: `components/noah-ready-detail.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L349)<br>
│<br>
● 2026-11-26　**Agent詳細はアイコンの右に接続を置く**　— 初見で用途が伝わり初回の依頼まで進める。詳しい工程・道具は展開して読む。　〔コードあり: `components/noah-ready-detail.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L365)<br>
│<br>
○ 2026-11-26　**研修Agent詳細の映像を発光する大型スクリーンの質感にする**　— 下端のぼかしとテーマ色のグラデーションで本文背景につなぐ。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L1088)<br>
│<br>
○ 2026-11-26　**映像の高さを30svh固定にせず、余った表示領域を全てスクリーンへ**　— 使い方を展開すると映像が縮み、最低200pxを超える内容は通常スクロール。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L1090)<br>
│<br>
✕ 2026-11-26　**詳細の初期一画面に名前・インストール・詳細・口コミ概要を収める**　— トップを約30svhに。使い方と利用設定は操作時に展開。　〔置き換え済み: `line 1022`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1084)<br>
│<br>
○ 2026-11-26　**研修Agentは「追加して使う」形式。動画は無音で自動ループ、黒が初期値**　— 追加操作で本人用Agent保存APIへ固定MCP定義を保存。追加だけでは実行しない。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L1086)<br>
│<br>
○ 2026-11-26　**研修Agent詳細: 全面スクリーン→名前と右にインストール→詳細→口コミ**　— インストールは既存の利用設定を開き、実行は本人操作のまま。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L1082)<br>
│<br>
● 2026-11-26　**Agent詳細の共通雛形: 全面スクリーン→名前と主操作→詳細→口コミ**　— 接続対応・収集・紹介・本人用の詳細に共通化。研修動画を別Agentへ流用しない。　〔コードあり: `components/noah-agent-detail.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1096)<br>
│<br>
● 2026-11-26　**詳細はカードの表示情報を先に出し、接続条件は背景で確認**　— トップの帯と境界線を撤去。登録できない候補は不足定義を報告し通信失敗と区別。　〔コードあり: `components/noah-agent-detail.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1105)<br>
│<br>
◐ 2026-11-24 04:33　**札なしの詳細でも握手済みの道具を同じ段に並べる**　— 入力は項目名と型、出力定義なしは「未確認」。線で結ぶのは札で確認できる時だけ。　〔設計書だけ: `docs/noah/spec-127-label-pipeline.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L461)<br>
│<br>
◐ 2026-11-24 04:08　**接続条件と依頼手順の説明の段を先に公開**　— 0060と札は後。390pxの実データを自動200件と目視20件で確認。不具合はSites v227へ戻す。　〔設計書だけ: `docs/noah/spec-127-agent-explain.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L462)<br>
│<br>
◐ 2026-11-24 03:25　**握手成功106件から20件を点検して札の原因を直す**　— 札が付かない原因を数えて直す。結果は task 128 に記録。　〔設計書だけ: `docs/noah/spec-127-agent-explain.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L464)<br>
│<br>
◐ 2026-11-24 01:00　**Graph Engineering を説明画面と札付けに使う**　— 工程の札と、根拠のある資料の受け渡しを見せる。元の巡回台帳が無ければ公式MCP台帳から作り直す。　〔設計書だけ: `docs/noah/spec-127-agent-explain.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L465)<br>
│<br>
◐ 2026-11-24　**Noah は Claude v2 を適用する**　— 段の見出し、提供者の説明の冒頭1文、受け取る項目を表示。ハッシュ・道具数の一致が表示条件。全181系列と20系列の目視後に公開。　〔設計書だけ: `docs/noah/spec-127-label-pipeline.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L431)<br>
│<br>
✕ 2026-11-24　**ストア隣に「シアター」を置く案（取り下げ）**　— Agentごとに困り事・働き方・成果を短い予告編のように見せる案。のちにタブは外された。　〔置き換え済み〕　[出どころ](../structure/07-decisions-from-minutes.md#L459)<br>
│<br>
● 2026-11-24　**CallMCP詳細で用途・見本・利用条件を接続前に示す**　— 掲載データと提供元の資料はそれぞれ出典を表示する。　〔コードあり: `lib/noah-detail-guide.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L467)<br>
│<br>
◐ 2026-11-24　**「法人のsi導入準備」は詳細で予告編を再生**　— Agent詳細の中で予告編を再生できるようにする。　〔設計書だけ: `docs/noah/spec-115-pin-grid.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L457)<br>
│<br>
◐ 2026-11-22 23:15　**接続ボタン直下に「渡す物→返る物」と待ち順を説明**　— 札は握手した道具の版ごとに確認。無作為200系列で95%以上の一致が公開条件。task 128。　〔設計書だけ: `docs/noah/spec-127-agent-explain.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L487)<br>
│<br>
● 2026-11-22　**収集Agentは配布元へ移動せずNoah内で詳細・接続・利用**　— 確認済み接続は既存の接続/Workへ、公開Spaceは隔離された利用画面へ。　〔コードあり: `components/noah-agent-detail.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1001)<br>
│<br>
● 2026-11-22　**Noah ③案：大小カード、能力と成果の詳細、必要項目だけの登録**　— 登録情報・受取口座・本人確認書類は本人専用の暗号化保存から必要な接続先へ再利用。任せる範囲をサーバーで強制。　〔コードあり: `components/noah-ready-detail.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L556)<br>
│<br>
○ 2026-11-22　**成果はJSON原文でなく要点・カード・画像プレビューで届ける**　— 画像実体を本人のWorkに保持。OSの保存完了を確認できないWebでは「ギャラリー保存済み」と出さない。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L546)<br>
│<br>
● 2026-11-22　**Agent詳細を個別URLで共有でき、個別OG画像を生成**　— 共有URLは公開Agent IDのみ。本人の接続・成果・紹介経路は含めない。　〔コードあり: `lib/noah-agent-share.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1007)<br>
│<br>
● 2026-11-22　**詳細の接続を名前・説明・料金・送信先の直後へ移す**　— 接続後は操作選択へ直結。操作番号を用途名へ変更。　〔コードあり: `components/noah-agent-detail.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1006)<br>
│<br>
● 2026-11-22　**設計図の工程は待つ相手が終われば同時に進める**　— \`after\` を持たせ、待ち順の表 NOAH\_STEP\_WAITS を置く。図は審査者用の説明画面。公開のピンにしない。　〔コードあり: `lib/noah-business.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L524)<br>
│<br>
◐ 2026-11-21　**スマホで頼んだ成果は JSON保存・運営への提供にまだ載せない**　— /noah/data の「接続したAgentの成果」は読むだけ。　〔設計書だけ: `docs/noah/spec-87-tool-agent.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L628)<br>
│<br>
● 2026-11-21　**スマホでつなぐ Agent のカードと詳細に利用人数を出す**　— 接続して頼み成果が出た人（1人1回）。王冠とコメントはまだ。Mac の Agent とは混ぜない。　〔コードあり: `lib/noah-intake-store.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L629)<br>
│<br>
● 2026-11-21　**登録数は利用した人数、王冠は1人1票**　— 実行完了を確認した利用者数を重複なしで集計。公開コメント・返信・削除を追加。　〔コードあり: `db/schema.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L969)<br>
