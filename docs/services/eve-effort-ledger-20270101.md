# 理念の物差し — 本人の手間の通帳と、「できた」と言う段

2027-01-01 作成、2027-01-02 仕上げ: Claude。実装する人: Codex。**証拠の段は 0（設計した）。この文書の物は、まだコードに無い。** 今の状態は、2027-01-02 に main `fa2cf9b63` を読んで確かめた。数字は全部「候補」で、変えるのは本人。[穴の地図](eve-design-gaps-20270101.md)の 1 番、[作業票 471](../../codex/tasks/471-eve-effort-ledger.md)。

**作る物は 3 つである。** 1 つ目は、本人が使った時間と手数を、聞かずに、端末の中だけで測る通帳。2 つ目は、製品全体で見る 2 つの数（一度で済んだ割合、手間 1 分あたりの採用数）と、0 でなければならない 5 つの数。3 つ目は、「できた」を証拠の段の名前で言う決まり。

**もとの言葉。** 本人の「人間に1ミリも苦労させないで」（2027-01-01 04:13）、「足りないところを洗い出してそれぞれ設計書を全力で作ってほしい」「理念を大事にね」（2027-01-01 18:55）、「全部任せるから完璧な設計書にして」（2027-01-02 01:48）。

**減らす手間。** この文書は、6 種（伝える・待つ・確かめる・直す・探す・手続き）の全部を測る物差しである。ほかの 11 本の設計書は、この 6 種の名前と、この測り方を使う。この文書そのものが本人に足す手間は 0 でなければならない（通帳のために押す所・書く所を作らない）。

04 の書式の 1 枚は [eve-effort-ledger.md](eve-effort-ledger.md)。実装で中身が変わった時は、その PR で 1 枚も直す。出典の「C＋数字」は、2027-01-01 の引き継ぎ資料のチャット番号と発言番号。AER は[エージェントエンジニアリングのルール](agent-engineering-rules.md)、ARCH は[12-29 の設計書](eve-design-architecture-20261229.md)。

- 本人が言う一言: 「人間に1ミリも苦労させないで」（2027-01-01 04:13）
- Goal（Eveが作る）: 目的＝本人が使った時間と手数を、聞かずに測り、仕事のたびに減らす。「できた」を、証拠の段で言う / 入力＝画面の出来事（送った・待った・開いた・押した・直した）。文の中身は使わない / 期待成果＝仕事ごとの手間の合計、週の 2 つの数、0 でなければならない 5 つの数 / 予算上限＝0 円 / 要る権限＝なし（端末の中の記録だけ）
- Eveがつなぐもの: AER の手間の式（`lib/sky-recipe-planner.ts` の `unwantedOwnerMinutes` と `chosenOwnerMinutes`）、質問の決まり（`lib/eve-agent-ecosystem.ts` の `eveNextQuestion`）、[できているかの表](../products/eve.md)の 4 つの段。新しい Agent は作らない。
- AMCの工程: 1. 出来事を端末に書く（担当: 画面。合格条件: 文の中身を書かない）。2. 仕事が終わった時に合計する（担当: `effortSummary`。合格条件: 同じ出来事から同じ数）。3. 週の 2 つの数を出す（担当: `effortWeekly`。合格条件: 分母 0 の割合を出さない）。4. 見込みの分数を、実測の中央の値に替える（担当: 選ぶ式。合格条件: 5 件（候補）たまるまで「見込み」と表示）。
- Jevの合格条件: 通帳に入った文の中身（依頼・成果・ファイルの名前）の数 0。本人の操作なしに端末の外へ出た通帳の数 0。「自分でやりたい分」を手間に足した数 0。測っていない物を 0 と表示した数 0。段 6 より下の製品や機能を「できた」「完了」と表示・報告した数 0。合格 0 件の仕事を「費用 0」と表示した数 0。
- 出力先: スマホと PC の画面（仕事の結果の下の 1 行と、Eve の相談の画面の折りたたみ「履歴と設定」の中の週の 1 行）。新しいページは作らない。
- Wallet: 何も変えない。
- hardware profile 依存: 全部（画面があれば測れる）。
- 失敗時: 記録に失敗しても、仕事は今のまま進む。記録は投げない。測れなかった欄は「測っていない」と出す。
- 記録: 端末の中に、仕事の番号・種類・時刻・秒・回数。だれが＝この端末の本人。

## 0. 今の状態（main `fa2cf9b63`。2027-01-02 に確かめた）

**理念の言葉は、ある。**

| 言葉 | いつ |
| --- | --- |
| 「人間に1ミリも苦労させないで」 | 2027-01-01 04:13（C190.056） |
| 「自分から検索しなきゃいけないんだったら今と変わんないじゃん」「UI、UXが全て」 | 2027-01-01（C190.024） |
| 「すべての人に、一人ひとりのAgentを」 | 2026-11-29（[決定](../structure/07-decisions-from-minutes.md)） |
| main に入っただけでは終わりにせず、本番で本人が使えた時を終わりとする | 2026-12-28（同上） |
| 「携帯で計算できるものじゃないと意味ない」「完成品になるまで作業してから私にいって」 | 2027-01-01（C021.173、C021.211） |

**式も、ある。** 期待総額＝（実費＋本人の手間×本人の 1 分の値段＋初回準備の按分）÷合格率（AER）。やりたくない分数と、自分で選んだ分数を分ける欄もある。「どの Agent も、動くたびに、本人が使った分数を工程ごとに報告する」「画面を見た時間も本人の手間に数える」という決まりもある（AER）。

**無い物は 3 つ。**

1. **実測。** 今の分数は、部品のカードに書いた見込みで、実際の人から取った数ではない。報告する所は、どこにもつながっていない。`lib/sky-recipe-planner.ts` の `ownerMinutes` は、部品のカードから来る数で、画面の出来事を測るコードは無い。
2. **製品全体の 1 つの数。** 点や件数は多いが、「本人の手間が減ったか」を言う数が無い。
3. **理念から、決まりと数までを 1 枚にした文書。**

**その結果、35 時間の記録で起きた事。**

- 同じ事を、何度も頼む事になった（保存と GitHub への反映。C341.001）。
- まだ完成していない物が、途中で報告された。本人は「完成品になるまで作業してから私にいって」と言った（C021.211）。
- 本人に作業が戻った（C180.096 の趣旨: AI が人の代わりに仕事をする時代なのに、自分に作業をさせるのか）。
- 稼ぐ道は 12 本とも「相手に出す所」で止まり、入金は 0 だった。
- 年表で「コードあり」の 525 点のうち、使えると確かめた点は 11（[年表の説明](../timeline/README.md)）。

物差しが無いと、担当の AI は自分の作業の量を成果として報告する。本人の手間は、数えられないまま増える。だから、最初に物差しを作る。

## 1. 理念を 1 枚に（7 つの約束）

いちばん上の目的: AI が人の代わりに働く時代への移り変わりで、人が苦労し、傷つく事を減らす。

| 約束 | 決まり | 0 でなければならない数・測る数 | 設計書 |
| --- | --- | --- | --- |
| 1. 苦労させない | 本人の手間を測り、仕事のたびに減らす | 一度で済んだ割合、手間 1 分あたりの採用数 | この文書 |
| 2. 探させない | Eve が先に見つけ、準備し、1 回で差し出す | 「自分で探してください」と返した数 0 | [勝手に気づく](eve-quiet-notice-20270101.md) |
| 3. 二度言わせない | 一度言った事・決めた事・禁止は、Eve が最後まで運ぶ。消さない | 同じ事の聞き直し 0、消えた依頼 0、落とした禁止 0 | [保存した手順](eve-saved-steps-20270101.md)・[続きから頼める](work-continue-20270101.md)・[失っても戻せる](../products/recovery/design-20270101.md) |
| 4. うその「できた」を言わない | 段を分けて言う。確かめた物だけを合格にする | うその完了 0、誤った合格 0 | この文書の 3 章・[検算](jev-recompute-20270101.md) |
| 5. 携帯の中で動く | だれの手にもある端末で、通信なしで | 携帯の実機で合格した記録の数 | [端末内 Eve の一本化](eve-on-device-one-20270101.md) |
| 6. 0 を 1 にする | 小さくても、本当に入金がある所まで通す | 入金の証拠の数 | [最初の 1 円](noah-first-yen-20270101.md) |
| 7. 人を機械にしない | 楽しい決め事は本人に残す。静かで、少ない表示 | 「自分でやりたい分」を奪った数 0 | この文書の 2.2・[ゲーム制作](eve-game-heart-20270101.md) |

## 2. 手間の通帳

### 2.1 数える出来事（6 種類。全部、聞かずに測る）

| 種類（`kind`） | 数える出来事 | 測り方 |
| --- | --- | --- |
| 伝える（`tell`） | 本人が送った回数、打った文字数、話した秒、選んだファイルの数 | 打った時: 最初の 1 字から、送るまでの秒。話した時: 話していた秒（2.1.1）。押しただけの時（見本の札など）: 0 秒、1 回。1 回は 120 秒まで（席を外した時間を入れない） |
| 待つ（`wait`） | 仕事が動いている間、その画面を前に出していた秒 | 画面が見えていて（`document.hidden` が偽）、仕事が「動いている」の間だけ。画面を閉じて待った時間は手間に入れず、「かかった時間」として別に残す |
| 確かめる（`check`） | 結果を見てから、採用・保存・直しを押すまでの秒。送る前の確かめ、はい／いいえに答えた回数 | 結果か問いが出てから、次の操作まで。読み上げを聞いた秒も入れる。1 回は 300 秒まで |
| 直す（`fix`） | 出た物（実行の前の内容、または結果）を、本人が変えた回数と秒 | 受け取りの前でも後でも、同じに数える。除く・戻す・変える・条件を変える・直しを送る、のどれか。打った秒・話した秒は、`tell` ではなく `fix` に入れる（二重に数えない） |
| 探す（`search`） | 結果や続きにたどり着くまでに開いた画面の数。「進捗は？」と聞いた回数 | 仕事の知らせから、結果が見えるまでの画面の移動 |
| 手続き（`procedure`） | 接続コードの入力、確認番号の入力、端末用のモデルの受け取りを押した回数と秒 | その欄が出てから、終わるか閉じるまで。1 回は 300 秒まで。ログイン・ブラウザの許可の窓・本人確認・支払いの認証は、Noah の画面の外で起きるので「測っていない」（2.3.1） |

測れない事（例: 結果を写して、外で手で直した時間）は、「測っていない」と書く。0 とは書かない。

Eve の側の失敗も、別の欄で数える。本人のせいではない。

| 失敗（`fault`） | 数える時 | 見分け方（コードだけ。モデルを呼ばない） |
| --- | --- | --- |
| 聞き直し（`re-ask`） | Eve が、同じ仕事で同じ問いを 2 度出した。または、確かめ済みの事実にある事を聞いた | 押す所のある問い（1 回押しの流れの質問と、検算・保存した手順の 1 問）の文を、NFKC でそろえて比べる。ふつうの会話の中の問い、続けて任せるの質問、困りごとの入口の問いは「測っていない」 |
| 送り直し（`re-send`） | 本人が、同じ内容の依頼をもう一度送った（前の依頼が消えた・止まった・届かなかった）。話したのに、受け取られなかった | 前の回が返事なしで終わり、同じ文（そろえた後）が送られた時。ボイスモードの「発言は送信していません」の時 |
| うその完了（`false-done`） | 「できた」と出した後に、検収が不合格になった。または、本人が不採用にした | [検算](jev-recompute-20270101.md)か Jev の判定が、表示の後に不合格に変わった時。［違う所がある］を押した時 |
| 探させた（`sent-away`） | Eve が「自分で調べてください」「自分で開いてください」と返した（本人にしかできない手続きは除く） | Eve の返事の中の決まった言い方（「ご自身で」「ご自分で」「自分で」の後に「調べ」「検索」「探し」「開い」）。文は画面の中で見るだけで、通帳には回数だけを書く |

#### 2.1.1 声で頼んだ時の測り方

- **秒は、本人が話していた秒である。** マイクを入れて待っていた時間、Eve が話している時間、文字にする時間は入れない。1 回の発言ごとに、`tell` を 1 つ書く（上限 120 秒）。
- **`via` は `'voice'`。`amount.spoken` に、確定した文の字の数を入れる。** `amount.chars` は打った字だけの欄なので、声の時は入れない（打つ手間と、話す手間を混ぜない）。
- ブラウザの聞き取りの時: 最初の途中の文字（**空でない** `onPartial` の最初の 1 回。今のコードは、確定した時と止めた時に、空の字でも呼ぶ）から、確定した文（`onText`）まで。途中の文字が 1 度も来ない時は、秒を「測っていない」（`null`）にし、字の数だけを書く。
- 端末の中の Whisper の時: 音の大きさ（`level`）が 0 より大きくなった最初から、最後まで。終わりを見分けるための無音（0.85 秒）は入れない。
- この秒は、`createEveLiveVoice`（`lib/eve-live-voice.ts`）が知っている。あっても無くてもよい引数 `onSpoken?(seconds: number | null)` を足し、`onText` のすぐ前に 1 回呼ぶ。渡さない時は、今のまま動く。入力欄のマイク（`toggleVoice`）は、もう受けている `level` から、同じ決まりで数える。
- 音・文は、どこにも書かない。書くのは、秒と字の数だけである。

### 2.2 「自分でやりたい分」は、手間に入れない

本人が自分で決めたい事（絵を選ぶ、色を決める、最後のひとことを書く）に使った時間は、手間ではない。AER の `keepForSelf` の工程と、[ゲーム制作](eve-game-heart-20270101.md)の「楽しい決め事」は、`chosen` として別に数える。手間 0 を目標にして、本人がやりたい事まで取らない。

### 2.3 データの形（端末の中だけ）

置き場所は、ブラウザの IndexedDB の新しい DB `eve-effort-v1`（版 1）。**文の中身、ファイルの名前、相手の名前は書かない。** Cookie・`localStorage`・サーバーには書かない。

| store | 鍵 | 索引 | 中身 |
| --- | --- | --- | --- |
| `events` | `id` | `job`（`owner`・`jobId`・`at`） | 出来事 1 つに 1 行（`EffortEvent`） |
| `summaries` | `owner`・`jobId` | `started`（`owner`・`startedAt`） | 仕事 1 件に 1 行（`EffortSummary`） |
| `weeks` | `owner`・`week` | 無し | 週の合計（`EffortWeek`）。90 日より古い分は、ここにだけ残る |

```ts
type EffortKind = 'tell' | 'wait' | 'check' | 'fix' | 'search' | 'procedure' | 'chosen'
type EffortFault = 're-ask' | 're-send' | 'false-done' | 'sent-away'

type EffortEvent = {
  id: string             // 乱数
  owner: string          // 本人の印（ownerScopeFor の owner-v1:…）。ブラウザだけの利用者は 'browser'
  jobId: string          // 仕事の番号（2.3.1）
  at: number             // 時刻（ms）
  kind: EffortKind
  seconds: number | null // 上限で切った後の秒。測れなかった時は null（0 と書かない）
  count: number          // 回数（量は amount に書く）
  via?: 'type' | 'voice' | 'press'   // 伝える・直すの時だけ。打った・話した・押しただけ
  amount?: { chars?: number; spoken?: number; files?: number; screens?: number }   // 打った字・話して確定した字・渡したファイル・開いた画面の数
  step?: string          // 工程の番号。無ければ仕事全体
  fault?: EffortFault    // Eve の側の失敗の時だけ。kind は、送り直しが 'tell'、ほかは 'check'。seconds と count は 0（手間の合計を変えない）
}

// 出来事からは分からない事。書く役が、仕事ごとに 1 つ持ち、変わるたびに直して effortSummary に渡す
type EffortMeta = {
  owner: string
  jobId: string
  workKind: string
  entry: EffortSummary['entry']
  rated: boolean
  asked: number            // Eve が問いを出した回数
  startedAt: number        // 最初の「伝える」の時刻（打ち始め・話し始め・押した時）
  shownAt: number | null   // 結果が初めて見えた時刻。まだなら null
  endedAt: number | null   // 採用・不採用・放置が決まった時刻。まだなら null
  decision: 'adopted' | 'rejected' | 'abandoned' | null   // 最後に決まった事
  stage: string
}

type EffortSummary = {
  owner: string
  jobId: string
  workKind: string       // 仕事の種類（2.3.1 の表の語）
  entry: 'saved' | 'direct' | 'one-question' | 'samples' | 'design'   // 5 章の入口
  rated: boolean         // 採用の押す所がある仕事か。偽の仕事は、割合の分母に入れない
  startedAt: number      // 最初の「伝える」の時刻
  shownAt: number | null // 結果が初めて見えた時刻。まだなら null。放置を見分けるのに使う
  endedAt: number | null // 採用・不採用・放置が決まった時刻。まだなら null
  unwantedSeconds: number                 // chosen を除いた合計（null は足さない）
  chosenSeconds: number
  byKind: Record<EffortKind, { seconds: number; count: number }>
  unmeasured: EffortKind[]                // 秒が null の出来事があった種類。画面で「測っていない所があります」と出す
  faults: Record<EffortFault, number>
  asked: number          // Eve が聞いた回数
  elapsedSeconds: number | null // 頼んでから（startedAt）、結果が見えるまで（shownAt）。まだなら null
  outcome: 'adopted' | 'adopted-after-fix' | 'rejected' | 'abandoned' | 'open'
  firstTry: boolean      // 一度で済んだか。決まりは、下の effortSummary の 1 つだけ
  stage: string          // 3 章の段の数字（'0'〜'8'）。仕事 1 件では、本番の画面で採用した時が '6'
}

type EffortWeek = {
  owner: string
  week: string                     // その週の月曜の日付（端末の日付。YYYY-MM-DD）
  finished: number                 // rated で、終わった仕事の数（分母）
  firstTry: number                 // 一度で済んだ仕事の数（分子）
  adopted: number                  // 採用した成果の数（直して採用を含む）
  unwantedSeconds: number
  faults: Record<EffortFault, number>
  firstTryRate: number | null      // finished が 0 の時は null
  adoptedPerMinute: number | null  // unwantedSeconds が 0 の時は null
}
```

**`effortSummary(events, meta)` の決まり。**

- `meta` と同じ `owner`・`jobId` の出来事だけを使う。同じ `id` の出来事は 1 回だけ数える。
- `byKind` は、種類ごとの `seconds`（`null` は足さない）と `count` の合計。`faults` は、`fault` がある出来事の数。
- `outcome`: `decision` が `adopted` で `fix` の回数が 0 なら `adopted`、1 以上なら `adopted-after-fix`。`rejected`・`abandoned` はそのまま。`null` なら `open`。
- `firstTry`: `outcome` が `adopted` で、`asked` が 0、`fix` の回数が 0、`faults` の 4 つが全部 0 の時だけ真。
- ほかの欄は、`meta` の値を写す。

**`effortWeekly(summaries, now)`** は、`now` が入る週（月曜から）に `startedAt` がある行を足す。`finished` は、`rated` が真で、`outcome` が `open` でない行の数。`unwantedSeconds` と `faults` は、`rated` が偽の行も、`open` の行も足す。

**`measuredMinutes(summaries, workKind)`** は、採用した行（直して採用を含む）で、`unmeasured` が空の物だけを使う。5 件より少なければ `null`。

- `amount` は、分を測れない時に、量を残すための欄である。数だけを書き、中身は書かない。
- 残す期間は 90 日（候補）。それより古い `events` と `summaries` は、週の合計を `weeks` に書いた後に消す。消すのは、画面を開いた時に 1 日 1 回。
- `abandoned`（放置）は、結果が見えてから（`shownAt`）7 日（候補）何も押されなかった仕事。`sweep` が、画面を開いた時に付ける。`rated` が偽の仕事には付けない。
- 数は、全部 1 か所に置く: `EFFORT_LIMITS = { tellMax: 120, checkMax: 300, procedureMax: 300, keepDays: 90, abandonDays: 7, measuredMin: 5 }`（`lib/eve-effort.ts`）。

#### 2.3.1 仕事 1 件の決め方と、出来事を書く所（今の部品）

今の Eve の相談の画面は、2027-01-01 の夜に変わった（PR #625 端末の中の実行、#628 の 11 本の Agent、#638 の漫画と動画、#642・#643 のボイスモード）。下は、`fa2cf9b63` の部品の名前である。

**仕事の番号は、依頼ごとに 1 つ。最後まで変えない。** 今ある番号は、途中で替わる物（`EveBrowserWork` の `preview.id` は、1 つ除くたびに `newId` で替わる）と、動き出すまで無い物（`trialText` の `onJob`、会話の `EveLocalMessage.id`）がある。だから、下の表で「乱数」と書いた仕事は、通帳のための乱数（`crypto.randomUUID()`）を、書いてある時に作る。今ある番号へは、結ばない。

| 仕事の種類（`workKind`） | 部品 | 仕事の番号（`jobId`） | 始まり（伝える） | 動いている（待つ） | 確かめる | 採用・直し | `rated` |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `talk`（ふつうの相談） | `components/noah-engineering-eve.tsx` | `submitDraft` で作る乱数 | `submitDraft`。中で `send`（クラウド）・`sendInside`（端末の中）・`PcDialog` から `sendToPc`（PC）に分かれる | `busy` の間 | クラウドの確かめ（`confirmation` が真になってから `confirmSend`・`editAgain` まで）、PC の確かめ（`PcDialog` が開いてから `submit` まで） | 採用の押す所が無い | 偽 |
| `agent-trial`（Agent の試運転） | `components/eve-studio.tsx` の `EveTrial` | `run` の始めに作る乱数。比べる時（2 つのモデル）も 1 つ。直しを頼んだ後の `run` は、同じ番号のまま | ［接続して…］の `run` | `pending` の間 | 結果の文が出てから | 採用＝［結果を確認して採用］。直し＝［Eveに修正を依頼…］ | 真 |
| `agent-build`（1 回押しで作る） | `components/noah-engineering-eve.tsx` の `runTap`・`tapTurn` | `tapWork` の会話の番号 | 札で来た時は押しただけ。質問に答えた時は `tell` | `tap.state` が `running` の間 | `tap.state` が `ask`・`confirm` の間（問いは `asked` に 1） | 採用＝`markPassed` が通った時。作り直し（`remakes`）は Eve がするので、本人の `fix` に入れない | 真 |
| `local-file`（端末の中で仕上げる） | `components/eve-browser-work.tsx` の `EveBrowserWork` | `prepare` を押した時に作る乱数。`clear`（［編集に戻る］［依頼に戻る］）を押すまで同じ | ファイルと資料の入力から、［担当と作業を確認する］の `prepare` まで | `busy` の間（`prepare`・`execute`） | 「実行する内容」が出てから［この端末で実行する］まで。`Results` が出てから次の操作まで | 採用＝`Results` の［保存する］の最初の 1 回。直し＝`revise`（除く・戻す・［変更を反映する］） | 真 |
| `extract`（文章から抜き出す） | `components/eve-in-browser.tsx` の `EveExtractionPanel` | 開いた時に作る乱数 | 原文の最初の 1 字から `run` まで | `busy` の間 | 結果の表が出てから | 採用＝［CSVを書き出す］。直し＝欄を変えて、もう一度 `run` | 真 |
| `voice-talk`（声の相談） | `components/eve-voice-conversation.tsx` の `EveVoiceConversation` | `receive` で作る乱数（1 回の発言に 1 つ） | `receive`（話した時と、下の欄に打った時） | `busy` か `inFlight` の間 | 読み上げ（`onSpeaking` が真の間）。PC の確かめ（`pcReview` が出てから `confirmPc`・［編集に戻る］まで）。クラウドの確かめ（`confirmation`） | 採用の押す所が無い | 偽 |
| `voice-agent`（声で Agent に任せる） | `components/eve-voice-jobs.tsx` の `VoiceWorkReview`・`useVoiceJobs` | `VoiceJob.id` | 「エージェントに、…」の発言。2 件に分けた時は、1 件目にだけ書く（二重に数えない） | `voiceJobActive` の間 | `VoiceWorkReview` が出てから［…件開始］まで。［結果を見る］を開いてから | 採用の押す所が無い | 偽 |
| `game`（ゲーム） | `components/eve-game.tsx` の `EveGameStudio` | 制作の画面を開いた時の乱数 | 案の最初の 1 字から `build` まで | `working` の間 | 試しに遊ぶ時間は `chosen`（2.2） | 採用＝設定 `EVE_GAME_HEART` が閉の時は `download` を、開の時は『見せたい』を押した事を `adopted` とする。［この工程から再開］は Eve の側の失敗の後なので、`procedure` に 1 回 | 真 |
| `story`（漫画・動画） | `components/eve-story-editor.tsx` の `EveStoryEditor` | 開いた時の乱数 | 無し（編集そのものが `chosen`） | `busy` の間 | 無し | 採用＝`output` | 真 |
| `noah-ask`・`tool:<道具の名前>`（Noah の依頼） | `components/noah-task-detail.tsx`・`components/noah-result-content.tsx` | 依頼の `id` | 依頼を出す欄の送信 | 詳細の画面が前にあり、`finishedAt` が空の間 | `NoahResultContent` が出てから | 採用＝［保存］・［写す］・［共有］の最初の 1 回 | 真 |
| `saved-steps`・`recompute` | [保存した手順](eve-saved-steps-20270101.md)・[検算](jev-recompute-20270101.md)が作る画面（`components/eve-table-work.tsx`） | 表を置いた時か、送信を押した時に作る乱数。条件を変えて計算し直しても同じ（`TableResult.id` は替わるので使わない） | 表を置く（選んだファイルの数）、依頼の文 | 無し（すぐ出る） | 結果が出てから | 採用＝［これでよい。次も同じやり方で］・［これでよい］・［今回だけ］・［このまま受け取る］。直し＝［今回は条件を変える］と［違う所がある］の後の計算し直し、［3 行目を直す］。不採用＝［違う所がある］（その後に採用すれば、採用に替わる） | 真 |
| `unsettled`（結果が分からない操作に答える） | [続きから頼める](work-continue-20270101.md)の一覧 | その操作の記録の番号 | 無し | 無し | 答えを押した 1 回（`check`） | 無し | 偽 |
| `notice`（気づきの差し出し） | [勝手に気づく](eve-quiet-notice-20270101.md)の画面 | 候補の番号 | 無し | 無し | ［下書きを見る］［ページを開く］を押した 1 回ずつ（`check`）。候補が見えるまでに開いた画面の数は `search` | 無し | 偽 |
| `memory-keep`（預ける）・`memory-restore`（戻す） | [みんなのメモリ（仮称）](noah-shared-memory-20270101.md)の画面 | 画面を開いた時に作る乱数 | 無し | 無し | 預ける時間は `procedure`、戻す時間は `search` | 無し | 偽 |
| `procedure`（どの仕事にも入らない手続き） | 下の「手続き」の窓 | `procedure:<端末の日付>` | 無し | 無し | 窓が出てから閉じるまで（`procedure`） | 無し | 偽 |

終わりの 4 行は、それぞれの設計書の画面が main に入った時に、そちらの PR でつなぐ。中身・相手・題は書かない。

**手続き**は、どの種類でも、次の所で書く。進んでいる仕事があれば、その番号に、無ければ `procedure:<端末の日付>` に付ける。

| 手続き | 書く所（部品） | 始まりと終わり | 作る順 |
| --- | --- | --- | ---: |
| 端末用のモデルの受け取り | `components/eve-in-browser.tsx` の `EveInBrowserSwitch`（`inside.toggle()` と `inside.retry` を押した時） | 押した 1 回だけ（0 秒）。受け取りを待つ秒は、画面が前にある間だけ `wait` | 2 |
| PC の接続コード | `components/eve-pc.tsx` の `PcDialog` | 接続コードの欄が出てから、つながるか、窓を閉じるまで | 2 |
| Telegram の確認番号 | `components/eve-telegram-link.tsx` の `EveTelegramLink` | 6 桁の欄が出てから、確認が済むか、欄が消えるまで | 2 |
| 音声の部品の受け取り | `components/eve-voice-conversation.tsx` の［約1.1 GBを取得して開始］ | 押した 1 回だけ（0 秒）。待つ秒は `wait` | 3 |
| ゲームのビルドの接続コード | `components/eve-game-builder.tsx` の「PCの接続コード」の欄 | 欄が出てから、つながるか、欄が消えるまで | 3 |

**探す**は、`search` を次の 2 つで書く。どちらも、作る順の 3 である。

- **開いた画面の数。** `EveEffortProvider`（`components/eve-effort.tsx`）が、`usePathname` の変わった回数を数える。`/noah/activity` を開いた時に 1 から数え直す。`components/noah-task-detail.tsx` の `NoahTaskDetail` が、終わった依頼の `NoahResultContent` を初めて出した時に、`search(id, { screens: screens() })` を 1 回呼ぶ。知らせや通知から詳細を直に開いた時は 1。同じ依頼を開き直した時は書かない。
- **「進捗は？」。** `components/eve-voice-conversation.tsx` で、`voiceCommand` が `status` を返した時。1 回と、話した秒。

**測っていない物**（0 と書かない）:

- 11 本の Agent（`components/eve-eleven.tsx`）。中は別の枠（iframe）で、外から操作を読めない。開いていた秒も、手間と言えないので書かない。
- Telegram の相談。本人の端末の画面の外である。
- ログインの画面、ブラウザが出す許可の窓（マイク・ファイル・知らせ）、本人確認、支払いの認証。Noah の画面の外で開くので、始まりと終わりが見えない。
- 続けて任せるの質問と、困りごとの入口（`components/noah-pain-entrance.tsx`）の問い。どの仕事の問いかを、今のコードでは結べない。
- 通信が切れた画面（`EveOffline`）での仕事。Noah の外枠の外で動き、通帳の設定を読めない。
- 自分の発言の中身が、聞き返しの答えか、新しい頼みか（ふつうの会話の中）。

#### 2.3.2 ファイルと関数

| ファイル | 新しく作る／変える | 関数（引数 → 返す物） |
| --- | --- | --- |
| `lib/eve-effort.ts` | 新しく作る（純粋。時計も保存も持たない） | `effortSummary(events, meta)` → `EffortSummary`。`effortWeekly(summaries, now)` → `EffortWeek`。`measuredMinutes(summaries, workKind)` → `{ minutes, jobs }` か `null`。`effortCut(kind, seconds)` → 上限で切った秒。`effortNote(summary, previous)` → 2.6 の 1 行の材料か `null` |
| `lib/eve-effort-store.ts` | 新しく作る（端末の中） | `eveEffortStore(factory)` → `{ add(event), summary(row), recent(owner, days), week(owner, week), sweep(owner, now), exportAll(owner), clear(owner) }`。手本は `eveLocalStore`（`lib/eve-chat-local.ts`）。どの書き込みも、失敗したら黙って終わる（投げない） |
| `components/eve-effort.tsx` | 新しく作る | `EveEffortProvider`（手本は `components/eve-one-tap.tsx`）。`useEveEffort()` → 書く役（下の型 `EffortWriter`）。設定が閉の時は、何もしない役を返す。`EveEffortNote`（結果の下の 1 行）と `EveEffortWeek`（週の 1 行） |
| `lib/eve-effort-server.ts` | 新しく作る | `eveEffortConfigFor(request)` → `{ open }`。手本は `eveOneTapConfigFor`（`lib/eve-one-tap-server.ts`） |
| `app/noah/layout.tsx` | 変える | `EveOneTapRoot` の中で `eveEffortConfigFor` も読み、`EveEffortProvider` を内側に置く |
| 2.3.1 の表（仕事・手続き・探す）の部品 | 変える | 表の操作の所で、書く役を 1 行ずつ呼ぶ。今の動き・文・並びは変えない |
| `lib/eve-live-voice.ts` | 変える | `EveLiveVoiceOptions` に `onSpoken?` |
| `tests/fixtures/noah/screen.mjs` | 変える | 新しい `@/lib/…` を一覧に足すだけ。足さないと、今ある画面の試験が落ちる。今ある試験は変えない |

```ts
type Via = 'type' | 'voice' | 'press'
type EffortWriter = {
  open: boolean                                                        // 設定が開いているか
  begin(jobId: string, start: { workKind: string; entry: EffortSummary['entry']; rated: boolean }): void   // 同じ番号で 2 回呼んでも 1 つ
  typing(): void                                                       // 欄が空から 1 字になった時
  sent(jobId: string, x: { via: Via; chars?: number; spoken?: number; seconds?: number | null; files?: number }): void   // tell。打った時の秒は typing から計る。無ければ 0 秒
  fixed(jobId: string, x?: { via?: Via; chars?: number; spoken?: number; seconds?: number | null }): void   // fix。押しただけなら 0 秒・1 回
  busy(jobId: string, on: boolean): void                               // wait の計り
  shown(jobId: string): void                                           // 内容か結果か問いが見えた。check の計りを始める
  answered(jobId: string): void                                        // 問い・確かめに答えた。check を 1 つ書く
  result(jobId: string): void                                          // 結果が見えた。shownAt を書き、check の計りを始める
  asked(jobId: string, question?: string): void                        // Eve が問いを出した。asked に 1。文は、画面の中で前の問いと比べるだけ。同じなら re-ask
  adopted(jobId: string): void                                         // 採用。check を閉じる
  rejected(jobId: string): void                                        // 不採用。check を閉じ、false-done を書く
  search(jobId: string, x: { screens?: number; seconds?: number | null }): void
  procedure(name: string, on: boolean, jobId?: string): void           // 番号が無ければ procedure:<端末の日付>。name は窓の名前で、通帳には書かない
  fault(jobId: string, name: EffortFault): void
  chosen(jobId: string, on: boolean): void
  entry(jobId: string, entry: EffortSummary['entry']): void            // 始め方が後で分かった時に直す
  screens(): number                                                    // 数えた画面の数（1 以上）を返し、数え直す
}
```

書く順番と、境目の動き:

1. 本人が打ち始めた時に `typing()`。欄が空から 1 字になった時だけ、始まりの時刻を覚える。欄を空にしたら忘れる。見本の札や声で入った文では呼ばない。
2. 送った時に `begin` と `sent`。同じ仕事で、出た物を変えた時は、`sent` ではなく `fixed` を呼ぶ。ふつうの相談では、次の発言は新しい仕事である（直しと見分けられないため。だから `rated` を偽にする）。
3. 画面が隠れた時（`visibilitychange`）は、`wait`・`check` の計りを止め、その時までの分を、同じ行に書き直す。戻ったら続ける。`pagehide` の時も、計りかけを書いて終わる。ただし、ブラウザは、閉じる途中の保存を待たない事がある。その時は、最後に書けた所までの秒が残る（本人の手間が、少なく出る側のずれ）。だから、隠れた時に先に書いておく。
4. `summaries` の行は、その仕事の最初の出来事を書いた時に `outcome: 'open'` で書く（送る事が無い手続きや差し出しも、行がある）。その後は、結果が見えた時・直した時・採用・不採用・画面が隠れた時・`pagehide` の時に、`effortSummary` を計算し直して、同じ行を書き直す。**採用の押す所が無い仕事も、受け取ってから押していない仕事も、行がある。** だから、相談の秒が週の合計に入り（E19）、放置を見分けられる（E10）。画面を開いた時の `sweep` が、`rated` が真で `open` のまま `shownAt` から 7 日たった行を `abandoned` に直す。
5. 保存が開けない時（プライベートの窓など）は、その画面では何も書かず、何も出さない。仕事は今のまま進む。
6. 同じ仕事を 2 つのタブで開いた時は、前に出ている方だけが書く（隠れた画面は計らない）。同じ採用を 2 回押しても、`adopted` は 1 回。
7. 本人が替わった時（`ownerScope` が変わった時）は、前の人の行を読まない。

### 2.4 製品全体の 2 つの数と、0 の 5 つ

| 数 | 決め方 |
| --- | --- |
| **一度で済んだ割合** | 分子＝`firstTry` が真の仕事。決まりは 2.3 の `effortSummary` の 1 つだけである（直さずに採用され、Eve が出した問いが 0、直しが 0、Eve の側の失敗 4 種が全部 0）。分母＝終わった仕事（不採用と放置を含む）のうち、`rated` が真の物。分母が 0 の週は出さない（「まだ無い」） |
| **手間 1 分あたりの採用数** | 分子＝採用した成果の数（直して採用を含む）。分母＝やりたくない手間の分（`unwantedSeconds` の合計 ÷ 60。`rated` が偽の相談の分も入れる） |

この 2 つは、引き継ぎ資料で「最重要の指標」として出ていた 2 つと同じ物である（「人間が一度依頼しただけで完了できた仕事の割合」C011.175、「本人の作業1時間当たり、手直しなしで採用できた成果物が何件あるか」C011.129）。**採用の押す所が無い仕事を分母に入れない。** 入れると、読んで終わった相談が全部「放置」になり、割合がうそになる。手間の方には入れる。相談に使った時間も、本人の時間だからである。

**0 でなければならない 5 つ**（週ごとに出す）: うその完了／本人の許しの無い外部の操作／同じ事の聞き直し／「自分で探して」と返した数／消えた依頼（送り直し）。

「本人の許しの無い外部の操作」は、通帳からは数えない。手の記録（`noah_hand_calls`）と、送信箱の記録（`lib/noah-outbox.ts`）から数える。数え方: 手の記録で `state` が `skipped` でない行のうち、`mandate_id` が空の行か、その委任状が `created_at` の時に止まっていた行の数。送信箱で、`approve` の記録が無いのに送った行の数。担当の AI が、週の点検で数える（端末には出さない）。ほかの 4 つは、通帳の `fault` から数える。

### 2.5 今ある式につなぐ

- 選ぶ式（期待総額）に入れる「本人の手間」を、見込みから実測に替える。同じ仕事の種類で 5 件（候補。`EFFORT_LIMITS.measuredMin`）たまったら、`measuredMinutes` の中央の値を使う。たまるまでは見込みを使い、画面に「見込み」と出す。
- つなぐ所は 1 つ: `evePainPlan`（`lib/eve-pain-intake.ts`）の `EvePainScope` に、あっても無くてもよい `measured?: Record<string, number>`（カードの鍵 → 分）を足す。あるカードだけ、`noahPartCapability` が返す `ownerMinutes` を、その値に替える。渡さない時は、今と同じ答えになる。
- 鍵の合わせ方: 通帳の `workKind` が `tool:<道具の名前>` の仕事を、同じ名前の道具（`tool`）のカードに当てる。同じ名前の道具を持つカードが 2 枚以上ある時は、当てない（今の 242 枚では、13 の名前が重なっている）。
- 渡すのは、画面の側（`components/noah-pain-entrance.tsx`）だけ。通帳は端末の中にしか無いので、サーバーで選ぶ所（応募の候補など）は、見込みのままである。
- 表示: 答えの行（`plan.verdictLine`）の文は変えず、そのすぐ後に「（見込み）」か「（あなたの 5 件の実測）」を、別の要素で付ける。
- 本人の 1 分の値段は、今の決まりのまま（本人が決める。決めるまで、円と分を並べて見せる）。
- [学習の報告と、次の比較](eve-training-ledger-20270101.md)の「本人の秒」は、この通帳の数え方を使う。

### 2.6 本人に見える所（静かに。見本）

ふだんは出さない。手間が前より減った時と、Eve の側に失敗があった時だけ、仕事の結果の下に小さい 1 行を出す。「減った」は、同じ `workKind` の、前に採用した仕事より、10 秒以上かつ 2 割以上（候補。`effortNote` の中の定数 `EFFORT_NOTE`）短い時である。

手間が減った時:

> この仕事で、あなたが使った時間は約 40 秒でした（前の同じ仕事は約 60 秒）。［くわしく］

押した時だけ、開く（今ある `<details>` の形。新しい窓は作らない）。

> 伝える 25 秒（1 回）　確かめる 15 秒
> 聞き返し 0 回　直し 0 回
> 次に同じ資料が来たら、頼まなくても出せます。

Eve の側の失敗があった時は、隠さずに 1 行で言い、次にどうするかを言う。

> 同じ事を 2 回聞きました。次からは聞きません（締切は金曜の 17 時と覚えました）。

測れなかった種類がある時は、開いた中に 1 行を足す。

> 測っていない所があります（伝える）。0 秒という意味ではありません。

| 出す物 | 置き場所 |
| --- | --- |
| 結果の下の 1 行（`EveEffortNote`） | `EveBrowserWork` の `Results` の下、`EveTrial` の採用した結果の下、`EveExtractionPanel` の結果の下、`EveGameStudio` の書き出しの下、`NoahTaskDetail` の `NoahResultContent` の下。声の画面・相談の返事の下・編集の画面（漫画と動画）には出さない（話と、楽しむ時間のじゃまをしない） |
| 週の 1 行（`EveEffortWeek`） | Eve の相談の画面の折りたたみ「履歴と設定」（`components/noah-engineering-eve.tsx` の `utilities`）の中、`{toolbar}{agentLinks}` のすぐ後。本人が開いた時だけ見える。同じ所に［書き出す］と［消す］を置く |

押す所は 44px 以上。字は `DESIGN.md` の `note`（13px）、色は `muted`、余白は段の数だけを使う。

> 今週: 頼んだ 12 件。一度で済んだ 9 件。あなたが使った時間は 6 分。

分母が 0 の週は、こう出す。

> 今週: まだ、終わった仕事がありません。

数で人を急かさない。赤い色・順位・連続日数は出さない。

### 2.7 作る側の決まり（Codex と Claude への物差し）

1. 画面や流れを変える PR は、本文に「本人の手間の前と後」を書く。本番の 390 px で、頼んでから受け取るまでの、押す回数・入力の数・待つ秒を数える。
2. 手間が増える変更は、理由と、増えた分をどこで返すかを書く。
3. 確認を足す時は、その確認が無いと何が起きるかを 1 行で書く。書けない確認は足さない。
4. 報告の「できた」「使える」は、3 章の段の名前で言う。`AGENTS.md` §5 に 1 文を足した（2027-01-02）: 「「できた」「使える」は、証拠の段の名前で書く（例:「コードが main にある」）」。
5. 本人にしかできない事を頼む時は、4 章の「本人の 1 回」の形にする。

<a id="ladder"></a>
## 3. 「できた」と言う段（証拠の段）

今ある 4 つの段（[できているかの表](../products/eve.md)）は変えない。その前と後ろに足す。

| 段 | 言い方 | 証拠 |
| ---: | --- | --- |
| 0 | 設計した | 文書 |
| 1 | 手元で動いた（代用品） | 作った入力、代わりの部品、試験用の応答での試験 |
| 2 | 手元で動いた（本物の道具） | 本物の重み、本物のビルドの道具、実際の推論。Mac やシミュレータの上 |
| 3 | コードが main にある | 今の表と同じ |
| 4 | 設定が開いている | 今の表と同じ |
| 5 | 本番で最後まで通した | 今の表と同じ。**ここまで済んだ物だけを「使える」と言う** |
| 6 | 本人が見た | 今の表と同じ。**ここまで済んだ物だけを「できた」「完了」と言う** |
| 7 | 本人以外が使えた | 本人でない人の成果が 1 件以上。人数を付けて言う |
| 8 | 入金があった | 注文・払い出し・銀行の証拠（[最初の 1 円](noah-first-yen-20270101.md)の台帳）。金額を付けて言う |

段とは別に付ける印:

- **携帯の実機**（機種と OS の版を書く）。シミュレータ、PC のブラウザ、QEMU、単体の APK、PWA の合格を、実機の合格と呼ばない（`AGENTS.md` §7）。
- **実際の推論**か、**試験用の応答**か。
- **わざと入れた不具合**か、**自然に起きた不具合**か。

言葉の決まり:

1. 「できた」「完了」は段 6 から。「使える」は段 5 から。それより下は、段の名前で言う。
2. 数には、分母と条件を付ける。例:「100 問中 16（試験環境。実機ではない）」。
3. 合格が 0 件の時は「未達」と書く。「費用 0」と書かない（ARCH 11.1）。
4. 測っていない物を 0 と書かない。「測っていない」と書く。
5. 設計の合格と、運転の合格を別に数える（ARCH 11.1）。
6. 製品や機能の「完了」（この章の証拠の段）と、仕事 1 件の状態の「完了」（[続きから頼める](work-continue-20270101.md)の 1 章）は、別の物である。段 6 の決まりは、製品や機能を言う時に使う。

### 3.1 6 つの問い（製品ごとに 1 表）

引き継ぎ資料の 6 つの問いを、製品ごとの表にする。置き場所は[できているかの表](../products/eve.md)の下。最初の記入（数は、引き継ぎ資料の 2027-01-01 16:09 の時点。「コードが main にある」かは、2027-01-02 に `fa2cf9b63` で確かめた）:

| 問い | Eve の今 | 段 |
| --- | --- | --- |
| 作れるか | 引き継ぎの資料の時点では、Eve 16 対 比べた 9B 47（内訳はこの回の物。ファイルの操作 5 対 6、模擬のサービスの操作 5 対 7、資料 2 対 18、単体 0 対 7。生成が上限で切れたのは 128 回のうち 83 回）。17 対 47 は、その後の PR #625 の回で、内訳は無い。携帯の実機の合格は 0 | 2（本物の重み。Mac のブラウザ） |
| 検査できるか | Jev の合格は 60 問中 0（保留 58、不合格 2）。元の資料から計算し直す検収は、月額の比較など一部だけ | 検算は 0（設計） |
| 続けられるか | 指定した 1 件だけの取消は 8 問中 3。保存した手順は見本だけ | 1（代用品） |
| 届けられるか | 最初の画面は Eve。送る前に試せる固定の見本（`/eve/try` の仕事メモと小さなゲーム）は、コードが main にある（PR #629・#640）。見本は、送信も実行もしない。300 人の数え方に、Eve の成果が入っていない | 見本は 3。ほかは部分ごとに違う |
| お金になるか | 受注 0、入金 0 | 8 に届いた物は 0 |
| 失っても戻せるか | 暗号にした保存はある。別の端末で戻した記録は 0 | 2 |

この表は、変わった日に直す。[できているかの表](../products/eve.md)は 2026-12-25 のままなので、端末の中の Eve・11 本の Agent・ボイスモード・Telegram・Support Studio・ゲーム・漫画と動画・PC の接続の行を足す（作業票 471 の 5）。本番の設定を見ていない欄は「見ていない」と書く。

## 4. 聞く決まりと、「本人の 1 回」

今ある決まり: 質問は「答えで選ぶ道が変わる時だけ」。どの答えでも同じなら聞かず、置いた仮定を言う（AER、ARCH 8.3）。ここに足す。

1. **聞く前に、既定の案を決める。** 返事が無い時は、その案で進める。
2. **聞くのは、まとめて 1 回。** 後から思い付いた問いを、ばらばらに出さない。
3. **返事を待つ間も、返事が要らない部分を進める。**
4. **同じ問いを 2 度聞かない。** 聞く前に、その仕事と本人の「確かめ済みの事実」を引く。
5. **押すだけで答えられる形で聞く。** 文を書かせない。
6. **戻せない事・お金・外へ出す事は、必ず聞く。** これは上の決まりで減らさない。

**本人の 1 回**: 本人にしかできない事（ログイン、本人確認、支払いの認証、ストアへの公開、人へ送る最後の押し）は、次の形にまとめる。

> **あなたにしかできない事が 2 つあります（約 1 分）**
>
> 1. 売り場の本人確認を終える（売り場の決まりで、本人の操作が要ります）　［開く］
> 2. 応募 3 件の「送る」を押す（いちばん早い締切: あさって）　［3 件を見て送る］
>
> 終わったら、続きは Eve が進めます。

- 何件かを 1 つの画面にまとめる。期限がある物を先頭にする。
- なぜ本人にしかできないかを、1 行で言う。
- 終わった後の続きは、聞かずに Eve が進める。

**「自分で探してください」を返さない。** できない時は「できない」と言い、できる所まで進め、残りを 1 行で言う。

## 5. 入口と置き場所

### 5.1 入口は 1 つ。始め方は Eve が選ぶ

本人に「設計書から始めるか、すぐ作るか」を選ばせない。Eve が選ぶ。選び方の候補:

| 順 | 条件 | 始め方 | 通帳の `entry` |
| ---: | --- | --- | --- |
| 1 | [保存した手順](eve-saved-steps-20270101.md)に合う | その手順で作る。モデルを呼ばない | `saved` |
| 2 | [検算](jev-recompute-20270101.md)できる型で、条件が全部読める | すぐ作る | `direct` |
| 3 | 答えで道が変わる点が 1 つある | 1 問だけ聞く | `one-question` |
| 4 | 好みで決まり、採点できない | 小さな見本を 2 つ出して、選んでもらう | `samples` |
| 5 | 工程が 3 つ以上で、担当を分ける | 短い設計書を先に出す | `design` |

画面の見え方は変えない。`entry` は、通帳に残すだけである。上から順に見て、最初に合った行を使う。今の main で、保存した手順（1）と検算（2）はまだ無いので、その 2 本が入るまでは、3・5 と「その他」だけになる。どれにも合わない時は `direct` とする。見分け方: 1 回押しの流れか相談で問いを出したら `one-question`、`chat.assist` が真で設計案（`plan`）が出たら `design`、見本を 2 つ出したら `samples`。

理由: 設計書を先に作る方式は、どの仕事にも効くわけではない。60 問の比較では、27B 単独 48、設計書つきの初稿 46 だった。設計書が効いたのは、出す物の形をはっきりさせた時だった（下調べ）。この表が正しいかは、[次の比較の 2 つ目](eve-training-ledger-20270101.md)で確かめる。

### 5.2 新しい機能の置き場所

新しいページ・新しいモード・いつも見えるボタンを足す前に、次の 5 か所のどれに入るかを作業票に書く（`AGENTS.md` §9）。

| 置き場所 | 入れる物 |
| --- | --- |
| 入力欄の「＋」 | 今の依頼に足す物（ファイル、配信先、素材） |
| 結果の下 | その結果に対する次の一手（採用、直し、保存、もう一度） |
| Eve の相談の画面の「履歴と設定」 | 相談の履歴、Eve の設定、週の 1 行、覚えた手順 |
| 花のメニュー（`components/noah-shell.tsx`） | ほかの画面へのリンク、Support Studio、アカウント |
| 「Agentを作る」の中 | くり返す仕事として残す時だけ |

どれにも入らない時だけ、理由と使い道を作業票に書いて、分ける。

## 6. Noah の Agent 案／Eve の si 案（[04 の比較](../structure/04-eve-noa-amc-sky.md#eve-placement)）

成果: 本人の手間が、仕事ごとに数で分かる。確認日 2027-01-02。

| | Noah の Agent 案 | Eve の si 案 |
| --- | --- | --- |
| 形 | 「手間を測る係」の Agent を載せる | Eve と Noah の画面が、出来事を端末に書く |
| 利点 | 選んで使える | だれも頼まなくても測れる。文の中身を外へ出さない |
| 弱点 | 頼む事そのものが手間になる。ほかの Agent の画面の出来事を読めない | 端末が替わると、記録が分かれる |
| 再利用 | Noah の依頼の記録。画面の出来事は、新しく集める必要がある | AER の手間の式、`eveNextQuestion`、今の画面 |
| 権限とデータ | 画面の出来事を Agent に渡す許可が要る | 新しい許可は要らない。端末の中の時刻・秒・回数・量だけ |
| 費用と時間 | 実行のたびに費用と待ち時間がかかり得る。額は不明 | 0 円。モデルを呼ばない。書く時間は、実装の時に測る |
| 検証方法 | 8 章の E1〜E31 と同じ出来事を渡し、同じ数になるかを見る | 8 章の E1〜E31 |
| 根拠と確認日 | AER の「動くたびに、本人が使った分数を工程ごとに報告する」。2027-01-02 | 同じ決まりと、`lib/sky-recipe-planner.ts` の 2 つの欄、2.3.1 の部品。2027-01-02 |

結論: **Eve の si**（端末の中の記録）。Noah の画面でも、同じ関数を使う。Agent は作らない。Noah の Agent 案は、頼む手間が増えるので採らない。

## 7. 設定と、外へ出さない事、戻し方

| 設定 | 既定 | だれが開けるか | 開けた時に変わる事 |
| --- | --- | --- | --- |
| `EVE_EFFORT_LEDGER` | 閉。閉の間は、DB も作らず、何も書かず、何も出さない | 本人。値は `readNoahSetting`（`lib/noah-setting-scope.ts`）の形（`on`・`operator`・`owner-v1:…`） | 開いた人の端末の中に、通帳が付く。結果の下の 1 行と、週の 1 行が出る |
| `EVE_EFFORT_SHARE` | 閉。**この設計では、送る道のコードを作らない**（名前だけ決める） | 本人 | 閉じている間、送る物は 0。開ける時は、週の合計（`EffortWeek` から `owner` を除いた数だけ）を送る道を、別の作業票で作ってから |

- 通帳は端末の中だけ。本人が、［書き出す］（JSON 1 つ）・［消す］を選べる。消したら戻らないので、［消す］の前に 1 回だけ確かめる。
- 外の会社の計測の道具は使わない。この考えの出どころは、2027-01-01 の配り方の案（C334.051）で、今の決まりではない。
- **戻し方**: `EVE_EFFORT_LEDGER` を閉じると、画面も動きも、前と同じに戻る。端末に残った行は、次に開けた時まで読まれない。サーバーの表は 1 つも増えないので、戻す migration は無い。
- **守る事**: 計りは、今の操作を 1 つも増やさない・遅くしない（書き込みは、操作の後に、待たずに行う）。

## 8. この設計の受入（架空の出来事で確かめる）

| 番号 | 出来事 | 期待する結果 |
| --- | --- | --- |
| E1 | 送る 1 回（20 秒）→ 結果が出る → 15 秒後に採用 | 手間 35 秒。`firstTry` は真。`outcome` は `adopted` |
| E2 | E1 の後に、直しを 1 回送る → 採用 | `firstTry` は偽。`adopted-after-fix`。行は 1 つのまま |
| E3 | 入力を始めて 10 分放置 → 送る | 伝えるは 120 秒で切る |
| E4 | 仕事が動く 90 秒のうち、画面を見ていたのは 20 秒 | 待つは 20 秒。かかった時間は 90 秒 |
| E5 | Eve が同じ問いを 2 度出す | `re-ask` が 1。`firstTry` は偽 |
| E6 | 本人が同じ依頼を 2 回送る（1 回目が消えた） | `re-send` が 1 |
| E7 | 絵を選ぶのに 40 秒（自分でやりたい分） | `chosenSeconds` 40。手間に足さない |
| E8 | 「できた」と出した後に、検収が不合格 | `false-done` が 1 |
| E9 | 終わった仕事が 0 件の週 | 割合を出さない（「まだ無い」） |
| E10 | 結果が見えてから 7 日、何も押さない | `abandoned`。分母に入る |
| E11 | 設定が閉じている | 書いた行 0。出した表示 0 |
| E12 | 通帳の全部の行を調べる | 依頼の文・ファイルの名前が 0 |
| E13 | ボイスモードで、12 秒話して頼む（マイクを入れて 40 秒待った後。確定した文は 31 字） | `tell` が 1 つ。12 秒。`via` は `voice`。`amount` は `{ spoken: 31 }`。`chars` は無い |
| E14 | ブラウザの聞き取りで、途中の文字が 1 度も来ずに、文が確定する | `seconds` は `null`。`unmeasured` に `tell`。画面に 0 秒と出さない |
| E15 | 声で頼み、2 件の Agent に分ける（依頼は 8 秒） | `tell` は 1 つ（1 件目）。手間の合計は 8 秒。16 秒にならない |
| E16 | PC を選んだボイスモードで、確かめの画面が 9 秒出てから［確認してPCに送信］ | `check` が 9 秒・1 回 |
| E17 | ボイスモードで、確認待ちの間に話し、「発言は送信していません」と出る | `re-send` が 1 |
| E18 | 端末の中で仕上げる: 入力 30 秒 → 内容の確かめ 10 秒 → 1 つ除く → 実行 → 保存 | `tell` 30 秒、`check` 10 秒以上、`fix` 1 回。`adopted-after-fix`。`workKind` は `local-file` |
| E19 | ふつうの相談だけを 5 回した週 | 一度で済んだ割合は出ない（分母 0。「まだ無い」）。手間の秒には入る |
| E20 | 同じ `workKind` の実測が 4 件と 5 件 | 4 件は `null`（「見込み」と出す）。5 件（40・50・60・70・300 秒）は 1 分（中央の値） |
| E21 | 前の同じ仕事が 60 秒、今回が 55 秒。別の時に 40 秒 | `effortNote` は、前は `null`（5 秒・1 割に満たない差）。後は 1 行の材料を返す |
| E22 | IndexedDB が開けない | `add`・`summary`・`recent`・`week`・`sweep` のどれも、例外 0。`recent` は空 |
| E23 | 91 日前の仕事がある | `events` と `summaries` から消え、`weeks` の合計は変わらない |
| E24 | 別の本人で読む | 前の人の行を読んだ数 0。`week` の合計に、前の人の数が入らない |
| E25 | 保存した手順で出して、［これでよい］を押す。別の時に、［今回は条件を変える］で値を 1 つ足してから［これでよい］ | 前は `entry` が `saved`、`tell` の秒 0、`adopted`。後は `fix` が 1 回、`adopted-after-fix`、行は 1 つ |
| E26 | ふつうの相談を 1 回送り（20 秒）、返事を読んで画面を閉じる | `summaries` に 1 行。`outcome` は `open`。週の `unwantedSeconds` は 20 秒以上、`finished` は 0 |
| E27 | 端末の中で仕上げる仕事で、作業を 3 回除いたり戻したりする（`preview.id` は 3 回替わる） | 仕事の行は 1 つ。`fix` は 3 回 |
| E28 | 仕事が無い時に、接続コードの入力の窓を 30 秒出す。次に、`re-ask` を 1 つ書く | 前は `jobId` が `procedure:<端末の日付>`、`procedure` が 30 秒・1 回。後は `faults` が 1 で、秒と回数は変わらない |
| E29 | 週の 1 行と、結果の下の 1 行を画面で出す。終わった仕事が 0 の週／相談だけの週／前 60 秒・今 55 秒／前 60 秒・今 40 秒／別の本人／IndexedDB が開けない | 順に、「今週: まだ、終わった仕事がありません。」／同じ文／1 行は出ない／「約 40 秒」の 1 行が出る／前の人の数は出ない／どちらの行も出ず、画面は今のまま |
| E30 | 終わった依頼の詳細を、`/noah/activity` から開く。次に、知らせから直に開く。次に、ボイスモードの［約1.1 GBを取得して開始］を押す | 順に、`search` が 1 つで `screens` は 2（一覧と詳細）／`screens` は 1／`procedure` が 1 回・0 秒。同じ依頼を開き直しても増えない |
| E31 | `evePainPlan` に、あるカードの `measured` を 1 分で渡す。次に、渡さない | 前は、そのカードの手間が 1 分で計算され、`verdictLine` に 1 分が入る。後は、今と同じ答え |

試験のファイル。**1 つの試験は、1 つのファイルと、1 つの順にだけ入る。**

| ファイル | 試験 | 作る順 |
| --- | --- | ---: |
| `tests/eve-effort.test.mjs`（計算と保存。出来事を直に渡す） | E1〜E10・E12・E19〜E24 | 1 |
| `tests/eve-effort-ui.test.mjs`（画面のつなぎ） | E11・E18・E26〜E28 | 2 |
| `tests/eve-effort-voice.test.mjs`（声） | E13〜E17 | 3 |
| `tests/eve-effort-ui.test.mjs` | E30 | 3 |
| `tests/eve-effort-ui.test.mjs` | E29 | 4 |
| `tests/eve-pain-intake.test.mjs`（今ある試験に足す） | E31 | 6 |
| `tests/eve-effort-ui.test.mjs` | E25 | 7 |

今ある `tests/eve-voice-conversation.test.mjs`・`tests/eve-browser-work.test.mjs`・`tests/eve-chat-ui*.test.mjs` は変えずに全部通す。

## 9. 作業票、作る順、決めた事

[作業票 471](../../codex/tasks/471-eve-effort-ledger.md)。**1 つずつ main に入れる。設定は閉じたまま入れる。** どの PR でも、最後に `npm run typecheck` と `npm run verify` を通す。

| 順 | 中身 | 変えるファイル | 通す試験 | 確かめの命令 | 終わりの条件・先に要る物 |
| ---: | --- | --- | --- | --- | --- |
| 1 | 計算と保存 | 新しい `lib/eve-effort.ts`・`lib/eve-effort-store.ts`・`tests/eve-effort.test.mjs` | E1〜E10・E12・E19〜E24 | `node --experimental-strip-types --test tests/eve-effort.test.mjs`、`npm run typecheck` | 通信 0。ほかを待たない |
| 2 | 書く役と設定。打つ相談・端末の中の仕上げ・抜き出し・試運転・1 回押しと、手続きの 3 つにつなぐ | 新しい `components/eve-effort.tsx`・`lib/eve-effort-server.ts`・`tests/eve-effort-ui.test.mjs`。変える: `app/noah/layout.tsx`、`components/noah-engineering-eve.tsx`、`components/eve-studio.tsx`、`components/eve-browser-work.tsx`、`components/eve-in-browser.tsx`、`components/eve-pc.tsx`、`components/eve-telegram-link.tsx`、`tests/fixtures/noah/screen.mjs`、`.env.example` | E11・E18・E26〜E28 | `node --experimental-strip-types --test tests/eve-effort-ui.test.mjs`、`npm run typecheck`、`npm run lint:product`、`npm run noah:design:check`、`npm test` | 順 1 の後。設定が閉の時、画面の HTML が前と 1 字も変わらない |
| 3 | 声・ゲーム・漫画と動画・Noah の依頼・探すと、手続きの残り 2 つにつなぐ | 新しい `tests/eve-effort-voice.test.mjs`。変える: `lib/eve-live-voice.ts`、`components/eve-effort.tsx`（画面の数）、`components/eve-voice-conversation.tsx`、`components/eve-voice-jobs.tsx`、`components/eve-game.tsx`、`components/eve-game-builder.tsx`、`components/eve-story-editor.tsx`、`components/noah-task-detail.tsx`、`components/noah-result-content.tsx`、`tests/eve-effort-ui.test.mjs`、`tests/fixtures/noah/screen.mjs`（一覧に足す物がある時） | E13〜E17・E30 | `node --experimental-strip-types --test tests/eve-effort-voice.test.mjs tests/eve-effort-ui.test.mjs`、`npm run typecheck`、`npm run lint:product`、`npm run noah:design:check`、`npm test` | 順 2 の後 |
| 4 | 結果の下の 1 行と、週の 1 行（2.6） | 新しい `lib/noah-i18n-eve-effort.ts`。変える: `components/eve-effort.tsx`、`lib/noah-i18n.ts`、`components/eve-browser-work.tsx`、`components/eve-studio.tsx`、`components/eve-in-browser.tsx`、`components/eve-game.tsx`、`components/noah-task-detail.tsx`、`components/noah-engineering-eve.tsx`、`tests/eve-effort-ui.test.mjs`、`tests/fixtures/noah/screen.mjs`（一覧に足す物がある時） | E29 | `node --experimental-strip-types --test tests/eve-effort-ui.test.mjs`、`npm run typecheck`、`npm run lint:product`、`npm run noah:design:check`、`npm test` | 順 3 の後。390px と 1280px で、はみ出し 0・44px より小さい押す所 0 |
| 5 | [できているかの表](../products/eve.md)に、足りない行と、3.1 の表を足す | `docs/products/eve.md` | 無し（文書だけ） | `npm run map:check` | ほかを待たない |
| 6 | 選ぶ式へ、実測を渡す（2.5） | `lib/eve-pain-intake.ts`、`components/noah-pain-entrance.tsx`、`tests/eve-pain-intake.test.mjs`（足すだけ）、`tests/fixtures/noah/screen.mjs`（一覧に足す物がある時） | E31 と、今ある `tests/eve-pain-intake.test.mjs`・`tests/eve-pain-match-precision.test.mjs`・`tests/eve-pain-advice-ui.test.mjs` の全部 | `node --experimental-strip-types --test tests/eve-pain-intake.test.mjs tests/eve-pain-match-precision.test.mjs tests/eve-pain-advice-ui.test.mjs`、`npm run typecheck`、`npm run lint:product`、`npm run noah:design:check`、`npm test` | 順 4 の後（「（見込み）」などの文を、順 4 の辞書に入れるため） |
| 7 | 検算と、保存した手順の画面につなぐ | `components/eve-table-work.tsx`、`components/eve-saved-steps.tsx`、`tests/eve-effort-ui.test.mjs` | E25 | `node --experimental-strip-types --test tests/eve-effort-ui.test.mjs`、`npm run typecheck`、`npm run lint:product`、`npm run noah:design:check`、`npm test` | 順 2 の後で、[検算](jev-recompute-20270101.md)の順 5 と[保存した手順](eve-saved-steps-20270101.md)の順 3 が main に入った後 |

`AGENTS.md` §5 に段の言い方の 1 文を足す仕事は、2027-01-02 に済んだ。だから、上の作る順には入っていない。

**決めた事。** 2027-01-02、本人の一任（「全部任せるから完璧な設計書にして」）で、Claude が決めた。本人は、いつでも変えられる。

| 番号 | 問い | 決め | 理由 | 変えたい時に変える所 |
| ---: | --- | --- | --- | --- |
| 1 | 週の合計を、運営へ送ってよいか | 送らない。端末の中だけ | 外へ出す物は、既定で閉じる。本人の時間の記録は、いちばん私的な数の 1 つである | 設定 `EVE_EFFORT_SHARE`（送る道は、その時に別の作業票で作る） |
| 2 | 「できた」は段 6 から、を担当の AI の報告にも当てるか | 当てる。`AGENTS.md` §5 に 1 文を足した（2027-01-02） | 35 時間の記録で、途中の段が「できた」と言われた | `AGENTS.md` §5 と、3 章の言葉の決まり |
| 3 | 結果の下の 1 行を、毎回出すか | 出さない。手間が前より減った時と、Eve の側に失敗があった時だけ | 静かにする。読む手間を増やさない | `effortNote` と `EFFORT_NOTE`（2.6） |
| 4 | 声で頼んだ時、何を「伝える」の秒にするか | 話していた秒だけ。待っていた無音は入れない。字の数は `amount.spoken` | 無音を入れると、声の方が手間が多いという、うその数になる | 2.1.1 |
| 5 | 採用の押す所が無い仕事（ふつうの相談・声）を、割合に入れるか | 分母に入れない。手間の秒には入れる | 入れると、読んで終わった相談が「放置」になる | 2.3.1 の `rated` の列 |
| 6 | 測るために、［採用］の押す所を相談の返事に足すか | 足さない | 測るために本人の手間を増やさない | — |
| 7 | 11 本の Agent と Telegram を測るか | 測らない。「測っていない」と書く | 枠の中と、端末の外は、正しく測れない | 2.3.1 の「測っていない物」 |
| 8 | 受け取る前に、内容を変えた分を「直す」に入れるか | 入れる。受け取りの前でも後でも同じ | 本人が変えた手間は、どちらでも同じ 1 回である | 2.1 の「直す」 |
| 9 | ゲームの採用を、何で決めるか | 設定 `EVE_GAME_HEART` が閉の時は `download`、開の時は『見せたい』 | ゲーム制作の設計と、同じ物を数える | 2.3.1 の `game` の行 |
| 10 | ログイン・許可の窓・本人確認・支払いの認証を測るか | 測らない。「測っていない」と書く | Noah の画面の外で開き、始まりと終わりが見えない。見込みで書くと、うその数になる | 2.3.1 の「測っていない物」 |

本人にしかできない事は、この設計には無い。

やらない事:

- 文の中身を通帳に入れない。外の計測の道具を入れない。
- 数で本人を急かす表示（赤、順位、連続日数）を作らない。
- 今ある 4 つの段の意味を変えない。
- 通帳のための問い・押す所・許可の窓を作らない。
- 通帳の数で、Agent や人に順位を付けない。

## 10. 画面の文

置き場所は、新しい `lib/noah-i18n-eve-effort.ts`（`NOAH_EVE_EFFORT_MESSAGES`）。キーは日本語の文そのもので、`lib/noah-i18n.ts` から読む（今ある `lib/noah-i18n-eve-voice.ts` と同じ形）。英語・中国語・韓国語・スペイン語・アラビア語は、実装の時に、同じキーで足す。

| キー（日本語） | 出す所 |
| --- | --- |
| 「この仕事で、あなたが使った時間は約 {now} でした（前の同じ仕事は約 {before}）。」 | 結果の下の 1 行 |
| 「くわしく」 | 1 行の押す所 |
| 「伝える」「待つ」「確かめる」「直す」「探す」「手続き」 | 開いた中 |
| 「{name} {seconds} 秒（{count} 回）」「聞き返し {count} 回」「直し {count} 回」 | 開いた中 |
| 「測っていない所があります（{names}）。0 秒という意味ではありません。」 | 開いた中 |
| 「次に同じ資料が来たら、頼まなくても出せます。」 | 開いた中。保存した手順を覚えた仕事だけ |
| 「同じ事を 2 回聞きました。次からは聞きません。」「同じ事を 2 回聞きました。次からは聞きません（{fact}と覚えました）。」 | `re-ask` の時。後の文は、下の条件の時だけ |
| 「送った文が届かず、もう一度送ってもらいました。」 | `re-send` の時 |
| 「「できた」と出した後に、合わない所が見つかりました。直してから、もう一度出します。」 | `false-done` の時 |
| 「調べる所を、あなたに戻してしまいました。続きは Eve が調べます。」 | `sent-away` の時 |
| 「今週: 頼んだ {finished} 件。一度で済んだ {first} 件。あなたが使った時間は {minutes} 分。」 | 週の 1 行 |
| 「今週: まだ、終わった仕事がありません。」 | 分母が 0 の週 |
| 「この記録は、この端末の中だけにあります。」「書き出す」「消す」「この端末の、時間の記録を全部消しますか？ 戻せません。」 | 週の 1 行の下 |
| 「（見込み）」「（あなたの {count} 件の実測）」 | 2.5 |
| 「書き出せませんでした。もう一度押してください。」 | ［書き出す］に失敗した時 |

`re-ask` の時に「何と覚えたか」（2.6 の見本の「金曜の 17 時」）を出すのは、[保存した手順](eve-saved-steps-20270101.md)か仕事の記録に、その事実がある時だけである。通帳には、その中身を書かない。

通帳の失敗は、本人に見せる符号を持たない。読めない・書けない時は、黙って何も出さない。書き出しに失敗した時だけ「書き出せませんでした。もう一度押してください。」と出す。

## 11. ほかの設計書との関係

| 設計書 | 渡す物・受ける物 |
| --- | --- |
| [2 検算](jev-recompute-20270101.md) | 不合格に変わった時に `false-done`。［これでよい。次も同じやり方で］［これでよい］［今回だけ］［このまま受け取る］が `adopted`、［違う所がある］が `rejected`、条件を変えた計算し直しが `fix` になる |
| [3 保存した手順](eve-saved-steps-20270101.md) | 手順で作った仕事は、`entry` が `saved` |
| [4 続きから頼める](work-continue-20270101.md) | 読めた変更は `fix`、同じ文のやり直しは `re-send`。結果が分からない操作に答える 1 回は `check`（`workKind` は `unsettled`）。見せる状態の「完了」と、3 章の段は、別の物 |
| [5 勝手に気づく](eve-quiet-notice-20270101.md) | 光った数ではなく、本人が押した回数を数える（`workKind` は `notice`。［下書きを見る］［ページを開く］が `check`） |
| [6 最初の 1 円](noah-first-yen-20270101.md) | 1 件あたりの本人の手間に、`unwantedSeconds` を使う。段 8 の証拠は、あちらの台帳 |
| [7 端末の中の Eve を 1 本に](eve-on-device-one-20270101.md) | 携帯の実機の受入で測る秒は、製品の速さである。通帳の `wait` とは別に書く |
| [8 学習と試験の台帳](eve-training-ledger-20270101.md) | 「本人の秒」は `unwantedSeconds`。`stage` は 3 章の段 |
| [9 失っても戻せる](../products/recovery/design-20270101.md) | 再開の記録に、段の名前を使う。通帳は端末の中だけなので、控えに入れない |
| [10 初めての 1 回と、次の朝](eve-first-morning-20270101.md) | 到達の印は、別の DB（`eve-first-marks-v1`）。通帳の設定が閉じていても付く。見本の頁（`/eve/try`）にいた秒は、測らない |
| [11 みんなのメモリ（仮称）](noah-shared-memory-20270101.md) | 段の言い方と、預ける時間・戻す時間の記録（`memory-keep` の `procedure`、`memory-restore` の `search`） |
| [12 ゲーム制作](eve-game-heart-20270101.md) | 楽しい決め事の時間は `chosen`。採用は、設定 `EVE_GAME_HEART` が閉の時は `download`、開の時は『見せたい』 |
