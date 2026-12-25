-- Noah: 入ったお金の出どころと、確かめた着金の証拠（2026-12-25）。
-- Noah income origins for the teikibin ledger, and verified first-earning evidence from any venue. Additive only.
-- 足すだけの migration。今ある表・列・行は変えない。お金は送らない。生の取引番号・口座番号は持たない（識別番号は、サーバーの鍵 NOAH_FIRST_EARNING_KEY の HMAC-SHA256）。
-- 決まり: docs/precedents/rulings/noah-distribution.md の R-04、docs/precedents/rulings/noah-free-paid.md の R-03。

-- 定期便の台帳の、入金の元。入金の行 1 つに 1 つ。会社が受け取ってよい 3 つ（完成した製品の代金・eSIM の利用料・丸ごとの売り買いの手数料。R-noah-fees-02）だけ。
-- 応援と寄付（作った人へ渡る）・本人の名義の仕事の入金・入会の時に払うお金・後から入った人のお金、という種類は無い（先の人へ配る形にしない）。
CREATE TABLE IF NOT EXISTS noah_teikibin_entry_origins (
  entry_id TEXT PRIMARY KEY NOT NULL REFERENCES noah_teikibin_entries(id),
  origin TEXT NOT NULL CHECK (origin IN ('product_price', 'esim_fee', 'title_sale_fee')),
  -- 「会社の売上である」と確かめた運営。
  confirmed_by TEXT NOT NULL CHECK (length(confirmed_by) BETWEEN 1 AND 256),
  recorded_at INTEGER NOT NULL
);
--> statement-breakpoint
-- 「最初の入金」の証拠。売り場（venue）はココナラに限らない。確かめた人・仕組み（verified_by）が無い行は作れない。
-- kind: order は注文を確かめた記録（着金ではない）。payout は売り場の払い出し、bank は銀行の着金。
CREATE TABLE IF NOT EXISTS noah_first_earning_receipts (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(id) BETWEEN 1 AND 64),
  owner_scope TEXT NOT NULL REFERENCES noah_first_earnings(owner_scope),
  venue TEXT NOT NULL CHECK (length(venue) BETWEEN 2 AND 40),
  kind TEXT NOT NULL CHECK (kind IN ('order', 'payout', 'bank')),
  external_digest TEXT NOT NULL CHECK (length(external_digest) = 64),
  amount_yen INTEGER CHECK (amount_yen IS NULL OR amount_yen BETWEEN 1 AND 1000000000),
  received_on TEXT CHECK (received_on IS NULL OR length(received_on) = 10),
  verified_by TEXT NOT NULL CHECK (length(verified_by) BETWEEN 1 AND 256),
  verified_at INTEGER NOT NULL,
  -- この証拠で最初の入金になる前の段。取り消した時に、ここへ戻す。
  from_stage TEXT NOT NULL CHECK (from_stage IN ('preparing','contracted','delivered','payout_pending','bank_reported')),
  voided_at INTEGER,
  CHECK ((kind = 'order') = (amount_yen IS NULL)),
  CHECK ((kind = 'order') = (received_on IS NULL))
);
--> statement-breakpoint
-- 同じ売り場の同じ番号は、取り消していない物の中で 1 つ（同じ着金を 2 回数えない）。
CREATE UNIQUE INDEX IF NOT EXISTS noah_first_earning_receipts_external ON noah_first_earning_receipts(venue, external_digest) WHERE voided_at IS NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_first_earning_receipts_owner ON noah_first_earning_receipts(owner_scope, verified_at);
