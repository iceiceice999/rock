// 今ある記録（登録した組み合わせ data/eve-combinations/）から、親と子を結ぶ表（noah_agent_parents。drizzle/0083）に入れる行を作る（作業票 290）。
// 読むだけの確かめと、書く物を作る事を分ける。DB には、この道具からは何も書かない。
//   確かめ（既定）: node --experimental-strip-types scripts/noah-agent-parents-backfill.mjs
//     → 組み合わせごとに、親・血の割合・作者・問題（作者の owner が分からない、など）を出す。
//   流す前の数の表: node --experimental-strip-types scripts/noah-agent-parents-backfill.mjs --counts [--owner=... ...]
//     → SQL を書かずに、行の数・作者が分かる行の数・分からない行の数だけを、Markdown の表で出す（記録にそのまま貼る）。--sql とは一緒に使えない。
//       数えるのは、同じ --owner で --sql が書く行（DB にもうある行は、ここからは見えない）。
//   書く SQL を作る: node --experimental-strip-types scripts/noah-agent-parents-backfill.mjs --sql=<Git の外のファイル> [--owner=<作者の id>=<owner の id> ...]
//     → 足すだけの SQL（同じ親子の 2 回目は何もしない）を、そのファイルに書く。当てるのは人（作業票 290 では当てない）。
//     作者を null で入れた行は、後から --owner を付けて流し直しても直らない（今ある行を変えないため）。--owner は、最初に流す前に決める。
//   --owner は、組み合わせのファイルの作者の id（例: author.id）を、Noah の owner の id に直す対応。渡さない作者は null（その分はタンク）。推測では直さない。
import { writeFileSync } from 'node:fs';
import { eveCatalogLineage } from '../lib/eve-agent-lineage-catalog.ts';
import { eveCombinationFiles } from '../lib/eve-combination-catalog.ts';
import { noahGenomesFromLineage } from '../lib/noah-genome-lineage.ts';
import { noahFraction } from '../lib/noah-genome.ts';
import { noahParentRowsFromGenomes } from '../lib/noah-lineage-creators.ts';

const args = process.argv.slice(2);
const owners = new Map();
let sqlPath = null;
let counts = false;
for (const arg of args) {
  if (arg.startsWith('--sql=')) sqlPath = arg.slice(6);
  else if (arg === '--counts') counts = true;
  else if (arg.startsWith('--owner=')) {
    const [author, owner] = arg.slice(8).split('=');
    if (!author || !owner) throw new Error(`--owner は <作者の id>=<owner の id> です: ${arg}`);
    owners.set(author, owner);
  } else throw new Error(`知らない引数です: ${arg}`);
}

if (counts && sqlPath !== null) throw new Error('--counts は数を出すだけです。--sql と一緒には使えません');

const genomes = noahGenomesFromLineage(eveCatalogLineage());
const rows = noahParentRowsFromGenomes({
  combinations: eveCombinationFiles(), genome: (id) => genomes.combination(id), lookup: genomes.lookup, owners: (author) => owners.get(author) ?? null,
});
if (counts) {
  const count = (parents) => {
    const known = parents.filter((parent) => parent.ownerId !== null).length;
    return `${parents.length} | ${known} | ${parents.length - known}`;
  };
  console.log('| 子の Agent | 行の数 | 作者が分かる行 | 作者が分からない行 |');
  console.log('| --- | ---: | ---: | ---: |');
  for (const row of rows) console.log(`| ${row.familyKey} | ${count(row.parents)} |`);
  console.log(`| 合計 | ${count(rows.flatMap((row) => row.parents))} |`);
}
for (const row of counts ? [] : rows) {
  console.log(`${row.familyKey}: 親 ${row.parents.length}`);
  for (const parent of row.parents) console.log(`  ${parent.familyKey}  ${parent.weight.num}/${parent.weight.den}  作者 ${parent.ownerId ?? '（無い。タンク）'}`);
  for (const problem of row.problems) console.log(`  問題: ${problem}`);
}
if (genomes.problems.length) console.log(`記録の問題: ${genomes.problems.join(' / ')}`);

if (sqlPath) {
  const quote = (value) => (value === null ? 'NULL' : `'${String(value).replaceAll("'", "''")}'`);
  const at = Date.now();
  const lines = rows.flatMap((row) => row.parents.map((parent) => {
    const w = noahFraction(parent.weight.num, parent.weight.den);
    return `INSERT OR IGNORE INTO noah_agent_parents (family_key, parent_family_key, weight_num, weight_den, parent_owner_id, created_at) VALUES (${quote(row.familyKey)}, ${quote(parent.familyKey)}, ${w.n}, ${w.d}, ${quote(parent.ownerId)}, ${at});`;
  }));
  writeFileSync(sqlPath, `${lines.join('\n')}\n`);
  console.log(`SQL を書いた: ${sqlPath}（${lines.length} 行。DB には当てていない）`);
}
