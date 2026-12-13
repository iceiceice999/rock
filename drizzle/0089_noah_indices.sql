CREATE TABLE IF NOT EXISTS noah_indices (
 id TEXT PRIMARY KEY NOT NULL, agent TEXT NOT NULL, owner TEXT NOT NULL, formula TEXT NOT NULL,
 created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS noah_indices_formula ON noah_indices(agent,owner,formula);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS noah_index_follows (
 index_id TEXT NOT NULL REFERENCES noah_indices(id) ON DELETE CASCADE,
 follower TEXT NOT NULL, PRIMARY KEY(index_id, follower)
);
