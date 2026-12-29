# Noah 実装仕様書（作業単位ごと）

[エヴァを、携帯の中だけで動かす（2026-12-29。設計）](../../codex/tasks/423-eve-phone-model.md)は、iPhone 8 から動く 0.8B の無検閲モデルの形、学習・採点・iPhone のアプリの手順と、先に試した数字を 1 枚にまとめた物。

[Agent のカードと紹介リンク — X に貼ると出るカード・困りごとの 1 行・紹介のお礼・公式アカウント（2026-12-25。設計。案を含む）](agent-card-and-referral-20261225.md)は、Agent ごとのカードの見本（型 4 つ。実物）と寸法、言葉の 3 段、共有のタグ、紹介リンク（選んだ時だけ番号を足す・PR の表示）、お礼の 2 つの層、公式の X アカウントの投稿の型、インスタ用の縦の絵、外の決まりの調べ、本人への問い 11 件。作業票は [400](../../codex/tasks/400-noah-agent-card.md)〜[405](../../codex/tasks/405-noah-author-referral-fee.md)。

[設計して渡す Eve — 端末の中で設計し、担当ごとに渡し、止まらずに進める（2026-12-25。設計。案を含む）](eve-design-and-handoff-20261225.md)は、Eve の設計の仕方と渡し方、承認が出ない渡し方、決まりのファイル（EVE.md）、止まった時の分かれ道、同じ日の委任状・自動の振り分けとの分け方、本人の 17:25 の答えで足した物（送りすぎと遅れの守り・書き直し・調べ物で読む場所・絵の仕事）。作業票 377・386・381・382（実装済み）、378・379・383〜385。

[無検閲のモデルを、携帯だけの人まで — 仕組みの設計（2026-12-25。設計。案を含む）](unfiltered-phone-20261225.md)は、今ある物と足りない物（Mac・携帯・Web）、モデルを動かす場所、今日の候補、新着モデルの見張り、同意・年齢・止める物、作る順。作業票 365〜368。

[稼ぐボタン — 会話なしで始める形と、今の足りない物（2026-12-25。設計。案を含む）](earn-button-20261225.md)は、最初の 1 回の同意だけで始める形、売り場ごとの「ボタンだけで進む所」、登録の自動化、携帯だけの人、Jev とお金の今の状態。作業票 369。

[会社として動く Eve — どの役を、どこに持たせるか（2026-12-25。設計。案を含む）](eve-company-roles-20261225.md)は、会社の 18 の役を、役割表の席・コード・Jev・本人に分ける表と、席ごとのモデルの置き方、広報の役（X の公式の口）、作らない物。作業票 362〜364。

[分身 — 本人の代わりに「進めていい？」に答える Agent（2026-12-24。設計の案）](proxy-agent-design-20261224.md)は、前に決めた事・仮の OK（後で取り消せる）・本人に聞く、の 3 つで答える仕組みと、最新の考えの取り込み。作業票 328〜332。

[止まっている物を全部終わらせる設計書（2026-12-23）](codex-master-design-20261223.md)は、開いている PR の仕分け・録音の内容の行き先・Dove・順番。作業票 340〜356。

[デザインの道具の記録 — どれを、どこに使ったか（2026-12-27）](design-tools-20261227.md)は、本人が渡した 5 つの投稿の道具（公式の規格・impeccable・10 個の道具・Matsynth）それぞれの使った所・使わない決まりと理由・許諾と、直す前と後の数。画面の決まりは[DESIGN.md](../../DESIGN.md)。

フロントの実装では、まず[画面構成の正本](../structure/04-eve-noa-amc-sky.md#frontend-page-composition)で、機能を置く既存ページとその中での開き方を決める。

[エンジンの振り分け（2026-12-19。設計書。未決点あり）](engine-router-design-20261219.md)は、1 つの作りを工程に分け、工程ごとに一番合うエンジン（cloud / 自分の端末 / みんなの計算 / オフライン / Codex / 検索の強い Claude）を当てる設計。既存の「モデルの棚」「eve-swarm」「AMC の指揮」「task 309 の工程別トークン記録」を 1 本に束ねる。中身を断られた工程を無検閲へ自動で回さない線（カタログの既存の決まり）を保つ。訴求は「使い分けてトークンを一番少なくする」。実装は Codex／Opus。

[297 片手間の詳細（2026-12-14）](spec-297-detail-glance.md)は、掲載中の Agent の詳細の一番上の見本 3 つ・「相場とニュース」・売り買いの第 2 段階の門・物差しを、実装でどう決めたかの紙。設計の正本は [2026-12-14 の音声メモの設計書](memo-20261214-design.md) の 3・4 章。

[2026-12-14 の音声メモの設計書 — 片手間の詳細・第 2 段階の門・任せ方・Dove の選び方・速い便・端末だけで作る](memo-20261214-design.md)は、2 人の会話の音声メモに出た案 19 個を落とさずに並べ、前の決定とぶつかる所の決め方、束ごとの設計と合格の条件、本人への問い 12 個をまとめた設計の正本。同じ日の [Dove と登録エージェント](dove-and-registration-20261214.md)（PR #363）と同じ物を 2 つ作らない形にしてある。実装は作業票 [297](../../codex/tasks/297-noah-detail-glance.md)〜[303](../../codex/tasks/303-noah-own-device-ring.md)。新しい切り替えは全部、既定で閉じる。

[自分の端末の輪](own-device-ring.md)は、本人の Mac・スマホ・mii と本人専用クラウドの置き場所、Dove の登録と失効の使い方、同じ口座は1件ずつ動かす条件を定める設計。速い便に出すのは公開の下ごしらえだけ。実装と実機確認は別の作業です。

[2026-12-22 の音声メモの設計書 — 「任せる」・成果の見本・お年寄り向けの試行・eSIM の実験](memo-20261222-design.md)は、2 人の会話で出た案 25 件、束ごとの合格の条件、本人への問い 8 件をまとめた設計の正本。作業票は [323](../../codex/tasks/323-noah-memo-20261222-records.md)〜[327](../../codex/tasks/327-esim-endorse-live.md)。

[Dove と登録エージェント — 仕事を取ってくる Agent と投函口の箱（2026-12-14）](dove-and-registration-20261214.md)は、本人の音声メモ（2026-12-14 03:52）を受けた設計の正本。登録エージェントが本人確認の書類を「投函口の箱」で預かる形、Agent の「手」と門・委任状、仕事を取ってくる Agent（Dove）、売り場への道 3 本、Eve の精度の 4 つの数。作業票 292〜296。

[続けて任せる Agent — 起きて、働いて、眠る Agent の土台（2026-12-13）](standing-agent-20261213.md)は、Anthropic の記事「Building always-on agents」を rock に入れる設計の正本。出来事の箱・予定・記憶・聞いて待つ・知らせの 5 つを、今の決まり（結果が分からない仕事は送り直さない・実行器は依頼ごとに空・通知に中身を入れない）に合わせた形。無料の人は開いている間だけ進み、eSIM の人は閉じても続く。作る人への決まりは[仕様書 290](spec-290-standing-agent.md)。

[Pass・Cabin・Ark・寄港日 — 持ち物・お金・キャラクターの設計（2026-12-13）](pass-cabin-ark-20261213.md)は、本人の答え（18:54）を受けた設計の正本。名前、無料の画面（昭和のパソコン）と eSIM の画面（2027）、ニューロンの有料の仕組みと数え方、寄港日（月に 1 回、乱数で決めた日にだけお金を出し入れ）、決済の実費を持つ人、名義の 16% の内訳、証券に当たらない Cabin と先例、こどもの Ark、たまごとパズル、外の権利元の候補、予測の賞、作る順。作業票 277〜282。

[白虎（Noah）と Eve のキャラクター（2026-12-13）](byakko-and-eve-character-20261213.md)は、今の Agent のキャラクターが何で決まっているかの答え、白虎の変えない 5 つの印と 20 の絵柄、Eve の案（朱色の糸であやとりをして Agent を組む人）。絵を作る作業票は 282。

[なぜ、決めた事を見落としたか（2026-12-13）](why-a-decision-was-missed-20261213.md)は、「月 1 回の出し入れの日」を聞き直した原因 4 つ、決定の記録 789 点の状態の調べ、二度と起こさない形（1 行に 1 つの話題・点・年表・検査）。

[「持っている人だけがつなげる」を負けない形にする案 — つなぐ口・応援・育てる口・方舟・eSIM・キャラクター（2026-12-13。設計案の下書き。決定ではない）](drafts/stake-ark-esim-character-20261213.md)は、2026-12-13 15:26 の音声メモ（2人の会話に見える。話者は未確認）を、Agent の市場・定期便・eSIM・キャラクターの決めと照らして整理した物。1 つの株で「つなげる条件」と「値上がり」を両方やると壊れる 3 か所、持ち物を層に分ける設計、4 種類の負けの止め方、同じコードで使える範囲を変える方法、生活できるまでの数の計算、キャラクターのお金と台帳、本人への質問16件と専門家への質問6件をまとめる。コードは変えていない。

[mii で犯人の位置を見つける仕組み（検討中）・製品の裏を見せる管理者画面・遊びながら論文からデータを集める・分野ごとの予算（2026-12-13。設計案の下書き。決定ではない）](drafts/mii-police-location-and-visual-collection-20261213.md)は、2026-12-13 00:44 の音声メモ（2人の会話）を、11-25 の安全の決まり・危険の早期発見・01 mii と照らして整理した物。「位置」の3つの意味、管理者画面の2つの形、本人への質問13件と弁護士への質問3件をまとめる。コードは変えていない。

[集めたデータの公開・全部が中心につながる形・Agent は 2 つずつ合わさる（2026-12-11。設計案の下書き。決定ではない）](drafts/agent-network-data-and-pairing-20261211.md)は、2026-12-11 13:35・13:37 の音声メモ（2人の会話）を、学習の入口・外への言い方・遺伝子の記録と照らして整理した物。データを無料で公開する3つの形、上下を作らずにつながる形、一度に多く合わせるか2つずつ順に合わせるか、2つの属性、単位ごとの質と潜んでいる単位、本人への質問15件と弁護士への質問2件をまとめる。コードは変えていない。

[好きなキャラクターを自分の Agent にする（2026-12-11。設計案の下書き。決定ではない）](drafts/favorite-character-agent-20261211.md)は、2026-12-11 の音声メモ（2人の会話）のうち、好きなキャラクターを相棒にする考えを、今の相棒・種族・料金の決めと照らして整理した物。売り方の3つの形（月額・有料のガチャ・本人の分からの差し引き）、1体に全部の機能を入れるか機能ごとに1体か、いらないキャラクターを捨てる事、他社のキャラクターの許諾と権利の関係図、本人への質問17件と弁護士への質問3件をまとめる。コードは変えていない。

[履歴の台帳（2026-12-11）](../history/README.md)は、この 24 時間に一回実装した物・やめた案・考えた道筋を、流れごとにまとめた所。下の文書のうち、実装が枝にしか無い物（未マージ）は、ここに枝の名前と先頭の commit がある。

[探して無い時に、その場で作る](../services/noah-make-on-miss.md)の実装は [task 273](../../codex/tasks/273-noah-make-on-miss.md)・[PR #306](https://github.com/iceiceice999/rock/pull/306)。検索の0件・近い結果だけを入口にし、部品・Jevの型例題合格・本人scope・実行枠・支払枠の5つの証拠が全て揃った候補だけを純粋判定で ready/connect とする。現在のmainには有効な候補も既存の create/run 接続アダプターも無いため、画面は候補数を出さず通常は wait、公式の口が無い操作は unavailable。検索語をURL・接続一覧・通信へ載せず、本人のクリック前は保存・掲載・外部送信・LLM呼出しをしない。対象試験19件、PRの正規CIと独立レビュー待ち（main未反映）。

[Noah 改善案（2026-12-11）](improvement-proposal-20261211.md)と、段ごとの [仕様書 250（見た瞬間を直す）](spec-250-first-look.md)・[仕様書 251（最初の成果まで）](spec-251-first-result.md)・[仕様書 252（探す・見つけてもらう）](spec-252-find-and-be-found.md)・[引き継ぎ書](handoff-20261211-noah-improvement.md)。**実装は 5 本の枝にあり、main には未反映**（[履歴](../history/20261211-noah-improvement.md)）。

[奥の入口の決まりの正本（spec-260）](spec-260-deep-bridge.md)・[会話の仕組みの分析](deep-bridge-mechanisms-20261211.md)・[引き継ぎ書](deep-bridge-handover-20261211.md)。**実装は PR #258 にあり、main には未反映**（[履歴](../history/20261211-deep-bridge.md)）。

[モデルの棚をつなぐ設計書（2026-12-11）](model-shelf-wiring-20261211.md)は、モデルの棚の式を Eve の実際の流れにつなぐ段の設計。実装は task 249（PR #286）。設定は全部が既定で閉。[引き継ぎ書 — モデルの棚を Eve につなぐ作業](handover-model-shelf-wiring-20261211.md)は、この作業の経過・決めた事・残りの手順・本人に聞く事（下の別の引き継ぎ書と名前がぶつかったので名前を変えた。[履歴](../history/20261211-model-shelf.md) の 3.5）。

[引き継ぎ書: SNS の拡張とリンクのページ（2026-12-11）](sns-and-link-page-handover-20261211.md)・[作業票 231 の作業記録](sns-work-report-231-20261211.md)・[作業票 233 の作業記録](link-page-work-report-233-20261211.md)。**実装は 2 本の枝にあり、main には未反映**（[履歴](../history/20261211-sns-link-page.md)）。

[SNS 接続の手順（作業票 235）](sns-setup.md) は Slack・LINE・メールの公式口、本人が行う接続準備、合成試験の範囲をまとめる。鍵・外部送信・本番 D1・DNS はこの記録の対象外。

[引き継ぎ書: main に無かった設計を足す（2026-12-11）](handover-design-gaps-20261211.md)と、[負の周期表と、過去で試す（spec-177）](spec-177-pain-table-and-replay.md)。負の周期表のコードは PR #250 にあり、main には未反映（[履歴](../history/20261211-design-gaps-and-pain-table.md)）。

[引き継ぎ書: Eve のモデルの棚・学習の入口・予測リーグ・計算の調達（2026-12-11）](handover-model-shelf-20261211.md)は、この話を初めて読む担当のための入口。ノエルが決めた事、終わった事、今の状態、残りの作業の番号付きの手順、先に決めてある判断、やってはいけない事、ノエルへの質問をまとめる。

[起業向けの支援枠の申込の下書き（2026-12-11）](startup-credits-applications-20261211.md)は、Cloudflare・AWS・Azure の起業向けのクレジットへ、avocado LLC として 1 回ずつ申し込むための文（英語）と、送る前に足りない会社の事実 8 つ、送った記録の表。まだ送っていない。

[モデルの棚の設計書（2026-12-11）](model-shelf-design-20261211.md)は、Eve が工程ごとに LLM を選ぶ場所の設計。工程 1 件の値段の式と切り替えの順、掲載枠（月 30万・50万・100万円。例題に通り、品質と費用が同じ幅の候補の中で、自動の選択でも優先する。選んだ理由に「広告枠」と出す）、学習の入口（判定の関数 `decideLearning`・表の案・試験 18 件）、最初の専門家 3 つ（抽出・分類・形を整える）と RTX PRO 6000 での学習の実測（差分 1 つ約 1 分・約 1.5 クレジット）、お金を賭けない予想の市場、計算を正規に調達する順、今ある LLM の状態をまとめる。設定は全部が既定で閉。コードは変えていない。

[Eve のモデルの棚・学習データ・会社の役割（2026-12-11。設計案の下書き。決定ではない）](drafts/eve-model-shelf-and-company-role-20261211.md)は、2026-12-11 の音声メモ（2人の会話）を6つの話に整理し、仕組みの案にした物。Eve が工程ごとに LLM を選ぶ場所を稼ぐ場所にする案（工程1件の値段、「広告」の札つきの掲載枠、棚の台帳）、学習に入れる記録の4つの条件、Higgsfield の GPU のクレジット、無料枠をアカウントを増やして回さない理由、独占できる部分の候補（試験の成績の台帳と名義の台帳）、本人への質問19件と弁護士への質問5件をまとめる。コードは変えていない。

[公開ストアの共通殻とURL（2026-12-05）](store-public-shell-20261205.md)は、Home／Community／Blog／Contests／4ガイドの正規URL、404／410、共通ヘッダー、既存の言語・テーマ・本人メニューと操作一周の検査を定める。

**2026-12-04 から、ホームの入口は「願い」。** [願いの入口の設計書](wish-design-20261204.md)に、結局何を作るか・逆説の構造・3 つの輪・本番で足りなかった物・他社の仕組み・本人が決める事をまとめた。動きと合格条件は[サービス文書](../services/noah-wish.md)。

[ココナラ型の継続収益とeSIM専用クラウドの実装設計](esim-recurring-work-implementation.md)は、無料試行の本人案件・運営案件から月締め、実回線の導入までを扱う。

[端末で動く LLM を測った結果](compute-pool-llm-lot-results.md)は、作業票 182 の一致・検算・速さの表。2026-12-25 の時点では全部「測っていない」。測る道具は [toolkits/noah-llm-lot-bench](../../toolkits/noah-llm-lot-bench/README.md)。

[みんなの計算の設計書](compute-pool-design.md)は、計算枠・おすそわけ・みんなのタンク・2台一致の検収と、eSIMの追加から余りを送るまでの動線をまとめる。調べた事と選ばなかった案は[調査と作り直しの報告](compute-pool-research-20261204.md)。

[端末を空かせない設計書（2026-12-05）](compute-pool-always-on-20261205.md)は、みんなの計算の第2段。会社の仕事を参加端末へ流す道、どの端末も裏で動かす方法（iPhone以外は蓋を閉じても動かす）、計算共有のスイッチと同意、利用状況の「みんなの計算」の枠、端末の中のモデル、足りない物、Opus への作業の順をまとめる。

[iPhone の参加アプリの設計書（2026-12-05）](compute-pool-iphone-app-20261205.md)は、iPhone でみんなの計算に参加するアプリの形。コントロールセンターのスイッチ、3分さわらなければ電池でも共有、充電中のおさそいの通知、ロックした後の時間の測定。iPhone でできない事（アプリが自分で前に出る事）も書いてある。

[Codex への指示書（2026-12-05）](compute-pool-codex-playbook-20261205.md)は、みんなの計算の残りの作業を Codex が進めるための文書。本人が決めた事の表、必ず守る決まり、迷った時の決め方、止まる条件、作業の順番、報告の型、足りない物の一覧。

[計算共有の規約（下書き）](terms-compute-sharing.md)は、参加直前の案内から開く `/noah/terms/compute-sharing` の文の正本。弁護士の確認の前。
[みんなの計算の続きの設計書（2026-12-06）](compute-pool-next-20261206.md)は、Codex が次に進める作業の正本。共有を端末のトークンだけで続ける設計、パソコンの登録の方法、本番の台帳の読み方、Codex が自分で検証する型、作業の順番。

[作業票190の設計確認](compute-pool-190-revocation-handoff-20261206.md)は、Android の遠隔停止後の再登録の再現と、同意を確認し直す選択肢をまとめる。

[みんなの計算の検証の記録（2026-12-05 夜）](compute-pool-verification-20261205.md)は、Codex が作った task 186・187 と Android のアプリを Fable が検証した記録。確かめた事、見つけて直した事、本番の開始が止まっている理由、残り。

[本番開始前に確かめること](compute-pool-go-live-handoff-20261205.md)は、作業票 185 の本番台帳の読み方、再開条件、受付の止め方をまとめる。

[みんなの計算の運営手順書](compute-pool-runbook.md)は、審査者専用の読み取り口、毎日の数字、台帳の監査、受付と旧版アプリの止め方をまとめる。

[計算共有の規約（下書き）](terms-compute-sharing.md)は、登録の時の規約に含める文の正本。弁護士の確認の前。

[アキラ決済の設計書（2026-12-05）](akira-payment-design.md)は、Noah のお金の入口・帳簿・出口の設計。円で買うコインを作らない理由、今ある 8 本のお金の道、場面ごとのお金の流れ（買い切り・後払い・相殺・払い出し・返金・不審請求・名義の売り買い）、帳簿の口と動き、整数の式、規則 R1〜R34、決済会社とのつなぎ、設定と数字、Jev の合格条件 J1〜J18、本人が決めた事とまだ待っている事をまとめる。2026-12-06 に、本人の決定を入れて直した。表の下書きは[contracts/noah-akira-v1.sql](../contracts/noah-akira-v1.sql)（移行には入れていない）、計算の見本は[contracts/noah-akira-v1.vectors.json](../contracts/noah-akira-v1.vectors.json)、1 枚の仕様は[services/noah-akira-payment.md](../services/noah-akira-payment.md)。元になった下書きは[お金の 3 つの働きを、3 つの入れ物に分ける](drafts/money-three-vessels-20261205.md)（決定ではない）。本物のお金は動かない。

[アキラ決済: Stripe のテスト環境で確かめる紙（2026-12-11）](akira-stripe-test-sheet.md)は、後払いの集金を、テスト環境で一周する手順（task 213）。鍵の値は書かない。

[Codex への指示書 — アキラ決済（2026-12-05）](akira-payment-codex-playbook-20261205.md)は、アキラ決済を Codex が作るための文書。本人が決めた事の表、必ず守る決まり G1〜G17、迷った時の決め方、止まる条件、作業の順番（task 210〜220）、1 枚の作業票の進め方、報告の型、自分を点検する問い、人の手が要る事をまとめる。

[作業票 210｜アキラ決済の帳簿の中核](../../codex/tasks/210-akira-ledger-core.md)の実装は[帳簿の計算](../../lib/noah-akira.ts)と[設定の読み取り](../../lib/noah-akira-config.ts)。[試験](../../tests/noah-akira.test.mjs)で決めた値25項目、計算の見本28件、固定シードの2,000通りを確認する。

[Agent の市場の設計書（2026-12-11）](agent-market.md)は、評価額の第 2 版（元の数は名義に入る額・長く続いた記録ほど年数が伸びる・値を作る事への守り）、名義の売り買い（手数料 16%・売り手が払う・手数料が先）、売れる条件、買った人が選ぶ手入れの仕方、売り場、お金を賭けない予測リーグを 1 つにまとめる。本人に決めてほしい事 20 個は 12 章。売り買いは閉じたまま。

[名義と一緒に運用の権限を渡す: 今の仕組みを読んだ結果（2026-12-11）](title-control-design.md)は、task 223 の段 1 の答え。Agent の持ち主が 4 種類の名前ごとに別々に記録されている事、書き換えた時に壊れる物、手入れの選び方の置き場所の案を、読んだ file と行つきで書いた。コードは変えていない。本人の確認待ち。

[アキラ決済: 本人の決定と、Codex がする事（2026-12-06）](akira-payment-decisions-20261206.md)は、設計書の 14 の問いへの本人の答え（2026-12-06 00:12）を、Codex が作れる形に直した文書。決まった 11 の事（買い切り・払い出しの実費と最低額・相殺・月の上限・期限とやり直し・名義・払い出しの道・定期便の取り込み・仲介の手数料・銀行振込・国内だけ）ごとに、設定の名前と値、作る所、画面に出す文、試験で見る事を書く。まだ待っている 3 つ（率を切り替える時・eSIM の月額を載せる月・下書きの記録）と、確定している決まり（product-baseline）との照らし合わせも入れた。決めた値の正本は[contracts/noah-akira-v1.rules.json](../contracts/noah-akira-v1.rules.json)。


[Noah参加型計算の事業設計書](shared-compute-business.md)には、月額で仕事を依頼する顧客、端末を提供する人への還元、運営の採算と有料化条件をまとめた。 [フロントエンド仕様](business-frontend-spec.md)・[バックエンド仕様](business-backend-spec.md)・[データの関係を示すER図](business-er.md)。

11月28日版のPDFは[事業設計書](../assets/avokado-business-plan-20261128.pdf)・[フロントエンド仕様書](../assets/noah-business-frontend-spec-20261128.pdf)・[バックエンド仕様書](../assets/noah-business-backend-spec-20261128.pdf)・[ER図](../assets/noah-business-er-20261128.pdf)。eSIMの支払方法と定期便の比較は事業設計書20〜21ページ、対応するデータの関係はER図6〜7ページに掲載した。

[成果の採否と次の検収](shared-compute-business.md#依頼者の採否を次の検収に使う)は[比較試験の集計方法](business-backend-spec.md#見本帳の比較試験)と[見本帳のER図](business-er.md#依頼者の見本帳と次の検収)からも確認できる。

[個人Agentの利益と300人の定期便・最低給付の一枚図](../assets/noah-personal-agent-pool-300.pdf)では、本人に残る90％、当月の等分、3か月分の準備金を確認できる。[対象案件・原資・開始条件](shared-compute-business.md#個人agentの利益を共同還元する案)

[eSIM月800円と生活必需品の定期便を比べる一枚図](../assets/noah-esim-agent-income-300.pdf)と[Agentの平均利益から必要な仕事量を逆算する設計](shared-compute-business.md#agentの平均利益から受注目標を決める)を収録。

[プラグインを追加してから解除するまでの一枚図](../assets/noah-agent-plugin-routes.pdf)で、4つの実行先の送信内容・成果と停止範囲を比較できる。[図の説明と具体例](shared-compute-business.md#プラグインを追加してから解除するまで)

[Mac 側へ渡す紙: Agent の市場とアキラ決済を本番で使えるようにする（2026-12-11）](agent-market-go-live-20261211.md)は、当てる migration（`0072_noah_akira_market.sql`）と順番、入れる環境の値の名前、公開の一覧に足す行、公開した後の確かめ方、確かめていない事を、1 人で進められる形にした 1 枚。

[引き継ぎ書: Agent の市場とアキラ決済の土台（2026-12-11。Fable → Opus）](agent-market-handover-20261211.md)は、名義の売り買い・売り場・予測リーグを最後まで作るための 1 枚。本人が言った事と決めた事、今の状態、先に決めた判断 10 個、残りの手順 0〜9、やってはいけない事、本人に聞く事。

[引き継ぎの報告書（2026-12-04）](handover-20261204.md)には、小さな道具・お金の受け取り方の印・独自 LLM・法律の調べで分かった事、確かめた数、落ちている検査と直し方、残りの仕事をまとめた。続きをする人は、最初にこれを読む。

[Agent の遺伝子の記録・合成獣の姿・成長と評価（2026-12-05）](agent-genome.md)には、合体を重ねて進化するキャラクターの仕組みをまとめた。何も消えない記録、十二支の 12 の科と 107 種、12 の部位を血の割合で配る姿、確かめた実績だけで付く飾り、珍しさ、試算の評価額、参考にしたゲーム・学問・市場、本人が決める事 16 個。式と検査はあり、画面にはまだつないでいない。絵は、式が描く図形の絵と、絵のセット（十二支の 12 枚のイラスト。2026-12-06 の本人の指示）の 2 種類。合体した姿の絵は、画像モデルへの注文書を式が作る（描くのは、本人が道具と枚数を決めてから）。試作の合体ラボは [`design/noah-creatures/`](../../design/noah-creatures/README.md)（`npm run noah:lab -- --open`）。下の「種族と、家系図の顔」の 8 章に代わる。

[Agent の種族と、家系図の顔（2026-12-05）](agent-species.md)には、分野ごとの 11 の種族、組み合わせた時の合わさり方（体は 1 番目の親、頭は最後の親）、何代目、更新と GitHub の履歴の対応、珍しさの出し方、やっていない事をまとめた。

[任された判断の記録（2026-12-04）](decisions-delegated-20261204.md)には、小さな道具・家系図・支援・プロフィールカード・会社で受けてから配る形・小さい無検閲 LLM の問い 75 個をどう決めたか、作った物、task にした物、待つ物をまとめた。

[弁護士と税理士への質問（2026-12-04）](legal-questions.md)には、定期便・会社で受けてから配る形・エージェントエンジニアへの支援・金融の紹介と転売・小さな道具の月額販売について、本人が専門家に聞く 14 の質問を、分かっている事実と出どころつきでまとめた。2026-12-05 に、7 章（計算枠を作者へ移す事・名義の売り買い・受け取り残高・相殺・後払い・税・最後の画面・支払いの期日・受ける名義・海外）の 14 の質問（Q33〜Q46）を足した。法律の答えではない。

[Agentのモデル選択とジャンル別データ設計](agent-models-and-data.md)では、現在の実行モデルと、7種類の仕事で材料をどんな成果に変えるかを確認できる。

機器を直す Agent（task 141）は、[設計と受入](../services/noah-device-repair.md)、12 の種類の[公開の道具の台帳](device-repair-tools.md)、[DJI Mini 4 Pro の下調べ](device-repair-dji-mini-4-pro.md)、[受入の記録](device-repair-records/)。

2026-11-20。[Noah の設計書（全体）](../noah-design.md) と [詳細設計書](../noah-detailed-design.md) の下の層。**作業単位 1 つ（＝ `codex/tasks/` の 1 枚＝ 1 PR）につき 1 本**で、その単位を実装するのに要る事を全部書く: 今あるコードのどこをどう変えるか、入出力の形、規則の全表、画面と文言、処理の順、試験、完了の定義。

まず[Eve・Noah 図解設計書](illustrated-specifications.md)で、製品の全体設計、機能仕様と事業スキームを8枚の図でたどれる。[PDF版](../assets/noah-illustrated-specifications.pdf)

機能ごとの実装根拠を読む場合は、[利用者の画面・eSIM・クラウド](first-use-architecture.md)と、[EveからNoahへの接続・現金の報酬・物の定期便](eve-distribution-and-rewards.md)を参照する。

読む順は、task 1 枚 → その仕様書 1 本 → 仕様書が指す型契約（[docs/contracts/](../contracts/)）と試験（[docs/design-validation/noah/](../design-validation/noah/README.md)）。それ以外は読まなくてよい。

**ローンチまでに作る範囲は、[ローンチの最小限（MVP）](mvp-launch.md) が決める。** 各仕様書の最後の「ローンチの範囲」の章が、その仕様書のうち、出すまでに作る所と、その完了の定義。出すまでは、その章だけを作る（表の「ローンチ」の列が、作る順）。

| 順 | ローンチ | task | 仕様書 | 型契約・参照実装 | 動く試験 |
| --- | --- | --- | --- | --- | --- |
| 0 | L1（10 章） | 84 | [画面を取らない決まりと検査](spec-84-screenless.md) | `noah-screenless-v1.ts` | `noah-screenless.test.mjs` |
| 1 | L3（11 章） | 85 | [取り込みと名寄せ](spec-85-intake.md) | `noah-intake-v1.ts`、`noah-flags-v1.ts`、`noah-v1.sql`、`noah-regroup-v1.sql`、`noah-listing-v1.sql` | `noah-intake.test.mjs`、`noah-flags.test.mjs`、`validate-noah-v1.py` |
| 1 | L2・L5（9 章） | 96 | [接続要件と接続計画](spec-96-connect-plan.md) | `noah-connect-v1.ts` | `noah-connect.test.mjs` |
| 1 | L4（10 章） | 86 | [リモートの口と、握手までの接続試験](spec-86-remote-mouth.md) | `noah-mouth-v1.ts`、`noah-form-v1.ts` | `noah-mouth.test.mjs` |
| 1 | L6（11 章） | 87 | [道具を持つ担当（入力欄で頼む・1 文で頼む）](spec-87-tool-agent.md) | `noah-form-v1.ts`、`noah-tool-agent-v1.ts`、`noah-listing-v1.sql`（上限の数え方・接続先の枠） | `noah-form.test.mjs`、`noah-tool-agent.test.mjs`、`validate-noah-v1.py` |
| 1 | L5（11 章） | 74 | [1 回でつなぐ](spec-74-one-click-connect.md) | `noah-connect-v1.ts`、`noah-v1.sql`、`noah-form-v1.ts`（つなぐ前の上限）、`noah-listing-v1.sql`（上限の数え方・接続先の枠） | `noah-connect.test.mjs`、`noah-form.test.mjs`、`validate-noah-v1.py` |
| 1 | L7（9 章） | 88 | [大量の接続試験と見回り](spec-88-mass-probe.md) | `noah-intake-v1.ts`、`noah-listing-v1.sql` | `noah-intake.test.mjs`、`validate-noah-v1.py` |
| 1 | —（出した後） | 89 | [ターミナルの口](spec-89-terminal-mouth.md) | `noah-mouth-v1.ts`、`noah-intake-v1.ts` | `noah-mouth.test.mjs` |
| 2 | L8（全部） | 97 | [出すための運用](spec-97-launch-ops.md) | `noah-flags-v1.ts`、`noah-intake-v1.ts` | `noah-flags.test.mjs`、`noah-intake.test.mjs` |
| 2 | L9（全部） | 90 | [手元だけの一周](spec-90-phone-only-loop.md) | （参照実装の全部をつなぐ） | `noah-loop.test.mjs`（通信しない一周。`tests/` には、本物の入口を通す版を足す） |
| 1 | L5・L8 に足す（13 章） | 110 | [棚とパッケージ](spec-110-shelf.md)（111・112・113 も、この仕様書の章を使う） | `noah-shelf-v1.ts`、`noah-shelf-v1.sql`、`noah-shelf-queries-v1.sql` | `noah-shelf.test.mjs`、`validate-noah-shelf-v1.py` |
| 2 | ローンチの後 | 122 | [稼ぎ方の設計図と、会社で回す自動の流れ](spec-122-business-blueprints.md)・[1 年目の月の利益の見積もり](business-blueprints-average.md) | `lib/noah-business.ts`、`data/noah-business-capabilities.json` | `noah-business.test.mjs` |
| 2 | ローンチの後（切り替えは閉） | 124 | [定期便の台帳（入金・締め・払い出し）](spec-124-teikibin-ledger.md) | `lib/noah-teikibin.ts`、`lib/noah-teikibin-store.ts`、`drizzle/0055_noah_teikibin.sql` | `noah-teikibin.test.mjs` |
| 2 | 出した直後 | 114 | [300 人に出す](trial-300.md)・[300 人の試行の利益の試算](trial-300-profit.md)（Sheets の写し） | `noah-shelf-v1.ts`（`NOAH_TRIAL` ほか）、`noah-shelf-v1.sql`（`noah_trial_*`） | 同上 |
| 3 | 出した後の確かめ | 129 | [使い勝手と抜け道の確かめ（2026-11-22）](ux-audit-2026-11-22.md)（全体の流れの図・機能ごとの表・抜け道） | `lib/noah-search-terms.ts`、`scripts/noah-public-walk.mjs`、`scripts/noah-public-probe.mjs` | `noah-search-terms.test.mjs`、`noah-library-public-sections.test.mjs`、`noah-usage-operator-tab.test.mjs`、`noah-revenue-catalog-cache.test.mjs` |
| 3 | 出した後の使い勝手 | — | [戻る操作と、Webアプリとしての使い勝手](spec-128-back-and-feel.md)（有名なWebアプリ7つとAppleの指針から決めた優先順。Eveの会話のURL・iPhoneのホーム画面版の戻るスワイプ） | `lib/noah-back-navigation.ts` | `noah-back-navigation.test.mjs` |
| 3 | 出した後の使い勝手 | — | [残りの枠の円と、利用状況の画面](spec-129-usage-ring.md)（Claude・Codex・Higgsfieldの使用状況画面を参考に、右上の円から利用状況の管理画面の「残りの枠」へ。数は止める所と同じ式） | `lib/noah-allowance.ts`、`components/noah-allowance-view.ts` | `noah-allowance.test.mjs`、`noah-usage-ring-ui.test.mjs` |

段 2 以降の残り（83・92・94 など）の仕様書は、ローンチの後に同じ形で足す。それまでは詳細設計書の章が入口。

## 別の機械で始める時

設計・参照実装・試験・task は、全部 main に入っている。手元にしか無い物は無い。

1. `git clone https://github.com/k999ln/rock`（もう clone があれば `git pull origin main`）。続けて `npm ci`。Node.js 22.13 以上、Python 3.9 以上。
2. 検証キットが通る事を確かめる: `node --experimental-strip-types --test "docs/design-validation/noah/*.test.mjs"` と `python3 docs/design-validation/noah/validate-noah-v1.py`。2026-11-20 に、main を別の場所へ取り出して確かめた結果は、試験 61/61・DDL 10/10。
   2026-11-21 に棚の分を足した後は、試験 78/78・DDL 10/10 と、`python3 docs/design-validation/noah/validate-noah-shelf-v1.py` が 6/6。
3. 読む順: [00 全体像](../structure/00-overview.md) の 0 章（何のために作るか・一番重く見る 3 つ）→ [ローンチの最小限](mvp-launch.md) の 1〜3 章と 6 章（作る順）→ その PR の task（`codex/tasks/`）→ 下の表の仕様書の「ローンチの範囲」の章。
4. 最初の PR は L1（task 84）と L2（task 96 の純関数）。どちらも、先に要る物が無く、並べて進められる。その後は L3（85）→ L4（86）→ L5（74。96 の計画の API とカードを含む）→ L6（87）→ L7（88）。L8（97）は L3 の後ならいつでも。L9（90）が受入。
5. 本番への migration・配備・切り替え・契約は、どの PR も行わない（本人の許可の後。[ローンチの最小限](mvp-launch.md) の 7 章と 9 章）。

## 参照実装の使い方（実装する Agent へ）

1. `docs/contracts/noah-*-v1.ts` は、通信も保存もしない関数の集まり。**`lib/` の同じ名前のファイルへ、関数ごと移す。** 移す先は各仕様書の「変える所」の表。書き直さない。
2. `docs/design-validation/noah/*.test.mjs` を `tests/` へ移し、import の先を `lib/` に変えて、同じ結果になることを確かめる。fixture は `tests/fixtures/noah/` へ移す。
3. 移した後、`docs/contracts/` の方は消さずに残し、先頭に「正本は lib/ へ移した」と 1 行足す（設計の記録）。両方を直す状態を作らない。
4. DDL は `docs/contracts/noah-v1.sql` から、その task が使う表だけを `drizzle/` の新しい番号と `db/schema.ts` へ移す。`drizzle/meta/_journal.json` の `when` は、今の最大より大きい値にする（[drizzle/README.md](../../drizzle/README.md)）。本番への適用は本人の許可の後。
5. 通信・保存・画面は、仕様書の「処理の順」と「画面と文言」のとおりに、今ある型（下の表）に合わせて書く。

## 今あるコードの型（全部の仕様書に共通）

| 事 | 今の書き方 | 例 |
| --- | --- | --- |
| API の入口 | `app/api/noah/<名前>/route.ts` は 2〜3 行。`export const GET=(r:Request)=>createNoah<名前>Api(noahReleaseDependencies())(r); export const POST=GET;` | `app/api/noah/launch/route.ts` |
| 依存の受け渡し | `noahReleaseDependencies()`（`lib/noah-release-server.ts`）が `{ db, authenticate, bucket, mode, reviewers, serviceOfferProfiles }` を返す。`cloudflare:workers` の `env` を読むのは `*-server.ts` だけ | `lib/noah-release-server.ts` |
| 処理の本体 | `lib/noah-<名前>.ts` に `createNoah<名前>Service(deps)` と `createNoah<名前>Api(deps)`。`now` を差し替えられる | `lib/noah-launch.ts` |
| 書き込みの検査 | `request.headers.get('origin') !== new URL(request.url).origin` → 403「同じNoahから操作してください。」。`x-rock-owner-scope` が `await ownerScopeFor(owner)` と違う → 409「アカウントが変わりました。」 | `lib/noah-launch.ts` の `createNoahLaunchApi` |
| 本文の読み方 | `JSON.parse(new TextDecoder().decode(await boundedNoahBody(request, <上限>)))`。content-type が `application/json` でなければ 415 | 同上 |
| エラー | `throw new NoahAgentError('<日本語の文>', <status>)`。未サインインは `authenticate` が `Error('UNAUTHORIZED')` を投げ、401「サインインしてください。」。その他は 503「Noahの処理を確認できません。」 | 同上 |
| 応答 | `Response.json(v, { status, headers: { 'Cache-Control': 'no-store, private', 'X-Content-Type-Options': 'nosniff' } })` | 同上 |
| 同じ操作の再送 | 本文の hash（`noahDigest(JSON.stringify(input))`）を行に持ち、同じ `id` で hash が違えば 409「同じ操作IDの内容は変更できません。」。同じなら今の行を返す | `enqueue` |
| 数の上限 | `INSERT OR IGNORE … SELECT … WHERE (SELECT COUNT(*) …) < 8 RETURNING *`。行が返らなければ 409 | `enqueue` |
| 端末が応答しているか | `!revoked_at && last_seen_at > now - 30_000`（`LEASE`） | `presentDevice` |
| 画面の読み直し | 3 秒ごと。`document.hidden` の間は読まない。`visibilitychange` で 1 回読む。操作の後は GET で読み直す | `components/noah-launch.tsx` |
| 未サインインからの続き | 続きに要る物を `sessionStorage` に置き、`/account?returnTo=<元のパス>` へ移る | `components/rockstar-entitlement-claim.tsx` |
| 本人ごとの暗号化 | 32 byte の鍵（環境変数）から HKDF で本人ごとの鍵を作り、AES-GCM で包む | `lib/sky-x-account.ts` の `xAccountCipher` |
| 別の Worker で続ける仕事 | 専用の Worker と Durable Object の alarm。5 分ごとの cron が、落ちた alarm を戻す | `services/noah-test-runtime/` |
| 試験 | `tests/<名前>.test.mjs`（`node:test`）。`node --experimental-strip-types --test tests/<名前>.test.mjs` | `tests/noah-*.test.mjs` |

## 言葉（画面に出す物）

接続／頼む／止める／切る／受け取る／直してもらう／あなたの番。置き場所は「相手のサーバー」「あなたの端末」「スマホの中」「雲の端末」。技術の言葉（MCP、OAuth、token、runner、lease、container、hash）は画面に出さない。失敗の文は「何が起きたか。次に何をすればいいか。」の 2 文。

- [127: 786系列の接続と稼働表示](spec-127-live-agent-families.md)・[初回本番受入](acceptance-127-live-agent-families.md)
- [146: 全エージェントの検査の結果（2026-12-04）](acceptance-146-agents-20261204.md)。道具の一覧 403 件を動かした結果、Hugging Face の 155 件の今の状態、「利用可能」の表示を保つ仕組み、残っている事
- [154: 外で広く使われているエージェント 100 個の調べ（2026-12-04）](agent-usability-study-20261204.md)。困りごとを書いた物は 4 個、Noah の棚の部品で作り直せた物は 10 個中 0 個。公式の直し案 1 つ
- [次世代設計の研究と発明案（見本帳と切替検収）](next-design-research-20261128.md)（2026-11-28。研究の報告で、中身は提案。実装仕様書ではない）
- [Noahの監査と引き継ぎ](audit-20261204.md)（2026-12-04。本番を見た監査の全文、直した物、残り、確かめ方。PR #175）
- [公開の判定の記録](launch-record.md)（2026-12-04。G1〜G7・版・配備の ID・migration・切り替えを 1 枚に。G4 の数え方、G2 の集計、G6 の境目、migration が途中で失敗した時の戻し方。`npm run noah:launch:record`）

[会話の仕組みの分析と、そこから作った物（2026-12-11）](deep-bridge-mechanisms-20261211.md)は、12-08〜12-10 の会話（Telegram と X・ディープウェブ・Tor・Noah の橋）と音声メモを、話題ごとの仕組み・確からしさ・Claude の読みの癖・Noah で使う所に分けた文書。[spec-260 奥の入口の決まり](spec-260-deep-bridge.md)は、場所の一覧 16・探す言葉の取り出し方・接続口 5 つの式・たずね方・引用の文・拡張とのつなぎ・画面の文の正本。短い設計は[サービスの書式](../services/noah-deep-bridge.md)。

[引き継ぎ書: 「奥の入口」の仕上げと、「今日の分」の実装（2026-12-11）](deep-bridge-handover-20261211.md) — この作業の目的・やった事・今の状態・残りの手順・先に決めた判断・ノエルに聞く事。続きを担当する人は、ここから読む。

- [Noah のキャラクター（たまごと毎日のパズル）](../services/noah-characters.md) — 作業票 281（2026-12-13）。白虎 20 体、たまご（割合と天井 30）、毎日のパズル（22 日以内）、表 6 つ。設定 `NOAH_CHARACTERS` は閉じたまま。
- [Noah の応援（額は自由・作った人へ・寄港日にまとめて請求）](../services/noah-support.md) — 作業票 284（2026-12-13）。会社の取り分 0、お礼はニューロン、表 1 つ。設定 `NOAH_SUPPORT` は閉じたまま。
- [Noah の Cabin（数に限りのある席）](../services/noah-cabin.md) — 作業票 285（2026-12-13）。ニューロンだけで売り買いする席、取り分 85 / 10 / 5、1 人 1 つ、表 4 つ。設定 `NOAH_CABINS` は閉じたまま。
- [Noah の任せ方（種類ごとに、たずねる・知らせる・任せる）](../services/noah-trust.md) — 作業票 298（2026-12-14）。8 つの種類・床・上限額・許可 1 つは 1 回だけ、表 2 つ。設定 `NOAH_TRUST` は閉じたまま。
