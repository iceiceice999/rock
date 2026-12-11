-- Eve: 学習の入口の表（下書き。2026-12-11）。設計: docs/noah/model-shelf-design-20261211.md の 3.5。作業票: codex/tasks/246-eve-learning-gate.md。
-- Eve learning gate draft: consents (purpose 'specialist-training'), decisions (eligible or not, no text), batches.
-- これは移行（migration）ではない。移行には入れていない。drizzle/ と drizzle-main/ に置かない。置くと、次の公開で本番の D1 に当たる（AGENTS.md §8）。
-- 本番の D1 に当てるのは、本人の許可の後（AGENTS.md §6）。
-- 2026-12-11（task 248）: 同じ定義の移行を drizzle/0072_eve_learning_gate.sql に置いた（本番には当てていない）。2 つが同じ事は tests/eve-learning-store.test.mjs が確かめる。
-- 試験は、この file をメモリの SQLite に 2 回流して使う（tests/eve-learning-gate.test.mjs）。2 回流しても定義が変わらないよう、全部 IF NOT EXISTS。
-- 本文は D1 に入れない。持つのは hash と、R2 の置き場の鍵だけ（設計書 3.4）。

-- 1. 学習への同意（成果データの提供とは別の表。目的が違うので、同意も別に取る）
CREATE TABLE IF NOT EXISTS eve_learning_consents (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
  owner_scope TEXT NOT NULL CHECK (length(owner_scope) = 73),
  purpose TEXT NOT NULL CHECK (purpose = 'specialist-training'),
  step_refs_json TEXT NOT NULL CHECK (json_valid(step_refs_json)),
  notice_version TEXT NOT NULL,                 -- 同意した注意の文の版
  third_party_free INTEGER NOT NULL CHECK (third_party_free IN (0, 1)),
  starts_at INTEGER NOT NULL,
  ends_at INTEGER NOT NULL CHECK (ends_at > starts_at),
  revoked_at INTEGER,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS eve_learning_consents_owner ON eve_learning_consents (owner_scope, revoked_at);
--> statement-breakpoint

-- 2. 判定の結果（通った物も、通らなかった物も 1 行。本文は持たない）
CREATE TABLE IF NOT EXISTS eve_learning_decisions (
  work_id TEXT NOT NULL,
  step_ref TEXT NOT NULL,
  owner_scope TEXT NOT NULL CHECK (length(owner_scope) = 73),
  gate_version TEXT NOT NULL,                   -- 'eve-learning-gate/1'
  eligible INTEGER NOT NULL CHECK (eligible IN (0, 1)),
  reasons_json TEXT NOT NULL CHECK (json_valid(reasons_json)),
  consent_id TEXT,                              -- 通った時だけ
  text_sha256 TEXT NOT NULL CHECK (length(text_sha256) = 64),
  object_key TEXT,                              -- 通った時だけ。R2 の置き場の鍵
  decided_at INTEGER NOT NULL,
  removed_at INTEGER,                           -- 取り消しで本文を消した時
  PRIMARY KEY (work_id, step_ref, gate_version),
  CHECK ((eligible = 1) = (consent_id IS NOT NULL)),
  CHECK ((eligible = 1) OR (object_key IS NULL))
);
--> statement-breakpoint

-- 3. 学習の束（どの記録で、どの差分を作ったか）
CREATE TABLE IF NOT EXISTS eve_learning_batches (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
  step_ref TEXT NOT NULL,
  gate_version TEXT NOT NULL,
  record_count INTEGER NOT NULL CHECK (record_count >= 1),
  records_sha256 TEXT NOT NULL CHECK (length(records_sha256) = 64),  -- 中の text_sha256 を並べた物の hash（lib/eve-learning-gate.ts の learningBatchDigest）
  base_ref TEXT NOT NULL,                       -- 土台の版と hash
  adapter_sha256 TEXT,                          -- 学習が終わった時
  jev_accepted INTEGER CHECK (jev_accepted IS NULL OR jev_accepted IN (0, 1)),
  created_at INTEGER NOT NULL
);
