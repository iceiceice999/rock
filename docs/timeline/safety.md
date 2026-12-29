# 安全・法律・規約の年表

<!-- 手で直さない。`npm run timeline:sync` が data/spec-timeline.json から書き直します。 -->

[年表の入口](README.md)　点 67

## 2026-12

● 2026-12-26　**検査の結果待ちの Agent を、見張りの失敗と分ける**　— Hugging Face が検査の結果を出していない Agent は止めたまま、「検査の結果待ち」と理由を言う。見張りは警告にし、赤にしない。　〔コードあり: `scripts/noah-prod-keepalive.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L37)　（主な分野: つなげる・動かす・クラウド）<br>
│<br>
◐ 2026-12-25 18:19　**お礼は投稿に付けない・カードに書かない・PR を付ける**　— X の開発者の決まりと、日本の広告の表示の決まりから引いた線。Claude の案で、本人の確認待ち。　〔設計書だけ: `docs/noah/agent-card-and-referral-20261225.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L58)<br>
│<br>
● 2026-12-25 17:25　**調べ物で読む場所は、同じ運営者の場所から、本人が選んで足す**　— 条件は 5 つ。ウィキメディアの 3 つを、決まりのファイルに書いた時だけ読む。既定は変えない。法令・論文・補助金は確かめてから（作業票 385）。　〔コードあり: `lib/eve-search-places.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L41)　（主な分野: Eve の仕様）<br>
│<br>
● 2026-12-25 17:25　**絵の仕事を足す。端末の中の絵の口へ、決まった形で頼む**　— 指示文は文章の席が書き、絵はこの端末の絵のモデルが作る。第 1 候補は FLUX.2 klein 4B。偽物の口で試験。本物のモデルでは未確認（作業票 384）。　〔コードあり: `scripts/eve-crew.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L38)　（主な分野: Eve の仕様）<br>
│<br>
● 2026-12-25 17:25　**Codex へ送る回数と量の上限、返事が無かった後の休み**　— 確認なしは 1 日 20 回、送る量は 1 日 200,000 字、返事が無かった後は 10 分休む。本人の情報らしい文字がある時は窓で確認。値は Claude の決め。　〔コードあり: `scripts/eve-rules.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L39)　（主な分野: Eve の仕様）<br>
│<br>
● 2026-12-25 17:25　**端末の中だけで終わる計画でも、採用を自動にしない**　— 設計と採用を分ける決めのまま。書き直しの計画も、採用は本人。　〔コードあり: `scripts/eve-amc.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L43)　（主な分野: Eve の仕様）<br>
│<br>
● 2026-12-25 15:50　**イブは設計だけ。工程ごとに合う・安いエンジンへ振り分ける**　— 2026-12-19 の設計を実装する。純粋関数で、同じ入力なら同じ割り当て。無検閲は自動で選ばない。断られた工程は held: content-review にして本人を待つ。　〔コードあり: `lib/eve-engine-router.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L127)　（主な分野: Eve の仕様）<br>
│<br>
◐ 2026-12-25 14:53　**無検閲のモデルの出す先を、携帯だけの利用者へ広げる**　— 携帯は、通常版でブラウザを測る所から始める。無検閲を携帯で開ける条件は 6 つ。開けるのは本人。　〔設計書だけ: `codex/tasks/368-eve-phone-local-model.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L129)　（主な分野: mii・RockstarOS）<br>
│<br>
● 2026-12-25 14:53　**新しいモデルを、公式の口だけで集めて候補の表を作る**　— Hugging Face・GitHub・Hacker News・Zenn・Qiita などの口とフィードを読む。Reddit・Ollama の一覧・X は読まない。モデルを取らず、選ばない。入れるかは、人が測って決める。　〔コードあり: `scripts/eve-model-watch.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L130)　（主な分野: Eve の仕様）<br>
│<br>
◐ 2026-12-25 14:53　**本人の端末で動くモデルを、役割表の「手元の席」に座らせる**　— つなぐ先は 127.0.0.1 だけ。無検閲の席は、本人の同意が要る。Mac に入れてある物を、通常版と比べる。　〔設計書だけ: `codex/tasks/366-eve-local-seat.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L134)　（主な分野: Eve の仕様）<br>
│<br>
◐ 2026-12-25 14:53　**無検閲のモデルを、携帯だけの人まで届ける仕組みを設計する**　— 作る順は、新着モデルの見張り・手元の席・止める物の検査・携帯の 4 つ。利用者へ出す前に、止める物の検査と 18 歳以上の確かめが要る。断られた工程を自動で回さない。　〔設計書だけ: `docs/noah/unfiltered-phone-20261225.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L128)　（主な分野: Eve の仕様）<br>
│<br>
◐ 2026-12-25 14:53　**無検閲でも止める物の既定案は 5 つ**　— 子どもを性的に扱う内容は外せない。検査が動かない時は、無検閲のモデルも動かさない。決めるのは本人。　〔設計書だけ: `codex/tasks/367-unfiltered-stop-check.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L135)<br>
│<br>
◐ 2026-12-25 13:38　**広報は X の公式の口で出す。本数と費用の上限はコード**　— 投稿 1 本 0.015 ドル。URL は入れない。公式の口を通さない出し方は作らない。設定は閉じたまま。　〔設計書だけ: `codex/tasks/363-eve-publicity-x.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L138)　（主な分野: 稼ぐ仕組み）<br>
│<br>
● 2026-12-25　**鍵や本人の書類を使う工程は、ほかの人の端末へ出さない**　— 審議の読み。鍵らしい文字を含む依頼を断る。検査だけでは 0 件を約束できない。　〔コードあり（途中）: `lib/noah-compute-pool-secrets.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L89)　（主な分野: みんなの計算・端末の LLM）<br>
│<br>
● 2026-12-25　**Eve の相談で作った文に、渡した資料の出どころを付ける**　— 初めに付けた形を見せ、外してから出せる。仕事の成果の頁には、つないでいない。　〔コードあり: `lib/eve-sourced-draft.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L93)　（主な分野: Eve の仕様）<br>
│<br>
● 2026-12-25　**Eye から公開で変えられない部品**　— 値段・同意・お金・本人確認など 11 種類。公開・承認と、当てる側の 2 か所で止める。　〔コードあり: `lib/noah-eye-store.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L64)　（主な分野: 進め方・リポジトリの決まり）<br>
│<br>
◐ 2026-12-25　**e-Stat は検索の頁を開くまま。サーバーを通る形は設計書だけ**　— 仮の決め。本人の確かめが出るまで作らない。　〔設計書だけ: `docs/services/noah-deep-estat.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L105)<br>
│<br>
◐ 2026-12-25　**生体の値は、本人の鍵や端末の中だけで照らし合わせる**　— 会社に送らない。会社や端末が、生体の情報で人を見分ける事はしない。生体の値の列が 0 件である事を試験で見る。　〔設計書だけ: `docs/noah/memo-20261222-design.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L99)<br>
│<br>
● 2026-12-25　**登録がそろわない手は門で止まる**　— 本人の名義で外へ出す手は、登録エージェントが付いている時だけ。eSIM の人と試しの人だけ。預かるのは番号などの文字だけで、画像は預からない。NOAH\_HANDS は閉じたまま。　〔コードあり: `lib/noah-hand-gate.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L107)<br>
│<br>
● 2026-12-25　**任せ方: 選ぶまでは、1 日 1 回のまとめで知らせる**　— 初めからたずねるのは支払いだけ。応募・返信・納品の既定は「知らせる」。NOAH\_TRUST は閉。　〔コードあり: `lib/noah-trust.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L77)<br>
│<br>
◐ 2026-12-25　**公的な機関への協力の手順**　— 設計書だけ。6 つの手順のうち決まっているのは 1 つ。決まるまで、提供の手続きを始めない。　〔設計書だけ: `docs/structure/03-esim.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L100)<br>
│<br>
● 2026-12-25　**任せ方: 口座・身分証・支払いでも「鳴らさずに記録だけ」を選べる**　— 仮の決め。記録の 1 行は必ず残る。支払いは上限額がある時だけ。NOAH\_TRUST は閉じたまま。　〔コードあり: `lib/noah-trust.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L108)<br>
│<br>
● 2026-12-25　**受け取り箱の文から「奥を見る」**　— 共有の受け口は受け取り箱のまま。渡すのは端末の中だけ。本人の Chrome と本番では未確認。　〔コードあり: `lib/noah-inbox.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L104)<br>
│<br>
● 2026-12-25　**任せ方は、外へ出す道の全部に当てる**　— 手・投稿・SNS の返事。道の一覧があり、足し忘れると試験が落ちる。パッケージが自動で続ける時の道具は、まだ読まない。　〔コードあり: `lib/noah-sns-trust.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L76)<br>
│<br>
◐ 2026-12-25　**奥の入口の mii の声**　— 設計だけ。　〔設計書だけ: `docs/services/noah-deep-voice.md`〕　[出どころ](../services/noah-deep-voice.md#L1)<br>
│<br>
● 2026-12-25　**奥の入口: 発信の前に門を置かず、言葉が残る所を知らせる**　— 資料が 0 件でも自分の文を出せる。開くボタンの近くに、相手の場所と履歴に残る事を書く。　〔コードあり: `components/noah-deep-bridge.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L94)<br>
│<br>
● 2026-12-25　**奥の入口: 自分の文を書き、選んだ資料の出どころを付ける**　— 資料が 0 件でも出せる。写す・共有ができる。画面は 6 つの言語。本人の Chrome と本番では未確認。　〔コードあり: `components/noah-deep-bridge.tsx`〕　[出どころ](../../CHANGELOG.md)<br>
│<br>
● 2026-12-25　**奥の入口に自分の場所を足せる**　— 20 個まで（候補）。https の検索の頁を開くだけ。家の中の番地と .onion は断る。　〔コードあり: `lib/noah-deep-own.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L106)<br>
│<br>
● 2026-12-25　**SNS へ外に出る物は、任せ方の 1 つの門だけを通る**　— 返事・DM・予約投稿。許可は 1 回だけ使い、結果が分からない時は送り直さない。NOAH\_TRUST は閉。　〔コードあり: `lib/noah-sns-trust.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L46)<br>
│<br>
◐ 2026-12-25　**見守りは設計書だけ。作る時も時刻 1 つだけを置く**　— 詐欺チェックと同じ組で、最後に動きがあった時刻だけ。履歴の表は作らない。　〔設計書だけ: `docs/noah/memo-20261222-design.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L103)<br>
│<br>
● 2026-12-25　**手の委任状の文と版を直した**　— 前の版に同意した人は、同意し直しが要る。NOAH\_HANDS は閉。　〔コードあり: `lib/noah-hands.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L75)<br>
│<br>
◐ 2026-12-22　**センサーによる見守りの案**　— 通知先は本人が選んだ人。居場所・生体識別・思想の分類・自動通報を対象外とする。　〔設計書だけ: `docs/noah/memo-20261222-design.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L182)<br>
│<br>
● 2026-12-21　**RockstarOSの自社ビルドをZwordで比較する**　— Spiderは未解析範囲を報告し、Eveが変更候補と再試験を説明する。　〔コードあり: `scripts/rockstar-zword.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L195)　（主な分野: mii・RockstarOS）<br>
│<br>
● 2026-12-19 02:27　**話した人を声で見分けて、その人の保存先と履歴へ振り分ける**　— Cardputer と Mac の Eve。迷ったら名前に「？」を付けて聞き返す。見分けは承認・支払・署名・鍵に使わない。Wi-Fi は在室の候補を減らすだけ。クラウドの記憶へのつなぎは次の段。　〔コードあり: `systems/rock-star-os/targets/avocado-mini/noah-lite/eve_household.py`〕　[出どころ](../structure/07-decisions-from-minutes.md#L158)　（主な分野: Eve の仕様）<br>
│<br>
● 2026-12-19　**最初の仕事は利用者本人の名義で扱う**　— 会社が一括で受ける案は採用しない。4,000〜5,000人は当時の検討上の目安。 売り場の表は本人の口だけを使う。手の設定は閉じたまま。　〔コードあり（途中）: `lib/noah-business.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L147)　（主な分野: 稼ぐ仕組み）<br>
│<br>
● 2026-12-18　**大切な人の詐欺チェックと連絡**　— 本人が選んだ内容を端末で確認し、同意した組だけに危険の種類と時刻を知らせる。　〔コードあり: `lib/noah-scam-guard.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L204)<br>
│<br>
◐ 2026-12-14 03:56　**同じ日の 2 つの音声メモは、同じ物を 2 つ作らない形にまとめる**　— 03:52 のメモ（Dove と登録エージェント。PR #363）と、この設計書のメモを 1 つにまとめる。取りに行く Agent は Dove、選び方は見方、通知の好みは任せ方（門が読む本人の好み）。作業票は 297〜303。設計書 2 章の K6・K7（設計した人の判断。本人の確かめ待ち）。　〔設計書だけ: `docs/noah/memo-20261214-design.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L247)　（主な分野: そのほか）<br>
│<br>
● 2026-12-14 03:56　**任せ方: 種類ごとに、たずねる・知らせる・任せる**　— 8 つの種類ごとに本人が段を決める。既定は 11-18 の「完全自動化する」に合わせて待たずに進める段に寄せ、たずねるのは支払いと、本人が「たずねる」にした種類だけ。口座・身分証・支払いは「知らせる」より下げない床（設計した人の判断。本人の確かめ待ち）。門が読む本人の好みで、委任状の代わりにはしない。切り替え NOAH\_TRUST（設計書 6 章、作業票 298）。 実装は PR #365（設定は閉じたまま）。 2026-12-25 に、手の門から読む形と、口座・身分証・支払いでも鳴らさずに記録だけ残す段を足した（仮の決め）。設定は閉。0103 の表は本番に未適用。　〔コードあり: `lib/noah-trust.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L240)<br>
│<br>
● 2026-12-14 03:52　**登録エージェントが、パスポートまで預かる（投函口の箱）**　— ブラウザの中で封。開けるのは登録を実行する役だけ。だれにも表示しない。マイナンバーは預からない。作業票 292。 設定は閉。公開鍵は空。 2026-12-25: 画像は預からず、番号などの文字だけにした。本人の端末の署名 1 つで 1 回だけ開ける。本番の表は未適用。　〔コードあり: `lib/noah-identity-seal.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L248)　（主な分野: eSIM・料金・本人確認）<br>
│<br>
● 2026-12-14 03:52　**委任状の範囲の中は、初めての相手でも聞かずに進める**　— 1 回だけ同意。送った事は、今は 1 日 1 回のまとめで知らせる（止まった時はすぐ）。応募 1 日 10・登録 月 5・12 か月（確認待ち）。作業票 293。　〔コードあり（設定で閉じている）: `lib/noah-hands.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L250)　（主な分野: つなげる・動かす・クラウド）<br>
│<br>
● 2026-12-11 03:41　**お金を賭ける市場は作らず、予測リーグだけ実装**　— 免許の無い賭けの市場は作らないと Claude が答えた。 実装されたリーグの利用には NOAH\_FORECAST\_LEAGUE と審査・対象者の条件が要る。　〔コードあり（設定で閉じている）: `app/noah/league/page.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L356)<br>
│<br>
● 2026-12-11 03:30　**SNS の自動送信は「ルール」を承認し、機械の守りを通す**　— 1通ごとの確認は無い。入れてよいリンクだけ・@禁止・1日の上限・全停止ボタン。　〔コードあり: `lib/noah-sns-core.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L352)<br>
│<br>
● 2026-12-11 02:59　**「ディープウェブとの橋」: 検索に出ない正規の場所への入口を作る**　— 判定せず並べるだけ。言葉はNoahのサーバーを通さず残さない。.onionは巡回しない。spec-260。　〔コードあり: `components/noah-deep-bridge.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1444)<br>
│<br>
● 2026-12-11　**関係者の判定は認証済みaccountか用途限定の印が一致した時だけ**　— credential\_sha256 は端末の印に使わない。欠けた印は未知。titleOpen等は真、marketOpen・careOpen は偽。　〔コードあり: `lib/noah-market-config.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L333)<br>
│<br>
● 2026-12-04 21:46　**SpiderはHugging FaceのAgentを使う前に版を固定して検査結果と照合**　— 危険・要注意・未確認・上限超過のどれかで、取り込み・再利用・公開Gradioへの依頼を止める。　〔コードあり: `lib/noah-source-import.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L474)<br>
│<br>
● 2026-12-04 04:42　**成人向けの分類は語の意味で決める**　— 年齢の意味の「成人」や「18+」(版番号)は根拠にしない。明確な語は成人向けのまま。　〔コードあり: `lib/noah-adult.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L482)<br>
│<br>
○ 2026-12-04　**個人用Spiderは公開元のリリースと調査報告も読む**　— 各AgentのTorでの提供と地下での利用について、出典と前回から判明したことを通知する。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L506)<br>
│<br>
● 2026-12-04　**成人向け・無検閲・顔の差し替えは18歳以上だけに出す**　— 「18歳以上です」と答えた人にだけ出す。最初は隠し、設定で切り替える（Q3）。　〔コードあり: `components/noah-adult.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L503)<br>
│<br>
● 2026-12-02　**個人用Spiderが公開Tor情報源と地下活動を調べ知らせる**　— 新しい AI Agent や裏付けの更新を本人へ。取得経路を記録。12月4日に対象を広げた。　〔コードあり: `toolkits/spider-guard/agent-watch.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L536)<br>
│<br>
● 2026-12-01　**成人向け一律除外をやめ、定期収集を正本へ切り替え**　— 11月22日の一律除外を更新。成人向けの公開Agentを収集・掲載し検索にも出す。　〔コードあり: `lib/noah-adult.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L551)<br>

## 2026-11

○ 2026-11-29　**モデル同梱のマルウェアもSpiderの検知対象にする**　— 危険な直列化形式・遠隔コード読込を読み込み前に止める。GGUFは固定hash・容量・構造を検査。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L1404)<br>
│<br>
◐ 2026-11-28 17:03　**公式を名乗る別作者のインストーラーを紹介から外す**　— 外すのは名前と説明の決まりだけ。審査者が外す物は本人が決める。　〔設計書だけ: `docs/services/noah-agent-collection.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L596)<br>
│<br>
● 2026-11-28　**Agent登録時にSpiderの読み取り検査を接続しリファクタへ渡す**　— 変更前後の検知を保存。秘密/個人情報候補はモデルへ渡さない。　〔コードあり: `scripts/build-spider-inspector.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1402)<br>
│<br>
◐ 2026-11-25　**eSIMと本人確認から本人専用の非公開クラウドを使える設計**　— 隔離・暗号化。具体的な犯罪の兆候は人の確認と法的手続きを経て最小限を公的機関へ。自動通報はしない。task132。　〔設計書だけ: `docs/structure/03-esim.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L651)<br>
│<br>
◐ 2026-11-25　**データ販売はしない（今は）と、検知を国・警察へ売る案**　— データはキープしたまま売る案もあり、05 の方針と合わせて決める。　〔設計書だけ: `docs/structure/05-business.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1186)<br>
│<br>
◐ 2026-11-25　**SIMの秘密鍵で守りを固め、犯罪を防ぐ案**　— 国・警察へ形で示す。通信の秘密と個人情報保護法の中で作り、利用者に隠さない。　〔設計書だけ: `docs/services/noah-safety-early-warning.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L663)<br>
│<br>
● 2026-11-22　**Noah アカウントを取込・掲載・取り下げ担当にし、権限は所有者scopeに固定**　— ログイン名の文字列ではなく安定した所有者scope。接続確認を依頼完了や利用人数に昇格しない。　〔コードあり: `db/schema.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L810)<br>
│<br>
● 2026-11-21　**取り下げ・報告の窓口は smash@avoado.si**　— NOAH\_REPORT\_CONTACT。/noah/help#bot の節と一覧・詳細からの道。　〔コードあり: `lib/noah-bot-notice.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L871)<br>
│<br>
● 2026-11-21　**共通アカウントのパスワードは 8 文字以上**　— 15文字から変更。上限128文字、ハッシュ・試行回数制限・所有者照合は維持。　〔コードあり: `components/rockstar-account.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L814)<br>
│<br>
◐ 2026-11-20　**提案：侵入試験Agentは共有の雲で受けない**　— 規約と商標は専門家の確認が要る。　〔設計書だけ: `docs/noah-design.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L890)<br>
│<br>
◐ 2026-11-20　**Agent が動く時に画面をジャックしない**　— 他人の Agent は画面と入力装置の無い専用端末でだけ動かす。本人の端末を操作する Agent は受けない。　〔設計書だけ: `docs/services/noah-screenless.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L883)<br>

## 2026-10

◌ 2026-10-10　**情報は専用鍵クラウドかローカル、サーバーに置かない**　— パスポートは狙われるので危ない。目の生体認証はミニでできる。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1078)<br>
│<br>
◌ 2026-10-07　**セキュリティを強みにする：エージェントの情報を抜かれない**　— Private Pixelの延長。設定が面倒なエージェントをヘルスケア用などパッケージ化。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1065)<br>
│<br>
◌ 2026-10-07　**アボカドLLCを2026-09-27にNY州で設立済み**　— 新聞2紙6週間掲載の手続きは必要。米国の電話番号・メールボックスはまだ。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1061)<br>

## 2026-09

◌ 2026-09-22　**ブロックチェーン界隈には入らない・売り抜けしない**　— 詐欺しやすい環境のため。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1048)<br>
│<br>
◌ 2026-09-14　**ユーザーデータ収集：キーワードだけ抽出**　— 音声・生活音は技術的には可能だが「いらないのでは」。目的と同意の取り方は未整理。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1000)<br>

## 2026-08

◌ 2026-08-23　**自前のサイバーセキュリティモデルは保留**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L928)<br>
● 2026-12-26　**検査の結果待ちの Agent を、見張りの失敗と分ける**　— Hugging Face が検査の結果を出していない Agent は止めたまま、「検査の結果待ち」と理由を言う。見張りは警告にし、赤にしない。　〔コードあり: `scripts/noah-prod-keepalive.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L38)　（主な分野: つなげる・動かす・クラウド）<br>
◐ 2026-12-25 18:19　**お礼は投稿に付けない・カードに書かない・PR を付ける**　— X の開発者の決まりと、日本の広告の表示の決まりから引いた線。Claude の案で、本人の確認待ち。　〔設計書だけ: `docs/noah/agent-card-and-referral-20261225.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L59)<br>
● 2026-12-25 17:25　**調べ物で読む場所は、同じ運営者の場所から、本人が選んで足す**　— 条件は 5 つ。ウィキメディアの 3 つを、決まりのファイルに書いた時だけ読む。既定は変えない。法令・論文・補助金は確かめてから（作業票 385）。　〔コードあり: `lib/eve-search-places.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L42)　（主な分野: Eve の仕様）<br>
● 2026-12-25 17:25　**絵の仕事を足す。端末の中の絵の口へ、決まった形で頼む**　— 指示文は文章の席が書き、絵はこの端末の絵のモデルが作る。第 1 候補は FLUX.2 klein 4B。偽物の口で試験。本物のモデルでは未確認（作業票 384）。　〔コードあり: `scripts/eve-crew.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L39)　（主な分野: Eve の仕様）<br>
● 2026-12-25 17:25　**Codex へ送る回数と量の上限、返事が無かった後の休み**　— 確認なしは 1 日 20 回、送る量は 1 日 200,000 字、返事が無かった後は 10 分休む。本人の情報らしい文字がある時は窓で確認。値は Claude の決め。　〔コードあり: `scripts/eve-rules.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L40)　（主な分野: Eve の仕様）<br>
● 2026-12-25 17:25　**端末の中だけで終わる計画でも、採用を自動にしない**　— 設計と採用を分ける決めのまま。書き直しの計画も、採用は本人。　〔コードあり: `scripts/eve-amc.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L44)　（主な分野: Eve の仕様）<br>
● 2026-12-25 15:50　**イブは設計だけ。工程ごとに合う・安いエンジンへ振り分ける**　— 2026-12-19 の設計を実装する。純粋関数で、同じ入力なら同じ割り当て。無検閲は自動で選ばない。断られた工程は held: content-review にして本人を待つ。　〔コードあり: `lib/eve-engine-router.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L128)　（主な分野: Eve の仕様）<br>
◐ 2026-12-25 14:53　**無検閲のモデルの出す先を、携帯だけの利用者へ広げる**　— 携帯は、通常版でブラウザを測る所から始める。無検閲を携帯で開ける条件は 6 つ。開けるのは本人。　〔設計書だけ: `codex/tasks/368-eve-phone-local-model.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L130)　（主な分野: mii・RockstarOS）<br>
● 2026-12-25 14:53　**新しいモデルを、公式の口だけで集めて候補の表を作る**　— Hugging Face・GitHub・Hacker News・Zenn・Qiita などの口とフィードを読む。Reddit・Ollama の一覧・X は読まない。モデルを取らず、選ばない。入れるかは、人が測って決める。　〔コードあり: `scripts/eve-model-watch.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L131)　（主な分野: Eve の仕様）<br>
◐ 2026-12-25 14:53　**本人の端末で動くモデルを、役割表の「手元の席」に座らせる**　— つなぐ先は 127.0.0.1 だけ。無検閲の席は、本人の同意が要る。Mac に入れてある物を、通常版と比べる。　〔設計書だけ: `codex/tasks/366-eve-local-seat.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L135)　（主な分野: Eve の仕様）<br>
◐ 2026-12-25 14:53　**無検閲のモデルを、携帯だけの人まで届ける仕組みを設計する**　— 作る順は、新着モデルの見張り・手元の席・止める物の検査・携帯の 4 つ。利用者へ出す前に、止める物の検査と 18 歳以上の確かめが要る。断られた工程を自動で回さない。　〔設計書だけ: `docs/noah/unfiltered-phone-20261225.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L129)　（主な分野: Eve の仕様）<br>
◐ 2026-12-25 14:53　**無検閲でも止める物の既定案は 5 つ**　— 子どもを性的に扱う内容は外せない。検査が動かない時は、無検閲のモデルも動かさない。決めるのは本人。　〔設計書だけ: `codex/tasks/367-unfiltered-stop-check.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L136)<br>
◐ 2026-12-25 13:38　**広報は X の公式の口で出す。本数と費用の上限はコード**　— 投稿 1 本 0.015 ドル。URL は入れない。公式の口を通さない出し方は作らない。設定は閉じたまま。　〔設計書だけ: `codex/tasks/363-eve-publicity-x.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L139)　（主な分野: 稼ぐ仕組み）<br>
● 2026-12-25　**鍵や本人の書類を使う工程は、ほかの人の端末へ出さない**　— 審議の読み。鍵らしい文字を含む依頼を断る。検査だけでは 0 件を約束できない。　〔コードあり（途中）: `lib/noah-compute-pool-secrets.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L90)　（主な分野: みんなの計算・端末の LLM）<br>
● 2026-12-25　**Eve の相談で作った文に、渡した資料の出どころを付ける**　— 初めに付けた形を見せ、外してから出せる。仕事の成果の頁には、つないでいない。　〔コードあり: `lib/eve-sourced-draft.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L94)　（主な分野: Eve の仕様）<br>
● 2026-12-25　**Eye から公開で変えられない部品**　— 値段・同意・お金・本人確認など 11 種類。公開・承認と、当てる側の 2 か所で止める。　〔コードあり: `lib/noah-eye-store.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L65)　（主な分野: 進め方・リポジトリの決まり）<br>
◐ 2026-12-25　**e-Stat は検索の頁を開くまま。サーバーを通る形は設計書だけ**　— 仮の決め。本人の確かめが出るまで作らない。　〔設計書だけ: `docs/services/noah-deep-estat.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L106)<br>
◐ 2026-12-25　**生体の値は、本人の鍵や端末の中だけで照らし合わせる**　— 会社に送らない。会社や端末が、生体の情報で人を見分ける事はしない。生体の値の列が 0 件である事を試験で見る。　〔設計書だけ: `docs/noah/memo-20261222-design.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L100)<br>
● 2026-12-25　**登録がそろわない手は門で止まる**　— 本人の名義で外へ出す手は、登録エージェントが付いている時だけ。eSIM の人と試しの人だけ。預かるのは番号などの文字だけで、画像は預からない。NOAH\_HANDS は閉じたまま。　〔コードあり: `lib/noah-hand-gate.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L108)<br>
● 2026-12-25　**任せ方: 選ぶまでは、1 日 1 回のまとめで知らせる**　— 初めからたずねるのは支払いだけ。応募・返信・納品の既定は「知らせる」。NOAH\_TRUST は閉。　〔コードあり: `lib/noah-trust.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L78)<br>
◐ 2026-12-25　**公的な機関への協力の手順**　— 設計書だけ。6 つの手順のうち決まっているのは 1 つ。決まるまで、提供の手続きを始めない。　〔設計書だけ: `docs/structure/03-esim.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L101)<br>
● 2026-12-25　**任せ方: 口座・身分証・支払いでも「鳴らさずに記録だけ」を選べる**　— 仮の決め。記録の 1 行は必ず残る。支払いは上限額がある時だけ。NOAH\_TRUST は閉じたまま。　〔コードあり: `lib/noah-trust.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L109)<br>
● 2026-12-25　**受け取り箱の文から「奥を見る」**　— 共有の受け口は受け取り箱のまま。渡すのは端末の中だけ。本人の Chrome と本番では未確認。　〔コードあり: `lib/noah-inbox.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L105)<br>
● 2026-12-25　**任せ方は、外へ出す道の全部に当てる**　— 手・投稿・SNS の返事。道の一覧があり、足し忘れると試験が落ちる。パッケージが自動で続ける時の道具は、まだ読まない。　〔コードあり: `lib/noah-sns-trust.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L77)<br>
● 2026-12-25　**奥の入口: 発信の前に門を置かず、言葉が残る所を知らせる**　— 資料が 0 件でも自分の文を出せる。開くボタンの近くに、相手の場所と履歴に残る事を書く。　〔コードあり: `components/noah-deep-bridge.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L95)<br>
● 2026-12-25　**奥の入口に自分の場所を足せる**　— 20 個まで（候補）。https の検索の頁を開くだけ。家の中の番地と .onion は断る。　〔コードあり: `lib/noah-deep-own.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L107)<br>
● 2026-12-25　**SNS へ外に出る物は、任せ方の 1 つの門だけを通る**　— 返事・DM・予約投稿。許可は 1 回だけ使い、結果が分からない時は送り直さない。NOAH\_TRUST は閉。　〔コードあり: `lib/noah-sns-trust.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L47)<br>
◐ 2026-12-25　**見守りは設計書だけ。作る時も時刻 1 つだけを置く**　— 詐欺チェックと同じ組で、最後に動きがあった時刻だけ。履歴の表は作らない。　〔設計書だけ: `docs/noah/memo-20261222-design.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L104)<br>
● 2026-12-25　**手の委任状の文と版を直した**　— 前の版に同意した人は、同意し直しが要る。NOAH\_HANDS は閉。　〔コードあり: `lib/noah-hands.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L76)<br>
◐ 2026-12-22　**センサーによる見守りの案**　— 通知先は本人が選んだ人。居場所・生体識別・思想の分類・自動通報を対象外とする。　〔設計書だけ: `docs/noah/memo-20261222-design.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L183)<br>
● 2026-12-21　**RockstarOSの自社ビルドをZwordで比較する**　— Spiderは未解析範囲を報告し、Eveが変更候補と再試験を説明する。　〔コードあり: `scripts/rockstar-zword.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L196)　（主な分野: mii・RockstarOS）<br>
● 2026-12-19 02:27　**話した人を声で見分けて、その人の保存先と履歴へ振り分ける**　— Cardputer と Mac の Eve。迷ったら名前に「？」を付けて聞き返す。見分けは承認・支払・署名・鍵に使わない。Wi-Fi は在室の候補を減らすだけ。クラウドの記憶へのつなぎは次の段。　〔コードあり: `systems/rock-star-os/targets/avocado-mini/noah-lite/eve_household.py`〕　[出どころ](../structure/07-decisions-from-minutes.md#L159)　（主な分野: Eve の仕様）<br>
● 2026-12-19　**最初の仕事は利用者本人の名義で扱う**　— 会社が一括で受ける案は採用しない。4,000〜5,000人は当時の検討上の目安。 売り場の表は本人の口だけを使う。手の設定は閉じたまま。　〔コードあり（途中）: `lib/noah-business.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L148)　（主な分野: 稼ぐ仕組み）<br>
● 2026-12-18　**大切な人の詐欺チェックと連絡**　— 本人が選んだ内容を端末で確認し、同意した組だけに危険の種類と時刻を知らせる。　〔コードあり: `lib/noah-scam-guard.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L205)<br>
◐ 2026-12-14 03:56　**同じ日の 2 つの音声メモは、同じ物を 2 つ作らない形にまとめる**　— 03:52 のメモ（Dove と登録エージェント。PR #363）と、この設計書のメモを 1 つにまとめる。取りに行く Agent は Dove、選び方は見方、通知の好みは任せ方（門が読む本人の好み）。作業票は 297〜303。設計書 2 章の K6・K7（設計した人の判断。本人の確かめ待ち）。　〔設計書だけ: `docs/noah/memo-20261214-design.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L248)　（主な分野: そのほか）<br>
● 2026-12-14 03:56　**任せ方: 種類ごとに、たずねる・知らせる・任せる**　— 8 つの種類ごとに本人が段を決める。既定は 11-18 の「完全自動化する」に合わせて待たずに進める段に寄せ、たずねるのは支払いと、本人が「たずねる」にした種類だけ。口座・身分証・支払いは「知らせる」より下げない床（設計した人の判断。本人の確かめ待ち）。門が読む本人の好みで、委任状の代わりにはしない。切り替え NOAH\_TRUST（設計書 6 章、作業票 298）。 実装は PR #365（設定は閉じたまま）。 2026-12-25 に、手の門から読む形と、口座・身分証・支払いでも鳴らさずに記録だけ残す段を足した（仮の決め）。設定は閉。0103 の表は本番に未適用。　〔コードあり: `lib/noah-trust.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L241)<br>
● 2026-12-14 03:52　**登録エージェントが、パスポートまで預かる（投函口の箱）**　— ブラウザの中で封。開けるのは登録を実行する役だけ。だれにも表示しない。マイナンバーは預からない。作業票 292。 設定は閉。公開鍵は空。 2026-12-25: 画像は預からず、番号などの文字だけにした。本人の端末の署名 1 つで 1 回だけ開ける。本番の表は未適用。　〔コードあり: `lib/noah-identity-seal.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L249)　（主な分野: eSIM・料金・本人確認）<br>
● 2026-12-14 03:52　**委任状の範囲の中は、初めての相手でも聞かずに進める**　— 1 回だけ同意。送った事は、今は 1 日 1 回のまとめで知らせる（止まった時はすぐ）。応募 1 日 10・登録 月 5・12 か月（確認待ち）。作業票 293。　〔コードあり（設定で閉じている）: `lib/noah-hands.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L251)　（主な分野: つなげる・動かす・クラウド）<br>
● 2026-12-11 03:41　**お金を賭ける市場は作らず、予測リーグだけ実装**　— 免許の無い賭けの市場は作らないと Claude が答えた。 実装されたリーグの利用には NOAH\_FORECAST\_LEAGUE と審査・対象者の条件が要る。　〔コードあり（設定で閉じている）: `app/noah/league/page.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L357)<br>
● 2026-12-11 03:30　**SNS の自動送信は「ルール」を承認し、機械の守りを通す**　— 1通ごとの確認は無い。入れてよいリンクだけ・@禁止・1日の上限・全停止ボタン。　〔コードあり: `lib/noah-sns-core.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L353)<br>
● 2026-12-11 02:59　**「ディープウェブとの橋」: 検索に出ない正規の場所への入口を作る**　— 判定せず並べるだけ。言葉はNoahのサーバーを通さず残さない。.onionは巡回しない。spec-260。　〔コードあり: `components/noah-deep-bridge.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1445)<br>
● 2026-12-11　**関係者の判定は認証済みaccountか用途限定の印が一致した時だけ**　— credential\_sha256 は端末の印に使わない。欠けた印は未知。titleOpen等は真、marketOpen・careOpen は偽。　〔コードあり: `lib/noah-market-config.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L334)<br>
● 2026-12-04 21:46　**SpiderはHugging FaceのAgentを使う前に版を固定して検査結果と照合**　— 危険・要注意・未確認・上限超過のどれかで、取り込み・再利用・公開Gradioへの依頼を止める。　〔コードあり: `lib/noah-source-import.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L475)<br>
● 2026-12-04 04:42　**成人向けの分類は語の意味で決める**　— 年齢の意味の「成人」や「18+」(版番号)は根拠にしない。明確な語は成人向けのまま。　〔コードあり: `lib/noah-adult.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L483)<br>
○ 2026-12-04　**個人用Spiderは公開元のリリースと調査報告も読む**　— 各AgentのTorでの提供と地下での利用について、出典と前回から判明したことを通知する。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L507)<br>
● 2026-12-04　**成人向け・無検閲・顔の差し替えは18歳以上だけに出す**　— 「18歳以上です」と答えた人にだけ出す。最初は隠し、設定で切り替える（Q3）。　〔コードあり: `components/noah-adult.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L504)<br>
● 2026-12-02　**個人用Spiderが公開Tor情報源と地下活動を調べ知らせる**　— 新しい AI Agent や裏付けの更新を本人へ。取得経路を記録。12月4日に対象を広げた。　〔コードあり: `toolkits/spider-guard/agent-watch.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L537)<br>
● 2026-12-01　**成人向け一律除外をやめ、定期収集を正本へ切り替え**　— 11月22日の一律除外を更新。成人向けの公開Agentを収集・掲載し検索にも出す。　〔コードあり: `lib/noah-adult.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L552)<br>
○ 2026-11-29　**モデル同梱のマルウェアもSpiderの検知対象にする**　— 危険な直列化形式・遠隔コード読込を読み込み前に止める。GGUFは固定hash・容量・構造を検査。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L1405)<br>
◐ 2026-11-28 17:03　**公式を名乗る別作者のインストーラーを紹介から外す**　— 外すのは名前と説明の決まりだけ。審査者が外す物は本人が決める。　〔設計書だけ: `docs/services/noah-agent-collection.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L597)<br>
● 2026-11-28　**Agent登録時にSpiderの読み取り検査を接続しリファクタへ渡す**　— 変更前後の検知を保存。秘密/個人情報候補はモデルへ渡さない。　〔コードあり: `scripts/build-spider-inspector.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1403)<br>
◐ 2026-11-25　**eSIMと本人確認から本人専用の非公開クラウドを使える設計**　— 隔離・暗号化。具体的な犯罪の兆候は人の確認と法的手続きを経て最小限を公的機関へ。自動通報はしない。task132。　〔設計書だけ: `docs/structure/03-esim.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L652)<br>
◐ 2026-11-25　**データ販売はしない（今は）と、検知を国・警察へ売る案**　— データはキープしたまま売る案もあり、05 の方針と合わせて決める。　〔設計書だけ: `docs/structure/05-business.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1187)<br>
◐ 2026-11-25　**SIMの秘密鍵で守りを固め、犯罪を防ぐ案**　— 国・警察へ形で示す。通信の秘密と個人情報保護法の中で作り、利用者に隠さない。　〔設計書だけ: `docs/services/noah-safety-early-warning.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L664)<br>
● 2026-11-22　**Noah アカウントを取込・掲載・取り下げ担当にし、権限は所有者scopeに固定**　— ログイン名の文字列ではなく安定した所有者scope。接続確認を依頼完了や利用人数に昇格しない。　〔コードあり: `db/schema.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L811)<br>
● 2026-11-21　**取り下げ・報告の窓口は smash@avoado.si**　— NOAH\_REPORT\_CONTACT。/noah/help#bot の節と一覧・詳細からの道。　〔コードあり: `lib/noah-bot-notice.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L872)<br>
● 2026-11-21　**共通アカウントのパスワードは 8 文字以上**　— 15文字から変更。上限128文字、ハッシュ・試行回数制限・所有者照合は維持。　〔コードあり: `components/rockstar-account.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L815)<br>
◐ 2026-11-20　**提案：侵入試験Agentは共有の雲で受けない**　— 規約と商標は専門家の確認が要る。　〔設計書だけ: `docs/noah-design.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L891)<br>
◐ 2026-11-20　**Agent が動く時に画面をジャックしない**　— 他人の Agent は画面と入力装置の無い専用端末でだけ動かす。本人の端末を操作する Agent は受けない。　〔設計書だけ: `docs/services/noah-screenless.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L884)<br>
◌ 2026-10-10　**情報は専用鍵クラウドかローカル、サーバーに置かない**　— パスポートは狙われるので危ない。目の生体認証はミニでできる。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1079)<br>
◌ 2026-10-07　**セキュリティを強みにする：エージェントの情報を抜かれない**　— Private Pixelの延長。設定が面倒なエージェントをヘルスケア用などパッケージ化。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1066)<br>
◌ 2026-10-07　**アボカドLLCを2026-09-27にNY州で設立済み**　— 新聞2紙6週間掲載の手続きは必要。米国の電話番号・メールボックスはまだ。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1062)<br>
◌ 2026-09-22　**ブロックチェーン界隈には入らない・売り抜けしない**　— 詐欺しやすい環境のため。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1049)<br>
◌ 2026-09-14　**ユーザーデータ収集：キーワードだけ抽出**　— 音声・生活音は技術的には可能だが「いらないのでは」。目的と同意の取り方は未整理。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1001)<br>
◌ 2026-08-23　**自前のサイバーセキュリティモデルは保留**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L929)<br>
