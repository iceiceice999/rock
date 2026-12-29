# マーケットプレイス（売り買い・評価額・予測）の年表

<!-- 手で直さない。`npm run timeline:sync` が data/spec-timeline.json から書き直します。 -->

[年表の入口](README.md)　点 31

## 2026-12

● 2026-12-25　**生まれの記録の台帳を、書き換えられない鎖で残す**　— コードはある。設定 NOAH\_AGENT\_BIRTHS は閉。本番の表は無い。姿の画面は、絵のそろいが決まるまで出さない。　〔コードあり: `lib/noah-agent-birth-store.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L52)<br>
│<br>
● 2026-12-25　**2 つの Agent を合わせて、新しい Agent の設計を生む**　— コードはある。設定 NOAH\_GENE\_MERGE は閉。本番の表は無い。ほかの作者の Agent は、作者が印を入れた物だけを親に選べる。　〔コードあり: `lib/noah-gene.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L53)<br>
│<br>
◐ 2026-12-22　**Agent会社の扱いと市場・M&amp;Aの範囲**　— Agent会社はNoahの記録のまま。実法人の大量登記、値上がりする券、市場・M&amp;Aの追加は見送る。　〔設計書だけ: `docs/noah/memo-20261222-design.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L183)<br>
│<br>
● 2026-12-21 05:21　**EveとNoahの日常利用を無料にする**　— 料金は完成した製品の代金、eSIM利用料、Agent会社のM&amp;A成立時の手数料のみ。売り手の手数料は、元のAgentの作者への分配を含めて売買代金の16%。 会社に入る行を 3 つの名目に限るコードはある。お金の口の設定は閉じている。　〔コードあり（途中）: `lib/noah-fee-policy.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L194)　（主な分野: お金（決済・払い出し・定期便））<br>
│<br>
● 2026-12-21 03:03　**一つのAgentを一社として成果と稼働をタイムラインで見る**　— 目標に応じてEveが社内の担当を編成する。公開版・自分の依頼・端末の検査結果を分け、やり直しを新しい依頼に数えない。　〔コードあり: `components/noah-company-timeline.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L197)　（主な分野: Noah の棚・検索・集める仕組み）<br>
│<br>
● 2026-12-14 03:56　**売り買いは第 2 段階。NOAH\_MARKET\_PHASE と物差し**　— 第 1 段階では買うボタンを描かず、持っている人の手放すだけを残す。開けられるかを測る物差し（いい Agent 100 体。数は候補）を置く。開けるのは本人（設計書 4 章、作業票 297）。 設定がなければ第1段階。新しい購入は閉じる。　〔コードあり（設定で閉じている）: `lib/noah-market-phase.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L238)<br>
│<br>
● 2026-12-13 18:54　**上がる下がるは無料ポイントのまま。賞は会社が出す物**　— 「同上だけどスキームちゃんと考えて」。現金は出さない。eSIM の人だけの間は 1 人 16,000 円分まで。 賞を扱う API には NOAH\_FORECAST\_PRIZES と運営者・台帳の条件が要る。売買を第2段階にしても賞は開かない。　〔コードあり（設定で閉じている）: `lib/noah-forecast-prize.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L308)<br>
│<br>
● 2026-12-13 18:54　**名義の 16% は残す。その中から遺伝子の作者へ分ける**　— 「うん、あと遺伝子分の遺伝子の作者の分配も」。会社 8%・遺伝子の作者 8%（候補）。最低 5,000 円は外す。ある物: 分配の式、帳簿、公開の時に親子を記録するコード（2026-12-25）。まだの物: もうある Agent の親子の行、本番の表の確かめ、名義の売り場（閉じたまま）。親子の行が無い Agent が売れた時は、作者の分は会社の側の口に残る。　〔コードあり（途中）: `lib/noah-lineage-creators.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L304)<br>
│<br>
● 2026-12-13 18:54　**Cabin: 証券に当たらない形（ニューロンで売り買いする席）**　— 「証券に当たらないスキームを考えてよ、過去の企業の例とか見てさ」。現金に替えない。分け前なし。手本は Roblox の Limited。　〔コードあり: `lib/noah-cabin-store.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L306)<br>
│<br>
● 2026-12-13　**Cabin の売り買いの細かい決まり（残りだけで買う・見た値段・10%/5% の切り捨て）**　— 掲載をやめても席は残す。値段の線に % や色を付けない。2 つの口座の件は専門家に聞く。作業票 285。PR #351。　〔コードあり: `lib/noah-cabin.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L261)<br>
│<br>
◐ 2026-12-13　**失敗と見えた仕事には、円を請求しない**　— 使ったと返したは先に決まった方が勝つ。実費は会社が持つ。作業票 283。PR #343（main 未入り）。　〔設計書だけ: `docs/structure/07-decisions-from-minutes.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L260)　（主な分野: トークン（ニューロン・計算枠））<br>
│<br>
● 2026-12-12　**無料ポイント予測市場は初回は1人以上、2回目以降は20人**　— 各掲載Agentの初回に限り、仕事を完了した利用者が1人以上いれば開く。2回目以降の市場開始と答え合わせの人数は20人。　〔コードあり: `components/noah-market-ticket.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L328)<br>
│<br>
● 2026-12-11 18:17　**丸ごと売った時の16%を取るかは未決（それまで16%・売り手）**　— 17:59 と 18:17 の言葉が食い違う。口数・貸す形の中身・決済の会社も未決。　〔コードあり: `lib/noah-akira-config.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L332)<br>
│<br>
◐ 2026-12-11 17:59　**売りに出せる評価額300万円の下限と最低手数料5,000円を外す**　— 「300万の加減は外します」。手数料の最低 5,000 円も外す。 12月27日の確認では、手数料の最低額は撤廃済み。売出しの評価額条件は既存コードに残る。12月22日に市場の追加を見送り（2026-12-22-market-295b94）。作業票274の第2段階の検査に残す。　〔設計書だけ: `docs/noah/agent-market-handover-20261211.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L332)<br>
│<br>
◐ 2026-12-11 17:59　**売り方は写しと1体渡しの両方、貸す形を足す、通し番号を付ける**　— 持ち主が替わった後にすぐ変えられない決まり。Agent 1 体ごとに通し番号。データは売り物に入れない。　〔設計書だけ: `docs/noah/drafts/agent-market-main-and-support-flow-20261211.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L332)<br>
│<br>
◐ 2026-12-11 17:59　**試算の評価額を一般の画面に出す（利回りはまだ出さない）**　— 「出して。出して」。正本 3.7 の「Q48 の答えの後」を上書き。　〔設計書だけ: `docs/noah/agent-market-handover-20261211.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L332)<br>
│<br>
✕ 2026-12-11 17:08　**Noahの中心をAgentの売り買いに移し、詳細の並びを決める**　— 詳細は「チャート→売買ボタン→詳細とニュース→つなげる」。新しい画面は増やさず詳細の中に置く。 12月14日の決定で、掲載中の詳細では見本を上に置き（2026-12-14-noah-detail-280504）、売買を第2段階に移した（2026-12-14-market-faa6c3）。旧レイアウトは ?view=market に残る。　〔置き換え済み: `components/noah-market-detail.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L332)<br>
│<br>
● 2026-12-11 03:06　**独占できる部分は任せる。名義の台帳を中心にする**　— 成績の台帳は入口。Eve と Noah の台帳を別会社に分ける考えは無い。 2026-12-25 に、Eve が作った Agent の成績と名義を残すコードを足した。設定は閉。　〔コードあり: `lib/eve-build-results.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L354)<br>
│<br>
● 2026-12-11 03:06　**お金を賭けない予想の市場を設計した**　— お金を賭ける市場は設計していない。 予測リーグは NOAH\_FORECAST\_LEAGUE と審査・対象者の条件で開く。無料ポイントの市場とは設定が別。　〔コードあり（設定で閉じている）: `app/noah/league/page.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L354)<br>
│<br>
◐ 2026-12-11 02:30　**手数料は残金の前に払い、取りやめは全額返す（仮）**　— 評価額の元は「名義に入る額」。年数の上限4.5年。　〔設計書だけ: `docs/noah/agent-market.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L362)<br>
│<br>
● 2026-12-11 02:30　**名義の売買手数料は代金の16%、売り手が払う**　— 12-06 の「3%・買い手」を置き換える。最低5,000円は残す。　〔コードあり: `lib/noah-akira-title.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L362)<br>
│<br>
● 2026-12-11 02:30　**予測リーグはお金を賭けない。名義売買と売り場は閉じたまま**　— titleOpen・marketOpen は、法務の質問の答えと本人の「はい」の後。 12月27日に確認したコードの既定は titleOpen が真、marketOpen と careOpen は偽。名義売買には別途 NOAH\_AKIRA、有効な設定と表が要る。本番の値は未確認。　〔コードあり（設定で閉じている）: `lib/noah-market-config.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L362)<br>
│<br>
◐ 2026-12-11 02:30　**売りに出せる条件（12か月・買い手10人・評価額300万円以上）**　— 入金が全部帳簿を通る Agent。任せた時は使った分だけ払う。 300万円の条件は同日の後の決定（2026-12-11-market-563085）で外すことにした。ほかの条件はそのまま。　〔設計書だけ: `docs/noah/agent-market.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L362)<br>
│<br>
◐ 2026-12-11　**名義の単位はtool\_id、売買後に持ち主を書き換え、つなぎ先は写さない**　— 開ける設定は最後のPRで開ける。作業票221の16%・売り手の試験期待を直してよい。月の見込みで検算。　〔設計書だけ: `docs/noah/agent-market-handover-20261211.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L347)<br>
│<br>
✕ 2026-12-06 00:12　**名義の仲介手数料は代金の3%・買い手・最低5,000円**　— 12-11 の16%・売り手払いに置き換わった。　〔置き換え済み: `lib/noah-akira-title.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L374)<br>
│<br>
● 2026-12-04　**Eveのファンドはまず「お金を動かさない形」(PAPER)**　— 見込み・実績・お金を賭けない予測だけ。値段は実収益等で決め、Agentの稼働状態は使わない。　〔コードあり: `lib/eve-fund.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L462)<br>

## 2026-11

○ 2026-11-27　**「Agentを買う」とタイムラインを同じ一覧に統合**　— 審査済み販売Package・Tool・モデルを共通検索と推薦へ。旧marketplace URLはホームへ転送。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L1366)<br>
│<br>
● 2026-11-26 19:50　**新規Agentの創造をEveに集約し、収益見込みで開発資金を募る構想**　— 作者に報い、農家に法定通貨で払い、食を配る。ファンドの運営主体・権利・二次売買は検討中。　〔コードあり: `components/noah-fund-review.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1352)<br>
│<br>
◐ 2026-11-26　**複数人が各自の資金でAgentを選び利益から配当**　— Agentエンジニアリングの入口はeve.siに集約し作者の開発に資金を充てる。　〔設計書だけ: `docs/noah/agent-fund-trial.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L621)<br>
│<br>
◐ 2026-11-26　**Agentにお金を入れて配当を得るファンドを設計**　— まず自分たちの資金で検証。3案を検討。初回金額・対外募集は未決。　〔設計書だけ: `docs/noah/agent-fund-trial.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L623)<br>
│<br>
◐ 2026-11-25　**会社の売値はストック収入と硬さで決まる（決定ではない）**　— 年約100億の利益見込みなど。データはキープしたまま売る。　〔設計書だけ: `docs/structure/05-business.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L664)<br>
● 2026-12-25　**生まれの記録の台帳を、書き換えられない鎖で残す**　— コードはある。設定 NOAH\_AGENT\_BIRTHS は閉。本番の表は無い。姿の画面は、絵のそろいが決まるまで出さない。　〔コードあり: `lib/noah-agent-birth-store.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L53)<br>
● 2026-12-25　**2 つの Agent を合わせて、新しい Agent の設計を生む**　— コードはある。設定 NOAH\_GENE\_MERGE は閉。本番の表は無い。ほかの作者の Agent は、作者が印を入れた物だけを親に選べる。　〔コードあり: `lib/noah-gene.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L54)<br>
◐ 2026-12-22　**Agent会社の扱いと市場・M&amp;Aの範囲**　— Agent会社はNoahの記録のまま。実法人の大量登記、値上がりする券、市場・M&amp;Aの追加は見送る。　〔設計書だけ: `docs/noah/memo-20261222-design.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L184)<br>
● 2026-12-21 05:21　**EveとNoahの日常利用を無料にする**　— 料金は完成した製品の代金、eSIM利用料、Agent会社のM&amp;A成立時の手数料のみ。売り手の手数料は、元のAgentの作者への分配を含めて売買代金の16%。 会社に入る行を 3 つの名目に限るコードはある。お金の口の設定は閉じている。　〔コードあり（途中）: `lib/noah-fee-policy.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L195)　（主な分野: お金（決済・払い出し・定期便））<br>
● 2026-12-21 03:03　**一つのAgentを一社として成果と稼働をタイムラインで見る**　— 目標に応じてEveが社内の担当を編成する。公開版・自分の依頼・端末の検査結果を分け、やり直しを新しい依頼に数えない。　〔コードあり: `components/noah-company-timeline.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L198)　（主な分野: Noah の棚・検索・集める仕組み）<br>
● 2026-12-14 03:56　**売り買いは第 2 段階。NOAH\_MARKET\_PHASE と物差し**　— 第 1 段階では買うボタンを描かず、持っている人の手放すだけを残す。開けられるかを測る物差し（いい Agent 100 体。数は候補）を置く。開けるのは本人（設計書 4 章、作業票 297）。 設定がなければ第1段階。新しい購入は閉じる。　〔コードあり（設定で閉じている）: `lib/noah-market-phase.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L239)<br>
● 2026-12-13 18:54　**上がる下がるは無料ポイントのまま。賞は会社が出す物**　— 「同上だけどスキームちゃんと考えて」。現金は出さない。eSIM の人だけの間は 1 人 16,000 円分まで。 賞を扱う API には NOAH\_FORECAST\_PRIZES と運営者・台帳の条件が要る。売買を第2段階にしても賞は開かない。　〔コードあり（設定で閉じている）: `lib/noah-forecast-prize.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L309)<br>
● 2026-12-13 18:54　**名義の 16% は残す。その中から遺伝子の作者へ分ける**　— 「うん、あと遺伝子分の遺伝子の作者の分配も」。会社 8%・遺伝子の作者 8%（候補）。最低 5,000 円は外す。ある物: 分配の式、帳簿、公開の時に親子を記録するコード（2026-12-25）。まだの物: もうある Agent の親子の行、本番の表の確かめ、名義の売り場（閉じたまま）。親子の行が無い Agent が売れた時は、作者の分は会社の側の口に残る。　〔コードあり（途中）: `lib/noah-lineage-creators.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L305)<br>
● 2026-12-13 18:54　**Cabin: 証券に当たらない形（ニューロンで売り買いする席）**　— 「証券に当たらないスキームを考えてよ、過去の企業の例とか見てさ」。現金に替えない。分け前なし。手本は Roblox の Limited。　〔コードあり: `lib/noah-cabin-store.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L307)<br>
● 2026-12-13　**Cabin の売り買いの細かい決まり（残りだけで買う・見た値段・10%/5% の切り捨て）**　— 掲載をやめても席は残す。値段の線に % や色を付けない。2 つの口座の件は専門家に聞く。作業票 285。PR #351。　〔コードあり: `lib/noah-cabin.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L262)<br>
◐ 2026-12-13　**失敗と見えた仕事には、円を請求しない**　— 使ったと返したは先に決まった方が勝つ。実費は会社が持つ。作業票 283。PR #343（main 未入り）。　〔設計書だけ: `docs/structure/07-decisions-from-minutes.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L261)　（主な分野: トークン（ニューロン・計算枠））<br>
● 2026-12-12　**無料ポイント予測市場は初回は1人以上、2回目以降は20人**　— 各掲載Agentの初回に限り、仕事を完了した利用者が1人以上いれば開く。2回目以降の市場開始と答え合わせの人数は20人。　〔コードあり: `components/noah-market-ticket.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L329)<br>
● 2026-12-11 18:17　**丸ごと売った時の16%を取るかは未決（それまで16%・売り手）**　— 17:59 と 18:17 の言葉が食い違う。口数・貸す形の中身・決済の会社も未決。　〔コードあり: `lib/noah-akira-config.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L333)<br>
◐ 2026-12-11 17:59　**売りに出せる評価額300万円の下限と最低手数料5,000円を外す**　— 「300万の加減は外します」。手数料の最低 5,000 円も外す。 12月27日の確認では、手数料の最低額は撤廃済み。売出しの評価額条件は既存コードに残る。12月22日に市場の追加を見送り（2026-12-22-market-295b94）。作業票274の第2段階の検査に残す。　〔設計書だけ: `docs/noah/agent-market-handover-20261211.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L333)<br>
◐ 2026-12-11 17:59　**売り方は写しと1体渡しの両方、貸す形を足す、通し番号を付ける**　— 持ち主が替わった後にすぐ変えられない決まり。Agent 1 体ごとに通し番号。データは売り物に入れない。　〔設計書だけ: `docs/noah/drafts/agent-market-main-and-support-flow-20261211.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L333)<br>
◐ 2026-12-11 17:59　**試算の評価額を一般の画面に出す（利回りはまだ出さない）**　— 「出して。出して」。正本 3.7 の「Q48 の答えの後」を上書き。　〔設計書だけ: `docs/noah/agent-market-handover-20261211.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L333)<br>
✕ 2026-12-11 17:08　**Noahの中心をAgentの売り買いに移し、詳細の並びを決める**　— 詳細は「チャート→売買ボタン→詳細とニュース→つなげる」。新しい画面は増やさず詳細の中に置く。 12月14日の決定で、掲載中の詳細では見本を上に置き（2026-12-14-noah-detail-280504）、売買を第2段階に移した（2026-12-14-market-faa6c3）。旧レイアウトは ?view=market に残る。　〔置き換え済み: `components/noah-market-detail.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L333)<br>
● 2026-12-11 03:06　**独占できる部分は任せる。名義の台帳を中心にする**　— 成績の台帳は入口。Eve と Noah の台帳を別会社に分ける考えは無い。 2026-12-25 に、Eve が作った Agent の成績と名義を残すコードを足した。設定は閉。　〔コードあり: `lib/eve-build-results.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L355)<br>
● 2026-12-11 03:06　**お金を賭けない予想の市場を設計した**　— お金を賭ける市場は設計していない。 予測リーグは NOAH\_FORECAST\_LEAGUE と審査・対象者の条件で開く。無料ポイントの市場とは設定が別。　〔コードあり（設定で閉じている）: `app/noah/league/page.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L355)<br>
◐ 2026-12-11 02:30　**手数料は残金の前に払い、取りやめは全額返す（仮）**　— 評価額の元は「名義に入る額」。年数の上限4.5年。　〔設計書だけ: `docs/noah/agent-market.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L363)<br>
● 2026-12-11 02:30　**名義の売買手数料は代金の16%、売り手が払う**　— 12-06 の「3%・買い手」を置き換える。最低5,000円は残す。　〔コードあり: `lib/noah-akira-title.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L363)<br>
● 2026-12-11 02:30　**予測リーグはお金を賭けない。名義売買と売り場は閉じたまま**　— titleOpen・marketOpen は、法務の質問の答えと本人の「はい」の後。 12月27日に確認したコードの既定は titleOpen が真、marketOpen と careOpen は偽。名義売買には別途 NOAH\_AKIRA、有効な設定と表が要る。本番の値は未確認。　〔コードあり（設定で閉じている）: `lib/noah-market-config.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L363)<br>
◐ 2026-12-11 02:30　**売りに出せる条件（12か月・買い手10人・評価額300万円以上）**　— 入金が全部帳簿を通る Agent。任せた時は使った分だけ払う。 300万円の条件は同日の後の決定（2026-12-11-market-563085）で外すことにした。ほかの条件はそのまま。　〔設計書だけ: `docs/noah/agent-market.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L363)<br>
◐ 2026-12-11　**名義の単位はtool\_id、売買後に持ち主を書き換え、つなぎ先は写さない**　— 開ける設定は最後のPRで開ける。作業票221の16%・売り手の試験期待を直してよい。月の見込みで検算。　〔設計書だけ: `docs/noah/agent-market-handover-20261211.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L348)<br>
✕ 2026-12-06 00:12　**名義の仲介手数料は代金の3%・買い手・最低5,000円**　— 12-11 の16%・売り手払いに置き換わった。　〔置き換え済み: `lib/noah-akira-title.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L375)<br>
● 2026-12-04　**Eveのファンドはまず「お金を動かさない形」(PAPER)**　— 見込み・実績・お金を賭けない予測だけ。値段は実収益等で決め、Agentの稼働状態は使わない。　〔コードあり: `lib/eve-fund.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L463)<br>
○ 2026-11-27　**「Agentを買う」とタイムラインを同じ一覧に統合**　— 審査済み販売Package・Tool・モデルを共通検索と推薦へ。旧marketplace URLはホームへ転送。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L1367)<br>
● 2026-11-26 19:50　**新規Agentの創造をEveに集約し、収益見込みで開発資金を募る構想**　— 作者に報い、農家に法定通貨で払い、食を配る。ファンドの運営主体・権利・二次売買は検討中。　〔コードあり: `components/noah-fund-review.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1353)<br>
◐ 2026-11-26　**複数人が各自の資金でAgentを選び利益から配当**　— Agentエンジニアリングの入口はeve.siに集約し作者の開発に資金を充てる。　〔設計書だけ: `docs/noah/agent-fund-trial.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L622)<br>
◐ 2026-11-26　**Agentにお金を入れて配当を得るファンドを設計**　— まず自分たちの資金で検証。3案を検討。初回金額・対外募集は未決。　〔設計書だけ: `docs/noah/agent-fund-trial.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L624)<br>
◐ 2026-11-25　**会社の売値はストック収入と硬さで決まる（決定ではない）**　— 年約100億の利益見込みなど。データはキープしたまま売る。　〔設計書だけ: `docs/structure/05-business.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L665)<br>
