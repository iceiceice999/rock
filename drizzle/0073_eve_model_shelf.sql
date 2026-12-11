-- Eve のモデルの棚の台帳・月ごとの工程 1 件の値段・影の計算の記録（task 247。設計: docs/noah/model-shelf-design-20261211.md の 1.8・2.6）。
-- 本番 D1 への適用は AGENTS.md §6 の決まりに従う（足すだけの migration。task 247 の PR では当てていない）。適用前の D1 では、コードは影の記録を「準備中」として読みも書きもしない（lib/eve-step-shadow.ts）。
-- 既存の表は、列も意味も変えない。何度流しても定義が変わらない（CREATE ... IF NOT EXISTS だけ）。
-- 値の形: お金は円の 1,000 分の 1 の整数（milli_yen）。割合は bps（1 万分の 1）の整数。時刻は epoch ミリ秒。月は日本時間の 'YYYY-MM'。
-- 本文（依頼・成果）を置く列は、どの表にも無い。人の ID も持たない。
-- 例題に通ったか・検収に通ったかは Jev の結果の写し。Eve はここに合格を書かない（AGENTS.md §7）。

-- 棚の台帳（設計書 2.6）。モデルごと・工程ごとに 1 行。chooseShelfModel（lib/eve-model-shelf.ts）の入力の元。
CREATE TABLE IF NOT EXISTS eve_model_shelf (
  model_ref TEXT NOT NULL CHECK (length(model_ref) BETWEEN 1 AND 200),
  step_ref TEXT NOT NULL CHECK (length(step_ref) BETWEEN 1 AND 200),
  owner_kind TEXT NOT NULL CHECK (owner_kind IN ('own', 'provider', 'user')),
  exam_passed INTEGER NOT NULL CHECK (exam_passed IN (0, 1)),
  exam_score_bps INTEGER NOT NULL CHECK (exam_score_bps BETWEEN 0 AND 10000),
  exam_measured_at INTEGER,
  exam_device TEXT CHECK (exam_device IS NULL OR length(exam_device) <= 200),
  accepted_30d INTEGER NOT NULL DEFAULT 0 CHECK (accepted_30d >= 0),
  attempts_30d INTEGER NOT NULL DEFAULT 0 CHECK (attempts_30d >= accepted_30d),
  cost_milli_yen_30d INTEGER NOT NULL DEFAULT 0 CHECK (cost_milli_yen_30d BETWEEN 0 AND 1000000000000),
  median_seconds INTEGER NOT NULL DEFAULT 0 CHECK (median_seconds >= 0),
  on_time_bps INTEGER CHECK (on_time_bps IS NULL OR on_time_bps BETWEEN 0 AND 10000),
  sponsor_tier INTEGER NOT NULL DEFAULT 0 CHECK (sponsor_tier IN (0, 30, 50, 100)),
  sponsor_starts_at INTEGER,
  sponsor_ends_at INTEGER,
  training_manifest TEXT CHECK (training_manifest IS NULL OR length(training_manifest) <= 200),
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (model_ref, step_ref),
  CHECK (owner_kind <> 'own' OR sponsor_tier = 0),
  CHECK (training_manifest IS NULL OR owner_kind = 'own'),
  CHECK ((sponsor_tier = 0) = (sponsor_starts_at IS NULL)),
  CHECK ((sponsor_starts_at IS NULL) = (sponsor_ends_at IS NULL)),
  CHECK (sponsor_ends_at IS NULL OR sponsor_ends_at > sponsor_starts_at)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS eve_model_shelf_step ON eve_model_shelf (step_ref, exam_passed);
--> statement-breakpoint
-- 工程 1 件の値段（設計書 1.2・1.6）。工程・段・月ごとに 1 行。月の 1 日に 1 回だけ決める。
CREATE TABLE IF NOT EXISTS eve_step_prices (
  step_ref TEXT NOT NULL CHECK (length(step_ref) BETWEEN 1 AND 200),
  bucket TEXT NOT NULL CHECK (bucket IN ('S', 'M', 'L')),
  month TEXT NOT NULL CHECK (month GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]'),
  reference_model_ref TEXT NOT NULL CHECK (length(reference_model_ref) BETWEEN 1 AND 200),
  baseline_milli_yen INTEGER NOT NULL CHECK (baseline_milli_yen BETWEEN 0 AND 1000000000000),
  accepted INTEGER NOT NULL CHECK (accepted >= 20),
  attempts INTEGER NOT NULL CHECK (attempts >= accepted),
  markup_bps INTEGER NOT NULL CHECK (markup_bps >= 0),
  price_milli_yen INTEGER NOT NULL CHECK (price_milli_yen BETWEEN 0 AND 1000000000000 AND price_milli_yen % 100 = 0),
  own_price_milli_yen INTEGER NOT NULL CHECK (own_price_milli_yen % 100 = 0 AND own_price_milli_yen <= price_milli_yen),
  decided_at INTEGER NOT NULL,
  PRIMARY KEY (step_ref, bucket, month)
);
--> statement-breakpoint
-- 影の計算の記録（設計書 1.8 の 1）。クラウドの 1 件の実行が終わるたびに 1 行。請求は変えない。今ある仕事の記録（work_jobs の JSON）は変えない。
-- step_price_milli_yen が NULL の時は、reason に出せなかった理由がある。accepted は Jev の検収の結果の写しで、取れるまで NULL。
CREATE TABLE IF NOT EXISTS eve_step_shadow (
  work_id TEXT PRIMARY KEY NOT NULL CHECK (length(work_id) = 36),
  step_ref TEXT CHECK (step_ref IS NULL OR length(step_ref) BETWEEN 1 AND 64),
  bucket TEXT CHECK (bucket IS NULL OR bucket IN ('S', 'M', 'L')),
  run_state TEXT NOT NULL CHECK (run_state IN ('returned', 'failed', 'cancelled', 'unknown')),
  model_ref TEXT CHECK (model_ref IS NULL OR length(model_ref) BETWEEN 1 AND 200),
  owner_kind TEXT NOT NULL CHECK (owner_kind IN ('own', 'provider', 'user')),
  input_tokens INTEGER CHECK (input_tokens IS NULL OR input_tokens >= 0),
  output_tokens INTEGER CHECK (output_tokens IS NULL OR output_tokens >= 0),
  neurons INTEGER CHECK (neurons IS NULL OR neurons >= 0),
  cost_milli_yen INTEGER CHECK (cost_milli_yen IS NULL OR cost_milli_yen BETWEEN 0 AND 1000000000000),
  charged_milli_yen INTEGER NOT NULL CHECK (charged_milli_yen BETWEEN 0 AND 1000000000000),
  markup_bps INTEGER NOT NULL CHECK (markup_bps >= 0),
  baseline_milli_yen INTEGER CHECK (baseline_milli_yen IS NULL OR baseline_milli_yen BETWEEN 0 AND 1000000000000),
  step_price_milli_yen INTEGER CHECK (step_price_milli_yen IS NULL OR (step_price_milli_yen BETWEEN 0 AND 1000000000000 AND step_price_milli_yen % 100 = 0)),
  reason TEXT CHECK (reason IS NULL OR reason IN ('no-step', 'no-usage', 'no-acceptance', 'too-large', 'too-few-samples', 'model-named-by-user')),
  accepted INTEGER CHECK (accepted IS NULL OR accepted IN (0, 1)),
  created_at INTEGER NOT NULL,
  CHECK ((step_price_milli_yen IS NULL) = (reason IS NOT NULL)),
  CHECK (step_price_milli_yen IS NULL OR baseline_milli_yen IS NOT NULL),
  CHECK (reason IS NOT 'no-step' OR step_ref IS NULL),
  CHECK (bucket IS NULL OR input_tokens IS NOT NULL)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS eve_step_shadow_samples ON eve_step_shadow (step_ref, bucket, owner_kind, created_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS eve_step_shadow_created ON eve_step_shadow (created_at);
