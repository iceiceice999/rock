-- Noah: 分身（本人の代わりに「進めていい？」に答える Agent。作業票 328〜332。docs/noah/proxy-agent-design-20261224.md）。
-- 表を足すだけ。既存の表は変えない。何も入っていない DB に 2 回流しても、定義は変わらない。
-- 文（言葉・質問・戻し方・一言・呼び名）は、暗号（*_cipher。鍵は NOAH_BUNSHIN_KEY）の中にだけ置く。
-- 本番 D1 への適用は、AGENTS.md §6 の「足す migration」の手順で行う。設定（NOAH_BUNSHIN*）は閉じたまま。

-- 本人の分身の設定と状態。行が無い本人は、分身を作っていない。
CREATE TABLE IF NOT EXISTS noah_bunshin_owners (
  owner_id TEXT PRIMARY KEY NOT NULL CHECK (length(owner_id) BETWEEN 1 AND 200),
  state TEXT NOT NULL CHECK (state IN ('on', 'resting', 'frozen')),
  rest_reason TEXT CHECK (rest_reason IS NULL OR rest_reason IN ('owner', 'idle', 'panic')),
  answer_decided INTEGER NOT NULL DEFAULT 0 CHECK (answer_decided IN (0, 1)),
  answer_provisional INTEGER NOT NULL DEFAULT 0 CHECK (answer_provisional IN (0, 1)),
  revoke_window_ms INTEGER NOT NULL DEFAULT 86400000 CHECK (revoke_window_ms BETWEEN 3600000 AND 259200000),
  min_rate INTEGER NOT NULL DEFAULT 90 CHECK (min_rate BETWEEN 80 AND 100),
  default_audience TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(default_audience) AND json_type(default_audience) = 'array'),
  consent_version TEXT NOT NULL CHECK (length(consent_version) BETWEEN 1 AND 40),
  consented_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
  CHECK ((state = 'resting') = (rest_reason IS NOT NULL)),
  CHECK (answer_provisional = 0 OR answer_decided = 1)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_bunshin_owners_state ON noah_bunshin_owners(state, last_seen_at);
--> statement-breakpoint
-- 組（本人 → 聞く人）。招待の合言葉は、SHA-256 だけを置く。組になったら消す。
CREATE TABLE IF NOT EXISTS noah_bunshin_pairs (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
  owner_id TEXT NOT NULL CHECK (length(owner_id) BETWEEN 1 AND 200),
  asker_id TEXT CHECK (asker_id IS NULL OR length(asker_id) BETWEEN 1 AND 200),
  state TEXT NOT NULL CHECK (state IN ('invited', 'active', 'ended')),
  end_reason TEXT CHECK (end_reason IS NULL OR end_reason IN ('owner', 'asker', 'expired', 'panic', 'operator')),
  invite_sha256 TEXT CHECK (invite_sha256 IS NULL OR length(invite_sha256) = 64),
  owner_label_cipher TEXT NOT NULL CHECK (length(owner_label_cipher) <= 2048),
  asker_label_cipher TEXT CHECK (asker_label_cipher IS NULL OR length(asker_label_cipher) <= 2048),
  invited_at INTEGER NOT NULL,
  accepted_at INTEGER,
  expires_at INTEGER NOT NULL,
  ended_at INTEGER,
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
  CHECK (asker_id IS NULL OR asker_id <> owner_id),
  CHECK (state <> 'invited' OR (asker_id IS NULL AND invite_sha256 IS NOT NULL)),
  CHECK (state <> 'active' OR (asker_id IS NOT NULL AND invite_sha256 IS NULL AND accepted_at IS NOT NULL)),
  CHECK ((state = 'ended') = (end_reason IS NOT NULL))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS noah_bunshin_pairs_active ON noah_bunshin_pairs(owner_id, asker_id) WHERE state = 'active';
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS noah_bunshin_pairs_invite ON noah_bunshin_pairs(invite_sha256) WHERE invite_sha256 IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_bunshin_pairs_owner ON noah_bunshin_pairs(owner_id, state);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_bunshin_pairs_asker ON noah_bunshin_pairs(asker_id, state);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_bunshin_pairs_expiry ON noah_bunshin_pairs(state, expires_at);
--> statement-breakpoint
-- 材料。本文は、取り込みを待つ間（pending）だけ暗号で置く。他の人の行は、置く前に捨てる。
CREATE TABLE IF NOT EXISTS noah_bunshin_sources (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
  owner_id TEXT NOT NULL CHECK (length(owner_id) BETWEEN 1 AND 200),
  kind TEXT NOT NULL CHECK (kind IN ('typed', 'transcript', 'conversation', 'answer')),
  given_kind TEXT CHECK (given_kind IS NULL OR given_kind IN ('decision', 'boundary', 'preference')),
  question_id TEXT CHECK (question_id IS NULL OR length(question_id) = 36),
  body_cipher TEXT CHECK (body_cipher IS NULL OR length(body_cipher) <= 131072),
  body_sha256 TEXT NOT NULL CHECK (length(body_sha256) = 64),
  audience TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(audience) AND json_type(audience) = 'array'),
  consent INTEGER NOT NULL CHECK (consent = 1),
  recorded_at INTEGER NOT NULL,
  received_at INTEGER NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('pending', 'done', 'empty', 'failed')),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  processed_at INTEGER,
  statements INTEGER NOT NULL DEFAULT 0 CHECK (statements >= 0),
  dropped_lines INTEGER NOT NULL DEFAULT 0 CHECK (dropped_lines >= 0),
  CHECK (state = 'pending' OR body_cipher IS NULL),
  CHECK ((state = 'pending') = (processed_at IS NULL)),
  CHECK (kind <> 'answer' OR (given_kind IS NOT NULL AND question_id IS NOT NULL))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS noah_bunshin_sources_body ON noah_bunshin_sources(owner_id, body_sha256);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_bunshin_sources_due ON noah_bunshin_sources(state, received_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_bunshin_sources_owner ON noah_bunshin_sources(owner_id, received_at);
--> statement-breakpoint
-- 本人の言葉。文は暗号。取り下げた・断った言葉は、文を消す（text_cipher を NULL にする）。
CREATE TABLE IF NOT EXISTS noah_bunshin_statements (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
  owner_id TEXT NOT NULL CHECK (length(owner_id) BETWEEN 1 AND 200),
  source_id TEXT NOT NULL CHECK (length(source_id) = 36),
  kind TEXT NOT NULL CHECK (kind IN ('decision', 'boundary', 'preference')),
  text_cipher TEXT CHECK (text_cipher IS NULL OR length(text_cipher) <= 4096),
  said_at INTEGER NOT NULL,
  confirmed_at INTEGER,
  state TEXT NOT NULL CHECK (state IN ('candidate', 'new', 'active', 'held', 'superseded', 'withdrawn', 'rejected')),
  other_id TEXT CHECK (other_id IS NULL OR length(other_id) = 36),
  audience TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(audience) AND json_type(audience) = 'array'),
  private_forced INTEGER NOT NULL DEFAULT 0 CHECK (private_forced IN (0, 1)),
  usable_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
  CHECK (state IN ('withdrawn', 'rejected') OR text_cipher IS NOT NULL),
  CHECK (state <> 'held' OR other_id IS NOT NULL)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_bunshin_statements_owner ON noah_bunshin_statements(owner_id, state, said_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_bunshin_statements_source ON noah_bunshin_statements(source_id);
--> statement-breakpoint
-- 聞いた事・分身の予想（predicted_*）・聞く人に返した返事（answer_*）・本人の答え・取り消し。文は暗号。
CREATE TABLE IF NOT EXISTS noah_bunshin_questions (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
  pair_id TEXT NOT NULL CHECK (length(pair_id) = 36),
  owner_id TEXT NOT NULL CHECK (length(owner_id) BETWEEN 1 AND 200),
  asker_id TEXT NOT NULL CHECK (length(asker_id) BETWEEN 1 AND 200),
  topic_asked TEXT NOT NULL CHECK (topic_asked IN ('work', 'plan', 'publish', 'money', 'contract', 'irreversible')),
  topic_effective TEXT NOT NULL CHECK (topic_effective IN ('work', 'plan', 'publish', 'money', 'contract', 'irreversible')),
  question_cipher TEXT NOT NULL CHECK (length(question_cipher) <= 8192),
  undo_cipher TEXT CHECK (undo_cipher IS NULL OR length(undo_cipher) <= 4096),
  reversible_claim INTEGER NOT NULL DEFAULT 0 CHECK (reversible_claim IN (0, 1)),
  shadow INTEGER NOT NULL CHECK (shadow IN (0, 1)),
  predicted_kind TEXT NOT NULL CHECK (predicted_kind IN ('decided', 'provisional', 'ask')),
  predicted_value TEXT CHECK (predicted_value IS NULL OR predicted_value IN ('ok', 'no')),
  predicted_reason TEXT CHECK (predicted_reason IS NULL OR length(predicted_reason) BETWEEN 1 AND 20),
  answer_kind TEXT NOT NULL CHECK (answer_kind IN ('decided', 'provisional', 'ask')),
  answer_value TEXT CHECK (answer_value IS NULL OR answer_value IN ('ok', 'no')),
  answer_reason TEXT CHECK (answer_reason IS NULL OR length(answer_reason) BETWEEN 1 AND 20),
  evidence TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(evidence) AND json_type(evidence) = 'array'),
  quotes_cipher TEXT CHECK (quotes_cipher IS NULL OR length(quotes_cipher) <= 8192),
  state TEXT NOT NULL CHECK (state IN ('waiting', 'answered', 'expired', 'given', 'provisional', 'confirmed', 'revoked', 'settled', 'unseen', 'withdrawn')),
  owner_verdict TEXT CHECK (owner_verdict IS NULL OR owner_verdict IN ('ok', 'no', 'conditional')),
  owner_note_cipher TEXT CHECK (owner_note_cipher IS NULL OR length(owner_note_cipher) <= 4096),
  verdict_at INTEGER,
  outcome TEXT CHECK (outcome IS NULL OR outcome IN ('hit', 'miss', 'over_ask', 'right_ask')),
  ask_expires_at INTEGER,
  valid_until INTEGER,
  revoke_until INTEGER,
  seen_at INTEGER,
  undo_state TEXT CHECK (undo_state IS NULL OR undo_state IN ('needed', 'undone', 'cannot')),
  undo_at INTEGER,
  undo_note_cipher TEXT CHECK (undo_note_cipher IS NULL OR length(undo_note_cipher) <= 4096),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
  CHECK ((predicted_kind = 'decided') = (predicted_value IS NOT NULL)),
  CHECK ((answer_kind = 'decided') = (answer_value IS NOT NULL)),
  CHECK (shadow = 0 OR answer_kind = 'ask'),
  CHECK (answer_kind <> 'provisional' OR (undo_cipher IS NOT NULL AND reversible_claim = 1 AND revoke_until IS NOT NULL)),
  CHECK (answer_kind <> 'provisional' OR topic_effective IN ('work', 'plan')),
  CHECK (answer_kind = 'ask' OR topic_effective IN ('work', 'plan', 'publish')),
  CHECK ((owner_verdict IS NULL) = (verdict_at IS NULL)),
  CHECK (outcome IS NULL OR owner_verdict IS NOT NULL)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_bunshin_questions_owner ON noah_bunshin_questions(owner_id, state, created_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_bunshin_questions_asker ON noah_bunshin_questions(asker_id, created_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_bunshin_questions_pair ON noah_bunshin_questions(pair_id, created_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_bunshin_questions_rate ON noah_bunshin_questions(owner_id, topic_effective, predicted_kind, verdict_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_bunshin_questions_due ON noah_bunshin_questions(state, revoke_until);
--> statement-breakpoint
-- 種類ごとの開け閉め。行が無い種類は、閉じている。お金・契約・取り返しのつかない事は、開けられない。
CREATE TABLE IF NOT EXISTS noah_bunshin_gates (
  owner_id TEXT NOT NULL CHECK (length(owner_id) BETWEEN 1 AND 200),
  topic TEXT NOT NULL CHECK (topic IN ('work', 'plan', 'publish')),
  decided_open INTEGER NOT NULL DEFAULT 0 CHECK (decided_open IN (0, 1)),
  provisional_open INTEGER NOT NULL DEFAULT 0 CHECK (provisional_open IN (0, 1)),
  decided_closed_reason TEXT CHECK (decided_closed_reason IS NULL OR decided_closed_reason IN ('owner', 'auto_miss')),
  provisional_closed_reason TEXT CHECK (provisional_closed_reason IS NULL OR provisional_closed_reason IN ('owner', 'auto_miss', 'auto_undo')),
  updated_at INTEGER NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
  PRIMARY KEY (owner_id, topic),
  CHECK (provisional_open = 0 OR topic IN ('work', 'plan'))
);
--> statement-breakpoint
-- 1 日 1 問。開いている問いは、本人 1 人に 1 つだけ。分身が自分から出す問い（auto = 1）は、1 日に 1 つだけ。
CREATE TABLE IF NOT EXISTS noah_bunshin_checks (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
  owner_id TEXT NOT NULL CHECK (length(owner_id) BETWEEN 1 AND 200),
  day TEXT NOT NULL CHECK (length(day) = 10),
  auto INTEGER NOT NULL CHECK (auto IN (0, 1)),
  kind TEXT NOT NULL CHECK (kind IN ('aging', 'conflict')),
  statement_id TEXT NOT NULL CHECK (length(statement_id) = 36),
  other_id TEXT CHECK (other_id IS NULL OR length(other_id) = 36),
  state TEXT NOT NULL CHECK (state IN ('open', 'answered', 'skipped')),
  answer TEXT CHECK (answer IS NULL OR answer IN ('same', 'gone', 'new', 'old', 'neither')),
  created_at INTEGER NOT NULL,
  answered_at INTEGER,
  revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
  CHECK ((kind = 'conflict') = (other_id IS NOT NULL)),
  CHECK ((state = 'answered') = (answer IS NOT NULL))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS noah_bunshin_checks_open ON noah_bunshin_checks(owner_id) WHERE state = 'open';
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS noah_bunshin_checks_auto ON noah_bunshin_checks(owner_id, day) WHERE auto = 1;
