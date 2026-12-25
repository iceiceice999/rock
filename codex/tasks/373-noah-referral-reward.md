# 373 — 友だちの紹介のお礼（ニューロン。既定で閉）

作成: 2026-12-25（Claude）。根拠: 審議 `noah-launch` の W-noah-launch-6（R-noah-launch-04・05・06）。設計: [米国での最初の広め方](../../docs/services/noah-us-referral.md) の 2 章と 4 章。テスターの募集（[作業票 372](372-noah-us-testers.md)）とは別の物。

## 作った物

| 物 | 場所 |
| --- | --- |
| ① 1 人に 1 つの紹介の番号 | 表 `noah_referral_codes`、`lib/noah-referral.ts` の `issue` |
| ② 紹介された人と番号を結ぶ記録。最初の 1 回だけ。後から変えない | 表 `noah_referral_links`（主キーと、変更を断る trigger）、`claim` |
| ③ お礼の条件の確かめ | `QUALIFIED` と `settle`。定期の巡回（`app/api/noah/automation/tick`）で動く |
| ④ 2 人へのお礼の帳簿の行 | 表 `noah_referral_rewards`（紹介した人の行は、直接紹介した人だけ。trigger が断る）と、計算枠の台帳の `awardStatements`（1 つの batch） |
| 画面 | `components/noah-invites.tsx` の `NoahReferralBox`。招待を出す所と、招待を受け取った画面の中（eSIM のサインインで招待を読めない時も出る）。新しいページは無い |
| 入口 | `GET`・`POST /api/noah/referral` |
| migration | `0104_noah_referrals.sql`（足すだけ。番号は、main に入れる時に付け直す） |

## 条件（全部そろった時だけ、1 回）

1. 紹介された人が、eSIM の月額を本物のお金で払い終えた（アキラ決済の `live` の行 `plan:esim…` が `paid`。返金した物は数えない）。
2. 番号を登録した後に、依頼が 1 つ成功した（`noah_asks` の `succeeded`）。登録できるのは、最初の仕事を終える前の人だけ。
3. 紹介された人の eSIM の回線の印（`esim_device_entitlements.profile_digest`）があり、まだお礼に使われておらず、紹介した人の回線でもない。

## 数字（全部候補。`NOAH_REFERRAL_TERMS` の 1 か所。変えるのは本人）

1 人へ 10,000 ニューロン。紹介した人の分は、日本時間の 1 か月に 20 人まで。使えるのは 60 日。上限を超えた時も、紹介された人には渡し、紹介した人の行は 0 で残す（後の月に回さない。仮の決め）。

## 開け方（本人だけ）

`NOAH_REFERRAL=on`。計算枠（`NOAH_COMPUTE_POOL`）も開いている時だけ動く。**次の 2 つが本番で動くまで開けない。**先に開けると、作り物のアカウントでお礼を取られる。

- eSIM の 1 回線で 1 人と見分ける仕組み（端末の証明つきの `esim_device_entitlements`）。
- 月の請求（アキラ決済の `live` の eSIM の月額）。

閉じている時、画面は何も出さず、D1 も読まない。戻す時は、値を消す。渡したお礼と記録は残る。

## 作っていない物

- 現金のお礼（ニューロンにするのは仮の決め。R-noah-launch-05。本人が現金と言えば変える）。実際のお金を出す時は、本人の許可が要る。
- 偽のアカウントと分かった後の取り消しの操作（設計書の 4 章「失敗時」）。開ける前に要るかを、本人と決める。
- iPhone の人の扱い。iPhone で eSIM を入れた記録は `esim_ios_install_declarations`（本人の申告）に入り、`esim_device_entitlements` の回線の印は付かない。今の条件では、紹介された人が iPhone だけを使うと、月額を払って仕事を終えても、待ったままになる。申告は端末の証明ではないので、そのまま条件に足さない。何を回線の印と見るかを、開ける前に本人と決める。
- 定期便の差し引きで eSIM の月額を払った人の扱い。今は「払った」に数えない。

## 試験

`node --experimental-strip-types --test tests/noah-referral.test.mjs`。同じ人・同じ回線で 1 回、同時に 2 つ届いた時（条件の確かめと、月の上限の境目）、台帳に書けなかった時に「受け取った」と数えない事、書いた後に返事だけ切れた時、自分を紹介できない、前の人に出ない、条件の前に出ない、途中で切れた時、月の上限、閉じた時（設定が空・`off`・計算枠が閉）、表に直接書いた時、紹介の前の仕事だけの時、eSIM のサインインの画面、画面の文。
