## Eve — 報酬システム（3-Way Compensation System）

報酬システムは、架空の収益見積もりを扱い、受取状態と領収書状態を別個に追跡する。 **3 役** の利益分配（Creator 60%、Operator 40%、Fee 10%）で、**複合識別子**（`phase|reference|id`）で正確なマッチングを実現。

**設計日**: 2026-12-30（本稿最終改訂）

### 設計概要
- **revenue estimation** と **received funds** を別扱いで、早期の確定を避ける
- 3 つの鍵となる状態：**not-received（estimated）**、**received（TX-1）**、**refunded（不明額）**
- 領収書 ID 単独ではなく、**複合識別子**でマッチング
- 小数点以下を複数の受け手で分割する際、事前定義された**四捨五入単位**を使用

### 計算フロー（3-Way Split）
1. **Fee** = JPY 100（10%、revenue の 1 万分の 1,000）
2. **Profit** = JPY 700（revenue − cost − fee）
3. **Creator** = JPY 420（60%、profit の 6 万分の 6,000）
4. **Operator** = JPY 280（40%、profit の 4 万分の 4,000）
5. **Total Split** = 11,000 bps（Creator 6,000 + Operator 4,000 + Fee 1,000）

### 複合識別子の構造
```
{ phase } + { stage } + { reference }
```
例：`received|work|TX-1`、`refunded|bank|TX-1`

---

## 状態変化のテーブル（3-State Machine）

| フェーズ | 領収書 ID | 状態 (state) | 金額 (Yen) | 計算式 | クリエイター | オペレーター |
|----------|-----------|--------------|------------|--------|--------------|--------------|
| **Initial** | TX-1 | `initial` | 1,000 | base | — | — |
| **Profit** | — | — | 700 | (1000−200−100) | — | — |
| **Distribution** | — | — | — | split by 60/40 | 420 | 280 |
| **Duplicated** | TX-1 | `duplicated` | 1,000 | zero net increase | — | — |
| **Refunded** | TX-1 | `refunded-unknown` | null | back to original | — | — |
| **Finalized** | TX-1 | `finalized` | 800 | post-refund recalc | 480 | 320 |

---

## 重複領収書の処理
**問題**: 架空の領収書 ID "TX-1" が 2 回到着し、2 度目のものが実際に支払われた場合、どうなるか？

| 回 | 状態 | 金額変化 | 記録 |
|---|------|----------|------|
| 1️⃣ | `initial` | +1,000 | `state: 'initial'` |
| 2️⃣ | `duplicated` | +0 (zero increase) | `state: 'duplicated'` |

**解決策**: 2 度目の到着時、**同じ phase+reference+id** の記録が既に存在すれば、**state を 'duplicated' へ昇格**し、**額を 0 増**にする。

---

## 不明額の Refund の処理
**問題**: Refund が発生したが、正確な金額がまだ判明していない場合。

| フェーズ | 領収書 ID | 状態 | 金額 | リンク先 |
|----------|-----------|------|------|----------|
| **Refunded** | TX-1 | `refunded-unknown` | null | `amount: null` |

**解決策**: 不明な Refund は**state を 'refunded-unknown'**とし、**amount を null**にする。最終計算時に再評価。
