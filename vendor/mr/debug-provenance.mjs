import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const contents = readFileSync('vendor/mr/make-free-version.py', 'utf8');
const blob = createHash('sha1').update('blob ' + contents.length + '\0').update(contents).digest('hex');
const sha256 = createHash('sha256').update(contents).digest('hex');

const prov = JSON.parse(readFileSync('vendor/mr/provenance.json', 'utf8'));
const entry = prov.files.find(x => x.file === 'make-free-version.py');

console.log('Contents length:', contents.length);
console.log('Blob match:', blob === entry.blobSha, `(computed: ${blob}, stored: ${entry.blobSha})`);
console.log('Sha256 match:', sha256 === entry.sha256, `(computed: ${sha256}, stored: ${entry.sha256})`);
