// 組み合わせの記録の控え（作業票 201 の 3.6）。data/noah-genomes/pins.json に、Eve の部品と組み合わせの、記録の名前と hash を足す。
//   node --experimental-strip-types scripts/noah-genome-pins.mjs
// 今ある行は変えない。前と違う hash になった記録があれば、書かずに失敗する（記録を作る式をわざと変える時は、記録の型の名前を上げる）。
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { eveCatalogLineage } from '../lib/eve-agent-lineage-catalog.ts';
import { noahGenomesFromLineage } from '../lib/noah-genome-lineage.ts';

export const NOAH_GENOME_PINS = new URL('../data/noah-genomes/pins.json', import.meta.url);
/** 控えに入れる記録。一覧の Agent（生まれを D1 から読む物）を先祖に持つ物は入れない（その分は noah:genome:check で見る）。 */
export function noahGenomePins(genomes = noahGenomesFromLineage(eveCatalogLineage())) {
  const local = (ref, seen = new Set()) => {
    if (ref.startsWith('p:')) return ref.startsWith('p:eve-part:');
    if (seen.has(ref)) return true;
    seen.add(ref);
    return genomes.lookup(ref).parents.every((parent) => local(parent.ref, seen));
  };
  return genomes.all().filter((genome) => local(genome.ref)).map(({ ref, hash }) => ({ ref, hash })).sort((a, b) => (a.ref < b.ref ? -1 : 1));
}
/** 控えと、今作った記録の違い。 */
export function noahGenomePinDiff(held, current) {
  const now = new Map(current.map((pin) => [pin.ref, pin.hash])), known = new Set(held.map((pin) => pin.ref));
  return { changed: held.filter((pin) => now.get(pin.ref) !== pin.hash).map((pin) => pin.ref), missing: current.filter((pin) => !known.has(pin.ref)) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let held = [];
  try { held = JSON.parse(readFileSync(NOAH_GENOME_PINS, 'utf8')); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  const { changed, missing } = noahGenomePinDiff(held, noahGenomePins());
  if (changed.length) { console.error(`控えと違う（または、無くなった）記録があります。何も書きません: ${changed.join(', ')}`); process.exitCode = 1; }
  else {
    // 別の名前で書き終えてから、入れ替える（途中で止まっても、前の控えが残る）。
    if (missing.length) {
      const next = `${fileURLToPath(NOAH_GENOME_PINS)}.${process.pid}.next`;
      writeFileSync(next, `${JSON.stringify([...held, ...missing], null, 2)}\n`, { flag: 'wx' });
      renameSync(next, NOAH_GENOME_PINS);
    }
    console.log(`控え ${held.length + missing.length}（足した ${missing.length}）`);
  }
}
