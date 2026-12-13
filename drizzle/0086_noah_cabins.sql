CREATE TABLE IF NOT EXISTS noah_cabin_series (
  family_key TEXT PRIMARY KEY NOT NULL,
  creator_owner_id TEXT NOT NULL,
  supply INTEGER NOT NULL CHECK(supply BETWEEN 100 AND 10000),
  price_neurons INTEGER NOT NULL CHECK(price_neurons BETWEEN 1 AND 1000000000),
  perks TEXT NOT NULL CHECK(json_valid(perks)),
  state TEXT NOT NULL CHECK(state IN ('open','closed')),
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS noah_cabins (
  id TEXT PRIMARY KEY NOT NULL,
  family_key TEXT NOT NULL,
  serial INTEGER NOT NULL CHECK(serial >= 1),
  owner_id TEXT,
  acquired_at INTEGER,
  UNIQUE (family_key, serial),
  UNIQUE (family_key, owner_id)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_cabins_owner ON noah_cabins(owner_id);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS noah_cabin_listings (
  cabin_id TEXT PRIMARY KEY NOT NULL,
  seller_owner_id TEXT NOT NULL,
  price_neurons INTEGER NOT NULL CHECK(price_neurons BETWEEN 1 AND 1000000000),
  listed_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS noah_cabin_trades (
  id TEXT PRIMARY KEY NOT NULL,
  cabin_id TEXT NOT NULL,
  family_key TEXT NOT NULL,
  seller_owner_id TEXT NOT NULL,
  buyer_owner_id TEXT NOT NULL,
  price_neurons INTEGER NOT NULL CHECK(price_neurons BETWEEN 1 AND 1000000000),
  creator_neurons INTEGER NOT NULL CHECK(creator_neurons >= 0),
  lineage_neurons INTEGER NOT NULL CHECK(lineage_neurons >= 0),
  first_sale INTEGER NOT NULL CHECK(first_sale IN (0,1)),
  created_at INTEGER NOT NULL,
  CHECK(creator_neurons + lineage_neurons <= price_neurons)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_cabin_trades_family ON noah_cabin_trades(family_key, created_at);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS noah_cabin_trades_no_update BEFORE UPDATE ON noah_cabin_trades
BEGIN SELECT RAISE(ABORT,'immutable cabin trade'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS noah_cabin_trades_no_delete BEFORE DELETE ON noah_cabin_trades
BEGIN SELECT RAISE(ABORT,'immutable cabin trade'); END;
