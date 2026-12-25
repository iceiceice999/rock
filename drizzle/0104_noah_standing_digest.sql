-- 続けて任せる Agent の、開かれない時の知らせ方（W-noah-standing-9）。列を足すだけ。今ある列と行の意味は変えない。
-- digest: 知らせの間隔。day は今までどおり、month は月 1 回のまとめ。本人が開いたら day に戻す。
-- pause_when_unseen: 本人が「見ない時は止めて」を選んだか（1 か 0。初めは 0）。1 の時だけ、30 日開かれないと止める。
-- 「同じ月に 2 回送らない」は、今ある一意の索引（noah_standing_messages_key。鍵は digest:<月>）で守るので、月の列は足さない。
-- 0103_noah_standing_turns.sql の後に当てる。本番への適用は AGENTS.md §6 の手順で行う（この作業では当てない）。
ALTER TABLE noah_standing_agents ADD COLUMN digest TEXT NOT NULL DEFAULT 'day' CHECK (digest IN ('day', 'month'));
--> statement-breakpoint
ALTER TABLE noah_standing_agents ADD COLUMN pause_when_unseen INTEGER NOT NULL DEFAULT 0 CHECK (pause_when_unseen IN (0, 1));
