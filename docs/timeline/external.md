# 取り入れた外の仕組みの年表

<!-- 手で直さない。`npm run timeline:sync` が data/spec-timeline.json から書き直します。 -->

[年表の入口](README.md)　点 56

## 2026-12

● 2026-12-27　**Sky300 の利用条件を参照し、根拠と再確認が必要な候補を分ける**　— 調査台帳から3件まで。実行は含めない。 本人が自分のクラウド Agent に検索を明示した場合だけ条件を添える。90日を超えた確認に再確認を促す。通常の依頼文で明示した場合も対象。本番配備と実モデルでの回答は未確認。　〔コードあり（途中）: `lib/sky300-find.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L31)<br>
│<br>
● 2026-12-25　**Sky300でサービスの利用条件を比べる**　— 300件の調査台帳から最大3件をEveに渡す。PC用のSky MCP接続で24件のデータや仕様を使う。 確かめられていない行を呼べない守りと試験がある。未確認の 154 件は残る。クラウド側の検索は、まだ無い。 12月27日にクラウド用の照会を追加（2026-12-27-external-9cf352）。本番での照会は未確認。　〔コードあり（途中）: `toolkits/sky-mcp-connector/sky300/tools.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L164)<br>
│<br>
● 2026-12-25　**受け取り箱の文から「奥を見る」**　— 共有の受け口は受け取り箱のまま。渡すのは端末の中だけ。本人の Chrome と本番では未確認。　〔コードあり: `lib/noah-inbox.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L104)　（主な分野: 安全・法律・規約）<br>
│<br>
● 2026-12-13 20:03　**記事「Building always-on agents」を、Noah の「続けて任せる」として入れる**　— 「もっと全力で考えた上でどう導入できるか設計書作ってそれをopusに実装させて」「でgithubにpush merge」。出来事の箱・予定・記憶・聞いて待つ・知らせを足す（仕様書 290・作業票 290）。 設定は閉・本番の表は未適用（0083 と、順番の列を足す migration が要る）。実装はあるが、使っている人はいない。　〔コードあり: `lib/noah-standing-engine.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L266)<br>
│<br>
◌ 2026-12-12　**rock の Cloudflare のアカウントは kaiya の物でつないだ**　— 会話だけに残っていた決定。2026-12-13 に記録へ足した。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L318)　（主な分野: 進め方・リポジトリの決まり）<br>
│<br>
◐ 2026-12-11 18:17　**代金は会社が預かり月1回払い出す。Stripeは使わず、最初の国は米国**　— 日をずらして払い出す。決済の会社は未定。応援のお礼はトークン。 預かってから渡す形に直す作業票 368 を足した（未着手）。　〔設計書だけ: `docs/noah/agent-market-go-live-20261211.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L332)　（主な分野: お金（決済・払い出し・定期便））<br>
│<br>
◐ 2026-12-11 03:41　**起業支援枠へ Cloudflare→AWS→Azure の順で申し込む**　— ニューヨークの avocado LLC。会社の事実が8つ足りず未送信。 2026-12-25 の時点でも未送信。送る許可は申込ごとに要る。残りと期限を見るコードはある（設定は空）。　〔設計書だけ: `docs/noah/startup-credits-applications-20261211.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L356)　（主な分野: 進め方・リポジトリの決まり）<br>
│<br>
◐ 2026-12-11 03:41　**Claude 用の Higgsfield アカウントを決める**　— deconstructivistshrimp1828（Ultra）。　〔設計書だけ: `docs/noah/model-shelf-design-20261211.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L356)　（主な分野: 進め方・リポジトリの決まり）<br>
│<br>
● 2026-12-11 02:31　**12の問いをClaudeに任せた。SNS拡張7章・作業の1コマ4章・冷える道9章**　— Metaへの申請・インスタのアカウント作成・冷える道を設計に入れる事は決めていない。 2026-12-25: コマは一部（MCP で作る画面と提供元の実行の画面は、まだ）。5 秒の動きはコードあり。100 円は置き換え済みで、値段は付けない。　〔コードあり: `components/noah-work-panels.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1442)　（主な分野: 進め方・リポジトリの決まり）<br>
│<br>
◐ 2026-12-08　**入口のページを Apple の製品ページのような形で作る**　— 要素は 1 個ずつ本人が変える。内容だけ avokado にして、デザインは手本と同じ。会話だけに残っていた決定。下書きと、部品を 1 個ずつ替える道具がある（作業票 390）。手本との照合と、出す事は、まだ。　〔設計書だけ: `design/avokado-entrance/README.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L318)　（主な分野: 見た目・ブランド・入口）<br>
│<br>
◐ 2026-12-06 00:12　**払い出しは Stripe 送金か銀行振込。定期便の現金は残高に入れる**　— 銀行振込は50,000円から。今は国内だけ。受ける名義は当面ノエル個人。　〔設計書だけ: `docs/noah/akira-payment-decisions-20261206.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L374)　（主な分野: お金（決済・払い出し・定期便））<br>
│<br>
◐ 2026-12-05 21:02　**iPhone アプリは計算共有のオン・オフだけに使う**　— 参加アプリに値段・買う・払うを置かない。Apple のアプリ内課金は設計に入れない。　〔設計書だけ: `docs/noah/compute-pool-iphone-app-20261205.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L384)　（主な分野: みんなの計算・端末の LLM）<br>
│<br>
● 2026-12-05　**プロフィールにココナラを作品として載せる**　— 自作Agentは保存先ごとに読み込んで作品として表示する。　〔コードあり: `components/noah-profile-portfolio.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L438)　（主な分野: 稼ぐ仕組み）<br>
│<br>
◐ 2026-12-05　**Noahホームから接続したLLMをEveのビルドで使う**　— 手始めにMac内Ollama接続で準備済みの文章モデルを選定に加える。　〔設計書だけ: `docs/services/noah-agent-upload.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L433)　（主な分野: Eve の仕様）<br>
│<br>
● 2026-12-05　**300円Agentの購入はStripeに代えて自社のアキラ決済**　— Apple Payも選択肢。テスト台帳で受取先登録・仮売上・確定か取消を通す。　〔コードあり: `lib/sky-akira-demo.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L418)　（主な分野: お金（決済・払い出し・定期便））<br>
│<br>
● 2026-12-05　**ココナラ・出典整理・記事の無料版メーカーを通常の外部Agentとして掲載**　— 一覧と検索に載せ、共通詳細で使う。既存のTool URLは共通詳細へ転送。　〔コードあり: `lib/noah-storefront.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L488)　（主な分野: Noah の棚・検索・集める仕組み）<br>
│<br>
◌ 2026-12-05　**タイムラインは高さの違う表紙カードを詰めて並べる**　— Pinterestの「profile card」検索を参考にする。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L344)　（主な分野: Noah の棚・検索・集める仕組み）<br>
│<br>
● 2026-12-05　**Harvest Gate でダークウェブ由来のAgentも掲載できる**　— 公開Tor v3は運営確認の配布物と根拠を紐付け。静的検査と審査を通ると「Noahが読んだ」へ。　〔コードあり: `scripts/noah-harvest/check_harvest.py`〕　[出どころ](../structure/07-decisions-from-minutes.md#L421)　（主な分野: Noah の棚・検索・集める仕組み）<br>
│<br>
● 2026-12-04 21:46　**SpiderはHugging FaceのAgentを使う前に版を固定して検査結果と照合**　— 危険・要注意・未確認・上限超過のどれかで、取り込み・再利用・公開Gradioへの依頼を止める。　〔コードあり: `lib/noah-source-import.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L474)　（主な分野: 安全・法律・規約）<br>
│<br>
● 2026-12-04 03:29　**小さな道具の入口は /tools・決済は Stripe 直接**　— 鍵1つで全部有料。値段などは環境変数で、そろうまで売らない。値段候補は月300円・US$2。　〔コードあり: `app/tools/route.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L515)　（主な分野: 稼ぐ仕組み）<br>
│<br>
◐ 2026-12-04　**登録の自動入力は「Appleで続ける」「Googleで続ける」で名前とメールだけ**　— ログインには使わない。鍵が無い時はボタンを出さず手入力で登録できる。　〔設計書だけ: `docs/services/noah-registration-agent.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L464)　（主な分野: eSIM・料金・本人確認）<br>
│<br>
○ 2026-12-04　**個人用Spiderは公開元のリリースと調査報告も読む**　— 各AgentのTorでの提供と地下での利用について、出典と前回から判明したことを通知する。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L506)　（主な分野: 安全・法律・規約）<br>
│<br>
● 2026-12-02　**個人用Spiderが公開Tor情報源と地下活動を調べ知らせる**　— 新しい AI Agent や裏付けの更新を本人へ。取得経路を記録。12月4日に対象を広げた。　〔コードあり: `toolkits/spider-guard/agent-watch.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L536)　（主な分野: 安全・法律・規約）<br>

## 2026-11

◐ 2026-11-30　**ココナラ詳細は用途・依頼例・使い方の順**　— 利用を選んでから共通の操作欄を開く。　〔設計書だけ: `docs/noah/spec-115-pin-grid.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L568)　（主な分野: Agent の詳細（ディテール））<br>
│<br>
● 2026-11-29　**ココナラ・出典整理・記事の無料版メーカーをタイムラインに載せる**　— カードから既存Toolの詳細を開く。　〔コードあり: `components/noah-coconala.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1413)　（主な分野: 稼ぐ仕組み）<br>
│<br>
◐ 2026-11-29　**ココナラ詳細はAgent詳細の枠に案件管理を置く**　— 既存の案件管理と応募前チェックを同じ枠に置く。　〔設計書だけ: `docs/noah/spec-115-pin-grid.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L574)　（主な分野: Agent の詳細（ディテール））<br>
│<br>
○ 2026-11-29　**Noah公開時は毎分の無料クラウド起動Workerで予定・通知も起動**　— Cloudflare無料枠のcron上限のため。新規有料契約・既存cron削除はしない（task144, PR #123）。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L1406)　（主な分野: 進め方・リポジトリの決まり）<br>
│<br>
◐ 2026-11-26　**ココナラ等の受注型を無料枠で提供**　— 実eSIMは原資確保後。収益の帰属は案件ごと。最初は本人名義と運営名義を別案件で試す。　〔設計書だけ: `docs/noah/esim-recurring-work-implementation.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L639)　（主な分野: 稼ぐ仕組み）<br>
│<br>
◐ 2026-11-25　**個人情報はシームレス登録。招待で広げる案**　— 連絡先から取り込む。銀行アプリの自動収集は採らない。Muse・Clubhouse型の招待。　〔設計書だけ: `docs/noah/trial-300.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L661)　（主な分野: eSIM・料金・本人確認）<br>
│<br>
● 2026-11-24　**無料クラウドは Workers AI の無料割当（1日10,000 neuron**　— 全体8,000・本人2,400・1件1,200。Workers Paid はまだ申し込まない。　〔コードあり: `components/noah-cloud-agent.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L732)　（主な分野: トークン（ニューロン・計算枠））<br>
│<br>
◐ 2026-11-22 19:36　**X等の便利機能をNoahに集め、パッケージを上に出す**　— Codexが1日1回ブラウザで読み日本語で理解を書く。最初の20人はClaudeが選ぶ。task 125・126。　〔設計書だけ: `docs/services/noah-agent-collection.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L742)　（主な分野: Noah の棚・検索・集める仕組み）<br>
│<br>
◐ 2026-11-22　**ココナラの返信・応募・納品を専用の画面なしChromeで実行**　— 本人のMacで別の作業を続けられる。　〔設計書だけ: `docs/services/noah-screenless.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L759)　（主な分野: 稼ぐ仕組み）<br>
│<br>
● 2026-11-22　**DaisukeのココナラAgentで案件探索と提案の下書き**　— 下書き専用経路には外部送信を設けず、Noahから停止しても成果を保持。　〔コードあり: `app/coconala-team/page.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L744)　（主な分野: 稼ぐ仕組み）<br>
│<br>
● 2026-11-22　**Browser Use は参考だけ。登録の実行は Noah が自分で持つ**　— Cloudflare 上の独立ブラウザ・登録先固定の手順・本人確認時だけのスマホ操作・期限/取消/結果不明の停止。公式API登録も同じ入口。　〔コードあり: `lib/noah-registration-runtime-server.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L801)　（主な分野: つなげる・動かす・クラウド）<br>
│<br>
● 2026-11-22　**Macが停止してもクラウドで収集・掲載・評価更新を続ける**　— GitHub ActionsとNoah R2の非公開再開状態を使い、確認後にMac常駐を停止。　〔コードあり: `scripts/noah-collector-daily.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L781)　（主な分野: つなげる・動かす・クラウド）<br>
│<br>
● 2026-11-22　**並びは X・Reddit・Pinterest の形を借り、学習なし・乱数なし**　— 票=保存+2×成果−5×表示しない。「これも使われています」は5人以上の保存から。　〔コードあり: `lib/noah-boards-store.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1236)　（主な分野: Noah の棚・検索・集める仕組み）<br>
│<br>
◐ 2026-11-22　**評価元（GitHubスター等）の数を常時表示**　— 未取得は0で補わない。Noah王冠と外部評価は混ぜない。　〔設計書だけ: `docs/services/noah-agent-collection.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L765)　（主な分野: Noah の棚・検索・集める仕組み）<br>
│<br>
● 2026-11-22　**Agentを常に集める仕組みを作る（task121）**　— Hacker News・GitHub・HF・npm・Docker・awesome一覧を足す。X・Reddit・Blueskyは運営のCodexが読む。　〔コードあり: `scripts/noah-collector-feeds.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L776)　（主な分野: Noah の棚・検索・集める仕組み）<br>
│<br>
● 2026-11-22　**Agentを集めて出典付き紹介としてNoahへ署名付きで掲載**　— 公式MCP台帳・GitHub/HF検索・X公式検索。候補・接続確認・公開掲載を区別。task120。　〔コードあり: `scripts/noah-agent-collector.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L785)　（主な分野: Noah の棚・検索・集める仕組み）<br>
│<br>
◐ 2026-11-20　**提案：有料Agentは仮売上→接続の確認→確定**　— 手数料10%と従量30%は変えない。Stripe sandbox が先。　〔設計書だけ: `docs/services/noah-agent-purchase.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L888)　（主な分野: お金（決済・払い出し・定期便））<br>
│<br>
◌ 2026-11-18　**完全自動化する。ココナラの送信は自動を初期値に**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L902)　（主な分野: 稼ぐ仕組み）<br>
│<br>
◌ 2026-11-18　**提案（不採用）：ココナラは自動巡回しない**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L906)　（主な分野: 稼ぐ仕組み）<br>
│<br>
◌ 2026-11-18　**anicca-products と同じ事をココナラで**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L905)　（主な分野: 稼ぐ仕組み）<br>

## 2026-10

◌ 2026-10-26　**動画生成はHiggsfieldのKling 4.0、会話をObsidianへ**　— 1秒1トークン。今までの会話・知識を全部Obsidianに移し体系化・図解。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1098)　（主な分野: 進め方・リポジトリの決まり）<br>
│<br>
◌ 2026-10-10　**エージェントのコード公開は求めない・決済自社で0%**　— Stripe手数料を避ける。作る人：使う人＝9：1。設計を組める人を募集。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1074)　（主な分野: お金（決済・払い出し・定期便））<br>
│<br>
◌ 2026-10-10　**エージェントタイムライン：外部から取得しDM審査**　— X／Product Hunt／HuggingFace／GitHubからAPI取得。有料・非オープンはDM審査。シェア・コメント、bot排除。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1075)　（主な分野: Noah の棚・検索・集める仕組み）<br>

## 2026-09

◌ 2026-09-22　**3万人限定配布、ココナラ仕事を取って分配**　— ココナラの仕事を取り「みんなのAI（スマホのローカルGPU）」に振り、成果物を提供し、お金はうちのアカウントに入り分配する。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1037)　（主な分野: お金（決済・払い出し・定期便））<br>
│<br>
◌ 2026-09-22　**Sky：開発者が入れるツール・B2Bハブ、OSから分断**　— Stripeのコードのように入れたらハブが使える。OSもSkyも無料公開しデータ回収。パッケージを60万〜150万で売る案。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1041)　（主な分野: つなげる・動かす・クラウド）<br>
│<br>
◌ 2026-09-09　**全自動Notion：設計書の変更を通知・連携**　— 設計書をいじったら通知、GitHubの一部ファイルを変えたらNotionへ。他の人も入れられるようセキュリティを徹底。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L968)　（主な分野: 進め方・リポジトリの決まり）<br>
│<br>
◌ 2026-09-08　**Stripe・Binance・BTC・メタマスクを1つの管理画面に**　— 「全部まとめた管理画面つくる」。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L961)　（主な分野: お金（決済・払い出し・定期便））<br>
│<br>
◌ 2026-09-04　**GTAに入れる動画自動化ツール（YouTube）**　— 台本から自動投稿・運営までボタンひとつ（Higgsfield経由）。自動化の画面をジャックされないようにしたい。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L960)　（主な分野: 稼ぐ仕組み）<br>
│<br>
◌ 2026-09-04　**GitHubとTelegramのbot統合（アイアンマン）**　— TelegramからCodexへ指示と結果を受けられるが「いまいちやった」。フロントをアイアンマンにする？　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L959)<br>
│<br>
◌ 2026-09-04　**BotのAPIは同時に作る・アカウントはTelegramだけ**　— 秘密鍵・APIはsupabase / railway。「テレグラムしか使わないようにしたい」。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L954)　（主な分野: 進め方・リポジトリの決まり）<br>
│<br>
◌ 2026-09-03　**決済：Stripeのグラフで見る管理画面**　— 経費・給料も管理。「財布一緒で、かいやさんがお金出してるから半々」。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L949)　（主な分野: お金（決済・払い出し・定期便））<br>
│<br>
◌ 2026-09-02　**今入れる機能：ココナラ・米国版・申請自動化**　— ココナラとアメリカ版ココナラ、アプリを作って運営・更新できる機能、申請自動化ツール。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L945)　（主な分野: 稼ぐ仕組み）<br>
│<br>
◌ 2026-09-02　**DORA OS：10個の販売ツールをTelegramで1つに**　— DORA OS（ドラえもん）＝「10個の販売ツールを、Telegramからひとつに」。github k999ln/Mr.。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L947)　（主な分野: つなげる・動かす・クラウド）<br>
● 2026-12-27　**Sky300 の利用条件を参照し、根拠と再確認が必要な候補を分ける**　— 調査台帳から3件まで。実行は含めない。 本人が自分のクラウド Agent に検索を明示した場合だけ条件を添える。90日を超えた確認に再確認を促す。通常の依頼文で明示した場合も対象。本番配備と実モデルでの回答は未確認。　〔コードあり（途中）: `lib/sky300-find.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L32)<br>
● 2026-12-25　**Sky300でサービスの利用条件を比べる**　— 300件の調査台帳から最大3件をEveに渡す。PC用のSky MCP接続で24件のデータや仕様を使う。 確かめられていない行を呼べない守りと試験がある。未確認の 154 件は残る。クラウド側の検索は、まだ無い。 12月27日にクラウド用の照会を追加（2026-12-27-external-9cf352）。本番での照会は未確認。　〔コードあり（途中）: `toolkits/sky-mcp-connector/sky300/tools.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L165)<br>
● 2026-12-25　**受け取り箱の文から「奥を見る」**　— 共有の受け口は受け取り箱のまま。渡すのは端末の中だけ。本人の Chrome と本番では未確認。　〔コードあり: `lib/noah-inbox.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L105)　（主な分野: 安全・法律・規約）<br>
● 2026-12-13 20:03　**記事「Building always-on agents」を、Noah の「続けて任せる」として入れる**　— 「もっと全力で考えた上でどう導入できるか設計書作ってそれをopusに実装させて」「でgithubにpush merge」。出来事の箱・予定・記憶・聞いて待つ・知らせを足す（仕様書 290・作業票 290）。 設定は閉・本番の表は未適用（0083 と、順番の列を足す migration が要る）。実装はあるが、使っている人はいない。　〔コードあり: `lib/noah-standing-engine.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L267)<br>
◌ 2026-12-12　**rock の Cloudflare のアカウントは kaiya の物でつないだ**　— 会話だけに残っていた決定。2026-12-13 に記録へ足した。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L319)　（主な分野: 進め方・リポジトリの決まり）<br>
◐ 2026-12-11 18:17　**代金は会社が預かり月1回払い出す。Stripeは使わず、最初の国は米国**　— 日をずらして払い出す。決済の会社は未定。応援のお礼はトークン。 預かってから渡す形に直す作業票 368 を足した（未着手）。　〔設計書だけ: `docs/noah/agent-market-go-live-20261211.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L333)　（主な分野: お金（決済・払い出し・定期便））<br>
◐ 2026-12-11 03:41　**起業支援枠へ Cloudflare→AWS→Azure の順で申し込む**　— ニューヨークの avocado LLC。会社の事実が8つ足りず未送信。 2026-12-25 の時点でも未送信。送る許可は申込ごとに要る。残りと期限を見るコードはある（設定は空）。　〔設計書だけ: `docs/noah/startup-credits-applications-20261211.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L357)　（主な分野: 進め方・リポジトリの決まり）<br>
◐ 2026-12-11 03:41　**Claude 用の Higgsfield アカウントを決める**　— deconstructivistshrimp1828（Ultra）。　〔設計書だけ: `docs/noah/model-shelf-design-20261211.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L357)　（主な分野: 進め方・リポジトリの決まり）<br>
● 2026-12-11 02:31　**12の問いをClaudeに任せた。SNS拡張7章・作業の1コマ4章・冷える道9章**　— Metaへの申請・インスタのアカウント作成・冷える道を設計に入れる事は決めていない。 2026-12-25: コマは一部（MCP で作る画面と提供元の実行の画面は、まだ）。5 秒の動きはコードあり。100 円は置き換え済みで、値段は付けない。　〔コードあり: `components/noah-work-panels.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1443)　（主な分野: 進め方・リポジトリの決まり）<br>
◐ 2026-12-08　**入口のページを Apple の製品ページのような形で作る**　— 要素は 1 個ずつ本人が変える。内容だけ avokado にして、デザインは手本と同じ。会話だけに残っていた決定。下書きと、部品を 1 個ずつ替える道具がある（作業票 390）。手本との照合と、出す事は、まだ。　〔設計書だけ: `design/avokado-entrance/README.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L319)　（主な分野: 見た目・ブランド・入口）<br>
◐ 2026-12-06 00:12　**払い出しは Stripe 送金か銀行振込。定期便の現金は残高に入れる**　— 銀行振込は50,000円から。今は国内だけ。受ける名義は当面ノエル個人。　〔設計書だけ: `docs/noah/akira-payment-decisions-20261206.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L375)　（主な分野: お金（決済・払い出し・定期便））<br>
◐ 2026-12-05 21:02　**iPhone アプリは計算共有のオン・オフだけに使う**　— 参加アプリに値段・買う・払うを置かない。Apple のアプリ内課金は設計に入れない。　〔設計書だけ: `docs/noah/compute-pool-iphone-app-20261205.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L385)　（主な分野: みんなの計算・端末の LLM）<br>
● 2026-12-05　**プロフィールにココナラを作品として載せる**　— 自作Agentは保存先ごとに読み込んで作品として表示する。　〔コードあり: `components/noah-profile-portfolio.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L439)　（主な分野: 稼ぐ仕組み）<br>
◐ 2026-12-05　**Noahホームから接続したLLMをEveのビルドで使う**　— 手始めにMac内Ollama接続で準備済みの文章モデルを選定に加える。　〔設計書だけ: `docs/services/noah-agent-upload.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L434)　（主な分野: Eve の仕様）<br>
● 2026-12-05　**300円Agentの購入はStripeに代えて自社のアキラ決済**　— Apple Payも選択肢。テスト台帳で受取先登録・仮売上・確定か取消を通す。　〔コードあり: `lib/sky-akira-demo.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L419)　（主な分野: お金（決済・払い出し・定期便））<br>
● 2026-12-05　**ココナラ・出典整理・記事の無料版メーカーを通常の外部Agentとして掲載**　— 一覧と検索に載せ、共通詳細で使う。既存のTool URLは共通詳細へ転送。　〔コードあり: `lib/noah-storefront.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L489)　（主な分野: Noah の棚・検索・集める仕組み）<br>
◌ 2026-12-05　**タイムラインは高さの違う表紙カードを詰めて並べる**　— Pinterestの「profile card」検索を参考にする。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L345)　（主な分野: Noah の棚・検索・集める仕組み）<br>
● 2026-12-05　**Harvest Gate でダークウェブ由来のAgentも掲載できる**　— 公開Tor v3は運営確認の配布物と根拠を紐付け。静的検査と審査を通ると「Noahが読んだ」へ。　〔コードあり: `scripts/noah-harvest/check_harvest.py`〕　[出どころ](../structure/07-decisions-from-minutes.md#L422)　（主な分野: Noah の棚・検索・集める仕組み）<br>
● 2026-12-04 21:46　**SpiderはHugging FaceのAgentを使う前に版を固定して検査結果と照合**　— 危険・要注意・未確認・上限超過のどれかで、取り込み・再利用・公開Gradioへの依頼を止める。　〔コードあり: `lib/noah-source-import.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L475)　（主な分野: 安全・法律・規約）<br>
● 2026-12-04 03:29　**小さな道具の入口は /tools・決済は Stripe 直接**　— 鍵1つで全部有料。値段などは環境変数で、そろうまで売らない。値段候補は月300円・US$2。　〔コードあり: `app/tools/route.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L516)　（主な分野: 稼ぐ仕組み）<br>
◐ 2026-12-04　**登録の自動入力は「Appleで続ける」「Googleで続ける」で名前とメールだけ**　— ログインには使わない。鍵が無い時はボタンを出さず手入力で登録できる。　〔設計書だけ: `docs/services/noah-registration-agent.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L465)　（主な分野: eSIM・料金・本人確認）<br>
○ 2026-12-04　**個人用Spiderは公開元のリリースと調査報告も読む**　— 各AgentのTorでの提供と地下での利用について、出典と前回から判明したことを通知する。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L507)　（主な分野: 安全・法律・規約）<br>
● 2026-12-02　**個人用Spiderが公開Tor情報源と地下活動を調べ知らせる**　— 新しい AI Agent や裏付けの更新を本人へ。取得経路を記録。12月4日に対象を広げた。　〔コードあり: `toolkits/spider-guard/agent-watch.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L537)　（主な分野: 安全・法律・規約）<br>
◐ 2026-11-30　**ココナラ詳細は用途・依頼例・使い方の順**　— 利用を選んでから共通の操作欄を開く。　〔設計書だけ: `docs/noah/spec-115-pin-grid.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L569)　（主な分野: Agent の詳細（ディテール））<br>
● 2026-11-29　**ココナラ・出典整理・記事の無料版メーカーをタイムラインに載せる**　— カードから既存Toolの詳細を開く。　〔コードあり: `components/noah-coconala.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1414)　（主な分野: 稼ぐ仕組み）<br>
◐ 2026-11-29　**ココナラ詳細はAgent詳細の枠に案件管理を置く**　— 既存の案件管理と応募前チェックを同じ枠に置く。　〔設計書だけ: `docs/noah/spec-115-pin-grid.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L575)　（主な分野: Agent の詳細（ディテール））<br>
○ 2026-11-29　**Noah公開時は毎分の無料クラウド起動Workerで予定・通知も起動**　— Cloudflare無料枠のcron上限のため。新規有料契約・既存cron削除はしない（task144, PR #123）。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L1407)　（主な分野: 進め方・リポジトリの決まり）<br>
◐ 2026-11-26　**ココナラ等の受注型を無料枠で提供**　— 実eSIMは原資確保後。収益の帰属は案件ごと。最初は本人名義と運営名義を別案件で試す。　〔設計書だけ: `docs/noah/esim-recurring-work-implementation.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L640)　（主な分野: 稼ぐ仕組み）<br>
◐ 2026-11-25　**個人情報はシームレス登録。招待で広げる案**　— 連絡先から取り込む。銀行アプリの自動収集は採らない。Muse・Clubhouse型の招待。　〔設計書だけ: `docs/noah/trial-300.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L662)　（主な分野: eSIM・料金・本人確認）<br>
● 2026-11-24　**無料クラウドは Workers AI の無料割当（1日10,000 neuron**　— 全体8,000・本人2,400・1件1,200。Workers Paid はまだ申し込まない。　〔コードあり: `components/noah-cloud-agent.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L733)　（主な分野: トークン（ニューロン・計算枠））<br>
◐ 2026-11-22 19:36　**X等の便利機能をNoahに集め、パッケージを上に出す**　— Codexが1日1回ブラウザで読み日本語で理解を書く。最初の20人はClaudeが選ぶ。task 125・126。　〔設計書だけ: `docs/services/noah-agent-collection.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L743)　（主な分野: Noah の棚・検索・集める仕組み）<br>
◐ 2026-11-22　**ココナラの返信・応募・納品を専用の画面なしChromeで実行**　— 本人のMacで別の作業を続けられる。　〔設計書だけ: `docs/services/noah-screenless.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L760)　（主な分野: 稼ぐ仕組み）<br>
● 2026-11-22　**DaisukeのココナラAgentで案件探索と提案の下書き**　— 下書き専用経路には外部送信を設けず、Noahから停止しても成果を保持。　〔コードあり: `app/coconala-team/page.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L745)　（主な分野: 稼ぐ仕組み）<br>
● 2026-11-22　**Browser Use は参考だけ。登録の実行は Noah が自分で持つ**　— Cloudflare 上の独立ブラウザ・登録先固定の手順・本人確認時だけのスマホ操作・期限/取消/結果不明の停止。公式API登録も同じ入口。　〔コードあり: `lib/noah-registration-runtime-server.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L802)　（主な分野: つなげる・動かす・クラウド）<br>
● 2026-11-22　**Macが停止してもクラウドで収集・掲載・評価更新を続ける**　— GitHub ActionsとNoah R2の非公開再開状態を使い、確認後にMac常駐を停止。　〔コードあり: `scripts/noah-collector-daily.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L782)　（主な分野: つなげる・動かす・クラウド）<br>
● 2026-11-22　**並びは X・Reddit・Pinterest の形を借り、学習なし・乱数なし**　— 票=保存+2×成果−5×表示しない。「これも使われています」は5人以上の保存から。　〔コードあり: `lib/noah-boards-store.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1237)　（主な分野: Noah の棚・検索・集める仕組み）<br>
◐ 2026-11-22　**評価元（GitHubスター等）の数を常時表示**　— 未取得は0で補わない。Noah王冠と外部評価は混ぜない。　〔設計書だけ: `docs/services/noah-agent-collection.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L766)　（主な分野: Noah の棚・検索・集める仕組み）<br>
● 2026-11-22　**Agentを常に集める仕組みを作る（task121）**　— Hacker News・GitHub・HF・npm・Docker・awesome一覧を足す。X・Reddit・Blueskyは運営のCodexが読む。　〔コードあり: `scripts/noah-collector-feeds.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L777)　（主な分野: Noah の棚・検索・集める仕組み）<br>
● 2026-11-22　**Agentを集めて出典付き紹介としてNoahへ署名付きで掲載**　— 公式MCP台帳・GitHub/HF検索・X公式検索。候補・接続確認・公開掲載を区別。task120。　〔コードあり: `scripts/noah-agent-collector.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L786)　（主な分野: Noah の棚・検索・集める仕組み）<br>
◐ 2026-11-20　**提案：有料Agentは仮売上→接続の確認→確定**　— 手数料10%と従量30%は変えない。Stripe sandbox が先。　〔設計書だけ: `docs/services/noah-agent-purchase.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L889)　（主な分野: お金（決済・払い出し・定期便））<br>
◌ 2026-11-18　**完全自動化する。ココナラの送信は自動を初期値に**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L903)　（主な分野: 稼ぐ仕組み）<br>
◌ 2026-11-18　**提案（不採用）：ココナラは自動巡回しない**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L907)　（主な分野: 稼ぐ仕組み）<br>
◌ 2026-11-18　**anicca-products と同じ事をココナラで**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L906)　（主な分野: 稼ぐ仕組み）<br>
◌ 2026-10-26　**動画生成はHiggsfieldのKling 4.0、会話をObsidianへ**　— 1秒1トークン。今までの会話・知識を全部Obsidianに移し体系化・図解。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1099)　（主な分野: 進め方・リポジトリの決まり）<br>
◌ 2026-10-10　**エージェントのコード公開は求めない・決済自社で0%**　— Stripe手数料を避ける。作る人：使う人＝9：1。設計を組める人を募集。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1075)　（主な分野: お金（決済・払い出し・定期便））<br>
◌ 2026-10-10　**エージェントタイムライン：外部から取得しDM審査**　— X／Product Hunt／HuggingFace／GitHubからAPI取得。有料・非オープンはDM審査。シェア・コメント、bot排除。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1076)　（主な分野: Noah の棚・検索・集める仕組み）<br>
◌ 2026-09-22　**3万人限定配布、ココナラ仕事を取って分配**　— ココナラの仕事を取り「みんなのAI（スマホのローカルGPU）」に振り、成果物を提供し、お金はうちのアカウントに入り分配する。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1038)　（主な分野: お金（決済・払い出し・定期便））<br>
◌ 2026-09-22　**Sky：開発者が入れるツール・B2Bハブ、OSから分断**　— Stripeのコードのように入れたらハブが使える。OSもSkyも無料公開しデータ回収。パッケージを60万〜150万で売る案。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1042)　（主な分野: つなげる・動かす・クラウド）<br>
◌ 2026-09-09　**全自動Notion：設計書の変更を通知・連携**　— 設計書をいじったら通知、GitHubの一部ファイルを変えたらNotionへ。他の人も入れられるようセキュリティを徹底。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L969)　（主な分野: 進め方・リポジトリの決まり）<br>
◌ 2026-09-08　**Stripe・Binance・BTC・メタマスクを1つの管理画面に**　— 「全部まとめた管理画面つくる」。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L962)　（主な分野: お金（決済・払い出し・定期便））<br>
◌ 2026-09-04　**GTAに入れる動画自動化ツール（YouTube）**　— 台本から自動投稿・運営までボタンひとつ（Higgsfield経由）。自動化の画面をジャックされないようにしたい。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L961)　（主な分野: 稼ぐ仕組み）<br>
◌ 2026-09-04　**GitHubとTelegramのbot統合（アイアンマン）**　— TelegramからCodexへ指示と結果を受けられるが「いまいちやった」。フロントをアイアンマンにする？　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L960)<br>
◌ 2026-09-04　**BotのAPIは同時に作る・アカウントはTelegramだけ**　— 秘密鍵・APIはsupabase / railway。「テレグラムしか使わないようにしたい」。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L955)　（主な分野: 進め方・リポジトリの決まり）<br>
◌ 2026-09-03　**決済：Stripeのグラフで見る管理画面**　— 経費・給料も管理。「財布一緒で、かいやさんがお金出してるから半々」。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L950)　（主な分野: お金（決済・払い出し・定期便））<br>
◌ 2026-09-02　**今入れる機能：ココナラ・米国版・申請自動化**　— ココナラとアメリカ版ココナラ、アプリを作って運営・更新できる機能、申請自動化ツール。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L946)　（主な分野: 稼ぐ仕組み）<br>
◌ 2026-09-02　**DORA OS：10個の販売ツールをTelegramで1つに**　— DORA OS（ドラえもん）＝「10個の販売ツールを、Telegramからひとつに」。github k999ln/Mr.。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L948)　（主な分野: つなげる・動かす・クラウド）<br>
