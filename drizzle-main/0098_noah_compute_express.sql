ALTER TABLE noah_compute_pool_jobs ADD COLUMN speed TEXT NOT NULL DEFAULT 'normal'
  CHECK (speed IN ('normal', 'express', 'express-wide'));
--> statement-breakpoint
ALTER TABLE noah_compute_pool_jobs ADD COLUMN surcharge_bps INTEGER NOT NULL DEFAULT 0
  CHECK (typeof(surcharge_bps) = 'integer' AND surcharge_bps BETWEEN 0 AND 100000);
