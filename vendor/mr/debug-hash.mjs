import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const file = resolve('vendor/mr', 'make-free-version.py');
const contents = readFileSync(file);

console.log('File:', file);
console.log('Length (bytes):', contents.length);
console.log('Line endings:', contents.slice(-4));

const blob = createHash('sha1')
  .update(`blob ${contents.length}\0`)
  .update(contents)
  .digest('hex');

const sha256 = createHash('sha256').update(contents).digest('hex');

console.log('\nComputed hashes:');
console.log('  blob (sha1):', blob);
console.log('  sha256:', sha256);

console.log('\nExpected from provenance.json:');
console.log('  blobSha: e82f71621161349996f1e7d70524bc947660b014');
console.log('  sha256: f5f3f6e166bde30ddae0730b8e1fdda175675a37cafcf262cdc72f7ef1edee0a');

if (blob === 'e82f71621161349996f1e7d70524bc947660b014')
  console.log('\n✓ blob hash matches!');
else
  console.log('\n✗ blob hash mismatch!');

if (sha256 === 'f5f3f6e166bde30ddae0730b8e1fdda175675a37cafcf262cdc72f7ef1edee0a')
  console.log('✓ sha256 matches!');
else
  console.log('✗ sha256 mismatch!');
