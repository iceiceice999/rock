import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));

const content = readFileSync(join(__dirname, 'amc-autonomy-store.mjs'), 'utf8');
const lines = content.split('\n');

let braceDepth = 0;
let parenDepth = 0;

console.log('Tracing from line 159 to 214:');
for (let i = 158; i <= 213; i++) {
  const line = lines[i];
  const lineNum = i + 1;
  
  for (let j = 0; j < line.length; j++) {
    const c = line[j];
    if (c === '{') {
      braceDepth++;
      console.log(`Line ${lineNum} char ${j}: { (brace depth ${braceDepth})`);
    }
    if (c === '}') {
      braceDepth--;
      console.log(`Line ${lineNum} char ${j}: } (brace depth ${braceDepth})`);
    }
    if (c === '(') {
      parenDepth++;
    }
    if (c === ')') {
      parenDepth--;
      console.log(`Line ${lineNum} char ${j}: ) (paren depth ${parenDepth})`);
    }
  }
}

console.log('\nAfter line 214: brace=' + braceDepth + ', paren=' + parenDepth);
if (braceDepth !== 0 || parenDepth !== 0) {
  console.log('MISMATCH! Expected brace=1 (for line 159), paren=1 (for line 159 callback)');
}
