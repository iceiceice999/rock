# 365 — 米国の学生のテスターの募集（下書き。文書だけ）

作成: 2026-12-25（Claude）。根拠: 審議 `noah-launch` の W-noah-launch-1・2・4（R-noah-launch-01・02・04）。設計: [米国での最初の広め方](../../docs/services/noah-us-referral.md) の 3 章。設定: なし。migration: なし。

**どれも下書き。本人の許可の前は出さない。**

## 何があるか

| 物 | 置き場所 |
| --- | --- |
| ① 求人の文（英語と日本語） | [posting.md](../../docs/noah/us-testers/posting.md) |
| ② 2 週間でする 10 個の作業 | [tasks.md](../../docs/noah/us-testers/tasks.md) |
| ③ 気づいた事を書く紙 | [notes-sheet.md](../../docs/noah/us-testers/notes-sheet.md) |
| ④ 同意の文 | [consent.md](../../docs/noah/us-testers/consent.md) |
| ⑤ 載せるサイトの決まりの確かめ | [site-rules.md](../../docs/noah/us-testers/site-rules.md) |
| 記録の置き方と、記録の表 | [records.md](../../docs/noah/us-testers/records.md) |

## 順番（仮の決め。R-noah-launch-02）

1. 国内のお年寄り 5 人の試し（[作業票 326](326-noah-pilot-seniors.md)）。
2. そこで見つかった困った所を直す。
3. 10 個の作業を、米国のテスターと同じ入り方で、本番で 1 回通す。`tasks.md` の「出す前の確かめ」をうめる。
4. 本人が、下の問いに答え、求人の文を読んで直す。
5. 本人が、本人の名前で出す。

1〜4 のどれかが済んでいない間は、5 をしない。

## 本人が決める事

形の案（候補）: 30 人。2 週間。合わせて約 2 時間の作業 10 個。1 人 50 米ドルの決まった額。全部で 1,500 米ドルまで。返事はまだ無い。求人の文の額は、空けてある。

## Claude と Codex がしない事

- 就活サイトへの登録、求人を出す事、応募した人への連絡、報酬の支払い、問い合わせの送信（`AGENTS.md` §6。本人のはっきりした許可の後だけ）。
- 求人の文に、紹介のお礼と、入るお金の約束を書く事。報酬を、紹介した人数や成果で変える事（R-noah-launch-04）。紹介のお礼は [作業票 366](366-noah-referral-reward.md) の別の物。
- 応募の受付のページや、テスターの表を Noah に作る事。
- 人の名前・学校・連絡先・支払いの情報を、リポジトリか Noah の DB に書く事。

## 確かめ方

`node --experimental-strip-types --test tests/noah-us-testers-docs.test.mjs`（下書きの印・求人の文に無い言葉・10 個の作業・記録の列・2 つの設計書の順番・3 つの数の数え方）。

## 残っている事

- 本番で 10 個の作業を通す事（受入の条件 3）。
- 米国のテスターが、eSIM を買わずに Noah へ入れるかの確かめ。
- 載せるサイトの規約の全文と、米国の決まりの確かめ（専門家）。
