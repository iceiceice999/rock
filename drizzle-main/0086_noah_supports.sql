-- 応援（作業票 284。設計: docs/noah/pass-cabin-ark-20261213.md の 5.3・6.2）。足すだけ。今ある表は変えない。
-- お金の行は、アキラ決済の明細の行（noah_akira_lines。kind='purchase'、detail に support）。この表は、応援の状態とお礼のニューロンだけを持つ。
-- thanks_neurons はお礼の数、thanks_given は渡した数（1 日の上限で、何日かに分けて渡す）。thanks_at は渡し終えた時刻。
CREATE TABLE IF NOT EXISTS noah_supports (
  id TEXT PRIMARY KEY NOT NULL,
  owner_id TEXT NOT NULL,
  family_key TEXT NOT NULL,
  creator_owner_id TEXT NOT NULL,
  amount_minor INTEGER NOT NULL CHECK(amount_minor >= 1),
  line_id TEXT NOT NULL UNIQUE,
  state TEXT NOT NULL CHECK(state IN ('pending','charged','cancelled')),
  thanks_neurons INTEGER NOT NULL CHECK(thanks_neurons >= 0),
  thanks_given INTEGER NOT NULL DEFAULT 0,
  thanks_at INTEGER,
  created_at INTEGER NOT NULL,
  settled_at INTEGER,
  CHECK(owner_id <> creator_owner_id),
  CHECK(thanks_given >= 0 AND thanks_given <= thanks_neurons)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_supports_family ON noah_supports(family_key, state);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_supports_owner ON noah_supports(owner_id, created_at);
