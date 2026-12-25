CREATE TABLE IF NOT EXISTS noah_reward_lens_sets (
  id text PRIMARY KEY NOT NULL,
  owner_id text NOT NULL,
  name text NOT NULL,
  weights text NOT NULL,
  parent_a text,
  parent_b text,
  active integer NOT NULL DEFAULT 0 CHECK (active BETWEEN 0 AND 1),
  revision integer NOT NULL DEFAULT 1,
  created_at integer NOT NULL,
  updated_at integer NOT NULL
);
CREATE INDEX IF NOT EXISTS noah_reward_lens_owner_idx ON noah_reward_lens_sets (owner_id, id);
CREATE UNIQUE INDEX IF NOT EXISTS noah_reward_lens_active_idx ON noah_reward_lens_sets (owner_id) WHERE active <> 0;
