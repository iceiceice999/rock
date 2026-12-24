# 353 — まだ手を付けていない作業票を、今の main に合わせて進める（299・301・302・303）

作成: 2026-12-24（Claude Opus）。実装する人: Codex。前提: 350。1 枚ずつ、別の PR にする。元の票の本文に従い、下の「直し」だけ、こちらが勝つ。

| 順 | 票 | 直し（2026-12-24） |
| --- | --- | --- |
| 1 | [299](299-noah-reward-lens.md) Dove の選び方 | `noahRewardOrder(owner)` を呼ぶのは、350 の `earn.sources.read` の前ではなく、Agent への文を作る所（`handPromptLines` の後ろに「本人が選んだ順」を 1 行足す）。`safe_terms` は `noahEarnRule` の結果から: `allowed` 1・`accepted` 0.5・`silent` 0.3・`forbidden` 0・`unknown` は `null`。`no_touch` は 294 が main にあるので、`noah-blueprint-touch` と同じ関数から取る。会社の道の稼ぎ方は、並べない（2026-12-18） |
| 2 | [301](301-mii-make-and-approve.md) 端末だけで Agent を作る・許可を出す | 298 は main にある。12-15 の後に、Codex が `noah-lite/approvals.py` を足している。**許可の口を 2 つ作らず、`approvals.py` に `/api/noah/trust` の待ちを足す。** 分身（328〜332）の質問は、この票では出さない |
| 3 | [303](303-noah-own-device-ring.md) 自分の端末の輪 | 文書だけ。350・351 の「本人の端末が、鍵で取りに来る」形を、同じ土台として書く。新しい鍵の仕組みを考えない |
| 4 | [302](302-mii-box-and-agent-only-network.md) mii の箱・通信の行き先 | 文書と調べ物だけ。人が買う・申し込む所は「本人」と書いて止める |

終わりごとに、索引の ✅・`CHANGELOG.md`・年表の点の状態を直す。4 枚が終わったら、[289](289-timeline-open-sweep.md)（年表の「まだ無い」を新しい順に 5 つずつ）を続ける。2026-12-24 の時点で、まだコードになっていない点は 309、先に直す仮の点は 8。289 で作る時は、2026-12-21 の「日常の利用は無料」と、12-22 の「市場も M&A も足さない」に合わない古い点を、`replaced` に直してから選ぶ。
