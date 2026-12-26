# 406　発言に基づく設計と Noah・Eve の同時利用

2026-12-26。基準版 c1707186。原文と個人の照合結果は Git の外に置く。[判断の手順](../../docs/services/statement-precedents.md)で対象と時期をそろえ、[Noah](../../docs/services/noah-precedent-review.md)と [Eve](../../docs/services/eve-precedent-review.md) の再現手順を読む。

1. 本人の発言、録音の話者、決定記録、担当者の案を区別。論点ごとに全件分類し、訂正後の旧条件、重複、未照合、対象外を数える。主張を実行の許可にはしない。
2. 残り 1 枠へ異なる 2 件を同時に接続しても、上限超過 0。匿名の並列読取は個人表示と分ける。再試行で Pass が欠けず、一覧の続きに他人の行が混ざらない。
3. 拒否をタイムアウト扱いにしない。継続の登録・更新と予定の不一致 0。開始前だけ再待機させ、送信結果不明の仕事は重ねて送らない。期限切れで本人の依頼が消えないことと、期限後の文を再使用しないことを両方検査する。
4. 検査は `node --experimental-strip-types --test tests/statement-precedents.test.mjs tests/noah-connect.test.mjs tests/noah-plan-limits.test.mjs tests/noah-home-first-page.test.mjs tests/noah-home-signals.test.mjs tests/noah-make-candidates.test.mjs tests/eve-engine-router-*.test.mjs tests/eve-need-builder.test.mjs tests/noah-standing-*.test.mjs` と `npm run verify`。合成データの個人別照合、1,000 人を同時に受け付ける試験、実サービスでの成果受領を区別する。
5. 本番での受入は、同時利用時の予算と容量、実際の提供元、本人確認、権限、DB・設定と画面の確認が残る。自動作成と継続の枠を広げていない。異なる 1,000 人が同時に新規利用できるという結論は出さない。
