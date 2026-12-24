CREATE TABLE IF NOT EXISTS noah_identity_seals (
  id TEXT PRIMARY KEY NOT NULL,
  owner_id TEXT NOT NULL,
  kid TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('passport','drivers_license')),
  country TEXT NOT NULL CHECK(length(country) = 2),
  bytes INTEGER NOT NULL CHECK(bytes BETWEEN 1 AND 11000000),
  expires_on TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  deleted_at INTEGER
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_identity_seals_owner ON noah_identity_seals(owner_id, deleted_at);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS noah_identity_seals_new_id BEFORE INSERT ON noah_identity_seals
WHEN EXISTS (SELECT 1 FROM noah_identity_seals WHERE id = NEW.id)
BEGIN SELECT RAISE(ABORT,'identity seal id is taken'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS noah_identity_seals_limit BEFORE INSERT ON noah_identity_seals
WHEN (SELECT COUNT(*) FROM noah_identity_seals WHERE owner_id = NEW.owner_id AND deleted_at IS NULL) >= 2
BEGIN SELECT RAISE(ABORT,'identity seal limit'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS noah_identity_seals_fixed BEFORE UPDATE ON noah_identity_seals
WHEN OLD.deleted_at IS NOT NULL OR NEW.deleted_at IS NULL OR NEW.id IS NOT OLD.id OR NEW.owner_id IS NOT OLD.owner_id
  OR NEW.kid IS NOT OLD.kid OR NEW.kind IS NOT OLD.kind OR NEW.country IS NOT OLD.country OR NEW.bytes IS NOT OLD.bytes
  OR NEW.expires_on IS NOT OLD.expires_on OR NEW.created_at IS NOT OLD.created_at
BEGIN SELECT RAISE(ABORT,'identity seal is fixed'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS noah_identity_seals_kept BEFORE DELETE ON noah_identity_seals
BEGIN SELECT RAISE(ABORT,'identity seal record is kept'); END;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS noah_identity_handovers (
  id TEXT PRIMARY KEY NOT NULL,
  owner_id TEXT NOT NULL,
  seal_id TEXT,
  destination TEXT NOT NULL,
  destination_revision INTEGER NOT NULL CHECK(destination_revision >= 1),
  level TEXT NOT NULL CHECK(level IN ('contact','payout','document')),
  fields TEXT NOT NULL CHECK(json_valid(fields) AND json_type(fields) = 'array'),
  mandate_id TEXT,
  state TEXT NOT NULL CHECK(state IN ('started','sent','failed','unknown')),
  created_at INTEGER NOT NULL,
  settled_at INTEGER,
  CHECK((state = 'started') = (settled_at IS NULL))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_identity_handovers_owner ON noah_identity_handovers(owner_id, created_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS noah_identity_handovers_seal ON noah_identity_handovers(owner_id, destination, seal_id);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS noah_identity_handovers_new_id BEFORE INSERT ON noah_identity_handovers
WHEN EXISTS (SELECT 1 FROM noah_identity_handovers WHERE id = NEW.id)
BEGIN SELECT RAISE(ABORT,'immutable identity handover'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS noah_identity_handovers_begin BEFORE INSERT ON noah_identity_handovers
WHEN NEW.state <> 'started'
BEGIN SELECT RAISE(ABORT,'identity handover starts as started'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS noah_identity_handovers_settle BEFORE UPDATE ON noah_identity_handovers
WHEN OLD.state <> 'started' OR NEW.id IS NOT OLD.id OR NEW.owner_id IS NOT OLD.owner_id OR NEW.seal_id IS NOT OLD.seal_id
  OR NEW.destination IS NOT OLD.destination OR NEW.destination_revision IS NOT OLD.destination_revision
  OR NEW.level IS NOT OLD.level OR NEW.fields IS NOT OLD.fields OR NEW.mandate_id IS NOT OLD.mandate_id
  OR NEW.created_at IS NOT OLD.created_at
BEGIN SELECT RAISE(ABORT,'immutable identity handover'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS noah_identity_handovers_kept BEFORE DELETE ON noah_identity_handovers
BEGIN SELECT RAISE(ABORT,'immutable identity handover'); END;
