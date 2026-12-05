// Pins the device programs of the shared compute pool by their SHA-256.
// `node scripts/build-noah-compute-pool.mjs` rewrites the digest module after an edit;
// `--check` fails when a program and its pinned digest differ.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const program = readFileSync(new URL('../public/noah-shared-compute/pool-programs.mjs', import.meta.url));
const digest = createHash('sha256').update(program).digest('hex');
const file = new URL('../lib/noah-compute-pool-digest.ts', import.meta.url);
const source = "export const POOL_PROGRAMS_SHA256 =\n  '" + digest + "';\n";
if (process.argv.includes('--check')) {
  if (readFileSync(file, 'utf8') !== source) throw Error('Pool program digest is stale: run node scripts/build-noah-compute-pool.mjs');
} else writeFileSync(file, source);
console.log('Pool programs SHA-256 ' + digest);
