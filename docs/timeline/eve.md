# Eve の仕様の年表

<!-- 手で直さない。`npm run timeline:sync` が data/spec-timeline.json から書き直します。 -->

[年表の入口](README.md)　点 153

## 2026-12

● 2026-12-29 09:06　**avoado.si の総称は Eve**　— エヴァを開くと相談画面を表示する。Noah は Agent 一覧の副画面として残す。　〔コードあり（使える）: `app/web-app-manifests.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L5)　（主な分野: 見た目・ブランド・入口）<br>
│<br>
● 2026-12-29 03:45　**Eve をメインにし、Noah をサブとして残す**　— 相談中も Noah の一覧を開け、一覧の Eve から相談へ戻れる。全員に Eve を最初に表示する（EVE\_HOME=on）。　〔コードあり（使える）: `components/noah-shell.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L10)　（主な分野: 見た目・ブランド・入口）<br>
│<br>
◐ 2026-12-29 03:19　**Eve の読みは「エヴァ」。つづりは Eve のまま**　— 声の合図への追加は作業票 418 の段 2。　〔設計書だけ: `docs/structure/06-naming.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L12)<br>
│<br>
● 2026-12-29　**以前の入口からも Eve を先に開く**　— 行き先を指定せずに /、/os、/noah を開くと Eve の相談から始まる。上部と棚の「Agent一覧」で Noah を開く。　〔コードあり: `lib/os-entry.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L3)<br>
│<br>
● 2026-12-29　**相談欄から共有とSNSの操作を開く**　— 会話を含まないリンクを共有。SNS用の小窓から自分のAgentと投稿の下書きへ進む。　〔コードあり（使える）: `components/eve-social-actions.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1472)<br>
│<br>
● 2026-12-29　**ログイン済みの LLM を鍵の再登録なしで選ぶ**　— 端末の対話式の単発工程は Codex と Claude のログインを確認する。Web の手順づくりでは接続済みの相手を直接選べる。外部送信の許可は別に確認する。　〔コードあり: `scripts/eve-operation.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L7)<br>
│<br>
● 2026-12-29　**エヴァのロゴを全て小文字の「ėṿė」に変更**　— 相談画面の左上と一覧から戻るリンクで、左右の e に上の点、中央の v に下の点を付ける。読みは「エヴァ」。　〔コードあり: `components/noah-shell.tsx, tests/eve-home.test.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L6)<br>
│<br>
● 2026-12-29　**Eve の音声入力で文脈に合う言葉を選ぶ**　— 6言語の書き取りに対応。端末内の Whisper と、前後の文から修正候補を選ぶ Qwen3 を個別に使える。　〔コードあり: `lib/eve-dictation.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L8)<br>
│<br>
● 2026-12-29　**Eve 通常相談の見出しを What do you want? に戻す**　— 日本語設定でも通常相談の見出しを同じ英語表記にし、Agent 作成モードの見出しは維持する。　〔コードあり〕　[出どころ](../structure/07-decisions-from-minutes.md#L2)<br>
│<br>
✕ 2026-12-29　**エヴァのロゴを「Ėṿė」に決定**　— 相談画面と Noah から戻るリンクでは 3 文字に 1 点ずつ付いた「Ėṿė」を使う。読みは「エヴァ」、名称は Eve。　〔置き換え済み: `components/noah-shell.tsx, tests/eve-home.test.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L9)<br>
│<br>
● 2026-12-29　**機能ごとにページを増やさず既存画面で使う**　— 指定の8ページを廃止。作成、用例、資料検索、外部Agentの詳細を関連する操作のそばに収める。　〔コードあり: `services/sky-web/noah-page-routes.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L4)<br>
│<br>
● 2026-12-28 01:29　**Mac の Eve は、Agentモードが入なら設計、切なら Codex へ相談**　— 切の時は毎回の確認の窓を出さない。本人の情報・1日の上限・決まりのファイルの時だけ確かめる。　〔コードあり: `scripts/eve-mac.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L19)<br>
│<br>
◐ 2026-12-27　**承認したインストーラーを Eve が自動で取得する設計**　— 専用の Tool が取得・照合・保存をまとめて進める。手元に同じ物があれば再取得せず、転送と導入は別に扱う。実行は未接続。　〔設計書だけ: `codex/tasks/408-eve-device-download.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L34)<br>
│<br>
◐ 2026-12-27　**Eve の同じ仕事で、工程ごとにモデルを選ぶ**　— GPT・Claude は本人が接続して選んだ工程に限る。無検閲を含む端末内モデルも本人が事前に指定し、拒否を理由に自動で転送しない。　〔設計書だけ: `docs/services/eve-device-download.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L33)<br>
│<br>
● 2026-12-27　**Sky300 の利用条件を参照し、根拠と再確認が必要な候補を分ける**　— 調査台帳から3件まで。実行は含めない。 本人が自分のクラウド Agent に検索を明示した場合だけ条件を添える。90日を超えた確認に再確認を促す。通常の依頼文で明示した場合も対象。本番配備と実モデルでの回答は未確認。　〔コードあり（途中）: `lib/sky300-find.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L31)　（主な分野: 取り入れた外の仕組み）<br>
│<br>
◐ 2026-12-27　**辞書の未実装案を検討し、1,000 人の同時利用と本番を確認する**　— 受付、再操作、本人の成果と実際の配備を別に測る。　〔設計書だけ: `codex/tasks/407-noah-eve-launch.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L35)　（主な分野: つなげる・動かす・クラウド）<br>
│<br>
● 2026-12-27　**年表はコードの有無と利用条件を分ける**　— 設定、途中の作業、既定画面を区別する。利用欄が無い点は使えるか未確認。開発環境の年表生成で検査。　〔コードあり（使える）: `scripts/spec-timeline.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L30)　（主な分野: 進め方・リポジトリの決まり）<br>
│<br>
● 2026-12-26 15:35　**Noah と Eve の新案を発言の先例に照らして審議する**　— 前後の発言・訂正・反対根拠から設計と検証へたどる。1,000 人の同時利用と実際の成果受領は別に測る。　〔コードあり: `scripts/statement-precedents.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L36)　（主な分野: 進め方・リポジトリの決まり）<br>
│<br>
◐ 2026-12-25 17:25　**mii に話した頼みを、近くの Mac の Eve が分担して進める**　— USB でつないだ Mac が受け取る。採用は本体の Enter。外へ送る担当がある計画は、本体から採用しない。　〔設計書だけ: `codex/tasks/383-mii-request-to-mac-team.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L44)　（主な分野: mii・RockstarOS）<br>
│<br>
◐ 2026-12-25 17:25　**登録の決めは変えない**　— 同じ日の 14:53 の決め（登録の役が進める。本人確認の撮影・CAPTCHA・本人だけの売り場は本人）のまま。　〔設計書だけ: `docs/noah/earn-button-20261225.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L42)　（主な分野: 稼ぐ仕組み）<br>
│<br>
● 2026-12-25 17:25　**調べ物で読む場所は、同じ運営者の場所から、本人が選んで足す**　— 条件は 5 つ。ウィキメディアの 3 つを、決まりのファイルに書いた時だけ読む。既定は変えない。法令・論文・補助金は確かめてから（作業票 385）。　〔コードあり: `lib/eve-search-places.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L41)<br>
│<br>
● 2026-12-25 17:25　**絵の仕事を足す。端末の中の絵の口へ、決まった形で頼む**　— 指示文は文章の席が書き、絵はこの端末の絵のモデルが作る。第 1 候補は FLUX.2 klein 4B。偽物の口で試験。本物のモデルでは未確認（作業票 384）。　〔コードあり: `scripts/eve-crew.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L38)<br>
│<br>
● 2026-12-25 17:25　**Codex へ送る回数と量の上限、返事が無かった後の休み**　— 確認なしは 1 日 20 回、送る量は 1 日 200,000 字、返事が無かった後は 10 分休む。本人の情報らしい文字がある時は窓で確認。値は Claude の決め。　〔コードあり: `scripts/eve-rules.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L39)<br>
│<br>
◐ 2026-12-25 17:25　**設計の席の軽さは、比べる道具の結果で決める**　— 作業票 362 の道具で、同じ目標を役割表ごとに設計させて比べる。　〔設計書だけ: `codex/tasks/362-eve-design-seat-trial.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L45)<br>
│<br>
● 2026-12-25 17:25　**端末の中だけで終わる計画でも、採用を自動にしない**　— 設計と採用を分ける決めのまま。書き直しの計画も、採用は本人。　〔コードあり: `scripts/eve-amc.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L43)<br>
│<br>
● 2026-12-25 17:25　**Codex が戻ったら、端末で続けた担当だけを書き直す**　— 続けた担当と、その後ろの担当だけを、新しい下書きで書き直す。前の成果は変えない。採用は本人。　〔コードあり: `scripts/eve-amc.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L40)<br>
│<br>
● 2026-12-25 15:50　**Mac の画面から、設計書を担当に分けて AMC へ渡す**　— 分ける → 分担の表 → 採用 → 進み具合 → 成果。発案。Codex 向けの作業票。　〔コードあり: `scripts/eve-mac-team.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L125)<br>
│<br>
✕ 2026-12-25 15:50　**絵を作る仕事を任せるモデルは未定**　— 同じ日の 17:25 の答えで置き換わった（2026-12-25-eve-2facd4）。絵の仕事は足した。本物の Mac の絵のモデルは作業票 384。　〔置き換え済み: `scripts/eve-crew.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L126)<br>
│<br>
● 2026-12-25 15:50　**イブは設計だけ。工程ごとに合う・安いエンジンへ振り分ける**　— 2026-12-19 の設計を実装する。純粋関数で、同じ入力なら同じ割り当て。無検閲は自動で選ばない。断られた工程は held: content-review にして本人を待つ。　〔コードあり: `lib/eve-engine-router.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L127)<br>
│<br>
● 2026-12-25 15:50　**Eve は端末の中で設計し、仕事の種類ごとに渡す**　— 設計書に書くのは担当ごとの仕事の種類まで。外のモデルへは文章だけを渡すので、承認の画面は出ない。今ある作りの確かめ。役割表を自動の振り分けより先にするのは Claude の案。　〔コードあり: `scripts/eve-team-design.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L124)<br>
│<br>
● 2026-12-25 15:50　**外のモデルを使えない時は、送らずに端末で続ける**　— ネットにつながっていない・ログインを確かめられない・本人の確認が無い時。何も送っていない時だけ。断られた工程は回さない。本物の Mac では未確認（作業票 379）。　〔コードあり: `lib/eve-handoff.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L123)<br>
│<br>
● 2026-12-25 15:50　**決まりを 1 つのファイル（EVE.md）に書く**　— 役割表、Mac の「Codexに渡す」の確認の要否と 1 日の上限、止まった時に続けるか。読むのはプログラム。置くのは本人。手の許可は書けない（委任状が持つ）。　〔コードあり: `lib/eve-rules.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L122)<br>
│<br>
◐ 2026-12-25 14:53　**無検閲のモデルの出す先を、携帯だけの利用者へ広げる**　— 携帯は、通常版でブラウザを測る所から始める。無検閲を携帯で開ける条件は 6 つ。開けるのは本人。　〔設計書だけ: `codex/tasks/368-eve-phone-local-model.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L129)　（主な分野: mii・RockstarOS）<br>
│<br>
● 2026-12-25 14:53　**稼ぐ入口を、会話からボタンに変える**　— 最初の 1 回だけ紙に同意し、2 回目からは 1 つ押す形（形は Claude の案）。聞かずに応募まで送れる売り場は、今の表に 0。紙の読み取りは実装。開始・送信と本番公開は未実施。設定は閉じたまま。　〔コードあり（途中）: `lib/eve-earn-button.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L131)　（主な分野: 稼ぐ仕組み）<br>
│<br>
● 2026-12-25 14:53　**新しいモデルを、公式の口だけで集めて候補の表を作る**　— Hugging Face・GitHub・Hacker News・Zenn・Qiita などの口とフィードを読む。Reddit・Ollama の一覧・X は読まない。モデルを取らず、選ばない。入れるかは、人が測って決める。　〔コードあり: `scripts/eve-model-watch.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L130)<br>
│<br>
◐ 2026-12-25 14:53　**本人の端末で動くモデルを、役割表の「手元の席」に座らせる**　— つなぐ先は 127.0.0.1 だけ。無検閲の席は、本人の同意が要る。Mac に入れてある物を、通常版と比べる。　〔設計書だけ: `codex/tasks/366-eve-local-seat.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L134)<br>
│<br>
◐ 2026-12-25 14:53　**無検閲のモデルを、携帯だけの人まで届ける仕組みを設計する**　— 作る順は、新着モデルの見張り・手元の席・止める物の検査・携帯の 4 つ。利用者へ出す前に、止める物の検査と 18 歳以上の確かめが要る。断られた工程を自動で回さない。　〔設計書だけ: `docs/noah/unfiltered-phone-20261225.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L128)<br>
│<br>
◐ 2026-12-25 14:53　**無検閲でも止める物の既定案は 5 つ**　— 子どもを性的に扱う内容は外せない。検査が動かない時は、無検閲のモデルも動かさない。決めるのは本人。　〔設計書だけ: `codex/tasks/367-unfiltered-stop-check.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L135)　（主な分野: 安全・法律・規約）<br>
│<br>
◐ 2026-12-25 13:38　**広報は X の公式の口で出す。本数と費用の上限はコード**　— 投稿 1 本 0.015 ドル。URL は入れない。公式の口を通さない出し方は作らない。設定は閉じたまま。　〔設計書だけ: `codex/tasks/363-eve-publicity-x.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L138)　（主な分野: 稼ぐ仕組み）<br>
│<br>
● 2026-12-25 13:38　**設計の席を無検閲にするかは、比べてから決める**　— 同じ目標を役割表ごとに設計させ、機械の検査と、作者を隠した人の採点で比べる。　〔コードあり: `scripts/eve-design-trial.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L137)<br>
│<br>
◐ 2026-12-25 13:38　**会社の18の役を、席・コード・Jev・本人に分ける**　— モデルに持たせるのは、考える・書く・案を出す事だけ。起きる・数える・売り場の決まり・合否・お金は持たせない。表は Claude の案で、本人の確認待ち。　〔設計書だけ: `docs/noah/eve-company-roles-20261225.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L136)<br>
│<br>
◐ 2026-12-25 13:38　**会社の目標の設計を、18の役から選ぶ形にする**　— 役ごとの席は表が決める。設計の席は、モデルに持たせる役の中から選ぶ。作業票 362 の結果の後。　〔設計書だけ: `codex/tasks/364-eve-company-seats.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L139)<br>
│<br>
● 2026-12-25 06:23　**応募の採点（案を複数作り、作者を隠して選ぶ）**　— Dove のサーバーの流れにつないだ（作業票 361）。採点者の点は仮説で、証拠は返事と採用の数。割れた時は本人が選ぶ。設定は閉じたまま、本物のモデルではまだ動かしていない。　〔コードあり（設定で閉じている）: `lib/noah-proposal-scoring-run.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L159)　（主な分野: 稼ぐ仕組み）<br>
│<br>
● 2026-12-25　**ほかの人の端末に計算を頼む芯**　— 閉じた芯と偽の相手の試験だけ。設定 EVE\_PEER\_COMPUTE は閉。先に端末の LLM の測定が要る。　〔コードあり: `lib/eve-peer-compute.ts`〕　[出どころ](../../CHANGELOG.md#L100)　（主な分野: みんなの計算・端末の LLM）<br>
│<br>
● 2026-12-25　**携帯やMacを操作しない間も案件の処理を進める**　— 権限と確認がそろった工程だけ自動で進め、ほかの案件を止めない。無人の実取引は接続と検収を待つ。　〔コードあり: `scripts/eve-revenue-unattended.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L163)　（主な分野: 稼ぐ仕組み）<br>
│<br>
● 2026-12-25　**Macの電源を切った時の応募から入金確認まで**　— 本人が選んだクラウド取引で、売り場の許可、仮払い、独立検収、購入者の受領と銀行の着金を別々に照合する。実取引は専用接続の登録待ち。　〔コードあり: `codex/tasks/318-eve-monthly-orders.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1469)　（主な分野: 稼ぐ仕組み）<br>
│<br>
● 2026-12-25　**新着がある時だけ次の仕事を作る**　— 進行中・完了・提案済みの仕事を除き、文章の生成が要る時だけLLMを呼ぶ。　〔コードあり: `lib/eve-next-work.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1467)<br>
│<br>
● 2026-12-25　**端末のモデルの取り込みを、続きから再開・照合する**　— 一部。本物のモデルと実機では未測定。本番にはつないでいない。　〔コードあり: `lib/noah-model-fetch.mjs`〕　[出どころ](../../CHANGELOG.md#L100)<br>
│<br>
● 2026-12-25　**Agentモードで設計する**　— 目的から渡す物、手順、成果と合格条件をまとめる。Macでの端末内設計は同意済みのモデルを選ぶ。　〔コードあり: `components/noah-engineering-eve.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L168)<br>
│<br>
● 2026-12-25　**通信が無い間に、外へ送る物をためる箱**　— 一部。芯と画面の 1 行だけ。実際の送信にはつないでいない。　〔コードあり: `lib/eve-offline-outbox.ts`〕　[出どころ](../../CHANGELOG.md#L100)<br>
│<br>
● 2026-12-25　**MacのEveでAgentを設計し、別のLLMに渡す**　— 端末内で設計し、本人が修正した設計書と合格条件をそのまま引き継ぐ。　〔コードあり: `scripts/eve-mac.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1470)<br>
│<br>
● 2026-12-25　**次の仕事を作るAgent**　— 新着と前回の成果から、重複しない仕事を提案する設計例をホームから開く。　〔コードあり: `lib/noah-engineering-eve.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L167)<br>
│<br>
● 2026-12-25　**Eve の相談で作った文に、渡した資料の出どころを付ける**　— 初めに付けた形を見せ、外してから出せる。仕事の成果の頁には、つないでいない。　〔コードあり: `lib/eve-sourced-draft.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L93)<br>
│<br>
● 2026-12-25　**設計をQwenへ引き継ぐ**　— Macの設計で許可済みのCodex・Claudeが無応答なら端末内に一度引き継ぐ。Webでは本人が設計だけ切り替える。　〔コードあり: `scripts/eve-operation.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L166)<br>
│<br>
● 2026-12-25　**Eve が作った Agent の成績を、Jev が判定できた 1 回だけ残す**　— 仮の決め。成績と名義に 1 行ずつ。設定 EVE\_BUILD\_RESULTS は閉。本番の表は未適用。　〔コードあり: `lib/eve-build-results.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L92)<br>
│<br>
◐ 2026-12-25　**「まず Eve で作る」は、急ぎの修理と Eve 自身の直しを除く**　— 仮の決め。　〔設計書だけ: `docs/services/agent-engineering-rules.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L109)<br>
│<br>
● 2026-12-25　**合う Agent が無い負は、Eve が作って届ける**　— コードはある。設定 EVE\_NEED\_BUILDER は閉。本番の表は未適用。確かめた型は 2 人目から使う。本物のクラウドでは未確認。　〔コードあり: `lib/eve-need-builder.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L86)<br>
│<br>
● 2026-12-25　**Sky300でサービスの利用条件を比べる**　— 300件の調査台帳から最大3件をEveに渡す。PC用のSky MCP接続で24件のデータや仕様を使う。 確かめられていない行を呼べない守りと試験がある。未確認の 154 件は残る。クラウド側の検索は、まだ無い。 12月27日にクラウド用の照会を追加（2026-12-27-external-9cf352）。本番での照会は未確認。　〔コードあり（途中）: `toolkits/sky-mcp-connector/sky300/tools.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L164)　（主な分野: 取り入れた外の仕組み）<br>
│<br>
● 2026-12-25　**端末の Eve で、続けて仕事を作る Agent を設計して引き継ぐ**　— 設計と成果の不足から次の一件を選ぶ。テスト例が必要な時だけ端末の LLM を使う。　〔コードあり（途中）: `scripts/eve-progress.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1471)<br>
│<br>
● 2026-12-24 15:09　**Dove を先に作る（応募は本人の Mac から 1 件ずつ）**　— 募集を読む → 門 → 暗号の箱 → 本人の Mac が 1 回だけ送る → 結果を Agent へ。設定は閉じたまま。　〔コードあり: `docs/services/noah-dove.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L174)　（主な分野: 稼ぐ仕組み）<br>
│<br>
● 2026-12-24 13:17　**Web版のEveで仕事ごとにモデルを選ぶ**　— 役割表で、設計・手順づくり・実行のモデルを別々に選ぶ。Qwen 3.8 27Bは本人が選んだ時だけ使う。　〔コードあり: `components/eve-role-table.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L171)<br>
│<br>
● 2026-12-24 02:11　**役割表で使うのはQwenとほかのモデル**　— 役割分担の仕組みだけを入れ、Claudeは割り当てない。端末に入れたモデルを仕事の種類ごとに選ぶ。　〔コードあり: `lib/eve-crew.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L185)<br>
│<br>
● 2026-12-23 23:33　**役割表で頭脳を切り替える**　— 設計・コード・文章・検索・雑用を、本人が選ぶ役割表で別々のモデルに任せる。断られた工程は別のモデルへ回さない。　〔コードあり: `lib/eve-crew.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L186)<br>
│<br>
● 2026-12-22 17:05　**iPhoneで声をかけてDJIマイクの録音を始める・終える**　— 選んだ入力で日本語の合図を待ち、録音と認識できた文字をアプリ内に保存する。DJI実機は未確認。　〔コードあり: `toolkits/eve-voice-ios/App/Recorder.swift`〕　[出どころ](../structure/07-decisions-from-minutes.md#L190)<br>
│<br>
● 2026-12-22　**Eveで制作と学習を分担し、モデルの条件を比較する**　— 端末内で設計、読み上げ、事前確認を行う。miiの距離計とeSIMは保存済みの記録で試験する。　〔コードあり: `lib/eve-workshop.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L187)<br>
│<br>
● 2026-12-21 03:03　**一つのAgentを一社として成果と稼働をタイムラインで見る**　— 目標に応じてEveが社内の担当を編成する。公開版・自分の依頼・端末の検査結果を分け、やり直しを新しい依頼に数えない。　〔コードあり: `components/noah-company-timeline.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L197)　（主な分野: Noah の棚・検索・集める仕組み）<br>
│<br>
● 2026-12-21　**RockstarOSの自社ビルドをZwordで比較する**　— Spiderは未解析範囲を報告し、Eveが変更候補と再試験を説明する。　〔コードあり: `scripts/rockstar-zword.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L195)　（主な分野: mii・RockstarOS）<br>
│<br>
● 2026-12-21　**実利益からAgentの提案と制作手順を選ぶ**　— 同条件の案件で着金と確定直接費、失注を比較し、新規の仕事だけに反映する。根拠の撤回と赤字で標準版に戻す。　〔コードあり: `scripts/eve-revenue-feedback.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L191)　（主な分野: 稼ぐ仕組み）<br>
│<br>
● 2026-12-21　**Noahの依頼を画面を閉じても続け、保存した成果を検査する**　— 仕事の版と送信権限を照合し、巡回で次の工程を引き継ぐ。　〔コードあり: `lib/noah-package-worker.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L193)　（主な分野: つなげる・動かす・クラウド）<br>
│<br>
● 2026-12-19 16:29　**目標から分担を設計し、制作工程ごとにモデルを選ぶ**　— 端末内の候補を調べ、設計・抽出・提案などの工程ごとにモデルと選択理由を計画に残す。　〔コードあり: `scripts/eve-team-design.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L198)<br>
│<br>
● 2026-12-19 16:23　**Eve言語で子Agentを作って成果を渡す**　— 同じスキームから別の目標を持つ担当を作れるようにする。確認済みの仕事を保って、不足した担当だけに修正を求める。　〔コードあり: `lib/eve-team.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L199)<br>
│<br>
● 2026-12-19 16:10　**Eve言語とAMCを接続する**　— AMCが表の全行を照合し、残りの試行枠で差し戻す。停止後は結果を照合して同じ依頼を再開する。　〔コードあり: `scripts/eve-amc.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L200)<br>
│<br>
● 2026-12-19 16:09　**日本語の指示から端末内でAgentを設計する**　— 本人が準備したモデルを設計時と実行時に選び、Eve言語の案を確認してから表を照合する。　〔コードあり: `scripts/eve-language-local.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L201)<br>
│<br>
● 2026-12-19 15:54　**Agentエンジニアリングに特化したEve言語を作る**　— 必要な項目と担当を宣言し、根拠と異なる回答を除いて上限内で手順を組み直す。構造化した資料で試作する。　〔コードあり: `lib/eve-language.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L202)<br>
│<br>
● 2026-12-19 02:27　**話した人を声で見分けて、その人の保存先と履歴へ振り分ける**　— Cardputer と Mac の Eve。迷ったら名前に「？」を付けて聞き返す。見分けは承認・支払・署名・鍵に使わない。Wi-Fi は在室の候補を減らすだけ。クラウドの記憶へのつなぎは次の段。　〔コードあり: `systems/rock-star-os/targets/avocado-mini/noah-lite/eve_household.py`〕　[出どころ](../structure/07-decisions-from-minutes.md#L158)<br>
│<br>
● 2026-12-19　**Eve の作成工程ごとに推論先を選ぶ**　— 調査・実装・軽い処理を分け、個人データを扱う工程は端末内に置く。 工程ごとの振り分けはある。個人データの工程を必ず端末に置く決まりは、この file では確かめられない。　〔コードあり（途中）: `lib/eve-engine-router.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L144)<br>
│<br>
● 2026-12-19　**Eveの相談で決めた設計をMacで試す**　— 最新の設計と例題で回答を比較し、全例の語句条件に合うモデルがあれば本人用ZIPを作る。登録と検収は別に行う。　〔コードあり: `scripts/eve-conversation-trial.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L203)<br>
│<br>
● 2026-12-18　**登録Agentとオフラインでの開発**　— 本人が許可した項目で、この Mac だけで作者登録や外部向けの下書きを準備。開発Agentは状態だけを受け取る。　〔コードあり: `scripts/noah-registration-local.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L207)<br>
│<br>
● 2026-12-18　**操作ごとに推論先を選ぶ**　— Mac の制作担当が許可、工程、モデルの版と利用可否から推論先を選ぶ。　〔コードあり: `lib/eve-operation-model.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L216)<br>
│<br>
◐ 2026-12-18　**Noah に統合した Sky の範囲を明記する**　— Eve・Noah の入口と、内部の接続・依頼・保存・検査を区別する。画面が一つでも許可は引き継がない。　〔設計書だけ: `docs/structure/04-eve-noa-amc-sky.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L214)　（主な分野: つなげる・動かす・クラウド）<br>
│<br>
◐ 2026-12-15　**Eve の作成画面を三つの案で比較する**　— 計器・遺伝子・一点集中の見本 3 つを 1 枚に並べ、本人が 1 つ選ぶ。選ぶまで、製品の型・トラ・見出しは変えない。　〔設計書だけ: `codex/tasks/371-eve-create-screen.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L151)<br>
│<br>
● 2026-12-14 03:52　**仕事を取ってくる Agent を完全自動にする（Dove）**　— 外へ出す操作は手だけ。門 8 条件。自動が初期値。指示書 160 の問い 5 は閉じる。作業票 293・294・296。　〔コードあり: `docs/noah/dove-and-registration-20261214.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L249)　（主な分野: 稼ぐ仕組み）<br>
│<br>
● 2026-12-14 03:52　**Eve が、手を持つ Agent を作れるようにする**　— 返事の最後の use: を、AMC が門に通して実行。結果は出来事で戻る。作業票 293・296。 コード・表・画面・試験がある。設定は閉じている。本番の表 0094・0095 は、作業票 328 の照合待ち。　〔コードあり: `lib/noah-hands.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L251)<br>
│<br>
● 2026-12-14 03:52　**会社は、まず Eve で作る。Eve の精度を 4 つの数で出す**　— 作れなかった時は「Eve の穴」を記録。作業票 295。 精度の表と決まりは main にある（PR #368）。設定 EVE\_BUILD\_RECORD は閉。　〔コードあり: `lib/eve-build-record.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L251)<br>
│<br>
● 2026-12-14　**登録情報 Agent で、仕事の発見・Agent の生成・実行・改善を繰り返す**　— 本人が止めるまで繰り返す。作業票 275 の続き。　〔コードあり: `scripts/eve-revenue-loop.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L235)　（主な分野: 稼ぐ仕組み）<br>
│<br>
● 2026-12-14　**収益案件の探索・試作・改善を、Noah のクラウドで止めるまで繰り返す**　— Mac を閉じても止まらない。作業票 275 の続き。　〔コードあり: `lib/eve-revenue-cloud.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L232)　（主な分野: 稼ぐ仕組み）<br>
│<br>
● 2026-12-14　**タイムラインのLLMタブへ直接移動**　— すべての右にLLMを追加し、Eveから候補一覧の先頭へ移動する。　〔コードあり: `components/noah-pin-home.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L255)<br>
│<br>
● 2026-12-14　**LLMの重複一覧を外す**　— カードで接続を確認し、利用可能なモデルはLLMタブを押して選ぶ。　〔コードあり: `components/noah-timeline-models.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L234)<br>
│<br>
● 2026-12-14　**LLMタイムラインからBuildへ戻る**　— モデルを繋ぐで候補を開き、選んだモデルを元の相談・設計案に引き継ぐ。　〔コードあり: `components/noah-timeline-models.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L258)<br>
│<br>
● 2026-12-13 18:54　**Eve の姿: 朱色の糸であやとりをして Agent を組む人**　— 「あとeveのキャラ考えて」。11-25 の「金と銀の間ぐらいの髪色で、女の子」を土台にした Claude の案。 仮の決めとして使っている。製品の絵はドット絵。　〔コードあり: `components/noah-home-mascots.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L314)<br>
│<br>
○ 2026-12-13 18:54　**Eve の糸の動き: 工程で糸の形が変わり、できた時にたまごからキャラクターが出る**　— Claude の案。本人が Eve の絵を選んだ時だけ、製品に入れる。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L314)<br>
│<br>
● 2026-12-13　**入力欄の「＋」からビルド用LLMを選ぶ**　— 選んだモデルは会話の設計案に引き継ぎ、案ごとに変更できる。　〔コードあり: `components/noah-engineering-eve.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L324)<br>
│<br>
● 2026-12-13　**自分用Agentのビルドにビルド用LLMの例題選定をつなぐ**　— 「開発して」。自分用Agentの通常ビルドに、12月8日に決めたビルド用LLMの例題による選定をつなぐ。　〔コードあり: `lib/eve-build-example.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L322)<br>
│<br>
● 2026-12-11 17:59　**集めたデータを使うのは Eve の中で、開発のため**　— 作る前に困りごとの表を引き、消えた道があれば先に出す。日常利用は無料。設定 NOAH\_OPEN\_DATA は閉。　〔コードあり: `lib/noah-open-data.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L79)<br>
│<br>
● 2026-12-11 13:35　**集めたデータは、無料で出す**　— 同意した困りごとの記録を、3 人以上（候補）の行にまとめて、無料で見せる。本番の表は未適用。設定 NOAH\_OPEN\_DATA は閉。　〔コードあり: `lib/noah-open-data.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L78)　（主な分野: Noah の棚・検索・集める仕組み）<br>
│<br>
◐ 2026-12-11 04:02　**棚の台帳は月ごと1ファイル。自分用Agentの値段等は検収の仕組みまで動かない**　— 棚の30日の数は検収の結果がある件だけ。task 249（Opus）。　〔設計書だけ: `docs/noah/model-shelf-wiring-20261211.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L339)<br>
│<br>
● 2026-12-11 04:02　**モデルの棚を、Agentが依頼のたびに使う「つなげるLLM」へつなぐ**　— 設定 EVE\_SHELF\_SELECT は既定で閉。「例題に通った」は10問全部。掲載の契約は入金の記録の番号が要る。ビルド用LLMは変えない。　〔コードあり: `lib/eve-shelf-select.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L339)<br>
│<br>
● 2026-12-11 03:41　**広告枠の優先は設定で外せない。出し方の文は変えない**　— 利用者に「優先を使わない」切替は出さない。選んだ理由の「広告枠」1行は残す。　〔コードあり: `lib/eve-shelf-select.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L356)<br>
│<br>
✕ 2026-12-11 03:06　**掲載料を払った提供元をEveの自動選択でも優先（初版）**　— 通り・品質と実費が同じ幅の中だけで効かせ、理由に「広告枠」と出す。　〔置き換え済み: `lib/eve-shelf-select.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L354)<br>
│<br>
● 2026-12-11 03:06　**専門家を最初に出す工程は抽出・分類・整形の全部**　— 学習の入口は検収に通った記録だけ。設定は全部既定で閉。 設定は閉。中身（測った数字・契約・記録）は 0。　〔コードあり: `lib/eve-step-price.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L354)<br>
│<br>
● 2026-12-11 03:06　**他社LLMの掲載料は月30万・50万・100万円の3段**　— モデルの棚の設計書 0.1 の答え。 設定は閉。中身（測った数字・契約・記録）は 0。　〔コードあり: `lib/eve-model-shelf.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L354)<br>
│<br>
● 2026-12-11　**データは使い方まで計算して、やさしく教える**　— 生の表より先に「こう使えます」の文を出し、詳細から Eve の開発へ進めるようにする。設定 NOAH\_OPEN\_DATA は閉。　〔コードあり: `lib/noah-open-data.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L80)　（主な分野: Agent の詳細（ディテール））<br>
│<br>
● 2026-12-10　**足りない「役割×分野」のマス(95)だけをEveが作る**　— 作る順は埋まると道が完成する人の多さ。設計図は端末で過去の負に当てて動く時を決める。spec-177。　〔コードあり: `lib/eve-need-replay.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1436)<br>
│<br>
◐ 2026-12-10　**発明案「冷える道（三態と償還）」は提案であり決定ではない**　— 設計に入れるか、返す量、節約の分け方は本人が決める。　〔設計書だけ: `docs/eve-cooling-proposal-20261210.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1438)<br>
│<br>
◐ 2026-12-09　**分野ごとの小さな専門家(LoRA)をEveが振り分ける群れを研究用に試作**　— 自信が低い問いだけ大きいモデルへ。本番にはつながず EVE\_SWARM は閉じたまま。　〔設計書だけ: `docs/eve-swarm-design.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1434)<br>
│<br>
◌ 2026-12-08　**Eve は「agent の build.ai」。一番合う LLM をつないでビルド**　— 会話だけに残っていた決定。2026-12-13 に記録へ足した。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L318)<br>
│<br>
○ 2026-12-08　**相談履歴をブラウザー外へ保存するかは未決**　— それまで別端末で相談を続ける機能は作らない。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L364)<br>
│<br>
◐ 2026-12-08　**Eve がどんな端末にもつながる（task 194）**　— 6つの段。LLMは予算内で例題に通る一番小さいモデル。指定があれば勝つ。　〔設計書だけ: `docs/services/eve-any-device.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L364)<br>
│<br>
○ 2026-12-05　**Eveの相談は「Eve」から開く。旧相談リンクは引き継ぐ**　— Agent管理にある旧相談リンクでは同じ相談をEveに引き継ぐ。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L458)<br>
│<br>
● 2026-12-05　**Eveで自分用Agentを作るとき、成果に合わせLLMを自動選択**　— 相談で決めた成果に合わせてLLMを自動で選び、保存した選定を実行に使う。　〔コードあり: `lib/eve-build-model-select.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L452)<br>
│<br>
● 2026-12-05　**Eveのビルド入口をトラ・音声文章入力・相談例にする**　— 作る・つなぐ・試す・載せるは作成後の導線へ。ビルド用LLMは自動選択が初期値。　〔コードあり: `components/noah-engineering-eve.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L404)<br>
│<br>
● 2026-12-05　**Eve の「学ぶ」の位置に「開発中のAgent」を置く**　— 設計案と登録下書きを一か所で再開。最初の見出しは「what do u want？」。ヘッダーの共通検索は外す。　〔コードあり: `components/noah-eve-development.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L390)<br>
│<br>
○ 2026-12-05　**スマホでEveに相談し、自分用Agentを作って再依頼までつなぐ**　— 成果をNoahで受け取り、同じ版に別の入力で再依頼するまで公開フロントとバックエンドにつなぐ。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L491)<br>
│<br>
◐ 2026-12-05　**Noahホームから接続したLLMをEveのビルドで使う**　— 手始めにMac内Ollama接続で準備済みの文章モデルを選定に加える。　〔設計書だけ: `docs/services/noah-agent-upload.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L433)<br>
│<br>
● 2026-12-05　**Noah右上の「Eve」から新しい設計相談を開く**　— トラと入力欄のある画面。保存済みの相談は履歴から再開できる。　〔コードあり: `components/noah-engineering-eve.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L399)<br>
│<br>
● 2026-12-05　**Agentの内容で自動選定するLLMはEveのビルド用**　— 作るAgentの内容に応じて自動選定するLLMは、EveがAgentをビルドする作業に使う。　〔コードあり: `lib/eve-build-model-select.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L443)<br>
│<br>
● 2026-12-05　**Eveの「設計を読み込む」は文章の貼り付けにも対応**　— 設計案に整理し、入力・成果・手順・合格条件を表示。作成は別の操作。　〔コードあり: `components/noah-engineering-eve.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L429)<br>
│<br>
● 2026-12-04 06:00　**困りごとの口は、確信が高い時だけ自分で選ぶ**　— 部品カードが言葉の半分以上を受け止め、漢字1字でない時だけ。違えば近い部品と「どれも違う」を並べて聞く。　〔コードあり: `lib/eve-pain-intake.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L526)<br>
│<br>
● 2026-12-04　**エージェントエンジニアリングの決まり（8項目）**　— スキームは選択器の出力・証拠3種・MVP・新しさ・作者の分を20/70/10に分ける・Eve は次の候補を作ってよい等。　〔コードあり: `lib/eve-agent-ecosystem.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L520)<br>
│<br>
● 2026-12-03　**Agent Engineering を Eve の機能として決めた**　— Agentごとの仕事・入出力・合格条件を設計し、既存LLMから候補を選んで Noah 用の Agent を生成する。　〔コードあり: `lib/eve-agent-engineering.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L530)<br>
│<br>
● 2026-12-02　**既存AgentのURL・コード・ファイルをEveに渡して掲載申請へ**　— 原本保存・検査・リファクタ・差分確認から申請へ。URLだけで相手のコードは変えない。　〔コードあり: `lib/noah-agent-upload.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L538)<br>

## 2026-11

○ 2026-11-29　**Eveの公開工程で無料・有料を選び、審査後の価格・販売管理も同じ工程から**　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L1417)<br>
│<br>
◐ 2026-11-28　**Eveの核は「Agent ＝ スキーム × 目標」**　— 二要素の意味と組み合わせの成立条件、設計・実行・検収の判定は eve-si.md に記す。　〔設計書だけ: `docs/services/eve-si.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1386)<br>
│<br>
◐ 2026-11-28　**Eveで作るAgentは工程に合うモデルを自動選択し、利用者も指定可**　— Noahは収集元・目的・抽出根拠を記録。agent-models-and-data.md に記す。　〔設計書だけ: `docs/noah/agent-models-and-data.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1390)<br>
│<br>
● 2026-11-27　**Eveの開発相談はクラウドで計算し履歴は端末のIndexedDBだけ**　— Work・実行器DOに新しい会話本文を蓄積しない。設計案だけをAgent下書きへ保存できる。　〔コードあり: `components/noah-engineering-eve.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1373)<br>
│<br>
◐ 2026-11-26　**eve.siの共通ツール・試験環境の負担者は考え中**　— 原資・料率は未決。　〔設計書だけ: `docs/noah/agent-fund-trial.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L619)<br>
│<br>
● 2026-11-25 15:11　**Eveの最初の1本はA8.net×ブログ×ロリポップ**　— 部品6つはEveが作る。実行役は本人の番で止まる。台帳は公式の頁だけ。　〔コードあり: `scripts/eve-run.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L666)<br>
│<br>
◐ 2026-11-25　**Eveは稼ぐAgentを作る。目的から仕組みを組む**　— 例は「10kg痩せたい」。姿は金と銀の間の髪色の女の子。ナギとナミの案は未決。　〔設計書だけ: `docs/services/eve-si.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L662)<br>
│<br>
● 2026-11-24 19:23　**Eveの最初の1本は運用中のレントラックス。部品はEveが作る**　— 規約を読む等はEveが部品を作り判定。工程は能力research.termsに分ける。　〔コードあり: `lib/eve-part-terms.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L667)<br>
│<br>
● 2026-11-24 13:54　**エージェントエンジニアリングは目的型と収益型の 2 型**　— 2 つの型は本人の決定。コード識別子（smith・noa）と API は変えない。　〔コードあり: `lib/noah-i18n-engineering-eve.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L680)<br>
│<br>
◐ 2026-11-24 13:54　**見本の仕事を提供元へ 1 回ずつ送ってよい**　— 能力を確かめる見本の仕事を、候補の提供元へ 1 回ずつ送る。呼び直さない。　〔設計書だけ: `docs/services/eve-si.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L680)<br>
│<br>
◐ 2026-11-24 13:54　**つなぐ役は Noa から Eve にまとめる**　— 内部の接続の組み立ても Eve が持つ。AMC と Jev は分けたまま。Eve は自分が作った組み合わせを合格にしない。　〔設計書だけ: `docs/services/eve-si.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L680)<br>
│<br>
● 2026-11-24　**どう作っても同じ組み合わせファイル eve-combination/1**　— 手書き・自動探索・Eveに話す、のどれでも同じ検査と試運転を通す。　〔コードあり: `app/api/eve/combinations/route.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L700)<br>
│<br>
◐ 2026-11-24　**エージェントエンジニアリングは Eve と人の両方がやる**　— Eve（自動）と人（Eveを道具に使う）の両方。　〔設計書だけ: `docs/services/eve-si.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L699)<br>
│<br>
✕ 2026-11-24　**内部は Noa が接続を組み立てる（のちに取消）**　— 公開の相談・接続案内をEveにまとめ、内部ではNoa・AMC・Jev。11-24 13:54 の回答で Noa の部分を取り消し。　〔置き換え済み〕　[出どころ](../structure/07-decisions-from-minutes.md#L697)<br>
│<br>
◐ 2026-11-24　**エージェントエンジニアリングの定義と最初の 1 本**　— 出力を別エージェントの入力につなぎ外部の入金の記録が出る流れ。最初は「金融以外の紹介×登録済みブログ」。　〔設計書だけ: `docs/services/eve-si.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L700)<br>
│<br>
● 2026-11-24　**ストアの Eve は設計相談を無料クラウドで受ける**　— モデルが返した担当と受け渡しを本人のWorkに保存。相談はモデル1回、Agent実行・道具使用は0件。　〔コードあり: `components/noah-engineering-eve.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L691)<br>
│<br>
● 2026-11-24　**作者向け入口を「Agentエンジニアリング」にまとめる**　— Eveを置き、自作・外部接続・動作確認・掲載申請を同じ作業場所から進める。　〔コードあり: `components/noah-engineering-eve.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L704)<br>
│<br>
◐ 2026-11-24　**eve.si は Eve と同じ物。名前は Eve の 1 つ**　— 外から見える名前は Eve だけ。　〔設計書だけ: `docs/services/eve-si.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L700)<br>
│<br>
● 2026-11-24　**ストアの入口から Agentエンジニアリング画面へ**　— 同じ作者画面で相談文を入力し、組み合わせの提案を読み、自作・外部接続・試行・掲載を選べる。　〔コードあり: `components/noah-engineering-eve.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L697)<br>
│<br>
● 2026-11-24　**Noahストアから Eve に相談し返事を同じ画面で読む**　— 作りたいAgentをEveに相談し、返事を同じ画面で読める。　〔コードあり: `components/noah-engineering-eve.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L702)<br>
│<br>
◐ 2026-11-24　**組み合わせは需要の台帳から逆算し見込み利益で並べる**　— 稼ぎ方の型470通りへの当てはめと型に無い発見。見込みの利益＝売れる見込み×単価−実費−手間。　〔設計書だけ: `docs/services/eve-si.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L699)<br>
│<br>
● 2026-11-24　**目的型は用途で、収益型は成果地点で成立**　— 成果承認と実入金を別に記録。Eveは目的または成果地点と条件・確認方法を組み合わせ案に示す。　〔コードあり: `lib/noah-i18n-engineering-eve.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L689)<br>
│<br>
◐ 2026-11-24　**つなぐ役を Noa から Eve にまとめる（回答 ⑧）**　— 「中のEve→Noa→AMC→Jevは変えない」を上書き。作った組み合わせの合格は Jev が出す。　〔設計書だけ: `docs/services/eve-si.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L699)<br>
│<br>
◌ 2026-11-04　**Eve は日々の依頼、Noah は繰り返す担当Agentの作成・変更**　— miiのヨガは設計例で発売順の決定ではない。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L858)<br>
│<br>
◌ 2026-11-04　**作者は Eve にビルドを任せ、Noah から自分の端末に追加する**　— 旧「NoahがAgentを構成する」記録より優先。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L852)<br>
│<br>
◌ 2026-11-04　**Noah で探して追加し、Eve で実行。Agent の自作は Noah の操作**　— 成果編集・選択共有までを設計04の主導線に合わせる。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L856)<br>
│<br>
◌ 2026-11-02　**NoahでEveを使うAgentを作り、使用量を見えるようにする**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L864)<br>

## 2026-10

◌ 2026-10-10　**Instagramでbot10個が別商品を宣伝（実は全部自社）**　— 自我を持たせる（クソリプ担当、成人担当）。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1067)<br>
│<br>
◌ 2026-10-10　**ジェニファーが最上位、下に3人**　— データ許可はジェニファー。下：プロジェクト管理・データ管理・データ探索。Grok風の仕組みを真似る。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1084)<br>
│<br>
◌ 2026-10-07　**一つの作業に専用ボットを作り続けさせる（AMC）**　— AMC＝アボカドマネジメントシステム。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1053)<br>

## 2026-09

◌ 2026-09-12　**17人分のAIエージェントを作った（1案件最大4人）**　— プロジェクトごとに分け、「全ライフマネージャー」と表現。トークンが残る限り動作。リサーチはLuna。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L980)<br>
│<br>
◌ 2026-09-08　**Rockstar周りのIDと「17ことっとくBot」**　— Rockstar周りのID（✓）。「17ことっとくBot」。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L962)<br>
[年表の入口](README.md)　点 154
● 2026-12-29 09:06　**avoado.si の総称は Eve**　— エヴァを開くと相談画面を表示する。Noah は Agent 一覧の副画面として残す。　〔コードあり（使える）: `app/web-app-manifests.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L6)　（主な分野: 見た目・ブランド・入口）<br>
● 2026-12-29 03:45　**Eve をメインにし、Noah をサブとして残す**　— 相談中も Noah の一覧を開け、一覧の Eve から相談へ戻れる。全員に Eve を最初に表示する（EVE\_HOME=on）。　〔コードあり（使える）: `components/noah-shell.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L11)　（主な分野: 見た目・ブランド・入口）<br>
◐ 2026-12-29 03:19　**Eve の読みは「エヴァ」。つづりは Eve のまま**　— 声の合図への追加は作業票 418 の段 2。　〔設計書だけ: `docs/structure/06-naming.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L13)<br>
● 2026-12-29　**以前の入口からも Eve を先に開く**　— 行き先を指定せずに /、/os、/noah を開くと Eve の相談から始まる。上部と棚の「Agent一覧」で Noah を開く。　〔コードあり: `lib/os-entry.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L4)<br>
● 2026-12-29　**相談欄から共有とSNSの操作を開く**　— 会話を含まないリンクを共有。SNS用の小窓から自分のAgentと投稿の下書きへ進む。　〔コードあり（使える）: `components/eve-social-actions.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1473)<br>
● 2026-12-29　**ログイン済みの LLM を鍵の再登録なしで選ぶ**　— 端末の対話式の単発工程は Codex と Claude のログインを確認する。Web の手順づくりでは接続済みの相手を直接選べる。外部送信の許可は別に確認する。　〔コードあり: `scripts/eve-operation.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L8)<br>
✕ 2026-12-29　**アボカドロゴから主要画面へ**　— Eve画面右上のアボカドロゴから全画面メニューを開き、主要画面へ移動する。移動後はEveへ戻れる。　〔置き換え済み: `components/noah-shell.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L2)<br>
● 2026-12-29　**エヴァのロゴを全て小文字の「ėṿė」に変更**　— 相談画面の左上と一覧から戻るリンクで、左右の e に上の点、中央の v に下の点を付ける。読みは「エヴァ」。　〔コードあり: `components/noah-shell.tsx, tests/eve-home.test.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L7)<br>
● 2026-12-29　**Eve の音声入力で文脈に合う言葉を選ぶ**　— 6言語の書き取りに対応。端末内の Whisper と、前後の文から修正候補を選ぶ Qwen3 を個別に使える。　〔コードあり: `lib/eve-dictation.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L9)<br>
● 2026-12-29　**アボカドロゴから横ナビを出しKに切り替える**　— ポインターを重ねると主要画面の横ナビが滑り出て、ロゴがKに切り替わる。スマホではタップで開く。　〔コードあり（途中）: `components/noah-shell.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L3)<br>
✕ 2026-12-29　**エヴァのロゴを「Ėṿė」に決定**　— 相談画面と Noah から戻るリンクでは 3 文字に 1 点ずつ付いた「Ėṿė」を使う。読みは「エヴァ」、名称は Eve。　〔置き換え済み: `components/noah-shell.tsx, tests/eve-home.test.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L10)<br>
● 2026-12-29　**機能ごとにページを増やさず既存画面で使う**　— 指定の8ページを廃止。作成、用例、資料検索、外部Agentの詳細を関連する操作のそばに収める。　〔コードあり: `services/sky-web/noah-page-routes.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L5)<br>
● 2026-12-28 01:29　**Mac の Eve は、Agentモードが入なら設計、切なら Codex へ相談**　— 切の時は毎回の確認の窓を出さない。本人の情報・1日の上限・決まりのファイルの時だけ確かめる。　〔コードあり: `scripts/eve-mac.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L20)<br>
◐ 2026-12-27　**承認したインストーラーを Eve が自動で取得する設計**　— 専用の Tool が取得・照合・保存をまとめて進める。手元に同じ物があれば再取得せず、転送と導入は別に扱う。実行は未接続。　〔設計書だけ: `codex/tasks/408-eve-device-download.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L35)<br>
◐ 2026-12-27　**Eve の同じ仕事で、工程ごとにモデルを選ぶ**　— GPT・Claude は本人が接続して選んだ工程に限る。無検閲を含む端末内モデルも本人が事前に指定し、拒否を理由に自動で転送しない。　〔設計書だけ: `docs/services/eve-device-download.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L34)<br>
● 2026-12-27　**Sky300 の利用条件を参照し、根拠と再確認が必要な候補を分ける**　— 調査台帳から3件まで。実行は含めない。 本人が自分のクラウド Agent に検索を明示した場合だけ条件を添える。90日を超えた確認に再確認を促す。通常の依頼文で明示した場合も対象。本番配備と実モデルでの回答は未確認。　〔コードあり（途中）: `lib/sky300-find.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L32)　（主な分野: 取り入れた外の仕組み）<br>
◐ 2026-12-27　**辞書の未実装案を検討し、1,000 人の同時利用と本番を確認する**　— 受付、再操作、本人の成果と実際の配備を別に測る。　〔設計書だけ: `codex/tasks/407-noah-eve-launch.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L36)　（主な分野: つなげる・動かす・クラウド）<br>
● 2026-12-27　**年表はコードの有無と利用条件を分ける**　— 設定、途中の作業、既定画面を区別する。利用欄が無い点は使えるか未確認。開発環境の年表生成で検査。　〔コードあり（使える）: `scripts/spec-timeline.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L31)　（主な分野: 進め方・リポジトリの決まり）<br>
● 2026-12-26 15:35　**Noah と Eve の新案を発言の先例に照らして審議する**　— 前後の発言・訂正・反対根拠から設計と検証へたどる。1,000 人の同時利用と実際の成果受領は別に測る。　〔コードあり: `scripts/statement-precedents.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L37)　（主な分野: 進め方・リポジトリの決まり）<br>
◐ 2026-12-25 17:25　**mii に話した頼みを、近くの Mac の Eve が分担して進める**　— USB でつないだ Mac が受け取る。採用は本体の Enter。外へ送る担当がある計画は、本体から採用しない。　〔設計書だけ: `codex/tasks/383-mii-request-to-mac-team.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L45)　（主な分野: mii・RockstarOS）<br>
◐ 2026-12-25 17:25　**登録の決めは変えない**　— 同じ日の 14:53 の決め（登録の役が進める。本人確認の撮影・CAPTCHA・本人だけの売り場は本人）のまま。　〔設計書だけ: `docs/noah/earn-button-20261225.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L43)　（主な分野: 稼ぐ仕組み）<br>
● 2026-12-25 17:25　**調べ物で読む場所は、同じ運営者の場所から、本人が選んで足す**　— 条件は 5 つ。ウィキメディアの 3 つを、決まりのファイルに書いた時だけ読む。既定は変えない。法令・論文・補助金は確かめてから（作業票 385）。　〔コードあり: `lib/eve-search-places.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L42)<br>
● 2026-12-25 17:25　**絵の仕事を足す。端末の中の絵の口へ、決まった形で頼む**　— 指示文は文章の席が書き、絵はこの端末の絵のモデルが作る。第 1 候補は FLUX.2 klein 4B。偽物の口で試験。本物のモデルでは未確認（作業票 384）。　〔コードあり: `scripts/eve-crew.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L39)<br>
● 2026-12-25 17:25　**Codex へ送る回数と量の上限、返事が無かった後の休み**　— 確認なしは 1 日 20 回、送る量は 1 日 200,000 字、返事が無かった後は 10 分休む。本人の情報らしい文字がある時は窓で確認。値は Claude の決め。　〔コードあり: `scripts/eve-rules.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L40)<br>
◐ 2026-12-25 17:25　**設計の席の軽さは、比べる道具の結果で決める**　— 作業票 362 の道具で、同じ目標を役割表ごとに設計させて比べる。　〔設計書だけ: `codex/tasks/362-eve-design-seat-trial.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L46)<br>
● 2026-12-25 17:25　**端末の中だけで終わる計画でも、採用を自動にしない**　— 設計と採用を分ける決めのまま。書き直しの計画も、採用は本人。　〔コードあり: `scripts/eve-amc.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L44)<br>
● 2026-12-25 17:25　**Codex が戻ったら、端末で続けた担当だけを書き直す**　— 続けた担当と、その後ろの担当だけを、新しい下書きで書き直す。前の成果は変えない。採用は本人。　〔コードあり: `scripts/eve-amc.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L41)<br>
● 2026-12-25 15:50　**Mac の画面から、設計書を担当に分けて AMC へ渡す**　— 分ける → 分担の表 → 採用 → 進み具合 → 成果。発案。Codex 向けの作業票。　〔コードあり: `scripts/eve-mac-team.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L126)<br>
✕ 2026-12-25 15:50　**絵を作る仕事を任せるモデルは未定**　— 同じ日の 17:25 の答えで置き換わった（2026-12-25-eve-2facd4）。絵の仕事は足した。本物の Mac の絵のモデルは作業票 384。　〔置き換え済み: `scripts/eve-crew.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L127)<br>
● 2026-12-25 15:50　**イブは設計だけ。工程ごとに合う・安いエンジンへ振り分ける**　— 2026-12-19 の設計を実装する。純粋関数で、同じ入力なら同じ割り当て。無検閲は自動で選ばない。断られた工程は held: content-review にして本人を待つ。　〔コードあり: `lib/eve-engine-router.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L128)<br>
● 2026-12-25 15:50　**Eve は端末の中で設計し、仕事の種類ごとに渡す**　— 設計書に書くのは担当ごとの仕事の種類まで。外のモデルへは文章だけを渡すので、承認の画面は出ない。今ある作りの確かめ。役割表を自動の振り分けより先にするのは Claude の案。　〔コードあり: `scripts/eve-team-design.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L125)<br>
● 2026-12-25 15:50　**外のモデルを使えない時は、送らずに端末で続ける**　— ネットにつながっていない・ログインを確かめられない・本人の確認が無い時。何も送っていない時だけ。断られた工程は回さない。本物の Mac では未確認（作業票 379）。　〔コードあり: `lib/eve-handoff.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L124)<br>
● 2026-12-25 15:50　**決まりを 1 つのファイル（EVE.md）に書く**　— 役割表、Mac の「Codexに渡す」の確認の要否と 1 日の上限、止まった時に続けるか。読むのはプログラム。置くのは本人。手の許可は書けない（委任状が持つ）。　〔コードあり: `lib/eve-rules.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L123)<br>
◐ 2026-12-25 14:53　**無検閲のモデルの出す先を、携帯だけの利用者へ広げる**　— 携帯は、通常版でブラウザを測る所から始める。無検閲を携帯で開ける条件は 6 つ。開けるのは本人。　〔設計書だけ: `codex/tasks/368-eve-phone-local-model.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L130)　（主な分野: mii・RockstarOS）<br>
● 2026-12-25 14:53　**稼ぐ入口を、会話からボタンに変える**　— 最初の 1 回だけ紙に同意し、2 回目からは 1 つ押す形（形は Claude の案）。聞かずに応募まで送れる売り場は、今の表に 0。紙の読み取りは実装。開始・送信と本番公開は未実施。設定は閉じたまま。　〔コードあり（途中）: `lib/eve-earn-button.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L132)　（主な分野: 稼ぐ仕組み）<br>
● 2026-12-25 14:53　**新しいモデルを、公式の口だけで集めて候補の表を作る**　— Hugging Face・GitHub・Hacker News・Zenn・Qiita などの口とフィードを読む。Reddit・Ollama の一覧・X は読まない。モデルを取らず、選ばない。入れるかは、人が測って決める。　〔コードあり: `scripts/eve-model-watch.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L131)<br>
◐ 2026-12-25 14:53　**本人の端末で動くモデルを、役割表の「手元の席」に座らせる**　— つなぐ先は 127.0.0.1 だけ。無検閲の席は、本人の同意が要る。Mac に入れてある物を、通常版と比べる。　〔設計書だけ: `codex/tasks/366-eve-local-seat.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L135)<br>
◐ 2026-12-25 14:53　**無検閲のモデルを、携帯だけの人まで届ける仕組みを設計する**　— 作る順は、新着モデルの見張り・手元の席・止める物の検査・携帯の 4 つ。利用者へ出す前に、止める物の検査と 18 歳以上の確かめが要る。断られた工程を自動で回さない。　〔設計書だけ: `docs/noah/unfiltered-phone-20261225.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L129)<br>
◐ 2026-12-25 14:53　**無検閲でも止める物の既定案は 5 つ**　— 子どもを性的に扱う内容は外せない。検査が動かない時は、無検閲のモデルも動かさない。決めるのは本人。　〔設計書だけ: `codex/tasks/367-unfiltered-stop-check.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L136)　（主な分野: 安全・法律・規約）<br>
◐ 2026-12-25 13:38　**広報は X の公式の口で出す。本数と費用の上限はコード**　— 投稿 1 本 0.015 ドル。URL は入れない。公式の口を通さない出し方は作らない。設定は閉じたまま。　〔設計書だけ: `codex/tasks/363-eve-publicity-x.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L139)　（主な分野: 稼ぐ仕組み）<br>
● 2026-12-25 13:38　**設計の席を無検閲にするかは、比べてから決める**　— 同じ目標を役割表ごとに設計させ、機械の検査と、作者を隠した人の採点で比べる。　〔コードあり: `scripts/eve-design-trial.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L138)<br>
◐ 2026-12-25 13:38　**会社の18の役を、席・コード・Jev・本人に分ける**　— モデルに持たせるのは、考える・書く・案を出す事だけ。起きる・数える・売り場の決まり・合否・お金は持たせない。表は Claude の案で、本人の確認待ち。　〔設計書だけ: `docs/noah/eve-company-roles-20261225.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L137)<br>
◐ 2026-12-25 13:38　**会社の目標の設計を、18の役から選ぶ形にする**　— 役ごとの席は表が決める。設計の席は、モデルに持たせる役の中から選ぶ。作業票 362 の結果の後。　〔設計書だけ: `codex/tasks/364-eve-company-seats.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L140)<br>
● 2026-12-25 06:23　**応募の採点（案を複数作り、作者を隠して選ぶ）**　— Dove のサーバーの流れにつないだ（作業票 361）。採点者の点は仮説で、証拠は返事と採用の数。割れた時は本人が選ぶ。設定は閉じたまま、本物のモデルではまだ動かしていない。　〔コードあり（設定で閉じている）: `lib/noah-proposal-scoring-run.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L160)　（主な分野: 稼ぐ仕組み）<br>
● 2026-12-25　**携帯やMacを操作しない間も案件の処理を進める**　— 権限と確認がそろった工程だけ自動で進め、ほかの案件を止めない。無人の実取引は接続と検収を待つ。　〔コードあり: `scripts/eve-revenue-unattended.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L164)　（主な分野: 稼ぐ仕組み）<br>
● 2026-12-25　**Macの電源を切った時の応募から入金確認まで**　— 本人が選んだクラウド取引で、売り場の許可、仮払い、独立検収、購入者の受領と銀行の着金を別々に照合する。実取引は専用接続の登録待ち。　〔コードあり: `codex/tasks/318-eve-monthly-orders.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1470)　（主な分野: 稼ぐ仕組み）<br>
● 2026-12-25　**新着がある時だけ次の仕事を作る**　— 進行中・完了・提案済みの仕事を除き、文章の生成が要る時だけLLMを呼ぶ。　〔コードあり: `lib/eve-next-work.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1468)<br>
● 2026-12-25　**Agentモードで設計する**　— 目的から渡す物、手順、成果と合格条件をまとめる。Macでの端末内設計は同意済みのモデルを選ぶ。　〔コードあり: `components/noah-engineering-eve.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L169)<br>
● 2026-12-25　**MacのEveでAgentを設計し、別のLLMに渡す**　— 端末内で設計し、本人が修正した設計書と合格条件をそのまま引き継ぐ。　〔コードあり: `scripts/eve-mac.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1471)<br>
● 2026-12-25　**次の仕事を作るAgent**　— 新着と前回の成果から、重複しない仕事を提案する設計例をホームから開く。　〔コードあり: `lib/noah-engineering-eve.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L168)<br>
● 2026-12-25　**Eve の相談で作った文に、渡した資料の出どころを付ける**　— 初めに付けた形を見せ、外してから出せる。仕事の成果の頁には、つないでいない。　〔コードあり: `lib/eve-sourced-draft.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L94)<br>
● 2026-12-25　**設計をQwenへ引き継ぐ**　— Macの設計で許可済みのCodex・Claudeが無応答なら端末内に一度引き継ぐ。Webでは本人が設計だけ切り替える。　〔コードあり: `scripts/eve-operation.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L167)<br>
● 2026-12-25　**Eve が作った Agent の成績を、Jev が判定できた 1 回だけ残す**　— 仮の決め。成績と名義に 1 行ずつ。設定 EVE\_BUILD\_RESULTS は閉。本番の表は未適用。　〔コードあり: `lib/eve-build-results.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L93)<br>
◐ 2026-12-25　**「まず Eve で作る」は、急ぎの修理と Eve 自身の直しを除く**　— 仮の決め。　〔設計書だけ: `docs/services/agent-engineering-rules.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L110)<br>
● 2026-12-25　**合う Agent が無い負は、Eve が作って届ける**　— コードはある。設定 EVE\_NEED\_BUILDER は閉。本番の表は未適用。確かめた型は 2 人目から使う。本物のクラウドでは未確認。　〔コードあり: `lib/eve-need-builder.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L87)<br>
● 2026-12-25　**Sky300でサービスの利用条件を比べる**　— 300件の調査台帳から最大3件をEveに渡す。PC用のSky MCP接続で24件のデータや仕様を使う。 確かめられていない行を呼べない守りと試験がある。未確認の 154 件は残る。クラウド側の検索は、まだ無い。 12月27日にクラウド用の照会を追加（2026-12-27-external-9cf352）。本番での照会は未確認。　〔コードあり（途中）: `toolkits/sky-mcp-connector/sky300/tools.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L165)　（主な分野: 取り入れた外の仕組み）<br>
● 2026-12-25　**端末の Eve で、続けて仕事を作る Agent を設計して引き継ぐ**　— 設計と成果の不足から次の一件を選ぶ。テスト例が必要な時だけ端末の LLM を使う。　〔コードあり（途中）: `scripts/eve-progress.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1472)<br>
● 2026-12-24 15:09　**Dove を先に作る（応募は本人の Mac から 1 件ずつ）**　— 募集を読む → 門 → 暗号の箱 → 本人の Mac が 1 回だけ送る → 結果を Agent へ。設定は閉じたまま。　〔コードあり: `docs/services/noah-dove.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L175)　（主な分野: 稼ぐ仕組み）<br>
● 2026-12-24 13:17　**Web版のEveで仕事ごとにモデルを選ぶ**　— 役割表で、設計・手順づくり・実行のモデルを別々に選ぶ。Qwen 3.8 27Bは本人が選んだ時だけ使う。　〔コードあり: `components/eve-role-table.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L172)<br>
● 2026-12-24 02:11　**役割表で使うのはQwenとほかのモデル**　— 役割分担の仕組みだけを入れ、Claudeは割り当てない。端末に入れたモデルを仕事の種類ごとに選ぶ。　〔コードあり: `lib/eve-crew.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L186)<br>
● 2026-12-23 23:33　**役割表で頭脳を切り替える**　— 設計・コード・文章・検索・雑用を、本人が選ぶ役割表で別々のモデルに任せる。断られた工程は別のモデルへ回さない。　〔コードあり: `lib/eve-crew.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L187)<br>
● 2026-12-22 17:05　**iPhoneで声をかけてDJIマイクの録音を始める・終える**　— 選んだ入力で日本語の合図を待ち、録音と認識できた文字をアプリ内に保存する。DJI実機は未確認。　〔コードあり: `toolkits/eve-voice-ios/App/Recorder.swift`〕　[出どころ](../structure/07-decisions-from-minutes.md#L191)<br>
● 2026-12-22　**Eveで制作と学習を分担し、モデルの条件を比較する**　— 端末内で設計、読み上げ、事前確認を行う。miiの距離計とeSIMは保存済みの記録で試験する。　〔コードあり: `lib/eve-workshop.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L188)<br>
● 2026-12-21 03:03　**一つのAgentを一社として成果と稼働をタイムラインで見る**　— 目標に応じてEveが社内の担当を編成する。公開版・自分の依頼・端末の検査結果を分け、やり直しを新しい依頼に数えない。　〔コードあり: `components/noah-company-timeline.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L198)　（主な分野: Noah の棚・検索・集める仕組み）<br>
● 2026-12-21　**RockstarOSの自社ビルドをZwordで比較する**　— Spiderは未解析範囲を報告し、Eveが変更候補と再試験を説明する。　〔コードあり: `scripts/rockstar-zword.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L196)　（主な分野: mii・RockstarOS）<br>
● 2026-12-21　**実利益からAgentの提案と制作手順を選ぶ**　— 同条件の案件で着金と確定直接費、失注を比較し、新規の仕事だけに反映する。根拠の撤回と赤字で標準版に戻す。　〔コードあり: `scripts/eve-revenue-feedback.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L192)　（主な分野: 稼ぐ仕組み）<br>
● 2026-12-21　**Noahの依頼を画面を閉じても続け、保存した成果を検査する**　— 仕事の版と送信権限を照合し、巡回で次の工程を引き継ぐ。　〔コードあり: `lib/noah-package-worker.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L194)　（主な分野: つなげる・動かす・クラウド）<br>
● 2026-12-19 16:29　**目標から分担を設計し、制作工程ごとにモデルを選ぶ**　— 端末内の候補を調べ、設計・抽出・提案などの工程ごとにモデルと選択理由を計画に残す。　〔コードあり: `scripts/eve-team-design.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L199)<br>
● 2026-12-19 16:23　**Eve言語で子Agentを作って成果を渡す**　— 同じスキームから別の目標を持つ担当を作れるようにする。確認済みの仕事を保って、不足した担当だけに修正を求める。　〔コードあり: `lib/eve-team.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L200)<br>
● 2026-12-19 16:10　**Eve言語とAMCを接続する**　— AMCが表の全行を照合し、残りの試行枠で差し戻す。停止後は結果を照合して同じ依頼を再開する。　〔コードあり: `scripts/eve-amc.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L201)<br>
● 2026-12-19 16:09　**日本語の指示から端末内でAgentを設計する**　— 本人が準備したモデルを設計時と実行時に選び、Eve言語の案を確認してから表を照合する。　〔コードあり: `scripts/eve-language-local.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L202)<br>
● 2026-12-19 15:54　**Agentエンジニアリングに特化したEve言語を作る**　— 必要な項目と担当を宣言し、根拠と異なる回答を除いて上限内で手順を組み直す。構造化した資料で試作する。　〔コードあり: `lib/eve-language.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L203)<br>
● 2026-12-19 02:27　**話した人を声で見分けて、その人の保存先と履歴へ振り分ける**　— Cardputer と Mac の Eve。迷ったら名前に「？」を付けて聞き返す。見分けは承認・支払・署名・鍵に使わない。Wi-Fi は在室の候補を減らすだけ。クラウドの記憶へのつなぎは次の段。　〔コードあり: `systems/rock-star-os/targets/avocado-mini/noah-lite/eve_household.py`〕　[出どころ](../structure/07-decisions-from-minutes.md#L159)<br>
● 2026-12-19　**Eve の作成工程ごとに推論先を選ぶ**　— 調査・実装・軽い処理を分け、個人データを扱う工程は端末内に置く。 工程ごとの振り分けはある。個人データの工程を必ず端末に置く決まりは、この file では確かめられない。　〔コードあり（途中）: `lib/eve-engine-router.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L145)<br>
● 2026-12-19　**Eveの相談で決めた設計をMacで試す**　— 最新の設計と例題で回答を比較し、全例の語句条件に合うモデルがあれば本人用ZIPを作る。登録と検収は別に行う。　〔コードあり: `scripts/eve-conversation-trial.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L204)<br>
● 2026-12-18　**登録Agentとオフラインでの開発**　— 本人が許可した項目で、この Mac だけで作者登録や外部向けの下書きを準備。開発Agentは状態だけを受け取る。　〔コードあり: `scripts/noah-registration-local.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L208)<br>
● 2026-12-18　**操作ごとに推論先を選ぶ**　— Mac の制作担当が許可、工程、モデルの版と利用可否から推論先を選ぶ。　〔コードあり: `lib/eve-operation-model.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L217)<br>
◐ 2026-12-18　**Noah に統合した Sky の範囲を明記する**　— Eve・Noah の入口と、内部の接続・依頼・保存・検査を区別する。画面が一つでも許可は引き継がない。　〔設計書だけ: `docs/structure/04-eve-noa-amc-sky.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L215)　（主な分野: つなげる・動かす・クラウド）<br>
◐ 2026-12-15　**Eve の作成画面を三つの案で比較する**　— 計器・遺伝子・一点集中の見本 3 つを 1 枚に並べ、本人が 1 つ選ぶ。選ぶまで、製品の型・トラ・見出しは変えない。　〔設計書だけ: `codex/tasks/371-eve-create-screen.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L152)<br>
● 2026-12-14 03:52　**仕事を取ってくる Agent を完全自動にする（Dove）**　— 外へ出す操作は手だけ。門 8 条件。自動が初期値。指示書 160 の問い 5 は閉じる。作業票 293・294・296。　〔コードあり: `docs/noah/dove-and-registration-20261214.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L250)　（主な分野: 稼ぐ仕組み）<br>
● 2026-12-14 03:52　**Eve が、手を持つ Agent を作れるようにする**　— 返事の最後の use: を、AMC が門に通して実行。結果は出来事で戻る。作業票 293・296。 コード・表・画面・試験がある。設定は閉じている。本番の表 0094・0095 は、作業票 328 の照合待ち。　〔コードあり: `lib/noah-hands.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L252)<br>
● 2026-12-14 03:52　**会社は、まず Eve で作る。Eve の精度を 4 つの数で出す**　— 作れなかった時は「Eve の穴」を記録。作業票 295。 精度の表と決まりは main にある（PR #368）。設定 EVE\_BUILD\_RECORD は閉。　〔コードあり: `lib/eve-build-record.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L252)<br>
● 2026-12-14　**登録情報 Agent で、仕事の発見・Agent の生成・実行・改善を繰り返す**　— 本人が止めるまで繰り返す。作業票 275 の続き。　〔コードあり: `scripts/eve-revenue-loop.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L236)　（主な分野: 稼ぐ仕組み）<br>
● 2026-12-14　**収益案件の探索・試作・改善を、Noah のクラウドで止めるまで繰り返す**　— Mac を閉じても止まらない。作業票 275 の続き。　〔コードあり: `lib/eve-revenue-cloud.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L233)　（主な分野: 稼ぐ仕組み）<br>
● 2026-12-14　**タイムラインのLLMタブへ直接移動**　— すべての右にLLMを追加し、Eveから候補一覧の先頭へ移動する。　〔コードあり: `components/noah-pin-home.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L256)<br>
● 2026-12-14　**LLMの重複一覧を外す**　— カードで接続を確認し、利用可能なモデルはLLMタブを押して選ぶ。　〔コードあり: `components/noah-timeline-models.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L235)<br>
● 2026-12-14　**LLMタイムラインからBuildへ戻る**　— モデルを繋ぐで候補を開き、選んだモデルを元の相談・設計案に引き継ぐ。　〔コードあり: `components/noah-timeline-models.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L259)<br>
● 2026-12-13 18:54　**Eve の姿: 朱色の糸であやとりをして Agent を組む人**　— 「あとeveのキャラ考えて」。11-25 の「金と銀の間ぐらいの髪色で、女の子」を土台にした Claude の案。 仮の決めとして使っている。製品の絵はドット絵。　〔コードあり: `components/noah-home-mascots.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L315)<br>
○ 2026-12-13 18:54　**Eve の糸の動き: 工程で糸の形が変わり、できた時にたまごからキャラクターが出る**　— Claude の案。本人が Eve の絵を選んだ時だけ、製品に入れる。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L315)<br>
● 2026-12-13　**入力欄の「＋」からビルド用LLMを選ぶ**　— 選んだモデルは会話の設計案に引き継ぎ、案ごとに変更できる。　〔コードあり: `components/noah-engineering-eve.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L325)<br>
● 2026-12-13　**自分用Agentのビルドにビルド用LLMの例題選定をつなぐ**　— 「開発して」。自分用Agentの通常ビルドに、12月8日に決めたビルド用LLMの例題による選定をつなぐ。　〔コードあり: `lib/eve-build-example.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L323)<br>
● 2026-12-11 17:59　**集めたデータを使うのは Eve の中で、開発のため**　— 作る前に困りごとの表を引き、消えた道があれば先に出す。日常利用は無料。設定 NOAH\_OPEN\_DATA は閉。　〔コードあり: `lib/noah-open-data.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L80)<br>
● 2026-12-11 13:35　**集めたデータは、無料で出す**　— 同意した困りごとの記録を、3 人以上（候補）の行にまとめて、無料で見せる。本番の表は未適用。設定 NOAH\_OPEN\_DATA は閉。　〔コードあり: `lib/noah-open-data.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L79)　（主な分野: Noah の棚・検索・集める仕組み）<br>
◐ 2026-12-11 04:02　**棚の台帳は月ごと1ファイル。自分用Agentの値段等は検収の仕組みまで動かない**　— 棚の30日の数は検収の結果がある件だけ。task 249（Opus）。　〔設計書だけ: `docs/noah/model-shelf-wiring-20261211.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L340)<br>
● 2026-12-11 04:02　**モデルの棚を、Agentが依頼のたびに使う「つなげるLLM」へつなぐ**　— 設定 EVE\_SHELF\_SELECT は既定で閉。「例題に通った」は10問全部。掲載の契約は入金の記録の番号が要る。ビルド用LLMは変えない。　〔コードあり: `lib/eve-shelf-select.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L340)<br>
● 2026-12-11 03:41　**広告枠の優先は設定で外せない。出し方の文は変えない**　— 利用者に「優先を使わない」切替は出さない。選んだ理由の「広告枠」1行は残す。　〔コードあり: `lib/eve-shelf-select.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L357)<br>
✕ 2026-12-11 03:06　**掲載料を払った提供元をEveの自動選択でも優先（初版）**　— 通り・品質と実費が同じ幅の中だけで効かせ、理由に「広告枠」と出す。　〔置き換え済み: `lib/eve-shelf-select.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L355)<br>
● 2026-12-11 03:06　**専門家を最初に出す工程は抽出・分類・整形の全部**　— 学習の入口は検収に通った記録だけ。設定は全部既定で閉。 設定は閉。中身（測った数字・契約・記録）は 0。　〔コードあり: `lib/eve-step-price.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L355)<br>
● 2026-12-11 03:06　**他社LLMの掲載料は月30万・50万・100万円の3段**　— モデルの棚の設計書 0.1 の答え。 設定は閉。中身（測った数字・契約・記録）は 0。　〔コードあり: `lib/eve-model-shelf.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L355)<br>
● 2026-12-11　**データは使い方まで計算して、やさしく教える**　— 生の表より先に「こう使えます」の文を出し、詳細から Eve の開発へ進めるようにする。設定 NOAH\_OPEN\_DATA は閉。　〔コードあり: `lib/noah-open-data.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L81)　（主な分野: Agent の詳細（ディテール））<br>
● 2026-12-10　**足りない「役割×分野」のマス(95)だけをEveが作る**　— 作る順は埋まると道が完成する人の多さ。設計図は端末で過去の負に当てて動く時を決める。spec-177。　〔コードあり: `lib/eve-need-replay.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1437)<br>
◐ 2026-12-10　**発明案「冷える道（三態と償還）」は提案であり決定ではない**　— 設計に入れるか、返す量、節約の分け方は本人が決める。　〔設計書だけ: `docs/eve-cooling-proposal-20261210.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1439)<br>
◐ 2026-12-09　**分野ごとの小さな専門家(LoRA)をEveが振り分ける群れを研究用に試作**　— 自信が低い問いだけ大きいモデルへ。本番にはつながず EVE\_SWARM は閉じたまま。　〔設計書だけ: `docs/eve-swarm-design.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1435)<br>
◌ 2026-12-08　**Eve は「agent の build.ai」。一番合う LLM をつないでビルド**　— 会話だけに残っていた決定。2026-12-13 に記録へ足した。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L319)<br>
○ 2026-12-08　**相談履歴をブラウザー外へ保存するかは未決**　— それまで別端末で相談を続ける機能は作らない。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L365)<br>
◐ 2026-12-08　**Eve がどんな端末にもつながる（task 194）**　— 6つの段。LLMは予算内で例題に通る一番小さいモデル。指定があれば勝つ。　〔設計書だけ: `docs/services/eve-any-device.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L365)<br>
○ 2026-12-05　**Eveの相談は「Eve」から開く。旧相談リンクは引き継ぐ**　— Agent管理にある旧相談リンクでは同じ相談をEveに引き継ぐ。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L459)<br>
● 2026-12-05　**Eveで自分用Agentを作るとき、成果に合わせLLMを自動選択**　— 相談で決めた成果に合わせてLLMを自動で選び、保存した選定を実行に使う。　〔コードあり: `lib/eve-build-model-select.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L453)<br>
● 2026-12-05　**Eveのビルド入口をトラ・音声文章入力・相談例にする**　— 作る・つなぐ・試す・載せるは作成後の導線へ。ビルド用LLMは自動選択が初期値。　〔コードあり: `components/noah-engineering-eve.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L405)<br>
● 2026-12-05　**Eve の「学ぶ」の位置に「開発中のAgent」を置く**　— 設計案と登録下書きを一か所で再開。最初の見出しは「what do u want？」。ヘッダーの共通検索は外す。　〔コードあり: `components/noah-eve-development.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L391)<br>
○ 2026-12-05　**スマホでEveに相談し、自分用Agentを作って再依頼までつなぐ**　— 成果をNoahで受け取り、同じ版に別の入力で再依頼するまで公開フロントとバックエンドにつなぐ。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L492)<br>
◐ 2026-12-05　**Noahホームから接続したLLMをEveのビルドで使う**　— 手始めにMac内Ollama接続で準備済みの文章モデルを選定に加える。　〔設計書だけ: `docs/services/noah-agent-upload.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L434)<br>
● 2026-12-05　**Noah右上の「Eve」から新しい設計相談を開く**　— トラと入力欄のある画面。保存済みの相談は履歴から再開できる。　〔コードあり: `components/noah-engineering-eve.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L400)<br>
● 2026-12-05　**Agentの内容で自動選定するLLMはEveのビルド用**　— 作るAgentの内容に応じて自動選定するLLMは、EveがAgentをビルドする作業に使う。　〔コードあり: `lib/eve-build-model-select.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L444)<br>
● 2026-12-05　**Eveの「設計を読み込む」は文章の貼り付けにも対応**　— 設計案に整理し、入力・成果・手順・合格条件を表示。作成は別の操作。　〔コードあり: `components/noah-engineering-eve.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L430)<br>
● 2026-12-04 06:00　**困りごとの口は、確信が高い時だけ自分で選ぶ**　— 部品カードが言葉の半分以上を受け止め、漢字1字でない時だけ。違えば近い部品と「どれも違う」を並べて聞く。　〔コードあり: `lib/eve-pain-intake.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L527)<br>
● 2026-12-04　**エージェントエンジニアリングの決まり（8項目）**　— スキームは選択器の出力・証拠3種・MVP・新しさ・作者の分を20/70/10に分ける・Eve は次の候補を作ってよい等。　〔コードあり: `lib/eve-agent-ecosystem.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L521)<br>
● 2026-12-03　**Agent Engineering を Eve の機能として決めた**　— Agentごとの仕事・入出力・合格条件を設計し、既存LLMから候補を選んで Noah 用の Agent を生成する。　〔コードあり: `lib/eve-agent-engineering.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L531)<br>
● 2026-12-02　**既存AgentのURL・コード・ファイルをEveに渡して掲載申請へ**　— 原本保存・検査・リファクタ・差分確認から申請へ。URLだけで相手のコードは変えない。　〔コードあり: `lib/noah-agent-upload.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L539)<br>
○ 2026-11-29　**Eveの公開工程で無料・有料を選び、審査後の価格・販売管理も同じ工程から**　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L1418)<br>
◐ 2026-11-28　**Eveの核は「Agent ＝ スキーム × 目標」**　— 二要素の意味と組み合わせの成立条件、設計・実行・検収の判定は eve-si.md に記す。　〔設計書だけ: `docs/services/eve-si.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1387)<br>
◐ 2026-11-28　**Eveで作るAgentは工程に合うモデルを自動選択し、利用者も指定可**　— Noahは収集元・目的・抽出根拠を記録。agent-models-and-data.md に記す。　〔設計書だけ: `docs/noah/agent-models-and-data.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1391)<br>
● 2026-11-27　**Eveの開発相談はクラウドで計算し履歴は端末のIndexedDBだけ**　— Work・実行器DOに新しい会話本文を蓄積しない。設計案だけをAgent下書きへ保存できる。　〔コードあり: `components/noah-engineering-eve.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1374)<br>
◐ 2026-11-26　**eve.siの共通ツール・試験環境の負担者は考え中**　— 原資・料率は未決。　〔設計書だけ: `docs/noah/agent-fund-trial.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L620)<br>
● 2026-11-25 15:11　**Eveの最初の1本はA8.net×ブログ×ロリポップ**　— 部品6つはEveが作る。実行役は本人の番で止まる。台帳は公式の頁だけ。　〔コードあり: `scripts/eve-run.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L667)<br>
◐ 2026-11-25　**Eveは稼ぐAgentを作る。目的から仕組みを組む**　— 例は「10kg痩せたい」。姿は金と銀の間の髪色の女の子。ナギとナミの案は未決。　〔設計書だけ: `docs/services/eve-si.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L663)<br>
● 2026-11-24 19:23　**Eveの最初の1本は運用中のレントラックス。部品はEveが作る**　— 規約を読む等はEveが部品を作り判定。工程は能力research.termsに分ける。　〔コードあり: `lib/eve-part-terms.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L668)<br>
● 2026-11-24 13:54　**エージェントエンジニアリングは目的型と収益型の 2 型**　— 2 つの型は本人の決定。コード識別子（smith・noa）と API は変えない。　〔コードあり: `lib/noah-i18n-engineering-eve.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L681)<br>
◐ 2026-11-24 13:54　**見本の仕事を提供元へ 1 回ずつ送ってよい**　— 能力を確かめる見本の仕事を、候補の提供元へ 1 回ずつ送る。呼び直さない。　〔設計書だけ: `docs/services/eve-si.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L681)<br>
◐ 2026-11-24 13:54　**つなぐ役は Noa から Eve にまとめる**　— 内部の接続の組み立ても Eve が持つ。AMC と Jev は分けたまま。Eve は自分が作った組み合わせを合格にしない。　〔設計書だけ: `docs/services/eve-si.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L681)<br>
● 2026-11-24　**どう作っても同じ組み合わせファイル eve-combination/1**　— 手書き・自動探索・Eveに話す、のどれでも同じ検査と試運転を通す。　〔コードあり: `app/api/eve/combinations/route.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L701)<br>
◐ 2026-11-24　**エージェントエンジニアリングは Eve と人の両方がやる**　— Eve（自動）と人（Eveを道具に使う）の両方。　〔設計書だけ: `docs/services/eve-si.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L700)<br>
✕ 2026-11-24　**内部は Noa が接続を組み立てる（のちに取消）**　— 公開の相談・接続案内をEveにまとめ、内部ではNoa・AMC・Jev。11-24 13:54 の回答で Noa の部分を取り消し。　〔置き換え済み〕　[出どころ](../structure/07-decisions-from-minutes.md#L698)<br>
◐ 2026-11-24　**エージェントエンジニアリングの定義と最初の 1 本**　— 出力を別エージェントの入力につなぎ外部の入金の記録が出る流れ。最初は「金融以外の紹介×登録済みブログ」。　〔設計書だけ: `docs/services/eve-si.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L701)<br>
● 2026-11-24　**ストアの Eve は設計相談を無料クラウドで受ける**　— モデルが返した担当と受け渡しを本人のWorkに保存。相談はモデル1回、Agent実行・道具使用は0件。　〔コードあり: `components/noah-engineering-eve.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L692)<br>
● 2026-11-24　**作者向け入口を「Agentエンジニアリング」にまとめる**　— Eveを置き、自作・外部接続・動作確認・掲載申請を同じ作業場所から進める。　〔コードあり: `components/noah-engineering-eve.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L705)<br>
◐ 2026-11-24　**eve.si は Eve と同じ物。名前は Eve の 1 つ**　— 外から見える名前は Eve だけ。　〔設計書だけ: `docs/services/eve-si.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L701)<br>
● 2026-11-24　**ストアの入口から Agentエンジニアリング画面へ**　— 同じ作者画面で相談文を入力し、組み合わせの提案を読み、自作・外部接続・試行・掲載を選べる。　〔コードあり: `components/noah-engineering-eve.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L698)<br>
● 2026-11-24　**Noahストアから Eve に相談し返事を同じ画面で読む**　— 作りたいAgentをEveに相談し、返事を同じ画面で読める。　〔コードあり: `components/noah-engineering-eve.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L703)<br>
◐ 2026-11-24　**組み合わせは需要の台帳から逆算し見込み利益で並べる**　— 稼ぎ方の型470通りへの当てはめと型に無い発見。見込みの利益＝売れる見込み×単価−実費−手間。　〔設計書だけ: `docs/services/eve-si.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L700)<br>
● 2026-11-24　**目的型は用途で、収益型は成果地点で成立**　— 成果承認と実入金を別に記録。Eveは目的または成果地点と条件・確認方法を組み合わせ案に示す。　〔コードあり: `lib/noah-i18n-engineering-eve.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L690)<br>
◐ 2026-11-24　**つなぐ役を Noa から Eve にまとめる（回答 ⑧）**　— 「中のEve→Noa→AMC→Jevは変えない」を上書き。作った組み合わせの合格は Jev が出す。　〔設計書だけ: `docs/services/eve-si.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L700)<br>
◌ 2026-11-04　**Eve は日々の依頼、Noah は繰り返す担当Agentの作成・変更**　— miiのヨガは設計例で発売順の決定ではない。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L859)<br>
◌ 2026-11-04　**作者は Eve にビルドを任せ、Noah から自分の端末に追加する**　— 旧「NoahがAgentを構成する」記録より優先。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L853)<br>
◌ 2026-11-04　**Noah で探して追加し、Eve で実行。Agent の自作は Noah の操作**　— 成果編集・選択共有までを設計04の主導線に合わせる。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L857)<br>
◌ 2026-11-02　**NoahでEveを使うAgentを作り、使用量を見えるようにする**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L865)<br>
◌ 2026-10-10　**Instagramでbot10個が別商品を宣伝（実は全部自社）**　— 自我を持たせる（クソリプ担当、成人担当）。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1068)<br>
◌ 2026-10-10　**ジェニファーが最上位、下に3人**　— データ許可はジェニファー。下：プロジェクト管理・データ管理・データ探索。Grok風の仕組みを真似る。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1085)<br>
◌ 2026-10-07　**一つの作業に専用ボットを作り続けさせる（AMC）**　— AMC＝アボカドマネジメントシステム。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1054)<br>
◌ 2026-09-12　**17人分のAIエージェントを作った（1案件最大4人）**　— プロジェクトごとに分け、「全ライフマネージャー」と表現。トークンが残る限り動作。リサーチはLuna。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L981)<br>
◌ 2026-09-08　**Rockstar周りのIDと「17ことっとくBot」**　— Rockstar周りのID（✓）。「17ことっとくBot」。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L963)<br>
