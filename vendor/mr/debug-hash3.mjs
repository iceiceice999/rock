import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const file = 'vendor/mr/citation-strip.py';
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
console.log('  blobSha: 5443c7632fea2dc110bbe246074ab3c3861f5ffa');
console.log('  sha256: ed5c28225402c5885c1265c0648b5d4d227a2345ca71e387275a8f205b4ffd13');
