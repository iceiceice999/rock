import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const file = 'vendor/mr/make-free-version.py';
const contents = readFileSync(file);

const length = contents.length.toString();
const nullChar = '\0'; // This is the potential issue
const blobPrefix = `blob ${length}${nullChar}`;

console.log('File:', file);
console.log('Length:', length);
console.log('Null char code:', nullChar.charCodeAt(0));
console.log('Blob prefix bytes:', Buffer.from(blobPrefix));
console.log('Blob prefix length:', blobPrefix.length);

const blob = createHash('sha1')
  .update(blobPrefix)
  .update(contents)
  .digest('hex');

console.log('\nComputed blob hash:', blob);

// Now test with the exact length from provenance
console.log('\n--- Testing what blobSha e82f71621161349996f1e7d70524bc947660b014 implies ---');
const expectedBlob = 'e82f71621161349996f1e7d70524bc947660b014';
const matchingLength = contents.length; // 14292

// The provenance says blobSha was computed with length 14292?
// Let's reverse engineer what length was used

const lengths = [14008, 14292, 14300, 14312]; // Various possible lengths
for (const testLen of lengths) {
  const testPrefix = `blob ${testLen}\0`;
  const testBlob = createHash('sha1').update(testPrefix).update(contents).digest('hex');
  const match = testBlob === expectedBlob;
  console.log(`Length ${testLen}: ${testBlob} ${match ? '✓' : ''}`);
}
