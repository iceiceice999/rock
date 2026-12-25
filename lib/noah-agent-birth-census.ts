/**
 * 今いる個体の表（作業票 201 の 3.8）を、数え直して持つ所。式は lib/noah-agent-birth-rarity.ts。元は、生まれの記録の台帳（noah_agent_births）だけ。
 *
 * - 数え直しは、UTC の 1 日に 1 回（棚の rollupIfDue と同じ形）。結果は noah_agent_census の 1 行に JSON で持つ。個体の名前は入れない。
 * - 呼ぶのは、台帳の切り替え（NOAH_AGENT_BIRTHS）が開いている時の巡回だけ（lib/noah-intake-sync.ts）。画面を開いた時には数えない。
 */
import { NOAH_BIRTH_CENSUS_VERSION, noahBirthCensus, type NoahBirthCensus, type NoahBirthFace } from './noah-agent-birth-rarity.ts';
import type { IntakeDb } from './noah-intake-db.ts';

const PAGE = 2_000;

export function createNoahBirthCensusStore({ db, now = Date.now }: { db: IntakeDb; now?: () => number }) {
  const dayOf = (at: number) => new Date(at).toISOString().slice(0, 10);

  /** 台帳を全部読んで数え直し、1 行に書く。同時に 2 つ走っても、後の時刻の結果が残る。 */
  async function rollup(): Promise<NoahBirthCensus> {
    const at = now(), rows: (NoahBirthFace & { present: boolean })[] = [];
    for (let last = 0; ;) {
      const page = (await db.prepare(`SELECT b.line,b.born,b.topic,b.seed,b.maker,b.seq,
        EXISTS (SELECT 1 FROM noah_intake_families f WHERE f.id=substr(b.line,3) AND f.listed=1 AND f.withdrawn_at IS NULL AND f.hidden_at IS NULL) AS present
        FROM noah_agent_births b WHERE b.seq>? ORDER BY b.seq LIMIT ${PAGE}`).bind(last).all<NoahBirthFace & { present: number }>()).results;
      for (const row of page) rows.push({ ...row, present: row.present === 1 });
      if (page.length < PAGE) break;
      last = page[page.length - 1].seq;
    }
    const census = noahBirthCensus(rows);
    await db.prepare(`INSERT INTO noah_agent_census(id,day,computed_at,census_json) VALUES('births',?,?,?)
      ON CONFLICT(id) DO UPDATE SET day=excluded.day,computed_at=excluded.computed_at,census_json=excluded.census_json WHERE excluded.computed_at>=noah_agent_census.computed_at`)
      .bind(dayOf(at), at, JSON.stringify(census)).run();
    return census;
  }
  /** 巡回から呼ぶ。UTC の日が変わって、まだ数え直していなければ、数え直す。途中で失敗したら、行は前のままで、次の巡回がやり直す。 */
  async function rollupIfDue(): Promise<NoahBirthCensus | null> {
    const last = await db.prepare("SELECT day FROM noah_agent_census WHERE id='births'").first<{ day: string }>();
    return last?.day === dayOf(now()) ? null : rollup();
  }
  /** 今持っている表。まだ数えていない・式の版が違う時は null。 */
  async function read(): Promise<NoahBirthCensus | null> {
    const row = await db.prepare("SELECT census_json FROM noah_agent_census WHERE id='births'").first<{ census_json: string }>();
    const census = row ? JSON.parse(row.census_json) as NoahBirthCensus : null;
    return census?.version === NOAH_BIRTH_CENSUS_VERSION ? census : null;
  }
  return { rollup, rollupIfDue, read };
}
