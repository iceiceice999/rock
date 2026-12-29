import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const file = 'vendor/mr/application_eligibility.py';
const contents = readFileSync(file);

const blob = createHash('sha1')
  .update(`blob ${contents.length}\0`)
  .update(contents)
  .digest('hex');

const sha256 = createHash('sha256').update(contents).digest('hex');

console.log('File:', file);
console.log('Length (bytes):', contents.length);
console.log('\nComputed hashes:');
console.log('  blob (sha1):', blob);
console.log('  sha256:', sha256);

console.log('\nExpected from provenance.json:');
console.log('  blobSha: 452810000f0531d8f21eed6b1f396d795a2d753d');
console.log('  sha256: bb1c79986ee20ed6a2f7304fbe09936cccc019397ff855a3fc112095902825f7');
