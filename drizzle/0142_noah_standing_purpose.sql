-- Noah: 続けて任せる Agent に、「稼ぐ」の印を足す（2026-12-25。W-eve-earn-phrase-3。R-eve-goal-agent-07）。
-- Adds the purpose mark to standing agents. Additive only.
-- 足すだけの migration。今ある行は purpose が空（NULL）のままで、動きは変わらない。稼ぐための別の表は作らない。
-- 「稼ぐ」の印の Agent は、本人 1 人に 1 つ。画面ではなく、下の一意の索引で守る。
ALTER TABLE noah_standing_agents ADD COLUMN purpose TEXT CHECK (purpose IS NULL OR purpose = 'earn');
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS noah_standing_agents_earn ON noah_standing_agents(owner_id) WHERE purpose = 'earn';
