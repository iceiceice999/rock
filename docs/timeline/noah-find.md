# Noah の棚・検索・集める仕組みの年表

<!-- 手で直さない。`npm run timeline:sync` が data/spec-timeline.json から書き直します。 -->

[年表の入口](README.md)　点 107

## 2027-01

● 2027-01-02　**一覧の最初のカードを維持し、初回表示は中央値2.5秒以内を目標にする**　— 390pxで新規ブラウザ3回。前の相談や保存先の準備が済むときにもカードを消さない。　〔コードあり（使える）: `components/noah-shell.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L10)<br>

## 2026-12

● 2026-12-31 14:41　**給付検索の準備中は案内と戻り先を表示**　— 検索の設定が閉じているときは、回答を読み書きせず、自治体での探し方と Agent 一覧、Eve への入口を出す。　〔コードあり（使える）: `app/noah/benefits/page.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L28)<br>
│<br>
◐ 2026-12-31　**能力ごとに Noah の Agent 案と Eve の si 案を比較**　— 両案を独立に分析し、同じ成果と合格条件で判断理由を記録する。　〔設計書だけ: `codex/tasks/425-noah-eve-placement.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L29)　（主な分野: Eve の仕様）<br>
│<br>
● 2026-12-31　**採用した130件を既存の仕事と相談で共用**　— 保留と見送りを除いた65スキルと65の道具の用途を、既存の検索・準備・文章処理・設計で参照する。　〔コードあり（使える）: `lib/eve-skill-fit.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L23)　（主な分野: Eve の仕様）<br>
│<br>
● 2026-12-29 03:45　**Eve をメインにし、Noah をサブとして残す**　— 相談中も Noah の一覧を開け、一覧の Eve から相談へ戻れる。全員に Eve を最初に表示する（EVE\_HOME=on）。　〔コードあり（使える）: `components/noah-shell.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L60)　（主な分野: 見た目・ブランド・入口）<br>
│<br>
● 2026-12-29　**独立ページ17件を既存画面で使えるようにする**　— ガイド・規約・コミュニティ・設定・集計・管理プレビューを既存画面にまとめ、通信が切れたときの案内はブラウザーで表示する。　〔コードあり: `services/sky-web/noah-page-routes.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L48)　（主な分野: Eve の仕様）<br>
│<br>
● 2026-12-29　**以前の入口からも Eve を先に開く**　— 行き先を指定せずに /、/os、/noah を開くと Eve の相談から始まる。上部と棚の「Agent一覧」で Noah を開く。　〔コードあり: `lib/os-entry.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L46)　（主な分野: Eve の仕様）<br>
│<br>
● 2026-12-29　**機能ごとにページを増やさず既存画面で使う**　— 指定の8ページを廃止。作成、用例、資料検索、外部Agentの詳細を関連する操作のそばに収める。　〔コードあり: `services/sky-web/noah-page-routes.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L53)　（主な分野: Eve の仕様）<br>
│<br>
● 2026-12-25　**合う Agent が無い負は、Eve が作って届ける**　— コードはある。設定 EVE\_NEED\_BUILDER は閉。本番の表は未適用。確かめた型は 2 人目から使う。本物のクラウドでは未確認。　〔コードあり（設定で閉じている）: `lib/eve-need-builder.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L136)　（主な分野: Eve の仕様）<br>
│<br>
● 2026-12-25　**ホームで成果を受け取る**　— Agentをつなぐ前に返る物と受取先を確認し、ホームから受け取った仕事を開く。　〔コードあり: `components/noah-result-timeline.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L219)<br>
│<br>
● 2026-12-25　**リンクのページから使われた数を数える**　— 仮の決め。最初の依頼が受け付けられた時に 1 と数える。設定は閉じている。本番の表は未適用。　〔コードあり（設定で閉じている）: `lib/noah-link-use.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L151)<br>
│<br>
● 2026-12-25　**リンクをまとめて貼って移す**　— 同じ順の下書きができる。公開を押すまでページに出ない。本番では未確認。　〔コードあり: `lib/noah-link-paste.ts`〕　[出どころ](../../CHANGELOG.md#L242)<br>
│<br>
● 2026-12-25　**リンクのページの市場の 3 つの数**　— 作られた・外から開かれた・使われたページの数を、運営の画面に週ごとに出す。数え方は仮の決め。　〔コードあり: `lib/noah-link-market.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L141)<br>
│<br>
● 2026-12-21 03:31　**七つの目的から選ぶタイムライン**　— Agent会社とLLMを同じ一覧に並べる。七つの大罪に対応する欲求を目的の名前にして、同じ画面で活動記録も開ける。　〔コードあり: `components/noah-pin-home.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L246)<br>
│<br>
● 2026-12-21 03:03　**一つのAgentを一社として成果と稼働をタイムラインで見る**　— 目標に応じてEveが社内の担当を編成する。公開版・自分の依頼・端末の検査結果を分け、やり直しを新しい依頼に数えない。　〔コードあり: `components/noah-company-timeline.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L247)<br>
│<br>
● 2026-12-13 21:49　**動く表紙（動画・GIF）のカードを、ホームの一番上に全部集める**　— 日本語も英語も、登録の有無を問わない。2 組の中は今の並び。oneTap と home: false では絞らない。仕様書 251 の 1.3・1.4 を置き換え。　〔コードあり: `lib/noah-agent-directory-api.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L333)<br>
│<br>
● 2026-12-13　**不要なファイルの候補を端末内で分ける**　— 対象は利用者が選び、判定後は候補フォルダへ移す。自動削除はしない。 探す場所は、Mac の中・Google ドライブ・iCloud Drive・外付けの 4 つ。AI が中身を読む。最初はパソコンの中の物。コードはある（設定は閉。Google ドライブは一覧だけ。Mac では未確認）。　〔コードあり（設定で閉じている）: `toolkits/noah-letting-go/README.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L202)<br>
│<br>
● 2026-12-11 17:59　**集めたデータを使うのは Eve の中で、開発のため**　— 作る前に困りごとの表を引き、消えた道があれば先に出す。日常利用は無料。設定 NOAH\_OPEN\_DATA は閉。　〔コードあり（設定で閉じている）: `lib/noah-open-data.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L129)　（主な分野: Eve の仕様）<br>
│<br>
● 2026-12-11 13:35　**集めたデータは、無料で出す**　— 同意した困りごとの記録を、3 人以上（候補）の行にまとめて、無料で見せる。本番の表は未適用。設定 NOAH\_OPEN\_DATA は閉。　〔コードあり（設定で閉じている）: `lib/noah-open-data.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L128)<br>
│<br>
● 2026-12-11 04:43　**探して無い時にその場で作る設計を書き直す（案。答えは4つ）**　— すぐ使える・1回つなげば使える・作るのに少し待つ・できない。決定ではない。　〔コードあり（設定で閉じている）: `lib/noah-make-entry.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L390)<br>
│<br>
◐ 2026-12-11 03:32　**意味検索はサーバー計算可。0件検索は数だけ残す**　— 言葉は残さない。分野と件数だけ。　〔設計書だけ: `docs/noah/spec-252-find-and-be-found.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L409)<br>
│<br>
◐ 2026-12-11 03:32　**「稼ぐ」は入金確認まで通ってからホームの前に出す**　— それまで収益パックとFXカードは30枚の後ろ。準備中は出さない。　〔設計書だけ: `docs/noah/spec-252-find-and-be-found.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L409)<br>
│<br>
● 2026-12-11 03:32　**初回に使い方4行を1回見せる。スマホ下は ホーム／検索／保存**　— 一覧の1枚目に出す。消せる。　〔コードあり: `components/noah-howto-card.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L409)<br>
│<br>
● 2026-12-11 03:32　**審査者にだけ購入テスト Agent を出す。表紙と先頭30枚の方針**　— 動画表紙はスマホで試せる Agent に付け替え。30枚は下書きを本人が直す。　〔コードあり: `components/noah-pin-home.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L409)<br>
│<br>
● 2026-12-11 03:30　**リンク集ページ（linktree の市場）を作る**　— インスタのリンクから Noah の Agent が出る。設計書のあと Opus が実装。　〔コードあり: `app/u/[handle]/page.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L402)<br>
│<br>
● 2026-12-11　**データは使い方まで計算して、やさしく教える**　— 生の表より先に「こう使えます」の文を出し、詳細から Eve の開発へ進めるようにする。設定 NOAH\_OPEN\_DATA は閉。　〔コードあり（設定で閉じている）: `lib/noah-open-data.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L130)　（主な分野: Agent の詳細（ディテール））<br>
│<br>
● 2026-12-11　**奥の入口は空入力案内を折りたたみ、0件なら一語ずつ減らす**　— 複合語を保つ。ひらがなだけの名詞は「言葉を足す」の近くに案内を置く。仕様書 260。　〔コードあり: `components/noah-deep-bridge.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L385)<br>
│<br>
● 2026-12-09　**負の読み取りを高解像度化（入口15・埋め込みモデルruri）**　— 結果からの学習はしない。選び方は3段の線（0.875・0.845）。モデルはWi-Fiの時だけ取る。　〔コードあり: `lib/noah-need-embed.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1482)<br>
│<br>
● 2026-12-08　**本人が許した4入口から「人の負」を読み、理由付き3つまでおすすめ**　— マイクは呼びかけ時以外読まない。計算は端末の中。合う物が無い負は本人が押した時だけEveへ。 作り出す側は、2026-12-25 の別の点に分けた。　〔コードあり: `lib/noah-need-sources.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1480)<br>
│<br>
✕ 2026-12-05　**ホームに「このモーター使う？」街角アンケートを置く**　— ダウンロード数の推移は配布物の詳細に出す。74・79行目で外された。　〔置き換え済み〕　[出どころ](../structure/07-decisions-from-minutes.md#L484)<br>
│<br>
○ 2026-12-05　**スマホ版ホームは2列を縦にスクロール**　— 添付画面の縦長カードと余白を参考にする。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L520)<br>
│<br>
◐ 2026-12-05　**Nöahロゴは /noah に戻る。検索は虫眼鏡に一本化**　— 特集・料金案内・ガイドは「学ぶ」から。コミュニティ等は本人メニュー。検索は一覧全体から探す。　〔設計書だけ: `docs/structure/04-eve-noa-amc-sky.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L450)<br>
│<br>
● 2026-12-05　**ホームと「探す」の街角アンケートを外す**　— 「このモーター使う？」を外す。表示と投票受付を終了する（79行目の訂正も同じ）。　〔コードあり: `components/noah-shell.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L443)<br>
│<br>
● 2026-12-05　**おすすめ順に興味タグと利用履歴を反映**　— 登録した興味タグと同意後の利用履歴をNoahの検索の「おすすめ順」に反映する。　〔コードあり: `components/noah-recommendations.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L490)<br>
│<br>
● 2026-12-05　**ココナラ・出典整理・記事の無料版メーカーを通常の外部Agentとして掲載**　— 一覧と検索に載せ、共通詳細で使う。既存のTool URLは共通詳細へ転送。　〔コードあり: `lib/noah-storefront.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L538)<br>
│<br>
◐ 2026-12-05　**Noahの公開ページを正規URLで結び共通ヘッダーにする**　— 未知・非公開・取り下げは404、旧CowAgentガイドは410を維持する。　〔設計書だけ: `docs/noah/README.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L475)<br>
│<br>
◐ 2026-12-05　**上部ナビから「ホーム」を外し、ロゴからホームへ戻る**　〔設計書だけ: `docs/structure/04-eve-noa-amc-sky.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L461)<br>
│<br>
● 2026-12-05　**PCホームの並びと /noah/review/stats の公開集計**　— パッケージ列はストア特集の下。掲載数・利用人数の集計はサインイン無しで見られる。　〔コードあり: `lib/noah-stats-server.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L453)<br>
│<br>
○ 2026-12-05　**スマホ版ホームの寸法を添付に合わせる**　— ヘッダーはセーフエリア下60px、下の3ボタンは各60px、高さ60px、間隔8px。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L496)<br>
│<br>
◐ 2026-12-05　**左上ロゴのホームを、分ける直前のストア構成へ戻す**　— 「探す」は縦長カードの現在の表示と操作を維持する。　〔設計書だけ: `docs/structure/04-eve-noa-amc-sky.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L456)<br>
│<br>
✕ 2026-12-05　**ロゴから相棒・「なにが ほしい？」のホームを開く**　— 「探す」は「困りごとから選ぶ」から始まる一覧。PCは縦長の表紙を詰めて並べる。87行目で置き換え。　〔置き換え済み〕　[出どころ](../structure/07-decisions-from-minutes.md#L459)<br>
│<br>
● 2026-12-05　**Noahの意図マッチ（Ask入口）を決定論で実装**　— 本人の言葉から負(topic)を読み、棚のエージェントを理由つきで出す。　〔コードあり: `lib/noah-intent-match.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L535)<br>
│<br>
◌ 2026-12-05　**タイムラインは高さの違う表紙カードを詰めて並べる**　— Pinterestの「profile card」検索を参考にする。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L394)<br>
│<br>
● 2026-12-05　**Harvest Gate でダークウェブ由来のAgentも掲載できる**　— 公開Tor v3は運営確認の配布物と根拠を紐付け。静的検査と審査を通ると「Noahが読んだ」へ。　〔コードあり: `scripts/noah-harvest/check_harvest.py`〕　[出どころ](../structure/07-decisions-from-minutes.md#L471)<br>
│<br>
◐ 2026-12-05　**Noahの共通検索欄はホームだけに表示する**　〔設計書だけ: `docs/structure/04-eve-noa-amc-sky.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L486)<br>
│<br>
○ 2026-12-05　**スマホ版ホームの見直し（写真と動画をヘッダー直下）**　— 一覧の絞り込みと初回ガチャはヘッダーから開く。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L506)<br>
│<br>
◐ 2026-12-05　**ホームの検索を「なにが ほしい？」に一本化**　— 共通ヘッダーの「Agentを探す」を外す。　〔設計書だけ: `docs/structure/04-eve-noa-amc-sky.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L476)<br>
│<br>
● 2026-12-04 04:24　**説明の日本語の1行を収集機がモデルで書く**　— 月の費用上限は掲載10米ドル・見つかった物20米ドル。始めるのは変数NOAH\_SUMMARY\_JA\_GENERATE。　〔コードあり: `scripts/noah-cloud-collector.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L548)<br>
│<br>
● 2026-12-04 03:19　**Noahの単位を「Agent」から「願い」に変える**　— ホームの1枚目は「なにがほしい？」。話すか書くと係が名乗り出る。スマホは1画面に1枚。　〔コードあり: `components/noah-sns.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L544)<br>
│<br>
◐ 2026-12-04　**掲載の説明と日本語の1行を足す（212→536系列）**　— 道具の一覧の写しは道具が10個までの系列だけ。Worker が上限10MiBの98%になるため。　〔設計書だけ: `docs/noah/decisions-delegated-20261204.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L557)<br>
│<br>
● 2026-12-04　**札付けは札付け役モデルと決まった規則の確かめ役**　— 札の検査・根拠の検査・3観点のうち2つ以上を通った札だけを採る。　〔コードあり: `lib/noah-label-rule-verifier.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L528)<br>
│<br>
● 2026-12-04　**Noahの投稿探しでXとRedditは読まず、Blueskyを読む**　— Blueskyの公開検索APIを収集機が動くたびに読む(1時間以上あける)。　〔コードあり: `scripts/noah-collector-social.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L533)<br>
│<br>
● 2026-12-04　**分野に「アシスタント・操作」を足す**　— 人が付けた分野で分け、成人向け等は「いろいろ」にする。　〔コードあり: `lib/noah-pins.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L534)<br>
│<br>
● 2026-12-01　**顔の差し替え・成人向け創作・営業支援のAgentを載せる**　— 公式配布元で確認して掲載。undress 系の語は従来どおり除外する。　〔コードあり: `lib/noah-collection.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L599)<br>
│<br>
● 2026-12-01　**成人向け等の公開Agentを世界から多言語で集める**　— 案件への応募・受注、商品の出品・販売の支援Agentも。配布元と機能を示して検索・掲載する。　〔コードあり: `scripts/noah-collector-publish.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L594)<br>

## 2026-11

● 2026-11-30　**タイムラインはカードを1枚ずつ、右スワイプで接続**　— 右で接続、左で見送って次へ。別の確認が要る時はカード内から案内する。　〔コードあり: `components/noah-swipe-card.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L612)<br>
│<br>
● 2026-11-30　**プロフィール上部はロゴのみ。右スワイプで詳細**　— 右スワイプで接続・利用の詳細を開き、左で見送る。　〔コードあり: `components/noah-swipe-card.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L614)<br>
│<br>
○ 2026-11-29　**収益Agentの組み合わせはタイムラインから使う**　— 端末・実行先にはNoahの共通レイアウトを使う。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L1462)<br>
│<br>
◐ 2026-11-29　**ストア・クラウドの入口と利用状況をプロフィールへ**　— 待ち時間は花形ロゴが徐々にオレンジになる表示。　〔設計書だけ: `docs/services/noah-standalone-launch.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L630)<br>
│<br>
◐ 2026-11-29　**プロフィールに管理先を集め目的別に探しやすく**　〔設計書だけ: `docs/noah/spec-129-usage-ring.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L632)<br>
│<br>
◐ 2026-11-28 17:03　**掲載Agentの説明を日本語で出す（212系列）**　— 英語の説明に日本語の1行を同梱。英語が変わった系列は英語のまま。　〔設計書だけ: `docs/services/noah-agent-collection.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L648)<br>
│<br>
◐ 2026-11-28 17:03　**ホームの一覧の上に別の紹介は置かない**　— 一覧は1つの並び。保存と「…」は乗せた時だけ出す。サインイン要件と無料公開は変えない。　〔設計書だけ: `docs/noah/spec-252-find-and-be-found.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L648)<br>
│<br>
● 2026-11-28　**右スワイプで1つ前の画面へ戻る**　— Noahより前のページまで戻らないようにする。下タブ・左ナビは置かない。　〔コードあり: `components/noah-navigation-feel.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L656)<br>
│<br>
● 2026-11-27 15:58　**目的型の「体調ノート」を作った**　— \`/noah/goals/health\`。毎朝の体調を記録し週ごとに振り返る。　〔コードあり: `app/noah/goals/health/page.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L658)<br>
│<br>
○ 2026-11-26 23:19　**一覧上部をX風の下線付き薄い横タブにする**　— 全件が標準、カテゴリは同じ行、並び順・提供元は＋から。接続詳細のDB往復をまとめる。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L1414)<br>
│<br>
● 2026-11-26　**ホーム・探す・タイムラインの入口をホームへ統合**　— 旧exploreは条件を保って転送。タイムラインはホーム内の節。　〔コードあり: `scripts/check-noah-page-routes.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L689)<br>
│<br>
● 2026-11-26　**ホームの重複する棚を一つのAgent一覧に統合**　— 検索・カテゴリ・保存・ページ送りは維持。仕事へのリンクは該当カード内。　〔コードあり: `components/noah-agent-catalog.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1400)<br>
│<br>
● 2026-11-26　**ホームは「もっと見る」なしでスクロールして続きを出す単一一覧**　— spec-115 §5の保存・実行・フォロー・Pixie・新着混合と多様性に従う。　〔コードあり: `components/noah-published-feed.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1402)<br>
│<br>
◐ 2026-11-26　**メニューと横タブの重複を解消し共通メニューへ統一**　— 自分のAgent・実行中・保存したものを共通メニューへ。PCは左メニュー、スマホはメニューボタン。　〔設計書だけ: `docs/noah/store-public-shell-20261205.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1382)<br>
│<br>
◐ 2026-11-24　**共通ナビゲーションから「シアター」タブを外す**　— 予告編はAgentの詳細で再生できる。　〔設計書だけ: `docs/noah/spec-115-pin-grid.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L758)<br>
│<br>
○ 2026-11-24　**登録カードは作者が画像や動画を選ぶ**　— 決めかねる作者はAgent名と仕事内容から動画を生成してプレビューで選べる。表紙は任意。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L772)<br>
│<br>
● 2026-11-23　**「注目のAgent」は以前のピン表示に戻す**　— 最大4件を分野ごとの色と頭文字で表し、高さの異なるカードを2列に詰める。　〔コードあり: `components/noah-pin-home.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L776)<br>
│<br>
● 2026-11-23　**ストアは日付・特集・一覧の順に並ぶ**　— 購入・作者の掲載・eSIMの入口は特集の下に置く。　〔コードあり: `components/noah-store-editorial-home.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L778)<br>
│<br>
◐ 2026-11-23　**Agent一覧は分野ごとの色・頭文字・高さ違いのピン**　— 特集画像とピンの絵は短く一度動き、動きを減らす設定では静止する。　〔設計書だけ: `docs/noah/spec-115-pin-grid.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L774)<br>
│<br>
◐ 2026-11-22 19:36　**X等の便利機能をNoahに集め、パッケージを上に出す**　— Codexが1日1回ブラウザで読み日本語で理解を書く。最初の20人はClaudeが選ぶ。task 125・126。　〔設計書だけ: `docs/services/noah-agent-collection.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L794)<br>
│<br>
● 2026-11-22　**並びは X・Reddit・Pinterest の形を借り、学習なし・乱数なし**　— 票=保存+2×成果−5×表示しない。「これも使われています」は5人以上の保存から。　〔コードあり: `lib/noah-boards-store.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1288)<br>
│<br>
◐ 2026-11-22　**評価元（GitHubスター等）の数を常時表示**　— 未取得は0で補わない。Noah王冠と外部評価は混ぜない。　〔設計書だけ: `docs/services/noah-agent-collection.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L817)<br>
│<br>
◐ 2026-11-22　**外部サービスの反応数を出典・確認日時付きで表示**　— Noah自身の評価とは別集計。task120。　〔設計書だけ: `docs/services/noah-agent-collection.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L835)<br>
│<br>
◐ 2026-11-22　**Noah実機監査の5点を修正**　— ホームは接続できるAgentを既定、検索は単一結果欄、操作は用途名中心。　〔設計書だけ: `docs/noah/ux-audit-2026-11-22.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1312)<br>
│<br>
● 2026-11-22　**Agentを常に集める仕組みを作る（task121）**　— Hacker News・GitHub・HF・npm・Docker・awesome一覧を足す。X・Reddit・Blueskyは運営のCodexが読む。　〔コードあり: `scripts/noah-collector-feeds.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L828)<br>
│<br>
● 2026-11-22　**ホームの収集紹介と画像カードを一つのAgent一覧・共通カードに統一**　— 同じ公開URLの評価IDを共有。外部スター等は出典付き補助情報。　〔コードあり: `components/noah-published-feed.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L819)<br>
│<br>
◐ 2026-11-22　**スマホで動かせない物は動かし方付きで別枠に出す**　— 握手済みは収集機が1日400系列まで自動で一覧へ。成人向けの語に当たる物は入れない。　〔設計書だけ: `docs/services/noah-agent-collection.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L830)<br>
│<br>
◐ 2026-11-22　**Agentの説明は日本語に訳す。task123**　— 日本語の利用規約・プライバシーポリシーは運営者AVOKADO LLC・窓口smash@avoado.si。公開は今のまま。　〔設計書だけ: `docs/services/noah-agent-collection.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L822)<br>
│<br>
○ 2026-11-22　**共通Agentカードから利用人数・王冠・コメントの列を外す**　— 評価元の実数とリンクだけを表示。既存評価記録は削除しない。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L815)<br>
│<br>
◐ 2026-11-22　**並びは log10(票)+出た時/12.5時間**　— 票は話題・動かし方・日本語の説明・別の出所の話題。外部の数はNoahの王冠へ足さない。　〔設計書だけ: `docs/services/noah-agent-collection.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L829)<br>
│<br>
◐ 2026-11-22　**Noahホームを一つのAgent一覧・共通カード・王冠評価に統一**　— 外部スター等は出典付き補助情報。実行可否は既存の判定を維持。　〔設計書だけ: `docs/services/noah-agent-collection.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L819)<br>
│<br>
● 2026-11-22　**Noahホームをピンタレスト風のグリッドにする**　— 今動かせるAgentだけ並べ、保存でボード化。公開ボードはフォロー可。3カラムを置き換え。　〔コードあり: `app/api/noah/boards/route.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1287)<br>
│<br>
● 2026-11-22　**Agentを集めて出典付き紹介としてNoahへ署名付きで掲載**　— 公式MCP台帳・GitHub/HF検索・X公式検索。候補・接続確認・公開掲載を区別。task120。　〔コードあり: `scripts/noah-agent-collector.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L837)<br>
│<br>
◐ 2026-11-22　**収集結果と外部評価は公開トップ /noah に直接置く**　— 出所別のカードをトップで見られ、評価も定期的に読み直す。　〔設計書だけ: `docs/services/noah-agent-collection.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L831)<br>
│<br>
● 2026-11-22　**検索入口を /noah/explore、保存を /noah/saved に統合**　— 旧URLは条件を保持して転送。Mac専用・投稿・コミュニティー・大学別ページを撤去。　〔コードあり: `scripts/check-noah-page-routes.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L839)<br>
│<br>
● 2026-11-21 00:43　**入口の棚は教育・暮らしも稼ぐ・仕事を省くも両方、残りは任せる**　— 棚は3段。カード単位、札の候補は雲のモデルに1回、5人未満の実績は使わない、18歳以上・日本。　〔コードあり: `docs/contracts/noah-shelf-v1.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L929)<br>
│<br>
● 2026-11-21　**タイムラインは人の感想・発見・評価の本文と作者が主役**　— フォロー投稿と通常投稿をAgent紹介より先に。口コミ・評価数は創作しない。　〔コードあり: `components/noah-agent-feedback.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1270)<br>
│<br>
◐ 2026-11-21　**並びに機械学習は要らない。実績と運営の順で作る**　— つながる率・成果が返る率・検収に通る率・また使う率。学習を足す条件は110の11章。　〔設計書だけ: `docs/noah/spec-110-shelf.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L928)<br>
│<br>
◐ 2026-11-20 23:35　**最初の領域は開発・調査・顧客対応。1パッケージは1つの仕事を最後まで**　— 今動かせる物だけ組み合わせる。最初の画面はXのようなタイムライン。健康は助言まで。　〔設計書だけ: `docs/noah/spec-110-shelf.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L925)<br>
│<br>
◐ 2026-11-20 21:54　**外部agentが目的を満たすか、おすすめの算法を確かめる**　— 動かせるのは13件、暮らし向けは1件。並びは足し算で、動いたかは見ていない。　〔設計書だけ: `docs/noah-design.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L950)<br>
│<br>
◐ 2026-11-20　**Noah を Agent の売り買いマーケットプレイスにする**　— 載せる時はファイルをアップしリファクタとモバイル用圧縮。ワンクリック接続。Eve はビルド役。設計まで。　〔設計書だけ: `docs/noah-agent-market-design.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L933)<br>
│<br>
● 2026-11-20　**Noahのメインは既存の統合タイムラインのまま**　— カード型ホームやタイムライン別URLへの移動はせず、専用ナビと紫の配色を適用。　〔コードあり: `components/noah-timeline.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1250)<br>
│<br>
● 2026-11-20　**自社 Agent より先に大量の Agent を取り込む**　— つなぎ方ごとに外の Agent を取り込み、1件ずつ実行器を書く計画は行わない。　〔コードあり: `lib/noah-intake-store.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L936)<br>
│<br>
◐ 2026-11-20　**「すべて / Agent」タブを廃止し、Agentボタンで絞る**　— 既定は全件表示。絞り込んだ時だけ「すべてに戻る」を出す。　〔設計書だけ: `docs/services/noah-standalone-launch.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1260)<br>
│<br>
○ 2026-11-20　**ニュース・コミュニティーをNoahから外す**　— 上部は「すべて / Agent」の2分類。既存保存記録・共通APIは削除しない。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L1258)<br>
│<br>
◌ 2026-11-19　**先にマーケットプレイス。約7万個は算法で選び、領域パッケージから始める**　— 健康はこのエージェント、経理はこのエージェント。領域をまたぐ整理は札がそろってから。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L924)<br>
│<br>
◌ 2026-11-19　**先にマーケットプレイスを作る。約 7 万個の agent を集めた**　— 会話だけに残っていた決定。2026-12-13 に記録へ足した。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L368)<br>
│<br>
◌ 2026-11-04　**利用者が作者にもなり、作ったAgentを別の利用者が使える方針**　— 運営だけでなくみんなに開発してもらう。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L906)<br>

## 2026-10

◌ 2026-10-10　**エージェントタイムライン：外部から取得しDM審査**　— X／Product Hunt／HuggingFace／GitHubからAPI取得。有料・非オープンはDM審査。シェア・コメント、bot排除。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1127)<br>
│<br>
◌ 2026-10-07　**エージェントはXのタイムライン風に流れ、タップで接続**　— まずデフォルトのエージェントで箱を作り、その後開発者向けビルド。今30種類くらいある。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1111)<br>

## 2026-09

◌ 2026-09-15　**ツール開発者に利益を戻す媒体を作る**　— 便利なツールを集める→使ってもらう→収益の一部を開発者へ→残りをハブ改善に。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1064)<br>
│<br>
◌ 2026-09-15　**既存ツールを集めるか新規開発者に作らせるかは未決**　— 両方あり得るが主軸は未決。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1072)<br>
