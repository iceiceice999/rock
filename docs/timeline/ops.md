# 進め方・リポジトリの決まりの年表

<!-- 手で直さない。`npm run timeline:sync` が data/spec-timeline.json から書き直します。 -->

[年表の入口](README.md)　点 140

## 2026-12

● 2026-12-27　**年表はコードの有無と利用条件を分ける**　— 設定、途中の作業、既定画面を区別する。利用欄が無い点は使えるか未確認。開発環境の年表生成で検査。　〔コードあり（使える）: `scripts/spec-timeline.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L30)<br>
│<br>
● 2026-12-26 15:35　**Noah と Eve の新案を発言の先例に照らして審議する**　— 前後の発言・訂正・反対根拠から設計と検証へたどる。1,000 人の同時利用と実際の成果受領は別に測る。　〔コードあり: `scripts/statement-precedents.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L36)<br>
│<br>
◐ 2026-12-25　**「まず Eve で作る」は、急ぎの修理と Eve 自身の直しを除く**　— 仮の決め。　〔設計書だけ: `docs/services/agent-engineering-rules.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L109)　（主な分野: Eve の仕様）<br>
│<br>
● 2026-12-25　**リンクのページの市場の 3 つの数**　— 作られた・外から開かれた・使われたページの数を、運営の画面に週ごとに出す。数え方は仮の決め。　〔コードあり: `lib/noah-link-market.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L91)　（主な分野: Noah の棚・検索・集める仕組み）<br>
│<br>
● 2026-12-25　**Eye の運営者の一覧は、掲載の審査者の一覧と同じ物**　— 審査だけを頼む人は足さない。要る時は、先に役を分ける。　〔コードあり: `lib/noah-operator.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L66)<br>
│<br>
● 2026-12-25　**一般へ出す Agent の段は 3 つ（自分たちだけ・招いた人・一般）**　— 段は記録だけで、付くのは自分たちが作って一般へ出す Agent だけ（今は 0 体）。本番の表は未適用。　〔コードあり: `lib/noah-agent-stages.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L116)<br>
│<br>
◐ 2026-12-25　**試す順番は、国内のお年寄り 5 人が先、米国の学生が次**　— 仮の決め。米国の学生の募集は下書きだけで、求人は出していない。　〔設計書だけ: `docs/noah/us-testers/posting.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L110)<br>
│<br>
● 2026-12-25　**Eye の変更を、Agent の番号ごとに覚える**　— ほかの Agent に出ない。全部の詳細は運営者だけ。本番では未確認。　〔コードあり: `lib/noah-eye-store.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L65)<br>
│<br>
● 2026-12-25　**Eye の言葉の頼みは、前と後を見せてから当てる**　— 運営者と鍵の人だけ。6 つの型だけ。NOAH\_EYE\_ASK は既定で閉。本物のモデルでは未確認。　〔コードあり: `lib/noah-eye-ask.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L115)<br>
│<br>
● 2026-12-25　**Eye のアイコンは、今ある絵の番号から選ぶ**　— 仮の決め。画像は送れない。全員の画面へ出せるのは運営者だけ。本番の表は未適用。　〔コードあり: `lib/eye/icons.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L114)<br>
│<br>
● 2026-12-25　**Eye から公開で変えられない部品**　— 値段・同意・お金・本人確認など 11 種類。公開・承認と、当てる側の 2 か所で止める。　〔コードあり: `lib/noah-eye-store.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L64)<br>
│<br>
◐ 2026-12-25　**米国の学生のテスターの報酬は、決まった額を 1 人 1 回**　— 途中でやめても同じ額（候補）。合計の上限は本人が決める。募集も支払いもしていない。　〔設計書だけ: `docs/noah/us-testers/posting.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L96)<br>
│<br>
● 2026-12-24 02:30　**録音の控え・封をした予測・止まっている物の 1 枚（発案）**　— Claude の発案。録音の話題の行き先、止まっている作業、期日まで封をする予測を調べる道具を追加。予測は通信せず、最初の封は本人か Claude が作る。作業票 354〜356。　〔コードあり: `scripts/sealed-forecast.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L162)<br>
│<br>
◐ 2026-12-23 23:08　**止まっている作業を全部終わらせる**　— 開いている PR を 1 本ずつ仕分けし、録音の内容の行き先を決め、Codex が順に進める。作業票 340〜356。　〔設計書だけ: `docs/noah/codex-master-design-20261223.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L160)<br>
│<br>
● 2026-12-21　**Noahの依頼を画面を閉じても続け、保存した成果を検査する**　— 仕事の版と送信権限を照合し、巡回で次の工程を引き継ぐ。　〔コードあり: `lib/noah-package-worker.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L193)　（主な分野: つなげる・動かす・クラウド）<br>
│<br>
● 2026-12-20 05:37　**設計に関わる発言と判断を年表へ記録する**　— 発言、設計案、決まったことの状態を分ける。　〔コードあり（使える）: `scripts/spec-timeline.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L142)<br>
│<br>
● 2026-12-19　**Eve の作成工程ごとに推論先を選ぶ**　— 調査・実装・軽い処理を分け、個人データを扱う工程は端末内に置く。 工程ごとの振り分けはある。個人データの工程を必ず端末に置く決まりは、この file では確かめられない。　〔コードあり（途中）: `lib/eve-engine-router.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L144)　（主な分野: Eve の仕様）<br>
│<br>
● 2026-12-18　**AMC が24時間、担当別に改善を続ける**　— 担当を順番に選び、作業者と別の担当が検収する。本人の選択が必要な範囲を保留して他の作業を進める。　〔コードあり: `scripts/amc-patrol.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L212)<br>
│<br>
● 2026-12-18　**各ページとファイル群の担当を決めて AMC が統括する**　— Git のパスから主担当と独立検収者を引き、共用ファイルの変更は現担当に集約する。　〔コードあり: `scripts/amc-owners.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L215)<br>
│<br>
◐ 2026-12-18　**avokado に核融合エネルギー研究部門を設置**　— 宇宙の居住区の電源を長期目標に、材料研究担当と独立検証担当が公開文献の比較から始める。　〔設計書だけ: `docs/research/fusion-energy-material-review.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L210)<br>
│<br>
● 2026-12-18　**Eve が作業に適した LLM を選び、トークンの消費を抑える**　— AMC の巡回はクラウドとオフラインに対応し、Eve は作業・検収の品質とトークン数を比べる。　〔コードあり: `scripts/amc-eve-patrol.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L209)<br>
│<br>
● 2026-12-14 15:05　**Eye は自分の住所（/eye/…）の中だけ。普通の頁には出さない**　— 普通の住所には保存した物があっても Eye を出さず、前の印は消す。/eye/&lt;住所&gt; がその頁の Eye。Eye の中で進んだ先も /eye/… のまま、アカウント無しで全部変えられる。　〔コードあり: `lib/eye/flag.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L222)<br>
│<br>
● 2026-12-14 14:32　**鍵を渡した人も、Eye の変更を公開できる**　— 運営者が作る鍵（期限・取り消し・すぐ公開か承認のあと）。文字と並びの変更だけ。どの鍵の変更かを残し、鍵ごとに全部戻せる。　〔コードあり: `lib/noah-eye-store.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L225)<br>
│<br>
● 2026-12-14 14:23　**Eye の変更を、運営者が本番へ公開する**　— 運営者が「公開する」を押すと全員の画面に出る。アカウントの無い人の変更はほかの人を変えない。設定 NOAH\_EYE\_PUBLISH（既定は閉）。　〔コードあり: `lib/noah-eye-api.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L224)<br>
│<br>
● 2026-12-14 14:23　**Eye で、押せばほかの頁へ進み、どの頁も変えられる**　— 選んだ部分をもう一度押すと（間が空いても）開くか押す。バーの 1 行目に開く・押す。帯の「ページ」でほかの頁へ。扉は 1 タブで 1 回。短い文字も選べる。　〔コードあり: `lib/eye/kit.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L223)<br>
│<br>
◐ 2026-12-14　**進め方の訂正: 実装は Opus、見張る役は Sonnet**　— 2026-12-13 18:54 の行の読み違いを直す。設計と作業票は Fable。読みが合っているかは本人に確認中。　〔設計書だけ: `docs/structure/07-decisions-from-minutes.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L253)<br>
│<br>
● 2026-12-14　**Eye の変更一覧は、ページをまたいで時刻と名札を出す**　— 運営者か編集鍵の名札を出す。匿名のローカル編集は送らない。設定 NOAH\_EYE\_PUBLISH が開いている時だけ動く。　〔コードあり: `lib/noah-eye-store.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1456)<br>
│<br>
● 2026-12-14　**共有用の /eye は、いつも英語の guest で開く**　— 保存済みの表示にかかわらない。運営者は /eye?for=avokado を使う。　〔コードあり: `lib/eye/flag.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L228)<br>
│<br>
● 2026-12-14　**Eye の個別鍵は即時公開が既定。取り消しても履歴を残す**　— 取り下げた後も、送った時刻と値の行が残る。設定 NOAH\_EYE\_PUBLISH が開いている時だけ動く。　〔コードあり: `lib/noah-eye-store.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1457)<br>
│<br>
● 2026-12-14　**/eye は、メニューを挟まずゲストの扉を開く**　— 画面を分けた後も同じ。　〔コードあり: `lib/eye/flag.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L227)<br>
│<br>
● 2026-12-13 23:54　**共通の管理者画面 Eye を本物の頁の上で avoado.si/eye に**　— 写しではなく本物の Noah の頁の上で動かす。入口 /eye。詳細やほかの頁へ Eye のまま進める。変えた物はこのブラウザの中だけ（段 2 の保存は別）。　〔コードあり: `docs/services/noah-eye.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L263)<br>
│<br>
◐ 2026-12-13 20:03　**続けて任せる Agent は、設計が Fable、実装が Opus**　— 「それをopusに実装させて」。18:54 の「実装は Sonnet」は、ほかの作業票ではそのまま。　〔設計書だけ: `docs/noah/standing-agent-20261213.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L268)<br>
│<br>
● 2026-12-13 18:54　**決定の記録は 1 行に 1 つの話題。決定 1 つを 1 つの点にする**　— 「原因解明と2度とそういうことが起こらないようにして」。年表を README の一番下に出す。質問の前に年表を読む。　〔コードあり: `scripts/spec-timeline.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L288)<br>
│<br>
◐ 2026-12-13 18:54　**設計は Fable、実装は Sonnet、見る役は Opus**　— 「全部まずfableが考えて、実装はopus監視役のsonnetとかにして。sonnetで足りない部分はopusにしてね」　〔設計書だけ: `docs/structure/07-decisions-from-minutes.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L290)<br>
│<br>
● 2026-12-13 18:26　**手放す Agent は設計を Fable、実装を Opus が行う**　— 設計は作業票 277。実装は PR #329。Mac の受入は作業票 278。　〔コードあり: `codex/tasks/277-noah-letting-go-complete.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L285)<br>
│<br>
◌ 2026-12-12　**rock の Cloudflare のアカウントは kaiya の物でつないだ**　— 会話だけに残っていた決定。2026-12-13 に記録へ足した。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L318)<br>
│<br>
◐ 2026-12-11 04:50　**Fableは頭脳が要る部分だけ行い、残りは引き継ぎ書でOpusに渡す**　— 引き継ぎ書 handover-model-shelf-wiring-20261211.md。　〔設計書だけ: `docs/noah/handover-model-shelf-wiring-20261211.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L339)<br>
│<br>
◐ 2026-12-11 04:44　**正本5ファイルの記述を直し、task 08はやらず、Bot改名は保留**　— AMCの3本の1本化もやらない。pushの決まりはClaudeは決めない。task 09 にまとめた。　〔設計書だけ: `codex/tasks/09-repo-tidy-finish.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L349)<br>
│<br>
◐ 2026-12-11 04:37　**表・列・索引を足すmigrationは4条件でその都度の許可を不要にする**　— main入り・2回流して不変・前後確認・記録。消す物と意味を変える物は確認のまま。AGENTS.md §6・CLAUDE.md §2。　〔設計書だけ: `AGENTS.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L337)<br>
│<br>
◐ 2026-12-11 03:42　**本番D1への適用・本物のお金・開く設定・本物のStripe確認を許可**　— 「全部完全に実装してpush merge」。作業票211〜224の「本人の許可の後」は許可済みとして読む。　〔設計書だけ: `docs/history/20261211-repo-map-and-rules.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L345)<br>
│<br>
◐ 2026-12-11 03:41　**実装は全部 Opus で push・merge まで**　— task 245・246・224・241。　〔設計書だけ: `codex/tasks/245-eve-step-price-shelf.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L356)<br>
│<br>
◐ 2026-12-11 03:41　**起業支援枠へ Cloudflare→AWS→Azure の順で申し込む**　— ニューヨークの avocado LLC。会社の事実が8つ足りず未送信。 2026-12-25 の時点でも未送信。送る許可は申込ごとに要る。残りと期限を見るコードはある（設定は空）。　〔設計書だけ: `docs/noah/startup-credits-applications-20261211.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L356)<br>
│<br>
◐ 2026-12-11 03:41　**Claude 用の Higgsfield アカウントを決める**　— deconstructivistshrimp1828（Ultra）。　〔設計書だけ: `docs/noah/model-shelf-design-20261211.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L356)<br>
│<br>
◐ 2026-12-11 03:34　**task 08（lib/sky を lib/sky/ へ動かす）は保留**　— Claude の決め。地図で目的を達したので、実行前に本人へ確かめる。　〔設計書だけ: `codex/tasks/08-sky-lib-foldering.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L350)<br>
│<br>
○ 2026-12-11 03:34　**正本5ファイルの version 一致は変えず本人に確認**　— どの5つか分からないため。rock-pro-hardware-engineer は起動の文だけ替えた。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L350)<br>
│<br>
● 2026-12-11 03:34　**リポジトリの地図（PR #256）を main に入れる**　— 本人の決め。全部実装・push・merge まで。　〔コードあり: `scripts/map.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L350)<br>
│<br>
◐ 2026-12-11 03:34　**担当Agentの「読む物」を地図の読み方に替える**　— task 09。自動で作る10本のBotの文も直す。Pro の製品の中身は変えない。　〔設計書だけ: `codex/tasks/09-agent-reading-map.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L350)<br>
│<br>
◐ 2026-12-11 03:32　**Noah改善を3つの段（task 250・251・252）で進める**　— 設計は Claude、実装は Opus。正本は spec-250/251/252。　〔設計書だけ: `docs/noah/spec-250-first-look.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L359)<br>
│<br>
◐ 2026-12-11 03:32　**本番で登録なしの一周確認は可。D1 の列は本人が言うまで流さない**　— 無料Agent 2〜3個で確認。登録・購入・eSIMは押さない。migration は足さない。　〔設計書だけ: `docs/noah/improvement-proposal-20261211.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L359)<br>
│<br>
● 2026-12-11 02:36　**1行20,000字以上のファイルは検索から外す（map:check）**　— 長い行のファイルは検索対象外。　〔コードあり: `scripts/README.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L360)<br>
│<br>
● 2026-12-11 02:36　**読む順は 役割→話題→ファイル→行。map.mjs が一覧を出す**　— 手で保つのは data/repo-areas.json の1枚だけ。　〔コードあり: `scripts/map.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L360)<br>
│<br>
● 2026-12-11 02:36　**AGENTS.md は120行以内。Claude設定メモを別ファイルへ移す**　— docs/claude-code-settings-memo.md へ。　〔コードあり: `AGENTS.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L360)<br>
│<br>
◐ 2026-12-11 02:36　**lib・components・tests のフォルダ分けはしない**　— import や並行の枝を壊すため。名前の付け方と地図で代える。　〔設計書だけ: `docs/structure/09-repo-layout.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L360)<br>
│<br>
◐ 2026-12-11 02:36　**07 の決定表は見出しのすぐ下に足す**　— 311KB を全部読まずに足せる。　〔設計書だけ: `docs/structure/09-repo-layout.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L360)<br>
│<br>
● 2026-12-11 02:31　**12の問いをClaudeに任せた。SNS拡張7章・作業の1コマ4章・冷える道9章**　— Metaへの申請・インスタのアカウント作成・冷える道を設計に入れる事は決めていない。 2026-12-25: コマは一部（MCP で作る画面と提供元の実行の画面は、まだ）。5 秒の動きはコードあり。100 円は置き換え済みで、値段は付けない。　〔コードあり: `components/noah-work-panels.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1442)<br>
│<br>
○ 2026-12-05　**main直接pushの運用に切り替え**　— avoado.siの公開版を確認先に、作業ごとに検証・コミットしmainへ直接push。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L480)<br>
│<br>
● 2026-12-04 04:24　**調べ物の索引をWorkerから外し静的ファイルから読む**　— Workerが上限10MiBの96.9%になったため。読めない時は調査カタログだけ503。　〔コードあり: `scripts/stage-noah-research-index.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L499)<br>
│<br>
◐ 2026-12-04 03:29　**問い75個ほかを任された判断で決めた**　— 決め方は6つ。みなし取り分は採らない。支援は法律と税の確かめまで始めない。会社のサイトに仕事を受ける入口を作る。　〔設計書だけ: `docs/noah/decisions-delegated-20261204.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L511)<br>
│<br>
◐ 2026-12-04　**保存差分の統合。役割は04と06を継承する**　— 11月4日の旧案は当時の検討記録として扱う（PR #174）。　〔設計書だけ: `docs/structure/04-eve-noa-amc-sky.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L509)<br>
│<br>
● 2026-12-04　**公開の判定の数え方（合図の成功は2xxで動いた回だけ）**　— 判定は1枚の記録(launch-record)にまとめ、自動の確かめだけではGを合格にしない。　〔コードあり: `lib/noah-launch-record.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L477)<br>

## 2026-11

● 2026-11-30　**PrincetonのユーザーがNoahとEveを使えるようにする**　— 利用例の整備にコミュニティの協力を募る。　〔コードあり: `app/princeton/page.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L556)<br>
│<br>
○ 2026-11-29　**Noah公開時は毎分の無料クラウド起動Workerで予定・通知も起動**　— Cloudflare無料枠のcron上限のため。新規有料契約・既存cron削除はしない（task144, PR #123）。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L1406)<br>
│<br>
◐ 2026-11-28 21:10　**研究は公開リポジトリに出す。特許は追わない**　— 公開を強みに変える方法は提案として同文書に書く。研究の中身は未決定。　〔設計書だけ: `docs/noah/next-design-research-20261128.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L594)<br>
│<br>
◐ 2026-11-28　**Agentの公式と月次分配条件を事業設計書からたどれるようにする**　— 困りごとからの設計と需要の確かめ方、個人収益と共通原資の範囲もまとめる。　〔設計書だけ: `docs/structure/05-business.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1394)<br>
│<br>
◐ 2026-11-28　**個人利益の共同還元案を正本Gitの進捗と照合して実装範囲を明示**　— mainの稼働向け実装と草案PRの追加設計を事業・技術仕様に書く。　〔設計書だけ: `docs/noah/shared-compute-business.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1398)<br>
│<br>
◐ 2026-11-27 15:58　**本番D1 0060を当てる等、先に許可した作業**　— D1に0060、外の道具で確認、Workers Paid直前まで、試行を開く、目的型を無料で1つ。　〔設計書だけ: `docs/noah/spec-127-label-pipeline.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L606)<br>
│<br>
○ 2026-11-27　**貼り直した会話で外れた段落の行を各文書から外した**　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L611)<br>
│<br>
○ 2026-11-26　**avokado-main/avokdoの分離案を取り下げ、avokdoへ統合**　— 最新origin/mainを土台にし、旧ブランチは保全。VS Code入口は1フォルダ。task133。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L647)<br>
│<br>
◌ 2026-11-24　**k999ln を共同作業者に足し、Claude の GitHub App を入れた**　— 会話だけに残っていた決定。2026-12-13 に記録へ足した。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L318)<br>
│<br>
◐ 2026-11-22 19:36　**GitHubの正本は今後 iceiceice999/rock**　— 「今後 iceiceice の方で github 全部あげてね」。　〔設計書だけ: `docs/structure/06-naming.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L742)<br>
│<br>
○ 2026-11-22　**avoado.siの公開ソースの正本をGitHub mainに統一**　— Macのavokado-mainとSitesは同じGitツリー。本番修正もmainに取り込んでから公開。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L1259)<br>
│<br>
○ 2026-11-21　**#350 は CI が緑ならマージしてよい。#337 は CI 修復後に別で**　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L869)<br>
│<br>
○ 2026-11-21　**commit は作者 noellesugar99・コミッター Claude**　— 前の commit は書き換えない。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L870)<br>
│<br>
○ 2026-11-21　**#352 は main にマージ可。#349 には使わない旨をコメント**　— PR は閉じない。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L878)<br>
│<br>
◐ 2026-11-21　**Noah の配布先は https://avoado.si/noah**　— 最新 main を既存 Sites へ反映する準備。本番 migration は別途確認。未配備の機能を公開済みと表示しない。　〔設計書だけ: `docs/services/noah-standalone-launch.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L820)<br>
│<br>
◐ 2026-11-21　**Noah 独立版154の本番DB追加と配備を許可**　— 0044〜0053の10 migration、20表。Noah単体の成立を優先しOSとの依存を組み直せる。課金や自動外部実行は広げない。　〔設計書だけ: `docs/services/noah-standalone-launch.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L816)<br>
│<br>
◐ 2026-11-20 19:17　**mvp はローンチ最小限の意味**　— docs/noah/mvp-launch.md に線と作る順 L1〜L9。　〔設計書だけ: `docs/noah/mvp-launch.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L894)<br>
│<br>
◐ 2026-11-20　**設計を3層にして中身を詰める**　— 実装仕様書・型契約と参照実装・実データでの試験。　〔設計書だけ: `docs/noah/README.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L891)<br>
│<br>
◐ 2026-11-20　**別の PC から git で開発を進められるよう main に入れる**　— PR #328。docs/noah/README.md に始め方。　〔設計書だけ: `docs/noah/README.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L900)<br>
│<br>
◐ 2026-11-20　**重複・類似内容を共通化しmii・Noah・本人Mac優先に揃える**　— PR経由でmainへ。順序はstructure/00、名称は06、Noah実行契約はnoah-standalone-launchが正本。　〔設計書だけ: `docs/services/noah-standalone-launch.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1192)<br>
│<br>
◐ 2026-11-20　**誰が見ても作業を自動で進められる詳細設計書を書く**　— 機能ごとに UX → フロント → バックエンド → 試験。　〔設計書だけ: `docs/noah-detailed-design.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L885)<br>
│<br>
◐ 2026-11-20　**Noah 全体の設計書を1冊にする**　— 事業・お金・接続・実行・取り込み・端末・データ。　〔設計書だけ: `docs/noah-design.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L886)<br>
│<br>
◌ 2026-11-19　**コード整理・GitHub保存・main統合。READMEに現在の内容**　— 古い受領票は載せない。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L901)<br>
│<br>
◌ 2026-11-04　**Goalから逆算して役割に割り振る仕組みにする**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L913)<br>

## 2026-10

◌ 2026-10-31　**資金調達：BTC残高証明でファンド出資、USDTは拒否**　— 5,000万円分の残高証明で5億出資、1億につき20%手数料。USDTはフラッシュコインの可能性。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1114)<br>
│<br>
◌ 2026-10-31　**3ヶ月計画：3ヶ月後に今より豊かに**　— 安く仕入れて高く売る。かいやはゼロイチが得意。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1115)<br>
│<br>
◌ 2026-10-30　**ファウンダー／コーファウンダー表記を統一**　— 推薦状上は「一緒にやっている体」。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1113)<br>
│<br>
◌ 2026-10-28　**Seedanceは画質「低」で回す**　— 中は消費が大きい。Klingは微妙。ノエルが30秒を作る。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1108)<br>
│<br>
◌ 2026-10-27　**企業提携よりプリンストンと共同開発**　— 追加提出はポートフォリオ（建物をどうミーに使うか、1件4枚）。事業の財産にもなる。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1104)<br>
│<br>
◌ 2026-10-26　**自分の考えが一番大事（AIは言ったことベース）**　— AIは自分が言ったことをベースにしか考えない。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1099)<br>
│<br>
◌ 2026-10-26　**動画生成はHiggsfieldのKling 4.0、会話をObsidianへ**　— 1秒1トークン。今までの会話・知識を全部Obsidianに移し体系化・図解。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1098)<br>
│<br>
◌ 2026-10-16　**アボカドを知ってもらうためプロジェクトを共有**　— いろんな人に共有し、リプでガンガン言う。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1097)<br>
│<br>
◌ 2026-10-16　**無給で一緒にやる、成果が出たらボーナス**　— 首にするものはない。「モザイク展売」で成果が出たらボーナス。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1090)<br>
│<br>
◌ 2026-10-16　**SNSはやめ、都心に現物（浮遊広告・投影）**　— VR／レンズ広告も。SNSは埋もれやすい。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1091)<br>
│<br>
◌ 2026-10-16　**コミュニティ・ハッカソンで讃える（バッジ・SSD等）**　— 実際はアボカドの問題を解いてもらう。Codexトークン1年無料、自社プラットフォーム使い放題。ノエルもGitを上げる。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1096)<br>
│<br>
◌ 2026-10-16　**かいやの株は10%（6でも）、一旦株1億**　— 前回40→20→10。かいやが一番早く自立する方法を実践。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1088)<br>
│<br>
◌ 2026-10-10　**分配する役はAI、利益を開示、作る人は平等**　— かいやは給料より株価で恩恵。株価が上がるのは絶対的に顧客重視。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1081)<br>
│<br>
◌ 2026-10-10　**プロジェクトを分けMR図でつなぐ（AI従業員）**　— OS・ハードウェア・AMC・スパイダー・ECM（eSIM）・セキュリティ。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1085)<br>
│<br>
◌ 2026-10-07　**クラウドはAWSと提携し安く借りたい**　— 研究対象として。自社クラウドを持つまで。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1064)<br>
│<br>
◌ 2026-10-07　**Gitと設計書を見やすく整理（大学提出用も兼ねる）**　— Telegramのやつ／Private Pixel／いいホテル／OSをリポで分ける。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1052)<br>
│<br>
◌ 2026-10-07　**Fableには設計書だけ作らせ、GPTは実装**　— GPTは設計書が作れない。Fableは高いので設計書だけ。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1054)<br>
│<br>
◌ 2026-10-07　**MR図で全体を図解（eSIMを最上位）**　— eSIMを一番上に、OS・ハードウェアの関係を図にする。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1066)<br>

## 2026-09

◌ 2026-09-22　**開発過程をVlogで全部発信（製品発表まで150日）**　— Clockbotを3日で作る配信、Vlogとゲーム動画の2アカウント。ハード設計案は10個くらい。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1050)<br>
│<br>
◌ 2026-09-22　**代理店を通信会社型にする（セールスなし）**　— Samsung／ソフトバンクのように、代理店が使う通信を独占させてうまみを持たせる。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1035)<br>
│<br>
◌ 2026-09-22　**短期：OS雛形を売る・Xから誘導し導入6000円**　— Google広告不可のためXで「速金希望」を見つけTelegramに誘導。100台売ったら30万無利子で貸す。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1039)<br>
│<br>
◌ 2026-09-22　**未完成プロジェクトを全部つなげ1プロダクトに**　— 「社長はAI、他の人は全員対等」、報酬はトークン、利益開示。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1047)<br>
│<br>
◌ 2026-09-22　**Codexが拒む部分はサーバーでQwenを使う**　— Private Pixel本番化はCodexが拒否→サーバーを借り「Qwenの抜けるやつ」を使う。探すのが最優先。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1045)<br>
│<br>
◌ 2026-09-22　**次に入れたいのは営業が強い人、米国から日本へ逆輸入**　— 50代向けに80〜90年代復刻版ゲーム。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1049)<br>
│<br>
◌ 2026-09-22　**OSは日本のオープンリポ、大事な設計はロック**　— 見せてはいけない設計は「もっとロックなやつ」に入れる。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1034)<br>
│<br>
◌ 2026-09-21　**営業したくない・動画クラファン・特許は格差を生む**　— Telegramからファイル貼ったらツール、データをどこに売れるか。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1029)<br>
│<br>
◌ 2026-09-15　**3万人は自分たちのアカウントで成り立ちを発信して集める**　— きっかけ・経緯・メルカリ自動化の実績・利用者にも利益を、を全部書いて発信。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1013)<br>
│<br>
◌ 2026-09-15　**取れる所から収益を取り再投資、データセンター優先**　— 機材に投資するよりデータセンターを整備した方がよい。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1014)<br>
│<br>
◌ 2026-09-15　**主軸はOS・ハブ、作業中の仕組みはツール化**　— 予算が増えれば他人に開発を任せる。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1024)<br>
│<br>
◌ 2026-09-14　**手作業から自動化へ進める手順**　— まず売る→手動→繰り返しを記録→分解→AIに教える→自動化→他へ広げる。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1003)<br>
│<br>
◌ 2026-09-14　**準備を待たず「とりあえず出して改良」**　— 最終ビジョンがあるので短期の試作・方向転換でも外れない。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1009)<br>
│<br>
◌ 2026-09-14　**自動化事業というよりマーケティングハック**　— 「言ったもん勝ち」。「AIの時代をプッシュしたい」熱量から発信した方が広まる。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1008)<br>
│<br>
◌ 2026-09-14　**営業は1件成約ごとに1万5,000円**　— 売上の半分を営業に還元してもよい。フリーランスサイトで時給で雇い、良ければ引き抜く。ノエルは広告、営業はしない。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L995)<br>
│<br>
◌ 2026-09-14　**直近目標：1か月後（10/14）に100台、1日3台**　— 「1週間以内に10台、5台、1台。1台でいいから売りたい」。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1007)<br>
│<br>
◌ 2026-09-14　**事業売却の目標：30億ぐらいで売る**　— 1億5,000万円→弱い→月1,000人なら3〜4億円→「30億ぐらい」。早めに売却して経営を次の人へ。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1006)<br>
│<br>
◌ 2026-09-14　**サーバー審査は片方通過、OSビルドはかいや側**　— 2つのサイトで審査（マイナンバー）。クレカ登録済み、使った分だけ請求。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1005)<br>
│<br>
◌ 2026-09-14　**月1,000台の逆算：月100件売る代理店を10社**　— 代理店に1件1万5,000円。再販で儲かる二次流通の仕組みにする。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L996)<br>
│<br>
◌ 2026-09-14　**商品ができる前に広告を出す（先行予約）**　— かいや＝OS開発・サーバー・ビルド・価格・代理店、ノエル＝Instagram・Twitter・Google広告。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1004)<br>
│<br>
◌ 2026-09-13　**未決：誰に・いつから・何を任せるか**　— 内製化の範囲、外注の範囲、チーム構成、かいやの判断基準のマニュアル化。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L990)<br>
│<br>
◌ 2026-09-13　**かいやはまず自分でベースを作り、後で人に渡す**　— 理想の形・品質基準・作業の流れを説明できる土台に。人に任せるには見えない部分まで説明する。内製化も検討。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L989)<br>
│<br>
◌ 2026-09-12　**今のうちにユーザーを増やし継続課金を作る**　— ChatGPTで事業が崩れる懸念。AIが「できる」だけではサービスにならない。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L987)<br>
│<br>
◌ 2026-09-12　**日報は無駄、議事録は必要かも**　— AI自動の日報をテレビに表示する案はあるが「日報はかなり無駄」。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L975)<br>
│<br>
◌ 2026-09-12　**最大のリスクは事業をやめること**　— ユーザーが最も困るのは提供元が消えること。将来は誰かに責任を引き継ぐ必要がある。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L973)<br>
│<br>
◌ 2026-09-12　**Google広告は規約で不可の認識**　— 第三者のOS導入・サポート広告は禁止。独自OSなら可だが実態がGrapheneOSなら停止の可能性。媒体は迷い中。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L974)<br>
│<br>
◌ 2026-09-12　**AIモデルの役割分担：Luna・Sol・Astra**　— Luna Max＝調査・コード・開発。Sol＝監視・実行管理。Astra＝設計書レビューのみ（勝手に修正しない）。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L981)<br>
│<br>
◌ 2026-09-12　**OS開発はOracle Cloud等の借りサーバーで**　— 容量・計算資源が足りない。無料サーバー／Linux 8時間1ドルを借りる。CPU選びのレポートをGitHubに保存。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L982)<br>
│<br>
◌ 2026-09-09　**全自動Notion：設計書の変更を通知・連携**　— 設計書をいじったら通知、GitHubの一部ファイルを変えたらNotionへ。他の人も入れられるようセキュリティを徹底。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L968)<br>
│<br>
◌ 2026-09-04　**LinkedInは30人まで、AI界隈から広めてもらう**　— LinkedInは30人しか送れないので、AI界隈から始めて広めてもらう。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L956)<br>
│<br>
◌ 2026-09-04　**BotのAPIは同時に作る・アカウントはTelegramだけ**　— 秘密鍵・APIはsupabase / railway。「テレグラムしか使わないようにしたい」。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L954)<br>
│<br>
◌ 2026-09-03　**セールスなし・無料配布が究極**　— 「アップルみたいにセールスがいないのがいい」。買ってくださいと言いたくない、「その無料配布が究極」。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L951)<br>
│<br>
◌ 2026-09-03　**オンサロと作り上げる**　— 必要な条件に沿って設計書を作る。先にプロダクトを使えるようにし、実機で確認、動画量産。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L948)<br>
│<br>
◌ 2026-09-02　**法人口座はアメリカの法人口座にする**　— 日本の法人口座はやめ、日本発祥を掲げたうえでアメリカの法人口座にする。税率は気にしない。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L940)<br>
│<br>
◌ 2026-09-02　**販促：TikTok・LinkedIn・広告・導入代行商品**　— LinkedInで顔出し慶應OBへ、税理士団体の自動化、Google検索広告、「販売業務を1つ完全自動化します」導入代行付き商品。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L946)<br>
│<br>
◌ 2026-09-02　**かいやさんが一人で触れるようMrにまとめる**　— github購入ボタン（カード情報を入れる手間）、Mrココナラ。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L941)<br>
│<br>
◌ 2026-09-02　**運用は週1確認と朝の進捗確認、指示はTelegram**　— 朝に進捗確認、継続目標7個、次10時。全部Telegramから指示しCodexでリモート。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L942)<br>
│<br>
◌ 2026-09-02　**claudeを新しいメアドで登録しfable5.1を使う**　— 「claude新しいメアドで登録してfable5.1使う」。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L943)<br>
● 2026-12-27　**年表はコードの有無と利用条件を分ける**　— 設定、途中の作業、既定画面を区別する。利用欄が無い点は使えるか未確認。開発環境の年表生成で検査。　〔コードあり（使える）: `scripts/spec-timeline.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L31)<br>
● 2026-12-26 15:35　**Noah と Eve の新案を発言の先例に照らして審議する**　— 前後の発言・訂正・反対根拠から設計と検証へたどる。1,000 人の同時利用と実際の成果受領は別に測る。　〔コードあり: `scripts/statement-precedents.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L37)<br>
◐ 2026-12-25　**「まず Eve で作る」は、急ぎの修理と Eve 自身の直しを除く**　— 仮の決め。　〔設計書だけ: `docs/services/agent-engineering-rules.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L110)　（主な分野: Eve の仕様）<br>
● 2026-12-25　**リンクのページの市場の 3 つの数**　— 作られた・外から開かれた・使われたページの数を、運営の画面に週ごとに出す。数え方は仮の決め。　〔コードあり: `lib/noah-link-market.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L92)　（主な分野: Noah の棚・検索・集める仕組み）<br>
● 2026-12-25　**Eye の運営者の一覧は、掲載の審査者の一覧と同じ物**　— 審査だけを頼む人は足さない。要る時は、先に役を分ける。　〔コードあり: `lib/noah-operator.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L67)<br>
● 2026-12-25　**一般へ出す Agent の段は 3 つ（自分たちだけ・招いた人・一般）**　— 段は記録だけで、付くのは自分たちが作って一般へ出す Agent だけ（今は 0 体）。本番の表は未適用。　〔コードあり: `lib/noah-agent-stages.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L117)<br>
◐ 2026-12-25　**試す順番は、国内のお年寄り 5 人が先、米国の学生が次**　— 仮の決め。米国の学生の募集は下書きだけで、求人は出していない。　〔設計書だけ: `docs/noah/us-testers/posting.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L111)<br>
● 2026-12-25　**Eye の変更を、Agent の番号ごとに覚える**　— ほかの Agent に出ない。全部の詳細は運営者だけ。本番では未確認。　〔コードあり: `lib/noah-eye-store.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L66)<br>
● 2026-12-25　**Eye の言葉の頼みは、前と後を見せてから当てる**　— 運営者と鍵の人だけ。6 つの型だけ。NOAH\_EYE\_ASK は既定で閉。本物のモデルでは未確認。　〔コードあり: `lib/noah-eye-ask.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L116)<br>
● 2026-12-25　**Eye のアイコンは、今ある絵の番号から選ぶ**　— 仮の決め。画像は送れない。全員の画面へ出せるのは運営者だけ。本番の表は未適用。　〔コードあり: `lib/eye/icons.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L115)<br>
● 2026-12-25　**Eye から公開で変えられない部品**　— 値段・同意・お金・本人確認など 11 種類。公開・承認と、当てる側の 2 か所で止める。　〔コードあり: `lib/noah-eye-store.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L65)<br>
◐ 2026-12-25　**米国の学生のテスターの報酬は、決まった額を 1 人 1 回**　— 途中でやめても同じ額（候補）。合計の上限は本人が決める。募集も支払いもしていない。　〔設計書だけ: `docs/noah/us-testers/posting.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L97)<br>
● 2026-12-24 02:30　**録音の控え・封をした予測・止まっている物の 1 枚（発案）**　— Claude の発案。録音の話題の行き先、止まっている作業、期日まで封をする予測を調べる道具を追加。予測は通信せず、最初の封は本人か Claude が作る。作業票 354〜356。　〔コードあり: `scripts/sealed-forecast.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L163)<br>
◐ 2026-12-23 23:08　**止まっている作業を全部終わらせる**　— 開いている PR を 1 本ずつ仕分けし、録音の内容の行き先を決め、Codex が順に進める。作業票 340〜356。　〔設計書だけ: `docs/noah/codex-master-design-20261223.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L161)<br>
● 2026-12-21　**Noahの依頼を画面を閉じても続け、保存した成果を検査する**　— 仕事の版と送信権限を照合し、巡回で次の工程を引き継ぐ。　〔コードあり: `lib/noah-package-worker.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L194)　（主な分野: つなげる・動かす・クラウド）<br>
● 2026-12-20 05:37　**設計に関わる発言と判断を年表へ記録する**　— 発言、設計案、決まったことの状態を分ける。　〔コードあり（使える）: `scripts/spec-timeline.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L143)<br>
● 2026-12-19　**Eve の作成工程ごとに推論先を選ぶ**　— 調査・実装・軽い処理を分け、個人データを扱う工程は端末内に置く。 工程ごとの振り分けはある。個人データの工程を必ず端末に置く決まりは、この file では確かめられない。　〔コードあり（途中）: `lib/eve-engine-router.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L145)　（主な分野: Eve の仕様）<br>
● 2026-12-18　**AMC が24時間、担当別に改善を続ける**　— 担当を順番に選び、作業者と別の担当が検収する。本人の選択が必要な範囲を保留して他の作業を進める。　〔コードあり: `scripts/amc-patrol.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L213)<br>
● 2026-12-18　**各ページとファイル群の担当を決めて AMC が統括する**　— Git のパスから主担当と独立検収者を引き、共用ファイルの変更は現担当に集約する。　〔コードあり: `scripts/amc-owners.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L216)<br>
◐ 2026-12-18　**avokado に核融合エネルギー研究部門を設置**　— 宇宙の居住区の電源を長期目標に、材料研究担当と独立検証担当が公開文献の比較から始める。　〔設計書だけ: `docs/research/fusion-energy-material-review.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L211)<br>
● 2026-12-18　**Eve が作業に適した LLM を選び、トークンの消費を抑える**　— AMC の巡回はクラウドとオフラインに対応し、Eve は作業・検収の品質とトークン数を比べる。　〔コードあり: `scripts/amc-eve-patrol.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L210)<br>
● 2026-12-14 15:05　**Eye は自分の住所（/eye/…）の中だけ。普通の頁には出さない**　— 普通の住所には保存した物があっても Eye を出さず、前の印は消す。/eye/&lt;住所&gt; がその頁の Eye。Eye の中で進んだ先も /eye/… のまま、アカウント無しで全部変えられる。　〔コードあり: `lib/eye/flag.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L223)<br>
● 2026-12-14 14:32　**鍵を渡した人も、Eye の変更を公開できる**　— 運営者が作る鍵（期限・取り消し・すぐ公開か承認のあと）。文字と並びの変更だけ。どの鍵の変更かを残し、鍵ごとに全部戻せる。　〔コードあり: `lib/noah-eye-store.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L226)<br>
● 2026-12-14 14:23　**Eye の変更を、運営者が本番へ公開する**　— 運営者が「公開する」を押すと全員の画面に出る。アカウントの無い人の変更はほかの人を変えない。設定 NOAH\_EYE\_PUBLISH（既定は閉）。　〔コードあり: `lib/noah-eye-api.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L225)<br>
● 2026-12-14 14:23　**Eye で、押せばほかの頁へ進み、どの頁も変えられる**　— 選んだ部分をもう一度押すと（間が空いても）開くか押す。バーの 1 行目に開く・押す。帯の「ページ」でほかの頁へ。扉は 1 タブで 1 回。短い文字も選べる。　〔コードあり: `lib/eye/kit.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L224)<br>
◐ 2026-12-14　**進め方の訂正: 実装は Opus、見張る役は Sonnet**　— 2026-12-13 18:54 の行の読み違いを直す。設計と作業票は Fable。読みが合っているかは本人に確認中。　〔設計書だけ: `docs/structure/07-decisions-from-minutes.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L254)<br>
● 2026-12-14　**Eye の変更一覧は、ページをまたいで時刻と名札を出す**　— 運営者か編集鍵の名札を出す。匿名のローカル編集は送らない。設定 NOAH\_EYE\_PUBLISH が開いている時だけ動く。　〔コードあり: `lib/noah-eye-store.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1457)<br>
● 2026-12-14　**共有用の /eye は、いつも英語の guest で開く**　— 保存済みの表示にかかわらない。運営者は /eye?for=avokado を使う。　〔コードあり: `lib/eye/flag.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L229)<br>
● 2026-12-14　**Eye の個別鍵は即時公開が既定。取り消しても履歴を残す**　— 取り下げた後も、送った時刻と値の行が残る。設定 NOAH\_EYE\_PUBLISH が開いている時だけ動く。　〔コードあり: `lib/noah-eye-store.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1458)<br>
● 2026-12-14　**/eye は、メニューを挟まずゲストの扉を開く**　— 画面を分けた後も同じ。　〔コードあり: `lib/eye/flag.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L228)<br>
● 2026-12-13 23:54　**共通の管理者画面 Eye を本物の頁の上で avoado.si/eye に**　— 写しではなく本物の Noah の頁の上で動かす。入口 /eye。詳細やほかの頁へ Eye のまま進める。変えた物はこのブラウザの中だけ（段 2 の保存は別）。　〔コードあり: `docs/services/noah-eye.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L264)<br>
◐ 2026-12-13 20:03　**続けて任せる Agent は、設計が Fable、実装が Opus**　— 「それをopusに実装させて」。18:54 の「実装は Sonnet」は、ほかの作業票ではそのまま。　〔設計書だけ: `docs/noah/standing-agent-20261213.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L269)<br>
● 2026-12-13 18:54　**決定の記録は 1 行に 1 つの話題。決定 1 つを 1 つの点にする**　— 「原因解明と2度とそういうことが起こらないようにして」。年表を README の一番下に出す。質問の前に年表を読む。　〔コードあり: `scripts/spec-timeline.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L289)<br>
◐ 2026-12-13 18:54　**設計は Fable、実装は Sonnet、見る役は Opus**　— 「全部まずfableが考えて、実装はopus監視役のsonnetとかにして。sonnetで足りない部分はopusにしてね」　〔設計書だけ: `docs/structure/07-decisions-from-minutes.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L291)<br>
● 2026-12-13 18:26　**手放す Agent は設計を Fable、実装を Opus が行う**　— 設計は作業票 277。実装は PR #329。Mac の受入は作業票 278。　〔コードあり: `codex/tasks/277-noah-letting-go-complete.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L286)<br>
◌ 2026-12-12　**rock の Cloudflare のアカウントは kaiya の物でつないだ**　— 会話だけに残っていた決定。2026-12-13 に記録へ足した。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L319)<br>
◐ 2026-12-11 04:50　**Fableは頭脳が要る部分だけ行い、残りは引き継ぎ書でOpusに渡す**　— 引き継ぎ書 handover-model-shelf-wiring-20261211.md。　〔設計書だけ: `docs/noah/handover-model-shelf-wiring-20261211.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L340)<br>
◐ 2026-12-11 04:44　**正本5ファイルの記述を直し、task 08はやらず、Bot改名は保留**　— AMCの3本の1本化もやらない。pushの決まりはClaudeは決めない。task 09 にまとめた。　〔設計書だけ: `codex/tasks/09-repo-tidy-finish.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L350)<br>
◐ 2026-12-11 04:37　**表・列・索引を足すmigrationは4条件でその都度の許可を不要にする**　— main入り・2回流して不変・前後確認・記録。消す物と意味を変える物は確認のまま。AGENTS.md §6・CLAUDE.md §2。　〔設計書だけ: `AGENTS.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L338)<br>
◐ 2026-12-11 03:42　**本番D1への適用・本物のお金・開く設定・本物のStripe確認を許可**　— 「全部完全に実装してpush merge」。作業票211〜224の「本人の許可の後」は許可済みとして読む。　〔設計書だけ: `docs/history/20261211-repo-map-and-rules.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L346)<br>
◐ 2026-12-11 03:41　**実装は全部 Opus で push・merge まで**　— task 245・246・224・241。　〔設計書だけ: `codex/tasks/245-eve-step-price-shelf.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L357)<br>
◐ 2026-12-11 03:41　**起業支援枠へ Cloudflare→AWS→Azure の順で申し込む**　— ニューヨークの avocado LLC。会社の事実が8つ足りず未送信。 2026-12-25 の時点でも未送信。送る許可は申込ごとに要る。残りと期限を見るコードはある（設定は空）。　〔設計書だけ: `docs/noah/startup-credits-applications-20261211.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L357)<br>
◐ 2026-12-11 03:41　**Claude 用の Higgsfield アカウントを決める**　— deconstructivistshrimp1828（Ultra）。　〔設計書だけ: `docs/noah/model-shelf-design-20261211.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L357)<br>
◐ 2026-12-11 03:34　**task 08（lib/sky を lib/sky/ へ動かす）は保留**　— Claude の決め。地図で目的を達したので、実行前に本人へ確かめる。　〔設計書だけ: `codex/tasks/08-sky-lib-foldering.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L351)<br>
○ 2026-12-11 03:34　**正本5ファイルの version 一致は変えず本人に確認**　— どの5つか分からないため。rock-pro-hardware-engineer は起動の文だけ替えた。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L351)<br>
● 2026-12-11 03:34　**リポジトリの地図（PR #256）を main に入れる**　— 本人の決め。全部実装・push・merge まで。　〔コードあり: `scripts/map.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L351)<br>
◐ 2026-12-11 03:34　**担当Agentの「読む物」を地図の読み方に替える**　— task 09。自動で作る10本のBotの文も直す。Pro の製品の中身は変えない。　〔設計書だけ: `codex/tasks/09-agent-reading-map.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L351)<br>
◐ 2026-12-11 03:32　**Noah改善を3つの段（task 250・251・252）で進める**　— 設計は Claude、実装は Opus。正本は spec-250/251/252。　〔設計書だけ: `docs/noah/spec-250-first-look.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L360)<br>
◐ 2026-12-11 03:32　**本番で登録なしの一周確認は可。D1 の列は本人が言うまで流さない**　— 無料Agent 2〜3個で確認。登録・購入・eSIMは押さない。migration は足さない。　〔設計書だけ: `docs/noah/improvement-proposal-20261211.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L360)<br>
● 2026-12-11 02:36　**1行20,000字以上のファイルは検索から外す（map:check）**　— 長い行のファイルは検索対象外。　〔コードあり: `scripts/README.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L361)<br>
● 2026-12-11 02:36　**読む順は 役割→話題→ファイル→行。map.mjs が一覧を出す**　— 手で保つのは data/repo-areas.json の1枚だけ。　〔コードあり: `scripts/map.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L361)<br>
● 2026-12-11 02:36　**AGENTS.md は120行以内。Claude設定メモを別ファイルへ移す**　— docs/claude-code-settings-memo.md へ。　〔コードあり: `AGENTS.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L361)<br>
◐ 2026-12-11 02:36　**lib・components・tests のフォルダ分けはしない**　— import や並行の枝を壊すため。名前の付け方と地図で代える。　〔設計書だけ: `docs/structure/09-repo-layout.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L361)<br>
◐ 2026-12-11 02:36　**07 の決定表は見出しのすぐ下に足す**　— 311KB を全部読まずに足せる。　〔設計書だけ: `docs/structure/09-repo-layout.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L361)<br>
● 2026-12-11 02:31　**12の問いをClaudeに任せた。SNS拡張7章・作業の1コマ4章・冷える道9章**　— Metaへの申請・インスタのアカウント作成・冷える道を設計に入れる事は決めていない。 2026-12-25: コマは一部（MCP で作る画面と提供元の実行の画面は、まだ）。5 秒の動きはコードあり。100 円は置き換え済みで、値段は付けない。　〔コードあり: `components/noah-work-panels.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1443)<br>
○ 2026-12-05　**main直接pushの運用に切り替え**　— avoado.siの公開版を確認先に、作業ごとに検証・コミットしmainへ直接push。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L481)<br>
● 2026-12-04 04:24　**調べ物の索引をWorkerから外し静的ファイルから読む**　— Workerが上限10MiBの96.9%になったため。読めない時は調査カタログだけ503。　〔コードあり: `scripts/stage-noah-research-index.mjs`〕　[出どころ](../structure/07-decisions-from-minutes.md#L500)<br>
◐ 2026-12-04 03:29　**問い75個ほかを任された判断で決めた**　— 決め方は6つ。みなし取り分は採らない。支援は法律と税の確かめまで始めない。会社のサイトに仕事を受ける入口を作る。　〔設計書だけ: `docs/noah/decisions-delegated-20261204.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L512)<br>
◐ 2026-12-04　**保存差分の統合。役割は04と06を継承する**　— 11月4日の旧案は当時の検討記録として扱う（PR #174）。　〔設計書だけ: `docs/structure/04-eve-noa-amc-sky.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L510)<br>
● 2026-12-04　**公開の判定の数え方（合図の成功は2xxで動いた回だけ）**　— 判定は1枚の記録(launch-record)にまとめ、自動の確かめだけではGを合格にしない。　〔コードあり: `lib/noah-launch-record.ts`〕　[出どころ](../structure/07-decisions-from-minutes.md#L478)<br>
● 2026-11-30　**PrincetonのユーザーがNoahとEveを使えるようにする**　— 利用例の整備にコミュニティの協力を募る。　〔コードあり: `app/princeton/page.tsx`〕　[出どころ](../structure/07-decisions-from-minutes.md#L557)<br>
○ 2026-11-29　**Noah公開時は毎分の無料クラウド起動Workerで予定・通知も起動**　— Cloudflare無料枠のcron上限のため。新規有料契約・既存cron削除はしない（task144, PR #123）。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L1407)<br>
◐ 2026-11-28 21:10　**研究は公開リポジトリに出す。特許は追わない**　— 公開を強みに変える方法は提案として同文書に書く。研究の中身は未決定。　〔設計書だけ: `docs/noah/next-design-research-20261128.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L595)<br>
◐ 2026-11-28　**Agentの公式と月次分配条件を事業設計書からたどれるようにする**　— 困りごとからの設計と需要の確かめ方、個人収益と共通原資の範囲もまとめる。　〔設計書だけ: `docs/structure/05-business.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1395)<br>
◐ 2026-11-28　**個人利益の共同還元案を正本Gitの進捗と照合して実装範囲を明示**　— mainの稼働向け実装と草案PRの追加設計を事業・技術仕様に書く。　〔設計書だけ: `docs/noah/shared-compute-business.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1399)<br>
◐ 2026-11-27 15:58　**本番D1 0060を当てる等、先に許可した作業**　— D1に0060、外の道具で確認、Workers Paid直前まで、試行を開く、目的型を無料で1つ。　〔設計書だけ: `docs/noah/spec-127-label-pipeline.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L607)<br>
○ 2026-11-27　**貼り直した会話で外れた段落の行を各文書から外した**　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L612)<br>
○ 2026-11-26　**avokado-main/avokdoの分離案を取り下げ、avokdoへ統合**　— 最新origin/mainを土台にし、旧ブランチは保全。VS Code入口は1フォルダ。task133。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L648)<br>
◌ 2026-11-24　**k999ln を共同作業者に足し、Claude の GitHub App を入れた**　— 会話だけに残っていた決定。2026-12-13 に記録へ足した。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L319)<br>
◐ 2026-11-22 19:36　**GitHubの正本は今後 iceiceice999/rock**　— 「今後 iceiceice の方で github 全部あげてね」。　〔設計書だけ: `docs/structure/06-naming.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L743)<br>
○ 2026-11-22　**avoado.siの公開ソースの正本をGitHub mainに統一**　— Macのavokado-mainとSitesは同じGitツリー。本番修正もmainに取り込んでから公開。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L1260)<br>
○ 2026-11-21　**#350 は CI が緑ならマージしてよい。#337 は CI 修復後に別で**　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L870)<br>
○ 2026-11-21　**commit は作者 noellesugar99・コミッター Claude**　— 前の commit は書き換えない。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L871)<br>
○ 2026-11-21　**#352 は main にマージ可。#349 には使わない旨をコメント**　— PR は閉じない。　〔まだ無い〕　[出どころ](../structure/07-decisions-from-minutes.md#L879)<br>
◐ 2026-11-21　**Noah の配布先は https://avoado.si/noah**　— 最新 main を既存 Sites へ反映する準備。本番 migration は別途確認。未配備の機能を公開済みと表示しない。　〔設計書だけ: `docs/services/noah-standalone-launch.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L821)<br>
◐ 2026-11-21　**Noah 独立版154の本番DB追加と配備を許可**　— 0044〜0053の10 migration、20表。Noah単体の成立を優先しOSとの依存を組み直せる。課金や自動外部実行は広げない。　〔設計書だけ: `docs/services/noah-standalone-launch.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L817)<br>
◐ 2026-11-20 19:17　**mvp はローンチ最小限の意味**　— docs/noah/mvp-launch.md に線と作る順 L1〜L9。　〔設計書だけ: `docs/noah/mvp-launch.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L895)<br>
◐ 2026-11-20　**設計を3層にして中身を詰める**　— 実装仕様書・型契約と参照実装・実データでの試験。　〔設計書だけ: `docs/noah/README.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L892)<br>
◐ 2026-11-20　**別の PC から git で開発を進められるよう main に入れる**　— PR #328。docs/noah/README.md に始め方。　〔設計書だけ: `docs/noah/README.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L901)<br>
◐ 2026-11-20　**重複・類似内容を共通化しmii・Noah・本人Mac優先に揃える**　— PR経由でmainへ。順序はstructure/00、名称は06、Noah実行契約はnoah-standalone-launchが正本。　〔設計書だけ: `docs/services/noah-standalone-launch.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L1193)<br>
◐ 2026-11-20　**誰が見ても作業を自動で進められる詳細設計書を書く**　— 機能ごとに UX → フロント → バックエンド → 試験。　〔設計書だけ: `docs/noah-detailed-design.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L886)<br>
◐ 2026-11-20　**Noah 全体の設計書を1冊にする**　— 事業・お金・接続・実行・取り込み・端末・データ。　〔設計書だけ: `docs/noah-design.md`〕　[出どころ](../structure/07-decisions-from-minutes.md#L887)<br>
◌ 2026-11-19　**コード整理・GitHub保存・main統合。READMEに現在の内容**　— 古い受領票は載せない。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L902)<br>
◌ 2026-11-04　**Goalから逆算して役割に割り振る仕組みにする**　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L914)<br>
◌ 2026-10-31　**資金調達：BTC残高証明でファンド出資、USDTは拒否**　— 5,000万円分の残高証明で5億出資、1億につき20%手数料。USDTはフラッシュコインの可能性。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1115)<br>
◌ 2026-10-31　**3ヶ月計画：3ヶ月後に今より豊かに**　— 安く仕入れて高く売る。かいやはゼロイチが得意。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1116)<br>
◌ 2026-10-30　**ファウンダー／コーファウンダー表記を統一**　— 推薦状上は「一緒にやっている体」。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1114)<br>
◌ 2026-10-28　**Seedanceは画質「低」で回す**　— 中は消費が大きい。Klingは微妙。ノエルが30秒を作る。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1109)<br>
◌ 2026-10-27　**企業提携よりプリンストンと共同開発**　— 追加提出はポートフォリオ（建物をどうミーに使うか、1件4枚）。事業の財産にもなる。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1105)<br>
◌ 2026-10-26　**自分の考えが一番大事（AIは言ったことベース）**　— AIは自分が言ったことをベースにしか考えない。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1100)<br>
◌ 2026-10-26　**動画生成はHiggsfieldのKling 4.0、会話をObsidianへ**　— 1秒1トークン。今までの会話・知識を全部Obsidianに移し体系化・図解。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1099)<br>
◌ 2026-10-16　**アボカドを知ってもらうためプロジェクトを共有**　— いろんな人に共有し、リプでガンガン言う。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1098)<br>
◌ 2026-10-16　**無給で一緒にやる、成果が出たらボーナス**　— 首にするものはない。「モザイク展売」で成果が出たらボーナス。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1091)<br>
◌ 2026-10-16　**SNSはやめ、都心に現物（浮遊広告・投影）**　— VR／レンズ広告も。SNSは埋もれやすい。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1092)<br>
◌ 2026-10-16　**コミュニティ・ハッカソンで讃える（バッジ・SSD等）**　— 実際はアボカドの問題を解いてもらう。Codexトークン1年無料、自社プラットフォーム使い放題。ノエルもGitを上げる。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1097)<br>
◌ 2026-10-16　**かいやの株は10%（6でも）、一旦株1億**　— 前回40→20→10。かいやが一番早く自立する方法を実践。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1089)<br>
◌ 2026-10-10　**分配する役はAI、利益を開示、作る人は平等**　— かいやは給料より株価で恩恵。株価が上がるのは絶対的に顧客重視。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1082)<br>
◌ 2026-10-10　**プロジェクトを分けMR図でつなぐ（AI従業員）**　— OS・ハードウェア・AMC・スパイダー・ECM（eSIM）・セキュリティ。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1086)<br>
◌ 2026-10-07　**クラウドはAWSと提携し安く借りたい**　— 研究対象として。自社クラウドを持つまで。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1065)<br>
◌ 2026-10-07　**Gitと設計書を見やすく整理（大学提出用も兼ねる）**　— Telegramのやつ／Private Pixel／いいホテル／OSをリポで分ける。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1053)<br>
◌ 2026-10-07　**Fableには設計書だけ作らせ、GPTは実装**　— GPTは設計書が作れない。Fableは高いので設計書だけ。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1055)<br>
◌ 2026-10-07　**MR図で全体を図解（eSIMを最上位）**　— eSIMを一番上に、OS・ハードウェアの関係を図にする。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1067)<br>
◌ 2026-09-22　**開発過程をVlogで全部発信（製品発表まで150日）**　— Clockbotを3日で作る配信、Vlogとゲーム動画の2アカウント。ハード設計案は10個くらい。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1051)<br>
◌ 2026-09-22　**代理店を通信会社型にする（セールスなし）**　— Samsung／ソフトバンクのように、代理店が使う通信を独占させてうまみを持たせる。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1036)<br>
◌ 2026-09-22　**短期：OS雛形を売る・Xから誘導し導入6000円**　— Google広告不可のためXで「速金希望」を見つけTelegramに誘導。100台売ったら30万無利子で貸す。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1040)<br>
◌ 2026-09-22　**未完成プロジェクトを全部つなげ1プロダクトに**　— 「社長はAI、他の人は全員対等」、報酬はトークン、利益開示。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1048)<br>
◌ 2026-09-22　**Codexが拒む部分はサーバーでQwenを使う**　— Private Pixel本番化はCodexが拒否→サーバーを借り「Qwenの抜けるやつ」を使う。探すのが最優先。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1046)<br>
◌ 2026-09-22　**次に入れたいのは営業が強い人、米国から日本へ逆輸入**　— 50代向けに80〜90年代復刻版ゲーム。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1050)<br>
◌ 2026-09-22　**OSは日本のオープンリポ、大事な設計はロック**　— 見せてはいけない設計は「もっとロックなやつ」に入れる。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1035)<br>
◌ 2026-09-21　**営業したくない・動画クラファン・特許は格差を生む**　— Telegramからファイル貼ったらツール、データをどこに売れるか。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1030)<br>
◌ 2026-09-15　**3万人は自分たちのアカウントで成り立ちを発信して集める**　— きっかけ・経緯・メルカリ自動化の実績・利用者にも利益を、を全部書いて発信。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1014)<br>
◌ 2026-09-15　**取れる所から収益を取り再投資、データセンター優先**　— 機材に投資するよりデータセンターを整備した方がよい。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1015)<br>
◌ 2026-09-15　**主軸はOS・ハブ、作業中の仕組みはツール化**　— 予算が増えれば他人に開発を任せる。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1025)<br>
◌ 2026-09-14　**手作業から自動化へ進める手順**　— まず売る→手動→繰り返しを記録→分解→AIに教える→自動化→他へ広げる。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1004)<br>
◌ 2026-09-14　**準備を待たず「とりあえず出して改良」**　— 最終ビジョンがあるので短期の試作・方向転換でも外れない。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1010)<br>
◌ 2026-09-14　**自動化事業というよりマーケティングハック**　— 「言ったもん勝ち」。「AIの時代をプッシュしたい」熱量から発信した方が広まる。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1009)<br>
◌ 2026-09-14　**営業は1件成約ごとに1万5,000円**　— 売上の半分を営業に還元してもよい。フリーランスサイトで時給で雇い、良ければ引き抜く。ノエルは広告、営業はしない。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L996)<br>
◌ 2026-09-14　**直近目標：1か月後（10/14）に100台、1日3台**　— 「1週間以内に10台、5台、1台。1台でいいから売りたい」。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1008)<br>
◌ 2026-09-14　**事業売却の目標：30億ぐらいで売る**　— 1億5,000万円→弱い→月1,000人なら3〜4億円→「30億ぐらい」。早めに売却して経営を次の人へ。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1007)<br>
◌ 2026-09-14　**サーバー審査は片方通過、OSビルドはかいや側**　— 2つのサイトで審査（マイナンバー）。クレカ登録済み、使った分だけ請求。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1006)<br>
◌ 2026-09-14　**月1,000台の逆算：月100件売る代理店を10社**　— 代理店に1件1万5,000円。再販で儲かる二次流通の仕組みにする。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L997)<br>
◌ 2026-09-14　**商品ができる前に広告を出す（先行予約）**　— かいや＝OS開発・サーバー・ビルド・価格・代理店、ノエル＝Instagram・Twitter・Google広告。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L1005)<br>
◌ 2026-09-13　**未決：誰に・いつから・何を任せるか**　— 内製化の範囲、外注の範囲、チーム構成、かいやの判断基準のマニュアル化。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L991)<br>
◌ 2026-09-13　**かいやはまず自分でベースを作り、後で人に渡す**　— 理想の形・品質基準・作業の流れを説明できる土台に。人に任せるには見えない部分まで説明する。内製化も検討。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L990)<br>
◌ 2026-09-12　**今のうちにユーザーを増やし継続課金を作る**　— ChatGPTで事業が崩れる懸念。AIが「できる」だけではサービスにならない。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L988)<br>
◌ 2026-09-12　**日報は無駄、議事録は必要かも**　— AI自動の日報をテレビに表示する案はあるが「日報はかなり無駄」。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L976)<br>
◌ 2026-09-12　**最大のリスクは事業をやめること**　— ユーザーが最も困るのは提供元が消えること。将来は誰かに責任を引き継ぐ必要がある。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L974)<br>
◌ 2026-09-12　**Google広告は規約で不可の認識**　— 第三者のOS導入・サポート広告は禁止。独自OSなら可だが実態がGrapheneOSなら停止の可能性。媒体は迷い中。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L975)<br>
◌ 2026-09-12　**AIモデルの役割分担：Luna・Sol・Astra**　— Luna Max＝調査・コード・開発。Sol＝監視・実行管理。Astra＝設計書レビューのみ（勝手に修正しない）。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L982)<br>
◌ 2026-09-12　**OS開発はOracle Cloud等の借りサーバーで**　— 容量・計算資源が足りない。無料サーバー／Linux 8時間1ドルを借りる。CPU選びのレポートをGitHubに保存。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L983)<br>
◌ 2026-09-09　**全自動Notion：設計書の変更を通知・連携**　— 設計書をいじったら通知、GitHubの一部ファイルを変えたらNotionへ。他の人も入れられるようセキュリティを徹底。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L969)<br>
◌ 2026-09-04　**LinkedInは30人まで、AI界隈から広めてもらう**　— LinkedInは30人しか送れないので、AI界隈から始めて広めてもらう。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L957)<br>
◌ 2026-09-04　**BotのAPIは同時に作る・アカウントはTelegramだけ**　— 秘密鍵・APIはsupabase / railway。「テレグラムしか使わないようにしたい」。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L955)<br>
◌ 2026-09-03　**セールスなし・無料配布が究極**　— 「アップルみたいにセールスがいないのがいい」。買ってくださいと言いたくない、「その無料配布が究極」。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L952)<br>
◌ 2026-09-03　**オンサロと作り上げる**　— 必要な条件に沿って設計書を作る。先にプロダクトを使えるようにし、実機で確認、動画量産。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L949)<br>
◌ 2026-09-02　**法人口座はアメリカの法人口座にする**　— 日本の法人口座はやめ、日本発祥を掲げたうえでアメリカの法人口座にする。税率は気にしない。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L941)<br>
◌ 2026-09-02　**販促：TikTok・LinkedIn・広告・導入代行商品**　— LinkedInで顔出し慶應OBへ、税理士団体の自動化、Google検索広告、「販売業務を1つ完全自動化します」導入代行付き商品。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L947)<br>
◌ 2026-09-02　**かいやさんが一人で触れるようMrにまとめる**　— github購入ボタン（カード情報を入れる手間）、Mrココナラ。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L942)<br>
◌ 2026-09-02　**運用は週1確認と朝の進捗確認、指示はTelegram**　— 朝に進捗確認、継続目標7個、次10時。全部Telegramから指示しCodexでリモート。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L943)<br>
◌ 2026-09-02　**claudeを新しいメアドで登録しfable5.1を使う**　— 「claude新しいメアドで登録してfable5.1使う」。　〔未確認〕　[出どころ](../structure/07-decisions-from-minutes.md#L944)<br>
