# つなげる・動かす・クラウドの年表

<!-- 手で直さない。`npm run timeline:sync` が data/spec-timeline.json から書き直します。 -->

[年表の入口](README.md)　点 104

## 2026-12

● 2026-12-27　**続けて任せる・手・Dove を、運営の人だけに開けられる形にする**　— 人を限れる設定は NOAH\_STANDING の 1 つ。手と Dove は、その範囲の中だけで開く（形は Claude の設計）。設定は閉じたまま。本番には未公開。　〔コードあり（設定で閉じている）: `lib/noah-setting-scope.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L20)　（主な分野: 稼ぐ仕組み）<br>
│<br>
● 2026-12-27　**継続運転を始める時の満員と、開始結果が分からない時を区別する**　— 定員での未受付が確定したら開始時刻を推測しない。日次の枠とは別。新規受付は引き続き12人で、1000人分の継続実行は未達。　〔コードあり（途中）: `lib/noah-standing-api.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L29)<br>
│<br>
◐ 2026-12-27　**辞書の未実装案を検討し、1,000 人の同時利用と本番を確認する**　— 受付、再操作、本人の成果と実際の配備を別に測る。　〔設計書だけ: `codex/tasks/407-noah-eve-launch.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L35)<br>
│<br>
● 2026-12-26 15:35　**Noah と Eve の新案を発言の先例に照らして審議する**　— 前後の発言・訂正・反対根拠から設計と検証へたどる。1,000 人の同時利用と実際の成果受領は別に測る。　〔コードあり: `scripts/statement-precedents.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L36)　（主な分野: 進め方・リポジトリの決まり）<br>
│<br>
● 2026-12-26　**検査の結果待ちの Agent を、見張りの失敗と分ける**　— Hugging Face が検査の結果を出していない Agent は止めたまま、「検査の結果待ち」と理由を言う。見張りは警告にし、赤にしない。　〔コードあり: `scripts/noah-prod-keepalive.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L37)<br>
│<br>
● 2026-12-25 15:50　**イブは設計だけ。工程ごとに合う・安いエンジンへ振り分ける**　— 2026-12-19 の設計を実装する。純粋関数で、同じ入力なら同じ割り当て。無検閲は自動で選ばない。断られた工程は held: content-review にして本人を待つ。　〔コードあり: `lib/eve-engine-router.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L127)　（主な分野: Eve の仕様）<br>
│<br>
◐ 2026-12-25 14:53　**登録は、情報を 1 回入れて、いろいろな所へ**　— 本人に戻るのは、本人確認の撮影・CAPTCHA・売り場が本人だけと決めている所。自動で登録できる先は、今は 1 つ。　〔設計書だけ: `docs/noah/earn-button-20261225.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L132)　（主な分野: 稼ぐ仕組み）<br>
│<br>
● 2026-12-25　**端末の種類で、同時に動かせる Agent の数を分ける（数は測ってから決める）**　— 仕組みのコードはある。数は未定で、決まるまで待ちにしない。設定は閉。実機は未測定。マイコンを登録する入口はまだ無い。　〔コードあり: `lib/noah-plan.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L113)　（主な分野: mii・RockstarOS）<br>
│<br>
● 2026-12-25　**登録用のChrome拡張をココナラで使う**　— 保存済み情報で個人出品者の初回登録を進める。本人確認は本人に戻す。　〔コードあり: `codex/tasks/157-noah-autofill-everywhere.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L121)　（主な分野: 稼ぐ仕組み）<br>
│<br>
● 2026-12-25　**分身の仮の OK を、初めから開ける道**　— 作業と順番の 2 つだけ。本人が押した時だけ。設定は閉。本番の表は未適用。　〔コードあり: `lib/noah-bunshin-early.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L71)<br>
│<br>
● 2026-12-25　**分身のモデルの 1 日の枠**　— 全員で 1 日 50 回（候補）。切れたら本人に聞く。モデルの名前を役割分担から読む所は、まだ。設定は閉。本番の表は未適用。　〔コードあり: `lib/noah-bunshin-budget.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L73)<br>
│<br>
● 2026-12-25　**分身: 新しい言葉が古い言葉に勝つ**　— 古い言葉だけの時と、取り込みの途中は、本人に聞く。設定は閉。本番の表は未適用。　〔コードあり: `lib/noah-bunshin-shadow.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L70)<br>
│<br>
◐ 2026-12-25　**分身へ、外の場所を続けてつなぐ形は保留**　— 公式の口の有無を確かめてから作る。それまで、画面に「自動ではつながらない」と出す。　〔設計書だけ: `docs/services/noah-bunshin.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L74)<br>
│<br>
● 2026-12-25　**分身が答える元は、発言の辞書**　— 辞書が正本で、分身は暗号の写しを持つ。本物の辞書では流していない。設定は閉。本番の表は未適用。　〔コードあり: `lib/noah-bunshin-points.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L69)<br>
│<br>
● 2026-12-25　**分身の取り込みを、本人ごとに 1 件ずつ回す**　— 1 回 5〜50 件（候補）。5 分以内の目標（候補）には届かない。設定は閉。本番の表は未適用。　〔コードあり: `lib/noah-bunshin-intake.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L72)<br>
│<br>
● 2026-12-23 23:53　**一人に 1 つの分身が、代わりに答える**　— 本人が前に決めた事、取り消せる仮の OK、本人に聞くの3つを、質問と証拠に応じて使う。取り消し後は聞いた人が戻せたかを記録する。練習の線に届いた種類を本人が開ける。設定は既定で閉。 作業票 328〜332 は main にある。設定は閉。本番の表は未適用。　〔コードあり: `lib/noah-bunshin-shadow.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L161)<br>
│<br>
● 2026-12-21　**Noahの依頼を画面を閉じても続け、保存した成果を検査する**　— 仕事の版と送信権限を照合し、巡回で次の工程を引き継ぐ。　〔コードあり: `lib/noah-package-worker.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L193)<br>
│<br>
◐ 2026-12-18　**Noah に統合した Sky の範囲を明記する**　— Eve・Noah の入口と、内部の接続・依頼・保存・検査を区別する。画面が一つでも許可は引き継がない。　〔設計書だけ: `docs/structure/04-eve-noa-amc-sky.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L214)<br>
│<br>
● 2026-12-14 03:52　**委任状の範囲の中は、初めての相手でも聞かずに進める**　— 1 回だけ同意。送った事は、今は 1 日 1 回のまとめで知らせる（止まった時はすぐ）。応募 1 日 10・登録 月 5・12 か月（確認待ち）。作業票 293。　〔コードあり（設定で閉じている）: `lib/noah-hands.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L250)<br>
│<br>
● 2026-12-14　**収益案件の探索・試作・改善を、Noah のクラウドで止めるまで繰り返す**　— Mac を閉じても止まらない。作業票 275 の続き。　〔コードあり: `lib/eve-revenue-cloud.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L232)　（主な分野: 稼ぐ仕組み）<br>
│<br>
● 2026-12-13 20:03　**続けて任せる: 設定は閉じたまま。今の無料クラウドで動かす**　— Claude の決め。NOAH\_STANDING と NOAH\_STANDING\_KEY。Workers Paid は申し込まない（11-24 のまま）。開くのは本人。　〔コードあり: `lib/noah-standing-server.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L282)<br>
│<br>
● 2026-12-13 20:03　**続けて任せる: 閉じても続くのは eSIM の人。無料の人は開いている間だけ**　— Claude の決め。18:54 の表「続き｜画面を閉じると止まる｜閉じても続く」のとおり。同じ 1 本の仕組みで、起こす物だけを替える。　〔コードあり: `lib/noah-standing-server.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L270)<br>
│<br>
● 2026-12-13 20:03　**続けて任せる: 結果が分からない時は送り直さない。3 回続けて失敗したら止める**　— Claude の決め。「始めていない」と分かった時だけ 2 回までやり直す。1 回の失敗では止めない。　〔コードあり: `lib/noah-standing-engine.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L278)<br>
│<br>
● 2026-12-13 20:03　**続けて任せる: Agent が自分で予定を置ける。本人に聞いて、答えで続ける**　— Claude の決め。予定は同時に 3 件、1 時間以上先・30 日以内。聞けるのは同時に 1 件、72 時間で取り消す。　〔コードあり: `lib/noah-standing-engine.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L280)<br>
│<br>
● 2026-12-13 20:03　**続けて任せる: 本人が止めるまで続く。1 日の回数と、開かれない時の一時停止**　— Claude の決め。1 日の回数は初め 4 回（12 回まで）。知らせが 30 日開かれなければ一時停止。11-20 の初期値（24 時間・100 回）は、この機能では使わない。　〔コードあり: `lib/noah-standing-engine.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L272)<br>
│<br>
● 2026-12-13 20:03　**続けて任せる: 鳴らすのは 1 つの Agent で 1 日 1 回まで。夜は朝へ回す**　— Claude の決め。Agent は「今回は言わない」を選べる。止まった時と、本人に聞く時は、すぐ。「通知はまとめて届く。毎回は鳴らさない」を数にした。　〔コードあり: `lib/noah-standing-engine.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L276)<br>
│<br>
● 2026-12-13 20:03　**続けて任せる: 記憶は Noah が暗号で持ち、毎回の入力に入れる**　— Claude の決め。実行器は依頼ごとに空のまま（11-22）。進み具合は Agent が書く。本人についての覚え書きは、本人が押すまで使わない。　〔コードあり: `lib/noah-standing-store.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L274)<br>
│<br>
● 2026-12-13 18:54　**接続枠は無料 6・eSIM 無限。つなげると番号つきの Pass**　— 「無限」。Pass No. は、その Agent に何番目につなげたか。外しても番号は残る。　〔コードあり: `lib/noah-pass.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L296)<br>
│<br>
● 2026-12-13 18:26　**手放す Agent の判定の AI は PC の中だけ（Gemma 4）**　— クラウドを選ぶ道を消す。Mac のメモリーで e2b・e4b・12b・26b から選ぶ。　〔コードあり: `toolkits/noah-letting-go/model.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L285)<br>
│<br>
● 2026-12-13 18:26　**部屋の物を写真で見分ける（主役は PC の中の物）**　— 写真は PC の中の AI だけが見る。1 つ聞いてから分け、手放す物はメモに残す。　〔コードあり: `toolkits/noah-letting-go/things.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L285)<br>
│<br>
● 2026-12-13 18:26　**手放す Agent に仏教の考えを入れる**　— 縁起・筏・三つの渇愛・中道・無常・知足・供養を、理由の文・三択・お別れのことばに入れる。　〔コードあり: `toolkits/noah-letting-go/record.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L285)<br>
│<br>
● 2026-12-13　**手放す物を見分ける Agent を作る**　— PC のファイルを今のわたしと 8 つの問いで手放す・迷う・残す・守るに分ける。消さずに候補フォルダへ移すだけ。　〔コードあり: `toolkits/noah-letting-go/`〕　[出どころ](../structure/07-decisions-from-minutes.md#L287)<br>
│<br>
◐ 2026-12-11 04:43　**使っている画面の上で不便をその場でAgentにする設計を戻す**　— 12-08 の設計が main に無かったので戻した。作業票 270・271。　〔設計書だけ: `docs/services/noah-agent-in-place.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L340)<br>
│<br>
● 2026-12-11 03:30　**利用者個人のSNSから Noah を使う拡張**　— 公式アカウントは関係ない。全SNS・全自動・iPhone はうまく代える。返事にも反応。　〔コードあり: `lib/noah-sns-core.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L352)<br>
│<br>
● 2026-12-08　**SNSやソフトの上でNoahを動かし、使った所でAgent化する**　— 声と画面は押している間だけ。最初はPCのChrome、次にiPhone。ReplayKitは入れない。task 270・271。　〔コードあり: `toolkits/noah-in-place-extension`〕　[出どころ](../structure/07-decisions-from-minutes.md#L342)<br>
│<br>
● 2026-12-05　**右上の「Agent管理」を外し、制作・相談はEveへ**　— 本人用の管理は「利用状況・クラウド」の「プロフィール」に。所有者として確認できた人にだけ表示。　〔コードあり: `components/noah-profile.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L450)<br>
│<br>
○ 2026-12-05　**スマホから自分用Agentに文章整理を頼む**　— 承認した設計と今回の入力を無料クラウドの文章処理へ渡す。成果は本文と依頼IDで照合。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L489)<br>
│<br>
● 2026-12-05　**アカウントメニューの利用状況入口を1つにまとめる**　— クラウド管理の「残りの枠」へ直接開く。　〔コードあり: `components/noah-allowance-overview.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L402)<br>
│<br>
◐ 2026-12-05　**クラウド管理のタブと右上メニューから項目を外す**　— 「プロフィール」「ホーム」を外す。プロフィールはアカウントメニュー、ホームはロゴから開く。　〔設計書だけ: `docs/structure/04-eve-noa-amc-sky.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L412)<br>
│<br>
● 2026-12-05　**Ariesの利用状況は「利用状況・クラウド」、作成物と入口は「Agent管理」へ統合**　— Ariesの利用状況は「利用状況・クラウド」、作成したAgentと作成・追加の入口は「Agent管理」。　〔コードあり: `components/noah-management-groups.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L457)<br>
│<br>
● 2026-12-05　**利用状況のURLを1つに統一する**　— /noah/manage/cloud?view=usage#noah-allowances。タブ未指定のURLも同じ所を開く。　〔コードあり: `lib/noah-management-routes.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L427)<br>
│<br>
○ 2026-12-05　**Agent管理から「自分のAgent」を外す**　— 作成したAgentはプロフィールに載せる。「実行中のAgent」は「利用状況・クラウド」の既定画面に。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L459)<br>
│<br>
● 2026-12-05　**利用状況とクラウドを一つの管理画面にまとめる**　— 本人用プロフィールの作品一覧の下から同じ管理画面を開く。　〔コードあり: `components/noah-allowance-overview.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L437)<br>
│<br>
● 2026-12-04 05:00　**入力の要る読み取り専用の道具も害の無い入力で1回呼ぶ**　— 表 data/noah-tool-probe-inputs.json の公開の値だけ。本人の情報は入れない。成果に表の語が無ければ数えない。　〔コードあり: `scripts/noah-prod-unverified.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L524)<br>
│<br>
● 2026-12-04 05:00　**確かめを1日2回（日本の06:12と18:12）にする**　— 「利用可能」は成功から24時間なので、1日1回だと窓が切れる。頼む相手と入力は変えない。　〔コードあり: `.github/workflows/noah-keepalive.yml`〕　[出どころ](../structure/07-decisions-from-minutes.md#L525)<br>
│<br>
● 2026-12-04　**Agent詳細の「接続」は登録なしでその場で接続**　— 監査の Q1 の案 a。Claude が代わりに決めた（本人が後から変えてよい）。　〔コードあり: `components/noah-profile.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L503)<br>
│<br>
● 2026-12-04　**右上の円で残りの枠を示し、押すと利用状況の管理画面へ**　— 一番先に無くなる計算の枠を円で示す。始められない時は再開の時刻を出す。　〔コードあり: `components/noah-allowance-overview.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L493)<br>
│<br>
● 2026-12-04　**「利用可能」は確かめた入口だけを毎日確かめる**　— data/noah-reviewed-endpoints.json の Agent だけ、公開の入力で外から確かめる。持ち主のいない仕事は作らない。　〔コードあり: `scripts/noah-prod-keepalive.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L521)<br>
│<br>
● 2026-12-04　**端末がオフラインでもクラウドでAgentが動く依頼**　— 圏外の依頼は「送信待ち」で端末に残し、つながった時に送る。受付後は「クラウド受付済み」と出す。　〔コードあり: `lib/noah-i18n-offline.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L465)<br>
│<br>
● 2026-12-04　**task 146 の検査の決め事（786件と道具）**　— 書き込みありの検査は読み取りだけの道具を1回。使えない物は消さず並びから外す。動いた道具は部品カードにする。　〔コードあり: `scripts/noah-part-cards.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L522)<br>
│<br>
● 2026-12-04　**パッケージを動かす（同じAgentを2回まで試し次の候補へ）**　— 棚カードの工程に alternates（2個まで）。運営が書いた候補のみ。1実行は Work 1件。　〔コードあり: `scripts/noah-shelf-assemble.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L413)<br>

## 2026-11

○ 2026-11-29　**外部OAuth: Notion・Linearを固定接続先に登録**　— resource指定・issuer照合を加える。登録だけを接続済みと呼ばない。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L1408)<br>
│<br>
◐ 2026-11-28　**Agent追加後の各経路の操作・送信先・処理・返却・解除後を一枚にまとめる**　— 本人端末・参加端末・Noah管理クラウド・提供元APIの4経路。事業設計と仕様に反映。　〔設計書だけ: `docs/noah/shared-compute-business.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1392)<br>
│<br>
○ 2026-11-28　**予定実行・画面外通知・OAuth更新・環境に合う候補選定をこの順で実装**　— 既存の実行・本人権限・利用枠と暗号化保存を通す（task144）。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L1383)<br>
│<br>
○ 2026-11-27　**不足機能を優先度順に実装。既存Workで資料・原文を残した検品と修正版の引継ぎ**　— 資料保存・本人確認を実行許可・納品完了に昇格させない（task143）。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L1377)<br>
│<br>
● 2026-11-26　**不足情報だけ求め保存済みは使い回す**　— Safari/Chromeの標準自動入力に対応。読込失敗を空のプロフィールと扱わない。　〔コードあり: `scripts/test-noah-autofill-inline.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L633)<br>
│<br>
◐ 2026-11-26　**掲載Agent再調査の反映（再掲）**　— 350行と同じ内容。　〔設計書だけ: `docs/services/noah-cloud-agents.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L669)<br>
│<br>
◐ 2026-11-26　**掲載Agent再調査を設計書へ反映**　— Agentごとに不足条件と実行経路を残す。　〔設計書だけ: `docs/services/noah-cloud-agents.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L669)<br>
│<br>
◐ 2026-11-24　**情報登録はAgent利用中に必要な項目だけ追加**　— 保存情報を再利用し元のAgentへ戻る。保存・送信先・外部料金の条件は常時表示。　〔設計書だけ: `docs/services/noah-registration-agent.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L679)<br>
│<br>
◐ 2026-11-24　**Mac接続は Noah のブラウザ保存権限から本人が承認**　— 専用Runnerの資格情報は依頼受領・固定コード取得・成果返却に限る。新しい本番migrationは行わない。　〔設計書だけ: `docs/services/noah-standalone-launch.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L685)<br>
│<br>
◐ 2026-11-23 21:43　**使い勝手の9章をClaudeが決定（Q1〜Q5）**　— コード保存の自分のAgentはMacで動く物のまま。定期便は閉じたまま。ブラウザだけの本人に口座・書類を置かせない。　〔設計書だけ: `docs/noah/ux-audit-2026-11-22.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1283)<br>
│<br>
○ 2026-11-23　**CLI型をNoah内で無料枠の中で動かす**　— 固定した公式JS MCP配布物のfactoryをDurable Objectsのalarmで起動。無料枠超過は停止。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L740)<br>
│<br>
● 2026-11-23　**Hermes/boss/TimeもNoah内で実行と保存を進める**　— 公式固定Python配布物をDurable Objectへ。Linuxシェル・求人応募は有効化しない。　〔コードあり: `scripts/noah-agent-runtime/hermes_sdk.py`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1282)<br>
│<br>
◐ 2026-11-23　**調査済み786系列を接続経路に結び付ける**　— 利用可能表示は本番の接続確認と成果受領の記録を参照。公開資料だけで昇格しない。　〔設計書だけ: `docs/noah/spec-127-live-agent-families.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L736)<br>
│<br>
● 2026-11-23　**公式PythonのTime/boss/Hermesを別Workerへ分離**　— 128MBのisolate上限を共有しない。固定profile以外は拒否。　〔コードあり: `scripts/test-noah-python-cloud.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L735)<br>
│<br>
◐ 2026-11-23　**Noah は専用eSIMから自社管理クラウドにつなぐ売り場**　— 仕事ごとの利用量と従量料金を確認。画面を操作するAgentは agent-desktop を専用仮想画面で使う。　〔設計書だけ: `docs/services/noah-managed-desktop.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L730)<br>
│<br>
○ 2026-11-22　**一周検査4件の修正（外部登録・未受取・6言語・履歴）**　— 保存済み接続を優先し、不明な処理は再登録しない。操作名・入力欄を6言語の用途表示に。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L789)<br>
│<br>
● 2026-11-22　**提供元APIの実行受け皿を追加**　— 入力・受付・進捗・成果保存までWorkへ統一。同じ依頼を自動再送しない。　〔コードあり: `app/api/noah/provider/route.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1266)<br>
│<br>
◐ 2026-11-22　**公式配布元の公開接続定義を自動確認して実行へつなぐ**　— 定義取得を実行成功と数えない。本人認証・CLI環境・非実行型資料の未対応を明示。　〔設計書だけ: `docs/noah/spec-127-live-agent-families.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L752)<br>
│<br>
● 2026-11-22　**Browser Use は参考だけ。登録の実行は Noah が自分で持つ**　— Cloudflare 上の独立ブラウザ・登録先固定の手順・本人確認時だけのスマホ操作・期限/取消/結果不明の停止。公式API登録も同じ入口。　〔コードあり: `lib/noah-registration-runtime-server.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L801)<br>
│<br>
● 2026-11-22　**登録と資格情報付きMCPはmanualで3xxを拒否**　— redirect:errorの不具合を実測。未送信の予約だけ入力へ戻し、応答不明は再送しない。　〔コードあり: `scripts/noah-collector-feeds.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L793)<br>
│<br>
◐ 2026-11-22　**会員登録制を廃止。初回アクセスでブラウザ専用の権限を発行**　— ログイン・eSIM契約を要求しない。同じブラウザの情報・接続・成果へ引き継ぐ。　〔設計書だけ: `docs/noah/first-use-architecture.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L786)<br>
│<br>
● 2026-11-22　**Macが停止してもクラウドで収集・掲載・評価更新を続ける**　— GitHub ActionsとNoah R2の非公開再開状態を使い、確認後にMac常駐を停止。　〔コードあり: `scripts/noah-collector-daily.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L781)<br>
│<br>
◐ 2026-11-22　**DockのアイコンはNoah公開ページを開くだけ**　— 旧Mac実行器は別用途として保持。端末セッションの自動発行・認証の迂回はしない。　〔設計書だけ: `docs/services/noah-standalone-launch.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L799)<br>
│<br>
● 2026-11-22　**最初の実接続先は Agentboard。登録は暗号化キー保管つき**　— Worker で登録・本人別暗号化キー保管・接続時注入。本人照会が通るまで完了にしない。　〔コードあり: `lib/noah-registration-native.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L803)<br>
│<br>
● 2026-11-22　**登録ボタンで保存・再利用の同意を記録し、停止をサーバーで強制**　— 説明版/時刻/項目を記録。今使える/不足項目は明示スキーマから出し、未接続の候補を利用可能にしない。　〔コードあり: `lib/noah-registered-mcp.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L805)<br>
│<br>
○ 2026-11-22　**CLI型Agentの実行環境とモデル設定をNoah運営のクラウドに置く**　— 利用者の端末設定を不要に。本人・版・実行上限・停止・Work保存を維持。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L1262)<br>
│<br>
○ 2026-11-22　**eSIMでNoahクラウドに入り、外部Agentは専用クラウドを選べる**　— 仕事は結果が届くまで永続化して再照合。本人の停止・失効・費用上限を尊重。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L1240)<br>
│<br>
● 2026-11-22　**登録が必要なAgentもスマホだけで一周テスト**　— 受付制限は再開目安を表示し、期限前の再送をサーバーでも止める。100人の段階試用と疑似試験を区別。　〔コードあり: `lib/noah-user-handshake.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L757)<br>
│<br>
◐ 2026-11-22　**掲載してるAgentを全部Noah内で使えるようにする**　— 提供元の実行定義を照合してMCP/Spaceへ直接接続。認証必須・停止中などは個別に記録。　〔設計書だけ: `docs/noah/spec-127-live-agent-families.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L750)<br>
│<br>
● 2026-11-22　**収集Agentの取込・下書き保存を本人に開く**　— 既存のOrigin・owner scope・容量・所有者分離を必須とし、審査・公開・課金には広げない。　〔コードあり: `lib/noah-source-import.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1254)<br>
│<br>
● 2026-11-22　**公式Memory/Filesystem MCPの固定配布物を追加**　— 記憶とファイルを依頼単位の作業領域へ限定。次の依頼への記憶継承はしない。　〔コードあり: `lib/noah-cloud-contract.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1277)<br>
│<br>
● 2026-11-21　**「実行中」タブと /noah/activity を追加**　— 受付・実行・停止状態と受領した成果を同じページに表示。架空の進捗率は出さない。　〔コードあり: `scripts/check-noah-domain.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1228)<br>
│<br>
● 2026-11-21　**/noah/launch を廃止し /noah/activity に統合**　— 「仕事を頼む」から選択・接続・依頼まで。旧URLはAgent指定を保って転送。　〔コードあり: `scripts/check-noah-domain.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1230)<br>
│<br>
✕ 2026-11-21　**接続画面は Agent選択→Mac接続→仕事依頼の順**　— 未接続時の次の操作と選択Agentの復帰を明示。検証は再実行可能な形に集約。　〔置き換え済み: `line 911`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1226)<br>
│<br>
◐ 2026-11-21　**Claude の L4〜L9 を残す。Codex の #349 は使わない**　— #350 を土台にする。#349 にしかない成果表示は後で小さく足す。　〔設計書だけ: `docs/noah/mvp-launch.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L868)<br>
│<br>
● 2026-11-21　**認証の往復で選択を保ち、登録確認から戻れば状態だけ読む**　— 「導線に知性すら感じるもの」。自動の再登録・再依頼や強制移動はしない。受付後は対象の仕事へ直接進む。　〔コードあり: `lib/noah-registered-mcp.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L812)<br>
│<br>
◐ 2026-11-20 21:57　**最優先：ワンクリック接続、登録で離れさせない、画面をジャックしない**　— 「agent 全部に繋がるようにシステムを開発して」。　〔設計書だけ: `docs/structure/00-overview.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L899)<br>
│<br>
◐ 2026-11-20　**提案：Agent の本線を専用端末（家）にし、雲に本人専用端末を足す**　— まず本人のMac、次にmiiのHub。契約と上限額は本人の許可の後。　〔設計書だけ: `docs/noah-design.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L887)<br>
│<br>
◐ 2026-11-20　**提案：Eve が足りない能力の Agent を自分でつなぐ（0クリック）**　— 無料・読取と保存だけ・接続試験済み・専用端末。　〔設計書だけ: `docs/noah-design.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L889)<br>
│<br>
◐ 2026-11-20　**実データ後の直し その2：道具選択画面、毎時の台帳更新、握手の枠と転送禁止**　— 入力欄で使える道具95.5%。接続先ごとに60秒60回、1人50接続。429で止める。　〔設計書だけ: `docs/noah/spec-85-intake.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L896)<br>
│<br>
◐ 2026-11-20　**実データに通して直した設計：取り込みは別の表、面は2段など**　— 自動の見本確認は読み取りだけの物。相手の許可の印を「あと1タップ」と書く。　〔設計書だけ: `docs/noah/spec-85-intake.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L892)<br>
│<br>
● 2026-11-20　**Agentの成果は本人保存と明示同意での運営提供の両方**　— Workを本人の正本、選択した成果だけ別台帳へ。提供目的は品質確認・不具合調査のみ。　〔コードあり: `db/schema.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1194)<br>
│<br>
◐ 2026-11-20　**範囲の決め：鍵を入れてつなぐ機能は1回でつなぐ task に入れない**　— 1文で頼む仕事は専用 Worker。NOAH\_BROKER\_KEY を置くまで許可の段は「準備が必要」。　〔設計書だけ: `docs/noah/spec-87-tool-agent.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L893)<br>
│<br>
◐ 2026-11-20　**みんなが Agent を自分の専用端末につなげて使えるようにする**　— PC の前に座ることを前提にしない。　〔設計書だけ: `docs/noah-agent-market-design.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L882)<br>
│<br>
◐ 2026-11-20　**ローンチの線：スマホだけで選ぶ・接続・頼む・受け取る・切る**　— 相手のサーバーで動く。公式台帳の握手が通る物（約18,000系列）。OAuth・モデル・売り買い・mii は入れない。　〔設計書だけ: `docs/noah/mvp-launch.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L895)<br>
│<br>
● 2026-11-20　**閲覧・検索と登録支援は会員登録なしで使える**　— 外部Agentが登録情報を要する時は必要項目を入力→確認→登録Agentへ渡す。　〔コードあり: `lib/noah-registration-runtime-server.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1200)<br>
│<br>
◌ 2026-11-19　**Noah単体ローンチを対応済みAgentに絞り一周させる**　— 作者登録・審査・公開・別account追加・本人Macでの接続/実行/停止。Eve画面は必須にしない。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1190)<br>

## 2026-10

◌ 2026-10-07　**SkyをOSと大きく見せ、OSごとベーシックインカム**　— OSごとパッケージとして配る。実際に動いているのはSky。かいやがSkyを作りたかった理由＝ベーシックインカム。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1055)<br>

## 2026-09

◌ 2026-09-22　**Sky：開発者が入れるツール・B2Bハブ、OSから分断**　— Stripeのコードのように入れたらハブが使える。OSもSkyも無料公開しデータ回収。パッケージを60万〜150万で売る案。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1041)<br>
│<br>
◌ 2026-09-15　**器：最終形態はTelegramにしたくない（未確定）**　— Telegram以外のアプリ／アプリではない形／OS。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1015)<br>
│<br>
◌ 2026-09-15　**目的はオフラインで動くツールのハブ**　— 自動化ツールが回る経済圏を形成。まずオフラインでハブが回るものを作って見せる。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1018)<br>
│<br>
◌ 2026-09-03　**コンセプト：ものを買うAIとものを売るAI**　— コンセプト：「ものを買うAIとものを売るAI」。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L952)<br>
│<br>
◌ 2026-09-02　**DORA OS：10個の販売ツールをTelegramで1つに**　— DORA OS（ドラえもん）＝「10個の販売ツールを、Telegramからひとつに」。github k999ln/Mr.。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L947)<br>
● 2026-12-27　**続けて任せる・手・Dove を、運営の人だけに開けられる形にする**　— 人を限れる設定は NOAH\_STANDING の 1 つ。手と Dove は、その範囲の中だけで開く（形は Claude の設計）。設定は閉じたまま。本番には未公開。　〔コードあり（設定で閉じている）: `lib/noah-setting-scope.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L21)　（主な分野: 稼ぐ仕組み）<br>
● 2026-12-27　**継続運転を始める時の満員と、開始結果が分からない時を区別する**　— 定員での未受付が確定したら開始時刻を推測しない。日次の枠とは別。新規受付は引き続き12人で、1000人分の継続実行は未達。　〔コードあり（途中）: `lib/noah-standing-api.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L30)<br>
◐ 2026-12-27　**辞書の未実装案を検討し、1,000 人の同時利用と本番を確認する**　— 受付、再操作、本人の成果と実際の配備を別に測る。　〔設計書だけ: `codex/tasks/407-noah-eve-launch.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L36)<br>
● 2026-12-26 15:35　**Noah と Eve の新案を発言の先例に照らして審議する**　— 前後の発言・訂正・反対根拠から設計と検証へたどる。1,000 人の同時利用と実際の成果受領は別に測る。　〔コードあり: `scripts/statement-precedents.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L37)　（主な分野: 進め方・リポジトリの決まり）<br>
● 2026-12-26　**検査の結果待ちの Agent を、見張りの失敗と分ける**　— Hugging Face が検査の結果を出していない Agent は止めたまま、「検査の結果待ち」と理由を言う。見張りは警告にし、赤にしない。　〔コードあり: `scripts/noah-prod-keepalive.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L38)<br>
● 2026-12-25 15:50　**イブは設計だけ。工程ごとに合う・安いエンジンへ振り分ける**　— 2026-12-19 の設計を実装する。純粋関数で、同じ入力なら同じ割り当て。無検閲は自動で選ばない。断られた工程は held: content-review にして本人を待つ。　〔コードあり: `lib/eve-engine-router.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L128)　（主な分野: Eve の仕様）<br>
◐ 2026-12-25 14:53　**登録は、情報を 1 回入れて、いろいろな所へ**　— 本人に戻るのは、本人確認の撮影・CAPTCHA・売り場が本人だけと決めている所。自動で登録できる先は、今は 1 つ。　〔設計書だけ: `docs/noah/earn-button-20261225.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L133)　（主な分野: 稼ぐ仕組み）<br>
● 2026-12-25　**端末の種類で、同時に動かせる Agent の数を分ける（数は測ってから決める）**　— 仕組みのコードはある。数は未定で、決まるまで待ちにしない。設定は閉。実機は未測定。マイコンを登録する入口はまだ無い。　〔コードあり: `lib/noah-plan.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L114)　（主な分野: mii・RockstarOS）<br>
● 2026-12-25　**登録用のChrome拡張をココナラで使う**　— 保存済み情報で個人出品者の初回登録を進める。本人確認は本人に戻す。　〔コードあり: `codex/tasks/157-noah-autofill-everywhere.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L122)　（主な分野: 稼ぐ仕組み）<br>
● 2026-12-25　**分身の仮の OK を、初めから開ける道**　— 作業と順番の 2 つだけ。本人が押した時だけ。設定は閉。本番の表は未適用。　〔コードあり: `lib/noah-bunshin-early.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L72)<br>
● 2026-12-25　**分身のモデルの 1 日の枠**　— 全員で 1 日 50 回（候補）。切れたら本人に聞く。モデルの名前を役割分担から読む所は、まだ。設定は閉。本番の表は未適用。　〔コードあり: `lib/noah-bunshin-budget.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L74)<br>
● 2026-12-25　**分身: 新しい言葉が古い言葉に勝つ**　— 古い言葉だけの時と、取り込みの途中は、本人に聞く。設定は閉。本番の表は未適用。　〔コードあり: `lib/noah-bunshin-shadow.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L71)<br>
◐ 2026-12-25　**分身へ、外の場所を続けてつなぐ形は保留**　— 公式の口の有無を確かめてから作る。それまで、画面に「自動ではつながらない」と出す。　〔設計書だけ: `docs/services/noah-bunshin.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L75)<br>
● 2026-12-25　**分身が答える元は、発言の辞書**　— 辞書が正本で、分身は暗号の写しを持つ。本物の辞書では流していない。設定は閉。本番の表は未適用。　〔コードあり: `lib/noah-bunshin-points.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L70)<br>
● 2026-12-25　**分身の取り込みを、本人ごとに 1 件ずつ回す**　— 1 回 5〜50 件（候補）。5 分以内の目標（候補）には届かない。設定は閉。本番の表は未適用。　〔コードあり: `lib/noah-bunshin-intake.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L73)<br>
● 2026-12-23 23:53　**一人に 1 つの分身が、代わりに答える**　— 本人が前に決めた事、取り消せる仮の OK、本人に聞くの3つを、質問と証拠に応じて使う。取り消し後は聞いた人が戻せたかを記録する。練習の線に届いた種類を本人が開ける。設定は既定で閉。 作業票 328〜332 は main にある。設定は閉。本番の表は未適用。　〔コードあり: `lib/noah-bunshin-shadow.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L162)<br>
● 2026-12-21　**Noahの依頼を画面を閉じても続け、保存した成果を検査する**　— 仕事の版と送信権限を照合し、巡回で次の工程を引き継ぐ。　〔コードあり: `lib/noah-package-worker.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L194)<br>
◐ 2026-12-18　**Noah に統合した Sky の範囲を明記する**　— Eve・Noah の入口と、内部の接続・依頼・保存・検査を区別する。画面が一つでも許可は引き継がない。　〔設計書だけ: `docs/structure/04-eve-noa-amc-sky.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L215)<br>
● 2026-12-14 03:52　**委任状の範囲の中は、初めての相手でも聞かずに進める**　— 1 回だけ同意。送った事は、今は 1 日 1 回のまとめで知らせる（止まった時はすぐ）。応募 1 日 10・登録 月 5・12 か月（確認待ち）。作業票 293。　〔コードあり（設定で閉じている）: `lib/noah-hands.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L251)<br>
● 2026-12-14　**収益案件の探索・試作・改善を、Noah のクラウドで止めるまで繰り返す**　— Mac を閉じても止まらない。作業票 275 の続き。　〔コードあり: `lib/eve-revenue-cloud.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L233)　（主な分野: 稼ぐ仕組み）<br>
● 2026-12-13 20:03　**続けて任せる: 設定は閉じたまま。今の無料クラウドで動かす**　— Claude の決め。NOAH\_STANDING と NOAH\_STANDING\_KEY。Workers Paid は申し込まない（11-24 のまま）。開くのは本人。　〔コードあり: `lib/noah-standing-server.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L283)<br>
● 2026-12-13 20:03　**続けて任せる: 閉じても続くのは eSIM の人。無料の人は開いている間だけ**　— Claude の決め。18:54 の表「続き｜画面を閉じると止まる｜閉じても続く」のとおり。同じ 1 本の仕組みで、起こす物だけを替える。　〔コードあり: `lib/noah-standing-server.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L271)<br>
● 2026-12-13 20:03　**続けて任せる: 結果が分からない時は送り直さない。3 回続けて失敗したら止める**　— Claude の決め。「始めていない」と分かった時だけ 2 回までやり直す。1 回の失敗では止めない。　〔コードあり: `lib/noah-standing-engine.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L279)<br>
● 2026-12-13 20:03　**続けて任せる: Agent が自分で予定を置ける。本人に聞いて、答えで続ける**　— Claude の決め。予定は同時に 3 件、1 時間以上先・30 日以内。聞けるのは同時に 1 件、72 時間で取り消す。　〔コードあり: `lib/noah-standing-engine.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L281)<br>
● 2026-12-13 20:03　**続けて任せる: 本人が止めるまで続く。1 日の回数と、開かれない時の一時停止**　— Claude の決め。1 日の回数は初め 4 回（12 回まで）。知らせが 30 日開かれなければ一時停止。11-20 の初期値（24 時間・100 回）は、この機能では使わない。　〔コードあり: `lib/noah-standing-engine.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L273)<br>
● 2026-12-13 20:03　**続けて任せる: 鳴らすのは 1 つの Agent で 1 日 1 回まで。夜は朝へ回す**　— Claude の決め。Agent は「今回は言わない」を選べる。止まった時と、本人に聞く時は、すぐ。「通知はまとめて届く。毎回は鳴らさない」を数にした。　〔コードあり: `lib/noah-standing-engine.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L277)<br>
● 2026-12-13 20:03　**続けて任せる: 記憶は Noah が暗号で持ち、毎回の入力に入れる**　— Claude の決め。実行器は依頼ごとに空のまま（11-22）。進み具合は Agent が書く。本人についての覚え書きは、本人が押すまで使わない。　〔コードあり: `lib/noah-standing-store.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L275)<br>
● 2026-12-13 18:54　**接続枠は無料 6・eSIM 無限。つなげると番号つきの Pass**　— 「無限」。Pass No. は、その Agent に何番目につなげたか。外しても番号は残る。　〔コードあり: `lib/noah-pass.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L297)<br>
● 2026-12-13 18:26　**手放す Agent の判定の AI は PC の中だけ（Gemma 4）**　— クラウドを選ぶ道を消す。Mac のメモリーで e2b・e4b・12b・26b から選ぶ。　〔コードあり: `toolkits/noah-letting-go/model.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L286)<br>
● 2026-12-13 18:26　**部屋の物を写真で見分ける（主役は PC の中の物）**　— 写真は PC の中の AI だけが見る。1 つ聞いてから分け、手放す物はメモに残す。　〔コードあり: `toolkits/noah-letting-go/things.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L286)<br>
● 2026-12-13 18:26　**手放す Agent に仏教の考えを入れる**　— 縁起・筏・三つの渇愛・中道・無常・知足・供養を、理由の文・三択・お別れのことばに入れる。　〔コードあり: `toolkits/noah-letting-go/record.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L286)<br>
● 2026-12-13　**手放す物を見分ける Agent を作る**　— PC のファイルを今のわたしと 8 つの問いで手放す・迷う・残す・守るに分ける。消さずに候補フォルダへ移すだけ。　〔コードあり: `toolkits/noah-letting-go/`〕　[出どころ](../structure/07-decisions-from-minutes.md#L288)<br>
◐ 2026-12-11 04:43　**使っている画面の上で不便をその場でAgentにする設計を戻す**　— 12-08 の設計が main に無かったので戻した。作業票 270・271。　〔設計書だけ: `docs/services/noah-agent-in-place.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L341)<br>
● 2026-12-11 03:30　**利用者個人のSNSから Noah を使う拡張**　— 公式アカウントは関係ない。全SNS・全自動・iPhone はうまく代える。返事にも反応。　〔コードあり: `lib/noah-sns-core.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L353)<br>
● 2026-12-08　**SNSやソフトの上でNoahを動かし、使った所でAgent化する**　— 声と画面は押している間だけ。最初はPCのChrome、次にiPhone。ReplayKitは入れない。task 270・271。　〔コードあり: `toolkits/noah-in-place-extension`〕　[出どころ](../structure/07-decisions-from-minutes.md#L343)<br>
● 2026-12-05　**右上の「Agent管理」を外し、制作・相談はEveへ**　— 本人用の管理は「利用状況・クラウド」の「プロフィール」に。所有者として確認できた人にだけ表示。　〔コードあり: `components/noah-profile.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L451)<br>
○ 2026-12-05　**スマホから自分用Agentに文章整理を頼む**　— 承認した設計と今回の入力を無料クラウドの文章処理へ渡す。成果は本文と依頼IDで照合。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L490)<br>
● 2026-12-05　**アカウントメニューの利用状況入口を1つにまとめる**　— クラウド管理の「残りの枠」へ直接開く。　〔コードあり: `components/noah-allowance-overview.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L403)<br>
◐ 2026-12-05　**クラウド管理のタブと右上メニューから項目を外す**　— 「プロフィール」「ホーム」を外す。プロフィールはアカウントメニュー、ホームはロゴから開く。　〔設計書だけ: `docs/structure/04-eve-noa-amc-sky.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L413)<br>
● 2026-12-05　**Ariesの利用状況は「利用状況・クラウド」、作成物と入口は「Agent管理」へ統合**　— Ariesの利用状況は「利用状況・クラウド」、作成したAgentと作成・追加の入口は「Agent管理」。　〔コードあり: `components/noah-management-groups.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L458)<br>
● 2026-12-05　**利用状況のURLを1つに統一する**　— /noah/manage/cloud?view=usage#noah-allowances。タブ未指定のURLも同じ所を開く。　〔コードあり: `lib/noah-management-routes.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L428)<br>
○ 2026-12-05　**Agent管理から「自分のAgent」を外す**　— 作成したAgentはプロフィールに載せる。「実行中のAgent」は「利用状況・クラウド」の既定画面に。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L460)<br>
● 2026-12-05　**利用状況とクラウドを一つの管理画面にまとめる**　— 本人用プロフィールの作品一覧の下から同じ管理画面を開く。　〔コードあり: `components/noah-allowance-overview.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L438)<br>
● 2026-12-04 05:00　**入力の要る読み取り専用の道具も害の無い入力で1回呼ぶ**　— 表 data/noah-tool-probe-inputs.json の公開の値だけ。本人の情報は入れない。成果に表の語が無ければ数えない。　〔コードあり: `scripts/noah-prod-unverified.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L525)<br>
● 2026-12-04 05:00　**確かめを1日2回（日本の06:12と18:12）にする**　— 「利用可能」は成功から24時間なので、1日1回だと窓が切れる。頼む相手と入力は変えない。　〔コードあり: `.github/workflows/noah-keepalive.yml`〕　[出どころ](../structure/07-decisions-from-minutes.md#L526)<br>
● 2026-12-04　**Agent詳細の「接続」は登録なしでその場で接続**　— 監査の Q1 の案 a。Claude が代わりに決めた（本人が後から変えてよい）。　〔コードあり: `components/noah-profile.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L504)<br>
● 2026-12-04　**右上の円で残りの枠を示し、押すと利用状況の管理画面へ**　— 一番先に無くなる計算の枠を円で示す。始められない時は再開の時刻を出す。　〔コードあり: `components/noah-allowance-overview.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L494)<br>
● 2026-12-04　**「利用可能」は確かめた入口だけを毎日確かめる**　— data/noah-reviewed-endpoints.json の Agent だけ、公開の入力で外から確かめる。持ち主のいない仕事は作らない。　〔コードあり: `scripts/noah-prod-keepalive.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L522)<br>
● 2026-12-04　**端末がオフラインでもクラウドでAgentが動く依頼**　— 圏外の依頼は「送信待ち」で端末に残し、つながった時に送る。受付後は「クラウド受付済み」と出す。　〔コードあり: `lib/noah-i18n-offline.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L466)<br>
● 2026-12-04　**task 146 の検査の決め事（786件と道具）**　— 書き込みありの検査は読み取りだけの道具を1回。使えない物は消さず並びから外す。動いた道具は部品カードにする。　〔コードあり: `scripts/noah-part-cards.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L523)<br>
● 2026-12-04　**パッケージを動かす（同じAgentを2回まで試し次の候補へ）**　— 棚カードの工程に alternates（2個まで）。運営が書いた候補のみ。1実行は Work 1件。　〔コードあり: `scripts/noah-shelf-assemble.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L414)<br>
○ 2026-11-29　**外部OAuth: Notion・Linearを固定接続先に登録**　— resource指定・issuer照合を加える。登録だけを接続済みと呼ばない。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L1409)<br>
◐ 2026-11-28　**Agent追加後の各経路の操作・送信先・処理・返却・解除後を一枚にまとめる**　— 本人端末・参加端末・Noah管理クラウド・提供元APIの4経路。事業設計と仕様に反映。　〔設計書だけ: `docs/noah/shared-compute-business.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1393)<br>
○ 2026-11-28　**予定実行・画面外通知・OAuth更新・環境に合う候補選定をこの順で実装**　— 既存の実行・本人権限・利用枠と暗号化保存を通す（task144）。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L1384)<br>
○ 2026-11-27　**不足機能を優先度順に実装。既存Workで資料・原文を残した検品と修正版の引継ぎ**　— 資料保存・本人確認を実行許可・納品完了に昇格させない（task143）。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L1378)<br>
● 2026-11-26　**不足情報だけ求め保存済みは使い回す**　— Safari/Chromeの標準自動入力に対応。読込失敗を空のプロフィールと扱わない。　〔コードあり: `scripts/test-noah-autofill-inline.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L634)<br>
◐ 2026-11-26　**掲載Agent再調査の反映（再掲）**　— 350行と同じ内容。　〔設計書だけ: `docs/services/noah-cloud-agents.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L670)<br>
◐ 2026-11-26　**掲載Agent再調査を設計書へ反映**　— Agentごとに不足条件と実行経路を残す。　〔設計書だけ: `docs/services/noah-cloud-agents.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L670)<br>
◐ 2026-11-24　**情報登録はAgent利用中に必要な項目だけ追加**　— 保存情報を再利用し元のAgentへ戻る。保存・送信先・外部料金の条件は常時表示。　〔設計書だけ: `docs/services/noah-registration-agent.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L680)<br>
◐ 2026-11-24　**Mac接続は Noah のブラウザ保存権限から本人が承認**　— 専用Runnerの資格情報は依頼受領・固定コード取得・成果返却に限る。新しい本番migrationは行わない。　〔設計書だけ: `docs/services/noah-standalone-launch.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L686)<br>
◐ 2026-11-23 21:43　**使い勝手の9章をClaudeが決定（Q1〜Q5）**　— コード保存の自分のAgentはMacで動く物のまま。定期便は閉じたまま。ブラウザだけの本人に口座・書類を置かせない。　〔設計書だけ: `docs/noah/ux-audit-2026-11-22.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1284)<br>
○ 2026-11-23　**CLI型をNoah内で無料枠の中で動かす**　— 固定した公式JS MCP配布物のfactoryをDurable Objectsのalarmで起動。無料枠超過は停止。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L741)<br>
● 2026-11-23　**Hermes/boss/TimeもNoah内で実行と保存を進める**　— 公式固定Python配布物をDurable Objectへ。Linuxシェル・求人応募は有効化しない。　〔コードあり: `scripts/noah-agent-runtime/hermes_sdk.py`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1283)<br>
◐ 2026-11-23　**調査済み786系列を接続経路に結び付ける**　— 利用可能表示は本番の接続確認と成果受領の記録を参照。公開資料だけで昇格しない。　〔設計書だけ: `docs/noah/spec-127-live-agent-families.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L737)<br>
● 2026-11-23　**公式PythonのTime/boss/Hermesを別Workerへ分離**　— 128MBのisolate上限を共有しない。固定profile以外は拒否。　〔コードあり: `scripts/test-noah-python-cloud.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L736)<br>
◐ 2026-11-23　**Noah は専用eSIMから自社管理クラウドにつなぐ売り場**　— 仕事ごとの利用量と従量料金を確認。画面を操作するAgentは agent-desktop を専用仮想画面で使う。　〔設計書だけ: `docs/services/noah-managed-desktop.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L731)<br>
○ 2026-11-22　**一周検査4件の修正（外部登録・未受取・6言語・履歴）**　— 保存済み接続を優先し、不明な処理は再登録しない。操作名・入力欄を6言語の用途表示に。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L790)<br>
● 2026-11-22　**提供元APIの実行受け皿を追加**　— 入力・受付・進捗・成果保存までWorkへ統一。同じ依頼を自動再送しない。　〔コードあり: `app/api/noah/provider/route.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1267)<br>
◐ 2026-11-22　**公式配布元の公開接続定義を自動確認して実行へつなぐ**　— 定義取得を実行成功と数えない。本人認証・CLI環境・非実行型資料の未対応を明示。　〔設計書だけ: `docs/noah/spec-127-live-agent-families.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L753)<br>
● 2026-11-22　**Browser Use は参考だけ。登録の実行は Noah が自分で持つ**　— Cloudflare 上の独立ブラウザ・登録先固定の手順・本人確認時だけのスマホ操作・期限/取消/結果不明の停止。公式API登録も同じ入口。　〔コードあり: `lib/noah-registration-runtime-server.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L802)<br>
● 2026-11-22　**登録と資格情報付きMCPはmanualで3xxを拒否**　— redirect:errorの不具合を実測。未送信の予約だけ入力へ戻し、応答不明は再送しない。　〔コードあり: `scripts/noah-collector-feeds.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L794)<br>
◐ 2026-11-22　**会員登録制を廃止。初回アクセスでブラウザ専用の権限を発行**　— ログイン・eSIM契約を要求しない。同じブラウザの情報・接続・成果へ引き継ぐ。　〔設計書だけ: `docs/noah/first-use-architecture.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L787)<br>
● 2026-11-22　**Macが停止してもクラウドで収集・掲載・評価更新を続ける**　— GitHub ActionsとNoah R2の非公開再開状態を使い、確認後にMac常駐を停止。　〔コードあり: `scripts/noah-collector-daily.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L782)<br>
◐ 2026-11-22　**DockのアイコンはNoah公開ページを開くだけ**　— 旧Mac実行器は別用途として保持。端末セッションの自動発行・認証の迂回はしない。　〔設計書だけ: `docs/services/noah-standalone-launch.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L800)<br>
● 2026-11-22　**最初の実接続先は Agentboard。登録は暗号化キー保管つき**　— Worker で登録・本人別暗号化キー保管・接続時注入。本人照会が通るまで完了にしない。　〔コードあり: `lib/noah-registration-native.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L804)<br>
● 2026-11-22　**登録ボタンで保存・再利用の同意を記録し、停止をサーバーで強制**　— 説明版/時刻/項目を記録。今使える/不足項目は明示スキーマから出し、未接続の候補を利用可能にしない。　〔コードあり: `lib/noah-registered-mcp.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L806)<br>
○ 2026-11-22　**CLI型Agentの実行環境とモデル設定をNoah運営のクラウドに置く**　— 利用者の端末設定を不要に。本人・版・実行上限・停止・Work保存を維持。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L1263)<br>
○ 2026-11-22　**eSIMでNoahクラウドに入り、外部Agentは専用クラウドを選べる**　— 仕事は結果が届くまで永続化して再照合。本人の停止・失効・費用上限を尊重。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L1241)<br>
● 2026-11-22　**登録が必要なAgentもスマホだけで一周テスト**　— 受付制限は再開目安を表示し、期限前の再送をサーバーでも止める。100人の段階試用と疑似試験を区別。　〔コードあり: `lib/noah-user-handshake.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L758)<br>
◐ 2026-11-22　**掲載してるAgentを全部Noah内で使えるようにする**　— 提供元の実行定義を照合してMCP/Spaceへ直接接続。認証必須・停止中などは個別に記録。　〔設計書だけ: `docs/noah/spec-127-live-agent-families.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L751)<br>
● 2026-11-22　**収集Agentの取込・下書き保存を本人に開く**　— 既存のOrigin・owner scope・容量・所有者分離を必須とし、審査・公開・課金には広げない。　〔コードあり: `lib/noah-source-import.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1255)<br>
● 2026-11-22　**公式Memory/Filesystem MCPの固定配布物を追加**　— 記憶とファイルを依頼単位の作業領域へ限定。次の依頼への記憶継承はしない。　〔コードあり: `lib/noah-cloud-contract.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1278)<br>
● 2026-11-21　**「実行中」タブと /noah/activity を追加**　— 受付・実行・停止状態と受領した成果を同じページに表示。架空の進捗率は出さない。　〔コードあり: `scripts/check-noah-domain.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1229)<br>
● 2026-11-21　**/noah/launch を廃止し /noah/activity に統合**　— 「仕事を頼む」から選択・接続・依頼まで。旧URLはAgent指定を保って転送。　〔コードあり: `scripts/check-noah-domain.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1231)<br>
✕ 2026-11-21　**接続画面は Agent選択→Mac接続→仕事依頼の順**　— 未接続時の次の操作と選択Agentの復帰を明示。検証は再実行可能な形に集約。　〔置き換え済み: `line 911`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1227)<br>
◐ 2026-11-21　**Claude の L4〜L9 を残す。Codex の #349 は使わない**　— #350 を土台にする。#349 にしかない成果表示は後で小さく足す。　〔設計書だけ: `docs/noah/mvp-launch.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L869)<br>
● 2026-11-21　**認証の往復で選択を保ち、登録確認から戻れば状態だけ読む**　— 「導線に知性すら感じるもの」。自動の再登録・再依頼や強制移動はしない。受付後は対象の仕事へ直接進む。　〔コードあり: `lib/noah-registered-mcp.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L813)<br>
◐ 2026-11-20 21:57　**最優先：ワンクリック接続、登録で離れさせない、画面をジャックしない**　— 「agent 全部に繋がるようにシステムを開発して」。　〔設計書だけ: `docs/structure/00-overview.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L900)<br>
◐ 2026-11-20　**提案：Agent の本線を専用端末（家）にし、雲に本人専用端末を足す**　— まず本人のMac、次にmiiのHub。契約と上限額は本人の許可の後。　〔設計書だけ: `docs/noah-design.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L888)<br>
◐ 2026-11-20　**提案：Eve が足りない能力の Agent を自分でつなぐ（0クリック）**　— 無料・読取と保存だけ・接続試験済み・専用端末。　〔設計書だけ: `docs/noah-design.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L890)<br>
◐ 2026-11-20　**実データ後の直し その2：道具選択画面、毎時の台帳更新、握手の枠と転送禁止**　— 入力欄で使える道具95.5%。接続先ごとに60秒60回、1人50接続。429で止める。　〔設計書だけ: `docs/noah/spec-85-intake.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L897)<br>
◐ 2026-11-20　**実データに通して直した設計：取り込みは別の表、面は2段など**　— 自動の見本確認は読み取りだけの物。相手の許可の印を「あと1タップ」と書く。　〔設計書だけ: `docs/noah/spec-85-intake.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L893)<br>
● 2026-11-20　**Agentの成果は本人保存と明示同意での運営提供の両方**　— Workを本人の正本、選択した成果だけ別台帳へ。提供目的は品質確認・不具合調査のみ。　〔コードあり: `db/schema.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1195)<br>
◐ 2026-11-20　**範囲の決め：鍵を入れてつなぐ機能は1回でつなぐ task に入れない**　— 1文で頼む仕事は専用 Worker。NOAH\_BROKER\_KEY を置くまで許可の段は「準備が必要」。　〔設計書だけ: `docs/noah/spec-87-tool-agent.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L894)<br>
◐ 2026-11-20　**みんなが Agent を自分の専用端末につなげて使えるようにする**　— PC の前に座ることを前提にしない。　〔設計書だけ: `docs/noah-agent-market-design.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L883)<br>
◐ 2026-11-20　**ローンチの線：スマホだけで選ぶ・接続・頼む・受け取る・切る**　— 相手のサーバーで動く。公式台帳の握手が通る物（約18,000系列）。OAuth・モデル・売り買い・mii は入れない。　〔設計書だけ: `docs/noah/mvp-launch.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L896)<br>
● 2026-11-20　**閲覧・検索と登録支援は会員登録なしで使える**　— 外部Agentが登録情報を要する時は必要項目を入力→確認→登録Agentへ渡す。　〔コードあり: `lib/noah-registration-runtime-server.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1201)<br>
◌ 2026-11-19　**Noah単体ローンチを対応済みAgentに絞り一周させる**　— 作者登録・審査・公開・別account追加・本人Macでの接続/実行/停止。Eve画面は必須にしない。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1191)<br>
◌ 2026-10-07　**SkyをOSと大きく見せ、OSごとベーシックインカム**　— OSごとパッケージとして配る。実際に動いているのはSky。かいやがSkyを作りたかった理由＝ベーシックインカム。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1056)<br>
◌ 2026-09-22　**Sky：開発者が入れるツール・B2Bハブ、OSから分断**　— Stripeのコードのように入れたらハブが使える。OSもSkyも無料公開しデータ回収。パッケージを60万〜150万で売る案。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1042)<br>
◌ 2026-09-15　**器：最終形態はTelegramにしたくない（未確定）**　— Telegram以外のアプリ／アプリではない形／OS。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1016)<br>
◌ 2026-09-15　**目的はオフラインで動くツールのハブ**　— 自動化ツールが回る経済圏を形成。まずオフラインでハブが回るものを作って見せる。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1019)<br>
◌ 2026-09-03　**コンセプト：ものを買うAIとものを売るAI**　— コンセプト：「ものを買うAIとものを売るAI」。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L953)<br>
◌ 2026-09-02　**DORA OS：10個の販売ツールをTelegramで1つに**　— DORA OS（ドラえもん）＝「10個の販売ツールを、Telegramからひとつに」。github k999ln/Mr.。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L948)<br>
