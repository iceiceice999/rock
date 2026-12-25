# Eve — 学習の入口（使うのは全員、学習に入るのは通った記録だけ）

- 本人が言う一言: 「その仕組み懇切丁寧に考えて」（2026-12-11。使うのは全員にして、学習に入れるのは条件を満たした記録だけにする）
- Goal: 仕事の記録のうち、設計書 3.2 の条件 C1〜C8 を全部満たした物だけを「学習の候補」にする。研究機関の入口から来た記録は、C9 も満たした物だけにする。通らなかった記録には、理由を全部並べて残す。
- Noaがつなぐもの: 本人の「専門家の学習」（`specialist-training`）への同意、Jev の検収の記録、Work の手直しと再依頼の回数、Spider の検査の報告、実行したモデルの記録、例題・評価用の問いの本文の hash。
- AMC工程: 仕事の記録 → 検収が終わる → 判定（`decideLearning`）→ 学習の候補、または学習に入れない（理由を残す）→ 月に 1 回、工程ごとに束にする → 差分の学習（Eve）→ 例題と検収（Jev）→ モデルの棚、または配らない。
- Jev合格条件: 下の「Jevの合格条件」の表（設計書 3.7 の T1〜T18、研究機関の条件の T19〜T24 と、8.2 の「学習の入口」の 4 行）。
- 出力先: 判定の結果（`eve_learning_decisions`。本文は持たない）、学習の束（`eve_learning_batches`）、通った記録の消した後の本文（R2 の専用の置き場。記録ごとに 1 ファイル）。task 248 で、3 つの表を移行 `drizzle/0074_eve_learning_gate.sql` にし、同意と判定を保存できるようにした（本番の D1 には当てていない）。本文を置く所・取り消しで消す所・束を作る所のコードは `lib/eve-learning-corpus.ts` にある（2026-12-25）。ただし、学習専用の R2 の置き場が本番の設定に無いので、今は何も置かれない。
- Wallet: 新しい課金・支払い・利用権を発生させない。学習を許可した人への返し（計算枠など）は作らない（本人、2026-12-11「今はいらない」）。
- hardware profile依存: なし。判定は通信も保存もしない純粋な関数（`lib/eve-learning-gate.ts`）。
- 失敗時: 分からない時は通さない。欄が欠けた・型が違う・知らない鍵がある記録と同意は、読み取りで捨てて数える（`unreadableRecords`・`unreadableConsents`）。同意が取り消されたら、その人の記録を次の束に入れない。
- 設定: `EVE_LEARNING_GATE`（既定は閉。`lib/eve-learning-flags.ts`）。`'true'` の時だけ、成果データの画面の節・本人用の API・定期の合図からの判定と置き場の仕事が動く。閉の時、API は本人の確認も表の読み書きもせず 404 を返し、画面の節は何も出さない（設計書 8.1）。一度開けた後に閉じると、取り消しの片付け（本文を消す仕事）も止まる。閉じる前に、取り消された記録の片付けが終わった事を確かめる。

設計: [モデルの棚の設計書](../noah/model-shelf-design-20261211.md) の 3 章と 8.2。作業票: [task 246](../../codex/tasks/246-eve-learning-gate.md)（判定の関数）、[task 248](../../codex/tasks/248-eve-learning-gate-stage2.md)（同意と判定の保存・API・画面）。

決まりの番号: 使うのは全員・検収に通った物だけ（R-eve-own-llm-data-01）、本人の同意と 8 つの条件（同 05）、返しは作らない（同 02）、研究機関の記録は 9 つ（同 03）、使い道と動かす場所（同 04・06・07。下の「自社の LLM の使い道と、動かす場所」）。

開ける前の条件: 下の「今も学習に入る記録が 0 件の理由」の 7 つがそろう事、Spider の検査の限界と注意の文の 3 の差を決める事、W-1 と W-2 の試験が通る事、移行 0074 が当たっている事。開けるのは本人。

## 条件（全部を満たした記録だけが通る。設計書 3.2）

| # | 条件 | 落ちた時の理由 |
| --- | --- | --- |
| C1 | 本人が「専門家の学習」に同意している。取り消されていない。記録が終わった時と今の両方で期間の中。その工程が対象 | `no-consent`・`consent-revoked`・`consent-expired`・`step-not-covered` |
| C2 | Jev の検収に通っている | `not-accepted` |
| C3 | 手直しが 1 回以下。同じ依頼の再依頼が 0 回 | `too-many-fixes`・`re-requested` |
| C4 | 健康の記録（`health-note`）、顧客対応の本文（`customer-reply`）ではない | `excluded-kind` |
| C5 | Spider の検査が最後まで終わり、消した後の本文での検知が 0 件 | `spider-incomplete`・`spider-findings` |
| C6 | 本人以外の人が権利を持つ文章が入っていない、と本人が確かめている | `third-party-unconfirmed` |
| C7 | 無検閲のモデルで作った成果ではない | `unfiltered-model` |
| C8 | 例題・評価用の問いと同じ本文ではない（本文の hash で照合） | `exam-overlap` |
| C9 | 機関としての許可がある。研究機関の入口から来た記録だけに当てる（ふつうの記録には当てない）。C1〜C8 も全部要る。許可は本人の同意の代わりにならない | `no-institution-grant` |

他人の同意は、無い物として扱います（`no-consent`）。型には `owner-mismatch` が残っていますが、今の判定は返しません。理由は最初の 1 つで止めず、関数の中の順で全部並べます。

## Jevの合格条件

試験: `node --experimental-strip-types --test tests/eve-learning-gate.test.mjs`（試験の名前に T 番号が入っている）。

| # | 入力 | 期待 |
| --- | --- | --- |
| T1 | 全部の条件を満たす記録と同意 | `eligible: true`。`consentId` が同意の番号 |
| T2 | 同意が 1 つも無い | `no-consent` |
| T3 | 同意が全部取り消されている | `consent-revoked` |
| T4 | 同意の期間が、記録が終わった時より前に終わっている | `consent-expired` |
| T5 | 同意の期間が、今より前に終わっている | `consent-expired` |
| T6 | 同意はあるが、その工程が対象に無い | `step-not-covered` |
| T7 | 別の人の同意しか無い | `no-consent`（他人の同意を使わない） |
| T8 | `thirdPartyFree` が false | `third-party-unconfirmed` |
| T9 | 検収に通っていない | `not-accepted` |
| T10 | 手直しが 2 回 | `too-many-fixes`。手直しが 1 回の時は通る |
| T11 | 再依頼が 1 回 | `re-requested` |
| T12 | 健康の記録、顧客対応の本文 | `excluded-kind` |
| T13 | Spider の検査が終わっていない | `spider-incomplete`（検知 0 でも通さない） |
| T14 | Spider の検知が 1 件 | `spider-findings` |
| T15 | 無検閲のモデル | `unfiltered-model` |
| T16 | 本文の hash が試験の問いと同じ | `exam-overlap` |
| T17 | 2 つ以上の条件に落ちる | 理由が全部並ぶ。順は設計書 3.3 の関数の順 |
| T18 | 同じ入力で 2 回呼ぶ | 同じ結果（乱数・時刻の読み取りを中でしない） |
| T19 | 研究機関の値を渡さない（`undefined`・`null`）。T1〜T18 の入力 | 引数を足す前と同じ結果。`no-institution-grant` は出ない |
| T20 | 全部の条件を満たす記録で、機関の許可がある／無い | ある時は通る。無い時は `no-institution-grant` だけ |
| T21 | 機関の許可はあるが、C1〜C8 のどれかに落ちる（本人の同意が無い、など） | その条件の理由（同意が無ければ `no-consent`）。許可は代わりにならない |
| T22 | 機関の許可が無く、ほかの条件にも落ちる | 理由が全部並ぶ。`no-institution-grant` は最後 |
| T23 | 機関の値の形が違う（文字列・`granted` が 1・知らない鍵・空の `ref` など） | `no-institution-grant`（分からない時は通さない） |
| T24 | 機関の値を渡して、同じ入力で 2 回呼ぶ | 同じ結果 |

学習の入口の 4 つ（設計書 8.2。保存と学習の実行を作った後に、運用の記録で数える）:

- 同意の無い記録の本文が、学習の置き場に置かれた件数 0。
- 取り消した人の記録が、取り消しの後に作った束に入った件数 0。
- 学習の置き場の本文に、Spider の検知が残った件数 0。
- 試験の問いと同じ本文が、学習の束に入った件数 0。

## 作った物（task 246）

| 物 | 中身 |
| --- | --- |
| `lib/eve-learning-gate.ts` | 設計書 3.3 の型と `decideLearning`。読み取り `readLearningRecord`・`readLearningConsent`（知らない鍵・欠けた欄・型の違いで `null`）。まとめて判定 `decideLearningAll`（記録と同意は、それぞれ 10 万件まで）。束の hash `learningBatchDigest`（辞書順に並べ、改行でつなぎ、SHA-256） |
| `docs/contracts/eve-learning-v1.sql` | 設計書 3.5 の 3 つの表の下書き。移行には入れていない。本番の D1 に当てるのは本人の許可の後 |
| `tests/eve-learning-gate.test.mjs` | T1〜T18、読み取り、まとめて判定、束の hash、表の CHECK（メモリーの SQLite に 2 回流す） |

## 作った物（task 248）

| 物 | 中身 |
| --- | --- |
| `drizzle/0074_eve_learning_gate.sql`（`drizzle-main/` にも同じ物）・`db/schema.ts` | 下書きと同じ 3 つの表の移行。**本番の D1 には当てていない。** 表が無い環境では、コードは「準備中」として読まず・書かない |
| `lib/eve-learning-contract.ts` | 注意の文（版 `eve-learning-notice/1`）・確かめる欄の文・工程（抽出 `extract`・分類 `classify`・形を整える `reformat`）・期間（90・180・365 日）・理由の文 |
| `lib/eve-learning-store.ts` | 同意する・取り消す（本人の範囲だけ。同じ操作の番号の再送で 2 重に作らない）。判定を 1 行で残す `saveDecisions`（本文は入れない。同じ判定の版で 2 回目は書き換えない）。本人の仕事を 1 件読んで判定する `judgeWork` |
| `lib/eve-learning-record.ts` | 仕事の記録から `LearningRecord` を組み立てる。今の記録から取れない欄は埋めず「読めない」として、足りない欄を返す |
| `lib/eve-learning-api.ts`・`app/api/noah/learning/route.ts` | 本人用の `GET/POST /api/noah/learning`（自分の同意の一覧・同意する・取り消す・自分の記録の判定と理由） |
| `components/noah-learning-consent.tsx` | 成果データの画面の節「専門家の学習に使ってよい」 |
| `lib/noah-i18n-learning.ts` | 節の文の英・中・韓・西・亜 |
| `tests/eve-learning-store.test.mjs`・`tests/eve-learning-ui.test.mjs` | 移行・設定・同意・取り消し・判定の保存・組み立て・準備中・API・注意の文・翻訳・画面 |

### 注意の文（版 `eve-learning-notice/1`）

1. あなたの仕事の記録を、工程ごとの小さい LLM（専門家）の学習に使ってよいか、をたずねます。
2. これは、成果データの提供（品質確認と不具合調査）とは別の同意です。
3. 学習に入るのは、検収に通り、手直しが 1 回以下で、氏名や連絡先などを消した後の記録だけです。
4. 健康の記録と、顧客対応の問い合わせの本文は、学習に入りません。
5. 対象は、下で選んだ工程の記録のうち、選んだ期間の間に終わった物だけです。
6. 同意は、いつでも取り消せます。
7. 取り消すと、そのあとに作る学習の束には、あなたの記録は入りません。
8. すでに学習が終わった差分からは、あなたの記録だけを抜く事はできません。
9. 同意しなくても、Noah はこれまでどおり使えます。

確かめる欄: 「入力に、自分以外の人が権利を持つ文章が入っていない事を確かめました」。同意の欄: 「上の注意を読み、選んだ工程と期間で、専門家の学習に使う事に同意します」。返し（計算枠・お金・物）は書かない。

## 作った物（2026-12-25。分担 G05）

コードと試験がある、という表。**本番で使える、という意味ではない**（下の「今も学習に入る記録が 0 件の理由」）。

| 番号 | 物 | 中身 |
| --- | --- | --- |
| W-1 | `lib/eve-learning-work.ts`・`lib/eve-learning-record.ts` | 仕事の記録の欄 `eveLearning` に印（工程・棚・種類・モデル・Jev の検収・手直しと再依頼の回数）を書く関数と、その読み方。印が無い欄は「読めない」のまま。今の仕事の道筋が書いているのは、自分の Agent のクラウドの仕事の、工程・合格条件の写し・モデル・Jev の検収の結果（`jev.accepted` と `jev.evaluationVersion`）と、端末の実行のモデルだけ。検収は、仕事が終わった時に 1 回、頼んだ時の合格条件を Jev の式（`lib/jev-trial.ts`）に当てる。式が読めない条件は、欄を書かない（未検収）。**検収の結果の欄はこの 1 組だけ**で、[モデルの棚](eve-model-shelf.md) の影の計算も、同じ欄を読む |
| W-2 | `toolkits/spider-guard/personal-text.mjs`・`lib/eve-learning-inspect.ts` | 氏名・連絡先・住所・鍵らしい文字列を消し、消した後の文をもう一度検査する。残りが 0 件で最後まで終わった時だけ、本文と hash を返す |
| W-3 | `lib/eve-learning-run.ts`・`lib/eve-learning-server.ts` | 定期の合図からの判定。1 回 100 件（候補）まで。欄の欠けた仕事と、問いの集まりが無い工程の仕事は、W-2 の検査へ流さない。問いの集まりが 1 つも無い時は、DB に問い合わせず `no-exam-sets` を返す |
| W-4 | `lib/eve-learning-corpus.ts` | 通った記録の本文を R2 に 1 記録 1 ファイルで置く。取り消しで本文を消して `removed_at` を書く。工程ごとに月 1 回（候補）束を作り、行を書く文の中で同意をもう一度確かめる。1 人の記録は束の 5%（候補）まで |
| W-5 | `learningTrainingReady`（`lib/eve-learning-corpus.ts`） | 学習を始めてよい件数（候補: 2,000 件）に届いたかを返す関数だけ。学習を始める所は無い |
| W-7 | `tests/eve-learning-ui.test.mjs` | 同意の文・理由の文・翻訳に、返し（計算枠・お金・物）の約束が無い事の試験 |
| 通し | `tests/eve-learning-flow.test.mjs` | 作り物の仕事 1 件が、記録 → 判定 → 置き場 → 束まで通る。同意の無い人・検収に通っていない・印の欠けた仕事は置き場に入らない。取り消した人の記録は、次の月の束に 0 件 |

Spider の検査の限界: 決まった式で探すので、見つけられない氏名がある（敬称も見出しも無い、珍しい名前など）。「0 件」は「この検査では 0 件」の意味で、「氏名が無い」という証明ではない。

### 今も学習に入る記録が 0 件の理由

設定 `EVE_LEARNING_GATE` を開けても、学習に入る記録は今も 0 件。通しの試験は、足りない印と問いの集まりを試験の中で用意しているので通る。実際の仕事では、次の 7 つが足りない。

1. Jev の検収の結果を書くのは、自分の Agent のクラウドの仕事だけ。合格条件が、語・字数・行数のほかの文を含む時は、式が読めず、未検収のまま（`acceptedByJev`・`evaluationVersion` が読めない）。端末の実行の仕事には付かない。
2. 棚・仕事の種類・手直しと再依頼の回数の印を、書く所がまだ無い（`shelf`・`kind`・`fixCount`・`reRequestCount` が読めない）。
3. 工程と検収の印を書くのは、自分の Agent のクラウドの仕事（`noahRemote`）だけ。本文と完了の時刻を読むのは、端末の実行（`noahExecution`）だけ。両方がそろう仕事が無い。
4. 端末の実行の仕事は、結果が返ると status が `review` で止まり、`completed` にならない。判定は `completed` の仕事だけを読む。
5. クラウドのモデルは、モデルの一覧（`lib/noah-model-catalog.mjs`）に無い。無検閲かどうか（`modelUnfiltered`）が「読めない」になる。
6. 工程ごとの、評価用の問いの hash の集まりがまだ無い。C8 を確かめられないので、判定を 1 件も保存しない。今の合図は、ここで止まる。
7. 学習専用の R2 の置き場（binding の名前 `EVE_LEARNING_BUCKET`）が、本番の設定に無い。置き場の仕事は「準備中」を返し、何も書かない。

印の無い仕事の記録から取れる欄は、`workId`・`ownerScope`・`completedAt` の 3 つだけ。残りの 11 の欄は、印か Spider の検査の結果から読む。欄ごとの元と読めない理由は `lib/eve-learning-record.ts` の `EVE_LEARNING_FIELD_SOURCES` にある。読めない欄に、0 や false を仮に入れる事はしない。

作っていない物: 上の 7 つを埋める所と、学習の実行。研究機関向けの入口（設計書 3.8）は、判定の条件 C9 だけがある（`decideLearning` の 5 つ目の引数と `readLearningInstitution`）。入口の画面の選択肢と、機関の許可を記録する所は、相手の研究機関が決まるまで作らない。`decideLearningAll` と `saveDecisions` は、機関の値を渡さない。

## 自社の LLM の使い道と、動かす場所

- 使い道は、Eve が Agent を作る工程など。最初に出すのは、抽出・分類・形を整える、の 3 つ全部（R-eve-own-llm-data-04。工程の一覧は `EVE_LEARNING_STEPS`）。
- 工程のモデルを自社の物に替えるのは、工程ごとの例題で、今のモデルより悪くない時だけ（R-eve-own-llm-data-06）。替えた記録には、例題の結果と Jev の判定を付ける。今、替えた工程は 0。
- 動かす場所は、みんなの計算を目指す（R-eve-own-llm-data-07）。みんなの計算で動く自社の LLM は、まだできていない。動くかは、[作業票 182](../../codex/tasks/182-device-llm-lot.md) の測った数（`docs/noah/compute-pool-llm-lot-results.md`。まだ無い）で決める。「動く」と書く時は、同じ文に、その結果へのリンクを付ける。
- 学習は、束が工程ごとに数千件（候補: 2,000 件から）たまるまで動かさない。その間は、[作業票 240](../../codex/tasks/240-eve-swarm-next.md) と 182 で、作り物の例題と公開の文だけを使って測る。合格を決めるのは Jev。
- 見張り: `tests/eve-own-llm-status.test.mjs`。
