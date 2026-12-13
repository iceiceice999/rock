-- こどもの Ark と年輪（作業票 286。設計: docs/noah/pass-cabin-ark-20261213.md の 8 章）。足すだけ。
-- こどもの登録は、親（eSIM の人）の持ち物の一部。持つのは、呼び名（20 字まで）と、生まれた年と月だけ。
-- 消した登録（state = removed）は、親・呼び名・生まれた年月を空にし、年輪の行だけを残す（だれの物か分からない形）。
CREATE TABLE IF NOT EXISTS noah_ark_children (
  id TEXT PRIMARY KEY NOT NULL,
  parent_owner_id TEXT,
  label TEXT CHECK(label IS NULL OR length(label) BETWEEN 1 AND 20),
  birth_month TEXT CHECK(birth_month IS NULL OR birth_month GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]'),
  registered_at INTEGER NOT NULL,
  state TEXT NOT NULL CHECK(state IN ('active','graduated','removed')),
  removed_at INTEGER,
  CHECK((state = 'removed' AND parent_owner_id IS NULL AND label IS NULL AND birth_month IS NULL AND removed_at IS NOT NULL)
     OR (state <> 'removed' AND parent_owner_id IS NOT NULL AND label IS NOT NULL AND birth_month IS NOT NULL AND removed_at IS NULL))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_ark_children_parent ON noah_ark_children(parent_owner_id, state);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS noah_ark_rings (
  child_id TEXT NOT NULL,
  month TEXT NOT NULL CHECK(month GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]'),
  PRIMARY KEY (child_id, month)
);
