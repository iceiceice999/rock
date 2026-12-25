// 生まれの記録の台帳と、遺伝子の記録の点検（作業票 201 の 3.7）。読むだけ。数だけを出す（個体の名前も、中身も出さない）。
//   npm run noah:genome:check -- --db=<手元の SQLite>
// 合わない所が 1 つでもあれば、1 で終わる。
import { pathToFileURL } from 'node:url';
import { eveCatalogLineage } from '../lib/eve-agent-lineage-catalog.ts';
import { noahBirthProblems } from '../lib/noah-agent-birth.ts';
import { noahGenomeBook, noahGenomeVerify } from '../lib/noah-genome.ts';
import { noahAgentGenome, noahGenomesFromLineage } from '../lib/noah-genome-lineage.ts';
import { openBirthsDb } from './noah-births-db.mjs';

/** 記録の名前（「p:id@版」）は 200 文字まで。越える個体は、記録を作れないので数だけを出す。 */
const REF_MAX = 200;
export async function checkNoahGenomes(db) {
  const rows = (await db.prepare('SELECT line,born,topic,seed,maker,seq,prev_sha256,row_sha256,created_at FROM noah_agent_births ORDER BY seq').all()).results;
  const births = new Map(rows.map((row) => [row.line, row])), problems = noahBirthProblems(rows).length;
  const genomes = noahGenomesFromLineage(eveCatalogLineage(), { births: (line) => births.get(line) });
  let records = 0, broken = genomes.problems.length, tooLong = 0;
  for (const genome of genomes.all()) { records += 1; broken += noahGenomeVerify(genome, genomes.lookup).length; }
  for (const row of rows) {
    if (!row.line.startsWith('p:')) continue;
    if (row.line.length + 2 > REF_MAX) { tooLong += 1; continue; }
    try {
      const genome = noahAgentGenome(row.line.slice(2), row);
      records += 1; broken += noahGenomeVerify(genome, noahGenomeBook([genome]).lookup).length;
    } catch { broken += 1; }
  }
  return { rows: rows.length, records, problems: problems + broken, tooLong };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { db, close } = openBirthsDb(process.argv.slice(2).find((arg) => arg.startsWith('--db='))?.slice(5), { readOnly: true });
  try {
    const result = await checkNoahGenomes(db);
    console.log(`台帳の行 ${result.rows}、記録 ${result.records}、合わない所 ${result.problems}、名前が長くて記録を作れない個体 ${result.tooLong}`);
    if (result.problems) process.exitCode = 1;
  } finally { close(); }
}
