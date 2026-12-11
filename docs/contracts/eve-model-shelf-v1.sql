-- Eve: モデルの棚の台帳と、工程 1 件の値段の DDL 案（task 245。設計: docs/noah/model-shelf-design-20261211.md の 1 章・2.6）。
-- Design contract only. 正式な migration ではない。drizzle*/ には入れない。実装する task が、同じ内容を drizzle/ の新しい番号と db/schema.ts へ移す。
-- 本番 D1 への適用は、本人の明示の許可の後（AGENTS.md §6）。
-- 既存の表は、列も意味も変えない。何度流しても定義が変わらない（CREATE ... IF NOT EXISTS だけ）。
-- 値の形: お金は円の 1,000 分の 1 の整数（milli_yen）。割合は bps（1 万分の 1）の整数。時刻は epoch ミリ秒。月は日本時間の 'YYYY-MM'。
-- 計算は lib/eve-step-price.ts と lib/eve-model-shelf.ts。数字（20 件・±20%・0.1 円の単位・掲載の段）は EVE_STEP_PRICE_RULES と同じ。
-- 本文（依頼・成果）を置く列は、どの表にも無い。
-- 影の計算（eve-step-price-shadow/1）は表を作らず、1 件の実行の記録の JSON に stepPriceShadow の鍵で残す案（task 245 の 6 章）。
-- 2026-12-11 追記（task 247）: 下の 2 つの表は、同じ列と制約で移行 drizzle/0072_eve_model_shelf.sql に入った（本番にはまだ当てていない）。
-- 影の計算は JSON ではなく、同じ移行の別の表 eve_step_shadow に書く形に変えた（今ある仕事の記録の JSON を変えないため）。この file は下書きとして残す。

-- ---------------------------------------------------------------------------
-- 棚の台帳（設計書 2.6）。モデルごと・工程ごとに 1 行。chooseShelfModel の入力（ShelfCandidate）の元。
-- 例題に通ったか・検収の件数は Jev の結果の写し。Eve はここに合格を書かない（AGENTS.md §7）。
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS eve_model_shelf (
  model_ref TEXT NOT NULL CHECK(length(model_ref) BETWEEN 1 AND 200),   -- 自社の専門家は土台と差分の hash。他社は提供元の名前と版
  step_ref TEXT NOT NULL CHECK(length(step_ref) BETWEEN 1 AND 200),     -- 工程の名前と、例題の版
  owner_kind TEXT NOT NULL CHECK(owner_kind IN ('own','provider','user')),
  exam_passed INTEGER NOT NULL CHECK(exam_passed IN (0,1)),
  exam_score_bps INTEGER NOT NULL CHECK(exam_score_bps BETWEEN 0 AND 10000),  -- 記録が 20 件に足りない時に、品質の代わりに使う
  exam_measured_at INTEGER,                                            -- 例題を測った時刻
  exam_device TEXT CHECK(exam_device IS NULL OR length(exam_device) <= 200),  -- 例題を測った端末
  accepted_30d INTEGER NOT NULL DEFAULT 0 CHECK(accepted_30d >= 0),     -- 直近 30 日の、検収に通った件数
  attempts_30d INTEGER NOT NULL DEFAULT 0 CHECK(attempts_30d >= accepted_30d),  -- 直近 30 日の、全部の試行の数
  cost_milli_yen_30d INTEGER NOT NULL DEFAULT 0 CHECK(cost_milli_yen_30d BETWEEN 0 AND 1000000000000),  -- 直近 30 日の実費の合計
  median_seconds INTEGER NOT NULL DEFAULT 0 CHECK(median_seconds >= 0),
  on_time_bps INTEGER CHECK(on_time_bps IS NULL OR on_time_bps BETWEEN 0 AND 10000),  -- 期限内に返った割合
  sponsor_tier INTEGER NOT NULL DEFAULT 0 CHECK(sponsor_tier IN (0,30,50,100)),  -- 掲載の段（万円）。自社の物は常に 0
  sponsor_starts_at INTEGER,
  sponsor_ends_at INTEGER,
  training_manifest TEXT CHECK(training_manifest IS NULL OR length(training_manifest) <= 200),  -- 自社の専門家だけ。学習の記録の番号
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (model_ref, step_ref),
  CHECK(owner_kind <> 'own' OR sponsor_tier = 0),                      -- 自社の専門家は「掲載なし」の段（設計書 2.2）
  CHECK(training_manifest IS NULL OR owner_kind = 'own'),
  CHECK((sponsor_tier = 0) = (sponsor_starts_at IS NULL)),             -- 掲載している物にだけ、期間がある
  CHECK((sponsor_starts_at IS NULL) = (sponsor_ends_at IS NULL)),
  CHECK(sponsor_ends_at IS NULL OR sponsor_ends_at > sponsor_starts_at)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS eve_model_shelf_step ON eve_model_shelf (step_ref, exam_passed);
--> statement-breakpoint

-- ---------------------------------------------------------------------------
-- 工程 1 件の値段（設計書 1.2・1.6）。工程・段・月ごとに 1 行。月の 1 日に 1 回だけ決め、月の途中では書き換えない。
-- price は前の月の ±20% の中（stepPriceNextMonth）。own_price は price × 0.7 の切り上げ（ownStepPrice）。
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS eve_step_prices (
  step_ref TEXT NOT NULL CHECK(length(step_ref) BETWEEN 1 AND 200),
  bucket TEXT NOT NULL CHECK(bucket IN ('S','M','L')),
  month TEXT NOT NULL CHECK(month GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]'),
  reference_model_ref TEXT NOT NULL CHECK(length(reference_model_ref) BETWEEN 1 AND 200),  -- 基準のモデル
  baseline_milli_yen INTEGER NOT NULL CHECK(baseline_milli_yen BETWEEN 0 AND 1000000000000),  -- B（検収済み 1 件あたりの実費）
  accepted INTEGER NOT NULL CHECK(accepted >= 20),                     -- B を出した時の、検収に通った件数
  attempts INTEGER NOT NULL CHECK(attempts >= accepted),
  markup_bps INTEGER NOT NULL CHECK(markup_bps >= 0),
  price_milli_yen INTEGER NOT NULL CHECK(price_milli_yen BETWEEN 0 AND 1000000000000 AND price_milli_yen % 100 = 0),
  own_price_milli_yen INTEGER NOT NULL CHECK(own_price_milli_yen % 100 = 0 AND own_price_milli_yen <= price_milli_yen),
  decided_at INTEGER NOT NULL,
  PRIMARY KEY (step_ref, bucket, month)
);
