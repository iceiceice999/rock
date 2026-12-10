# Eve — 学習の入口（使うのは全員、学習に入るのは通った記録だけ）

- 本人が言う一言: 「その仕組み懇切丁寧に考えて」（2026-12-11。使うのは全員にして、学習に入れるのは条件を満たした記録だけにする）
- Goal: 仕事の記録のうち、設計書 3.2 の条件 C1〜C8 を全部満たした物だけを「学習の候補」にする。通らなかった記録には、理由を全部並べて残す。
- Noaがつなぐもの: 本人の「専門家の学習」（`specialist-training`）への同意、Jev の検収の記録、Work の手直しと再依頼の回数、Spider の検査の報告、実行したモデルの記録、例題・評価用の問いの本文の hash。
- AMC工程: 仕事の記録 → 検収が終わる → 判定（`decideLearning`）→ 学習の候補、または学習に入れない（理由を残す）→ 月に 1 回、工程ごとに束にする → 差分の学習（Eve）→ 例題と検収（Jev）→ モデルの棚、または配らない。
- Jev合格条件: 下の「Jevの合格条件」の表（設計書 3.7 の T1〜T18 と、8.2 の「学習の入口」の 4 行）。
- 出力先: 判定の結果（`eve_learning_decisions`。本文は持たない）、学習の束（`eve_learning_batches`）、通った記録の消した後の本文（R2 の専用の置き場。記録ごとに 1 ファイル）。今の task 246 では、表は下書き（`docs/contracts/eve-learning-v1.sql`）だけで、保存も R2 への書き込みも作らない。
- Wallet: 新しい課金・支払い・利用権を発生させない。学習を許可した人への返し（計算枠など）は作らない（本人、2026-12-11「今はいらない」）。
- hardware profile依存: なし。判定は通信も保存もしない純粋な関数（`lib/eve-learning-gate.ts`）。
- 失敗時: 分からない時は通さない。欄が欠けた・型が違う・知らない鍵がある記録と同意は、読み取りで捨てて数える（`unreadableRecords`・`unreadableConsents`）。同意が取り消されたら、その人の記録を次の束に入れない。
- 設定: `EVE_LEARNING_GATE`（既定は閉）。開くと、学習の同意の画面と判定を動かす（設計書 8.1）。task 246 では名前を書くだけで、読む所は作らない。

設計: [モデルの棚の設計書](../noah/model-shelf-design-20261211.md) の 3 章と 8.2。作業票: [task 246](../../codex/tasks/246-eve-learning-gate.md)。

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

作っていない物: 同意の画面・API・保存・R2 への書き込み・学習の実行・`EVE_LEARNING_GATE` を読む所・研究機関向けの入口（設計書 3.8。本人の答え待ち）。
