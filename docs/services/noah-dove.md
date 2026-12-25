# Noah — Dove（仕事を取ってくる Agent）

2026-12-24 作成。**状態: サーバー・本人のパソコン側・画面・Eve の提案を実装した。設定（`NOAH_DOVE`）は閉じている。本番の D1 には、まだ当てていない。本物の売り場へは、まだ 1 回も送っていない。**

設計の正本は [Dove と登録エージェント](../noah/dove-and-registration-20261214.md) の 6・7 章。土台は [Agent の「手」](noah-hands.md)。作業票 296 は、350（サーバー）と 351（Mac）に分けた。2026-12-18 の本人の決定により、会社の口は作らない。応募は、本人の名義で、本人のパソコンから送る。

## 1. 書式（04 §3）

- 本人が言う一言:「勝手に取ってきてほしいよね」（2026-12-14）、「早く作る」（2026-12-24）。
- Goal: 目的＝Eve で作った Agent が、公開の募集を読み、委任状の範囲の応募を、本人のパソコンから 1 回だけ送る / 入力＝設計の手、委任状（売り場の注意への同意を含む）、読んだ募集 / 期待＝応募の結果が、次の回に Agent と本人へ届く。
- AMC の工程:
  1. 募集を読む・応募の文を書く・門を通す（`lib/noah-hands-runner.ts`）— 合格条件: 注意に同意していない売り場へ、自動で送った応募は 0 件（文は作り、本人の一覧に入れる）。
  2. 案を比べて 1 つ選ぶ（`lib/noah-proposal-scoring-run.ts`。`NOAH_DOVE_SCORING` が開いている時だけ。閉じている時は、この工程を飛ばす）— 合格条件: 門で外れた案と、本人が選んでいない割れた案が、箱に入った件数 0。[応募の採点](noah-proposal-scoring.md) の 6 章。
  3. 箱に入れる（`lib/noah-hands-dispatch.ts`）— 合格条件: 提案文は暗号だけ。手の記録は `claimed` のまま。
  4. パソコンが取りに来る（`POST /api/noah/hands/device` の `take`）— 合格条件: 取り止め・期限切れ・ブレーキの後に渡した件数 0。確かめるのは、渡す行を書き換える同じ 1 つの文。
  5. パソコンが送る（`toolkits/noah-coconala/dove.mjs`）— 合格条件: 同じ番号で 2 回送る道 0。中身の SHA-256 が違えば送らない。
  6. 結果を返す（`report`）— 合格条件: 同じ結果の 2 回目は 200、違う結果は 409。
- 失敗時: 6 時間（候補）取りに来なければ `failed`。渡した後、40 分連絡が無ければ `unknown`。どちらも送り直さない。失敗か結果不明が 3 回続いたら、その売り場への手を止めて知らせる。パソコンが眠っていて期限が来ただけの時は、止める合図にしない（続いた失敗の数にも入れない）。本人が「送らない」と答えた物も、本人の判断なので、同じく数えない。ブレーキが掛かっている間は、待っている応募を渡さず、閉じもしない。外れたら渡り、6 時間の期限が来たら閉じる。
- 出力先: 自分用 Agent の「続けて任せる」の中の「このパソコンで応募を送る」。新しいページは無い。
- Wallet: 続けて任せると同じ。新しい課金は無い。
- hardware profile 依存: 応募を送るのは、Google Chrome と Node.js のある Mac。

クラウドワークスの応募と、ココナラの応募のうち Mac をつないでいない時・注意に同意していない時の物は、本人が送る。Noah は、売り場へ送らない。箱の行に端末の ID が無く、端末の口からは渡さない。72 時間（候補）で閉じる。画面では「あなたが送る応募」に出る。委任状に同意し直しても、一覧に残る。委任状を止めると、一覧から消える。

受ける仕事は、遠隔で完結し、AI だけで終わる物に限る（2026-12-24 本人）。電話・面談・顔・声・現地・居住地・資格・体験談が要る募集は、読んだ段で外す（`personNeeded`）。

## 2. 表と入口

| 物 | 名前 |
| --- | --- |
| 表 | `noah_hand_devices`（鍵は SHA-256 だけ。本人ごとに、生きている物は 1 つ）・`noah_hand_dispatches`（`drizzle/0095_noah_hand_dispatches.sql`）。採点を開ける時は `noah_proposal_scorings`・`noah_proposal_ledger`（`drizzle/0121_noah_proposal_scoring.sql`） |
| 応募の鍵と上限 | `noah_hand_applications`（本人・売り場・募集の番号は 1 行だけ。`drizzle/0140_noah_hand_applications.sql`）。数は `lib/noah-hand-caps.ts` の表。送り方は `lib/noah-hands-rule.ts` の `noahApplySendMode` の 1 つで決める。[手の 3.2](noah-hands.md) |
| 端末の口 | `POST /api/noah/hands/device`（`take`・`report`。鍵だけで見分ける。Cookie は読まない） |
| 本人の入口 | `/api/noah/hands` の `device.add`・`device.revoke`・`proposal.report`。採点が開いている時だけ `proposal.choose`・`proposal.outcome`。鍵を返すのは、足した時の 1 回だけ |
| 見回り | `/api/noah/automation/tick` |
| 設定 | `NOAH_DOVE=on` と `NOAH_HANDS_KEY`（16 進 64 文字）。`NOAH_HANDS`・`NOAH_STANDING` も要る。募集を読むには `NOAH_WORK_SHARE_PUBLIC_READ=true` も要る。案を複数作って採点する流れは `NOAH_DOVE_SCORING=on` |

## 3. まだ無い物

- 依頼者への返信・納品（手の台帳の planned）。入金の読み戻しは、照合済みの最初の入金 1 件だけ（[手の台帳](noah-hands.md)の 2.1）。だから、受注の数はまだ数えない。
- Upwork・ランサーズ・@SOHO・Fiverr の募集の読み取り。[売り場ごとの決まり](noah-earn-venues.md)。
- Mac の自動起動。
- 1 つの募集に案を複数作り、採点して選ぶ流れを、本物のモデルで動かした記録。コードはある（[応募の採点](noah-proposal-scoring.md) の 6 章）。設定は閉じている。

## 4. 開け方（本人が行う）

1. 本番の D1 に migration を当てる（足すだけ。`AGENTS.md` §6 の 4 つの条件）。
2. 2 章の設定を置いて、配備し直す。
3. Eve に「ココナラで仕事を取ってきて」と頼み、手を持つ設計から Agent を作る。
4. 売り場の注意を読んで、委任状に同意する。応募の数は、1 つの売り場で、始めの 7 日は 24 時間に 1 件に、自動でなる（その後は 24 時間に 10 件。どれも候補。`lib/noah-hand-caps.ts` の表。`drizzle/0140_noah_hand_applications.sql` を当てた後に効く。当てる前は、委任状の応募の数を「24 時間に 1 件」にする）。
5. 「パソコンを 1 台つなぐ」を押し、[README の手順](../../toolkits/noah-coconala/README.md#dove)で Mac をつなぐ。
6. 最初の 1 件は、`--once` で、画面を見ながら送る。

止める時は、画面の「全部止める」か、Mac の `STOP` のファイル。

## 5. 注意

ココナラの決まりに、自動の応募を許す文は確かめられていない。アカウントを止められる事がある。Noah はこの注意を委任状に出す。本人が同意しない間は、応募の文を作り、「あなたが送る応募」に出す。送るのは本人で、端末へは渡さない。
