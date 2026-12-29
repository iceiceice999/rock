import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const contents = readFileSync('vendor/mr/make-free-version.py', 'utf8');

console.log('sha1:', createHash('sha1').update('blob ' + contents.length + '\0').update(contents).digest('hex'));
console.log('sha256:', createHash('sha256').update(contents).digest('hex'));
