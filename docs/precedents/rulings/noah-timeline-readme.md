# 審議: 仕様の年表（noah-timeline-readme）

審議した日: 2026-12-25（Claude Fable 5.2）。この主題の論点 2 件（うち先例 2 件）を全部読み、となりの主題の関係する先例も読んで書いた。読み方の決まりは [README](../README.md) の 3 章。原文つきの一覧は [辞書](../dictionary/noah-timeline-readme.md)。

## 1. 発言の流れ

| 日付 | 番号 | 種類 | 話し手 | 読み | 07 の記録 |
| --- | --- | --- | --- | --- | --- |
| 12/13 18:54 | P-20261213-9a28ae | 指示 | 本人が打った | 会話、思いつき、Claude に打ち込んだ情報で取り入れた新しいシステム・仕様・外部システムなどを、全部、その日の日付と「こういう仕様に変更」という形で、分野ごとのタイムラインにしてほしい。点に、話した内容（つまり実… | あり |
| 12/13 18:54 | P-20261213-af02fc | 指示 | 本人が打った | タイムラインの項目は、Eve の仕様、Noah の仕様、Agent 詳細にある内容、チャット機能、トークンの仕組み、マーケットプレイスの仕組みなど。色々あると思うので、全部考えて作って載せてほしい。 | なし |

## 2. 読み

**(1) 狙いは、「どの項目を、何日に、どういう仕様にしたか」が後から分かる事。**P-20261213-9a28ae は、形をはっきり言っている:「分野ごとにタイムライン」「何個も点がつながって」「どの項目は何日にこういう仕様にしたなみたいなのがわかる」「readmeの一番下に」。同じ時刻の指示は、これが必要になった理由も言っている。会話で決めた事を Claude が見つけられなかった（[記録の決まり](ops-record.md) の P-20261213-4cef99）。だから年表は、飾りではなく、聞き直しを止めるための道具である。

**(2) 分野は、例の 6 つより広く、Claude が考える。**P-20261213-af02fc は「eveの仕様、noahの仕様、ディティールにある内容、チャット機能、トークンの仕組み、マーケットプレイスの仕組み」を挙げ、「全部考えて作って載せて」と任せた。

- P-20261213-af02fc ⇒ P-20261213-9a28ae［広げる］分野の例を挙げ、残りを考える事を任せた。

**(3) 「点が話した内容（つまり実装したもの）」。**本人は、点を「実装した物」と見ている。今の点には、設計書だけの物・まだ無い物・確かめていない物も入っている。まだ無い物を消すと、決めた事が見えなくなり、(1) の狙いに反する。だから点は残し、**どこまでできたかを、見て分かるようにする。**「コードあり」でも、設定が閉じている物・途中の物・既定の画面ではない物がある。今の印では、この違いが見えない。

**(4) 1 点に 1 つの決定。**同じ日の決まり（P-20261213-4215e4）は、記録を 1 行に 1 つの話題にし、その日のうちに、行・点・コードをそろえると言う。年表の外に、手で日付の行を書かない事も、ここから出る。

**(5) 年表と、発言の辞書は、役目が違う。**年表は「何を決めたか」の短い一覧。辞書と審議の記録は「どの言葉から、どう読んだか」。12/20 の、会話の内容を README の「記憶」のような所へ入れる指示（P-20261220-d24259）は [記録の決まり](ops-record.md) で扱う。

## 3. 食い違いと決め方

| ぶつかる先例 | 決め方 |
| --- | --- |
| 「点が話した内容（つまり実装したもの）」と、実装していない点 | 狙いを守る（決まり 6）。点は残し、できている所までを印で見せる |
| 「readmeの一番下に追加」と、README には新しい 10 点までしか出ない事 | README に全部を出すと長すぎて読めない。10 点と「全部の点」への案内にする。仮の決め |
| 「readmeの一番下に」と、年表の後ろに足された節 | 本人の言葉どおり、年表を最後の節に戻す（決まり 3） |

## 4. 現在の決まり

- **R-noah-timeline-readme-01**［コードあり・本人］README に、分野ごとの仕様の年表がある。1 つの点は、日付と、どういう仕様にしたかの短い文を持ち、点と点が線でつながる。全部の点へ、README から 1 回で行ける。（根拠: P-20261213-9a28ae）〔コード: scripts/spec-timeline.mjs, data/spec-timeline.json, README.md〕〔試験: tests/spec-timeline.test.mjs〕
- **R-noah-timeline-readme-02**［コードあり・本人］分野に、Eve の仕様・Noah の仕様・Agent 詳細・チャット・トークン・マーケットプレイスが全部ある。ほかの分野も足す。（根拠: P-20261213-af02fc）〔コード: scripts/spec-timeline.mjs, README.md〕〔試験: tests/spec-timeline.test.mjs〕
- **R-noah-timeline-readme-03**［一部あり・本人］年表は README の最後の節である。年表の外に、日付つきの仕様の行を手で足さない。（根拠: P-20261213-9a28ae, P-20261213-4215e4）〔コード: scripts/spec-timeline.mjs, README.md〕
- **R-noah-timeline-readme-04**［まだ無い・読み］「コードあり」の点は、使えるか・設定が閉じているか・途中か・既定の画面ではないかを、年表の上で区別できる。（根拠: P-20261213-9a28ae）
- **R-noah-timeline-readme-05**［一部あり・読み］題が途中で切れた「仮の点」を、main に残さない。（根拠: P-20261213-9a28ae, P-20261213-4215e4）〔コード: scripts/spec-timeline.mjs〕

## 5. 採らない事・保留

この主題の先例は、全部が 4 章の決まりに入った。

## 6. 今のコード（2026-12-25 に調べた。HEAD 26908ea。本番の設定と本番の DB は見ていない）

### 場所
- 設計書: docs/timeline/README.md（使い方）、codex/tasks/277-spec-timeline.md
- コード: scripts/spec-timeline.mjs（年表を README・docs/timeline/・全体図に書き直す道具）
- コード: data/spec-timeline.json（点 934 個・分野 18 個）
- コード: README.md:235-729「仕様の年表」、docs/timeline/<分野>.md（18 枚）、docs/assets/spec-timeline.svg
- 試験: tests/spec-timeline.test.mjs、`npm run timeline:check`（今日の実行: 通った）
- 表・migration: 無し
- 機能の設定: 無し
- 作業票: codex/tasks/277-spec-timeline.md

### 先例ごとの状態
- P-20261213-9a28ae［code］証拠: scripts/spec-timeline.mjs:422 `replaceSection`（README の印の間を書き直す）、README.md:237「仕様の年表」（分野ごとに、日付の点が線でつながる）／試験: tests/spec-timeline.test.mjs。限り: README の各分野は新しい 10 点まで（scripts/spec-timeline.mjs:141）で、全部の点は docs/timeline/ へのリンク。
- P-20261213-af02fc［code］証拠: scripts/spec-timeline.mjs:19 `AREAS`（eve・noah-find・noah-detail・chat・token・market など 18 分野。言われた 6 項目は全部ある）、README.md:237 から下。

### 食い違い
1. 「README の一番下に」だが、年表の後ろ（README.md:731 から）に「mii 本体での操作と検証」の節が足されている。しかもその中身は、年表の外に手で書いた日付つきの点（12/15〜12/16）で、data/spec-timeline.json の仕組みを通っていない。
2. 「点 = 実装した物」と言われたが、点の内訳は code 344・docs 243・none 73・replaced 15・unchecked 259。コードがあると印が付いた物は 4 割弱。README にも「状態は、言葉の検索で付けた粗い物」と書いてある。
3. 自動で足した「仮の点」が 13 個、題が途中で切れたまま README に出ている（題・分野・状態の直しが残る）。
4. 状態「code」は、設定が閉じている・途中まで・既定でない、を区別しない。例: 2026-12-13-character-be7dee、2026-12-13-market-5875e0、2026-12-13-noah-detail-b5d0a3（それぞれ noah-character・noah-gene・noah-detail の報告に証拠）。

### 数
code 2・partial 0・docs 0・none 0・n/a 0

## 7. 書くコード

- **W-noah-timeline-readme-1**（R-03）: README の年表の後ろにある節「mii 本体での操作と検証」（`README.md` の 731 行あたりから）を動かす。日付つきの行は、1 つずつ `data/spec-timeline.json` の点にする（分野は `device`）。手順と説明は `docs/products/mii.md` の「新しい記録」へ移す。文は消さない。`scripts/spec-timeline.mjs` の `check` に、年表の終わりの印より後ろに見出しがあれば失敗にする検査を足す。`replaceSection` は、年表の前後の文を消さない（今のまま）。試験: `tests/spec-timeline.test.mjs` に、年表の後ろに見出しがある README を落とす例を足す。
- **W-noah-timeline-readme-2**（R-04）: 点に、省ける項目 `use` を足す。値は 4 つ: `open`（使える）・`gated`（設定で閉じている）・`partial`（途中）・`not-default`（既定の画面ではない）。`status` の 5 つは変えない。`scripts/spec-timeline.mjs` の `validateData` で値を確かめ、`renderReadmeSection` と分野のページで「コードあり（設定で閉じている）」のように出す。`use` が無い「コードあり」は「使えるかは未確認」と読む事を、`docs/timeline/README.md` に書く。最初に直す点は、調査で証拠がある 4 つ: `2026-12-13-character-be7dee`（設定が閉。着せても絵が変わらない）、`2026-12-13-market-5875e0`（途中）、`2026-12-13-noah-detail-b5d0a3`（既定ではない）、`2026-12-11-market-26f6c1`（12/14 に置き換え）。最後の点は `replaced` にする（[Noah の主役](noah-market-position.md) の W-noah-market-position-3 と同じ作業。1 回だけ行う）。
- **W-noah-timeline-readme-3**（R-04）: 未確認の点（調査の日に 259 個）を、分野ごとに確かめる。証拠のファイルが見つかった物だけを「コードあり」にする。言葉の検索に当たっただけで「コードあり」にしない。1 回の PR は 1 分野にして、直した点の数を本文に書く。
- **W-noah-timeline-readme-4**（R-05）: 仮の点（調査の日に 13 個）の題・分野・状態を、元の行を読んで直す。`node scripts/spec-timeline.mjs` の `open` が、直す仮の点を先に出す。`check --strict` は仮の点が残っていたら失敗にする。普通の `check` は、ほかの人の PR を止めないよう、知らせるだけにする。
- **W-noah-timeline-readme-5**（R-01）: 年表の点に、根拠の番号（`R-…` か `P-…`）を入れられる省ける項目 `rulings` を足す。分野のページから審議の記録へ飛べるようにする。README の行は長くしない。

同時に直しても壊れない条件: `README.md` と `docs/timeline/` は、データから機械が書き直す。手では直さない。2 つの PR が点を足した時は、`data/spec-timeline.json` の両方の点を残してから `npm run timeline:sync` を流す。同じ点を 2 回足した時は、`check` が、同じ日付・分野・題の重なりを知らせる。

公開の注意: README は公開されている。公開しない論点の中身・個人の名前・アカウント名を、点の題と説明に書かない。

開け方: 機能の設定も migration も無い。

## 8. 受入の条件

1. README の最後の見出しが、年表の中にある（R-03）。
2. 本人が挙げた 6 つの分野が、全部 README にある（R-02）。
3. どの分野からも、全部の点のページへ行ける（R-01）。
4. W-noah-timeline-readme-2 の 4 つの点に、今の使える度合いが出ている（R-04）。
5. `check --strict` で、仮の点が 0 個（R-05）。
6. `npm run timeline:sync` を 2 回流しても、2 回目に差分が出ない（R-01）。

## 9. 本人に聞く事

無し。
