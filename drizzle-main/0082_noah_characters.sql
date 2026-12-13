CREATE TABLE IF NOT EXISTS noah_character_items (
  owner_id TEXT NOT NULL, character_id TEXT NOT NULL,
  source TEXT NOT NULL CHECK(source IN ('egg','puzzle','grant')),
  obtained_at INTEGER NOT NULL,
  PRIMARY KEY (owner_id, character_id)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS noah_character_worn (
  owner_id TEXT NOT NULL,
  slot TEXT NOT NULL CHECK(slot = 'companion' OR (slot LIKE 'agent:%' AND length(slot) > 6)),
  character_id TEXT NOT NULL, updated_at INTEGER NOT NULL,
  PRIMARY KEY (owner_id, slot)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS noah_egg_tickets (
  owner_id TEXT PRIMARY KEY NOT NULL,
  tickets INTEGER NOT NULL CHECK(tickets >= 0), updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS noah_egg_pity (
  owner_id TEXT NOT NULL, banner_id TEXT NOT NULL,
  misses INTEGER NOT NULL CHECK(misses >= 0),
  PRIMARY KEY (owner_id, banner_id)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS noah_egg_draws (
  id TEXT PRIMARY KEY NOT NULL, owner_id TEXT NOT NULL, banner_id TEXT NOT NULL, character_id TEXT NOT NULL,
  rarity INTEGER NOT NULL CHECK(rarity BETWEEN 1 AND 3),
  duplicate INTEGER NOT NULL CHECK(duplicate IN (0,1)),
  paid_with TEXT NOT NULL CHECK(paid_with IN ('ticket','yen')),
  price_minor INTEGER NOT NULL CHECK(price_minor >= 0),
  misses_before INTEGER NOT NULL CHECK(misses_before >= 0),
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_egg_draws_owner ON noah_egg_draws(owner_id, created_at);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS noah_egg_draws_no_update BEFORE UPDATE ON noah_egg_draws
BEGIN SELECT RAISE(ABORT,'immutable egg draw'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS noah_egg_draws_no_delete BEFORE DELETE ON noah_egg_draws
BEGIN SELECT RAISE(ABORT,'immutable egg draw'); END;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS noah_puzzle_progress (
  owner_id TEXT NOT NULL, period_index INTEGER NOT NULL, character_id TEXT NOT NULL,
  pieces INTEGER NOT NULL CHECK(pieces BETWEEN 0 AND 511),
  duplicates INTEGER NOT NULL CHECK(duplicates >= 0),
  last_day TEXT NOT NULL CHECK(last_day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  completed_at INTEGER,
  PRIMARY KEY (owner_id, period_index)
);
