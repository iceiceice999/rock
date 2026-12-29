import { openSync, fstatSync, closeSync, readSync, constants } from 'node:fs';
import { join } from 'node:path';
import { existsSync, mkdirSync, unlinkSync } from 'node:fs';

const root = 'C:/Users/Administrator/AppData/Local/Temp/simple-test';

// Ensure clean root
if (existsSync(root)) {
  mkdirSync(root, { recursive: true });
  if (existsSync(join(root, '.lock-guard'))) {
    unlinkSync(join(root, '.lock-guard'));
  }
}

const noFollow = constants.O_NOFOLLOW;
const nonBlock = constants.O_NONBLOCK;

console.log('O_NOFOLLOW:', noFollow, '| type:', typeof noFollow);
console.log('O_NONBLOCK:', nonBlock, '| type:', typeof nonBlock);

// Grouped condition: handles both integer and undefined
if (
  (!Number.isInteger(noFollow) || noFollow === 0) ||
  (!Number.isInteger(nonBlock) || nonBlock === 0)
) {
  console.log('Passed the "is integer or zero" test');
} else {
  console.log('Failed - both must be integers or zero');
}

// Now open with O_RDONLY mode (0 | undefined | undefined)
const mode = constants.O_RDONLY | noFollow | nonBlock;
console.log('\nOpen mode:', mode);

const path = join(root, 'owner.json');

// Write first with 'w' flag (like durableWrite)
console.log('\n=== Writing with "w" flag ===');
const fd1 = openSync(path, 'w', 0o600);
try {
  const buf = Buffer.from('{\n  "token": "test123"\n}\n', 'utf8');
  const bytes = readSync(fd1, buf, 0, buf.length, 0);
  console.log('Bytes written:', bytes, '(expected:', buf.length, ')');
  closeSync(fd1);
  console.log('Written with w, closed FD1');
} catch (e) {
  console.log('Write error:', e.message, '| errno:', e.errno, '| code:', e.code);
  throw e;
}

// Try reading it back
console.log('\n=== Reading it back ===');
const fd2 = openSync(path, mode);
try {
  const info2 = fstatSync(fd2);
  console.log('Fstat:', info2.size, 'bytes, isFile:', info2.isFile());
  
  const buffer2 = Buffer.alloc(64 * 1024);
  const bytes2 = readSync(fd2, buffer2, 0, Math.min(buffer2.length, 100), 0);
  console.log('Bytes read:', bytes2);
  console.log('Content:', buffer2.slice(0, bytes2).toString('utf8'));
  closeSync(fd2);
  console.log('Read successful!');
} catch (e) {
  console.log('Read error:', e.message, '| errno:', e.errno, '| code:', e.code);
  console.log(e.stack);
}