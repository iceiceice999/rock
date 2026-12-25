// 前から一覧に載っている個体を、生まれの記録の台帳へ写す（作業票 201 の 3.4）。手元の DB だけに書く。本番の D1 で行うのは、本人の許可の後。
//   node --experimental-strip-types scripts/noah-agent-births-backfill.mjs --db=<手元の SQLite>
// - 種（たね）は空（絵がもう決まっているため）。分野は、今のカードの分野。
// - 生まれた日は、代表の候補を最初に見つけた日（noah_intake_candidates.first_seen_at。載せた時刻の列は無い）。図鑑を開いた日より前なら、開いた日。
// - 順は、その時刻の古い順、同じ時刻なら id の順（いつ回しても同じ順）。2 回回しても、行は増えない。
// - 取り下げた物・隠した物も、前に載っていた物（listed=1 のまま残る物）は写す。
import { pathToFileURL } from 'node:url';
import { noahAgentBirth, noahBirthDate, noahBirthMaker } from '../lib/noah-agent-birth.ts';
import { createNoahBirthStore } from '../lib/noah-agent-birth-store.ts';
import { noahInnate } from '../lib/noah-creature.ts';
import { noahAgentLine } from '../lib/noah-genome-lineage.ts';
import { noahPinTopic } from '../lib/noah-pins.ts';
import { openBirthsDb } from './noah-births-db.mjs';

export async function backfillNoahBirths(db, { now = Date.now } = {}) {
  const store = createNoahBirthStore({ db, now });
  const agents = (await db.prepare(`SELECT f.id,c.name,c.summary,c.first_seen_at FROM noah_intake_families f JOIN noah_intake_candidates c ON c.id=f.representative_id
    WHERE f.listed=1 ORDER BY c.first_seen_at,f.id`).all()).results;
  const { rows, added } = await store.ensureMany(agents.map((agent) => ({
    line: noahAgentLine(agent.id), born: noahBirthDate(agent.first_seen_at), topic: noahPinTopic(agent.name, agent.summary), maker: noahBirthMaker(agent.id), existing: true,
  })));
  // 写す前（台帳なし）と写した後（台帳あり）で、生まれつきの姿（種・色・印・大きさ）を比べる。前からあった行（種（たね）あり）は、比べない。
  const look = (agent, row) => {
    const birth = noahAgentBirth({ id: agent.id, topic: noahPinTopic(agent.name, agent.summary) }, row);
    return JSON.stringify(noahInnate({ ref: `${noahAgentLine(agent.id)}@1`, born: birth.born, topic: birth.topic, seed: birth.seed ?? '' }));
  };
  const copied = agents.filter((agent) => rows.get(noahAgentLine(agent.id)).seed === '');
  return { listed: agents.length, added, held: agents.length - added, changedLooks: copied.filter((agent) => look(agent) !== look(agent, rows.get(noahAgentLine(agent.id)))).length };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { db, close } = openBirthsDb(process.argv.slice(2).find((arg) => arg.startsWith('--db='))?.slice(5));
  try {
    const result = await backfillNoahBirths(db);
    console.log(`載っている個体 ${result.listed}、書いた行 ${result.added}、もうあった行 ${result.held}、写した前後で姿が違う個体 ${result.changedLooks}`);
    if (result.changedLooks) process.exitCode = 1;
  } finally { close(); }
}
