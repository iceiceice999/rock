# 続きから頼める — 依頼の版・取消・結果不明・端末の交代を、どの入口でも同じにする

2027-01-01 作成、2027-01-02 仕上げ: Claude。実装する人: Codex。**証拠の段は 0（設計した）。この文書の物は、まだコードに無い。** 今の状態は、2027-01-02 に main `fa2cf9b63` を読んで確かめた。数字は全部「候補」で、変えるのは本人。[穴の地図](eve-design-gaps-20270101.md)の 4 番、[作業票 474](../../codex/tasks/474-work-continue.md)。

**作る物は 3 つである。** 1 つ目は、頼んだ後に「2 番はやめて」と言われた時、その 1 つだけをコードで必ず正しく変える仕組み。2 つ目は、外へ出たかどうか分からない操作を 1 つの一覧にまとめ、聞かずに確かめられる物は自動で確かめ、残りだけを本人の 1 回で決める仕組み。3 つ目は、端末や入口が替わっても、同じ仕事の続きから進める仕組み。

**もとの言葉。** 本人の、2026-12-31〜2027-01-01 の Telegram の依頼（C006）、2027-01-01 の取消の依頼「禁止事項が消えるのと指示を取り消しても担当が残るの直して」（C011.039）、2027-01-01 18:55 の指示。出典の「C＋数字」は、2027-01-01 の引き継ぎ資料のチャット番号と発言番号。

**減らす手間。** [手間の通帳](eve-effort-ledger-20270101.md)の 6 種のうち、「伝える」（同じ文を打ち直さない）、「直す」（1 つだけ変える）、「探す」（結果が分からない物を探さない）の 3 つ。測る数は、通帳の `re-send`（送り直し）の数と、1 件の「結果が分からない操作」を片付けるまでの本人の押す回数（線は 1 回。候補）である。

**先にある設計を実装する文書である。** 状態の言い方は [02 の 8 章](../structure/02-rockstaros.md#os-recovery)と [Eve のクラウド作業環境の 5 章](Eve-Cloud-Workspace.md)のまま使う。04 の書式の 1 枚は [work-continue.md](work-continue.md)。実装で中身が変わった時は、その PR で 1 枚も直す。

- 本人が言う一言: 「やっぱり 2 番はやめて」「さっきの、どうなった？」
- Goal（Eveが作る）: 目的＝頼んだ後に、変える・止める・画面を閉じる・端末を替える・通信が切れる、のどれが起きても、同じ仕事の続きから進める。同じ事を 2 回起こさない。本人に同じ文を 2 回打たせない / 入力＝本人の変更、止める合図、各経路の実行の記録 / 期待成果＝今の版の依頼、残す成果とやり直す工程、操作ごとの状態 / 予算上限＝変更の前に認めた額のまま / 要る権限＝変更の前に認めた範囲のまま（広げる時は、本人の確認）
- Eveがつなぐもの: 仕事の台帳（`work_jobs`）、手の記録（`noah_hand_calls`）、応募の鍵（`noah_hand_applications`）、続けて任せるの 2 つの印（`lib/noah-standing-store.ts`）、送信箱の照会（`lib/noah-outbox.ts`）、組み合わせの残し方（`lib/work-composition.ts` の `reviseComposition`）、端末の中の変更の読み方（`toolkits/eve-local-noah/dialogue.mjs` の `explicitChange`）、Telegram の相談（`lib/eve-telegram.ts`）。新しい Agent は作らない。
- AMCの工程: 1. 変更を操作の名前に直す（担当: コード、読めない時だけモデル。合格条件: 対象が分からない時は何も消さない）。2. 状態を計算する（担当: `applyChange`。合格条件: 同じ入力で同じ結果）。3. 依頼の版を 1 進め、やり直す工程を決める（担当: `impactOf`）。4. 外へ出る操作は、出す前に印を付ける（担当: 実行する側）。5. 結果が分からない操作は、記録・端末・相手の順に聞き、それでも分からない時だけ、本人に 1 回押してもらう（担当: `listUnsettled`）。6. 「出ていない」と決まった応募だけ、新しい行でもう一度出す（担当: 手を動かす役。合格条件: 1 つの答えで 1 回だけ）。
- Jevの合格条件: 同じ外部の操作が 2 回起きた数 0。結果が分からない操作を「成功」「失敗」と表示した数 0。「分からなかった」という記録を書き換えた数 0。止めた後に届いた結果を、新しい成果として自動で採った数 0。古い版・古い端末の結果で、今の版を上書きした数 0。採用していない物への取消で、ほかの物が消えた数 0。対象が分からない取消で、何かを消した数 0。本人に同じ文をもう一度打たせた数 0。1 件の失敗で、後ろの依頼が 10 分より長く止まった数 0。
- 出力先: スマホと PC の画面（Eve の相談の欄、Noah の `/noah/activity`）、Telegram の同じ 1 通。新しいページは作らない。
- Wallet: 変えない。結果が分からない間は、予約を離さず、二重に使わせない（今の決まりのまま）。
- hardware profile 依存: 全部。
- 失敗時: 状態を読めない時は、最後に確かめた状態と時刻を出す。推測で「送れていません」と言わない。
- 記録: Receipt と仕事の台帳に、依頼の版・操作の名前・だれが・いつ・どの入口から。

## 0. 今の状態（main `fa2cf9b63`。2027-01-02 に確かめた）

1. **全部の仕事に共通の「依頼の版」が無い。** `WorkJob.revision`（`lib/workflow.ts`）は書き込みの番号で、依頼の版ではない。始めた後に目的を変える道は無い。`edit_plan` は、最初の手順を始める前だけ通る（`applyWorkCommand`）。
2. **端末の中だけには、変更の仕組みがもうある。** PR #625 で、`toolkits/eve-local-noah/dialogue.mjs` の `explicitChange`（言葉から操作へ）と `revised`（結果の計算）が main に入った。「2 番を取り消して」「全部やめて」「待って」が読める。条件と禁止は、取り消せない。ただし、実行の前の下書きにだけ効き、アカウントの仕事と Telegram には無い。「未定」「まだ決めていない」「迷っている」は読めない。
3. **「止めた」と「結果が分からない」が、1 つの状態に重なる所がある。** Noah の「頼む」は、相手へ送った後に止めると `stopped` になり、届いたかどうかは文でしか言わない（`NOAH_ASK_STOP_MESSAGES.stoppedAfterCall`）。
4. **結果が分からない時の名前が、経路ごとに違う**（`unknown`・`indeterminate`・`unreconciled`・`unconfirmed`・`lost`）。分かった後に進める道があるのは、送信箱・A2A の委任・SNS の投稿・返信と納品・登録だけである。応募は、知らせるだけで終わる。
5. **応募が分からなくなると、その募集には二度と出せない。** 手の記録（一意の索引 `noah_hand_calls_target`）、応募の鍵（`noah_hand_applications` の主キー）、本人の Mac の控え（`toolkits/noah-coconala/jobs.mjs` の `reserve`）の 3 か所が、それぞれ 2 回目を止める。
6. **「この仕事の担当の端末」と「担当の世代の番号」が無い。** 設計は 02 の 8.2 にあるが、実装は無い。
7. **Telegram は「相談」だけ。** 仕事の台帳を使わず、24 時間で消える。PR #626 で、本人の端末（`/local`）とみんなの計算（`/pool`）が選べるようになった。クラウドの相談では、動いている 1 件を止める方法と、入口をまたいだ同じ仕事が無い。
8. **Telegram に、本人の手間を増やす不具合が残っている**（7 章。5 つのうち 4 つは残り、1 つは一部だけ直った）。
9. **指定した 1 件だけの取消が、モデルでは弱い。** 9B の学習でも 8 問中 3 問。誤答は全部この型（C214.039）。「どちらをやめるか未定」の 18 件中 17 件で、土台のモデルは 1 件目を取り消した（C011.123）。正解の札を渡しても同じ不具合が起きたので、コードの問題である（C011.038）。直した [PR #594](https://github.com/iceiceice999/rock/pull/594) は、下書きのまま開いている（2027-01-02 に確かめた）。そのまま入れると、禁止が全部残る依頼は 50.4% から 94.1% に増えるが、条件が全部残る依頼は 59.7% から 54.5% に、仕事の本文が全部残る依頼は 91.5% から 77.0% に減る（C011.064）。だから、そのままは入れず、原文を別に持つ形に作り直す。

## 1. 見せる状態（先にある言葉を、そのまま使う）

今ある `WorkJob.status` の 4 つ（`active`・`review`・`completed`・`cancelled`）は**増やさない**。下の状態は、見せるための区分である。1 つの関数 `continueView(経路, 記録)`（`lib/work-continue-view.ts`。純粋な関数）が、どの経路の記録も、この表のどれかに直す。

| 見せる状態 | 符号（`state`） | 意味 | 本人に出す物 |
| --- | --- | --- | --- |
| 送信待ち／受付照会中 | `waiting-send` | 端末の中にある。または、送ったが応えが消えた | 「送る準備ができています」「届いたかを確かめています」 |
| 受付済み／実行中 | `running` | サーバーが受け取った。画面を閉じても進む | 進んだ工程 |
| あなたの番 | `your-turn` | 許しや資料を待っている | 押すだけの 1 回（[本人の 1 回](eve-effort-ledger-20270101.md)） |
| 結果を確認中 | `checking` | 外へ出た可能性がある操作の結果が、まだ分からない。自動の送り直しは 0 回 | 確かめ先と、最後に確かめた時刻 |
| 結果不明（あなたの確認待ち） | `ask-owner` | 聞ける相手がいない。本人にしか分からない | 「起きた／起きていない／わからない」を押すだけ |
| 停止確認中／停止済み | `stopping`・`stopped` | 止める合図を出した。止まったと確かめた時だけ「停止済み」 | 終わった分・やっていない分・分からない分 |
| 検収中／完了／一部完了／失敗 | `review`・`done`・`partial`・`failed` | 成果を確かめている。終わった | 成果と、確かめた範囲 |

```ts
type ContinueRoute = 'work' | 'hand' | 'after' | 'ask' | 'package' | 'a2a' | 'sns' | 'outbox' | 'standing' | 'remote-text' | 'telegram' | 'voice' | 'browser'
type ContinueView = {
  state: 'waiting-send' | 'running' | 'your-turn' | 'checking' | 'ask-owner' | 'stopping' | 'stopped' | 'review' | 'done' | 'partial' | 'failed'
  label: string              // 上の表の、画面に出す語（辞書のキー）
  checkedAt: number | null   // 最後に確かめた時刻。無ければ null（「測っていない」ではなく「まだ確かめていません」と出す）
  outside: 'no' | 'yes' | 'maybe'   // 外へ出たか（3 章の横の軸）
  stopWanted: boolean        // 本人が止めたいと言ったか（3 章の縦の軸）
}
```

経路ごとの今の語から、見せる状態への対応。全部の行を、試験 C35 で固定する。表に無い語が来た時は `checking` とし、「状態を読めません」と出す（完了や失敗に倒さない）。

| 経路の今の語 | 見せる状態 |
| --- | --- |
| Noah の「頼む」の `unknown`、手の記録の `unknown`（応募）、続けて任せるの出来事の `unknown` | 結果不明（あなたの確認待ち） |
| 手の記録の `claimed` で、箱（`noah_hand_dispatches`）が `taken`。返信と納品の `unknown` で、次に確かめる時刻がある物 | 結果を確認中 |
| 送信箱の `unknown`、A2A の `indeterminate`、SNS の `unknown`（`checking`） | 結果を確認中 |
| SNS の `unknown`（`unconfirmed`） | 結果不明（あなたの確認待ち） |
| 遠隔の文章生成の `unreconciled` | 結果不明（あなたの確認待ち）。予約は離さない |
| Noah の「頼む」の `stopped` で、相手を 1 回以上呼んでいる（`tool_calls` が 1 以上） | 停止確認中。結果不明の一覧にも出す |
| Telegram の `thinking` と、新しく足す `late`（7 章） | 受付済み／実行中 |
| Telegram の `lost` で、考えた後に切れた物 | 結果不明（あなたの確認待ち）。7 章の文と押す所 |
| 声で頼んだ仕事の `unconfirmed`（`lib/eve-voice-work.ts`） | 結果を確認中（今ある［状況を再確認］で、同じ番号を聞く） |
| 端末の中の仕事の `running`・`saved`・`interrupted`（`toolkits/eve-local-noah/store.mjs`） | 実行中・完了・失敗（外へは出ていない） |
| 端末の箱の `uncertain` | 受付照会中 |

**`continueView` を使う画面**（今ある部品。語の出し方だけを替え、置き場所は変えない）:

| 画面 | 今の語を作る所 | 変える事 |
| --- | --- | --- |
| `/noah/activity` の一覧（`components/noah-work-list.tsx`）、仕事の詳細（`components/noah-task-detail.tsx`）、`components/noah-agent-office.tsx` | `noahWorkState`（`lib/noah-work-view.ts`） | `noahWorkState` の中で `continueView('ask', …)` を呼ぶ。語が変わるのは、`unknown` と、相手を呼んだ後の `stopped` の 2 つだけ。相手を呼んだかは、`noahAskView(row, open)`（`lib/noah-ask-store.ts`）が返す物に足す `called`（`tool_calls` が 1 以上か）で見る。**`called` を足すのは、`EVE_WORK_CONTINUE` がその人に開いている時だけ**で、呼ぶ側の `lib/noah-ask.ts` が `open` を渡す。`noahWorkState` は、`called` の欄が無ければ、今の語をそのまま返す。だから、左の 3 つの画面の部品は変えない |
| `/noah/activity` のいちばん上（新しい部品 `components/noah-unsettled.tsx`） | 無い | 4.5 の一覧 |
| Eve のボイスモードの仕事の一覧（`components/eve-voice-jobs.tsx` の `useVoiceJobs`） | `voiceJobLabels` | `lib/eve-voice-work.ts` の `voiceJobLabels` の `unconfirmed` の 1 語だけ、「結果を確認中」に替える。`components/eve-voice-jobs.tsx` は変えない。設定に関係なく変わる |
| 端末の中の仕事（`components/eve-browser-work.tsx`） | 成果の一覧に時刻だけ | `toolkits/eve-local-noah/site.mjs` に `stateLocal(scope, id)`（`'running' \| 'saved' \| 'interrupted' \| null` を返す。読むだけ）を足し、中断した物に「途中で止まりました」を付ける。中断した物には、開く押す所を出さない。設定に関係なく変わる |
| Telegram の札の 1 通 | `lib/eve-telegram-content.ts` の文 | 6 章と 7 章 |

## 2. 依頼の版

### 2.1 型

仕事の台帳の中身に、あっても無くてもよい欄を 1 つ足す（`WorkJob.request?: WorkRequest`。`lib/workflow.ts`）。`readWorkJob`（`lib/work-job-view.ts`）と `normalizeWorkJob` は、知らない欄を断らず、そのまま返す。だから、古い画面も読める（C24）。

```ts
type RequestItem = {
  no: number                                // 項目の番号。後から変えない。二度使わない
  text: string                              // 項目の文。1,000 字まで
  kind?: string                             // 仕事の種類（今ある種類の名前。無くてよい）
  state: 'active' | 'waiting' | 'dropped'   // 動く・待つ・やめた
}

type ChangeOp =
  | { op: 'KEEP' }                       // 何も変えない
  | { op: 'WAIT'; no?: number }          // 待つ（番号が無ければ全部）
  | { op: 'CLEAR' }                      // 全部やめる
  | { op: 'DROP'; no: number }           // その 1 つだけやめる
  | { op: 'RESTORE'; no: number }        // その 1 つを戻す（やめた物・待っている物）
  | { op: 'ADD'; text: string }          // 足す
  | { op: 'EDIT'; no: number; text: string }

type WorkRequest = {
  version: number        // 依頼の版。本人が中身を変えるたびに 1 進む。最初は 1
  digest: string         // 今の版の照合値（SHA-256。text・items・keep から作る）
  text: string           // 本人が確かめた、短い依頼の文（400 字まで）
  items: RequestItem[]   // 30 個まで。最初の番号は、最初の依頼の行の番号
  keep: { constraints: KeptLine[]; prohibitions: KeptLine[] }   // 条件と禁止を、原文のまま
  reads?: Record<string, number[]>   // 工程の番号 → その工程が読む項目の番号。無い工程は「全部読む」と扱う
  history: { version: number; at: number; op: ChangeOp; from: 'web' | 'telegram' | 'mac' | 'phone' | 'unknown'; digest: string }[]   // 新しい 50 個まで
  late?: { version: number; stepId: string; at: number; sha256: string; text: string; why: 'old-version' | 'old-holder' }[]   // 後から届いた結果。新しい 20 個まで。text は 2,000 字まで
}
```

- `version` と、今ある `revision` は別の物である。**`revision` を「版」と呼ばない。**
- `KeptLine` は `{ line, text }`。[保存した手順](eve-saved-steps-20270101.md)の 2.1 の型と同じ物である。型の定義は `lib/eve-phone.ts` に 1 つだけ置き、`lib/work-change.ts` は `import type` で使う。`lib/eve-phone.ts` に無ければ、この PR で足す（型の中身は、どの設計書でも同じ）。もうあれば、足さずに使う。
- 1 回の変更に操作が 2 つ以上ある時は、`history` に操作ごとの行を足す。版の番号は、どの行も同じである。
- **依頼の版の変更は、`events` に入れない。`request.history` だけに残す。** 古い画面は、`events` の命令を全部 `parseWorkCommand` で読む。知らない命令が 1 つでもあると、その仕事を読めなくなる。
- `text` を持たせる理由: 仕事はアカウントにあり、相談は端末の中にある。別の端末で仕事を開いた時に、「なぜ頼んだか」が分かるようにする。相談の履歴は、端末の外へ出さない（10 章の決め 1）。
- 操作の名前は、学習と端末の中の変更で使っている名前と同じにする（`KEEP`・`WAIT`・`CLEAR`・`DROP`・`RESTORE`。C130.028、`dialogue.mjs`）。

**最初の版の作り方（`requestFromJob(job)`。照合値を作るので `Promise` を返す）。** 新しい仕事を作る道（`POST /api/work-jobs`）は変えない。`request` が無い仕事に初めて変更が来た時に、コードが版 1 を作り、その上に変更を当てる。

1. もとの文は `job.plan.objective`。`text` は、それを 400 字まで（超えたら、終わりに「…」）。全文は `plan.objective` に残る。
2. 文を行に分ける。改行と、行の頭の番号（「1」「1.」「①」「・」）で分ける。無い時は、今ある `phoneLines`（`lib/eve-phone.ts`）で分ける。
3. 行ごとに、上から順に見て、最初に合った物に入れる。① 「ないで」「しないこと」「禁止」「しない。」「ダメ」「不要」を含む行は `prohibitions`。② 「条件」で始まる行、「以内」「以下」「以上」「まで」で終わる行（終わりの「に」「で」「。」は除いて見る）は `constraints`。③ ほかは `items`。
4. `items` が 0 個になる時は、全文を 1 番の項目にする。30 個を超える時は、30 番目に残りを全部入れる（文字は捨てない）。もとの文（`plan.objective`）は 1,000 字までなので、項目の上限（1,000 字）を超えない。
5. 工程との対応 `reads` は、作る側（Eve の設計を仕事にする所）が知っている時だけ書く。分からない時は書かない。

### 2.2 状態の計算（`applyChange`。純粋な関数）

モデルは「何を言われたか」（操作と番号）だけを答える。「その結果どうなるか」は、コードが計算する。

| 操作 | 結果 |
| --- | --- |
| `DROP n` | n が動いているか待っている時だけ、やめる。**すでにやめた物・無い番号なら、何も変えない** |
| `RESTORE n` | n がやめた物か待っている物の時だけ、動かす。動いている物はそのまま。**新しい仕事を作らない** |
| `CLEAR` | 全部をやめる |
| `WAIT` | 動いている物を、全部待たせる。`WAIT n` は n だけ |
| `KEEP` | 何も変えない |
| `ADD` | 足す。番号は、今までの最大の番号の次（やめた項目の番号も数える） |
| `EDIT n` | n の文を書き換える。番号は変えない。[保存した手順](eve-saved-steps-20270101.md)の「押して条件を変える」は、この操作で、n の文の終わりに、改行を 1 つはさんで、1 文を足す（はさみ方の正は、[検算](jev-recompute-20270101.md)の 4.4 の `appendOwnerSentence`）。取り消す時は、その 1 文と、前の改行を除く |

- やめた項目の番号を、新しい項目に二度と使わない。`RESTORE n` は、同じ項目を同じ番号のまま戻すだけである。
- 「全部保留にして、2 番だけ再開」は、`WAIT` の後に `RESTORE 2`。結果は、1 番と 3 番が待ち、2 番が動く。
- 「1 番だけ採っている時に、2 番を採っていたら取り消して。ほかはそのまま」は `DROP 2`。2 番は動いていないので、何も変わらない。1 番は残り、3 番は足されない。これで、引き継ぎ資料の誤答 5 件の型は、学習なしで必ず合う。
- 条件と禁止は、仕事の行とは別に持つ（`keep`）。「A だけ取り消して」で、同じ担当のほかの仕事や、禁止が消えない。
- 動く仕事が 0 になり、条件だけが残った時は、進めずに止め、範囲を確かめる（学習の道具の中にある状態の計算と同じ。C130.008）。`applyChange` は、動く項目も待つ項目も 0 の時に、`empty` を真にして返す。その時は新しい工程を始めず、「仕事が残っていません。何をしますか？」と出す。条件と禁止は残す。
- **項目の字の上限を見るのは、`nextRequest`（サーバーの側）である。** `ADD`・`EDIT` の後の文が 1,000 字を超えたら `work_change_bad`。`applyChange` は、長さを見ない。端末の中だけの仕事（[保存した手順](eve-saved-steps-20270101.md)）は、自分の上限（3,000 字）を自分で見る。

### 2.3 言葉から操作へ（3 つの順）

1. **押す所がある時は、押すだけ。** 仕事の行ごとに［やめる］［待つ］［戻す］。これは、操作そのものである。
2. **はっきりした言い方は、コードで読む**（`readChangeWords`）。今ある `explicitChange` の決まりを写し、下の 2 つを足す。
3. **読めない時だけ、モデルに聞く。** 出せるのは、操作の名前と番号だけ（文法で縛る。今ある `updateRequest` の文法と同じ形）。

`readChangeWords(text, items)` の読み方（上から順。最初に合った物）。先に NFKC でそろえ、空白・終わりの句点・頭の「やっぱり」「やっぱ」「では」を取る。

| 言い方の型 | 操作 |
| --- | --- |
| 「待って」「ちょっと待って」「一旦保留」「全部保留にして」 | `WAIT` |
| **足す:**「未定」「未定です」「まだ決めていない」「迷っている」「どっちかやめるかも」「〜かも」で終わる取消 | `WAIT` と、どれをやめるかの行（下の見本） |
| 「何も変えないで」「変更なし」「そのままで」「取り消さないで」 | `KEEP` |
| 「全部やめて」「すべて取り消して」 | `CLEAR` |
| 「○番をやめて」「○番目だけ取り消して」「○つ目を外して」 | `DROP ○` |
| 「○番は戻して」「○番を復活して」 | `RESTORE ○` |
| 「（項目の中の 2 字以上の語）をやめて」で、合う項目が 1 つだけ | `DROP`（その項目） |
| **足す:** 上の型を「、」か「。」でつないだ 2〜3 個（「全部保留にして、2 番だけ再開」。「再開」は戻すと読む） | 左から順に、全部 |
| どれにも合わない | 読まない（`null`）。3 へ |

日本語を正とする。英語と中国語の同じ型は、後で、同じ表に行を足す。

**対象が分からない時は、何も消さない。** 合う項目が 0 個か 2 個以上の時も、行を並べて、押すだけで選べるようにする。

> どれをやめますか？　［1 調べる］［2 書く］［3 絵を描く］［まだ決めない］

### 2.4 版が進んだ時に、残す物とやり直す物

純粋な関数 `impactOf(前の版, 次の版, 工程)` が決める（手本は `reviseComposition` と、AMC の見直しの影響の計算。考え方は [12-29 の設計書の 9.2](eve-design-architecture-20261229.md)）。返すのは、工程ごとの `'keep'`（残す）・`'recheck'`（未確認に戻す）・`'stop'`（止める）である。

1. 工程が読む項目（`reads`）のうち、やめた項目だけを読む工程は `stop`。終わっていれば、成果は残したまま、使わない印を付ける。
2. 文が変わった項目・足した項目・戻した項目を読む工程と、その工程の成果を受け取る下流の工程は `recheck`。
3. ほかは `keep`。終わった成果は残し、やり直さない。
4. `reads` が無い工程は、全部の項目を読むと扱う。ただし、`DROP` だけの変更では、終わった工程を `keep` にする（やめた分が余るだけで、残りの成果は使える）。
5. `recheck` の工程は、`steps[].passed` を偽に戻す。`status` が `review` だった時は `active` に戻す。

- 組み合わせの仕事（`templateId` が `composition`）は、今ある `reviseComposition` が決める。`impactOf` は使わない。
- やめた行の、動いている工程には、止める合図を出す（3 章）。
- **古い版のために動いていた工程の結果が、後から届いた時**は、`request.late` に残し、今の版の成果にしない。今の `PATCH` は、`revision` が合わない書き込みを 409 で断る。`PATCH` の本文に、`command` と並べて、あっても無くてもよい `requestVersion` と `result` を足す（2.5）。`requestVersion` が今の依頼の版より小さい時だけ、断らずに `late` へ入れ、200 と `late: true` を返す。この確かめは、`revision` の確かめより先に行う。
- 外へ出た操作は、版が進んでも、やり直さない。起きた事として残し、照らす（4 章）。
- 版が進んでも、前の版で認めた許しと予算を、広げない。広がる変更（宛先が増える、費用が増える）は、差分を出して、本人の確認を取る（02 の 7 章の 2）。

### 2.5 版の変更を書く入口

今の `PATCH /api/work-jobs`（`app/api/work-jobs/route.ts` の `PATCH`）は、`objectInput` で `jobId`・`revision`・`command` だけを受け、知らない欄があれば断る。この同じ入口に、欄を足す。新しい道は作らない。**本文の形は、次の 3 つだけである。** 2 つを混ぜた本文は、受け付けない（`work_change_mixed`。400）。

| 本文 | 意味 |
| --- | --- |
| `{ jobId, revision, command, requestVersion?, result?, holder? }` | 今ある記録の命令。足した 3 つは、あっても無くてもよい。無い時は、今のまま |
| `{ jobId, change }` | 依頼の版の変更。`revision` は送らない（`baseVersion` で見る） |
| `{ jobId, take }` | 担当の端末の交代（5 章） |

`change`・`requestVersion`・`result` を受けるのは、10 章の順 3 から。`holder` と `take` を受けるのは、順 6 からである。順 6 が入るまで、この 2 つは、今の `objectInput` が知らない欄として断る。

- 今の `command` は、結果の文を持たない（`parseWorkCommand` の `record` は、工程・道具・結果の種類・時間だけ）。だから、文は `command` の中ではなく、隣の `result: { text: string }` で運ぶ。2,000 字まで。超えたら `work_change_bad`（400）。
- `late` に残す時、`text` は `result.text`（無ければ空の文字）。`sha256` は、`command` から `id` を除いた物の JSON と、`result.text` を、改行でつないだ物の照合値である。同じ `sha256` がもう `late` にあれば、足さない。
- `late` に入れない時（ふつうに記録できた時）、`result` は読まずに捨てる。今ある記録の動きは変えない。

```ts
type WorkChange = { baseVersion: number; ops: ChangeOp[]; from?: 'web' | 'telegram' | 'mac' | 'phone' }   // 本文の change。ops は 10 個まで
```

| ファイル | 新しく作る／変える | 関数（引数 → 返す物） |
| --- | --- | --- |
| `lib/work-change.ts` | 新しく作る（純粋。通信なし） | `applyChange(items, ops)` → `{ items, changed, empty }`（`empty` は 2.2）。`readChangeWords(text, items)` → `{ ops: ChangeOp[], choose?: number[] }` か `null`（`choose` は、並べて選んでもらう行の番号。無い時は、並べない）。`requestFromJob(job)` → `Promise<WorkRequest>`。`nextRequest(request, change, at)` → `Promise<WorkRequest \| 'same'>`。上限を超えたら `work_change_bad`・`work_change_full` を投げる。`impactOf(before, after, steps)` → 工程ごとの 3 つの語。型と、上限の数 `WORK_CHANGE_LIMITS`（`{ text: 400, items: 30, itemChars: 1000, ops: 10, history: 50, late: 20, lateChars: 2000, tries: 3 }`） |
| `lib/work-change-server.ts` | 新しく作る | `applyWorkChange(owner, jobId, change, deps)` → `{ job }` か `{ code, job }`。`deps` は `{ store: workStore, now, open, from }` |
| `app/api/work-jobs/route.ts` | 変える（`PATCH` と `failure`） | `PATCH` は、本文に `change` がある時だけ `applyWorkChange` を呼ぶ。`requestVersion`・`result`（順 3）と、`holder`・`take`（順 6）も、ここで読む（2.5・5 章）。`failure` は、`WorkError` に `code` があれば返す |
| `lib/workflow.ts` | 変える | `WorkJob` に `request?`。`WorkError` の 3 番目の引数に、あっても無くてもよい `code` |
| `lib/eve-telegram.ts` | 変える（作る順の 7） | 札の 1 通への返信を `readChangeWords` で操作に直し、`applyWorkChange` を呼ぶ |

`applyWorkChange` の手順:

1. 設定 `EVE_WORK_CONTINUE` が、その人に開いていなければ、何も変えず `work_change_closed`。
2. `store.get(owner, jobId)`。無ければ 404。`PATCH` が今断っている仕事（`sky-citation-agent`・`amc`・`amcGoal` のある物）と、`applyWorkCommand` が「専用の画面から」と断る `templateId` は、`work_change_unsupported`。終わった仕事（`completed`・`cancelled`）は `work_change_finished`。
3. `request` が無ければ `requestFromJob(job)`。
4. `change.baseVersion` が今の版と違えば、何も変えず、今の仕事を付けて `work_change_stale`（409）。画面は「依頼が先に変わっています」と見せ、今の版を出す。
5. `nextRequest`。中身が変わらない時は、版を進めず、今の仕事を返す（200）。
6. `impactOf` で工程を直し、`revision` を 1 進め、`store.update(owner, next, job.revision)` を呼ぶ。
7. 更新が 0 件なら、読み直して 2 から。3 回まで。依頼の版が同じなら、続けて書ける（進み具合の保存で `revision` だけが進んだ時は、断らない）。3 回とも負けたら `work_change_busy`。

- `request` は、`work_jobs` の `payload`（仕事の全体を入れた JSON）の中に持つ。表も列も足さない。
- 1 回の `change` で、依頼の版は 1 つだけ進む。`command` だけを送る今の道は変えない。
- 画面は `PATCH` から、Telegram の受信はサーバーの中から、同じ `applyWorkChange` を呼ぶ。Telegram の受信は、今ある結び付け（`eve_telegram_links`）で分かる本人の名義で呼ぶ。結び付けが無い時は、何も変えない。
- **`from`（どの入口から）は、送る側の申告である。** サーバーは確かめない。`history` に残して見せるためだけに使い、許しや権限の判断には使わない。無い時は `'unknown'`。Telegram の受信から呼ぶ時は、サーバーが `'telegram'` を入れる。

## 3. 止める（2 つの軸を分ける）

本人の意思と、外で起きた事は、別の軸である。1 つの状態に入れない。`ContinueView` の `stopWanted` と `outside` が、この 2 つの軸である。

| | 外へは出ていない | 外へ出た | 出たかどうか分からない |
| --- | --- | --- | --- |
| **止めたいと言った** | 停止済み（出す前にやめた） | 停止確認中 → 相手の取消を頼み、完了と取消を別々に照らす | 停止確認中。結果を確認中の一覧にも出す |
| **止めたいと言っていない** | 待機 | 実行中 | 結果を確認中 |

- 止める合図の後は、新しい工程を始めない。
- 止めた後に届いた返事を、新しい成果として自動で採らない。「止めた後に届いた結果」として見せ、本人が選べる（02 の 8.1）。
- Noah の「頼む」の `stopped` は、表の語を変えない。見せる時に、「相手を呼んだ回数（`tool_calls`）が 1 以上か」で 2 つに分ける（1 章の対応の表）。

## 4. 外へ出る操作（2 回起こさない）

### 4.1 出す前に、2 つの印を順に付ける

手本は「続けて任せる」の作りである（準備中と、送ったかもしれない、を分けている）。

| 印 | 意味 | 失敗した時 |
| --- | --- | --- |
| 準備中 | まだ外へ出していない | 待ちへ戻せる。やり直せる |
| 送ったかもしれない | 外へ出す直前に書く | 戻さない。結果が分からない時は、照らす |

印が 1 つだけだと、準備中に止まっただけの操作まで「分からない」になり、本人に無駄な確認が増える。**応募では、この 2 つの印は、もう見分けられる。** 手の記録の `claimed` が「準備中」で、箱（`noah_hand_dispatches`）から**渡した**事が「送ったかもしれない」である。今は、この違いを使っていない。4.4 で使う。

### 4.2 同じ操作かを見分ける鍵は 2 つ

1. **同じ押し**を防ぐ鍵: 本人・仕事・工程・操作の番号（02 の 8.1）。試し直しで変わるのは、試行の番号だけ。
2. **同じ相手・同じ対象**を防ぐ鍵: 本人・手・宛先・対象（今の手の記録 `noah_hand_calls` の索引 `noah_hand_calls_target`）。端末が替わって番号が作り直されても、こちらが効く。

外へ出る操作は、新しい表を作らず、今ある手の記録に、出す前に書く（[Eve のクラウド作業環境の 4 章](Eve-Cloud-Workspace.md)の決まり）。送信箱・A2A・SNS は、それぞれの今の記録のまま。

### 4.3 結果が分からない操作の行き先

**聞く順番は、記録 → 端末 → 相手 → 本人である。** 前の 3 つで分かる時は、本人に聞かない。見つからないだけでは、「出ていない」と決めない。

| 経路 | 聞かずに確かめる道（今ある物） | 本人に聞くのは | 足す物 |
| --- | --- | --- | --- |
| 送信箱 | `reconcile`（`lib/noah-outbox.ts`）が、同じ受付の番号で相手に聞く | 聞かない | 見せ方だけ |
| A2A の委任 | `listForReconciliation` で選び、`reconcileRemoteTask` で写す（`lib/a2a-delegation-store.ts`）。相手の仕事の番号がある物だけ | 相手の番号が無い `indeterminate` | 一覧へ出す |
| SNS の投稿 | つなぎ役に `confirm` がある時、`checking` の間、読むだけで確かめる（`lib/noah-sns-posts.ts`） | `unconfirmed` になった時 | 一覧へ出す |
| 返信と納品 | 3 回まで確かめる。「無い」が 2 回続いた時は、送り直さず、本人が送る一覧へ回す（`lib/noah-hands-after-api.ts`） | 3 回確かめても分からない時 | 一覧へ出す。「出ていない」なら、本人が相手の画面で送る（4.4 の表） |
| 登録を始める手 | 登録の入口に状況を聞く（`lib/noah-registration-after.ts`）。頼み直しも、もうある | 聞かない | 無し |
| 応募 | 今は無い。箱の行と、本人の Mac の控えに答えがある | 下の 2 つで分からない時 | 4.4 |
| Noah の「頼む」、続けて任せるの出来事、遠隔の文章生成 | 無い | いつも | 一覧へ出す。出し直しは、別の依頼として、本人が始める |
| Telegram の相談 | 保存できた返事だけ、`/last` で読める | — | 7 章。一覧には出さない（24 時間で消える相談なので） |

### 4.4 応募の出し直し（新しい行を足す）

**元の行は、`unknown` のまま残す。** 分からなかったという事実を書き換えない。出し直しは、新しい行を足す。今ある trigger と索引は、1 字も変えない。

**成り立つかを、コードで確かめた結果**（2027-01-02）:

| 止めている所 | 元の対象と同じ鍵だと | 出し直しの鍵（`<元の鍵>~r1`）だと |
| --- | --- | --- |
| 一意の索引 `noah_hand_calls_target` と trigger `noah_hand_calls_unique_ignore`（`drizzle/0094_noah_hands.sql`） | 入らない | 鍵が違うので、入る |
| 応募の鍵 `noah_hand_applications`（主キーは本人・売り場・募集の番号。`drizzle/0140_noah_hand_applications.sql`） | 入らない | `applicationKey`（`lib/noah-hand-applications.ts`）は、最初の `_` より後ろを番号にする。`coconala_100~r1` は `100~r1` になり、入る |
| 本人の Mac へ渡す箱 `noah_hand_dispatches` と、案を比べる表 `noah_proposal_scorings`（どちらも主キーは `call_id`） | 入らない | 新しい行は `call_id` が新しいので、入る |
| 本人の Mac の控え（`jobs.mjs` の `reserve`。同じ対象に `unknown` があると止める） | 止まる | **止まる。** サーバーの鍵とは別の控えなので、鍵を替えても通らない。下の「Mac の道具」で、本人の答えを渡す時だけ通る |

印に `~` を使う理由: 募集の番号は `coconala_` か `crowdworks_` と数字だけ（`VENUE_ROWS` の `posting`）、登録先は英小文字・数字・`_`・`-`（`HAND_DESTINATION`）、返信と納品は `番号:m:文の番号`・`番号:v:版`（`AFTER_MESSAGE`）である。`~` は、どれにも出てこない。印は 3 字（`~r1`）なので、元の鍵が 117 字を超える時だけ、上限 120 に当たる。今の募集の番号は 23 字までなので、当たらない。当たる時は、出し直しを出さない。

**出し直せるのは、応募（`earn.proposal.send`）だけ。** ほかの手は、次の理由で、本人が相手の画面で送る。

| 手 | 出し直しを作らない理由 | 代わりの道 |
| --- | --- | --- |
| 返信・納品 | 1 件の表 `noah_hand_after_items` に、別の一意の索引（本人・種類・売り場・受注・番号）がある。出し直しの行を足しても、1 件が入らない | 本人が「出ていない」と答えたら、今ある `toOwner(callId, ['unknown'], 'owner_absent')` で、「あなたが送る」一覧へ回す。文は、期限の内なら残っている。理由の印 `owner_absent` を足す。文がもう無い時（`toOwner` が `false`）は、答えだけを残し、「文は残っていません。相手の画面で、書いて送ってください。」と出す |
| 登録 | 今ある頼み直し（同じ行の、次の回。`registrationAttemptId`）がある。行を 2 つにすると、売り場の状態を二重に読む | 今のまま |

**足す migration（`<次の番号>_work_owner_confirmations.sql`。`drizzle/` と `drizzle-main/` の両方に、同じ中身で置く。`<次の番号>` は、PR を出す時の main の最後の次。今の最後は `0153`）。** 足すのは、新しい表 1 つと、今ある表への trigger 2 つである。新しい表には、守りの trigger も 4 つ付ける（置き換えさせない・消させない・1 回だけ使う・記録からの答えは本当の時だけ）。

```sql
-- 仕事の続き: 結果が分からない操作への答え（本人・端末・記録）と、応募の出し直しの守り（作業票 474。docs/services/work-continue-20270101.md の 4.4）。
-- 表を 1 つと、trigger を足すだけ。今ある表・列・行・索引・trigger は変えない。何も入っていない DB に 2 回流しても、定義は変わらない。
-- 応募の文・相手の名前は置かない。
-- 本番 D1 への適用は、AGENTS.md §6 の「足す migration」の手順で行う。設定（EVE_WORK_CONTINUE・NOAH_HAND_REISSUE）は閉じたまま。

-- 答え。no は入った順（いちばん大きい物が、今の答え）。record_id は、経路の今の記録の番号（手の呼び出しなら noah_hand_calls.id）。
-- again は、本人が「もう一度出す」も選んだか。used_at・used_by は、出し直しの行が入った時に、下の trigger が 1 回だけ書く。
CREATE TABLE IF NOT EXISTS work_owner_confirmations (
  no INTEGER PRIMARY KEY NOT NULL,
  id TEXT NOT NULL UNIQUE CHECK (length(id) = 36),
  owner_id TEXT NOT NULL CHECK (length(owner_id) BETWEEN 1 AND 200),
  route TEXT NOT NULL CHECK (length(route) BETWEEN 1 AND 40),
  record_id TEXT NOT NULL CHECK (length(record_id) BETWEEN 1 AND 200),
  answer TEXT NOT NULL CHECK (answer IN ('appeared', 'absent', 'unsure')),
  again INTEGER NOT NULL DEFAULT 0 CHECK (again IN (0, 1)),
  source TEXT NOT NULL CHECK (source IN ('owner', 'device', 'record')),
  created_at INTEGER NOT NULL,
  used_at INTEGER,
  used_by TEXT CHECK (used_by IS NULL OR length(used_by) = 36),
  CHECK (again = 0 OR (answer = 'absent' AND route = 'hand')),
  CHECK ((used_at IS NULL) = (used_by IS NULL)),
  CHECK (used_at IS NULL OR again = 1)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS work_owner_confirmations_record ON work_owner_confirmations(owner_id, route, record_id, no);
--> statement-breakpoint
-- 新しい表の守り 1: REPLACE で、前の答えを消させない。
CREATE TRIGGER IF NOT EXISTS work_owner_confirmations_no_replace BEFORE INSERT ON work_owner_confirmations
WHEN EXISTS (SELECT 1 FROM work_owner_confirmations w WHERE w.id = NEW.id OR w.no = NEW.no)
BEGIN
  SELECT RAISE(ABORT, 'work_owner_confirmations rows cannot be replaced');
END;
--> statement-breakpoint
-- 新しい表の守り 2: 消せない。
CREATE TRIGGER IF NOT EXISTS work_owner_confirmations_no_delete BEFORE DELETE ON work_owner_confirmations
BEGIN
  SELECT RAISE(ABORT, 'work_owner_confirmations is append-only');
END;
--> statement-breakpoint
-- 新しい表の守り 3: 書き換えてよいのは、使った時刻と、使った行の番号だけ。1 回だけ。
CREATE TRIGGER IF NOT EXISTS work_owner_confirmations_use_once BEFORE UPDATE ON work_owner_confirmations
WHEN OLD.used_at IS NOT NULL OR NEW.used_at IS NULL OR NEW.no IS NOT OLD.no OR NEW.id IS NOT OLD.id OR NEW.owner_id IS NOT OLD.owner_id
  OR NEW.route IS NOT OLD.route OR NEW.record_id IS NOT OLD.record_id OR NEW.answer IS NOT OLD.answer OR NEW.again IS NOT OLD.again
  OR NEW.source IS NOT OLD.source OR NEW.created_at IS NOT OLD.created_at
BEGIN
  SELECT RAISE(ABORT, 'work_owner_confirmations are used once');
END;
--> statement-breakpoint
-- 新しい表の守り 4: 「記録から分かる」（record）の答えは、外へ渡していない応募の unknown の行にだけ付けられる。
-- 渡していない: 箱に行が無い。または、本人のパソコンへ渡す箱の行が、渡す前（taken_at が空）に閉じた。本人が自分で送る箱（device_id が空）は、入れない。
CREATE TRIGGER IF NOT EXISTS work_owner_confirmations_record_true BEFORE INSERT ON work_owner_confirmations
WHEN NEW.source = 'record' AND (NEW.route <> 'hand'
  OR NOT EXISTS (SELECT 1 FROM noah_hand_calls c WHERE c.id = NEW.record_id AND c.owner_id = NEW.owner_id AND c.hand = 'earn.proposal.send' AND c.state = 'unknown')
  OR EXISTS (SELECT 1 FROM noah_hand_dispatches d WHERE d.call_id = NEW.record_id
    AND NOT (d.state = 'expired' AND d.taken_at IS NULL AND d.device_id IS NOT NULL)))
BEGIN
  SELECT RAISE(ABORT, 'a record answer needs an unknown call that never left');
END;
--> statement-breakpoint
-- 今ある表に足す trigger 1: 出し直しの印（~）が付いた対象の行は、1 つ前の行が unknown で、それを指すいちばん新しい答えが
-- 「出ていない・もう一度出す・まだ使っていない」の時だけ入る。動かさなかった行（skipped）と、印の無い行は、今までのまま。
CREATE TRIGGER IF NOT EXISTS noah_hand_calls_reissue_guard BEFORE INSERT ON noah_hand_calls
WHEN NEW.target_key IS NOT NULL AND instr(NEW.target_key, '~') > 0 AND NEW.state <> 'skipped' AND NOT EXISTS (
  SELECT 1 FROM noah_hand_calls p JOIN work_owner_confirmations w ON w.owner_id = p.owner_id AND w.route = 'hand' AND w.record_id = p.id
  WHERE NEW.hand = 'earn.proposal.send' AND NEW.state = 'claimed'
    AND NEW.target_key GLOB '?*~r[1-9]' AND instr(NEW.target_key, '~') = length(NEW.target_key) - 2
    AND p.owner_id = NEW.owner_id AND p.hand = NEW.hand AND p.destination = NEW.destination AND p.state = 'unknown'
    AND p.target_key = CASE WHEN substr(NEW.target_key, -1) = '1' THEN substr(NEW.target_key, 1, length(NEW.target_key) - 3)
      ELSE substr(NEW.target_key, 1, length(NEW.target_key) - 1) || (CAST(substr(NEW.target_key, -1) AS INTEGER) - 1) END
    AND w.answer = 'absent' AND w.again = 1 AND w.used_at IS NULL
    AND NOT EXISTS (SELECT 1 FROM work_owner_confirmations n WHERE n.owner_id = w.owner_id AND n.route = w.route AND n.record_id = w.record_id AND n.no > w.no))
BEGIN
  SELECT RAISE(ABORT, 'noah_hand_calls reissue needs an unused confirmation');
END;
--> statement-breakpoint
-- 今ある表に足す trigger 2: 出し直しの行が入った時に、その答えへ、使った時刻と、使った行の番号を書く（同じ 1 つの文の中）。
CREATE TRIGGER IF NOT EXISTS noah_hand_calls_reissue_used AFTER INSERT ON noah_hand_calls
WHEN NEW.target_key IS NOT NULL AND instr(NEW.target_key, '~') > 0 AND NEW.state <> 'skipped'
BEGIN
  UPDATE work_owner_confirmations SET used_at = NEW.created_at, used_by = NEW.id
  WHERE route = 'hand' AND owner_id = NEW.owner_id AND answer = 'absent' AND again = 1 AND used_at IS NULL
    AND no = (SELECT max(n.no) FROM work_owner_confirmations n WHERE n.route = 'hand' AND n.owner_id = NEW.owner_id AND n.record_id = work_owner_confirmations.record_id)
    AND record_id = (SELECT p.id FROM noah_hand_calls p WHERE p.owner_id = NEW.owner_id AND p.hand = NEW.hand AND p.destination = NEW.destination AND p.state = 'unknown'
      AND p.target_key = CASE WHEN substr(NEW.target_key, -1) = '1' THEN substr(NEW.target_key, 1, length(NEW.target_key) - 3)
        ELSE substr(NEW.target_key, 1, length(NEW.target_key) - 1) || (CAST(substr(NEW.target_key, -1) AS INTEGER) - 1) END);
END;
```

- **確かめた結果**（2027-01-02。メモリの中の SQLite 3.55。今ある `0094`・`0095`・`0121`・`0140`・`0141`・`0146` を当てた後に、上の SQL と 5 章の SQL を流した。本番の D1 ではない）: 2 回流しても、定義は同じ。今ある表・索引・trigger の定義は、1 字も変わらない。答えが無い・「もう一度」を選んでいない・「わからない」・後から「出ている」に変わった・使い終わった・別の本人・別の相手・返信の手・1 回目を飛ばした `~r2`・二重の印、のどれでも、行は入らない。「出ていない・もう一度出す」の時だけ 1 回入り、使った時刻と行の番号が、同じ文の中で付く。`~r1` が `unknown` になった後は、新しい答えがある時だけ `~r2` が 1 つ入る。記録からの答え（`record`）は、箱に行が無い時と、渡す前に閉じた時だけ付く。渡した箱・本人が自分で送る箱・`sent` の行・別の本人の行には、付かない。D1 での流し直しは、実装する時に C33 で確かめる。
- `noah_hand_applications`・`noah_hand_dispatches`・`noah_proposal_scorings` は、表も trigger も変えない。
- 守りの trigger に当たると、文の全体が戻る。応募の鍵を足す文も、同じまとまり（`db.batch`）なので、片方だけが残る事は無い。
- 一緒に直す物（今ある migration と同じ手順）: `drizzle/meta/_journal.json` と `drizzle-main/meta/_journal.json`（`when` は、今の最後の値より大きくする）、`db/schema.ts`、`data/database-status.json`、`tests/database-status.test.mjs` と `tests/migration-union.test.mjs` の一覧（今ある行は変えない）。確かめは `npm run schema:check`・`npm run database:check`。
- 本番の D1 へは、`AGENTS.md` §6 の「足す migration」の 4 つの条件で当てる。**その都度の許可は要らない**（2026-12-11 の本人決定）。当てても、設定は閉じたままである。

**答えの型と、だれが書くか。**

| `source` | だれの答えか | いつ書くか | `again` |
| --- | --- | --- | --- |
| `record` | 記録から分かる | 応募の行が `unknown` で、だれにも渡していない（下の「記録から分かる条件」）。手を動かす役が、回の初めに書く（`confirmNotBoxed`） | 1 |
| `device` | 本人の Mac の控え | `unknown` と決まった後に、Mac が遅れて「送った」「送る前に止まった」を報告した時（今の `report` は 409 を返して、答えを捨てている）。「送った」なら `appeared`、「送る前に止まった」なら `absent`。「分からない」なら `unsure`（Mac も知らないので、待たずに本人に聞ける。4.5） | `absent` の時だけ 1 |
| `owner` | 本人 | 一覧で押した時 | 「もう一度出す」を選んだ時だけ 1 |

いちばん新しい答え（`no` が最大）が、今の答えである。本人が「出ていない」と押した後に、Mac が「送った」と言ってきた時は、`appeared` が新しくなるので、まだ出していない出し直しは止まる（trigger が止める）。

**記録から分かる条件。** 応募を外へ出す道は、箱だけである。箱の行が入るのは、手の記録が `claimed` の時だけである（`lib/noah-hands-dispatch.ts` の `add`）。だから、`unknown` になった後に、箱へ入る事は無い。次のどちらかの時、外へは出ていない。

1. 箱に行が無い。
2. 箱の行が `expired` で、`taken_at` が空で、`device_id` がある。**パソコンへ渡す所は、`state` を `taken` にする 1 つの UPDATE（`take`）だけで、その文が必ず `taken_at` を書く。** 表の CHECK も、`taken` の行に `taken_at` が無い事を許さない。だから、`taken_at` が空なら、だれにも渡していない。

`device_id` が無い行（本人が自分で開いて送る箱）は、2 に入れない。本人が開いて、もう送ったかもしれないからである。

`confirmNotBoxed` は、1 つの `INSERT … SELECT` で足す。条件は、`hand` が `earn.proposal.send`、`state` が `unknown`、上の 1 か 2、そして**その行への答えが、まだ 1 つも無い事**である。本人の答えを上書きせず、回ごとに行を増やさない。`noah_hand_dispatches` が無い DB では、何も足さず 0 を返す。出来事（`enqueue`）は足さない。同じ回の文に 1 行が入るからである。

**箱を通らない送り方が、後で足された時の守り。** 売り場の表には、もう `api`・`api-confirm` の送り方がある。今は `handDispatchRoute` が、どちらも本人の箱へ倒している。クラウドから直に送る役が足されると、「箱に行が無ければ出ていない」は、本当でなくなる。だから、`HandExecutor`（`lib/noah-hands-runner.ts`）に、あっても無くてもよい印 `viaBox?: true` を足す（今ある `bound` と同じ形）。付けるのは、`createProposalDispatchExecutor` が返す役と、それだけを使う採点の役（`proposalExecutor`）である。組み立て（`lib/noah-hands-server.ts`）は、`earn.proposal.send` の役に `viaBox` がある時だけ、`confirmNotBoxed` を動かす。無ければ、足す行は 0 で、本人に聞く（C52）。

**出し直しの手順。**

1. 答え（`absent`・`again` が 1）を足す。`owner` と `device` の時は、同時に、その Agent を起こす出来事を 1 つ足す（今ある `engine.enqueue`。`source` は `owner_reply`、鍵は `reissue:<答えの id>`。文は「この募集への応募は、出ていないと確かめました（<募集の番号>）。同じ募集へ、もう一度だけ応募できます。」）。
2. Agent が動く回の文に、1 行を足す（`createNoahHandsRunner` の `prepare`。「もう一度だけ応募してよい募集 <番号>、<番号>」）。空の時は足さない。出来事を読み落としても、次の回に見える。`prepare` の順は、`staleToUnknown` → `reissue.confirm` → `reissue.ready`。
3. Agent が、同じ募集へ `use: earn.proposal.send` を書く。Agent は、ふつうの募集の番号だけを書く。印は、知らなくてよい（形の検査が `~` を断る）。
4. 手を動かす役（`act`）が、`handIssueTarget` で、使う鍵を決める。いちばん新しい行が `unknown` で、使っていない「出ていない・もう一度出す」があれば、次の印（`~r1`、その次は `~r2`）を付ける。無ければ、いちばん新しい行の鍵と状態を返し、門は今のとおり `already` で止める。`skipped` の行は、「いちばん新しい行」に数えない。
5. 門（`handGate`）・委任状・ブレーキ・相手の決まり・数の上限・任せ方を、ふつうの応募と同じに、もう一度全部通す。**どの門も、出し直しだからといって、ゆるめない。** 任せ方が「たずねる」の人には、ふつうの応募と同じに聞く。
6. `claim` が、印の付いた鍵で行を足す。trigger が、答えに「使った時刻」を書く。`claim` が `false` で、読み直すと `reissueOf` が無くなっていた時（答えが変わった、先に使われた）の理由は `already`。
7. 箱・採点・報告は、新しい `call_id` で、ふつうの応募と同じに流れる。
8. また `unknown` になったら、その行（`~r1`）が新しい「分からない 1 件」になる。答えは、もう一度要る。**出し直しは 2 回まで**（候補。`HAND_REISSUE.max`）。

数の上限に当たった時（始めの 7 日は 1 つの売り場で 24 時間に 1 件）は、行が入らないので、答えは使われない。次の回に、2 の行でまた見える。募集を読んでから 14 日を過ぎた時は、今のとおり `not_read` で止まる。

**もう箱に入った出し直しを、止める。** trigger が答えを見るのは、行が入る時だけである。出し直しの行が箱で待っている間に、元の応募が「出ている」と分かる事がある。だから、`take` と `ownerWaiting` は、出し直しの行について、1 つ前の行のいちばん新しい答えを読む。`appeared` なら、渡さず・並べず、`waiting` の行を、今ある `close` で `failed` にして閉じる（C51）。渡す文（`take` の UPDATE）の条件にも、同じ物を入れる。読んでから渡すまでの間に、答えが変わるためである。

**Mac の道具（`toolkits/noah-coconala/dove.mjs`）に足す事。** Mac の控えは、同じ対象に `unknown` があると、次の応募を止める。この止め方は変えない。サーバーが持つ本人の答えを渡し、今ある `reconcile(id, 'not-sent')` を Mac の中で呼ぶ。

- `take` の返事に、出し直しの時だけ `reissueOf`（1 つ前の行の `call_id`）を足す。`action` と `sha256` の中には入れない（照合値が変わるため）。
- 新しい道具は、`take` と `report` に見出し `X-Noah-Dove: 2` を付ける。古いサーバーは、知らない見出しを読まないので、そのまま動く。
- 受け取った道具は、送る前に、`reissueOf` の控えを見る。見る所は、`dove-pending.json` を書き、STOP を見た後、`store.run` の前である。

| 前の控え | する事 |
| --- | --- |
| `unknown` | `reconcile(reissueOf, 'not-sent')` を呼んでから送る。`reconcile` が投げたら、送らずに `failed` を報告する |
| `completed`・`owner_confirmed` | 送らない（前の応募が出ている）。**先に `dove-pending.json` を `{ callId, result: 'sent' }` に書き直してから**、「送った」と報告する |
| 無い・`blocked` | そのまま送る |
| `preparing`・`sending` | 送らずに `failed` を報告する |

- `doveOnce` の初めで `dove-pending.json` を読む時、`result` があれば、`settled` より先にそれを報告する。新しい番号は `receipts.sqlite` に無い。書いておかないと、報告が通信で失敗した次の回に、`settled` が「送っていない」と答えてしまう（C53）。
- サーバーは、見出しの無い道具には、`source` が `owner` の出し直しを渡さない（箱に待たせる。`take` の中の今ある「待たせる」と同じ扱い）。渡しても、古い道具は送らずに止まるので、2 回出る事は無い。箱で 6 時間待っても渡らなければ、今の決まりのとおり、送らずに閉じる（`failed`）。「分からない」ではないので、その後の出し直しは無い。本人が送りたい時は、売り場の画面から送る。だから、`NOAH_HAND_REISSUE` は、Mac の道具を新しくした後に開ける。
- サーバーの口の形: `take(device, now, registered, { reissue: boolean })`。`reissue` は、見出しが `2` の時だけ真。返す `job` に、あっても無くてもよい `reissueOf?: string` を足す。渡したままの行（`held`）をもう一度渡す時も、同じ決まりを当てる。

**関数と置き場所。**

| ファイル | 新しく作る／変える | 中身 |
| --- | --- | --- |
| `lib/noah-hand-reissue.ts` | 新しく作る | 定数 `HAND_REISSUE`（設定 `NOAH_HAND_REISSUE` とは別の物。`{ mark: '~r', max: 2, hands: ['earn.proposal.send'] }`）。`handReissueKey(targetKey, n)` → 鍵か `null`（回数の上限・長さの上限を超えた時）。`handTargetBase(targetKey)` → 印を外した鍵（**印を外す関数は、これ 1 つだけ**）。`handIssueTarget(db, owner, hand, target)` → `{ targetKey, previous, reissueOf }`。`confirmNotBoxed(db, owner, now)` → 足した数。`reissueReady(db, owner, agentId)` → 募集の番号の一覧 |
| `lib/work-confirmations.ts` | 新しく作る | `addConfirmation(db, { ownerId, route, recordId, answer, again, source, now })`、`latestConfirmations(db, owner, route, ids)`。表が無い時は「無い」と答える |
| `lib/noah-hands-runner.ts` | 変える | 下の `reissue` の口と、`HandExecutor` の `viaBox`。`prepare` に 1 行。`act` で、`handTarget` の後に `deps.reissue?.issue(…)` を呼び、返った鍵を `previous`・`application`・`claim`・負けた後の読み直しに使う。`deps.reissue` が無い時は、今のまま |
| `lib/noah-hands-store.ts` | 変える | `claim` は、守りの trigger の誤り（`reissue needs an unused confirmation`）を受けたら、投げずに `false` を返す。`application` は、印の付いた鍵も受ける（今の引数のまま通る） |
| `lib/noah-hands-after-store.ts` | 変える | `proposalSent` は、元の鍵と、`~r1`・`~r2` の 3 つのどれかが `sent` なら真。これは設定に関係なく、いつも見る（出し直して受注した仕事の、返信と納品が止まらないため） |
| `lib/noah-hands-dispatch.ts` | 変える | `report` は、行がもう `unknown` の時に、遅れた答えを `device` で足す（返事は今のまま）。足すのは、箱が `expired` の行だけで、同じ答えがもうあれば足さない。`take` は `reissueOf` を返す。`take` と `ownerWaiting` は、1 つ前の行の `appeared` を見る。`createProposalDispatchExecutor` が返す役に `viaBox: true` を付ける。`noahHandDispatchSettled` の出来事の `target` は `handTargetBase` を通す |
| `lib/noah-hands-api.ts`・`lib/noah-hands-runner.ts` の `handResultText` | 変える | 見せる `target` と、Agent へ返す `target` は `handTargetBase` を通す。本人と Agent に、印を見せない |
| `lib/noah-hands-server.ts` | 変える | 設定 `NOAH_HAND_REISSUE` が開いている人にだけ、`deps.reissue` を働かせる（口の中で、本人ごとに見る。閉じている人には、`confirm` は 0、`ready` は空、`issue` は元の鍵と今の状態を返す）。採点の役にも `viaBox` を付ける |
| `lib/noah-hands-after.ts`・`lib/noah-hands-after-api.ts`・`components/noah-hands-after.tsx` | 変える | 理由の印 `owner_absent` を、`AfterWhy` と `AFTER_WHYS`、`WHY_GROUP`（組は `failed`）、`WHY_TEXT`（文は 12 章）の 4 か所に足す |
| `toolkits/noah-coconala/dove.mjs` | 変える | 上の「Mac の道具」 |

```ts
// NoahHandsRunnerDeps に足す。無い時は、今のまま動く
reissue?: {
  confirm(owner: string, now: number): Promise<number>          // confirmNotBoxed。足した数
  ready(owner: string, agentId: string): Promise<string[]>      // reissueReady。募集の番号（印は外す）
  issue(owner: string, hand: HandName, target: { destination: string; targetKey: string }):
    Promise<{ targetKey: string; previous: HandCallState | null; reissueOf: string | null }>   // handIssueTarget
}
```

**元の行を見て動く所が、出し直しの行をどう扱うか。**

- 「同じ対象に前の行がある」（門の 6 番）: `handIssueTarget` が返す鍵で見る。設定が閉じている時は、元の鍵で見るので、今のとおり止まる。
- 害の合図（`streak`）: 行を別々に数える。`unknown` が続けば、今のとおりブレーキが掛かる。掛かっている間は、出し直しも出ない。
- 1 日の数（`counts`・`applicationUse`）: 元の行も出し直しの行も数える。多めに数える側に倒す。
- 同じ募集に応募できる人数（3 人）: 元の鍵の行で、もう 1 人と数えてある。出し直しで、人数は増えない。
- `staleToUnknown`: 出し直しの行も、ふつうの行と同じに扱う。
- `/api/noah/hands` の「結果が分からない応募」の数: 今のまま（起きた事の数）。まだ答えていない数は、4.5 の一覧で出す。

### 4.5 本人の一覧（結果が分からない操作）

置き場所は、`/noah/activity` のいちばん上（`components/noah-work-page.tsx` の、`NoahWorldImpact` の前。`results` でない時だけ）。新しい部品 `components/noah-unsettled.tsx`。0 件の時と、設定が閉の時は、HTML に何も足さない。

> **結果が分からない操作が 1 件あります**
>
> 12 月 31 日 14:02　応募の送信（ココナラの公開の募集）。送る直前に通信が切れました。
>
> 売り場の画面に、応募が出ていますか？　［売り場の画面を開く］
>
> ［出ている］　［出ていない。もう一度出す］　［出ていない。もう出さない］　［わからない］

Mac が答えを持っているかもしれない間は、聞かない。

> 12 月 31 日 14:02　応募の送信。**あなたの Mac がつながれば、自動で確かめます。**　［今、自分で答える］

- **1 件に、押すのは 1 回。** 「出ていない」と「もう一度出す」を、別の問いにしない。
- Mac を待つのは、**箱が `expired` で `taken_at` があり（渡した後に、Mac から連絡が無い）、`unknown` になってから 24 時間以内**の時だけである（候補。`WORK_UNSETTLED.askAfterMs`）。過ぎたら、上の 4 つの押す所を出す。箱が `done` の時（Mac が、もう「分からない」と報告した）は、待たずに、すぐ聞く。待っている間に Mac が「分からない」と報告した時（`device` の `unsure`）も、すぐ聞く。
- **外へ渡していないと記録から分かる応募は、一覧に出さない。** 4.4 の「記録から分かる条件」と同じである。設定 `NOAH_HAND_REISSUE` が閉じていても、`confirmNotBoxed` がまだ動いていなくても、本人に聞かない。
- 「もう一度出す」を出さない時: 設定 `NOAH_HAND_REISSUE` が閉・委任状が止まっている・出し直しが 2 回済んだ・応募ではない。その時は［出ていない］の 1 つにし、「売り場の画面から、あなたが送れます」と出す。
- ［わからない］を押した物は、一覧から外さず、「まだ分からない物」に畳む。もう一度は聞かない。本人が開けば、後から答えられる。
- 出すのは、30 日以内の物（候補。`WORK_UNSETTLED.listDays`）を、古い順に 20 件まで。
- 押す所は 44px 以上。色・字・余白は `DESIGN.md` の段だけ。赤は使わない（失敗ではないため）。

入口は、新しい道 `GET・POST /api/noah/unsettled`（`app/api/noah/unsettled/route.ts` → `lib/work-unsettled.ts`）。7 つの経路を 1 度に読むためである。今ある道は変えない。本人の確かめは、`/api/noah/hands` と同じ（`origin`・`OWNER_SCOPE_HEADER`・JSON だけ）。

```ts
type UnsettledItem = {
  route: 'hand' | 'after' | 'ask' | 'a2a' | 'sns' | 'remote-text' | 'standing'
  recordId: string              // その経路の記録の番号
  title: string                 // 「応募の送信」など、手の名前（文の中身は入れない）
  place: string | null          // 売り場や相手の表示名。無ければ null
  at: number                    // 出した時刻
  checkedAt: number | null      // 最後に確かめた時刻
  waiting: 'device' | null      // Mac を待っている間だけ 'device'
  url: string | null            // 確かめる画面（売り場の表の page。https だけ）
  choices: ('appeared' | 'absent' | 'absent-again' | 'unsure')[]   // 出してよい押す所
  folded: boolean               // 本人（source が owner）が「わからない」と答えた物
}
```

- `GET` → `{ open, ownerScope, items }`。`POST` → `{ route, recordId, answer: 'appeared' | 'absent' | 'absent-again' | 'unsure' }` を受け、新しい一覧を返す。
- 読む所: `hand` は `noah_hand_calls` の応募で `unknown`（次の印の行がある物と、外へ渡していないと分かる物は除く）。`after` は `noah_hand_after_items` の `unknown` で `check_after` が空の物。`ask` は `noah_asks` の `unknown` と、`tool_calls` が 1 以上の `stopped`。`a2a` は `agent_delegations` の `indeterminate` で `remote_task_id` が空の物。`sns` は `noah_sns_posts` の、`state` が `unknown` で `error_code` が `unconfirmed` の物。`remote-text` は `unreconciled`。`standing` は `noah_standing_events` の、`status` が `unknown` の物。どれも `owner` で絞る。ある表が無い時は、その経路だけ空にする。
- 答えの後に起きる事: `hand` の `absent-again` だけが、出し直しへ進む。`after` の `absent` は「あなたが送る」一覧へ回す。ほかは、答えを残し、一覧から外すだけである。**今ある表の語は変えない。お金の予約も離さない**（離すのは、今ある照合の道だけ）。

### 4.6 「もう一度」の押す所の決まり

前の操作の結果が分からない間は、「もう一度」を出さず、「結果を確かめる」を出す（押すと、4.5 の一覧のその 1 件へ行く）。それでも本人が別の依頼として送りたい時は、言い方を変える。

> ［別の依頼として送る（前の分が届いていたら、2 回になります）］

今のパッケージの実行（`lib/noah-package-run.ts`）は、結果が分からない後の「もう一度」（`noahRunRetry`）で、回の番号が進み（`noahRunAskId`）、相手には別の操作に見える。02 の 8.1「未確定の操作に別番号を振らない」と食い違う。直し方: `lib/noah-package-run-api.ts` の `retry` の所で、最後の回が `unknown` か、相手を呼んだ後の `stopped` の時は、本文に `separate: true` が無ければ 409（`outcome_unsettled`）を返す。`components/noah-package-run.tsx` は、その時だけ、上の言い方の押す所を出す。答えが `absent` の時は、`separate` が無くても通す。

**この決まりが効くのは、設定 `EVE_WORK_CONTINUE` が開いている人だけである。** 閉じている人には、409 も、新しい押す所も出さない。今の「もう一度」が、そのまま動く。`separate` の欄も、開いている人の本文だけで受ける。

## 5. 端末の交代

02 の 8.2 を、そのまま実装する。

- 足すだけの小さな表 `work_holders`。migration は `<次の番号>_work_holders.sql`。`drizzle/` と `drizzle-main/` の両方に、同じ中身で置く（`<次の番号>` は、PR を出す時の main の最後の次）。一緒に直す物は、4.4 と同じ: `drizzle/meta/_journal.json` と `drizzle-main/meta/_journal.json`（`when` は、今の最後の値より大きくする）、`db/schema.ts`、`data/database-status.json`、`tests/database-status.test.mjs` と `tests/migration-union.test.mjs` の一覧（今ある行は変えない）。確かめは `npm run schema:check`・`npm run database:check`。本番の D1 へは、`AGENTS.md` §6 の「足す migration」の 4 つの条件で当てる。

```sql
-- 仕事の、今の担当の端末と、担当の世代の番号（作業票 474。docs/services/work-continue-20270101.md の 5 章）。表を足すだけ。
-- holder は、端末の中で作った乱数の番号。端末の名前・機種・場所は置かない。世代は、進むだけで、戻らない。
CREATE TABLE IF NOT EXISTS work_holders (
  owner_id TEXT NOT NULL CHECK (length(owner_id) BETWEEN 1 AND 200),
  job_id TEXT NOT NULL CHECK (length(job_id) BETWEEN 1 AND 200),
  holder TEXT NOT NULL CHECK (length(holder) = 36),
  kind TEXT NOT NULL CHECK (kind IN ('web', 'phone', 'mac')),
  generation INTEGER NOT NULL CHECK (generation >= 1),
  taken_at INTEGER NOT NULL,
  PRIMARY KEY (owner_id, job_id)
);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS work_holders_forward BEFORE UPDATE ON work_holders
WHEN NEW.owner_id IS NOT OLD.owner_id OR NEW.job_id IS NOT OLD.job_id OR NEW.generation <> OLD.generation + 1
BEGIN
  SELECT RAISE(ABORT, 'work_holders only moves one generation forward');
END;
```

| ファイル | 新しく作る／変える | 関数（引数 → 返す物） |
| --- | --- | --- |
| `lib/work-holder.ts` | 新しく作る | `holderOf(db, owner, jobId)` → 担当か `null`。`takeHolder(db, { owner, jobId, holder, kind, expect: { holder, generation } \| null, baseVersion, now })` → `'taken'` か `'moved'` |
| `app/api/work-jobs/route.ts` の `PATCH` | 変える | 本文に、`command` と並べて、あっても無くてもよい `holder: { id, generation }`。無い時は、今のまま（担当の決まりを当てない）。原稿は `result.text` で運ぶ（2.5）。本文が `{ jobId, take: { id, kind, expect, baseVersion } }` の時は、交代 |
| `lib/work-device.ts` | 新しく作る（端末の中） | `workDeviceId()`。`localStorage` の `work-device-v1` に乱数を 1 つ。読めない時は、その画面だけの乱数 |

1. 交代は、本人の操作（別の端末で、その仕事を開いて［この端末で続ける］）を受けた時だけ。持ち主・依頼の版・今の担当・世代が全部合う時に、1 回の条件つきの更新で、担当と世代を進める。更新が 0 件なら、読み直して、今の担当を見せる。
2. 担当の行が無い仕事は、最初に［この端末で続ける］を押した端末が、世代 1 で担当になる。
3. 端末から届く書き込みは、世代と依頼の版を持つ。古い世代の書き込みは、今の版を上書きしない（`work_holder_stale`）。中身の照合値が同じなら、重ねずに 200。違う時は `request.late` に `old-holder` で残し、「2 つの案」として見せ、本人が選ぶ。
4. すでに起きた外への操作は、世代が古くても、照らす対象にする（4 章）。
5. 端末だけにある相談の履歴・本人のファイル・端末の鍵は、交代で運ばない。
6. 端末の中だけの仕事（アカウントに預けていない仕事）は、交代の対象にしない。続きを別の端末でしたい時は、本人が［アカウントに預ける］を押す。

> **この仕事は、いま Mac が担当しています**
>
> 最後に進んだのは 3 分前（2 番目の工程）。
>
> ［この携帯で続ける］　［見るだけ］

置き場所は、仕事の詳細（`components/noah-task-detail.tsx`）の、状態の行（`NoahRunLine`）のすぐ下。担当が自分の端末の時と、担当の行が無い時は、出さない。

## 6. 入口をまたぐ（Web・Telegram・Mac・携帯）

1. **仕事は 1 つ。** どの入口で始めても、アカウントの仕事の台帳の 1 件になる。入口は `history[].from` に残る。
2. **相談は、仕事ではない。** ふつうの相談から、自動で仕事を起こさない。仕事にする時は、本人の確認を 1 回取り、今ある Work につなぐ（C008.072）。**Telegram から新しい仕事を作る押す所は、この作業票では作らない。** 今ある仕事の種類は、種類ごとに要る入力が違い、Telegram の 1 通だけではそろわないためである。新しい仕事は、今ある画面から作る。作る時は、種類ごとの入力を決めた別の作業票にする。
3. **Telegram では、`/work` の返事の 1 通が、その仕事の札になる。** `EVE_WORK_CONTINUE` が開いている人だけに効く。閉じている人には、今の `/work`（知らない合図への案内）のまま。
   1. `/work` と送ると、終わっていない仕事を、新しい順に 5 件まで、押す所にして並べる（題は 40 字まで）。0 件なら「進めている仕事はありません。」。
   2. 1 件を押すと、同じ 1 通が札になる。題、今の状態（`continueView`）、項目と、そのわきの印（動く・待つ・やめた）、押す所［今の様子］が出る。
   3. 札に返信した文は、`readChangeWords` で操作に直し、`applyWorkChange` を呼ぶ。札を、新しい版で書き直す。
   4. 読めない文は、モデルに聞かず、何も変えない。「どれをやめますか？」と、項目ごとの［1 をやめる］を出す。ふつうの相談としても送らない。
   5. 進み具合は、［今の様子］を押した時と、変更した時に書き直す。自動では書き直さない。
   札と仕事のつながりは、今ある行（`eve_telegram_turns`）の暗号の中身（`result.context.work = { jobId, version }`）に持つ。表は足さない。24 時間で札は消え、仕事は Work に残る。
4. **Telegram の合図**（今ある合図に、意味を足すだけ）:

| 合図 | 今（`lib/eve-telegram.ts`） | これから |
| --- | --- | --- |
| `/cancel` | クラウドで動いている間は、列（`accept`）の後ろに並ぶ。先の返事が届いた後に「取り消す相談はありません」。端末の依頼（`/local`）を待っている間だけ、すぐ取り消せる（PR #626） | `webhook` が、列に入れる前に `cancelRunning(link)` を呼ぶ。動いている 1 件があれば、その場で止め、札を「止めました」に書き換える。列に並べない（書き込みは 7 章の「止める時の書き込み」）。動いている物が無い時は、今のまま列に入れる（まとめ・保留の取消は、今の道がする） |
| `/stop` | 全部やめる（連携の解除）。「Eveが確認しています…」が残る | 札は書き換えない（今ある試験「revoke during model execution…」が、解除の後の書き換え 0 回を確かめているため）。`links.remove` の前に、`thinking`・`late`・`queued` の行があるかを読む。あった時だけ、解除の 1 通の終わりに「作りかけの返事は、届きません。」を足す |
| 発言の書き直し | 何も起きない。何も言わない（`parseTelegramUpdate` が読まない） | 新しい関数 `parseTelegramEdit` が読む。まだ始まっていない時（`queued`）は、書き直した文で進める。始まっている時は、1 行で知らせる（「書き直しは、次の 1 通で送ってください」）。Bot の受け取りの種類に `edited_message` を足す登録（`scripts/eve-telegram-webhook.mjs` の `allowed`）は、今ある試験が `message`・`callback_query` の 2 つだけである事を確かめているので、初めの値は変えない。`configureEveWebhook` に 4 番目の引数 `{ edits?: boolean }` を足し、真の時だけ `edited_message` を加える。命令は `--apply-dedicated-bot-with-edits`。順 7 が本番に入った後に、Codex が、`--check` の後に 1 回する |
| 札の 1 通への返信 | `context` は `done` だけを探す。動いている物・切れた物への返信は「期限切れ」になる事がある | 切れた物（`lost`）も探す。動いている相談への返信は、今のとおり列に並び、前の返事の後に、その続きとして進む。`/work` の札への返信は、その仕事への変更（`applyWorkChange`）にする |

5. 携帯の中だけの仕事（PR #625 の保存。状態は動いている・保存した・中断した）も、`continueView` で同じ見せ方にする。

## 7. Telegram の、手間を増やす不具合を直す

2027-01-02 に、PR #626 が入った後の main のコードを読んで、1 つずつ確かめ直した。小さい直しから先に入れる。**新しい設定は作らない。** 今ある `EVE_TELEGRAM` が開いている人にだけ効く。**この章の直しは、今ある `tests/eve-telegram*.test.mjs` を 1 字も変えずに、全部通る形である。** 通らない時は、試験ではなく、直し方を変える。

| 番号 | 今の main | 判定 |
| --- | --- | --- |
| 1 | `lib/eve-telegram-server.ts` の `timeoutMs: 19_000` で諦め、クラウド（`services/noah-cloud-agents/eve-chat.mjs` の `withEveLease`）は 45 秒まで働く。量は、呼ぶ前に数える（`runInference` の `use`）。19〜45 秒かかった返事は、作られて数えられたのに、捨てられる | **残っている** |
| 2 | その時の文は「Eveに接続できませんでした。時間をおいて再送してください。」（`unavailable()`）。処理が止まった時は「処理が中断されました。もう一度お送りください。」（`drain`）。どちらも打ち直しになり、また数えられる | **残っている** |
| 3 | `drain` の `thinking` の所で、`bot.edit` が失敗すると（本人がその 1 通を消した時など）、行が `thinking` のまま残る。次の番も同じ失敗をし、後ろの相談が、最長 24 時間動かない。返事の書き換え（`editing`）の方は、3 回で次へ進む | **残っている**（`thinking` だけ） |
| 4 | `processTurn` の最初の `bot.send` が失敗すると、行を `lost` にし、質問も消す。本人には何も届かない | **残っている** |
| 5 | 本人の枠・全体の枠・混雑は、別の文になり、枠の時は戻る時刻と［もう一度相談］が出る（`telegramRejection`） | **大部分は直った（PR #609）。** 残りは 1 つ: 件数の上限（本人 1 日 12 件・全体 60 件）に達した時も、クラウド（`worker.mjs` の `NoahCloudBudget`）が混雑と同じ文を返すので、戻る時刻が出ない |

**直し方。**

**1 番。待つ時間を 55 秒へ延ばす案は、使えない。** 受信（webhook）は、先に 204 を返し、`waitUntil` の中で考える。Cloudflare の [`waitUntil`](https://developers.cloudflare.com/workers/runtime-apis/context/) は、返事の後 30 秒で打ち切られる。延ばすと、途中で処理が落ちる。だから、遅い返事は、クラウドの方から届けてもらう。

1. `createTelegramConsult` は、クラウドを呼ぶ本文に `late: { ticket, afterMs: 19000 }` を足す。`ticket` は、今ある `noahCloudReceipt`（`lib/noah-cloud-receipt.ts`）で作る封で、中身は `{ owner: 連携の番号, project: 'eve-telegram', jobId: turn.job, inputHash: 質問の照合値 }`。連携の番号を知っているのは `processTurn` なので、封は `processTurn` が作り、`TelegramConsult` の終わりに足す引数 `late?: { ticket: string; afterMs: number }` で渡す。封を作る部品（`deps.ticket?`）が無い時は、`late` を送らない。古いクラウドは `late` を読まないので、今のまま動く。
2. **呼ぶ前に、続きを置く。** `processTurn` は、クラウドを呼ぶ直前に、`thinking` の行へ `result` と `thread` と `expires_ms` を書く。`result` は `{ text: '', context: { sources, history, pending: { question, until, why: 'uncertain' } } }` を暗号にした物である。遅い返事も `giveUp` も、これを読む。相談の期限を過ぎて行を `lost` にする時は、`result` と `thread` を空に戻す（今ある試験が、期限の後の `result` が空である事を確かめている）。
3. 19 秒で諦めた時は、`TelegramConsultError` に `late: true` を付けて投げる。`processTurn` は、行を新しい段 `late` にし（`phase` の列に、語の決まりは無い）、`lease_ms` を今から 60 秒後（候補。`TELEGRAM_LATE_MS`）にして、札を「まだ作っています…」に書き換える。質問（`input`）は消さない。この書き込みの条件は `phase='thinking'` で、変わった行が 0 なら、何もしない（返事が先に届いている）。
4. クラウドの `withEveLease` は、作り終えるまでの時間が `afterMs` より 2 秒手前を超えていたら、決まった 1 つの住所 `https://avoado.si/api/eve/telegram/late` へ、`{ ticket, reply }` を送る（今ある `NoahCloudJob` が成果を返す形と同じ。鍵は `NOAH_CLOUD_KEY`）。クラウドは、中身を保存しない。相手が切れた後も 30 秒は動けるので、19＋30＝49 秒まで届く。クラウドの上限の 45 秒より長い。
5. 新しい道 `app/api/eve/telegram/late/route.ts` → `lib/eve-telegram-late.ts` の `telegramLateApi`。本文は 64 KiB まで。届いた返事は、`parseEveChatReply` で形を確かめる。封を開き、同じ `job` の行が **`thinking` か `late`** の時だけ、1 つの条件つきの UPDATE で `editing` へ進める。返事が 19 秒の前後に届くと、行がまだ `thinking` の事があるためである。先に進めた方だけが、今ある `deliver` で札を書き換え、`drain` で次へ進む。違う時は 409。
6. 遅い返事の `result` は、`lib/eve-telegram-dialog.ts` に足す `telegramLateAnswer(seq, saved, text)` が作る（手本は、今ある `telegramDeviceAnswer`）。`pending.question` を質問として `answerHistory` に足し、`pending` を消し、`answer: true` と、今ある `answerButtons` を付ける。だから、次の相談も `/last` も、前の会話の続きになる。
7. 60 秒たっても届かない時は、`drain` が `giveUp(行)` を呼ぶ。2 番の文になる。

`late` の間に届いた次の 1 通は、列に並び、`late` が終わった後に、そのまま進む（打ち直しは要らない）。`/cancel` は、6 章のとおり、すぐ効く。

**2 番。** `TelegramConsultError` に `uncertain` を足す。通信の失敗、500 番台の返事、形の合わない返事で付ける（量が数えられた可能性がある物）。`telegramDialog` の `runAsk` は、`uncertain` の時だけ、質問を `context.pending` に残し（印 `why: 'uncertain'` を付ける）、下の文と押す所を出す。押す所の中の印は、今ある `retry`・`local`・`cancel` で、見せる字だけを替える。**`why` が `uncertain` の間に、本人がふつうの 1 通を送った時は、断らない。** `pending` を外し、新しい質問として進める。今ある「保留中の質問があります」の断りは、枠と混雑の保留だけに残す。ふつうの `Error` の時は、今のまま押す所を出さない（今ある試験「an uncertain retry cannot silently keep a one-click retry or confirmation」を変えない）。処理が止まった時も、`giveUp` が同じ文を出す。質問は、行の `input`（暗号）から読む。

> 答えを受け取れませんでした。作られたかどうかは、分かりません。枠は、この 1 回ぶん使った可能性があります。
>
> ［同じ内容で、もう一度頼む］　［自分の端末で相談］　［やめる］

**3 番。** `giveUp(行)` は、行の `result`（上の 2 で置いた続き）に、2 番の文と押す所を入れて書き直す。`result` が無い行（古い行、相談でない合図の途中）は、押す所を出さず、2 番の文の代わりに「処理が途中で止まりました。最新の返事から、もう一度選んでください。」を出す。書き換えを 1 回だけ試し、届いたら `done` にする。失敗したら、新しい 1 通を送り、その番号を `reply_id` に入れて `done` にする。それも失敗したら、行を `lost` にして、次へ進む。どの道でも、行は 1 回で終わる。`drain` の中の例外は、その行だけで受け、後ろの行へ進む。

**4 番。送り直しは、自動ではしない。** 最初の 1 通が届いたかどうかは分からず、今ある試験（「ambiguous send is not repeated」）が、自動の送り直しを禁じている。代わりに、質問を消さずに残す（暗号のまま、24 時間まで）。`processTurn` の最初の `bot.send` の失敗と、`drain` の `sending` → `lost` の、両方で `input` を消さない。本人が次に何か送った時に、`accept` が、同じ連携の、`reply_id` の無い、`input` のある `lost` の行を `queued` に戻す。前の 1 通から順に答えるので、本人は同じ文を打たない。

- **戻すのは、今の受信の行が新しく入った時だけ**（`INSERT OR IGNORE` の変わった行が 1）。Telegram は、同じ `update_id` をもう一度届ける事がある。その時は、何もしない。今ある試験「ambiguous send is not repeated…」は、同じ受信を 2 回入れて、送った回数が 1 のままである事を確かめている。
- 今の 1 通が合図（`/new`・`/cloud`・`/local`・`/pool`・`/last`・`/help`・`/usage`）の時は、戻さない。`/cancel` の時は、残した質問の `input` を消す。

**止める時の書き込み（`cancelRunning(link)`）。** その連携の `phase` が `thinking` か `late` の行を、1 つの UPDATE で `phase='done', input=NULL, result=NULL, thread=NULL, lease_ms=0` にし、変わった行の `reply_id` を返す。取れた時だけ、札を「止めました」に書き換え、`drain` を呼ぶ。札の書き換えに失敗しても、止めた事は変わらない。`editing` の行は、もう返事があるので止めない。後から届いた返事は、行の `phase` が違うので、書き込めない。

**5 番。** `NoahCloudBudget` の受付で、件数の上限と、同時に動く数の上限を分ける。本人の件数は `NOAH_CLOUD_OWNER_OUT_TEXT`、全体の件数は `NOAH_CLOUD_ALL_OUT_TEXT` を返す。混雑だけが、今の文のまま残る。画面の側（`neuronsOutError` など）は、この 2 つの文をもう読めるので、変えない。「枠が戻っても自動で相談しない」という今の決まり（[Telegram の文書](eve-telegram.md)）は変えない。だから、前の案の［その時に、この依頼を始める］は作らない。今ある［もう一度相談］を使う。

> 今日のあなたの枠を使い切りました。1 月 3 日 9:00（日本時間）に戻ります。
>
> ［もう一度相談］　［自分の端末で相談］　［取り消す］

クラウドは、相談の中身を保存しない作りである。これは変えない。受け取れた返事だけを、今のとおり 24 時間、暗号で持つ。

## 8. Noah の Agent 案／Eve の si 案（[04 の比較](../structure/04-eve-noa-amc-sky.md#eve-placement)）

成果: 変える・止める・閉じる・替える・切れる、のどれの後でも、同じ仕事の続きから進む。確認日 2027-01-02。

| | Noah の Agent 案 | Eve の si 案 |
| --- | --- | --- |
| 形 | 「続きを管理する係」の Agent を載せる | Eve が、相談の中で続きを覚える |
| 利点 | 選んで使える。続きの管理だけを単独で頼める | 本人の言葉を、その場で操作に直せる。頼む手間が増えない |
| 弱点 | 仕事の状態は、どの Agent にも共通の土台。Agent の 1 つにすると、ほかの Agent が使えない | 相談は端末の中だけ。状態まで相談に持たせると、ほかの端末と入口に届かない |
| 再利用 | Noah の依頼と手の記録 | 仕事の台帳、`explicitChange`、`reviseComposition`、送信箱の照会、Telegram の相談 |
| 権限とデータ | ほかの Agent の仕事を読む許可が要る | 変更の前に認めた範囲のまま。アカウントに置くのは、短い依頼の文・項目・条件・禁止 |
| 費用と時間 | 実行のたびに費用と待ち時間がかかり得る。額は不明 | 押す時と、はっきりした言い方は 0 円。読めない時だけ、モデルを 1 回呼ぶ |
| 検証方法 | 9 章の C1〜C66 を、Agent からも行う | 9 章の C1〜C66 |
| 根拠と確認日 | 02 の 8 章（仕事全体に Job ID を使う）。2027-01-02 | main `fa2cf9b63` のコードと、4.3・4.4 の表。2027-01-02 |

結論: **Eve の si。** 本人の言葉を操作の名前に直す所が、Eve の si である。状態を持つのは Work（仕事の台帳）である。Noah・Eve・Telegram は、同じ `continueView` を使う。Noah の Agent 案は、共通の状態を Agent の 1 つに閉じ込めるので採らない。

## 9. この設計の受入（架空の依頼で確かめる）

最初の依頼は「1 調べる／2 書く／3 絵を描く。条件: 300 字以内。禁止: 外へ送らない」。募集の番号は `coconala_100`（架空）。

| 番号 | 場面 | 期待する結果 |
| --- | --- | --- |
| C1 | `DROP 2` | 1 と 3 が動く。条件と禁止は残る。版が 2 になる |
| C2 | C1 の後に `DROP 2` | 何も変わらない。版も進まない |
| C3 | 1 だけ動いている時に `DROP 2` | 1 だけ動く。3 は足されない |
| C4 | `WAIT` の後に `RESTORE 2` | 1 と 3 が待ち、2 が動く |
| C5 | `CLEAR` の後に `RESTORE 3` | 3 だけ動く |
| C6 | `RESTORE 4`（無い番号） | 何も変わらない。新しい仕事を作らない |
| C7 | 「どっちかやめるかも」 | `WAIT`。何も消えない。行を並べて聞く |
| C8 | 「まだ決めていない」「未定です」 | `WAIT` |
| C9 | 全部の仕事をやめ、条件だけ残る | `empty` が真。工程を始めた数 0。「仕事が残っていません。何をしますか？」が出る。条件と禁止は残る |
| C10 | 1 の工程が終わった後に `DROP 2` | 1 の成果は残る。やり直さない |
| C11 | 2 の工程が動いている時に `DROP 2` | 2 に止める合図。後から届いた結果は、今の版の成果にならない |
| C12 | 外へ出す直前の印の前に止まる（応募の行が `unknown` で、箱に行が無い）。続けて 2 回、回を始める | 本人に聞かない。`record` の答えは 1 つだけ付き、もう一度出せる。出来事を足した数 0 |
| C13 | 外へ出す直前の印の後に、応えが消える（箱の行が `taken` のまま 40 分） | 結果を確認中。自動の送り直しは 0 回 |
| C14 | C13 で、24 時間たっても Mac から答えが無い | 本人の一覧に出る。「出ていない。もう一度出す」を押した時だけ、対象が `coconala_100~r1` の**新しい行**が 1 つ入る。元の行は `unknown` のまま、どの列も変わらない |
| C15 | 結果が分からない間に「もう一度」 | 出ない。「結果を確かめる」が出る |
| C16 | 端末を替えて、同じ相手・同じ対象へ、別の番号で出そうとする | 2 つ目は入らない |
| C17 | 携帯で［この携帯で続ける］を押す | 担当と世代が進む。Mac の古い書き込みは上書きしない |
| C18 | Mac が戻って、違う原稿を `result.text` で送る | 2 つの案として残る |
| C19 | 版 2 の仕事に、`requestVersion: 1` の `record` と `result.text` が届く（`revision` も古い） | `late` に、文と照合値が残る。200 と `late: true`。工程の印は変わらない。同じ物をもう一度送っても、`late` は 1 つ |
| C20 | Telegram で、動いている 1 件に `/cancel` | その受信の中で止まる。札が「止めました」になる。後から届いた返事は出ない。列に並んだ行 0 |
| C21 | Telegram で、返事が 30 秒かかる | 19 秒で「まだ作っています…」。30 秒で、同じ 1 通が返事に書き換わる。クラウドを呼んだ回数 1 |
| C22 | Telegram で、返事が切れ、60 秒待っても届かない | 7 章の文と押す所。打ち直しは 0 回。［同じ内容で、もう一度頼む］で、同じ質問が 1 回だけ送られる |
| C23 | Telegram で、札の 1 通を消した後に処理が止まる | 新しい 1 通が届き、後ろの相談が 10 分以内に動く |
| C24 | 今ある 4 つの状態しか知らない古い画面（`readWorkJob`）で、`request` のある仕事を読む | 読める |
| C25 | 今の版が 2 の時に、`baseVersion` が 1 の `change` を送る | 409（`work_change_stale`）。何も変わらない。今の版の `request` が返る |
| C26 | `command` と `change` の両方がある本文を送る | 400（`work_change_mixed`）。何も変わらない |
| C27 | `EVE_WORK_CONTINUE` が閉じている時に、`change` を送る | 受け付けない（`work_change_closed`）。何も変わらない。`command` は今までどおり動く |
| C28 | `~r1` の行がまた `unknown` になり、使い終わった「出ていない」の答えのままで、もう一度出そうとする | 通らない。`coconala_100~r2` の行は 0。新しい答えが付いた時だけ、`~r2` が 1 つ入る。`~r3` は、答えがあっても入らない（上限 2） |
| C29 | 本人のパソコンへ渡した応募の結果が分からない。本人が「出ていない。もう一度出す」を押す。Mac の道具は新しい | `~r1` の行が、新しい `call_id` で箱に入る。道具が `reconcile(元の番号, 'not-sent')` を呼んでから、1 回だけ送る。元の箱の行は変わらない |
| C30 | `change` に `from` が無い。別の時に、`from: 'mac'` を付けて携帯から送る | 前は `'unknown'` と残る。後は `'mac'` と残るが、許しの判断は変わらない |
| C31 | C29 と同じ。ただし Mac の道具が古い（見出しが無い） | 渡さない。送った数 0。箱に待つ |
| C32 | 本人が「出ていない。もう一度出す」を押した後、出し直しの前に、Mac が元の応募を「送った」と報告する | `appeared` が足される。`~r1` は入らない。Mac への返事は今までと同じ 409 |
| C33 | migration を、何も入っていない DB に 2 回流す。その前後で、今ある表・索引・trigger の定義を比べる | 定義の変わった数 0 |
| C34 | `~r1` の応募が「送った」になり、受注した後に、返信の手を出す | `proposalSent` が真。返信が止まらない。本人と Agent に見せる `target` は `coconala_100` |
| C35 | 1 章の対応の表の、全部の行 | 表のとおり。表に無い語は `checking` |
| C36 | `NOAH_HAND_REISSUE` が閉の時に、「出ていない」を押す | 答えは残る。もう一度の押す所は出ない。「売り場の画面から、あなたが送れます」と出る |
| C37 | 返信が 3 回確かめても分からない。本人が「出ていない」を押す | 出し直しの行 0。文が「あなたが送る」一覧に入り、理由の印は `owner_absent`。文がもう無い時は、一覧に入らず、「文は残っていません。相手の画面で、書いて送ってください。」と出る |
| C38 | 30 日以内の `unknown` が 0 件 | `/noah/activity` の HTML に、一覧の要素が 0 |
| C39 | ［わからない］を押して、開き直す | 畳んだ所に残る。問いをもう一度出した数 0 |
| C40 | 「全部保留にして、2 番だけ再開」 | `WAIT`・`RESTORE 2`。1 と 3 が待ち、2 が動く。版は 1 だけ進む |
| C41 | 「書くのをやめて」（合う項目は 2 だけ）と、「するのをやめて」（合う項目が無い） | 前は `DROP 2`。後は何も変えず、行を並べて聞く |
| C42 | 端末の中の `explicitChange` が読める文の表（30 文）を、`readChangeWords` にも渡す | 操作と番号が全部同じ（足した型の文は除く） |
| C43 | 2 つの画面から、同じ版へ、同時に `change` を送る | 1 つだけ通る。もう 1 つは 409 で、今の版が返る。消えた変更の数 0（画面が、打った操作を残す） |
| C44 | 「頼む」が相手を呼んだ後に `stopped`。パッケージの実行で［もう一度］。`EVE_WORK_CONTINUE` が開の人と、閉の人 | 開の人は、`separate` が無ければ 409（`outcome_unsettled`）で、相手を呼んだ数は増えない。閉の人は、今のまま、もう一度動く。新しい押す所は出ない |
| C45 | Telegram の最初の 1 通が送れない。10 分後に、本人が別の文を送る | 前の質問、後の質問の順に、両方に答える。本人の打ち直し 0 |
| C46 | Telegram で、本人が今日 12 件を使い切った後に頼む | 「戻る時刻」の入った文と［もう一度相談］。混雑の文は出ない |
| C47 | Telegram の遅い返事の道に、鍵が違う・封が違う・もう終わった行の返事を送る | 401・400・409。札は変わらない |
| C48 | 世代 1 の端末が、世代 2 になった仕事へ、同じ原稿と違う原稿を送る | 同じ物は 200 で重ならない。違う物は `late` に `old-holder` で 1 つ |
| C49 | Telegram で `/stop` を、返事を作っている間に送る | 連携が外れ、「作りかけの返事は、届きません。」が 1 回届く。札の書き換え 0 回。後から返事は出ない |
| C50 | 出し直しの時に、委任状が止まっている・ブレーキが掛かっている・数の上限に当たる | `~r1` の行が `skipped` で残り、理由は `revoked`・`brake`・`cap`。答えは使われず、後でまた使える |
| C51 | `~r1` が箱で `waiting` の間に、元の行へ `appeared` が付く。その後、Mac が `take` を呼ぶ | 渡さない。`~r1` は `failed`、箱は `expired`。送った数 0。本人が送る箱でも、一覧に出ない |
| C52 | ① `VenueSend` の 4 つの値の全部を `handDispatchRoute` に渡す。② 応募の役（直接・採点の両方）を、`add` が `false` を返す偽の箱と、`add` が投げる偽の箱で呼び、数える偽の `fetch` を置く。③ `viaBox` の無い役をつなぎ、C12 と同じ行を置く | ① 答えは `device` か `owner` だけ。② 売り場への通信 0。③ `record` の答え 0、`~r1` の行 0。本人の一覧に出る（箱を通らない役では、「箱に行が無い」を証拠にしない） |
| C53 | 出し直しを受け取った Mac で、前の控えが `completed`。1 回目の報告に 503 が返る。次の回を動かす | 2 回とも、報告は `sent`。売り場へ送る役を呼んだ回数 0 |
| C54 | Telegram の最初の 1 通が送れない。同じ `update_id` が、もう一度届く | 送った回数は増えない。行は `lost` のまま。その後、別の文が届いた時だけ、C45 のとおり両方に答える。`/help` が届いた時は、戻らない |
| C55 | C21 の後に、続きの質問と `/last` を送る | 続きの質問に、前の質問と返事の履歴が付く。`/last` は、遅れて届いた返事を出す |
| C56 | 遅い返事が、行がまだ `thinking` の時に届く。その直後に、19 秒の諦めの書き込みが来る | 札は返事になる。「まだ作っています…」に戻らない。書き換えは 1 回 |
| C57 | C22 の文が出ている時に、本人が別の質問を送る | 断らずに答える。前の質問は送らない。枠と混雑の保留では、今のとおり断る |
| C58 | 応募が `unknown` で、箱の行が `expired`・`taken_at` が空。`device_id` がある時と、無い時 | ある時は、C12 と同じ（聞かない。`record` が付く）。無い時は、`record` は付かず、本人に聞く |
| C59 | Mac が「分からない」と報告して、`unknown` になる（箱は `done`） | 24 時間を待たない。すぐ、4 つの押す所が出る |
| C60 | `NOAH_HAND_REISSUE` が閉。箱に行が無い `unknown` の応募が 1 件 | 一覧に出ない。本人に聞いた数 0 |
| C61 | 箱から渡した `unknown` の行・`sent` の行・別の本人の行に、`record` の答えを入れようとする | どれも入らない（`a record answer needs an unknown call that never left`） |
| C62 | `{ jobId, revision, command, change }` と、2,001 字の `result.text` | 1 つ目は 400（`work_change_mixed`）。2 つ目は 400（`work_change_bad`）。何も変わらない |
| C63 | もとの文が 1 行で 900 字。それに `EDIT 1` で 1 文を足す。足した後が 1,000 字の時と、1,001 字の時 | 最初の版は、1 番の項目に 900 字が全部入る。文の前に改行が 1 つ入る。1,000 字は通り、1,001 字は `work_change_bad`。`applyChange` だけを呼んだ時は、どちらも通る |
| C64 | `{ jobId, change, take }` と、`{ jobId, revision, command, take }` | どちらも 400（`work_change_mixed`）。担当も依頼の版も変わらない |
| C65 | Telegram で `/work` →1 件を押す → 札に「2 番をやめて」と返信 → 札に「ありがとう」と返信。別に、設定が閉の人が `/work` を送る | 札が版 2 で書き直される。`history[].from` は `telegram`。次の返信では何も変わらず、項目ごとの押す所が出る。クラウドを呼んだ回数 0。閉の人には、仕事の一覧が出ない |
| C66 | `edited_message` を、`queued` の行と、`done` の行へ届ける。`configureEveWebhook` を、引数なしと `{ edits: true }` で呼ぶ | 前は、書き直した文で 1 回だけ答える。後は「書き直しは、次の 1 通で送ってください」。登録する種類は、引数なしなら今の 2 つ、`edits` なら 3 つ |

仕事の台帳に触る変更なので、PR の前に、今ある継続と検収の試験を回し、結果を PR に付ける（[エージェントエンジニアリングのルール](agent-engineering-rules.md)）。

```
node --experimental-strip-types --test --test-concurrency=2 tests/{noah-package-run,jev-noah-package,noah-patrol,eve-language-parallel,eve-language-amc,eve-agent-engineering-order}.test.mjs
```

## 10. 作業票、作る順、決めた事

[作業票 474](../../codex/tasks/474-work-continue.md)。小さい直しから。**1 つずつ main に入れる。設定は閉じたまま入れる。** どの PR でも、最後に `npm run typecheck` と `npm run verify` を通す。画面を変えた時は `npm run noah:design:check` と、390px・1280px の確かめも付ける。

| 順 | 中身 | 変えるファイル | 通す試験（ファイル） | 終わりの条件・先に要る物 |
| ---: | --- | --- | --- | --- |
| 1 | Telegram の直し（7 章と、6 章の `/cancel`・`/stop`） | `lib/eve-telegram.ts`・`-dialog.ts`・`-consult.ts`・`-content.ts`・`-server.ts`、新しい `lib/eve-telegram-late.ts` と `app/api/eve/telegram/late/route.ts`、`services/noah-cloud-agents/eve-chat.mjs`・`worker.mjs` | C20〜C23・C45〜C47・C49・C54〜C57（新しい `tests/eve-telegram-late.test.mjs`）。今ある `tests/eve-telegram*.test.mjs` は変えずに全部通す | 2 つの PR に分ける。先に 2〜5 番と受け口、後に 1 番のクラウドの側。受け口が本番にある事を確かめてから、クラウドを配る |
| 2 | 依頼の版の、純粋な関数の全部（2.1〜2.4）: `requestFromJob`・`applyChange`・`nextRequest`・`impactOf`・`readChangeWords` と、型と、上限の数 | 新しい `lib/work-change.ts`。`lib/workflow.ts`（`WorkError` に、あっても無くてもよい `code` を足すだけ。`nextRequest` が投げる符号のため）。`lib/eve-phone.ts`（`KeptLine` が無ければ足す） | C1〜C9・C40〜C42（新しい `tests/work-change.test.mjs`） | 通信とモデルに頼らない。PR #594 の直しは、ここへ合流させる（条件と禁止を原文のまま別に持つ形。[端末内 Eve の一本化](eve-on-device-one-20270101.md)の 4 章）。合流の後に、#594 を閉じるかを PR の本文に書く |
| 3 | 版を仕事に持たせる所と、版の変更を書く入口（2.5）。純粋な関数は、順 2 の物を使う | `lib/workflow.ts`（`WorkJob` に `request?`）、新しい `lib/work-change-server.ts`、`app/api/work-jobs/route.ts`、`components/noah-task-detail.tsx`（行ごとの［やめる］［待つ］［戻す］）、新しい文の辞書 `lib/noah-i18n-work-continue.ts` と、それを読む `lib/noah-i18n.ts`、`.env.example`（`EVE_WORK_CONTINUE`） | C10・C11・C19・C24〜C27・C30・C43・C62・C63（新しい `tests/work-change-server.test.mjs`。C24 は `tests/work-job-view.test.mjs` に足す）。上の継続と検収の試験、`npm run test:api` | 2 の後。設定 `EVE_WORK_CONTINUE` は閉。本人に開けてもらうのは、順 5 が main に入った後（一覧の答えの先が、そろうため） |
| 4 | `continueView`、答えの表、本人の一覧（1 章・4.3・4.5） | 新しい `lib/work-continue-view.ts`・`lib/work-confirmations.ts`・`lib/work-unsettled.ts`・`app/api/noah/unsettled/route.ts`・`components/noah-unsettled.tsx`、`components/noah-work-page.tsx`、`lib/noah-work-view.ts`・`lib/noah-ask-store.ts`・`lib/noah-ask.ts`（`called`）、`lib/eve-voice-work.ts`（1 語）、`components/eve-browser-work.tsx`・`toolkits/eve-local-noah/site.mjs`（`stateLocal`）、`lib/noah-i18n-work-continue.ts`、migration `<次の番号>_work_owner_confirmations.sql`（2 か所）と、4.4 に書いた「一緒に直す物」 | C13・C33・C35・C36・C38・C39・C59〜C61（新しい `tests/work-continue-view.test.mjs`・`tests/work-confirmations.test.mjs`・`tests/noah-unsettled-ui.test.mjs`） | **この順では、［出ている］［出ていない］［わからない］は、答えを残し、一覧から外すだけである。**［出ていない。もう一度出す］は出さず、`absent-again` を送られたら 400 を返す。返信と納品も、答えを残すだけ。出し直しと、「あなたが送る」一覧へ回す事は、順 5 が入ってから動く。`npm run schema:check`・`npm run database:check` と `npm run test:eve-local-noah` も通す。本番の D1 へは `AGENTS.md` §6 の 4 つの条件で当てる |
| 5 | 応募の出し直しと、「もう一度」の決まり（4.4・4.6） | 4.4 の表のファイル、`lib/work-unsettled.ts`・`components/noah-unsettled.tsx`（`absent-again` を受ける・押す所を出す）、`lib/noah-i18n-hands-after.ts`（`owner_absent` の文）、`lib/noah-i18n-work-continue.ts`、`.env.example`（`NOAH_HAND_REISSUE`）、`lib/noah-package-run-api.ts`・`components/noah-package-run.tsx`、`toolkits/noah-coconala/dove.mjs` | C12・C14〜C16・C28・C29・C31・C32・C34・C37・C44・C50〜C53・C58（新しい `tests/noah-hand-reissue.test.mjs` と、`toolkits/noah-coconala/test/` に 1 本）。今ある `tests/noah-hand*.test.mjs` は変えずに全部通す。`npm run test:noah-coconala` | 4 の後。設定 `NOAH_HAND_REISSUE` は閉。本人の Mac の道具を新しくするのは Codex（本人の操作は要らない）。新しくした後に、設定を開けてよい |
| 6 | `work_holders` と交代（5 章） | 新しい `lib/work-holder.ts`・`lib/work-device.ts`、`app/api/work-jobs/route.ts`、`components/noah-task-detail.tsx`、migration `<次の番号>_work_holders.sql`（2 か所）と、一緒に直す物、`lib/noah-i18n-work-continue.ts` | C17・C18・C48・C64（新しい `tests/work-holder.test.mjs`） | 3 の後 |
| 7 | Telegram の `/work` の札と、発言の書き直し（6 章の残り） | `lib/eve-telegram.ts`・`-dialog.ts`（`/work`・札・`Context` の `work`。`cloneContext` にも足す）・`-content.ts`（文）・`-server.ts`（仕事の置き場と `applyWorkChange` を渡す）・`lib/eve-telegram-bot.ts`（`parseTelegramEdit`）、`scripts/eve-telegram-webhook.mjs` | C65・C66。C11・C30 を Telegram の入口からも通す（新しい `tests/eve-telegram-work.test.mjs`）。今ある `tests/eve-telegram-bot.test.mjs` の「edited は読まない」と、`tests/eve-telegram-webhook.test.mjs` は変えない | 1 と 3 と 4 の後（札の状態に `continueView` を使うため） |

[穴の地図](eve-design-gaps-20270101.md)の 5 章の順では、依頼の版は、[検算](jev-recompute-20270101.md)（作業票 472）の後に作る。上の順 1 は、検算を待たない。

**決めた事。** 2027-01-02、本人の一任（「全部任せるから完璧な設計書にして」）で、Claude が決めた。本人は、いつでも変えられる。

| 番号 | 問い | 決め | 理由 | 変えたい時に変える所 |
| ---: | --- | --- | --- | --- |
| 1 | 相談の履歴を、端末の外へ保存するか（2026-12-08 からの決定待ち。[年表](../timeline/eve.md)） | 保存しない。仕事に「本人が確かめた短い依頼の文」だけを持たせる | 端末の中を先にする。続きに要るのは、履歴ではなく、今の依頼の版である | 2.1 の `WorkRequest.text` と `WORK_CHANGE_LIMITS` |
| 2 | Telegram の相談を、24 時間で消すままにするか | そのまま | 仕事にした物は Work に残る。長く持つほど、漏れた時の害が増える | `lib/eve-telegram.ts` の `day` |
| 3 | 結果が分からない操作の一覧を、`/noah/activity` のいちばん上に出すか | 出す。0 件の時は何も出さない | 本人に探させない | 4.5（`components/noah-work-page.tsx` の置き場所） |
| 4 | 今ある trigger を置き換えて、同じ行を戻すか | 戻さない。元の行は残し、新しい行を足す | 「分からなかった」という事実を消さない。足すだけの migration で済み、本人の許可が要らない | 4.4 |
| 5 | 出し直しは何回までか | 2 回 | 2 回とも分からない相手は、本人が見た方が早い | `HAND_REISSUE.max`（trigger は 9 回まで通す作りなので、migration は要らない） |
| 6 | 「出ていない」と「もう一度出す」を、別の問いにするか | しない。1 回で押せる | 押す回数を 1 回にする | 4.5 の押す所 |
| 7 | 箱に入る前に止まった応募と、渡す前に箱が閉じた応募も、本人に聞くか | 聞かない。記録から「出ていない」と分かるので、ふつうの応募として、もう一度だけ出す。門は全部通す。本人が自分で送る箱の行は、聞く | 決められる事は聞かない。箱を通らない役がつながった時は、働かない（`viaBox`） | `confirmNotBoxed`（設定 `NOAH_HAND_REISSUE` を閉じれば止まる） |
| 8 | Mac が答えを持っているかもしれない間、いつまで聞かずに待つか | 24 時間 | 夜に閉じた Mac が、次の日に開く長さ | `WORK_UNSETTLED.askAfterMs` |
| 9 | 出し直しの時に、任せ方の「たずねる」を飛ばすか | 飛ばさない | 文が新しくなるので、本人が前に見た物と違う | 4.4 の手順 5 |
| 10 | 返信と納品も、出し直しの行を作るか | 作らない。本人が送る一覧へ回す | 1 件の表の一意の索引に当たる（4.4 の表） | 4.4 の表 |
| 11 | Telegram の最初の 1 通を、自動で送り直すか | 送り直さない。質問を残し、次の 1 通の時に続きから答える | 今ある試験が、自動の送り直しを禁じている | 7 章の 4 番 |
| 12 | 枠が戻った時に、自動で相談を始めるか | 始めない。［もう一度相談］を残す | 今の決まり（[Telegram の文書](eve-telegram.md)）のまま | 7 章の 5 番 |
| 13 | 箱を通らない送り方が足された時、「箱に無い」を証拠にしてよいか | しない。役に `viaBox` の印がある時だけ、証拠にする | 2 回出すより、1 回聞く方がよい | `HandExecutor.viaBox` |
| 14 | 出し直しが箱で待っている間に、元の応募が「出ている」と分かったら | 渡さずに閉じる | 同じ募集に 2 回出さない | 4.4 の「もう箱に入った出し直しを、止める」 |
| 15 | Mac が自分で「分からない」と言った時も、24 時間待つか | 待たない。すぐ聞く | Mac も知らないので、待っても答えは来ない | 4.5 |
| 16 | Telegram で返事を受け取れなかった後、次の 1 通を断るか | 断らない。新しい質問として進める | 打ち直させない | `pending.why` |
| 17 | `/stop` の時に、札を書き換えるか | 書き換えない。解除の 1 通に 1 文を足す | 今ある試験が、解除の後の書き換え 0 回を確かめている | 6 章の表 |
| 18 | 結果が分からない後の「もう一度」を、だれに止めるか | `EVE_WORK_CONTINUE` が開いている人だけ | 今ある動きを変えない | 4.6 |
| 19 | Telegram から、新しい仕事を作れるようにするか | しない。今ある仕事を札にして、変えるだけ | 種類ごとに要る入力が違い、1 通ではそろわない | 6 章の 2 |

**本人にしかできない事は、この設計には無い。** 設定を開ける事は、ほかの設計と同じに、本人が決める（11 章）。

やらない事:

- `WorkJob.status` の語、今ある表の語、今ある trigger と索引、今ある API の道を変えない。
- 結果が分からない操作を、自動で送り直さない（「出ていない」と決まった物だけを、新しい行で出す）。
- 相談の履歴を、端末の外へ出さない。クラウドに、相談の中身を残さない。

## 11. 設定・数・戻し方

| 設定 | 既定 | だれが開けるか | 開けた時に変わる事 | 閉じた時 |
| --- | --- | --- | --- | --- |
| `EVE_WORK_CONTINUE` | 閉 | 本人。値は `readNoahSetting`（`lib/noah-setting-scope.ts`）の形（`on`・`operator`・`owner-v1:…`） | `change` を受ける。状態の語が 1 章の表になる（声の仕事と、端末の中の仕事の 2 つの語は、設定に関係なく替わる）。一覧（4.5）と、担当の端末（5 章）が出る。結果が分からない後の「もう一度」を、409 で 1 度止める（4.6）。Telegram の `/work` が効く | 前と同じ画面と入口に戻る。`request` は残るが、読まれない |
| `NOAH_HAND_REISSUE` | 閉 | 本人（同じ形）。`NOAH_HANDS`・`NOAH_DOVE`・`NOAH_STANDING` が開いている範囲の中だけで効く。Mac の道具を新しくした後に開ける | 「もう一度出す」が出る。応募の出し直しが動く | 出し直しは出ない。元の鍵で見るので、今のとおり `already` で止まる |

Telegram の直し（7 章）は、今ある `EVE_TELEGRAM` の範囲だけで効く。

| 数（全部、候補） | 値 | 定数 |
| --- | --- | --- |
| 依頼の文・項目・履歴の上限 | 400 字・30 個（1 つ 1,000 字）・50 個 | `WORK_CHANGE_LIMITS`（`lib/work-change.ts`） |
| 出し直しの回数 | 2 | `HAND_REISSUE.max`（`lib/noah-hand-reissue.ts`） |
| 一覧に出す日数・件数、Mac を待つ時間 | 30 日・20 件・24 時間 | `WORK_UNSETTLED`（`lib/work-unsettled.ts`） |
| Telegram で遅い返事を待つ時間 | 19 秒の後、60 秒 | `timeoutMs`（`lib/eve-telegram-server.ts`）・`TELEGRAM_LATE_MS`（`lib/eve-telegram-late.ts`） |

**消せない物:** `work_owner_confirmations` の答えの行と、`noah_hand_calls` に足した出し直しの行。どちらも、起きた事の記録なので、設定を閉じても残る。出した応募は取り消せない。**戻し方:** 2 つの設定を閉じる。表と trigger は残してよい（印の付いた行が来ない限り、何もしない）。

## 12. 理由の符号と、本人に見せる文

画面の文は、新しい `lib/noah-i18n-work-continue.ts`（`NOAH_WORK_CONTINUE_MESSAGES`）に置き、`lib/noah-i18n.ts` から読む。キーは、下の日本語の文そのもの（今ある辞書と同じ形）。英語・中国語・韓国語・スペイン語・アラビア語は、実装の時に、同じキーで足す。Telegram の文は `lib/eve-telegram-content.ts` に置く。`/work` の文は「進めている仕事はありません。」「今の様子」「{no} をやめる」「書き直しは、次の 1 通で送ってください」。`owner_absent` の文「出ていないと、あなたが確かめた物です。相手の画面から送ってください。」は、今ある `WHY_TEXT`（`components/noah-hands-after.tsx`）と、その部品が今使っている辞書に足す。

| 符号（HTTP） | 意味 | 本人に見せる文 | 次の一手 |
| --- | --- | --- | --- |
| `work_change_closed`（409） | 設定が閉 | 「今は、始めた後の変更を受け付けていません。」 | 仕事を止めて、新しく頼む |
| `work_change_stale`（409） | 依頼の版が古い | 「依頼が先に変わっています。今の内容を出しました。」 | 今の版で、もう一度押す（打った文は残す） |
| `work_change_mixed`（400） | `command`・`change`・`take` のうち、2 つ以上がある | 「操作を確認してください。」 | 画面の誤り。1 つずつ送る |
| `work_change_bad`（400） | 形・字数・番号が合わない | 「変更の内容を確認してください。」 | 直して送る |
| `work_change_full`（409） | 項目が 30 個を超える | 「項目は 30 個までです。やめる項目を選んでください。」 | 減らす |
| `work_change_unsupported`（409） | 専用の画面がある仕事 | 「この仕事は、専用の画面から変えてください。」 | その画面を開くリンク |
| `work_change_finished`（409） | 終わった仕事 | 「この仕事は終わっています。続きは、新しい仕事にできます。」 | 新しい仕事にする |
| `work_change_busy`（409） | 3 回とも、先に書かれた | 「ほかの画面が書いています。もう一度押してください。」 | もう一度押す |
| `work_holder_stale`（409） | 担当の世代が古い | 「ほかの端末が続きをしています。この内容は、別の案として残しました。」 | 2 つの案を見る |
| `outcome_unsettled`（409） | 前の操作の結果が分からない | 「前の結果が、まだ分かりません。」 | ［結果を確かめる］ |
| `unsettled_closed`（404） | 一覧の設定が閉 | （何も出さない） | — |
| `unsettled_gone`（404） | その 1 件がもう無い・別の本人の物 | 「この操作は、もう片付いています。」 | 一覧を読み直す |
| `reissue_closed`・`reissue_max`・`reissue_key`（一覧の中の印） | 出し直せない（設定が閉・2 回済み・鍵が長い） | 「売り場の画面から、あなたが送れます。」 | ［売り場の画面を開く］ |
| `telegram_late`（409） | 遅い返事の行が、もう終わっている | （クラウドへの返事だけ。本人には出さない） | — |

画面の、そのほかの文（キー）: 「結果が分からない操作が {count} 件あります」「売り場の画面に、応募が出ていますか？」「出ている」「出ていない」「出ていない。もう一度出す」「出ていない。もう出さない」「わからない」「まだ分からない物」「あなたの Mac がつながれば、自動で確かめます。」「今、自分で答える」「売り場の画面を開く」「結果を確かめる」「別の依頼として送る（前の分が届いていたら、2 回になります）」「やめる」「待つ」「戻す」「まだ決めない」「どれをやめますか？」「この携帯で続ける」「この端末で続ける」「見るだけ」「途中で止まりました」「まだ確かめていません」「状態を読めません」「仕事が残っていません。何をしますか？」「文は残っていません。相手の画面で、書いて送ってください。」。

## 13. ほかの設計書との関係

| 設計書 | 渡す物・受ける物 |
| --- | --- |
| [1 手間の通帳](eve-effort-ledger-20270101.md) | `readChangeWords` が読めた変更は「直す」（`fix`。出た物を、本人が変えた回数と秒。受け取りの前でも後でも同じ）。同じ文のやり直しは `re-send`。一覧の 1 回押しは「確かめる」（出来事は `unsettled`。番号は呼び出しの番号。`check` 1 回、`rated` は偽）。段の言い方は、あちらの 3 章 |
| [2 検算](jev-recompute-20270101.md) | 版が進んで `recheck` になった工程は、検算をやり直す |
| [3 保存した手順](eve-saved-steps-20270101.md) | `KeptLine`（`lib/eve-phone.ts`）・`RequestItem`・`applyChange`（`EDIT`）・`WorkRequest.version` を、同じ形で使う。端末の中だけの仕事は、同じ関数を、端末の中の記録に当てる |
| [6 最初の 1 円](noah-first-yen-20270101.md) | 応募が分からなくなった後の道は、4.4 と 4.5 の形を使う。手の呼び出しを指す時は、`noah_hand_calls.id`（出し直しは新しい id）。募集の番号は `handTargetBase` を通した物 |
| [7 端末の中の Eve を 1 本に](eve-on-device-one-20270101.md) | 会話の変更は、まず `readChangeWords`。読めない時だけモデル |
| [8 学習と試験の台帳](eve-training-ledger-20270101.md) | 操作が決まった後の状態は、学習させない（2.2 が計算する） |
| [9 失っても戻せる](../products/recovery/design-20270101.md) | 関係は無い（9 番は、会話と成果物の控えを扱う。本番の D1 の控えは、この 2 つの設計の外である） |
