-- Noah: 今いる個体の表（作業票 201 の 3.8。docs/noah/agent-genome.md の 6 章。R-noah-gene-01・05）。
-- Noah agent census: one JSON row, recounted at most once per UTC day from the birth ledger. Additive only.
-- 足すだけの migration。今ある表・列・行は変えない。生まれの記録の台帳（noah_agent_births）からいつでも作り直せる写しで、正本ではない。
-- 入れるのは、形質ごとの数・動物の組み合わせごとの台帳の番号・珍しさの分布だけ。個体の名前・人の ID・メールアドレスは入れない。
CREATE TABLE IF NOT EXISTS noah_agent_census (
  id TEXT PRIMARY KEY NOT NULL CHECK (id = 'births'),
  -- 数えた UTC の日（1 日に 1 回だけ数え直す）と、数えた時刻（ミリ秒）。
  day TEXT NOT NULL CHECK (day GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
  computed_at INTEGER NOT NULL,
  census_json TEXT NOT NULL CHECK (json_valid(census_json) AND length(census_json) <= 1500000)
);
