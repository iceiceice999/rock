# 稼ぐ仕組みの年表

<!-- 手で直さない。`npm run timeline:sync` が data/spec-timeline.json から書き直します。 -->

[年表の入口](README.md)　点 121

## 2026-12

● 2026-12-28　**稼ぎ方の設計図を毎日回す束 4-7　仕事を作る**　— AI の道具を紹介する Instagram の計画・本文・見出し画像・広告と AI 表示の検査を同じ回に接続。既存の 1 件で総数に増減なし。NOAH\_CREATE が閉じていれば選ばない。日次上限はこの仕事だけを数える。公式に禁止なら停止。決まりや開放条件が未確認の間は投稿は本人。無料 Worker 版の未確認部品は準備中。部品のそろった設計図は 273 / 569。PR #502。配備・外部送信・実収益なし。　〔コードあり（途中）: `lib/eve-earn-create.ts`〕　[出どころ](../../codex/tasks/415-earn-engine-daily-run.md#L128)<br>
│<br>
● 2026-12-28　**稼ぎ方の設計図を毎日回す束 4-3　小さな道具**　— 一覧から本人の端末だけで動く道具を選び、価格判断を挟み組み立てる。Web 版 6 件の全ファイルを Chrome の動作検査と照合。拡張版はブラウザで読み込めず未確認。実画面の写真と問い合わせ返信は準備中。部品のそろった設計図は 273 / 569。PR #493。配備・外部送信・実収益なし。　〔コードあり（途中）: `lib/eve-part-tools.ts`〕　[出どころ](../../codex/tasks/415-earn-engine-daily-run.md#L124)<br>
│<br>
● 2026-12-28　**稼ぎ方の設計図を毎日回す束 4-1　SNSの投稿準備**　— SNS の本文と、画像がある場合はその PNG を本人へ渡す。未確認の投稿先では予約しない。追加 125 件のうち、金融 25 件は開始禁止、提携先の案件が台帳にない 15 件は準備中。無料 Worker 版の未確認部品は準備中。部品のそろった設計図は 183 / 569。PR #486。配備・外部送信・実収益なし。　〔コードあり（途中）: `lib/eve-part-sns.ts`〕　[出どころ](../../codex/tasks/415-earn-engine-daily-run.md#L122)<br>
│<br>
● 2026-12-28　**稼ぎ方の設計図を毎日回す束 4-6　問い合わせ返信**　— SNS の固定文に既存 Broker の承認検査、受注後の返信に売り場と手の検査を適用。受信とこの回を一意に照合できず、ココナラには返信禁止の印がある。未対応 3 能力を残す既存試験も維持し、下書きの見本に限定。部品のそろった設計図は 273 / 569。PR #500。配備・外部送信・実収益なし。　〔コードあり（途中）: `lib/eve-part-reply.ts`〕　[出どころ](../../codex/tasks/415-earn-engine-daily-run.md#L127)<br>
│<br>
● 2026-12-28　**稼ぎ方の設計図を毎日回す束 4-4　応募と納品**　— 既存の手で募集を確認し、応募の下書き・手順書の納品前検査まで実装。受注先未接続・納品の委任なし。全体登録はココナラの未対応 3 能力を固定する既存試験に反するため、見本の記録だけにした。部品のそろった設計図は 273 / 569。PR #494。配備・外部送信・実収益なし。　〔コードあり（途中）: `lib/eve-part-gig.ts`〕　[出どころ](../../codex/tasks/415-earn-engine-daily-run.md#L125)<br>
│<br>
● 2026-12-28　**稼ぎ方の設計図を毎日回す束 4-2　デジタル商品**　— 本文と表紙から PDF・CSV・記入用ひな形・PNG を作成。4 点の版と内容を点検し、出品後の公開 URL を確かめてから、表紙と紹介文を本人に渡す。登録・出品・投稿は本人。無料 Worker 版の未確認部品は準備中。部品のそろった設計図は 273 / 569。PR #491。配備・外部送信・実収益なし。　〔コードあり（途中）: `lib/eve-part-digital.ts`〕　[出どころ](../../codex/tasks/415-earn-engine-daily-run.md#L123)<br>
│<br>
● 2026-12-28　**稼ぎ方の設計図を毎日回す束 4-5　音声と縦動画**　— 無料の手元見本で音声と画像・字幕入りの縦動画を作成。15 秒の全 4 区間で画像・字幕・声を読み戻した。Mac 依存で Worker 版・商用利用の確認がなく、既存の制作費を無料扱いできないため登録は保留。部品のそろった設計図は 273 / 569。PR #498。配備・外部送信・実収益なし。　〔コードあり（途中）: `scripts/eve-check-media.mjs`〕　[出どころ](../../codex/tasks/415-earn-engine-daily-run.md#L126)<br>
│<br>
● 2026-12-27　**稼ぎ方の設計図を毎日回す束 3　稼ぐボタン**　— 稼ぐボタンの紙・同意・停止・再開と本人の返事を既存の運転につないだ。委任状を使うのは受注の稼ぎ方を選んだ時だけ。運営の登録席の修正は別コミット。無料クラウド版の未確認部品は準備中。部品のそろった設計図は 58 / 569。PR #484。配備・外部送信・実収益なし。　〔コードあり（途中）: `lib/eve-earn-button-flow.ts`〕　[出どころ](../../codex/tasks/415-earn-engine-daily-run.md#L121)<br>
│<br>
● 2026-12-27　**稼ぎ方の設計図を毎日回す束 1**　— PR #481 で既存の稼ぐ運転に暗号化した回の台帳と日次の1工程実行を追加。無料クラウドのモデル4部品と見出し画像は、Worker 版の見本合格まで準備中。設定は閉じたまま。配備・送信・収益なし。　〔コードあり（途中）: `lib/eve-earn-engine.ts`〕　[出どころ](../../codex/tasks/415-earn-engine-daily-run.md#L119)<br>
│<br>
● 2026-12-27　**続けて任せる・手・Dove を、運営の人だけに開けられる形にする**　— 人を限れる設定は NOAH\_STANDING の 1 つ。手と Dove は、その範囲の中だけで開く（形は Claude の設計）。設定は閉じたまま。本番には未公開。　〔コードあり（設定で閉じている）: `lib/noah-setting-scope.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L20)<br>
│<br>
● 2026-12-27　**稼ぎ方の設計図を毎日回す束 2**　— 部品がそろった 58 / 569 通りから上位 3 件を選び、共通の登録を使い回す。14 日・10 件で続けるか止めるかを判定し、止めたら次へ入れ替える。帳簿は承認・確定した収益と実費だけ。PR #483。配備・送信・実収益なし。　〔コードあり（途中）: `lib/eve-earn-selection.ts`〕　[出どころ](../../codex/tasks/415-earn-engine-daily-run.md#L120)<br>
│<br>
◐ 2026-12-25 18:19　**紹介リンク（選んだ時だけ、共有の URL に番号を足す）**　— 来た本人が登録を押した時だけ結ぶ。数は人を特定せずに数える。お礼は作業票 373 のまま。設定は閉。作業票 402。　〔設計書だけ: `docs/noah/agent-card-and-referral-20261225.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L57)<br>
│<br>
◐ 2026-12-25 18:19　**公式の X アカウントで Agent のカードを知らせる**　— アカウントは新しく作る。URL 入りの型を 1 つ足す案。口コミは作らない。作業票 403（先に 363）。　〔設計書だけ: `docs/noah/agent-card-and-referral-20261225.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L60)<br>
│<br>
◐ 2026-12-25 17:25　**登録の決めは変えない**　— 同じ日の 14:53 の決め（登録の役が進める。本人確認の撮影・CAPTCHA・本人だけの売り場は本人）のまま。　〔設計書だけ: `docs/noah/earn-button-20261225.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L42)<br>
│<br>
◐ 2026-12-25 14:53　**登録は、情報を 1 回入れて、いろいろな所へ**　— 本人に戻るのは、本人確認の撮影・CAPTCHA・売り場が本人だけと決めている所。自動で登録できる先は、今は 1 つ。　〔設計書だけ: `docs/noah/earn-button-20261225.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L132)<br>
│<br>
● 2026-12-25 14:53　**稼ぐ入口を、会話からボタンに変える**　— 最初の 1 回だけ紙に同意し、2 回目からは 1 つ押す形（形は Claude の案）。聞かずに応募まで送れる売り場は、今の表に 0。紙の読み取りは実装。開始・送信と本番公開は未実施。設定は閉じたまま。　〔コードあり（途中）: `lib/eve-earn-button.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L131)<br>
│<br>
◌ 2026-12-25 14:53　**「月200万…50万を配布」は、読み方が決まっていない**　— 3 通りに読める。2026-12-21 の決定とぶつかる読み方がある。決定にしない。計算も表示も作らない。本人に聞く。　〔未確認: `docs/noah/earn-button-20261225.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L133)　（主な分野: お金（決済・払い出し・定期便））<br>
│<br>
◐ 2026-12-25 13:38　**広報は X の公式の口で出す。本数と費用の上限はコード**　— 投稿 1 本 0.015 ドル。URL は入れない。公式の口を通さない出し方は作らない。設定は閉じたまま。　〔設計書だけ: `codex/tasks/363-eve-publicity-x.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L138)<br>
│<br>
● 2026-12-25 06:23　**応募の採点（案を複数作り、作者を隠して選ぶ）**　— Dove のサーバーの流れにつないだ（作業票 361）。採点者の点は仮説で、証拠は返事と採用の数。割れた時は本人が選ぶ。設定は閉じたまま、本物のモデルではまだ動かしていない。　〔コードあり（設定で閉じている）: `lib/noah-proposal-scoring-run.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L159)<br>
│<br>
● 2026-12-25　**「仕事を作る」の最初の 1 種類は AI のインフルエンサー**　— 仮の決め。芯とボタンのコードはある。設定 NOAH\_CREATE は閉。公式の決まりは 2026-12-26 に 3 行ぶん頁を読んだが、5 行とも未確認のまま。本物の送り手は無い。　〔コードあり: `lib/noah-create.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L63)<br>
│<br>
● 2026-12-25　**携帯やMacを操作しない間も案件の処理を進める**　— 権限と確認がそろった工程だけ自動で進め、ほかの案件を止めない。無人の実取引は接続と検収を待つ。　〔コードあり: `scripts/eve-revenue-unattended.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L163)<br>
│<br>
● 2026-12-25　**給付の頁の入金は、本人が確かめた物だけを数える**　— 同じ給付は 1 件。金額は空でもよい。確かめた記録を押し直しで消さない所は Claude の仮の決め。設定は閉じたまま。　〔コードあり（設定で閉じている）: `lib/noah-benefit-finder.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L97)<br>
│<br>
● 2026-12-25　**給付の頁の答えは、既定では端末にも残さない**　— 残すのは本人が選んだ時だけ。施設の共用の端末のため。Claude の決め。切り替えは閉じたまま。　〔コードあり（設定で閉じている）: `lib/noah-benefit-finder.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L119)<br>
│<br>
● 2026-12-25　**決めた時刻に、自分の投稿を 1 回だけ出せる（予約投稿）**　— 設定 NOAH\_SNS\_POSTS は閉。投稿の口を確かめた SNS は 0 個なので、今は出せない。本番の表は未適用。　〔コードあり: `lib/noah-sns-posts.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L49)<br>
│<br>
● 2026-12-25　**SNS の上限に当たった返事は、消さずに待たせて順に返す**　— 仮の決め。7 日（候補）まで。モデルがこれから読む文は 24 時間で消す。　〔コードあり: `lib/noah-sns-engine.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L48)<br>
│<br>
● 2026-12-25　**登録用のChrome拡張をココナラで使う**　— 保存済み情報で個人出品者の初回登録を進める。本人確認は本人に戻す。　〔コードあり: `codex/tasks/157-noah-autofill-everywhere.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L121)<br>
│<br>
● 2026-12-25　**SNS を止めた・直した・つなぎ直した後は、待っていた返事を送らない**　— 仮の決め。許可が後から出ても送らない。その後に来た物だけに返す。　〔コードあり: `lib/noah-sns-store.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md)<br>
│<br>
◐ 2026-12-25　**お年寄りの小さい試しは、お礼のお金を渡さない形で準備する**　— 仮の決め。渡すと決められるのは本人だけ。同意の文と説明の紙は、お礼のお金が無い形。　〔設計書だけ: `docs/noah/pilot-seniors-20261222.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L98)<br>
│<br>
● 2026-12-25　**稼ぎ方の事例集を、一覧に無い型を見つける材料にする**　— Claude の案で、本人の指示ではない。写しは置かず、毎日取りに行く仕組みも作らない。　〔コードあり: `lib/noah-business.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L102)<br>
│<br>
● 2026-12-25　**Macの電源を切った時の応募から入金確認まで**　— 本人が選んだクラウド取引で、売り場の許可、仮払い、独立検収、購入者の受領と銀行の着金を別々に照合する。実取引は専用接続の登録待ち。　〔コードあり: `codex/tasks/318-eve-monthly-orders.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1469)<br>
│<br>
● 2026-12-25　**SNS を止めた・直した・つなぎ直した時、待っていた返事は捨てる**　— 仮の決め。もう一度動かしても、許可が出ても送らない。その後に来た物だけに返す。使えると確かめた SNS は 0 個。　〔コードあり（途中）: `lib/noah-sns-store.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L47)<br>
│<br>
● 2026-12-25　**登録がそろわない手は門で止まる**　— 本人の名義で外へ出す手は、登録エージェントが付いている時だけ。eSIM の人と試しの人だけ。預かるのは番号などの文字だけで、画像は預からない。NOAH\_HANDS は閉じたまま。　〔コードあり: `lib/noah-hand-gate.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L107)　（主な分野: 安全・法律・規約）<br>
│<br>
● 2026-12-24 17:16　**受けるのは、遠隔で、AI だけで終わる仕事だけ**　— 電話・面談・顔・声・現地・居住地・資格・体験談が要る募集を外す。全部の売り場に当てはめる。　〔コードあり: `lib/sky-gig-desk.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L172)<br>
│<br>
● 2026-12-24 16:57　**仕事を取るのは、登録した売り場の全部**　— クラウドワークスを足した。自動で送れない売り場は、文まで作って本人が送る。Upwork は公式の接続口で次に作る。　〔コードあり: `docs/services/noah-earn-venues.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L173)<br>
│<br>
● 2026-12-24 15:09　**Dove を先に作る（応募は本人の Mac から 1 件ずつ）**　— 募集を読む → 門 → 暗号の箱 → 本人の Mac が 1 回だけ送る → 結果を Agent へ。設定は閉じたまま。　〔コードあり: `docs/services/noah-dove.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L174)<br>
│<br>
◐ 2026-12-24　**老人ホーム向けの説明は、老人本人のため**　— 入居している本人に届く物を先に書く。職員が楽になる事を売り文句にしない。説明の紙は下書き。　〔設計書だけ: `docs/noah/pilot-seniors/for-residents.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L120)<br>
│<br>
◐ 2026-12-22　**Agentの仕事は「取る」から「作る」へ進める**　— 本人名義で仕事を取り、お金を生む物を作って育てる。最初に作る物は未定。　〔設計書だけ: `docs/noah/memo-20261222-design.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L178)<br>
│<br>
● 2026-12-22　**給付の申請もれを探すAgent**　— 候補を案内し、回答は端末の中だけで使い、残すのは本人が選んだ時だけ。申請は本人。設定は閉じている。作業票 325。　〔コードあり（設定で閉じている）: `lib/noah-benefit-finder.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L179)<br>
│<br>
◐ 2026-12-22　**お年寄り 5 人の小さい試し**　— まだしていない。同意の文・聞き取り票・記録の表はある。作業票 326。　〔設計書だけ: `docs/noah/pilot-seniors-20261222.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L179)<br>
│<br>
● 2026-12-21　**実利益からAgentの提案と制作手順を選ぶ**　— 同条件の案件で着金と確定直接費、失注を比較し、新規の仕事だけに反映する。根拠の撤回と赤字で標準版に戻す。　〔コードあり: `scripts/eve-revenue-feedback.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L191)<br>
│<br>
● 2026-12-21　**案件を探すAgentと月70万円の目標**　— Cardputer ADVとMacで案件探しと下書きを進める。月ごとの必要件数と照合済みの着金を分ける。　〔コードあり: `scripts/eve-revenue-orders.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L192)<br>
│<br>
● 2026-12-19　**最初の仕事は利用者本人の名義で扱う**　— 会社が一括で受ける案は採用しない。4,000〜5,000人は当時の検討上の目安。 売り場の表は本人の口だけを使う。手の設定は閉じたまま。　〔コードあり（途中）: `lib/noah-business.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L147)<br>
│<br>
● 2026-12-19　**仕事を探す前に本人の登録情報と不足を整理する**　— 利用できる方法と足りない条件を表示し、本人が選ぶ。　〔コードあり（設定で閉じている）: `lib/eve-earn-plan.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L146)<br>
│<br>
○ 2026-12-19　**登録 Agent と回線の継続利用を検討した**　— 月800円は当時の案。料金の現行判断は2026-12-21の日常利用無料の決定を参照。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L145)　（主な分野: eSIM・料金・本人確認）<br>
│<br>
○ 2026-12-19　**自動取得の利用料と通常利用を分けて検討した**　— 自動取得の利用料率は仮の X%、ほかは0%とした当時の案。最新の料金は2026-12-21の決定を参照。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L143)　（主な分野: お金（決済・払い出し・定期便））<br>
│<br>
● 2026-12-18　**案件別の担当と着金の照合**　— Mac で公開募集を確認し、制作担当の試作から応募・受注・納品・検収・入金の照合までを分ける。月 30 万円は端末別の目標。実取引は未接続。　〔コードあり: `scripts/eve-revenue-run.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L211)<br>
│<br>
● 2026-12-18　**Noah の取引接続の確認**　— Mac で事業者・権限と入金を別々に照合。実取引用の署名元は未接続。　〔コードあり: `scripts/eve-revenue-connection.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L208)<br>
│<br>
● 2026-12-18　**Eve が本人名義で仕事を取り、会社ではまとめて受けない**　— 2026-12-18 の本人決定。会社の名義でまとめて受ける経路を閉じ、本人名義と本人の操作範囲を売り場ごとの根拠で確かめる。　〔コードあり: `lib/noah-hands.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L157)<br>
│<br>
● 2026-12-18　**個人と会社を分けた事業への再投資**　— Mac で着金と費用を照合し、名義ごとの留保と上限を守って事業への再投資案を作る。支出は行わない。 再投資に使った割合と前の月の割合を、個人と会社で別々に出す。　〔コードあり: `scripts/eve-reinvestment.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L205)　（主な分野: お金（決済・払い出し・定期便））<br>
│<br>
● 2026-12-18　**登録が足りない時は、足すと何が増えるかを言う**　— 応募できる売り場と稼ぎ方が、いくつ増えるかを出す。額は約束しない。設定 EVE\_EARN\_PHRASE は閉じたまま。　〔コードあり（設定で閉じている）: `lib/eve-earn-plan.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L141)<br>
│<br>
● 2026-12-14 03:56　**Dove の選び方: 見方の組み合わせ**　— Dove（03:52 のメモの設計書。PR #363）がどの稼ぎ方から取りに行くかを、本人が「見方」の組み合わせで決める。公式の種 3 つと本人の組。取りに行く・登録する・出すは Dove と手が受け持ち、2 つ目を作らない。切り替え NOAH\_REWARD\_LENS（設計書 7 章、作業票 299）。　〔コードあり: `lib/noah-reward-lens.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L241)<br>
│<br>
● 2026-12-14 03:52　**仕事を取ってくる Agent を完全自動にする（Dove）**　— 外へ出す操作は手だけ。門 8 条件。自動が初期値。指示書 160 の問い 5 は閉じる。作業票 293・294・296。　〔コードあり: `docs/noah/dove-and-registration-20261214.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L249)<br>
│<br>
◌ 2026-12-14　**登録情報 Agent を使って収益の試作を繰り返す**　— 仕事の発見、Agent の生成、実行、改善を利用者が止めるまで繰り返す。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L235)<br>
│<br>
● 2026-12-14　**売り場への道は 3 本（会社の口・Agent 向けの口・本人の口）**　— 本人の口は、手が本人の端末で動く時だけ。確認待ち。　〔コードあり: `lib/noah-business.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L252)<br>
│<br>
● 2026-12-14　**登録情報 Agent で、仕事の発見・Agent の生成・実行・改善を繰り返す**　— 本人が止めるまで繰り返す。作業票 275 の続き。　〔コードあり: `scripts/eve-revenue-loop.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L235)<br>
│<br>
● 2026-12-14　**収益案件の探索・試作・改善を、Noah のクラウドで止めるまで繰り返す**　— Mac を閉じても止まらない。作業票 275 の続き。　〔コードあり: `lib/eve-revenue-cloud.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L232)<br>
│<br>
● 2026-12-14　**Noah のクラウドで収益案件の探索と試作を続ける**　— Mac を閉じても、利用者が止めるまで収益案件の探索・試作・改善を繰り返す。　〔コードあり: `lib/eve-revenue-cloud.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L232)<br>
│<br>
● 2026-12-10 21:03　**Eve で、コメント自動返信のような「方程式」を作れる**　— 公式の答えが無い時は Eve に送って「作る」を押せば使える流れ。予約投稿は別の点に分けた。　〔コードあり: `components/noah-sns.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1440)<br>
│<br>
● 2026-12-09　**利用者がXでいいねした投稿を「いいね係」Agentが読み自動で進める**　— 取り込む・作業依頼・内容に合わせるの3道。お金・送信・公開は除く。like.createの通知が主。　〔コードあり: `app/api/noah/x-likes/route.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1432)<br>
│<br>
● 2026-12-05　**プロフィールにココナラを作品として載せる**　— 自作Agentは保存先ごとに読み込んで作品として表示する。　〔コードあり: `components/noah-profile-portfolio.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L438)<br>
│<br>
◐ 2026-12-04 03:29　**稼ぎ方の設計図にお金の受け取り方の印を足した**　— 会社が売主・紹介料だけ・本人が受ける。根拠の文が無い物は会社で受けない。並びに +10・+5。　〔設計書だけ: `docs/noah/spec-122-business-blueprints.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L513)<br>
│<br>
● 2026-12-04 03:29　**小さな道具の入口は /tools・決済は Stripe 直接**　— 鍵1つで全部有料。値段などは環境変数で、そろうまで売らない。値段候補は月300円・US$2。　〔コードあり: `app/tools/route.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L515)<br>
│<br>
● 2026-12-04 01:28　**「仕事・配給」メニューと仕事を回す仕組み**　— 右上「…」に参加・スマホ参加・記録（指示書160の4.10）。営業Agentは下書きで止める。配給の反映は後。　〔コードあり: `components/noah-management-groups.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L420)<br>
│<br>
◐ 2026-12-04　**エージェントエンジニアへの支援は、まず記録の段だけ作る**　— 利用量は同じ仕事の記録から読む。支援候補は運営画面に出す。支援金・額などは未決定。　〔設計書だけ: `docs/services/eve-noah-agent-fund.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L460)<br>
│<br>
● 2026-12-04　**会社で紹介料を受けてよい根拠を決めた**　— A8.net ともしもアフィリエイトを根拠に（NOAH\_COMPANY\_BASIS）。読めない会社は根拠にしない。率・金額は変えない。　〔コードあり: `lib/noah-business.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L502)<br>
│<br>
◐ 2026-12-04　**農家の紹介と定期便の設計レビューを記録**　— 農家との交流、Noah・Eveの再利用、Agentの利益による定期便の継続を個別に検証する。　〔設計書だけ: `docs/noah/eve-distribution-and-rewards.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L496)<br>
│<br>
● 2026-12-03　**小さな道具（拡張機能・Webの道具）を売る稼ぎ方**　— 考える役が選び作る役が作る。無料の回数のあと少額。保存の道具は作らない。値段などは未決。　〔コードあり: `lib/noah-tool-license.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L517)<br>
│<br>
○ 2026-12-01　**会員が見つけた農家をPrincetonの希望者につなぐ工程**　— ホーランドヴィレッジの会員が見つけた農家のやり取りの成果を返し、運営が定期便への採用を判断する。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L540)<br>
│<br>
○ 2026-12-01　**PrincetonとHolland Villageの接点をつくる**　— 会員が見つける農家や品物を起点に、双方から相談や仕事を始められるようにする。Noah・Eve・定期便の指針。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L542)<br>

## 2026-11

● 2026-11-29　**収益業務パックの操作をタイムライン内で開き、初回の売上はプロフィールから**　〔コードあり: `scripts/package-noah-revenue.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1414)<br>
│<br>
● 2026-11-29　**ココナラ・出典整理・記事の無料版メーカーをタイムラインに載せる**　— カードから既存Toolの詳細を開く。　〔コードあり: `components/noah-coconala.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1413)<br>
│<br>
◐ 2026-11-26　**初回の仕事は無料クラウド累計150分まで**　— 上限後も成果・納品・振込確認は使える。着金照合の後に有料クラウドを案内。　〔設計書だけ: `docs/noah/trial-300-profit.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L612)<br>
│<br>
◐ 2026-11-26　**パッケージ化とボタン一つの開始（再掲）**　— 352行と同じ内容。　〔設計書だけ: `docs/noah/spec-110-shelf.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L671)<br>
│<br>
◐ 2026-11-26　**利用前に月の受取見込みの平均を計算して示す**　— 前提付き試算と確定実績を区別。費用・0円・赤字・本人の作業を含める。　〔設計書だけ: `docs/noah/spec-110-shelf.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L643)<br>
│<br>
◐ 2026-11-26　**ココナラ等の受注型を無料枠で提供**　— 実eSIMは原資確保後。収益の帰属は案件ごと。最初は本人名義と運営名義を別案件で試す。　〔設計書だけ: `docs/noah/esim-recurring-work-implementation.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L639)<br>
│<br>
◐ 2026-11-26　**Agentをパッケージ化しボタン一つで開始**　— 月額800円eSIMに標準5件・Pro18件の接続は料金案として検討。　〔設計書だけ: `docs/noah/spec-110-shelf.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L671)<br>
│<br>
◐ 2026-11-25　**収益3担当の順序管理・Work保存を無料クラウドへ**　— Mac停止中も携帯で開始・成果確認・停止できる。　〔設計書だけ: `docs/services/noah-cloud-agents.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L653)<br>
│<br>
◐ 2026-11-25　**携帯から収益業務Agentを実行し、必要なら登録情報を保存**　— 匿名無料経路は登録不要。ADBでPixelへ接続。秘密の保存は登録先が決まるまで行わない。　〔設計書だけ: `docs/services/noah-cloud-agents.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L655)<br>
│<br>
◐ 2026-11-25　**収益3担当は無料クラウドでMac非依存に実行**　— PCと携帯を同じ画面・導線に揃える。　〔設計書だけ: `docs/services/noah-cloud-agents.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L658)<br>
│<br>
◐ 2026-11-25　**公開収益系Agentをパッケージ化し一括実行**　— 本人分はeSIMを介さない無料クラウド直接接続。一般利用者の料金は変えない。task131。　〔設計書だけ: `docs/services/noah-cloud-agents.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L657)<br>
│<br>
◐ 2026-11-24 13:36　**稼ぐ設計図の平均には 0 円や赤字も入れる**　— 470件を全部試すのは公開の数字で見積もる。目的で完成するAgentは最初は無料。OSSは自分で動くものを数える。　〔設計書だけ: `docs/noah/business-blueprints-average.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L693)<br>
│<br>
● 2026-11-24 02:20　**300人の試行は目安3か月。買い手の割合は段1で測る**　— 試行中は定期便も配らない。会社が回すAgentの売上が月約44万円を超えてから600円超。　〔コードあり: `components/noah-trial-entry.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L714)<br>
│<br>
◐ 2026-11-22　**回すのは会社、名義は当面ノエル個人。予算は稼いだ分だけ**　— 最初1万円＋承認済み収益−使った額。Eveは足りない工程をLLMで作り、試験に通った物だけ使う。　〔設計書だけ: `docs/noah/spec-122-business-blueprints.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L774)<br>
│<br>
◐ 2026-11-22　**ココナラの返信・応募・納品を専用の画面なしChromeで実行**　— 本人のMacで別の作業を続けられる。　〔設計書だけ: `docs/services/noah-screenless.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L759)<br>
│<br>
◐ 2026-11-22　**法人si導入準備をNoah掲載まで実装**　— 会員登録を前提にしない。相談本文を保存せず、公開相談と本人用運営を分離。　〔設計書だけ: `docs/services/noah-revenue-combinations.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L747)<br>
│<br>
○ 2026-11-22　**公開Agent一覧と提携済み案件を継続照合する**　— 名前/分野の類似は候補止まり。動作証拠・提携・鮮度が揃った物だけ公開/実行へ。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L1275)<br>
│<br>
● 2026-11-22　**レントラックス案件の相談・運営の両AgentをNoahに**　— 公開情報と本人用の非公開台帳を分離。ASPの媒体許可・成果承認を確認前に昇格しない。　〔コードあり: `lib/eve-combination-catalog.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L748)<br>
│<br>
◐ 2026-11-22　**稼ぎ方の設計図433件を作り工程を auto・tap・human・review **　— アフィ登録から入金確認までの一連を自動化。確かめたエージェントだけを当てる。task122。　〔設計書だけ: `docs/noah/spec-122-business-blueprints.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L773)<br>
│<br>
◐ 2026-11-22　**推し活のAgentは公式情報の自動収集とずれの解消に絞る**　— 当落と宿/交通のずれ、公式リセール・詐欺の注意。申込・予約・取消は本人が押す。　〔設計書だけ: `docs/noah/business-blueprints-average.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L771)<br>
│<br>
● 2026-11-22　**DaisukeのココナラAgentで案件探索と提案の下書き**　— 下書き専用経路には外部送信を設けず、Noahから停止しても成果を保持。　〔コードあり: `app/coconala-team/page.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L744)<br>
│<br>
◐ 2026-11-22　**推し活の手伝いはNoahのAgent1つ。購入代行は後回し**　— 設計図に推し活37件を足す。抽選自動申込・転売・買い占め・CAPTCHA回避は作らない。task122・11章。　〔設計書だけ: `docs/noah/business-blueprints-average.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L772)<br>
│<br>
○ 2026-11-22　**法人si導入AgentのASP取得は認証済みChromeから必要列だけ**　— 0件・未接続・取得失敗・期限切れを分ける。銀行着金に昇格しない（task101/PR #374）。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L1269)<br>
│<br>
◐ 2026-11-22　**法人si導入準備を実装（集客・ASP成果承認・入金照合・掲載）**　— 利用者の会員登録を前提にしない。相談本文を保存せず、ASPの承認・入金を推測しない。　〔設計書だけ: `docs/structure/04-eve-noa-amc-sky.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L747)<br>
│<br>
◐ 2026-11-22　**法人si導入は一連の工程の継続実行と接続証拠を必須とする**　— 集客公開→相談→成果取得→承認追跡→入金照合→改善。手動取込画面は完了条件にしない。　〔設計書だけ: `docs/services/noah-revenue-combinations.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L745)<br>
│<br>
○ 2026-11-22　**実botとASP成果案件の組み合わせを正本化**　— 対応関係・提携・媒体・成果条件・期限を独立検証。金融取引は含めない。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L1271)<br>
│<br>
○ 2026-11-22　**WordPress保守・EC制作2件で既存ブログと自社Xの導線を改善**　— 6時間の成果取得に改善運用を加える。広告費・新規契約なし。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L1280)<br>
│<br>
○ 2026-11-22　**法人相談は登録済み媒体の記事を介する紹介方式**　— 正式広告タグは原文保持。相談IDを広告URLへ追加せず、成果を個別相談へ推測帰属しない。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L1273)<br>
│<br>
○ 2026-11-22　**提携済みWordPress保守・EC制作へ公開サイト診断を接続**　— 許可された公開URLのみ診断し、登録済み媒体の原文広告へ案内。自動申込はしない。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L1278)<br>
│<br>
○ 2026-11-21　**作者向けにコメント起点の改善・リファクタリング運用パッケージ**　— コメント分類→承認→修正→回帰試験→PR納品。価格未指定で初期は個別見積もり。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L1222)<br>
│<br>
● 2026-11-21　**継続改善パッケージの受付をメール(smash@avoado.si)へ変更**　— Web申込フォーム・受付履歴・運営一覧・新規保存APIを廃止し、メール作成リンクを置く。　〔コードあり: `components/noah-developer-maintenance.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1224)<br>
│<br>
● 2026-11-20 23:44　**収益化できそうな形で300人に出す**　— 稼げる額は約束せず300人で測る。30→100→300の段。　〔コードあり: `app/api/noah/trial/route.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L875)<br>
│<br>
◌ 2026-11-18　**完全自動化する。ココナラの送信は自動を初期値に**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L902)<br>
│<br>
◌ 2026-11-18　**売る型は広く。好きな事だけやり、運用は全部自動**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L903)<br>
│<br>
◌ 2026-11-18　**提案：携帯が出すのは計算でなく人の確認**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L907)<br>
│<br>
◌ 2026-11-18　**提案（不採用）：ココナラは自動巡回しない**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L906)<br>
│<br>
◌ 2026-11-18　**anicca-products と同じ事をココナラで**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L905)<br>
│<br>
◌ 2026-11-15　**SKYのペルソナはかいや。組合せを判断する算法が最重要**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L908)<br>
│<br>
◌ 2026-11-15　**SKYは仕事がある人とない人の2つに向ける**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L909)<br>

## 2026-10

◌ 2026-10-16　**漫画プラットフォーム：声が4コマになる**　— 録音した声が4コマに。絵日記の感じで図解して覚える。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1095)<br>
│<br>
◌ 2026-10-10　**リゾートトラスト方式のからくりを組み込む**　— 福利厚生で不動産を持ち月1回泊まれる、使わない日は貸し出す。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1073)<br>

## 2026-09

◌ 2026-09-15　**ハブ候補：サブスクの台帳（経済指標データ）**　— 何に使ったかを把握する台帳。年代別の利用傾向など経済指標データが取れる。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1025)<br>
│<br>
◌ 2026-09-15　**まずメルカリ自動化を極めてからハブに接続**　— 稼げることを証明→ハブに接続→他ツールに広げる。各開発者が自分のツールを改善してハブに載せる。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1019)<br>
│<br>
◌ 2026-09-15　**何も持たない人でも小さく稼げる（月40万円程度）**　— 完全自動化で月40万円程度。3万人に広がれば社会に貢献できる発明。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1022)<br>
│<br>
◌ 2026-09-12　**陰謀論系にOSを3,000円程度で売る案**　— メルカリで5G対策のネジが売れている。メルカリMCPで説明文を自動生成し出品。ソフト単体は売れない（09-14）。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L984)<br>
│<br>
◌ 2026-09-08　**マッチングアプリ自動返信ツール（Tinder）**　— マッチングアプリ自動返信ツール（Tinder）。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L967)<br>
│<br>
◌ 2026-09-04　**GTAに入れる動画自動化ツール（YouTube）**　— 台本から自動投稿・運営までボタンひとつ（Higgsfield経由）。自動化の画面をジャックされないようにしたい。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L960)<br>
│<br>
◌ 2026-09-02　**今入れる機能：ココナラ・米国版・申請自動化**　— ココナラとアメリカ版ココナラ、アプリを作って運営・更新できる機能、申請自動化ツール。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L945)<br>

## 2026-08

◌ 2026-08-31　**ドラえもんの売り先：教材・Telegram層・substack**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L935)<br>
│<br>
◌ 2026-08-31　**販促：五人紹介でクーポン、Twitterで競合と同じ投稿**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L936)<br>
│<br>
◌ 2026-08-27　**ドラえもんの価値付与：動画自動化・通知**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L932)<br>
│<br>
◌ 2026-08-27　**ドラえもんの宣伝：YouTubeでAIツール解説**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L931)<br>
● 2026-12-27　**続けて任せる・手・Dove を、運営の人だけに開けられる形にする**　— 人を限れる設定は NOAH\_STANDING の 1 つ。手と Dove は、その範囲の中だけで開く（形は Claude の設計）。設定は閉じたまま。本番には未公開。　〔コードあり（設定で閉じている）: `lib/noah-setting-scope.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L21)<br>
◐ 2026-12-25 18:19　**紹介リンク（選んだ時だけ、共有の URL に番号を足す）**　— 来た本人が登録を押した時だけ結ぶ。数は人を特定せずに数える。お礼は作業票 373 のまま。設定は閉。作業票 402。　〔設計書だけ: `docs/noah/agent-card-and-referral-20261225.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L58)<br>
◐ 2026-12-25 18:19　**公式の X アカウントで Agent のカードを知らせる**　— アカウントは新しく作る。URL 入りの型を 1 つ足す案。口コミは作らない。作業票 403（先に 363）。　〔設計書だけ: `docs/noah/agent-card-and-referral-20261225.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L61)<br>
◐ 2026-12-25 17:25　**登録の決めは変えない**　— 同じ日の 14:53 の決め（登録の役が進める。本人確認の撮影・CAPTCHA・本人だけの売り場は本人）のまま。　〔設計書だけ: `docs/noah/earn-button-20261225.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L43)<br>
◐ 2026-12-25 14:53　**登録は、情報を 1 回入れて、いろいろな所へ**　— 本人に戻るのは、本人確認の撮影・CAPTCHA・売り場が本人だけと決めている所。自動で登録できる先は、今は 1 つ。　〔設計書だけ: `docs/noah/earn-button-20261225.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L133)<br>
● 2026-12-25 14:53　**稼ぐ入口を、会話からボタンに変える**　— 最初の 1 回だけ紙に同意し、2 回目からは 1 つ押す形（形は Claude の案）。聞かずに応募まで送れる売り場は、今の表に 0。紙の読み取りは実装。開始・送信と本番公開は未実施。設定は閉じたまま。　〔コードあり（途中）: `lib/eve-earn-button.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L132)<br>
◌ 2026-12-25 14:53　**「月200万…50万を配布」は、読み方が決まっていない**　— 3 通りに読める。2026-12-21 の決定とぶつかる読み方がある。決定にしない。計算も表示も作らない。本人に聞く。　〔未確認: `docs/noah/earn-button-20261225.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L134)　（主な分野: お金（決済・払い出し・定期便））<br>
◐ 2026-12-25 13:38　**広報は X の公式の口で出す。本数と費用の上限はコード**　— 投稿 1 本 0.015 ドル。URL は入れない。公式の口を通さない出し方は作らない。設定は閉じたまま。　〔設計書だけ: `codex/tasks/363-eve-publicity-x.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L139)<br>
● 2026-12-25 06:23　**応募の採点（案を複数作り、作者を隠して選ぶ）**　— Dove のサーバーの流れにつないだ（作業票 361）。採点者の点は仮説で、証拠は返事と採用の数。割れた時は本人が選ぶ。設定は閉じたまま、本物のモデルではまだ動かしていない。　〔コードあり（設定で閉じている）: `lib/noah-proposal-scoring-run.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L160)<br>
● 2026-12-25　**「仕事を作る」の最初の 1 種類は AI のインフルエンサー**　— 仮の決め。芯とボタンのコードはある。設定 NOAH\_CREATE は閉。公式の決まりは 2026-12-26 に 3 行ぶん頁を読んだが、5 行とも未確認のまま。本物の送り手は無い。　〔コードあり: `lib/noah-create.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L64)<br>
● 2026-12-25　**携帯やMacを操作しない間も案件の処理を進める**　— 権限と確認がそろった工程だけ自動で進め、ほかの案件を止めない。無人の実取引は接続と検収を待つ。　〔コードあり: `scripts/eve-revenue-unattended.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L164)<br>
● 2026-12-25　**給付の頁の入金は、本人が確かめた物だけを数える**　— 同じ給付は 1 件。金額は空でもよい。確かめた記録を押し直しで消さない所は Claude の仮の決め。設定は閉じたまま。　〔コードあり（設定で閉じている）: `lib/noah-benefit-finder.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L98)<br>
● 2026-12-25　**給付の頁の答えは、既定では端末にも残さない**　— 残すのは本人が選んだ時だけ。施設の共用の端末のため。Claude の決め。切り替えは閉じたまま。　〔コードあり（設定で閉じている）: `lib/noah-benefit-finder.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L120)<br>
● 2026-12-25　**決めた時刻に、自分の投稿を 1 回だけ出せる（予約投稿）**　— 設定 NOAH\_SNS\_POSTS は閉。投稿の口を確かめた SNS は 0 個なので、今は出せない。本番の表は未適用。　〔コードあり: `lib/noah-sns-posts.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L50)<br>
● 2026-12-25　**SNS の上限に当たった返事は、消さずに待たせて順に返す**　— 仮の決め。7 日（候補）まで。モデルがこれから読む文は 24 時間で消す。　〔コードあり: `lib/noah-sns-engine.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L49)<br>
● 2026-12-25　**登録用のChrome拡張をココナラで使う**　— 保存済み情報で個人出品者の初回登録を進める。本人確認は本人に戻す。　〔コードあり: `codex/tasks/157-noah-autofill-everywhere.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L122)<br>
◐ 2026-12-25　**お年寄りの小さい試しは、お礼のお金を渡さない形で準備する**　— 仮の決め。渡すと決められるのは本人だけ。同意の文と説明の紙は、お礼のお金が無い形。　〔設計書だけ: `docs/noah/pilot-seniors-20261222.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L99)<br>
● 2026-12-25　**稼ぎ方の事例集を、一覧に無い型を見つける材料にする**　— Claude の案で、本人の指示ではない。写しは置かず、毎日取りに行く仕組みも作らない。　〔コードあり: `lib/noah-business.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L103)<br>
● 2026-12-25　**Macの電源を切った時の応募から入金確認まで**　— 本人が選んだクラウド取引で、売り場の許可、仮払い、独立検収、購入者の受領と銀行の着金を別々に照合する。実取引は専用接続の登録待ち。　〔コードあり: `codex/tasks/318-eve-monthly-orders.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1470)<br>
● 2026-12-25　**SNS を止めた・直した・つなぎ直した時、待っていた返事は捨てる**　— 仮の決め。もう一度動かしても、許可が出ても送らない。その後に来た物だけに返す。使えると確かめた SNS は 0 個。　〔コードあり（途中）: `lib/noah-sns-store.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L48)<br>
● 2026-12-25　**登録がそろわない手は門で止まる**　— 本人の名義で外へ出す手は、登録エージェントが付いている時だけ。eSIM の人と試しの人だけ。預かるのは番号などの文字だけで、画像は預からない。NOAH\_HANDS は閉じたまま。　〔コードあり: `lib/noah-hand-gate.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L108)　（主な分野: 安全・法律・規約）<br>
● 2026-12-24 17:16　**受けるのは、遠隔で、AI だけで終わる仕事だけ**　— 電話・面談・顔・声・現地・居住地・資格・体験談が要る募集を外す。全部の売り場に当てはめる。　〔コードあり: `lib/sky-gig-desk.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L173)<br>
● 2026-12-24 16:57　**仕事を取るのは、登録した売り場の全部**　— クラウドワークスを足した。自動で送れない売り場は、文まで作って本人が送る。Upwork は公式の接続口で次に作る。　〔コードあり: `docs/services/noah-earn-venues.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L174)<br>
● 2026-12-24 15:09　**Dove を先に作る（応募は本人の Mac から 1 件ずつ）**　— 募集を読む → 門 → 暗号の箱 → 本人の Mac が 1 回だけ送る → 結果を Agent へ。設定は閉じたまま。　〔コードあり: `docs/services/noah-dove.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L175)<br>
◐ 2026-12-24　**老人ホーム向けの説明は、老人本人のため**　— 入居している本人に届く物を先に書く。職員が楽になる事を売り文句にしない。説明の紙は下書き。　〔設計書だけ: `docs/noah/pilot-seniors/for-residents.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L121)<br>
◐ 2026-12-22　**Agentの仕事は「取る」から「作る」へ進める**　— 本人名義で仕事を取り、お金を生む物を作って育てる。最初に作る物は未定。　〔設計書だけ: `docs/noah/memo-20261222-design.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L179)<br>
● 2026-12-22　**給付の申請もれを探すAgent**　— 候補を案内し、回答は端末の中だけで使い、残すのは本人が選んだ時だけ。申請は本人。設定は閉じている。作業票 325。　〔コードあり（設定で閉じている）: `lib/noah-benefit-finder.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L180)<br>
◐ 2026-12-22　**お年寄り 5 人の小さい試し**　— まだしていない。同意の文・聞き取り票・記録の表はある。作業票 326。　〔設計書だけ: `docs/noah/pilot-seniors-20261222.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L180)<br>
● 2026-12-21　**実利益からAgentの提案と制作手順を選ぶ**　— 同条件の案件で着金と確定直接費、失注を比較し、新規の仕事だけに反映する。根拠の撤回と赤字で標準版に戻す。　〔コードあり: `scripts/eve-revenue-feedback.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L192)<br>
● 2026-12-21　**案件を探すAgentと月70万円の目標**　— Cardputer ADVとMacで案件探しと下書きを進める。月ごとの必要件数と照合済みの着金を分ける。　〔コードあり: `scripts/eve-revenue-orders.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L193)<br>
● 2026-12-19　**最初の仕事は利用者本人の名義で扱う**　— 会社が一括で受ける案は採用しない。4,000〜5,000人は当時の検討上の目安。 売り場の表は本人の口だけを使う。手の設定は閉じたまま。　〔コードあり（途中）: `lib/noah-business.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L148)<br>
● 2026-12-19　**仕事を探す前に本人の登録情報と不足を整理する**　— 利用できる方法と足りない条件を表示し、本人が選ぶ。　〔コードあり（設定で閉じている）: `lib/eve-earn-plan.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L147)<br>
○ 2026-12-19　**登録 Agent と回線の継続利用を検討した**　— 月800円は当時の案。料金の現行判断は2026-12-21の日常利用無料の決定を参照。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L146)　（主な分野: eSIM・料金・本人確認）<br>
○ 2026-12-19　**自動取得の利用料と通常利用を分けて検討した**　— 自動取得の利用料率は仮の X%、ほかは0%とした当時の案。最新の料金は2026-12-21の決定を参照。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L144)　（主な分野: お金（決済・払い出し・定期便））<br>
● 2026-12-18　**案件別の担当と着金の照合**　— Mac で公開募集を確認し、制作担当の試作から応募・受注・納品・検収・入金の照合までを分ける。月 30 万円は端末別の目標。実取引は未接続。　〔コードあり: `scripts/eve-revenue-run.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L212)<br>
● 2026-12-18　**Noah の取引接続の確認**　— Mac で事業者・権限と入金を別々に照合。実取引用の署名元は未接続。　〔コードあり: `scripts/eve-revenue-connection.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L209)<br>
● 2026-12-18　**Eve が本人名義で仕事を取り、会社ではまとめて受けない**　— 2026-12-18 の本人決定。会社の名義でまとめて受ける経路を閉じ、本人名義と本人の操作範囲を売り場ごとの根拠で確かめる。　〔コードあり: `lib/noah-hands.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L158)<br>
● 2026-12-18　**個人と会社を分けた事業への再投資**　— Mac で着金と費用を照合し、名義ごとの留保と上限を守って事業への再投資案を作る。支出は行わない。 再投資に使った割合と前の月の割合を、個人と会社で別々に出す。　〔コードあり: `scripts/eve-reinvestment.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L206)　（主な分野: お金（決済・払い出し・定期便））<br>
● 2026-12-18　**登録が足りない時は、足すと何が増えるかを言う**　— 応募できる売り場と稼ぎ方が、いくつ増えるかを出す。額は約束しない。設定 EVE\_EARN\_PHRASE は閉じたまま。　〔コードあり（設定で閉じている）: `lib/eve-earn-plan.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L142)<br>
● 2026-12-14 03:56　**Dove の選び方: 見方の組み合わせ**　— Dove（03:52 のメモの設計書。PR #363）がどの稼ぎ方から取りに行くかを、本人が「見方」の組み合わせで決める。公式の種 3 つと本人の組。取りに行く・登録する・出すは Dove と手が受け持ち、2 つ目を作らない。切り替え NOAH\_REWARD\_LENS（設計書 7 章、作業票 299）。　〔コードあり: `lib/noah-reward-lens.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L242)<br>
● 2026-12-14 03:52　**仕事を取ってくる Agent を完全自動にする（Dove）**　— 外へ出す操作は手だけ。門 8 条件。自動が初期値。指示書 160 の問い 5 は閉じる。作業票 293・294・296。　〔コードあり: `docs/noah/dove-and-registration-20261214.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L250)<br>
◌ 2026-12-14　**登録情報 Agent を使って収益の試作を繰り返す**　— 仕事の発見、Agent の生成、実行、改善を利用者が止めるまで繰り返す。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L236)<br>
● 2026-12-14　**売り場への道は 3 本（会社の口・Agent 向けの口・本人の口）**　— 本人の口は、手が本人の端末で動く時だけ。確認待ち。　〔コードあり: `lib/noah-business.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L253)<br>
● 2026-12-14　**登録情報 Agent で、仕事の発見・Agent の生成・実行・改善を繰り返す**　— 本人が止めるまで繰り返す。作業票 275 の続き。　〔コードあり: `scripts/eve-revenue-loop.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L236)<br>
● 2026-12-14　**収益案件の探索・試作・改善を、Noah のクラウドで止めるまで繰り返す**　— Mac を閉じても止まらない。作業票 275 の続き。　〔コードあり: `lib/eve-revenue-cloud.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L233)<br>
● 2026-12-14　**Noah のクラウドで収益案件の探索と試作を続ける**　— Mac を閉じても、利用者が止めるまで収益案件の探索・試作・改善を繰り返す。　〔コードあり: `lib/eve-revenue-cloud.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L233)<br>
● 2026-12-10 21:03　**Eve で、コメント自動返信のような「方程式」を作れる**　— 公式の答えが無い時は Eve に送って「作る」を押せば使える流れ。予約投稿は別の点に分けた。　〔コードあり: `components/noah-sns.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1441)<br>
● 2026-12-09　**利用者がXでいいねした投稿を「いいね係」Agentが読み自動で進める**　— 取り込む・作業依頼・内容に合わせるの3道。お金・送信・公開は除く。like.createの通知が主。　〔コードあり: `app/api/noah/x-likes/route.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1433)<br>
● 2026-12-05　**プロフィールにココナラを作品として載せる**　— 自作Agentは保存先ごとに読み込んで作品として表示する。　〔コードあり: `components/noah-profile-portfolio.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L439)<br>
◐ 2026-12-04 03:29　**稼ぎ方の設計図にお金の受け取り方の印を足した**　— 会社が売主・紹介料だけ・本人が受ける。根拠の文が無い物は会社で受けない。並びに +10・+5。　〔設計書だけ: `docs/noah/spec-122-business-blueprints.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L514)<br>
● 2026-12-04 03:29　**小さな道具の入口は /tools・決済は Stripe 直接**　— 鍵1つで全部有料。値段などは環境変数で、そろうまで売らない。値段候補は月300円・US$2。　〔コードあり: `app/tools/route.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L516)<br>
● 2026-12-04 01:28　**「仕事・配給」メニューと仕事を回す仕組み**　— 右上「…」に参加・スマホ参加・記録（指示書160の4.10）。営業Agentは下書きで止める。配給の反映は後。　〔コードあり: `components/noah-management-groups.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L421)<br>
◐ 2026-12-04　**エージェントエンジニアへの支援は、まず記録の段だけ作る**　— 利用量は同じ仕事の記録から読む。支援候補は運営画面に出す。支援金・額などは未決定。　〔設計書だけ: `docs/services/eve-noah-agent-fund.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L461)<br>
● 2026-12-04　**会社で紹介料を受けてよい根拠を決めた**　— A8.net ともしもアフィリエイトを根拠に（NOAH\_COMPANY\_BASIS）。読めない会社は根拠にしない。率・金額は変えない。　〔コードあり: `lib/noah-business.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L503)<br>
◐ 2026-12-04　**農家の紹介と定期便の設計レビューを記録**　— 農家との交流、Noah・Eveの再利用、Agentの利益による定期便の継続を個別に検証する。　〔設計書だけ: `docs/noah/eve-distribution-and-rewards.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L497)<br>
● 2026-12-03　**小さな道具（拡張機能・Webの道具）を売る稼ぎ方**　— 考える役が選び作る役が作る。無料の回数のあと少額。保存の道具は作らない。値段などは未決。　〔コードあり: `lib/noah-tool-license.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L518)<br>
○ 2026-12-01　**会員が見つけた農家をPrincetonの希望者につなぐ工程**　— ホーランドヴィレッジの会員が見つけた農家のやり取りの成果を返し、運営が定期便への採用を判断する。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L541)<br>
○ 2026-12-01　**PrincetonとHolland Villageの接点をつくる**　— 会員が見つける農家や品物を起点に、双方から相談や仕事を始められるようにする。Noah・Eve・定期便の指針。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L543)<br>
● 2026-11-29　**収益業務パックの操作をタイムライン内で開き、初回の売上はプロフィールから**　〔コードあり: `scripts/package-noah-revenue.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1415)<br>
● 2026-11-29　**ココナラ・出典整理・記事の無料版メーカーをタイムラインに載せる**　— カードから既存Toolの詳細を開く。　〔コードあり: `components/noah-coconala.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1414)<br>
◐ 2026-11-26　**初回の仕事は無料クラウド累計150分まで**　— 上限後も成果・納品・振込確認は使える。着金照合の後に有料クラウドを案内。　〔設計書だけ: `docs/noah/trial-300-profit.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L613)<br>
◐ 2026-11-26　**パッケージ化とボタン一つの開始（再掲）**　— 352行と同じ内容。　〔設計書だけ: `docs/noah/spec-110-shelf.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L672)<br>
◐ 2026-11-26　**利用前に月の受取見込みの平均を計算して示す**　— 前提付き試算と確定実績を区別。費用・0円・赤字・本人の作業を含める。　〔設計書だけ: `docs/noah/spec-110-shelf.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L644)<br>
◐ 2026-11-26　**ココナラ等の受注型を無料枠で提供**　— 実eSIMは原資確保後。収益の帰属は案件ごと。最初は本人名義と運営名義を別案件で試す。　〔設計書だけ: `docs/noah/esim-recurring-work-implementation.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L640)<br>
◐ 2026-11-26　**Agentをパッケージ化しボタン一つで開始**　— 月額800円eSIMに標準5件・Pro18件の接続は料金案として検討。　〔設計書だけ: `docs/noah/spec-110-shelf.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L672)<br>
◐ 2026-11-25　**収益3担当の順序管理・Work保存を無料クラウドへ**　— Mac停止中も携帯で開始・成果確認・停止できる。　〔設計書だけ: `docs/services/noah-cloud-agents.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L654)<br>
◐ 2026-11-25　**携帯から収益業務Agentを実行し、必要なら登録情報を保存**　— 匿名無料経路は登録不要。ADBでPixelへ接続。秘密の保存は登録先が決まるまで行わない。　〔設計書だけ: `docs/services/noah-cloud-agents.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L656)<br>
◐ 2026-11-25　**収益3担当は無料クラウドでMac非依存に実行**　— PCと携帯を同じ画面・導線に揃える。　〔設計書だけ: `docs/services/noah-cloud-agents.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L659)<br>
◐ 2026-11-25　**公開収益系Agentをパッケージ化し一括実行**　— 本人分はeSIMを介さない無料クラウド直接接続。一般利用者の料金は変えない。task131。　〔設計書だけ: `docs/services/noah-cloud-agents.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L658)<br>
◐ 2026-11-24 13:36　**稼ぐ設計図の平均には 0 円や赤字も入れる**　— 470件を全部試すのは公開の数字で見積もる。目的で完成するAgentは最初は無料。OSSは自分で動くものを数える。　〔設計書だけ: `docs/noah/business-blueprints-average.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L694)<br>
● 2026-11-24 02:20　**300人の試行は目安3か月。買い手の割合は段1で測る**　— 試行中は定期便も配らない。会社が回すAgentの売上が月約44万円を超えてから600円超。　〔コードあり: `components/noah-trial-entry.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L715)<br>
◐ 2026-11-22　**回すのは会社、名義は当面ノエル個人。予算は稼いだ分だけ**　— 最初1万円＋承認済み収益−使った額。Eveは足りない工程をLLMで作り、試験に通った物だけ使う。　〔設計書だけ: `docs/noah/spec-122-business-blueprints.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L775)<br>
◐ 2026-11-22　**ココナラの返信・応募・納品を専用の画面なしChromeで実行**　— 本人のMacで別の作業を続けられる。　〔設計書だけ: `docs/services/noah-screenless.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L760)<br>
◐ 2026-11-22　**法人si導入準備をNoah掲載まで実装**　— 会員登録を前提にしない。相談本文を保存せず、公開相談と本人用運営を分離。　〔設計書だけ: `docs/services/noah-revenue-combinations.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L748)<br>
○ 2026-11-22　**公開Agent一覧と提携済み案件を継続照合する**　— 名前/分野の類似は候補止まり。動作証拠・提携・鮮度が揃った物だけ公開/実行へ。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L1276)<br>
● 2026-11-22　**レントラックス案件の相談・運営の両AgentをNoahに**　— 公開情報と本人用の非公開台帳を分離。ASPの媒体許可・成果承認を確認前に昇格しない。　〔コードあり: `lib/eve-combination-catalog.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L749)<br>
◐ 2026-11-22　**稼ぎ方の設計図433件を作り工程を auto・tap・human・review **　— アフィ登録から入金確認までの一連を自動化。確かめたエージェントだけを当てる。task122。　〔設計書だけ: `docs/noah/spec-122-business-blueprints.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L774)<br>
◐ 2026-11-22　**推し活のAgentは公式情報の自動収集とずれの解消に絞る**　— 当落と宿/交通のずれ、公式リセール・詐欺の注意。申込・予約・取消は本人が押す。　〔設計書だけ: `docs/noah/business-blueprints-average.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L772)<br>
● 2026-11-22　**DaisukeのココナラAgentで案件探索と提案の下書き**　— 下書き専用経路には外部送信を設けず、Noahから停止しても成果を保持。　〔コードあり: `app/coconala-team/page.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L745)<br>
◐ 2026-11-22　**推し活の手伝いはNoahのAgent1つ。購入代行は後回し**　— 設計図に推し活37件を足す。抽選自動申込・転売・買い占め・CAPTCHA回避は作らない。task122・11章。　〔設計書だけ: `docs/noah/business-blueprints-average.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L773)<br>
○ 2026-11-22　**法人si導入AgentのASP取得は認証済みChromeから必要列だけ**　— 0件・未接続・取得失敗・期限切れを分ける。銀行着金に昇格しない（task101/PR #374）。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L1270)<br>
◐ 2026-11-22　**法人si導入準備を実装（集客・ASP成果承認・入金照合・掲載）**　— 利用者の会員登録を前提にしない。相談本文を保存せず、ASPの承認・入金を推測しない。　〔設計書だけ: `docs/structure/04-eve-noa-amc-sky.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L748)<br>
◐ 2026-11-22　**法人si導入は一連の工程の継続実行と接続証拠を必須とする**　— 集客公開→相談→成果取得→承認追跡→入金照合→改善。手動取込画面は完了条件にしない。　〔設計書だけ: `docs/services/noah-revenue-combinations.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L746)<br>
○ 2026-11-22　**実botとASP成果案件の組み合わせを正本化**　— 対応関係・提携・媒体・成果条件・期限を独立検証。金融取引は含めない。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L1272)<br>
○ 2026-11-22　**WordPress保守・EC制作2件で既存ブログと自社Xの導線を改善**　— 6時間の成果取得に改善運用を加える。広告費・新規契約なし。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L1281)<br>
○ 2026-11-22　**法人相談は登録済み媒体の記事を介する紹介方式**　— 正式広告タグは原文保持。相談IDを広告URLへ追加せず、成果を個別相談へ推測帰属しない。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L1274)<br>
○ 2026-11-22　**提携済みWordPress保守・EC制作へ公開サイト診断を接続**　— 許可された公開URLのみ診断し、登録済み媒体の原文広告へ案内。自動申込はしない。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L1279)<br>
○ 2026-11-21　**作者向けにコメント起点の改善・リファクタリング運用パッケージ**　— コメント分類→承認→修正→回帰試験→PR納品。価格未指定で初期は個別見積もり。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L1223)<br>
● 2026-11-21　**継続改善パッケージの受付をメール(smash@avoado.si)へ変更**　— Web申込フォーム・受付履歴・運営一覧・新規保存APIを廃止し、メール作成リンクを置く。　〔コードあり: `components/noah-developer-maintenance.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1225)<br>
● 2026-11-20 23:44　**収益化できそうな形で300人に出す**　— 稼げる額は約束せず300人で測る。30→100→300の段。　〔コードあり: `app/api/noah/trial/route.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L876)<br>
◌ 2026-11-18　**完全自動化する。ココナラの送信は自動を初期値に**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L903)<br>
◌ 2026-11-18　**売る型は広く。好きな事だけやり、運用は全部自動**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L904)<br>
◌ 2026-11-18　**提案：携帯が出すのは計算でなく人の確認**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L908)<br>
◌ 2026-11-18　**提案（不採用）：ココナラは自動巡回しない**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L907)<br>
◌ 2026-11-18　**anicca-products と同じ事をココナラで**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L906)<br>
◌ 2026-11-15　**SKYのペルソナはかいや。組合せを判断する算法が最重要**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L909)<br>
◌ 2026-11-15　**SKYは仕事がある人とない人の2つに向ける**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L910)<br>
◌ 2026-10-16　**漫画プラットフォーム：声が4コマになる**　— 録音した声が4コマに。絵日記の感じで図解して覚える。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1096)<br>
◌ 2026-10-10　**リゾートトラスト方式のからくりを組み込む**　— 福利厚生で不動産を持ち月1回泊まれる、使わない日は貸し出す。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1074)<br>
◌ 2026-09-15　**ハブ候補：サブスクの台帳（経済指標データ）**　— 何に使ったかを把握する台帳。年代別の利用傾向など経済指標データが取れる。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1026)<br>
◌ 2026-09-15　**まずメルカリ自動化を極めてからハブに接続**　— 稼げることを証明→ハブに接続→他ツールに広げる。各開発者が自分のツールを改善してハブに載せる。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1020)<br>
◌ 2026-09-15　**何も持たない人でも小さく稼げる（月40万円程度）**　— 完全自動化で月40万円程度。3万人に広がれば社会に貢献できる発明。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1023)<br>
◌ 2026-09-12　**陰謀論系にOSを3,000円程度で売る案**　— メルカリで5G対策のネジが売れている。メルカリMCPで説明文を自動生成し出品。ソフト単体は売れない（09-14）。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L985)<br>
◌ 2026-09-08　**マッチングアプリ自動返信ツール（Tinder）**　— マッチングアプリ自動返信ツール（Tinder）。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L968)<br>
◌ 2026-09-04　**GTAに入れる動画自動化ツール（YouTube）**　— 台本から自動投稿・運営までボタンひとつ（Higgsfield経由）。自動化の画面をジャックされないようにしたい。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L961)<br>
◌ 2026-09-02　**今入れる機能：ココナラ・米国版・申請自動化**　— ココナラとアメリカ版ココナラ、アプリを作って運営・更新できる機能、申請自動化ツール。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L946)<br>
◌ 2026-08-31　**ドラえもんの売り先：教材・Telegram層・substack**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L936)<br>
◌ 2026-08-31　**販促：五人紹介でクーポン、Twitterで競合と同じ投稿**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L937)<br>
◌ 2026-08-27　**ドラえもんの価値付与：動画自動化・通知**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L933)<br>
◌ 2026-08-27　**ドラえもんの宣伝：YouTubeでAIツール解説**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L932)<br>
