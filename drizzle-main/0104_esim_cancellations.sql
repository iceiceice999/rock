-- eSIM の解約の受け付け（2026-12-25。R-esim-design-12）。
-- Accepted eSIM cancellations. Additive only. No refund, billing or carrier request is made from this table.
-- 足すだけの migration。今ある表・列・行は変えない。同じ注文の受け付けは 1 行だけ。
-- usable_until が NULL なら、受け付けた時に期限を確かめられなかった。carrier_notice_state の pending は、通信の会社へまだ連絡していない印。
CREATE TABLE IF NOT EXISTS esim_cancellations (
  sky_order_id TEXT PRIMARY KEY NOT NULL CHECK (length(sky_order_id) = 36),
  owner_user_id TEXT NOT NULL CHECK (length(owner_user_id) BETWEEN 1 AND 256),
  cancelled_at INTEGER NOT NULL,
  usable_until INTEGER,
  carrier_notice_state TEXT NOT NULL DEFAULT 'pending' CHECK (carrier_notice_state IN ('pending', 'sent')),
  carrier_notified_at INTEGER,
  CHECK ((carrier_notice_state = 'sent') = (carrier_notified_at IS NOT NULL))
);
